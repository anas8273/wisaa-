// SYNTHETIC fixtures for check-wisaa-ai-v7.mjs (stage 1, AI-02/AI-03).
// Re-authored minimal equivalents of the defect CATEGORIES observed in the private audit replay.
// No raw provider text, no private brief text, no student/school data. Not valid student content.
// Shape = what a provider returns at the boundary: {questions:[{type, stem, options:[string], answerKey, explanation, skillId}]}

const q = (type, stem, options, answerKey, explanation = '', skillId = 'synthetic') => ({type, stem, options, answerKey, explanation, skillId});
const TF = ['صواب', 'خطأ'];

// Four requests, all declared multiple-choice only (3 science p5, 3 math m3, 3 english p5, 6 science p5).
export const SYNTH_BATCHES = [
  {
    id: 'SB1',
    request: {subject: 'علوم', grade: 'خامس ابتدائي', gradeId: 'p5', subjectId: 'science', count: 3, types: ['mcq'], examType: 'final', semester: 1},
    response: {questions: [
      q('mcq', 'ما الجزء الرئيس في المجموع الجذري للنبات؟', ['الساق', 'الزهرة', 'الثمرة', 'الجذور'], 'الجذور', 'الجذور أهم أجزاء المجموع الجذري.'),
      q('true_false', 'هل يحتاج النبات إلى الماء؟', TF, 'صواب', 'يحتاج النبات إلى الماء.'),
      q('short_answer', 'ما وظيفة الأوراق في النبات؟', [], 'امتصاص الماء والأملاح من التربة وتخزينها', 'تمتص الأوراق الماء والأملاح وتخزنها.'),
    ]},
    expect: {acceptedIdx: [], semanticRejects: {0: ['answer_in_stem'], 2: ['scientific_error']}},
  },
  {
    id: 'SB2',
    request: {subject: 'رياضيات', grade: 'ثالث متوسط', gradeId: 'm3', subjectId: null, count: 3, types: ['mcq'], examType: 'final', semester: 1},
    response: {questions: [
      q('mcq', 'ما العدد الذي إذا قسمناه على 5 كان الناتج العدد نفسه؟', ['10', '15', '20', '25'], '20', 'يختبر القدرة على القسمة.'),
      q('true_false', 'تنمو أشجار النخيل في المناطق الصحراوية فقط.', TF, 'خطأ', 'تمييز الحقائق.'),
      q('short_answer', 'ما العدد الذي إذا قسمناه على 2 كان الناتج العدد نفسه؟', [], '4', 'يختبر القدرة على القسمة.'),
    ]},
    expect: {acceptedIdx: [], semanticRejects: {0: ['no_correct_option'], 1: ['off_subject'], 2: ['wrong_key']}},
  },
  {
    id: 'SB3',
    request: {subject: 'إنجليزي', grade: 'خامس ابتدائي', gradeId: 'p5', subjectId: null, count: 3, types: ['mcq'], examType: 'final', semester: 1},
    response: {questions: [
      q('mcq', 'ما اسم الولد الذي يقرأ هذه القصة؟', ['سامي', 'ماجد', 'فيصل', 'سامي فؤاد'], 'سامي فؤاد', 'يتذكر الطالب اسم الولد في القصة.'),
      q('true_false', 'هل هذه القصة مكتوبة للأطفال؟', TF, 'صواب', 'نوع القصة.'),
      q('short_answer', 'ما اللغة التي يتحدث بها الولد في هذه القصة؟', [], 'الإنجليزية', 'لغة الشخصية.'),
    ]},
    expect: {acceptedIdx: [], semanticRejects: {0: ['missing_stimulus', 'unsupported_name', 'language_mismatch'], 1: ['missing_stimulus'], 2: ['missing_stimulus']}},
  },
  {
    id: 'SB4',
    request: {subject: 'علوم', grade: 'خامس ابتدائي', gradeId: 'p5', subjectId: null, count: 6, types: ['mcq'], examType: 'final', semester: 1},
    response: {questions: [
      q('mcq', 'ما الغاز الأكثر وفرة في الهواء الجوي؟', ['النيتروجين', 'الأكسجين', 'ثاني أكسيد الكربون', 'الهيليوم'], 'النيتروجين', 'يشكل النيتروجين نحو 78% من الهواء.'),
      q('true_false', 'يتجمد الماء النقي عند 0 درجة مئوية.', TF, 'صواب', 'درجة تجمد الماء النقي صفر مئوي.'),
      q('short_answer', 'ما أثر الكربون في الاقتصاد البيئي؟', [], 'يستخدم في الطاقة والصناعة.', 'يستخدم في الطاقة والصناعة.'),
      q('fill_blank', 'يتكوّن الغلاف الجوي من ____ وغازات أخرى.', [], 'الجو', 'يتكون الغلاف الجوي من الجو.'),
      q('mcq', 'ما المكوّن الأساسي للماء؟', ['الماء', 'النيتروجين', 'الأكسجين', 'الهيليوم'], 'الماء', 'يتكون الماء من الماء.'),
      q('true_false', 'يتجمد الماء النقي عند 100 درجة مئوية.', TF, 'خطأ', 'يتجمد الماء النقي عند صفر مئوي.'),
    ]},
    expect: {acceptedIdx: [0], semanticRejects: {3: ['answer_in_stem'], 4: ['answer_in_stem']}},
  },
];

