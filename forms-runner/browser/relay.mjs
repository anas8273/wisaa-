import {script,identityTitles} from './engine.mjs';
import {timingSafeEqual} from 'node:crypto';
import {validateSheet} from './sheet.mjs';
const reply=(o,s=200)=>Response.json(o,{status:s,headers:{'cache-control':'private, no-store','x-robots-tag':'noindex','x-content-type-options':'nosniff'}});
const deny=()=>new Response(null,{status:404,headers:{'cache-control':'no-store'}});
const sidOK=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{8,160}$/.test(s);
const ownerHex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
const isMultiMode=e=>e?.RUNNER_MODE==='multi-teacher'||e?.PILOT==='multi-teacher';
function authorized(r,e){
 const url=new URL(r.url),a=r.headers.get('authorization'),o=r.headers.get('X-Wisaa-Owner');
 const multi=isMultiMode(e),pilot=e?.PILOT==='synthetic-only';
 if((!pilot&&!multi)||url.protocol!=='https:'||url.search||url.hash||r.headers.has('Origin')||
    !ownerHex(o)||(pilot&&o!==e.OWNER)||typeof e.SECRET!=='string'||!/^[a-zA-Z0-9_-]{40,256}$/.test(e.SECRET))return false;
 const x=new TextEncoder().encode(a||''),y=new TextEncoder().encode('Bearer '+e.SECRET);
 return x.length===y.length&&timingSafeEqual(x,y);
}
export default {async fetch(r,e){
 if(!authorized(r,e))return deny();
 const u=new URL(r.url),o=isMultiMode(e)?r.headers.get('X-Wisaa-Owner'):e.OWNER;
 const getOk=/^\/(ready|jobs\/[0-9a-f]{64}|receipts\/[a-zA-Z0-9_-]{32})$/.test(u.pathname);
 const postOk=u.pathname==='/connect'||u.pathname==='/jobs'||
   (isMultiMode(e)&&/^\/jobs\/[0-9a-f]{64}\/(template|template\/revoke|reconcile)$/.test(u.pathname));
 if(!((r.method==='GET'&&getOk)||(r.method==='POST'&&postOk)))return deny();
 try{return await e.TRIAL.get(e.TRIAL.idFromName(o)).fetch(r)}catch{return reply({},503)}
}};
const login='async ({page})=>{await page.setViewportSize({width:1280,height:850});await page.goto("https://forms.cloud.microsoft/Pages/DesignPageV2.aspx?lang=ar-SA",{waitUntil:"domcontentloaded",timeout:18000});return {ok:true}}';

function verifyImageList(expectedImages,actualImages,allowCorsSafe){
 if(!Array.isArray(actualImages)||actualImages.length!==expectedImages.length)return false;
 return expectedImages.every((exp,i)=>{
  const a=actualImages[i];
  const expectedNum=exp.number+identityTitles.length;
  if(!a||a.number!==expectedNum)return false;
  if((exp.optionIndex??null)!==(a.optionIndex??null))return false;
  if(allowCorsSafe&&a.corsSafeVerified===true){
   return a.w>0&&a.h>0&&typeof a.renderHash==='string'&&a.renderHash.length===64;
  }
  return a.w===exp.w&&a.h===exp.h&&typeof exp.pixels==='string'&&exp.pixels.length===64&&a.pixels===exp.pixels;
 });
}

