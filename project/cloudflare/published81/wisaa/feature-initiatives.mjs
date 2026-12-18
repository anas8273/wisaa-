// Interactive Learning Initiatives Engine (/wisaa/initiatives & /wisaa/initiative/:id). Pure ESM.
import initiativesCss from './initiatives.css?raw';
import initiativesJs from './initiatives-client.js?raw';
import {newId, sha256Hex} from './wisaa-http.mjs';
import * as learning from './wisaa-learning.mjs';
import * as reports from './wisaa-reports.mjs';
import {
  FLAGSHIP_INITIATIVES,
  FLAGSHIP_BY_ID,
  INITIATIVE_EVIDENCE_SCHEMA,
  publicInitiativeView,
  applyInitiativeStateDelta,
  gradeTransferTask,
  buildCustomInitiative,
} from './initiatives-data.mjs';
import {renderInitiativesHubPage, renderInitiativePlayerPage} from './initiatives-pages.mjs';

const CSS = 'text/css; charset=utf-8';
const JS = 'application/javascript; charset=utf-8';
const NO_STORE = {'Cache-Control': 'no-store'};

export const SCOPE_RUNS = 'initiative_runs';
export const SCOPE_RESUME = 'initiative_resume';
export const SCOPE_ASSIGNMENTS = 'initiative_assignments';
export const KIND_DEF = 'initiative_def';
export const KIND_ASSIGN = 'initiative_assignment';
export const KIND_RUN = 'initiative_run';
export const KIND_RESUME_IDX = 'initiative_resume_index';
export const KIND_EVIDENCE = 'initiative_evidence';

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const assets = {
  '/wisaa/initiatives.css': {type: CSS, body: initiativesCss},
  '/wisaa/initiatives-client.js': {type: JS, body: initiativesJs},
};

export function staticAsset(path) {
  return Object.hasOwn(assets, path) ? assets[path] : null;
}

const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

function safeJson(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const val = JSON.parse(raw);
    return val && typeof val === 'object' ? val : null;
  } catch {
    return null;
  }
}

