// Execute real routed student logic against the complete built question bank.
// --source checks candidate patches before a build; normal mode checks built
// worker output. DOM stand-ins below exercise handlers, not layout or phone IO.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {untimedAssessmentNames} from './untimed-assessment-checks.mjs';
import {createHash,webcrypto} from 'node:crypto';
import {parse} from 'acorn';
import {Miniflare} from 'miniflare';
import {review81Statements} from './generate-review81-schema.mjs';
import {patchLearningProgression,patchClassroomProgression} from '../cloudflare/published81/answer-progression.mjs';
import {patchSkillActivity,patchSkillPlanActivity} from '../cloudflare/published81/skill-activity.mjs';
import {patchOutcomeStudentContext} from '../cloudflare/published81/student-journey.mjs';
import {patchLearningAssistance,patchSkillPlanAssistance} from '../cloudflare/published81/assistance-provenance.mjs';
import {patchWeeklyLearningPlan} from '../cloudflare/published81/weekly-learning-plan.mjs';
import {files as outcomeFiles} from '../cloudflare/published81/modules/outcome-assets.js';
import {catalogContract} from './catalog-contract.mjs';

const root=path.resolve(import.meta.dirname,'..'),origin='https://student-journey.test';
const sourceMode=process.argv.includes('--source');
const output=path.resolve(process.argv.find((a,i)=>i>1&&!a.startsWith('--'))||'.sites-runtime/student-journey-checks.json');
const assets=path.join(root,'dist/client'),checks=[];
const workerPath=path.join(root,'dist/server/index.js'),worker=await fs.readFile(workerPath,'utf8'),workerSha256=createHash('sha256').update(worker).digest('hex');
const mf=new Miniflare({cf:false,telemetry:{enabled:false},modules:true,script:worker,compatibilityDate:'2026-05-22',d1Databases:{DB:'complete-student-journey-local'},bindings:{NAFS_REVIEW81_PRIVATE:'1',REVIEW81_OWNER_EMAIL:'owner@example.test'},serviceBindings:{ASSETS:async request=>{let name=decodeURIComponent(new URL(request.url).pathname);if(name.endsWith('/'))name+='index.html';if(!path.extname(name))name+='.html';const file=path.resolve(assets,'.'+name);if(!file.startsWith(assets+path.sep))return new Response('',{status:404});try{return new Response(await fs.readFile(file));}catch{return new Response('',{status:404});}}}});
function walk(node,visit){if(!node||typeof node!=='object')return;visit(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(n=>walk(n,visit));else if(value&&typeof value==='object')walk(value,visit);}
function declaration(code,name){let found;walk(parse(code,{ecmaVersion:'latest'}),node=>{if(node.type==='FunctionDeclaration'&&node.id?.name===name)found=code.slice(node.start,node.end);else if(node.type==='VariableDeclarator'&&node.id?.name===name)found='var '+name+'='+code.slice(node.init.start,node.init.end)+';';});assert(found,'missing actual function '+name);return found;}
function functions(code,names){return names.map(name=>declaration(code,name)).join('\n');}
function learningClickHandler(code){let found;walk(parse(code,{ecmaVersion:'latest'}),node=>{if(node.type==='CallExpression'&&node.callee.type==='MemberExpression'&&node.callee.object.name==='area'&&node.callee.property.name==='addEventListener'&&node.arguments[0]?.value==='click')found=code.slice(node.arguments[1].start,node.arguments[1].end);});assert(found,'missing actual learning click handler');return 'var clickLearning='+found+';';}
try{
 const db=await mf.getD1Database('DB');for(const sql of(await review81Statements({includeSeeds:true})).statements)await db.prepare(sql).run();
 async function get(route){const r=await mf.dispatchFetch(origin+route,{headers:{'oai-authenticated-user-id':'student-audit-fixture','oai-authenticated-user-email':'owner@example.test'}});assert.equal(r.status,200,route);return route.endsWith('.js')?r.text():r.json();}
 let [learning,plan,activities,classroom,outcome,...banks]=await Promise.all(['/easy-learning.js','/easy-improvement.js','/easy-activities-v3.js','/classroom.js','/easy-outcome.js','/questions.json','/easy-supplemental-v2.json','/reassessment.json','/easy-practice-v2.json'].map(get));
 if(sourceMode){
  learning=patchLearningAssistance(patchLearningProgression(await fs.readFile(path.join(root,'static-snapshot/assets/learning.js'),'utf8')));
  plan=patchWeeklyLearningPlan(patchSkillPlanAssistance(patchSkillPlanActivity(await fs.readFile(path.join(root,'static-snapshot/assets/improvement.js'),'utf8'))));
  activities=patchSkillActivity(await fs.readFile(path.join(root,'static-snapshot/assets/activities.js'),'utf8'));
  classroom=patchClassroomProgression(await fs.readFile(path.join(root,'static-snapshot/assets/classroom.js'),'utf8'));
  outcome=patchOutcomeStudentContext(outcomeFiles['/easy-outcome.js'].body);
 }
 for(const code of [learning,plan,activities,classroom,outcome])parse(code,{ecmaVersion:'latest'});
 const c=vm.createContext({crypto:webcrypto,Date,Math,console,gradeIds:['g3','g6','g9'],subjectNames:{math:'الرياضيات',reading:'القراءة',science:'العلوم'},labels:{practice:'تدريب',test:'اختبار',diagnostic:'قياس',review:'مراجعة'},bank:null,learn:null,learningBaseline:null,practiceScreen:'',lastResult:null,view:'practice',messages:[],saved:[],go(){},renderQuestion(){c.rendered=true;},renderResult(){},toast:message=>c.messages.push(message),$:()=>({focus(){}}),window:{scrollTo(){},NafsMetrics:{record(){}}},learningStore:{write:operation=>{c.saved.push(operation);return Promise.resolve(true);}}});
 vm.runInContext(functions(learning,[...untimedAssessmentNames(learning),'initial','copyLearning','balancedStudentAssessment','mergeBanks','questionById','safeText','validateLearning','historyFor','latest','gradeQuestions','available','wrongQuestions','groupStats','selectQuestions','reserveExposure','reserveAssistance','save','startTargeted','firstUnanswered','record','finish','answerKey','sessionKey','mergeRows','mergeLearning']),c);
 if(!sourceMode)vm.runInContext(functions(learning,['sectionedSubjects','sectionedMinutes','sectionedRoundIndex','normalizeSectionedPractice','mergeSectionedPractice','sameSectionedRound','conflictingSectionedWrite','mergeSectionedRound','restoreSectionedPractice']),c);
 c.bank=c.mergeBanks(...banks);assert.equal(c.bank.questions.length,catalogContract.questions);
 const paths=[['g3','math'],['g3','reading'],['g6','math'],['g6','reading'],['g6','science'],['g9','math'],['g9','reading'],['g9','science']];
 const pathEvidence=[];
 for(const[grade,subject]of paths){
  c.learn={...c.initial(),grade,subject};c.learningBaseline=structuredClone(c.learn);
  const selected=c.selectQuestions('test');assert(selected.length>0&&selected.length<=30);
  assert.equal(new Set(selected.map(q=>q.evidenceId||q.id)).size,selected.length);
  assert.equal(new Set(selected.map(q=>q.group)).size,new Set(c.available().map(q=>q.group)).size);
  const started=c.startTargeted(selected.map(q=>q.id),{mode:'test'});assert.equal(started.started,true);
  const restored=c.validateLearning(c.learn);assert(restored.active);assert.equal(restored.active.ids.length,selected.length);
  assert(selected.every(q=>restored.exposed[q.id]));
  const prior=new Set(selected.map(q=>q.id));c.learn.active=null;c.save();
  const next=c.selectQuestions('test');
  assert(next.some(q=>!prior.has(q.id)),'next sample must include new available questions');
  pathEvidence.push({grade,subject,bank:c.available().length,test:selected.length,groups:new Set(selected.map(q=>q.group)).size});
 }
 checks.push('All eight subject paths start a bounded, domain-balanced test, survive normalization and reserve their questions; a later round includes new available items.');
 {
  c.learn={...c.initial(),grade:'g3',subject:'math'};c.learningBaseline=structuredClone(c.learn);
  const qs=c.selectQuestions('test').slice(0,3);c.startTargeted(qs.map(q=>q.id),{mode:'test'});
  c.learn.active.responses[qs[0].id]={choice:qs[0].correct,locked:true,recorded:false};
  c.learn.active.responses[qs[2].id]={choice:qs[2].correct,locked:true,recorded:false};
  c.finish();assert.equal(c.learn.active.finished,false);assert.equal(c.learn.active.index,1);assert.equal(c.learn.sessions.length,0);
  const corrupt=structuredClone(c.learn);corrupt.active.finished=true;assert.equal(c.validateLearning(corrupt).active.finished,false);
  c.learn.active.responses[qs[1].id]={choice:qs[1].correct,locked:true,recorded:false};c.finish();
  assert.equal(c.learn.active.finished,true);assert.equal(c.learn.sessions.length,1);assert.equal(c.learn.sessions[0].score,3);c.finish();assert.equal(c.learn.sessions.length,1);
  const before=structuredClone(c.learn.exposed);c.learn.active=null;c.save();assert.equal(JSON.stringify(c.validateLearning(c.learn).exposed),JSON.stringify(before));
  const remote={...c.initial(),exposed:{[c.bank.questions.at(-1).id]:Date.now()}};const merged=c.mergeLearning(remote,{base:c.initial(),local:c.learn});assert(merged.exposed[c.bank.questions.at(-1).id]);assert(Object.keys(before).every(id=>merged.exposed[id]));
 }
 checks.push('Incomplete tests return to the first missing answer without a grade; completed tests record once; damaged finished flags are repaired; exposure survives abandoned rounds and cross-tab merges.');
 {
  // Run the real rendering callbacks and delegated navigation over a full round.
  // Minimal DOM stand-ins record state transitions; this is not a layout check.
  const node=()=>({disabled:false,textContent:'',classList:{add(){},toggle(){}},setAttribute(){},focus(){},scrollIntoView(){}});
  const form=node(),navigation=node(),nextHint=node(),current=node(),feedback=node();
  c.area={innerHTML:''};c.resources=[];c.grades={g3:'الثالث',g6:'السادس',g9:'الثالث المتوسط'};c.letters=['أ','ب','ج','د'];
  c.ar=String;c.esc=String;c.numberSpan=String;c.icon=()=>'';c.practiceSetup=()=>{};
  c.$=selector=>selector==='#answerForm'?form:selector==='[data-do=next],[data-do=finish]'?navigation:selector==='[data-learning-next-hint]'?nextHint:selector==='[data-jump][aria-current=step]'?current:feedback;
  c.$$=selector=>selector==='.answer-option'?Array.from({length:4},(_,i)=>({...node(),querySelector:()=>({value:i})})):c.learn.active.ids.map((_,i)=>({...node(),dataset:{jump:String(i)}}));
  const questionRuntime=['isAssessment','roundLabel','optionOrder','renderQuestion','resultFollowup'];
  if(!sourceMode)questionRuntime.push('reviewedOptionEvidence','reviewedOptionNotes');
  vm.runInContext(functions(learning,questionRuntime)+'\n'+learningClickHandler(learning),c);
  const click=async(action,value)=>{const control={dataset:action==='jump'?{jump:String(value)}:{do:action},closest:()=>c.area,matches:selector=>selector===(action==='jump'?'button[data-jump]':'button[data-do]')};await c.clickLearning({target:{closest:()=>control}});};
  const choose=choice=>form.onchange({target:{value:String(choice)}});
  c.learn={...c.initial(),grade:'g6',subject:'science'};c.learningBaseline=structuredClone(c.learn);
  const qs=c.selectQuestions('test');assert.equal(qs.length,30);c.startTargeted(qs.map(q=>q.id),{mode:'test'});c.renderQuestion();
  await click('next');assert.equal(c.learn.active.index,0);await click('jump',10);assert.equal(c.learn.active.index,0);
  choose(qs[0].correct);assert.equal(c.learn.active.responses[qs[0].id].locked,true);assert.equal(navigation.disabled,false);
  await click('next');assert.equal(c.learn.active.index,1);await click('previous');assert.equal(c.learn.active.index,0);
  choose((qs[0].correct+1)%4);assert.equal(c.learn.answers[qs[0].id],undefined);await click('next');
  for(let i=1;i<12;i++){choose(qs[i].correct);await click('next');}
  assert.equal(c.learn.active.index,12);c.learn=c.validateLearning(structuredClone(c.learn));c.learningBaseline=structuredClone(c.learn);c.renderQuestion();
  assert.equal(c.learn.active.ids.length,30);assert.equal(c.learn.active.index,12);assert.equal(Object.keys(c.learn.active.responses).length,12);
  for(let i=12;i<30;i++){choose(qs[i].correct);if(i<29)await click('next');}
  await click('finish');assert.equal(c.learn.active.finished,true);assert.equal(c.learn.sessions.length,1);assert.equal(c.learn.sessions[0].total,30);assert.equal(c.learn.sessions[0].score,29);
  assert(qs.every(q=>c.learn.answers[q.id]?.length===1));await click('finish');assert.equal(c.learn.sessions.length,1);
  const followup=c.resultFollowup(c.learn.active,qs[0].group);assert.equal(followup.question.skillId,qs[0].skillId);assert(followup.planHash.endsWith('/'+followup.question.id));
  c.startTargeted([qs[0].id],{focusQuestionId:qs[0].id,purpose:'practice'});c.renderQuestion();choose(qs[0].correct);
  assert.equal(c.learn.active.responses[qs[0].id].locked,false);await click('finish');assert.equal(c.learn.active.finished,false);
  form.onsubmit({preventDefault(){}});assert.equal(c.learn.active.responses[qs[0].id].locked,true);await click('finish');
  assert.equal(c.learn.sessions.length,2);assert.equal(c.learn.answers[qs[0].id].length,2);
 }
 checks.push('Actual question callbacks enforce answer-before-next, allow backtracking and editing before submission, restore a 30-question round after 12 answers, record the final 29/30 result exactly once, and complete corrective practice only after checking the answer.');
 const pctx={window:{nafsActivities:{skillUnit:()=>null}}};vm.runInNewContext(plan,pctx);const core=pctx.window.NafsImprovementCore;
 const checkpoint = vm.runInNewContext(functions(plan,['localReassessmentCandidates','skillCheckpoint'])+';skillCheckpoint');
 vm.runInContext(declaration(learning,'progress'),c);
 const remeasurementCases=[];
 {
  const anchor=c.bank.questions.find(q=>q.id==='test-g3-math-21');
  const originalDate=c.Date;
  let tick=Date.now();
  c.Date=class extends Date {static now(){return ++tick;}};
  try {
   for(const [firstCorrect,laterCorrect] of [[false,true],[true,false]]) {
    c.learn={...c.initial(),grade:anchor.grade,subject:anchor.subject};
    c.learningBaseline=structuredClone(c.learn);
    const getPlan=()=>core.plan(c.bank,[],c.learn,anchor.grade,anchor.subject,anchor.id);
    function complete(ids,purpose,correct){
     assert(c.startTargeted(ids,{focusQuestionId:anchor.id,purpose,mode:purpose==='assessment'?'test':'diagnostic'}).started);
     for(const id of ids){
      const q=c.questionById(id);
      c.learn.active.responses[id]={choice:correct?q.correct:(q.correct+1)%q.options.length,locked:true,recorded:false};
     }
     c.finish();
     c.finish();
     c.learn=c.validateLearning(JSON.parse(JSON.stringify(c.saved.at(-1).local)));
     c.learningBaseline=structuredClone(c.learn);
    }
    const firstPlan=getPlan(),start=checkpoint(firstPlan,c.learn);
    assert(start.assessmentUsesFresh);
    complete(start.assessmentIds,'assessment',firstCorrect);
    assert.equal(c.learn.sessions.length,1);
    assert.equal(checkpoint(getPlan(),c.learn).supportReason,firstCorrect?'extend':'review');
    const secondPlan=getPlan();
    assert(secondPlan.independent && secondPlan.reassessmentIds.length);
    assert(secondPlan.reassessmentIds.every(id=>!start.assessmentIds.includes(id)));
    complete(secondPlan.reassessmentIds,'reassessment',laterCorrect);
    const next=checkpoint(getPlan(),c.learn),[before,after]=c.learn.sessions;
    assert.equal(c.learn.sessions.length,2,'retry must not add a third session');
    assert.equal(next.supportReason,laterCorrect?'extend':'review','use the latest independent result');
    assert.equal(next.latest.score,after.score);
    assert.equal(next.comparison.before.score,before.score);
    assert.equal(next.comparison.after.score,after.score);
    const assistedBaseline={...before,assisted:1};
    const laterOnly=checkpoint(getPlan(),{sessions:[assistedBaseline,after]});
    assert.equal(laterOnly.latest.score,after.score);
    assert.equal(laterOnly.comparison,null,'an assisted baseline cannot establish a before/after comparison');
    assert.equal(checkpoint(getPlan(),{sessions:[before,{...after,assisted:1}]}).latest.score,before.score);
    const ids=[...start.assessmentIds,...secondPlan.reassessmentIds],grade=c.progress(),subject=c.progress(anchor.subject);
    assert(ids.some(id=>c.questionById(id).reassessment),'fixture must exercise reserved follow-up questions');
    assert.equal(grade.total,ids.length);
    assert.equal(grade.correct,before.score+after.score);
    assert.deepEqual(subject,grade);
    assert.equal(c.groupStats().reduce((sum,row)=>sum+row.n,0),ids.length);
    assert(c.available().every(q=>!q.reassessment),'general practice still reserves follow-up items');
    remeasurementCases.push({anchor:anchor.id,firstIds:Array.from(start.assessmentIds),laterIds:Array.from(secondPlan.reassessmentIds),before:[before.score,before.total],after:[after.score,after.total],next:next.supportReason,subject:{...subject}});
   }
  } finally {c.Date=originalDate;}
 }
 checks.push('Independent remeasurement can reverse the next action in both directions after restoring a saved round. Grade, subject and practice-domain counts include the same scored items; helped initial scores are never used for a comparison.');
 if(!sourceMode){
  const anchor=c.bank.questions.find(question=>question.id==='test-g3-math-21');
  const resultContext=vm.createContext({
   context:()=>({bank:c.bank}),units:()=>[],state:()=>({answers:{}}),
   plan:core.plan,byId:(bank,id)=>bank.questions.find(question=>question.id===id),
   route:core.route,proofText:()=>'',esc:String,icon:()=>'',
  });
  vm.runInContext(functions(plan,['planButton','resultMarkup']),resultContext);
  const session={ids:[anchor.id],grade:anchor.grade,subject:anchor.subject,responses:{[anchor.id]:{choice:anchor.correct}}};
  const assessment={...session,focus:{questionId:anchor.id,purpose:'assessment'}};
  const recommendation=(result,label)=>assert(result.includes(`href="${core.route(anchor.grade,anchor.subject,anchor.id)}" data-improvement-route data-improve-review-result>${label}`));
  recommendation(resultContext.resultMarkup(assessment),'انتقل إلى إثراء المهارة');
  recommendation(resultContext.resultMarkup({...assessment,responses:{}}),'انتقل إلى علاج المهارة');
  assert(!resultContext.resultMarkup({...session,focus:{questionId:anchor.id,purpose:'practice'}}).includes('data-improve-review-result'));
  assert(!resultContext.resultMarkup(session).includes('data-improve-review-result'));
  checks.push('Assessment-only result links carry the recommendation intent and preserve the canonical skill route for both support and enrichment.');
 }
 let tested=0,authoredFollowups=0;
 for(const[grade,subject]of paths){
  const anchors=[...new Map(c.bank.questions.filter(q=>q.grade===grade&&q.subject===subject&&!q.reassessment).map(q=>[q.skillId,q])).values()];
  for(const anchor of anchors){
   const initial=core.plan(c.bank,[],{answers:{}},grade,subject,anchor.id);assert(initial);
   const reserved={answers:{},exposed:Object.fromEntries(initial.practiceIds.map(id=>[id,Date.now()]))};
   const follow=core.plan(c.bank,[],reserved,grade,subject,anchor.id);
   if(follow.independent){assert(follow.reassessmentIds.every(id=>!reserved.exposed[id]&&id!==follow.anchor.id));if(follow.reassessmentIds.some(id=>id.startsWith('fresh28-')))authoredFollowups++;}
   const exhausted={answers:{},exposed:Object.fromEntries(initial.questions.map(q=>[q.id,Date.now()]))};
   assert.equal(core.plan(c.bank,[],exhausted,grade,subject,anchor.id).independent,false);tested++;
  }
  const weekly=core.weeklyPlan(c.bank,[],{answers:{}},9,{grade,subject});assert(weekly.questions.length<=30&&weekly.questions.length>0);
  const earlier=core.weeklyPlan(c.bank,[],{answers:{}},2,{grade,subject});
  const next=core.weeklyPlan(c.bank,[],{answers:{}},3,{grade,subject});
  assert(earlier.questions.length&&next.questions.length);
  assert(earlier.questionIds.every(id=>!next.questionIds.includes(id)));
  assert([...earlier.questions,...next.questions].every(q=>q.grade===grade&&q.subject===subject&&!q.reassessment));
  const rows=c.bank.questions.filter(q=>q.grade===grade&&q.subject===subject&&!q.reassessment).slice(0,12);
  const units=[0,6].map(start=>({id:'scheduled-'+start,grade,subject,kind:'bank',modes:['quiz'],weeks:[2,3],
   questionIds:rows.slice(start,start+6).map(q=>q.id)}));
  const scheduled=core.weeklyPlan(c.bank,units,{answers:{}},2,{grade,subject});
  const repeated=core.weeklyPlan(c.bank,units,{answers:{}},3,{grade,subject});
  for(const unit of units)assert.equal(scheduled.questionIds.filter(id=>unit.questionIds.includes(id)).length,3);
  assert.notDeepEqual(scheduled.questionIds,repeated.questionIds);
 }
 assert(tested>=catalogContract.skills);assert(authoredFollowups>100);
 const freshness=vm.runInNewContext(declaration(plan,'localReassessmentCandidates')+';localReassessmentCandidates;');
 const fixture=[{id:'source',skillId:'skill',question:'2 + 3',evidenceId:'e1'},{id:'alias',skillId:'skill',question:'2 + 3',evidenceId:'e2'},{id:'unanswered',skillId:'skill',question:'4 + 5',evidenceId:'e3'},{id:'new',skillId:'skill',question:'6 + 7',evidenceId:'e4'}];
 assert.deepEqual(Array.from(freshness(fixture,fixture[0],{exposed:{unanswered:1}}),q=>q.id),['new']);
 checks.push('Every skill plan distinguishes exhausted local alternatives; authored follow-up items are usable despite their transport lane; identical prompts and seen-but-unanswered alternatives are excluded; week9 is bounded on all eight paths.');
 {
  const storage=new Map(),box={innerHTML:''},messages=[];let focus=0,scroll=0;
  const nodes={'#studentQuestions':box,'[data-class-activity]':{focus(){focus++;}},'#refreshStudent':{scrollIntoView(){scroll++;}}};
  const t=vm.createContext({studentData:null,studentCsrf:'',shareCode:'',draft:{},questionIndex:0,routeVersion:1,sessionStorage:{getItem:k=>storage.get(k)||null,removeItem:k=>storage.delete(k)},document:{querySelector:s=>nodes[s]},message:m=>messages.push(m),num:String,date:String,escape:String,window:{NafsVisuals:{render:s=>s?'<svg data-result-figure></svg>':''}}});
  vm.runInContext(functions(classroom,['draftKey','clearDraft','setStudent','studentActivitiesComplete','renderQuestion']),t);
  const row={csrf:'token',student:{id:'student1'},assignment:{id:'assignment1',grade:'g3',subject:'math'},questions:[{id:'one',options:['a','b','c','d']},{id:'two',options:['a','b','c','d']}],activities:[{id:'activity1',mode:'quiz'}],completed:[],submission:null};
  storage.set('nafs-assignment-draft:assignment1:student1',JSON.stringify({one:{choice:0}}));t.setStudent(row);assert.equal(t.questionIndex,1);assert.equal(t.draft.one.choice,0);
  assert.equal(t.studentActivitiesComplete(),false);assert.equal(focus,1);assert.equal(scroll,1);
  t.studentData.completed=[{activity_id:'activity1'}];assert.equal(t.studentActivitiesComplete(),true);

 }
 checks.push('Teacher-link students resume at the first unanswered item; required activities block finalization with a clear next action.');
 {
  const context={window:{NafsQuestionVisuals:{render:({stimulus})=>stimulus?'<svg data-tested-result-figure></svg>':''}}};vm.runInNewContext(outcome,context);const api=context.window.NafsOutcome;
  const question={id:'reading-result',grade:'g6',subject:'reading',question:'ما الفكرة؟',skill:'الفكرة الرئيسة',options:['a','b','c','d'],correct:0,explanation:'سبب الإجابة',passage:{title:'النص',body:'سياق القراءة <script>لا ينفذ</script>'},stimulus:{type:'table'}};
  const model=api.analysis([question],{[question.id]:{choice:1}}),html=api.markup(model);
  assert(html.includes('سياق القراءة &lt;script&gt;'));assert(html.includes('data-tested-result-figure'));assert(!html.includes('<script>لا ينفذ'));
  const empty=api.markup(api.analysis([],{}));assert(empty.includes('لا توجد درجة اختبار'));assert(!empty.includes('١٠٠٪'));
  const sample=['prior-correct','missed','mistake'].map(id=>({...question,id,skillId:'reading-result-skill'}));
  const partial=api.analysis(sample,{'prior-correct':0,mistake:1});
  assert.deepEqual([partial.correct,partial.wrong,partial.unanswered,partial.total],[1,1,1,3]);
  const routes={questions:sample,units:[]};
  assert.equal(api.resourceLinks(partial.skills[0],routes).skillURL,'/#improvement/g6/reading/mistake');
  const noMistake=api.analysis(sample,{'prior-correct':0,mistake:0});
  assert.equal(api.resourceLinks(noMistake.skills[0],routes).skillURL,'/#improvement/g6/reading/missed');
 }
 checks.push('Actual result analysis/markup preserves and escapes reading context, renders question visuals, and avoids a fabricated score for activity-only submissions.');
 assert(activities.includes('markExposure?.(questions(u).map(q=>q.id))'));
 {
  // A worked example now records help as well as exposure. Execute the actual
  // plan event and actual learning API; matching an old method name is not an
  // acceptance condition for the resulting learner state.
  let method;
  walk(parse(learning,{ecmaVersion:'latest'}),node=>{
   if(node.type==='AssignmentExpression'&&node.left.type==='MemberExpression'&&node.left.object.name==='window'&&node.left.property.name==='nafsLearning'){
    const property=node.right.properties.find(item=>item.key?.name==='markAssistance');
    if(property)method=learning.slice(property.value.start,property.value.end);
   }
  });
  assert(method,'missing actual assistance API');
  const markAssistance=vm.runInContext('('+method+')',c),handlers={};
  c.learn=c.initial();c.learningBaseline=c.copyLearning(c.learn);const savedBefore=c.saved.length;
  const id=c.bank.questions[0].id;
  vm.runInNewContext(plan,{
   window:{nafsLearning:{markAssistance},addEventListener(){},dispatchEvent(){}},
   document:{addEventListener:(type,handler)=>{handlers[type]=handler;}},$:()=>({}),Event:class{},
  });
  handlers.toggle({target:{matches:selector=>selector==='[data-improve-explanation]',open:true,dataset:{improveExplanation:id}}});
  assert(c.learn.assistance[id],'opening the solution records help');
  assert(c.learn.exposed[id],'help also excludes the question from fresh exposure');
  assert(c.saved.length>savedBefore,'solution evidence is queued for the durable learner store');
  const restored=c.validateLearning(c.saved.at(-1).local);
  assert(restored.assistance[id],'assistance survives state normalization');
  assert(restored.exposed[id],'exposure survives state normalization');
 }
 checks.push('Activity and worksheet visits reserve exposure; the real worked-example handler records and saves both assistance and exposure, and both survive normalization.');
 assert.equal(createHash('sha256').update(await fs.readFile(workerPath)).digest('hex'),workerSha256,'Built worker changed during verification');
 const report={recordedAt:new Date().toISOString(),passed:true,mode:sourceMode?'candidate-source-with-built-bank':'actual-built-routes',workerSha256,questionCount:c.bank.questions.length,skillPlans:tested,authoredFollowupSkills:authoredFollowups,paths:pathEvidence,remeasurementCases,checks,limits:['Controlled execution tests real application functions and complete bank; it does not establish browser layout or physical phone delivery.','Exposure is local to stored progress, not a cross-device or printed-history guarantee.']};
 await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
}finally{await mf.dispose();}
