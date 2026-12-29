// Unified Content Authoring, 25-Type Question Acceptance Matrix, 10 Tracks Registry,
// External AI Prompt Builder/Parser, and Multi-Form (4+ Forms) Test Builder.
import {buildQuestionPlan, checkQuestionPlan, distributeQuestionPoints, copyQuestionRecord, parseQuestionNumber, normalizeQuestionDigits, normalizeQuestionDifficulty, QUESTION_DIFFICULTIES, questionTextKey, resolveQuestionOptionKey, DIRECT_GENERATION_TYPES, AUTHORING_EDITOR_TYPES} from './question-plan.mjs';
import {OMR_FORM_CODES, OMR_OPTION_LETTERS} from './omr-sheet.mjs';
import {WisaaError} from './wisaa-http.mjs';
import {inspectQuestionRubric} from './question-plan.mjs';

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
// Historical comparison only. Its workbook and preview counts do not certify the deployed training catalog.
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

// Count a skill by grade + subject + skill, as in audit-nafes-v37.mjs.
// Additional depth items are practice-only. This is not a count of exam-ready questions.
export const NAFES_ACTIVE_INVENTORY = Object.freeze({
  baseItems: 2562, depthPractice: 288, training: 2242, reassessment: 608,
  total: 2850, skillKeys: 310, scopes: 8, certified: false
});
const ni = NAFES_ACTIVE_INVENTORY;
const trackDefaults = (status, extra) => ({ status, statusLabelAr: TRACK_STATUS_LABELS_AR[status], itemCount: 0, skillsCount: 0, draftSampleCount: 0, ...extra });

