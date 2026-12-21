// Unified Content Authoring, 25-Type Question Acceptance Matrix, 10 Tracks Registry,
// External AI Prompt Builder/Parser, and Multi-Form (4+ Forms) Test Builder.

// Track statuses are MEASURED, not aspirational. Allowed values:
//   reviewed_local_bank                     — a local item bank exists in this repository and passed internal (non-SME) checks.
//   metadata_only                           — the track is defined (name, authority, policy) but the repository holds 0 bank items.
//   framework_only_needs_licensed_material  — items may only come from officially published / licensed material that is not in the repository.
// itemCount counts bank items only. Original draft samples in question-samples.mjs are reported separately as
// draftSampleCount and are NEVER counted as reviewed items.
// Nafes numbers: docs/wisaa/evidence/content-20261201/nafes-bank-measurement.json (worker-v46 nafsQuestionBank +
// registerAdditionalQuestions, de-duplicated by id) — see docs/wisaa/CONTENT_COVERAGE_AR.md.
export const TRACK_STATUS_VALUES = ['reviewed_local_bank', 'metadata_only', 'framework_only_needs_licensed_material'];
export const TRACK_STATUS_LABELS_AR = {
  reviewed_local_bank: 'بنك محلي مُقاس (مراجعة داخلية — 0 اعتماد مختص بشري)',
  metadata_only: 'تعريف مسار فقط — 0 أسئلة في البنك',
  framework_only_needs_licensed_material: 'إطار فقط — يتطلب مواد مرخصة',
};
export const NAFES_BANK_MEASUREMENT = Object.freeze({
  source: 'docs/wisaa/evidence/content-20261201/nafes-bank-measurement.json',
  standardBankItems: 2562,
  trainingItems: 1954,
  reassessmentItems: 608,
  skills: 481,
  scopes: 8,
  itemsWithExplanation: 2562,
  itemsWithImageStimulus: 113,
  itemsWithTableStimulus: 85,
  itemsWithPassage: 240,
  previewOnlyReservedAlternatives: 79,
  previewBankItems: 2641,
  specialistWorkbookItems: 406,
  specialistWorkbookItemsInsideStandardBank: 406,
  roundThreePendingSmeInsideStandardBank: 108,
  humanSmeApprovals: 0,
});

const trackDefaults = (status, extra) => ({ status, statusLabelAr: TRACK_STATUS_LABELS_AR[status], itemCount: 0, skillsCount: 0, draftSampleCount: 0, ...extra });

