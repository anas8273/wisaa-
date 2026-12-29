// Explicit, scoped academic identity. Legacy records are never classified from a
// title, date or free-text term label; the director reviews and assigns their IDs.
import {WisaaError, newId} from './wisaa-http.mjs';
import {requireScopedActor, operationIdentity, inputFingerprint, readCompletedOperation, commitGuardedOperation} from './wisaa-data-integrity.mjs';

const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const TYPES = ['assessment', 'plan', 'live'];
const MAX_PREVIEW_ITEMS = 5000;
const MAX_ARCHIVE_SNAPSHOT_BYTES = 1500000;
function director(actor) {
  requireScopedActor(actor);
  if (!actor.schoolId || actor.scopeId !== `school:${actor.schoolId}` || actor.role !== 'director') throw new WisaaError(403, 'director_required', 'هذا الإجراء متاح لمدير المدرسة داخل مساحة مدرسته فقط.');
}
function id(value, label) {
  const text = String(value || '').replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).trim();
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(text)) throw new WisaaError(400, 'academic_identity_required', `حدّد ${label} بمعرّف مستقل صالح.`);
  return text;
}
function termView(r) { return {termId: r.term_id, yearId: r.year_id, termLabel: r.term_label, version: Number(r.version), status: r.status, createdAt: Number(r.created_at), updatedAt: Number(r.updated_at)}; }
async function ownedTerm(db, actor, termId) {
  const row = await db.prepare('SELECT * FROM wisaa_academic_terms WHERE scope_id=? AND term_id=?').bind(actor.scopeId, id(termId, 'الفصل')).first();
  if (!row) throw new WisaaError(404, 'academic_term_not_found', 'الفصل غير موجود في مساحة هذه المدرسة.');
  return row;
}

export async function listAcademicTerms(db, actor) {
  director(actor);
  const {results = []} = await db.prepare('SELECT * FROM wisaa_academic_terms WHERE scope_id=? ORDER BY year_id DESC,created_at DESC,term_id').bind(actor.scopeId).all();
  const archived = results.filter(row => row.status === 'archived');
  const receipts = archived.length ? (await db.prepare(`SELECT json_extract(payload,'$.termId') AS termId,json_extract(payload,'$.archiveId') AS archiveId,
      json_extract(payload,'$.snapshotVersion') AS snapshotVersion,json_type(payload,'$.restored') AS restored,
      COALESCE(json_extract(payload,'$.termAfter.version'),0) AS afterVersion
    FROM (SELECT CASE WHEN json_valid(result_json) THEN result_json ELSE '{}' END AS payload,created_at,operation_id FROM wisaa_operations WHERE scope_id=? AND kind='term_rollover' AND status='completed')
    WHERE json_extract(payload,'$.termId') IN (SELECT term_id FROM wisaa_academic_terms WHERE scope_id=? AND status='archived')
    ORDER BY afterVersion DESC,created_at DESC,operation_id DESC`).bind(actor.scopeId, actor.scopeId).all()).results || [] : [];
  const latest = new Map();
  for (const receipt of receipts) if (!latest.has(receipt.termId)) latest.set(receipt.termId, receipt);
  return {terms: results.map(row => {
    const term = termView(row);
    if (term.status !== 'archived') return term;
    const receipt = latest.get(term.termId);
    const available = receipt?.snapshotVersion === 1 && !receipt.restored && receipt.afterVersion === term.version;
    return {...term, archiveId: available ? receipt.archiveId : null,
      ...(!available ? {restoreUnavailableReason: receipt?.snapshotVersion === 1 ? 'changed_since_archive' : 'archive_snapshot_missing'} : {})};
  })};
}

