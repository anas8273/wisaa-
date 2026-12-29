// Wisa'a Audio Studio: Audio Manifest, Honest Provenance Engine, Static Assets + R2 Serving & Human Voice Pack API.
// Pure Cloudflare Workers ESM — ZERO node:* imports, ZERO fabricated human recordings.
// Honest provenance tiers:
//   1. recorded_human   : Authentic verified human voice recording (local IndexedDB or uploaded R2/CDN)
//   2. studio_generated : Pre-rendered neural speech MP3 served via Workers Static Assets/R2 (explicitly NOT human)
//   3. studio_audio     : Backward-compatible alias for studio_generated MP3 files
//   4. device_fallback  : Browser Web Speech synthesis fallback on the learner's device (alias: tts_fallback)
import {
  ALPHABET_DATA,
  PHONICS_MINIMAL_PAIRS,
  CURRICULUM_BOOKS,
  AUDIO_TIER_POLICY_AR,
  wordAudioClipId,
  letterAudioClipId,
  phonemeAudioClipId,
} from './language-lab-data.mjs';

export const AUDIO_MANIFEST_VERSION = 1;
export const AUDIO_PACK_TYPE = 'wisaa_human_audio_pack';
export const CLIP_ID_RE = /^[a-z0-9][a-z0-9:_-]{1,95}$/i;
export const SAFE_REL_FILE_RE = /^(?:clips\/)?[a-z0-9][a-z0-9._-]{1,95}\.(?:webm|wav|mp3|ogg|m4a)$/i;
export const SAFE_AUDIO_PATH_RE = /^\/(?!\/)[a-z0-9/_.-]{2,180}\.(?:mp3|webm|wav|ogg|m4a)$/i;
export const ALLOWED_AUDIO_MIMES = Object.freeze([
  'audio/webm',
  'audio/webm;codecs=opus',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'audio/ogg;codecs=opus',
  'audio/mp4',
  'audio/aac',
]);

export const AUDIO_PROVENANCE = Object.freeze({
  recorded_human: Object.freeze({
    id: 'recorded_human',
    tier: 'recorded_human',
    labelAr: 'تسجيل بشري معتمد',
    shortAr: 'تسجيل بشري معتمد',
    tone: 'emerald',
    isRecorded: true,
    isHuman: true,
    descriptionAr: 'نطق مسجّل بصوت بشري حقيقي (محفوظ محليًا أو مرفوع على خادم الصوتيات).',
  }),
  studio_generated: Object.freeze({
    id: 'studio_generated',
    tier: 'studio_generated',
    labelAr: 'سرد صوتي مولّد مسبقًا (MP3 — غير بشري)',
    shortAr: 'سرد مولّد مسبقًا (MP3)',
    tone: 'sky',
    isRecorded: true,
    isHuman: false,
    descriptionAr: 'ملف صوتي حقيقي مولّد مسبقًا بجودة واضحة (ليس تسجيلًا بشريًا) يعمل بثبات في المتصفح دون الاعتماد على نطق الجهاز.',
  }),
  studio_audio: Object.freeze({
    id: 'studio_audio',
    tier: 'studio_audio',
    labelAr: 'تسجيل استوديو حقيقي (MP3)',
    shortAr: 'تسجيل استوديو (MP3)',
    tone: 'sky',
    isRecorded: true,
    isHuman: false,
    descriptionAr: 'ملف صوتي حقيقي بجودة استوديو يعمل دون الاعتماد على نطق المتصفح التلقائي.',
  }),
  device_fallback: Object.freeze({
    id: 'device_fallback',
    tier: 'device_fallback',
    labelAr: 'نطق الجهاز المؤقت (بديل عند غياب الملف الصوتي)',
    shortAr: 'نطق الجهاز (بديل مؤقت)',
    tone: 'amber',
    isRecorded: false,
    isHuman: false,
    descriptionAr: 'نطق تلقائي من المتصفح (Web Speech) كبديل مؤقت عند عدم توفر ملف صوتي مسجّل أو مولّد.',
  }),
  tts_fallback: Object.freeze({
    id: 'tts_fallback',
    tier: 'tts_fallback',
    labelAr: 'نطق تلقائي (بديل مؤقت لحين رفع تسجيل بشري)',
    shortAr: 'نطق تلقائي (بديل مؤقت)',
    tone: 'amber',
    isRecorded: false,
    isHuman: false,
    descriptionAr: 'نطق تلقائي من المتصفح (Web Speech) كبديل مؤقت لحين تسجيل صوت بشري أو رفع ملف صوتي.',
  }),
});

export const AUDIO_TIERS = Object.freeze([
  'recorded_human',
  'studio_generated',
  'studio_audio',
  'device_fallback',
  'tts_fallback',
]);

// Canonical STEP Listening clips coordinated with ws-step-listening-1 in pack-qiyas-national.mjs.
// Served from Workers Static Assets (/wisaa-audio/<clipId>.mp3) via /api/wisaa/audio/clip/<clipId>.mp3,
// honestly labeled `studio_generated` (pre-rendered English neural MP3 — NOT recorded_human),
// and automatically overridden if a verified human recording exists in IndexedDB or R2.
export const STEP_LISTENING_CLIPS = Object.freeze({
  'step-listen-1': Object.freeze({
    clipId: 'step-listen-1',
    modelId: 'ws-step-listening-1',
    category: 'step',
    title: 'Audio Clip 1 — Campus Library Notice',
    titleAr: 'المقطع الصوتي ١ — إعلان المكتبة الجامعية',
    scenarioAr: 'إعلان جامعي قصير',
    lang: 'en-US',
    durationSec: 16.2,
    maxReplaysExam: 2,
    transcript:
      'Attention, students. The main science library closes early today at 4:30 PM for air-conditioning repairs on the second floor. Study rooms reopen tomorrow at 8:00 AM. Books due today may be placed in the east-entrance drop box with no late fee.',
    audioUrl: '/api/wisaa/audio/clip/step-listen-1.mp3',
    mimeType: 'audio/mpeg',
    tier: 'studio_generated',
    voiceEngine: 'edge-tts (en-US-AndrewNeural)',
    recordedBy: null,
    verifiedAt: '2026-12-05',
  }),
  'step-listen-2': Object.freeze({
    clipId: 'step-listen-2',
    modelId: 'ws-step-listening-1',
    category: 'step',
    title: 'Audio Clip 2 — Academic Writing Workshop Update',
    titleAr: 'المقطع الصوتي ٢ — تحديث ورشة الكتابة الأكاديمية',
    scenarioAr: 'إشعار أكاديمي',
    lang: 'en-US',
    durationSec: 18.9,
    maxReplaysExam: 2,
    transcript:
      "Good morning. Due to high registration, Thursday's academic writing workshop has moved from Room 104 to the third-floor auditorium. Please bring a printed one-page draft of your introduction. Attendance is free, but seating is limited to sixty students.",
    audioUrl: '/api/wisaa/audio/clip/step-listen-2.mp3',
    mimeType: 'audio/mpeg',
    tier: 'studio_generated',
    voiceEngine: 'edge-tts (en-US-AriaNeural)',
    recordedBy: null,
    verifiedAt: '2026-12-05',
  }),
  'step-listen-3': Object.freeze({
    clipId: 'step-listen-3',
    modelId: 'ws-step-listening-1',
    category: 'step',
    title: 'Audio Clip 3 — Mini-Lecture: Desert Fog Harvesting',
    titleAr: 'المقطع الصوتي ٣ — محاضرة مصغّرة: حصاد الضباب الصحراوي',
    scenarioAr: 'محاضرة علمية قصيرة',
    lang: 'en-US',
    durationSec: 19.9,
    maxReplaysExam: 2,
    transcript:
      'In arid coastal regions, engineers gather fresh water using vertical mesh nets called fog collectors. When cool ocean mist drifts inland at dawn, tiny droplets cling to the nylon fibers and trickle down into storage tanks. Because the system relies on gravity and wind, it requires almost no electricity.',
    audioUrl: '/api/wisaa/audio/clip/step-listen-3.mp3',
    mimeType: 'audio/mpeg',
    tier: 'studio_generated',
    voiceEngine: 'edge-tts (en-US-GuyNeural)',
    recordedBy: null,
    verifiedAt: '2026-12-05',
  }),
});