function randomCode(len = 8) {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  let out = '';
  for (let i = 0; i < len; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

function makeResumeCode() {
  return `RES-${randomCode(4)}-${randomCode(4)}`;
}

function makeAssignCode() {
  return `INI-${randomCode(6)}`;
}

function normalizeResumeCode(raw) {
  return String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24);
}

function sameOriginWrite(request, WisaaError) {
  const origin = request.headers.get('Origin');
  if (!origin || origin !== new URL(request.url).origin) {
    throw new WisaaError(403, 'origin_rejected', 'رُفض الطلب لأن مصدره غير مطابق لعنوان المنصة.');
  }
  if (request.headers.get('Sec-Fetch-Site') === 'cross-site') {
    throw new WisaaError(403, 'origin_rejected', 'رُفض الطلب لأن مصدره غير مطابق لعنوان المنصة.');
  }
}

// ---------- Lookup helpers ----------

export async function findInitiativeById(db, id, {actor = null} = {}) {
  const cleanId = String(id || '').trim();
  if (!cleanId || cleanId.length > 96) return null;
  if (FLAGSHIP_BY_ID.has(cleanId)) return FLAGSHIP_BY_ID.get(cleanId);
  const bySlug = FLAGSHIP_INITIATIVES.find(x => x.slug === cleanId);
  if (bySlug) return bySlug;
  if (!db) return null;

  // Prefer teacher's scope if authenticated, otherwise allow lookup of published custom initiative by ID
  const opId = `initdef:${cleanId}`;
  if (actor?.scopeId) {
    const own = await db.prepare(
      'SELECT result_json FROM wisaa_operations WHERE scope_id=? AND operation_id=? AND kind=?'
    ).bind(actor.scopeId, opId, KIND_DEF).first();
    const parsed = safeJson(own?.result_json);
    if (parsed) return parsed;
  }
  const pubRow = await db.prepare(
    'SELECT result_json FROM wisaa_operations WHERE operation_id=? AND kind=? LIMIT 1'
  ).bind(opId, KIND_DEF).first();
  const pub = safeJson(pubRow?.result_json);
  if (pub && pub.status === 'published') return pub;
  return null;
}

async function listCustomInitiativesForActor(db, actor) {
  if (!db || !actor?.scopeId) return [];
  const {results} = await db.prepare(
    'SELECT result_json FROM wisaa_operations WHERE scope_id=? AND kind=? ORDER BY updated_at DESC LIMIT 60'
  ).bind(actor.scopeId, KIND_DEF).all();
  return (results || []).map(r => safeJson(r.result_json)).filter(Boolean);
}

async function findAssignmentByCode(db, code) {
  const clean = normalizeResumeCode(code);
  if (!clean || !db) return null;
  const row = await db.prepare(
    'SELECT result_json FROM wisaa_operations WHERE scope_id=? AND operation_id=? AND kind=?'
  ).bind(SCOPE_ASSIGNMENTS, `assign:${clean}`, KIND_ASSIGN).first();
  return safeJson(row?.result_json);
}

async function listAssignmentsForActor(db, actor) {
  if (!db || !actor?.scopeId) return [];
  const {results} = await db.prepare(
    'SELECT result_json FROM wisaa_operations WHERE scope_id=? AND kind=? ORDER BY updated_at DESC LIMIT 60'
  ).bind(actor.scopeId, KIND_ASSIGN).all();
  return (results || []).map(r => safeJson(r.result_json)).filter(Boolean);
}

async function createAssignmentRecord(db, actor, initiative, {className = '', labelAr = ''} = {}, now = Date.now()) {
  const assignCode = makeAssignCode();
  const rec = {
    assignCode,
    initiativeId: initiative.id,
    initiativeTitleAr: initiative.titleAr,
    scopeId: actor.scopeId,
    schoolId: actor.schoolId || null,
    teacherId: actor.teacherId,
    teacherName: actor.name || '',
    className: clip(className, 120) || 'الصف النشط',
    labelAr: clip(labelAr, 160) || `${initiative.titleAr}${className ? ' — ' + clip(className, 80) : ''}`,
    sharePath: `/wisaa/initiative/${encodeURIComponent(initiative.id)}?assign=${encodeURIComponent(assignCode)}`,
    createdAt: now,
  };
  const json = JSON.stringify(rec);
  const hash = (await sha256Hex(json)).slice(0, 32);
  // Global lookup by assignment code (learner opens share URL without teacher session)
  await db.prepare(
    `INSERT INTO wisaa_operations (scope_id, operation_id, owner_id, kind, input_hash, status, provider, result_json, last_error, created_at, updated_at)
     VALUES (?,?,?,?,?,'completed','initiatives_v1',?,NULL,?,?)`
  ).bind(SCOPE_ASSIGNMENTS, `assign:${assignCode}`, actor.teacherId, KIND_ASSIGN, hash, json, now, now).run();
  // Scope-local index for teacher listing
  await db.prepare(
    `INSERT INTO wisaa_operations (scope_id, operation_id, owner_id, kind, input_hash, status, provider, result_json, last_error, created_at, updated_at)
     VALUES (?,?,?,?,?,'completed','initiatives_v1',?,NULL,?,?)`
  ).bind(actor.scopeId, `assign:${assignCode}`, actor.teacherId, KIND_ASSIGN, hash, json, now, now).run();
  return rec;
}

// ---------- Run & Evidence Persistence ----------

async function loadRun(db, runId) {
  if (!db || !runId) return null;
  const row = await db.prepare(
    'SELECT result_json FROM wisaa_operations WHERE scope_id=? AND operation_id=? AND kind=?'
  ).bind(SCOPE_RUNS, String(runId), KIND_RUN).first();
  return safeJson(row?.result_json);
}

async function resolveRunByResumeCode(db, resumeCode) {
  const clean = normalizeResumeCode(resumeCode);
  if (!db || !clean) return null;
  const hashKey = `rc:${(await sha256Hex(clean)).slice(0, 40)}`;
  const idxRow = await db.prepare(
    'SELECT result_json FROM wisaa_operations WHERE scope_id=? AND operation_id=? AND kind=?'
  ).bind(SCOPE_RESUME, hashKey, KIND_RESUME_IDX).first();
  const idx = safeJson(idxRow?.result_json);
  if (!idx?.runId) return null;
  return loadRun(db, idx.runId);
}

function buildEvidenceSnapshot(run, initiative) {
  const totalBranchSteps = Math.max(1, Object.keys(initiative?.nodes || {}).length > 2 ? 2 : 1);
  return {
    schema: INITIATIVE_EVIDENCE_SCHEMA,
    runId: run.runId,
    initiativeId: run.initiativeId,
    initiativeTitleAr: initiative?.titleAr || run.initiativeTitleAr || run.initiativeId,
    subjectAr: initiative?.subjectAr || run.subjectAr || '',
    gradeAr: initiative?.gradeAr || run.gradeAr || '',
    skillId: initiative?.skillId || run.skillId || '',
    skillAr: initiative?.skillAr || run.skillAr || '',
    assignCode: run.assignCode || null,
    className: run.className || null,
    learnerId: run.learnerId,
    learnerName: run.learnerName || 'متعلم',
    learnerRef: run.learnerRef || null,
    status: run.status === 'completed' ? 'completed' : 'in_progress',
    startedAt: run.startedAt,
    updatedAt: run.updatedAt,
    completedAt: run.completedAt || null,
    resumedFromCheckpoint: Boolean(run.resumedFromCheckpoint),
    openingSkipped: Boolean(run.openingSkipped),
    evidenceCardsInspected: Array.isArray(run.inspectedCards) ? run.inspectedCards : [],
    audioPlayedClips: Array.isArray(run.audioPlayedClips) ? run.audioPlayedClips : [],
    audioProvenance: run.audioProvenance || 'studio_generated',
    stepsCompleted: Array.isArray(run.decisions) ? run.decisions.length : 0,
    totalSteps: totalBranchSteps + 1, // guided decisions + independent transfer
    decisions: (run.decisions || []).map(d => ({
      nodeId: d.nodeId,
      choiceId: d.choiceId,
      choiceLabelAr: d.choiceLabelAr || '',
      tone: d.tone || 'optimal',
      misconceptionAddressedAr: d.misconceptionAddressedAr || null,
      at: d.at,
    })),
    finalState: run.state || {},
    independentTransfer: run.independentTransfer || {
      attempted: false,
      passed: false,
      score: null,
      maxScore: 1,
      independent: true,
    },
  };
}

async function saveRunAndEvidence(db, run, initiative, now) {
  const runJson = JSON.stringify(run);
  const runHash = (await sha256Hex(runJson)).slice(0, 32);
  const opStatus = run.status === 'completed' ? 'completed' : 'partial';
  await db.prepare(
    `INSERT INTO wisaa_operations (scope_id, operation_id, owner_id, kind, input_hash, status, provider, result_json, last_error, created_at, updated_at)
     VALUES (?,?,?,?,?,?, 'initiatives_v1', ?, NULL, ?, ?)
     ON CONFLICT(scope_id, operation_id) DO UPDATE SET input_hash=excluded.input_hash, status=excluded.status, result_json=excluded.result_json, updated_at=excluded.updated_at`
  ).bind(SCOPE_RUNS, run.runId, run.learnerId, KIND_RUN, runHash, opStatus, runJson, run.startedAt, now).run();

  if (run.targetScopeId) {
    const ev = buildEvidenceSnapshot(run, initiative);
    const evJson = JSON.stringify(ev);
    const evHash = (await sha256Hex(evJson)).slice(0, 32);
    const evOpId = `initevd:${run.initiativeId}:${run.runId}`;
    await db.prepare(
      `INSERT INTO wisaa_operations (scope_id, operation_id, owner_id, kind, input_hash, status, provider, result_json, last_error, created_at, updated_at)
       VALUES (?,?,?,?,?,?, 'initiatives_v1', ?, NULL, ?, ?)
       ON CONFLICT(scope_id, operation_id) DO UPDATE SET input_hash=excluded.input_hash, status=excluded.status, result_json=excluded.result_json, updated_at=excluded.updated_at`
    ).bind(run.targetScopeId, evOpId, run.targetTeacherId || run.learnerId, KIND_EVIDENCE, evHash, opStatus, evJson, run.startedAt, now).run();
  }
}

export async function aggregateInitiativeEvidence(db, actor, initiative, {assignCode = ''} = {}) {
  const cleanAssign = normalizeResumeCode(assignCode);
  const prefix = `initevd:${initiative.id}:`;
  const {results} = await db.prepare(
    `SELECT operation_id, result_json, updated_at FROM wisaa_operations
     WHERE scope_id=? AND kind=? AND substr(operation_id, 1, length(?)) = ? ORDER BY updated_at DESC LIMIT 500`
  ).bind(actor.scopeId, KIND_EVIDENCE, prefix, prefix).all();

  const rows = (results || [])
    .map(r => ({operationId: r.operation_id, data: safeJson(r.result_json)}))
    .filter(r => r.data && (!cleanAssign || r.data.assignCode === cleanAssign));

  let completedCount = 0;
  let inProgressCount = 0;
  let resumedCount = 0;
  let audioEngagedCount = 0;
  let transferAttemptedCount = 0;
  let transferPassedCount = 0;
  const choiceCounts = new Map();
  const misconceptionCounts = new Map();
  const participants = [];

  for (const {operationId, data: ev} of rows) {
    const done = ev.status === 'completed';
    if (done) completedCount += 1;
    else inProgressCount += 1;
    if (ev.resumedFromCheckpoint) resumedCount += 1;
    if (Array.isArray(ev.audioPlayedClips) && ev.audioPlayedClips.length > 0) audioEngagedCount += 1;
    if (ev.independentTransfer?.attempted) transferAttemptedCount += 1;
    if (ev.independentTransfer?.passed) transferPassedCount += 1;

    for (const d of ev.decisions || []) {
      const k = `${d.nodeId}:${d.choiceId}`;
      const cur = choiceCounts.get(k) || {
        nodeId: d.nodeId,
        choiceId: d.choiceId,
        choiceLabelAr: d.choiceLabelAr || d.choiceId,
        tone: d.tone || 'optimal',
        count: 0,
      };
      cur.count += 1;
      choiceCounts.set(k, cur);
      if (d.misconceptionAddressedAr) {
        misconceptionCounts.set(d.misconceptionAddressedAr, (misconceptionCounts.get(d.misconceptionAddressedAr) || 0) + 1);
      }
    }

    participants.push({
      operationId,
      runId: ev.runId,
      name: ev.learnerName || 'متعلم',
      studentRef: ev.learnerRef || null,
      className: ev.className || null,
      assignCode: ev.assignCode || null,
      status: done ? 'completed' : 'in_progress',
      statusAr: done ? 'مكتمل (مع مهمة النقل المستقلة)' : 'قيد التنفيذ (توقف عند منتصف المسار)',
      stepsCompleted: Number(ev.stepsCompleted) || 0,
      totalSteps: Number(ev.totalSteps) || 3,
      resumedFromCheckpoint: Boolean(ev.resumedFromCheckpoint),
      audioPlayedCount: Array.isArray(ev.audioPlayedClips) ? ev.audioPlayedClips.length : 0,
      audioProvenance: ev.audioProvenance || 'studio_generated',
      transferPassed: done ? Boolean(ev.independentTransfer?.passed) : null,
      finalState: ev.finalState || {},
      note: done
        ? (ev.independentTransfer?.passed ? 'أتقن مهمة النقل المستقلة بنجاح' : 'أكمل المسار ويحتاج تدعيمًا في النقل المستقل')
        : 'محفوظ للاستكمال — لم يُحتسب غير متقن',
      updatedAt: ev.updatedAt,
    });
  }

  const startedCount = completedCount + inProgressCount;
  const transferMasteryPct = completedCount > 0 ? Math.round((transferPassedCount / completedCount) * 1000) / 10 : null;

  return {
    schema: INITIATIVE_EVIDENCE_SCHEMA,
    initiativeId: initiative.id,
    initiativeTitleAr: initiative.titleAr,
    subjectAr: initiative.subjectAr,
    gradeAr: initiative.gradeAr,
    skillAr: initiative.skillAr,
    assignCode: cleanAssign || null,
    scopeId: actor.scopeId,
    examRequired: false,
    counts: {
      startedCount,
      completedCount,
      inProgressCount,
      resumedCount,
      audioEngagedCount,
      transferAttemptedCount,
      transferPassedCount,
      transferMasteryPct,
    },
    denominatorNoteAr:
      'نسبة إتقان مهمة النقل المستقلة تُحسب على المكتملين فقط؛ المتعلمون قيد التنفيذ يُعرضون منفصلين ولا يتحولون إلى صفر أو رسوب.',
    decisionDistribution: [...choiceCounts.values()].sort((a, b) => b.count - a.count),
    misconceptionsObserved: [...misconceptionCounts.entries()].map(([textAr, count]) => ({textAr, count})),
    participants,
  };
}

export async function generateInitiativeTeacherReport(db, actor, initiative, body = {}, now = Date.now()) {
  const agg = await aggregateInitiativeEvidence(db, actor, initiative, {assignCode: body.assignCode || ''});
  if (agg.counts.startedCount === 0) {
    throw new (await import('./wisaa-http.mjs')).WisaaError(
      422,
      'no_initiative_evidence',
      'لا توجد شواهد نشاط مسجلة لهذه المبادرة في مساحتك بعد؛ شارك رابط المبادرة مع طالب واحد على الأقل أولًا.',
    );
  }

  const todayIso = new Date(now).toISOString().slice(0, 10);
  const title = clip(body.title, 180) || `تقرير تنفيذ مبادرة «${initiative.titleAr}» (من شواهد النشاط دون اختبار)`;
  const c = agg.counts;
  const observations = clip(body.observations, 3000)
    || `نُفذت مبادرة «${initiative.titleAr}» في مجال ${initiative.subjectAr} لاستهداف مهارة «${initiative.skillAr}» بالاعتماد المباشر على شواهد التفاعل والاستدلال دون الحاجة لإجراء اختبار تقليدي.`;

  const evidenceItems = [
    {
      proofType: 'execution',
      title: `توثيق تنفيذ نشاط «${initiative.titleAr}» (${c.startedCount} متعلمًا، مكتمل: ${c.completedCount}، قيد التنفيذ: ${c.inProgressCount})`,
      description: `مصدر الشاهد: سجل نشاط المبادرة داخل وِساع (${agg.assignCode ? 'رمز التعيين ' + agg.assignCode : 'نطاق المعلم'}) مع تفاعل صوتي موثق لـ ${c.audioEngagedCount} متعلمًا واستكمال محفوظ لـ ${c.resumedCount}.`,
      occurredOn: todayIso,
    },
    ...(c.completedCount > 0 ? [{
      proofType: 'impact',
      title: `أثر مهمة النقل المستقلة: أتقن ${c.transferPassedCount} من ${c.completedCount} متعلمًا مكتملًا (${c.transferMasteryPct}%)`,
      description: agg.denominatorNoteAr,
      occurredOn: todayIso,
    }] : []),
  ];

  // Compatible with @logic-ops's locked `createInitiativeEvidenceReport` if exported in wisaa-reports.mjs,
  // with identical fallback using `createReport(..., { allowComputed: true })` + `addEvidence(...)`.
  if (typeof reports.createInitiativeEvidenceReport === 'function') {
    const out = await reports.createInitiativeEvidenceReport(db, actor, {
      initiativeId: initiative.id,
      title,
      subject: initiative.subjectAr,
      grade: initiative.gradeAr,
      assignmentCode: agg.assignCode || undefined,
      schoolName: clip(body.schoolName, 140) || undefined,
      completedCount: c.completedCount,
      inProgressCount: c.inProgressCount,
      transferMasteryCount: c.transferPassedCount,
      participantSnapshots: agg.participants.map(p => ({
        name: p.name,
        studentRef: p.studentRef || undefined,
        status: p.status,
        stepsCompleted: p.stepsCompleted,
        totalSteps: p.totalSteps,
        note: p.note,
      })),
      observations,
      evidenceItems,
    }, now);
    const rep = out?.report || out;
    const evList = out?.evidence || await reports.listEvidence(db, actor, rep.id);
    return {report: rep, evidence: evList, summary: agg};
  }

  const metricLines = [
    `المبادرة التفاعلية: ${initiative.titleAr} (${initiative.subjectAr} — ${initiative.gradeAr})`,
    `المهارة المستهدفة: ${initiative.skillAr}`,
    'مصدر التقرير: شواهد النشاط التفاعلي المسجّلة في وِساع (تقرير مبادرة بدون الحاجة إلى اختبار).',
    `إجمالي المشاركين الذين بدؤوا النشاط: ${c.startedCount}`,
    `المكتملون حتى مهمة النقل المستقلة: ${c.completedCount}`,
    `قيد التنفيذ (توقف مؤقت مع حفظ الاستكمال — غير محتسبين رسوبًا): ${c.inProgressCount}`,
    `إتقان مهمة النقل المستقلة (من المكتملين فقط): ${c.completedCount > 0 ? `${c.transferPassedCount} / ${c.completedCount} (${c.transferMasteryPct}%)` : 'لا يوجد مكتملون بعد'}`,
    `التفاعل الصوتي الفعلي: ${c.audioEngagedCount} · الاستكمال من نقطة توقف: ${c.resumedCount}`,
    agg.misconceptionsObserved.length
      ? 'التصورات الخاطئة المرصودة: ' + agg.misconceptionsObserved.map(m => `${m.textAr} (${m.count})`).join('؛ ')
      : 'التصورات الخاطئة المرصودة: لم تُسجّل مسارات تعثر بارزة.',
    'سجل المشاركين:',
    ...agg.participants.slice(0, 30).map((p, idx) => `${idx + 1}. ${p.name}${p.studentRef ? ` (${p.studentRef})` : ''} — ${p.statusAr} — ${p.note}`),
  ];

  const report = await reports.createReport(db, actor, {
    family: 'programs_initiatives',
    entryMode: 'data',
    title,
    documentIdentity: clip(body.schoolName, 140) || undefined,
    templateOrigin: body.templateOrigin || 'platform',
    proofType: c.completedCount > 0 ? 'impact' : 'execution',
    facts: `تقرير نشاط مبادرة «${initiative.titleAr}» مُعدّ آليًا من شواهد تعلم تفاعلية فعلية دون اختبار (المشاركون: ${c.startedCount}، المكتملون: ${c.completedCount}، إتقان النقل المستقل: ${c.transferPassedCount}/${c.completedCount}).`,
    sections: [
      {
        id: 'initiative_metrics',
        heading: 'مؤشرات نشاط المبادرة المحسوبة من الشواهد (مقفلة ضد التعديل اليدوي — بدون اختبار)',
        body: metricLines.join('\n'),
        computed: true,
        sourceRef: `initiative:${initiative.id}`,
      },
      {
        id: 'observations',
        heading: 'ملاحظات المعلم والخطوة التربوية التالية',
        body: observations,
        computed: false,
      },
    ],
  }, now, {allowComputed: true});

  const savedEv = [];
  for (const item of evidenceItems) {
    savedEv.push(await reports.addEvidence(db, actor, report.id, item, now));
  }
  return {report, evidence: savedEv, summary: agg};
}

// ---------- Page Router ----------

export async function renderPage(path, url, {env, helpers}) {
  if (path === '/wisaa/initiatives') {
    const db = env?.DB || null;
    const actor = helpers?.optionalTeacher ? await helpers.optionalTeacher() : null;
    const custom = actor && db ? await listCustomInitiativesForActor(db, actor) : [];
    const list = [...FLAGSHIP_INITIATIVES, ...custom].map(publicInitiativeView);
    return renderInitiativesHubPage(list, {signedIn: Boolean(actor), teacherName: actor?.name || ''});
  }
  const legacy = /^\/wisaa\/initiatives\/([a-zA-Z0-9_-]{2,80})$/.exec(path);
  if (legacy) {
    return new Response(null, {
      status: 301,
      headers: {
        ...(helpers?.SECURITY_HEADERS || {}),
        Location: `/wisaa/initiative/${encodeURIComponent(legacy[1])}${url?.search || ''}`,
      },
    });
  }
  const m = /^\/wisaa\/initiative\/([a-zA-Z0-9_-]{2,80})$/.exec(path);
  if (m) {
    const db = env?.DB || null;
    const actor = helpers?.optionalTeacher ? await helpers.optionalTeacher() : null;
    const init = await findInitiativeById(db, m[1], {actor});
    if (!init) return null;
    const assignCode = normalizeResumeCode(url.searchParams.get('assign') || '');
    const resumeCode = normalizeResumeCode(url.searchParams.get('resume') || '');
    return renderInitiativePlayerPage(publicInitiativeView(init), {assignCode, resumeCode});
  }
  return null;
}

// ---------- API Router ----------

export async function handleApi(request, env, _ctx, helpers) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  if (!path.startsWith('/api/wisaa/initiatives')) return null;

  const {WisaaError, jsonRes, readJson, requireDb, nowMs} = helpers;
  const now = nowMs(request, env);

  // GET /api/wisaa/initiatives
  if (request.method === 'GET' && path === '/api/wisaa/initiatives') {
    const db = env?.DB || null;
    const actor = helpers?.optionalTeacher ? await helpers.optionalTeacher() : null;
    const custom = actor && db ? await listCustomInitiativesForActor(db, actor) : [];
    const assignments = actor && db ? await listAssignmentsForActor(db, actor) : [];
    return jsonRes({
      ok: true,
      initiatives: [...FLAGSHIP_INITIATIVES, ...custom].map(publicInitiativeView),
      customCount: custom.length,
      assignments,
      signedIn: Boolean(actor),
    }, 200, NO_STORE);
  }

  // POST /api/wisaa/initiatives — Teacher Custom Initiative Generator
  if (request.method === 'POST' && path === '/api/wisaa/initiatives') {
    const actor = await helpers.teacher(true);
    const db = requireDb(env);
    const body = await readJson(request, 128 * 1024);
    const built = buildCustomInitiative(body, {id: newId('initc'), scopeId: actor.scopeId, ownerId: actor.teacherId, now});
    if (!built.ok) throw new WisaaError(400, built.error, built.messageAr);
    const init = built.initiative;
    const json = JSON.stringify(init);
    if (json.length > 150000) throw new WisaaError(413, 'initiative_too_large', 'حجم المبادرة يتجاوز الحد المسموح.');
    const hash = (await sha256Hex(json)).slice(0, 32);
    await db.prepare(
      `INSERT INTO wisaa_operations (scope_id, operation_id, owner_id, kind, input_hash, status, provider, result_json, last_error, created_at, updated_at)
       VALUES (?,?,?,?,?,'completed','initiatives_v1',?,NULL,?,?)`
    ).bind(actor.scopeId, `initdef:${init.id}`, actor.teacherId, KIND_DEF, hash, json, now, now).run();
    const assignment = await createAssignmentRecord(db, actor, init, {className: body.className, labelAr: body.titleAr}, now);
    return jsonRes({ok: true, initiative: publicInitiativeView(init), assignment}, 201, NO_STORE);
  }

  // Match /api/wisaa/initiatives/:id[/action]
  const m = /^\/api\/wisaa\/initiatives\/([a-zA-Z0-9_-]{2,80})(?:\/(assign|start|checkpoint|transfer|resume|evidence|generate-report))?$/.exec(path);
  if (!m) return null;
  const [, rawId, action] = m;

  // GET /api/wisaa/initiatives/:id
  if (request.method === 'GET' && !action) {
    const db = env?.DB || null;
    const actor = helpers?.optionalTeacher ? await helpers.optionalTeacher() : null;
    const init = await findInitiativeById(db, rawId, {actor});
    if (!init) throw new WisaaError(404, 'initiative_not_found', 'المبادرة التفاعلية غير موجودة.');
    const assignCode = normalizeResumeCode(url.searchParams.get('assign') || '');
    const assign = assignCode && db ? await findAssignmentByCode(db, assignCode) : null;
    return jsonRes({
      ok: true,
      initiative: publicInitiativeView(init),
      assignment: assign && assign.initiativeId === init.id
        ? {assignCode: assign.assignCode, className: assign.className, labelAr: assign.labelAr}
        : null,
    }, 200, NO_STORE);
  }

  // POST /api/wisaa/initiatives/:id/assign — Create teacher shareable class link
  if (request.method === 'POST' && action === 'assign') {
    const actor = await helpers.teacher(true);
    const db = requireDb(env);
    const init = await findInitiativeById(db, rawId, {actor});
    if (!init) throw new WisaaError(404, 'initiative_not_found', 'المبادرة التفاعلية غير موجودة.');
    const body = await readJson(request, 8192);
    const assignment = await createAssignmentRecord(db, actor, init, body, now);
    return jsonRes({ok: true, assignment}, 201, NO_STORE);
  }

  // POST /api/wisaa/initiatives/:id/start — Start a D1-checkpointed learner run
  if (request.method === 'POST' && action === 'start') {
    sameOriginWrite(request, WisaaError);
    const db = requireDb(env);
    const actor = helpers?.optionalTeacher ? await helpers.optionalTeacher() : null;
    const init = await findInitiativeById(db, rawId, {actor});
    if (!init) throw new WisaaError(404, 'initiative_not_found', 'المبادرة التفاعلية غير موجودة.');
    const body = await readJson(request, 16384);
    const lrn = await learning.learner(db, request, now, {create: true});

    const assignCode = normalizeResumeCode(body.assignCode || '');
    const assign = assignCode ? await findAssignmentByCode(db, assignCode) : null;
    let targetScopeId = null;
    let targetTeacherId = null;
    let className = null;
    if (assign && assign.initiativeId === init.id) {
      targetScopeId = assign.scopeId;
      targetTeacherId = assign.teacherId;
      className = assign.className;
    } else if (actor?.scopeId) {
      targetScopeId = actor.scopeId;
      targetTeacherId = actor.teacherId;
      className = clip(body.className, 120) || null;
    }

    const runId = newId('irun');
    const resumeCode = makeResumeCode();
    const resumeHashKey = `rc:${(await sha256Hex(resumeCode)).slice(0, 40)}`;
    const run = {
      runId,
      resumeCode,
      initiativeId: init.id,
      initiativeTitleAr: init.titleAr,
      subjectAr: init.subjectAr,
      gradeAr: init.gradeAr,
      skillId: init.skillId,
      skillAr: init.skillAr,
      learnerId: lrn.id,
      learnerName: clip(body.learnerName, 80) || actor?.name || 'متعلم',
      learnerRef: clip(body.learnerRef, 60) || null,
      assignCode: assign && assign.initiativeId === init.id ? assign.assignCode : null,
      className,
      targetScopeId,
      targetTeacherId,
      status: 'running',
      phase: body.openingSkipped ? 'node' : 'opening', // opening | node | transfer | completed
      openingSkipped: Boolean(body.openingSkipped),
      currentNodeId: init.startNodeId,
      stepSeq: 0,
      state: {...init.initialState},
      inspectedCards: [],
      decisions: [],
      audioPlayedClips: [],
      audioProvenance: init.opening?.audioTier || 'studio_generated',
      prefs: {muted: Boolean(body.muted), captionsOn: body.captionsOn !== false},
      resumedFromCheckpoint: false,
      independentTransfer: null,
      startedAt: now,
      updatedAt: now,
      completedAt: null,
    };

    // Write cross-profile resume index (hashed code -> runId)
    const idxJson = JSON.stringify({runId, initiativeId: init.id, createdAt: now});
    await db.prepare(
      `INSERT INTO wisaa_operations (scope_id, operation_id, owner_id, kind, input_hash, status, provider, result_json, last_error, created_at, updated_at)
       VALUES (?,?,?,?,?,'completed','initiatives_v1',?,NULL,?,?)`
    ).bind(SCOPE_RESUME, resumeHashKey, lrn.id, KIND_RESUME_IDX, resumeHashKey, idxJson, now, now).run();

    await saveRunAndEvidence(db, run, init, now);

    return jsonRes({
      ok: true,
      run,
      resumePath: `/wisaa/initiative/${encodeURIComponent(init.id)}?resume=${encodeURIComponent(resumeCode)}`,
    }, 201, {
      ...NO_STORE,
      ...(lrn.setCookie ? {'Set-Cookie': lrn.setCookie} : {}),
    });
  }

  // GET /api/wisaa/initiatives/:id/resume — Auto-resume via cookie OR cross-profile via Resume Code
  if (request.method === 'GET' && action === 'resume') {
    const db = requireDb(env);
    const codeParam = normalizeResumeCode(url.searchParams.get('code') || url.searchParams.get('resume') || '');
    const runParam = clip(url.searchParams.get('run') || '', 80);

    let run = null;
    let viaCode = false;
    if (codeParam) {
      run = await resolveRunByResumeCode(db, codeParam);
      viaCode = Boolean(run);
    } else {
      let lrn = null;
      try { lrn = await learning.learner(db, request, now, {create: false}); } catch { lrn = null; }
      if (lrn && runParam) {
        const loaded = await loadRun(db, runParam);
        if (loaded && loaded.learnerId === lrn.id && loaded.initiativeId === rawId) run = loaded;
      } else if (lrn) {
        const {results} = await db.prepare(
          'SELECT result_json FROM wisaa_operations WHERE scope_id=? AND owner_id=? AND kind=? ORDER BY updated_at DESC LIMIT 15'
        ).bind(SCOPE_RUNS, lrn.id, KIND_RUN).all();
        for (const r of results || []) {
          const cand = safeJson(r.result_json);
          if (cand && cand.initiativeId === rawId) { run = cand; break; }
        }
      }
    }

    if (!run || run.initiativeId !== rawId) {
      throw new WisaaError(404, 'resume_not_found', 'لم يُعثر على نقطة استكمال محفوظة بهذا الرمز.');
    }
    const init = await findInitiativeById(db, run.initiativeId);
    if (!init) throw new WisaaError(404, 'initiative_not_found', 'المبادرة التفاعلية غير موجودة.');

    if (viaCode && !run.resumedFromCheckpoint && run.status !== 'completed') {
      run.resumedFromCheckpoint = true;
      run.updatedAt = now;
      await saveRunAndEvidence(db, run, init, now);
    }

    return jsonRes({
      ok: true,
      resumedVia: viaCode ? 'resume_code' : 'learner_session',
      run,
      initiative: publicInitiativeView(init),
    }, 200, NO_STORE);
  }

  // POST /api/wisaa/initiatives/:id/checkpoint — Atomic mid-branch checkpoint (cookie OR resumeCode)
  if (request.method === 'POST' && action === 'checkpoint') {
    sameOriginWrite(request, WisaaError);
    const db = requireDb(env);
    const body = await readJson(request, 32768);
    let run = null;
    if (body.resumeCode) {
      run = await resolveRunByResumeCode(db, body.resumeCode);
    }
    if (!run && body.runId) {
      const lrn = await learning.learner(db, request, now, {create: false});
      const cand = await loadRun(db, body.runId);
      if (cand && cand.learnerId === lrn.id) run = cand;
    }
    if (!run || run.initiativeId !== rawId) {
      throw new WisaaError(404, 'run_not_found', 'جلسة المبادرة غير موجودة أو انتهت.');
    }
    const init = await findInitiativeById(db, run.initiativeId);
    if (!init) throw new WisaaError(404, 'initiative_not_found', 'المبادرة التفاعلية غير موجودة.');

    if (run.status === 'completed') {
      return jsonRes({ok: true, run, alreadyCompleted: true}, 200, NO_STORE);
    }

    const incomingSeq = Number(body.stepSeq);
    if (Number.isInteger(incomingSeq) && incomingSeq > 0 && incomingSeq <= run.stepSeq && body.event === 'choice') {
      return jsonRes({ok: true, run, replayed: true}, 200, NO_STORE);
    }

    if (body.resumedFromCheckpoint === true) run.resumedFromCheckpoint = true;
    if (body.prefs && typeof body.prefs === 'object') {
      if (typeof body.prefs.muted === 'boolean') run.prefs.muted = body.prefs.muted;
      if (typeof body.prefs.captionsOn === 'boolean') run.prefs.captionsOn = body.prefs.captionsOn;
    }
    if (typeof body.openingSkipped === 'boolean') run.openingSkipped = body.openingSkipped;
    if (typeof body.phase === 'string' && ['opening', 'node', 'transfer'].includes(body.phase)) {
      run.phase = body.phase;
    }
    if (typeof body.audioClipId === 'string' && body.audioClipId.trim()) {
      const cid = clip(body.audioClipId, 80);
      if (cid && !run.audioPlayedClips.includes(cid)) run.audioPlayedClips.push(cid);
      if (typeof body.audioProvenance === 'string' && body.audioProvenance.trim()) {
        run.audioProvenance = clip(body.audioProvenance, 40);
      }
    }
    if (typeof body.inspectedCardId === 'string' && body.inspectedCardId.trim()) {
      const cardId = clip(body.inspectedCardId, 80);
      if (!run.inspectedCards.includes(cardId)) {
        run.inspectedCards.push(cardId);
        // Update cluesExamined / evidenceChecks meter automatically when cards are inspected
        if (Object.hasOwn(run.state, 'cluesExamined')) {
          run.state = applyInitiativeStateDelta(run.state, {cluesExamined: 1}, init.meters);
        }
      }
    }

    let lastFeedback = null;
    if (body.event === 'choice' && body.nodeId && body.choiceId) {
      const node = init.nodes?.[String(body.nodeId)];
      if (!node) throw new WisaaError(400, 'invalid_node', 'المشهد المحدد غير صالح.');
      const ch = (node.choices || []).find(c => c.id === String(body.choiceId));
      if (!ch) throw new WisaaError(400, 'invalid_choice', 'الخيار المحدد غير صالح.');
      run.state = applyInitiativeStateDelta(run.state, ch.stateDelta || {}, init.meters);
      run.decisions.push({
        nodeId: node.id,
        choiceId: ch.id,
        choiceLabelAr: ch.labelAr,
        tone: ch.tone || 'optimal',
        explanationAr: ch.explanationAr || '',
        misconceptionAddressedAr: ch.misconceptionAddressedAr || null,
        stateAfter: {...run.state},
        at: now,
      });
      if (ch.nextNodeId === '__transfer__') {
        run.phase = 'transfer';
      } else if (init.nodes?.[ch.nextNodeId]) {
        run.phase = 'node';
        run.currentNodeId = ch.nextNodeId;
      }
      run.stepSeq = Number.isInteger(incomingSeq) && incomingSeq > run.stepSeq ? incomingSeq : run.stepSeq + 1;
      lastFeedback = {
        tone: ch.tone || 'optimal',
        explanationAr: ch.explanationAr || '',
        misconceptionAddressedAr: ch.misconceptionAddressedAr || null,
        stateDelta: ch.stateDelta || {},
      };
    }

    run.updatedAt = now;
    await saveRunAndEvidence(db, run, init, now);
    return jsonRes({ok: true, run, lastFeedback}, 200, NO_STORE);
  }

  // POST /api/wisaa/initiatives/:id/transfer — Submit & server-grade fresh independent transfer task
  if (request.method === 'POST' && action === 'transfer') {
    sameOriginWrite(request, WisaaError);
    const db = requireDb(env);
    const body = await readJson(request, 16384);
    let run = null;
    if (body.resumeCode) {
      run = await resolveRunByResumeCode(db, body.resumeCode);
    }
    if (!run && body.runId) {
      const lrn = await learning.learner(db, request, now, {create: false});
      const cand = await loadRun(db, body.runId);
      if (cand && cand.learnerId === lrn.id) run = cand;
    }
    if (!run || run.initiativeId !== rawId) {
      throw new WisaaError(404, 'run_not_found', 'جلسة المبادرة غير موجودة.');
    }
    const init = await findInitiativeById(db, run.initiativeId);
    if (!init) throw new WisaaError(404, 'initiative_not_found', 'المبادرة التفاعلية غير موجودة.');

    if (run.status === 'completed' && run.independentTransfer) {
      return jsonRes({ok: true, run, transfer: run.independentTransfer, replayed: true}, 200, NO_STORE);
    }

    const graded = gradeTransferTask(init, body.choiceId);
    if (!graded.attempted) {
      throw new WisaaError(400, 'transfer_choice_required', 'اختر إجابة لمهمة النقل المستقلة أولًا.');
    }

    run.independentTransfer = graded;
    run.status = 'completed';
    run.phase = 'completed';
    run.completedAt = now;
    run.updatedAt = now;
    await saveRunAndEvidence(db, run, init, now);

    return jsonRes({ok: true, run, transfer: graded}, 200, NO_STORE);
  }

  // GET /api/wisaa/initiatives/:id/evidence — Teacher scoped evidence dashboard
  if (request.method === 'GET' && action === 'evidence') {
    const actor = await helpers.teacher(false);
    const db = requireDb(env);
    const init = await findInitiativeById(db, rawId, {actor});
    if (!init) throw new WisaaError(404, 'initiative_not_found', 'المبادرة التفاعلية غير موجودة.');
    const summary = await aggregateInitiativeEvidence(db, actor, init, {
      assignCode: url.searchParams.get('assign') || '',
    });
    return jsonRes({ok: true, ...summary}, 200, NO_STORE);
  }

  // POST /api/wisaa/initiatives/:id/generate-report — Exam-free teacher initiative report from activity evidence!
  if (request.method === 'POST' && action === 'generate-report') {
    const actor = await helpers.teacher(true);
    const db = requireDb(env);
    const init = await findInitiativeById(db, rawId, {actor});
    if (!init) throw new WisaaError(404, 'initiative_not_found', 'المبادرة التفاعلية غير موجودة.');
    const body = await readJson(request, 32768);
    const generated = await generateInitiativeTeacherReport(db, actor, init, body, now);
    return jsonRes({ok: true, ...generated}, 201, NO_STORE);
  }

  return null;
}
