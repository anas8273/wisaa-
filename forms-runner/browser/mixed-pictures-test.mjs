// A real Wisaa projection, HTTP gateway, relay and image codecs. No provider,
// user account or sockets. The in-memory editor only supplies synthetic receipts.
import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import relay,{Trial} from './relay.mjs';
import {prepareMs25,ms25SourceId,cloud23} from '../../project/cloudflare/published81/wisaa/google-draft.mjs';
import {cloudQuiz} from '../../project/worker/cloud-quiz23.mjs';
const require=createRequire(new URL('../../project/package.json',import.meta.url));
const {Image,createCanvas,loadImage}=require('@napi-rs/canvas'), sharp=require('sharp');
globalThis.Image=Image;
globalThis.document={createElement:name=>{assert.equal(name,'canvas');return createCanvas(1,1)}};
const hash=x=>createHash('sha256').update(x).digest('hex');
const profile='synthetic-choice-png-v1';
const source={title:'تدريب بصري',reviewed:true,teacherTools35:true,includeKey:true,questions:[]};
const visuals=[];
for(let i=0;i<10;i++){
 const q={stem:'اختر الإجابة رقم '+(i+1),type:'mcq',points:1,options:['غيم','شمس','مطر'],answerKey:'opt_'+(1+i%3)};
 if(i%2===0){
   const c=createCanvas(80+i,40+i),ctx=c.getContext('2d');
   ctx.fillStyle=['red','blue','brown','orange','green'][i/2];ctx.fillRect(2+i,2,25,26);
   const format=i%4?'png':'jpeg';
   const image=await sharp(c.toBuffer('image/png')).withExif({IFD0:{Artist:'EXCLUDED_PRIVATE'}}).toFormat(format).toBuffer();
   const src='data:image/'+format+';base64,'+image.toString('base64');
   q.media={type:'image',src,alt:'EXCLUDED_PRIVATE'};
   // Compute independently before the app sees the image.
   const bitmap=await loadImage(image);
   const ref=createCanvas(c.width,c.height),r=ref.getContext('2d');
   r.fillStyle='white';r.fillRect(0,0,c.width,c.height);r.drawImage(bitmap,0,0);
   visuals.push({number:i+3,w:c.width,h:c.height,pixels:hash(r.getImageData(0,0,c.width,c.height).data)});
 }
 source.questions.push(q);
}
function fixture(drop=true){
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
 return {api,service:cloud23(api,'T','A'),editor,ops,trial,m};
}
test('mixed images survive preflight, a lost response and status-only recovery',async()=>{
 const {service,editor,ops,trial,m}=fixture();
 await service.connect();
 const {ready,runnerProfile}=await service.probe();
 assert.equal(ready,true);
 const draft=await prepareMs25({...source,runnerProfile});
 draft.createTemplate=false;
 const id=ms25SourceId(draft);
 let outcome;
 try{await service.remote(draft,()=>true,()=>{});}catch(e){outcome=e}
 assert.equal(outcome?.uncertainSubmit,true,'expected acceptance before disconnect, got status '+outcome?.status);
 assert.equal(outcome.sourceId,id);
 const saved=m.get('payload');
 assert.equal(saved.questions.length,10);
 for(const {number,w,h,pixels} of visuals){
   const row=saved.questions[number-3];
   assert.ok(row.image.startsWith('data:image/png;base64,'));
   const picture=Buffer.from(row.image.split(',')[1],'base64');
   const checked=await sharp(picture).ensureAlpha().raw().toBuffer({resolveWithObject:true});
   assert.equal(checked.info.width,w);assert.equal(checked.info.height,h);
   assert.equal(hash(checked.data),pixels);
   assert.equal(picture.includes(Buffer.from('EXCLUDED_PRIVATE')),false);
   assert.equal((await sharp(picture).metadata()).exif,undefined);
 }
 assert.equal(JSON.stringify(saved).includes('EXCLUDED_PRIVATE'),false);
 for(let i=0;i<15;i++)await trial.alarm();
 const result=await service.reconcile(id,()=>true,()=>{});
 assert.equal(result.status,'ready');assert.ok(result.editUrl);
 assert.deepEqual(ops,['connect','ready','submit','status']);
 assert.equal(editor.filter(x=>x==='create').length,1);
 assert.equal(m.has('payload'),false);
 assert.equal(runnerProfile,profile);
});
test('full image-capable runner remains unchanged, same logical source',async()=>{
 const original=await prepareMs25(source);
 assert.equal(original.questions[0].image,source.questions[0].media.src);
 const alt=await prepareMs25({...source,runnerProfile:profile});
 assert.equal(ms25SourceId(alt),ms25SourceId(original));
 assert.notEqual(hash(original.questions[0].image),hash(alt.questions[0].image));
 assert.ok(alt.questions[0].image.startsWith('data:image/png;base64,'));
});
test('oversized image blocked locally without dropping or shrinking it',async()=>{
 const copy=structuredClone(source);
 const canvas=createCanvas(600,500),ctx=canvas.getContext('2d'),pix=ctx.createImageData(600,500);
 let seed=9;
 for(let i=0;i<pix.data.length;i++)pix.data[i]=i%4===3?255:((seed=Math.imul(seed,1664525)+1013904223)>>>24);
 ctx.putImageData(pix,0,0);
 copy.questions[0].media.src=canvas.toDataURL('image/png');
 await assert.rejects(prepareMs25({...copy,runnerProfile:profile}),/٧٠٠/);
 assert.equal((await prepareMs25(copy)).questions[0].image,copy.questions[0].media.src);
});
test('lossy or unsupported question conversion not permitted',async()=>{
 const copy=structuredClone(source);
 copy.questions=[{stem:'برر اختيارك',type:'essay',points:1,options:[],answerKey:null}];
 assert.equal((await prepareMs25(copy)).questions[0].type,'essay');
 await assert.rejects(prepareMs25({...copy,runnerProfile:profile}),/اختيار/);
});

