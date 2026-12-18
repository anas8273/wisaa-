import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';

const root=path.resolve(import.meta.dirname,'..');
const built=process.argv.includes('--built');
const output=path.resolve(process.argv.slice(2).find(arg=>arg!=='--built')||'.sites-runtime/school-readiness.json');
const workerPath=path.join(root,'.sites-runtime/public81-draft-build/canonical-worker.js');
const source=built?workerPath:path.join(root,'cloudflare/published81/modules/growth-entry.js');
const plugin={
 name:'read-school-assets',
 setup(builder){
  builder.onResolve({filter:/\?raw$/},args=>({path:path.resolve(args.resolveDir,args.path.slice(0,-4)),namespace:'school-text'}));
  builder.onLoad({filter:/.*/,namespace:'school-text'},async args=>({contents:await fs.readFile(args.path,'utf8'),loader:'text'}));
 },
};
const candidate=await build({
 stdin:{resolveDir:root,contents:`
  import worker from ${JSON.stringify(source)};
  ${built?'':"import {routeSchoolReadiness} from './cloudflare/published81/school-readiness-api.js'; import {routePlans} from './cloudflare/published81/plans-api.js';"}
  export default {async fetch(request,env,ctx){
   const scoped={...env,
    ...(request.headers.get('X-School-Local-Disabled')==='1'?{CLASSROOM_SCHOOL_ENABLED:'0'}:{}),
    ...(request.headers.get('X-School-Legacy-Reads')==='1'?{CLASSROOM_LEGACY_SCHOOL_READS_ENABLED:'1'}:{})};
   ${built?'':"const response=await routeSchoolReadiness(request,scoped,ctx,{previous:worker})||await routePlans(request,scoped,ctx,{previous:worker,page:'local'});if(response)return response;"}
   return worker.fetch(request,scoped,ctx);
  }};
 `},
 bundle:true,write:false,format:'esm',platform:'browser',external:['cloudflare:workers'],plugins:[plugin],
});
const origin='https://school-readiness.test';
const prefix='/api/classroom/school';
const planPrefix='/api/classroom/plans/school/';
const classroom='/api/classroom';
const mf=new Miniflare({
 modules:true,script:candidate.outputFiles[0].text,compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},
 d1Databases:{DB:'school-readiness-fixtures'},outboundService:async()=>new Response('',{status:503}),
 bindings:{CLASSROOM_ORIGIN:origin,CLASSROOM_ENABLED:'1',CLASSROOM_SCHOOL_ENABLED:'1',CLASSROOM_PLANS_ENABLED:'1',
  CLASSROOM_ADMIN_EMAIL:'owner@example.test',GOOGLE_CLIENT_ID:'fixture-only',GOOGLE_CLIENT_SECRET:'fixture-only'},
 serviceBindings:{ASSETS:async()=>new Response('',{status:404})},
});
const sha=value=>createHash('sha256').update(value).digest('hex');
const id=()=>randomBytes(16).toString('hex');
const token=()=>randomBytes(32).toString('hex');
const day=86400000;
const now=Date.now();
const checks=[];
const db=await mf.getD1Database('DB');

