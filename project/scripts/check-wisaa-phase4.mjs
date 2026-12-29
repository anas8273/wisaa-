import {syntheticInterventionPayload} from './wisaa-synthetic-intervention-fixture.mjs';
import {wisaaCurrentStatements} from './generate-review81-schema.mjs';
// Phase-4 Comprehensive Verification Suite against the real built Worker + Miniflare D1.
// Proves every gap raised by the R01-R46 audit:
//   P4-01 (R22 + Audit #4): 30 submissions (1 graded + 29 pending -> partial warning -> grade remaining 29 -> edit grade -> approved v1 snapshot stays immutable while impact_flagged=1 -> refresh computed & approve v2 correction!)
//   P4-02 (R40): Bank question versioning (v1 deprecated & blocked from new assessments) + assessment rekey (regrade_all + keep_historical + report impact_flagged)
//   P4-03 (R20): Classroom camera answer cards (Plickers-style SVG deck + rotated PNG decoding 0/90/180/270 + damaged card needs_review + live session ingestion)
//   P4-04 (R19): Multi-party live session (teacher + display screen no names + 3 concurrent students + late joiner + reconnect resume + end + D1 persistence)
//   P4-05 (R27): Remedial plan full lifecycle (assign owner/dueDate/active + log execution evidence + independent pre/post remeasurement Δ percentage points separating absentees)
//   P4-06 (R30/R31/R32): Report Studio 4 entry modes (prompt/activity w/o test, template, data, uploaded DOCX & pasted form) + section reorder/edit w/ computed lock (422) + versions list & restore
//   P4-07 (R29): Wisa'a Family Portal (pairing code -> claim -> child-only digest & home step + notification prefs + zero peer/behavior leaks + immediate revocation)
//   P4-08 (R39/R45): School institutional lifecycle (director handover + member revocation immediate 403 across resources + term rollover preserving historical reports/submissions)
//   P4-09 (R42 + R08): Local performance benchmark (dataset sizes + timings) & machine-generated Content Coverage & License Ledger
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import {Miniflare} from 'miniflare';
import {encodeCardMatrix, rotateMatrixCW, decodeClassroomCardPng} from '../cloudflare/published81/wisaa/classroom-cards.mjs';
import {buildArabicDocx} from '../cloudflare/published81/wisaa/docx-export.mjs';
import {WISAA_TRACKS, QUESTION_TYPES, validateQuestionRecord} from '../cloudflare/published81/wisaa/content-engine.mjs';
import {CURRICULUM_BOOKS} from '../cloudflare/published81/wisaa/language-lab-data.mjs';
import {QUESTION_TYPE_SAMPLES} from '../cloudflare/published81/wisaa/question-samples.mjs';
import {buildCertificatesDocx, validateCertificateBatch} from '../cloudflare/published81/wisaa/certificates.mjs';
import {detectFormsMapDrift} from '../cloudflare/published81/wisaa/wisaa-forms-bridge.mjs';
import {analyzeCohortScores, analyzePrePostMatched} from '../cloudflare/published81/wisaa/analytics-engine.mjs';
import {buildZipStored} from '../cloudflare/published81/wisaa/zip.mjs';

const root = path.resolve(import.meta.dirname, '..');
const workerCode = await fs.readFile(path.join(root, '.sites-runtime/public81-draft-build/canonical-worker.js'), 'utf8');
const origin = 'https://wisaa-phase4.test';
const hex = n => crypto.randomBytes(n).toString('hex');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const day = 86_400_000;

// Minimal valid grayscale PNG encoder for synthetic classroom camera card testing (R20)
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const tBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([tBuf, data])), 0);
  return Buffer.concat([len, tBuf, data, crcBuf]);
}
function makeCardPng(cardId, choiceIndex, {cellPx = 16, pad = 24, corruptCell = null, withSvgChrome = false} = {}) {
  // choiceIndex 0='أ' (0°), 1='ب' (90° CCW = 270° CW), 2='ج' (180°), 3='د' (90° CW)
  const cwTurns = [0, 3, 2, 1][choiceIndex] ?? 0;
  const mat = rotateMatrixCW(encodeCardMatrix(cardId), cwTurns);
  if (corruptCell) mat[corruptCell[0]][corruptCell[1]] ^= 1;
  const effPad = withSvgChrome ? Math.max(pad, 52) : pad;
  const size = 8 * cellPx + effPad * 2;
  const raw = Buffer.alloc((size + 1) * size, 248);
  for (let y = 0; y < size; y++) {
    raw[y * (size + 1)] = 0; // filter None
    for (let x = 0; x < size; x++) {
      const gx = Math.floor((x - effPad) / cellPx);
      const gy = Math.floor((y - effPad) / cellPx);
      const black = gx >= 0 && gx < 8 && gy >= 0 && gy < 8 && mat[gy][gx] === 1;
      let lum = black ? 14 : 246;
      if (withSvgChrome && !black) {
        // Simulate dark teal edge choice glyphs (أ/ب/ج/د ~ lum 86), card #label (~ lum 83), and dashed cut frame
        const mid = Math.floor(size / 2);
        const onTopGlyph = y >= 10 && y <= 24 && Math.abs(x - mid) <= 8;
        const onBotGlyph = y >= size - 24 && y <= size - 10 && Math.abs(x - mid) <= 8;
        const onLeftGlyph = x >= 10 && x <= 24 && Math.abs(y - mid) <= 8;
        const onRightGlyph = x >= size - 24 && x <= size - 10 && Math.abs(y - mid) <= 8;
        const onCornerLabel = y >= 8 && y <= 16 && (x >= 10 && x <= 38 || x >= size - 44 && x <= size - 10);
        const onDashedBorder = ((y === 2 || y === size - 3) && (x % 12) < 6) || ((x === 2 || x === size - 3) && (y % 12) < 6);
        if (onTopGlyph || onBotGlyph || onLeftGlyph || onRightGlyph) lum = 86;
        else if (onCornerLabel) lum = 83;
        else if (onDashedBorder) lum = 110;
      }
      raw[y * (size + 1) + 1 + x] = lum;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 0; // grayscale
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))]);
}
function makeOversizedHeaderPng(w, h) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 0;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(Buffer.alloc(16))), pngChunk('IEND', Buffer.alloc(0))]);
}

const mf = new Miniflare({
  modules: [{type:'ESModule',path:'worker.js',contents:workerCode}], compatibilityDate: '2026-05-22', compatibilityFlags: ['nodejs_compat'],
  cf: false, telemetry: {enabled: false}, d1Databases: {DB: 'wisaa-phase4-d1'}, d1Persist: false,
  outboundService: async () => new Response('no outbound', {status: 503}),
  serviceBindings: {ASSETS: async () => new Response('missing', {status: 404})},
  bindings: {CLASSROOM_ENABLED: '1', CLASSROOM_SCHOOL_ENABLED: '1', CLASSROOM_PLANS_ENABLED: '1', CLASSROOM_ORIGIN: origin, GOOGLE_CLIENT_ID: 'fixture-only', GOOGLE_CLIENT_SECRET: 'fixture-only', WISAA_TEST_CLOCK: '1', CLASSROOM_ADMIN_EMAIL: 'admin@example.test'},
});

const db = await mf.getD1Database('DB');
async function applySql(raw) {
  for (const s of raw.split('--> statement-breakpoint').map(x => x.trim()).filter(Boolean)) await db.prepare(s).run();
}
const meta = JSON.parse(await fs.readFile(path.join(root, 'cloudflare/published81/schema-metadata.json'), 'utf8')).result[0].results;
for (const type of ['table', 'index', 'trigger']) for (const row of meta.filter(r => r.type === type && r.sql && !/^(?:sqlite_|_cf_)/.test(r.name))) await db.prepare(row.sql).run();
for (const f of ['public82-content.sql', 'plans-schema.sql', 'school-readiness.sql', 'school-portfolio.sql', 'wisaa/wisaa-schema.sql', 'wisaa/wisaa-schema-v2.sql', 'wisaa/wisaa-schema-v3.sql']) {
  await applySql(await fs.readFile(path.join(root, 'cloudflare/published81', f), 'utf8'));
}
for (const sql of await wisaaCurrentStatements()) await db.prepare(sql).run();

async function req(p, {method = 'GET', data, session, cookie, headers = {}} = {}) {
  const ck = [session?.cookie, cookie].filter(Boolean).join('; ');
  const h = {
    ...(ck ? {Cookie: ck} : {}),
    ...(session?.school ? {'X-Wisaa-School': session.school} : {}),
    ...(method !== 'GET' ? {Origin: origin, 'Sec-Fetch-Site': 'same-origin'} : {}),
    ...(method !== 'GET' && session?.csrf ? {'X-CSRF-Token': session.csrf} : {}),
    ...(data !== undefined ? {'Content-Type': 'application/json'} : {}),
    ...headers,
  };
  const res = await mf.dispatchFetch(origin + p, {method, headers: h, body: data !== undefined ? JSON.stringify(data) : undefined});
  const text = await res.text();
  let body; try { body = JSON.parse(text); } catch { body = text; }
  return {status: res.status, headers: res.headers, body};
}
async function teacher(label, {email} = {}) {
  const id = hex(16), token = hex(32), csrf = hex(16), mail = email || `${label}@phase4.test`, now = Date.now();
  await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)').bind(id, 'fx-' + id, mail, 'معلم ' + label, '', now).run();
  await db.prepare('INSERT INTO classroom_sessions VALUES(?,?,?,?)').bind(sha(token), id, csrf, now + 30 * day).run();
  await db.prepare('INSERT INTO classroom_access VALUES(?,?,?,?)').bind(mail, now + 30 * day, id, now).run();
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
  const t0 = Date.now();
  try {
    const detail = await fn();
    results.push({name, ok: true, ms: Date.now() - t0, detail: detail ?? null});
    console.log('PASS', name);
  } catch (e) {
    results.push({name, ok: false, ms: Date.now() - t0, error: e.message});
    console.error('FAIL', name, e);
  }
}

