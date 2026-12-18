// Wisa'a Word Lab (مختبر الكلمات) — original platform-authored learning data.
// Letters build on ALPHABET_DATA; phonemes, minimal pairs, topics, badges and the core
// vocabulary (wordlab-words.mjs) are written by the platform (no third-party word list copied).
// IPA follows the common learner-dictionary (British-based) symbol set; "(r)" marks an r that
// is pronounced in American English. American variants are given in `ipaUS` where they differ.
import {ALPHABET_DATA, CURRICULUM_BOOKS} from './language-lab-data.mjs';
import {CORE_WORDS, WORD_TOPICS, POS_LABELS} from './wordlab-words.mjs';

export {CORE_WORDS, WORD_TOPICS, POS_LABELS};
export const LEVEL_SIZE = 50;

// Letter names, main sound, three example words and an Arabic pronunciation tip.
const LETTER_EXTRA = {
  A: {nameIpa: 'eɪ', sound: 'æ', ex: [['apple', 'تفاحة', '🍎'], ['ant', 'نملة', '🐜'], ['arrow', 'سهم', '🏹']], tipAr: 'صوت /æ/ فتحة واسعة: افتح فمك وأنزل فكّك أكثر من الفتحة العربية المعتادة.'},
  B: {nameIpa: 'biː', sound: 'b', ex: [['ball', 'كرة', '⚽'], ['bag', 'حقيبة', '🎒'], ['bus', 'حافلة', '🚌']], tipAr: 'مثل الباء العربية تمامًا، مع اهتزاز الأحبال الصوتية.'},
  C: {nameIpa: 'siː', sound: 'k', ex: [['cat', 'قطة', '🐱'], ['car', 'سيارة', '🚗'], ['cake', 'كعكة', '🍰']], tipAr: 'يُنطق غالبًا /k/ كالكاف، وقبل e أو i أو y يُنطق /s/ كالسين مثل city.'},
  D: {nameIpa: 'diː', sound: 'd', ex: [['dog', 'كلب', '🐶'], ['duck', 'بطة', '🦆'], ['door', 'باب', '🚪']], tipAr: 'كالدال العربية، وطرف اللسان خلف الأسنان العليا مباشرة.'},
  E: {nameIpa: 'iː', sound: 'e', ex: [['egg', 'بيضة', '🥚'], ['elephant', 'فيل', '🐘'], ['envelope', 'ظرف رسالة', '✉️']], tipAr: 'صوت /e/ قصير بين الكسرة والفتحة، مثل «إِ» الممالة قليلًا.'},
  F: {nameIpa: 'ef', sound: 'f', ex: [['fish', 'سمكة', '🐟'], ['fox', 'ثعلب', '🦊'], ['flower', 'زهرة', '🌸']], tipAr: 'كالفاء العربية: الأسنان العليا على الشفة السفلى مع هواء بلا اهتزاز.'},
  G: {nameIpa: 'dʒiː', sound: 'g', ex: [['goat', 'ماعز', '🐐'], ['girl', 'بنت', '👧'], ['grapes', 'عنب', '🍇']], tipAr: 'صوته المعتاد /g/ كالجيم المصرية غير المعطّشة، وقبل e أو i قد يُنطق /dʒ/ مثل giraffe.'},
  H: {nameIpa: 'eɪtʃ', sound: 'h', ex: [['hat', 'قبعة', '👒'], ['horse', 'حصان', '🐴'], ['house', 'منزل', '🏠']], tipAr: 'كالهاء الخفيفة في أول الكلمة، وقد تكون صامتة كما في hour.'},
  I: {nameIpa: 'aɪ', sound: 'ɪ', ex: [['insect', 'حشرة', '🐛'], ['ink', 'حبر', '🖋️'], ['inch', 'بوصة', '📏']], tipAr: 'صوت /ɪ/ كسرة قصيرة مرتخية، أقصر من الياء الممدودة في sheep.'},
  J: {nameIpa: 'dʒeɪ', sound: 'dʒ', ex: [['juice', 'عصير', '🧃'], ['jacket', 'سترة', '🧥'], ['jump', 'يقفز', '🤸']], tipAr: 'كالجيم العربية الفصيحة المعطّشة.'},
  K: {nameIpa: 'keɪ', sound: 'k', ex: [['key', 'مفتاح', '🔑'], ['kite', 'طائرة ورقية', '🪁'], ['king', 'ملك', '👑']], tipAr: 'كالكاف العربية، ويكون صامتًا قبل n كما في knife.'},
  L: {nameIpa: 'el', sound: 'l', ex: [['lion', 'أسد', '🦁'], ['lemon', 'ليمون', '🍋'], ['leaf', 'ورقة شجر', '🍃']], tipAr: 'كاللام العربية في أول الكلمة، وتصبح أثقل قليلًا في آخرها مثل ball.'},
  M: {nameIpa: 'em', sound: 'm', ex: [['moon', 'قمر', '🌙'], ['monkey', 'قرد', '🐒'], ['milk', 'حليب', '🥛']], tipAr: 'كالميم العربية بإطباق الشفتين.'},
  N: {nameIpa: 'en', sound: 'n', ex: [['nose', 'أنف', '👃'], ['nine', 'تسعة', '9️⃣'], ['nurse', 'ممرضة', '🧑‍⚕️']], tipAr: 'كالنون العربية.'},
  O: {nameIpa: 'əʊ', nameIpaUS: 'oʊ', sound: 'ɒ', ex: [['octopus', 'أخطبوط', '🐙'], ['orange', 'برتقالة', '🍊'], ['ox', 'ثور', '🐂']], tipAr: 'صوت /ɒ/ قصير مستدير في النطق البريطاني، وفي النطق الأمريكي أقرب إلى /ɑː/ المفتوحة.'},
  P: {nameIpa: 'piː', sound: 'p', ex: [['pen', 'قلم', '🖊️'], ['pizza', 'بيتزا', '🍕'], ['pear', 'كمثرى', '🍐']], tipAr: 'غير موجود في العربية: أطبق شفتيك ثم أطلق دفعة هواء دون اهتزاز الحنجرة، فلا تجعله باءً.'},
  Q: {nameIpa: 'kjuː', sound: 'kw', ex: [['queen', 'ملكة', '👸'], ['question', 'سؤال', '❓'], ['quiet', 'هادئ', '🤫']], tipAr: 'يأتي غالبًا مع u ويُنطقان معًا /kw/ أي كاف ثم واو.'},
  R: {nameIpa: 'ɑː(r)', sound: 'r', ex: [['rabbit', 'أرنب', '🐰'], ['rain', 'مطر', '🌧️'], ['ring', 'خاتم', '💍']], tipAr: 'ليست راءً مكرّرة: اثنِ طرف اللسان قليلًا للخلف دون أن يلمس سقف الفم.'},
  S: {nameIpa: 'es', sound: 's', ex: [['sun', 'شمس', '☀️'], ['snake', 'ثعبان', '🐍'], ['star', 'نجمة', '⭐']], tipAr: 'كالسين العربية، وقد يُنطق /z/ بين حرفي علة مثل rose.'},
  T: {nameIpa: 'tiː', sound: 't', ex: [['tree', 'شجرة', '🌳'], ['tiger', 'نمر', '🐯'], ['tomato', 'طماطم', '🍅']], tipAr: 'كالتاء العربية مع دفعة هواء خفيفة في أول الكلمة.'},
  U: {nameIpa: 'juː', sound: 'ʌ', ex: [['umbrella', 'مظلة', '☂️'], ['up', 'إلى الأعلى', '⬆️'], ['uncle', 'عم / خال', '👨']], tipAr: 'صوت /ʌ/ فتحة قصيرة من وسط الفم بلا مدّ، واسمه /juː/ مثل «يو».'},
  V: {nameIpa: 'viː', sound: 'v', ex: [['van', 'شاحنة صغيرة', '🚐'], ['violin', 'كمان', '🎻'], ['vase', 'مزهرية', '🏺']], tipAr: 'غير موجود في العربية: ضع الأسنان العليا على الشفة السفلى كالفاء لكن مع اهتزاز الصوت.'},
  W: {nameIpa: 'ˈdʌbljuː', sound: 'w', ex: [['water', 'ماء', '💧'], ['watch', 'ساعة يد', '⌚'], ['window', 'نافذة', '🪟']], tipAr: 'كالواو الساكنة في «وَلد»: استدِر بشفتيك ثم افتحهما بسرعة.'},
  X: {nameIpa: 'eks', sound: 'ks', ex: [['box', 'صندوق', '📦'], ['fox', 'ثعلب', '🦊'], ['six', 'ستة', '6️⃣']], tipAr: 'صوته المعتاد /ks/ (كاف ثم سين) في آخر الكلمة، وقليلًا ما يبدأ كلمة شائعة.'},
  Y: {nameIpa: 'waɪ', sound: 'j', ex: [['yellow', 'أصفر', '🟡'], ['yes', 'نعم', '✔️'], ['yo-yo', 'يويو', '🪀']], tipAr: 'في أول الكلمة كالياء الساكنة في «يَد»، وفي آخرها قد يكون صوت علة كما في my وhappy.'},
  Z: {nameIpa: 'zed', nameIpaUS: 'ziː', sound: 'z', ex: [['zebra', 'حمار وحشي', '🦓'], ['zoo', 'حديقة حيوان', '🦁'], ['zero', 'صفر', '0️⃣']], tipAr: 'كالزاي العربية. اسمه zed في البريطانية وzee في الأمريكية.'},
};

