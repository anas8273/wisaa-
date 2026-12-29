// Deterministic controller tests. Real browser asset, real image projection, simulated DOM and Microsoft.
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as adapter from '../cloudflare/published81/wisaa/google-draft.mjs';
const file=process.argv[2]||'cloudflare/published81/wisaa/visual-assets/wisaa-forms-ui.js';
const js=readFileSync(file,'utf8').replace("import('/wisaa/google-draft.mjs' + suffix)",'Promise.resolve(global.adapter)');
class El {
 constructor(tag){this.tag=tag;this.attrs={};this.kids=[];this.events={};this.value='';this.textContent='';this.isConnected=true;this.dataset={};}
 appendChild(e){this.kids.push(e);return e}
 append(...e){this.kids.push(...e)}
 after(e){this.kids.push(e)}
 setAttribute(k,v){this.attrs[k]=String(v);if(k==='id')this.id=v}
 getAttribute(k){return this.attrs[k]}
 removeAttribute(k){delete this.attrs[k];if(k==='href')delete this.href}
 addEventListener(k,fn){this.events[k]=fn}
 replaceChildren(...kids){this.kids=kids}
 remove(){this.isConnected=false}
 querySelector(q){return this.kids.find(k=>k.id===q.slice(1))||this.kids.map(k=>k.querySelector?.(q)).find(Boolean)||null}
}
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const edit='https://forms.office.com/Pages/DesignPageV2.aspx?id=c91_k&subpage=design';
const doc={createElement:t=>new El(t),createTextNode:t=>Object.assign(new El('#'),{textContent:t}),hidden:false};
const wait=()=>new Promise(r=>setImmediate(r));
function rig(mode='ok',storage=new Map(),fingerprint='rev-A'){
 let reviewed=mode!=='unreviewed',me={teacherId:'t',scopeId:'a'},ticket={documentId:'exam1',fingerprint},pending=0,log=[],opened=[],tabs=[],ok=true;
 let sandbox={URL,Promise,console,document:doc,adapter,setTimeout:fn=>setTimeout(fn,1),clearTimeout,sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},open(url){
   if(mode==='blocked')return null;
   let t={document:{body:{},documentElement:{}},closed:false,location:{href:url,replace(x){this.href=x;opened.push(x)}},close(){this.closed=true}};
   tabs.push(t);return t;
 }};
 runInNewContext(js,sandbox);
 const ctx={
  getActor:()=>me,captureDraftState:()=>({...ticket}),draftOperationCurrent:t=>t.fingerprint===ticket.fingerprint,
  variant:()=>['0',false],questionReviewCurrent:()=>reviewed,
  async getDraftInput(){return {title:'مساحة مستطيل',includeKey:true,totalPoints:1,questions:[{stem:'حدّد الشكل',type:'mcq',points:1,answerKey:mode==='nokey'?'':'opt_1',options:['أ','ب'],media:{type:'image',src:png,alt:'قياس'}}]}},
  async api(url,b){
    log.push(b.op);
    if(b.op==='ready')return {ok:true,data:{ready:mode!=='down'&&mode!=='locked'&&(mode!=='link'||log.includes('connect')),setup:mode==='link',locked:mode==='locked'}};
    if(b.op==='connect')return {ok:true,data:{loginUrl:'https://live.browser.run/test'}};
    if(b.op==='submit'){
      ok=!!(b.reviewed&&!b.draft.createTemplate&&JSON.stringify(b.draft).includes('iVBOR'));
      if(mode==='reject'&&log.filter(x=>x==='submit').length===1)return {ok:false,status:429,data:{error:'runner_http_429'}};
      if(mode==='timeout')return {ok:false,status:504};
      return {ok:true,data:{status:'queued'}};
    }
    if(mode==='change')ticket.fingerprint='rev-B';
    if(mode==='school')me.scopeId='other';
    if(mode==='wait' && !pending++)return {ok:false,status:422};
    if(mode==='wait' && pending===2)return {ok:true,data:{status:'running'}};
    if(mode==='lost' && !pending++)return {ok:false,status:422};
    return {ok:true,data:{status:'ready',editUrl:mode==='bad'?'https://example.org/':edit}};
  }
 };
 const ui=sandbox.WisaaFormsUI.mount(new El('div'),ctx);
 const button=ui.root.querySelector('#cw-ms-primary');
 return {setReview:v=>reviewed=v,setSchool:v=>me.scopeId=v,setRevision:v=>ticket.fingerprint=v,sandbox,ui,host:ui.root,button,log,opened,tabs,storage,ok:()=>ok,launch(){return button.activate?button.activate():button.events.click()}};
}
for(const mode of ['ok','down','locked','link','blocked','double','bad','change','school','timeout','lost','unreviewed','nokey']){
 test(mode,async()=>{
  let h=rig(mode);
  if(!h.button.activate)await wait();
  const run=h.launch();if(mode==='double')await h.launch();await run;await wait();
  if(mode==='timeout'||mode==='lost'){
    assert.equal(h.ui.getState(),'checking');
    await h.launch();assert.equal(h.log.at(-1),'status');
  }
  const expect=!['down','locked','unreviewed','nokey'].includes(mode);
  assert.equal(h.log.filter(x=>x==='submit').length,+expect);
  assert.equal(h.ok(),true);
  const complete=expect&&!['change','school','bad'].includes(mode);
  assert.equal(h.ui.getState()==='open',complete);
  assert.equal(h.opened.filter(x=>x===edit).length,+(complete&&mode!=='blocked'));
  if(complete)assert.equal(h.host.querySelector('#cw-ms-open-direct').href,edit);
  assert.ok(!Array.from(h.storage.values()).join('').includes('forms.office.com'));
  assert.ok(!Array.from(h.storage.values()).join('').includes('iVBOR'));
 });
}
test('A fresh revision must never display a previous edit URL',async()=>{
 let a=rig();await wait();await a.launch();await wait();await wait();
 assert.equal(a.ui.getState(),'open');
 let b=rig('ok',a.storage,'rev-B');await wait();assert.equal(b.ui.getState(),'ready');
 let c=rig('ok',a.storage);await wait();assert.equal(c.ui.getState(),'checking');await c.launch();
 assert.deepEqual(c.log,['ready','status']);assert.equal(c.ui.getState(),'open');
});
test('teacher link refuses response mode',()=>{
 const h=rig();assert.equal(h.sandbox.WisaaFormsUI.validateEditUrl(edit.replace('design','response')),null);
});