export async function createAcademicTerm(db, actor, body, now = Date.now()) {
  director(actor);
  const termId = id(body?.termId, 'الفصل'), yearId = id(body?.yearId, 'العام الدراسي'), termLabel = clip(body?.termLabel, 80);
  if (termLabel.length < 3) throw new WisaaError(400, 'term_label_required', 'اكتب اسم الفصل (3 أحرف على الأقل).');
  await db.prepare(`INSERT INTO wisaa_academic_terms(scope_id,term_id,year_id,term_label,version,status,created_at,updated_at)
    VALUES(?,?,?,?,1,'open',?,?) ON CONFLICT(scope_id,term_id) DO NOTHING`).bind(actor.scopeId, termId, yearId, termLabel, now, now).run();
  const row = await ownedTerm(db, actor, termId);
  if (row.year_id !== yearId || row.term_label !== termLabel) throw new WisaaError(409, 'academic_term_identity_conflict', 'معرّف الفصل مسجل بهوية أخرى؛ اختر الفصل الموجود أو أنشئ معرفًا مستقلًا.');
  return {term: termView(row)};
}

function activeEntitiesSql(activeOnly = true) {
  const tables = [
    ['wisaa_saved_assessments', 'assessment', 'q.status', "q.status IN ('draft','assigned')"],
    ['wisaa_entities', 'plan', 'q.status', "q.entity_type='plan' AND q.status!='archived'"],
    ['wisaa_live_sessions', 'live', 'q.state', "q.state IN ('lobby','live')"],
  ];
  return tables.map(([table, type, state, active]) => `SELECT '${type}' AS entity_type,q.id AS entity_id,q.title,${state} AS status,
    COALESCE(r.revision,0) AS version,COALESCE(a.version,0) AS assignment_version,a.term_id,t.year_id,q.updated_at
    FROM ${table} q
    LEFT JOIN wisaa_entity_revisions r ON r.scope_id=q.scope_id AND r.entity_type='${type}' AND r.entity_id=q.id
    LEFT JOIN wisaa_term_assignments a ON a.scope_id=q.scope_id AND a.entity_type='${type}' AND a.entity_id=q.id
    LEFT JOIN wisaa_academic_terms t ON t.scope_id=a.scope_id AND t.term_id=a.term_id
    WHERE q.scope_id=? AND ${activeOnly ? active : type === 'plan' ? "q.entity_type='plan'" : '1'}`).join(' UNION ALL ');
}
function entityView(r) {
  return {entityType: r.entity_type, entityId: r.entity_id, title: r.title, status: r.status, version: Number(r.version), assignmentVersion: Number(r.assignment_version), termId: r.term_id || null, yearId: r.year_id || null, updatedAt: Number(r.updated_at)};
}
function savedJson(value) {
  const json = JSON.stringify(value);
  if (new TextEncoder().encode(json).length > MAX_ARCHIVE_SNAPSHOT_BYTES) throw new WisaaError(413, 'term_snapshot_limit', 'يتجاوز سجل هذا الفصل حد الحفظ الآمن للمعاينة والاسترجاع؛ قسّم نطاق الفصل قبل الأرشفة. لم تُحفظ قائمة جزئية.');
  return json;
}
function prepareRestoreStorage(receipt, {eventId, reason, now, transactionOwner}) {
  // The original archive retains the full earlier history. This event records
  // only its own before/after transition, avoiding a third copy of every state.
  const restoredItems = receipt.archivedItems.map(item => ({entityType: item.entityType, entityId: item.entityId, title: item.title,
    assignmentVersion: item.assignmentVersion, before: item.after,
    restored: {status: item.before.status, version: item.after.version + 1, updatedAt: now}}));
  const term = {...receipt.termAfter, status: receipt.termBefore.status, version: receipt.termAfter.version + restoredItems.length + 1, updatedAt: now};
  const result = {eventId, archiveId: receipt.archiveId, termId: term.termId, yearId: term.yearId, termLabel: term.termLabel,
    action: 'restore', reason, term, restoredCounts: itemCounts(restoredItems), restoredItems, transactionOwner,
    noteAr: `استُرجعت حالة «${term.termLabel}» قبل الأرشفة للعناصر ${restoredItems.length} التي أغلقتها هذه العملية فقط. حُفظت الدرجات والتقارير واعتماداتها دون تغيير.`};
  // Actor and reason already live in the restore event and operation. Keeping a
  // stable event reference here avoids copying unbounded actor metadata twice.
  return {result, resultJson: savedJson(result), markedReceipt: savedJson({...receipt, restored: {eventId, at: now}})};
}
export function prepareTermArchiveStorage(receipt) {
  const resultJson = savedJson(receipt);
  // A successful archive must leave room for every permitted later restore.
  // Six JSON bytes per UTF-16 code unit bounds even escaped controls in the
  // clipped 300-unit reason. Generated IDs are below 80 ASCII chars; Date.now
  // is a safe integer. The same serializer constructs the actual restore.
  const maximum = prepareRestoreStorage(receipt, {eventId: 'x'.repeat(80), reason: '\u0000'.repeat(300), now: Number.MAX_SAFE_INTEGER, transactionOwner: 'x'.repeat(80)});
  const bytes = value => new TextEncoder().encode(value).length;
  return {resultJson, capacity: {archiveBytes: bytes(resultJson), maximumRestoreBytes: bytes(maximum.resultJson), maximumMarkedArchiveBytes: bytes(maximum.markedReceipt), restorableItems: maximum.result.restoredItems.length}};
}
function itemCounts(items) {
  return {assessments: items.filter(i => i.entityType === 'assessment').length, plans: items.filter(i => i.entityType === 'plan').length, liveSessions: items.filter(i => i.entityType === 'live').length};
}
function archiveStateGuard(actor, term, items, state) {
  const wanted = items.map(item => ({entityType: item.entityType, entityId: item.entityId, assignmentVersion: item.assignmentVersion, ...item[state]}));
  return {
    sql: `EXISTS (SELECT 1 FROM wisaa_academic_terms WHERE scope_id=? AND term_id=? AND year_id=? AND term_label=? AND version=? AND status=? AND updated_at=?)
      AND (SELECT COUNT(*) FROM json_each(?) wanted JOIN (${activeEntitiesSql(false)}) current
        ON current.entity_type=json_extract(wanted.value,'$.entityType') AND current.entity_id=json_extract(wanted.value,'$.entityId')
        AND current.status=json_extract(wanted.value,'$.status') AND current.version=json_extract(wanted.value,'$.version')
        AND current.assignment_version=json_extract(wanted.value,'$.assignmentVersion') AND current.updated_at=json_extract(wanted.value,'$.updatedAt')
        AND current.term_id=?)=?`,
    bindings: [actor.scopeId, term.termId, term.yearId, term.termLabel, term.version, term.status, term.updatedAt,
      JSON.stringify(wanted), actor.scopeId, actor.scopeId, actor.scopeId, term.termId, items.length],
  };
}
async function requireArchiveState(db, actor, receipt) {
  const guard = archiveStateGuard(actor, receipt.termAfter, receipt.archivedItems, 'after');
  const row = await db.prepare(`SELECT (${guard.sql}) AS valid`).bind(...guard.bindings).first();
  if (!row?.valid) throw new WisaaError(409, 'term_restore_changed', 'تغيّرت حالة الفصل أو أحد عناصره أو إصداره بعد الأرشفة؛ لا يمكن استرجاع هذه القائمة. حدّث الصفحة وراجع السجلات.');
  return guard;
}
async function ownedArchive(db, actor, archiveId, allowRestored = false) {
  const row = await db.prepare("SELECT operation_id,result_json FROM wisaa_operations WHERE scope_id=? AND kind='term_rollover' AND status='completed' AND CASE WHEN json_valid(result_json) THEN COALESCE(json_extract(result_json,'$.archiveId'),json_extract(result_json,'$.eventId')) END=? ORDER BY created_at DESC LIMIT 1")
    .bind(actor.scopeId, id(archiveId, 'الأرشفة')).first();
  if (!row) throw new WisaaError(404, 'term_archive_not_found', 'عملية الأرشفة غير موجودة في مساحة هذه المدرسة.');
  const receipt = JSON.parse(row.result_json);
  if (receipt.snapshotVersion !== 1 || !receipt.termBefore || !receipt.termAfter || !Array.isArray(receipt.archivedItems)) throw new WisaaError(422, 'term_restore_unavailable', 'هذه أرشفة قديمة لا تملك سجلًا كاملًا للحالة قبل الإغلاق وبعده؛ لا يمكن استرجاعها آليًا بالتخمين.');
  if (receipt.restored && !allowRestored) throw new WisaaError(409, 'term_already_restored', 'استُرجعت هذه الأرشفة بالفعل؛ حدّث قائمة الفصول.');
  return {...row, receipt};
}

