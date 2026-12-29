import {syntheticInterventionPayload} from './wisaa-synthetic-intervention-fixture.mjs';
import {wisaaCurrentStatements} from './generate-review81-schema.mjs';
import {syntheticLibraryProvenance, syntheticLibraryQuestion, syntheticVersionReview} from './wisaa-synthetic-library-fixture.mjs';
// End-to-end Phase-2 verification suite against the real built Worker + Miniflare D1
// (both canonical public81 worker and private review81 adapter).
// Covers J02, J05, J07, J10, J11, J15, J16, J18, J19, J20, J22 + R2-17, R2-20, R2-21 + all 21 interactive learn types.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {Miniflare} from 'miniflare';
import {readZip} from '../cloudflare/published81/wisaa/zip.mjs';
import {QUESTION_TYPE_SAMPLES} from '../cloudflare/published81/wisaa/question-samples.mjs';

const root = path.resolve(import.meta.dirname, '..');
const includePrivateAdapter = process.argv.includes('--include-private-adapter');
const workerCode = await fs.readFile(path.join(root, '.sites-runtime/public81-draft-build/canonical-worker.js'), 'utf8');
const origin = 'https://wisaa-complete.test';
const hex = n => crypto.randomBytes(n).toString('hex');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const day = 86_400_000;

let mf, db;
function mkMf(extra = {}) {
  return new Miniflare({
    modules: [{type:'ESModule',path:'worker.js',contents:workerCode}], compatibilityDate: '2026-05-22', compatibilityFlags: ['nodejs_compat'],
    cf: false, telemetry: {enabled: false}, d1Databases: {DB: 'wisaa-complete-d1'}, d1Persist: false,
    outboundService: async () => new Response('no outbound', {status: 503}),
    serviceBindings: {ASSETS: async () => new Response('missing', {status: 404})},
    bindings: {CLASSROOM_ENABLED: '1', CLASSROOM_SCHOOL_ENABLED: '1', CLASSROOM_PLANS_ENABLED: '1', CLASSROOM_ORIGIN: origin, GOOGLE_CLIENT_ID: 'fixture-only', GOOGLE_CLIENT_SECRET: 'fixture-only', WISAA_TEST_CLOCK: '1', CLASSROOM_ADMIN_EMAIL: 'admin@example.test', ...extra},
  });
}

async function applySql(database, raw) {
  for (const s of raw.split('--> statement-breakpoint').map(x => x.trim()).filter(Boolean)) await database.prepare(s).run();
}
async function migrate(database) {
  const meta = JSON.parse(await fs.readFile(path.join(root, 'cloudflare/published81/schema-metadata.json'), 'utf8')).result[0].results;
  for (const type of ['table', 'index', 'trigger']) for (const row of meta.filter(r => r.type === type && r.sql && !/^(?:sqlite_|_cf_)/.test(r.name))) await database.prepare(row.sql).run();
  for (const f of ['public82-content.sql', 'plans-schema.sql', 'school-readiness.sql', 'school-portfolio.sql', 'wisaa/wisaa-schema.sql', 'wisaa/wisaa-schema-v2.sql', 'wisaa/wisaa-schema-v3.sql']) {
    await applySql(database, await fs.readFile(path.join(root, 'cloudflare/published81', f), 'utf8'));
  }
  for (const sql of await wisaaCurrentStatements()) await database.prepare(sql).run();
}

async function req(p, {method = 'GET', data, session, cookie, headers = {}, clock} = {}) {
  const ck = [session?.cookie, cookie].filter(Boolean).join('; ');
  const h = {
    ...(ck ? {Cookie: ck} : {}),
    ...(session?.school ? {'X-Wisaa-School': session.school} : {}),
    ...(method !== 'GET' ? {Origin: origin, 'Sec-Fetch-Site': 'same-origin'} : {}),
    ...(method !== 'GET' && session?.csrf ? {'X-CSRF-Token': session.csrf} : {}),
    ...(data !== undefined ? {'Content-Type': 'application/json'} : {}),
    ...(clock ? {'X-Wisaa-Test-Clock': String(clock)} : {}),
    ...headers,
  };
  const r = await mf.dispatchFetch(origin + p, {method, headers: h, redirect: 'manual', ...(data !== undefined ? {body: JSON.stringify(data)} : {})});
  const type = r.headers.get('Content-Type') || '';
  const body = type.includes('json') ? await r.json() : new Uint8Array(await r.arrayBuffer());
  return {status: r.status, body, headers: r.headers};
}

async function teacher(label, {email, grantAccess = true, accessExpiresAt} = {}) {
  const id = hex(16), token = hex(32), csrf = hex(32), mail = email || (label + '@example.test');
  const now = Date.now();
  await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)').bind(id, 'fx-' + id, mail, 'معلم ' + label, '', now).run();
  await db.prepare('INSERT INTO classroom_sessions VALUES(?,?,?,?)').bind(sha(token), id, csrf, now + 30 * day).run();
  if (grantAccess) {
    await db.prepare('INSERT INTO classroom_access VALUES(?,?,?,?)').bind(mail, accessExpiresAt ?? (now + 30 * day), id, now).run();
  }
  return {id, email: mail, cookie: '__Host-nafs_teacher=' + token, csrf};
}

async function startStudent(code, identity) {
  const started = await req(`/api/wisaa/assessments/join/${code}/start`, {method: 'POST', data: identity});
  assert.equal(started.status, 200, JSON.stringify(started.body));
  const cookie = started.headers.getSetCookie().find(c => c.startsWith(`__Secure-wisaa_exam_${code}=`))?.split(';')[0];
  assert.ok(cookie, 'student start must issue a scoped session cookie');
  return {...started, cookie};
}

const results = [];
async function check(name, fn) {
  try { await fn(); results.push({name, ok: true}); console.log('PASS', name); }
  catch (e) { results.push({name, ok: false, error: e.message}); console.error('FAIL', name, e); }
}

mf = mkMf();
db = await mf.getD1Database('DB');
await migrate(db);

