(() => {
 const base='/api/classroom/activation';
 const el=name=>document.getElementById('activation-'+name);
 const adminPage=document.documentElement.dataset.activationMode==='admin';
 const adminSignIn=!adminPage&&location.search==='?account=admin';
 const adminTarget=adminPage||adminSignIn;
 const switchButton=el('switch-account');
 const sitesPreview=Boolean(document.querySelector('meta[name="nafs-review-scope"]'));
 const teacherReturn='nafs-activation-return-v1';
 const adminReturn='nafs-admin-activation-return-v1';
 const activationReceiptKey='nafs-teacher-activation-receipt-v1';
 const authErrors={
  cancelled:'أُلغيت عملية تسجيل الدخول. يمكنك المحاولة مرة أخرى.',
  expired:'انتهت صلاحية محاولة تسجيل الدخول. ابدأ محاولة جديدة.',
  failed:'تعذّر إكمال تسجيل الدخول. أعد المحاولة، أو افتح لوحة المعلم إذا تكرر التعذّر.',
 };
 const status={
  login_required:adminTarget?'سجّل الدخول بحساب الإدارة لإصدار الرموز.':'سجّل بحساب المعلم أولًا، ثم أدخل الرمز الذي استلمته.',
  admin_required:'تتطلب إدارة الرموز حساب المشرف.',
  teacher_required:'تفعيل الرمز يتطلب حساب معلم. تحقّق من حسابك أو بدّل الحساب.',
  csrf_rejected:'تغيّرت جلسة الحساب. أعد التحقق منها ثم حاول مجددًا.',
  origin_rejected:'افتح صفحة التفعيل من موقع المنصة، ثم حاول مجددًا.',
  invalid_activation_request:'راجع البريد ومدة الاشتراك، ثم حاول مجددًا.',
  invalid_activation_code:'راجع كتابة الرمز كما استلمته، بما في ذلك الفواصل.',
  activation_target_unavailable:'تعذّر إصدار رمز لهذا البريد. تحقّق من أنه حساب معلم مسجّل.',
  activation_code_unavailable:'هذا الرمز غير متاح لهذا الإجراء. راجع الرمز أو اطلب المساعدة من دعم المنصة.',
  activation_pending_code:'يوجد رمز معلّق لهذا المعلم. استخدم الرمز الحالي أو ألغِه قبل إصدار رمز آخر.',
  activation_access_limit:'تتجاوز هذه العملية الحد المسموح به لمدة الاشتراك المتراكمة.',
  too_many_attempts:'بلغت حد المحاولات. انتظر قليلًا ثم حاول مجددًا.',
  activation_unavailable:'تعذّر إتمام العملية الآن. حاول مجددًا.',
  auth_start_unavailable:'تعذّر بدء تسجيل الدخول. أعد المحاولة أو افتح تسجيل الدخول من لوحة المعلم.',
  switch_unavailable:'تعذّر تبديل الحساب. تحقّق من الحساب الحالي وحاول مجددًا.',
  not_found:'تفعيل اشتراك المعلم بالرمز غير متاح حاليًا.',
 };
 const fallback=status.activation_unavailable;
 const messageFor=code=>Object.prototype.hasOwnProperty.call(status,code)?status[code]:fallback;
 const date=new Intl.DateTimeFormat('ar-SA-u-ca-gregory',{dateStyle:'long',timeStyle:'short',timeZone:'Asia/Riyadh'});
 let account=null;
 let issuedFor='';
 let checking=false;
 let actionsPending=0;
 let signingIn=false;
 let resumeCheckPending=false;
 let pendingRedemption=null;
 const displayDate=value=>Number.isFinite(value)&&value>0&&value<=8.64e15?date.format(value):'';
 const show=(name,message)=>{el(name).textContent=message;};
 function hide(name,hidden=true){
  const element=el(name);
  if(element)element.hidden=hidden;
 }
 const authError=()=>authErrors[location.hash.match(/^#auth-error\/(cancelled|expired|failed)$/)?.[1]]||'';

 async function classroomRequest(path,options={}){
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),20000);
  try{
   const response=await fetch(path,{cache:'no-store',credentials:'same-origin',signal:controller.signal,...options});
   let result;
   try{result=await response.json();}catch{throw Error(response.status===404?'not_found':'activation_unavailable');}
   if(!response.ok)throw Error(typeof result?.error==='string'?result.error:'activation_unavailable');
   return result;
  }finally{clearTimeout(timeout);}
 }

 function request(endpoint,data){
  return classroomRequest(base+endpoint,data?{
   method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':account.csrf},body:JSON.stringify(data),
  }:{});
 }

 function hideIssued(){
  issuedFor='';
  if(!el('issued'))return;
  hide('issued');
  el('issued-code').value='';
  show('issued-detail','');
  show('copy-status','');
 }

 function clearForms(){
  hideIssued();
  for(const name of ['redeem','issue','revoke']){
   const form=el(name);
   if(!form)continue;
   form.reset();
   show(name+'-status','');
  }
 }

 function maskAccount(){
  for(const name of ['current','teacher','admin','request'])hide(name);
 }

 function showAccount(current){
  account=current;
  const visible=Boolean(current)&&!document.hidden;
  const teacher=visible&&!adminTarget&&!current.admin;
  const administrator=visible&&adminPage&&current.admin;
  hide('current',!visible);
  hide('teacher',!teacher);
  hide('admin',!administrator);
  hide('request',!teacher||current.active);
  hide('dashboard',!teacher||!current.active);
  if(!current?.admin||!adminPage)hideIssued();
  show('email',current?.email||'');
  const mismatch=Boolean(current)&&current.admin!==adminTarget;
  const link=el('role-link');
  hide('role-link',!current||(!mismatch&&!adminSignIn));
  if(current){
   link.href=adminPage?'/activation':'/admin/activation';
   link.textContent=adminPage?'العودة إلى تفعيل اشتراك المعلم':'فتح لوحة رموز الاشتراك';
  }
  if(adminSignIn&&current&&!current.admin){
   link.href='/activation';
   link.textContent='العودة إلى تفعيل اشتراك المعلم';
  }
  switchButton.textContent=mismatch?(adminTarget?'تبديل إلى حساب الإدارة':'تبديل إلى حساب معلم'):'تبديل الحساب';
  switchButton.classList.toggle('secondary',!mismatch);
  if(el('access')){
   const paid=current?.personalActive;
   const until=displayDate(current?.personalAccessUntil);
   const access=paid?'اشتراكك فعّال حتى '+until+' بتوقيت الرياض.':current?.active?'يمكنك استخدام أدوات المعلم من لوحة المعلم.':'أدخل الرمز لتفعيل اشتراكك.';
   show('access',access);
   show('redeem-title',paid?'تجديد الاشتراك برمز':'استخدم رمز التفعيل');
   show('redeem-submit',paid?'جدّد الاشتراك':'فعّل الاشتراك');
  }
  if(mismatch)return adminTarget?'أنت تستخدم حساب معلم. بدّل إلى حساب الإدارة لفتح لوحة الرموز.':'أنت تستخدم حساب الإدارة. بدّل إلى حساب المعلم لتفعيل اشتراكه.';
  return adminSignIn&&current?.admin?'أنت مسجّل بحساب الإدارة. يمكنك فتح لوحة رموز الاشتراك.':'';
 }

 function showSignIn(message){
  showAccount(null);
  show('account-status',message);
  hide('login',document.hidden);
  hide('request',adminTarget||document.hidden);
 }

 function finishVerifiedRedemption(current){
  if(!pendingRedemption)return;
  const {teacherId,csrf,accessUntil,reused,createdAt}=pendingRedemption;
  if(Date.now()-createdAt>600000){
   pendingRedemption=null;
   show('redeem-status','تحقّق من حالة اشتراكك الحالية.');
   return;
  }
  if(current.teacherId!==teacherId||current.csrf!==csrf||current.admin){
   pendingRedemption=null;
   return;
  }
  if(!current.active||!current.personalActive||current.personalAccessUntil<accessUntil){
   if(reused)pendingRedemption=null;
   show('redeem-status',reused?'سبق استخدام هذا الرمز على هذا الحساب. تحقّق من حالة اشتراكك.':'تعذّر تأكيد حالة الاشتراك. أعد التحقق من الحساب.');
   hide('retry',reused);
   return;
  }
  if(document.hidden)return;
  pendingRedemption=null;
  show('account-status',reused?'اشتراكك فعّال. جارٍ فتح لوحة المعلم…':'تم تفعيل اشتراكك. جارٍ فتح لوحة المعلم…');
  try {
   sessionStorage.setItem(activationReceiptKey,JSON.stringify({teacherId,accessUntil,reused,createdAt}));
  }catch{}
  location.replace('/classroom');
 }

 async function refresh(){
  if(checking)return false;
  checking=true;
  maskAccount();
  el('retry').hidden=true;
  el('login').hidden=true;
  try{
   const current=await request('');
   if(typeof current?.email!=='string'||!/^[a-f0-9]{32}$/.test(current.teacherId)||typeof current.active!=='boolean'||
      typeof current.csrf!=='string'||typeof current.admin!=='boolean'||typeof current.personalActive!=='boolean'||
      (current.personalActive&&!displayDate(current.personalAccessUntil)))throw Error('activation_unavailable');
   if(account&&(account.teacherId!==current.teacherId||account.csrf!==current.csrf||account.admin!==current.admin))clearForms();
   show('account-status',showAccount(current));
   finishVerifiedRedemption(current);
   return true;
  }catch(error){
   clearForms();
   const signedOut=error.message==='login_required';
   if(signedOut){
    pendingRedemption=null;
    showSignIn(authError()||status.login_required);
   }
   else{
    showAccount(null);
    show('account-status',messageFor(error.message));
   }
   el('retry').hidden=signedOut||error.message==='not_found';
   return false;
  }finally{
   checking=false;
  }
 }

 function recheckWhenVisible(){
  if(document.hidden||signingIn)return;
  if(actionsPending){resumeCheckPending=true;return;}
  resumeCheckPending=false;
  void refresh();
 }

 function clearReturnIntent(){
  try{
   sessionStorage.removeItem(teacherReturn);
   sessionStorage.removeItem(adminReturn);
  }catch{}
 }

 async function signIn(switching=false){
  if(checking||signingIn||actionsPending||document.hidden||(switching?el('current').hidden||!account:el('login').hidden))return;
  const button=switching?switchButton:el('sign-in');
  if(sitesPreview){
   if(typeof window.NafsReviewContext?.signIn==='function')window.NafsReviewContext.signIn();
   else show('account-status',status.auth_start_unavailable);
   return;
  }
  signingIn=true;
  button.disabled=true;
  if(switching)maskAccount();
  hide('retry');
  let signedOut=!switching;
  show('account-status','جارٍ فتح تسجيل الدخول باستخدام Google…');
  try{
   if(switching){
    await classroomRequest('/api/classroom/logout',{
     method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':account.csrf},body:'{}',
    });
    signedOut=true;
    pendingRedemption=null;
    clearForms();
    showAccount(null);
   }
   const result=await classroomRequest('/api/classroom/auth/start',{
    method:'POST',headers:{'Content-Type':'application/json'},body:'{}',
   });
   if(typeof result?.url!=='string')throw Error('auth_start_unavailable');
   const google=new URL(result.url);
   if(google.origin!=='https://accounts.google.com'||google.pathname!=='/o/oauth2/v2/auth'||
      google.username||google.password||google.searchParams.get('redirect_uri')!==location.origin+'/api/classroom/auth/callback'){
    throw Error('auth_start_unavailable');
   }
   clearReturnIntent();
   try{sessionStorage.setItem(adminTarget?adminReturn:teacherReturn,String(Date.now()));}catch{}
   location.assign(google.href);
  }catch(error){
   clearReturnIntent();
   if(signedOut)showSignIn(error.message==='too_many_attempts'?status.too_many_attempts:status.auth_start_unavailable);
   else{
    const verified=await refresh();
    if(verified)show('account-status',status.switch_unavailable);
   }
  }finally{
   signingIn=false;
   button.disabled=false;
  }
 }

 function formAction(name,endpoint,read,complete){
  const form=el(name);
  if(!form)return;
  form.addEventListener('submit',async event=>{
   event.preventDefault();
   if(!account||checking||actionsPending||signingIn||account.admin!==adminPage||form.closest('[hidden]'))return;
   const data=read(new FormData(form));
   if(!data){show(name+'-status',name==='revoke'?'أدخل الرمز أو البريد المسجل للمعلم في حقل واحد.':status.invalid_activation_request);return;}
   const submitter=event.submitter||form.querySelector('button[type=submit]');
   const restoreFocus=document.activeElement===submitter;
   actionsPending++;
   submitter.disabled=true;
   form.setAttribute('aria-busy','true');
   show(name+'-status','جارٍ تنفيذ الطلب…');
   try{
    const result=await request(endpoint,data);
    await complete(result,form,data);
   }catch(error){
    show(name+'-status',messageFor(error.message));
    if(['login_required','csrf_rejected','admin_required','teacher_required'].includes(error.message)){
     maskAccount();
     hideIssued();
     show('account-status',status[error.message]);
     el('retry').hidden=error.message==='login_required';
     if(error.message==='login_required'){
      clearForms();
      showSignIn(status.login_required);
     }
    }
   }finally{
    actionsPending--;
    submitter.disabled=false;
    form.removeAttribute('aria-busy');
    if(restoreFocus&&document.activeElement===document.body&&!form.closest('[hidden]'))submitter.focus();
    if(resumeCheckPending)recheckWhenVisible();
   }
  });
 }

 const readCode=fields=>{
  const code=String(fields.get('code')||'').trim();
  return code?{code}:null;
 };

 formAction('redeem','/redeem',readCode,async (result,form)=>{
  if(!displayDate(result.accessUntil)||typeof result.reused!=='boolean')throw Error('activation_unavailable');
  const {teacherId,csrf}=account;
  pendingRedemption={teacherId,csrf,accessUntil:result.accessUntil,reused:result.reused,createdAt:Date.now()};
  form.reset();
  show('redeem-status','جارٍ التحقق من حالة الاشتراك…');
  await refresh();
 });

 formAction('issue','/issue',fields=>{
  const email=String(fields.get('email')||'').trim();
  const days=Number(fields.get('days'));
  return email&&Number.isInteger(days)&&days>=1&&days<=366?{email,days}:null;
 },(result,form,{email})=>{
  if(typeof result.code!=='string'||!/^NAFS(?:-[A-F0-9]{4}){8}$/.test(result.code)||
     !displayDate(result.expiresAt)||!Number.isInteger(result.days))throw Error('activation_unavailable');
  el('issued-code').value=result.code;
  issuedFor=email.toLowerCase();
  el('issued').hidden=false;
  show('issued-detail','الرمز مرتبط بالحساب '+email+'. صالح للاستخدام حتى '+displayDate(result.expiresAt)+' بتوقيت الرياض. مدة الاشتراك التي يضيفها الرمز '+result.days+' يومًا.');
  show('issue-status','صدر رمز للحساب '+email+'. أرسله إلى صاحبه فقط.');
  show('copy-status','');
 });

 formAction('revoke','/revoke',fields=>{
  const code=String(fields.get('code')||'').trim();
  const email=String(fields.get('email')||'').trim();
  if(Boolean(code)===Boolean(email))return null;
  return code?{code}:{email};
 },(_result,form,{code,email})=>{
  if(code?el('issued-code').value===code.toUpperCase():issuedFor===email.toLowerCase())hideIssued();
  form.reset();
  show('revoke-status','أُلغي الرمز. تطلب إعادة إصداره إنشاء رمز جديد.');
 });

 el('copy')?.addEventListener('click',async()=>{
  const field=el('issued-code');
  if(checking||document.hidden||el('admin').hidden||el('issued').hidden||!account?.admin||!field.value)return;
  try{
   await navigator.clipboard.writeText(field.value);
   show('copy-status','نُسخ الرمز.');
  }catch{
   if(el('issued').hidden||!field.value)return;
   field.focus();
   field.select();
   show('copy-status','حُدد الرمز للنسخ. استخدم أمر النسخ في جهازك.');
  }
 });

 if(adminSignIn){
  show('heading','تسجيل دخول الإدارة');
  document.title='تسجيل دخول الإدارة · نافس';
 }
 if(sitesPreview){
  el('sign-in').textContent=adminTarget?'تسجيل دخول الإدارة باستخدام ChatGPT':'تسجيل الدخول باستخدام ChatGPT';
  // The native Sites client owns the sign-out confirmation and top navigation.
  switchButton.id='logout';
 }else{
  if(adminTarget)el('sign-in').textContent='تسجيل دخول الإدارة باستخدام Google';
  switchButton.addEventListener('click',()=>void signIn(true));
 }
 el('sign-in').addEventListener('click',()=>void signIn());
 el('retry').addEventListener('click',()=>{if(!actionsPending)void refresh();});
 window.addEventListener('pagehide',maskAccount);
 window.addEventListener('pageshow',event=>{
  if(event.persisted){
   maskAccount();
   recheckWhenVisible();
  }
 });
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden)maskAccount();
  else recheckWhenVisible();
 });
 void refresh();
})();