// Exercise the actual one-tap controller against the above pipeline.
// Only the DOM, private editor session, click target and network are simulated.
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import * as adapter from '../../project/cloudflare/published81/wisaa/google-draft.mjs';
const asset=readFileSync(new URL('../../project/cloudflare/published81/wisaa/visual-assets/wisaa-forms-ui.js',import.meta.url),'utf8');
const controller=asset.replace("import('/wisaa/google-draft.mjs' + suffix)",'Promise.resolve(global.adapter)');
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
async function mounted(input,drop){
 const f=fixture(drop),opened=[],storage=new Map();
 await f.service.connect();
 const sandbox={adapter,URL,Promise,console,document:simulatedDom,setTimeout,clearTimeout,
   sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
   open(url){
     const t={document:{body:{},documentElement:{}},closed:false,location:{href:url,replace(x){this.href=x;opened.push(x)}},close(){this.closed=true}};
     return t;
   }};
 runInNewContext(controller,sandbox);
 const ctx={
   getActor:()=>({teacherId:'T',scopeId:'A'}),captureDraftState:()=>({documentId:'quiz',fingerprint:'one'}),draftOperationCurrent:()=>true,
   variant:()=>['0',false],questionReviewCurrent:()=>true,getDraftInput:async()=>input,
   api:async(path,body)=>{
     const r=await f.api(path,body);
     if(body.op==='submit'&&f.m.has('job')){
       for(let i=0;i<15;i++)await f.trial.alarm();
     }
     return r;
   }
 };
 const ui=sandbox.WisaaFormsUI.mount(new El('div'),ctx);
 const button=ui.root.querySelector('#cw-ms-primary');
 const activate=()=>button.events.click();
 // First activation must wait for the existing readiness query, not submit twice.
 await Promise.all([activate(),activate()]);
 return {...f,ui,opened,storage,activate};
}
for(const drop of [false,true])test('controller, five images, no duplicate on double tap, lost receipt='+drop,async()=>{
 const a=await mounted(source,drop);
 if(drop){assert.equal(a.ui.getState(),'checking');await a.activate()}
 assert.equal(a.ui.getState(),'open');
 assert.deepEqual(a.ops,['connect','ready','submit','status']);
 assert.equal(a.opened.length,1);
 assert.equal(a.editor.filter(step=>step==='create').length,1);
 assert.equal(a.editor.filter(Number.isInteger).length,10);
 assert.equal(a.storage.size,1);
 assert.doesNotMatch([...a.storage.values()].join(''),/data:image|EXCLUDED_PRIVATE|https:|answerKey/);
 assert.equal((await a.service.probe()).locked,true);
});
test('unsupported pilot type is rejected before persisting a write or sending any content',async()=>{
 const a=await mounted({...source,questions:[{type:'essay',stem:'برر اختيارك',points:1,options:[],answerKey:null}]},false);
 assert.deepEqual(a.ops,['connect','ready']);
 assert.equal(a.storage.size,0);assert.equal(a.ui.getState(),'ready');
 assert.equal(a.editor.length,0);assert.equal(a.opened.length,0);
 assert.match(a.ui.root.querySelector('#cw-ms-v06-status').textContent,/اختيار/);
});
