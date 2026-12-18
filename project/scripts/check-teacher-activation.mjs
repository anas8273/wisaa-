import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {parse} from 'acorn';
import {Miniflare} from 'miniflare';
import {review81Statements,teacherActivationStatements} from './generate-review81-schema.mjs';
import {prefixReviewSql} from '../cloudflare/published81/review81-database.js';

const root=path.resolve(import.meta.dirname,'..');
const worker=path.join(root,'.sites-runtime/public81-draft-build/canonical-worker.js');
const assets=path.join(root,'dist/client/__review81_static__');
const output=path.resolve(process.argv[2]||'.sites-runtime/teacher-activation.json');
const origin='https://activation.example.test';
const adminEmail='admin@example.test';
const base='/api/classroom/activation';
const day=86400000;
const sha=value=>createHash('sha256').update(value).digest('hex');
const random=length=>randomBytes(length).toString('hex');
const table='classroom_teacher_activation_codes';
const checks=[];

function runtime(enabled){
 return new Miniflare({modules:true,scriptPath:worker,compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},
  d1Databases:{DB:'teacher-activation-fixture',PRIVATE:'teacher-activation-private-migration'},
  bindings:{CLASSROOM_ENABLED:'1',CLASSROOM_ORIGIN:origin,GOOGLE_CLIENT_ID:'fixture-only',GOOGLE_CLIENT_SECRET:'fixture-only',CLASSROOM_ADMIN_EMAIL:adminEmail,
   ...(enabled?{CLASSROOM_ACTIVATION_ENABLED:'1'}:{})},
  serviceBindings:{ASSETS:async request=>{
   const name=new URL(request.url).pathname;
   const files=[name.endsWith('/')?name+'index.html':name];
   if(!path.extname(name))files.push(name+'.html');
   for(const file of files){
    const absolute=path.resolve(assets,'.'+file);
    if(!absolute.startsWith(assets+path.sep))return new Response(null,{status:404});
    try{return new Response(await fs.readFile(absolute),{headers:{'Content-Type':path.extname(file)==='.js'?'application/javascript':'text/html'}});}catch(error){if(error.code!=='ENOENT')throw error;}
   }
   return new Response(null,{status:404});
  }},outboundService:async()=>new Response(null,{status:502}),
 });
}

async function call(mf,route,who,{data,method=data?'POST':'GET',csrf=who?.csrf,from=origin,fetchSite='same-origin'}={}){
 const result=await mf.dispatchFetch(origin+route,{method,redirect:'manual',headers:{Origin:from,'Sec-Fetch-Site':fetchSite,
  ...(who?{Cookie:who.cookie}:{}),...(csrf?{'X-CSRF-Token':csrf}:{}),...(data?{'Content-Type':'application/json'}:{})},
  ...(data?{body:JSON.stringify(data)}:{})});
 const body=result.headers.get('content-type')?.includes('application/json')?await result.json():await result.text();
 return {status:result.status,headers:result.headers,body};
}
async function expect(request,status,code){
 const result=await request;
 assert.equal(result.status,status,code||'status');
 if(code)assert.equal(result.body.error,code);
 return result;
}
async function account(db,email){
 const id=random(16),token=random(32),csrf=random(16);
 await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)')
  .bind(id,'fixture-'+id,email,'حساب التحقق','مدرسة اختبار',Date.now()).run();
 await db.prepare('INSERT INTO classroom_sessions(token_hash,teacher_id,csrf,expires_at) VALUES(?,?,?,?)').bind(sha(token),id,csrf,Date.now()+day).run();
 return {id,email,csrf,cookie:'__Host-nafs_teacher='+token};
}

const disabled=runtime(false);
try{
 await expect(call(disabled,'/activation'),404);
 await expect(call(disabled,'/admin/activation'),404);
 await expect(call(disabled,base),404);
 const page=await expect(call(disabled,'/classroom'),200);
 assert.doesNotMatch(page.body,/href="\/(?:admin\/)?activation"/);
 checks.push('Feature disabled keeps activation routes and classroom links absent.');
}finally{await disabled.dispose();}

