// Comprehensive Wave 2 verification suite for sec-author (Roles 11, 12, 13, 14):
// T02/L06 (OAuth link proof security + loopback-only local mail sink),
// L01/W04/L02/T01 (guest storage disclosure, IndexedDB/localStorage reopen, .wisaa.json export/import,
//   consent migration preserving same-name cloud draft, deterministic idempotency, verified GET readback),
// L04/O03 (>12-diff per-question conflict merge UI + 3rd-device reopen + server approval revocation),
// A05/A07 (505+ uncapped rights revocations + keyset pagination + server filter + fail-closed archive outage),
// S06 (fail-closed family share), S07 (multi-book independent completeness),
// Blind Card E (S03/S04 privacy badge, no double numbering, single+all check, multi-skill parallel retries,
//   hidden technical ID, interactive summary/course mini-checks),
// N01..N07/D01..D07 (exact BigInt fractional thresholds 0.505/1.01, 0/50/75/100/absent/exempt/blank, 25/20 reject, snapshot threshold roundtrip),
// R01..R10 (SVG chart counts+pct, BiDi-isolated authRef, R04 redaction, R08 impossible date),
// Q01/Q05/Q07 (B&W mark contrast + white quiet-zone rect),
// O01 (/wisaa + 3 routes multi-sample collector) & G06 (zero-PII deduplicated growth funnel).
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync, readdirSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {createHash, randomBytes} from 'node:crypto';
import {runInNewContext} from 'node:vm';

const hooks = registerHooks({
  resolve(s, c, next) { return s.endsWith('?raw') ? {url: new URL(s, c.parentURL).href, shortCircuit: true} : next(s, c); },
  load(u, c, next) { return u.endsWith('?raw') ? {format: 'module', source: 'export default "";', shortCircuit: true} : next(u, c); },
});
const {routeWisaa} = await import('../cloudflare/published81/wisaa/wisaa-api.js');
const authMod = await import('../cloudflare/published81/wisaa/wisaa-auth.mjs');
const adminMod = await import('../cloudflare/published81/wisaa/wisaa-admin-api.mjs');
const libMod = await import('../cloudflare/published81/wisaa/wisaa-library.mjs');
const syncMod = await import('../cloudflare/published81/wisaa/wisaa-offline-sync.mjs');
const learnMod = await import('../cloudflare/published81/wisaa/wisaa-learning.mjs');
const reportMod = await import('../cloudflare/published81/wisaa/wisaa-reports.mjs');
const analyticsMod = await import('../cloudflare/published81/wisaa/analytics-engine.mjs');
const archivePage = await import('../cloudflare/published81/wisaa/archive-page.mjs');
const {encodeQrMatrix} = await import('../cloudflare/published81/wisaa/doc-math-qr.mjs');
const ownerDev = await import('../worker/owner-device.mjs');
hooks.deregister();

const hex = n => randomBytes(n).toString('hex');
const sha = x => createHash('sha256').update(x).digest('hex');

// ---- Isolated In-Memory SQLite D1 Harness ----
const sql = new DatabaseSync(':memory:');
const root = new URL('../cloudflare/', import.meta.url);
const readCf = p => readFileSync(new URL(p, root), 'utf8');
for (const row of JSON.parse(readCf('published81/schema-metadata.json')).result[0].results) {
  if (row.type === 'table' && row.sql && !/^(?:sqlite_|_cf_)/.test(row.name)) sql.exec(row.sql);
}
sql.exec(readCf('published81/plans-schema.sql'));
for (const f of readdirSync(new URL('migrations/', root)).sort().filter(f => /^00(1[2-9]|2[0-9])_.*sql$/.test(f))) {
  sql.exec(readCf('migrations/' + f));
}

const prepare = (s, params = []) => ({
  bind(...args) { return prepare(s, args); },
  async first(k) { const r = sql.prepare(s).get(...params); return (k ? r?.[k] : r) ?? null; },
  async all() { return {results: sql.prepare(s).all(...params), success: true}; },
  run() { const m = sql.prepare(s).run(...params); return {meta: {changes: m.changes, last_row_id: m.lastInsertRowid}, success: true, results: []}; },
});
const db = {
  prepare,
  batch(list) {
    sql.exec('BEGIN');
    try { const out = list.map(x => x.run()); sql.exec('COMMIT'); return out; }
    catch (e) { sql.exec('ROLLBACK'); throw e; }
  },
};

const ADMIN_EMAIL = 'owner@wisaa-sec-wave2.test';
let now = Date.UTC(2026, 11, 29, 10, 0, 0);

const previous = {
  fetch: async req => {
    const cookie = req.headers.get('cookie') || '';
    const part = cookie.split(';').map(s => s.trim()).find(s => s.startsWith('__Host-nafs_teacher='));
    const token = part ? part.slice(20) : '';
    if (!/^[a-f0-9]{64}$/.test(token)) return Response.json({error: 'login_required'}, {status: 401});
    const row = sql.prepare(
      'SELECT s.csrf, s.expires_at, t.id, t.email, t.name, t.school FROM classroom_sessions s JOIN classroom_teachers t ON t.id=s.teacher_id WHERE s.token_hash=?',
    ).get(sha(token));
    if (!row || Number(row.expires_at) <= now) return Response.json({error: 'login_required'}, {status: 401});
    return Response.json({teacher: {id: row.id, email: row.email, name: row.name, school: row.school, admin: row.email.trim().toLowerCase() === ADMIN_EMAIL}, csrf: row.csrf});
  },
};

function seedUser(name, email, {schoolId = null, role = 'teacher', googleSub = null} = {}) {
  const id = hex(16), token = hex(32), csrf = hex(32);
  sql.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)')
    .run(id, googleSub || ('google:' + id), email, name, '', now);
  sql.prepare('INSERT INTO classroom_sessions(token_hash,teacher_id,csrf,expires_at) VALUES(?,?,?,?)')
    .run(sha(token), id, csrf, now + 7 * 86400000);
  if (schoolId) {
    sql.prepare('INSERT OR IGNORE INTO nafs_schools(id,name,created_by,created_at) VALUES(?,?,?,?)').run(schoolId, 'مدرسة التحقق', id, now);
    sql.prepare('INSERT OR REPLACE INTO nafs_school_members(teacher_id,school_id,role,active,consented_at,auto_share) VALUES(?,?,?,1,?,1)').run(id, schoolId, role, now);
  }
  return {id, email, name, token, csrf, schoolId, scopeId: schoolId ? 'school:' + schoolId : 't:' + id, teacherId: id, role};
}

async function call(path, {method, actor = null, body, env = {}, origin = 'https://wisaa.test', clock} = {}) {
  const headers = {'X-Wisaa-Test-Clock': String(clock ?? now), Origin: origin};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (actor) {
    headers.Cookie = '__Host-nafs_teacher=' + actor.token;
    if (actor.csrf) headers['X-CSRF-Token'] = actor.csrf;
    if (actor.schoolId) headers['X-Wisaa-School'] = actor.schoolId;
  }
  const req = new Request(origin + path, {method: method || (body !== undefined ? 'POST' : 'GET'), headers, body: body !== undefined ? JSON.stringify(body) : undefined});
  const mergedEnv = {DB: db, CLASSROOM_ORIGIN: origin, WISAA_TEST_CLOCK: '1', CLASSROOM_ADMIN_EMAIL: ADMIN_EMAIL, OAUTH_LINK_SIGNING_SECRET: 'sec-wave2-test-hmac-key-0123456789', ...env};
  const res = await routeWisaa(req, mergedEnv, {}, {previous});
  const ct = res.headers.get('Content-Type') || '';
  const data = ct.includes('json') ? await res.json() : await res.text();
  return {status: res.status, headers: res.headers, data};
}

