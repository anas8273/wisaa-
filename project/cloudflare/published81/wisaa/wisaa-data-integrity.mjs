// Local database operations only: D1 batch is the transaction boundary. No provider
// or other external side effect is permitted inside one of these operations.
import {WisaaError, newId, sha256Hex} from './wisaa-http.mjs';

export function requireScopedActor(actor) {
  if (!actor?.teacherId || !actor?.scopeId) throw new WisaaError(401, 'authentication_required', 'سجّل الدخول إلى مساحة العمل قبل تنفيذ هذا الإجراء.');
}

export function operationIdentity(actor, kind, value) {
  requireScopedActor(actor);
  const id = String(value || '');
  if (!/^[A-Za-z0-9_.:-]{6,80}$/.test(id)) throw new WisaaError(400, 'operation_id_required', 'معرّف العملية مطلوب للحفظ الآمن؛ حدّث الصفحة ثم أعد المحاولة.');
  return `${kind}:${actor.teacherId}:${id}`;
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}
export const inputFingerprint = value => sha256Hex(JSON.stringify(canonical(value)));

export async function readCompletedOperation(db, actor, operationId, kind, inputHash) {
  requireScopedActor(actor);
  const row = await db.prepare('SELECT * FROM wisaa_operations WHERE scope_id=? AND operation_id=?').bind(actor.scopeId, operationId).first();
  if (!row) return null;
  if (row.owner_id !== actor.teacherId || row.kind !== kind || row.input_hash !== inputHash) {
    throw new WisaaError(409, 'operation_conflict', 'معرّف العملية مرتبط بمدخلات مختلفة. حدّث المصدر وابدأ عملية جديدة للتغيير المقصود.');
  }
  if (row.status !== 'completed') throw new WisaaError(409, 'operation_incomplete', 'حالة هذه العملية غير مكتملة؛ لا تبدأ نسخة مكررة قبل مراجعة حالتها.');
  try { return JSON.parse(row.result_json); }
  catch { throw new WisaaError(503, 'operation_result_unavailable', 'تعذر قراءة نتيجة العملية المحفوظة. احتفظ بمعرّفها وأعد المحاولة.'); }
}

export async function commitGuardedOperation(db, actor, {
  operationId, kind, inputHash, guardSql, guardBindings = [], statements, result, now,
  completionGuard = {sql: '1', bindings: []},
  staleCode = 'source_changed', staleMessage = 'تغيّر المصدر بعد المعاينة؛ حدّثه وراجع البيانات قبل التأكيد.',
}) {
  requireScopedActor(actor);
  const prior = await readCompletedOperation(db, actor, operationId, kind, inputHash);
  if (prior) return {result: prior, replayed: true};
  const claim = JSON.stringify({transactionToken: newId('txn')});
  const owned = {
    sql: "EXISTS (SELECT 1 FROM wisaa_operations WHERE scope_id=? AND operation_id=? AND owner_id=? AND kind=? AND status='running' AND result_json=?)",
    bindings: [actor.scopeId, operationId, actor.teacherId, kind, claim],
  };
  // A competing request can claim this identity only once. Its dependants all
  // match the winning token; the unique identity, every write and completion are
  // committed together, or D1 rolls the entire batch back.
  const batch = [
    db.prepare(`INSERT INTO wisaa_operations (scope_id,operation_id,owner_id,kind,input_hash,status,provider,result_json,created_at,updated_at)
      SELECT ?,?,?,?,?,'running','template',?,?,? WHERE ${guardSql}
      ON CONFLICT(scope_id,operation_id) DO NOTHING`).bind(actor.scopeId, operationId, actor.teacherId, kind, inputHash, claim, now, now, ...guardBindings),
    ...statements(owned),
    // The status CHECK aborts the whole batch if a service's recorded after-state
    // does not match the rows it actually wrote. It never stores an invalid state.
    db.prepare(`UPDATE wisaa_operations SET status=CASE WHEN (${completionGuard.sql}) THEN 'completed' ELSE 'integrity_check_failed' END,result_json=?,updated_at=? WHERE scope_id=? AND operation_id=? AND result_json=? AND status='running'`)
      .bind(...completionGuard.bindings, JSON.stringify(result), now, actor.scopeId, operationId, claim),
  ];
  try { await db.batch(batch); }
  catch (error) {
    // A transport error may occur after COMMIT. Recover the durable identity
    // first; a retry of this same identity is safe even if this read also fails.
    let recovered = null;
    try { recovered = await readCompletedOperation(db, actor, operationId, kind, inputHash); }
    catch (readError) { if (readError instanceof WisaaError && readError.status === 409) throw readError; }
    if (recovered) return {result: recovered, replayed: true, recovered: true};
    throw new WisaaError(503, 'operation_retryable', 'لم يتأكد حفظ العملية. أعد المحاولة بالمعرّف نفسه لاستعادة نتيجتها دون إنشاء نسخة مكررة.', {operationId, retrySameOperation: true});
  }
  const completed = await readCompletedOperation(db, actor, operationId, kind, inputHash);
  if (!completed) throw new WisaaError(409, staleCode, staleMessage);
  return {result: completed, replayed: completed.transactionOwner !== result.transactionOwner};
}

export async function entityRevision(db, scopeId, entityType, entityId) {
  const row = await db.prepare('SELECT revision FROM wisaa_entity_revisions WHERE scope_id=? AND entity_type=? AND entity_id=?')
    .bind(scopeId, entityType, entityId).first();
  return Number(row?.revision || 0);
}

export const revisionSql = "COALESCE((SELECT revision FROM wisaa_entity_revisions WHERE scope_id=? AND entity_type=? AND entity_id=?),0)=?";
