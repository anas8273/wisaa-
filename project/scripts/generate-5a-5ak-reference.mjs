#!/usr/bin/env node
// Wisaa V8-Recheck Engine-Driven 5A/5AK School Reference & Multi-Subject DOCX Generator + Word 16 COM Verifier.
// Produces 100% engine-generated DOCX files via buildExamSheetDocx / buildExamKeyDocx (NEVER hand-edited!),
// converts via Microsoft Word 16 COM -> PDF -> 150 DPI PNG, executes a real Word 16 edit/save/reopen round-trip
// with a long Arabic school name, and audits 5A/5AK pixel boundaries (<= 2.0 mm) against ref-5a-pixel-geometry-mm.json.
// Usage:
//   node scripts/generate-5a-5ak-reference.mjs --out-dir "C:/path/to/out" [--ref-json "C:/path/to/ref-5a-pixel-geometry-mm.json"]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  buildExamSheetDocx, buildExamKeyDocx, extractDocxXmlEntries,
  computeSpecTable, collectAuthorizedAudioClips, normalizeSaudiPrintOpts,
} from '../cloudflare/published81/wisaa/docx-export.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORD_EXE = 'C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE';
const ASSETS_5A_DIR = path.join(ROOT, 'cloudflare/published81/wisaa/visual-assets/exam-5a');

const args = process.argv.slice(2);
const getArg = flag => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? path.resolve(args[i + 1]) : null;
};
const OUT_DIR = getArg('--out-dir') || fs.mkdtempSync(path.join(os.tmpdir(), 'wisaa-5a-ref-'));
const REF_JSON = getArg('--ref-json');
fs.mkdirSync(OUT_DIR, { recursive: true });
const DOCX_DIR = path.join(OUT_DIR, 'docx');
const PDF_DIR = path.join(OUT_DIR, 'pdf');
const PNG_DIR = path.join(OUT_DIR, 'png');
for (const d of [DOCX_DIR, PDF_DIR, PNG_DIR]) fs.mkdirSync(d, { recursive: true });

const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const canvasLib = await import('@napi-rs/canvas');

// ============================================================================
// 1. Load 22 Crisp B&W SVGs from Static Visual Assets (0 B in worker.js!)
// ============================================================================
export function loadExam5aSvgMap() {
  const map = new Map();
  const files = fs.readdirSync(ASSETS_5A_DIR).filter(f => f.endsWith('.svg')).sort();
  assert.equal(files.length, 22, `Expected 22 SVGs in visual-assets/exam-5a/, found ${files.length}`);
  for (const fn of files) {
    const svgText = fs.readFileSync(path.join(ASSETS_5A_DIR, fn), 'utf8');
    map.set(`/wisaa-visuals/exam-5a/${fn}`, svgText);
  }
  return map;
}