let passed = 0;
async function check(id, fn) {
  await fn();
  passed++;
  console.log('PASS', id);
}

const owner = seedUser('مالك المنصة', ADMIN_EMAIL);
const teacherA = seedUser('أحمد محمد', 'teacher.a@example.test', {schoolId: 'sch_w2', role: 'teacher', googleSub: 'g_sub_teacher_a'});
const teacherB = seedUser('أحمد محمد', 'teacher.b@example.test', {schoolId: 'sch_w2', role: 'teacher', googleSub: 'g_sub_teacher_b'}); // SAME display name!

// =========================================================================
// 1. T02 & L06: OAuth Link Proof Security + Loopback-Only Local Mail Sink
// =========================================================================
await check('T02/L06-01 link/confirm rejects forged raw providerSub & accepts server-signed OAuth proof without name-based merging', async () => {
  const start = await call('/api/wisaa/auth/link/start', {actor: teacherA, body: {provider: 'google'}});
  assert.equal(start.status, 201);

  // Raw providerSub attack (F-01) MUST be rejected 403!
  const spoof = await call('/api/wisaa/auth/link/confirm', {
    actor: teacherA,
    body: {challengeToken: start.data.challengeToken, providerSub: 'g_sub_victim_999'},
  });
  assert.equal(spoof.status, 403);
  assert.equal(spoof.data.error, 'oauth_proof_required');

  // Tampered proof MUST be rejected 403!
  const tampered = await call('/api/wisaa/auth/link/confirm', {
    actor: teacherA,
    body: {challengeToken: start.data.challengeToken, oauthProof: 'e30.' + 'a'.repeat(64)},
  });
  assert.equal(tampered.status, 403);

  // Valid signed proof pointing to teacherB's google_sub (even though same display name!) MUST be rejected 409!
  const env = {OAUTH_LINK_SIGNING_SECRET: 'sec-wave2-test-hmac-key-0123456789'};
  const crossProof = await authMod.createOAuthLinkProof(env, {
    challengeToken: start.data.challengeToken,
    teacherId: teacherA.id,
    provider: 'google',
    providerSub: 'g_sub_teacher_b',
    email: 'teacher.a@example.test',
    expiresAt: now + 300000,
  });
  const crossRes = await call('/api/wisaa/auth/link/confirm', {
    actor: teacherA,
    body: {challengeToken: start.data.challengeToken, oauthProof: crossProof},
  });
  assert.equal(crossRes.status, 409);
  assert.equal(crossRes.data.error, 'identity_belongs_to_other_account');

  // Proof signed for teacherA's own Microsoft sub succeeds!
  const msStart = await call('/api/wisaa/auth/link/start', {actor: teacherA, body: {provider: 'microsoft'}});
  const msProof = await authMod.createOAuthLinkProof(env, {
    challengeToken: msStart.data.challengeToken,
    teacherId: teacherA.id,
    provider: 'microsoft',
    providerSub: 'ms_oid_teacher_a_001',
    email: 'teacher.a@example.test',
    expiresAt: now + 300000,
  });
  const okLink = await call('/api/wisaa/auth/link/confirm', {
    actor: teacherA,
    body: {challengeToken: msStart.data.challengeToken, oauthProof: msProof},
  });
  assert.equal(okLink.status, 200);
  assert.equal(okLink.data.linked, true);
  assert.equal(okLink.data.provider, 'microsoft');

  // Proof bound to teacherA cannot be replayed by teacherB
  const replayOther = await call('/api/wisaa/auth/link/confirm', {
    actor: teacherB,
    body: {challengeToken: msStart.data.challengeToken, oauthProof: msProof},
  });
  assert.equal(replayOther.status, 403);
});

await check('T02-02 loopback-only WISAA_LOCAL_MAIL_SINK delivers single-use reset token, fails closed on hosted/private hosts', async () => {
  authMod.clearLocalMailSink();
  const reg = await call('/api/wisaa/auth/register', {
    origin: 'http://127.0.0.1:8787',
    body: {name: 'معلم الاسترداد', email: 'recover.me@example.test', username: 'rec_user1', password: 'InitPassword@2026'},
  });
  assert.equal(reg.status, 201);
  const sessToken = (reg.headers.get('Set-Cookie') || '').match(/__Host-nafs_teacher=([a-f0-9]{64})/)[1];

  // Hosted non-loopback domain MUST fail closed 503 even if WISAA_LOCAL_MAIL_SINK='1'!
  const hostedBlocked = await call('/api/wisaa/auth/recovery/request', {
    origin: 'https://wisaa.upgrade-nafes.top',
    env: {WISAA_LOCAL_MAIL_SINK: '1'},
    body: {identifier: 'rec_user1'},
  });
  assert.equal(hostedBlocked.status, 503);

  // Private review MUST fail closed 503 even on 127.0.0.1!
  const privBlocked = await call('/api/wisaa/auth/recovery/request', {
    origin: 'http://127.0.0.1:8787',
    env: {WISAA_LOCAL_MAIL_SINK: '1', NAFS_REVIEW81_PRIVATE: '1'},
    body: {identifier: 'rec_user1'},
  });
  assert.equal(privBlocked.status, 503);

  // Localhost with WISAA_LOCAL_MAIL_SINK='1' delivers to local sink, NEVER in HTTP response!
  const reqReset = await call('/api/wisaa/auth/recovery/request', {
    origin: 'http://127.0.0.1:8787',
    env: {WISAA_LOCAL_MAIL_SINK: '1'},
    body: {identifier: 'rec_user1'},
  });
  assert.equal(reqReset.status, 200);
  const sink = authMod.getLocalMailSink();
  assert.equal(sink.length, 1);
  assert.equal(sink[0].to, 'recover.me@example.test');
  assert.equal(JSON.stringify(reqReset.data).includes(sink[0].token), false);

  // Redeem once -> revokes sessions -> second redeem returns 410!
  const red1 = await call('/api/wisaa/auth/recovery/redeem', {
    origin: 'http://127.0.0.1:8787',
    env: {WISAA_LOCAL_MAIL_SINK: '1'},
    body: {token: sink[0].token, newPassword: 'FreshPassword@2026'},
  });
  assert.equal(red1.status, 200);
  assert.equal(red1.data.singleUseConsumed, true);
  assert.equal(red1.data.sessionsRevoked, true);
  const red2 = await call('/api/wisaa/auth/recovery/redeem', {
    origin: 'http://127.0.0.1:8787',
    env: {WISAA_LOCAL_MAIL_SINK: '1'},
    body: {token: sink[0].token, newPassword: 'SecondPass@2026'},
  });
  assert.equal(red2.status, 410);
  const oldMe = await call('/api/wisaa/me', {origin: 'http://127.0.0.1:8787', actor: {token: sessToken, csrf: reg.data.csrf}});
  assert.equal(oldMe.status, 401);
});

