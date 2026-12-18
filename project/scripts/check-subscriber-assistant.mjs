import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {Miniflare} from 'miniflare';
import {CLASSROOM_AI_MODEL} from '../cloudflare/published81/ai-build-patch.mjs';

const root=path.resolve(import.meta.dirname,'..');
const artifact=path.join(root,'.sites-runtime/public81-draft-build/canonical-worker.js');
const files=path.join(root,'cloudflare/published81');
const origin='https://assistant-fixture.example.test';
const adminEmail='admin@example.test';
const sha=value=>createHash('sha256').update(value).digest('hex');
const random=length=>randomBytes(length).toString('hex');
const candidate=await fs.readFile(artifact);
const calls=[];
const mf=new Miniflare({
 modules:[{type:'ESModule',path:'entry.mjs',contents:`
  import product from './product.mjs';
  export default { fetch(request,env,ctx) {
   const enabled=new URL(request.url).searchParams.get('fixture')!=='off';
   return product.fetch(request,{...env,CLASSROOM_AI_ENABLED:enabled?'1':'0',AI:{
    async run(model,input){
     return env.MODEL.fetch('https://fixture.example.test/',{method:'POST',body:JSON.stringify({model,input})}).then(r=>r.json());
    }
   }},ctx);
  }};
 `},{type:'ESModule',path:'product.mjs',contents:candidate}],modulesRoot:'.',
 compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},
 d1Databases:{DB:'assistant-subscriber-fixture'},
 bindings:{CLASSROOM_ENABLED:'1',CLASSROOM_ORIGIN:origin,GOOGLE_CLIENT_ID:'fixture',GOOGLE_CLIENT_SECRET:'fixture',CLASSROOM_ADMIN_EMAIL:adminEmail},
 serviceBindings:{MODEL:async request=>{
  const {model,input}=await request.json();
  calls.push({model,input});
  const parsed=JSON.parse(input.messages[1].content);
  const question=parsed.reviewedQuestions[0];
  const output={title:'تدريب على مقارنة الأعداد',objective:'مقارنة عددين باستخدام القيمة المنزلية',steps:['راجع قيمة كل رقم','قارن العددين من اليسار'],coverageNote:'يغطي المقارنة',selections:[{id:parsed.teacherRequest==='تجربة مخرج مرفوض'?'invalid-bank-item':question.id,reason:'يرتبط بمهارة السؤال المطلوبة'}],activitySelections:[]};
  return Response.json({choices:[{message:{content:JSON.stringify(output)}}]});
 }},
});
const db=await mf.getD1Database('DB');
const checks=[];
async function request(route,who,{data,csrf=who?.csrf,site=origin}={}){
 const response=await mf.dispatchFetch(origin+route,{method:data?'POST':'GET',headers:{
  Origin:site,'Sec-Fetch-Site':site===origin?'same-origin':'cross-site',
  ...(who?{Cookie:'__Host-nafs_teacher='+who.token}:{}),...(csrf?{'X-CSRF-Token':csrf}:{}),
  ...(data?{'Content-Type':'application/json'}:{}),
 },...(data?{body:JSON.stringify(data)}:{})});
 return {status:response.status,body:await response.json()};
}
async function account(email,expiry){
 const id=random(16),token=random(32),csrf=random(16),now=Date.now();
 await db.batch([
  db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)').bind(id,id,email,'حساب الاسم الخاص','مدرسة الاسم الخاص',now),
  db.prepare('INSERT INTO classroom_sessions(token_hash,teacher_id,csrf,expires_at) VALUES(?,?,?,?)').bind(sha(token),id,csrf,now+3600000),
  ...(expiry?[db.prepare('INSERT INTO classroom_access(email,expires_at,granted_by,updated_at) VALUES(?,?,?,?)').bind('teacher:'+id,expiry,id,now)]:[]),
 ]);
 return {id,token,csrf,email};
}
try{
 const schema=JSON.parse(await fs.readFile(path.join(files,'schema-metadata.json'),'utf8')).result[0].results;
 for(const type of ['table','index','trigger'])for(const item of schema.filter(x=>x.type===type&&x.sql&&!x.name.startsWith('sqlite_')))await db.prepare(item.sql).run();
 const migration=await fs.readFile(path.join(files,'public82-content.sql'),'utf8');
 for(const statement of migration.split('--> statement-breakpoint').filter(x=>x.trim()))await db.prepare(statement).run();
 const paid=await account('paid@example.test',Date.now()+3600000);
 const free=await account('free@example.test');
 const expired=await account('expired@example.test',Date.now()-1);
 const admin=await account(adminEmail);
 const status='/api/classroom/ai/status',plan='/api/classroom/ai/plan';
 const data={grade:'g3',subject:'math',kind:'test',count:1,activityCount:0,goal:'balanced',skill:'',prompt:'',difficulty:'auto'};
 assert.equal((await request(status,null)).status,401);
 for(const who of [free,expired,admin]){
  assert.deepEqual(await request(status,who),{status:200,body:{available:false,unavailableReason:'subscription_required'}});
  assert.equal((await request(plan,who,{data})).status,403);
 }
 assert.equal((await request(plan,paid,{data,csrf:'forged'})).status,403);
 assert.equal((await request(plan,paid,{data,site:'https://wrong.example.test'})).status,403);
 assert.equal((await request(plan,paid,{data:{...data,prompt:'private@example.test'}})).status,400);
 assert.deepEqual(await request(status+'?fixture=off',paid),{status:200,body:{available:false,unavailableReason:'service_not_configured'}});
 assert.equal(calls.length,0);
 checks.push('Anonymous, trial, expired, admin, wrong origin, invalid CSRF and prompt with contact information send no model request.');
 const available=await request(status,paid);
 assert.equal(available.body.available,true);
 assert.equal(available.body.teacherId,paid.id);
 const approved=await request(plan,paid,{data});
 assert.equal(approved.status,200,JSON.stringify(approved.body).slice(0,500));
 assert.match(approved.body.output.title,/مقارنة/);
 assert.equal(approved.body.reviewQuestions.length,1);
 assert.equal(approved.body.model,CLASSROOM_AI_MODEL);
 assert.equal(calls.length,1);
 const sent=calls[0];
 assert.equal(sent.model,CLASSROOM_AI_MODEL);
 assert.equal(sent.input.store,false);
 assert.equal(sent.input.response_format.json_schema.name,'nafes_draft');
 assert.equal(sent.input.response_format.json_schema.strict,true);
 const sentQuestions=JSON.parse(sent.input.messages[1].content).reviewedQuestions;
 assert(sentQuestions.some(q=>q.id===approved.body.questionIds[0]));
 assert(!JSON.stringify(sent).includes(paid.email));
 assert(!JSON.stringify(sent).includes('حساب الاسم الخاص'));
 assert(!JSON.stringify(sent).includes('مدرسة الاسم الخاص'));
 checks.push('An active code-bound paid account receives an editable structured draft from the real Worker route and grounded bank. Model input excludes account names and email.');
 const cached=await request(plan,paid,{data});
 assert.equal(cached.body.cached,true);
 assert.equal(calls.length,1);
 const questionId=approved.body.questionIds[0];
 await db.prepare('INSERT INTO nafs_content_reviews (question_id,withdrawn,updated_by,updated_at) VALUES (?,1,?,?)').bind(questionId,admin.id,Date.now()).run();
 const updated=await request(plan,paid,{data});
 assert.equal(updated.status,200,JSON.stringify(updated.body).slice(0,500));
 assert.equal(updated.body.cached,false);
 assert(!updated.body.questionIds.includes(questionId));
 assert(!JSON.parse(calls[1].input.messages[1].content).reviewedQuestions.some(q=>q.id===questionId));
 const invalid=await request(plan,paid,{data:{...data,prompt:'تجربة مخرج مرفوض'}});
 assert.equal(invalid.status,502);
 assert.equal((await request(status,paid)).body.remaining,4);
 await db.prepare('UPDATE classroom_access SET expires_at=0 WHERE email=?').bind('teacher:'+paid.id).run();
 assert.equal((await request(plan,paid,{data})).status,403);
 assert.equal(calls.length,3);
 checks.push('Withdrawn items invalidate old drafts and stay out of the provider input. Invalid model selections restore quota. Revocation blocks cached drafts and new model calls.');
 const reservedScope=await account('reserved-scope@example.test',Date.now()+3600000);
 const pattern=await request(plan,reservedScope,{data:{...data,skill:'إكمال نمط غير عددي'}});
 assert.equal(pattern.status,200,JSON.stringify(pattern.body));
 const allowedTraining=['coverage29-g3-math-pattern-1','coverage29-g3-math-pattern-2','coverage29-g3-math-pattern-3'];
 const suggestedInput=JSON.parse(calls.at(-1).input.messages[1].content).reviewedQuestions.map(q=>q.id);
 assert.deepEqual(suggestedInput.slice().sort(),allowedTraining);
 assert(pattern.body.questionIds.every(id=>allowedTraining.includes(id)));
 checks.push('The ordinary planning assistant only offers the three training items of the pattern skill. The dedicated reassessment is absent from the local provider input and the draft.');
 const result={passed:true,workerSha256:sha(candidate),checks,scope:'Built Worker, disposable D1 and a controlled provider response. Live provider and browser are evidenced separately.'};
 const output=process.argv[2]||'.sites-runtime/subscriber-assistant-worker.json';
 await fs.mkdir(path.dirname(output),{recursive:true});
 await fs.writeFile(output,JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify(result));
}finally{await mf.dispose();}
