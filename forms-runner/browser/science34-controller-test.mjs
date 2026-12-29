// Private local regression. Simulate DOM, actor, storage and provider responses only.
// No browser, sockets, user accounts, cloud requests or prints of the private fixture.
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import relay,{Trial} from './relay.mjs';
import {cloudQuiz} from '../../project/worker/cloud-quiz23.mjs';
import questions from '../../project/worker/private/teacher-science34.json' with {type:'json'};
import * as QUESTION_PLAN from '../../project/cloudflare/published81/wisaa/question-plan.mjs';
import * as adapter from '../../project/cloudflare/published81/wisaa/google-draft.mjs';
const require=createRequire(new URL('../../project/package.json',import.meta.url));
const {Image,createCanvas}=require('@napi-rs/canvas'),sharp=require('sharp'),{parse}=require('acorn');
globalThis.Image=Image;
globalThis.document={createElement:t=>{assert.equal(t,'canvas');return createCanvas(1,1)}};
const hash=b=>createHash('sha256').update(b).digest('hex');
const script=name=>readFileSync(new URL('../../project/cloudflare/published81/wisaa/'+name,import.meta.url),'utf8');
const source=script('create-wizard.js');
const declarations=new Map();
function walk(n){
 if(!n||typeof n!=='object')return;
 if(n.type==='FunctionDeclaration'&&!declarations.has(n.id.name))declarations.set(n.id.name,source.slice(n.start,n.end));
 for(const v of Object.values(n))if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')walk(v);
}
walk(parse(source,{ecmaVersion:'latest',sourceType:'module'}));
const needed=['formsRequest','poolPayload','includedItems','copyQuestionData','assertPointsConsistent','resolvedItemPoints','pointsConflictInfo','nestedPointsConflict','actualQuestionPoints','hasExplicitPoints','round2'];
const data=needed.map(k=>{assert.ok(declarations.has(k));return declarations.get(k)}).join('\n');
const input=runInNewContext(data+'\nformsRequest({items:S.items},0)',{
 QUESTION_PLAN,S:{subject:'science',items:questions,print:{total:10,keyStyle:'separate',exclude:{}}},FORM_LETTERS:['أ'],
 deliveryTitle:()=> 'تدريب العلوم المصوّر للصف الخامس الابتدائي',gradeId:()=> 'p5',gradeLabel:()=> 'الخامس الابتدائي',subjectLabel:()=> 'العلوم'
});
assert.equal(input.questions.length,10);
assert.equal(input.questions.flatMap(q=>[q,...q.options]).filter(x=>x.media?.src).length,5);
const controller=script('visual-assets/wisaa-forms-ui.js').replace("import('/wisaa/google-draft.mjs' + suffix)",'Promise.resolve(global.adapter)');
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
const simulatedDom={createElement:t=>new El(t),createTextNode:t=>Object.assign(new El('#'),{textContent:t}),hidden:false};
function fixture(drop=true){
 const visuals=[];
 const m=new Map(),db={get:async key=>structuredClone(m.get(key)),put:async(k,v)=>m.set(k,structuredClone(v)),delete:async k=>(Array.isArray(k)?k:[k]).forEach(x=>m.delete(x)),setAlarm:async()=>{},transaction:async f=>f(db)};
 const agent='demo',secret='x'.repeat(40),editor=[],ops=[];
 const env={OWNER:hash(agent),PILOT:'synthetic-only',SECRET:secret,BROWSER:{script:async code=>{
   if(!code.includes('async function drive'))return Response.json({link:'https://live.browser.run/synthetic'},{headers:{'cf-browser-session-id':'session_demo'}});
   const a=JSON.parse(code.slice(code.lastIndexOf(')(context,')+10,-1)),s=a.step;
   if(s==='home')return Response.json({ok:true,ready:true});
   editor.push(s);
   if(s==='create')return Response.json({ok:true,id:'demo'});
   if(s==='init')return Response.json({ok:true,private:true});
   if(s==='verify')return Response.json({ok:true,private:true,questions:10,points:10,images:visuals,identityFields:['اسم الطالب الكامل','الصف والشعبة'].map(title=>({title,points:0}))});
   if(a.row.png){
     const {data,info}=await sharp(Buffer.from(a.row.png,'base64')).ensureAlpha().raw().toBuffer({resolveWithObject:true});
     visuals.push({number:s+3,w:info.width,h:info.height,pixels:hash(data)});
   }
   return Response.json({ok:true,index:s,points:a.row.points,identity:a.row.title,private:true,attached:!!a.row.png});
 }}};
 const trial=new Trial({storage:db},env);
 env.TRIAL={idFromName:x=>x,get:()=>trial};
 const cfg={WISAA_RUNNER_ORIGIN:'https://runner.invalid',WISAA_RUNNER_OWNER_ID:agent,WISAA_RUNNER_TOKEN:secret,WISAA_RUNNER_CONNECT:'1'};
 const api=async(path,body)=>{
   ops.push(body.op);
   const req=new Request('https://review.invalid'+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://review.invalid','X-CSRF-Token':'test'},body:JSON.stringify(body)});
   const result=await cloudQuiz(req,cfg,{uid:agent},async path=>Response.json(path==='/review-context'?{csrf:'test'}:{teacherId:'T',scopeId:'A'}),(url,init)=>relay.fetch(new Request(url,init),env));
   if(drop&&body.op==='submit'&&result.ok)return {ok:false,status:0}; // Accepted before a dropped reply.
   return {ok:result.ok,status:result.status,data:await result.json()};
 };
 return {visuals,api,service:adapter.cloud23(api,'T','A'),editor,ops,trial,m};
}
function mount(api,{reviewed=true,alt=false}={}){
 const me={teacherId:'T',scopeId:'A'},storage=new Map(),links=[];
 const sandbox={adapter,URL,Promise,console,document:simulatedDom,setTimeout,clearTimeout,
   sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
   open(url){return {document:{body:{},documentElement:{}},closed:false,location:{href:url,replace(x){this.href=x;links.push(x)}},close(){this.closed=true}}}
 };
 runInNewContext(controller,sandbox);
 const ui=sandbox.WisaaFormsUI.mount(new El('div'),{
   getActor:()=>me,captureDraftState:()=>({documentId:'science34',fingerprint:'science-rev1'}),draftOperationCurrent:()=>true,
   variant:()=>['0',alt],questionReviewCurrent:()=>reviewed,getDraftInput:async()=>({...input,totalPoints:10,studentImageDescriptions:alt}),api
 });
 const button=ui.root.querySelector('#cw-ms-primary');
 return {me,ui,button,storage,links,activate:()=>button.events.click(),status:()=>ui.root.querySelector('#cw-ms-v06-status').textContent};
}
const next=()=>new Promise(r=>setImmediate(r));
for(const alt of [false,true])for(const drop of [false,true])test('science34 to Forms / image descriptions='+alt+' / lost receipt='+drop,async()=>{
 const f=fixture(drop);
 await f.service.connect();
 let bytes,rows;
 const h=mount(async(path,body)=>{
   const r=await f.api(path,body);
   if(body.op==='submit'&&f.m.has('job')){
     rows=f.m.get('payload').questions;
     bytes=Buffer.byteLength(JSON.stringify({id:f.m.get('job').id,sourceId:body.sourceId,draft:body.draft}));
     for(let i=0;i<15;i++)await f.trial.alarm();
   }
   return r;
 },{alt});
 await h.activate();
 if(drop){assert.equal(h.ui.getState(),'checking',h.status());await h.activate()}
 assert.equal(h.ui.getState(),'open',h.status());
 assert.equal(rows.length,10);
 assert.equal(rows.reduce((s,q)=>s+q.points,0),10);
 assert.deepEqual(f.visuals.map(x=>x.number),[4,7]); // identity 1+2, scored 2+5
 assert.deepEqual(f.visuals.map(x=>[x.w,x.h]),[[1440,1240],[1050,140]]);
 assert.equal(rows[1].key,2);
 for(const [i,q] of rows.entries()){
    const expected=questions[i].options.findIndex(o=>(o?.id||o)===questions[i].answerKey);
    assert.equal(q.key,expected);
 }
 assert.equal(f.editor.filter(k=>k==='create').length,1);
 assert.deepEqual(f.ops,['connect','ready','submit','status']);
 assert.equal(h.links.length,1);assert.equal(f.m.has('payload'),false);
 assert.doesNotMatch([...h.storage.values()].join(''),/data:image|https:|answerKey/);
 console.info(JSON.stringify({synthetic:true,alt,drop,bytes,sourceImages:5,visuals:f.visuals.map(({number,w,h})=>({number,w,h})),questions:rows.length,ops:f.ops}));
});
test('no review blocks even programmatic activation',async()=>{
 const h=mount(async()=>({ok:true,data:{ready:true}}),{reviewed:false});
 await h.activate();assert.equal(h.storage.size,0);assert.equal(h.links.length,0);
});
test('a rejected older probe cannot overwrite a newer successful readiness response',async()=>{
 let defer,count=0;
 const h=mount(async()=>++count===1?new Promise((_,reject)=>{defer=reject}):{ok:true,data:{ready:true}});
 await h.ui.refresh();assert.equal(h.ui.getState(),'ready');
 defer(new Error('offline'));await next();assert.equal(h.ui.getState(),'ready');
});
test('a failed readiness request must not be described as disabled configuration',async()=>{
 const h=mount(async()=>({ok:false,status:503}));await next();
 assert.equal(h.ui.getState(),'connect');assert.equal(h.button.disabled,true);
 assert.match(h.status(),/تعذّر التحقق/);
});
for(const field of ['teacherId','scopeId'])test('discard readiness response for previous '+field,async()=>{
 let done;
 const calls=[];
 const h=mount((path,b)=>{calls.push(b.op);return new Promise(resolve=>{done=resolve})});
 h.me[field]='changed';done({ok:true,data:{ready:true}});
 await next();
 assert.equal(h.ui.getState(),'connect');assert.equal(h.button.disabled,true);
 assert.match(h.status(),/تغيّر/);assert.deepEqual(calls,['ready']);
});
for(const fail of ['provider-503','bad-response'])test('gateway distinguishes unavailable probe from unconfigured owner: '+fail,async()=>{
 const req=new Request('https://review.invalid/api/wisaa/teacher/cloud-quiz',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://review.invalid','X-CSRF-Token':'test'},body:JSON.stringify({op:'ready'})});
 const cfg={WISAA_RUNNER_ORIGIN:'https://runner.invalid',WISAA_RUNNER_OWNER_ID:'demo',WISAA_RUNNER_TOKEN:'x'.repeat(40)};
 const out=await cloudQuiz(req,cfg,{uid:'demo'},async()=>Response.json({csrf:'test'}),()=>Response.json({reason:'PRIVATE_FAILURE'},{status:fail==='provider-503'?503:200}));
 const data=await out.json();
 assert.equal(out.status,503);
 assert.equal(data.ready,false);assert.equal(data.error,'runner_ready_unavailable');
 assert.doesNotMatch(JSON.stringify(data),/PRIVATE_FAILURE/);
});