export const WISAA_TRACKS = [
  { id: 'nafes', nameAr: 'نافس (الاختبارات الوطنية)', authority: 'هيئة تقويم التعليم والتدريب (ETEC)',
    ...trackDefaults('reviewed_local_bank', { itemCount: ni.total, skillsCount: ni.skillKeys }),
    reviewState: 'internal_review_only_0_human_sme_approvals',
    reviewStateAr: 'مراجعة تقنية داخلية. لم يُثبت اعتماد تربوي من مختص. تمارين التوسّع مخصّصة للتدريب فقط.',
    rightsNote: 'أسئلة من إعداد المنصة أو مُحررة أو مولّدة بقوالب محسوبة، مع 180 سؤالًا من الملف الشامل المراجع؛ ليست أسئلة رسمية من هيئة تقويم التعليم.',
    coverageNote: `${ni.scopes} نطاقات تشمل القراءة والرياضيات في ثالث ابتدائي، وتضاف العلوم في سادس ابتدائي وثالث متوسط. يضم المخزون ${ni.total} سؤالًا، منها ${ni.training} للتدريب و${ni.reassessment} لإعادة القياس. يتكوّن من ${ni.baseItems} سؤالًا أساسيًا و${ni.depthPractice} تمرين توسّع. عدد المهارات عند تمييز الصف والمادة والمهارة معًا هو ${ni.skillKeys}. لا يُعدّ ذلك اعتمادًا رسميًا أو عدد أسئلة اختبار جاهز.`,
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
    ...trackDefaults('reviewed_local_bank', { itemCount: 4342, skillsCount: 2559 }),
    reviewState: 'internal_review_only_0_human_sme_approvals', reviewStateAr: 'بنك تدريبي محلي: 4342 سؤالًا في 447 نموذجًا، مع 2559 معرّفًا/نصًا للمهارات من المصدر؛ عدد اعتمادات المختصين البشريين = 0.',
    rightsNote: 'أسئلة تدريبية أصلية أعدّتها المنصة وفق نواتج التعلم؛ ليست منسوخة من الكتب المدرسية ولا تمثل اختبارات رسمية للوزارة.',
    coverageNote: '447 نموذجًا و4342 سؤالًا عبر الصفوف الاثني عشر. تتضمن الإضافة 3240 سؤال اختيار متعدد مرتبطة ببيانات إصدار 1447 المعلنة في المصدر؛ هذه الأعداد لا تثبت اكتمال المنهج أو اعتماد نواتج التعلم.',
    policy: { timed: false, allowHintsInExam: true, independentReassessment: false } },
  { id: 'central-exams', nameAr: 'الاختبارات المركزية', authority: 'وزارة التعليم / إدارات التعليم',
    ...trackDefaults('reviewed_local_bank', { itemCount: 160, skillsCount: 132 }),
    reviewState: 'internal_review_only_0_human_sme_approvals', reviewStateAr: 'بنك تدريبي أصلي على نمط الاختبارات المركزية (160 سؤالًا في 17 نموذجًا)؛ ليس اختبارًا مركزيًا رسميًا وعدد اعتمادات المختصين = 0.',
    rightsNote: 'المواد المركزية الرسمية للوزارة لا تُنسخ؛ هذه النماذج تدريبية أصلية لمحاكاة نمط الاختبارات المركزية فقط.',
    coverageNote: '17 نموذجًا تدريبيًا أصليًا (160 سؤالًا في الابتدائي والمتوسط والثانوي) للتدريب على نمط الاختبارات المركزية بوقت محدّد، وليست تعميمًا رسميًا.',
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
].map(t => ({ ...t, formsSupport: t.supportsFormsExport ? 'candidate' : 'unsupported', omrSupported: OMR_TYPES.has(t.id), directGeneration: DIRECT_GENERATION_TYPES.includes(t.id), typedEditor: AUTHORING_EDITOR_TYPES.includes(t.id) }));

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
const VERIFIED_BANK_ID_RE = /^[A-Za-z0-9_.:-]{3,120}$/;

/** True only when a question carries a verified public bank identifier and has not been invalidated by an unreviewed edit. */
export function isVerifiedPublicBankItem(q) {
  if (!q || typeof q !== 'object' || Array.isArray(q) || q.needsKeyReview === true) return false;
  const ref = String(q.sourceRef || '').trim();
  const cid = String(q.catalogItemId || '').trim();
  const st = String(q.sourceType || q.sourceChannel || '').trim();
  return (ref.startsWith('catalog:') && VERIFIED_BANK_ID_RE.test(ref.slice(8)))
    || VERIFIED_BANK_ID_RE.test(cid)
    || (st === 'catalog_bank' && VERIFIED_BANK_ID_RE.test(String(q.id || '').trim()));
}

export const CONTENT_ERROR_AR = Object.freeze({
  invalid_object: 'بيانات السؤال غير صالحة.',
  unknown_question_type: 'نوع السؤال غير مدعوم.',
  missing_stem: 'نص السؤال مفقود أو قصير جدًا.',
  invalid_options_count: 'يجب أن يتضمن السؤال خيارين على الأقل ولا يزيد على ١٢ خيارًا.',
  duplicate_option_id: 'معرّفات الخيارات مكررة أو غير صالحة.',
  invalid_options: 'أحد الخيارات فارغ أو غير مكتمل.',
  duplicate_options: 'توجد خيارات مكررة داخل السؤال.',
  missing_answer_key: 'مفتاح الإجابة مفقود أو غير مرتبط بخيار صحيح؛ حدّد الإجابة الصحيحة قبل تصدير نموذج الإجابة.',
  answer_key_not_in_options: 'مفتاح الإجابة لا يطابق أيًا من الخيارات المعروضة.',
  answer_key_conflict: 'حقول مفتاح الإجابة تشير إلى خيارات متعارضة.',
  invalid_points: 'درجة السؤال يجب أن تكون موجبة حتى ١٠٠٠ وبحد أقصى منزلتين عشريتين.',
  invalid_difficulty: 'مستوى الصعوبة غير معروف.',
});
// A boolean describes truth, not a slot. Resolve against displayed labels
// even if the author put "false" first, then retain the original option id.
function truthValue(raw) {
  const text = normalizeQuestionDigits(raw).trim();
  if (/^(?:true|1|t|yes|صواب|صح|صحيح|صحيحة|نعم|✓)$/i.test(text)) return true;
  if (/^(?:false|0|f|no|خطأ|خطا|خاطئ|خاطئة|لا|✗)$/i.test(text)) return false;
  return null;
}
export function optionKeyIndex(type, key, options) {
  if (type !== 'true_false') return resolveQuestionOptionKey(key, options);
  if (options.length !== 2) return -1;
  const id = options.findIndex(o => o?.id != null && String(o.id) === key);
  if (id >= 0) return id;
  const value = truthValue(key);
  if (value === null) return resolveQuestionOptionKey(key, options);
  const labels = options.map(o => truthValue(o?.text ?? o?.label ?? o));
  return labels.includes(!value) ? labels.indexOf(value) : -1;
}

function childKey(child, key) {
  if (!OPTION_TYPES.includes(child.type || 'mcq')) return key;
  const keys = child.type === 'multi_select' && Array.isArray(key) ? key : [key];
  return keys.map(k => optionKeyIndex(child.type, k, child.options)).sort((a,b)=>a-b);
}

function structuralErrors(q, { nested = false, studentOnly = false } = {}) {
  const errors = [];
  const t = q.type;
  const opts = Array.isArray(q.options) ? q.options : [];
  if (OPTION_TYPES.includes(t)) {
    if (opts.length < 2 || opts.length > 12) errors.push('invalid_options_count');
    const ids = opts.map((o, i) => o && typeof o === 'object' ? String(o.id ?? `opt_${i + 1}`).trim() : `opt_${i + 1}`);
    // Capitalization is assessed explicitly in genetics, nomenclature and spelling.
    const caseMatters = /وراث|سائد|متنح|التسمية الثنائية|الاسم العلمي|capitaliz|capitalis|upper.?case|lower.?case|حالة الأحرف/i.test(q.stem || '');
    const texts = opts.map(o => questionTextKey(o && typeof o === 'object' ? (o.text ?? o.label) : o,caseMatters));
    const visual = o => o && typeof o === 'object' && typeof o.media === 'object' && String(o.media?.src || o.media?.svg || '').trim();
    if (ids.some(id => !id) || new Set(ids).size !== ids.length) errors.push('duplicate_option_id');
    if (texts.some((text,i) => (!text || PLACEHOLDER_KEY_RE.test(text)) && !visual(opts[i]))) errors.push('invalid_options');
    if (new Set(texts.map((text,i) => JSON.stringify([text,visual(opts[i]) || '']))).size !== texts.length) errors.push('duplicate_options');
  }
  if (!studentOnly && (q.answerKey === undefined || q.answerKey === null || q.answerKey === '' || (typeof q.answerKey === 'string' && PLACEHOLDER_KEY_RE.test(q.answerKey)))) {
    if (![...MANUAL_RUBRIC_TYPES, ...TEACHER_CHECK_TYPES].includes(t)) errors.push('missing_answer_key');
  }
  if (!studentOnly) {
    if (['mcq','missing_letter','harakat_practice'].includes(t) && opts.length >= 2 && resolveQuestionOptionKey(q.answerKey, opts) < 0) errors.push('answer_key_not_in_options');
    if (t === 'true_false' && optionKeyIndex(t, q.answerKey, opts) < 0) errors.push('answer_key_not_in_options');
    if (t === 'multi_select' && Array.isArray(q.answerKey) && opts.length >= 2 && (!q.answerKey.length || !q.answerKey.every(k => resolveQuestionOptionKey(k, opts) >= 0) || new Set(q.answerKey.map(k => resolveQuestionOptionKey(k, opts))).size !== q.answerKey.length)) errors.push('answer_key_not_in_options');
    if (TEXT_TYPES.includes(t) && Array.isArray(q.answerKey) && (!q.answerKey.length || q.answerKey.some(x => PLACEHOLDER_KEY_RE.test(String(x ?? ''))))) errors.push('missing_answer_key');
    if (MAP_TYPES.includes(t) && (!isPlainObject(q.answerKey) || !Object.keys(q.answerKey).length)) errors.push('map_type_requires_object_answer_key');
    if (SEQUENCE_TYPES.includes(t) && (!Array.isArray(q.answerKey) || q.answerKey.length < 2)) errors.push('sequence_type_requires_ordered_array_key');
    if (NUMERIC_TYPES.includes(t) && parseQuestionNumber(q.answerKey) === null) errors.push('numeric_type_requires_numeric_key');
    if (t === 'multi_select' && !Array.isArray(q.answerKey)) errors.push('multi_select_requires_array_key');
  }
  const idsFor = list => (Array.isArray(list) ? list : []).map((item, i) => String(item && typeof item === 'object' ? item.id ?? item.text ?? item.label ?? i : item));
  if (MAP_TYPES.includes(t)) {
    const left = idsFor(t === 'image_labeling' ? q.targets : q.items || q.matchLeft);
    const right = idsFor(t === 'image_labeling' ? q.labelBank : q.targets || q.categories || q.matchRight);
    if (new Set(left).size !== left.length || new Set(right).size !== right.length) errors.push('duplicate_mapping_id');
    if (!studentOnly && isPlainObject(q.answerKey)) {
      if (left.length && (Object.keys(q.answerKey).length !== left.length || left.some(id => !Object.hasOwn(q.answerKey,id)))) errors.push('mapping_key_coverage_mismatch');
      if (right.length && Object.values(q.answerKey).some(id => !right.includes(String(id)))) errors.push('mapping_target_missing');
      if (t !== 'classification' && new Set(Object.values(q.answerKey).map(String)).size !== Object.keys(q.answerKey).length) errors.push('duplicate_mapping_target');
    }
  }
  if (!studentOnly && SEQUENCE_TYPES.includes(t) && Array.isArray(q.answerKey) && Array.isArray(q.items)) {
    const expected = idsFor(q.items).sort(), actual = q.answerKey.map(String).sort();
    if (JSON.stringify(expected) !== JSON.stringify(actual)) errors.push('sequence_key_not_permutation');
  }
  if (COMPOSITE_TYPES.includes(t)) {
    if (nested) errors.push('nested_composite_not_supported');
    if (t === 'reading_comprehension' && !String(typeof q.passage === 'string' ? q.passage : q.passage?.text || q.passage?.body || '').trim()) errors.push('reading_comprehension_requires_passage');
    if (t === 'listening' && !(q.audio && (q.audio.ttsText || q.audio.url))) errors.push('listening_requires_audio_tts_or_url');
    if (!Array.isArray(q.subQuestions) || !q.subQuestions.length) errors.push('composite_requires_sub_questions');
    else if (q.subQuestions.length > 30) errors.push('too_many_sub_questions');
    else {
      // Responses and the parent key are objects: 1 and "1" address the same
      // slot. Reject collisions before either can overwrite another child.
      const childIds = new Set();
      q.subQuestions.forEach((sq, i) => {
        const sub = validateQuestionRecord({ ...sq, type: sq.type || 'mcq' }, { nested: true, studentOnly });
        if (!sub.valid) errors.push(`sub_question_${i + 1}:${sub.errors.join('|')}`);
        const childId = sq.id == null ? '' : String(sq.id);
        if (!childId.trim()) errors.push(`sub_question_${i + 1}:missing_id`);
        else if (childIds.has(childId)) errors.push(`sub_question_${i + 1}:duplicate_id`);
        else childIds.add(childId);
        if (!studentOnly && isPlainObject(q.answerKey) && Object.hasOwn(q.answerKey, childId)) {
          const expected = sq.answerKey;
          const unkeyedManual = [...MANUAL_RUBRIC_TYPES, ...TEACHER_CHECK_TYPES].includes(sq.type) && expected == null && q.answerKey[childId] == null;
          const child = sub.normalized || sq;
          const matching = unkeyedManual || (sub.valid && JSON.stringify(childKey(child, q.answerKey[childId])) === JSON.stringify(childKey(child, expected)));
          if (!matching) errors.push(`sub_question_${i + 1}:parent_answer_key_conflict`);
        }
      });
      if (!studentOnly && (!isPlainObject(q.answerKey) || Object.keys(q.answerKey).length !== childIds.size || [...childIds].some(id => !Object.hasOwn(q.answerKey, id)))) errors.push('composite_answer_key_mismatch');
      const childPoints = q.subQuestions.map(sq => Number(normalizeQuestionDigits(sq.points ?? 1)));
      if (childPoints.every(n => Number.isFinite(n) && n > 0) && q.points != null && Math.abs(childPoints.reduce((a,b) => a+b,0) - Number(normalizeQuestionDigits(q.points))) > 0.000001) errors.push('composite_points_mismatch');
    }
  }
  if (PATH_TYPES.includes(t)) {
    if (!isPlainObject(q.nodes) || !q.nodes[q.startNode || 'start']) errors.push('branching_story_requires_nodes_and_start');
    else {
      if (!studentOnly) {
        const keys = Array.isArray(q.answerKey) ? q.answerKey : [q.answerKey];
        for (const k of keys) if (!q.nodes[k] || !q.nodes[k].terminal) errors.push(`answer_key_node_not_terminal:${k}`);
      }
      for (const node of Object.values(q.nodes)) if (!node || typeof node !== 'object' || (!node.terminal && (!Array.isArray(node.choices) || !node.choices.length || node.choices.some(c => !c?.label || !q.nodes[c.next])))) errors.push('invalid_story_node');
    }
  }
  return errors;
}

export function validateQuestionRecord(q, opts = {}) {
  const errors = [];
  const warnings = [];
  if (!q || typeof q !== 'object' || Array.isArray(q)) return { valid: false, errors: ['invalid_object'], errorsAr: [CONTENT_ERROR_AR.invalid_object], warnings };
  const original = q;
  const effectiveStudentOnly = opts.studentOnly === true || (opts.role === 'student' && isVerifiedPublicBankItem(original));
  const effOpts = effectiveStudentOnly === Boolean(opts.studentOnly) ? opts : { ...opts, studentOnly: effectiveStudentOnly };
  try { q = copyQuestionRecord(q); }
  catch (e) { return {valid: false, errors: [e.message || 'question_data_not_json'], errorsAr: ['تعذّرت قراءة بيانات السؤال.'], warnings}; }
  if (Array.isArray(q.reviewWarnings)) warnings.push(...new Set(q.reviewWarnings.filter(w => typeof w === 'string' && w.trim() && !(w === 'manual_type_without_rubric' && Array.isArray(q.rubric) && q.rubric.length))));
  const knownType = QUESTION_TYPES.find(t => t.id === q.type);
  if (!knownType) errors.push('unknown_question_type');
  if (!q.stem || String(q.stem).trim().length < 3) errors.push('missing_stem');
  if (q.type === 'true_false' && (!Array.isArray(q.options) || !q.options.length)) q.options = [{id:'opt_1',text:'صواب'},{id:'opt_2',text:'خطأ'}];
  if (['mcq','missing_letter','harakat_practice'].includes(q.type) && Array.isArray(q.options)) {
    const hints = [];
    if (q.answerKey != null && q.answerKey !== '') hints.push(resolveQuestionOptionKey(q.answerKey, q.options));
    if (q.correctOptionId != null) hints.push(resolveQuestionOptionKey(q.correctOptionId, q.options));
    for (const key of ['correctIndex','key','correct','c']) if (original[key] != null) hints.push(Number.isInteger(original[key]) && original[key] >= 0 && original[key] < q.options.length ? original[key] : -1);
    if (hints.some(n => n < 0) || new Set(hints).size > 1) errors.push('answer_key_conflict');
    else if (hints.length && !effectiveStudentOnly) {
      q.correctIndex = hints[0];
      q.correctOptionId = String(q.options[hints[0]]?.id ?? `opt_${hints[0] + 1}`);
      if (q.answerKey == null || q.answerKey === '') q.answerKey = q.correctOptionId;
    }
  }
  // Keep missing difficulty distinct from a declared medium level on re-import.
  q.difficulty = normalizeQuestionDifficulty(q.difficulty, null);
  if (q.difficulty !== null && !QUESTION_DIFFICULTIES.includes(q.difficulty)) errors.push('invalid_difficulty');
  const rubric = inspectQuestionRubric(q);
  if (rubric.error === 'manual_rubric_required') {
    if (!effectiveStudentOnly && !warnings.includes('manual_type_without_rubric')) warnings.push('manual_type_without_rubric');
  } else if (rubric.error) errors.push(rubric.error);
  else if (rubric.rows) {
    q.rubric = rubric.rows;
    if (q.points == null) q.points = rubric.total;
  }
  if (COMPOSITE_TYPES.includes(q.type) && Array.isArray(q.subQuestions) && q.subQuestions.length && q.subQuestions.length <= 30 && !opts.nested) {
    if (q.points == null) q.points = q.subQuestions.reduce((sum, child) => sum + Number(normalizeQuestionDigits(child.points ?? 1)), 0);
    if (q.answerKey == null && !effectiveStudentOnly) q.answerKey = Object.fromEntries(q.subQuestions.filter(sq => sq?.id != null).map(sq => [String(sq.id), sq.answerKey]));
  }
  errors.push(...structuralErrors(q, effOpts));
  if (q.media && q.media.type === 'image' && !String(q.media.alt || '').trim()) warnings.push('image_without_alt_text');
  if (COMPOSITE_TYPES.includes(q.type) && Array.isArray(q.subQuestions) && !opts.nested) q.subQuestions.forEach((sq, i) => {
    for (const warning of validateQuestionRecord(sq, {nested: true, studentOnly: effectiveStudentOnly, role: opts.role}).warnings) warnings.push(`sub_question_${i + 1}:${warning}`);
  });
  if ((q.sourceType === 'ai_generated_draft' || q.authorSource === 'ai_generated') && q.reviewStatus === 'official_exam') {
    errors.push('ai_draft_cannot_be_labeled_official_exam');
  }
  const sourcePoints = q.points === undefined || q.points === null ? q.points : Number(normalizeQuestionDigits(q.points));
  if (sourcePoints !== undefined && sourcePoints !== null && (!Number.isFinite(Number(sourcePoints)) || Number(sourcePoints) <= 0 || Number(sourcePoints) > 1000 || Math.abs(Number(sourcePoints) * 100 - Math.round(Number(sourcePoints) * 100)) > 1e-7)) errors.push('invalid_points');
  if (q.answerLines != null && (!Number.isInteger(Number(q.answerLines)) || Number(q.answerLines) < 1 || Number(q.answerLines) > 24)) errors.push('invalid_answer_lines');
  if (q.tolerance != null && (parseQuestionNumber(q.tolerance) === null || parseQuestionNumber(q.tolerance) < 0)) errors.push('invalid_numeric_tolerance');
  const textAnswers = TEXT_TYPES.includes(q.type) ? [...new Set([...(Array.isArray(q.answerKey) ? q.answerKey : [q.answerKey]), ...(Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers : [])].filter(v => typeof v === 'string' || typeof v === 'number').map(v => String(v).trim()).filter(v => v && !PLACEHOLDER_KEY_RE.test(v)))] : null;
  return {
    valid: errors.length === 0,
    errors,
    errorsAr: errors.map(c => CONTENT_ERROR_AR[c] || c),
    warnings,
    normalized: {
      ...q, // q has passed the authored-field allowlist and bounded JSON copy.
      id: q.id === 0 ? 0 : q.id || `wq_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: q.type || 'mcq',
      stem: String(q.stem || '').trim(),
      media: q.media || null,
      options: Array.isArray(q.options) ? q.options.map((opt, idx) => (opt && typeof opt === 'object' ? {id: String(opt.id ?? `opt_${idx + 1}`), text: String(opt.text ?? opt.label ?? ''), ...(opt.media ? {media:opt.media} : {})} : {id: `opt_${idx + 1}`, text: String(opt ?? '')})) : [],
      answerKey: textAnswers?.length ? textAnswers[0] : q.answerKey ?? null,
      rubric: q.rubric || null,
      explanation: String(q.explanation || '').trim(),
      subject: q.subject || 'عام',
      grade: q.grade || 'عام',
      trackId: q.trackId || 'general-ed',
      skillId: q.skillId || null,
      skills: Array.isArray(q.skills) ? q.skills : (q.skillId ? [q.skillId] : []),
      difficulty: q.difficulty,
      points: Number.isFinite(Number(sourcePoints)) && Number(sourcePoints) > 0 ? Number(sourcePoints) : 1,
      // Keep the source distinction through re-normalization: an assigned
      // default of 1 is not a teacher-supplied weight on the next parse.
      pointsExplicit: typeof original.pointsExplicit === 'boolean' ? original.pointsExplicit : ['points','marks'].some(k => Object.hasOwn(original, k) && original[k] != null && original[k] !== ''),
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
      subQuestions: Array.isArray(q.subQuestions) && !opts.nested && q.subQuestions.length <= 30 ? q.subQuestions.map(sq => validateQuestionRecord(sq, {nested: true, studentOnly: opts.studentOnly}).normalized || sq) : Array.isArray(q.subQuestions) ? q.subQuestions : null,
      nodes: q.nodes ?? null,
      startNode: q.startNode ?? (q.nodes ? 'start' : null),
      items: Array.isArray(q.items) ? q.items : null,
      targets: Array.isArray(q.targets) ? q.targets : null,
      acceptedAnswers: textAnswers?.length ? textAnswers : Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers : null,
      tolerance: q.tolerance ?? null,
      unit: q.unit ?? null,
      letter: q.letter ?? null,
      strokeHint: q.strokeHint ?? null,
      ...(q.answerLines != null ? {answerLines: Number(q.answerLines)} : {}),
      reviewWarnings: [...new Set(warnings)],
      needsHumanReview: warnings.length > 0 || q.needsHumanReview === true,
    },
  };
}

export function buildExternalAiPrompt(input = {}) {
  const {trackId = 'general-ed', grade = 'ثالث متوسط', subject = 'الرياضيات', topic = '', count = 5, difficulty = 'medium', includeExplanation = true, instructions = ''} = input;
  const plan = buildQuestionPlan({...input, count, mode: input.questionPlanMode, preset: input.typePreset, supportedTypes: QUESTION_TYPES.map(t => t.id)});
  if (!plan.ok) throw new WisaaError(422, 'question_plan_conflict', plan.errors.map(e => e.messageAr).join(' '));
  const typeLabels = plan.types.map(id => `${QUESTION_TYPES.find(t => t.id === id)?.nameAr || id}: ${plan.typeQuotas[id]}`).join('، ');
  return [
    `أنت خبير تقويم تعليمي للمنهج السعودي.`,
    `أنشئ ${count} أسئلة أصلية (مسودة مراجعة للمعلم) وفق المواصفات التالية:`,
    `- المسار: ${trackId} | الصف: ${grade} | المادة: ${subject}${topic ? ` | الموضوع/الوحدة: ${topic}` : ''}`,
    `- حصص الأنواع المطلوبة بالضبط (لا تستبدلها كلها باختيارات): ${typeLabels}`,
    plan.totalPoints ? `- المجموع ${plan.totalPoints} درجة؛ سيُوزع بدقة على ${plan.requestedCount} سؤالًا، ولا يساوي بالضرورة عددها.` : null,
    `- مستوى الصعوبة: ${difficulty} | تضمين الشرح والتعليل: ${includeExplanation ? 'نعم' : 'لا'}`,
    input.difficultyMix ? `- توزيع الصعوبة المطلوب: سهل ${input.difficultyMix.easy}% / متوسط ${input.difficultyMix.medium}% / صعب ${input.difficultyMix.hard}%.` : null,
    input.language === 'en' ? '- Language: write every question, option and answer in English.' : '- لغة الأسئلة والخيارات والإجابات: العربية الفصحى، بما فيها الرياضيات والعلوم.',
    instructions ? `- تعليمات إضافية: ${instructions}` : null,
    Array.isArray(input.blueprint?.unitQuotas) && input.blueprint.unitQuotas.length
      ? `- جدول الوحدات المطلوب: ${JSON.stringify(input.blueprint.unitQuotas.slice(0,60).map(row => ({unitId:String(row.unitId || '').slice(0,120),title:String(row.title || '').slice(0,200),learningOutcomeId:String(row.learningOutcomeId || '').slice(0,120),questions:Number(row.questions)||0,marks:Number(row.marks)||0,remember:Number(row.remember)||0,understand:Number(row.understand)||0,apply:Number(row.apply)||0,analyze:Number(row.analyze)||0})))}. أعد لكل سؤال unitId من الجدول وbloomLevel بإحدى قيم remember/understand/apply/analyze وlearningOutcomeId فقط حين حدده الجدول. التزم بحصص الوحدات وبلوم والأنواع معًا؛ لا تخترع معرّف ناتج تعلم أو تدّع اعتماد المطابقة.` : null,
    `أرجع الناتج بصيغة JSON Array فقط، كل عنصر يحوي: { "type", "stem", "options": ["..."], "answerKey", "explanation", "skillId", "difficulty" }.`,
    `للإجابة القصيرة والفراغ مفتاح محدد وإجابات مقبولة؛ لا تضع جملة عامة مفتاحًا لسؤال يطلب شرحًا مفتوحًا. المقالي له rubric وanswerKey:null وتصحيح معلم؛ التوصيل له items/targets ومفتاح كائن، والترتيب عناصر ومفتاح مرتب؛ القراءة لها passage وsubQuestions بمفاتيحها.`,
    `تنبيه: لا تصف الأسئلة بأنها اختبار رسمي سابق. المفتاح أو معيار التصحيح يجب أن يناسب نوع السؤال؛ لا تختلق مفتاحًا أو تحول نوعًا غير ممكن بصمت.`,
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
      const warnings = [];
      arr.forEach((raw, idx) => {
        const check = validateQuestionRecord({ ...raw, sourceType: 'ai_generated_draft', reviewStatus: 'draft' });
        if (check.valid) items.push(check.normalized);
        else issues.push({ index: idx + 1, errors: check.errors, raw, messageAr: `السؤال #${idx + 1} ناقص أو غير صالح (${check.errors.join(', ')}) ويحتاج تصحيحًا قبل الاعتماد.` });
        if (check.valid && check.warnings.length) warnings.push({index: idx + 1, id: check.normalized.id, codes: check.warnings, messageAr: `السؤال #${idx + 1} أُضيف للمسودة ويحتاج مراجعة: ${check.warnings.includes('manual_type_without_rubric') ? 'أضف سلم تقدير قبل اعتماد السؤال المقالي.' : check.warnings.join(', ')}`});
      });
      return { items, issues, warnings, parseMode: 'json', title: !Array.isArray(parsed) && typeof parsed.title === 'string' ? parsed.title.trim().slice(0,160) : '' };
    } catch {
      return {items: [], issues: [{reason: 'invalid_json', messageAr: 'صيغة JSON غير مكتملة؛ أصلحها ثم أعد القراءة. لم تُحذف أجزاء أو تُفسّر مفاتيحها كنص عادي.'}], warnings: [], parseMode: 'json'};
    }
  }

  // Fallback structured Arabic/numbered text parser: "1) ... أ) ... ب) ... الإجابة: ..."
  // Match the numbering prefix itself; never rewrite the question's content.
  const numbered = /^(?:(?:السؤال|سؤال|س|question|q)\s*)?[0-9٠-٩۰-۹]+(?:[)\-:：]\s*|\.\s+)/i;
  const sectionType = value => {
    const line = value.replace(/^[#*\s]+|[*\s]+$/g, '').replace(/^(?:السؤال|القسم)\s+(?:الأول|الاول|الثاني|الثالث|الرابع|الخامس|السادس|[0-9٠-٩۰-۹]+)\s*[:：-]?\s*/, '').replace(/[.:：]$/, '').trim();
    if (/^(?:(?:ضع|حدد|اكتب)\s+)?(?:علامة\s+)?(?:صح|صواب)(?:\s+أو|\s+او|\s+و|\s*\/)\s*(?:خطأ|خطا)(?:\s+أمام\s+(?:العبارات|العبارة)(?:\s+(?:التالية|الآتية))?)?$|^true\s*(?:or|\/)\s*false$/i.test(line)) return 'true_false';
    if (/^(?:الاختيار من متعدد|اختر (?:الإجابة|الاجابة) الصحيحة(?: مما يأتي| مما يلي)?|multiple choice)$/i.test(line)) return 'mcq';
    if (/^(?:أكمل|اكمل)(?:\s+(?:الفراغات|العبارات)(?:\s+(?:التالية|الآتية))?)?$|^fill in the blanks$/i.test(line)) return 'fill_blank';
    if (/^(?:الإجابة القصيرة|الاجابة القصيرة|الأسئلة القصيرة|short answers?)$/i.test(line)) return 'short_answer';
    return null;
  };
  const blocks = [];
  let current = [], currentSection = null;
  const flush = () => { if (current.length) blocks.push({text:current.join('\n'), section:currentSection}); current = []; };
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim(); if (!line) continue;
    const kind = sectionType(line);
    if (kind) { flush(); currentSection = {type:kind, title:line}; continue; }
    if (numbered.test(line) && current.length) flush();
    current.push(line);
  }
  flush();
  const items = [];
  const issues = [];
  const warnings = [];
  blocks.forEach((entry, idx) => {
    const block = entry.text;
    const lines = block.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    let stem = (lines[0] || '').replace(/^(?:(?:السؤال|سؤال|س|question|q)\s*)?[0-9٠-٩۰-۹]+(?:[)\-:：]\s*|\.\s+)/i, '').trim();
    const options = [];
    let answerKey = null;
    let explanation = '';
    const keys = [], blockErrors = [];
    let part = 'stem';
    for (let i = 1; i < lines.length; i++) {
      const l = lines[i];
      if (/^(?:الإجابة|الاجابة|الجواب|answer)\s*[:：]/i.test(l)) {
        keys.push(l.replace(/^(?:الإجابة|الاجابة|الجواب|answer)\s*[:：]\s*/i, '').trim());
        part = 'answer';
      } else if (/^(?:الشرح|التعليل|explanation)\s*[:：]/i.test(l)) {
        explanation = l.replace(/^(?:الشرح|التعليل|explanation)\s*[:：]\s*/i, '').trim();
        part = 'explanation';
      } else if (/^[أابجدهـa-dA-D][\)\.\-]\s+/.test(l)) {
        if (part === 'answer' || part === 'explanation') blockErrors.push('options_after_answer');
        options.push(l.replace(/^[أابجدهـa-dA-D][\)\.\-]\s+/, '').trim());
        part = 'options';
      } else if (part === 'stem') {
        stem += '\n' + l;
      } else if (part === 'explanation') {
        explanation += '\n' + l;
      } else {
        blockErrors.push('unrecognized_question_line');
      }
    }
    const inferredTf = !options.length && keys.length && keys.every(key => truthValue(key) !== null) && !/^(?:ما|ماذا|من|أين|اين|متى|كيف|لماذا|اكتب|اذكر|what|where|when|why|write)(?:\s|$)/i.test(stem);
    const type = entry.section?.type || (options.length === 2 && /صواب|خطأ|صح|true|false/i.test(options.join(' ')) || inferredTf ? 'true_false' : options.length >= 2 ? 'mcq' : /_{2,}|\.{3,}|…/.test(stem) ? 'fill_blank' : 'short_answer');
    const resolveKey = key => {
      if (options.some(o => o === key)) return key;
      const at = optionLetterToIndex(key);
      return options.length >= 2 && at >= 0 && at < options.length ? options[at] : key;
    };
    const resolvedKeys = keys.map(resolveKey);
    answerKey = resolvedKeys.length ? resolvedKeys[0] : null;
    if (new Set(resolvedKeys.map(k => normalizeQuestionDigits(k).replace(/\s+/g, ' ').trim())).size > 1) blockErrors.push('conflicting_answer_keys');
    const check = validateQuestionRecord({ type, stem, options, answerKey, explanation, ...(entry.section ? {sectionTitle:entry.section.title, sectionId:'import-'+entry.section.type} : {}), sourceType: 'ai_generated_draft', reviewStatus: 'draft' });
    const errors = [...new Set([...blockErrors, ...check.errors])];
    if (!errors.length) items.push(check.normalized);
    else issues.push({ index: idx + 1, errors, raw: block, messageAr: `العنصر #${idx + 1} لم يُعتمد: ${errors.includes('conflicting_answer_keys') ? 'يتضمن مفاتيح إجابة متعارضة؛ افصل الأسئلة وصحح المفتاح.' : errors.includes('options_after_answer') || errors.includes('unrecognized_question_line') ? 'يتضمن سطرًا غير واضح أو خيارات بعد المفتاح؛ افصل الأسئلة بترقيم واضح.' : errors.join(', ')}` });
    if (!errors.length && check.warnings.length) warnings.push({index: idx + 1, id: check.normalized.id, codes: check.warnings, messageAr: `السؤال #${idx + 1} أُضيف للمسودة ويحتاج مراجعة: ${check.warnings.join(', ')}`});
  });

  if (!items.length && !issues.length) {
    issues.push({ reason: 'unrecognized_format', messageAr: 'تعذر استخراج أسئلة منظمة؛ استخدم صيغة JSON أو ترقيمًا واضحًا (1. السؤال / أ) الخيار / الإجابة: ...).' });
  }
  return { items, issues, warnings, parseMode: 'structured_text' };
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

