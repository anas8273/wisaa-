/* Scope-aware worksheets from the same reviewed bank used by the learning UI. */
(() => {
  'use strict';
  const paths = {g3:['math','reading'],g6:['math','reading','science'],g9:['math','reading','science']};
  const gradeNames = {g3:'الثالث الابتدائي',g6:'السادس الابتدائي',g9:'الثالث المتوسط'};
  const subjectNames = {math:'الرياضيات',reading:'القراءة',science:'العلوم'};
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const number = n => Number(n).toLocaleString('ar-SA', {useGrouping:false});
  const normalize = value => String(value ?? '').normalize('NFKC').replace(/\s+/g,' ').trim();
  const skillKey = question => question.skillId || normalize(question.group)+'\u0000'+normalize(question.skill || question.id);
  const validPath = (grade, subject) => Array.isArray(paths[grade]) && paths[grade].includes(subject);
  function uniqueQuestions(rows) {
    const seen = new Set();
    return rows.filter(q => { const key = q.evidenceId || q.id; if (seen.has(key)) return false; seen.add(key); return true; });
  }
  function groupsFor(rows) {
    const map = new Map();
    for (const q of rows) { const key = skillKey(q); if (!map.has(key)) map.set(key,{id:q.id,name:q.skill,group:q.group,questions:[]}); map.get(key).questions.push(q); }
    return [...map.values()];
  }
  function select(bank, units, state, options, core) {
    const {grade,subject,scope='all'} = options || {};
    if (!validPath(grade,subject) || !['all','week','skill'].includes(scope)) throw Error('invalid_export_scope');
    const available = (bank?.questions || []).filter(q => q.grade===grade && q.subject===subject && !q.reassessment);
    let questions = available, weekly = null;
    if (scope==='week') {
      const week = Number(options.week);
      if (!Number.isInteger(week) || week<1 || week>10) throw Error('invalid_export_week');
      weekly = core?.weeklyPlan(bank,units,state,week,{grade,subject});
      if (!weekly) throw Error('weekly_plan_unavailable');
      const ids = new Set(weekly.questionIds);
      const byId = new Map(available.map(q=>[q.id,q]));
      questions = [...ids].map(id=>byId.get(id)).filter(Boolean);
      if (questions.length!==ids.size) throw Error('weekly_questions_unavailable');
    } else if (scope==='skill') {
      const anchor = (bank?.questions || []).find(q=>q.id===options.questionId && q.grade===grade && q.subject===subject);
      if (!anchor) throw Error('invalid_export_skill');
      questions = available.filter(q=>skillKey(q)===skillKey(anchor));
    }
    questions = uniqueQuestions(questions);
    if (!questions.length) throw Error('empty_export');
    const groups = groupsFor(questions);
    return {grade,subject,scope,week:weekly?.week||null,goal:weekly?.goal||'',questions,groups,
      title:scope==='week'?'أوراق مهارات الأسبوع '+number(weekly.week):scope==='skill'?'ورقة مهارة: '+groups[0].name:'حقيبة مهارات '+subjectNames[subject],
      scopeLabel:scope==='week'?'مهارات الأسبوع '+number(weekly.week):scope==='skill'?'مهارة واحدة':'جميع المهارات المتاحة في المسار'};
  }
  function markup(selection, bank, options={}) {
    const key = options.copy==='teacher', visual = options.visual || (q=>{if(q.stimulus)throw Error('visual_unavailable');return '';}), format = options.format || escape, base = options.baseUrl || 'https://upgrade-nafes.top/';
    const passageIds = [...new Set(selection.questions.map(q=>q.passage).filter(Boolean))];
    const passages = passageIds.map(id=>{const p=bank?.passages?.[id];if(!p||!p.body)throw Error('passage_unavailable');return {id,...p};});
    const passageNumber = id=>number(passageIds.indexOf(id)+1);
    const mode = key?'مفتاح الإجابة للمعلم':'نسخة الطالب';
    const school=options.school?`<p>${escape(options.school)}</p>`:'', teacher=options.teacher?`<p>إعداد: ${escape(options.teacher)}</p>`:'';
    let serial=0;
    return `<main class="skill-export-document" lang="ar" dir="rtl"><header class="skill-export-cover"><p class="skill-export-eyebrow">منصة الترقية الإلكترونية · Upgrade Nafes</p><h1>${escape(selection.title)}</h1><p class="skill-export-path">${gradeNames[selection.grade]} · ${subjectNames[selection.subject]}</p>${school}${teacher}<p class="skill-export-copy">${mode}</p><div class="skill-export-counts"><span>${number(selection.groups.length)} مهارة</span><span>${number(selection.questions.length)} سؤالًا</span><span>${escape(selection.scopeLabel)}</span></div>${selection.goal?`<p class="skill-export-goal">${escape(selection.goal)}</p>`:''}<p class="skill-export-identity">الاسم: ____________________________ &nbsp; الصف: __________ &nbsp; التاريخ: __________</p><p class="skill-export-note">${selection.scope==='all'?'تشمل هذه الحقيبة المهارات الموجودة في بنك هذا المسار. ':''}تدريبات مستقلة؛ ليست اختبار نافس الرسمي.${key?' هذه نسخة المعلم وتتضمن الإجابات.':''}</p></header><section class="skill-export-index"><h2>المهارات في هذا الملف</h2><table><thead><tr><th>المهارة</th><th>المجال</th><th>الأسئلة</th></tr></thead><tbody>${selection.groups.map(g=>`<tr><td>${escape(g.name)}</td><td>${escape(g.group)}</td><td>${number(g.questions.length)}</td></tr>`).join('')}</tbody></table></section>${passages.map(p=>`<section class="skill-export-passage"><p class="skill-export-eyebrow">النص ${passageNumber(p.id)}</p><h2>${escape(p.title)}</h2><p>${escape(p.body).replace(/\n/g,'<br>')}</p></section>`).join('')}${selection.groups.map(g=>`<section class="skill-export-group"><header><p>${escape(g.group)}</p><h2>${escape(g.name)}</h2></header>${g.questions.map(q=>`<article class="skill-export-question" data-question-id="${escape(q.id)}"><h3>${number(++serial)}. ${format(q.question)}</h3>${q.passage?`<p class="skill-export-note">ارجع إلى النص ${passageNumber(q.passage)}: ${escape(bank.passages[q.passage].title)}</p>`:''}${visual(q)}<ol class="skill-export-options">${q.options.map(o=>`<li><span class="skill-export-choice">○</span> ${format(o)}</li>`).join('')}</ol>${key?`<div class="skill-export-answer"><strong>الإجابة: ${format(q.options[q.correct])}</strong><p>${format(q.explanation)}</p></div>`:'<div class="skill-export-writing">فسّر اختيارك: ______________________________________________________</div>'}</article>`).join('')}<p class="skill-export-link"><a href="${escape(new URL('#improvement/'+selection.grade+'/'+selection.subject+'/'+g.id,base).href)}">افتح التدريب وخطة هذه المهارة</a></p></section>`).join('')}<footer class="skill-export-footer">${mode} · ${gradeNames[selection.grade]} · ${subjectNames[selection.subject]}<br>منصة الترقية الإلكترونية · ${escape(new URL(base).hostname)}</footer></main>`;
  }
  function button(context={},options={},label='تنزيل أوراق المهارات') {
    if (!validPath(context.grade,context.subject)) return '';
    return `<button type="button" class="button light" data-skill-export="${escape(options.scope||'all')}" data-export-grade="${context.grade}" data-export-subject="${context.subject}"${options.week?` data-export-week="${Number(options.week)}"`:''}${options.questionId?` data-export-question="${escape(options.questionId)}"`:''}>${escape(label)}</button>`;
  }
  function toolbar(context) {
    return validPath(context?.grade,context?.subject)?`<section class="skill-export-entry"><div><h2>أوراق المهارات جاهزة لاختيارك</h2><p>نزّل المسار كاملًا، أو أسبوعًا محددًا، أو مهارة واحدة. نسخة الطالب ومفتاح المعلم في ملفين منفصلين.</p></div>${button(context)}</section>`:'';
  }
  function refreshPlans(root,context) {
    if (!root || !validPath(context?.grade,context?.subject)) return;
    if (!root.querySelector('.skill-export-entry')) root.querySelector('.plan-path-picker')?.insertAdjacentHTML('beforebegin',toolbar(context));
    for (const row of root.querySelectorAll('.plan-row')) if (!row.querySelector('[data-skill-export]')) row.querySelector('[data-library-week]')?.insertAdjacentHTML('beforebegin',button(context,{scope:'week',week:Number(row.dataset.week)},'تنزيل مهارات الأسبوع'));
    for (const control of root.querySelectorAll('[data-skill-export]')) {control.dataset.exportGrade=context.grade;control.dataset.exportSubject=context.subject;}
  }
  const api = {select,groupsFor,markup,button,toolbar,refreshPlans};
  window.NafsSkillExports = Object.freeze(api);
  if (typeof document==='undefined' || !document.addEventListener) return;
  let dialog=null, trigger=null, context=null, busy=false;
  const status = text => { const el=dialog?.querySelector('[data-export-status]');if(el)el.textContent=text; };
  function getSelection() {
    const form=dialog.querySelector('form');
    return select(context.bank,window.nafsActivities?.units()||[],window.nafsLearning?.getState()||{},
      {grade:context.grade,subject:context.subject,scope:form.elements.scope.value,week:form.elements.week.value,questionId:form.elements.skill.value},window.NafsImprovementCore);
  }
  function refresh() {
    const form=dialog.querySelector('form'),scope=form.elements.scope.value;
    form.querySelector('[data-export-week-field]').hidden=scope!=='week';form.querySelector('[data-export-skill-field]').hidden=scope!=='skill';
    try { const s=getSelection();status(`${s.scopeLabel} · ${number(s.groups.length)} مهارة · ${number(s.questions.length)} سؤالًا. ${form.elements.copy.value==='teacher'?'سيحتوي الملف على الإجابات وشروحها.':'نسخة الطالب دون الحلول.'}`);form.querySelectorAll('[data-export-run]').forEach(b=>b.disabled=busy); }
    catch {status('تعذّر تجهيز هذا النطاق. اختر مهارة أخرى أو أعد فتح التصدير بعد تحميل المحتوى.');form.querySelectorAll('[data-export-run]').forEach(b=>b.disabled=true);}
  }
  function open(source) {
    const c=window.nafsLearning?.context();
    if(!c?.bank || !validPath(source.dataset.exportGrade,source.dataset.exportSubject)){if(typeof toast==='function')toast('انتظر تحميل المحتوى ثم أعد المحاولة.');return;}
    if(busy)return;
    context={bank:c.bank,grade:source.dataset.exportGrade,subject:source.dataset.exportSubject};trigger=source;
    dialog?.remove();dialog=document.createElement('dialog');dialog.className='skill-export-dialog';dialog.setAttribute('aria-labelledby','skillExportTitle');
    const groups=groupsFor(context.bank.questions.filter(q=>q.grade===context.grade&&q.subject===context.subject&&!q.reassessment));
    if(!groups.length){if(typeof toast==='function')toast('لا توجد أسئلة في هذا المسار.');return;}
    const chosen=groups.find(g=>g.questions.some(q=>q.id===source.dataset.exportQuestion))?.id||groups[0].id;
    dialog.innerHTML=`<form><div class="skill-export-dialog-heading"><div><h2 id="skillExportTitle">تنزيل أوراق المهارات</h2><p>${gradeNames[context.grade]} · ${subjectNames[context.subject]}</p></div><button type="button" data-export-close aria-label="إغلاق التصدير">×</button></div><label>نطاق الملف<select name="scope"><option value="all">جميع المهارات المتاحة</option><option value="week">أسبوع محدد من الخطة</option><option value="skill">مهارة واحدة</option></select></label><label data-export-week-field hidden>الأسبوع<select name="week">${Array.from({length:10},(_,i)=>`<option value="${i+1}">الأسبوع ${number(i+1)}</option>`).join('')}</select></label><label data-export-skill-field hidden>المهارة<select name="skill">${groups.map(g=>`<option value="${escape(g.id)}">${escape(g.name)} — ${number(g.questions.length)} سؤالًا</option>`).join('')}</select></label><label>نسخة الملف<select name="copy"><option value="student">نسخة الطالب — دون الحلول</option><option value="teacher">مفتاح الإجابة للمعلم</option></select></label><p class="skill-export-status" data-export-status role="status" aria-live="polite"></p><div class="skill-export-dialog-actions"><button class="button primary" type="button" data-export-run="pdf">تنزيل PDF</button><button class="button light" type="button" data-export-run="print">معاينة للطباعة</button></div></form>`;
    document.body.append(dialog);const form=dialog.querySelector('form');form.elements.scope.value=source.dataset.skillExport||'all';form.elements.week.value=source.dataset.exportWeek||'1';form.elements.skill.value=chosen;
    form.onsubmit=e=>e.preventDefault();form.onchange=refresh;dialog.querySelector('[data-export-close]').onclick=()=>dialog.close();dialog.addEventListener('close',()=>trigger?.isConnected&&trigger.focus());
    refresh();dialog.showModal();
  }
  function renderSelection(selection) {
    return markup(selection,context.bank,{copy:dialog.querySelector('form').elements.copy.value,format:value=>window.nafsLearning?.numberSpan(value)||escape(value),visual:q=>{if(q.stimulus&&!window.NafsQuestionVisuals?.render)throw Error('visual_unavailable');return window.NafsQuestionVisuals?.render(q)||'';},baseUrl:new URL('/',location.href).href,school:typeof saved==='undefined'?'':saved.school,teacher:typeof saved==='undefined'?'':saved.teacher});
  }
  async function printDocument(html,title) {
    const win=window.open('','_blank');if(!win)throw Error('popup_blocked');
    const styles=['skill-exports.css?v=1','question-visuals.css?v=1'].map(path=>new URL(path,location.href).href);
    win.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title>${styles.map(href=>`<link rel="stylesheet" href="${escape(href)}">`).join('')}</head><body class="skill-export-preview"><nav class="skill-export-print-tools"><button id="skillPrint" disabled>جارٍ تجهيز الصفحات…</button><span>معاينة نسخة الطباعة</span></nav>${html}</body></html>`);win.document.close();
    let timer;try {
      const assets=async()=>{await Promise.all([...win.document.querySelectorAll('link[rel=stylesheet]')].map(link=>link.sheet?Promise.resolve():new Promise((resolve,reject)=>{link.onload=resolve;link.onerror=()=>reject(Error('stylesheet_unavailable'));})));await win.document.fonts.ready;await Promise.all([...win.document.images].map(img=>img.decode()));};
      await Promise.race([assets(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('print_timeout')),30000);})]);
      if(win.closed)return;const b=win.document.getElementById('skillPrint');b.disabled=false;b.textContent='طباعة / حفظ PDF';b.onclick=()=>win.print();
    } catch(error) {if(!win.closed){const b=win.document.getElementById('skillPrint');b.textContent='تعذّر تجهيز الصفحات. أغلق المعاينة وأعد المحاولة.';}throw error;}finally{clearTimeout(timer);}
  }
  async function run(kind) {
    if(busy)return;busy=true;const currentDialog=dialog;
    try {
      const s=getSelection(),html=renderSelection(s),copy=dialog.querySelector('form').elements.copy.value==='teacher'?'مفتاح-المعلم':'نسخة-الطالب';
      dialog.querySelectorAll('[data-export-run],select').forEach(b=>b.disabled=true);status('جارٍ تجهيز الملف…');
      if(kind==='print'){await printDocument(html,s.title);status('معاينة الطباعة جاهزة في النافذة الجديدة.');}
      else {if(!window.NafsExport?.pdf)throw Error('pdf_unavailable');await window.NafsExport.pdf({html,title:s.title,filename:s.title+'-'+copy,styles:['/skill-exports.css?v=1','/question-visuals.css?v=1'],current:()=>currentDialog===dialog&&dialog.open});if(currentDialog===dialog&&dialog.open)status('ملف PDF جاهز. استخدم زر التحميل أو المشاركة الظاهر.');}
    } catch(error){status(error?.message==='popup_blocked'?'اسمح بنافذة الطباعة، أو اختر تنزيل PDF.':'تعذّر تجهيز الملف. تحقق من الاتصال ثم أعد المحاولة.');}
    finally {busy=false;if(currentDialog===dialog)dialog.querySelectorAll('[data-export-run],select').forEach(b=>b.disabled=false);}
  }
  document.addEventListener('click',event=>{const button=event.target.closest?.('button');if(!button)return;if(button.hasAttribute('data-skill-export'))open(button);else if(button.hasAttribute('data-export-run')&&dialog?.contains(button))void run(button.dataset.exportRun);});
})();
