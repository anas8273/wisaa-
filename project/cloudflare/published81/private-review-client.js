// Loaded before the preserved product scripts; data from this private preview
// is stored separately for each verified native Sites identity.
export const privateReviewClient = String.raw`(()=>{'use strict';
 const scope=document.querySelector('meta[name="nafs-review-scope"]')?.content;
 const reviewMode=document.querySelector('meta[name="nafs-review-mode"]')?.content || 'reviewer';
 if(!/^[a-f0-9]{32}$/.test(scope||''))return;
 const prefix='review81:'+scope+':',proto=Storage.prototype;
 const get=proto.getItem,set=proto.setItem,remove=proto.removeItem,key=proto.key,clear=proto.clear;
 const length=Object.getOwnPropertyDescriptor(proto,'length');
 function keys(store){const out=[];for(let i=0;i<length.get.call(store);i++){const k=key.call(store,i);if(k?.startsWith(prefix))out.push(k);}return out;}
 proto.getItem=function(k){return get.call(this,prefix+String(k));};
 proto.setItem=function(k,v){return set.call(this,prefix+String(k),v);};
 proto.removeItem=function(k){return remove.call(this,prefix+String(k));};
 proto.clear=function(){for(const k of keys(this))remove.call(this,k);};
 proto.key=function(i){return keys(this)[i]?.slice(prefix.length)||null;};
 if(length?.configurable)Object.defineProperty(proto,'length',{configurable:true,get(){return keys(this).length;}});
 const original=window.fetch.bind(window);let state='verified',verificationSequence=0,identityEpoch=0,pending=null,logoutPending=false;
 window.NafsReviewContext=Object.freeze({scope,isCurrent:()=>state==='verified',signIn:beginSignIn});
 const style=document.createElement('style');style.textContent='html[data-review-locked] body>*:not(#review81-lock){visibility:hidden!important}#review81-lock{position:fixed;inset:0;z-index:2147483647;background:#f6faf8;color:#163c32;display:grid;place-content:center;text-align:center;padding:28px;font:18px system-ui;direction:rtl}#review81-lock button,#review81-lock a{display:inline-flex;justify-content:center;align-items:center;min-height:44px;font:inherit;margin:12px;padding:12px 24px;border:0;border-radius:12px;background:#087d6c;color:white;text-decoration:none}#review81-lock button:focus-visible,#review81-lock a:focus-visible{outline:3px solid #173d77;outline-offset:4px}.review81-banner{background:#fff4d8;color:#53410a;padding:9px 16px;text-align:center;font:600 16px system-ui;direction:rtl;position:relative;z-index:10000}';document.head.append(style);
 function lock(message,{retry=true}={}){document.documentElement.dataset.reviewLocked='1';let el=document.getElementById('review81-lock');if(!el){el=document.createElement('div');el.id='review81-lock';document.documentElement.append(el);}el.replaceChildren();const p=document.createElement('p');p.setAttribute('role','status');p.textContent=message;el.append(p);if(retry){const b=document.createElement('button');b.type='button';b.textContent='إعادة التحقق';b.onclick=()=>verify();el.append(b);}return el;}
 function returnPath(){
  const path=location.pathname+(location.search||'')+(location.hash||'');
  try{const url=new URL(path,location.origin);if(path.startsWith('/')&&!path.startsWith('//')&&!path.includes('\\')&&url.origin===location.origin)return url.pathname+url.search+url.hash;}catch{}
  return '/classroom';
 }
 function authLink(action,text,returnTo=returnPath()){
  const link=document.createElement('a');link.href=action+'?return_to='+encodeURIComponent(returnTo);link.target='_top';link.className='button primary';link.textContent=text;return link;
 }
 function signInLink(container){const link=authLink('/signin-with-chatgpt','تسجيل الدخول باستخدام ChatGPT');container.append(link);return link;}
 function beginSignIn(){state='signed-out';identityEpoch++;verificationSequence++;const link=signInLink(lock('سجّل الدخول باستخدام ChatGPT للمتابعة.'));try{link.click();}catch{}}
 function unlock(){delete document.documentElement.dataset.reviewLocked;document.getElementById('review81-lock')?.remove();}
 function changed(message='تغيّر حساب الدخول. جارٍ فتح مساحة الحساب الحالي…'){state='changed';identityEpoch++;verificationSequence++;lock(message);location.reload();}
 function modeChanged(next){if(next&&next!==reviewMode){changed('تغيّرت حالة المعلم في المراجعة. جارٍ تحديث الواجهة…');return true;}return false;}
 async function readContext(){
  const controller=new AbortController();let timer;
  try{return await Promise.race([
   (async()=>{const response=await original('/review-context',{credentials:'same-origin',cache:'no-store',signal:controller.signal});return {response,value:response.ok?await response.json():null};})(),
   new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('verification_timeout'));},12000);})
  ]);}finally{clearTimeout(timer);}
 }
 async function verify(){
  if(state==='changed'||state==='signing-out')return;
  if(pending?.sequence===verificationSequence)return pending.promise;
  state='checking';const mine=++verificationSequence,entry={sequence:mine,promise:null};pending=entry;lock('جارٍ التحقق من حساب الدخول…');
  entry.promise=(async()=>{try{
   const {response:r,value:v}=await readContext();if(mine!==verificationSequence)return;
   if(r.status===401){state='signed-out';identityEpoch++;signInLink(lock('انتهت جلسة الدخول الخاصة. سجّل الدخول للمتابعة.'));return;}
   if(!r.ok)throw Error('verification_unavailable');if(mine!==verificationSequence)return;
   if(v.scope!==scope){changed();return;}if(modeChanged(v.reviewMode))return;state='verified';unlock();window.dispatchEvent(new Event('nafs-review-verified'));
  }catch{if(mine===verificationSequence){state='unknown';signInLink(lock('تعذّر التحقق من الحساب. تقدمك محفوظ؛ أعد التحقق، أو سجّل الدخول إذا انتهت جلستك.'));}}finally{if(pending===entry)pending=null;}})();return entry.promise;
 }
 async function current(epoch){
  for(;;){
   if(epoch!==identityEpoch||state==='changed'||state==='signed-out'||state==='signing-out')throw Error('private_identity_changed');
   if(state==='verified')return;
   if(document.hidden)throw Error('private_identity_unverified');
   await verify();
   if(epoch!==identityEpoch||state==='changed'||state==='signed-out'||state==='signing-out')throw Error('private_identity_changed');
   if(state==='verified')return;
   // A newer lifecycle check owns the answer; an older completion cannot
   // release its mask or reject an otherwise valid same-account response.
   if(state==='checking'&&pending)continue;
   throw Error('private_identity_unverified');
  }
 }
 window.fetch=async function(input,options){
  const url=new URL(typeof input==='string'||input instanceof URL?input:input.url,location.href);
  if(url.origin!==location.origin)return original(input,options);
  const epoch=identityEpoch;
  if(state!=='verified')await current(epoch);
  if(epoch!==identityEpoch||state!=='verified')throw Error('private_identity_changed');
  const r=await original(input,options);
  const next=r.headers.get('X-Nafs-Review-Scope');
  if(next&&next!==scope){changed();throw Error('private_identity_changed');}
  if(modeChanged(r.headers.get('X-Nafs-Review-Mode')))throw Error('private_identity_changed');
  // The private gateway can reject a session between focus events. Mask
  // immediately, then distinguish this from a revoked learner token by
  // checking the native identity. Never replay the original operation.
  if(r.status===401&&!next&&epoch===identityEpoch&&state==='verified'){
   await verify();
   if(state!=='verified')throw Error('private_identity_unverified');
  }
  for(;;){await current(epoch);if(epoch===identityEpoch&&state==='verified')return r;}
 };
 addEventListener('focus',verify);addEventListener('pageshow',e=>{if(e.persisted)verify();});document.addEventListener('visibilitychange',()=>{if(state==='signing-out'||state==='changed')return;if(document.hidden){state='unknown';verificationSequence++;lock('جارٍ التحقق من حساب الدخول…');}else verify();});
 document.addEventListener('click',async e=>{
  const button=e.target.closest?.('#logout,#google');if(!button)return;e.stopImmediatePropagation();
  if(button.id==='google'){
   // A native anchor keeps browser user activation and escapes an embedded
   // preview. Do not route or fetch the platform's sign-in endpoint.
   const link=authLink('/signin-with-chatgpt','تسجيل الدخول باستخدام ChatGPT');
   if(button.tagName==='A'){button.href=link.href;button.target='_top';return;}
   e.preventDefault();beginSignIn();return;
  }
  e.preventDefault();if(logoutPending)return;logoutPending=true;button.disabled=true;
  state='signing-out';identityEpoch++;verificationSequence++;lock('جارٍ تسجيل الخروج…',{retry:false});
  try{
   const {response:r,value:current}=await readContext();if(!r.ok)throw Error();if(current.scope!==scope){changed();return;}
   const out=await original('/api/classroom/logout',{method:'POST',credentials:'same-origin',headers:{'X-CSRF-Token':current.csrf}});if(!out.ok)throw Error();
   // Revocation is complete before navigating. Some embedded browsers block
   // top navigation after an async request; keep the same link visible so a
   // fresh user click can complete platform sign-out without recreating a session.
   const link=authLink('/signout-with-chatgpt','إكمال تسجيل الخروج','/classroom');
   lock('أُغلقت جلسة المعلم. أكمل تسجيل الخروج من ChatGPT.',{retry:false}).append(link);
   try{link.click();}catch{}
  }catch{logoutPending=false;button.disabled=false;state='unknown';lock('تعذّر إكمال تسجيل الخروج. أعد التحقق ثم حاول مرة أخرى.');}
 },true);
 document.addEventListener('DOMContentLoaded',()=>{
  const banner=document.createElement('div');banner.className='review81-banner';
  banner.textContent='معاينة خاصة · بيانات التجربة مرتبطة بحساب ChatGPT. مشاركة الروابط تتطلب صلاحية دخول المعاينة.';
  if(window.self!==window.top){
   const standalone=document.createElement('a');standalone.href=location.href;standalone.target='_blank';standalone.rel='noopener noreferrer';standalone.textContent='فتح الصفحة في تبويب مستقل';standalone.style.cssText='display:inline-flex;align-items:center;min-height:44px;margin-inline:12px;color:inherit;text-decoration:underline';banner.append(standalone);
  }
  if(reviewMode!=='reviewer'&&location.pathname==='/classroom'){
   const settings=document.createElement('details');
   const summary=document.createElement('summary');summary.textContent='تجربة حالات المعلم';settings.append(summary);
   const form=document.createElement('form');form.style.cssText='display:flex;justify-content:center;align-items:center;flex-wrap:wrap;gap:10px;padding-top:10px';
   const label=document.createElement('label');label.textContent='حالة الحساب في المعاينة';label.htmlFor='review81-mode';
   const select=document.createElement('select');select.id='review81-mode';select.style.cssText='font:inherit;padding:10px;border:1px solid #907e55;border-radius:8px;background:white;color:#24382e';
   for(const [value,text] of [['admin','مالك المنصة'],['free','معلم مجاني'],['premium','معلم باشتراك مفعّل'],['expired','معلم باشتراك منتهٍ']]){
    const option=document.createElement('option');option.value=value;option.textContent=text;option.selected=value===reviewMode;select.append(option);
   }
   const button=document.createElement('button');button.type='submit';button.textContent='تطبيق الحالة';button.style.cssText='font:inherit;padding:10px 16px;border:0;border-radius:8px;background:#087d6c;color:white';
   const status=document.createElement('p');status.setAttribute('role','status');status.style.cssText='width:100%;margin:4px 0';status.textContent='هذه الحالات لتجربة الميزات. التفعيل هنا تجريبي، وطلب التفعيل يحفظ في بيانات المراجعة.';
   form.append(label,select,button,status);settings.append(form);banner.append(settings);
   form.onsubmit=async event=>{
    event.preventDefault();button.disabled=true;select.disabled=true;
    try{
     const {response:check,value:context}=await readContext();if(!check.ok)throw Error();
     if(context.scope!==scope){changed();return;}
     const response=await original('/review-mode',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':context.csrf},body:JSON.stringify({mode:select.value})});
     if(!response.ok)throw Error();location.assign('/classroom');
    }catch{status.textContent='تعذّر تطبيق الحالة. أعد المحاولة.';button.disabled=false;select.disabled=false;}
   };
  }
  document.body.prepend(banner);for(const el of document.querySelectorAll('footer p,footer span')){if(el.textContent.includes('لا تُرسل للطباعة خارج جهازك'))el.textContent='مسودة الاختبار محفوظة خلال الجلسة. يُجهّز PDF في جهازك، ويمرّ عند التنزيل عبر اتصال حسابك الآمن دون حفظ نسخة على الخادم.';}
 });
})();`;

