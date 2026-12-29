// Stage 3 Verification Suite (KEY-01..KEY-05, PRE-EX-1, PRE-EX-2, PRE-EX-5).
// Pure Node 22 ESM — zero external network calls, deterministic pass/fail.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {Miniflare} from 'miniflare';

import {
  MODELS as ALL_MODELS, preloadAllOffloadedPacks,
  fullItem,
  buildForms,
  stableOptionId,
  normalizeQuestionOptions,
  resolveAnswerByOptionId,
  classifyOptionShufflability,
  shuffleWordBankIndependent,
  computeExamContentHash,
  shuffleExamFormDeterministic,
  gradeByStableOptionId,
  reconcileQuestionAfterEdit,
  freezeExamSnapshotForAttempt,
  invalidateAccreditationOnContentEdit,
  recordLayoutExportRender,
  analyzeAnswerKeyPatterns,
  assessItemReuseAndIndependence,
  auditVariantPairDeep,
} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {
  SCI_SVG_A_V7,
  SCI_SVG_B_V7,
  SCI_MEDIA_A_V7,
  SCI_MEDIA_B_V7,
  FORM_A_SVGS,
  FORM_B_SVGS,
  PACK09_TEACHER_LISTENING_SCRIPT,
  PACK09_TEACHER_READING_PASSAGE,
  buildEnglish5FormA,
  buildEnglish5FormB,
  buildEnglish5FormC,
  buildPack09ListeningExam,
  projectPack09ForStudent,
  projectPack09ForTeacher,
  buildPack10aDiagnosticMath,
  buildPack10bPrePostScience,
  buildPack10cAccessibleMath,
} from './wisaa-bank/pack-delivery-v7.mjs';
import {
  EXAM_LISTENING_CLIPS,
  buildAudioManifestPayload,
  buildRecordingTargetsCatalog,
  getStudentListeningAudioMeta,
  getTeacherListeningScript,
  handleApi as handleAudioApi,
} from '../cloudflare/published81/wisaa/audio-studio.mjs';
import {buildExamSheetDocx, buildExamKeyDocx} from '../cloudflare/published81/wisaa/docx-export.mjs';
import {processOmrStrip} from '../cloudflare/published81/wisaa/grading-engine.mjs';
import {WisaaError, jsonRes, SECURITY_HEADERS} from '../cloudflare/published81/wisaa/wisaa-http.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const AUDIO_ASSETS_DIR = path.join(PROJECT_ROOT, 'cloudflare', 'published81', 'wisaa', 'audio-assets');

// Use the same private build output and integrity-checked loader as a local Worker.
// No network, target substitution or synthetic questions.
const privateBank = {ASSETS: {async fetch(request) {
  const url = new URL(request.url);
  assert.equal(url.origin, 'https://assets.local');
  assert.match(url.pathname, /^\/__wisaa_private\/bank\/v8-1447h\/[pms][1-6]-[a-z_]+\.json$/);
  const bytes = await fs.promises.readFile(path.join(PROJECT_ROOT, 'dist/public-draft/assets', url.pathname));
  return new Response(bytes, {headers:{'content-type':'application/json'}});
}}};
const results = [];
let passed = 0;
let failed = 0;

async function check(id, title, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    passed++;
    results.push({id, title, ok: true, ms: Date.now() - t0, detail});
    console.log(`PASS  ${id} — ${title}${detail ? ' :: ' + detail : ''}`);
  } catch (err) {
    failed++;
    results.push({id, title, ok: false, ms: Date.now() - t0, error: err?.message || String(err)});
    console.error(`FAIL  ${id} — ${title}`);
    console.error('      ' + (err?.stack || err?.message || String(err)));
  }
}

function modelItems(model) {
  return (model?.items || []).map(id => {
    const it = fullItem(id, model);
    return it ? {id, ...it} : null;
  }).filter(Boolean);
}

function modelById(id) {
  const m = ALL_MODELS.find(x => x.id === id);
  assert.ok(m, `Missing catalog model ${id}`);
  return m;
}

// Minimal ZIP reader for inspecting real DOCX XML (zero external deps)
function readZipXmlEntries(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65558); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  assert.ok(eocd >= 0, 'Invalid DOCX zip: missing EOCD');
  const cdOffset = dv.getUint32(eocd + 16, true);
  const cdCount = dv.getUint16(eocd + 10, true);
  const entries = {};
  let pos = cdOffset;
  for (let i = 0; i < cdCount; i++) {
    assert.equal(dv.getUint32(pos, true), 0x02014b50, 'Invalid ZIP central directory header');
    const method = dv.getUint16(pos + 10, true);
    const compSize = dv.getUint32(pos + 20, true);
    const nameLen = dv.getUint16(pos + 28, true);
    const extraLen = dv.getUint16(pos + 30, true);
    const commentLen = dv.getUint16(pos + 32, true);
    const localOff = dv.getUint32(pos + 42, true);
    const name = Buffer.from(u8.subarray(pos + 46, pos + 46 + nameLen)).toString('utf8');
    pos += 46 + nameLen + extraLen + commentLen;
    if (!name.endsWith('.xml') && !name.endsWith('.rels')) continue;
    const lNameLen = dv.getUint16(localOff + 26, true);
    const lExtraLen = dv.getUint16(localOff + 28, true);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const raw = u8.subarray(dataStart, dataStart + compSize);
    const decoded = method === 0 ? Buffer.from(raw) : zlib.inflateRawSync(raw);
    entries[name] = decoded.toString('utf8');
  }
  return entries;
}

function parseNumericSimple(s) {
  const t = String(s || '').trim().replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[٫,،]/g, '.');
  const m = /^[+-]?\d+(?:\.\d+)?$/.exec(t);
  return m ? Number(m[0]) : null;
}

