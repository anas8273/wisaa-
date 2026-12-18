'use strict';
window.NafsSmart={orderedQuestionIds(form,values){
 const selected=[...new Set([...values].map(String))];let reviewed=[];
 try{const saved=JSON.parse(form?.dataset?.smartQuestionOrder||'[]');if(Array.isArray(saved))reviewed=saved.filter(id=>typeof id==='string'&&selected.includes(id));}catch{}
 return [...new Set([...reviewed,...selected])];
},applyReviewedDraft(form,{title,questionIds,activities=[]}){
 const questions=[...form.querySelectorAll('[name=question]')],activityInputs=[...form.querySelectorAll('[name=activity]')];
 const ids=new Set(questionIds),activityIds=new Set(activities.map(a=>a.id));
 if(!title.trim()||!ids.size||ids.size!==questionIds.length||ids.size>60||activityIds.size!==activities.length||activities.length>8||questionIds.some(id=>!questions.some(q=>q.value===id)))return false;
 if(activities.some(a=>{const select=form.querySelector('[data-activity-mode="'+a.id+'"]');return !activityInputs.some(input=>input.value===a.id)||!select||![...select.options].some(o=>o.value===a.mode);}))return false;
 form.querySelector('[name=title]').value=title.trim();form.dataset.smartQuestionOrder=JSON.stringify(questionIds);
 questions.forEach(q=>q.checked=ids.has(q.value));activityInputs.forEach(a=>a.checked=activityIds.has(a.value));
 activities.forEach(a=>form.querySelector('[data-activity-mode="'+a.id+'"]').value=a.mode);
 form.querySelector('#catalog').dispatchEvent(new Event('change',{bubbles:true}));form.dispatchEvent(new Event('input',{bubbles:true}));
 return true;
},mount({form,api,current,escape:e,num:n,message}){
 const panel=form.querySelector('#smartDraft');if(!panel)return;
 const modeNames={quiz:'اختبار تفاعلي',boxes:'افتح الصندوق',match:'مطابقة',cards:'بطاقات'};
 panel.innerHTML=`<details class="panel smart-panel"><summary>التعبئة الذكية · اختر الأسئلة بالهدف</summary><label class="field">ما الذي تريد إعداده؟<textarea id="smartPrompt" rows="2" maxlength="700" placeholder="مثال: جهّز تدريبًا متدرّجًا على مقارنة الأعداد، أو اترك الوصف فارغًا لتغطية المهارات."></textarea></label><div class="actions"><button type="button" data-smart-example="ابدأ بالمفاهيم الأساسية ثم انتقل إلى التطبيق خطوة بخطوة، مع التركيز على الفهم.">تدريب متدرّج</button><button type="button" data-smart-example="اختر أسئلة تكشف الأخطاء الشائعة وتساعدني في تحديد المهارات التي تحتاج متابعة.">كشف الفجوات</button><button type="button" data-smart-example="اختر أسئلة متنوعة تتطلب ربط المفاهيم والاستنتاج، دون تكرار الفكرة نفسها.">تطبيق وإثراء</button></div><div class="grid"><label class="field">عدد الأسئلة<input id="smartCount" type="number" min="1" max="60" value="5" step="1" inputmode="numeric"></label><label class="field">عدد الأنشطة<input id="smartActivityCount" type="number" min="0" max="8" value="0" step="1" inputmode="numeric"></label><label class="field">هدف التكليف<select id="smartGoal"><option value="balanced">تغطية متوازنة</option><option value="support">تدريب داعم</option><option value="extension">تطبيق وإثراء</option></select></label><label class="field">مستوى الأسئلة<select id="smartDifficulty"><option value="auto">مناسب للهدف</option><option value="foundation">تمهيدي</option><option value="application">تطبيقي</option><option value="challenge">متقدم</option></select></label></div><button id="smartSuggest" type="button" class="primary" disabled>تعبئة بمساعدة الذكاء الاصطناعي</button><p id="smartQuota" class="report-note" role="status">جارٍ التحقق من المساعد…</p><div id="smartDraftResult" aria-live="polite"></div></details>`;
 const button=panel.querySelector('#smartSuggest'),output=panel.querySelector('#smartDraftResult'),quota=panel.querySelector('#smartQuota'),prompt=panel.querySelector('#smartPrompt');let available=false,serial=0,working=false;
 const context=()=>({grade:form.querySelector('#grade').value,subject:form.querySelector('#subject').value,kind:form.querySelector('[name=kind]').value,skill:form.querySelector('#skillFilter')?.value||'',count:Number(panel.querySelector('#smartCount').value),activityCount:Number(panel.querySelector('#smartActivityCount')?.value||0),goal:panel.querySelector('#smartGoal').value,difficulty:panel.querySelector('#smartDifficulty').value,prompt:prompt.value.trim()});
 const invalidate=()=>{serial++;working=false;output.textContent='';button.disabled=!available;};
 form.addEventListener('change',event=>{if(event.target.matches('#grade,#subject,#skillFilter,[name=kind],#smartCount,#smartActivityCount,#smartGoal,#smartDifficulty'))invalidate();});
 prompt.addEventListener('input',invalidate);panel.querySelector('#smartCount').addEventListener('input',invalidate);panel.querySelector('#smartActivityCount')?.addEventListener('input',invalidate);
 panel.querySelectorAll('[data-smart-example]').forEach(choice=>choice.onclick=()=>{prompt.value=choice.dataset.smartExample;invalidate();prompt.focus();});
 const status=async()=>{try{const state=await api('/ai/status');if(!current())return;available=state.available;quota.textContent=state.available?'المتبقي اليوم: '+n(state.remaining)+' من '+n(state.dailyLimit)+' طلبات.':'تعذّر الاتصال بالمساعد الآن. يمكنك اختيار الأسئلة يدويًا أو المحاولة لاحقًا.';if(state.sharedLimitReached)quota.textContent='الاقتراحات المحفوظة متاحة؛ بلغ التوليد حد اليوم.';button.disabled=!available||working;}catch(error){if(current())quota.textContent=error.message;}};
 status();
 button.onclick=async()=>{
  if(!form.querySelector('#catalog [name=question]')){message('انتظر اكتمال تحميل أسئلة المسار.');return;}
  const input=context();if(!Number.isInteger(input.count)||input.count<1||input.count>60||!Number.isInteger(input.activityCount)||input.activityCount<0||input.activityCount>8){message('حدد من ١ إلى ٦٠ سؤالًا، ومن صفر إلى ٨ أنشطة.');return;}
  if(/<!--|<!doctype\b|<\/?[A-Za-z][^>]*>|https?:|www\.|[\w.+-]+@[\w.-]+\.[A-Za-z]{2}|(?:[0-9٠-٩][\s()+-]*){8,}/i.test(input.prompt)){message('اكتب الهدف التعليمي دون روابط أو بيانات شخصية.');return;}
  const version=++serial;working=true;button.disabled=true;output.textContent='يقرأ الذكاء الاصطناعي الأسئلة المتاحة ويختار الأنسب لهدفك…';
  try{
   const result=await api('/ai/plan',{method:'POST',data:input});if(!current()||version!==serial||JSON.stringify(input)!==JSON.stringify(context()))return;
   const activities=result.reviewActivities||[];
   output.innerHTML=`<div class="smart-draft"><label class="field">عنوان التكليف<input id="smartDraftTitle" maxlength="140" value="${e(result.output.title)}"></label><p>${e(result.output.objective)}</p><details><summary>خطوات التنفيذ</summary><ol>${result.output.steps.map(step=>'<li>'+e(step)+'</li>').join('')}</ol></details><p class="notice">${e(result.output.coverageNote||'')}</p><h3>الأسئلة · ${n(result.selectedCount)}</h3><div>${(result.reviewQuestions||[]).map((q,i)=>`<article class="smart-question"><label class="choice"><input type="checkbox" data-smart-question value="${e(q.id)}" checked><span><b>${n(i+1)}. ${e(q.question)}</b><small>${e(q.skill)}</small></span></label>${window.NafsVisuals?.render(q.stimulus)||''}<details><summary>سبب الاختيار والإجابة</summary><p>${e(q.reason||'')}</p>${q.passage?'<p><b>'+e(q.passage.title)+'</b></p><p>'+e(q.passage.body)+'</p>':''}<ol>${(q.options||[]).map((option,index)=>'<li>'+e(option)+(index===q.correct?' <b>✓</b>':'')+'</li>').join('')}</ol><p>${e(q.explanation||'')}</p></details></article>`).join('')}</div>${result.selectedCount<input.count?'<p class="notice">المتاح المطابق أقل من العدد المطلوب؛ يمكنك توسيع نطاق المهارات.</p>':''}${input.activityCount?'<h3>الأنشطة · '+n(activities.length)+'</h3>'+activities.map(a=>'<article class="smart-question"><label class="choice"><input type="checkbox" data-smart-activity value="'+e(a.id)+'" checked><span><b>'+e(a.title)+'</b><small>'+e(modeNames[a.mode]||a.mode)+' · '+n((a.questionIds||[]).length)+' أسئلة</small></span></label><p class="report-note">'+e(a.reason)+'</p></article>').join('')+(activities.length<input.activityCount?'<p class="report-note">لم يُضف نشاط لا يطابق الأسئلة المطلوبة.</p>':''):''}<p id="smartSelectionStatus" role="status"></p><p class="report-note">يُطبّق العنوان والأسئلة والأنشطة المحددة. أكمل المجموعة والموعد في النموذج.</p><button id="applySmartDraft" type="button" class="primary" ${result.selectedCount?'':'disabled'}>تطبيق الاختيارات على التكليف</button></div>`;
   const apply=output.querySelector('#applySmartDraft'),title=output.querySelector('#smartDraftTitle');
   const selected=()=>[...output.querySelectorAll('[data-smart-question]:checked')].map(q=>q.value);
   const selectedActivities=()=>[...output.querySelectorAll('[data-smart-activity]:checked')].map(a=>activities.find(item=>item.id===a.value)).filter(Boolean);
   const selectionStatus=()=>{const count=selected().length;output.querySelector('#smartSelectionStatus').textContent='المحدد: '+n(count)+' سؤالًا · '+n(selectedActivities().length)+' أنشطة.';apply.disabled=!count||!title.value.trim();};
   output.querySelectorAll('[data-smart-question],[data-smart-activity]').forEach(q=>q.onchange=selectionStatus);title.oninput=selectionStatus;selectionStatus();
   apply.onclick=()=>{
    if(!current()||version!==serial||JSON.stringify(input)!==JSON.stringify(context())){invalidate();return;}
    // Recheck the full reviewed activity after manual question deselection.
    // A specific request must not add neighbouring questions through an activity.
    const ids=selected(),acts=selectedActivities(),selectedIds=new Set(ids);
    if(input.prompt&&acts.some(a=>(a.questionIds||[]).some(id=>!selectedIds.has(id)))){message('أبقِ أسئلة النشاط المحدد أو ألغِ تحديد النشاط قبل التطبيق.');return;}
    if(!window.NafsSmart.applyReviewedDraft(form,{title:title.value,questionIds:ids,activities:acts})){message('تغيّرت خيارات المسار. اطلب مسودة جديدة.');invalidate();return;}
    apply.disabled=true;message('طُبّقت الاختيارات. أكمل المجموعة والموعد ثم أنشئ الرابط.');
   };
  }catch(error){if(current()&&version===serial)output.textContent=error.message;}
  finally{if(current()&&version===serial){working=false;button.disabled=!available;status();}}
 };
}};