export const WISAA_TRACKS = [
  { id: 'nafes', nameAr: 'نافس (الاختبارات الوطنية)', authority: 'هيئة تقويم التعليم والتدريب (ETEC)',
    ...trackDefaults('reviewed_local_bank', { itemCount: 2562, skillsCount: 481 }),
    reviewState: 'internal_review_only_0_human_sme_approvals',
    reviewStateAr: 'مراجعة ذاتية/تقنية داخلية فقط؛ عدد اعتمادات المختصين البشريين = 0. من ضمن الـ2562 يوجد 406 بندًا في مصنف التحكيم التخصصي بلا أي قرار بشري (منها 108 بنود الجولة الثالثة و28 بندًا محجوزًا لإعادة القياس).',
    rightsNote: 'أسئلة من إعداد المنصة أو مُحررة أو مولّدة بقوالب محسوبة، مع 180 سؤالًا من الملف الشامل المراجع؛ ليست أسئلة رسمية من هيئة تقويم التعليم.',
    coverageNote: '8 نطاقات (ثالث: رياضيات وقراءة؛ سادس وثالث متوسط: رياضيات وقراءة وعلوم): 2562 سؤالًا في البنك الاعتيادي (1954 تدريب + 608 إعادة قياس) على 481 مهارة. 79 بديل إعادة قياس إضافيًا موجودة فقط في بنك المعاينة (2641) وتنتظر تحكيم المختص. لا يوجد أي اعتماد بشري من مختص حتى الآن.',
    policy: { timed: true, allowHintsInExam: false, independentReassessment: true } },
  { id: 'qudrat', nameAr: 'القدرات العامة (كمي ولفظي)', authority: 'هيئة تقويم التعليم والتدريب (قياس)',
    ...trackDefaults('reviewed_local_bank', { itemCount: 60, skillsCount: 60, draftSampleCount: 3 }),
    reviewState: 'internal_review_only_0_human_sme_approvals', reviewStateAr: 'بنك تدريبي أصلي مراجع داخليًا (60 سؤالًا في 6 نماذج: كمي ولفظي واستيعاب مقروء)؛ عدد اعتمادات المختصين البشريين = 0.',
    rightsNote: 'أسئلة تدريبية أصلية أعدّتها المنصة وفق مجالات القدرات؛ ليست أسئلة رسمية من قياس ولا تضمن درجة رسمية.',
    coverageNote: '6 نماذج محاكاة أصلية (60 سؤالًا: كمي حساب/جبر/هندسة وإحصاء + لفظي تناظر/إكمال/خطأ سياقي/مقروء) بمراجعة داخلية وتنتظر تحكيم مختص بشري.',
    policy: { timed: true, allowHintsInExam: false, independentReassessment: true } },
  { id: 'tahsili', nameAr: 'التحصيلي العلمي والأدبي', authority: 'هيئة تقويم التعليم والتدريب (قياس)',
    ...trackDefaults('reviewed_local_bank', { itemCount: 60, skillsCount: 60, draftSampleCount: 3 }),
    reviewState: 'internal_review_only_0_human_sme_approvals', reviewStateAr: 'بنك تدريبي أصلي مراجع داخليًا (60 سؤالًا في 6 نماذج: رياضيات، فيزياء، كيمياء، أحياء، علمي شامل، وأدبي)؛ عدد اعتمادات المختصين = 0.',
    rightsNote: 'أسئلة تدريبية أصلية أعدّتها المنصة وفق مقررات الثانوي؛ ليست أسئلة رسمية من قياس.',
    coverageNote: '6 نماذج أصلية (60 سؤالًا تغطي الرياضيات والفيزياء والكيمياء والأحياء والتحصيلي الأدبي) بمراجعة داخلية وتنتظر تحكيم مختص بشري.',
    policy: { timed: true, allowHintsInExam: false, independentReassessment: true } },
  { id: 'step', nameAr: 'كفايات اللغة الإنجليزية (STEP)', authority: 'هيئة تقويم التعليم والتدريب (قياس)',
    ...trackDefaults('reviewed_local_bank', { itemCount: 50, skillsCount: 50, draftSampleCount: 3 }),
    reviewState: 'internal_review_only_0_human_sme_approvals', reviewStateAr: 'بنك تدريبي أصلي مراجع داخليًا (50 سؤالًا في 5 نماذج: قراءة، قواعد، تحليل كتابي، استماع STEP، ومحاكاة شاملة)؛ عدد اعتمادات المختصين = 0.',
    rightsNote: 'أسئلة STEP الرسمية مملوكة للهيئة؛ هذه الأسئلة والنصوص أصلية من إعداد المنصة وتعمل مقاطع الاستماع بسياسة صدق صوتي من 3 مستويات مع استوديو التسجيل البشري.',
    coverageNote: '5 نماذج أصلية (50 سؤالًا مع نصوص قراءة واستماع إنجليزية أصلية وقواعد وتحليل كتابي) بمراجعة داخلية وتنتظر تحكيم مختص لغة إنجليزية.',
    policy: { timed: true, allowHintsInExam: false, independentReassessment: true } },
  { id: 'professional-license', nameAr: 'الرخصة المهنية — التربوي العام', authority: 'هيئة تقويم التعليم والتدريب',
    ...trackDefaults('reviewed_local_bank', { itemCount: 40, skillsCount: 40, draftSampleCount: 3 }),
    reviewState: 'internal_review_only_0_human_sme_approvals', reviewStateAr: 'بنك تدريبي أصلي للتربوي العام فقط (40 سؤالًا في 4 نماذج تغطي القيم والمعرفة والممارسة والقياس التربوي)؛ عدد اعتمادات المختصين = 0.',
    rightsNote: 'أسئلة الرخصة الرسمية مملوكة للهيئة؛ هذه الأسئلة أصلية للتربوي العام فقط ولا تغطي التخصصات.',
    coverageNote: '4 نماذج أصلية للتربوي العام (40 سؤالًا: القيم المهنية، نظريات التعلم، استراتيجيات التدريس، والقياس والتقويم) وتنتظر تحكيم مختص تربوي.',
    policy: { timed: true, allowHintsInExam: false, independentReassessment: true } },
  { id: 'general-ed', nameAr: 'التعليم العام (تشخيصي، قصير، وحدة، فترة، نهائي)', authority: 'وزارة التعليم — المنهج السعودي',
    ...trackDefaults('reviewed_local_bank', { itemCount: 901, skillsCount: 890 }),
    reviewState: 'internal_review_only_0_human_sme_approvals', reviewStateAr: 'بنك تدريبي أصلي مراجع داخليًا (901 سؤال في 102 نموذج عبر الصفوف الـ12 والمسارات وجميع المواد الأساسية)؛ عدد اعتمادات المختصين = 0.',
    rightsNote: 'أسئلة تدريبية أصلية أعدّتها المنصة وفق نواتج التعلم؛ ليست منسوخة من الكتب المدرسية ولا تمثل اختبارات رسمية للوزارة.',
    coverageNote: '102 نموذج أصلي (901 سؤال) تغطي جميع الصفوف الـ12 (ابتدائي، متوسط، ثانوي مسارات) وأنواع الاختبارات (تشخيصي، قصير، وحدة، فتري، نهائي) مع جدول المواصفات.',
    policy: { timed: false, allowHintsInExam: true, independentReassessment: false } },
  { id: 'central-exams', nameAr: 'الاختبارات المركزية', authority: 'وزارة التعليم / إدارات التعليم',
    ...trackDefaults('reviewed_local_bank', { itemCount: 133, skillsCount: 132 }),
    reviewState: 'internal_review_only_0_human_sme_approvals', reviewStateAr: 'بنك تدريبي أصلي على نمط الاختبارات المركزية (133 سؤالًا في 14 نموذجًا)؛ ليس اختبارًا مركزيًا رسميًا وعدد اعتمادات المختصين = 0.',
    rightsNote: 'المواد المركزية الرسمية للوزارة لا تُنسخ؛ هذه النماذج تدريبية أصلية لمحاكاة نمط الاختبارات المركزية فقط.',
    coverageNote: '14 نموذجًا تدريبيًا أصليًا (133 سؤالًا في الابتدائي والمتوسط والثانوي) للتدريب على نمط الاختبارات المركزية بوقت محدّد، وليست تعميمًا رسميًا.',
    policy: { timed: true, allowHintsInExam: false, independentReassessment: false } },
  { id: 'mawhiba', nameAr: 'مقياس موهبة للقدرات العقلية المتعددة', authority: 'مؤسسة الملك عبدالعزيز ورجاله للموهبة والإبداع',
    ...trackDefaults('reviewed_local_bank', { itemCount: 30, skillsCount: 30 }),
    reviewState: 'internal_review_only_0_human_sme_approvals', reviewStateAr: 'بنك تدريبي أصلي مراجع داخليًا (30 سؤالًا في 3 نماذج: مرونة عقلية، استدلال علمي، واستدلال لغوي)؛ عدد اعتمادات المختصين = 0.',
    rightsNote: 'المقياس الرسمي مملوك لموهبة؛ هذه الأسئلة تدريبية أصلية وغير رسمية.',
    coverageNote: '3 نماذج أصلية (30 سؤالًا في المرونة العقلية والاستدلال العلمي واللغوي) بمراجعة داخلية وتنتظر تحكيم مختص.',
    policy: { timed: true, allowHintsInExam: false, independentReassessment: true } },
  { id: 'international-assessments', nameAr: 'الدراسات الدولية (TIMSS / PIRLS / PISA)', authority: 'IEA / OECD (المواد المنشورة المصرح بها)',
    ...trackDefaults('framework_only_needs_licensed_material'),
    reviewState: 'not_applicable_no_items', reviewStateAr: 'لا توجد مواد في المستودع.',
    rightsNote: 'المواد المنشورة لـ IEA/OECD لها شروط استخدام؛ يلزم التحقق من الترخيص قبل أي إدراج.',
    coverageNote: '0 أسئلة. تدريب متوافق مع الإطار العام والمواد المنشورة المصرح بها فقط بعد التحقق من شروط الاستخدام.',
    policy: { timed: true, allowHintsInExam: false, independentReassessment: false } },
  { id: 'foundational', nameAr: 'التأسيس اللغوي والعددي', authority: 'منصة وِساع — مسار التأسيس',
    ...trackDefaults('reviewed_local_bank', { itemCount: 30, skillsCount: 30 }),
    reviewState: 'internal_review_only_0_human_sme_approvals', reviewStateAr: 'بنك تأسيسي أصلي مراجع داخليًا (30 سؤالًا في 3 نماذج: القراءة والإملاء، الحساب الأساسي، وتأسيس الإنجليزية)؛ عدد اعتمادات المختصين = 0.',
    rightsNote: 'محتوى تأسيسي أصلي أعدّته منصة وِساع لمعالجة الفاقد التعليمي.',
    coverageNote: '3 نماذج تشخيصية وتأسيسية أصلية (30 سؤالًا في القراءة والإملاء والحساب وتأسيس الإنجليزية) بجانب دعم الأنواع التأسيسية الـ25.',
    policy: { timed: false, allowHintsInExam: true, independentReassessment: false } },
];

