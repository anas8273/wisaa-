// Dedicated V7-Final Arabic/Saudi Intent & NLP Regression Suite.
// Tests 55+ UNSEEN Arabic/Saudi utterances (none duplicating QA/check-release.mjs T01-T12):
//   - Attached prepositions & strict questionCount vs totalPoints separation
//   - MSA & Saudi colloquial key negation, affirmative inclusion & explicit contradictions
//   - Multi-subject ambiguity detection & compound official title non-conflict guards
//   - Explicit curriculum edition extraction & retrieval preservation (1447 vs 1448)
//   - Arabic written numbers (units, teens MSA & colloquial, tens, compounds, duals, hundreds, halves)
//   - Current prompt precedence over stale saved preferences & conflict protection
//   - Home (unifiedSearchHub) vs Wizard (parseTeacherIntent) intent parity + ReDoS safety
import assert from 'node:assert/strict';
import {
  parseTeacherIntent, extractSearchIntent, unifiedSearchModels, unifiedSearchHub,
} from '../cloudflare/published81/wisaa/wisaa-search-engine.mjs';

const results = [];
let failed = 0;

function check(id, title, fn) {
  const t0 = Date.now();
  try {
    const detail = fn();
    results.push({id, title, pass: true, ms: Date.now() - t0, detail: detail || 'ok'});
    console.log(`PASS [${id}] ${title}`);
  } catch (err) {
    failed += 1;
    results.push({id, title, pass: false, ms: Date.now() - t0, error: String(err?.message || err)});
    console.error(`FAIL [${id}] ${title}: ${err?.message || err}`);
  }
}

function assertIntentCase(tc) {
  const got = parseTeacherIntent(tc.q, tc.opts);
  for (const [k, exp] of Object.entries(tc.expect)) {
    if (k === 'conflict') {
      assert.equal(got.conflict?.field ?? null, exp, `${tc.id} (${tc.q}) conflict.field: expected ${exp}, got ${got.conflict?.field ?? null}`);
    } else if (k === 'conflictValues') {
      assert.deepEqual(got.conflict?.values ?? null, exp, `${tc.id} (${tc.q}) conflict.values`);
    } else if (k === 'sources') {
      for (const [sk, sv] of Object.entries(exp)) {
        assert.equal(got.sources?.[sk], sv, `${tc.id} (${tc.q}) sources.${sk}: expected ${sv}, got ${got.sources?.[sk]}`);
      }
    } else {
      assert.deepEqual(got[k], exp, `${tc.id} (${tc.q}) field ${k}: expected ${JSON.stringify(exp)}, got ${JSON.stringify(got[k])}`);
    }
  }
  return got;
}

// -------------------------------------------------------------------------
// 1. Score parsing with attached prepositions & strict count/points separation
// -------------------------------------------------------------------------
const SCORE_CASES = [
  {id: 'U01', q: 'اختبار رياضيات سادس ف٢، ١٥ سؤال ب٣٠ درجة', expect: {grade: 'p6', subject: 'math', semester: 2, questionCount: 15, totalPoints: 30, conflict: null}},
  {id: 'U02', q: 'اختبار رياضيات سادس ف٢ ١٥ سؤال ب ٣٠ درجة', expect: {grade: 'p6', subject: 'math', semester: 2, questionCount: 15, totalPoints: 30}},
  {id: 'U03', q: 'اختبار علوم رابع ف١، ٢٥ فقرة وبـ٥٠ درجة', expect: {grade: 'p4', subject: 'science', semester: 1, questionCount: 25, totalPoints: 50}},
  {id: 'U04', q: 'اختبار لغتي أول متوسط ف٢ من ٣٠', expect: {grade: 'm1', subject: 'reading', semester: 2, questionCount: null, totalPoints: 30}},
  {id: 'U05', q: 'اختبار علوم سادس ف١ ١٨ سؤال على ٣٦', expect: {grade: 'p6', subject: 'science', semester: 1, questionCount: 18, totalPoints: 36}},
  {id: 'U06', q: 'اختبار رياضيات ثاني متوسط ف١ درجته ٤٠', expect: {grade: 'm2', subject: 'math', semester: 1, questionCount: null, totalPoints: 40}},
  {id: 'U07', q: 'اختبار إنجليزي سادس ف٢ مجموعه ٣٥', expect: {grade: 'p6', subject: 'english', semester: 2, questionCount: null, totalPoints: 35}},
  {id: 'U08', q: 'اختبار علوم خامس ف١ ٢٠ سؤال بـ٢٥٫٥ درجة', expect: {grade: 'p5', subject: 'science', semester: 1, questionCount: 20, totalPoints: 25.5}},
  {id: 'U09', q: 'اختبار علوم خامس ف١ بـ١٥ سؤال', expect: {grade: 'p5', subject: 'science', semester: 1, questionCount: 15, totalPoints: null}},
  {id: 'U10', q: 'اختبار علوم ف١ بـ١٠ درجات', expect: {grade: null, subject: 'science', semester: 1, questionCount: null, totalPoints: 10}},
  {id: 'U11', q: 'اختبار علوم ف١ درجته ١٢', expect: {grade: null, subject: 'science', semester: 1, questionCount: null, totalPoints: 12}},
  {id: 'U12', q: 'اختبار علوم خامس ف١ عدد الأسئلة ١٦ والدرجة الكلية ٣٢', expect: {grade: 'p5', subject: 'science', semester: 1, questionCount: 16, totalPoints: 32}},
  {id: 'U13', q: 'اختبار علوم خامس ف١ من ١ إلى ٥', expect: {grade: 'p5', subject: 'science', semester: 1, questionCount: null, totalPoints: null}},
  {id: 'U14', q: 'اختبار علوم خامس ف١ ٢٠ سؤال بـ٤٠', expect: {grade: 'p5', subject: 'science', semester: 1, questionCount: 20, totalPoints: 40}},
];

