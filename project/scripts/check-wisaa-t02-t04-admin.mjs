// Automated verification suite for Wave 2A Specialist 13:
// T02 (PBKDF2 local auth, verified-ownership linking without silent merge, single-use recovery),
// T04 (scoped, expiring, revocable single-exam reviewer delegation),
// L06 (safe return-to-work cookie bridge),
// Smart Admin Dashboard 2026 (fail-closed SSR & API owner gate, CRUD, Bulk, Block, Feature Flags,
// Archive Rights A05/A07, Redacted Audit Logs JSON/CSV), O02 render-jobs, OMR 422, and learn probe.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync, readdirSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {createHash, randomBytes} from 'node:crypto';

const hooks = registerHooks({
  resolve(s, c, next) { return s.endsWith('?raw') ? {url: new URL(s, c.parentURL).href, shortCircuit: true} : next(s, c); },
  load(u, c, next) { return u.endsWith('?raw') ? {format: 'module', source: 'export default "";', shortCircuit: true} : next(u, c); },
});
const {routeWisaa} = await import('../cloudflare/published81/wisaa/wisaa-api.js');
hooks.deregister();

const hex = n => randomBytes(n).toString('hex');
const sha = x => createHash('sha256').update(x).digest('hex');
const sql = new DatabaseSync(':memory:');
const root = new URL('../cloudflare/', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
for (const row of JSON.parse(read('published81/schema-metadata.json')).result[0].results) {
  if (row.type === 'table' && row.sql && !/^(?:sqlite_|_cf_)/.test(row.name)) sql.exec(row.sql);
}
sql.exec(read('published81/plans-schema.sql'));
for (const f of readdirSync(new URL('migrations/', root)).sort().filter(f => /^00(1[2-9]|2[0-9])_.*sql$/.test(f))) {
  sql.exec(read('migrations/' + f));
}

const prepare = (s, params = []) => ({
  bind(...args) { return prepare(s, args); },
  async first(k) { const r = sql.prepare(s).get(...params); return (k ? r?.[k] : r) ?? null; },
  async all() { return {results: sql.prepare(s).all(...params), success: true}; },
  run() { const m = sql.prepare(s).run(...params); return {meta: {changes: m.changes, last_row_id: m.lastInsertRowid}, success: true, results: []}; },
});
const db = {prepare, batch(list) { sql.exec('BEGIN'); try { const out = list.map(x => x.run()); sql.exec('COMMIT'); return out; } catch (e) { sql.exec('ROLLBACK'); throw e; } }};

const origin = 'https://wisaa.test';
const ADMIN_EMAIL = 'owner@wisaa-verify.test';
let now = Date.UTC(2026, 11, 28, 12, 0, 0);

// Live D1-backed /api/classroom/me mock matching kernel session lookup (so newly registered/logged-in sessions work end-to-end!)
const previous = {
  fetch: async req => {
    const cookie = req.headers.get('cookie') || '';
    const part = cookie.split(';').map(s => s.trim()).find(s => s.startsWith('__Host-nafs_teacher='));
    const token = part ? part.slice(20) : '';
    if (!/^[a-f0-9]{64}$/.test(token)) return Response.json({error: 'login_required'}, {status: 401});
    const row = sql.prepare(
      'SELECT s.csrf, s.expires_at, t.id, t.email, t.name, t.school FROM classroom_sessions s JOIN classroom_teachers t ON t.id=s.teacher_id WHERE s.token_hash=?'
    ).get(sha(token));
    if (!row || Number(row.expires_at) <= now) return Response.json({error: 'login_required'}, {status: 401});
    const admin = row.email.trim().toLowerCase() === ADMIN_EMAIL;
    return Response.json({teacher: {id: row.id, email: row.email, name: row.name, school: row.school, admin}, csrf: row.csrf});
  },
};

function seedUser(name, email, {schoolId = null, role = 'teacher'} = {}) {
  const id = hex(16), token = hex(32), csrf = hex(32);
  sql.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)').run(id, 'google:' + id, email, name, '', now);
  sql.prepare('INSERT INTO classroom_sessions(token_hash,teacher_id,csrf,expires_at) VALUES(?,?,?,?)').run(sha(token), id, csrf, now + 7 * 86400000);
  if (schoolId) {
    sql.prepare('INSERT OR IGNORE INTO nafs_schools(id,name,created_by,created_at) VALUES(?,?,?,?)').run(schoolId, 'مدرسة الاختبار', id, now);
    sql.prepare('INSERT OR REPLACE INTO nafs_school_members(teacher_id,school_id,role,active,consented_at,auto_share) VALUES(?,?,?,1,?,1)').run(id, schoolId, role, now);
  }
  return {id, email, name, token, csrf, schoolId};
}

