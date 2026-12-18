// Connected learning contract. Execute the *routed built* learning, skill-plan
// and activity functions together, retaining one learner state through stages.
// The DOM and storage driver are controlled. This is NOT a real-browser test.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {untimedAssessmentNames} from './untimed-assessment-checks.mjs';
import {createHash,webcrypto} from 'node:crypto';
import {parse} from 'acorn';
import {Miniflare} from 'miniflare';
import {review81Statements} from './generate-review81-schema.mjs';

const root=path.resolve(import.meta.dirname,'..');
const output=path.resolve(process.argv.find((a,i)=>i>1&&!a.startsWith('--'))||'.sites-runtime/connected-learning.json');
const candidate=process.argv.includes('--candidate');
const origin='https://connected-learning.test';
const assets=path.join(root,'dist/client');
const worker=await fs.readFile(path.join(root,'dist/server/index.js'),'utf8');
const mf=new Miniflare({cf:false,telemetry:{enabled:false},modules:true,script:worker,compatibilityDate:'2026-05-22',d1Databases:{DB:'connected-learning-local'},bindings:{NAFS_REVIEW81_PRIVATE:'1',REVIEW81_OWNER_EMAIL:'owner@example.test'},serviceBindings:{ASSETS:async request=>{let name=decodeURIComponent(new URL(request.url).pathname);if(name.endsWith('/'))name+='index.html';if(!path.extname(name))name+='.html';const file=path.resolve(assets,'.'+name);if(!file.startsWith(assets+path.sep))return new Response('',{status:404});try{return new Response(await fs.readFile(file));}catch{return new Response('',{status:404});}}}});
const trees=new Map();
function walk(node,visit){if(!node||typeof node!=='object')return;visit(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(n=>walk(n,visit));else if(value&&typeof value==='object')walk(value,visit);}
function tree(code){if(!trees.has(code))trees.set(code,parse(code,{ecmaVersion:'latest'}));return trees.get(code);}
function declaration(code,name){let found;walk(tree(code),n=>{if(n.type==='FunctionDeclaration'&&n.id?.name===name)found=code.slice(n.start,n.end);else if(n.type==='VariableDeclarator'&&n.id?.name===name)found='var '+name+'='+code.slice(n.init.start,n.init.end)+';';});assert(found,'missing actual function '+name);return found;}
function apiMethod(code,name){let found;walk(tree(code),n=>{if(n.type==='AssignmentExpression'&&n.left.type==='MemberExpression'&&n.left.object.name==='window'&&n.left.property.name==='nafsLearning'){const p=n.right.properties.find(p=>p.key?.name===name);if(p)found=code.slice(p.value.start,p.value.end);}});assert(found,'missing actual API '+name);return '('+found+')';}
function listener(code,target,event){let found;walk(tree(code),n=>{if(n.type==='CallExpression'&&n.callee.type==='MemberExpression'&&n.callee.object.name===target&&n.callee.property.name==='addEventListener'&&n.arguments[0]?.value===event)found=code.slice(n.arguments[1].start,n.arguments[1].end);});assert(found,`missing ${target} ${event}`);return '('+found+')';}
const paths=[['g3','math'],['g3','reading'],['g6','math'],['g6','reading'],['g6','science'],['g9','math'],['g9','reading'],['g9','science']];
const checks=[],journeys=[],limitations=['Runs compiled application logic through controlled DOM/storage bridges; it does not prove rendered usability, hosted sign-in, real mobile behavior or subject-matter accuracy.','Question exposure covers the current saved learner state. External worksheets, other devices without synchronized state and forgotten history cannot be inferred.'];
let clock=Date.now();class TickDate extends Date{static now(){return ++clock;}}
const node=()=>({disabled:false,hidden:false,textContent:'',innerHTML:'',style:{},classList:{add(){},toggle(){}},setAttribute(){},focus(){},scrollIntoView(){},matches(){return false;}});

try{
 const db=await mf.getD1Database('DB');for(const sql of(await review81Statements({includeSeeds:true})).statements)await db.prepare(sql).run();
 async function get(route){const r=await mf.dispatchFetch(origin+route,{headers:{'oai-authenticated-user-id':'connected-learning-fixture','oai-authenticated-user-email':'owner@example.test'}});assert.equal(r.status,200,route);return route.endsWith('.js')?r.text():r.json();}
 let [learning,plan,activities,coach,...banks]=await Promise.all(['/easy-learning.js','/easy-improvement.js','/easy-activities-v3.js','/coach.js','/questions.json','/easy-supplemental-v2.json','/reassessment.json','/easy-practice-v2.json'].map(get));
 if(candidate){const patches=await import('../cloudflare/published81/connected-learning-provenance.mjs');learning=patches.patchConnectedLearningProvenance(learning);activities=patches.patchConnectedActivityProvenance(activities);coach=patches.patchConnectedCoachProvenance(coach);if(!learning.includes('const mathEvidenceIds=')){const math=await import('../cloudflare/published81/math-semantic-equivalence.mjs');learning=math.patchMathEvidenceLearning(learning);}}
 [learning,plan,activities,coach].forEach(tree);
 const form=node(),navigation=node(),hint=node(),current=node(),feedback=node(),area={...node(),querySelector:()=>node(),querySelectorAll:()=>[]};
 const saved=[],activitySaved=[],messages=[];
 const c=vm.createContext({crypto:webcrypto,Date:TickDate,Math,console,gradeIds:['g3','g6','g9'],subjectNames:{math:'الرياضيات',reading:'القراءة',science:'العلوم'},labels:{practice:'تدريب',test:'اختبار',diagnostic:'قياس',review:'مراجعة'},bank:null,learn:null,learningBaseline:null,pendingSelection:null,practiceScreen:'',lastResult:null,view:'practice',resources:[],grades:{g3:'الثالث',g6:'السادس',g9:'الثالث المتوسط'},letters:['أ','ب','ج','د'],area,ar:String,esc:String,numberSpan:String,icon:()=>'',go(){c.view='practice';},renderResult(){},practiceSetup(){},resumeRound(){},toast:m=>messages.push(m),window:{scrollTo(){},NafsMetrics:{record(){}}},learningStore:{write:op=>{saved.push(structuredClone(op.local));return Promise.resolve(true);}},$:s=>s==='#answerForm'?form:s==='[data-do=next],[data-do=finish]'?navigation:s==='[data-learning-next-hint]'?hint:s==='[data-jump][aria-current=step]'?current:feedback,$$:s=>s==='.answer-option'?Array.from({length:4},(_,i)=>({...node(),querySelector:()=>({value:i})})):(c.learn.active?.ids||[]).map((_,i)=>({...node(),dataset:{jump:String(i)}}))});
 const learningNames=[...untimedAssessmentNames(learning),'initial','copyLearning','balancedStudentAssessment','mergeBanks','questionById','safeText','validateLearning','historyFor','latest','gradeQuestions','available','wrongQuestions','groupStats','selectQuestions','reserveExposure','reserveAssistance','save','startTargeted','firstUnanswered','record','finish','answerKey','sessionKey','mergeRows','mergeLearning','isAssessment','roundLabel','optionOrder','renderQuestion','selectPath'];
 if(!candidate)learningNames.push('reviewedOptionEvidence','reviewedOptionNotes','sectionedSubjects','sectionedMinutes','sectionedRoundIndex','normalizeSectionedPractice','mergeSectionedPractice','sameSectionedRound','conflictingSectionedWrite','mergeSectionedRound','restoreSectionedPractice');
 vm.runInContext(learningNames.map(n=>declaration(learning,n)).join('\n'),c);
 c.bank=c.mergeBanks(...banks);
 const clickLearning=vm.runInContext(listener(learning,'area','click'),c);
 const api={questionById:c.questionById,numberSpan:String,context:()=>({grade:c.learn.grade,subject:c.learn.subject,bank:c.bank}),getState:()=>structuredClone(c.learn),setSelection:c.selectPath,startTargeted:c.startTargeted};
 for(const name of ['markExposure','markAssistance','recordRound'])api[name]=vm.runInContext(apiMethod(learning,name),c);
 const a=vm.createContext({Date:TickDate,Math,console,URLSearchParams,location:{hash:'',href:origin+'/'},view:'activity',area:{...node(),querySelector:()=>node()},catalogData:{activities:[]},state:{version:1,history:[],active:null,drafts:{},printQueue:[]},activityBaseline:{version:1,history:[],active:null,drafts:{},printQueue:[]},templateFilter:'all',sheetKey:false,dragIndex:null,core:{shuffle:x=>[...x]},resources:[],grades:c.grades,subjects:c.subjectNames,ar:String,esc:String,icon:()=>'',worksheet:()=>'<article>worksheet renderer excluded</article>',play:()=>'<section>activity renderer excluded</section>',summary:()=>'<section>summary renderer excluded</section>',loading(){throw Error('unexpected loading');},focusPlay(){},window:{nafsLearning:api,NafsMetrics:{record(){}},nafsUI:{navigate(hash){a.location.hash=hash;a.draw();}}},activityStore:{write:op=>{activitySaved.push(structuredClone(op.local));return Promise.resolve(true);}}});
 const activityNames=['templates','ctx','num','copyActivity','units','createSkillActivity','skillUnit','unitById','questions','modeFor','roundTime','savedRound','liveRoute','currentMode','historyValid','validActive','newestValidRound','archiveActive','save','makeRound','markAssistance','open','complete','prepareState','draw','act'];
 vm.runInContext(activityNames.map(n=>declaration(activities,n)).join('\n'),a);
 const clickActivity=vm.runInContext(listener(activities,'document','click'),a);
 const handlers={},planWindow={nafsLearning:api,nafsActivities:{skillUnit:a.skillUnit,units:a.units},addEventListener(){},dispatchEvent(){}};
 const planLocation={hash:''};
 const ar=n=>String(n).replace(/[0-9]/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]);
 vm.runInNewContext(plan,{window:planWindow,document:{addEventListener:(event,fn)=>handlers[event]=fn},location:planLocation,$:()=>area,icon:()=>'',esc:String,ar,grades:c.grades,subjects:c.subjectNames,Event:class{},view:'improvement'});
 const core=planWindow.NafsImprovementCore;
 function reset(grade='g3',subject='math'){c.learn={...c.initial(),grade,subject};c.learningBaseline=c.copyLearning(c.learn);a.state={version:1,history:[],active:null,drafts:{},printQueue:[]};a.activityBaseline=structuredClone(a.state);a.location.hash='';saved.length=0;activitySaved.length=0;messages.length=0;}
 function reload(){c.learn=c.validateLearning(structuredClone(saved.at(-1)||c.learn));c.learningBaseline=c.copyLearning(c.learn);if(activitySaved.length){a.state=structuredClone(activitySaved.at(-1));a.activityBaseline=structuredClone(a.state);a.prepareState();}}
 async function lc(action,value){const control={dataset:action==='jump'?{jump:String(value)}:{do:action},closest:()=>area,matches:s=>s===(action==='jump'?'button[data-jump]':'button[data-do]')};await clickLearning({target:{closest:()=>control}});}
 async function ac(selector,dataset){await clickActivity({target:{closest:s=>s===selector?{dataset}:null}});}
 function choose(choice){form.onchange({target:{value:String(choice)}});}
 function check(){form.onsubmit({preventDefault(){}});}
 function planClick(anchor,purpose){handlers.click({target:{closest:()=>({hasAttribute:n=>n==='data-improve-start',dataset:{improveStart:anchor.id,improvePurpose:purpose}})}});}
 function exposeExample(anchor){handlers.toggle({target:{matches:s=>s==='[data-improve-explanation]',open:true,dataset:{improveExplanation:anchor.id}}});}
 function renderedPlan(anchor){planLocation.hash=core.route(anchor.grade,anchor.subject,anchor.id);planWindow.renderNafsImprovement();return area.innerHTML;}
 async function finishRound(wrongIndex=-1){const ids=[...c.learn.active.ids];for(let i=0;i<ids.length;i++){c.learn.active.index=i;c.renderQuestion();const q=c.questionById(ids[i]);choose(i===wrongIndex?(q.correct+1)%4:q.correct);if(!c.isAssessment(c.learn.active))check();}await lc('finish');assert(c.learn.active.finished);return ids;}
 function assertFresh(p,seen){if(!p.independent)return;const seenRows=c.bank.questions.filter(q=>seen.has(q.id)),evidence=new Set(seenRows.map(q=>q.evidenceId||q.id));for(const id of p.reassessmentIds){const q=c.questionById(id);assert(!seen.has(id),'fresh round repeats exposed id '+id);assert(!evidence.has(q.evidenceId||q.id),'fresh round repeats semantic alias '+id);assert.equal(q.skillId,p.anchor.skillId);assert.equal(q.grade,p.grade);assert.equal(q.subject,p.subject);}}

 let matchedComparison;
 // Every skill gets the same connected state transitions. Unlike the earlier
 // check this executes the activity and records its actual learning API writes.
 for(const[grade,subject]of paths){
  const anchors=[...new Map(c.bank.questions.filter(q=>q.grade===grade&&q.subject===subject&&!q.reassessment).map(q=>[q.skillId,q])).values()];
  let fresh=0,exhausted=0,comparisons=0;
  for(const anchor of anchors){
   reset(grade,subject);
   const seen=new Set([anchor.id]);
   assert(c.startTargeted([anchor.id],{mode:'diagnostic'}).started);c.renderQuestion();
   await lc('finish');assert.equal(c.learn.active.finished,false,'partial measurement must not finalize');assert.equal(c.learn.sessions.length,0);
   await finishRound(0);let p=core.plan(c.bank,[],c.learn,grade,subject,anchor.id);assert.equal(p.evidence.status,'review');
   const lesson=p.anchor;seen.add(lesson.id);
   const beforeExample=JSON.stringify(c.learn.answers);exposeExample(lesson);assert.equal(JSON.stringify(c.learn.answers),beforeExample,'reading an example must not become an answer');assert(c.learn.assistance[lesson.id]);reload();assert(c.learn.assistance[lesson.id]);
   planClick(lesson,'practice');const practice=[...c.learn.active.ids];practice.forEach(id=>seen.add(id));assert(c.learn.active.hints[lesson.id]||!practice.includes(lesson.id));
   await finishRound();assert.equal(c.learn.sessions.length,2);assert.equal(c.learn.grade,grade);assert.equal(c.learn.subject,subject);
   p=core.plan(c.bank,[],c.learn,grade,subject,anchor.id);assert(p.activity);assert(p.activity.questionIds.every(id=>c.questionById(id).skillId===anchor.skillId));
   const beforeActivity=JSON.stringify(c.learn.answers),beforeSessions=c.learn.sessions.length;
   a.open(p.activity.id,'worksheet');p.activity.questionIds.forEach(id=>seen.add(id));assert.equal(JSON.stringify(c.learn.answers),beforeActivity);assert.equal(c.learn.sessions.length,beforeSessions,'worksheet visit is not a scored attempt');
   a.open(p.activity.id,'quiz');const activityIds=[...a.state.active.ids];assert(activityIds.length>0);a.act('next');assert.equal(a.state.active.index,0);assert.equal(a.state.active.done,false);
   for(let i=0;i<activityIds.length;i++){
    assert.equal(a.state.active.index,i);const q=c.questionById(activityIds[i]);
    await ac('[data-play-choice]',{playChoice:String((q.correct+1)%4)});await ac('[data-play-choice]',{playChoice:String(q.correct)});
    assert.equal(a.state.active.responses[q.id].choice,q.correct,'choice remains editable before check');a.act('check-quiz');
    if(i===0){reload();a.draw();assert.equal(a.state.active.responses[q.id].locked,true);}
    a.act('next');
   }
   assert(a.state.active.done);assert.equal(a.state.history.length,1);assert.equal(c.learn.sessions.length,beforeSessions+1);const last=c.learn.sessions.at(-1);assert.equal(last.source,'activity');assert.equal(last.score,activityIds.length);
   a.complete(a.state.active,p.activity);assert.equal(c.learn.sessions.length,beforeSessions+1,'activity receipt must not be duplicated');
   reload();for(const id of seen)assert(c.learn.exposed[id],'exposure lost at stage boundary '+id);
   p=core.plan(c.bank,[],c.learn,grade,subject,anchor.id);assertFresh(p,seen);assert(p.evidence.assisted>0,'viewed worked example must remain assisted after the connected stages: '+JSON.stringify({anchor:anchor.id,activity:p.activity.id,ids:activityIds,evidence:p.evidence,history:c.learn.answers[anchor.id],help:c.learn.assistance[anchor.id],lastSession:c.learn.sessions.at(-1)}));assert.equal(p.evidence.correct+p.evidence.assisted+p.evidence.wrong,p.evidence.measured,'evidence categories must reconcile');
   const beforeAssessment=c.learn.sessions.length;
   planClick(anchor,'reassessment');assert.equal(c.learn.sessions.length,beforeAssessment);assert(c.learn.active.finished);
   planClick(anchor,'assessment');assert.equal(c.learn.active.focus.purpose,'assessment');assert.equal(c.learn.active.mode,'test');
   const assessmentIds=[...c.learn.active.ids];assert(assessmentIds.length>0&&assessmentIds.length<=3);
   if(p.freshAlternativeCount>1)assert(assessmentIds.every(id=>!seen.has(id)));
   await finishRound(0);assessmentIds.forEach(id=>seen.add(id));reload();
   const assessment=c.learn.sessions.at(-1);
   assert.equal(assessment.focus.questionId,p.anchor.id);assert.equal(assessment.focus.purpose,'assessment');
   assert.doesNotMatch(renderedPlan(anchor),/data-skill-comparison/);
   p=core.plan(c.bank,[],c.learn,grade,subject,anchor.id);assertFresh(p,seen);
   if(p.independent){
    fresh++;planClick(anchor,'reassessment');assert.equal(c.learn.active.focus.purpose,'reassessment');assert.equal(c.learn.active.mode,'diagnostic');
    const next=[...c.learn.active.ids];assert(next.every(id=>!seen.has(id)));await finishRound();next.forEach(id=>seen.add(id));reload();
    const followup=c.learn.sessions.at(-1);
    assert.equal(followup.focus?.questionId,assessment.focus.questionId,'completed reassessment loses its skill after reload');
    assert.equal(followup.focus?.purpose,'reassessment');
    if(!assessment.focus.repeat&&assessment.assisted===0&&followup.assisted===0){
     const markup=renderedPlan(anchor);
     const comparison=markup.match(/data-skill-comparison>([^]*?)<\/p>/)?.[1];
     assert(comparison,'the skill plan must show the independent comparison');
     assert(comparison.includes('تقويم المهارة <strong>'+ar(assessment.score)+' من '+ar(assessment.total)));
     assert(comparison.includes('دون مساعدة <strong>'+ar(followup.score)+' من '+ar(followup.total)));
     if(!matchedComparison){
      const alternate=p.baseQuestions.find(q=>core.plan(c.bank,[],c.learn,grade,subject,q.id)?.anchor.id!==p.anchor.id);
      if(alternate)matchedComparison={anchor,alternate,saved:structuredClone(c.learn)};
     }
     comparisons++;
    }else assert.doesNotMatch(renderedPlan(anchor),/data-skill-comparison/);
   }
   else{exhausted++;planClick(anchor,'reassessment');assert.equal(c.learn.active.focus.repeat,true);assert.equal(c.learn.active.focus.purpose,'practice');assert.equal(c.learn.active.mode,'review');await finishRound();}
   // Exhaustion cannot silently label familiar questions as a new measurement.
   api.markExposure(p.questions.map(q=>q.id));reload();p=core.plan(c.bank,[],c.learn,grade,subject,anchor.id);assert.equal(p.independent,false);planClick(anchor,'reassessment');assert(c.learn.active.focus.repeat);assert.equal(c.learn.active.mode,'review');
  }
  journeys.push({grade,subject,skills:anchors.length,freshAfterConnectedStages:fresh,exhaustedAfterConnectedStages:exhausted,independentComparisons:comparisons});
 }
 checks.push('Every supported skill completes initial wrong measurement → worked example → persisted assisted practice → worksheet visit → checked activity with edited answers/resume → dedicated assessment and persisted result → independent follow-up or explicit repeat mode, retaining the union of exposed items.');
 checks.push('Incomplete rounds never produce a result; viewing examples or worksheets does not fabricate answers; completed activity saves once; exhaustion produces review mode and repeat metadata.');

 assert(matchedComparison,'a fresh follow-up must show two independently scored attempts');
 {
  const {anchor,alternate,saved}=matchedComparison;
  const other=c.bank.questions.find(q=>q.grade===anchor.grade&&q.subject===anchor.subject&&!q.reassessment&&q.skillId!==anchor.skillId);
  assert(other);
  const restoreAndRender=change=>{
   const raw=structuredClone(saved);
   change(raw.sessions.at(-1),raw.sessions.at(-2));
   c.learn=c.validateLearning(raw);
   return renderedPlan(anchor);
  };
  assert.match(restoreAndRender(()=>{}),/data-skill-comparison/);
  assert.match(renderedPlan(alternate),/data-skill-comparison/,'another question in the same skill must show the comparison');
  for(const mutate of [
   s=>{s.assisted=1;},
   s=>{s.focus.repeat=true;},
   s=>{s.focus.questionId=other.id;},
   s=>{s.mode='review';},
   s=>{delete s.focus;},
   (s,before)=>{s.time=before.time;},
   (s,before)=>{before.assisted=1;},
   (s,before)=>{before.focus.repeat=true;}
  ])assert.doesNotMatch(restoreAndRender(mutate),/data-skill-comparison/);
  const base=structuredClone(saved),remote=structuredClone(saved);
  base.sessions.pop();
  remote.sessions.at(-1).focus.questionId=other.id;
  const merged=c.mergeLearning(remote,{base,local:saved});
  assert.deepEqual(Array.from(merged.sessions.slice(-2),row=>row.focus.questionId).sort(),[saved.sessions.at(-1).focus.questionId,other.id].sort());
 }
 checks.push('The skill plan displays both scored denominators only for a fresh unassisted remeasurement after an unassisted checkpoint of the same skill. Assisted, repeated, different-skill, ambiguous and legacy unfocused results cannot become a before/after comparison.');

 // Test a true gap from the prior implementation: assistance obtained in one
 // route must remain visible when that question is later tried in another.
 const anchor=c.bank.questions.find(q=>q.grade==='g3'&&q.subject==='math'&&!q.reassessment);
 reset();c.startTargeted([anchor.id],{purpose:'practice',focusQuestionId:anchor.id});c.renderQuestion();await lc('hint');await lc('discard');reload();
 assert(c.learn.assistance[anchor.id],'training hint must persist beyond a discarded round');c.startTargeted([anchor.id],{purpose:'practice',focusQuestionId:anchor.id});await finishRound();assert.equal(c.learn.answers[anchor.id].at(-1).assisted,true);
 reset();const unit=a.skillUnit(anchor.id);a.open(unit.id,'quiz');a.act('hint');reload();
 assert(c.learn.assistance[anchor.id],'activity hint must persist before completing the activity');c.startTargeted([anchor.id],{purpose:'practice',focusQuestionId:anchor.id});await finishRound();assert.equal(c.learn.answers[anchor.id].at(-1).assisted,true);
 reset();a.open(unit.id,'quiz');assert(a.markAssistance([anchor.id]));reload();assert(c.learn.assistance[anchor.id],'activity video/coach help must persist outside the board');
 const cc=vm.createContext({view:'coach',result:null,window:{nafsLearning:api,nafsActivities:{markAssistance:a.markAssistance}}});vm.runInContext(declaration(coach,'recordShownAssistance'),cc);
 reset();cc.result={assistance:true,questionId:anchor.id,error:'unavailable'};cc.recordShownAssistance();assert(!c.learn.assistance[anchor.id]);cc.result={assistance:true,questionId:anchor.id};cc.recordShownAssistance();reload();assert(c.learn.assistance[anchor.id],'shown coach explanation must record help without an activity');
 reset();const cards=a.units().find(u=>u.kind==='bank'&&u.modes.includes('cards'));assert(cards,'actual bank must include review cards');a.open(cards.id,'cards');const cardId=a.state.active.ids[0];assert(!c.learn.assistance[cardId]);a.act('flip');reload();assert(c.learn.assistance[cardId]);assert.equal(c.learn.answers[cardId],undefined,'flipping a solution card is not a scored answer');
 reset();a.open(unit.id,'quiz');assert.equal(a.validActive({...a.state.active,done:true}),false,'damaged incomplete activity cannot be accepted as complete');
 reset();c.startTargeted([anchor.id],{purpose:'practice',focusQuestionId:anchor.id});const legacy=structuredClone(c.learn);legacy.active.hints[anchor.id]=true;delete legacy.assistance;c.learn=c.validateLearning(legacy);assert(c.learn.assistance[anchor.id],'old active hints must be migrated to durable assistance');
 reset();c.startTargeted([anchor.id],{mode:'diagnostic'});await finishRound();assert.equal(c.learn.answers[anchor.id].at(-1).assisted,false);api.markAssistance([anchor.id]);assert.equal(c.learn.answers[anchor.id].at(-1).assisted,false,'later explanation cannot rewrite a previously recorded independent answer');assert.equal(Boolean(c.learn.active.hints[anchor.id]),false);
 for(const [sourceId,aliasId]of [['expand-test-g3-math-40-a','fresh28-g3-math-40-half'],['supp-g9-math-005','fresh28-gap-supp-g9-math-005-two-roots']]){
  reset();const source=c.questionById(sourceId),alias=c.questionById(aliasId);assert.equal(source.evidenceId,alias.evidenceId,'reviewed mathematical aliases must reach the built learning bank');api.markAssistance([sourceId]);assert(c.learn.assistance[aliasId],'an equivalent wording cannot erase prior help');reload();assert(c.learn.assistance[aliasId]);
  const other=c.bank.questions.find(q=>q.skillId===source.skillId&&(q.evidenceId||q.id)!==source.evidenceId);assert(other);assert(!c.learn.assistance[other.id],'same skill with different task/quantities must not inherit help');
  const p=core.plan(c.bank,[],c.learn,source.grade,source.subject,source.id);assert(!p.independent||!p.reassessmentIds.includes(aliasId),'equivalent wording is not a new follow-up');
 }
 checks.push('Practice hints, activity hints, videos, shown coach explanations and flipped solution cards persist before completion and carry into later routes. Failed coach responses do not mark help; viewed cards do not create scores; incomplete done flags are rejected.');
 checks.push('Legacy round hints migrate; an explanation shown later never rewrites an already recorded independent answer; reviewed mathematical aliases share assistance and cannot be reused as fresh evidence.');

 // Switching paths must keep existing answers and refuse a mixed-path round.
 reset();c.startTargeted([anchor.id],{mode:'diagnostic'});await finishRound();const before=JSON.stringify(c.learn.answers);
 for(const[grade,subject]of paths){await c.selectPath(grade,subject);reload();assert.equal(c.learn.grade,grade);assert.equal(c.learn.subject,subject);assert.equal(JSON.stringify(c.learn.answers),before);assert.equal(core.parseRoute('#improvement/'+grade+'/'+subject).grade,grade);}
 const other=c.bank.questions.find(q=>q.grade==='g9'&&q.subject==='reading');assert.equal(c.startTargeted([anchor.id,other.id]).started,false);assert.equal(core.plan(c.bank,[],c.learn,'g9','reading',anchor.id),null);assert.equal(core.parseRoute('#improvement/g3/science'),null);
 checks.push('All eight path selections persist without erasing answers; mixed-path rounds and a mismatched skill URL are rejected; third-primary science cannot be selected.');
 const report={recordedAt:new Date().toISOString(),passed:true,mode:candidate?'built-routes-plus-candidate-provenance-patch':'actual-built-routes',workerSha256:createHash('sha256').update(worker).digest('hex'),questionCount:c.bank.questions.length,skillCount:journeys.reduce((n,p)=>n+p.skills,0),journeys,checks,limits:limitations};
 await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
}catch(error){const report={recordedAt:new Date().toISOString(),passed:false,mode:candidate?'candidate':'actual-built-routes',checks,completedPaths:journeys,error:String(error),limits:limitations};await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');throw error;}finally{await mf.dispose();}