async function request(url,session,{method='GET',data,headers={}}={}){
 const response=await mf.dispatchFetch(origin+url,{
  method,redirect:'manual',
  headers:{Origin:origin,'Sec-Fetch-Site':'same-origin',
   ...(session?{Cookie:session.cookie,'X-CSRF-Token':session.csrf}:{}),
   ...(data===undefined?{}:{'Content-Type':'application/json'}),...headers},
  ...(data===undefined?{}:{body:JSON.stringify(data)}),
 });
 const raw=await response.text();
 let body;
 try{body=JSON.parse(raw);}catch{body=raw;}
 return {status:response.status,body,headers:response.headers};
}
async function expect(work,status=200,error){
 const result=await work;
 assert.equal(result.status,status,JSON.stringify(result.body));
 if(error)assert.equal(result.body.error,error);
 return result;
}
const send=(url,session,data,method='POST')=>request(url,session,{method,data});
const school=(schoolId,suffix)=>prefix+'/schools/'+schoolId+'/'+suffix;
async function migrate(filename){
 const raw=await fs.readFile(path.join(root,'cloudflare/published81',filename),'utf8');
 for(const sql of raw.split('--> statement-breakpoint').map(sql=>sql.trim()).filter(Boolean))await db.prepare(sql).run();
}
async function teacher(label,email=label+'@example.test'){
 const teacherId=id(),session=token(),csrf=token();
 await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)')
  .bind(teacherId,'fixture-'+teacherId,email,'مدرس '+label,'مدرسة متطابقة في الملفات',now).run();
 await db.prepare('INSERT INTO classroom_sessions VALUES(?,?,?,?)').bind(sha(session),teacherId,csrf,now+day).run();
 await db.prepare('INSERT INTO classroom_access VALUES(?,?,?,?)').bind(email,now+day,teacherId,now).run();
 return {id:teacherId,email,cookie:'__Host-nafs_teacher='+session,csrf};
}
async function createAssignment(teacher,ids,label){
 const data={requestId:id(),title:'عنوان خاص '+label,className:'صف خاص '+label,grade:'g3',subject:'math',
  kind:'test',questionIds:ids,activities:[],students:[],joinMode:'name',dueAt:null};
 const result=await expect(send(classroom+'/assignments',teacher,data),201);
 const row=await db.prepare('SELECT snapshot FROM classroom_assignments WHERE id=?').bind(result.body.id).first();
 return {...result.body,...data,questions:JSON.parse(row.snapshot).questions};
}
async function studentSubmission(assignment,answers,name,submittedAt=Date.now()){
 const studentId=id();
 await db.prepare('INSERT INTO classroom_students VALUES(?,?,?,?)').bind(studentId,assignment.id,name,token()).run();
 const correct=assignment.questions.filter(q=>answers[q.id]?.choice===q.correct).length;
 const assisted=Object.values(answers).filter(value=>value.assisted).length;
 await db.prepare('INSERT INTO classroom_submissions VALUES(?,?,?,?,?,?)')
  .bind(studentId,JSON.stringify(answers),correct,assignment.questions.length,assisted,submittedAt).run();
 return studentId;
}
async function realSubmission(assignment,answers,name){
 const response=await expect(send(classroom+'/join',null,{shareCode:assignment.url.split('/').at(-1),name,attemptToken:token()}));
 const session={cookie:response.headers.get('Set-Cookie').split(';')[0],csrf:response.body.csrf};
 await expect(send(classroom+'/student/submit',session,{answers}));
 return response.body.student.id;
}