async function call(path, {method, actor = null, body, env = {}, clock} = {}) {
  const headers = {'X-Wisaa-Test-Clock': String(clock ?? now), Origin: origin};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (actor) {
    headers.Cookie = '__Host-nafs_teacher=' + actor.token;
    if (actor.csrf) headers['X-CSRF-Token'] = actor.csrf;
    if (actor.schoolId) headers['X-Wisaa-School'] = actor.schoolId;
  }
  const req = new Request(origin + path, {method: method || (body !== undefined ? 'POST' : 'GET'), headers, body: body !== undefined ? JSON.stringify(body) : undefined});
  const mergedEnv = {DB: db, CLASSROOM_ORIGIN: origin, WISAA_TEST_CLOCK: '1', CLASSROOM_ADMIN_EMAIL: ADMIN_EMAIL, ...env};
  const res = await routeWisaa(req, mergedEnv, {}, {previous});
  const ct = res.headers.get('Content-Type') || '';
  const data = ct.includes('json') ? await res.json() : await res.text();
  return {status: res.status, headers: res.headers, data};
}

const results = [];
async function check(id, fn) {
  await fn();
  results.push({id, pass: true});
  console.log('PASS', id);
}

const owner = seedUser('مالك المنصة', ADMIN_EMAIL);
const googleUser = seedUser('معلم جوجل', 'google.teacher@example.test', {schoolId: 'sch_t04', role: 'teacher'});
const reviewer = seedUser('مراجع محكّم', 'reviewer@example.test');
const bystander = seedUser('مستخدم آخر', 'bystander@example.test');