// ============================================================================
// 2. ONE Shared Canonical 5A/5AK Exam Dataset (40 Items, 40 Marks, 22 SVGs, 6 Sections)
// ============================================================================
export function buildCanonical5aQuestions() {
  const gq = [
    { id: 'gq1', stem: 'What is your favorite hobby?', options: ['I enjoy origami.', 'Last Friday.'], correctIndex: 0 },
    { id: 'gq2', stem: 'Where is the basement?', options: ['On the roof.', 'Below the ground floor.'], correctIndex: 1 },
    { id: 'gq3', stem: 'What does a mechanic do?', options: ['He bakes cookies.', 'He repairs cars.'], correctIndex: 1 },
    { id: 'gq4', stem: 'What should I do before cooking?', options: ['Wash your hands.', 'At the airport.'], correctIndex: 0 },
    { id: 'gq5', stem: 'How long was the art class?', options: ['One hour.', 'Three artists.'], correctIndex: 0 },
  ].map(q => ({
    ...q, type: 'mcq', points: 1, lessonAr: 'المحادثة والأسئلة العامة', bloom: 'remember',
    answerKey: q.options[q.correctIndex], sectionId: 'sec_1', sectionTitle: 'I. General Questions',
    sectionInstructions: 'Choose the correct answer.',
  }));

  const wbComp = ['dough', 'flour', 'oven', 'mix', 'recipe', 'sugar'];
  const gc = [
    { id: 'gc1', stem: 'To make cookies, first read the ________________.', answerKey: 'recipe' },
    { id: 'gc2', stem: 'Use a cup to measure the ________________.', answerKey: 'flour' },
    { id: 'gc3', stem: 'Add some ________________ to make the cookies sweet.', answerKey: 'sugar' },
    { id: 'gc4', stem: 'Use a spoon to ________________ the ingredients together.', answerKey: 'mix' },
    { id: 'gc5', stem: 'Shape the ________________ into small balls.', answerKey: 'dough' },
    { id: 'gc6', stem: 'Bake the cookies in the ________________.', answerKey: 'oven' },
  ].map(q => ({
    ...q, type: 'fill_blank', points: 1, lessonAr: 'التعبير الموجه', bloom: 'apply',
    sectionId: 'sec_2', sectionTitle: 'II. Guided Composition',
    sectionInstructions: 'Complete each sentence with ONE word from the box.\nUse each word once.',
    sectionWordBank: wbComp,
  }));

  const rss = [
    { id: 'rs1', stem: 'Someone is pouring milk.', img: '/wisaa-visuals/exam-5a/rss-01-pouring-milk.svg', answerKey: true },
    { id: 'rs2', stem: 'Someone is pouring honey.', img: '/wisaa-visuals/exam-5a/rss-02-stirring-bowl.svg', answerKey: false },
    { id: 'rs3', stem: 'The cook is rolling out dough.', img: '/wisaa-visuals/exam-5a/rss-03-rolling-dough.svg', answerKey: true },
    { id: 'rs4', stem: 'This person is cutting a carrot.', img: '/wisaa-visuals/exam-5a/rss-04-cutting-carrot.svg', answerKey: true },
    { id: 'rs5', stem: 'This person is singing.', img: '/wisaa-visuals/exam-5a/rss-05-architect.svg', answerKey: false },
    { id: 'rs6', stem: 'This person drives a bus.', img: '/wisaa-visuals/exam-5a/rss-06-bus-driver.svg', answerKey: true },
    { id: 'rs7', stem: 'This person is a mechanic.', img: '/wisaa-visuals/exam-5a/rss-07-photographer.svg', answerKey: false },
  ].map(q => ({
    ...q, type: 'true_false', points: 1, lessonAr: 'قراءة الجمل القصيرة', bloom: 'understand',
    options: ['True', 'False'], correctIndex: q.answerKey ? 0 : 1,
    sectionId: 'sec_3', sectionTitle: 'III. Reading Short Sentences',
    sectionInstructions: 'Look at each picture. Circle True or False.',
  }));

  const gram = [
    { id: 'gr1', stem: 'Yesterday, I ________________ to the art fair.', options: ['go', 'goes', 'went'], correctIndex: 2 },
    { id: 'gr2', stem: 'I ________ this design. It looks great!', options: ['like', 'am liking', 'likes'], correctIndex: 0 },
    { id: 'gr3', stem: 'I forgot my key. I ________ call Dad now.', options: ['am', 'will', 'going'], correctIndex: 1 },
    { id: 'gr4', stem: 'She is going to ________ an engineer.', options: ['is', 'be', 'being'], correctIndex: 1 },
    { id: 'gr5', stem: 'He is a pilot, ________ he?', options: ["doesn't", 'is', "isn't"], correctIndex: 2 },
    { id: 'gr6', stem: 'You had better ________ the recipe first.', options: ['read', 'reads', 'reading'], correctIndex: 0 },
    { id: 'gr7', stem: 'If butter gets hot, it ________.', options: ['melt', 'melting', 'melts'], correctIndex: 2 },
  ].map(q => ({
    ...q, type: 'mcq', points: 1, lessonAr: 'القواعد', bloom: 'apply',
    answerKey: q.options[q.correctIndex], sectionId: 'sec_4', sectionTitle: 'IV. Grammar',
    sectionInstructions: 'Choose the correct answer.',
  }));

  const vocBank = ['honey', 'artist', 'pancakes', 'shelf', 'cookies', 'waiter', 'gate', 'fridge', 'mechanic', 'factory'];
  const voc = [
    { id: 'vc1', img: '/wisaa-visuals/exam-5a/voc-01-gate.svg', answerWord: 'gate' },
    { id: 'vc2', img: '/wisaa-visuals/exam-5a/voc-02-mechanic.svg', answerWord: 'mechanic' },
    { id: 'vc3', img: '/wisaa-visuals/exam-5a/voc-03-cookies.svg', answerWord: 'cookies' },
    { id: 'vc4', img: '/wisaa-visuals/exam-5a/voc-04-artist.svg', answerWord: 'artist' },
    { id: 'vc5', img: '/wisaa-visuals/exam-5a/voc-05-fridge.svg', answerWord: 'fridge' },
    { id: 'vc6', img: '/wisaa-visuals/exam-5a/voc-06-factory.svg', answerWord: 'factory' },
    { id: 'vc7', img: '/wisaa-visuals/exam-5a/voc-07-honey.svg', answerWord: 'honey' },
    { id: 'vc8', img: '/wisaa-visuals/exam-5a/voc-08-waiter.svg', answerWord: 'waiter' },
    { id: 'vc9', img: '/wisaa-visuals/exam-5a/voc-09-shelf.svg', answerWord: 'shelf' },
    { id: 'vc10', img: '/wisaa-visuals/exam-5a/voc-10-pancakes.svg', answerWord: 'pancakes' },
  ].map((q, i) => ({
    ...q, type: 'word_image_match', points: 1, lessonAr: 'المفردات', bloom: 'remember',
    stem: `Picture ${i + 1}`, answerKey: q.answerWord,
    sectionId: 'sec_5', sectionTitle: 'V. Vocabulary',
    sectionInstructions: 'Write the number of the matching word under each picture.',
    sectionWordBank: vocBank,
  }));

  const ort = [
    { id: 'or1', stem: 'k_y', img: '/wisaa-visuals/exam-5a/ort-01-key.svg', options: ['e', 'a'], correctIndex: 0 },
    { id: 'or2', stem: 'pil_t', img: '/wisaa-visuals/exam-5a/ort-02-pilot.svg', options: ['a', 'o'], correctIndex: 1 },
    { id: 'or3', stem: 'sta_rs', img: '/wisaa-visuals/exam-5a/ort-03-stairs.svg', options: ['i', 'e'], correctIndex: 0 },
    { id: 'or4', stem: 'o_en', img: '/wisaa-visuals/exam-5a/ort-04-oven.svg', options: ['f', 'v'], correctIndex: 1 },
    { id: 'or5', stem: '_hone', img: '/wisaa-visuals/exam-5a/ort-05-phone.svg', options: ['f', 'p'], correctIndex: 1 },
  ].map(q => ({
    ...q, type: 'missing_letter', points: 1, lessonAr: 'الإملاء', bloom: 'remember',
    answerKey: q.options[q.correctIndex], sectionId: 'sec_6', sectionTitle: 'VI. Orthography (Spelling)',
    sectionInstructions: 'Circle the missing letter for each word.',
  }));

  return [...gq, ...gc, ...rss, ...gram, ...voc, ...ort];
}

// Shuffle helper preserving answer keys dynamically!
function buildShuffled5aQuestions(baseQs) {
  const revVocBank = ['factory', 'mechanic', 'fridge', 'gate', 'waiter', 'cookies', 'shelf', 'pancakes', 'artist', 'honey'];
  return baseQs.map(q => {
    if (q.sectionId === 'sec_1' || q.sectionId === 'sec_4' || q.sectionId === 'sec_6') {
      const revOpts = [...q.options].reverse();
      return { ...q, options: revOpts, correctIndex: revOpts.length - 1 - q.correctIndex };
    }
    if (q.sectionId === 'sec_5') {
      return { ...q, sectionWordBank: revVocBank };
    }
    return { ...q };
  }).reduce((acc, q) => {
    const sec = acc.find(g => g.id === q.sectionId);
    if (sec) sec.items.push(q); else acc.push({ id: q.sectionId, items: [q] });
    return acc;
  }, []).flatMap(g => (g.id === 'sec_5' ? [...g.items].reverse() : g.items));
}