check('NLP-01', `Score prepositions & strict count/points separation (${SCORE_CASES.length} unseen utterances)`, () => {
  SCORE_CASES.forEach(assertIntentCase);
  return {count: SCORE_CASES.length};
});

// -------------------------------------------------------------------------
// 2. Key negation (MSA & Saudi colloquial) vs inclusion vs contradictions
// -------------------------------------------------------------------------
const KEY_CASES = [
  {id: 'U15', q: 'اختبار رياضيات رابع ف١ بلا حل', expect: {includeKey: false, conflict: null}},
  {id: 'U16', q: 'اختبار لغتي سادس ف٢ بلا مفتاح', expect: {includeKey: false, conflict: null}},
  {id: 'U17', q: 'اختبار علوم ثالث متوسط ف١ من غير إجابات', expect: {includeKey: false, conflict: null}},
  {id: 'U18', q: 'اختبار فيزياء أول ثانوي ف٢ دون نموذج الحل', expect: {includeKey: false, conflict: null}},
  {id: 'U19', q: 'اختبار كيمياء ثاني ثانوي مسار عام ف١ بدون نموذج حل', expect: {includeKey: false, conflict: null, track: 'general'}},
  {id: 'U20', q: 'أبي اختبار علوم خامس ف١ لا تحط الحل', expect: {includeKey: false, conflict: null}},
  {id: 'U21', q: 'ابغى اختبار رياضيات سادس ف٢ ما أبي الحل', expect: {includeKey: false, conflict: null}},
  {id: 'U22', q: 'اختبار إنجليزي خامس ف١ مابي الحل', expect: {includeKey: false, conflict: null}},
  {id: 'U23', q: 'اختبار علوم خامس ف١ بدون إجابة', expect: {includeKey: false, conflict: null}},
  {id: 'U24', q: 'اختبار رياضيات سادس ف٢ بدون إرفاق نموذج الإجابة', expect: {includeKey: false, conflict: null}},
  {id: 'U25', q: 'اختبار علوم خامس ف١ غير شامل للحل', expect: {includeKey: false, conflict: null}},
  {id: 'U26', q: 'اختبار علوم خامس ف١ مو محلول', expect: {includeKey: false, conflict: null}},
  {id: 'U27', q: 'اختبار علوم خامس ف١ بدون حل ولا مفتاح', expect: {includeKey: false, conflict: null}},
  {id: 'U28', q: 'اختبار رياضيات خامس ف١ مع الحل', expect: {includeKey: true, conflict: null}},
  {id: 'U29', q: 'اختبار رياضيات خامس ف١ بالمفتاح', expect: {includeKey: true, conflict: null}},
  {id: 'U30', q: 'اختبار علوم سادس ف٢ شامل الحل', expect: {includeKey: true, conflict: null}},
  {id: 'U31', q: 'اختبار علوم سادس ف٢ مرفق معه نموذج الإجابة', expect: {includeKey: true, conflict: null}},
  {id: 'U32', q: 'اختبار علوم خامس ف١ بالحل ومن غير نموذج الإجابة', expect: {includeKey: null, conflict: 'includeKey', next: 'resolve_conflict'}},
  {id: 'U33', q: 'اختبار رياضيات سادس ف٢ بدون إجابات ومع نموذج الإجابة', expect: {includeKey: null, conflict: 'includeKey', next: 'resolve_conflict'}},
  {id: 'U34', q: 'اختبار علوم خامس ف١ شامل الحل بس لا تحط الحل', expect: {includeKey: null, conflict: 'includeKey', next: 'resolve_conflict'}},
  {id: 'U35', q: 'اختبار علوم خامس ف١ مع الحل وبدونه', expect: {includeKey: null, conflict: 'includeKey', next: 'resolve_conflict'}},
  {id: 'U36', q: 'اختبار علوم خامس ف١ ورقة إجابة OMR', expect: {includeKey: null, conflict: null}},
  // Saudi Chemistry / Science / Math / Social homonym guards (QA Round 1 regression)
  {id: 'U36a', q: 'اختبار كيمياء ثاني ثانوي ف١ محلول حمضي', expect: {subject: 'chemistry', includeKey: null, conflict: null}},
  {id: 'U36b', q: 'اختبار علوم خامس ف١ درس محلول السكر بدون نموذج الإجابة', expect: {subject: 'science', includeKey: false, conflict: null}},
  {id: 'U36c', q: 'اختبار كيمياء ثاني ثانوي ف١ محلول حمضي بدون الحل', expect: {subject: 'chemistry', includeKey: false, conflict: null}},
  {id: 'U36d', q: 'اختبار كيمياء محلول غير مشبع', expect: {subject: 'chemistry', includeKey: null, conflict: null}},
  {id: 'U36e', q: 'اختبار محلول السكر خامس ف١', expect: {grade: 'p5', includeKey: null, conflict: null}},
  {id: 'U36f', q: 'اختبار محلول علوم خامس ف١', expect: {grade: 'p5', subject: 'science', includeKey: true, conflict: null}},
  {id: 'U36g', q: 'اختبار علوم خامس ف١ نسخة محلولة', expect: {grade: 'p5', subject: 'science', includeKey: true, conflict: null}},
  {id: 'U36h', q: 'اختبار علوم خامس ف١ غير محلول', expect: {grade: 'p5', subject: 'science', includeKey: false, conflict: null}},
  {id: 'U36i', q: 'اختبار رياضيات ثالث متوسط درس حل المعادلات بدون الحل', expect: {grade: 'm3', subject: 'math', includeKey: false, conflict: null}},
  {id: 'U36j', q: 'اختبار رياضيات ثالث متوسط معادلات لا حل لها', expect: {grade: 'm3', subject: 'math', includeKey: null, conflict: null}},
  {id: 'U36k', q: 'اختبار اجتماعيات رابع ف١ درس مفتاح الخريطة', expect: {grade: 'p4', subject: 'social', includeKey: null, conflict: null}},
];