// All 20 core question types + 5 integrated platform types (25 total) with explicit acceptance matrix
const OMR_TYPES = new Set(['mcq', 'true_false', 'missing_letter', 'harakat_practice']);
export const QUESTION_TYPES = [
  { id: 'mcq', nameAr: 'اختيار من متعدد', group: 'أساسي', gradingMode: 'auto', supportsDigital: true, supportsPrint: true, supportsFormsExport: true, formsConversionNote: 'متوافق مباشرة مع Choice في Forms' },
  { id: 'true_false', nameAr: 'صواب وخطأ', group: 'أساسي', gradingMode: 'auto', supportsDigital: true, supportsPrint: true, supportsFormsExport: true, formsConversionNote: 'متوافق مباشرة (خياران)' },
  { id: 'fill_blank', nameAr: 'أكمل الفراغ', group: 'أساسي', gradingMode: 'auto_normalized', supportsDigital: true, supportsPrint: true, supportsFormsExport: true, formsConversionNote: 'يتحول إلى Text مع إجابات مقبولة' },
  { id: 'matching', nameAr: 'التوصيل', group: 'تفاعلي', gradingMode: 'auto', supportsDigital: true, supportsPrint: true, supportsFormsExport: false, formsConversionNote: 'يتطلب مراجعة أو تحويلًا يدويًا إلى أسئلة متعددة' },
  { id: 'classification', nameAr: 'التصنيف', group: 'تفاعلي', gradingMode: 'auto', supportsDigital: true, supportsPrint: true, supportsFormsExport: false, formsConversionNote: 'غير مدعوم مباشرة في Forms؛ يُستبعد مع إشعار' },
  { id: 'word_order', nameAr: 'ترتيب الكلمات', group: 'لغوي', gradingMode: 'auto', supportsDigital: true, supportsPrint: true, supportsFormsExport: true, formsConversionNote: 'متوافق مع سؤال Ranking في Forms' },
  { id: 'reading_comprehension', nameAr: 'الفهم القرائي (نص وأسئلة تابعة)', group: 'قراءة واستماع', gradingMode: 'composite', supportsDigital: true, supportsPrint: true, supportsFormsExport: true, formsConversionNote: 'يُحفظ ارتباط النص المشترك بأسئلته ضمن قسم مستقل' },
  { id: 'listening', nameAr: 'الاستماع (مادة صوتية وأسئلة)', group: 'قراءة واستماع', gradingMode: 'composite', supportsDigital: true, supportsPrint: false, supportsFormsExport: false, formsConversionNote: 'المادة الصوتية لا تُنقل تلقائيًا إلى Forms؛ يُرفق رابطها' },
  { id: 'essay', nameAr: 'مقالي', group: 'كتابي', gradingMode: 'rubric_manual', supportsDigital: true, supportsPrint: true, supportsFormsExport: true, formsConversionNote: 'Long Text (تصحيح يدوي بسلم تقدير)' },
  { id: 'guided_writing', nameAr: 'تعبير موجّه', group: 'كتابي', gradingMode: 'rubric_manual', supportsDigital: true, supportsPrint: true, supportsFormsExport: true, formsConversionNote: 'Long Text مع معايير كتابة' },
  { id: 'branching_story', nameAr: 'قصة ذات مسارات متفرعة', group: 'تفاعلي', gradingMode: 'path_eval', supportsDigital: true, supportsPrint: false, supportsFormsExport: false, formsConversionNote: 'رقمي تفاعلي فقط' },
  { id: 'word_image_match', nameAr: 'ربط كلمة بصورة', group: 'مصوّر وتأسيسي', gradingMode: 'auto', supportsDigital: true, supportsPrint: true, supportsFormsExport: false, formsConversionNote: 'يتطلب إرفاق الصور يدويًا في Forms' },
  { id: 'image_completion', nameAr: 'الإكمال اعتمادًا على صورة', group: 'مصوّر وتأسيسي', gradingMode: 'auto_normalized', supportsDigital: true, supportsPrint: true, supportsFormsExport: false, formsConversionNote: 'يتطلب مراجعة الصورة المرفقة' },
  { id: 'missing_letter', nameAr: 'الحرف الناقص', group: 'مصوّر وتأسيسي', gradingMode: 'auto', supportsDigital: true, supportsPrint: true, supportsFormsExport: true, formsConversionNote: 'Text قصير أو اختيار متعدد' },
  { id: 'image_labeling', nameAr: 'تسمية أجزاء الصورة', group: 'مصوّر وتأسيسي', gradingMode: 'auto', supportsDigital: true, supportsPrint: true, supportsFormsExport: false, formsConversionNote: 'غير مدعوم آليًا في Forms' },
  { id: 'counting', nameAr: 'العدّ', group: 'تأسيسي', gradingMode: 'auto_numeric', supportsDigital: true, supportsPrint: true, supportsFormsExport: true, formsConversionNote: 'Text رقمي مع صورة' },
  { id: 'color_quantity', nameAr: 'تلوين مقدار محدد', group: 'تأسيسي', gradingMode: 'auto', supportsDigital: true, supportsPrint: true, supportsFormsExport: false, formsConversionNote: 'رقمي وطباعة A4 فقط' },
  { id: 'image_sequence', nameAr: 'استكمال تسلسل مصور', group: 'تأسيسي', gradingMode: 'auto', supportsDigital: true, supportsPrint: true, supportsFormsExport: false, formsConversionNote: 'رقمي وطباعة A4 فقط' },
  { id: 'letter_tracing', nameAr: 'تتبع الحروف', group: 'تأسيسي', gradingMode: 'self_and_teacher', supportsDigital: true, supportsPrint: true, supportsFormsExport: false, formsConversionNote: 'تفاعلي بالقلم/الإصبع وورقي فقط' },
  { id: 'harakat_practice', nameAr: 'التدريب على الحركات', group: 'تأسيسي', gradingMode: 'auto', supportsDigital: true, supportsPrint: true, supportsFormsExport: true, formsConversionNote: 'اختيار متعدد مع تشكيل واضح' },
  // 5 Integrated additional types (Section 6)
  { id: 'sentence_order', nameAr: 'ترتيب الجمل', group: 'مدمج إضافي', gradingMode: 'auto', supportsDigital: true, supportsPrint: true, supportsFormsExport: true, formsConversionNote: 'Ranking في Forms' },
  { id: 'rewrite', nameAr: 'إعادة الكتابة', group: 'مدمج إضافي', gradingMode: 'rubric_manual', supportsDigital: true, supportsPrint: true, supportsFormsExport: true, formsConversionNote: 'Text طويل بتصحيح معلم' },
  { id: 'multi_select', nameAr: 'اختيار متعدد الإجابات', group: 'مدمج إضافي', gradingMode: 'auto_partial', supportsDigital: true, supportsPrint: true, supportsFormsExport: true, formsConversionNote: 'Choice (Multiple answers) مع سياسة درجة جزئية' },
  { id: 'numeric', nameAr: 'إجابة عددية (مع سماحية ووحدة)', group: 'مدمج إضافي', gradingMode: 'auto_numeric', supportsDigital: true, supportsPrint: true, supportsFormsExport: true, formsConversionNote: 'Text رقمي (تُراجع السماحية والوحدة)' },
  { id: 'short_answer', nameAr: 'إجابة قصيرة', group: 'مدمج إضافي', gradingMode: 'auto_or_manual', supportsDigital: true, supportsPrint: true, supportsFormsExport: true, formsConversionNote: 'Text قصير بإجابات مقبولة محددة' },
].map(t => ({ ...t, formsSupport: t.supportsFormsExport ? 'candidate' : 'unsupported', omrSupported: OMR_TYPES.has(t.id) }));

