// Wisa'a Interactive Initiative Engine — Canonical Stored Format (wisaa.initiative.v1),
// Two Visually & Sonically Distinct Flagship Initiatives, Teacher Custom Generator & Server-Side Grader.
// Pure Cloudflare Workers ESM — ZERO node:* imports, strict answer-key isolation on public payloads.

export const INITIATIVE_SCHEMA_VERSION = 'wisaa.initiative.v1';
export const INITIATIVE_EVIDENCE_SCHEMA = 'wisaa.initiative_evidence.v1';

export const INITIATIVE_THEMES = Object.freeze({
  manuscript: {
    id: 'manuscript',
    labelAr: 'أرشيف القراءة والمخطوطات',
    soundTreatment: 'parchment_harp',
    accentHex: '#1D4ED8',
  },
  water: {
    id: 'water',
    labelAr: 'محاكاة العلوم وترشيد المياه',
    soundTreatment: 'water_droplet',
    accentHex: '#0284C7',
  },
  civic: {
    id: 'civic',
    labelAr: 'المواطنة والمبادرات المدرسية',
    soundTreatment: 'forest_chime',
    accentHex: '#059669',
  },
  science_lab: {
    id: 'science_lab',
    labelAr: 'مختبر الاستقصاء العلمي',
    soundTreatment: 'water_droplet',
    accentHex: '#4F46E5',
  },
});

const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

