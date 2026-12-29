// Account-scoped offline sync engine (J22).
// Prevents shared-device data leakage: every queued item MUST carry the exact ownerId and scopeId
// of the currently authenticated actor; mismatches return 403 offline_account_mismatch and are NEVER written.
// Reserves (scope_id, owner_id, client_sync_id) BEFORE side effects so concurrent retries never duplicate entities.
import {WisaaError, newId, randomToken, sha256Hex} from './wisaa-http.mjs';
import {createReport} from './wisaa-reports.mjs';
import {createLibraryItem, updateLibraryItem} from './wisaa-library.mjs';

const MAX_BATCH = 25;
const ALLOWED_KINDS = new Set(['report_draft', 'teacher_record', 'writing_draft', 'guest_draft_migrate', 'library_merge']);

function clip(v, n) { return String(v ?? '').trim().slice(0, n); }

async function resolveClaimedLearnerId(db, actor, now) {
  const existing = await db.prepare(
    'SELECT id FROM wisaa_learners WHERE claimed_by=? ORDER BY created_at DESC LIMIT 1',
  ).bind(actor.teacherId).first();
  if (existing?.id) return existing.id;
  const lid = newId('lrn');
  await db.prepare(
    'INSERT INTO wisaa_learners (id, token_hash, claimed_by, created_at) VALUES (?,?,?,?)',
  ).bind(lid, await sha256Hex(randomToken()), actor.teacherId, now).run();
  return lid;
}

