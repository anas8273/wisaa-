const recordSections = new Set(['overview','groups','preparation','procedure','evidence','conclusion']);
const gradeNames = {g3:'الثالث الابتدائي', g6:'السادس الابتدائي', g9:'الثالث المتوسط'};
const subjectNames = {reading:'القراءة', math:'الرياضيات', science:'العلوم'};
const taskStates = {planned:'مخططة', in_progress:'قيد التنفيذ', done:'مكتملة'};
const count = new Intl.NumberFormat('ar-SA-u-nu-arab');
const calendar = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-arab',{timeZone:'Asia/Riyadh',day:'numeric',month:'long',year:'numeric'});
const knownCount = value => Number.isSafeInteger(value) && value >= 0;
const dated = value => Number.isFinite(value) && value > 0 && Number.isFinite(new Date(value).getTime());

function node(doc,tag,text,className) {
  const element=doc.createElement(tag);
  if(text!=null)element.textContent=text;
  if(className)element.className=className;
  return element;
}

function heading(sheet,text) {
  sheet.append(node(sheet.ownerDocument,'h3',text,'np-record-title'));
}

function paragraph(sheet,text,className) {
  sheet.append(node(sheet.ownerDocument,'p',text,className));
}

function grid(sheet,columns,rows) {
  if(!rows.length)return;
  const doc=sheet.ownerDocument,table=node(doc,'table',null,'np-record-table');
  const header=table.createTHead().insertRow();
  for(const title of columns){
    const th=node(doc,'th',title);
    th.scope='col';
    header.append(th);
  }
  const body=table.createTBody();
  for(const values of rows){
    const row=body.insertRow();
    for(const value of values)row.insertCell().textContent=value;
  }
  sheet.append(table);
}

function fields(sheet,labels) {
  const doc=sheet.ownerDocument,list=node(doc,'dl',null,'np-record-fields');
  for(const label of labels){
    const field=node(doc,'div',null,'np-record-field');
    field.append(node(doc,'dt',label),node(doc,'dd','\u00a0'));
    list.append(field);
  }
  sheet.append(list);
}

function savedNote(sheet,thread,caption){
  if(!thread)return;
  heading(sheet,caption);
  const doc=sheet.ownerDocument,aside=node(doc,'aside',null,'np-note np-record-note');
  for(const line of thread.split(/\r?\n/))aside.append(node(doc,'p',line));
  sheet.append(aside);
}

function scopeRows(scope){
  return Object.entries(gradeNames).filter(([id])=>!scope.grade||scope.grade===id).map(([grade,label])=>{
    const subjects=Object.entries(subjectNames).filter(([id])=>(grade!=='g3'||id!=='science')&&(!scope.subject||scope.subject===id));
    return [label,subjects.map(([,subject])=>subject).join('، ')];
  }).filter(([,subjects])=>subjects);
}

function rate(correct,opportunities){
  if(!knownCount(correct)||!knownCount(opportunities)||opportunities<1||correct>opportunities)return 'غير متاح';
  return count.format(correct)+' من '+count.format(opportunities);
}

function overview(sheet,ctx,skills,thread){
  heading(sheet,'الغرض من الملف');
  paragraph(sheet,'تقيس الاختبارات الوطنية نواتج التعلّم لدى الصفوف المستهدفة. تستخدم '+ctx.school.name+' هذا الملف لتحديد ما ستدرّب عليه، وتعيين من يتابع التنفيذ، ومراجعة ما تعلّمه الطلبة بعد التدخل.');
  heading(sheet,'بطاقة النطاق');
  const details=[['النطاق التعليمي',ctx.scopeName || scopeRows(ctx.scope).map(row=>row.join(' · ')).join('، ')]];
  if(ctx.term)details.push(['الفترة الدراسية',ctx.term]);
  details.push(['مصدر الرصد','الاختبارات الصفية التي شاركها المعلمون مع المدرسة خلال آخر ٩٠ يومًا.']);
  const scored=skills.filter(s=>knownCount(s.correct)&&knownCount(s.opportunities)&&s.opportunities>0&&s.correct<=s.opportunities);
  if(scored.length){
    const correct=scored.reduce((n,s)=>n+s.correct,0),total=scored.reduce((n,s)=>n+s.opportunities,0);
    details.push(['حصيلة الإجابات المرصودة',rate(correct,total)+' فرصة إجابة ضمن النطاق.']);
  }else{
    details.push(['حالة الرصد','لا تتوافر بيانات صفية مؤهلة لهذا الاختيار عند تجهيز الملف. يبدأ الفريق بقياس تشخيصي.']);
  }
  grid(sheet,['البيان','الوصف'],details);
  if(ctx.report?.limited)paragraph(sheet,'بلغ التقرير المدرسي حد أحدث ٤٠ مشاركة مؤهلة. تنطبق الحصيلة على المشاركات التي دخلت التقرير.','np-record-source');
  savedNote(sheet,thread,'مقدمة المدرسة');
}