// =========================================================================
// 2. L01/W04/L02/T01 & L04/O03: wisaa-draft-sync-ui.js + Library + Sync
// =========================================================================
function createSyncVm(sharedLs = new Map(), sharedIdb = new Map()) {
  class MiniNode {
    constructor(tag) {
      this.tagName = tag.toUpperCase(); this.children = []; this.attrs = {}; this.dataset = {}; this.style = {};
      this.className = ''; this.textContent = ''; this.value = ''; this.checked = false; this.disabled = false; this.hidden = false;
    }
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    appendChild(ch) { if (ch) this.children.push(ch); return ch; }
    replaceChildren(...els) { this.children = els; this.textContent = ''; }
    remove() { this.removed = true; }
    querySelectorAll(sel) {
      const flat = n => [n, ...n.children.flatMap(flat)];
      if (sel === 'input[type="radio"]') return flat(this).filter(x => x.tagName === 'INPUT' && x.attrs.type === 'radio');
      return [];
    }
  }
  const body = new MiniNode('body');
  const syncRoot = new MiniNode('div'); syncRoot.id = 'cw-sync-root';
  body.appendChild(syncRoot);
  const allNodes = () => { const f = n => [n, ...n.children.flatMap(f)]; return f(body); };
  const doc = {
    readyState: 'complete',
    body,
    createElement: t => new MiniNode(t),
    createTextNode: s => ({tagName: '#TEXT', children: [], textContent: String(s)}),
    getElementById: id => allNodes().find(n => n.id === id) || null,
    addEventListener() {},
  };
  const ls = {
    getItem: k => sharedLs.has(k) ? sharedLs.get(k) : null,
    setItem: (k, v) => sharedLs.set(k, String(v)),
    removeItem: k => sharedLs.delete(k),
  };
  const fakeIdb = {
    open() {
      const req = {};
      queueMicrotask(() => {
        req.result = {
          objectStoreNames: {contains: () => true},
          transaction() {
            const tx = {
              objectStore() {
                return {
                  put(val, key) { sharedIdb.set(key, structuredClone(val)); queueMicrotask(() => tx.oncomplete?.()); },
                  get(key) { const r = {}; queueMicrotask(() => { r.result = sharedIdb.has(key) ? structuredClone(sharedIdb.get(key)) : undefined; r.onsuccess?.(); }); return r; },
                  delete(key) { sharedIdb.delete(key); queueMicrotask(() => tx.oncomplete?.()); },
                };
              },
            };
            return tx;
          },
          close() {},
        };
        req.onsuccess?.();
      });
      return req;
    },
  };
  const src = readFileSync(new URL('../cloudflare/published81/wisaa/visual-assets/wisaa-draft-sync-ui.js', import.meta.url), 'utf8');
  const win = {};
  runInNewContext(src, {window: win, document: doc, localStorage: ls, indexedDB: fakeIdb, crypto: globalThis.crypto, TextEncoder, Blob, URL, setTimeout});
  const textOf = n => [n.textContent || '', ...(n.children || []).map(textOf)].join(' ');
  return {api: win.WisaaDraftSyncUI, doc, body, syncRoot, textOf, allNodes};
}

