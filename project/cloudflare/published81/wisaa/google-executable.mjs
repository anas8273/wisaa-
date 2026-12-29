// Optional, first-party adapter. No provider calls without an explicit grant,
// a verified matching teacher, fresh session, active scope and reviewed payload.
import {WisaaError,sha256Hex,jsonRes,readJson} from './wisaa-http.mjs';
import {parseLogoDataUrl} from './docx-export.mjs';
const root='/api/wisaa/forms/google/';
const cookie='__Host-wisaa_forms_v1';
const enc=new TextEncoder(),formsScope='https://www.googleapis.com/auth/forms',restScope='https://www.googleapis.com/auth/forms.body';
const revokedGrants=new Set();
function markRevoked(h){if(!h)return;if(revokedGrants.size>=512)revokedGrants.clear();revokedGrants.add(h);}
function deny(code='provider_unconfirmed',status=409,msg='لم يتأكد إنشاء المسودة. راجع نماذجك الخاصة قبل إعادة المحاولة.',headers=null){
 const err=new WisaaError(status,code,msg);if(headers)err.headers=headers;throw err;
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
export async function googlePayload(input,actor){
 const bad=()=>deny('invalid_form',422,'راجع صلاحية الأسئلة والصور والدرجات وموافقتك على إرسالها إلى Google.');
 if(!only(input,['title','description','points','questions','approved','reconcilePending','existingFormId'])||input.approved!==true||
    (input.reconcilePending!==undefined&&input.reconcilePending!==true)||
    (input.existingFormId!==undefined&&!/^[-_a-zA-Z0-9]{16,180}$/.test(String(input.existingFormId||'')))||
    !clean(input.title,90)||!input.title||(input.description!==''&&!clean(input.description,2000))||!Array.isArray(input.questions)||!input.questions.length||input.questions.length>98)bad();
 let sum=0,bytes=0;const seen=new Set();
 const questions=input.questions.map(q=>{
   if(!only(q,['title','options','points','key','png'])||!clean(q.title,1000)||!q.title||
      !Number.isInteger(q.points)||q.points<1||q.points>100||!Array.isArray(q.options)||q.options.length<2||q.options.length>10||
      !Number.isInteger(q.key)||!q.options[q.key]||!q.options.every(x=>clean(x,300)&&x)||
      new Set(q.options.map(signatureOf)).size!==q.options.length)bad();
   let png;
   if('png' in q){
     if(typeof q.png!=='string'||!q.png||!/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(q.png))bad();
     const img=parseLogoDataUrl('data:image/png;base64,'+q.png);
     if(!img || (bytes+=img.bytes.length)>2*1024*1024)bad();
     // Only retain validated rendering chunks. Do not send ancillary comments,
     // EXIF, private app fields or embedded profiles to a third party.
     const b=img.bytes, view=new DataView(b.buffer,b.byteOffset,b.byteLength);
     if(view.getUint32(16)>2048||view.getUint32(20)>2048)bad();
     let binary=atob(q.png),out=binary.slice(0,8);
     for(let at=8;at<b.length;){
        const end=at+12+view.getUint32(at),type=binary.slice(at+4,at+8);
        if(['IHDR','PLTE','tRNS','IDAT','IEND'].includes(type))out+=binary.slice(at,end);
        else if(!/^[a-z]/.test(type)||type==='acTL')bad();
        at=end;
     }
     png=btoa(out);
   }
   const signature=JSON.stringify([signatureOf(q.title),png]);
   if(seen.has(signature))bad();
   seen.add(signature);sum+=q.points;
   return {title:q.title,options:q.options,key:q.key,points:q.points,...(png?{png}:{})};
 });
 if(sum!==input.points)bad();
 const data={title:input.title,description:input.description,questions,points:sum};
 data.slot='wisaa.v1.'+await sha256Hex(JSON.stringify([actor.scopeId,actor.teacherId,data]));
 if(input.reconcilePending===true)data.reconcilePending=true;
 if(input.existingFormId)data.existingFormId=String(input.existingFormId);
 return data;
}
async function createViaFormsRest(call,token,data){
 if(data.questions.some(q=>q.png))deny('images_require_executable',422,'الصور الخاصة تتطلب تفعيل مشغّل Google المباشر؛ لم تُرفع أي صورة عامة.');
 const auth={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 const created=await call('https://forms.googleapis.com/v1/forms?unpublished=true',{method:'POST',headers:auth,body:JSON.stringify({info:{title:data.title,documentTitle:data.title}})});
 const formId=created?.formId;
 if(!/^[-_a-zA-Z0-9]{16,180}$/.test(formId||''))deny();
 const identity=['اسم الطالب','الصف والشعبة'];
 const reqs=[
   {updateSettings:{settings:{quizSettings:{isQuiz:true}},updateMask:'quizSettings.isQuiz'}},
   ...(data.description?[{updateFormInfo:{info:{description:data.description},updateMask:'description'}}]:[]),
   ...identity.map((title,index)=>({createItem:{item:{title,questionItem:{question:{required:true,textQuestion:{paragraph:false}}}},location:{index}}})),
   ...data.questions.map((q,i)=>({createItem:{item:{title:q.title,questionItem:{question:{required:true,grading:{pointValue:q.points,correctAnswers:{answers:[{value:q.options[q.key]}]}},choiceQuestion:{type:'RADIO',options:q.options.map(value=>({value})),shuffle:false}}}},location:{index:identity.length+i}}})),
 ];
 await call('https://forms.googleapis.com/v1/forms/'+formId+':batchUpdate',{method:'POST',headers:auth,body:JSON.stringify({requests:reqs})});
 await call('https://forms.googleapis.com/v1/forms/'+formId+':setPublishSettings',{method:'POST',headers:auth,body:JSON.stringify({publishSettings:{publishState:{isPublished:false,isAcceptingResponses:false}}})});
 const saved=await call('https://forms.googleapis.com/v1/forms/'+formId,{method:'GET',headers:{Authorization:'Bearer '+token}});
 const ps=saved?.publishSettings?.publishState, items=saved?.items;
 if(ps?.isPublished!==false||ps?.isAcceptingResponses!==false||saved?.settings?.quizSettings?.isQuiz!==true||
    saved?.info?.title!==data.title||(saved?.info?.description||'')!==data.description||
    !Array.isArray(items)||items.length!==data.questions.length+identity.length)deny();
 for(let i=0;i<identity.length;i++){
   const q=items[i]?.questionItem?.question;
   if(items[i]?.title!==identity[i]||q?.required!==true||Number(q?.grading?.pointValue||0)!==0)deny();
 }
 let sum=0;
 for(let i=0;i<data.questions.length;i++){
   const exp=data.questions[i], it=items[identity.length+i], q=it?.questionItem?.question;
   const opts=(q?.choiceQuestion?.options||[]).map(o=>o?.value), ans=(q?.grading?.correctAnswers?.answers||[]).map(a=>a?.value);
   if(it?.title!==exp.title||q?.required!==true||q?.grading?.pointValue!==exp.points||
      opts.length!==exp.options.length||opts.some((v,j)=>v!==exp.options[j])||
      ans.length!==1||ans[0]!==exp.options[exp.key])deny();
   sum+=q.grading.pointValue;
 }
 if(sum!==data.points)deny();
 return {unpublished:true,images:0,count:data.questions.length,points:sum,transport:'forms_rest_v1',editUrl:'https://docs.google.com/forms/d/'+formId+'/edit'};
}
export async function googleRoute(req,env,actor){
 const url=new URL(req.url),op=url.pathname.slice(root.length);
 const {WISAA_GOOGLE_CLIENT:id,WISAA_GOOGLE_SECRET:secret,WISAA_GOOGLE_EXECUTABLE:deployment,WISAA_GOOGLE_COOKIE_KEY:key}=env;
 const hasExec=/^[\w-]{20,200}$/.test(deployment||'');
 const baseInstalled=Boolean(url.protocol==='https:'&&env.WISAA_GOOGLE_ORIGIN===url.origin&&/^[\w.-]+\.apps\.googleusercontent\.com$/.test(id||'')&&secret&&/^[\w-]{43}$/.test(key||''));
 const installed=baseInstalled&&(hasExec||env.WISAA_GOOGLE_REST_API==='1');
 const mode=hasExec?'apps_script_executable':'forms_rest_v1';
 const requiredScope=hasExec?formsScope:restScope;
 const set=(value,sec)=>({'Set-Cookie':cookie+'='+value+'; HttpOnly; Path=/; Secure; SameSite=Lax; Max-Age='+sec,'Referrer-Policy':'no-referrer'});
 if(!installed)return jsonRes({available:false,error:'channel_not_configured',messageAr:'لم يفعّل المشغّل ربط Google المباشر. لم تُرسل أي أسئلة.'},op==='status'?200:503);
 if(!actor?.teacherId||!actor.account?.sessionHash||!actor.email||!['owner','teacher','director'].includes(actor.role))deny('teacher_required',403,'يلزم حساب معلّم مؤهل.');
 const binding=await sha256Hex(JSON.stringify([url.origin,id,deployment||mode,actor.teacherId,actor.account.sessionHash,actor.email]));
 const redirect=url.origin+root+'callback';
 const cookies=String(req.headers.get('cookie')||'').split(';').filter(x=>x.trim().startsWith(cookie+'='));
 let grant;
 try{if(cookies.length===1)grant=await seal(key,cookies[0].trim().slice(cookie.length+1),false)}catch{}
 const tokenHash=grant?.token?await sha256Hex(grant.token):'';
 if(!grant||grant.binding!==binding||!(grant.until>Date.now())||(tokenHash&&revokedGrants.has(tokenHash)))grant=null;
 const connected=!!grant?.token&&grant.scope===actor.scopeId;
 if(op==='status')return jsonRes({available:true,connected,mode});
 if(op==='disconnect'){
   if(grant?.token){
     markRevoked(tokenHash);
     try{await fetch('https://oauth2.googleapis.com/revoke',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token:grant.token}),signal:AbortSignal.timeout(5000),redirect:'error'});}catch{}
   }
   return jsonRes({connected:false},200,set('',0));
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
     if(res.ok)return await res.json();
     if(res.status===401||res.status===403){
       if(tokenHash)markRevoked(tokenHash);
       deny('provider_revoked',403,'تعذّر إثبات تفويض Google. أعد الربط ثم تحقّق من المسودات.',set('',0));
     }
   }catch(e){if(e instanceof WisaaError)throw e}
   deny();
 };
 if(op==='callback'){
   if(!grant?.proof||!grant.state||url.searchParams.get('state')!==grant.state||!url.searchParams.get('code'))deny('consent_declined',403,'لم يكتمل ربط Google. عد إلى المحرر.',set('',0));
   const reply=await call('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({code:url.searchParams.get('code'),code_verifier:grant.proof,client_id:id,client_secret:secret,redirect_uri:redirect,grant_type:'authorization_code'})});
   if(!reply?.scope?.split(' ').includes(requiredScope)||!reply.access_token||reply.access_token.length>2100||!(reply.expires_in>60))deny('scope',403,'صلاحية Google غير مكتملة.',set('',0));
   const profile=await call('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+reply.access_token}});
   if(profile?.email_verified!==true||String(profile.email).toLowerCase()!==actor.email.toLowerCase())deny('google_owner_mismatch',403,'اختر حساب Google المطابق لحساب المعلّم في وِساع.',set('',0));
   const ttl=Math.min(1200,reply.expires_in-30);
   const html='<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>اكتمل ربط Google — وِساع</title><style>body{font-family:system-ui,sans-serif;max-width:30rem;margin:3rem auto;padding:1.25rem;line-height:1.7;color:#111827}a{display:inline-block;margin-top:1rem;padding:.65rem 1.1rem;border-radius:.5rem;background:#1d4ed8;color:#fff;text-decoration:none}</style></head><body><h1>تم ربط حسابك في Google مؤقتًا</h1><p>عد إلى تبويب المحرّر في وِساع واختر «إنشاء مسودة Google». لم يُنشر أي اختبار.</p><a href="/wisaa/create">العودة إلى المحرّر</a></body></html>';
   return new Response(html,{headers:{...set(await seal(key,{binding,scope:grant.scope,until:Date.now()+ttl*1000,token:reply.access_token},true),ttl),'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"}});
 }
 if(!connected)deny('google_connect',403,'اربط حسابك أولًا. لم تُرسل أي أسئلة.');
 const data=await googlePayload(await readJson(req,3200000),actor);
 if(!hasExec)return jsonRes(await createViaFormsRest(call,grant.token,data));
 const r=await call('https://script.googleapis.com/v1/scripts/'+deployment+':run',{method:'POST',headers:{Authorization:'Bearer '+grant.token,'Content-Type':'application/json'},body:JSON.stringify({function:'createWisaaExam',parameters:[data],devMode:false})});
 const out=r?.response?.result;
 if(r?.done!==true||r.error||!out||out.slot!==data.slot||!/^[-_a-zA-Z0-9]{16,180}$/.test(out.id||'')||
    out.unpublished!==true||out.acceptingResponses!==false||out.count!==data.questions.length||
    out.images!==data.questions.filter(q=>q.png).length||out.points!==data.points||out.identityFields!==2||
    !Array.isArray(out.checks)||out.checks.length!==out.count||out.checks.some((c,i)=>c?.order!==i+1||c.points!==data.questions[i].points||
    c.choices!==data.questions[i].options.length||c.keyVerified!==true||c.orderVerified!==true||c.imageVerified!==!!data.questions[i].png))deny();
 return jsonRes({unpublished:true,images:out.images,count:out.count,points:out.points,editUrl:'https://docs.google.com/forms/d/'+out.id+'/edit'});
}
