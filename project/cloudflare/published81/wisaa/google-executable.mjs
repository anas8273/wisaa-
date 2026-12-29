// Optional, first-party adapter. No provider calls without an explicit grant,
// a verified matching teacher, fresh session, active scope and reviewed payload.
import {WisaaError,sha256Hex,jsonRes,readJson,newTraceId,createFaultAlert} from './wisaa-http.mjs';
import {parseLogoDataUrl} from './docx-export.mjs';
const root='/api/wisaa/forms/google/';
const cookie='__Host-wisaa_forms_v1';
const enc=new TextEncoder();
const formsScope='https://www.googleapis.com/auth/forms';
const driveFileScope='https://www.googleapis.com/auth/drive.file';
const restBodyScope='https://www.googleapis.com/auth/forms.body';
const revokedGrants=new Set();
const ensuredFormDbs=new WeakSet();
const FORM_ID_RE=/^[-_a-zA-Z0-9]{16,180}$/;
const EMAIL_RE=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function ensureFormsTables(db){
 if(!db||ensuredFormDbs.has(db))return;
 await db.batch([
  db.prepare(`CREATE TABLE IF NOT EXISTS wisaa_forms_jobs (scope_id TEXT NOT NULL,teacher_id TEXT NOT NULL,exam_id TEXT NOT NULL,revision_hash TEXT NOT NULL,channel TEXT NOT NULL,intent TEXT NOT NULL,status TEXT NOT NULL,provider_form_id TEXT,edit_url TEXT,duplicate_url TEXT,respondent_url TEXT,progress_json TEXT,receipt_json TEXT,last_error TEXT,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,PRIMARY KEY(scope_id,teacher_id,exam_id,revision_hash,channel,intent))`),
  db.prepare(`CREATE TABLE IF NOT EXISTS wisaa_forms_revoked_grants (token_hash TEXT PRIMARY KEY,revoked_at INTEGER NOT NULL)`),
 ]);
 ensuredFormDbs.add(db);
}
async function markRevoked(db,h,now=Date.now()){
 if(!h)return;
 if(revokedGrants.size>=512)revokedGrants.clear();
 revokedGrants.add(h);
 if(!db)return;
 try{
  await ensureFormsTables(db);
  await db.prepare('INSERT OR IGNORE INTO wisaa_forms_revoked_grants (token_hash,revoked_at) VALUES (?,?)').bind(h,now).run();
 }catch{}
}
async function isRevoked(db,h){
 if(!h)return false;
 if(revokedGrants.has(h))return true;
 if(!db)return false;
 try{
  await ensureFormsTables(db);
  const row=await db.prepare('SELECT 1 AS ok FROM wisaa_forms_revoked_grants WHERE token_hash=?').bind(h).first();
  if(row){revokedGrants.add(h);return true;}
 }catch{}
 return false;
}
function deny(code='provider_unconfirmed',status=409,msg='لم يتأكد إنشاء المسودة. راجع نماذجك الخاصة قبل إعادة المحاولة.',headers=null){
 const traceId=newTraceId('trc');
 const err=new WisaaError(status,code,msg,{stage:'forms_provider',traceId});
 err.headers={'X-Wisaa-Trace-Id':traceId,...(headers||{})};
 throw err;
}
const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const decode=str=>Uint8Array.from(atob(str.replaceAll('-','+').replaceAll('_','/')),x=>x.charCodeAt(0));
const random=n=>crypto.getRandomValues(new Uint8Array(n));
async function seal(key,data,plain){
 const iv=plain?random(12):decode(data.split('.')[0]);
 const algo={name:'AES-GCM',iv,additionalData:enc.encode(cookie)};
 const k=await crypto.subtle.importKey('raw',decode(key),'AES-GCM',false,['encrypt','decrypt']);
 if(plain)return b64(iv)+'.'+b64(await crypto.subtle.encrypt(algo,k,enc.encode(JSON.stringify(data))));
 return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt(algo,k,decode(data.split('.')[1]))));
}
const clean=(x,n)=>typeof x==='string'&&[...x].length<=n&&x.trim()===x&&/[^\s\p{M}ـ]/u.test(x)&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(x);
const signatureOf=x=>x.normalize('NFKC').replace(/\s+/gu,' ').toLowerCase();
const only=(o,k)=>o&&Object.keys(o).every(v=>k.includes(v));