check('NLP-02', `Key negation, inclusion & contradiction (${KEY_CASES.length} unseen utterances)`, () => {
  KEY_CASES.forEach(assertIntentCase);
  return {count: KEY_CASES.length};
});

// -------------------------------------------------------------------------
// 3. Multi-subject ambiguity & non-conflict compound title guards
// -------------------------------------------------------------------------
const SUBJ_CASES = [
  {id: 'U37', q: 'عربي أو إنجليزي خامس ف١', expect: {subject: null, conflict: 'subject', conflictValues: ['reading', 'english'], next: 'resolve_conflict'}},
  {id: 'U38', q: 'فيزياء أو كيمياء ثاني ثانوي مسار عام ف١', expect: {subject: null, conflict: 'subject', conflictValues: ['physics', 'chemistry'], next: 'resolve_conflict'}},
  {id: 'U39', q: 'اختبار علوم ورياضيات رابع ف٢', expect: {subject: null, conflict: 'subject', conflictValues: ['science', 'math'], next: 'resolve_conflict'}},
  {id: 'U40', q: 'أحياء أو كيمياء ثالث ثانوي ف١', expect: {subject: null, conflict: 'subject', conflictValues: ['biology', 'chemistry'], next: 'resolve_conflict'}},
  {id: 'U41', q: 'دراسات إسلامية واجتماعية سادس ف١', expect: {subject: null, conflict: 'subject', conflictValues: ['islamic', 'social'], next: 'resolve_conflict'}},
  {id: 'U42', q: 'اختبار كفايات الإنجليزية STEP', expect: {subject: 'english', conflict: null}},
  {id: 'U43', q: 'اختبار توحيد وفقه خامس ف١', expect: {subject: 'islamic', conflict: null}},
  {id: 'U44', q: 'اختبار تاريخ وجغرافيا أول متوسط ف٢', expect: {subject: 'social', conflict: null}},
];