await check('L01/W04/L02/T01 guest disclosure, IndexedDB reopen, .wisaa.json roundtrip, same-name consent & verified GET readback', async () => {
  const lsMap = new Map(), idbMap = new Map();
  const tab1 = createSyncVm(lsMap, idbMap);
  // Pre-edit guest disclosure auto-mounted into #cw-sync-root
  assert.match(tab1.textOf(tab1.syncRoot), /قبل البدء بالتعديل/);
  assert.match(tab1.textOf(tab1.syncRoot), /لا تُرفع للخادم|لن تُرفع للخادم/);

  const richDraft = {
    title: 'اختبار العلوم الشهري',
    subject: 'العلوم',
    grade: 'الخامس الابتدائي',
    examType: 'midterm',
    questions: [
      {id: 'q1', type: 'mcq', stem: 'ما وحدة قياس الكتلة؟', options: ['الكيلوجرام', 'المتر'], answerKey: 'الكيلوجرام', points: 2, imageDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB'},
      {id: 'q2', type: 'mcq', stem: 'ما حالة الماء عند ١٠٠ م؟', options: ['صلب', 'غاز'], answerKey: 'غاز', points: 3},
    ],
    print: {schoolName: 'مدرسة الأندلس', headerText: 'اختبار الفترة الأولى', logoDataUrl: 'data:image/png;base64,LOGO123'},
    sourceImage: 'data:image/png;base64,SRCIMG999',
    sourceText: 'نص مرجعي من الكتاب المدرسي',
    sourceReference: {book: 'علوم خامس', page: 42},
    referenceMedia: [{id: 'm1', dataUrl: 'data:image/png;base64,REFMEDIA'}],
  };

  // Save guest draft, simulate full tab close, open fresh tab2 and restore!
  const saved = await tab1.api.saveGuestDraft(richDraft);
  assert.equal(saved.ok, true);
  assert.equal(saved.storage, 'indexeddb+localstorage');
  const tab2 = createSyncVm(lsMap, idbMap);
  const restored = await tab2.api.loadGuestDraft();
  assert.equal(restored.title, 'اختبار العلوم الشهري');
  assert.equal(restored.print.schoolName, 'مدرسة الأندلس');
  assert.equal(restored.print.logoDataUrl, 'data:image/png;base64,LOGO123');
  assert.equal(restored.sourceImage, 'data:image/png;base64,SRCIMG999');
  assert.equal(restored.questions[0].imageDataUrl, richDraft.questions[0].imageDataUrl);
  assert.equal(restored.referenceMedia.length, 1);

  // Complete .wisaa.json Export + Verified Import + Tamper Rejection
  const exp = await tab2.api.exportBackupJson(restored, {triggerDownload: false});
  assert.equal(exp.envelope.format, 'wisaa.backup.v2');
  assert.equal(exp.envelope.print.logoDataUrl, 'data:image/png;base64,LOGO123');
  assert.equal(exp.envelope.sourceImage, 'data:image/png;base64,SRCIMG999');
  assert.match(exp.sha256, /^[a-f0-9]{64}$/);
  const imp = await tab2.api.importBackupJson(exp.json);
  assert.equal(imp.ok, true);
  assert.equal(imp.verifiedHash, true);
  assert.equal(imp.draft.sourceText, 'نص مرجعي من الكتاب المدرسي');
  const tamperedJson = exp.json.replace('الكيلوجرام', 'اللتر');
  await assert.rejects(() => tab2.api.importBackupJson(tamperedJson), /SHA-256/);

  // Seed an EXISTING cloud draft with the EXACT SAME NAME in SQLite!
  const existingCloud = await libMod.createLibraryItem(db, teacherA, {
    kind: 'form', visibility: 'private', title: 'اختبار العلوم الشهري',
    payload: {examType: 'midterm', questions: [{id: 'cloud_q1', type: 'mcq', stem: 'سؤال سحابي قديم', options: ['أ', 'ب'], answerKey: 'أ'}]},
  }, now);

  // Test failed GET readback -> local guest draft MUST STAY INTACT!
  let createdId = null;
  await assert.rejects(() => tab2.api.migrateGuestDraftSafely({
    guestDraft: restored,
    cloudDrafts: [existingCloud],
    consentDecision: 'migrate_separate',
    saveFn: async b => {
      const res = await libMod.createLibraryItem(db, teacherA, {...b, expectedOwnerId: teacherA.id, expectedScopeId: teacherA.scopeId}, now);
      createdId = res.id;
      return res;
    },
    fetchItemFn: async () => null, // Simulated network drop on GET readback!
  }), /القراءة الراجعة/);
  assert.ok(await tab2.api.loadGuestDraft(), 'Local guest draft MUST remain intact when GET readback fails');

  // Retry after network drop -> SAME deterministic draftId -> server replays cleanly with ZERO duplicate!
  const mig = await tab2.api.migrateGuestDraftSafely({
    guestDraft: restored,
    cloudDrafts: [existingCloud],
    consentDecision: 'migrate_separate',
    saveFn: async b => libMod.createLibraryItem(db, teacherA, {...b, expectedOwnerId: teacherA.id, expectedScopeId: teacherA.scopeId}, now),
    fetchItemFn: async id => libMod.getLibraryItem(db, teacherA, id),
  });
  assert.equal(mig.ok, true);
  assert.equal(mig.id, createdId);
  assert.equal(mig.replayed, true); // Idempotent! Zero duplicates!
  assert.equal(mig.sameNamePreserved, true);
  assert.equal(mig.localCleared, true);
  assert.equal(await tab2.api.loadGuestDraft(), null); // Cleared ONLY after verified GET readback!
  // Confirm BOTH cloud original AND migrated copy exist intact!
  const origCheck = await libMod.getLibraryItem(db, teacherA, existingCloud.id);
  const migCheck = await libMod.getLibraryItem(db, teacherA, mig.id);
  assert.equal(origCheck.title, 'اختبار العلوم الشهري');
  assert.equal(origCheck.payload.questions[0].stem, 'سؤال سحابي قديم');
  assert.match(migCheck.title, /نسخة ضيف منقولة/);
  assert.equal(migCheck.payload.questions.length, 2);
});

await check('L04/O03 >12-diff (16 diffs) multi-device merge UI, 3rd-device reopen & server-side approval revocation', async () => {
  // Create 18-question item v1
  const baseQuestions = Array.from({length: 18}, (_, i) => ({
    id: 'q_' + (i + 1),
    type: 'mcq',
    stem: 'نص السؤال المطوّل جدًا رقم ' + (i + 1) + ' — '.repeat(12) + 'النسخة الأولى',
    options: ['خيار ١', 'خيار ٢', 'خيار ٣'],
    answerKey: 'خيار ١',
    points: 2,
    mediaHash: 'img_v1_' + (i + 1),
  }));
  const itemV1 = await libMod.createLibraryItem(db, teacherA, {
    kind: 'form', visibility: 'private', title: 'اختبار متعدد الأجهزة',
    payload: {examType: 'final', questions: baseQuestions, print: {schoolName: 'مدرسة ١'}},
  }, now);

  // Attach an active server-side review delegation AND approved assessment linked to itemV1
  await authMod.ensureAuthAdminTables(db);
  sql.prepare("INSERT INTO wisaa_saved_assessments(id,scope_id,owner_id,title,track_id,share_code,policy_json,forms_json,version,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,1,'assigned',?,?)")
    .run(itemV1.id, teacherA.scopeId, teacherA.id, itemV1.title, 'general-ed', 'sc_o03', '{}', '{}', now, now);
  sql.prepare('INSERT INTO wisaa_review_delegations VALUES(?,?,?,?,?,?,?,?,NULL,?,?,?)')
    .run('del_o03_1', itemV1.id, teacherA.scopeId, teacherA.id, teacherB.id, sha('tok_o03'), 'sme_reviewer', now + 86400000, JSON.stringify({decision: 'approved'}), now, now);

  // Device 1 updates v1 -> v2 (modifies first 8 questions after char 60 + marks)
  const dev1Questions = baseQuestions.map((q, i) => i < 8 ? {...q, stem: q.stem + ' [تعديل الجهاز ١]', points: 4} : q);
  const itemV2 = await libMod.updateLibraryItem(db, teacherA, itemV1.id, {
    expectedVersion: 1, changeReason: 'تعديل الجهاز الأول', title: itemV1.title,
    payload: {examType: 'final', questions: dev1Questions, print: {schoolName: 'مدرسة ١'}},
  }, now + 1000);
  assert.equal(itemV2.version, 2);

  // Re-assign/approve on v2 so we can prove v2->v3 merge revokes v2's approval!
  sql.prepare("UPDATE wisaa_saved_assessments SET status='assigned' WHERE id=?").run(itemV1.id);
  sql.prepare('INSERT INTO wisaa_review_delegations VALUES(?,?,?,?,?,?,?,?,NULL,?,?,?)')
    .run('del_o03_2', itemV1.id, teacherA.scopeId, teacherA.id, teacherB.id, sha('tok_o03_2'), 'sme_reviewer', now + 86400000, JSON.stringify({decision: 'approved', version: 2}), now + 1500, now + 1500);

  // Device 2 (stale expectedVersion=1!) modifies 16 questions (>12!): text beyond char 60, answerKey, points, mediaHash!
  const dev2Questions = baseQuestions.map((q, i) => i < 16 ? {
    ...q,
    stem: q.stem + ' [تعديل الجهاز ٢]',
    answerKey: i % 2 === 0 ? 'خيار ٢' : q.answerKey,
    mediaHash: i === 15 ? 'img_v2_changed' : q.mediaHash,
  } : q);

  let conflictErr = null;
  try {
    await libMod.updateLibraryItem(db, teacherA, itemV1.id, {
      expectedVersion: 1, changeReason: 'تعديل الجهاز الثاني', title: itemV1.title,
      payload: {examType: 'final', questions: dev2Questions, print: {schoolName: 'مدرسة ٢'}},
    }, now + 2000);
  } catch (e) { conflictErr = e; }
  assert.ok(conflictErr && conflictErr.status === 409 && conflictErr.code === 'library_version_conflict');
  assert.equal(conflictErr.extra.diff.truncated, false);
  assert.equal(conflictErr.extra.diff.totalChangedCount, 16);
  assert.equal(conflictErr.extra.diff.questionDiffs.length, 16);
  assert.ok(conflictErr.extra.diff.questionDiffs.some(d => d.id === 'q_16' && d.fields.includes('media')));

  // Open visible conflict merge UI in VM -> confirm ALL 16 diffs rendered & resolved!
  const vm = createSyncVm();
  const {modal, summary, decisions} = vm.api.openConflictMergeDialog({
    serverItem: {id: itemV1.id, version: itemV2.version, title: itemV2.title, payload: conflictErr.extra.serverPayload},
    localDraft: {title: itemV1.title, payload: {examType: 'final', questions: dev2Questions, print: {schoolName: 'مدرسة ٢'}}},
  });
  assert.equal(summary.questionDiffCount, 16);
  assert.equal(summary.truncated, false);
  const diffCards = vm.allNodes().filter(n => n.className === 'cw-diff-card');
  assert.equal(diffCards.length, 16);
  assert.match(vm.textOf(modal), /يُلغي تلقائيًا أي اعتماد/);

  // Pick mixed resolution: keep server on q_1, keep both on q_2, keep mine on q_3..q_16
  decisions.q_1 = 'server';
  decisions.q_2 = 'both';
  const merged = vm.api.buildMergedPayload(
    {id: itemV1.id, version: itemV2.version, title: itemV2.title, payload: conflictErr.extra.serverPayload},
    {title: itemV1.title, payload: {examType: 'final', questions: dev2Questions, print: {schoolName: 'مدرسة ٢'}}},
    decisions,
  );
  assert.equal(merged.payload.questions.length, 19); // 18 + 1 kept-both!

  // Save merge via offline sync 'library_merge' -> creates v3 & REVOKES v2 server approvals!
  const syncRes = await syncMod.syncOfflineBatch(db, teacherA, {
    items: [{
      clientSyncId: 'merge_v3_device2',
      kind: 'library_merge',
      scopeId: teacherA.scopeId,
      ownerId: teacherA.id,
      payload: {itemId: itemV1.id, expectedVersion: 2, changeReason: 'دمج ١٦ فرقًا من جهازين', title: merged.title, payload: merged.payload},
    }],
  }, now + 3000);
  assert.equal(syncRes.ok, true);
  assert.equal(syncRes.results[0].result.version, 3);
  assert.equal(syncRes.results[0].result.approvalRevoked, true);
  assert.ok(syncRes.results[0].result.revokedApprovalsCount >= 2);

  // Verify DB state: delegation revoked AND saved assessment reset to draft!
  const delRow = sql.prepare('SELECT revoked_at FROM wisaa_review_delegations WHERE id=?').get('del_o03_2');
  const asmRow = sql.prepare('SELECT status FROM wisaa_saved_assessments WHERE id=?').get(itemV1.id);
  assert.ok(delRow.revoked_at !== null, 'Stale review delegation MUST be revoked on merge!');
  assert.equal(asmRow.status, 'draft', 'Stale approved assessment status MUST revert to draft on merge!');

  // Verify 3rd-device reopen sees exact merged v3 (19 questions, q_1 from server, q_16 media updated)!
  const dev3 = await libMod.getLibraryItem(db, teacherA, itemV1.id);
  assert.equal(dev3.version, 3);
  assert.equal(dev3.payload.questions.length, 19);
  assert.match(dev3.payload.questions.find(q => q.id === 'q_1').stem, /تعديل الجهاز ١/);
  assert.equal(dev3.payload.questions.find(q => q.id === 'q_16').mediaHash, 'img_v2_changed');
});

// =========================================================================
// 3. A05 & A07: 505+ Rights Revocations Uncapped + Fail-Closed Archive Outage
// =========================================================================
await check('A05/A07-01 505 rights revocations never drop oldest entry + keyset pagination + server filter', async () => {
  await authMod.ensureAuthAdminTables(db);
  sql.exec('BEGIN');
  const ins = sql.prepare('INSERT OR REPLACE INTO wisaa_archive_rights VALUES(?,?,?,?,?,?,?,?,?)');
  for (let i = 1; i <= 505; i++) {
    ins.run('ar_bulk_' + String(i).padStart(4, '0'), 'res_' + i, null, null, JSON.stringify(['link', 'distribution']), 1, 'سحب رقم ' + i, owner.id, now + i * 10);
  }
  sql.exec('COMMIT');

  const full = await call('/api/wisaa/archive/rights');
  assert.equal(full.status, 200);
  assert.equal(full.data.truncated, false);
  assert.ok(full.data.totalCount >= 505);
  assert.ok(full.data.revokedIds.includes('res_1'), 'Oldest revocation #1 MUST NOT be dropped beyond 500!');
  assert.ok(full.data.revokedIds.includes('res_505'), 'Newest revocation #505 MUST be present!');

  // Keyset pagination walks all 505 cleanly
  let cursor = '', seen = new Set(), pages = 0;
  do {
    const qStr = cursor ? `?limit=200&cursor=${encodeURIComponent(cursor)}` : '?limit=200';
    const pg = await call('/api/wisaa/archive/rights' + qStr);
    assert.equal(pg.status, 200);
    for (const r of pg.data.restrictions) seen.add(r.id);
    cursor = pg.data.hasMore ? pg.data.nextCursor : '';
    pages++;
  } while (cursor && pages < 10);
  assert.ok(seen.has('res_1') && seen.has('res_505') && seen.size >= 505);

  // Server-side filter blocks res_1 and res_505 while allowing clean resource
  const filtered = await adminMod.filterAllowedArchiveResources(db, [
    {id: 'res_1', title: 'ملغي قديم'},
    {id: 'res_505', title: 'ملغي حديث'},
    {id: 'res_clean_ok', title: 'مورد سليم'},
  ]);
  assert.deepEqual(filtered.items.map(x => x.id), ['res_clean_ok']);
});

// Helper to run wisaa-archive.js in a live-browser-like VM (with custom fetch)
function createArchiveLiveVm({hash = '', fetchImpl}) {
  const assets = new URL('../cloudflare/published81/wisaa/visual-assets/', import.meta.url);
  const original = JSON.parse(readFileSync(new URL('wisaa-archive-data.js', assets), 'utf8').trim().slice('window.wisaaArchiveData='.length, -1));
  const source = readFileSync(new URL('wisaa-archive.js', assets), 'utf8');
  const html = archivePage.renderArchive('local');
  class Node {
    constructor(tag) {
      this.nodeName = this.tagName = tag.toUpperCase(); this.children = []; this.attrs = {}; this.style = {};
      this.className = ''; this.value = ''; this.options = []; this.hidden = false; this.disabled = false; this.textContent = '';
      this.classList = {add() {}, toggle() {}, remove() {}};
    }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    replaceChildren(...els) { this.children = els; this.textContent = ''; }
    append(...els) { this.children.push(...els); }
    add(opt) { this.options.push(opt); if (this.options.length === 1) this.value = opt.value; }
    get childElementCount() { return this.children.length; }
    querySelector() { return null; }
    focus() {}
    scrollIntoView() {}
  }
  class Option { constructor(text, value) { this.text = text; this.value = String(value); } }
  const nodes = new Map([...html.matchAll(/ id="([\w-]+)"/g)].map(([, name]) => [name, new Node('div')]));
  const f = k => nodes.get(k);
  f('cycle').value = '1448';
  const ls = new Map(), ss = new Map();
  const mkSt = m => ({getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k)});
  const doc = {
    getElementById: f,
    createElement: t => new Node(t),
    createElementNS: (_, t) => new Node(t),
    querySelectorAll: () => [],
    addEventListener() {},
    documentElement: {dataset: {}},
  };
  const loc = {hash, search: '', origin: 'https://wisaa.test', hostname: 'wisaa.test', pathname: '/wisaa/archive', protocol: 'https:'};
  const win = {
    addEventListener() {}, scrollTo() {}, print() {}, confirm: () => true,
    wisaaArchiveData: original, wisaaArchiveQr: encodeQrMatrix,
  };
  runInNewContext(source, {
    window: win, document: doc, Option, location: loc,
    sessionStorage: mkSt(ss), localStorage: mkSt(ls),
    fetch: fetchImpl, URLSearchParams, navigator: {}, Blob,
  });
  const tree = a => [a, ...(a?.children || []).flatMap(tree)];
  const text = a => tree(a).map(x => x.textContent || '').join('\n');
  return {win, f, tree, text, ss, ls, original};
}

