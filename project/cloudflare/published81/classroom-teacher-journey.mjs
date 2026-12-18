// Guarded, additive fixes for the recovered classroom client. The immutable
// source remains intact; the effective response receives this transformation.
function once(source, before, after, label) {
 if (source.split(before).length !== 2) throw Error('teacher_journey_boundary_changed:' + label);
 return source.replace(before, () => after);
}
function section(source, start, end, replacement, label) {
 if (source.split(start).length !== 2 || source.split(end).length !== 2) throw Error('teacher_journey_section_changed:' + label);
 const a=source.indexOf(start), b=source.indexOf(end,a+start.length);
 if(b<0)throw Error('teacher_journey_section_order:' + label);
 return source.slice(0,a)+replacement+'\n'+source.slice(b);
}

const classroomApiRuntime = "\n async function api(path,{method='GET',data,student=false,timeoutMs,signal}={}){\n  const controller=new AbortController(),ms=Number.isFinite(timeoutMs)?timeoutMs:(/^\\/ai\\/|\\/insights$/.test(path)?35000:20000),timeout=setTimeout(()=>controller.abort(),ms);\n  let userAborted=false;const onAbort=()=>{userAborted=true;controller.abort();};if(signal){if(signal.aborted){userAborted=true;controller.abort();}else signal.addEventListener('abort',onAbort,{once:true});}\n  try{\n   let response;\n   try{response=await fetch('/api/classroom'+path,{method,credentials:'same-origin',cache:'no-store',signal:controller.signal,headers:{...(data!==undefined?{'Content-Type':'application/json'}:{}),...(method!=='GET'?{'X-CSRF-Token':student?studentCsrf:csrf}:{})},...(data!==undefined?{body:JSON.stringify(data)}:{})});}\n   catch(error){const failure=Error(userAborted?'أُلغي الطلب السابق بعد تحديث الخيارات.':controller.signal.aborted?'استغرق الاتصال وقتًا طويلًا. أعد المحاولة؛ لم تُحذف مسودتك أو إجاباتك.':errors.classroom_unavailable);failure.code=userAborted?'request_aborted':controller.signal.aborted?'request_timeout':'network_unavailable';throw failure;}\n   if(!response.ok&&path==='/auth/start'&&response.status===403){const failure=Error('تسجيل دخول Google غير مفعّل في نسخة الفحص المحلية؛ استخدم زر «تبديل الدور والدخول التجريبي السريع» أعلى الصفحة.');failure.code='local_qa_auth_disabled';throw failure;}\n   let body;\n   try{body=await response.json();}catch{const failure=Error(errors.classroom_unavailable);failure.code='invalid_response';throw failure;}\n   if(!response.ok){const failure=Error(errors[body.error]||(body.error==='ai_attempt_limit'?'وصلت إلى الحد المؤقت لطلبات المساعد. انتظر دقيقة ثم أعد المحاولة.':'تعذّرت العملية. حاول مجددًا.'));failure.code=body.error;throw failure;}\n   return body;\n  }finally{clearTimeout(timeout);if(signal)signal.removeEventListener('abort',onAbort);}\n }\n";

const teacherActionRuntime = "\n async function paidAction(fn,{assignmentId}={}){\n  const version=routeVersion,ownerId=me?.id;\n  try{\n   const response=await api('/me');if(version!==routeVersion)return;\n   if(!ownerId||response.teacher?.id!==ownerId){\n    me=response.teacher;csrf=response.csrf;report=null;show('<section class=\"panel\"><p role=\"status\">تغيّر الحساب. جارٍ فتح حساب المعلم الحالي…</p></section>');await route();\n    message('تغيّر حساب المعلم. فتحنا حسابك الحالي؛ أعد اختيار التقرير أو الإجراء منه.');return;\n   }\n   me=response.teacher;csrf=response.csrf;\n   if(!me.active&&(!assignmentId||me.trialAssignmentId!==assignmentId)){await route();message(errors.subscription_required);return;}\n   await fn();\n  }catch(error){\n   if(version!==routeVersion)return;\n   if(error.code==='login_required'){me=null;csrf='';report=null;show('<section class=\"panel\"><p role=\"status\">انتهت جلسة المعلم. جارٍ فتح تسجيل الدخول…</p></section>');await route();}\n   message(error.message);\n  }\n }\n";

