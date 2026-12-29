// Report Studio service: D1-backed, optimistic versioning, role-checked transitions,
// immutable approved snapshots, 4 entry modes, section reorder/editor, version diff/restore,
// event trail, evidence links, and snapshot-based export.
import {WisaaError, newId, sha256Hex, randomToken} from './wisaa-http.mjs';
import {readZip} from './zip.mjs';
import {requireScopedActor, revisionSql} from './wisaa-data-integrity.mjs';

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

function clip(v,n) {
  const text=String(v??'').trim();
  if(text.length>n)throw new WisaaError(413,'report_field_limit','تجاوز الحقل حد '+n+' حرفًا. اختصره أو وزّعه على قسمين. لم يُحفظ نص مبتور.');
  return text;
}
function validateSections(list){
  if(list.length>30)throw new WisaaError(413,'report_sections_limit','الحد ٣٠ قسمًا. قسّم التقرير قبل الحفظ.');
  if(list.some(s=>!s || typeof s!=='object'||Array.isArray(s)))throw new WisaaError(422,'report_section_invalid','راجع بيانات الأقسام قبل الحفظ.');
  return list;
}
export const saDay=ms=>new Date(Number(ms)+10800000).toISOString().slice(0,10);
const validDay=v=>typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v;
function outline(title){
 const labels=/خطة|سيتم|سننفذ/.test(title)?['الهدف','الخطوات المخططة','أداة القياس المقترحة']: /ضعف|علاج|معالجة|تحسين/.test(title)?['المهارة المستهدفة','القياس القبلي ومصدره','المعالجة المنفّذة','القياس البعدي ومصدره']:['الهدف','ما نُفّذ وتاريخه','القرائن','الأثر المقاس إن وجد'];
 return labels.map(heading=>({heading,body:''}));
}

const MAX_REPORT_PAYLOAD_BYTES = 198000;
const MAX_UPLOAD_XML_BYTES = 1_500_000;
const MAX_UPLOAD_RAW_CHARS = 200_000;

function normalizeSections(input, { allowComputed = false } = {}) {
  const list = Array.isArray(input) ? validateSections(input) : [];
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
      ...(s?.orientation === 'landscape' ? {orientation: 'landscape'} : {}),
      ...(allowComputed && ['assessment', 'noor_import', 'forms_import'].includes(s?.sourceType) ? {sourceType: s.sourceType} : {}),
      ...(allowComputed && s?.sourceVersion ? {sourceVersion: clip(s.sourceVersion, 240)} : {}),
    };
  });
}

function normalizeComputedTables(input) {
  if (!Array.isArray(input)) return [];
  if (input.length > 4) throw new WisaaError(413, 'report_tables_limit', 'يتجاوز التقرير أربع جداول؛ قسّم التقرير قبل الحفظ ولن تُحذف جداول بصمت.');
  return input.slice(0, 4).map(t => {
    if (!t || typeof t !== 'object') return null;
    const caption = clip(t.caption, 160);
    if(t.headers?.length>10||t.rows?.some?.(r=>Array.isArray(r)&&r.length>t.headers?.length))throw new WisaaError(413,'report_columns_limit','راجع عناوين الجدول. الحد عشرة أعمدة ولا يجوز حذف قيم الصفوف.');
    const headers = Array.isArray(t.headers) ? t.headers.map(h => clip(h, 80)) : [];
    if (Array.isArray(t.rows) && t.rows.length > 5000) throw new WisaaError(413, 'report_rows_limit', 'يتجاوز جدول النتائج 5000 صف؛ قسّم الفوج قبل الحفظ. لم يُحفظ تقرير جزئي.');
    if (Array.isArray(t.rows) && t.rows.some(r => !Array.isArray(r))) throw new WisaaError(422, 'invalid_report_row', 'يوجد صف نتائج غير صالح؛ صحح المصدر قبل حفظ التقرير.');
    const rows = Array.isArray(t.rows)
      ? t.rows.map(r => r.map(c => clip(c, 220)))
      : [];
    if (!headers.length || !rows.length) return null;
    return {caption: caption || 'بيانات المصدر', headers, rows};
  }).filter(Boolean);
}