function shaShort(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

// ============================================================================
// KEY-01: Answer-key fairness across ALL 93 finals, ALL 167 original models & 19 delivery sheets
// ============================================================================
await check('KEY-01.1', 'Embedded V7: 93 finals and 167 original models pass the full answer-key fairness checks', () => {
  return verifyKeyFairness(ALL_MODELS.filter(m => !m.offloadedV8), 350, 93, 167);
});
await check('KEY-01.COMBINED', 'All 417 finals and 491 original models pass the same checks after loading 81 private packs', async () => {
  assert.equal((await preloadAllOffloadedPacks(privateBank)).length, 81);
  assert.equal(ALL_MODELS.filter(m => m.offloadedV8 && m.contentLoaded).length, 324);
  return verifyKeyFairness(ALL_MODELS, 674, 417, 491);
});

function verifyKeyFairness(models, modelCount, finalCount, originalCount) {
  const finals = models.filter(m => m.examType === 'final');
  const orig = models.filter(m => m.source === 'wisaa_original_bank');
  assert.equal(models.length, modelCount);
  assert.equal(finals.length, finalCount);
  assert.equal(orig.length, originalCount);
  const finalSigs = new Set();
  const startCounts = [0, 0, 0, 0];
  const transCounts = [0, 0, 0, 0];
  let totalFinalItems = 0;
  let totalFinalLongest = 0;

  let monotonicNumericGuarded = 0;

  for (const m of orig) {
    const items = modelItems(m);
    assert.equal(items.length, m.count, 'Incomplete key check for ' + m.id);
    const rep = analyzeAnswerKeyPatterns(items);
    assert.equal(rep.cyclicForward, false, `${m.id}: forward cyclic (${rep.keyVector})`);
    assert.equal(rep.cyclicBackward, false, `${m.id}: backward cyclic (${rep.keyVector})`);
    assert.equal(rep.periodicPeriod, 0, `${m.id}: periodic-${rep.periodicPeriod} (${rep.keyVector})`);
    assert.ok(rep.maxRun < 3, `${m.id}: run>=3 (${rep.keyVector})`);
    assert.equal(rep.dominantSkew, false, `${m.id}: dominant skew ${rep.dominantRatio} (${rep.keyVector})`);
    assert.equal(rep.lengthOutliers.length, 0, `${m.id}: extreme length outliers ${JSON.stringify(rep.lengthOutliers)}`);
    assert.ok(rep.strictlyLongestRatio < 0.6, `${m.id}: high longest-option ratio ${rep.strictlyLongestRatio}`);
    assert.equal(rep.visualLeaks.length, 0, `${m.id}: visual leak ${JSON.stringify(rep.visualLeaks)}`);

    // Verify every monotonic numeric MCQ is guarded (`fixed_all`) and preserves semantic order in buildForms
    for (const it of items) {
      const nums = (it.o || []).map(parseNumericSimple);
      if (nums.length >= 3 && nums.every(v => v !== null)) {
        const asc = nums.every((v, i) => i === 0 || nums[i - 1] < v);
        const desc = nums.every((v, i) => i === 0 || nums[i - 1] > v);
        if (asc || desc) {
          const g = classifyOptionShufflability(it);
          assert.equal(g.mode, 'fixed_all', `${m.id}/${it.id}: monotonic numeric options must be locked (${g.mode})`);
          monotonicNumericGuarded++;
        }
      }
    }

    if (m.examType === 'final') {
      finalSigs.add(rep.keyVector);
      const keys = items.map(x => x.c);
      startCounts[keys[0]]++;
      for (let i = 1; i < keys.length; i++) transCounts[((keys[i] - keys[i - 1]) % 4 + 4) % 4]++;
      totalFinalItems += items.length;
      totalFinalLongest += Math.round(rep.strictlyLongestRatio * items.length);
    }
  }

  assert.equal(finalSigs.size, finals.length, `Finals must not share one replacement template: ${finalSigs.size}/${finals.length} distinct`);
  assert.ok(startCounts.every(c => c >= 15), `Start letters skewed across ${finalCount} finals: ${JSON.stringify(startCounts)}`);
  assert.ok(transCounts.every(c => c >= 40), `Transition deltas skewed across ${finalCount} finals: ${JSON.stringify(transCounts)}`);
  const longestPct = totalFinalLongest / totalFinalItems;
  assert.ok(longestPct < 0.30, `Overall finals strictly-longest correct ratio too high: ${(longestPct * 100).toFixed(1)}%`);

  // Explicit check on Arabic 5th A & B (formerly repeating أبجدأبجدأ = 012301230)
  const arA = analyzeAnswerKeyPatterns(modelItems(modelById('ws-p5-reading-final-1')));
  const arB = analyzeAnswerKeyPatterns(modelItems(modelById('ws-p5-reading-final-2')));
  assert.notEqual(arA.keyVector, '012301230', 'Arabic 5th A still cyclic!');
  assert.notEqual(arB.keyVector, '012301230', 'Arabic 5th B still cyclic!');
  assert.notEqual(arA.keyVector, arB.keyVector, 'Arabic 5th A and B must have distinct key vectors');

  return `finals=${finalSigs.size}/${finalCount} distinct, cyclic=0/${finalCount}, orig=${orig.length}/${originalCount} pass, monoNumericGuarded=${monotonicNumericGuarded}, starts=${JSON.stringify(startCounts)}, longest=${(longestPct * 100).toFixed(1)}%, ar5A=${arA.keyVector}, ar5B=${arB.keyVector}`;
}

await check('KEY-01.2', 'All 19 Arabic delivery sheets (0/19 cyclic) + adversarial negative anti-pattern detectors', () => {
  const pack07Items = [
    ...modelItems(modelById('ws-p5-islamic-final-1')).slice(0, 4),
    ...modelItems(modelById('ws-p5-social-final-1')).slice(0, 4),
    ...modelItems(modelById('ws-p5-digital-final-1')).slice(0, 4),
  ];
  const p10a = buildPack10aDiagnosticMath();
  const p10b = buildPack10bPrePostScience();
  const p10c = buildPack10cAccessibleMath();

  const deliverySheets = [
    ['01A', modelItems(modelById('ws-p5-reading-final-1'))],
    ['01B', modelItems(modelById('ws-p5-reading-final-2'))],
    ['02A', modelItems(modelById('ws-p5-math-final-1'))],
    ['02B', modelItems(modelById('ws-p5-math-final-2'))],
    ['03A', modelItems(modelById('ws-p5-science-final-1'))],
    ['03B', modelItems(modelById('ws-p5-science-final-2'))],
    ['05A', modelItems(modelById('ws-m3-math-central-1'))],
    ['05B', modelItems(modelById('ws-m3-math-central-2'))],
    ['06A', modelItems(modelById('ws-m3-science-central-1'))],
    ['06bA', modelItems(modelById('ws-m3-reading-central-1'))],
    ['07A', pack07Items],
    ['08A', modelItems(modelById('ws-s1-physics-final-1'))],
    ['08B', modelItems(modelById('ws-s1-physics-final-2'))],
    ['08bA', modelItems(modelById('ws-s1-chemistry-final-1'))],
    ['08bB', modelItems(modelById('ws-s1-chemistry-final-2'))],
    ['10aA', p10a.questions],
    ['10bA', p10b.formA.questions],
    ['10bB', p10b.formB.questions],
    ['10cA', p10c.questions],
  ];
  assert.equal(deliverySheets.length, 19);
  for (const [name, items] of deliverySheets) {
    const rep = analyzeAnswerKeyPatterns(items);
    assert.equal(rep.passed, true, `Delivery sheet ${name} failed KEY-01: ${JSON.stringify(rep)}`);
  }

  // Adversarial negative probes: EVERY pattern class MUST be caught!
  const mkSeq = arr => arr.map((c, i) => ({id: `n${i}`, o: ['ألف', 'باء', 'جيم', 'دال'], c}));
  for (let start = 0; start < 4; start++) {
    const fwd = Array.from({length: 6}, (_, k) => (start + k) % 4);
    const r = analyzeAnswerKeyPatterns(mkSeq(fwd));
    assert.equal(r.cyclicForward, true, `Must reject forward cyclic from start=${start}`);
    assert.equal(r.passed, false);
  }
  assert.equal(analyzeAnswerKeyPatterns(mkSeq([3, 2, 1, 0, 3, 2])).cyclicBackward, true, 'Must reject backward cyclic');
  assert.equal(analyzeAnswerKeyPatterns(mkSeq([0, 2, 0, 2, 0, 2])).periodicPeriod, 2, 'Must reject periodic-2');
  assert.equal(analyzeAnswerKeyPatterns(mkSeq([2, 0, 3, 1, 2, 0, 3, 1])).periodicPeriod, 4, 'Must reject periodic-4');
  assert.ok(analyzeAnswerKeyPatterns(mkSeq([1, 1, 1, 0, 2, 3])).maxRun >= 3, 'Must reject run>=3');
  assert.equal(analyzeAnswerKeyPatterns(mkSeq([0, 2, 0, 1, 0, 3])).dominantSkew, true, 'Must reject >=50% dominant letter');

  // Length outlier probe
  const longProbe = analyzeAnswerKeyPatterns([{
    id: 'len1',
    o: ['قصير', 'قصير', 'إجابة طويلة ومفصلة جدًا تكشف الحل بصريًا للطالب فورًا', 'قصير'],
    c: 2,
  }]);
  assert.ok(longProbe.lengthOutliers.length === 1 && !longProbe.passed, 'Must reject extreme option-length cue');

  // Leak probes: filename, alt, SVG comment, SVG text, SVG hidden layer
  const leakCases = [
    ['filename', {id: 'lk1', answerKey: 'volcano', media: {src: '/img/volcano_clue.svg', alt: 'Picture 1'}}],
    ['alt', {id: 'lk2', answerKey: 'volcano', media: {alt: 'Picture of a volcano erupting'}}],
    ['svg_comment', {id: 'lk3', answerKey: 'volcano', media: {alt: 'Picture 1', svg: '<svg><!-- answer: volcano --></svg>'}}],
    ['svg_text', {id: 'lk4', answerKey: 'volcano', media: {alt: 'Picture 1', svg: '<svg><text>volcano</text></svg>'}}],
    ['svg_hidden_layer', {id: 'lk5', answerKey: 'volcano', media: {alt: 'Picture 1', svg: '<svg><g display="none">volcano</g></svg>'}}],
  ];
  for (const [where, item] of leakCases) {
    const lr = analyzeAnswerKeyPatterns([item]);
    assert.ok(lr.visualLeaks.some(x => x.where === where) && !lr.passed, `Must catch ${where} answer leak`);
  }

  return '19/19 delivery sheets non-cyclic (down from 14/19), 4/4 start-index cyclic + backward + periodic + run + dominant + length + 5/5 leak probes rejected';
});

// ============================================================================
// KEY-02: Stable optionId, deterministic shuffle, non-shuffleable guards, OMR/Word/Forms parity & accreditation invalidation
// ============================================================================
await check('KEY-02.1', 'Stable optionId storage, deterministic seeded shuffle & cross-channel OMR/Word/Forms grading parity', async () => {
  const m = modelById('ws-p5-science-final-1');
  const formSrc = {
    formCode: 'أ',
    questions: modelItems(m).map((it, idx) => ({
      id: it.id,
      sectionId: 'sec_1',
      sectionTitle: 'الأسئلة الموضوعية',
      type: 'mcq',
      points: 1,
      stem: it.q,
      options: it.o.map((text, oi) => ({id: stableOptionId(it.id, oi), text})),
      correctOptionId: stableOptionId(it.id, it.c),
      correctIndex: it.c,
      answerKey: it.o[it.c],
      explanation: it.e || '',
      slot: idx + 1,
    })),
  };

  // Reproducibility: identical seed + version => byte-identical form & keyMap
  const run1 = shuffleExamFormDeterministic(formSrc, {examId: m.id, formCode: 'ج', version: '1.0', seed: 99123});
  const run2 = shuffleExamFormDeterministic(formSrc, {examId: m.id, formCode: 'ج', version: '1.0', seed: 99123});
  assert.deepEqual(run1, run2, 'Reopening/resuming with same seed+version must yield identical shuffled form');
  assert.equal(run1.kind, 'shuffled_copy');
  assert.equal(run1.independentVariant, false);

  // Different seed produces different permutation while preserving exact correctOptionId & text!
  const run3 = shuffleExamFormDeterministic(formSrc, {examId: m.id, formCode: 'د', version: '1.0', seed: 44771});
  assert.notDeepEqual(run1.questions.map(q => q.id), run3.questions.map(q => q.id), 'Different seed must reorder questions');
  for (const q of run1.questions) {
    const orig = formSrc.questions.find(x => x.id === q.id);
    assert.equal(q.correctOptionId, orig.correctOptionId, `${q.id}: correctOptionId drifted after shuffle`);
    assert.equal(q.options[q.correctIndex].text, orig.answerKey, `${q.id}: post-shuffle option text mismatch`);
  }

  // Cross-channel grading parity: optionId, Arabic slot letter, 0-based index, exact text & OMR strip!
  for (const q of run1.questions) {
    const byId = gradeByStableOptionId(q, q.correctOptionId);
    const byLetter = gradeByStableOptionId(q, q.correctSlotLetter);
    const byIdx = gradeByStableOptionId(q, q.correctIndex);
    const byText = gradeByStableOptionId(q, q.answerKey);
    const wrongIdx = (q.correctIndex + 1) % q.options.length;
    const wrong = gradeByStableOptionId(q, wrongIdx);
    assert.ok(byId.isCorrect && byLetter.isCorrect && byIdx.isCorrect && byText.isCorrect, `${q.id}: grading parity failed`);
    assert.equal(wrong.isCorrect, false, `${q.id}: wrong option must fail`);
  }

  // OMR bubble-slot alignment with processOmrStrip on shuffled Form C
  const omrFormId = `${m.id}#form-C#v1.0`;
  const omrKey = {
    formId: omrFormId,
    answerKey: run1.answerKeyMap.map(k => ({...k, bubble: k.bubbleSlot !== null})),
  };
  const omrStrip = {
    formId: omrFormId,
    studentId: 'stu_omr_1',
    marks: run1.answerKeyMap.filter(k => k.bubbleSlot !== null).map(k => ({
      slot: k.bubbleSlot,
      selected: [k.correctSlotLetter],
      confidence: 0.98,
    })),
  };
  const omrRes = processOmrStrip(omrStrip, omrKey);
  assert.equal(omrRes.ok, true, `OMR grading failed: ${JSON.stringify(omrRes)}`);
  assert.equal(omrRes.objectiveEarned, run1.totalPoints, `OMR score mismatch on shuffled form: ${omrRes.objectiveEarned} vs ${run1.totalPoints}`);
  assert.equal(omrRes.needsReview.length, 0);
  // Negative OMR form-version mismatch check (student scanned Form A sheet against Form C key!)
  const mismatchOmr = processOmrStrip({...omrStrip, formId: `${m.id}#form-A#v1.0`}, omrKey);
  assert.equal(mismatchOmr.ok, false);
  assert.equal(mismatchOmr.blockedReason, 'form_version_mismatch');

  // Word DOCX export alignment check (post-shuffle answer key)
  const docxKey = buildExamKeyDocx({
    title: 'اختبار العلوم — نسخة خلط ج',
    metaLine: 'الصف الخامس الابتدائي · العلوم',
    modelId: m.id,
    forms: [{label: 'ج', questions: run1.questions}],
    opts: {tpl: 'exam', omr: true},
  });
  const xml = readZipXmlEntries(docxKey)['word/document.xml'] || '';
  assert.ok(xml.includes(run1.questions[0].answerKey), 'TeacherKey DOCX must reflect post-shuffle answer key');

  // buildForms backward-compatibility + stable optionIds + kind metadata
  const forms = buildForms(m, m.items, 3, {withKeys: true, version: '2.0'});
  const formsRepeat = buildForms(m, m.items, 3, {withKeys: true, version: '2.0'});
  assert.deepEqual(forms, formsRepeat, 'buildForms must be deterministic');
  assert.equal(forms[0].kind, 'primary');
  assert.equal(forms[0].independentVariant, true);
  assert.equal(forms[1].kind, 'shuffled_copy');
  assert.equal(forms[1].independentVariant, false);
  assert.ok(forms[1].questions.every(q => Array.isArray(q.optionIds) && q.optionIds[q.key] === q.correctOptionId));

  return `deterministic=true, OMR=${omrRes.objectiveEarned}/${run1.totalPoints} (formMismatch blocked), DOCX+Forms+optionId parity=100%`;
});

await check('KEY-02.2', 'Non-shuffleable guards pin tail anchors & lock positional/numeric/ordinal/image-label/T-F items', () => {
  const cases = [
    {
      name: 'tail_ar_all',
      q: {id: 'g1', type: 'mcq', stem: 'أيّ مما يلي من خصائص المعادن؟', options: [{id: 'o1', text: 'اللمعان'}, {id: 'o2', text: 'توصيل الحرارة'}, {id: 'o3', text: 'القابلية للطرق'}, {id: 'o4', text: 'جميع ما سبق'}], correctOptionId: 'o4'},
      expectMode: 'pin_tail',
    },
    {
      name: 'tail_en_none',
      q: {id: 'g2', type: 'mcq', stem: 'Which planet has rings made of ice?', options: [{id: 'o1', text: 'Mercury'}, {id: 'o2', text: 'Venus'}, {id: 'o3', text: 'Mars'}, {id: 'o4', text: 'None of the above'}], correctOptionId: 'o4'},
      expectMode: 'pin_tail',
    },
    {
      name: 'pos_ref_ar',
      q: {id: 'g3', type: 'mcq', stem: 'ما الموارد المتجددة؟', options: [{id: 'o1', text: 'الشمس'}, {id: 'o2', text: 'الرياح'}, {id: 'o3', text: 'الفحم'}, {id: 'o4', text: 'أ و ب معًا'}], correctOptionId: 'o4'},
      expectMode: 'fixed_all',
    },
    {
      name: 'pos_ref_en',
      q: {id: 'g4', type: 'mcq', stem: 'Which are mammals?', options: [{id: 'o1', text: 'Whale'}, {id: 'o2', text: 'Bat'}, {id: 'o3', text: 'Shark'}, {id: 'o4', text: 'Both A and B'}], correctOptionId: 'o4'},
      expectMode: 'fixed_all',
    },
    {
      name: 'true_false',
      q: {id: 'g5', type: 'true_false', stem: 'الشمس نجم.', options: [{id: 'o1', text: 'صواب'}, {id: 'o2', text: 'خطأ'}], correctOptionId: 'o1'},
      expectMode: 'fixed_all',
    },
    {
      name: 'numeric_asc',
      q: {id: 'g6', type: 'mcq', stem: 'كم 5 × 4؟', options: [{id: 'o1', text: '10'}, {id: 'o2', text: '15'}, {id: 'o3', text: '20'}, {id: 'o4', text: '25'}], correctOptionId: 'o3'},
      expectMode: 'fixed_all',
    },
    {
      name: 'numeric_desc',
      q: {id: 'g7', type: 'mcq', stem: 'كم 5 × 4؟', options: [{id: 'o1', text: '25'}, {id: 'o2', text: '20'}, {id: 'o3', text: '15'}, {id: 'o4', text: '10'}], correctOptionId: 'o2'},
      expectMode: 'fixed_all',
    },
    {
      name: 'ordinal_scale',
      q: {id: 'g8', type: 'mcq', stem: 'ما ترتيب الحدث في القصة؟', options: [{id: 'o1', text: 'الأول'}, {id: 'o2', text: 'الثاني'}, {id: 'o3', text: 'الثالث'}, {id: 'o4', text: 'الرابع'}], correctOptionId: 'o2'},
      expectMode: 'fixed_all',
    },
    {
      name: 'image_label_binding',
      q: {id: 'g9', type: 'mcq', stem: 'أي جزء مشار إليه في الشكل يمثل الجذر؟', media: {type: 'image', svg: '<svg/>'}, options: [{id: 'o1', text: 'الشكل أ'}, {id: 'o2', text: 'الشكل ب'}, {id: 'o3', text: 'الشكل ج'}, {id: 'o4', text: 'الشكل د'}], correctOptionId: 'o3'},
      expectMode: 'fixed_all',
    },
    {
      name: 'explicit_lock',
      q: {id: 'g10', type: 'mcq', lockOptionOrder: true, stem: 'سؤال مقفل', options: [{id: 'o1', text: 'واحد'}, {id: 'o2', text: 'اثنان'}, {id: 'o3', text: 'ثلاثة'}], correctOptionId: 'o2'},
      expectMode: 'fixed_all',
    },
    // Defect-3 verifier-2 probes: thousands separators, Arabic ٬, SI/counted units, diacritic & expanded anchors, standalone كلاهما vs non-positional sentence
    {
      name: 'numeric_commas_en',
      q: {id: 'g11', type: 'mcq', stem: 'ما القيمة؟', options: [{id: 'o1', text: '500'}, {id: 'o2', text: '1,000'}, {id: 'o3', text: '1,500'}, {id: 'o4', text: '2,000'}], correctOptionId: 'o2'},
      expectMode: 'fixed_all',
    },
    {
      name: 'numeric_commas_ar',
      q: {id: 'g12', type: 'mcq', stem: 'ما القيمة؟', options: [{id: 'o1', text: '٥٠٠'}, {id: 'o2', text: '١٬٠٠٠'}, {id: 'o3', text: '١٬٥٠٠'}, {id: 'o4', text: '٢٬٠٠٠'}], correctOptionId: 'o3'},
      expectMode: 'fixed_all',
    },
    {
      name: 'numeric_si_ms',
      q: {id: 'g13', type: 'mcq', stem: 'احسب السرعة.', options: [{id: 'o1', text: '15 m/s'}, {id: 'o2', text: '25 m/s'}, {id: 'o3', text: '30 m/s'}, {id: 'o4', text: '45 m/s'}], correctOptionId: 'o3'},
      expectMode: 'fixed_all',
    },
    {
      name: 'numeric_si_mol',
      q: {id: 'g14', type: 'mcq', stem: 'كم عدد المولات؟', options: [{id: 'o1', text: '0.5 mol'}, {id: 'o2', text: '1.0 mol'}, {id: 'o3', text: '2.0 mol'}, {id: 'o4', text: '3.0 mol'}], correctOptionId: 'o3'},
      expectMode: 'fixed_all',
    },
    {
      name: 'numeric_counted_ar',
      q: {id: 'g15', type: 'mcq', stem: 'كم قلمًا؟', options: [{id: 'o1', text: '٣ أقلام'}, {id: 'o2', text: '٤ أقلام'}, {id: 'o3', text: '٥ أقلام'}, {id: 'o4', text: '٦ أقلام'}], correctOptionId: 'o2'},
      expectMode: 'fixed_all',
    },
    {
      name: 'tail_diacritics_dhukira',
      q: {id: 'g16', type: 'mcq', stem: 'أيّ مما يلي؟', options: [{id: 'o1', text: 'خيار واحد'}, {id: 'o2', text: 'خيار ثانٍ'}, {id: 'o3', text: 'خيار ثالث'}, {id: 'o4', text: 'جميع ما ذُكر'}], correctOptionId: 'o4'},
      expectMode: 'pin_tail',
    },
    {
      name: 'tail_diacritics_none',
      q: {id: 'g17', type: 'mcq', stem: 'أيّ مما يلي؟', options: [{id: 'o1', text: 'خيار واحد'}, {id: 'o2', text: 'خيار ثانٍ'}, {id: 'o3', text: 'خيار ثالث'}, {id: 'o4', text: 'لا شيء ممّا سَبق'}], correctOptionId: 'o4'},
      expectMode: 'pin_tail',
    },
    {
      name: 'tail_all_choices_correct',
      q: {id: 'g18', type: 'mcq', stem: 'أيّ مما يلي؟', options: [{id: 'o1', text: 'خيار واحد'}, {id: 'o2', text: 'خيار ثانٍ'}, {id: 'o3', text: 'خيار ثالث'}, {id: 'o4', text: 'جميع الخيارات صحيحة'}], correctOptionId: 'o4'},
      expectMode: 'pin_tail',
    },
    {
      name: 'pos_standalone_kilahuma',
      q: {id: 'g19', type: 'mcq', stem: 'أيّ مما يلي؟', options: [{id: 'o1', text: 'الأول'}, {id: 'o2', text: 'الثاني'}, {id: 'o3', text: 'كلاهما'}, {id: 'o4', text: 'غير مرتبط'}], correctOptionId: 'o3'},
      expectMode: 'fixed_all',
    },
    {
      name: 'pos_first_second_together',
      q: {id: 'g20', type: 'mcq', stem: 'أيّ مما يلي؟', options: [{id: 'o1', text: 'الطاقة الشمسية'}, {id: 'o2', text: 'طاقة الرياح'}, {id: 'o3', text: 'الفحم'}, {id: 'o4', text: 'الأول والثاني معًا'}], correctOptionId: 'o4'},
      expectMode: 'fixed_all',
    },
    {
      name: 'numeric_signed_descending',
      q: {id:'g22',type:'mcq',stem:'ما عدد التأكسد؟',options:['+7','+5','+2','-1'].map((text,i)=>({id:'o'+(i+1),text})),correctOptionId:'o1'},
      expectMode:'fixed_all',
    },
    {
      name: 'numeric_signed_arabic_ascending',
      q: {id:'g23',type:'mcq',stem:'ما درجة الحرارة؟',options:['−٤ °C','٠ °C','+٣ °C','+٧ °C'].map((text,i)=>({id:'o'+(i+1),text})),correctOptionId:'o2'},
      expectMode:'fixed_all',
    },
    {
      name: 'numeric_signed_unsorted',
      q: {id:'g24',type:'mcq',stem:'ما درجة الحرارة؟',options:['+٣','−٤','+٧','٠'].map((text,i)=>({id:'o'+(i+1),text})),correctOptionId:'o2'},
      expectMode:'shuffle_all',
    },
    {
      name: 'non_pos_kilahuma_sentence_shuffleable',
      q: {id: 'g21', type: 'mcq', stem: 'ما نوع الهمزة في (استغفر، ابن)؟', options: [{id: 'o1', text: 'كلاهما همزة وصل'}, {id: 'o2', text: 'الأولى وصل والثانية قطع'}, {id: 'o3', text: 'الأولى قطع والثانية وصل'}, {id: 'o4', text: 'كلاهما همزة قطع'}], correctOptionId: 'o1'},
      expectMode: 'shuffle_all',
    },
  ];

  for (const c of cases) {
    const g = classifyOptionShufflability(c.q);
    assert.equal(g.mode, c.expectMode, `${c.name}: expected ${c.expectMode}, got ${g.mode} (${g.reason})`);
  }

  // Verify the 5 restored bank items remain strictly ascending & guarded as numeric_logical_sequence
  const restoredNumericIds = [
    ['ws-s1-physics-final-2', 'ws-s1-physics-final-2-q1'],
    ['ws-s1-physics-final-2', 'ws-s1-physics-final-2-q2'],
    ['ws-s1-chemistry-final-2', 'ws-s1-chemistry-final-2-q8'],
    ['ws-p3-math-final-1', 'ws-p3-math-final-1-q9'],
    ['ws-fnd-math-1', 'ws-fnd-math-1-q10'],
  ];
  for (const [mid, qid] of restoredNumericIds) {
    const it = fullItem(qid, modelById(mid));
    const g = classifyOptionShufflability(it);
    assert.equal(g.mode, 'fixed_all', `${qid} must be monotonic numeric fixed_all, got ${g.mode}`);
    assert.equal(g.reason, 'numeric_logical_sequence', `${qid} must be numeric_logical_sequence, got ${g.reason}`);
  }

  // Shuffle across 10 seeds: verify pin_tail ALWAYS keeps o4 last, fixed_all ALWAYS keeps exact order,
  // and pin_tail head options DO vary across seeds!
  const tailHeadOrders = new Set();
  for (let s = 1; s <= 10; s++) {
    const sh = shuffleExamFormDeterministic({questions: cases.map(c => c.q)}, {examId: 'guard-test', formCode: 'C', seed: s * 137, shuffleQuestions: false});
    const byId = new Map(sh.questions.map(q => [q.id, q]));
    for (const tailId of ['g1', 'g2', 'g16', 'g17', 'g18']) {
      assert.equal(byId.get(tailId).optionIds[3], 'o4', `Seed ${s}: ${tailId} left tail slot!`);
    }
    tailHeadOrders.add(byId.get('g1').optionIds.slice(0, 3).join(','));
    for (const fixedId of ['g3', 'g4', 'g5', 'g6', 'g7', 'g8', 'g9', 'g10', 'g11', 'g12', 'g13', 'g14', 'g15', 'g19', 'g20']) {
      const origIds = cases.find(c => c.q.id === fixedId).q.options.map(o => o.id);
      assert.deepEqual(byId.get(fixedId).optionIds, origIds, `Seed ${s}: ${fixedId} was illegally shuffled!`);
    }
  }
  assert.ok(tailHeadOrders.size >= 3, 'pin_tail head options must actually shuffle across seeds');
  return `${cases.length}/${cases.length} guard categories + 5 restored monotonic bank items verified across 10 seeds (tailHeadPermutations=${tailHeadOrders.size})`;
});

await check('KEY-02.3', 'Edit reconciliation preserves optionId keys; content edit invalidates accreditation without mutating frozen student snapshot', () => {
  const q0 = {
    id: 'ed_q1', type: 'mcq', version: '1.0', points: 2,
    stem: 'ما ناتج ٣ × ٧؟',
    options: [{id: 'opt_1', text: '١٨'}, {id: 'opt_2', text: '٢١'}, {id: 'opt_3', text: '٢٤'}, {id: 'opt_4', text: '٢٧'}],
    correctOptionId: 'opt_2', correctIndex: 1, answerKey: '٢١',
  };
  // Move correct option from index 1 -> index 3 (simulate teacher reorder)
  const reordered = reconcileQuestionAfterEdit(q0, {
    options: [q0.options[0], q0.options[2], q0.options[3], q0.options[1]],
  });
  assert.equal(reordered.correctOptionId, 'opt_2');
  assert.equal(reordered.correctIndex, 3);
  assert.equal(reordered.correctSlotLetter, 'د');
  assert.equal(reordered.needsKeyReview, false, 'Pure option reorder must not break key or force false review');

  // Edit stem => flags needsKeyReview
  const stemEdited = reconcileQuestionAfterEdit(reordered, {stem: 'ما ناتج ٣ × ٨؟'});
  assert.equal(stemEdited.needsKeyReview, true, 'Stem edit must flag needsKeyReview');

  // Deleting single-choice correct option MUST clear/invalidate stale key fields (never point to a wrong surviving option!)
  const deletedCor = reconcileQuestionAfterEdit(q0, {
    options: [q0.options[0], q0.options[2], q0.options[3]], // opt_2 removed
  });
  assert.equal(deletedCor.needsKeyReview, true);
  assert.equal(deletedCor.correctOptionId, null);
  assert.deepEqual(deletedCor.correctOptionIds, []);
  assert.equal(deletedCor.correctIndex, -1);
  assert.equal(deletedCor.correctSlotLetter, '');
  assert.equal(deletedCor.answerKey, '');

  // multi_select reconciliation: pure reorder preserves both IDs without review; deleting one correct option strips deleted ID & flags review!
  const qMulti = {
    id: 'ed_m1', type: 'multi_select', version: '1.0', points: 2,
    stem: 'اختر جميع الأعداد الأولية:',
    options: [{id: 'opt_1', text: '2'}, {id: 'opt_2', text: '4'}, {id: 'opt_3', text: '5'}, {id: 'opt_4', text: '9'}],
    correctOptionIds: ['opt_1', 'opt_3'], answerKey: ['opt_1', 'opt_3'],
  };
  const multiReordered = reconcileQuestionAfterEdit(qMulti, {
    options: [qMulti.options[3], qMulti.options[2], qMulti.options[1], qMulti.options[0]],
  });
  assert.equal(multiReordered.needsKeyReview, false);
  assert.deepEqual(multiReordered.correctOptionIds, ['opt_3', 'opt_1']);
  assert.deepEqual(multiReordered.correctSlotLetter, ['ب', 'د']);
  const multiDeleted = reconcileQuestionAfterEdit(qMulti, {
    options: [qMulti.options[1], qMulti.options[2], qMulti.options[3]], // opt_1 removed
  });
  assert.equal(multiDeleted.needsKeyReview, true);
  assert.deepEqual(multiDeleted.correctOptionIds, ['opt_3']);
  assert.deepEqual(multiDeleted.answerKey, ['opt_3']);
  assert.deepEqual(multiDeleted.correctSlotLetter, ['ب']);

  // Accreditation + frozen snapshot lifecycle
  const examDoc = {
    id: 'ex_acc_1',
    contentVersion: '1.0',
    smeAccreditation: {valid: true, status: 'accredited', reviewer: 'SME-1', accreditedAt: '2026-12-20T10:00:00Z'},
    questions: [q0],
  };
  const snap = freezeExamSnapshotForAttempt(examDoc, 'attempt_student_42', '2026-12-21T08:00:00Z');
  assert.equal(Object.isFrozen(snap), true);
  assert.equal(Object.isFrozen(snap.questions[0]), true);
  const origSnapHash = snap.contentVersionId;

  // Layout-only export preserves contentVersionId & accreditation!
  const layoutRes = recordLayoutExportRender(examDoc, {fontSizePt: 14, marginsCm: 1.8}, '2026-12-21T09:00:00Z');
  assert.equal(layoutRes.contentVersionId, origSnapHash);
  assert.equal(layoutRes.accreditationPreserved, true);
  assert.equal(layoutRes.exam.smeAccreditation.valid, true);

  // Content edit invalidates prior accreditation cleanly WITHOUT mutating frozen student snapshot!
  const editRes = invalidateAccreditationOnContentEdit(layoutRes.exam, 'teacher_updated_stem', doc => {
    doc.questions[0].stem = 'ما ناتج ٤ × ٧؟';
  }, '2026-12-22T12:00:00Z');
  assert.equal(editRes.changed, true);
  assert.notEqual(editRes.afterContentVersionId, origSnapHash);
  assert.equal(editRes.exam.smeAccreditation.valid, false);
  assert.equal(editRes.exam.smeAccreditation.status, 'invalidated_needs_rereview');
  assert.equal(editRes.exam.smeAccreditation.invalidatedFromContentVersionId, origSnapHash);
  // Past student snapshot untouched!
  assert.equal(snap.contentVersionId, origSnapHash);
  assert.equal(snap.questions[0].stem, 'ما ناتج ٣ × ٧؟');

  return `reorder->slot=${reordered.correctSlotLetter}, layoutPreserved=true, contentEditInvalidated=true, frozenSnapImmutable=true`;
});

// ============================================================================
// KEY-03: English 5th A/B Word Bank, B p2 q4 Weather Fix, Zero Leaks & Form C Shuffled Copy
// ============================================================================
await check('KEY-03.1', 'English 5th A p5 & B p6 Word Banks independent (0/10 match), B q04 fixed, zero leaks in SVG/alt/DOCX XML', async () => {
  const formA = buildEnglish5FormA();
  const formB = buildEnglish5FormB();
  assert.equal(formA.length, 40);
  assert.equal(formB.length, 40);

  // 44 unique SVGs across Form A & Form B (0 shared hashes)
  const hashesA = new Set(Object.values(FORM_A_SVGS).map(shaShort));
  const hashesB = new Set(Object.values(FORM_B_SVGS).map(shaShort));
  assert.equal(hashesA.size, 22);
  assert.equal(hashesB.size, 22);
  for (const h of hashesA) assert.ok(!hashesB.has(h), `Shared SVG hash between English A and B: ${h}`);

  // Word Bank Q26-35 checks on BOTH forms
  for (const [label, qs] of [['FormA', formA], ['FormB', formB]]) {
    const voc = qs.slice(25, 35);
    const bank = voc[0].sectionWordBank;
    const answers = voc.map(q => q.answerKey.toLowerCase());
    assert.equal(bank.length, 12, `${label}: word bank must have 12 words (10 + 2 distractors)`);
    const posMatches = answers.filter((a, i) => bank[i].toLowerCase() === a).length;
    assert.equal(posMatches, 0, `${label}: word bank matched ${posMatches}/10 answers in order! bank=${bank.join(',')}`);
    let adjOrder = 0;
    for (let i = 0; i < bank.length - 1; i++) {
      const a = answers.indexOf(bank[i].toLowerCase());
      const b = answers.indexOf(bank[i + 1].toLowerCase());
      if (a >= 0 && b === a + 1) adjOrder++;
    }
    assert.equal(adjOrder, 0, `${label}: word bank has ${adjOrder} adjacent answer-order pairs`);
    const distractors = bank.filter(w => !answers.includes(w.toLowerCase()));
    assert.equal(distractors.length, 2, `${label}: must have 2 extra distractor words`);
    const tailTwo = bank.slice(10).map(w => w.toLowerCase());
    assert.ok(!distractors.every(d => tailTwo.includes(d.toLowerCase())), `${label}: distractors must NOT be parked at end`);
  }

  // PRE-EX-2: Fix `04 eng B p2 q4` (`What season weather does it show?`)
  const bQ4 = formB.find(q => q.id === 'en5_b_q04');
  assert.ok(bQ4, 'Missing en5_b_q04');
  assert.ok(!/season\s+weather/i.test(bQ4.stem), `Unfixed phrasing in en5_b_q04: ${bQ4.stem}`);
  assert.ok(/weather/i.test(bQ4.stem), 'en5_b_q04 must ask clearly about weather');
  assert.ok(bQ4.options.every(o => !/^(?:summer|winter|spring|autumn|fall)$/i.test(o.text)), 'en5_b_q04 must not mix seasons with weather');
  assert.equal(bQ4.answerKey, 'Cool and rainy');
  assert.ok(bQ4.media?.svg?.includes('16°C'), 'en5_b_q04 SVG must depict 16°C rainy weather');

  // KEY-01/03 anti-pattern & leak sweep on both forms
  const repA = analyzeAnswerKeyPatterns(formA);
  const repB = analyzeAnswerKeyPatterns(formB);
  assert.equal(repA.passed, true, `English Form A failed key/cue audit: ${JSON.stringify(repA)}`);
  assert.equal(repB.passed, true, `English Form B failed key/cue audit: ${JSON.stringify(repB)}`);

  // Real DOCX XML scan on Student packs (hdr:'saudi' renders Section 5 + ALL 12/12 Word Bank words; zero comments/vanish/alt leaks)
  for (const [label, formLbl, qs] of [['FormA', 'A', formA], ['FormB', 'B', formB]]) {
    const buf = buildExamSheetDocx({
      title: `English 5th Primary — ${label}`,
      metaLine: 'Grade 5 Primary · English Language',
      modelId: `ws-en5-${formLbl.toLowerCase()}`,
      forms: [{label: formLbl, questions: qs}],
      opts: {tpl: 'exam', hdr: 'saudi', variant: formLbl},
    });
    const entries = readZipXmlEntries(buf);
    assert.ok(!entries['word/comments.xml'], `${label}: student DOCX must not contain comments.xml`);
    const docXml = entries['word/document.xml'] || '';
    assert.ok(!/<w:vanish\b/i.test(docXml), `${label}: student DOCX must not contain hidden <w:vanish> layers`);
    assert.ok(!/<w:commentRangeStart\b/i.test(docXml), `${label}: student DOCX must not contain comment markers`);
    // Verify Section 5 Vocabulary heading + ALL 12/12 Word Bank words render inside the Student DOCX!
    assert.ok(docXml.includes('Vocabulary'), `${label}: student DOCX missing Section 5 Vocabulary heading`);
    const bankWords = qs.slice(25, 35)[0].sectionWordBank;
    for (const w of bankWords) {
      assert.ok(docXml.includes(w), `${label}: student DOCX missing Word Bank word "${w}"`);
    }
    // Check image descr attributes contain ONLY neutral "Picture clue ..." or logo, NEVER answer words
    const descrs = [...docXml.matchAll(/descr="([^"]+)"/g)].map(m => m[1]).filter(d => !/شعار|logo/i.test(d));
    assert.ok(descrs.length >= 20, `${label}: expected >=20 embedded image descriptions, got ${descrs.length}`);
    for (const d of descrs) {
      assert.ok(/^Picture clue [AB]\d{2}$/.test(d), `${label}: non-neutral image alt/descr leak: "${d}"`);
    }
  }

  return `44 unique SVGs, FormA/B wordBank 12/12 in DOCX & posMatch=0/10 & adj=0, B04="${bQ4.answerKey}", DOCX XML leaks=0`;
});

await check('KEY-03.2', 'Form C explicitly labeled shuffled_copy, preserves sections/passage, re-shuffles word bank & grades 40/40', async () => {
  const formA = buildEnglish5FormA();
  const formC1 = buildEnglish5FormC(20261222);
  const formC2 = buildEnglish5FormC(20261222);
  assert.deepEqual(formC1, formC2, 'Form C must be deterministic for same seed');
  assert.equal(formC1.kind, 'shuffled_copy');
  assert.equal(formC1.independentVariant, false);
  assert.ok(/shuffled copy/i.test(formC1.labelAr));

  // Must NEVER be accepted as an independent variant of Form A
  const pairAC = auditVariantPairDeep(formA, formC1.questions);
  assert.equal(pairAC.equivalent, false);
  assert.equal(pairAC.verdict, 'rejected_shuffled_copy');
  assert.equal(pairAC.variantRelation, 'shuffled_copy');

  // Preserves all 6 section boundaries in order + consecutive passage cluster (7 items in sec_3)
  const secOrder = [];
  for (const q of formC1.questions) {
    if (secOrder[secOrder.length - 1] !== q.sectionId) secOrder.push(q.sectionId);
  }
  assert.deepEqual(secOrder, ['sec_1', 'sec_2', 'sec_3', 'sec_4', 'sec_5', 'sec_6'], 'Form C broke section order');
  const rcIndices = formC1.questions.map((q, i) => (q.passageId === 'en5_pass_a' ? i : -1)).filter(i => i >= 0);
  assert.equal(rcIndices.length, 7);
  assert.equal(rcIndices[rcIndices.length - 1] - rcIndices[0] + 1, 7, 'Reading passage cluster split in Form C');

  // Form C Vocabulary Word Bank must have 0/10 positional match with Form C's SHUFFLED Q26-35!
  const vocC = formC1.questions.filter(q => q.sectionId === 'sec_5');
  const bankC = vocC[0].sectionWordBank;
  const ansC = vocC.map(q => q.answerKey.toLowerCase());
  const posMatchesC = ansC.filter((a, i) => bankC[i].toLowerCase() === a).length;
  assert.equal(posMatchesC, 0, `Form C word bank matched ${posMatchesC}/10 shuffled answers!`);

  // Exact grading on Form C: 40/40 with Form C's answerKeyMap, 0/40 with wrong answers
  let rightScore = 0;
  let wrongScore = 0;
  let staleSlotLetterMismatches = 0;
  for (let i = 0; i < formC1.questions.length; i++) {
    const q = formC1.questions[i];
    const km = formC1.answerKeyMap[i];
    const respRight = km.correctOptionId ? km.correctSlotLetter : km.answerKey;
    const gRight = gradeByStableOptionId(q, respRight, {isEnglish: true});
    assert.equal(gRight.isCorrect, true, `Form C slot ${i + 1} (${q.id}) failed grading with its own key`);
    rightScore += gRight.earnedPoints;

    const respWrong = km.correctOptionId
      ? q.options[(km.correctIndex + 1) % q.options.length].id
      : 'WRONG_TEXT_999';
    const gWrong = gradeByStableOptionId(q, respWrong, {isEnglish: true});
    assert.equal(gWrong.isCorrect, false, `Form C slot ${i + 1} accepted wrong response`);
    wrongScore += gWrong.earnedPoints;

    // Prove Form A's unshuffled slot letter would fail on shuffled Form C MCQs
    const origA = formA.find(x => x.id === q.id);
    if (origA?.type === 'mcq') {
      const letterA = ['A', 'B', 'C', 'D'][origA.correctIndex];
      if (!gradeByStableOptionId(q, letterA, {isEnglish: true}).isCorrect) staleSlotLetterMismatches++;
    }
  }
  assert.equal(rightScore, 40);
  assert.equal(wrongScore, 0);
  assert.ok(staleSlotLetterMismatches >= 10, `Expected Form A slot letters to differ on shuffled Form C MCQs, got ${staleSlotLetterMismatches}`);

  // Generate real Form C Student DOCX (12/12 Word Bank present) & TeacherKey DOCX (post-shuffle key present)
  const stuDocxC = buildExamSheetDocx({
    title: 'English 5th Primary — Form C (Shuffled Copy)',
    metaLine: 'Grade 5 Primary · English Language · Shuffled Copy',
    modelId: 'ws-en5-c-shuffled',
    forms: [{label: 'C', questions: formC1.questions}],
    opts: {tpl: 'exam', hdr: 'saudi', variant: 'C'},
  });
  const stuXmlC = readZipXmlEntries(stuDocxC)['word/document.xml'] || '';
  for (const w of bankC) {
    assert.ok(stuXmlC.includes(w), `Form C Student DOCX missing Word Bank word "${w}"`);
  }
  const keyDocxC = buildExamKeyDocx({
    title: 'English 5th Primary — Form C (Shuffled Copy)',
    metaLine: 'Grade 5 Primary · English Language · Shuffled Copy',
    modelId: 'ws-en5-c-shuffled',
    forms: [{label: 'C', questions: formC1.questions}],
    opts: {tpl: 'exam', hdr: 'saudi', variant: 'C'},
  });
  const keyXml = readZipXmlEntries(keyDocxC)['word/document.xml'] || '';
  assert.ok(keyXml.includes(formC1.questions[0].answerKey), 'Form C TeacherKey DOCX missing post-shuffle answer');

  return `kind=shuffled_copy, score=${rightScore}/40, wrong=${wrongScore}/40, staleKeyDriftsCaught=${staleSlotLetterMismatches}/17, wordBankMatch=0/10`;
});

// ============================================================================
// KEY-04: Independence of 10a/10b/10c + surface-swap, prior-exposure & accommodation policy separation
// ============================================================================
await check('KEY-04.1', 'Packs 10a, 10b Pre/Post & 10c have ZERO reuse from 02A/02B/03A/03B or Stage-2 finals & zero diagnosis labels', () => {
  const math02A = modelItems(modelById('ws-p5-math-final-1'));
  const math02B = modelItems(modelById('ws-p5-math-final-2'));
  const allP5MathFinals = ALL_MODELS.filter(m => m.gradeId === 'p5' && m.subject === 'math' && m.examType === 'final').flatMap(modelItems);
  const sci03A = modelItems(modelById('ws-p5-science-final-1'));
  const sci03B = modelItems(modelById('ws-p5-science-final-2'));
  const allP5SciFinals = ALL_MODELS.filter(m => m.gradeId === 'p5' && m.subject === 'science' && m.examType === 'final').flatMap(modelItems);

  const p10a = buildPack10aDiagnosticMath();
  const p10b = buildPack10bPrePostScience();
  const p10c = buildPack10cAccessibleMath();

  const r10aAllMath = assessItemReuseAndIndependence(allP5MathFinals, p10a.questions, {purpose: 'impact_measurement'});
  assert.equal(r10aAllMath.approved, true, `10a overlaps P5 Math finals: ${JSON.stringify(r10aAllMath.overlaps)}`);

  const r10bPreAllSci = assessItemReuseAndIndependence(allP5SciFinals, p10b.formA.questions, {purpose: 'impact_measurement'});
  const r10bPostAllSci = assessItemReuseAndIndependence(allP5SciFinals, p10b.formB.questions, {purpose: 'impact_measurement'});
  const r10bPrePost = assessItemReuseAndIndependence(p10b.formA.questions, p10b.formB.questions, {purpose: 'impact_measurement'});
  assert.equal(r10bPreAllSci.approved, true, `10b Pre overlaps P5 Science finals: ${JSON.stringify(r10bPreAllSci.overlaps)}`);
  assert.equal(r10bPostAllSci.approved, true, `10b Post overlaps P5 Science finals: ${JSON.stringify(r10bPostAllSci.overlaps)}`);
  assert.equal(r10bPrePost.approved, true, `10b Pre overlaps 10b Post: ${JSON.stringify(r10bPrePost.overlaps)}`);

  const r10cMath = assessItemReuseAndIndependence([...allP5MathFinals, ...p10a.questions], p10c.questions, {purpose: 'impact_measurement'});
  assert.equal(r10cMath.approved, true, `10c overlaps Math finals/10a or leaks diagnosis: ${JSON.stringify(r10cMath)}`);
  assert.equal(r10cMath.diagnosisLabelLeaks.length, 0);

  // Confirm old V6 defect (copying 02A into 10a, or 03A into 10b) IS caught & rejected!
  const badLegacy10a = assessItemReuseAndIndependence(math02A, math02A.slice(0, 6), {purpose: 'impact_measurement'});
  assert.equal(badLegacy10a.approved, false);
  assert.equal(badLegacy10a.reusePolicy, 'rejected_reuse_corrupts_impact');
  assert.equal(badLegacy10a.overlapCount, 6);

  const badLegacy10b = assessItemReuseAndIndependence([...sci03A, ...sci03B], sci03A.slice(0, 6), {purpose: 'impact_measurement'});
  assert.equal(badLegacy10b.approved, false);
  assert.equal(badLegacy10b.overlapCount, 6);

  return `10a(6) vs ${allP5MathFinals.length} math=0 overlap, 10b(6+6) vs ${allP5SciFinals.length} sci=0 overlap, 10c(5)=0 overlap & 0 diagnosis labels`;
});

await check('KEY-04.2', 'Adversarial surface number/name swap, prior exposure & accommodation-vs-impact policy separation', () => {
  // Surface-only number + person name rename MUST fail independence!
  const orig = [{id: 'm1', stem: 'اشترى أحمد ١٢ قلمًا بسعر ٣٦ ريالًا ثم وزعها بالتساوي على ٤ صناديق. ما سعر القلم الواحد؟'}];
  const renamed = [{id: 'm2', stem: 'اشترى سالم ١٨ قلمًا بسعر ٥٤ ريالًا ثم وزعها بالتساوي على ٦ صناديق. ما سعر القلم الواحد؟'}];
  const swapRes = assessItemReuseAndIndependence(orig, renamed, {purpose: 'impact_measurement'});
  assert.equal(swapRes.approved, false, 'Surface number/name swap must NOT pass independence');
  assert.ok(swapRes.overlaps.some(o => o.reasons.includes('surface_number_or_name_swap')));

  // Prior exposure ledger MUST reject even when sourceItems differ
  const p10a = buildPack10aDiagnosticMath();
  const expRes = assessItemReuseAndIndependence([], p10a.questions, {
    purpose: 'impact_measurement',
    priorExposedItemIds: [p10a.questions[2].id],
  });
  assert.equal(expRes.approved, false);
  assert.equal(expRes.priorExposureHits.length, 1);

  // Policy separation: same-session accommodation equivalence IS documented & approved,
  // explicitly marked `validForLongitudinalImpactMeasurement: false`, and rejects cross-session or diagnosis labels!
  const math02A = modelItems(modelById('ws-p5-math-final-1')).slice(0, 5);
  const okAccom = assessItemReuseAndIndependence(math02A, math02A, {
    purpose: 'accommodation_same_session',
    sourceAdministrationId: 'term1_math_session_2026_12_22',
    sameAdministrationId: 'term1_math_session_2026_12_22',
  });
  assert.equal(okAccom.approved, true);
  assert.equal(okAccom.reusePolicy, 'legitimate_same_session_accommodation');
  assert.equal(okAccom.validForLongitudinalImpactMeasurement, false);

  const crossSessionAccom = assessItemReuseAndIndependence(math02A, math02A, {
    purpose: 'accommodation_same_session',
    sourceAdministrationId: 'session_A',
    sameAdministrationId: 'session_B',
  });
  assert.equal(crossSessionAccom.approved, false);
  assert.equal(crossSessionAccom.reusePolicy, 'rejected_accommodation_policy_violation');

  const labeledAccom = assessItemReuseAndIndependence(math02A, [{id: 'bad1', stem: 'نسخة طلاب التوحد وعسر القراءة: احسب ٢ + ٣'}], {
    purpose: 'accommodation_same_session',
    sourceAdministrationId: 'session_A',
    sameAdministrationId: 'session_A',
  });
  assert.equal(labeledAccom.approved, false);
  assert.equal(labeledAccom.diagnosisLabelLeaks.length, 1);

  return 'surfaceSwap=rejected, priorExposure=rejected, sameSessionAccom=approved(non-impact), crossSession/diagnosisLeak=rejected';
});

// ============================================================================
// KEY-05: Deep A vs B pair equivalence (ALL 20 pairs + weight-swap rejection), Science Q1 SVGs & Pack 09 Audio
// ============================================================================
await check('KEY-05.1', 'Deep slot-by-slot & skill-by-skill A vs B audit across ALL 20 pairs + reject +0.5/-0.5 weight swap', () => {
  // All 18 catalog pairs (12 V6 pairs + 6 Stage-2 1447H pairs) + English 5th (40) + Pack 10b Pre/Post (6) = 20 pairs
  const catalogPairs = [
    ['ws-p5-reading-final-1', 'ws-p5-reading-final-2'],
    ['ws-p5-math-final-1', 'ws-p5-math-final-2'],
    ['ws-p5-science-final-1', 'ws-p5-science-final-2'],
    ['ws-p5-english-final-1', 'ws-p5-english-final-2'],
    ['ws-p5-islamic-final-1', 'ws-p5-islamic-final-2'],
    ['ws-p5-social-final-1', 'ws-p5-social-final-2'],
    ['ws-p5-digital-final-1', 'ws-p5-digital-final-2'],
    ['ws-m3-math-central-1', 'ws-m3-math-central-2'],
    ['ws-m3-science-central-1', 'ws-m3-science-central-2'],
    ['ws-m3-reading-central-1', 'ws-m3-reading-central-2'],
    ['ws-s1-physics-final-1', 'ws-s1-physics-final-2'],
    ['ws-s1-chemistry-final-1', 'ws-s1-chemistry-final-2'],
    // 6 Stage 2 1447H pairs
    ['ws-p5-science-final-s1-a', 'ws-p5-science-final-s1-b'],
    ['ws-p5-science-final-s2-a', 'ws-p5-science-final-s2-b'],
    ['ws-p5-english-final-s1-a', 'ws-p5-english-final-s1-b'],
    ['ws-p5-english-final-s2-a', 'ws-p5-english-final-s2-b'],
    ['ws-m3-math-final-s1-a', 'ws-m3-math-final-s1-b'],
    ['ws-m3-math-final-s2-a', 'ws-m3-math-final-s2-b'],
  ];

  const allPairs = catalogPairs.map(([idA, idB]) => {
    const mA = modelById(idA);
    const mB = modelById(idB);
    const toQ = (m, isSciA, isSciB) => modelItems(m).map((it, idx) => ({
      ...it,
      points: 1,
      estimatedMinutes: 3,
      difficulty: 'medium',
      cognitiveLevel: 'apply',
      unitAr: m.unitAr || '',
      ...(idx === 0 && isSciA ? {media: SCI_MEDIA_A_V7} : {}),
      ...(idx === 0 && isSciB ? {media: SCI_MEDIA_B_V7} : {}),
    }));
    return {
      name: `${idA} vs ${idB}`,
      qsA: toQ(mA, idA === 'ws-p5-science-final-1', false),
      qsB: toQ(mB, false, idB === 'ws-p5-science-final-2'),
      meta: {durationMinA: mA.durationMin, durationMinB: mB.durationMin, unitArA: mA.unitAr, unitArB: mB.unitAr},
    };
  });

  allPairs.push({
    name: '04-english-p5 Form A vs Form B',
    qsA: buildEnglish5FormA(),
    qsB: buildEnglish5FormB(),
    meta: {durationMinA: 60, durationMinB: 60},
  });
  const p10b = buildPack10bPrePostScience();
  allPairs.push({
    name: '10b-pre-post-science Form A vs Form B',
    qsA: p10b.formA.questions,
    qsB: p10b.formB.questions,
    meta: {durationMinA: 25, durationMinB: 25},
  });

  assert.equal(allPairs.length, 20);
  let totalSlotsAudited = 0;

  for (const p of allPairs) {
    const res = auditVariantPairDeep(p.qsA, p.qsB, p.meta);
    assert.equal(res.equivalent, true, `${p.name}: not equivalent -> ${res.verdict} ${JSON.stringify(res.mismatchedSlots)} ${JSON.stringify(res.overlaps)}`);
    assert.equal(res.verdict, 'approved_blueprint_equivalent');
    assert.equal(res.overlapCount, 0);
    assert.equal(res.mismatchedSlots.length, 0);
    assert.equal(res.skillDistributionMatched, true);
    assert.equal(res.unitDistributionMatched, true);
    assert.equal(res.cognitiveDistributionMatched, true);
    assert.equal(res.sameKeyPattern, false, `${p.name}: Form A and B share identical key vector!`);
    assert.equal(res.keyFairnessA.passed, true, `${p.name}: Form A failed KEY-01`);
    assert.equal(res.keyFairnessB.passed, true, `${p.name}: Form B failed KEY-01`);
    totalSlotsAudited += res.countA;

    // Mandatory adversarial test: +0.5 / -0.5 weight swap despite IDENTICAL total points MUST be rejected!
    const swappedB = p.qsB.map((q, idx) => ({
      ...q,
      points: idx === 0 ? Number(q.points || 1) + 0.5 : (idx === 1 ? Number(q.points || 1) - 0.5 : Number(q.points || 1)),
    }));
    const swapRes = auditVariantPairDeep(p.qsA, swappedB, p.meta);
    assert.equal(swapRes.totalPointsA, swapRes.totalPointsB, `${p.name}: test sanity failed (totals must stay equal)`);
    assert.equal(swapRes.equivalent, false, `${p.name}: +0.5/-0.5 weight swap MUST be rejected!`);
    assert.equal(swapRes.verdict, 'rejected_item_weight_mismatch');
    assert.ok(swapRes.mismatchedSlots.length >= 2);
  }

  // Cognitive level, media presence & identical A/B key-pattern negative checks
  const enA = buildEnglish5FormA();
  const enB = buildEnglish5FormB();
  const cogBadB = enB.map((q, i) => (i === 0 ? {...q, cognitiveLevel: 'evaluate'} : q));
  assert.equal(auditVariantPairDeep(enA, cogBadB).verdict, 'rejected_blueprint_mismatch');
  const mediaBadB = enB.map((q, i) => (i === 0 ? {...q, media: undefined} : q));
  assert.equal(auditVariantPairDeep(enA, mediaBadB).verdict, 'rejected_blueprint_mismatch');

  // Identical key vector on independent Form A & B MUST be rejected (`rejected_identical_key_pattern`)!
  const pMathA = modelItems(modelById('ws-p5-math-final-1'));
  const pMathB = modelItems(modelById('ws-p5-math-final-2')).map((it, idx) => {
    const targetC = pMathA[idx].c;
    const opts = it.o.slice();
    const curC = it.c;
    [opts[curC], opts[targetC]] = [opts[targetC], opts[curC]];
    return {...it, o: opts, c: targetC};
  });
  const sameKeyRes = auditVariantPairDeep(pMathA, pMathB);
  assert.equal(sameKeyRes.sameKeyPattern, true);
  assert.equal(sameKeyRes.equivalent, false, 'Identical Form A & B key vectors MUST fail equivalence!');
  assert.equal(sameKeyRes.verdict, 'rejected_identical_key_pattern');

  return `20/20 pairs equivalent (${totalSlotsAudited} paired slots), 20/20 +0.5/-0.5 weight swaps rejected, identical-key/cognitive/media mismatches rejected`;
});

await check('KEY-05.2', 'Science 5th A Q1 & B Q1 SVGs fixed (no water-cycle ambiguity, no circuit mismatch, zero leaks, valid DOCX)', async () => {
  assert.notEqual(shaShort(SCI_SVG_A_V7), shaShort(SCI_SVG_B_V7));
  // Form A Q1 (renewable energy -> sun/solar/wind vs fossil underground): must NOT draw raindrops/clouds or leak answer
  assert.ok(!/rain|cloud|قطر|مطر|الشمس|النفط|الفحم/i.test(SCI_SVG_A_V7), 'SCI_SVG_A_V7 must not contain rain/cloud ambiguity or answer text');
  assert.ok(!/الشمس|النفط|الفحم/i.test(SCI_MEDIA_A_V7.alt), 'SCI_MEDIA_A_V7 alt must not leak answer');
  // Form B Q1 (non-renewable resource -> underground fossil strata): must NOT have electric circuit symbols (+, -, L, battery, switch)
  assert.ok(!/>\s*[+-]\s*<|>\s*L\s*<|circuit|battery|switch|النفط|الفحم|الغاز/i.test(SCI_SVG_B_V7), 'SCI_SVG_B_V7 must not contain electric circuit or answer leak');
  assert.ok(!/النفط|الفحم|الغاز/i.test(SCI_MEDIA_B_V7.alt), 'SCI_MEDIA_B_V7 alt must not leak answer');

  // Verify DOCX embedding succeeds for both Science A & B Q1
  const sciA0 = {...modelItems(modelById('ws-p5-science-final-1'))[0], media: SCI_MEDIA_A_V7, type: 'mcq'};
  const sciB0 = {...modelItems(modelById('ws-p5-science-final-2'))[0], media: SCI_MEDIA_B_V7, type: 'mcq'};
  const docA = buildExamSheetDocx({title: 'علوم خامس أ', metaLine: 'الصف الخامس الابتدائي · العلوم', modelId: 'ws-p5-science-final-1', forms: [{label: 'أ', questions: [sciA0]}], opts: {tpl: 'exam', hdr: 'saudi'}});
  const docB = buildExamSheetDocx({title: 'علوم خامس ب', metaLine: 'الصف الخامس الابتدائي · العلوم', modelId: 'ws-p5-science-final-2', forms: [{label: 'ب', questions: [sciB0]}], opts: {tpl: 'exam', hdr: 'saudi'}});
  assert.ok(readZipXmlEntries(docA)['word/document.xml'].includes('drawing'), 'Science A DOCX missing Q1 drawing');
  assert.ok(readZipXmlEntries(docB)['word/document.xml'].includes('drawing'), 'Science B DOCX missing Q1 drawing');

  return `SCI_A=${shaShort(SCI_SVG_A_V7)}, SCI_B=${shaShort(SCI_SVG_B_V7)}, circuitMismatch=0, waterAmbiguity=0, DOCX=valid`;
});

await check('KEY-05.3', 'Pack 09 Listening: real audio served, replay controls, clean student instructions & zero secret script/key leak', async () => {
  const m4aPath = path.join(AUDIO_ASSETS_DIR, 'exam-listen-09-water.m4a');
  assert.ok(fs.existsSync(m4aPath), `Missing M4A asset at ${m4aPath}`);
  const audioBytes = fs.readFileSync(m4aPath);
  assert.ok(audioBytes.length >= 50000, `Audio unexpectedly tiny: ${audioBytes.length} B`);
  // Valid ISO BMFF / MP4 container header (`ftyp` box at byte offset 4)
  const isMp4 = audioBytes.subarray(4, 8).toString('ascii') === 'ftyp';
  assert.equal(isMp4, true, 'exam-listen-09-water.m4a header is not valid ISO MP4/M4A');

  // Check audio-studio manifest, targets, student-clip, teacher-script & static serving
  const envMock = {
    ASSETS: {
      async fetch(req) {
        const u = new URL(req.url);
        if (u.pathname === '/wisaa-audio/exam-listen-09-water.m4a') {
          return new Response(audioBytes, {status: 200, headers: {'Content-Type': 'audio/mp4', 'Content-Length': String(audioBytes.length)}});
        }
        return new Response('not found', {status: 404});
      },
    },
  };
  // Faithful teacher(write) helper matching wisaa-api.js:225 — enforces Origin header whenever write===true!
  const makeHelpers = (isTeacher, req) => ({
    WisaaError,
    jsonRes,
    SECURITY_HEADERS,
    async teacher(write = false) {
      if (write) {
        const origin = req.headers.get('Origin');
        if (!origin || origin !== new URL(req.url).origin) {
          throw new WisaaError(403, 'origin_rejected', 'رُفض الطلب لأن مصدره غير مطابق.');
        }
      }
      if (!isTeacher) throw new WisaaError(401, 'teacher_auth_required', 'يتطلب تسجيل دخول المعلم.');
      return {id: 'teacher_1'};
    },
    async readJson(r) { return r.json(); },
  });

  const secretFrag1 = 'الماء نعمة عظيمة لا تستقيم الحياة دونها';
  const secretFrag2 = 'القراءةُ الجهريةُ الواعيةُ تُنمّي الطلاقةَ اللغويةَ';

  const manifest = buildAudioManifestPayload(envMock);
  assert.ok(manifest.clips['exam-listen-09-water'], 'Manifest missing exam-listen-09-water');
  assert.equal(manifest.clips['exam-listen-09-water'].tier, 'studio_generated');
  assert.equal(manifest.clips['exam-listen-09-water'].isHuman, false);
  assert.ok(manifest.clips['exam-listen-09-water'].provenanceLabelAr.includes('M4A'), 'M4A clip provenance should say M4A, not MP3');
  assert.equal(manifest.clips['exam-listen-09-water'].maxReplaysExam, 2);
  assert.ok(!JSON.stringify(manifest).includes(secretFrag1), 'Public audio manifest leaked listening script!');
  assert.ok(!JSON.stringify(manifest).includes(secretFrag2), 'Public audio manifest leaked reading passage!');

  const targets = buildRecordingTargetsCatalog();
  assert.ok(!JSON.stringify(targets).includes(secretFrag1), 'Public recording targets leaked confidential exam script!');

  const stuMeta = getStudentListeningAudioMeta('exam-listen-09-water', envMock);
  assert.equal(stuMeta.ok, true);
  assert.equal(stuMeta.maxReplaysExam, 2);
  assert.equal(stuMeta.replayControls.maxReplays, 2);
  assert.ok(!JSON.stringify(stuMeta).includes(secretFrag1), 'Student meta leaked listening script!');

  // Unauthenticated GET /teacher-script WITHOUT Origin header MUST throw 401 (never 403 origin_rejected!)
  assert.equal(getTeacherListeningScript('exam-listen-09-water', {teacherAuthenticated: false}).ok, false);
  const reqNoOrigin = new Request('https://wisaa.test/api/wisaa/audio/teacher-script/exam-listen-09-water');
  let unauthStatus = 0;
  try {
    await handleAudioApi(reqNoOrigin, envMock, {}, makeHelpers(false, reqNoOrigin));
  } catch (err) {
    unauthStatus = err?.status || 0;
  }
  assert.equal(unauthStatus, 401, `Unauthenticated GET /teacher-script without Origin must throw 401, got ${unauthStatus}`);

  // Authenticated GET /teacher-script WITHOUT Origin header (real browser GET!) MUST return 200 with script + reading passage!
  const tRes = await handleAudioApi(reqNoOrigin, envMock, {}, makeHelpers(true, reqNoOrigin));
  assert.equal(tRes.status, 200);
  const tBody = await tRes.json();
  assert.equal(tBody.listeningScript, PACK09_TEACHER_LISTENING_SCRIPT);
  assert.equal(tBody.readingPassage, PACK09_TEACHER_READING_PASSAGE);

  // Student clip endpoint returns audioUrl + replayControls without script
  const reqStuClip = new Request('https://wisaa.test/api/wisaa/audio/student-clip/exam-listen-09-water');
  const sRes = await handleAudioApi(reqStuClip, envMock, {}, makeHelpers(false, reqStuClip));
  assert.equal(sRes.status, 200);
  const sBody = await sRes.json();
  assert.equal(sBody.audioUrl, '/api/wisaa/audio/clip/exam-listen-09-water.m4a');
  assert.ok(!JSON.stringify(sBody).includes(secretFrag1));

  // Audio binary endpoint serves real AAC M4A
  const reqBin = new Request('https://wisaa.test/api/wisaa/audio/clip/exam-listen-09-water.m4a');
  const binRes = await handleAudioApi(reqBin, envMock, {}, makeHelpers(false, reqBin));
  assert.equal(binRes.status, 200);
  assert.equal(binRes.headers.get('Content-Type'), 'audio/mp4');
  assert.equal(binRes.headers.get('X-Wisaa-Audio-Source'), 'static-assets');
  const servedBuf = await binRes.arrayBuffer();
  assert.equal(servedBuf.byteLength, audioBytes.length);

  // Pack 09 Student vs Teacher projection + real DOCX XML verification (PRE-EX-5)
  const fullPack09 = buildPack09ListeningExam();
  const stuPack = projectPack09ForStudent(fullPack09);
  const teaPack = projectPack09ForTeacher(fullPack09);
  const stuJson = JSON.stringify(stuPack);
  assert.ok(!stuJson.includes(secretFrag1), 'Student Pack 09 leaked teacher listening script!');
  assert.ok(!stuJson.includes(secretFrag2), 'Student Pack 09 leaked teacher reading passage!');
  assert.ok(!stuJson.includes('answerKey') && !stuJson.includes('rubric') && !stuJson.includes('سلم التقدير') && !stuJson.includes('يقيّم المعلم'), 'Student Pack 09 leaked rubric/key/teacher criteria!');
  assert.ok(stuPack.questions[1].sectionInstructions.includes('(صواب)') && stuPack.questions[1].sectionInstructions.includes('(خطأ)'), 'Pack 09 Q2 student instruction must explain T/F marking');
  assert.ok(stuPack.questions[3].stem.includes('الميزان ذا الكفتين'), 'Pack 09 Q4 must use correct Arabic accusative ذا');
  assert.equal(teaPack.teacherOnly.listeningScript, PACK09_TEACHER_LISTENING_SCRIPT);
  assert.equal(teaPack.teacherOnly.oralReadingPassage, PACK09_TEACHER_READING_PASSAGE);
  assert.ok(teaPack.questions[2].rubric.length >= 2 && teaPack.questions[3].rubric.length >= 3);

  // Verify real Student DOCX renders Q2 T/F instruction & zero leaks, while TeacherKey DOCX embeds full listening script + reading passage!
  const p09StuDocx = buildExamSheetDocx({
    title: stuPack.title, metaLine: stuPack.metaLine, modelId: stuPack.id,
    forms: [{label: 'أ', questions: stuPack.questions}],
    opts: {tpl: 'exam', hdr: 'saudi', marks: 10},
  });
  const p09StuXml = readZipXmlEntries(p09StuDocx)['word/document.xml'] || '';
  assert.ok(p09StuXml.includes('ضع علامة (✓) أمام (صواب)'), 'Pack 09 Student DOCX missing Q2 T/F marking instruction!');
  assert.ok(!p09StuXml.includes(secretFrag1), 'Pack 09 Student DOCX leaked listening script!');
  assert.ok(!p09StuXml.includes(secretFrag2), 'Pack 09 Student DOCX leaked reading passage!');

  const p09KeyDocx = buildExamKeyDocx({
    title: teaPack.title, metaLine: teaPack.metaLine, modelId: teaPack.id,
    forms: [{label: 'أ', questions: teaPack.questions}],
    opts: {tpl: 'exam', hdr: 'saudi', marks: 10},
  });
  const p09KeyXml = readZipXmlEntries(p09KeyDocx)['word/document.xml'] || '';
  assert.ok(p09KeyXml.includes(secretFrag1), 'Pack 09 TeacherKey DOCX missing teacher listening script!');
  assert.ok(p09KeyXml.includes(secretFrag2), 'Pack 09 TeacherKey DOCX missing oral reading passage!');
  assert.ok(p09KeyXml.includes('سلامة الضبط والنطق'), 'Pack 09 TeacherKey DOCX missing teacher rubric!');

  assert.ok(EXAM_LISTENING_CLIPS['exam-listen-09-water'].confidentialScript === true);

  // Live unmocked Miniflare Worker check against dist/public-draft/worker.js (real wisaa-api.js teacher(false) without Origin!)
  const workerPath = path.join(PROJECT_ROOT, 'dist', 'public-draft', 'worker.js');
  let liveWorkerDetail = 'skipped_no_build';
  if (fs.existsSync(workerPath)) {
    const liveOrigin = 'https://wisaa-keys-live.test';
    const assetsDir = path.join(PROJECT_ROOT, 'dist', 'public-draft', 'assets');
    const mf = new Miniflare({
      modules: true,
      script: fs.readFileSync(workerPath, 'utf8'),
      compatibilityDate: '2026-05-22',
      compatibilityFlags: ['nodejs_compat'],
      cf: false,
      telemetry: {enabled: false},
      d1Databases: {DB: 'wisaa-keys-v7-db'},
      serviceBindings: {
        ASSETS: async req => {
          const u = new URL(req.url);
          const fp = path.join(assetsDir, u.pathname.replace(/^\/+/, ''));
          if (fs.existsSync(fp) && fs.statSync(fp).isFile()) {
            const d = fs.readFileSync(fp);
            return new Response(d, {status: 200, headers: {'Content-Type': fp.endsWith('.m4a') ? 'audio/mp4' : 'audio/mpeg', 'Content-Length': String(d.length)}});
          }
          return new Response('missing', {status: 404});
        },
      },
      bindings: {
        CLASSROOM_ENABLED: '1',
        CLASSROOM_SCHOOL_ENABLED: '1',
        CLASSROOM_PLANS_ENABLED: '1',
        CLASSROOM_ORIGIN: liveOrigin,
        CLASSROOM_ADMIN_EMAIL: 'admin@wisaa-keys-live.test',
        GOOGLE_CLIENT_ID: 'fixture-only',
        GOOGLE_CLIENT_SECRET: 'fixture-only',
      },
    });
    try {
      const db = await mf.getD1Database('DB');
      const schemaMeta = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'cloudflare/published81/schema-metadata.json'), 'utf8')).result[0].results;
      for (const type of ['table', 'index', 'trigger']) {
        for (const row of schemaMeta.filter(r => r.type === type && r.sql && !/^(?:sqlite_|_cf_)/.test(r.name))) {
          await db.prepare(row.sql).run();
        }
      }
      for (const sf of ['public82-content.sql', 'plans-schema.sql', 'school-readiness.sql', 'school-portfolio.sql', 'wisaa/wisaa-schema.sql', 'wisaa/wisaa-schema-v2.sql', 'wisaa/wisaa-schema-v3.sql']) {
        const rawSql = fs.readFileSync(path.join(PROJECT_ROOT, 'cloudflare/published81', sf), 'utf8');
        for (const stmt of rawSql.split('--> statement-breakpoint').map(x => x.trim()).filter(Boolean)) {
          await db.prepare(stmt).run();
        }
      }
      const tid = crypto.randomBytes(16).toString('hex');
      const tok = crypto.randomBytes(32).toString('hex');
      const tokHash = crypto.createHash('sha256').update(tok).digest('hex');
      const csrf = crypto.randomBytes(16).toString('hex');
      const mail = 'live-teacher@wisaa-keys-live.test';
      const now = Date.now();
      await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)')
        .bind(tid, 'fx-' + tid, mail, 'معلم اختبار', '', now).run();
      await db.prepare('INSERT INTO classroom_sessions VALUES(?,?,?,?)').bind(tokHash, tid, csrf, now + 86_400_000).run();
      await db.prepare('INSERT INTO classroom_access VALUES(?,?,?,?)').bind(mail, now + 86_400_000, tid, now).run();

      const liveUnauth = await mf.dispatchFetch(`${liveOrigin}/api/wisaa/audio/teacher-script/exam-listen-09-water`, {method: 'GET'});
      assert.equal(liveUnauth.status, 401, `Live worker unauth GET /teacher-script expected 401, got ${liveUnauth.status}`);
      const liveAuth = await mf.dispatchFetch(`${liveOrigin}/api/wisaa/audio/teacher-script/exam-listen-09-water`, {
        method: 'GET',
        headers: {Cookie: `__Host-nafs_teacher=${tok}`}, // real browser GET omits Origin!
      });
      const liveAuthBody = await liveAuth.json();
      assert.equal(liveAuth.status, 200, `Live worker auth GET /teacher-script without Origin expected 200, got ${liveAuth.status}`);
      assert.equal(liveAuthBody.listeningScript, PACK09_TEACHER_LISTENING_SCRIPT);
      assert.equal(liveAuthBody.readingPassage, PACK09_TEACHER_READING_PASSAGE);
      const liveBin = await mf.dispatchFetch(`${liveOrigin}/api/wisaa/audio/clip/exam-listen-09-water.m4a`, {method: 'GET'});
      assert.equal(liveBin.status, 200);
      assert.equal(liveBin.headers.get('Content-Type'), 'audio/mp4');
      assert.equal((await liveBin.arrayBuffer()).byteLength, audioBytes.length);
      liveWorkerDetail = 'liveWorker(401/200-noOrigin/200-m4a)';
    } finally {
      await mf.dispose();
    }
  }
  return `m4a=${audioBytes.length}B served 200 audio/mp4, maxReplays=2, publicLeak=0, unauthNoOrigin=401, authNoOrigin=200, ${liveWorkerDetail}, Pack09 Student/Key DOCX verified`;
});

console.log(`\n=== WISAA KEYS v7 SUMMARY: ${passed}/${passed + failed} PASS (failed=${failed}) ===`);
if (failed > 0) process.exit(1);
