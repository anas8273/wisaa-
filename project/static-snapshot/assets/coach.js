'use strict';
(() => {
 const area=$('#learningArea');let status={available:false},statusState='loading',statusRequestId=0,selected=null,mode='explain',result=null,busy=false,requestId=0,controller=null,messageDraft='',authenticationExpired=false;
 const availabilityLabels={loading:'جارٍ التحقق من الخدمة',ready:'التدريب الإضافي متاح',authentication:'الشرح متاح دون حساب',unavailable:'الشرح المراجع متاح',error:'تعذّر التحقق من الخدمة'};
 function updateGenerateButton(){const button=$('#generateCoach');if(!button)return;button.disabled=statusState!=='ready'||busy;button.innerHTML=icon('spark')+(busy?'جارٍ إعداد المحتوى…':mode==='explain'?'اطلب شرحًا آخر':'ولّد سؤالين للتدريب');}
 function cancel(){requestId++;controller?.abort();controller=null;busy=false;if(view==='coach')updateGenerateButton();}
 const num=s=>window.nafsLearning.numberSpan(s);
 function context(){return window.nafsLearning.context();}
 function rows(){const c=context();return c.bank.questions.filter(q=>q.grade===c.grade&&q.subject===c.subject);}
 function source(){return selected&&context().bank.questions.find(q=>q.id===selected)||rows()[0];}
 function reviewedResult(q){return {reviewed:true,questionId:q.id,assistance:true,fromSourceFile:q.reviewedPdf===true,output:{title:'لنراجع الفكرة',explanation:q.explanation,steps:[q.hint,`الإجابة الصحيحة: ${q.options[q.correct]}`].filter(Boolean),questions:[]}};}
 function recordShownAssistance(){if(view==='coach'&&result?.assistance&&!result.error)window.nafsActivities?.markAssistance?.([result.questionId]);}
 function serviceMarkup(){
  if(statusState==='unavailable')return '<b>الشرح المراجع متاح للجميع.</b><p>التعبئة الذكية للتكليفات وخطة متابعة النتائج متاحتان داخل لوحة المعلم بعد تفعيل الاشتراك.</p><a class="button light" href="/classroom#new">فتح أدوات المعلم الذكية</a>';

  if(statusState==='ready')return '<p class="source-line">يُرسل السؤال والمهارة وطلبك إلى خدمة التوليد. لا تُرسل الملاحظات أو أسماء المدرسة. الحد اليومي ١٢ طلبًا لكل مستخدم.</p>';
  if(statusState==='authentication'){const path=window.nafsSession?.coachSignInPath;return `<b>الشرح المراجع والتدريبات متاحة الآن دون تسجيل الدخول.</b><p>لتطلب محتوى إضافيًا بالذكاء الاصطناعي، سجّل الدخول إلى حسابك اختياريًا.</p>${path?`<a class="button light" href="${esc(path)}" target="_top">تسجيل الدخول للتدريب الإضافي</a>`:''}`;}
  const message=statusState==='loading'?'نتحقق من توفر الشرح والتدريب الإضافي…':statusState==='error'?'تعذّر التحقق من الخدمة. أعد المحاولة عند توفر الاتصال.':'الشرح والتدريب المولّد غير متاحين حاليًا.';
  return `<b>${message}</b><p>يمكنك استخدام الشرح المراجع الآن.</p>${statusState==='loading'?'':'<button class="text-button" type="button" data-coach-status-retry>إعادة التحقق '+icon('refresh')+'</button>'}`;
 }
 function updateServiceUI(){
  const badge=$('#coachAvailability'),panel=$('#coachServiceStatus');
  if(badge){badge.textContent=availabilityLabels[statusState];badge.setAttribute('data-state',statusState);}
  if(panel){panel.setAttribute('data-state',statusState);panel.innerHTML=serviceMarkup();}
  updateGenerateButton();
 }
 async function checkService(){
  const id=++statusRequestId;statusState='loading';status={available:false};if(view==='coach')updateServiceUI();
  try{const response=await fetch('/api/ai/status',{signal:AbortSignal.timeout(10000)});if(!response.ok)throw Error();const next=await response.json();if(typeof next?.available!=='boolean')throw Error();if(id!==statusRequestId)return;status=next;statusState=next.available?window.nafsSession?.authenticated&&!authenticationExpired?'ready':'authentication':'unavailable';}
  catch{if(id!==statusRequestId)return;status={available:false};statusState='error';}
  finally{if(id===statusRequestId&&view==='coach')updateServiceUI();}
 }
 function resultHtml(){
  if(!result)return '';
  if(result.error)return `<div class="coach-error" role="alert">${esc(result.error)}</div>`;
  const o=result.output;
  return `<section class="coach-result" aria-live="polite"><div class="coach-result-top"><span class="eyebrow dark">${result.reviewed?'شرح من البنك المراجع':'محتوى مولّد داخل الموقع'}</span><span class="status-dot">${result.reviewed?'مرجع محفوظ':'راجع الفكرة مع معلمك'}</span></div><h2>${esc(o.title)}</h2><p>${num(o.explanation)}</p>${o.steps?.length?`<ol class="coach-steps">${o.steps.map(s=>`<li>${num(s)}</li>`).join('')}</ol>`:''}${o.questions?.map((q,i)=>`<form class="generated-question" data-generated-index="${i}"><fieldset><legend>${num(q.question)}</legend>${q.options.map((s,j)=>`<label><input type="radio" name="generated" value="${j}" required><span>${num(s)}</span></label>`).join('')}</fieldset><button class="button light" type="submit">تحقق من فهمك</button><div class="generated-feedback" role="status" hidden></div></form>`).join('')||''}<p class="source-line">${result.reviewed?result.fromSourceFile?'صياغة رقمية مراجعة من ملف الدعم المدرسي.':'شرح لمحتوى تدريبي أعدته المنصة.':'تم فحص البنية ومراجعة الحل آليًا؛ يُستخدم للتدريب مع مراجعة المعلم، ولا يدخل في مؤشرات البنك المراجع.'}</p></section>`;
 }
 function draw(){
  const c=context(),q=source();if(!q)return;
  const fixed=q.grade!==c.grade||q.subject!==c.subject,origin=window.nafsLearning.coachReturn?.();
  area.innerHTML=`${origin?`<div class="coach-return-bar"><button class="text-button" data-coach-return>${icon('chevron')}${esc(origin.label)}</button><span>${grades[origin.grade]} · ${subjects[origin.subject]}</span></div>`:''}
   <div class="learn-heading"><div><span class="eyebrow dark">افهم الفكرة من أكثر من زاوية</span><h1>شرح أقرب. وتدريب في مكانه.</h1><p>اختر الصف والمادة والسؤال، ثم افتح شرحه المراجع لفهم طريقة الحل.</p></div><span class="ai-state" id="coachAvailability" data-state="${statusState}">${availabilityLabels[statusState]}</span></div>
   ${window.nafsLearning.gradePicker()}${window.nafsLearning.subjectPicker()}
   <div class="coach-page-grid"><section class="coach-workspace"><div class="coach-task-tabs" role="group" aria-label="نوع المساعدة"><button data-coach-mode="explain" aria-pressed="${mode==='explain'}" class="${mode==='explain'?'selected':''}">${icon('book')}افهم السؤال</button><button data-coach-mode="generate" aria-pressed="${mode==='generate'}" class="${mode==='generate'?'selected':''}">${icon('spark')}تدريب جديد</button></div>
   <div class="coach-form"><label for="coachQuestion">اختر السؤال ${fixed?`<small>· ${grades[q.grade]} · ${subjects[q.subject]}</small>`:''}</label><select id="coachQuestion">${(fixed?[q,...rows()]:rows()).map(x=>`<option value="${x.id}" ${x.id===q.id?'selected':''}>${esc(x.question.slice(0,125))}</option>`).join('')}</select></div>
   <div class="coach-source"><span class="subject-tag ${q.subject}">${subjects[q.subject]} · ${esc(q.skill)}</span><h2>${num(q.question)}</h2>${window.NafsQuestionVisuals?.render(q)||''}<p class="source-line">${q.reviewedPdf&&Number.isInteger(q.sourcePage)?'ملف نافس الشامل · صفحة '+ar(q.sourcePage):'محتوى تدريبي أعدته المنصة'}</p></div>
   <div id="coachOutput">${resultHtml()}</div>
   <form id="coachForm" class="coach-form"><label for="coachMessage">ما الذي تريد التركيز عليه في الطلب الإضافي؟ <small>(اختياري)</small></label><textarea id="coachMessage" maxlength="500" rows="3" placeholder="مثل: اشرح بخطوات أقصر، أو أعطني مثالًا من الحياة اليومية.">${esc(messageDraft)}</textarea><div class="coach-actions"><button class="button primary" type="button" data-reviewed-explanation>افتح الشرح المراجع</button><button class="button light" id="generateCoach" type="submit" ${statusState!=='ready'||busy?'disabled':''}>${icon('spark')}${busy?'جارٍ إعداد المحتوى…':mode==='explain'?'اطلب شرحًا آخر':'ولّد سؤالين للتدريب'}</button></div><div class="coach-service-status" id="coachServiceStatus" data-state="${statusState}" role="status">${serviceMarkup()}</div></form></section>
   <aside class="coach-side">${window.nafsVideos?.contextMarkup('question',q.id)||''}<div class="coach-side-art" aria-hidden="true">${icon('spark')}</div><span class="eyebrow dark">ابدأ من الفهم</span><h2>اسأل عن الطريقة.</h2><p>الشرح الجيد يوضح لماذا تصل الخطوات إلى الإجابة.</p><ul><li>اطلب تبسيط خطوة واحدة.</li><li>ابحث عن الدليل في نص القراءة.</li><li>جرّب مثالًا ثم فسّر اختيارك.</li></ul>${resources.some(resource=>resource.id===q.resource)?`<button class="text-button" data-coach-resource="${q.resource}">افتح المرجع ${icon('file')}</button>`:''}<hr><h3>المحتوى المراجع والمولّد</h3><p>تُحسب المتابعة من أسئلة البنك المحددة. يبقى التدريب المولّد إضافيًا ولا يُستخدم في مؤشرات التقدم.</p></aside></div>
   <section class="panel" id="userGuide"><h2>طريقة الاستخدام</h2><p>اختر الصف والمادة، ثم السؤال، وافتح شرحه المراجع. للمعلم: افتح لوحة المعلم لاقتراح مسودة تكليف وخطة متابعة بالذكاء الاصطناعي.</p></section>`;
  $('#coachQuestion').onchange=e=>{cancel();selected=e.target.value;result=null;draw();};
  $('#coachMessage').oninput=e=>{messageDraft=e.target.value;};
  $('#coachForm').onsubmit=generate;
  recordShownAssistance();
 }
 window.renderNafsCoach=({q}={})=>{if(busy)cancel();if(q){if(selected!==q.id)messageDraft='';selected=q.id;mode='explain';result=reviewedResult(q);}else if(selected&&!rows().some(x=>x.id===selected)){selected=null;result=null;messageDraft='';}draw();};
 async function generate(e){
  e.preventDefault();if(busy||statusState!=='ready')return;const q=source(),id=++requestId,message=$('#coachMessage').value;messageDraft=message;
  controller=new AbortController();busy=true;$('#generateCoach').disabled=true;$('#generateCoach').textContent='جارٍ إعداد المحتوى…';$('#coachOutput').innerHTML='<div class="coach-loading" role="status">نعدّ شرحًا مرتبطًا بالمهارة ونراجع خطواته…</div>';
  try{const r=await fetch('/api/ai/generate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode,qid:q.id,grade:q.grade,subject:q.subject,message}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(65000)])}),body=await r.json();if(r.status===401){authenticationExpired=true;statusState='authentication';if(view==='coach')updateServiceUI();}if(!r.ok)throw Error(({daily_limit:'بلغت الحد اليومي. يمكنك متابعة الشرح المراجع والتدريبات المحفوظة.',generation_not_configured:'خدمة التوليد بانتظار التفعيل.',authentication_required:'انتهت الجلسة. سجّل الدخول من الرابط أعلاه لاستخدام التدريب الإضافي، أو تابع الشرح المراجع.',verification_failed:'تعذّر اعتماد المحتوى المولّد. أعد المحاولة أو استخدم الشرح المراجع.'})[body.error]||'تعذّر التوليد الآن. حاول مرة أخرى.');if(id!==requestId)return;result={output:body.output,reviewed:false,questionId:q.id,assistance:true};}
  catch(err){if(id===requestId)result={error:err.name==='TimeoutError'?'استغرق التوليد وقتًا أطول من المتوقع. أعد المحاولة.':err.message};}
  finally{if(id===requestId){busy=false;controller=null;if(view==='coach'){$('#coachOutput').innerHTML=resultHtml();recordShownAssistance();updateGenerateButton();}}}
 }
 area.addEventListener('click',e=>{
  const m=e.target.closest('[data-coach-mode]');if(m){cancel();mode=m.dataset.coachMode;result=null;draw();return;}
  if(e.target.closest('[data-coach-return]')){cancel();window.nafsLearning.returnFromCoach?.();return;}
  if(e.target.closest('[data-coach-status-retry]')){checkService();return;}
  if(e.target.closest('[data-reviewed-explanation]')){const q=source();cancel();result=reviewedResult(q);$('#coachOutput').innerHTML=resultHtml();recordShownAssistance();window.nafsUI?.focus($('#coachOutput h2'));return;}
  const r=e.target.closest('[data-coach-resource]');if(r)openResource(r.dataset.coachResource);
 });
 area.addEventListener('submit',e=>{const f=e.target.closest('[data-generated-index]');if(!f)return;e.preventDefault();const q=result?.output?.questions?.[Number(f.dataset.generatedIndex)],v=f.querySelector('input:checked');if(!q||!v)return;const target=f.querySelector('.generated-feedback');target.hidden=false;target.innerHTML=`<b>${Number(v.value)===q.correct?'إجابة صحيحة.':'لنراجع الحل.'}</b><p>الإجابة الصحيحة: ${num(q.options[q.correct])}</p><p>${num(q.explanation)}</p>`;f.querySelectorAll('input,button').forEach(x=>x.disabled=true);});
 checkService();
})();