export async function listTermAssignableEntities(db, actor, {unclassifiedOnly = true, termId = null, cursor = null, limit = 200} = {}) {
  director(actor);
  const filters = [], binds = [actor.scopeId, actor.scopeId, actor.scopeId];
  if (unclassifiedOnly) filters.push('term_id IS NULL');
  if (termId) { filters.push('term_id=?'); binds.push(id(termId, 'الفصل')); }
  if (cursor) {
    const match = /^(assessment|plan|live):([A-Za-z0-9_-]{1,80})$/.exec(String(cursor));
    if (!match) throw new WisaaError(400, 'invalid_cursor', 'مؤشر الصفحة غير صالح.');
    filters.push('(entity_type>? OR (entity_type=? AND entity_id>?))'); binds.push(match[1], match[1], match[2]);
  }
  const size = Math.max(1, Math.min(500, Math.trunc(Number(limit)) || 200));
  const {results = []} = await db.prepare(`SELECT * FROM (${activeEntitiesSql()}) ${filters.length ? 'WHERE ' + filters.join(' AND ') : ''} ORDER BY entity_type,entity_id LIMIT ?`).bind(...binds, size + 1).all();
  const items = results.slice(0, size).map(entityView), hasMore = results.length > size;
  return {items, hasMore, nextCursor: hasMore ? `${items.at(-1).entityType}:${items.at(-1).entityId}` : null};
}

