import {wisaaCurrentStatements} from './generate-review81-schema.mjs';
import {syntheticLibraryProvenance, syntheticLibraryQuestion, syntheticVersionReview} from './wisaa-synthetic-library-fixture.mjs';
// Wisaa (وِساع — من Upgrade) Final Public-Release Candidate — Section 5 & Section 7 Verification Suite.
// Proves every application logic, multi-school/5-role permissions, known-answer math, edge-state,
// end-to-end 1-student/1-score DOCX traceability, exam-free initiative report, UX-A & UX-B requirement
// against the real built Cloudflare Worker + Miniflare D1 (including real SQLite server-restart persistence!).
//
// Usage:
//   node scripts/check-wisaa-rc-ops.mjs              (runs against .sites-runtime/public81-draft-build/canonical-worker.js)
//   node scripts/check-wisaa-rc-ops.mjs --from-source (bundles cloudflare/published81/public-entry.js in memory via esbuild)
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { Miniflare } from 'miniflare';
import { build as esbuild } from 'esbuild';
import { readZip } from '../cloudflare/published81/wisaa/zip.mjs';
import { QUESTION_TYPE_SAMPLES } from '../cloudflare/published81/wisaa/question-samples.mjs';
import { buildZipStored } from '../cloudflare/published81/wisaa/zip.mjs';

const root = path.resolve(import.meta.dirname, '..');

// Serve only real application-owned print assets from this canonical build.
// Keep the concurrent shared fixture's origin/method guards, without a new dependency.
async function printAssetFixture(request) {
  let url;
  try { url = new URL(typeof request === 'string' || request instanceof URL ? String(request) : request.url); }
  catch { return new Response('missing', {status: 404}); }
  const method = String(request?.method || 'GET').toUpperCase();
  if (url.origin !== origin || url.username || url.password || !['GET', 'HEAD'].includes(method)) return new Response('missing', {status: 404});
  const pathname = url.pathname;
  const allowed = /^\/fonts\/noto-arabic-(?:400|700)\.ttf$/.test(pathname)
    || /^\/assets\/wisaa-visuals\/fonts\/noto-(?:naskh-arabic|sans-latin)-(?:400|700)\.ttf$/.test(pathname)
    || pathname === '/assets/wisaa-visuals/yamal-mark.png';
  if (!allowed) return new Response('missing', {status: 404});
  try {
    const bytes = await fs.readFile(path.join(root, 'dist/public-draft/assets', pathname));
    return new Response(method === 'HEAD' ? null : bytes, {headers: {
      'Content-Type': pathname.endsWith('.png') ? 'image/png' : 'font/ttf',
      'Content-Length': String(bytes.byteLength), 'Cache-Control': 'no-store',
    }});
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return new Response('missing', {status: 404});
    throw error;
  }
}
const origin = 'https://wisaa-rc-ops.test';
const hex = n => crypto.randomBytes(n).toString('hex');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const docxVisibleText = xml => String(xml || '').replace(/<[^>]+>/g, '').replace(/[\u2066-\u2069\u200E\u200F]/g, '');
const day = 86_400_000;

async function loadWorkerCode() {
  if (process.env.WISAA_WORKER_PATH) {
    return fs.readFile(path.resolve(process.env.WISAA_WORKER_PATH), 'utf8');
  }
  if (!process.argv.includes('--from-source')) {
    return fs.readFile(path.join(root, '.sites-runtime/public81-draft-build/canonical-worker.js'), 'utf8');
  }
  const source = path.join(root, 'cloudflare/published81');
  const generated = path.join(root, '.sites-runtime/public81-draft-build');
  const plugins = [
    { name: 'published-kernel-patch', setup(b) { b.onResolve({ filter: /worker-v46\.js$/ }, () => ({ path: path.join(generated, 'worker-v46.js') })); } },
    { name: 'published-weekly-task-patch', setup(b) { b.onResolve({ filter: /weekly-report\.js$/ }, () => ({ path: path.join(generated, 'weekly-report.js') })); } },
    { name: 'published-pdf-notification-patch', setup(b) { b.onResolve({ filter: /pdf-assets\.js$/ }, () => ({ path: path.join(generated, 'pdf-assets.js') })); } },
    { name: 'published-content-review-patch', setup(b) { b.onResolve({ filter: /content-review\.js$/ }, () => ({ path: path.join(generated, 'content-review.js') })); } },
    {
      name: 'raw-product-browser-assets',
      setup(b) {
        b.onResolve({ filter: /\?raw$/ }, args => ({
          path: args.path === './school-report-filters.generated.js?raw'
            ? path.join(generated, 'school-report-filters.js')
            : path.resolve(args.resolveDir, args.path.slice(0, -4)),
          namespace: 'product-raw',
        }));
        b.onLoad({ filter: /.*/, namespace: 'product-raw' }, async args => ({ contents: await fs.readFile(args.path, 'utf8'), loader: 'text' }));
      },
    },
  ];
  const res = await esbuild({
    entryPoints: [path.join(source, 'public-entry.js')],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    charset: 'utf8',
    external: ['cloudflare:workers'],
    loader: { '.jpg': 'binary', '.png': 'binary' },
    plugins,
    minify: false,
  });
  return res.outputFiles[0].text;
}