const teacherRefreshRuntime = "\n async function refreshAccess(){\n  if(checkingAccess||!me||document.hidden||/^#(student|join|report\\/)/.test(location.hash))return;\n  checkingAccess=true;const version=routeVersion;\n  try{\n   const response=await api('/me');if(version!==routeVersion)return;\n   const changed=response.teacher.id!==me.id||response.teacher.active!==me.active||response.teacher.admin!==me.admin||response.csrf!==csrf;\n   me=response.teacher;csrf=response.csrf;\n   if(changed){report=null;show('<section class=\"panel\"><p role=\"status\">جارٍ تحديث حساب المعلم وصلاحياته…</p></section>');await route();}\n  }catch(error){if(version===routeVersion&&error.code==='login_required'){me=null;csrf='';report=null;await route();}}\n  finally{checkingAccess=false;}\n }\n";

const teacherProfileRuntime = "\n function bindProfile(){\n  const form=document.querySelector('#profile'),ownerId=me.id,version=routeVersion;\n  busy(form,async fields=>{\n   const payload=Object.fromEntries(fields),response=await api('/me');\n   if(version!==routeVersion||!form.isConnected)return;\n   if(response.teacher?.id!==ownerId){me=response.teacher;csrf=response.csrf;report=null;await route();message('تغيّر الحساب. راجع بيانات الحساب الحالي قبل حفظها.');return;}\n   me=response.teacher;csrf=response.csrf;\n   await api('/profile',{method:'PUT',data:payload});\n   if(version!==routeVersion||me?.id!==ownerId||!form.isConnected)return;\n   me.name=payload.name;me.school=payload.school;message('حُفظت بيانات التقرير.');\n  });\n }\n";

const analysisCsvRuntime=`
function buildAnalysisCsv(r,studentId){
 const analysis=window.NafsAnalytics.analyze(r,studentId);
 const scope=studentId?'طالب واحد':'المجموعة كاملة';
 const optionCount=Math.max(0,...analysis.questions.map(item=>item.choices.length));
 const optionColumns=Array.from({length:optionCount},(_,i)=>['نص الخيار '+(i+1),'اختيارات الخيار '+(i+1)]).flat();
 const headers=['نوع السطر','نطاق التقرير','المجال','المهارة','معرّف السؤال','ترتيب السؤال','نص السؤال','عدد الأسئلة','عدد التسليمات النهائية','فرص الإجابة','عدد الإجابات','المتروك','الصحيح','نسبة الصحيح من الفرص (%)','رقم الخيار الصحيح',...optionColumns];
 const counts=(questionCount,opportunities,unanswered,correct,percent)=>[
  questionCount,analysis.submitted,opportunities,opportunities-unanswered,unanswered,correct,percent===null?'':Math.round(percent*100)/100
 ];
 const skills=analysis.skills.map(skill=>[
  'مهارة',scope,skill.group,skill.name,'','','',
  ...counts(skill.questionCount,skill.opportunities,skill.unanswered,skill.correct,skill.percent),'',...optionColumns.map(()=>'')
 ]);
 const items=analysis.questions.map((item,index)=>{
  const question=r.questions[index];
  const options=question.options.flatMap((text,option)=>[text,item.choices[option]]);
  return [
   'سؤال',scope,question.group,item.skill,item.id,index+1,item.question,
   ...counts(1,item.opportunities,item.unanswered,item.choices[item.correct]??0,item.percent),item.correct+1,
   ...options,...optionColumns.slice(options.length).map(()=>'')
  ];
 });
 return [headers,...skills,...items];
}
`;

const analysisCsvAction=`
function selectedReportAction(checkLayout, action){
 const student=document.querySelector('#studentReport'), layout=document.querySelector('#reportLayout');
 const studentId=student.value, layoutName=layout.value;
 return paidAction(()=>{
  if(!student.isConnected||!layout.isConnected)return;
  if(student.value!==studentId||(checkLayout&&layout.value!==layoutName)){
   message('تغيّر نطاق التقرير أو شكله. راجع اختيارك ثم أعد الإجراء.');return;
  }
  if(studentId&&!r.students.some(row=>row.id===studentId)){message('الطالب المحدد غير موجود في هذا التقرير.');return;}
  return action(studentId);
 });
}
const analysisExport=document.querySelector('#exportAnalysis');
analysisExport.onclick=async()=>{
 if(analysisExport.disabled)return;
 analysisExport.disabled=true;
 try{
  await selectedReportAction(false,studentId=>{
   if(!analysisExport.isConnected)return;
   download('nafs-analysis.csv',csv(buildAnalysisCsv(r,studentId)),'text/csv;charset=utf-8');
  });
 }finally{if(analysisExport.isConnected)analysisExport.disabled=false;}
};
`;

