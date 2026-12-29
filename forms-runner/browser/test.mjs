import relay,{Trial} from './relay.mjs';
import {script} from './engine.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const q={title:'Read the profile: Which word is plural?',options:['books','book'],type:'choice',key:0,points:2};
const first={schema:'wisaa.ms.teacher.v25',title:'اختبار متنوع',description:'',formCode:'',teacherReviewRequired:true,liveVerified:false,createTemplate:false,questions:[q],totalPoints:2};
const d={...first,questions:Array.from({length:10},(_,i)=>({...q,title:'البند '+i,...(i%2?{}:{image:png})})),totalPoints:20};
const id='a'.repeat(64),sourceId='A'.repeat(32);
// Independent RGBA digests calculated from source PNG files with Python Pillow.
const reference=new Map([
  ['1x1','e3820096cb82366b860b8a4e668453a7aaaf423af03bdf289fa308ea03a79332'],
  ['1440x1240','8fe0369c663339638dd4adc5c990d859b92b70008465117c290c05469b6d7aa4'],
  ['1050x140','e62df897bb501ccbb4c9af923afedbc8a87d0650a29b8105afbc1da311a1f235'],
]);
const owner=createHash('sha256').update('synthetic').digest('hex');
const creds={OWNER:owner,SECRET:'x'.repeat(40),PILOT:'synthetic-only'};
const headers={Authorization:'Bearer '+creds.SECRET,'X-Wisaa-Owner':owner,'Content-Type':'application/json'};
function fixture(fail=''){
 const m=new Map(),db={get:async k=>structuredClone(m.get(k)),put:async(k,v)=>m.set(k,structuredClone(v)),delete:async k=>(Array.isArray(k)?k:[k]).forEach(x=>m.delete(x)),setAlarm:async()=>{},transaction:async f=>f(db)};
 const calls=[];
 const env={...creds,BROWSER:{script:async code=>{
   if(!code.includes('async function drive'))return Response.json({link:'https://live.browser.run/synthetic'},{headers:{'cf-browser-session-id':'session_demo'}});
   const args=JSON.parse(code.slice(code.lastIndexOf(')(context,')+10,-1));
   const k=args.step;
   if(k==='home')return Response.json({ok:true,ready:true});
   calls.push(k);
   if(k==='create'){assert.ok(!args.title);if(fail==='lost')throw Error('interrupted');return Response.json({ok:true,id:'demo'})}
   if(k==='init')return Response.json({ok:true,private:fail!=='privacy'});
   if(k==='student'||k==='group'){
    assert.equal(args.row.title,k==='student'?'اسم الطالب الكامل':'الصف والشعبة');
    assert.equal(args.row.points,0);assert.equal(args.row.identity,true);
    return Response.json({ok:true,index:k,identity:args.row.title,points:fail==='identity-score'?1:0,attached:false,private:true});
   }
   if(k==='verify')return Response.json({ok:true,private:true,questions:args.rows.filter(q=>!q.identity).length,
       identityFields:fail==='identity-missing'?[]:args.rows.filter(q=>q.identity).map(({title,points})=>({title,points})),
       points:args.rows.reduce((s,r)=>s+r.points,0),
       images:args.rows.flatMap((r,i)=>r.size?[{number:i+(fail==='misplaced'?2:1),w:r.size[0],h:r.size[1],pixels:fail==='substituted'?'0'.repeat(64):fail==='unreadable'?undefined:reference.get(r.size.join('x'))}]:[])});
   return Response.json({ok:true,index:k,private:true,points:args.row.points,attached:!!args.row.png&&fail!=='missing'});
  },closeSession:async()=>{}}};
 const trial=new Trial({storage:db},env);
 env.TRIAL={idFromName:x=>x,get:o=>{assert.equal(o,owner);return trial}};
 const request=(path,body,h={})=>relay.fetch(new Request('https://runner.invalid'+path,{headers:{...headers,...h},...(body?{method:'POST',body:JSON.stringify(body)}:{})}),env);
 return {m,trial,env,calls,request};
}
const body={draft:d,id,sourceId};
{
 const {request,env,calls}=fixture();
 for(const h of [{Authorization:'Bearer bad'},{'X-Wisaa-Owner':'d'.repeat(64)},{Origin:'https://example.org'}])assert.equal((await request('/connect',{},h)).status,404);
 env.PILOT='';assert.equal((await request('/connect',{})).status,404);env.PILOT=creds.PILOT;
 assert.equal((await request('/jobs',body)).status,403);
 assert.equal((await request('/connect',{})).status,200);
 for(const change of [x=>x.teacherReviewRequired=false,x=>x.createTemplate=true,x=>x.liveVerified=true,x=>x.questions[1].key=3,x=>x.questions[0].image=png.replace('Nk','Nl'),x=>x.questions[1].image='https://example.org',x=>x.totalPoints++,x=>x.questions[0].type='essay',x=>x.extra=true,x=>x.title='file:/data',x=>x.questions[1].title='أ'.repeat(360000)]){
  const draft=structuredClone(d);change(draft);assert.equal((await request('/jobs',{...body,draft})).status,422);
 }
 assert.equal(calls.length,0);
 console.log('PASS restricted pilot, owner, origin, authentication, session and 11 malformed/oversize cases');
}
for(const [draft,fail] of [[first,''],[d,''],[d,'missing'],[d,'privacy'],[d,'lost'],[d,'misplaced'],[d,'substituted'],[d,'unreadable'],[d,'identity-score'],[d,'identity-missing'],...(process.argv[2]?[[JSON.parse(readFileSync(process.argv[2])),'']]:[])]){
 const {request,m,trial,calls}=fixture(fail);
 assert.equal((await request('/connect',{})).status,200);
 const payload={...body,draft};
 assert.equal((await request('/jobs',payload)).status,200);
 assert.equal((await request('/jobs',payload)).status,200);
 assert.equal((await request('/jobs',{...payload,sourceId:'B'.repeat(32)})).status,409);
 for(let i=0;i<draft.questions.length+5;i++)await trial.alarm();
 const result=await (await request('/jobs/'+id)).json();
 assert.equal(result.status,fail?'failed':'ready');assert.equal(!!result.editUrl,!fail);assert.equal(m.has('payload'),false);
 assert.equal(calls.filter(k=>k==='create').length,1);
 if(!fail)assert.deepEqual(calls,['create','init','student','group',...draft.questions.map((_,i)=>i),'verify']);
 m.get('session').until=0;await trial.alarm();assert.equal((await request('/connect',{})).status,409);
 console.log('PASS',draft.questions.length,'items',draft.totalPoints,'points',draft.questions.filter(q=>q.image).length,'PNG',fail||'success','one create, no payload or repeat');
}
if(process.argv[3]){
 const {cloudQuiz}=await import(new URL(process.argv[3],import.meta.url));
 const {trial,env}=fixture();
 const config={WISAA_RUNNER_ORIGIN:'https://runner.invalid',WISAA_RUNNER_OWNER_ID:'synthetic',WISAA_RUNNER_TOKEN:creds.SECRET,WISAA_RUNNER_CONNECT:'1'};
 const post=async data=>{
  const req=new Request('https://wisaa.invalid/test',{method:'POST',headers:{Origin:'https://wisaa.invalid','X-CSRF-Token':'test','Content-Type':'application/json'},body:JSON.stringify(data)});
  const r=await cloudQuiz(req,config,{uid:'synthetic'},async path=>Response.json(path==='/review-context'?{csrf:'test'}:{teacherId:'T',scopeId:'A'}),(url,init)=>relay.fetch(new Request(url,init),env));
  assert.equal(r.status,200);return r.json();
 };
 assert.equal((await post({op:'ready'})).setup,true);
 assert.ok((await post({op:'connect'})).loginUrl);
 const actor={teacherId:'T',scopeId:'A',sourceId};
 assert.equal((await post({...actor,op:'submit',reviewed:true,draft:d})).status,'queued');
 for(let i=0;i<15;i++)await trial.alarm();
 assert.ok((await post({...actor,op:'status'})).editUrl);
 console.log('PASS actual Wisaa gateway -> private relay -> isolated simulated provider -> owner edit receipt');
 const gateway=new URL(process.argv[3],import.meta.url);
 const {cloud23,prepareMs25}=await import(new URL('../cloudflare/published81/wisaa/google-draft.mjs',gateway));
 const recovery=fixture();
 let writes=0;
 const api=async(path,input)=>{
  assert.equal(path,'/api/wisaa/teacher/cloud-quiz');
  const req=new Request('https://wisaa.invalid'+path,{method:'POST',headers:{Origin:'https://wisaa.invalid','X-CSRF-Token':'test','Content-Type':'application/json'},body:JSON.stringify(input)});
  const r=await cloudQuiz(req,config,{uid:'synthetic'},async path=>Response.json(path==='/review-context'?{csrf:'test'}:{teacherId:'T',scopeId:'A'}),(url,init)=>relay.fetch(new Request(url,init),recovery.env));
  assert.equal(r.status,200);
  if(input.op==='submit'){writes++;return {ok:false,status:0}} // lost HTTP response, after acceptance
  return {ok:true,status:r.status,data:await r.json()};
 };
 const teacher=cloud23(api,'T','A');
 assert.equal((await teacher.probe()).setup,true);
 await teacher.connect();assert.equal((await teacher.probe()).ready,true);
 const prepared=await prepareMs25({title:d.title,teacherTools35:true,includeKey:true,reviewed:true,
  questions:d.questions.map(({title,points,options,image})=>({stem:title,type:'mcq',points,options,answerKey:'opt_1',...(image?{media:{type:'image',src:image,alt:'PRIVATE_EXCLUDED'}}:{})}))});
 prepared.createTemplate=false;
 const noop=()=>{},current=()=>true;
 let source;
 await assert.rejects(teacher.remote(prepared,current,noop),err=>{
  source=err.sourceId;return err.uncertainSubmit===true;
 });
 assert.equal((await teacher.reconcile(source,current,noop)).status,'queued');
 for(let i=0;i<15;i++)await recovery.trial.alarm();
 await assert.rejects(teacher.reconcile(source,()=>false,noop));
 const receipt=await teacher.reconcile(source,current,noop);
 assert.equal(receipt.status,'ready');assert.ok(receipt.editUrl);
 assert.equal(writes,1);assert.equal(recovery.calls.filter(x=>x==='create').length,1);
 assert.deepEqual(recovery.calls.slice(2,4),['student','group']);
 console.log('PASS prepareMs25 + cloud23 + real gateway + isolated pilot, lost submit response, status-only recovery, 10 scored, 2 unscored identity fields, 5 PNG, single simulated creation');
}