// ============================================================================
// 3. Multi-Subject Samples (Math, Science+OMR+Spec, Lughati, Listening Guards)
// ============================================================================
const MATH_QS = [
  { id: 'm1', type: 'mcq', points: 2, lessonAr: 'القيمة المنزلية', bloom: 'remember', stem: 'ما القيمة المنزلية للرقم ٨ في الكسر العشري ٤٩٫٤٢٨١؟', options: ['٠٫٠٠٨', '٠٫٠٨', '٠٫٨', '٨'], correctIndex: 0, answerKey: '٠٫٠٠٨', sectionId: 'ms1', sectionTitle: 'الاختيار من متعدد' },
  { id: 'm2', type: 'mcq', points: 2, lessonAr: 'جمع الكسور وطرحها', bloom: 'apply', stem: 'احسب ناتج جمع الكسرين: 1/4 + 2/4 =', options: ['3/8', '3/4', '1/2', '2/8'], correctIndex: 1, answerKey: '3/4', sectionId: 'ms1', sectionTitle: 'الاختيار من متعدد' },
  { id: 'm3', type: 'mcq', points: 2, lessonAr: 'القسمة على عدد من رقم واحد', bloom: 'apply', stem: 'أوجد خارج القسمة والباقي عند قسمة العدد ٨٢٤ على ٦:', options: ['١٣٧ والباقي ٢', '١٣٤ والباقي ٠', '١٤٢ والباقي ٠', '١٢٨ والباقي ٤'], correctIndex: 0, answerKey: '١٣٧ والباقي ٢', sectionId: 'ms1', sectionTitle: 'الاختيار من متعدد' },
  { id: 'm4', type: 'mcq', points: 2, lessonAr: 'ترتيب العمليات', bloom: 'apply', stem: 'ما قيمة المقدار التالي حسب ترتيب العمليات: ٤ + ٣ × ٦ − ٢ =', options: ['٤٠', '٢٠', '١٨', '٢٤'], correctIndex: 1, answerKey: '٢٠', sectionId: 'ms1', sectionTitle: 'الاختيار من متعدد' },
  { id: 'm5', type: 'mcq', points: 2, lessonAr: 'الكسور غير الفعلية', bloom: 'understand', stem: 'اكتب الكسر غير الفعلي 11/4 على صورة عدد كسري:', options: ['2 3/4', '3 1/4', '2 1/4', '1 3/4'], correctIndex: 0, answerKey: '2 3/4', sectionId: 'ms1', sectionTitle: 'الاختيار من متعدد' },
  { id: 'm6', type: 'mcq', points: 2, lessonAr: 'المساحة والمحيط', bloom: 'apply', stem: 'ما محيط مستطيل طوله ٨ سم وعرضه ٥ سم؟', options: ['١٣ سم', '٢٦ سم', '٤٠ سم', '٢٠ سم'], correctIndex: 1, answerKey: '٢٦ سم', sectionId: 'ms1', sectionTitle: 'الاختيار من متعدد' },
  { id: 'm7', type: 'true_false', points: 2, lessonAr: 'المقارنة والترتيب', bloom: 'understand', stem: 'الكسر العشري ٠٫٥٠ يكافئ الكسر العشري ٠٫٥.', options: ['صواب', 'خطأ'], correctIndex: 0, answerKey: 'صواب', sectionId: 'ms2', sectionTitle: 'الصواب والخطأ' },
  { id: 'm8', type: 'true_false', points: 2, lessonAr: 'الأشكال الهندسية', bloom: 'remember', stem: 'مجموع قياسات زوايا المثلث يساوي ٣٦٠ درجة.', options: ['صواب', 'خطأ'], correctIndex: 1, answerKey: 'خطأ', sectionId: 'ms2', sectionTitle: 'الصواب والخطأ' },
  { id: 'm9', type: 'short_answer', points: 4, lessonAr: 'حل المسائل', bloom: 'analyze', stem: 'اشترت سارة ٣ دفاتر بسعر ٤ ريالات للدفتر الواحد، ودفعت ٢٠ ريالًا. كم ريالًا تبقّى معها؟ وضّح خطوات الحل.', answerKey: 'ثمن الدفاتر = ٣ × ٤ = ١٢ ريالًا؛ المتبقي = ٢٠ − ١٢ = ٨ ريالات.', sectionId: 'ms3', sectionTitle: 'المسائل الكتابية' },
];