// 11 Saudi Exam Families Taxonomy (constructibility != bank coverage)
const fam = (id, nameAr, sub, f, notesAr) => ({
  id, nameAr, subtypes: sub.split(','),
  requiresRubric: !!(f & 1), requiresAudio: !!(f & 2),
  allowsPracticeRetry: !!(f & 4), allowsOfficialClaim: !!(f & 8), requiresDualReview: !!(f & 16),
  notesAr,
});
export const WISAA_EXAM_FAMILIES = [
  fam('learning_assessment', 'تقويم التعلم', 'pre,diagnostic,formative,foundational,learning_loss,exit_ticket,quiz,unit,period,midterm', 4, 'قياس مهارات وتغذية راجعة وإعادة تدريب.'),
  fam('summative', 'الختامي والنهائي', 'final,first_round,second_round,make_up,improvement', 16, 'سياسة محاولات واعتماد؛ الدور الثاني منفصل عن الفصل الثاني.'),
  fam('performance', 'الأدائي والشفهي والعملي', 'oral,recitation,practical,lab,project,observation', 1, 'يتطلب سلم تقدير ومؤشرات ملاحظة ورصد مقيّم.'),
  fam('listening', 'الاستماع', 'listening', 2, 'يتطلب صوتًا بحد تشغيل دون إظهار النص مبكرًا.'),
  fam('unified_central', 'المشترك ومحاكاة المركزي', 'school_unified,district_unified,central_simulation', 16, 'إصدار موحد بمراجعة مزدوجة وتسمية تدريبية دون ادعاء رسمي.'),
  fam('intervention', 'الفاقد والعلاج والإثراء', 'loss_detection,remedial,enrichment,independent_post_test', 4, 'قياس بعدي مستقل لمهارات ثابتة دون تكرار القبلي.'),
  fam('accessible_accommodation', 'الوصول الميسّر والتربية الخاصة', 'extra_time,magnification,input_alternative', 4, 'وقت إضافي وتكبير وبديل إدخال دون كشف التشخيص.'),
  fam('national_training', 'محاكاة الوطنية والمهنية', 'nafes,qudrat,tahsili,step,mawhiba,license_general,license_specialty', 4, 'إطار مستقل لكل مسار (عام وتخصصي منفصلان) دون ادعاء رسمي.'),
  fam('international_training', 'محاكاة الدراسات الدولية', 'timss,pirls,pisa', 4, 'مواد منشورة مصرح بها فقط دون ادعاء رسمي.'),
  fam('homework_live_practice', 'التكليف والحصة الحية والتدريب', 'homework,live_class,self_practice', 4, 'منفصل عن الاختبار المحتسب مع تدريب مفتوح.'),
  fam('general_public', 'العام وتحديد المستوى', 'placement,public_course', 4, 'معزول عن المدارس وشعاراتها وهويتها.'),
];

export const WISAA_AUTHOR_SOURCES = ['authorized_ref', 'manual', 'ai_generated', 'edited'];

// Saudi Secondary Tracks Taxonomy (1447-1448H)
export const WISAA_SECONDARY_TRACKS = [
  ['common_y1', 'السنة الأولى المشتركة', ['s1']],
  ['general', 'المسار العام', ['s2', 's3']],
  ['health_life', 'الصحة والحياة', ['s2', 's3']],
  ['engineering_cs', 'علوم الحاسب والهندسة', ['s2', 's3']],
  ['business', 'إدارة الأعمال', ['s2', 's3']],
  ['sharia', 'المسار الشرعي', ['s2', 's3']],
].map(([id, nameAr, grades]) => ({ id, nameAr, grades, edition: '1447-1448H' }));

export const SOURCE_TYPES = [
  'official_prep_published', // نموذج رسمي منشور للتهيئة
  'documented_past_exam',    // اختبار سابق موثق
  'teacher_authored',        // إعداد المعلم
  'licensed_collection',     // تجميع مرخص
  'reviewed_practice',       // تدريب مراجع
  'ai_generated_draft',      // مسودة مولدة بالذكاء الاصطناعي
];