// Minimal deterministic XLSX generator for Noor & Microsoft Forms import tests
function makeXlsx(sheets) {
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const colL = idx => {
    let n = idx + 1, out = '';
    while (n > 0) { const rem = (n - 1) % 26; out = String.fromCharCode(65 + rem) + out; n = Math.floor((n - 1) / 26); }
    return out;
  };
  const sst = [];
  const sstIdx = new Map();
  const addSst = str => {
    const k = String(str);
    if (!sstIdx.has(k)) { sstIdx.set(k, sst.length); sst.push(k); }
    return sstIdx.get(k);
  };
  const files = [];
  sheets.forEach((sh, si) => {
    const rowsXml = sh.rows.map((row, ri) => {
      const cells = row.map((v, ci) => {
        const ref = `${colL(ci)}${ri + 1}`;
        if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"><v>${v}</v></c>`;
        return `<c r="${ref}" t="s"><v>${addSst(v)}</v></c>`;
      }).join('');
      return `<row r="${ri + 1}">${cells}</row>`;
    }).join('');
    files.push({
      name: `xl/worksheets/sheet${si + 1}.xml`,
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowsXml}</sheetData></worksheet>`,
    });
  });
  files.push({
    name: 'xl/sharedStrings.xml',
    content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sst.length}" uniqueCount="${sst.length}">${sst.map(s => `<si><t>${esc(s)}</t></si>`).join('')}</sst>`,
  });
  files.push({
    name: 'xl/workbook.xml',
    content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
  });
  files.push({
    name: 'xl/_rels/workbook.xml.rels',
    content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId99" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
  });
  files.push({
    name: '_rels/.rels',
    content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  });
  files.push({
    name: '[Content_Types].xml',
    content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`,
  });
  return buildZipStored(files);
}

const workerCode = await loadWorkerCode();
const persistDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wisaa-rc-ops-d1-'));

// Controllable Workers AI stub for testing partial assistant workflow failure + idempotent retry (RC-05i)
let aiFailOnStepIndex = null;
let aiCallCounter = 0;

function createMiniflare({ withMockAi = false } = {}) {
  const aiWorker = `
    export default {
      async fetch(req) {
        const body = await req.json();
        return new Response(JSON.stringify(body), {headers: {'Content-Type': 'application/json'}});
      }
    };
  `;
  const base = {
    modules: [{type:'ESModule',path:'worker.js',contents:workerCode}],
    compatibilityDate: '2026-05-22',
    compatibilityFlags: ['nodejs_compat'],
    cf: false,
    telemetry: { enabled: false },
    d1Databases: { DB: 'wisaa-rc-ops-db' },
    d1Persist: persistDir,
    outboundService: async () => new Response('no outbound', { status: 503 }),
    serviceBindings: { ASSETS: printAssetFixture },
    bindings: {
      CLASSROOM_ENABLED: '1',
      CLASSROOM_SCHOOL_ENABLED: '1',
      CLASSROOM_PLANS_ENABLED: '1',
      CLASSROOM_ORIGIN: origin,
      GOOGLE_CLIENT_ID: 'fixture-only',
      GOOGLE_CLIENT_SECRET: 'fixture-only',
      WISAA_TEST_CLOCK: '1',
      CLASSROOM_ADMIN_EMAIL: 'admin@wisaa-rc.test',
    },
  };
  if (withMockAi) {
    base.wrappedBindings = undefined;
    // Inject a JS object binding for AI via serviceBindings? No, Miniflare bindings are JSON-serializable,
    // so we test partial workflow directly against wisaa-workflow.mjs on the real Miniflare D1 database below!
  }
  return new Miniflare(base);
}

let mf = createMiniflare();
let db = await mf.getD1Database('DB');

async function applySql(database, raw) {
  for (const s of raw.split('--> statement-breakpoint').map(x => x.trim()).filter(Boolean)) {
    await database.prepare(s).run();
  }
}

async function initSchema(database) {
  const meta = JSON.parse(await fs.readFile(path.join(root, 'cloudflare/published81/schema-metadata.json'), 'utf8')).result[0].results;
  for (const type of ['table', 'index', 'trigger']) {
    for (const row of meta.filter(r => r.type === type && r.sql && !/^(?:sqlite_|_cf_)/.test(r.name))) {
      await database.prepare(row.sql).run();
    }
  }
  for (const f of [
    'public82-content.sql', 'plans-schema.sql', 'school-readiness.sql', 'school-portfolio.sql',
    'wisaa/wisaa-schema.sql', 'wisaa/wisaa-schema-v2.sql', 'wisaa/wisaa-schema-v3.sql',
  ]) {
    await applySql(database, await fs.readFile(path.join(root, 'cloudflare/published81', f), 'utf8'));
  }
  for (const sql of await wisaaCurrentStatements()) await database.prepare(sql).run();
}

async function req(p, { method = 'GET', data, session, cookie, headers = {}, binary = false, mfInst = mf } = {}) {
  const ck = [session?.cookie, cookie].filter(Boolean).join('; ');
  const h = {
    ...(ck ? { Cookie: ck } : {}),
    ...(session?.school ? { 'X-Wisaa-School': session.school } : {}),
    ...(method !== 'GET' ? { Origin: origin, 'Sec-Fetch-Site': 'same-origin' } : {}),
    ...(method !== 'GET' && session?.csrf ? { 'X-CSRF-Token': session.csrf } : {}),
    ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...headers,
  };
  const res = await mfInst.dispatchFetch(origin + p, { method, headers: h, body: data !== undefined ? JSON.stringify(data) : undefined });
  if (binary) {
    const ab = await res.arrayBuffer();
    return { status: res.status, headers: res.headers, body: new Uint8Array(ab) };
  }
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: res.status, headers: res.headers, body };
}

async function startStudent(code, identity) {
  const started = await req(`/api/wisaa/assessments/join/${code}/start`, {method: 'POST', data: identity});
  assert.equal(started.status, 200, JSON.stringify(started.body));
  const cookie = started.headers.getSetCookie().find(c => c.startsWith(`__Secure-wisaa_exam_${code}=`))?.split(';')[0];
  assert.ok(cookie, 'student start must issue a scoped session cookie');
  return {...started, cookie};
}

async function makeUser(label, { email, name } = {}) {
  const id = hex(16), token = hex(32), csrf = hex(16), mail = email || `${label}@wisaa-rc.test`, now = Date.now();
  await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)')
    .bind(id, 'fx-' + id, mail, name || ('معلم ' + label), '', now).run();
  await db.prepare('INSERT INTO classroom_sessions VALUES(?,?,?,?)').bind(sha(token), id, csrf, now + 30 * day).run();
  await db.prepare('INSERT INTO classroom_access VALUES(?,?,?,?)').bind(mail, now + 30 * day, id, now).run();
  return { id, email: mail, name: name || ('معلم ' + label), token, cookie: '__Host-nafs_teacher=' + token, csrf };
}

async function makeSchool(schoolName, directorUser, teacherUsers = []) {
  const schoolId = 'sch_' + hex(8), now = Date.now();
  await db.prepare('INSERT INTO nafs_schools(id,name,created_by,created_at) VALUES(?,?,?,?)').bind(schoolId, schoolName, directorUser.id, now).run();
  await db.prepare('INSERT INTO nafs_school_members VALUES(?,?,?,?,?,?)').bind(directorUser.id, schoolId, 'principal', 1, now, 0).run();
  for (const t of teacherUsers) {
    await db.prepare('INSERT INTO nafs_school_members VALUES(?,?,?,?,?,?)').bind(t.id, schoolId, 'teacher', 1, now, 0).run();
  }
  return schoolId;
}

const results = [];
async function check(name, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    results.push({ name, pass: true, ms: Date.now() - t0, detail });
    console.log(`PASS [${Date.now() - t0}ms] ${name}`);
  } catch (err) {
    results.push({ name, pass: false, ms: Date.now() - t0, error: String(err?.stack || err) });
    console.error(`FAIL [${Date.now() - t0}ms] ${name}:`, err?.message || err);
    throw err;
  }
}

try {
  await initSchema(db);

  // Provision Two Synthetic Schools × 5 Roles
  const dirA = await makeUser('dirA', { name: 'مدير مدرسة الأمل' });
  const tA1 = await makeUser('tA1', { name: 'المعلم أحمد (مدرسة الأمل)' });
  const tA2 = await makeUser('tA2', { name: 'المعلمة ريم (مدرسة الأمل)' });
  const dirB = await makeUser('dirB', { name: 'مدير مدرسة النور' });
  const tB1 = await makeUser('tB1', { name: 'المعلم ماجد (مدرسة النور)' });
  const adminUser = await makeUser('platformAdmin', { email: 'admin@wisaa-rc.test', name: 'مشرف منصة وِساع' });

  const schoolA = await makeSchool('مدرسة الأمل النموذجية', dirA, [tA1, tA2]);
  const schoolB = await makeSchool('مدرسة النور الابتدائية', dirB, [tB1]);

  const S_DIR_A = { ...dirA, school: schoolA };
  const S_TA1 = { ...tA1, school: schoolA };
  const S_TA2 = { ...tA2, school: schoolA };
  const S_DIR_B = { ...dirB, school: schoolB };
  const S_TB1 = { ...tB1, school: schoolB };
  const S_ADMIN = { ...adminUser };
  // Exercise both denial and explicit school entitlement on an isolated fixture.
  const beforeGrant = await req('/api/wisaa/entitlements', {session: S_DIR_A});
  assert.equal(beforeGrant.body.entitlements.tier, 'teacher');
  assert.equal(beforeGrant.body.entitlements.canSchoolApprove, false);
  const grantTime = Date.now();
  await db.prepare("INSERT INTO classroom_plans (scope_type, scope_id, starts_at, expires_at, seats, revision, cancel_at) VALUES ('school', ?, ?, ?, 30, 1, NULL)")
    .bind(schoolA, grantTime - day, grantTime + 30 * day).run();
  const afterGrant = await req('/api/wisaa/entitlements', {session: S_DIR_A});
  assert.equal(afterGrant.body.entitlements.tier, 'school');
  assert.equal(afterGrant.body.entitlements.canSchoolApprove, true);
  console.log('PLAN', JSON.stringify([beforeGrant, afterGrant].map(({body}) => [body.entitlements.tier, body.entitlements.canSchoolApprove])));


  // Shared fixtures captured across checks for server-restart & revocation verification
  let journeyAssessmentId = null;
  let journeyReportId = null;
  let approvedJourneyReportVersion = null;
  let journeyPlanId = null;
  let journeyLiveId = null;
  let traceStudentName = 'خالد المنصور';
  let traceStudentRef = 'STD-2026-001';

  // =========================================================================
  // RC-01: Two Synthetic Schools × 5 Roles, Platform Admin Moderation, Isolation
  // =========================================================================
  await check('RC-01 two schools x 5 roles: /me admin flags, PII-free admin overview, moderation queue & cross-school/horizontal isolation', async () => {
    const meAdmin = await req('/api/wisaa/me', { session: S_ADMIN });
    assert.equal(meAdmin.status, 200);
    assert.equal(meAdmin.body.admin, true);
    assert.equal(meAdmin.body.platformAdmin, true);

    const meTeacher = await req('/api/wisaa/me', { session: S_TA1 });
    assert.equal(meTeacher.status, 200);
    assert.equal(meTeacher.body.admin, false);
    assert.equal(meTeacher.body.platformAdmin, false);
    assert.equal(meTeacher.body.role, 'teacher');

    const meDir = await req('/api/wisaa/me', { session: S_DIR_A });
    assert.equal(meDir.status, 200);
    assert.equal(meDir.body.role, 'director');
    assert.equal(meDir.body.admin, false);

    // Non-admins strictly blocked 403 on /api/wisaa/admin/overview; guests 401
    assert.equal((await req('/api/wisaa/admin/overview', { session: S_DIR_A })).status, 403);
    assert.equal((await req('/api/wisaa/admin/overview', { session: S_TA1 })).status, 403);
    assert.equal((await req('/api/wisaa/admin/overview', { session: S_TB1 })).status, 403);
    assert.equal((await req('/api/wisaa/admin/overview')).status, 401);

    // Cross-school header spoofing strictly blocked 403
    assert.equal((await req('/api/wisaa/reports', { session: { ...tB1, school: schoolA } })).status, 403);
    assert.equal((await req('/api/wisaa/assessments', { session: { ...tA1, school: schoolB } })).status, 403);

    // Teacher A1 creates: (1) private library item (must stay invisible to everyone else including admin),
    // (2) community library item (pending_review), (3) community Forms template (pending_review)
    const privLib = await req('/api/wisaa/library', {
      method: 'POST', session: S_TA1,
      data: { kind: 'lesson', title: 'مسودة خاصة سرية لمعلم الأمل', subject: 'الرياضيات', grade: 'ثالث متوسط', visibility: 'private', payload: { description: 'تحضير داخلي خاص' } },
    });
    assert.equal(privLib.status, 201);

    const commLib = await req('/api/wisaa/library', {
      method: 'POST', session: S_TA1,
      data: { kind: 'form', title: 'نموذج الكسور للمجتمع', subject: 'الرياضيات', grade: 'ثالث متوسط', visibility: 'private', provenance: syntheticLibraryProvenance, payload: { description: 'نموذج مراجع بدون بيانات طلاب', questions: [syntheticLibraryQuestion] } },
    });
    assert.equal(commLib.status, 201);
    const submitComm = await req(`/api/wisaa/library/${commLib.body.item.id}/publish`, {
      method: 'POST', session: S_TA1, data: { visibility: 'community' },
    });
    assert.equal(submitComm.status, 200);
    assert.equal(submitComm.body.item.reviewStatus, 'pending_review');

    const commForms = await req('/api/wisaa/forms/templates', {
      method: 'POST', session: S_TA1,
      data: {
        title: 'قالب Forms مجتمعي بانتظار المراجعة',
        subject: 'الرياضيات',
        grade: 'ثالث متوسط',
        visibility: 'community',
        duplicateUrl: 'https://forms.office.com/Pages/ShareFormPage.aspx?id=RC01COMM&sharetoken=TEST_ONLY_FIXTURE',
        questionMap: [{ formsIndex: 1, questionId: 'q1', header: 'ما ناتج 3+4؟', skillId: 'math-add' }],
      },
    });
    assert.equal(commForms.status, 201);
    assert.equal(commForms.body.template.reviewStatus, 'pending_review');

    // School B teacher CANNOT see pending community items OR School A's private item
    const bLibBefore = await req('/api/wisaa/library', { session: S_TB1 });
    assert.ok(!bLibBefore.body.items.some(i => i.id === commLib.body.item.id || i.id === privLib.body.item.id));
    const bFormsBefore = await req('/api/wisaa/forms/templates', { session: S_TB1 });
    assert.ok(!bFormsBefore.body.templates.some(t => t.id === commForms.body.template.id));

    // Platform Admin sees BOTH pending community items in /admin/overview AND list endpoints, NEVER private item
    const ov = await req('/api/wisaa/admin/overview', { session: S_ADMIN });
    assert.equal(ov.status, 200);
    assert.equal(ov.body.platformAdmin, true);
    assert.ok(ov.body.counts.schoolsCount >= 2);
    assert.ok(ov.body.moderationQueue.libraryItems.some(i => i.id === commLib.body.item.id));
    assert.ok(ov.body.moderationQueue.formsTemplates.some(t => t.id === commForms.body.template.id));
    assert.ok(!JSON.stringify(ov.body).includes('مسودة خاصة سرية لمعلم الأمل'), 'admin overview must NEVER leak private teacher items');

    const adminLibPending = await req('/api/wisaa/library?reviewStatus=pending_review', { session: S_ADMIN });
    assert.ok(adminLibPending.body.items.some(i => i.id === commLib.body.item.id));
    assert.ok(!adminLibPending.body.items.some(i => i.id === privLib.body.item.id));

    const adminFormsPending = await req('/api/wisaa/forms/templates?reviewStatus=pending_review', { session: S_ADMIN });
    assert.ok(adminFormsPending.body.templates.some(t => t.id === commForms.body.template.id));

    // Non-admin blocked from moderating Forms template
    assert.equal((await req(`/api/wisaa/forms/templates/${commForms.body.template.id}/review`, { method: 'POST', session: S_DIR_A, data: { reviewStatus: 'published' } })).status, 403);

    // Platform Admin approves both community resources -> now visible in School B!
    const appLib = await req(`/api/wisaa/library/${commLib.body.item.id}/publish`, {
      method: 'POST', session: S_ADMIN, data: { visibility: 'community', reviewStatus: 'published', review: syntheticVersionReview(submitComm.body.item.version) },
    });
    assert.equal(appLib.status, 200);
    assert.equal(appLib.body.item.reviewStatus, 'published');

    const appForms = await req(`/api/wisaa/forms/templates/${commForms.body.template.id}/review`, {
      method: 'POST', session: S_ADMIN, data: { reviewStatus: 'published' },
    });
    assert.equal(appForms.status, 200);
    assert.equal(appForms.body.template.reviewStatus, 'published');

    const bLibAfter = await req('/api/wisaa/library', { session: S_TB1 });
    assert.ok(bLibAfter.body.items.some(i => i.id === commLib.body.item.id));
    const bFormsAfter = await req('/api/wisaa/forms/templates', { session: S_TB1 });
    assert.ok(bFormsAfter.body.templates.some(t => t.id === commForms.body.template.id));

    return { schools: 2, adminModerationVerified: true };
  });

  // =========================================================================
  // RC-02: Full Class Journey -> 1-Student / 1-Score Trace to Exported Approved DOCX
  //        + Director-Issued Family Link + UX-B Missed Skill -> Editable Remedial Plan
  // =========================================================================
  await check('RC-02 full class journey: create/assign -> digital + paper/OMR + absent/unrecorded -> manual rubric -> director parent link -> UX-B -> remeasure -> approved DOCX trace', async () => {
    const questions = [
      {
        id: 'q_mcq_frac', type: 'mcq', skillId: 'جمع الكسور غير المتشابهة', points: 4,
        stem: 'ما ناتج 1/2 + 1/4 ؟',
        options: [{ id: 'a', text: '3/4' }, { id: 'b', text: '2/6' }, { id: 'c', text: '1/6' }, { id: 'd', text: '1/8' }],
        answerKey: 'a', explanation: 'نوحد المقام إلى 4 فتصبح 2/4 + 1/4 = 3/4.',
      },
      {
        id: 'q_short_ratio', type: 'short_answer', skillId: 'النسبة والتناسب', points: 2,
        stem: 'ما النسبة المئوية للكسر 1/2 ؟',
        answerKey: '50%', acceptedAnswers: ['50%', '50', '٥٠٪'],
      },
      {
        id: 'q_essay_explain', type: 'essay', skillId: 'تبرير خطوات الحل', points: 4,
        stem: 'اشرح بخطوات واضحة كيف تجمع كسرين بمقامين مختلفين.',
        rubric: [{ criterion: 'توحيد المقام', max: 2 }, { criterion: 'صحة الناتج', max: 2 }],
      },
    ];

    const created = await req('/api/wisaa/assessments', {
      method: 'POST', session: S_TA1,
      data: { title: 'تقويم الكسور الشامل — صف سادس أ', trackId: 'general-ed', formCount: 4, status: 'assigned', questions },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const asm = created.body.assessment;
    journeyAssessmentId = asm.id;
    const shareCode = asm.shareCode;

    // Cross-school & peer teacher isolation on saved assessment
    assert.equal((await req(`/api/wisaa/assessments/${asm.id}/submissions`, { session: S_TB1 })).status, 404);
    assert.equal((await req(`/api/wisaa/assessments/${asm.id}/submissions`, { session: S_TA2 })).status, 404);
    assert.equal((await req(`/api/wisaa/assessments/${asm.id}/submissions`, { session: S_DIR_A })).status, 200);

    // 1. Digital student submission: خالد المنصور (STD-2026-001) gets MCQ (4/4) + short_answer (2/2), essay pending manual
    const student = await startStudent(shareCode, {studentName: traceStudentName, studentRef: traceStudentRef});
    const joinRes = await req(`/api/wisaa/assessments/join/${shareCode}`, {cookie: student.cookie});
    assert.equal(joinRes.status, 200);
    const formA = joinRes.body.selectedForm;
    const mcqItem = formA.items.find(i => i.questionId === 'q_mcq_frac');
    const optCorrect = mcqItem.options.find(o => o.text === '3/4');

    const subDigital = await req(`/api/wisaa/assessments/join/${shareCode}/submit`, {
      method: 'POST', cookie: student.cookie,
      data: {
        studentName: traceStudentName,
        studentRef: traceStudentRef,
        formCode: formA.formCode,
        answers: {
          q_mcq_frac: optCorrect.id,
          q_short_ratio: '50%',
          q_essay_explain: 'أوجد المضاعف المشترك الأصغر للمقامين ثم أجمع البسطين.',
        },
      },
    });
    assert.equal(subDigital.status, 201);
    assert.equal(subDigital.body.pendingManualCount, 1);
    assert.equal(subDigital.body.autoGradedPoints, 6);
    assert.equal(subDigital.body.earned, null);

    // 2. Paper/OMR verified submission: نورة السبيعي (STD-2026-002) scores 4/10 (40% -> support) with missed skill
    const subPaper = await req(`/api/wisaa/assessments/${asm.id}/paper-submission`, {
      method: 'POST', session: S_TA1,
      data: {
        submissionKind: 'paper_omr',
        studentName: 'نورة السبيعي',
        studentRef: 'STD-2026-002',
        formCode: 'FORM-ب',
        score: 4,
        maxPoints: 10,
        teacherVerified: true,
        weaknessSkills: ['جمع الكسور غير المتشابهة'],
      },
    });
    assert.equal(subPaper.status, 201, JSON.stringify(subPaper.body));
    assert.equal(subPaper.body.submission.percent, 40);

    // 3. Explicit absent student: فيصل الحربي (STD-2026-003) -> NEVER 0%
    const subAbsent = await req(`/api/wisaa/assessments/${asm.id}/paper-submission`, {
      method: 'POST', session: S_TA1,
      data: { submissionKind: 'roster_status', attendanceStatus: 'absent', studentName: 'فيصل الحربي', studentRef: 'STD-2026-003', maxPoints: 10 },
    });
    assert.equal(subAbsent.status, 201);
    assert.equal(subAbsent.body.submission.earned, null);
    assert.equal(subAbsent.body.submission.status, 'absent');

    // 4. Explicit unrecorded student: سلمى الدوسري (STD-2026-004) -> strictly distinct from absent & grading
    const subUnrec = await req(`/api/wisaa/assessments/${asm.id}/paper-submission`, {
      method: 'POST', session: S_TA1,
      data: { submissionKind: 'roster_status', attendanceStatus: 'unrecorded', studentName: 'سلمى الدوسري', studentRef: 'STD-2026-004', maxPoints: 10 },
    });
    assert.equal(subUnrec.status, 201);
    assert.equal(subUnrec.body.submission.status, 'unrecorded');

    // Check submissions BEFORE manual grading: absent=1, unrecorded=1, grading=1, graded=1 + partialSampleWarningAr
    const subsPre = await req(`/api/wisaa/assessments/${asm.id}/submissions`, { session: S_TA1 });
    assert.equal(subsPre.status, 200);
    assert.equal(subsPre.body.cohortSummary.counts.graded, 1);
    assert.equal(subsPre.body.cohortSummary.counts.grading, 1);
    assert.equal(subsPre.body.cohortSummary.counts.absent, 1);
    assert.equal(subsPre.body.cohortSummary.counts.unrecorded, 1);
    assert.ok(subsPre.body.partialSampleWarningAr, 'partial sample warning must be shown while manual grading is pending');

    // 5. Manual rubric grading for خالد المنصور -> 2/4 on essay -> final score 8/10 (80% -> average tier, 60-84%!)
    const gradeRes = await req(`/api/wisaa/assessments/${asm.id}/submissions/${subDigital.body.submissionId}/grade`, {
      method: 'POST', session: S_TA1,
      data: { itemScores: [{ questionId: 'q_essay_explain', earnedPoints: 2, reason: 'توحيد مقام صحيح مع شرح جزئي للخطوة الأخيرة' }] },
    });
    assert.equal(gradeRes.status, 200);
    assert.equal(gradeRes.body.submission.earned, 8);
    assert.equal(gradeRes.body.submission.percent, 80);

    const subsPost = await req(`/api/wisaa/assessments/${asm.id}/submissions`, { session: S_TA1 });
    assert.equal(subsPost.body.gradedSubmissionsCount, 2);
    assert.equal(subsPost.body.pendingManualSubmissionsCount, 0);
    assert.equal(subsPost.body.cohortSummary.counts.absent, 1);
    assert.equal(subsPost.body.cohortSummary.counts.unrecorded, 1);
    assert.equal(subsPost.body.averageStudents.length, 1);
    assert.equal(subsPost.body.averageStudents[0].name, traceStudentName);
    assert.equal(subsPost.body.averageStudents[0].score, 8);
    assert.equal(subsPost.body.averageStudents[0].maxScore, 10);
    // UX-B: missedSkillsSummary populated!
    assert.ok(subsPost.body.missedSkillsSummary.some(sk => sk.skillId === 'جمع الكسور غير المتشابهة'));

    // 6. Director-issued school-wide family links (Role: parent + school-leader)
    const famKhaled = await req('/api/wisaa/family/links', {
      method: 'POST', session: S_DIR_A,
      data: { studentName: traceStudentName, studentRef: traceStudentRef, relationshipConfirmed: true },
    });
    assert.equal(famKhaled.status, 201);
    const claimKhaled = await req('/api/wisaa/family/claim', { method: 'POST', data: { code: famKhaled.body.pairingCode } });
    assert.equal(claimKhaled.status, 201);
    const gCookieKhaled = claimKhaled.headers.get('set-cookie').split(';')[0];
    const digKhaled = await req('/api/wisaa/family/digest', { cookie: gCookieKhaled });
    assert.equal(digKhaled.status, 200);
    assert.equal(digKhaled.body.recentItems.length, 1, 'director-issued school link must find teacherA1 submission for child');
    assert.equal(digKhaled.body.recentItems[0].percent, 80);
    assert.ok(!JSON.stringify(digKhaled.body).includes('نورة السبيعي'), 'parent digest must NEVER leak classmate names');

    const famAbsent = await req('/api/wisaa/family/links', {
      method: 'POST', session: S_DIR_A,
      data: { studentName: 'فيصل الحربي', studentRef: 'STD-2026-003', relationshipConfirmed: true },
    });
    const claimAbsent = await req('/api/wisaa/family/claim', { method: 'POST', data: { code: famAbsent.body.pairingCode } });
    const gCookieAbsent = claimAbsent.headers.get('set-cookie').split(';')[0];
    const digAbsent = await req('/api/wisaa/family/digest', { cookie: gCookieAbsent });
    assert.equal(digAbsent.status, 200);
    assert.equal(digAbsent.body.recentItems[0].attendanceStatus, 'absent');
    assert.equal(digAbsent.body.recentItems[0].percent, null, 'absent student must NEVER get 0% in parent digest');
    assert.ok(digAbsent.body.recentItems[0].statusAr.includes('غائب'));

    // 7. UX-B: Carry missed skill directly into editable remedial intervention with reassessment date
    const targetSkill = subsPost.body.missedSkillsSummary.find(sk => sk.skillId === 'جمع الكسور غير المتشابهة').skillId;
    const bundle = await req('/api/wisaa/analytics/connect-intervention', {
      method: 'POST', session: S_TA1,
      data: {
        ...subsPost.body.interventionPayload,
        operationId: 'rc_remedial_skill_1',
        subject: 'الرياضيات',
        grade: 'سادس ابتدائي',
        focusSkills: [targetSkill],
        assignedTo: 'المعلم أحمد (مدرسة الأمل)',
        dueDate: '2026-12-20',
        remedialActivities: [{
          skill: targetSkill,
          title: 'ورشة توحيد المقامات العملية',
          objective: 'رفع إتقان جمع الكسور غير المتشابهة إلى 80% فأكثر.',
          steps: ['نموذج بصري للكسور', 'تدريب موجّه', 'بطاقة تحقق مستقلة'],
        }],
      },
    });
    assert.equal(bundle.status, 201, JSON.stringify(bundle.body));
    journeyPlanId = bundle.body.plan.id;
    journeyReportId = bundle.body.report.id;
    assert.equal(bundle.body.plan.payload.dueDate, '2026-12-20');
    assert.equal(bundle.body.plan.payload.remeasurementCheck.scheduledDate, '2026-12-20');
    assert.equal(bundle.body.plan.payload.groups.average.length, 1);

    // Edit plan title & log execution evidence
    const editPlan = await req(`/api/wisaa/plans/${journeyPlanId}`, {
      method: 'PATCH', session: S_TA1,
      data: {
        operationId: 'rc_remedial_update_1', expectedVersion: bundle.body.plan.version,
        title: 'خطة علاجية محررة — جمع الكسور غير المتشابهة',
        dueDate: '2026-12-22',
        executionEntry: { note: 'تنفيذ ورشة توحيد المقامات العملية مع مجموعة الدعم', attendedCount: 2 },
      },
    });
    assert.equal(editPlan.status, 200);
    assert.equal(editPlan.body.plan.title, 'خطة علاجية محررة — جمع الكسور غير المتشابهة');
    assert.equal(editPlan.body.plan.payload.dueDate, '2026-12-22');

    // Workbook DOCX contains edited skill + reassessment date and ZERO classmate names/keys
    const wbRes = await req(`/api/wisaa/plans/${journeyPlanId}/workbook.docx`, { session: S_TA1, binary: true });
    assert.equal(wbRes.status, 200);
    const wbXml = docxVisibleText(new TextDecoder().decode((await readZip(wbRes.body)).get('word/document.xml')));
    assert.ok(wbXml.includes('ورشة توحيد المقامات العملية'));
    assert.ok(wbXml.includes('2026-12-22'));
    assert.ok(!wbXml.includes(traceStudentName) && !wbXml.includes('نورة السبيعي'));

    // 8. Independent reassessment matching BOTH support (نورة 40%->80% = +40pp) AND average (خالد 80%->100% = +20pp) -> avg +30pp; absent separated!
    const remRes = await req(`/api/wisaa/plans/${journeyPlanId}/remeasure`, {
      method: 'POST', session: S_TA1,
      data: {
        operationId: 'rc_remedial_remeasure_1', expectedVersion: editPlan.body.plan.version,
        postMaxScore: 10,
        postRecords: [
          { name: 'نورة السبيعي', score: 8, maxScore: 10 },
          { name: traceStudentName, score: 10, maxScore: 10 },
          { name: 'فيصل الحربي', score: 'غائب', maxScore: 10 },
        ],
      },
    });
    assert.equal(remRes.status, 200, JSON.stringify(remRes.body));
    assert.equal(remRes.body.remeasurement.matchedCount, 2, 'BOTH support and average students must be matched in remeasurement');
    assert.equal(remRes.body.remeasurement.deltaPercentagePoints, 30);

    // 9. Approve the version that includes the dated plan update and independent remeasurement.
    const currentReport = await req(`/api/wisaa/reports/${journeyReportId}`, {session: S_TA1});
    assert.equal(currentReport.status, 200);
    approvedJourneyReportVersion = currentReport.body.report.version;
    assert.equal(approvedJourneyReportVersion, bundle.body.report.version + 2, "plan execution and remeasurement each revise the linked draft exactly once");
    const submitRep = await req(`/api/wisaa/reports/${journeyReportId}/transition`, { method: 'POST', session: S_TA1, data: { action: 'submit' } });
    assert.equal(submitRep.status, 200);
    const selfApp = await req(`/api/wisaa/reports/${journeyReportId}/transition`, { method: 'POST', session: S_TA1, data: { action: 'approve', expectedVersion: approvedJourneyReportVersion } });
    assert.equal(selfApp.status, 403);
    const dirApp = await req(`/api/wisaa/reports/${journeyReportId}/transition`, { method: 'POST', session: S_DIR_A, data: { action: 'approve', expectedVersion: approvedJourneyReportVersion } });
    assert.equal(dirApp.status, 200);
    assert.equal(dirApp.body.report.approvalStatus, 'approved_internal');

    // Export WITHOUT ?version= must serve immutable approved v1 snapshot (NOT draft غير معتمدة!)
    const docxRes = await req(`/api/wisaa/reports/${journeyReportId}/export.docx`, { session: S_TA1, binary: true });
    assert.equal(docxRes.status, 200);
    const repXml = docxVisibleText(new TextDecoder().decode((await readZip(docxRes.body)).get('word/document.xml')));
    assert.ok(repXml.includes('النسخة المعتمدة رقم ' + approvedJourneyReportVersion), 'default export of approved report must serve approved snapshot');
    assert.ok(!repXml.includes('غير معتمدة'), 'approved report export must NOT contradict itself with غير معتمدة');
    // End-to-end 1-student & 1-score trace inside exported Word DOCX!
    assert.ok(repXml.includes(traceStudentName), 'traced student name must appear in exported DOCX');
    assert.ok(repXml.includes(traceStudentRef), 'traced student ref must appear in exported DOCX');
    assert.ok(repXml.includes('8 من 10'), 'traced student exact score/maxScore must appear in exported DOCX');
    assert.ok(repXml.includes('80%'), 'traced student exact percentage must appear in exported DOCX');
    assert.ok(repXml.includes('نورة السبيعي') && repXml.includes('4 من 10'), 'support student trace must appear in DOCX');
    assert.ok(repXml.includes('غائب (دون احتساب صفر)'), 'absent status must remain explicit in DOCX');
    assert.ok(repXml.includes('ورشة توحيد المقامات العملية') && repXml.includes('2026-12-20'), 'intervention matrix with reassessment date must appear in DOCX');

    return { assessmentId: journeyAssessmentId, planId: journeyPlanId, reportId: journeyReportId, tracedStudent: traceStudentName, tracedScore: '8/10 (80%)' };
  });

  // =========================================================================
  // RC-03: Exam-Free Initiative Report from Activity Evidence (wisaa.initiative_evidence.v1)
  // =========================================================================
  await check('RC-03 exam-free initiative report from activity evidence (no exam): locked metrics, honest denominators, evidence & approved DOCX', async () => {
    // Reject empty/fabricated initiative report
    const emptyRes = await req('/api/wisaa/reports/from-initiative', {
      method: 'POST', session: S_TA1,
      data: { initiativeId: 'init_empty', title: 'مبادرة فارغة', completedCount: 0, inProgressCount: 0 },
    });
    assert.equal(emptyRes.status, 422);
    assert.equal(emptyRes.body.error, 'initiative_evidence_required');

    // Seed an `initiative_evidence` record in `wisaa_operations` (contract with @learning-audio)
    const opId = 'init_op_rc03_001';
    const opPayload = {
      schema: 'wisaa.initiative_evidence.v1',
      initiativeId: 'reading-studio-ar',
      title: 'مبادرة استوديو الفهم القرائي العملي',
      subject: 'لغتي الخالدة',
      grade: 'ثاني متوسط',
      assignmentCode: 'INIT-7742',
      completedCount: 14,
      inProgressCount: 4,
      transferMasteryCount: 11,
      participantSnapshots: [
        { name: 'راشد العتيبي', studentRef: 'STD-INIT-01', status: 'completed', stepsCompleted: 4, totalSteps: 4, note: 'أتمّ مهمة نقل الأثر باستقلال' },
        { name: 'ليان القحطاني', studentRef: 'STD-INIT-02', status: 'in_progress', stepsCompleted: 2, totalSteps: 4, note: 'تعمل على خطوة الاستدلال' },
      ],
    };
    const now = Date.now();
    await db.prepare(
      `INSERT INTO wisaa_operations (scope_id, operation_id, owner_id, kind, input_hash, status, provider, result_json, last_error, created_at, updated_at)
       VALUES (?,?,?,'initiative_evidence','rc03hash','completed','activity-v1',?,NULL,?,?)`
    ).bind(`school:${schoolA}`, opId, tA1.id, JSON.stringify(opPayload), now, now).run();

    const initRep = await req('/api/wisaa/reports/from-initiative', {
      method: 'POST', session: S_TA1,
      data: {
        operationId: opId,
        observations: 'لوحظ تحسن واضح في تلخيص الفقرات واستخراج الفكرة الرئيسة خلال التطبيق الصفي.',
        evidenceItems: [
          { proofType: 'execution', title: 'نموذج بطاقة استوديو القراءة المنجزة', occurredOn: '2026-12-03', sourceUrl: 'https://drive.google.com/file/d/init-sample/view' },
          { proofType: 'impact', title: 'عينات مهمة نقل الأثر المستقلة (11 طالبًا)', occurredOn: '2026-12-04' },
        ],
      },
    });
    assert.equal(initRep.status, 201, JSON.stringify(initRep.body));
    assert.equal(initRep.body.examFree, true);
    assert.equal(initRep.body.report.family, 'programs_initiatives');
    assert.equal(initRep.body.evidence.length, 2);
    assert.equal(initRep.body.report.sections[0].computed, true);
    assert.equal(initRep.body.report.sections[0].sourceRef, 'initiative:reading-studio-ar');

    // Locked computed section cannot be manually forged
    const repId = initRep.body.report.id;
    const tamper = await req(`/api/wisaa/reports/${repId}`, {
      method: 'PATCH', session: S_TA1,
      data: { expectedVersion: 1, section: { id: 'initiative_metrics', body: 'اكتمل 100% مزوّر' } },
    });
    assert.equal(tamper.status, 422);
    assert.equal(tamper.body.error, 'computed_section_locked');

    // Submit -> director approves -> export DOCX -> verify no-exam provenance + participants + evidence
    await req(`/api/wisaa/reports/${repId}/transition`, { method: 'POST', session: S_TA1, data: { action: 'submit' } });
    await req(`/api/wisaa/reports/${repId}/transition`, { method: 'POST', session: S_DIR_A, data: { action: 'approve', expectedVersion: 1 } });
    const docx = await req(`/api/wisaa/reports/${repId}/export.docx`, { session: S_TA1, binary: true });
    assert.equal(docx.status, 200);
    const xml = docxVisibleText(new TextDecoder().decode((await readZip(docx.body)).get('word/document.xml')));
    assert.ok(xml.includes('دون الحاجة لاختبار'), 'DOCX must clearly note exam-free initiative provenance');
    assert.ok(xml.includes('راشد العتيبي') && xml.includes('ليان القحطاني'), 'participant snapshots must trace to DOCX');
    assert.ok(xml.includes('نموذج بطاقة استوديو القراءة المنجزة'), 'linked execution evidence must appear in DOCX');
    assert.ok(xml.includes('النسخة المعتمدة رقم 1'));

    return { reportId: repId, completed: 14, inProgress: 4, examFree: true };
  });

  // =========================================================================
  // RC-04: Known-Answer Math (8/10 & 10/20 -> 65% Equal-Weight vs 60% Pooled 18/30)
  //        Consistent Across API, Assessment Submissions, Remedial Plan, Report & DOCX + Mixed Remeasurement
  // =========================================================================
  await check('RC-04 known-answer math: 8/10 & 10/20 -> 65% equal-weight vs 60% pooled (18/30) consistent across UI/API/plan/report/DOCX & mixed-max remeasurement', async () => {
    // 1. Direct cohort math API
    const cohortApi = await req('/api/wisaa/analyze/cohort', {
      method: 'POST',
      data: {
        records: [
          { studentId: 's1', name: 'سارة', score: 8, maxScore: 10 },
          { studentId: 's2', name: 'بدر', score: 10, maxScore: 20 },
          { studentId: 's3', name: 'غائب1', score: 'غائب', maxScore: 20 },
          { studentId: 's4', name: 'غير_مرصود1', score: 'لم يرصد', maxScore: 20 },
          { studentId: 's5', name: 'قيد_التصحيح1', score: 'grading', maxScore: 20 },
          { studentId: 's6', name: 'ناقص1', score: '', maxScore: 20 },
        ],
      },
    });
    assert.equal(cohortApi.status, 200);
    assert.equal(cohortApi.body.stats.equalWeightPercentMean, 65);
    assert.equal(cohortApi.body.stats.totalPointsRatioPercent, 60);
    assert.equal(cohortApi.body.stats.totalEarned, 18);
    assert.equal(cohortApi.body.stats.totalPossible, 30);
    assert.equal(cohortApi.body.counts.graded, 2);
    assert.equal(cohortApi.body.counts.absent, 1);
    assert.equal(cohortApi.body.counts.unrecorded, 1);
    assert.equal(cohortApi.body.counts.grading, 1);
    assert.equal(cohortApi.body.counts.missing, 1);

    // 2. Saved assessment with mixed-max paper submissions (8/10 & 10/20) + absent + unrecorded
    const asmRes = await req('/api/wisaa/assessments', {
      method: 'POST', session: S_TA1,
      data: {
        title: 'اختبار التحقق الرياضي (8/10 و 10/20)',
        status: 'assigned',
        formCount: 1,
        questions: [{ id: 'q1', type: 'numeric', skillId: 'المساحة', points: 10, stem: 'ما مساحة مربع ضلعه 3؟', answerKey: '9' }],
      },
    });
    assert.equal(asmRes.status, 201);
    const asmId = asmRes.body.assessment.id;
    await req(`/api/wisaa/assessments/${asmId}/paper-submission`, {
      method: 'POST', session: S_TA1,
      data: { submissionKind: 'paper_omr', studentName: 'سارة الحسن', studentRef: 'M-01', score: 8, maxPoints: 10, teacherVerified: true },
    });
    await req(`/api/wisaa/assessments/${asmId}/paper-submission`, {
      method: 'POST', session: S_TA1,
      data: { submissionKind: 'paper_omr', studentName: 'بدر السالم', studentRef: 'M-02', score: 10, maxPoints: 20, teacherVerified: true, weaknessSkills: ['المساحة'] },
    });
    await req(`/api/wisaa/assessments/${asmId}/paper-submission`, {
      method: 'POST', session: S_TA1,
      data: { submissionKind: 'roster_status', attendanceStatus: 'absent', studentName: 'طارق الغائب', studentRef: 'M-03', maxPoints: 20 },
    });

    const subs = await req(`/api/wisaa/assessments/${asmId}/submissions`, { session: S_TA1 });
    assert.equal(subs.body.cohortSummary.stats.equalWeightPercentMean, 65);
    assert.equal(subs.body.cohortSummary.stats.totalPointsRatioPercent, 60);
    assert.equal(subs.body.cohortSummary.stats.totalEarned, 18);
    assert.equal(subs.body.cohortSummary.stats.totalPossible, 30);
    assert.equal(subs.body.cohortSummary.counts.absent, 1);

    // 3. Connected Intervention -> Plan + Report + Exported DOCX must ALL carry 65% AND 60% (18/30)!
    const conn = await req('/api/wisaa/analytics/connect-intervention', {
      method: 'POST', session: S_TA1,
      data: {...subs.body.interventionPayload, operationId: 'rc_mixed_denominator_1'},
    });
    assert.equal(conn.status, 201);
    const planMetrics = conn.body.plan.payload.baseline.metrics;
    assert.equal(planMetrics.equalWeightPercentMean, 65);
    assert.equal(planMetrics.totalPointsRatioPercent, 60);
    assert.equal(planMetrics.totalEarned, 18);
    assert.equal(planMetrics.totalPossible, 30);

    const repDocx = await req(`/api/wisaa/reports/${conn.body.report.id}/export.docx`, { session: S_TA1, binary: true });
    assert.equal(repDocx.status, 200);
    const xml = docxVisibleText(new TextDecoder().decode((await readZip(repDocx.body)).get('word/document.xml')));
    assert.ok(xml.includes('65%'), 'DOCX must show 65% equal-weight mean');
    assert.ok(xml.includes('60%'), 'DOCX must show 60% pooled points ratio');
    assert.ok(xml.includes('18 من 30'), 'DOCX must show 18/30 pooled numerator/denominator');
    assert.ok(xml.includes('8 من 10') && xml.includes('10 من 20'), 'DOCX trace table must preserve distinct student denominators');

    // 4. Mixed-denominator remeasurement: سارة (8/10=80% -> 9/10=90%, +10pp) & بدر (10/20=50% -> 14/20=70%, +20pp) -> exact +15pp!
    const rem = await req(`/api/wisaa/plans/${conn.body.plan.id}/remeasure`, {
      method: 'POST', session: S_TA1,
      data: {
        operationId: 'rc_mixed_remeasure_1', expectedVersion: conn.body.plan.version,
        postRecords: [
          { name: 'سارة الحسن', score: 9, maxScore: 10 },
          { name: 'بدر السالم', score: 14, maxScore: 20 },
        ],
      },
    });
    assert.equal(rem.status, 200);
    assert.equal(rem.body.remeasurement.matchedCount, 2);
    assert.equal(rem.body.remeasurement.preMeanPercent, 65);
    assert.equal(rem.body.remeasurement.postMeanPercent, 80);
    assert.equal(rem.body.remeasurement.deltaPercentagePoints, 15);

    return { equalWeight: 65, pooled: 60, pooledFraction: '18/30', mixedMaxDeltaPP: 15 };
  });

  // =========================================================================
  // RC-05: Edge States & Failure-Mode Integrity (All 9 Edge Cases)
  // =========================================================================
  await check('RC-05 edge states: duplicate imports, interrupted submit, TEXT_TYPES rekey, ambiguous OMR, report re-versioning, offline account mismatch, assistant partial retry + cross-teacher block, revocation on all exports', async () => {
    // (a) Duplicate Noor & Forms Results imports (separate from Forms question export!)
    const noorBytes = makeXlsx([{ name: 'سادس أ', rows: [['اسم الطالب', 'الدرجة'], ['طالب أول', 16], ['طالب ثان', 'غائب']] }]);
    const noorB64 = Buffer.from(noorBytes).toString('base64');
    const n1 = await req('/api/wisaa/import/noor', { method: 'POST', session: S_TA1, data: { fileBase64: noorB64, maxScore: 20, persist: true } });
    const n2 = await req('/api/wisaa/import/noor', { method: 'POST', session: S_TA1, data: { fileBase64: noorB64, maxScore: 20, persist: true } });
    assert.equal(n1.status, 200);
    assert.equal(n1.body.persisted.reimport, false);
    assert.equal(n2.body.persisted.reimport, true);
    assert.equal(n1.body.persisted.importId, n2.body.persisted.importId);

    const formsBytes = makeXlsx([{ name: 'Sheet1', rows: [['ID', 'Name', 'Email', 'Total points'], ['r1','سارة', 'sara@school.test', 8], ['r2','بدر', 'badr@school.test', 10]] }]);
    const formsB64 = Buffer.from(formsBytes).toString('base64');
    const formsRoster = [{ name: 'سارة', email: 'sara@school.test' }, { name: 'بدر', email: 'badr@school.test' }, { name: 'وليد', email: 'waleed@school.test' }];
    const f1 = await req('/api/wisaa/import/forms', { method: 'POST', session: S_TA1, data: { fileBase64: formsB64, roster: formsRoster, maxScore: 10, persist: true, gradingConfirmed: true } });
    const f2 = await req('/api/wisaa/import/forms', { method: 'POST', session: S_TA1, data: { fileBase64: formsB64, roster: formsRoster, maxScore: 10, persist: true, gradingConfirmed: true } });
    assert.equal(f1.status, 200);
    assert.equal(f1.body.persisted.reimport, false);
    assert.equal(f2.body.persisted.reimport, true);
    assert.equal(f1.body.analysis.counts.graded, 2);
    assert.equal(f1.body.analysis.counts.unrecorded, 1);
    // Forms question export stays completely separate
    const qExport = await req('/api/wisaa/forms/export-package', {
      method: 'POST',
      data: { title: 'نقل أسئلة Forms', questions: QUESTION_TYPE_SAMPLES.slice(0, 3) },
    });
    assert.equal(qExport.status, 200);
    assert.equal(qExport.body.manifest.usesUndocumentedGraphApi, false);

    // (b) Interrupted digital submission on RESTRICTED assessment with clientSubmissionId retry
    const restAsm = await req('/api/wisaa/assessments', {
      method: 'POST', session: S_TA1,
      data: {
        title: 'اختبار مقيد + استعادة انقطاع + تعديل مفتاح نصي',
        status: 'assigned',
        restricted: true,
        formCount: 2,
        questions: [
          { id: 'q_txt_rekey', type: 'short_answer', skillId: 'المصطلحات', points: 5, stem: 'ما عاصمة المملكة العربية السعودية؟', answerKey: 'جدة', acceptedAnswers: ['جدة'] },
        ],
      },
    });
    assert.equal(restAsm.status, 201);
    const restId = restAsm.body.assessment.id;
    const restCode = restAsm.body.assessment.shareCode;
    const cSubId = 'esub_interrupted_retry_01';
    const retryStudent = await startStudent(restCode, {studentName: 'معاذ الزهراني', studentRef: 'R-001'});

    const firstSub = await req(`/api/wisaa/assessments/join/${restCode}/submit`, {
      method: 'POST', cookie: retryStudent.cookie,
      data: { studentName: 'معاذ الزهراني', studentRef: 'R-001', clientSubmissionId: cSubId, answers: { q_txt_rekey: 'الرياض' } },
    });
    assert.equal(firstSub.status, 201);
    assert.equal(firstSub.body.restricted, true);
    assert.equal(firstSub.body.earned, null, 'restricted exam must hide score');

    // Network retry with same clientSubmissionId -> idempotent replay (NOT 409 already_submitted, ZERO duplicate row!)
    const retrySub = await req(`/api/wisaa/assessments/join/${restCode}/submit`, {
      method: 'POST', cookie: retryStudent.cookie,
      data: { studentName: 'معاذ الزهراني', studentRef: 'R-001', clientSubmissionId: cSubId, answers: { q_txt_rekey: 'الرياض' } },
    });
    assert.equal(retrySub.status, 201);
    assert.equal(retrySub.body.replayed, true);
    assert.equal(retrySub.body.submissionId, firstSub.body.submissionId);
    assert.equal(retrySub.body.earned, null, 'replayed restricted receipt must keep score hidden');

    // A different clientSubmissionId cannot create a second attempt in the
    // already committed server session: return its immutable previous receipt.
    const dupSub = await req(`/api/wisaa/assessments/join/${restCode}/submit`, {
      method: 'POST', cookie: retryStudent.cookie,
      data: { studentName: 'معاذ الزهراني', studentRef: 'R-001', clientSubmissionId: 'esub_different_attempt_02', answers: { q_txt_rekey: 'الرياض' } },
    });
    assert.equal(dupSub.status, 201);
    assert.equal(dupSub.body.replayed, true);
    assert.equal(dupSub.body.submissionId, firstSub.body.submissionId);
    assert.equal(dupSub.body.earned, null);

    // (c) Changed Answer Key on TEXT_TYPES (`short_answer` with `acceptedAnswers`): 'جدة' -> 'الرياض'
    const beforeRekey = await req(`/api/wisaa/assessments/${restId}/submissions`, { session: S_TA1 });
    assert.equal(beforeRekey.body.totalSubmissions, 1, 'idempotent retry must NOT duplicate submission row');
    assert.equal(beforeRekey.body.submissions[0].earned, 0);

    const rekeyRes = await req(`/api/wisaa/assessments/${restId}/rekey`, {
      method: 'POST', session: S_TA1,
      data: { questionId: 'q_txt_rekey', newAnswerKey: 'الرياض', policy: 'regrade_all', reason: 'تصحيح مفتاح الإجابة النصية من جدة إلى الرياض' },
    });
    assert.equal(rekeyRes.status, 200, JSON.stringify(rekeyRes.body));
    assert.equal(rekeyRes.body.affectedCount, 1);
    assert.equal(rekeyRes.body.affectedSubmissions[0].recomputedEarned, 5);

    const afterRekey = await req(`/api/wisaa/assessments/${restId}/submissions`, { session: S_TA1 });
    assert.equal(afterRekey.body.submissions[0].earned, 5, 'TEXT_TYPES rekey must update acceptedAnswers and regrade to 5/5');

    // (d) Ambiguous OMR sheet rejected without explicit teacher verification, accepted once verified
    const ambigReject = await req(`/api/wisaa/assessments/${restId}/paper-submission`, {
      method: 'POST', session: S_TA1,
      data: {
        submissionKind: 'paper_omr',
        studentName: 'يوسف الحازمي',
        score: 4,
        maxPoints: 5,
        status: 'pending_teacher_review',
        needsReview: [{ issue: 'ambiguous_bubble', slot: 1 }],
      },
    });
    assert.equal(ambigReject.status, 422);
    assert.equal(ambigReject.body.error, 'omr_review_required');

    const ambigVerified = await req(`/api/wisaa/assessments/${restId}/paper-submission`, {
      method: 'POST', session: S_TA1,
      data: {
        submissionKind: 'paper_omr',
        studentName: 'يوسف الحازمي',
        score: 4,
        maxPoints: 5,
        status: 'pending_teacher_review',
        needsReview: [{ issue: 'ambiguous_bubble', slot: 1 }],
        teacherVerified: true,
      },
    });
    assert.equal(ambigVerified.status, 201);

    // (e) Previously approved report immutability & re-versioning + URL credential rejection
    const v1Before = await req(`/api/wisaa/reports/${journeyReportId}/export.docx?version=${approvedJourneyReportVersion}`, { session: S_TA1, binary: true });
    assert.equal(v1Before.status, 200);
    const v1Hash = sha(Buffer.from(v1Before.body));

    const editV2 = await req(`/api/wisaa/reports/${journeyReportId}`, {
      method: 'PATCH', session: S_TA1,
      data: { expectedVersion: approvedJourneyReportVersion, facts: 'تحديث المسودة بعد إعادة القياس البعدي المستقل للفوج المشترك (+30 نقطة مئوية).' },
    });
    assert.equal(editV2.status, 200);
    assert.equal(editV2.body.report.version, approvedJourneyReportVersion + 1);
    assert.equal(editV2.body.report.approvalStatus, 'not_submitted');

    // Reject credential-bearing evidence URL
    const badUrlEv = await req(`/api/wisaa/reports/${journeyReportId}/evidence`, {
      method: 'POST', session: S_TA1,
      data: { proofType: 'impact', title: 'رابط ببيانات اعتماد', sourceUrl: 'https://user:secret@example.com/file.pdf' },
    });
    assert.equal(badUrlEv.status, 400);

    // Default export while v2 is draft must show غير معتمدة, while ?version=1 stays byte-identical!
    const draftV2Docx = await req(`/api/wisaa/reports/${journeyReportId}/export.docx`, { session: S_TA1, binary: true });
    const draftV2Xml = docxVisibleText(new TextDecoder().decode((await readZip(draftV2Docx.body)).get('word/document.xml')));
    assert.ok(draftV2Xml.includes('مسودة الإصدار ' + (approvedJourneyReportVersion + 1) + ' — غير معتمدة'));
    const v1After = await req(`/api/wisaa/reports/${journeyReportId}/export.docx?version=${approvedJourneyReportVersion}`, { session: S_TA1, binary: true });
    assert.equal(sha(Buffer.from(v1After.body)), v1Hash, 'approved v1 snapshot DOCX must remain byte-for-byte immutable');

    // (f) Account switch before offline sync -> 403 offline_account_mismatch
    const mismatchSync = await req('/api/wisaa/offline/sync', {
      method: 'POST', session: S_TA2,
      data: {
        accountId: tA1.id, // queued while signed in as teacherA1, synced after switching to teacherA2!
        scopeId: `school:${schoolA}`,
        items: [{ clientOperationId: 'off_mismatch_001', kind: 'teacher_record', payload: { recordType: 'lesson_note', title: 'لا يجوز حفظها' } }],
      },
    });
    assert.equal(mismatchSync.status, 403);
    assert.equal(mismatchSync.body.error, 'offline_account_mismatch');

    // (g) Idempotent retry of partially completed assistant workflow + same-school cross-teacher hijack block!
    const { runWorkflow } = await import('../cloudflare/published81/wisaa/wisaa-workflow.mjs');
    const actorA1 = { teacherId: tA1.id, name: tA1.name, scopeId: `school:${schoolA}`, schoolId: schoolA, role: 'teacher', admin: false, account: { sessionHash: sha(tA1.token) } };
    const actorA2 = { teacherId: tA2.id, name: tA2.name, scopeId: `school:${schoolA}`, schoolId: schoolA, role: 'teacher', admin: false, account: { sessionHash: sha(tA2.token) } };
    let callNum = 0;
    const flakyEnv = {
      WISAA_AI_DAILY_LIMIT: '50',
      AI: {
        async run() {
          callNum += 1;
          if (callNum === 3) throw new Error('simulated_transient_ai_drop');
          return {
            response: {
              title: `مسودة خطوة ${callNum}`,
              objective: 'هدف تعليمي واضح ومحدد لقياس المهارة المستهدفة.',
              steps: ['الخطوة الأولى', 'الخطوة الثانية'],
              checkQuestion: 'سؤال تحقق مستقل',
            },
          };
        },
      },
    };
    const wfBody = { operationId: 'op_rc05_partial_retry_01', prompt: 'ابنِ حزمة دعم علاجي لمهارة الكسور المتكافئة', grade: 'سادس ابتدائي', subject: 'الرياضيات', skill: 'الكسور المتكافئة' };
    const partialRes = await runWorkflow(db, flakyEnv, actorA1, wfBody, Date.now());
    assert.equal(partialRes.status, 'partial');
    assert.equal(partialRes.steps.filter(s => s.state === 'saved').length, 2);
    const savedStep1Id = partialRes.steps[0].entityId;
    const savedStep2Id = partialRes.steps[1].entityId;

    // Cross-teacher in SAME school trying to reuse operationId with identical input MUST get 409 operation_id_conflict!
    await assert.rejects(
      () => runWorkflow(db, flakyEnv, actorA2, wfBody, Date.now()),
      err => err?.status === 409 && err?.code === 'operation_id_conflict'
    );

    // Owner retries same operationId -> finishes ONLY steps 3 & 4; steps 1 & 2 keep exact IDs (created ONCE!)
    const resumedRes = await runWorkflow(db, flakyEnv, actorA1, wfBody, Date.now() + 1000);
    assert.equal(resumedRes.status, 'completed');
    assert.equal(resumedRes.steps.filter(s => s.state === 'saved').length, 4);
    assert.equal(resumedRes.steps[0].entityId, savedStep1Id, 'step 1 must NOT be recreated on retry');
    assert.equal(resumedRes.steps[1].entityId, savedStep2Id, 'step 2 must NOT be recreated on retry');

    const wfCountRow = await db.prepare('SELECT COUNT(*) AS c FROM wisaa_entities WHERE scope_id=? AND operation_id=?')
      .bind(`school:${schoolA}`, wfBody.operationId).first();
    assert.equal(Number(wfCountRow.c), 4, 'linked drafts must be created EXACTLY ONCE');

    const replayRes = await runWorkflow(db, flakyEnv, actorA1, wfBody, Date.now() + 2000);
    assert.equal(replayRes.replayed, true);
    assert.deepEqual(replayRes.steps.map(s => s.entityId), resumedRes.steps.map(s => s.entityId));

    // Also create a live session for server-restart verification
    const liveRes = await req('/api/wisaa/live', {
      method: 'POST', session: S_TA1,
      data: { title: 'جلسة مراجعة قبل إعادة التشغيل', questions: [{ stem: '2 + 3 = ؟', options: ['4', '5', '6'], answer: 1 }] },
    });
    assert.equal(liveRes.status, 201);
    journeyLiveId = liveRes.body.id;

    return { duplicateImports: true, interruptedSubmitReplayed: true, textRekeyRegraded: true, ambiguousOmrGated: true, partialWorkflowExactOnce: 4 };
  });

  // =========================================================================
  // RC-06: UX-A Paired Student Variant + Exact Matching Answer Key Verification
  // =========================================================================
  await check('RC-06 UX-A: pair specific student variant (أ/ب/ج/د) directly with exact matching answer key (meta, student DOCX key-free, key DOCX, paired ZIP)', async () => {
    const metaA = await req(`/api/wisaa/assessments/${journeyAssessmentId}/variant-pack?form=أ&part=meta`, { session: S_TA1 });
    const metaB = await req(`/api/wisaa/assessments/${journeyAssessmentId}/variant-pack?form=ب&part=meta`, { session: S_TA1 });
    assert.equal(metaA.status, 200);
    assert.equal(metaB.status, 200);
    assert.equal(metaB.body.pairedVerified, true);
    assert.notEqual(metaA.body.formId, metaB.body.formId, 'Variant A and Variant B must have distinct formIds');

    // Student DOCX for Variant B: valid OOXML, contains Form B formId & questions, ZERO answer keys!
    const stuRes = await req(`/api/wisaa/assessments/${journeyAssessmentId}/variant-pack?form=ب&part=student&font=naskh&schoolName=${encodeURIComponent('مدرسة الأمل النموذجية')}`, { session: S_TA1, binary: true });
    assert.equal(stuRes.status, 200);
    const stuEntries = await readZip(stuRes.body);
    const stuXml = docxVisibleText(new TextDecoder().decode(stuEntries.get('word/document.xml')));
    // V9 keeps the full identity in document metadata and a compact matching code on the paper.
    assert.ok(new TextDecoder().decode(stuEntries.get('docProps/core.xml')).includes(metaB.body.formId), 'student DOCX metadata must retain the exact matching formId');
    const compactFormId = metaB.body.formId.length > 22 ? metaB.body.formId.slice(0, 7) + '…' + metaB.body.formId.slice(-8) : metaB.body.formId;
    const visibleParts = entries => docxVisibleText([...entries].filter(([name]) => /^word\/(?:document|header\d*|footer\d*)\.xml$/.test(name)).map(([, bytes]) => new TextDecoder().decode(bytes)).join(''));
    assert.ok(visibleParts(stuEntries).includes(compactFormId), 'student paper footer must show the compact matching identifier: ' + compactFormId);
    assert.ok(stuXml.includes('مدرسة الأمل النموذجية'), 'schoolName param must render without colliding with schoolId auth');
    assert.ok(!stuXml.includes('نوحد المقام إلى 4'), 'student DOCX must strictly strip explanations');
    assert.ok(!stuXml.includes('مفتاح إجابة المعلم'), 'student DOCX must contain zero teacher answer keys');

    // Key DOCX for Variant B: matches exact formId & version
    const keyRes = await req(`/api/wisaa/assessments/${journeyAssessmentId}/variant-pack?form=ب&part=key&font=naskh`, { session: S_TA1, binary: true });
    assert.equal(keyRes.status, 200);
    const keyEntries = await readZip(keyRes.body);
    const keyXml = docxVisibleText(new TextDecoder().decode(keyEntries.get('word/document.xml')));
    assert.ok(new TextDecoder().decode(keyEntries.get('docProps/core.xml')).includes(metaB.body.formId), 'teacher key metadata must match exact student variant formId');
    assert.ok(visibleParts(keyEntries).includes(compactFormId), 'teacher key footer must show the same compact matching identifier');
    assert.ok(keyXml.includes('نوحد المقام إلى 4'), 'teacher key DOCX includes explanation when explain=1');

    // Paired ZIP contains student DOCX + matching key DOCX + pairing manifest
    const zipRes = await req(`/api/wisaa/assessments/${journeyAssessmentId}/variant-pack?form=ب&part=zip&font=naskh`, { session: S_TA1, binary: true });
    assert.equal(zipRes.status, 200, new TextDecoder().decode(zipRes.body));
    const zEntries = await readZip(zipRes.body);
    assert.ok(zEntries.has('01-student-form-b.docx'));
    assert.ok(zEntries.has('02-teacher-key-form-b.docx'));
    assert.ok(zEntries.has('variant-pairing-manifest.json'));
    const manifest = JSON.parse(new TextDecoder().decode(zEntries.get('variant-pairing-manifest.json')));
    assert.equal(manifest.pairedVerified, true);
    assert.equal(manifest.formId, metaB.body.formId);
    assert.equal(manifest.formCode, metaB.body.formCode);

    return { formCode: manifest.formCode, formId: manifest.formId, zipEntries: [...zEntries.keys()] };
  });

  // =========================================================================
  // RC-07: Reopen After Real Server Restart (Persistent D1 SQLite)
  // =========================================================================
  await check('RC-07 reopen after server restart: dispose Miniflare #1, launch fresh Miniflare #2 on persisted D1, verify all entities & approved snapshots reopen cleanly', async () => {
    await mf.dispose();
    mf = createMiniflare();
    db = await mf.getD1Database('DB');

    const subsAfter = await req(`/api/wisaa/assessments/${journeyAssessmentId}/submissions`, { session: S_TA1 });
    assert.equal(subsAfter.status, 200);
    assert.equal(subsAfter.body.totalSubmissions, 4);
    assert.ok(subsAfter.body.submissions.some(s => s.studentName === traceStudentName && s.earned === 8));

    const plansAfter = await req('/api/wisaa/plans', { session: S_TA1 });
    assert.equal(plansAfter.status, 200);
    assert.ok(plansAfter.body.plans.some(p => p.id === journeyPlanId && p.payload.remeasurementResult?.deltaPercentagePoints === 30));

    const repAfter = await req(`/api/wisaa/reports/${journeyReportId}/export.docx?version=${approvedJourneyReportVersion}`, { session: S_TA1, binary: true });
    assert.equal(repAfter.status, 200);
    const xmlAfter = docxVisibleText(new TextDecoder().decode((await readZip(repAfter.body)).get('word/document.xml')));
    assert.ok(xmlAfter.includes(traceStudentName) && xmlAfter.includes('النسخة المعتمدة رقم ' + approvedJourneyReportVersion));

    const liveAfter = await req(`/api/wisaa/live/${journeyLiveId}`, { session: S_TA1 });
    assert.equal(liveAfter.status, 200);
    assert.equal(liveAfter.body.title, 'جلسة مراجعة قبل إعادة التشغيل');

    return { reopenedAssessment: true, reopenedPlan: true, reopenedApprovedSnapshot: true, reopenedLiveSession: true };
  });

  // =========================================================================
  // RC-08: D1 50-Byte LIKE Immunity (UUID v4 clientSubmissionId & Long Arabic Report Search)
  //        + Live Platform Admin Overview Counts (SME Approvals & Catalog Reports)
  // =========================================================================
  await check('RC-08 D1 LIKE-limit immunity (36-char UUID clientSubmissionId + >70-byte Arabic report search) & live admin overview SME/catalog-report counts', async () => {
    // 1. 36-char UUID v4 & 72-char clientSubmissionId must NEVER trigger D1 50-byte LIKE 503
    const uuidAsm = await req('/api/wisaa/assessments', {
      method: 'POST', session: S_TA1,
      data: {
        title: 'اختبار التحقق من معرّف UUID الطويل',
        status: 'assigned',
        restricted: true,
        formCount: 1,
        questions: [{ id: 'q_u1', type: 'numeric', skillId: 'الجمع', points: 2, stem: '1 + 1 = ؟', answerKey: '2' }],
      },
    });
    assert.equal(uuidAsm.status, 201);
    const uCode = uuidAsm.body.assessment.shareCode;
    const uuidV4 = '550e8400-e29b-41d4-a716-446655440000';
    const longId72 = 'sub_' + 'a1b2c3d4'.repeat(8) + 'abcd';
    const firstUuidStudent = await startStudent(uCode, {studentName: 'طالب معرّف طويل أول', studentRef: 'U-01'});

    const subUuid1 = await req(`/api/wisaa/assessments/join/${uCode}/submit`, {
      method: 'POST', cookie: firstUuidStudent.cookie,
      data: { studentName: 'طالب معرّف طويل أول', studentRef: 'U-01', clientSubmissionId: uuidV4, answers: { q_u1: '2' } },
    });
    assert.equal(subUuid1.status, 201, `36-char UUID submit failed: ${JSON.stringify(subUuid1.body)}`);
    const subUuidReplay = await req(`/api/wisaa/assessments/join/${uCode}/submit`, {
      method: 'POST', cookie: firstUuidStudent.cookie,
      data: { studentName: 'طالب معرّف طويل أول', studentRef: 'U-01', clientSubmissionId: uuidV4, answers: { q_u1: '2' } },
    });
    assert.equal(subUuidReplay.status, 201, `36-char UUID replay failed: ${JSON.stringify(subUuidReplay.body)}`);
    assert.equal(subUuidReplay.body.replayed, true);
    assert.equal(subUuidReplay.body.submissionId, subUuid1.body.submissionId);

    const longIdStudent = await startStudent(uCode, {studentName: 'طالب معرّف طويل ثان', studentRef: 'U-02'});
    const subLong72 = await req(`/api/wisaa/assessments/join/${uCode}/submit`, {
      method: 'POST', cookie: longIdStudent.cookie,
      data: { studentName: 'طالب معرّف طويل ثان', studentRef: 'U-02', clientSubmissionId: longId72, answers: { q_u1: '2' } },
    });
    assert.equal(subLong72.status, 201, `72-char clientSubmissionId failed: ${JSON.stringify(subLong72.body)}`);

    // 2. Long (>35-char / >70-UTF8-byte) Arabic report search must return 200 and match (NEVER 503!)
    const longTitle = 'تقرير متابعة نواتج التعلم لمهارات الكسور والهندسة والقياس في الصف السادس الابتدائي';
    const longRep = await req('/api/wisaa/reports', {
      method: 'POST', session: S_TA1,
      data: { family: 'learning_outcomes', title: longTitle, facts: 'وقائع موثقة لقياس نواتج التعلم في مهارات الكسور والهندسة.' },
    });
    assert.equal(longRep.status, 201);
    const longArabicQ = 'تقرير متابعة نواتج التعلم لمهارات الكسور والهندسة'; // 49 Arabic chars (~90 UTF-8 bytes!)
    const searchRes = await req(`/api/wisaa/reports?q=${encodeURIComponent(longArabicQ)}`, { session: S_TA1 });
    assert.equal(searchRes.status, 200, `long Arabic search failed: ${JSON.stringify(searchRes.body)}`);
    assert.ok(searchRes.body.reports.some(r => r.id === longRep.body.report.id), 'long Arabic query must match report');

    // 3. Live /api/wisaa/admin/overview must read real wisaa_operations counts for SME approvals & catalog reports
    const qRes = await req('/api/wisaa/review/queue?limit=1', { session: S_ADMIN });
    assert.equal(qRes.status, 200, JSON.stringify(qRes.body));
    const sampleItem = qRes.body.items?.[0];
    assert.ok(sampleItem && sampleItem.itemId && sampleItem.modelId, 'review queue must expose a valid catalog item');

    const decRes = await req('/api/wisaa/review/decision', {
      method: 'POST', session: S_ADMIN,
      data: {
        itemId: sampleItem.itemId,
        decision: 'approved',
        checklist: { scientificAccuracy: true, curriculumAlignment: true, languageIntegrity: true, distractorQuality: true },
        note: 'اعتماد بشري تجريبي للتحقق من عداد لوحة الإشراف.',
        reviewerSpecialty: 'رياضيات',
      },
    });
    assert.equal(decRes.status, 200, JSON.stringify(decRes.body));

    const catRep = await req('/api/wisaa/catalog/report', {
      method: 'POST', session: S_TA1,
      data: {
        modelId: sampleItem.modelId,
        itemNo: 1,
        text: 'ملاحظة تحقق من صياغة السؤال الأول للتحقق من عداد بلاغات الكتالوج.',
      },
    });
    assert.ok([200, 201].includes(catRep.status), `catalog report failed: ${catRep.status} ${JSON.stringify(catRep.body)}`);

    const ov = await req('/api/wisaa/admin/overview', { session: S_ADMIN });
    assert.equal(ov.status, 200);
    assert.ok(ov.body.counts.reviewItemsApproved >= 1, `expected reviewItemsApproved >= 1, got ${ov.body.counts.reviewItemsApproved}`);
    assert.ok(ov.body.counts.catalogReportsOpen >= 1, `expected catalogReportsOpen >= 1, got ${ov.body.counts.catalogReportsOpen}`);

    return {
      uuidReplayOk: true,
      longArabicSearchBytes: Buffer.byteLength(longArabicQ, 'utf8'),
      reviewItemsApproved: ov.body.counts.reviewItemsApproved,
      catalogReportsOpen: ov.body.counts.catalogReportsOpen,
    };
  });

  // =========================================================================
  // RC-09: Verify each owner can export, including a director working on a separate resource.
  // =========================================================================
  await check('RC-09 revoked teacher blocked on all five exports; director keeps own exports and approved institutional summary only', async () => {
    // Create a performance evidence record first so portfolio.docx is populated too
    const recRes = await req('/api/wisaa/teacher/records', {
      method: 'POST', session: S_TA1,
      data: { recordType: 'performance_evidence', title: 'شاهد تطبيق التدخل العلاجي', occurredOn: '2026-12-04', payload: { description: 'توثيق حصة علاجية', impactNote: 'تحسن 30 نقطة مئوية' } },
    });
    assert.equal(recRes.status, 201);

    // A director can author a separate assessment and linked plan. Keep the
    // positive ZIP and workbook checks, with an ownership control for each.
    const own = await req('/api/wisaa/assessments', {method:'POST',session:S_DIR_A,data:{
      title:'اختبار المدير المستقل',status:'assigned',formCount:1,
      questions:[{id:'q_area',type:'numeric',skillId:'المساحة',points:10,stem:'ما مساحة مربع ضلعه 3؟',answerKey:'9'}]
    }});
    assert.equal(own.status,201,JSON.stringify(own.body));
    const ownPath='/api/wisaa/assessments/'+own.body.assessment.id;
    const grade = await req(ownPath+'/paper-submission',{method:'POST',session:S_DIR_A,data:{
      submissionKind:'paper_omr',studentName:'عينة المدير',studentRef:'DIRECTOR-01',score:4,maxPoints:10,teacherVerified:true
    }});
    assert.equal(grade.status,201,JSON.stringify(grade.body));
    const baseline = await req(ownPath+'/submissions',{session:S_DIR_A});
    assert.equal(baseline.status,200);
    const linked = await req('/api/wisaa/analytics/connect-intervention',{method:'POST',session:S_DIR_A,
      data:{...baseline.body.interventionPayload,operationId:'rc_director_plan'}});
    assert.equal(linked.status,201,JSON.stringify(linked.body));
    const teacherFiles=[
      `/api/wisaa/plans/${journeyPlanId}/workbook.docx`,
      `/api/wisaa/assessments/${journeyAssessmentId}/variant-pack?form=0&part=zip&font=naskh`
    ];
    for(const file of teacherFiles){
      assert.equal((await req(file,{session:S_TA1,binary:true})).status,200);
      assert.equal((await req(file,{session:S_DIR_A})).status,404);
    }
    // Director revokes teacherA1 immediately BEFORE teacherA1 collects exports
    const rev = await req(`/api/wisaa/school/members/${tA1.id}/revoke`, {
      method: 'POST', session: S_DIR_A,
      data: { reason: 'انتهاء تكليف المعلم في المدرسة قبل سحب التصدير' },
    });
    assert.equal(rev.status, 200);

    // Revoked teacherA1 MUST receive 403 school_access_required on EVERY export endpoint!
    const exportEndpoints = [
      `/api/wisaa/reports/${journeyReportId}/export.docx?version=${approvedJourneyReportVersion}`,
      `/api/wisaa/reports/${journeyReportId}/print?version=${approvedJourneyReportVersion}`,
      `/api/wisaa/plans/${journeyPlanId}/workbook.docx`,
      `/api/wisaa/assessments/${journeyAssessmentId}/variant-pack?form=0&part=zip&font=naskh`,
      `/api/wisaa/teacher/portfolio.docx`,
    ];
    for (const ep of exportEndpoints) {
      const res = await req(ep, { session: S_TA1 });
      assert.equal(res.status, 403, `revoked teacher must get 403 on ${ep}, got ${res.status}`);
      assert.equal(res.body.error, 'school_access_required');
    }

    // Revocation cannot transfer the former teacher's draft or key.
    const summary=await req(`/api/wisaa/reports/${journeyReportId}/export.docx?version=${approvedJourneyReportVersion}`,{session:S_DIR_A,binary:true});
    assert.equal(summary.status,200);
    const xml=docxVisibleText(new TextDecoder().decode((await readZip(summary.body)).get('word/document.xml')));
    assert.ok(!xml.includes(traceStudentName)&&!xml.includes(traceStudentRef));
    for (const file of teacherFiles) assert.equal((await req(file,{session:S_DIR_A})).status,404);
    for(const file of [`/api/wisaa/plans/${linked.body.plan.id}/workbook.docx`,ownPath+'/variant-pack?form=0&part=zip&font=naskh']){
      const exported=await req(file,{session:S_DIR_A,binary:true});
      assert.equal(exported.status,200);
      assert.ok((await readZip(exported.body)).size>0);
    }
    return {revokedTeacherBlockedEndpoints:exportEndpoints.length,directorOwnExports:2,protectedTeacherFiles:teacherFiles.length,approvedSummaryNoRoster:true};
  });

  console.log('\nSUMMARY:', JSON.stringify({
    suite: 'check-wisaa-rc-ops',
    passed: results.filter(r => r.pass).length,
    total: results.length,
    totalMs: results.reduce((s, r) => s + r.ms, 0),
    results,
  }, null, 2));
} finally {
  await mf.dispose().catch(() => {});
  await fs.rm(persistDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 }).catch(() => {});
}