export async function assignEntitiesToAcademicTerm(db, actor, body, now = Date.now()) {
  director(actor);
  const termId = id(body?.termId, 'الفصل'), expectedTermVersion = Number(body?.expectedTermVersion);
  if (!Number.isInteger(expectedTermVersion) || expectedTermVersion < 1) throw new WisaaError(422, 'term_version_required', 'حدّث قائمة الفصول قبل تصنيف العناصر.');
  if (!Array.isArray(body?.items) || !body.items.length || body.items.length > 500) throw new WisaaError(422, 'term_items_required', 'اختر من عنصر إلى 500 عنصر ظاهر لتصنيفها صراحةً.');
  const seen = new Set();
  const items = body.items.map(item => {
    if (!TYPES.includes(item?.entityType)) throw new WisaaError(422, 'invalid_term_item_type', 'نوع أحد العناصر غير صالح.');
    const entityId = id(item.entityId, 'العنصر'), expectedVersion = Number(item.expectedVersion), expectedAssignmentVersion = Number(item.expectedAssignmentVersion);
    if (!Number.isInteger(expectedVersion) || expectedVersion < 0 || !Number.isInteger(expectedAssignmentVersion) || expectedAssignmentVersion < 0) throw new WisaaError(422, 'term_item_version_required', 'حدّث قائمة العناصر لتثبيت مراجعتها قبل التصنيف.');
    const key = `${item.entityType}:${entityId}`;
    if (seen.has(key)) throw new WisaaError(422, 'duplicate_term_item', 'تكرر العنصر داخل قائمة التصنيف.');
    seen.add(key);
    return {entityType: item.entityType, entityId, expectedVersion, expectedAssignmentVersion};
  }).sort((a, b) => (a.entityType + a.entityId).localeCompare(b.entityType + b.entityId));
  const operationId = operationIdentity(actor, 'term_assignment', body.operationId);
  const inputHash = await inputFingerprint({termId, expectedTermVersion, items});
  const prior = await readCompletedOperation(db, actor, operationId, 'term_assignment', inputHash);
  if (prior) return {...prior, term: termView(await ownedTerm(db, actor, termId)), operation: {state: 'completed', replayed: true}};
  const term = await ownedTerm(db, actor, termId);
  if (term.status !== 'open') throw new WisaaError(409, 'academic_term_archived', 'الفصل مؤرشف؛ لا يمكن إضافة عناصر جديدة إليه.');
  const itemsJson = JSON.stringify(items);
  const guardSql = `EXISTS (SELECT 1 FROM wisaa_academic_terms WHERE scope_id=? AND term_id=? AND version=? AND status='open')
    AND (SELECT COUNT(*) FROM json_each(?) wanted JOIN (${activeEntitiesSql()}) current
      ON current.entity_type=json_extract(wanted.value,'$.entityType') AND current.entity_id=json_extract(wanted.value,'$.entityId')
      AND current.version=json_extract(wanted.value,'$.expectedVersion') AND current.assignment_version=json_extract(wanted.value,'$.expectedAssignmentVersion'))=?`;
  const committed = await commitGuardedOperation(db, actor, {
    operationId, kind: 'term_assignment', inputHash, guardSql,
    guardBindings: [actor.scopeId, termId, expectedTermVersion, itemsJson, actor.scopeId, actor.scopeId, actor.scopeId, items.length],
    now, result: {termId, assignedCount: items.length, transactionOwner: newId('assign')},
    staleCode: 'term_assignment_changed', staleMessage: 'تغيّر الفصل أو أحد العناصر بعد عرضه؛ حدّث القائمة وراجع التصنيف قبل التأكيد.',
    statements: guard => [db.prepare(`INSERT INTO wisaa_term_assignments(scope_id,entity_type,entity_id,term_id,version,assigned_by,created_at,updated_at)
      SELECT ?,json_extract(item.value,'$.entityType'),json_extract(item.value,'$.entityId'),?,1,?,?,? FROM json_each(?) item WHERE ${guard.sql}
      ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET term_id=excluded.term_id,version=wisaa_term_assignments.version+1,assigned_by=excluded.assigned_by,updated_at=excluded.updated_at`)
      .bind(actor.scopeId, termId, actor.teacherId, now, now, itemsJson, ...guard.bindings)],
  });
  return {...committed.result, term: termView(await ownedTerm(db, actor, termId)), operation: {state: 'completed', replayed: committed.replayed}};
}