// 1. T02: Registration, Login, Anti-Silent-Merge on email collision, Single-Use Recovery + Session Revocation
await check('T02-01 local register & login with email/username + PBKDF2-SHA256 + no silent merge on existing Google email', async () => {
  // Collision with existing Google teacher email MUST return 409 (zero silent merge!)
  const collide = await call('/api/wisaa/auth/register', {body: {name: 'مهاجم', email: 'google.teacher@example.test', password: 'StrongPass123!'}});
  assert.equal(collide.status, 409);
  assert.equal(collide.data.error, 'identity_conflict');

  // Fresh registration succeeds and sets __Host-nafs_teacher cookie
  const reg = await call('/api/wisaa/auth/register', {body: {name: 'معلم محلي', email: 'local.t1@example.test', username: 'local_t1', password: 'Password@2026'}});
  assert.equal(reg.status, 201);
  assert.equal(reg.data.ok, true);
  const ck = reg.headers.get('Set-Cookie') || '';
  assert.match(ck, /^__Host-nafs_teacher=[a-f0-9]{64};/);
  const token1 = ck.match(/__Host-nafs_teacher=([a-f0-9]{64})/)[1];

  // Wrong password rejected 401
  const bad = await call('/api/wisaa/auth/login', {body: {identifier: 'local_t1', password: 'WrongPassword!'}});
  assert.equal(bad.status, 401);

  // Username login succeeds and works with /api/wisaa/me
  const login = await call('/api/wisaa/auth/login', {body: {identifier: 'local_t1', password: 'Password@2026'}});
  assert.equal(login.status, 200);
  const token2 = (login.headers.get('Set-Cookie') || '').match(/__Host-nafs_teacher=([a-f0-9]{64})/)[1];
  const me = await call('/api/wisaa/me', {actor: {token: token2, csrf: login.data.csrf}});
  assert.equal(me.status, 200);
  assert.equal(me.data.teacherId, reg.data.teacher.id);

  // Single-use recovery token revokes old sessions & refuses second use (410)
  // Never expose a reset token on the request channel. No external calls in this suite.
  const inbox = [];
  const mail = {async sendVerifiedRecovery(message) { inbox.push(message); return true; }};
  const issue = (identifier, env={}) => call('/api/wisaa/auth/recovery/request', {
    body: {identifier}, env: {WISAA_RECOVERY_MAIL: mail, ...env}
  });
  const reqRec = await issue('local_t1');
  assert.equal(reqRec.status, 200);
  assert.equal(reqRec.data.singleUse, true);
  assert.equal('previewToken' in reqRec.data, false);
  assert.match(reqRec.headers.get('Cache-Control'), /no-store/);
  assert.equal(inbox.length, 1);
  const reset = inbox[0];
  assert.equal(reset.teacherId, reg.data.teacher.id);
  assert.equal(reset.to, 'local.t1@example.test');
  assert.equal(reset.expiresAt, now + 900000);
  assert.match(reset.token, /^[a-f0-9]{64}$/);
  assert.equal(JSON.stringify(reqRec.data).includes(reset.token), false);

  const redeem1 = await call('/api/wisaa/auth/recovery/redeem', {env:{WISAA_RECOVERY_MAIL:mail}, body: {token: reset.token, newPassword: 'NewPassword@2026'}});
  assert.equal(redeem1.status, 200);
  assert.equal(redeem1.data.singleUseConsumed, true);
  assert.equal(redeem1.data.sessionsRevoked, true);

  // Second use of the same recovery token MUST fail 410
  const redeem2 = await call('/api/wisaa/auth/recovery/redeem', {env:{WISAA_RECOVERY_MAIL:mail}, body: {token: reset.token, newPassword: 'AnotherPass@2026'}});
  assert.equal(redeem2.status, 410);

  // Old sessions (token1, token2) MUST be revoked (401)
  assert.equal((await call('/api/wisaa/me', {actor: {token: token1, csrf: reg.data.csrf}})).status, 401);
  assert.equal((await call('/api/wisaa/me', {actor: {token: token2, csrf: login.data.csrf}})).status, 401);

  // Old password rejected, new password works
  assert.equal((await call('/api/wisaa/auth/login', {body: {identifier: 'local_t1', password: 'Password@2026'}})).status, 401);
  assert.equal((await call('/api/wisaa/auth/login', {body: {identifier: 'local_t1', password: 'NewPassword@2026'}})).status, 200);
});

