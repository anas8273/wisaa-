function treatmentActivities(plan, { escape: e, num: n }) {
  const questions = (plan.worksheet?.questions || []).map((question, index) => ({ question, index }));
  const activities = (plan.learningTargets || []).map((skill, index) => {
    const selected = questions.filter(({ question }) => (skill.questionIds || []).includes(question.id));
    const evidence = (plan.skills || []).find(row => row.id === skill.skillId);
    const support = {
      reading: 'اطلب من الطالب تحديد دليل من النص، ثم تفسير كيف يسند إجابته.',
      math: 'اطلب من الطالب تمثيل المعطيات، ثم شرح خطوات الحل وفحص الناتج.',
      science: 'اطلب من الطالب وصف الملاحظة، ثم ربط تفسيره بدليل من السؤال.',
    }[plan.subject];
    const evidenceText = Number.isFinite(evidence?.percent)
      ? `<p>في القياس الأول: ${n(Math.round(evidence.percent))}٪ إجابات صحيحة · ${n(evidence.affected ?? 0)} يحتاجون متابعة.</p>` : '';
    const worksheet = selected.length ? `<p><b>ورقة النشاط:</b> الأسئلة ${selected.map(({ index }) => n(index + 1)).join('، ')}.</p>
      <p><b>تدريب موجه:</b> ${e(support || 'اطلب من الطالب توضيح طريقة الإجابة والدليل الذي اعتمد عليه.')}</p>`
      : '<p>يختار المعلم مهمة مرتبطة بهذه المهارة عند غياب أسئلة متابعة مناسبة من البنك.</p>';
    return `<article data-pdf-keep>${index===0?'<h2>الأنشطة حسب المهارة</h2>':''}<h3>${e(skill.name)}</h3>${evidenceText}
      ${skill.objective ? `<p><b>الهدف:</b> ${e(skill.objective)}</p>` : ''}${worksheet}
      ${skill.check ? `<p><b>شاهد التعلّم:</b> ${e(skill.check)}</p>` : ''}</article>`;
  });
  if (!activities.length) return '';
  return `<section><div class="rem-print-skills">${activities.join('')}</div>
    <p>بعد التدريب أصدِر قياسًا بأسئلة جديدة على المهارات نفسها. قارن نتائج من سلّموا القياسين وحدد من يحتاج جلسة أخرى.</p></section>`;
}

function reportReference(report, escape) {
  const id = report.assignment?.id;
  if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) return '';
  const url = new URL('/classroom#assignment/' + id, location.origin).href;
  let qr = '';
  if (typeof window.qrcode === 'function') {
    try {
      const code = window.qrcode(0, 'M');
      code.addData(url, 'Byte');
      code.make();
      qr = `<img src="${code.createDataURL(4, 16)}" width="116" height="116" alt="رمز QR لتقرير التكليف الخاص">`;
    } catch { /* Keep the ordinary link usable if QR creation is unavailable. */ }
  }
  return `<section class="nafs-resource-annex"><h2>تقرير التكليف الأصلي</h2><article class="nafs-resource-card" data-pdf-keep>${qr}
    <div><a href="${escape(url)}">افتح التقرير بحساب المعلم</a><p dir="ltr" style="overflow-wrap:anywhere">${escape(url)}</p></div></article></section>`;
}

async function optionalPlanSection(collect, fallback) {
  let timer, active = true;
  try {
    return await Promise.race([
      Promise.resolve().then(() => collect(() => active)).catch(() => fallback),
      new Promise(resolve => { timer = setTimeout(() => resolve(fallback), 6500); }),
    ]);
  } finally {
    active = false;
    clearTimeout(timer);
  }
}