export async function previewTermRollover(db, actor, body, now = Date.now()) {
  director(actor);
  const row = await ownedTerm(db, actor, body?.termId);
  if (row.status !== 'open') throw new WisaaError(409, 'academic_term_archived', 'هذا الفصل مؤرشف بالفعل.');
  const {results = []} = await db.prepare(`SELECT * FROM (${activeEntitiesSql()}) WHERE term_id=? ORDER BY entity_type,entity_id LIMIT ?`)
    .bind(actor.scopeId, actor.scopeId, actor.scopeId, row.term_id, MAX_PREVIEW_ITEMS + 1).all();
  if (results.length > MAX_PREVIEW_ITEMS) throw new WisaaError(413, 'term_preview_limit', 'يتجاوز الفصل 5000 عنصر؛ يلزم تقسيم نطاقه قبل الأرشفة. لم تُعد معاينة جزئية.');
  const current = await ownedTerm(db, actor, row.term_id);
  if (current.version !== row.version) throw new WisaaError(409, 'term_changed', 'تغيّر الفصل أثناء إعداد القائمة؛ أعد المعاينة.');
  const items = results.map(entityView);
  const unclassified = await db.prepare(`SELECT COUNT(*) AS n FROM (${activeEntitiesSql()}) WHERE term_id IS NULL`).bind(actor.scopeId, actor.scopeId, actor.scopeId).first();
  const previewId = newId('term_preview');
  const confirmationToken = await inputFingerprint({scopeId: actor.scopeId, teacherId: actor.teacherId, term: termView(row), items});
  const preview = {previewId, term: termView(row), items,
    counts: itemCounts(items),
    unclassifiedCount: Number(unclassified?.n || 0), expiresAt: now + 15 * 60 * 1000, expectedTermVersion: Number(row.version), confirmationToken};
  await db.prepare(`INSERT INTO wisaa_operations(scope_id,operation_id,owner_id,kind,input_hash,status,provider,result_json,created_at,updated_at)
    VALUES(?,?,?,'term_rollover_preview',?,'completed','template',?,?,?)`)
    .bind(actor.scopeId, `term_preview:${previewId}`, actor.teacherId, confirmationToken, savedJson(preview), now, now).run();
  return preview;
}

