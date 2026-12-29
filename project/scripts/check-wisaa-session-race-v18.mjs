// Synthetic local D1 sessions. No live accounts, hosted site or deployment.
import assert from 'node:assert/strict';
import {Miniflare} from 'miniflare';
import {wisaaPlatformStatements,wisaaCompleteStatements,wisaaLifecycleStatements,wisaaCurrentStatements} from './generate-review81-schema.mjs';
import {createSavedAssessment,startAssessmentSession,saveAssessmentDraft,submitAssessmentAttempt,listAssessmentSubmissions,formatAssessmentSubmissionsCsv,recordPaperOrRosterSubmission,getAssessmentByShareCode,updateAssessmentShareState} from '../cloudflare/published81/wisaa/wisaa-assessments.mjs';

const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("local")}}',compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},d1Databases:{DB:'session-race-v18'},d1Persist:false,outboundService:async()=>new Response('blocked',{status:503})});
try {
  const db=await mf.getD1Database('DB');
  for(const group of [wisaaPlatformStatements,wisaaCompleteStatements,wisaaLifecycleStatements,wisaaCurrentStatements]) {
    for(const sql of await group()) await db.prepare(sql).run();
  }
  const owner={scopeId:'synthetic-teacher',teacherId:'synthetic-teacher',role:'teacher'};
  const now=Date.now();
  const input={status:'assigned',title:'اختبار جلسة محلية',teacherApproved:true,formCount:1,questions:[
    {id:'q1',type:'mcq',stem:'ما ناتج ٥ + ٥؟',points:2,options:[{id:'a',text:'١٠'},{id:'b',text:'١٢'}],answerKey:'a'},
    {id:'q2',type:'mcq',stem:'ما ناتج ٤ + ٤؟',points:3,options:[{id:'a',text:'٨'},{id:'b',text:'٧'}],answerKey:'a'},
  ]};
  const {id,shareCode}=await createSavedAssessment(db,owner,input,now);
  const student={studentName:'متعلم محلي',studentRef:'s1'};
  const started=await startAssessmentSession(db,shareCode,student,now+1);
  const auth={sessionToken:started._sessionToken};
  const resume=()=>startAssessmentSession(db,shareCode,student,now+20,auth);
  const write=(version,answers,forceOverwrite=false)=>saveAssessmentDraft(db,shareCode,{...student,answers,deviceId:'duplicated-tab',expectedDraftVersion:version,forceOverwrite},now+3,auth);
  const results=await Promise.all([write(0,{q1:'a'}),write(0,{q1:'b'})]);
  const saved=results.filter(v=>v.saved);
  const conflicts=results.filter(v=>v.conflict);
  assert.equal(saved.length,1);
  assert.equal(conflicts.length,1);
  assert.equal(saved[0].draftVersion,1);
  assert.equal(conflicts[0].serverDraftVersion,1);
  const resumed=await resume();
  assert.deepEqual(resumed.lastDraft.answers,conflicts[0].serverDraft.answers);
  assert.equal(started.endsAt,resumed.endsAt);
  assert.equal((await write(1,{q1:'a',q2:null})).draftVersion,2);
  assert.equal((await write(1,{q1:'b'},true)).conflict,true);
  assert.deepEqual((await resume()).lastDraft.answers,{q1:'a',q2:null});
  await assert.rejects(write(-1,{}),e=>e.code==='invalid_draft_version');
  const submit=(version,clientSubmissionId)=>submitAssessmentAttempt(db,shareCode,{...student,clientSubmissionId,expectedDraftVersion:version,answers:{q1:'a',q2:'a'}},now+30,auth);
  await assert.rejects(submit(1,'stale-client'),e=>e.status===409 && e.code==='draft_version_conflict');
  const clicks=await Promise.all([submit(2,'confirmed-1'),submit(2,'confirmed-2')]);
  assert.equal(clicks[0].submissionId,clicks[1].submissionId);
  assert.equal(clicks.filter(c=>c.replayed).length,1);
  const replay=await submit(2,'confirmed-1');
  assert.equal(replay.submissionId,clicks[0].submissionId);
  assert.equal((await resume()).submittedReceipt.submissionId,replay.submissionId);
  await assert.rejects(write(2,{q2:'a'}),e=>e.code==='session_already_submitted');
  const list=await listAssessmentSubmissions(db,owner,id);
  assert.equal(list.totalCount,1);
  const rows=formatAssessmentSubmissionsCsv(list).split('\r\n');
  assert.equal(rows.length,2);
  assert.equal(Number(rows[1].split(',')[5]),list.submissions[0].finalEarned);
  assert.equal(Number(rows[1].split(',')[7]),5);
  await updateAssessmentShareState(db,owner,id,{action:'revoke'},now+40);
  const revoked=e=>e.code==='share_link_revoked' && e.status===410;
  await assert.rejects(startAssessmentSession(db,shareCode,student,now+50,auth),revoked);
  await assert.rejects(submitAssessmentAttempt(db,shareCode,{...student,answers:{}},now+50,auth),revoked);
  const repeat=await createSavedAssessment(db,owner,{...input,policy:{allowRepeats:true}},now+60);
  const r=await startAssessmentSession(db,repeat.shareCode,student,now+61);
  const post=clientSubmissionId=>submitAssessmentAttempt(db,repeat.shareCode,{...student,answers:{q1:'b',q2:'a'},clientSubmissionId},now+62,{sessionToken:r._sessionToken});
  const retries=await Promise.all([post('same-repeat-id'),post('same-repeat-id')]);
  assert.equal(retries[0].submissionId,retries[1].submissionId);
  assert.equal((await listAssessmentSubmissions(db,owner,repeat.id)).totalCount,1);
  assert.notEqual((await post('distinct-repeat-id')).submissionId,retries[0].submissionId);
  assert.equal((await listAssessmentSubmissions(db,owner,repeat.id)).totalCount,2);
  // Distinguish absence from an earned zero in the aggregate, individual
  // reports, CSV and cursor pages, using two disjoint classroom identities.
  const exercise=await createSavedAssessment(db,owner,{...input,questions:input.questions.map((q,i)=>({...q,points:[14,6][i]}))},now+100);
  const other={scopeId:'class-b',teacherId:'teacher-b',role:'teacher'};
  await assert.rejects(listAssessmentSubmissions(db,other,exercise.id),e=>e.status===404);
  const otherExam=await createSavedAssessment(db,other,input,now+101);
  for(const [i,answers] of [{q1:'b',q2:'b'},{q1:'a',q2:'b'},{q1:'a',q2:'a'}].entries()){
    const person={studentName:'تجربة '+(i+1),studentRef:'s'+i};
    const start=await startAssessmentSession(db,exercise.shareCode,person,now+101+i);
    const result=await submitAssessmentAttempt(db,exercise.shareCode,{...person,answers,clientSubmissionId:'classA-'+i},now+110+i,{sessionToken:start._sessionToken});
    assert.equal(result.earned,[0,14,20][i]);
  }
  await recordPaperOrRosterSubmission(db,owner,exercise.id,{studentName:'متغيب محلي',attendanceStatus:'absent',studentRef:'missing'},now+117);
  assert.equal((await listAssessmentSubmissions(db,other,otherExam.id)).totalCount,0);
  const full=await listAssessmentSubmissions(db,owner,exercise.id);
  assert.equal(full.totalCount,4);assert.equal(full.gradedSubmissionsCount,3);
  assert.equal(full.absentCount,1);assert.equal(full.cohortSummary.counts.absent,1);
  assert.equal(full.cohortSummary.stats.totalEarned,34);
  assert.equal(full.cohortSummary.stats.totalPossible,60);
  assert.equal(full.cohortSummary.stats.median,14);
  const csv=formatAssessmentSubmissionsCsv(full).split('\r\n').slice(1).map(line=>line.split(','));
  assert.equal(csv.length,4);
  assert.equal(csv.find(r=>r[2]==='missing')[5],'');
  assert.deepEqual(csv.filter(r=>r[2]!=='missing').map(r=>+r[5]).sort((a,b)=>a-b),[0,14,20]);
  const first=await listAssessmentSubmissions(db,owner,exercise.id,{limit:2});
  const second=await listAssessmentSubmissions(db,owner,exercise.id,{limit:2,cursor:first.nextCursor});
  assert.ok(first.hasMore && !second.hasMore);
  assert.equal(new Set([...first.submissions,...second.submissions].map(s=>s.id)).size,4);
  assert.deepEqual(second.cohortSummary,full.cohortSummary);
  const expiry=now+10000;
  await updateAssessmentShareState(db,owner,exercise.id,{expiresAt:expiry},now+300);
  const active=await startAssessmentSession(db,exercise.shareCode,{studentName:'طالب جديد',studentRef:'u4'},expiry-500);
  await getAssessmentByShareCode(db,exercise.shareCode,{now:expiry-1,sessionToken:active._sessionToken});
  await assert.rejects(getAssessmentByShareCode(db,exercise.shareCode,{now:expiry+1}),e=>e.code==='share_link_expired'&&e.status===410);
  await assert.rejects(startAssessmentSession(db,exercise.shareCode,student,expiry+1),e=>e.code==='share_link_expired'&&e.status===410);
  console.log(JSON.stringify({ok:true,expired:true,distinctClassrooms:2,counts:full.cohortSummary.counts,stats:full.cohortSummary.stats,database:'ephemeral D1',concurrentDraftWrites:2,acceptedDraftWrites:1,normalSubmissions:1,repeatSubmissions:2,shareRevoked:true,csvMatches:true}));
} finally { await mf.dispose(); }
