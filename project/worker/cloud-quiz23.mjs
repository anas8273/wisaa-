const max=16*1024*1024;
const ensuredCloudDbs=new WeakSet();
async function ensureCloudFormsTable(db){
 if(!db||ensuredCloudDbs.has(db))return;
 await db.prepare(`CREATE TABLE IF NOT EXISTS wisaa_forms_jobs (scope_id TEXT NOT NULL,teacher_id TEXT NOT NULL,exam_id TEXT NOT NULL,revision_hash TEXT NOT NULL,channel TEXT NOT NULL,intent TEXT NOT NULL,status TEXT NOT NULL,provider_form_id TEXT,edit_url TEXT,duplicate_url TEXT,respondent_url TEXT,progress_json TEXT,receipt_json TEXT,last_error TEXT,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,PRIMARY KEY(scope_id,teacher_id,exam_id,revision_hash,channel,intent))`).run();
 ensuredCloudDbs.add(db);
}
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
function reviewedDraft(d,multiTeacher=false){
 const rootKeys=['schema','createTemplate','teacherReviewRequired','liveVerified','title','description','formCode','totalPoints','questions',...(multiTeacher?['language','examId']:[])];
 const validSchema=d?.schema==='wisaa.ms.teacher.v25'||(multiTeacher&&d?.schema==='wisaa.ms.teacher.v29');
 const titleCap=multiTeacher?120:90;
 if(!only(d,rootKeys)||!validSchema||d.createTemplate!==false||d.teacherReviewRequired!==true||d.liveVerified!==false||
    !printable(d.title,titleCap)||!['','أ','ب','ج','د','A','B','C','D',undefined].includes(d.formCode)||
    (d.title+(d.formCode?' • نموذج '+d.formCode:'')).length>titleCap||
    (d.description!==undefined&&d.description!==''&&(!printable(d.description,1700)||d.description.length>1700))||
    !Array.isArray(d.questions)||!d.questions.length||d.questions.length>98)return false;
 let count=0,total=0,imageSize=0;
 const maxImgTotal=multiTeacher?15*1024*1024:12582912;
 function row(q){
   if(!printable(q.title,1000)||!pts(q.points)||++count>98)return false;
   total+=q.points;
   if('image' in q&&(!imageOK(q.image)||(imageSize+=q.image.length)>maxImgTotal))return false;
   return true;
 }
 for(const q of d.questions){
   const qFields=['type','title','points','options','key',q?.type==='matching'?'items':'image',...(multiTeacher?['keys','acceptedAnswers','optionImages']:[])];
   if(!only(q,qFields))return false;
   const {type,options,key}=q;
   if(type!=='matching'&&!row(q))return false;
   if(type==='essay'||type==='short'){
     if(type==='short'&&multiTeacher&&Array.isArray(q.acceptedAnswers)){
       if(!texts(q.acceptedAnswers,1))return false;
       continue;
     }
     if(!Array.isArray(options)||options.length||(type==='essay'?key!==null:!texts(key,1)))return false;
     continue;
   }
   if(!texts(options,2))return false;
   if('optionImages' in q&&q.optionImages!==undefined){
     if(!multiTeacher||!Array.isArray(q.optionImages)||q.optionImages.length!==options.length)return false;
     for(const img of q.optionImages){
       if(img===null||img==='')continue;
       if(!imageOK(img)||(imageSize+=img.length)>maxImgTotal)return false;
     }
   }
   const index=k=>Number.isInteger(k)&&k>=0&&k<options.length;
   if(type==='choice'||(multiTeacher&&type==='true_false')){
     if(!index(key))return false;
   }else{
     const multiKey=multiTeacher&&type==='multi'&&Array.isArray(q.keys)?q.keys:key;
     if(!['multi','matching'].includes(type)||!Array.isArray(multiKey)||multiKey.length<(multiTeacher&&type==='multi'?1:2)||multiKey.length>options.length||
        !multiKey.every(index)||new Set(multiKey).size!==multiKey.length)return false;
     if(type==='matching'){
       if(!printable(q.title,1000)||!Array.isArray(q.items)||q.items.length!==multiKey.length)return false;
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
function canonicalEditUrl(raw){
 const u=httpsURL(raw);
 if(!u||!['https://forms.office.com','https://forms.cloud.microsoft'].includes(u.origin)||u.hash||u.pathname.toLowerCase()!=='/pages/designpagev2.aspx'||u.searchParams.getAll('id').length!==1||!/^[-a-zA-Z0-9_.~]{1,512}={0,2}$/.test(u.searchParams.get('id'))||u.searchParams.getAll('subpage').length>1||(u.searchParams.has('subpage')&&u.searchParams.get('subpage')!=='design')||[...u.searchParams.keys()].some(k=>!['id','origin','subpage'].includes(k)))return null;
 return u.origin+'/Pages/DesignPageV2.aspx?id='+encodeURIComponent(u.searchParams.get('id'))+'&subpage=design';
}
function canonicalTemplateUrl(raw,editUrl){
 const u=httpsURL(raw);
 if(!u||!['https://forms.office.com','https://forms.cloud.microsoft'].includes(u.origin)||u.hash||u.href===editUrl)return null;
 if(/designpage/i.test(u.pathname))return null;
 return u.href;
}

export function cloudCapability(env,identity){
 const origin=env?.WISAA_RUNNER_ORIGIN,key=env?.WISAA_RUNNER_TOKEN;
 const multi=env?.WISAA_RUNNER_MULTI_TEACHER==='1';
 const configured=typeof origin==='string'&&/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}$/.test(origin)&&typeof key==='string'&&/^[\w-]{32,256}$/.test(key);
 const signedIn=typeof identity?.uid==='string'&&Boolean(identity.uid.trim());
 const allowed=configured&&signedIn&&(multi||env?.WISAA_RUNNER_OWNER_ID===identity.uid);
 return {
  signedIn,
  microsoftForms:{configured,available:allowed,multiTeacher:multi,supportsChoiceImages:multi,canConnect:allowed&&(multi||env?.WISAA_RUNNER_CONNECT==='1'||env?.WISAA_TRIAL==='science26')},
  googleForms:{configured:Boolean(env?.WISAA_GOOGLE_ORIGIN&&env?.WISAA_GOOGLE_CLIENT&&env?.WISAA_GOOGLE_SECRET&&env?.WISAA_GOOGLE_COOKIE_KEY&&(env?.WISAA_GOOGLE_REST_API==='1'||/^[\w-]{20,200}$/.test(env?.WISAA_GOOGLE_EXECUTABLE||''))),supportsImages:true,zeroCodePaste:true},
  wisaaExam:{configured:true,available:true,offlineResumable:true},
  wordPdf:{configured:true,available:true},
 };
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
 const multiTeacher=env.WISAA_RUNNER_MULTI_TEACHER==='1';
 const allowedOps=multiTeacher?['ready','submit','status','connect','receipt','reconcile','create_template','revoke_template']:['ready','submit','status','connect'];
 if(!allowedOps.includes(input?.op))return reply(400,{},'invalid_op');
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
   const ownerOk=multiTeacher?Boolean(typeof identity?.uid==='string'&&identity.uid.trim()):env.WISAA_RUNNER_OWNER_ID===identity?.uid;
   if(typeof identity?.uid!=='string'||!identity.uid.trim()||typeof origin!=='string'||!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}$/.test(origin)||typeof key!=='string'||!/^[\w-]{32,256}$/.test(key)||!ownerOk)return reply(probe?200:503,{ready:false},'runner_unconfigured_or_owner_mismatch');
   const owner=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity.uid))),b=>b.toString(16).padStart(2,'0')).join('');
   const call=async(path,body)=>upstream(origin+path,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(path==='/connect'?30000:20000),headers:{'Authorization':'Bearer '+key,'X-Wisaa-Owner':owner,'Content-Type':'application/json'},body});
   async function probeState(){
     stage='runner_ready';
     const res=await call('/ready');
     if(!res.ok)return null;
     return await res.json();
   }
   const canConnect=multiTeacher||env.WISAA_RUNNER_CONNECT==='1'||env.WISAA_TRIAL==='science26';
   const canWrite=s=>s?.ready===true&&s.bound===true&&(s.locked===undefined||s.locked===false);
   const canSetup=s=>canConnect&&s?.setup===true&&s.ready===false&&(s.locked===undefined||s.locked===false);
   if(probe){
     const state=await probeState();
     if(typeof state?.ready!=='boolean')return reply(503,{ready:false},'runner_ready_unavailable');
     const out={ready:canWrite(state)};
     if(out.ready&&['synthetic-choice-png-v1','forms-multi-v2'].includes(state.runnerProfile))out.runnerProfile=state.runnerProfile;
     if(multiTeacher&&state.multiTeacher===true){out.multiTeacher=true;out.supportsChoiceImages=Boolean(state.supportsChoiceImages);}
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
   const db=env.DB||null;
   const persistJob=async(status,data)=>{
    if(!db||!multiTeacher)return;
    try{
     await ensureCloudFormsTable(db);
     const now=Date.now();
     await db.prepare(`INSERT INTO wisaa_forms_jobs (scope_id,teacher_id,exam_id,revision_hash,channel,intent,status,provider_form_id,edit_url,duplicate_url,respondent_url,progress_json,receipt_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(scope_id,teacher_id,exam_id,revision_hash,channel,intent) DO UPDATE SET status=excluded.status,provider_form_id=COALESCE(excluded.provider_form_id,provider_form_id),edit_url=COALESCE(excluded.edit_url,edit_url),duplicate_url=excluded.duplicate_url,respondent_url=COALESCE(excluded.respondent_url,respondent_url),progress_json=excluded.progress_json,receipt_json=excluded.receipt_json,updated_at=excluded.updated_at`)
      .bind(scopeId,teacherId,sourceId,id,'microsoft_forms','create_draft',status,data.providerFormId||null,data.editUrl||null,data.teacherDuplicateUrl||null,data.studentResponseUrl||null,JSON.stringify(data.progress||{}),JSON.stringify(data),now,now).run();
    }catch{}
   };
   if(input.op==='receipt'){
    stage='runner_receipt';
    if(db){
     try{
      await ensureCloudFormsTable(db);
      const row=await db.prepare('SELECT status,provider_form_id,edit_url,duplicate_url,respondent_url,progress_json,receipt_json FROM wisaa_forms_jobs WHERE scope_id=? AND teacher_id=? AND exam_id=? AND channel=?').bind(scopeId,teacherId,sourceId,'microsoft_forms').first();
      if(row&&row.status==='ready'&&row.edit_url){
       const edit=canonicalEditUrl(row.edit_url);
       if(edit)return reply(200,{found:true,status:'ready',editUrl:edit,ownerEditUrl:edit,teacherDuplicateUrl:row.duplicate_url||null,studentResponseUrl:row.respondent_url||null,providerFormId:row.provider_form_id||null,fromServerReceipt:true});
      }
     }catch{}
    }
    const res=await call('/receipts/'+sourceId);
    if(res.status===404)return reply(200,{found:false});
    if(!res.ok)return reply(503,{found:false},'receipt_unavailable');
    const data=await res.json();
    const edit=data.status==='ready'?canonicalEditUrl(data.editUrl):null;
    const out={found:true,status:data.status,providerFormId:data.providerFormId||null,progress:data.progress||null,...(edit?{editUrl:edit,ownerEditUrl:edit,teacherDuplicateUrl:data.teacherDuplicateUrl||null,studentResponseUrl:data.studentResponseUrl||null,templateRevoked:Boolean(data.templateRevoked)}:{}),fromServerReceipt:true};
    if(edit)await persistJob('ready',out);
    return reply(200,out);
   }
   if(input.op==='create_template'){
    stage='runner_template';
    if(input.restrictedTenant===true&&input.allowTenantTemplate!==true)return reply(403,{},'unrestricted_link_forbidden');
    if(!canWrite(await probeState()))return reply(503,{ready:false},'runner_offline');
    const res=await call('/jobs/'+id+'/template','{}');
    if(!res.ok)return reply([409,403,503].includes(res.status)?res.status:502,{},'template_http_'+res.status);
    const data=await res.json();
    const edit=canonicalEditUrl(data.editUrl||data.ownerEditUrl);
    const dup=canonicalTemplateUrl(data.teacherDuplicateUrl,edit);
    if(!edit||!dup)return reply(502,{},'invalid_template_url');
    const out={status:'ready',ownerEditUrl:edit,teacherDuplicateUrl:dup,studentResponseUrl:data.studentResponseUrl||null,revoked:false};
    await persistJob('ready',{...out,editUrl:edit,providerFormId:data.providerFormId});
    return reply(200,out);
   }
   if(input.op==='revoke_template'){
    stage='runner_revoke_template';
    if(!canWrite(await probeState()))return reply(503,{ready:false},'runner_offline');
    const res=await call('/jobs/'+id+'/template/revoke','{}');
    if(!res.ok)return reply([409,403,503].includes(res.status)?res.status:502,{},'revoke_http_'+res.status);
    const data=await res.json();
    if(data?.revoked!==true)return reply(502,{},'revoke_unconfirmed');
    if(db){
     try{
      await ensureCloudFormsTable(db);
      await db.prepare('UPDATE wisaa_forms_jobs SET duplicate_url=NULL,updated_at=? WHERE scope_id=? AND teacher_id=? AND exam_id=? AND channel=?').bind(Date.now(),scopeId,teacherId,sourceId,'microsoft_forms').run();
     }catch{}
    }
    return reply(200,{revoked:true,existingCopiesPreserved:true});
   }
   let result;
   if(input.op==='submit'){
     stage='runner_submit';
     if(input.reviewed!==true||!reviewedDraft(draft,multiTeacher))return reply(422,{},'invalid_draft_payload');
     if(!canWrite(await probeState()))return reply(503,{ready:false},'runner_offline');
     if(!await stillCurrent(actor))return reply(403,{},'actor_scope_changed');
     stage='runner_submit';
     result=await call('/jobs',JSON.stringify({id,sourceId,draft}));
   }else if(input.op==='reconcile'){
     stage='runner_reconcile';
     if(!canWrite(await probeState()))return reply(503,{ready:false},'runner_offline');
     result=await call('/jobs/'+id+'/reconcile','{}');
   }else{
     stage='runner_status';
     const state=await probeState();
     if(state?.bound!==true||state.ready!==true)return reply(503,{ready:false},'runner_offline');
     stage='runner_status';
     result=await call('/jobs/'+id);
   }
   if(!result.ok)return reply([409,422,429,503].includes(result.status)?result.status:502,{},'runner_http_'+result.status);
   const data=await result.json();
   if(data?.id!==id||!['ready','queued','running','failed','interrupted'].includes(data.status))return reply(502,{},'runner_invalid_receipt');
   const out={status:data.status,...(data.progress?{progress:data.progress}:{}),...(data.providerFormId?{providerFormId:data.providerFormId}:{})};
   if(data.status==='ready'){
     const edit=canonicalEditUrl(data.editUrl);
     if((data.verified!==undefined&&data.verified!==true)||!edit)return reply(502,{},'invalid_edit_url');
     if(!await stillCurrent(actor))return reply(403,{},'actor_scope_changed');
     out.editUrl=edit;
     if(multiTeacher){
      out.ownerEditUrl=edit;
      out.teacherDuplicateUrl=data.teacherDuplicateUrl||null;
      out.studentResponseUrl=data.studentResponseUrl||null;
      out.respondentClosed=true;
     }
   }
   await persistJob(out.status,out);
   return reply(200,out);
 }catch{return reply(503,{ready:false},'runner_transport_error')}
}