// Structural families used by validation, grading and multi-form building.
export const OPTION_TYPES = ['mcq', 'true_false', 'multi_select', 'missing_letter', 'harakat_practice'];
export const MAP_TYPES = ['matching', 'word_image_match', 'image_labeling', 'classification'];
export const SEQUENCE_TYPES = ['word_order', 'sentence_order', 'image_sequence'];
export const COMPOSITE_TYPES = ['reading_comprehension', 'listening'];
export const NUMERIC_TYPES = ['numeric', 'counting', 'color_quantity'];
export const TEXT_TYPES = ['fill_blank', 'short_answer', 'image_completion'];
export const MANUAL_RUBRIC_TYPES = ['essay', 'guided_writing', 'rewrite'];
export const TEACHER_CHECK_TYPES = ['letter_tracing'];
export const PATH_TYPES = ['branching_story'];

const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const PLACEHOLDER_KEY_RE = /^[؟?….\-—_/\s]+$/;
const CE_LTR_IDX = { 'أ': 0, 'ا': 0, 'إ': 0, 'آ': 0, a: 0, 'ب': 1, b: 1, 'ج': 2, c: 2, 'د': 3, d: 3, 'هـ': 4, 'ه': 4, e: 4, 'و': 5, f: 5 };
const CE_TF_RE = /^(?:true|false|1|0|t|f|yes|no|صواب|صح|صحيح|صحيحة|خطأ|خطا|خاطئ|خاطئة|نعم|لا|✓|✗)$/i;

function matchOptKey(opts, raw) {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw < opts.length) return true;
  const ks = String(raw ?? '').trim();
  if (!ks || PLACEHOLDER_KEY_RE.test(ks)) return false;
  if (opts.some((o, i) => (typeof o === 'object' ? (o.id || `opt_${i + 1}`) === ks || String(o.text ?? '').trim() === ks : String(o ?? '').trim() === ks))) return true;
  const om = /^opt_([1-9]\d?)$/i.exec(ks);
  if (om && Number(om[1]) <= opts.length) return true;
  const c = ks.replace(/^[\(\[\s]+|[\)\]\.\-:\s]+$/g, '').toLowerCase();
  return Object.prototype.hasOwnProperty.call(CE_LTR_IDX, c) && CE_LTR_IDX[c] < opts.length;
}

function structuralErrors(q, { nested = false } = {}) {
  const errors = [];
  const t = q.type;
  const opts = Array.isArray(q.options) ? q.options : [];
  if (['mcq', 'true_false', 'multi_select'].includes(t) && opts.length < 2) errors.push('insufficient_options');
  if (q.answerKey === undefined || q.answerKey === null || q.answerKey === '' || (typeof q.answerKey === 'string' && PLACEHOLDER_KEY_RE.test(q.answerKey))) {
    if (![...MANUAL_RUBRIC_TYPES, ...TEACHER_CHECK_TYPES, ...PATH_TYPES].includes(t)) errors.push('missing_answer_key');
    return errors;
  }
  if (t === 'mcq' && opts.length >= 2 && !matchOptKey(opts, q.answerKey)) errors.push('answer_key_not_in_options');
  if (t === 'true_false' && typeof q.answerKey !== 'boolean' && !CE_TF_RE.test(String(q.answerKey).trim()) && !(opts.length >= 2 && matchOptKey(opts, q.answerKey))) errors.push('answer_key_not_in_options');
  if (t === 'multi_select' && Array.isArray(q.answerKey) && opts.length >= 2 && (!q.answerKey.length || !q.answerKey.every(k => matchOptKey(opts, k)))) errors.push('answer_key_not_in_options');
  if (TEXT_TYPES.includes(t) && Array.isArray(q.answerKey) && (!q.answerKey.length || q.answerKey.some(x => PLACEHOLDER_KEY_RE.test(String(x ?? ''))))) errors.push('missing_answer_key');
  if (MAP_TYPES.includes(t) && (!isPlainObject(q.answerKey) || !Object.keys(q.answerKey).length)) errors.push('map_type_requires_object_answer_key');
  if (SEQUENCE_TYPES.includes(t) && (!Array.isArray(q.answerKey) || q.answerKey.length < 2)) errors.push('sequence_type_requires_ordered_array_key');
  if (NUMERIC_TYPES.includes(t) && !Number.isFinite(Number(String(q.answerKey).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))))) errors.push('numeric_type_requires_numeric_key');
  if (t === 'multi_select' && !Array.isArray(q.answerKey)) errors.push('multi_select_requires_array_key');
  if (COMPOSITE_TYPES.includes(t)) {
    if (nested) errors.push('nested_composite_not_supported');
    if (t === 'reading_comprehension' && !String(q.passage || '').trim()) errors.push('reading_comprehension_requires_passage');
    if (t === 'listening' && !(q.audio && (q.audio.ttsText || q.audio.url))) errors.push('listening_requires_audio_tts_or_url');
    if (!Array.isArray(q.subQuestions) || !q.subQuestions.length) errors.push('composite_requires_sub_questions');
    else q.subQuestions.forEach((sq, i) => {
      const sub = validateQuestionRecord({ ...sq, type: sq.type || 'mcq' }, { nested: true });
      if (!sub.valid) errors.push(`sub_question_${i + 1}:${sub.errors.join('|')}`);
      if (!sq.id) errors.push(`sub_question_${i + 1}:missing_id`);
    });
  }
  if (PATH_TYPES.includes(t)) {
    if (!isPlainObject(q.nodes) || !q.nodes[q.startNode || 'start']) errors.push('branching_story_requires_nodes_and_start');
    else {
      const keys = Array.isArray(q.answerKey) ? q.answerKey : [q.answerKey];
      for (const k of keys) if (!q.nodes[k] || !q.nodes[k].terminal) errors.push(`answer_key_node_not_terminal:${k}`);
    }
  }
  return errors;
}

