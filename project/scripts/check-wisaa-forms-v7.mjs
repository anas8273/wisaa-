import {syntheticInterventionPayload} from './wisaa-synthetic-intervention-fixture.mjs';
import {wisaaCurrentStatements} from './generate-review81-schema.mjs';
// Stage 6 Comprehensive Verification Suite (FORM-01/02, SHARE-01/02, STUDENT-01)
// Runs against the real built Worker + Miniflare D1 + real headless Chrome CDP (when available).
// Never modifies tracked evidence files; never hits external networks or real accounts.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import {Miniflare} from 'miniflare';
import {
  buildFormsInterchangePackage,
  buildSupplementaryPaperDocx,
  buildGoogleFormsInterchangePayload,
  saveFormsTemplate,
  detectFormsMapDrift,
  FORMS_EXTERNAL_PENDING_STATUS,
} from '../cloudflare/published81/wisaa/wisaa-forms-bridge.mjs';
import {
  validateShareUrlForStudents,
  updateAssessmentShareState,
  buildShareBundleIndex,
  getAssessmentByShareCode,
  startAssessmentSession,
  saveAssessmentDraft,
  submitAssessmentAttempt,
  ingestExternalResults,
} from '../cloudflare/published81/wisaa/wisaa-assessments.mjs';
import {QUESTION_TYPES, validateQuestionRecord} from '../cloudflare/published81/wisaa/content-engine.mjs';
import {QUESTION_TYPE_SAMPLES} from '../cloudflare/published81/wisaa/question-samples.mjs';
import {gradeResponse} from '../cloudflare/published81/wisaa/grading-engine.mjs';
import {parseGoogleFormsCsv} from '../cloudflare/published81/wisaa/wisaa-imports.mjs';
import {analyzePrePostMatched} from '../cloudflare/published81/wisaa/analytics-engine.mjs';
import {readZip} from '../cloudflare/published81/wisaa/zip.mjs';

const root = path.resolve(import.meta.dirname, '..');
const workerPath = path.join(root, '.sites-runtime/public81-draft-build/canonical-worker.js');
const workerCode = await fs.readFile(workerPath, 'utf8');
const origin = 'https://wisaa-stage6.test';
const hex = n => crypto.randomBytes(n).toString('hex');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const day = 86_400_000;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const round2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

async function readDocxXmlText(bytes) {
  const entries = await readZip(bytes);
  const doc = entries.get('word/document.xml');
  assert.ok(doc, 'DOCX must contain word/document.xml');
  return new TextDecoder().decode(doc);
}

function parseSimpleCsv(text) {
  const s = String(text ?? '').replace(/^\uFEFF/, '');
  const rows = [];
  for (let i = 0, row = [], cell = '', q = false; i <= s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch || '';
    } else if (ch === '"') {
      q = true;
    } else if (ch === ',') {
      row.push(cell); cell = '';
    } else if (!ch || ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some(v => v.trim())) rows.push(row);
      row = []; cell = '';
    } else {
      cell += ch;
    }
  }
  return rows;
}

const mf = new Miniflare({
  modules: true,
  script: workerCode,
  compatibilityDate: '2026-05-22',
  compatibilityFlags: ['nodejs_compat'],
  cf: false,
  telemetry: {enabled: false},
  d1Databases: {DB: 'wisaa-stage6-d1'},
  d1Persist: false,
  outboundService: async () => new Response('no outbound', {status: 503}),
  serviceBindings: {ASSETS: async () => new Response('missing', {status: 404})},
  bindings: {
    CLASSROOM_ENABLED: '1',
    CLASSROOM_SCHOOL_ENABLED: '1',
    CLASSROOM_PLANS_ENABLED: '1',
    CLASSROOM_ORIGIN: origin,
    GOOGLE_CLIENT_ID: 'fixture-only',
    GOOGLE_CLIENT_SECRET: 'fixture-only',
    CLASSROOM_ADMIN_EMAIL: 'admin@example.test',
  },
});

const db = await mf.getD1Database('DB');
async function applySql(raw) {
  for (const s of raw.split('--> statement-breakpoint').map(x => x.trim()).filter(Boolean)) {
    await db.prepare(s).run();
  }
}
const meta = JSON.parse(await fs.readFile(path.join(root, 'cloudflare/published81/schema-metadata.json'), 'utf8')).result[0].results;
for (const type of ['table', 'index', 'trigger']) {
  for (const row of meta.filter(r => r.type === type && r.sql && !/^(?:sqlite_|_cf_)/.test(r.name))) {
    await db.prepare(row.sql).run();
  }
}
for (const f of ['public82-content.sql', 'plans-schema.sql', 'school-readiness.sql', 'school-portfolio.sql', 'wisaa/wisaa-schema.sql', 'wisaa/wisaa-schema-v2.sql', 'wisaa/wisaa-schema-v3.sql']) {
  await applySql(await fs.readFile(path.join(root, 'cloudflare/published81', f), 'utf8'));
}
for (const sql of await wisaaCurrentStatements()) await db.prepare(sql).run();

async function req(p, {method = 'GET', data, session, cookie, headers = {}, binary = false} = {}) {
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
  if (binary) {
    const ab = await res.arrayBuffer();
    return {status: res.status, headers: res.headers, bytes: new Uint8Array(ab)};
  }
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  return {status: res.status, headers: res.headers, body};
}

// Positive HTTP fixtures follow the same start/cookie/submit contract as a student.
async function submitWithStartedSession(p, options) {
  assert.match(p, /^\/api\/wisaa\/assessments\/join\/[^/]+\/submit$/);
  const started = await req(p.replace(/\/submit$/, '/start'), {
    method: 'POST', data: {studentName: options.data.studentName, studentRef: options.data.studentRef},
  });
  assert.equal(started.status, 200, JSON.stringify(started.body));
  const cookie = started.headers.get('Set-Cookie')?.split(';')[0];
  assert.ok(cookie, 'Student start must provide an ownership cookie');
  assert.equal(started.body._sessionToken, undefined, 'Credential must stay out of student JSON');
  return req(p, {...options, cookie});
}

async function seedTeacher(label, {email} = {}) {
  const id = hex(16), token = hex(32), csrf = hex(16), mail = email || `${label}@stage6.test`, now = Date.now();
  await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)')
    .bind(id, 'fx-' + id, mail, 'معلم ' + label, '', now).run();
  await db.prepare('INSERT INTO classroom_sessions VALUES(?,?,?,?)').bind(sha(token), id, csrf, now + 30 * day).run();
  await db.prepare('INSERT INTO classroom_access VALUES(?,?,?,?)').bind(mail, now + 30 * day, id, now).run();
  return {id, email: mail, cookie: '__Host-nafs_teacher=' + token, csrf};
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

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

class BrowserCdp {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.pending = new Map();
    this.exceptions = [];
    this.consoleErrors = [];
    this.http5xx = [];
    ws.addEventListener('message', ev => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        clearTimeout(p.timer);
        if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else p.resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params?.exceptionDetails || {};
        this.exceptions.push(d.exception?.description || d.text || 'exception');
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        const t = (msg.params.args || []).map(a => a.value ?? a.description ?? '').join(' ');
        this.consoleErrors.push(t);
      } else if (msg.method === 'Network.responseReceived' && (msg.params?.response?.status || 0) >= 500) {
        this.http5xx.push({status: msg.params.response.status, url: msg.params.response.url});
      }
    });
  }
  send(method, params = {}, timeoutMs = 25000) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, timeoutMs);
      this.pending.set(id, {resolve, reject, timer});
      this.ws.send(JSON.stringify({id, method, params}));
    });
  }
  async runJs(expression) {
    const res = await this.send('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true});
    if (res?.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Runtime exception');
    }
    return res?.result?.value;
  }
  async goto(url) {
    await this.send('Page.navigate', {url});
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      if (await this.runJs('document.readyState') === 'complete') break;
      await sleep(100);
    }
    await sleep(300);
  }
  async waitFor(expression, label, timeoutMs = 15000) {
    const deadline = Date.now() + timeoutMs;
    let lastVal;
    while (Date.now() < deadline) {
      lastVal = await this.runJs(expression);
      if (lastVal) return lastVal;
      await sleep(150);
    }
    throw new Error(`Timed out waiting for ${label} (last=${JSON.stringify(lastVal)})`);
  }
  async click(selector) {
    const ok = await this.runJs(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el || el.disabled) return false; el.scrollIntoView({block:'center'}); el.click(); return true; })()`);
    assert.ok(ok, `Could not click ${selector}`);
  }
  async fill(selector, value) {
    const ok = await this.runJs(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true})); return true; })()`);
    assert.ok(ok, `Could not fill ${selector}`);
  }
  close() { try { this.ws.close(); } catch {} }
}

async function openCdp(port) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const targets = await res.json();
        const page = targets.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) {
          const ws = new WebSocket(page.webSocketDebuggerUrl);
          await new Promise((resolve, reject) => {
            ws.addEventListener('open', resolve, {once: true});
            ws.addEventListener('error', reject, {once: true});
          });
          return new BrowserCdp(ws);
        }
      }
    } catch {}
    await sleep(200);
  }
  throw new Error('Could not connect to Chrome CDP');
}

async function waitForServer(url, getLogs) {
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url + '/wisaa');
      if (r.status === 200) return;
    } catch {}
    await sleep(300);
  }
  throw new Error(`Local dev server did not start at ${url}\n${getLogs ? getLogs() : ''}`);
}

// Build schema-faithful 25-type array scaled to exactly 2 points each
function buildSchemaFaithful25At2Pts() {
  assert.equal(QUESTION_TYPE_SAMPLES.length, 25, 'QUESTION_TYPE_SAMPLES must cover all 25 question types');
  assert.deepEqual(QUESTION_TYPE_SAMPLES.map(q=>q.type).sort(),QUESTION_TYPES.map(t=>t.id).sort());
  return QUESTION_TYPE_SAMPLES.map((q, idx) => {
    const clone = structuredClone(q);
    if (Array.isArray(clone.subQuestions) && clone.subQuestions.length) {
      const perSub = round2(2 / clone.subQuestions.length);
      clone.subQuestions = clone.subQuestions.map((sq, sIdx) => ({
        ...sq,
        points: sIdx === clone.subQuestions.length - 1 ? round2(2 - perSub * (clone.subQuestions.length - 1)) : perSub,
      }));
      clone.points = 2;
    } else {
      clone.points = 2;
    }
    // Scale each pre-existing criterion with the deliberately rescaled item.
    if (clone.rubric?.length) {
      const total=clone.rubric.reduce((sum,r)=>sum+r.max,0);
      let remaining=200;
      clone.rubric=clone.rubric.map((r,i)=>{
        const units=i===clone.rubric.length-1 ? remaining : Math.round(200*r.max/total);
        remaining-=units;
        assert.ok(units>0);
        return {...r,max:units/100};
      });
    }
    const v = validateQuestionRecord(clone);
    assert.equal(v.valid, true, `Sample ${idx + 1} (${clone.type}) must be schema-valid: ${JSON.stringify(v.errors)}`);
    return clone;
  });
}

