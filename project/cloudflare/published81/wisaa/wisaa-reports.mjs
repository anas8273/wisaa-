// Report Studio service: D1-backed, optimistic versioning, role-checked transitions,
// immutable approved snapshots, 4 entry modes, section reorder/editor, version diff/restore,
// event trail, evidence links, and snapshot-based export.
import {WisaaError, newId} from './wisaa-http.mjs';
import {readZip} from './zip.mjs';

export const REPORT_ENTRY_MODES = Object.freeze({
  prompt: 'من وصف أو طلب مباشر (بدون اختبار)',
  template: 'من قالب معتمد أو مدرسي',
  data: 'من بيانات أو نتائج (اختبار / نور / نافس)',
  upload: 'من نموذج مرفوع أو ملصق (Word / نص)',
});

export const REPORT_FAMILIES = [
  'learning_outcomes', 'improvement_plan', 'national_exams', 'classroom_practice', 'professional_growth',
  'programs_initiatives', 'school_admin', 'evidence_portfolio', 'student_followup', 'certificates',
];
export const TEMPLATE_ORIGINS = {platform: 'مصمم للمنصة', school: 'مقدم من المدرسة', official: 'رسمي موثق'};
export const CONTENT_LABELS = {incomplete: 'ناقص البيانات', draft: 'مسودة', reviewed: 'مراجع'};
export const APPROVAL_LABELS = {
  not_submitted: 'لم يقدم', in_review: 'قيد المراجعة', returned: 'أعيد للتعديل',
  approved_internal: 'معتمد داخليًا', finalized_personal: 'منتهٍ بصفة شخصية (غير معتمد مدرسيًا)', archived: 'مؤرشف',
};
const EDITABLE = new Set(['not_submitted', 'returned', 'approved_internal', 'finalized_personal']);

function clip(v, n) { return String(v ?? '').trim().slice(0, n); }

const MAX_REPORT_PAYLOAD_BYTES = 198000;
const MAX_UPLOAD_XML_BYTES = 1_500_000;
const MAX_UPLOAD_RAW_CHARS = 200_000;

function normalizeSections(input, { allowComputed = false } = {}) {
  const list = Array.isArray(input) ? input.slice(0, 30) : [];
  const usedIds = new Set();
  return list.map((s, i) => {
    const rawId = /^[a-z0-9_-]{1,40}$/i.test(s?.id || '') ? s.id : '';
    let id = rawId && !usedIds.has(rawId) ? rawId : `sec_${i + 1}`;
    let bump = 1;
    while (usedIds.has(id)) id = `sec_${i + 1}_${bump++}`;
    usedIds.add(id);
    return {
      id,
      heading: clip(s?.heading, 160),
      body: clip(s?.body, 8000),
      computed: allowComputed && s?.computed === true,
      sourceRef: allowComputed && s?.sourceRef ? clip(s.sourceRef, 200) : null,
    };
  });
}

function normalizeComputedTables(input) {
  if (!Array.isArray(input)) return [];
  return input.slice(0, 4).map(t => {
    if (!t || typeof t !== 'object') return null;
    const caption = clip(t.caption, 160);
    const headers = Array.isArray(t.headers) ? t.headers.slice(0, 10).map(h => clip(h, 80)) : [];
    const rows = Array.isArray(t.rows)
      ? t.rows.slice(0, 200).filter(Array.isArray).map(r => r.slice(0, headers.length || 10).map(c => clip(c, 220)))
      : [];
    if (!headers.length || !rows.length) return null;
    return {caption: caption || 'بيانات المصدر', headers, rows};
  }).filter(Boolean);
}

export function fitReportPayloadJson(payload) {
  let json = JSON.stringify(payload);
  while (json.length > MAX_REPORT_PAYLOAD_BYTES && Array.isArray(payload.revisionHistory) && payload.revisionHistory.length > 0) {
    payload.revisionHistory = payload.revisionHistory.slice(1);
    json = JSON.stringify(payload);
  }
  if (json.length > 200000) {
    throw new WisaaError(413, 'report_payload_too_large', 'حجم بيانات التقرير يتجاوز الحد المسموح (200 كيلوبايت)؛ اختصر النصوص أو قسّم التقرير.');
  }
  return json;
}

function contentStatusFor(payload) {
  return String(payload.facts || '').trim().length >= 10 ? 'draft' : 'incomplete';
}

