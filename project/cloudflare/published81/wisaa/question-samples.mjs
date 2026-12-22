// Original sample items for Wisa'a (وِساع).
// - QUESTION_TYPE_SAMPLES: exactly one sample per QUESTION_TYPES id (25), used to prove end-to-end support
//   (validation → grading → multi-form → docx export) in scripts/check-wisaa-question-types.mjs.
// - TRACK_DRAFT_SAMPLES: at most 6 per mandatory parity track (STEP, professional-license general-educational,
//   qudrat, tahsili).
// HONESTY RULES: every item here is an ORIGINAL draft written for the platform with AI assistance
// (sourceType 'ai_generated_draft', reviewStatus 'draft_needs_sme'). None is an official exam item, none has been
// reviewed by a human subject-matter expert, and NONE may be counted in any track's itemCount.
// All images are small inline SVGs authored for this file (no third-party artwork).

import { QUESTION_TYPES } from './content-engine.mjs';

const svg = body => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80">${body}</svg>`)}`;

const DRAFT = Object.freeze({
  sourceType: 'ai_generated_draft',
  sourceRef: 'wisaa-original-sample-20261201',
  license: 'platform_owned_original',
  reviewStatus: 'draft_needs_sme',
  semester: null,
  semesterStatus: 'unknown',
  semesterTag: 'semester:unknown',
  version: '1.0',
  countsTowardTrackItems: false,
});

const IMG = {
  sun: svg('<circle cx="60" cy="40" r="18" fill="#F59E0B"/><g stroke="#F59E0B" stroke-width="4"><line x1="60" y1="6" x2="60" y2="16"/><line x1="60" y1="64" x2="60" y2="74"/><line x1="26" y1="40" x2="36" y2="40"/><line x1="84" y1="40" x2="94" y2="40"/></g>'),
  tree: svg('<rect x="55" y="45" width="10" height="28" fill="#92400E"/><circle cx="60" cy="32" r="22" fill="#16A34A"/>'),
  fish: svg('<ellipse cx="55" cy="40" rx="28" ry="15" fill="#0EA5E9"/><polygon points="83,40 100,27 100,53" fill="#0EA5E9"/><circle cx="42" cy="36" r="3" fill="#0F172A"/>'),
  clock3: svg('<circle cx="60" cy="40" r="32" fill="#fff" stroke="#0F172A" stroke-width="3"/><line x1="60" y1="40" x2="60" y2="16" stroke="#0F172A" stroke-width="3"/><line x1="60" y1="40" x2="80" y2="40" stroke="#0F172A" stroke-width="4"/><text x="56" y="18" font-size="8">12</text><text x="86" y="43" font-size="8">3</text>'),
  plant: svg('<rect x="58" y="30" width="4" height="30" fill="#16A34A"/><circle cx="60" cy="22" r="9" fill="#EC4899"/><path d="M52 64 L60 58 L68 64 M56 70 L60 62 L64 70" stroke="#92400E" fill="none" stroke-width="2"/><text x="78" y="25" font-size="10">A</text><text x="70" y="45" font-size="10">B</text><text x="74" y="72" font-size="10">C</text>'),
  sevenDots: svg([20, 45, 70, 95, 32, 57, 82].map((x, i) => `<circle cx="${x}" cy="${i < 4 ? 25 : 55}" r="9" fill="#059669"/>`).join('')),
  grid8: svg(Array.from({ length: 8 }, (_, i) => `<rect x="${8 + (i % 4) * 27}" y="${10 + Math.floor(i / 4) * 32}" width="24" height="28" fill="#fff" stroke="#0F172A"/><text x="${14 + (i % 4) * 27}" y="${28 + Math.floor(i / 4) * 32}" font-size="9">c${i + 1}</text>`).join('')),
  seed: svg('<ellipse cx="60" cy="60" rx="10" ry="6" fill="#92400E"/><rect x="0" y="66" width="120" height="14" fill="#A16207"/>'),
  sprout: svg('<rect x="0" y="66" width="120" height="14" fill="#A16207"/><path d="M60 66 V50 M60 54 q-8 -6 -12 0 M60 52 q8 -6 12 0" stroke="#16A34A" stroke-width="3" fill="none"/>'),
  smallPlant: svg('<rect x="0" y="66" width="120" height="14" fill="#A16207"/><rect x="58" y="30" width="4" height="36" fill="#16A34A"/><ellipse cx="48" cy="44" rx="10" ry="5" fill="#16A34A"/><ellipse cx="72" cy="38" rx="10" ry="5" fill="#16A34A"/>'),
  flower: svg('<rect x="0" y="66" width="120" height="14" fill="#A16207"/><rect x="58" y="24" width="4" height="42" fill="#16A34A"/><circle cx="60" cy="20" r="10" fill="#EC4899"/><circle cx="60" cy="20" r="4" fill="#F59E0B"/>'),
};

const media = (src, alt) => ({ type: 'image', src, alt });