export async function performTermRollover(db, actor, body, now = Date.now()) {
  director(actor);
  if (body?.confirmed !== true) throw new WisaaError(422, 'term_confirmation_required', 'راجع قائمة الأثر ثم أكّد الأرشفة صراحةً.');
  const previewId = id(body?.previewId, 'المعاينة'), confirmationToken = clip(body?.confirmationToken, 100);
  const operationId = operationIdentity(actor, 'term_rollover', body.operationId);
  const reason = clip(body.reason, 300);
  const inputHash = await inputFingerprint({previewId, confirmationToken, reason});
  const prior = await readCompletedOperation(db, actor, operationId, 'term_rollover', inputHash);
  if (prior) return {...prior, operation: {state: 'completed', replayed: true}};
  const stored = await db.prepare("SELECT result_json FROM wisaa_operations WHERE scope_id=? AND operation_id=? AND owner_id=? AND kind='term_rollover_preview' AND status='completed'")
    .bind(actor.scopeId, `term_preview:${previewId}`, actor.teacherId).first();
  let preview = null;
  try { preview = stored && JSON.parse(stored.result_json); } catch {}
  if (!preview || preview.confirmationToken !== confirmationToken) throw new WisaaError(409, 'term_preview_required', 'لم تطابق المعاينة هذه القائمة؛ أعد معاينة الفصل قبل التأكيد.');
  if (now > preview.expiresAt) throw new WisaaError(409, 'term_preview_expired', 'انتهت صلاحية المعاينة؛ أعد عرض الأثر قبل الأرشفة.');
  const termId = preview.term.termId;
  const preservedReports = Number((await db.prepare('SELECT COUNT(*) AS n FROM wisaa_reports WHERE scope_id=?').bind(actor.scopeId).first())?.n || 0);
  const preservedSubmissions = Number((await db.prepare('SELECT COUNT(*) AS n FROM wisaa_assessment_submissions WHERE scope_id=?').bind(actor.scopeId).first())?.n || 0);
  const eventId = newId('sev');
  const archivedItems = preview.items.map(item => ({entityType: item.entityType, entityId: item.entityId, title: item.title, termId, assignmentVersion: item.assignmentVersion,
    before: {status: item.status, version: item.version, updatedAt: item.updatedAt},
    after: {status: item.entityType === 'assessment' ? 'closed' : item.entityType === 'plan' ? 'archived' : 'ended', version: item.version + 1, updatedAt: now}}));
  const termBefore = preview.term, termAfter = {...termBefore, status: 'archived', version: termBefore.version + archivedItems.length + 1, updatedAt: now};
  const beforeGuard = archiveStateGuard(actor, termBefore, archivedItems, 'before');
  const result = {eventId, archiveId: eventId, snapshotVersion: 1, termBefore, termAfter, archivedItems,
    termId, yearId: preview.term.yearId, termLabel: preview.term.termLabel, reason: reason || `أرشفة نهاية ${preview.term.termLabel}`,
    archivedAssessments: preview.counts.assessments, archivedPlans: preview.counts.plans, closedLiveSessions: preview.counts.liveSessions,
    preservedReports, preservedSubmissions, excludedUnclassifiedCount: preview.unclassifiedCount, previewId,
    noteAr: `اكتملت أرشفة «${preview.term.termLabel}» للعناصر ${preview.items.length} التي راجعتها فقط. حُفظ سجل الحالة قبل الإغلاق وبعده لاسترجاعها ما دامت السجلات لم تتغير، وحُفظت التقارير والتسليمات.`,
    transactionOwner: newId('rollover')};
  const {resultJson} = prepareTermArchiveStorage(result);
  const ids = type => JSON.stringify(preview.items.filter(item => item.entityType === type).map(item => item.entityId));
  const committed = await commitGuardedOperation(db, actor, {
    operationId, kind: 'term_rollover', inputHash, now, result,
    guardSql: beforeGuard.sql, guardBindings: beforeGuard.bindings,
    completionGuard: archiveStateGuard(actor, termAfter, archivedItems, 'after'),
    staleCode: 'term_changed', staleMessage: 'تغيّر محتوى الفصل أو تصنيف أحد عناصره بعد المعاينة؛ أعد عرض الأثر وراجع القائمة قبل التأكيد.',
    statements: guard => [
      db.prepare(`UPDATE wisaa_saved_assessments SET status='closed',updated_at=? WHERE scope_id=? AND id IN (SELECT value FROM json_each(?)) AND status IN ('draft','assigned') AND ${guard.sql}`).bind(now, actor.scopeId, ids('assessment'), ...guard.bindings),
      db.prepare(`UPDATE wisaa_entities SET status='archived',updated_at=? WHERE scope_id=? AND entity_type='plan' AND id IN (SELECT value FROM json_each(?)) AND status!='archived' AND ${guard.sql}`).bind(now, actor.scopeId, ids('plan'), ...guard.bindings),
      db.prepare(`UPDATE wisaa_live_sessions SET state='ended',updated_at=? WHERE scope_id=? AND id IN (SELECT value FROM json_each(?)) AND state IN ('lobby','live') AND ${guard.sql}`).bind(now, actor.scopeId, ids('live'), ...guard.bindings),
      db.prepare(`UPDATE wisaa_academic_terms SET status='archived',version=version+1,updated_at=? WHERE scope_id=? AND term_id=? AND ${guard.sql}`).bind(now, actor.scopeId, termId, ...guard.bindings),
      db.prepare(`INSERT INTO wisaa_school_events(id,scope_id,school_id,actor_id,event_type,term_label,payload_json,created_at)
        SELECT ?,?,?,?,'term_rollover',?,?,? WHERE ${guard.sql}`)
        .bind(eventId, actor.scopeId, actor.schoolId, actor.teacherId, preview.term.termLabel, resultJson, now, ...guard.bindings),
    ],
  });
  return {...committed.result, operation: {state: 'completed', replayed: committed.replayed}};
}

