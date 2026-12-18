import assert from 'node:assert/strict';
import {createHash, randomBytes} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';

const root = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const built = args.includes('--built');
const output = path.resolve(args.find(value => !value.startsWith('--')) || path.join(root, '.sites-runtime/family-flow.json'));
const origin = 'https://family-check.test';
const prefix = '/api/classroom/family';
const day = 86400000;
const source = path.join(root, 'cloudflare/published81');
const pinned = './cloudflare/published81/modules/growth-entry.js';
const workerPath = path.join(root,'.sites-runtime/public81-draft-build/canonical-worker.js');
const client = await fs.readFile(path.join(source, 'family-client.js'), 'utf8');
const bundle = built ? null : await build({
 stdin: {contents: `
  import previous from ${JSON.stringify(pinned)};
  import {familyRoute} from './cloudflare/published81/family-api.js';
  export default {async fetch(request,env,ctx) {
   const family = request.headers.get('X-Test-Baseline') ? null : await familyRoute(request, env, ctx, {previous,client:${JSON.stringify(client)}});
   return family || previous.fetch(request,env,ctx);
  }};
 `, resolveDir: root},
 bundle:true, write:false, format:'esm', platform:'browser', external:['cloudflare:workers'],
});
const mf = new Miniflare({
 modules: true,
 ...(built ? {scriptPath:workerPath} : {script:bundle.outputFiles[0].text}),
 compatibilityDate: '2026-05-22',
 cf: false,
 telemetry: {enabled:false},
 d1Databases: {DB:'family-flow-isolated'},
 bindings: {
  CLASSROOM_ENABLED:'1', CLASSROOM_ORIGIN:origin, CLASSROOM_FAMILY_ENABLED:'1', CLASSROOM_PLANS_ENABLED:'1',
  GOOGLE_CLIENT_ID:'isolated-test', GOOGLE_CLIENT_SECRET:'isolated-test', CLASSROOM_ADMIN_EMAIL:'admin@example.test',
 },
 serviceBindings: {ASSETS:async () => new Response('', {status:404})},
});
const id = () => randomBytes(16).toString('hex');
const token = () => randomBytes(32).toString('hex');
const digest = value => createHash('sha256').update(value).digest('hex');
const checks = [];
let db;
async function req(route, {method='GET', session, data, csrf, headers={}, baseline=false, crossSite=false}={}) {
 const response = await mf.dispatchFetch(origin + route, {method, headers:{
  Origin:crossSite ? 'https://other.test' : origin,
  'Sec-Fetch-Site':crossSite ? 'cross-site' : 'same-origin',
  ...(baseline ? {'X-Test-Baseline':'1'} : {}),
  ...(session ? {Cookie:session.cookie,'X-CSRF-Token':csrf ?? session.csrf} : {}),
  ...(data === undefined ? {} : {'Content-Type':'application/json'}),
  ...headers,
 }, ...(data === undefined ? {} : {body:JSON.stringify(data)})});
 const text = await response.text();
 return {
  status:response.status,
  headers:response.headers,
  body: response.headers.get('Content-Type')?.includes('json') ? JSON.parse(text) : text,
 };
}
async function expect(promise, status=200, code) {
 const response = await promise;
 assert.equal(response.status,status,JSON.stringify(response.body));
 if (code) assert.equal(response.body.error,code);
 return response.body;
}
const family = (route, options) => req(prefix + route, options);
const me = session => expect(family('/me', {session}));
const claim = (session, invitation) => family('/claim', {method:'POST',session,data:{token:invitation}});
const unlink = (session, route, link) => family('/' + route + '/' + link, {method:'DELETE',session});
const reports = session => expect(family('/links',{session}));
const secretFrom = invitation => new URL(invitation.url).hash.slice('#invite/'.length);

