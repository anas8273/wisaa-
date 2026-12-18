import assert from 'node:assert/strict';
import {createHash, randomBytes} from 'node:crypto';
import {build} from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';
import {Miniflare} from 'miniflare';
import {planSchoolFamilyStatements, review81Statements} from './generate-review81-schema.mjs';
import {prefixReviewSql} from '../cloudflare/published81/review81-database.js';

const root = path.resolve(import.meta.dirname, '..');
const output = path.resolve(process.argv[2] || path.join(root, '.sites-runtime/plan-scopes.json'));
const origin = 'https://plans-test.example';
const bytes = length => randomBytes(length).toString('hex');
const sha = value => createHash('sha256').update(value).digest('hex');
const workerPath = path.join(root, '.sites-runtime/public81-draft-build/canonical-worker.js');
const workerSha256 = sha(await fs.readFile(workerPath));
const day = 86400000;
const adminEmail = 'admin@plans.example.test';
const checks = [];
const entered = Promise.withResolvers();
const resume = Promise.withResolvers();
const entry = `
import worker from ${JSON.stringify(workerPath)};
export default {fetch(request,env,ctx) {
 if(!request.headers.has('X-Local-Plan-Read-Barrier'))return worker.fetch(request,env,ctx);
 let blocked=false;
 const wrap=(statement,sql)=>new Proxy(statement,{get(target,key){
  if(key==='bind')return (...values)=>wrap(target.bind(...values),sql);
  if(key==='first'&&sql.startsWith('SELECT p.*, CASE WHEN'))return async (...values)=>{
   if(!blocked){blocked=true;await env.PLAN_FIXTURE.fetch('https://local-fixture.test/wait');}
   return target.first(...values);
  };
  const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;
 }});
 const db=new Proxy(env.DB,{get(target,key){
  if(key==='prepare')return sql=>wrap(target.prepare(sql),sql);
  const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;
 }});
 return worker.fetch(request,{...env,DB:db},ctx);
}};
`;
const bundle = await build({stdin:{contents:entry,resolveDir:root},bundle:true,write:false,format:'esm',platform:'browser',external:['cloudflare:workers']});
const mf = new Miniflare({
  modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-05-22',
  cf: false, telemetry: {enabled: false},
  bindings: {
    CLASSROOM_ORIGIN: origin, CLASSROOM_ENABLED: '1',
    CLASSROOM_PLANS_ENABLED: '1', CLASSROOM_SCHOOL_ENABLED: '1', CLASSROOM_FAMILY_ENABLED: '1',
    GOOGLE_CLIENT_ID: 'fixture-only', GOOGLE_CLIENT_SECRET: 'fixture-only', CLASSROOM_ADMIN_EMAIL: adminEmail,
  },
  d1Databases: {DB: 'plan-scope-local-test', PRIVATE: 'plan-review-migration-local-test'},
  serviceBindings: {
    ASSETS: async () => new Response('not found', {status: 404}),
    PLAN_FIXTURE: async () => {
      entered.resolve();
      await resume.promise;
      return new Response(null, {status:204});
    },
  },
  outboundService: async () => new Response('outbound disabled', {status: 503}),
});
const db = await mf.getD1Database('DB');

async function createAccount(email, {individualAccess = false} = {}) {
  const id = bytes(16), token = bytes(32), csrf = bytes(16);
  await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)')
    .bind(id, 'fixture-' + id, email, 'حساب اختبار الباقات', 'مدرسة تجريبية', Date.now()).run();
  await db.prepare('INSERT INTO classroom_sessions(token_hash,teacher_id,csrf,expires_at) VALUES(?,?,?,?)')
    .bind(sha(token), id, csrf, Date.now() + day).run();
  if (individualAccess) {
    await db.prepare('INSERT INTO classroom_access VALUES(?,?,?,?)').bind(email, Date.now() + day, id, Date.now()).run();
  }
  return {id, cookie: '__Host-nafs_teacher=' + token, csrf};
}

async function call(route, account, {method = 'GET', data, csrf = account?.csrf, from = origin, barrier = false} = {}) {
  const response = await mf.dispatchFetch(origin + route, {
    method,
    headers: {
      Origin: from, 'Sec-Fetch-Site': from === origin ? 'same-origin' : 'cross-site',
      ...(account ? {Cookie: account.cookie, 'X-CSRF-Token': csrf} : {}),
      ...(data ? {'Content-Type': 'application/json'} : {}),
      ...(barrier ? {'X-Local-Plan-Read-Barrier':'1'} : {}),
    },
    ...(data ? {body: JSON.stringify(data)} : {}),
  });
  const body = response.headers.get('Content-Type')?.includes('application/json') ? await response.json() : await response.text();
  return {status: response.status, body, headers: response.headers};
}

async function expect(promise, status, error) {
  const result = await promise;
  assert.equal(result.status, status, JSON.stringify(result.body));
  if (error) assert.equal(result.body.error, error);
  return result.body;
}