const LETTER_COLORS = ['#1d4ed8', '#0284c7', '#dc2626', '#d97706', '#16a34a', '#0891b2', '#ea580c', '#2563eb', '#059669', '#4f46e5', '#db2777', '#ca8a04'];
export const LETTERS = ALPHABET_DATA.map((l, i) => {
  const x = LETTER_EXTRA[l.upper] || {};
  return {
    upper: l.upper, lower: l.lower, word: l.word, meaningAr: l.meaningAr, strokeGuide: l.strokeGuide,
    nameIpa: x.nameIpa || '', nameIpaUS: x.nameIpaUS || '', sound: x.sound || l.phonics.replace(/\//g, ''),
    examples: (x.ex || []).map(([en, ar, emoji]) => ({en, ar, emoji})),
    tipAr: x.tipAr || '', color: LETTER_COLORS[i % LETTER_COLORS.length],
  };
});

// 44 phonemes: 24 consonants, 6 short vowels, 9 long vowels/diphthongs (+ schwa), 5 r-sounds.
// ex: [word, highlighted spelling, Arabic meaning]
export const PHONEME_GROUPS = [
  {id: 'consonant', ar: 'الأصوات الساكنة', en: 'Consonants', tone: '#0284c7'},
  {id: 'short', ar: 'أصوات العلة القصيرة', en: 'Short vowels', tone: '#16a34a'},
  {id: 'long', ar: 'العلة الطويلة والمركّبة', en: 'Long vowels & diphthongs', tone: '#d97706', noteAr: 'تضم المجموعة أيضًا الصوت المحايد /ə/ (شوا)، أكثر أصوات الإنجليزية شيوعًا.'},
  {id: 'r', ar: 'أصوات R', en: 'R-sounds', tone: '#db2777', noteAr: 'تُنطق الراء في آخرها في الإنجليزية الأمريكية، وتسقط غالبًا في البريطانية.'},
];
const P = (id, ipa, group, arEq, ex, spellings, tipAr, ipaUS = '') => ({id, ipa, ipaUS, group, arEq, ex: ex.map(([en, hl, ar]) => ({en, hl, ar})), spellings, tipAr});
export const PHONEMES = [
  P('p', 'p', 'consonant', '', [['pen', 'p', 'قلم'], ['apple', 'pp', 'تفاحة'], ['cup', 'p', 'كوب']], ['p', 'pp'], 'ليس باءً: أطبق الشفتين وأطلق دفعة هواء دون اهتزاز الحنجرة.'),
  P('b', 'b', 'consonant', 'ب', [['bag', 'b', 'حقيبة'], ['rabbit', 'bb', 'أرنب'], ['crab', 'b', 'سلطعون']], ['b', 'bb'], 'كالباء العربية مع اهتزاز الحنجرة.'),
  P('t', 't', 'consonant', 'ت', [['ten', 't', 'عشرة'], ['butter', 'tt', 'زبدة'], ['hat', 't', 'قبعة']], ['t', 'tt', '-ed (walked)'], 'كالتاء مع دفعة هواء خفيفة في أول الكلمة.'),
  P('d', 'd', 'consonant', 'د', [['dog', 'd', 'كلب'], ['ladder', 'dd', 'سلّم'], ['bed', 'd', 'سرير']], ['d', 'dd', '-ed (played)'], 'كالدال العربية.'),
  P('k', 'k', 'consonant', 'ك', [['key', 'k', 'مفتاح'], ['cat', 'c', 'قطة'], ['duck', 'ck', 'بطة']], ['k', 'c', 'ck', 'ch (school)'], 'كالكاف العربية.'),
  P('g', 'g', 'consonant', '', [['goat', 'g', 'ماعز'], ['egg', 'gg', 'بيضة'], ['bag', 'g', 'حقيبة']], ['g', 'gg', 'gu (guitar)'], 'كالجيم المصرية غير المعطّشة، ولا تنطقها كافًا.'),
  P('f', 'f', 'consonant', 'ف', [['fish', 'f', 'سمكة'], ['phone', 'ph', 'هاتف'], ['laugh', 'gh', 'يضحك']], ['f', 'ff', 'ph', 'gh'], 'كالفاء العربية.'),
  P('v', 'v', 'consonant', '', [['van', 'v', 'شاحنة صغيرة'], ['seven', 'v', 'سبعة'], ['five', 've', 'خمسة']], ['v', 've'], 'كالفاء لكن مع اهتزاز الصوت؛ المس شفتك السفلى بأسنانك العليا (ڤ).'),
  P('th-voiceless', 'θ', 'consonant', 'ث', [['think', 'th', 'يفكر'], ['three', 'th', 'ثلاثة'], ['bath', 'th', 'حمّام']], ['th'], 'كالثاء العربية: طرف اللسان بين الأسنان دون اهتزاز.'),
  P('th-voiced', 'ð', 'consonant', 'ذ', [['this', 'th', 'هذا'], ['mother', 'th', 'أم'], ['with', 'th', 'مع']], ['th'], 'كالذال العربية: طرف اللسان بين الأسنان مع اهتزاز.'),
  P('s', 's', 'consonant', 'س', [['sun', 's', 'شمس'], ['city', 'c', 'مدينة'], ['glass', 'ss', 'كأس']], ['s', 'ss', 'c (قبل e/i/y)', 'sc (science)'], 'كالسين العربية.'),
  P('z', 'z', 'consonant', 'ز', [['zoo', 'z', 'حديقة حيوان'], ['rose', 's', 'وردة'], ['buzz', 'zz', 'طنين']], ['z', 'zz', 's (is, rose)'], 'كالزاي العربية؛ وكثيرًا ما تُكتب s.'),
  P('sh', 'ʃ', 'consonant', 'ش', [['ship', 'sh', 'سفينة'], ['sugar', 's', 'سكر'], ['station', 'ti', 'محطة']], ['sh', 'ti (-tion)', 'ci', 's'], 'كالشين العربية مع استدارة خفيفة للشفتين.'),
  P('zh', 'ʒ', 'consonant', 'ج', [['measure', 's', 'يقيس'], ['vision', 's', 'رؤية'], ['usually', 's', 'عادةً']], ['s (-sure, -sion)', 'g (beige)'], 'كالجيم الشامية الرخوة (ليست جيمًا معطّشة).'),
  P('h', 'h', 'consonant', 'هـ', [['hat', 'h', 'قبعة'], ['house', 'h', 'منزل'], ['who', 'wh', 'مَن']], ['h', 'wh'], 'كالهاء العربية الخفيفة.'),
  P('ch', 'tʃ', 'consonant', 'تش', [['chair', 'ch', 'كرسي'], ['watch', 'tch', 'ساعة'], ['picture', 't', 'صورة']], ['ch', 'tch', 't (-ture)'], 'تاء ثم شين بسرعة في صوت واحد: «تش».'),
  P('j', 'dʒ', 'consonant', 'ج', [['jam', 'j', 'مربى'], ['giraffe', 'g', 'زرافة'], ['bridge', 'dge', 'جسر']], ['j', 'g', 'dge'], 'كالجيم العربية الفصيحة المعطّشة.'),
  P('m', 'm', 'consonant', 'م', [['moon', 'm', 'قمر'], ['summer', 'mm', 'صيف'], ['lamb', 'mb', 'حَمَل']], ['m', 'mm', 'mb'], 'كالميم العربية.'),
  P('n', 'n', 'consonant', 'ن', [['nose', 'n', 'أنف'], ['dinner', 'nn', 'عشاء'], ['knife', 'kn', 'سكين']], ['n', 'nn', 'kn'], 'كالنون العربية.'),
  P('ng', 'ŋ', 'consonant', '', [['sing', 'ng', 'يغني'], ['ring', 'ng', 'خاتم'], ['think', 'n', 'يفكر']], ['ng', 'n (قبل k)'], 'نون تخرج من مؤخرة اللسان دون أن تنطق g واضحة في آخر الكلمة.'),
  P('l', 'l', 'consonant', 'ل', [['lion', 'l', 'أسد'], ['yellow', 'll', 'أصفر'], ['ball', 'll', 'كرة']], ['l', 'll'], 'كاللام العربية.'),
  P('r', 'r', 'consonant', 'ر', [['red', 'r', 'أحمر'], ['carrot', 'rr', 'جزر'], ['write', 'wr', 'يكتب']], ['r', 'rr', 'wr'], 'راء غير مكرّرة: لا يضرب اللسان سقف الفم.'),
  P('y', 'j', 'consonant', 'ي', [['yes', 'y', 'نعم'], ['yellow', 'y', 'أصفر'], ['use', 'u', 'يستخدم']], ['y', 'u (use, cute)'], 'كالياء الساكنة في «يَد».'),
  P('w', 'w', 'consonant', 'و', [['water', 'w', 'ماء'], ['queen', 'u', 'ملكة'], ['what', 'wh', 'ماذا']], ['w', 'wh', 'u (بعد q)'], 'كالواو الساكنة مع استدارة الشفتين.'),

  P('a-short', 'æ', 'short', '', [['cat', 'a', 'قطة'], ['apple', 'a', 'تفاحة'], ['hand', 'a', 'يد']], ['a'], 'فتحة واسعة جدًا: أنزل فكك أكثر من الفتحة العربية.'),
  P('e-short', 'e', 'short', '', [['bed', 'e', 'سرير'], ['head', 'ea', 'رأس'], ['friend', 'ie', 'صديق']], ['e', 'ea', 'ie (friend)', 'ai (said)'], 'بين الكسرة والفتحة؛ الفم أقل انفتاحًا من /æ/.'),
  P('i-short', 'ɪ', 'short', '', [['sit', 'i', 'يجلس'], ['gym', 'y', 'صالة رياضية'], ['busy', 'u', 'مشغول']], ['i', 'y', 'u (busy)'], 'كسرة قصيرة مرتخية؛ لا تمدّها ياءً.'),
  P('o-short', 'ɒ', 'short', '', [['hot', 'o', 'حار'], ['dog', 'o', 'كلب'], ['watch', 'a', 'يشاهد']], ['o', 'a (بعد w)'], 'صوت قصير مستدير؛ وفي الأمريكية أقرب إلى /ɑː/.', 'ɑː'),
  P('u-short', 'ʌ', 'short', '', [['cup', 'u', 'كوب'], ['mother', 'o', 'أم'], ['young', 'ou', 'صغير السن']], ['u', 'o', 'ou'], 'فتحة قصيرة من وسط الفم بلا مدّ.'),
  P('oo-short', 'ʊ', 'short', '', [['book', 'oo', 'كتاب'], ['put', 'u', 'يضع'], ['could', 'ou', 'استطاع']], ['oo', 'u', 'ou'], 'ضمة قصيرة مرتخية؛ أقصر من /uː/ في moon.'),

  P('ee', 'iː', 'long', '', [['see', 'ee', 'يرى'], ['sea', 'ea', 'بحر'], ['key', 'ey', 'مفتاح']], ['ee', 'ea', 'e_e', 'ey', 'ie (field)'], 'ياء ممدودة مع ابتسامة خفيفة.'),
  P('oo-long', 'uː', 'long', '', [['moon', 'oo', 'قمر'], ['blue', 'ue', 'أزرق'], ['fruit', 'ui', 'فاكهة']], ['oo', 'ue', 'u_e', 'ew', 'ui'], 'واو ممدودة بشفتين مستديرتين.'),
  P('aw', 'ɔː', 'long', '', [['saw', 'aw', 'رأى / منشار'], ['ball', 'a', 'كرة'], ['talk', 'al', 'يتحدث']], ['aw', 'au', 'al', 'or', 'ough (bought)'], 'صوت طويل مستدير من مؤخرة الفم بين الألف والواو.'),
  P('ay', 'eɪ', 'long', '', [['cake', 'a', 'كعكة'], ['rain', 'ai', 'مطر'], ['day', 'ay', 'يوم']], ['a_e', 'ai', 'ay', 'eigh (eight)'], 'صوت مركّب: يبدأ بـ/e/ وينتهي بـ/ɪ/ مثل «اي» في «هَيْ».'),
  P('igh', 'aɪ', 'long', '', [['kite', 'i', 'طائرة ورقية'], ['my', 'y', 'لي'], ['night', 'igh', 'ليل']], ['i_e', 'y', 'igh', 'ie (pie)'], 'مركّب: فتحة ثم ياء، مثل «آي».'),
  P('oy', 'ɔɪ', 'long', '', [['boy', 'oy', 'ولد'], ['coin', 'oi', 'عملة معدنية'], ['toy', 'oy', 'لعبة']], ['oi', 'oy'], 'مركّب: صوت مستدير ثم ياء، مثل «أوي».'),
  P('oa', 'əʊ', 'long', '', [['go', 'o', 'يذهب'], ['boat', 'oa', 'قارب'], ['snow', 'ow', 'ثلج']], ['o', 'oa', 'o_e', 'ow'], 'مركّب ينتهي بضمّ الشفتين؛ في الأمريكية /oʊ/.', 'oʊ'),
  P('ow', 'aʊ', 'long', '', [['cow', 'ow', 'بقرة'], ['house', 'ou', 'منزل'], ['out', 'ou', 'خارج']], ['ow', 'ou'], 'مركّب: فتحة واسعة ثم ضمّ الشفتين، مثل «آو».'),
  P('schwa', 'ə', 'long', '', [['about', 'a', 'حول'], ['teacher', 'er', 'معلم'], ['banana', 'a', 'موزة']], ['a', 'e', 'o', 'er (غير منبور)'], 'الصوت المحايد: قصير جدًا ومرتخٍ ويأتي في المقاطع غير المنبورة فقط.'),

  P('ar', 'ɑː(r)', 'r', '', [['car', 'ar', 'سيارة'], ['star', 'ar', 'نجمة'], ['park', 'ar', 'حديقة']], ['ar', 'a (father)'], 'ألف طويلة مفتوحة من مؤخرة الفم، ثم راء خفيفة في الأمريكية.', 'ɑːr'),
  P('er', 'ɜː(r)', 'r', '', [['bird', 'ir', 'طائر'], ['her', 'er', 'لها'], ['turn', 'ur', 'يدير']], ['ir', 'er', 'ur', 'or (word)', 'ear (learn)'], 'صوت وسطي طويل والشفتان مرتخيتان؛ لا تنطقه «إير».', 'ɜːr'),
  P('ear', 'ɪə(r)', 'r', '', [['ear', 'ear', 'أذن'], ['deer', 'eer', 'غزال'], ['here', 'ere', 'هنا']], ['ear', 'eer', 'ere'], 'مركّب: /ɪ/ ثم صوت محايد، مثل «إيَر».', 'ɪr'),
  P('air', 'eə(r)', 'r', '', [['hair', 'air', 'شعر'], ['bear', 'ear', 'دب'], ['there', 'ere', 'هناك']], ['air', 'are (care)', 'ear', 'ere'], 'مركّب: /e/ ثم صوت محايد، مثل «إيَر» بفتح أوسع.', 'er'),
  P('ure', 'ʊə(r)', 'r', '', [['tour', 'our', 'جولة'], ['cure', 'ure', 'علاج'], ['pure', 'ure', 'نقي']], ['our', 'ure'], 'مركّب: /ʊ/ ثم صوت محايد؛ ينطقه كثيرون اليوم قريبًا من /ɔː/.', 'ʊr'),
];

// Minimal pairs for «أي كلمة سمعت؟» — chosen for sounds Arabic speakers commonly confuse.
const MP = (id, a, aAr, b, bAr, ipaA, ipaB) => ({id, a: {en: a, ar: aAr}, b: {en: b, ar: bAr}, ipa: [ipaA, ipaB]});
export const MINIMAL_PAIRS = [
  MP('ship-sheep', 'ship', 'سفينة', 'sheep', 'خروف', 'ɪ', 'iː'),
  MP('sit-seat', 'sit', 'يجلس', 'seat', 'مقعد', 'ɪ', 'iː'),
  MP('live-leave', 'live', 'يعيش', 'leave', 'يغادر', 'ɪ', 'iː'),
  MP('pen-pan', 'pen', 'قلم', 'pan', 'مقلاة', 'e', 'æ'),
  MP('bed-bad', 'bed', 'سرير', 'bad', 'سيئ', 'e', 'æ'),
  MP('men-man', 'men', 'رجال', 'man', 'رجل', 'e', 'æ'),
  MP('cat-cut', 'cat', 'قطة', 'cut', 'يقطع', 'æ', 'ʌ'),
  MP('hat-hut', 'hat', 'قبعة', 'hut', 'كوخ', 'æ', 'ʌ'),
  MP('hot-hut', 'hot', 'حار', 'hut', 'كوخ', 'ɒ', 'ʌ'),
  MP('pin-bin', 'pin', 'دبوس', 'bin', 'سلة مهملات', 'p', 'b'),
  MP('park-bark', 'park', 'حديقة', 'bark', 'ينبح', 'p', 'b'),
  MP('pear-bear', 'pear', 'كمثرى', 'bear', 'دب', 'p', 'b'),
  MP('fan-van', 'fan', 'مروحة', 'van', 'شاحنة صغيرة', 'f', 'v'),
  MP('fine-vine', 'fine', 'بخير', 'vine', 'كرمة', 'f', 'v'),
  MP('west-vest', 'west', 'غرب', 'vest', 'صدرية', 'w', 'v'),
  MP('shop-chop', 'shop', 'متجر', 'chop', 'يقطّع', 'ʃ', 'tʃ'),
  MP('ship-chip', 'ship', 'سفينة', 'chip', 'رقاقة', 'ʃ', 'tʃ'),
  MP('sink-think', 'sink', 'حوض', 'think', 'يفكر', 's', 'θ'),
  MP('day-they', 'day', 'يوم', 'they', 'هم', 'd', 'ð'),
  MP('full-fool', 'full', 'ممتلئ', 'fool', 'أحمق', 'ʊ', 'uː'),
  MP('pull-pool', 'pull', 'يسحب', 'pool', 'مسبح', 'ʊ', 'uː'),
  MP('thin-thing', 'thin', 'نحيف', 'thing', 'شيء', 'n', 'ŋ'),
  MP('light-right', 'light', 'ضوء', 'right', 'يمين', 'l', 'r'),
  MP('yet-jet', 'yet', 'بعد', 'jet', 'طائرة نفاثة', 'j', 'dʒ'),
  MP('coat-goat', 'coat', 'معطف', 'goat', 'ماعز', 'k', 'g'),
  MP('law-low', 'law', 'قانون', 'low', 'منخفض', 'ɔː', 'əʊ'),
];

export const XP_LEVELS = [0, 40, 100, 180, 300, 450, 650, 900, 1200, 1600, 2100, 2700, 3400, 4200, 5200];
export const XP_LEVEL_NAMES = ['مبتدئ', 'مستكشف', 'متعلّم', 'مثابر', 'متمكّن', 'ماهر', 'متقدّم', 'لامع', 'خبير', 'بطل الكلمات', 'أستاذ الأصوات', 'سفير اللغة', 'نجم المختبر', 'قائد الكلمات', 'أسطورة المختبر'];

// 20 badges; `rule` is evaluated by the client against local progress (see wordlab-client.js).
export const BADGES = [
  {id: 'first-listen', icon: '🎧', ar: 'أول استماع', ruleAr: 'استمع إلى أول عنصر في المختبر.'},
  {id: 'letters-5', icon: '🔤', ar: 'بداية الحروف', ruleAr: 'استمع إلى ٥ حروف مختلفة.'},
  {id: 'letters-26', icon: '🏅', ar: 'سيّد الحروف', ruleAr: 'استمع إلى الحروف الـ٢٦ كلها.'},
  {id: 'trace-1', icon: '✍️', ar: 'القلم الذهبي', ruleAr: 'تتبّع كتابة حرف واحد حتى النهاية.'},
  {id: 'match-1', icon: '🧩', ar: 'مطابق ماهر', ruleAr: 'أكمل جولة مطابقة الكبير بالصغير.'},
  {id: 'find-5', icon: '🎯', ar: 'عين الصقر', ruleAr: 'أجب ٥ إجابات صحيحة في «ابحث عن الحرف».'},
  {id: 'sounds-10', icon: '🔊', ar: 'أذن موسيقية', ruleAr: 'استمع إلى ١٠ أصوات مختلفة.'},
  {id: 'sounds-44', icon: '🎼', ar: 'خبير الأصوات', ruleAr: 'استمع إلى الأصوات الـ٤٤ كلها.'},
  {id: 'pairs-10', icon: '👂', ar: 'مميّز الأصوات', ruleAr: 'ميّز ١٠ أزواج صوتية مختلفة بإجابة صحيحة.'},
  {id: 'words-25', icon: '📗', ar: 'جامع الكلمات', ruleAr: 'استمع إلى ٢٥ كلمة مختلفة.'},
  {id: 'words-100', icon: '📘', ar: 'قاموس صغير', ruleAr: 'استمع إلى ١٠٠ كلمة مختلفة.'},
  {id: 'words-300', icon: '📚', ar: 'قاموس كبير', ruleAr: 'استمع إلى ٣٠٠ كلمة مختلفة.'},
  {id: 'level-1', icon: '🪜', ar: 'مستوى مكتمل', ruleAr: 'استمع إلى كل كلمات مستوى واحد.'},
  {id: 'topic-1', icon: '🏷️', ar: 'موضوع مكتمل', ruleAr: 'استمع إلى كل كلمات موضوع واحد.'},
  {id: 'flash-20', icon: '🃏', ar: 'بطاقات سريعة', ruleAr: 'راجع ٢٠ بطاقة كلمات.'},
  {id: 'check-10', icon: '👀', ar: 'قارئ واثق', ruleAr: 'سجّل ١٠ قراءات صحيحة في «اقرأ وتحقّق».'},
  {id: 'round-1', icon: '🚀', ar: 'أول جولة', ruleAr: 'أكمل جولة واحدة.'},
  {id: 'round-perfect', icon: '💯', ar: 'جولة كاملة', ruleAr: 'أكمل جولة بلا أي خطأ.'},
  {id: 'rounds-10', icon: '🏆', ar: 'محارب الجولات', ruleAr: 'أكمل ١٠ جولات.'},
  {id: 'streak-7', icon: '🔥', ar: 'أسبوع كامل', ruleAr: 'تدرّب ٧ أيام متتالية.'},
];

export function wordlabStats() {
  return {letters: LETTERS.length, phonemes: PHONEMES.length, words: CORE_WORDS.length, levels: Math.ceil(CORE_WORDS.length / LEVEL_SIZE), topics: WORD_TOPICS.length, pairs: MINIMAL_PAIRS.length, books: CURRICULUM_BOOKS.length};
}

// Public client payload (all data here is display data; no answer keys of graded server rounds
// beyond what the lab already shows learners as study vocabulary).
export function wordlabPayload() {
  return {
    v: 1,
    levelSize: LEVEL_SIZE,
    letters: LETTERS,
    phonemeGroups: PHONEME_GROUPS,
    phonemes: PHONEMES,
    pairs: MINIMAL_PAIRS,
    words: CORE_WORDS,
    topics: WORD_TOPICS,
    pos: POS_LABELS,
    books: CURRICULUM_BOOKS.map(b => ({id: b.id, title: b.title, stageAr: b.stageAr, disclaimerAr: b.disclaimerAr, units: b.units.map(u => ({id: u.id, title: u.title, words: u.words.map(w => ({en: w.en, ar: w.ar, pos: w.pos, example: w.example}))}))})),
    xpLevels: XP_LEVELS,
    xpLevelNames: XP_LEVEL_NAMES,
    badges: BADGES,
  };
}
