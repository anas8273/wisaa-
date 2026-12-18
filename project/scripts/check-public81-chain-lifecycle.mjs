import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {patchIndependentReassessmentKernel} from '../cloudflare/published81/independent-reassessment-build-patch.mjs';
import {independentPlan,questionSignature,availableContent} from '../cloudflare/published81/independent-reassessment.js';

const root=path.resolve(import.meta.dirname,'..'),origin='https://chain-lifecycle.test',checks=[],now=Date.now();
const id=()=>randomBytes(16).toString('hex'),token=()=>randomBytes(32).toString('hex'),hash=value=>createHash('sha256').update(value).digest('hex');
let db;
const compiled=await build({stdin:{resolveDir:root,contents:`import previous from './cloudflare/published81/modules/growth-entry.js';import {route} from './cloudflare/published81/archive-api.js';import {nafsActivityBank} from './cloudflare/published81/modules/worker-v46.js';
export default{async fetch(request,env,ctx){if(new URL(request.url).pathname==='/api/classroom/__fixture-activities')return Response.json(nafsActivityBank);const source=request.headers.get('X-Fixture-Archive-Source');const DB=source?new Proxy(env.DB,{get(target,key){if(key==='batch')return async statements=>{await env.FIXTURE_GATE.fetch('https://fixture.test/',{method:'POST',body:source});return target.batch(statements);};const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;}}):env.DB;const runtime={...env,DB};return await route(request,runtime,ctx,{previous})||previous.fetch(request,runtime,ctx);}};`},bundle:true,write:false,format:'esm',platform:'browser',external:['cloudflare:workers'],plugins:[{name:'chain-lifecycle-test',setup(b){b.onLoad({filter:/published81[\\/]modules[\\/]worker-v46\.js$/},async args=>({contents:patchIndependentReassessmentKernel(await fs.readFile(args.path,'utf8')).code,loader:'js'}));b.onResolve({filter:/^\.\/independent-reassessment\.js$/},()=>({path:path.join(root,'cloudflare/published81/independent-reassessment.js')}));}}]});
const mf=new Miniflare({cf:false,telemetry:{enabled:false},modules:true,script:compiled.outputFiles[0].text,compatibilityDate:'2026-05-22',d1Databases:{DB:'chain-lifecycle-isolated'},bindings:{CLASSROOM_ENABLED:'1',CLASSROOM_ORIGIN:origin,CLASSROOM_ADMIN_EMAIL:'admin@example.test',GOOGLE_CLIENT_ID:'isolated-fixture',GOOGLE_CLIENT_SECRET:'isolated-fixture'},serviceBindings:{ASSETS:async()=>new Response('',{status:404}),FIXTURE_GATE:async request=>{await db.prepare('UPDATE classroom_assignments SET archived=1 WHERE id=?').bind(await request.text()).run();return Response.json({ok:true});}}});
async function req(route,{method='GET',data,session,headers={}}={}){const response=await mf.dispatchFetch(origin+'/api/classroom'+route,{method,headers:{Origin:origin,'Sec-Fetch-Site':'same-origin',...(session?{Cookie:session.cookie,'X-CSRF-Token':session.csrf}:{}),...(data===undefined?{}:{'Content-Type':'application/json'}),...headers},...(data===undefined?{}:{body:JSON.stringify(data)})});return{status:response.status,body:await response.json(),headers:response.headers};}
const ok=async(promise,status=200,error)=>{const result=await promise;assert.equal(result.status,status,JSON.stringify(result.body));if(error)assert.equal(result.body.error,error);return result;};
const post=(route,data,session,headers)=>req(route,{method:'POST',data,session,headers});
async function teacher(email){const teacherId=id(),access=token(),csrf=token();await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)').bind(teacherId,'isolated-'+teacherId,email,'معلم اختبار','مدرسة اختبار',now).run();await db.prepare('INSERT INTO classroom_sessions VALUES(?,?,?,?)').bind(hash(access),teacherId,csrf,now+86400000).run();await db.prepare('INSERT INTO classroom_access VALUES(?,?,?,?)').bind(email,now+86400000,teacherId,now).run();return{id:teacherId,cookie:'__Host-nafs_teacher='+access,csrf};}
const studentSession=response=>({cookie:response.headers.get('Set-Cookie').split(';')[0],csrf:response.body.csrf});
try{
 db=await mf.getD1Database('DB');const schema=JSON.parse(await fs.readFile(path.join(root,'cloudflare/published81/schema-metadata.json'),'utf8')).result[0].results;
 for(const type of ['table','index'])for(const row of schema.filter(row=>row.type===type&&row.sql&&!row.name.startsWith('sqlite_')&&!row.name.startsWith('_cf_')))await db.prepare(row.sql).run();
 await db.prepare('CREATE TABLE IF NOT EXISTS nafs_content_reviews(question_id TEXT PRIMARY KEY,withdrawn INTEGER NOT NULL DEFAULT 0)').run();
 const owner=await teacher('owner@example.test'),other=await teacher('other@example.test');
 const catalog=(await ok(req('/catalog?grade=g3&subject=math',{session:owner}))).body;
 const seed={requestId:id(),title:'تدقيق التسليم والمتابعة',className:'الثالث أ',grade:'g3',subject:'math',kind:'test',questionIds:catalog.questions.slice(0,3).map(q=>q.id),activities:[],students:[],joinMode:'name',dueAt:null};
 const created=(await ok(post('/assignments',seed,owner),201)).body,base='/assignments/'+created.id;
 const original=(await ok(req(base,{session:owner}))).body,shareCode=created.url.split('/').at(-1),attempt=token();
 const joined=await ok(post('/join',{shareCode,name:'طالب أول',attemptToken:attempt})),student=studentSession(joined);
 const pending=await ok(post('/join',{shareCode,name:'طالب لم يسلم',attemptToken:token()}));
 for(const answers of [{unknown:{choice:0}},{[seed.questionIds[0]]:{choice:4}},{[seed.questionIds[0]]:{choice:'0'}},{[seed.questionIds[0]]:'corrupt'},{[seed.questionIds[0]]:[0]}])await ok(post('/student/submit',{answers},student),400,'invalid_answers');
 assert.equal((await ok(req('/student',{session:student}))).body.submission,null);
 const first=original.questions[0],partial=(await ok(post('/student/submit',{answers:{[first.id]:{choice:first.correct,assisted:true}}},student))).body.submission;
 assert.equal(partial.score,1);assert.equal(partial.total,3);assert.equal(partial.assisted,0);assert.equal(Object.values(partial.answers).filter(a=>a.choice===null).length,2);
 await ok(post('/student/submit',{answers:Object.fromEntries(original.questions.map(q=>[q.id,{choice:q.correct}]))},student));
 assert.deepEqual((await ok(req('/student',{session:student}))).body.submission,partial);
 const resumed=await ok(post('/join',{shareCode,name:'اسم مختلف لا يستبدل الأصل',attemptToken:attempt}));assert.equal(resumed.body.student.id,joined.body.student.id);assert.equal(resumed.body.student.name,'طالب أول');assert.deepEqual(resumed.body.submission,partial);
 const plan=(await ok(req(base+'/remediation',{session:owner}))).body;assert.equal(plan.summary.submitted,1);assert(plan.targetStudents.some(s=>s.id===joined.body.student.id));assert(!plan.targetStudents.some(s=>s.id===pending.body.student.id));
 checks.push('Invalid answer payloads do not finalize; explicit partial submission stores unanswered items and original score, ignores test assistance claims, retries/resume cannot replace the result, and pending learners stay out of diagnosis');
 const supportPayload={requestId:id(),title:'دعم',className:seed.className,grade:'g3',subject:'math',kind:'practice',questionIds:plan.questionIds,activities:[],students:plan.targetStudents.map(s=>s.name),joinMode:'code',dueAt:null,remediation:{sourceAssignmentId:created.id,stage:'support'}};
 const support=(await ok(post('/assignments',supportPayload,owner),201)).body,supportBase='/assignments/'+support.id;
 const supportDetail=(await ok(req(supportBase,{session:owner}))).body;
 const supportJoined=await ok(post('/join',{shareCode:support.url.split('/').at(-1),code:support.roster[0].code}));
 await ok(post('/student/submit',{answers:{}},studentSession(supportJoined)));
 const nested=(await ok(req(supportBase+'/remediation?stage=check',{session:owner}))).body;
 if(nested.eligible){assert.equal(nested.independence.historyCount,1);assert(!nested.questionIds.some(q=>seed.questionIds.includes(q)||plan.questionIds.includes(q)));}
 await ok(req(base+'/remediation',{session:other}),404,'assignment_not_found');await ok(req(supportBase+'/followups',{session:other}),404,'assignment_not_found');
 await ok(post('/assignments',{...supportPayload,requestId:id()},other),404,'assignment_not_found');
 await ok(req(base+'/archive',{method:'PATCH',data:{archived:true},session:owner}));
 assert.equal((await ok(req(base+'/remediation',{session:owner}))).body.reasonCode,'source_archived');
 await ok(post('/assignments',{...supportPayload,requestId:id()},owner),404,'assignment_not_found');
 await ok(req(base+'/archive',{method:'PATCH',data:{archived:false},session:owner}));
 const before=(await db.prepare('SELECT COUNT(*) n FROM classroom_assignments').first()).n;
 await ok(post('/assignments',{...supportPayload,requestId:id()},owner,{'X-Fixture-Archive-Source':created.id}),409,'assignment_limit_or_conflict');
 assert.equal((await db.prepare('SELECT COUNT(*) n FROM classroom_assignments').first()).n,before);
 await ok(req(base+'/archive',{method:'PATCH',data:{archived:false},session:owner}));
 checks.push('Follow-up APIs conceal other teachers’ sources, archived sources become unavailable, and archival between validation and transactional creation cannot produce a new child or orphan');
 // Exercise the recursive SQL on an intentionally branching chain, including
 // archived ancestors and an inconsistent cross-owner edge. Only owned nodes
 // may affect the exposure proof; no stored score or snapshot is rewritten.
 const bank=Array.from({length:12},(_,i)=>({id:'fixture-'+i,grade:'g3',subject:'math',question:'سؤال سلسلة '+i,skill:'fixture-skill',options:['1','2','3','4'],correct:0}));
 async function assignment(teacher,index,archived=0){const assignmentId=id();await db.prepare('INSERT INTO classroom_assignments(id,teacher_id,share_code,title,class_name,grade,subject,kind,snapshot,archived,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(assignmentId,teacher.id,randomBytes(18).toString('hex'),'سلسلة','مجموعة','g3','math','test',JSON.stringify({questions:[bank[index]],activities:[],passages:{}}),archived,now).run();return assignmentId;}
 async function link(parent,child){await db.prepare('INSERT INTO classroom_followups VALUES(?,?,?,?,?,?,?,?)').bind(child,parent,owner.id,null,'check','[]','{}',now).run();}
 const ancestor=await assignment(owner,0,1),child=await assignment(owner,1),sibling=await assignment(owner,2),descendant=await assignment(owner,3),foreign=await assignment(other,4);
 await link(ancestor,child);await link(ancestor,sibling);await link(sibling,descendant);await link(child,foreign);
 const fixtureSource={assignment:{id:child,grade:'g3',subject:'math',kind:'test'},questions:[bank[1]]};
 const fixturePlan={eligible:true,reasonCode:'ready',subjectLabel:'الرياضيات',worksheet:{questions:[bank[5]]},skills:[{id:'fixture-skill',name:'مهارة'}],learningTargets:[{skillId:'fixture-skill'}],warnings:[]};
 const chainPlan=await independentPlan({DB:db},fixtureSource,fixturePlan,bank,owner.id,q=>q.skill,q=>({...q}));
 assert.equal(chainPlan.eligible,true);assert.equal(chainPlan.independence.historyCount,3);
 assert.deepEqual(chainPlan.questionIds,['fixture-10','fixture-11']);
 assert(!chainPlan.worksheet.questions.some(q=>[0,1,2,3,5].some(index=>questionSignature(q,'g3','math')===questionSignature(bank[index],'g3','math'))));
 checks.push('Real recursive D1 query excludes archived ancestors, siblings and grandchildren, traverses only teacher-owned edges, and keeps unrelated account exposure out of the chain');
 const withdrawn=plan.questionIds[0];await db.prepare('INSERT INTO nafs_content_reviews(question_id,withdrawn) VALUES(?,1)').bind(withdrawn).run();
 const filteredCatalog=(await ok(req('/catalog?grade=g3&subject=math',{session:owner}))).body;assert(!filteredCatalog.questions.some(q=>q.id===withdrawn));
 const refreshedPlan=(await ok(req(base+'/remediation',{session:owner}))).body;assert(!refreshedPlan.questionIds.includes(withdrawn));assert(!refreshedPlan.worksheet.questions.some(q=>q.id===withdrawn));
 await ok(post('/assignments',{...supportPayload,requestId:id()},owner),409,'content_withdrawn');
 const units=(await ok(req('/__fixture-activities'))).body,withdrawnUnit=units.find(unit=>unit.grade==='g3'&&unit.subject==='math'&&unit.questionIds?.length&&unit.modes?.length);assert(withdrawnUnit);
 await db.prepare('INSERT INTO nafs_content_reviews(question_id,withdrawn) VALUES(?,1) ON CONFLICT(question_id) DO UPDATE SET withdrawn=1').bind(withdrawnUnit.questionIds[0]).run();
 await ok(post('/assignments',{...seed,requestId:id(),kind:'practice',questionIds:[],activities:[{id:withdrawnUnit.id,mode:withdrawnUnit.modes[0]}]},owner),409,'content_withdrawn');
 assert(!(await ok(req('/catalog?grade=g3&subject=math',{session:owner}))).body.activities.some(unit=>unit.id===withdrawnUnit.id));
 const intact=(await ok(req(supportBase,{session:owner}))).body;assert.deepEqual(intact.questions,supportDetail.questions);
 const filtered=await availableContent({DB:db},[{id:withdrawn},{id:'linked',baseQuestionId:withdrawn},{id:'nested',referenceQuestionId:'linked'},{id:'safe'}],[{id:'bad',questionIds:['nested']},{id:'good',questionIds:['safe']}]);
 assert.deepEqual(filtered.questions.map(q=>q.id),['safe']);assert.deepEqual(filtered.activities.map(a=>a.id),['good']);
 checks.push('Teacher catalog and newly recomputed support plans exclude withdrawals and linked variants; stale support issuance is rejected while existing saved snapshots remain unchanged');
 const manifest=JSON.parse(await fs.readFile(path.join(root,'cloudflare/published81/module-manifest.json'),'utf8'));for(const row of manifest)assert.equal(hash(await fs.readFile(path.join(root,'cloudflare/published81/modules',row.name))),row.sha256);
 checks.push('Fourteen recovered baseline modules remain byte-identical');
 const output=path.resolve(process.argv[2]||'/tmp/nafes-journey-audit/chain-lifecycle.json');await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify({passed:true,checks,limits:['Synthetic identities used only in isolated tests.','This chain-lifecycle check does not establish final-submission policy; built integration and security checks verify rejection of incomplete submissions.','Physical phones and live Google authentication are outside this test.']},null,2));console.log(JSON.stringify({passed:true,checks:checks.length,output}));
}finally{await mf.dispose();}
