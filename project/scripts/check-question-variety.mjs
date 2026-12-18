import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {additionalCatalog,validateComputedQuestion,registerAdditionalQuestions,extendQuestionResponse,patchVarietyClient} from '../cloudflare/published81/question-variety.mjs';
import {createQuestionSelection} from '../cloudflare/published81/question-selection.mjs';
import {files} from '../cloudflare/published81/modules/pdf-assets.js';
const correctedBase=extendQuestionResponse('/questions.json',JSON.parse(await readFile('static-snapshot/assets/questions.json','utf8'))).questions.find(q=>q.id==='test-g6-math-31');
assert.deepEqual(correctedBase.options,['4/10','4/5','3/10','3/5']);assert.equal(correctedBase.correct,1);
const projected=extendQuestionResponse('/easy-plan-resource-index.json',{questions:[{id:'test-g6-math-31',grade:'g6',subject:'math',skill:'جمع الكسور'}],units:[]});
assert.equal(projected.questions.length,additionalCatalog.questions.length+1);assert(projected.questions.every(q=>!Object.hasOwn(q,'correct')&&!Object.hasOwn(q,'options')));
const output=resolve(process.argv[2]||'docs/question-variety-checks.json'),checks=[],questions=additionalCatalog.questions.filter(q=>q.origin==='computed-math-template');
assert.equal(questions.length,512);assert.equal(new Set(questions.map(q=>q.id)).size,512);assert.equal(additionalCatalog.activityUnits.filter(u=>u.id.startsWith('generated27-')).length,16);assert.equal(Object.keys(additionalCatalog.figures).filter(name=>name.includes('gen27-')).length,64);
// An independent relational oracle checks the supplied correct choice; it does
// not call the generator's expectedAnswer() implementation.
for(const q of questions){
 validateComputedQuestion(q);const p=q.generation.params,value=Number(q.options[q.correct]),family=q.generation.family;
 if(family==='decimal-add')assert.equal(Math.round(value*100)-p.a,p.b);
 else if(family==='fraction-add'){const [a,d]=q.options[q.correct].split('/').map(Number);assert.equal(d,p.d);assert.equal(a-p.a,p.b);}
 else if(family==='percent')assert.equal(value*100,p.total*p.percent);
 else if(family==='area')assert.equal(value/p.a,p.b);
 else if(family==='volume')assert.equal(value/p.a/p.b,p.c);
 else if(family==='mean')assert.equal(value*p.values.length,p.values.reduce((a,b)=>a+b,0));
 else if(family==='ratio')assert.equal(value/p.b,p.multiplier);
 else if(family==='division')assert.equal(value*p.divisor,p.dividend);
 else if(family==='equation')assert.equal(p.a*value+p.b,p.rhs);
 else if(family==='slope')assert.equal(value*(p.x2-p.x1),p.y2-p.y1);
 else if(family==='pythagoras')assert.equal(value*value,p.a*p.a+p.b*p.b);
 else if(family==='angles')assert.equal(value+p.a,180);
 else if(family==='discount')assert.equal(Math.round((p.price-value)*100),p.price*p.percent);
 else if(family==='range'){const sorted=[...p.values].sort((a,b)=>a-b);assert.equal(value+sorted[0],sorted.at(-1));}
 else if(family==='integers')assert.equal(value-p.a,p.b);
 else if(family==='probability'){const[a,d]=q.options[q.correct].split('/').map(Number);assert.equal(a,p.blue);assert.equal(d-a,p.red);}
 else assert.fail('No independent oracle for '+family);
 assert.equal(q.provenance.officialQuestion,false);assert.equal(q.reviewedPdf,false);assert.equal(q.sourcePage,null);
 if(q.stimulus?.type==='image'){const figure=additionalCatalog.figures['/'+q.stimulus.src];assert(figure?.startsWith('<svg'));assert(!/script|foreignObject|https?:\/\//.test(figure.replace('http://www.w3.org/2000/svg','')));assert(figure.includes(String(p.a)));assert(figure.includes(String(p.b)));}
 if(q.stimulus?.type==='table')assert.deepEqual(q.stimulus.rows.map(r=>Number(r[1])),p.values);
 const bad=structuredClone(q);bad.correct=(bad.correct+1)%4;assert.throws(()=>validateComputedQuestion(bad),/incorrect_computed_answer/);
 const duplicate=structuredClone(q);duplicate.options[1]=duplicate.options[0];assert.throws(()=>validateComputedQuestion(duplicate),/duplicate_computed_options/);
}
checks.push('All512 original computed questions pass independent answer relations,512 wrong-key mutations,512 duplicate-option mutations,64SVG dimension checks and32table data checks');
const positions=questions.reduce((a,q)=>(a[q.correct]++,a),[0,0,0,0]);assert.deepEqual(positions,[128,128,128,128]);
assert(patchVarietyClient(files['/easy-client.js'].body).includes('اختبار تدريبي في'));assert.throws(()=>patchVarietyClient('changed source'),/boundary_changed/);
assert.equal(extendQuestionResponse('/easy-generated-catalog.json',{questions:[],activityUnits:[]}).scope.unlimited,false);
checks.push('Answer positions are balanced; official/past-paper labels are false; default title does not claim comprehensive blueprint coverage; guarded patch rejects changed upstream code');
const raw=new Map(),storage={getItem:k=>raw.get(k)||null,setItem:(k,v)=>raw.set(k,v)};
let seed=71;const random=()=>((seed=(seed*1664525+1013904223)>>>0)/2**32);
const selection=createQuestionSelection({storage,random,now:()=>1234});
const pool=Array.from({length:720},(_,i)=>({id:'q'+i,question:'سؤال '+i,grade:'g6',subject:'math',skill:'مهارة '+i%24,group:'مجال '+i%5,options:['1','2','3','4'],correct:i%4}));
const seen=new Set();for(let round=0;round<24;round++){const chosen=selection.choose(pool,30);for(const q of chosen){assert(!seen.has(q.id));seen.add(q.id);}assert.equal(selection.summary(chosen).repeatedCount,0);assert.equal(selection.remember(chosen),true);}
assert.equal(seen.size,720);const reused=selection.choose(pool,30);assert.equal(selection.summary(reused).repeatedCount,30);
const revived=createQuestionSelection({storage,random});assert.equal(revived.summary(revived.choose(pool,30)).repeatedCount,30);
const a=pool[0],differentDistractors={...a,id:'dup',options:['1','7','8','9'],correct:0};assert.equal(selection.uniqueRows([a,differentDistractors]).length,1);
const contradictory={...a,id:'badkey',correct:1};assert.equal(selection.uniqueRows([a,contradictory]).length,0);
const imageA={...a,id:'imageA',stimulus:{type:'table',rows:[['A','2']]}},imageB={...a,id:'imageB',stimulus:{type:'table',rows:[['A','3']]}};assert.equal(selection.uniqueRows([imageA,imageB]).length,2);
const noStorage=createQuestionSelection({random});const first=noStorage.choose(pool,30);assert.equal(noStorage.remember(first),false);const next=noStorage.choose(pool,30);assert(!next.some(q=>first.some(p=>p.id===q.id)));assert.equal(noStorage.summary(next).persistent,false);
const skewed=Array.from({length:20},(_,s)=>Array.from({length:s===0?100:3},(_,i)=>({...pool[0],id:s+'-'+i,question:'skill '+s+' item '+i,skill:'skill '+s,group:s===0?'large':'small'}))).flat();const balanced=selection.choose(skewed,30);assert(Math.max(...Array.from({length:20},(_,s)=>balanced.filter(q=>q.skill==='skill '+s).length))<=2);
checks.push('720questionsrotatewithoutrepeatbeyondtheold360limit; persistedrestart, exhaustion, same-stemdifferentdistractors, conflictingkeys, distinctdiagrams, storagefailure and20skillskew all pass');

// Exercise the recovered real server, not a substitute scoring fixture.
const baseline='cloudflare/published81/',origin='https://variety.test',hash=v=>createHash('sha256').update(v).digest('hex');
const compiled=await build({stdin:{contents:`import previous from './cloudflare/published81/modules/growth-entry.js';import {nafsQuestionBank,nafsActivityBank} from './cloudflare/published81/modules/worker-v46.js';import {registerAdditionalQuestions} from './cloudflare/published81/question-variety.mjs';registerAdditionalQuestions(nafsQuestionBank,nafsActivityBank);export default previous;`,resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'browser',external:['cloudflare:workers']});
const mf=new Miniflare({cf:false,telemetry:{enabled:false},modules:true,script:compiled.outputFiles[0].text,compatibilityDate:'2026-05-22',d1Databases:{DB:'computed-variety-real-kernel'},bindings:{CLASSROOM_ENABLED:'1',CLASSROOM_ADMIN_EMAIL:'owner@example.test',CLASSROOM_ORIGIN:origin,GOOGLE_CLIENT_ID:'fixture-client',GOOGLE_CLIENT_SECRET:'fixture-secret'},serviceBindings:{ASSETS:async()=>new Response('Fixture asset not requested',{status:404})}});
try{
 const db=await mf.getD1Database('DB'),schema=JSON.parse(await readFile(baseline+'schema-metadata.json','utf8')).result[0].results;
 for(const row of schema.filter(row=>row.type==='table'&&row.sql&&!row.name.startsWith('sqlite_')&&!row.name.startsWith('_cf_')))await db.prepare(row.sql).run();
 for(const row of schema.filter(row=>row.type==='index'&&row.sql&&!row.name.startsWith('sqlite_')&&!row.name.startsWith('_cf_')))await db.prepare(row.sql).run();
 const teacherId=randomBytes(16).toString('hex'),token=randomBytes(32).toString('hex'),csrf=randomBytes(32).toString('hex'),cookie='__Host-nafs_teacher='+token;
 await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES (?,?,?,?,?,?)').bind(teacherId,'fixture-'+teacherId,'owner@example.test','معلم الاختبار','مدرسة التحقق',Date.now()).run();
 await db.prepare('INSERT INTO classroom_sessions(token_hash,teacher_id,csrf,expires_at) VALUES (?,?,?,?)').bind(hash(token),teacherId,csrf,Date.now()+86400000).run();
 async function request(path,{data,student,guest=false}={}){const session=student||(!guest?{cookie,csrf}:null);const r=await mf.dispatchFetch(origin+'/api/classroom'+path,{method:data===undefined?'GET':'POST',headers:{Origin:origin,'Sec-Fetch-Site':'same-origin',...(session?{Cookie:session.cookie,'X-CSRF-Token':session.csrf}:{}),...(data===undefined?{}:{'Content-Type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});const body=await r.json();assert(r.ok,JSON.stringify({path,status:r.status,body}));return{body,headers:r.headers};}
 for(const grade of ['g6','g9']){
  const catalog=(await request('/catalog?grade='+grade+'&subject=math')).body;const extra=questions.filter(q=>q.grade===grade);assert(extra.every(q=>catalog.questions.some(r=>r.id===q.id)));
  const sample=extra.filter((q,i)=>i%32===0||i%32===31);if(grade==='g6')sample.push(correctedBase);const created=(await request('/assignments',{data:{title:'فحص النماذج الحسابية',className:'مجموعة تحقق',grade,subject:'math',kind:'test',questionIds:sample.map(q=>q.id),activities:[],students:[],joinMode:'name',dueAt:null,requestId:randomBytes(16).toString('hex')}})).body;
  const detail=(await request('/assignments/'+created.id)).body;assert.equal(detail.questions.length,sample.length);for(const q of sample)assert.deepEqual(detail.questions.find(x=>x.id===q.id).options,q.options);
  const shareCode=created.url.split('/').at(-1),preview=(await request('/join/'+shareCode,{guest:true})).body;assert(preview.preview.questions.every(q=>!Object.hasOwn(q,'correct')));
  const join=await request('/join',{guest:true,data:{shareCode,name:'طالب تحقق',attemptToken:randomBytes(32).toString('hex')}});const student={cookie:join.headers.get('Set-Cookie').split(';')[0],csrf:join.body.csrf};
  await request('/student/submit',{student,data:{answers:Object.fromEntries(sample.map(q=>[q.id,{choice:q.correct}]))}});
  const retained=(await request('/assignments/'+created.id)).body;assert.equal(retained.students.find(s=>s.id===join.body.student.id).score,sample.length);assert.equal(retained.questions.filter(q=>q.stimulus?.type==='image').length,2);
 }
 checks.push('Real recovered kernel accepts all512 newIDs in authenticated catalogs; shares16 boundarysamples pergrade plus correctedexistingfractionquestion, excludeskeysfromstudentpreview, preservesSVGsnapshots and scores33/33 responses using the originalserver scorer');
 const manifest=JSON.parse(await readFile(baseline+'module-manifest.json','utf8'));for(const row of manifest)assert.equal(hash(await readFile(baseline+'modules/'+row.name)),row.sha256);checks.push('All14publishedbaselinefilesretainexacthashes');
 const evidence={passed:true,generatedQuestions:512,generatedActivities:16,newDiagrams:64,dataTables:32,questionFamilies:16,checks,limits:['The full legacy catalog is not pedagogically certified by these checks.','All512computedanswerschecked;32boundaryquestionsper2gradesflowthroughrealshareandsubmitAPIs.','No live hosted sign-in or physical-phone test.','Reading/science generation and whole-curriculum coverage are not claimed.','Independent follow-up selection is tested separately by check-independent-reassessment.mjs.']};
 await mkdir(dirname(output),{recursive:true});await writeFile(output,JSON.stringify(evidence,null,2));console.log(JSON.stringify({passed:true,checks:checks.length,output}));
}finally{await mf.dispose();}
