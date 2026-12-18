'use strict';
(()=>{
 const number=n=>Number(n).toLocaleString('ar-SA');
 const text=s=>String(s??''),safeAsset=s=>typeof s==='string'&&/^\/(?!\/)[^<>"'\s]*$/.test(s)?s:'';
 const fallbackEscape=s=>text(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const labels={g3:'الثالث الابتدائي',g6:'السادس الابتدائي',g9:'الثالث المتوسط',math:'الرياضيات',reading:'القراءة',science:'العلوم'};
 const errors={remediation_not_available:'لا توجد خطة متاحة لهذا النطاق الآن. حدّثي النتائج ثم اختاري المجموعة أو طالبًا سلّم إجاباته.',remediation_changed:'تغيّرت نتائج المصدر منذ إعداد الخطة. حدّثي الخطة وراجعي الطلاب والأسئلة قبل إصدار المتابعة.',invalid_remediation:'تعذّر اعتماد خطة المتابعة. حدّثي الخطة ثم أعيدي المحاولة.',student_not_found:'الطالب غير موجود في هذا التكليف.',ai_daily_limit:'بلغ التوليد الحد اليومي. الخطة وورقة العمل واللعبة وإصدار المتابعة متاحة دون الذكاء الاصطناعي.'};
 const errorText=e=>errors[e?.code]||e?.message||'تعذّرت العملية. حاولي مجددًا.';
 const rounded=n=>Math.round(n*10)/10;
 function questionMarkup(q,index,{escape:e,num:n},answers=false){
  const visual=window.NafsVisuals?.render(q.stimulus)||'',passage=q.passage&&typeof q.passage==='object'?q.passage:null;
  return `<article class="rem-worksheet-question" data-pdf-keep>${passage?`<div class="rem-passage"><h3>${e(passage.title)}</h3><p>${e(passage.body)}</p></div>`:''}<h3><span class="rem-question-number">${n(index+1)}</span>${e(q.question)}</h3>${visual}<div class="rem-worksheet-options">${(q.options||[]).map((o,i)=>`<div><span class="rem-answer-circle">${answers&&i===q.correct?'✓':''}</span><span>${e(o)}</span></div>`).join('')}</div>${answers?`<p class="rem-answer-explanation"><b>الإجابة:</b> ${e(q.options?.[q.correct]||'')}<br>${e(q.explanation||'')}</p>`:'<p class="rem-working-label">أوضح طريقة الحل أو الدليل:</p><div class="rem-working-lines" aria-hidden="true"></div>'}</article>`;
 }
 function worksheetMarkup(plan,r,h){
  const {escape:e,num:n}=h,seenPassages=new Set(),person=plan.scope==='student'?plan.targetStudents?.[0]?.name:'';
  return `<div class="rem-print-brand">Upgrade Nafes · نافس</div><header class="rem-document-header"><span class="eyebrow">ورقة نشاط ومتابعة</span><h1>${e(plan.worksheet?.title||'نتدرّب على المهارات المستهدفة')}</h1><p>${e(r.teacher.school)} · المعلم: ${e(r.teacher.name)}</p><p>${labels[plan.grade]||e(plan.grade)} · ${labels[plan.subject]||e(plan.subject)} · ${e(plan.className)}</p><div class="rem-student-line"><span>الاسم: ${person?e(person):'................................'}</span><span>التاريخ: ........................</span></div></header><p class="rem-worksheet-intro">أقرأ كل سؤال، وأختار الإجابة المناسبة، ثم أوضح طريقة الحل أو الدليل. يمكنني الاستعانة بشرح المعلم أثناء التدريب.</p><p class="report-note">المهارات: ${(plan.skills||[]).map(s=>e(s.name)).join('، ')}</p>${(plan.worksheet?.questions||[]).map((q,i)=>{const key=q.passage&&typeof q.passage==='object'?text(q.passage.title)+'|'+text(q.passage.body):'';const repeated=key&&seenPassages.has(key);if(key)seenPassages.add(key);return (repeated?'<p class="report-note">أعود إلى النص: '+e(q.passage.title||'النص السابق')+'</p>':'')+questionMarkup(repeated?{...q,passage:null}:q,i,h);}).join('')}<div class="rem-reflection"><h3>أراجع تعلّمي</h3><p>الفكرة التي أصبحت أوضح لي: ....................................................................</p><p>السؤال الذي أحتاج إلى شرحه: ......................................................................</p></div><p class="rem-document-footer">تدريب تعليمي من بنك المنصة المراجع. لا تتضمن نسخة الطالب مفاتيح الإجابات.</p>`;
 }
 let printCleanup=null;
 async function printContent(html,title,paidAction,onError=()=>{},current=()=>true){
  const perform=async()=>{
   if(!current())return;if(printCleanup)printCleanup();
   const previous=document.title,portal=document.createElement('section');portal.id='nafsRemediationPrint';portal.dir='rtl';portal.lang='ar';portal.innerHTML=html;document.body.append(portal);document.body.classList.add('nafs-remediation-print');document.title=title;
   let cleanupTimer,readyTimer;
   const cleanup=()=>{clearTimeout(cleanupTimer);clearTimeout(readyTimer);window.removeEventListener('afterprint',cleanup);portal.remove();document.body.classList.remove('nafs-remediation-print');document.title=previous;printCleanup=null;};
   printCleanup=cleanup;
   const images=[...portal.querySelectorAll('img')];
   const readyImages=Promise.all(images.map(img=>img.complete?Promise.resolve(img.naturalWidth>0):new Promise(resolve=>{img.addEventListener('load',()=>resolve(img.naturalWidth>0),{once:true});img.addEventListener('error',()=>resolve(false),{once:true});})));
   const readyFonts=document.fonts?.ready?document.fonts.ready.then(()=>true,()=>false):Promise.resolve(true);
   const ready=await Promise.race([Promise.all([readyImages,readyFonts]).then(([loaded,font])=>font&&loaded.every(Boolean)),new Promise(resolve=>{readyTimer=setTimeout(()=>resolve(false),5000);})]);clearTimeout(readyTimer);
   if(!current()){cleanup();return;}
   if(!ready){cleanup();onError('لم يكتمل تجهيز الخطوط أو أحد أشكال الأسئلة. افتحي معاينة الورقة وتحققي من ظهور الأشكال، ثم أعيدي الطباعة.');return;}
   window.addEventListener('afterprint',cleanup,{once:true});cleanupTimer=setTimeout(cleanup,600000);
   requestAnimationFrame(()=>requestAnimationFrame(()=>{if(!current()){cleanup();return;}try{window.print();}catch{cleanup();onError('تعذّر فتح الطباعة في هذا المتصفح. حاولي من قائمة الطباعة في المتصفح.');}}));
  };
  if(paidAction)await paidAction(perform);else await perform();
 }
 function mountGame(host,{questions,escape:e=fallbackEscape,num:n=number,onComplete}={}){
  const bank=(questions||[]).filter(q=>typeof q.question==='string'&&Array.isArray(q.options)&&Number.isInteger(q.correct)&&q.correct>=0&&q.correct<q.options.length);
  if(!bank.length){host.innerHTML='<p class="notice">لا تتوفر بطاقات لهذه المهارات الآن.</p>';return;}
  let index=0,attempts=new Map(),completed=false,finishing=false;
  const render=(focus='')=>{
   if(!host.isConnected)return;
   const q=bank[index],attempt=attempts.get(index),visual=window.NafsVisuals?.render(q.stimulus)||'',passage=q.passage&&typeof q.passage==='object'?q.passage:null;
   host.innerHTML=`<div class="rem-game-header"><div><span class="eyebrow">تحدّي بطاقات المهارة</span><h3>${e(q.skill||'تدريب المهارة')}</h3></div><span class="pill">البطاقة ${n(index+1)} من ${n(bank.length)}</span></div><div class="rem-game-progress" role="progressbar" aria-label="البطاقات التي راجعتها" aria-valuemin="0" aria-valuemax="${bank.length}" aria-valuenow="${attempts.size}"><i style="width:${100*attempts.size/bank.length}%"></i></div>${passage?`<details class="rem-game-passage" open><summary>${e(passage.title||'النص المرتبط')}</summary><p>${e(passage.body)}</p></details>`:''}<h4 class="rem-game-question" tabindex="-1">${e(q.question)}</h4>${visual}<div class="rem-game-options">${q.options.map((o,i)=>`<button type="button" data-rem-choice="${i}" ${attempt?'disabled':''} class="${attempt&&i===q.correct?'rem-correct':attempt?.choice===i?'rem-incorrect':''}"><span class="rem-option-letter">${e(['أ','ب','ج','د'][i]||n(i+1))}</span><span>${e(o)}</span>${attempt&&i===q.correct?'<span aria-label="الإجابة الصحيحة">✓</span>':''}</button>`).join('')}</div><div class="rem-game-feedback" tabindex="-1" role="status" aria-live="polite">${attempt?`<b>${attempt.revealed?'لنراجع الفكرة معًا.':attempt.choice===q.correct?'إجابة صحيحة، أحسنت!':'محاولة جيدة، راجع طريقة الحل.'}</b><p>${e(q.explanation||q.options[q.correct])}</p>`:'<p>اختر إجابة، أو افتح شرح البطاقة إذا احتجت المساعدة.</p>'}</div><div class="actions rem-game-actions"><button type="button" data-rem-prev ${index===0?'disabled':''}>السابق</button>${!attempt?'<button type="button" data-rem-reveal>أحتاج إلى شرح</button>':''}<button class="primary" type="button" data-rem-next ${!attempt||finishing||completed?'disabled':''}>${index===bank.length-1?finishing?'جارٍ حفظ الإكمال…':completed?'اكتمل التحدي':'إنهاء التحدي':'البطاقة التالية'}</button>${completed?'<button type="button" data-rem-reset>التدرّب مرة أخرى</button>':''}</div>${completed?'<p class="notice success" role="status">أكملت مراجعة البطاقات. إذا طلب المعلم إجابات التكليف، فأكملها ثم سلّمها من قسم الأسئلة.</p>':''}<p class="report-note">هذه لعبة للتعلّم مع شرح الإجابات؛ لا تُضاف محاولاتها إلى درجة الاختبار.</p>`;
   host.querySelectorAll('[data-rem-choice]').forEach(b=>b.onclick=()=>{attempts.set(index,{choice:Number(b.dataset.remChoice),revealed:false});render('.rem-game-feedback');});
   host.querySelector('[data-rem-reveal]')?.addEventListener('click',()=>{attempts.set(index,{choice:null,revealed:true});render('.rem-game-feedback');});
   host.querySelector('[data-rem-prev]').onclick=()=>{if(index>0){index--;render('.rem-game-question');}};
   host.querySelector('[data-rem-next]').onclick=async()=>{
    if(!attempts.has(index)||finishing||completed)return;
    if(index<bank.length-1){index++;render('.rem-game-question');return;}
    if(attempts.size<bank.length){index=bank.findIndex((_,i)=>!attempts.has(i));render();return;}
    finishing=true;render();try{if(onComplete)await onComplete({reviewed:attempts.size,assisted:[...attempts.values()].filter(a=>a.revealed).length});completed=true;}catch(error){finishing=false;render();host.querySelector('.rem-game-feedback').textContent=errorText(error);return;}finishing=false;render();
   };
   host.querySelector('[data-rem-reset]')?.addEventListener('click',()=>{index=0;attempts=new Map();completed=false;render('.rem-game-question');});
   if(focus)host.querySelector(focus)?.focus();
  };render();
 }
 function normalizeFollowups(value){return Array.isArray(value)?value:Array.isArray(value?.followups)?value.followups:[];}
 async function collectFollowups(api,url,current=()=>true){
  const all=[],seen=new Set();let offset=0,total=null;
  for(let page=0;page<126;page++){
   if(!current())throw Error('تغيّر التقرير المفتوح؛ افتحي الخطة المطلوبة ثم أعيدي التنزيل.');
   const result=await api(url+(url.includes('?')?'&':'?')+'offset='+offset),items=normalizeFollowups(result);
   if(!current())throw Error('تغيّر التقرير المفتوح؛ افتحي الخطة المطلوبة ثم أعيدي التنزيل.');
   if(!Number.isInteger(result.total)||result.total<0||result.total>1000||result.offset!==offset||total!==null&&total!==result.total)throw Error('تغيّر سجل المتابعة أثناء التجهيز. حدّثي الخطة وأعيدي المحاولة.');
   total=result.total;
   for(const item of items){if(!item?.id||seen.has(item.id))throw Error('تغيّر ترتيب سجل المتابعة أثناء التجهيز. أعيدي المحاولة.');seen.add(item.id);all.push(item);}
   if(!result.hasMore){if(all.length!==total)throw Error('لم يكتمل سجل المتابعة؛ لم يُصدر تقرير ناقص. أعيدي المحاولة.');return all;}
   if(!items.length||!Number.isInteger(result.nextOffset)||result.nextOffset<=offset||result.nextOffset>=total)throw Error('تعذّر تجهيز سجل المتابعة كاملًا. أعيدي المحاولة.');
   offset=result.nextOffset;
  }
  throw Error('يتجاوز سجل المتابعة حجم التنزيل المتاح. اختاري تقرير طالب واحد.');
 }
 function learnerNeedsMarkup(plan,{escape:e,num:n}){
  const needs=plan.learnerNeeds||[];
  if(!needs.length)return `<p>${(plan.targetStudents||[]).map(s=>e(s.name)).join('، ')}</p>`;
  return `<div class="rem-learner-needs">${needs.map(student=>`<article data-pdf-keep><h4>${e(student.name)}</h4>${!student.assigned?'<p class="report-note">يحتاج مهمة يجهزها المعلم؛ لا يتوفر محتوى مراجع لاحتياجه في هذه الخطة.</p>':''}<ul>${student.skills.map(skill=>`<li><b>${e(skill.name)}</b><span>${n(skill.correct)} من ${n(skill.questionCount)} إجابة صحيحة في القياس الأول${!skill.contentAvailable?' · محتوى المتابعة غير متاح':''}</span></li>`).join('')}</ul></article>`).join('')}</div>`;
 }
 function sequenceMarkup(plan,{escape:e,num:n}){
  if(!plan.sequence?.length)return `<ol>${(plan.steps||[]).map(step=>'<li>'+e(typeof step==='string'?step:step.description||step.title)+'</li>').join('')}</ol>`;
  return `<div class="rem-sequence">${plan.sequence.map((step,i)=>`<article data-pdf-keep><div><span>${n(i+1)}</span><h3>${e(step.title)}</h3><small>${e(step.duration)}</small></div><p>${e(step.action)}</p><p class="rem-sequence-evidence"><b>دليل التنفيذ:</b> ${e(step.evidence)}</p></article>`).join('')}</div><p class="report-note">المدة مقترحة وتُعدّل وفق عدد المهارات واحتياج الطلاب؛ لا تعني أن النشاط نُفّذ بالفعل.</p>`;
 }
 function planMarkup(plan,r,h,{followups=[],followupsLoaded=false,aiResult=null}={}){
  const {escape:e,num:n,date}=h,scope=plan.scope==='student'?'فردية · '+(r.students.find(s=>s.id===plan.studentId)?.name||plan.targetStudents?.[0]?.name||'الطالب'):'جماعية';
  return `<main class="rem-export-document"><div class="rem-print-brand">Upgrade Nafes · نافس</div><header class="rem-document-header"><span class="eyebrow">خطة المتابعة وتقرير النتائج اللاحقة</span><h1>${e(plan.title||'خطة متابعة المهارات')}</h1><p>النطاق: ${e(scope)} · ${e(r.assignment.title)}</p><p>${e(r.teacher.school)} · المعلم: ${e(r.teacher.name)}</p><p>${labels[plan.grade]||e(plan.grade)} · ${labels[plan.subject]||e(plan.subject)} · ${e(plan.className)} · أُعدّ: ${date(Date.now())}</p></header><section><h2>المهارات وأساس اختيارها</h2><p>${e(plan.criteria||'مهارات تحتاج إلى متابعة بناءً على إجابات المسلّمين.')}</p><p>سلّموا: ${n(plan.summary?.submitted||0)} · بانتظار التسليم: ${n(plan.summary?.pending||0)} · الطلاب المستهدفون: ${n(plan.targetStudents?.length||0)}</p>${!plan.eligible?'<p class="notice">'+e(plan.reason)+'</p>':''}<div class="rem-print-skills">${(plan.learningTargets||plan.skills||[]).map(skill=>{const evidence=plan.skills.find(s=>s.id===(skill.skillId||skill.id));return `<article data-pdf-keep><h3>${e(skill.name)}</h3><p>${e(skill.objective||'')}</p><p>القياس الأول: ${typeof evidence?.percent==='number'?n(rounded(evidence.percent))+'٪ إجابات صحيحة':'—'} · يحتاجون متابعة: ${n(evidence?.affected??0)}</p>${skill.check?'<p><b>التحقق:</b> '+e(skill.check)+'</p>':''}</article>`;}).join('')}</div></section><section><h2>احتياج كل طالب</h2>${learnerNeedsMarkup(plan,h)}</section>${plan.eligible?`<section><h2>تسلسل التنفيذ المقترح</h2>${sequenceMarkup(plan,h)}<p>مواد التنفيذ: ورقة عمل من ${n(plan.worksheet?.questions?.length||0)} سؤالًا، وتحدّي بطاقات من الأسئلة نفسها، ثم قياس لاحق دون تلميحات.</p></section>`:''}${aiResult?`<section><h2>إرشادات تنفيذ مقترحة آليًا</h2><p>${e(aiResult.output.overview)}</p><ul>${aiResult.output.actions.map(x=>'<li>'+e(x.action)+'</li>').join('')}</ul><p>${e(aiResult.output.nextCheck)}</p><p class="report-note">تراجع الإرشادات قبل التنفيذ؛ لم تغيّر درجات الطلاب أو المهارات المحددة.</p></section>`:''}<section><h2>سجل المتابعة ومقارنة النتائج</h2>${followupsLoaded?`<p class="report-note">يشمل هذا التقرير جميع المتابعات المتاحة لهذا النطاق: ${n(followups.length)}.</p>${comparisonMarkup(followups,h)}`:'<p class="notice">لم يكتمل تحميل سجل المتابعة. لا تتضمن هذه النسخة نتائج المتابعة اللاحقة.</p>'}</section><section class="rem-reflection"><h2>توثيق التنفيذ</h2><p>تاريخ التنفيذ: ................... عدد الحاضرين: ...................</p><p>ملاحظات التنفيذ: ........................................................................</p><p>الخطوة التالية: ............................................................................</p></section><section class="rem-method-notes"><h2>ملاحظات قراءة النتائج</h2>${(plan.warnings||[]).map(w=>'<p class="report-note">'+e(w)+'</p>').join('')}</section><p class="rem-document-footer">تقرير تعليمي خاص بالمعلم من نافس. تُفسر نتائج العينة مع الملاحظة الصفية، ولا تثبت وحدها الإتقان الكامل.</p></main>`;
 }
 function comparisonMarkup(items,h){
  const {escape:e,num:n,date}=h,pct=v=>typeof v==='number'&&Number.isFinite(v)?n(rounded(v))+'٪':'—';
  if(!items.length)return '<p class="muted">بعد تنفيذ التدريب، أصدري قياسًا لاحقًا من هذه الخطة. ستظهر هنا مقارنة الطلاب الذين سلّموا القياسين.</p>';
  return items.map(item=>{
   const c=item.comparison||{},matched=c.matchedCount??c.matched??0,rows=c.skills||[],before=c.beforePercent??c.before,after=c.afterPercent??c.after,delta=c.delta??(typeof before==='number'&&typeof after==='number'?after-before:null);
   return `<article class="rem-followup-card"><div class="heading"><div><span class="pill">${item.stage==='support'||item.kind==='practice'?'تدريب داعم':'قياس لاحق'}</span><h3>${e(item.title)}</h3></div><a class="button no-print" href="#assignment/${e(item.id)}">فتح النتائج والمشاركة</a></div><p class="report-note">أُنشئ ${date(item.createdAt)} · التسليم: ${n(item.submitted??0)} من ${n(item.students??item.studentCount??0)}</p>${item.stage==='support'||item.kind==='practice'?'<p>هذا تدريب مع شرح ومساعدة. تُراجع متابعة إكماله منفصلة عن قياس أثر التعلّم.</p>':matched&&c.commonSkillCount!==0?`<div class="rem-comparison-metrics"><div><small>القياس الأول</small><strong>${pct(before)}</strong></div><div><small>القياس اللاحق</small><strong>${pct(after)}</strong></div><div><small>التغيّر بالنقاط المئوية</small><strong>${typeof delta==='number'?(delta>0?'+':'')+n(rounded(delta)):'—'}</strong></div></div><div class="rem-paired-chart" role="img" aria-label="${e('المؤشر في القياس الأول '+pct(before)+' وفي القياس اللاحق '+pct(after))}"><div><span>القياس الأول</span><div><i class="rem-before" style="width:${typeof before==='number'?Math.max(0,Math.min(100,before)):0}%"></i></div><b>${pct(before)}</b></div><div><span>القياس اللاحق</span><div><i style="width:${typeof after==='number'?Math.max(0,Math.min(100,after)):0}%"></i></div><b>${pct(after)}</b></div></div><p class="report-note">المقارنة للطلاب المتطابقين في القياسين فقط: ${n(matched)}. قد تختلف الأسئلة وصعوبتها؛ التغيّر مؤشر متابعة ولا يثبت أن الخطة سبب التحسن.</p>${rows.length?`<div class="rem-comparison-skills">${rows.map(s=>`<div><b>${e(s.name||s.skill)}</b><span>قبل ${pct(s.beforePercent??s.before)} · بعد ${pct(s.afterPercent??s.after)}</span></div>`).join('')}</div>`:' '}${c.students?.length?`<h4>المتابعة بحسب الطالب</h4><div class="rem-learner-comparisons">${c.students.map(s=>`<div><b>${e(s.name)}</b><span>القياس الأول: ${pct(s.beforePercent)}</span><span>القياس اللاحق: ${pct(s.afterPercent)}</span><small>التغيّر: ${typeof s.delta==='number'?(s.delta>0?'+':'')+n(rounded(s.delta)):'—'} نقطة مئوية</small></div>`).join('')}</div>`:''}`:'<p>تنتظر المقارنة تسليمًا لاحقًا لطالب له نتيجة في القياس الأول، على المهارات المشتركة.</p>'}${(c.warnings||[]).map(w=>'<p class="report-note">'+e(w)+'</p>').join('')}</article>`;
  }).join('');
 }
 async function mount(host,{api,r,studentId='',current=()=>true,escape:e=fallbackEscape,num:n=number,date=s=>new Date(s).toLocaleString('ar-SA'),message=()=>{},paidAction,showRoster}={}){
  const h={escape:e,num:n,date},scopeName=studentId?r.students.find(s=>s.id===studentId)?.name||'الطالب':'المجموعة',base='/assignments/'+r.assignment.id,query=studentId?'?student='+encodeURIComponent(studentId):'';
  let serial=0,followupSerial=0,plan=null,followups=[],followupPage=null,followupsLoaded=false,aiResult=null,exportBusy=false;
  const valid=()=>current()&&host.isConnected;
  const heading=`<div class="heading"><div><span class="eyebrow">من القياس إلى المتابعة</span><h2>خطة علاجية قابلة للتنفيذ</h2></div><span class="pill">${e(scopeName)}</span></div>`;
  host.classList.add('panel','remediation-panel');
  host.innerHTML=heading+'<button class="primary no-print" type="button" data-rem-load>إعداد الخطة من النتائج</button>';
  const load=async()=>{
   const request=++serial;host.innerHTML=heading+'<p role="status">جارٍ إعداد الخطة من نتائج التكليف…</p>';
   try{
    const result=await api(base+'/remediation'+query);if(!valid()||request!==serial)return;plan=result.plan||result;aiResult=null;followups=[];followupPage=null;followupsLoaded=false;render();loadFollowups(request);
   }catch(error){if(!valid()||request!==serial)return;host.innerHTML=heading+'<p class="notice" role="alert">'+e(errorText(error))+'</p><button type="button" data-rem-load>إعادة المحاولة</button>';host.querySelector('[data-rem-load]').onclick=load;}
  };
  const loadFollowups=async(request,offset=0)=>{
   const pageRequest=++followupSerial,area=host.querySelector('[data-rem-followups]');if(area)area.textContent='جارٍ تحميل سجل المتابعة…';
   const printButton=host.querySelector('[data-rem-print-plan]');if(printButton)printButton.disabled=true;followupsLoaded=false;
   try{const result=await api(base+'/followups'+query+(query?'&':'?')+'offset='+offset);if(!valid()||request!==serial||pageRequest!==followupSerial)return;followups=normalizeFollowups(result);followupPage={offset:result.offset??offset,total:result.total??followups.length,hasMore:!!result.hasMore,nextOffset:result.nextOffset??offset+followups.length};followupsLoaded=true;
    if(area&&area.isConnected){const first=followups.length?followupPage.offset+1:0,last=followupPage.offset+followups.length;area.innerHTML=comparisonMarkup(followups,h)+`<div class="rem-followup-pagination"><p class="report-note">المعروض ${n(first)}–${n(last)} من ${n(followupPage.total)} متابعة. يضم تنزيل الخطة وطباعتها جميع صفحات سجل المتابعة، بصرف النظر عن الصفحة المعروضة هنا.</p><div class="actions no-print"><button type="button" data-rem-followup-prev ${followupPage.offset===0?'disabled':''}>المتابعات الأحدث</button><button type="button" data-rem-followup-next ${!followupPage.hasMore?'disabled':''}>المتابعات الأقدم</button></div></div>`;area.querySelector('[data-rem-followup-prev]').onclick=()=>loadFollowups(request,Math.max(0,followupPage.offset-8));area.querySelector('[data-rem-followup-next]').onclick=()=>loadFollowups(request,followupPage.nextOffset);}
   }catch(error){if(!valid()||request!==serial||pageRequest!==followupSerial)return;followups=[];followupPage=null;if(area&&area.isConnected){area.innerHTML='<p class="notice">'+e(errorText(error))+'</p><button type="button" data-rem-retry-followups>إعادة تحميل المتابعة</button>';area.querySelector('[data-rem-retry-followups]')?.addEventListener('click',()=>loadFollowups(request,offset));}}
   finally{if(valid()&&request===serial&&pageRequest===followupSerial&&printButton?.isConnected)printButton.disabled=false;}
  };
  const exportDocument=async(event,kind,format)=>{
   const button=event.currentTarget,request=serial,isCurrent=()=>valid()&&request===serial;
   if(button.disabled||exportBusy||!plan)return;exportBusy=true;button.disabled=true;const previous=button.textContent;button.textContent='جارٍ تجهيز الملف…';
   const execute=async()=>{
    const markup=kind==='plan'?planMarkup(plan,r,h,{followups:await collectFollowups(api,base+'/followups'+query,isCurrent),followupsLoaded:true,aiResult}):'<main class="rem-export-document">'+worksheetMarkup(plan,r,h)+'</main>';
    if(!isCurrent())return;
    const title=(kind==='plan'?'خطة متابعة المهارات':'ورقة نشاط')+' — '+scopeName;
    if(format==='pdf'){
     if(!window.NafsExport?.pdf)throw Error('تعذر تحميل أداة PDF. حدّثي الصفحة وأعيدي المحاولة.');
     await window.NafsExport.pdf({html:markup,title,filename:(kind==='plan'?'خطة-المتابعة':'ورقة-النشاط')+'-'+scopeName+'.pdf',styles:['/classroom.css','/classroom-report.css','/classroom-remediation.css','/classroom-visuals.css'],current:isCurrent,onError:message});
    }else if(window.NafsExport?.print)await window.NafsExport.print({html:markup,title,styles:['/classroom.css','/classroom-report.css','/classroom-remediation.css','/classroom-visuals.css'],current:isCurrent});else await printContent(markup,title,undefined,message,isCurrent);
   };
   try{if(paidAction)await paidAction(execute);else await execute();}catch(error){if(isCurrent())message(errorText(error));}finally{exportBusy=false;if(button.isConnected){button.disabled=false;button.textContent=previous;}}
  };
  const bindExports=()=>{
   for(const [selector,kind,format] of [['[data-rem-print-plan]','plan','print'],['[data-rem-print-worksheet]','worksheet','print'],['[data-rem-pdf-plan]','plan','pdf'],['[data-rem-pdf-worksheet]','worksheet','pdf']]){
    const button=host.querySelector(selector);if(button)button.onclick=event=>exportDocument(event,kind,format);
   }
  };
  const render=()=>{
   if(!valid())return;
   if(!plan.eligible){
    host.innerHTML=heading+`<div class="notice"><p>${e(plan.reason||'لا توجد مهارات تستوفي معيار هذه الخطة الآن.')}</p></div><p class="report-note">${e(plan.criteria||'اختاري طالبًا سلّم إجاباته لعرض احتياجه الفردي، أو حدّثي النتائج بعد وصول تسليمات جديدة.')}</p><button type="button" class="no-print" data-rem-refresh>تحديث الخطة</button><section class="rem-followup-section"><h3>متابعة سابقة لهذا النطاق</h3><div data-rem-followups role="status">جارٍ تحميل المتابعة…</div></section>`;host.querySelector('[data-rem-refresh]').onclick=load;return;
   }
   const skills=plan.skills||[],questions=plan.worksheet?.questions||[],target=plan.targetStudents||[];
   host.innerHTML=heading+`<p>${e(plan.criteria||'خطة تستند إلى نتائج هذا التكليف.')}</p><div class="rem-summary"><div><strong>${n(skills.length)}</strong><span>مهارات مستهدفة</span></div><div><strong>${n(target.length)}</strong><span>طلاب في الخطة</span></div><div><strong>${n(questions.length)}</strong><span>أسئلة مراجعة</span></div></div>${skills.length>6?'<details class="rem-all-skills"><summary>عرض جميع المهارات المستهدفة ('+n(skills.length)+')</summary>':''}<div class="rem-skill-evidence">${skills.map(s=>`<div><b>${e(s.name)}</b><span>${typeof s.percent==='number'?n(rounded(s.percent))+'٪ إجابات صحيحة':'بانتظار البيانات'}</span><small>${e(s.group)} · ${n(s.affected??0)} يحتاجون دعمًا${plan.scope==='group'?(s.priority==='shared'?' · دعم مشترك':' · مجموعة دعم محددة'):''}</small></div>`).join('')}</div>${skills.length>6?'</details>':''}<details class="rem-targets"><summary>احتياجات الطلاب حسب المهارة (${n(plan.learnerNeeds?.length||target.length)})</summary>${learnerNeedsMarkup(plan,h)}<p class="report-note">لكل طالب المهارات التي أخفق فيها فقط. غير المسلّمين خارج هذا التصنيف؛ يمكن عرض خطة فردية من محدد التقرير أعلى الصفحة.</p></details>${sequenceMarkup(plan,h)}<details class="rem-method-notes"><summary>ملاحظات قراءة النتائج</summary>${(plan.warnings||[]).map(w=>'<p class="report-note">'+e(w)+'</p>').join('')}</details><div class="actions no-print"><button type="button" class="primary" data-rem-pdf-plan>تنزيل الخطة والتقرير PDF</button><button type="button" data-rem-print-plan>طباعة الخطة والتقرير</button><button type="button" data-rem-pdf-worksheet>تنزيل ورقة الطالب PDF</button><button type="button" data-rem-print-worksheet>طباعة ورقة الطالب</button><button type="button" data-rem-ai>تخصيص إرشادات الخطة بالذكاء الاصطناعي</button><button type="button" data-rem-refresh>تحديث الخطة</button></div><div class="rem-ai-result" data-rem-ai-result role="status" aria-live="polite"></div>
    <div class="rem-materials no-print"><details class="rem-material"><summary><span>١</span> ورقة نشاط جاهزة للطباعة</summary><div class="rem-worksheet-preview">${worksheetMarkup(plan,r,h)}</div><details class="rem-answer-key"><summary>مفتاح الإجابة للمعلم فقط</summary>${questions.map((q,i)=>`<div><b>${n(i+1)}. ${e(q.options?.[q.correct]||'')}</b><p>${e(q.explanation||'')}</p></div>`).join('')}</details></details><details class="rem-material" data-rem-game-details><summary><span>٢</span> لعبة المهارات المستهدفة</summary><div data-rem-game></div></details></div>
    <section class="rem-issue-section no-print"><div><span class="eyebrow">٣ / التدريب ثم القياس</span><h3>أصدري متابعة مرتبطة بهذا التحليل</h3></div><form data-rem-issue><div class="grid"><label class="field">مرحلة المتابعة<select name="stage"><option value="support">تدريب داعم مع اللعبة والشرح</option><option value="check">قياس متابعة دون تلميحات</option></select></label><label class="field">عنوان المتابعة<input name="title" maxlength="140" required value="${e(('تدريب المهارات · '+r.assignment.title).slice(0,140))}"></label><label class="field">آخر موعد (بتوقيت جهازك)<input name="dueAt" type="datetime-local"></label></div><p data-rem-stage-note class="report-note">التدريب يتضمن أسئلة المهارات واللعبة، ويمكن للطالب الاستعانة بالشرح. هذه النتائج لا تُعامل كقياس مستقل.</p><p class="report-note">${n(target.length)} طالب · ${n(questions.length)} سؤال · المجموعة: ${e(plan.className)}</p><button type="submit" class="primary">إنشاء روابط التدريب للطلاب</button><p data-rem-issue-status role="status"></p></form></section><section class="rem-followup-section"><div class="heading"><h3>سجل المتابعة وتقرير الأثر</h3><button type="button" data-rem-followup-refresh class="no-print">تحديث المتابعة</button></div><div data-rem-followups role="status">جارٍ تحميل المتابعة…</div></section>`;
   host.querySelector('[data-rem-refresh]').onclick=load;
   bindExports();
   host.querySelector('[data-rem-followup-refresh]').onclick=()=>loadFollowups(serial);
   let gameMounted=false;host.querySelector('[data-rem-game-details]').addEventListener('toggle',event=>{if(event.target.open&&!gameMounted){gameMounted=true;mountGame(host.querySelector('[data-rem-game]'),{questions:plan.game?.questions||questions,escape:e,num:n});}});
   host.querySelector('[data-rem-ai]').onclick=async event=>{
    const button=event.currentTarget,area=host.querySelector('[data-rem-ai-result]'),request=serial;button.disabled=true;area.textContent='جارٍ اقتراح إرشادات تنفيذ مناسبة للمهارات…';
    try{const value=await api(base+'/remediation/insights',{method:'POST',data:studentId?{studentId}:{}});if(!valid()||request!==serial||!area.isConnected)return;aiResult=value;area.innerHTML=`<div class="notice"><b>اقتراح آلي يحتاج مراجعة المعلم</b><small> · ${date(value.generatedAt)}${value.cached?' · اقتراح محفوظ للبيانات نفسها':''}</small></div><p>${e(value.output.overview)}</p><ol>${value.output.actions.map(a=>`<li><b>${e(skills.find(s=>s.id===a.skillId)?.name||'متابعة المهارة')}</b><p>${e(a.action)}</p></li>`).join('')}</ol><p><b>التحقق من التعلّم:</b> ${e(value.output.nextCheck)}</p>`;}catch(error){if(valid()&&request===serial&&area.isConnected)area.textContent=errorText(error);}finally{if(valid()&&button.isConnected)button.disabled=false;}
   };
   const form=host.querySelector('[data-rem-issue]'),stage=form.querySelector('[name=stage]'),title=form.querySelector('[name=title]'),submit=form.querySelector('button[type=submit]'),requestId=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
   let previousDefault=title.value;
   stage.onchange=()=>{const support=stage.value==='support',next=((support?'تدريب المهارات':'قياس لاحق')+' · '+r.assignment.title).slice(0,140);if(title.value===previousDefault)title.value=next;previousDefault=next;submit.textContent=support?'إنشاء روابط التدريب للطلاب':'إنشاء روابط القياس للطلاب';form.querySelector('[data-rem-stage-note]').textContent=support?'التدريب يتضمن أسئلة المهارات واللعبة، ويمكن للطالب الاستعانة بالشرح. هذه النتائج لا تُعامل كقياس مستقل.':'القياس اللاحق دون تلميحات أو لعبة أثناء الإجابة. يُربط بالقياس الأول للطلاب والمهارات المتطابقة، مع التنبيه إلى اختلاف الأسئلة أو تكرارها.';};
   form.onsubmit=async event=>{
    event.preventDefault();if(form.dataset.busy||!valid())return;const request=serial,support=stage.value==='support',due=form.querySelector('[name=dueAt]').value,dueAt=due?new Date(due).getTime():null;
    if(dueAt!==null&&(!Number.isSafeInteger(dueAt)||dueAt<Date.now())){message('اختاري موعدًا لاحقًا للتسليم، أو اتركي الموعد فارغًا.');return;}
    form.dataset.busy='1';submit.disabled=true;const status=form.querySelector('[data-rem-issue-status]');status.textContent='جارٍ إنشاء المتابعة…';
    try{
     const result=await api('/assignments',{method:'POST',data:{requestId,title:title.value,className:plan.className,grade:plan.grade,subject:plan.subject,kind:support?'practice':'test',dueAt,questionIds:plan.questionIds,activities:support?(plan.activities||[]).map(a=>({id:a.id,mode:a.mode})):[],students:target.map(s=>s.name),remediation:{sourceAssignmentId:r.assignment.id,...(studentId?{studentId}:{}),stage:stage.value}}});
     if(!valid()||request!==serial)return;
     if(result.reused){location.hash='assignment/'+result.id;message('المتابعة محفوظة بالفعل؛ فتحناها دون إنشاء نسخة مكررة.');}
     else if(showRoster)showRoster({...result,title:title.value,className:plan.className});else{location.hash='assignment/'+result.id;message('أُنشئت المتابعة. افتحي المشاركة للحصول على روابط الطلاب.');}
    }catch(error){if(valid()&&request===serial){status.textContent=errorText(error);message(errorText(error));}}finally{if(valid()&&form.isConnected){delete form.dataset.busy;submit.disabled=false;}}
   };
  };
  host.querySelector('[data-rem-load]').onclick=load;
 }
 window.NafsRemediation={mount,mountGame,worksheetMarkup,comparisonMarkup,planMarkup,learnerNeedsMarkup,sequenceMarkup,collectFollowups};
})();