await check('T02-03 isolated recovery: private and unconfigured environments fail closed, delivery failure invalidates, expiry enforced', async () => {
  const body = {identifier: 'local_t1'};
  const url = '/api/wisaa/auth/recovery/request';
  let delivered = 0, last;
  const mail = {async sendVerifiedRecovery(msg) { delivered++; last = msg; return true; }};
  for (const env of [
    {WISAA_TEST_CLOCK:'0'}, {WISAA_RECOVERY_DELIVERY_MODE:'inline_preview'},
    {NAFS_REVIEW81_PRIVATE:'1', WISAA_RECOVERY_MAIL:mail},
    {GOOGLE_CLIENT_ID:'native-private-review-no-oauth', WISAA_RECOVERY_MAIL:mail}
  ]) {
    const res = await call(url, {body, env});
    assert.equal(res.status, 503);
    assert.equal('previewToken' in res.data, false);
    assert.equal((await call('/api/wisaa/auth/recovery/redeem', {env, body:{}})).status, 503);
  }
  const env = {WISAA_RECOVERY_MAIL: mail};
  const unknown = await call(url, {body: {identifier:'unregistered@example.test'}, env});
  assert.equal(unknown.status, 200);
  assert.equal(delivered, 0);
  const req = await call(url, {body, env});
  assert.deepEqual(req.data, unknown.data);
  assert.equal(delivered, 1);
  const redeem = (token,clock) => call('/api/wisaa/auth/recovery/redeem', {env, body: {token, newPassword: 'ValidPassword2026!'}, clock});
  assert.equal((await redeem(last.token, last.expiresAt)).status, 410);
  for (const throws of [false, true]) {
    const unavailable = {async sendVerifiedRecovery(message) {
      last = message;
      if (throws) throw new Error('mail-unavailable');
      return false;
    }};
    const failed = await call(url, {body, env: {WISAA_RECOVERY_MAIL: unavailable}});
    assert.deepEqual(failed.data, unknown.data);
    assert.equal((await redeem(last.token, now)).status, 410);
    assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM wisaa_admin_audit_logs WHERE meta_json LIKE ?').get('%'+last.token+'%').n, 0);
  }
});

await check('T02-02 verified-ownership identity linking prevents cross-account hijack and links same owner', async () => {
  const start = await call('/api/wisaa/auth/link/start', {actor: googleUser, body: {provider: 'password'}});
  assert.equal(start.status, 201);
  // Another user trying to confirm googleUser's challenge MUST fail 403
  const hijack = await call('/api/wisaa/auth/link/confirm', {actor: bystander, body: {challengeToken: start.data.challengeToken, password: 'HijackPass123!'}});
  assert.equal(hijack.status, 403);
  // Linking with another account's email MUST fail 409 (zero silent merge!)
  const crossEmail = await call('/api/wisaa/auth/link/confirm', {actor: googleUser, body: {challengeToken: start.data.challengeToken, email: 'local.t1@example.test', password: 'ValidPass123!'}});
  assert.equal(crossEmail.status, 409);
  // Confirming with owner's own email + new username succeeds
  const linked = await call('/api/wisaa/auth/link/confirm', {actor: googleUser, body: {challengeToken: start.data.challengeToken, username: 'g_linked', password: 'LinkedPass@2026'}});
  assert.equal(linked.status, 200);
  assert.equal(linked.data.linked, true);
  // Reusing link challenge fails 410/403
  const reuse = await call('/api/wisaa/auth/link/confirm', {actor: googleUser, body: {challengeToken: start.data.challengeToken, password: 'LinkedPass@2026'}});
  assert.ok([403, 410].includes(reuse.status));
  // Now googleUser can sign in via username+password too
  const gLogin = await call('/api/wisaa/auth/login', {body: {identifier: 'g_linked', password: 'LinkedPass@2026'}});
  assert.equal(gLogin.status, 200);
  const ids = await call('/api/wisaa/auth/identities', {actor: googleUser});
  assert.equal(ids.status, 200);
  assert.ok(ids.data.identities.some(i => i.provider === 'google'));
  assert.ok(ids.data.identities.some(i => i.provider === 'password'));
});

// 2. L06: Return-to-work cookie & providers honesty
await check('L06 return-to-work cookie validation rejects open redirect and accepts /wisaa/*', async () => {
  const good = await call('/api/wisaa/auth/return', {body: {next: '/wisaa/create?draft=1'}});
  assert.equal(good.status, 200);
  assert.equal(good.data.next, '/wisaa/create?draft=1');
  assert.match(good.headers.get('Set-Cookie') || '', /__Host-wisaa_return=/);
  const evil = await call('/api/wisaa/auth/return', {body: {next: 'https://evil.example/phish'}});
  assert.equal(evil.status, 200);
  assert.equal(evil.data.next, null);
  const prov = await call('/api/wisaa/auth/providers');
  assert.equal(prov.status, 200);
  assert.equal(prov.data.providers.password.enabled, true);
  assert.equal(prov.data.providers.guest.enabled, true);
});

