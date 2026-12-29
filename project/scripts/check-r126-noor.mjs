// Local-only synthetic fixtures. Exercises product services, on-disk schema in memory,
// and actual ZIP/XML parsing. No cloud calls or synthetic success responses.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {wisaaPlatformStatements,wisaaCompleteStatements,wisaaLifecycleStatements,wisaaCurrentStatements} from './generate-review81-schema.mjs';
import {analyzeCohortScores,analyzePrePostMatched,analyzeItemsAndSkills,parseNoorTable} from '../cloudflare/published81/wisaa/analytics-engine.mjs';
import {analyzeNoorWorkbook,persistImport,previousImport} from '../cloudflare/published81/wisaa/wisaa-imports.mjs';
import {buildZipStored} from '../cloudflare/published81/wisaa/zip.mjs';
import {sha256Hex} from '../cloudflare/published81/wisaa/wisaa-http.mjs';
import * as A from '../cloudflare/published81/wisaa/wisaa-assessments.mjs';

const useD1=process.env.WISAA_LOCAL_D1==='1';
const emulator=useD1 ? new (await import('miniflare')).Miniflare({modules:true,script:'export default {fetch(){return new Response("blocked",{status:403})}}',compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},d1Databases:{DB:'noor-isolated'},d1Persist:false,outboundService:async()=>new Response('blocked',{status:503})}) : null;
const sql = new DatabaseSync(':memory:');
for (const fn of [wisaaPlatformStatements,wisaaCompleteStatements,wisaaLifecycleStatements,wisaaCurrentStatements]) {
  for (const statement of await fn()) sql.exec(statement);
}
const db = emulator ? await emulator.getD1Database("DB") : {
  prepare(query) {
    const stmt = sql.prepare(query);
    return {run:()=>({meta:stmt.run()}),bind(...args) {
      return {first: () => stmt.get(...args) || null, run: () => ({meta:stmt.run(...args)}), all: () => ({results:stmt.all(...args)})};
    }};
  },
  batch(batch) {
    sql.exec('BEGIN');
    try { const result = batch.map(s => s.run()); sql.exec('COMMIT'); return result; }
    catch (e) { sql.exec('ROLLBACK'); throw e; }
  }
};
if (emulator) for (const fn of [wisaaPlatformStatements,wisaaCompleteStatements,wisaaLifecycleStatements,wisaaCurrentStatements]) {
  for (const statement of await fn()) await db.prepare(statement).run();
}
const actor = {scopeId:'synthetic-teacher',teacherId:'synthetic-teacher',role:'teacher'};
const now = Date.now();
const tests = [];
async function check(id, label, fn) {
  try {tests.push({id,label,ok:true,detail:await fn()});}
  catch (e) {tests.push({id,label,ok:false,error:e.code || e.name,detail:e.message,at:e.stack.split('\n').find(l=>l.includes('check-r126-noor'))?.split('check-r126-noor').pop()});}
}
function book(sheets) {
  const xml = (tag, inside) => '<'+tag+'>'+inside+'</'+tag+'>';
  const sheet = rows => xml('worksheet',xml('sheetData',rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>'<c r="'+String.fromCharCode(j+65)+(i+1)+'" t="inlineStr"><is><t>'+v+'</t></is></c>').join('')+'</row>').join('')));
  return buildZipStored([
    {name:'xl/workbook.xml',content:xml('workbook',xml('sheets',sheets.map(([_,state],i)=>'<sheet name="Class'+i+'" state="'+(state || 'visible')+'" sheetId="'+(i+1)+'" r:id="r'+i+'"/>').join('')))},
    {name:'xl/_rels/workbook.xml.rels',content:xml('Relationships',sheets.map((_,i)=>'<Relationship Id="r'+i+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+i+'.xml"/>').join(''))},
    ...sheets.map(([rows],i)=>({name:'xl/worksheets/sheet'+i+'.xml',content:sheet(rows)}))
  ]);
}
const analyze = (rows,opts={}) => analyzeNoorWorkbook(book([[rows]]),{maxScore:20,...opts});
const paste = (rows,opts={},sep='\t') => parseNoorTable(rows.map(r=>r.join(sep)).join('\n'),{maxScore:20,...opts});
async function store(d, key) {
  return persistImport(db,actor,'noor',await sha256Hex(key),{maxScore:d.maxScore},{students:d.students,combined:d.combined},now);
}
const basic = [['اسم الطالب','الدرجة','الفصل'],['سلمان','١٨','٣'],['مها','١٥','٣']];
for (const [path,read] of [['paste',paste],['CSV',r=>paste(r,{},',')],['XLSX',analyze]]) {
  await check('N01',path+' reordered',async()=>{
    for (const rowset of [basic,basic.map(([n,s,c])=>[n,c,s])]) {
      const {combined:a} = await read(rowset);
      assert.equal(a.stats.mean,16.5);
      assert.equal(a.stats.passCount,2);
      assert.deepEqual(a.gradedItems.map(r=>r.score),[18,15]);
    }
    return {scores:[18,15],mean:16.5,pass:2};
  });
}
for (const [path,read] of [['paste',paste],['XLSX',analyze]]) {
  await check('N02',path+' ambiguous columns',async()=>{
    const rows = [['الاسم','الدرجة','الدرجة'],['أ','٩','١٨'],['ب','٦','١٥']];
    const d = await read(rows);
    assert.equal(d.combined.stats.mean,null);
    assert.equal(d.mappingRequired,true);
    const chosen = await read(rows,{mappingBySheet:{0:{scoreCol:2}}});
    assert.equal(chosen.combined.stats.mean,16.5);
    return {pending:true,selectedMean:chosen.combined.stats.mean};
  });
  await check('N03',path+' max validation on persistence',async()=>{
    const rows = [['الاسم','الدرجة'],['أ','١٢'],['ب','٢٥']];
    const reject = async (maxScore,key) => {
      const d = await read(rows,{maxScore});
      assert.equal(d.rows[1].reviewReason,'exceeds_max');
      await assert.rejects(store(d,key),e=>e.status===422);
      assert.equal(d.rows[1].sourceRow,3);
    };
    await reject(20,path+'bad');
    rows[2][1]='١٨'; const fixed = await read(rows); assert.equal(fixed.combined.stats.mean,15);
    assert.ok((await store(fixed,path+'fixed')).importId);
    await reject(15,path+'bad2');
    return {blocked:[25,18],mean:15};
  });
  await check('N04',path+' exclusions',async()=>{
    const d = await read([['الاسم','الدرجة'],...[0,50,75,100,'غائب','معفى',''].map((s,i)=>['متعلم '+i,s])],{maxScore:100});
    const {counts:c,stats:s} = d.combined;
    assert.deepEqual([c.enrolled,c.graded,c.absent,c.exempt,c.missing,s.mean,s.passCount,d.combined.gradedItems.filter(g=>g.percent<60).length],[7,4,1,1,1,56.25,3,2]);
    return {counts:c,mean:s.mean,pass:s.passCount,support:2};
  });
  await check('N07/D01',path+' unrounded pass threshold',async()=>{
    const d = await read([['اسم الطالب','الدرجة'],['ن١','٠٫٥٠٤'],['ن٢','٠٫٥٠٥'],['ن٣','٠٫٥٠٦']],{maxScore:1.01});
    assert.equal(d.combined.stats.passCount,2);
    const saved = await store(d,path+'decimal');
    const result=await A.getInterventionSourceSnapshot(db,actor,{sourceType:'noor_import',sourceRef:saved.importId});
    assert.equal(result.cohortSummary.stats.passCount,2);
    return {threshold:d.combined.stats.passThreshold,pass:2};
  });
  await check('N05',path+' name collision',async()=>{
    const d=await read([['الاسم','الدرجة'],['ريم',5],['ريم',11]]);
    assert.equal(d.rows.length,2);
    assert.equal(d.combined.duplicateStudents.length,1);
    await assert.rejects(store(d,path+'same-name'),e=>e.status===422);
    return {retained:2,duplicate:1};
  });
}
await check('N05','hidden sheets explicit selection and equal names, distinct IDs',async()=>{
  const header=['اسم الطالب','رقم الطالب','الدرجة'];
  for (const state of ['hidden','veryHidden']) {
    const bytes=book([[[header,['سارة','01',18],['سارة','02',15]]],[[header,['سارة','03',0],['سارة','04',0]],state]]);
    const run=sheets=>analyzeNoorWorkbook(bytes,{maxScore:20,sheets});
    assert.equal((await run()).combined.stats.mean,16.5);
    const together=await run([0,1]); assert.equal(together.combined.stats.mean,8.25);
    assert.equal(together.combined.counts.graded,4);
  }
  return {defaultMean:16.5,optInMean:8.25};
});
for(const count of [400,1000]) await check('N06','retry '+count+' after lost acknowledgement',async()=>{
  const d=await analyze([['اسم الطالب','رقم الطالب','الدرجة'],...Array.from({length:count},(_,i)=>['متعلم تجريبي '+i,'uid'+i,i%21])]);
  const key='retry-'+count, hash=await sha256Hex(key);
  // Discard the entire first result, as a client disconnected after commit.
  await store(d,key);
  const saved=await store(d,key); assert.equal(saved.reimport,true); assert.equal(saved.refreshed,false);
  const stored=(await db.prepare('SELECT summary_json FROM wisaa_imports WHERE file_sha256=?').bind(hash).all()).results;
  assert.equal(stored.length,1);
  const reopened=await A.getInterventionSourceSnapshot(db,actor,{sourceType:'noor_import',sourceRef:saved.importId});
  assert.equal(reopened.cohortSummary.counts.graded,count);
  assert.deepEqual(reopened.cohortSummary.gradedItems.map(x=>[x.name,x.studentId,x.score]),d.students.map(x=>[x.name,x.studentId,+x.score]));
  return {count,storedSnapshots:stored.length,bytes:Buffer.byteLength(stored[0].summary_json),sourceRows:reopened.cohortSummary.rows.length};
});
await check('D04','common learners only',()=>{
  const r=(studentId,score)=>({studentId,score,maxScore:20});
  const compare=post=>analyzePrePostMatched([r('a',10),r('b',14)],post);
  const c=compare([r('b',12),r('c',18)]);
  assert.equal(c.matchedCount,1);assert.equal(c.deltaPercentagePoints,-10);
  assert.equal(compare([r('c',18)]).deltaPercentagePoints,null);
  assert.equal(c.deltaPoints,-2);
  return {matched:c.matchedCount,deltaPoints:c.deltaPoints,noOverlap:null};
});
await check('D05','skill evidence from mapped items only',()=>{
  assert.equal(analyzeItemsAndSkills([],[{score:10}]).allowed,false);
  const result=analyzeItemsAndSkills([{id:'a',skillId:'s'},{id:'b',skillId:'s'}],[{scores:{a:1,b:0}}]);
  const s=result.skillStats[0];assert.equal(s.itemCount,2);assert.equal(s.ratioPercent,50);
  return s;
});
const fixture={status:'assigned',title:'اختبار العينة المحلية',teacherApproved:true,formCount:1,questions:[
  {id:'q1',type:'mcq',stem:'ما ناتج ٥ + ٥؟',points:1,options:[{id:'a',text:'١٠'},{id:'b',text:'١٢'}],answerKey:'a',skillId:'sum'},
  {id:'q2',type:'mcq',stem:'ما ناتج ٤ + ٤؟',points:9,options:[{id:'a',text:'٨'},{id:'b',text:'٧'}],answerKey:'a',skillId:'sum'},
]};
async function submit(exam,n,attempts=1) {
  const student={studentName:'متعلم محلي '+n,studentRef:'s'+n};
  const started=await A.startAssessmentSession(db,exam.shareCode,student,now+1);
  const auth={sessionToken:started._sessionToken};
  const args={...student,clientSubmissionId:'client-'+n,expectedDraftVersion:0,answers:{q1:'a',q2:'a'}};
  const receipts=await Promise.all(Array.from({length:attempts},()=>A.submitAssessmentAttempt(db,exam.shareCode,args,now+30,auth)));
  const recovered=(await A.startAssessmentSession(db,exam.shareCode,student,now+40,auth)).submittedReceipt;
  assert.equal(recovered.finalEarned,10);
  for (const r of receipts) {
    assert.equal(r.submissionId,recovered.submissionId);
    assert.equal(r.finalEarned,recovered.finalEarned);
  }
  return recovered;
}
await check('D02','33 learners x4 concurrent submits, rediscover receipt',async()=>{
  const exam=await A.createSavedAssessment(db,actor,fixture,now);
  const ids=new Set();
  for (let i=0;i<33;i++) ids.add((await submit(exam,i,4)).submissionId);
  const list=await A.listAssessmentSubmissions(db,actor,exam.id);
  assert.equal(ids.size,33);assert.equal(list.totalCount,33);
  assert.equal(list.submissions.filter(s=>s.finalEarned===10).length,33);
  return {requests:132,persisted:list.totalCount,distinctReceipts:ids.size};
});
await check('D03','audited rekey then rollback',async()=>{
  const exam=await A.createSavedAssessment(db,actor,fixture,now);
  await submit(exam,'key');
  const read=async()=> (await A.listAssessmentSubmissions(db,actor,exam.id)).submissions[0].finalEarned;
  const grades=[await read()];
  const correction={questionId:'q1',newAnswerKey:'b',reason:'فحص تصحيح تجريبي محلي'};
  const {previewHash}=await A.rekeyAssessmentQuestion(db,actor,exam.id,{...correction,preview:true},now+50);
  const change=await A.rekeyAssessmentQuestion(db,actor,exam.id,{...correction,previewHash},now+60);
  grades.push(await read());
  await A.rollbackAssessmentRekey(db,actor,exam.id,{rekeyId:change.rekeyId,reason:'التراجع عن الفحص'},now+70);
  grades.push(await read());
  assert.deepEqual(grades,[10,9,10]);
  const history=await A.getAssessmentRekeyHistory(db,actor,exam.id);
  assert.ok(history.rekeyHistory.some(h=>h.reason===correction.reason && h.rolledBack));
  return {grades,auditEntries:history.auditLogs.length,versions:history.assessmentVersion};
});
await check('D07','external unknown question ID refused',async()=>{
  const exam=await A.createSavedAssessment(db,actor,fixture,now);
  const input={assessmentId:exam.id,channel:'test',externalFormId:'synthetic',responseId:'r1',studentId:'new',score:10,maxScore:10,answers:{foreignQuestion:'a'}};
  await assert.rejects(A.ingestExternalResults(db,actor,input,now+100),e=>e.status===422);
  const list=await A.listAssessmentSubmissions(db,actor,exam.id);
  assert.equal(list.totalCount,0); return {submitted:list.totalCount};
});
const director={...actor,schoolId:'test-school',role:'director',teacherId:'synthetic-director'};
await check('D06','private roster denied to aggregate and other school',async()=>{
  const exam=await A.createSavedAssessment(db,actor,fixture,now);
  const recovered=await submit(exam,'SENTINEL_PRIVATE');
  assert.equal(recovered.finalEarned,10);
  await assert.rejects(A.listAssessmentSubmissions(db,{...director,schoolId:null},exam.id),e=>e.status===404);
  const theirs=await A.listAssessmentSubmissions(db,director,exam.id);
  assert.equal(theirs.suppressed,true);
  assert.doesNotMatch(JSON.stringify(theirs),/SENTINEL_PRIVATE|finalEarned|studentRef|studentName|passRate/);
  assert.throws(()=>A.formatAssessmentSubmissionsCsv(theirs),e=>e.status===403);
  await assert.rejects(A.listRecoverableAssessmentSessions(db,director,exam.id),e=>e.status===404);
  const ours=await A.listAssessmentSubmissions(db,actor,exam.id);
  assert.match(A.formatAssessmentSubmissionsCsv(ours),/SENTINEL_PRIVATE/);
  await assert.rejects(A.listAssessmentSubmissions(db,{...director,scopeId:'other'},exam.id),e=>e.status===404);
  return {detectedInControl:true,managerSuppressed:true,noManagerDownload:true,wrongSchool:404};
});
await check('D06','director cannot pull raw Noor rows or private plan',async()=>{
  const d=paste([['الاسم','الدرجة'],['اسم ضابط فردي',14]]);
  const saved=await store(d,'one');
  const read=a=>A.getInterventionSourceSnapshot(db,a,{sourceType:'noor_import',sourceRef:saved.importId});
  await assert.rejects(read(director),e=>e.status===404);
  const source=await read(actor);assert.match(JSON.stringify(source),/اسم ضابط فردي/);
  const bundle=await A.generateConnectedInterventionBundle(db,actor,{...source,operationId:'protect-one'},now);
  assert.doesNotMatch(JSON.stringify(await A.listRemedialPlans(db,director)),/اسم ضابط فردي/);
  assert.match(JSON.stringify(bundle.plan),/اسم ضابط فردي/);
  return {directorRawDenied:true,directorPlanRedacted:true,ownerControl:true};
});
await check('D07','variant shuffle and scoring keyed by identity + version',async()=>{
  const exams=[];
  for(let seed=1;seed<8192;seed+=521){
    const exam=await A.createSavedAssessment(db,actor,{...fixture,questions:fixture.questions.map(q=>({...q,options:[...q.options,{id:'c',text:'٢٠'},{id:'d',text:'٢٢'}]})),formCount:2,blueprint:{seed}},now+seed);
    const [f,g]=exam.forms;
    if (f.items[0].questionId!==g.items[0].questionId && f.items.some(q=>q.options[0].id!==g.items.find(other=>other.questionId===q.questionId).options[0].id)) {
      exams.push(exam);
      break;
    }
  }
  assert.equal(exams.length,1,'fixture needs both shuffles');
  const exam=exams[0], [first,second]=exam.forms;
  const input={assessmentId:exam.id,channel:'test',externalFormId:'synthetic-swap',contentVersionId:exam.id+':v1',maxScore:10};
  const rows=[first,second].map((f,i)=>({responseId:'switch-'+i,formCode:f.formCode,studentId:'p'+i,score:9,
    answers:f.items.map(it=>({questionId:it.questionId,questionVersion:it.questionVersion,response:it.questionId==='q2'?'a':'b'}))}));
  const accepted=await A.ingestExternalResults(db,actor,{...input,rows},now+100);
  assert.equal(accepted.counts.inserted,2);
  const list=await A.listAssessmentSubmissions(db,actor,exam.id);
  assert.deepEqual(list.submissions.map(s=>s.finalEarned),[9,9]);
  assert.equal(list.itemAnalysis.skillStats[0].ratioPercent,90);
  const unknown={...input,...rows[0],responseId:'bad-option',answers:{q1:'z',q2:'a'}};
  await assert.rejects(A.ingestExternalResults(db,actor,unknown,now+200),e=>e.code==='external_unknown_choice');
  const stale={...input,...rows[0],responseId:'stale',contentVersionId:exam.id+':v9'};
  const rejected=await A.ingestExternalResults(db,actor,stale,now+200);
  assert.equal(rejected.counts.inserted,0);assert.equal(rejected.counts.needsHumanMatching,1);
  return {differentOrder:true,differentChoiceOrder:true,scores:[9,9],skill:90,unknownChoiceBlocked:true,staleVersionBlocked:true};
});
await check('D07','pending external essay is not a finalized grade',async()=>{
  const essay={id:'write',type:'essay',stem:'اشرح كيف تتأكد من صحة جمع عددين.',points:3,rubric:[{criterion:'دقة الشرح',max:3}]};
  const exam=await A.createSavedAssessment(db,actor,{...fixture,questions:[fixture.questions[0],essay]},now);
  const input={assessmentId:exam.id,channel:'test',externalFormId:'synthetic-essay',responseId:'essay-a',studentId:'writing',score:4,maxScore:4,answers:{q1:'a',write:'أراجع الجمع بالطرح.'}};
  const imported=await A.ingestExternalResults(db,actor,input,now);
  assert.equal(imported.counts.inserted,1);
  const list=await A.listAssessmentSubmissions(db,actor,exam.id);
  const row=list.submissions[0]; assert.equal(row.finalEarned,null);assert.equal(row.pendingManualCount,1);assert.equal(row.certificateEligible,false);assert.equal(list.gradedSubmissionsCount,0);
  return {grade:null,pending:1,certificateEligible:false};
});
await check('D01','persisted decimal grades reach generated report',async()=>{
  const d=paste([['الاسم','الدرجة'],['س١','٠٫٥٠٤'],['س٢','٠٫٥٠٥'],['س٣','٠٫٥٠٦']],{maxScore:1.01});
  const saved=await store(d,'decimal-plan');
  const source=await A.getInterventionSourceSnapshot(db,actor,{sourceType:'noor_import',sourceRef:saved.importId});
  const bundle=await A.generateConnectedInterventionBundle(db,actor,{...source,operationId:'noor-decimal'},now);
  const metrics=bundle.plan.payload.baseline.metrics;
  assert.equal(metrics.passRatePercent,66.67);
  assert.match(JSON.stringify(bundle.report.sections),/66\.67|٦٦٫٦٧/);
  return {reportPassRate:metrics.passRatePercent};
});
await check('D05','linked intervention with skill and remeasurement date',async()=>{
  const exam=await A.createSavedAssessment(db,actor,fixture,now);
  const input={assessmentId:exam.id,channel:'test',externalFormId:'skills',responseId:'skill-1',studentId:'s',score:1,maxScore:10,answers:{q1:'a',q2:'b'}};
  await A.ingestExternalResults(db,actor,input,now);
  const view=await A.listAssessmentSubmissions(db,actor,exam.id);
  assert.equal(view.itemAnalysis.skillStats[0].itemCount,2);
  const result=await A.generateConnectedInterventionBundle(db,actor,{...view.interventionPayload,operationId:'skill-date',dueDate:'2027-01-15'},now);
  const p=result.plan.payload;assert.equal(p.remeasurementCheck.scheduledDate,'2027-01-15');
  assert.equal(p.verifiedSource.id,exam.id);assert.match(JSON.stringify(p),/"sum"/);
  return {skill:'sum',items:2,source:p.verifiedSource.kind,dueDate:p.remeasurementCheck.scheduledDate};
});
for(const count of [8,300,400,1000]) await check('N06','exact brief pasted fixture '+count,async()=>{
  const raw=Array.from({length:count},(_,i)=>'طالب اختباري'+i+'\t'+(i%21)).join('\n');
  const d=parseNoorTable(raw,{maxScore:20}),key='noor-text:'+raw;
  await store(d,key);
  const retry=await store(d,key);
  const copy=await A.getInterventionSourceSnapshot(db,{...actor},{sourceType:'noor_import',sourceRef:retry.importId});
  assert.equal(copy.cohortSummary.rows.length,count);
  assert.equal(retry.reimport,true);assert.equal(retry.refreshed,false);
  assert.deepEqual(copy.cohortSummary.rows.map(s=>s.score),Array.from({length:count},(_,i)=>i%21));
  return {count,reopened:copy.cohortSummary.rows.length,uncompressedLength:JSON.stringify({students:d.students,combined:d.combined}).length,reused:true};
});
await check('N01/N02/N07','Worker routes direct POST, no live network',async()=>{
  // Node test loader treats bundled CSS/markup as plain source strings.
  const {registerHooks}=await import('node:module');
  const {readFileSync}=await import('node:fs');
  const hooks=registerHooks({load(url,context,next) {
    if (/\.(css|svg|html)($|\?)|\?raw$/.test(url))
      return {shortCircuit:true,format:'module',source:'export default '+JSON.stringify(readFileSync(new URL(url),'utf8'))};
    return next(url,context);
  }});
  try {
    const {routeWisaa}=await import('../cloudflare/published81/wisaa/wisaa-api.js');
    const post=async (route,body)=>{
      const req=new Request('http://127.0.0.1/api/wisaa/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      const res=await routeWisaa(req,{},{});assert.equal(res.status,200);
      assert.equal(res.headers.get('cache-control'),'no-store');
      return res.json();
    };
    const workbook=rows=>post('import/noor',{maxScore:20,fileBase64:Buffer.from(book([[rows]])).toString('base64')});
    const pasted=rawText=>post('analyze/noor-text',{rawText,maxScore:1.01});
    assert.equal((await workbook(basic)).combined.stats.mean,16.5);
    assert.equal((await workbook([['الاسم','الدرجة','الدرجة'],['مها',6,15]])).mappingRequired,true);
    assert.equal((await pasted('الاسم,الدرجة\nس١,٠٫٥٠٤\nس٢,٠٫٥٠٥\nس٣,٠٫٥٠٦')).combined.stats.passCount,2);
    return {mean:16.5,mappingRequired:true,passCount:2,cache:'no-store'};
  } finally {hooks.deregister();}
});
const summary={runtime:process.version,environment:useD1?'Miniflare disposable D1 isolated, local schema, no provider or browser':'Isolated SQLite in memory with D1 adapter and local schema, no provider or browser',pass:tests.filter(t=>t.ok).length,tests};
console.log(JSON.stringify(summary,null,2));sql.close();if(emulator) await emulator.dispose();
if (summary.pass!==tests.length) process.exitCode=1;
