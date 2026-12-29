// Original practice items. Grade 5 science, 1447 edition, semester 1, pp. 144–152.
// The textbook is a scope reference only. No textbook questions, images or answer keys are imported.
// https://www.mnhaji.com/wp-content/uploads/2025/07/book-eulum5g1.pdf#page=144
const rows=[
  ['plateau','تمييز الهضبة من السهل','understand','easy',
   'وصل فريق إلى أرض واسعة مستوية بعد صعود طريق مرتفع، ورأى الأراضي المحيطة أسفل منه. ما المعلم الذي يقف عليه؟',
   ['وادٍ','هضبة','خانق','سهل ساحلي'],1,
   'سطح الهضبة منبسط ويرتفع عن محيطه، أما الاستواء وحده فلا يكفي لتمييزها عن السهل.'],
  ['delta','تحديد موقع الدلتا عند مصب النهر','apply','medium',
   'على خريطة نهر، ظهر عند التقائه بالبحر لسان من الرواسب يشبه المثلث وتتفرع فوقه المياه. ما اسمه؟',
   ['المنبع','الشلال','الخانق','الدلتا'],3,
   'تتراكم الرواسب عند مصب النهر وقد تتخذ شكلًا مثلثًا وتتفرع فوقها مجاريه، فتتكون الدلتا.'],
  ['shelf','تحديد الرصيف القاري والمنحدر القاري','understand','easy',
   'غادر قارب ساحل القارة فوق مياه ضحلة، ثم بلغ منطقة يزداد فيها العمق بسرعة. فوق أي معلم كان القارب قبل هذا التغير؟',
   ['الرصيف القاري','المنحدر القاري','الأخدود البحري','ظهر المحيط'],0,
   'يمتد الرصيف القاري في المياه الضحلة المجاورة للساحل، ويليه المنحدر القاري الأشد ميلًا.'],
  ['sonar','استنتاج عمق قاع المحيط باستخدام السبر الصوتي','analyze','medium',
   'أرسلت سفينة نبضة صوتية نحو القاع في أربعة مواقع. عند ثبات سرعة الصوت، في أي موقع كان الماء أعمق؟',
   ['عاد الصدى بعد ثانيتين','عاد الصدى بعد أربع ثوانٍ','عاد الصدى بعد ست ثوانٍ','عاد الصدى بعد ثلاث ثوانٍ'],2,
   'تقطع النبضة مسارًا إلى القاع ثم تعود. كلما طال زمن عودتها عند ثبات سرعتها زاد العمق، وست ثوانٍ أطول الأزمنة.'],
  ['trench','تفسير مقطع في قاع المحيط وتحديد الأخدود البحري','apply','medium',
   'في نموذج لقاع المحيط، صنع طالب شقًّا طويلًا ضيقًا يهبط إلى أعمق نقطة في النموذج. أي معلم يمثله؟',
   ['أخدود بحري','جبل بحري','سهل قاعي منبسط','رصيف قاري'],0,
   'الأخدود منخفض طويل وضيق وعميق، بينما السهل القاعي واسع ومنبسط.'],
  ['plates','ربط حركة الصفائح الأرضية باتساع البحر الأحمر','analyze','medium',
   'أظهر قياس متكرر أن المسافة بين نقطتين على جانبي البحر الأحمر تزداد ببطء. أي حركة للصفيحتين تفسر ذلك؟',
   ['تتقاربان','تتحركان معًا في اتجاه واحد بالسرعة نفسها','تتباعدان','تثبتان في مكانيهما'],2,
   'تبتعد الصفيحة العربية عن الصفيحة الإفريقية، فيزداد عرض البحر الأحمر تدريجيًا.'],
  ['layers','تحديد مكونات الغلاف الصخري للأرض','remember','easy',
   'لوّن طالب القشرة والجزء الصلب من أعلى الستار بلون واحد في مجسّم الأرض. ماذا يمثل اللون؟',
   ['الغلاف المائي','الغلاف الحيوي','الغلاف الجوي','الغلاف الصخري'],3,
   'يجمع الغلاف الصخري القشرة والجزء الصلب من أعلى الستار، وينقسم إلى صفائح.'],
  ['seamount','التمييز بين الجبل البحري والجزيرة البركانية','apply','medium',
   'ارتفع جبل بركاني من قاع البحر وبقيت قمته مغمورة. أي تغير يجعل الجزء العلوي منه جزيرة؟',
   ['اتساع قاعدته وحدها','بروز قمته فوق سطح الماء','زيادة عمق الماء فوق قمته','تراكم الرمال حول قاعدته فقط'],1,
   'لا تصبح القمة جزيرة إلا عندما تظهر فوق سطح الماء وتحيط بها المياه.']
];

export function addLandforms(base,spec){
  const s=base.scope;
  if(s?.gradeId!=='p5'||s.subject!=='science'||s.semester!==1||s.edition!=='1447'||
     s.examType!=='final'||s.period||base.semesterStatus!=='proven'||base.semesterUnverified||
     spec.sourceText||spec.passages?.length||spec.media?.length||spec.courseId||!spec.types.includes('mcq'))return base;
  // An existing question establishes only the chapter and edition. It is not
  // relabelled as 5-1. Both source papers and their challenge anchors stay intact.
  const unitId='editorial-p5-science-final-s1-u5';
  const chapter=base.questions.find(q=>q.catalogItemId==='ws-p5-science-final-s1-a-q9'&&
    q.unitId===unitId&&q.semesterStatus==='proven'&&q.curriculumRef?.id==='moe-1447-p5-science');
  if(!chapter)return base;
  const additions=rows.map(([slug,outcomeAr,bloom,difficulty,stem,texts,correctIndex,explanation])=>{
    const options=texts.map((text,i)=>({id:'opt_'+(i+1),text}));
    const catalogItemId='ws-v37-p5-science-s1-u5-l1-'+slug;
    return {
      id:'bank_q_'+catalogItemId,catalogItemId,gradeId:s.gradeId,subject:s.subject,examType:s.examType,
      term:1,semester:1,edition:s.edition,semesterStatus:'proven',semesterTag:chapter.semesterTag,
      curriculumRef:{...chapter.curriculumRef,pages:'144–152'},unitId,unitAr:'أرضنا المتغيرة',
      lessonId:'editorial-p5-science-final-s1-الدرس ٥-١',lessonAr:'الدرس ٥-١: معالم سطح الأرض',
      type:'mcq',stem,options,answerKey:texts[correctIndex],correctIndex,correctOptionId:options[correctIndex].id,
      explanation,skillId:outcomeAr,outcomeAr,bloom,difficulty,difficultyCalibration:'editorial_estimate_only',
      sourceType:'catalog_bank',sourceVersion:'landforms-v37',sourceReviewState:'internal_checks_only',
      humanExpertVerified:false,needsHumanSmeSignoff:true,isOfficialExam:false
    };
  });
  // Include one item in a standard 20-question paper before a repeated lesson.
  // Keep the displaced original available in the same pool for longer requests.
  const questions=base.questions.slice();
  const repeat=questions.findIndex(q=>q!==chapter && q.modelId && q.lessonAr===chapter.lessonAr);
  if(repeat>=0 && spec.requestedCount>=20 && !spec.difficultyQuotas){
    const [deferred]=questions.splice(repeat,1,additions.shift());
    const lastSource=questions.findLastIndex(q=>q.modelId);
    questions.splice(Math.max(repeat,lastSource)+1,0,deferred);
  }
  questions.push(...additions);
  return {...base,questions};
}
