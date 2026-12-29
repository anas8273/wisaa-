// Node 24, isolated local HTTP router (Request/Response) and SQLite.
// Synthetic school login fixture, offline. No network listener or remote data.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {createHash,randomBytes} from 'node:crypto';
const hooks=registerHooks({
  resolve(s,c,next){return s.endsWith('?raw')?{url:new URL(s,c.parentURL).href,shortCircuit:true}:next(s,c);},
  load(u,c,next){return u.endsWith('?raw')?{format:'module',source:'export default "";',shortCircuit:true}:next(u,c);}
});
const local=n=>import(new URL('../cloudflare/published81/wisaa/'+n, import.meta.url));
const {routeWisaa}=await local('wisaa-api.js');
const {readZip}=await local('zip.mjs');
const reports=await local('wisaa-reports.mjs');
const assess=await local('wisaa-assessments.mjs');
const {persistImport}=await local('wisaa-imports.mjs');
hooks.deregister();
const hex=n=>randomBytes(n).toString('hex');
const hash=x=>createHash('sha256').update(x).digest('hex');
let sql=new DatabaseSync(':memory:');
const root=new URL('../cloudflare/',import.meta.url);
const read=p=>readFileSync(new URL(p,root),'utf8');
const metadata=JSON.parse(read('published81/schema-metadata.json')).result[0].results;
for(const row of metadata)if(row.type==='table' && row.sql && !/^(?:sqlite_|_cf_)/.test(row.name))sql.exec(row.sql);
sql.exec(read('published81/plans-schema.sql'));
for(const f of readdirSync(new URL('migrations/',root)).sort().filter(f=>/^00(1[2-9]|2[0-9])_.*sql$/.test(f)))sql.exec(read('migrations/'+f));
const prepare=(s,params=[])=>({
  bind(...args){return prepare(s,args);},
  async first(k){const row=sql.prepare(s).get(...params);return (k?row?.[k]:row)??null;},
  async all(){return {results:sql.prepare(s).all(...params),success:true};},
  run(){return {meta:sql.prepare(s).run(...params),success:true,results:[]};}
});
const db={prepare,batch(list){sql.exec('BEGIN');try{const v=list.map(x=>x.run());sql.exec('COMMIT');return v;}catch(err){sql.exec('ROLLBACK');throw err;}}};
const origin='https://wisaa.test',scope='testSchool',other='secondSchool';
const at=Date.now(),day=86400000;
const people=new Map();
function identity(name) {
  const id=hex(16),token=hex(32),csrf=hex(32),email=name+'@example.test';
  const actor={scopeId:'school:'+scope,teacherId:id,schoolId:scope,role:'teacher',token,csrf};
  people.set(token,{teacher:{id,email,name},csrf});
  sql.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)').run(id,'fixture-'+id,email,name,'',at);
  sql.prepare('INSERT INTO classroom_sessions VALUES(?,?,?,?)').run(hash(token),id,csrf,at+30*day);
  return actor;
}
const teacher=identity('owner'),peer=identity('other'),director={...identity('manager'),role:'director'};
for(const school of [scope,other]){
  sql.prepare('INSERT INTO nafs_schools(id,name,created_by,created_at) VALUES(?,?,?,?)').run(school,school,director.teacherId,at);
  if(school===scope)for (const person of [teacher,peer,director])
    sql.prepare('INSERT INTO nafs_school_members VALUES(?,?,?,?,?,?)').run(person.teacherId,school,person.role==='teacher'?'teacher':'principal',1,at,0);
  sql.prepare("INSERT INTO classroom_plans VALUES('school',?,?,?,30,1,NULL)").run(school,at-day,at+30*day);
}
const previous={fetch:async r=>{
  assert.equal(new URL(r.url).pathname,'/api/classroom/me');
  const person=people.get(r.headers.get('cookie')?.split('=')[1]);
  return person?Response.json(person):Response.json({},{status:401});
}};
const statuses={};
async function request(actor,path,expected=200,body,opts={}){
  const headers={'X-Wisaa-Test-Clock':String(opts.now||at),Origin:origin,'Content-Type':'application/json',Accept:opts.html?'text/html':'application/json'};
  if(actor)Object.assign(headers,{'X-CSRF-Token':actor.csrf,Cookie:'__Host-nafs_teacher='+actor.token});
  if(!opts.useQuery) headers['X-Wisaa-School']=opts.school||scope;
  const req=new Request(origin+(path.startsWith('/api/')?'':'/api/wisaa')+path,{method:opts.method||(body===undefined?'GET':'POST'),headers,body:JSON.stringify(body)});
  // The schema permits one current school. Transfer the same signed-in
  // teacher to the second membership, preserving their session cookie.
  if(opts.school===other)sql.prepare('UPDATE nafs_school_members SET school_id=? WHERE teacher_id=?').run(other,actor.teacherId);
  const res=await routeWisaa(req,{DB:db,CLASSROOM_ORIGIN:origin,WISAA_TEST_CLOCK:'1'},{},{previous});
  if(opts.school===other)sql.prepare('UPDATE nafs_school_members SET school_id=? WHERE teacher_id=?').run(scope,actor.teacherId);
  const type=res.headers.get('Content-Type');
  const data=type.includes('json')?await res.json():type.includes('html')?await res.text():Buffer.from(await res.arrayBuffer());
  assert.equal(res.status,expected,'Request '+req.method+' '+path.split('/').slice(0,2).join('/')+' returned '+res.status+' '+(data.error||''));
  assert.match(res.headers.get('cache-control'),/no-store/);
  statuses[res.status]=(statuses[res.status]||0)+1;
  return data;
}
const passed=[];
function check(id,result){passed.push({id,...result});console.log('PASS',id,JSON.stringify(result));}
const noPrivate=x=>assert.doesNotMatch(typeof x==='string'?x:JSON.stringify(x),/PRIVATE_|answerKey|editUrl|correctIndex|acceptedAnswers|rubric/);
const form={title:'نسخة تجريبية',kind:'form',visibility:'private',payload:{
  questions:[{type:'mcq',stem:'ناتج الجمع ٣ + ٥',options:[{text:'٨',id:'PRIVATE_key_id',correct:true},{text:'٤'}],answerKey:'PRIVATE_key_id',explanation:'PRIVATE_explanation'}],
  editUrl:'https://example.test/PRIVATE_edit',
  provenance:{sourceName:'مورد',ownerName:'مالك أصلي',licenseStatus:'original',permissionScope:'copy_and_adapt',declarationAccepted:true}}};