await check('A05/A07-02 wisaa-archive.js FAILS CLOSED on /api/wisaa/archive/rights outage (0 resources exposed)', async () => {
  const vm = createArchiveLiveVm({
    fetchImpl: async url => {
      if (String(url).includes('/api/wisaa/archive/rights')) return {ok: false, status: 503, json: async () => ({error: 'db_down'})};
      return {ok: true, status: 200, json: async () => ({ok: true})};
    },
  });
  await new Promise(r => setTimeout(r, 20));
  const st = vm.win.wisaaArchiveState();
  assert.equal(st.rightsState, 'outage');
  assert.equal(st.count, 0, 'MUST expose 0 resources during rights outage!');
  assert.match(vm.text(vm.f('list')), /توقّف الفهرس مؤقتًا/);
  assert.equal(vm.f('print').disabled, true);
  assert.equal(vm.f('share').disabled, true);
});

// =========================================================================
// 4. S06 Fail-Closed Family Share + S07 Multi-Book Completeness + Blind Card E
// =========================================================================
await check('S06 failed family progress-share fails CLOSED (never fabricates fake FAM-* code)', async () => {
  const vm = createArchiveLiveVm({
    hash: '#mode=practice&grade=6&term=0&unit=six-0',
    fetchImpl: async url => {
      if (String(url).includes('/api/wisaa/archive/rights')) return {ok: true, status: 200, json: async () => ({version: 1, restrictions: [], revokedIds: []})};
      if (String(url).includes('/api/wisaa/family/progress-share')) return {ok: false, status: 503, json: async () => ({error: 'unavailable'})};
      return {ok: true, status: 200, json: async () => ({ok: true})};
    },
  });
  await new Promise(r => setTimeout(r, 20));
  // Complete one practice set so resumeBar appears
  const studyNode = vm.f('study');
  const items = vm.original.practice[0].items;
  const fieldsets = vm.tree(studyNode).filter(x => x.tagName === 'FIELDSET');
  for (const [i, fs] of fieldsets.entries()) {
    const r = vm.tree(fs).filter(x => x.type === 'radio')[items[i].answer];
    r.checked = true; r.onchange();
  }
  vm.tree(studyNode).find(x => x.textContent === 'صحّح إجاباتي').onclick();
  // Open family share panel & click create button while server returns 503
  const openBtn = vm.tree(vm.f('resumeBar')).find(x => x.textContent === 'مشاركة التقدم مع ولي الأمر');
  openBtn.onclick();
  const createBtn = vm.tree(vm.f('resumeBar')).find(x => x.textContent === 'إنشاء رابط مشاركة تقدم لولي الأمر');
  await createBtn.onclick();
  const barText = vm.text(vm.f('resumeBar'));
  assert.match(barText, /لم يُنشأ رمز محلي وهمي/);
  assert.doesNotMatch(barText, /FAM-/);
  const stored = JSON.parse(vm.ls.get('wisaa.summary.progress.v1') || '{}');
  assert.equal(stored.share, null);
});

