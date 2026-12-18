// The recovered library and activity scripts are pinned. Patch the served
// clients while keeping their saved-state and backup formats readable.
function replaceOnce(source, before, after) {
  if (source.split(before).length !== 2) throw Error('library_boundary_changed: ' + before.slice(0,80));
  return source.replace(before, () => after);
}

function replaceSection(source, start, end, replacement = '') {
  const from = source.indexOf(start);
  const to = source.indexOf(end,from+start.length);
  if (from < 0 || to < 0 || source.indexOf(start,from+start.length) !== -1) {
    throw Error('library_boundary_changed: ' + start);
  }
  return source.slice(0,from)+replacement+source.slice(to);
}

function buildLibraryUnifiedRuntime() {
  return `
let libraryLegacyScanMode=false;
const LIBRARY_PORTFOLIO_SECTIONS={
 'form-team':'procedure',
 'form-cycle':'overview',
 'form-risk':'guides',
 'form-baseline':'skills',
 'form-improvement':'remediation',
 'form-ready':'preparation',
 'form-tracking':'procedure',
 'form-impact':'evidence',
 'form-skill':'skills',
 'form-remedial':'remediation',
 'form-report':'mock',
 'form-evidence':'evidence',
 'form-check':'conclusion',
 'analysis-g3':'mock',
 'analysis-g6':'mock',
 'analysis-g9':'mock',
};
const LIBRARY_FORM_BLUEPRINTS={
 'form-team':{kicker:'حوكمة وتنظيم الفريق المدرسي · إطار نافس ٢٠٢٦',goal:'تحديد أعضاء فريق التحسين المدرسي وتوزيع المهام التربوية والزمنية بين القيادة والمنسق ومعلمي القراءة والرياضيات والعلوم.',columns:['الدور في الفريق','المسؤول / الصفة','المهام الرئيسة في دورة التحسين','موعد المتابعة والتسليم'],rows:[['قائد/ـة المدرسة','مدير/ـة المدرسة','اعتماد خطة التدخل، متابعة مؤشر الجاهزية، وتوفير وقت الحصص الداعمة','أسبوعيًا'],['منسق/ـة نافس','وكيل/ـة الشؤون التعليمية','تنسيق النماذج المحاكية، تجميع التقارير الصفية، وتحديث ملف نافس المدرسي','نصف أسبوعي'],['معلمو القراءة','معلمو الصفوف ٣ و٦ و٩','تحليل مهارات الفهم والاستنتاج، تنفيذ أنشطة النصوص، وإعادة القياس','بعد كل قياس'],['معلمو الرياضيات','معلمو الصفوف ٣ و٦ و٩','تشخيص الأعداد والعمليات والهندسة، تطبيق أوراق المهارات، ورصد التحسن','بعد كل قياس'],['معلمو العلوم','معلمو الصفين ٦ و٩','تطبيق الاستقصاء والرسوم والبيانات العلمية، ومعالجة المفاهيم الأضعف','بعد كل قياس'],['الموجّه/ـة الطلابي/ـة','التوجيه الطلابي','تهيئة الطلبة نفسيًا، تقليل قلق الاختبار، والتواصل الإيجابي مع الأسرة','مستمر']],checks:['اعتماد تشكيل الفريق وتوقيع الأعضاء','تحديد موعد اجتماع أسبوعي ثابت لمراجعة الفجوات','ربط المهام بلوحة جاهزية المدرسة (/school-readiness)']},
 'form-cycle':{kicker:'الإطار الزمني الموحّد · ١٠ أسابيع',goal:'تنظيم عمل المدرسة والمعلم في دورة متكاملة من التشخيص وخط الأساس إلى التدخلات المركّزة والمحاكاة وقياس الأثر.',columns:['الأسبوع','المحور الرئيس','الإجراء التربوي والتطبيقي داخل الصف','الشاهد أو المخرج المعتمد'],rows:[['الأسبوع ١','التشخيص وخط الأساس','تطبيق قياس البداية وتحديد المهارات ذات الأولوية في كل صف ومادة','لوحة خط الأساس'],['الأسبوع ٢','تأسيس المفاهيم الأولى','شرح مركّز وأوراق عمل للمهارات التأسيسية الأضعف','أوراق مهارات منفّذة'],['الأسبوع ٣','تعميق الفهم والتطبيق','أنشطة تفاعلية ومجموعات ثنائية مع تفسير الخيارات المشتتة','سجل متابعة المهارات'],['الأسبوع ٤','معالجة الفجوات الأولى','تدخل علاجي للمجموعات الصغيرة في المهارات دون ٦٠٪','خطة علاجية موثّقة'],['الأسبوع ٥','المحاكاة المرحلية الأولى','تطبيق اختبار محاكي نصفي وتحليل مفرداته ومهاراته','تقرير اختبار محاكي'],['الأسبوع ٦','إعادة القياس والتصحيح','قياس مستقل بأسئلة موازية للتحقق من انتقال أثر التدريب','مقارنة قبل ← بعد'],['الأسبوع ٧','مهارات التفكير والاستدلال','التركيز على المسائل متعددة الخطوات والاستنتاج من النصوص والجداول','نماذج تطبيق متقدمة'],['الأسبوع ٨','المحاكاة الشاملة الثانية','اختبار محاكي كامل بضبط الوقت والتدريب على ورقة التظليل','تقرير المحاكاة الشاملة'],['الأسبوع ٩','التثبيت والتهيئة النفسية','مراجعة الأخطاء الشائعة وتهيئة الطلبة والأسرة للاختبار الوطني','قائمة جاهزية التطبيق'],['الأسبوع ١٠','قياس الأثر واعتماد الملف','توثيق الشواهد المجمّعة وإغلاق مهام التحسين في ملف نافس المدرسي','ملف نافس المعتمد']],checks:['تخصيص الخطة لكل صف ومادة في قسم الخطة الأسبوعية','توثيق نسبة الإنجاز الأسبوعي','مراجعة أثر التدخلات بعد الأسبوع الخامس والثامن']},
 'form-risk':{kicker:'إدارة المخاطر التربوية والتشغيلية',goal:'رصد العوائق المحتملة التي قد تؤثر في انتظام التدريب أو جاهزية الطلبة، وتحديد إجراءات الوقاية والاستجابة السريعة.',columns:['المخاطرة المحتملة','مستوى الأثر','مؤشر الإنذار المبكر','إجراء الوقاية والاستجابة المعتمدة','المسؤول'],rows:[['تأخر تشخيص الفجوات المهارية','مرتفع','عدم اكتمال قياس الأسبوع الأول','تطبيق نموذج تشخيصي قصير من بنك المنصة خلال أول حصتين','معلم المادة'],['انخفاض دافعية بعض الطلبة','متوسط','تراجع نسبة تسليم التدريبات','دمج الأنشطة التفاعلية والألعاب التعليمية وتكريم المتحسنين','المعلم والموجّه'],['الارتباك في تظليل ورقة الإجابة','مرتفع','أخطاء نقل الإجابة في المحاكاة','تدريب عملي على نموذج التظليل الجانبي A4 قبل الاختبار','منسق نافس'],['ضيق وقت الحصة الدراسية','متوسط','تزاحم مفردات المقرر مع التدريب','توظيف تدريب الـ ١٠ دقائق في بداية الحصة للمهارة المستهدفة','معلم المادة'],['ضعف المتابعة المنزلية','متوسط','غياب الطالب عن التكليفات','تفعيل رابط متابعة الأسرة (/family) وإرسال توصية منزلية مبسطة','المعلم والأسرة']],checks:['مراجعة السجل مطلع كل شهر','تحديث حالة المخاطر المعالجة','توثيق الإجراءات في ملف نافس المدرسي']},
 'form-baseline':{kicker:'التشخيص وبناء خط الأساس · الأسبوع ١',goal:'توثيق نتائج القياس الأولي المجمّعة لكل صف ومادة دون أسماء طلاب، لتحديد المهارات ذات الأولوية القصوى للتدخل.',columns:['الصف والمادة','عدد الطلبة المشاركين','متوسط الدقة في القياس الأول','أبرز ٣ مهارات تحتاج إلى تدخل عاجل','الهدف المرحلي بعد أسبوعين'],rows:[['الثالث الابتدائي · القراءة','........','........ ٪','١) .................... ٢) .................... ٣) ....................','+١٠ نقاط مئوية'],['الثالث الابتدائي · الرياضيات','........','........ ٪','١) .................... ٢) .................... ٣) ....................','+١٠ نقاط مئوية'],['السادس الابتدائي · القراءة','........','........ ٪','١) .................... ٢) .................... ٣) ....................','+١٠ نقاط مئوية'],['السادس الابتدائي · الرياضيات','........','........ ٪','١) .................... ٢) .................... ٣) ....................','+١٠ نقاط مئوية'],['السادس الابتدائي · العلوم','........','........ ٪','١) .................... ٢) .................... ٣) ....................','+١٠ نقاط مئوية'],['الثالث المتوسط · القراءة','........','........ ٪','١) .................... ٢) .................... ٣) ....................','+١٠ نقاط مئوية'],['الثالث المتوسط · الرياضيات','........','........ ٪','١) .................... ٢) .................... ٣) ....................','+١٠ نقاط مئوية'],['الثالث المتوسط · العلوم','........','........ ٪','١) .................... ٢) .................... ٣) ....................','+١٠ نقاط مئوية']],checks:['التأكد من شمول القياس لـ ٥ طلاب فأكثر في كل مجموعة','استبعاد مادة العلوم من الصف الثالث الابتدائي وفق إطار نافس ٢٠٢٦','تحويل المهارات الأضعف إلى خطة تدخل لأسبوعين (/school-plan)']},
 'form-improvement':{kicker:'خطة التحسين وكتالوج التدخلات التربوية',goal:'ربط كل فجوة مهارية بإجراء تدريسي واضح قابل للتطبيق داخل الحصة وقابل لإعادة القياس المستقل.',columns:['نوع الفجوة المرصودة','التدخل التربوي المعتمد في الحصة','الأداة المساندة في منصة نافس','آلية التحقق وإعادة القياس'],rows:[['خطأ في فهم المفهوم الأساسي','نمذجة الحل خطوة بخطوة مع شرح الفكرة ومناقشة مثال محلول','خطة المهارة + شروحات الفيديو','سؤالان موازيان دون تلميح'],['الوقوع في الخيارات المشتتة','تحليل سبب خطأ كل خيار مشتت ومقارنته بالخيار الصحيح','تفسير الخيارات المراجعة في التدريب','جولة مراجعة الأخطاء'],['ضعف في قراءة الجداول والرسوم','تدريب موجه على استخراج المعطيات من التمثيلات البيانية والأشكال','أسئلة الجداول والرسوم في بنك المنصة','ورقة مهارة مصورة A4'],['بطء في إدارة زمن الاختبار','تطبيق جولات قصيرة مضبوطة الوقت مع استراتيجية تجاوز السؤال الصعب','التدريب الموقّت + النماذج المحاكية','اختبار محاكي مضبوط الزمن']],checks:['اختيار تدخل واحد واضح لكل مهارة مستهدفة','تحديد مدة التدخل (١٠–١٥ دقيقة) داخل الحصة','تطبيق إعادة القياس بعد انتهاء التدخل']},
 'form-ready':{kicker:'تهيئة الطلبة والأسرة وجاهزية التطبيق',goal:'ضمان الاستعداد النفسي والتنظيمي والفني للطلبة وأولياء الأمور والمعلمين قبل موعد تطبيق اختبارات نافس الوطنية.',columns:['محور الجاهزية','الإجراء التنفيذي المطلوب','الفئة المستهدفة','حالة الإنجاز','ملاحظات المتابعة'],rows:[['التهيئة الإرشادية والنفسية','لقاء تعريفي بطبيعة اختبار نافس وأنه لقياس جودة التعلم دون قلق','جميع الطلبة المستهدفين','☐ مكتمل  ☐ قيد التنفيذ','....................'],['التدريب على ورقة الإجابة','تطبيق عملي على تظليل الدوائر ومطابقة رقم السؤال مع الخيار','طلبة الصفوف ٣ و٦ و٩','☐ مكتمل  ☐ قيد التنفيذ','....................'],['إشراك الأسرة','إرسال دليل مبسط للأسرة وتفعيل متابعة الواجبات المنزلية','أولياء الأمور','☐ مكتمل  ☐ قيد التنفيذ','....................'],['جاهزية القاعات والبيئة','تهيئة القاعات، الإضاءة، الهدوء، وتوفير المستلزمات الأساسية','لجنة الاختبارات بالمدرسة','☐ مكتمل  ☐ قيد التنفيذ','....................'],['المراجعة الختامية الهادئة','حصة مراجعة مركزة على قراءة السؤال بتمعن والتحقق من الحل','معلمو المواد المستهدفة','☐ مكتمل  ☐ قيد التنفيذ','....................']],checks:['اکتمال تدريب جميع الفصول على ورقة التظليل','تزويد الأسرة بإرشادات النوم المبكر والاستعداد الهادئ','اعتماد محضر جاهزية المدرسة في ملف نافس']},
 'form-tracking':{kicker:'المتابعة الأسبوعية وتقرير التنفيذ الدوري',goal:'رصد ما نُفّذ فعليًا خلال الأسبوع من تدريبات وأوراق عمل واختبارات، وتحديد الدعم المطلوب للأسبوع التالي.',columns:['الصف والمادة','المهارة المستهدفة هذا الأسبوع','النشاط أو الورقة المنفّذة','نسبة المشاركة','متوسط الإتقان','الخطوة التالية'],rows:[['................','................................','........................','........ ٪','........ ٪','....................'],['................','................................','........................','........ ٪','........ ٪','....................'],['................','................................','........................','........ ٪','........ ٪','....................'],['................','................................','........................','........ ٪','........ ٪','....................'],['................','................................','........................','........ ٪','........ ٪','....................']],checks:['مراجعة التقرير في اجتماع الفريق الأسبوعي','تحديث حالة المهام في لوحة جاهزية المدرسة','حفظ نسخة في ملف الشواهد المدرسي']},
 'form-impact':{kicker:'الشواهد وقياس الأثر والتقرير الختامي (قبل ← بعد)',goal:'توثيق التحسن الفعلي في أداء الطلبة عبر مقارنة القياس الأولي بقياس المتابعة المستقل بعد تنفيذ التدخلات.',columns:['الصف والمادة','المهارة المقاسة','القياس الأول (قبل)','قياس المتابعة (بعد)','الأثر (نقطة مئوية)','الحكم التربوي والتوصية'],rows:[['................','................................','.... / .... (....٪)','.... / .... (....٪)','+.... نقطة','☐ تحسن  ☐ ثابت  ☐ يستمر الدعم'],['................','................................','.... / .... (....٪)','.... / .... (....٪)','+.... نقطة','☐ تحسن  ☐ ثابت  ☐ يستمر الدعم'],['................','................................','.... / .... (....٪)','.... / .... (....٪)','+.... نقطة','☐ تحسن  ☐ ثابت  ☐ يستمر الدعم'],['................','................................','.... / .... (....٪)','.... / .... (....٪)','+.... نقطة','☐ تحسن  ☐ ثابت  ☐ يستمر الدعم']],checks:['احتساب الأثر فقط عندما تتوفر ١٠ فرص إجابة فأكثر في كل قياس','التأكيد على أن الأرقام تمثل تدريبًا صفيًا داخليًا','اعتماد التوصيات للفصل الدراسي القادم']},
 'form-skill':{kicker:'سجل متابعة المهارات الفردية والصفية',goal:'متابعة تدرّج إتقان المهارات المستهدفة عبر خطوات: الشرح، النشاط التفاعلي، ورقة العمل، وإعادة القياس.',columns:['رمز / اسم المهارة','المجال','تاريخ التدريب','قياس البداية','تنفيذ النشاط والورقة','إعادة القياس المستقل','الحالة'],rows:[['................................','................','..../..../٢٠٢٦','........ ٪','☐ تم التنفيذ','........ ٪','☐ متقن  ☐ يحتاج دعمًا'],['................................','................','..../..../٢٠٢٦','........ ٪','☐ تم التنفيذ','........ ٪','☐ متقن  ☐ يحتاج دعمًا'],['................................','................','..../..../٢٠٢٦','........ ٪','☐ تم التنفيذ','........ ٪','☐ متقن  ☐ يحتاج دعمًا'],['................................','................','..../..../٢٠٢٦','........ ٪','☐ تم التنفيذ','........ ٪','☐ متقن  ☐ يحتاج دعمًا'],['................................','................','..../..../٢٠٢٦','........ ٪','☐ تم التنفيذ','........ ٪','☐ متقن  ☐ يحتاج دعمًا']],checks:['التركيز على المهارات ذات الأولوية في التقرير الصفي','ربط كل مهارة بورقة عمل من مكتبة المنصة','توثيق تاريخ إعادة القياس']},
 'form-remedial':{kicker:'خطة علاجية مركّزة (فردية أو لمجموعة صغيرة)',goal:'تصميم تدخل علاجي قصير ومباشر للطلبة الذين ظهرت لديهم فجوة محددة في مهارة واحدة أو مهارتين.',columns:['عنصر الخطة العلاجية','التفصيل والإجراء التربوي المعتمد'],rows:[['الصف والمادة والمجموعة المستهدفة','الصف: .................... · المادة: .................... · حجم المجموعة: ........ طلاب (دون ذكر أسماء في النسخة العامة)'],['المهارة المستهدفة بالتدخل','................................................................................................'],['تشخيص السبب الرئيس للخطأ','☐ غموض المفهوم  ☐ خطأ في العمليات/المفردات  ☐ التسرع في قراءة السؤال  ☐ الخلط بين الخيارات المشتتة'],['خطوة ١: إعادة الشرح والنمذجة (١٠ د)','شرح مثال محلول مبسط وتوضيح الكلمات المفتاحية في السؤال وكيفية استبعاد الخيار الخاطئ.'],['خطوة ٢: تطبيق موجه بورقة عمل (١٠ د)','حل ٣–٥ أسئلة تدريجية من ورقة المهارة مع تغذية راجعة فورية لكل خطوة.'],['خطوة ٣: إعادة قياس مستقلة (٥ د)','تطبيق سؤالين بديلين دون تلميح للتحقق من انتقال الفهم.'],['نتيجة المتابعة والتوصية','القياس القبلي: ........٪ ← القياس البعدي: ........٪ · التوصية: ☐ إغلاق الفجوة  ☐ جولة دعم إضافية']],checks:['توليد ورقة العمل العلاجية من لوحة المعلم أو خطة المهارة','مناقشة سبب خطأ الخيار المشتت مع المجموعة','تسجيل النتيجة المجمّعة في مهمة التحسين']},
 'form-report':{kicker:'تقرير تحليل اختبار محاكي',goal:'قراءة نتائج النموذج المحاكي على مستوى المهارة والمجال والمفردة، وتحويلها إلى قرارات تدريسية واضحة.',columns:['المؤشر التحليلي','القيمة المرصودة','القراءة التربوية والإجراء المطلوب'],rows:[['عدد الطلبة المسجلين والمسلمين','.... طالبًا / طالبة','التحقق من اكتمال التسليمات (٥ تسليمات فأكثر للتقارير المجمّعة)'],['متوسط الدرجة الكلية ونسبة الإتقان','........ ٪','مؤشر عام لا يغني عن تحليل كل مهارة على حدة'],['أعلى مهارة إتقانًا في النموذج','................................ (....٪)','تقديم نشاط إثرائي وتحديات تفكير عليا للطلبة المتقنين'],['أضعف مهارة في النموذج (أولوية ١)','................................ (....٪)','تخصيص ١٥ دقيقة في بداية الحصة القادمة + ورقة عمل علاجية'],['ثاني أضعف مهارة (أولوية ٢)','................................ (....٪)','تكليف بنشاط تفاعلي موجّه ومراجعة تفسير الخيارات'],['تحليل الأسئلة المتروكة أو المخمنة','عدد المتروك: ........','التدريب على إدارة الوقت وعدم ترك أي دائرة دون تظليل']],checks:['تصدير التقرير من لوحة المعلم أو إنشاء خطة أسبوعين','مشاركة النتائج المجمّعة فقط مع قائد المدرسة','حفظ التقرير في قسم الاختبارات المحاكية بملف نافس']},
 'form-evidence':{kicker:'سجل الشواهد الرقمي والمدرسي المجمّع',goal:'تنظيم شواهد التنفيذ والتحسن في ملف نافس المدرسي بطريقة منهجية تحفظ خصوصية الطلبة وتثبت جودة العمل.',columns:['رقم الشاهد','القسم المرتبط في ملف نافس','نوع الشاهد ووصفه المختصر','التاريخ','المسؤول','حالة الاعتماد'],rows:[['١','التعريف والأهداف','محضر تشكيل فريق نافس وأهداف الفصل الدراسي','..../..../٢٠٢٦','قائد المدرسة','☐ معتمد'],['٢','مهارات الاختبار','تقرير خط الأساس وترتيب المهارات ذات الأولوية','..../..../٢٠٢٦','منسق نافس','☐ معتمد'],['٣','الاختبارات المحاكية','نماذج المحاكاة A4 وتقارير تحليل الفجوات الصفية','..../..../٢٠٢٦','معلمو المواد','☐ معتمد'],['٤','أوراق العمل والخطط العلاجية','نماذج من أوراق المهارات الموحدة والخطط العلاجية المنفذة','..../..../٢٠٢٦','معلمو المواد','☐ معتمد'],['٥','شواهد التنفيذ والتحسن','تقرير مقارنة الأثر (قبل ← بعد) للمهام المكتملة','..../..../٢٠٢٦','قائد المدرسة','☐ معتمد']],checks:['خلو جميع الشواهد من أسماء الطلاب أو بياناتهم الشخصية','ربط كل شاهد بمهمة تحسين أو قياس فعلي','تحديث حالة التوثيق في ملف نافس المدرسي (/school-readiness#school-portfolio)']},
 'form-check':{kicker:'قائمة الفحص النهائية قبل اعتماد ملف نافس',goal:'مراجعة اكتمال جميع أقسام ملف نافس المدرسي الـ ١٤ والتأكد من جودة البيانات والشواهد قبل الطباعة أو الاعتماد.',columns:['معيار الفحص والجودة','التحقق','ملاحظات المراجعة'],rows:[['توثيق بيانات المدرسة، فترة العمل، وفريق التحسين والأهداف القابلة للقياس','☐ مكتمل  ☐ يحتاج استكمالًا','....................'],['مواءمة الصفوف والمواد مع إطار نافس ٢٠٢٦ (حجب العلوم عن الثالث الابتدائي)','☐ مكتمل  ☐ يحتاج استكمالًا','....................'],['وجود قياس أولي (خط أساس) وقائمة بالمهارات ذات الأولوية لكل صف ومادة','☐ مكتمل  ☐ يحتاج استكمالًا','....................'],['توثيق النماذج المحاكية المنفذة وتدريب الطلبة على ورقة الإجابة','☐ مكتمل  ☐ يحتاج استكمالًا','....................'],['ارتباط الخطط العلاجية وأوراق العمل بالمهارات الأضعف فعليًا','☐ مكتمل  ☐ يحتاج استكمالًا','....................'],['رصد شواهد التحسن (قبل ← بعد) لعينات كافية (١٠ فرص فأكثر)','☐ مكتمل  ☐ يحتاج استكمالًا','....................'],['خلو جميع الجداول والملاحظات من أي أسماء أو بيانات شخصية للطلاب','☐ مكتمل  ☐ يحتاج استكمالًا','....................']],checks:['معاينة الملف الكامل (١٥ صفحة A4) من لوحة جاهزية المدرسة','طباعة نسخة PDF المعتمدة وحفظ نسخة HTML دون اتصال','توقيع قائد المدرسة ومنسق نافس']},
};

function selectUnifiedLibraryQuestions(resource){
 const ctx=window.nafsLearning?.context();
 const bank=ctx?.bank;
 if(!bank||!Array.isArray(bank.questions))return [];
 const grade=resource.grade,subject=resource.subject;
 if(!['g3','g6','g9'].includes(grade)||!['math','reading','science'].includes(subject))return [];
 const pathQs=bank.questions.filter(q=>q.grade===grade&&q.subject===subject&&!q.reassessment);
 if(!pathQs.length)return [];
 if(resource.kind==='test'){
  const direct=pathQs.filter(q=>q.resource===resource.id&&!q.referenceQuestionId);
  return direct.length?direct:pathQs.slice(0,20);
 }
 const allUnits=[...(window.nafsActivities?.units?.()||[]),...(bank.activityUnits||[])];
 const byId=new Map(pathQs.map(q=>[q.id,q]));
 const stop=new Set(['المجموعه','الاولي','الثانيه','نصوص','قرائيه','وتطبيقات','مراجعه','مهارات','تراكميه','سابقه','رياضيه','تمثيل','وتطبيق','مواقف','حياتيه','متعدده','الخطوات','مسائل','وحل','المساله','العمل','مدرسي']);
 const words=normalize(resource.title).split(/\\s+/).filter(w=>w.length>=3&&!stop.has(w));
 const titleMatches=words.length?pathQs.filter(q=>!q.referenceQuestionId&&words.some(w=>normalize((q.skill||'')+' '+(q.group||'')+' '+(q.question||'')+' '+(bank.passages?.[q.passage]?.title||'')).includes(w))):[];
 const relatedUnits=allUnits.filter(u=>u.grade===grade&&u.subject===subject&&(u.relatedResources||[]).includes(resource.id));
 const unitMatches=[...new Set(relatedUnits.flatMap(u=>u.questionIds||[]))].map(id=>byId.get(id)).filter(Boolean);
 const weekUnits=allUnits.filter(u=>u.grade===grade&&u.subject===subject&&(u.weeks||[]).some(w=>(resource.weeks||[]).includes(w)));
 const weekMatches=[...new Set(weekUnits.flatMap(u=>u.questionIds||[]))].map(id=>byId.get(id)).filter(Boolean);
 const merged=[];const seen=new Set();
 const pushList=list=>{
  for(const q of list){
   const k=q.evidenceId||q.id;
   if(seen.has(k))continue;
   seen.add(k);merged.push(q);
  }
 };
 pushList(titleMatches);
 if(merged.length<6)pushList(unitMatches);
 if(merged.length<6)pushList(weekMatches);
 if(merged.length<6){
  const siblings=pathQs.filter(q=>q.referenceQuestionId&&merged.some(m=>m.id===q.referenceQuestionId));
  pushList(siblings);
 }
 if(!merged.length){
  const baseOnly=pathQs.filter(q=>!q.referenceQuestionId);
  const idx=Math.max(0,(Number(String(resource.id).replace(/\\D+/g,''))||1)-1);
  const start=(idx*4)%Math.max(1,baseOnly.length);
  pushList(baseOnly.slice(start,start+8).concat(baseOnly.slice(0,8)));
 }
 return merged.slice(0,resource.kind==='test'?24:12);
}

function buildUnifiedSkillMapMarkup(resource,asAnswer){
 const ctx=window.nafsLearning?.context();
 const bank=ctx?.bank;
 const grade=resource.grade,subject=resource.subject;
 const pathQs=(bank?.questions||[]).filter(q=>q.grade===grade&&q.subject===subject&&!q.reassessment&&!q.referenceQuestionId);
 const groups=window.NafsSkillExports?.groupsFor?window.NafsSkillExports.groupsFor(pathQs):[];
 const school=saved.school?\`<p class="nafs-uf-school">المدرسة: \${esc(saved.school)}\${saved.teacher?' · إعداد: '+esc(saved.teacher):''}</p>\`:'';
 return \`<article class="skill-export-document nafs-unified-library-doc" lang="ar" dir="rtl">
  <header class="skill-export-cover">
   <p class="skill-export-eyebrow">منصة الترقية الإلكترونية · Upgrade Nafes · وثيقة موحّدة A4</p>
   <h1>\${esc(resource.title)}</h1>
   <p class="skill-export-path">\${esc(grades[grade])} · \${esc(subjects[subject])}</p>
   \${school}
   <p class="skill-export-copy">\${asAnswer?'دليل المعلم وتوزيع المهارات':'خريطة المهارات ونواتج التعلّم المستهدفة'}</p>
   <div class="skill-export-counts">
    <span>\${ar(groups.length||8)} مهارات رئيسة</span>
    <span>\${ar(pathQs.length||20)} سؤالًا مرجعيًا في المسار</span>
    <span>أسابيع البداية: \${(resource.weeks||[1,2]).map(ar).join('، ')}</span>
   </div>
   <p class="skill-export-note">خريطة منهجية موحّدة لمسار \${esc(grades[grade])} (\${esc(subjects[subject])}) مرتبطة مباشرة ببنك الأسئلة المراجع وخطط التحسين في المنصة.</p>
  </header>
  <section class="skill-export-index">
   <h2>مصفوفة المهارات والمجالات المستهدفة في المسار</h2>
   <table>
    <thead><tr><th>م</th><th>المهارة المستهدفة</th><th>المجال</th><th>أسئلة التدريب</th><th>إجراء المتابعة في المنصة</th></tr></thead>
    <tbody>
     \${(groups.length?groups:[{name:'مهارات الفهم والتطبيق الأساسية',group:subjects[subject],questions:pathQs}]).map((g,i)=>\`<tr>
      <td>\${ar(i+1)}</td>
      <td><strong>\${esc(g.name)}</strong></td>
      <td>\${esc(g.group)}</td>
      <td>\${ar(g.questions.length)}</td>
      <td>\${asAnswer?'تشخيص أولي ← ورقة مهارة ← إعادة قياس مستقلة':'تدريب موجه + نشاط تفاعلي + تقويم'}</td>
     </tr>\`).join('')}
    </tbody>
   </table>
  </section>
  <section class="nafs-uf-box">
   <h2>خطوات توظيف خريطة المهارات في الفصل</h2>
   <ol class="nafs-uf-steps">
    <li><strong>التشخيص المبكر (الأسبوع ١):</strong> ابدأ بجولة استكشاف المهارات أو نموذج خط الأساس لتحديد المهارات التي تقل دقتها عن ٦٠٪.</li>
    <li><strong>التدريب المركّز وأوراق العمل (الأسابيع ٢–٧):</strong> افتح أي مهارة من الجدول أعلاه لتنزيل ورقة عملها الموحّدة A4 مع مفتاح الإجابة والشرح التفصيلي.</li>
    <li><strong>إعادة القياس وتوثيق الأثر (الأسابيع ٦–١٠):</strong> طبّق أسئلة إعادة القياس الموازية ووثّق التحسن (قبل ← بعد) في ملف نافس المدرسي.</li>
   </ol>
  </section>
  <footer class="skill-export-footer">وثيقة موحّدة بتصميم منصة نافس · \${esc(grades[grade])} · \${esc(subjects[subject])} · upgrade-nafes.top</footer>
 </main>\`;
}

function buildUnifiedAnalysisMarkup(resource,asAnswer){
 const grade=resource.grade==='all'?'g6':resource.grade;
 const allowedSubjects=grade==='g3'?[['reading','القراءة'],['math','الرياضيات']]:[['reading','القراءة'],['math','الرياضيات'],['science','العلوم']];
 const school=saved.school||'........................................';
 const teacher=saved.teacher||'........................................';
 return \`<article class="skill-export-document nafs-unified-library-doc" lang="ar" dir="rtl">
  <header class="skill-export-cover">
   <p class="skill-export-eyebrow">منصة الترقية الإلكترونية · Upgrade Nafes · نموذج تحليل موحّد A4</p>
   <h1>\${esc(resource.title)} — \${esc(grades[resource.grade])}</h1>
   <p class="skill-export-path">\${allowedSubjects.map(([,n])=>n).join(' · ')} · إطار نافس ٢٠٢٦</p>
   <p class="skill-export-copy">\${asAnswer?'نموذج إرشادي للمعلم والمنسق':'استمارة رصد وتحليل نتائج المحاكاة'}</p>
   <p class="skill-export-identity">المدرسة: \${esc(school)} &nbsp;·&nbsp; المنسق/المعلم: \${esc(teacher)} &nbsp;·&nbsp; التاريخ: .... / .... / ٢٠٢٦م</p>
   <p class="skill-export-note">يُستخدم هذا النموذج الموحّد لتفريغ نتائج الاختبار المحاكي المجمّعة (دون أسماء طلاب) وتحديد المهارات الثلاث ذات الأولوية للتدخل العلاجي.</p>
  </header>
  <section class="skill-export-index">
   <h2>١. ملخص أداء الفصول في الاختبار المحاكي</h2>
   <table>
    <thead><tr><th>المادة</th><th>عدد المشاركين</th><th>متوسط الإتقان ٪</th><th>نسبة الإكمال</th><th>المهارة الأعلى إتقانًا</th><th>المهارة الأضعف (أولوية ١)</th></tr></thead>
    <tbody>
     \${allowedSubjects.map(([,subjName])=>\`<tr>
      <td><strong>\${esc(subjName)}</strong></td>
      <td>\${asAnswer?'≥ ٥ طلاب':'........'}</td>
      <td>\${asAnswer?'يُحسب من الفرص':'........ ٪'}</td>
      <td>\${asAnswer?'تلقائي في اللوحة':'........ ٪'}</td>
      <td>\${asAnswer?'تُوجّه للإثراء':'........................'}</td>
      <td>\${asAnswer?'تُحوّل لخطة أسبوعين':'........................'}</td>
     </tr>\`).join('')}
    </tbody>
   </table>
  </section>
  <section class="skill-export-index">
   <h2>٢. مصفوفة المهارات الحرجة وخطة التدخل لأسبوعين</h2>
   <table>
    <thead><tr><th>م</th><th>المادة والمهارة ذات الأولوية</th><th>نسبة القياس القبلي</th><th>الإجراء العلاجي وأوراق العمل</th><th>الهدف بعد أسبوعين</th><th>نتيجة إعادة القياس</th></tr></thead>
    <tbody>
     \${[1,2,3,4].map(n=>\`<tr>
      <td>\${ar(n)}</td>
      <td>\${asAnswer?'مهارة دون ٦٠٪ من تقرير المحاكاة':'........................................'}</td>
      <td>\${asAnswer?'قبل التدخل':'........ ٪'}</td>
      <td>\${asAnswer?'شرح ١٠ د + ورقة مهارة A4 + نشاط':'........................................'}</td>
      <td>\${asAnswer?'+١٠ إلى +١٥٪':'........ ٪'}</td>
      <td>\${asAnswer?'قياس موازٍ مستقل':'........ ٪'}</td>
     </tr>\`).join('')}
    </tbody>
   </table>
  </section>
  <footer class="skill-export-footer">نموذج موحّد بتصميم منصة نافس · يرتبط مباشرة بأداة خطة الأسبوعين (/school-plan) وملف نافس المدرسي (/school-readiness)</footer>
 </main>\`;
}

function buildUnifiedSchoolFormMarkup(resource,asAnswer){
 if(resource.id.startsWith('map-'))return buildUnifiedSkillMapMarkup(resource,asAnswer);
 if(resource.id.startsWith('analysis-'))return buildUnifiedAnalysisMarkup(resource,asAnswer);
 const spec=LIBRARY_FORM_BLUEPRINTS[resource.id]||LIBRARY_FORM_BLUEPRINTS['form-tracking'];
 const pfKey=LIBRARY_PORTFOLIO_SECTIONS[resource.id]||'overview';
 const school=saved.school||'........................................';
 const teacher=saved.teacher||'........................................';
 return \`<article class="skill-export-document nafs-unified-library-doc" lang="ar" dir="rtl">
  <header class="skill-export-cover">
   <p class="skill-export-eyebrow">منصة الترقية الإلكترونية · Upgrade Nafes · \${esc(spec.kicker)}</p>
   <h1>\${esc(resource.title)}</h1>
   <p class="skill-export-path">\${esc(grades[resource.grade])} · \${esc(subjects[resource.subject])} · الأسابيع: \${(resource.weeks||[1]).map(ar).join('، ')}</p>
   <p class="skill-export-copy">\${asAnswer?'نسخة إرشادية موثّقة للمعلم والمنسق':'نموذج عمل مدرسي موحّد قابل للطباعة A4'}</p>
   <p class="skill-export-identity">المدرسة: \${esc(school)} &nbsp;·&nbsp; المسؤول: \${esc(teacher)} &nbsp;·&nbsp; الفصل الدراسي: ................ &nbsp;·&nbsp; التاريخ: .... / .... / ٢٠٢٦م</p>
   <p class="skill-export-note"><strong>الهدف التربوي:</strong> \${esc(spec.goal)}</p>
  </header>
  <section class="skill-export-index">
   <h2>جدول التنظيم والتوثيق الميداني</h2>
   <table>
    <thead><tr>\${spec.columns.map(c=>\`<th>\${esc(c)}</th>\`).join('')}</tr></thead>
    <tbody>
     \${spec.rows.map(row=>\`<tr>\${row.map((cell,idx)=>idx===0?\`<td><strong>\${esc(cell)}</strong></td>\`:\`<td>\${esc(cell)}</td>\`).join('')}</tr>\`).join('')}
    </tbody>
   </table>
  </section>
  <section class="nafs-uf-box">
   <h2>قائمة التحقق والربط بملف نافس المدرسي (١٤ قسمًا)</h2>
   <ul class="nafs-uf-checks">
    \${spec.checks.map(item=>\`<li><span class="nafs-uf-box-check">✓</span> \${esc(item)}</li>\`).join('')}
   </ul>
   <p class="skill-export-note">ملاحظات وتوصيات إضافية للمدرسة (دون أسماء طلاب):<br>____________________________________________________________________________________________________<br>____________________________________________________________________________________________________</p>
  </section>
  <footer class="skill-export-footer">وثيقة رسمية موحّدة بتصميم منصة نافس · ترتبط بقسم «\${esc(resource.title)}» في ملف نافس المدرسي (/school-readiness#school-portfolio:\${esc(pfKey)})</footer>
 </main>\`;
}

function buildUnifiedLibraryMarkup(resource,asAnswer){
 if(!resource)return '';
 if(resource.kind==='plan'||resource.kind==='form'){
  return buildUnifiedSchoolFormMarkup(resource,asAnswer);
 }
 const ctx=window.nafsLearning?.context();
 const bank=ctx?.bank;
 const questions=selectUnifiedLibraryQuestions(resource);
 if(!bank||!questions.length||!window.NafsSkillExports?.markup){
  return buildUnifiedSchoolFormMarkup(resource,asAnswer);
 }
 const groups=window.NafsSkillExports.groupsFor(questions);
 const selection={
  grade:resource.grade,
  subject:resource.subject,
  scope:resource.kind==='test'?'all':'week',
  week:resource.weeks?.[0]||1,
  goal:resource.description||'تدريبات موحّدة ومراجعة من بنك أسئلة منصة نافس مع شرح تفصيلي لكل سؤال.',
  questions,
  groups,
  title:resource.title,
  scopeLabel:types[resource.kind]+' · الأسابيع '+(resource.weeks||[1]).map(ar).join('، '),
 };
 return window.NafsSkillExports.markup(selection,bank,{
  copy:asAnswer?'teacher':'student',
  format:value=>window.nafsLearning?.numberSpan?.(value)||esc(value),
  visual:q=>window.NafsQuestionVisuals?.render?.(q)||'',
  baseUrl:new URL('/',location.href).href,
  school:saved.school||'',
  teacher:saved.teacher||'',
 });
}

function ensureUnifiedViewerHost(){
 const stage=$('.page-stage');
 if(!stage)return null;
 let host=$('#unifiedDocStage',stage);
 if(!host){
  host=document.createElement('div');
  host.id='unifiedDocStage';
  host.className='nafs-unified-doc-stage';
  stage.prepend(host);
 }
 let bar=$('#unifiedDocToolbar');
 if(!bar){
  bar=document.createElement('div');
  bar.id='unifiedDocToolbar';
  bar.className='nafs-unified-doc-toolbar';
  $('.viewer-toolbar')?.before(bar);
 }
 return {stage,host,bar};
}
`;
}

