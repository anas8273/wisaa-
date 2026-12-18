// Original, finite questions for five confirmed components of the ETEC 2026
// reading outcomes. A page/indicator pointer is alignment, not official authorship
// or evidence that the whole compound indicator is covered by two questions.
const SOURCE='https://media.etec.gov.sa/media/sszdnh2h/%D9%86%D9%88%D8%A7%D8%AA%D8%AC-%D8%A7%D9%84%D8%AA%D8%B9%D9%84%D9%85-2026.pdf';
export const readingOutcomeCoverageSkills=[
 {key:'word-class',grade:'g3',name:'تصنيف الكلمات إلى اسم وفعل وحرف',group:'المفردات',outcomeCode:'1-1-1-2-3',referencePage:10,indicator:2},
 {key:'realistic-event',grade:'g3',name:'تمييز الحدث الواقعي من الخيالي',group:'التحليل والتقويم',outcomeCode:'3-1-1-2-3',referencePage:10,indicator:3},
 {key:'alternative-ending',grade:'g3',name:'اقتراح نهاية بديلة مترابطة',group:'التحليل والتقويم',outcomeCode:'3-1-1-2-3',referencePage:10,indicator:5},
 {key:'lexical-relations',grade:'g6',name:'تصنيف المرادفات والأضداد في السياق',group:'المفردات',outcomeCode:'1-1-1-2-6',referencePage:12,indicator:3},
 {key:'summary-scope',grade:'g9',name:'تقويم تلخيص النص',group:'التحليل والتقويم',outcomeCode:'3-1-1-2-9',referencePage:14,indicator:5},
].map(s=>({...s,subject:'reading',anchorId:'coverage29-'+s.grade+'-reading-'+s.key+'-1',source:SOURCE}));
const rows=[];
function add(key,excerpt,prompt,answer,wrong,explanation,cognitiveDemand='reasoning'){
 rows.push({key,excerpt,prompt,answer,wrong,explanation,cognitiveDemand});
}

add('word-class','قرأ خالد كتابًا في المكتبة.',
 'ما تصنيف الكلمات «خالد، قرأ، في» بالترتيب؟',
 'اسم، فعل، حرف',
 ['فعل، اسم، حرف','اسم، حرف، فعل','حرف، فعل، اسم'],
 'خالد اسم شخص، وقرأ فعل يدل على عمل حدث، وفي حرف يربط المعنى في الجملة. ترتيب التصنيف يتبع ترتيب الكلمات في السؤال.','knowledge');
add('word-class','قطفت سلمى زهرة من الحديقة.',
 'أي كلمة في الجملة حرف؟',
 'من',
 ['قطفت','زهرة','الحديقة'],
 'من حرف يربط القطف بمكانه في الجملة. قطفت فعل، وزهرة والحديقة اسمان؛ فلا نصنف الكلمة بحسب طولها.','knowledge');

add('realistic-event','جلست مها تحت شجرة وفتحت كتابها. وفجأة تكلمت الشجرة بصوت سمعته مها، وطلبت منها أن تقرأ القصة بصوت عالٍ. ابتسمت مها وبدأت القراءة.',
 'أي حدث لا يمكن أن يقع في الواقع كما وصفته القصة؟',
 'تكلم الشجرة بصوت وطلبها قراءة القصة',
 ['جلوس مها تحت شجرة','فتح مها كتابها','قراءة مها القصة بصوت عالٍ'],
 'يمكن للطفلة الجلوس وفتح الكتاب والقراءة، أما الشجرة فلا تتكلم وتطلب كلامًا مسموعًا كما يفعل الإنسان. هذا الحدث من خيال القصة.');