export async function previewTermRolloverRestore(db, actor, body, now = Date.now()) {
  director(actor);
  const {receipt} = await ownedArchive(db, actor, body?.archiveId);
  await requireArchiveState(db, actor, receipt);
  const items = receipt.archivedItems.map(item => ({entityType: item.entityType, entityId: item.entityId, title: item.title,
    beforeStatus: item.before.status, afterStatus: item.after.status, beforeVersion: item.before.version, afterVersion: item.after.version}));
  const previewId = newId('term_restore_preview');
  const confirmationToken = await inputFingerprint({scopeId: actor.scopeId, teacherId: actor.teacherId, archiveId: receipt.archiveId, term: receipt.termAfter, items});
  const preview = {previewId, confirmationToken, archiveId: receipt.archiveId, term: receipt.termAfter, items, counts: itemCounts(items), expiresAt: now + 15 * 60 * 1000};
  await db.prepare(`INSERT INTO wisaa_operations(scope_id,operation_id,owner_id,kind,input_hash,status,provider,result_json,created_at,updated_at)
    VALUES(?,?,?,'term_rollover_restore_preview',?,'completed','template',?,?,?)`)
    .bind(actor.scopeId, `term_restore_preview:${previewId}`, actor.teacherId, confirmationToken, savedJson(preview), now, now).run();
  return preview;
}

