import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash,randomBytes} from 'node:crypto';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {contentQualityCorrections,applyContentQualityCorrections} from '../cloudflare/published81/content-quality-corrections.mjs';
import {extendQuestionResponse} from '../cloudflare/published81/question-variety.mjs';
const checks=[],rules=contentQualityCorrections;
assert.equal(rules.length,6);
const samples=rules.map(r=>({id:r.id,...structuredClone(r.before)}));
assert.equal(applyContentQualityCorrections(samples),samples);
for(const rule of rules){
 const q=samples.find(q=>q.id===rule.id);assert.deepEqual(q,{id:rule.id,...rule.after});
 assert.equal(q.correct,rule.before.correct);assert.equal(new Set(q.options).size,4);
 if(rule.id!=='expand-test-g3-reading-1-a')assert.equal(q.options[q.correct],rule.before.options[rule.before.correct]);
 const changed={id:rule.id,...structuredClone(rule.before),question:rule.before.question+' changed'};
 assert.throws(()=>applyContentQualityCorrections([changed]),/content_quality_boundary_changed/);
 const wrongKey={id:rule.id,...structuredClone(rule.before),correct:(rule.before.correct+1)%4};
 assert.throws(()=>applyContentQualityCorrections([wrongKey]),/content_quality_boundary_changed/);
}
const snapshot=structuredClone(samples);applyContentQualityCorrections(samples);assert.deepEqual(samples,snapshot);
checks.push('Six corrections preserve IDs and scoring positions; original or already-corrected content accepted, changed upstream stems/keys rejected, repeated application is idempotent');
const publicQuestions=extendQuestionResponse('/easy-practice-v2.json',{questions:rules.map(r=>({id:r.id,...structuredClone(r.before)}))}).questions;
for(const rule of rules)assert.deepEqual(publicQuestions.find(q=>q.id===rule.id),{id:rule.id,...rule.after});
const projection=extendQuestionResponse('/easy-plan-resource-index.json',{questions:rules.map(r=>({id:r.id,subject:'fixture'})),units:[]});
assert(projection.questions.every(q=>!Object.hasOwn(q,'options')&&!Object.hasOwn(q,'correct')&&!Object.hasOwn(q,'explanation')));
checks.push('Public question payload receives identical corrections while metadata projection remains answer-free');
const baseline='cloudflare/published81/',origin='https://quality.test',hash=v=>createHash('sha256').update(v).digest('hex');
const compiled=await build({stdin:{contents:`import previous from './cloudflare/published81/modules/growth-entry.js';import {nafsQuestionBank,nafsActivityBank} from './cloudflare/published81/modules/worker-v46.js';import {registerAdditionalQuestions} from './cloudflare/published81/question-variety.mjs';registerAdditionalQuestions(nafsQuestionBank,nafsActivityBank);export default previous;`,resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'browser',external:['cloudflare:workers']});
const mf=new Miniflare({modules:true,script:compiled.outputFiles[0].text,compatibilityDate:'2026-05-22',d1Databases:{DB:'content-quality-original-kernel'},bindings:{CLASSROOM_ENABLED:'1',CLASSROOM_ADMIN_EMAIL:'owner@example.test',CLASSROOM_ORIGIN:origin,GOOGLE_CLIENT_ID:'fixture-client',GOOGLE_CLIENT_SECRET:'fixture-secret'},serviceBindings:{ASSETS:async()=>new Response('Not requested',{status:404})}});
try{
 const db=await mf.getD1Database('DB'),schema=JSON.parse(await readFile(baseline+'schema-metadata.json','utf8')).result[0].results;
 for(const type of ['table','index'])for(const row of schema.filter(row=>row.type===type&&row.sql&&!row.name.startsWith('sqlite_')&&!row.name.startsWith('_cf_')))await db.prepare(row.sql).run();
 const teacherId=randomBytes(16).toString('hex'),token=randomBytes(32).toString('hex'),csrf=randomBytes(32).toString('hex'),cookie='__Host-nafs_teacher='+token;
 await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES (?,?,?,?,?,?)').bind(teacherId,'fixture-'+teacherId,'owner@example.test','معلم الاختبار','مدرسة التحقق',Date.now()).run();
 await db.prepare('INSERT INTO classroom_sessions(token_hash,teacher_id,csrf,expires_at) VALUES (?,?,?,?)').bind(hash(token),teacherId,csrf,Date.now()+86400000).run();
 async function request(path,{data,student,guest=false}={}){const session=student||(!guest?{cookie,csrf}:null);const r=await mf.dispatchFetch(origin+'/api/classroom'+path,{method:data===undefined?'GET':'POST',headers:{Origin:origin,'Sec-Fetch-Site':'same-origin',...(session?{Cookie:session.cookie,'X-CSRF-Token':session.csrf}:{}),...(data===undefined?{}:{'Content-Type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});const body=await r.json();assert(r.ok,JSON.stringify({path,status:r.status,body}));return{body,headers:r.headers};}
 const groups=[{grade:'g6',subject:'science',ids:rules.slice(0,3).map(r=>r.id)},{grade:'g9',subject:'science',ids:[rules[3].id]},{grade:'g9',subject:'math',ids:[rules[4].id]},{grade:'g3',subject:'reading',ids:[rules[5].id]}];
 let answered=0;
 for(const {grade,subject,ids}of groups){
  const selected=rules.filter(r=>ids.includes(r.id));
  const created=(await request('/assignments',{data:{title:'تحقق التصحيحات الدلالية',className:'مجموعة تحقق',grade,subject,kind:'test',questionIds:ids,activities:[],students:[],joinMode:'name',dueAt:null,requestId:randomBytes(16).toString('hex')}})).body;
  const detail=(await request('/assignments/'+created.id)).body;
  assert.equal(detail.questions.length,ids.length);
  for(const rule of selected){const q=detail.questions.find(q=>q.id===rule.id);assert(q);for(const key of ['question','options'])assert.deepEqual(q[key],rule.after[key]);}
  const shareCode=created.url.split('/').at(-1),preview=(await request('/join/'+shareCode,{guest:true})).body;
  assert(preview.preview.questions.every(q=>!Object.hasOwn(q,'correct')&&!Object.hasOwn(q,'explanation')));
  const join=await request('/join',{guest:true,data:{shareCode,name:'طالب تحقق',attemptToken:randomBytes(32).toString('hex')}}),student={cookie:join.headers.get('Set-Cookie').split(';')[0],csrf:join.body.csrf};
  await request('/student/submit',{student,data:{answers:Object.fromEntries(selected.map(rule=>[rule.id,{choice:rule.after.correct}]))}});
  const retained=(await request('/assignments/'+created.id)).body;assert.equal(retained.students.find(s=>s.id===join.body.student.id).score,selected.length);answered+=selected.length;
 }
 assert.equal(answered,6);
 checks.push('Actual recovered server snapshots all six corrected items across four grade/subject scopes, hides keys in student preview and records 6/6 using its original scorer');
 const manifest=JSON.parse(await readFile(baseline+'module-manifest.json','utf8'));for(const row of manifest)assert.equal(hash(await readFile(baseline+'modules/'+row.name)),row.sha256);
 checks.push('All fourteen original module hashes remain intact');
 const report={passed:true,correctedItems:6,checks,limits:['Local isolated original-kernel fixtures; no production writes or hosted sign-in.','This regression checks exact reviewed edits and scoring consistency; it does not measure pedagogical difficulty.']};
 const output=process.argv[2]||'docs/content-quality-corrections-checks-20261107.json';await writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,groups:checks.length,correctedItems:6,output}));
}finally{await mf.dispose();}