check('NLP-03', `Multi-subject ambiguity & same-subject guards (${SUBJ_CASES.length} unseen utterances)`, () => {
  SUBJ_CASES.forEach(assertIntentCase);
  return {count: SUBJ_CASES.length};
});

// -------------------------------------------------------------------------
// 4. Explicit curriculum edition extraction & retrieval preservation
// -------------------------------------------------------------------------
const EDITION_CASES = [
  {id: 'U45', q: 'اختبار علوم خامس ف١ طبعة 1447', expect: {grade: 'p5', subject: 'science', semester: 1, edition: '1447', conflict: null, next: 'ready'}},
  {id: 'U46', q: 'اختبار رياضيات ثالث متوسط ف٢ منهج ١٤٤٨', expect: {grade: 'm3', subject: 'math', semester: 2, edition: '1448', conflict: null, next: 'ready'}},
  {id: 'U47', q: 'اختبار لغتي رابع ف١ نسخة ١٤٤٧هـ', expect: {grade: 'p4', subject: 'reading', semester: 1, edition: '1447', conflict: null, next: 'ready'}},
  {id: 'U48', q: 'اختبار إنجليزي سادس ف٢ إصدار ١٤٤٨ هـ', expect: {grade: 'p6', subject: 'english', semester: 2, edition: '1448', conflict: null, next: 'ready'}},
  {id: 'U49', q: 'اختبار علوم خامس ف١ عام ١٤٤٧هـ', expect: {grade: 'p5', subject: 'science', semester: 1, edition: '1447', conflict: null, next: 'ready'}},
  {id: 'U50', q: 'اختبار علوم خامس ف١ طبعة ١٤٤٧ أو ١٤٤٨', expect: {edition: null, conflict: 'edition', conflictValues: ['1447', '1448'], next: 'resolve_conflict'}},
];

check('NLP-04', `Explicit edition extraction & retrieval preservation (${EDITION_CASES.length} unseen + retrieval drift checks)`, () => {
  EDITION_CASES.forEach(assertIntentCase);
  // Retrieval preservation: 1447H matches proven P5 science S1; 1448H must honestly flag mismatch & never claim verified coverage.
  const hub1447 = unifiedSearchHub('نهائي علوم خامس ف١ طبعة ١٤٤٧ هـ ٢٠ سؤال');
  assert.equal(hub1447.intent.edition, '1447');
  assert.equal(hub1447.requestedEdition, '1447');
  assert.equal(hub1447.editionMismatch, false);
  assert.equal(hub1447.semesterVerified, true);
  assert.equal(hub1447.coverageSufficient, true);

  const hub1448 = unifiedSearchHub('نهائي علوم خامس ف١ طبعة ١٤٤٨ هـ ٢٠ سؤال');
  assert.equal(hub1448.intent.edition, '1448');
  assert.equal(hub1448.requestedEdition, '1448');
  assert.equal(hub1448.editionMismatch, true);
  assert.equal(hub1448.semesterVerified, false);
  assert.equal(hub1448.coverageSufficient, false);
  assert.ok(hub1448.noticeAr && hub1448.noticeAr.includes('١٤٤٨'));

  const mod1448 = unifiedSearchModels('نهائي علوم خامس ف١ طبعة ١٤٤٨ هـ');
  assert.equal(mod1448.intent.edition, '1448');
  assert.equal(mod1448.editionMismatch, true);
  assert.equal(mod1448.semesterVerified, false);
  return {editionCases: EDITION_CASES.length, retrievalChecked: 3};
});

