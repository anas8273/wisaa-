import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {readFile} from 'node:fs/promises';
import {createHash,randomBytes} from 'node:crypto';

const origin='https://teacher-role.test',checks=[],now=Date.now(),id=()=>randomBytes(16).toString('hex'),hash=value=>createHash('sha256').update(value).digest('hex');
const compiled=await build({entryPoints:['cloudflare/published81/modules/growth-entry.js'],bundle:true,write:false,format:'esm',platform:'browser',external:['cloudflare:workers']});
const mf=new Miniflare({cf:false,telemetry:{enabled:false},modules:true,script:compiled.outputFiles[0].text,compatibilityDate:'2026-05-22',d1Databases:{DB:'teacher-role-isolated'},bindings:{CLASSROOM_ENABLED:'1',CLASSROOM_ORIGIN:origin,CLASSROOM_ADMIN_EMAIL:'admin@example.test',GOOGLE_CLIENT_ID:'local-fixture',GOOGLE_CLIENT_SECRET:'local-fixture'},serviceBindings:{ASSETS:async()=>new Response('Not required',{status:404})}});
const db=await mf.getD1Database('DB');
async function req(path,{method='GET',data,session,csrf}={}){
 const response=await mf.dispatchFetch(origin+'/api/classroom'+path,{method,headers:{Origin:origin,'Sec-Fetch-Site':'same-origin',...(session?{Cookie:session.cookie,'X-CSRF-Token':csrf??session.csrf}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{})},...(data!==undefined?{body:JSON.stringify(data)}:{})});
 return {status:response.status,body:await response.json(),headers:response.headers};
}
async function expect(promise,status){const r=await promise;assert.equal(r.status,status,JSON.stringify(r.body));return r;}
async function teacher(email){const teacherId=id(),token=randomBytes(32).toString('hex'),csrf=randomBytes(32).toString('hex');await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)').bind(teacherId,'local-'+teacherId,email,'معلم اختبار','مدرسة اختبار',now).run();await db.prepare('INSERT INTO classroom_sessions(token_hash,teacher_id,csrf,expires_at) VALUES(?,?,?,?)').bind(hash(token),teacherId,csrf,now+86400000).run();return {id:teacherId,cookie:'__Host-nafs_teacher='+token,csrf};}
function noAnswers(value){if(!value||typeof value!=='object')return;for(const [key,child]of Object.entries(value)){assert(!['correct','correctAnswer','explanation'].includes(key),'Answer key leaked through '+key);noAnswers(child);}}
try{
 const schema=JSON.parse(await readFile('cloudflare/published81/schema-metadata.json','utf8')).result[0].results;
 for(const row of schema.filter(row=>row.type==='table'&&row.sql&&!row.name.startsWith('sqlite_')&&!row.name.startsWith('_cf_')))await db.prepare(row.sql).run();
 for(const row of schema.filter(row=>row.type==='index'&&row.sql&&!row.name.startsWith('sqlite_')&&!row.name.startsWith('_cf_')))await db.prepare(row.sql).run();
 const owner=await teacher('teacher@example.test'),other=await teacher('other@example.test');
 await db.prepare('INSERT INTO classroom_access(email,expires_at,granted_by,updated_at) VALUES(?,?,?,?)').bind('other@example.test',now+86400000,other.id,now).run();
 await expect(req('/me'),401);await expect(req('/catalog?grade=g3&subject=math'),401);
 const catalog=(await expect(req('/catalog?grade=g3&subject=math',{session:owner}),200)).body;
 const payload={title:'اختبار أدوار',className:'الثالث أ',grade:'g3',subject:'math',kind:'test',questionIds:catalog.questions.slice(0,2).map(q=>q.id),activities:[],students:[],joinMode:'name',dueAt:null,requestId:'1'.repeat(32)};
 await expect(req('/assignments',{method:'POST',data:payload}),401);
 await expect(req('/assignments',{method:'POST',data:payload,session:owner,csrf:'wrong'}),403);
 const created=(await expect(req('/assignments',{method:'POST',data:payload,session:owner}),201)).body,shareCode=created.url.split('/').at(-1);
 const usedAccount=(await expect(req('/me',{session:owner}),200)).body;assert.equal(usedAccount.teacher.freeTrialAvailable,false);
 const replay=(await expect(req('/assignments',{method:'POST',data:payload,session:owner}),200)).body;
 assert.equal(replay.id,created.id);assert.equal(replay.url,created.url);assert.equal(replay.reused,true);
 assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM classroom_assignments WHERE teacher_id=?').bind(owner.id).first()).count,1);
 checks.push('An identical request recovers its existing link after the free trial was consumed, with exactly one assignment row');
 await expect(req('/assignments',{method:'POST',data:{...payload,requestId:'2'.repeat(32)},session:owner}),403);
 checks.push('Anonymous accounts cannot create or read teacher catalog; CSRF is enforced; one free teacher link is enforced by the server');
 const preview=(await expect(req('/join/'+shareCode),200)).body;assert.equal(preview.preview.questions.length,2);noAnswers(preview);
 const joined=await expect(req('/join',{method:'POST',data:{shareCode,name:'طالب',attemptToken:randomBytes(32).toString('hex')}}),200);
 const student={cookie:joined.headers.get('Set-Cookie').split(';')[0],csrf:joined.body.csrf};
 noAnswers(joined.body);const before=(await expect(req('/student',{session:student}),200)).body;noAnswers(before);
 checks.push('Share preview, student join, and unsubmitted test payload do not include correct-answer or explanation fields');
 await expect(req('/me',{session:student}),401);await expect(req('/catalog?grade=g3&subject=math',{session:student}),401);await expect(req('/assignments/'+created.id,{session:student}),401);await expect(req('/assignments',{method:'POST',data:payload,session:student}),401);
 await expect(req('/assignments/'+created.id,{session:other}),404);
 checks.push('A student-only cookie cannot become a teacher, obtain teacher assignment answers, or create student links; other teachers cannot read the owner’s assignment');
 const detail=(await expect(req('/assignments/'+created.id,{session:owner}),200)).body;
 const result=(await expect(req('/student/submit',{method:'POST',session:student,data:{answers:Object.fromEntries(detail.questions.map(q=>[q.id,{choice:q.correct}]))}}),200)).body;
 assert(result);const after=(await expect(req('/student',{session:student}),200)).body;assert(after.submission);assert.equal(after.submission.score,2);
 checks.push('The original scorer stores the submitted result; hiding teacher tools does not block student completion');
 console.log(JSON.stringify({passed:true,groups:checks.length,checks,scope:'Actual original API runtime and isolated D1 fixture sessions; no live Google, production writes, or secure-exam-content claim'}));
}finally{await mf.dispose();}