try {
 const metadata=JSON.parse(await fs.readFile(path.join(root,'cloudflare/published81/schema-metadata.json'),'utf8')).result[0].results;
 for(const type of ['table','index','trigger']){
  for(const row of metadata.filter(row=>row.type===type&&row.sql&&!/^(?:sqlite_|_cf_)/.test(row.name)))await db.prepare(row.sql).run();
 }
 await migrate('public82-content.sql');
 await migrate('plans-schema.sql');
 const owner=await teacher('owner'),principal=await teacher('principal'),legacy=await teacher('legacy');
 const second=await teacher('second'),outsider=await teacher('outsider'),principalB=await teacher('principal-b');
 const contender=await teacher('contender'),contenderB=await teacher('contender-b');
 const schoolA=id(),schoolB=id();
 await db.prepare('INSERT INTO nafs_schools(id,name,created_by,created_at) VALUES(?,?,?,?)').bind(schoolA,'مدرسة أ',owner.id,now-day).run();
 await db.prepare('INSERT INTO nafs_school_members VALUES(?,?,?,?,?,?)').bind(principal.id,schoolA,'principal',1,now-day,0).run();
 await db.prepare('INSERT INTO nafs_school_members VALUES(?,?,?,?,?,?)').bind(legacy.id,schoolA,'teacher',1,now-day,1).run();
 const catalog=(await expect(request(classroom+'/catalog?grade=g3&subject=math',legacy))).body;
 const ids=catalog.questions.slice(0,2).map(question=>question.id);
 const legacyTest=await createAssignment(legacy,ids,'القديم');
 await db.prepare('INSERT OR IGNORE INTO nafs_school_assignments VALUES(?,?,?,?)').bind(legacyTest.id,schoolA,legacy.id,now).run();

 await migrate('school-readiness.sql');
 await migrate('school-readiness.sql');
 await migrate('school-portfolio.sql');
 await migrate('school-portfolio.sql');
 const persisted=await db.prepare('SELECT school_id,shared_by FROM nafs_school_assignments WHERE assignment_id=?').bind(legacyTest.id).first();
 assert.deepEqual(persisted,{school_id:schoolA,shared_by:legacy.id});
 checks.push('Additive schema applied twice preserves the original school membership and shared assessment.');

 const page=await expect(request('/school-readiness',null));
 assert(page.body.includes('dir="rtl"')&&page.body.includes('/school-readiness.js'));
 const javascript=(await expect(request('/school-readiness.js',null))).body;
 assert.doesNotThrow(()=>new Function(javascript));
 assert(javascript.includes('تسجيل الشاهد وإكمال المهمة'));
 await expect(request('/school-readiness',null,{headers:{'X-School-Local-Disabled':'1'}}),404,'school_feature_disabled');
 assert.equal((await expect(request('/easy-school',null),302)).headers.get('Location'),'/school-readiness');
 await expect(request('/api/school/overview',principal),410,'school_route_moved');
 await expect(request('/api/school/context',principal,{headers:{'X-School-Local-Disabled':'1'}}));
 await expect(request(prefix,null),401,'login_required');
 checks.push('The normal Arabic page serves the client, and rollout flag protects enhanced routes while preserving legacy default routes.');

 await expect(send(prefix+'/schools',outsider,{id:schoolB,name:'مدرسة ب'}),403,'school_owner_required');
 await expect(send(prefix+'/schools',owner,{id:schoolB,name:'مدرسة ب'}),201);
 assert.equal((await expect(send(prefix+'/schools',owner,{id:schoolB,name:'مدرسة ب'}))).body.reused,true);
 await expect(request(school(schoolA,'report'),principal),403,'school_access_required');
 const legacyReads={headers:{'X-School-Legacy-Reads':'1'}};
 const unplanned=(await expect(request(prefix,principal,legacyReads))).body.schools[0];
 assert.equal(unplanned.legacyReadable,1);
 assert.equal(unplanned.active,0);
 assert.equal((await expect(request(prefix,legacy,legacyReads))).body.schools[0].legacyReadable,0);
 await expect(request(school(schoolA,'report'),principal,legacyReads));
 await expect(request(school(schoolA,'report'),owner,legacyReads),403,'school_access_required');
 await expect(request(school(schoolA,'report'),legacy,legacyReads),403,'school_access_required');
 await expect(request(school(schoolA,'report'),principalB,legacyReads),403,'school_access_required');
 await expect(request(school(schoolA,'tasks'),principal,{...legacyReads,method:'POST',data:{}}),403,'school_access_required');
 await expect(request(school(schoolA,'invites'),principal,{...legacyReads,method:'POST',data:{role:'teacher',email:outsider.email}}),403,'school_access_required');
 const membersRead=await expect(request(school(schoolA,'members'),principal));
 assert.deepEqual((await expect(request(school(schoolA,'members'),principal,legacyReads))).body,membersRead.body);
 if(built){
  await expect(request(school(schoolA,'reassessments'),principal),403,'school_access_required');
  assert.deepEqual((await expect(request(school(schoolA,'reassessments'),principal,legacyReads))).body.comparisons,[]);
  await expect(request(school(schoolA,'reassessments'),legacy,legacyReads),403,'school_access_required');
 }
 checks.push('Private compatibility permits existing active directors to read their own reports without a plan. With the flag off, or from other roles, report access is denied. Task creation and invitations stay plan-gated.');
 async function grant(schoolId,seats){
  return expect(send(planPrefix+schoolId,owner,{requestId:id(),action:'activate',expectedVersion:0,days:30,seats},'PUT'));
 }
 await grant(schoolA,2);
 await grant(schoolB,1);
 await expect(request(school(schoolA,'invites'),principal,{method:'POST',data:{role:'teacher',email:second.email},headers:{'X-CSRF-Token':'wrong'}}),403,'csrf_rejected');
 await expect(request(school(schoolA,'invites'),principal,{method:'POST',data:{role:'teacher',email:second.email},headers:{Origin:'https://foreign.test'}}),403,'origin_rejected');
 const issue=async (schoolId,issuer,recipient,role)=>
  (await expect(send(school(schoolId,'invites'),issuer,{email:recipient.email,role}),201)).body.id;
 const invitation=await issue(schoolA,principal,second,'teacher');
 assert.equal((await expect(send(school(schoolA,'invites'),principal,{email:second.email,role:'teacher'}))).body.id,invitation);
 assert.deepEqual((await expect(request(prefix,outsider))).body.invitations,[]);
 assert.deepEqual((await expect(request(prefix,second))).body.invitations.map(row=>row.id),[invitation]);
 await expect(send(prefix+'/join',outsider,{id:invitation}),409,'school_invite_unavailable');
 await expect(send(prefix+'/join',second,{id:invitation}),201);
 await expect(send(prefix+'/join',second,{id:invitation}),409,'school_invite_unavailable');
 assert.equal((await expect(request(prefix,second))).body.schools[0].autoShare,0);
 await expect(send(school(schoolA,'invites'),principal,{email:outsider.email,role:'teacher'}),409,'school_invite_unavailable');
 const bInvite=await issue(schoolB,owner,principalB,'director');
 await expect(send(prefix+'/join',principalB,{id:bInvite}),201);
 const [c1,c2]=await Promise.all([issue(schoolB,principalB,contender,'teacher'),issue(schoolB,principalB,contenderB,'teacher')]);
 const claims=await Promise.all([send(prefix+'/join',contender,{id:c1}),send(prefix+'/join',contenderB,{id:c2})]);
 assert.deepEqual(claims.map(row=>row.status).sort(),[201,409]);
 checks.push('Only the invited signed-in email claims a role, and two simultaneous claims compete for one seat without allocating twice.');

 const newTest=await createAssignment(second,ids,'الجديد');
 const small=await createAssignment(second,ids,'الصغير');
 const empty=await createAssignment(second,ids,'بلا تسليم');
 const unrelated=await createAssignment(outsider,ids,'خارج المدرسة');
 const correct=assignment=>Object.fromEntries(assignment.questions.map(q=>[q.id,{choice:q.correct}]));
 const wrong=q=>(q.correct+1)%q.options.length;
 const sensitive=[legacyTest.id,newTest.id,small.id,unrelated.id,second.id,legacy.id,second.email,legacyTest.title,newTest.title,legacyTest.className];
 for(const assignment of [legacyTest,newTest]){
  const mark=assignment===legacyTest?correct(assignment):Object.fromEntries(assignment.questions.map(q=>[q.id,{choice:wrong(q)}]));
  const realName='طالب سري من الواجهة '+assignment.title;
  sensitive.push(realName,await realSubmission(assignment,mark,realName));
  for(let i=0;i<4;i++){
   const name='طالب سري '+assignment.title+' '+i;
   const answers=assignment===newTest&&i===0?{}:mark;
   sensitive.push(name,await studentSubmission(assignment,answers,name));
  }
 }
 sensitive.push(await studentSubmission(small,correct(small),'طالب من مجموعة صغيرة'));
 await studentSubmission(unrelated,correct(unrelated),'طالب خارج نطاق المدرسة');
 assert.deepEqual((await expect(request(school(schoolA,'assignments'),second))).body.assignments.map(row=>row.shared),[0,0,0]);
 await expect(send(school(schoolA,'assignments/'+legacyTest.id),second,{shared:true},'PUT'),404,'school_assessment_not_found');
 const share=async (assignment,who,shared=true)=>expect(send(school(schoolA,'assignments/'+assignment.id),who,{shared},'PUT'));
 await share(newTest,second);
 assert.equal((await share(newTest,second)).body.reused,true);
 await share(small,second);
 await share(empty,second);
 await expect(request(school(schoolA,'report'),outsider),403,'school_access_required');
 await expect(request(school(schoolA,'report'),second),403,'school_access_required');
 await expect(request(school(schoolA,'report'),principalB),403,'school_access_required');
 await expect(request(school(schoolA,'report'),owner),403,'school_access_required');
 const report=(await expect(request(school(schoolA,'report?days=30&subject=math'),principal))).body;
 const measured=report.cohorts.filter(row=>row.submitted!==null);
 assert.equal(measured.length,2);
 assert.deepEqual(measured.map(row=>row.submitted),[5,5]);
 assert.equal(report.cohorts.filter(row=>row.submitted===null&&row.items.length===0).length,2);
 assert.deepEqual(measured.map(row=>row.items.reduce((sum,item)=>sum+item.correct,0)).sort((a,b)=>a-b),[0,10]);
 assert.equal(report.skills.reduce((sum,skill)=>sum+skill.opportunities,0),20);
 assert.equal(report.skills.reduce((sum,skill)=>sum+skill.correct,0),10);
 assert.equal(report.skills.reduce((sum,skill)=>sum+skill.unanswered,0),2);
 assert.equal(report.cohorts.every(row=>/^[a-f0-9]{32}$/.test(row.cohort)),true);
 for(const secret of sensitive)assert(!JSON.stringify(report).includes(secret),'School report leaked fixture data');
 assert.deepEqual((await expect(request(school(schoolA,'report?grade=g6'),principal))).body.cohorts,[]);
 checks.push('Real classroom submissions from two teachers aggregate across classes with exact opportunities and blank answers. Small cohorts, legacy IDs, profiles, other schools, and unpublished tests stay protected.');

 const skill=report.skills[0];
 const taskId=id();
 const task={id:taskId,assigneeId:second.id,grade:skill.grade,subject:skill.subject,domain:skill.domain||'',skill:skill.skill,
  action:'مراجعة مثال ثم إعادة القياس',dueAt:now+5*day,days:30};
 await expect(send(school(schoolA,'tasks'),principal,{...task,skill:'مهارة لم تظهر'}),409,'school_skill_not_measured');
 await expect(send(school(schoolA,'tasks'),principal,task),201);
 assert.equal((await expect(send(school(schoolA,'tasks'),principal,task))).body.reused,true);
 assert.deepEqual((await expect(request(school(schoolA,'tasks'),legacy))).body.tasks,[]);
 const assigned=(await expect(request(school(schoolA,'tasks'),second))).body.tasks[0];
 assert.equal(assigned.id,taskId);
 assert.equal(assigned.baselineOpportunities,skill.opportunities);
 const taskPath=school(schoolA,'tasks/'+taskId);
 await expect(send(taskPath,legacy,{state:'in_progress',expectedUpdatedAt:assigned.updatedAt},'PATCH'),409,'school_task_changed');
 const started=(await expect(send(taskPath,second,{state:'in_progress',expectedUpdatedAt:assigned.updatedAt},'PATCH'))).body;
 await expect(send(taskPath,second,{state:'done',expectedUpdatedAt:started.updatedAt,evidence:{correct:4,opportunities:4,learners:4}},'PATCH'),400,'school_evidence_required');
 await expect(send(taskPath,second,{state:'done',expectedUpdatedAt:assigned.updatedAt,evidence:{correct:5,opportunities:10,learners:5}},'PATCH'),409,'school_task_changed');
 await expect(send(taskPath,second,{state:'done',expectedUpdatedAt:started.updatedAt,evidence:{correct:8,opportunities:10,learners:5}},'PATCH'));
 const completedBody=(await expect(request(school(schoolA,'tasks'),principal))).body;
 const completed=completedBody.tasks[0];
 assert.equal(completed.state,'done');
 assert.equal(completed.evidenceCorrect,8);
 assert.equal(completed.evidenceLearners,5);
 assert.equal(completed.growth?.eligible,true);
 assert.equal(completed.growth?.smallSample,false);
 assert.equal(typeof completed.growth?.deltaPoints,'number');
 assert.equal(completedBody.growthSummary?.completedCount,1);
 assert.equal(completedBody.growthSummary?.eligibleCount,1);
 assert.ok(completedBody.growthSummary?.disclaimer.includes('تدريب صفي'));
 assert.equal((await expect(request(school(schoolA,'history'),principal))).body.events.some(row=>row.action==='task_updated'),true);

 // Portfolio core & authorization checks (Stage B & C)
 await expect(request('/school-portfolio.js',null),200);
 await expect(request('/portfolio-publication.css',null),200);
 await expect(request(school(schoolA,'portfolio'),null),401,'login_required');
 await expect(request(school(schoolA,'portfolio'),second),403,'school_access_required');
 await expect(request(school(schoolA,'portfolio'),outsider),403,'school_access_required');
 assert.deepEqual((await expect(request(school(schoolA,'portfolio'),principal))).body,{sections:[],nativePdf:false});
 await expect(send(school(schoolA,'portfolio?view=print'),second,{html:'<html></html>',pages:1},'POST'),403,'school_access_required');
 await expect(send(school(schoolA,'portfolio?view=print'),principal,{html:'<html></html>',pages:1},'POST'),503,'portfolio_native_unavailable');
 await expect(send(school(schoolA,'portfolio'),second,{key:'overview',text:'محاولة معلم',revision:0},'PUT'),403,'school_access_required');
 await expect(send(school(schoolA,'portfolio'),principal,{key:'overview',text:'نص مع تحكم \u202e',revision:0},'PUT'),400,'invalid_portfolio_section');
 await expect(send(school(schoolA,'portfolio'),principal,{key:'unknown',text:'نص',revision:0},'PUT'),400,'invalid_portfolio_section');
 const pf1=(await expect(send(school(schoolA,'portfolio'),principal,{key:'overview',text:'خطة المدرسة المجمعة لنافس ٢٠٢٦',revision:0},'PUT'))).body;
 assert.deepEqual(pf1,{key:'overview',text:'خطة المدرسة المجمعة لنافس ٢٠٢٦',revision:1});
 // Idempotent retry with same text & revision 0 succeeds
 const pfRetry=(await expect(send(school(schoolA,'portfolio'),principal,{key:'overview',text:'خطة المدرسة المجمعة لنافس ٢٠٢٦',revision:0},'PUT'))).body;
 assert.equal(pfRetry.revision,1);
 // Stale revision with different text returns 409 portfolio_revision_conflict
 await expect(send(school(schoolA,'portfolio'),principal,{key:'overview',text:'تعديل متعارض قديم',revision:0},'PUT'),409,'portfolio_revision_conflict');
 const pf2=(await expect(send(school(schoolA,'portfolio'),principal,{key:'overview',text:'خطة المدرسة المحدثة — المراجعة الثانية',revision:1},'PUT'))).body;
 assert.deepEqual(pf2,{key:'overview',text:'خطة المدرسة المحدثة — المراجعة الثانية',revision:2});
 assert.deepEqual((await expect(request(school(schoolA,'portfolio'),principal))).body,{sections:[pf2],nativePdf:false});
 checks.push('Director creates a measured-skill task and assigns it across staff. The assignee records a numeric follow-up, with stale versions, other staff, and small samples rejected, and director portfolio sections enforce optimistic concurrency and role isolation.');

 await expect(send(planPrefix+schoolA,owner,{requestId:id(),action:'cancel_now',expectedVersion:1},'PUT'));
 await expect(request(school(schoolA,'report'),principal),403,'school_access_required');
 await expect(request(school(schoolA,'report'),principal,legacyReads),403,'school_access_required');
 assert.equal((await expect(request(prefix,principal,legacyReads))).body.schools[0].legacyReadable,0);
 await expect(request(school(schoolA,'tasks'),second),403,'school_access_required');
 assert.equal((await expect(request(school(schoolA,'assignments'),second))).body.assignments.every(row=>row.shared===1),true);
 await share(small,second,false);
 await share(empty,second,false);
 await expect(send(planPrefix+schoolA,owner,{requestId:id(),action:'renew',expectedVersion:2,days:30,seats:2},'PUT'));
 assert.equal((await expect(request(school(schoolA,'report'),principal))).body.cohorts.length,2);
 await expect(request(school(schoolA,'members/'+second.id),principal,{method:'DELETE'}));
 assert.equal((await expect(request(school(schoolA,'report'),principal))).body.cohorts.length,1);
 await expect(request(school(schoolA,'assignments'),second),403,'school_access_required');
 await expect(request(school(schoolA,'membership'),legacy,{method:'DELETE'}));
 assert.equal((await expect(request(school(schoolA,'report'),principal))).body.cohorts.length,0);
 checks.push('Cancellation closes report and plan access, withdrawal still works, renewal restores valid memberships, and revocation removes that teacher’s cohorts.');

 if(built){
  assert.match(page.body,/\/school-reassessment-panel\.js/);
  const planPage=await expect(request('/school-plan',null));
  assert.match(planPage.body,/\/school-plan\.js/);
  assert.match(planPage.headers.get('Content-Security-Policy'),/connect-src 'self'/);
  for(const route of ['/school-plan.js','/school-plan-model.js','/result-card.js','/school-intervention-client.js']) {
   assert.match((await expect(request(route,null))).headers.get('Content-Type'),/application\/javascript/);
  }
  assert.match((await expect(request('/easy-weekly-reports.js',null))).body,/nafs-weekly-plan-handoff-v1/);
  assert.match((await expect(request('/easy-school.js',null))).body,/mountSchoolReassessments/);
  const educator=claims[0].status===201?contender:contenderB;
  const assessment=await createAssignment(educator,['test-g3-math-21'],'التدخل التجريبي');
  const secretNames=[];
  for(let index=0;index<5;index++){
   const name='متعلم خاص للاختبار '+index;
   secretNames.push(name);
   await realSubmission(assessment,Object.fromEntries(assessment.questions.map(q=>[q.id,{choice:wrong(q)}])),name);
  }
  const intervention=classroom+'/assignments/'+assessment.id+'/intervention';
  const base=(await expect(request(intervention,educator))).body;
  assert.equal(base.assignmentId,assessment.id);
  assert.equal(base.skills[0].opportunities,5);
  assert.equal(base.skills[0].correct,0);
  await expect(request(intervention,principalB),404,'assignment_not_found');
  await expect(request(intervention,outsider),404,'assignment_not_found');
  const draft=(await expect(request(classroom+'/assignments/'+assessment.id+'/remediation?stage=check',educator))).body;
  assert.equal(draft.targetStudents.length,5);
  const child=(await expect(send(classroom+'/assignments',educator,{
   requestId:id(),title:'متابعة خاصة للتدخل',className:'صف خاص للتدخل',grade:'g3',subject:'math',kind:'test',
   questionIds:draft.questionIds,activities:[],students:draft.targetStudents.map(row=>row.name),joinMode:'code',dueAt:null,
   remediation:{sourceAssignmentId:assessment.id,stage:'check'},
  }),201)).body;
  const qRows=(await expect(request(classroom+'/assignments/'+child.id,educator))).body.questions;
  for(const row of child.roster) {
   const joined=await expect(send(classroom+'/join',null,{shareCode:child.url.split('/').at(-1),code:row.code}));
   const session={cookie:joined.headers.get('Set-Cookie').split(';')[0],csrf:joined.body.csrf};
   await expect(send(classroom+'/student/submit',session,{answers:Object.fromEntries(qRows.map(q=>[q.id,{choice:q.correct}]))}));
  }
  const paired=(await expect(request(intervention+'?followup='+child.id,educator))).body.comparison;
  assert.equal(paired.matchedCount,5);
  assert.equal(paired.independentCheck,true);
  assert.equal(paired.skills[0].beforePercent,0);
  assert.equal(paired.skills[0].afterPercent,100);
  assert.equal((await expect(request(classroom+'/assignments/'+child.id+'/intervention',educator))).body.assignmentId,assessment.id);
  const pairPath=school(schoolB,'reassessments');
  const pairFilter='?grade=g3&subject=math&days=30';
  const schoolBShare=(assignment,shared=true)=>expect(send(school(schoolB,'assignments/'+assignment.id),educator,{shared},'PUT'));
  await schoolBShare(assessment);
  assert.deepEqual((await expect(request(pairPath+pairFilter,principalB))).body.comparisons,[]);
  await schoolBShare(child);
  assert.deepEqual((await expect(request(pairPath+pairFilter,principalB))).body.comparisons.map(row=>row.id),[child.id]);
  const detail=pairPath+pairFilter+'&followup='+child.id;
  const result=(await expect(request(detail,principalB))).body;
  assert.equal(result.matchedCount,5);
  assert.equal(result.beforePercent,0);
  assert.equal(result.afterPercent,100);
  const csv=await expect(request(detail+'&format=csv',principalB));
  assert.match(csv.headers.get('Content-Type'),/^text\/csv/);
  for(const name of secretNames) {
   assert(!JSON.stringify(result).includes(name));
   assert(!csv.body.includes(name));
  }
  await expect(request(detail,principal),403,'school_access_required');
  await expect(request(detail,educator),403,'school_access_required');
  await expect(request(detail,null),401,'login_required');
  assert.equal((await expect(request('/api/school/reassessments?school='+schoolB+'&followup='+child.id,principalB))).body.matchedCount,5);
  assert.deepEqual((await expect(request(pairPath+'?grade=g6&days=30',principalB))).body.comparisons,[]);
  await schoolBShare(assessment,false);
  await expect(request(detail,principalB),404,'comparison_not_available');
  await schoolBShare(assessment);
  await expect(send(planPrefix+schoolB,owner,{requestId:id(),action:'cancel_now',expectedVersion:1},'PUT'));
  await expect(request(detail,principalB,legacyReads),403,'school_access_required');
  await expect(request('/api/school/reassessments?school='+schoolB+'&followup='+child.id,principalB,legacyReads),403,'school_access_required');
  await db.prepare("UPDATE classroom_plans SET starts_at=?,expires_at=?,cancel_at=NULL WHERE scope_type='school' AND scope_id=?")
   .bind(now-2*day,now-day,schoolB).run();
  await expect(request(detail,principalB,legacyReads),403,'school_access_required');
  await expect(request(school(schoolB,'report'),principalB,legacyReads),403,'school_access_required');
  checks.push('Hosted school-plan assets, weekly report handoff and educator intervention work through the built Worker. The school director sees a protected five-learner paired comparison and anonymous CSV only after both assignments are shared, and access disappears when consent is withdrawn.');
 }

 const reportData={passed:true,mode:built?'built-worker-isolated':'source-routes-isolated',checks,
  limits:['Synthetic sessions and records on disposable D1. Chrome rendering and print output use a separate check.','No live Google identity, production migration, payment, or public deployment.']};
 if(built)reportData.workerSha256=sha(await fs.readFile(workerPath));
 await fs.mkdir(path.dirname(output),{recursive:true});
 await fs.writeFile(output,JSON.stringify(reportData,null,2)+'\n');
 console.log(JSON.stringify(reportData));
}finally{await mf.dispose();}
