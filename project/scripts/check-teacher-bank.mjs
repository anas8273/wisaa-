import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {teacherBankStatements,teacherStimuliStatements,review81Statements} from './generate-review81-schema.mjs';
import {prefixReviewSql} from '../cloudflare/published81/review81-database.js';

const root=path.resolve(import.meta.dirname,'..');
const baseline=process.argv.includes('--baseline');
const output=path.resolve(process.argv.slice(2).find(arg=>!arg.startsWith('--'))||'.sites-runtime/teacher-bank.json');
const workerPath=path.join(root,'.sites-runtime/public81-draft-build/canonical-worker.js');
const assetRoot=path.join(root,'dist/client/__review81_static__');
const origin='https://teacher-bank.test';
const bytes=n=>randomBytes(n).toString('hex');
const sha=value=>createHash('sha256').update(value).digest('hex');
const workerSha256=sha(await fs.readFile(workerPath));
const gate=Promise.withResolvers(),resume=Promise.withResolvers();
const checks=[];
let bankEnabled=true;
const entry=`
import worker from ${JSON.stringify(workerPath)};
export default {fetch(request,env,ctx){
 if(request.headers.has('X-Local-Bank-Flag-Off'))env={...env,CLASSROOM_TEACHER_BANK_ENABLED:'0'};
 if(!request.headers.has('X-Local-Bank-Race'))return worker.fetch(request,env,ctx);
 const db=new Proxy(env.DB,{get(target,key){
  if(key==='batch')return async statements=>{
   await env.BANK_FIXTURE.fetch('https://local-fixture.test/wait');
   return target.batch(statements);
  };
  const value=Reflect.get(target,key,target);
  return typeof value==='function'?value.bind(target):value;
 }});
 return worker.fetch(request,{...env,DB:db},ctx);
}};
`;
const bundle=await build({stdin:{contents:entry,resolveDir:root},bundle:true,write:false,format:'esm',platform:'browser',external:['cloudflare:workers']});
const mf=new Miniflare({
 modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},
 bindings:{
  CLASSROOM_ORIGIN:origin,CLASSROOM_ENABLED:'1',CLASSROOM_TEACHER_BANK_ENABLED:'1',
  GOOGLE_CLIENT_ID:'fixture-only',GOOGLE_CLIENT_SECRET:'fixture-only',CLASSROOM_ADMIN_EMAIL:'admin@example.test',
 },
 d1Databases:{DB:'teacher-bank-isolated',PRIVATE:'teacher-bank-migration-isolated'},
 serviceBindings:{
  ASSETS:async request=>{
   const route=new URL(request.url).pathname;
   const relative=route==='/'?'/index.html':path.extname(route)?route:route+'.html';
   const asset=path.resolve(assetRoot,'.'+relative);
   if(!asset.startsWith(assetRoot+path.sep))return new Response('',{status:404});
   const mime={'.html':'text/html','.js':'application/javascript','.json':'application/json'};
   try{return new Response(await fs.readFile(asset),{headers:{'Content-Type':mime[path.extname(asset)]||'application/octet-stream'}});}
   catch{return new Response('',{status:404});}
  },
  BANK_FIXTURE:async()=>{gate.resolve();await resume.promise;return new Response(null,{status:204});},
 },
 outboundService:async()=>new Response('',{status:503}),
});
const api='/api/classroom',bank=api+'/teacher-bank';
let db;
async function account({paid=true}={}){
 const id=bytes(16),token=bytes(32),csrf=bytes(16),email=id+'@example.test';
 await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)')
  .bind(id,'fixture-'+id,email,'معلم فحص البنك','مدرسة اختبار',Date.now()).run();
 await db.prepare('INSERT INTO classroom_sessions(token_hash,teacher_id,csrf,expires_at) VALUES(?,?,?,?)')
  .bind(sha(token),id,csrf,Date.now()+86400000).run();
 if(paid)await db.prepare('INSERT INTO classroom_access VALUES(?,?,?,?)').bind(email,Date.now()+86400000,id,Date.now()).run();
 return {id,email,cookie:'__Host-nafs_teacher='+token,csrf};
}
async function request(route,who,{method='GET',data,originOverride=origin,csrf=who?.csrf,race=false}={}){
 const response=await mf.dispatchFetch(origin+route,{
  method,headers:{
   Origin:originOverride,'Sec-Fetch-Site':originOverride===origin?'same-origin':'cross-site',
   ...(who?{Cookie:who.cookie,'X-CSRF-Token':csrf}:{}),
   ...(!bankEnabled?{'X-Local-Bank-Flag-Off':'1'}:{}),
   ...(data?{'Content-Type':'application/json'}:{}),...(race?{'X-Local-Bank-Race':'1'}:{}),
  },...(data?{body:JSON.stringify(data)}:{}),
 });
 const body=response.headers.get('Content-Type')?.includes('application/json')?await response.json():await response.text();
 return {status:response.status,body,headers:response.headers};
}
async function expect(promise,status=200,error){
 const result=await promise;
 assert.equal(result.status,status,JSON.stringify(result.body).slice(0,500));
 if(error)assert.equal(result.body.error,error);
 return result;
}
const item={
 id:'tq-'+bytes(16),grade:'g3',subject:'math',question:'أي قيمة تحقق ٧ > س في الاختيارات؟',
 options:['٩','٨','٦','٧'],correct:2,explanation:'العدد ٦ أصغر من ٧.',skill:'مقارنة الأعداد',group:'الأعداد والعمليات',
};
try{
 db=await mf.getD1Database('DB');
 const original=JSON.parse(await fs.readFile(path.join(root,'cloudflare/published81/schema-metadata.json'),'utf8')).result[0].results;
 for(const type of ['table','index','trigger'])for(const row of original.filter(row=>row.type===type&&row.sql&&!row.name.startsWith('sqlite_')))await db.prepare(row.sql).run();
 for(const sql of (await fs.readFile(path.join(root,'cloudflare/published81/public82-content.sql'),'utf8')).split('--> statement-breakpoint').filter(sql=>sql.trim()))await db.prepare(sql).run();
 if(baseline){
  const owner=await account();
  const missing=await expect(request(bank+'/context',owner),404);
  await fs.writeFile(output,JSON.stringify({passed:false,baselineReproduced:true,workerSha256,route:bank+'/context',actual:missing.status,expected:200},null,2)+'\n');
  console.log(JSON.stringify({baselineReproduced:true,status:missing.status}));
 }else{
  const additions=[...(await teacherBankStatements()),...(await teacherStimuliStatements())];
  for(const sql of additions)await db.prepare(sql).run();
  const privateDb=await mf.getD1Database('PRIVATE');
  for(const sql of (await review81Statements()).statements)await privateDb.prepare(sql).run();
  for(const sql of additions.map(prefixReviewSql))await privateDb.prepare(sql).run();
  assert(await privateDb.prepare("SELECT name FROM sqlite_master WHERE name='review81_classroom_teacher_questions'").first());
  assert.equal(await privateDb.prepare("SELECT name FROM sqlite_master WHERE name='classroom_teacher_questions'").first(),null);
  const [a,b,free]=await Promise.all([account(),account(),account({paid:false})]);
  const submit=(data,who=a,opts={})=>request(bank,who,{method:'POST',data,...opts});
  const edit=(id,data,who=a)=>request(bank+'/'+id,who,{method:'PUT',data});
  const archive=(id,data)=>request(bank+'/'+id,a,{method:'PATCH',data});
  const catalog=(who,grade='g3',subject='math')=>expect(request(api+'/catalog?grade='+grade+'&subject='+subject,who)).then(result=>result.body);
  const list=(who,archived=0)=>expect(request(bank+'?grade=g3&subject=math&archived='+archived,who)).then(result=>result.body);
  await expect(request(bank+'/context'),401,'login_required');
  assert.match((await expect(request('/teacher-bank',a))).body,/بنك أسئلتي/);
  assert.match((await expect(request('/classroom',a))).body,/href="\/teacher-bank"/);
  await expect(submit(item,free),403,'subscription_required');
  await expect(submit(item,a,{csrf:'bad'}),403,'csrf_rejected');
  await expect(submit(item,a,{originOverride:'https://cross.test'}),403,'origin_rejected');
  await expect(submit({...item,options:['٩','٩','٦','٧']}),400,'duplicate_options');
  await expect(submit({...item,subject:'science'}),400,'invalid_question');
  const created=(await expect(submit(item),201)).body;
  assert.equal(created.item.revision,1);
  assert.equal((await expect(submit(item))).body.reused,true);
  await expect(submit({...item,question:'نص مختلف'}),409,'question_changed_or_capacity');
  assert.equal((await list(a)).items.length,1);
  assert.equal((await list(b)).items.length,0);
  await expect(request(bank+'/'+item.id,b),404,'question_not_found');
  await expect(edit(item.id,{...item,revision:1},b),404,'question_not_found');
  for(const scope of [await catalog(b),await catalog(free),await catalog(a,'g6'),await catalog(a,'g3','reading')]){
   assert(!scope.questions.some(question=>question.id===item.id));
  }
  const privateCatalog=await catalog(a);
  const catalogItem=privateCatalog.questions.find(question=>question.id===item.id);
  assert.deepEqual(catalogItem,{id:item.id,question:item.question,skill:item.skill,group:item.group});
  const publicBank=(await expect(request('/questions.json'))).body;
  assert(!publicBank.questions.some(question=>question.id===item.id));
  checks.push('Owner-only bank, current paid write, CSRF, exact path and no disclosure to another teacher, trial catalog or public bank.');

  const body=()=>({requestId:bytes(16),title:'تكليف من بنك المعلم',className:'فصل تجريبي',grade:'g3',subject:'math',kind:'test',
   questionIds:[item.id],joinMode:'name',students:[],activities:[]});
  const assignment=(data,who=a,opts={})=>request(api+'/assignments',who,{method:'POST',data,...opts});
  await expect(assignment(body(),b),400,'invalid_questions');
  await expect(assignment(body(),free),400,'invalid_questions');
  await expect(assignment({...body(),grade:'g6'}),400,'invalid_questions');
  const assigned=(await expect(assignment(body()),201)).body;
  const shareCode=assigned.url.split('/').at(-1);
  const learner=await expect(request(api+'/join',null,{method:'POST',data:{shareCode,name:'طالب اختبار البنك',attemptToken:bytes(32)}}));
  assert.equal(learner.body.questions[0].question,item.question);
  assert(!Object.hasOwn(learner.body.questions[0],'correct')&&!Object.hasOwn(learner.body.questions[0],'explanation'));
  const student={cookie:learner.headers.get('Set-Cookie').split(';')[0],csrf:learner.body.csrf};
  const updated={...item,revision:1,question:'أي قيمة أصغر من ٩؟',options:['١٠','٨','١١','٩'],correct:1,explanation:'ثمانية أصغر من تسعة.'};
  const edited=(await expect(edit(item.id,updated))).body.item;
  assert.equal(edited.revision,2);
  const retryAfterCommit=(await expect(edit(item.id,updated))).body;
  assert.equal(retryAfterCommit.reused,true);
  assert.equal(retryAfterCommit.item.revision,2);
  await expect(edit(item.id,{...item,revision:1}),409,'question_changed_or_capacity');
  assert.equal((await catalog(a)).questions.find(question=>question.id===item.id).question,edited.question);
  const finished=(await expect(request(api+'/student/submit',student,{method:'POST',data:{answers:{[item.id]:{choice:2}}}}))).body;
  assert.equal(finished.submission.score,1);
  assert.equal(finished.questions[0].correct,2);
  assert.equal(finished.questions[0].explanation,item.explanation);
  const detail=(await expect(request(api+'/assignments/'+assigned.id,a))).body;
  assert.equal(detail.questions[0].question,item.question);
  checks.push('The ordinary assignment stores the selected version; learner scoring and answer-key disclosure use its immutable snapshot after the author edits the bank.');

  const racing=assignment(body(),a,{race:true});
  try{
   await Promise.race([gate.promise,racing.then(response=>assert.fail('Expected assignment write barrier, got '+response.status))]);
   await expect(archive(item.id,{revision:2,archived:true}));
  }finally{resume.resolve();}
  await expect(racing,409);
  assert.equal((await list(a,1)).items.length,1);
  assert(!((await catalog(a)).questions.some(question=>question.id===item.id)));
  await expect(assignment(body()),400,'invalid_questions');
  assert.equal((await db.prepare('SELECT COUNT(*) AS total FROM classroom_assignments WHERE teacher_id=?').bind(a.id).first()).total,1);
  for(const sql of additions)await db.prepare(sql).run();
  assert.equal((await list(a,1)).items.length,1);
  await expect(archive(item.id,{revision:3,archived:false}));
  assert((await catalog(a)).questions.some(question=>question.id===item.id));
  checks.push('Statement-time archival race rejects the new snapshot without partial writes; archived records survive additive migration and can be restored.');

  const stockId=privateCatalog.questions.find(question=>question.id!==item.id).id;
  const mixed=(await expect(assignment({...body(),questionIds:[stockId,item.id]}),201)).body;
  const snapshotBefore=(await expect(request(api+'/assignments/'+mixed.id,a))).body.questions;
  assert.deepEqual(snapshotBefore.map(question=>question.id),[stockId,item.id]);
  const bankRowsBefore=(await list(a)).items;
  bankEnabled=false;
  await expect(request('/teacher-bank',a),404);
  await expect(request(bank+'/context',a),404);
  assert.doesNotMatch((await expect(request('/classroom',a))).body,/href="\/teacher-bank"/);
  const restoredCatalog=(await catalog(a)).questions;
  assert(restoredCatalog.some(question=>question.id===stockId));
  assert(!restoredCatalog.some(question=>question.id===item.id));
  await expect(assignment(body()),400,'invalid_questions');
  await expect(assignment({...body(),questionIds:[stockId]}),201);

  const mixedLearner=await expect(request(api+'/join',null,{method:'POST',data:{
   shareCode:mixed.url.split('/').at(-1),name:'طالب فحص الرجوع',attemptToken:bytes(32),
  }}));
  assert.deepEqual(mixedLearner.body.questions.map(question=>question.id),[stockId,item.id]);
  assert(mixedLearner.body.questions.every(question=>!Object.hasOwn(question,'correct')&&!Object.hasOwn(question,'explanation')));
  const mixedStudent={cookie:mixedLearner.headers.get('Set-Cookie').split(';')[0],csrf:mixedLearner.body.csrf};
  const answers=Object.fromEntries(snapshotBefore.map(question=>[question.id,{choice:question.correct}]));
  const mixedFinished=(await expect(request(api+'/student/submit',mixedStudent,{method:'POST',data:{answers}}))).body;
  assert.equal(mixedFinished.submission.score,2);
  assert.equal(mixedFinished.submission.total,2);
  const after=(await expect(request(api+'/assignments/'+mixed.id,a))).body;
  assert.deepEqual(after.questions,snapshotBefore);
  assert.equal(after.students.find(row=>row.id===mixedLearner.body.student.id)?.score,2);

  bankEnabled=true;
  assert.deepEqual((await list(a)).items,bankRowsBefore);
  assert((await catalog(a)).questions.some(question=>question.id===item.id));
  checks.push('With the bank flag off on the same D1, bank routes, navigation and custom selection close while stock authoring stays available and an existing mixed assignment retains its snapshot and 2/2 learner result. Re-enabling restores the same bank item and revision.');

  // Verify teacher-authored media/stimuli, equation, stale revision 409, and printable student/key sheets
  const mediaItem={
   id:'tq-'+bytes(16),grade:'g6',subject:'math',
   question:'ما قيمة العدد المجهول في الجدول؟',
   options:['اثنان','أربعة','ستة','ثمانية'],correct:2,
   explanation:'القيمة الصحيحة ستة.',skill:'الجداول والمعادلات',group:'الجبر',
   equation:'س + ٢ = ٨',
   stimulus:{type:'table',caption:'نقاط الطلاب',columns:['الطالب','النقاط'],rows:[['سعد','٦'],['نورة','٨']]},
  };
  const createdMedia=(await expect(submit(mediaItem,a),201)).body.item;
  assert.equal(createdMedia.equation,'س + ٢ = ٨');
  assert.equal(createdMedia.stimulus?.type,'table');
  const mediaCat=await catalog(a,'g6','math');
  assert.equal(mediaCat.bankRevisions?.[mediaItem.id],1);
  assert.ok(mediaCat.questions.some(q=>q.id===mediaItem.id&&q.bankMaterial?.stimulus?.type==='table'));
  assert.ok(mediaCat.questions.some(q=>q.id!==mediaItem.id&&q.bankMaterial?.stimulus),'platform visual items must expose bankMaterial for final AI review');
  // Stale bankRevisions must fail with 409 teacher_bank_changed
  await expect(request(api+'/assignments',a,{method:'POST',data:{
   requestId:bytes(16),title:'تكليف مراجعة قديمة',className:'الصف السادس',grade:'g6',subject:'math',kind:'test',
   questionIds:[mediaItem.id],activityIds:[],bankRevisions:{[mediaItem.id]:99},
  }}),409,'teacher_bank_changed');
  const mediaAssign=(await expect(request(api+'/assignments',a,{method:'POST',data:{
   requestId:bytes(16),title:'تكليف معطيات',className:'الصف السادس',grade:'g6',subject:'math',kind:'test',
   questionIds:[mediaItem.id],activityIds:[],bankRevisions:{[mediaItem.id]:1},
  }}),201)).body;
  const studentPaper=await expect(request('/teacher-bank/papers/'+mediaAssign.id+'/student',a),200);
  assert.equal(studentPaper.headers.get('X-Frame-Options'),'DENY');
  assert.match(studentPaper.headers.get('Content-Security-Policy')||'',/frame-ancestors 'none'/);
  assert.match(studentPaper.headers.get('X-Robots-Tag')||'',/noarchive/);
  assert.match(studentPaper.body,/نقاط الطلاب/);
  assert.doesNotMatch(studentPaper.body,/القيمة الصحيحة ستة/);
  const keyPaper=await expect(request('/teacher-bank/papers/'+mediaAssign.id+'/key',a),200);
  assert.match(keyPaper.body,/القيمة الصحيحة ستة/);
  await expect(request('/teacher-bank/papers/'+mediaAssign.id+'/key',b),404,'assignment_not_found');
  await expect(request('/teacher-bank/papers/'+mediaAssign.id+'/student'),401,'login_required');
  checks.push('Teacher-authored stimuli/equations persist atomically, platform visuals expose bankMaterial at catalog review, stale bankRevisions return 409, and student/key print papers enforce owner auth and DENY framing.');

  await db.prepare('UPDATE classroom_access SET expires_at=0 WHERE email=?').bind(a.email).run();
  assert.deepEqual((await list(a)).items,bankRowsBefore);
  await expect(edit(item.id,{...item,revision:4}),403,'subscription_required');
  checks.push('An expired owner can still read saved bank rows and cannot edit them.');
  const result={passed:true,workerSha256,checks,environment:'Actual built canonical Worker, synthetic accounts and disposable D1.'};
  await fs.writeFile(output,JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify(result));
 }
} finally {
 await mf.dispose();
}