function sanitizePngBase64(raw,state,limitBytes){
 if(typeof raw!=='string'||!raw||!/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(raw))return null;
 const img=parseLogoDataUrl('data:image/png;base64,'+raw);
 if(!img)return null;
 const b=img.bytes,view=new DataView(b.buffer,b.byteOffset,b.byteLength);
 if(view.getUint32(16)>2048||view.getUint32(20)>2048)return null;
 let binary=atob(raw),out=binary.slice(0,8);
 for(let at=8;at<b.length;){
  const end=at+12+view.getUint32(at),type=binary.slice(at+4,at+8);
  if(['IHDR','PLTE','tRNS','IDAT','IEND'].includes(type))out+=binary.slice(at,end);
  else if(!/^[a-z]/.test(type)||type==='acTL')return null;
  at=end;
 }
 const cleanB64=btoa(out);
 if(!state.unique.has(cleanB64)){
  if((state.bytes+=out.length)>limitBytes)return null;
  state.unique.add(cleanB64);
 }
 return cleanB64;
}

export async function googlePayload(input,actor){
 const bad=()=>deny('invalid_form',422,'راجع صلاحية الأسئلة والصور والدرجات وموافقتك على إرسالها إلى Google.');
 const rootKeys=['title','description','points','questions','approved','reconcilePending','existingFormId','examId','intent','includeIdentityFields'];
 if(!only(input,rootKeys)||input.approved!==true||
    (input.reconcilePending!==undefined&&input.reconcilePending!==true)||
    (input.existingFormId!==undefined&&!FORM_ID_RE.test(String(input.existingFormId||'')))||
    (input.examId!==undefined&&!clean(String(input.examId),120))||
    (input.intent!==undefined&&!['create_draft','template','retry'].includes(String(input.intent)))||
    (input.includeIdentityFields!==undefined&&typeof input.includeIdentityFields!=='boolean')||
    !clean(input.title,120)||!input.title||(input.description!==''&&!clean(input.description,2000))||
    !Array.isArray(input.questions)||!input.questions.length||input.questions.length>98)bad();
 let sum=0;const imgState={bytes:0,unique:new Set()},seen=new Set();
 const maxImgBytes=input.questions.length>15?16*1024*1024:4*1024*1024;
 const questions=input.questions.map(q=>{
  const qKeys=['title','options','points','key','keys','png','optionImages','type','acceptedAnswers'];
  if(!only(q,qKeys)||!clean(q.title,1000)||!q.title||!Number.isInteger(q.points)||q.points<1||q.points>100)bad();
  const qType=q.type||'mcq';
  if(!['mcq','true_false','multi','short'].includes(qType))bad();
  let options,key,keys,acceptedAnswers,optionImages;
  if(qType==='short'){
   if(!Array.isArray(q.acceptedAnswers)||!q.acceptedAnswers.length||q.acceptedAnswers.length>20||!q.acceptedAnswers.every(a=>clean(a,300)))bad();
   acceptedAnswers=q.acceptedAnswers;
  }else{
   if(!Array.isArray(q.options)||q.options.length<2||q.options.length>10||!q.options.every(x=>clean(x,300)&&x)||
      new Set(q.options.map(signatureOf)).size!==q.options.length)bad();
   options=q.options;
   if(qType==='multi'){
    if(!Array.isArray(q.keys)||!q.keys.length||new Set(q.keys).size!==q.keys.length||!q.keys.every(k=>Number.isInteger(k)&&!!options[k]))bad();
    keys=q.keys;
   }else{
    if(!Number.isInteger(q.key)||!options[q.key])bad();
    key=q.key;
   }
   if('optionImages' in q&&q.optionImages!==undefined){
    if(!Array.isArray(q.optionImages)||q.optionImages.length!==options.length)bad();
    optionImages=q.optionImages.map(raw=>{
     if(raw===null||raw==='')return null;
     const cleaned=sanitizePngBase64(raw,imgState,maxImgBytes);
     if(!cleaned)bad();
     return cleaned;
    });
    if(!optionImages.some(Boolean))optionImages=undefined;
   }
  }
  let png;
  if('png' in q&&q.png!==undefined){
   png=sanitizePngBase64(q.png,imgState,maxImgBytes);
   if(!png)bad();
  }
  const signature=JSON.stringify([signatureOf(q.title),png,optionImages]);
  if(seen.has(signature))bad();
  seen.add(signature);sum+=q.points;
  const out={title:q.title,...(options?{options}:{}),...(key!==undefined?{key}:{}),...(keys?{keys}:{}),...(acceptedAnswers?{acceptedAnswers}:{}),points:q.points,...(png?{png}:{}),...(optionImages?{optionImages}:{})};
  if(q.type&&q.type!=='mcq')out.type=q.type;
  return out;
 });
 if(sum!==input.points)bad();
 const data={title:input.title,description:input.description,questions,points:sum};
 data.slot='wisaa.v1.'+await sha256Hex(JSON.stringify([actor.scopeId,actor.teacherId,data]));
 if(input.examId)data.examId=String(input.examId);
 if(input.intent)data.intent=String(input.intent);
 if(input.includeIdentityFields===false)data.includeIdentityFields=false;
 if(input.reconcilePending===true)data.reconcilePending=true;
 if(input.existingFormId)data.existingFormId=String(input.existingFormId);
 return data;
}

