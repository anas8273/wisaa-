import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createLocalTeacherQa,localTeacherQaBindings,isLocalTeacherQaOrigin,LOCAL_TEACHER_QA_MARKER} from './local-teacher-qa.mjs';

const origin='http://terminal.local:4173',port=4173,checks=[];
const request=(path,options={})=>new Request(origin+path,options);
{
 const disabled=await createLocalTeacherQa({enabled:false,origin,port,ephemeral:true,db:{prepare(){throw Error('disabled fixture wrote data');}}});
 assert.equal(await disabled.handle(request('/qa-teacher.html')),null);
 assert.equal(disabled.requestHeaders({Cookie:'__Host-nafs_teacher=existing'},{url:origin}).get('Cookie'),'__Host-nafs_teacher=existing');
 assert.deepEqual(localTeacherQaBindings({enabled:false,origin,port}),{});
 assert.equal((await createLocalTeacherQa({enabled:'true'})).enabled,false);
 checks.push('Disabled or non-boolean flag cannot seed, route a test login, change bindings, or translate cookies');
}
{
 for(const value of ['https://upgrade-nafes.top','https://terminal.local.evil:4173','http://192.168.1.2:4173','http://terminal.local:4174','http://user@terminal.local:4173','http://terminal.local:4173/?teacher=1'])assert.equal(isLocalTeacherQaOrigin(value,port),false);
 assert(isLocalTeacherQaOrigin(origin,port));assert(isLocalTeacherQaOrigin('http://localhost:4173',port));
 assert.throws(()=>localTeacherQaBindings({enabled:true,origin:'https://upgrade-nafes.top',port}),/origin_rejected/);
 await assert.rejects(createLocalTeacherQa({enabled:true,origin,port,ephemeral:false}),/disposable_local_runtime/);
 checks.push('Fixture requires explicit local origin, exact configured port and disposable runtime; hostile/domain-suffix/credential/query origins reject');
}
const writes=[],calls=[];
const db={prepare(sql){return {bind(...values){return {async run(){writes.push({sql,values});return {success:true};}};}};}};
const dispatchFetch=async(url,options)=>{
 calls.push({url,options});const path=new URL(url).pathname;
 if(path.endsWith('/catalog'))return Response.json({questions:['q1','q2','q3'].map(id=>({id}))});
 if(path.endsWith('/assignments')){const index=calls.filter(call=>new URL(call.url).pathname.endsWith('/assignments')).length;return Response.json({id:String(index).repeat(32),url:origin+'/classroom.html#join/'+String(index).repeat(36)},{status:201});}
 if(path.endsWith('/join'))return Response.json({student:{id:'fixture-student'}},{headers:{'Set-Cookie':'__Host-nafs_student='+'d'.repeat(64)+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=7200'}});
 throw Error('Unexpected fixture request');
};
const qa=await createLocalTeacherQa({enabled:true,origin,port,db,dispatchFetch,ephemeral:true});
{
 assert.equal((await qa.handle(new Request('https://upgrade-nafes.top/qa-teacher.html'))).status,404);
 assert.equal((await qa.handle(request('/qa-teacher.html?teacher=someone'))).status,404);
 assert.equal(writes.length,0);
 assert.equal((await qa.handle(request('/__local_teacher_qa/session'))).status,405);
 for(const foreign of ['https://evil.test','null',''])assert.equal((await qa.handle(request('/__local_teacher_qa/session',{method:'POST',headers:{Origin:foreign,'Content-Type':'application/x-www-form-urlencoded'},body:'action=teacher-a&nonce=bad'}))).status,403);
 assert.equal((await qa.handle(request('/__local_teacher_qa/session',{method:'POST',headers:{Origin:origin,'Sec-Fetch-Site':'cross-site','Content-Type':'application/x-www-form-urlencoded'},body:'action=teacher-a&nonce=bad'}))).status,403);
 assert.equal(writes.length,0);
 checks.push('Foreign hosts, identities in the URL, GET session actions, missing/foreign Origin, and cross-site POST are rejected before DB writes');
}
const page=await qa.handle(request('/qa-teacher.html')),html=await page.text();
assert.equal(page.status,200);assert(html.includes('محاكاة للهوية فقط'));assert(html.includes('جميع الأسماء والتكليفات تجريبية'));
const nonce=/name="nonce" value="([a-f0-9]{64})"/.exec(html)?.[1];assert(nonce);
assert(writes.every(write=>!write.values.some(value=>typeof value==='string'&&value.includes('@')&&!value.endsWith('.example.test'))));
const seededTeachers=writes.filter(write=>write.sql.startsWith('INSERT OR IGNORE INTO classroom_teachers'));
assert.equal(seededTeachers.length,2);
const teacherIds=seededTeachers.map(write=>write.values[0]);
assert.equal(new Set(teacherIds).size,2);
for(const id of teacherIds)assert.match(id,/^[a-f0-9]{32}$/,'Local teacher identities must match the canonical 32-hex API identity contract used by archive and content review');
for(const write of writes.filter(write=>write.sql.startsWith('INSERT INTO classroom_sessions')))assert(teacherIds.includes(write.values[1]),'Every seeded session belongs to a canonical-shaped local teacher');
checks.push('Both fixture teachers use distinct 32-hex canonical identity IDs; seeded sessions refer to those IDs so archive/content-review identity validation can accept an authenticated fixture');
assert.equal(calls.filter(call=>new URL(call.url).pathname.endsWith('/assignments')).length,2);
const seededJoin=calls.find(call=>new URL(call.url).pathname.endsWith('/join'));
assert.equal(JSON.parse(seededJoin.options.body).shareCode,'1'.repeat(36));
assert(html.includes('/classroom.html#join/'+'1'.repeat(36)));
checks.push('Actual application share URL shape /classroom.html#join/<36hex> is preserved and its fragment yields the exact share code used by the real join request');
const post=fields=>request('/__local_teacher_qa/session',{method:'POST',headers:{Origin:origin,'Sec-Fetch-Site':'same-origin','Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(fields)});
assert.equal((await qa.handle(post({action:'teacher-a',nonce:'f'.repeat(64)}))).status,403);
const beforeUnicodeNonce={writes:writes.length,calls:calls.length};
const nonAsciiNonce='أ'.repeat(64);
assert.equal(nonAsciiNonce.length,nonce.length);
assert.notEqual(Buffer.byteLength(nonAsciiNonce),Buffer.byteLength(nonce));
const malformed=await qa.handle(post({action:'teacher-a',nonce:nonAsciiNonce}));
assert.equal(malformed.status,403);
assert.equal(await malformed.text(),'local_qa_csrf_rejected');
assert.equal(malformed.headers.get('Set-Cookie'),null);
assert.deepEqual({writes:writes.length,calls:calls.length},beforeUnicodeNonce);
checks.push('A non-ASCII 64-character nonce is rejected with 403 before timingSafeEqual, without throwing, writing a session, calling the app, or setting a cookie');
assert.equal((await qa.handle(post({action:'teacher-a',nonce,email:'someone@example.test'}))).status,403);
assert.equal((await qa.handle(post({action:'administrator',nonce}))).status,400);
const login=await qa.handle(post({action:'teacher-a',nonce}));assert.equal(login.status,303);assert.equal(login.headers.get('Location'),'/wisaa/home');
const cookies=login.headers.getSetCookie();const active=cookies.find(value=>/^nafs_local_qa_teacher=[a-f0-9]{64};/.test(value));assert(active);assert(active.includes('HttpOnly'));assert(active.includes('SameSite=Strict'));assert(!active.includes('Secure'));
assert(!cookies.some(value=>value.startsWith('__Host-')));
const translated=qa.requestHeaders({Cookie:active.split(';')[0]+'; __Host-nafs_teacher=untrusted; ordinary=value'},{url:origin+'/api/classroom/me'}).get('Cookie');
assert(translated.includes('__Host-nafs_teacher='));assert(!translated.includes('nafs_local_qa_teacher'));assert(!translated.includes('untrusted'));assert(translated.includes('ordinary=value'));
const foreignCookie='nafs_local_qa_teacher='+'a'.repeat(64);assert.equal(qa.requestHeaders({Cookie:foreignCookie},{url:'https://upgrade-nafes.top'}).get('Cookie'),foreignCookie);
const outgoing=qa.responseHeaders({'Set-Cookie':'__Host-nafs_student='+'a'.repeat(64)+'; Secure; HttpOnly; SameSite=Lax; Max-Age=86400'},{url:origin+'/api/classroom/join'}).getSetCookie()[0];
assert(outgoing.startsWith('nafs_local_qa_student='));assert(outgoing.includes('SameSite=Strict'));assert(outgoing.includes('Max-Age=7200'));assert(!outgoing.includes('Secure'));
const examToken='c'.repeat(64),examSet='__Secure-wisaa_exam_TEST01='+examToken+'; Path=/api/wisaa/assessments/join; Secure; HttpOnly; SameSite=Lax; Max-Age=604800';
const localExam=qa.responseHeaders({'Set-Cookie':examSet},{url:origin+'/api/wisaa/assessments/join/TEST01/start'}).getSetCookie()[0];
assert(localExam.startsWith('wisaa_local_qa_exam_TEST01='+examToken));assert(localExam.includes('HttpOnly'));assert(localExam.includes('Max-Age=7200'));assert(!localExam.includes('Secure'));
assert.equal(qa.requestHeaders({Cookie:localExam.split(';')[0]+'; __Secure-wisaa_exam_TEST01=untrusted'},{url:origin+'/api/wisaa/assessments/join/TEST01'}).get('Cookie'),'__Secure-wisaa_exam_TEST01='+examToken);
assert.equal(qa.responseHeaders({'Set-Cookie':examSet},{url:'https://upgrade-nafes.top/api/wisaa/assessments/join/TEST01/start'}).getSetCookie()[0],examSet);
assert.equal(qa.requestHeaders({Cookie:'wisaa_local_qa_exam_TEST01=bad'},{url:origin}).get('Cookie'),null);
checks.push('Dynamic assessment cookies translate only for disposable local QA, retain HttpOnly and a two-hour bound, reject malformed tokens and ignore spoofed canonical cookies; hosted cookies remain unchanged');
const cleared=qa.responseHeaders({'Set-Cookie':'__Host-nafs_student=; Path=/; Max-Age=0'},{url:origin+'/api/classroom/student/logout'}).getSetCookie()[0];assert(cleared.includes('Max-Age=0'));
assert.equal((await qa.handle(post({action:'student',nonce}))).headers.get('Location'),'/classroom#student');
assert.equal((await qa.handle(request('/api/classroom/auth/start',{method:'POST'}))).status,403);
checks.push('Local portal names only fixed synthetic roles; CSRF and exact form keys guard role changes; HttpOnly Strict QA cookies translate only in the enabled local runner; logout expires them; Google flow is blocked');

const outputPaths=['dist/public-draft/worker.js','dist/server/index.js','.sites-runtime/public81-draft-build/canonical-worker.js'];
const inspected=[];
for(const file of outputPaths){let text;try{text=await fs.readFile(new URL('../'+file,import.meta.url),'utf8');}catch(error){if(error.code==='ENOENT')continue;throw error;}assert(!text.includes(LOCAL_TEACHER_QA_MARKER),file+' contains local fixture marker');assert(!text.includes('local-qa-only-no-google-secret'),file+' contains fixture-only values');inspected.push(file);}
assert(inspected.length>0,'Build at least one application output before checking local fixture isolation');
for(const file of ['scripts/build-public81-draft.mjs','scripts/build-review-site.mjs','cloudflare/published81/review-entry.js']){const text=await fs.readFile(new URL('../'+file,import.meta.url),'utf8');assert(!text.includes('local-teacher-qa'),file+' imports the dev-only fixture');}
checks.push('Current built application outputs and build/worker entries exclude the local QA fixture and its noncredential configuration values');
console.log(JSON.stringify({passed:true,groups:checks.length,checks,inspectedBuildOutputs:inspected,scope:'Security and routing unit checks for local-only identity fixture with stub DB/API; actual application D1/identity/browser use is a separate local integration test'},null,2));
