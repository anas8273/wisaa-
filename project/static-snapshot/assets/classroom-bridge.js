'use strict';
(()=>{
 const storageKey='nafs-classroom-task';
 const clearTask=()=>{try{sessionStorage.removeItem(storageKey);}catch{/* A saved server result must remain successful when browser storage is blocked. */}};
 let task;try{task=JSON.parse(sessionStorage.getItem(storageKey)||'null');}catch{return;}
 if(!task)return;
 if(!/^\w[\w-]{0,100}$/.test(task.id)||!['quiz','boxes','cards','match','order','error','evidence','number'].includes(task.mode)||!/^[a-f0-9]{32}$/.test(task.assignmentId)||!/^[a-f0-9]{32}$/.test(task.studentId)||!Number.isFinite(task.createdAt)||task.createdAt>Date.now()+60000||Date.now()-task.createdAt>2*3600000){clearTask();return;}
 let initialized=false,initializing=false,saving=false,saved=false,student=null,banner=null;
 function status(text,retry=false){if(!banner)return;banner.querySelector('span').textContent=text;banner.querySelector('button').hidden=!retry;}
 function ensureBanner(){
  if(banner?.isConnected)return;
  banner=document.createElement('section');banner.className='classroom-task-banner';banner.setAttribute('aria-label','تكليف المعلم');banner.style.cssText='background:#edf7f1;border:1px solid #92bca7;padding:14px 18px;margin:12px 0;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;border-radius:12px';
  banner.innerHTML='<span role="status">جارٍ ربط النشاط بتكليفك…</span><button type="button" hidden>إعادة المحاولة</button><a href="/classroom.html#student">العودة إلى التكليف</a>';
  document.querySelector('main')?.prepend(banner);banner.querySelector('button').onclick=()=>initialized?sync():init();
 }
 async function request(path,options={}){
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
  try{const response=await fetch(path,{...options,signal:controller.signal});let data;try{data=await response.json();}catch{if(response.ok)throw Error('invalid_response');data={};}return {ok:response.ok,status:response.status,data};}finally{clearTimeout(timeout);}
 }
 function stop(text){initialized=true;saved=true;clearTask();status(text);if(/^[a-f0-9]{36}$/.test(task.shareCode))banner.querySelector('a').href='/classroom.html#join/'+task.shareCode;}
 async function sync(){
  const a=window.nafsActivities?.getActive();if(!initialized||saved||saving||!a?.done||a.unitId!==task.id||a.mode!==task.mode||a.started!==task.started)return;
  saving=true;status('اكتمل النشاط؛ جارٍ حفظه في تكليفك…');
  try{
   const r=await request('/api/classroom/student/activity',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':student.csrf},body:JSON.stringify({id:task.id,mode:task.mode,assisted:!!a.assisted})});
   if(!r.ok){const error=r.data?.error||'';
    if(r.status===401||error==='csrf_rejected'){stop('تغيّرت جلسة الطالب. افتح رابط التكليف وسجّل الدخول برمزك؛ لم تُرسل متابعة إلى حساب آخر.');return;}
    if(error==='assignment_closed'||error==='teacher_subscription_inactive'){status('اكتمل النشاط هنا، لكن التكليف متوقف أو انتهى موعده. راجع معلمك ثم أعد المحاولة.',true);return;}
    throw Error('save_failed');
   }
   if(r.data?.ok!==true)throw Error('invalid_completion');
   saved=true;clearTask();status('تم حفظ إكمال النشاط في تكليفك.');
  }catch{status('اكتمل النشاط، لكن تعذّر إرسال المتابعة. أعد المحاولة قبل المغادرة.',true);}
  finally{saving=false;}
 }
 async function init(){
  if(initialized||initializing||!window.nafsActivities||!window.nafsLearning?.context()?.bank)return;
  initializing=true;ensureBanner();status('جارٍ ربط النشاط بتكليفك…');
  try{
   const r=await request('/api/classroom/student');
   if(r.status===401){stop('انتهت جلسة الطالب. افتح رابط التكليف وسجّل الدخول برمزك لمتابعة النشاط.');return;}
   if(!r.ok)throw Error('load_failed');
   const payload=r.data;
   if(payload.student?.id!==task.studentId||payload.assignment?.id!==task.assignmentId||!Array.isArray(payload.activities)||!payload.activities.some(a=>a.id===task.id&&a.mode===task.mode)){stop('هذا النشاط مرتبط بجلسة طالب مختلفة. ارجع إلى تكليفك لبدء النشاط الصحيح.');return;}
   student=payload;initialized=true;
   if(student.assignment.closed){saved=true;status('التكليف مغلق؛ هذا النشاط للتدريب فقط. ارجع إلى التكليف لمراجعة حالته.');return;}
   const a=window.nafsActivities.getActive();
   if(!task.started||!a||a.unitId!==task.id||a.mode!==task.mode||a.started!==task.started){window.nafsActivities.open(task.id,task.mode,true);task.started=window.nafsActivities.getActive().started;try{sessionStorage.setItem(storageKey,JSON.stringify(task));}catch{/* Current-page completion still works without persistent browser storage. */}}
   status('هذا النشاط ضمن تكليف معلمك.');await sync();
  }catch{initialized=false;status('تعذّر ربط النشاط بالتكليف الآن. أعد المحاولة حتى تُحفظ المتابعة عند الإكمال.',true);}
  finally{initializing=false;}
 }
 window.addEventListener('nafs-activities-ready',init);window.addEventListener('nafs-learning-hydrated',init);window.addEventListener('nafs-state-change',sync);init();
})();