// Flagship Interactive Initiative narration clips (Saudi Arabic neural MP3s — honestly labeled `studio_generated`).
// Served via /api/wisaa/audio/clip/<clipId>.mp3 (R2 human override -> Workers Static Assets -> device_fallback).
export const INITIATIVE_AUDIO_CLIPS = Object.freeze({
  'init-rm-open': Object.freeze({
    clipId: 'init-rm-open',
    initiativeId: 'init-reading-mystery',
    category: 'initiative',
    title: 'Reading Mystery — Opening Scene',
    titleAr: 'لغز المخطوطة الضائعة — مشهد البداية',
    scenarioAr: 'مقدمة مبادرة القراءة الاستنتاجية',
    lang: 'ar-SA',
    durationSec: 21.2,
    transcript:
      'مرحبًا بك في أرشيف مكتبة المدرسة. اختفت الصفحة الأخيرة من مخطوطة تاريخ المدرسة قبيل المعرض الثقافي. مهمتك أن تستمع إلى الدليل الصوتي، وتفحص البطاقات النصية بعناية، ثم تستدل بالجملة الصحيحة لكشف مكان المخطوطة.',
    audioUrl: '/api/wisaa/audio/clip/init-rm-open.mp3',
    mimeType: 'audio/mpeg',
    tier: 'studio_generated',
    voiceEngine: 'edge-tts (ar-SA-HamedNeural)',
    recordedBy: null,
    verifiedAt: '2026-12-05',
  }),
  'init-rm-clue': Object.freeze({
    clipId: 'init-rm-clue',
    initiativeId: 'init-reading-mystery',
    category: 'initiative',
    title: 'Reading Mystery — Spoken Librarian Clue',
    titleAr: 'لغز المخطوطة الضائعة — الدليل الصوتي لأمين المكتبة',
    scenarioAr: 'الدليل الصوتي للتحقيق النصي',
    lang: 'ar-SA',
    durationSec: 24.9,
    transcript:
      'يقول أمين المكتبة: قبل إغلاق القاعة مساء الثلاثاء، لاحظت رطوبة خفيفة قرب الرف الشرقي، فطلبت نقل كل السجلات الورقية القديمة إلى مكان جاف ومرتفع، وبقيت الكتب الحديثة في القاعة الرئيسة. افحص البطاقات الثلاث وحدّد أي جملة تثبت المكان الذي نُقلت إليه المخطوطة.',
    audioUrl: '/api/wisaa/audio/clip/init-rm-clue.mp3',
    mimeType: 'audio/mpeg',
    tier: 'studio_generated',
    voiceEngine: 'edge-tts (ar-SA-HamedNeural)',
    recordedBy: null,
    verifiedAt: '2026-12-05',
  }),
  'init-rm-branch-opt': Object.freeze({
    clipId: 'init-rm-branch-opt',
    initiativeId: 'init-reading-mystery',
    category: 'initiative',
    title: 'Reading Mystery — Optimal Inference Feedback',
    titleAr: 'لغز المخطوطة الضائعة — تعزيز الاستدلال الدقيق',
    scenarioAr: 'تغذية راجعة للاستنتاج الصحيح',
    lang: 'ar-SA',
    durationSec: 16.2,
    transcript:
      'استنتاج دقيق! لقد ربطتَ بين وجود الرطوبة قرب الرف الشرقي ومذكرة النقل إلى الخزانة العلوية الجافة. هذا هو الاستدلال القائم على دليل نصي مباشر وليس على التخمين.',
    audioUrl: '/api/wisaa/audio/clip/init-rm-branch-opt.mp3',
    mimeType: 'audio/mpeg',
    tier: 'studio_generated',
    voiceEngine: 'edge-tts (ar-SA-HamedNeural)',
    recordedBy: null,
    verifiedAt: '2026-12-05',
  }),
  'init-rm-branch-retry': Object.freeze({
    clipId: 'init-rm-branch-retry',
    initiativeId: 'init-reading-mystery',
    category: 'initiative',
    title: 'Reading Mystery — Corrective Guidance',
    titleAr: 'لغز المخطوطة الضائعة — مراجعة الدليل النصي',
    scenarioAr: 'توجيه تصحيحي للمسار البديل',
    lang: 'ar-SA',
    durationSec: 14.9,
    transcript:
      'توقف قليلًا وراجع الأدلة. الملاحظة التي اخترتها لا تفسّر سبب نقل المخطوطة القديمة. قارن بين مذكرة الخطّاط وسجل المكتبة للوصول إلى الدليل الحاسم.',
    audioUrl: '/api/wisaa/audio/clip/init-rm-branch-retry.mp3',
    mimeType: 'audio/mpeg',
    tier: 'studio_generated',
    voiceEngine: 'edge-tts (ar-SA-HamedNeural)',
    recordedBy: null,
    verifiedAt: '2026-12-05',
  }),
  'init-rm-transfer': Object.freeze({
    clipId: 'init-rm-transfer',
    initiativeId: 'init-reading-mystery',
    category: 'initiative',
    title: 'Reading Mystery — Independent Transfer Intro',
    titleAr: 'لغز المخطوطة الضائعة — مهمة النقل المستقلة',
    scenarioAr: 'مهمة تطبيق مستقل جديدة',
    lang: 'ar-SA',
    durationSec: 17.4,
    transcript:
      'أحسنت في كشف لغز المخطوطة! الآن حان وقت اختبار مهارة الاستدلال بشكل مستقل تمامًا على نص جديد كليًا: لغز بئر الواحة القديمة. اقرأ النص وحدّد الدليل النصي الدقيق دون تلميحات.',
    audioUrl: '/api/wisaa/audio/clip/init-rm-transfer.mp3',
    mimeType: 'audio/mpeg',
    tier: 'studio_generated',
    voiceEngine: 'edge-tts (ar-SA-HamedNeural)',
    recordedBy: null,
    verifiedAt: '2026-12-05',
  }),
  'init-wc-open': Object.freeze({
    clipId: 'init-wc-open',
    initiativeId: 'init-water-conservation',
    category: 'initiative',
    title: 'Water Conservation — Opening Scene',
    titleAr: 'مهمة ترشيد المياه — مشهد البداية',
    scenarioAr: 'مقدمة مبادرة ترشيد المياه',
    lang: 'ar-SA',
    durationSec: 23.4,
    transcript:
      'مرحبًا يا بطل الاستدامة! يستهلك مبنى مدرستنا ألفين وأربعمئة لتر من المياه يوميًا، وقد انخفض مستوى الخزان العلوي إلى ثمانية وثلاثين بالمئة، ولدينا ميزانية قدرها ألف ومئتا ريال فقط. قرارك اليوم سيغيّر قراءات الخزان والوفورات مباشرة.',
    audioUrl: '/api/wisaa/audio/clip/init-wc-open.mp3',
    mimeType: 'audio/mpeg',
    tier: 'studio_generated',
    voiceEngine: 'edge-tts (ar-SA-ZariyahNeural)',
    recordedBy: null,
    verifiedAt: '2026-12-05',
  }),
  'init-wc-step1': Object.freeze({
    clipId: 'init-wc-step1',
    initiativeId: 'init-water-conservation',
    category: 'initiative',
    title: 'Water Conservation — Intervention Decision',
    titleAr: 'مهمة ترشيد المياه — اختيار التدخل الأول',
    scenarioAr: 'مقارنة التدخلات المدرسية بالتكلفة والأثر',
    lang: 'ar-SA',
    durationSec: 21.2,
    transcript:
      'أمامك ثلاثة تدخلات ممكنة للأسبوع الأول: إصلاح التسرب مع تركيب مهويات ترشيد، أو الاكتفاء بحملة ملصقات توعوية، أو استبدال شبكة الحديقة بالكامل. قارن الأثر المائي بالتكلفة قبل اختيارك، وراقب تغير الخزان فورًا.',
    audioUrl: '/api/wisaa/audio/clip/init-wc-step1.mp3',
    mimeType: 'audio/mpeg',
    tier: 'studio_generated',
    voiceEngine: 'edge-tts (ar-SA-ZariyahNeural)',
    recordedBy: null,
    verifiedAt: '2026-12-05',
  }),
  'init-wc-consequence': Object.freeze({
    clipId: 'init-wc-consequence',
    initiativeId: 'init-water-conservation',
    category: 'initiative',
    title: 'Water Conservation — Observable Consequence & Heat Week',
    titleAr: 'مهمة ترشيد المياه — الأثر البصري وتحدي الري',
    scenarioAr: 'ملاحظة تغيّر الخزان ثم تحدي الأسبوع الحار',
    lang: 'ar-SA',
    durationSec: 18.9,
    transcript:
      'راقب لوحة القياس! كل قرار يترك أثرًا ملموسًا في الخزان والميزانية ومؤشر الاستدامة. الآن ننتقل إلى تحدي الأسبوع الحار لاختيار طريقة الري التي تقلّل التبخر وتحافظ على استمرارية الترشيد.',
    audioUrl: '/api/wisaa/audio/clip/init-wc-consequence.mp3',
    mimeType: 'audio/mpeg',
    tier: 'studio_generated',
    voiceEngine: 'edge-tts (ar-SA-ZariyahNeural)',
    recordedBy: null,
    verifiedAt: '2026-12-05',
  }),
  'init-wc-transfer': Object.freeze({
    clipId: 'init-wc-transfer',
    initiativeId: 'init-water-conservation',
    category: 'initiative',
    title: 'Water Conservation — Independent Transfer Intro',
    titleAr: 'مهمة ترشيد المياه — مهمة النقل المستقلة',
    scenarioAr: 'تطبيق المبدأ العلمي في موقف منزلي جديد',
    lang: 'ar-SA',
    durationSec: 19.3,
    transcript:
      'عمل رائع في إدارة موارد المدرسة! الآن طبّق المبدأ العلمي نفسه بمفردك في موقف منزلي جديد: خزان سعته ألف وخمسمئة لتر وميزانية أربعمئة ريال، فما التدخل الأعلى أثرًا لكل ريال ولماذا؟',
    audioUrl: '/api/wisaa/audio/clip/init-wc-transfer.mp3',
    mimeType: 'audio/mpeg',
    tier: 'studio_generated',
    voiceEngine: 'edge-tts (ar-SA-ZariyahNeural)',
    recordedBy: null,
    verifiedAt: '2026-12-05',
  }),
});