add('realistic-event','خرجت قطة من صندوق مفتوح، ثم قفزت فوق كرسي منخفض. سمعت صوتًا عند الباب فركضت إلى الحديقة.',
 'ما الحكم الأدق على إمكان وقوع هذه الأحداث؟',
 'يمكن أن تقع؛ فالقطة تستطيع القيام بهذه الحركات',
 ['لا يمكن أن تقع؛ لأن الحيوان لا يتحرك دون مساعدة','نعرف أنها وقعت فعلًا لمجرد أن القصة ذكرتها','لا يمكن أن تقع؛ لأن القطة لا تستطيع الخروج من صندوق مفتوح'],
 'الأفعال الموصوفة ممكنة لقطة، لذلك القصة واقعية من حيث إمكان الأحداث. لكن إمكان حدوثها لا يثبت أنها وقعت فعلًا لقطة معينة.');

add('alternative-ending','رسمت هناء لوحة لمعرض الصف. قبل المعرض انسكب عليها ماء فطمس جزءًا من الرسم. في النهاية استعانت بمعلمتها وأعادت رسم الجزء التالف.',
 'أي نهاية بديلة تختلف عن النهاية المذكورة وتبقى مرتبطة بمشكلة اللوحة؟',
 'حوّلت هناء أثر الماء إلى غيمة في لوحتها، ثم عرضتها',
 ['استعانت هناء بمعلمتها وأعادت رسم الجزء التالف','فرحت هناء لأن الماء لم يمس اللوحة أصلًا','انتهى سباق الدراجات بفوز فريق لم يرد في القصة'],
 'تحويل أثر الماء إلى غيمة حل جديد مرتبط بتلف الرسم. الخيار المكرر ليس نهاية بديلة، وإنكار وصول الماء يناقض الحدث، وسباق الدراجات لا يرتبط بالقصة.');
add('alternative-ending','أعد سامي وأخته مسرحًا ورقيًا صغيرًا. عند العرض غاب صديقه الذي سيؤدي صوت إحدى الشخصيات. في النهاية تولت أخته الصوتين وأكملا العرض.',
 'أي نهاية واقعية أخرى تحافظ على أحداث القصة وتحل مشكلة غياب الصديق؟',
 'تدرّب سامي على صوت الشخصية الغائبة وأدّى الدور مع أخته',
 ['وصل الصديق في الموعد ولم يغب عن العرض','أدت الأخت الصوتين كما في النهاية المذكورة','تحولت الأوراق إلى طيور وتحدثت بدل جميع المشاركين'],
 'تولي سامي الدور يقدم حلًا مختلفًا يستجيب لغياب الصديق. إنكار الغياب يناقض الحدث، وتولي الأخت الصوتين يكرر النهاية، وتحول الأوراق إلى طيور تتحدث لا يحقق شرط النهاية الواقعية.');

add('lexical-relations','قالت المرشدة: كان الممر واسعًا يتسع لمرور مجموعتين، لكن الباب المؤدي إليه ضيق. وصف أحد الزوار الممر بأنه فسيح.',
 'أي تصنيف يوافق معاني «واسع، فسيح، ضيق» في النص؟',
 'واسع وفسيح متقاربان في المعنى، وضيق ضدهما',
 ['واسع وضيق مترادفان، وفسيح ضدهما','فسيح وضيق مترادفان، وواسع ضدهما','الكلمات الثلاث مترادفة لأنها تصف المكان'],
 'واسع وفسيح يدلان هنا على اتساع المكان، بينما ضيق يدل على قلة سعته. اشتراك الكلمات في وصف المكان لا يجعلها جميعًا مترادفة.','application');
add('lexical-relations','كان شرح المدرب جليًا: بيّن الخطوات بمثال، ففهمها الفريق. أما التعليمات القديمة فكانت غامضة، إذ لم تذكر ترتيب العمل.',
 'ما التصنيف الأنسب للكلمات بحسب هذا السياق؟',
 'جلي وواضح مترادفان، وغامض ضدهما',
 ['جلي وغامض مترادفان، وواضح ضدهما','واضح وغامض مترادفان، وجلي ضدهما','جلي وسريع مترادفان، وبطيء ضدهما'],
 'بيان الخطوات وفهمها قرينتان على أن جلي تعني واضح، والغموض ضد الوضوح. السياق لا يجعل سرعة الشرح معيارًا لمعنى جلي.','application');