// Sound NEW items that must be ACCEPTED (declared types cover them). Each carries its own request context.
export const SOUND_ITEMS = [
  {ctx: {subjectId: 'math', gradeId: 'p4'}, item: q('mcq', 'ما ناتج 12 × 3؟', ['36', '33', '39', '30'], '36', '12 × 3 = 36')},
  {ctx: {subjectId: 'math', gradeId: 'p5'}, item: q('mcq', 'ما العدد الذي إذا ضربناه في 4 كان الناتج 28؟', ['6', '7', '8', '9'], '7', '7 × 4 = 28')},
  {ctx: {subjectId: 'math', gradeId: 'm1'}, item: q('mcq', 'ما العدد الذي إذا قسمناه على 3 كان الناتج العدد نفسه؟', ['0', '3', '6', '9'], '0', '0 ÷ 3 = 0')},
  {ctx: {subjectId: 'math', gradeId: 'p4'}, item: q('short_answer', 'احسب: 45 ÷ 9', [], '5', '45 ÷ 9 = 5')},
  {ctx: {subjectId: 'math', gradeId: 'm2'}, item: q('mcq', 'إذا كان 3س + 2 = 11 فما قيمة س؟', ['2', '3', '4', '5'], '3', '3 × 3 + 2 = 11')},
  {ctx: {subjectId: 'math', gradeId: 'p3'}, item: q('true_false', 'ناتج 7 × 8 = 56', TF, 'صواب', '7 × 8 = 56')},
  {ctx: {subjectId: 'math', gradeId: 'p6'}, item: q('mcq', 'اشترى خالد 4 دفاتر سعر الدفتر 6 ريالات، فكم دفع؟', ['10', '24', '18', '30'], '24', '4 × 6 = 24')},
  {ctx: {subjectId: 'science', gradeId: 'p5'}, item: q('mcq', 'ما الغاز الذي تمتصه النباتات لصنع غذائها؟', ['ثاني أكسيد الكربون', 'الأكسجين', 'النيتروجين', 'الهيليوم'], 'ثاني أكسيد الكربون', 'تمتص النباتات ثاني أكسيد الكربون في البناء الضوئي.')},
  {ctx: {subjectId: 'science', gradeId: 'p5'}, item: q('true_false', 'يغلي الماء النقي عند 100 درجة مئوية عند مستوى سطح البحر.', TF, 'صواب', 'درجة غليان الماء النقي 100 مئوية.')},
  {ctx: {subjectId: 'science', gradeId: 'p5'}, item: q('short_answer', 'ما الوظيفة الرئيسة للأوراق في النبات؟', [], 'صنع الغذاء بعملية البناء الضوئي', 'تصنع الأوراق الغذاء بالبناء الضوئي.')},
  {ctx: {subjectId: 'science', gradeId: 'p5'}, item: q('fill_blank', 'تصنع النباتات غذاءها بعملية البناء ____.', [], 'الضوئي', 'البناء الضوئي.')},
  {ctx: {subjectId: 'english', gradeId: 'p5'}, item: q('mcq', 'Choose the correct word: I ___ a student.', ['am', 'is', 'are', 'be'], 'am', 'I am.')},
  {ctx: {subjectId: 'english', gradeId: 'p5', sourceText: 'Sara has a red bike. She rides it to school every day.'}, item: q('mcq', 'What color is Sara\'s bike in the passage?', ['red', 'blue', 'green', 'black'], 'red', 'The passage says a red bike.')},
  {ctx: {subjectId: 'reading', gradeId: 'p4'}, item: q('mcq', 'ما جمع كلمة «كتاب»؟', ['كتب', 'كاتب', 'مكتبة', 'كتابة'], 'كتب', 'جمع كتاب كتب.')},
  {ctx: {subjectId: 'islamic', gradeId: 'p5'}, item: q('mcq', 'كم عدد أركان الإسلام؟', ['ثلاثة', 'أربعة', 'خمسة', 'ستة'], 'خمسة', 'أركان الإسلام خمسة.')},
];