// Confidential Exam Listening clips (Stage 3 KEY-05 / Pack 09).
// Served via /api/wisaa/audio/clip/<clipId>.mp3 (Workers Static Assets — 0 B in worker.js gzip),
// honestly labeled `studio_generated` (NOT recorded_human).
// CONFIDENTIALITY: `transcript` and `readingPassage` MUST NEVER be exposed on public manifest,
// targets, or student-clip endpoints — teacher authentication is strictly required.
const EXAM_REPLAY_CONTROLS = Object.freeze({play: true, pause: true, replay: true, maxReplays: 2, remainingReplaysTracked: true, seekLockedInExamMode: true});
const EXAM_REPLAY_POLICY_AR = 'يُسمح بتشغيل المقطع الصوتي مرتين فقط بفاصل دقيقة واحدة للمراجعة.';
const mkLQ = (id, type, skill, stem, options, correctOptionId) => Object.freeze({id, type, skill, stem, options: Object.freeze(options), correctOptionId});

export const EXAM_LISTENING_CLIPS = Object.freeze({
  'exam-listen-09-water': Object.freeze({
    clipId: 'exam-listen-09-water',
    packId: '09-listening-oral-practical-rubric',
    category: 'exam_listening',
    confidentialScript: true,
    title: 'Pack 09 — Listening Exam: Household Water Conservation',
    titleAr: 'اختبار الاستماع (الصف الخامس) — ترشيد استهلاك المياه في المنزل',
    scenarioAr: 'مقطع اختبار استماع رسمي (يُسمح بإعادة التشغيل مرتين فقط)',
    lang: 'ar-SA',
    durationSec: 40.3,
    maxReplaysExam: 2,
    replayControls: EXAM_REPLAY_CONTROLS,
    replayPolicyAr: EXAM_REPLAY_POLICY_AR,
    transcript:
      'أبنائي الطلاب، استمعوا جيدًا إلى النص الآتي: الماء نعمة عظيمة لا تستقيم الحياة دونها، وترشيد استهلاك المياه في المنزل مسؤولية يومية تبدأ بخطوات يسيرة. احرص دائمًا على إغلاق الصنبور أثناء تنظيف الأسنان، وأبلغ أسرتك فورًا عند ملاحظة أي تسرب في الأنابيب لإصلاحه سريعًا. وعند سقاية نباتات الحديقة المنزلية، يُفضّل الري في الصباح الباكر أو بعد الغروب لتقليل تبخّر الماء. بهذه العادات البسيطة نحافظ على مواردنا المائية للأجيال القادمة.',
    readingPassage:
      'القراءةُ الجهريةُ الواعيةُ تُنمّي الطلاقةَ اللغويةَ، وتُعينُ الطالبَ على الفهمِ السليمِ؛ فاحرصْ على ضبطِ أواخرِ الكلماتِ، ومراعاةِ علاماتِ الترقيمِ، والوقفِ المناسبِ عندَ نهايةِ كلِّ جملةٍ.',
    audioUrl: '/api/wisaa/audio/clip/exam-listen-09-water.m4a',
    mimeType: 'audio/mp4',
    tier: 'studio_generated',
    voiceEngine: 'edge-tts (ar-SA-HamedNeural)',
    recordedBy: null,
    verifiedAt: '2026-12-22',
  }),
  'exam-listen-en-01-school': Object.freeze({
    clipId: 'exam-listen-en-01-school',
    packId: '04-english-p5-listening',
    category: 'exam_listening',
    confidentialScript: true,
    title: 'Grade 5 English Listening — School Art Club & Baking Project',
    titleAr: 'اختبار الاستماع (اللغة الإنجليزية — الصف الخامس) — نادي الفن ومشروع الخَبز',
    scenarioAr: 'مقطع استماع إنجليزي رسمي (مرتان فقط)',
    lang: 'en-US',
    durationSec: 36.7,
    maxReplaysExam: 2,
    replayControls: EXAM_REPLAY_CONTROLS,
    replayPolicyAr: EXAM_REPLAY_POLICY_AR,
    transcript:
      'Good morning, Grade Five students. Welcome to our school announcement for Thursday. The School Art Club will meet in Room Twelve after the second break to paint posters for Earth Day. Please bring your colored pencils and a small ruler. Also, our Friday Baking Project starts at nine thirty in the school kitchen. Nora and Sami will help the teacher bake twenty-four date cookies for the class charity table. Remember to wash your hands and wear a clean apron before you enter the kitchen. Thank you for listening.',
    linkedQuestions: Object.freeze([
      mkLQ('en-l-q1', 'mcq', 'listening_detail_location', 'Where will the School Art Club meet after the second break?', ['Room Ten', 'Room Twelve', 'Room Two', 'The Library'], 'opt_2'),
      mkLQ('en-l-q2', 'mcq', 'listening_detail_purpose', 'What event are the Art Club students painting posters for?', ['Earth Day', 'Sports Day', 'Book Week', 'Science Fair'], 'opt_1'),
      mkLQ('en-l-q3', 'mcq', 'listening_detail_time', 'What time does the Friday Baking Project start?', ['8:30', '9:00', '9:30', '10:30'], 'opt_3'),
      mkLQ('en-l-q4', 'mcq', 'listening_detail_number', 'How many date cookies will Nora and Sami help bake?', ['12', '18', '20', '24'], 'opt_4'),
      mkLQ('en-l-q5', 'true_false', 'listening_detail_rule', 'Students must wash their hands and wear a clean apron before entering the kitchen.', ['True', 'False'], 'opt_1'),
    ]),
    audioUrl: '/api/wisaa/audio/clip/exam-listen-en-01-school.m4a',
    mimeType: 'audio/mp4',
    tier: 'studio_generated',
    voiceEngine: 'edge-tts (en-US-AriaNeural)',
    recordedBy: null,
    verifiedAt: '2026-12-24',
  }),
});