async function downloadLibraryResource() {
  const dialog = $('#resourceDialog');
  const resource = currentResource;
  if (!resource) return;
  const answers = answerMode;
  const pages = [...currentPages];
  const revision = resourceRevision;
  const route = routeRevision;
  const current = () => dialog.open && currentResource === resource &&
    answerMode === answers && resourceRevision === revision && routeRevision === route;
  const title = (answers ? 'مفتاح-الإجابة-' : '') + resource.title;
  const useLegacy = typeof libraryLegacyScanMode !== 'undefined' && libraryLegacyScanMode === true;
  if (!useLegacy && typeof buildUnifiedLibraryMarkup === 'function') {
    if (resource.kind !== 'plan' && resource.kind !== 'form' && !window.nafsLearning?.context?.()?.bank && typeof window.nafsLearning?.whenReady === 'function') {
      try { await window.nafsLearning.whenReady(); } catch {}
    }
    const html = buildUnifiedLibraryMarkup(resource, answers);
    if (html && window.NafsExport?.pdf) {
      const result = await window.NafsExport.pdf({
        html,
        title,
        filename: title,
        styles: ['/skill-exports.css?v=1', '/question-visuals.css?v=1', '/nafs-ui.css?v=8'],
        current,
      });
      if (result && current()) toast('ملف PDF الموحّد جاهز للتنزيل.');
      return;
    }
  }
  const result = await window.NafsExport.pdf({
    title,filename:title,current,originalPageCount:pages.length,
    appendPages:async (pdf,isCurrent) => {
      const source = await pdf.constructor.load(await sourceBytes(resource.source));
      if (!isCurrent()) return;
      const selected = await pdf.copyPages(source,pages.map(page => page-1));
      if (isCurrent()) for (const page of selected) pdf.addPage(page);
    },
  });
  if (result && current()) toast('ملف PDF جاهز للتنزيل.');
}

