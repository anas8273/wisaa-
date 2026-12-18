import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {parse} from 'acorn';
import {Miniflare} from 'miniflare';
import {review81Statements} from './generate-review81-schema.mjs';
import {additionalReviews,patchReviewedDistractors,reviewedOptionEvidence,reviewedOptionRuntime} from '../cloudflare/published81/reviewed-distractors.mjs';
import {generatedMathOptionReasons} from '../cloudflare/published81/generated-math-option-reasons.mjs';
import {readingFreshItems} from '../cloudflare/published81/reading-fresh-items.mjs';
import {readingOptionEdits} from '../cloudflare/published81/reading-option-balance.mjs';
import {scienceFreshItems} from '../cloudflare/published81/science-fresh-items.mjs';
import originalReviews from '../cloudflare/published81/distractor-reviews.json' with {type:'json'};
import readingReviews from '../cloudflare/published81/reading-distractor-reviews.json' with {type:'json'};
import scienceReviews from '../cloudflare/published81/science-distractor-reviews.json' with {type:'json'};

const root=path.resolve(import.meta.dirname,'..'),origin='https://reviewed-distractors.test';
const output=path.resolve(process.argv.slice(2).find(argument=>!argument.startsWith('--'))||'.sites-runtime/reviewed-distractors.json');
const mode=process.argv.includes('--baseline')?'baseline':process.argv.includes('--candidate')?'source-transform-on-routed-baseline':'built-routes';
const worker=await fs.readFile(path.join(root,'dist/server/index.js'));
const assets=path.join(root,'dist/client');
const mf=new Miniflare({
 cf:false,telemetry:{enabled:false},modules:true,script:worker.toString(),compatibilityDate:'2026-05-22',
 d1Databases:{DB:'reviewed-distractors-isolated'},bindings:{NAFS_REVIEW81_PRIVATE:'1',REVIEW81_OWNER_EMAIL:'owner@example.test'},
 serviceBindings:{ASSETS:async request=>{
  let name=decodeURIComponent(new URL(request.url).pathname);
  if(name.endsWith('/'))name+='index.html';
  if(!path.extname(name))name+='.html';
  const file=path.resolve(assets,'.'+name);
  if(!file.startsWith(assets+path.sep))return new Response('',{status:404});
  try{return new Response(await fs.readFile(file));}catch{return new Response('',{status:404});}
 }},
});
const report={
 passed:false,mode,workerSha256:createHash('sha256').update(worker).digest('hex'),checks:[],
 limits:[
  'Executed learner code with a controlled DOM. Authored coverage is sealed to each exact question and options. Generated coverage counts verified calculations, without claiming educator approval.',
  'The generated solver covers only its registered stems and option formats and skips inconsistent variants.',
  'UI gating does not make the public self-study bank a secure examination.',
 ],
};
async function get(route){
 const response=await mf.dispatchFetch(origin+route,{headers:{'oai-authenticated-user-id':'distractor-fixture','oai-authenticated-user-email':'owner@example.test'}});
 assert.equal(response.status,200,route);
 return /\.(?:js|svg)$/.test(route)?response.text():response.json();
}
function extract(code,names){
 const tree=parse(code,{ecmaVersion:'latest'});
 const script=tree.body.find(item=>item.expression?.callee?.type==='ArrowFunctionExpression').expression.callee.body.body;
 return names.map(name=>{
  for(const item of script){
   if(item.type==='FunctionDeclaration'&&item.id?.name===name)return code.slice(item.start,item.end);
   const value=item.declarations?.find(decl=>decl.id.name===name);
   if(value)return 'var '+code.slice(value.start,value.end)+';';
  }
  throw Error('Missing learner declaration '+name);
 }).join('\n');
}