const builderDraftRuntime = "\n function teacherBuilderKey(ownerId){return 'nafs-teacher-builder-v1:'+encodeURIComponent(ownerId);}\n function readTeacherBuilderDraft(ownerId){\n  try{\n   const value=JSON.parse(sessionStorage.getItem(teacherBuilderKey(ownerId))||'null');\n   if(!value||value.v!==1||value.ownerId!==ownerId||!value.fields||typeof value.fields!=='object'||Array.isArray(value.fields))return null;\n   const fields=value.fields;\n   if(!grades[fields.grade]||!subjects[fields.subject]||(fields.grade==='g3'&&fields.subject==='science'))return null;\n   if(!Array.isArray(value.questionIds)||value.questionIds.length>60||value.questionIds.some(id=>typeof id!=='string'))return null;\n   if(!Array.isArray(value.activities)||value.activities.length>8||value.activities.some(a=>!a||typeof a.id!=='string'||typeof a.mode!=='string'))return null;\n   return {...value,requestId:/^[a-f0-9]{32}$/.test(value.requestId||'')?value.requestId:'',payloadSignature:typeof value.payloadSignature==='string'?value.payloadSignature:''};\n  }catch{return null;}\n }\n function teacherBuilderSnapshot(form){\n  const fields={};\n  for(const name of ['title','className','grade','subject','kind','dueAt','joinMode','students'])fields[name]=String(form.querySelector('[name=\"'+name+'\"]')?.value||'');\n  return {fields,questionIds:window.NafsSmart.orderedQuestionIds(form,[...form.querySelectorAll('[name=question]:checked')].map(n=>n.value)),activities:[...form.querySelectorAll('[name=activity]:checked')].map(n=>({id:n.value,mode:form.querySelector('[data-activity-mode=\"'+n.value+'\"]')?.value||'quiz'}))};\n }\n function teacherBuilderPayload(form){\n  const saved=teacherBuilderSnapshot(form),f=saved.fields;\n  return {title:f.title,className:f.className,grade:f.grade,subject:f.subject,kind:f.kind,dueAt:f.dueAt?new Date(f.dueAt).getTime():null,questionIds:window.NafsSmart.orderedQuestionIds(form,saved.questionIds),activities:saved.activities,joinMode:f.joinMode,students:f.joinMode==='code'?rosterCheck(f.students).names:[]};\n }\n function teacherBuilderRequest(draftState,payload){\n  const signature=JSON.stringify(payload);\n  if(draftState.payloadSignature!==signature||!/^[a-f0-9]{32}$/.test(draftState.requestId||'')){\n   draftState.requestId=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');\n   draftState.payloadSignature=signature;\n  }\n  return {...payload,requestId:draftState.requestId};\n }\n";

const builderHooks=`
 function rememberBuilder(){
  if(!current()||me?.id!==ownerId)return false;
  builderDraft={...builderDraft,...teacherBuilderSnapshot(form),v:1,ownerId};
  const note=form.querySelector('#teacherDraftStatus');
  try{sessionStorage.setItem(teacherBuilderKey(ownerId),JSON.stringify(builderDraft));if(note)note.textContent='حُفظت المسودة في هذا التبويب. يمكنك مغادرة اللوحة والعودة إليها أثناء الجلسة.';return true;}
  catch{if(note)note.textContent='تعذّر حفظ المسودة في المتصفح. أبقِ الصفحة مفتوحة حتى إنشاء الرابط.';return false;}
 }
 const restoredFields=builderDraft.fields;
 if(restoredFields){
  for(const name of ['title','className','grade','kind','dueAt','joinMode','students']){const field=form.querySelector('[name="'+name+'"]');if(field&&typeof restoredFields[name]==='string')field.value=restoredFields[name];}
  form.querySelector('#teacherDraftStatus').textContent='استعدنا مسودة التكليف. تُراجع الأسئلة المحفوظة مع الخيارات المتاحة الآن.';
 }
 let restoredSelection=false;
 function restoreBuilderSelection(){
  if(restoredSelection||!restoredFields||restoredFields.grade!==grade.value||restoredFields.subject!==subject.value)return;
  restoredSelection=true;
  const selected=new Set(builderDraft.questionIds||[]),activities=new Map((builderDraft.activities||[]).map(a=>[a.id,a.mode]));
  form.dataset.smartQuestionOrder=JSON.stringify(builderDraft.questionIds||[]);
  for(const input of catalog.querySelectorAll('[name=question]'))input.checked=selected.has(input.value);
  for(const input of catalog.querySelectorAll('[name=activity]')){const mode=activities.get(input.value),select=catalog.querySelector('[data-activity-mode="'+input.value+'"]');if(mode&&select&&[...select.options].some(o=>o.value===mode)){input.checked=true;select.value=mode;}}
  const retained=catalog.querySelectorAll('[name=question]:checked').length+catalog.querySelectorAll('[name=activity]:checked').length;
  if(retained<(builderDraft.questionIds?.length||0)+(builderDraft.activities?.length||0))message('حُذفت من المسودة خيارات لم تعد متاحة. راجع الاختيار قبل إنشاء الرابط.');
 }
 form.querySelector('#clearTeacherDraft').onclick=()=>{if(!confirm('مسح مسودة التكليف الحالية؟ الاختبارات المنشأة ونتائجها لن تتغير.'))return;try{sessionStorage.removeItem(teacherBuilderKey(ownerId));}catch{}void route();};
`;

