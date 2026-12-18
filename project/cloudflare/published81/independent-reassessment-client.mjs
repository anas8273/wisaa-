import {weeklyRemediationRuntime} from './weekly-remediation-summary.mjs';

export function patchIndependentReassessmentClient(source){
 let code=source;function replace(before,after,label){if(code.split(before).length!==2)throw Error('independent_client_changed:'+label);code=code.replace(before,()=>after);}
 replace('let previousDefault=title.value;','let previousDefault=title.value,checkPlan=null,checkSerial=0;const checkPreview=document.createElement("div");checkPreview.className="report-note";checkPreview.setAttribute("data-rem-check-preview","");const checkRefresh=document.createElement("button");checkRefresh.type="button";checkRefresh.textContent="تحديث أسئلة القياس";checkRefresh.hidden=true;form.querySelector("[data-rem-stage-note]").after(checkRefresh,checkPreview);','preview-elements');
 const start=code.indexOf('stage.onchange=()=>{'),end=code.indexOf('\n   form.onsubmit=',start);if(start<0||end<0)throw Error('independent_stage_handler_changed');
 code=code.slice(0,start)+`stage.onchange=async()=>{
    const request=serial,selection=++checkSerial,support=stage.value==='support',next=((support?'تدريب المهارات':'قياس ببدائل جديدة')+' · '+r.assignment.title).slice(0,140);
    if(title.value===previousDefault)title.value=next;previousDefault=next;checkPlan=null;checkPreview.replaceChildren();checkRefresh.hidden=support;
    submit.textContent=support?'إنشاء روابط التدريب للطلاب':'إنشاء روابط القياس بأسئلة جديدة';submit.disabled=!support;
    const note=form.querySelector('[data-rem-stage-note]');note.textContent=support?'التدريب يتضمن أسئلة المهارات واللعبة والشرح. لا يُعامل كقياس مستقل.':'جارٍ اختيار بدائل لم تظهر في القياس الأول أو ورقة الدعم أو المتابعات المسجلة…';
    if(support)return;
    try{const value=await api(base+'/remediation'+query+(query?'&':'?')+'stage=check');if(!valid()||request!==serial||selection!==checkSerial||stage.value!=='check')return;checkPlan=value;note.textContent=value.reason;submit.disabled=!value.eligible;
     if(value.eligible){const title=document.createElement('strong');title.textContent='أسئلة القياس المقترحة: '+n(value.questionIds.length);const list=document.createElement('ol');for(const question of value.worksheet.questions){const row=document.createElement('li');row.textContent=question.question;list.append(row);}const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='مراجعة الأسئلة قبل إنشاء الروابط';details.append(summary,list);checkPreview.append(title,details);}
     else if(value.independence?.missingSkills?.length){checkPreview.textContent='المهارات التي نفدت بدائلها: '+value.independence.missingSkills.join('، ');}
    }catch(error){if(valid()&&request===serial&&selection===checkSerial)note.textContent=errorText(error)+' يمكنك إعادة المحاولة بزر تحديث أسئلة القياس.';}
   };checkRefresh.onclick=()=>stage.onchange();`+code.slice(end);
 replace("form.dataset.busy='1';submit.disabled=true;const status=", "if(!support&&!checkPlan?.eligible){message('حدّثي أسئلة القياس وراجعي البدائل قبل إصدار الروابط.');return;}const issuePlan=support?plan:checkPlan;form.dataset.busy='1';submit.disabled=true;stage.disabled=true;checkRefresh.disabled=true;const status=",'require-reviewed-plan');
 replace('questionIds:plan.questionIds,activities:support?', 'questionIds:issuePlan.questionIds,activities:support?','use-independent-question-ids');
 replace('students:target.map(s=>s.name),remediation:', 'students:issuePlan.targetStudents.map(s=>s.name),remediation:','preserve-validated-roster');
 replace('delete form.dataset.busy;submit.disabled=false;', "delete form.dataset.busy;stage.disabled=false;checkRefresh.disabled=false;submit.disabled=stage.value==='check'&&!checkPlan?.eligible;",'restore-controls');
 const weeklyMarkup = '<details class="rem-material no-print"><summary>خطة الأسبوع للمشاركة دون أسماء</summary><button type="button" data-rem-week-copy>نسخ خطة الأسبوع</button><div data-rem-week-manual hidden><label class="field">نص خطة الأسبوع<textarea data-rem-week-text rows="9" readonly></textarea></label></div><p class="report-note" data-rem-week-status role="status"></p></details>';
 replace('const skills=plan.skills||[],questions=', 'const weeklySummary=weeklyRemediationText(plan);\n   const skills=plan.skills||[],questions=', 'weekly-summary-text');
 const insertion = '${sequenceMarkup(plan,h)}<details class="rem-method-notes">';
 replace(insertion, '${sequenceMarkup(plan,h)}${weeklySummary?'+JSON.stringify(weeklyMarkup)+':""}<details class="rem-method-notes">', 'weekly-summary-markup');
 replace('   bindExports();', '   bindExports();\n   bindWeeklyRemediationCopy(host,weeklySummary,valid,paidAction,r.assignment.id);', 'weekly-summary-copy');
 replace(' window.NafsRemediation=', weeklyRemediationRuntime+' window.NafsRemediation=', 'weekly-summary-runtime');
 return code;
}