add('summary-scope','جرّبت مكتبة المدرسة تمديد فتحها ساعة واحدة يومين في الأسبوع لمدة شهر. سجل المشرف عدد الزوار واستطلع آراء عشرين طالبًا استخدموا الوقت الإضافي. رحب بعضهم بالهدوء، وذكر آخرون صعوبة العودة إلى المنزل. أوصى التقرير بمواصلة تجربة محدودة بعد تنسيق النقل والإشراف، ولم يوص بتمديد يومي دائم لجميع الطلاب.',
 'أي ملخص يحفظ الفكرة والنتائج وحدود التوصية دون إضافة حكم جديد؟',
 'أظهرت تجربة تمديد محدودة فوائد وعائقًا في العودة، فأوصى التقرير بمتابعة مشروطة بتنسيق النقل والإشراف',
 ['أثبتت التجربة أن جميع الطلاب يريدون تمديدًا يوميًا دائمًا، وأوصت المكتبة بتطبيقه فورًا','سجل المشرف عدد الزوار واستطلع آراء عشرين طالبًا خلال شهر في مكتبة المدرسة','فشلت تجربة التمديد لأن بعض الطلاب واجهوا صعوبة في العودة، وأوصى التقرير بإلغائها'],
 'الملخص المناسب يجمع التجربة المحدودة وتنوع النتائج والتوصية المشروطة. التمديد اليومي للجميع تعميم غير وارد، وذكر إجراءات الجمع وحدها يغفل النتائج، والحكم بالفشل والإلغاء يضيف ما لم يقله التقرير.');
add('summary-scope','جمع فريق الحي روايات عن السوق القديم من ستة سكان، وقارنها بصور مؤرخة وسجل بلدي. اتفقت المصادر على موقع المدخل، واختلفت في سنة تجديده. نشر الفريق وصفًا للموقع، وأبقى تاريخ التجديد غير محسوم مع بيان موضع الاختلاف. ودعا أصحاب الوثائق الإضافية إلى مشاركتها بدل اختيار تاريخ بلا دليل كافٍ.',
 'أي ملخص أدق للنص؟',
 'وثق الفريق موقع المدخل من مصادر متفقة، وأبقى تاريخ التجديد غير محسوم ودعا إلى أدلة إضافية',
 ['أثبت الفريق سنة تجديد المدخل اعتمادًا على رواية ساكن واحد وتوقف عن جمع الوثائق','رفض الفريق جميع الروايات لأن بعضها اختلف، واكتفى بالصور في كل تفاصيل السوق','أجرى الفريق مقابلات مع ستة سكان عن السوق القديم وقارنها بصور وسجل بلدي'],
 'الملخص يحفظ ما تأكد وما بقي غير محسوم والخطوة المقترحة. حسم السنة أو رفض جميع الروايات يغير معنى النص، وذكر إجراءات الجمع وحدها لا يلخص نتيجته الأساسية.');