const RAW_TYPE_SAMPLES = [
  {
    ...DRAFT, id: 'smp-mcq', type: 'mcq', trackId: 'general-ed', subject: 'الرياضيات', grade: 'الثالث الابتدائي', skillId: 'multiplication-facts',
    stem: 'ما ناتج 7 × 8؟', options: [{ id: 'opt_1', text: '54' }, { id: 'opt_2', text: '56' }, { id: 'opt_3', text: '63' }, { id: 'opt_4', text: '64' }],
    answerKey: 'opt_2', explanation: '7 × 8 = 56؛ لأن 7 × 4 = 28 ثم 28 × 2 = 56.',
    sampleCorrectResponse: 'opt_2', sampleWrongResponse: 'opt_1',
    expected: { correct: { status: 'graded', earnedPoints: 1 }, wrong: { status: 'graded', earnedPoints: 0 } },
  },
  {
    ...DRAFT, id: 'smp-true-false', type: 'true_false', trackId: 'general-ed', subject: 'العلوم', grade: 'السادس الابتدائي', skillId: 'states-of-matter',
    stem: 'يغلي الماء النقي عند 100 درجة مئوية عند مستوى سطح البحر.', options: [{ id: 'opt_1', text: 'صواب' }, { id: 'opt_2', text: 'خطأ' }],
    answerKey: 'opt_1', explanation: 'درجة غليان الماء النقي تحت الضغط الجوي المعتاد (مستوى سطح البحر) هي 100 °س.',
    sampleCorrectResponse: 'opt_1', sampleWrongResponse: 'opt_2',
    expected: { correct: { status: 'graded', earnedPoints: 1 }, wrong: { status: 'graded', earnedPoints: 0 } },
  },
  {
    ...DRAFT, id: 'smp-fill-blank', type: 'fill_blank', trackId: 'general-ed', subject: 'الدراسات الاجتماعية', grade: 'الرابع الابتدائي', skillId: 'saudi-geography',
    stem: 'أكمل الفراغ: عاصمة المملكة العربية السعودية هي ________.', answerKey: 'الرياض', acceptedAnswers: ['الرياض'],
    explanation: 'الرياض هي عاصمة المملكة العربية السعودية.',
    sampleCorrectResponse: ' الرياض ', sampleWrongResponse: 'جدة',
    expected: { correct: { status: 'graded', earnedPoints: 1 }, wrong: { status: 'graded', earnedPoints: 0 } },
  },
  {
    ...DRAFT, id: 'smp-matching', type: 'matching', trackId: 'general-ed', subject: 'العلوم', grade: 'الثالث الابتدائي', skillId: 'animal-products', points: 3,
    stem: 'صِل كل كائن حي بما نحصل عليه منه.',
    items: [{ id: 'm1', text: 'النحل' }, { id: 'm2', text: 'البقرة' }, { id: 'm3', text: 'دودة القز' }],
    targets: [{ id: 't1', text: 'الحرير' }, { id: 't2', text: 'العسل' }, { id: 't3', text: 'الحليب' }],
    answerKey: { m1: 't2', m2: 't3', m3: 't1' }, explanation: 'النحل ← العسل، البقرة ← الحليب، دودة القز ← الحرير.',
    sampleCorrectResponse: { m1: 't2', m2: 't3', m3: 't1' }, sampleWrongResponse: { m1: 't2', m2: 't1', m3: 't3' },
    expected: { correct: { status: 'graded', earnedPoints: 3 }, wrong: { status: 'graded', earnedPoints: 0 } },
    partialCreditCheck: { policy: { partialCredit: true }, response: { m1: 't2', m2: 't1', m3: 't3' }, earnedPoints: 1 },
  },
  {
    ...DRAFT, id: 'smp-classification', type: 'classification', trackId: 'general-ed', subject: 'لغتي', grade: 'الرابع الابتدائي', skillId: 'word-classes', points: 2,
    stem: 'صنّف كل كلمة إلى: اسم، فعل، حرف.',
    items: [{ id: 'c1', text: 'كتاب' }, { id: 'c2', text: 'يكتبُ' }, { id: 'c3', text: 'في' }, { id: 'c4', text: 'قلم' }],
    targets: [{ id: 'noun', text: 'اسم' }, { id: 'verb', text: 'فعل' }, { id: 'particle', text: 'حرف' }],
    answerKey: { c1: 'noun', c2: 'verb', c3: 'particle', c4: 'noun' }, explanation: 'كتاب وقلم اسمان، يكتبُ فعل مضارع، في حرف جر.',
    sampleCorrectResponse: { c1: 'noun', c2: 'verb', c3: 'particle', c4: 'noun' }, sampleWrongResponse: { c1: 'noun', c2: 'noun', c3: 'particle', c4: 'verb' },
    expected: { correct: { status: 'graded', earnedPoints: 2 }, wrong: { status: 'graded', earnedPoints: 0 } },
  },
  {
    ...DRAFT, id: 'smp-word-order', type: 'word_order', trackId: 'general-ed', subject: 'اللغة الإنجليزية', grade: 'الخامس الابتدائي', skillId: 'simple-present-word-order',
    stem: 'رتّب الكلمات لتكوين جملة إنجليزية صحيحة: book / She / a / reads', items: ['book', 'She', 'a', 'reads'],
    answerKey: ['She', 'reads', 'a', 'book'], explanation: 'ترتيب الجملة الخبرية: الفاعل ثم الفعل ثم المفعول: She reads a book.',
    sampleCorrectResponse: ['She', 'reads', 'a', 'book'], sampleWrongResponse: ['She', 'a', 'reads', 'book'],
    expected: { correct: { status: 'graded', earnedPoints: 1 }, wrong: { status: 'graded', earnedPoints: 0 } },
  },
  {
    ...DRAFT, id: 'smp-reading', type: 'reading_comprehension', trackId: 'general-ed', subject: 'لغتي', grade: 'الخامس الابتدائي', skillId: 'reading-main-idea',
    stem: 'اقرأ النص ثم أجب عن الأسئلة.',
    passage: 'قرر طلاب الصف الخامس زراعة حديقة صغيرة خلف المدرسة. قسّموا العمل بينهم: فريق يسقي النباتات صباحًا، وفريق ينزع الأعشاب الضارة، وفريق يسجل طول النباتات كل أسبوع. وبعد شهرين امتلأت الحديقة بالطماطم والنعناع، فقدّم الطلاب جزءًا من المحصول لمقصف المدرسة.',
    subQuestions: [
      { id: 'r1', type: 'mcq', stem: 'ما الفكرة الرئيسة للنص؟', options: [{ id: 'opt_1', text: 'تعاون الطلاب في إنشاء حديقة المدرسة ورعايتها' }, { id: 'opt_2', text: 'طريقة طبخ الطماطم' }, { id: 'opt_3', text: 'أنواع الأعشاب الضارة' }, { id: 'opt_4', text: 'مواعيد مقصف المدرسة' }], answerKey: 'opt_1', points: 1 },
      { id: 'r2', type: 'mcq', stem: 'كم استغرق نمو المحصول بحسب النص؟', options: [{ id: 'opt_1', text: 'أسبوعًا واحدًا' }, { id: 'opt_2', text: 'شهرين' }, { id: 'opt_3', text: 'سنة' }, { id: 'opt_4', text: 'لم يذكر النص ذلك' }], answerKey: 'opt_2', points: 1 },
    ],
    answerKey: { r1: 'opt_1', r2: 'opt_2' }, explanation: 'يدور النص حول تعاون الطلاب، ويذكر صراحة «وبعد شهرين».',
    sampleCorrectResponse: { r1: 'opt_1', r2: 'opt_2' }, sampleWrongResponse: { r1: 'opt_1', r2: 'opt_3' },
    expected: { correct: { status: 'graded', earnedPoints: 2 }, wrong: { status: 'graded', earnedPoints: 1 } },
  },
  {
    ...DRAFT, id: 'smp-listening', type: 'listening', trackId: 'general-ed', subject: 'اللغة الإنجليزية', grade: 'الأول المتوسط', skillId: 'listening-specific-information',
    stem: 'استمع إلى المقطع ثم أجب عن السؤالين.',
    audio: { ttsText: 'Good morning, students. The school library opens at nine o\'clock and closes at four. Please return your books by Thursday.', lang: 'en-US', note: 'نص أصلي يُقرأ بمحرك تحويل النص إلى كلام؛ لا يوجد تسجيل بشري.' },
    subQuestions: [
      { id: 'l1', type: 'mcq', stem: 'When does the library open?', options: [{ id: 'opt_1', text: 'At eight o\'clock' }, { id: 'opt_2', text: 'At nine o\'clock' }, { id: 'opt_3', text: 'At four o\'clock' }], answerKey: 'opt_2', points: 1 },
      { id: 'l2', type: 'short_answer', stem: 'By which day should books be returned?', answerKey: 'Thursday', acceptedAnswers: ['Thursday', 'thursday', 'on Thursday', 'by Thursday'], points: 1 },
    ],
    answerKey: { l1: 'opt_2', l2: 'Thursday' }, explanation: 'المقطع يذكر: opens at nine o\'clock و return your books by Thursday.',
    sampleCorrectResponse: { l1: 'opt_2', l2: 'Thursday' }, sampleWrongResponse: { l1: 'opt_3', l2: 'Friday' },
    expected: { correct: { status: 'graded', earnedPoints: 2 }, wrong: { status: 'graded', earnedPoints: 0 } },
  },
  {
    ...DRAFT, id: 'smp-essay', type: 'essay', trackId: 'general-ed', subject: 'لغتي', grade: 'الثالث المتوسط', skillId: 'argumentative-writing', points: 10,
    stem: 'اكتب مقالًا قصيرًا (80–120 كلمة) تبيّن فيه أهمية القراءة اليومية للطالب، مع ذكر دليلين.',
    rubric: [
      { criterion: 'الفكرة والحجة', max: 4, descriptor: 'رأي واضح مدعوم بدليلين مناسبين.' },
      { criterion: 'التنظيم', max: 3, descriptor: 'مقدمة وعرض وخاتمة مترابطة.' },
      { criterion: 'سلامة اللغة', max: 3, descriptor: 'إملاء ونحو وعلامات ترقيم سليمة.' },
    ],
    answerKey: null, explanation: 'يُصحَّح يدويًا وفق سلم التقدير.',
    sampleCorrectResponse: 'القراءة اليومية غذاء للعقل؛ فهي توسّع المفردات وتقوّي الفهم... (نص نموذجي)', sampleWrongResponse: 'لا أعرف.',
    expected: { correct: { status: 'pending_manual_rubric', earnedPoints: null }, wrong: { status: 'pending_manual_rubric', earnedPoints: null } },
  },
  {
    ...DRAFT, id: 'smp-guided-writing', type: 'guided_writing', trackId: 'general-ed', subject: 'لغتي', grade: 'السادس الابتدائي', skillId: 'invitation-letter', points: 6,
    stem: 'اكتب رسالة تدعو فيها صديقك إلى حضور معرض العلوم المدرسي، متضمنةً: التحية، الموعد، المكان، والخاتمة.',
    rubric: [
      { criterion: 'اكتمال العناصر', max: 3, descriptor: 'تتضمن التحية والموعد والمكان والخاتمة.' },
      { criterion: 'ملاءمة الأسلوب', max: 2, descriptor: 'أسلوب ودي مناسب للدعوة.' },
      { criterion: 'سلامة اللغة', max: 1, descriptor: 'أخطاء قليلة لا تعيق الفهم.' },
    ],
    answerKey: null, explanation: 'يُصحَّح يدويًا وفق المعايير.',
    sampleCorrectResponse: 'عزيزي خالد، السلام عليكم... يسعدني دعوتك لمعرض العلوم يوم الأحد الساعة التاسعة في صالة المدرسة... مع خالص التحية.', sampleWrongResponse: 'معرض.',
    expected: { correct: { status: 'pending_manual_rubric', earnedPoints: null }, wrong: { status: 'pending_manual_rubric', earnedPoints: null } },
  },
  {
    ...DRAFT, id: 'smp-branching', type: 'branching_story', trackId: 'general-ed', subject: 'المهارات الحياتية', grade: 'الرابع الابتدائي', skillId: 'honesty-decision', points: 2,
    stem: 'وجدتَ محفظة في ساحة المدرسة. اختر تصرفاتك حتى نهاية القصة.',
    startNode: 'start',
    nodes: {
      start: { text: 'وجدتَ محفظة فيها نقود وبطاقة باسم طالب.', choices: [{ label: 'أسلّمها للمعلم المناوب', next: 'teacher' }, { label: 'أسأل زملائي أولًا', next: 'ask' }, { label: 'أحتفظ بها', next: 'keep' }] },
      ask: { text: 'لم يعرف زملاؤك صاحبها.', choices: [{ label: 'أسلّمها للمعلم المناوب', next: 'teacher2' }, { label: 'أتركها حيث وجدتها', next: 'leave' }] },
      teacher: { text: 'أعاد المعلم المحفظة لصاحبها.', terminal: true, outcome: 'success' },
      teacher2: { text: 'وصلت المحفظة لصاحبها بعد سؤال الزملاء.', terminal: true, outcome: 'success' },
      keep: { text: 'بقي صاحب المحفظة قلقًا ولم يجدها.', terminal: true, outcome: 'unacceptable' },
      leave: { text: 'قد تضيع المحفظة أو يأخذها غير صاحبها.', terminal: true, outcome: 'unacceptable' },
    },
    answerKey: ['teacher', 'teacher2'], explanation: 'المسارات المقبولة تنتهي بتسليم المحفظة لجهة مسؤولة.',
    sampleCorrectResponse: ['start', 'ask', 'teacher2'], sampleWrongResponse: ['start', 'keep'],
    expected: { correct: { status: 'graded', earnedPoints: 2 }, wrong: { status: 'graded', earnedPoints: 0 } },
  },
  {
    ...DRAFT, id: 'smp-word-image', type: 'word_image_match', trackId: 'foundational', subject: 'لغتي', grade: 'الأول الابتدائي', skillId: 'word-picture-recognition', points: 3,
    stem: 'صِل كل صورة بالكلمة المناسبة.',
    items: [
      { id: 'img_sun', media: media(IMG.sun, 'رسم توضيحي للعنصر الأول للمطابقة') },
      { id: 'img_tree', media: media(IMG.tree, 'رسم توضيحي للعنصر الثاني للمطابقة') },
      { id: 'img_fish', media: media(IMG.fish, 'رسم توضيحي للعنصر الثالث للمطابقة') },
    ],
    targets: [{ id: 'w_tree', text: 'شجرة' }, { id: 'w_fish', text: 'سمكة' }, { id: 'w_sun', text: 'شمس' }],
    answerKey: { img_sun: 'w_sun', img_tree: 'w_tree', img_fish: 'w_fish' }, explanation: 'شمس، شجرة، سمكة.',
    sampleCorrectResponse: { img_sun: 'w_sun', img_tree: 'w_tree', img_fish: 'w_fish' }, sampleWrongResponse: { img_sun: 'w_tree', img_tree: 'w_sun', img_fish: 'w_fish' },
    expected: { correct: { status: 'graded', earnedPoints: 3 }, wrong: { status: 'graded', earnedPoints: 0 } },
  },
  {
    ...DRAFT, id: 'smp-image-completion', type: 'image_completion', trackId: 'general-ed', subject: 'الرياضيات', grade: 'الثاني الابتدائي', skillId: 'reading-clock',
    stem: 'انظر إلى الساعة ثم أكمل: الساعة الآن ________ تمامًا.', media: media(IMG.clock3, 'ساعة عقارب توضيحية لقراءة الوقت'),
    answerKey: 'الثالثة', acceptedAnswers: ['الثالثة', '3', '٣', '3:00'], explanation: 'العقرب القصير على 3 والطويل على 12، إذن الساعة الثالثة تمامًا.',
    sampleCorrectResponse: '٣', sampleWrongResponse: 'الثانية عشرة',
    expected: { correct: { status: 'graded', earnedPoints: 1 }, wrong: { status: 'graded', earnedPoints: 0 } },
  },
  {
    ...DRAFT, id: 'smp-missing-letter', type: 'missing_letter', trackId: 'foundational', subject: 'لغتي', grade: 'الأول الابتدائي', skillId: 'letter-position',
    stem: 'اختر الحرف الناقص: سـ ـكة (حيوان يعيش في الماء)', options: [{ id: 'opt_1', text: 'م' }, { id: 'opt_2', text: 'ن' }, { id: 'opt_3', text: 'ل' }], answerKey: 'opt_1',
    explanation: 'الكلمة «سمكة»؛ الحرف الناقص هو الميم.',
    sampleCorrectResponse: 'م', sampleWrongResponse: 'ن',
    expected: { correct: { status: 'graded', earnedPoints: 1 }, wrong: { status: 'graded', earnedPoints: 0 } },
  },
  {
    ...DRAFT, id: 'smp-image-labeling', type: 'image_labeling', trackId: 'general-ed', subject: 'العلوم', grade: 'الثالث الابتدائي', skillId: 'plant-parts', points: 3,
    stem: 'اكتب اسم الجزء المشار إليه بكل حرف في رسم النبتة.', media: media(IMG.plant, 'رسم توضيحي لنبتة مشار فيها إلى ثلاثة أجزاء بالأحرف A وB وC'),
    targets: [{ id: 'A' }, { id: 'B' }, { id: 'C' }], labelBank: ['الزهرة', 'الساق', 'الجذر', 'الورقة'],
    answerKey: { A: 'الزهرة', B: 'الساق', C: 'الجذر' }, explanation: 'A الزهرة، B الساق، C الجذر.',
    sampleCorrectResponse: { A: 'الزهرة', B: 'الساق', C: 'الجذر' }, sampleWrongResponse: { A: 'الزهرة', B: 'الجذر', C: 'الساق' },
    expected: { correct: { status: 'graded', earnedPoints: 3 }, wrong: { status: 'graded', earnedPoints: 0 } },
  },
  {
    ...DRAFT, id: 'smp-counting', type: 'counting', trackId: 'foundational', subject: 'الرياضيات', grade: 'الأول الابتدائي', skillId: 'count-to-10',
    stem: 'كم دائرة في الصورة؟', media: media(IMG.sevenDots, 'مجموعة دوائر خضراء مرتبة في صفين للعدّ'),
    answerKey: 7, explanation: '4 + 3 = 7 دوائر.',
    sampleCorrectResponse: '٧', sampleWrongResponse: '6',
    expected: { correct: { status: 'graded', earnedPoints: 1 }, wrong: { status: 'graded', earnedPoints: 0 } },
  },
  {
    ...DRAFT, id: 'smp-color-quantity', type: 'color_quantity', trackId: 'foundational', subject: 'الرياضيات', grade: 'الأول الابتدائي', skillId: 'represent-quantity',
    stem: 'لوّن 3 مربعات فقط من المربعات الثمانية.', media: media(IMG.grid8, 'شبكة من ثمانية مربعات فارغة مرقمة من c1 إلى c8'),
    cells: ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8'], answerKey: 3, explanation: 'المطلوب تلوين أي ثلاثة مربعات.',
    sampleCorrectResponse: ['c1', 'c4', 'c6'], sampleWrongResponse: ['c1', 'c2'],
    expected: { correct: { status: 'graded', earnedPoints: 1 }, wrong: { status: 'graded', earnedPoints: 0 } },
  },
  {
    ...DRAFT, id: 'smp-image-sequence', type: 'image_sequence', trackId: 'foundational', subject: 'العلوم', grade: 'الثاني الابتدائي', skillId: 'plant-life-cycle',
    stem: 'رتّب الصور حسب مراحل نمو النبتة من الأولى إلى الأخيرة.',
    items: [
      { id: 's_flower', media: media(IMG.flower, 'نبتة طويلة في أعلاها زهرة وردية') },
      { id: 's_seed', media: media(IMG.seed, 'بذرة بنية فوق التربة') },
      { id: 's_plant', media: media(IMG.smallPlant, 'نبتة صغيرة لها ساق وورقتان') },
      { id: 's_sprout', media: media(IMG.sprout, 'برعم صغير يخرج من التربة') },
    ],
    answerKey: ['s_seed', 's_sprout', 's_plant', 's_flower'], explanation: 'بذرة ← إنبات ← نبتة صغيرة ← إزهار.',
    sampleCorrectResponse: ['s_seed', 's_sprout', 's_plant', 's_flower'], sampleWrongResponse: ['s_seed', 's_plant', 's_sprout', 's_flower'],
    expected: { correct: { status: 'graded', earnedPoints: 1 }, wrong: { status: 'graded', earnedPoints: 0 } },
    partialCreditCheck: { policy: { adjacentPairCredit: true }, response: ['s_seed', 's_sprout', 's_flower', 's_plant'], earnedPoints: 0.33 },
  },
  {
    ...DRAFT, id: 'smp-letter-tracing', type: 'letter_tracing', trackId: 'foundational', subject: 'لغتي', grade: 'الأول الابتدائي', skillId: 'letter-ba-formation',
    stem: 'تتبّع حرف الباء على الخط المنقط ثلاث مرات.', letter: 'ب', strokeHint: 'ابدأ من اليمين بخط أفقي منحنٍ قليلًا إلى اليسار، ثم ضع النقطة أسفل منتصف الحرف.',
    answerKey: null, explanation: 'يتحقق المعلم من اتجاه الكتابة من اليمين إلى اليسار وموضع النقطة.',
    sampleCorrectResponse: { strokes: 1, dotPlaced: 'below', direction: 'rtl' }, sampleWrongResponse: { strokes: 1, dotPlaced: 'above', direction: 'ltr' },
    expected: { correct: { status: 'pending_teacher_check', earnedPoints: null }, wrong: { status: 'pending_teacher_check', earnedPoints: null } },
  },
  {
    ...DRAFT, id: 'smp-harakat', type: 'harakat_practice', trackId: 'foundational', subject: 'لغتي', grade: 'الثاني الابتدائي', skillId: 'final-vowel-mark',
    stem: 'ما الحركة الصحيحة على آخر كلمة «الولد» في جملة: جاءَ الولد؟',
    options: [{ id: 'opt_1', text: 'الفتحة' }, { id: 'opt_2', text: 'الضمة' }, { id: 'opt_3', text: 'الكسرة' }, { id: 'opt_4', text: 'السكون' }],
    answerKey: 'opt_2', explanation: '«الولدُ» فاعل مرفوع وعلامة رفعه الضمة.',
    sampleCorrectResponse: 'الضمة', sampleWrongResponse: 'opt_1',
    expected: { correct: { status: 'graded', earnedPoints: 1 }, wrong: { status: 'graded', earnedPoints: 0 } },
  },
  {
    ...DRAFT, id: 'smp-sentence-order', type: 'sentence_order', trackId: 'general-ed', subject: 'لغتي', grade: 'الثالث الابتدائي', skillId: 'story-sequence',
    stem: 'رتّب الجمل لتكوّن قصة مترابطة.',
    items: [{ id: 'j3', text: 'ثم وضعها في أصيص قرب النافذة.' }, { id: 'j1', text: 'اشترى سعد بذور ريحان.' }, { id: 'j4', text: 'وبعد أسبوعين ظهرت أوراق خضراء.' }, { id: 'j2', text: 'زرع البذور في تربة رطبة.' }],
    answerKey: ['j1', 'j2', 'j3', 'j4'], explanation: 'شراء ← زراعة ← وضع الأصيص ← ظهور الأوراق.',
    sampleCorrectResponse: ['j1', 'j2', 'j3', 'j4'], sampleWrongResponse: ['j2', 'j1', 'j3', 'j4'],
    expected: { correct: { status: 'graded', earnedPoints: 1 }, wrong: { status: 'graded', earnedPoints: 0 } },
  },
  {
    ...DRAFT, id: 'smp-rewrite', type: 'rewrite', trackId: 'general-ed', subject: 'لغتي', grade: 'الخامس الابتدائي', skillId: 'plural-transformation', points: 3,
    stem: 'أعد كتابة الجملة بصيغة جمع المذكر السالم مع ضبط الكلمات: الطالبُ مجتهدٌ.',
    rubric: [
      { criterion: 'صحة التحويل', max: 2, descriptor: 'تحويل المبتدأ والخبر كليهما إلى جمع المذكر السالم مع المطابقة: «الطالبون مجتهدون».' },
      { criterion: 'الضبط والإملاء', max: 1, descriptor: 'ضبط الإعراب وكتابة سليمة.' },
    ],
    answerKey: null, modelAnswer: 'الطالبون مجتهدون.', explanation: 'يُصحَّح يدويًا لأن الصياغات المقبولة متعددة.',
    sampleCorrectResponse: 'الطالبون مجتهدون.', sampleWrongResponse: 'الطالب مجتهدون.',
    expected: { correct: { status: 'pending_manual_rubric', earnedPoints: null }, wrong: { status: 'pending_manual_rubric', earnedPoints: null } },
  },
  {
    ...DRAFT, id: 'smp-multi-select', type: 'multi_select', trackId: 'general-ed', subject: 'الرياضيات', grade: 'السادس الابتدائي', skillId: 'prime-numbers', points: 3,
    stem: 'اختر جميع الأعداد الأولية.', options: [{ id: 'opt_1', text: '2' }, { id: 'opt_2', text: '4' }, { id: 'opt_3', text: '5' }, { id: 'opt_4', text: '9' }, { id: 'opt_5', text: '11' }],
    answerKey: ['opt_1', 'opt_3', 'opt_5'], explanation: '2 و5 و11 أعداد أولية؛ 4 = 2×2 و9 = 3×3.',
    sampleCorrectResponse: ['opt_1', 'opt_3', 'opt_5'], sampleWrongResponse: ['opt_1', 'opt_2'],
    expected: { correct: { status: 'graded', earnedPoints: 3 }, wrong: { status: 'graded', earnedPoints: 0 } },
  },
  {
    ...DRAFT, id: 'smp-numeric', type: 'numeric', trackId: 'general-ed', subject: 'الرياضيات', grade: 'الخامس الابتدائي', skillId: 'length-unit-conversion',
    stem: 'قطعة قماش طولها 2.5 م، قُصّ منها 80 سم. كم سنتيمترًا بقي؟ (اكتب العدد ثم الوحدة: سم)', answerKey: 170, unit: 'سم', tolerance: 0,
    explanation: '2.5 م = 250 سم، و250 − 80 = 170 سم.',
    sampleCorrectResponse: '١٧٠ سم', sampleWrongResponse: '180 سم',
    expected: { correct: { status: 'graded', earnedPoints: 1 }, wrong: { status: 'graded', earnedPoints: 0 } },
  },
  {
    ...DRAFT, id: 'smp-short-answer', type: 'short_answer', trackId: 'general-ed', subject: 'العلوم', grade: 'السادس الابتدائي', skillId: 'photosynthesis',
    stem: 'ما اسم العملية التي تصنع بها النباتات الخضراء غذاءها باستعمال ضوء الشمس؟', answerKey: 'البناء الضوئي', acceptedAnswers: ['البناء الضوئي', 'التمثيل الضوئي'],
    explanation: 'تُسمى البناء الضوئي (ويُقال: التمثيل الضوئي).',
    sampleCorrectResponse: 'التمثيل الضوئي', sampleWrongResponse: 'التنفس',
    expected: { correct: { status: 'graded', earnedPoints: 1 }, wrong: { status: 'graded', earnedPoints: 0 } },
  },
];