await check('S07 generalized multi-book completeness % & independent review gate for any 3-unit book', async () => {
  const mathBook = {
    bookId: 'sa-p6-math-1448',
    edition: '١٤٤٨ هـ',
    title: 'ملخص شامل رياضيات سادس',
    units: [
      {id: 'u1', title: 'الوحدة ١', lessons: [{id: 'm1'}, {id: 'm2'}, {id: 'm3'}]},
      {id: 'u2', title: 'الوحدة ٢', lessons: [{id: 'm4'}, {id: 'm5'}, {id: 'm6'}]},
      {id: 'u3', title: 'الوحدة ٣', lessons: [{id: 'm7'}, {id: 'm8'}, {id: 'm9'}]},
    ],
  };
  const mkDec = (lid, overrides = {}) => ({
    lessonId: lid, bookId: 'sa-p6-math-1448', edition: '1448', authorId: 'author_1', reviewerId: 'reviewer_2',
    decision: 'approved', independentlyVerified: true, revision: 1, contentVersion: 'v1', ...overrides,
  });
  // 0 reviewed -> 0%, claimBlocked true
  const r0 = learnMod.evaluateCourseSummaryCompleteness(mathBook, []);
  assert.equal(r0.coveragePct, 0);
  assert.equal(r0.canClaimComprehensive, false);
  assert.equal(r0.claimBlocked, true);
  // 3 of 9 reviewed + 1 self-review (ignored!) -> 33%, 1 verifiedUnit, claimBlocked true
  const r3 = learnMod.evaluateCourseSummaryCompleteness(mathBook, [
    mkDec('m1'), mkDec('m2'), mkDec('m3'), mkDec('m4', {reviewerId: 'author_1'}),
  ]);
  assert.equal(r3.reviewedLessons, 3);
  assert.equal(r3.coveragePct, 33);
  assert.equal(r3.verifiedUnits, 1);
  assert.equal(r3.canClaimComprehensive, false);
  assert.equal(r3.claimBlocked, true);
  // All 9 independently verified -> 100%, canClaimComprehensive true, claimBlocked false!
  const all9 = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9'].map(id => mkDec(id));
  const r9 = learnMod.evaluateCourseSummaryCompleteness(mathBook, all9);
  assert.equal(r9.reviewedLessons, 9);
  assert.equal(r9.coveragePct, 100);
  assert.equal(r9.verifiedUnits, 3);
  assert.equal(r9.canClaimComprehensive, true);
  assert.equal(r9.claimBlocked, false);
  // Retracting m9 at revision 2 drops back to 8/9 (88%), blocks "شامل"!
  const r8 = learnMod.evaluateCourseSummaryCompleteness(mathBook, [...all9, mkDec('m9', {decision: 'withdrawn', revision: 2})]);
  assert.equal(r8.reviewedLessons, 8);
  assert.equal(r8.canClaimComprehensive, false);
  assert.equal(r8.claimBlocked, true);
});