// -------------------------------------------------------------------------
// 5. Arabic written numbers (MSA + Saudi colloquial, simple, teen, compound, dual, hundred, half)
// -------------------------------------------------------------------------
const NUM_CASES = [
  {id: 'U51', q: 'أبي اختبار علوم خامس ف١ خمستعش سؤال بثلاثين درجة', expect: {questionCount: 15, totalPoints: 30}},
  {id: 'U52', q: 'اختبار رياضيات رابع ف٢ عشر اسئلة وعشرين درجة', expect: {questionCount: 10, totalPoints: 20}},
  {id: 'U53', q: 'اختبار علوم سادس ف١ خمسة وعشرين سؤالًا وخمسين درجة', expect: {questionCount: 25, totalPoints: 50}},
  {id: 'U54', q: 'اختبار رياضيات خامس ف٢ خمس وعشرين سؤال بخمسة وثلاثين درجة', expect: {questionCount: 25, totalPoints: 35}},
  {id: 'U55', q: 'اختبار قصير علوم خامس ف١ سؤالين بدرجتين', expect: {questionCount: 2, totalPoints: 2}},
  {id: 'U56', q: 'اختبار قصير علوم خامس ف١ سؤالان ودرجتان', expect: {questionCount: 2, totalPoints: 2}},
  {id: 'U57', q: 'اختبار لغتي رابع ف١ أحد عشر سؤالًا واثنين وعشرين درجة', expect: {questionCount: 11, totalPoints: 22}},
  {id: 'U58', q: 'اختبار إنجليزي سادس ف٢ اثني عشر سؤالًا وستة وثلاثين درجة', expect: {questionCount: 12, totalPoints: 36}},
  {id: 'U59', q: 'اختبار علوم ثالث متوسط ف١ تسعة عشر سؤالًا وثمانية وثلاثين درجة', expect: {questionCount: 19, totalPoints: 38}},
  {id: 'U60', q: 'اختبار رياضيات سادس ف١ ثمنطعش سؤال من مئة درجة', expect: {questionCount: 18, totalPoints: 100}},
  {id: 'U61', q: 'اختبار علوم خامس ف١ ثلاثين سؤال من مية', expect: {questionCount: 30, totalPoints: 100}},
  {id: 'U62', q: 'اختبار رياضيات ثالث متوسط ف٢ ثلاثة نماذج خمسة عشر سؤالًا بـمئة وخمسين درجة', expect: {variants: 3, questionCount: 15, totalPoints: 150}},
  {id: 'U63', q: 'اختبار قصير علوم خامس ف١ سؤال واحد بدرجة واحدة', expect: {questionCount: 1, totalPoints: 1}},
  {id: 'U64', q: 'اختبار علوم خامس ف١ اثنعش فقرة وعشر درجات ونصف', expect: {questionCount: 12, totalPoints: 10.5}},
  {id: 'U65', q: 'اختبار علوم خامس ف١ خمسة و عشرين سؤال من أربعين', expect: {questionCount: 25, totalPoints: 40}},
];

check('NLP-05', `Arabic written numbers MSA & Saudi colloquial (${NUM_CASES.length} unseen utterances)`, () => {
  NUM_CASES.forEach(assertIntentCase);
  return {count: NUM_CASES.length};
});

// -------------------------------------------------------------------------
// 6. Current prompt precedence over stale saved preferences
// -------------------------------------------------------------------------
check('NLP-06', 'Current explicit prompt overrides stale restored/preferences & never lets stale prefs mask conflicts', () => {
  const stalePrefs = {
    grade: 'p4', subject: 'math', semester: 2, edition: '1447',
    includeKey: true, questionCount: 10, totalPoints: 20, examType: 'midterm',
  };
  // Full override via opts.restored (including includeKey: false overriding true & edition: '1448' overriding '1447')
  const ov1 = assertIntentCase({
    id: 'P01',
    q: 'أبي نهائي علوم خامس ف١، ٢٠ سؤالًا بـ٤٠ درجة بدون نموذج الإجابة طبعة ١٤٤٨ هـ',
    opts: {restored: stalePrefs},
    expect: {
      grade: 'p5', subject: 'science', semester: 1, edition: '1448',
      includeKey: false, questionCount: 20, totalPoints: 40, examType: 'final', conflict: null, next: 'ready',
      sources: {grade: 'explicit', subject: 'explicit', semester: 'explicit', edition: 'explicit', includeKey: 'explicit', questionCount: 'explicit', totalPoints: 'explicit', examType: 'explicit'},
    },
  });
  // opts.preferences alias + partial restoration for unspecified fields only
  assertIntentCase({
    id: 'P02',
    q: 'علوم خامس بدون الحل',
    opts: {preferences: stalePrefs},
    expect: {
      grade: 'p5', subject: 'science', includeKey: false, semester: 2, edition: '1447',
      sources: {grade: 'explicit', subject: 'explicit', includeKey: 'explicit', semester: 'restored', edition: 'restored'},
    },
  });
  // Stale preferences MUST NOT silently resolve an explicit conflict in current prompt
  assertIntentCase({
    id: 'P03',
    q: 'عربي أو إنجليزي خامس ف١',
    opts: {restored: {subject: 'math', edition: '1447'}},
    expect: {subject: null, conflict: 'subject', next: 'resolve_conflict'},
  });
  assertIntentCase({
    id: 'P04',
    q: 'علوم خامس ف١ بالحل ومن غير نموذج الإجابة',
    opts: {restored: {includeKey: true}},
    expect: {includeKey: null, conflict: 'includeKey', next: 'resolve_conflict'},
  });
  // Stale secondary track dropped when current prompt explicitly sets primary grade
  assertIntentCase({
    id: 'P05',
    q: 'علوم خامس ف١ طبعة ١٤٤٧',
    opts: {restored: {grade: 's2', track: 'sharia'}},
    expect: {grade: 'p5', track: null, conflict: null, next: 'ready'},
  });
  // Incompatible stale primary grade dropped when current prompt explicitly asks for secondary physics
  assertIntentCase({
    id: 'P06',
    q: 'اختبار فيزياء ف١ طبعة ١٤٤٧',
    opts: {restored: {grade: 'p1'}},
    expect: {grade: null, subject: 'physics', conflict: null, next: 'resolve_grade'},
  });
  return {overriddenFields: Object.keys(ov1.sources).length};
});

