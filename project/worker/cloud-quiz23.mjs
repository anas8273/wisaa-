const max=16*1024*1024;
async function read(req){
 if(Number(req.headers.get('content-length'))>max)throw Error();
 const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
 let size=0,text='';
 for(;;){
   const {done,value}=await reader.read();
   if(done)return JSON.parse(text+decoder.decode());
   if((size+=value.length)>max){await reader.cancel();throw Error();}
   text+=decoder.decode(value,{stream:true});
 }
}
function newTraceId(){
 const b=new Uint8Array(6);crypto.getRandomValues(b);
 return 'cq-'+Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
}
// Only the reviewed teacher projection crosses the gateway. Source documents,
// names, OCR traces, links and arbitrary metadata never belong in this request.
const only=(v,fields)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>fields.includes(k));
const printable=(v,n)=>typeof v==='string'&&v.length<=2*n&&[...v].length<=n&&v.trim()===v&&
 /[^\s\p{M}ـ]/u.test(v)&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(v)&&!/(?:https?|ftp|javascript|blob|(?<![a-z0-9])file):|file:[/\\]|\/\/[a-z0-9.-]+\./i.test(v);
const texts=(list,min)=>Array.isArray(list)&&list.length>=min&&list.length<=10&&list.every(s=>printable(s,300))&&
 new Set(list.map(s=>s.normalize('NFC').replace(/\s+/gu,' '))).size===list.length;