await check('Blind Card E (S03/S04): privacy badge, no double numbering, single+all check, ALL missed skills get parallel retries, hidden raw ID, interactive summary mini-checks', async () => {
  const vm = createArchiveLiveVm({
    hash: '#mode=practice&grade=6&term=0&unit=six-0',
    fetchImpl: async url => {
      if (String(url).includes('/api/wisaa/archive/rights')) return {ok: true, status: 200, json: async () => ({version: 1, restrictions: [], revokedIds: []})};
      return {ok: true, status: 200, json: async () => ({ok: true})};
    },
  });
  await new Promise(r => setTimeout(r, 20));
  const studyNode = vm.f('study');
  // 1. Privacy badge visible above practice
  assert.match(vm.text(studyNode), /محفوظ على جهازك فقط — لا يراه أحد ولا تُكشف درجاتك لأي طرف/);
  // 2. No double numbering on <ol> worked-example steps
  const lis = vm.tree(studyNode).filter(x => x.tagName === 'LI');
  assert.ok(lis.length > 0);
  assert.ok(lis.every(li => !/^[٠-٩0-9]+\s*[.)\-]/.test(li.textContent)), 'Worked example <li> must not start with duplicate numeral!');

  // 3. Individual question check works BEFORE submitting all 5
  const items = vm.original.practice[0].items;
  const fieldsets = vm.tree(studyNode).filter(x => x.tagName === 'FIELDSET');
  const wrongIdx0 = (items[0].answer + 1) % items[0].options.length;
  const r0 = vm.tree(fieldsets[0]).filter(x => x.type === 'radio')[wrongIdx0];
  r0.checked = true; r0.onchange();
  const checkOne0 = vm.tree(fieldsets[0]).find(x => x.textContent === 'تحقّق من هذا السؤال');
  assert.ok(checkOne0);
  checkOne0.onclick();
  assert.equal(fieldsets[0].className, 'miss');
  assert.ok(vm.text(fieldsets[0]).length > 20);

  // 4. Miss TWO distinct skills (q0 and q1), submit all 5 -> BOTH get distinct parallel retries AND zero raw s03-par-* visible text!
  for (const [i, fs] of fieldsets.entries()) {
    const pick = (i === 0 || i === 1) ? (items[i].answer + 1) % items[i].options.length : items[i].answer;
    const rad = vm.tree(fs).filter(x => x.type === 'radio')[pick];
    rad.checked = true; rad.onchange();
  }
  vm.tree(studyNode).find(x => x.textContent === 'صحّح إجاباتي').onclick();
  const parallels = vm.tree(studyNode).filter(x => x.className === 'parallel');
  assert.equal(parallels.length, 2, 'EVERY missed skill (2/2) MUST receive its own distinct parallel retry!');
  assert.notEqual(parallels[0].getAttribute('data-parallel-id'), parallels[1].getAttribute('data-parallel-id'));
  assert.doesNotMatch(vm.text(studyNode), /s03-par-/, 'Raw technical IDs must NOT appear in visible Arabic UI text!');

  // 5. Interactive summary mini-check inside ملخصات (not dead-end static reveal!)
  const vmSum = createArchiveLiveVm({
    hash: '#mode=summary&grade=6&term=1',
    fetchImpl: async url => {
      if (String(url).includes('/api/wisaa/archive/rights')) return {ok: true, status: 200, json: async () => ({version: 1, restrictions: [], revokedIds: []})};
      return {ok: true, status: 200, json: async () => ({ok: true})};
    },
  });
  await new Promise(r => setTimeout(r, 20));
  const miniChecks = vmSum.tree(vmSum.f('insights')).filter(x => x.className === 'mini-check');
  assert.ok(miniChecks.length > 0, 'Summary cards MUST include interactive .mini-check widgets');
  const firstMini = miniChecks[0];
  const assessBtn = vmSum.tree(firstMini).find(x => x.tagName === 'BUTTON');
  assert.ok(assessBtn, 'Mini-check MUST provide interactive button inside summary card');
  assessBtn.onclick();
  const wrongBtn = vmSum.tree(firstMini).find(x => x.textContent.includes('أخطأت'));
  if (wrongBtn) wrongBtn.onclick();
  assert.ok(vmSum.tree(firstMini).some(x => x.className.includes('mini-parallel') || x.className === 'distractor-fb'));
});