function groups(sheet,ctx,thread){
  heading(sheet,'الفصول والمواد التي يشملها الملف');
  grid(sheet,['الصف','المواد'],scopeRows(ctx.scope));
  heading(sheet,'مسودة توزيع عمل اللجنة');
  grid(sheet,['الدور المقترح','التكليف','وثيقة المتابعة'],[
    ['قائد المدرسة','يعتمد نطاق العمل والمواعيد ويحدد موعد مراجعة الفريق.','قرار التشكيل'],
    ['منسق نافس','ينظم التجهيز والتواصل ويسجل قرارات الاجتماع.','محضر اللجنة'],
    ['معلم المادة','يطبق المهمة ويحدد المهارة التي تحتاج دعمًا ويتابع القياس.','شاهد تعلّم مجمّع']
  ]);
  savedNote(sheet,thread,'تدوين المدرسة للفصول وتوزيع العمل');
  if(!thread)fields(sheet,['مرجع قرار التشكيل','تاريخ الاعتماد']);
}

function preparation(sheet,ctx,thread){
  const steps=[
    ['قبل التهيئة','منسق نافس','راجع وسيلة الإجابة، وجرّب دخول النموذج، وحدد التيسيرات اللازمة.','قائمة التجهيز'],
    ['في حصة التهيئة','معلم المادة','اعرض بندًا واحدًا واطلب من كل طالب تسجيل إجابته في الخانة الموافقة لرقمه.','ملاحظة تطبيق'],
    ['يوم التطبيق','منسق القاعة','راجع الزمن وطريقة طلب المساعدة، وتأكد من تسلّم كل طالب النموذج المناسب.','سجل التنفيذ']
  ];
  const focus={
    reading:'ابدأ بفقرة قصيرة. يحدّد الطالب العبارة التي استدلّ بها قبل تسجيل الإجابة.',
    math:'ابدأ بمسألة قصيرة. يميّز الطالب المعطى من المطلوب ويتحقق من الوحدة قبل تسجيل الإجابة.',
    science:'ابدأ بملاحظة أو رسم. يعيّن الطالب ما يظهره الدليل قبل تقديم تفسيره.'
  };
  heading(sheet,'برنامج حصة التهيئة');
  grid(sheet,['التوقيت','المسؤول المقترح','الإجراء','ما يوثّق'],steps);
  if(focus[ctx.scope.subject])paragraph(sheet,focus[ctx.scope.subject],'np-record-source');
  heading(sheet,'توزيع مقترح لأسابيع الفصل');
  paragraph(sheet,'تحدد المدرسة تواريخ الأسابيع وفق تقويمها، وتعدّل التوزيع بعد القياس الأول.'+(ctx.term?' الفترة المختارة: '+ctx.term+'.':''));
  const selected=ctx.resources?.length===1?' «'+ctx.resources[0].title+'»':' المختارة';
  grid(sheet,['الفترة','ما يقترح تنفيذه','مخرج المراجعة'],[
    ['الأسبوع الأول','طبّق مهمة تشخيصية للمهارة'+selected+'، ثم احصر فرص الإجابة والأخطاء المتكررة.','قياس بداية موثّق'],
    ['من الأسبوع الثاني إلى منتصف الفصل','درّب على موضع التعثر، ثم استخدم بندًا جديدًا بعد كل نشاط.','سجل الاستجابات وتعديلات التدريس'],
    ['من منتصف الفصل إلى الأسبوع قبل الأخير','قارن المحاولات على مهارة واحدة، وخصّص دعمًا أو مهمة إثرائية بحسب الأداء.','قرار متابعة لكل مجموعة'],
    ['الأسبوع الأخير','أعِد القياس بمهمة مستقلة، وقارن النتيجة بقياس البداية وسجّل حدود المقارنة.','حصيلة مجمّعة وأولوية للفترة التالية']
  ]);
  paragraph(sheet,'للتطبيق داخل المنصة، يختار المعلم الصف والمادة والمهارة ويعتمد التكليف، ثم يحلّه الطالب من حسابه. يتلقى الطالب إيصال التسليم ويقرأ المعلم النتيجة في تقرير التكليف. يمكن تنفيذ أسئلة النموذج وورقة الإجابة المطبوعة عند اختيار قسميهما.','np-record-source');
  savedNote(sheet,thread,'تدوين المدرسة لتنفيذ التهيئة');
  if(!thread)fields(sheet,['موعد الحصة','ملاحظة التنفيذ أو التيسير المطلوب']);
}