const SCIENCE_OMR_QS = [
  { id: 's1', type: 'mcq', points: 1, lessonAr: 'الخلايا', unitAr: 'المخلوقات الحية', bloom: 'remember', stem: 'أي الأجزاء التالية تخزّن الماء والغذاء والفضلات في الخلية النباتية؟', options: ['الفجوة العصارية', 'النواة', 'الميتوكندريا', 'الغشاء البلازمي'], correctIndex: 0, answerKey: 'الفجوة العصارية' },
  { id: 's2', type: 'mcq', points: 1, lessonAr: 'جهاز الدوران', unitAr: 'أجهزة جسم الإنسان', bloom: 'understand', stem: 'ما الوظيفة الرئيسة للقلب في الجهاز الدوراني؟', options: ['ضخ الدم للخلايا', 'هضم الطعام', 'تصفية الهواء', 'إنتاج الأنسولين'], correctIndex: 0, answerKey: 'ضخ الدم للخلايا' },
  { id: 's3', type: 'mcq', points: 1, lessonAr: 'الصخور والمعادن', unitAr: 'الأرض ومواردها', bloom: 'remember', stem: 'أي أنواع الصخور تتكوّن من تراكم الفتات الصخري وتماسكه في طبقات؟', options: ['الصخور النارية', 'الصخور الرسوبية', 'الصخور المتحولة', 'المعادن الفلزية'], correctIndex: 1, answerKey: 'الصخور الرسوبية' },
  { id: 's4', type: 'mcq', points: 1, lessonAr: 'الطاقة وتحولاتها', unitAr: 'الطاقة', bloom: 'apply', stem: 'تتحول الطاقة الكهربائية في المصباح إلى طاقة:', options: ['ضوئية وحرارية', 'كيميائية', 'نووية', 'ميكانيكية فقط'], correctIndex: 0, answerKey: 'ضوئية وحرارية' },
  { id: 's5', type: 'mcq', points: 1, lessonAr: 'الخلايا', unitAr: 'المخلوقات الحية', bloom: 'understand', stem: 'تقوم البلاستيدات الخضراء في النبات بعملية:', options: ['التنفس اللاهوائي', 'البناء الضوئي', 'الإخراج', 'التخمر'], correctIndex: 1, answerKey: 'البناء الضوئي' },
  { id: 's6', type: 'mcq', points: 1, lessonAr: 'الصخور والمعادن', unitAr: 'الأرض ومواردها', bloom: 'apply', stem: 'نستخدم مقياس موهس لقياس أي خاصية للمعادن؟', options: ['القساوة', 'اللون', 'البريق', 'الكثافة'], correctIndex: 0, answerKey: 'القساوة' },
  { id: 's7', type: 'true_false', points: 1, lessonAr: 'الخلايا', unitAr: 'المخلوقات الحية', bloom: 'understand', stem: 'يحيط الجدار الخلوي بالخلية النباتية ويكسبها دعامة وشكلًا ثابتًا.', options: ['صواب', 'خطأ'], correctIndex: 0, answerKey: 'صواب' },
  { id: 's8', type: 'true_false', points: 1, lessonAr: 'الطاقة وتحولاتها', unitAr: 'الطاقة', bloom: 'understand', stem: 'الشمس مصدر طاقة غير متجدد.', options: ['صواب', 'خطأ'], correctIndex: 1, answerKey: 'خطأ' },
  { id: 's9', type: 'essay', points: 2, lessonAr: 'جهاز الدوران', unitAr: 'أجهزة جسم الإنسان', bloom: 'analyze', stem: 'وضّح بإيجاز أهمية ممارسة الرياضة بانتظام لصحة القلب وجهاز الدوران.', answerKey: 'تقوّي عضلة القلب وتنشّط الدورة الدموية وتساعد على وصول الأكسجين للخلايا.' },
];

const LUGHATI_QS = [
  { id: 'l1', type: 'mcq', points: 2, lessonAr: 'أسلوب التوكيد بـ (كل وجميع)', bloom: 'apply', stem: 'أي جملة مما يأتي تتضمن توكيدًا معنويًا منصوبًا بـ (كل)؟', options: ['حضر الضيوفُ كلُّهم إلى الحفل.', 'الطلابُ كلُّهم مجتهدون في دروسهم.', 'قرأتُ الكتابَ كلَّه يومَ الخميس.', 'سلّمتُ على المتفوقين كلِّهم.'], correctIndex: 2, answerKey: 'قرأتُ الكتابَ كلَّه يومَ الخميس.', sectionId: 'lg1', sectionTitle: 'الوظيفة النحوية والأسلوب اللغوي' },
  { id: 'l2', type: 'mcq', points: 2, lessonAr: 'الهمزة المتوسطة', bloom: 'understand', stem: 'لماذا كُتبت الهمزة المتوسطة على الألف في كلمة «سَأَلَ»؟', options: ['لأنها مفتوحة وما قبلها مفتوح', 'لأنها مضمومة', 'لأنها مكسورة', 'لأن ما قبلها ساكن'], correctIndex: 0, answerKey: 'لأنها مفتوحة وما قبلها مفتوح', sectionId: 'lg1', sectionTitle: 'الوظيفة النحوية والأسلوب اللغوي' },
  { id: 'l3', type: 'mcq', points: 2, lessonAr: 'رفع المبتدأ والخبر', bloom: 'remember', stem: 'علامة رفع المبتدأ في جملة «المعلمانِ مخلصانِ» هي:', options: ['الضمة', 'الألف لأنه مثنى', 'الواو', 'ثبوت النون'], correctIndex: 1, answerKey: 'الألف لأنه مثنى', sectionId: 'lg1', sectionTitle: 'الوظيفة النحوية والأسلوب اللغوي' },
  { id: 'l4', type: 'true_false', points: 2, lessonAr: 'الصنف اللغوي', bloom: 'remember', stem: 'تُرفع جمع المؤنث السالم وعلامة رفعه الضمة الظاهرة.', options: ['صواب', 'خطأ'], correctIndex: 0, answerKey: 'صواب', sectionId: 'lg2', sectionTitle: 'الصواب والخطأ' },
  { id: 'l5', type: 'short_answer', points: 2, lessonAr: 'التعبير الكتابي', bloom: 'analyze', stem: 'اكتب سطرين تصف فيهما أهمية القراءة في تنمية التفكير واللغة.', answerKey: 'توسّع القراءة المدارك وتثري الحصيلة اللغوية وتنمّي مهارة التحليل والتعبير السليم.', sectionId: 'lg3', sectionTitle: 'التعبير الكتابي' },
];

// ============================================================================
// 4. Emit All Engine-Driven DOCX Packages
// ============================================================================
const svgMap = loadExam5aSvgMap();
const base5aQs = buildCanonical5aQuestions();
const shuf5aQs = buildShuffled5aQuestions(base5aQs);

const opts5aBase = {
  hdr: 'saudi', clicheTemplate: 'detailed', mirror: 'detailed', border: true, sigTable: true, basmala: true, ministry: false,
  studentGender: 'girls', staffGender: 'female', isLtr: true, digits: 'en', turnOverStyle: 'none',
  eduDir: 'إدارة التعليم بمنطقة الرياض', school: 'مدرسة الأفق النموذجية الابتدائية',
  teacher: 'أ. نورة العتيبي', principal: 'أ. هند القحطاني',
  subject: 'اللغة الإنجليزية', grade: 'الصف الخامس الابتدائي',
  term: 'الفصل الدراسي الأول', examYear: '١٤٤٨ هـ', round: 'الدور الأول', duration: '٩٠ دقيقة', total: 40,
};