export const RECORDING_SPEC = Object.freeze({
  preferredMimeTypes: Object.freeze([
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/wav',
  ]),
  maxDurationSec: Object.freeze({
    word: 15,
    letter: 10,
    phoneme: 12,
    step: 90,
    initiative: 90,
    exam_listening: 120,
  }),
  maxClipBytes: 3 * 1024 * 1024,
  recommendedBitrateBps: 48000,
  r2KeyPrefix: 'wisaa-audio/',
  staticAssetPrefix: '/wisaa-audio/',
  r2UploadNoteAr:
    'ارفع ملف manifest.json ومجلد clips/ إلى حاوية R2 أو CDN واضبط متغير البيئة WISAA_AUDIO_BASE_URL لاستبدال السرد المولّد أو النطق التلقائي بالتسجيلات البشرية فورًا دون تعديل الكود.',
});

export function isSafeAudioUrl(url, allowedBaseUrl = '') {
  const s = String(url || '').trim();
  if (!s || s.includes('..')) return false;
  if (SAFE_AUDIO_PATH_RE.test(s)) return true;
  if (allowedBaseUrl) {
    try {
      const base = new URL(allowedBaseUrl);
      const parsed = new URL(s);
      if (base.protocol === 'https:' && parsed.origin === base.origin && /\.(?:mp3|webm|wav|ogg|m4a)$/i.test(parsed.pathname)) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Honest provenance resolver.
 * NEVER reports `recorded_human` unless an actual verified human recording exists
 * (local human Blob in IndexedDB or a verified non-empty audioUrl explicitly tagged `recorded_human`).
 * Pre-rendered neural MP3 files are honestly reported as `studio_generated` (NOT human).
 */
export function resolveAudioProvenance(clip, {hasLocalHumanRecording = false, localMeta = null, allowedBaseUrl = ''} = {}) {
  if (hasLocalHumanRecording) {
    return {
      ...AUDIO_PROVENANCE.recorded_human,
      source: 'local_indexeddb',
      localOnly: true,
      speakerName: String(localMeta?.speakerName || '').trim().slice(0, 80) || null,
      speakerRole: String(localMeta?.speakerRole || '').trim().slice(0, 80) || null,
      recordedAt: localMeta?.recordedAt || null,
    };
  }
  const hasRealUrl = Boolean(clip?.audioUrl && isSafeAudioUrl(clip.audioUrl, allowedBaseUrl));
  if (hasRealUrl && clip.tier === 'recorded_human') {
    return {
      ...AUDIO_PROVENANCE.recorded_human,
      source: 'hosted_audio',
      localOnly: false,
      speakerName: String(clip.recordedBy || '').trim().slice(0, 80) || null,
      speakerRole: null,
      recordedAt: clip.verifiedAt || null,
    };
  }
  if (hasRealUrl && clip.tier === 'studio_generated') {
    const isM4a = clip.mimeType === 'audio/mp4' || /\.m4a$/i.test(String(clip.audioUrl || ''));
    return {
      ...AUDIO_PROVENANCE.studio_generated,
      ...(isM4a ? {
        labelAr: 'سرد صوتي مولّد مسبقًا (M4A/AAC — غير بشري)',
        shortAr: 'سرد مولّد مسبقًا (M4A)',
        source: 'static_asset_audio',
      } : {
        source: 'static_asset_mp3',
      }),
      localOnly: false,
      speakerName: null,
      speakerRole: null,
      voiceEngine: clip.voiceEngine || null,
      recordedAt: clip.verifiedAt || null,
    };
  }
  if (hasRealUrl && clip.tier === 'studio_audio') {
    return {
      ...AUDIO_PROVENANCE.studio_audio,
      source: 'hosted_audio',
      localOnly: false,
      speakerName: null,
      speakerRole: null,
      recordedAt: clip.verifiedAt || null,
    };
  }
  const fbTier = clip?.tier === 'device_fallback' ? AUDIO_PROVENANCE.device_fallback : AUDIO_PROVENANCE.tts_fallback;
  return {
    ...fbTier,
    source: 'web_speech_tts',
    localOnly: false,
    speakerName: null,
    speakerRole: null,
    recordedAt: null,
  };
}

export function normalizeBaseUrl(raw) {
  const s = String(raw || '').trim().replace(/\/+$/, '');
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' && u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') return '';
    return u.origin + u.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function buildAudioManifestPayload(env = {}) {
  const baseUrl = normalizeBaseUrl(env?.WISAA_AUDIO_BASE_URL || '');
  const r2Configured = Boolean(env?.WISAA_AUDIO_BUCKET);
  const assetsConfigured = Boolean(env?.ASSETS && typeof env.ASSETS.fetch === 'function');
  const clips = {};
  let stepRecordedHuman = 0;
  let stepStudioGenerated = 0;
  let stepTtsFallback = 0;
  let initStudioGenerated = 0;
  let examListeningStudioGenerated = 0;

  for (const [id, raw] of Object.entries(STEP_LISTENING_CLIPS)) {
    const prov = resolveAudioProvenance(raw, {allowedBaseUrl: baseUrl});
    if (prov.tier === 'recorded_human') stepRecordedHuman += 1;
    else if (prov.tier === 'studio_generated' || prov.tier === 'studio_audio') stepStudioGenerated += 1;
    else stepTtsFallback += 1;
    clips[id] = {
      clipId: raw.clipId,
      modelId: raw.modelId,
      category: raw.category,
      title: raw.title,
      titleAr: raw.titleAr,
      scenarioAr: raw.scenarioAr,
      lang: raw.lang,
      durationSec: raw.durationSec,
      maxReplaysExam: raw.maxReplaysExam,
      audioUrl: prov.isRecorded ? raw.audioUrl : null,
      mimeType: prov.isRecorded ? raw.mimeType : null,
      tier: prov.tier,
      isHuman: Boolean(prov.isHuman),
      voiceEngine: raw.voiceEngine || null,
      provenanceLabelAr: prov.labelAr,
      recordedBy: prov.speakerName,
      verifiedAt: prov.recordedAt,
    };
  }

  for (const [id, raw] of Object.entries(INITIATIVE_AUDIO_CLIPS)) {
    const prov = resolveAudioProvenance(raw, {allowedBaseUrl: baseUrl});
    if (prov.tier === 'studio_generated' || prov.tier === 'studio_audio') initStudioGenerated += 1;
    clips[id] = {
      clipId: raw.clipId,
      initiativeId: raw.initiativeId,
      category: raw.category,
      title: raw.title,
      titleAr: raw.titleAr,
      scenarioAr: raw.scenarioAr,
      lang: raw.lang,
      durationSec: raw.durationSec,
      audioUrl: prov.isRecorded ? raw.audioUrl : null,
      mimeType: prov.isRecorded ? raw.mimeType : null,
      tier: prov.tier,
      isHuman: Boolean(prov.isHuman),
      voiceEngine: raw.voiceEngine || null,
      provenanceLabelAr: prov.labelAr,
      recordedBy: prov.speakerName,
      verifiedAt: prov.recordedAt,
    };
  }

  for (const [id, raw] of Object.entries(EXAM_LISTENING_CLIPS)) {
    const prov = resolveAudioProvenance(raw, {allowedBaseUrl: baseUrl});
    if (prov.tier === 'studio_generated' || prov.tier === 'studio_audio') examListeningStudioGenerated += 1;
    // Strictly redact transcript & readingPassage on public manifest!
    clips[id] = {
      clipId: raw.clipId,
      packId: raw.packId,
      category: raw.category,
      confidentialScript: true,
      scriptRedactedForPublic: true,
      title: raw.title,
      titleAr: raw.titleAr,
      scenarioAr: raw.scenarioAr,
      lang: raw.lang,
      durationSec: raw.durationSec,
      maxReplaysExam: raw.maxReplaysExam,
      replayControls: raw.replayControls,
      linkedQuestionCount: Array.isArray(raw.linkedQuestions) ? raw.linkedQuestions.length : 0,
      audioUrl: prov.isRecorded ? raw.audioUrl : null,
      mimeType: prov.isRecorded ? raw.mimeType : null,
      tier: prov.tier,
      isHuman: Boolean(prov.isHuman),
      voiceEngine: raw.voiceEngine || null,
      provenanceLabelAr: prov.labelAr,
      recordedBy: prov.speakerName,
      verifiedAt: prov.recordedAt,
    };
  }

  let curriculumWordCount = 0;
  for (const book of CURRICULUM_BOOKS) {
    for (const unit of book.units || []) curriculumWordCount += (unit.words || []).length;
  }

  return {
    ok: true,
    version: AUDIO_MANIFEST_VERSION,
    policyAr: AUDIO_TIER_POLICY_AR,
    tiers: AUDIO_PROVENANCE,
    baseUrl: baseUrl || null,
    r2Configured,
    assetsConfigured,
    studioEngineStatus: 'studio_generated_assets_and_human_studio_ready',
    recordingSpec: RECORDING_SPEC,
    stats: {
      stepClipsTotal: Object.keys(STEP_LISTENING_CLIPS).length,
      stepClipsRecordedHuman: stepRecordedHuman,
      stepClipsStudioGenerated: stepStudioGenerated,
      stepClipsStudioAudio: stepStudioGenerated,
      stepClipsTtsFallback: stepTtsFallback,
      initiativeClipsTotal: Object.keys(INITIATIVE_AUDIO_CLIPS).length,
      initiativeClipsStudioGenerated: initStudioGenerated,
      examListeningClipsTotal: Object.keys(EXAM_LISTENING_CLIPS).length,
      examListeningClipsStudioGenerated: examListeningStudioGenerated,
      wordlabLettersTotal: ALPHABET_DATA.length,
      wordlabPhonicsPairsTotal: PHONICS_MINIMAL_PAIRS.length,
      wordlabCurriculumWordsTotal: curriculumWordCount,
    },
    clips,
  };
}

/**
 * Validates a Human Voice Audio Pack manifest.json before uploading to R2/CDN.
 * Pure ESM; safe on Cloudflare Workers and browser clients.
 */
export function validateAudioPackManifest(pack) {
  const errors = [];
  const validClips = [];
  if (!pack || typeof pack !== 'object' || Array.isArray(pack)) {
    return {ok: false, validClips, errors: ['ملف manifest.json غير صالح (يجب أن يكون كائن JSON).'], summary: {total: 0, valid: 0, invalid: 1}};
  }
  if (pack.version !== AUDIO_MANIFEST_VERSION) {
    errors.push(`إصدار الحزمة غير مدعوم (المتوقع ${AUDIO_MANIFEST_VERSION}).`);
  }
  if (pack.packType !== AUDIO_PACK_TYPE) {
    errors.push(`نوع الحزمة يجب أن يكون "${AUDIO_PACK_TYPE}".`);
  }
  if (!Array.isArray(pack.clips)) {
    errors.push('حقل clips يجب أن يكون مصفوفة.');
    return {ok: false, validClips, errors, summary: {total: 0, valid: 0, invalid: 1}};
  }
  if (pack.clips.length > 2500) {
    errors.push('عدد المقاطع في الحزمة يتجاوز الحد الأقصى المسموح (2500 مقطع).');
  }

  const seen = new Set();
  for (let i = 0; i < Math.min(pack.clips.length, 2500); i++) {
    const c = pack.clips[i];
    const prefix = `clips[${i}]`;
    if (!c || typeof c !== 'object') {
      errors.push(`${prefix}: عنصر غير صالح.`);
      continue;
    }
    const clipId = String(c.clipId || '').trim();
    const file = String(c.file || '').trim();
    const mimeType = String(c.mimeType || '').trim().toLowerCase();
    const tier = String(c.tier || '').trim();
    const durationSec = Number(c.durationSec);
    const bytes = Number(c.bytes);
    const speakerName = String(c.speakerName || '').trim();
    const recordedAt = String(c.recordedAt || '').trim();

    if (!CLIP_ID_RE.test(clipId)) {
      errors.push(`${prefix}: معرّف المقطع غير صالح (${clipId || 'فارغ'}).`);
      continue;
    }
    if (seen.has(clipId)) {
      errors.push(`${prefix}: معرّف المقطع مكرر (${clipId}).`);
      continue;
    }
    seen.add(clipId);

    if (!AUDIO_TIERS.includes(tier)) {
      errors.push(`${prefix} (${clipId}): مستوى المصدر الصوتي غير معروف.`);
      continue;
    }
    if (tier === 'tts_fallback' || tier === 'device_fallback') {
      validClips.push({clipId, tier, file: null, mimeType: null});
      continue;
    }
    if (!SAFE_REL_FILE_RE.test(file) || file.includes('..')) {
      errors.push(`${prefix} (${clipId}): مسار الملف الصوتي غير آمن أو بصيغة غير مدعومة.`);
      continue;
    }
    if (!ALLOWED_AUDIO_MIMES.some(m => mimeType === m || mimeType.startsWith(m.split(';')[0]))) {
      errors.push(`${prefix} (${clipId}): نوع MIME غير مدعوم (${mimeType || 'فارغ'}).`);
      continue;
    }
    if (!Number.isFinite(durationSec) || durationSec <= 0 || durationSec > 180) {
      errors.push(`${prefix} (${clipId}): مدة المقطع خارج النطاق المسموح (0–180 ثانية).`);
      continue;
    }
    if (!Number.isFinite(bytes) || bytes < 128 || bytes > RECORDING_SPEC.maxClipBytes) {
      errors.push(`${prefix} (${clipId}): حجم الملف غير صالح.`);
      continue;
    }
    if (tier === 'recorded_human' && (!speakerName || !recordedAt)) {
      errors.push(`${prefix} (${clipId}): التسجيل البشري المعتمد يتطلب اسم القارئ وتاريخ التسجيل.`);
      continue;
    }
    validClips.push({
      clipId,
      file,
      mimeType,
      tier,
      durationSec: Math.round(durationSec * 10) / 10,
      bytes: Math.round(bytes),
      speakerName: speakerName.slice(0, 80) || null,
      recordedAt: recordedAt.slice(0, 40) || null,
    });
  }

  return {
    ok: errors.length === 0,
    validClips,
    errors,
    summary: {
      total: pack.clips.length,
      valid: validClips.length,
      invalid: Math.max(0, pack.clips.length - validClips.length),
      recordedHuman: validClips.filter(x => x.tier === 'recorded_human').length,
      studioGenerated: validClips.filter(x => x.tier === 'studio_generated' || x.tier === 'studio_audio').length,
      studioAudio: validClips.filter(x => x.tier === 'studio_audio' || x.tier === 'studio_generated').length,
      ttsFallback: validClips.filter(x => x.tier === 'tts_fallback' || x.tier === 'device_fallback').length,
    },
  };
}

/**
 * Student-safe metadata for a listening exam clip: returns audioUrl + replayControls
 * WITHOUT leaking teacher listening script, reading-aloud text, rubric, or answer keys.
 */
export function getStudentListeningAudioMeta(clipId, env = {}) {
  const id = String(clipId || '').trim();
  const raw = EXAM_LISTENING_CLIPS[id] || STEP_LISTENING_CLIPS[id] || null;
  if (!raw) return null;
  const baseUrl = normalizeBaseUrl(env?.WISAA_AUDIO_BASE_URL || '');
  const prov = resolveAudioProvenance(raw, {allowedBaseUrl: baseUrl});
  return {
    ok: true,
    role: 'student',
    clipId: raw.clipId,
    packId: raw.packId || null,
    modelId: raw.modelId || null,
    category: raw.category,
    titleAr: raw.titleAr,
    lang: raw.lang,
    durationSec: raw.durationSec,
    audioUrl: prov.isRecorded ? raw.audioUrl : null,
    mimeType: prov.isRecorded ? raw.mimeType : null,
    tier: prov.tier,
    isHuman: Boolean(prov.isHuman),
    provenanceLabelAr: prov.labelAr,
    maxReplaysExam: raw.maxReplaysExam || 2,
    replayControls: raw.replayControls || {
      play: true,
      pause: true,
      replay: true,
      maxReplays: raw.maxReplaysExam || 2,
      remainingReplaysTracked: true,
      seekLockedInExamMode: true,
    },
    confidentialScript: Boolean(raw.confidentialScript),
    scriptRedactedForStudent: true,
    linkedQuestionCount: Array.isArray(raw.linkedQuestions) ? raw.linkedQuestions.length : 0,
    ...(Array.isArray(raw.linkedQuestions) ? {linkedQuestionIds: raw.linkedQuestions.map(q => q.id)} : {}),
  };
}

const NON_TEACHER_ROLES = new Set('student,learner,guardian,parent,guest'.split(','));
const FAKE_AUDIO_ORIGINS = new Set('wisaa.sa,www.wisaa.sa,example.com,www.example.com,example.test,example.org,invalid,localhost.invalid'.split(','));
const normAudioLang = raw => { const s = String(raw || '').trim().toLowerCase(); return !s ? '' : (s.startsWith('ar') || /arab|عرب|لغت/.test(s)) ? 'ar' : (s.startsWith('en') || /engl|انجل|إنجل/.test(s)) ? 'en' : s.split(/[-_]/)[0]; };

export function validateListeningClipForExam(clipId, {examLang = '', origin = '', expectedOrigin = '', linkedQuestionIds = null, allowLocalOrigin = false} = {}) {
  const id = String(clipId || '').trim();
  const fail = (reason, extra = {}) => ({ok: false, showQr: false, hideQr: true, reason, clipId: id || null, ...extra});
  const raw = EXAM_LISTENING_CLIPS[id] || STEP_LISTENING_CLIPS[id] || null;
  if (!raw || typeof raw.audioUrl !== 'string' || !/^\/api\/wisaa\/audio\/clip\/[a-z0-9:_-]+\.(?:mp3|m4a|wav|ogg|webm)$/i.test(raw.audioUrl)) return fail('clip_not_found');
  const clipPrimary = normAudioLang(raw.lang), examPrimary = normAudioLang(examLang);
  if (examPrimary && clipPrimary && examPrimary !== clipPrimary) return fail('language_mismatch', {clipLang: raw.lang, examLang});
  let cleanOrigin = '';
  const parseU = s => { try { return new URL(String(s).trim()); } catch { return null; } };
  if (origin !== undefined && origin !== null && String(origin).trim() !== '') {
    const p = parseU(origin), host = p?.hostname?.toLowerCase() || '';
    if (!p || !host || FAKE_AUDIO_ORIGINS.has(host) || host.endsWith('.wisaa.sa')) return fail('invalid_or_fake_origin', {origin: String(origin)});
    const isLocal = /^(?:localhost|127\.0\.0\.1|::1)$/.test(host) || host.endsWith('.local');
    if ((p.protocol !== 'https:' && !(allowLocalOrigin && p.protocol === 'http:' && isLocal)) || (isLocal && !allowLocalOrigin)) return fail('unreachable_origin', {origin: p.origin});
    if (expectedOrigin) {
      const exp = parseU(expectedOrigin);
      if (!exp || exp.origin !== p.origin) return fail('origin_mismatch', {origin: p.origin, expectedOrigin: String(expectedOrigin)});
    }
    cleanOrigin = p.origin;
  } else if (expectedOrigin) return fail('missing_origin');
  if (Array.isArray(linkedQuestionIds) && linkedQuestionIds.length && Array.isArray(raw.linkedQuestions) && raw.linkedQuestions.length) {
    const known = new Set(raw.linkedQuestions.map(q => q.id));
    if (!linkedQuestionIds.some(q => known.has(String(q)))) return fail('question_linkage_mismatch');
  }
  return {
    ok: true, showQr: true, hideQr: false, clipId: raw.clipId, lang: raw.lang,
    audioUrl: raw.audioUrl, fullAudioUrl: cleanOrigin ? `${cleanOrigin}${raw.audioUrl}` : raw.audioUrl,
    mimeType: raw.mimeType, tier: raw.tier, isHuman: false,
    linkedQuestionCount: Array.isArray(raw.linkedQuestions) ? raw.linkedQuestions.length : 0,
  };
}

/**
 * Teacher-only confidential listening script accessor.
 * Strictly refuses unauthenticated callers (401) and non-teacher roles (403).
 */
export function getTeacherListeningScript(clipId, {teacherAuthenticated = false, role = ''} = {}) {
  if (teacherAuthenticated !== true) {
    return {ok: false, status: 401, error: 'teacher_auth_required', messageAr: 'نص الاستماع خاص بالمعلم فقط ويتطلب تسجيل الدخول.'};
  }
  if (role && NON_TEACHER_ROLES.has(String(role).trim().toLowerCase())) {
    return {ok: false, status: 403, error: 'teacher_role_required', messageAr: 'نص الاستماع محصور بحساب المعلم ولا يُعرض للطالب أو ولي الأمر.'};
  }
  const id = String(clipId || '').trim();
  const raw = EXAM_LISTENING_CLIPS[id] || STEP_LISTENING_CLIPS[id] || null;
  if (!raw) {
    return {ok: false, status: 404, error: 'listening_clip_not_found', messageAr: 'المقطع الصوتي غير موجود.'};
  }
  return {
    ok: true,
    role: 'teacher',
    confidentialTeacherOnly: true,
    clipId: raw.clipId,
    packId: raw.packId || null,
    titleAr: raw.titleAr,
    lang: raw.lang,
    durationSec: raw.durationSec,
    maxReplaysExam: raw.maxReplaysExam || 2,
    replayPolicyAr: raw.replayPolicyAr || 'يُسمح بإعادة التشغيل وفق ضوابط الاختبار.',
    listeningScript: raw.transcript,
    ...(raw.readingPassage ? {readingPassage: raw.readingPassage} : {}),
    ...(Array.isArray(raw.linkedQuestions) ? {linkedQuestions: raw.linkedQuestions} : {}),
  };
}

// Note: confidential `EXAM_LISTENING_CLIPS` scripts are intentionally excluded from public recording targets.
export function buildRecordingTargetsCatalog() {
  const step = Object.values(STEP_LISTENING_CLIPS).map(c => ({
    clipId: c.clipId,
    category: 'step',
    title: c.title,
    titleAr: c.titleAr,
    text: c.transcript,
    hintAr: c.scenarioAr,
    durationSec: c.durationSec,
  }));
  const initiatives = Object.values(INITIATIVE_AUDIO_CLIPS).map(c => ({
    clipId: c.clipId,
    category: 'initiative',
    initiativeId: c.initiativeId,
    title: c.title,
    titleAr: c.titleAr,
    text: c.transcript,
    hintAr: c.scenarioAr,
    durationSec: c.durationSec,
  }));
  const letters = ALPHABET_DATA.map(l => ({
    clipId: letterAudioClipId(l.upper),
    category: 'letter',
    title: `Letter ${l.upper}${l.lower} — ${l.word}`,
    titleAr: `الحرف ${l.upper} (${l.meaningAr})`,
    text: `${l.upper}. ${l.word}`,
    hintAr: l.phonics,
    durationSec: 3,
  }));
  const curriculum = [];
  for (const b of CURRICULUM_BOOKS) {
    for (const u of b.units || []) {
      for (const w of u.words || []) {
        curriculum.push({
          clipId: wordAudioClipId(w.en),
          category: 'curriculum',
          bookId: b.id,
          bookTitle: b.title,
          unitId: u.id,
          unitTitle: u.title,
          title: w.en,
          titleAr: w.ar,
          text: w.en,
          example: w.example,
          durationSec: 3,
        });
      }
    }
  }
  return {step, initiatives, letters, curriculum};
}

// ---------- Feature module exports (for wisaa-app-router.mjs) ----------
export const assets = {};

export function renderPage() {
  return null;
}

const MIME_BY_EXT = {
  mp3: 'audio/mpeg',
  webm: 'audio/webm',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
};

export async function handleApi(request, env, _ctx, helpers) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  if (!path.startsWith('/api/wisaa/audio/')) return null;

  if ((request.method === 'GET' || request.method === 'HEAD') && path === '/api/wisaa/audio/manifest') {
    return helpers.jsonRes(buildAudioManifestPayload(env), 200, {'Cache-Control': 'public, max-age=120'});
  }

  if ((request.method === 'GET' || request.method === 'HEAD') && path === '/api/wisaa/audio/targets') {
    return helpers.jsonRes({ok: true, ...buildRecordingTargetsCatalog()}, 200, {'Cache-Control': 'public, max-age=300'});
  }

  const studentClipMatch = /^\/api\/wisaa\/audio\/student-clip\/([^/]+)$/.exec(path);
  if ((request.method === 'GET' || request.method === 'HEAD') && studentClipMatch) {
    let cid = '';
    try { cid = decodeURIComponent(studentClipMatch[1]); } catch { cid = ''; }
    const meta = getStudentListeningAudioMeta(cid, env);
    if (!meta) throw new helpers.WisaaError(404, 'listening_clip_not_found', 'المقطع الصوتي غير موجود.');
    return helpers.jsonRes(meta, 200, {'Cache-Control': 'no-store'});
  }

  if ((request.method === 'GET' || request.method === 'HEAD') && path === '/api/wisaa/audio/validate-exam-clip') {
    const cid = url.searchParams.get('clipId') || '';
    const examLang = url.searchParams.get('examLang') || '';
    const reqOrigin = url.searchParams.get('origin') || url.origin;
    const expectedOrigin = url.searchParams.get('expectedOrigin') || '';
    const linked = url.searchParams.get('questionIds');
    const report = validateListeningClipForExam(cid, {
      examLang,
      origin: reqOrigin,
      expectedOrigin,
      linkedQuestionIds: linked ? linked.split(',').map(s => s.trim()).filter(Boolean) : null,
      allowLocalOrigin: url.searchParams.get('allowLocal') === '1',
    });
    return helpers.jsonRes(report, report.ok ? 200 : 422, {'Cache-Control': 'no-store'});
  }

  const teacherScriptMatch = /^\/api\/wisaa\/audio\/teacher-script\/([^/]+)$/.exec(path);
  if ((request.method === 'GET' || request.method === 'HEAD') && teacherScriptMatch) {
    const cookieHdr = request.headers.get('Cookie') || '';
    const hasTeacherCookie = /(?:^|;\s*)(?:__Host-)?nafs_teacher=/.test(cookieHdr);
    const hasNonTeacherCookie = /(?:^|;\s*)(?:__Host-)?wisaa_(?:learner|live_p|guardian|student)=/.test(cookieHdr);
    if (!hasTeacherCookie && hasNonTeacherCookie) {
      throw new helpers.WisaaError(403, 'teacher_role_required', 'نص الاستماع خاص بالمعلم فقط ولا يُعرض لحساب الطالب أو ولي الأمر.');
    }
    const actor = await helpers.teacher(false);
    let cid = '';
    try { cid = decodeURIComponent(teacherScriptMatch[1]); } catch { cid = ''; }
    const data = getTeacherListeningScript(cid, {teacherAuthenticated: true, role: actor?.role || ''});
    if (!data.ok) throw new helpers.WisaaError(data.status || 404, data.error, data.messageAr);
    return helpers.jsonRes(data, 200, {'Cache-Control': 'no-store'});
  }

  const clipMatch = /^\/api\/wisaa\/audio\/clip\/([^/]+)$/.exec(path);
  if ((request.method === 'GET' || request.method === 'HEAD') && clipMatch) {
    let rawId = '';
    try { rawId = decodeURIComponent(clipMatch[1]); } catch { rawId = ''; }
    const extMatch = /^([a-z0-9][a-z0-9:_-]{1,95})(?:\.(mp3|webm|wav|ogg|m4a))?$/i.exec(rawId);
    if (!extMatch) {
      throw new helpers.WisaaError(400, 'invalid_audio_clip_id', 'معرّف المقطع الصوتي غير صالح.');
    }
    const clipId = extMatch[1];
    const reqExt = extMatch[2]?.toLowerCase() || '';
    const exts = reqExt ? [reqExt] : ['mp3', 'webm', 'wav', 'ogg', 'm4a'];

    // Priority 1: R2 bucket (allows school/human recorded packs to override immediately with zero code change)
    const bucket = env?.WISAA_AUDIO_BUCKET;
    if (bucket && typeof bucket.get === 'function') {
      for (const ext of exts) {
        const key = `${RECORDING_SPEC.r2KeyPrefix}${clipId}.${ext}`;
        const obj = await bucket.get(key);
        if (obj) {
          const contentType = obj.httpMetadata?.contentType || MIME_BY_EXT[ext] || 'application/octet-stream';
          if (request.method === 'HEAD') await obj.body?.cancel?.();
          return new Response(request.method === 'HEAD' ? null : obj.body, {
            status: 200,
            headers: {
              ...helpers.SECURITY_HEADERS,
              'Content-Type': contentType,
              'Cache-Control': 'public, max-age=86400',
              'Accept-Ranges': 'bytes',
              'X-Wisaa-Audio-Source': 'r2',
            },
          });
        }
      }
    }

    // Priority 2: Workers Static Assets (/wisaa-audio/<clipId>.<ext>) — zero bytes added to worker.js gzip
    const staticAssets = env?.ASSETS;
    if (staticAssets && typeof staticAssets.fetch === 'function') {
      const staticExts = reqExt ? [reqExt] : ['mp3', 'ogg', 'webm', 'wav', 'm4a'];
      for (const ext of staticExts) {
        const assetUrl = new URL(`${RECORDING_SPEC.staticAssetPrefix}${clipId}.${ext}`, url.origin);
        const assetReq = new Request(assetUrl.href, {
          method: request.method,
          headers: request.headers.has('Range') ? {Range: request.headers.get('Range')} : undefined,
        });
        const assetRes = await staticAssets.fetch(assetReq);
        const rawCt = String(assetRes.headers.get('Content-Type') || '').toLowerCase();
        // Guard against SPA HTML fallbacks masquerading as audio files.
        if (assetRes.ok && !rawCt.includes('text/html') && !rawCt.includes('application/json')) {
          const contentType = MIME_BY_EXT[ext] || rawCt || 'audio/mpeg';
          const outHeaders = {
            ...helpers.SECURITY_HEADERS,
            'Content-Type': contentType,
            'Cache-Control': 'public, max-age=86400',
            'Accept-Ranges': 'bytes',
            'X-Wisaa-Audio-Source': 'static-assets',
          };
          const cl = assetRes.headers.get('Content-Length');
          if (cl) outHeaders['Content-Length'] = cl;
          const cr = assetRes.headers.get('Content-Range');
          if (cr) outHeaders['Content-Range'] = cr;
          if (request.method === 'HEAD') await assetRes.body?.cancel?.();
          return new Response(request.method === 'HEAD' ? null : assetRes.body, {
            status: assetRes.status,
            headers: outHeaders,
          });
        }
        await assetRes.body?.cancel?.();
      }
    }

    throw new helpers.WisaaError(404, 'audio_clip_not_uploaded', 'لم يُرفع ملف صوتي لهذا المقطع بعد؛ يُستخدم نطق الجهاز المؤقت حاليًا.');
  }

  if (request.method === 'POST' && path === '/api/wisaa/audio/validate-pack') {
    await helpers.teacher(true);
    const body = await helpers.readJson(request, 256 * 1024);
    const report = validateAudioPackManifest(body);
    return helpers.jsonRes(report, 200, {'Cache-Control': 'no-store'});
  }

  return null;
}

export {wordAudioClipId, letterAudioClipId, phonemeAudioClipId};