export function fitReportPayloadJson(payload) {
  let json = JSON.stringify(payload);
  const bytes = new TextEncoder();
  while (bytes.encode(json).byteLength > MAX_REPORT_PAYLOAD_BYTES && Array.isArray(payload.revisionHistory) && payload.revisionHistory.length > 0) {
    payload.revisionHistory = payload.revisionHistory.slice(1);
    json = JSON.stringify(payload);
  }
  if (bytes.encode(json).byteLength > 200000) {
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
  const facts = payload.facts || '';
  const missingFields = Array.isArray(payload.missingFields) ? payload.missingFields : (String(facts).trim().length >= 10 ? [] : ['الوقائع المسجلة']);
  return {
    id: row.id, scopeId: row.scope_id, ownerId: row.owner_id, family: row.family, title: row.title,
    entryMode, entryModeAr: REPORT_ENTRY_MODES[entryMode],
    documentIdentity: row.document_identity, templateOrigin: row.template_origin, officialSourceRef: row.official_source_ref,
    templateAuthorizationRef: payload.templateAuthorizationRef || row.official_source_ref || null,
    contentStatus: row.content_status, contentStatusAr: CONTENT_LABELS[row.content_status],
    approvalStatus: row.approval_status, approvalStatusAr: APPROVAL_LABELS[row.approval_status],
    version: row.version, approvedVersion: row.approved_version, impactFlagged: row.impact_flagged === 1,
    facts, sections: payload.sections || [], computedTables: Array.isArray(payload.computedTables) ? payload.computedTables : [], proofType: payload.proofType || null,
    fieldProvenance: payload.fieldProvenance || null, missingFields,
    revisionCount: Array.isArray(payload.revisionHistory) ? payload.revisionHistory.length : 0,
    returnReason: payload.returnReason || null, lastEditedBy: payload.lastEditedBy || row.owner_id,
    createdAt: row.created_at, updatedAt: row.updated_at,
    issuedAt: saDay(row.updated_at), issuedAtUtc: new Date(Number(row.updated_at)).toISOString(),
  };
}

async function logEvent(db, report, actor, action, from, to, reason, at) {
  await db.prepare('INSERT INTO wisaa_report_events (id, report_id, scope_id, actor_id, action, from_status, to_status, version, reason, at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(newId('evt'), report.id, report.scopeId, actor.teacherId, action, from, to, report.version, reason || null, at).run();
}

// A source refresh acknowledges only the source it actually recomputed. Plan
// dependencies also exist on the original editable summary/checklist sections.
// An unversioned legacy plan reference is unknown, never silently "current".
// A server-computed followup is the explicit acknowledgement of its newer plan;
// the original plan summary remains a historical snapshot of the initial plan.
export async function inspectReportSources(db, actor, sections, {plannedPlanVersions = {}} = {}) {
  requireScopedActor(actor);
  const list = Array.isArray(sections) ? sections : [], candidates = [], plans = new Map();
  const parseVersion = value => /^(assessment|import|plan):([^:]+):(?:\d+:)?(\d+)$/.exec(String(value || ''));
  for (const section of list) {
    const planRef = /^plan:([A-Za-z0-9_-]{1,80})$/.exec(String(section?.sourceRef || ''));
    if (planRef) {
      const group = plans.get(planRef[1]) || [];
      group.push(section); plans.set(planRef[1], group);
    } else {
      const version = parseVersion(section?.sourceVersion);
      if (version && version[1] !== 'plan') candidates.push({section, kind: version[1], entityId: version[2], version: Number(version[3]), unknown: false});
    }
  }
  for (const [entityId, refs] of plans) {
    const followups = refs.filter(section => section.id === 'plan_followup_metrics' && section.computed === true);
    const anchors = followups.length ? followups : refs;
    const versions = anchors.map(section => parseVersion(section.sourceVersion));
    const valid = versions.every(version => version && version[1] === 'plan' && version[2] === entityId);
    const unknown = !valid || new Set(versions.filter(Boolean).map(version => Number(version[3]))).size !== 1;
    candidates.push({section: anchors[0], kind: 'plan', entityId, version: unknown ? null : Number(versions[0][3]), unknown});
  }
  const sourceLinks = [], guards = new Map();
  for (const candidate of candidates) {
    const {section, kind, entityId, version, unknown} = candidate;
    const revision = await db.prepare('SELECT revision FROM wisaa_entity_revisions WHERE scope_id=? AND entity_type=? AND entity_id=?').bind(actor.scopeId, kind, entityId).first();
    const currentRevision = Number(revision?.revision || 0);
    let sourceType = kind;
    if (kind === 'import') {
      const imported = await db.prepare('SELECT kind FROM wisaa_imports WHERE id=? AND scope_id=?').bind(entityId, actor.scopeId).first();
      sourceType = imported?.kind === 'noor' ? 'noor_import' : imported?.kind === 'forms_results' ? 'forms_import' : null;
    }
    const comparisonRevision = kind === 'plan' && Object.hasOwn(plannedPlanVersions, entityId) ? plannedPlanVersions[entityId] : currentRevision;
    sourceLinks.push({sourceType, sourceRef: section.sourceRef, sourceVersion: unknown ? null : section.sourceVersion,
      entityType: kind, entityId, currentRevision, stale: unknown || comparisonRevision !== version,
      ...(unknown ? {reason: 'unversioned_plan_reference', requiresPlanRefresh: true} : {})});
    guards.set(`${kind}:${entityId}`, [actor.scopeId, kind, entityId, currentRevision]);
  }
  return {sourceLinks, stale: sourceLinks.some(link => link.stale), guard: {sql: [...guards].map(() => revisionSql).join(' AND ') || '1', bindings: [...guards.values()].flat()}};
}

// Prepare the report half of a plan mutation without writing. The caller commits
// its plan, this exact report revision, audit event and operation receipt together.
export async function prepareLinkedPlanReportUpdate(db, actor, plan, payload, planVersion, now, {forceRefresh = false, expectedReportVersion} = {}) {
  requireScopedActor(actor);
  const id = payload.linkedReportId;
  if (!id) return null;
  const row = await db.prepare('SELECT * FROM wisaa_reports WHERE id=? AND scope_id=?').bind(id, actor.scopeId).first();
  if (!canReadReportRow(row,actor)) {
    if (forceRefresh) throw new WisaaError(404, 'report_not_found', 'التقرير غير موجود أو خارج نطاقك.');
    return {summary: {id, status: 'unavailable'}, guard: {sql: '1', bindings: []}, statements: () => []};
  }
  const original = JSON.parse(row.payload_json), ref = `plan:${plan.id}`;
  if (!(original.sections || []).some(section => section?.sourceRef === ref)) {
    if (forceRefresh) throw new WisaaError(422, 'report_not_linked_to_plan', 'هذا التقرير لا يرتبط بالخطة المحددة.');
    return {summary: {id, status: 'unavailable'}, guard: {sql: '1', bindings: []}, statements: () => []};
  }
  if (forceRefresh && !EDITABLE.has(row.approval_status)) throw new WisaaError(409, 'report_locked', 'أعد التقرير من المراجعة أولًا؛ لا يُعدّل التقرير المؤرشف تلقائيًا.');
  if (forceRefresh && Number(expectedReportVersion) !== Number(row.version)) throw new WisaaError(409, 'stale_version', 'تغيّر إصدار التقرير؛ حدّثه قبل إنشاء نسخة المتابعة الجديدة.', {currentVersion: row.version});
  const currentSources = await inspectReportSources(db, actor, original.sections);
  const pendingPlan = currentSources.sourceLinks.some(link => link.entityType === 'plan' && link.entityId === plan.id && link.stale);
  const mayRefresh = forceRefresh || (['not_submitted', 'returned'].includes(row.approval_status) && !pendingPlan);
  const guard = {sql: 'EXISTS (SELECT 1 FROM wisaa_reports WHERE id=? AND scope_id=? AND version=? AND approval_status=? AND payload_json=? AND impact_flagged=?)',
    bindings: [id, actor.scopeId, row.version, row.approval_status, row.payload_json, row.impact_flagged]};
  if (!mayRefresh) {
    return {summary: {id, status: 'source_changed', version: Number(row.version)}, guard,
      statements: owned => [
        db.prepare(`UPDATE wisaa_reports SET impact_flagged=1,updated_at=? WHERE id=? AND scope_id=? AND ${owned.sql}`).bind(now, id, actor.scopeId, ...owned.bindings),
        db.prepare(`INSERT INTO wisaa_report_events (id,report_id,scope_id,actor_id,action,from_status,to_status,version,reason,at)
          SELECT ?,?,?,?,'plan_changed',?,?,?,?,? WHERE ${owned.sql}`).bind(newId('evt'), id, actor.scopeId, actor.teacherId, row.approval_status, row.approval_status, row.version, `تغيّرت متابعة الخطة ${plan.id}؛ النسخة المعتمدة محفوظة وتحتاج مراجعة جديدة.`, now, ...owned.bindings),
      ]};
  }
  const log = Array.isArray(payload.executionLog) ? payload.executionLog : [], rem = payload.remeasurementResult;
  const lines = [
    `تحديث متابعة الخطة: ${new Date(now).toISOString()}.`,
    `مرجع الخطة: ${plan.id} | إصدارها: ${planVersion}.`,
    `المسؤول: ${payload.assignedTo || 'لم يحدد'} | الحالة: ${payload.planStatus || plan.status}.`,
    `عدد شواهد التنفيذ المحفوظة: ${log.length}.`,
    ...(log.length ? [`آخر ${Math.min(5, log.length)} شواهد من أصل ${log.length} (السجل الكامل محفوظ في الخطة):`, ...log.slice(-5).map(entry => `${entry.date || 'دون تاريخ'} — ${entry.note}`)] : []),
    ...(rem ? [`تاريخ القياس البعدي: ${new Date(rem.recordedAt).toISOString()}.`, `الفوج المشترك: ${rem.matchedCount} طالبًا.`, `القبلي: ${rem.preMeanPercent}٪ | البعدي: ${rem.postMeanPercent}٪ | الفرق: ${rem.deltaPercentagePoints} نقطة مئوية.`, rem.comparabilityDisclaimerAr || 'المقارنة وصفية ضمن الطلاب المشتركين.'] : ['لم تُحفظ نتيجة قياس بعدي بعد.']),
  ];
  const section = {id: 'plan_followup_metrics', heading: 'متابعة التنفيذ والقياس البعدي (محسوبة من الخطة)', computed: true, sourceRef: ref, sourceVersion: `plan:${plan.id}:${planVersion}`, body: lines.join('\n')};
  const sections = (original.sections || []).filter(s => s.id !== section.id).map(s => ({...s}));
  if (sections.length >= 30) throw new WisaaError(413, 'too_many_sections', 'يتطلب تحديث متابعة الخطة مساحة لقسم محسوب؛ قلّل أقسام التقرير قبل إعادة المحاولة. لم تُحذف أقسام.');
  sections.push(section);
  const history = Array.isArray(original.revisionHistory) ? original.revisionHistory.slice(-14) : [];
  history.push({version: row.version, at: row.updated_at, by: original.lastEditedBy || row.owner_id, title: row.title, facts: original.facts || '', sections: original.sections || []});
  const next = {...original, sections, lastEditedBy: actor.teacherId, revisionHistory: history};
  const json = fitReportPayloadJson(next), version = Number(row.version) + 1;
  const status = ['approved_internal', 'finalized_personal'].includes(row.approval_status) ? 'not_submitted' : row.approval_status;
  // Check every other dependency while acknowledging only this plan. The caller
  // may be atomically advancing its revision in the same batch.
  const sources = await inspectReportSources(db, actor, sections, {plannedPlanVersions: {[plan.id]: planVersion}});
  const sourceStillStale = sources.stale;
  guard.sql += ` AND (${sources.guard.sql})`;
  guard.bindings.push(...sources.guard.bindings);
  return {summary: {id, status: 'updated_draft', version, impactFlagged: sourceStillStale}, guard,
    statements: owned => [
      db.prepare(`UPDATE wisaa_reports SET payload_json=?,content_status=?,approval_status=?,impact_flagged=?,version=version+1,updated_at=? WHERE id=? AND scope_id=? AND ${owned.sql}`)
        .bind(json, contentStatusFor(next), status, sourceStillStale ? 1 : 0, now, id, actor.scopeId, ...owned.bindings),
      db.prepare(`INSERT INTO wisaa_report_events (id,report_id,scope_id,actor_id,action,from_status,to_status,version,reason,at)
        SELECT ?,?,?,?,'plan_refreshed',?,?,?,?,? WHERE ${owned.sql}`).bind(newId('evt'), id, actor.scopeId, actor.teacherId, row.approval_status, status, version, `تحديث قسم متابعة الخطة ${plan.id} دون تغيير أي نسخة معتمدة سابقة.`, now, ...owned.bindings),
    ]};
}

export function importSourceChangedStatements(db, actor, importId, guard, now) {
  requireScopedActor(actor);
  // Match structured references, never a title or a substring in prose.
  const matches = `scope_id=? AND EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(payload_json) THEN payload_json ELSE '{}' END,'$.sections') s
    WHERE json_extract(s.value,'$.sourceRef') IN (?,?) AND json_extract(s.value,'$.computed')=1)`;
  const binds = [actor.scopeId, importId, `import:${importId}`];
  return [
    db.prepare(`INSERT INTO wisaa_report_events (id,report_id,scope_id,actor_id,action,from_status,to_status,version,reason,at)
      SELECT ?||id,id,scope_id,?,'source_changed',approval_status,approval_status,version,?,? FROM wisaa_reports WHERE ${matches} AND ${guard.sql}`)
      .bind(newId('evt') + '_', actor.teacherId, `تغيّر الاستيراد ${importId}؛ حدّث المؤشرات من المصدر قبل مراجعة التقرير.`, now, ...binds, ...guard.bindings),
    db.prepare(`UPDATE wisaa_reports SET impact_flagged=1,updated_at=? WHERE ${matches} AND ${guard.sql}`).bind(now, ...binds, ...guard.bindings),
  ];
}

// School membership alone never grants access to identifiable learner records.
function canReadReportRow(row,actor){
  // The full report includes free text and unreviewed attachments even when
  // no student table exists. An approval role only grants the projection.
  return row && row.scope_id===actor.scopeId && row.owner_id===actor.teacherId;
}
function submittedToDirector(row,actor) {
  return row && actor.schoolId && actor.role==='director' && row.scope_id===actor.scopeId && ['in_review','approved_internal'].includes(row.approval_status);
}
function reviewProjection(report) {
  const {id,family,version,approvedVersion,approvalStatus,approvalStatusAr,contentStatus,contentStatusAr,sourceStatus,updatedAt,issuedAt}=report;
  const model=recipientModel(report);
  return {id,family,version,approvedVersion,approvalStatus,approvalStatusAr,contentStatus,contentStatusAr,sourceStatus,updatedAt,issuedAt:issuedAt||saDay(updatedAt),
    title:'مراجعة التقرير رقم '+id.slice(-6),restricted:true,sections:model.sections,computedTables:model.tables,facts:''};
}
export async function getReport(db, actor, id) {
  return readReport(db,actor,id,'owner');
}
export async function reportDetail(db,actor,id,now=Date.now()) {
  const report=await readReport(db,actor,id,'projection');
  const grants=await activeGrants(db,actor,report,now);
  if(report.restricted && (!grants.length || report.approvalStatus!=='in_review'))return {report,evidence:[]};
  const rows=await evidenceRows(db,actor.scopeId,id);
  if(report.restricted) {
    const authorized=rows.filter(e=>grants.some(g=>g.evidenceId===e.id)&&usableEvidenceLink(e.sourceUrl,now));
    return {report,evidence:authorized};
  }
  const snapshot=report.version===report.approvedVersion ? (await getSnapshot(db,actor,id,report.version)).snapshot : null;
  const evidence=rows.map(e=>{
    const active=usableEvidenceLink(e.sourceUrl,now);
    const decision=snapshot?.evidence?.find(x=>x.id===e.id)?.decision;
    return {...e,reviewStatus:active?(decision?'approved':'pending'):'expired',
      ...(decision?{decision}:{}),grants:grants.filter(g=>g.evidenceId===e.id)};
  });
  return {report,evidence,verifiedExecutionCount:evidence.filter(e=>e.proofType==='execution'&&e.reviewStatus==='approved').length};
}
async function readReport(db,actor,id,purpose) {
  requireScopedActor(actor);
  const row = await db.prepare('SELECT * FROM wisaa_reports WHERE id=? AND scope_id=?').bind(String(id), actor.scopeId).first();
  const restricted=!canReadReportRow(row,actor);
  if (restricted && (purpose==='owner' || !submittedToDirector(row,actor))) {
    throw new WisaaError(404, 'report_not_found', 'التقرير غير موجود أو خارج نطاقك.');
  }
  const report = rowToReport(row), sources = await inspectReportSources(db, actor, report.sections);
  for (const section of report.sections) {
    const linked = sources.sourceLinks.find(link => link.sourceRef === section.sourceRef && link.entityType !== 'plan');
    if (linked?.sourceType) section.sourceType = linked.sourceType;
  }
  const result={...report, sourceLinks: sources.sourceLinks, sourceStatus: sources.stale || report.impactFlagged ? 'stale' : sources.sourceLinks.length ? 'current' : 'unversioned'};
  return restricted && purpose==='projection' ? reviewProjection(result) : result;
}

export async function listReports(db, actor, {status, family, q} = {}) {
  requireScopedActor(actor);
  const includeReview = actor.role==='director' && actor.schoolId && !q;
  const where = ['scope_id=?', includeReview ? "(owner_id=? OR approval_status IN ('in_review','approved_internal'))" : 'owner_id=?'];
  const values = [actor.scopeId,actor.teacherId];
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
  return (results || []).flatMap(row=>canReadReportRow(row,actor) ? [rowToReport(row)] :
    !q && submittedToDirector(row,actor) ? [reviewProjection(rowToReport(row))] : []);
}

// Preparation is side-effect free, so connected plans can commit this new report
// and its create event in the same D1 batch as their other linked records.
export function prepareReportCreation(actor, body, now, { allowComputed = false } = {}) {
  if (!allowComputed && body.computedTables!=null) throw new WisaaError(422,'computed_tables_readonly','لا تُقبل الجداول المحسوبة ضمن التحرير اليدوي. اربط المصدر الأصلي للتحقق من القيم.');
  const family = REPORT_FAMILIES.includes(body.family) ? body.family : 'classroom_practice';
  const originKey = Object.hasOwn(TEMPLATE_ORIGINS, body.templateOrigin) ? body.templateOrigin : 'platform';
  const officialRef = originKey === 'official' ? clip(body.officialSourceRef, 300) : '';
  const schoolAuthRef = originKey === 'school' ? clip(body.templateAuthorizationRef || body.officialSourceRef, 300) : '';
  // An "official" label requires platform-admin authorization + full reference (>=12 chars), else downgraded.
  const templateOrigin = originKey === 'official' && actor.admin && officialRef.length >= 12 ? TEMPLATE_ORIGINS.official : (originKey === 'school' ? TEMPLATE_ORIGINS.school : TEMPLATE_ORIGINS.platform);
  const blankTitleDraft = !allowComputed && !body.facts && !body.sections?.length && String(body.title||'').trim() && (!body.entryMode||body.entryMode==='prompt');
  const sections = normalizeSections(blankTitleDraft ? outline(body.title) : body.sections, { allowComputed });
  const computedTables = allowComputed ? normalizeComputedTables(body.computedTables) : [];
  const entryMode = Object.hasOwn(REPORT_ENTRY_MODES, body.entryMode) ? body.entryMode : (sections.some(s => s.computed) ? 'data' : 'prompt');
  const facts = clip(body.facts, 8000);
  const hasFacts = facts.length >= 10;
  const fieldProvenance = {
    title: entryMode === 'upload' ? 'uploaded_structure' : (String(body.title || '').trim() ? 'user_input' : 'default'),
    sections: blankTitleDraft ? 'title_outline' : (sections.some(s => s.computed) ? 'computed_source' : (entryMode === 'upload' ? 'uploaded_structure' : (sections.length ? 'user_input' : 'missing'))),
    facts: hasFacts ? (sections.some(s => s.computed) ? 'source_summary' : 'user_input') : 'missing',
    evidence: 'pending_user_attachment',
    ...(body.sourcePlanId ? { sourcePlanId: clip(body.sourcePlanId, 80) } : {}),
  };
  const missingFields = [
    ...(!hasFacts ? ['الوقائع المسجلة'] : []),
    ...(blankTitleDraft ? ['تاريخ التنفيذ', 'بيانات القياس أو الشواهد'] : []),
  ];
  const payload = {
    entryMode, facts, sections, ...(computedTables.length ? {computedTables} : {}),
    proofType: ['plan', 'execution', 'impact'].includes(body.proofType) ? body.proofType : null,
    ...(schoolAuthRef ? {templateAuthorizationRef: schoolAuthRef} : {}),
    fieldProvenance, missingFields,
    lastEditedBy: actor.teacherId, revisionHistory: [],
  };
  const payloadJson = fitReportPayloadJson(payload);
  const report = {
    id: newId('rep'), scopeId: actor.scopeId, ownerId: actor.teacherId, family,
    title: clip(body.title, 200) || 'مسودة تقرير',
    documentIdentity: clip(body.documentIdentity, 160) || (actor.schoolId ? 'هوية المدرسة' : 'هوية منصة وِساع'),
    templateOrigin, officialSourceRef: templateOrigin === TEMPLATE_ORIGINS.official ? officialRef : null,
    contentStatus: contentStatusFor(payload), approvalStatus: 'not_submitted', version: 1,
  };
  return {report, payloadJson, now};
}

export function reportCreationStatements(db, actor, prepared, guard = {sql: '1', bindings: []}) {
  const {report, payloadJson, now} = prepared;
  return [
    db.prepare(`INSERT INTO wisaa_reports (id, scope_id, owner_id, family, title, document_identity, template_origin, official_source_ref, content_status, approval_status, version, approved_version, impact_flagged, payload_json, created_at, updated_at)
      SELECT ?,?,?,?,?,?,?,?,?,?,1,NULL,0,?,?,? WHERE ${guard.sql}`)
      .bind(report.id, report.scopeId, report.ownerId, report.family, report.title, report.documentIdentity, report.templateOrigin,
        report.officialSourceRef, report.contentStatus, report.approvalStatus, payloadJson, now, now, ...guard.bindings),
    db.prepare(`INSERT INTO wisaa_report_events (id,report_id,scope_id,actor_id,action,from_status,to_status,version,reason,at)
      SELECT ?,?,?,?,'create',NULL,'not_submitted',1,NULL,? WHERE ${guard.sql}`)
      .bind(newId('evt'), report.id, report.scopeId, actor.teacherId, now, ...guard.bindings),
  ];
}

export async function createReport(db, actor, body, now, options = {}) {
  const prepared = prepareReportCreation(actor, body, now, options);
  await db.batch(reportCreationStatements(db, actor, prepared));
  return getReport(db, actor, prepared.report.id);
}

/** Partial edit: supports title, facts, single-section edit, or full sections array reorder/edit; computed sections remain strictly locked. */
export async function editReport(db, actor, id, body, now) {
  requireScopedActor(actor);
  if(body.computedTables!=null)throw new WisaaError(422,'computed_tables_readonly','حدّث الجدول من مصدر القياس قبل حفظ التقرير.');
  const rawRow = await db.prepare('SELECT * FROM wisaa_reports WHERE id=? AND scope_id=?').bind(String(id), actor.scopeId).first();
  if (!canReadReportRow(rawRow,actor)) throw new WisaaError(404, 'report_not_found', 'التقرير غير موجود أو خارج نطاقك.');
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
    ...(rawPayload.templateAuthorizationRef ? {templateAuthorizationRef: rawPayload.templateAuthorizationRef} : {}),
    ...(rawPayload.fieldProvenance ? {fieldProvenance: {...rawPayload.fieldProvenance}} : {}),
    lastEditedBy: actor.teacherId,
    revisionHistory: prevHistory,
  };
  let title = current.title;
  if (typeof body.title === 'string') title = clip(body.title, 200) || title;
  if (typeof body.facts === 'string') {
    payload.facts = clip(body.facts, 8000);
    if (payload.fieldProvenance) payload.fieldProvenance.facts = payload.facts.length >= 10 ? 'user_input' : 'missing';
  }
  payload.missingFields = payload.facts.length >= 10 ? [] : ['الوقائع المسجلة'];
  if (Array.isArray(body.sections)) {
    validateSections(body.sections);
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
        const existingPlanSection = current.sections.find(section => section.id === inc.id && /^plan:/.test(section.sourceRef || ''));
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
          sourceRef: existingPlanSection?.sourceRef || null,
          ...(inc?.orientation === 'landscape' ? {orientation: 'landscape'} : {}),
          ...(existingPlanSection?.sourceVersion ? {sourceVersion: existingPlanSection.sourceVersion} : {}),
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
  const action = String(body.action || '');
  const current = await readReport(db,actor,id,['approve','return'].includes(action)?'decision':'owner');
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
  if(action==='approve' && entitlements && entitlements.canSchoolApprove!==true)
    throw new WisaaError(403,'school_plan_required','لا يتيح الاستحقاق الحالي اعتماد تقارير المدرسة.');
  if (t.who === 'owner_or_director' && !isOwner && actor.role !== 'director') throw new WisaaError(403, 'owner_required', 'لا تملك صلاحية هذا الإجراء.');
  if (action === 'approve' && (isOwner || current.lastEditedBy === actor.teacherId) ) throw new WisaaError(403, 'self_approval_blocked', 'لا يعتمد صاحب التقرير أو آخر محرر له تقريره؛ يلزم مراجع آخر بصلاحية الاعتماد.');
  if (!t.from.includes(current.approvalStatus)) throw new WisaaError(409, 'invalid_transition', `لا يمكن تنفيذ هذا الإجراء من حالة «${APPROVAL_LABELS[current.approvalStatus]}».`);
  if (['submit', 'approve', 'finalize_personal'].includes(action) && current.contentStatus === 'incomplete') {
    throw new WisaaError(400, 'incomplete_content', 'استكمل الوقائع الجوهرية قبل الإرسال أو الاعتماد؛ لا يُختلق محتوى ناقص.');
  }
  if (['submit', 'approve', 'finalize_personal'].includes(action) && current.sourceLinks.length && current.sourceStatus === 'stale') {
    throw new WisaaError(409, 'report_source_stale', 'تغيّر مصدر التقرير أو متابعة خطته؛ حدّث القسم المرتبط من المصدر ثم راجع المسودة قبل تقديمها أو اعتمادها.');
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
    ...(parsedRawPayload.templateAuthorizationRef ? {templateAuthorizationRef: parsedRawPayload.templateAuthorizationRef} : {}),
    ...(parsedRawPayload.fieldProvenance ? {fieldProvenance: parsedRawPayload.fieldProvenance} : {}),
    lastEditedBy: current.lastEditedBy,
    revisionHistory: prevHistory,
    returnReason: action === 'return' ? clip(body.reason, 500) : null,
  };
  const payloadJson = fitReportPayloadJson(payload);
  const contentStatus = action === 'approve' ? 'reviewed' : current.contentStatus;
  const approvedVersion = ['approve', 'finalize_personal'].includes(action) ? current.version : current.approvedVersion;
  const isFinalizing = ['approve', 'finalize_personal'].includes(action);
  const clearFlag = isFinalizing ? 0 : (current.impactFlagged ? 1 : 0);
  const evidenceForSnap = isFinalizing ? await evidenceRows(db,actor.scopeId,current.id) : [];
  if(evidenceForSnap.some(e=>(e.occurredOn&&!validDay(e.occurredOn))||(e.proofType==='impact'&&(!hasMeasurement(current)||!e.occurredOn))))throw new WisaaError(422,'evidence_review_required','تعذّر اعتماد شاهد قديم. راجع التاريخ ومرجع القياس.');
  const selected=body.reviewedEvidenceIds??[];
  if (!Array.isArray(selected)||selected.length>30||new Set(selected).size!==selected.length||
      (selected.length && action!=='approve'))throw new WisaaError(422,'invalid_evidence_selection','حدد كل شاهد مرة واحدة عند الاعتماد.');
  const grants=selected.length?await activeGrants(db,actor,current,now):[];
  const evidenceGuards=[];
  for(const evidenceId of selected) {
    const grant=grants.find(g=>g.evidenceId===evidenceId);
    const evidence=evidenceForSnap.find(e=>e.id===evidenceId);
    if(!grant||!evidence)throw new WisaaError(403,'evidence_grant_required','لا يوجد إذن سارٍ بمراجعة هذا الشاهد لهذا الإصدار.');
    if(!usableEvidenceLink(evidence.sourceUrl,now)||!evidence.occurredOn)
      throw new WisaaError(422,'evidence_review_required','راجع تاريخ الشاهد وصلاحية مصدره قبل الاحتساب.');
    evidence.decision={reviewedBy:actor.teacherId,reviewedAt:now,version:current.version,
      ...(evidence.proofType==='impact'?{measurementVersion:measurementVersion(current)}:{})};
    evidenceGuards.push(grant.id);
  }
  const snapshot = isFinalizing ? {...current, computedTables: preservedTables, approvalStatus: t.to, approvalStatusAr: APPROVAL_LABELS[t.to], contentStatus, contentStatusAr: CONTENT_LABELS[contentStatus], evidence: evidenceForSnap, approvedBy: actor.teacherId, approvedAt: now} : null;
  const sourceGuards = ['submit', 'approve', 'finalize_personal'].includes(action) ? current.sourceLinks : [];
  let freshnessSql = sourceGuards.map(() => 'COALESCE((SELECT revision FROM wisaa_entity_revisions WHERE scope_id=? AND entity_type=? AND entity_id=?),0)=?').join(' AND ') || '1';
  const freshnessBinds = sourceGuards.flatMap(link => [actor.scopeId, link.entityType, link.entityId, link.currentRevision]);
  for(const id of evidenceGuards){
    freshnessSql+=" AND EXISTS (SELECT 1 FROM wisaa_operations WHERE scope_id=? AND operation_id=? AND kind='evidence_grant' AND status='completed')";
    freshnessBinds.push(actor.scopeId,id);
  }
  const stmts = [
    db.prepare(`UPDATE wisaa_reports SET approval_status=?, content_status=?, approved_version=?, impact_flagged=?, payload_json=?, updated_at=?
      WHERE id=? AND scope_id=? AND version=? AND approval_status=? AND impact_flagged=? AND ${freshnessSql}`)
      .bind(t.to, contentStatus, approvedVersion, clearFlag, payloadJson, now, current.id, actor.scopeId, current.version, current.approvalStatus, current.impactFlagged ? 1 : 0, ...freshnessBinds),
    // changes() belongs to the immediately preceding UPDATE on this SQLite
    // transaction connection. A losing CAS cannot claim another request's row,
    // even when both requests use the same timestamp and target status.
    db.prepare(`INSERT INTO wisaa_report_events (id,report_id,scope_id,actor_id,action,from_status,to_status,version,reason,at)
      SELECT ?,?,?,?,?,?,?,?,?,? WHERE changes()=1`).bind(newId('evt'), current.id, actor.scopeId, actor.teacherId, action, current.approvalStatus, t.to, current.version, payload.returnReason, now),
  ];
  if(action==='return') {
    // A later resubmission of this same version cannot revive a previous grant.
    stmts.push(db.prepare(`UPDATE wisaa_operations SET status='failed',last_error='returned',updated_at=?
      WHERE changes()=1 AND scope_id=? AND kind='evidence_grant' AND status='completed'
        AND json_extract(result_json,'$.reportId')=?`).bind(now,actor.scopeId,current.id));
  }
  if (isFinalizing) {
    // The audit INSERT above propagates the winning UPDATE's one-row result.
    stmts.push(db.prepare(`INSERT INTO wisaa_report_versions (report_id, version, scope_id, snapshot_json, approved_by, approved_at)
      SELECT ?, ?, ?, ?, ?, ? WHERE changes()=1 AND EXISTS (SELECT 1 FROM wisaa_reports WHERE id=? AND scope_id=? AND version=? AND approval_status=? AND updated_at=?)`)
      .bind(current.id, current.version, actor.scopeId, JSON.stringify(snapshot), actor.teacherId, now, current.id, actor.scopeId, current.version, t.to, now));
  }
  const batchRes = await db.batch(stmts);
  if (!batchRes[0]?.meta?.changes) throw new WisaaError(409, 'concurrent_transition', 'نُفذ إجراء آخر على التقرير في الوقت نفسه؛ حدّث الصفحة.');
  if (!isOwner && actor.role==='director') {
    const row=await db.prepare('SELECT * FROM wisaa_reports WHERE id=? AND scope_id=?').bind(current.id,actor.scopeId).first();
    if(row && !canReadReportRow(row,actor))return reviewProjection(rowToReport(row));
  }
  return getReport(db,actor,current.id);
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

// Separate approved copies for a director from the owner's raw archive.
export async function exportForViewer(db,actor,id,version,summary=false,now=Date.now()){
  requireScopedActor(actor);
  const row=await db.prepare('SELECT owner_id,approved_version FROM wisaa_reports WHERE id=? AND scope_id=?').bind(String(id),actor.scopeId).first();
  if(!row)throw new WisaaError(404,'report_not_found','التقرير غير متاح.');
  if(row.owner_id!==actor.teacherId){
    const n=Number(version||row.approved_version);
    if(!actor.schoolId || actor.role!=='director'||!Number.isSafeInteger(n)||n<1)
      throw new WisaaError(404,'report_not_found','لم يُتح تقرير معتمد لمراجعته.');
    const item=await db.prepare('SELECT snapshot_json FROM wisaa_report_versions WHERE scope_id=? AND report_id=? AND version=?').bind(actor.scopeId,String(id),n).first();
    const snap=item && JSON.parse(item.snapshot_json);
    if(!snap||snap.approvalStatus!=='approved_internal'||snap.ownerId!==row.owner_id)
      throw new WisaaError(404,'report_not_found','لم يُتح تقرير معتمد لمراجعته.');
    return {id,version:n,model:recipientModel(null,snap)};
  }
  const {report,snapshot}=await getSnapshot(db,actor,id,version);
  return {id,version:snapshot?.version??report.version,model:summary?recipientModel(report,snapshot):exportModel(report,snapshot,await listEvidence(db,actor,id),now)};
}

async function directorApprovedSnap(db, actor, rawRow, version) {
  const n = Number(version || rawRow?.approved_version);
  if (!actor.schoolId || actor.role !== 'director' || rawRow?.approval_status !== 'approved_internal' || !Number.isSafeInteger(n) || n < 1) {
    throw new WisaaError(404, 'report_not_found', 'التقرير غير موجود أو خارج نطاقك.');
  }
  const snapRow = await db.prepare('SELECT snapshot_json FROM wisaa_report_versions WHERE report_id=? AND version=? AND scope_id=?').bind(rawRow.id, n, actor.scopeId).first();
  const snap = snapRow && JSON.parse(snapRow.snapshot_json);
  if (!snap || snap.approvalStatus !== 'approved_internal' || snap.ownerId !== rawRow.owner_id) {
    throw new WisaaError(404, 'version_not_found', 'لا توجد نسخة معتمدة بهذا الرقم.');
  }
  return snap;
}
export async function getSnapshot(db, actor, id, version) {
  requireScopedActor(actor);
  const rawRow = await db.prepare('SELECT * FROM wisaa_reports WHERE id=? AND scope_id=?').bind(String(id), actor.scopeId).first();
  if (!canReadReportRow(rawRow, actor)) {
    const snap = await directorApprovedSnap(db, actor, rawRow, version);
    return {report: reviewProjection(rowToReport(rawRow)), snapshot: {...reviewProjection(snap), approvedAt: snap.approvedAt, approvedBy: snap.approvedBy, evidence: (snap.evidence || []).filter(e => e?.decision)}};
  }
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
  if (!canReadReportRow(rawRow,actor)) {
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
  if (!canReadReportRow(rawRow,actor)) {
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
    .map(s => ({...s, computed: false, sourceRef: /^plan:/.test(s.sourceRef || '') ? s.sourceRef : null}));
  const mergedSections = validateSections([...currentComputed, ...restoredNonComputed]);

  const prevHistory = Array.isArray(rawPayload.revisionHistory) ? rawPayload.revisionHistory.slice(-14) : [];
  prevHistory.push({version: current.version, at: current.updatedAt, by: current.lastEditedBy, title: current.title, facts: current.facts, sections: current.sections});
  const nextPayload = {
    entryMode: current.entryMode,
    facts: clip(source.facts, 8000),
    sections: mergedSections,
    ...(Array.isArray(rawPayload.computedTables) && rawPayload.computedTables.length ? {computedTables: rawPayload.computedTables} : {}),
    proofType: current.proofType,
    ...(rawPayload.templateAuthorizationRef ? {templateAuthorizationRef: rawPayload.templateAuthorizationRef} : {}),
    ...(rawPayload.fieldProvenance ? {fieldProvenance: rawPayload.fieldProvenance} : {}),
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
    lines = extractDocxParagraphLines(xml, 201);
  } else {
    const bounded = String(rawText || '');
    if(bounded.length>MAX_UPLOAD_RAW_CHARS)throw new WisaaError(413,'report_import_limit','الملف أطول من الحد. قسّمه ثم أعد المحاولة.');
    let idx = 0;
    while (idx < bounded.length && lines.length < 201) {
      let nl = bounded.indexOf('\n', idx);
      if (nl < 0) nl = bounded.length;
      const line = bounded.slice(idx, nl).trim();
      if (line) lines.push(line);
      idx = nl + 1;
    }
  }
  if(lines.length>200)throw new WisaaError(413,'report_import_limit','الحد ٢٠٠ سطر. قسّم المستند قبل استيراده.');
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
    if (sections.length >= 30) validateSections([...sections,cur]);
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

function isBlockedEvidenceHost(host) {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h === 'localhost' || /\.(?:local|localhost|internal|home|arpa)$/i.test(h)) return true;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(h)) {
    const [a, b] = h.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  return h.includes(':') || /^(?:0x|0[0-7])/i.test(h);
}
export async function verifyEvidenceUrl(raw, {fetchImpl = globalThis.fetch, now = Date.now(), timeoutMs = 4500, allowLocalTest = false} = {}) {
  if (!raw) return {ok: true, status: 'none', httpStatus: 0};
  if (!usableEvidenceLink(raw, now)) return {ok: false, status: 'expired', httpStatus: 0};
  let u;
  try { u = new URL(raw); } catch { return {ok: false, status: 'invalid', httpStatus: 0}; }
  if (!allowLocalTest && isBlockedEvidenceHost(u.hostname)) return {ok: false, status: 'blocked_host', httpStatus: 0};
  if (typeof fetchImpl !== 'function') return {ok: false, status: 'unreachable', httpStatus: 0};
  const probe = async method => {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const headers = method === 'GET' ? {Range: 'bytes=0-0'} : {};
      const res = await fetchImpl(raw, {method, redirect: 'manual', headers, ...(ctrl ? {signal: ctrl.signal} : {})});
      await res?.body?.cancel?.().catch?.(() => {});
      return res;
    } finally { if (timer) clearTimeout(timer); }
  };
  try {
    let res = await probe('HEAD');
    if (res && (res.status === 405 || res.status === 501)) res = await probe('GET');
    const st = Number(res?.status || 0);
    if (st >= 200 && st < 300) return {ok: true, status: 'alive', httpStatus: st, checkedAt: now};
    if ([301, 302, 303, 307, 308].includes(st)) {
      const loc = res?.headers?.get?.('location') || '';
      try {
        const target = new URL(loc, u);
        if (target.protocol !== 'https:' || target.hostname !== u.hostname || (!allowLocalTest && isBlockedEvidenceHost(target.hostname))) {
          return {ok: false, status: 'redirect_blocked', httpStatus: st, checkedAt: now};
        }
        return {ok: true, status: 'same_host_redirect', httpStatus: st, checkedAt: now};
      } catch { return {ok: false, status: 'redirect_blocked', httpStatus: st, checkedAt: now}; }
    }
    if (st === 404 || st === 410) return {ok: false, status: 'dead', httpStatus: st, checkedAt: now};
    if (st === 401 || st === 403) return {ok: false, status: 'expired', httpStatus: st, checkedAt: now};
    return {ok: false, status: 'unreachable', httpStatus: st, checkedAt: now};
  } catch { return {ok: false, status: 'unreachable', httpStatus: 0, checkedAt: now}; }
}
export function usableEvidenceLink(raw,now) {
  if (!raw) return true;
  try {
    const url=new URL(raw);
    if(url.protocol!=='https:' || url.username || url.password || /[\s\\]/.test(raw)) return false;
    for(const [key,value] of url.searchParams) {
      if(!/^expires(?:at)?$/i.test(key)) continue;
      const expires=/^\d{10}$/.test(value)?Number(value)*1000:/^\d{13}$/.test(value)?Number(value):Date.parse(value);
      if(!Number.isFinite(expires) || expires<=now)return false;
    }
    return true;
  } catch {return false;}
}
function measurementVersion(report) {
  if (!hasMeasurement(report))return null;
  return report.sections.find(section=>section.computed &&
    (section.id==='initiative_metrics' || section.id==='plan_followup_metrics'))?.sourceVersion || null;
}

// Opaque URL. The database keeps only its digest and grant metadata, never
// another copy of a witness or a token which could be reused by the owner.
export async function shareEvidence(db,actor,reportId,evidenceId,body,now=Date.now()){
  const report=await getReport(db,actor,reportId);
  const recipientId=body.recipientId, days=Number(body.expiresInDays??7);
  if (!actor.schoolId || !['teacher','director'].includes(actor.role) ||
      typeof recipientId!=='string'||!/^[a-zA-Z0-9_:.-]{1,120}$/.test(recipientId)||recipientId===actor.teacherId)
    throw new WisaaError(422,'invalid_recipient','حدّد حساب معلّم أو مراجع آخر في المدرسة.');
  if(!Number.isInteger(days)||days<1||days>30)throw new WisaaError(422,'invalid_share_expiry','اختر مدة من يوم إلى ٣٠ يومًا.');
  if(!['in_review','approved_internal'].includes(report.approvalStatus) || Number(body.expectedVersion)!==report.version)
    throw new WisaaError(409,'evidence_version_changed','قدّم التقرير للمراجعة أولاً وتحقق من رقم الإصدار.');
  const item=(await evidenceRows(db,actor.scopeId,reportId)).find(e=>e.id===evidenceId);
  if(!item)throw new WisaaError(404,'evidence_missing','الشاهد غير موجود في التقرير.');
  if(!usableEvidenceLink(item.sourceUrl,now))throw new WisaaError(410,'expired_evidence_url','انتهت صلاحية رابط الشاهد.');
  const token=randomToken(24), digest=await sha256Hex(token), id='evshare_'+digest;
  const expiresAt=now+days*86_400_000;
  const grant={reportId,evidenceId,recipientId,version:report.version,expiresAt};
  const inserted=await db.prepare(`INSERT INTO wisaa_operations
    (scope_id,operation_id,owner_id,kind,input_hash,status,provider,result_json,created_at,updated_at)
    SELECT ?,?,?,'evidence_grant',?,'completed','school',?,?,? WHERE EXISTS (
      SELECT 1 FROM wisaa_reports WHERE id=? AND scope_id=? AND owner_id=? AND version=? AND approval_status=?)`)
    .bind(actor.scopeId,id,actor.teacherId,digest,JSON.stringify(grant),now,now,reportId,actor.scopeId,actor.teacherId,report.version,report.approvalStatus).run();
  if (!inserted.meta.changes)throw new WisaaError(409,'evidence_version_changed','تغيّر التقرير. حدّثه قبل المشاركة.');
  return {id,evidenceId,expiresAt,path:'/api/wisaa/evidence-shares/'+token+'?school='+encodeURIComponent(actor.schoolId)};
}
export async function revokeEvidenceShare(db,actor,id,now=Date.now()){
  requireScopedActor(actor);
  const result=await db.prepare(`UPDATE wisaa_operations SET status='failed',last_error='revoked',updated_at=?
    WHERE operation_id=? AND scope_id=? AND owner_id=? AND kind='evidence_grant' AND status='completed'`)
    .bind(now,id,actor.scopeId,actor.teacherId).run();
  if(!result.meta.changes)throw new WisaaError(404,'grant_not_found','لا يوجد إذن نشط تملكه بهذا المعرّف.');
  return {id,revokedAt:now};
}
export async function readSharedEvidence(db,actor,token,now=Date.now()){
  requireScopedActor(actor);
  const id='evshare_'+await sha256Hex(token);
  const row=await db.prepare(`SELECT op.status,op.result_json,r.version,r.approval_status,
      e.title,e.proof_type proofType,e.occurred_on occurredOn,e.description,e.source_url sourceUrl
    FROM wisaa_operations op JOIN wisaa_reports r ON r.scope_id=op.scope_id AND r.owner_id=op.owner_id
      AND r.id=json_extract(op.result_json,'$.reportId')
    JOIN wisaa_evidence e ON e.report_id=r.id AND e.scope_id=r.scope_id AND e.id=json_extract(op.result_json,'$.evidenceId')
    WHERE op.scope_id=? AND op.operation_id=? AND op.kind='evidence_grant'`).bind(actor.scopeId,id).first();
  const grant=row&&JSON.parse(row.result_json);
  if(!actor.schoolId || !['director','teacher'].includes(actor.role)||actor.teacherId!==grant?.recipientId)
    throw new WisaaError(403,'different_recipient','الشاهد غير متاح لهذا الحساب أو المدرسة.');
  if(row.status!=='completed'||now>=grant.expiresAt||row.version!==grant.version||
     !['in_review','approved_internal'].includes(row.approval_status)||!usableEvidenceLink(row.sourceUrl,now))
    throw new WisaaError(410,'share_inactive','توقف الإذن أو تغيّر التقرير أو انتهت صلاحية الرابط.');
  const {title,description,sourceUrl,occurredOn,proofType}=row;
  return {title,description,sourceUrl,occurredOn,proofType,expiresAt:grant.expiresAt};
}
async function activeGrants(db,actor,report,now){
  if(!actor.schoolId || !['in_review','approved_internal'].includes(report.approvalStatus))return [];
  const owner=actor.teacherId===report.ownerId;
  const {results}=await db.prepare(`SELECT operation_id id,result_json FROM wisaa_operations
    WHERE scope_id=? AND kind='evidence_grant' AND status='completed'
      AND json_extract(result_json,'$.reportId')=? AND json_extract(result_json,'$.version')=?
      AND json_extract(result_json,'$.expiresAt')>? AND ${owner?'owner_id':"json_extract(result_json,'$.recipientId')"}=?`)
    .bind(actor.scopeId,report.id,report.version,now,actor.teacherId).all();
  return results.map(g=>({id:g.id,...JSON.parse(g.result_json)}));
}

function hasMeasurement(report){
 // A completed activity can provide a measured transfer task without any exam.
 // Only the server may attach this immutable, scoped operation reference.
 if(report.family==='programs_initiatives' && report.sections?.some(s=>s.computed && s.id==='initiative_metrics' &&
   s.sourceRef?.startsWith('initiative:') && s.sourceVersion?.startsWith('transfer:')))return true;
 return report.sourceStatus==='current' && report.sections.some(s=>s.computed && s.id==='plan_followup_metrics' && s.sourceVersion?.startsWith('plan:') && /الفوج المشترك: [1-9]/.test(s.body));
}
export async function addEvidence(db, actor, id, body, now, opts = {}) {
  const report = await getReport(db, actor, id);
  if (report.ownerId !== actor.teacherId && actor.role !== 'director') throw new WisaaError(403, 'not_report_editor', 'لا تملك صلاحية إضافة شواهد لهذا التقرير.');
  if (!['not_submitted', 'returned'].includes(report.approvalStatus)) throw new WisaaError(409, 'report_locked', 'لا يمكن إضافة شواهد إلى تقرير قيد المراجعة أو معتمد أو مؤرشف؛ افتح مسودة إصدار جديد أولًا.');
  const evidence=prepareEvidence(report,body,now);
  if (evidence.sourceUrl && (opts.verifyExternal === true || typeof opts.fetchImpl === 'function')) {
    const check = await verifyEvidenceUrl(evidence.sourceUrl, {fetchImpl: opts.fetchImpl || globalThis.fetch, now, allowLocalTest: opts.allowLocalTest === true});
    if (!check.ok) {
      const code = check.status === 'dead' ? 'dead_evidence_url' : (check.status === 'redirect_blocked' ? 'redirect_evidence_url_blocked' : 'expired_evidence_url');
      throw new WisaaError(422, code, 'الرابط غير متاح أو ميت أو محوّل إلى نطاق غير مأذون؛ لم يُسجّل كشاهد صالح وبقيت المسودة محفوظة.', {linkCheck: check});
    }
    evidence.linkCheck = check;
  }
  const op=await evidenceStatement(db,report,actor,evidence,now).run();
  if (op.meta?.changes===0)throw new WisaaError(409,'report_locked_or_duplicate','تغيّر التقرير أو سبق ربط القرينة. حدّث التقرير قبل المحاولة.');
  return evidence;
}
function prepareEvidence(report,body,now){
  if ((body.generated===true||body.synthetic===true||body.sourceType==='ai_generated') && body.proofType!=='plan')
    throw new WisaaError(422,'supporting_material_only','المادة المولدة تصلح للخطة فقط. أضف قرينة فعلية للتنفيذ.');
  const proofType = ['plan', 'execution', 'impact'].includes(body.proofType) ? body.proofType : null;
  if (!proofType) throw new WisaaError(400, 'proof_type_required', 'حدد نوع الشاهد: خطة أو تنفيذ أو أثر.');
  const title = clip(body.title, 200);
  if (title.length < 3) throw new WisaaError(400, 'evidence_title_required', 'اكتب وصفًا مختصرًا للشاهد.');
  let sourceUrl = null;
  if (body.sourceUrl) {
    let u;
    try { u = new URL(String(body.sourceUrl)); } catch { throw new WisaaError(400, 'invalid_evidence_url', 'رابط الشاهد غير صالح.'); }
    if (u.protocol !== 'https:' || u.username || u.password) throw new WisaaError(400, 'invalid_evidence_url', 'يُقبل رابط HTTPS صالح دون بيانات اعتماد مضمّنة.');
    if (typeof body.sourceUrl!=='string' || body.sourceUrl.length>2048 || u.href.length>2048)throw new WisaaError(413,'evidence_url_limit','الرابط أطول من ٢٠٤٨ حرفًا. استخدم رابطًا معتمدًا أقصر.');
    if (/\s/.test(body.sourceUrl)||!/^https:\/\//i.test(body.sourceUrl))throw new WisaaError(400,'invalid_evidence_url','الرابط غير صالح.');
    const expires=u.searchParams.get('Expires') || u.searchParams.get('expires') || u.searchParams.get('expiresAt');
    if(expires){
      const end=/^\d{10}$/.test(expires)?Number(expires)*1000:/^\d{13}$/.test(expires)?Number(expires):Date.parse(expires);
      if(!Number.isFinite(end)||end<=now)throw new WisaaError(422,'expired_evidence_url','الرابط منتهٍ أو تاريخه غير صالح. اختر مرجعًا مستمرًا.');
    }
    if(!usableEvidenceLink(body.sourceUrl,now)) throw new WisaaError(422,'expired_evidence_url','تحقق من تاريخ انتهاء رابط الشاهد.');
    sourceUrl = body.sourceUrl;
  }
  const occurredOn=body.occurredOn||null;
  if(occurredOn && (!validDay(occurredOn)||(proofType!=='plan'&&occurredOn>saDay(now))))throw new WisaaError(422,'invalid_evidence_date','اختر تاريخًا صحيحًا. لا يمكن تسجيل تنفيذ أو أثر في المستقبل.');
  if(proofType==='impact' && (!occurredOn || !hasMeasurement(report)))throw new WisaaError(422,'impact_measurement_required','أضف قياسًا قبليًا وبعديًا مرتبطًا بالخطة وحدّد التاريخ. سجّل الأثر المتوقع ضمن الخطة.');
  const orientation = body.orientation === 'landscape' ? 'landscape' : null;
  const rawDesc = clip(body.description, 1000);
  const description = orientation && !rawDesc.includes('[أفقي]') ? (rawDesc ? rawDesc + ' [أفقي]' : '[أفقي]') : rawDesc;
  const evidence = {id: newId('evd'), proofType, title, description, occurredOn, sourceUrl, ...(orientation ? {orientation} : {})};
  return evidence;
}
function evidenceStatement(db,report,actor,e,now){
 return db.prepare(`INSERT INTO wisaa_evidence (id,report_id,scope_id,proof_type,title,description,occurred_on,source_url,uploaded_by,created_at)
 SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM wisaa_reports WHERE id=? AND scope_id=? AND version=? AND approval_status IN ('not_submitted','returned'))
 AND NOT EXISTS(SELECT 1 FROM wisaa_evidence WHERE report_id=? AND scope_id=? AND proof_type=? AND title=? AND description=? AND occurred_on IS ? AND source_url IS ?)`)
 .bind(e.id,report.id,actor.scopeId,e.proofType,e.title,e.description,e.occurredOn,e.sourceUrl,actor.teacherId,now,report.id,actor.scopeId,report.version,report.id,actor.scopeId,e.proofType,e.title,e.description,e.occurredOn,e.sourceUrl);
}

export async function listEvidence(db, actor, id) {
  requireScopedActor(actor);
  const rawRow = await db.prepare('SELECT * FROM wisaa_reports WHERE id=? AND scope_id=?').bind(String(id), actor.scopeId).first();
  if (!canReadReportRow(rawRow, actor)) {
    const snap = await directorApprovedSnap(db, actor, rawRow);
    return Array.isArray(snap?.evidence) ? snap.evidence.filter(e => e?.decision) : [];
  }
  await getReport(db, actor, id);
  return evidenceRows(db,actor.scopeId,id);
}
async function evidenceRows(db,scopeId,id){
  const {results} = await db.prepare('SELECT id, proof_type proofType, title, description, occurred_on occurredOn, source_url sourceUrl, created_at createdAt FROM wisaa_evidence WHERE report_id=? AND scope_id=? ORDER BY created_at').bind(String(id), scopeId).all();
  return results || [];
}

/**
 * Creates a `programs_initiatives` report directly from interactive activity / initiative evidence
 * WITHOUT requiring any exam (`wisaa.initiative_evidence.v1` contract).
 * Locks computed activity metrics (`computed: true`) with honest completed vs in-progress counts,
 * attaches structured participant evidence table, and auto-links submitted evidence items.
 */
export async function createInitiativeEvidenceReport(db, actor, body, now = Date.now(), trustedActivity=null) {
  if (!body || typeof body !== 'object') {
    throw new WisaaError(400, 'invalid_request', 'بيانات شواهد المبادرة غير صالحة.');
  }
  let src = {...body}, measuredTransfer=false;
  // Never read this authority from the body. Only the server aggregate supplies it.
  if(trustedActivity && trustedActivity.startedCount>0 && trustedActivity.completedCount>0 &&
     Number.isSafeInteger(trustedActivity.transferPassedCount) && trustedActivity.transferPassedCount>=0 &&
     trustedActivity.transferPassedCount<=trustedActivity.completedCount){
    src.completedCount=trustedActivity.completedCount;
    src.inProgressCount=trustedActivity.inProgressCount;
    src.transferMasteryCount=trustedActivity.transferPassedCount;
    measuredTransfer=true;
  }
  const opId = clip(body.operationId, 80);
  if (opId) {
    const opRow = await db.prepare("SELECT owner_id, result_json, status FROM wisaa_operations WHERE scope_id=? AND operation_id=? AND kind='initiative_evidence'")
      .bind(actor.scopeId, opId).first();
    if (!opRow || opRow.owner_id !== actor.teacherId) {
      throw new WisaaError(404, 'initiative_evidence_not_found', 'سجل شواهد المبادرة غير موجود في مساحتك.');
    }
    try {
      const saved = JSON.parse(opRow.result_json || '{}');
      if(opRow.status!=='completed' || saved.schema!=='wisaa.initiative_evidence.v1') throw Error('invalid operation');
      src = {...saved, ...(body.observations!=null?{observations:body.observations}:{}),
             ...(body.evidenceItems!=null?{evidenceItems:body.evidenceItems}:{})};
      measuredTransfer=Number.isSafeInteger(saved.transferMasteryCount) && Number.isSafeInteger(saved.completedCount) &&
        saved.completedCount>0 && saved.transferMasteryCount>=0 && saved.transferMasteryCount<=saved.completedCount;
    } catch {throw new WisaaError(422,'invalid_initiative_operation','تعذر توثيق سجل المبادرة. راجع حالة التنفيذ والنسخة.');}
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
  if(src.participantSnapshots?.length>150||src.evidenceItems?.length>10)throw new WisaaError(413,'initiative_size_limit','الحد ١٥٠ مشاركًا و١٠ شواهد للمبادرة. قسّم المحتوى قبل الحفظ.');
  const rawParticipants = Array.isArray(src.participantSnapshots) ? src.participantSnapshots : [];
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

  if(rawParticipants.length!==participants.length)throw new WisaaError(422,'invalid_participant','أكمل بيانات المشاركين قبل الحفظ.');
  const completedCount = safeNonNeg(src.completedCount) ?? participants.filter(p => p.status === 'completed').length;
  const inProgressCount = safeNonNeg(src.inProgressCount) ?? participants.filter(p => p.status === 'in_progress').length;
  if(!measuredTransfer && src.transferMasteryCount!=null)
    throw new WisaaError(422,'transfer_measurement_required','اربط سجل النشاط المكتمل قبل احتساب نتيجة مهمة النقل.');
  const transferMasteryCount = safeNonNeg(src.transferMasteryCount);
  if(transferMasteryCount!==null && transferMasteryCount>completedCount)throw new WisaaError(422,'invalid_transfer_count','عدد المتقنين يتجاوز عدد المكتملين.');
  for(const n of [src.completedCount,src.inProgressCount,src.transferMasteryCount])if(n!=null && n!=='' && (!Number.isSafeInteger(Number(n))||Number(n)<0))
    throw new WisaaError(422,'invalid_count','أدخل عددًا صحيحًا غير سالب.');
  const rawEvidence = Array.isArray(src.evidenceItems) ? src.evidenceItems : [];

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
    ...(transferMasteryCount !== null ? [`المتقنون لمهمة نقل الأثر المستقلة: ${transferMasteryCount}`, 'هذه نتيجة مهمة واحدة ولا تثبت تحسنًا بين قياسين.'] : []),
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

  const prepared = prepareReportCreation(actor, {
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
        ...(measuredTransfer?{sourceVersion:'transfer:'+(opId||initiativeId+':'+now)}:{}),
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

  const draft={...prepared.report,sections:JSON.parse(prepared.payloadJson).sections};
  const linkedEvidence=rawEvidence.map(ev=>prepareEvidence(draft,ev||{},now));
  const distinct=new Set(linkedEvidence.map(({id,...e})=>JSON.stringify(e)));
  if(distinct.size!==linkedEvidence.length)throw new WisaaError(409,'duplicate_evidence','أُرفق الشاهد نفسه أكثر من مرة.');
  await db.batch([...reportCreationStatements(db,actor,prepared),
    ...linkedEvidence.map(ev=>evidenceStatement(db,prepared.report,actor,ev,now))]);
  const report=await getReport(db,actor,prepared.report.id);
  return {
    report,
    evidence: linkedEvidence,
    sourceRef,
    examFree: true,
    counts: { completed: completedCount, inProgress: inProgressCount, total: totalParticipants, transferMastery: transferMasteryCount },
  };
}

function buildReportChartModel(src) {
  const trace = Array.isArray(src.computedTables) && src.computedTables.find(t => t?.caption === 'سجل نتائج الطلاب المفصل (مقفل من مصدر البيانات)');
  if (!Array.isArray(trace?.rows)) return null;
  let mastery = 0, practice = 0, support = 0;
  for (const row of trace.rows) {
    const m = typeof row?.[2] === 'string' && /^(\d+(?:\.\d+)?) من (\d+(?:\.\d+)?)$/.exec(row[2]);
    if (!m) continue;
    const score = Number(m[1]), max = Number(m[2]);
    if (!(max > 0) || score > max) continue;
    const pct = (score / max) * 100;
    if (pct >= 85) mastery++; else if (pct >= 60) practice++; else support++;
  }
  const total = mastery + practice + support;
  if (total < 5) return null;
  const rows = [
    ['إتقان', '85% فأعلى', mastery, '#059669'],
    ['ممارسة', '60%–84%', practice, '#d97706'],
    ['دعم علاجي', 'أقل من 60%', support, '#b91c1c'],
  ];
  const bars = rows.map(([lbl, , cnt, col], idx) => {
    const y = 20 + idx * 36, pct = Math.round((cnt / total) * 1000) / 10, w = Math.max(6, Math.round((cnt / total) * 290));
    return `<rect x="108" y="${y}" width="290" height="20" rx="5" fill="#e2e8f0"/>` +
      `<rect x="108" y="${y}" width="${w}" height="20" rx="5" fill="${col}"/>` +
      `<text x="100" y="${y + 15}" text-anchor="end" font-family="Noto Sans Arabic, Arial, sans-serif" font-size="12" font-weight="700" fill="#0f172a">${cnt} (${pct}%)</text>` +
      `<text x="544" y="${y + 15}" text-anchor="end" font-family="Noto Sans Arabic, Arial, sans-serif" font-size="13" font-weight="700" fill="#0f172a">${lbl}</text>`;
  }).join('');
  const summary = rows.map(([lbl, rng, cnt]) => {
    const pct = Math.round((cnt / total) * 1000) / 10;
    return `${lbl} (${rng}): ${cnt} (${pct}%)`;
  }).join(' · ');
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 132" width="560" height="132"><rect width="560" height="132" fill="#ffffff"/>${bars}</svg>`,
    summary,
  };
}

/** Document model for Word/PDF built from ONE source: approved snapshot (with its frozen evidence) or current draft. */
export function exportModel(report, snapshot, evidence, now=Date.now()) {
  const src = snapshot || report;
  const isDraft = !snapshot;
  const frozenEvidence = snapshot && Array.isArray(snapshot.evidence) ? snapshot.evidence : (Array.isArray(evidence) ? evidence : []);
  const authRef = src.officialSourceRef || src.templateAuthorizationRef || null;
  const originDisplay = authRef ? `${src.templateOrigin} (\u2066${authRef}\u2069)` : src.templateOrigin;
  const tables = [];
  if (Array.isArray(src.computedTables)) {
    for (const t of src.computedTables) {
      if (t && Array.isArray(t.headers) && Array.isArray(t.rows) && t.rows.length) {
        tables.push({caption: t.caption || 'سجل البيانات', headers: t.headers, rows: t.rows});
      }
    }
  }
  const extraSections = [];
  const chartModel = buildReportChartModel(src);
  if (chartModel) {
    extraSections.push({heading: 'الرسم البياني التجميعي للنتائج', body: 'توزيع مستويات الإتقان للدرجات المرصودة فقط (خالٍ من أسماء الطلاب): ' + chartModel.summary, svg: chartModel.svg, widthMm: 145, heightMm: 44, alt: 'توزيع مستويات الإتقان'});
  }
  if (frozenEvidence.length) {
    const count=frozenEvidence.filter(e=>e.decision && e.proofType==='execution').length;
    tables.push({
      caption: 'شواهد التنفيذ المعتمدة ('+count+')'+(snapshot?' بتاريخ '+saDay(snapshot.approvedAt):'')+' · الشواهد المرتبطة · الروابط من إدخال صاحب التقرير ولم نتحقق من صلاحيتها',
      headers: ['النوع', 'الوصف', 'التاريخ', 'المصدر'],
      rows: frozenEvidence.map(e => [{plan:'خطة',execution:'تنفيذ',impact:'أثر'}[e.proofType]+(e.decision?' (مراجع)':' (مرفق غير محتسب)'), [e.title,e.description].filter(Boolean).join(' — '), e.occurredOn || '—', usableEvidenceLink(e.sourceUrl,now)?(e.sourceUrl || '—'):'انتهت الصلاحية']),
    });
    for (const e of frozenEvidence) {
      const isLandscape = e.orientation === 'landscape' || /\[أفقي\]/.test(String(e.description || ''));
      const activeUrl = e.sourceUrl && usableEvidenceLink(e.sourceUrl, now) ? e.sourceUrl : '';
      const qrCandidate = e.shareUrl || activeUrl;
      const qrFits = Boolean(qrCandidate && new TextEncoder().encode(qrCandidate).length <= 104);
      if (qrFits || isLandscape) {
        extraSections.push({
          literalText: true,
          heading: 'ملحق شاهد: ' + e.title,
          body: [e.occurredOn ? 'تاريخ التنفيذ: ' + e.occurredOn : '', e.description || '', !qrFits && activeUrl ? 'المصدر: ' + activeUrl : ''].filter(Boolean).join(' — '),
          ...(isLandscape ? {orientation: 'landscape'} : {}),
          ...(qrFits ? {qrUrl: qrCandidate, qrLabel: 'امسح رمز الاستجابة السريعة (QR) للشاهد المأذون (' + e.title + '):', qrSizeMm: 24} : {}),
        });
      }
    }
  }
  return {
    title: src.title,
    subtitle: isDraft ? `مسودة الإصدار ${report.version} — غير معتمدة` : `النسخة المعتمدة رقم ${snapshot.version}`,
    documentIdentity: src.documentIdentity,
    templateOrigin: originDisplay,
    ...(authRef ? {templateAuthorizationRef: authRef} : {}),
    contentStatus: CONTENT_LABELS[src.contentStatus] || src.contentStatus,
    approvalStatus: isDraft ? APPROVAL_LABELS[report.approvalStatus] : APPROVAL_LABELS[snapshot.approvalStatus],
    docVersion: 'v' + (snapshot ? snapshot.version : report.version),
    issuedAt: saDay(snapshot ? snapshot.approvedAt : report.updatedAt),
    sections: [
      {literalText:true,heading: 'الوقائع المسجلة', body: src.facts || 'لم تُسجل وقائع بعد (مسودة ناقصة).'},
      ...(src.sections || []).map(s => ({literalText:true,heading: s.heading, body: s.body, sourceRef: s.sourceRef || (s.computed ? 'قسم محسوب' : null), ...(s.orientation === 'landscape' ? {orientation: 'landscape'} : {})})),
      ...extraSections,
    ],
    tables,
  };
}

// Explicit allow-list. No free text, roster, identifiers, image or URL enters the external document.
export function recipientModel(report,snapshot){
  const src=snapshot || report;
  const trace=Array.isArray(src.computedTables)&&src.computedTables.find(t=>t?.caption==='سجل نتائج الطلاب المفصل (مقفل من مصدر البيانات)');
  // Fail closed on malformed historical rows and duplicate graded learners.
  // Omitting a corrupt row or averaging a learner twice changes the denominator.
  const ratios=[],seen=new Set();
  const trusted=Array.isArray(trace?.rows)&&trace.rows.every(row=>{
    if(!Array.isArray(row)||typeof row[2]!=='string')return false;
    if(row[2]==='—')return true; // explicit absence or exemption
    const match=/^(\d+(?:\.\d+)?) من (\d+(?:\.\d+)?)$/.exec(row[2]);
    const id=String(row[1]&&row[1]!=='—'?row[1]:row[0]??'').trim();
    if(!match||!id||id==='—'||seen.has(id))return false;
    const score=Number(match[1]),max=Number(match[2]);
    if(!Number.isFinite(max)||max<=0||score>max)return false;
    seen.add(id);ratios.push(score/max);
    return true;
  });
  const valid=trusted&&ratios.length>=5&&(snapshot||report.sourceStatus==='current');
  const avg=valid?(100*ratios.reduce((sum,x)=>sum+x,0)/ratios.length).toFixed(1):null;
  return {
    title:'موجز النتائج',documentIdentity:'وِساع',subtitle:'نسخة مجمّعة دون بيانات فردية',templateOrigin:'وِساع',
    contentStatus:snapshot?'من إصدار محفوظ':'مسودة',approvalStatus:'للاطلاع',docVersion:'v'+Number(src.version),
    issuedAt:saDay(snapshot?snapshot.approvedAt:report.updatedAt),
    sections:[{heading:'حدود العرض',body:valid?'المتوسط مبني على نسب الدرجات المرصودة فقط. لا يتضمن الغياب أو الإعفاء أو الدرجات المفقودة.':'لا توجد مجموعة كافية من الدرجات الموثّقة لعرض المتوسط بأمان. تتطلب هذه النسخة خمسة مرصودين على الأقل ومصدرًا ساريًا.'}],
    tables:valid?[{caption:'المؤشّرات المجمّعة',headers:['عدد المرصودين','متوسط النسب'],rows:[[String(ratios.length),avg+'٪']]}]:[],
  };
}
