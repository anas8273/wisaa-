import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {parse} from 'acorn';
import {Miniflare} from 'miniflare';
import {questionSignature} from '../cloudflare/published81/independent-reassessment.js';
import {routeReportAssistant} from '../cloudflare/published81/report-assistant-api.js';

const root=path.resolve(import.meta.dirname,'..');
const worker=path.join(root,'.sites-runtime/public81-draft-build/canonical-worker.js');
const assets=path.join(root,'dist/client/__review81_static__');
const output=path.resolve(process.argv[2]||'.sites-runtime/report-assistant.json');
const source=path.join(root,'cloudflare/published81');
const origin='https://report-assistant.example.test';
const base='/api/classroom';
const sha=value=>createHash('sha256').update(value).digest('hex');
const random=length=>randomBytes(length).toString('hex');
const checks=[];
const mf=new Miniflare({
 modules:true,scriptPath:worker,compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},
 d1Databases:{DB:'report-assistant-isolated'},
 bindings:{CLASSROOM_ENABLED:'1',CLASSROOM_ORIGIN:origin,GOOGLE_CLIENT_ID:'fixture-only',GOOGLE_CLIENT_SECRET:'fixture-only',CLASSROOM_ADMIN_EMAIL:'admin@example.test'},
 serviceBindings:{ASSETS:async request=>{
  const name=new URL(request.url).pathname;
  const candidate=name.endsWith('/')?name+'index.html':path.extname(name)?name:name+'.html';
  const file=path.resolve(assets,'.'+candidate);
  if(!file.startsWith(assets+path.sep))return new Response(null,{status:404});
  try{return new Response(await fs.readFile(file),{headers:{'Content-Type':file.endsWith('.html')?'text/html':'text/plain'}});}
  catch(error){if(error.code!=='ENOENT')throw error;return new Response(null,{status:404});}
 }},outboundService:async()=>{throw Error('Unexpected outbound request');},
});
const db=await mf.getD1Database('DB');

async function req(route,{who,data,csrf=who?.csrf,method=data===undefined?'GET':'POST',from=origin,contentType='application/json'}={}){
 const response=await mf.dispatchFetch(origin+route,{method,redirect:'manual',
  headers:{Origin:from,'Sec-Fetch-Site':from===origin?'same-origin':'cross-site',...(who?{Cookie:who.cookie}:{}),
   ...(csrf?{'X-CSRF-Token':csrf}:{}),...(data===undefined?{}:{'Content-Type':contentType})},
  ...(data===undefined?{}:{body:typeof data==='string'?data:JSON.stringify(data)}),
 });
 return {status:response.status,headers:response.headers,
  body:response.headers.get('content-type')?.includes('application/json')?await response.json():await response.text()};
}
async function expect(promise,status=200,code){
 const result=await promise;
 assert.equal(result.status,status,JSON.stringify(result.body).slice(0,900));
 if(code)assert.equal(result.body.error,code);
 return result;
}
async function account(active=true){
 const id=random(16),token=random(32),csrf=random(16),email=id+'@example.test',now=Date.now();
 await db.batch([
  db.prepare('INSERT INTO classroom_teachers (id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)').bind(id,id,email,'معلم تجريبي','مدرسة معزولة',now),
  db.prepare('INSERT INTO classroom_sessions(token_hash,teacher_id,csrf,expires_at) VALUES(?,?,?,?)').bind(sha(token),id,csrf,now+3600000),
  ...(active?[db.prepare('INSERT INTO classroom_access(email,expires_at,granted_by,updated_at) VALUES(?,?,?,?)').bind(email,now+3600000,id,now)]:[]),
 ]);
 return {id,email,csrf,cookie:'__Host-nafs_teacher='+token};
}
async function join(assignment,identity){
 const shareCode=assignment.url.split('/').at(-1);
 const {body,headers}=await expect(req(base+'/join',{data:{shareCode,...identity}}));
 const cookie=headers.getSetCookie().find(value=>value.startsWith('__Host-nafs_student=')).split(';')[0];
 return {cookie,csrf:body.csrf,id:body.student.id};
}
const joinNamed=(assignment,name)=>join(assignment,{name,attemptToken:random(32)});
const counts=async()=>Object.fromEntries(await Promise.all(['classroom_assignments','classroom_students','classroom_followups'].map(async table=>
 [table,(await db.prepare('SELECT count(*) AS count FROM '+table).first()).count])));