export function validateQuestionRecord(q, opts = {}) {
  const errors = [];
  const warnings = [];
  if (!q || typeof q !== 'object') return { valid: false, errors: ['invalid_object'], warnings };
  const knownType = QUESTION_TYPES.find(t => t.id === q.type);
  if (!knownType) errors.push('unknown_question_type');
  if (!q.stem || String(q.stem).trim().length < 3) errors.push('missing_stem');
  errors.push(...structuralErrors(q, opts));
  if (MANUAL_RUBRIC_TYPES.includes(q.type) && !(Array.isArray(q.rubric) && q.rubric.length)) warnings.push('manual_type_without_rubric');
  if (q.media && q.media.type === 'image' && !String(q.media.alt || '').trim()) warnings.push('image_without_alt_text');
  if ((q.sourceType === 'ai_generated_draft' || q.authorSource === 'ai_generated') && q.reviewStatus === 'official_exam') {
    errors.push('ai_draft_cannot_be_labeled_official_exam');
  }
  return {
    valid: errors.length === 0,
    errors,
    warnings,
    normalized: {
      id: q.id || `wq_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: q.type || 'mcq',
      stem: String(q.stem || '').trim(),
      media: q.media || null,
      options: Array.isArray(q.options) ? q.options.map((opt, idx) => (typeof opt === 'string' ? { id: `opt_${idx + 1}`, text: opt } : { id: opt.id || `opt_${idx + 1}`, text: String(opt.text || '') })) : [],
      answerKey: q.answerKey ?? null,
      rubric: q.rubric || null,
      explanation: String(q.explanation || '').trim(),
      subject: q.subject || 'عام',
      grade: q.grade || 'عام',
      trackId: q.trackId || 'general-ed',
      skillId: q.skillId || null,
      skills: Array.isArray(q.skills) ? q.skills : (q.skillId ? [q.skillId] : []),
      difficulty: q.difficulty || 'medium',
      points: Number.isFinite(Number(q.points)) && Number(q.points) > 0 ? Number(q.points) : 1,
      sourceType: SOURCE_TYPES.includes(q.sourceType) ? q.sourceType : 'teacher_authored',
      authorSource: WISAA_AUTHOR_SOURCES.includes(q.authorSource)
        ? q.authorSource
        : (q.sourceType === 'ai_generated_draft' ? 'ai_generated'
          : ['official_prep_published', 'documented_past_exam', 'licensed_collection'].includes(q.sourceType) ? 'authorized_ref' : 'manual'),
      examFamily: WISAA_EXAM_FAMILIES.some(f => f.id === q.examFamily) ? q.examFamily : null,
      secondaryTrack: WISAA_SECONDARY_TRACKS.some(t => t.id === q.secondaryTrack) ? q.secondaryTrack : null,
      semester: q.semester ?? null,
      period: q.period ?? null,
      edition: q.edition || null,
      round: q.round || null,
      sourceRef: q.sourceRef || null,
      license: q.license || 'platform_or_teacher_owned',
      version: q.version || '1.0',
      reviewStatus: q.reviewStatus || (q.sourceType === 'ai_generated_draft' ? 'draft' : 'pending_review'),
      // Type-specific structure (additive; null when not applicable)
      passage: q.passage ?? null,
      audio: q.audio ?? null,
      subQuestions: Array.isArray(q.subQuestions) ? q.subQuestions : null,
      nodes: q.nodes ?? null,
      startNode: q.startNode ?? (q.nodes ? 'start' : null),
      items: Array.isArray(q.items) ? q.items : null,
      targets: Array.isArray(q.targets) ? q.targets : null,
      acceptedAnswers: Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers : null,
      tolerance: q.tolerance ?? null,
      unit: q.unit ?? null,
      letter: q.letter ?? null,
      strokeHint: q.strokeHint ?? null,
    },
  };
}

export function buildExternalAiPrompt({ trackId = 'general-ed', grade = 'ثالث متوسط', subject = 'الرياضيات', topic = '', count = 5, types = ['mcq'], difficulty = 'medium', includeExplanation = true, instructions = '' } = {}) {
  const typeLabels = types.map(id => QUESTION_TYPES.find(t => t.id === id)?.nameAr || id).join('، ');
  return [
    `أنت خبير تقويم تعليمي للمنهج السعودي.`,
    `أنشئ ${count} أسئلة أصلية (مسودة مراجعة للمعلم) وفق المواصفات التالية:`,
    `- المسار: ${trackId} | الصف: ${grade} | المادة: ${subject}${topic ? ` | الموضوع/الوحدة: ${topic}` : ''}`,
    `- الأنواع المطلوبة: ${typeLabels}`,
    `- مستوى الصعوبة: ${difficulty} | تضمين الشرح والتعليل: ${includeExplanation ? 'نعم' : 'لا'}`,
    instructions ? `- تعليمات إضافية: ${instructions}` : null,
    `أرجع الناتج بصيغة JSON Array فقط، كل عنصر يحوي: { "type", "stem", "options": ["..."], "answerKey", "explanation", "skillId", "difficulty" }.`,
    `تنبيه: لا تصف الأسئلة بأنها اختبار رسمي سابق، وتأكد من فرادة الإجابة الصحيحة وسلامة الأرقام والوحدات.`,
  ].filter(Boolean).join('\n');
}

export function parseExternalAiResponse(rawText) {
  const text = String(rawText ?? '').trim();
  if (!text) return { items: [], issues: [{ reason: 'empty_input', messageAr: 'لم يُلصق أي نص للتحليل.' }] };

  // Try JSON extraction first (supports fenced ```json blocks)
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const candidate = fenced ? fenced[1].trim() : text;
  if (candidate.startsWith('[') || candidate.startsWith('{')) {
    try {
      const parsed = JSON.parse(candidate);
      const arr = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.questions) ? parsed.questions : [parsed]);
      const items = [];
      const issues = [];
      arr.forEach((raw, idx) => {
        const check = validateQuestionRecord({ ...raw, sourceType: 'ai_generated_draft', reviewStatus: 'draft' });
        if (check.valid) items.push(check.normalized);
        else issues.push({ index: idx + 1, errors: check.errors, raw, messageAr: `السؤال #${idx + 1} ناقص أو غير صالح (${check.errors.join(', ')}) ويحتاج تصحيحًا قبل الاعتماد.` });
      });
      return { items, issues, parseMode: 'json' };
    } catch {
      // Fall through to structured line parser
    }
  }

  // Fallback structured Arabic/numbered text parser: "1) ... أ) ... ب) ... الإجابة: ..."
  const blocks = text.split(/\n(?=\d+[\)\.\-]\s+)/).map(b => b.trim()).filter(Boolean);
  const items = [];
  const issues = [];
  blocks.forEach((block, idx) => {
    const lines = block.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const stem = (lines[0] || '').replace(/^\d+[\)\.\-]\s*/, '').trim();
    const options = [];
    let answerKey = null;
    let explanation = '';
    for (let i = 1; i < lines.length; i++) {
      const l = lines[i];
      if (/^(?:الإجابة|الاجابة|الجواب|answer)\s*[:：]/i.test(l)) {
        answerKey = l.replace(/^(?:الإجابة|الاجابة|الجواب|answer)\s*[:：]\s*/i, '').trim();
      } else if (/^(?:الشرح|التعليل|explanation)\s*[:：]/i.test(l)) {
        explanation = l.replace(/^(?:الشرح|التعليل|explanation)\s*[:：]\s*/i, '').trim();
      } else if (/^[أابجدهـa-dA-D][\)\.\-]\s+/.test(l)) {
        options.push(l.replace(/^[أابجدهـa-dA-D][\)\.\-]\s+/, '').trim());
      }
    }
    const type = options.length === 2 && /صواب|خطأ|صح/.test(options.join(' ')) ? 'true_false' : (options.length >= 2 ? 'mcq' : 'short_answer');
    if (options.length >= 2 && typeof answerKey === 'string') {
      const exactMatch = options.some(o => String(o).trim() === answerKey.trim());
      if (!exactMatch) {
        const letterIdx = optionLetterToIndex(answerKey);
        if (letterIdx >= 0 && letterIdx < options.length) answerKey = options[letterIdx];
      }
    }
    const check = validateQuestionRecord({ type, stem, options, answerKey, explanation, sourceType: 'ai_generated_draft', reviewStatus: 'draft' });
    if (check.valid) items.push(check.normalized);
    else issues.push({ index: idx + 1, errors: check.errors, raw: block, messageAr: `العنصر #${idx + 1} يحتاج مراجعة: ${check.errors.join(', ')}` });
  });

  if (!items.length && !issues.length) {
    issues.push({ reason: 'unrecognized_format', messageAr: 'تعذر استخراج أسئلة منظمة؛ استخدم صيغة JSON أو ترقيمًا واضحًا (1. السؤال / أ) الخيار / الإجابة: ...).' });
  }
  return { items, issues, parseMode: 'structured_text' };
}

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function seededShuffle(arr, seed) {
  const copy = [...arr];
  const rand = seededRandom(seed);
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const OPTION_LETTERS_AR = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي'];
// Letters only (never bare digits '1'..'6', which collide with numeric MCQ answers such as "4").
const OPTION_LETTER_INDEX = new Map([
  ['أ', 0], ['ا', 0], ['إ', 0], ['آ', 0], ['a', 0],
  ['ب', 1], ['b', 1],
  ['ج', 2], ['c', 2],
  ['د', 3], ['d', 3],
  ['هـ', 4], ['ه', 4], ['e', 4],
  ['و', 5], ['f', 5],
]);

function optionLetterToIndex(raw) {
  const cleaned = String(raw ?? '').trim().replace(/^[\(\[]+|[\)\]\.\-:\s]+$/g, '').toLowerCase();
  return OPTION_LETTER_INDEX.has(cleaned) ? OPTION_LETTER_INDEX.get(cleaned) : -1;
}

function normalizeOptions(options) {
  return Array.isArray(options)
    ? options.map((opt, idx) => (typeof opt === 'string' || typeof opt === 'number'
      ? { id: `opt_${idx + 1}`, text: String(opt) }
      : { ...opt, id: opt.id || `opt_${idx + 1}`, text: String(opt.text ?? '') }))
    : [];
}

// Resolves a key (option id, option text, option letter أ/ب/ج/د or A/B/C/D, or 0-based index via `correct`) to the original option ids.
function resolveKeyOptionIds(q, normalizedOpts) {
  if (!normalizedOpts.length) return [];
  const keys = Array.isArray(q.answerKey) ? q.answerKey : (q.answerKey !== undefined && q.answerKey !== null ? [q.answerKey] : []);
  const ids = [];
  for (const k of keys) {
    let hit = normalizedOpts.find(o => o.id === k) || normalizedOpts.find(o => o.text === String(k));
    if (!hit && typeof k === 'string') {
      const idx = optionLetterToIndex(k);
      if (idx >= 0 && normalizedOpts[idx]) hit = normalizedOpts[idx];
    }
    if (hit) ids.push(hit.id);
  }
  if (!ids.length && Number.isInteger(q.correct) && normalizedOpts[q.correct]) ids.push(normalizedOpts[q.correct].id);
  return ids;
}

/**
 * Builds multiple fixed-ID test forms (default 4: A, B, C, D) from a blueprint & question pool.
 * Reports exact bank gaps instead of silently duplicating questions!
 * Never claims statistical equivalence merely from shuffling.
 * Invariants (verified by scripts/check-wisaa-question-types.mjs):
 *  - every form holds the same question ids/versions (only order differs);
 *  - after option shuffling, each form's key points to the SAME option text as the original key;
 *  - non-option types keep their original answerKey;
 *  - bubbleSheetSlots = number of option-based (bubble-able) items, capped by the sheet capacity (60);
 *    overflow and non-bubble items are reported, never hidden.
 */
export function buildMultiFormAssessment(blueprint, questionPool, formCount = 4) {
  const pool = Array.isArray(questionPool) ? questionPool : [];
  const count = Math.max(1, Math.min(12, Number(formCount) || 4));
  const specs = Array.isArray(blueprint?.skills) && blueprint.skills.length
    ? blueprint.skills
    : [{ skillId: '*', count: Number(blueprint?.totalQuestions || pool.length) }];

  const selected = [];
  const usedIds = new Set();
  const gaps = [];

  for (const spec of specs) {
    const needed = Math.max(0, Number(spec.count) || 0);
    const matches = pool.filter(q => {
      if (usedIds.has(q.id)) return false;
      if (spec.skillId && spec.skillId !== '*' && q.skillId !== spec.skillId && !(q.skills || []).includes(spec.skillId)) return false;
      if (spec.difficulty && q.difficulty !== spec.difficulty) return false;
      if (spec.type && q.type !== spec.type) return false;
      return true;
    });
    const take = matches.slice(0, needed);
    for (const q of take) {
      usedIds.add(q.id);
      selected.push(q);
    }
    if (take.length < needed) {
      gaps.push({
        skillId: spec.skillId || '*',
        requested: needed,
        available: take.length,
        shortfall: needed - take.length,
        messageAr: `نقص في البنك للمهارة (${spec.skillId || 'عام'}): المطلوب ${needed} والمتاح الفريد ${take.length} (لا يتم الملء بتكرار خفي).`,
      });
    }
  }

  const formLabels = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي', 'ك', 'ل'];
  const baseSeed = Number(blueprint?.seed || 20261130);
  const assessmentId = blueprint?.id || `asm_${baseSeed}`;
  const version = blueprint?.version || '1.0';
  const capacity = Math.max(1, Math.min(60, Number(blueprint?.bubbleSheetCapacity || 60)));

  const forms = [];
  for (let f = 0; f < count; f++) {
    const formCode = `FORM-${formLabels[f] || (f + 1)}`;
    const orderedQs = f === 0 ? [...selected] : seededShuffle(selected, baseSeed + (f * 7919));
    let bubbleCounter = 0;
    const formItems = orderedQs.map((q, qIdx) => {
      const normalizedOpts = normalizeOptions(q.options);
      const keyIds = resolveKeyOptionIds(q, normalizedOpts);
      const optionBased = normalizedOpts.length >= 2 && keyIds.length > 0;
      // Seed by question id (not slot) so a given item's option order is stable regardless of its position.
      const idSeed = [...String(q.id)].reduce((s, ch) => (s * 31 + ch.charCodeAt(0)) >>> 0, 7);
      const shuffledOpts = optionBased && normalizedOpts.length > 2 && blueprint?.shuffleOptions !== false && q.shuffleOptions !== false && f > 0
        ? seededShuffle(normalizedOpts, baseSeed + (f * 104729) + idSeed)
        : normalizedOpts;
      const correctIdx = keyIds.map(id => shuffledOpts.findIndex(o => o.id === id)).filter(i => i >= 0).sort((a, b) => a - b);
      const single = correctIdx.length === 1 && q.type !== 'multi_select';
      const bubbleEligible = optionBased && single && shuffledOpts.length <= OPTION_LETTERS_AR.length;
      const bubbleSlot = bubbleEligible && bubbleCounter < capacity ? ++bubbleCounter : null;
      return {
        slot: qIdx + 1,
        bubbleSlot,
        questionId: q.id,
        questionVersion: q.version || '1.0',
        type: q.type,
        stem: q.stem,
        points: Number(q.points || 1),
        options: shuffledOpts,
        optionBased,
        ...(q.media ? { media: q.media } : {}),
        ...(q.passage ? { passage: q.passage } : {}),
        ...(q.explanation ? { explanation: q.explanation } : {}),
        ...(q.skillId ? { skillId: q.skillId } : {}),
        ...(Array.isArray(q.skills) && q.skills.length ? { skills: q.skills.slice() } : {}),
        ...(q.unit ? { unit: q.unit } : {}),
        ...(Array.isArray(q.rubric) && q.rubric.length ? { rubric: q.rubric } : {}),
        ...(Array.isArray(q.matchLeft) ? { matchLeft: q.matchLeft.slice() } : {}),
        ...(Array.isArray(q.matchRight) ? { matchRight: q.matchRight.slice() } : {}),
        correctOptionId: single ? shuffledOpts[correctIdx[0]].id : null,
        correctOptionIds: optionBased ? correctIdx.map(i => shuffledOpts[i].id) : null,
        correctOptionText: optionBased ? correctIdx.map(i => shuffledOpts[i].text) : null,
        correctSlotLetter: optionBased
          ? (single ? OPTION_LETTERS_AR[correctIdx[0]] ?? String(correctIdx[0] + 1) : correctIdx.map(i => OPTION_LETTERS_AR[i] ?? String(i + 1)))
          : q.answerKey,
        answerKey: optionBased ? (single ? shuffledOpts[correctIdx[0]].id : shuffledOpts.length && Array.isArray(q.answerKey) ? correctIdx.map(i => shuffledOpts[i].id) : q.answerKey) : q.answerKey,
      };
    });

    const bubbleItems = formItems.filter(i => i.bubbleSlot !== null);
    const bubbleEligibleCount = formItems.filter(i => i.optionBased && i.correctOptionId !== null && i.options.length <= OPTION_LETTERS_AR.length).length;
    forms.push({
      formId: `${assessmentId}_${formCode}_v${version}`,
      formCode,
      labelAr: `النموذج (${formLabels[f] || (f + 1)})`,
      assessmentId,
      version,
      fixedOrder: true,
      statisticalEquivalenceClaim: false,
      equivalenceNoteAr: 'النماذج ناتجة عن خلط مضبوط لمعرفات أسئلة وخيارات ثابتة؛ لا يُدّعى تكافؤ إحصائي دون معايرة ميدانية.',
      totalPoints: formItems.reduce((s, item) => s + item.points, 0),
      questionCount: formItems.length,
      items: formItems,
      answerKey: formItems.map(item => ({
        slot: item.slot,
        bubbleSlot: item.bubbleSlot,
        bubble: item.bubbleSlot !== null,
        questionId: item.questionId,
        questionVersion: item.questionVersion,
        type: item.type,
        correctOptionId: item.correctOptionId,
        correctOptionIds: item.correctOptionIds,
        correctOptionText: item.correctOptionText,
        correctSlotLetter: item.correctSlotLetter,
        answerKey: item.answerKey,
        points: item.points,
      })),
      bubbleSheetSlots: bubbleItems.length,
      bubbleSheetCapacity: capacity,
      bubbleSheetOverflow: Math.max(0, bubbleEligibleCount - capacity),
      nonBubbleItemCount: formItems.length - bubbleItems.length,
      bubbleSheetNoteAr: formItems.length - bubbleItems.length > 0
        ? `${formItems.length - bubbleItems.length} من الأسئلة ليست اختيارًا مفردًا قابلًا للتظليل وتُصحح رقميًا أو يدويًا خارج شريط التظليل.`
        : null,
    });
  }

  return {
    assessmentId,
    version,
    title: blueprint?.title || 'اختبار متعدد النماذج',
    durationMinutes: Number(blueprint?.durationMinutes || 30),
    gaps,
    hasGaps: gaps.length > 0,
    formCount: forms.length,
    forms,
  };
}