export function patchRemediationDocuments(source) {
  function replace(from, to) {
    if (source.split(from).length !== 2) throw Error('remediation_document_source_changed');
    source = source.replace(from, () => to);
  }
  const markup = ' function planMarkup(plan,r,h,{followups=[],followupsLoaded=false,aiResult=null}={}){';
  replace(markup, 'const treatmentActivities=' + treatmentActivities.toString() + ';\n' +
    'const reportReference=' + reportReference.toString() + ';\n' +
    'const optionalPlanSection=' + optionalPlanSection.toString() + ';\n' +
    markup.replace('aiResult=null', "aiResult=null,resourceMarkup=''"));

  const heading = '<h2>المهارات وأساس اختيارها</h2>';
  replace(heading, '<h2>تحليل القياس الأول وأسباب اختيار المهارات</h2>');
  const learnerHeading = '<h2>احتياج كل طالب</h2>';
  replace(learnerHeading, '<h2>أسماء الطلبة المستهدفين واحتياج كل طالب</h2>');
  const planSteps = '${plan.eligible?`<section><h2>تسلسل التنفيذ المقترح</h2>';
  replace(planSteps, '${plan.eligible?treatmentActivities(plan,h):\'\'}' + planSteps);
  const onScreen = '</details>${sequenceMarkup(plan,h)}';
  replace(onScreen, '</details>${treatmentActivities(plan,h)}${sequenceMarkup(plan,h)}');

  const resourceAnnex = "${window.NafsPlanResources?.markup(plan)||''}";
  const endOfPlan = '<p class="rem-document-footer">تقرير تعليمي خاص بالمعلم';
  if (source.includes(resourceAnnex)) replace(resourceAnnex, '${resourceMarkup}${reportReference(r,e)}');
  else replace(endOfPlan, '${resourceMarkup}${reportReference(r,e)}' + endOfPlan);
  replace('لم يكتمل تحميل سجل المتابعة. لا تتضمن هذه النسخة نتائج المتابعة اللاحقة.',
    'تعذّر تحميل سجل المتابعة. القياس اللاحق غير متحقق في هذه النسخة.');

  replace("const printButton=host.querySelector('[data-rem-print-plan]');if(printButton)printButton.disabled=true;followupsLoaded=false;",
    'followupsLoaded=false;');
  replace('   finally{if(valid()&&request===serial&&pageRequest===followupSerial&&printButton?.isConnected)printButton.disabled=false;}',
    '');
  replace('async function printContent(html,title,paidAction,onError=()=>{},current=()=>true){',
    'async function printContent(html,title,paidAction,onError=()=>{},current=()=>true,authorize=async()=>true){');
  replace('requestAnimationFrame(()=>requestAnimationFrame(()=>{if(!current()){cleanup();return;}try{window.print();}',
    'requestAnimationFrame(()=>requestAnimationFrame(async()=>{if(!current()){cleanup();return;}try{if(!await authorize()||!current()){cleanup();return;}window.print();}');

  const startAnchor = '   const execute=async()=>{\n';
  const start = source.indexOf(startAnchor, source.indexOf('const exportDocument='));
  const end = source.indexOf('\n   };\n   try{if(paidAction)', start);
  if (start < 0 || end < 0) throw Error('remediation_document_export_changed');
  const exporter = startAnchor + `
    const snapshot=plan;
    const authorize=async()=>{
     if(!isCurrent())return false;
     try{await api(base+'/remediation'+query);return isCurrent();}
     catch(error){if(isCurrent())message(errorText(error));return false;}
    };
    let markup;
    if(kind==='plan'){
     const [resourceMarkup,history]=await Promise.all([
      optionalPlanSection(async()=>{
       const resources=window.NafsPlanResources;
       if(!resources)throw Error('plan_resources_unavailable');
       await resources.prepare(snapshot);
       const annex=resources.markup(snapshot);
       return annex?'<p class="report-note">موارد إضافية للمعلم والطالب. بعض الروابط تفتح الوحدة كاملة؛ تُستخدم أسئلة ورقة النشاط المحددة للتدخل.</p>'+annex:'';
      },'<p class="notice">تعذّر تحميل فهرس موارد المهارات. يتوفر رابط تقرير التكليف في هذه النسخة.</p>'),
      optionalPlanSection(active=>collectFollowups(api,base+'/followups'+query,()=>active()&&isCurrent()),null),
     ]);
     if(!isCurrent())return;
     markup=planMarkup(snapshot,r,h,{followups:history||[],followupsLoaded:Array.isArray(history),aiResult,resourceMarkup});
    }else markup='<main class="rem-export-document">'+worksheetMarkup(snapshot,r,h)+'</main>';
    if(!isCurrent())return;
    const title=(kind==='plan'?(snapshot.title||'خطة متابعة المهارات'):'ورقة نشاط')+' — '+scopeName;
    const styles=['/classroom.css','/classroom-report.css','/classroom-remediation.css','/classroom-visuals.css'];
    if(format==='pdf'){
     if(!window.NafsExport?.pdf)throw Error('تعذّر تحميل أداة PDF. حدّث الصفحة وأعد المحاولة.');
     await window.NafsExport.pdf({html:markup,title,filename:(kind==='plan'?'خطة-المتابعة':'ورقة-النشاط')+'-'+scopeName+'.pdf',styles,
      current:isCurrent,onError:message,authorize:async()=>authorize()});
    }else if(window.NafsExport?.print)await window.NafsExport.print({html:markup,title,styles,current:isCurrent,authorize});
    else if(await authorize())await printContent(markup,title,undefined,message,isCurrent,authorize);`;
  return source.slice(0, start) + exporter + source.slice(end);
}