// -------------------------------------------------------------------------
// 7. Home (unifiedSearchHub) vs Wizard (parseTeacherIntent) parity + zero false typos
// -------------------------------------------------------------------------
check('NLP-07', 'Home vs Wizard intent parity & directive stripping prevents false didYouMean typos', () => {
  const parityQueries = [
    'أبي نهائي علوم خامس ف١ خمستعش سؤال بثلاثين درجة بدون الحل طبعة ١٤٤٧ هـ',
    'عربي أو إنجليزي خامس ف١',
    'علوم خامس ف١ بالحل ومن غير نموذج الإجابة',
    'اختبار رياضيات ثالث متوسط ف٢ منهج ١٤٤٨ خمسة وعشرين سؤالًا بخمسين درجة',
  ];
  for (const q of parityQueries) {
    const direct = parseTeacherIntent(q);
    const hub = unifiedSearchHub(q);
    assert.deepEqual(hub.intent, direct, `Home/Wizard intent mismatch for "${q}"`);
    assert.equal(hub.didYouMean, null, `Directive words must not trigger false didYouMean for "${q}": got "${hub.didYouMean}"`);
  }
  // extractSearchIntent also exposes normalized edition
  assert.equal(extractSearchIntent('اختبار علوم خامس منهج ١٤٤٨').edition, '1448');
  return {parityChecked: parityQueries.length};
});

// -------------------------------------------------------------------------
// 8. ReDoS & adversarial input performance safety
// -------------------------------------------------------------------------
check('NLP-08', 'Adversarial long Arabic strings parse safely in < 25ms (zero ReDoS)', () => {
  const adversarial = [
    'بدون '.repeat(40) + 'نموذج الإجابة ' + 'و'.repeat(40),
    'من '.repeat(40) + 'درجة ' + 'خمسة وعشرين '.repeat(20),
    'مع الحل بدون الحل '.repeat(15),
    'علوم أو رياضيات أو فيزياء أو كيمياء '.repeat(10),
    'طبعة ١٤٤٨ هـ '.repeat(25) + 'بـ٤٠ درجة',
  ];
  const t0 = Date.now();
  for (const s of adversarial) {
    const r = parseTeacherIntent(s);
    assert.ok(r && typeof r === 'object');
  }
  const elapsed = Date.now() - t0;
  assert.ok(elapsed < 25, `Adversarial NLP parsing too slow: ${elapsed}ms`);
  return {cases: adversarial.length, elapsedMs: elapsed};
});

const totalUnseen = SCORE_CASES.length + KEY_CASES.length + SUBJ_CASES.length + EDITION_CASES.length + NUM_CASES.length;
console.log(`\nINTENT V7-FINAL SUITE SUMMARY: ${results.filter(r => r.pass).length}/${results.length} GROUPS PASS (unseenUtterances=${totalUnseen}, failed=${failed})`);
if (failed > 0) process.exitCode = 1;