test('A definite no-write response permits an explicit retry without a phantom lookup',async()=>{
 const h=rig('reject');await h.launch();assert.equal(h.ui.getState(),'ready');
 assert.equal(h.storage.size,0);await h.launch();assert.equal(h.ui.getState(),'open');
 assert.deepEqual(h.log,['ready','submit','submit','status']);
});

test('respondent URLs must not smuggle editor, template or private parameters',()=>{
 const f=rig().sandbox.WisaaFormsUI.validateStudentResponseUrl;
 const clean='https://forms.office.com/Pages/ResponsePage.aspx?id=abc_123';
 assert.equal(f(clean).ok,true);
 assert.equal(f('https://forms.cloud.microsoft/r/ABC123').ok,true);
 for(const suffix of ['&shareToken=demo','&ID=other','&subpage=design','#edit','&email=test%40example.org']){
   assert.equal(f(clean+suffix).ok,false,suffix);
 }
});

for(const via of ['shortcut','anchor'])test('close a previous school receipt before '+via,async()=>{
 const h=rig();await h.launch();assert.equal(h.ui.getState(),'open');
 const a=h.host.querySelector('#cw-ms-open-direct');
 assert.equal(a.hidden,false);h.setSchool('other-school');
 let denied=false;
 if(via==='shortcut')await h.launch();
 else {a.events.click?.({preventDefault(){denied=true;}});assert.equal(denied,true);}
 assert.equal(a.hidden,true);assert.ok(!a.href);
 assert.equal(h.log.filter(x=>x==='submit').length,1);
 assert.equal(h.opened.length,1);
});