export async function performTermRolloverRestore(db, actor, body, now = Date.now()) {
  director(actor);
  if (body?.confirmed !== true) throw new WisaaError(422, 'term_restore_confirmation_required', 'راجع قائمة الاسترجاع ثم أكّد إعادة الحالة السابقة صراحةً.');
  const previewId = id(body?.previewId, 'المعاينة'), confirmationToken = clip(body?.confirmationToken, 100), reason = clip(body?.reason, 300);
  if (reason.length < 5) throw new WisaaError(422, 'term_restore_reason_required', 'اكتب سبب استرجاع الفصل (5 أحرف على الأقل) لحفظه في سجل المدرسة.');
  const operationId = operationIdentity(actor, 'term_rollover_restore', body?.operationId);
  const inputHash = await inputFingerprint({previewId, confirmationToken, reason});
  const prior = await readCompletedOperation(db, actor, operationId, 'term_rollover_restore', inputHash);
  if (prior) return {...prior, operation: {state: 'completed', replayed: true}};
  const stored = await db.prepare("SELECT result_json FROM wisaa_operations WHERE scope_id=? AND operation_id=? AND owner_id=? AND kind='term_rollover_restore_preview' AND status='completed'")
    .bind(actor.scopeId, `term_restore_preview:${previewId}`, actor.teacherId).first();
  let preview = null;
  try { preview = stored && JSON.parse(stored.result_json); } catch {}
  if (!preview || preview.confirmationToken !== confirmationToken) throw new WisaaError(409, 'term_restore_preview_required', 'لم تطابق المعاينة قائمة الاسترجاع؛ أعد معاينتها قبل التأكيد.');
  if (now > preview.expiresAt) throw new WisaaError(409, 'term_restore_preview_expired', 'انتهت صلاحية معاينة الاسترجاع؛ أعد عرض الأثر قبل التأكيد.');
  const archive = await ownedArchive(db, actor, preview.archiveId, true), receipt = archive.receipt;
  if (receipt.restored) {
    const recovered = await readCompletedOperation(db, actor, operationId, 'term_rollover_restore', inputHash);
    if (recovered) return {...recovered, operation: {state: 'completed', replayed: true}};
    throw new WisaaError(409, 'term_already_restored', 'استُرجعت هذه الأرشفة بالفعل؛ حدّث قائمة الفصول.');
  }
  const beforeGuard = archiveStateGuard(actor, receipt.termAfter, receipt.archivedItems, 'after');
  const eventId = newId('sev');
  const {result, resultJson, markedReceipt} = prepareRestoreStorage(receipt, {eventId, reason, now, transactionOwner: newId('restore')});
  const {term, restoredItems} = result;
  const itemsJson = JSON.stringify(restoredItems.map(item => ({entityType: item.entityType, entityId: item.entityId, status: item.restored.status})));
  const committed = await commitGuardedOperation(db, actor, {
    operationId, kind: 'term_rollover_restore', inputHash, now, result,
    guardSql: `${beforeGuard.sql} AND EXISTS (SELECT 1 FROM wisaa_operations WHERE scope_id=? AND operation_id=? AND kind='term_rollover' AND status='completed' AND result_json=?)`,
    guardBindings: [...beforeGuard.bindings, actor.scopeId, archive.operation_id, archive.result_json],
    completionGuard: archiveStateGuard(actor, term, restoredItems, 'restored'),
    staleCode: 'term_restore_changed', staleMessage: 'تغيّرت حالة الفصل أو أحد عناصره بعد معاينة الاسترجاع؛ لم يُسترجع أي عنصر. حدّث الصفحة وراجع السجلات.',
    statements: guard => [
      ...[['wisaa_saved_assessments', 'assessment', 'status'], ['wisaa_entities', 'plan', 'status'], ['wisaa_live_sessions', 'live', 'state']].map(([table, type, column]) =>
        db.prepare(`UPDATE ${table} SET ${column}=(SELECT json_extract(item.value,'$.status') FROM json_each(?) item WHERE json_extract(item.value,'$.entityType')=? AND json_extract(item.value,'$.entityId')=${table}.id),updated_at=?
          WHERE scope_id=? ${type === 'plan' ? "AND entity_type='plan'" : ''} AND id IN (SELECT json_extract(item.value,'$.entityId') FROM json_each(?) item WHERE json_extract(item.value,'$.entityType')=?) AND ${guard.sql}`)
          .bind(itemsJson, type, now, actor.scopeId, itemsJson, type, ...guard.bindings)),
      db.prepare(`UPDATE wisaa_academic_terms SET status=?,version=version+1,updated_at=? WHERE scope_id=? AND term_id=? AND ${guard.sql}`)
        .bind(receipt.termBefore.status, now, actor.scopeId, term.termId, ...guard.bindings),
      db.prepare(`UPDATE wisaa_operations SET result_json=?,updated_at=? WHERE scope_id=? AND operation_id=? AND result_json=? AND ${guard.sql}`)
        .bind(markedReceipt, now, actor.scopeId, archive.operation_id, archive.result_json, ...guard.bindings),
      // The existing event family remains valid on both schemas. The action is
      // exposed as term_rollover_restore by the lifecycle read model.
      db.prepare(`INSERT INTO wisaa_school_events(id,scope_id,school_id,actor_id,event_type,term_label,payload_json,created_at)
        SELECT ?,?,?,?,'term_rollover',?,?,? WHERE ${guard.sql}`)
        .bind(eventId, actor.scopeId, actor.schoolId, actor.teacherId, term.termLabel, resultJson, now, ...guard.bindings),
    ],
  });
  return {...committed.result, operation: {state: 'completed', replayed: committed.replayed}};
}