function procedure(sheet,tasks,thread){
  heading(sheet,'جدول إجراءات المدرسة');
  if(tasks.length){
    grid(sheet,['الصف والمادة','المهارة والإجراء','حالة التنفيذ','موعد الاستحقاق'],tasks.map(t=>[
      [gradeNames[t.grade],subjectNames[t.subject]].filter(Boolean).join(' · '),
      [t.skill,t.action].filter(Boolean).join(' — '),
      taskStates[t.state] || 'غير محددة',
      dated(t.dueAt)?calendar.format(t.dueAt):'لم يحدّد'
    ]));
  }else{
    paragraph(sheet,'لم يُحفظ إجراء مدرسي يطابق هذا النطاق. يبدأ فريق المادة باختيار مهارة لها دليل تشخيص وتحديد نشاط وموعد لإعادة قياسها.');
  }
  heading(sheet,'جدول أعمال مقترح لجلسة مجتمع التعلّم المهني');
  paragraph(sheet,'اختر نمطًا واحدًا من أخطاء الإجابة وناقش أعمالًا تعكس طريقة تفكير الطلبة. عند انعقاد الجلسة، دوّن القرار ومن سيتابعه وموعد مراجعة أثره.');
  savedNote(sheet,thread,'ما دوّنته المدرسة في الخطة الإجرائية');
  if(!thread)fields(sheet,['تاريخ الجلسة والموضوع','القرار المتفق عليه','المكلّف بالمتابعة وموعدها']);
}

function evidence(sheet,tasks,thread,attachments){
  const closed=tasks.filter(t=>t.state==='done');
  heading(sheet,'شواهد إغلاق مهام التحسين');
  if(closed.length){
    grid(sheet,['المهارة','قياس البداية','عند الإغلاق','المشاركون في قياس الإغلاق'],closed.map(t=>[
      t.skill,rate(t.baselineCorrect,t.baselineOpportunities),rate(t.evidenceCorrect,t.evidenceOpportunities),
      knownCount(t.evidenceLearners)?count.format(t.evidenceLearners):'غير مسجّل'
    ]));
    paragraph(sheet,'تمثل كل خانة عدد الإجابات الصحيحة من فرص الإجابة المسجلة للمهمة. يراجع الفريق تكافؤ الأداة والفئة عند تفسير أي فرق.','np-record-source');
  }else{
    paragraph(sheet,'لم تسجل المدرسة إغلاق مهمة مطابقة لهذا النطاق حتى إعداد الملف. يُستكمل الشاهد عند تنفيذ النشاط وقراءة استجابات المشاركين.');
  }
  const pages=attachments.filter(a=>a.section==='evidence').reduce((total,a)=>total+a.pages.length,0);
  if(pages)paragraph(sheet,'صفحات الأدلة التي أدرجتها المدرسة في هذا القسم: '+count.format(pages)+'.','np-record-source');
  savedNote(sheet,thread,'وصف الشاهد كما دوّنته المدرسة');
  if(!closed.length&&!thread&&!pages)fields(sheet,['عنوان النشاط وتاريخ تنفيذه','أداة التحقق والنتيجة المجمّعة']);
}

function conclusion(sheet,tasks,thread){
  const open=tasks.filter(t=>['planned','in_progress'].includes(t.state));
  const scheduled=open.filter(t=>dated(t.dueAt)).sort((a,b)=>a.dueAt-b.dueAt);
  heading(sheet,'ما ينتقل إلى دورة المتابعة');
  if(scheduled.length){
    const next=scheduled[0];
    paragraph(sheet,'أقرب موعد مسجّل بين المهام المفتوحة هو '+calendar.format(next.dueAt)+' لمتابعة «'+next.skill+'». الإجراء المسجّل: '+next.action+'.');
  }else if(tasks.length&&!open.length){
    paragraph(sheet,'أُغلقت مهام التحسين المسجلة للنطاق المختار. يراجع الفريق شواهد الإغلاق، ثم يقرر ما يحتاج قياسًا مستقلًا أو متابعة إضافية.');
  }else{
    paragraph(sheet,'يبدأ فريق المادة بمراجعة عينة من الاستجابات وتحديد مهارة واحدة للمتابعة، ثم يسجل أداة القياس والموعد الذي سيعود فيه إلى النتيجة.');
  }
  grid(sheet,['عند المراجعة','قرار تربوي مقترح'],[
    ['استمر الخطأ نفسه بعد التدريب','غيّر طريقة شرح المهارة، وحدد بندًا جديدًا للتحقق من أثر التعديل.'],
    ['ظهر الإتقان في بند مستقل','انقل المهارة إلى موقف جديد واطلب تفسيرًا يسند الإجابة.'],
    ['كانت العينة أو الفرص غير كافية','اجمع فرص إجابة إضافية قبل اتخاذ قرار يتعلق بالمجموعة.']
  ]);
  savedNote(sheet,thread,'خلاصة المدرسة واعتماد الخطوة التالية');
  if(!thread)fields(sheet,['قرار الفريق','موعد المراجعة القادمة']);
}

export function appendSchoolRecord(doc,sheet,key,context){
  if(!context.teacher||!recordSections.has(key))return false;
  const thread=context.saved?.find(s=>s.key===key)?.text?.trim() || '';
  const tasks=context.matchedTasks || [];
  const skills=context.scopedSkills || [];
  const attachments=context.attachments || [];
  switch(key){
    case 'overview': overview(sheet,context,skills,thread);break;
    case 'groups': groups(sheet,context,thread);break;
    case 'preparation': preparation(sheet,context,thread);break;
    case 'procedure': procedure(sheet,tasks,thread);break;
    case 'evidence': evidence(sheet,tasks,thread,attachments);break;
    case 'conclusion': conclusion(sheet,tasks,thread);break;
  }
  return true;
}