// Match the paper's contiguous sections. Keep repeated groups and passage
// boundaries in place before assigning slots, keys and bubble numbers.
function shuffleWithinSections(items, seed) {
  const out = [];
  const group = q => q.pinned || q.locked ? q : JSON.stringify([q.type, q.sectionId || q.sectionTitle, q.passageId || q.passage]);
  for (let i = 0, j; i < items.length; i = j) {
    const key = group(items[i]);
    j = i + 1;
    while (j < items.length && group(items[j]) === key) j++;
    out.push(...seededShuffle(items.slice(i, j), seed + i));
  }
  return out;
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
    const idx = optionKeyIndex(q.type, k, normalizedOpts);
    const hit = idx >= 0 ? normalizedOpts[idx] : null;
    if (hit) ids.push(hit.id);
  }
  if (!ids.length) for (const field of ['correctIndex','correct','key','c']) if (Number.isInteger(q[field]) && normalizedOpts[q[field]]) { ids.push(normalizedOpts[q[field]].id); break; }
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
function selectPlannedPool(pool, specs, plan) {
  // A bounded flow network satisfies skill slots and type quotas together.
  // Greedy selection can consume the only item fitting a later skill.
  const rows = specs.filter(s => Number(s.count) > 0);
  if (rows.some(s => !Number.isInteger(Number(s.count))) || rows.reduce((n, s) => n + Number(s.count), 0) !== plan.requestedCount) throw new WisaaError(422, 'blueprint_count_conflict', 'حصص المهارات يجب أن تساوي عدد الخطة.');
  const graph = [], node = () => (graph.push([]), graph.length - 1);
  const source = node(), sink = node();
  const edge = (a, b, capacity) => { const f = {to: b, capacity}, r = {to: a, capacity: 0, reverse: f}; f.reverse = r; graph[a].push(f); graph[b].push(r); return f; };
  const typeNodes = Object.fromEntries(Object.entries(plan.typeQuotas).map(([t, n]) => { const id = node(); edge(source, id, n); return [t, id]; }));
  const skillNodes = rows.map(s => { const id = node(); edge(id, sink, Number(s.count)); return id; });
  const seen = new Set(), candidates = [], rejected = [];
  for (const raw of pool) {
    if (!raw?.id || seen.has(raw.id)) continue;
    seen.add(raw.id);
    if (!Object.hasOwn(typeNodes, raw.type)) continue;
    const keyIds = resolveKeyOptionIds(raw, normalizeOptions(raw.options));
    const q = raw.answerKey == null && OPTION_TYPES.includes(raw.type) && keyIds.length ? {...raw, answerKey: raw.type === 'multi_select' ? keyIds : keyIds[0]} : raw;
    const check = validateQuestionRecord(q);
    const incomplete = check.warnings.filter(w => w.endsWith('manual_type_without_rubric'));
    if (!check.valid || incomplete.length) { rejected.push({id: q.id, errors: [...check.errors, ...incomplete]}); continue; }
    const id = node(), picked = edge(typeNodes[q.type], id, 1), links = [];
    rows.forEach((s, i) => {
      if (s.skillId && s.skillId !== '*' && q.skillId !== s.skillId && !(q.skills || []).includes(s.skillId)) return;
      if ((s.difficulty && q.difficulty !== s.difficulty) || (s.type && q.type !== s.type)) return;
      links.push({skill: i, edge: edge(id, skillNodes[i], 1)});
    });
    candidates.push({q: {...q, ...check.normalized}, picked, links});
  }
  for (let flow = 0; flow < plan.requestedCount; flow++) {
    const previous = new Map([[source, null]]), queue = [source];
    for (let qi = 0; qi < queue.length && !previous.has(sink); qi++) for (const e of graph[queue[qi]]) if (e.capacity > 0 && !previous.has(e.to)) { previous.set(e.to, {from: queue[qi], edge: e}); queue.push(e.to); }
    if (!previous.has(sink)) break;
    for (let at = sink; at !== source;) { const p = previous.get(at); p.edge.capacity--; p.edge.reverse.capacity++; at = p.from; }
  }
  const chosen = candidates.filter(c => c.picked.capacity === 0), selected = chosen.map(c => c.q);
  const actual = rows.map(() => 0);
  for (const c of chosen) for (const l of c.links) if (l.edge.capacity === 0) actual[l.skill]++;
  const gaps = rows.flatMap((s, i) => actual[i] < Number(s.count) ? [{skillId: s.skillId || '*', requested: Number(s.count), available: actual[i], shortfall: Number(s.count) - actual[i], messageAr: 'لا تكفي أسئلة فريدة مطابقة للمهارة والنوع؛ لم يُستبدل النوع أو يُكرر سؤال.'}] : []);
  return {selected, gaps, rejected};
}