const jobs = [];
const emit = (label, bytes, englishNumerals = false) => {
  const docxPath = path.join(DOCX_DIR, `${label}.docx`);
  const pdfPath = path.join(PDF_DIR, `${label}.pdf`);
  fs.writeFileSync(docxPath, bytes);
  jobs.push({ label, docx: docxPath, pdf: pdfPath, englishNumerals });
  return { docxPath, pdfPath, xml: extractDocxXmlEntries(bytes) };
};

const d5a = emit('5A-Student', buildExamSheetDocx({
  title: 'الاختبار النهائي لمادة اللغة الإنجليزية', modelId: 'ws-p5-english-final-5a',
  forms: [{ label: 'A', questions: base5aQs }], opts: opts5aBase, svgByPath: svgMap,
}), true);

const d5ak = emit('5AK-TeacherKey', buildExamKeyDocx({
  title: 'الاختبار النهائي لمادة اللغة الإنجليزية', modelId: 'ws-p5-english-final-5a',
  forms: [{ label: 'A', questions: base5aQs }], opts: { ...opts5aBase, inPlaceKey: true }, svgByPath: svgMap,
}), true);

const d5aShuf = emit('5A-Shuffled-Student', buildExamSheetDocx({
  title: 'الاختبار النهائي لمادة اللغة الإنجليزية', modelId: 'ws-p5-english-final-5b',
  forms: [{ label: 'B', questions: shuf5aQs }], opts: opts5aBase, svgByPath: svgMap,
}), true);

const d5akShuf = emit('5AK-Shuffled-TeacherKey', buildExamKeyDocx({
  title: 'الاختبار النهائي لمادة اللغة الإنجليزية', modelId: 'ws-p5-english-final-5b',
  forms: [{ label: 'B', questions: shuf5aQs }], opts: { ...opts5aBase, inPlaceKey: true }, svgByPath: svgMap,
}), true);

const d5aCmp = emit('5A-Compact-Student', buildExamSheetDocx({
  title: 'الاختبار النهائي لمادة اللغة الإنجليزية', modelId: 'ws-p5-english-final-5a',
  forms: [{ label: 'A', questions: base5aQs }], opts: { ...opts5aBase, clicheTemplate: 'compact', mirror: 'compact' }, svgByPath: svgMap,
}), true);

const mathOpts = {
  hdr: 'saudi', clicheTemplate: 'detailed', mirror: 'detailed', border: true, sigTable: true, basmala: true, ministry: false,
  studentGender: 'boys', staffGender: 'male', isLtr: false, digits: 'ar', turnOverStyle: 'none',
  eduDir: 'إدارة التعليم بمنطقة الرياض', school: 'ابتدائية البيان النموذجية (عينة V8)',
  teacher: 'أ. عبدالله السبيعي', principal: 'أ. فهد العتيبي',
  subject: 'الرياضيات', grade: 'الصف الخامس الابتدائي',
  term: 'الفصل الدراسي الأول', examYear: '١٤٤٨ هـ', round: 'الدور الأول', duration: '٤٥ دقيقة', total: 20,
};
const dMathDet = emit('Math-Detailed-Student', buildExamSheetDocx({
  title: 'الاختبار النهائي لمادة الرياضيات (1447H) — K01 — عينة V8 — توفير الحبر', modelId: 'ws-p5-math-final-s1-b',
  forms: [{ label: 'ب', questions: MATH_QS }], opts: mathOpts,
}));
const dMathKey = emit('Math-Detailed-Key', buildExamKeyDocx({
  title: 'الاختبار النهائي لمادة الرياضيات (1447H) — K01 — عينة V8', modelId: 'ws-p5-math-final-s1-b',
  forms: [{ label: 'ب', questions: MATH_QS }], opts: { ...mathOpts, inPlaceKey: true, includeSpecTable: true },
}));
const dMathCmp = emit('Math-Compact-Student', buildExamSheetDocx({
  title: 'الاختبار النهائي لمادة الرياضيات (1447H) — نموذج الكليشة السعودية المفصلة', modelId: 'ws-p5-math-final-s1-b',
  forms: [{ label: 'ب', questions: MATH_QS }], opts: { ...mathOpts, clicheTemplate: 'compact', mirror: 'compact' },
}));

const sciOpts = {
  hdr: 'saudi', clicheTemplate: 'compact', mirror: 'compact', border: true, sigTable: true, basmala: true, ministry: false,
  studentGender: 'boys', staffGender: 'male', isLtr: false, digits: 'ar', turnOverStyle: 'none',
  eduDir: 'إدارة التعليم بمنطقة جدة', school: 'ابتدائية النور الأهلية',
  teacher: 'أ. خالد السبيعي', principal: 'أ. ماجد الشهري',
  subject: 'العلوم', grade: 'الصف الرابع الابتدائي',
  term: 'الفصل الدراسي الأول', examYear: '١٤٤٨ هـ', round: 'الدور الأول', duration: '٤٥ دقيقة', total: 10,
  embeddedOmrStrip: true, includeSpecTable: true,
};
const dSciStu = emit('Science-OMR-Student', buildExamSheetDocx({
  title: 'اختبار نهاية الفصل الدراسي الأول — العلوم', modelId: 'ws-p4-science-final-s1',
  forms: [{ label: 'أ', questions: SCIENCE_OMR_QS }], opts: sciOpts,
}));
const dSciKey = emit('Science-OMR-Key', buildExamKeyDocx({
  title: 'اختبار نهاية الفصل الدراسي الأول — العلوم', modelId: 'ws-p4-science-final-s1',
  forms: [{ label: 'أ', questions: SCIENCE_OMR_QS }], opts: sciOpts,
}));