// Each sample carries the type's Arabic name (nameAr) for learner/teacher UIs.
export const QUESTION_TYPE_SAMPLES = RAW_TYPE_SAMPLES.map(s => ({ ...s, nameAr: QUESTION_TYPES.find(t => t.id === s.type)?.nameAr || s.type }));

const mcq = (id, trackId, subject, skillId, stem, options, keyIndex, explanation, extra = {}) => ({
  ...DRAFT, id, type: 'mcq', trackId, subject, grade: extra.grade || 'غير محدد', skillId, stem,
  options: options.map((text, i) => ({ id: `opt_${i + 1}`, text })), answerKey: `opt_${keyIndex + 1}`, explanation, ...extra,
});

// At most 6 per mandatory parity track. Draft only — never counted as reviewed items.
export const TRACK_DRAFT_SAMPLES = {
  step: [
    mcq('drf-step-1', 'step', 'English', 'grammar-conditionals', 'Choose the correct word: If it ___ tomorrow, we will stay at home.', ['rains', 'rained', 'will rain', 'raining'], 0, 'First conditional: if + present simple, will + base verb.', { grade: 'STEP' }),
    mcq('drf-step-2', 'step', 'English', 'vocabulary-in-context', 'The word "reluctant" is closest in meaning to:', ['unwilling', 'excited', 'careful', 'famous'], 0, '"Reluctant" means not willing to do something.', { grade: 'STEP' }),
    {
      ...DRAFT, id: 'drf-step-3', type: 'reading_comprehension', trackId: 'step', subject: 'English', grade: 'STEP', skillId: 'reading-detail',
      stem: 'Read the passage and answer the questions.',
      passage: 'Many cities plant trees along their streets. Trees give shade, lower summer temperatures and help clean the air. However, young trees need regular watering during their first years, or many of them die.',
      subQuestions: [
        { id: 'a', type: 'mcq', stem: 'What is the passage mainly about?', options: [{ id: 'opt_1', text: 'The benefits and needs of street trees' }, { id: 'opt_2', text: 'How to build roads' }, { id: 'opt_3', text: 'Why cities are hot in winter' }, { id: 'opt_4', text: 'The history of parks' }], answerKey: 'opt_1' },
        { id: 'b', type: 'mcq', stem: 'According to the passage, young trees need…', options: [{ id: 'opt_1', text: 'no care at all' }, { id: 'opt_2', text: 'regular watering' }, { id: 'opt_3', text: 'cold weather' }, { id: 'opt_4', text: 'to be cut every year' }], answerKey: 'opt_2' },
      ],
      answerKey: { a: 'opt_1', b: 'opt_2' }, explanation: 'Main idea in sentences 1–2; detail in the last sentence.',
    },
  ],
  'professional-license': [
    mcq('drf-pl-1', 'professional-license', 'التربوي العام', 'formative-assessment', 'أيّ مما يلي يُعدّ مثالًا على التقويم التكويني؟', ['اختبار نهائي في آخر الفصل الدراسي', 'بطاقة خروج قصيرة في نهاية الحصة يستعملها المعلم لتعديل تدريسه', 'شهادة إتمام المرحلة', 'اختبار قبول وظيفي'], 1, 'التقويم التكويني يحدث أثناء التعلم ويُستعمل لتحسين التدريس.', { grade: 'التربوي العام' }),
    mcq('drf-pl-2', 'professional-license', 'التربوي العام', 'blooms-revised', 'وفق تصنيف بلوم المعدّل، أيّ الأفعال الآتية يمثل أعلى مستوى معرفي؟', ['يتذكر', 'يفهم', 'يطبّق', 'يبتكر'], 3, 'الابتكار (الإبداع) أعلى مستويات تصنيف بلوم المعدّل.', { grade: 'التربوي العام' }),
    mcq('drf-pl-3', 'professional-license', 'التربوي العام', 'classroom-management', 'طالب يقاطع زملاءه باستمرار. ما الإجراء الأنسب أولًا وفق مبادئ الإدارة الصفية الإيجابية؟', ['إخراجه من الصف فورًا', 'تذكيره بقواعد الصف المتفق عليها والتحدث معه على انفراد', 'تجاهل السلوك طوال الفصل', 'خصم درجات من تحصيله الأكاديمي'], 1, 'يبدأ التدخل الإيجابي بالتذكير بالقواعد والحوار الفردي قبل الإجراءات الأشد.', { grade: 'التربوي العام' }),
  ],
  qudrat: [
    mcq('drf-qd-1', 'qudrat', 'كمي', 'ratio', 'نسبة الأولاد إلى البنات في صف 3 : 2، وعدد الطلاب 30. كم عدد البنات؟', ['10', '12', '15', '18'], 1, 'البنات = 30 × 2/5 = 12.', { grade: 'القدرات' }),
    mcq('drf-qd-2', 'qudrat', 'لفظي', 'analogy', 'قلم : كتابة', ['مقص : قص', 'كتاب : مكتبة', 'ورق : شجرة', 'حبر : لون'], 0, 'العلاقة: أداة ووظيفتها؛ المقص أداة القص.', { grade: 'القدرات' }),
    mcq('drf-qd-3', 'qudrat', 'كمي', 'quantitative-comparison', 'قارن بين: القيمة الأولى 0.5 × 0.5، والقيمة الثانية 0.5', ['القيمة الأولى أكبر', 'القيمة الثانية أكبر', 'القيمتان متساويتان', 'المعطيات غير كافية'], 1, '0.5 × 0.5 = 0.25 وهي أصغر من 0.5.', { grade: 'القدرات' }),
  ],
  tahsili: [
    mcq('drf-th-1', 'tahsili', 'الفيزياء', 'newtons-second-law', 'جسم كتلته 2 كجم يتسارع بمعدل 3 م/ث². ما مقدار القوة المحصلة المؤثرة فيه؟', ['1.5 نيوتن', '5 نيوتن', '6 نيوتن', '9 نيوتن'], 2, 'ق = ك × ت = 2 × 3 = 6 نيوتن.', { grade: 'التحصيلي' }),
    mcq('drf-th-2', 'tahsili', 'الكيمياء', 'atomic-number', 'ما عدد البروتونات في ذرة الكربون إذا كان عددها الذري 6؟', ['6', '8', '12', '14'], 0, 'العدد الذري يساوي عدد البروتونات.', { grade: 'التحصيلي' }),
    mcq('drf-th-3', 'tahsili', 'الأحياء', 'photosynthesis-site', 'أين تحدث عملية البناء الضوئي في الخلية النباتية؟', ['الميتوكوندريا', 'البلاستيدات الخضراء', 'النواة', 'الرايبوسومات'], 1, 'البلاستيدات الخضراء تحتوي الكلوروفيل وفيها يحدث البناء الضوئي.', { grade: 'التحصيلي' }),
  ],
};

export const SAMPLE_POLICY_NOTE_AR = 'جميع العينات أصلية ومسودة (draft_needs_sme) أُعدت بمساعدة الذكاء الاصطناعي، ولم يراجعها مختص بشري، ولا تُحتسب ضمن عدد أسئلة أي مسار.';