export async function syncOfflineBatch(db, actor, body, now, {createTeacherRecordFn, createWritingDraftFn} = {}) {
  const items = Array.isArray(body?.items) ? body.items : null;
  if (!items || !items.length) {
    throw new WisaaError(400, 'sync_items_required', 'لا توجد مسودات معلّقة للمزامنة.');
  }
  if (items.length > MAX_BATCH) {
    throw new WisaaError(422, 'sync_batch_too_large', `الحد الأقصى للدفعة الواحدة هو ${MAX_BATCH} مسودة.`);
  }

  // First pass: strict account-ownership verification across the entire batch before mutating anything.
  for (const item of items) {
    const claimedScope = String(item?.scopeId || '');
    const claimedOwner = String(item?.ownerId || '');
    if (claimedScope !== actor.scopeId || claimedOwner !== actor.teacherId) {
      throw new WisaaError(
        403,
        'offline_account_mismatch',
        'توجد مسودات محلية تعود لحساب أو نطاق آخر على هذا الجهاز؛ رُفضت المزامنة تلقائيًا حفاظًا على خصوصية الحسابات. امسح المسودات المحلية أو بدّل للحساب الأصلي.',
        {expectedScope: actor.scopeId, expectedOwner: actor.teacherId},
      );
    }
    const syncId = String(item?.clientSyncId || '');
    if (!/^[A-Za-z0-9_:-]{6,100}$/.test(syncId)) {
      throw new WisaaError(400, 'invalid_client_sync_id', 'معرّف المزامنة المحلي غير صالح.');
    }
    const kind = String(item?.kind || '');
    if (!ALLOWED_KINDS.has(kind)) {
      throw new WisaaError(400, 'invalid_sync_kind', `نوع المسودة غير مدعوم للمزامنة: ${clip(kind, 40)}`);
    }
  }

  const results = [];
  for (const item of items) {
    const syncId = String(item.clientSyncId);
    const kind = String(item.kind);

    // Reserve atomically BEFORE executing side effects so concurrent retries never duplicate entities.
    const reserve = await db.prepare(
      `INSERT INTO wisaa_offline_sync (scope_id, owner_id, client_sync_id, kind, applied_at, result_json)
       VALUES (?,?,?,?,?,'{"pending":true}') ON CONFLICT DO NOTHING`,
    ).bind(actor.scopeId, actor.teacherId, syncId, kind, now).run();

    if (!reserve.meta?.changes) {
      const prior = await db.prepare(
        'SELECT applied_at, result_json FROM wisaa_offline_sync WHERE scope_id=? AND owner_id=? AND client_sync_id=?',
      ).bind(actor.scopeId, actor.teacherId, syncId).first();
      const parsed = prior?.result_json ? JSON.parse(prior.result_json) : {};
      if (parsed.pending) {
        results.push({
          clientSyncId: syncId, kind, state: 'pending_send', stateAr: 'قيد المزامنة في طلب متزامن',
          replayed: true, inProgress: true, appliedAt: prior?.applied_at || now, result: null,
        });
      } else {
        results.push({
          clientSyncId: syncId, kind, state: 'confirmed_by_server', stateAr: 'أكد الخادم الحفظ (مزامنة سابقة)',
          replayed: true, appliedAt: prior?.applied_at || now, result: parsed,
        });
      }
      continue;
    }

    const payload = item.payload && typeof item.payload === 'object' ? item.payload : {};
    let applied;
    try {
      if (kind === 'report_draft') {
        const report = await createReport(db, actor, payload, now);
        applied = {entityType: 'report', id: report.id, version: report.version, status: report.approvalStatus};
      } else if (kind === 'teacher_record') {
        if (typeof createTeacherRecordFn !== 'function') {
          throw new WisaaError(503, 'sync_handler_unavailable', 'معالج سجلات المعلم غير مهيأ.');
        }
        const record = await createTeacherRecordFn(db, actor, payload, now);
        applied = {entityType: 'teacher_record', id: record.id, recordType: record.recordType};
      } else if (kind === 'writing_draft') {
        if (typeof createWritingDraftFn !== 'function') {
          throw new WisaaError(503, 'sync_handler_unavailable', 'معالج مسودات الكتابة غير مهيأ.');
        }
        const learnerId = await resolveClaimedLearnerId(db, actor, now);
        const draft = await createWritingDraftFn(db, learnerId, payload, now);
        applied = {entityType: 'writing_draft', id: draft.id, learnerId, stage: draft.stage};
      } else if (kind === 'guest_draft_migrate') {
        const consent = clip(payload.consentDecision, 40);
        if (!['migrate_separate', 'migrate_new'].includes(consent)) {
          throw new WisaaError(422, 'consent_required', 'يلزم موافقة صريحة قبل نقل مسودة الضيف إلى حسابك.');
        }
        const rawDraftId = clip(payload.draftId, 80);
        const draftId = /^exam_[a-f0-9]{32}$/.test(rawDraftId) ? rawDraftId : ('exam_' + (await sha256Hex('mig|' + syncId)).slice(0, 32));
        const created = await createLibraryItem(db, actor, {...payload, draftId, expectedOwnerId: actor.teacherId, expectedScopeId: actor.scopeId}, now);
        applied = {entityType: 'library_item', id: created.id, version: created.version, replayed: Boolean(created.replayed), consentDecision: consent};
      } else if (kind === 'library_merge') {
        const updated = await updateLibraryItem(db, actor, clip(payload.itemId, 80), {...payload, expectedOwnerId: actor.teacherId, expectedScopeId: actor.scopeId}, now);
        applied = {entityType: 'library_item', id: updated.id, version: updated.version, approvalRevoked: Boolean(updated.approvalRevoked), revokedApprovalsCount: Number(updated.revokedApprovalsCount || 0)};
      }

      const resultJson = JSON.stringify(applied);
      if (resultJson.length > 32000) {
        throw new WisaaError(413, 'sync_result_too_large', 'حجم نتيجة المزامنة يتجاوز الحد المسموح.');
      }
      await db.prepare(
        'UPDATE wisaa_offline_sync SET applied_at=?, result_json=? WHERE scope_id=? AND owner_id=? AND client_sync_id=?',
      ).bind(now, resultJson, actor.scopeId, actor.teacherId, syncId).run();
    } catch (err) {
      // Release pending reservation on failure so a corrected retry can succeed.
      await db.prepare(
        "DELETE FROM wisaa_offline_sync WHERE scope_id=? AND owner_id=? AND client_sync_id=? AND result_json='{\"pending\":true}'",
      ).bind(actor.scopeId, actor.teacherId, syncId).run().catch(() => {});
      throw err;
    }

    results.push({
      clientSyncId: syncId,
      kind,
      state: 'confirmed_by_server',
      stateAr: 'أكد الخادم الحفظ',
      replayed: false,
      appliedAt: now,
      result: applied,
    });
  }

  return {
    ok: true,
    scopeId: actor.scopeId,
    ownerId: actor.teacherId,
    syncedCount: results.length,
    states: {
      saved_on_device: 'حُفظ على الجهاز',
      pending_send: 'بانتظار الإرسال',
      confirmed_by_server: 'أكد الخادم الحفظ',
    },
    results,
  };
}

export async function listOfflineSyncLog(db, actor) {
  const {results} = await db.prepare(
    `SELECT client_sync_id clientSyncId, kind, applied_at appliedAt, result_json
     FROM wisaa_offline_sync WHERE scope_id=? AND owner_id=? ORDER BY applied_at DESC LIMIT 50`,
  ).bind(actor.scopeId, actor.teacherId).all();
  return (results || []).map(r => ({
    clientSyncId: r.clientSyncId,
    kind: r.kind,
    appliedAt: r.appliedAt,
    state: 'confirmed_by_server',
    stateAr: 'أكد الخادم الحفظ',
    result: JSON.parse(r.result_json),
  }));
}