const librarySize=()=>sql.prepare('SELECT COUNT(*) n FROM wisaa_library_items').get().n;
const lib=(await request(teacher,'/library',201,form)).item;
const item='/library/'+lib.id;
const share=async()=>request(teacher,item+'/share',201,{recipientId:peer.teacherId});
const link1=(await share()).share,link2=(await share()).share;
const pathFor=g=>'/library/shared/'+new URL(g.path,origin).searchParams.get('libraryShare');
assert.notEqual(pathFor(link1),pathFor(link2));
await request(teacher,'/library/shares/'+link1.id+'/revoke',200,{});
await request(peer,pathFor(link1),410,{});
await request(director,pathFor(link2),403,{});
await request(peer,pathFor(link2),403,{},{school:other});
noPrivate(await request(null,pathFor(link2)));
const readOnly=await request(peer,pathFor(link2),200,{});
noPrivate(readOnly);assert.ok(readOnly.item.readOnly);assert.equal(readOnly.authoring,undefined);
assert.deepEqual(readOnly.item.payload.questions[0].options,['٨','٤']);
assert.equal(librarySize(),1);
check('Q04',{revoked:410,wrongAccount:403,wrongSchool:403,recipient:200,privateCopies:0,keys:0});
const restricted=(await request(teacher,'/library',201,{...form,payload:{...form.payload,provenance:{...form.payload.provenance,permissionScope:'view_only'}}})).item;
const locked='/library/'+restricted.id;
await request(teacher,locked+'?purpose=edit');
for(const [path,body,method] of [[locked+'/copy',{}],[locked+'/share',{}],[locked+'/publish',{visibility:'school'}],[locked,{title:'تعديل ممنوع',expectedVersion:1,changeReason:'تعديل المصدر'},'PUT'],[locked+'/restore',{version:1,expectedVersion:1}]])
  assert.equal((await request(teacher,path,403,body,{method})).error,'source_view_only');