const api = '/api/classroom';
const plans = api + '/plans';
const mutation = (action, expectedVersion, data = {}) => ({action, expectedVersion, requestId: bytes(16), ...data});
try {
  const metadata = JSON.parse(await fs.readFile(path.join(root, 'cloudflare/published81/schema-metadata.json'), 'utf8')).result[0].results;
  for (const type of ['table','index','trigger']) {
    for (const row of metadata.filter(row => row.type === type && row.sql && !row.name.startsWith('sqlite_'))) await db.prepare(row.sql).run();
  }
  const content = await fs.readFile(path.join(root, 'cloudflare/published81/public82-content.sql'), 'utf8');
  for (const sql of content.split('--> statement-breakpoint').filter(statement => statement.trim())) await db.prepare(sql).run();
  const supplemental = await planSchoolFamilyStatements();
  for (const sql of supplemental) await db.prepare(sql).run();

  const admin = await createAccount(adminEmail);
  const family = await createAccount('parent@plans.example.test');
  const teacher = await createAccount('teacher@plans.example.test');
  const dual = await createAccount('dual@plans.example.test', {individualAccess: true});
  const principal = await createAccount('director@plans.example.test');
  const schoolId = bytes(16);
  await db.prepare('INSERT INTO nafs_schools(id,name,created_by,created_at) VALUES(?,?,?,?)')
    .bind(schoolId, 'مدرسة خطة محلية', admin.id, Date.now()).run();
  for (const [person, role] of [[principal,'principal'],[teacher,'teacher'],[dual,'teacher']]) {
    await db.prepare('INSERT INTO nafs_school_members(teacher_id,school_id,role,active,consented_at,auto_share) VALUES(?,?,?,1,?,0)')
      .bind(person.id, schoolId, role, Date.now()).run();
  }
  // Apply the additive migration again after creating existing baseline records.
  for (const sql of supplemental) await db.prepare(sql).run();
  assert.equal((await db.prepare('SELECT COUNT(*) AS total FROM nafs_school_members WHERE school_id=?').bind(schoolId).first()).total, 3);
  const privateDb = await mf.getD1Database('PRIVATE');
  for (const sql of (await review81Statements()).statements) await privateDb.prepare(sql).run();
  for (const sql of supplemental) await privateDb.prepare(prefixReviewSql(sql)).run();
  assert(await privateDb.prepare("SELECT name FROM sqlite_master WHERE name='review81_classroom_plans'").first());
  assert.equal(await privateDb.prepare("SELECT name FROM sqlite_master WHERE name='classroom_plans'").first(), null);
  checks.push('Additive schema reapplies with existing school rows intact and the Sites database is separately namespaced.');

  const schoolPath = plans + '/school/' + schoolId;
  const familyPath = plans + '/family/' + family.id;
  const update = (url, data, account = admin, options = {}) => call(url, account, {method: 'PUT', data, ...options});
  const me = account => expect(call(api + '/me', account), 200);
  assert.match(await expect(call('/plans', admin), 200), /plan-lookup/);
  await expect(call(plans, null), 401, 'login_required');
  await expect(call(schoolPath, principal), 403, 'admin_required');
  await expect(update(schoolPath, mutation('activate', 0, {days: 30, seats: 2}), teacher), 403, 'admin_required');
  await expect(update(schoolPath, mutation('activate', 0, {days: 30, seats: 2}), admin, {csrf: 'wrong'}), 403, 'csrf_rejected');
  await expect(update(schoolPath, mutation('activate', 0, {days: 30, seats: 2}), admin, {from: 'https://unrelated.test'}), 403, 'origin_rejected');
  await expect(call(plans + '/school/' + bytes(16), admin), 404, 'plan_target_not_found');
  await expect(update(schoolPath, mutation('activate', 0, {days: 30, seats: 1})), 409, 'plan_changed_or_seats_in_use');
  assert.equal((await me(teacher)).teacher.active, false);
  const grant = mutation('activate', 0, {days: 30, seats: 2});
  const slow = update(schoolPath, grant, admin, {barrier:true});
  let committed;
  try {
    await Promise.race([entered.promise,slow.then(result=>assert.fail('Missing read barrier: '+result.status))]);
    committed = await expect(update(schoolPath, grant), 200);
  } finally {resume.resolve();}
  assert.equal(committed.reused, false);
  assert.deepEqual(await expect(slow, 200), {ok:true,version:committed.version,reused:true});
  await expect(update(schoolPath, {...grant, seats: 3}), 409, 'request_already_used');
  const initial = await expect(call(schoolPath, admin), 200);
  assert(initial.active && initial.seats === 2 && initial.version === 1);
  assert.equal((await me(principal)).teacher.active, false);
  assert.equal((await me(teacher)).teacher.active, true);

  const catalog = await expect(call(api + '/catalog?grade=g3&subject=math', teacher), 200);
  const assignment = {
    requestId: bytes(16), title: 'اختبار خطة المدرسة', className: 'مجموعة تجريبية',
    grade: 'g3', subject: 'math', kind: 'practice',
    questionIds: catalog.questions.slice(0, 3).map(question => question.id),
    joinMode: 'name', students: [], activities: [],
  };
  const created = await expect(call(api + '/assignments', teacher, {method: 'POST', data: assignment}), 201);
  const joined = await call(api + '/join', null, {method:'POST', data:{
    shareCode: created.url.split('/').at(-1), name:'طالب اختبار الخطة', attemptToken:bytes(32),
  }});
  assert.equal(joined.status, 200, JSON.stringify(joined.body));
  const student = {cookie:joined.headers.get('Set-Cookie').split(';')[0],csrf:joined.body.csrf};
  await expect(call(api + '/student', student), 200);
  const answers = Object.fromEntries(assignment.questionIds.map(id => [id,{choice:0}]));
  const submitted = await expect(call(api + '/student/submit', student, {method:'POST',data:{answers}}), 200);
  assert.equal(submitted.submission.total, 3);
  await expect(call(api + '/assignments/' + created.id + '/archive', teacher, {method: 'PATCH', data: {archived: true}}), 200);
  await expect(call(api + '/assignments/' + created.id + '/archive', teacher, {method: 'PATCH', data: {archived: false}}), 200);
  checks.push('Manual school activation grants real classroom authoring and archive to a teaching member; directors and other accounts do not inherit teacher privileges.');

  const competingRenewals = await Promise.all([
    update(schoolPath, mutation('renew', 1, {days: 30, seats: 2})),
    update(schoolPath, mutation('renew', 1, {days: 60, seats: 2})),
  ]);
  assert.deepEqual(competingRenewals.map(result => result.status).sort(), [200, 409]);
  const renewed = await expect(call(schoolPath, admin), 200);
  assert(renewed.expiresAt > initial.expiresAt && renewed.version === 2);
  await expect(update(schoolPath, mutation('renew', 2, {days: 30, seats: 1})), 409, 'plan_changed_or_seats_in_use');
  await expect(update(schoolPath, mutation('cancel_at_end', 2)), 200);
  const scheduled = await expect(call(schoolPath, admin), 200);
  assert(scheduled.active && scheduled.cancelAt === scheduled.expiresAt);
  await expect(update(schoolPath, mutation('cancel_now', 3)), 200);
  assert.equal((await me(teacher)).teacher.active, false);
  assert.equal((await me(dual)).teacher.active, true);
  await expect(call(api + '/join', null, {method:'POST', data:{
    shareCode:created.url.split('/').at(-1),name:'طالب بعد الإلغاء',attemptToken:bytes(32),
  }}), 403, 'teacher_subscription_inactive');
  await expect(call(api + '/assignments/' + created.id, teacher), 403, 'subscription_required');
  await expect(call(api + '/assignments/' + created.id + '/archive', teacher, {method: 'PATCH', data: {archived: true}}), 403, 'subscription_required');
  const blockedReplay = await expect(call(api + '/assignments', teacher, {method: 'POST', data: assignment}), 400, 'invalid_free_trial');
  assert.equal(Object.hasOwn(blockedReplay, 'url'), false);
  await expect(update(schoolPath, mutation('renew', 4, {days: 30, seats: 2})), 200);
  assert.equal((await me(teacher)).teacher.active, true);
  const now = Date.now();
  await db.prepare("UPDATE classroom_plans SET starts_at=?,expires_at=? WHERE scope_type='school' AND scope_id=?")
    .bind(now - day, now - 1, schoolId).run();
  assert.equal((await me(teacher)).teacher.active, false);
  assert.equal((await db.prepare("SELECT COUNT(*) AS total FROM classroom_plan_events WHERE scope_type='school' AND scope_id=?").bind(schoolId).first()).total, 5);
  checks.push('Concurrent duplicate and competing writes, seat floor, renewal, scheduled cancellation, immediate cancellation, restart and database-clock expiry pass with an auditable event sequence.');

  const familyMe = () => expect(call(api + '/family/me', family), 200);
  await expect(update(familyPath, mutation('activate', 0, {days: 30, seats: 11})), 400, 'invalid_plan_limits');
  await expect(update(familyPath, mutation('activate', 0, {days: 30, seats: 3})), 200);
  const familyStatus = await familyMe();
  assert.equal(familyStatus.planReference, family.id);
  assert.equal(familyStatus.plan.active, true);
  assert.equal(familyStatus.plan.seats, 3);
  assert.equal((await me(family)).teacher.active, false);
  await expect(update(familyPath, mutation('cancel_now', 1)), 200);
  assert.equal((await familyMe()).plan.active, false);
  checks.push('Family activation and cancellation reach the signed-in family endpoint; family entitlements never elevate teacher access.');

  const result = {passed: true, checks, workerSha256, localFixtureOnly: true, realCharges: false};
  await fs.mkdir(path.dirname(output), {recursive: true});
  await fs.writeFile(output, JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
} finally {
  await mf.dispose();
}