try{
 const rows=JSON.parse(await fs.readFile(path.join(source,'schema-metadata.json'),'utf8')).result[0].results;
 for(const type of ['table','index','trigger']){
  for(const row of rows.filter(row=>row.type===type&&row.sql&&!row.name.startsWith('sqlite_')))await db.prepare(row.sql).run();
 }
 const migration=await fs.readFile(path.join(source,'public82-content.sql'),'utf8');
 for(const sql of migration.split('--> statement-breakpoint').filter(part=>part.trim()))await db.prepare(sql).run();
 const [owner,other,inactive]=await Promise.all([account(),account(),account(false)]);
 const catalog=(await expect(req(base+'/catalog?grade=g3&subject=math',{who:owner}))).body;
 const first=catalog.questions[0];
 const sourcePayload=()=>({requestId:random(16),title:'تقييم العمليات الحسابية',className:'الثالث أ',
  grade:'g3',subject:'math',kind:'test',questionIds:[first.id],activities:[],students:[],joinMode:'name',dueAt:null});
 const assignment=(await expect(req(base+'/assignments',{who:owner,data:sourcePayload()}),201)).body;
 const route=base+'/assignments/'+assignment.id;
 const assistant=route+'/report-assistant';
 const preview=(prompt,who=owner,overrides={})=>req(assistant,{who,data:{prompt},...overrides});
 const fullPrompt='لخص نتائج الفصل وجهز خطة علاج واختبار متابعة';
 const classroom=(await expect(req('/classroom'))).body;
 assert.match(classroom,/\/report-assistant\.js\?v=\d+/);
 assert.match(classroom,/\/report-assistant\.css\?v=\d+/);
 for(const asset of ['/report-assistant.js','/classroom.js'])parse((await expect(req(asset))).body,{ecmaVersion:'latest'});
 await expect(preview(fullPrompt,null),401,'login_required');
 await expect(preview(fullPrompt,owner,{from:'https://another.example.test'}),403,'origin_rejected');
 await expect(preview(fullPrompt,owner,{csrf:'wrong'}),403,'csrf_rejected');
 await expect(preview(fullPrompt,owner,{data:'{'}),400,'invalid_json');
 await expect(preview(fullPrompt,owner,{data:{prompt:'س'.repeat(401)}}),400,'invalid_prompt');
 await expect(preview(fullPrompt,owner,{data:{prompt:'س'.repeat(2100)}}),413,'request_too_large');
 const forbidden=await preview(fullPrompt,other);
 assert([403,404].includes(forbidden.status));
 assert.doesNotMatch(JSON.stringify(forbidden.body),/تقييم العمليات|الثالث أ/);
 const expired=await preview(fullPrompt,inactive);
 assert([403,404].includes(expired.status));
 checks.push('Built Arabic page references parsed client; guest, cross-origin, wrong CSRF, invalid JSON, large input and foreign teacher are blocked.');

 const before=await counts();
 const empty=(await expect(preview(fullPrompt))).body;
 assert.equal(empty.draft,null);
 assert.deepEqual(await counts(),before);
 const detail=(await expect(req(route,{who:owner}))).body;
 const [wrong,right,pending,omitted]=await Promise.all([
  joinNamed(assignment,'طالب اصطناعي متعثر'),joinNamed(assignment,'طالب اصطناعي مجيب'),
  joinNamed(assignment,'طالب اصطناعي معلق'),joinNamed(assignment,'طالب اصطناعي متروك'),
 ]);
 const submit=(who,answers)=>expect(req(base+'/student/submit',{who,data:{answers}}));
 await submit(wrong,{[first.id]:{choice:(detail.questions[0].correct+1)%4}});
 await submit(right,{[first.id]:{choice:detail.questions[0].correct}});
 await expect(req(base+'/student/submit',{who:omitted,data:{answers:{}}}),400,'answers_incomplete');
 // Older stored submissions can contain a blank although new ones require all answers.
 await db.prepare('INSERT INTO classroom_submissions(student_id,answers,score,total,assisted,submitted_at) VALUES(?,?,0,1,0,?)')
  .bind(omitted.id,JSON.stringify({[first.id]:{choice:null,assisted:false}}),Date.now()).run();
 const priorPreview=await counts();
 const {body:response,headers}=await expect(preview(fullPrompt));
 assert.match(headers.get('cache-control'),/private, no-store/);
 const {summary,plan,draft}=response;
 assert(summary&&plan&&draft);
 assert.equal(response.intent,'combined');
 assert.equal(summary.submittedCount,3);
 assert.equal(summary.rosterCount,4);
 assert.equal(summary.weakestSkill.correctCount,1);
 assert.equal(summary.weakestSkill.attemptCount,3);
 assert.equal(summary.weakestSkill.percent,33.3);
 assert.equal(plan.skillLabel,summary.weakestSkill.label);
 assert(plan.steps.length>1);
 const reportOnly=(await expect(preview('لخص نتائج الاختبار'))).body;
 assert.equal(reportOnly.intent,'report');
 assert.deepEqual(reportOnly.summary,summary);
 assert.equal(reportOnly.draft,null);
 const reportAndPlan=(await expect(preview('لخص النتائج وجهز خطة علاج'))).body;
 assert(reportAndPlan.summary&&reportAndPlan.plan);
 assert.equal(reportAndPlan.draft,null);
 const detailWithSubmissions=(await expect(req(route,{who:owner}))).body;
 const support=(await expect(req(route+'/remediation',{who:owner}))).body;
 const changedDuringPreview=await routeReportAssistant(new Request(origin+assistant,{
  method:'POST',headers:{Cookie:owner.cookie,Origin:origin,'X-CSRF-Token':owner.csrf,'Content-Type':'application/json'},
  body:JSON.stringify({prompt:'جهز خطة علاج'}),
 }),{CLASSROOM_ORIGIN:origin},{},{previous:{fetch(internal){
  switch(new URL(internal.url).pathname){
   case base+'/me':return Response.json({teacher:{id:owner.id,active:true},csrf:owner.csrf});
   case route:return Response.json(detailWithSubmissions);
   case route+'/remediation':return Response.json({...support,summary:{...support.summary,submitted:4}});
   default:throw Error('Unexpected internal route');
  }
 }}});
 assert.equal(changedDuringPreview.status,409);
 assert.deepEqual(await changedDuringPreview.json(),{error:'draft_stale'});
 const unrelated=(await expect(preview('أرسل أسماء الطلاب والتقرير'))).body;
 assert.equal(unrelated.intent,'unsupported');
 assert.equal(unrelated.summary,null);
 const independent=(await expect(req(route+'/remediation?stage=check',{who:owner}))).body;
 assert(independent.eligible);
 assert.deepEqual(draft.questionIds,independent.questionIds);
 const excluded=new Set([...detail.questions,...support.worksheet.questions].map(q=>questionSignature(q,'g3','math')));
 assert(independent.worksheet.questions.every(q=>!excluded.has(questionSignature(q,'g3','math'))));
 const serialized=JSON.stringify(response);
 for(const student of [wrong,right,pending,omitted])assert(!serialized.includes(student.id));
 assert.doesNotMatch(serialized,/طالب اصطناعي|"answers"|"correct":|"code":/);
 assert.deepEqual(await counts(),priorPreview);
 checks.push('Actual submitted, legacy omitted and pending work is used. Draft excludes initial/support task signatures, exposes no student identifiers or answer keys and writes nothing. A changed roster snapshot is rejected.');

 const followup={...sourcePayload(),questionIds:draft.questionIds,joinMode:'code',students:independent.targetStudents.map(s=>s.name),
  remediation:{sourceAssignmentId:assignment.id,stage:'check',targetRevision:draft.targetRevision}};
 assert.match(draft.targetRevision,/^[a-f0-9]{64}$/);
 const stale=await req(base+'/assignments',{who:owner,data:{...followup,remediation:{...followup.remediation,targetRevision:'a'.repeat(64)}}});
 assert([400,409].includes(stale.status));
 assert.deepEqual(await counts(),priorPreview);
 const created=(await expect(req(base+'/assignments',{who:owner,data:followup}),201)).body;
 const retry=(await expect(req(base+'/assignments',{who:owner,data:followup}))).body;
 assert.equal(retry.id,created.id);
 assert.equal(created.roster.length,independent.targetStudents.length);
 assert(created.roster.every(entry=>entry.name!=='طالب اصطناعي معلق'&&entry.name!=='طالب اصطناعي مجيب'));
 const nextDetail=(await expect(req(base+'/assignments/'+created.id,{who:owner}))).body;
 assert(nextDetail.independence.verified);
 const followupStudent=await join(created,{code:created.roster.find(entry=>entry.name==='طالب اصطناعي متعثر').code});
 await submit(followupStudent,Object.fromEntries(nextDetail.questions.map(q=>[q.id,{choice:q.correct}])));
 const compare=(await expect(req(route+'/followups',{who:owner}))).body.followups.find(row=>row.id===created.id).comparison;
 assert.equal(compare.independentCheck,true);
 assert.equal(compare.beforePercent,0);
 assert.equal(compare.afterPercent,100);
 assert.equal(compare.repeatedQuestionCount,0);
 assert.equal(compare.outsideChainVerified,false);
 const next=(await expect(preview(fullPrompt))).body;
 if(next.draft)assert(next.draft.questionIds.every(id=>!draft.questionIds.includes(id)));
 checks.push('Server rejects a stale preview. An approved draft issues a linked assignment once, preserves targeted code roster and records a scored matched-learner comparison without repeats.');

 const trial=(await expect(req(base+'/assignments',{who:inactive,data:sourcePayload()}),201)).body;
 const trialStudent=await joinNamed(trial,'طالب تجربة مجانية');
 await submit(trialStudent,{[first.id]:{choice:(detail.questions[0].correct+1)%4}});
 const trialAssistant=base+'/assignments/'+trial.id+'/report-assistant';
 const trialView=(await expect(req(trialAssistant,{who:inactive,data:{prompt:fullPrompt}}))).body;
 assert.equal(trialView.summary.submittedCount,1);
 assert(trialView.plan);
 assert.equal(trialView.draft,null);
 assert.match(trialView.message,/اشتراك/);
 await expect(req(base+'/assignments',{who:inactive,data:{...followup,requestId:random(16),
  remediation:{...followup.remediation,sourceAssignmentId:trial.id}}}),403);
 checks.push('An inactive teacher keeps the report and treatment for their own trial, while a linked follow-up requires active entitlement.');

 const scopedOwner=await account();
 const placeValue=catalog.questions.find(q=>q.id==='test-g3-math-21');
 const numberWords=catalog.questions.find(q=>q.id==='test-g3-math-22');
 const skillId=JSON.stringify([numberWords.group,numberWords.skill]);
 const otherSkillId=JSON.stringify([placeValue.group,placeValue.skill]);
 const scopedSource=(await expect(req(base+'/assignments',{who:scopedOwner,data:{...sourcePayload(),
  questionIds:[placeValue.id,numberWords.id],
 }}),201)).body;
 const scopedPath=base+'/assignments/'+scopedSource.id;
 const sourceQuestions=(await expect(req(scopedPath,{who:scopedOwner}))).body.questions;
 const scopedLearners=[];
 for(const [index,choices] of [[false,false],[false,true],[false,true],[true,false],[true,true]].entries()){
  const learner=await joinNamed(scopedSource,'متعلم معزول '+(index+1));
  const answers=Object.fromEntries(sourceQuestions.map((q,i)=>[q.id,{choice:choices[i]?q.correct:(q.correct+1)%4}]));
  scopedLearners.push({learner,answers});
  if(index<4)await submit(learner,answers);
 }
 const scopedPreview=(value=skillId,who=scopedOwner)=>req(scopedPath+'/report-assistant',{who,data:{prompt:fullPrompt,skillId:value}});
 const loadStage=(stage,scope=skillId)=>req(scopedPath+'/remediation?stage='+stage+'&skillId='+encodeURIComponent(scope),{who:scopedOwner});
 const previewCounts=await counts();
 await expect(scopedPreview(' ["a","b"]'),400,'invalid_report_skill');
 await expect(scopedPreview(JSON.stringify(['معرف','غير موجود'])),404,'report_skill_not_found');
 await expect(scopedPreview(skillId,other),404,'assignment_not_found');
 await expect(loadStage('check',''),400,'invalid_report_skill');
 const selected=(await expect(scopedPreview())).body;
 assert.equal(selected.summary.weakestSkill.key,otherSkillId);
 assert.deepEqual(selected.summary.skills.map(s=>[s.key,s.correctCount,s.attemptCount,s.affectedCount]),[
  [otherSkillId,1,4,3],[skillId,2,4,2],
 ]);
 assert.equal(selected.summary.selectedSkill.key,skillId);
 assert.equal(selected.plan.skillLabel,numberWords.skill);
 assert.equal(selected.plan.affectedCount,2);
 assert.deepEqual(selected.draft.skills,[numberWords.skill]);
 assert.equal(selected.draft.skillId,skillId);
 assert.equal(selected.draft.targetCount,2);
 assert.ok(selected.draft.questionCount>=1);
 if(selected.draft.questionCount===1){
  assert.equal(selected.reasonCode,'single_independent_question');
  assert.match(selected.message,/سؤال بديل واحد/);
 } else {
  const scopedDetail=(await expect(req(scopedPath,{who:scopedOwner}))).body;
  const scopedCheckOne=(await expect(loadStage('check'))).body;
  const oneQuestionPreview=await routeReportAssistant(new Request(origin+scopedPath+'/report-assistant',{
   method:'POST',headers:{Cookie:scopedOwner.cookie,Origin:origin,'X-CSRF-Token':scopedOwner.csrf,'Content-Type':'application/json'},
   body:JSON.stringify({prompt:fullPrompt,skillId}),
  }),{CLASSROOM_ORIGIN:origin},{},{previous:{fetch(internal){
   const u=new URL(internal.url);
   if(u.pathname===base+'/me')return Response.json({teacher:{id:scopedOwner.id,active:true},csrf:scopedOwner.csrf});
   if(u.pathname===scopedPath)return Response.json(scopedDetail);
   if(u.pathname===scopedPath+'/remediation'&&u.searchParams.get('stage')==='check')
    return Response.json({...scopedCheckOne,questionIds:scopedCheckOne.questionIds.slice(0,1),worksheet:{...scopedCheckOne.worksheet,questions:scopedCheckOne.worksheet.questions.slice(0,1)}});
   if(u.pathname===scopedPath+'/remediation')return Response.json(scopedCheckOne);
   throw Error('Unexpected internal route: '+u.pathname);
  }}});
  assert.equal(oneQuestionPreview.status,200);
  const oneBody=await oneQuestionPreview.json();
  assert.equal(oneBody.draft.questionCount,1);
  assert.equal(oneBody.reasonCode,'single_independent_question');
  assert.match(oneBody.message,/سؤال بديل واحد/);
 }
 const scopeSupport=(await expect(loadStage('support'))).body;
 const scopeCheck=(await expect(loadStage('check'))).body;
 assert.deepEqual(scopeSupport.targetStudents.map(row=>row.id),[scopedLearners[0].learner.id,scopedLearners[3].learner.id]);
 assert.deepEqual(scopeCheck.targetStudents,scopeSupport.targetStudents);
 assert(scopeSupport.worksheet.questions.every(q=>q.skill===numberWords.skill));
 assert(scopeCheck.worksheet.questions.every(q=>q.skill===numberWords.skill));
 assert.deepEqual(scopeCheck.questionIds,selected.draft.questionIds);
 assert.equal(scopeCheck.independence.skillId,skillId);
 assert.equal(scopeCheck.targetRevision,selected.draft.targetRevision);
 assert.notEqual(scopeSupport.targetRevision,scopeCheck.targetRevision);
 const knownSignatures=new Set([...sourceQuestions,...scopeSupport.worksheet.questions].map(q=>questionSignature(q,'g3','math')));
 assert(scopeCheck.worksheet.questions.every(q=>!knownSignatures.has(questionSignature(q,'g3','math'))));
 const scopedJson=JSON.stringify(selected);
 for(const {learner} of scopedLearners)assert(!scopedJson.includes(learner.id));
 assert.doesNotMatch(scopedJson,/"correct":|متعلم معزول/);
 assert.deepEqual(await counts(),previewCounts);

 const scopedPayload=(plan,stage)=>({
  ...sourcePayload(),title:plan.title,kind:stage==='support'?'practice':'test',questionIds:plan.questionIds,
  activities:plan.activities.map(({id,mode})=>({id,mode})),
  joinMode:'code',students:plan.targetStudents.map(s=>s.name),
  remediation:{sourceAssignmentId:scopedSource.id,stage,skillId,targetRevision:plan.targetRevision},
 });
 const issueScoped=data=>req(base+'/assignments',{who:scopedOwner,data});
 const supportRequest=scopedPayload(scopeSupport,'support');
 const checkRequest=scopedPayload(scopeCheck,'check');
 await expect(issueScoped({...supportRequest,remediation:{sourceAssignmentId:scopedSource.id,stage:'support',skillId}}),400,'invalid_remediation');
 await expect(issueScoped({...checkRequest,remediation:{...checkRequest.remediation,skillId:otherSkillId}}),409,'draft_stale');
 await expect(issueScoped({...checkRequest,remediation:{...checkRequest.remediation,targetRevision:scopeSupport.targetRevision}}),409,'draft_stale');
 await expect(issueScoped({...checkRequest,questionIds:[placeValue.id]}),409,'draft_stale');
 await expect(issueScoped({...checkRequest,students:[...checkRequest.students,'متعلم معزول 2']}),400,'invalid_remediation');
 const wrongSupportActivities=supportRequest.activities.length
  ? []
  : [{id:catalog.activities[0].id,mode:catalog.activities[0].modes[0]}];
 await expect(issueScoped({...supportRequest,activities:wrongSupportActivities}),409,'draft_stale');
 await submit(scopedLearners[4].learner,scopedLearners[4].answers);
 await expect(issueScoped(supportRequest),409,'draft_stale');
 await expect(issueScoped(checkRequest),409,'draft_stale');
 assert.deepEqual(await counts(),previewCounts);

 const updatedSupport=(await expect(loadStage('support'))).body;
 const readySupport=scopedPayload(updatedSupport,'support');
 const issuedSupport=(await expect(issueScoped(readySupport),201)).body;
 assert.equal((await expect(issueScoped(readySupport))).body.id,issuedSupport.id);
 assert.equal(issuedSupport.roster.length,2);
 const supportDetail=(await expect(req(base+'/assignments/'+issuedSupport.id,{who:scopedOwner}))).body;
 assert.equal(supportDetail.remediationSkillId,skillId);
 const learnerTakingSupport=await join(issuedSupport,{code:issuedSupport.roster[0].code});
 const supportAnswers=Object.fromEntries(supportDetail.questions.map(q=>[q.id,{choice:q.correct,assisted:true}]));
 assert.deepEqual(supportDetail.activities.map(({id,mode})=>({id,mode})),readySupport.activities);
 if(supportDetail.activities.length){
  await expect(req(base+'/student/submit',{who:learnerTakingSupport,data:{answers:supportAnswers}}),400,'activities_incomplete');
  for(const {id,mode} of supportDetail.activities){
   await expect(req(base+'/student/activity',{who:learnerTakingSupport,data:{id,mode,assisted:true}}));
  }
 }
 await submit(learnerTakingSupport,supportAnswers);
 const latestCheck=(await expect(loadStage('check'))).body;
 const readyCheck=scopedPayload(latestCheck,'check');
 const issuedCheck=(await expect(issueScoped(readyCheck),201)).body;
 assert.equal((await expect(issueScoped(readyCheck))).body.id,issuedCheck.id);
 assert.equal(issuedCheck.roster.length,2);
 const checkedDetail=(await expect(req(base+'/assignments/'+issuedCheck.id,{who:scopedOwner}))).body;
 assert.equal(checkedDetail.independence.skillId,skillId);
 const checkedStudent=await join(issuedCheck,{code:issuedCheck.roster[0].code});
 await submit(checkedStudent,Object.fromEntries(checkedDetail.questions.map(q=>[q.id,{choice:q.correct}])));
 const followupsQuery='/followups?skillId='+encodeURIComponent(skillId);
 const scopedHistory=(await expect(req(scopedPath+followupsQuery,{who:scopedOwner}))).body;
 assert.equal(scopedHistory.skillId,skillId);
 assert.equal(scopedHistory.total,2);
 assert(scopedHistory.followups.every(row=>row.skillId===skillId));
 const supportRecord=scopedHistory.followups.find(row=>row.id===issuedSupport.id);
 assert.equal(supportRecord.stage,'support');
 assert.equal(supportRecord.students,2);
 assert.equal(supportRecord.submitted,1);
 const checkRecord=scopedHistory.followups.find(row=>row.id===issuedCheck.id);
 assert.equal(checkRecord.comparison.independentCheck,true);
 assert.equal(checkRecord.comparison.commonSkillCount,1);
 assert.equal(checkRecord.comparison.matchedCount,1);
 assert.equal(checkRecord.comparison.beforePercent,0);
 assert.equal(checkRecord.comparison.afterPercent,100);
 const otherHistory=(await expect(req(scopedPath+'/followups?skillId='+encodeURIComponent(otherSkillId),{who:scopedOwner}))).body;
 assert.equal(otherHistory.total,0);
 await expect(req(scopedPath+followupsQuery+'&student='+scopedLearners[0].learner.id,{who:scopedOwner}),400,'invalid_report_skill');
 await expect(req(scopedPath+followupsQuery,{who:other}),404,'assignment_not_found');
 let exhausted=(await expect(scopedPreview())).body;
 const usedCheckIds=new Set(latestCheck.questionIds);
 for(let guard=0; exhausted.draft && guard<10; guard++){
  const rem=(await expect(loadStage('check'))).body;
  assert(rem.questionIds.every(id=>!usedCheckIds.has(id)),'Follow-up check must never repeat prior check questions');
  rem.questionIds.forEach(id=>usedCheckIds.add(id));
  await expect(issueScoped(scopedPayload(rem,'check')),201);
  exhausted=(await expect(scopedPreview())).body;
 }
 assert.equal(exhausted.plan.skillLabel,numberWords.skill);
 assert.equal(exhausted.draft,null);
 assert.equal(exhausted.reasonCode,'independent_questions_exhausted');
 checks.push('Actual two-skill report scopes the non-weakest skill to two affected learners, hides learner identities, previews and issues support and a one-question independent check with no substitutions, rejects stale or cross-stage revisions, records the matched skill, and reports exhaustion.');

 const scopedJourney={
  selectedSkill:selected.summary.selectedSkill.label,sourceSubmitted:selected.summary.submittedCount,
  targeted:selected.draft.targetCount,independentQuestions:selected.draft.questionCount,
  supportAssigned:supportRecord.students,supportSubmitted:supportRecord.submitted,
  supportActivities:updatedSupport.activities.length,
  matched:checkRecord.comparison.matchedCount,beforePercent:checkRecord.comparison.beforePercent,
  afterPercent:checkRecord.comparison.afterPercent,nextCheckAvailability:exhausted.reasonCode,
 };
 await fs.writeFile(output,JSON.stringify({passed:true,checkedAt:new Date().toISOString(),workerSha256:sha(await fs.readFile(worker)),
  evidenceType:'isolated-server',checks,scopedJourney,limits:['Disposable Worker and D1 with synthetic sessions. No hosted sign-in or competitor account access.']},null,2)+'\n');
 console.log(JSON.stringify({passed:true,checks:checks.length,output}));
}finally{await mf.dispose();}