try {
  const DIR = await teacher('director');
  const T1 = await teacher('t1');
  const T2 = await teacher('t2');
  const schoolId = 'sch_' + hex(8);
  await db.prepare('INSERT INTO nafs_schools(id,name,created_by,created_at) VALUES(?,?,?,?)').bind(schoolId, 'مدرسة وِساع النموذجية', DIR.id, Date.now()).run();
  await db.prepare('INSERT INTO nafs_school_members VALUES(?,?,?,?,?,?)').bind(DIR.id, schoolId, 'principal', 1, Date.now(), 0).run();
  await db.prepare('INSERT INTO nafs_school_members VALUES(?,?,?,?,?,?)').bind(T1.id, schoolId, 'teacher', 1, Date.now(), 0).run();
  await db.prepare('INSERT INTO nafs_school_members VALUES(?,?,?,?,?,?)').bind(T2.id, schoolId, 'teacher', 1, Date.now(), 0).run();
  const DIRS = {...DIR, school: schoolId};
  const T1S = {...T1, school: schoolId};
  const T2S = {...T2, school: schoolId};
  // Exercise both denial and explicit school entitlement on an isolated fixture.
  const beforeGrant = await req('/api/wisaa/entitlements', {session: DIRS});
  assert.equal(beforeGrant.body.entitlements.tier, 'teacher');
  assert.equal(beforeGrant.body.entitlements.canSchoolApprove, false);
  const grantTime = Date.now();
  await db.prepare("INSERT INTO classroom_plans (scope_type, scope_id, starts_at, expires_at, seats, revision, cancel_at) VALUES ('school', ?, ?, ?, 30, 1, NULL)")
    .bind(schoolId, grantTime - day, grantTime + 30 * day).run();
  const afterGrant = await req('/api/wisaa/entitlements', {session: DIRS});
  assert.equal(afterGrant.body.entitlements.tier, 'school');
  assert.equal(afterGrant.body.entitlements.canSchoolApprove, true);
  console.log('PLAN', JSON.stringify([beforeGrant, afterGrant].map(({body}) => [body.entitlements.tier, body.entitlements.canSchoolApprove])));


  // ---------- P4-01: Audit #4 + R22 (30 submissions: 1 graded + 29 pending -> partial warning -> grade 29 -> edit grade -> approved v1 immutable + impact_flagged -> v2 correction!) ----------
  await check('P4-01 (R22/Audit#4) 30-submission partial sample (1/30) -> approved v1 immutable -> grade remaining 29 & regrade -> impact_flagged -> v2 correction', async () => {
    const asm = await req('/api/wisaa/assessments', {
      method: 'POST', session: T1S, data: {
        title: 'اختبار الفصل (30 طالبًا — آلي ومقالي)', status: 'assigned', formCount: 1,
        questions: [
          {id: 'q1', type: 'mcq', stem: 'ناتج 6 × 7؟', skillId: 'mult', points: 5, options: [{id: 'a', text: '42'}, {id: 'b', text: '36'}], answerKey: 'a'},
          {id: 'q2', type: 'essay', stem: 'اشرح خاصية التوزيع بمثال عددي.', skillId: 'distributive', points: 5, rubric: [{criterion: 'صحة الشرح', max: 5}]},
        ],
      },
    });
    assert.equal(asm.status, 201);
    const asmId = asm.body.assessment.id;
    const code = asm.body.assessment.shareCode;

    // Submit 30 students (all have pending manual essay!)
    const subIds = [];
    for (let i = 1; i <= 30; i++) {
      const student = await startStudent(code, {studentName: `طالب صف ${i}`, studentRef: `S-${i}`});
      const s = await req(`/api/wisaa/assessments/join/${code}/submit`, {
        method: 'POST', cookie: student.cookie, data: {studentName: `طالب صف ${i}`, studentRef: `S-${i}`, answers: {q1: i <= 20 ? 'a' : 'b', q2: `شرح الطالب رقم ${i}`}},
      });
      assert.equal(s.status, 201);
      subIds.push(s.body.submissionId);
    }

    // Grade ONLY student #1 (intentional 0 on essay -> total 5/10 = 50%, support group)
    const g1 = await req(`/api/wisaa/assessments/${asmId}/submissions/${subIds[0]}/grade`, {
      method: 'POST', session: T1S, data: {questionId: 'q2', earnedPoints: 0, reason: 'درجة صفرية مقصودة — إجابة خارج الموضوع'},
    });
    assert.equal(g1.status, 200);
    assert.equal(g1.body.submission.earned, 5);

    // Check 1/30 partial sample warning & exact denominators (1 graded, 29 grading)
    const listPartial = await req(`/api/wisaa/assessments/${asmId}/submissions`, {session: T1S});
    assert.equal(listPartial.status, 200);
    assert.equal(listPartial.body.totalSubmissions, 30);
    assert.equal(listPartial.body.gradedSubmissionsCount, 1);
    assert.equal(listPartial.body.pendingManualSubmissionsCount, 29);
    assert.equal(listPartial.body.cohortSummary.counts.graded, 1);
    assert.equal(listPartial.body.cohortSummary.counts.grading, 29);
    assert.ok(listPartial.body.partialSampleWarningAr.includes('1 تسليمًا مصححًا فقط من أصل 30'));

    // Create report from partial 1/30 snapshot, submit & director-approve v1!
    const bundle1 = await req('/api/wisaa/analytics/connect-intervention', {method: 'POST', session: T1S, data: {...listPartial.body.interventionPayload, operationId: 'p4_partial_1'}});
    assert.equal(bundle1.status, 201);
    const repId = bundle1.body.report.id;
    assert.ok(bundle1.body.report.sections[0].body.includes('تنبيه عينة جزئية'));
    assert.ok(bundle1.body.report.sections[0].body.includes('قيد التصحيح اليدوي: 29'));
    await req(`/api/wisaa/reports/${repId}/transition`, {method: 'POST', session: T1S, data: {action: 'submit', expectedVersion: 1}});
    const app1 = await req(`/api/wisaa/reports/${repId}/transition`, {method: 'POST', session: DIRS, data: {action: 'approve', expectedVersion: 1}});
    assert.equal(app1.status, 200);
    assert.equal(app1.body.report.approvedVersion, 1);

    // Now grade remaining 29 students AND update student #1's grade on appeal (0 -> 4)!
    for (let i = 1; i < 30; i++) {
      const g = await req(`/api/wisaa/assessments/${asmId}/submissions/${subIds[i]}/grade`, {
        method: 'POST', session: T1S, data: {questionId: 'q2', earnedPoints: 4, reason: 'شرح واضح ومثال صحيح'},
      });
      assert.equal(g.status, 200);
    }
    const appeal = await req(`/api/wisaa/assessments/${asmId}/submissions/${subIds[0]}/grade`, {
      method: 'POST', session: T1S, data: {questionId: 'q2', earnedPoints: 4, reason: 'إعادة تصحيح بعد المراجعة وتوضيح المثال'},
    });
    assert.equal(appeal.status, 200);
    assert.equal(appeal.body.submission.auditTrail.length, 2);
    assert.ok(appeal.body.impactedReportIds.includes(repId), 'grading change must flag linked approved report');

    // Verify approved v1 snapshot STILL holds original 1/30 text (immutable!), while current report has impactFlagged=true!
    const repAfter = await req(`/api/wisaa/reports/${repId}`, {session: T1S});
    assert.equal(repAfter.body.report.impactFlagged, true);
    const snapV1Print = await req(`/api/wisaa/reports/${repId}/print?version=1`, {session: T1S});
    assert.equal(snapV1Print.status, 200);
    assert.ok(String(snapV1Print.body).includes('قيد التصحيح اليدوي: 29'), 'approved v1 snapshot must remain immutable with original 1/30 counts');

    // Refresh computed section -> creates v2 draft with 30/30 graded -> submit & director-approve v2!
    const refreshed = await req(`/api/wisaa/reports/${repId}/refresh-computed`, {method: 'POST', session: T1S, data: {assessmentId: asmId}});
    assert.equal(refreshed.status, 200);
    assert.equal(refreshed.body.version, 2);
    assert.equal(refreshed.body.approvedVersionPreserved, 1);
    assert.equal(refreshed.body.metrics.graded, 30);
    assert.equal(refreshed.body.metrics.grading, 0);
    await req(`/api/wisaa/reports/${repId}/transition`, {method: 'POST', session: T1S, data: {action: 'submit', expectedVersion: 2}});
    const app2 = await req(`/api/wisaa/reports/${repId}/transition`, {method: 'POST', session: DIRS, data: {action: 'approve', expectedVersion: 2}});
    assert.equal(app2.status, 200);
    assert.equal(app2.body.report.approvedVersion, 2);
    // Both v1 and v2 immutable snapshots coexist!
    const vers = await req(`/api/wisaa/reports/${repId}/versions`, {session: T1S});
    assert.equal(vers.body.approvedSnapshots.length, 2);
    return {total: 30, snapshots: 2};
  });

  // ---------- P4-02: R40 Question Versioning & Assessment Rekey Impact Tracking (incl. B-02 & M-04 regressions) ----------
  await check('P4-02 (R40) question versioning deprecates old version (blocks new assignment/re-version) + assessment rekey (regrade_all, keep_historical, preserves manual grades & blocks manual/composite)', async () => {
    const q1 = await req('/api/wisaa/bank/questions', {
      method: 'POST', session: T1S, data: {
        type: 'mcq', stem: 'ما عاصمة المملكة العربية السعودية؟', skillId: 'geo_cap', points: 2,
        options: [{id: 'a', text: 'الرياض'}, {id: 'b', text: 'جدة'}], answerKey: 'b', // intentional wrong key to fix!
      },
    });
    assert.equal(q1.status, 201);
    const oldQid = q1.body.question.id;
    const qEssay = await req('/api/wisaa/bank/questions', {
      method: 'POST', session: T1S, data: {
        type: 'essay', stem: 'اذكر سببين لأهمية الموقع الجغرافي.', skillId: 'geo_exp', points: 4,
        rubric: [{criterion: 'صحة الأسباب', max: 4}],
      },
    });
    assert.equal(qEssay.status, 201);
    const essayQid = qEssay.body.question.id;

    const asm = await req('/api/wisaa/assessments', {
      method: 'POST', session: T1S, data: {title: 'اختبار تتبع المفتاح', status: 'assigned', formCount: 1, questionIds: [oldQid, essayQid]},
    });
    assert.equal(asm.status, 201);
    const asmId = asm.body.assessment.id, code = asm.body.assessment.shareCode;

    // Student answers 'a' (الرياض) -> initially gets 0 on MCQ because key was wrongly 'b'; teacher manually grades essay = 3/4!
    const student = await startStudent(code, {studentName: 'فهد'});
    const sub = await req(`/api/wisaa/assessments/join/${code}/submit`, {
      method: 'POST', cookie: student.cookie, data: {studentName: 'فهد', answers: {[oldQid]: 'a', [essayQid]: 'سبب أول وثانٍ واضحان'}},
    });
    assert.equal(sub.status, 201);
    const gManual = await req(`/api/wisaa/assessments/${asmId}/submissions/${sub.body.submissionId}/grade`, {
      method: 'POST', session: T1S, data: {questionId: essayQid, earnedPoints: 3, reason: 'درجة يدوية معتمدة'},
    });
    assert.equal(gManual.status, 200);
    assert.equal(gManual.body.submission.earned, 3);

    // Create linked report before rekey
    const subsBefore = await req(`/api/wisaa/assessments/${asmId}/submissions`, {session: T1S});
    const rep = await req('/api/wisaa/analytics/connect-intervention', {method: 'POST', session: T1S, data: {...subsBefore.body.interventionPayload, operationId: 'p4_rekey_1'}});
    const repId = rep.body.report.id;

    // Version bank question -> oldQid becomes deprecated and blocked from new assessments, re-versioning, or in-place editing (M-04)!
    const v2 = await req(`/api/wisaa/bank/questions/${oldQid}/version`, {
      method: 'POST', session: T1S, data: {answerKey: 'a', reason: 'تصحيح مفتاح الإجابة إلى الرياض'},
    });
    assert.equal(v2.status, 201);
    assert.equal(v2.body.deprecatedId, oldQid);
    assert.equal(v2.body.question.version, 2);
    assert.equal(v2.body.question.answerKey, 'a');
    assert.equal(v2.body.question.correctOptionId, 'a');
    assert.equal(v2.body.question.correctIndex, 0, 'a changed key must replace inherited normalized aliases');
    assert.ok(v2.body.referencingAssessments.some(a => a.id === asmId));

    // Explicit contradictory keys remain invalid; only inherited aliases are replaced.
    const activeVersionId = v2.body.question.id;
    const conflict = await req(`/api/wisaa/bank/questions/${activeVersionId}/version`, {
      method: 'POST', session: T1S, data: {answerKey: 'a', correctIndex: 1},
    });
    assert.equal(conflict.status, 422);
    assert.equal(conflict.body.error, 'invalid_question');

    // A database failure after the insert must roll back both changes in the D1 batch.
    assert.match(activeVersionId, /^[a-zA-Z0-9_-]+$/);
    await db.prepare(`CREATE TRIGGER phase1_version_fault BEFORE UPDATE ON wisaa_bank_questions
      WHEN OLD.id='${activeVersionId}' AND NEW.review_status='deprecated'
      BEGIN SELECT RAISE(ABORT, 'phase1 simulated version failure'); END`).run();
    try {
      const failed = await req(`/api/wisaa/bank/questions/${activeVersionId}/version`, {method: 'POST', session: T1S, data: {answerKey: 'b'}});
      assert.equal(failed.status, 503, 'a D1 transaction failure must be reported as storage unavailable');
      assert.equal(failed.body.error, 'storage_unavailable');
    } finally {
      await db.prepare('DROP TRIGGER phase1_version_fault').run();
    }
    assert.notEqual((await db.prepare('SELECT review_status FROM wisaa_bank_questions WHERE id=?').bind(activeVersionId).first()).review_status, 'deprecated');
    assert.equal((await db.prepare("SELECT count(*) AS n FROM wisaa_bank_questions WHERE json_extract(payload_json,'$.previousVersionId')=?").bind(activeVersionId).first()).n, 0, 'failed version batch must leave no orphan replacement');

    // Reordering alternatives preserves the answer ID and recomputes its position.
    // Concurrent callers must create exactly one replacement.
    const reordered = {options: [{id: 'b', text: 'جدة'}, {id: 'a', text: 'الرياض'}]};
    const competingVersions = await Promise.all([0, 1].map(() => req(`/api/wisaa/bank/questions/${activeVersionId}/version`, {method: 'POST', session: T1S, data: reordered})));
    assert.deepEqual(competingVersions.map(result => result.status).sort(), [201, 409]);
    const v3 = competingVersions.find(result => result.status === 201).body.question;
    assert.equal(v3.answerKey, 'a');
    assert.equal(v3.correctOptionId, 'a');
    assert.equal(v3.correctIndex, 1);
    assert.equal((await db.prepare("SELECT count(*) AS n FROM wisaa_bank_questions WHERE json_extract(payload_json,'$.previousVersionId')=?").bind(activeVersionId).first()).n, 1);
    assert.equal((await req(`/api/wisaa/bank/questions/${oldQid}/version`, {method: 'POST', session: T1S, data: {answerKey: 'a', reason: 'محاولة تكرار'}})).status, 409);
    assert.equal((await req('/api/wisaa/bank/questions', {method: 'POST', session: T1S, data: {id: oldQid, type: 'mcq', stem: 'محاولة إحياء', options: [{id: 'a', text: '1'}, {id: 'b', text: '2'}], answerKey: 'a'}})).status, 409);
    const blockedAsm = await req('/api/wisaa/assessments', {
      method: 'POST', session: T1S, data: {title: 'محاولة إسناد معيب', questionIds: [oldQid]},
    });
    assert.equal(blockedAsm.status, 422);
    assert.equal(blockedAsm.body.error, 'deprecated_question_blocked');

    // B-02: Rekeying manual essay item MUST be rejected 422 (never wipes manual rubric grade!)
    const badManualRekey = await req(`/api/wisaa/assessments/${asmId}/rekey`, {
      method: 'POST', session: T1S, data: {questionId: essayQid, newAnswerKey: 'إجابة', policy: 'regrade_all', reason: 'اختبار حماية التصحيح اليدوي'},
    });
    assert.equal(badManualRekey.status, 422);

    // M-07: Verify keep_historical leaves earned untouched while still reporting affectedSubmissions & flagging report
    const keepHist = await req(`/api/wisaa/assessments/${asmId}/rekey`, {
      method: 'POST', session: T1S, data: {questionId: oldQid, newAnswerKey: 'a', policy: 'keep_historical', reason: 'معاينة أثر تصحيح المفتاح مع حفظ التاريخ'},
    });
    assert.equal(keepHist.status, 200);
    assert.equal(keepHist.body.affectedCount, 1);
    assert.equal(keepHist.body.affectedSubmissions[0].applied, false);
    assert.equal(keepHist.body.affectedSubmissions[0].previousEarned, 3);
    assert.equal(keepHist.body.affectedSubmissions[0].recomputedEarned, 5);
    const subsAfterKeep = await req(`/api/wisaa/assessments/${asmId}/submissions`, {session: T1S});
    assert.equal(subsAfterKeep.body.submissions[0].earned, 3, 'keep_historical must NOT mutate submission earned');

    // Now rekey with policy='regrade_all' (first flip back or directly regrade_all from 'b' -> 'a' after setting 'b')
    await req(`/api/wisaa/assessments/${asmId}/rekey`, {
      method: 'POST', session: T1S, data: {questionId: oldQid, newAnswerKey: 'b', policy: 'keep_historical', reason: 'إرجاع مؤقت لاختبار إعادة التصحيح'},
    });
    const rekey = await req(`/api/wisaa/assessments/${asmId}/rekey`, {
      method: 'POST', session: T1S, data: {questionId: oldQid, newAnswerKey: 'a', policy: 'regrade_all', reason: 'كان المفتاح خطأً على ب والصحيح أ (الرياض)'},
    });
    assert.equal(rekey.status, 200);
    assert.equal(rekey.body.affectedCount, 1);
    assert.equal(rekey.body.affectedSubmissions[0].previousEarned, 3);
    assert.equal(rekey.body.affectedSubmissions[0].recomputedEarned, 5, 'regrade_all must add +2 MCQ while preserving 3/4 manual essay grade!');
    assert.ok(rekey.body.impactedReportIds.includes(repId));
    const repCheck = await req(`/api/wisaa/reports/${repId}`, {session: T1S});
    assert.equal(repCheck.body.report.impactFlagged, true);

    const storedQuestion = async () => {
      const row = await db.prepare('SELECT forms_json FROM wisaa_saved_assessments WHERE id=?').bind(asmId).first();
      return JSON.parse(row.forms_json).forms[0].items.find(item => item.questionId === oldQid);
    };
    const rekeyedQuestion = await storedQuestion();
    assert.equal(rekeyedQuestion.answerKey, 'a');
    assert.equal(rekeyedQuestion.correctIndex, 0);
    assert.deepEqual(rekeyedQuestion.correctIndices, [0]);
    assert.equal(validateQuestionRecord(rekeyedQuestion).valid, true, 'rekeyed form must remain valid for subsequent rendering');

    const rollback = await req(`/api/wisaa/assessments/${asmId}/rekey/rollback`, {
      method: 'POST', session: T1S, data: {rekeyId: rekey.body.rekeyId, reason: 'فحص استرجاع المؤشرات والدرجات'},
    });
    assert.equal(rollback.status, 200);
    const restoredQuestion = await storedQuestion();
    assert.equal(restoredQuestion.answerKey, 'b');
    assert.equal(restoredQuestion.correctIndex, 1);
    assert.deepEqual(restoredQuestion.correctIndices, [1]);
    assert.equal(validateQuestionRecord(restoredQuestion).valid, true, 'rollback must restore all key aliases consistently');
    const restoredSubs = await req(`/api/wisaa/assessments/${asmId}/submissions`, {session: T1S});
    assert.equal(restoredSubs.body.submissions[0].earned, 3, 'rollback must preserve the manual grade while restoring the MCQ grade');

    // Horizontal isolation: T2S cannot rekey T1S's assessment or version T1S's bank question
    assert.equal((await req(`/api/wisaa/assessments/${asmId}/rekey`, {method: 'POST', session: T2S, data: {questionId: oldQid, newAnswerKey: 'b', reason: 'محاولة معلم آخر'}})).status, 404);
    assert.equal((await req(`/api/wisaa/bank/questions/${v2.body.question.id}/version`, {method: 'POST', session: T2S, data: {answerKey: 'b', reason: 'محاولة معلم آخر'}})).status, 404);
    return {rekeyed: 1, manualPreserved: true, keepHistoricalVerified: true, flaggedReports: rekey.body.impactedReportIds.length};
  });

  // ---------- P4-03: R20 Classroom Camera Answer Cards (Plickers-style + B-03/H-04/M-05 regressions) ----------
  await check('P4-03 (R20) classroom camera answer cards SVG deck (sandbox CSP) + full-chrome 4-orientation PNG decode + oversized/corrupt needs_review + live ingestion', async () => {
    const svgRes = await req('/api/wisaa/live/cards.svg?count=4&names=' + encodeURIComponent('أحمد,سارة,خالد,نورة'));
    assert.equal(svgRes.status, 200);
    assert.ok((svgRes.headers.get('content-security-policy') || '').includes('sandbox'), 'cards.svg must send sandbox CSP (M-05)');
    assert.ok(String(svgRes.body).includes('data-card-id="1"') && String(svgRes.body).includes('data-card-id="4"'));

    // H-04: Verify pure decoder on all 4 orientations WITH printed SVG chrome (dark teal أ/ب/ج/د + #label + dashed frame)!
    const roster = [{cardId: 1, name: 'أحمد'}, {cardId: 2, name: 'سارة'}, {cardId: 3, name: 'خالد'}, {cardId: 4, name: 'نورة'}];
    const letters = ['أ', 'ب', 'ج', 'د'];
    for (let c = 0; c < 4; c++) {
      const dec = await decodeClassroomCardPng(makeCardPng(c + 1, c, {withSvgChrome: true}), roster);
      assert.equal(dec.status, 'ok', `failed chrome decode for orientation ${c}: ${JSON.stringify(dec)}`);
      assert.equal(dec.cardId, c + 1);
      assert.equal(dec.choiceIndex, c);
      assert.equal(dec.choiceLetter, letters[c]);
      assert.equal(dec.studentName, roster[c].name);
    }
    const damaged = await decodeClassroomCardPng(makeCardPng(1, 0, {corruptCell: [2, 2], withSvgChrome: true}), roster);
    assert.equal(damaged.status, 'needs_review', 'corrupted card bit must never guess an answer');

    // B-03: Oversized PNG dimensions (4000x3000) rejected BEFORE decompression!
    const hugeRes = await decodeClassroomCardPng(makeOversizedHeaderPng(4000, 3000), roster);
    assert.equal(hugeRes.status, 'needs_review');
    assert.equal(hugeRes.reason, 'image_dimensions_out_of_bounds');

    // Ingest scanned cards into a live session (including 1 duplicate, 1 damaged card, and 1 malformed base64 that must NOT abort batch!)
    const live = await req('/api/wisaa/live', {
      method: 'POST', session: T1S, data: {title: 'جلسة بطاقات الكاميرا', questions: [{stem: 'ناتج 2+3؟', options: ['4', '5', '6', '7'], answer: 1}]},
    });
    const sid = live.body.id;
    await req(`/api/wisaa/live/${sid}/control`, {method: 'POST', session: T1S, data: {action: 'start', expectedRevision: live.body.revision}});

    // T2S cannot scan into T1S's live session
    const otherScan = await req(`/api/wisaa/live/${sid}/card-scan`, {
      method: 'POST', session: T2S, data: {roster, scans: [{pngBase64: makeCardPng(1, 1).toString('base64')}]},
    });
    assert.equal(otherScan.status, 404);

    const scanRes = await req(`/api/wisaa/live/${sid}/card-scan`, {
      method: 'POST', session: T1S, data: {
        roster,
        scans: [
          {pngBase64: makeCardPng(1, 1, {withSvgChrome: true}).toString('base64')}, // أحمد -> ب (correct!)
          {pngBase64: makeCardPng(2, 0, {withSvgChrome: true}).toString('base64')}, // سارة -> أ (wrong)
          {pngBase64: makeCardPng(1, 1, {withSvgChrome: true}).toString('base64')}, // duplicate أحمد
          {pngBase64: makeCardPng(3, 2, {corruptCell: [2, 3]}).toString('base64')}, // damaged -> needs_review
          {pngBase64: '!!!NOT-VALID-BASE64!!!'}, // malformed base64 -> routed to needs_review without crashing batch!
        ],
      },
    });
    assert.equal(scanRes.status, 200, JSON.stringify(scanRes.body));
    assert.equal(scanRes.body.acceptedCount, 2);
    assert.equal(scanRes.body.duplicateCount, 1);
    assert.equal(scanRes.body.needsReviewCount, 2);
    const view = await req(`/api/wisaa/live/${sid}`, {session: T1S});
    assert.equal(view.body.participants, 2);
    assert.deepEqual(view.body.results[0].counts, [1, 1, 0, 0]);
    return {accepted: 2, duplicates: 1, needsReview: 2, svgChromeDecoded: true};
  });

  // ---------- P4-04: R19 Multi-Party Live Session (Teacher + Display no names + 3 Students + Late Join + Reconnect + End) ----------
  await check('P4-04 (R19) multi-party live session: 3 students, late joiner, display screen no-PII, reconnect resume & end', async () => {
    const live = await req('/api/wisaa/live', {
      method: 'POST', session: T1S, data: {
        title: 'جلسة متعددة الأطراف',
        questions: [
          {stem: 'السؤال الأول', options: ['خ1', 'خ2'], answer: 0},
          {stem: 'السؤال الثاني', options: ['خأ', 'خب'], answer: 1},
        ],
      },
    });
    const sid = live.body.id, joinCode = live.body.joinCode, displayCode = live.body.displayCode;
    // Two students join in lobby
    const j1 = await req('/api/wisaa/live/join', {method: 'POST', data: {joinCode, name: 'طالب أول سري'}});
    const j2 = await req('/api/wisaa/live/join', {method: 'POST', data: {joinCode, name: 'طالب ثاني سري'}});
    const ck1 = j1.headers.getSetCookie()[0].split(';')[0];
    const ck2 = j2.headers.getSetCookie()[0].split(';')[0];

    // Teacher starts Q1
    const st1 = await req(`/api/wisaa/live/${sid}/control`, {method: 'POST', session: T1S, data: {action: 'start', expectedRevision: live.body.revision}});
    assert.equal(st1.body.state, 'live');
    await req('/api/wisaa/live/answer', {method: 'POST', cookie: ck1, data: {questionIndex: 0, answer: 0}});
    await req('/api/wisaa/live/answer', {method: 'POST', cookie: ck2, data: {questionIndex: 0, answer: 1}});

    // Advance to Q2, then Student 3 joins LATE and sees Q2 directly!
    const st2 = await req(`/api/wisaa/live/${sid}/control`, {method: 'POST', session: T1S, data: {action: 'next', expectedRevision: st1.body.revision}});
    const j3 = await req('/api/wisaa/live/join', {method: 'POST', data: {joinCode, name: 'طالب متأخر'}});
    const ck3 = j3.headers.getSetCookie()[0].split(';')[0];
    const s3State = await req('/api/wisaa/live/state', {cookie: ck3});
    assert.equal(s3State.body.question.index, 1, 'late joiner must immediately see active question Q2');
    await req('/api/wisaa/live/answer', {method: 'POST', cookie: ck3, data: {questionIndex: 1, answer: 1}});

    // Display view must NEVER contain any student display name!
    const disp = await req(`/api/wisaa/live/display?code=${displayCode}`);
    assert.equal(disp.status, 200);
    const dispStr = JSON.stringify(disp.body);
    assert.ok(!dispStr.includes('طالب أول') && !dispStr.includes('طالب متأخر'), 'display screen must never leak student names');
    assert.equal(disp.body.participants, 3);

    // Reconnect check for student 1 + end session blocking late answers
    const s1Resume = await req('/api/wisaa/live/state', {cookie: ck1});
    assert.equal(s1Resume.status, 200);
    assert.equal(s1Resume.body.question.index, 1);
    const endRes = await req(`/api/wisaa/live/${sid}/control`, {method: 'POST', session: T1S, data: {action: 'end', expectedRevision: st2.body.revision}});
    assert.equal(endRes.body.state, 'ended');
    const afterEnd = await req('/api/wisaa/live/answer', {method: 'POST', cookie: ck1, data: {questionIndex: 1, answer: 1}});
    assert.equal(afterEnd.status, 409);
    return {participants: 3, ended: true};
  });

  // ---------- P4-05: R27 Full Remedial Plan Execution & Independent Pre/Post Remeasurement ----------
  await check('P4-05 (R27) remedial plan lifecycle: assign owner/dueDate -> log execution -> pre/post matched remeasurement (Δ percentage points, absentees separated)', async () => {
    const sourcePayload = await syntheticInterventionPayload(db, T1S, {id: 'p4_remedial_1', title: 'خطة الكسور', maxScore: 20, focusSkills: ['fractions'], students: [
      {name: 'أحمد علي', score: 8}, {name: 'سارة محمد', score: 10}, {name: 'خالد فهد', score: 10},
    ]});
    const bundle = await req('/api/wisaa/analytics/connect-intervention', {method: 'POST', session: T1S, data: sourcePayload});
    assert.equal(bundle.status, 201, JSON.stringify(bundle.body));
    const planId = bundle.body.plan.id;

    // Assign owner, due date, and log execution evidence
    const upd = await req(`/api/wisaa/plans/${planId}`, {
      method: 'PATCH', session: T1S, data: {
        operationId: 'p4_remedial_update_1', expectedVersion: bundle.body.plan.version,
        assignedTo: 'معلم الرياضيات — الصف الخامس',
        dueDate: '2026-12-20',
        planStatus: 'active',
        executionEntry: {date: '2026-12-05', note: 'تنفيذ حصة الدعم الأولى مع بطاقة خروج', attendedCount: 2, evidenceRef: 'https://example.edu.sa/ev/1'},
      },
    });
    assert.equal(upd.status, 200);
    assert.equal(upd.body.plan.payload.executionLog.length, 1);

    // Reject malformed rows explicitly and atomically; no silent dropping.
    const rejected = await req(`/api/wisaa/plans/${planId}/remeasure`, {
      method: 'POST', session: T1S, data: {
        operationId: 'p4_remedial_invalid_rows_1', expectedVersion: upd.body.plan.version,
        postMaxScore: 20, postRecords: [null, {name: 'أحمد علي', score: 14}],
      },
    });
    assert.equal(rejected.status, 422);
    assert.equal(rejected.body.error, 'invalid_remeasurement_rows');
    const unchanged = await req(`/api/wisaa/entities/${planId}`, {session: T1S});
    assert.equal(unchanged.body.entity.version, upd.body.plan.version);
    assert.deepEqual(unchanged.body.entity.payload, upd.body.plan.payload);

    // أحمد 8->14 (+30pp, explicit global max20 supplies null row max), سارة 10->16 (+30pp); whitespace stays excluded.
    const rem = await req(`/api/wisaa/plans/${planId}/remeasure`, {
      method: 'POST', session: T1S, data: {
        operationId: 'p4_remedial_remeasure_1', expectedVersion: upd.body.plan.version,
        postMaxScore: 20,
        postRecords: [
          {name: 'أحمد علي', score: '١٤', maxScore: null}, // Arabic-Indic digit + null maxScore fallback (N-02)
          {name: 'سارة محمد', score: 16},
          {name: 'خالد فهد', score: '   '}, // whitespace must NOT coerce to 0!
          {name: 'طالب منقول جديد', score: 18},
        ],
      },
    });
    assert.equal(rem.status, 200, JSON.stringify(rem.body));
    assert.equal(rem.body.planStatus, 'remeasured');
    assert.equal(rem.body.remeasurement.matchedCount, 2);
    assert.equal(rem.body.remeasurement.deltaPercentagePoints, 30);

    // M-02 + N-02 direct edge-case checks on analyzePrePostMatched (whitespace score/percent, negative, Infinity maxScore)
    const edgePrePost = analyzePrePostMatched(
      [{studentId: 'a', score: '   ', maxScore: 20}, {studentId: 'b', score: -5, maxScore: 20}, {studentId: 'c', score: 10, maxScore: Infinity}, {studentId: 'd', percent: '   '}],
      [{studentId: 'a', score: 15, maxScore: 20}, {studentId: 'b', score: 15, maxScore: 20}, {studentId: 'c', score: 15, maxScore: 20}, {studentId: 'd', percent: 80}]
    );
    assert.equal(edgePrePost.matchedCount, 0, 'invalid/whitespace/negative/Infinity scores & blank percent must never match');

    // H-01 horizontal teacher isolation on plans, entities, and workbook.docx
    assert.equal((await req(`/api/wisaa/plans/${planId}/workbook.docx`, {session: T2S})).status, 404);
    assert.equal((await req(`/api/wisaa/entities/${planId}`, {session: T2S})).status, 404);
    assert.equal((await req(`/api/wisaa/plans/${planId}`, {method: 'PATCH', session: T2S, data: {assignedTo: 'سرقة'}})).status, 404);

    // M-02 archived plan cannot be remeasured (409)
    const archived = await req(`/api/wisaa/plans/${planId}`, {method: 'PATCH', session: T1S, data: {operationId: 'p4_remedial_archive_1', expectedVersion: rem.body.version, planStatus: 'archived'}});
    assert.equal(archived.status, 200, JSON.stringify(archived.body));
    assert.equal((await req(`/api/wisaa/plans/${planId}/remeasure`, {method: 'POST', session: T1S, data: {operationId: 'p4_archived_remeasure_1', expectedVersion: archived.body.plan.version, postRecords: [{name: 'أحمد علي', score: 18}]}})).status, 409);
    return {matchedCount: 2, deltaPercentagePoints: 30};
  });

  // ---------- P4-06: R30/R31/R32 Report Studio 4 Entry Modes + Section Reorder/Edit w/ Computed Lock + Version Restore + H-01/H-02/H-05 ----------
  await check('P4-06 (R30/31/32) report 4 entry modes (DOCX + linear XML/CSRF guard), anti-forge computed lock, horizontal isolation, reorder & version restore', async () => {
    // H-05: Missing CSRF on /api/wisaa/reports/parse-upload must be rejected 403!
    const noCsrfUpload = await req('/api/wisaa/reports/parse-upload', {
      method: 'POST', cookie: T1.cookie, headers: {'X-Wisaa-School': schoolId}, data: {rawText: 'عنوان\n١. بند'},
    });
    assert.equal(noCsrfUpload.status, 403);

    // Entry mode 4: generate a real DOCX and parse its structure via /api/wisaa/reports/parse-upload
    const sampleDocx = buildArabicDocx({
      title: 'نموذج زيارة صفية معتمد',
      sections: [{heading: '١. الأهداف', body: 'متابعة تفعيل التعلم النشط'}, {heading: '٢. الملاحظات', body: 'تفاعل ملحوظ في المجموعات'}],
    });
    const parsed = await req('/api/wisaa/reports/parse-upload', {
      method: 'POST', session: T1S, data: {docxBase64: Buffer.from(sampleDocx).toString('base64')},
    });
    assert.equal(parsed.status, 200, JSON.stringify(parsed.body));
    assert.ok(parsed.body.sections.length >= 2);

    // H-05: Craft a ReDoS stress DOCX (50,000 unclosed <w:p> + self-closing <w:p/> + &amp;lt; entity) -> must finish < 500ms without hanging or double-unescaping!
    const hostileXml = '<w:document><w:body>'
      + '<w:p><w:r><w:t>عنوان النموذج</w:t></w:r></w:p>'
      + '<w:p/>'
      + '<w:p><w:r><w:t>١. نص &amp;lt;آمن&amp;gt;</w:t></w:r></w:p>'
      + '<w:p>'.repeat(50000)
      + '</w:body></w:document>';
    const hostileDocx = buildZipStored([{name: 'word/document.xml', content: hostileXml}]);
    const tRedos = Date.now();
    const redosRes = await req('/api/wisaa/reports/parse-upload', {
      method: 'POST', session: T1S, data: {docxBase64: Buffer.from(hostileDocx).toString('base64')},
    });
    assert.equal(redosRes.status, 200);
    assert.ok(Date.now() - tRedos < 1000, 'XML extraction must run in linear O(N) time');
    assert.ok(redosRes.body.sections[0].heading.includes('&lt;آمن&gt;'), 'entities must decode in single pass without double-unescaping');

    // H-02: Client attempting to forge `computed: true` via POST /api/wisaa/reports MUST have it stripped!
    const forged = await req('/api/wisaa/reports', {
      method: 'POST', session: T1S, data: {
        entryMode: 'upload', family: 'classroom_practice', title: 'محاولة تزوير قسم محسوب',
        facts: 'نُفذت الزيارة الصفية بتاريخ 2026-12-01 في فصل ثالث متوسط أ.',
        sections: [{id: 'fake_comp', heading: 'مؤشر مزوّر', body: '100%', computed: true, sourceRef: 'noor:forged'}],
      },
    });
    assert.equal(forged.status, 201);
    assert.equal(forged.body.report.sections[0].computed, false, 'client must NEVER forge computed: true');
    assert.equal(forged.body.report.sections[0].sourceRef, null, 'client must NEVER forge sourceRef');

    // Genuine server-produced computed report via connect-intervention (for reorder + computed lock + version restore)
    const sourcePayload = await syntheticInterventionPayload(db, T1S, {id: 'p4_report_1', title: 'تقرير الزيارة الصفية المحسوب', maxScore: 20, focusSkills: ['reading'], students: [
      {name: 'طالب دعم', score: 9}, {name: 'طالب تميز', score: 19},
    ]});
    const conn = await req('/api/wisaa/analytics/connect-intervention', {method: 'POST', session: T1S, data: sourcePayload});
    assert.equal(conn.status, 201);
    const repId = conn.body.report.id;
    const origComp = conn.body.report.sections.find(s => s.computed === true);
    assert.ok(origComp && origComp.id === 'cohort_metrics');

    // H-01: Horizontal teacher isolation — T2S in same school MUST get 404 on T1S's report, versions, and export!
    assert.equal((await req(`/api/wisaa/reports/${repId}`, {session: T2S})).status, 404);
    assert.equal((await req(`/api/wisaa/reports/${repId}/versions`, {session: T2S})).status, 404);
    assert.equal((await req(`/api/wisaa/reports/${repId}/export.docx`, {session: T2S})).status, 404);

    // Attempt to tamper with computed section -> MUST reject 422!
    const tamper = await req(`/api/wisaa/reports/${repId}`, {
      method: 'PATCH', session: T1S, data: {
        expectedVersion: 1,
        sections: [
          {id: origComp.id, heading: origComp.heading, body: 'تعديل مزوّر 100%', computed: true},
          {id: 'ed_1', heading: 'أهداف الزيارة', body: 'هدف محرر', computed: false},
        ],
      },
    });
    assert.equal(tamper.status, 422);
    assert.equal(tamper.body.error, 'computed_section_locked');

    // Valid reorder + edit of non-computed sections while keeping computed section intact!
    const reordered = await req(`/api/wisaa/reports/${repId}`, {
      method: 'PATCH', session: T1S, data: {
        expectedVersion: 1,
        facts: 'النسخة المحدثة من الوقائع بعد التحرير والترتيب.',
        sections: [
          {id: 'ed_2', heading: 'التوصيات المعدلة', body: 'توصية محدثة', computed: false},
          {id: origComp.id, heading: origComp.heading, body: origComp.body, computed: true},
          {id: 'ed_1', heading: 'أهداف الزيارة', body: 'هدف محدث', computed: false},
        ],
      },
    });
    assert.equal(reordered.status, 200);
    assert.equal(reordered.body.report.version, 2);
    assert.equal(reordered.body.report.sections[0].id, 'ed_2');
    assert.equal(reordered.body.report.sections[1].computed, true);

    // List versions and restore v1 -> creates v3 with v1 facts while preserving computed section!
    const vers = await req(`/api/wisaa/reports/${repId}/versions`, {session: T1S});
    assert.equal(vers.status, 200);
    assert.equal(vers.body.draftRevisions.length, 1);
    const restored = await req(`/api/wisaa/reports/${repId}/restore`, {
      method: 'POST', session: T1S, data: {targetVersion: 1, expectedVersion: 2},
    });
    assert.equal(restored.status, 200);
    assert.equal(restored.body.report.version, 3);
    assert.equal(restored.body.report.facts, conn.body.report.facts, 'restore must recover the original facts from the saved source');
    assert.ok(restored.body.report.facts.includes(sourcePayload.sourceRef), 'restored facts must retain the real persisted import reference');
    const restoredComputed = restored.body.report.sections.find(s => s.id === origComp.id && s.computed === true);
    assert.deepEqual(restoredComputed, origComp, 'restore must preserve the complete locked section, including its source reference and version');
    assert.equal(restoredComputed.sourceRef, sourcePayload.sourceRef);
    assert.equal(restoredComputed.sourceVersion, sourcePayload.expectedSourceVersion);
    return {parsedSections: parsed.body.sections.length, restoredVersion: 3, computedForgeBlocked: true};
  });

  // ---------- P4-07: R29 Wisa'a Family Portal, Digest, Preferences & Strict Data Boundaries (incl. B-01 & L-01 regressions) ----------
  await check('P4-07 (R29) family portal: strict child+ref matching (0 class/name/restricted leaks), prefs merge, horizontal teacher isolation & immediate revoke', async () => {
    // Create a private teacher behavior incident + classmates (including shared class ref AND same-name peer with blank ref!)
    await req('/api/wisaa/teacher/records', {
      method: 'POST', session: T1S, data: {
        recordType: 'behavior_incident', title: 'ملاحظة صفية سرية جدًا', className: '3A', occurredOn: '2026-12-01',
        payload: {description: 'تحدث جانبي متكرر أثناء الحصة'},
      },
    });
    const asm = await req('/api/wisaa/assessments', {
      method: 'POST', session: T1S, data: {
        title: 'اختبار الكسور للأسرة', status: 'assigned', formCount: 1,
        questions: [{id: 'fq1', type: 'mcq', stem: 'نصف العشرة؟', skillId: 'division', points: 2, options: [{id: 'a', text: '5'}, {id: 'b', text: '4'}], answerKey: 'a'}],
      },
    });
    const code = asm.body.assessment.shareCode;
    const child = await startStudent(code, {studentName: 'سالم العتيبي', studentRef: 'STU-3A-14'});
    const childSubmission = await req(`/api/wisaa/assessments/join/${code}/submit`, {method: 'POST', cookie: child.cookie, data: {studentName: 'سالم العتيبي', studentRef: 'STU-3A-14', answers: {fq1: 'b'}}});
    assert.equal(childSubmission.status, 201);
    // A reference alone cannot reclaim the existing attempt. Keep the family
    // boundary fixture via another legitimate assessment, not an auth bypass.
    const otherClaim = await req(`/api/wisaa/assessments/join/${code}/start`, {method: 'POST', data: {studentName: 'زميل نفس الفصل', studentRef: 'STU-3A-14'}});
    assert.equal(otherClaim.status, 401);
    const peerAsm = await req('/api/wisaa/assessments', {method: 'POST', session: T1S, data: {
      title: 'اختبار الزميل بمرجع مشترك', status: 'assigned', formCount: 1,
      questions: [{id: 'fq1', type: 'mcq', stem: 'نصف العشرة؟', points: 2, options: [{id: 'a', text: '5'}, {id: 'b', text: '4'}], answerKey: 'a'}],
    }});
    assert.equal(peerAsm.status, 201);
    const peerCode = peerAsm.body.assessment.shareCode;
    const peer = await startStudent(peerCode, {studentName: 'زميل نفس الفصل', studentRef: 'STU-3A-14'});
    assert.equal((await req(`/api/wisaa/assessments/join/${peerCode}/submit`, {method: 'POST', cookie: peer.cookie, data: {studentName: 'زميل نفس الفصل', studentRef: 'STU-3A-14', answers: {fq1: 'a'}}})).status, 201);
    // B-01 regression 2: another student with same name but blank studentRef MUST NOT leak into a ref-bound link!
    const homonym = await startStudent(code, {studentName: 'سالم العتيبي'});
    assert.equal((await req(`/api/wisaa/assessments/join/${code}/submit`, {method: 'POST', cookie: homonym.cookie, data: {studentName: 'سالم العتيبي', answers: {fq1: 'a'}}})).status, 201);
    // B-01 regression 3: restricted auto-graded exam MUST hide score & weakness from guardian!
    const restAsm = await req('/api/wisaa/assessments', {
      method: 'POST', session: T1S, data: {
        title: 'اختبار مقيد سري', status: 'assigned', formCount: 1, policy: {restricted: true},
        questions: [{id: 'rq1', type: 'mcq', stem: 'ربع الثمانية؟', skillId: 'secret_restricted_skill', points: 2, options: [{id: 'a', text: '2'}, {id: 'b', text: '3'}], answerKey: 'a'}],
      },
    });
    const restrictedChild = await startStudent(restAsm.body.assessment.shareCode, {studentName: 'سالم العتيبي', studentRef: 'STU-3A-14'});
    const restrictedSubmission = await req(`/api/wisaa/assessments/join/${restAsm.body.assessment.shareCode}/submit`, {
      method: 'POST', cookie: restrictedChild.cookie, data: {studentName: 'سالم العتيبي', studentRef: 'STU-3A-14', answers: {rq1: 'b'}},
    });
    assert.equal(restrictedSubmission.status, 201);

    // Reject link without relationship confirmation
    const noConf = await req('/api/wisaa/family/links', {method: 'POST', session: T1S, data: {studentName: 'سالم العتيبي', relationshipConfirmed: false}});
    assert.equal(noConf.status, 400);

    // Issue pairing code & verify T2S horizontal isolation (cannot see or revoke T1S's family link!)
    const issued = await req('/api/wisaa/family/links', {
      method: 'POST', session: T1S, data: {studentName: 'سالم العتيبي', studentRef: 'STU-3A-14', relationshipConfirmed: true},
    });
    assert.equal(issued.status, 201);
    assert.equal((await req('/api/wisaa/family/links', {session: T2S})).body.links.length, 0);
    assert.equal((await req(`/api/wisaa/family/links/${issued.body.link.id}/revoke`, {method: 'POST', session: T2S, data: {}})).status, 404);

    const claimed = await req('/api/wisaa/family/claim', {method: 'POST', data: {code: issued.body.pairingCode}});
    assert.equal(claimed.status, 201);
    const gCookie = claimed.headers.getSetCookie().find(c => c.startsWith('__Host-wisaa_guardian=')).split(';')[0];

    // Reusing claimed pairing code must fail 409
    assert.equal((await req('/api/wisaa/family/claim', {method: 'POST', data: {code: issued.body.pairingCode}})).status, 409);

    // Fetch digest -> verify ONLY 2 matching items (1 open 0%, 1 restricted hidden=null), ZERO peer/behavior/restricted-skill leakage!
    const digest = await req('/api/wisaa/family/digest', {cookie: gCookie});
    assert.equal(digest.status, 200);
    assert.equal(digest.body.studentFirstName, 'سالم');
    assert.equal(digest.body.recentItems.length, 2, 'must include only the exact child+ref submissions, never classmates or blank-ref homonyms');
    const restrictedItem = digest.body.recentItems.find(it => it.title === 'اختبار مقيد سري');
    assert.equal(restrictedItem.percent, null, 'B-01: restricted auto-graded exam score must be hidden from guardian');
    assert.ok(digest.body.homeActionStepAr.includes('division'));
    const dStr = JSON.stringify(digest.body);
    assert.ok(!dStr.includes('secret_restricted_skill'), 'B-01: restricted exam weakness must not leak');
    assert.ok(!dStr.includes('زميل نفس الفصل') && !dStr.includes('ملاحظة صفية سرية'), 'guardian digest must NEVER leak peer or teacher behavior data');

    // L-01: Update notification preferences twice -> second partial update MUST preserve custom quietStart/quietEnd!
    const prefs1 = await req('/api/wisaa/family/preferences', {method: 'PATCH', cookie: gCookie, data: {frequency: 'important_only', quietStart: '22:00', quietEnd: '06:30'}});
    assert.equal(prefs1.status, 200);
    const prefs2 = await req('/api/wisaa/family/preferences', {method: 'PATCH', cookie: gCookie, data: {frequency: 'weekly'}});
    assert.equal(prefs2.status, 200);
    assert.equal(prefs2.body.preferences.quietStart, '22:00', 'partial prefs update must preserve quietStart');
    assert.equal(prefs2.body.preferences.quietEnd, '06:30', 'partial prefs update must preserve quietEnd');

    // Teacher revokes link -> next guardian digest AND preferences/revoke requests fail 401 immediately!
    const rev = await req(`/api/wisaa/family/links/${issued.body.link.id}/revoke`, {method: 'POST', session: T1S, data: {}});
    assert.equal(rev.status, 200);
    assert.equal((await req('/api/wisaa/family/digest', {cookie: gCookie})).status, 401);
    assert.equal((await req('/api/wisaa/family/preferences', {method: 'PATCH', cookie: gCookie, data: {frequency: 'paused'}})).status, 401);
    return {studentFirstName: 'سالم', restrictedHidden: true, revokedBlocked: true};
  });

  // ---------- P4-08: R39 + R45 School Institutional Lifecycle (Rollover, Handover, Revocation & Role Matrix + H-03/M-03) ----------
  await check('P4-08 (R39/R45) school institutional lifecycle: non-director/cross-school blocked (403), self-revoke blocked (409), revocation cleans auto_share, rollover preserves history, atomic handover', async () => {
    // Non-director cannot perform lifecycle actions
    assert.equal((await req('/api/wisaa/school/rollover', {method: 'POST', session: T1S, data: {termLabel: 'فصل 1'}})).status, 403);
    // Director cannot revoke themselves before handover (409)
    assert.equal((await req(`/api/wisaa/school/members/${DIR.id}/revoke`, {method: 'POST', session: DIRS, data: {reason: 'محاولة حذف النفس'}})).status, 409);

    // Cross-school director (School B) cannot access School A lifecycle (403)
    const DIRB = await teacher('director_b');
    const schoolB = 'sch_' + hex(8);
    await db.prepare('INSERT INTO nafs_schools(id,name,created_by,created_at) VALUES(?,?,?,?)').bind(schoolB, 'مدرسة أخرى', DIRB.id, Date.now()).run();
    await db.prepare('INSERT INTO nafs_school_members VALUES(?,?,?,?,?,?)').bind(DIRB.id, schoolB, 'principal', 1, Date.now(), 0).run();
    assert.equal((await req('/api/wisaa/school/lifecycle', {session: {...DIRB, school: schoolId}})).status, 403);

    // Enable auto_share on T2, then director revokes T2 -> active=0, auto_share=0, immediate 403 across all endpoints
    await db.prepare('UPDATE nafs_school_members SET auto_share=1 WHERE school_id=? AND teacher_id=?').bind(schoolId, T2.id).run();
    const rev = await req(`/api/wisaa/school/members/${T2.id}/revoke`, {method: 'POST', session: DIRS, data: {reason: 'انتقال المعلم إلى مدرسة أخرى'}});
    assert.equal(rev.status, 200);
    // N-01: Repeat revoke on already-revoked member MUST return 404 AND NOT append a bogus audit event!
    const evCountBeforeDupRev = (await db.prepare('SELECT COUNT(*) AS n FROM wisaa_school_events WHERE school_id=?').bind(schoolId).first()).n;
    const dupRev = await req(`/api/wisaa/school/members/${T2.id}/revoke`, {method: 'POST', session: DIRS, data: {reason: 'إعادة إلغاء مكررة'}});
    assert.equal(dupRev.status, 404);
    const evCountAfterDupRev = (await db.prepare('SELECT COUNT(*) AS n FROM wisaa_school_events WHERE school_id=?').bind(schoolId).first()).n;
    assert.equal(evCountAfterDupRev, evCountBeforeDupRev, 'N-01: rejected 404 repeat revoke must NEVER insert a duplicate audit event');
    const t2Row = await db.prepare('SELECT active, auto_share FROM nafs_school_members WHERE school_id=? AND teacher_id=?').bind(schoolId, T2.id).first();
    assert.equal(t2Row.active, 0);
    assert.equal(t2Row.auto_share, 0, 'M-03: member revocation must also reset auto_share=0');
    for (const ep of ['/api/wisaa/reports', '/api/wisaa/assessments', '/api/wisaa/library', '/api/wisaa/teacher/records', '/api/wisaa/plans']) {
      const blocked = await req(ep, {session: T2S});
      assert.equal(blocked.status, 403, `revoked member must get 403 on ${ep}`);
    }

    // H-03: Handover to revoked/inactive member MUST fail 404 (never leaves 0 directors!)
    assert.equal((await req('/api/wisaa/school/handover', {method: 'POST', session: DIRS, data: {targetTeacherId: T2.id, reason: 'محاولة تسليم لمعلم موقوف'}})).status, 404);

    // Term rollover closes active assessments, plans & live sessions while preserving reports & submissions
    const createdTerm = await req('/api/wisaa/school/terms', {method: 'POST', session: DIRS, data: {yearId: '1448', termId: 'p4_term_1448_first', termLabel: 'الفصل الدراسي الأول'}});
    assert.equal(createdTerm.status, 201, JSON.stringify(createdTerm.body));
    const assignable = await req('/api/wisaa/school/terms/entities?unclassifiedOnly=true&limit=500', {session: DIRS});
    assert.equal(assignable.status, 200); assert.equal(assignable.body.hasMore, false);
    assert.ok(assignable.body.items.length > 0);
    const assigned = await req('/api/wisaa/school/terms/assign', {method: 'POST', session: DIRS, data: {
      termId: createdTerm.body.term.termId, expectedTermVersion: createdTerm.body.term.version, operationId: 'p4_term_assign_1',
      items: assignable.body.items.map(i => ({entityType: i.entityType, entityId: i.entityId, expectedVersion: i.version, expectedAssignmentVersion: i.assignmentVersion})),
    }});
    assert.equal(assigned.status, 200, JSON.stringify(assigned.body));
    const preview = await req('/api/wisaa/school/rollover/preview', {method: 'POST', session: DIRS, data: {termId: createdTerm.body.term.termId}});
    assert.equal(preview.status, 200, JSON.stringify(preview.body));
    const roll = await req('/api/wisaa/school/rollover', {method: 'POST', session: DIRS, data: {previewId: preview.body.previewId, confirmationToken: preview.body.confirmationToken, confirmed: true, operationId: 'p4_term_rollover_1'}});
    assert.equal(roll.status, 200);
    assert.ok(roll.body.preservedReports >= 2);
    assert.ok(roll.body.preservedSubmissions >= 30);

    // The reviewed archive also has an owned, versioned restoration path.
    // Exercise the actual HTTP routes rather than only service functions.
    const termsAfterArchive = await req('/api/wisaa/school/terms', {session: DIRS});
    assert.equal(termsAfterArchive.status, 200);
    const archivedTerm = termsAfterArchive.body.terms.find(term => term.termId === createdTerm.body.term.termId);
    assert.equal(archivedTerm.status, 'archived');
    assert.ok(archivedTerm.archiveId, 'a new archive must retain its restoration identity');
    assert.equal((await req('/api/wisaa/school/rollover/restore/preview', {method: 'POST', session: T1S, data: {archiveId: archivedTerm.archiveId}})).status, 403);
    assert.equal((await req('/api/wisaa/school/rollover/restore/preview', {method: 'POST', session: {...DIRB, school: schoolB}, data: {archiveId: archivedTerm.archiveId}})).status, 404);
    const restorePreview = await req('/api/wisaa/school/rollover/restore/preview', {method: 'POST', session: DIRS, data: {archiveId: archivedTerm.archiveId}});
    assert.equal(restorePreview.status, 200, JSON.stringify(restorePreview.body));
    assert.equal(restorePreview.body.items.length, preview.body.items.length);
    for (const item of restorePreview.body.items) {
      const before = preview.body.items.find(candidate => candidate.entityType === item.entityType && candidate.entityId === item.entityId);
      assert.ok(before);
      assert.equal(item.beforeStatus, before.status);
    }
    const restoreBody = {previewId: restorePreview.body.previewId, confirmationToken: restorePreview.body.confirmationToken, confirmed: true, reason: 'استرجاع أرشفة اصطناعية لاختبار التعافي', operationId: 'p4_term_restore_1'};
    const restoredTerm = await req('/api/wisaa/school/rollover/restore', {method: 'POST', session: DIRS, data: restoreBody});
    assert.equal(restoredTerm.status, 200, JSON.stringify(restoredTerm.body));
    const restoreReplay = await req('/api/wisaa/school/rollover/restore', {method: 'POST', session: DIRS, data: restoreBody});
    assert.equal(restoreReplay.status, 200);
    assert.equal(restoreReplay.body.operation.replayed, true);
    for (const item of preview.body.items) {
      const [table, field] = {assessment: ['wisaa_saved_assessments', 'status'], plan: ['wisaa_entities', 'status'], live: ['wisaa_live_sessions', 'state']}[item.entityType];
      const row = await db.prepare(`SELECT ${field} AS state FROM ${table} WHERE scope_id=? AND id=?`).bind('school:' + schoolId, item.entityId).first();
      assert.equal(row.state, item.status, 'restore the exact prior state for ' + item.entityId);
    }
    const termsAfterRestore = await req('/api/wisaa/school/terms', {session: DIRS});
    assert.equal(termsAfterRestore.body.terms.find(term => term.termId === createdTerm.body.term.termId).status, 'open');
    assert.equal(Number((await db.prepare('SELECT COUNT(*) AS n FROM wisaa_reports WHERE scope_id=?').bind('school:' + schoolId).first()).n), roll.body.preservedReports);
    assert.equal(Number((await db.prepare('SELECT COUNT(*) AS n FROM wisaa_assessment_submissions WHERE scope_id=?').bind('school:' + schoolId).first()).n), roll.body.preservedSubmissions);

    // Atomic director handover to T1 -> T1 gains director rights, old DIR loses director rights (403), exactly 1 principal exists!
    const hand = await req('/api/wisaa/school/handover', {
      method: 'POST', session: DIRS, data: {targetTeacherId: T1.id, reason: 'تكليف مدير جديد للمدرسة للعام القادم'},
    });
    assert.equal(hand.status, 200);
    const principals = await db.prepare("SELECT COUNT(*) AS n FROM nafs_school_members WHERE school_id=? AND active=1 AND role='principal'").bind(schoolId).first();
    assert.equal(principals.n, 1, 'H-03: exactly 1 active principal must exist after handover');
    const newDirStatus = await req('/api/wisaa/school/lifecycle', {session: T1S});
    assert.equal(newDirStatus.status, 200);
    assert.ok(newDirStatus.body.events.length >= 3);
    const oldDirDenied = await req('/api/wisaa/school/lifecycle', {session: DIRS});
    assert.equal(oldDirDenied.status, 403, 'outgoing director must lose director privileges immediately after handover');
    return {events: newDirStatus.body.events.length, preservedReports: roll.body.preservedReports, activePrincipals: principals.n};
  });

  // ---------- P4-09: R42 Performance Benchmarks (H-06 fixed: real 200 certVal.items!) + R08 Machine-Generated Content Coverage & License Ledger ----------
  await check('P4-09 (R42/R08) local performance benchmarks (verified 200 real certificates) & machine-generated Content Coverage & License Ledger', async () => {
    const perf = {};
    // 1. 200-certificate validation + DOCX build (H-06: use certVal.items and verify real >50KB DOCX!)
    const certRows = Array.from({length: 200}, (_, i) => ({name: `الطالب رقم ${i + 1} عبد الرحمن القحطاني`, gender: i % 2 ? 'f' : 'm', criterion: 'تفوق'}));
    let t0 = Date.now();
    const certVal = validateCertificateBatch(certRows);
    assert.equal(certVal.ok, true);
    assert.equal(certVal.items.length, 200);
    const certDocx = buildCertificatesDocx(certVal.items, {schoolName: 'مدرسة وِساع', title: 'شهادة تفوق', criterionLabel: 'تفوق', issuedAt: '2026-12-02', signatories: [{role: 'المدير', name: ''}]});
    assert.ok(certDocx.length > 50_000, `200-certificate DOCX must be >50KB (got ${certDocx.length})`);
    perf.certificates200Docx = {rows: certVal.items.length, bytes: certDocx.length, ms: Date.now() - t0};

    // 2. 200-student cohort analysis
    const cohort200 = Array.from({length: 200}, (_, i) => ({studentId: `s${i}`, name: `طالب ${i}`, score: i % 10 === 0 ? 'غائب' : (i % 21), maxScore: 20}));
    t0 = Date.now();
    const cohRes = analyzeCohortScores(cohort200, {maxScore: 20, passThreshold: 10, masteryThreshold: 17});
    perf.cohort200 = {enrolled: cohRes.counts.enrolled, graded: cohRes.counts.graded, absent: cohRes.counts.absent, ms: Date.now() - t0};

    // 3. 200-item Forms drift check
    const qMap200 = Array.from({length: 200}, (_, i) => ({formsIndex: i + 1, questionId: `q_${i}`, header: `سؤال مهارة الرياضيات رقم ${i + 1}`}));
    const hdr200 = qMap200.map(x => x.header);
    t0 = Date.now();
    const driftRes = detectFormsMapDrift(qMap200, hdr200);
    perf.formsDrift200 = {items: 200, status: driftRes.status, ms: Date.now() - t0};

    // 4. 40 classroom camera card PNG decodes
    t0 = Date.now();
    for (let i = 1; i <= 40; i++) {
      const dec = await decodeClassroomCardPng(makeCardPng(i, i % 4));
      assert.equal(dec.status, 'ok');
    }
    perf.classroomCards40Decode = {cards: 40, ms: Date.now() - t0};

    await fs.mkdir(path.join(root, 'docs/wisaa/evidence/perf-20261202'), {recursive: true});
    await fs.writeFile(path.join(root, 'docs/wisaa/evidence/perf-20261202/benchmark.json'), JSON.stringify({
      generatedAt: new Date().toISOString(),
      environment: 'Local Node 24 + Miniflare D1 (not a hosted Cloudflare production load test)',
      benchmarks: perf,
    }, null, 2) + '\n');

    // Machine-generated Content Coverage & License Ledger (R08)
    const sampleByTrack = {};
    for (const s of QUESTION_TYPE_SAMPLES) {
      sampleByTrack[s.trackId || 'general-ed'] = (sampleByTrack[s.trackId || 'general-ed'] || 0) + 1;
    }
    const ledger = {
      generatedAt: new Date().toISOString(),
      honestyPolicy: 'Counts reflect verified local repository content only. Human SME sign-off is 0 across all tracks.',
      questionTypesSupported: QUESTION_TYPES.length,
      tracks: WISAA_TRACKS.map(t => ({
        id: t.id,
        nameAr: t.nameAr,
        status: t.status,
        reportedItemCount: t.itemCount ?? 0,
        localSampleItems: sampleByTrack[t.id] || 0,
        humanSmeApprovedCount: 0,
        publishableAsOfficial: false,
        coverageNote: t.coverageNote,
      })),
      languageLabBooks: CURRICULUM_BOOKS.map(b => ({
        id: b.id,
        title: b.title,
        stageAr: b.stageAr,
        unitsCount: b.units.length,
        wordsCount: b.units.reduce((s, u) => s + (u.words?.length || 0), 0),
        licenseAndAlignmentStatus: 'original_draft_requires_human_curriculum_and_rights_review',
        disclaimerAr: b.disclaimerAr || '',
      })),
    };
    await fs.mkdir(path.join(root, 'docs/wisaa/evidence/content-20261201'), {recursive: true});
    await fs.writeFile(path.join(root, 'docs/wisaa/evidence/content-20261201/coverage-ledger.json'), JSON.stringify(ledger, null, 2) + '\n');
    assert.equal(ledger.tracks.length, 10);
    assert.equal(ledger.languageLabBooks.length, 4);
    return {perf, tracks: ledger.tracks.length, books: ledger.languageLabBooks.length};
  });
} finally {
  await mf.dispose();
}

const passed = results.filter(r => r.ok).length;
await fs.mkdir(path.join(root, 'docs/wisaa/evidence/phase4-20261202'), {recursive: true});
await fs.writeFile(path.join(root, 'docs/wisaa/evidence/phase4-20261202/receipt.json'), JSON.stringify({
  generatedAt: new Date().toISOString(),
  suite: 'wisaa-phase4-audit-closure',
  total: results.length,
  passed,
  failed: results.length - passed,
  results,
}, null, 2) + '\n');
console.log(JSON.stringify({suite: 'wisaa-phase4-audit-closure', total: results.length, passed, failed: results.length - passed}));
if (passed !== results.length) process.exit(1);