const pts=(v,cap=100)=>Number.isInteger(v)&&v>=1&&v<=cap;
function imageOK(s){
 if(typeof s!=='string'||s.length>5592440||!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(s))return false;
 try{
   const b=s.slice(s.indexOf(',')+1),raw=atob(b);
   return raw.length<=4194304&&btoa(raw)===b&&(s.startsWith('data:image/png;')?raw.startsWith('\x89PNG\r\n\x1a\n'):raw.startsWith('\xff\xd8\xff'));
 }catch{return false}
}
function reviewedDraft(d){
 if(!only(d,['schema','createTemplate','teacherReviewRequired','liveVerified','title','description','formCode','totalPoints','questions'])||
    d.schema!=='wisaa.ms.teacher.v25'||d.createTemplate!==false||d.teacherReviewRequired!==true||d.liveVerified!==false||
    !printable(d.title,90)||!['','أ','ب','ج','د',undefined].includes(d.formCode)||
    (d.title+(d.formCode?' • نموذج '+d.formCode:'')).length>90||
    (d.description!==undefined&&d.description!==''&&(!printable(d.description,1700)||d.description.length>1700))||
    !Array.isArray(d.questions)||!d.questions.length||d.questions.length>98)return false;
 let count=0,total=0,imageSize=0;
 function row(q){
   if(!printable(q.title,1000)||!pts(q.points)||++count>98)return false;
   total+=q.points;
   if('image' in q&&(!imageOK(q.image)||(imageSize+=q.image.length)>12582912))return false;
   return true;
 }
 for(const q of d.questions){
   if(!only(q,['type','title','points','options','key',q?.type==='matching'?'items':'image']))return false;
   const {type,options,key}=q;
   if(type!=='matching'&&!row(q))return false;
   if(type==='essay'||type==='short'){
     if(!Array.isArray(options)||options.length||(type==='essay'?key!==null:!texts(key,1)))return false;
     continue;
   }
   if(!texts(options,2))return false;
   const index=k=>Number.isInteger(k)&&k>=0&&k<options.length;
   if(type==='choice'){
     if(!index(key))return false;
   }else{
     if(!['multi','matching'].includes(type)||!Array.isArray(key)||key.length<2||key.length>options.length||
        !key.every(index)||new Set(key).size!==key.length)return false;
     if(type==='matching'){
       if(!printable(q.title,1000)||!Array.isArray(q.items)||q.items.length!==key.length)return false;
       const before=total;
       for(const item of q.items){
         if(!only(item,['title','points','image'])||!row(item)||!printable(q.title+' — '+item.title,1000))return false;
       }
       if(q.points!==total-before)return false;
     }
   }
 }
 return total===d.totalPoints;
}
function httpsURL(value){
 if(typeof value!=='string'||!/^https:\/\//i.test(value)||/[\s\\\p{Cc}]/u.test(value))return null;
 try{
   const u=new URL(value);
   return u.protocol==='https:'&&!u.username&&!u.password?u:null;
 }catch{return null}
}
export async function cloudQuiz(req,env,identity,internal,upstream=fetch){
 const traceId=newTraceId();
 let stage='request_guard';
 const logFault=(status,code)=>{
  if(status>=500)console.error(JSON.stringify({event:'wisaa_cloud_quiz_fault',traceId,stage,status,code}));
 };
 const reply=(status,data={},code='')=>{
  const body=status>=400?{...data,error:code||'cloud_quiz_error',stage,traceId}:data;
  logFault(status,body.error||'');
  return Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Wisaa-Trace-Id':traceId,'Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, noarchive'}});
 };
 const token=req.headers.get('X-CSRF-Token');
 if(req.method!=='POST'||req.headers.get('Origin')!==new URL(req.url).origin||!token||!/^application\/json(?:;|$)/i.test(req.headers.get('Content-Type')))return reply(403,{},'origin_or_csrf_rejected');
 let input;
 try{input=await read(req)}catch{return reply(400,{},'invalid_json')}
 if(!['ready','submit','status','connect'].includes(input?.op))return reply(400,{},'invalid_op');
 try{
   stage='auth_context';
   async function sessionCurrent(){
     const account=await internal('/review-context');
     return account.ok&&token===(await account.json()).csrf;
   }
   if(!await sessionCurrent())return reply(403,{},'csrf_mismatch');
   const origin=env.WISAA_RUNNER_ORIGIN,key=env.WISAA_RUNNER_TOKEN;
   const probe=input.op==='ready';
   if(env.WISAA_TRIAL==='science26'&&env.WISAA_TRIAL_BOUND_KEY){
     if(!identity?.uid)return reply(403,{},'identity_missing');
     const uid=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('native-sites-review81|'+identity.uid))),b=>b.toString(16).padStart(2,'0')).join('');
     if(uid!==env.WISAA_TRIAL_BOUND_KEY)return reply(403,{},'trial_owner_mismatch');
     identity={uid:env.WISAA_RUNNER_OWNER_ID};
   }
   if(typeof identity?.uid!=='string'||!identity.uid.trim()||typeof origin!=='string'||!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}$/.test(origin)||typeof key!=='string'||!/^[\w-]{32,256}$/.test(key)||env.WISAA_RUNNER_OWNER_ID!==identity.uid)return reply(probe?200:503,{ready:false},'runner_unconfigured_or_owner_mismatch');
   const owner=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity.uid))),b=>b.toString(16).padStart(2,'0')).join('');
   const call=async(path,body)=>upstream(origin+path,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(path==='/connect'?30000:14000),headers:{'Authorization':'Bearer '+key,'X-Wisaa-Owner':owner,'Content-Type':'application/json'},body});
   async function probeState(){
     stage='runner_ready';
     const res=await call('/ready');
     if(!res.ok)return {ready:false,bound:false};
     return await res.json();
   }
   const canConnect=env.WISAA_RUNNER_CONNECT==='1'||env.WISAA_TRIAL==='science26';
   const canWrite=s=>s?.ready===true&&s.bound===true&&(s.locked===undefined||s.locked===false);
   const canSetup=s=>canConnect&&s?.setup===true&&s.ready===false&&(s.locked===undefined||s.locked===false);
   if(probe){
     const state=await probeState();
     const out={ready:canWrite(state)};
     if(canSetup(state))out.setup=true;
     if(state?.locked===true)out.locked=true;
     return reply(200,out);
   }
   async function currentActor(){
     const me=await internal('/api/wisaa/me');
     if(!me.ok)return null;
     const a=await me.json();
     return a?.teacherId&&a.scopeId?a:null;
   }
   async function stillCurrent(expected){
     if(!await sessionCurrent())return false;
     const a=await currentActor();
     return a?.teacherId===expected.teacherId&&a?.scopeId===expected.scopeId;
   }
   if(input.op==='connect'){
     stage='runner_connect';
     if(!canConnect)return reply(403,{},'connect_disabled');
     const actor=await currentActor();
     if(!actor)return reply(403,{},'actor_auth_failed');
     const state=await probeState();
     stage='runner_connect';
     if(!canSetup(state))return reply(state?.locked||canWrite(state)?409:503,{ready:false},'connect_unavailable');
     const res=await call('/connect','{}');
     if(!res.ok)return reply([409,429].includes(res.status)?res.status:503,{ready:false},'connect_upstream_failed');
     const {loginUrl}=await res.json();
     const u=httpsURL(loginUrl);
     if(u?.origin!=='https://live.browser.run')return reply(502,{},'invalid_connect_origin');
     if(!await stillCurrent(actor))return reply(403,{},'actor_scope_changed');
     return reply(200,{loginUrl:u.href});
   }
   stage='actor_validation';
   const {sourceId,teacherId,scopeId,draft}=input;
   if(typeof sourceId!=='string'||!/^[-_a-zA-Z0-9]{32}$/.test(sourceId))return reply(422,{},'invalid_source_id');
   const actor=await currentActor();
   if(!actor)return reply(403,{},'actor_auth_failed');
   if(!teacherId||!scopeId||actor.teacherId!==teacherId||actor.scopeId!==scopeId)return reply(403,{},'actor_scope_mismatch');
   const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([identity.uid,teacherId,scopeId,sourceId])))),b=>b.toString(16).padStart(2,'0')).join('');
   let result;
   if(input.op==='submit'){
     stage='runner_submit';
     if(input.reviewed!==true||!reviewedDraft(draft))return reply(422,{},'invalid_draft_payload');
     if(!canWrite(await probeState()))return reply(503,{ready:false},'runner_offline');
     if(!await stillCurrent(actor))return reply(403,{},'actor_scope_changed');
     stage='runner_submit';
     // The owner, scope and source identify one durable runner ledger entry.
     // A timeout here must never trigger a second write.
     result=await call('/jobs',JSON.stringify({id,sourceId,draft}));
   }else{
     stage='runner_status';
     // A failed or uncertain job can lock writes. Keep its receipt readable
     // only while the authenticated owner binding is still valid.
     const state=await probeState();
     if(state?.bound!==true||state.ready!==true)return reply(503,{ready:false},'runner_offline');
     stage='runner_status';
     result=await call('/jobs/'+id);
   }
   if(!result.ok)return reply([409,422,429,503].includes(result.status)?result.status:502,{},'runner_http_'+result.status);
   const data=await result.json();
   if(data?.id!==id||!['ready','queued','running','failed'].includes(data.status))return reply(502,{},'runner_invalid_receipt');
   const out={status:data.status};
   if(data.status==='ready'){
     const u=httpsURL(data.editUrl);
     if((data.verified!==undefined&&data.verified!==true)||!u||!['https://forms.office.com','https://forms.cloud.microsoft'].includes(u.origin)||u.hash||u.pathname.toLowerCase()!=='/pages/designpagev2.aspx'||u.searchParams.getAll('id').length!==1||!/^[-a-zA-Z0-9_.~]{1,512}={0,2}$/.test(u.searchParams.get('id'))||u.searchParams.getAll('subpage').length>1||(u.searchParams.has('subpage')&&u.searchParams.get('subpage')!=='design')||[...u.searchParams.keys()].some(k=>!['id','origin','subpage'].includes(k)))return reply(502,{},'invalid_edit_url');
     if(!await stillCurrent(actor))return reply(403,{},'actor_scope_changed');
     out.editUrl=u.origin+'/Pages/DesignPageV2.aspx?id='+encodeURIComponent(u.searchParams.get('id'))+'&subpage=design';
   }
   return reply(200,out);
 }catch{return reply(503,{ready:false},'runner_transport_error')}
}
