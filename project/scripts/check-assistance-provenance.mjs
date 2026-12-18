// A targeted source test by default; --built consumes the actual routed assets.
// Controlled DOM callbacks validate state semantics, not visual or device QA.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {untimedAssessmentNames} from './untimed-assessment-checks.mjs';
import {parse} from 'acorn';
import {Miniflare} from 'miniflare';
import {patchLearningProgression} from '../cloudflare/published81/answer-progression.mjs';
import {patchSkillPlanActivity} from '../cloudflare/published81/skill-activity.mjs';
import {patchLearningAssistance,patchSkillPlanAssistance} from '../cloudflare/published81/assistance-provenance.mjs';
import {review81Statements} from './generate-review81-schema.mjs';

const root=path.resolve(import.meta.dirname,'..'),built=process.argv.includes('--built');
const output=path.resolve(process.argv.find((a,i)=>i>1&&!a.startsWith('--'))||'.sites-runtime/assistance-provenance.json');
let mf;
function walk(node,visit){if(!node||typeof node!=='object')return;visit(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(n=>walk(n,visit));else if(value&&typeof value==='object')walk(value,visit);}
function declaration(code,name){let found;walk(parse(code,{ecmaVersion:'latest'}),n=>{if(n.type==='FunctionDeclaration'&&n.id?.name===name)found=code.slice(n.start,n.end);else if(n.type==='VariableDeclarator'&&n.id?.name===name)found='var '+name+'='+code.slice(n.init.start,n.init.end)+';';});assert(found,'missing actual function '+name);return found;}
function apiMethod(code,name){let found;walk(parse(code,{ecmaVersion:'latest'}),n=>{if(n.type==='AssignmentExpression'&&n.left.type==='MemberExpression'&&n.left.object.name==='window'&&n.left.property.name==='nafsLearning'){const property=n.right.properties.find(p=>p.key?.name===name);if(property)found=code.slice(property.value.start,property.value.end);}});assert(found,'missing actual API '+name);return '('+found+')';}
try{
 let learning,plan;
 if(built){
  const assets=path.join(root,'dist/client');
  mf=new Miniflare({cf:false,telemetry:{enabled:false},modules:true,script:await fs.readFile(path.join(root,'dist/server/index.js'),'utf8'),compatibilityDate:'2026-05-22',d1Databases:{DB:'assistance-local-check'},bindings:{NAFS_REVIEW81_PRIVATE:'1',REVIEW81_OWNER_EMAIL:'owner@example.test'},serviceBindings:{ASSETS:async request=>{let name=decodeURIComponent(new URL(request.url).pathname);if(name.endsWith('/'))name+='index.html';if(!path.extname(name))name+='.html';const file=path.resolve(assets,'.'+name);if(!file.startsWith(assets+path.sep))return new Response('',{status:404});try{return new Response(await fs.readFile(file));}catch{return new Response('',{status:404});}}}});
  const db=await mf.getD1Database('DB');for(const sql of(await review81Statements({includeSeeds:true})).statements)await db.prepare(sql).run();
  async function get(route){const response=await mf.dispatchFetch('https://assistance.test'+route,{headers:{'oai-authenticated-user-id':'assistance-fixture','oai-authenticated-user-email':'owner@example.test'}});assert.equal(response.status,200,route);return response.text();}
  [learning,plan]=await Promise.all(['/easy-learning.js','/easy-improvement.js'].map(get));
 }else{
  learning=patchLearningAssistance(patchLearningProgression(await fs.readFile(path.join(root,'static-snapshot/assets/learning.js'),'utf8')));
  plan=patchSkillPlanAssistance(patchSkillPlanActivity(await fs.readFile(path.join(root,'static-snapshot/assets/improvement.js'),'utf8')));
 }
 parse(learning,{ecmaVersion:'latest'});parse(plan,{ecmaVersion:'latest'});
 const q={id:'q1',evidenceId:'q1',grade:'g3',subject:'math',skillId:'s1',skill:'مهارة',question:'سؤال أول',correct:0};
 const bank={questions:[q,{...q,id:'q2',evidenceId:'q2',question:'سؤال ثان'},{...q,id:'q3',evidenceId:'q3',question:'سؤال ثالث'},{...q,id:'q4',evidenceId:'q4',question:'بديل جديد',reassessment:true}]};
 const snapshots=[];
 const c=vm.createContext({crypto:webcrypto,Date,Math,console,bank,learn:null,learningBaseline:null,gradeIds:['g3','g6','g9'],subjectNames:{math:'الرياضيات',reading:'القراءة',science:'العلوم'},labels:{practice:'تدريب',test:'اختبار',diagnostic:'قياس',review:'مراجعة'},practiceScreen:'',lastResult:null,go(){},toast(){},resumeRound(){},learningStore:{write:operation=>{snapshots.push(structuredClone(operation.local));return Promise.resolve(true);}}});
 const learningNames=[...untimedAssessmentNames(learning),'initial','questionById','safeText','copyLearning','validateLearning','reserveExposure','reserveAssistance','save','startTargeted','record','answerKey','sessionKey','mergeRows','mergeLearning'];
 if(built)learningNames.push('sectionedSubjects','sectionedMinutes','sectionedRoundIndex','normalizeSectionedPractice','mergeSectionedPractice','sameSectionedRound','conflictingSectionedWrite','mergeSectionedRound','restoreSectionedPractice');
 for(const name of learningNames)vm.runInContext(declaration(learning,name),c);
 c.learn=c.initial();c.learningBaseline=c.initial();
 const markAssistance=vm.runInContext(apiMethod(learning,'markAssistance'),c),recordRound=vm.runInContext(apiMethod(learning,'recordRound'),c);
 function page(){const handlers={},windowHandlers={},calls=[];const window={nafsLearning:{context:()=>({bank,grade:'g3',subject:'math'}),getState:()=>c.learn,markAssistance,startTargeted:(ids,options)=>calls.push({ids,options})},addEventListener:(type,listener)=>windowHandlers[type]=listener,dispatchEvent(){}};vm.runInNewContext(plan,{window,document:{addEventListener:(type,listener)=>handlers[type]=listener},$:()=>({}),Event:class{},view:'improvement'});return{handlers,windowHandlers,calls,core:window.NafsImprovementCore};}
 const click=page=>page.handlers.click({target:{closest:()=>({hasAttribute:name=>name==='data-improve-start',dataset:{improveStart:'q1',improvePurpose:'practice'}})}});
 const before=page();before.handlers.toggle({target:{matches:()=>true,open:true,dataset:{improveExplanation:'q1'}}});await Promise.resolve();click(before);
 assert.deepEqual(Array.from(before.calls[0].options.assistedIds),['q1']);assert(c.learn.assistance.q1);assert(c.learn.exposed.q1);
 c.learn=c.validateLearning(structuredClone(snapshots.at(-1)));c.learningBaseline=c.copyLearning(c.learn);
 const after=page();click(after);assert.deepEqual(Array.from(after.calls[0].options.assistedIds),['q1'],'reload must retain solved-example assistance');
 const call=after.calls[0];c.startTargeted(call.ids,call.options);const response={choice:0,recorded:false};c.record(q,response,c.learn.active);assert.equal(c.learn.answers.q1.at(-1).assisted,true);assert.equal(c.learn.active.hints.q1,true);
 const follow=after.core.plan(bank,[],c.learn,'g3','math','q1');assert(follow.independent);assert.deepEqual(Array.from(follow.reassessmentIds),['q4']);c.learn.active=null;c.startTargeted(['q4'],{focusQuestionId:'q1',purpose:'reassessment'});c.record(bank.questions[3],{choice:0,recorded:false},c.learn.active);assert.equal(c.learn.answers.q4.at(-1).assisted,false);assert.equal(Object.keys(c.learn.active.hints).length,0);
 c.learn.active=null;recordRound(['q1','q4'],{q1:{choice:0},q4:{choice:0}},false,{source:'activity',roundId:'round-1'});assert.equal(c.learn.answers.q1.at(-1).assisted,true);assert.equal(c.learn.answers.q4.at(-1).assisted,false);assert.equal(c.learn.sessions.at(-1).assisted,1);
 const remote={...c.initial(),assistance:{q2:10},exposed:{q2:10}};const merged=c.mergeLearning(remote,{base:c.initial(),local:c.learn});assert(merged.assistance.q1);assert.equal(merged.assistance.q2,10);
 const normalized=c.validateLearning({...c.initial(),assistance:{q2:5,q3:-1,unknown:10}});assert.equal(normalized.assistance.q2,5);assert.equal(normalized.exposed.q2,5);assert.equal(normalized.assistance.q3,undefined);assert.equal(normalized.assistance.unknown,undefined);
 assert.equal(Object.keys(c.validateLearning({...c.initial(),assistance:undefined}).assistance).length,0,'legacy state must migrate without fabricated assistance');
 const video=page();video.windowHandlers['nafs-video-open']({detail:{kind:'question',id:'q3'}});assert(c.learn.assistance.q3);
 c.learn=c.initial();c.learningBaseline=c.initial();assert.equal(Object.keys(c.learn.assistance).length,0,'reset/new learner must not inherit help');
 const report={recordedAt:new Date().toISOString(),passed:true,mode:built?'actual-built-routes':'candidate-patched-source',checks:['Solved-example assistance and exposure survive save, normalization and reload.','The retried question remains assisted, while an unseen follow-up is independent and unassisted.','Activity item flags and session totals agree with durable assistance.','Cross-tab merge, old-state migration, invalid identifiers, video assistance and learner reset preserve the contract.'],limits:['Controlled execution of real handlers; no hosted browser or physical-device acceptance.','A displayed example is tracked only within the saved learner state; exposure outside the application is unknown.']};
 await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
}finally{if(mf)await mf.dispose();}