export function patchLibraryClient(source) {
  const edits = [
    ["async function init(){try{\n data=await readAsset('content.json?v=12','json');","async function init(){try{\n view=routeView();\n try{data=await readAsset('content.json?v=12','json');}catch(err){if(err?.message!=='Asset request timed out')throw err;data=await readAsset('content.json?v=12','json');}"],
    [",print:'حقيبة الطباعة'",""],
    [" updateCounts();updateDialogQueue();"," updateCounts();"],
    ["!['favorite','done','queue'].includes(action)","!['favorite','done'].includes(action)"],
    ["{favorite:'favorites',done:'done',queue:'queue'}","{favorite:'favorites',done:'done'}"],
    ["action==='favorite'?(on?'إزالة من المفضلة':'حفظ في المفضلة'):action==='done'?(on?'إلغاء إنجاز':'إنجاز'):(on?'إزالة من':'إضافة إلى')+' حقيبة الطباعة'","action==='favorite'?(on?'إزالة من المفضلة':'حفظ في المفضلة'):(on?'إلغاء إنجاز':'إنجاز')"],
    ["action==='done'?(on?'تم الإنجاز؛ اضغط للتراجع':'تحديد كمُنجز'):(on?'إزالة من حقيبة الطباعة':'إضافة لحقيبة الطباعة')","on?'تم الإنجاز؛ اضغط للتراجع':'تحديد كمُنجز'"],
    ["$('#queueCount').textContent=ar(saved.queue.length);$('#printCountPill').textContent=ar(saved.queue.length);",""],
    ["const currentRoute=()=>location.hash||'#home';",`function libraryRoute(hash){return hash==='#print'?'#library':hash;}
const currentRoute=()=>location.hash||'#home';
function replaceRetiredRoute(){
 const hash=libraryRoute(location.hash);
 if(hash!==location.hash)history.replaceState(history.state,'',hash);
}`],
    [" if(typeof hash!=='string'||!hash.startsWith('#'))return;"," if(typeof hash!=='string'||!hash.startsWith('#'))return;\n hash=libraryRoute(hash);"],
    [" if(!Object.hasOwn(viewTitles,next))next='home';"," if(next==='print')next='library';\n if(!Object.hasOwn(viewTitles,next))next='home';"],
    ["improvement:'خطة التحسين'","improvement:'المهارات والدروس'"],
    ["games:'الأنشطة والألعاب'","games:'المختبرات والألعاب'"],
    ["practice:'التدريب التفاعلي'","practice:'محاكي الاختبار'"],
    [" // A browser traversal emits both popstate and hashchange. Render it once."," replaceRetiredRoute();\n // A browser traversal emits both popstate and hashchange. Render it once."],
    ["const isLibrary=view==='library',isPlan=view==='plans',isPrint=view==='print';","const isPlan=view==='plans';"],
    ["$('#filters').hidden=isPlan||isPrint;$('#resultToolbar').hidden=isPlan||isPrint;$('#typeTabs').hidden=view==='tests';$('#resourceGrid').hidden=isPlan||isPrint;$('#pagination').hidden=isPlan||isPrint;$('#plansView').hidden=!isPlan;$('#printView').hidden=!isPrint;$('#openPrintBtn').hidden=isPrint;","$('#filters').hidden=isPlan;$('#resultToolbar').hidden=isPlan;$('#typeTabs').hidden=view==='tests';$('#resourceGrid').hidden=isPlan;$('#pagination').hidden=isPlan;$('#plansView').hidden=!isPlan;"],
    ["library:'ابحث عن مهارة، أو صفِّ المحتوى لتجد المورد المناسب.'","library:'نماذج وأوراق عمل واختبارات وسجلات مدرسية بتصميم نافس الموحّد A4، مع مفتاح إجابة وشرح للمعلم.'"],
    [",print:'اجمع الموارد المطلوبة في ملف PDF واحد، أو اطبعها مباشرة.'",""],
    [":isPrint?'محتواك المختار. جاهز للحصة.'",""],
    ["نماذج تدريبية مدرسية غير رسمية من ملفك الشامل. التنزيل والطباعة للحقيبة يستخدمان نسخة الطالب فقط؛ مفتاح الإجابة متاح بشكل منفصل داخل كل اختبار.","افتح الاختبار لتنزيل نسخة الطالب أو مفتاح الإجابة بالتنسيق الموحّد A4."],
    ["if(isPlan)return renderPlans();if(isPrint)return renderQueue();","if(isPlan)return renderPlans();"],
    [":view==='print'?'print'",""],
    [",queued=saved.queue.includes(r.id)",""],
    ["r.kind==='training'?(r.term===1?'الفصل الدراسي الأول':'الفصل الدراسي الثاني')+' • '+pageLabel(r.pages.length)+' من التدريب الأصلي.':esc(r.description)","r.kind==='training'?(r.term===1?'الفصل الدراسي الأول':'الفصل الدراسي الثاني')+' • ورقة عمل موحّدة A4 مع مفتاح إجابة وشرح للمعلم.':esc(r.description)"],
    ["let currentResource=null,currentPages=[],pageIndex=0,answerMode=false,toastTimer;","let currentResource=null,currentPages=[],pageIndex=0,answerMode=false,toastTimer,resourceRevision=0;"],
    ["if(asAnswer&&!r.answerPages.length)asAnswer=false;\n currentResource=r;$('#solveResource').hidden=r.kind!=='test'||asAnswer;$('#solveResource').onclick=()=>{$('#resourceDialog').close();window.startNafsResource?.(r.id);};answerMode=asAnswer;currentPages=asAnswer?r.answerPages:r.pages;pageIndex=0;\n $('#dialogTitle').textContent=(asAnswer?'مفتاح الإجابة · ':'')+r.title;\n $('#dialogMeta').textContent=grades[r.grade]+' · '+subjects[r.subject]+' · '+types[r.kind];\n $('#answerResource').hidden=!r.answerPages.length;$('#answerResource').textContent=asAnswer?'العودة إلى نسخة الطالب':'مفتاح الإجابة للمعلم';",
    "resourceRevision++;currentResource=r;libraryLegacyScanMode=false;$('#solveResource').hidden=r.kind!=='test'||asAnswer;$('#solveResource').onclick=()=>{$('#resourceDialog').close();window.startNafsResource?.(r.id);};answerMode=Boolean(asAnswer);currentPages=(asAnswer&&r.answerPages?.length)?r.answerPages:r.pages;pageIndex=0;\n $('#dialogTitle').textContent=(answerMode?'مفتاح الإجابة ودليل المعلم · ':'')+r.title;\n $('#dialogMeta').textContent=grades[r.grade]+' · '+subjects[r.subject]+' · '+types[r.kind]+' · تنسيق نافس الموحّد A4';\n $('#answerResource').hidden=false;$('#answerResource').textContent=answerMode?'عرض نسخة الطالب / النموذج':'مفتاح الإجابة ودليل المعلم';"],
    [" $('#queueResource').hidden=asAnswer;updateDialogQueue();\n",""],
    ["function showPage(){\n const img=$('#pageImage');img.classList.remove('zoom');img.hidden=false;$('#imageError').hidden=true;img.alt=(answerMode?'مفتاح الإجابة: ':'')+currentResource.title+'، الصفحة '+ar(pageIndex+1);img.src=`pages/${currentResource.source}/${currentPages[pageIndex]}.webp`;\n const zoom=$('#zoomPage');if(zoom){zoom.setAttribute('aria-pressed','false');zoom.textContent='تكبير الصفحة';}\n $('#pageIndicator').textContent='صفحة '+ar(pageIndex+1)+' من '+ar(currentPages.length);$('#prevPage').disabled=pageIndex===0;$('#nextPage').disabled=pageIndex===currentPages.length-1;\n $('.page-stage').scrollTo(0,0);\n}",
    `function showPage(){
 const ui=ensureUnifiedViewerHost();
 const img=$('#pageImage'),toolbar=$('.viewer-toolbar');
 const pfSection=LIBRARY_PORTFOLIO_SECTIONS[currentResource?.id];
 if(ui?.bar){
  ui.bar.innerHTML='<span class="nafs-ud-badge"><i></i>تنسيق منصة نافس الموحّد · A4</span>'
   +'<div class="nafs-ud-actions">'
   +(pfSection?'<a class="button light nafs-ud-link" href="/school-readiness?section='+encodeURIComponent(pfSection)+'#school-portfolio">فتح في ملف نافس المدرسي (١٤ قسمًا)</a>':'')
   +(currentResource?.id?.startsWith('analysis-')||currentResource?.id==='form-improvement'?'<a class="button light nafs-ud-link" href="/school-plan">فتح أداة خطة الأسبوعين</a>':'')
   +'<button type="button" class="button light nafs-ud-toggle" id="toggleLegacyScan">'+(libraryLegacyScanMode?'العودة للتنسيق الموحّد A4':'عرض المرجع المصوّر الأصلي')+'</button>'
   +'</div>';
  const toggleBtn=$('#toggleLegacyScan',ui.bar);
  if(toggleBtn)toggleBtn.onclick=()=>{libraryLegacyScanMode=!libraryLegacyScanMode;showPage();};
 }
 if(!libraryLegacyScanMode&&ui?.host){
  ui.host.hidden=false;
  ui.host.innerHTML=buildUnifiedLibraryMarkup(currentResource,answerMode);
  img.hidden=true;$('#imageError').hidden=true;
  if(toolbar)toolbar.hidden=true;
  $('.page-stage').scrollTo(0,0);
  return;
 }
 if(ui?.host)ui.host.hidden=true;
 if(toolbar)toolbar.hidden=false;
 img.classList.remove('zoom');img.hidden=false;$('#imageError').hidden=true;img.alt=(answerMode?'مفتاح الإجابة: ':'')+currentResource.title+'، الصفحة '+ar(pageIndex+1);img.src=\`pages/\${currentResource.source}/\${currentPages[pageIndex]}.webp\`;
 const zoom=$('#zoomPage');if(zoom){zoom.setAttribute('aria-pressed','false');zoom.textContent='تكبير الصفحة';}
 $('#pageIndicator').textContent='صفحة '+ar(pageIndex+1)+' من '+ar(currentPages.length);$('#prevPage').disabled=pageIndex===0;$('#nextPage').disabled=pageIndex===currentPages.length-1;
 $('.page-stage').scrollTo(0,0);
}`],
    ["$('#heroPlan').onclick=()=>go('plans');$('#openPrintBtn').onclick=()=>go('print');","$('#heroPlan').onclick=()=>go('plans');"],
    ["$('#downloadResource').onclick=()=>withBusy($('#downloadResource'),()=>downloadPdf([currentResource],(answerMode?'مفتاح-الإجابة-':'')+currentResource.title,answerMode));","$('#downloadResource').onclick=()=>withBusy($('#downloadResource'),downloadLibraryResource);"],
    ["$('#printResource').onclick=()=>printRows([currentResource],false,answerMode);\n",""],
    ["window.addEventListener('nafs-learning-hydrated',()=>syncResourceSelection(routedResource()));","window.addEventListener('nafs-learning-hydrated',()=>{syncResourceSelection(routedResource());if($('#resourceDialog')?.open&&currentResource&&!libraryLegacyScanMode)showPage();});"],
    [" $('#loadState').hidden=true;$('#contentArea').hidden=false;$('#resourceTotal').textContent=ar(resources.filter(r=>r.id!=='form-reference').length);view=routeView();"," replaceRetiredRoute();\n $('#loadState').hidden=true;$('#contentArea').hidden=false;$('#resourceTotal').textContent=ar(resources.filter(r=>r.id!=='form-reference').length);view=routeView();"],
  ];
  let code = edits.reduce((text,[before,after]) => replaceOnce(text,before,after),source);
  code = replaceSection(code,'<button data-action="queue"','</div></div></div></article>');
  code = replaceSection(code,'function renderQueue(){','function openResource(');
  code = replaceSection(code,'function updateDialogQueue(){','function showPage(');
  code = replaceSection(code,'let pdfLibraryPromise,pdfPreparing=false;','function closeNav(',
    buildLibraryUnifiedRuntime()+'\nconst downloadLibraryResource='+downloadLibraryResource.toString()+';\n\n');
  code = replaceSection(code," if(b.dataset.action==='queue')","});\n", '');
  return replaceSection(code,"$('#queueResource').onclick=","$('#downloadResource').onclick=");
}

export function patchActivityWorksheets(source) {
  let code = replaceSection(source,'<button class="button light" data-add-activity-bag=','<button class="button primary" data-print-activity>');
  code = replaceOnce(code,`<button class="button primary" data-print-activity>\${icon('print')}طباعة / حفظ PDF</button>`,
    `<button type="button" class="button primary" data-document-activity="pdf">\${icon('download')}تنزيل ورقة النشاط PDF</button>`);
  code = replaceOnce(code,"عند الطباعة تختفي أزرار الموقع، ويظل مفتاح المعلم في نسخة منفصلة.","نزّل ورقة الطالب أو مفتاح المعلم من هنا.");
  code = replaceSection(code,"  const addBag=e.target.closest(","  const related=e.target.closest(");
  code = replaceSection(code,"  const printButton=e.target.closest(","  const copy=e.target.closest(");
  code = replaceSection(code,' function addToBag(id){',' window.renderNafsHome=');
  code = replaceOnce(code,"else if(view==='print'&&data)renderQueue();","");
  return replaceOnce(code,"else if(view==='print')renderQueue();","");
}

export function patchStudioLibrary(source) {
  return replaceOnce(source,"['print','print','حقيبة الطباعة','أوراق الأنشطة والموارد المختارة'],","");
}
