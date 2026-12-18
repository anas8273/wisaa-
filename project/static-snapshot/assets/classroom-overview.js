'use strict';
// Operational reporting uses only the signed-in teacher's returned assignment list.
(() => {
 const grades={g3:'الثالث الابتدائي',g6:'السادس الابتدائي',g9:'الثالث المتوسط'};
 const subjects={math:'الرياضيات',reading:'القراءة',science:'العلوم'};
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const number=value=>new Intl.NumberFormat('ar-SA',{maximumFractionDigits:1}).format(value);
 const date=value=>new Intl.DateTimeFormat('ar-SA',{dateStyle:'medium',timeZone:'Asia/Riyadh'}).format(new Date(value));
 const percent=(part,whole)=>whole?100*part/whole:null;
 const pct=value=>value===null?'—':number(value)+'٪';
 function dayBoundary(value,end=false){
  if(!value)return null;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error('اختر تاريخًا صحيحًا.');
  const start=Date.parse(value+'T00:00:00+03:00');
  if(!Number.isFinite(start)||new Date(start+10800000).toISOString().slice(0,10)!==value)throw Error('اختر تاريخًا صحيحًا.');
  return start+(end?86400000:0);
 }
 function summarize(input,filters={},now=Date.now()){
  const from=dayBoundary(filters.from),until=dayBoundary(filters.to,true);
  if(from!==null&&until!==null&&from>=until)throw Error('تاريخ البداية يجب أن يسبق نهاية الفترة أو يساويها.');
  const seen=new Set();
  const source=input.filter(a=>!a.archived).map(a=>{
   if(!a.id||seen.has(a.id))throw Error('توجد تكليفات مكررة. حدّث البيانات قبل إعداد التقرير.');
   seen.add(a.id);
   const students=Number(a.students),submitted=Number(a.submitted),createdAt=Number(a.createdAt);
   if(!Number.isInteger(students)||students<0||!Number.isInteger(submitted)||submitted<0||submitted>students||!Number.isFinite(createdAt))throw Error('تعذّر التحقق من أعداد المشاركات. حدّث لوحة المعلم وأعد المحاولة.');
   const expired=a.dueAt!==null&&a.dueAt!==undefined&&Number(a.dueAt)<now;
   const manual=typeof a.manuallyClosed==='boolean'?a.manuallyClosed:!!a.closed&&!expired;
   return {...a,students,submitted,createdAt,pending:students-submitted,deadlinePassed:expired,state:manual?'closed':expired?'expired':'open'};
  });
  const rows=source.filter(a=>(!filters.grade||a.grade===filters.grade)&&(!filters.subject||a.subject===filters.subject)&&(!filters.className||a.className===filters.className)&&(from===null||a.createdAt>=from)&&(until===null||a.createdAt<until));
  const total=rows.reduce((out,a)=>{out.students+=a.students;out.submitted+=a.submitted;out.pending+=a.pending;out[a.state]++;if(a.deadlinePassed)out.overdue+=a.pending;return out;},{students:0,submitted:0,pending:0,open:0,closed:0,expired:0,overdue:0});
  const byPath=[];
  for(const grade of Object.keys(grades))for(const subject of Object.keys(subjects)){
   const selected=rows.filter(a=>a.grade===grade&&a.subject===subject);if(!selected.length)continue;
   const students=selected.reduce((n,a)=>n+a.students,0),submitted=selected.reduce((n,a)=>n+a.submitted,0);
   byPath.push({grade,subject,assignments:selected.length,students,submitted,pending:students-submitted,completion:percent(submitted,students)});
  }
  return {rows,sourceCount:source.length,count:rows.length,...total,completion:percent(total.submitted,total.students),byPath,filters:{...filters},generatedAt:now};
 }
 const stateLabel=value=>({open:'يستقبل الإجابات',closed:'مغلق يدويًا',expired:'انتهى الموعد'}[value]);
 function scopeText(model){
  const f=model.filters;
  return [f.grade?grades[f.grade]:'جميع الصفوف',f.subject?subjects[f.subject]:'جميع المواد',f.className||'جميع المجموعات',f.from?'من '+f.from:'من أول تكليف معروض',f.to?'حتى '+f.to:'حتى تاريخ التقرير'].join(' · ');
 }
 function markup(model,teacher,{details=true}={}){
  const stats=[['التكليفات',model.count],['المشاركات المسجّلة',model.students],['التسليمات النهائية',model.submitted],['بانتظار التسليم',model.pending]];
  return `<article class="operations-report"><header class="operations-identity"><div><b>المملكة العربية السعودية</b><span>وزارة التعليم</span><strong>${esc(teacher.school||'المدرسة')}</strong></div><div class="operations-moe"><img src="/education-logo.png" alt="وزارة التعليم"></div><div><b>نافِس</b><span>متابعة تنفيذ التكليفات</span></div></header><section class="report-head"><span class="eyebrow">تقرير المتابعة للإدارة المدرسية</span><h1>تنفيذ التدريب ومتابعة التسليم</h1><p>${esc(scopeText(model))}</p><p class="report-note">المدرسة: ${esc(teacher.school||'—')} · معدّ التقرير: ${esc(teacher.name||'—')} · أُعدّ: ${date(model.generatedAt)} (الرياض)</p></section><div class="metrics report-metrics">${stats.map(([label,value])=>`<div class="metric"><span>${label}</span><strong>${number(value)}</strong></div>`).join('')}</div><section class="panel"><h2>مؤشرات التنفيذ</h2><div class="operations-status"><p><b>${number(model.open)}</b> تكليف يستقبل الإجابات</p><p><b>${number(model.expired)}</b> انتهى موعده</p><p><b>${number(model.closed)}</b> مغلق يدويًا</p><p><b>${pct(model.completion)}</b> نسبة التسليم من المشاركات المسجّلة</p></div><p class="report-note">${model.overdue?number(model.overdue)+' مشاركة دون تسليم في تكليفات انتهى موعدها؛ راجع أسباب عدم الإكمال.':'لا توجد مشاركات بانتظار التسليم في تكليفات انتهى موعدها ضمن هذا النطاق.'}</p></section><section class="panel"><h2>التنفيذ حسب الصف والمادة</h2>${model.byPath.length?`<div class="table-wrap"><table><thead><tr><th>المسار</th><th>تكليفات</th><th>مشاركات</th><th>تسليمات</th><th>نسبة التسليم</th></tr></thead><tbody>${model.byPath.map(row=>`<tr><td>${grades[row.grade]} · ${subjects[row.subject]}</td><td>${number(row.assignments)}</td><td>${number(row.students)}</td><td>${number(row.submitted)}</td><td>${pct(row.completion)}</td></tr>`).join('')}</tbody></table></div>`:'<p>لا توجد تكليفات تطابق الفترة والتصفية المختارتين.</p>'}</section>${details&&model.rows.length?`<section class="panel"><h2>سجل التكليفات</h2><div class="table-wrap"><table><thead><tr><th>التكليف والمجموعة</th><th>أُنشئ</th><th>الموعد</th><th>الحالة</th><th>التسليم</th></tr></thead><tbody>${model.rows.map(row=>`<tr><td><b>${esc(row.title)}</b><br>${esc(row.className)}</td><td>${date(row.createdAt)}</td><td>${row.dueAt?date(row.dueAt):'غير محدد'}</td><td>${stateLabel(row.state)}</td><td>${number(row.submitted)} من ${number(row.students)}</td></tr>`).join('')}</tbody></table></div></section>`:''}<section class="panel operations-scope"><h2>نطاق القراءة</h2><p>يشمل التقرير تكليفات هذا الحساب فقط. المشاركات تُحسب داخل كل تكليف، وقد يظهر الطالب نفسه في عدة تكليفات؛ العدد ليس عدد طلاب فريدًا ولا نسبة حضور المدرسة.</p><p>الفترة تُرشّح حسب تاريخ إنشاء التكليف بتوقيت الرياض. النتائج تعكس أحدث حالة تسليم متاحة، ولا تعني أن جميع التسليمات حدثت داخل الفترة المحددة.</p><p>هذه مؤشرات تنفيذ تدريب داخلي، وليست درجات نافس الرسمية أو تقييمًا نهائيًا لأداء المعلم أو الإدارة.</p>${model.sourceCount>=100?'<p>المصدر يعرض أحدث ١٠٠ تكليف غير مؤرشف؛ لا يُعد هذا التقرير سجلًا تاريخيًا كاملًا.</p>':''}</section><footer class="operations-footer"><span>معدّ التقرير: ${esc(teacher.name||'—')}</span><span>مدير المدرسة: ........................</span></footer></article>`;
 }
 function csvRows(model,teacher){return [['المدرسة',teacher.school||''],['معد التقرير',teacher.name||''],['النطاق',scopeText(model)],['ملاحظة','أعداد المشاركات عبر التكليفات وليست أعداد طلاب فريدين؛ توقيت الرياض'],['التكليف','المجموعة','الصف','المادة','تاريخ الإنشاء','موعد التسليم','الحالة','المشاركات','التسليمات','بانتظار التسليم'],...model.rows.map(a=>[a.title,a.className,grades[a.grade],subjects[a.subject],date(a.createdAt),a.dueAt?date(a.dueAt):'',stateLabel(a.state),a.students,a.submitted,a.pending])];}
 function csvText(rows){return '\ufeff'+rows.map(row=>row.map(v=>'"'+String(v??'').replace(/^[\s]*([=+@-])/,"'$&").replace(/"/g,'""')+'"').join(',')).join('\r\n');}
 function close(){const dialog=document.querySelector('#operationsDialog');if(dialog){dialog.close();dialog.remove();}}
 function open({assignments,teacher,paidAction,message,current=()=>true}){
  close();
  const focus=document.activeElement,dialog=document.createElement('dialog');dialog.id='operationsDialog';dialog.className='operations-dialog';dialog.setAttribute('aria-labelledby','operationsTitle');
  dialog.innerHTML=`<header class="operations-toolbar"><div><span class="eyebrow">من لوحة المعلم إلى المتابعة المدرسية</span><h2 id="operationsTitle">ملخص التنفيذ للإدارة</h2></div><button id="closeOperations" type="button">إغلاق</button></header><form id="operationsFilters" class="operations-filters"><label class="field">الصف<select name="grade"><option value="">كل الصفوف</option>${Object.entries(grades).map(([id,label])=>`<option value="${id}">${label}</option>`).join('')}</select></label><label class="field">المادة<select name="subject"><option value="">كل المواد</option>${Object.entries(subjects).map(([id,label])=>`<option value="${id}">${label}</option>`).join('')}</select></label><label class="field">المجموعة<select name="className"><option value="">كل المجموعات</option>${[...new Set(assignments.map(a=>a.className))].sort((a,b)=>String(a).localeCompare(String(b),'ar')).map(value=>`<option value="${esc(value)}">${esc(value)}</option>`).join('')}</select></label><label class="field">أُنشئ من تاريخ<input type="date" name="from"></label><label class="field">أُنشئ حتى تاريخ<input type="date" name="to"></label><button type="reset">مسح التصفية</button></form><div class="operations-actions"><button id="operationsPdf" type="button" class="primary">تنزيل التقرير PDF</button><button id="operationsPrint" type="button">طباعة التقرير</button><button id="operationsCsv" type="button">تنزيل سجل CSV</button><span id="operationsCount" role="status" aria-live="polite"></span></div><p class="report-font-note no-print" style="padding:0 26px">الخط الرسمي للوزارة يُستخدم عند تثبيته على جهازك؛ وإلا يظهر الخط العربي البديل.</p><p id="operationsError" role="alert" hidden></p><div id="operationsPreview"></div>`;
  document.body.append(dialog);const form=dialog.querySelector('form'),preview=dialog.querySelector('#operationsPreview');let model=null;
  const dismiss=()=>{dialog.close();dialog.remove();if(focus?.isConnected)focus.focus();};dialog.querySelector('#closeOperations').onclick=dismiss;dialog.addEventListener('cancel',e=>{e.preventDefault();dismiss();});
  function render(){try{const filters=Object.fromEntries(new FormData(form));model=summarize(assignments,filters);preview.innerHTML=markup(model,teacher);dialog.querySelector('#operationsCount').textContent=number(model.count)+' من '+number(model.sourceCount)+' تكليف';dialog.querySelector('#operationsError').hidden=true;dialog.querySelectorAll('.operations-actions button').forEach(b=>b.disabled=false);}catch(e){model=null;preview.innerHTML='';dialog.querySelector('#operationsCount').textContent='';const error=dialog.querySelector('#operationsError');error.textContent=e.message;error.hidden=false;dialog.querySelectorAll('.operations-actions button').forEach(b=>b.disabled=true);}}
  form.oninput=render;form.onchange=render;form.onsubmit=e=>e.preventDefault();form.onreset=e=>{e.preventDefault();form.querySelectorAll('input,select').forEach(field=>field.value='');render();};
  const valid=()=>dialog.isConnected&&current();
  const options=snapshot=>({html:markup(snapshot,teacher),title:'متابعة تنفيذ تكليفات نافس',filename:'nafs-execution-report.pdf',styles:['/classroom.css','/classroom-report.css','/classroom-overview.css'],current:valid});
  dialog.querySelector('#operationsPdf').onclick=()=>paidAction(async()=>{if(!valid()||!model)return;const snapshot=model,button=dialog.querySelector('#operationsPdf');button.disabled=true;button.textContent='جارٍ تجهيز PDF…';try{await window.NafsExport.pdf(options(snapshot));if(valid())message('تم تجهيز تقرير التنفيذ للتنزيل.');}finally{if(button.isConnected){button.textContent='تنزيل التقرير PDF';button.disabled=!model;}}});
  dialog.querySelector('#operationsPrint').onclick=()=>paidAction(()=>valid()&&model&&window.NafsExport.print(options(model)));
  dialog.querySelector('#operationsCsv').onclick=()=>paidAction(()=>{if(!valid()||!model)return;const url=URL.createObjectURL(new Blob([csvText(csvRows(model,teacher))],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='nafs-execution-register.csv';dialog.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);});
  render();dialog.showModal();dialog.querySelector('#closeOperations').focus();
 }
 window.NafsOverview={summarize,markup,csvRows,csvText,dayBoundary,open,close};
})();