const mf=runtime(true);
try{
 const db=await mf.getD1Database('DB');
 const schema=JSON.parse(await fs.readFile(path.join(root,'cloudflare/published81/schema-metadata.json'),'utf8')).result[0].results;
 for(const type of ['table','index','trigger'])for(const entry of schema.filter(row=>row.type===type&&row.sql&&!row.name.startsWith('sqlite_')))await db.prepare(entry.sql).run();
 const contentMigration=await fs.readFile(path.join(root,'cloudflare/published81/public82-content.sql'),'utf8');
 await db.batch(contentMigration.split('--> statement-breakpoint').map(statement=>statement.trim()).filter(Boolean).map(statement=>db.prepare(statement)));
 const migration=await teacherActivationStatements();
 for(let run=0;run<2;run++)await db.batch(migration.map(statement=>db.prepare(statement)));
 const isolated=await mf.getD1Database('PRIVATE');
 for(const sql of (await review81Statements()).statements)await isolated.prepare(sql).run();
 await isolated.batch(migration.map(statement=>isolated.prepare(prefixReviewSql(statement))));
 assert(await isolated.prepare("SELECT name FROM sqlite_schema WHERE name='review81_classroom_teacher_activation_codes'").first());
 assert.equal(await isolated.prepare("SELECT name FROM sqlite_schema WHERE name='classroom_teacher_activation_codes'").first(),null);
 const page=await expect(call(mf,'/activation'),200);
 const contact=page.body.match(/<section[^>]*id="activation-request"[\s\S]*?<\/section>/)?.[0];
 assert(contact,'Activation contact section must be present');
 assert.match(contact,/mailto:upgrade\.sa\.academic@gmail\.com/);
 assert(!contact.includes('wa.me/'),'Activation must use the approved official email contact');
 assert.match(page.body,/id="activation-redeem"/);
 assert.doesNotMatch(page.body,/id="activation-(?:issue|revoke|issued-code)"/);
 assert.match(page.body,/src="\/activation\.js\?v=4"/);
 assert.match(page.headers.get('cache-control'),/no-store/);
 assert.equal(page.headers.get('referrer-policy'),'same-origin');
 await expect(call(mf,'/activation.css'),200);
 const script=await expect(call(mf,'/activation.js?v=4'),200);
 parse(script.body,{ecmaVersion:'latest'});
 assert.doesNotMatch((await expect(call(mf,'/classroom'),200)).body,/href="\/(?:admin\/)?activation"/);
 const classroomJs=await expect(call(mf,'/classroom.js'),200);
 parse(classroomJs.body,{ecmaVersion:'latest'});
 assert.match(classroomJs.body,/الاشتراك والتفعيل بالرمز/);
 await expect(call(mf,base),401,'login_required');

 const [admin,teacher,other]=await Promise.all([account(db,adminEmail),account(db,'teacher@example.test'),account(db,'other@example.test')]);
 const [guestRestricted,teacherRestricted,adminPage,teacherPage]=await Promise.all([
  expect(call(mf,'/admin/activation'),401),
  expect(call(mf,'/admin/activation',teacher),403),
  expect(call(mf,'/admin/activation',admin),200),
  expect(call(mf,'/activation',admin),200),
 ]);
 for(const response of [guestRestricted,teacherRestricted,adminPage,teacherPage]) {
  assert.match(response.headers.get('cache-control'),/no-store/);
 }
 for(const response of [guestRestricted,teacherRestricted,teacherPage]){
  assert.doesNotMatch(response.body,/id="activation-(?:issue|revoke|issued-code)"/);
 }
 assert.match(adminPage.body,/id="activation-issue"/);
 assert.match(adminPage.body,/id="activation-revoke"/);
 assert.match(adminPage.body,/src="\/activation\.js\?v=4"/);
 assert.equal(adminPage.headers.get('referrer-policy'),'same-origin');
 assert.doesNotMatch(adminPage.body,/id="activation-redeem"|https:\/\/wa\.me\//);
 const [guestDashboard,teacherDashboard,adminDashboard]=await Promise.all([
  expect(call(mf,'/admin'),401),
  expect(call(mf,'/admin',teacher),403),
  expect(call(mf,'/admin',admin),200),
 ]);
 for(const response of [guestDashboard,teacherDashboard,adminDashboard]){
  assert.match(response.headers.get('cache-control'),/no-store/);
 }
 assert.match(adminDashboard.body,/لوحة الإدارة/);
 assert.equal(adminDashboard.headers.get('referrer-policy'),'same-origin');
 const headAdmin=await expect(call(mf,'/admin',admin,{method:'HEAD'}),200);
 assert.equal(headAdmin.body,'');
 assert.equal(headAdmin.headers.get('referrer-policy'),'same-origin');
 assert.match(headAdmin.headers.get('cache-control'),/no-store/);
 assert.doesNotMatch(guestDashboard.body+teacherDashboard.body,/href="\/admin\/activation"/);
 checks.push('Separate activation pages send only their own controls. The admin page enforces a verified admin session and never includes the teacher redemption form or WhatsApp.');

 const issue=(email=teacher.email,days=30,actor=admin,options={})=>call(mf,base+'/issue',actor,{data:{email,days},...options});
 const redeem=(code,actor=teacher,options={})=>call(mf,base+'/redeem',actor,{data:{code},...options});
 const revoke=(data,actor=admin)=>call(mf,base+'/revoke',actor,{data});
 const codePattern=/^NAFS(?:-[A-F0-9]{4}){8}$/;
 const issueCode=async(email,days)=>{
  const receipt=await issue(email,days);
  assert([200,201].includes(receipt.status));
  assert.match(receipt.body.code,codePattern);
  assert(Number.isFinite(receipt.body.expiresAt)&&receipt.body.expiresAt>Date.now());
  return receipt.body.code;
 };
 const timeline=()=>db.prepare('SELECT previous_expires_at,expires_at,note FROM classroom_access_events WHERE email=? ORDER BY created_at,id').bind(teacher.email).all().then(value=>value.results);
 const direct=()=>db.prepare('SELECT expires_at FROM classroom_access WHERE email=?').bind('teacher:'+teacher.id).first();
 const adminAccess=email=>expect(call(mf,'/api/classroom/access?email='+encodeURIComponent(email),admin),200).then(result=>result.body.access[0]);
 const revokeAccess=(email,expectedUpdatedAt)=>expect(call(mf,'/api/classroom/access',admin,{method:'PUT',data:{
  email,expiresAt:0,expectedUpdatedAt,note:'انتهاء الاشتراك في اختبار التحقق',
 }}),200);
 const initial=(await expect(call(mf,base,teacher),200)).body;
 assert.equal(initial.active,false);
 assert.equal(initial.personalActive,false);
 assert.equal(initial.personalAccessUntil,null);
 assert.equal(initial.admin,false);
 assert.equal(initial.email,teacher.email);
 assert.equal(initial.teacherId,teacher.id);
 assert.equal((await expect(call(mf,base,admin),200)).body.admin,true);
 await expect(call(mf,base+'/redeem',admin,{data:{}}),403,'teacher_required');
 await expect(redeem('NAFS-TEST',admin,{csrf:'forged'}),403,'csrf_rejected');
 await expect(issue(teacher.email,30,other),403,'admin_required');
 await expect(issue(teacher.email,30,admin,{csrf:'forged'}),403,'csrf_rejected');
 await expect(issue(teacher.email,30,admin,{fetchSite:'cross-site'}),403,'origin_rejected');
 assert((await issue('missing@example.test')).status>=400);
 assert((await issue(adminEmail)).status>=400);
 assert((await issue(teacher.email,367)).status>=400);
 const issueRace=await Promise.all([issue(),issue()]);
 const created=issueRace.find(result=>result.status===201);
 const duplicate=issueRace.find(result=>result.status===409);
 assert(created&&duplicate);
 assert.equal(duplicate.body.error,'activation_pending_code');
 const first=created.body.code;
 assert.match(first,codePattern);
 const stored=(await db.prepare('SELECT * FROM '+table).all()).results;
 assert.equal(stored.length,1);
 assert(!JSON.stringify(stored).toUpperCase().includes(first));
 assert(!JSON.stringify(stored).toUpperCase().includes(first.replaceAll('-','').slice(4)));
 await expect(redeem(first,admin),403,'teacher_required');
 assert((await redeem(first,other)).status>=400);
 assert.equal(await direct(),null);
 assert.equal((await timeline()).length,0);
 checks.push('Only a current administrator can issue for a registered teacher. Codes are stored hashed, administrators cannot redeem them, and another teacher cannot consume one.');

 await db.prepare('INSERT INTO classroom_subscription_requests(teacher_id,requested_at) VALUES(?,?)').bind(teacher.id,Date.now()).run();
 const [firstResult,secondResult]=await Promise.all([redeem(first),redeem(first.toLowerCase())]);
 for(const result of [firstResult,secondResult])assert.equal(result.status,200);
 assert.deepEqual([firstResult.body.reused,secondResult.body.reused].sort(),[false,true]);
 const until=firstResult.body.accessUntil;
 assert.equal(until,secondResult.body.accessUntil);
 assert(Math.abs(until-Date.now()-30*day)<15000);
 assert.equal((await direct()).expires_at,until);
 assert.equal(await db.prepare('SELECT 1 FROM classroom_access WHERE email=?').bind(teacher.email).first(),null);
 assert.equal((await timeline()).length,1);
 assert.equal(await db.prepare('SELECT 1 FROM classroom_subscription_requests WHERE teacher_id=?').bind(teacher.id).first(),null);
 const signedIn=(await expect(call(mf,'/api/classroom/me',teacher),200)).body;
 assert.equal(signedIn.teacher.active,true);
 assert.equal(signedIn.teacher.accessUntil,until);
 const activated=(await expect(call(mf,base,teacher),200)).body;
 assert.equal(activated.accessUntil,until);
 assert.equal(activated.personalAccessUntil,until);
 assert.equal(activated.personalActive,true);
 await expect(call(mf,'/api/classroom/catalog?grade=g3&subject=math',teacher),200);
 checks.push('Two concurrent submissions consume one code once. The existing classroom entitlement, audit and pending subscription state update together.');

 const renewal=await issueCode(teacher.email,17);
 const renewed=(await expect(redeem(renewal),200)).body;
 assert.equal(renewed.accessUntil,until+17*day);
 assert.equal((await timeline()).length,2);
 assert.equal((await expect(redeem(first),200)).body.accessUntil,until);
 const cancelled=await issueCode(teacher.email,31);
 await expect(revoke({email:teacher.email},other),403,'admin_required');
 assert([200,204].includes((await revoke({email:teacher.email})).status));
 assert((await redeem(cancelled)).status>=400);
 assert((await revoke({code:first})).status>=400);
 const expired=await issueCode(teacher.email,31);
 const liveCodes=await db.prepare('SELECT * FROM '+table).all();
 assert.equal(liveCodes.results.length,4);
 const fixtureTime=Date.now();
 const expiryChange=await db.prepare('UPDATE '+table+' SET issued_at=?,expires_at=? WHERE redeemed_at IS NULL AND revoked_at IS NULL').bind(fixtureTime-8*day,fixtureTime-day).run();
 assert.equal(expiryChange.meta.changes,1);
 assert((await redeem(expired)).status>=400);
 const adminRow=await adminAccess(teacher.email);
 assert.equal(adminRow.expires_at,until+17*day);
 await revokeAccess(teacher.email,adminRow.updated_at);
 const replay=await expect(redeem(first),200);
 assert.equal(replay.body.reused,true);
 assert.equal((await direct()).expires_at,0);
 assert.deepEqual((await timeline()).map(event=>event.expires_at),[until,until+17*day,0]);
 assert.equal((await expect(call(mf,'/api/classroom/me',teacher),200)).body.teacher.active,false);
 const stopped=(await expect(call(mf,base,teacher),200)).body;
 assert.equal(stopped.personalAccessUntil,0);
 assert.equal(stopped.personalActive,false);
 checks.push('One pending code is issued even under concurrent admin attempts. Email revocation replaces a lost code without access. Renewal extends the active term and replay does not undo a manual revocation.');

 const legacy=await account(db,'manual-to-code@example.test');
 const legacyExpiry=Date.now()+10*day;
 await expect(call(mf,'/api/classroom/access',admin,{method:'PUT',data:{
  email:legacy.email,expiresAt:legacyExpiry,expectedUpdatedAt:0,note:'استحقاق يدوي قائم',
 }}),200);
 const converted=(await expect(redeem(await issueCode(legacy.email,30),legacy),200)).body;
 assert.equal(converted.accessUntil,legacyExpiry+30*day);
 assert.equal((await expect(call(mf,'/api/classroom/me',legacy),200)).body.teacher.accessUntil,converted.accessUntil);
 assert.equal(await db.prepare('SELECT 1 FROM classroom_access WHERE email=?').bind(legacy.email).first(),null);
 const convertedRow=await db.prepare('SELECT expires_at FROM classroom_access WHERE email=?').bind('teacher:'+legacy.id).first();
 assert.equal(convertedRow.expires_at,converted.accessUntil);
 checks.push('Redeeming against an existing manual access grant preserves its remaining term and transfers the expiry once to the stable account key.');

 // A verified Google address can move to a different subject. OAuth updates
 // the original teacher's email but keeps the stable teacher ID.
 const oldAddress='original-teacher@example.test';
 const newAddress='renamed-teacher@example.test';
 const original=await account(db,oldAddress);
 const accountBoundCode=await issueCode(oldAddress,30);
 const grant=(await expect(redeem(accountBoundCode,original),200)).body;
 assert.equal((await expect(call(mf,'/api/classroom/me',original),200)).body.teacher.active,true);
 const catalog=(await expect(call(mf,'/api/classroom/catalog?grade=g3&subject=math',original),200)).body;
 const paidAssignment=(await expect(call(mf,'/api/classroom/assignments',original,{data:{
  requestId:random(16),title:'اختبار التحقق من الاشتراك',className:'مجموعة التحقق',
  grade:'g3',subject:'math',kind:'test',questionIds:[catalog.questions[0].id],
  activities:[],students:[],joinMode:'name',dueAt:null,
 }}),201)).body;
 await db.prepare('UPDATE classroom_teachers SET email=? WHERE id=?').bind(newAddress,original.id).run();
 const replacement=await account(db,oldAddress);
 const [retained,inherited]=await Promise.all([
  expect(call(mf,'/api/classroom/me',original),200),
  expect(call(mf,'/api/classroom/me',replacement),200),
 ]);
 assert.deepEqual([
  {active:retained.body.teacher.active,accessUntil:retained.body.teacher.accessUntil},
  {active:inherited.body.teacher.active},
 ],[{active:true,accessUntil:grant.accessUntil},{active:false}],
 'Code entitlement must follow the stable teacher account across an email rename and must never transfer to the old address.');
 await expect(redeem(accountBoundCode,replacement),404,'activation_code_unavailable');
 await expect(call(mf,'/api/classroom/assignments/'+paidAssignment.id,original,{method:'PATCH',data:{closed:false}}),200);
 await expect(call(mf,'/api/classroom/join',null,{data:{
  shareCode:paidAssignment.url.split('/').at(-1),name:'طالب التحقق',attemptToken:random(32),
 }}),200);
 const replacementCode=await issueCode(oldAddress,6);
 const replacementGrant=(await expect(redeem(replacementCode,replacement),200)).body;
 assert(Math.abs(replacementGrant.accessUntil-Date.now()-6*day)<15000);
 assert.equal((await expect(call(mf,'/api/classroom/me',original),200)).body.teacher.accessUntil,grant.accessUntil);
 assert.equal((await expect(call(mf,'/api/classroom/me',replacement),200)).body.teacher.accessUntil,replacementGrant.accessUntil);
 const originalAdminRow=await adminAccess(newAddress);
 assert.equal(originalAdminRow.expires_at,grant.accessUntil);
 assert.equal((await adminAccess(oldAddress)).expires_at,replacementGrant.accessUntil);
 const adminDirectory=(await expect(call(mf,'/api/classroom/access',admin),200)).body;
 assert(adminDirectory.access.every(row=>!row.email.startsWith('teacher:')));
 const duplicateAddressOwner=await account(db,newAddress);
 assert.equal((await expect(call(mf,'/api/classroom/me',duplicateAddressOwner),200)).body.teacher.active,false);
 await expect(call(mf,'/api/classroom/access',admin,{method:'PUT',data:{
  email:newAddress,expiresAt:0,expectedUpdatedAt:originalAdminRow.updated_at,note:'رفض تعديل عنوان ملتبس',
 }}),409,'ambiguous_access_email');
 await db.prepare('UPDATE classroom_teachers SET email=? WHERE id=?')
  .bind('duplicate-address-resolved@example.test',duplicateAddressOwner.id).run();
 await revokeAccess(newAddress,originalAdminRow.updated_at);
 assert.equal((await expect(call(mf,'/api/classroom/me',original),200)).body.teacher.active,false);
 assert.equal((await expect(call(mf,'/api/classroom/me',replacement),200)).body.teacher.active,true);

 const waiting=await account(db,'awaiting-rename@example.test');
 const pendingCode=await issueCode('awaiting-rename@example.test',14);
 await db.prepare('UPDATE classroom_teachers SET email=? WHERE id=?').bind('renamed-before-redeem@example.test',waiting.id).run();
 const newHolder=await account(db,'awaiting-rename@example.test');
 await expect(redeem(pendingCode,newHolder),404,'activation_code_unavailable');
 const existingManual=Date.now()+60*day;
 await expect(call(mf,'/api/classroom/access',admin,{method:'PUT',data:{
  email:'awaiting-rename@example.test',expiresAt:existingManual,expectedUpdatedAt:0,note:'استحقاق يدوي مستقل',
 }}),200);
 const redeemedAfterRename=(await expect(redeem(pendingCode,waiting),200)).body;
 assert(Math.abs(redeemedAfterRename.accessUntil-Date.now()-14*day)<15000);
 assert.equal((await expect(call(mf,'/api/classroom/me',waiting),200)).body.teacher.accessUntil,redeemedAfterRename.accessUntil);
 assert.equal((await expect(call(mf,'/api/classroom/me',newHolder),200)).body.teacher.accessUntil,existingManual);
 checks.push('The same account keeps redeemed access and can redeem after an email rename. A different Google subject at the old address cannot inherit or redeem the original grant, but can buy a separate term. Admin revocation by current address affects only the selected account.');

 const grantAt=Date.now()-day;
 const grantExpiry=grantAt+30*day;
 async function historicalGrant(variation) {
  const historical=await account(db,variation+'@migration.example.test');
  const eventId=random(16);
  const grantActor=variation==='actor-mismatch'?other.id:admin.id;
  const manual=variation==='manual-overrides';
  const eventBackPointer=['same-metadata-manual','code-event-id-mismatch'].includes(variation)?random(16):eventId;
  const statements=[
   db.prepare('INSERT INTO classroom_access_events (id,email,actor_id,previous_expires_at,expires_at,note,created_at) VALUES (?,?,?,?,?,?,?)')
    .bind(eventId,historical.email,admin.id,0,grantExpiry,variation==='same-metadata-manual'?'manual adjustment':'teacher_activation_code',grantAt),
   db.prepare('INSERT INTO classroom_teacher_activation_codes (code_hash,teacher_id,teacher_email,issued_by,access_days,issued_at,expires_at,redeemed_at,redeem_event_id,previous_access_until,redeemed_access_until) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .bind(random(32),historical.id,variation==='code-address-mismatch'?'other-address@migration.example.test':historical.email,admin.id,30,grantAt-day,grantAt+7*day,grantAt,eventBackPointer,0,variation==='code-expiry-mismatch'?grantExpiry+day:grantExpiry),
   db.prepare('INSERT INTO classroom_access (email,expires_at,granted_by,updated_at) VALUES (?,?,?,?)')
    .bind(historical.email,manual?0:grantExpiry,grantActor,manual?grantAt+1:grantAt),
  ];
  if(variation==='stable-newer-revoke') statements.push(db.prepare('INSERT INTO classroom_access (email,expires_at,granted_by,updated_at) VALUES (?,?,?,?)')
   .bind('teacher:'+historical.id,0,admin.id,grantAt+2));
  await db.batch(statements);
  return historical;
 }
 const expectedMigrations=[
  ['exact',null,grantExpiry],
  ['manual-overrides',0,null],
  ['same-metadata-manual',grantExpiry,null],
  ['stable-newer-revoke',null,0],
  ['actor-mismatch',grantExpiry,null],
  ['code-event-id-mismatch',grantExpiry,null],
  ['code-address-mismatch',grantExpiry,null],
  ['code-expiry-mismatch',grantExpiry,null],
 ];
 const migrationCases=[];
 for(const [variation,emailGrant,stableGrant] of expectedMigrations) {
  migrationCases.push({teacher:await historicalGrant(variation),variation,emailGrant,stableGrant});
 }
 const migrationSql=await fs.readFile(path.join(root,'cloudflare/published81/teacher-activation-account-migration.sql'),'utf8');
 const migrationStatements=migrationSql.split('--> statement-breakpoint').map(statement=>statement.trim()).filter(Boolean);
 const storedExpiry=key=>db.prepare('SELECT expires_at FROM classroom_access WHERE email=?').bind(key).first()
  .then(row=>row?.expires_at??null);
 for(let pass=0;pass<2;pass++) {
  await db.batch(migrationStatements.map(statement=>db.prepare(statement)));
  for(const testCase of migrationCases) {
   assert.equal(await storedExpiry(testCase.teacher.email),testCase.emailGrant,testCase.variation+' legacy grant');
   assert.equal(await storedExpiry('teacher:'+testCase.teacher.id),testCase.stableGrant,testCase.variation+' stable grant');
  }
 }
 checks.push('The migration is repeatable. It converts only matching code-event records and preserves newer manual overrides and stable revocations.');

 const report={passed:true,checks,workerSha256:sha(await fs.readFile(worker)),scope:'Actual built Worker, temporary D1, synthetic teacher accounts, no WhatsApp messages or real payments.'};
 await fs.mkdir(path.dirname(output),{recursive:true});
 await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify(report));
}finally{await mf.dispose();}