const student='https://forms.office.com/r/quiz123';
function pasteStudent(h,url=student){
  const input=h.host.querySelector('#cw-ms-student-url');
  input.value=url;input.events.input();
  h.host.querySelector('#cw-ms-verify-student').events.click();
  return input;
}
for (const variant of ['school','revision'])for (const event of ['click','auxclick','contextmenu','focus','pointerdown','copy','blur']) {
 test('Student link cannot move to another '+variant+' on '+event, async()=>{
   const h=rig();await wait();
   const copied=[];
   h.sandbox.navigator={clipboard:{writeText:async url=>copied.push(url)}};
   const input=pasteStudent(h), link=h.host.querySelector('#cw-ms-open-student');
   assert.equal(link.href,student);
   const btn=h.host.querySelector('#cw-ms-copy-student');
   btn.events.click();await wait();
   assert.deepEqual(copied,[student]);
   if(variant==='school')h.setSchool('b');else h.setRevision('rev-B');
   if(event==='copy')btn.events.click();
   else if(event==='blur')input.events.blur();
   else {
     let prevented=false;link.events[event]?.({preventDefault:()=>prevented=true});
     assert.equal(prevented,true,'stale link should be blocked');
   }
   await wait();assert.equal(input.value,'');assert.ok(!link.href);assert.equal(link.hidden,true);
   assert.equal(btn.hidden,true);assert.deepEqual(copied,[student]);
   assert.equal(h.storage.size,1,'a stale URL must never get stored under a new identity');
 });
}
test('An edited student URL cannot resurrect a prior value after reload',async()=>{
  const a=rig();await wait();const input=pasteStudent(a);
  const same=rig('ok',a.storage);await wait();
  assert.equal(same.host.querySelector('#cw-ms-open-student').href,student);
  input.value='edited';input.events.input();
  const b=rig('ok',a.storage);await wait();assert.equal(b.host.querySelector('#cw-ms-student-url').value,'');
});
test('An identical pending receipt is polled to completion on one recovery tap',async()=>{
  const h=rig('wait');await h.launch();assert.equal(h.ui.getState(),'checking');
  await h.launch();assert.equal(h.ui.getState(),'open');
  assert.deepEqual(h.log,['ready','submit','status','status','status']);
  assert.deepEqual(h.opened,[edit]);
});
test('Student response must fit the open form when both expose long IDs',async()=>{
 const h=rig();await h.launch();
 const link=h.host.querySelector('#cw-ms-open-student');
 const a='https://forms.office.com/Pages/ResponsePage.aspx?id=';
 pasteStudent(h,a+'another');assert.ok(!link.href);
 pasteStudent(h,a+'c91_k');assert.equal(link.href,a+'c91_k');
});
test('Response ID casing cannot change the selected form',async()=>{
 const h=rig();await h.launch();
 for(const id of ['ID','Id','iD']){
   pasteStudent(h,'https://forms.office.com/Pages/ResponsePage.aspx?'+id+'=another');
   assert.ok(!h.host.querySelector('#cw-ms-open-student').href);
 }
});
test('A revoked review cannot leave the student link usable',async()=>{
 const h=rig();await wait();const input=pasteStudent(h);
 const copied=[];h.sandbox.navigator={clipboard:{writeText:async x=>copied.push(x)}};
 h.setReview(false);h.host.querySelector('#cw-ms-copy-student').events.click();await wait();
 assert.equal(input.value,'');assert.equal(copied.length,0);assert.ok(!h.host.querySelector('#cw-ms-open-student').href);
});
