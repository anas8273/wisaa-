// Use the pinned assistant's catalog and reviewed draft renderer while keeping
// generation, review, and applying to the teacher's form separate actions.
function once(source,before,after,label){
 if(source.split(before).length!==2)throw Error('smart_assistant_'+label+'_changed');
 return source.replace(before,()=>after);
}

export function patchSmartAssistantClient(source){
 if(source.includes('smartStatusRetry'))throw Error('smart_assistant_already_patched');
 let code=source;
 const countFields='<label class="field">عدد الأسئلة<input id="smartCount" type="number" min="1" max="60" value="5" step="1" inputmode="numeric"></label><label class="field">عدد الأنشطة<input id="smartActivityCount" type="number" min="0" max="8" value="0" step="1" inputmode="numeric"></label>';
 code=once(code,'<div class="grid">'+countFields,'<div class="grid">','draft_count_fields');
 code=once(code,
  '<details class="panel smart-panel"><summary>التعبئة الذكية · اختر الأسئلة بالهدف</summary>',
  '<details class="panel smart-panel" open><summary>مساعد إعداد التكليف</summary><p class="nu-smart-intro">يقترح المساعد عنوانًا ويختار أسئلة وأنشطة من البنك وفق هدفك.</p>',
  'draft_heading');
 code=once(code,
  '<label class="field">ما الذي تريد إعداده؟<textarea id="smartPrompt" rows="2" maxlength="700" placeholder="مثال: جهّز تدريبًا متدرّجًا على مقارنة الأعداد، أو اترك الوصف فارغًا لتغطية المهارات."></textarea></label><div class="actions">',
  '<label class="field">الهدف التعليمي (اختياري)<textarea id="smartPrompt" rows="2" maxlength="700" aria-describedby="smartPrivacy" placeholder="تدريب متدرّج على مقارنة الأعداد حتى ١٠٠٠"></textarea></label><p id="smartPrivacy" class="report-note">اترك الهدف فارغًا لتغطية مهارات المسار. تجنّب إدخال بيانات الطلاب.</p><div class="grid smart-counts">'+countFields.replace('عدد الأنشطة','عدد الأنشطة (اختياري)')+'</div><details class="smart-options"><summary>خيارات إضافية</summary><div class="actions">',
  'draft_options');
 code=once(code,
  '<button id="smartSuggest" type="button" class="primary" disabled>تعبئة بمساعدة الذكاء الاصطناعي</button><p id="smartQuota"',
  '</details><button id="smartSuggest" type="button" class="primary" aria-describedby="smartQuota" disabled>جهّز مسودة</button> <button id="smartStatusRetry" type="button" aria-describedby="smartQuota" disabled hidden>أعد التحقق</button><p id="smartQuota"',
  'markup');
 code=once(code,
  "prompt=panel.querySelector('#smartPrompt');let available=false,serial=0,working=false;",
  "prompt=panel.querySelector('#smartPrompt'),retry=panel.querySelector('#smartStatusRetry');let available=false,serial=0,working=false,checking=false,applying=false,teacherId='';\n const refreshSmartControls=()=>{button.disabled=!available||working||checking||applying;button.setAttribute('aria-busy',String(working));retry.disabled=working||checking||applying;retry.hidden=available||checking;retry.setAttribute('aria-busy',String(checking));};",
  'state');
 code=once(code,
  "const invalidate=()=>{serial++;working=false;output.textContent='';button.disabled=!available;};",
  "const invalidate=()=>{serial++;output.textContent='';refreshSmartControls();};",
  'invalidate');
 const statusStart=' const status=async()=>{';
 const statusEnd='\n status();';
 if(code.split(statusStart).length!==2||code.split(statusEnd).length!==2)throw Error('smart_assistant_status_changed');
 const from=code.indexOf(statusStart),to=code.indexOf(statusEnd,from);
 if(to<from||!code.slice(from,to).includes("api('/ai/status')"))throw Error('smart_assistant_status_changed');
 code=code.slice(0,from)+` const readSmartStatus=async()=>{
  const state=await api('/ai/status');
  if(!state||typeof state.available!=='boolean'||state.available&&(!/^[a-f0-9]{32}$/.test(state.teacherId)||!Number.isInteger(state.remaining)||state.remaining<0||!Number.isInteger(state.dailyLimit)||state.dailyLimit<0||state.remaining>state.dailyLimit))throw Error('invalid_assistant_status');
  return state;
 };
 const updateSmartStatus=state=>{
  const nextTeacher=state.available?state.teacherId:'';
  if(teacherId&&teacherId!==nextTeacher)invalidate();
  teacherId=nextTeacher;
  available=state.available;
  if(!available){
   const statuses={
    subscription_required:'يتاح هذا المساعد للمعلم باشتراك سارٍ. يمكنك اختيار الأسئلة يدويًا.',
    service_not_configured:'مساعد الذكاء الاصطناعي غير مفعّل في هذه النسخة حاليًا. يمكنك إعداد التكليف يدويًا.',
   };
   quota.textContent=Object.hasOwn(statuses,state.unavailableReason)?statuses[state.unavailableReason]:'المساعد غير متاح لهذا الحساب حاليًا. يمكنك إعداد التكليف يدويًا أو إعادة التحقق.';
  }else if(state.sharedLimitReached||state.remaining===0)quota.textContent='بلغ التوليد حد اليوم. قد يتوفر اقتراح محفوظ مطابق، ويمكنك أيضًا اختيار الأسئلة يدويًا.';
  else quota.textContent='المتبقي اليوم: '+n(state.remaining)+' من '+n(state.dailyLimit)+' طلبات.';
 };
 const smartErrorText=error=>error?.code==='login_required'||error?.code==='csrf_rejected'
  ?'انتهت جلسة المعلم. سجّل الدخول مجددًا، ثم أعد التحقق من المساعد.'
  :error?.code==='subscription_required'
   ?'يتاح هذا المساعد للمعلم باشتراك سارٍ. يمكنك اختيار الأسئلة يدويًا.'
   :'تعذّر التحقق من المساعد الآن. أعد المحاولة أو تابع اختيار الأسئلة يدويًا.';
 const status=async()=>{
  if(!current()||checking||working||applying)return;
  checking=true;refreshSmartControls();quota.textContent='جارٍ التحقق من المساعد…';
  try{
   const state=await readSmartStatus();
   if(current())updateSmartStatus(state);
  }catch(error){
   if(!current())return;
   available=false;
   if(['login_required','csrf_rejected','subscription_required'].includes(error?.code)){teacherId='';invalidate();}
   quota.textContent=smartErrorText(error);
  }finally{checking=false;if(current())refreshSmartControls();}
 };
 retry.onclick=status;`+code.slice(to);
 code=once(code,
  ' button.onclick=async()=>{',
  ' button.onclick=async()=>{\n  if(!current()||working||checking||applying||!available)return;',
  'suggest_guard');
 code=once(code,
  'const version=++serial;working=true;button.disabled=true;',
  'const version=++serial,requestTeacher=teacherId;working=true;refreshSmartControls();',
  'suggest_pending');
 code=once(code,
  'يقرأ الذكاء الاصطناعي الأسئلة المتاحة ويختار الأنسب لهدفك…',
  'جارٍ إعداد المسودة من بنك الأسئلة…',
  'generation_message');
 code=once(code,
  "   const activities=result.reviewActivities||[];",
  "   const verified=await readSmartStatus();\n   if(!current()||version!==serial)return;\n   updateSmartStatus(verified);\n   if(!verified.available||verified.teacherId!==requestTeacher){invalidate();return;}\n   const activities=result.reviewActivities||[];",
  'verify_generated_draft_scope');
 const reviewControls='<p id="smartSelectionStatus" role="status"></p><p class="report-note">راجع العنوان والاختيارات قبل تعبئة التكليف.</p><p id="smartApplyStatus" role="status" class="report-note"></p><button id="applySmartDraft" type="button" class="primary" ${result.selectedCount?\'\':\'disabled\'}>تعبئة التكليف من المسودة</button>';
 code=once(code,
  '<div class="smart-draft"><label class="field">عنوان التكليف',
  '<div class="smart-draft"><h3 id="smartReviewHeading" tabindex="-1">راجع المسودة</h3><label class="field">عنوان المسودة',
  'review_heading');
 code=once(code,
  '<p id="smartSelectionStatus" role="status"></p><p class="report-note">يُطبّق العنوان والأسئلة والأنشطة المحددة. أكمل المجموعة والموعد في النموذج.</p><button id="applySmartDraft" type="button" class="primary" ${result.selectedCount?\'\':\'disabled\'}>تطبيق الاختيارات على التكليف</button>',
  '',
  'remove_old_apply_position');
 code=once(code,'<h3>الأسئلة · ${n(result.selectedCount)}</h3>',reviewControls+'<h3>الأسئلة · ${n(result.selectedCount)}</h3>','review_actions');
 code=once(code,'لم يُضف نشاط لا يطابق الأسئلة المطلوبة.','الأنشطة المطابقة أقل من العدد المطلوب. يمكنك توسيع نطاق المهارات.','activity_shortage');
 code=once(code,
  "const selectionStatus=()=>{const count=selected().length;output.querySelector('#smartSelectionStatus').textContent='المحدد: '+n(count)+' سؤالًا · '+n(selectedActivities().length)+' أنشطة.';apply.disabled=!count||!title.value.trim();};",
  "let confirmedFields='';\n   const applyStatus=output.querySelector('#smartApplyStatus');\n   const selectionStatus=()=>{const count=selected().length;output.querySelector('#smartSelectionStatus').textContent='الأسئلة المحددة '+n(count)+' · الأنشطة المحددة '+n(selectedActivities().length);applyStatus.textContent='';apply.textContent='تعبئة التكليف من المسودة';confirmedFields='';apply.disabled=applying||!count||!title.value.trim();};",
  'review_selection');
 code=once(code,
  'title.oninput=selectionStatus;selectionStatus();',
  "title.oninput=selectionStatus;selectionStatus();\n   const {activeElement,body}=panel.ownerDocument;\n   if(activeElement===button||activeElement===body)output.querySelector('#smartReviewHeading').focus();",
  'review_focus');
 const applyFrom=code.indexOf('   apply.onclick=()=>{');
 const applyEnd=code.indexOf('\n  }catch(error)',applyFrom);
 if(applyFrom<0||applyEnd<0||!code.slice(applyFrom,applyEnd).includes('NafsSmart.applyReviewedDraft'))throw Error('smart_assistant_apply_changed');
 code=code.slice(0,applyFrom)+`   function formSelection(){
    const title=form.querySelector('[name=title]').value.trim();
    const questions=window.NafsSmart.orderedQuestionIds(form,[...form.querySelectorAll('[name=question]:checked')].map(question=>question.value));
    const activities=[...form.querySelectorAll('[name=activity]:checked')].map(activity=>({id:activity.value,mode:form.querySelector('[data-activity-mode="'+activity.value+'"]')?.value}));
    return {title,questions,activities};
   }
   apply.onclick=async()=>{
    if(applying||!current())return;
    const stillCurrent=()=>current()&&version===serial&&JSON.stringify(input)===JSON.stringify(context());
    if(!stillCurrent()){invalidate();return;}
    const ids=selected(),acts=selectedActivities(),selectedIds=new Set(ids),nextTitle=title.value.trim();
    if(!ids.length||!nextTitle)return;
    if(input.prompt&&acts.some(a=>(a.questionIds||[]).some(id=>!selectedIds.has(id)))){applyStatus.textContent='أبقِ أسئلة النشاط المحدد أو ألغِ تحديده قبل التطبيق.';return;}
    const existing=formSelection();
    const hasTitleChange=existing.title&&existing.title!==nextTitle;
    const hasQuestionChange=existing.questions.length&&JSON.stringify(existing.questions)!==JSON.stringify(ids);
    const hasActivityChange=existing.activities.length&&JSON.stringify(existing.activities)!==JSON.stringify(acts.map(({id,mode})=>({id,mode})));
    const fields=JSON.stringify(existing);
    if((hasTitleChange||hasQuestionChange||hasActivityChange)&&fields!==confirmedFields){
     confirmedFields=fields;
     applyStatus.textContent='ستستبدل المسودة العنوان أو الاختيارات الموجودة. أكّد الاستبدال لتعبئة النموذج.';
     apply.textContent='تأكيد استبدال الحقول';
     return;
    }
    const reviewed=JSON.stringify({title:nextTitle,ids,acts});
    applying=true;apply.disabled=true;refreshSmartControls();
    applyStatus.textContent='جارٍ التحقق من اشتراكك…';
    try{
     const verified=await readSmartStatus();
     if(!stillCurrent())return;
     updateSmartStatus(verified);
     if(!verified.available||verified.teacherId!==requestTeacher){invalidate();message('تغيّر الحساب أو حالة الاشتراك. تحقّق من حسابك ثم أعد إعداد المسودة.');return;}
     if(fields!==JSON.stringify(formSelection())||reviewed!==JSON.stringify({title:title.value.trim(),ids:selected(),acts:selectedActivities()})){
      selectionStatus();applyStatus.textContent='تغيّر النموذج أو المسودة أثناء التحقق. راجع الحقول وحاول مجددًا.';return;
     }
     if(!window.NafsSmart.applyReviewedDraft(form,{title:nextTitle,questionIds:ids,activities:acts})){message('تغيّرت خيارات المسار. اطلب مسودة جديدة.');invalidate();return;}
     const applied=formSelection();
     applyStatus.textContent='تمت تعبئة العنوان. الأسئلة المحددة '+n(applied.questions.length)+' · الأنشطة المحددة '+n(applied.activities.length);
     apply.textContent='تمت تعبئة النموذج';
    }catch(error){
     if(!stillCurrent())return;
     if(['login_required','csrf_rejected','subscription_required'].includes(error?.code)){available=false;teacherId='';invalidate();message(smartErrorText(error));return;}
     applyStatus.textContent=smartErrorText(error);
    }finally{
     applying=false;
     if(current())refreshSmartControls();
     if(stillCurrent())apply.disabled=apply.textContent==='تمت تعبئة النموذج'||!selected().length||!title.value.trim();
    }
   };`+code.slice(applyEnd);
 code=once(code,
  '  }catch(error){if(current()&&version===serial)output.textContent=error.message;}',
  "  }catch(error){if(current()&&version===serial){const accessError=['login_required','csrf_rejected','subscription_required'].includes(error?.code);if(accessError){available=false;teacherId='';}const known=['ai_daily_limit','ai_busy','ai_attempt_limit','request_timeout'].includes(error?.code);output.textContent=accessError?smartErrorText(error):known?error.message:'تعذّر إعداد المسودة الآن. يمكنك المحاولة مجددًا أو إعداد التكليف يدويًا.';}}",
  'generation_error');
 code=once(code,
  'finally{if(current()&&version===serial){working=false;button.disabled=!available;status();}}',
  'finally{working=false;if(current()){refreshSmartControls();status();}}',
  'suggest_finished');
 return code;
}