// Applied only by the owner-private adapter, after canonical client patches.
// Keep the immutable snapshot and the public Google sign-in flow unchanged.
export function patchPrivateReviewClassroomClient(source) {
 const googleButton='<button class="primary" id="google">تسجيل الدخول باستخدام Google</button>';
 if(!source.includes(googleButton))throw Error('private_review_signin_markup_changed');
 return source.replace(googleButton,'<a class="button primary" id="google" href="/signin-with-chatgpt?return_to=%2Fclassroom" target="_top">تسجيل الدخول باستخدام ChatGPT</a>')
  .replaceAll('لا يحتاج الطالب إلى حساب أو رمز خاص.','يحتاج الطالب إلى حساب ChatGPT المسموح له بدخول هذه المعاينة؛ لا يلزمه رمز طالب إضافي.');
}

export function patchPrivateReviewEasyClient(source) {
 const before="if(document.querySelector('meta[name=\"nafs-review-scope\"]')){status('أعد فتح حساب المعاينة للتحقق من جلسة المعلم. اختبارك محفوظ.',true);location.assign('/classroom');return;}";
 if(source.split(before).length!==2)throw Error('private_review_teacher_signin_changed');
 return source.replace(before,"if(document.querySelector('meta[name=\"nafs-review-scope\"]')){status('سجّل الدخول باستخدام ChatGPT للعودة إلى اختبارك المحفوظ.');window.NafsReviewContext.signIn();return;}");
}