function rowToReport(row) {
  if (!row) return null;
  const payload = JSON.parse(row.payload_json);
  const entryMode = Object.hasOwn(REPORT_ENTRY_MODES, payload.entryMode) ? payload.entryMode : 'prompt';
  return {
    id: row.id, scopeId: row.scope_id, ownerId: row.owner_id, family: row.family, title: row.title,
    entryMode, entryModeAr: REPORT_ENTRY_MODES[entryMode],
    documentIdentity: row.document_identity, templateOrigin: row.template_origin, officialSourceRef: row.official_source_ref,
    contentStatus: row.content_status, contentStatusAr: CONTENT_LABELS[row.content_status],
    approvalStatus: row.approval_status, approvalStatusAr: APPROVAL_LABELS[row.approval_status],
    version: row.version, approvedVersion: row.approved_version, impactFlagged: row.impact_flagged === 1,
    facts: payload.facts || '', sections: payload.sections || [], computedTables: Array.isArray(payload.computedTables) ? payload.computedTables : [], proofType: payload.proofType || null,
    revisionCount: Array.isArray(payload.revisionHistory) ? payload.revisionHistory.length : 0,
    returnReason: payload.returnReason || null, lastEditedBy: payload.lastEditedBy || row.owner_id, createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

async function logEvent(db, report, actor, action, from, to, reason, at) {
  await db.prepare('INSERT INTO wisaa_report_events (id, report_id, scope_id, actor_id, action, from_status, to_status, version, reason, at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(newId('evt'), report.id, report.scopeId, actor.teacherId, action, from, to, report.version, reason || null, at).run();
}

export async function getReport(db, actor, id) {
  const row = await db.prepare('SELECT * FROM wisaa_reports WHERE id=? AND scope_id=?').bind(String(id), actor.scopeId).first();
  if (!row || (row.owner_id !== actor.teacherId && actor.role !== 'director')) {
    throw new WisaaError(404, 'report_not_found', 'التقرير غير موجود أو خارج نطاقك.');
  }
  return rowToReport(row);
}

export async function listReports(db, actor, {status, family, q} = {}) {
  const where = ['scope_id=?'];
  const values = [actor.scopeId];
  if (actor.role !== 'director') {
    where.push('owner_id=?');
    values.push(actor.teacherId);
  }
  if (status && APPROVAL_LABELS[status]) { where.push('approval_status=?'); values.push(status); }
  if (family && REPORT_FAMILIES.includes(family)) { where.push('family=?'); values.push(family); }
  if (q) {
    const needle = String(q).trim().slice(0, 120);
    if (needle) {
      where.push('instr(lower(title), lower(?)) > 0');
      values.push(needle);
    }
  }
  const {results} = await db.prepare(`SELECT * FROM wisaa_reports WHERE ${where.join(' AND ')} ORDER BY updated_at DESC LIMIT 100`).bind(...values).all();
  return (results || []).map(rowToReport);
}

export async function createReport(db, actor, body, now, { allowComputed = false } = {}) {
  const family = REPORT_FAMILIES.includes(body.family) ? body.family : 'classroom_practice';
  const originKey = Object.hasOwn(TEMPLATE_ORIGINS, body.templateOrigin) ? body.templateOrigin : 'platform';
  const officialRef = originKey === 'official' ? clip(body.officialSourceRef, 300) : '';
  // An "official" label requires platform-admin authorization + full reference (>=12 chars), else downgraded.
  const templateOrigin = originKey === 'official' && actor.admin && officialRef.length >= 12 ? TEMPLATE_ORIGINS.official : (originKey === 'school' ? TEMPLATE_ORIGINS.school : TEMPLATE_ORIGINS.platform);
  const sections = normalizeSections(body.sections, { allowComputed });
  const computedTables = allowComputed ? normalizeComputedTables(body.computedTables) : [];
  const entryMode = Object.hasOwn(REPORT_ENTRY_MODES, body.entryMode) ? body.entryMode : (sections.some(s => s.computed) ? 'data' : 'prompt');
  const payload = {entryMode, facts: clip(body.facts, 8000), sections, ...(computedTables.length ? {computedTables} : {}), proofType: ['plan', 'execution', 'impact'].includes(body.proofType) ? body.proofType : null, lastEditedBy: actor.teacherId, revisionHistory: []};
  const payloadJson = fitReportPayloadJson(payload);
  const report = {
    id: newId('rep'), scopeId: actor.scopeId, ownerId: actor.teacherId, family,
    title: clip(body.title, 200) || 'مسودة تقرير',
    documentIdentity: clip(body.documentIdentity, 160) || (actor.schoolId ? 'هوية المدرسة' : 'هوية منصة وِساع'),
    templateOrigin, officialSourceRef: templateOrigin === TEMPLATE_ORIGINS.official ? officialRef : null,
    contentStatus: contentStatusFor(payload), approvalStatus: 'not_submitted', version: 1,
  };
  await db.prepare(`INSERT INTO wisaa_reports (id, scope_id, owner_id, family, title, document_identity, template_origin, official_source_ref, content_status, approval_status, version, approved_version, impact_flagged, payload_json, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,1,NULL,0,?,?,?)`)
    .bind(report.id, report.scopeId, report.ownerId, report.family, report.title, report.documentIdentity, report.templateOrigin,
      report.officialSourceRef, report.contentStatus, report.approvalStatus, payloadJson, now, now).run();
  await logEvent(db, report, actor, 'create', null, 'not_submitted', null, now);
  return getReport(db, actor, report.id);
}

/** Partial edit: supports title, facts, single-section edit, or full sections array reorder/edit; computed sections remain strictly locked. */
export async function editReport(db, actor, id, body, now) {
  const rawRow = await db.prepare('SELECT * FROM wisaa_reports WHERE id=? AND scope_id=?').bind(String(id), actor.scopeId).first();
  if (!rawRow) throw new WisaaError(404, 'report_not_found', 'التقرير غير موجود أو خارج نطاقك.');
  const current = rowToReport(rawRow);
  const rawPayload = JSON.parse(rawRow.payload_json);
  if (current.ownerId !== actor.teacherId && actor.role !== 'director') throw new WisaaError(403, 'not_report_editor', 'لا تملك صلاحية تعديل هذا التقرير.');
  if (!EDITABLE.has(current.approvalStatus)) throw new WisaaError(409, 'report_locked', 'التقرير قيد المراجعة أو مؤرشف؛ لا يمكن تعديله الآن.');
  if (Number(body.expectedVersion) !== current.version) {
    throw new WisaaError(409, 'stale_version', 'عدّل شخص آخر التقرير بعد فتحك له؛ حدّث الصفحة لمراجعة النسخة الأحدث.', {currentVersion: current.version});
  }
  const prevHistory = Array.isArray(rawPayload.revisionHistory) ? rawPayload.revisionHistory.slice(-14) : [];
  prevHistory.push({
    version: current.version,
    at: current.updatedAt,
    by: current.lastEditedBy,
    title: current.title,
    facts: current.facts,
    sections: current.sections,
  });
  const payload = {
    entryMode: current.entryMode,
    facts: current.facts,
    sections: current.sections.map(s => ({...s})),
    ...(Array.isArray(rawPayload.computedTables) && rawPayload.computedTables.length ? {computedTables: rawPayload.computedTables} : {}),
    proofType: current.proofType,
    lastEditedBy: actor.teacherId,
    revisionHistory: prevHistory,
  };
  let title = current.title;
  if (typeof body.title === 'string') title = clip(body.title, 200) || title;
  if (typeof body.facts === 'string') payload.facts = clip(body.facts, 8000);
  if (Array.isArray(body.sections)) {
    const computedById = new Map(current.sections.filter(s => s.computed).map(s => [s.id, s]));
    const seenComputed = new Set();
    const usedIds = new Set(computedById.keys());
    const nextSections = [];
    for (let i = 0; i < Math.min(30, body.sections.length); i++) {
      const inc = body.sections[i];
      if (!inc || typeof inc !== 'object') continue;
      if (computedById.has(inc.id)) {
        const orig = computedById.get(inc.id);
        if (seenComputed.has(orig.id) || clip(inc.body, 8000) !== orig.body || (inc.heading !== undefined && clip(inc.heading, 160) !== orig.heading)) {
          throw new WisaaError(422, 'computed_section_locked', 'هذا القسم محسوب من مصدر بيانات؛ صحح المصدر بدل تعديل الرقم يدويًا.');
        }
        seenComputed.add(orig.id);
        nextSections.push({...orig});
      } else {
        const rawId = /^[a-z0-9_-]{1,40}$/i.test(inc?.id || '') ? inc.id : '';
        let secId = rawId && !usedIds.has(rawId) ? rawId : `sec_${i + 1}`;
        let bump = 1;
        while (usedIds.has(secId)) secId = `sec_${i + 1}_${bump++}`;
        usedIds.add(secId);
        nextSections.push({
          id: secId,
          heading: clip(inc?.heading, 160),
          body: clip(inc?.body, 8000),
          computed: false,
          sourceRef: null,
        });
      }
    }
    if (seenComputed.size !== computedById.size) {
      throw new WisaaError(422, 'computed_section_locked', 'لا يمكن حذف قسم محسوب من مصدر بيانات.');
    }
    payload.sections = nextSections;
  }
  if (body.section && typeof body.section === 'object') {
    const idx = payload.sections.findIndex(s => s.id === body.section.id);
    if (idx < 0) {
      if (payload.sections.length >= 30) throw new WisaaError(400, 'too_many_sections', 'الحد الأقصى 30 قسمًا.');
      const usedIds = new Set(payload.sections.map(s => s.id));
      const rawId = /^[a-z0-9_-]{1,40}$/i.test(body.section.id || '') ? body.section.id : '';
      let secId = rawId && !usedIds.has(rawId) ? rawId : `sec_${payload.sections.length + 1}`;
      let bump = 1;
      while (usedIds.has(secId)) secId = `sec_${payload.sections.length + 1}_${bump++}`;
      payload.sections.push({
        id: secId,
        heading: clip(body.section.heading, 160),
        body: clip(body.section.body, 8000),
        computed: false,
        sourceRef: null,
      });
    } else {
      if (payload.sections[idx].computed) throw new WisaaError(422, 'computed_section_locked', 'هذا القسم محسوب من مصدر بيانات؛ صحح المصدر بدل تعديل الرقم يدويًا.');
      payload.sections[idx] = {...payload.sections[idx], heading: body.section.heading !== undefined ? clip(body.section.heading, 160) : payload.sections[idx].heading, body: clip(body.section.body, 8000)};
    }
  }
  const payloadJson = fitReportPayloadJson(payload);
  const nextStatus = ['approved_internal', 'finalized_personal'].includes(current.approvalStatus) ? 'not_submitted' : current.approvalStatus;
  const res = await db.prepare(`UPDATE wisaa_reports SET title=?, payload_json=?, content_status=?, approval_status=?, version=version+1, updated_at=?
    WHERE id=? AND scope_id=? AND version=?`)
    .bind(title, payloadJson, contentStatusFor(payload), nextStatus, now, current.id, actor.scopeId, current.version).run();
  if (!res.meta?.changes) throw new WisaaError(409, 'stale_version', 'تغيّر التقرير أثناء الحفظ؛ لم يُكتب فوق النسخة الأحدث.');
  const updated = await getReport(db, actor, current.id);
  await logEvent(db, updated, actor, 'edit', current.approvalStatus, nextStatus, null, now);
  return updated;
}

const TRANSITIONS = {
  submit: {from: ['not_submitted', 'returned'], to: 'in_review', who: 'owner', scope: 'school'},
  return: {from: ['in_review'], to: 'returned', who: 'director', scope: 'school'},
  approve: {from: ['in_review'], to: 'approved_internal', who: 'director', scope: 'school'},
  finalize_personal: {from: ['not_submitted', 'returned'], to: 'finalized_personal', who: 'owner', scope: 'personal'},
  archive: {from: ['not_submitted', 'returned', 'approved_internal', 'finalized_personal'], to: 'archived', who: 'owner_or_director', scope: 'any'},
};

export async function transitionReport(db, actor, id, body, now, {allowSelfApproval = false, entitlements = null} = {}) {
  const current = await getReport(db, actor, id);
  const action = String(body.action || '');
  if (action === 'source_changed') return markSourceChanged(db, actor, current, body, now);
  const t = TRANSITIONS[action];
  if (!t) throw new WisaaError(400, 'unknown_transition', 'إجراء غير معروف.');
  if (t.scope === 'school' && !actor.schoolId) throw new WisaaError(409, 'school_scope_required', 'المراجعة والاعتماد الداخلي تتم ضمن مساحة مدرسة؛ استخدم «إنهاء بصفة شخصية» في المساحة الفردية.');
  if (t.scope === 'personal' && actor.schoolId) throw new WisaaError(409, 'personal_scope_required', 'الإنهاء الشخصي متاح في المساحة الفردية فقط.');
  const isOwner = current.ownerId === actor.teacherId;
  if (t.who === 'owner' && !isOwner) throw new WisaaError(403, 'owner_required', 'هذا الإجراء لصاحب التقرير.');
  if (t.who === 'director' && actor.role !== 'director') throw new WisaaError(403, 'director_required', 'هذا الإجراء يتطلب صلاحية مدير المدرسة.');
  if (action === 'approve' && entitlements && !entitlements.canSchoolApprove) {
    if (entitlements.tier === 'expired' || entitlements.schoolPlanExpired) {
      throw new WisaaError(403, 'plan_expired_school_approve_locked', 'انتهت باقة المدرسة المفعّلة؛ لا يمكن اعتماد التقارير الجديدة حتى التجديد، وتبقى التقارير السابقة متاحة للقراءة والتصدير.');
    }
    if (entitlements.tier === 'free') {
      throw new WisaaError(403, 'school_plan_required', 'يتطلب اعتماد التقارير المدرسية تفعيل باقة المدرسة.');
    }
  }
  if (t.who === 'owner_or_director' && !isOwner && actor.role !== 'director') throw new WisaaError(403, 'owner_required', 'لا تملك صلاحية هذا الإجراء.');
  if (action === 'approve' && (isOwner || current.lastEditedBy === actor.teacherId) && !allowSelfApproval) throw new WisaaError(403, 'self_approval_blocked', 'لا يعتمد صاحب التقرير أو آخر محرر له تقريره؛ يلزم مراجع آخر بصلاحية الاعتماد.');
  if (!t.from.includes(current.approvalStatus)) throw new WisaaError(409, 'invalid_transition', `لا يمكن تنفيذ هذا الإجراء من حالة «${APPROVAL_LABELS[current.approvalStatus]}».`);
  if (['submit', 'approve', 'finalize_personal'].includes(action) && current.contentStatus === 'incomplete') {
    throw new WisaaError(400, 'incomplete_content', 'استكمل الوقائع الجوهرية قبل الإرسال أو الاعتماد؛ لا يُختلق محتوى ناقص.');
  }
  if (action === 'return' && clip(body.reason, 500).length < 3) throw new WisaaError(400, 'reason_required', 'اكتب سبب الإعادة للتعديل.');
  if (['approve', 'finalize_personal'].includes(action) && Number(body.expectedVersion) !== current.version) {
    throw new WisaaError(409, 'stale_version', 'الإصدار الذي راجعته ليس الأحدث؛ راجع النسخة الحالية قبل الاعتماد.', {currentVersion: current.version});
  }
  const rawPayloadRow = await db.prepare('SELECT payload_json FROM wisaa_reports WHERE id=? AND scope_id=?').bind(current.id, actor.scopeId).first();
  const parsedRawPayload = JSON.parse(rawPayloadRow?.payload_json || '{}');
  const prevHistory = Array.isArray(parsedRawPayload.revisionHistory) ? parsedRawPayload.revisionHistory : [];
  const preservedTables = Array.isArray(parsedRawPayload.computedTables) && parsedRawPayload.computedTables.length ? parsedRawPayload.computedTables : [];
  const payload = {
    entryMode: current.entryMode,
    facts: current.facts,
    sections: current.sections,
    ...(preservedTables.length ? {computedTables: preservedTables} : {}),
    proofType: current.proofType,
    lastEditedBy: current.lastEditedBy,
    revisionHistory: prevHistory,
    returnReason: action === 'return' ? clip(body.reason, 500) : null,
  };
  const payloadJson = fitReportPayloadJson(payload);
  const contentStatus = action === 'approve' ? 'reviewed' : current.contentStatus;
  const approvedVersion = ['approve', 'finalize_personal'].includes(action) ? current.version : current.approvedVersion;
  const isFinalizing = ['approve', 'finalize_personal'].includes(action);
  const clearFlag = isFinalizing ? 0 : (current.impactFlagged ? 1 : 0);
  const evidenceForSnap = isFinalizing ? await listEvidence(db, actor, current.id) : [];
  const snapshot = isFinalizing ? {...current, computedTables: preservedTables, approvalStatus: t.to, approvalStatusAr: APPROVAL_LABELS[t.to], contentStatus, contentStatusAr: CONTENT_LABELS[contentStatus], evidence: evidenceForSnap, approvedBy: actor.teacherId, approvedAt: now} : null;
  const stmts = [
    db.prepare(`UPDATE wisaa_reports SET approval_status=?, content_status=?, approved_version=?, impact_flagged=?, payload_json=?, updated_at=?
      WHERE id=? AND scope_id=? AND version=? AND approval_status=?`)
      .bind(t.to, contentStatus, approvedVersion, clearFlag, payloadJson, now, current.id, actor.scopeId, current.version, current.approvalStatus),
  ];
  if (isFinalizing) {
    // Only insert the snapshot when the report row has transitioned to this version & status (atomic in D1 batch).
    stmts.push(db.prepare(`INSERT INTO wisaa_report_versions (report_id, version, scope_id, snapshot_json, approved_by, approved_at)
      SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM wisaa_reports WHERE id=? AND scope_id=? AND version=? AND approval_status=? AND updated_at=?)`)
      .bind(current.id, current.version, actor.scopeId, JSON.stringify(snapshot), actor.teacherId, now, current.id, actor.scopeId, current.version, t.to, now));
  }
  const batchRes = await db.batch(stmts);
  if (!batchRes[0]?.meta?.changes) throw new WisaaError(409, 'concurrent_transition', 'نُفذ إجراء آخر على التقرير في الوقت نفسه؛ حدّث الصفحة.');
  const updated = await getReport(db, actor, current.id);
  await logEvent(db, updated, actor, action, current.approvalStatus, t.to, payload.returnReason, now);
  return updated;
}

async function markSourceChanged(db, actor, current, body, now) {
  if (current.ownerId !== actor.teacherId && actor.role !== 'director') throw new WisaaError(403, 'not_report_editor', 'لا تملك صلاحية هذا الإجراء.');
  if (['archived', 'in_review'].includes(current.approvalStatus)) throw new WisaaError(409, 'report_locked', 'لا يمكن تعديل تقرير مؤرشف أو قيد المراجعة.');
  if (body.expectedVersion !== undefined && Number(body.expectedVersion) !== current.version) throw new WisaaError(409, 'stale_version', 'تغيّر إصدار التقرير؛ حدّث الصفحة.');
  const res = await db.prepare(`UPDATE wisaa_reports SET impact_flagged=1, version=version+1, approval_status=CASE WHEN approval_status IN ('approved_internal','finalized_personal') THEN 'not_submitted' ELSE approval_status END, updated_at=?
    WHERE id=? AND scope_id=? AND version=?`).bind(now, current.id, actor.scopeId, current.version).run();
  if (!res.meta?.changes) throw new WisaaError(409, 'stale_version', 'تغيّر التقرير أثناء التحديث.');
  const updated = await getReport(db, actor, current.id);
  await logEvent(db, updated, actor, 'source_changed', current.approvalStatus, updated.approvalStatus, clip(body.reason, 500) || 'تغير مصدر البيانات', now);
  return updated;
}

export async function getSnapshot(db, actor, id, version) {
  const report = await getReport(db, actor, id);
  if (version === undefined || version === null || version === '') {
    if (
      report.approvedVersion !== null
      && Number(report.version) === Number(report.approvedVersion)
      && ['approved_internal', 'finalized_personal'].includes(report.approvalStatus)
    ) {
      const approvedRow = await db.prepare('SELECT snapshot_json FROM wisaa_report_versions WHERE report_id=? AND version=? AND scope_id=?')
        .bind(report.id, Number(report.approvedVersion), actor.scopeId).first();
      if (approvedRow) return {report, snapshot: JSON.parse(approvedRow.snapshot_json)};
    }
    return {report, snapshot: null};
  }
  const row = await db.prepare('SELECT snapshot_json FROM wisaa_report_versions WHERE report_id=? AND version=? AND scope_id=?')
    .bind(report.id, Number(version), actor.scopeId).first();
  if (!row) throw new WisaaError(404, 'version_not_found', 'لا توجد نسخة معتمدة بهذا الرقم.');
  return {report, snapshot: JSON.parse(row.snapshot_json)};
}

export async function listEvents(db, actor, id) {
  await getReport(db, actor, id);
  const {results} = await db.prepare('SELECT action, from_status fromStatus, to_status toStatus, version, reason, actor_id actorId, at FROM wisaa_report_events WHERE report_id=? AND scope_id=? ORDER BY at, rowid').bind(String(id), actor.scopeId).all();
  return results || [];
}

/** Lists both immutable approved snapshots and draft revision history with diff hints. */
export async function listReportVersions(db, actor, id) {
  const rawRow = await db.prepare('SELECT * FROM wisaa_reports WHERE id=? AND scope_id=?').bind(String(id), actor.scopeId).first();
  if (!rawRow || (rawRow.owner_id !== actor.teacherId && actor.role !== 'director')) {
    throw new WisaaError(404, 'report_not_found', 'التقرير غير موجود أو خارج نطاقك.');
  }
  const report = rowToReport(rawRow);
  const payload = JSON.parse(rawRow.payload_json);
  const snapsRes = await db.prepare(
    'SELECT version, approved_by approvedBy, approved_at approvedAt, snapshot_json snapshotJson FROM wisaa_report_versions WHERE report_id=? AND scope_id=? ORDER BY version DESC'
  ).bind(report.id, actor.scopeId).all();

  const approvedSnapshots = (snapsRes.results || []).map(s => {
    const snap = JSON.parse(s.snapshotJson);
    return {
      version: s.version,
      kind: 'approved_snapshot',
      approvedBy: s.approvedBy,
      approvedAt: s.approvedAt,
      title: snap.title,
      approvalStatusAr: snap.approvalStatusAr,
      factsChangedFromCurrent: snap.facts !== report.facts,
      sectionsCount: Array.isArray(snap.sections) ? snap.sections.length : 0,
    };
  });
  const approvedVerSet = new Set(approvedSnapshots.map(s => Number(s.version)));
  const draftRevisions = (Array.isArray(payload.revisionHistory) ? payload.revisionHistory : [])
    .filter(r => !approvedVerSet.has(Number(r.version)))
    .map(r => ({
      version: r.version,
      kind: 'draft_revision',
      at: r.at,
      by: r.by,
      title: r.title,
      factsChangedFromCurrent: r.facts !== report.facts,
      sectionsCount: Array.isArray(r.sections) ? r.sections.length : 0,
    })).reverse();

  return {reportId: report.id, currentVersion: report.version, approvedVersion: report.approvedVersion, impactFlagged: report.impactFlagged, approvedSnapshots, draftRevisions};
}

/** Restores title, facts, and non-computed sections from a prior version without modifying current computed sections or immutable snapshots. */
export async function restoreReportVersion(db, actor, id, body, now) {
  const rawRow = await db.prepare('SELECT * FROM wisaa_reports WHERE id=? AND scope_id=?').bind(String(id), actor.scopeId).first();
  if (!rawRow || (rawRow.owner_id !== actor.teacherId && actor.role !== 'director')) {
    throw new WisaaError(404, 'report_not_found', 'التقرير غير موجود أو خارج نطاقك.');
  }
  const current = rowToReport(rawRow);
  const rawPayload = JSON.parse(rawRow.payload_json);
  if (current.ownerId !== actor.teacherId && actor.role !== 'director') throw new WisaaError(403, 'not_report_editor', 'لا تملك صلاحية استعادة نسخة لهذا التقرير.');
  if (!EDITABLE.has(current.approvalStatus)) throw new WisaaError(409, 'report_locked', 'التقرير قيد المراجعة أو مؤرشف؛ لا يمكن الاستعادة الآن.');
  if (Number(body.expectedVersion) !== current.version) throw new WisaaError(409, 'stale_version', 'الإصدار الحالي تغيّر؛ حدّث الصفحة قبل الاستعادة.');

  const targetVer = Number(body.targetVersion);
  if (!Number.isInteger(targetVer) || targetVer < 1) throw new WisaaError(400, 'invalid_target_version', 'رقم النسخة المطلوبة للاستعادة غير صالح.');

  let source = null;
  const snapRow = await db.prepare('SELECT snapshot_json FROM wisaa_report_versions WHERE report_id=? AND version=? AND scope_id=?')
    .bind(current.id, targetVer, actor.scopeId).first();
  if (snapRow) source = JSON.parse(snapRow.snapshot_json);
  if (!source && Array.isArray(rawPayload.revisionHistory)) {
    source = rawPayload.revisionHistory.find(r => Number(r.version) === targetVer) || null;
  }
  if (!source) throw new WisaaError(404, 'version_not_found', `لم يُعثر على النسخة رقم ${targetVer} للاستعادة.`);

  const currentComputed = current.sections.filter(s => s.computed);
  const restoredNonComputed = (Array.isArray(source.sections) ? source.sections : [])
    .filter(s => !s?.computed && !currentComputed.some(c => c.id === s.id))
    .map(s => ({...s, computed: false, sourceRef: null}));
  const mergedSections = [...currentComputed, ...restoredNonComputed].slice(0, 30);

  const prevHistory = Array.isArray(rawPayload.revisionHistory) ? rawPayload.revisionHistory.slice(-14) : [];
  prevHistory.push({version: current.version, at: current.updatedAt, by: current.lastEditedBy, title: current.title, facts: current.facts, sections: current.sections});
  const nextPayload = {
    entryMode: current.entryMode,
    facts: clip(source.facts, 8000),
    sections: mergedSections,
    ...(Array.isArray(rawPayload.computedTables) && rawPayload.computedTables.length ? {computedTables: rawPayload.computedTables} : {}),
    proofType: current.proofType,
    lastEditedBy: actor.teacherId,
    revisionHistory: prevHistory,
  };
  const nextPayloadJson = fitReportPayloadJson(nextPayload);
  const nextStatus = ['approved_internal', 'finalized_personal'].includes(current.approvalStatus) ? 'not_submitted' : current.approvalStatus;
  const res = await db.prepare(`UPDATE wisaa_reports SET title=?, payload_json=?, content_status=?, approval_status=?, version=version+1, updated_at=?
    WHERE id=? AND scope_id=? AND version=?`)
    .bind(clip(source.title, 200) || current.title, nextPayloadJson, contentStatusFor(nextPayload), nextStatus, now, current.id, actor.scopeId, current.version).run();
  if (!res.meta?.changes) throw new WisaaError(409, 'stale_version', 'تغيّر التقرير أثناء الاستعادة.');
  const updated = await getReport(db, actor, current.id);
  await logEvent(db, updated, actor, 'restore', current.approvalStatus, nextStatus, `استعادة من النسخة ${targetVer}`, now);
  return updated;
}

function decodeXmlEntities(str) {
  return String(str || '').replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (m, ent) => {
    if (ent === 'amp') return '&';
    if (ent === 'lt') return '<';
    if (ent === 'gt') return '>';
    if (ent === 'quot') return '"';
    if (ent === 'apos') return "'";
    if (ent[0] === '#') {
      const code = ent[1] === 'x' || ent[1] === 'X' ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
      if (Number.isInteger(code) && code >= 0x09 && code <= 0x10FFFF) {
        try { return String.fromCodePoint(code); } catch { return m; }
      }
    }
    return m;
  });
}

/** Linear-time O(N) OOXML paragraph & text extractor (immune to quadratic regex ReDoS and handles self-closing tags). */
function extractDocxParagraphLines(xml, maxLines = 200) {
  const lines = [];
  const len = xml.length;
  let pos = 0;
  while (pos < len && lines.length < maxLines) {
    const pStart = xml.indexOf('<w:p', pos);
    if (pStart < 0) break;
    const nextChar = xml[pStart + 4];
    if (nextChar && nextChar !== '>' && nextChar !== '/' && nextChar !== ' ' && nextChar !== '\t' && nextChar !== '\r' && nextChar !== '\n') {
      pos = pStart + 4;
      continue;
    }
    const openEnd = xml.indexOf('>', pStart + 4);
    if (openEnd < 0) break;
    // Skip self-closing empty paragraph <w:p/> or <w:p .../>
    if (xml[openEnd - 1] === '/') {
      pos = openEnd + 1;
      continue;
    }
    const pClose = xml.indexOf('</w:p>', openEnd + 1);
    if (pClose < 0) break;

    // Extract all <w:t>...</w:t> runs inside [openEnd + 1, pClose) in linear time
    const texts = [];
    let tPos = openEnd + 1;
    while (tPos < pClose) {
      const tStart = xml.indexOf('<w:t', tPos);
      if (tStart < 0 || tStart >= pClose) break;
      const tNext = xml[tStart + 4];
      if (tNext && tNext !== '>' && tNext !== '/' && tNext !== ' ' && tNext !== '\t' && tNext !== '\r' && tNext !== '\n') {
        tPos = tStart + 4;
        continue;
      }
      const tOpenEnd = xml.indexOf('>', tStart + 4);
      if (tOpenEnd < 0 || tOpenEnd >= pClose) break;
      if (xml[tOpenEnd - 1] === '/') {
        tPos = tOpenEnd + 1;
        continue;
      }
      const tClose = xml.indexOf('</w:t>', tOpenEnd + 1);
      if (tClose < 0 || tClose > pClose) break;
      texts.push(decodeXmlEntities(xml.slice(tOpenEnd + 1, tClose)));
      tPos = tClose + 6;
    }
    const line = texts.join('').trim();
    if (line) lines.push(line);
    pos = pClose + 6;
  }
  return lines;
}

/**
 * Extracts editable draft section structure from either an uploaded `.docx` binary or pasted
 * plain-text form template (Entry Mode 4 — never fabricates facts).
 */
export async function parseUploadedReportStructure({ docxBytes = null, rawText = '' } = {}) {
  let lines = [];
  if (docxBytes && docxBytes.length) {
    let entries;
    try { entries = await readZip(docxBytes, {maxEntries: 120, maxTotalBytes: 4 * 1024 * 1024}); }
    catch (err) {
      if (err?.code === 'zip_bomb' || err?.status === 413) {
        throw new WisaaError(413, 'docx_too_large', 'حجم ملف Word المضغوط يتجاوز الحد الآمن المسموح.');
      }
      throw new WisaaError(422, 'invalid_docx', 'تعذر قراءة ملف Word (.docx)؛ تأكد أنه ملف Word صالح غير مشفر.');
    }
    const docData = entries instanceof Map ? entries.get('word/document.xml') : null;
    if (!docData) throw new WisaaError(422, 'invalid_docx', 'الملف لا يحتوي على word/document.xml.');
    if (docData.byteLength > MAX_UPLOAD_XML_BYTES) {
      throw new WisaaError(413, 'docx_xml_too_large', 'حجم محتوى المستند يتجاوز الحد المسموح (1.5 ميجابايت).');
    }
    const xml = new TextDecoder().decode(docData);
    lines = extractDocxParagraphLines(xml, 200);
  } else {
    const bounded = String(rawText || '').slice(0, MAX_UPLOAD_RAW_CHARS);
    let idx = 0;
    while (idx < bounded.length && lines.length < 200) {
      let nl = bounded.indexOf('\n', idx);
      if (nl < 0) nl = bounded.length;
      const line = bounded.slice(idx, nl).trim();
      if (line) lines.push(line);
      idx = nl + 1;
    }
  }
  if (!lines.length) {
    throw new WisaaError(422, 'empty_uploaded_form', 'لم يُعثر على عناوين أو فقرات في النموذج المرفق.');
  }
  const title = clip(lines[0].replace(/^#+\s*/, ''), 200);
  const sections = [];
  let cur = null;
  for (let i = 1; i < lines.length; i++) {
    const l = lines[i];
    const isHeading = /^#+\s+/.test(l) || /^[\d٠-٩]+[\)\.\-]\s+/.test(l) || (l.length <= 70 && l.endsWith(':'));
    if (isHeading) {
      if (cur) sections.push(cur);
      cur = {id: 'imp_' + (sections.length + 1), heading: clip(l.replace(/^#+\s*/, '').replace(/:$/, ''), 160), body: '', computed: false};
    } else {
      if (!cur) cur = {id: 'imp_' + (sections.length + 1), heading: 'بنود النموذج المستورد', body: '', computed: false};
      cur.body = cur.body ? `${cur.body}\n${l}` : l;
    }
    if (sections.length >= 25) break;
  }
  if (cur) sections.push(cur);
  if (!sections.length) {
    sections.push({id: 'imp_1', heading: 'البيانات المطلوبة من النموذج', body: '', computed: false});
  }
  return {
    title,
    sections: normalizeSections(sections),
    extractedLines: lines.length,
    noticeAr: 'استُخرج هيكل النموذج فقط كمسودة قابلة للتحرير؛ لم تُختلق أي وقائع أو أرقام غير واردة في الملف.',
  };
}

export async function addEvidence(db, actor, id, body, now) {
  const report = await getReport(db, actor, id);
  if (report.ownerId !== actor.teacherId && actor.role !== 'director') throw new WisaaError(403, 'not_report_editor', 'لا تملك صلاحية إضافة شواهد لهذا التقرير.');
  if (!['not_submitted', 'returned'].includes(report.approvalStatus)) throw new WisaaError(409, 'report_locked', 'لا يمكن إضافة شواهد إلى تقرير قيد المراجعة أو معتمد أو مؤرشف؛ افتح مسودة إصدار جديد أولًا.');
  const proofType = ['plan', 'execution', 'impact'].includes(body.proofType) ? body.proofType : null;
  if (!proofType) throw new WisaaError(400, 'proof_type_required', 'حدد نوع الشاهد: خطة أو تنفيذ أو أثر.');
  const title = clip(body.title, 200);
  if (title.length < 3) throw new WisaaError(400, 'evidence_title_required', 'اكتب وصفًا مختصرًا للشاهد.');
  let sourceUrl = null;
  if (body.sourceUrl) {
    let u;
    try { u = new URL(String(body.sourceUrl)); } catch { throw new WisaaError(400, 'invalid_evidence_url', 'رابط الشاهد غير صالح.'); }
    if (u.protocol !== 'https:' || u.username || u.password) throw new WisaaError(400, 'invalid_evidence_url', 'يُقبل رابط HTTPS صالح دون بيانات اعتماد مضمّنة.');
    sourceUrl = u.toString().slice(0, 500);
  }
  const occurredOn = /^\d{4}-\d{2}-\d{2}$/.test(String(body.occurredOn || '')) ? body.occurredOn : null;
  const evidence = {id: newId('evd'), proofType, title, description: clip(body.description, 1000), occurredOn, sourceUrl};
  await db.prepare('INSERT INTO wisaa_evidence (id, report_id, scope_id, proof_type, title, description, occurred_on, source_url, uploaded_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(evidence.id, report.id, actor.scopeId, proofType, title, evidence.description, occurredOn, sourceUrl, actor.teacherId, now).run();
  return evidence;
}

export async function listEvidence(db, actor, id) {
  await getReport(db, actor, id);
  const {results} = await db.prepare('SELECT id, proof_type proofType, title, description, occurred_on occurredOn, source_url sourceUrl, created_at createdAt FROM wisaa_evidence WHERE report_id=? AND scope_id=? ORDER BY created_at').bind(String(id), actor.scopeId).all();
  return results || [];
}

/**
 * Creates a `programs_initiatives` report directly from interactive activity / initiative evidence
 * WITHOUT requiring any exam (`wisaa.initiative_evidence.v1` contract).
 * Locks computed activity metrics (`computed: true`) with honest completed vs in-progress counts,
 * attaches structured participant evidence table, and auto-links submitted evidence items.
 */
export async function createInitiativeEvidenceReport(db, actor, body, now = Date.now()) {
  if (!body || typeof body !== 'object') {
    throw new WisaaError(400, 'invalid_request', 'بيانات شواهد المبادرة غير صالحة.');
  }
  let src = {...body};
  const opId = clip(body.operationId, 80);
  if (opId) {
    const opRow = await db.prepare("SELECT owner_id, result_json FROM wisaa_operations WHERE scope_id=? AND operation_id=? AND kind='initiative_evidence'")
      .bind(actor.scopeId, opId).first();
    if (!opRow || (opRow.owner_id !== actor.teacherId && actor.role !== 'director')) {
      throw new WisaaError(404, 'initiative_evidence_not_found', 'سجل شواهد المبادرة غير موجود في مساحتك.');
    }
    try {
      const saved = JSON.parse(opRow.result_json || '{}');
      src = {...saved, ...body};
    } catch {}
  }

  const initiativeId = clip(src.initiativeId || opId, 80);
  if (!initiativeId) {
    throw new WisaaError(400, 'initiative_id_required', 'معرّف المبادرة أو النشاط (initiativeId) مطلوب.');
  }
  const title = clip(src.title, 200);
  if (title.length < 2) {
    throw new WisaaError(400, 'title_required', 'عنوان تقرير المبادرة مطلوب.');
  }

  const safeNonNeg = v => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : null;
  };
  const rawParticipants = Array.isArray(src.participantSnapshots) ? src.participantSnapshots.slice(0, 150) : [];
  const participants = rawParticipants.map(p => {
    if (!p || typeof p !== 'object') return null;
    const name = clip(p.name, 120);
    if (!name) return null;
    const st = ['completed', 'in_progress', 'not_started', 'absent'].includes(String(p.status || '')) ? String(p.status) : 'in_progress';
    return {
      name,
      studentRef: p.studentRef ? clip(p.studentRef, 80) : null,
      status: st,
      stepsCompleted: safeNonNeg(p.stepsCompleted),
      totalSteps: safeNonNeg(p.totalSteps),
      note: clip(p.note, 200),
    };
  }).filter(Boolean);

  const completedCount = safeNonNeg(src.completedCount) ?? participants.filter(p => p.status === 'completed').length;
  const inProgressCount = safeNonNeg(src.inProgressCount) ?? participants.filter(p => p.status === 'in_progress').length;
  const transferMasteryCount = safeNonNeg(src.transferMasteryCount);
  const rawEvidence = Array.isArray(src.evidenceItems) ? src.evidenceItems.slice(0, 10) : [];

  if (completedCount === 0 && inProgressCount === 0 && participants.length === 0 && rawEvidence.length === 0) {
    throw new WisaaError(422, 'initiative_evidence_required', 'يلزم توفر شواهد نشاط فعلية (مشاركات مكتملة/قيد التنفيذ أو شواهد موثقة) قبل إنشاء تقرير المبادرة.');
  }

  const subject = clip(src.subject, 80) || null;
  const grade = clip(src.grade, 80) || null;
  const assignmentCode = clip(src.assignmentCode, 40) || null;
  const sourceRef = `initiative:${initiativeId}`;
  const totalParticipants = completedCount + inProgressCount;
  const completionPct = totalParticipants > 0 ? Math.round((completedCount / totalParticipants) * 10000) / 100 : null;

  const statusLabels = {
    completed: 'أتمّ النشاط',
    in_progress: 'قيد التنفيذ (غير مكتمل)',
    not_started: 'لم يبدأ',
    absent: 'غائب',
  };

  const metricLines = [
    'نوع التقرير: تقرير مبادرة ونشاط مبني على شواهد النشاط والتطبيق العملي دون الحاجة لاختبار.',
    `مرجع النشاط والمبادرة: ${sourceRef}${assignmentCode ? ` | رمز التكليف: ${assignmentCode}` : ''}`,
    ...(subject || grade ? [`النطاق التعليمي: ${[subject, grade].filter(Boolean).join(' | ')}`] : []),
    `إجمالي المشاركين المرصودين في النشاط: ${totalParticipants}`,
    `المكتملون بنجاح: ${completedCount}${completionPct !== null ? ` (${completionPct}%)` : ''}`,
    `قيد التنفيذ (لم يُكملوا بعد): ${inProgressCount}`,
    ...(transferMasteryCount !== null ? [`المتقنون لمهمة نقل الأثر المستقلة: ${transferMasteryCount}`] : []),
    inProgressCount > 0
      ? 'تنبيه أمانة القياس: المشاركون قيد التنفيذ لم يُحسبوا ضمن المكتملين ولم تُفترض لهم درجة اختبار.'
      : 'تنبيه أمانة القياس: جميع الأرقام مستخلصة من شواهد تنفيذ النشاط الموثقة دون استخدام اختبار تقليدي.',
  ];

  const computedTables = participants.length ? [{
    caption: 'سجل متابعة المشاركين في المبادرة (شواهد نشاط دون اختبار)',
    headers: ['المشارك', 'المعرّف', 'حالة التنفيذ', 'الخطوات المنجزة', 'شاهد / ملاحظة'],
    rows: participants.map(p => [
      p.name,
      p.studentRef || '—',
      statusLabels[p.status] || p.status,
      p.stepsCompleted !== null ? (p.totalSteps !== null ? `${p.stepsCompleted} من ${p.totalSteps}` : String(p.stepsCompleted)) : '—',
      p.note || '—',
    ]),
  }] : [];

  const observations = clip(src.observations, 4000)
    || 'أضف هنا ملاحظاتك الصفية حول تفاعل الطلاب والأثر العملي للمبادرة وخطوة الاستدامة المقترحة.';

  const factsSummary = [
    `تقرير مبادرة ونشاط عملي دون اختبار («${title}») مستند إلى شواهد النشاط بالمرجع (${sourceRef}).`,
    `أكمل النشاط ${completedCount} مشاركًا${inProgressCount > 0 ? ` مع ${inProgressCount} قيد التنفيذ` : ''}.`,
    transferMasteryCount !== null ? `حقق ${transferMasteryCount} مشاركًا إتقانًا في مهمة نقل الأثر.` : null,
  ].filter(Boolean).join(' ');

  const report = await createReport(db, actor, {
    family: 'programs_initiatives',
    entryMode: 'data',
    title: title.startsWith('تقرير') ? title : `تقرير مبادرة ونشاط — ${title}`,
    templateOrigin: src.templateOrigin || 'platform',
    documentIdentity: src.documentIdentity || (src.schoolName ? clip(src.schoolName, 160) : undefined),
    proofType: 'execution',
    facts: factsSummary,
    sections: [
      {
        id: 'initiative_metrics',
        heading: 'مؤشرات وشواهد تنفيذ المبادرة (محسوبة من النشاط دون اختبار)',
        body: metricLines.join('\n'),
        computed: true,
        sourceRef,
      },
      {
        id: 'initiative_observations',
        heading: 'توثيق الملاحظات الصفية والأثر التربوي (قابل للتحرير)',
        body: observations,
        computed: false,
      },
    ],
    computedTables,
  }, now, { allowComputed: true });

  const linkedEvidence = [];
  for (const ev of rawEvidence) {
    if (!ev || typeof ev !== 'object') continue;
    const evTitle = clip(ev.title, 200);
    if (evTitle.length < 3) continue;
    const proofType = ['plan', 'execution', 'impact'].includes(ev.proofType) ? ev.proofType : 'execution';
    const created = await addEvidence(db, actor, report.id, {
      proofType,
      title: evTitle,
      description: clip(ev.description, 1000),
      occurredOn: ev.occurredOn,
      sourceUrl: ev.sourceUrl,
    }, now);
    linkedEvidence.push(created);
  }

  return {
    report,
    evidence: linkedEvidence,
    sourceRef,
    examFree: true,
    counts: { completed: completedCount, inProgress: inProgressCount, total: totalParticipants, transferMastery: transferMasteryCount },
  };
}

/** Document model for Word/PDF built from ONE source: approved snapshot (with its frozen evidence) or current draft. */
export function exportModel(report, snapshot, evidence) {
  const src = snapshot || report;
  const isDraft = !snapshot;
  const frozenEvidence = snapshot && Array.isArray(snapshot.evidence) ? snapshot.evidence : evidence;
  const originDisplay = src.officialSourceRef ? `${src.templateOrigin} (${src.officialSourceRef})` : src.templateOrigin;
  const tables = [];
  if (Array.isArray(src.computedTables)) {
    for (const t of src.computedTables) {
      if (t && Array.isArray(t.headers) && Array.isArray(t.rows) && t.rows.length) {
        tables.push({caption: t.caption || 'سجل البيانات', headers: t.headers, rows: t.rows});
      }
    }
  }
  if (frozenEvidence.length) {
    tables.push({
      caption: 'الشواهد المرتبطة',
      headers: ['النوع', 'الوصف', 'التاريخ', 'المصدر'],
      rows: frozenEvidence.map(e => [{plan: 'خطة', execution: 'تنفيذ', impact: 'أثر'}[e.proofType], e.title, e.occurredOn || '—', e.sourceUrl || '—']),
    });
  }
  return {
    title: src.title,
    subtitle: isDraft ? `مسودة الإصدار ${report.version} — غير معتمدة` : `النسخة المعتمدة رقم ${snapshot.version}`,
    documentIdentity: src.documentIdentity,
    templateOrigin: originDisplay,
    contentStatus: CONTENT_LABELS[src.contentStatus] || src.contentStatus,
    approvalStatus: isDraft ? APPROVAL_LABELS[report.approvalStatus] : APPROVAL_LABELS[snapshot.approvalStatus],
    docVersion: 'v' + (snapshot ? snapshot.version : report.version),
    issuedAt: new Date(snapshot ? snapshot.approvedAt : report.updatedAt).toISOString().slice(0, 10),
    sections: [
      {heading: 'الوقائع المسجلة', body: src.facts || 'لم تُسجل وقائع بعد (مسودة ناقصة).'},
      ...(src.sections || []).map(s => ({heading: s.heading, body: s.body, sourceRef: s.sourceRef || (s.computed ? 'قسم محسوب' : null)})),
    ],
    tables,
  };
}