async function account(paid = false) {
 const person = {id:id(),email:id()+'@example.test',token:token(),csrf:token()};
 person.cookie = '__Host-nafs_teacher=' + person.token;
 const now = Date.now();
 await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)')
  .bind(person.id,'fixture-'+person.id,person.email,'بيانات المعلم السرية','اسم المدرسة السري',now).run();
 await db.prepare('INSERT INTO classroom_sessions VALUES(?,?,?,?)').bind(digest(person.token),person.id,person.csrf,now+day).run();
 if(paid) await db.prepare('INSERT INTO classroom_access VALUES(?,?,?,?)').bind(person.email,now+day,person.id,now).run();
 return person;
}
async function grant(person, seats=2) {
 const now = Date.now();
 await db.prepare("INSERT INTO classroom_plans(scope_type,scope_id,starts_at,expires_at,seats,revision) VALUES('family',?,?,?,?,1)")
  .bind(person.id,now-day,now+day,seats).run();
}
async function assignment(teacher, children) {
 const assignmentId = id();
 const snapshot = {
  activities: [], passages: {},
  questions:[
   {id:'q1',group:'عمليات',skill:'الطرح',correct:1,options:['الخيار السري','المفتاح السري'],explanation:'شرح سري'},
   {id:'q2',group:'عمليات',skill:'الطرح',correct:1,options:['الخيار السري','المفتاح السري']},
   {id:'q3',group:'عمليات',skill:'الجمع',correct:0,options:['الخيار السري','المفتاح السري']},
  ],
 };
 const now = Date.now();
 await db.prepare(`INSERT INTO classroom_assignments(id,teacher_id,share_code,title,class_name,grade,subject,kind,snapshot,due_at,created_at)
  VALUES(?,?,?,?,?,?,?,?,?,?,?)`).bind(assignmentId,teacher.id,randomBytes(18).toString('hex'),'عنوان التكليف السري','الفصل السري','g3','math','test',JSON.stringify(snapshot),now+day,now).run();
 const rows = [];
 for (const name of children) {
  const studentId = id();
  await db.prepare('INSERT INTO classroom_students(id,assignment_id,name,code_hash) VALUES(?,?,?,?)')
   .bind(studentId,assignmentId,name,digest(token())).run();
  rows.push({assignmentId,studentId});
 }
 return rows;
}
function issue(teacher, student, recipient, changes={}) {
 return family('/invitations',{method:'POST',session:teacher,data:{...student,recipientCode:recipient,relationshipConfirmed:true,...changes}});
}
function publicProjection(value, excluded) {
 const text = JSON.stringify(value);
 for (const marker of excluded) assert(!text.includes(marker), 'Unexpected report field ' + marker);
 assert(!/("answers"|"explanation"|"options"|"studentId"|"assignmentId"|"teacherId"|"className"|"recipientCode"|"invitation_hash")/.test(text));
}
try {
 db = await mf.getD1Database('DB');
 const metadata = JSON.parse(await fs.readFile(path.join(source,'schema-metadata.json'),'utf8')).result[0].results;
 for (const type of ['table','index','trigger']) for (const row of metadata.filter(row => row.type===type && row.sql && !/^sqlite_|^_cf_/.test(row.name))) await db.prepare(row.sql).run();
 for (const name of ['plans-schema.sql','family-schema.sql']) {
  const sql = await fs.readFile(path.join(source,name),'utf8');
  for (const statement of sql.split('--> statement-breakpoint').filter(value => value.trim())) await db.prepare(statement).run();
 }
 if (!built) await expect(family('/me',{baseline:true}),404);
 await expect(family('/me'),401,'login_required');
 const page = await req('/family');
 assert.equal(page.status,200);
 assert.equal(page.headers.get('Cache-Control'),'private, no-store');
 assert.match(page.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/);
 assert.equal(page.headers.get('X-Frame-Options'), 'DENY');
 assert.match(page.body,/dir="rtl".*<head>/);
 const asset = await req('/family.js');
 assert.equal(asset.body,client);
 checks.push((built ? '' : 'Pinned baseline family route 404; ') + 'candidate page and external script load; unauthenticated API denied.');

 const owner = await account(true), peer = await account(true), a = await account(), b = await account();
 const settingsA = await me(a), settingsB = await me(b);
 assert.equal(settingsA.planReference,a.id);
 assert.notEqual(settingsA.recipientCode,settingsA.planReference);
 assert.notEqual(settingsA.recipientCode,settingsB.recipientCode);
 assert.equal(settingsA.plan.active,false);
 const [child, second, third, fourth] = await assignment(owner,['مها سرالعائلة','سالم اسمثان','عمر اسمثالث','زينب اسمآخر']);
 await expect(issue(owner, child, settingsA.recipientCode, {relationshipConfirmed:false}),400,'invalid_family_request');
 await expect(issue(peer, child, settingsA.recipientCode),409,'family_invitation_unavailable');
 await expect(family('/invitations',{session:peer,method:'POST',csrf:'bad',data:{}}),403,'csrf_rejected');
 await expect(family('/invitations',{session:owner,method:'POST',crossSite:true,data:{}}),403,'origin_rejected');
 const first = await expect(issue(owner,child,settingsA.recipientCode),201);
 assert.equal((await expect(family('/invitations?assignment='+child.assignmentId,{session:owner}))).invitations[0].id,first.id);
 await expect(family('/invitations?assignment='+child.assignmentId,{session:peer}),404,'family_invitation_unavailable');
 assert.deepEqual(await expect(family('/invitations',{session:peer})),{invitations:[],nextOffset:null});
 assert.equal(new URL(first.url).pathname,'/family');
 const secret = secretFrom(first);
 assert.match(secret,/^[a-f0-9]{64}$/);
 const stored = await db.prepare('SELECT recipient_hash,invitation_hash,confirmed_at FROM classroom_family_links WHERE id=?').bind(first.id).first();
 assert.notEqual(stored.invitation_hash,secret);
 assert.notEqual(stored.recipient_hash,settingsA.recipientCode);
 assert(stored.confirmed_at>0);
 await expect(issue(owner,child,settingsA.recipientCode),409,'family_invitation_unavailable');
 await expect(claim(a,secret),403,'family_plan_required');
 await grant(a);
 await grant(b,1);
 await expect(claim(b,secret),409,'family_claim_unavailable');
 await expect(family('/claim',{session:a,method:'POST',csrf:'bad',data:{token:secret}}),403,'csrf_rejected');
 const double = await Promise.all([claim(a,secret),claim(a,secret)]);
 assert.deepEqual(double.map(result=>result.status).sort(),[201,409]);
 assert.equal(double.find(result=>result.status===201).body.id,first.id);
 checks.push('Invitation binds a teacher-confirmed student to one signed-in target account. Secrets are stored hashed, and two concurrent claims use one token once.');

 let visible = await reports(a);
 assert.equal(visible.reports[0].submittedAt,null);
 assert.equal(visible.reports[0].score,null);
 assert.equal(visible.reports[0].student,'مها');
 await db.prepare('INSERT INTO classroom_submissions VALUES(?,?,?,?,?,?)')
  .bind(child.studentId,JSON.stringify({q1:{choice:1},q2:{choice:0},q3:{choice:0}}),2,3,0,Date.now()).run();
 const detail = (await expect(family('/links/'+first.id,{session:a}))).report;
 assert.equal(detail.score,2);
 assert.equal(detail.total,3);
 assert.deepEqual(detail.skills,[{skill:'الطرح',correct:1,total:2},{skill:'الجمع',correct:1,total:1}]);
 publicProjection(detail,[a.id,owner.id,child.studentId,child.assignmentId,'سرالعائلة','اسمثان','عنوان التكليف السري','الفصل السري','الخيار السري','المفتاح السري']);
 await expect(family('/links/'+first.id,{session:b}),404,'family_link_unavailable');
 await expect(unlink(b,'links',first.id),404,'family_link_unavailable');
 assert.deepEqual(await reports(b),{links:[],reports:[]});
 await expect(family('/preferences',{method:'PATCH',session:a,data:{dueAlerts:true}}));
 assert.equal((await me(a)).dueAlerts,true);
 assert.equal((await me(b)).dueAlerts,false);
 checks.push('Guardian sees live pending and submitted progress and per-skill results for the linked child only; due-alert preferences are account-scoped.');

 const invites = await Promise.all([second,third].map(child=>expect(issue(owner,child,settingsA.recipientCode),201)));
 const competing = await Promise.all(invites.map(invitation=>claim(a,secretFrom(invitation))));
 assert.deepEqual(competing.map(response=>response.status).sort(),[201,409]);
 visible = await reports(a);
 assert.equal(visible.links.length,2);
 assert.equal(visible.reports.length,2);
 await db.prepare("UPDATE classroom_plans SET seats=1,revision=2 WHERE scope_type='family' AND scope_id=?").bind(a.id).run();
 visible = await reports(a);
 assert.equal(visible.links.length,2);
 assert.equal(visible.reports.length,1);
 const kept = visible.reports[0].id, suspended = visible.links.find(link=>link.id!==kept).id;
 await expect(family('/links/'+suspended,{session:a}),404,'family_link_unavailable');
 await db.prepare("UPDATE classroom_plans SET cancel_at=?,revision=3 WHERE scope_type='family' AND scope_id=?").bind(Date.now()-1,a.id).run();
 assert.equal((await me(a)).plan.active,false);
 assert.equal((await reports(a)).reports.length,0);
 await expect(family('/links/'+kept,{session:a}),404,'family_link_unavailable');
 await expect(unlink(a,'links',suspended));
 await db.prepare("UPDATE classroom_plans SET cancel_at=NULL,revision=4 WHERE scope_type='family' AND scope_id=?").bind(a.id).run();
 assert.equal((await reports(a)).reports.length,1);
 await db.prepare("UPDATE classroom_plans SET expires_at=?,revision=5 WHERE scope_type='family' AND scope_id=?").bind(Date.now()-1,a.id).run();
 await expect(family('/links/'+kept,{session:a}),404,'family_link_unavailable');
 checks.push('Real D1 atomic seat cap denies one of two competing grants, downgrade restricts prior links, and cancellation/expiry removes data without blocking guardian revocation.');

 const expired = await expect(issue(owner,fourth,settingsB.recipientCode),201);
 await db.prepare('UPDATE classroom_family_links SET invite_expires_at=? WHERE id=?').bind(Date.now()-1,expired.id).run();
 await expect(claim(b,secretFrom(expired)),409,'family_claim_unavailable');
 const bInvite = await expect(issue(owner,fourth,settingsB.recipientCode),201);
 await expect(claim(b,secretFrom(bInvite)),201);
 assert.equal((await reports(b)).reports[0].student,'زينب');
 await db.prepare('UPDATE classroom_assignments SET archived=1 WHERE id=?').bind(fourth.assignmentId).run();
 await expect(family('/links/'+bInvite.id,{session:b}),404,'family_link_unavailable');
 await db.prepare('UPDATE classroom_assignments SET archived=0 WHERE id=?').bind(fourth.assignmentId).run();
 await expect(family('/links/'+bInvite.id,{session:b}));
 await expect(unlink(peer,'invitations',bInvite.id),404,'family_link_unavailable');
 await db.prepare('UPDATE classroom_access SET expires_at=0 WHERE email=?').bind(owner.email).run();
 await expect(issue(owner,child,settingsB.recipientCode),409,'family_invitation_unavailable');
 const expiredIssuer = (await expect(family('/invitations',{session:owner}))).invitations.find(item=>item.id===bInvite.id);
 assert(expiredIssuer);
 assert.deepEqual(Object.keys(expiredIssuer).sort(),['expiresAt','id','state']);
 await expect(unlink(owner,'invitations',bInvite.id));
 await expect(family('/links/'+bInvite.id,{session:b}),404,'family_link_unavailable');
 const oldSession = b.cookie;
 await db.prepare('DELETE FROM classroom_sessions WHERE token_hash=?').bind(digest(b.token)).run();
 assert.equal(b.cookie,oldSession);
 await expect(family('/links',{session:b}),401,'login_required');
 checks.push('Expired invitations can be reissued; archive, owner revocation and expired sessions deny access. After entitlement expires the issuer can revoke but cannot see student data.');

 await fs.mkdir(path.dirname(output),{recursive:true});
 const evidence={
  passed:true, evidenceType:'isolated-server', mode:built ? 'built-worker-isolated' : 'source-routes-isolated',
  ...(built ? {workerSha256:digest(await fs.readFile(workerPath))} : {}),
  checks,
  limits:['Uses the recovered canonical classroom identity handler and test-only sessions in local D1.',
   'Actual browser, Google identity, phone and payment are outside this harness.',
   'Links are per authorized student record in a single assignment.'],
 };
 await fs.writeFile(output,JSON.stringify(evidence,null,2)+'\n');
 console.log(JSON.stringify({passed:true,checks:checks.length,output}));
} finally {
 await mf.dispose();
}
