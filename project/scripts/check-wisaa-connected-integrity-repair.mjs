// Functional regression on real temporary Miniflare D1. No whole-app build,
// server, browser, external provider, production data or hosted deployment.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {generateConnectedInterventionBundle as connect, getInterventionSourceSnapshot as source, listAssessmentSubmissions} from '../cloudflare/published81/wisaa/wisaa-assessments.mjs';
import {createReport, transitionReport} from '../cloudflare/published81/wisaa/wisaa-reports.mjs';
import {listAcademicTerms, createAcademicTerm, listTermAssignableEntities, assignEntitiesToAcademicTerm, previewTermRollover, performTermRollover, previewTermRolloverRestore, performTermRolloverRestore, getSchoolLifecycleStatus} from '../cloudflare/published81/wisaa/wisaa-school-lifecycle.mjs';
import {prepareTermArchiveStorage} from '../cloudflare/published81/wisaa/wisaa-academic-terms.mjs';

const root = path.resolve(import.meta.dirname, '..'), out = path.resolve(root, '../evidence/audit-repair/backend');
await fs.mkdir(out, {recursive: true});
const checks = [], T = 1800000000000;
const mf = new Miniflare({modules: true, script: 'export default {fetch(){return new Response("isolated-functional-test")}}', compatibilityDate: '2026-05-22', cf: false, telemetry: {enabled: false}, d1Databases: {DB: 'connected-integrity-repair'}, d1Persist: false, outboundService: async () => new Response('No network', {status: 503})});
const db = await mf.getD1Database('DB');
const kernelSchema = JSON.parse(await fs.readFile(path.join(root, 'cloudflare/published81/schema-metadata.json'), 'utf8')).result[0].results;
for (const name of ['classroom_teachers', 'nafs_schools', 'nafs_school_members']) {
  const definition = kernelSchema.find(row => row.type === 'table' && row.name === name && row.sql);
  assert.ok(definition, 'Canonical school membership schema: ' + name);
  await db.prepare(definition.sql).run();
}
const migration = await fs.readFile(path.join(root, 'cloudflare/migrations/0022_wisaa_academic_terms.sql'), 'utf8');
for (const file of ['wisaa-schema.sql', 'wisaa-schema-v2.sql', 'wisaa-schema-v3.sql']) {
  for (const sql of (await fs.readFile(path.join(root, 'cloudflare/published81/wisaa', file), 'utf8')).split('--> statement-breakpoint').map(s => s.trim()).filter(Boolean)) await db.prepare(sql).run();
}
for (const sql of migration.split('--> statement-breakpoint').map(s => s.trim()).filter(Boolean)) await db.prepare(sql).run();