// 3. T04: Scoped, Expiring & Revocable Single-Exam Reviewer Delegation
await check('T04 scoped expiring & revocable single-exam reviewer delegation isolates scope and expires/revokes immediately', async () => {
  const asm1 = 'asmt_t04_1', asm2 = 'asmt_t04_2';
  const formsJson = JSON.stringify({forms: [{formCode: 'A', items: [{questionId: 'q1', type: 'mcq', stem: '٢+٢', options: [{id: 'a', text: '٤'}], answerKey: 'a', points: 2}]}]});
  sql.prepare("INSERT INTO wisaa_saved_assessments(id,scope_id,owner_id,title,track_id,share_code,policy_json,forms_json,version,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,1,'draft',?,?)")
    .run(asm1, 'school:sch_t04', googleUser.id, 'اختبار مراجعة مقيّد', 'general-ed', 'code_t04_1', '{}', formsJson, now, now);
  sql.prepare("INSERT INTO wisaa_saved_assessments(id,scope_id,owner_id,title,track_id,share_code,policy_json,forms_json,version,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,1,'draft',?,?)")
    .run(asm2, 'school:sch_t04', googleUser.id, 'اختبار خاص غير مفوّض', 'general-ed', 'code_t04_2', '{}', formsJson, now, now);

  // Self-delegation refused 422
  const selfDel = await call(`/api/wisaa/assessments/${asm1}/delegations`, {actor: googleUser, body: {delegateTeacherId: googleUser.id, expiresHours: 2}});
  assert.equal(selfDel.status, 422);

  // Valid 2-hour delegation to independent reviewer
  const created = await call(`/api/wisaa/assessments/${asm1}/delegations`, {actor: googleUser, body: {delegateEmail: reviewer.email, expiresHours: 2}});
  assert.equal(created.status, 201);
  const tok = created.data.token, delId = created.data.delegation.id;

  // Bystander blocked 403; guest blocked 401
  assert.equal((await call(`/api/wisaa/assessments/delegated/${tok}`)).status, 401);
  assert.equal((await call(`/api/wisaa/assessments/delegated/${tok}`, {actor: bystander})).status, 403);

  // Reviewer can read ONLY asm1 and submit decision; cannot access asm2
  const view = await call(`/api/wisaa/assessments/delegated/${tok}`, {actor: reviewer});
  assert.equal(view.status, 200);
  assert.equal(view.data.assessment.id, asm1);
  assert.equal(view.data.assessment.submissions, undefined);
  const dec = await call(`/api/wisaa/assessments/delegated/${tok}/decision`, {actor: reviewer, body: {decision: 'approved', note: 'مراجعة علمية سليمة'}});
  assert.equal(dec.status, 200);
  assert.equal(dec.data.decision.decision, 'approved');

  // After expiry (now + 3 hours), saved link returns 410 immediately!
  const expired = await call(`/api/wisaa/assessments/delegated/${tok}`, {actor: reviewer, clock: now + 3 * 3600000});
  assert.equal(expired.status, 410);
  assert.equal(expired.data.error, 'delegation_expired_or_revoked');

  // Immediate revocation also blocks before expiry with 410
  const rev = await call(`/api/wisaa/assessments/${asm1}/delegations/${delId}/revoke`, {actor: googleUser, body: {}});
  assert.equal(rev.status, 200);
  assert.equal((await call(`/api/wisaa/assessments/delegated/${tok}`, {actor: reviewer})).status, 410);
});

