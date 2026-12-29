// Positive/adversarial regressions for the five real workflow audit reproductions.
// Real service functions + ephemeral Miniflare D1. No build, browser, live provider or deploy.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {analyzeNoorWorkbook, persistImport} from '../cloudflare/published81/wisaa/wisaa-imports.mjs';
import {analyzeCohortScores, analyzePrePostMatched, parseNoorTable} from '../cloudflare/published81/wisaa/analytics-engine.mjs';
import {getSchoolLifecycleStatus, createAcademicTerm, listTermAssignableEntities, assignEntitiesToAcademicTerm} from '../cloudflare/published81/wisaa/wisaa-school-lifecycle.mjs';
import {updateRemedialPlan, remeasureRemedialPlan, listRemedialPlans, generateConnectedInterventionBundle, getInterventionSourceSnapshot, refreshPlanReportMetrics, refreshImportReportMetrics, refreshAssessmentReportMetrics} from '../cloudflare/published81/wisaa/wisaa-assessments.mjs';
import {getReport, transitionReport, editReport} from '../cloudflare/published81/wisaa/wisaa-reports.mjs';

const project = path.resolve(import.meta.dirname, '..'), source = path.join(project, 'cloudflare/published81/wisaa');
const out = path.resolve(project, '../evidence/implementation-v14/backend');
await fs.mkdir(out, {recursive: true});
const files = ['analytics-engine.mjs', 'wisaa-imports.mjs', 'wisaa-school-lifecycle.mjs', 'wisaa-assessments.mjs', 'wisaa-reports.mjs', 'wisaa-data-integrity.mjs'];
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const fingerprints = async () => Object.fromEntries(await Promise.all(files.map(async file => [file, hash(await fs.readFile(path.join(source, file)))])));
const sourceBefore = await fingerprints(), startedAtUtc = new Date().toISOString(), checks = [], T = 1800000000000;
const mf = new Miniflare({modules: true, script: 'export default {fetch(){return new Response("v14-isolated-functional")}}', compatibilityDate: '2026-05-22', cf: false, telemetry: {enabled: false}, d1Databases: {DB: 'v14-workflow'}, d1Persist: false, outboundService: async () => new Response('No network', {status: 503})});
const db = await mf.getD1Database('DB');
const actor = suffix => ({teacherId: `teacher_${suffix}`, scopeId: `school:${suffix}`, schoolId: suffix, role: 'teacher', name: 'معلم اصطناعي'});
const director = a => ({...a, teacherId: `director_${a.schoolId}`, role: 'director'});
async function check(name, action) {try {const facts = await action(); checks.push({name, passed: true, facts}); console.log('PASS ' + name);} catch (error) {checks.push({name, passed: false, error: String(error.stack || error)}); console.log('FAIL ' + name + '\n' + error.stack);}}
const rejected = (promise, code) => assert.rejects(promise, e => e.code === code);
const count = async (a, table) => Number((await db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE scope_id=?`).bind(a.scopeId).first()).n);
async function readPlan(id) {const row = await db.prepare('SELECT * FROM wisaa_entities WHERE id=?').bind(id).first(); return {...row, payload: JSON.parse(row.payload_json)};}
const baseline = [{studentRef: 'target-id', name: 'Target', score: 10, maxScore: 20}];
async function plan(a, id, payload = {planStatus: 'active', executionLog: [], baseline: {metrics: {maxScore: 20}, studentSnapshots: baseline}}, at = T) {
  await db.prepare("INSERT INTO wisaa_entities(id,scope_id,owner_id,entity_type,title,status,generation,payload_json,created_at,updated_at) VALUES(?,?,?,'plan',?,'draft','manual',?,?,?)").bind(id, a.scopeId, a.teacherId, 'خطة اصطناعية ' + id, JSON.stringify(payload), at, at).run();
  return (await listRemedialPlans(db, a)).find(row => row.id === id);
}
function decorated(base, {first, batch, prepare} = {}) {
  return {prepare(sql) {
    if (prepare) prepare(sql);
    let stmt = base.prepare(sql);
    const wrapper = {sql, bind(...values) {stmt = stmt.bind(...values); return wrapper;}, first: async (...args) => {const row = await stmt.first(...args); return first ? first(sql, row) : row;}, all: () => stmt.all(), run: () => stmt.run(), raw: () => stmt.raw(), native: () => stmt};
    return wrapper;
  }, batch: statements => {const natives = statements.map(s => s.native?.() || s); const run = extra => base.batch([...natives, ...(extra || [])]); return batch ? batch(statements, run) : run();}};
}
function rendezvous(id) {
  let reads = 0, release; const gate = new Promise(resolve => {release = resolve;});
  return {db: decorated(db, {first: async (sql, row) => {if (sql.includes('FROM wisaa_entities WHERE id=') && row?.id === id && ++reads <= 2) {if (reads === 2) release(); await gate;} return row;}}), reads: () => reads};
}
const operation = (version = 1, extra = {}) => ({expectedVersion: version, operationId: 'operation_first', ...extra});
const entry = note => ({executionEntry: {note}});
const post = extra => ({postMaxScore: 20, postRecords: [{studentId: 'target-id', name: 'Target', score: 20}], ...extra});
async function importedBundle(a, id, kind = 'noor') {
  const students = [{studentId: 'target-id', identitySource: 'explicit', name: 'Target', score: 10, maxScore: 20}, {studentId: 'absent-id', name: 'غائب اصطناعي', score: 'absent', maxScore: 20}];
  const summary = kind === 'noor' ? {students} : {matched: students, notSubmitted: [], matchedCount: 2, notSubmittedCount: 0, analysis: analyzeCohortScores(students, {maxScore: 20})};
  const saved = await persistImport(db, a, kind, hash(id), {maxScore: 20}, summary, T);
  const sourceType = kind === 'noor' ? 'noor_import' : 'forms_import';
  const input = await getInterventionSourceSnapshot(db, a, {sourceType, sourceRef: saved.importId});
  const bundle = await generateConnectedInterventionBundle(db, a, {...input, operationId: 'bundle_operation'}, T);
  return {saved, sourceType, summary, students, bundle};
}
async function approve(a, id, now = T + 10) {
  await transitionReport(db, a, id, {action: 'submit'}, now);
  const current = await getReport(db, a, id);
  return transitionReport(db, director(a), id, {action: 'approve', expectedVersion: current.version}, now + 1);
}
async function assessmentFixture(a, id) {
  const forms = {forms: [{formCode: 'A', formId: 'A', items: [{questionId: 'q1', type: 'mcq', points: 20, stem: 'سؤال اصطناعي', options: ['أ', 'ب'], answerKey: 'A'}], totalPoints: 20}], totalPoints: 20};
  await db.prepare('INSERT INTO wisaa_saved_assessments(id,scope_id,owner_id,title,track_id,share_code,policy_json,forms_json,version,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,1,?,?,?)')
    .bind(id, a.scopeId, a.teacherId, 'اختبار اصطناعي', 'general-ed', 'share_' + id, '{}', JSON.stringify(forms), 'draft', T, T).run();
  await db.prepare('INSERT INTO wisaa_assessment_submissions(id,assessment_id,scope_id,student_name,student_ref,form_code,answers_json,earned,max_points,pending_manual,submitted_at) VALUES(?,?,?,?,?,?,?,10,20,0,?)')
    .bind(id + '_submission', id, a.scopeId, 'Target', 'target-id', 'A', JSON.stringify({items: [], summary: {totalMaxPoints: 20, autoGradedPoints: 10}, attendanceStatus: 'graded'}), T).run();
  return id;
}
async function assessmentBundle(a, id) {
  await assessmentFixture(a, id);
  const input = await getInterventionSourceSnapshot(db, a, {sourceType: 'assessment', sourceRef: 'assessment:' + id}, T);
  return generateConnectedInterventionBundle(db, a, {...input, operationId: 'assessment_bundle'}, T);
}
async function makeLegacyPlanReferences(reportId) {
  // This deliberately seeds the OLD persisted representation in a temporary DB.
  // It is not a production operation or a mutation exposed by any service.
  const strip = report => ({...report, sections: (report.sections || []).filter(section => section.id !== 'plan_followup_metrics').map(section => {
    if (!String(section.sourceRef || '').startsWith('plan:')) return section;
    const copy = {...section}; delete copy.sourceVersion; return copy;
  })});
  const row = await db.prepare('SELECT payload_json FROM wisaa_reports WHERE id=?').bind(reportId).first();
  await db.prepare('UPDATE wisaa_reports SET payload_json=? WHERE id=?').bind(JSON.stringify(strip(JSON.parse(row.payload_json))), reportId).run();
  const snapshots = await db.prepare('SELECT version,snapshot_json FROM wisaa_report_versions WHERE report_id=?').bind(reportId).all();
  for (const snapshot of snapshots.results) await db.prepare('UPDATE wisaa_report_versions SET snapshot_json=? WHERE report_id=? AND version=?').bind(JSON.stringify(strip(JSON.parse(snapshot.snapshot_json))), reportId, snapshot.version).run();
}
try {
  for (const file of ['wisaa-schema.sql', 'wisaa-schema-v2.sql', 'wisaa-schema-v3.sql']) for (const sql of (await fs.readFile(path.join(source, file), 'utf8')).split('--> statement-breakpoint').map(s => s.trim()).filter(Boolean)) await db.prepare(sql).run();
  for (const sql of (await fs.readFile(path.join(project, 'cloudflare/migrations/0022_wisaa_academic_terms.sql'), 'utf8')).split('--> statement-breakpoint').map(s => s.trim()).filter(Boolean)) await db.prepare(sql).run();
  for (const sql of ['CREATE TABLE nafs_schools(id TEXT PRIMARY KEY,name TEXT)', 'CREATE TABLE nafs_school_members(school_id TEXT,teacher_id TEXT,role TEXT,active INTEGER,consented_at INTEGER)', 'CREATE TABLE classroom_teachers(id TEXT PRIMARY KEY,name TEXT,email TEXT)']) await db.prepare(sql).run();

  await check('L01 actual XLSX 0/14/20/absent yields all four rows, three graded and complete metrics', async () => {
    const bytes = new Uint8Array(await fs.readFile(path.join(project, 'scripts/fixtures/noor-v14-0-14-20-absent.xlsx')));
    const result = await analyzeNoorWorkbook(bytes, {maxScore: 20});
    assert.equal(result.rows.length, 4); assert.equal(result.rows[0].score, 0); assert.equal(result.rows[0].includedInMetrics, true);
    assert.equal(result.combined.gradedItems.length, 3); assert.equal(result.combined.nonGradedItems.length, 1); assert.equal(result.combined.counts.graded, 3);
    assert.equal(result.combined.stats.mean, 11.33); assert.equal(result.combined.stats.passRatePercent, 66.67); assert.equal(result.combined.stats.masteryRatePercent, 33.33);
    assert.deepEqual(result.rows.filter(r => r.includedInMetrics).map(r => r.percent), [0, 70, 100]);
    await fs.writeFile(path.join(out, 'Noor-Synthetic-0-14-20-Absent.xlsx'), bytes);
    return {counts: result.combined.counts, rows: result.rows.length, mean: result.combined.stats.mean, masteryRatePercent: result.combined.stats.masteryRatePercent};
  });
  await check('L01 canonical rows preserve every non-graded/review/duplicate state without inventing zero', () => {
    const records = [0, 'absent', 'exempt', 'unrecorded', 'grading', 'incomplete', '', 'bad', -1, 21].map((score, index) => ({studentId: 's' + index, name: 'سجل ' + index, score, maxScore: 20}));
    records.push({...records[0], score: 20});
    const a = analyzeCohortScores(records, {maxScore: 20});
    assert.equal(a.rows.length, 11); assert.equal(a.gradedItems.length, 1); assert.equal(a.rows.at(-1).duplicate, true); assert.equal(a.rows.at(-1).includedInMetrics, false);
    for (const row of a.rows.slice(1, -1)) assert.equal(row.score, null);
    assert.equal(a.rows.filter(r => r.needsReview).length, 5);
  });
  await check('L01 text and workbook share rows contract; row-position IDs never cross-match different names', () => {
    const before = parseNoorTable('أحمد\t0\nسالم\t14\nناصر\t20\nغائب\tغائب', {maxScore: 20});
    const after = parseNoorTable('ناصر\t20\nأحمد\t10\nسالم\t18', {maxScore: 20});
    assert.equal(before.rows.length, 4); assert.equal(before.combined.counts.graded, 3); assert.equal(before.students[0].identitySource, 'row');
    const compared = analyzePrePostMatched(before.students, after.students, {preMaxScore: 20, postMaxScore: 20});
    assert.equal(compared.matchedCount, 3); assert.ok(compared.matched.every(r => r.matchStrategy === 'unique_name'));
    assert.equal(compared.matched.find(r => r.name === 'أحمد').prePercent, 0);
  });
  await check('L02 61 reports/101 plans are complete totals; oldest approval and remeasurement remain counted', async () => {
    const small = actor('limitedTotals');
    await plan(small,'limited_plan',{planStatus:'remeasured',remeasurementResult:{deltaPercentagePoints:12,matchedCount:1}},T);
    const restricted=await getSchoolLifecycleStatus(db,director(small));
    assert.equal(restricted.tamayoz.avgDeltaPp,null);
    assert.equal(restricted.tamayoz.remeasuredPlans,1);
    const a = actor('totals');
    await db.prepare('INSERT INTO nafs_schools VALUES(?,?)').bind(a.schoolId, 'مدرسة اصطناعية').run();
    for (let i = 0; i < 61; i++) await db.prepare("INSERT INTO wisaa_reports(id,scope_id,owner_id,family,title,document_identity,template_origin,content_status,approval_status,version,approved_version,payload_json,created_at,updated_at) VALUES(?,?,?,'improvement_plan',?,'platform','platform','draft',?,1,?,'{}',?,?)").bind('report_count_' + i, a.scopeId, a.teacherId, 'تقرير ' + i, i === 0 ? 'approved_internal' : 'not_submitted', i === 0 ? 1 : null, T + i, T + i).run();
    for (let i = 0; i < 101; i++) await plan(a, 'plan_count_' + i, i === 0 ? {planStatus: 'remeasured', remeasurementResult: {deltaPercentagePoints: 12, matchedCount: 5}} : {planStatus: 'draft'}, T + i);
    for (let i = 0; i < 202; i++) await db.prepare('INSERT INTO nafs_school_members VALUES(?,?,?,1,?)').bind(a.schoolId, 'member_' + i, i ? 'teacher' : 'principal', T + i).run();
    const result = await getSchoolLifecycleStatus(db, director(a));
    assert.equal(result.counts.reports, 61); assert.equal(result.counts.plans, 101); assert.equal(result.recentReports?.length || 0, 0); // director status exposes counts/tamayoz, not a second report list
    assert.equal(result.tamayoz.approvedReports, 1); assert.equal(result.tamayoz.remeasuredPlans, 1); assert.equal(result.tamayoz.avgDeltaPp, 12);
    assert.equal(result.tamayoz.activeMembersCount, 202); assert.equal(result.members.length, 200);
    const empty = await getSchoolLifecycleStatus(db, director(actor('empty_totals'))); assert.equal(empty.counts.reports, 0); assert.equal(empty.counts.plans, 0);
    return {reports: 61, plans: 101, approved: 1, remeasured: 1, avgDeltaPp: 12, activeMembers: 202};
  });
  await check('L02 database failure is surfaced instead of false zero metrics', async () => {
    const broken = decorated(db, {prepare: sql => {if (sql.includes('AS total') && sql.includes('FROM wisaa_reports')) throw new Error('synthetic D1 read failure');}});
    await assert.rejects(getSchoolLifecycleStatus(broken, director(actor('totals'))), /synthetic D1 read failure/);
  });
  await check('L03/04 scoped actor, owner and director authorization remains enforced', async () => {
    const a = actor('auth'), p = await plan(a, 'auth_plan');
    await rejected(updateRemedialPlan(db, {}, p.id, operation(1, entry('شاهد اصطناعي'))), 'authentication_required');
    await rejected(updateRemedialPlan(db, {...a, teacherId: 'another'}, p.id, operation(1, entry('شاهد اصطناعي'))), 'plan_not_found');
    await rejected(updateRemedialPlan(db, actor('other_scope'), p.id, operation(1, entry('شاهد اصطناعي'))), 'plan_not_found');
    const saved = await updateRemedialPlan(db, director(a), p.id, operation(1, entry('حفظ المدير المصرح')), T + 1); assert.equal(saved.version, 2);
  });
  await check('L03/04 missing operation/version rejected before any write', async () => {
    const a = actor('required'), p = await plan(a, 'required_plan');
    await rejected(updateRemedialPlan(db, a, p.id, entry('شاهد اصطناعي')), 'operation_id_required');
    await rejected(updateRemedialPlan(db, a, p.id, {operationId: 'operation_required', ...entry('شاهد اصطناعي')}), 'plan_version_required');
    assert.equal((await readPlan(p.id)).payload.executionLog.length, 0); assert.equal(await count(a, 'wisaa_operations'), 0);
  });
  await check('L03 two saves from one version yield one success and explicit conflict; refreshed retry preserves both entries', async () => {
    const a = actor('race'), p = await plan(a, 'race_plan'), barrier = rendezvous(p.id);
    const bodies = [operation(1, {...entry('شاهد التنفيذ الأول'), operationId: 'race_first'}), operation(1, {...entry('شاهد التنفيذ الثاني'), operationId: 'race_second'})];
    const results = await Promise.allSettled(bodies.map(body => updateRemedialPlan(barrier.db, a, p.id, body, T + 1)));
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1); const failed = results.findIndex(r => r.status === 'rejected'); assert.equal(results[failed].reason.code, 'plan_changed');
    assert.equal((await readPlan(p.id)).payload.executionLog.length, 1);
    const retried = await updateRemedialPlan(db, a, p.id, {...bodies[failed], expectedVersion: 2}, T + 2); assert.equal(retried.payload.executionLog.length, 2); assert.equal(retried.version, 3);
    return {initialSuccesses: 1, explicitConflicts: 1, entriesAfterRefresh: 2};
  });
  await check('L04 same-operation concurrent requests persist one exact witness and replay one receipt', async () => {
    const a = actor('same_race'), p = await plan(a, 'same_race_plan'), barrier = rendezvous(p.id), body = operation(1, entry('شاهد واحد متزامن'));
    const results = await Promise.all([updateRemedialPlan(barrier.db, a, p.id, body, T + 1), updateRemedialPlan(barrier.db, a, p.id, body, T + 2)]);
    assert.equal((await readPlan(p.id)).payload.executionLog.length, 1); assert.equal(results[0].payload.executionLog[0].id, results[1].payload.executionLog[0].id);
    assert.equal(await count(a, 'wisaa_operations'), 1); assert.equal(results.filter(r => r.operation.replayed).length, 1);
  });
  await check('L04 retry reuses witness/time/version; changed body under same operation conflicts', async () => {
    const a = actor('retry'), p = await plan(a, 'retry_plan'), body = operation(1, entry('شاهد واحد لمحاكاة إعادة الطلب بعد فقد الرد'));
    const first = await updateRemedialPlan(db, a, p.id, body, T + 1), replay = await updateRemedialPlan(db, a, p.id, body, T + 100);
    assert.deepEqual(first.payload, replay.payload); assert.equal(first.version, replay.version); assert.equal(replay.operation.replayed, true);
    await rejected(updateRemedialPlan(db, a, p.id, {...body, executionEntry: {note: 'محتوى مختلف'}}), 'operation_conflict');
    assert.equal((await readPlan(p.id)).payload.executionLog.length, 1);
  });
  await check('L03/04 D1 error inside atomic batch rolls back note and operation; retry same ID saves once', async () => {
    const a = actor('rollback'), p = await plan(a, 'rollback_plan'), body = operation(1, entry('شاهد اختبار الرجوع'));
    const broken = decorated(db, {batch: (_statements, run) => run([db.prepare('INSERT INTO deliberately_missing_table VALUES(1)')])});
    await rejected(updateRemedialPlan(broken, a, p.id, body), 'operation_retryable');
    assert.equal((await readPlan(p.id)).payload.executionLog.length, 0); assert.equal(await count(a, 'wisaa_operations'), 0);
    const result = await updateRemedialPlan(db, a, p.id, body); assert.equal(result.payload.executionLog.length, 1);
  });
  await check('L04 actual committed batch with simulated lost transport response recovers durable operation', async () => {
    const a = actor('lost_reply'), p = await plan(a, 'lost_reply_plan'), body = operation(1, entry('شاهد اختبار فقد رد الحفظ'));
    const lost = decorated(db, {batch: async (_statements, run) => {await run(); throw new Error('simulated response lost after COMMIT');}});
    const result = await updateRemedialPlan(lost, a, p.id, body); assert.equal(result.operation.replayed, true); assert.equal((await readPlan(p.id)).payload.executionLog.length, 1);
    await updateRemedialPlan(db, a, p.id, body); assert.equal(await count(a, 'wisaa_operations'), 1);
  });
  await check('L05 2001-row request below HTTP size limit rejects explicitly and preserves all prior state', async () => {
    const a = actor('limit'), p = await plan(a, 'limit_plan'), before = await readPlan(p.id);
    const rows = [...Array.from({length: 2000}, () => ({name: 'x', score: 'absent'})), {name: 'Target', score: 20}];
    const body = operation(1, {postMaxScore: 20, postRecords: rows}); const bytes = new TextEncoder().encode(JSON.stringify(body)).length; assert.ok(bytes < 65536);
    assert.equal(analyzePrePostMatched(baseline, rows, {preMaxScore: 20, postMaxScore: 20}).deltaPercentagePoints, 50);
    await rejected(remeasureRemedialPlan(db, a, p.id, body), 'remeasurement_rows_too_large');
    assert.equal((await readPlan(p.id)).payload_json, before.payload_json); assert.equal(await count(a, 'wisaa_operations'), 0);
    return {inputRows: 2001, requestBytes: bytes, rejected: true, noWrite: true};
  });
  await check('L05 exactly 2000 rows retain final valid student and report all excluded rows', async () => {
    const a = actor('boundary'), p = await plan(a, 'boundary_plan');
    const rows = [...Array.from({length: 1999}, () => ({name: 'x', score: 'absent'})), {name: 'Target', score: 20}];
    const result = await remeasureRemedialPlan(db, a, p.id, operation(1, {postMaxScore: 20, postRecords: rows}), T + 1);
    assert.equal(result.remeasurement.matchedCount, 1); assert.equal(result.remeasurement.deltaPercentagePoints, 50); assert.equal(result.remeasurement.inputSummary.postRows, 2000); assert.equal(result.remeasurement.inputSummary.postExcludedRows, 1999);
    assert.equal(result.version, 2); assert.equal((await readPlan(p.id)).payload.planStatus, 'remeasured');
  });
  await check('L05 oversized pre-cohort and malformed rows are rejected without silent filtering', async () => {
    const a = actor('invalid_rows'), p = await plan(a, 'invalid_rows_plan');
    await rejected(remeasureRemedialPlan(db, a, p.id, operation(1, post({preRecords: Array.from({length: 2001}, () => baseline[0])}))), 'remeasurement_rows_too_large');
    await rejected(remeasureRemedialPlan(db, a, p.id, operation(1, post({postRecords: [null, {name: 'Target', score: 20}]}))), 'invalid_remeasurement_rows');
    assert.equal(await count(a, 'wisaa_operations'), 0);
  });
  await check('L05 invalid or missing maximum is not silently replaced by 100', async () => {
    const a = actor('invalid_max'), p = await plan(a, 'invalid_max_plan');
    for (const max of [0, -20, true, 'not-a-number']) await rejected(remeasureRemedialPlan(db, a, p.id, operation(1, post({postMaxScore: max}))), 'invalid_remeasurement_max_score');
    const missing = await plan(a, 'missing_max_plan', {planStatus: 'active', baseline: {studentSnapshots: [{name: 'Target', score: 10}]}});
    await rejected(remeasureRemedialPlan(db, a, missing.id, operation(1, {postRecords: [{name: 'Target', score: 20}]})), 'no_matched_students');
    assert.equal(await count(a, 'wisaa_operations'), 0);
  });
  await check('L05 zero matches and duplicate explicit IDs cannot mark a plan remeasured', async () => {
    const a = actor('no_match'), p = await plan(a, 'no_match_plan');
    await rejected(remeasureRemedialPlan(db, a, p.id, operation(1, post({postRecords: [{studentId: 'different', name: 'Target', score: 20}]}))), 'no_matched_students');
    await rejected(remeasureRemedialPlan(db, a, p.id, operation(1, post({postRecords: [{studentId: 'target-id', name: 'Target', score: 20}, {studentId: 'target-id', name: 'Target', score: 5}]}))), 'no_matched_students');
    assert.equal((await readPlan(p.id)).payload.planStatus, 'active'); assert.equal(await count(a, 'wisaa_operations'), 0);
  });
  await check('L05 valid stable IDs distinguish duplicate names and preserve zero scores', async () => {
    const a = actor('stable_ids'), p = await plan(a, 'stable_ids_plan', {planStatus: 'active', baseline: {metrics: {maxScore: 20}, studentSnapshots: [{studentId: 'id_a', name: 'اسم مكرر', score: 0, maxScore: 20}, {studentId: 'id_b', name: 'اسم مكرر', score: 10, maxScore: 20}]}});
    const result = await remeasureRemedialPlan(db, a, p.id, operation(1, post({postRecords: [{studentId: 'id_b', name: 'اسم مكرر', score: 20}, {studentId: 'id_a', name: 'اسم مكرر', score: 10}]})), T + 1);
    assert.equal(result.remeasurement.matchedCount, 2); assert.equal(result.remeasurement.deltaPercentagePoints, 50); assert.equal(result.remeasurement.matched.find(r => r.studentId === 'id_a').prePercent, 0);
  });
  await check('L05 remeasurement retry is idempotent and archived plans stay closed', async () => {
    const a = actor('remeasure_retry'), p = await plan(a, 'remeasure_retry_plan'), body = operation(1, post());
    const first = await remeasureRemedialPlan(db, a, p.id, body, T + 1), replay = await remeasureRemedialPlan(db, a, p.id, body, T + 2);
    assert.deepEqual(first.remeasurement, replay.remeasurement); assert.equal(replay.operation.replayed, true);
    await updateRemedialPlan(db, a, p.id, operation(2, {operationId: 'archive_plan', planStatus: 'archived'}), T + 3);
    await rejected(updateRemedialPlan(db, a, p.id, operation(3, {operationId: 'illegal_open', planStatus: 'active'})), 'plan_archived');
    await rejected(remeasureRemedialPlan(db, a, p.id, operation(3, {...post(), operationId: 'illegal_measure'})), 'plan_archived');
  });
  await check('L03 note and remeasurement racing from one version cannot overwrite each other', async () => {
    const a = actor('mixed_race'), p = await plan(a, 'mixed_race_plan'), barrier = rendezvous(p.id);
    const results = await Promise.allSettled([updateRemedialPlan(barrier.db, a, p.id, operation(1, entry('شاهد متزامن مع القياس')), T + 1), remeasureRemedialPlan(barrier.db, a, p.id, operation(1, {...post(), operationId: 'different_measure_op'}), T + 1)]);
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1); assert.equal(results.find(r => r.status === 'rejected').reason.code, 'plan_changed');
    assert.equal(await count(a, 'wisaa_operations'), 1);
  });
  await check('linked draft report and plan save/remeasure advance together with exact metrics and replay', async () => {
    const a = actor('linked_draft'), {bundle} = await importedBundle(a, 'linked_draft');
    assert.equal(bundle.plan.version, 1);
    const saved = await updateRemedialPlan(db, a, bundle.plan.id, operation(1, entry('تنفيذ نشاط الدعم الاصطناعي')), T + 1);
    assert.equal(saved.linkedReport.status, 'updated_draft'); assert.equal(saved.linkedReport.version, 2);
    const remBody = operation(2, {...post(), operationId: 'measure_linked'});
    const measured = await remeasureRemedialPlan(db, a, bundle.plan.id, remBody, T + 2);
    assert.equal(measured.linkedReport.version, 3); assert.equal(measured.version, 3);
    const report = await getReport(db, a, bundle.report.id), section = report.sections.find(s => s.id === 'plan_followup_metrics');
    assert.ok(section.body.includes('50 نقطة مئوية')); assert.ok(section.body.includes('عدد شواهد التنفيذ المحفوظة: 1')); assert.equal(section.sourceVersion, `plan:${bundle.plan.id}:3`); assert.equal(report.sourceStatus, 'current');
    await remeasureRemedialPlan(db, a, bundle.plan.id, remBody, T + 3); assert.equal((await getReport(db, a, bundle.report.id)).version, 3);
  });
  await check('linked report rollback is atomic with plan, receipt and audit event', async () => {
    const a = actor('linked_rollback'), {bundle} = await importedBundle(a, 'linked_rollback'), before = await readPlan(bundle.plan.id), beforeReport = await getReport(db, a, bundle.report.id), events = await count(a, 'wisaa_report_events');
    const broken = decorated(db, {batch: (_statements, run) => run([db.prepare('INSERT INTO deliberately_missing_table VALUES(1)')])});
    await rejected(updateRemedialPlan(broken, a, bundle.plan.id, operation(1, entry('شاهد لا يجب حفظ جزء منه'))), 'operation_retryable');
    assert.equal((await readPlan(bundle.plan.id)).payload_json, before.payload_json); assert.equal((await getReport(db, a, bundle.report.id)).version, beforeReport.version); assert.equal(await count(a, 'wisaa_report_events'), events); assert.equal(await count(a, 'wisaa_operations'), 1);
  });
  await check('approved report payload/status/snapshot remain immutable; explicit plan refresh creates a reviewable draft', async () => {
    const a = actor('approved_plan'), {bundle} = await importedBundle(a, 'approved_plan');
    const approved = await approve(a, bundle.report.id), before = await db.prepare('SELECT * FROM wisaa_reports WHERE id=?').bind(approved.id).first();
    const snapshot = await db.prepare('SELECT snapshot_json FROM wisaa_report_versions WHERE report_id=? AND version=?').bind(approved.id, approved.version).first();
    const updated = await updateRemedialPlan(db, a, bundle.plan.id, operation(1, entry('شاهد بعد اعتماد النسخة السابقة')), T + 20);
    assert.equal(updated.linkedReport.status, 'source_changed');
    const flagged = await db.prepare('SELECT * FROM wisaa_reports WHERE id=?').bind(approved.id).first();
    assert.equal(flagged.payload_json, before.payload_json); assert.equal(flagged.version, before.version); assert.equal(flagged.approval_status, before.approval_status); assert.equal(flagged.impact_flagged, 1);
    const body = {expectedVersion: approved.version, expectedPlanVersion: updated.version, operationId: 'refresh_plan_report'};
    const fresh = await refreshPlanReportMetrics(db, a, approved.id, bundle.plan.id, body, T + 21);
    assert.equal(fresh.version, approved.version + 1); assert.equal((await getReport(db, a, approved.id)).approvalStatus, 'not_submitted');
    assert.equal((await db.prepare('SELECT snapshot_json FROM wisaa_report_versions WHERE report_id=? AND version=?').bind(approved.id, approved.version).first()).snapshot_json, snapshot.snapshot_json);
    assert.equal((await refreshPlanReportMetrics(db, a, approved.id, bundle.plan.id, body, T + 22)).operation.replayed, true);
  });
  await check('in-review plan change blocks stale approval; return and refresh restore review workflow', async () => {
    const a = actor('review_stale'), {bundle} = await importedBundle(a, 'review_stale');
    await transitionReport(db, a, bundle.report.id, {action: 'submit'}, T + 1);
    const updated = await updateRemedialPlan(db, a, bundle.plan.id, operation(1, entry('شاهد تغير أثناء المراجعة')), T + 2);
    await rejected(transitionReport(db, director(a), bundle.report.id, {action: 'approve', expectedVersion: 1}, T + 3), 'report_source_stale');
    await rejected(refreshPlanReportMetrics(db, a, bundle.report.id, bundle.plan.id, {expectedVersion: 1, operationId: 'locked_refresh'}, T + 3), 'report_locked');
    await transitionReport(db, director(a), bundle.report.id, {action: 'return', reason: 'تحديث متابعة الخطة قبل الاعتماد'}, T + 4);
    await refreshPlanReportMetrics(db, a, bundle.report.id, bundle.plan.id, {expectedVersion: 1, expectedPlanVersion: updated.version, operationId: 'returned_refresh'}, T + 5);
    const final = await approve(a, bundle.report.id, T + 6); assert.equal(final.version, 2);
  });
  await check('report edit racing plan save rejects the whole operation without overwriting either draft', async () => {
    const a = actor('report_race'), {bundle} = await importedBundle(a, 'report_race'); let raced = false;
    const race = decorated(db, {batch: async (_statements, run) => {if (!raced) {raced = true; await editReport(db, a, bundle.report.id, {expectedVersion: 1, title: 'عنوان حرره المعلم'}, T + 2);} return run();}});
    await rejected(updateRemedialPlan(race, a, bundle.plan.id, operation(1, entry('شاهد متزامن مع تحرير التقرير')), T + 1), 'plan_changed');
    assert.equal((await readPlan(bundle.plan.id)).payload.executionLog?.length || 0, 0); assert.equal((await getReport(db, a, bundle.report.id)).title, 'عنوان حرره المعلم');
  });
  for (const kind of ['noor', 'forms_results']) await check(`${kind} reimport atomically flags linked approved source; refresh keeps historic plan baseline and approved snapshot`, async () => {
    const a = actor('import_' + kind), f = await importedBundle(a, 'import_' + kind, kind), approved = await approve(a, f.bundle.report.id);
    const snapBefore = await db.prepare('SELECT snapshot_json FROM wisaa_report_versions WHERE report_id=? AND version=1').bind(approved.id).first();
    const planBefore = (await readPlan(f.bundle.plan.id)).payload_json;
    const changed = structuredClone(f.summary); (kind === 'noor' ? changed.students : changed.matched)[0].score = 20;
    const saved = await persistImport(db, a, kind, hash('import_' + kind), {maxScore: 20}, changed, T + 20); assert.equal(saved.refreshed, true);
    const stale = await getReport(db, a, approved.id); assert.equal(stale.sourceStatus, 'stale'); assert.equal(stale.impactFlagged, true); assert.equal(stale.sections[0].sourceType, f.sourceType); assert.equal(stale.version, 1); assert.equal(stale.approvalStatus, 'approved_internal');
    const body = {expectedVersion: 1, operationId: 'source_report_refresh'};
    const refreshed = await refreshImportReportMetrics(db, a, approved.id, f.sourceType, saved.importId, body, T + 21); assert.equal(refreshed.version, 2); assert.equal(refreshed.metrics.mean, 20);
    const now = await getReport(db, a, approved.id); assert.equal(now.sourceStatus, 'current'); assert.equal(now.impactFlagged, false); assert.equal(now.approvalStatus, 'not_submitted');
    assert.equal((await readPlan(f.bundle.plan.id)).payload_json, planBefore); assert.equal((await db.prepare('SELECT snapshot_json FROM wisaa_report_versions WHERE report_id=? AND version=1').bind(approved.id).first()).snapshot_json, snapBefore.snapshot_json);
    assert.equal((await refreshImportReportMetrics(db, a, approved.id, f.sourceType, saved.importId, body, T + 22)).operation.replayed, true);
    const events = await count(a, 'wisaa_report_events'); await persistImport(db, a, kind, hash('import_' + kind), {maxScore: 20}, changed, T + 23); assert.equal(await count(a, 'wisaa_report_events'), events);
  });
  await check('import refresh failure rolls back summary, report flag and operation; another owner cannot replace source', async () => {
    const a = actor('import_failure'), f = await importedBundle(a, 'import_failure'), before = await db.prepare('SELECT summary_json FROM wisaa_imports WHERE id=?').bind(f.saved.importId).first();
    const changed = structuredClone(f.summary); changed.students[0].score = 20;
    const broken = decorated(db, {batch: (_statements, run) => run([db.prepare('INSERT INTO deliberately_missing_table VALUES(1)')])});
    await rejected(persistImport(broken, a, 'noor', hash('import_failure'), {maxScore: 20}, changed, T + 1), 'operation_retryable');
    assert.equal((await db.prepare('SELECT summary_json FROM wisaa_imports WHERE id=?').bind(f.saved.importId).first()).summary_json, before.summary_json); assert.equal((await getReport(db, a, f.bundle.report.id)).impactFlagged, false);
    await rejected(persistImport(db, {...a, teacherId: 'other_member'}, 'noor', hash('import_failure'), {maxScore: 20}, changed, T + 2), 'import_owned_by_other_member');
    assert.equal((await persistImport(db, a, 'noor', hash('import_failure'), {maxScore: 20}, changed, T + 3)).refreshed, true);
  });
  await check('source changes during report approval cannot clear the new stale flag or create an approval snapshot', async () => {
    const a = actor('approve_source_race'), f = await importedBundle(a, 'approve_source_race');
    await transitionReport(db, a, f.bundle.report.id, {action: 'submit'}, T + 1); const changed = structuredClone(f.summary); changed.students[0].score = 20; let raced = false;
    const race = decorated(db, {batch: async (_statements, run) => {if (!raced) {raced = true; await persistImport(db, a, 'noor', hash('approve_source_race'), {maxScore: 20}, changed, T + 2);} return run();}});
    await rejected(transitionReport(race, director(a), f.bundle.report.id, {action: 'approve', expectedVersion: 1}, T + 3), 'concurrent_transition');
    assert.equal(await count(a, 'wisaa_report_versions'), 0); const current = await getReport(db, a, f.bundle.report.id); assert.equal(current.impactFlagged, true); assert.equal(current.approvalStatus, 'in_review');
  });
  for (const kind of ['noor', 'forms_results', 'assessment']) for (const legacy of [false, true]) await check(`${kind} source-first refresh preserves ${legacy ? 'legacy unversioned' : 'new versioned'} pending plan until explicit plan refresh`, async () => {
    const seed = `source_first_${kind}_${legacy}`, a = actor(seed);
    const imported = kind === 'assessment' ? null : await importedBundle(a, seed, kind);
    const bundle = imported?.bundle || await assessmentBundle(a, seed);
    const created = await getReport(db, a, bundle.report.id);
    assert.ok(created.sections.filter(section => String(section.sourceRef).startsWith('plan:')).every(section => section.sourceVersion === `plan:${bundle.plan.id}:${bundle.plan.version}`));
    await approve(a, bundle.report.id);
    if (legacy) await makeLegacyPlanReferences(bundle.report.id);
    const initialSnapshot = await db.prepare('SELECT snapshot_json FROM wisaa_report_versions WHERE report_id=? AND version=1').bind(bundle.report.id).first();
    const saved = await updateRemedialPlan(db, a, bundle.plan.id, operation(bundle.plan.version, entry('شاهد خطة لم تراجعه النسخة المعتمدة')), T + 20);
    assert.equal(saved.linkedReport.status, 'source_changed');
    if (kind === 'assessment') await db.prepare('UPDATE wisaa_assessment_submissions SET earned=20 WHERE assessment_id=?').bind(seed).run();
    else {
      const changed = structuredClone(imported.summary); (kind === 'noor' ? changed.students : changed.matched)[0].score = 20;
      await persistImport(db, a, kind, hash(seed), {maxScore: 20}, changed, T + 21);
    }
    const refreshed = kind === 'assessment'
      ? await refreshAssessmentReportMetrics(db, a, bundle.report.id, seed, T + 22, {expectedVersion: 1})
      : await refreshImportReportMetrics(db, a, bundle.report.id, imported.sourceType, imported.saved.importId, {expectedVersion: 1, operationId: 'source_first_refresh'}, T + 22);
    assert.equal(refreshed.impactFlagged, true);
    let current = await getReport(db, a, bundle.report.id);
    assert.equal(current.sourceStatus, 'stale'); assert.equal(current.impactFlagged, true); assert.equal(current.sections.find(section => section.id === 'plan_followup_metrics'), undefined);
    if (legacy) assert.equal(current.sourceLinks.find(link => link.entityType === 'plan').reason, 'unversioned_plan_reference');
    await rejected(transitionReport(db, a, current.id, {action: 'submit'}, T + 23), 'report_source_stale');
    // A second plan save after a source refresh must not silently acknowledge a
    // previously pending plan review merely because the report is now a draft.
    const another = await updateRemedialPlan(db, a, bundle.plan.id, operation(saved.version, {operationId: 'another_pending_note', ...entry('شاهد آخر قبل المراجعة الصريحة')}), T + 24);
    assert.equal(another.linkedReport.status, 'source_changed'); assert.equal((await getReport(db, a, current.id)).version, current.version);
    await refreshPlanReportMetrics(db, a, current.id, bundle.plan.id, {expectedVersion: current.version, expectedPlanVersion: another.version, operationId: 'explicit_plan_after_source'}, T + 25);
    current = await getReport(db, a, current.id); assert.equal(current.sourceStatus, 'current'); assert.equal(current.impactFlagged, false);
    assert.equal(current.sections.find(section => section.id === 'plan_followup_metrics').sourceVersion, `plan:${bundle.plan.id}:${another.version}`);
    await approve(a, current.id, T + 26);
    assert.equal((await db.prepare('SELECT snapshot_json FROM wisaa_report_versions WHERE report_id=? AND version=1').bind(current.id).first()).snapshot_json, initialSnapshot.snapshot_json);
    return {legacy, sourceFirstRetainsPlanFlag: true, requiresExplicitPlanRefresh: true, originalApprovedSnapshotUnchanged: true};
  });
  await check('new bundle in an assigned term records the actual initial plan revision, including assignment trigger', async () => {
    const a = actor('term_initial_version'), id = await assessmentFixture(a, 'term_initial_assessment');
    await createAcademicTerm(db, director(a), {yearId: '1448', termId: 'first', termLabel: 'الفصل الأول'}, T);
    const entity = (await listTermAssignableEntities(db, director(a))).items.find(item => item.entityId === id);
    await assignEntitiesToAcademicTerm(db, director(a), {termId: 'first', expectedTermVersion: 1, operationId: 'assign_initial_term', items: [{entityType: entity.entityType, entityId: entity.entityId, expectedVersion: entity.version, expectedAssignmentVersion: entity.assignmentVersion}]}, T + 1);
    const input = await getInterventionSourceSnapshot(db, a, {sourceType: 'assessment', sourceRef: 'assessment:' + id}, T + 2);
    const bundle = await generateConnectedInterventionBundle(db, a, {...input, operationId: 'term_initial_bundle'}, T + 3);
    assert.equal(bundle.plan.version, 2); assert.equal(bundle.report.sourceStatus, 'current');
    assert.equal(bundle.report.sourceLinks.find(link => link.entityType === 'plan').sourceVersion, `plan:${bundle.plan.id}:2`);
    await approve(a, bundle.report.id, T + 4);
  });
  await check('legacy plan reference remains explicitly unverified even without a known subsequent change', async () => {
    const a = actor('legacy_unknown'), {bundle} = await importedBundle(a, 'legacy_unknown');
    await makeLegacyPlanReferences(bundle.report.id);
    const current = await getReport(db, a, bundle.report.id); assert.equal(current.sourceStatus, 'stale');
    assert.equal(current.sourceLinks.find(link => link.entityType === 'plan').requiresPlanRefresh, true);
    await rejected(transitionReport(db, a, current.id, {action: 'submit'}, T + 1), 'report_source_stale');
    await refreshPlanReportMetrics(db, a, current.id, bundle.plan.id, {expectedVersion: 1, operationId: 'verify_legacy_plan'}, T + 2);
    assert.equal((await getReport(db, a, current.id)).sourceStatus, 'current');
  });
  await check('RPT-01 same-time concurrent approvals yield one success and 409, exactly one snapshot and audit', async () => {
    const a = actor('approval_same_time'), {bundle} = await importedBundle(a, 'approval_same_time');
    await transitionReport(db, a, bundle.report.id, {action: 'submit'}, T + 1);
    let reads = 0, release; const gate = new Promise(resolve => {release = resolve;});
    const barrier = decorated(db, {first: async (sql, row) => {
      if (sql === 'SELECT * FROM wisaa_reports WHERE id=? AND scope_id=?' && row?.id === bundle.report.id && ++reads <= 2) {if (reads === 2) release(); await gate;}
      return row;
    }});
    const result = await Promise.allSettled([transitionReport(barrier, director(a), bundle.report.id, {action: 'approve', expectedVersion: 1}, T + 2), transitionReport(barrier, {...director(a), teacherId: 'other_director'}, bundle.report.id, {action: 'approve', expectedVersion: 1}, T + 2)]);
    assert.equal(result.filter(r => r.status === 'fulfilled').length, 1); assert.equal(result.find(r => r.status === 'rejected').reason.code, 'concurrent_transition');
    assert.equal(await count(a, 'wisaa_report_versions'), 1);
    const events = await db.prepare("SELECT COUNT(*) AS n FROM wisaa_report_events WHERE report_id=? AND action='approve'").bind(bundle.report.id).first(); assert.equal(events.n, 1);
    return {sameTimestamp: T + 2, successes: 1, conflictStatus: 409, approvedSnapshots: 1, approvalEvents: 1};
  });
  await check('assessment refresh cannot overwrite an approval transition that kept the same report version', async () => {
    const a = actor('assessment_approval_race'), id = 'assessment_approval_race_asm', bundle = await assessmentBundle(a, id); let raced = false;
    const race = decorated(db, {batch: async (_statements, run) => {if (!raced) {raced = true; await approve(a, bundle.report.id, T + 1);} return run();}});
    await rejected(refreshAssessmentReportMetrics(race, a, bundle.report.id, id, T + 3, {expectedVersion: 1}), 'stale_version');
    const current = await getReport(db, a, bundle.report.id); assert.equal(current.approvalStatus, 'approved_internal'); assert.equal(current.version, 1); assert.equal(await count(a, 'wisaa_report_versions'), 1);
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM wisaa_report_events WHERE report_id=? AND action='source_refreshed'").bind(current.id).first()).n, 0);
  });
  await check('assessment refresh cannot clear a concurrently added impact flag', async () => {
    const a = actor('assessment_impact_race'), id = 'assessment_impact_race_asm', bundle = await assessmentBundle(a, id); let raced = false;
    const race = decorated(db, {batch: async (_statements, run) => {if (!raced) {raced = true; await db.prepare('UPDATE wisaa_reports SET impact_flagged=1 WHERE id=?').bind(bundle.report.id).run();} return run();}});
    await rejected(refreshAssessmentReportMetrics(race, a, bundle.report.id, id, T + 2, {expectedVersion: 1}), 'stale_version');
    const current = await getReport(db, a, bundle.report.id); assert.equal(current.impactFlagged, true); assert.equal(current.version, 1);
  });
  await check('assessment refresh and its audit event roll back together on a database failure', async () => {
    const a = actor('assessment_refresh_atomic'), id = 'assessment_refresh_atomic_asm', bundle = await assessmentBundle(a, id), before = await db.prepare('SELECT payload_json FROM wisaa_reports WHERE id=?').bind(bundle.report.id).first();
    const broken = decorated(db, {batch: (_statements, run) => run([db.prepare('INSERT INTO deliberately_missing_table VALUES(1)')])});
    await assert.rejects(refreshAssessmentReportMetrics(broken, a, bundle.report.id, id, T + 1, {expectedVersion: 1}));
    assert.equal((await db.prepare('SELECT payload_json FROM wisaa_reports WHERE id=?').bind(bundle.report.id).first()).payload_json, before.payload_json);
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM wisaa_report_events WHERE report_id=? AND action='source_refreshed'").bind(bundle.report.id).first()).n, 0);
  });
} finally {await mf.dispose();}
const sourceAfter = await fingerprints(), result = {schema: 'wisaa.workflow-repair.v14', startedAtUtc, endedAtUtc: new Date().toISOString(), sourceBefore, sourceAfter, sourceUnchanged: JSON.stringify(sourceBefore) === JSON.stringify(sourceAfter), checks, passed: checks.filter(c => c.passed).length, failed: checks.filter(c => !c.passed).length, evidenceClass: 'real service functions + temporary D1 + synthetic XLSX; simulated concurrency/transport failures; no browser, build, provider or hosted action'};
await fs.writeFile(path.join(out, 'functional-results.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({passed: result.passed, failed: result.failed, sourceUnchanged: result.sourceUnchanged, evidence: path.join(out, 'functional-results.json')}));
if (result.failed || !result.sourceUnchanged) process.exitCode = 1;