function slugifyId(raw) {
  const s = String(raw || '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
  return s || 'custom';
}

// ---------- Two Distinct Flagship Initiatives ----------
export const FLAGSHIP_INITIATIVES = Object.freeze([
  // 1. Reading Mystery — «لغز المخطوطة الضائعة»
  Object.freeze({
    schema: INITIATIVE_SCHEMA_VERSION,
    id: 'init-reading-mystery',
    slug: 'reading-mystery',
    builtin: true,
    status: 'published',
    titleAr: 'لغز المخطوطة الضائعة',
    subtitleAr: 'تحقيق قرائي استنتاجي بالصوت والبطاقات النصية لكشف مكان الصفحة المفقودة',
    subjectAr: 'لغتي — القراءة الاستنتاجية',
    gradeAr: 'السادس الابتدائي / الأول المتوسط',
    skillId: 'reading-inferential-evidence',
    skillAr: 'الاستدلال النصي والتمييز بين الدليل الصريح والتخمين',
    theme: 'manuscript',
    soundTreatment: 'parchment_harp',
    estimatedMinutes: 6,
    contentNoticeAr: 'مبادرة تعليمية تفاعلية أصلية من منصة وِساع — محتوى تدريبي أصلي غير رسمي.',
    opening: {
      skippable: true,
      eyebrowAr: 'مبادرة القراءة الاستنتاجية · لغتي',
      headlineAr: 'اختفت الصفحة الأخيرة من مخطوطة تاريخ المدرسة قبيل المعرض الثقافي!',
      sceneCaptionAr: 'استمع إلى رسالة أمين المكتبة، افحص البطاقات الثلاث على طاولة الأرشيف، واختر الدليل النصي الدقيق.',
      visualKey: 'manuscript_opening',
      audioClipId: 'init-rm-open',
      audioUrl: '/api/wisaa/audio/clip/init-rm-open.mp3',
      audioTier: 'studio_generated',
      transcriptAr: 'مرحبًا بك في أرشيف مكتبة المدرسة. اختفت الصفحة الأخيرة من مخطوطة تاريخ المدرسة قبيل المعرض الثقافي. مهمتك أن تستمع إلى الدليل الصوتي، وتفحص البطاقات النصية بعناية، ثم تستدل بالجملة الصحيحة لكشف مكان المخطوطة.',
      ctaLabelAr: 'ابدأ التحقيق بالصوت',
      skipLabelAr: 'تخطّي المقدمة والبدء فورًا',
    },
    initialState: {
      cluesExamined: 0,
      evidenceStrength: 20,
      wrongLeads: 0,
      manuscriptStatus: 'missing', // missing | clue_linked | mismatch_alert | restored
    },
    meters: [
      {key: 'cluesExamined', labelAr: 'البطاقات المفحوصة', min: 0, max: 3, unitAr: 'بطاقات', tone: 'sepia'},
      {key: 'evidenceStrength', labelAr: 'قوة الاستدلال النصي', min: 0, max: 100, unitAr: '%', tone: 'emerald'},
    ],
    startNodeId: 'rm_clue_board',
    nodes: {
      rm_clue_board: {
        id: 'rm_clue_board',
        kind: 'investigation',
        stepLabelAr: 'المرحلة ١ · فحص الدليل الصوتي والبطاقات',
        titleAr: 'طاولة أرشيف المكتبة: أين نُقلت المخطوطة؟',
        narrationAr: 'استمع إلى شهادة أمين المكتبة ثم افتح البطاقات النصية الثلاث أدناه قبل اختيار استنتاجك.',
        audioClipId: 'init-rm-clue',
        audioUrl: '/api/wisaa/audio/clip/init-rm-clue.mp3',
        audioTier: 'studio_generated',
        transcriptAr: 'يقول أمين المكتبة: قبل إغلاق القاعة مساء الثلاثاء، لاحظت رطوبة خفيفة قرب الرف الشرقي، فطلبت نقل كل السجلات الورقية القديمة إلى مكان جاف ومرتفع، وبقيت الكتب الحديثة في القاعة الرئيسة. افحص البطاقات الثلاث وحدّد أي جملة تثبت المكان الذي نُقلت إليه المخطوطة.',
        visualScene: 'manuscript_desk',
        evidenceCards: [
          {
            id: 'card_log',
            tagAr: 'بطاقة ١ · سجل المكتبة',
            titleAr: 'محضر مساء الثلاثاء',
            excerptAr: '«سُجّل تسرب رطوبة خفيف قرب الرف الشرقي، فوُجّه بنقل كل السجلات الورقية القديمة فورًا إلى الخزانة العلوية الجافة في غرفة الأرشيف، بينما أُبقيت الموسوعات الحديثة في القاعة الرئيسة.»',
            highlightAr: 'نقل كل السجلات الورقية القديمة → الخزانة العلوية الجافة',
          },
          {
            id: 'card_calligrapher',
            tagAr: 'بطاقة ٢ · مذكرة الخطّاط',
            titleAr: 'ملاحظة ترميم الغلاف',
            excerptAr: '«غلاف مخطوطة تاريخ المدرسة مزخرف بخط النسخ ومطليّ بماء النحاس، وتحتاج الصفحة الأخيرة إلى تثبيت خفيف داخل غرفة الأرشيف قبل عرضها يوم الخميس.»',
            highlightAr: 'الترميم يتم داخل غرفة الأرشيف لا خارج المدرسة',
          },
          {
            id: 'card_borrow',
            tagAr: 'بطاقة ٣ · سجل الاستعارة',
            titleAr: 'إعارة يوم الاثنين',
            excerptAr: '«استعار طلاب الصف السادس كتاب (تاريخ العلوم الحديث) من الرف الأوسط يوم الاثنين وأعادوه في اليوم نفسه إلى القاعة الرئيسة.»',
            highlightAr: 'يتحدث عن كتاب حديث لا عن المخطوطة التاريخية',
          },
        ],
        choices: [
          {
            id: 'c_archive_upper',
            labelAr: 'نُقلت إلى الخزانة العلوية الجافة بغرفة الأرشيف لحمايتها من رطوبة الرف الشرقي (بدليل بطاقة ١)',
            nextNodeId: 'rm_optimal_confirm',
            tone: 'optimal',
            stateDelta: {evidenceStrength: 45, manuscriptStatus: 'clue_linked'},
            explanationAr: 'استدلال نصي متين! ربطتَ بين وصف المخطوطة كسجل ورقي قديم وبين توجيه أمين المكتبة في سجل مساء الثلاثاء بنقل السجلات القديمة إلى الخزانة العلوية الجافة.',
            misconceptionAddressedAr: null,
          },
          {
            id: 'c_main_hall',
            labelAr: 'ما زالت في القاعة الرئيسة لأن بطاقة الاستعارة أثبتت إعادة الكتب يوم الاثنين',
            nextNodeId: 'rm_corrective_main',
            tone: 'risk',
            stateDelta: {evidenceStrength: -10, wrongLeads: 1, manuscriptStatus: 'mismatch_alert'},
            explanationAr: 'انتبه للفرق الدقيق في النص: بطاقة الاستعارة تتحدث عن «كتاب تاريخ العلوم الحديث» يوم الاثنين، بينما حدثت الرطوبة مساء الثلاثاء وشملت السجلات الورقية القديمة.',
            misconceptionAddressedAr: 'الخلط بين التفاصيل السطحية للكتب الحديثة والمخطوطات القديمة.',
          },
          {
            id: 'c_taken_home',
            labelAr: 'أخذها الخطّاط إلى منزله لأن غلافها النحاسي يحتاج إلى ترميم',
            nextNodeId: 'rm_corrective_guess',
            tone: 'partial',
            stateDelta: {evidenceStrength: -5, wrongLeads: 1, manuscriptStatus: 'mismatch_alert'},
            explanationAr: 'هذا تخمين خارج النص! مذكرة الخطّاط ذكرت صراحة أن التثبيت يتم «داخل غرفة الأرشيف» ولم تشر إلى إخراج المخطوطة من المدرسة.',
            misconceptionAddressedAr: 'الاعتماد على افتراض غير مذكور في النص بدل التحقق من العبارة الدقيقة.',
          },
        ],
      },
      rm_corrective_main: {
        id: 'rm_corrective_main',
        kind: 'consequence',
        stepLabelAr: 'المرحلة ٢ · مراجعة التناقض النصي',
        titleAr: 'عدسة الأرشيف تكشف تعارضًا في التوقيت ونوع الكتاب!',
        narrationAr: 'لاحظ في لوحة الأرشيف أن تاريخ الاستعارة سبق واقعة الرطوبة بيوم كامل. أعد الربط بين سجل الثلاثاء ومذكرة الخطّاط.',
        audioClipId: 'init-rm-branch-retry',
        audioUrl: '/api/wisaa/audio/clip/init-rm-branch-retry.mp3',
        audioTier: 'studio_generated',
        transcriptAr: 'توقف قليلًا وراجع الأدلة. الملاحظة التي اخترتها لا تفسّر سبب نقل المخطوطة القديمة. قارن بين مذكرة الخطّاط وسجل المكتبة للوصول إلى الدليل الحاسم.',
        visualScene: 'manuscript_mismatch',
        evidenceCards: [],
        choices: [
          {
            id: 'c_recover_upper',
            labelAr: 'أصحّح الاستنتاج: الدليل الحاسم في بطاقة ١ و٢ يشير إلى الخزانة العلوية الجافة بغرفة الأرشيف',
            nextNodeId: 'rm_verdict_lock',
            tone: 'optimal',
            stateDelta: {evidenceStrength: 45, manuscriptStatus: 'clue_linked'},
            explanationAr: 'تصحيح موفق! عندما نقارن الزمن ونوع الوثيقة نكتشف أن الخزانة العلوية الجافة في غرفة الأرشيف هي المكان الوحيد المتوافق مع كل الشواهد.',
            misconceptionAddressedAr: 'تصحيح الخلط الزمني بالعودة إلى النص.',
          },
        ],
      },
      rm_corrective_guess: {
        id: 'rm_corrective_guess',
        kind: 'consequence',
        stepLabelAr: 'المرحلة ٢ · التحقق من حدود النص',
        titleAr: 'الاستدلال القرائي يمنع إضافة أحداث لم يذكرها النص',
        narrationAr: 'قارن بين عبارتَي «داخل غرفة الأرشيف» في بطاقة ٢ و«الخزانة العلوية الجافة» في بطاقة ١.',
        audioClipId: 'init-rm-branch-retry',
        audioUrl: '/api/wisaa/audio/clip/init-rm-branch-retry.mp3',
        audioTier: 'studio_generated',
        transcriptAr: 'توقف قليلًا وراجع الأدلة. الملاحظة التي اخترتها لا تفسّر سبب نقل المخطوطة القديمة. قارن بين مذكرة الخطّاط وسجل المكتبة للوصول إلى الدليل الحاسم.',
        visualScene: 'manuscript_mismatch',
        evidenceCards: [],
        choices: [
          {
            id: 'c_recover_archive',
            labelAr: 'أثبّت الاستنتاج بالنص: المخطوطة في الخزانة العلوية الجافة داخل غرفة الأرشيف',
            nextNodeId: 'rm_verdict_lock',
            tone: 'optimal',
            stateDelta: {evidenceStrength: 45, manuscriptStatus: 'clue_linked'},
            explanationAr: 'ممتاز! هذا هو الفرق بين التخمين والاستدلال: كل خطوة في استنتاجك الآن مسنودة بجملة صريحة من البطاقتين ١ و٢.',
            misconceptionAddressedAr: 'التمييز بين الافتراض الشخصي والدليل النصي.',
          },
        ],
      },
      rm_optimal_confirm: {
        id: 'rm_optimal_confirm',
        kind: 'consequence',
        stepLabelAr: 'المرحلة ٢ · تثبيت الدليل القاطع',
        titleAr: 'تطابقت الشواهد! افتح الخزانة العلوية لتأكيد المخطوطة',
        narrationAr: 'انظر كيف ارتفع مؤشر الاستدلال النصي وأُضيئت خزانة الأرشيف العلوية. حدّد الآن الجملة التي تجمع السبب بالمكان.',
        audioClipId: 'init-rm-branch-opt',
        audioUrl: '/api/wisaa/audio/clip/init-rm-branch-opt.mp3',
        audioTier: 'studio_generated',
        transcriptAr: 'استنتاج دقيق! لقد ربطتَ بين وجود الرطوبة قرب الرف الشرقي ومذكرة النقل إلى الخزانة العلوية الجافة. هذا هو الاستدلال القائم على دليل نصي مباشر وليس على التخمين.',
        visualScene: 'manuscript_linked',
        evidenceCards: [],
        choices: [
          {
            id: 'c_seal_verdict',
            labelAr: 'توثيق الحل: «نُقلت السجلات القديمة للخزانة العلوية الجافة حمايةً من رطوبة الرف الشرقي»',
            nextNodeId: 'rm_verdict_lock',
            tone: 'optimal',
            stateDelta: {evidenceStrength: 35, manuscriptStatus: 'restored'},
            explanationAr: 'أُعيدت الصفحة الأخيرة إلى إطار العرض بأمان! جملتك التوثيقية جمعت السبب (الرطوبة) والنتيجة (النقل إلى الخزانة العلوية الجافة).',
            misconceptionAddressedAr: null,
          },
        ],
      },
      rm_verdict_lock: {
        id: 'rm_verdict_lock',
        kind: 'ready_for_transfer',
        stepLabelAr: 'المرحلة ٣ · الاستعداد لمهمة النقل المستقلة',
        titleAr: 'اكتمل كشف المخطوطة! الآن أثبت مهارتك على نص جديد تمامًا',
        narrationAr: 'استمع لتعليمات المهمة المستقلة ثم انتقل لحل «لغز بئر الواحة القديمة» بمفردك دون تلميحات.',
        audioClipId: 'init-rm-transfer',
        audioUrl: '/api/wisaa/audio/clip/init-rm-transfer.mp3',
        audioTier: 'studio_generated',
        transcriptAr: 'أحسنت في كشف لغز المخطوطة! الآن حان وقت اختبار مهارة الاستدلال بشكل مستقل تمامًا على نص جديد كليًا: لغز بئر الواحة القديمة. اقرأ النص وحدّد الدليل النصي الدقيق دون تلميحات.',
        visualScene: 'manuscript_restored',
        evidenceCards: [],
        choices: [
          {
            id: 'c_go_transfer',
            labelAr: 'الانتقال إلى مهمة النقل المستقلة (نص جديد دون تلميحات)',
            nextNodeId: '__transfer__',
            tone: 'optimal',
            stateDelta: {manuscriptStatus: 'restored', evidenceStrength: 15},
            explanationAr: 'في مهمة النقل المستقلة تُقاس قدرتك على تطبيق مهارة الاستدلال النصي في سياق جديد كليًا دون مساعدة.',
            misconceptionAddressedAr: null,
          },
        ],
      },
    },
    transferTask: {
      id: 'rm_transfer_oasis',
      titleAr: 'مهمة النقل المستقلة: لغز بئر الواحة القديمة',
      badgeAr: 'تطبيق مستقل · سياق جديد دون تلميحات',
      passageAr: 'توقّف تدفّق الماء في قناة بئر الواحة القديمة صباح الأحد بعد عاصفة رملية استمرت يومين. فحص الأهالي مجرى الحجارة فوجدوا أن الرمال الكثيفة سدّت مدخل القناة الشمالية تمامًا، بينما بقي منسوب الماء في قاع البئر مرتفعًا ولم تجفّ العين الجوفية. وبعد تنظيف مدخل القناة عاد الماء يتدفق بانتظام نحو النخيل.',
      stemAr: 'أي جملة من النص تثبت أن سبب توقف الماء لم يكن جفاف العين الجوفية؟',
      options: [
        {id: 't1', textAr: '«استمرت العاصفة الرملية يومين قبل صباح الأحد»'},
        {id: 't2', textAr: '«بقي منسوب الماء في قاع البئر مرتفعًا ولم تجفّ العين الجوفية، بينما سدّت الرمال مدخل القناة الشمالية»'},
        {id: 't3', textAr: '«عاد الماء يتدفق نحو النخيل في المساء»'},
        {id: 't4', textAr: '«بُنيت بئر الواحة القديمة من الحجارة منذ سنوات طويلة»'},
      ],
      answerKey: 't2',
      explanationAr: 'الدليل النصي المباشر هو بقاء منسوب الماء مرتفعًا في قاع البئر وانسداد مدخل القناة الشمالية بالرمال؛ ما يثبت أن المشكلة كانت في المجرى لا في جفاف العين.',
    },
  }),

  // 2. Water-Conservation Scenario — «مهمة ترشيد المياه في مدرستنا»
  Object.freeze({
    schema: INITIATIVE_SCHEMA_VERSION,
    id: 'init-water-conservation',
    slug: 'water-conservation',
    builtin: true,
    status: 'published',
    titleAr: 'مهمة ترشيد المياه في مدرستنا',
    subtitleAr: 'محاكاة تفاعلية لقرارات الترشيد المدرسي مع مراقبة حية لمستوى الخزان واللترات والميزانية',
    subjectAr: 'العلوم والمواطنة المسؤولة',
    gradeAr: 'الخامس والسادس الابتدائي / الأول المتوسط',
    skillId: 'water-conservation-systems',
    skillAr: 'تحليل أثر التدخلات البيئية والكفاءة المائية مقابل التكلفة',
    theme: 'water',
    soundTreatment: 'water_droplet',
    estimatedMinutes: 6,
    contentNoticeAr: 'مبادرة علمية تفاعلية أصلية من منصة وِساع — قيم المحاكاة تعليمية استرشادية غير رسمية.',
    opening: {
      skippable: true,
      eyebrowAr: 'مبادرة العلوم والمواطنة · محاكاة حيّة',
      headlineAr: 'خزان المدرسة عند ٣٨٪ والاستهلاك اليومي بلغ ٢,٤٠٠ لتر!',
      sceneCaptionAr: 'لديك ميزانية ١,٢٠٠ ريال لخطة الترشيد. اختر تدخلك، وراقب تغير مستوى الخزان والتسرب والوفورات فورًا.',
      visualKey: 'water_opening',
      audioClipId: 'init-wc-open',
      audioUrl: '/api/wisaa/audio/clip/init-wc-open.mp3',
      audioTier: 'studio_generated',
      transcriptAr: 'مرحبًا يا بطل الاستدامة! يستهلك مبنى مدرستنا ألفين وأربعمئة لتر من المياه يوميًا، وقد انخفض مستوى الخزان العلوي إلى ثمانية وثلاثين بالمئة، ولدينا ميزانية قدرها ألف ومئتا ريال فقط. قرارك اليوم سيغيّر قراءات الخزان والوفورات مباشرة.',
      ctaLabelAr: 'ابدأ المحاكاة بالصوت',
      skipLabelAr: 'تخطّي المقدمة إلى لوحة الخزان',
    },
    initialState: {
      tankLevelPct: 38,
      litersSavedDaily: 0,
      budgetRemainingSar: 1200,
      sustainabilityScore: 30,
      pipeLeakActive: 1, // 1 = dripping leak visible, 0 = sealed
      evaporationLevel: 'high', // high | medium | low
    },
    meters: [
      {key: 'tankLevelPct', labelAr: 'مستوى الخزان العلوي', min: 0, max: 100, unitAr: '%', tone: 'sky'},
      {key: 'litersSavedDaily', labelAr: 'الوفورات اليومية', min: 0, max: 1300, unitAr: 'لتر/يوم', tone: 'emerald'},
      {key: 'budgetRemainingSar', labelAr: 'الميزانية المتبقية', min: 0, max: 1200, unitAr: 'ريال', tone: 'amber'},
      {key: 'sustainabilityScore', labelAr: 'مؤشر الاستدامة', min: 0, max: 100, unitAr: 'نقطة', tone: 'teal'},
    ],
    startNodeId: 'wc_intervention_1',
    nodes: {
      wc_intervention_1: {
        id: 'wc_intervention_1',
        kind: 'decision',
        stepLabelAr: 'المرحلة ١ · اختيار التدخل المائي للأسبوع الأول',
        titleAr: 'أي تدخل مدرسي تبدأ به ضمن ميزانية ١,٢٠٠ ريال؟',
        narrationAr: 'قارن بين الأثر اليومي باللترات والتكلفة بالريال، ثم اختر التدخل وراقب لوحة الخزان والأنابيب فورًا.',
        audioClipId: 'init-wc-step1',
        audioUrl: '/api/wisaa/audio/clip/init-wc-step1.mp3',
        audioTier: 'studio_generated',
        transcriptAr: 'أمامك ثلاثة تدخلات ممكنة للأسبوع الأول: إصلاح التسرب مع تركيب مهويات ترشيد، أو الاكتفاء بحملة ملصقات توعوية، أو استبدال شبكة الحديقة بالكامل. قارن الأثر المائي بالتكلفة قبل اختيارك، وراقب تغير الخزان فورًا.',
        visualScene: 'water_tank_alert',
        evidenceCards: [
          {
            id: 'wc_data_leak',
            tagAr: 'تقرير الصيانة',
            titleAr: 'تسرب أنابيب المغاسل',
            excerptAr: 'يهدر ٣ صمامات تالفة نحو ٥٤٠ لترًا يوميًا حتى خارج أوقات الدوام، وتقلّل المهويات التدفق بنسبة ٣٥٪ دون إضعاف الغسل.',
            highlightAr: 'التكلفة التقديرية للإصلاح والمهويات: ٤٥٠ ريالًا',
          },
          {
            id: 'wc_data_garden',
            tagAr: 'سجل الحديقة',
            titleAr: 'توقيت ري الأشجار',
            excerptAr: 'يُشغَّل الرشاش حاليًا الساعة ١٢:٣٠ ظهرًا مما يرفع فاقد التبخر الشمسي؛ تغيير التوقيت إلى الفجر لا يكلّف ميزانية كبيرة.',
            highlightAr: 'استبدال الشبكة بالكامل يكلّف ١,١٠٠ ريال',
          },
        ],
        choices: [
          {
            id: 'c_aerators_repair',
            labelAr: 'إصلاح تسرب دورات المياه + تركيب مهويات ترشيد (التكلفة ٤٥٠ ريالًا · توفير مرتفع)',
            nextNodeId: 'wc_heat_week',
            tone: 'optimal',
            stateDelta: {
              tankLevelPct: 34,
              litersSavedDaily: 820,
              budgetRemainingSar: -450,
              sustainabilityScore: 36,
              pipeLeakActive: 0,
            },
            explanationAr: 'اختيار عالي الكفاءة! توقف التسرب المستمر فورًا (لاحظ اختفاء القطرات من الأنبوب)، ووفّرت المدرسة ٨٢٠ لترًا يوميًا (~١٫٨٢ لتر لكل ريال) مع بقاء ٧٥٠ ريالًا للمرحلة التالية.',
            misconceptionAddressedAr: null,
          },
          {
            id: 'c_posters_only',
            labelAr: 'حملة ملصقات توعوية فقط دون إصلاح الصمامات (التكلفة ١٥٠ ريالًا)',
            nextNodeId: 'wc_branch_leak_followup',
            tone: 'partial',
            stateDelta: {
              tankLevelPct: 8,
              litersSavedDaily: 210,
              budgetRemainingSar: -150,
              sustainabilityScore: 12,
              pipeLeakActive: 1,
            },
            explanationAr: 'التوعية مفيدة لكنها لا توقف تسربًا ميكانيكيًا في الأنابيب! لاحظ في الرسم استمرار تسرب القطرات وبقاء الخزان دون ٥٠٪ لأن ٥٤٠ لترًا تُهدر يوميًا تلقائيًا.',
            misconceptionAddressedAr: 'الاعتقاد أن التوعية السلوكية وحدها تعالج الهدر الفني المستمر.',
          },
          {
            id: 'c_garden_overhaul',
            labelAr: 'استبدال كامل شبكة الحديقة بنظام آلي مكلف (التكلفة ١,١٠٠ ريال)',
            nextNodeId: 'wc_branch_budget_crunch',
            tone: 'risk',
            stateDelta: {
              tankLevelPct: 16,
              litersSavedDaily: 380,
              budgetRemainingSar: -1100,
              sustainabilityScore: 18,
              pipeLeakActive: 1,
            },
            explanationAr: 'استنفد هذا القرار ٩٢٪ من الميزانية (بقي ١٠٠ ريال فقط!) مقابل كفاءة منخفضة (٠٫٣٥ لتر/ريال)، وما زال تسرب المغاسل مستمرًا دون ميزانية كافية لإصلاحه بالكامل.',
            misconceptionAddressedAr: 'الخلط بين أعلى تكلفة وأعلى أثر بيئي دون حساب العائد لكل ريال.',
          },
        ],
      },
      wc_branch_leak_followup: {
        id: 'wc_branch_leak_followup',
        kind: 'consequence',
        stepLabelAr: 'المرحلة ٢ · استجابة لاستمرار التسرب',
        titleAr: 'التنبيه الميداني: أنبوب المغاسل ما زال يقطر ٥٤٠ لترًا يوميًا!',
        narrationAr: 'لديك ١,٠٥٠ ريالًا متبقية. يمكنك الآن معالجة السبب الجذري بتركيب الصمامات والمهويات قبل موجة الحر.',
        audioClipId: 'init-wc-consequence',
        audioUrl: '/api/wisaa/audio/clip/init-wc-consequence.mp3',
        audioTier: 'studio_generated',
        transcriptAr: 'راقب لوحة القياس! كل قرار يترك أثرًا ملموسًا في الخزان والميزانية ومؤشر الاستدامة. الآن ننتقل إلى تحدي الأسبوع الحار لاختيار طريقة الري التي تقلّل التبخر وتحافظ على استمرارية الترشيد.',
        visualScene: 'water_leak_warning',
        evidenceCards: [],
        choices: [
          {
            id: 'c_emergency_repair',
            labelAr: 'إصلاح الصمامات التالفة وتركيب المهويات الآن (٤٥٠ ريالًا) لدمج الصيانة مع التوعية',
            nextNodeId: 'wc_heat_week',
            tone: 'optimal',
            stateDelta: {
              tankLevelPct: 28,
              litersSavedDaily: 610,
              budgetRemainingSar: -450,
              sustainabilityScore: 28,
              pipeLeakActive: 0,
            },
            explanationAr: 'قرار تصحيحي رائع! دمج التوعية مع الصيانة أوقف التسرب ورفع الخزان فوق ٧٠٪.',
            misconceptionAddressedAr: 'التكامل بين الصيانة الفنية والتوعية السلوكية.',
          },
        ],
      },
      wc_branch_budget_crunch: {
        id: 'wc_branch_budget_crunch',
        kind: 'consequence',
        stepLabelAr: 'المرحلة ٢ · إدارة الميزانية المحدودة (١٠٠ ريال فقط)',
        titleAr: 'الميزانية شارفت على النفاد — كيف تعوّض الأثر بأقل تكلفة؟',
        narrationAr: 'لم يتبقَّ سوى ١٠٠ ريال، لذا نحتاج إلى حل صيانة سريع منخفض التكلفة لإغلاق الصمام الأكثر تسربًا.',
        audioClipId: 'init-wc-consequence',
        audioUrl: '/api/wisaa/audio/clip/init-wc-consequence.mp3',
        audioTier: 'studio_generated',
        transcriptAr: 'راقب لوحة القياس! كل قرار يترك أثرًا ملموسًا في الخزان والميزانية ومؤشر الاستدامة. الآن ننتقل إلى تحدي الأسبوع الحار لاختيار طريقة الري التي تقلّل التبخر وتحافظ على استمرارية الترشيد.',
        visualScene: 'water_budget_alert',
        evidenceCards: [],
        choices: [
          {
            id: 'c_lowcost_gaskets',
            labelAr: 'شراء حشوات مطاطية منخفضة التكلفة (٩٠ ريالًا) وتشكيل فريق طلابي لمراقبة الصنابير',
            nextNodeId: 'wc_heat_week',
            tone: 'partial',
            stateDelta: {
              tankLevelPct: 14,
              litersSavedDaily: 340,
              budgetRemainingSar: -90,
              sustainabilityScore: 20,
              pipeLeakActive: 0,
            },
            explanationAr: 'تدارك ذكي ضمن الميزانية المتاحة! خفضت الهدر وأوقفت التسرب، وتعلمت أهمية مقارنة الوفورات لكل ريال قبل الإنفاق الكبير.',
            misconceptionAddressedAr: 'تحليل التكلفة مقابل الأثر عند محدودية الموارد.',
          },
        ],
      },
      wc_heat_week: {
        id: 'wc_heat_week',
        kind: 'decision',
        stepLabelAr: 'المرحلة ٣ · تحدي الأسبوع الحار وتقليل التبخر',
        titleAr: 'ارتفعت الحرارة إلى ٤٢°م — كيف تدير ريّ حديقة المدرسة؟',
        narrationAr: 'اختر استراتيجية الري المناسبة ولاحظ كيف ينعكس فاقد التبخر مباشرة على مستوى الخزان ومؤشر الاستدامة.',
        audioClipId: 'init-wc-consequence',
        audioUrl: '/api/wisaa/audio/clip/init-wc-consequence.mp3',
        audioTier: 'studio_generated',
        transcriptAr: 'راقب لوحة القياس! كل قرار يترك أثرًا ملموسًا في الخزان والميزانية ومؤشر الاستدامة. الآن ننتقل إلى تحدي الأسبوع الحار لاختيار طريقة الري التي تقلّل التبخر وتحافظ على استمرارية الترشيد.',
        visualScene: 'water_irrigation',
        evidenceCards: [],
        choices: [
          {
            id: 'c_dawn_drip',
            labelAr: 'جدولة الري بالتنقيط وقت الفجر + توجيه مياه تكثيف المكيفات للأشجار (توفير ٣٦٠ لترًا/يوم)',
            nextNodeId: 'wc_ready_transfer',
            tone: 'optimal',
            stateDelta: {
              tankLevelPct: 18,
              litersSavedDaily: 360,
              sustainabilityScore: 26,
              evaporationLevel: 'low',
            },
            explanationAr: 'إتقان علمي ممتاز! الري وقت الفجر يخفض حرارة السطح فيقل التبخر بشكل كبير، وإعادة استخدام مياه تكثيف المكيفات تمنح الأشجار مصدرًا مستدامًا.',
            misconceptionAddressedAr: null,
          },
          {
            id: 'c_noon_sprinkler',
            labelAr: 'إبقاء الري بالرش وقت الظهيرة لترطيب ساحة المدرسة (فاقد تبخر مرتفع)',
            nextNodeId: 'wc_ready_transfer',
            tone: 'risk',
            stateDelta: {
              tankLevelPct: -10,
              litersSavedDaily: -120,
              sustainabilityScore: -10,
              evaporationLevel: 'high',
            },
            explanationAr: 'عند الظهيرة يتبخر جزء كبير من رذاذ الماء في الهواء قبل وصوله للجذور، مما يخفض مستوى الخزان ويهدر جهد الترشيد السابق.',
            misconceptionAddressedAr: 'أثر ارتفاع درجة الحرارة وسرعة التبخر على كفاءة الري.',
          },
          {
            id: 'c_evening_short',
            labelAr: 'نقل الري إلى بعد الغروب وتقليل مدته إلى النصف (توفير ٢٢٠ لترًا/يوم)',
            nextNodeId: 'wc_ready_transfer',
            tone: 'partial',
            stateDelta: {
              tankLevelPct: 11,
              litersSavedDaily: 220,
              sustainabilityScore: 16,
              evaporationLevel: 'medium',
            },
            explanationAr: 'خطوة إيجابية خفضت التبخر بوضوح! ولو أُضيف لها الاستفادة من مياه تكثيف المكيفات لارتفعت الاستدامة إلى الحد الأعلى.',
            misconceptionAddressedAr: null,
          },
        ],
      },
      wc_ready_transfer: {
        id: 'wc_ready_transfer',
        kind: 'ready_for_transfer',
        stepLabelAr: 'المرحلة ٤ · الاستعداد لمهمة النقل المستقلة',
        titleAr: 'اكتملت خطة المدرسة! طبّق المبدأ الآن في موقف منزلي جديد',
        narrationAr: 'استمع لتعليمات المهمة المستقلة ثم حلّل حالة الخزان المنزلي الجديد بمفردك دون تلميحات.',
        audioClipId: 'init-wc-transfer',
        audioUrl: '/api/wisaa/audio/clip/init-wc-transfer.mp3',
        audioTier: 'studio_generated',
        transcriptAr: 'عمل رائع في إدارة موارد المدرسة! الآن طبّق المبدأ العلمي نفسه بمفردك في موقف منزلي جديد: خزان سعته ألف وخمسمئة لتر وميزانية أربعمئة ريال، فما التدخل الأعلى أثرًا لكل ريال ولماذا؟',
        visualScene: 'water_balanced',
        evidenceCards: [],
        choices: [
          {
            id: 'c_wc_go_transfer',
            labelAr: 'الانتقال إلى مهمة النقل المستقلة (موقف منزلي جديد دون تلميحات)',
            nextNodeId: '__transfer__',
            tone: 'optimal',
            stateDelta: {},
            explanationAr: 'الآن نختبر قدرتك المستقلة على موازنة الأثر المائي والتكلفة ومنع التبخر في موقف جديد.',
            misconceptionAddressedAr: null,
          },
        ],
      },
    },
    transferTask: {
      id: 'wc_transfer_home',
      titleAr: 'مهمة النقل المستقلة: خطة ترشيد خزان منزلي',
      badgeAr: 'تطبيق مستقل · أرقام وموقف جديد دون تلميحات',
      passageAr: 'في منزل سعة خزانه ١,٥٠٠ لتر وميزانيته ٤٠٠ ريال فقط: يوجد صنبور فناء يسرب ٣٠٠ لتر يوميًا وتكلفة إصلاحه ١٢٠ ريالًا، كما تُروى شجيرات الفناء الساعة ١ ظهرًا فتفقد ١٤٠ لترًا بالتبخر (بينما تغيير موعد الري إلى الفجر مجاني)، وتوجد فكرة شراء مؤقت إلكتروني بـ ٣٨٠ ريالًا يوفّر ٨٠ لترًا يوميًا.',
      stemAr: 'ما الخيار الأعلى أثرًا مائيًا وماليًا وفق البيانات السابقة؟',
      options: [
        {id: 'w1', textAr: 'شراء المؤقت الإلكتروني بـ ٣٨٠ ريالًا أولًا لأنه الأحدث تقنيًا'},
        {id: 'w2', textAr: 'إصلاح الصنبور المسرّب بـ ١٢٠ ريالًا + نقل الري إلى الفجر مجانًا (يوفّر ٤٤٠ لترًا يوميًا مع بقاء ٢٨٠ ريالًا)'},
        {id: 'w3', textAr: 'توزيع نشرات ورقية داخل المنزل فقط دون إصلاح الصنبور أو تعديل وقت الري'},
        {id: 'w4', textAr: 'إيقاف ري الشجيرات تمامًا وترك الصنبور يسرّب لتوفير تكلفة الصيانة'},
      ],
      answerKey: 'w2',
      explanationAr: 'إصلاح الصنبور (٣٠٠ لتر/يوم بـ ١٢٠ ريالًا = ٢٫٥ لتر لكل ريال) مع نقل الري إلى الفجر مجانًا (يوقف ١٤٠ لترًا من التبخر الشمسي) يحقق أعلى توفير يومي (٤٤٠ لترًا) بأقل تكلفة ويُبقي ٢٨٠ ريالًا من الميزانية.',
    },
  }),
]);

export const FLAGSHIP_BY_ID = new Map(FLAGSHIP_INITIATIVES.map(i => [i.id, i]));

/**
 * Strips answer keys & secret transfer grading fields before sending an initiative to learners.
 */
export function publicInitiativeView(init) {
  if (!init) return null;
  const pubTransfer = init.transferTask
    ? {
      id: init.transferTask.id,
      titleAr: init.transferTask.titleAr,
      badgeAr: init.transferTask.badgeAr,
      passageAr: init.transferTask.passageAr,
      stemAr: init.transferTask.stemAr,
      options: (init.transferTask.options || []).map(o => ({id: o.id, textAr: o.textAr})),
    }
    : null;
  return {
    schema: init.schema || INITIATIVE_SCHEMA_VERSION,
    id: init.id,
    slug: init.slug || init.id,
    builtin: Boolean(init.builtin),
    status: init.status || 'published',
    titleAr: init.titleAr,
    subtitleAr: init.subtitleAr,
    subjectAr: init.subjectAr,
    gradeAr: init.gradeAr,
    skillId: init.skillId,
    skillAr: init.skillAr,
    theme: init.theme || 'civic',
    soundTreatment: init.soundTreatment || 'forest_chime',
    estimatedMinutes: Number(init.estimatedMinutes) || 5,
    contentNoticeAr: init.contentNoticeAr || 'مبادرة تعليمية تفاعلية من إعداد المعلم داخل منصة وِساع.',
    opening: init.opening,
    initialState: init.initialState,
    meters: init.meters,
    startNodeId: init.startNodeId,
    nodes: init.nodes,
    transferTask: pubTransfer,
    scopeId: init.scopeId || null,
    ownerId: init.ownerId || null,
    createdAt: init.createdAt || null,
  };
}

/**
 * Applies a stateDelta from a choice onto current state vector, clamping meter keys cleanly.
 */
export function applyInitiativeStateDelta(currentState, stateDelta, meters = []) {
  const next = {...(currentState || {})};
  const meterByKey = new Map((meters || []).map(m => [m.key, m]));
  for (const [k, delta] of Object.entries(stateDelta || {})) {
    if (typeof delta === 'number' && Number.isFinite(delta)) {
      const m = meterByKey.get(k);
      // Keys representing binary flags like pipeLeakActive are set directly when 0/1 and not in meters
      if (!m && (k === 'pipeLeakActive' || k.startsWith('flag_'))) {
        next[k] = delta;
      } else {
        const prev = Number(next[k]) || 0;
        let val = prev + delta;
        if (m) {
          if (Number.isFinite(m.min)) val = Math.max(m.min, val);
          if (Number.isFinite(m.max)) val = Math.min(m.max, val);
        }
        next[k] = Math.round(val * 100) / 100;
      }
    } else if (typeof delta === 'string' || typeof delta === 'boolean') {
      next[k] = delta;
    }
  }
  return next;
}

/**
 * Deterministic server-side grading for the fresh independent transfer task.
 */
export function gradeTransferTask(initiative, choiceId) {
  const task = initiative?.transferTask;
  if (!task) {
    return {attempted: false, passed: false, score: 0, maxScore: 1, explanationAr: ''};
  }
  const picked = String(choiceId || '').trim();
  const validOpt = (task.options || []).find(o => o.id === picked);
  const passed = Boolean(validOpt && picked === task.answerKey);
  return {
    attempted: Boolean(validOpt),
    choiceId: picked,
    choiceTextAr: validOpt?.textAr || '',
    passed,
    score: passed ? 1 : 0,
    maxScore: 1,
    independent: true,
    correctOptionId: task.answerKey,
    explanationAr: task.explanationAr || '',
  };
}

/**
 * Upgraded Initiative Generator: converts teacher form/blueprint payload into a validated
 * canonical `wisaa.initiative.v1` stored initiative that runs on the exact same shared player
 * (skippable opening, narration with captions/mute/honest provenance, branching decision,
 * observable visual meters, explanatory feedback, and fresh independent transfer task).
 */
export function buildCustomInitiative(input, {id, scopeId, ownerId, now = Date.now()} = {}) {
  const titleAr = clip(input?.titleAr, 140);
  if (titleAr.length < 4) {
    return {ok: false, error: 'title_required', messageAr: 'اكتب عنوان المبادرة (٤ أحرف على الأقل).'};
  }
  const subjectAr = clip(input?.subjectAr, 80) || 'النشاط والمبادرات المدرسية';
  const gradeAr = clip(input?.gradeAr, 80) || 'المرحلة الابتدائية والمتوسطة';
  const skillAr = clip(input?.skillAr, 140) || 'اتخاذ القرار المبني على الدليل العلمي';
  const theme = Object.hasOwn(INITIATIVE_THEMES, input?.theme) ? input.theme : 'civic';
  const openingText = clip(input?.openingText, 600);
  if (openingText.length < 12) {
    return {ok: false, error: 'opening_required', messageAr: 'اكتب نص مشهد البداية (١٢ حرفًا على الأقل) ليُعرض ويُقرأ للمتعلم.'};
  }
  const decisionPrompt = clip(input?.decisionPrompt, 500);
  if (decisionPrompt.length < 10) {
    return {ok: false, error: 'decision_prompt_required', messageAr: 'اكتب موقف القرار التفرّعي للمتعلم (١٠ أحرف على الأقل).'};
  }
  const optimalLabel = clip(input?.optimalChoiceLabel, 240);
  const optimalExplain = clip(input?.optimalExplanation, 500);
  const altLabel = clip(input?.altChoiceLabel, 240);
  const altExplain = clip(input?.altExplanation, 500);
  if (optimalLabel.length < 4 || altLabel.length < 4) {
    return {ok: false, error: 'choices_required', messageAr: 'أدخل خيارين متمايزين على الأقل للقرار التفرّعي.'};
  }
  const transferStem = clip(input?.transferStem, 400);
  const transferPassage = clip(input?.transferPassage, 800);
  const transferCorrect = clip(input?.transferCorrectOption, 240);
  const transferWrong1 = clip(input?.transferWrongOption1, 240);
  const transferWrong2 = clip(input?.transferWrongOption2, 240);
  if (transferStem.length < 8 || transferCorrect.length < 2 || transferWrong1.length < 2) {
    return {ok: false, error: 'transfer_task_required', messageAr: 'أضف مهمة نقل مستقلة جديدة بسؤال وخيار صحيح وخيار بديل على الأقل.'};
  }

  const meterLabelAr = clip(input?.meterLabelAr, 60) || 'مؤشر أثر المبادرة';
  const meterUnitAr = clip(input?.meterUnitAr, 24) || '%';
  const initId = id || `init_c_${slugifyId(titleAr).slice(0, 18)}_${Math.trunc(now).toString(36).slice(-6)}`;

  const transferOptions = [
    {id: 'opt_a', textAr: transferCorrect},
    {id: 'opt_b', textAr: transferWrong1},
    ...(transferWrong2 ? [{id: 'opt_c', textAr: transferWrong2}] : []),
  ];
  // Deterministic non-first placement when 3 options exist so correct answer isn't always first
  const orderedTransfer = transferOptions.length === 3
    ? [transferOptions[1], transferOptions[0], transferOptions[2]]
    : [transferOptions[1], transferOptions[0]];

  const initiative = {
    schema: INITIATIVE_SCHEMA_VERSION,
    id: initId,
    slug: initId,
    builtin: false,
    status: 'published',
    scopeId: scopeId || null,
    ownerId: ownerId || null,
    createdAt: now,
    titleAr,
    subtitleAr: clip(input?.subtitleAr, 200) || `مبادرة تفاعلية في ${subjectAr} — ${skillAr}`,
    subjectAr,
    gradeAr,
    skillId: `custom-${slugifyId(skillAr).slice(0, 28)}`,
    skillAr,
    theme,
    soundTreatment: INITIATIVE_THEMES[theme].soundTreatment,
    estimatedMinutes: Math.min(20, Math.max(3, Number(input?.estimatedMinutes) || 5)),
    contentNoticeAr: 'مبادرة تفاعلية من إعداد المعلم داخل منصة وِساع — السرد الصوتي يعمل بنطق الجهاز المؤقت حتى رفع تسجيل بشري.',
    opening: {
      skippable: true,
      eyebrowAr: `مبادرة تفاعلية · ${subjectAr}`,
      headlineAr: titleAr,
      sceneCaptionAr: openingText,
      visualKey: theme === 'water' ? 'water_opening' : 'manuscript_opening',
      audioClipId: null,
      audioUrl: null,
      audioTier: 'device_fallback',
      transcriptAr: openingText,
      ctaLabelAr: 'ابدأ المبادرة بالصوت',
      skipLabelAr: 'تخطّي المقدمة',
    },
    initialState: {
      impactScore: 35,
      evidenceChecks: 0,
      customStatus: 'exploring',
    },
    meters: [
      {key: 'impactScore', labelAr: meterLabelAr, min: 0, max: 100, unitAr: meterUnitAr, tone: 'emerald'},
      {key: 'evidenceChecks', labelAr: 'خطوات التحقق', min: 0, max: 3, unitAr: 'خطوات', tone: 'sky'},
    ],
    startNodeId: 'step_decision',
    nodes: {
      step_decision: {
        id: 'step_decision',
        kind: 'decision',
        stepLabelAr: 'المرحلة ١ · اتخاذ القرار التفاعلي',
        titleAr: titleAr,
        narrationAr: decisionPrompt,
        audioClipId: null,
        audioUrl: null,
        audioTier: 'device_fallback',
        transcriptAr: decisionPrompt,
        visualScene: theme === 'water' ? 'water_tank_alert' : 'manuscript_desk',
        evidenceCards: input?.evidenceCardText
          ? [{
            id: 'card_custom_1',
            tagAr: 'بطاقة معطيات',
            titleAr: clip(input?.evidenceCardTitle, 80) || 'دليل الموقف',
            excerptAr: clip(input?.evidenceCardText, 400),
            highlightAr: skillAr,
          }]
          : [],
        choices: [
          {
            id: 'c_optimal',
            labelAr: optimalLabel,
            nextNodeId: 'step_optimal_out',
            tone: 'optimal',
            stateDelta: {impactScore: 55, evidenceChecks: 2, customStatus: 'resolved'},
            explanationAr: optimalExplain || 'اختيار مدعوم بالدليل ويحقق أعلى أثر إيجابي في مؤشر المبادرة.',
            misconceptionAddressedAr: null,
          },
          {
            id: 'c_alt',
            labelAr: altLabel,
            nextNodeId: 'step_alt_retry',
            tone: 'partial',
            stateDelta: {impactScore: 10, evidenceChecks: 1, customStatus: 'needs_adjustment'},
            explanationAr: altExplain || 'هذا الخيار يحقق أثرًا محدودًا فقط؛ راجع المعطيات وجرّب التعديل الموجه.',
            misconceptionAddressedAr: 'مراجعة أثر القرار البديل قبل الاعتماد.',
          },
        ],
      },
      step_alt_retry: {
        id: 'step_alt_retry',
        kind: 'consequence',
        stepLabelAr: 'المرحلة ٢ · مراجعة الأثر والتصحيح',
        titleAr: 'لاحظ مؤشر الأثر ثم عدّل قرارك',
        narrationAr: altExplain || 'قارن بين أثر الخيارين ثم انتقل للحل الأكثر فاعلية.',
        audioClipId: null,
        audioUrl: null,
        audioTier: 'device_fallback',
        transcriptAr: altExplain || 'قارن بين أثر الخيارين ثم انتقل للحل الأكثر فاعلية.',
        visualScene: theme === 'water' ? 'water_leak_warning' : 'manuscript_mismatch',
        evidenceCards: [],
        choices: [
          {
            id: 'c_correct_path',
            labelAr: `تعديل القرار: ${optimalLabel}`,
            nextNodeId: 'step_optimal_out',
            tone: 'optimal',
            stateDelta: {impactScore: 45, evidenceChecks: 1, customStatus: 'resolved'},
            explanationAr: optimalExplain || 'تعديل موفق رفع مؤشر الأثر إلى المستوى المستهدف.',
            misconceptionAddressedAr: 'التصحيح المبني على ملاحظة الأثر.',
          },
        ],
      },
      step_optimal_out: {
        id: 'step_optimal_out',
        kind: 'ready_for_transfer',
        stepLabelAr: 'المرحلة ٣ · التهيئة لمهمة النقل المستقلة',
        titleAr: 'ارتفع مؤشر الأثر! الآن طبّق المهارة في موقف جديد بمفردك',
        narrationAr: 'انتقل الآن إلى مهمة النقل المستقلة لإثبات إتقانك للمفهوم في سياق جديد دون تلميحات.',
        audioClipId: null,
        audioUrl: null,
        audioTier: 'device_fallback',
        transcriptAr: 'انتقل الآن إلى مهمة النقل المستقلة لإثبات إتقانك للمفهوم في سياق جديد دون تلميحات.',
        visualScene: theme === 'water' ? 'water_balanced' : 'manuscript_restored',
        evidenceCards: [],
        choices: [
          {
            id: 'c_to_transfer',
            labelAr: 'الانتقال إلى مهمة النقل المستقلة',
            nextNodeId: '__transfer__',
            tone: 'optimal',
            stateDelta: {evidenceChecks: 1},
            explanationAr: 'مهمة النقل المستقلة تقيس الفهم في موقف جديد كليًا.',
            misconceptionAddressedAr: null,
          },
        ],
      },
    },
    transferTask: {
      id: `${initId}_transfer`,
      titleAr: clip(input?.transferTitleAr, 120) || 'مهمة النقل المستقلة (موقف جديد)',
      badgeAr: 'تطبيق مستقل · دون تلميحات',
      passageAr: transferPassage || '',
      stemAr: transferStem,
      options: orderedTransfer,
      answerKey: 'opt_a',
      explanationAr: clip(input?.transferExplanationAr, 400) || optimalExplain || 'الإجابة الصحيحة تطبق المبدأ نفسه بدقة في الموقف الجديد.',
    },
  };

  return {ok: true, initiative};
}