// 4. Smart Admin Dashboard 2026: Fail-Closed SSR & API Owner Gate (Zero Hardcoded Fallback!)
await check('ADMIN-01 SSR & API fail-closed owner gate blocks guests (401), non-owners (403), and unconfigured env (403)', async () => {
  // SSR /wisaa/admin
  assert.equal((await call('/wisaa/admin')).status, 401);
  assert.equal((await call('/wisaa/admin', {actor: googleUser})).status, 403);
  assert.equal((await call('/wisaa/admin', {actor: owner, env: {CLASSROOM_ADMIN_EMAIL: ''}})).status, 403);
  const okPage = await call('/wisaa/admin', {actor: owner});
  assert.equal(okPage.status, 200);
  assert.match(okPage.data, /id="wisaa-admin-root"/);
  assert.match(okPage.data, /wisaa-admin\.js/);
  assert.match(okPage.data, /wisaa-admin\.css/);

  // API /api/wisaa/admin/overview
  assert.equal((await call('/api/wisaa/admin/overview')).status, 401);
  assert.equal((await call('/api/wisaa/admin/overview', {actor: googleUser})).status, 403);
  assert.equal((await call('/api/wisaa/admin/overview', {actor: owner, env: {CLASSROOM_ADMIN_EMAIL: ''}})).status, 403);
  const ov = await call('/api/wisaa/admin/overview', {actor: owner});
  assert.equal(ov.status, 200);
  assert.equal(ov.data.platformAdmin, true);
  assert.equal(Array.isArray(ov.data.daily.days), true);
  assert.equal(ov.data.daily.days.length, 14);
});

// 5. Smart Admin CRUD + Block/Unblock + Bulk + Feature Flags + Archive Rights (A05/A07) + Audit Logs
await check('ADMIN-02 full CRUD, Bulk Select, Block/Unblock immediate enforcement, Feature Flags, Archive Rights, Audit CSV', async () => {
  // Users CRUD + Block immediately suspends target session!
  const uNew = await call('/api/wisaa/admin/users', {actor: owner, body: {name: 'معلم جديد', email: 'new.admin.user@example.test', school: 'مدرسة الأفق', accessDays: 30}});
  assert.equal(uNew.status, 201);
  const uPatch = await call(`/api/wisaa/admin/users/${uNew.data.user.id}`, {method: 'PATCH', actor: owner, body: {name: 'معلم محدث'}});
  assert.equal(uPatch.status, 200);
  // Block bystander -> bystander's /api/wisaa/me fails immediately with 401/403 (sessions deleted + block active)
  const blk = await call(`/api/wisaa/admin/users/${bystander.id}/block`, {actor: owner, body: {blocked: true, reason: 'اختبار حظر'}});
  assert.equal(blk.status, 200);
  const bStatus = (await call('/api/wisaa/me', {actor: bystander})).status;
  assert.ok([401, 403].includes(bStatus));
  // Unblock via bulk action
  const bulkUnblk = await call('/api/wisaa/admin/users/bulk', {actor: owner, body: {ids: [bystander.id], action: 'unblock', reason: 'فك اختبار'}});
  assert.equal(bulkUnblk.status, 200);
  assert.equal(bulkUnblk.data.affectedCount, 1);

  // Schools CRUD + Bulk
  const scNew = await call('/api/wisaa/admin/schools', {actor: owner, body: {name: 'ثانوية التميز', seats: 50, planDays: 90}});
  assert.equal(scNew.status, 201);
  assert.equal(scNew.data.school.planActive, true);
  const scBulk = await call('/api/wisaa/admin/schools/bulk', {actor: owner, body: {ids: [scNew.data.school.id], action: 'extend_plan', days: 30}});
  assert.equal(scBulk.status, 200);
  const scDel = await call(`/api/wisaa/admin/schools/${scNew.data.school.id}`, {method: 'DELETE', actor: owner, body: {reason: 'تنظيف'}});
  assert.equal(scDel.status, 200);

  // Content CRUD + Bulk
  const cNew = await call('/api/wisaa/admin/content', {actor: owner, body: {title: 'تجميعة علوم خامس', kind: 'collection', subject: 'علوم', grade: 'خامس', visibility: 'private'}});
  assert.equal(cNew.status, 201);
  const cUpd = await call(`/api/wisaa/admin/content/${cNew.data.item.id}`, {method: 'PATCH', actor: owner, body: {title: 'تجميعة علوم خامس محدثة'}});
  assert.equal(cUpd.status, 200);
  const cBulk = await call('/api/wisaa/admin/content/bulk', {actor: owner, body: {ids: [cNew.data.item.id], type: 'library', action: 'delete'}});
  assert.equal(cBulk.status, 200);
  assert.equal(cBulk.data.affectedCount, 1);

  // Live Feature Flags
  const fPut = await call('/api/wisaa/admin/features', {method: 'PUT', actor: owner, body: {key: 'maintenance_notice_ar', enabled: true, text: 'صيانة مجدولة مساء الجمعة'}});
  assert.equal(fPut.status, 200);
  const fGet = await call('/api/wisaa/admin/features', {actor: owner});
  assert.equal(fGet.data.flags.find(f => f.key === 'maintenance_notice_ar').enabled, true);

  // Archive Rights Overlay (A05/A07 — #47 contract)
  const rPost = await call('/api/wisaa/archive/rights', {actor: owner, body: {resourceId: 'a12345', revoked: true, reason: 'سحب فوري من المالك'}});
  assert.equal(rPost.status, 200);
  assert.match(rPost.headers.get('Cache-Control') || '', /no-store/);
  assert.ok(rPost.data.revokedIds.includes('a12345'));
  const rGet = await call('/api/wisaa/archive/rights');
  assert.equal(rGet.status, 200);
  assert.match(rGet.headers.get('Cache-Control') || '', /no-store/);
  assert.equal(rGet.data.version, 1);
  assert.equal(rGet.data.restrictions[0].revoked, true);

  // Redacted Audit Logs (JSON + CSV)
  const logs = await call('/api/wisaa/admin/logs', {actor: owner});
  assert.equal(logs.status, 200);
  assert.ok(logs.data.logs.length >= 6);
  assert.doesNotMatch(JSON.stringify(logs.data), /Password@2026|NewPassword@2026|LinkedPass@2026/);
  const logsCsv = await call('/api/wisaa/admin/logs?format=csv', {actor: owner});
  assert.equal(logsCsv.status, 200);
  assert.match(logsCsv.data, /trace_id,created_at,action/);
});