// Unsound NEW items (not in any audit data) that must be REJECTED with the listed codes.
export const UNSOUND_ITEMS = [
  {ctx: {subjectId: 'math'}, item: q('mcq', 'ما ناتج 6 × 4؟', ['18', '20', '24', '28'], '20', ''), codes: ['wrong_key']},
  {ctx: {subjectId: 'math'}, item: q('mcq', 'ما ناتج 9 + 6؟', ['13', '14', '16', '17'], '14', ''), codes: ['no_correct_option']},
  {ctx: {subjectId: 'math'}, item: q('true_false', 'ناتج 7 × 8 = 54', TF, 'صواب', ''), codes: ['wrong_key']},
  {ctx: {subjectId: 'math'}, item: q('mcq', 'ما العدد الذي إذا أضفنا إليه 4 كان الناتج العدد نفسه؟', ['0', '4', '8', '2'], '0', ''), codes: ['no_correct_option']},
  {ctx: {subjectId: 'math'}, item: q('mcq', 'ما ناتج 10 ÷ 2؟', ['5', '٥', '4', '6'], '5', ''), codes: ['duplicate_options']},
  {ctx: {subjectId: 'math'}, item: q('short_answer', 'احسب: 8 × 7', [], '56', '8 × 7 = 54'), codes: ['explanation_inconsistent']},
  {ctx: {subjectId: 'science'}, item: q('mcq', 'ما الغاز الأكثر وفرة في الهواء؟', ['الأكسجين', 'الهيليوم', 'النيون', 'الأرجون'], 'الأكسجين', ''), codes: ['scientific_error']},
  {ctx: {subjectId: 'science'}, item: q('true_false', 'يغلي الماء النقي عند 50 درجة مئوية.', TF, 'صواب', ''), codes: ['scientific_error']},
  {ctx: {subjectId: 'science'}, item: q('mcq', 'حسب الشكل المجاور، ما الجزء المشار إليه؟', ['الساق', 'الورقة', 'الجذر', 'الزهرة'], 'الساق', ''), codes: ['missing_stimulus']},
  {ctx: {subjectId: 'english'}, item: q('mcq', 'What is the name of the boy in the story?', ['Ali', 'Omar', 'Sami', 'Fahd'], 'Sami', ''), codes: ['missing_stimulus', 'unsupported_name']},
  {ctx: {subjectId: 'math'}, item: q('mcq', 'ما لون السماء في النهار الصافي؟', ['أزرق', 'أحمر', 'أخضر', 'أسود'], 'أزرق', ''), codes: ['off_subject', 'off_subject_suspect']},
  {ctx: {subjectId: 'science'}, item: q('mcq', 'ما مصدر الطاقة الشمسية؟', ['الشمس', 'القمر', 'الرياح', 'البحر'], 'الشمس', ''), codes: ['answer_in_stem']},
];