const createAssignmentHandler=`busy(form,async()=>{
  if(!validate())return;
  const payload=teacherBuilderPayload(form),intent=JSON.stringify(payload),response=await api('/me');
  if(!current())return;
  if(response.teacher?.id!==ownerId){me=response.teacher;csrf=response.csrf;report=null;await route();message('تغيّر حساب المعلم. بقيت المسودة في حسابها الأصلي؛ راجع حسابك الحالي قبل الإنشاء.');return;}
  me=response.teacher;csrf=response.csrf;
  if(!me.active){await route();message(errors.subscription_required);return;}
  if(intent!==JSON.stringify(teacherBuilderPayload(form))){message('تغيّرت خيارات التكليف أثناء التحقق. راجعها ثم اضغط إنشاء الرابط مجددًا.');return;}
  const requestPayload=teacherBuilderRequest(builderDraft,payload);rememberBuilder();
  const result=await api('/assignments',{method:'POST',data:requestPayload});
  if(!current())return;
  if(intent!==JSON.stringify(teacherBuilderPayload(form))){
   rememberBuilder();const note=form.querySelector('#teacherDraftStatus');
   note.textContent='حُفظ التكليف الذي أرسلته، وبقيت التغييرات الجديدة في المسودة. ';
   if(/^[a-f0-9]{32}$/.test(result.id)){const link=document.createElement('a');link.href='#assignment/'+result.id;link.textContent='فتح التكليف المحفوظ';note.append(link);}
   message('اكتمل حفظ التكليف السابق. لم تُحذف تعديلاتك الجديدة.');return;
  }
  try{sessionStorage.removeItem(teacherBuilderKey(ownerId));}catch{}
  if(result.reused){location.hash='assignment/'+result.id;message('استعدنا التكليف المحفوظ دون إنشاء نسخة مكررة. شارك رابطه من النتائج والمتابعة.');}
  else showRoster({...result,assignment:{title:payload.title,className:payload.className,joinMode:payload.joinMode}});
 });`;

