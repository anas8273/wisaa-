// Original English Language Lab Content for Wisa'a (وِساع) — internal authoring review only
// Covers: 26 Letters (A-Z / a-z) + stroke guides, Phonics & minimal pairs,
// Curriculum Vocabulary & Flashcards, and structured rounds for We Can / Top Goal / Super Goal / Mega Goal.
// Note: Original platform-authored items; does NOT copy competitor audio, images, or proprietary banks.
// Vocabulary is ORIGINAL platform content aligned to unit TOPICS only — not copied from the textbooks and NOT
// verified against the licensed textbook word lists. It needs SME + licensing review before any curriculum-alignment
// claim. (The earlier header word "Reviewed" meant internal authoring review only; no human SME approval is recorded.)

export const LANGUAGE_LAB_DISCLAIMER_AR = 'المفردات محتوى أصلي من إعداد المنصة يتوافق مع موضوعات الوحدات فقط، وليست منسوخة من الكتاب المدرسي ولم تُطابق مع قوائم مفرداته المرخصة؛ تحتاج مراجعة مختص وتحققًا من الترخيص قبل ادعاء المواءمة مع المنهج.';
export const AUDIO_TIER_POLICY_AR = 'تعتمد المنصة سياسة صدق صوتي من ٣ مستويات: (١) تسجيل بشري معتمد، (٢) تسجيل استوديو حقيقي (MP3)، و(٣) نطق تلقائي من المتصفح كبديل مؤقت لحين رفع تسجيل بشري.';
const bookDisclaimer = title => `مفردات «${title}» هنا أصلية من إعداد المنصة ومتوافقة مع موضوع الوحدة فقط، وليست منسوخة من الكتاب ولا تمثل قائمة مفرداته؛ تحتاج مراجعة مختص وتحققًا من الترخيص قبل ادعاء المواءمة مع المنهج.`;