async function uploadImageToDrive(call,token,pngB64,name,meta){
 const boundary='wisaa_img_'+b64(random(9));
 const raw=decode(pngB64);
 const head=enc.encode('--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify({name,mimeType:'image/png',appProperties:meta})+'\r\n--'+boundary+'\r\nContent-Type: image/png\r\n\r\n');
 const tail=enc.encode('\r\n--'+boundary+'--');
 const body=new Uint8Array(head.length+raw.length+tail.length);
 body.set(head,0);body.set(raw,head.length);body.set(tail,head.length+raw.length);
 const uploaded=await call('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webContentLink,thumbnailLink',{
  method:'POST',
  headers:{Authorization:'Bearer '+token,'Content-Type':'multipart/related; boundary='+boundary},
  body,
 });
 const fileId=uploaded?.id;
 if(!FORM_ID_RE.test(fileId||''))deny('image_upload_failed',409,'تعذّر رفع إحدى الصور الخاصة إلى Drive.');
 const sourceUri=typeof uploaded.webContentLink==='string'&&uploaded.webContentLink.startsWith('https://')
  ? uploaded.webContentLink
  : 'https://drive.google.com/uc?id='+encodeURIComponent(fileId)+'&export=download';
 return {fileId,sourceUri};
}

function verifyRestReadback(saved,data,identity){
 const ps=saved?.publishSettings?.publishState,items=saved?.items;
 if(ps?.isPublished!==false||ps?.isAcceptingResponses!==false||saved?.settings?.quizSettings?.isQuiz!==true||
    saved?.info?.title!==data.title||(saved?.info?.description||'')!==data.description||
    !Array.isArray(items)||items.length!==data.questions.length+identity.length)return null;
 for(let i=0;i<identity.length;i++){
  const q=items[i]?.questionItem?.question;
  if(items[i]?.title!==identity[i]||q?.required!==true||Number(q?.grading?.pointValue||0)!==0)return null;
 }
 let sum=0,qImages=0,cImages=0;
 const checks=[];
 for(let i=0;i<data.questions.length;i++){
  const exp=data.questions[i],it=items[identity.length+i],qi=it?.questionItem,q=qi?.question;
  if(it?.title!==exp.title||q?.required!==true||q?.grading?.pointValue!==exp.points)return null;
  if(exp.png){
   const u=qi?.image?.contentUri||qi?.image?.sourceUri;
   if(typeof u!=='string'||!u.startsWith('https://'))return null;
   qImages++;
  }
  const ans=(q?.grading?.correctAnswers?.answers||[]).map(a=>a?.value);
  if(exp.type==='short'){
   if(!q?.textQuestion||ans.length!==exp.acceptedAnswers.length||exp.acceptedAnswers.some(v=>!ans.includes(v)))return null;
  }else{
   const rawOpts=q?.choiceQuestion?.options||[];
   const opts=rawOpts.map(o=>o?.value);
   if(opts.length!==exp.options.length||opts.some((v,j)=>v!==exp.options[j]))return null;
   const expectedAns=exp.type==='multi'?exp.keys.map(k=>exp.options[k]):[exp.options[exp.key]];
   if(ans.length!==expectedAns.length||expectedAns.some(v=>!ans.includes(v)))return null;
   if(Array.isArray(exp.optionImages)){
    for(let j=0;j<exp.optionImages.length;j++){
     if(!exp.optionImages[j])continue;
     const ou=rawOpts[j]?.image?.contentUri||rawOpts[j]?.image?.sourceUri;
     if(typeof ou!=='string'||!ou.startsWith('https://'))return null;
     cImages++;
    }
   }
  }
  sum+=q.grading.pointValue;
  checks.push({order:i+1,points:q.grading.pointValue,keyVerified:true,imageVerified:!!exp.png,choiceImages:Array.isArray(exp.optionImages)?exp.optionImages.filter(Boolean).length:0});
 }
 if(sum!==data.points)return null;
 return {sum,qImages,cImages,checks};
}

async function createViaFormsRest(call,token,data,db,actor){
 const now=Date.now();
 const examId=data.examId||data.slot;
 const intent=data.intent||'create_draft';
 const jobKey=[actor.scopeId,actor.teacherId,examId,data.slot,'google_forms',intent];
 const identity=data.includeIdentityFields===false?[]:['اسم الطالب الكامل','الصف والشعبة'];
 let existing=null;
 if(db){
  await ensureFormsTables(db);
  existing=await db.prepare('SELECT * FROM wisaa_forms_jobs WHERE scope_id=? AND teacher_id=? AND exam_id=? AND revision_hash=? AND channel=? AND intent=?').bind(...jobKey).first();
  if(existing?.status==='verified'&&existing.receipt_json){
   try{return {...JSON.parse(existing.receipt_json),reused:true};}catch{}
  }
  if(existing?.status==='pending_create'&&!existing.provider_form_id){
   if(data.reconcilePending===true&&data.existingFormId){
    await db.prepare('UPDATE wisaa_forms_jobs SET provider_form_id=?,status=?,updated_at=? WHERE scope_id=? AND teacher_id=? AND exam_id=? AND revision_hash=? AND channel=? AND intent=?')
     .bind(data.existingFormId,'creating',now,...jobKey).run();
    existing={...existing,provider_form_id:data.existingFormId,status:'creating'};
   }else{
    deny('provider_unconfirmed',409,'انقطع إنشاء سابق قبل تأكيد المعرّف. راجع Google Drive أو أعد المطابقة بالمعرّف لتجنّب تكرار المسودة.');
   }
  }
 }
 const auth={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 let formId=existing?.provider_form_id||'';
 let progress=existing?.progress_json?(()=>{try{return JSON.parse(existing.progress_json);}catch{return {};}})():{};
 if(!formId){
  if(db){
   await db.prepare('INSERT INTO wisaa_forms_jobs (scope_id,teacher_id,exam_id,revision_hash,channel,intent,status,progress_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(scope_id,teacher_id,exam_id,revision_hash,channel,intent) DO UPDATE SET status=excluded.status,updated_at=excluded.updated_at')
    .bind(...jobKey,'pending_create',JSON.stringify({step:'creating_form'}),now,now).run();
  }
  const created=await call('https://forms.googleapis.com/v1/forms?unpublished=true',{method:'POST',headers:auth,body:JSON.stringify({info:{title:data.title,documentTitle:data.title}})});
  formId=created?.formId;
  if(!FORM_ID_RE.test(formId||''))deny();
  if(db){
   await db.prepare('UPDATE wisaa_forms_jobs SET provider_form_id=?,status=?,edit_url=?,progress_json=?,updated_at=? WHERE scope_id=? AND teacher_id=? AND exam_id=? AND revision_hash=? AND channel=? AND intent=?')
    .bind(formId,'creating','https://docs.google.com/forms/d/'+formId+'/edit',JSON.stringify({step:'form_created',formId,imagesUploaded:{}}),Date.now(),...jobKey).run();
  }
 }else{
  // Reconcile existing provider form before deciding whether batchUpdate is still needed.
  const current=await call('https://forms.googleapis.com/v1/forms/'+formId,{method:'GET',headers:{Authorization:'Bearer '+token}});
  const verifiedExisting=verifyRestReadback(current,data,identity);
  if(verifiedExisting){
   const editUrl='https://docs.google.com/forms/d/'+formId+'/edit';
   const respondentUrl=typeof current?.responderUri==='string'?current.responderUri:null;
   const receipt={unpublished:true,acceptingResponses:false,formId,images:verifiedExisting.qImages,choiceImages:verifiedExisting.cImages,uniqueImagesUploaded:Object.keys(progress.imagesUploaded||{}).length,count:data.questions.length,identityFields:identity.length,points:verifiedExisting.sum,transport:'forms_rest_v1',editUrl,respondentUrl,respondentClosed:true,reused:true,checks:verifiedExisting.checks,links:{ownerEditUrl:editUrl,teacherDuplicateUrl:existing?.duplicate_url||null,studentResponseUrl:respondentUrl}};
   if(db){
    await db.prepare('UPDATE wisaa_forms_jobs SET status=?,edit_url=?,respondent_url=?,receipt_json=?,updated_at=? WHERE scope_id=? AND teacher_id=? AND exam_id=? AND revision_hash=? AND channel=? AND intent=?')
     .bind('verified',editUrl,respondentUrl,JSON.stringify(receipt),Date.now(),...jobKey).run();
   }
   return receipt;
  }
 }
 // Deduplicate all distinct question + choice PNGs and upload each once via drive.file.
 const uploadedMap=new Map(Object.entries(progress.imagesUploaded||{}));
 const ensureImg=async(pngB64,label)=>{
  const h=await sha256Hex(pngB64);
  if(uploadedMap.has(h))return uploadedMap.get(h);
  const up=await uploadImageToDrive(call,token,pngB64,label+'.png',{wisaaSlot:data.slot,wisaaSha:h.slice(0,32)});
  uploadedMap.set(h,up);
  if(db){
   await db.prepare('UPDATE wisaa_forms_jobs SET progress_json=?,updated_at=? WHERE scope_id=? AND teacher_id=? AND exam_id=? AND revision_hash=? AND channel=? AND intent=?')
    .bind(JSON.stringify({step:'uploading_images',formId,imagesUploaded:Object.fromEntries(uploadedMap)}),Date.now(),...jobKey).run();
  }
  return up;
 };
 const resolvedImgs=[];
 for(let i=0;i<data.questions.length;i++){
  const q=data.questions[i];
  const qUp=q.png?await ensureImg(q.png,'wisaa-q-'+(i+1)):null;
  const optUps=Array.isArray(q.optionImages)?await Promise.all(q.optionImages.map((raw,j)=>raw?ensureImg(raw,'wisaa-q-'+(i+1)+'-opt-'+(j+1)):null)):null;
  resolvedImgs.push({qUp,optUps});
 }
 const reqs=[
  {updateSettings:{settings:{quizSettings:{isQuiz:true}},updateMask:'quizSettings.isQuiz'}},
  ...(data.description?[{updateFormInfo:{info:{description:data.description},updateMask:'description'}}]:[]),
  ...identity.map((title,index)=>({createItem:{item:{title,questionItem:{question:{required:true,textQuestion:{paragraph:false}}}},location:{index}}})),
  ...data.questions.map((q,i)=>{
   const media=resolvedImgs[i];
   let questionBody;
   if(q.type==='short'){
    questionBody={required:true,grading:{pointValue:q.points,correctAnswers:{answers:q.acceptedAnswers.map(value=>({value}))}},textQuestion:{paragraph:false}};
   }else{
    const correctList=q.type==='multi'?q.keys.map(k=>({value:q.options[k]})):[{value:q.options[q.key]}];
    const options=q.options.map((value,j)=>({value,...(media.optUps?.[j]?{image:{sourceUri:media.optUps[j].sourceUri,altText:'خيار '+(j+1)}}:{})}));
    questionBody={required:true,grading:{pointValue:q.points,correctAnswers:{answers:correctList}},choiceQuestion:{type:q.type==='multi'?'CHECKBOX':'RADIO',options,shuffle:false}};
   }
   const item={title:q.title,questionItem:{question:questionBody,...(media.qUp?{image:{sourceUri:media.qUp.sourceUri,altText:'صورة السؤال '+(i+1)}}:{})}};
   return {createItem:{item,location:{index:identity.length+i}}};
  }),
 ];
 await call('https://forms.googleapis.com/v1/forms/'+formId+':batchUpdate',{method:'POST',headers:auth,body:JSON.stringify({requests:reqs})});
 await call('https://forms.googleapis.com/v1/forms/'+formId+':setPublishSettings',{method:'POST',headers:auth,body:JSON.stringify({publishSettings:{publishState:{isPublished:false,isAcceptingResponses:false}},updateMask:'publishState'})});
 const saved=await call('https://forms.googleapis.com/v1/forms/'+formId,{method:'GET',headers:{Authorization:'Bearer '+token}});
 const verified=verifyRestReadback(saved,data,identity);
 if(!verified)deny();
 const editUrl='https://docs.google.com/forms/d/'+formId+'/edit';
 const respondentUrl=typeof saved?.responderUri==='string'?saved.responderUri:null;
 const receipt={unpublished:true,acceptingResponses:false,formId,images:verified.qImages,choiceImages:verified.cImages,uniqueImagesUploaded:uploadedMap.size,count:data.questions.length,identityFields:identity.length,points:verified.sum,transport:'forms_rest_v1',editUrl,respondentUrl,respondentClosed:true,reused:false,checks:verified.checks,links:{ownerEditUrl:editUrl,teacherDuplicateUrl:null,studentResponseUrl:respondentUrl}};
 if(db){
  await db.prepare('UPDATE wisaa_forms_jobs SET status=?,edit_url=?,respondent_url=?,progress_json=?,receipt_json=?,updated_at=? WHERE scope_id=? AND teacher_id=? AND exam_id=? AND revision_hash=? AND channel=? AND intent=?')
   .bind('verified',editUrl,respondentUrl,JSON.stringify({step:'verified',formId,imagesUploaded:Object.fromEntries(uploadedMap)}),JSON.stringify(receipt),Date.now(),...jobKey).run();
 }
 return receipt;
}

export function formsCapabilityReport(env,actor){
 const isTeacher=Boolean(actor?.teacherId&&['owner','teacher','director'].includes(actor?.role));
 const hasExec=/^[\w-]{20,200}$/.test(env?.WISAA_GOOGLE_EXECUTABLE||'');
 const gBase=Boolean(env?.WISAA_GOOGLE_ORIGIN&&/^[\w.-]+\.apps\.googleusercontent\.com$/.test(env?.WISAA_GOOGLE_CLIENT||'')&&env?.WISAA_GOOGLE_SECRET&&/^[\w-]{43}$/.test(env?.WISAA_GOOGLE_COOKIE_KEY||''));
 const googleConfigured=gBase&&(hasExec||env?.WISAA_GOOGLE_REST_API==='1');
 const msConfigured=Boolean(env?.WISAA_RUNNER_ORIGIN&&env?.WISAA_RUNNER_SECRET);
 const msMultiTeacher=env?.WISAA_RUNNER_MULTI_TEACHER==='1';
 const msAllowed=msConfigured&&(msMultiTeacher||!env?.WISAA_RUNNER_OWNER_ID||(isTeacher&&actor.teacherId===env.WISAA_RUNNER_OWNER_ID));
 return {
  actorRole:isTeacher?actor.role:'guest',
  signedIn:isTeacher,
  channels:{
   microsoftForms:{configured:msConfigured,available:isTeacher&&msAllowed,multiTeacher:msMultiTeacher,requiresLink:true,supportsChoiceImages:msMultiTeacher,labelAr:isTeacher?(msAllowed?'إنشاء اختبار في Microsoft Forms':'خدمة إنشاء Microsoft Forms غير مفعّلة في هذه البيئة'):'سجّل دخولك كمعلم لربط Microsoft Forms'},
   googleForms:{configured:googleConfigured,available:isTeacher&&googleConfigured,mode:hasExec?'apps_script_executable':'forms_rest_v1',supportsImages:true,supportsChoiceImages:!hasExec,zeroCodePaste:true,scope:hasExec?formsScope:(env?.WISAA_GOOGLE_FORMS_SCOPE||driveFileScope)},
   wisaaExam:{configured:true,available:true,offlineResumable:true},
   wordPdf:{configured:true,available:true},
  },
 };
}

export async function googleRoute(req,env,actor){
 try{
  return await googleRouteInner(req,env,actor);
 }catch(err){
  if(err instanceof WisaaError){
   const traceId=err.extra?.traceId||newTraceId('trc');
   err.extra={...(err.extra||{}),stage:'forms_provider',traceId};
   err.headers={'X-Wisaa-Trace-Id':traceId,...(err.headers||{})};
  }
  throw err;
 }
}
async function googleRouteInner(req,env,actor){
 const url=new URL(req.url),op=url.pathname.slice(root.length);
 if(op==='capability')return jsonRes(formsCapabilityReport(env,actor));
 const {WISAA_GOOGLE_CLIENT:id,WISAA_GOOGLE_SECRET:secret,WISAA_GOOGLE_EXECUTABLE:deployment,WISAA_GOOGLE_COOKIE_KEY:key}=env;
 const db=env?.DB||null;
 const hasExec=/^[\w-]{20,200}$/.test(deployment||'');
 const baseInstalled=Boolean(url.protocol==='https:'&&env.WISAA_GOOGLE_ORIGIN===url.origin&&/^[\w.-]+\.apps\.googleusercontent\.com$/.test(id||'')&&secret&&/^[\w-]{43}$/.test(key||''));
 const installed=baseInstalled&&(hasExec||env.WISAA_GOOGLE_REST_API==='1');
 const mode=hasExec?'apps_script_executable':'forms_rest_v1';
 const requiredScope=hasExec?formsScope:(env.WISAA_GOOGLE_FORMS_SCOPE||driveFileScope);
 const acceptedScopes=hasExec?[formsScope]:[driveFileScope,restBodyScope];
 const set=(value,sec)=>({'Set-Cookie':cookie+'='+value+'; HttpOnly; Path=/; Secure; SameSite=Lax; Max-Age='+sec,'Referrer-Policy':'no-referrer'});
 if(!installed){
  const msg='لم يفعّل المشغّل ربط Google المباشر. لم تُرسل أي أسئلة.';
  const traceId=newTraceId('trc');
  const status=op==='status'?200:503;
  if(status>=500){
   createFaultAlert({stage:'forms_provider',code:'channel_not_configured',status,traceId,messageAr:msg,retryable:false,detail:{op:/^[a-z-]{1,24}$/.test(op)?op:'unknown',httpStatus:status}});
  }
  return jsonRes({available:false,error:'channel_not_configured',stage:'forms_provider',traceId,messageAr:msg},status,{'X-Wisaa-Trace-Id':traceId});
 }
 if(!actor?.teacherId||!actor.account?.sessionHash||!actor.email||!['owner','teacher','director'].includes(actor.role))deny('teacher_required',403,'يلزم حساب معلّم مؤهل.');
 const binding=await sha256Hex(JSON.stringify([url.origin,id,deployment||mode,actor.teacherId,actor.account.sessionHash,actor.email]));
 const redirect=url.origin+root+'callback';
 const cookies=String(req.headers.get('cookie')||'').split(';').filter(x=>x.trim().startsWith(cookie+'='));
 let grant;
 try{if(cookies.length===1)grant=await seal(key,cookies[0].trim().slice(cookie.length+1),false)}catch{}
 const tokenHash=grant?.token?await sha256Hex(grant.token):'';
 if(!grant||grant.binding!==binding||!(grant.until>Date.now())||(tokenHash&&await isRevoked(db,tokenHash)))grant=null;
 const connected=!!grant?.token&&grant.scope===actor.scopeId;
 if(op==='status')return jsonRes({available:true,connected,mode,supportsImages:true,supportsChoiceImages:!hasExec});
 if(op==='jobs'||op==='receipt'){
  if(!db)return jsonRes({jobs:[]});
  await ensureFormsTables(db);
  const examId=url.searchParams.get('examId')||'';
  const rows=examId
   ? (await db.prepare('SELECT exam_id,revision_hash,channel,intent,status,provider_form_id,edit_url,duplicate_url,respondent_url,receipt_json,updated_at FROM wisaa_forms_jobs WHERE scope_id=? AND teacher_id=? AND exam_id=? ORDER BY updated_at DESC LIMIT 20').bind(actor.scopeId,actor.teacherId,examId).all()).results||[]
   : (await db.prepare('SELECT exam_id,revision_hash,channel,intent,status,provider_form_id,edit_url,duplicate_url,respondent_url,receipt_json,updated_at FROM wisaa_forms_jobs WHERE scope_id=? AND teacher_id=? ORDER BY updated_at DESC LIMIT 30').bind(actor.scopeId,actor.teacherId).all()).results||[];
  return jsonRes({jobs:rows.map(r=>({examId:r.exam_id,revisionHash:r.revision_hash,channel:r.channel,intent:r.intent,status:r.status,formId:r.provider_form_id,editUrl:r.edit_url,duplicateUrl:r.duplicate_url,respondentUrl:r.respondent_url,updatedAt:r.updated_at,receipt:r.receipt_json?JSON.parse(r.receipt_json):null}))});
 }
 if(op==='disconnect'){
  if(grant?.token){
   await markRevoked(db,tokenHash,Date.now());
   try{await fetch('https://oauth2.googleapis.com/revoke',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token:grant.token}),signal:AbortSignal.timeout(5000),redirect:'error'});}catch{}
  }
  return jsonRes({connected:false,revokedPersisted:!!db},200,set('',0));
 }
 if(op==='connect'){
  const proof=b64(random(48)),state=b64(random(32));
  const challenge=b64(await crypto.subtle.digest('SHA-256',enc.encode(proof)));
  const args=new URLSearchParams({response_type:'code',client_id:id,redirect_uri:redirect,state,code_challenge:challenge,code_challenge_method:'S256',access_type:'online',scope:'openid email '+requiredScope,prompt:'select_account'});
  return jsonRes({url:'https://accounts.google.com/o/oauth2/v2/auth?'+args},200,set(await seal(key,{binding,scope:actor.scopeId,until:Date.now()+300000,proof,state},true),300));
 }
 const call=async(href,init)=>{
  try{
   const res=await fetch(href,{...init,signal:AbortSignal.timeout(60000),redirect:'error'});
   if(res.ok)return res.status===204?{}:await res.json();
   if(res.status===401||res.status===403){
    if(tokenHash)await markRevoked(db,tokenHash,Date.now());
    deny('provider_revoked',403,'تعذّر إثبات تفويض Google. أعد الربط ثم تحقّق من المسودات.',set('',0));
   }
  }catch(e){if(e instanceof WisaaError)throw e}
  deny();
 };
 if(op==='callback'){
  if(!grant?.proof||!grant.state||url.searchParams.get('state')!==grant.state||!url.searchParams.get('code'))deny('consent_declined',403,'لم يكتمل ربط Google. عد إلى المحرر.',set('',0));
  const reply=await call('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({code:url.searchParams.get('code'),code_verifier:grant.proof,client_id:id,client_secret:secret,redirect_uri:redirect,grant_type:'authorization_code'})});
  const granted=String(reply?.scope||'').split(/\s+/).filter(Boolean);
  if(!acceptedScopes.some(s=>granted.includes(s))||!reply.access_token||reply.access_token.length>2100||!(reply.expires_in>60))deny('scope',403,'صلاحية Google غير مكتملة.',set('',0));
  const profile=await call('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+reply.access_token}});
  if(profile?.email_verified!==true||String(profile.email).toLowerCase()!==actor.email.toLowerCase())deny('google_owner_mismatch',403,'اختر حساب Google المطابق لحساب المعلّم في وِساع.',set('',0));
  const ttl=Math.min(1200,reply.expires_in-30);
  const html='<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>اكتمل ربط Google — وِساع</title><style>body{font-family:system-ui,sans-serif;max-width:30rem;margin:3rem auto;padding:1.25rem;line-height:1.7;color:#111827}a{display:inline-block;margin-top:1rem;padding:.65rem 1.1rem;border-radius:.5rem;background:#1d4ed8;color:#fff;text-decoration:none}</style></head><body><h1>تم ربط حسابك في Google مؤقتًا</h1><p>عد إلى تبويب المحرّر في وِساع واختر «إنشاء مسودة Google». لم يُنشر أي اختبار.</p><a href="/wisaa/create">العودة إلى المحرّر</a></body></html>';
  return new Response(html,{headers:{...set(await seal(key,{binding,scope:grant.scope,until:Date.now()+ttl*1000,token:reply.access_token},true),ttl),'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"}});
 }
 if(!connected)deny('google_connect',403,'اربط حسابك أولًا. لم تُرسل أي أسئلة.');
 if(op==='share-copy'){
  const body=await readJson(req,16384);
  const formId=String(body?.formId||''),targetEmail=String(body?.targetEmail||'').trim(),restricted=body?.restrictedTenant!==false;
  if(!FORM_ID_RE.test(formId))deny('invalid_form_id',422,'معرّف نموذج Google غير صالح.');
  if(body?.anyone===true&&restricted)deny('unrestricted_link_forbidden',403,'سياسة الجهة تمنع روابط النسخ المفتوحة للجميع؛ حدّد بريد المعلم المستلم صراحةً.');
  if(!EMAIL_RE.test(targetEmail)||targetEmail.toLowerCase()===actor.email.toLowerCase())deny('invalid_recipient',422,'أدخل بريدًا إلكترونيًا صالحًا لمعلم آخر لمنح صلاحية النسخ المستقل.');
  const perm=await call('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(formId)+'/permissions?sendNotificationEmail=false&fields=id,role,type',{
   method:'POST',headers:{Authorization:'Bearer '+grant.token,'Content-Type':'application/json'},
   body:JSON.stringify({type:'user',role:'reader',emailAddress:targetEmail}),
  });
  if(!perm?.id)deny('share_copy_failed',409,'تعذّر إنشاء صلاحية النسخ للمعلم الآخر.');
  const duplicateUrl='https://docs.google.com/forms/d/'+formId+'/copy';
  if(db){
   await ensureFormsTables(db);
   await db.prepare('UPDATE wisaa_forms_jobs SET duplicate_url=?,updated_at=? WHERE scope_id=? AND teacher_id=? AND provider_form_id=?').bind(duplicateUrl,Date.now(),actor.scopeId,actor.teacherId,formId).run();
  }
  return jsonRes({formId,permissionId:perm.id,targetEmail,duplicateUrl,editAccessGranted:false,independentCopyRequired:true,revoked:false});
 }
 if(op==='revoke-copy'){
  const body=await readJson(req,8192);
  const formId=String(body?.formId||''),permissionId=String(body?.permissionId||'').trim();
  if(!FORM_ID_RE.test(formId)||!/^[-_a-zA-Z0-9]{4,120}$/.test(permissionId))deny('invalid_revoke',422,'معرّف النموذج أو الصلاحية غير صالح.');
  await call('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(formId)+'/permissions/'+encodeURIComponent(permissionId),{
   method:'DELETE',headers:{Authorization:'Bearer '+grant.token},
  });
  if(db){
   await ensureFormsTables(db);
   await db.prepare('UPDATE wisaa_forms_jobs SET duplicate_url=NULL,updated_at=? WHERE scope_id=? AND teacher_id=? AND provider_form_id=?').bind(Date.now(),actor.scopeId,actor.teacherId,formId).run();
  }
  return jsonRes({formId,permissionId,revoked:true,existingCopiesPreserved:true});
 }
 const data=await googlePayload(await readJson(req,22000000),actor);
 if(!hasExec)return jsonRes(await createViaFormsRest(call,grant.token,data,db,actor));
 const r=await call('https://script.googleapis.com/v1/scripts/'+deployment+':run',{method:'POST',headers:{Authorization:'Bearer '+grant.token,'Content-Type':'application/json'},body:JSON.stringify({function:'createWisaaExam',parameters:[data],devMode:false})});
 const out=r?.response?.result;
 if(r?.done!==true||r.error||!out||out.slot!==data.slot||!FORM_ID_RE.test(out.id||'')||
    out.unpublished!==true||out.acceptingResponses!==false||out.count!==data.questions.length||
    out.images!==data.questions.filter(q=>q.png).length||out.points!==data.points||out.identityFields!==2||
    !Array.isArray(out.checks)||out.checks.length!==out.count||out.checks.some((c,i)=>c?.order!==i+1||c.points!==data.questions[i].points||
    c.choices!==data.questions[i].options.length||c.keyVerified!==true||c.orderVerified!==true||c.imageVerified!==!!data.questions[i].png))deny();
 return jsonRes({unpublished:true,images:out.images,count:out.count,points:out.points,editUrl:'https://docs.google.com/forms/d/'+out.id+'/edit'});
}