export function patchClassroomTeacherJourney(source,{activation=false}={}){
 if(source.includes('function teacherBuilderKey'))throw Error('teacher_journey_already_patched');
 let code=section(source,'async function api(', '\nfunction show(',classroomApiRuntime.trim(),'api');
 code=once(code,'const errors={',"const errors={ambiguous_access_email:'هذا البريد مرتبط بأكثر من حساب. راجع هوية المعلم قبل تعديل الاشتراك.',",'ambiguous-access-error');
 const workflow=code.match(/<ol class="teacher-workflow">.*?<\/ol>/g);
 if(workflow?.length!==1)throw Error('teacher_journey_boundary_changed:dashboard-workflow');
 code=code.replace(workflow[0],'');
 code=once(code,'function show(html){window.NafsSharing?.close();',"function show(html){window.dispatchEvent(new Event('nafs-classroom-view-change'));window.NafsSharing?.close();",'view-lifecycle');
 code=section(code,'async function paidAction(', '\nfunction rosterCheck(',teacherActionRuntime.trim(),'paid-action');
 code=section(code,'function bindProfile(', '\nfunction subscriptionMarkup(',teacherProfileRuntime.trim(),'profile-owner');
 if(activation){
  const start=code.indexOf('function subscriptionMarkup(){');
  const end=code.indexOf('\nfunction ',start+1);
  if(start<0||end<0||!code.slice(start,end).includes('id="requestSubscription"'))throw Error('teacher_journey_boundary_changed:subscription-activation');
  code=code.slice(0,start)+`function subscriptionMarkup(){
   const validUntil=Number.isFinite(me.accessUntil)&&me.accessUntil>0;
   const status=me.active?'مفعّل':validUntil?'منتهي':'غير مفعّل';
   const details=me.active&&validUntil?'<p>الاشتراك متاح حتى <b>'+new Date(me.accessUntil).toLocaleString('ar-SA',{timeZone:'Asia/Riyadh',dateStyle:'medium',timeStyle:'short'})+'</b> بتوقيت الرياض.</p>':'';
   if(me.admin)return '<section class="panel"><div class="heading"><h2>حساب المشرف</h2></div><p>أصدر الرموز وأدِر الاشتراكات من لوحة الإدارة.</p><div class="actions"><a class="button primary" href="/admin">لوحة الإدارة</a><a class="button light" href="/admin/activation">إدارة رموز الاشتراك</a></div></section>';
   return '<section class="panel"><div class="heading"><h2>حالة الاشتراك</h2><span class="pill">'+status+'</span></div>'+details+'<div class="actions"><a class="button primary" href="/activation">الاشتراك والتفعيل بالرمز</a></div></section>';
  }`+code.slice(end);
  code=once(code,'async function route(){const version=++routeVersion;',`function takeActivationReturn(){
   try{
    const keys=['nafs-activation-return-v1','nafs-admin-activation-return-v1'];
    const saved=keys.map(key=>Number(sessionStorage.getItem(key)));
    keys.forEach(key=>sessionStorage.removeItem(key));
    const current=Date.now(), fresh=started=>started>0&&current>=started&&current-started<=600000;
   if(fresh(saved[1])&&(!fresh(saved[0])||saved[1]>saved[0]))return '/admin/activation';
   if(fresh(saved[0]))return '/activation';
   }catch{}
   return '';
  }
  async function route(){const version=++routeVersion;`,'activation-return-marker');
  code=once(code,'const hash=location.hash;const shared=',`const hash=location.pathname==='/admin'?'':location.hash;
   const activationError=/^#auth-error\\/(cancelled|expired|failed)$/.exec(hash);
   if(activationError){const target=takeActivationReturn();if(target){location.replace('/activation'+(target==='/admin/activation'?'?account=admin':'')+hash);return;}}
   const shared=`,'activation-error-return');
  code=once(code,"if(version!==routeVersion)return;logout.hidden=false;document.querySelector('#reportLinksNav').hidden=false;",
   "if(version!==routeVersion)return;if(!hash){const target=takeActivationReturn();if(target){location.replace(target==='/admin/activation'&&!me.admin?'/activation?account=admin':target);return;}}logout.hidden=false;document.querySelector('#reportLinksNav').hidden=false;",'activation-signed-in-return');
  code=once(code,"document.querySelector('#adminNav').hidden=!me.admin;if(hash==='#admin')",`if(location.pathname==='/admin'){
   document.querySelector('#reportLinksNav').hidden=true;
   if(!me.admin){location.replace('/activation');return;}
   const showAdmin=html=>show(html.replace('<a class="button" href="#">لوحة المعلم</a>','<a class="button" href="/classroom">لوحة المعلم</a>'));
   await window.NafsAdmin.render({api,show:showAdmin,escape,num,message,version,current:()=>routeVersion});
   return;
  }
  document.querySelector('#adminNav').hidden=!me.admin;
  if(hash==='#admin'&&me.admin){location.replace('/admin');return;}
  if(hash==='#admin')`,'separate-admin-workspace');
  code=once(code,"me=null;csrf='';location.hash='';await route();","me=null;csrf='';if(location.pathname==='/admin'){location.replace('/activation');return;}location.hash='';await route();",'admin-sign-out');
  code=once(code,"if(e.code==='login_required'){logout.hidden=true;landing(true);return;}","if(e.code==='login_required'){if(location.pathname==='/admin'){location.replace('/activation?account=admin');return;}logout.hidden=true;landing(true);return;}",'admin-session-expiration');
  code=once(code,'async function dashboard(version){',`async function activationConfirmation(version){
   const key='nafs-teacher-activation-receipt-v1';
   try{
    const receipt=JSON.parse(sessionStorage.getItem(key));
    if(!receipt)return '';
    const {teacherId,accessUntil,reused,createdAt}=receipt;
    const age=Date.now()-createdAt;
    if(teacherId!==me.id||me.admin||!me.active||!Number.isSafeInteger(accessUntil)||accessUntil<=Date.now()||
       typeof reused!=='boolean'||!Number.isSafeInteger(createdAt)||age<0||age>600000){
     sessionStorage.removeItem(key);
     return '';
    }
    const current=await api('/activation');
    if(version!==routeVersion||!me||current.teacherId!==me.id||current.csrf!==csrf)return '';
    sessionStorage.removeItem(key);
    if(current.admin||!current.active||!current.personalActive||current.personalAccessUntil<accessUntil)return '';
    const message=reused?'اشتراكك فعّال. سبق استخدام هذا الرمز على حسابك.':'تم تفعيل اشتراكك بنجاح.';
    return '<p id="teacher-activation-confirmation" class="notice success" role="status">'+message+' <a href="/create-test">إعداد نموذج وتنزيل PDF</a></p>';
   }catch{return '';}
  }
  async function dashboard(version){`,'activation-dashboard-receipt');
  code=once(code,'show(`<div class="heading dashboard-heading">',
   'const activationNotice=await activationConfirmation(version);if(version!==routeVersion)return;\n show(`${activationNotice}<div class="heading dashboard-heading">','activation-dashboard-notice');
 }
 code=section(code,'async function refreshAccess(', '\nwindow.addEventListener(\'focus\',refreshAccess)',teacherRefreshRuntime.trim(),'session-refresh');
 code=once(code,'async function newAssignment(version){',builderDraftRuntime+'\nasync function newAssignment(version){','builder-runtime');
 code=once(code,'<form id="create"><section class="panel">','<form id="create"><aside class="teacher-draft-bar no-print"><p id="teacherDraftStatus" role="status">تُحفظ اختياراتك تلقائيًا في هذا التبويب أثناء الجلسة.</p><button type="button" id="clearTeacherDraft">مسح المسودة</button></aside><section class="panel">','draft-controls');
 code=once(code,"const requestId=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');","const ownerId=me.id;let builderDraft=readTeacherBuilderDraft(ownerId)||{v:1,ownerId,requestId:'',payloadSignature:''};",'draft-owner');
 code=once(code,'const current=()=>version===routeVersion&&form.isConnected;','const current=()=>version===routeVersion&&form.isConnected;'+builderHooks,'draft-hooks');
 code=once(code,'ready=true;validate();filter();','restoreBuilderSelection();ready=true;validate();filter();','restore-selection');
 code=once(code,'subject.onchange=loadCatalog;subjectOptions();await loadCatalog();if(!current())return;',"subject.onchange=loadCatalog;subjectOptions();if(restoredFields&&[...subject.options].some(o=>o.value===restoredFields.subject))subject.value=restoredFields.subject;await loadCatalog();if(!current())return;form.addEventListener('input',rememberBuilder);form.addEventListener('change',rememberBuilder);catalog.addEventListener('click',event=>{if(event.target.closest('#selectQuestions,#clearQuestions'))rememberBuilder();});",'draft-events');
 const submitStart='busy(form,async f=>{if(!validate())return;const activities=',submitEnd='\n}\nfunction showRoster(r){';
 code=section(code,submitStart,submitEnd,createAssignmentHandler,'create-intent');
 code=once(code,'function csv(rows){',analysisCsvRuntime+'function csv(rows){','analysis-csv');
 const rosterCsvButton='<button id="exportReport">تنزيل النتائج CSV</button>';
 const catalogQuestion='<input type="checkbox" name="question" value="${q.id}">';
 code=once(code,catalogQuestion,'<input type="checkbox" name="question" value="${q.id}"${c.bankRevisions?.[q.id]?\' data-bank-revision="\'+c.bankRevisions[q.id]+\'"\':\'\'}${q.bankMaterial?\' data-bank-material="\'+escape(JSON.stringify(q.bankMaterial))+\'"\':\'\'}>','bank-material-review');
 const fields='return {title:f.title,className:f.className,';
 code=once(code,fields,"const bankRevisions=Object.fromEntries(Array.from(form.querySelectorAll('[name=question][data-bank-revision]:checked'),input=>[input.value,Number(input.dataset.bankRevision)]));return {...(Object.keys(bankRevisions).length?{bankRevisions}:{}),title:f.title,className:f.className,",'bank-reviewed-revisions');
 code=once(code,'const errors={',"const errors={teacher_bank_changed:'تغيّر أحد أسئلتك منذ مراجعته. حدّث الصفحة لاستعادة المسودة، ثم راجع الأسئلة قبل إنشاء التكليف.',",'bank-review-conflict');
 const printReport='<button id="printReport">طباعة التقرير</button>';
 const paperLinks='<a id="assignmentPaper" class="button" href="/teacher-bank/papers/${escape(r.assignment.id)}/student">ورقة أسئلة الطالب</a><a id="assignmentKey" class="button" href="/teacher-bank/papers/${escape(r.assignment.id)}/key">مفتاح إجابات التكليف</a>';
 code=once(code,printReport,printReport+'${r.questions?.length?`'+paperLinks+'`:\'\'}','assignment-papers');
 code=once(code,rosterCsvButton,rosterCsvButton+'<button id="exportAnalysis" type="button" ${r.questions?.length?\'\':\'disabled title="لا يتضمن التكليف أسئلة للتحليل"\'}>تنزيل تحليل المهارات والأسئلة CSV</button>','analysis-csv-button');
 const rosterCsvAction="document.querySelector('#exportReport').onclick=()=>paidAction(()=>{const id=document.querySelector('#studentReport').value;download('nafs-results.csv',csv(window.NafsReport.buildCsv(r,id,date)),'text/csv;charset=utf-8');});";
 const scopedRosterCsv="document.querySelector('#exportReport').onclick=()=>selectedReportAction(false,studentId=>download('nafs-results.csv',csv(window.NafsReport.buildCsv(r,studentId,date)),'text/csv;charset=utf-8'));";
 code=once(code,rosterCsvAction,scopedRosterCsv+analysisCsvAction,'analysis-csv-action');
 // Each action must retain the audience shown before the asynchronous access check.
 for(const [control,withLayout,event] of [['printReport',true,'()'],['downloadReport',true,'ev'],['shareReport',false,'()']]){
  const start="document.querySelector('#"+control+"').onclick="+event+"=>";
  code=once(code,start+'paidAction(',start+'selectedReportAction('+withLayout+',','report-action-scope-'+control);
 }
 const assignmentAction='function assignmentPaidAction(assignmentId){return action=>paidAction(action,{assignmentId});}\n';
 code=once(code,"root.querySelectorAll('[data-copy-assignment]').forEach(button=>button.onclick=()=>paidAction(async()=>{", "root.querySelectorAll('[data-copy-assignment]').forEach(button=>button.onclick=()=>assignmentPaidAction(button.dataset.copyAssignment)(async()=>{",'dashboard-copy-entitlement');
 code=once(code,'window.NafsSharing.open({...a,url,teacher:me},{paidAction,message});','window.NafsSharing.open({...a,url,teacher:me},{paidAction:assignmentPaidAction(a.id),message});','dashboard-copy-fallback-entitlement');
 code=once(code,"root.querySelectorAll('[data-share-assignment]').forEach(button=>button.onclick=()=>paidAction(async()=>{", "root.querySelectorAll('[data-share-assignment]').forEach(button=>button.onclick=()=>assignmentPaidAction(button.dataset.shareAssignment)(async()=>{",'dashboard-share-entitlement');
 code=once(code,'window.NafsSharing.open({...report.assignment,teacher:report.teacher},{paidAction,message});','window.NafsSharing.open({...report.assignment,teacher:report.teacher},{paidAction:assignmentPaidAction(report.assignment.id),message});','dashboard-share-delivery-entitlement');
 code=once(code,'function showRoster(r){',assignmentAction+'function showRoster(r){\n const paidAction=assignmentPaidAction(r.id);','roster-entitlement');
 code=once(code,'async function detail(id,version){','async function detail(id,version){const paidAction=assignmentPaidAction(id);','report-entitlement');
 code=once(code,'function copyButton(){const b=document.querySelector(\'#copyLink\');if(b)b.onclick=async()=>{const input=document.querySelector(\'#shareLink\');try{await navigator.clipboard.writeText(input.value);message(\'نُسخ رابط المجموعة.\');}catch{input.select();message(\'حددنا الرابط؛ انسخه من حقل الرابط.\');}};}','function copyButton(paidAction){const b=document.querySelector(\'#copyLink\'),input=document.querySelector(\'#shareLink\');if(b&&input)b.onclick=()=>paidAction(async()=>{if(!input.isConnected)return;try{await navigator.clipboard.writeText(input.value);if(input.isConnected)message(\'نُسخ رابط المجموعة.\');}catch{if(input.isConnected){input.select();message(\'حددنا الرابط؛ انسخه من حقل الرابط.\');}}});}','copy-entitlement');
 code=once(code,';copyButton();\n}', ';copyButton(paidAction);\n}', 'roster-copy-entitlement');
 code=once(code,';copyButton();const bindReport=', ';copyButton(paidAction);const bindReport=', 'report-copy-entitlement');
 code=once(code,'message,paidAction,showRoster});bindReport();', 'message,paidAction,showRoster});const reportOwnerId=me?.id;window.NafsReportAssistant?.mount({id:r.assignment.id,ownerId:reportOwnerId,report:r,current:()=>version===routeVersion&&me?.id===reportOwnerId,api,paidAction,message,showRoster});bindReport();', 'report-assistant-mount');
 code=once(code,"const outputOptions=()=>({html:window.NafsReport.render(r,document.querySelector('#studentReport').value,{escape,num,date,grades,subjects,modes,layout:document.querySelector('#reportLayout').value,forExport:true,generatedAt:Date.now()}),title:r.assignment.title,filename:'nafs-results.pdf',styles:['/classroom.css','/classroom-report.css','/classroom-visuals.css'],current:()=>version===routeVersion});","const outputOptions=()=>{const studentId=document.querySelector('#studentReport').value,layout=document.querySelector('#reportLayout').value;return {html:window.NafsReport.render(r,studentId,{escape,num,date,grades,subjects,modes,layout,forExport:true,generatedAt:Date.now()}),title:r.assignment.title,filename:'nafs-results.pdf',styles:['/classroom.css','/classroom-report.css','/classroom-visuals.css'],current:()=>version===routeVersion&&document.querySelector('#studentReport')?.value===studentId&&document.querySelector('#reportLayout')?.value===layout};};",'report-selection-snapshot');
 code=once(code,"try{await window.NafsExport.pdf({...outputOptions(),authorize:async()=>{let allowed=false;await paidAction(()=>{allowed=true;});return allowed;}});message('تم تجهيز ملف PDF للتنزيل.');}","try{const output=await window.NafsExport.pdf({...outputOptions(),authorize:async()=>{let allowed=false;await paidAction(()=>{allowed=true;});return allowed;}});if(output&&version===routeVersion)message('تم تجهيز ملف PDF للتنزيل.');}",'export-outcome');
 code=once(code,"نُسخ الرابط. يفتح الاختبار ويكتب اسمه؛ يكتب الطالب اسمه قبل التسليم.","نُسخ الرابط. يفتح الطالب الاختبار ويكتب اسمه قبل التسليم.",'copy-label');
 code=once(code,'async function route(){const version=++routeVersion;',`const teacherPageTitle=document.title;
const studentPageTitle='تكليف الطالب | نافس';
async function route(){const version=++routeVersion;document.title=teacherPageTitle;`,'route-title');
 code=once(code,'if(join){logout.hidden=true;','if(join){document.title=studentPageTitle;logout.hidden=true;','join-title');
 code=once(code,"if(hash==='#student'){try{","if(hash==='#student'){document.title=studentPageTitle;try{",'student-title');
 return code;
}

export function patchReportSkillActions(source) {
 const action = (readOnly) => `\${!(${readOnly})&&!studentId&&!r.assignment.archived&&s.affected>0?\`<button type="button" class="no-print report-skill-action" data-assistant-report-skill="\${e(s.key)}" aria-label="\${e('أعدّ متابعة لمهارة '+s.name)}">أعدّ متابعة لهذه المهارة</button>\`:''}`;
 const detailed=once(source,'<small>${e(s.group)} · ${n(s.questionCount)} سؤال</small></div><div>${bar',
  '<small>${e(s.group)} · ${n(s.questionCount)} سؤال</small>'+action('readOnly')+'</div><div>${bar','report-skill-action');
 return once(detailed,'<td>${clip(s.name,100)}</td><td><div class="summary-skill-bar">',
  '<td>${clip(s.name,100)}'+action('h.readOnly||h.forExport')+'</td><td><div class="summary-skill-bar">','summary-skill-action');
}