export function audioClipSlug(text) {
  return String(text || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
}
export function letterAudioClipId(upper) {
  const s = audioClipSlug(upper);
  return s ? `wl-letter-${s}` : '';
}
export function phonemeAudioClipId(id) {
  const s = audioClipSlug(id);
  return s ? `wl-sound-${s}` : '';
}
export function wordAudioClipId(word) {
  const s = audioClipSlug(word);
  return s ? `wl-word-${s}` : '';
}

export const ALPHABET_DATA = [
  { upper: 'A', lower: 'a', name: 'A', phonics: '/æ/', word: 'Apple', meaningAr: 'تفاحة', strokeGuide: 'ابدأ من القمة نزولًا لليسار ثم لليمين ثم خط أفقي في الوسط' },
  { upper: 'B', lower: 'b', name: 'B', phonics: '/b/', word: 'Book', meaningAr: 'كتاب', strokeGuide: 'خط عمودي لأسفل ثم قوسان لليمين' },
  { upper: 'C', lower: 'c', name: 'C', phonics: '/k/', word: 'Cat', meaningAr: 'قطة', strokeGuide: 'قوس مفتوح لليمين من الأعلى إلى الأسفل' },
  { upper: 'D', lower: 'd', name: 'D', phonics: '/d/', word: 'Desk', meaningAr: 'مكتب', strokeGuide: 'خط عمودي لأسفل ثم قوس كبير متصل لليمين' },
  { upper: 'E', lower: 'e', name: 'E', phonics: '/e/', word: 'Egg', meaningAr: 'بيضة', strokeGuide: 'خط عمودي وثلاثة خطوط أفقية قصيرة' },
  { upper: 'F', lower: 'f', name: 'F', phonics: '/f/', word: 'Fish', meaningAr: 'سمكة', strokeGuide: 'خط عمودي وخطان أفقيان أعلى ووسط' },
  { upper: 'G', lower: 'g', name: 'G', phonics: '/g/', word: 'Gate', meaningAr: 'بوابة', strokeGuide: 'قوس كحرف C ثم شرطة داخلية' },
  { upper: 'H', lower: 'h', name: 'H', phonics: '/h/', word: 'House', meaningAr: 'منزل', strokeGuide: 'خطان عموديان وخط أفقي يصل بينهما' },
  { upper: 'I', lower: 'i', name: 'I', phonics: '/ɪ/', word: 'Ink', meaningAr: 'حبر', strokeGuide: 'خط عمودي بقاعدتين أفقيتين' },
  { upper: 'J', lower: 'j', name: 'J', phonics: '/dʒ/', word: 'Jar', meaningAr: 'جرة', strokeGuide: 'خط عمودي ينحني لليسار في الأسفل' },
  { upper: 'K', lower: 'k', name: 'K', phonics: '/k/', word: 'Key', meaningAr: 'مفتاح', strokeGuide: 'خط عمودي وذراعان مائلان من الوسط' },
  { upper: 'L', lower: 'l', name: 'L', phonics: '/l/', word: 'Lamp', meaningAr: 'مصباح', strokeGuide: 'خط عمودي لأسفل ثم خط أفقي لليمين' },
  { upper: 'M', lower: 'm', name: 'M', phonics: '/m/', word: 'Moon', meaningAr: 'قمر', strokeGuide: 'عمودان يصل بينهما شكل V في الأعلى' },
  { upper: 'N', lower: 'n', name: 'N', phonics: '/n/', word: 'Notebook', meaningAr: 'دفتر', strokeGuide: 'عمود ثم خط مائل لأسفل ثم عمود لأعلى' },
  { upper: 'O', lower: 'o', name: 'O', phonics: '/ɒ/', word: 'Orange', meaningAr: 'برتقالة', strokeGuide: 'دائرة مغلقة تبدأ من الأعلى عكس عقارب الساعة' },
  { upper: 'P', lower: 'p', name: 'P', phonics: '/p/', word: 'Pen', meaningAr: 'قلم', strokeGuide: 'خط عمودي وقوس علوي لليمين' },
  { upper: 'Q', lower: 'q', name: 'Q', phonics: '/kw/', word: 'Queen', meaningAr: 'ملكة', strokeGuide: 'دائرة مغلقة مع شرطة مائلة أسفل اليمين' },
  { upper: 'R', lower: 'r', name: 'R', phonics: '/r/', word: 'Ruler', meaningAr: 'مسطرة', strokeGuide: 'خط عمودي وقوس علوي ثم ساق مائلة لليمين' },
  { upper: 'S', lower: 's', name: 'S', phonics: '/s/', word: 'Sun', meaningAr: 'شمس', strokeGuide: 'منحنى مزدوج يبدأ من الأعلى وينساب لأسفل' },
  { upper: 'T', lower: 't', name: 'T', phonics: '/t/', word: 'Tree', meaningAr: 'شجرة', strokeGuide: 'خط أفقي علوي وخط عمودي من المنتصف' },
  { upper: 'U', lower: 'u', name: 'U', phonics: '/ʌ/', word: 'Umbrella', meaningAr: 'مظلة', strokeGuide: 'نزول عمودي ثم انحناء وصعود متوازن' },
  { upper: 'V', lower: 'v', name: 'V', phonics: '/v/', word: 'Van', meaningAr: 'شاحنة صغيرة', strokeGuide: 'خطان مائلان يلتقيان في نقطة سفلية' },
  { upper: 'W', lower: 'w', name: 'W', phonics: '/w/', word: 'Water', meaningAr: 'ماء', strokeGuide: 'أربعة خطوط مائلة متصلة كحرفَي V' },
  { upper: 'X', lower: 'x', name: 'X', phonics: '/ks/', word: 'X-ray', wordPosition: 'initial', meaningAr: 'أشعة سينية', endingExample: 'Box', endingExampleAr: 'صندوق', phonicsNoteAr: 'قليلًا ما يبدأ حرف X كلمة إنجليزية شائعة؛ في X-ray يُنطق باسم الحرف /eks/، أما صوته المعتاد /ks/ فيظهر غالبًا في آخر الكلمة مثل Box.', strokeGuide: 'خطان مائلان متقاطعان في المركز' },
  { upper: 'Y', lower: 'y', name: 'Y', phonics: '/j/', word: 'Yellow', meaningAr: 'أصفر', strokeGuide: 'ذراعان علويان يلتقيان بساق عمودية' },
  { upper: 'Z', lower: 'z', name: 'Z', phonics: '/z/', word: 'Zebra', meaningAr: 'حمار وحشي', strokeGuide: 'خط أفقي علوي ثم مائل لليسار ثم أفقي سفلي' },
];

export const PHONICS_MINIMAL_PAIRS = [
  { id: 'ph1', focus: 'Short /i/ vs Long /i:/', pair: ['ship', 'sheep'], meaningsAr: ['سفينة', 'خروف'], highlight: ['i', 'ee'], tipAr: 'الكلمة الأولى قصيرة وسريعة، والثانية ممدودة.' },
  { id: 'ph2', focus: '/p/ vs /b/', pair: ['pear', 'bear'], meaningsAr: ['كمثرى', 'دب'], highlight: ['p', 'b'], tipAr: 'الصوت /p/ يخرج معه هواء واضح دون اهتزاز الأحبال الصوتية.' },
  { id: 'ph3', focus: 'Digraph /sh/ vs /ch/', pair: ['shop', 'chop'], meaningsAr: ['متجر', 'يقطّع'], highlight: ['sh', 'ch'], tipAr: 'تُلفظ sh كحرف الشين، بينما ch تبدأ بتوقف خفيف قبل الشين.' },
  { id: 'ph4', focus: 'Short /æ/ vs /e/', pair: ['pan', 'pen'], meaningsAr: ['مقلاة', 'قلم'], highlight: ['a', 'e'], tipAr: 'افتح الفم أكثر وأنزل الفك في pan، وقلّل فتحه في pen.' },
];

export const CURRICULUM_BOOKS = [
  {
    id: 'we-can',
    title: 'We Can',
    disclaimerAr: bookDisclaimer('We Can'),
    alignmentStatus: 'topic_aligned_original_needs_sme_and_licensing_review',
    stageAr: 'المرحلة الابتدائية (الصفوف الأولية)',
    units: [
      {
        id: 'wc-u1',
        title: 'Unit 1: Classroom & Greetings',
        words: [
          { en: 'hello', ar: 'مرحبًا', pos: 'interjection', example: 'Hello, my name is Sami.' },
          { en: 'teacher', ar: 'معلم / معلمة', pos: 'noun', example: 'Listen to the teacher.' },
          { en: 'pencil', ar: 'قلم رصاص', pos: 'noun', example: 'I have a blue pencil.' },
          { en: 'desk', ar: 'طاولة صفية', pos: 'noun', example: 'Put your book on the desk.' },
        ],
      },
      {
        id: 'wc-u2',
        title: 'Unit 2: Colors, Shapes & Numbers',
        words: [
          { en: 'circle', ar: 'دائرة', pos: 'noun', example: 'Draw a big circle on the board.' },
          { en: 'square', ar: 'مربع', pos: 'noun', example: 'This window looks like a square.' },
          { en: 'yellow', ar: 'أصفر', pos: 'adjective', example: 'The bright sun is yellow.' },
          { en: 'green', ar: 'أخضر', pos: 'adjective', example: 'The small leaf is green.' },
          { en: 'seven', ar: 'سبعة', pos: 'noun', example: 'There are seven days in a week.' },
          { en: 'count', ar: 'يعدّ', pos: 'verb', example: 'We count the stars together.' },
          { en: 'color', ar: 'لون', pos: 'noun', example: 'My favorite color is blue.' },
          { en: 'shape', ar: 'شكل', pos: 'noun', example: 'Each block has a different shape.' },
        ],
      },
      {
        id: 'wc-u3',
        title: 'Unit 3: Family, Home & Toys',
        words: [
          { en: 'family', ar: 'عائلة', pos: 'noun', example: 'My family eats dinner together.' },
          { en: 'sister', ar: 'أخت', pos: 'noun', example: 'My sister reads a funny story.' },
          { en: 'brother', ar: 'أخ', pos: 'noun', example: 'My brother plays with his ball.' },
          { en: 'garden', ar: 'حديقة منزل', pos: 'noun', example: 'Flowers grow in our garden.' },
          { en: 'window', ar: 'نافذة', pos: 'noun', example: 'Open the window to feel the air.' },
          { en: 'kitchen', ar: 'مطبخ', pos: 'noun', example: 'Mom makes soup in the kitchen.' },
          { en: 'puzzle', ar: 'أحجية تركيب', pos: 'noun', example: 'We finished the animal puzzle.' },
          { en: 'smile', ar: 'يبتسم', pos: 'verb', example: 'Friends always smile when they meet.' },
        ],
      },
      {
        id: 'wc-u4',
        title: 'Unit 4: Animals, Food & Nature',
        words: [
          { en: 'camel', ar: 'جمل', pos: 'noun', example: 'A camel can walk across the desert.' },
          { en: 'rabbit', ar: 'أرنب', pos: 'noun', example: 'The white rabbit jumps quickly.' },
          { en: 'apple', ar: 'تفاحة', pos: 'noun', example: 'I pack a fresh apple for lunch.' },
          { en: 'honey', ar: 'عسل', pos: 'noun', example: 'Bees make sweet honey.' },
          { en: 'flower', ar: 'زهرة', pos: 'noun', example: 'She waters the red flower daily.' },
          { en: 'cloud', ar: 'سحابة', pos: 'noun', example: 'A soft white cloud floats above.' },
          { en: 'river', ar: 'نهر', pos: 'noun', example: 'Clean water flows in the river.' },
          { en: 'drink', ar: 'يشرب', pos: 'verb', example: 'Remember to drink water after play.' },
        ],
      },
    ],
  },
  {
    id: 'top-goal',
    title: 'Top Goal',
    disclaimerAr: bookDisclaimer('Top Goal'),
    alignmentStatus: 'topic_aligned_original_needs_sme_and_licensing_review',
    stageAr: 'المرحلة الابتدائية (الصفوف العليا)',
    units: [
      {
        id: 'tg-u1',
        title: 'Unit 1: Daily Routine & Family',
        words: [
          { en: 'morning', ar: 'صباح', pos: 'noun', example: 'I wake up early in the morning.' },
          { en: 'homework', ar: 'واجب منزلي', pos: 'noun', example: 'She finishes her homework before dinner.' },
          { en: 'library', ar: 'مكتبة', pos: 'noun', example: 'We read stories in the library.' },
          { en: 'helpful', ar: 'متعاون / مفيد', pos: 'adjective', example: 'My brother is very helpful.' },
        ],
      },
      {
        id: 'tg-u2',
        title: 'Unit 2: School Subjects & Hobbies',
        words: [
          { en: 'science', ar: 'علوم', pos: 'noun', example: 'We learn about plants in science class.' },
          { en: 'history', ar: 'تاريخ', pos: 'noun', example: 'History helps us understand past events.' },
          { en: 'notebook', ar: 'دفتر', pos: 'noun', example: 'Write the new words in your notebook.' },
          { en: 'practice', ar: 'يتدرّب', pos: 'verb', example: 'Students practice reading every afternoon.' },
          { en: 'drawing', ar: 'الرسم', pos: 'noun', example: 'Her favorite hobby is drawing landscapes.' },
          { en: 'chess', ar: 'شطرنج', pos: 'noun', example: 'Playing chess builds careful thinking.' },
          { en: 'curious', ar: 'فضولي للمعرفة', pos: 'adjective', example: 'A curious learner asks good questions.' },
          { en: 'project', ar: 'مشروع', pos: 'noun', example: 'Our group prepared a solar project.' },
        ],
      },
      {
        id: 'tg-u3',
        title: 'Unit 3: Healthy Food & Sports',
        words: [
          { en: 'healthy', ar: 'صحي', pos: 'adjective', example: 'Fruits and vegetables are healthy choices.' },
          { en: 'breakfast', ar: 'فطور', pos: 'noun', example: 'A balanced breakfast gives you energy.' },
          { en: 'salad', ar: 'سلطة', pos: 'noun', example: 'He prepared a fresh green salad.' },
          { en: 'swimming', ar: 'السباحة', pos: 'noun', example: 'Swimming keeps the whole body active.' },
          { en: 'teamwork', ar: 'عمل جماعي', pos: 'noun', example: 'Good teamwork helps the class succeed.' },
          { en: 'stretch', ar: 'يتمدد للإحماء', pos: 'verb', example: 'Athletes stretch before every race.' },
          { en: 'strong', ar: 'قوي', pos: 'adjective', example: 'Daily exercise makes your muscles strong.' },
          { en: 'trophy', ar: 'كأس بطولة', pos: 'noun', example: 'The school team won a gold trophy.' },
        ],
      },
      {
        id: 'tg-u4',
        title: 'Unit 4: Weather, Seasons & Trips',
        words: [
          { en: 'weather', ar: 'طقس', pos: 'noun', example: 'Check the weather before the picnic.' },
          { en: 'season', ar: 'فصل من السنة', pos: 'noun', example: 'Spring is a pleasant season for hiking.' },
          { en: 'breeze', ar: 'نسيم عليل', pos: 'noun', example: 'A cool breeze blew near the coast.' },
          { en: 'journey', ar: 'رحلة', pos: 'noun', example: 'The train journey took three hours.' },
          { en: 'ticket', ar: 'تذكرة', pos: 'noun', example: 'Keep your bus ticket in your pocket.' },
          { en: 'museum', ar: 'متحف', pos: 'noun', example: 'Our class visited the national museum.' },
          { en: 'compass', ar: 'بوصلة', pos: 'noun', example: 'Hikers use a compass to find north.' },
          { en: 'explore', ar: 'يستكشف', pos: 'verb', example: 'Travelers love to explore historic valleys.' },
        ],
      },
    ],
  },
  {
    id: 'super-goal',
    title: 'Super Goal',
    disclaimerAr: bookDisclaimer('Super Goal'),
    alignmentStatus: 'topic_aligned_original_needs_sme_and_licensing_review',
    stageAr: 'المرحلة المتوسطة',
    units: [
      {
        id: 'sg-u1',
        title: 'Unit 1: Science & Environment',
        words: [
          { en: 'energy', ar: 'طاقة', pos: 'noun', example: 'Solar panels produce clean energy.' },
          { en: 'recycle', ar: 'يعيد التدوير', pos: 'verb', example: 'We should recycle paper and plastic.' },
          { en: 'experiment', ar: 'تجربة علمية', pos: 'noun', example: 'The class completed a science experiment.' },
          { en: 'discover', ar: 'يكتشف', pos: 'verb', example: 'Scientists discover new facts every year.' },
        ],
      },
      {
        id: 'sg-u2',
        title: 'Unit 2: Technology & Digital Skills',
        words: [
          { en: 'software', ar: 'برمجيات', pos: 'noun', example: 'Updated software keeps devices running smoothly.' },
          { en: 'network', ar: 'شبكة', pos: 'noun', example: 'The school network connects every lab computer.' },
          { en: 'privacy', ar: 'خصوصية', pos: 'noun', example: 'Strong passwords protect your online privacy.' },
          { en: 'algorithm', ar: 'خوارزمية', pos: 'noun', example: 'An algorithm lists clear steps to solve tasks.' },
          { en: 'sensor', ar: 'مستشعر', pos: 'noun', example: 'The smart lamp uses a motion sensor.' },
          { en: 'robot', ar: 'روبوت', pos: 'noun', example: 'Students built a small robot for the fair.' },
          { en: 'digital', ar: 'رقمي', pos: 'adjective', example: 'Digital books are easy to search and carry.' },
          { en: 'verify', ar: 'يتحقق من صحة', pos: 'verb', example: 'Always verify information before sharing it.' },
        ],
      },
      {
        id: 'sg-u3',
        title: 'Unit 3: Culture, Travel & Heritage',
        words: [
          { en: 'heritage', ar: 'تراث', pos: 'noun', example: 'Historic mud houses reflect local heritage.' },
          { en: 'hospitality', ar: 'حسن الضيافة', pos: 'noun', example: 'Warm hospitality welcomes every guest.' },
          { en: 'festival', ar: 'مهرجان', pos: 'noun', example: 'Families gathered for the cultural festival.' },
          { en: 'calligraphy', ar: 'فن الخط', pos: 'noun', example: 'Arabic calligraphy decorates classic manuscripts.' },
          { en: 'landmark', ar: 'معلم بارز', pos: 'noun', example: 'The old fortress is a famous landmark.' },
          { en: 'passport', ar: 'جواز سفر', pos: 'noun', example: 'Bring your passport when flying abroad.' },
          { en: 'itinerary', ar: 'مسار الرحلة', pos: 'noun', example: 'We planned a clear itinerary for the week.' },
          { en: 'tradition', ar: 'تقليد ثقافي', pos: 'noun', example: 'Serving coffee with dates is a cherished tradition.' },
        ],
      },
      {
        id: 'sg-u4',
        title: 'Unit 4: Health, Community & Teamwork',
        words: [
          { en: 'nutrition', ar: 'تغذية', pos: 'noun', example: 'Proper nutrition supports growth and focus.' },
          { en: 'hygiene', ar: 'نظافة صحية', pos: 'noun', example: 'Daily hygiene prevents common illnesses.' },
          { en: 'volunteer', ar: 'يتطوع', pos: 'verb', example: 'Many students volunteer to clean public parks.' },
          { en: 'community', ar: 'مجتمع محلي', pos: 'noun', example: 'Libraries serve everyone in the community.' },
          { en: 'respect', ar: 'احترام', pos: 'noun', example: 'Mutual respect makes every discussion constructive.' },
          { en: 'cooperate', ar: 'يتعاون', pos: 'verb', example: 'Neighbors cooperate to keep the street safe.' },
          { en: 'balance', ar: 'توازن', pos: 'noun', example: 'Students need balance between study and rest.' },
          { en: 'confidence', ar: 'ثقة بالنفس', pos: 'noun', example: 'Regular preparation builds speaking confidence.' },
        ],
      },
    ],
  },
  {
    id: 'mega-goal',
    title: 'Mega Goal',
    disclaimerAr: bookDisclaimer('Mega Goal'),
    alignmentStatus: 'topic_aligned_original_needs_sme_and_licensing_review',
    stageAr: 'المرحلة الثانوية',
    units: [
      {
        id: 'mg-u1',
        title: 'Unit 1: Innovation & Career',
        words: [
          { en: 'innovation', ar: 'ابتكار', pos: 'noun', example: 'Innovation drives modern education.' },
          { en: 'analyze', ar: 'يحلل', pos: 'verb', example: 'Students analyze data before writing reports.' },
          { en: 'sustainable', ar: 'مستدام', pos: 'adjective', example: 'Sustainable cities protect natural resources.' },
          { en: 'collaborate', ar: 'يتعاون مهنيًا', pos: 'verb', example: 'Teachers collaborate to improve learning outcomes.' },
        ],
      },
      {
        id: 'mg-u2',
        title: 'Unit 2: Research, Data & Critical Thinking',
        words: [
          { en: 'hypothesis', ar: 'فرضية علمية', pos: 'noun', example: 'Researchers test a hypothesis through trials.' },
          { en: 'evidence', ar: 'دليل علمي', pos: 'noun', example: 'Strong conclusions rely on verifiable evidence.' },
          { en: 'evaluate', ar: 'يقوّم / يقيّم', pos: 'verb', example: 'Critics evaluate each source for accuracy.' },
          { en: 'criterion', ar: 'معيار', pos: 'noun', example: 'Clarity is an important criterion in writing.' },
          { en: 'infer', ar: 'يستدل / يستنتج', pos: 'verb', example: 'Readers can infer the main idea from examples.' },
          { en: 'consistent', ar: 'متسق / ثابت', pos: 'adjective', example: 'Consistent results strengthen an experimental study.' },
          { en: 'framework', ar: 'إطار عمل', pos: 'noun', example: 'The team designed a clear analytical framework.' },
          { en: 'objective', ar: 'موضوعي / محايد', pos: 'adjective', example: 'Good journalism remains objective and balanced.' },
        ],
      },
      {
        id: 'mg-u3',
        title: 'Unit 3: Global Economy & Entrepreneurship',
        words: [
          { en: 'strategy', ar: 'استراتيجية', pos: 'noun', example: 'A clear strategy guides long-term business growth.' },
          { en: 'budget', ar: 'ميزانية', pos: 'noun', example: 'Careful teams track every expense in their budget.' },
          { en: 'invest', ar: 'يستثمر', pos: 'verb', example: 'Smart founders invest time in product quality.' },
          { en: 'efficiency', ar: 'كفاءة', pos: 'noun', example: 'Automation improved factory efficiency by twenty percent.' },
          { en: 'negotiate', ar: 'يفاوض', pos: 'verb', example: 'Partners negotiate fair terms before signing contracts.' },
          { en: 'commerce', ar: 'تجارة وأعمال', pos: 'noun', example: 'Modern ports accelerate international commerce.' },
          { en: 'enterprise', ar: 'مشروع ريادي', pos: 'noun', example: 'A youth enterprise launched an eco-packaging line.' },
          { en: 'allocate', ar: 'يخصّص موارد', pos: 'verb', example: 'Managers allocate resources to the highest priorities.' },
        ],
      },
      {
        id: 'mg-u4',
        title: 'Unit 4: Environment, Space & Future Cities',
        words: [
          { en: 'ecosystem', ar: 'نظام بيئي', pos: 'noun', example: 'Coral reefs protect a rich marine ecosystem.' },
          { en: 'atmosphere', ar: 'غلاف جوي', pos: 'noun', example: 'The atmosphere shields Earth from harsh radiation.' },
          { en: 'solar', ar: 'شمسي', pos: 'adjective', example: 'Desert regions are ideal for solar power stations.' },
          { en: 'satellite', ar: 'قمر صناعي', pos: 'noun', example: 'A weather satellite monitors storms from orbit.' },
          { en: 'urban', ar: 'حضري / مدني', pos: 'adjective', example: 'Green corridors cool dense urban neighborhoods.' },
          { en: 'conserve', ar: 'يحافظ على الموارد', pos: 'verb', example: 'Smart irrigation helps farmers conserve fresh water.' },
          { en: 'resilient', ar: 'مرن ومقاوم للتحديات', pos: 'adjective', example: 'Engineers design resilient bridges for heavy winds.' },
          { en: 'habitat', ar: 'موطن طبيعي', pos: 'noun', example: 'Nature reserves safeguard wildlife in their habitat.' },
        ],
      },
    ],
  },
];

// Attach canonical audio clip IDs and honest default provenance (tts_fallback until real human/studio audio is attached).
for (const letter of ALPHABET_DATA) {
  letter.audioClipId = letterAudioClipId(letter.upper);
  letter.wordAudioClipId = wordAudioClipId(letter.word);
  letter.audioUrl = null;
  letter.audioTier = 'tts_fallback';
}
for (const item of PHONICS_MINIMAL_PAIRS) {
  item.audioClipIds = (item.pair || []).map(w => wordAudioClipId(w));
  item.audioTier = 'tts_fallback';
}
for (const book of CURRICULUM_BOOKS) {
  for (const unit of book.units || []) {
    for (const w of unit.words || []) {
      w.audioClipId = wordAudioClipId(w.en);
      w.audioUrl = null;
      w.audioTier = 'tts_fallback';
    }
  }
}