await request(teacher,locked+'/export.docx',403,{});
assert.equal(librarySize(),2);
assert.equal(sql.prepare('SELECT COUNT(*) n FROM wisaa_library_shares WHERE item_id=?').get(restricted.id).n,0);
assert.equal((await request(teacher,locked)).authoring,null);
for(const parent of [undefined,form.payload.provenance]){
 const question={...form.payload.questions[0],provenance:{...form.payload.provenance,permissionScope:'view_only'}};
 const row=await request(teacher,'/library',201,{...form,payload:{provenance:parent,questions:[question]}});
 const path='/library/'+row.item.id, size=librarySize();
 assert.equal((await request(teacher,path)).authoring,null);
 for(const suffix of ['/copy','/share','/export.docx','/export.docx?mode=key'])await request(teacher,path+suffix,403,{});
 await request(teacher,path,403,{title:'اختبار',expectedVersion:1,changeReason:'اختبار'},{method:'PUT'});
 assert.equal(librarySize(),size);
}
check('T05',{nested:2,view:200,copy:403,share:403,publish:403,edit:403,restore:403,export:403,sideEffects:0});
const create=async()=> (await request(teacher,'/reports',201,{title:'PRIVATE_TITLE',facts:'الوقائع المدوّنة PRIVATE_FACT',sections:[{heading:'PRIVATE_CHART',body:'PRIVATE_NOTE'}]})).report;
const report=await create(),rid='/reports/'+report.id;
const add=(title,extra={},expected=201)=>request(teacher,rid+'/evidence',expected,{proofType:'execution',title,occurredOn:'2025-11-01',...extra});
await add('ورقة مولدة',{generated:true},422);
await add('صورة مقترحة',{sourceType:'ai_generated'},422);
await add('تاريخ مستحيل',{occurredOn:'2026-02-31'},422);
await add('أثر متوقع',{proofType:'impact'},422);
await add('رابط طويل',{sourceUrl:'https://example.test/'+ 'x'.repeat(2028)},413);
const urlBase='https://example.test/PRIVATE_DOCUMENT?expires='+Math.floor((at+2*day)/1000)+'&pad=';
const url=urlBase+'p'.repeat(528-urlBase.length);
assert.equal(url.length,528);
const first=(await add('PRIVATE_IMG',{description:'PRIVATE_COMMENT',sourceUrl:'https://example.test/PRIVATE_PICTURE'})).evidence;
const second=(await add('PRIVATE_MINUTES',{sourceUrl:url})).evidence;
assert.equal(second.sourceUrl,url);
await add('PRIVATE_MINUTES',{sourceUrl:url},409);
assert.equal((await request(teacher,rid)).verifiedExecutionCount,0);
await request(director,rid,404);await request(peer,rid,404);await request(teacher,rid,404,undefined,{school:other});
const transition=(actor,action,expected=200,more={})=>request(actor,rid+'/transition',expected,{action,expectedVersion:1,...more});
await transition(teacher,'submit');
for(const url of [rid,'/reports','/reports?q=PRIVATE_TITLE'])noPrivate(await request(director,url));
for(const suffix of ['events','versions','export.docx','print'])await request(director,rid+'/'+suffix,404);
await request(director,rid,404,undefined,{school:other});
assert.equal((await request(teacher,'/reports?q=PRIVATE_TITLE',200,undefined,{school:other})).reports.length,0);
await transition(director,'approve',403,{reviewedEvidenceIds:[second.id]});
check('D06/T03',{directorDraft:404,submittedPrivateMarkers:0,priorSchool:404,otherTeacher:404,reviewWithoutGrant:403});
const issue=async(e)=>request(teacher,rid+'/evidence/'+e.id+'/share',201,{expectedVersion:1,recipientId:director.teacherId});
const a=await issue(first),b=await issue(second);
assert.notEqual(a.path,b.path);
const readGrant=(who,g,status,opts)=>request(who,g.path,status,undefined,{useQuery:true,...opts});
for(const g of [a,b]){
  await readGrant(null,g,401);await readGrant(peer,g,403);await readGrant(teacher,g,403);
  await readGrant(director,g,403,{useQuery:false,school:other});
}
const one=await readGrant(director,a,200);
assert.equal(one.evidence.title,'PRIVATE_IMG');
assert.ok(!JSON.stringify(one).includes('PRIVATE_MINUTES'));
const revoke=(who,g,status)=>request(who,'/evidence-shares/'+g.id+'/revoke',status,{});
await revoke(peer,a,404); await revoke(teacher,a,200);
await readGrant(director,a,410);
await readGrant(director,a,410,{html:true});
assert.equal((await readGrant(director,b,200)).evidence.sourceUrl,url);
const html=await readGrant(director,b,200,{html:true});
assert.match(html,/PRIVATE_MINUTES/);assert.doesNotMatch(html,/PRIVATE_IMG|PRIVATE_FACT/);
const review=await request(director,rid);
assert.deepEqual(review.evidence.map(e=>e.id),[second.id]);
await transition(director,'approve',403,{reviewedEvidenceIds:[first.id]});
await transition(director,'approve',422,{reviewedEvidenceIds:[second.id,second.id]});
noPrivate(await transition(director,'approve',200,{reviewedEvidenceIds:[second.id]}));
const own=await request(teacher,rid);
assert.equal(own.verifiedExecutionCount,1);
assert.equal(own.evidence.find(e=>e.id===second.id).decision.reviewedBy,director.teacherId);
assert.equal(own.evidence.find(e=>e.id===first.id).reviewStatus,'pending');
check('R02/R05',{generated:422,duplicate:409,counts:[0,1],wrongAccount:403,revoked:410,otherGrant:200,approved:1});
await readGrant(director,b,410,{now:at+3*day});
assert.equal((await request(teacher,rid,200,undefined,{now:at+3*day})).verifiedExecutionCount,0);
check('R09',{long:413,exactURL:true,afterSourceExpiry:410});
async function documentText(actor,path,opts){
  const bytes=await request(actor,path,200,undefined,opts);
  const parts=await readZip(bytes);
  return {hash:hash(bytes),text:[...parts.values()].map(b=>Buffer.from(b).toString('utf8')).join(''),count:parts.size};
}
const src=await documentText(teacher,rid+'/export.docx');
const expiredCopy=await documentText(teacher,rid+'/export.docx',{now:at+3*day});
assert.doesNotMatch(expiredCopy.text,/PRIVATE_DOCUMENT/);
assert.match(expiredCopy.text,/انتهت الصلاحية/);
assert.match(src.text,/PRIVATE_DOCUMENT/);
assert.match(src.text,/PRIVATE_TITLE/);assert.match(src.text,/PRIVATE_IMG/);assert.match(src.text,/PRIVATE_COMMENT/);
assert.match(src.text,/PRIVATE_CHART/);assert.match(src.text,/شواهد التنفيذ المعتمدة \(1\)/);
for(const suffix of ['export.docx','print']) for (const actor of [teacher,director]){
  const path=rid+'/'+suffix+(actor===teacher?'?audience=summary':'');
  noPrivate(suffix==='print'?await request(actor,path):(await documentText(actor,path)).text);
}
check('R04',{wordParts:src.count,positiveMarkers:4,summaryLeaks:0,channels:['HTTP','Word','print']});
// Build an actual connected plan from two saved Noor rows, then remeasure
// with one matched student, an unmatched row and a two-point reduction.
const students=[{studentId:'a',name:'PRIVATE_A',score:10},{studentId:'b',name:'PRIVATE_B',score:14}].map(s=>({...s,maxScore:20,identitySource:'explicit'}));
const saved=await persistImport(db,teacher,'noor',hash('noor local fixture'),{maxScore:20},{students},at);
const snap=await assess.getInterventionSourceSnapshot(db,teacher,{sourceType:'noor_import',sourceRef:saved.importId});
const bundle=await request(teacher,'/analytics/connect-intervention',201,{...snap,operationId:'noor_local_probe'});
const linked='/reports/'+bundle.report.id;
const plan='/plans/'+bundle.plan.id;
await request(director,plan+'/workbook.docx',404);
await request(director,plan,403,{operationId:'plan_update_probe',expectedVersion:bundle.plan.version,title:'إلغاء اسم الخطة'},{method:'PATCH'});
await request(teacher,linked+'/evidence',422,{proofType:'impact',title:'توقع سابق',occurredOn:'2025-11-01'});
const measured=await request(teacher,plan+'/remeasure',200,{operationId:'remeasure_local_probe',expectedVersion:bundle.plan.version,postMaxScore:20,postRecords:[{studentId:'b',name:'PRIVATE_B',score:12},{studentId:'c',name:'PRIVATE_C',score:18}]});
assert.equal(measured.remeasurement.matchedCount,1);
assert.equal(measured.remeasurement.deltaPercentagePoints,-10);
const afterMeasure=await request(teacher,linked);
const measuredVersion=afterMeasure.report.sections.find(s=>s.id==='plan_followup_metrics').sourceVersion;
const impactEvidence=(await request(teacher,linked+'/evidence',201,{proofType:'impact',title:'قياس مستقل',occurredOn:'2025-11-01'})).evidence;
const newVersion=afterMeasure.report.version;
await request(teacher,linked+'/transition',200,{action:'submit',expectedVersion:newVersion});
await request(teacher,linked+'/transition',403,{action:'approve',expectedVersion:newVersion});
await request(teacher,linked+'/evidence/'+impactEvidence.id+'/share',201,{recipientId:director.teacherId,expectedVersion:newVersion});
await request(director,linked+'/transition',200,{action:'approve',expectedVersion:newVersion,reviewedEvidenceIds:[impactEvidence.id]});
const approved=await request(teacher,linked);
assert.equal(approved.evidence[0].decision.measurementVersion,measuredVersion);
assert.equal(approved.evidence[0].decision.reviewedBy,director.teacherId);
check('R08/D04',{matched:1,percentagePointChange:-10,impossibleDate:422,selfApproval:403,approvalBoundToPlan:true});
for(const points of [1,2]){
  const aid='asmt_'+points, path='/assessments/'+aid;
  const items=[points,10-points].map((value,i)=>({questionId:'q'+i,type:'mcq',stem:'سؤال تجريبي رقم '+i,
    options:[{id:'one',text:'أ'},{id:'two',text:'ب'}],points:value,answerKey:'one',correctOptionId:'one'}));
  const responses=items.map(q=>({questionId:q.questionId,type:'mcq',response:'one',earnedPoints:q.points,maxPoints:q.points,isCorrect:true,status:'graded_auto'}));
  sql.prepare("INSERT INTO wisaa_saved_assessments(id,scope_id,owner_id,title,track_id,share_code,policy_json,forms_json,version,status,created_at,updated_at) VALUES(?,?,?,'PRIVATE_ASSESSMENT','general-ed',?,'{}',?,1,'draft',?,?)")
    .run(aid,teacher.scopeId,teacher.teacherId,'code_'+aid,JSON.stringify({forms:[{formCode:'A',formId:'A',items,totalPoints:10}]}),at,at);
  sql.prepare("INSERT INTO wisaa_assessment_submissions(id,assessment_id,scope_id,student_name,student_ref,form_code,answers_json,earned,max_points,pending_manual,submitted_at) VALUES(?,?,?,'PRIVATE_SINGLE','single','A',?,10,10,0,?)")
    .run('s'+points,aid,teacher.scopeId,JSON.stringify({items:responses,attendanceStatus:'graded',summary:{totalMaxPoints:10,autoGradedPoints:10}}),at);
  const summary=await request(director,path+'/submissions');
  assert.equal(summary.suppressed,true);noPrivate(summary);
  const data=await request(teacher,path+'/submissions');
  assert.equal(data.submissions[0].earned,10);
  noPrivate(await request(director,'/assessments'));
  await request(teacher,path+'/submissions',404,undefined,{school:other});
  await request(teacher,path+'/variant-pack?part=key',404,undefined,{school:other});
  await request(director,path+'/variant-pack?part=key',404);
  await request(director,path+'/rekey/history',404);
  await request(director,path+'/submissions/s'+points+'/grade',404,{questionId:'q0',earnedPoints:0,reason:'رفض تعديل غير مأذون'});
  const related=await request(teacher,'/analytics/connect-intervention',201,{...data.interventionPayload,operationId:'assess_probe_'+points});
  const reportPath='/reports/'+related.report.id;
  const copies=[];
  for(let i=1;i<=3;i++){
    if(i>1){
      const stale=await request(teacher,reportPath);
      assert.equal(stale.report.sourceStatus,'stale');
      const revision=await request(teacher,reportPath+'/refresh-computed',200,{assessmentId:aid,expectedVersion:i-1});
      assert.equal(revision.approvalStatus,'not_submitted');
      assert.equal(revision.approvedVersionPreserved,i-1);
    }
    const {report}=await request(teacher,reportPath);
    const score=i===2?10-points:10;
    assert.equal(report.version,i);
    const table=report.computedTables.find(t=>t.caption.startsWith('سجل نتائج الطلاب'));
    assert.equal(table.rows[0][2],score+' من 10');
    const now=at+10000*i;
    await request(teacher,reportPath+'/transition',200,{action:'submit',expectedVersion:i},{now});
    noPrivate(await request(director,reportPath));
    noPrivate(await request(director,reportPath+'/transition',200,{action:'approve',expectedVersion:i},{now:now+1}));
    const out=await documentText(teacher,reportPath+'/export.docx?version='+i);
    assert.ok(out.text.includes('PRIVATE_SINGLE'));assert.ok(out.text.includes(score+' من 10'));
    noPrivate((await documentText(director,reportPath+'/export.docx?version='+i)).text);
    copies.push({version:i,score,sha256:out.hash});
    if(i===1){
      const change={questionId:'q0',newAnswerKey:'two',reason:'تعديل موثّق للمفتاح'};
      await request(director,path+'/rekey/preview',404,change);
      const preview=await request(teacher,path+'/rekey/preview',200,change);
      const updated=await request(teacher,path+'/rekey',200,{...change,previewHash:preview.previewHash},{now:now+2});
      assert.equal(updated.affectedCount,1);
      copies[0].id=updated.rekeyId;
      if(points===1&&process.argv.includes('--recovery')){
        const row=sql.prepare('SELECT * FROM wisaa_saved_assessments WHERE id=?').get(aid);
        await (await import('./check-next-recovery.mjs')).exercise({row,teacher,peer,director,pathFor,link1,link2,request,noPrivate,
          swap:fresh=>{sql=fresh},aid,items,reportPath,docHash:copies[0].sha256,documentText,librarySize,original:sql});
      }
    }else if(i===2){
      await request(teacher,path+'/rekey/rollback',200,{rekeyId:copies[0].id,reason:'تراجع موثّق بعد المراجعة'},{now:now+2});
    }
  }
  delete copies[0].id;
  const events=(await request(teacher,reportPath+'/events')).events.filter(e=>e.action==='approve');
  assert.equal(events.length,3);
  assert.ok(events.every(e=>e.actorId===director.teacherId && e.at>at));
  const history=await request(teacher,path+'/rekey/history');
  assert.equal(history.auditLogs.length,2);
  assert.ok(history.auditLogs.every(e=>e.reason&&e.createdAt>at));
  assert.equal(new Set(copies.map(c=>c.sha256)).size,3);
  for (const c of copies)assert.equal((await documentText(teacher,reportPath+'/export.docx?version='+c.version)).hash,c.sha256);
  check(points===1?'D03':'R03',{copies,datedApprovals:events.length,auditEntries:2,oldApprovalsRetained:true});
}
console.log(JSON.stringify({passed:passed.length,statuses,environment:'Node HTTP Request/Response, synthetic sessions, SQLite local'}));
sql.close();