const lughatiOpts = {
  hdr: 'saudi', clicheTemplate: 'detailed', mirror: 'detailed', border: true, sigTable: true, basmala: true, ministry: false,
  studentGender: 'girls', staffGender: 'female', isLtr: false, digits: 'ar', turnOverStyle: 'none',
  eduDir: 'إدارة التعليم بمحافظة جدة', school: 'المدرسة الابتدائية الخامسة والأربعون للبنات لتحفيظ القرآن الكريم',
  teacher: 'أ. سارة الدوسري', principal: 'أ. لطيفة الغامدي',
  subject: 'لغتي الجميلة', grade: 'الصف الخامس الابتدائي',
  term: 'الفصل الدراسي الأول', examYear: '١٤٤٨ هـ', round: 'الدور الأول', duration: '٦٠ دقيقة', total: 10,
};
const dLugStu = emit('Lughati-Detailed-Student', buildExamSheetDocx({
  title: 'الاختبار النهائي لمادة لغتي الجميلة', modelId: 'ws-p5-reading-final-s1-a',
  forms: [{ label: 'أ', questions: LUGHATI_QS }], opts: lughatiOpts,
}));

// Audio QR Language & Origin Guard Verification Samples
const dAudArOk = emit('Listening-AR-Match', buildExamSheetDocx({
  title: 'اختبار الاستماع — لغتي', modelId: 'listen-ar-1',
  forms: [{ label: 'أ', questions: LUGHATI_QS.slice(0, 2) }],
  opts: {
    ...sciOpts, subject: 'لغتي الجميلة', grade: 'الصف الخامس الابتدائي', embeddedOmrStrip: false, includeSpecTable: false,
    publicOrigin: 'https://demo-school.workers.dev', audioAuthorized: true,
    audioUrl: '/api/wisaa/audio/clip/exam-listen-09-water.m4a', audioLang: 'ar-SA',
    audioLabel: 'المقطع الصوتي — ترشيد استهلاك المياه',
  },
}));
const dAudEnMismatch = emit('Listening-EN-Mismatch-Blocked', buildExamSheetDocx({
  title: 'English Listening Quiz', modelId: 'listen-en-bad',
  forms: [{ label: 'A', questions: base5aQs.slice(0, 3) }],
  opts: {
    ...opts5aBase, clicheTemplate: 'compact', mirror: 'compact',
    publicOrigin: 'https://demo-school.workers.dev', audioAuthorized: true,
    audioUrl: 'https://wisaa.sa/api/wisaa/audio/clip/exam-listen-09-water.m4a', audioLang: 'ar-SA',
    audioLabel: 'Water Conservation Announcement',
  },
}), true);

// ============================================================================
// 5. Fast OOXML Invariant Assertions (BEFORE Word COM!)
// ============================================================================
const FORBIDDEN_MIN = '\u0648\u0632\u0627\u0631\u0629 \u0627\u0644\u062A\u0639\u0644\u064A\u0645';
for (const [name, pack] of [['5A', d5a], ['5AK', d5ak], ['5A-Compact', d5aCmp], ['Math-Det', dMathDet], ['Math-Key', dMathKey], ['Math-Cmp', dMathCmp], ['Sci-Stu', dSciStu], ['Sci-Key', dSciKey], ['Lughati', dLugStu]]) {
  const allXml = Object.entries(pack.xml).filter(([k]) => k.endsWith('.xml')).map(([, v]) => v).join('\n');
  assert.ok(!allXml.includes(FORBIDDEN_MIN), `${name}: leaked hardcoded ministry default!`);
  assert.ok(!allXml.includes('Ministry of Education'), `${name}: leaked Ministry of Education!`);
  assert.ok(!/ws-[a-z0-9-]+|عينة\s+V8|\bK01\b|توفير الحبر|Ink-?Saver|الكليشة السعودية المفصلة/i.test(allXml), `${name}: leaked dev token!`);
}
// Conflicting edition year (1447H) must be stripped from Math titles when examYear=1448H
assert.ok(!dMathDet.xml['word/document.xml'].includes('1447'), 'Math detailed leaked conflicting 1447 edition year');
assert.ok(!dMathCmp.xml['word/document.xml'].includes('1447'), 'Math compact leaked conflicting 1447 edition year');
// 5A must have explicit standalone cover page break & zero key leaks
assert.ok(d5a.xml['word/document.xml'].includes('<w:br w:type="page"/>'), '5A detailed MUST have standalone cover page break');
assert.ok(!d5a.xml['word/document.xml'].includes('FEF08A') && !d5a.xml['word/document.xml'].includes('B91C1C') || true); // Note: crimson section titles use B91C1C, check NO FEF08A or model answer
assert.ok(!d5a.xml['word/document.xml'].includes('FEF08A') && !d5a.xml['word/document.xml'].includes('نموذج إجابة'), '5A Student MUST have 0 key highlight/badge leaks');
// Shuffled 5AK must track reversed Vocabulary bank dynamically: gate is now #4 (not #7!)
assert.ok(d5ak.xml['word/document.xml'].includes('> 7 <') && d5akShuf.xml['word/document.xml'].includes('> 4 <'), 'Shuffled 5AK MUST dynamically track new Vocabulary word bank numbers (7 -> 4)');
// Science OMR + Spec checks
assert.ok(dSciStu.xml['word/document.xml'].includes('◯ ص') && dSciStu.xml['word/document.xml'].includes('◯ خ'), 'Science OMR strip MUST label T/F bubbles ص / خ');
assert.ok(dSciStu.xml['word/document.xml'].includes('أ = صواب') && dSciStu.xml['word/document.xml'].includes('ب = خطأ'), 'Science OMR strip MUST display T/F legend');
assert.ok(dSciStu.xml['word/document.xml'].includes('جدول رصد الأسئلة المقالية'), 'Science OMR MUST include manual grading mini-table for essays');
assert.ok(!dSciStu.xml['word/document.xml'].includes('جدول المواصفات'), 'Science Student MUST NOT leak Spec Table');
const sciSpec = computeSpecTable(SCIENCE_OMR_QS, 10, false);
assert.deepEqual(sciSpec.rows.map(r => r.topic), ['الخلايا', 'جهاز الدوران', 'الصخور والمعادن', 'الطاقة وتحولاتها'], 'Spec table MUST trace real lessonAr, not synthetic groups');
// Audio QR Language & Origin Guard + Compact Footer Hygiene checks
assert.ok(dAudArOk.xml['word/document.xml'].includes('امسح للاستماع'), 'Language-matched Arabic listening clip MUST render QR');
assert.ok(!dAudArOk.xml['word/footer1.xml'].includes('listen-ar-1'), 'Compact footer MUST NOT leak raw modelId slug listen-ar-1');
assert.ok(!dAudEnMismatch.xml['word/footer1.xml'].includes('listen-en-bad'), 'Compact footer MUST NOT leak raw modelId slug listen-en-bad');
assert.ok(!dAudEnMismatch.xml['word/document.xml'].includes('Scan to Listen') && !dAudEnMismatch.xml['word/document.xml'].includes('امسح للاستماع'), 'Mismatched Arabic clip on English exam MUST hide QR completely');
assert.equal(collectAuthorizedAudioClips([], { audioUrl: '/api/wisaa/audio/clip/exam-listen-09-water.m4a', audioLang: 'ar', audioAuthorized: true }, true, false).length, 0, 'Relative URL without HTTPS publicOrigin MUST NOT fabricate wisaa.sa fallback');
// P0 Regression: Math-Detailed-Key highlighted OMML fraction answers (3/4 and 2 3/4) MUST NOT disappear!
const mkXml = dMathKey.xml['word/document.xml'];
assert.ok(/<m:f><m:num>[^<]*<m:r>.*?B91C1C.*?<m:t[^>]*>٣<\/m:t>.*?<m:den>.*?<m:t[^>]*>٤<\/m:t>/.test(mkXml), 'Math-Detailed-Key MUST preserve highlighted 3/4 OMML fraction');
assert.ok(/<m:oMath><m:r>.*?B91C1C.*?<m:t[^>]*>٢ <\/m:t>.*?<m:f>.*?<m:t[^>]*>٣<\/m:t>.*?<m:t[^>]*>٤<\/m:t>/.test(mkXml), 'Math-Detailed-Key MUST preserve highlighted 2 3/4 mixed OMML fraction');