// =========================================================================
// 5. N01..N07 / D01..D07: BigInt Exact Fractional Thresholds & Noor Math
// =========================================================================
await check('N07/D01 exact BigInt cross-multiplication BEFORE display rounding (0.505/1.01, 0.5049/1.01, 0.29/0.58) + Noor 0/50/75/100/absent/exempt/blank + 25/20 reject + snapshot thresholds', async () => {
  assert.equal(analyticsMod.compareDecimalRatioPct('0.505', '1.01', '50'), 0);
  assert.equal(analyticsMod.compareDecimalRatioPct('0.504', '1.01', '50'), -1);
  assert.equal(analyticsMod.compareDecimalRatioPct('0.5049', '1.01', '50'), -1); // 49.99009% display rounds to 50.0%, MUST still fail!
  assert.equal(analyticsMod.compareDecimalRatioPct('0.506', '1.01', '50'), 1);
  assert.equal(analyticsMod.compareDecimalRatioPct('0.29', '0.58', '50'), 0);

  const fracTable = 'اسم الطالب\tالدرجة\nأمل\t0.5049\nبدر\t0.505\nسارة\t0.506';
  const parsedFrac = analyticsMod.parseNoorTable(fracTable, {maxScore: 1.01, passThresholdPct: 50, supportCutoffPct: 50});
  assert.equal(parsedFrac.analysis.stats.passCount, 2, 'Only 0.505 and 0.506 pass 50% of 1.01!');
  assert.equal(parsedFrac.groups.supportGroup.length, 1);
  assert.equal(parsedFrac.groups.supportGroup[0].name, 'أمل');

  // Classic Noor contract: 0, 50, 75, 100, غائب, معفى, blank -> avg=56.25; at 60% -> 2/4 passing; at 50% pass & <60% support -> 3 passing, 2 support!
  const classicTable = 'اسم الطالب\tالدرجة\nط١\t0\nط٢\t50\nط٣\t75\nط٤\t100\nط٥\tغائب\nط٦\tمعفى\nط٧\t';
  const at60 = analyticsMod.parseNoorTable(classicTable, {maxScore: 100, passThresholdPct: 60, supportCutoffPct: 60});
  assert.equal(at60.analysis.stats.mean, 56.25);
  assert.equal(at60.analysis.counts.graded, 4);
  assert.equal(at60.analysis.stats.passCount, 2);
  const at50 = analyticsMod.parseNoorTable(classicTable, {maxScore: 100, passThresholdPct: 50, supportCutoffPct: 60});
  assert.equal(at50.analysis.stats.passCount, 3);
  assert.equal(at50.groups.supportGroup.length, 2);

  // 25/20 rejection
  const over20 = analyticsMod.parseNoorTable('اسم الطالب\tالدرجة\nط١\t25', {maxScore: 20});
  assert.equal(over20.analysis.counts.graded, 0);
  assert.equal(over20.reviewIssues[0].reason, 'exceeds_max');

  // packNoorSnapshot / readNoorSnapshot custom threshold policy roundtrip
  const packed = analyticsMod.packNoorSnapshot(at50.students, {maxScore: 100, passThreshold: 50, passThresholdPct: 50, supportCutoffPct: 60, excellenceCutoffPct: 85});
  const unpacked = analyticsMod.readNoorSnapshot(packed);
  assert.equal(unpacked.students.length, at50.students.length);
  assert.equal(unpacked.thresholds.supportCutoffPct, 60);
  assert.equal(unpacked.thresholds.passThresholdPct, 50);

  // Blind Card W (#28): auto-detect status column (الحالة -> غائب/معفى when score cell empty) + auto-detect maxScore from header ("الدرجة من 20" / "الدرجة من ٢٠")
  assert.equal(analyticsMod.noorHeaderMaxScore('الدرجة من 20'), 20);
  assert.equal(analyticsMod.noorHeaderMaxScore('الدرجة من ٢٠'), 20);
  assert.equal(analyticsMod.noorHeaderMaxScore('الدرجة / 25'), 25);
  assert.equal(analyticsMod.noorHeaderMaxScore('الدرجة'), null);
  const cardWCsv = [
    'معرف الطالب,اسم الطالب,الدرجة من ٢٠,الحالة',
    'STU-001,أحمد,18,حاضر',
    'STU-002,سارة,16,حاضر',
    'STU-003,فهد,14,حاضر',
    'STU-004,نورة,12,حاضر',
    'STU-005,خالد,,غائب',
    'STU-006,ريم,,معفى',
    'STU-007,عمر,25,حاضر',
  ].join('\n');
  const parsedW = analyticsMod.parseNoorTable(cardWCsv); // NO manual maxScore passed!
  assert.equal(parsedW.maxScore, 20, 'maxScore MUST auto-detect from header "الدرجة من ٢٠"');
  assert.equal(parsedW.inferredMaxScore, 20);
  assert.equal(parsedW.requiresMaxScoreConfirmation, false);
  assert.equal(parsedW.analysis.counts.absent, 1, 'STU-005 with empty score & status=غائب MUST count under absent=1, not missing!');
  assert.equal(parsedW.analysis.counts.exempt, 1, 'STU-006 with empty score & status=معفى MUST count under exempt=1!');
  assert.equal(parsedW.analysis.counts.missing, 0);
  assert.equal(parsedW.analysis.counts.graded, 4);
  assert.equal(parsedW.analysis.stats.mean, 15);
  assert.equal(parsedW.reviewIssues.length, 1);
  assert.equal(parsedW.reviewIssues[0].reason, 'exceeds_max');
  // Verify wisaa-client.js has inline score-correction + local redacted manager summary card without 401
  const clientSrc = readFileSync(new URL('../cloudflare/published81/wisaa/wisaa-client.js', import.meta.url), 'utf8');
  assert.match(clientSrc, /function patchRawNoorScore\(/);
  assert.match(clientSrc, /noor-inline-fix-input/);
  assert.match(clientSrc, /noor-local-manager-card/);
  assert.match(clientSrc, /بطاقة موجز للمدير \(بدون أسماء\)/);
});

// =========================================================================
// 6. R01..R10 Reports SVG Chart Counts + BiDi authRef + Q05 + O01 + G06
// =========================================================================
await check('R01..R10 SVG chart counts+percentages, BiDi-isolated authRef, Q05 B&W mark + white quiet zone, O01 4 routes & G06 zero-PII funnel', async () => {
  const sampleReport = {
    version: 2,
    title: 'تقرير التحصيل',
    documentIdentity: 'مدرسة الأندلس',
    templateOrigin: 'قالب معتمد',
    templateAuthorizationRef: 'AUTH-SCH-2026-V28',
    contentStatus: 'complete',
    approvalStatus: 'draft',
    sourceStatus: 'current',
    updatedAt: now,
    facts: 'وقائع الفصل الأول',
    sections: [],
    computedTables: [{
      caption: 'سجل نتائج الطلاب المفصل (مقفل من مصدر البيانات)',
      headers: ['الاسم', 'المعرف', 'الدرجة'],
      rows: [
        ['ط١', 'id1', '95 من 100'],
        ['ط٢', 'id2', '90 من 100'],
        ['ط٣', 'id3', '70 من 100'],
        ['ط٤', 'id4', '65 من 100'],
        ['ط٥', 'id5', '40 من 100'],
      ],
    }],
  };
  const exp = reportMod.exportModel(sampleReport, null, [], now);
  assert.ok(exp.templateOrigin.includes('(\u2066AUTH-SCH-2026-V28\u2069)'), 'authRef must be wrapped in BiDi LTR isolates!');
  const chartSec = exp.sections.find(s => s.svg);
  assert.ok(chartSec);
  assert.match(chartSec.svg, /2 \(40%\)/);
  assert.match(chartSec.svg, /1 \(20%\)/);

  // R04 recipientModel redacts individual names/IDs
  const rec = reportMod.recipientModel(sampleReport, null);
  assert.doesNotMatch(JSON.stringify(rec), /id1|ط١|وقائع الفصل/);

  // Q05 B&W mark contrast + white quiet-zone <rect> in printed QR
  const vmQr = createArchiveLiveVm({
    hash: '#mode=exam&type=central&grade=6&term=1&year=1447&kind=past',
    fetchImpl: async url => {
      if (String(url).includes('/api/wisaa/archive/rights')) return {ok: true, status: 200, json: async () => ({version: 1, restrictions: [], revokedIds: []})};
      return {ok: true, status: 200, json: async () => ({ok: true})};
    },
  });
  await new Promise(r => setTimeout(r, 20));
  vmQr.f('qr-print').onclick();
  const marks = vmQr.tree(vmQr.f('paper')).filter(x => x.className === 'mark');
  assert.ok(marks.length > 0);
  assert.equal(marks[0].getAttribute('data-bw-contrast'), '1');
  assert.equal(marks[0].style.border, '1.5px solid #000');
  const qrRects = vmQr.tree(vmQr.f('paper')).filter(x => x.tagName === 'RECT' && x.getAttribute('fill') === '#fff');
  assert.ok(qrRects.length > 0, 'Every QR SVG must include solid white quiet-zone background rect!');

  // O01 owner-device.mjs covers all 4 routes including /wisaa
  for (const route of ['/wisaa', '/wisaa/home', '/wisaa/create', '/wisaa/library']) {
    assert.equal(ownerDev.eligible(new URL('https://wisaa.test' + route + '?field=cold'), 'GET'), true);
    assert.equal(ownerDev.eligible(new URL('https://wisaa.test' + route + '?field=warm'), 'GET'), true);
  }

  // G06 zero-PII growth funnel rejects PII payloads & aggregates valid milestones by Riyadh day
  await assert.rejects(
    () => adminMod.handleGrowthApi(new Request('https://wisaa.test/api/wisaa/growth/milestone', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({milestone: 'qr', studentId: 's123'})}), db, now),
    {code: 'invalid_growth_milestone'},
  );
  for (const ms of ['direct', 'qr', 'summary', 'start', 'complete', 'qr']) {
    const r = await adminMod.handleGrowthApi(new Request('https://wisaa.test/api/wisaa/growth/milestone', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({milestone: ms})}), db, now);
    assert.equal(r.status, 200);
  }
  const sumRes = await adminMod.handleGrowthApi(new Request('https://wisaa.test/api/wisaa/growth/summary', {method: 'GET'}), db, now);
  const sumJson = await sumRes.json();
  assert.equal(sumJson.piiFree, true);
  assert.equal(sumJson.totals.qr, 2);
  assert.equal(sumJson.totals.direct, 1);
  assert.equal(sumJson.totals.complete, 1);
});

console.log(JSON.stringify({suite: 'check-wisaa-sec-wave2', passed, failed: 0, ok: true}));