try {
  const T1 = await teacher('t1');
  const T2 = await teacher('t2');
  const ADM = await teacher('adm', {email: 'admin@example.test'});
  const schoolId = 'sch_' + hex(8);
  await db.prepare('INSERT INTO nafs_schools(id,name,created_by,created_at) VALUES(?,?,?,?)').bind(schoolId, 'مدرسة وِساع التجريبية', T1.id, Date.now()).run();
  await db.prepare('INSERT INTO nafs_school_members VALUES(?,?,?,?,?,?)').bind(T1.id, schoolId, 'principal', 1, Date.now(), 0).run();
  await db.prepare('INSERT INTO nafs_school_members VALUES(?,?,?,?,?,?)').bind(T2.id, schoolId, 'teacher', 1, Date.now(), 0).run();
  const T1S = {...T1, school: schoolId};
  const T2S = {...T2, school: schoolId};

  // ---------- COM-01 Community Library & Independent Copies (J11) ----------
  await check('COM-01 community library: PII strip, nested search, publish moderation, independent copy, upstream diff, flag', async () => {
    const cr = await req('/api/wisaa/library', {method: 'POST', session: T1S, data: {
      kind: 'collection', title: 'حقيبة المعادلات', subject: 'الرياضيات', grade: 'ثالث متوسط',
      provenance: syntheticLibraryProvenance,
      payload: {
        items: [{title: 'ورقة حل معادلات خطوة واحدة', payload: {provenance: syntheticLibraryProvenance, questions: [syntheticLibraryQuestion]}}],
        students: [{name: 'سري جدًا', grade: 10}],
      },
    }});
    assert.equal(cr.status, 201);
    assert.equal(cr.body.item.payload.students, undefined, 'PII students array must be stripped');
    const itemId = cr.body.item.id;

    // Search inside nested collection child title
    const sr = await req('/api/wisaa/library?q=' + encodeURIComponent('خطوة واحدة'), {session: T1S});
    assert.equal(sr.status, 200);
    assert.ok(sr.body.items.some(i => i.id === itemId));

    // Non-admin publish to community -> pending_review; admin -> published
    const pub1 = await req(`/api/wisaa/library/${itemId}/publish`, {method: 'POST', session: T1S, data: {visibility: 'community'}});
    assert.equal(pub1.status, 200);
    assert.equal(pub1.body.item.reviewStatus, 'pending_review');
    const pub2 = await req(`/api/wisaa/library/${itemId}/publish`, {method: 'POST', session: ADM, data: {visibility: 'community', reviewStatus: 'published', review: syntheticVersionReview(pub1.body.item.version)}});
    assert.equal(pub2.status, 200);
    assert.equal(pub2.body.item.reviewStatus, 'published');

    // Teacher 2 in personal scope copies independently
    const cp = await req(`/api/wisaa/library/${itemId}/copy`, {method: 'POST', session: T2, data: {}});
    assert.equal(cp.status, 201);
    const copyId = cp.body.item.id;
    assert.notEqual(copyId, itemId);
    assert.equal(cp.body.item.sourceItemId, itemId);
    assert.equal(cp.body.item.visibility, 'private');

    // Simulate upstream update on original & check upstream diff
    await db.prepare('UPDATE wisaa_library_items SET version=version+1, updated_at=? WHERE id=?').bind(Date.now() + 1000, itemId).run();
    // A changed public revision is unavailable until that exact revision is reviewed again.
    const staleDiff = await req(`/api/wisaa/library/${copyId}/upstream-diff`, {session: T2});
    assert.equal(staleDiff.status, 200); assert.equal(staleDiff.body.sourceAccessible, false);
    const reviewedUpdate = await req(`/api/wisaa/library/${itemId}/publish`, {method: 'POST', session: ADM, data: {visibility: 'community', reviewStatus: 'published', review: syntheticVersionReview(pub2.body.item.version + 1)}});
    assert.equal(reviewedUpdate.status, 200);
    const diff = await req(`/api/wisaa/library/${copyId}/upstream-diff`, {session: T2});
    assert.equal(diff.status, 200);
    assert.equal(diff.body.hasUpdate, true);

    // Single non-admin flag records report WITHOUT delisting admin-published community item (R3-07)
    const fl1 = await req(`/api/wisaa/library/${itemId}/flag`, {method: 'POST', session: T2, data: {reason: 'ملاحظة علمية للمراجعة'}});
    assert.equal(fl1.status, 200);
    assert.equal(fl1.body.item.reviewStatus, 'published', 'single non-admin flag must not globally delist published community item');
    assert.equal(fl1.body.item.payload._reviewFlags, undefined, '_reviewFlags must never leak reporter teacherId to non-admins');
    // Admin flag DOES delist while preserving historical copies
    const flAdm = await req(`/api/wisaa/library/${itemId}/flag`, {method: 'POST', session: ADM, data: {reason: 'إيقاف إداري للمراجعة'}});
    assert.equal(flAdm.status, 200);
    assert.equal(flAdm.body.item.reviewStatus, 'flagged');
    const t2List = await req('/api/wisaa/library', {session: T2});
    assert.ok(t2List.body.items.some(i => i.id === copyId), 'copy must survive original flagging');
  });

  // ---------- COM-02 Teacher Tools & Performance Portfolio (J16) ----------
  await check('COM-02 teacher tools: prep, explicit attendance, incident vs referral, anti-diagnosis, QR portfolio DOCX', async () => {
    // Inferred attendance rejected
    const badAtt = await req('/api/wisaa/teacher/records', {method: 'POST', session: T1S, data: {
      recordType: 'attendance', title: 'حضور', className: '3أ', occurredOn: '2026-12-01', payload: {inferredFromClick: true, entries: [{studentRef: 'س1', state: 'present'}]},
    }});
    assert.equal(badAtt.status, 422);

    // Explicit attendance accepted
    const goodAtt = await req('/api/wisaa/teacher/records', {method: 'POST', session: T1S, data: {
      recordType: 'attendance', title: 'حضور 3أ', className: '3أ', occurredOn: '2026-12-01', payload: {entries: [{studentRef: 'طالب 1', state: 'present'}, {studentRef: 'طالب 2', state: 'absent'}]},
    }});
    assert.equal(goodAtt.status, 201);

    // Clinical diagnosis blocked
    const badDiag = await req('/api/wisaa/teacher/records', {method: 'POST', session: T2S, data: {
      recordType: 'behavior_incident', title: 'ملاحظة', className: '3أ', occurredOn: '2026-12-01', payload: {description: 'يبدو أن الطالب يعاني من اضطراب فرط الحركة ADHD'},
    }});
    assert.equal(badDiag.status, 422);

    // Unlinked teacher referral blocked
    const badRef = await req('/api/wisaa/teacher/records', {method: 'POST', session: T2S, data: {
      recordType: 'behavior_referral', title: 'إحالة بلا واقعة', className: '3أ', occurredOn: '2026-12-01', payload: {description: 'إحالة مباشرة'},
    }});
    assert.ok([403, 422].includes(badRef.status));

    // Valid incident -> valid linked referral
    const inc = await req('/api/wisaa/teacher/records', {method: 'POST', session: T2S, data: {
      recordType: 'behavior_incident', title: 'مقاطعة متكررة للحصة', className: '3أ', occurredOn: '2026-12-01', payload: {description: 'تكررت المقاطعة ثلاث مرات وتم التوجيه التربوي'},
    }});
    assert.equal(inc.status, 201);
    const ref = await req('/api/wisaa/teacher/records', {method: 'POST', session: T2S, data: {
      recordType: 'behavior_referral', title: 'إحالة للموجه الطلابي', className: '3أ', occurredOn: '2026-12-01', payload: {incidentId: inc.body.record.id, description: 'إحالة بعد تكرار الملاحظة'},
    }});
    assert.equal(ref.status, 201);

    // Performance evidence rejects javascript: QR URL, accepts https: QR URL
    const badQr = await req('/api/wisaa/teacher/records', {method: 'POST', session: T1S, data: {
      recordType: 'performance_evidence', title: 'شاهد', occurredOn: '2026-12-01', qrUrl: 'javascript:alert(1)', payload: {description: 'وصف', impactNote: 'أثر'},
    }});
    assert.ok([400, 422].includes(badQr.status));

    const ev = await req('/api/wisaa/teacher/records', {method: 'POST', session: T1S, data: {
      recordType: 'performance_evidence', title: 'شاهد التعلم النشط', className: '3أ', occurredOn: '2026-12-01', qrUrl: 'https://school.edu.sa/ev/42',
      payload: {element: 'توظيف استراتيجيات التدريس', description: 'تطبيق مجموعات متمايزة', impactNote: 'تحسن الإتقان المستقل'},
    }});
    assert.equal(ev.status, 201);
    assert.equal(ev.body.record.isOfficialEvaluation, false);

    // Export full portfolio DOCX
    const docx = await req('/api/wisaa/teacher/portfolio.docx', {session: T1S});
    assert.equal(docx.status, 200);
    const zipEntries = await readZip(docx.body);
    const docXml = new TextDecoder().decode(zipEntries.get('word/document.xml'));
    assert.ok(docXml.includes('https://school.edu.sa/ev/42'), 'portfolio DOCX must contain QR link');
    assert.ok(docXml.includes('تقييمًا وظيفيًا رسميًا'), 'portfolio DOCX must contain non-official-evaluation disclaimer');
  });

  // ---------- COM-03 Persistent Bank, Multi-Form Assessments & Submissions (J02, J05, J18) ----------
  await check('COM-03 persistent bank, 4-form assessment, key-stripped share link, auto vs pending_manual grading', async () => {
    const q1 = await req('/api/wisaa/bank/questions', {method: 'POST', session: T1S, data: {
      type: 'mcq', stem: 'ما ناتج 6 × 7؟', options: [{id: 'o1', text: '36'}, {id: 'o2', text: '42'}, {id: 'o3', text: '48'}], answerKey: 'o2', explanation: '6 × 7 = 42', skillId: 'mult',
    }});
    assert.equal(q1.status, 201);
    const q2 = await req('/api/wisaa/bank/questions', {method: 'POST', session: T1S, data: {
      type: 'essay', stem: 'اشرح أهمية الكسور في حياتنا اليومية.', points: 5, rubric: [{criterion: 'الوضوح', max: 5}],
    }});
    assert.equal(q2.status, 201);

    const asm = await req('/api/wisaa/assessments', {method: 'POST', session: T1S, data: {
      title: 'اختبار رياضيات مشترك', questionIds: [q1.body.question.id, q2.body.question.id], formCount: 4, status: 'assigned',
    }});
    assert.equal(asm.status, 201);
    const code = asm.body.assessment.shareCode;
    assert.ok(code && code.length >= 6);

    // The authorized student join view leaks ZERO answer keys.
    const student = await startStudent(code, {studentName: 'سالم العتيبي'});
    const view = await req(`/api/wisaa/assessments/join/${code}`, {cookie: student.cookie});
    assert.equal(view.status, 200);
    const viewStr = JSON.stringify(view.body);
    assert.ok(!viewStr.includes('answerKey') && !viewStr.includes('correctOption') && !viewStr.includes('6 × 7 = 42'), 'student share view leaked answer key or explanation');

    // Submit student answers: MCQ correct (1 pt) + essay pending manual (1 item)
    const firstForm = view.body.selectedForm || view.body.forms[0];
    const mcqItem = firstForm.items.find(i => i.type === 'mcq');
    const essayItem = firstForm.items.find(i => i.type === 'essay');
    const opt42 = mcqItem.options.find(o => o.text === '42');
    const sub = await req(`/api/wisaa/assessments/join/${code}/submit`, {method: 'POST', cookie: student.cookie, data: {
      studentName: 'سالم العتيبي', formCode: firstForm.formCode,
      answers: {[mcqItem.questionId]: opt42.id, [essayItem.questionId]: 'الكسور تساعد في القياس والتقسيم.'},
    }});
    assert.equal(sub.status, 201);
    assert.equal(sub.body.pendingManualCount, 1);
    assert.equal(sub.body.autoGradedPoints, 1);
    assert.equal(sub.body.earned, null, 'final earned must remain null while manual essay is pending');
  });

  // ---------- COM-04 Connected Action Engine (J15) ----------
  await check('COM-04 connected action engine: analysis -> linked plan + workbook DOCX (no keys) + report with locked computed section', async () => {
    const sourcePayload = await syntheticInterventionPayload(db, T1S, {id: 'complete_remedial_1', title: 'تدخل مهارات الكسور', maxScore: 20, focusSkills: ['جمع الكسور غير المتشابهة', 'حل المعادلات'], students: [
      {name: 'أحمد علي', score: 7}, {name: 'سارة محمد', score: 8}, {name: 'عمر حسن', score: 19},
    ]});
    const bundle = await req('/api/wisaa/analytics/connect-intervention', {method: 'POST', session: T1S, data: {...sourcePayload, subject: 'الرياضيات', grade: 'ثالث متوسط'}});
    assert.equal(bundle.status, 201);
    const planId = bundle.body.plan.id;
    const reportId = bundle.body.report.id;
    assert.ok(planId && reportId);

    // Attempting to edit computed section[0] of linked report returns 422 computed_section_locked
    const repGet = await req(`/api/wisaa/reports/${reportId}`, {session: T1S});
    const rep = repGet.body.report;
    const forgedSections = rep.sections.map((s, idx) => idx === 0 ? {...s, body: 'تعديل مزوّر للمتوسط 99%'} : s);
    const edit = await req(`/api/wisaa/reports/${reportId}`, {method: 'PATCH', session: T1S, data: {expectedVersion: rep.version, sections: forgedSections}});
    assert.equal(edit.status, 422);
    assert.equal(edit.body.error, 'computed_section_locked');

    // Download student workbook DOCX: valid OOXML, strips keys and peer names
    const wb = await req(`/api/wisaa/plans/${planId}/workbook.docx`, {session: T1S});
    assert.equal(wb.status, 200);
    const entries = await readZip(wb.body);
    const xml = new TextDecoder().decode(entries.get('word/document.xml'));
    assert.ok(xml.includes('جمع الكسور غير المتشابهة'));
    assert.ok(!xml.includes('أحمد علي') && !xml.includes('عمر حسن'), 'student workbook must not leak classmate names');
  });

  // ---------- COM-05 Microsoft Forms Bridge & Drift Guard (J07) ----------
  await check('COM-05 Microsoft Forms bridge: export partitioning, Quick Import DOCX/ZIP, URL validation, drift detection', async () => {
    const sampleSubset = QUESTION_TYPE_SAMPLES.filter(q => ['mcq', 'numeric', 'reading_comprehension', 'matching', 'essay'].includes(q.type));
    const pkg = await req('/api/wisaa/forms/export-package', {method: 'POST', data: {title: 'اختبار Forms', questions: sampleSubset}});
    assert.equal(pkg.status, 200);
    assert.ok(pkg.body.exportableDirect.length >= 1);
    assert.ok(pkg.body.convertedWithReview.length >= 1);
    assert.ok(pkg.body.excludedWithNotice.length >= 1);
    assert.equal(pkg.body.manifest.usesUndocumentedGraphApi, false);

    // ZIP format download (requires explicit teacherChoice for partial/converted subsets per FORM-01)
    const zRes = await req('/api/wisaa/forms/export-package?format=zip', {method: 'POST', data: {title: 'اختبار Forms', questions: sampleSubset, teacherChoice: 'proceed_partial_acknowledge_loss'}});
    assert.equal(zRes.status, 200);
    const zFiles = await readZip(zRes.body);
    assert.ok(zFiles.has('wisaa-forms-quick-import.docx') && zFiles.has('wisaa-forms-manifest.json'));

    // Reject non-Microsoft URL
    const badTpl = await req('/api/wisaa/forms/templates', {method: 'POST', session: T1S, data: {
      title: 'قالب خبيث', duplicateUrl: 'https://evil.example/forms/123', questionMap: pkg.body.questionMap,
    }});
    assert.ok([400, 422].includes(badTpl.status));

    // Save verified Forms URL
    const goodTpl = await req('/api/wisaa/forms/templates', {method: 'POST', session: T1S, data: {
      title: 'قالب رياضيات معتمد', duplicateUrl: 'https://forms.office.com/Pages/ShareFormPage.aspx?id=ABC123&sharetoken=TEST_ONLY_FIXTURE', visibility: 'school', questionMap: pkg.body.questionMap,
    }});
    assert.equal(goodTpl.status, 201);

    // Drift detection when teacher renames/removes/adds columns
    const origHeaders = pkg.body.questionMap.map(m => m.header);
    const drifted = ['ID', 'Start time', 'Name', 'Email', origHeaders[0], 'سؤال جديد مضاف', 'عنوان معدل مختلف تمامًا'];
    const drift = await req('/api/wisaa/forms/drift-check', {method: 'POST', data: {questionMap: pkg.body.questionMap, headers: drifted}});
    assert.equal(drift.status, 200);
    assert.equal(drift.body.hasDrift, true);
    assert.ok(drift.body.added.length >= 1 || drift.body.removed.length >= 1 || drift.body.renamed.length >= 1);
  });

  // ---------- COM-06 Language Lab Persistence & Honesty (J10) ----------
  await check('COM-06 language lab: round generation, honest audio gating, deterministic grading, 4 separated states', async () => {
    const rd = await req('/api/wisaa/language/round?bookId=we-can');
    assert.equal(rd.status, 200);
    assert.ok(rd.body.activities.wordToArabic.length >= 3);
    assert.ok(!JSON.stringify(rd.body.activities.wordToArabic).includes('correctAr'), 'round must not leak correctAr');

    // View only
    const v = await req('/api/wisaa/language/progress', {method: 'POST', data: {itemKey: 'letter:A', action: 'viewed'}});
    assert.equal(v.status, 200);
    const lrnCookie = v.headers.getSetCookie().find(c => c.startsWith('__Host-wisaa_learner=')).split(';')[0];
    assert.equal(v.body.masteryState, 'viewed');

    // Audio playback failed -> NOT promoted to listened
    const failAudio = await req('/api/wisaa/language/progress', {method: 'POST', cookie: lrnCookie, data: {itemKey: 'letter:A', action: 'listened', audioPlayed: false}});
    assert.equal(failAudio.status, 200);
    assert.equal(failAudio.body.recorded, false);

    // Audio playback succeeded -> promoted to listened
    const okAudio = await req('/api/wisaa/language/progress', {method: 'POST', cookie: lrnCookie, data: {itemKey: 'letter:A', action: 'listened', audioPlayed: true}});
    assert.equal(okAudio.status, 200);
    assert.equal(okAudio.body.masteryState, 'listened');

    // Progress summary separates states
    const prog = await req('/api/wisaa/language/progress', {cookie: lrnCookie});
    assert.equal(prog.status, 200);
    assert.equal(prog.body.summary.listenedCount, 1);
    assert.equal(prog.body.summary.independentMasteryCount, 0);
  });

  // ---------- COM-07 6-Stage Writing Coach + 3-Tier Differentiation (J19) ----------
  await check('COM-07 6-stage writing coach (sequential stages, revision diffs, no AI grade/detector) + 3-tier differentiation', async () => {
    const dr = await req('/api/wisaa/writing/drafts', {method: 'POST', data: {
      lang: 'ar', promptTitle: 'القراءة اليومية', stage: 'understand', currentText: 'الهدف: بيان أثر القراءة اليومية.',
    }});
    assert.equal(dr.status, 201);
    const lrnCookie = dr.headers.getSetCookie().find(c => c.startsWith('__Host-wisaa_learner=')).split(';')[0];
    const draftId = dr.body.draft.id;

    // Skipping straight from understand -> submitted rejected
    const skipBad = await req(`/api/wisaa/writing/drafts/${draftId}`, {method: 'PATCH', cookie: lrnCookie, data: {stage: 'submitted', currentText: 'تخطي'}});
    assert.equal(skipBad.status, 409);

    // Valid progression: understand -> outline -> draft -> feedback -> revision -> submitted
    const steps = [
      ['outline', 'مقدمة عن القراءة، ثم مثالان، ثم خاتمة.'],
      ['draft', 'القراءة اليومية تساعد الطالب على تنمية المفردات وتحسين الفهم. مثلًا، القراءة توسع مدارك الطالب، لذلك يتحسن مستواه.'],
      ['feedback', 'القراءة اليومية تساعد الطالب على تنمية المفردات وتحسين الفهم. مثلًا، القراءة توسع مدارك الطالب، لذلك يتحسن مستواه.'],
      ['revision', 'القراءة اليومية غذاء للعقل وتساعد الطالب على تنمية المفردات وتحسين الفهم في جميع المواد. على سبيل المثال، يكتسب القارئ أساليب تعبيرية متنوعة لأنه يقرأ نصوصًا متعددة، ولذلك يتحسن أداؤه الدراسي ويزداد وعيه اللغوي باستمرار.'],
      ['submitted', 'القراءة اليومية غذاء للعقل وتساعد الطالب على تنمية المفردات وتحسين الفهم في جميع المواد. على سبيل المثال، يكتسب القارئ أساليب تعبيرية متنوعة لأنه يقرأ نصوصًا متعددة، ولذلك يتحسن أداؤه الدراسي ويزداد وعيه اللغوي باستمرار.'],
    ];
    let last;
    for (const [stage, currentText] of steps) {
      last = await req(`/api/wisaa/writing/drafts/${draftId}`, {method: 'PATCH', cookie: lrnCookie, data: {stage, currentText}});
      assert.equal(last.status, 200);
    }
    assert.equal(last.body.draft.stage, 'submitted');
    assert.ok(last.body.draft.revisions.length >= 6);
    assert.equal(last.body.draft.feedback.isAutomatedFinalGrade, false);
    assert.equal(last.body.draft.feedback.isAiContentDetector, false);

    // 3-tier differentiation preserves objective and vocabulary
    const diff = await req('/api/wisaa/differentiate', {method: 'POST', data: {
      objective: 'حل المعادلات الخطية', stem: 'حل المعادلة 2س + 3 = 11', vocabulary: ['معادلة', 'متغير'],
    }});
    assert.equal(diff.status, 200);
    assert.equal(diff.body.psychometricEquivalenceClaimed, false);
    assert.equal(diff.body.invariantsVerified.sameObjective, true);
    assert.equal(diff.body.invariantsVerified.sameVocabulary, true);
    assert.equal(diff.body.invariantsVerified.sameCoreFacts, true);
    assert.equal(diff.body.versions.support.objective, 'حل المعادلات الخطية');
    assert.equal(diff.body.versions.enrichment.objective, 'حل المعادلات الخطية');
  });

  // ---------- COM-08 Entitlements Overlap & Expired Plan Non-Destruction (J20) ----------
  await check('COM-08 entitlements: school/personal overlap, expired blocks new AI workflow but preserves reading & DOCX export', async () => {
    const EXP = await teacher('expired_t', {grantAccess: true, accessExpiresAt: Date.now() - day});
    // Create a report while teacher still had an active personal report (directly or before expiry — reports creation doesn't require paid plan, and reading/exporting MUST ALWAYS work)
    const rep = await req('/api/wisaa/reports', {method: 'POST', session: EXP, data: {family: 'programs_initiatives', title: 'تقرير محفوظ قبل انتهاء الباقة', facts: 'وقائع محفوظة.'}});
    assert.equal(rep.status, 201);

    const ent = await req('/api/wisaa/entitlements', {session: EXP});
    assert.equal(ent.status, 200);
    assert.equal(ent.body.entitlements.tier, 'expired');
    assert.equal(ent.body.entitlements.readAndExportExistingAlwaysAllowed, true);

    // Expired plan blocks new AI workflow generation
    const wfBlocked = await req('/api/wisaa/assistant/workflow', {method: 'POST', session: EXP, data: {operationId: 'op_expired_01', prompt: 'جهز نشاط دعم ومجموعة إثراء'}});
    assert.equal(wfBlocked.status, 403);
    assert.equal(wfBlocked.body.error, 'plan_expired_generation_locked');

    // Reading AND DOCX export of existing report STILL succeed (200)
    const readOk = await req(`/api/wisaa/reports/${rep.body.report.id}`, {session: EXP});
    assert.equal(readOk.status, 200);
    const exportOk = await req(`/api/wisaa/reports/${rep.body.report.id}/export.docx`, {session: EXP});
    assert.equal(exportOk.status, 200);
  });

  // ---------- COM-09 Account-Scoped Offline Sync (J22) ----------
  await check('COM-09 offline sync: idempotent sync for owner, 403 account_mismatch blocking cross-account replay on shared device', async () => {
    const batch = {items: [
      {clientSyncId: 'off_sync_001', scopeId: 'personal:' + T1.id, ownerId: T1.id, kind: 'report_draft', payload: {family: 'classroom_practice', title: 'مسودة بلا إنترنت', facts: 'حُفظت محليًا ثم زُومنت.'}},
      {clientSyncId: 'off_sync_002', scopeId: 'personal:' + T1.id, ownerId: T1.id, kind: 'teacher_record', payload: {recordType: 'lesson_prep', title: 'تحضير بلا إنترنت', occurredOn: '2026-12-01', payload: {objective: 'هدف الحصة'}}},
    ]};
    const first = await req('/api/wisaa/offline/sync', {method: 'POST', session: T1, data: batch});
    assert.equal(first.status, 200);
    assert.equal(first.body.syncedCount, 2);
    assert.equal(first.body.results[0].replayed, false);

    // Replay same batch -> idempotent, zero duplicates
    const second = await req('/api/wisaa/offline/sync', {method: 'POST', session: T1, data: batch});
    assert.equal(second.status, 200);
    assert.equal(second.body.results[0].replayed, true);

    // Shared device account switch: T2 accidentally sends T1's queued offline batch -> 403 rejected!
    const cross = await req('/api/wisaa/offline/sync', {method: 'POST', session: T2, data: batch});
    assert.equal(cross.status, 403);
    assert.equal(cross.body.error, 'offline_account_mismatch');
  });

  // ---------- COM-10 All 21 Interactive Learn Types + R2-17, R2-20, R2-21 ----------
  await check('COM-10 all 21 interactive learn types (no key leaks + complex grading) + R2-17 live resume + R2-20 Arabic letter key + R2-21 logout cookie clear', async () => {
    const st = await req('/api/wisaa/learn/start', {method: 'POST', data: {}});
    assert.equal(st.status, 200);
    assert.equal(st.body.items.length, 21, 'expected all 21 auto/composite types enabled');
    const lrnCookie = st.headers.getSetCookie().find(c => c.startsWith('__Host-wisaa_learner=')).split(';')[0];
    const itemsStr = JSON.stringify(st.body.items);
    assert.ok(!itemsStr.includes('answerKey') && !itemsStr.includes('acceptedAnswers') && !itemsStr.includes('"outcome"'), 'learn/start leaked keys or outcomes');

    // Grade complex interactive types end-to-end
    const complexIds = ['smp-matching', 'smp-word-order', 'smp-branching', 'smp-color-quantity', 'smp-image-labeling', 'smp-reading', 'smp-listening'];
    for (const id of complexIds) {
      const sample = QUESTION_TYPE_SAMPLES.find(q => q.id === id);
      const att = await req('/api/wisaa/learn/attempt', {method: 'POST', cookie: lrnCookie, data: {
        clientAttemptId: 'cmp_' + id, itemId: id, response: sample.sampleCorrectResponse, mode: 'practice',
      }});
      assert.equal(att.status, 200, 'failed grading ' + id);
      assert.equal(att.body.correct, true, 'expected correct for ' + id);
    }

    // R2-17: live host resume list
    const lv = await req('/api/wisaa/live', {method: 'POST', session: T1S, data: {title: 'جلسة للاستئناف', questions: [{stem: '1+1؟', options: ['1', '2'], answer: 1}]}});
    assert.equal(lv.status, 201);
    const listLv = await req('/api/wisaa/live', {session: T1S});
    assert.equal(listLv.status, 200);
    assert.ok(listLv.body.sessions.some(s => s.id === lv.body.id));

    // R2-20: Arabic option letter key resolution ("الإجابة: ب") + multi-form key invariance
    const parsed = await req('/api/wisaa/content/parse', {method: 'POST', data: {
      rawText: '1. ما عاصمة المملكة؟\nأ) جدة\nب) الرياض\nج) الدمام\nد) أبها\nالإجابة: ب',
    }});
    assert.equal(parsed.status, 200);
    assert.equal(parsed.body.items.length, 1);
    assert.equal(parsed.body.items[0].answerKey, 'الرياض');

    // R2-21: logout clears __Host-wisaa_learner and __Host-wisaa_live
    const lo = await req('/api/classroom/logout', {method: 'POST', session: T2});
    assert.equal(lo.status, 200);
    const setCookies = lo.headers.getSetCookie().join('\n');
    assert.ok(setCookies.includes('__Host-wisaa_learner=;') && setCookies.includes('__Host-wisaa_live=;'), 'logout must clear Wisaa cookies');
  });

  // ---------- Round-3 Independent Review Remediations (R3-01 .. R3-15) ----------
  await check('R3-FIX-01 numeric MCQ answer ("الإجابة: 4" on Studio default sample) is never corrupted to option index 3', async () => {
    const studioDefault = '1. ما حل المعادلة 2س + 3 = 11؟\nأ) 3\nب) 4\nج) 5\nد) 7\nالإجابة: 4\nالشرح: نطرح 3 ثم نقسم على 2.';
    const parsed = await req('/api/wisaa/content/parse', {method: 'POST', data: {rawText: studioDefault}});
    assert.equal(parsed.status, 200);
    assert.equal(parsed.body.items.length, 1);
    assert.equal(parsed.body.items[0].answerKey, '4', 'must preserve exact matching option text 4, never map to index 3 (7)');
    const forms = await req('/api/wisaa/content/multi-form', {method: 'POST', data: {questionPool: parsed.body.items, formCount: 4}});
    assert.equal(forms.status, 200);
    for (const f of forms.body.forms) assert.deepEqual(f.answerKey[0].correctOptionText, ['4']);
  });

  await check('R3-FIX-02 Forms drift-check and export-package enforce strict caps preventing quadratic CPU / DOCX DoS', async () => {
    const bigMap = Array.from({length: 250}, (_, i) => ({formsIndex: i + 1, formsHeader: 'question ' + i}));
    const bigHdr = Array.from({length: 250}, (_, i) => 'other ' + i);
    const driftRes = await req('/api/wisaa/forms/drift-check', {method: 'POST', data: {questionMap: bigMap, headers: bigHdr}});
    assert.equal(driftRes.status, 422);
    assert.equal(driftRes.body.error, 'forms_drift_input_too_large');

    const bigQs = Array.from({length: 210}, (_, i) => ({id: 'q' + i, type: 'mcq', stem: 'س' + i, options: ['أ', 'ب'], answerKey: 'أ'}));
    const expRes = await req('/api/wisaa/forms/export-package', {method: 'POST', data: {title: 'ضخم', questions: bigQs}});
    assert.equal(expRes.status, 422);
    assert.equal(expRes.body.error, 'forms_export_too_large');
  });

  await check('R3-FIX-03..04..07 teacher horizontal privacy, Forms community moderation, director private-draft privacy, Arabic normalized diagnosis', async () => {
    // Re-create a second school teacher T3 to test horizontal isolation cleanly (T2 logged out above)
    const T3 = await teacher('t3');
    await db.prepare('INSERT INTO nafs_school_members VALUES(?,?,?,?,?,?)').bind(T3.id, schoolId, 'teacher', 1, Date.now(), 0).run();
    const T3S = {...T3, school: schoolId};

    // R3-03: T1 (director) creates performance_evidence + behavior_incident; T3 (teacher) CANNOT list T1's records or hijack T1's incidentId
    const t1Inc = await req('/api/wisaa/teacher/records', {method: 'POST', session: T1S, data: {
      recordType: 'behavior_incident', title: 'واقعة خاصة بالمعلم الأول', className: '3ب', occurredOn: '2026-12-01', payload: {facts: 'ملاحظة صفية موثقة'},
    }});
    assert.equal(t1Inc.status, 201);
    const t3List = await req('/api/wisaa/teacher/records', {session: T3S});
    assert.equal(t3List.status, 200);
    assert.ok(!t3List.body.records.some(r => r.ownerId === T1.id), 'non-director teacher must NOT see colleagues records');
    const hijack = await req('/api/wisaa/teacher/records', {method: 'POST', session: T3S, data: {
      recordType: 'behavior_referral', title: 'محاولة ربط بواقعة زميل', occurredOn: '2026-12-01', payload: {incidentId: t1Inc.body.record.id, reason: 'إحالة غير مخولة'},
    }});
    assert.equal(hijack.status, 404);

    // R3-15c: Normalized Arabic diacritic/hamza diagnosis variant ("إكتئاب" / "توحّد") blocked
    const diagVar = await req('/api/wisaa/teacher/records', {method: 'POST', session: T3S, data: {
      recordType: 'behavior_incident', title: 'ملاحظة', occurredOn: '2026-12-01', payload: {facts: 'يشتبه بإصابته بـ إكتئاب أو توحّد شديد'},
    }});
    assert.equal(diagVar.status, 422);

    // R3-04: Non-admin community Forms template is pending_review (invisible globally), school template blocked in personal scope
    const badSchoolTpl = await req('/api/wisaa/forms/templates', {method: 'POST', session: T3, data: {
      title: 'مدرسة من حساب شخصي', duplicateUrl: 'https://forms.office.com/Pages/ShareFormPage.aspx?id=X1&sharetoken=TEST_ONLY_FIXTURE', visibility: 'school', questionMap: [],
    }});
    assert.equal(badSchoolTpl.status, 403);
    const nonAdmComm = await req('/api/wisaa/forms/templates', {method: 'POST', session: T3, data: {
      title: 'قالب مجتمعي غير مراجع', duplicateUrl: 'https://forms.office.com/Pages/ShareFormPage.aspx?id=X2&sharetoken=TEST_ONLY_FIXTURE', visibility: 'community', questionMap: [],
    }});
    assert.equal(nonAdmComm.status, 201);
    assert.equal(nonAdmComm.body.template.reviewStatus, 'pending_review');
    const t1Templates = await req('/api/wisaa/forms/templates', {session: T1S});
    assert.ok(!t1Templates.body.templates.some(t => t.id === nonAdmComm.body.template.id), 'pending_review community Forms template must not appear globally');

    // R3-07c: Director CANNOT force-publish a colleague's visibility='private' library draft
    const privDraft = await req('/api/wisaa/library', {method: 'POST', session: T3S, data: {kind: 'lesson', title: 'مسودة خاصة', payload: {notes: 'شخصي'}}});
    assert.equal(privDraft.status, 201);
    const forcePub = await req(`/api/wisaa/library/${privDraft.body.item.id}/publish`, {method: 'POST', session: T1S, data: {visibility: 'school'}});
    assert.equal(forcePub.status, 404);
  });

  await check('R3-FIX-05..06..09..13 Language Lab single-activity no leak, no cross-book spoofing, Writing drafts flat array, non-spoiler media.alt', async () => {
    // R3-05: /language/round returns only one activity and omits unmasked example
    const rd = await req('/api/wisaa/language/round?bookId=we-can&unitId=wc-u1');
    assert.equal(rd.status, 200);
    assert.ok(rd.body.activities.wordToArabic && !rd.body.activities.reverseFlashcard && !rd.body.activities.spellingScramble);
    assert.equal(rd.body.activities.wordToArabic[0].example, undefined);

    // R3-09: round_completed ignores spoofed cross-book itemKey
    const spoofRound = await req('/api/wisaa/language/progress', {method: 'POST', data: {
      bookId: 'we-can', unitId: 'wc-u1', itemKey: 'round:mega-goal:mg-u1', event: 'round_completed',
      answers: [{wordEn: 'Hello', chosenAr: 'مرحبًا'}, {wordEn: 'Good morning', chosenAr: 'صباح الخير'}, {wordEn: 'Thank you', chosenAr: 'شكرًا لك'}, {wordEn: 'Goodbye', chosenAr: 'مع السلامة'}],
    }});
    assert.equal(spoofRound.status, 200);
    assert.equal(spoofRound.body.itemKey, 'round:we-can:wc-u1', 'server must derive canonical itemKey');
    const lrnCk = spoofRound.headers.getSetCookie().find(c => c.startsWith('__Host-wisaa_learner=')).split(';')[0];
    const prog = await req('/api/wisaa/language/progress', {cookie: lrnCk});
    assert.equal(prog.body.byBook['mega-goal'].masteredUnits, 0);

    // R3-06: GET /writing/drafts returns flat array r.data.drafts (not double-wrapped) + rubric uses nameAr/feedbackAr
    const wd = await req('/api/wisaa/writing/drafts', {method: 'POST', cookie: lrnCk, data: {lang: 'ar', promptTitle: 'عنوان', stage: 'draft', currentText: 'القراءة مهمة جدًا للطلاب في كل المراحل.'}});
    assert.equal(wd.status, 201);
    const wl = await req('/api/wisaa/writing/drafts', {cookie: lrnCk});
    assert.equal(wl.status, 200);
    assert.ok(Array.isArray(wl.body.drafts) && wl.body.drafts.length >= 1, 'GET /writing/drafts must return flat drafts array');

    // R3-13: media.alt on /learn/start contains zero answer spoilers
    const lrnSt = await req('/api/wisaa/learn/start', {method: 'POST', data: {}});
    const altJoined = JSON.stringify(lrnSt.body.items);
    assert.ok(!altJoined.includes('(شمس)') && !altJoined.includes('سبع دوائر') && !altJoined.includes('عند الزهرة'), 'media.alt must not leak answers');
  });

  await check('R3-FIX-08..10..11 draft assessments hidden, restricted exam hides score/oracle & locks retries, offline writing draft reachable, free expires_at=0', async () => {
    // R3-08: Draft assessment is NOT joinable; restricted assigned assessment hides scores & blocks duplicate submit
    const draftAsm = await req('/api/wisaa/assessments', {method: 'POST', session: T1S, data: {
      title: 'مسودة مخفية', status: 'draft', policy: {restricted: true},
      questions: [{type: 'mcq', stem: '1+2؟', options: [{id: 'a', text: '3'}, {id: 'b', text: '4'}], answerKey: 'a'}],
    }});
    assert.equal(draftAsm.status, 201);
    const draftJoin = await req(`/api/wisaa/assessments/join/${draftAsm.body.assessment.shareCode}`);
    assert.equal(draftJoin.status, 404);

    const restAsm = await req('/api/wisaa/assessments', {method: 'POST', session: T1S, data: {
      title: 'اختبار مقيد محمي', status: 'assigned', policy: {restricted: true},
      questions: [{type: 'mcq', stem: '2+2؟', options: [{id: 'a', text: '4'}, {id: 'b', text: '5'}], answerKey: 'a'}],
    }});
    const rCode = restAsm.body.assessment.shareCode;
    const restrictedStudent = await startStudent(rCode, {studentName: 'طالب مقيد'});
    const rJoin = await req(`/api/wisaa/assessments/join/${rCode}`, {cookie: restrictedStudent.cookie});
    assert.equal(rJoin.status, 200);
    assert.equal(rJoin.body.forms, undefined, 'join endpoint must return only selectedForm, not all forms');
    const qId = rJoin.body.selectedForm.items[0].questionId;
    const sub1 = await req(`/api/wisaa/assessments/join/${rCode}/submit`, {method: 'POST', cookie: restrictedStudent.cookie, data: {studentName: 'طالب مقيد', answers: {[qId]: 'a'}}});
    assert.equal(sub1.status, 201);
    assert.equal(sub1.body.earned, null, 'restricted exam must hide earned score');
    assert.equal(sub1.body.items[0].isCorrect, null, 'restricted exam must hide per-item isCorrect');
    const sub2 = await req(`/api/wisaa/assessments/join/${rCode}/submit`, {method: 'POST', cookie: restrictedStudent.cookie, data: {studentName: 'طالب مقيد', answers: {[qId]: 'b'}}});
    assert.equal(sub2.status, 201, 'a committed bound session returns its previous receipt');
    assert.equal(sub2.body.replayed, true);
    assert.equal(sub2.body.submissionId, sub1.body.submissionId, 'retry must not create a new attempt');
    assert.equal(sub2.body.earned, null, 'replayed restricted receipt must keep the grade hidden');
    const persisted = await db.prepare('SELECT COUNT(*) n, MAX(earned) earned FROM wisaa_assessment_submissions WHERE assessment_id=?').bind(restAsm.body.assessment.id).first();
    assert.equal(persisted.n, 1); assert.equal(persisted.earned, 1, 'changed retry answer must not overwrite the original result');

    // R3-10: Offline-synced writing_draft is reachable via GET /api/wisaa/writing/drafts by authenticated teacher
    const offW = await req('/api/wisaa/offline/sync', {method: 'POST', session: T1, data: {items: [
      {clientSyncId: 'off_wdr_r3_01', scopeId: 'personal:' + T1.id, ownerId: T1.id, kind: 'writing_draft', payload: {lang: 'ar', promptTitle: 'مسودة مزامنة', stage: 'draft', currentText: 'كتابة حُفظت بلا اتصال ثم أُرسلت للخادم.'}},
    ]}});
    assert.equal(offW.status, 200);
    const wId = offW.body.results[0].result.id;
    const listW = await req('/api/wisaa/writing/drafts', {session: T1});
    assert.equal(listW.status, 200);
    assert.ok(listW.body.drafts.some(d => d.id === wId), 'offline-synced writing draft must be reachable by teacher');

    // R3-11: classroom_access.expires_at = 0 resolves to 'free' (aiDailyLimit = 3), NOT 'expired'
    const FREE0 = await teacher('free_zero', {grantAccess: true, accessExpiresAt: 0});
    const ent0 = await req('/api/wisaa/entitlements', {session: FREE0});
    assert.equal(ent0.status, 200);
    assert.equal(ent0.body.entitlements.tier, 'free');
    assert.equal(ent0.body.entitlements.aiDailyLimit, 3);
  });

  if (includePrivateAdapter) await check('R3-FIX-12 private-review adapter binds Wisaa cookies to user_key & revokes on logout', async () => {
    const privCode = await fs.readFile(path.join(root, 'dist/server/index.js'), 'utf8');
    const privMf = new Miniflare({
      modules: [{type:'ESModule',path:'private.js',contents:privCode}], compatibilityDate: '2026-05-22', compatibilityFlags: ['nodejs_compat'], cf: false, telemetry: {enabled: false},
      d1Databases: {DB: 'wisaa-priv-r3-12'}, d1Persist: false, outboundService: async () => new Response('', {status: 503}),
      serviceBindings: {ASSETS: async () => new Response('', {status: 404})}, bindings: {NAFS_REVIEW81_PRIVATE: '1'},
    });
    try {
      const pdb = await privMf.getD1Database('DB');
      for (const mig of (await fs.readdir(path.join(root, 'drizzle'))).filter(name=>/^[0-9]{4}_.*[.]sql$/.test(name)).sort()) {
        await applySql(pdb, await fs.readFile(path.join(root, 'drizzle', mig), 'utf8'));
      }
      const pOrig = 'https://priv-r3.test';
      const userA = {'oai-authenticated-user-id': 'uid-A', 'oai-authenticated-user-email': 'a@example.test', 'oai-authenticated-user-full-name': 'User A', Origin: pOrig, 'Sec-Fetch-Site': 'same-origin'};
      const userB = {'oai-authenticated-user-id': 'uid-B', 'oai-authenticated-user-email': 'b@example.test', 'oai-authenticated-user-full-name': 'User B', Origin: pOrig, 'Sec-Fetch-Site': 'same-origin'};
      const stA = await privMf.dispatchFetch(pOrig + '/api/wisaa/learn/start', {method: 'POST', headers: {...userA, 'Content-Type': 'application/json'}, body: '{}'});
      assert.equal(stA.status, 200);
      const ckA = stA.headers.getSetCookie().find(c => c.startsWith('__Host-review81_wisaa_learner=')).split(';')[0];
      // User B replaying User A's cookie MUST be rejected (401 learner_session_required)
      const qB = await privMf.dispatchFetch(pOrig + '/api/wisaa/learn/queue', {headers: {...userB, Cookie: ckA}});
      assert.equal(qB.status, 401, 'cross-user replay of private-review Wisaa learner cookie must be rejected');
      // User A logs out -> server revokes token hash so even replaying ckA as User A fails (401)
      const ctxA = await (await privMf.dispatchFetch(pOrig + '/review-context', {headers: userA})).json();
      const loA = await privMf.dispatchFetch(pOrig + '/api/classroom/logout', {method: 'POST', headers: {...userA, 'X-CSRF-Token': ctxA.csrf, Cookie: ckA}});
      assert.equal(loA.status, 200);
      const qAfterLogout = await privMf.dispatchFetch(pOrig + '/api/wisaa/learn/queue', {headers: {...userA, Cookie: ckA}});
      assert.equal(qAfterLogout.status, 401, 'logged-out Wisaa learner cookie must be server-revoked');

      // Also verify __Host-review81_wisaa_guardian user_key binding + server-side logout revocation!
      const ctxA2 = await (await privMf.dispatchFetch(pOrig + '/review-context', {headers: userA})).json();
      const linkRes = await privMf.dispatchFetch(pOrig + '/api/wisaa/family/links', {
        method: 'POST', headers: {...userA, 'X-CSRF-Token': ctxA2.csrf, 'Content-Type': 'application/json'},
        body: JSON.stringify({studentName: 'سالم المعاينة', studentRef: 'PRIV-1', relationshipConfirmed: true}),
      });
      assert.equal(linkRes.status, 201);
      const {pairingCode} = await linkRes.json();
      const claimRes = await privMf.dispatchFetch(pOrig + '/api/wisaa/family/claim', {
        method: 'POST', headers: {...userA, 'Content-Type': 'application/json'},
        body: JSON.stringify({code: pairingCode}),
      });
      assert.equal(claimRes.status, 201);
      const gCkA = claimRes.headers.getSetCookie().find(c => c.startsWith('__Host-review81_wisaa_guardian=')).split(';')[0];
      const digA = await privMf.dispatchFetch(pOrig + '/api/wisaa/family/digest', {headers: {...userA, Cookie: gCkA}});
      assert.equal(digA.status, 200);
      const digB = await privMf.dispatchFetch(pOrig + '/api/wisaa/family/digest', {headers: {...userB, Cookie: gCkA}});
      assert.equal(digB.status, 401, 'cross-user replay of private-review Wisaa guardian cookie must be rejected');
      const loA2 = await privMf.dispatchFetch(pOrig + '/api/classroom/logout', {method: 'POST', headers: {...userA, 'X-CSRF-Token': ctxA2.csrf, Cookie: gCkA}});
      assert.equal(loA2.status, 200);
      const digAfterLogout = await privMf.dispatchFetch(pOrig + '/api/wisaa/family/digest', {headers: {...userA, Cookie: gCkA}});
      assert.equal(digAfterLogout.status, 401, 'logged-out Wisaa guardian cookie must be server-revoked');
    } finally {
      await privMf.dispose();
    }
  });
  else results.push({name: 'R3-FIX-12 private-review adapter', ok: null, skipped: true, reason: 'Canonical target excludes the separate private Sites adapter. Build that target and run with --include-private-adapter to execute this check.'});

  await check('COM-11 closed-loop /wisaa/exam + submissions list + manual rubric grading w/ audit + cohort intervention + L1/L2', async () => {
    // 1. /wisaa/exam page loads cleanly
    const examPage = await mf.dispatchFetch(origin + '/wisaa/exam');
    assert.equal(examPage.status, 200);
    const examHtml = await examPage.text();
    assert.ok(examHtml.includes('data-wisaa-page="exam"'));

    // 2. Create mixed assessment (auto MCQ + manual essay + composite reading_comprehension with auto + manual subQ) owned by teacher T4S in school scope
    const T4 = await teacher('t4_com11');
    const T5 = await teacher('t5_com11');
    await db.prepare('INSERT INTO nafs_school_members VALUES(?,?,?,?,?,?)').bind(T4.id, schoolId, 'teacher', 1, Date.now(), 0).run();
    await db.prepare('INSERT INTO nafs_school_members VALUES(?,?,?,?,?,?)').bind(T5.id, schoolId, 'teacher', 1, Date.now(), 0).run();
    const T4S = {...T4, school: schoolId};
    const T5S = {...T5, school: schoolId};

    const mixed = await req('/api/wisaa/assessments', {
      method: 'POST',
      session: T4S,
      data: {
        title: 'اختبار مغلق الحلقة (آلي ومقالي)',
        status: 'assigned',
        formCount: 2,
        questions: [
          {id: 'q_auto_1', type: 'mcq', stem: 'ناتج 3 × 5؟', skillId: 'multiplication', points: 2, options: [{id: 'o1', text: '15'}, {id: 'o2', text: '12'}], answerKey: 'o1'},
          {id: 'q_essay_1', type: 'essay', stem: 'اشرح خطوات حل المعادلة الخطية.', skillId: 'linear_eq_explain', points: 4, rubric: [{criterion: 'صحة الخطوات', max: 4}]},
          {
            id: 'q_comp_1',
            type: 'reading_comprehension',
            stem: 'اقرأ النص ثم أجب:',
            passage: 'الرياضيات لغة العلوم وتساعد على التفكير المنطقي.',
            skillId: 'reading_math',
            points: 4,
            subQuestions: [
              {id: 'sq1', type: 'mcq', stem: 'الرياضيات تساعد على؟', points: 2, options: [{id: 'a', text: 'التفكير المنطقي'}, {id: 'b', text: 'النوم'}], answerKey: 'a'},
              {id: 'sq2', type: 'essay', stem: 'اكتب مثالًا من واقعك.', points: 2, rubric: [{criterion: 'ارتباط المثال', max: 2}]},
            ],
            answerKey: {sq1: 'a', sq2: null},
          },
        ],
      },
    });
    assert.equal(mixed.status, 201, JSON.stringify(mixed.body));
    const asmId = mixed.body.assessment.id;
    const shareCode = mixed.body.assessment.shareCode;

    // 3. Student joins & submits via share code (wrong MCQ, written essay, right sq1 + written sq2)
    const student = await startStudent(shareCode, {studentName: 'سالم المتدرب', studentRef: '3A-14'});
    const joined = await req(`/api/wisaa/assessments/join/${shareCode}`, {cookie: student.cookie});
    assert.equal(joined.status, 200);
    const subRes = await req(`/api/wisaa/assessments/join/${shareCode}/submit`, {
      method: 'POST', cookie: student.cookie,
      data: {
        studentName: 'سالم المتدرب',
        studentRef: '3A-14',
        formCode: joined.body.selectedForm.formCode,
        answers: {
          q_auto_1: 'o2',
          q_essay_1: 'نطرح الثابت من الطرفين ثم نقسم على معامل المتغير.',
          q_comp_1: {sq1: 'a', sq2: 'حساب تكلفة المشتريات والمقارنة بين العروض.'},
        },
      },
    });
    assert.equal(subRes.status, 201, JSON.stringify(subRes.body));
    assert.equal(subRes.body.pendingManualCount, 2);
    assert.equal(subRes.body.autoGradedPoints, 2);
    assert.equal(subRes.body.earned, null, 'submission with pending manual items must not have final earned score yet');
    const subId = subRes.body.submissionId;

    // 4. Horizontal isolation: T5S (peer teacher in same school) cannot list T4S's assessment or submissions or grade them
    const t5List = await req('/api/wisaa/assessments', {session: T5S});
    assert.equal(t5List.status, 200);
    assert.ok(!t5List.body.assessments.some(a => a.id === asmId), 'peer teacher in same school must not list colleague saved assessment');
    const t5Subs = await req(`/api/wisaa/assessments/${asmId}/submissions`, {session: T5S});
    assert.equal(t5Subs.status, 404, 'peer teacher in same school must get 404 on colleague submissions');
    const t5Grade = await req(`/api/wisaa/assessments/${asmId}/submissions/${subId}/grade`, {
      method: 'POST', session: T5S, data: {questionId: 'q_essay_1', earnedPoints: 3, reason: 'محاولة تلاعب'},
    });
    assert.equal(t5Grade.status, 404, 'peer teacher in same school must get 404 on colleague manual grading');

    // 5. Owner (T4S) & School Director (T1S) can view submissions; pending manual submission is marked 'grading', NEVER 0
    const subs1 = await req(`/api/wisaa/assessments/${asmId}/submissions`, {session: T4S});
    assert.equal(subs1.status, 200, JSON.stringify(subs1.body));
    assert.equal(subs1.body.totalSubmissions, 1);
    assert.equal(subs1.body.pendingManualSubmissionsCount, 1);
    assert.equal(subs1.body.cohortSummary.counts.grading, 1);
    assert.equal(subs1.body.cohortSummary.counts.graded, 0);
    const dirSubs = await req(`/api/wisaa/assessments/${asmId}/submissions`, {session: T1S});
    assert.equal(dirSubs.status, 200, 'school director should be allowed to inspect school assessment submissions');

    // 6. Manual grading validation guards (empty reason, score > max, whitespace/array score, auto-graded item rejected)
    const badReason = await req(`/api/wisaa/assessments/${asmId}/submissions/${subId}/grade`, {
      method: 'POST', session: T4S, data: {questionId: 'q_essay_1', earnedPoints: 3, reason: 'ا'},
    });
    assert.equal(badReason.status, 400);
    for (const badScore of ['', '   ', [], [3], null, true]) {
      const badRes = await req(`/api/wisaa/assessments/${asmId}/submissions/${subId}/grade`, {
        method: 'POST', session: T4S, data: {questionId: 'q_essay_1', earnedPoints: badScore, reason: 'اختبار رفض قيمة غير رقمية'},
      });
      assert.equal(badRes.status, 422, `must reject non-numeric/empty manual score ${JSON.stringify(badScore)}`);
    }
    const overMax = await req(`/api/wisaa/assessments/${asmId}/submissions/${subId}/grade`, {
      method: 'POST', session: T4S, data: {questionId: 'q_essay_1', earnedPoints: 5, reason: 'أعلى من الدرجة العظمى'},
    });
    assert.equal(overMax.status, 422);
    const gradeAuto = await req(`/api/wisaa/assessments/${asmId}/submissions/${subId}/grade`, {
      method: 'POST', session: T4S, data: {questionId: 'q_auto_1', earnedPoints: 2, reason: 'محاولة تغيير آلي'},
    });
    assert.equal(gradeAuto.status, 422);

    // 6b. Omitted manual essay + omitted composite manual sub-question must stay pending (NEVER silently 0!)
    const omittedStudent = await startStudent(shareCode, {studentName: 'خالد بدون إجابة مقالية'});
    const omittedSub = await req(`/api/wisaa/assessments/join/${shareCode}/submit`, {
      method: 'POST', cookie: omittedStudent.cookie,
      data: {
        studentName: 'خالد بدون إجابة مقالية',
        formCode: joined.body.selectedForm.formCode,
        answers: {q_auto_1: 'o1', q_essay_1: '', q_comp_1: {sq1: 'a', sq2: ''}},
      },
    });
    assert.equal(omittedSub.status, 201);
    assert.equal(omittedSub.body.pendingManualCount, 2, 'omitted essay + omitted composite essay must stay pending manual');
    const omSubId = omittedSub.body.submissionId;
    const omList = await req(`/api/wisaa/assessments/${asmId}/submissions`, {session: T4S});
    const omRow = omList.body.submissions.find(s => s.id === omSubId);
    assert.equal(omRow.items.find(i => i.questionId === 'q_essay_1').needsManualGrade, true);
    assert.equal(omRow.items.find(i => i.questionId === 'q_comp_1').subResults.find(sr => sr.subQuestionId === 'sq2').needsManualGrade, true);
    // Grading ONLY q_essay_1 must leave omitted sq2 still pending (pendingManualCount === 1, NOT auto-finalized to 0!)
    const partialOm = await req(`/api/wisaa/assessments/${asmId}/submissions/${omSubId}/grade`, {
      method: 'POST', session: T4S, data: {questionId: 'q_essay_1', earnedPoints: 0, reason: 'الطالب ترك السؤال المقالي فارغًا'},
    });
    assert.equal(partialOm.status, 200);
    assert.equal(partialOm.body.submission.pendingManualCount, 1, 'omitted sq2 must stay pending until teacher grades it');
    assert.equal(partialOm.body.submission.earned, null);

    // 6c. Composite-only assessment (omitted parent points): defaultMax sums subQuestions (4, not 2) so 2/4 is 0% mastery, not 100%!
    const compOnly = await req('/api/wisaa/assessments', {
      method: 'POST',
      session: T4S,
      data: {
        title: 'اختبار مركّب لفحص الدرجة العظمى',
        status: 'assigned',
        formCount: 1,
        questions: [
          {
            id: 'rc_max_1', type: 'reading_comprehension', stem: 'اقرأ النص الأول ثم أجب عن السؤالين.', passage: 'الماء عنصر أساسي للحياة على سطح الأرض.',
            subQuestions: [
              {id: 'a', type: 'mcq', stem: 'هل الماء أساسي للحياة؟', points: 1, options: [{id: 'o1', text: 'نعم'}, {id: 'o2', text: 'لا'}], answerKey: 'o1'},
              {id: 'b', type: 'mcq', stem: 'أين يوجد الماء في النص؟', points: 1, options: [{id: 'o1', text: 'على سطح الأرض'}, {id: 'o2', text: 'لا شيء'}], answerKey: 'o1'},
            ],
            answerKey: {a: 'o1', b: 'o1'},
          },
          {
            id: 'rc_max_2', type: 'reading_comprehension', stem: 'اقرأ النص الثاني ثم أجب عن السؤالين.', passage: 'النباتات تنتج الأكسجين عبر عملية البناء الضوئي.',
            subQuestions: [
              {id: 'a', type: 'mcq', stem: 'ماذا تنتج النباتات؟', points: 1, options: [{id: 'o1', text: 'الأكسجين'}, {id: 'o2', text: 'الحديد'}], answerKey: 'o1'},
              {id: 'b', type: 'mcq', stem: 'ما اسم العملية؟', points: 1, options: [{id: 'o1', text: 'البناء الضوئي'}, {id: 'o2', text: 'الانصهار'}], answerKey: 'o1'},
            ],
            answerKey: {a: 'o1', b: 'o1'},
          },
        ],
      },
    });
    assert.equal(compOnly.status, 201);
    const compCode = compOnly.body.assessment.shareCode;
    const compositeStudent = await startStudent(compCode, {studentName: 'طالب مركب'});
    const compositeSubmission = await req(`/api/wisaa/assessments/join/${compCode}/submit`, {
      method: 'POST', cookie: compositeStudent.cookie,
      data: {studentName: 'طالب مركب', answers: {rc_max_1: {a: 'o1', b: 'o1'}, rc_max_2: {a: 'o2', b: 'o2'}}},
    });
    assert.equal(compositeSubmission.status, 201, JSON.stringify(compositeSubmission.body));
    const compSubs = await req(`/api/wisaa/assessments/${compOnly.body.assessment.id}/submissions`, {session: T4S});
    assert.equal(compSubs.status, 200);
    assert.equal(compSubs.body.assessment.maxPoints, 4, 'composite defaultMax must sum subQuestions (4), not parent item count (2)');
    assert.equal(compSubs.body.cohortSummary.stats.masteryRatePercent, 0, '2/4 (50%) must NOT report 100% mastery');
    assert.equal(compSubs.body.supportStudents.length, 1);

    // 7. Apply valid manual rubric grades for BOTH essay + composite manual subQuestion
    const graded = await req(`/api/wisaa/assessments/${asmId}/submissions/${subId}/grade`, {
      method: 'POST',
      session: T4S,
      data: {
        itemScores: [
          {questionId: 'q_essay_1', earnedPoints: 2, reason: 'ذكر الطرح والقسمة لكن دون مثال عددي'},
          {questionId: 'q_comp_1', subQuestionId: 'sq2', earnedPoints: 1.5, reason: 'مثال واقعي مناسب ويحتاج توضيح العملية'},
        ],
      },
    });
    assert.equal(graded.status, 200, JSON.stringify(graded.body));
    assert.equal(graded.body.submission.pendingManualCount, 0);
    assert.equal(graded.body.submission.earned, 5.5); // 2 (auto sq1) + 2 (essay) + 1.5 (sq2) out of 10
    assert.equal(graded.body.submission.maxPoints, 10);
    assert.equal(graded.body.submission.percent, 55);
    assert.equal(graded.body.submission.auditTrail.length, 2);

    // 8. Re-list submissions -> student now in supportStudents (<60%) with missed skill 'multiplication' -> feed connect-intervention
    const subs2 = await req(`/api/wisaa/assessments/${asmId}/submissions`, {session: T4S});
    assert.equal(subs2.status, 200);
    assert.equal(subs2.body.pendingManualSubmissionsCount, 1); // omSubId still has omitted sq2 pending!
    assert.equal(subs2.body.gradedSubmissionsCount, 1);
    assert.equal(subs2.body.supportStudents.length, 1);
    assert.ok(subs2.body.supportStudents[0].weaknessSkills.includes('multiplication'));
    const bundle = await req('/api/wisaa/analytics/connect-intervention', {
      method: 'POST', session: T4S, data: {...subs2.body.interventionPayload, operationId: 'complete_graded_1'},
    });
    assert.equal(bundle.status, 201, JSON.stringify(bundle.body));
    assert.ok(bundle.body.plan.id && bundle.body.report.id);
    assert.ok(bundle.body.report.sections[0].body.includes('قيد التصحيح اليدوي: 1'), 'locked report metrics must surface grading count');

    // 9. L1: Admin republishing flagged library item resets flagsCount to 0
    const libItem = await req('/api/wisaa/library', {
      method: 'POST', session: T1, data: {title: 'مورد لاختبار إعادة النشر', kind: 'form', provenance: syntheticLibraryProvenance, payload: {description: 'نص نظيف', questions: [syntheticLibraryQuestion]}},
    });
    assert.equal(libItem.status, 201);
    const libId = libItem.body.item.id;
    const reqPub = await req(`/api/wisaa/library/${libId}/publish`, {method: 'POST', session: T1, data: {visibility: 'community'}});
    assert.equal(reqPub.status, 200);
    const admPub = await req(`/api/wisaa/library/${libId}/publish`, {method: 'POST', session: ADM, data: {visibility: 'community', reviewStatus: 'published', review: syntheticVersionReview(reqPub.body.item.version)}});
    assert.equal(admPub.status, 200);
    const fl = await req(`/api/wisaa/library/${libId}/flag`, {method: 'POST', session: T4, data: {reason: 'بلاغ تجريبي للمراجعة'}});
    assert.equal(fl.status, 200);
    assert.equal(fl.body.item.flagsCount, 1);
    const repub = await req(`/api/wisaa/library/${libId}/publish`, {method: 'POST', session: ADM, data: {visibility: 'community', reviewStatus: 'published', review: syntheticVersionReview(fl.body.item.version)}});
    assert.equal(repub.status, 200);
    assert.equal(repub.body.item.flagsCount, 0, 'L1: admin republishing must reset flags_count to 0');

    // 10. L2: Forms export short-circuits cleanly when reading_comprehension subQuestions exceed 300 total items
    const manySubQs = Array.from({length: 10}, (_, i) => ({
      id: `rc_${i}`,
      type: 'reading_comprehension',
      stem: `نص ${i}`,
      passage: 'فقرة قصيرة',
      subQuestions: Array.from({length: 35}, (_, j) => ({id: `s_${j}`, type: 'mcq', stem: `فرعي ${j}`, options: [{id: 'a', text: '1'}, {id: 'b', text: '2'}], answerKey: 'a'})),
    }));
    const bigForms = await req('/api/wisaa/forms/export-package', {method: 'POST', data: {title: 'كبير جدًا', questions: manySubQs}});
    assert.equal(bigForms.status, 422);
    assert.equal(bigForms.body.error, 'forms_export_too_large');
  });
} finally {
  await mf.dispose();
}

const passed = results.filter(r => r.ok === true).length;
const skipped = results.filter(r => r.skipped);
const failed = results.filter(r => r.ok === false).length;
console.log(JSON.stringify({suite: 'wisaa-complete-phase2', target: includePrivateAdapter ? 'canonical-and-private-adapter' : 'canonical', total: results.length, executedCount: results.length - skipped.length, passed, failed, skippedCount: skipped.length, skipped}));
if (failed) process.exit(1);