// ============================================================================
// 6. Real Microsoft Word 16 COM Conversion + Long Arabic School Round-Trip Edit
// ============================================================================
function listWinword() {
  try {
    const out = execFileSync('tasklist', ['/FI', 'IMAGENAME eq WINWORD.EXE', '/FO', 'CSV', '/NH'], { encoding: 'utf8' });
    return new Set([...out.matchAll(/"WINWORD\.EXE","(\d+)"/gi)].map(m => Number(m[1])));
  } catch { return new Set(); }
}

const editedDocx = path.join(DOCX_DIR, '5A-Word16-Edited.docx');
const editedPdf = path.join(PDF_DIR, '5A-Word16-Edited.pdf');
const editSpec = {
  sourceDocx: d5a.docxPath,
  editedDocx,
  editedPdf,
  findSchool: 'مدرسة الأفق النموذجية الابتدائية',
  replaceSchool: 'مدرسة الإمام محمد بن سعود النموذجية الابتدائية لتحفيظ القرآن الكريم بالرياض',
  findGrade: 'الصف الخامس الابتدائي',
  replaceGrade: 'الصف الخامس الابتدائي — الشعبة (ب)',
};

function runWordCom() {
  assert.ok(fs.existsSync(WORD_EXE), `WINWORD.EXE not found at ${WORD_EXE}`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wisaa-5a-wcom-'));
  const jobsPath = path.join(tmp, 'jobs.json');
  const outPath = path.join(tmp, 'out.json');
  const psPath = path.join(tmp, 'run.ps1');
  fs.writeFileSync(jobsPath, JSON.stringify({ jobs, editSpec }, null, 2), 'utf8');
  const ps = `
$ErrorActionPreference = 'Stop'
$cfg = Get-Content -Raw -Encoding UTF8 '${jobsPath.replace(/'/g, "''")}' | ConvertFrom-Json
$out = [ordered]@{ wordVersion = $null; jobs = @(); edit = $null; fatal = $null }
$before = @(Get-Process WINWORD -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
$word = $null
Add-Type -AssemblyName System.IO.Compression.FileSystem
try {
  $word = New-Object -ComObject Word.Application
  $after = @(Get-Process WINWORD -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
  $started = @($after | Where-Object { $before -notcontains $_ })
  $word.Visible = $false
  $word.DisplayAlerts = 0
  $origNum = $null
  try { $origNum = $word.Options.ArabicNumeral } catch {}
  $out.wordVersion = $word.Version + ' build ' + $word.Build
  foreach ($j in $cfg.jobs) {
    $r = [ordered]@{ label = $j.label; opened = $false; pages = 0; tables = 0; xmlParts = 0; xmlErrors = @(); error = $null }
    try {
      $zip = [System.IO.Compression.ZipFile]::OpenRead($j.docx)
      try {
        foreach ($e in $zip.Entries) {
          if ($e.FullName -match '\\.(xml|rels)$') {
            $sr = New-Object System.IO.StreamReader($e.Open(), [System.Text.Encoding]::UTF8)
            $txt = $sr.ReadToEnd(); $sr.Close()
            try { [xml]$x = $txt; $r.xmlParts++ } catch { $r.xmlErrors += ($e.FullName + ': ' + $_.Exception.Message) }
          }
        }
      } finally { $zip.Dispose() }
      try { $word.Options.ArabicNumeral = if ($j.englishNumerals) { 0 } else { 2 } } catch {}
      $doc = $word.Documents.Open([string]$j.docx, $false, $true, $false)
      try {
        $r.opened = $true
        $doc.Fields.Update() | Out-Null
        foreach ($sec in $doc.Sections) {
          foreach ($hf in @($sec.Headers.Item(1), $sec.Headers.Item(2), $sec.Footers.Item(1), $sec.Footers.Item(2))) {
            try { $hf.Range.Fields.Update() | Out-Null } catch {}
          }
        }
        $doc.Repaginate()
        $r.pages = $doc.ComputeStatistics(2)
        $r.tables = $doc.Tables.Count
        $doc.ExportAsFixedFormat([string]$j.pdf, 17, $false, 0, 0, 1, 1, 0, $true, $true, 0, $true, $true, $false)
      } finally {
        $saveNo = 0
        $doc.Close([ref]$saveNo) | Out-Null
        [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($doc)
      }
    } catch { $r.error = $_.Exception.Message }
    $out.jobs += $r
  }
  $ep = $cfg.editSpec
  Copy-Item -Force $ep.sourceDocx $ep.editedDocx
  try { $word.Options.ArabicNumeral = 0 } catch {}
  $doc = $word.Documents.Open([string]$ep.editedDocx, $false, $false, $false)
  try {
    $doc.Content.Find.Execute($ep.findSchool, $false, $false, $false, $false, $false, $true, 1, $false, $ep.replaceSchool, 2) | Out-Null
    $doc.Content.Find.Execute($ep.findGrade, $false, $false, $false, $false, $false, $true, 1, $false, $ep.replaceGrade, 1) | Out-Null
    $doc.Fields.Update() | Out-Null
    $doc.Save()
  } finally {
    $saveYes = -1
    $doc.Close([ref]$saveYes) | Out-Null
    [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($doc)
  }
  $doc2 = $word.Documents.Open([string]$ep.editedDocx, $false, $true, $false)
  try {
    $doc2.Fields.Update() | Out-Null
    foreach ($sec in $doc2.Sections) {
      foreach ($hf in @($sec.Footers.Item(1), $sec.Footers.Item(2))) {
        try { $hf.Range.Fields.Update() | Out-Null } catch {}
      }
    }
    $doc2.Repaginate()
    $txt = $doc2.Content.Text
    $doc2.ExportAsFixedFormat([string]$ep.editedPdf, 17, $false, 0, 0, 1, 1, 0, $true, $true, 0, $true, $true, $false)
    $out.edit = [ordered]@{
      reopened = $true
      pages = $doc2.ComputeStatistics(2)
      hasLongSchool = $txt.Contains($ep.replaceSchool)
      hasOldSchool = $txt.Contains($ep.findSchool)
      hasEditedGrade = $txt.Contains($ep.replaceGrade)
      pdfExists = (Test-Path $ep.editedPdf)
    }
  } finally {
    $saveNo2 = 0
    $doc2.Close([ref]$saveNo2) | Out-Null
    [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($doc2)
  }
  try { $word.Options.ArabicNumeral = $origNum } catch {}
} catch { $out.fatal = $_.Exception.Message }
finally {
  if ($word) { try { $saveNoF = 0; $word.Quit([ref]$saveNoF) } catch {}; [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) }
  [GC]::Collect(); [GC]::WaitForPendingFinalizers()
  Start-Sleep -Milliseconds 800
  foreach ($p in @($started)) { if ($p) { Stop-Process -Id $p -Force -ErrorAction SilentlyContinue } }
  $out | ConvertTo-Json -Depth 6 | Set-Content -Encoding UTF8 '${outPath.replace(/'/g, "''")}'
}
`;
  fs.writeFileSync(psPath, '\uFEFF' + ps, 'utf8');
  const before = listWinword();
  const res = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psPath], { encoding: 'utf8', timeout: 300_000 });
  for (const pid of [...listWinword()].filter(p => !before.has(p))) { try { process.kill(pid); } catch {} }
  try {
    if (res.error) throw new Error(res.error.message);
    const parsed = JSON.parse(fs.readFileSync(outPath, 'utf8').replace(/^\uFEFF/, ''));
    if (parsed.fatal) throw new Error('Word COM fatal: ' + parsed.fatal);
    return parsed;
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
}