// 6. Cross-team wires: O02 render-jobs operationId, OMR 422 (#52), learn/queue?probe=1 (#53)
await check('WIRES-01 O02 render-jobs idempotency, OMR options>4 422, and learn/queue?probe=1 200 without 401', async () => {
  // OMR options=5 rejected with 422
  const omrBad = await call('/api/wisaa/omr/sheet.svg?questions=10&options=5');
  assert.equal(omrBad.status, 422);
  // learn/queue?probe=1 returns 200 active:false for guest (zero 401!)
  const probe = await call('/api/wisaa/learn/queue?probe=1');
  assert.equal(probe.status, 200);
  assert.equal(probe.data.active, false);
  // O02 render-jobs operationId returns single renderJobId on duplicate/retry
  const rj1 = await call('/api/wisaa/render-jobs', {actor: googleUser, body: {operationId: 'op_export_001', contentVersionId: 'cv_1', format: 'docx'}});
  assert.equal(rj1.status, 201);
  const rj2 = await call('/api/wisaa/render-jobs', {actor: googleUser, body: {operationId: 'op_export_001', contentVersionId: 'cv_1', format: 'docx'}});
  assert.equal(rj2.status, 200);
  assert.equal(rj2.data.replayed, true);
  assert.equal(rj2.data.renderJob.renderJobId, rj1.data.renderJob.renderJobId);
});

console.log(JSON.stringify({passed: results.length, total: results.length, allPass: true}));
sql.close();