async function check(name, fn) {
  try { const facts = await fn(); checks.push({name, passed: true, facts}); console.log('PASS ' + name); }
  catch (error) { checks.push({name, passed: false, error: String(error.stack || error)}); console.log('FAIL ' + name + '\n' + error.stack); }
}
const teacher = name => ({teacherId: 'owner_' + name, scopeId: 'school:' + name, schoolId: name, role: 'teacher', name: 'معلم تجريبي'});
const director = actor => ({...actor, teacherId: 'head_' + actor.schoolId, role: 'director'});
async function count(actor, table) { return Number((await db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE scope_id=?`).bind(actor.scopeId).first()).n); }
async function assessment(actor, id, n = 1, {score = 4, ownerId = actor.teacherId, status = 'draft'} = {}) {
  const forms = {forms: [{formCode: 'A', formId: 'A', items: [{questionId: 'q1', type: 'mcq', points: 10, stem: 'سؤال اصطناعي', options: ['أ', 'ب'], answerKey: 'A'}], totalPoints: 10}], totalPoints: 10};
  await db.prepare('INSERT INTO wisaa_saved_assessments(id,scope_id,owner_id,title,track_id,share_code,policy_json,forms_json,version,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,1,?,?,?)')
    .bind(id, actor.scopeId, ownerId, 'اختبار اصطناعي ' + id, 'general-ed', 'share_' + id, '{}', JSON.stringify(forms), status, T, T).run();
  if (n) await db.batch(Array.from({length: n}, (_, i) => db.prepare('INSERT INTO wisaa_assessment_submissions(id,assessment_id,scope_id,student_name,student_ref,form_code,answers_json,earned,max_points,pending_manual,submitted_at) VALUES(?,?,?,?,?,?,?, ?,10,0,?)')
    .bind(id + '_s' + i, id, actor.scopeId, 'ت' + i, 's' + i, 'A', JSON.stringify({items: [], summary: {totalMaxPoints: 10, autoGradedPoints: score}, attendanceStatus: 'graded'}), score, T + i)));
  return id;
}
async function payload(actor, id, operationId = 'operation_1') { return {...await source(db, actor, {sourceType: 'assessment', sourceRef: 'assessment:' + id}, T), operationId}; }
function decorated(base, onBatch) {
  return {
    prepare(sql) {
      let stmt = base.prepare(sql);
      const wrapped = {sql, bind(...args) {stmt = stmt.bind(...args); return wrapped;}, run: () => stmt.run(), first: (...args) => stmt.first(...args), all: () => stmt.all(), raw: () => stmt.raw(), statement: () => stmt};
      return wrapped;
    },
    batch: statements => onBatch(statements, () => base.batch(statements.map(s => s.statement()))),
  };
}
async function archivedFixture(name, {mixed = false} = {}) {
  const a = teacher(name), head = director(a), assessmentId = await assessment(a, name + '_draft');
  await createAcademicTerm(db, head, {yearId: '1448', termId: 'first', termLabel: 'الفصل الأول'}, T);
  if (mixed) {
    await assessment(a, name + '_assigned', 1, {status: 'assigned'});
    await assessment(a, name + '_already_closed');
    for (const status of ['draft', 'reviewed', 'archived']) await db.prepare("INSERT INTO wisaa_entities(id,scope_id,owner_id,entity_type,title,status,generation,payload_json,created_at,updated_at) VALUES(?,?,?,'plan',?,?,'manual','{}',?,?)")
      .bind(name + '_plan_' + status, a.scopeId, a.teacherId, 'خطة اصطناعية ' + status, status === 'archived' ? 'draft' : status, T, T).run();
    for (const state of ['lobby', 'live', 'ended']) {
      const liveId = name + '_live_' + state;
      await db.prepare('INSERT INTO wisaa_live_sessions VALUES(?,?,?,?,?,?,?, ?,0,?,1,?,?)').bind(liveId, a.scopeId, a.teacherId, 'جلسة اصطناعية', liveId + '_join', liveId + '_display', T + 10000, '[]', state === 'ended' ? 'lobby' : state, T, T).run();
    }
  }
  const items = (await listTermAssignableEntities(db, head)).items;
  await assignEntitiesToAcademicTerm(db, head, {termId: 'first', expectedTermVersion: 1, operationId: 'fixture_assignment', items: items.map(item => ({entityType: item.entityType, entityId: item.entityId, expectedVersion: item.version, expectedAssignmentVersion: item.assignmentVersion}))}, T);
  if (mixed) {
    // These records belong to the same term, but an earlier action closed them.
    // Neither the later archive nor its restore may claim them as its changes.
    await db.batch([
      db.prepare("UPDATE wisaa_saved_assessments SET status='closed' WHERE id=?").bind(name + '_already_closed'),
      db.prepare("UPDATE wisaa_entities SET status='archived' WHERE id=?").bind(name + '_plan_archived'),
      db.prepare("UPDATE wisaa_live_sessions SET state='ended' WHERE id=?").bind(name + '_live_ended'),
    ]);
    await assessment(a, name + '_legacy');
    const otherId = await assessment(a, name + '_other_term');
    await createAcademicTerm(db, head, {yearId: '1448', termId: 'second', termLabel: 'الفصل الثاني'}, T);
    const other = (await listTermAssignableEntities(db, head)).items.find(item => item.entityId === otherId);
    await assignEntitiesToAcademicTerm(db, head, {termId: 'second', expectedTermVersion: 1, operationId: 'fixture_other_assignment', items: [{entityType: 'assessment', entityId: otherId, expectedVersion: other.version, expectedAssignmentVersion: other.assignmentVersion}]}, T);
  }
  const preview = await previewTermRollover(db, head, {termId: 'first'}, T);
  const request = {previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirmed: true, operationId: 'fixture_archive'};
  const archive = await performTermRollover(db, head, request, T + 1);
  return {a, head, assessmentId, preview, archive, request};
}
const restoreRequest = (preview, operationId = 'restore_operation') => ({previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirmed: true, reason: 'استرجاع اصطناعي للتحقق من سلامة السجلات', operationId});
async function itemRow(actor, item) {
  const [table, column] = {assessment: ['wisaa_saved_assessments', 'status'], plan: ['wisaa_entities', 'status'], live: ['wisaa_live_sessions', 'state']}[item.entityType];
  return db.prepare(`SELECT q.${column} AS status,q.updated_at AS updatedAt,r.revision AS version FROM ${table} q JOIN wisaa_entity_revisions r ON r.scope_id=q.scope_id AND r.entity_type=? AND r.entity_id=q.id WHERE q.scope_id=? AND q.id=?`)
    .bind(item.entityType, actor.scopeId, item.entityId).first();
}

try {
  await check('migration is additive and repeatable', async () => {
    for (const sql of migration.split('--> statement-breakpoint').map(s => s.trim()).filter(Boolean)) await db.prepare(sql).run();
    return {statements: migration.split('--> statement-breakpoint').length};
  });
  await check('EV-02 rejects absent source with zero report/plan/operation writes', async () => {
    const a = teacher('missing');
    await assert.rejects(connect(db, a, {sourceType: 'assessment', sourceRef: 'assessment:nonexistent', expectedSourceVersion: 'assessment:nonexistent:1:0', operationId: 'missing_1', supportStudents: [{name: 'مزور', score: 10, maxScore: 10}]}, T), e => e.code === 'assessment_not_found');
    for (const table of ['wisaa_reports', 'wisaa_entities', 'wisaa_operations']) assert.equal(await count(a, table), 0);
  });
  await check('EV-02 owner retains exact score as director; other directors only see suppressed aggregate, no roster source', async () => {
    const a = teacher('ownership'), id = await assessment(a, 'ownership_asm');
    await assert.rejects(source(db, {...a, teacherId: 'other'}, {sourceType: 'assessment', sourceRef: 'assessment:' + id}, T), e => e.code === 'assessment_not_found');
    await assert.rejects(source(db, teacher('different_school'), {sourceType: 'assessment', sourceRef: 'assessment:' + id}, T), e => e.code === 'assessment_not_found');
    const ref={sourceType:'assessment',sourceRef:'assessment:'+id};
    assert.equal((await source(db, {...a,role:'director'},ref,T)).supportStudents[0].score, 4);
    await assert.rejects(source(db,director(a),ref,T), e=>e.code==='assessment_not_found');
    const summary=await listAssessmentSubmissions(db,director(a),id);
    assert.equal(summary.aggregateOnly,true);
    assert.equal(summary.suppressed,true);
    assert.deepEqual(summary.submissions,[]);
    assert.equal(summary.cohortSummary,null);
  });
  await check('EV-02 ignores forged grades, groups and summary; persists server values and source version', async () => {
    const a = teacher('forgery'), id = await assessment(a, 'forgery_asm'), p = await payload(a, id);
    const result = await connect(db, a, {...p, supportStudents: [], excellenceStudents: [{name: 'مزور', score: 10, maxScore: 10}], cohortSummary: {graded: 99, mean: 999}}, T);
    assert.equal(result.plan.payload.baseline.metrics.graded, 1);
    assert.equal(result.plan.payload.baseline.studentSnapshots[0].score, 4);
    assert.equal(result.plan.payload.baseline.sourceVersion, p.expectedSourceVersion);
    assert.equal(result.report.sections[0].sourceVersion, p.expectedSourceVersion);
    assert.equal(result.report.computedTables[0].rows.length, 1);
  });
  await check('EV-02 stale score snapshot is rejected and refreshing permits correct recomputation', async () => {
    const a = teacher('stale'), id = await assessment(a, 'stale_asm'), p = await payload(a, id);
    await db.prepare('UPDATE wisaa_assessment_submissions SET earned=9 WHERE assessment_id=?').bind(id).run();
    await assert.rejects(connect(db, a, p, T), e => e.code === 'source_changed');
    assert.equal(await count(a, 'wisaa_reports'), 0);
    const updated = await connect(db, a, await payload(a, id, 'fresh_1'), T);
    assert.equal(updated.plan.payload.baseline.studentSnapshots[0].score, 9);
  });
  await check('EV-02 transaction guard rejects source mutation between read and commit', async () => {
    const a = teacher('race_source'), id = await assessment(a, 'race_source_asm'), p = await payload(a, id);
    let changed = false;
    const race = decorated(db, async (statements, run) => {
      if (!changed && statements.some(s => s.sql.includes('INSERT INTO wisaa_operations'))) {changed = true; await db.prepare('UPDATE wisaa_assessment_submissions SET earned=7 WHERE assessment_id=?').bind(id).run();}
      return run();
    });
    await assert.rejects(connect(race, a, p, T), e => e.code === 'source_changed');
    assert.equal(await count(a, 'wisaa_reports'), 0);
    assert.equal(await count(a, 'wisaa_entities'), 0);
  });
  await check('EV-03 mid-batch constraint failure rolls back report/event/plan/operation; same ID can retry', async () => {
    const a = teacher('atomic'), id = await assessment(a, 'atomic_asm'), p = await payload(a, id);
    let failOnce = true;
    const failing = decorated(db, async (statements, run) => {
      if (failOnce && statements.some(s => s.sql.includes('INSERT INTO wisaa_entities'))) {
        failOnce = false;
        const raw = statements.map(s => s.statement()), i = statements.findIndex(s => s.sql.includes('INSERT INTO wisaa_entities'));
        raw.splice(i, 0, db.prepare("INSERT INTO wisaa_entity_revisions VALUES('school:atomic','plan','invalid',0)"));
        return db.batch(raw);
      }
      return run();
    });
    await assert.rejects(connect(failing, a, p, T), e => e.code === 'operation_retryable');
    for (const table of ['wisaa_reports', 'wisaa_report_events', 'wisaa_entities', 'wisaa_operations']) assert.equal(await count(a, table), 0);
    await connect(failing, a, p, T + 1);
    for (const table of ['wisaa_reports', 'wisaa_entities', 'wisaa_operations']) assert.equal(await count(a, table), 1);
  });
  await check('EV-05 concurrent duplicate requests commit exactly one linked bundle', async () => {
    const a = teacher('concurrency'), id = await assessment(a, 'concurrency_asm'), p = await payload(a, id);
    const [first, second] = await Promise.all([connect(db, a, p, T), connect(db, a, p, T + 1)]);
    assert.deepEqual(first.linkedIds, second.linkedIds);
    for (const table of ['wisaa_reports', 'wisaa_report_events', 'wisaa_entities', 'wisaa_operations']) assert.equal(await count(a, table), 1);
  });
  await check('EV-05 transport failure after commit recovers the stored identity', async () => {
    const a = teacher('lost_reply'), id = await assessment(a, 'lost_reply_asm'), p = await payload(a, id);
    let loseOnce = true;
    const lossy = decorated(db, async (statements, run) => {const r = await run(); if (loseOnce && statements.some(s => s.sql.includes('INSERT INTO wisaa_operations'))) {loseOnce = false; throw new Error('synthetic lost reply after COMMIT');} return r;});
    const first = await connect(lossy, a, p, T), retry = await connect(db, a, p, T + 1);
    assert.deepEqual(first.linkedIds, retry.linkedIds);
    assert.equal(await count(a, 'wisaa_entities'), 1);
  });
  await check('EV-05 retry preserves report approval and version; changed input conflicts', async () => {
    const a = teacher('approval'), id = await assessment(a, 'approval_asm'), p = await payload(a, id);
    const first = await connect(db, a, p, T);
    await transitionReport(db, a, first.report.id, {action: 'submit', expectedVersion: 1}, T + 1);
    const submitted = await db.prepare('SELECT version FROM wisaa_reports WHERE id=?').bind(first.report.id).first();
    await transitionReport(db, director(a), first.report.id, {action: 'approve', expectedVersion: submitted.version}, T + 2);
    const before = await db.prepare('SELECT approval_status,version,approved_version,payload_json FROM wisaa_reports WHERE id=?').bind(first.report.id).first();
    const again = await connect(db, a, p, T + 3);
    const after = await db.prepare('SELECT approval_status,version,approved_version,payload_json FROM wisaa_reports WHERE id=?').bind(first.report.id).first();
    assert.deepEqual(before, after); assert.equal(again.report.approvalStatus, 'approved_internal');
    await assert.rejects(connect(db, a, {...p, planTitle: 'تغيير مقصود'}, T + 4), e => e.code === 'operation_conflict');
  });
  await check('EV-06 report preserves every ID at 199, 200, 201 and 500 rows', async () => {
    const a = teacher('rows');
    for (const n of [199, 200, 201, 500]) {
      const rows = Array.from({length: n}, (_, i) => ['ت' + i, 's' + i, '4 من 10']);
      const report = await createReport(db, a, {title: 'صفوف ' + n, facts: 'سجل اصطناعي لاختبار جميع الصفوف', computedTables: [{caption: 'الطلاب', headers: ['الطالب', 'المعرف', 'الدرجة'], rows}]}, T, {allowComputed: true});
      assert.deepEqual(report.computedTables[0].rows.map(r => r[1]), rows.map(r => r[1]));
    }
  });
  await check('EV-06 connected 201-student bundle preserves every student in plan and report', async () => {
    const a = teacher('connected201'), id = await assessment(a, 'connected201_asm', 201), p = await payload(a, id);
    const result = await connect(db, a, p, T);
    assert.equal(result.plan.payload.baseline.studentSnapshots.length, 201);
    assert.equal(result.report.computedTables[0].rows.length, 201);
    assert.deepEqual(new Set(result.plan.payload.baseline.studentSnapshots.map(s => s.studentRef)), new Set(result.report.computedTables[0].rows.map(r => r[1])));
  });
  await check('EV-06 oversized payload is rejected explicitly without a partial report', async () => {
    const a = teacher('oversize'), id = await assessment(a, 'oversize_asm', 500), p = await payload(a, id);
    await assert.rejects(connect(db, a, p, T), e => e.code === 'plan_payload_too_large');
    assert.equal(await count(a, 'wisaa_reports'), 0); assert.equal(await count(a, 'wisaa_entities'), 0); assert.equal(await count(a, 'wisaa_operations'), 0);
  });
  await check('EV-02 saved import ownership and immutable revision drive recomputed numbers', async () => {
    const a = teacher('import'), imp = 'imp_audit_noor';
    await db.prepare('INSERT INTO wisaa_imports VALUES(?,?,?,?,?,?,?,?)').bind(imp, a.scopeId, a.teacherId, 'noor', 'synthetic-import-hash', JSON.stringify({maxScore: 10}), JSON.stringify({students: [{studentId: 's1', name: 'طالب', score: 3}]}), T).run();
    const snapshot = await source(db, a, {sourceType: 'noor_import', sourceRef: imp}, T);
    await assert.rejects(source(db, {...a, teacherId: 'other'}, {sourceType: 'noor_import', sourceRef: imp}, T), e => e.code === 'import_source_not_found');
    const bundle = await connect(db, a, {...snapshot, operationId: 'import_bundle_1', cohortSummary: {graded: 600}}, T);
    assert.equal(bundle.plan.payload.baseline.metrics.graded, 1); assert.equal(bundle.plan.payload.baseline.studentSnapshots[0].score, 3);
    await db.prepare('UPDATE wisaa_imports SET summary_json=? WHERE id=?').bind(JSON.stringify({students: [{studentId: 's1', name: 'طالب', score: 8}]}), imp).run();
    await assert.rejects(connect(db, a, {...snapshot, operationId: 'import_changed_2'}, T), e => e.code === 'source_changed');
  });
  await check('EV-07 rejects old label-only archive and unauthorized lifecycle calls', async () => {
    const a = teacher('old_archive');
    await assert.rejects(performTermRollover(db, director(a), {termLabel: 'الفصل الأول'}, T), e => e.code === 'term_confirmation_required');
    await assert.rejects(listAcademicTerms(db, a), e => e.code === 'director_required');
    await assert.rejects(createAcademicTerm(db, a, {yearId: '1448', termId: 't1', termLabel: 'الفصل الأول'}, T), e => e.code === 'director_required');
  });
  await check('EV-07 archives only reviewed term IDs; other term and unclassified records stay open', async () => {
    const a = teacher('terms'), head = director(a);
    for (const id of ['terms_one', 'terms_two', 'terms_legacy']) await assessment(a, id);
    for (const [termId, termLabel] of [['term1', 'الفصل الأول'], ['term2', 'الفصل الثاني']]) await createAcademicTerm(db, head, {yearId: '1448', termId, termLabel}, T);
    const unclassified = await listTermAssignableEntities(db, head);
    assert.equal(unclassified.items.length, 3);
    for (const [entityId, termId] of [['terms_one', 'term1'], ['terms_two', 'term2']]) {
      const item = unclassified.items.find(x => x.entityId === entityId), term = (await listAcademicTerms(db, head)).terms.find(x => x.termId === termId);
      await assignEntitiesToAcademicTerm(db, head, {termId, expectedTermVersion: term.version, operationId: 'assign_' + termId, items: [{entityType: item.entityType, entityId, expectedVersion: item.version, expectedAssignmentVersion: item.assignmentVersion}]}, T);
    }
    const preview = await previewTermRollover(db, head, {termId: 'term1'}, T);
    assert.equal(preview.items.length, 1); assert.equal(preview.unclassifiedCount, 1);
    const request = {previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirmed: true, operationId: 'rollover_term1'};
    const result = await performTermRollover(db, head, request, T + 1);
    assert.equal(result.archivedAssessments, 1);
    const {results} = await db.prepare('SELECT id,status FROM wisaa_saved_assessments WHERE scope_id=? ORDER BY id').bind(a.scopeId).all();
    assert.deepEqual(results.map(r => [r.id, r.status]), [['terms_legacy', 'draft'], ['terms_one', 'closed'], ['terms_two', 'draft']]);
    assert.equal(await count(a, 'wisaa_assessment_submissions'), 3);
    assert.equal((await performTermRollover(db, head, request, T + 2)).eventId, result.eventId);
    assert.equal(await count(a, 'wisaa_school_events'), 1);
  });
  await check('EV-07 stale classification and preview reject before modifying records', async () => {
    const a = teacher('term_stale'), head = director(a), id = await assessment(a, 'term_stale_asm');
    const term = (await createAcademicTerm(db, head, {yearId: '1448', termId: 'first', termLabel: 'الفصل الأول'}, T)).term;
    const item = (await listTermAssignableEntities(db, head)).items[0];
    await db.prepare('UPDATE wisaa_saved_assessments SET title=? WHERE id=?').bind('تغير العنوان', id).run();
    await assert.rejects(assignEntitiesToAcademicTerm(db, head, {termId: term.termId, expectedTermVersion: term.version, operationId: 'stale_assign', items: [{entityType: 'assessment', entityId: id, expectedVersion: item.version, expectedAssignmentVersion: 0}]}, T), e => e.code === 'term_assignment_changed');
    const fresh = (await listTermAssignableEntities(db, head)).items[0];
    await assignEntitiesToAcademicTerm(db, head, {termId: term.termId, expectedTermVersion: term.version, operationId: 'fresh_assign', items: [{entityType: 'assessment', entityId: id, expectedVersion: fresh.version, expectedAssignmentVersion: 0}]}, T);
    const preview = await previewTermRollover(db, head, {termId: term.termId}, T);
    await db.prepare('UPDATE wisaa_assessment_submissions SET earned=8 WHERE assessment_id=?').bind(id).run();
    await assert.rejects(performTermRollover(db, head, {previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirmed: true, operationId: 'stale_rollover'}, T + 1), e => e.code === 'term_changed');
    assert.equal((await db.prepare('SELECT status FROM wisaa_saved_assessments WHERE id=?').bind(id).first()).status, 'draft');
    assert.equal(await count(a, 'wisaa_school_events'), 0);
  });
  await check('EV-07 linked plan inherits explicit term; preview closes plan/live without touching report approvals', async () => {
    const a = teacher('term_kinds'), head = director(a), id = await assessment(a, 'term_kinds_asm');
    const term = (await createAcademicTerm(db, head, {yearId: '1448', termId: 'first', termLabel: 'الفصل الأول'}, T)).term;
    assert.equal((await createAcademicTerm(db, head, {yearId: '1448', termId: 'first', termLabel: 'الفصل الأول'}, T + 1)).term.createdAt, term.createdAt);
    await assert.rejects(createAcademicTerm(db, head, {yearId: '1449', termId: 'first', termLabel: 'الفصل الأول'}, T), e => e.code === 'academic_term_identity_conflict');
    const first = (await listTermAssignableEntities(db, head)).items[0];
    await assignEntitiesToAcademicTerm(db, head, {termId: 'first', expectedTermVersion: term.version, operationId: 'assign_assessment', items: [{entityType: 'assessment', entityId: id, expectedVersion: first.version, expectedAssignmentVersion: 0}]}, T);
    const bundle = await connect(db, a, await payload(a, id, 'term_bundle'), T);
    assert.equal(bundle.plan.payload.academicTerm.termId, 'first');
    const link = await db.prepare("SELECT term_id FROM wisaa_term_assignments WHERE entity_type='plan' AND entity_id=?").bind(bundle.plan.id).first();
    assert.equal(link.term_id, 'first');
    for (const liveId of ['live_assigned', 'live_unclassified']) await db.prepare('INSERT INTO wisaa_live_sessions VALUES(?,?,?,?,?,?,?, ?,0,\'lobby\',1,?,?)').bind(liveId, a.scopeId, a.teacherId, 'جلسة اصطناعية', liveId + '_join', liveId + '_display', T + 10000, '[]', T, T).run();
    const live = (await listTermAssignableEntities(db, head)).items.find(x => x.entityId === 'live_assigned');
    const currentTerm = (await listAcademicTerms(db, head)).terms[0];
    await assignEntitiesToAcademicTerm(db, head, {termId: 'first', expectedTermVersion: currentTerm.version, operationId: 'assign_live', items: [{entityType: 'live', entityId: live.entityId, expectedVersion: live.version, expectedAssignmentVersion: 0}]}, T);
    const reportBefore = await db.prepare('SELECT * FROM wisaa_reports WHERE id=?').bind(bundle.report.id).first();
    const preview = await previewTermRollover(db, head, {termId: 'first'}, T);
    assert.deepEqual(preview.counts, {assessments: 1, plans: 1, liveSessions: 1});
    const request = {previewId: preview.previewId, confirmationToken: preview.confirmationToken, confirmed: true, operationId: 'rollover_kinds'};
    await Promise.all([performTermRollover(db, head, request, T + 1), performTermRollover(db, head, request, T + 1)]);
    assert.equal((await db.prepare('SELECT status FROM wisaa_entities WHERE id=?').bind(bundle.plan.id).first()).status, 'archived');
    assert.equal((await db.prepare('SELECT state FROM wisaa_live_sessions WHERE id=?').bind('live_assigned').first()).state, 'ended');
    assert.equal((await db.prepare('SELECT state FROM wisaa_live_sessions WHERE id=?').bind('live_unclassified').first()).state, 'lobby');
    assert.deepEqual(await db.prepare('SELECT * FROM wisaa_reports WHERE id=?').bind(bundle.report.id).first(), reportBefore);
    assert.equal(await count(a, 'wisaa_school_events'), 1);
  });
  await check('EV-07 concurrent conflicting assignments have one winner and one stale rejection', async () => {
    const a = teacher('assign_race'), head = director(a), id = await assessment(a, 'assign_race_asm');
    for (const termId of ['first', 'second']) await createAcademicTerm(db, head, {yearId: '1448', termId, termLabel: termId === 'first' ? 'الفصل الأول' : 'الفصل الثاني'}, T);
    const item = (await listTermAssignableEntities(db, head)).items[0];
    const request = termId => ({termId, expectedTermVersion: 1, operationId: 'assign_' + termId, items: [{entityType: 'assessment', entityId: id, expectedVersion: item.version, expectedAssignmentVersion: 0}]});
    const settled = await Promise.allSettled([assignEntitiesToAcademicTerm(db, head, request('first'), T), assignEntitiesToAcademicTerm(db, head, request('second'), T)]);
    assert.equal(settled.filter(x => x.status === 'fulfilled').length, 1);
    assert.equal(settled.find(x => x.status === 'rejected').reason.code, 'term_assignment_changed');
    assert.equal(await count(a, 'wisaa_term_assignments'), 1);
  });
  await check('EV-03 archive retains verified before/after states; restore opens only its exact mixed-status items', async () => {
    const fixture = await archivedFixture('restore_mixed', {mixed: true}), {a, head, preview, archive} = fixture;
    assert.equal(archive.archivedItems.length, 6);
    assert.equal((await listAcademicTerms(db, head)).terms.find(t => t.termId === 'first').archiveId, archive.archiveId);
    for (const item of archive.archivedItems) {
      const before = preview.items.find(p => p.entityType === item.entityType && p.entityId === item.entityId);
      assert.deepEqual(item.before, {status: before.status, version: before.version, updatedAt: before.updatedAt});
      assert.deepEqual(await itemRow(a, item), item.after);
    }
    const report = await createReport(db, a, {title: 'تقرير محمي من الاسترجاع', facts: 'حقائق اصطناعية محفوظة لا تتغير بسبب أرشفة الفصل'}, T);
    await transitionReport(db, a, report.id, {action: 'submit', expectedVersion: 1}, T + 1);
    const submitted = await db.prepare('SELECT version FROM wisaa_reports WHERE id=?').bind(report.id).first();
    await transitionReport(db, head, report.id, {action: 'approve', expectedVersion: submitted.version}, T + 2);
    const savedReport = await db.prepare('SELECT * FROM wisaa_reports WHERE id=?').bind(report.id).first();
    const grades = (await db.prepare('SELECT * FROM wisaa_assessment_submissions WHERE scope_id=? ORDER BY id').bind(a.scopeId).all()).results;
    const restorePreview = await previewTermRolloverRestore(db, head, {archiveId: archive.archiveId}, T + 3);
    assert.deepEqual(restorePreview.counts, {assessments: 2, plans: 2, liveSessions: 2});
    const restored = await performTermRolloverRestore(db, head, restoreRequest(restorePreview), T + 4);
    assert.equal(restored.term.status, 'open');
    for (const item of restored.restoredItems) assert.deepEqual(await itemRow(a, item), item.restored);
    assert.equal((await db.prepare('SELECT status FROM wisaa_saved_assessments WHERE id=?').bind('restore_mixed_already_closed').first()).status, 'closed');
    assert.equal((await db.prepare('SELECT status FROM wisaa_entities WHERE id=?').bind('restore_mixed_plan_archived').first()).status, 'archived');
    assert.equal((await db.prepare('SELECT state FROM wisaa_live_sessions WHERE id=?').bind('restore_mixed_live_ended').first()).state, 'ended');
    for (const suffix of ['legacy', 'other_term']) assert.equal((await db.prepare('SELECT status FROM wisaa_saved_assessments WHERE id=?').bind('restore_mixed_' + suffix).first()).status, 'draft');
    assert.deepEqual(await db.prepare('SELECT * FROM wisaa_reports WHERE id=?').bind(report.id).first(), savedReport);
    assert.deepEqual((await db.prepare('SELECT * FROM wisaa_assessment_submissions WHERE scope_id=? ORDER BY id').bind(a.scopeId).all()).results, grades);
    assert.equal((await listAcademicTerms(db, head)).terms.find(t => t.termId === 'first').status, 'open');
    assert.equal((await getSchoolLifecycleStatus(db, head)).events.find(event => event.id === restored.eventId).eventType, 'term_rollover_restore');
    return {reviewedItems: 6, restoredItems: 6, reportApproval: savedReport.approval_status, unaffectedPriorClosedItems: 3};
  });
  await check('EV-03 concurrent restore retries commit once and retain safe replay after expiry', async () => {
    const {a, head, archive, request: archiveRequest} = await archivedFixture('restore_retry');
    const preview = await previewTermRolloverRestore(db, head, {archiveId: archive.archiveId}, T + 2), request = restoreRequest(preview);
    const [first, second] = await Promise.all([performTermRolloverRestore(db, head, request, T + 3), performTermRolloverRestore(db, head, request, T + 3)]);
    assert.equal(first.eventId, second.eventId);
    assert.equal(await count(a, 'wisaa_school_events'), 2);
    assert.equal((await performTermRolloverRestore(db, head, request, T + 3600000)).eventId, first.eventId);
    assert.equal((await performTermRollover(db, head, archiveRequest, T + 3600001)).restored.eventId, first.eventId);
    assert.equal((await db.prepare('SELECT status FROM wisaa_saved_assessments WHERE id=?').bind('restore_retry_draft').first()).status, 'draft');
    await assert.rejects(performTermRolloverRestore(db, head, {...request, reason: 'تغيير مبرر مقصود'}, T + 4), e => e.code === 'operation_conflict');
    await assert.rejects(previewTermRolloverRestore(db, head, {archiveId: archive.archiveId}, T + 4), e => e.code === 'term_already_restored');
    const nextPreview = await previewTermRollover(db, head, {termId: 'first'}, T + 3600002);
    const nextArchive = await performTermRollover(db, head, {previewId: nextPreview.previewId, confirmationToken: nextPreview.confirmationToken, confirmed: true, operationId: 'archive_next_cycle'}, T + 3600003);
    assert.equal((await listAcademicTerms(db, head)).terms[0].archiveId, nextArchive.archiveId);
    assert.equal((await performTermRolloverRestore(db, head, request, T + 3600004)).eventId, first.eventId);
    assert.equal((await db.prepare('SELECT status FROM wisaa_saved_assessments WHERE id=?').bind('restore_retry_draft').first()).status, 'closed');
  });
  await check('EV-03 competing distinct restore operations have one winner without duplicate audit or reopening', async () => {
    const {a, head, archive} = await archivedFixture('restore_race');
    const first = await previewTermRolloverRestore(db, head, {archiveId: archive.archiveId}, T + 2), second = await previewTermRolloverRestore(db, head, {archiveId: archive.archiveId}, T + 2);
    const settled = await Promise.allSettled([performTermRolloverRestore(db, head, restoreRequest(first, 'race_first'), T + 3), performTermRolloverRestore(db, head, restoreRequest(second, 'race_second'), T + 3)]);
    assert.equal(settled.filter(result => result.status === 'fulfilled').length, 1);
    assert.ok(['term_restore_changed', 'term_already_restored'].includes(settled.find(result => result.status === 'rejected').reason.code));
    assert.equal(await count(a, 'wisaa_school_events'), 2);
  });
  await check('EV-03 post-archive grade, state, content, assignment or term revision change rejects the whole restore', async () => {
    for (const change of ['grade', 'state', 'content', 'assignment', 'term']) {
      const {a, head, assessmentId, archive} = await archivedFixture('restore_stale_' + change, {mixed: true});
      const preview = await previewTermRolloverRestore(db, head, {archiveId: archive.archiveId}, T + 2);
      if (change === 'grade') await db.prepare('UPDATE wisaa_assessment_submissions SET earned=9 WHERE assessment_id=?').bind(assessmentId).run();
      if (change === 'state') await db.prepare("UPDATE wisaa_saved_assessments SET status='draft' WHERE id=?").bind(assessmentId).run();
      if (change === 'content') await db.prepare("UPDATE wisaa_saved_assessments SET title='تعديل اصطناعي بعد الأرشفة' WHERE id=?").bind(assessmentId).run();
      if (change === 'assignment') await db.prepare("UPDATE wisaa_term_assignments SET term_id='second',version=version+1 WHERE scope_id=? AND entity_type='assessment' AND entity_id=?").bind(a.scopeId, assessmentId).run();
      if (change === 'term') await db.prepare('UPDATE wisaa_academic_terms SET version=version+1 WHERE scope_id=? AND term_id=?').bind(a.scopeId, 'first').run();
      const beforeAttempt = await Promise.all(archive.archivedItems.map(item => itemRow(a, item)));
      await assert.rejects(performTermRolloverRestore(db, head, restoreRequest(preview), T + 3), e => e.code === 'term_restore_changed');
      assert.deepEqual(await Promise.all(archive.archivedItems.map(item => itemRow(a, item))), beforeAttempt);
      assert.equal(await count(a, 'wisaa_school_events'), 1);
      const listed = (await listAcademicTerms(db, head)).terms.find(term => term.termId === 'first');
      assert.equal(listed.archiveId, null); assert.equal(listed.restoreUnavailableReason, 'changed_since_archive');
      await assert.rejects(previewTermRolloverRestore(db, head, {archiveId: archive.archiveId}, T + 4), e => e.code === 'term_restore_changed');
    }
  });
  await check('EV-03 failed restore batch rolls back statuses and receipt; same operation retries and lost replies recover', async () => {
    const {a, head, archive} = await archivedFixture('restore_failure');
    const preview = await previewTermRolloverRestore(db, head, {archiveId: archive.archiveId}, T + 2), request = restoreRequest(preview);
    let failOnce = true;
    const failing = decorated(db, (statements, run) => {
      if (failOnce) {
        failOnce = false;
        const raw = statements.map(s => s.statement()), index = statements.findIndex(s => s.sql.startsWith('UPDATE wisaa_academic_terms'));
        raw.splice(index, 0, db.prepare("INSERT INTO wisaa_entity_revisions VALUES('school:restore_failure','plan','invalid',0)"));
        return db.batch(raw);
      }
      return run();
    });
    await assert.rejects(performTermRolloverRestore(failing, head, request, T + 3), e => e.code === 'operation_retryable');
    for (const item of archive.archivedItems) assert.deepEqual(await itemRow(a, item), item.after);
    assert.equal(await count(a, 'wisaa_school_events'), 1);
    assert.equal((await listAcademicTerms(db, head)).terms.find(term => term.termId === 'first').archiveId, archive.archiveId);
    let loseOnce = true;
    const lossy = decorated(db, async (statements, run) => {const result = await run(); if (loseOnce) {loseOnce = false; throw new Error('synthetic restore reply lost after commit');} return result;});
    const restored = await performTermRolloverRestore(lossy, head, request, T + 4);
    assert.equal((await performTermRolloverRestore(db, head, request, T + 5)).eventId, restored.eventId);
    assert.equal(await count(a, 'wisaa_school_events'), 2);
  });
  await check('EV-03 restore requires same-school director, owned unexpired confirmation and complete archive history', async () => {
    const {a, head, archive} = await archivedFixture('restore_auth');
    const preview = await previewTermRolloverRestore(db, head, {archiveId: archive.archiveId}, T + 2), request = restoreRequest(preview);
    await assert.rejects(previewTermRolloverRestore(db, a, {archiveId: archive.archiveId}, T + 2), e => e.code === 'director_required');
    await assert.rejects(performTermRolloverRestore(db, a, request, T + 2), e => e.code === 'director_required');
    await assert.rejects(previewTermRolloverRestore(db, director(teacher('other_restore_school')), {archiveId: archive.archiveId}, T + 2), e => e.code === 'term_archive_not_found');
    await assert.rejects(previewTermRolloverRestore(db, {...head, scopeId: 'school:forged'}, {archiveId: archive.archiveId}, T + 2), e => e.code === 'director_required');
    await assert.rejects(performTermRolloverRestore(db, {...head, teacherId: 'second_director'}, request, T + 2), e => e.code === 'term_restore_preview_required');
    await assert.rejects(performTermRolloverRestore(db, head, {...request, confirmationToken: 'wrong'}, T + 2), e => e.code === 'term_restore_preview_required');
    await assert.rejects(performTermRolloverRestore(db, head, {...request, confirmed: false}, T + 2), e => e.code === 'term_restore_confirmation_required');
    await assert.rejects(performTermRolloverRestore(db, head, request, preview.expiresAt + 1), e => e.code === 'term_restore_preview_expired');
    const legacy = teacher('legacy_archive'), legacyHead = director(legacy);
    await createAcademicTerm(db, legacyHead, {yearId: '1448', termId: 'legacy', termLabel: 'فصل قديم'}, T);
    await db.prepare("UPDATE wisaa_academic_terms SET status='archived' WHERE scope_id=?").bind(legacy.scopeId).run();
    await db.prepare("INSERT INTO wisaa_operations(scope_id,operation_id,owner_id,kind,input_hash,status,provider,result_json,created_at,updated_at) VALUES(?,?,?,'term_rollover','legacy','completed','template',?,?,?)")
      .bind(legacy.scopeId, 'legacy_archive', legacyHead.teacherId, JSON.stringify({eventId: 'legacy_event', termId: 'legacy'}), T, T).run();
    assert.equal((await listAcademicTerms(db, legacyHead)).terms[0].restoreUnavailableReason, 'archive_snapshot_missing');
    await assert.rejects(previewTermRolloverRestore(db, legacyHead, {archiveId: 'legacy_event'}, T + 2), e => e.code === 'term_restore_unavailable');
    assert.equal(await count(a, 'wisaa_school_events'), 1);
  });
  await check('EV-03 completion guard refuses a saved restoration receipt unless every actual state matches', async () => {
    const {a, head, archive} = await archivedFixture('restore_verified');
    const preview = await previewTermRolloverRestore(db, head, {archiveId: archive.archiveId}, T + 2), request = restoreRequest(preview);
    const omitted = decorated(db, statements => db.batch(statements.filter(s => !s.sql.startsWith('UPDATE wisaa_saved_assessments SET')).map(s => s.statement())));
    await assert.rejects(performTermRolloverRestore(omitted, head, request, T + 3), e => e.code === 'operation_retryable');
    for (const item of archive.archivedItems) assert.deepEqual(await itemRow(a, item), item.after);
    assert.equal(await count(a, 'wisaa_school_events'), 1);
    assert.equal((await listAcademicTerms(db, head)).terms[0].archiveId, archive.archiveId);
    await performTermRolloverRestore(db, head, request, T + 4);
    assert.equal(await count(a, 'wisaa_school_events'), 2);
  });
  await check('EV-03 actual archive storage helper preserves 4000 items and rejects an archive that leaves no restore capacity', async () => {
    const n = 4000, termBefore = {termId: 'first', yearId: '1448', termLabel: 'الفصل الأول', version: n + 1, status: 'open', createdAt: T, updatedAt: T};
    const items = Array.from({length: n}, (_, index) => ({entityType: 'assessment', entityId: 'synthetic_assessment_' + index, title: 'اختبار اصطناعي للحالة الحدية', termId: 'first', assignmentVersion: 1,
      before: {status: 'assigned', version: 2, updatedAt: T}, after: {status: 'closed', version: 3, updatedAt: T + 1}}));
    const receipt = {eventId: 'sev_synthetic', archiveId: 'sev_synthetic', snapshotVersion: 1, termBefore, termAfter: {...termBefore, status: 'archived', version: 2 * n + 2, updatedAt: T + 1}, archivedItems: items,
      termId: 'first', yearId: '1448', termLabel: 'الفصل الأول', reason: 'أرشفة اصطناعية', archivedAssessments: n, archivedPlans: 0, closedLiveSessions: 0, preservedReports: 0, preservedSubmissions: 0,
      excludedUnclassifiedCount: 0, previewId: 'preview_synthetic', noteAr: '', transactionOwner: 'rollover_synthetic'};
    const storage = prepareTermArchiveStorage(receipt), limit = 1500000;
    assert.equal(storage.capacity.restorableItems, n);
    assert.deepEqual(JSON.parse(storage.resultJson).archivedItems.map(item => item.entityId), items.map(item => item.entityId));
    for (const key of ['archiveBytes', 'maximumRestoreBytes', 'maximumMarkedArchiveBytes']) assert.ok(storage.capacity[key] <= limit, key);
    const padded = {...receipt, noteAr: 'a'.repeat(limit - 50 - storage.capacity.archiveBytes)};
    assert.equal(new TextEncoder().encode(JSON.stringify(padded)).length, limit - 50, 'archive alone fits, but its required restore marker does not');
    assert.throws(() => prepareTermArchiveStorage(padded), e => e.code === 'term_snapshot_limit');
    return {method: 'the pure storage helper called by performTermRollover before commitGuardedOperation; no 4000 database rows or external writes', ...storage.capacity, paddedArchiveBytes: limit - 50, rejectedBeforeCommit: true};
  });
} finally {
  await mf.dispose();
  const files = ['wisaa-assessments.mjs', 'wisaa-school-lifecycle.mjs', 'wisaa-reports.mjs', 'wisaa-data-integrity.mjs', 'wisaa-academic-terms.mjs'];
  const hashes = {};
  for (const file of files) hashes[file] = createHash('sha256').update(await fs.readFile(path.join(root, 'cloudflare/published81/wisaa', file))).digest('hex');
  const receipt = {schema: 'wisaa.audit-repair.backend.v1', runAt: new Date().toISOString(), environment: 'real temporary Miniflare D1; direct service functions; synthetic fixtures only', passed: checks.filter(c => c.passed).length, failed: checks.filter(c => !c.passed).length, checks, hashes, limits: ['No whole-app or hosted test in this child suite.', 'Caller/API/browser integration is performed by the parent agent.', 'Plan payload storage limit remains 60000 characters; oversized cohorts reject atomically rather than truncate.']};
  await fs.writeFile(path.join(out, 'functional-regression.json'), JSON.stringify(receipt, null, 2));
  console.log(JSON.stringify({passed: receipt.passed, failed: receipt.failed, receipt: path.join(out, 'functional-regression.json')}));
  if (receipt.failed) process.exitCode = 1;
}