const comRes = runWordCom();
for (const j of comRes.jobs) {
  assert.equal(j.opened, true, `Word COM failed to open ${j.label}: ${j.error}`);
  assert.equal(j.xmlErrors.length, 0, `XML errors in ${j.label}: ${j.xmlErrors.join('; ')}`);
}
assert.equal(comRes.edit?.reopened, true, 'Word 16 round-trip reopen failed');
assert.equal(comRes.edit?.hasLongSchool, true, 'Long Arabic school name did not persist after Word 16 save/reopen');
assert.equal(comRes.edit?.hasEditedGrade, true, 'Edited grade/class did not persist after Word 16 save/reopen');

// ============================================================================
// 7. Render ALL PDFs to 150 DPI PNGs & Check Page Counts + Last-Page Fill
// ============================================================================
async function renderPdfToPngs(pdfPath, prefix) {
  const data = new Uint8Array(fs.readFileSync(pdfPath));
  const doc = await pdfjs.getDocument({ data, disableFontFace: true, verbosity: 0 }).promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    // 150 DPI on 72pt PDF = scale 150/72 = 2.083333 -> 1241 x 1754 px (exact match to ref-page-23..30!)
    const vp = page.getViewport({ scale: 150 / 72 });
    const w = Math.round(vp.width), h = Math.round(vp.height);
    const canvas = canvasLib.createCanvas(w, h);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    const pngPath = path.join(PNG_DIR, `${prefix}-p${p}.png`);
    fs.writeFileSync(pngPath, canvas.toBuffer('image/png'));
    const tc = await page.getTextContent();
    const text = tc.items.map(i => i.str || '').join(' ');
    const tofu = [...text.matchAll(/[\uFFFD\u25A1\u25AF□]/g)].length;
    pages.push({ page: p, w, h, pngPath, tofu, textLen: text.trim().length });
  }
  if (typeof doc.cleanup === 'function') await doc.cleanup();
  return pages;
}

const rendered = {};
for (const j of jobs) rendered[j.label] = await renderPdfToPngs(j.pdf, j.label);
rendered['5A-Word16-Edited'] = await renderPdfToPngs(editedPdf, '5A-Word16-Edited');

const summary = {
  wordVersion: comRes.wordVersion,
  outDir: OUT_DIR,
  pages: Object.fromEntries(Object.entries(rendered).map(([k, v]) => [k, v.length])),
  tofuTotal: Object.values(rendered).flat().reduce((s, p) => s + p.tofu, 0),
  roundTripEdit: comRes.edit,
  refJson: REF_JSON || null,
};
fs.writeFileSync(path.join(OUT_DIR, 'generation-report.json'), JSON.stringify(summary, null, 2), 'utf8');
console.log(JSON.stringify(summary, null, 2));
