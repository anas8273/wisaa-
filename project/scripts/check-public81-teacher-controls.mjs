import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {parse} from 'acorn';
import {patchTeacherControls,patchTeacherControlsClient} from '../cloudflare/published81/teacher-controls-build-patch.mjs';
import {patchPublic81Pdf} from '../cloudflare/published81/pdf-build-patch.mjs';
import {patchPublic81Easy} from '../cloudflare/published81/easy-build-patch.mjs';
import {files} from '../cloudflare/published81/modules/pdf-assets.js';

const checks=[];
const base=await fs.readFile('cloudflare/published81/modules/pdf-assets.js','utf8');
const patched=patchTeacherControls(patchPublic81Pdf(base).code);
parse(patched.code,{ecmaVersion:'latest',sourceType:'module'});
parse(patchTeacherControls(patchPublic81Easy(patchPublic81Pdf(base).code).code).code,{ecmaVersion:'latest',sourceType:'module'});
assert.throws(()=>patchTeacherControls(patched.code),/already_patched/);
assert.throws(()=>patchTeacherControlsClient(files['/easy-client.js'].body.replace('async function loadAccount','async function accountChanged')),/function_changed/);
checks.push('Guarded patch composes with the real PDF engine patch, rejects a changed integration and parses successfully');

function fixture(){
 const elements=new Map(),requests=[],exports=[],state={reply:null,exportGate:null,assigned:null};
 function node(id){if(!elements.has(id))elements.set(id,{id,hidden:false,disabled:false,textContent:'',classList:{toggle(){}},setAttribute(){},focus(){}});return elements.get(id);}
 const controls=['easy-key','easy-pdf','easy-print'].map(node);
 const document={hidden:false,querySelector:selector=>selector.startsWith('#')?node(selector.slice(1)):null,querySelectorAll:selector=>selector==='[data-export]'?controls:[]};
 const storage=new Map();const c={document,console,AbortController,setTimeout,clearTimeout,location:{assign:url=>state.assigned=url},sessionStorage:{setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k)||null},fetch:async(url,options)=>{
  requests.push({url,options});const result=typeof state.reply==='function'?await state.reply(url):state.reply;
  return {ok:result.status===200,status:result.status,json:async()=>result.body};
 }};c.window=c;c.NafsExport={pdf:async options=>{exports.push(options);if(state.exportGate)await state.exportGate();if(options.authorize&&!await options.authorize())return null;if(!options.current())return null;return {pages:2};}};
 let code=patchTeacherControlsClient(files['/easy-client.js'].body);
 code=code.replace('};start();','};window.teacherTest={loadAccount,exportFile,share,refreshTeacherControls,hasTeacherAccount,teacherSessionKey,state:()=>({account,csrf,teacherAccountState}),setDraft(value){draft=value;selected=[{id:"q1",question:"كم حاصل ٢ + ٣؟",options:["٤","٥","٦","٧"],correct:1,grade:"g3",subject:"math"}];},draft:()=>draft};');
 vm.runInNewContext(code,c,{filename:'actual-teacher-controls-easy-client.js'});
 c.teacherTest.setDraft({requestId:'r1',ids:['q1'],title:'تدريب',grade:'g3',subject:'math',school:'',teacher:''});
 return {c,node,state,requests,exports,storage};
}
const guest={status:401,body:{error:'login_required'}},teacher=(id='teacher-a',csrf='csrf-a')=>({status:200,body:{teacher:{id,name:'معلم',school:'مدرسة',active:false,freeTrialAvailable:true},csrf}});
{
 const f=fixture();f.state.reply=guest;await f.c.teacherTest.loadAccount();
 assert.equal(f.c.teacherTest.hasTeacherAccount(),false);assert(f.node('easy-teacher-tools-body').hidden);assert(f.node('easy-key').hidden);assert(f.node('easy-share').hidden);
 await f.c.teacherTest.exportFile(true);assert.equal(f.exports.length,0);assert.equal(f.state.assigned,null);
 await f.c.teacherTest.exportFile(false);assert.equal(f.exports.length,1);assert.equal(f.exports[0].authorize,undefined);assert(!f.exports[0].html.includes('class="exam-answer"'));
 checks.push('Guest or student-only unauthenticated teacher state hides teacher tools, blocks key creation and keeps blank student PDF available without a redirect');
}
{
 const f=fixture();f.state.reply=teacher();await f.c.teacherTest.loadAccount();assert(f.c.teacherTest.hasTeacherAccount());assert(!f.node('easy-key').hidden);assert(!f.node('easy-share').hidden);
 await f.c.teacherTest.exportFile(true);assert.equal(f.exports.length,1);assert(f.exports[0].html.includes('class="exam-answer"'));assert.equal(typeof f.exports[0].authorize,'function');assert(f.requests.filter(r=>r.url==='/api/classroom/me').length>=3);
 checks.push('Signed-in free teacher can export a clearly separate answer key, with live session checks before preparation and delivery');
}
{
 const f=fixture();f.state.reply=teacher();await f.c.teacherTest.loadAccount();f.state.exportGate=()=>{f.state.reply=guest;};
 await f.c.teacherTest.exportFile(true);assert.equal(f.exports.length,1);assert.equal(f.exports[0].current(),false);assert(f.node('easy-key').hidden);
 f.state.reply=teacher('teacher-b','csrf-b');await f.c.teacherTest.loadAccount();assert.equal(await f.exports[0].authorize(),false);
 checks.push('Logout or account change between PDF preparation and delivery invalidates the old key action and hides stale teacher tools');
}
{
 const f=fixture();f.state.reply=teacher('teacher-b','csrf-b');f.c.teacherTest.setDraft({requestId:'r1',ids:['q1'],title:'تدريب',grade:'g3',subject:'math',url:'https://example.test/join/old',assignmentId:'old',teacherAccountId:'teacher-a'});
 await f.c.teacherTest.loadAccount();assert.equal(f.c.teacherTest.draft().url,undefined);assert.equal(f.c.teacherTest.draft().assignmentId,undefined);assert.equal(f.c.teacherTest.draft().ids[0],'q1');
 checks.push('Changing teacher accounts removes the prior account’s share link from the draft while preserving the practice questions');
}
{
 const f=fixture();let resolveFirst;let call=0;f.state.reply=()=>++call===1?new Promise(resolve=>{resolveFirst=resolve;}):teacher('teacher-b','csrf-b');
 const older=f.c.teacherTest.loadAccount();await f.c.teacherTest.loadAccount(true);resolveFirst(teacher('teacher-a','csrf-a'));await older;
 assert.equal(f.c.teacherTest.state().account.teacher.id,'teacher-b');
 checks.push('A late earlier account response cannot replace a more recent verified account');
}
{
 const f=fixture();f.state.reply=teacher();await f.c.teacherTest.loadAccount();let resolveRecheck;
 f.state.exportGate=()=>{f.state.reply=()=>new Promise(resolve=>{resolveRecheck=resolve;});};
 const pending=f.c.teacherTest.exportFile(true);
 await new Promise(resolve=>setTimeout(resolve,850));
 assert.equal(f.exports.length,1);assert.equal(f.exports[0].current(),true,'An in-flight recheck must not trip the 750 ms delivery watcher');
 resolveRecheck(teacher());await pending;assert.equal(f.exports[0].current(),true);
 checks.push('A slow same-account delivery recheck exceeding 750 ms keeps the prepared key valid while still awaiting authorization');
}
{
 const f=fixture();f.state.reply=teacher();await f.c.teacherTest.loadAccount();f.node('easy-profile-panel').hidden=false;
 let complete;f.state.reply=()=>new Promise(resolve=>{complete=resolve;});const pending=f.c.teacherTest.loadAccount();
 assert.equal(f.node('easy-profile-panel').hidden,false);complete(teacher());await pending;assert.equal(f.node('easy-profile-panel').hidden,false);
 f.state.reply=guest;await f.c.teacherTest.loadAccount();assert.equal(f.node('easy-profile-panel').hidden,true);
 checks.push('Rechecking an existing teacher session preserves an in-progress report-profile form; logout closes it');
}
console.log(JSON.stringify({passed:true,groups:checks.length,checks,scope:'Actual patched client functions with controlled account responses; browser layout and live Google not asserted'}));
