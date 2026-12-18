(() => {
 'use strict';
 const endpoint='/api/classroom/school';
 const accountRoot=document.querySelector('#schoolAccount');
 const workspace=document.querySelector('#schoolWorkspace');
 const status=document.querySelector('#schoolStatus');
 const grades={g3:'الثالث الابتدائي',g6:'السادس الابتدائي',g9:'الثالث المتوسط'};
 const subjects={math:'الرياضيات',reading:'القراءة',science:'العلوم'};
 const roles={teacher:'معلم',director:'قائد المدرسة'};
 const taskStates={planned:'مخططة',in_progress:'قيد التنفيذ',done:'مكتملة'};
 const events={
  school_created:'أُنشئت المدرسة',member_joined:'انضم عضو إلى المدرسة',member_revoked:'أُلغيت عضوية',member_left:'غادر عضو المدرسة',
  invite_created:'أُنشئت دعوة',
  assessment_shared:'نُشرت مشاركة صفية',assessment_unshared:'سُحبت مشاركة صفية',
  task_created:'أُنشئت مهمة تحسين',task_updated:'حُدثت مهمة تحسين',
 };
 const errors={
  login_required:'سجّل الدخول بحساب معلم، ثم افتح جاهزية المدرسة.',
  school_access_required:'لا تملك صلاحية عرض هذه المدرسة أو انتهت باقتها.',
  school_invite_unavailable:'الدعوة غير متاحة. تحقق من صلاحيتها ومن المقاعد المتاحة.',
  school_assessment_changed:'تغيّرت المشاركة. أعد فتح القائمة قبل المتابعة.',
  school_task_changed:'تغيّرت المهمة أو صلاحيتك. أعد فتح قائمة المهام.',
  school_skill_not_measured:'يلزم وجود نتيجة مجمّعة لهذه المهارة قبل إنشاء المهمة.',
  comparison_not_available:'لم تعد المقارنة متاحة في هذه المدرسة أو الفترة.',
  invalid_date:'اختر نطاقًا زمنيًا صالحًا للمقارنة.',
  invalid_school_filter:'مادة العلوم غير مشمولة في نافس للصف الثالث الابتدائي.',
  school_evidence_required:'أدخل عدد الطلاب (خمسة على الأقل) وفرص الإجابة والإجابات الصحيحة.',
  school_feature_disabled:'لوحة الجاهزية غير مفعلة في هذه البيئة.',
  invalid_portfolio_section:'تحقق من نص القسم (بحد أقصى ٢٠٠٠ حرف دون رموز تحكم).',
  portfolio_native_unavailable:'خدمة PDF المباشرة غير مفعّلة في هذه البيئة. استخدم الطباعة السريعة.',
  portfolio_native_busy:'يجري تجهيز ملف PDF آخر. أعد المحاولة بعد قليل.',
  portfolio_native_failed:'تعذّر تجهيز PDF بالطباعة المباشرة. أعد المحاولة أو استخدم الطباعة السريعة.',
  portfolio_native_too_large:'حجم ملف PDF يتجاوز حد التنزيل. اختر نطاقًا أصغر.',
  invalid_portfolio_document:'تعذّر التحقق من صفحات ملف المدرسة. أعد تجهيز الملف.',
  portfolio_revision_conflict:'تغيّر هذا القسم في جلسة أخرى. راجع النص المحفوظ ثم أعد الحفظ.',
 };
 const num=new Intl.NumberFormat('ar-SA',{maximumFractionDigits:1});
 const date=new Intl.DateTimeFormat('ar-SA',{calendar:'gregory',dateStyle:'medium'});
 const fmt=value=>num.format(value);
 const pct=(correct,total)=>total?fmt(100*correct/total)+'٪':'—';
 const label=(kind,value)=>kind[value]||value||'—';
 let context,selected='',sequence=0;
 const defaultFilters={grade:'',subject:'',days:'90'};
 const filters={...defaultFilters};
 const filterFields=[
  {name:'grade',label:'الصف',options:[['','كل الصفوف'],...Object.entries(grades)]},
  {name:'subject',label:'المادة',options:[['','كل المواد'],...Object.entries(subjects)]},
  {name:'days',label:'فترة التسليم',options:[['30','آخر ٣٠ يومًا'],['90','آخر ٩٠ يومًا'],['180','آخر ١٨٠ يومًا']]},
 ];
 let reportFilterScript;
 let disposeReport;
 let portfolio;
 let retainedPortfolio;
 let portfolioScope;

 function clearWorkspace() {
  if(portfolio)retainedPortfolio=portfolio.dirty()?{...portfolioScope,draft:portfolio.draft()}:undefined;
  portfolio?.dispose();
  portfolio=undefined;
  disposeReport?.();
  disposeReport=undefined;
  workspace.replaceChildren();
 }

 function loadReportFilters() {
  if (reportFilterScript) return reportFilterScript;
  reportFilterScript=new Promise(resolve=>{
   const script=el('script');
   script.src='/school-report-filters.js';
   script.onload=()=>resolve(window.NafsSchoolReportFilters?.mountSchoolReportFilters);
   script.onerror=()=>{script.remove();reportFilterScript=undefined;resolve(undefined);};
   document.head.append(script);
  });
  return reportFilterScript;
 }

 function el(tag,value,cls) {
  const node=document.createElement(tag);
  if (value!==undefined) node.textContent=value;
  if (cls) node.className=cls;
  return node;
 }
 function section(title,parent=workspace) {
  const block=el('section');
  block.append(el('h2',title));
  parent.append(block);
  return block;
 }
 function button(title,fn) {
  const control=el('button',title);
  control.type='button';
  if (fn) control.onclick=()=>action(control,fn);
  return control;
 }
 function field(title,control) {
  const node=el('label',title);
  node.append(control);
  return node;
 }
 function input(type,options={}) {
  const node=el('input');
  node.type=type;
  Object.assign(node,options);
  return node;
 }
 function select(options,value) {
  const node=el('select');
  for (const [key,title] of options) {
   const option=el('option',title);
   option.value=key;
   node.append(option);
  }
  if (value!==undefined) node.value=value;
  return node;
 }
 function notice(value,isError=false) {
  status.textContent=value;
  status.classList.toggle('school-error',isError);
 }
 function table(headings,rows,name) {
  const frame=el('div',undefined,'school-table');
  frame.tabIndex=0;
  frame.setAttribute('role','region');
  frame.setAttribute('aria-label',name);
  const table=el('table'),head=el('thead'),headRow=el('tr'),body=el('tbody');
  table.setAttribute('role','table');
  head.setAttribute('role','rowgroup');
  body.setAttribute('role','rowgroup');
  headRow.setAttribute('role','row');
  for (const heading of headings) {
   const cell=el('th',heading);
   cell.scope='col';
   cell.setAttribute('role','columnheader');
   headRow.append(cell);
  }
  head.append(headRow);
  for (const row of rows) {
   const tr=el('tr');
   tr.setAttribute('role','row');
   for (const [index,value] of row.entries()) {
    const td=el('td');
    td.setAttribute('role','cell');
    const title=el('span',headings[index],'school-mobile-label');
    title.setAttribute('aria-hidden','true');
    const content=el('span');
    content.append(value instanceof Node?value:document.createTextNode(String(value)));
    td.append(title,content);
    tr.append(td);
   }
   body.append(tr);
  }
  table.append(head,body);
  frame.append(table);
  return frame;
 }
 function newId() { return crypto.randomUUID().replaceAll('-',''); }
 async function api(path='',{method='GET',data,signal,responseType='json'}={}) {
  const response=await fetch(endpoint+path,{
   method,credentials:'same-origin',cache:'no-store',signal,
   headers:{...(data===undefined?{}:{'Content-Type':'application/json'}),
    ...(method==='GET'?{}:{'X-CSRF-Token':context.csrf})},
   ...(data===undefined?{}:{body:JSON.stringify(data)}),
  });
  if(response.ok&&responseType==='pdf')return response;
  const value=await response.json().catch(()=>({}));
  signal?.throwIfAborted();
  if (!response.ok) {
   if (response.status===401) {
    ++sequence;
    context=undefined;
    accountRoot.replaceChildren();
    clearWorkspace();
    notice(errors.login_required,true);
   }
   const error=new Error(errors[value.error]||(signal?'تعذّر تحديث التقرير. أعد المحاولة.':'تعذّرت العملية. حدّث الصفحة وحاول مجددًا.'));
   error.status=response.status;
   error.code=value.error;
   throw error;
  }
  return value;
 }
 async function action(control,fn) {
  if (control.disabled) return;
  control.disabled=true;
  try { await fn(); } catch (error) { notice(error.message,true); }
  finally { control.disabled=false; }
 }
 function formSubmit(form,title,fn) {
  const submit=button(title);
  submit.type='submit';
  form.append(submit);
  form.onsubmit=event=>{event.preventDefault();void action(submit,fn);};
  return form;
 }
 function schoolPath(id,suffix) { return '/schools/'+id+suffix; }

 function inviteControl(parent,schoolId,role) {
  const invite=el('form'),email=input('email',{required:true,maxLength:254,dir:'ltr',autocomplete:'off'});
  invite.append(field(role==='director'?'بريد قائد المدرسة':'بريد المعلم',email));
  parent.append(formSubmit(invite,'إنشاء دعوة',async()=>{
   await api(schoolPath(schoolId,'/invites'),{method:'POST',data:{role,email:email.value}});
   if (!parent.isConnected) return;
   invite.reset();
   notice('ستظهر الدعوة لصاحب البريد عند تسجيل الدخول بحسابه.');
  }));
 }

 function renderAccount() {
  accountRoot.replaceChildren();
  const membership=section('المدارس',accountRoot);
  membership.classList.add('school-no-print');
  if (context.inviteAddress) {
   const address=input('text',{readOnly:true,value:context.inviteAddress,dir:'ltr'});
   address.onfocus=()=>address.select();
   membership.append(field('عنوان دعوات حسابك في المعاينة الخاصة',address));
  }
  if (context.schools.length) {
   const chooser=select(context.schools.map(row=>[row.id,row.name+' · '+roles[row.role]+
    (row.active?'':row.legacyReadable?' · عرض التقارير':' · باقة غير نشطة')]),selected);
   chooser.onchange=()=>{
    if (portfolio?.dirty() && !window.confirm('لديك تدوين غير محفوظ في ملف المدرسة. هل تغادر المدرسة؟')) {chooser.value=selected;return;}
    selected=chooser.value;void renderWorkspace().catch(error=>notice(error.message,true));
   };
   membership.append(field('اختر المدرسة',chooser));
  } else {
   membership.append(el('p','تظهر الدعوات المرسلة إلى بريد حسابك هنا.'));
  }
  for (const invite of context.invitations) {
   const row=el('p',invite.name+' · '+roles[invite.role]+' ');
   row.append(button('قبول الدعوة',async()=>{
    const result=await api('/join',{method:'POST',data:{id:invite.id}});
    selected=result.schoolId;await load();notice('تم الانضمام إلى المدرسة.');
   }));
   membership.append(row);
  }
  if (!context.platformAdmin) return;
  const manager=section('إدارة المدارس',accountRoot);
  manager.classList.add('school-no-print');
  const create=el('form'),name=input('text',{required:true,maxLength:100});
  let requestId;
  name.oninput=()=>{requestId=undefined;};
  create.append(field('اسم المدرسة',name));
  manager.append(formSubmit(create,'إنشاء مدرسة',async()=>{
   requestId??=newId();
   await api('/schools',{method:'POST',data:{id:requestId,name:name.value}});
   await load();
   notice('أُنشئت المدرسة. فعّل الباقة لتوليد دعوة القائد.');
  }));
  for (const school of context.managed) {
   const block=el('details');
   block.append(el('summary',school.name+' · '+(school.active?'الباقة نشطة':'الباقة غير نشطة')));
   const plans=el('a','إدارة الباقة والمقاعد');
   plans.href='/plans?scope=school&id='+school.id;
   block.append(plans);
   if (school.active) inviteControl(block,school.id,'director');
   block.append(button('عرض الأعضاء',async()=>{
    const {members}=await api(schoolPath(school.id,'/members'));
    if (!block.isConnected) return;
    block.querySelector('.school-member-list')?.remove();
    const list=memberList(school,members);
    block.append(list);
   }));
   manager.append(block);
  }
 }

 function memberList(school,members) {
  const list=el('ul',undefined,'school-member-list school-list');
  for (const member of members) {
   const row=el('li');
   row.append(el('span',(member.name||'عضو')+' · '+roles[member.role]+' '));
   if (member.role==='teacher'||context.platformAdmin) row.append(button('إلغاء العضوية',async()=>{
    await api(schoolPath(school.id,'/members/'+member.id),{method:'DELETE'});
    row.remove();
    notice('أُلغيت العضوية وأزيلت مشاركاتها من لوحة المدرسة.');
    if (selected===school.id) await renderWorkspace();
   }));
   list.append(row);
  }
  if (!members.length) list.append(el('li','لا توجد عضويات نشطة.'));
  return list;
 }

 async function renderTeacher(school,current) {
  const path=schoolPath(school.id,'/assignments');
  const [{assignments},taskData]=await Promise.all([
   api(path),school.active?api(schoolPath(school.id,'/tasks')):Promise.resolve({tasks:[],growthSummary:null}),
  ]);
  const {tasks,growthSummary}=taskData;
  if (current!==sequence) return;
  const shares=section('مشاركة نتائج الاختبارات');
  shares.classList.add('school-no-print');
  shares.append(el('p','تظهر للقائد النتائج المجمعة فقط. تُحجب الأعداد حين تقل التسليمات النهائية عن خمسة.'));
  const automatic=input('checkbox',{checked:Boolean(school.autoShare)});
  automatic.onchange=async()=>{
   automatic.disabled=true;
   try {
    const result=await api(schoolPath(school.id,'/preference'),{method:'PUT',data:{autoShare:automatic.checked}});
    school.autoShare=result.autoShare;
    notice(result.autoShare?'ستُشارك نتائج الاختبارات التي تنشئها من الآن.':'أُوقفت مشاركة الاختبارات الجديدة تلقائيًا.');
   } catch (error) {automatic.checked=Boolean(school.autoShare);notice(error.message,true);}
   finally {automatic.disabled=false;}
  };
  if (school.active||automatic.checked) shares.append(field('مشاركة الاختبارات الجديدة تلقائيًا',automatic));
  if (assignments.length) shares.append(table(['اختبارك','الصف والمادة','المشاركة'],assignments.map(item=>[
   item.title+' · '+item.className+(item.cohort?' · فصل '+item.cohort.slice(0,6).toUpperCase():''),
   label(grades,item.grade)+' · '+label(subjects,item.subject),
   button(item.shared?'سحب من المدرسة':'مشاركة مع المدرسة',async()=>{
    await api(path+'/'+item.id,{method:'PUT',data:{shared:!item.shared}});
    if (current!==sequence) return;
    await renderWorkspace();
    notice(item.shared?'سُحبت نتائج الاختبار.':'شوركت النتائج المجمعة مع قائد المدرسة.');
   }),
  ]),'اختبارات المعلم'));
  else shares.append(el('p',school.active?'أنشئ اختبارًا من لوحة المعلم ليظهر هنا.':'لا توجد مشاركات يمكن سحبها.'));
  if (school.active) renderTasks(school,tasks,growthSummary);
  shares.append(button('مغادرة المدرسة',async()=>{
   if (!window.confirm('هل تريد مغادرة المدرسة وسحب مشاركاتك الصفية؟')) return;
   await api(schoolPath(school.id,'/membership'),{method:'DELETE'});
   await load();notice('غادرت المدرسة وسُحبت مشاركاتك.');
  }));
 }

 function renderGrowthBadge(task) {
  if (task.state !== 'done' || !Number.isInteger(task.evidenceOpportunities)) return null;
  const g = task.growth;
  const small = g ? g.smallSample : (task.baselineOpportunities < 10 || task.evidenceOpportunities < 10);
  if (small) {
   const badge = el('span', 'عينة صغيرة (< ١٠ فرص) — لا تُحسب نسبة تحسن', 'school-growth-badge');
   badge.dataset.dir = 'small_sample';
   return badge;
  }
  const delta = g && typeof g.deltaPoints === 'number'
   ? g.deltaPoints
   : Math.round(((task.evidenceCorrect * 100) / task.evidenceOpportunities - (task.baselineCorrect * 100) / task.baselineOpportunities) * 10) / 10;
  const dir = g?.direction || (delta >= 3 ? 'improved' : delta <= -3 ? 'declined' : 'steady');
  const sign = delta > 0 ? '+' + fmt(delta) : delta < 0 ? '−' + fmt(Math.abs(delta)) : '٠';
  const word = dir === 'improved' ? 'تحسن' : dir === 'declined' ? 'تراجع' : 'ثابت';
  const badge = el('span', 'الأثر (قبل ← بعد): ' + sign + ' نقطة مئوية · ' + word, 'school-growth-badge');
  badge.dataset.dir = dir;
  return badge;
 }

 function renderTasks(school,tasks,growthSummary) {
  const block=section('خطة التحسين والمتابعة');
  block.append(el('p','تشمل الخطة مهام المدرسة كلها. مرشحات التقرير تخص المقارنة الصفية وتحليل المهارات.','school-print-note'));
  if (!tasks.length) {block.append(el('p','لا توجد مهام متابعة بعد.'));return;}
  const complete=tasks.filter(task=>task.state==='done').length;
  block.append(el('p','المهام المكتملة '+fmt(complete)+' من '+fmt(tasks.length)));
  if (complete > 0) {
   const disclaimer = growthSummary?.disclaimer || 'مؤشر تدريب صفي داخلي لمتابعة التحسن؛ لا يمثل نتيجة اختبار نافس الوطني.';
   block.append(el('p', disclaimer, 'school-growth-disclaimer'));
   if (growthSummary) {
    const grid = el('div', undefined, 'school-growth-summary');
    const items = [
     ['مهارات متحسنة', growthSummary.improvedCount],
     ['مهارات ثابتة', growthSummary.steadyCount],
     ['مهارات متراجعة', growthSummary.declinedCount],
     ['عينات صغيرة (< ١٠ فرص)', growthSummary.smallSampleCount],
    ];
    for (const [title, count] of items) {
     const card = el('div', undefined, 'school-growth-stat');
     card.append(el('strong', fmt(count || 0)), el('span', title));
     grid.append(card);
    }
    block.append(grid);
   }
  }
  for (const task of tasks) {
   const detail=el('details');
   detail.open=true;
   detail.append(
    el('summary',task.skill+' · '+taskStates[task.state]),
    el('p',task.action),
    el('p','الموعد '+date.format(task.dueAt)+' · المسؤول '+(task.assignee||'غير متاح')),
    el('p','القياس الأول '+fmt(task.baselineCorrect)+' من '+fmt(task.baselineOpportunities)+' ('+pct(task.baselineCorrect,task.baselineOpportunities)+') خلال '+fmt(task.baselineDays)+' يومًا'),
   );
   if (task.state==='done') {
    detail.append(el('p','شاهد التنفيذ المسجّل '+fmt(task.evidenceCorrect)+' من '+fmt(task.evidenceOpportunities)+' ('+pct(task.evidenceCorrect,task.evidenceOpportunities)+') عبر '+fmt(task.evidenceLearners)+' طلاب'));
    const growthBadge = renderGrowthBadge(task);
    if (growthBadge) {
     const wrap = el('p');
     wrap.append(growthBadge);
     detail.append(wrap);
    }
   }
   const path=schoolPath(school.id,'/tasks/'+task.id);
   if (task.state==='planned') detail.append(button('بدء التنفيذ',async()=>{
    await api(path,{method:'PATCH',data:{state:'in_progress',expectedUpdatedAt:task.updatedAt}});
    await renderWorkspace();notice('بدأ تنفيذ المهمة.');
   }));
   if (task.state==='in_progress') {
    const form=el('form'),learners=input('number',{required:true,min:5,max:5000}),
     opportunities=input('number',{required:true,min:5,max:300000}),correct=input('number',{required:true,min:0,max:300000});
    form.append(field('عدد الطلاب',learners),field('فرص الإجابة',opportunities),field('الإجابات الصحيحة',correct));
    detail.append(formSubmit(form,'تسجيل الشاهد وإكمال المهمة',async()=>{
     await api(path,{method:'PATCH',data:{state:'done',expectedUpdatedAt:task.updatedAt,
      evidence:{learners:learners.valueAsNumber,opportunities:opportunities.valueAsNumber,correct:correct.valueAsNumber}}});
     await renderWorkspace();notice('حُفظ شاهد التنفيذ المجمّع.');
    }));
   }
   block.append(detail);
  }
 }

 function taskDraft(block,school,skill,members) {
  block.querySelector('form')?.remove();
  const teachers=members.filter(member=>member.role==='teacher');
  if (!teachers.length) {notice('ادعُ معلماً إلى المدرسة لتعيين المسؤول عن المهمة.',true);return;}
  const form=el('form'),assignee=select(teachers.map(member=>[member.id,member.name||'معلم'])),
   due=input('date',{required:true}),instruction=el('textarea');
  const tomorrow=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh'}).format(new Date(Date.now()+86400000));
  due.value=tomorrow;
  instruction.required=true;
  instruction.maxLength=600;
  form.append(el('p',skill.skill),field('المسؤول',assignee),field('موعد التنفيذ',due),field('الإجراء دون أسماء طلاب',instruction));
  let pendingKey='',pendingId='';
  block.append(formSubmit(form,'حفظ المهمة',async()=>{
   const dueAt=Date.parse(due.value+'T23:59:59+03:00');
   const key=JSON.stringify([assignee.value,due.value,instruction.value.trim(),filters.days]);
   if (key!==pendingKey) {pendingKey=key;pendingId=newId();}
   await api(schoolPath(school.id,'/tasks'),{method:'POST',data:{
    id:pendingId,assigneeId:assignee.value,grade:skill.grade,subject:skill.subject,
    domain:skill.domain||'',skill:skill.skill,action:instruction.value,dueAt,days:Number(filters.days),
   }});
   await renderWorkspace();notice('حُفظت مهمة التحسين.');
  }));
  instruction.focus();
 }

 function reportView(root,school,report,members) {
  root.replaceChildren();
  const block=section('مقارنة المشاركات الصفية',root);
  const scope=filterFields.map(item=>item.options.find(([key])=>key===filters[item.name])?.[1]).filter(Boolean);
  block.append(el('p',scope.join(' · '),'school-muted'));
  block.append(el('p','تُحسب النسب من فرص الإجابة بعد التسليم النهائي، وتشمل المتروك. تظهر الأسماء الرمزية للمشاركات الصفية.'));
  if (report.limited) block.append(el('p','عُرضت أحدث ٤٠ مشاركة. استخدم الصف أو المادة لتضييق المقارنة.'));
  if (!report.cohorts.length) block.append(el('p','لا توجد اختبارات مشتركة تطابق الصف والمادة.'));
  else block.append(table(['المشاركة','الصف والمادة','التسليمات','صحيح من الفرص','النسبة'],report.cohorts.map(cohort=>{
   const total=cohort.items.reduce((n,item)=>n+item.opportunities,0),correct=cohort.items.reduce((n,item)=>n+item.correct,0);
   const hidden=cohort.submitted===null;
   const measured=hidden?'محجوب':total?fmt(correct)+' من '+fmt(total):'لا توجد فرص إجابة';
   const rate=hidden?'محجوبة':total?pct(correct,total):'لا تُحسب';
   return ['فصل '+cohort.cohort.slice(0,6).toUpperCase(),label(grades,cohort.grade)+' · '+label(subjects,cohort.subject),
    hidden?'دون الحد الأدنى':fmt(cohort.submitted),measured,rate];
  }),'المقارنة الصفية'));
  if (!report.skills.length) return;
  const skills=section('المهارات ذات الأولوية',root);
  const order=[...report.skills].sort((a,b)=>a.correct/a.opportunities-b.correct/b.opportunities);
  const draft=school.active?section('مهمة تحسين جديدة',root):null;
  if(draft){draft.classList.add('school-no-print');draft.hidden=true;}
  const headings=['المهارة','الصف والمادة','صحيح من الفرص','المتروك','النسبة'];
  if(draft)headings.push('متابعة');
  const skillTable=table(headings,order.map(skill=>{
   const row=[skill.skill,label(grades,skill.grade)+' · '+label(subjects,skill.subject),fmt(skill.correct)+' من '+fmt(skill.opportunities),
    fmt(skill.unanswered),pct(skill.correct,skill.opportunities)];
   if(draft)row.push(report.limited&&(!filters.grade||!filters.subject)?'حدد الصف والمادة':
    button('إنشاء مهمة',()=>{draft.hidden=false;taskDraft(draft,school,skill,members);}));
   return row;
  }),'أولوية المهارات');
  skillTable.classList.add('school-skill-table');
  skills.append(skillTable);
  const items=el('details',undefined,'school-item-breakdown');
  items.append(el('summary','تحليل مفردات الاختبارات'));
  for (const cohort of report.cohorts.filter(row=>row.items.length)) {
   const group=el('details');
   group.append(el('summary','فصل '+cohort.cohort.slice(0,6).toUpperCase()));
   group.append(table(['البند','المهارة','صحيح من الفرص','المتروك','بمساعدة'],cohort.items.map(item=>[
    fmt(item.position),item.skill,fmt(item.correct)+' من '+fmt(item.opportunities),fmt(item.unanswered),fmt(item.assisted),
   ]),'تحليل المفردات'));
   items.append(group);
  }
  skills.append(items);
 }

 function directorReport(school,report,members,current) {
  const controls=section('مرشحات التقرير');
  controls.classList.add('school-no-print');
  const host=el('div');
  const print=button('طباعة التقرير',()=>window.print());
  const results=el('div');
  const comparisons=el('div',undefined,'school-no-print school-paired-reports');
  const lifetime=new AbortController();
  let unmount;
  disposeReport=()=>{lifetime.abort();unmount?.();};
  controls.append(host,print);
  workspace.append(results,comparisons);
  reportView(results,school,report,members);
  showPairedReports();

  function showPairedReports() {
   comparisons.replaceChildren();
   const cardLink=el('a','تحليل بطاقة نافس الرسمية واستخراج المؤشرات');
   cardLink.href='/school-plan#card-review';
   const plan=el('a','خطة الأسبوعين للمدرسة');
   plan.href='/school-plan';
   comparisons.append(cardLink,' · ',plan);
   if(typeof mountSchoolReassessments!=='function')return;
   const pairFilters=el('form');
   pairFilters.setAttribute('aria-label','فترة إعادة القياس');
   const from=input('date',{name:'from'}),to=input('date',{name:'to'});
   const reportHost=el('div');
   let applied={grade:filters.grade,subject:filters.subject,days:filters.days};
   const comparisonPath=schoolPath(school.id,'').replace(/\/$/,'');
   function loadPairs() {
    reportHost.replaceChildren();
    const query=(extra={})=>{
     const params=new URLSearchParams({...applied,...extra});
     for(const [key,value] of [...params])if(!value)params.delete(key);
     return '?'+params;
    };
    mountSchoolReassessments(reportHost,
     path=>api(comparisonPath+path,{signal:lifetime.signal}),query,grades,subjects,
     {endpoint:endpoint+comparisonPath,filterForm:pairFilters,schoolName:school.name});
   }
   pairFilters.append(field('بداية فترة إعادة القياس',from),field('نهاية فترة إعادة القياس',to));
   comparisons.append(formSubmit(pairFilters,'تطبيق فترة إعادة القياس',async()=>{
    const {grade,subject,days}=filters;
    applied=from.value||to.value?{grade,subject,from:from.value,to:to.value}:{grade,subject,days};
    loadPairs();
   }),reportHost);
   loadPairs();
  }

  async function apply(next) {
   if (current!==sequence) return;
   print.disabled=true;
   results.inert=true;
   try {
    const updated=await api(schoolPath(school.id,'/report?'+new URLSearchParams(next)),{signal:lifetime.signal});
    if (current!==sequence) return;
    Object.assign(filters,next);
    reportView(results,school,updated,members);
    showPairedReports();
   } catch (error) {
    if (lifetime.signal.aborted||current!==sequence) return;
    if (error.status===403) {
     clearWorkspace();
     notice(error.message,true);
     return;
    }
    const message=error instanceof TypeError?'تعذّر الاتصال بالمدرسة. تحقّق من الاتصال وأعد المحاولة.':error.message;
    throw Error(message+' ما زال التقرير يعرض نتائج المرشحات السابقة.');
   } finally {
    print.disabled=false;
    results.inert=false;
   }
  }

  const form=el('form');
  form.setAttribute('aria-label','مرشحات التقرير');
  const nativeFields=filterFields.map(item=>[item,select(item.options,filters[item.name])]);
  const gradeSelect=nativeFields.find(([item])=>item.name==='grade')?.[1];
  const subjectSelect=nativeFields.find(([item])=>item.name==='subject')?.[1];
  if (gradeSelect && subjectSelect) {
   const syncNativeSubjects=()=>{
    const isG3=gradeSelect.value==='g3';
    const sci=subjectSelect.querySelector('option[value="science"]');
    if (sci) {sci.disabled=isG3;sci.hidden=isG3;}
    if (isG3 && subjectSelect.value==='science') subjectSelect.value='';
   };
   gradeSelect.addEventListener('change',syncNativeSubjects);
   syncNativeSubjects();
  }
  for (const [item,control] of nativeFields) form.append(field(item.label,control));
  host.append(formSubmit(form,'تطبيق المرشحات',async()=>{
   const next=Object.fromEntries(nativeFields.map(([item,control])=>[item.name,control.value]));
   await apply(next);
  }));
  let nativeInUse=false;
  form.addEventListener('focusin',()=>{nativeInUse=true;},{once:true});
  form.addEventListener('submit',()=>{nativeInUse=true;},{once:true});
  void loadReportFilters().then(mount=>{
   if (typeof mount!=='function'||!host.isConnected||nativeInUse) return;
   unmount=mount(host,{fields:filterFields,initialFilters:filters,resetFilters:defaultFilters,apply});
  });
 }

 async function renderDirector(school,current) {
  const query=new URLSearchParams(filters);
  if(school.legacyReadable&&!school.active){
   const report=await api(schoolPath(school.id,'/report?'+query));
   if(current===sequence)directorReport(school,report,[],current);
   return;
  }
  const [report,{members},taskData,{events:history}]=await Promise.all([
   api(schoolPath(school.id,'/report?'+query)),api(schoolPath(school.id,'/members')),
   api(schoolPath(school.id,'/tasks')),api(schoolPath(school.id,'/history')),
  ]);
  const {tasks,growthSummary}=taskData;
  if (current!==sequence) return;
  const quickNav=el('nav',undefined,'school-quick-jump school-no-print');
  quickNav.setAttribute('aria-label','الانتقال السريع لأقسام المدرسة');
  workspace.append(quickNav);
  let portfolioRoot;
  if (window.NafesSchoolPortfolio?.mount) {
   portfolioRoot=el('section');
   workspace.append(portfolioRoot);
   const retained=retainedPortfolio?.session===context.csrf&&retainedPortfolio.school===school.id?retainedPortfolio.draft:undefined;
   portfolioScope={session:context.csrf,school:school.id};
   retainedPortfolio=undefined;
   portfolio=window.NafesSchoolPortfolio.mount(portfolioRoot,school,(suffix,options)=>api(schoolPath(school.id,suffix),options),retained,context.csrf);
  }
  const beforeReport=workspace.children.length;
  directorReport(school,report,members,current);
  const reportBlock=workspace.children[beforeReport];
  if (reportBlock && !reportBlock.id) reportBlock.id='school-report-section';
  const beforeTasks=workspace.children.length;
  renderTasks(school,tasks,growthSummary);
  const tasksBlock=workspace.children[beforeTasks];
  if (tasksBlock && !tasksBlock.id) tasksBlock.id='school-tasks-section';
  const users=section('الأعضاء والمقاعد');
  users.id='school-members-section';
  users.classList.add('school-no-print');
  users.append(el('p','المقاعد المستخدمة '+fmt(members.filter(member=>member.role==='teacher').length)+' من '+fmt(school.seats)));
  inviteControl(users,school.id,'teacher');
  users.append(memberList(school,members));
  const log=section('سجل عمليات المدرسة');
  log.id='school-log-section';
  log.classList.add('school-no-print');
  const list=el('ul',undefined,'school-list');
  for (const event of history) list.append(el('li',date.format(event.occurredAt)+' · '+label(events,event.action)));
  log.append(list);
  for (const [id,title] of [
   [portfolioRoot?.id||'school-portfolio','ملف نافس المدرسي PDF'],
   ['school-report-section','مقارنة المشاركات والتقارير'],
   ['school-tasks-section','خطة التحسين والمتابعة'],
   ['school-members-section','الأعضاء والمقاعد'],
   ['school-log-section','سجل العمليات'],
  ]) {
   const targetEl=document.getElementById(id);
   if (!targetEl) continue;
   const jump=el('a',title);jump.href='#'+id;quickNav.append(jump);
  }
  if (!quickNav.childElementCount) quickNav.remove();
 }

 function localPortfolioKey(){
  return 'nafs-school-portfolio-local-v2:'+(context?.teacherId||context?.teacher?.id||'guest')+':'+(selected||'default');
 }
 function readLocalPortfolio(){
  try{
   const raw=JSON.parse(localStorage.getItem(localPortfolioKey())||'null');
   if(raw&&Array.isArray(raw.sections))return raw;
  }catch{}
  return {schoolName:'مدرستي — مسودة ملف نافس المدرسي',sections:[]};
 }
 function writeLocalPortfolio(data){
  try{localStorage.setItem(localPortfolioKey(),JSON.stringify(data));}catch{}
 }
 function localPortfolioAdapter(localSchool){
  return async (suffix,options={})=>{
   const state=readLocalPortfolio();
   if(suffix==='/portfolio'&&(!options.method||options.method==='GET')){
    return {sections:state.sections};
   }
   if(suffix==='/portfolio'&&options.method==='PUT'){
    const {key,text}=options.data||{};
    const cleaned=String(text??'').trim();
    if(cleaned.length>2000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069]/.test(cleaned)){
     throw new Error(errors.invalid_portfolio_section);
    }
    const existing=state.sections.find(s=>s.key===key);
    const nextRev=(existing?.revision||0)+1;
    const row={key,text:cleaned,revision:nextRev};
    state.sections=state.sections.filter(s=>s.key!==key).concat(row);
    state.schoolName=localSchool.name;
    writeLocalPortfolio(state);
    return row;
   }
   if(suffix.startsWith('/report')){
    return {limited:false,cohorts:[],skills:[]};
   }
   if(suffix==='/tasks'){
    return {tasks:[],growthSummary:null};
   }
   return {};
  };
 }
 function mountLocalPortfolioWorkspace(reasonNote){
  if(!window.NafesSchoolPortfolio?.mount||document.getElementById('school-portfolio'))return;
  const state=readLocalPortfolio();
  const localSchool={id:'local-preview',name:state.schoolName||'مدرستي — مسودة ملف نافس المدرسي'};
  const banner=section('ملف نافس المدرسي التفاعلي (١٤ قسمًا) · وضع التجهيز المحلي');
  banner.classList.add('school-no-print','school-local-portfolio-banner');
  banner.append(
   el('p',(reasonNote||'يمكنك الآن استعراض وتعبئة أقسام ملف نافس المدرسي الـ ١٤ وطباعتها A4 أو حفظ نسخة HTML دون اتصال.')+' لا تُدرج في هذا الوضع المحلي أي أرقام طلاب أو نسب تحسن افتراضية؛ وتظهر البيانات المجمّعة الحقيقية تلقائيًا عند تسجيل الدخول بحساب قائد المدرسة.')
  );
  const nameInput=input('text',{value:localSchool.name,maxLength:100,placeholder:'اكتب اسم المدرسة ليظهر على غلاف ملف نافس'});
  nameInput.onchange=()=>{
   const v=nameInput.value.trim()||'مدرستي — مسودة ملف نافس المدرسي';
   localSchool.name=v;
   const cur=readLocalPortfolio();cur.schoolName=v;writeLocalPortfolio(cur);
   notice('حُفظ اسم المدرسة في غلاف مسودة ملف نافس على هذا المتصفح.');
  };
  const actionsRow=el('div',undefined,'school-local-actions');
  const loginLink=el('a','تسجيل الدخول بحساب المعلم / قائد المدرسة');
  loginLink.href='/classroom';
  const cardLink=el('a','تحليل بطاقة نافس الرسمية');
  cardLink.href='/school-plan#card-review';
  const planLink=el('a','أداة خطة التدخل لأسبوعين');
  planLink.href='/school-plan';
  actionsRow.append(field('اسم المدرسة على غلاف المسودة',nameInput),loginLink,cardLink,planLink);
  banner.append(actionsRow);
  const portfolioRoot=el('section');
  workspace.append(portfolioRoot);
  portfolioScope={session:'local',school:localSchool.id};
  portfolio=window.NafesSchoolPortfolio.mount(portfolioRoot,localSchool,localPortfolioAdapter(localSchool),undefined,'local');
 }

 async function renderWorkspace() {
  const current=++sequence;
  clearWorkspace();
  const school=context?.schools.find(row=>row.id===selected);
  if (!school) {
   mountLocalPortfolioWorkspace('لا توجد مدرسة مفعّلة مرتبطة بهذا الحساب بعد — يمكنك تجهيز وطباعة ملف نافس المدرسي (١٤ قسمًا) محليًا الآن أو قبول دعوة المدرسة.');
   return;
  }
  workspace.append(el('h2',school.name));
  if (school.legacyReadable&&!school.active) {
   workspace.append(el('p','تقارير المدرسة الحالية متاحة للعرض. يتطلب إنشاء مهام أو إدارة المشاركات تفعيل باقة المدرسة.'));
  } else if (!school.active) {
   workspace.append(el('p','انتهت باقة المدرسة أو لم تفعّل بعد.'));
   if (school.role==='director') {
    mountLocalPortfolioWorkspace('باقة المدرسة غير نشطة حاليًا — يمكنك متابعة تجهيز وطباعة ملف نافس المدرسي (١٤ قسمًا) في الوضع المحلي.');
    return;
   }
  }
  notice('جارٍ تحميل بيانات المدرسة…');
  await (school.role==='director'?renderDirector(school,current):renderTeacher(school,current));
  if (school.role!=='director'&&!document.getElementById('school-portfolio')) {
   mountLocalPortfolioWorkspace('أنت مسجّل كمعلم في المدرسة — يمكنك استعراض وتجهيز مسودة ملف نافس المدرسي (١٤ قسمًا) وطباعتها A4.');
  }
  if (current===sequence) notice('');
 }

 async function load() {
  const current=++sequence;
  context=undefined;
  accountRoot.replaceChildren();clearWorkspace();
  const next=await api();
  if (current!==sequence) return;
  context=next;
  if (!context.schools.some(school=>school.id===selected)) selected=context.schools[0]?.id||'';
  renderAccount();
  notice('');
  await renderWorkspace();
 }
 function refresh() {
  void load().catch(error=>{
   if(!document.getElementById('school-portfolio')){
    notice('');
    mountLocalPortfolioWorkspace('وضع المعاينة والتجهيز المباشر بدون تسجيل دخول — يمكنك استعراض وتعديل وطباعة ملف نافس المدرسي (١٤ قسمًا) A4 الآن، أو تسجيل الدخول بحساب قائد المدرسة لمزامنة مؤشرات الجاهزية والنتائج المجمّعة.');
   } else {
    notice(error.message,true);
   }
  });
 }
 document.addEventListener('visibilitychange',()=>{
  if (document.body.classList.contains('school-portfolio-printing')) return;
  if (document.hidden) {
   ++sequence;
   context=undefined;
   accountRoot.replaceChildren();clearWorkspace();
  } else refresh();
 });
 window.addEventListener('pageshow',event=>{if(event.persisted)refresh();});
 refresh();
})();