try {
  // Seed schools & teachers for isolated D1 & HTTP tests
  const DIR_A = await seedTeacher('dir-a');
  const T1 = await seedTeacher('t1');
  const T2 = await seedTeacher('t2');
  const T_OTHER_SCHOOL = await seedTeacher('t-school-b');
  const schoolA = 'sch_' + hex(8);
  const schoolB = 'sch_' + hex(8);
  await db.prepare('INSERT INTO nafs_schools(id,name,created_by,created_at) VALUES(?,?,?,?)').bind(schoolA, 'مدرسة أ التجريبية', DIR_A.id, Date.now()).run();
  await db.prepare('INSERT INTO nafs_schools(id,name,created_by,created_at) VALUES(?,?,?,?)').bind(schoolB, 'مدرسة ب المعزولة', T_OTHER_SCHOOL.id, Date.now()).run();
  await db.prepare('INSERT INTO nafs_school_members VALUES(?,?,?,?,?,?)').bind(DIR_A.id, schoolA, 'principal', 1, Date.now(), 0).run();
  await db.prepare('INSERT INTO nafs_school_members VALUES(?,?,?,?,?,?)').bind(T1.id, schoolA, 'teacher', 1, Date.now(), 0).run();
  await db.prepare('INSERT INTO nafs_school_members VALUES(?,?,?,?,?,?)').bind(T2.id, schoolA, 'teacher', 1, Date.now(), 0).run();
  await db.prepare('INSERT INTO nafs_school_members VALUES(?,?,?,?,?,?)').bind(T_OTHER_SCHOOL.id, schoolB, 'principal', 1, Date.now(), 0).run();
  const T1S = {...T1, school: schoolA};
  const T2S = {...T2, school: schoolA};
  const TBS = {...T_OTHER_SCHOOL, school: schoolB};
  const T1_ACTOR = {teacherId: T1.id, scopeId: `school:${schoolA}`, schoolId: schoolA, role: 'teacher'};
  const T2_ACTOR = {teacherId: T2.id, scopeId: `school:${schoolA}`, schoolId: schoolA, role: 'teacher'};
  const TB_ACTOR = {teacherId: T_OTHER_SCHOOL.id, scopeId: `school:${schoolB}`, schoolId: schoolB, role: 'director'};

  // =========================================================================
  // FORM-01: 25-type compatibility, no double-count, no silent loss, fallbacks
  // =========================================================================
  await check('FORM-01a synthetic 25-type baseline at 2 pts -> 10 direct / 5 converted / 10 excluded, pointsImpact 50/30/10/20 (zero double-count)', async () => {
    assert.equal(QUESTION_TYPES.length, 25);
    const synthetic = QUESTION_TYPES.map((t, i) => ({
      id: `q${i + 1}`, type: t.id, points: 2, stem: `سؤال تجريبي (${t.id})`,
      options: ['أ', 'ب', 'ج', 'د'], answerKey: 'أ',
    }));
    const pkg = buildFormsInterchangePackage(synthetic, {title: 'اختبار القياس المرجعي 25 نوعًا'});
    const m = pkg.manifest;
    assert.equal(m.counts.totalInput, 25);
    assert.equal(m.counts.exportableDirect, 10);
    assert.equal(m.counts.convertedWithReview, 5);
    assert.equal(m.counts.excludedWithNotice, 10);
    assert.equal(m.pointsImpact.totalPoints, 50);
    assert.equal(m.pointsImpact.exportedPoints, 30);
    assert.equal(m.pointsImpact.directPoints, 20);
    assert.equal(m.pointsImpact.convertedPoints, 10);
    assert.equal(m.pointsImpact.excludedPoints, 20);
    assert.equal(m.pointsImpact.originalPoints, 50);
    assert.equal(m.pointsImpact.remainingPoints, 30);
    assert.equal(m.pointsImpact.missingPoints, 20);
    assert.equal(m.pointsImpact.lossPercent, 40);
    assert.equal(m.pointsImpact.autoReweighted, false);
    assert.equal(m.pointsImpact.directPoints + m.pointsImpact.convertedPoints, m.pointsImpact.exportedPoints, 'never double-count converted');
    assert.equal(m.pointsImpact.exportedPoints + m.pointsImpact.excludedPoints, m.pointsImpact.totalPoints, 'total points must partition cleanly');
    assert.equal(m.partialExport, true);
    assert.equal(m.exportStatus, 'partial_export');
    assert.equal(m.exportLabelAr, 'تصدير جزئي');
    assert.equal(m.teacherDecisionRequired, true);
    assert.equal(m.teacherDecision, 'pending_teacher_choice');
    return {counts: m.counts, pointsImpact: m.pointsImpact};
  });

  await check('FORM-01b schema-faithful 25-type samples (2 pts each) -> exact IDs, no weight inflation, supplementary DOCX & mapping table (30+20=50)', async () => {
    const faithful = buildSchemaFaithful25At2Pts();
    const pkg = buildFormsInterchangePackage(faithful, {title: 'اختبار شامل صالح المخطط 25 نوعًا', subject: 'متعدد', grade: 'الابتدائي والمتوسط'});
    const m = pkg.manifest;
    assert.equal(m.counts.exportableDirect, 10);
    assert.equal(m.counts.convertedWithReview, 5);
    assert.equal(m.counts.excludedWithNotice, 10);
    assert.equal(m.pointsImpact.totalPoints, 50);
    assert.equal(m.pointsImpact.exportedPoints, 30);
    assert.equal(m.pointsImpact.convertedPoints, 10);
    assert.equal(m.pointsImpact.excludedPoints, 20);
    assert.equal(m.itemIds.direct.length, 10);
    assert.equal(m.itemIds.converted.length, 5);
    assert.equal(m.itemIds.excluded.length, 10);
    assert.equal(new Set([...m.itemIds.direct, ...m.itemIds.converted, ...m.itemIds.excluded]).size, 25);

    // Every exported item must retain its original 2 pts (ZERO auto-reweighting / weight inflation!)
    for (const d of pkg.exportableDirect) {
      assert.equal(d.points, 2, `direct item ${d.questionId} must keep original 2 pts`);
    }
    for (const c of pkg.convertedWithReview) {
      assert.equal(c.points, 2, `converted item ${c.questionId} must keep original 2 pts`);
      assert.ok(c.equivalentAlternativeAr && c.equivalentAlternativeAr.length > 5);
    }
    for (const e of pkg.excludedWithNotice) {
      assert.equal(e.points, 2, `excluded item ${e.questionId} must keep original 2 pts`);
      assert.ok(e.equivalentAlternativeAr && e.equivalentAlternativeAr.length > 5);
    }

    // Equivalent fallbacks & supplementary mapping table
    assert.ok(m.fallbackOptions.some(o => o.id === 'use_wisaa_online_exam'));
    assert.ok(m.fallbackOptions.some(o => o.id === 'proceed_partial_with_supplementary_paper'));
    assert.ok(m.supplementaryMappingTable.length >= 25, 'mapping table covers all emitted + excluded items');
    const mapExportedSum = round2(m.supplementaryMappingTable.filter(r => r.channel !== 'supplementary_paper').reduce((s, r) => s + r.points, 0));
    const mapSuppSum = round2(m.supplementaryMappingTable.filter(r => r.channel === 'supplementary_paper').reduce((s, r) => s + r.points, 0));
    assert.equal(mapExportedSum, 30);
    assert.equal(mapSuppSum, 20);
    assert.equal(mapExportedSum + mapSuppSum, 50);

    // Supplementary paper DOCX must be a valid ZIP with student items + mapping table and ZERO answer keys!
    const suppDocx = buildSupplementaryPaperDocx(pkg, {title: 'ورقة الملحق التكميلية'});
    assert.equal(suppDocx[0], 0x50);
    assert.equal(suppDocx[1], 0x4b);
    const suppXml = await readDocxXmlText(suppDocx);
    assert.ok(suppXml.includes('ورقة مكملة'));
    assert.ok(suppXml.includes('جدول الربط والتصحيح الموحّد'));
    assert.ok(suppXml.includes('النحل') && suppXml.includes('العسل'), 'supplementary paper must render matching items & targets');
    assert.ok(suppXml.includes('كتاب') && suppXml.includes('يكتبُ'), 'supplementary paper must render classification items');
    assert.ok(suppXml.includes('الزهرة') && suppXml.includes('الساق'), 'supplementary paper must render image_labeling labelBank');
    assert.ok(suppXml.includes('When does the library open?'), 'supplementary paper must render listening subQuestions');
    assert.ok(!suppXml.includes('مفتاح الإجابة'), 'student supplementary paper must NEVER contain answer keys');

    // Rebuilding from a stripped JSON receipt or unsupported artwork cannot
    // produce an apparently complete paper with missing or linked images.
    const unavailable=error=>error.code==='forms_supplementary_image_unavailable'&&error.status===422;
    assert.throws(()=>buildSupplementaryPaperDocx(JSON.parse(JSON.stringify(pkg.manifest))), unavailable);
    for(const media of [
      {src:'https://example.test/image.png'},
      {svg:'<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.test/remote.png"/></svg>'},
      {svg:'<svg xmlns="http://www.w3.org/2000/svg"><script>noop()</script></svg>'}
    ]) {
      const question=structuredClone(faithful.find(q=>q.type==='word_image_match'));
      question.items[1].media={type:'image',...media};
      const changed=buildFormsInterchangePackage([question]);
      assert.ok(changed.excludedWithNotice[0].studentSpec.imageUnavailable);
      assert.throws(()=>buildSupplementaryPaperDocx(changed),unavailable);
    }
    // Quick-Import DOCX must clearly warn about partial export
    const qiXml = await readDocxXmlText(pkg.docxBytes);
    assert.ok(qiXml.includes('تصدير جزئي'));
    assert.ok(qiXml.includes('30 من 50'));
    assert.ok(pkg.docxBytes.length < 10 * 1024 * 1024, 'Quick-Import DOCX must stay under 10MB');

    // Compatible 2-item sample (2 + 3 = 5, 1 correct = 2/5) + unknown unsupported type rejected cleanly
    const compat2 = [
      {id: 'c1', type: 'mcq', stem: 'ما ناتج 2+2؟', points: 2, options: [{id: 'a', text: '4'}, {id: 'b', text: '5'}], answerKey: 'a'},
      {id: 'c2', type: 'true_false', stem: 'الأرض كروية؟', points: 3, options: [{id: 't', text: 'صواب'}, {id: 'f', text: 'خطأ'}], answerKey: 't'},
    ];
    const compatPkg = buildFormsInterchangePackage(compat2, {title: 'اختبار متوافق بالكامل'});
    assert.equal(compatPkg.manifest.partialExport, false);
    assert.equal(compatPkg.manifest.exportStatus, 'full_direct');
    assert.equal(compatPkg.manifest.pointsImpact.totalPoints, 5);
    assert.equal(compatPkg.manifest.pointsImpact.exportedPoints, 5);
    assert.equal(compatPkg.manifest.teacherDecisionRequired, false);
    assert.equal(gradeResponse(compat2[0], 'a').earnedPoints + gradeResponse(compat2[1], 'f').earnedPoints, 2);

    const unknownPkg = buildFormsInterchangePackage([{id: 'u1', type: 'hologram_3d_unsupported', stem: 'سؤال غير مدعوم', points: 4}], {title: 'اختبار نوع غير معروف'});
    assert.equal(unknownPkg.manifest.counts.exportableDirect, 0);
    assert.equal(unknownPkg.manifest.counts.convertedWithReview, 0);
    assert.equal(unknownPkg.manifest.counts.excludedWithNotice, 1);
    assert.equal(unknownPkg.manifest.pointsImpact.excludedPoints, 4);
    return {suppDocxBytes: suppDocx.length, qiDocxBytes: pkg.docxBytes.length, mappingRows: m.supplementaryMappingTable.length};
  });

  await check('FORM-01c Worker /api/wisaa/forms/export-package (json, zip gate, supplementary-paper.docx) & /api/wisaa/forms/supplementary-paper.docx', async () => {
    const faithful = buildSchemaFaithful25At2Pts();
    // 1. JSON impact preview works without teacherChoice and surfaces full partial-export metadata
    const resJson = await req('/api/wisaa/forms/export-package', {
      method: 'POST', data: {title: 'حزمة اختبار 25 نوعًا', questions: faithful, format: 'json'},
    });
    assert.equal(resJson.status, 200,JSON.stringify(resJson.body).slice(0,600));
    // A caption cannot replace the actual clock. Validation precedes the
    // teacher-choice gate, even when the requested download is partial.
    const incomplete=structuredClone(faithful);
    delete incomplete.find(item=>item.type==='image_completion').media.svg;
    const noArtwork=await req('/api/wisaa/forms/export-package',{method:'POST',data:{questions:incomplete,format:'json'}});
    assert.equal(noArtwork.status,422);
    assert.ok(noArtwork.body.criticalErrors.some(q=>q.type==='image_completion' && q.codes.includes('missing_stimulus')));
    assert.equal(resJson.body.manifest.partialExport, true);
    assert.equal(resJson.body.manifest.exportLabelAr, 'تصدير جزئي');
    assert.equal(resJson.body.manifest.teacherDecisionRequired, true);
    assert.equal(resJson.body.manifest.teacherDecision, 'pending_teacher_choice');
    assert.equal(resJson.body.manifest.artifactKind, 'import_ready_package');
    assert.equal(resJson.body.manifest.liveVerified, false);
    assert.equal(resJson.body.manifest.externalVerificationStatus, FORMS_EXTERNAL_PENDING_STATUS);

    // 2. ZIP download on partial exam MUST reject missing/non-proceeding teacherChoice with 422 teacher_choice_required
    const resZipMissing = await req('/api/wisaa/forms/export-package?format=zip', {
      method: 'POST', data: {title: 'حزمة اختبار 25 نوعًا', questions: faithful},
    });
    assert.equal(resZipMissing.status, 422, `missing teacherChoice on partial ZIP must fail 422, got ${resZipMissing.status}`);
    assert.equal(resZipMissing.body.error, 'teacher_choice_required');
    assert.equal(resZipMissing.body.teacherDecisionRequired, true);
    assert.equal(resZipMissing.body.partialExport, true);

    const resZipWisaaAlt = await req('/api/wisaa/forms/export-package?format=zip', {
      method: 'POST', data: {title: 'حزمة اختبار 25 نوعًا', questions: faithful, teacherChoice: 'use_wisaa_online_exam'},
    });
    assert.equal(resZipWisaaAlt.status, 422);
    assert.equal(resZipWisaaAlt.body.error, 'teacher_choice_required');

    const resZipConvOnlyOnPartial = await req('/api/wisaa/forms/export-package?format=zip', {
      method: 'POST', data: {title: 'حزمة اختبار 25 نوعًا', questions: faithful, teacherChoice: 'converted_review_acknowledged'},
    });
    assert.equal(resZipConvOnlyOnPartial.status, 422);
    assert.equal(resZipConvOnlyOnPartial.body.error, 'teacher_choice_required');

    // 3. ZIP download with alias teacherChoice='partial_plus_supplementary_paper' returns 200 application/zip WITH supplementary-paper.docx & ZERO answer leaks!
    const resZipAlias = await req('/api/wisaa/forms/export-package?format=zip', {
      method: 'POST', data: {title: 'حزمة اختبار 25 نوعًا', questions: faithful, teacherChoice: 'partial_plus_supplementary_paper'}, binary: true,
    });
    assert.equal(resZipAlias.status, 200);
    assert.ok((resZipAlias.headers.get('content-type') || '').includes('application/zip'));
    const zipAliasEntries = await readZip(resZipAlias.bytes);
    const zipAliasNames = [...zipAliasEntries.keys()];
    assert.ok(zipAliasNames.includes('wisaa-forms-quick-import.docx'));
    assert.ok(zipAliasNames.includes('wisaa-forms-manifest.json'));
    assert.ok(zipAliasNames.includes('supplementary-paper.docx'), 'ZIP must include supplementary-paper.docx when partial_plus_supplementary_paper chosen');
    const manifestInZip = JSON.parse(new TextDecoder().decode(zipAliasEntries.get('wisaa-forms-manifest.json')));
    assert.equal(manifestInZip.teacherDecision, 'proceed_partial_with_supplementary_paper');
    const suppXmlInZip = await readDocxXmlText(zipAliasEntries.get('supplementary-paper.docx'));
    const drawings=await readZip(zipAliasEntries.get('supplementary-paper.docx'));
    const bytesOf=name=>new TextDecoder().decode(drawings.get(name));
    const shapes=Array.from(drawings.keys()).filter(name=>name.startsWith('word/media/')&&name.endsWith('.svg')).map(bytesOf);
    const supplied=faithful.filter(q=>manifestInZip.itemIds.excluded.includes(q.id)).flatMap(q=>[q,...(q.items||[])]).map(v=>v?.media?.svg).filter(Boolean);
    assert.equal(supplied.length,10);
    assert.equal(shapes.length,10);
    for(const svg of supplied)assert.equal(shapes.filter(text=>text.endsWith(svg)).length,1);
    assert.equal((bytesOf('word/document.xml').match(/<w:drawing>/g)||[]).length,10);
    assert.ok(!bytesOf('word/_rels/document.xml.rels').includes('TargetMode="External"'));
    assert.ok(!JSON.stringify(manifestInZip).includes('<svg'));
    assert.ok(!suppXmlInZip.includes('img_sun')&&!suppXmlInZip.includes('s_seed'));
    assert.ok(suppXmlInZip.includes('ورقة مكملة'));
    assert.ok(suppXmlInZip.includes('جدول الربط والتصحيح الموحّد'));
    assert.ok(suppXmlInZip.includes('النحل') && suppXmlInZip.includes('العسل'));
    assert.ok(!suppXmlInZip.includes('مفتاح الإجابة'), 'supplementary-paper.docx in ZIP must NEVER leak answer keys');
    assert.ok(!suppXmlInZip.includes('answerKey'), 'supplementary-paper.docx in ZIP must NEVER leak raw answerKey');

    // 4. Canonical teacherChoice='proceed_partial_with_supplementary_paper' ALSO packs supplementary-paper.docx; acknowledge_loss omits it by default
    const resZipCanon = await req('/api/wisaa/forms/export-package?format=zip', {
      method: 'POST', data: {title: 'حزمة اختبار 25 نوعًا', questions: faithful, teacherChoice: 'proceed_partial_with_supplementary_paper'}, binary: true,
    });
    assert.equal(resZipCanon.status, 200);
    assert.ok((await readZip(resZipCanon.bytes)).has('supplementary-paper.docx'));

    const resZipAckLoss = await req('/api/wisaa/forms/export-package?format=zip', {
      method: 'POST', data: {title: 'حزمة اختبار 25 نوعًا', questions: faithful, teacherChoice: 'proceed_partial_acknowledge_loss'}, binary: true,
    });
    assert.equal(resZipAckLoss.status, 200);
    const ackEntries = await readZip(resZipAckLoss.bytes);
    assert.ok(!ackEntries.has('supplementary-paper.docx'), 'proceed_partial_acknowledge_loss omits supplementary paper unless requested');
    assert.equal(JSON.parse(new TextDecoder().decode(ackEntries.get('wisaa-forms-manifest.json'))).teacherDecision, 'proceed_partial_acknowledge_loss');

    // 5. Converted-only exam (excluded=0, converted>0) rejects missing teacherChoice on ZIP, accepts converted_review_acknowledged; full_direct passes without choice
    const convertedOnly = [faithful.find(q => q.type === 'numeric')];
    const resConvBlock = await req('/api/wisaa/forms/export-package?format=zip', {
      method: 'POST', data: {title: 'اختبار عددي محول', questions: convertedOnly},
    });
    assert.equal(resConvBlock.status, 422);
    assert.equal(resConvBlock.body.error, 'teacher_choice_required');
    assert.equal(resConvBlock.body.partialExport, false);
    const resConvOk = await req('/api/wisaa/forms/export-package?format=zip', {
      method: 'POST', data: {title: 'اختبار عددي محول', questions: convertedOnly, teacherChoice: 'converted_review_acknowledged'}, binary: true,
    });
    assert.equal(resConvOk.status, 200);

    const directOnly = [faithful.find(q => q.type === 'mcq')];
    const resDirectOk = await req('/api/wisaa/forms/export-package?format=zip', {
      method: 'POST', data: {title: 'اختبار مباشر فقط', questions: directOnly}, binary: true,
    });
    assert.equal(resDirectOk.status, 200);

    // 6. Stage 1 critical-error export gate STILL blocks ZIP even when valid teacherChoice is provided!
    const badMathQ = {id: 'bad_q1', type: 'mcq', stem: 'ما العدد الذي إذا قسمناه على 5 كان الناتج العدد نفسه؟', points: 2, options: [{id: 'opt_1', text: '10'}, {id: 'opt_2', text: '15'}, {id: 'opt_3', text: '20'}, {id: 'opt_4', text: '25'}], answerKey: '20'};
    const resCritZip = await req('/api/wisaa/forms/export-package?format=zip', {
      method: 'POST', data: {title: 'اختبار بخطأ حسابي', subject: 'رياضيات', questions: [badMathQ, faithful.find(q => q.type === 'matching')], teacherChoice: 'partial_plus_supplementary_paper'},
    });
    assert.equal(resCritZip.status, 422);
    assert.equal(resCritZip.body.error, 'critical_question_errors');

    // 7. Standalone POST /api/wisaa/forms/supplementary-paper.docx returns valid DOCX (0 leaks) & enforces critical-error gate
    const resSuppDirect = await req('/api/wisaa/forms/supplementary-paper.docx', {
      method: 'POST', data: {title: 'ملحق مستقل', questions: faithful}, binary: true,
    });
    assert.equal(resSuppDirect.status, 200);
    const suppDirectXml = await readDocxXmlText(resSuppDirect.bytes);
    assert.ok(suppDirectXml.includes('ورقة مكملة') && !suppDirectXml.includes('مفتاح الإجابة'));
    const resSuppCrit = await req('/api/wisaa/forms/supplementary-paper.docx', {
      method: 'POST', data: {title: 'ملحق معيب', subject: 'رياضيات', questions: [badMathQ]},
    });
    assert.equal(resSuppCrit.status, 422);
    assert.equal(resSuppCrit.body.error, 'critical_question_errors');

    return {zipFiles: zipAliasNames, zipBytes: resZipAlias.bytes.length, suppDocxBytes: zipAliasEntries.get('supplementary-paper.docx').length};
  });

  // =========================================================================
  // FORM-02: Import-ready vs Live-verified honesty, Apps Script, Fractional CSV/Ingest, Drift
  // =========================================================================
  await check('FORM-02a Google Forms payload & Apps Script generator + fractional point warnings + EXT-02 honesty', async () => {
    const items = [
      {id: 'gf1', type: 'mcq', stem: 'ما ناتج 3/2؟', points: 1.5, options: [{id: 'a', text: '1.5'}, {id: 'b', text: '2'}], answerKey: 'a'},
      {id: 'gf2', type: 'short_answer', stem: 'اكتب المصطلح العلمي', points: 2.5, answerKey: 'الضغط', acceptedAnswers: ['الضغط']},
      {id: 'gf3', type: 'matching', stem: 'صل كل مصطلح بتعريفه', points: 4, items: [{id: 'm1', text: 'قوة'}], targets: [{id: 't1', text: 'نيوتن'}], answerKey: {m1: 't1'}},
    ];
    const gf = buildGoogleFormsInterchangePayload(items, {title: 'اختبار كسور Google Forms'});
    assert.equal(gf.artifactKind, 'import_ready_package');
    assert.equal(gf.liveVerified, false);
    assert.equal(gf.externalVerificationStatus, 'EXTERNAL/PENDING (EXT-02)');
    assert.equal(gf.partialExport, true);
    assert.equal(gf.pointsImpact.totalPoints, 8);
    assert.equal(gf.pointsImpact.exportedPoints, 4);
    assert.equal(gf.pointsImpact.excludedPoints, 4);
    assert.equal(gf.pointsImpact.autoReweighted, false);
    assert.equal(gf.fractionalWarnings.length, 2, 'must warn for 1.5 and 2.5 fractional points');
    assert.ok(gf.postJune2026PublishNoticeAr.includes('2026'));
    assert.equal(gf.editAndResponderUrlsSeparate, true);

    // Check Forms template saved via API marks liveVerified=false + EXT-02
    const tplRes = await req('/api/wisaa/forms/templates', {
      method: 'POST', session: T1S, data: {
        title: 'قالب كيمياء 1 تجريبي',
        subject: 'الكيمياء',
        grade: 'الأول الثانوي',
        duplicateUrl: 'https://forms.office.com/Pages/ShareFormPage.aspx?id=TEST_ONLY_FIXTURE&sharetoken=TEST_ONLY_FIXTURE',
        visibility: 'private',
      },
    });
    assert.equal(tplRes.status, 201, JSON.stringify(tplRes.body));
    assert.equal(tplRes.body.template.liveVerified, false);
    assert.equal(tplRes.body.template.externalVerificationStatus, 'EXTERNAL/PENDING (EXT-02)');

    // Reject Google /edit & MS DesignPageV2 edit URLs passed as student respondentUrl
    await assert.rejects(
      () => saveFormsTemplate(db, T1_ACTOR, {
        title: 'قالب مرفوض رابط تحرير',
        duplicateUrl: 'https://docs.google.com/forms/d/1ABC123/copy',
        respondentUrl: 'https://docs.google.com/forms/d/1ABC123/edit?usp=sharing',
        visibility: 'private',
      }),
      e => e.status === 400 && e.code === 'respondent_url_is_edit_link'
    );
    await assert.rejects(
      () => saveFormsTemplate(db, T1_ACTOR, {
        title: 'قالب مرفوض رابط تصميم MS',
        duplicateUrl: 'https://forms.office.com/Pages/ShareFormPage.aspx?id=AAA&sharetoken=FIXTURE',
        respondentUrl: 'https://forms.office.com/Pages/DesignPageV2.aspx?id=BBB&subpage=design',
        visibility: 'private',
      }),
      e => e.status === 400 && e.code === 'respondent_url_is_edit_link'
    );

    // Verify Apps Script builder inside create-paper.js produces valid Google Forms script syntax
    const createPaperSrc = await fs.readFile(path.join(root, 'cloudflare/published81/wisaa/create-paper.js'), 'utf8');
    const appsFnMatch = createPaperSrc.match(/function buildGoogleFormsAppsScript\([\s\S]*?\n\s{2}\}/);
    assert.ok(appsFnMatch, 'create-paper.js must define buildGoogleFormsAppsScript');
    assert.ok(appsFnMatch[0].includes('FormApp.create') && appsFnMatch[0].includes('setIsQuiz(true)'), 'Apps Script must build Google Forms quiz');
    return {
      fractionalWarnings: gf.fractionalWarnings.length,
      externalStatus: gf.externalVerificationStatus,
      liveM365Tenant: 'EXTERNAL/PENDING (EXT-02)',
      liveGoogleOAuth: 'EXTERNAL/PENDING (EXT-02)',
    };
  });

  await check('FORM-02b fractional score return (18/20, 24.5/26, Arabic digits), identical names with distinct IDs, idempotent re-import, stale & version-mismatch rejection', async () => {
    const roster = [
      {studentId: 'ID-1001', name: 'محمد علي', email: 'm1@school.test'},
      {studentId: 'ID-1002', name: 'محمد علي', email: 'm2@school.test'},
      {studentId: 'ID-1003', name: 'سارة فهد', email: 'sara@school.test'},
    ];
    const csv1 = [
      'Timestamp,Response ID,Email Address,Name,Score',
      '2026-12-20T09:00:00Z,resp-1,m1@school.test,محمد علي,18/20',
      '2026-12-20T09:05:00Z,resp-2,m2@school.test,محمد علي,24.5/26',
      '2026-12-20T09:10:00Z,resp-3,sara@school.test,سارة فهد,٢٤٫٥/٢٦',
    ].join('\n');
    const p1 = parseGoogleFormsCsv(csv1, roster, {maxScore: 26});
    assert.equal(p1.matched.length, 3, 'all 3 students (incl. 2 same-name via email/ID) must match cleanly');
    const m1 = p1.matched.find(x => x.studentId === 'ID-1001');
    const m2 = p1.matched.find(x => x.studentId === 'ID-1002');
    const s3 = p1.matched.find(x => x.studentId === 'ID-1003');
    assert.equal(m1.score, 18);
    assert.equal(m2.score, 24.5);
    assert.equal(s3.score, 24.5);

    // Re-importing same responseIds must be idempotent (0 new duplicates) & older timestamp flagged
    const pReplay = parseGoogleFormsCsv(csv1, roster, {
      maxScore: 26,
      previousResponseIds: p1.responseIds,
      previousLatestTimestamp: Date.parse('2026-12-21T00:00:00Z'),
    });
    assert.equal(pReplay.matched.length, 0, 'replayed responseIds must not duplicate scores');
    assert.ok(pReplay.needsReview.some(n => n.reason === 'duplicate_replay'));
    assert.ok(pReplay.needsReview.some(n => n.reason === 'older_timestamp_file'));

    // Also verify D1 ingestExternalResults with fractional strings + version mismatch rejection
    const asm = await req('/api/wisaa/assessments', {
      method: 'POST', session: T1S, data: {
        title: 'اختبار استيراد خارجي كسور',
        status: 'assigned',
        formCount: 1,
        questions: [
          {id: 'extq1', type: 'mcq', stem: 'سؤال', points: 26, options: [{id: 'a', text: 'أ'}, {id: 'b', text: 'ب'}], answerKey: 'a'},
        ],
      },
    });
    assert.equal(asm.status, 201);
    const asmId = asm.body.assessment.id;
    const ing1 = await ingestExternalResults(db, T1_ACTOR, {
      assessmentId: asmId,
      channel: 'google_forms',
      externalFormId: 'gf-form-stage6-001',
      rows: [
        {responseId: 'gf-r1', studentName: 'محمد علي', studentRef: 'ID-1001', score: '18/20', maxPoints: 20},
        {responseId: 'gf-r2', studentName: 'محمد علي', studentRef: 'ID-1002', score: '24.5/26', maxPoints: 26},
        {responseId: 'gf-r3', studentName: 'سارة فهد', studentRef: 'ID-1003', score: '٢٤٫٥/٢٦', maxPoints: 26},
        {responseId: 'gf-r4', studentName: 'طالب نسخة قديمة', studentRef: 'ID-1004', score: '20/26', maxPoints: 26, contentVersionId: `${asmId}:v99`},
      ],
    }, Date.now());
    assert.equal(ing1.counts.inserted, 3, '3 valid rows ingested');
    assert.equal(ing1.counts.needsHumanMatching, 1);
    const vReject = ing1.needsHumanMatching.find(x => x.responseId === 'gf-r4');
    assert.ok(vReject, 'mismatched :v99 must be rejected into needsHumanMatching');
    assert.equal(vReject.status, 'rejected_version_mismatch');
    assert.equal(vReject.reason, 'assessment_version_mismatch');

    // Re-ingest exact same payload -> strictly idempotent (0 newly ingested, 3 noop replays)
    const ing2 = await ingestExternalResults(db, T1_ACTOR, {
      assessmentId: asmId,
      channel: 'google_forms',
      externalFormId: 'gf-form-stage6-001',
      rows: [
        {responseId: 'gf-r1', studentName: 'محمد علي', studentRef: 'ID-1001', score: '18/20', maxPoints: 20},
        {responseId: 'gf-r2', studentName: 'محمد علي', studentRef: 'ID-1002', score: '24.5/26', maxPoints: 26},
        {responseId: 'gf-r3', studentName: 'سارة فهد', studentRef: 'ID-1003', score: '٢٤٫٥/٢٦', maxPoints: 26},
      ],
    }, Date.now() + 1000);
    assert.equal(ing2.counts.inserted, 0);
    assert.equal(ing2.counts.noop, 3);

    // Reject score "0/0" (422) and non-:vN explicit contentVersionId mismatch
    await assert.rejects(
      () => ingestExternalResults(db, T1_ACTOR, {
        assessmentId: asmId,
        channel: 'google_forms',
        externalFormId: 'gf-form-zero',
        rows: [{responseId: 'gf-zero', studentName: 'طالب صفر', studentRef: 'ID-0', score: '0/0'}],
      }, Date.now() + 2000),
      e => e.status === 422 && e.code === 'invalid_external_max_points'
    );
    const badVerTag = await ingestExternalResults(db, T1_ACTOR, {
      assessmentId: asmId,
      channel: 'google_forms',
      externalFormId: 'gf-form-ver',
      rows: [{responseId: 'gf-v-bad', studentName: 'طالب إصدار خاطئ', studentRef: 'ID-99', score: '20/26', contentVersionId: `${asmId}_v0`}],
    }, Date.now() + 3000);
    assert.equal(badVerTag.counts.inserted, 0, 'non-:vN mismatched explicit contentVersionId must be rejected');
    assert.equal(badVerTag.counts.needsHumanMatching, 1);
    return {matchedCsv: 3, d1Inserted: 3, d1Noop: 3, versionRejected: 2, zeroRejected: true};
  });

  await check('FORM-02c detectFormsMapDrift detects renamed/removed/added/reordered/duplicate headers, ID drift, version mismatch & option-order changes', async () => {
    const map = [
      {questionId: 'q1', version: '2', formsIndex: 1, formsHeader: 'ما ناتج 7 × 8؟', points: 2, options: [{id: 'a', text: '54'}, {id: 'b', text: '56'}]},
      {questionId: 'q2', version: '2', formsIndex: 2, formsHeader: 'عاصمة المملكة؟', points: 2, options: [{id: 'a', text: 'الرياض'}, {id: 'b', text: 'جدة'}]},
      {questionId: 'q3', version: '2', formsIndex: 3, formsHeader: 'يغلي الماء عند 100؟', points: 2, options: [{id: 'a', text: 'صواب'}, {id: 'b', text: 'خطأ'}]},
    ];
    // Test 1: version mismatch + renamed + removed + added + duplicate + ID drift + option-order swap + option-text drift
    const drift = detectFormsMapDrift(
      map,
      ['عاصمة المملكة العربية؟', 'ما ناتج 7 × 8؟', 'يغلي الماء عند 100؟', 'يغلي الماء عند 100؟', 'عمود إضافي جديد'],
      {
        expectedVersion: '3',
        importedVersion: '2',
        importedQuestionIds: {'ما ناتج 7 × 8؟': 'q1_drifted'},
        importedOptions: {
          q1: ['56', '54'], // option order swapped (same texts!)
        },
      }
    );
    assert.equal(drift.hasDrift, true);
    assert.equal(drift.safeForAutoSkillAnalysis, false);
    assert.equal(drift.status, 'version_mismatch_blocked');
    assert.equal(drift.versionDrift, true);
    assert.equal(drift.idDrift.length, 1);
    assert.equal(drift.idDrift[0].importedQuestionId, 'q1_drifted');
    assert.ok(drift.reordered.length >= 1);
    assert.ok(drift.duplicateHeaders.length >= 1);
    assert.ok(drift.renamed.length >= 1);
    assert.ok(drift.added.length >= 1);
    assert.ok(drift.optionOrderChanged.some(o => o.questionId === 'q1'), 'must detect option-order swap on q1');

    // Test 2: option text drift detection on matched item
    const optDrift = detectFormsMapDrift(
      map,
      ['ما ناتج 7 × 8؟', 'عاصمة المملكة؟', 'يغلي الماء عند 100؟'],
      {
        importedOptions: {
          q1: ['56', '54'], // reordered only
          q2: ['مكة', 'المدينة'], // text modified!
        },
      }
    );
    assert.equal(optDrift.hasDrift, true);
    assert.ok(optDrift.optionOrderChanged.some(o => o.questionId === 'q1'));
    assert.ok(optDrift.optionTextDrifted.some(o => o.questionId === 'q2'));

    // Test 3: HTTP POST /api/wisaa/forms/drift-check forwards expectedVersion/importedVersion/importedQuestionIds/importedOptions!
    const httpDrift = await req('/api/wisaa/forms/drift-check', {
      method: 'POST',
      data: {
        questionMap: map,
        headers: ['عاصمة المملكة العربية؟', 'ما ناتج 7 × 8؟', 'يغلي الماء عند 100؟', 'يغلي الماء عند 100؟', 'عمود إضافي جديد'],
        expectedVersion: '3',
        importedVersion: '2',
        importedQuestionIds: {'ما ناتج 7 × 8؟': 'q1_drifted'},
        importedOptions: {q1: ['56', '54']},
      },
    });
    assert.equal(httpDrift.status, 200);
    assert.equal(httpDrift.body.status, 'version_mismatch_blocked');
    assert.equal(httpDrift.body.versionDrift, true);
    assert.equal(httpDrift.body.idDrift.length, 1);
    assert.ok(httpDrift.body.optionOrderChanged.some(o => o.questionId === 'q1'));

    // Test 4: HTTP POST /api/wisaa/assessments/:id/external-results forwards optional drift guard cleanly
    const driftAsm = await req('/api/wisaa/assessments', {
      method: 'POST', session: T1S, data: {
        title: 'اختبار فحص الانحراف عند الاستيراد', status: 'assigned', formCount: 1,
        questions: [{id: 'q1', type: 'mcq', stem: 'ما ناتج 7 × 8؟', points: 2, options: [{id: 'a', text: '54'}, {id: 'b', text: '56'}], answerKey: 'b'}],
      },
    });
    assert.equal(driftAsm.status, 201);
    const driftBlockRes = await req(`/api/wisaa/assessments/${driftAsm.body.assessment.id}/external-results`, {
      method: 'POST', session: T1S, data: {
        channel: 'ms_forms', externalFormId: 'ms-drift-1', enforceDriftGuard: true,
        questionMap: map, headers: ['ما ناتج 7 × 8؟'], expectedVersion: '3', importedVersion: '2',
        rows: [{responseId: 'dr-1', studentName: 'سالم', studentRef: 'DR-1', score: '2/2'}],
      },
    });
    assert.equal(driftBlockRes.status, 409);
    assert.equal(driftBlockRes.body.error, 'forms_map_drift_blocked');
    assert.equal(driftBlockRes.body.driftCheck.versionDrift, true);
    return {status: drift.status, idDrift: drift.idDrift.length, optionOrderChanged: optDrift.optionOrderChanged.length, optionTextDrifted: optDrift.optionTextDrifted.length, httpDriftForwarded: true};
  });

  // =========================================================================
  // SHARE-01 & SHARE-02: Localhost QR Leak Fix, Separation, Revoke/Expiry, RBAC, Bundle
  // =========================================================================
  await check('SHARE-01a blocks http://127.0.0.1:51708/wisaa/exam, localhost, IPv6/LAN, non-HTTPS, unsaved links, PII/answer keys & teacher paths', async () => {
    const blockedCases = [
      ['http://127.0.0.1:51708/wisaa/exam', 'missing_saved_share_code'],
      ['http://127.0.0.1:51708/wisaa/exam?code=ABCD1234', 'local_or_unreachable_origin'],
      ['http://localhost:8787/wisaa/exam?code=ABCD1234', 'local_or_unreachable_origin'],
      ['http://[::1]:8787/wisaa/exam?code=ABCD1234', 'local_or_unreachable_origin'],
      ['https://[::ffff:127.0.0.1]/wisaa/exam?code=ABCD1234', 'local_or_unreachable_origin'],
      ['https://[::ffff:192.168.1.1]/wisaa/exam?code=ABCD1234', 'local_or_unreachable_origin'],
      ['https://[fe80::1]/wisaa/exam?code=ABCD1234', 'local_or_unreachable_origin'],
      ['https://[fc00::1]/wisaa/exam?code=ABCD1234', 'local_or_unreachable_origin'],
      ['https://[fd12:3456::1]/wisaa/exam?code=ABCD1234', 'local_or_unreachable_origin'],
      ['https://[::]/wisaa/exam?code=ABCD1234', 'local_or_unreachable_origin'],
      ['http://192.168.1.50/wisaa/exam?code=ABCD1234', 'local_or_unreachable_origin'],
      ['http://wisaa.sa/wisaa/exam?code=ABCD1234', 'local_or_unreachable_origin'],
      ['https://wisaa.sa/wisaa/exam', 'missing_saved_share_code'],
      ['https://wisaa.sa/wisaa/studio?code=ABCD1234', 'teacher_link_in_student_channel'],
      ['https://wisaa.sa/wisaa/model/nf-1/key?code=ABCD1234', 'invalid_student_destination'],
      ['https://wisaa.sa/wisaa/exam?code=ABCD1234&answerKey=opt_1', 'forbidden_key_or_pii_in_qr'],
      ['https://wisaa.sa/wisaa/exam?code=ABCD1234#%61nswerKey=opt_1', 'forbidden_key_or_pii_in_qr'],
      ['https://wisaa.sa/wisaa/exam?code=ABCD1234&showKey=1', 'forbidden_key_or_pii_in_qr'],
      ['https://wisaa.sa/wisaa/exam?code=ABCD1234&modelAnswer=42', 'forbidden_key_or_pii_in_qr'],
      ['https://wisaa.sa/wisaa/exam?code=ABCD1234&studentName=Ahmed', 'forbidden_key_or_pii_in_qr'],
      ['https://wisaa.sa/wisaa/exam?code=ABCD1234&email=test@school.sa', 'forbidden_key_or_pii_in_qr'],
      ['https://wisaa.sa/wisaa/exam?code=ABCD1234&nationalId=1012345678', 'forbidden_key_or_pii_in_qr'],
    ];
    for (const [url, expectedCode] of blockedCases) {
      const r = validateShareUrlForStudents(url, {savedStatus: 'assigned', assessmentId: 'asm_valid'});
      assert.equal(r.allowed, false, `URL must be blocked: ${url}`);
      assert.equal(r.code, expectedCode, `URL ${url} expected ${expectedCode}, got ${r.code}`);
    }

    // Valid HTTPS saved assigned student link must pass!
    const ok = validateShareUrlForStudents('https://wisaa.sa/wisaa/exam?code=ABCD1234', {savedStatus: 'assigned', assessmentId: 'asm_valid'});
    assert.equal(ok.allowed, true, JSON.stringify(ok));
    assert.equal(ok.isLocalPreview, false);

    // Same valid URL on a draft / revoked / expired assessment must be blocked
    assert.equal(validateShareUrlForStudents('https://wisaa.sa/wisaa/exam?code=ABCD1234', {savedStatus: 'draft', assessmentId: 'asm_valid'}).code, 'unsaved_exam_blocked');
    assert.equal(validateShareUrlForStudents('https://wisaa.sa/wisaa/exam?code=ABCD1234', {savedStatus: 'assigned', assessmentId: 'asm_valid', revokedAt: 1000, now: 2000}).code, 'share_link_revoked');
    assert.equal(validateShareUrlForStudents('https://wisaa.sa/wisaa/exam?code=ABCD1234', {savedStatus: 'assigned', assessmentId: 'asm_valid', expiresAt: 1000, now: 2000}).code, 'share_link_expired');
    return {blockedTested: blockedCases.length, validHttpsPassed: true};
  });

  await check('SHARE-01b D1 share lifecycle (draft 404 -> assigned/session 200 -> expired 410 -> revoked 410 -> rotation -> closed 409) & zero key/PII leak', async () => {
    const baseNow = Date.now();
    // 1. Draft assessment must NOT be accessible by students
    const draftRes = await req('/api/wisaa/assessments', {
      method: 'POST', session: T1S, data: {
        title: 'اختبار مسودة قبل النشر', status: 'draft', formCount: 2,
        questions: [{id: 'sh1', type: 'mcq', stem: 'سؤال تجريبي', points: 2, options: [{id: 'a', text: 'صح'}, {id: 'b', text: 'خطأ'}], answerKey: 'a', explanation: 'شرح سري'}],
      },
    });
    assert.equal(draftRes.status, 201);
    const asmId = draftRes.body.assessment.id;
    const origCode = draftRes.body.assessment.shareCode;
    await assert.rejects(() => getAssessmentByShareCode(db, origCode, {now: baseNow}), e => e.status === 404 && e.code === 'assessment_not_published');

    // 2. Assign (publish)
    await updateAssessmentShareState(db, T1_ACTOR, asmId, {action: 'assign'}, baseNow + 100);
    await assert.rejects(() => getAssessmentByShareCode(db, origCode, {now: baseNow + 150}), e => e.status === 401);
    const openSession = await startAssessmentSession(db, origCode, {studentName: 'طالب دورة المشاركة', studentRef: 'SHARE-LIFECYCLE'}, baseNow + 150);
    const open = await getAssessmentByShareCode(db, origCode, {now: baseNow + 200, sessionToken: openSession._sessionToken});
    assert.equal(open.status, 'assigned');
    const openJson = JSON.stringify(open);
    assert.ok(!openJson.includes('answerKey') && !openJson.includes('شرح سري'), 'student payload must strip keys and explanations');

    // 3. Set expiry in the past -> 410 share_link_expired
    await updateAssessmentShareState(db, T1_ACTOR, asmId, {expiresAt: baseNow + 500}, baseNow + 300);
    await assert.rejects(() => getAssessmentByShareCode(db, origCode, {now: baseNow + 1000}), e => e.status === 410 && e.code === 'share_link_expired');

    // 4. Clear expiry & revoke -> 410 share_link_revoked
    await updateAssessmentShareState(db, T1_ACTOR, asmId, {action: 'assign', expiresAt: null}, baseNow + 1100);
    await updateAssessmentShareState(db, T1_ACTOR, asmId, {action: 'revoke'}, baseNow + 1200);
    await assert.rejects(() => getAssessmentByShareCode(db, origCode, {now: baseNow + 1300}), e => e.status === 410 && e.code === 'share_link_revoked');

    // 5. Re-assign + rotate code -> old code 404, new code 200!
    await updateAssessmentShareState(db, T1_ACTOR, asmId, {action: 'assign'}, baseNow + 1400);
    const rotated = await updateAssessmentShareState(db, T1_ACTOR, asmId, {action: 'rotate_code'}, baseNow + 1500);
    assert.notEqual(rotated.shareCode, origCode);
    await assert.rejects(() => getAssessmentByShareCode(db, origCode, {now: baseNow + 1600}), e => e.status === 404);
    const rotatedSession = await startAssessmentSession(db, rotated.shareCode, {studentName: 'طالب الرمز الجديد', studentRef: 'SHARE-ROTATED'}, baseNow + 1550);
    const openNew = await getAssessmentByShareCode(db, rotated.shareCode, {now: baseNow + 1600, sessionToken: rotatedSession._sessionToken});
    assert.equal(openNew.shareCode, rotated.shareCode);

    // 6. Close -> 409 assessment_closed
    await updateAssessmentShareState(db, T1_ACTOR, asmId, {action: 'close'}, baseNow + 1700);
    await assert.rejects(() => getAssessmentByShareCode(db, rotated.shareCode, {now: baseNow + 1800}), e => e.status === 409 && e.code === 'assessment_closed');
    return {origCode, rotatedCode: rotated.shareCode};
  });

  await check('SHARE-01c role separation & cross-school isolation (guest/student 401, peer teacher 404, School B 403/404)', async () => {
    const asm = await req('/api/wisaa/assessments', {
      method: 'POST', session: T1S, data: {
        title: 'اختبار معزول للمدرسة أ', status: 'assigned', formCount: 1,
        questions: [{id: 'iso1', type: 'mcq', stem: '2+3؟', points: 2, options: [{id: 'a', text: '5'}, {id: 'b', text: '6'}], answerKey: 'a'}],
      },
    });
    const asmId = asm.body.assessment.id;

    // Guest (unauthenticated) cannot access teacher routes
    assert.equal((await req('/api/wisaa/assessments')).status, 401);
    assert.equal((await req(`/api/wisaa/assessments/${asmId}/submissions`)).status, 401);
    assert.equal((await req('/api/wisaa/plans')).status, 401);

    // Peer teacher T2 in same school cannot view T1's submissions or mutate share state
    assert.equal((await req(`/api/wisaa/assessments/${asmId}/submissions`, {session: T2S})).status, 404);
    await assert.rejects(() => updateAssessmentShareState(db, T2_ACTOR, asmId, {action: 'revoke'}), e => e.status === 404);

    // Cross-school Teacher B (School B) cannot access School A's assessment
    assert.equal((await req(`/api/wisaa/assessments/${asmId}/submissions`, {session: TBS})).status, 404);
    // Attempting to forge X-Wisaa-School=schoolA with Teacher B's cookie must be rejected 403!
    const forgedSchool = await req(`/api/wisaa/assessments/${asmId}/submissions`, {
      cookie: T_OTHER_SCHOOL.cookie, headers: {'X-Wisaa-School': schoolA},
    });
    assert.equal(forgedSchool.status, 403);
    await assert.rejects(() => updateAssessmentShareState(db, TB_ACTOR, asmId, {action: 'revoke'}), e => e.status === 404);

    // HTTP route verification: /share-state, /share-bundle-index, /supplementary-paper.docx (auth, school isolation, lifecycle, Stage-1 critical gate)
    assert.equal((await req(`/api/wisaa/assessments/${asmId}/share-state`, {method: 'POST', data: {action: 'revoke'}})).status, 401);
    assert.equal((await req(`/api/wisaa/assessments/${asmId}/share-bundle-index`)).status, 401);
    assert.equal((await req(`/api/wisaa/assessments/${asmId}/supplementary-paper.docx`)).status, 401);
    assert.equal((await req(`/api/wisaa/assessments/${asmId}/share-state`, {method: 'POST', session: T2S, data: {action: 'revoke'}})).status, 404);
    assert.equal((await req(`/api/wisaa/assessments/${asmId}/share-bundle-index`, {session: T2S})).status, 404);
    assert.equal((await req(`/api/wisaa/assessments/${asmId}/supplementary-paper.docx`, {session: T2S})).status, 404);
    assert.equal((await req(`/api/wisaa/assessments/${asmId}/share-state`, {method: 'POST', session: TBS, data: {action: 'revoke'}})).status, 404);
    assert.equal((await req(`/api/wisaa/assessments/${asmId}/share-bundle-index`, {cookie: T_OTHER_SCHOOL.cookie, headers: {'X-Wisaa-School': schoolA}})).status, 403);

    // Owner T1S can query share-bundle-index and mutate share-state (revoke -> 410 on join & shareActive=false on listings; assign + rotate_code -> old 404, new 200)
    const bundleRes = await req(`/api/wisaa/assessments/${asmId}/share-bundle-index`, {session: T1S});
    assert.equal(bundleRes.status, 200);
    assert.equal(bundleRes.body.schemaVersion, 'wisaa-share-bundle-index-v1');
    assert.equal(bundleRes.body.containsAnswerKeys, false);
    assert.equal(bundleRes.body.containsPii, false);

    const revRes = await req(`/api/wisaa/assessments/${asmId}/share-state`, {method: 'POST', session: T1S, data: {action: 'revoke', reason: 'انتهاء الحصة'}});
    assert.equal(revRes.status, 200);
    assert.equal(revRes.body.shareActive, false);
    assert.equal((await req(`/api/wisaa/assessments/join/${asm.body.assessment.shareCode}`)).status, 410);
    const listAfterRev = await req('/api/wisaa/assessments', {session: T1S});
    assert.equal(listAfterRev.body.assessments.find(x => x.id === asmId)?.shareActive, false);

    const rotRes = await req(`/api/wisaa/assessments/${asmId}/share-state`, {method: 'POST', session: T1S, data: {action: 'assign', rotateShareCode: true}});
    assert.equal(rotRes.status, 200);
    assert.equal(rotRes.body.shareActive, true);
    assert.notEqual(rotRes.body.shareCode, asm.body.assessment.shareCode);
    assert.equal((await req(`/api/wisaa/assessments/join/${asm.body.assessment.shareCode}`)).status, 404);
    const rotatedJoin = `/api/wisaa/assessments/join/${rotRes.body.shareCode}`;
    assert.equal((await req(rotatedJoin)).status, 401, 'Assigned assessment requires a student session');
    const rotatedStart = await req(rotatedJoin + '/start', {method: 'POST', data: {studentName: 'طالب الفصل أ', studentRef: 'ROTATED-HTTP'}});
    assert.equal(rotatedStart.status, 200);
    const rotatedCookie = rotatedStart.headers.get('Set-Cookie')?.split(';')[0];
    assert.ok(rotatedCookie);
    assert.equal((await req(rotatedJoin, {cookie: rotatedCookie})).status, 200);

    // GET /api/wisaa/assessments/:id/supplementary-paper.docx returns valid student DOCX (0 leaks) on valid partial exam
    const faithfulPartial = buildSchemaFaithful25At2Pts().filter(q => ['mcq', 'matching'].includes(q.type));
    const partAsm = await req('/api/wisaa/assessments', {
      method: 'POST', session: T1S, data: {title: 'اختبار بملحق ورقي', status: 'assigned', formCount: 1, questions: faithfulPartial},
    });
    assert.equal(partAsm.status, 201);
    const asmSupp = await req(`/api/wisaa/assessments/${partAsm.body.assessment.id}/supplementary-paper.docx`, {session: T1S, binary: true});
    assert.equal(asmSupp.status, 200);
    const asmSuppXml = await readDocxXmlText(asmSupp.bytes);
    assert.ok(asmSuppXml.includes('ورقة مكملة') && asmSuppXml.includes('جدول الربط والتصحيح الموحّد') && !asmSuppXml.includes('مفتاح الإجابة'));

    // Stage 1 critical-error gate blocks BOTH share-state assign AND supplementary-paper.docx on a draft with critical errors!
    const badDraft = await req('/api/wisaa/assessments', {
      method: 'POST', session: T1S, data: {
        title: 'مسودة بخطأ حسابي', status: 'draft', formCount: 1, subject: 'رياضيات',
        questions: [{id: 'bd1', type: 'mcq', stem: 'ما العدد الذي إذا قسمناه على 5 كان الناتج العدد نفسه؟', points: 2, options: [{id: 'opt_1', text: '10'}, {id: 'opt_2', text: '15'}, {id: 'opt_3', text: '20'}, {id: 'opt_4', text: '25'}], answerKey: '20'}],
      },
    });
    assert.equal(badDraft.status, 201);
    const badDraftId = badDraft.body.assessment.id;
    const assignBlocked = await req(`/api/wisaa/assessments/${badDraftId}/share-state`, {method: 'POST', session: T1S, data: {action: 'assign'}});
    assert.equal(assignBlocked.status, 422);
    assert.equal(assignBlocked.body.error, 'critical_question_errors');
    const suppBlocked = await req(`/api/wisaa/assessments/${badDraftId}/supplementary-paper.docx`, {session: T1S});
    assert.equal(suppBlocked.status, 422);
    assert.equal(suppBlocked.body.error, 'critical_question_errors');
    const suppPreviewOk = await req(`/api/wisaa/assessments/${badDraftId}/supplementary-paper.docx?preview=1`, {session: T1S, binary: true});
    assert.equal(suppPreviewOk.status, 200);

    return {guest: 401, peerTeacher: 404, crossSchoolForged: 403, httpShareLifecycle: true, stage1GatePreserved: true};
  });

  await check('SHARE-02 Share Bundle Index (invitation/poster/Word/PDF/forms codes), strict student vs colleague separation, zero PII/keys & mobile clipboard audit', async () => {
    const sampleAsm = {
      id: 'asm_bundle_test_1',
      title: 'اختبار العلوم النصفي',
      shareCode: 'SCI2026A',
      status: 'assigned',
      version: 2,
      forms: [
        {formId: 'f1', formCode: 'SCI2026A-A', labelAr: 'نموذج أ', questionCount: 10, totalPoints: 20},
        {formId: 'f2', formCode: 'SCI2026A-B', labelAr: 'نموذج ب', questionCount: 10, totalPoints: 20},
      ],
    };
    const pubBundle = buildShareBundleIndex(sampleAsm, {origin: 'https://wisaa.sa'});
    assert.equal(pubBundle.channels.student.allowed, true);
    assert.equal(pubBundle.channels.student.audience, 'student');
    assert.equal(pubBundle.channels.student.url, 'https://wisaa.sa/wisaa/exam?code=SCI2026A');
    assert.equal(pubBundle.channels.student.qrPayload, 'https://wisaa.sa/wisaa/exam?code=SCI2026A');
    assert.ok(pubBundle.channels.student.inviteTextAr.includes('SCI2026A'));
    assert.deepEqual(pubBundle.channels.student.posterFormats, ['9:16', '1:1']);
    assert.equal(pubBundle.channels.colleague.audience, 'colleague');
    assert.equal(pubBundle.channels.colleague.allowed, true);
    assert.notEqual(pubBundle.channels.student.url, pubBundle.channels.colleague.url);
    assert.equal(pubBundle.index.length, 2);
    assert.ok(pubBundle.index[0].studentDocxRef.endsWith('.docx') && pubBundle.index[0].studentPdfRef.endsWith('.pdf'));
    assert.equal(pubBundle.index[0].teacherKeyExcludedFromStudentBundle, true);
    assert.equal(pubBundle.containsAnswerKeys, false);
    assert.equal(pubBundle.containsPii, false);
    const pubStr = JSON.stringify(pubBundle);
    assert.ok(!pubStr.includes('answerKey') && !pubStr.includes('nationalId'));

    // Same assessment on local origin -> student channel MUST be blocked with local_or_unreachable_origin!
    const localBundle = buildShareBundleIndex(sampleAsm, {origin: 'http://127.0.0.1:51708'});
    assert.equal(localBundle.channels.student.allowed, false);
    assert.equal(localBundle.channels.student.isLocalPreview, true);
    assert.equal(localBundle.channels.student.url, null);
    assert.equal(localBundle.channels.student.qrPayload, null);
    assert.equal(localBundle.channels.student.code, 'local_or_unreachable_origin');

    // Audit mobile clipboard & Web Share support in wisaa-client.js
    const clientJs = await fs.readFile(path.join(root, 'cloudflare/published81/wisaa/wisaa-client.js'), 'utf8');
    assert.ok(clientJs.includes('navigator.clipboard') && clientJs.includes('setSelectionRange') && clientJs.includes('font-size:16px'), 'mobile iOS/Android clipboard compatibility');
    assert.ok(clientJs.includes('navigator.share') && clientJs.includes('AbortError'), 'Web Share API with graceful AbortError handling');
    assert.ok(clientJs.includes('window.WisaaShareGuard'), 'shared guard exposed for studio/wizard reuse');
    return {formsCount: pubBundle.index.length, localBlocked: localBundle.channels.student.code};
  });

  // =========================================================================
  // STUDENT-01: Idempotency, Timer/Deadline, Listening, 25-Types, Fractional/Rubric, Pre/Post, 500-Row CSV, Remediation
  // =========================================================================
  await check('STUDENT-01a D1 idempotency across double-click, refresh, network-drop retry & Device B resume (COUNT(*)===1) + dual-device draft conflict', async () => {
    const t0 = Date.now();
    const asm = await req('/api/wisaa/assessments', {
      method: 'POST', session: T1S, data: {
        title: 'اختبار التكرار وتعدد الأجهزة', status: 'assigned', formCount: 1,
        policy: {durationMinutes: 20, restricted: true},
        questions: [
          {id: 'dq1', type: 'mcq', stem: '5 × 5؟', points: 2, options: [{id: 'a', text: '25'}, {id: 'b', text: '20'}], answerKey: 'a'},
          {id: 'dq2', type: 'mcq', stem: '6 × 6؟', points: 2, options: [{id: 'a', text: '36'}, {id: 'b', text: '30'}], answerKey: 'a'},
        ],
      },
    });
    const asmId = asm.body.assessment.id;
    const code = asm.body.assessment.shareCode;

    // 1. Start session on Device A
    const sessA = await startAssessmentSession(db, code, {studentName: 'أحمد العتيبي', studentRef: 'STU-77'}, t0);
    const authA = {sessionToken: sessA._sessionToken};
    assert.equal(sessA.reloaded, false);
    assert.equal(sessA.draftVersion, 0);

    // 2. Save draft v1 on Device A, then v2 on Device A
    const d1 = await saveAssessmentDraft(db, code, {studentName: 'أحمد العتيبي', studentRef: 'STU-77', answers: {dq1: 'a'}, deviceId: 'dev-A', expectedDraftVersion: 0}, t0 + 5000, authA);
    assert.equal(d1.saved, true);
    assert.equal(d1.draftVersion, 1);
    const d2 = await saveAssessmentDraft(db, code, {studentName: 'أحمد العتيبي', studentRef: 'STU-77', answers: {dq1: 'a', dq2: 'b'}, deviceId: 'dev-A', expectedDraftVersion: 1}, t0 + 10000, authA);
    assert.equal(d2.saved, true);
    assert.equal(d2.draftVersion, 2);

    // 3. A stale client with the valid ownership credential cannot overwrite v2.
    const conflictRes = await saveAssessmentDraft(db, code, {studentName: 'أحمد العتيبي', studentRef: 'STU-77', answers: {dq1: 'b'}, deviceId: 'dev-B', expectedDraftVersion: 1}, t0 + 12000, authA);
    assert.equal(conflictRes.conflict, true, 'stale device must receive conflict:true');
    assert.equal(conflictRes.saved, false);
    assert.equal(conflictRes.serverDraftVersion, 2);
    assert.equal(conflictRes.serverDraft.answers.dq1, 'a', 'server draft must NOT be clobbered by stale device');

    // 4. Concurrent double-click submit via Promise.all!
    const [sub1, sub2] = await Promise.all([
      submitAssessmentAttempt(db, code, {studentName: 'أحمد العتيبي', studentRef: 'STU-77', answers: {dq1: 'a', dq2: 'a'}, clientSubmissionId: 'net-drop-key-01'}, t0 + 15000, authA),
      submitAssessmentAttempt(db, code, {studentName: 'أحمد العتيبي', studentRef: 'STU-77', answers: {dq1: 'a', dq2: 'a'}, clientSubmissionId: 'net-drop-key-02'}, t0 + 15005, authA),
    ]);
    assert.equal(sub1.submissionId, sub2.submissionId, 'concurrent double-click must converge to ONE submissionId');
    assert.ok(sub1.replayed !== sub2.replayed, 'exactly one is original and one is replayed');

    // 5. Retry after network drop (same clientSubmissionId) & retry from Device B (different clientSubmissionId)
    const retryNet = await submitAssessmentAttempt(db, code, {studentName: 'أحمد العتيبي', studentRef: 'STU-77', answers: {dq1: 'b', dq2: 'b'}, clientSubmissionId: 'net-drop-key-01'}, t0 + 20000, authA);
    const retryDevB = await submitAssessmentAttempt(db, code, {studentName: 'أحمد العتيبي', studentRef: 'STU-77', answers: {dq1: 'b', dq2: 'b'}, clientSubmissionId: 'device-b-key-99'}, t0 + 25000, authA);
    assert.equal(retryNet.submissionId, sub1.submissionId);
    assert.equal(retryNet.replayed, true);
    assert.equal(retryDevB.submissionId, sub1.submissionId);
    assert.equal(retryDevB.replayed, true);
    assert.equal(retryDevB.earned, null, 'restricted exam hides student receipt score until teacher release');

    // 6. Name/ref alone cannot resume; the original credential preserves the receipt and timer.
    await assert.rejects(startAssessmentSession(db, code, {studentName: 'أحمد العتيبي', studentRef: 'STU-77'}, t0 + 60000), error => error.status === 401);
    const afterRefresh = await startAssessmentSession(db, code, {studentName: 'أحمد العتيبي', studentRef: 'STU-77'}, t0 + 60000, authA);
    assert.ok(afterRefresh.submittedAt > 0);
    assert.ok(afterRefresh.submittedReceipt, 'reload after submit must immediately carry submittedReceipt');
    assert.equal(afterRefresh.submittedReceipt.submissionId, sub1.submissionId);
    assert.equal(afterRefresh.endsAt, sessA.endsAt, 'timer must NEVER reset across reload/device switch');

    // 7. Direct D1 SQL proof: EXACTLY 1 row in wisaa_assessment_submissions with original committed score 4/4!
    const countRow = await db.prepare('SELECT COUNT(*) AS c, MAX(earned) AS maxEarned FROM wisaa_assessment_submissions WHERE assessment_id=?').bind(asmId).first();
    assert.equal(Number(countRow.c), 1, 'D1 must contain EXACTLY 1 submission row after double-click + refresh + network retry + Device B');
    assert.equal(Number(countRow.maxEarned), 4, 'D1 committed row must preserve original score 4/4 (not overwritten by Device B retry b/b)');

    // 8. Same-millisecond cross-student receipt isolation (Student A earned=4, Student B earned=0 at identical ts)
    const asmSameMs = await req('/api/wisaa/assessments', {
      method: 'POST', session: T1S, data: {
        title: 'اختبار تصادم الملي ثانية', status: 'assigned', formCount: 1,
        questions: [{id: 'msq1', type: 'mcq', stem: '2 + 2 يساوي؟', points: 10, options: [{id: 'a', text: '4'}, {id: 'b', text: '5'}], answerKey: 'a'}],
      },
    });
    const codeMs = asmSameMs.body.assessment.shareCode;
    const sessMsA = await startAssessmentSession(db, codeMs, {studentName: 'طالب أ', studentRef: 'MS-A'}, t0 + 100);
    const sessMsB = await startAssessmentSession(db, codeMs, {studentName: 'طالب ب', studentRef: 'MS-B'}, t0 + 100);
    const authMsA = {sessionToken: sessMsA._sessionToken}, authMsB = {sessionToken: sessMsB._sessionToken};
    const sameTs = t0 + 5000;
    const subA = await submitAssessmentAttempt(db, codeMs, {studentName: 'طالب أ', studentRef: 'MS-A', answers: {msq1: 'a'}}, sameTs, authMsA);
    const subB = await submitAssessmentAttempt(db, codeMs, {studentName: 'طالب ب', studentRef: 'MS-B', answers: {msq1: 'b'}}, sameTs, authMsB);
    const reloadB = await startAssessmentSession(db, codeMs, {studentName: 'طالب ب', studentRef: 'MS-B'}, sameTs + 1000, authMsB);
    const replayB = await submitAssessmentAttempt(db, codeMs, {studentName: 'طالب ب', studentRef: 'MS-B', answers: {msq1: 'b'}}, sameTs + 2000, authMsB);
    assert.equal(reloadB.submittedReceipt?.submissionId, subB.submissionId, 'Student B reload must never leak Student A receipt');
    assert.equal(reloadB.submittedReceipt?.earned, 0);
    assert.equal(replayB.submissionId, subB.submissionId, 'Student B replay must never leak Student A receipt');
    assert.equal(replayB.earned, 0);

    // 9. Concurrent sessionless submission to a restricted assessment is rejected without writing.
    const asmDirect = await req('/api/wisaa/assessments', {
      method: 'POST', session: T1S, data: {
        title: 'اختبار تسليم متزامن بدون جلسة', status: 'assigned', formCount: 1, policy: {restricted: true},
        questions: [{id: 'dir1', type: 'mcq', stem: '3 + 3 يساوي؟', points: 5, options: [{id: 'a', text: '6'}, {id: 'b', text: '7'}], answerKey: 'a'}],
      },
    });
    const codeDir = asmDirect.body.assessment.shareCode;
    const unauthenticated = await Promise.allSettled([
      submitAssessmentAttempt(db, codeDir, {studentName: 'طالب مباشر', studentRef: 'DIR-1', answers: {dir1: 'a'}, clientSubmissionId: 'direct-key-123456'}, t0 + 7000),
      submitAssessmentAttempt(db, codeDir, {studentName: 'طالب مباشر', studentRef: 'DIR-1', answers: {dir1: 'a'}, clientSubmissionId: 'direct-key-123456'}, t0 + 7001),
    ]);
    assert.ok(unauthenticated.every(result => result.status === 'rejected' && result.reason.status === 401), 'Both requests without a session credential must be rejected');
    const dirCount = await db.prepare('SELECT COUNT(*) AS c FROM wisaa_assessment_submissions WHERE assessment_id=?').bind(asmDirect.body.assessment.id).first();
    assert.equal(Number(dirCount.c), 0, 'Unauthenticated submission must not create rows');
    return {submissionId: sub1.submissionId, dbCount: Number(countRow.c), dbEarned: Number(countRow.maxEarned), sameMsIsolated: true, sessionlessCount: Number(dirCount.c)};
  });

  await check('STUDENT-01b server timer & +15s deadline enforcement (grace accepted; late submit grades confirmed draft & archives late payload)', async () => {
    const t0 = Date.now();
    const asm = await req('/api/wisaa/assessments', {
      method: 'POST', session: T1S, data: {
        title: 'اختبار المؤقت والمهلة', status: 'assigned', formCount: 1,
        policy: {durationMinutes: 10},
        questions: [{id: 'tq1', type: 'mcq', stem: '2+2؟', points: 4, options: [{id: 'a', text: '4'}, {id: 'b', text: '9'}], answerKey: 'a'}],
      },
    });
    const asmId = asm.body.assessment.id;
    const code = asm.body.assessment.shareCode;

    // Student 1: submits within +10s grace window -> live answer accepted!
    const s1 = await startAssessmentSession(db, code, {studentName: 'طالب ضمن المهلة', studentRef: 'G-1'}, t0);
    const auth1 = {sessionToken: s1._sessionToken};
    assert.equal(s1.endsAt, t0 + 10 * 60_000);
    const s1Reload = await startAssessmentSession(db, code, {studentName: 'طالب ضمن المهلة', studentRef: 'G-1'}, t0 + 300_000, auth1);
    assert.equal(s1Reload.startedAt, t0, 'startedAt must stay locked on reload');
    assert.equal(s1Reload.endsAt, s1.endsAt, 'endsAt must stay locked on reload');
    const subGrace = await submitAssessmentAttempt(db, code, {studentName: 'طالب ضمن المهلة', studentRef: 'G-1', answers: {tq1: 'a'}}, s1.endsAt + 10_000, auth1);
    assert.equal(subGrace.lateSubmission, false);
    assert.equal(subGrace.earned, 4);

    // Student 2: confirms draft 'a' before deadline, then submits 'b' at +20s past deadline (outside +15s grace)
    const s2 = await startAssessmentSession(db, code, {studentName: 'طالب متأخر', studentRef: 'L-2'}, t0);
    const auth2 = {sessionToken: s2._sessionToken};
    await saveAssessmentDraft(db, code, {studentName: 'طالب متأخر', studentRef: 'L-2', answers: {tq1: 'a'}}, t0 + 400_000, auth2);
    const subLate = await submitAssessmentAttempt(db, code, {studentName: 'طالب متأخر', studentRef: 'L-2', answers: {tq1: 'b'}}, s2.endsAt + 20_000, auth2);
    assert.equal(subLate.lateSubmission, true);
    assert.equal(subLate.usedConfirmedDraft, true);
    assert.equal(subLate.earned, 4, 'late submit must grade confirmed pre-deadline draft (a=4), not late answer (b=0)');
    const sessRow = await db.prepare('SELECT late_payload_json FROM wisaa_exam_sessions WHERE assessment_id=? AND student_key=?')
      .bind(asmId, s2.studentKey).first();
    assert.ok(sessRow?.late_payload_json && sessRow.late_payload_json.includes('"tq1":"b"'), 'late payload must be preserved separately for teacher review');
    return {graceEarned: 4, lateDraftEarned: 4, latePayloadArchived: true};
  });

  await check('STUDENT-01c listening audio protection (no secret transcript/keys leaked; ttsText omitted when audio.url present; replay cap persisted)', async () => {
    const asm = await req('/api/wisaa/assessments', {
      method: 'POST', session: T1S, data: {
        title: 'اختبار الاستماع الآمن', status: 'assigned', formCount: 1,
        questions: [{
          id: 'lst1', type: 'listening', stem: 'استمع ثم أجب.',
          audio: {
            url: '/wisaa/audio/sample.mp3',
            ttsText: 'SECRET_TTS_TEXT_DO_NOT_LEAK',
            transcript: 'SECRET_TRANSCRIPT_DO_NOT_LEAK',
            script: 'SECRET_SCRIPT_DO_NOT_LEAK',
            lang: 'en-US',
            maxReplays: 2,
          },
          subQuestions: [
            {id: 'ls1', type: 'mcq', stem: 'What time?', options: [{id: 'o1', text: '9:00'}, {id: 'o2', text: '10:00'}], answerKey: 'o1', points: 2},
          ],
          answerKey: {ls1: 'o1'},
          explanation: 'SECRET_EXPLANATION',
        }],
      },
    });
    assert.equal(asm.status, 201);
    const code = asm.body.assessment.shareCode;
    const audioSession = await startAssessmentSession(db, code, {studentName: 'طالب الاستماع', studentRef: 'AUDIO-PROTECTION'});
    const studentView = await getAssessmentByShareCode(db, code, {sessionToken: audioSession._sessionToken});
    const raw = JSON.stringify(studentView);
    assert.ok(!raw.includes('SECRET_TRANSCRIPT_DO_NOT_LEAK'));
    assert.ok(!raw.includes('SECRET_SCRIPT_DO_NOT_LEAK'));
    assert.ok(!raw.includes('SECRET_TTS_TEXT_DO_NOT_LEAK'), 'ttsText must be omitted when audio.url is provided');
    assert.ok(!raw.includes('SECRET_EXPLANATION'));
    assert.ok(!raw.includes('answerKey'));
    assert.equal(studentView.selectedForm.items[0].audio.url, '/wisaa/audio/sample.mp3');
    assert.equal(studentView.selectedForm.items[0].audio.maxReplays, 2);

    // Check replay cap persistence across refresh in both catalog-play.js and wisaa-client.js
    const playJs = await fs.readFile(path.join(root, 'cloudflare/published81/wisaa/catalog-play.js'), 'utf8');
    const clientJs = await fs.readFile(path.join(root, 'cloudflare/published81/wisaa/wisaa-client.js'), 'utf8');
    assert.ok(playJs.includes('wisaa_play_audio_v1:'), 'catalog-play.js must persist audio replay counts in sessionStorage');
    assert.ok(clientJs.includes('wisaa_audio_tts_plays_'), 'wisaa-client.js must persist TTS listening replay counts in sessionStorage');
    return {strippedKeys: true, replayPersisted: true};
  });

  await check('STUDENT-01d save/restore & grading of ALL 25 question types + multi_select 4-option matrix', async () => {
    const all25 = buildSchemaFaithful25At2Pts();
    const asm = await req('/api/wisaa/assessments', {
      method: 'POST', session: T1S, data: {
        title: 'اختبار الأنواع الـ 25 الكامل', status: 'assigned', formCount: 1,
        questions: all25,
      },
    });
    assert.equal(asm.status, 201, JSON.stringify(asm.body));
    const code = asm.body.assessment.shareCode;
    const t0 = Date.now();
    const allTypesSession = await startAssessmentSession(db, code, {studentName: 'طالب شامل', studentRef: 'ALL-25'}, t0);
    const allTypesAuth = {sessionToken: allTypesSession._sessionToken};
    const served=allTypesSession.selectedForm.items;
    assert.equal(served.length,25);
    assert.ok(!JSON.stringify(served).includes('answerKey')&&!JSON.stringify(served).includes('sampleCorrectResponse'));
    for(const source of all25) {
      const item=served.find(q=>q.questionId===source.id);
      assert.equal(item.type,source.type);
      if(source.media?.svg)assert.equal(item.media.svg,source.media.svg);
      for(const entry of source.items||[])if(entry?.media?.svg)assert.equal(item.items.find(it=>it.id===entry.id).media.svg,entry.media.svg);
    }

    // Prepare correct response for every one of the 25 types
    const answers = {};
    for (const q of all25) answers[q.id] = q.sampleCorrectResponse;
    await saveAssessmentDraft(db, code, {studentName: 'طالب شامل', studentRef: 'ALL-25', answers}, t0 + 1000, allTypesAuth);
    const restored = await startAssessmentSession(db, code, {studentName: 'طالب شامل', studentRef: 'ALL-25'}, t0 + 2000, allTypesAuth);
    assert.deepEqual(restored.lastDraft.answers, answers, 'all 25 question type answers must round-trip through D1 draft save/restore verbatim');

    const sub = await submitAssessmentAttempt(db, code, {studentName: 'طالب شامل', studentRef: 'ALL-25', answers}, t0 + 3000, allTypesAuth);
    // 21 deterministic/composite types * 2 pts = 42 auto pts; 4 manual types (essay, guided_writing, rewrite, letter_tracing) = 8 pending manual pts -> total 50
    assert.equal(sub.maxPoints, 50);
    assert.equal(sub.pendingManualCount, 4, 'essay, guided_writing, rewrite, letter_tracing must remain pending manual');
    assert.equal(sub.autoGradedPoints, 42, 'all 21 deterministic/composite types must earn full 42/42');
    assert.equal(sub.finalEarned, null, 'finalEarned stays null until manual items are graded');

    // multi_select 4-option matrix (2 correct out of 4, worth 2 pts)
    const msQ = {
      id: 'ms4', type: 'multi_select', points: 2, stem: 'اختر العددين الأوليين',
      options: [{id: 'o1', text: '2'}, {id: 'o2', text: '3'}, {id: 'o3', text: '4'}, {id: 'o4', text: '6'}],
      answerKey: ['o1', 'o2'],
    };
    assert.equal(gradeResponse(msQ, ['o1', 'o2']).earnedPoints, 2, '2/2 exact -> 2');
    assert.equal(gradeResponse(msQ, ['o1', 'o2', 'o3', 'o4']).earnedPoints, 0, 'all 4 selected -> 0');
    assert.equal(gradeResponse(msQ, ['o1'], {partialCredit: true}).earnedPoints, 1, '1/2 right (partial) -> 1');
    assert.equal(gradeResponse(msQ, ['o1'], {scoringMode: 'exact'}).earnedPoints, 0, '1/2 right (exact) -> 0');
    assert.equal(gradeResponse(msQ, ['o1', 'o3'], {partialCredit: true}).earnedPoints, 0, '1 right + 1 wrong -> 0');
    return {typesRoundTripped: 25, autoPoints: sub.autoGradedPoints, pendingManual: sub.pendingManualCount};
  });

  await check('STUDENT-01e fractional + manual rubric grading & appeal audit trail (26-pt rehearsal: 2.5 provisional -> 4.5 -> appeal 3.5)', async () => {
    const asm = await req('/api/wisaa/assessments', {
      method: 'POST', session: T1S, data: {
        title: 'اختبار الكسور والمقالي 26 درجة', status: 'assigned', formCount: 1,
        questions: [
          {id: 'f1', type: 'mcq', stem: 'السؤال الأول كسري', points: 1.5, options: [{id: 'a', text: 'صح'}, {id: 'b', text: 'خطأ'}], answerKey: 'a'},
          {id: 'f2', type: 'true_false', stem: 'السؤال الثاني صواب وخطأ', points: 1, options: [{id: 't', text: 'صواب'}, {id: 'f', text: 'خطأ'}], answerKey: 't'},
          {id: 'f3', type: 'essay', stem: 'السؤال الثالث مقالي للتقييم اليدوي', points: 2, rubric: [{criterion: 'وضوح الفكرة', max: 2}]},
          {id: 'f4', type: 'mcq', stem: 'السؤال الرابع لاستكمال 26 درجة', points: 21.5, options: [{id: 'a', text: 'صح'}, {id: 'b', text: 'خطأ'}], answerKey: 'a'},
        ],
      },
    });
    assert.equal(asm.status, 201, JSON.stringify(asm.body));
    const asmId = asm.body.assessment.id;
    const code = asm.body.assessment.shareCode;

    // Submit: f1 correct (1.5), f2 correct (1), f3 essay pending (max 2), f4 wrong (0) -> provisional 2.5/26!
    const sub = await submitWithStartedSession(`/api/wisaa/assessments/join/${code}/submit`, {
      method: 'POST', data: {studentName: 'نورة سلمان', studentRef: 'FR-26', answers: {f1: 'a', f2: 't', f3: 'إجابة مقالية جيدة', f4: 'b'}},
    });
    assert.equal(sub.status, 201);
    assert.equal(sub.body.maxPoints, 26);
    assert.equal(sub.body.autoGradedPoints, 2.5);
    assert.equal(sub.body.pendingManualCount, 1);
    assert.equal(sub.body.finalEarned, null);
    const subId = sub.body.submissionId;

    // Grade manual essay = 2 -> final 4.5/26
    const g1 = await req(`/api/wisaa/assessments/${asmId}/submissions/${subId}/grade`, {
      method: 'POST', session: T1S, data: {questionId: 'f3', earnedPoints: 2, reason: 'استوفى معيار الفكرة بالكامل'},
    });
    assert.equal(g1.status, 200);
    assert.equal(g1.body.submission.earned, 4.5);
    assert.equal(g1.body.submission.pendingManualCount, 0);

    // Audited appeal: 2 -> 1 -> final 3.5/26 with 2 audit entries
    const g2 = await req(`/api/wisaa/assessments/${asmId}/submissions/${subId}/grade`, {
      method: 'POST', session: T1S, data: {questionId: 'f3', earnedPoints: 1, reason: 'مراجعة لجنة التصحيح — نقص مثال تطبيقي'},
    });
    assert.equal(g2.status, 200);
    assert.equal(g2.body.submission.earned, 3.5);
    assert.equal(g2.body.submission.auditTrail.length, 2);
    return {provisional: 2.5, graded: 4.5, afterAppeal: 3.5, auditEntries: 2};
  });

  await check('STUDENT-01f pre/post matched cohort analysis (2/5 -> 4/5 = +40pp, absentees & duplicate names separated)', async () => {
    const pre = [
      {studentRef: 'P-1', name: 'خالد علي', score: 2, maxScore: 5},
      {studentRef: 'P-2', name: 'خالد علي', score: 3, maxScore: 5},
      {studentRef: 'P-3', name: 'طالب غائب بعدي', score: 1, maxScore: 5},
      {name: 'اسم مكرر بلا رقم', score: 2, maxScore: 5},
      {name: 'اسم مكرر بلا رقم', score: 3, maxScore: 5},
    ];
    const post = [
      {studentRef: 'P-1', name: 'خالد علي', score: 4, maxScore: 5},
      {studentRef: 'P-2', name: 'خالد علي', score: 5, maxScore: 5},
      {studentRef: 'P-3', name: 'طالب غائب بعدي', score: 'غائب', maxScore: 5},
      {studentRef: 'P-4', name: 'طالب منقول جديد', score: 5, maxScore: 5},
      {name: 'اسم مكرر بلا رقم', score: 5, maxScore: 5},
    ];
    const cmp = analyzePrePostMatched(pre, post);
    assert.equal(cmp.matchedCount, 2, 'only P-1 and P-2 matched cleanly by explicit ID');
    assert.equal(cmp.deltaPercentagePoints, 40, '(40%->80% and 60%->100%) => +40pp exact');
    return {matchedCount: cmp.matchedCount, deltaPP: cmp.deltaPercentagePoints};
  });

  await check('STUDENT-01g 500-row batch submissions (199/200/201/500 boundary), keyset pagination, exact hand-computed stats & 500-row CSV export', async () => {
    const asm = await req('/api/wisaa/assessments', {
      method: 'POST', session: T1S, data: {
        title: 'اختبار الدفعة الكبيرة 500 طالب', status: 'assigned', formCount: 1,
        questions: [{id: 'b1', type: 'mcq', stem: 'سؤال', points: 20, options: [{id: 'a', text: 'أ'}, {id: 'b', text: 'ب'}], answerKey: 'a'}],
      },
    });
    const asmId = asm.body.assessment.id;
    const formCode = asm.body.assessment.forms[0].formCode;
    const baseTs = Date.now() - 600_000;

    // Seed 500 submissions directly into D1 with known scores (incl. fractional & duplicate display names with distinct studentRefs!)
    const expectedScores = [];
    const stmts = [];
    for (let i = 1; i <= 500; i++) {
      // Deterministic fractional score distribution in [0..20] step 0.5
      const score = ((i * 7) % 41) / 2;
      expectedScores.push(score);
      const name = i <= 4 ? 'محمد علي' : `طالب دفعة ${i}`;
      const ref = `BATCH-${String(i).padStart(4, '0')}`;
      const payload = JSON.stringify({
        submissionKind: 'digital',
        attendanceStatus: 'graded',
        formCode,
        summary: {autoGradedPoints: score, autoGradedMaxPoints: 20, pendingManualCount: 0, totalMaxPoints: 20, finalEarned: score},
        items: [{questionId: 'b1', type: 'mcq', gradingMode: 'deterministic', status: 'graded', earnedPoints: score, maxPoints: 20, isCorrect: score >= 20}],
      });
      stmts.push(
        db.prepare(
          `INSERT INTO wisaa_assessment_submissions
           (id, assessment_id, scope_id, student_name, student_ref, form_code, answers_json, earned, max_points, pending_manual, submitted_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)`
        ).bind(`sub_b_${String(i).padStart(4, '0')}`, asmId, `school:${schoolA}`, name, ref, formCode, payload, score, 20, 0, baseTs + i)
      );
    }
    for (let i = 0; i < stmts.length; i += 100) {
      await db.batch(stmts.slice(i, i + 100));
    }

    // Independent hand calculation of mean, median, min, max
    const sorted = [...expectedScores].sort((a, b) => a - b);
    const handMean = round2(expectedScores.reduce((a, b) => a + b, 0) / expectedScores.length);
    const handMedian = round2((sorted[249] + sorted[250]) / 2);
    const handMin = sorted[0];
    const handMax = sorted[sorted.length - 1];

    // Paginate with limit=200 to prove 199/200/201/500 boundaries have ZERO truncation!
    const collected = [];
    let cursor = null;
    let pages = 0;
    do {
      const q = cursor ? `?limit=200&cursor=${encodeURIComponent(cursor)}` : '?limit=200';
      const pageRes = await req(`/api/wisaa/assessments/${asmId}/submissions${q}`, {session: T1S});
      assert.equal(pageRes.status, 200);
      assert.equal(pageRes.body.totalSubmissions, 500);
      if (pages === 0) {
        assert.equal(pageRes.body.submissions.length, 200);
        assert.equal(pageRes.body.hasMore, true);
        assert.equal(pageRes.body.cohortSummary.counts.graded, 500);
        assert.equal(pageRes.body.cohortSummary.stats.mean, handMean);
        assert.equal(pageRes.body.cohortSummary.stats.median, handMedian);
        assert.equal(pageRes.body.cohortSummary.stats.min, handMin);
        assert.equal(pageRes.body.cohortSummary.stats.max, handMax);
      }
      collected.push(...pageRes.body.submissions);
      cursor = pageRes.body.nextCursor;
      pages += 1;
    } while (cursor && pages < 10);
    assert.equal(collected.length, 500, 'pagination must return all 500 records with zero truncation');
    assert.equal(new Set(collected.map(s => s.id)).size, 500, 'all 500 IDs must be unique across pages');

    // CSV export must contain header + all 500 rows (incl. all 4 same-name students with distinct refs!)
    const csvRes = await req(`/api/wisaa/assessments/${asmId}/submissions?format=csv`, {session: T1S, binary: true});
    assert.equal(csvRes.status, 200);
    const csvText = new TextDecoder().decode(csvRes.bytes);
    const csvRows = parseSimpleCsv(csvText);
    assert.equal(csvRows.length, 501, 'CSV must have 1 header + 500 student rows');
    const sameNameRows = csvRows.filter(r => r[1] === 'محمد علي');
    assert.equal(sameNameRows.length, 4, 'all 4 same-name students must stay distinct in CSV');
    assert.equal(new Set(sameNameRows.map(r => r[2])).size, 4, 'same-name students preserve distinct studentRefs');
    return {total: 500, pages, handMean, handMedian, csvDataRows: csvRows.length - 1};
  });

  await check('STUDENT-01h remediation plan lifecycle, student workbook DOCX (zero answer keys) & independent re-measurement', async () => {
    const sourcePayload = await syntheticInterventionPayload(db, T1S, {id: 'forms_remedial_1', title: 'خطة علاجية للكسور العشرية', maxScore: 5, focusSkills: ['decimals'], students: [
      {name: 'سالم راشد', studentRef: 'REM-1', score: 2}, {name: 'فهد ناصر', studentRef: 'REM-2', score: 2},
    ]});
    const conn = await req('/api/wisaa/analytics/connect-intervention', {method: 'POST', session: T1S, data: sourcePayload});
    assert.equal(conn.status, 201);
    const planId = conn.body.plan.id;

    // Workbook DOCX must be valid ZIP & contain ZERO answer keys
    const wb = await req(`/api/wisaa/plans/${planId}/workbook.docx`, {session: T1S, binary: true});
    assert.equal(wb.status, 200);
    const wbXml = await readDocxXmlText(wb.bytes);
    assert.ok(!wbXml.includes('مفتاح الإجابة'), 'remedial workbook must not leak answer keys');

    // Update plan + log execution + independent re-measurement (2/5 -> 4/5 = +40pp)
    const upd = await req(`/api/wisaa/plans/${planId}`, {
      method: 'PATCH', session: T1S, data: {
        operationId: 'forms_remedial_update_1', expectedVersion: conn.body.plan.version,
        assignedTo: 'معلم الرياضيات', dueDate: '2026-12-28', planStatus: 'active',
        executionEntry: {date: '2026-12-22', note: 'حصة دعم علاجية', attendedCount: 2},
      },
    });
    assert.equal(upd.status, 200);
    const rem = await req(`/api/wisaa/plans/${planId}/remeasure`, {
      method: 'POST', session: T1S, data: {
        operationId: 'forms_remedial_remeasure_1', expectedVersion: upd.body.plan.version,
        postMaxScore: 5,
        postRecords: [
          {name: 'سالم راشد', studentRef: 'REM-1', score: 4},
          {name: 'فهد ناصر', studentRef: 'REM-2', score: 4},
        ],
      },
    });
    assert.equal(rem.status, 200);
    assert.equal(rem.body.planStatus, 'remeasured');
    assert.equal(rem.body.remeasurement.matchedCount, 2);
    assert.equal(rem.body.remeasurement.deltaPercentagePoints, 40);
    return {workbookBytes: wb.bytes.length, deltaPP: rem.body.remeasurement.deltaPercentagePoints};
  });

  // Dispose first Miniflare instance before launching CDP dev server to keep Windows memory/disk fast
  await mf.dispose();

  // =========================================================================
  // REAL HEADLESS CHROME CDP VERIFICATION (Video 00:17, Localhost QR Block, Forms Gate)
  // =========================================================================
  const chromeBin = process.env.CHROME_BIN || process.env.NAFES_CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  let hasChrome = false;
  try { await fs.access(chromeBin); hasChrome = true; } catch {}

  if (hasChrome && !process.env.SKIP_CDP) {
    await check('CDP-01 real Chrome verification: localhost QR block (SHARE-01), Forms teacher-choice gate (FORM-01), and single receipt + hidden submit on submit & reload (STUDENT-01 video 00:17)', async () => {
      const serverPort = await getFreePort();
      const cdpPort = await getFreePort();
      const localOrigin = `http://127.0.0.1:${serverPort}`;
      const profileDir = path.join(root, '.sites-runtime', `wisaa-stage6-cdp-${process.pid}`);
      await fs.rm(profileDir, {recursive: true, force: true});
      await fs.mkdir(profileDir, {recursive: true});

      let serverLogs = '';
      const server = spawn(process.execPath, [
        path.join(root, 'scripts/dev-public81-draft.mjs'),
        '--no-build', '--host', '127.0.0.1', '--port', String(serverPort), '--teacher-qa', '--plan-qa',
      ], {cwd: root, stdio: ['ignore', 'pipe', 'pipe']});
      server.stdout.on('data', d => { serverLogs += String(d); });
      server.stderr.on('data', d => { serverLogs += String(d); });
      let browser = null;
      let cdp = null;
      try {
        await waitForServer(localOrigin, () => serverLogs.slice(-1500));
        browser = spawn(chromeBin, [
          '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars',
          `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${profileDir}`, 'about:blank',
        ], {stdio: 'ignore'});
        cdp = await openCdp(cdpPort);
        await cdp.send('Page.enable');
        await cdp.send('Runtime.enable');
        await cdp.send('Network.enable');

        // 1. Sign in as QA teacher-a
        await cdp.goto(localOrigin + '/qa-teacher.html');
        await cdp.waitFor('document.querySelector("button[name=action][value=teacher-a]") !== null', 'teacher-a login button');
        await cdp.click('button[name=action][value=teacher-a]');
        await sleep(800);

        // 2. Open Studio, parse sample (has MCQ + Essay), save assessment on 127.0.0.1
        await cdp.goto(localOrigin + '/wisaa/studio');
        await cdp.waitFor('document.getElementById("wisaa-account-bar")?.textContent.includes("مرحبًا")', 'studio signed-in');
        await cdp.click('#studio-parse-btn');
        await cdp.waitFor('(document.getElementById("studio-parse-out")?.textContent || "").includes("أسئلة صالحة")', 'studio parsed');

        // Verify FORM-01 Pre-Export Teacher Decision Gate before download!
        await cdp.click('#studio-forms-export-btn');
        const gateInfo = await cdp.waitFor(`(() => {
          const dl = document.getElementById('studio-forms-dl-zip');
          const txt = document.getElementById('studio-saved-out')?.textContent || '';
          const radios = document.querySelectorAll('input[name="forms-teacher-choice"]').length;
          if (!dl) return null;
          return {disabledBeforeChoice: dl.disabled, radios, hasPartialLabel: txt.includes('تصدير جزئي'), hasExt02: txt.includes('EXTERNAL/PENDING')};
        })()`, 'forms pre-export gate');
        assert.equal(gateInfo.hasExt02, true, 'Forms UI must show EXTERNAL/PENDING (EXT-02) honesty badge');
        if (gateInfo.radios > 0) {
          assert.equal(gateInfo.disabledBeforeChoice, true, 'Partial Forms export download must stay disabled until teacher explicitly chooses');
          await cdp.click('input[name="forms-teacher-choice"][value="proceed_partial_with_supplementary_paper"]');
          const enabledAfter = await cdp.runJs('document.getElementById("studio-forms-dl-zip")?.disabled === false');
          assert.equal(enabledAfter, true, 'Download unlocks immediately once teacher chooses');
        }

        // Save assessment and verify SHARE-01 localhost QR block!
        await cdp.click('#studio-save-asm-btn');
        const shareCheck = await cdp.waitFor(`(() => {
          const out = document.getElementById('studio-saved-out');
          if (!out) return null;
          const a = out.querySelector('a[href^="/wisaa/exam?code="]');
          const blocked = out.querySelector('[data-qr-blocked="local_or_unreachable_origin"]');
          if (!a || !blocked) return null;
          return {
            href: a.getAttribute('href'),
            blockedText: blocked.textContent || '',
            qrSvgCount: out.querySelectorAll('svg').length,
          };
        })()`, 'localhost QR block in Studio');
        assert.equal(shareCheck.qrSvgCount, 0, 'Studio MUST NOT render a student-ready QR SVG for 127.0.0.1!');
        assert.ok(shareCheck.blockedText.includes('معاينة محلية'), 'Must show explicit local preview warning');

        // 3. STUDENT-01 Video 00:17 check: load /wisaa/exam, answer, submit, verify ONE receipt & hidden submit button, THEN RELOAD & verify receipt persists with hidden submit button!
        await cdp.goto(localOrigin + shareCheck.href);
        await cdp.waitFor('document.getElementById("exam-load-btn") !== null', 'exam load button');
        await cdp.fill('#exam-student-name', 'سالم فيديو 17');
        await cdp.fill('#exam-student-ref', 'VID-0017');
        await cdp.click('#exam-load-btn');
        await cdp.waitFor('document.getElementById("exam-submit-btn") !== null && document.querySelectorAll("#exam-questions input[type=radio]").length >= 2', 'exam questions loaded');
        await cdp.click('#exam-questions input[type=radio]');
        await cdp.click('#exam-submit-btn');

        const afterSubmit = await cdp.waitFor(`(() => {
          const receipt = document.getElementById('exam-receipt');
          if (!receipt) return null;
          const btn = document.getElementById('exam-submit-btn');
          const inputs = [...document.querySelectorAll('#exam-questions input, #exam-questions textarea, #exam-questions select')];
          return {
            receiptCount: document.querySelectorAll('#exam-receipt').length,
            receiptText: receipt.textContent || '',
            submitHidden: Boolean(btn?.hidden),
            submitDisabled: Boolean(btn?.disabled),
            allInputsDisabled: inputs.every(el => el.disabled),
          };
        })()`, 'single committed receipt');
        assert.equal(afterSubmit.receiptCount, 1, 'must render EXACTLY ONE receipt');
        assert.ok(afterSubmit.receiptText.includes('تم تسليم الاختبار بنجاح'));
        assert.equal(afterSubmit.submitHidden, true, 'video 00:17 fix: #exam-submit-btn MUST be hidden after submit');
        assert.equal(afterSubmit.submitDisabled, true, 'video 00:17 fix: #exam-submit-btn MUST be disabled after submit');
        assert.equal(afterSubmit.allInputsDisabled, true, 'all answer inputs must lock after submit');

        // Reload page completely and re-enter same student -> must immediately show committed receipt & keep submit hidden!
        await cdp.goto(localOrigin + shareCheck.href);
        await cdp.waitFor('document.getElementById("exam-load-btn") !== null', 'exam load button after reload');
        await cdp.fill('#exam-student-name', 'سالم فيديو 17');
        await cdp.fill('#exam-student-ref', 'VID-0017');
        await cdp.click('#exam-load-btn');
        const afterReload = await cdp.waitFor(`(() => {
          const receipt = document.getElementById('exam-receipt');
          if (!receipt) return null;
          const btn = document.getElementById('exam-submit-btn');
          return {
            receiptCount: document.querySelectorAll('#exam-receipt').length,
            submitHidden: Boolean(btn?.hidden),
            submitDisabled: Boolean(btn?.disabled),
          };
        })()`, 'receipt immediately restored on reload');
        assert.equal(afterReload.receiptCount, 1);
        assert.equal(afterReload.submitHidden, true, 'reloaded submitted exam must keep submit hidden');
        assert.equal(afterReload.submitDisabled, true, 'reloaded submitted exam must keep submit disabled');

        // Verify client window.WisaaShareGuard live in real Chrome (destination allowlist, colleague separation, IPv6, encoded hash)
        const liveGuard = await cdp.runJs(`(() => {
          const g = window.WisaaShareGuard;
          return {
            hasGuard: Boolean(g),
            phishBlocked: !g.validateShareUrlForStudents('https://evil.example/phish', {audience: 'student'}).allowed,
            browseBlocked: !g.validateShareUrlForStudents('https://wisaa.sa/wisaa/browse', {audience: 'student'}).allowed,
            colleagueExamBlocked: !g.validateShareUrlForStudents('https://wisaa.sa/wisaa/exam?code=ABCD1234', {audience: 'colleague'}).allowed,
            ipv6MappedBlocked: !g.validateShareUrlForStudents('https://[::ffff:127.0.0.1]/wisaa/exam?code=ABCD1234', {audience: 'student'}).allowed,
            encodedHashBlocked: !g.validateShareUrlForStudents('https://wisaa.sa/wisaa/exam?code=ABCD1234#%61nswerKey=1', {audience: 'student'}).allowed,
            validHttpsAllowed: g.validateShareUrlForStudents('https://wisaa.sa/wisaa/exam?code=ABCD1234', {audience: 'student'}).allowed,
          };
        })()`);
        assert.deepEqual(liveGuard, {
          hasGuard: true,
          phishBlocked: true,
          browseBlocked: true,
          colleagueExamBlocked: true,
          ipv6MappedBlocked: true,
          encodedHashBlocked: true,
          validHttpsAllowed: true,
        }, 'Live Chrome WisaaShareGuard parity check failed: ' + JSON.stringify(liveGuard));

        assert.deepEqual(cdp.exceptions, [], 'zero uncaught browser exceptions');
        assert.deepEqual(cdp.consoleErrors, [], 'zero browser console errors');
        assert.deepEqual(cdp.http5xx, [], 'zero HTTP 5xx responses');
        return {
          localhostQrBlocked: true,
          formsGateVerified: gateInfo,
          video0017SubmitHidden: true,
          reloadReceiptRestored: true,
        };
      } finally {
        if (cdp) cdp.close();
        if (browser) try { browser.kill(); } catch {}
        try { server.kill(); } catch {}
        await sleep(300);
        await fs.rm(profileDir, {recursive: true, force: true}).catch(() => {});
      }
    });
  } else {
    console.log('SKIP CDP-01 (Chrome not found or SKIP_CDP=1)');
  }
} finally {
  try { await mf.dispose(); } catch {}
}

const passed = results.filter(r => r.ok).length;
const failed = results.filter(r => !r.ok);
console.log(`\nStage 6 (FORM-01/02, SHARE-01/02, STUDENT-01): ${passed}/${results.length} PASS`);
if (failed.length) {
  console.error('FAILED:', failed.map(f => `${f.name}: ${f.error}`).join('\n'));
  process.exit(1);
}