const counters=new Map();
export const readingOutcomeCoverageQuestions=rows.map((r,i)=>{
 const s=readingOutcomeCoverageSkills.find(x=>x.key===r.key);if(!s)throw Error('unknown_reading_coverage_skill');
 const ordinal=(counters.get(r.key)||0)+1;counters.set(r.key,ordinal);
 const id='coverage29-'+s.grade+'-reading-'+s.key+'-'+ordinal,correct=i%4,options=[...r.wrong];options.splice(correct,0,r.answer);
 return {id,grade:s.grade,subject:'reading',resource:'test-'+s.grade+'-reading',number:ordinal,question:'اقرأ النص: «'+r.excerpt+'»\n'+r.prompt,options,correct,explanation:r.explanation,hint:'ارجع إلى النص، وافحص معنى كل اختيار وعلاقته بما ورد.',skill:s.name,group:s.group,skillId:'skill-'+s.anchorId,referenceQuestionId:s.anchorId,baseQuestionId:s.anchorId,evidenceId:id,origin:'authored-outcome-question',reviewedPdf:false,enrichment:false,reassessment:false,sourcePage:null,passage:null,stimulus:null,cognitiveDemand:r.cognitiveDemand,officialOutcomeIds:[s.outcomeCode],proof:{kind:'text-evidence',excerpt:r.excerpt,evidence:r.explanation,expected:r.answer},provenance:{type:'platform-authored',label:'تدريب أصلي لناتج تعلم محدد',officialQuestion:false,alignment:'selected-outcome',outcomeCode:s.outcomeCode,source:SOURCE,referencePage:s.referencePage,indicator:s.indicator,scope:'Selected indicator component only; not full indicator coverage, calibrated difficulty, or a past official exam.'}};
});
export const readingOutcomeCoverageAnchorIds=readingOutcomeCoverageSkills.map(s=>s.anchorId);
export function validateReadingOutcomeCoverage(catalog={questions:readingOutcomeCoverageQuestions,skills:readingOutcomeCoverageSkills}){
 const seen=new Set();
 for(const q of catalog.questions){
  const s=catalog.skills.find(x=>x.anchorId===q.referenceQuestionId);
  if(!s||seen.has(q.id)||q.grade!==s.grade||q.subject!=='reading'||q.skill!==s.name||q.group!==s.group||q.skillId!=='skill-'+s.anchorId||q.baseQuestionId!==s.anchorId||q.evidenceId!==q.id||q.options?.length!==4||q.options.some(v=>typeof v!=='string'||!v.trim())||new Set(q.options.map(v=>v.normalize('NFKC').trim())).size!==4||!Number.isInteger(q.correct)||q.correct<0||q.correct>3||!q.question?.trim()||!q.explanation?.trim())throw Error('invalid_reading_outcome_question:'+q?.id);
  if(q.options[q.correct]!==q.proof?.expected||!q.proof.excerpt||!q.question.includes('«'+q.proof.excerpt+'»')||q.explanation!==q.proof.evidence)throw Error('invalid_reading_outcome_evidence:'+q.id);
  if(q.reviewedPdf!==false||q.reassessment!==false||q.sourcePage!==null||q.provenance?.officialQuestion!==false||q.provenance?.source!==SOURCE||q.provenance?.outcomeCode!==s.outcomeCode||q.provenance?.referencePage!==s.referencePage||q.provenance?.indicator!==s.indicator)throw Error('invalid_reading_outcome_provenance:'+q.id);
  seen.add(q.id);
 }
 for(const s of catalog.skills){const anchor=catalog.questions.find(q=>q.id===s.anchorId);if(!anchor||anchor.referenceQuestionId!==anchor.id||catalog.questions.filter(q=>q.referenceQuestionId===s.anchorId).length!==2)throw Error('missing_reading_outcome_anchor:'+s.anchorId);}
 return true;
}
validateReadingOutcomeCoverage();
export const readingOutcomeCoverageCatalog={version:1,questions:readingOutcomeCoverageQuestions,skills:readingOutcomeCoverageSkills,figures:{},passages:{},activityUnits:readingOutcomeCoverageSkills.map(s=>({id:'coverage29-unit-'+s.grade+'-reading-'+s.key,title:'تطبيقات — '+s.name,grade:s.grade,subject:'reading',kind:'bank',questionIds:readingOutcomeCoverageQuestions.filter(q=>q.referenceQuestionId===s.anchorId).map(q=>q.id),matchIds:[],modes:['quiz','boxes','cards'],passage:null,relatedResources:['test-'+s.grade+'-reading'],weeks:[]}))};