export function buildMultiFormAssessment(blueprint, questionPool, formCount = 4) {
  const pool = [], invalidPool = [], identities = new Set();
  for (const raw of Array.isArray(questionPool) ? questionPool : []) {
    const check = validateQuestionRecord({...raw, type:raw?.type || 'mcq'});
    const incomplete = check.warnings.filter(w => w.endsWith('manual_type_without_rubric'));
    if (!check.valid || incomplete.length) { invalidPool.push({id:raw?.id || null, errors:[...check.errors,...incomplete]}); continue; }
    const identity = JSON.stringify([check.normalized.type, questionTextKey(check.normalized.stem), (check.normalized.options || []).map(o => JSON.stringify([questionTextKey(o.text),o.media?.src || o.media?.svg || ''])).sort(), questionTextKey(typeof check.normalized.passage === 'string' ? check.normalized.passage : check.normalized.passage?.text || ''), check.normalized.media?.src || check.normalized.media?.svg || '']);
    if (identities.has(identity)) { invalidPool.push({id:raw?.id || null, errors:['duplicate_question']}); continue; }
    identities.add(identity); pool.push({...raw, ...check.normalized});
  }
  const count = Math.max(1, Math.min(12, Number(formCount) || 4));
  const specs = Array.isArray(blueprint?.skills) && blueprint.skills.length
    ? blueprint.skills
    : [{ skillId: '*', count: Number(blueprint?.totalQuestions || pool.length) }];

  const selected = [];
  const usedIds = new Set();
  const gaps = [];
  const planInput = blueprint?.questionPlan && typeof blueprint.questionPlan === 'object' ? blueprint.questionPlan : {};
  const usePlan = Boolean(blueprint?.questionPlanMode || blueprint?.typeQuotas || blueprint?.types || blueprint?.questionPlan);
  const plan = usePlan ? buildQuestionPlan({
    ...planInput, mode: blueprint.questionPlanMode || planInput.mode,
    preset: blueprint.typePreset || planInput.preset, examType: blueprint.examType,
    count: blueprint.totalQuestions ?? planInput.requestedCount ?? specs.reduce((n, s) => n + Number(s.count), 0),
    totalPoints: blueprint.totalPoints ?? planInput.totalPoints,
    types: blueprint.types ?? planInput.types, typeQuotas: blueprint.typeQuotas ?? planInput.typeQuotas,
    difficulty:blueprint.difficulty ?? planInput.difficulty, difficultyMix:blueprint.difficultyMix ?? planInput.difficultyMix,
    supportedTypes: QUESTION_TYPES.map(t => t.id),
  }) : null;
  let rejectedPoolItems = invalidPool;
  if (plan && !plan.ok) throw new WisaaError(422, 'question_plan_conflict', plan.errors.map(e => e.messageAr).join(' '));
  if (plan) {
    const pick = selectPlannedPool(pool, specs, plan);
    selected.push(...pick.selected); gaps.push(...pick.gaps); rejectedPoolItems.push(...pick.rejected);
  }

  for (const spec of plan ? [] : specs) {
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

  if (plan?.totalPoints && selected.length) selected.splice(0, selected.length, ...distributeQuestionPoints(selected, plan.totalPoints, {count: plan.requestedCount}));
  const planCheck = plan ? checkQuestionPlan(selected, plan) : null;
  if (planCheck) for (const missing of planCheck.missingTypes) gaps.push({...missing, shortfall: missing.missing, messageAr: `نقص نوع ${missing.type}: ${missing.missing}؛ لم يُستبدل بنوع آخر.`});
  if (planCheck) for (const missing of planCheck.missingDifficulties) gaps.push({...missing, shortfall:missing.missing, messageAr:`لم يتحقق توزيع الصعوبة ${missing.difficulty}؛ لم تُعد تسمية الأسئلة لتحقيق النسبة.`});
  if (planCheck?.excessDifficulties.length) gaps.push({code:'difficulty_quota_mismatch', messageAr:'الأسئلة المتاحة لا تحقق حصص الصعوبة المحددة.'});

  const formLabels = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي', 'ك', 'ل'];
  const baseSeed = Number(blueprint?.seed || 20261130);
  const assessmentId = blueprint?.id || `asm_${baseSeed}`;
  const version = blueprint?.version || '1.0';
  const capacity = Math.max(1, Math.min(60, Number(blueprint?.bubbleSheetCapacity || 60)));

  const forms = [];
  for (let f = 0; f < count; f++) {
    const formCode = `FORM-${formLabels[f] || (f + 1)}`;
    const orderedQs = f === 0 ? [...selected] : shuffleWithinSections(selected, baseSeed + (f * 7919));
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
      const bubbleEligible = optionBased && single && OMR_TYPES.has(q.type) && OMR_FORM_CODES.includes(formLabels[f]) && shuffledOpts.length <= OMR_OPTION_LETTERS.length;
      const bubbleSlot = bubbleEligible && bubbleCounter < capacity ? ++bubbleCounter : null;
      const snapshot = JSON.parse(JSON.stringify(q));
      if (COMPOSITE_TYPES.includes(q.type)) {
        snapshot.subQuestions = snapshot.subQuestions.map(raw => {
          const child = validateQuestionRecord({...raw, type: raw.type || 'mcq'}, {nested:true}).normalized;
          if (OPTION_TYPES.includes(child.type)) {
            const ids = resolveKeyOptionIds(child, child.options);
            child.answerKey = child.type === 'multi_select' ? ids : ids[0];
          }
          return child;
        });
        snapshot.answerKey = Object.fromEntries(snapshot.subQuestions.map(sub => [sub.id, sub.answerKey]));
      }
      return {
        // Preserve type-specific structure (subquestions, numeric tolerance, audio,
        // maps, paths, rubrics and provenance). Forms must be independent snapshots;
        // only placement and option/key projections below are authoritative overrides.
        ...snapshot,
        slot: qIdx + 1,
        bubbleSlot,
        questionId: q.id,
        questionVersion: q.version || '1.0',
        type: q.type,
        stem: q.stem,
        points: Number(q.points ?? 1),
        options: shuffledOpts,
        optionBased,
        correctOptionId: single ? shuffledOpts[correctIdx[0]].id : null,
        correctIndex: single ? correctIdx[0] : null,
        correctIndices: optionBased ? correctIdx : null,
        ...(Object.hasOwn(q, 'c') && optionBased ? {c: single ? correctIdx[0] : null} : {}),
        ...(Object.hasOwn(q, 'correct') && optionBased ? {correct: single ? correctIdx[0] : null} : {}),
        ...(Object.hasOwn(q, 'key') && optionBased ? {key: single ? correctIdx[0] : null} : {}),
        correctOptionIds: optionBased ? correctIdx.map(i => shuffledOpts[i].id) : null,
        correctOptionText: optionBased ? correctIdx.map(i => shuffledOpts[i].text) : null,
        correctSlotLetter: optionBased
          ? (single ? OPTION_LETTERS_AR[correctIdx[0]] ?? String(correctIdx[0] + 1) : correctIdx.map(i => OPTION_LETTERS_AR[i] ?? String(i + 1)))
          : snapshot.answerKey,
        answerKey: optionBased ? (single ? shuffledOpts[correctIdx[0]].id : shuffledOpts.length && Array.isArray(q.answerKey) ? correctIdx.map(i => shuffledOpts[i].id) : snapshot.answerKey) : snapshot.answerKey,
      };
    });

    const bubbleItems = formItems.filter(i => i.bubbleSlot !== null);
    const bubbleEligibleCount = OMR_FORM_CODES.includes(formLabels[f]) ? formItems.filter(i => OMR_TYPES.has(i.type) && i.optionBased && i.correctOptionId !== null && i.options.length <= OMR_OPTION_LETTERS.length).length : 0;
    forms.push({
      formId: `${assessmentId}_${formCode}_v${version}`,
      formCode,
      labelAr: `النموذج (${formLabels[f] || (f + 1)})`,
      assessmentId,
      version,
      fixedOrder: true,
      statisticalEquivalenceClaim: false,
      equivalenceNoteAr: 'النماذج ناتجة عن خلط مضبوط لمعرفات أسئلة وخيارات ثابتة؛ لا يُدّعى تكافؤ إحصائي دون معايرة ميدانية.',
      totalPoints: Math.round(formItems.reduce((s, item) => s + Math.round(item.points * 100), 0)) / 100,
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
        ? `${formItems.length - bubbleItems.length} من الأسئلة خارج سعة الشريط أو حدود النموذج والخيارات المتاحة، وتُصحّح رقميًا أو يدويًا.`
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
    ...(plan ? {questionPlan: plan, planCheck, complete: planCheck.complete, rejectedPoolItems} : {}),
    formCount: forms.length,
    forms,
  };
}