export class Trial{
 constructor(ctx,env){this.ctx=ctx;this.env=env;this.db=ctx.storage}
 ownerFor(r){return isMultiMode(this.env)?r.headers.get('X-Wisaa-Owner'):this.env.OWNER}
 async run(s,code,ownerExpected){
  const multi=isMultiMode(this.env);
  const targetOwner=multi?(ownerExpected||s?.owner):this.env.OWNER;
  if(!s||!ownerHex(s.owner)||s.owner!==targetOwner||(!multi&&this.env.PILOT!=='synthetic-only')||!sidOK(s.id)||Date.now()>=s.until)throw Error('expired');
  const timeout=multi?90000:50000;
  let res=await this.env.BROWSER.script(code,{sessionId:s.id,library:'playwright',timeout});
  if(!res.ok)throw Error('connection');
  let v=await res.json();return v.result??v
 }
 async fetch(r){
  if(!authorized(r,this.env))return deny();
  const multi=isMultiMode(this.env);
  if(multi)return this.fetchMulti(r);
  const path=new URL(r.url).pathname,db=this.db;
  if((['/connect','/jobs'].includes(path)?'POST':'GET')!==r.method)return deny();
  if(await db.get('sealed'))return path==='/ready'?reply({bound:false,ready:false,locked:true}):reply({},409);
  const now=Date.now(),s=await db.get('session'),job=await db.get('job');
  const active=s&&s.until>now&&s.owner===this.env.OWNER;
  if(job&&(!active||job.session!==s.id))return reply({},409);
  if(path==='/ready'){
   if(!active)return reply({bound:false,ready:false,setup:true});
   if(job)return reply({bound:true,ready:true,locked:true});
   let ok=false;try{ok=(await this.run(s,script('home'))).ready===true}catch{}
   return reply({bound:ok,ready:ok,setup:true,...(ok?{runnerProfile:'synthetic-choice-png-v1'}:{})});
  }
  if(path==='/connect'){
   if(job)return reply({},409);
   if(active)return this.url(s);
   const reserved=await db.transaction(async t=>{
    let n=await t.get('count')||0;
    if(n>=2||now<(await t.get('starting')||0)||(await t.get('session'))?.until>now)return false;
    await t.put('count',n+1);await t.put('starting',now+60000);return true
   });
   if(!reserved)return reply({},429);
   const res=await this.env.BROWSER.script(login,{library:'playwright',timeout:20000,keepAlive:480000,recording:false});
   let id=res.headers.get('cf-browser-session-id');
   if(!res.ok||!sidOK(id)){
    if(sidOK(id))try{await this.env.BROWSER.closeSession(id)}catch{}
    return reply({},503);
   }
   let session={id,owner:this.env.OWNER,until:now+460000};await db.put('session',session);await db.setAlarm(session.until);return this.url(session)
  }
  if(!active)return reply({},403);
  if(path==='/jobs'){
   if(!/^application\/json(?:;|$)/i.test(r.headers.get('content-type')||'')||r.headers.has('content-encoding')||+r.headers.get('content-length')>700000||!r.body)return reply({},422);
   let id,draft,sourceId,images;
   try{
    const reader=r.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
    let raw='',size=0;
    for(;;){
     const {value,done}=await reader.read();if(done)break;
     if((size+=value.length)>700000){await reader.cancel();return reply({},422)}
     raw+=decoder.decode(value,{stream:true});
    }
    const obj=JSON.parse(raw+decoder.decode());
    ({id,draft,sourceId}=obj);
    if(Object.keys(obj).length!==3||typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id)||typeof sourceId!=='string'||!/^[a-zA-Z0-9_-]{32}$/.test(sourceId))throw Error();
    script('create',draft);
    images=validateSheet(draft,true);
   }catch{return reply({},422)}
   const hash=await digest(JSON.stringify([sourceId,draft]));
   if(job)return job.id===id&&job.hash===hash?this.status(job):reply({},409);
   if(s.until-now<180000)return reply({},409);
   if((await this.run(s,script('home')))?.ready!==true)return reply({},403);
   const j={id,hash,status:'queued',step:'create',session:s.id,images};
   const ok=await db.transaction(async t=>{if(await t.get('job')||await t.get('sealed')||(await t.get('session'))?.id!==s.id||s.until-Date.now()<180000)return false;await t.put('job',j);await t.put('payload',draft);await t.setAlarm(Date.now()+100);return true});
   return ok?this.status(j):reply({},409)
  }
  if(!job||job.session!==s.id||path!=='/jobs/'+job.id)return deny();
  return this.status(job)
 }
 async fetchMulti(r){
  const path=new URL(r.url).pathname,db=this.db,owner=this.ownerFor(r),now=Date.now();
  const s=await db.get('session');
  const active=Boolean(s&&s.until>now&&s.owner===owner);
  const receiptMatch=path.match(/^\/receipts\/([a-zA-Z0-9_-]{32})$/);
  if(r.method==='GET'&&receiptMatch){
   const jid=await db.get('source:'+receiptMatch[1]);
   const j=jid?await db.get('job:'+jid):null;
   if(!j||j.owner!==owner)return reply({found:false},404);
   return this.statusMulti(j);
  }
  if(r.method==='GET'&&path==='/ready'){
   if(!active)return reply({bound:false,ready:false,setup:true,multiTeacher:true,runnerProfile:'forms-multi-v2',supportsChoiceImages:true});
   let ok=false;try{ok=(await this.run(s,script('home',null,null,{multiTeacher:true}),owner)).ready===true}catch{}
   return reply({bound:ok,ready:ok,setup:true,multiTeacher:true,runnerProfile:'forms-multi-v2',supportsChoiceImages:true});
  }
  if(r.method==='POST'&&path==='/connect'){
   if(active)return this.url(s);
   const reserved=await db.transaction(async t=>{
    if(now<(await t.get('starting')||0)||(await t.get('session'))?.until>now)return false;
    await t.put('starting',now+15000);return true;
   });
   if(!reserved)return reply({},429);
   const res=await this.env.BROWSER.script(login,{library:'playwright',timeout:30000,keepAlive:1200000,recording:false});
   const sid=res.headers.get('cf-browser-session-id');
   if(!res.ok||!sidOK(sid)){
    if(sidOK(sid))try{await this.env.BROWSER.closeSession(sid)}catch{}
    return reply({},503);
   }
   const session={id:sid,owner,until:now+1140000};
   await db.put('session',session);await db.setAlarm(session.until);
   return this.url(session);
  }
  const jobMatch=path.match(/^\/jobs\/([0-9a-f]{64})$/);
  if(r.method==='GET'&&jobMatch){
   const j=await db.get('job:'+jobMatch[1]);
   if(!j||j.owner!==owner)return deny();
   return this.statusMulti(j);
  }
  const actionMatch=path.match(/^\/jobs\/([0-9a-f]{64})\/(template|template\/revoke|reconcile)$/);
  if(r.method==='POST'&&actionMatch){
   const [,jid,act]=actionMatch;
   const j=await db.get('job:'+jid);
   if(!j||j.owner!==owner)return deny();
   if(!active)return reply({},403);
   if(act==='reconcile'){
    if(j.status==='ready')return this.statusMulti(j);
    if(!j.quiz)return reply({id:j.id,status:j.status,error:'no_provider_form_id'},409);
    const d=await db.get('payload:'+j.id);
    if(!d)return reply({id:j.id,status:j.status,providerFormId:j.quiz,error:'payload_expired'},409);
    j.status='queued';j.pending=false;j.session=s.id;
    await db.put('job:'+j.id,j);await db.put('activeJobId',j.id);await db.setAlarm(Date.now()+100);
    return this.statusMulti(j);
   }
   if(j.status!=='ready'||!j.quiz)return reply({error:'draft_not_ready'},409);
   if(act==='template'){
    if(j.duplicateUrl&&!j.templateRevoked)return this.statusMulti(j);
    const v=await this.run(s,script('template',null,j.quiz,{multiTeacher:true}),owner);
    if(v?.ok!==true||typeof v.duplicateUrl!=='string'||v.duplicateUrl===j.editUrl)return reply({error:'template_failed'},409);
    j.duplicateUrl=v.duplicateUrl;j.templateRevoked=false;j.updatedAt=Date.now();
    await db.put('job:'+j.id,j);
    return this.statusMulti(j);
   }
   const v=await this.run(s,script('revoke_template',null,j.quiz,{multiTeacher:true}),owner);
   if(v?.ok!==true||v.revoked!==true)return reply({error:'revoke_failed'},409);
   j.duplicateUrl=null;j.templateRevoked=true;j.updatedAt=Date.now();
   await db.put('job:'+j.id,j);
   return reply({id:j.id,revoked:true,existingCopiesPreserved:true,ownerEditUrl:j.editUrl});
  }
  if(r.method==='POST'&&path==='/jobs'){
   if(!active)return reply({},403);
   const MAX_BYTES=16*1024*1024;
   if(!/^application\/json(?:;|$)/i.test(r.headers.get('content-type')||'')||r.headers.has('content-encoding')||+r.headers.get('content-length')>MAX_BYTES||!r.body)return reply({},422);
   let id,draft,sourceId,images;
   try{
    const reader=r.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
    let raw='',size=0;
    for(;;){
     const {value,done}=await reader.read();if(done)break;
     if((size+=value.length)>MAX_BYTES){await reader.cancel();return reply({},422)}
     raw+=decoder.decode(value,{stream:true});
    }
    const obj=JSON.parse(raw+decoder.decode());
    ({id,draft,sourceId}=obj);
    if(Object.keys(obj).length!==3||typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id)||typeof sourceId!=='string'||!/^[a-zA-Z0-9_-]{32}$/.test(sourceId))throw Error();
    script('create',draft,null,{multiTeacher:true});
    images=validateSheet(draft,true,{extended:true});
   }catch{return reply({},422)}
   const hash=await digest(JSON.stringify([sourceId,draft]));
   const existingById=await db.get('job:'+id);
   if(existingById)return existingById.owner===owner&&existingById.hash===hash?this.statusMulti(existingById):reply({},409);
   const existingSrcJobId=await db.get('source:'+sourceId);
   if(existingSrcJobId){
    const prev=await db.get('job:'+existingSrcJobId);
    if(prev&&prev.owner===owner)return prev.id===id&&prev.hash===hash?this.statusMulti(prev):reply({},409);
   }
   const activeJobId=await db.get('activeJobId');
   if(activeJobId){
    const running=await db.get('job:'+activeJobId);
    if(running&&['queued','running'].includes(running.status))return reply({},429);
   }
   if(s.until-now<180000)return reply({},409);
   if((await this.run(s,script('home',null,null,{multiTeacher:true}),owner))?.ready!==true)return reply({},403);
   const j={id,owner,sourceId,hash,status:'queued',step:'create',session:s.id,images,totalQuestions:draft.questions.length,completedQuestions:0,completedImages:0,totalImages:images.length,createdAt:now,updatedAt:now};
   const ok=await db.transaction(async t=>{
    if(await t.get('job:'+id)||await t.get('source:'+sourceId)||(await t.get('session'))?.id!==s.id||s.until-Date.now()<180000)return false;
    await t.put('job:'+id,j);await t.put('source:'+sourceId,id);await t.put('payload:'+id,draft);await t.put('activeJobId',id);
    await t.setAlarm(Date.now()+100);return true;
   });
   return ok?this.statusMulti(j):reply({},409);
  }
  return deny();
 }
 async url(s){
  const res=await this.env.BROWSER.script('async ({send})=>{const v=await send("Cloudflare.getLiveView",{mode:"tab",expiresInMs:90000});return {link:v.devtoolsFrontendUrl}}',{sessionId:s.id,timeout:6000});
  if(!res.ok)return reply({},503);
  const v=await res.json(),u=new URL((v.result??v).link);
  if(u.origin!=='https://live.browser.run'||u.username||u.password)return reply({},503);
  return reply({loginUrl:u.href})
 }
 status(j){return reply({id:j.id,status:j.status,step:j.step,...(j.status==='ready'?{editUrl:'https://forms.cloud.microsoft/Pages/DesignPageV2.aspx?id='+encodeURIComponent(j.quiz)+'&subpage=design'}:{})})}
 statusMulti(j){
  const editUrl=j.quiz?'https://forms.cloud.microsoft/Pages/DesignPageV2.aspx?id='+encodeURIComponent(j.quiz)+'&subpage=design':null;
  const respondentUrl=j.quiz?'https://forms.cloud.microsoft/Pages/ResponsePage.aspx?id='+encodeURIComponent(j.quiz):null;
  return reply({
   id:j.id,sourceId:j.sourceId,status:j.status,step:j.step,
   ...(j.quiz?{providerFormId:j.quiz}:{}),
   progress:{completedQuestions:j.completedQuestions||0,totalQuestions:j.totalQuestions||0,completedImages:j.completedImages||0,totalImages:j.totalImages||0,phaseAr:j.status==='ready'?'اكتمل التحقق':'جارٍ نقل الأسئلة والصور'},
   ...(j.status==='ready'?{editUrl,ownerEditUrl:editUrl,teacherDuplicateUrl:j.duplicateUrl||null,studentResponseUrl:respondentUrl,respondentClosed:true,templateRevoked:Boolean(j.templateRevoked),links:{ownerEditUrl:editUrl,teacherDuplicateUrl:j.duplicateUrl||null,studentResponseUrl:respondentUrl}}:{}),
  });
 }
 async alarm(){
  if(isMultiMode(this.env))return this.alarmMulti();
  const db=this.db,s=await db.get('session'),j=await db.get('job');
  if(!s)return;
  if(s.until<=Date.now()||s.owner!==this.env.OWNER||this.env.PILOT!=='synthetic-only'){
   try{await this.env.BROWSER.closeSession(s.id)}catch{}
   if(j)await db.put('sealed',true);
   await db.delete(['payload','session','job']);return
  }
  await db.setAlarm(s.until);
  if(!j||j.session!==s.id||!['queued','running'].includes(j.status))return;
  if(j.pending){await db.put('job',{...j,status:'failed'});await db.delete('payload');return}
  const claimed=await db.transaction(async t=>{
   const a=await t.get('job');
   if(!a||a.pending||a.step!==j.step||a.status!==j.status||a.session!==s.id)return false;
   j.pending=true;j.status='running';await t.put('job',j);return true
  });
  if(!claimed)return;
  try{
   let d=await db.get('payload');
   const v=await this.run(s,script(j.step,d,j.quiz));
   if(v.ok!==true||s.until<=Date.now()||(await db.get('session'))?.id!==s.id)throw Error('verification');
   if(j.step==='create'){if(typeof v.id!=='string'||!/^[A-Za-z0-9_.~-]{1,512}={0,2}$/.test(v.id))throw Error('no-id');j.quiz=v.id;j.step='init'}
   else if(j.step==='init'){if(v.private!==true)throw Error('privacy');j.step='student'}
   else if(j.step==='student'||j.step==='group'){
    const field=j.step==='student'?0:1;
    if(v.index!==j.step||v.identity!==identityTitles[field]||v.points!==0||v.private!==true||v.attached!==false)throw Error('identity');
    j.step=field===0?'group':0;
   }
   else if(j.step==='verify'){
    if(v.private!==true||v.questions!==d.questions.length||v.points!==d.totalPoints||
       !Array.isArray(v.identityFields)||v.identityFields.length!==2||
       !identityTitles.every((title,i)=>v.identityFields[i]?.title===title&&v.identityFields[i].points===0)||
       !verifyImageList(j.images,v.images,false))throw Error('incomplete');
    j.status='ready';await db.delete('payload')
   }else {
    const q=d.questions[j.step];
    if(v.private!==true||v.index!==j.step||v.points!==q.points||v.attached!==Boolean(q.image))throw Error('row');
    j.step=j.step===d.questions.length-1?'verify':j.step+1;
   }
   j.pending=false;
   await db.transaction(async t=>{const a=await t.get('job');if(!a?.pending||a.status!=='running'||a.session!==s.id)return;await t.put('job',j);if(j.status==='running')await t.setAlarm(Date.now()+150)})
  }catch{await db.put('job',{...j,status:'failed'});await db.delete('payload')}
 }
 async alarmMulti(){
  const db=this.db,s=await db.get('session'),activeJobId=await db.get('activeJobId');
  const j=activeJobId?await db.get('job:'+activeJobId):null;
  if(!s)return;
  if(s.until<=Date.now()){
   try{await this.env.BROWSER.closeSession(s.id)}catch{}
   await db.delete('session');
   if(j&&['queued','running'].includes(j.status)){
    j.status='interrupted';j.pending=false;j.updatedAt=Date.now();
    await db.put('job:'+j.id,j);await db.delete('activeJobId');
   }
   return;
  }
  await db.setAlarm(s.until);
  if(!j||j.session!==s.id||!['queued','running'].includes(j.status))return;
  if(j.pending){j.status='failed';j.pending=false;j.updatedAt=Date.now();await db.put('job:'+j.id,j);await db.delete('activeJobId');return}
  const claimed=await db.transaction(async t=>{
   const a=await t.get('job:'+j.id);
   if(!a||a.pending||a.step!==j.step||a.status!==j.status||a.session!==s.id)return false;
   j.pending=true;j.status='running';j.updatedAt=Date.now();await t.put('job:'+j.id,j);return true;
  });
  if(!claimed)return;
  try{
   const d=await db.get('payload:'+j.id);
   if(!d)throw Error('no-payload');
   const v=await this.run(s,script(j.step,d,j.quiz,{multiTeacher:true,skipPerQuestionReload:true,allowCdnRescale:true}),j.owner);
   if(v.ok!==true||s.until<=Date.now()||(await db.get('session'))?.id!==s.id)throw Error('verification');
   if(j.step==='create'){
    if(typeof v.id!=='string'||!/^[A-Za-z0-9_.~-]{1,512}={0,2}$/.test(v.id))throw Error('no-id');
    j.quiz=v.id;j.editUrl='https://forms.cloud.microsoft/Pages/DesignPageV2.aspx?id='+encodeURIComponent(v.id)+'&subpage=design';j.step='init';
   }else if(j.step==='init'){if(v.private!==true)throw Error('privacy');j.step='student'}
   else if(j.step==='student'||j.step==='group'){
    const field=j.step==='student'?0:1;
    if(v.index!==j.step||v.identity!==identityTitles[field]||v.points!==0||v.private!==true||v.attached!==false)throw Error('identity');
    j.step=field===0?'group':0;
   }else if(j.step==='verify'){
    if(v.private!==true||v.questions!==d.questions.length||v.points!==d.totalPoints||
       !Array.isArray(v.identityFields)||v.identityFields.length!==2||
       !identityTitles.every((title,i)=>v.identityFields[i]?.title===title&&v.identityFields[i].points===0)||
       !verifyImageList(j.images,v.images,true))throw Error('incomplete');
    j.status='ready';await db.delete('payload:'+j.id);await db.delete('activeJobId');
   }else{
    const q=d.questions[j.step];
    const expOptImgs=Array.isArray(q.optionImages)?q.optionImages.filter(Boolean).length:0;
    if(v.private!==true||v.index!==j.step||v.points!==q.points||v.attached!==Boolean(q.image)||(expOptImgs>0&&Number(v.optionAttached||0)!==expOptImgs))throw Error('row');
    j.completedQuestions=(j.completedQuestions||0)+1;
    j.completedImages=(j.completedImages||0)+(q.image?1:0)+expOptImgs;
    j.step=j.step===d.questions.length-1?'verify':j.step+1;
   }
   j.pending=false;j.updatedAt=Date.now();
   await db.transaction(async t=>{
    const a=await t.get('job:'+j.id);
    if(!a?.pending||a.status!=='running'||a.session!==s.id)return;
    await t.put('job:'+j.id,j);
    if(j.status==='running')await t.setAlarm(Date.now()+120);
   });
  }catch{
   j.status='failed';j.pending=false;j.updatedAt=Date.now();
   await db.put('job:'+j.id,j);await db.delete('activeJobId');
   if(!j.quiz)await db.delete('payload:'+j.id);
  }
 }
}
