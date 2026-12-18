import assert from 'node:assert/strict';
import vm from 'node:vm';
import {parse} from 'acorn';
import {files} from '../cloudflare/published81/modules/pdf-assets.js';
import {patchTeacherControlsClient} from '../cloudflare/published81/teacher-controls-build-patch.mjs';

const checks=[];
const teacher=(id='teacher-a')=>({status:200,body:{teacher:{id,name:'معلم',school:'مدرسة',active:false,freeTrialAvailable:true},csrf:'csrf-'+id}});
const model=id=>({requestId:id,ids:['q1'],title:'نموذج '+id,grade:'g3',subject:'math',school:'',teacher:''});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function deferred(){let resolve;return {promise:new Promise(done=>{resolve=done;}),resolve:value=>resolve(value)};}
function fixture(){
 const nodes=new Map(),requests=[],state={reply:teacher(),handler:null,updates:0,assigned:null};
 const node=id=>{if(!nodes.has(id))nodes.set(id,{id,hidden:false,disabled:false,value:'',textContent:'',classList:{toggle(){}},setAttribute(){},focus(){},scrollIntoView(){}});return nodes.get(id);};
 const c={console,AbortController,setTimeout,clearTimeout,location:{assign:value=>state.assigned=value},sessionStorage:{setItem(){}},document:{hidden:false,querySelector:selector=>selector.startsWith('#')?node(selector.slice(1)):null,querySelectorAll:()=>[]},fetch:async(url,options)=>{
  requests.push({url,options});const result=state.handler?await state.handler(url,options):state.reply;return {ok:result.status===200,status:result.status,json:async()=>result.body};
 },recordPreview(){state.updates++;}};c.window=c;
 let code=patchTeacherControlsClient(files['/easy-client.js'].body);
 // Keep all account/profile/share handlers intact; the unrelated question DOM
 // renderer is replaced so this suite only needs a controlled form surface.
 const functions=[];function walk(n){if(!n||typeof n!=='object')return;if(n.type==='FunctionDeclaration'&&n.id?.name==='updatePreview')functions.push(n);for(const value of Object.values(n)){if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);}}walk(parse(code,{ecmaVersion:'latest'}));
 assert.equal(functions.length,1);const fn=functions[0];code=code.slice(0,fn.start)+'function updatePreview(){recordPreview();}'+code.slice(fn.end);
 code=code.replace('};start();','};window.lifecycleTest={loadAccount,share,saveProfile,hasTeacherAccount,getDraft:()=>draft,setDraft:value=>{draft=value;}};');
 vm.runInNewContext(code,c);c.lifecycleTest.setDraft(model('first'));
 return {c,node,state,requests,test:c.lifecycleTest};
}
{
 const f=fixture(),gate=deferred();f.state.handler=()=>gate.promise;
 const first=f.test.loadAccount(),second=f.test.loadAccount();assert.equal(first,second);assert.equal(f.requests.length,1);
 gate.resolve(teacher());await Promise.all([first,second]);assert(f.test.hasTeacherAccount());
 await f.test.loadAccount();assert.equal(f.requests.length,2,'A completed check must not be cached indefinitely');
 checks.push('Concurrent account consumers await one request; a later action still checks the live session');
}
{
 const f=fixture();await f.test.loadAccount();const gate=deferred();f.state.handler=()=>gate.promise;
 const sharing=f.test.share();f.test.setDraft(model('replacement'));gate.resolve(teacher());await sharing;
 assert.equal(f.requests.filter(x=>x.url.endsWith('/assignments')).length,0);assert.equal(f.test.getDraft().url,undefined);assert(f.node('easy-status').textContent.includes('تغيّر الحساب أو النموذج'));
 checks.push('A model changed during account verification cannot be shared under the earlier click');
}
{
 const f=fixture();await f.test.loadAccount();const gate=deferred();f.state.handler=()=>gate.promise;
 const sharing=f.test.share();gate.resolve(teacher('teacher-b'));await sharing;
 assert.equal(f.requests.filter(x=>x.url.endsWith('/assignments')).length,0);assert.equal(f.state.assigned,null);
 checks.push('A different account returned by the sharing recheck requires a new explicit share action');
}
{
 const f=fixture();await f.test.loadAccount();const gate=deferred();f.node('easy-profile-name').value='المعلم الأول';f.node('easy-profile-school').value='مدرسته';
 f.state.handler=url=>url.endsWith('/profile')?gate.promise:teacher();
 const saving=f.test.saveProfile({preventDefault(){}});await tick();assert(f.requests.some(x=>x.url.endsWith('/profile')));
 f.test.setDraft(model('replacement'));gate.resolve({status:200,body:{ok:true}});await saving;
 assert.equal(f.test.getDraft().teacher,'');assert.equal(f.test.getDraft().school,'');assert.equal(f.state.updates,0);assert(!f.requests.some(x=>x.url.endsWith('/assignments')));assert.equal(f.node('easy-profile-save').disabled,false);
 checks.push('A late profile save preserves a newer model and never creates its link automatically');
}
{
 const f=fixture();await f.test.loadAccount();const gate=deferred();f.node('easy-profile-name').value='المعلم الأول';f.node('easy-profile-school').value='مدرسته';
 f.state.handler=url=>url.endsWith('/profile')?gate.promise:teacher();
 const saving=f.test.saveProfile({preventDefault(){}});await tick();f.state.handler=url=>url.endsWith('/profile')?gate.promise:teacher('teacher-b');await f.test.loadAccount(true);
 assert.equal(f.node('easy-profile-name').value,'');assert.equal(f.node('easy-profile-school').value,'');assert.equal(f.node('easy-profile-panel').hidden,true);
 gate.resolve({status:200,body:{ok:true}});await saving;assert.equal(f.test.getDraft().teacher,'');assert(!f.requests.some(x=>x.url.endsWith('/assignments')));
 checks.push('Account changes clear the prior report form and suppress a stale profile completion');
}
{
 const f=fixture();await f.test.loadAccount();f.node('easy-profile-name').value='المعلم';f.node('easy-profile-school').value='المدرسة';
 f.state.handler=url=>url.endsWith('/profile')?{status:200,body:{ok:true}}:url.endsWith('/assignments')?{status:200,body:{id:'assignment-1',url:'https://example.test/join/1'}}:teacher();
 await f.test.saveProfile({preventDefault(){}});
 assert.equal(f.test.getDraft().teacher,'المعلم');assert.equal(f.test.getDraft().school,'المدرسة');assert.equal(f.test.getDraft().teacherAccountId,'teacher-a');assert.equal(f.test.getDraft().assignmentId,'assignment-1');assert.equal(f.requests.filter(x=>x.url.endsWith('/assignments')).length,1);assert.equal(f.node('easy-profile-save').disabled,false);
 checks.push('Unchanged account and model complete profile saving and create exactly one owned student link');
}
{
 const f=fixture();await f.test.loadAccount();let savedRequestId=null,creates=0;
 const used=teacher();used.body.teacher.freeTrialAvailable=false;used.body.teacher.trialAssignmentId='assignment-recovered';
 f.state.handler=(url,options)=>{
  if(url.endsWith('/me'))return savedRequestId?used:teacher();
  if(url.endsWith('/assignments')){
   const payload=JSON.parse(options.body);
   if(!savedRequestId){savedRequestId=payload.requestId;creates++;throw new TypeError('Network response lost after server commit');}
   return payload.requestId===savedRequestId?{status:200,body:{id:'assignment-recovered',url:'https://example.test/join/recovered',reused:true}}:{status:403,body:{error:'free_trial_used'}};
  }
  throw Error('Unexpected request '+url);
 };
 await f.test.share();assert.equal(f.test.getDraft().url,undefined);assert.equal(creates,1);
 await f.test.share();
 assert.equal(f.requests.filter(x=>x.url.endsWith('/assignments')).length,2,'Retry must reach the idempotent endpoint after the free trial becomes used');
 assert.equal(f.test.getDraft().assignmentId,'assignment-recovered');assert.equal(creates,1);
 assert(f.node('easy-status').textContent.includes('استعدنا رابط'));
 f.test.setDraft(model('different-model'));await f.test.share();
 assert.equal(f.test.getDraft().url,undefined);assert.equal(creates,1);assert.equal(f.node('easy-manage').hidden,false);
 checks.push('A lost creation response recovers the same saved link after free-trial consumption; a different model still receives the server free-trial limit');
}
console.log(JSON.stringify({passed:true,groups:checks.length,checks,scope:'Actual patched client account, profile and share handlers with delayed HTTP fixtures; question rendering and live authentication are outside this suite'}));