try{
 const db=await mf.getD1Database('DB');
 for(const sql of(await review81Statements({includeSeeds:true})).statements)await db.prepare(sql).run();
 let [learning,...banks]=await Promise.all(['/easy-learning.js','/questions.json','/easy-supplemental-v2.json','/reassessment.json','/easy-practice-v2.json'].map(get));
 if(mode==='source-transform-on-routed-baseline'){
  if(learning.includes('function reviewedOptionNotes(')&&!learning.includes('function loadReviewedOptionEvidence(')){
   const evidenceDeclaration=extract(learning,['reviewedOptionEvidence']).slice(4,-1);
   const immediateEntries=Object.entries(reviewedOptionEvidence).filter(([id])=>!Object.hasOwn(additionalReviews,id));
   learning=learning.replace(evidenceDeclaration,()=> 'reviewedOptionEvidence='+JSON.stringify(Object.fromEntries(immediateEntries)));
   learning=learning.replace(extract(learning,['reviewedOptionNotes']),()=>reviewedOptionRuntime);
   learning=learning.replaceAll('reviewedOptionNotes(q)','reviewedOptionNotes(q,true)');
  }else if(!learning.includes('function reviewedOptionNotes('))learning=patchReviewedDistractors(learning);
 }
 assert.match(learning,/function reviewedOptionNotes\(/,'Learner code did not offer reviewed rationales per option');
 const node=()=>({classList:{add(){},toggle(){}},setAttribute(){},focus(){},scrollIntoView(){}});
 const document={activeElement:null,createElement:()=>({
  dataset:{},setAttribute(key,value){this[key]=value;},removeAttribute(key){delete this[key];},
 })};
 const area={innerHTML:'',querySelector:()=>node()},form=node();
 const esc=value=>String(value).replace(/[&<>"']/g,letter=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[letter]));
 const context=vm.createContext({
  Date,Math,document,learn:null,bank:null,area,resources:[],practiceScreen:'',lastResult:null,
  gradeIds:['g3','g6','g9'],grades:{g3:'الثالث',g6:'السادس',g9:'الثالث المتوسط'},
  letters:['أ','ب','ج','د'],esc,numberSpan:esc,ar:String,icon:()=>'',window:{scrollTo(){}},
  $:selector=>selector==='#answerForm'?form:node(),$$:()=>[],
  practiceSetup(){area.innerHTML='setup';},save:()=>Promise.resolve(true),toast(){},
 });
 vm.runInContext(extract(learning,['labels','subjectNames','mergeBanks','questionById','reviewedOptionEvidence','reviewedOptionNotes','pendingOptionReviews','loadReviewedOptionEvidence','showDeferredOptionReview','firstUnanswered','isAssessment','roundLabel','optionOrder','renderQuestion','record','finish','renderResult','sessionGroups','resultFollowup','titleBlock']),context);
 context.bank=context.mergeBanks(...banks);
 const evidence=context.reviewedOptionEvidence;
 const deferredIds=Object.keys(additionalReviews);
 for(const id of deferredIds)assert(!Object.hasOwn(evidence,id),'Learner startup contains '+id);
 report.startup={bytes:Buffer.byteLength(learning),gzipBytes:gzipSync(learning).length,inlineItems:Object.keys(evidence).length,deferredItems:deferredIds.length};
 const requested=new Map();
 const requestReview=async(route,options)=>{
  assert.equal(options.credentials,'same-origin');
  const id=/^\/question-option-review\/([a-z0-9-]+)\.json$/.exec(route)?.[1];assert(id,route);
  requested.set(id,(requested.get(id)||0)+1);
  if(mode==='source-transform-on-routed-baseline')return Response.json({id,review:additionalReviews[id]});
  return mf.dispatchFetch(origin+route,{headers:{'oai-authenticated-user-id':'distractor-fixture','oai-authenticated-user-email':'owner@example.test'}});
 };
 context.fetch=requestReview;
 const sample=deferredIds[0],sampleQuestion=context.questionById(sample);
 const fakeDetails=()=>{
  const body={dataset:{},textContent:'',innerHTML:''},summary={focus(){document.activeElement=this;}};
  return {body,summary,retry:null,dataset:{reviewQuestion:sample},isConnected:true,
   querySelector(selector){return ({'[data-review-body]':body,'summary':summary,'[data-retry-option-review]':this.retry})[selector];},
   append(control){this.retry=control;control.remove=()=>{this.retry=null;};},remove(){this.removed=true;},
  };
 };
 const first=fakeDetails(),second=fakeDetails();let failures=0;
 context.fetch=async()=>{failures++;throw Error('offline');};
 assert(context.reviewedOptionNotes(sampleQuestion,true).includes('data-review-question'));
 assert.equal(failures,0,'Rendering starts no network traffic');
 await context.showDeferredOptionReview(first);
 const retry=first.retry;
 if(mode==='built-routes'||retry){
  assert.equal(retry?.textContent,'أعد المحاولة');
  assert.match(first.body.textContent,/تعذّر تحميل/u);
  document.activeElement=retry;
 }else assert(first.body.innerHTML.includes('data-retry-option-review'));
 context.fetch=requestReview;
 const openBoth=Promise.all([context.showDeferredOptionReview(first),context.showDeferredOptionReview(second)]);
 if(retry){assert.equal(first.retry,retry);assert.equal(document.activeElement,retry);assert.equal(retry['aria-disabled'],'true');}
 await openBoth;
 if(retry){assert.equal(first.retry,null);assert.equal(document.activeElement,first.summary);}
 assert.equal(requested.get(sample),1,'Simultaneous opens share one request');
 assert(first.body.innerHTML.includes('<ul>')&&second.body.innerHTML.includes('<ul>'));
 await context.showDeferredOptionReview(fakeDetails());
 assert.equal(requested.get(sample),1,'Reopening uses the session cache');
 for(let start=0;start<deferredIds.length;start+=6){
  await Promise.all(deferredIds.slice(start,start+6).map(async id=>{
   assert.deepEqual(JSON.parse(JSON.stringify(await context.loadReviewedOptionEvidence(id))),additionalReviews[id],id);
  }));
 }
 if(mode==='built-routes'){
  const testRoute=(route,method='GET')=>mf.dispatchFetch(origin+route,{method,headers:{Origin:origin,'oai-authenticated-user-id':'distractor-fixture','oai-authenticated-user-email':'owner@example.test'}});
  const validRoute='/question-option-review/'+sample+'.json';
  assert.equal((await testRoute(validRoute,'POST')).status,405);
  assert.equal((await testRoute('/question-option-review/unknown.json')).status,404);
  const head=await testRoute(validRoute,'HEAD');assert.equal(head.status,200);assert.equal(await head.text(),'');
 }
 report.checks.push('New records travel separately when an eligible learner opens an explanation. Concurrent opens share a request, failed requests can be retried, and reopening uses cached evidence.');
 const entries=Object.entries(evidence);
 const reviewIds=[...Object.keys(originalReviews),...Object.keys(readingReviews),...Object.keys(scienceReviews),...Object.keys(additionalReviews)];
 assert.equal(new Set(reviewIds).size,reviewIds.length,'Conflicting authored review IDs');
 assert.deepEqual(Object.keys(evidence).sort(),reviewIds.sort());
 const paths=new Map(),previousAuthoredPaths=new Map(),transferPaths=new Map(),freshSciencePaths=new Map(),linkedReadingPaths=new Map();
 const newReadingPaths=new Map(),newSciencePaths=new Map(),supplementPaths=new Map();
 const skillsByPath=new Map(),baselineSkillsByPath=new Map();
 const transferById=new Map(readingFreshItems.map(item=>[item.id,item]));
 const scienceById=new Map(scienceFreshItems.map(item=>[item.id,item]));
 for(const [id,review] of entries){
  const question=context.questionById(id);
  assert(question,id);
  const key=question.grade+'/'+question.subject;
  paths.set(key,(paths.get(key)||0)+1);
  const originalReading=transferById.get(id),originalScience=scienceById.get(id);
  const authoredScience=Object.hasOwn(scienceReviews,id);
  const inTestBank=id.startsWith('test-')&&!Object.hasOwn(originalReviews,id);
  let scopedPaths;
  if(Object.hasOwn(additionalReviews,id)) scopedPaths=supplementPaths;
  else if(Object.hasOwn(originalReviews,id)) scopedPaths=previousAuthoredPaths;
  else if(originalReading) scopedPaths=transferPaths;
  else if(originalScience) scopedPaths=freshSciencePaths;
  else if(authoredScience) scopedPaths=newSciencePaths;
  else if(inTestBank) scopedPaths=newReadingPaths;
  else scopedPaths=linkedReadingPaths;
  scopedPaths.set(key,(scopedPaths.get(key)||0)+1);
  const skill=question.skillId||question.skill;
  if(!skillsByPath.has(key)) skillsByPath.set(key,new Set());
  skillsByPath.get(key).add(skill);
  if(!inTestBank){
   if(!baselineSkillsByPath.has(key)) baselineSkillsByPath.set(key,new Set());
   baselineSkillsByPath.get(key).add(skill);
  }
  assert.equal(question.question,review.question,id);
  assert.equal(question.correct,review.correct,id);
  assert.equal(JSON.stringify(question.options),JSON.stringify(review.options),id);
  assert.equal(JSON.stringify(question.stimulus??null),JSON.stringify(review.stimulus??null),id);
  assert.equal(Boolean(question.passage),review.passage!==null,id);
  const markup=context.reviewedOptionNotes(question);
  assert.equal((markup.match(/<li>/g)||[]).length,4,id);
  assert.equal(review.reasons.length,4);
  assert.equal(new Set(review.reasons).size,4);
  assert(review.reasons.every(reason=>typeof reason==='string'&&reason.length>=20));
  review.reasons.forEach(reason=>assert(markup.includes(esc(reason)),id));
  assert.equal(context.reviewedOptionNotes({...question,question:question.question+'؟'}),'');
  assert.equal(context.reviewedOptionNotes({...question,correct:(question.correct+1)%4}),'');
  assert.equal(context.reviewedOptionNotes({...question,options:[...question.options].reverse()}),'');
  assert.equal(context.reviewedOptionNotes({...question,stimulus:{...question.stimulus,caption:'تغيرت بيانات السؤال'}}),'',id);
  if(question.stimulus)assert.equal(context.reviewedOptionNotes({...question,stimulus:null}),'',id);
  if(question.passage){
   const passage=context.bank.passages[question.passage];
   context.bank.passages[question.passage]={...passage,title:passage.title+' آخر'};
   assert.equal(context.reviewedOptionNotes(question),'');
   context.bank.passages[question.passage]={...passage,body:passage.body+' نص إضافي'};
   assert.equal(context.reviewedOptionNotes(question),'');
   context.bank.passages[question.passage]=passage;
  }
  if(originalReading){
   assert.equal(question.question,originalReading.question,id);
   const edit=readingOptionEdits[id];
   if(edit)assert.equal(edit.before[edit.correct],originalReading.proof.expected,id+'/source key');
   const expected=edit?.edits[question.correct]?.text??originalReading.proof.expected;
   assert.equal(question.options[question.correct],expected,id+'/current key');
   assert.equal(question.proof.expected,expected,id+'/current proof');
   assert(question.question.includes(originalReading.proof.excerpt),id);
   assert.equal(context.reviewedOptionNotes({...question,question:question.question.replace(originalReading.proof.excerpt,'نص بديل')}),'');
   assert.equal(context.reviewedOptionNotes({...question,passage:'unrelated-passage'}),'');
  }
  if(originalScience){
   assert.equal(question.question,originalScience.question,id);
   assert.equal(question.options[question.correct],originalScience.proof.expected,id);
  }
  if(authoredScience){
   assert.equal(question.subject,'science',id);
   assert.equal(question.passage??null,null,id);
   const {source,checkedOn}=scienceReviews[id];
   const publisher=new URL(source).hostname.replace(/^www\./,'');
   assert(['openstax.org','eia.gov','usgs.gov','nps.gov','genome.gov','itl.nist.gov','spaceplace.nasa.gov','science.nasa.gov'].includes(publisher),id);
   assert.match(checkedOn,/^20\d{2}-\d{2}-\d{2}$/);
   assert(!Object.hasOwn(review,'source')&&!Object.hasOwn(review,'checkedOn'),id);
   if(inTestBank)assert.match(id,/^test-g[69]-science-\d+$/);
  }
  if(scopedPaths===linkedReadingPaths||scopedPaths===newReadingPaths){
   if(inTestBank)assert.match(id,/^test-g[369]-reading-\d+$/);
   else assert.match(id,/^(?:supp-g[369]-reading-00[12]|practice-g[369]-reading-0(?:0[1-9]|10))$/);
   assert(Object.hasOwn(readingReviews,id)&&question.subject==='reading'&&!question.reassessment&&question.passage,id);
   assert.equal(context.reviewedOptionNotes({...question,passage:null}),'');
  }
 }
 assert.equal(paths.size,8);
 assert.equal(previousAuthoredPaths.size,8);
 assert([...previousAuthoredPaths.values()].every(count=>count===2));
 assert.deepEqual(Object.fromEntries(transferPaths),{'g3/reading':4,'g6/reading':4,'g9/reading':4});
 assert.deepEqual(Object.fromEntries(freshSciencePaths),{'g6/science':16,'g9/science':16});
 assert.deepEqual(Object.fromEntries(linkedReadingPaths),{'g3/reading':12,'g6/reading':12,'g9/reading':12});
 assert.deepEqual(Object.fromEntries(newReadingPaths),{'g3/reading':12,'g6/reading':12,'g9/reading':12});
 assert.deepEqual(Object.fromEntries(newSciencePaths),{'g6/science':10,'g9/science':10});
 report.authoredPaths=Object.fromEntries(paths);
 report.authoredSkillsByPath=Object.fromEntries([...skillsByPath].map(([key,skills])=>[key,skills.size]));
 report.newlyCoveredSkillsByPath=Object.fromEntries([...skillsByPath].map(([key,skills])=>
  [key,[...skills].filter(skill=>!baselineSkillsByPath.get(key)?.has(skill)).length]));
 report.bankQuestions=context.bank.questions.length;
 report.authoredItems=entries.length;
 report.authoredOptions=entries.length*4;
 report.authoredReadingTransferItems=readingFreshItems.length;
 report.authoredLinkedReadingItems=Object.keys(readingReviews).length-readingFreshItems.length;
 report.newReadingTestItems=Object.fromEntries(newReadingPaths);
 report.newScienceTestItems=Object.fromEntries(newSciencePaths);
 report.authoredScienceItems=Object.keys(scienceReviews).length;
 report.authoredScienceSources=new Set(Object.values(scienceReviews).map(review=>review.source)).size;
 report.checks.push('All authored items match served text, options, key and passage. Publisher references cover all science items. Added 36 reading and 20 science items from the main test bank. A mismatch hides the review.');

 const scienceValues=id=>context.questionById(id).question.match(/\d+/g).map(Number);
 const scienceKey=id=>{const question=context.questionById(id);return question.options[question.correct];};
 const [forceA,forceB]=scienceValues('fresh28-g6-science-equal-mass-force');
 const [right,left]=scienceValues('fresh28-g6-science-balanced-forces');
 const [distance,elapsed]=scienceValues('fresh28-g9-science-average-stop');
 assert.equal(forceB/forceA,2);
 assert.equal(scienceKey('fresh28-g6-science-equal-mass-force'),'تسارع B ضعف تسارع A');
 assert.equal(right-left,0);
 assert.equal(scienceKey('fresh28-g6-science-balanced-forces'),'صفر؛ لأن القوة المحصلة صفر');
 assert.equal(scienceKey('fresh28-g9-science-average-stop'),distance/elapsed+' م/ث');
 report.checks.push('Three science keys cross-check independently from the numbers in served stems using net force, equal-mass acceleration and average speed.');

 // Use the existing independent printed-stem audit as a second oracle.
 const oracleSource=await fs.readFile(path.join(root,'scripts/check-content-complete.mjs'),'utf8');
 const oracleStart=oracleSource.indexOf('const normalize='),oracleEnd=oracleSource.indexOf('\nconst ids=new Set()');
 assert(oracleStart>0&&oracleEnd>oracleStart);
 const oracle=vm.runInNewContext(oracleSource.slice(oracleStart,oracleEnd).replace('export function solvePrintedQuestion','function solvePrintedQuestion')+'\n;({normalize,numeric,solvePrintedQuestion});',{assert});
 const generated=context.bank.questions.filter(question=>question.generation);
 assert.equal(generated.length,768);
 const coveredFamilies=new Map();
 for(const question of generated){
  const family=question.grade+'/'+question.generation.family;
  const markup=context.reviewedOptionNotes(question);
  const reasons=generatedMathOptionReasons(question);
  coveredFamilies.set(family,(coveredFamilies.get(family)||0)+1);
  const solved=oracle.solvePrintedQuestion(question);
  assert(solved,question.id);
  const matches=question.options.flatMap((option,index)=>{
   const numeric=oracle.numeric(option);
   return (solved.text?oracle.normalize(option)===solved.text:numeric&&Math.abs(numeric.value-solved.value)<1e-8)?[index]:[];
  });
  assert.deepEqual(matches,[question.correct],question.id);
  assert.equal(reasons?.length,4,question.id);
  assert.equal(new Set(reasons).size,4,question.id);
  assert(reasons.every(reason=>reason.length>=20&&!/NaN|Infinity/.test(reason)),question.id);
  assert.equal((markup.match(/<li>/g)||[]).length,4,question.id);
  assert.equal((markup.match(/ · صحيح<p>/g)||[]).length,1,question.id);
  for(const reason of reasons)assert(markup.includes(esc(reason)),question.id);
  const alteredKey={...question,correct:(question.correct+1)%4};
  assert.equal(context.reviewedOptionNotes(alteredKey),'',question.id);
  const options=[...question.options];options[(question.correct+1)%4]=options[question.correct];
  assert.equal(context.reviewedOptionNotes({...question,options}),'',question.id);
  options[(question.correct+1)%4]+=' سم';
  assert.equal(context.reviewedOptionNotes({...question,options}),'',question.id);
 }
 assert.equal(coveredFamilies.size,24);
 assert([...coveredFamilies.values()].every(count=>count===32));
 const geometry=generated.filter(question=>['area','pythagoras'].includes(question.generation.family));
 assert.equal(geometry.length,64);
 for(const question of geometry){
  const [a,b]=question.question.match(/\d+/g),rectangle=question.generation.family==='area';
  const image=await get('/'+question.stimulus.src);
  const marks=Array.from(image.matchAll(/<text\b[^>]*>([^<]+)<\/text>/g),match=>match[1]);
  assert.deepEqual(marks,rectangle?[a+' m',b+' m']:[a+' cm',b+' cm','?'],question.id);
  assert(image.includes(rectangle?'<rect x="95"':'<path d="M100 108H117V125"'),question.id);
  assert(image.includes('aria-label="'+question.stimulus.alt+'"'),question.id);
  assert.equal(context.reviewedOptionNotes({...question,stimulus:null}),'');
  for(const change of [{src:'figures/unrelated.svg'},{alt:question.stimulus.alt+' تغير'},{caption:''}]){
   assert.equal(context.reviewedOptionNotes({...question,stimulus:{...question.stimulus,...change}}),'',question.id);
  }
 }
 report.generatedGeometryFigures=geometry.length;
 const decimal=context.questionById('gen27-g6-math-decimal-add-01');
 const fraction=context.questionById('gen27-g6-math-fraction-add-01');
 const equation=context.questionById('gen27-g9-math-equation-01');
 const mean=context.questionById('gen27-g6-math-mean-01');
 const time=context.questionById('gen26-g3-math-time-01');
 for(const mutated of [
  {...decimal,id:'gen27-g6-math-decimal-add-33'},
  {...decimal,id:'test-decimal-1'},
  {...decimal,generation:{...decimal.generation,version:1}},
  {...decimal,question:decimal.question.replace(/\d/,number=>number+'²')},
  {...decimal,question:decimal.question.replace('1.25','11.25')},
  {...fraction,options:fraction.options.map((option,index)=>index===fraction.correct?'6/14':option)},
  {...equation,generation:{...equation.generation,family:'slope'}},
  {...equation,stimulus:{type:'image'}},
  {...mean,stimulus:{...mean.stimulus,rows:mean.stimulus.rows.slice(0,2)}},
  {...mean,stimulus:{...mean.stimulus,columns:['عدد الصفحات','اليوم']}},
  {...time,options:time.options.map((option,index)=>index===time.correct?'8:75':option)},
 ]) assert.equal(context.reviewedOptionNotes(mutated),'',mutated.id);
 const alteredMetadata={...equation,generation:{...equation.generation,params:{a:999},expected:'bogus'}};
 assert.equal(context.reviewedOptionNotes(alteredMetadata),context.reviewedOptionNotes(equation));
 report.generatedItems=generated.length;
 report.generatedOptions=report.generatedItems*4;
 report.generatedFamilies=Object.fromEntries(coveredFamilies);
 report.generatedExcluded=0;
 report.optionExplanations=report.authoredOptions+report.generatedOptions;
 const coverage=new Map(),missing=[];
 for(const q of context.bank.questions){
  const route=q.grade+'/'+q.subject;
  if(!coverage.has(route))coverage.set(route,{total:0,covered:0,choices:0});
  const group=coverage.get(route);group.total++;
  const html=context.reviewedOptionNotes(q);
  if(!html){missing.push(q.id);continue;}
  assert.equal((html.match(/<li>/g)||[]).length,4,q.id);
  assert.equal((html.match(/ · صحيح<p>/g)||[]).length,1,q.id);
  group.covered++;group.choices+=4;
 }
 report.coverageByPath=Object.fromEntries(coverage);
 report.uncoveredIds=missing;
 report.coveredItems=context.bank.questions.length-missing.length;
 report.newlyCoveredByPath=Object.fromEntries(supplementPaths);
 assert.equal(report.coveredItems*4,report.optionExplanations);
 assert.deepEqual(missing,[],'Missing per-choice explanations on learner routes');
 report.checks.push('768 generated items match the independent printed-stem oracle and have a distinct reason for all four choices. All 64 geometry SVGs agree with the written measurements, and wrong figure metadata, family, stem, units, format, key, duplicates or incomplete tables suppress the rationales.');

 function round(question,modeName){
  context.learn={answers:{},assistance:{},sessions:[],active:{
   grade:question.grade,subject:question.subject,mode:modeName,ids:[question.id],index:0,
   responses:{},hints:{},orders:{[question.id]:[0,1,2,3]},started:Date.now(),finished:false,
  }};
  context.renderQuestion();
 }
 const authored=context.questionById('test-g3-math-21');
 const reading=context.questionById('fresh28-g6-reading-12-repair');
 const linkedReading=context.questionById('practice-g9-reading-001');
 const science=context.questionById('fresh28-g9-science-average-stop');
 const triangle=context.questionById('gen27-g9-math-pythagoras-01');
 const newReading=context.questionById('test-g9-reading-18');
 const newScience=context.questionById('test-g6-science-58');
 for(const [question,reasons] of [[authored,evidence[authored.id].reasons],[reading,evidence[reading.id].reasons],
  [linkedReading,evidence[linkedReading.id].reasons],[science,evidence[science.id].reasons],
  [newReading,evidence[newReading.id].reasons],[newScience,evidence[newScience.id].reasons],
  [equation,generatedMathOptionReasons(equation)],[triangle,generatedMathOptionReasons(triangle)],
  ...Array.from(supplementPaths.keys(),key=>{
   const q=context.bank.questions.find(item=>item.grade+'/'+item.subject===key&&Object.hasOwn(additionalReviews,item.id));
   return [q,additionalReviews[q.id].reasons];
  })]){
  const wrong=(question.correct+1)%4;
  const noDisclosure=()=>{assert(!area.innerHTML.includes('review-option-notes'));assert(!area.innerHTML.includes(esc(reasons[wrong])));};
  const showsReasons=()=>{assert(area.innerHTML.includes('review-option-notes'));assert(area.innerHTML.includes(esc(reasons[wrong])));};
  round(question,'practice');noDisclosure();
  form.onchange({target:{value:String(wrong)}});context.renderQuestion();noDisclosure();
  assert.equal(context.learn.active.responses[question.id].locked,false);
  form.onsubmit({preventDefault(){}});
  assert(context.learn.active.responses[question.id].locked);showsReasons();

  round(question,'test');noDisclosure();
  form.onchange({target:{value:String(wrong)}});context.renderQuestion();noDisclosure();
  assert(context.learn.active.responses[question.id].locked);
  context.renderResult();noDisclosure();
  context.finish();assert(context.learn.active.finished);showsReasons();
  assert.equal(context.learn.sessions[0].score,0);
  assert.equal(context.learn.sessions[0].total,1);
 }
 assert.doesNotMatch(await get('/classroom.js'),/reviewedOptionEvidence|review-option-notes/);
 report.checks.push('The actual authored and generated learner forms reveal rationales only after a checked practice response or a finalized assessment. The classroom asset remains unaffected.');
 report.passed=true;
}catch(error){report.error=String(error.stack||error);}
finally{
 await fs.mkdir(path.dirname(output),{recursive:true});
 await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({passed:report.passed,checks:report.checks.length,error:report.error}));
 await mf.dispose();
 if(!report.passed)process.exitCode=1;
}
