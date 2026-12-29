#!/usr/bin/env node
// Source DOM and generated OOXML contracts. This does not claim browser layout,
// successful font loading, PDF fidelity, or acceptance in native Microsoft Word.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import {
  buildExamSheetDocx, buildExamKeyDocx, extractDocxXmlEntries,
  normalizeSaudiPrintOpts,
} from '../cloudflare/published81/wisaa/docx-export.mjs';

const project = path.resolve(import.meta.dirname, '..');
const sourceDir = path.join(project, 'cloudflare/published81/wisaa');
const yamalMarkBytes = new Uint8Array(await fs.readFile(path.join(sourceDir,'visual-assets/yamal-mark.png')));
const output = path.resolve(process.argv[2] || path.join(project, '../evidence/implementation-v13/variants'));
await fs.mkdir(output, { recursive: true });
const paperSource = await fs.readFile(path.join(sourceDir, 'create-paper.js'), 'utf8');
const wordSource = await fs.readFile(path.join(sourceDir, 'docx-export.mjs'), 'utf8');
const harnessSource = await fs.readFile(path.join(project, 'scripts/check-wisaa-paper-v10.mjs'), 'utf8');
const fixtureStart = harnessSource.indexOf('class Node {');
const fixtureEnd = harnessSource.indexOf('function environment(');
assert.ok(fixtureStart >= 0 && fixtureEnd > fixtureStart, 'Shared source DOM fixture must exist');
const fixtureContext = vm.createContext({});
vm.runInContext(harnessSource.slice(fixtureStart, fixtureEnd) + ';globalThis.FixtureNode=Node;', fixtureContext);
const FixtureNode = fixtureContext.FixtureNode;
const document = {
  createElement: tag => new FixtureNode(tag), createElementNS: (_, tag) => new FixtureNode(tag),
  createTextNode: text => new FixtureNode('#text', String(text)), createDocumentFragment: () => new FixtureNode('#fragment'),
  getElementById: () => null, fonts: { ready: Promise.resolve() },
  body: new FixtureNode('body'), head: new FixtureNode('head'),
  title: 'Local V13 fixture', readyState: 'complete', addEventListener() {},
};
const window = {};
vm.runInContext(paperSource, vm.createContext({ window, document, URL, URLSearchParams, TextEncoder, Uint8Array, Map, WeakMap, setTimeout, location: { search: '', href: 'https://local.example/create' } }));
const paper = window.WisaaPaper;
const layouts = ['school', 'compact', 'administrative', 'yamal', 'yamal_alt', 'academic', 'bilingual', 'worksheet', 'collection'];
const questionLayouts = ['table', 'open'];
const base = {
  header: 'saudi', headerLayout: 'school', questionLayout: 'table', scoreTableMode: 'questions',
  coverMode: 'inline', headerLanguage: 'ar', staffGender: 'male', closingSignatures: false,
  ministry: false, basmala: true, school: 'مدرسة المراجعة المحلية', subject: 'العلوم',
  grade: 'السادس الابتدائي', term: 'الفصل الدراسي الأول', year: '1448', duration: '45 دقيقة',
  digits: 'en', color: 'bw', font: 'naskh', forms: 1,
};
const questions = [
  { id: 'v13-mcq', type: 'mcq', stem: 'اختر حالة المادة التي تحتفظ بشكلها.', options: ['المادة الصلبة', 'المادة السائلة', 'الغاز', 'البخار'], correctIndex: 0, answerKey: 'المادة الصلبة', points: 2.5, explanation: 'PRIVATE_MCQ_EXPLANATION_V13' },
  { id: 'v13-tf', type: 'true_false', stem: 'ينتج النبات غذاءه بوجود الضوء.', options: ['صواب', 'خطأ'], answerKey: true, points: 1.5, explanation: 'PRIVATE_TF_EXPLANATION_V13' },
  { id: 'v13-fill', type: 'fill_blank', stem: 'أكمل: تسمى حركة الماء في الطبيعة ........', answerKey: 'PRIVATE_FILL_ANSWER_V13', acceptedAnswers: ['PRIVATE_FILL_ALTERNATIVE_V13'], points: 2 },
  { id: 'v13-short', type: 'short_answer', stem: 'فسّر أهمية المحافظة على الماء.', answerKey: 'PRIVATE_SHORT_ANSWER_V13', modelAnswer: 'PRIVATE_SHORT_MODEL_V13', points: 3 },
  { id: 'v13-numeric', type: 'numeric', stem: 'احسب طول الحبل بعد ضم جزأيه.', answerKey: 731.25, unit: 'متر', points: 2 },
  { id: 'v13-match', type: 'matching', stem: 'صل وحدة القياس بما تقيسه.', items: [{ id: 'left-length', text: 'المتر' }, { id: 'left-mass', text: 'الكيلوجرام' }], targets: [{ id: 'right-mass', text: 'الكتلة' }, { id: 'right-length', text: 'الطول' }], answerKey: { 'left-length': 'right-length', 'left-mass': 'right-mass' }, points: 4 },
  { id: 'v13-essay', type: 'essay', stem: 'ناقش أثر ترشيد استهلاك الموارد على البيئة.', answerKey: 'PRIVATE_ESSAY_ANSWER_V13', rubric: 'PRIVATE_ESSAY_RUBRIC_V13', points: 5 },
  { id: 'v13-reading', type: 'reading_comprehension', stem: 'اقرأ الفقرة ثم أجب عن السؤالين.', passage: 'راقب الطلاب نمو نبتتين في ظروف مختلفة وسجلوا النتائج.', points: 5, subQuestions: [
    { id: 'v13-reading-one', type: 'short_answer', stem: 'ما الإجراء الذي قام به الطلاب؟', answerKey: 'PRIVATE_READING_ONE_V13', points: 2 },
    { id: 'v13-reading-two', type: 'short_answer', stem: 'ما فائدة تسجيل النتائج؟', answerKey: 'PRIVATE_READING_TWO_V13', points: 3 },
  ] },
].map(q => ({ ...q, pointsExplicit: true }));
const original = JSON.stringify(questions);
const modelId = 'wsdoc_v13_variants_abcdefghijklmnop';
const sheet = { title: 'اختبار تنوع الإخراج في العلوم', subjectLabel: 'العلوم', gradeLabel: base.grade, termLabel: base.term, formLabel: 'أ', modelId, items: questions };
const expectedTotal = 25;
const expectedRows = [
  ['v13-mcq', '2.5'], ['v13-tf', '1.5'], ['v13-fill', '2'], ['v13-short', '3'],
  ['v13-numeric', '2'], ['v13-match', '4'], ['v13-essay', '5'],
  ['v13-reading-one', '2'], ['v13-reading-two', '3'],
];
const expectedWordRows = ['السؤال 1 (2.5)', 'السؤال 2 (1.5)', 'السؤال 3 (2)', 'السؤال 4 (3)', 'السؤال 5 (2)', 'السؤال 6 (4)', 'السؤال 7 (5)', 'السؤال 8.1 (2)', 'السؤال 8.2 (3)', 'المجموع (25)'];
const visibleContent = questions.flatMap(q => [q.stem, ...(q.options || []), ...(q.items || []).map(i => i.text), ...(q.targets || []).map(i => i.text), ...(q.passage ? [q.passage] : []), ...(q.subQuestions || []).map(i => i.stem)]);
const keySentinels = ['PRIVATE_FILL_ANSWER_V13', 'PRIVATE_SHORT_ANSWER_V13', 'PRIVATE_ESSAY_ANSWER_V13', 'PRIVATE_READING_ONE_V13', 'PRIVATE_READING_TWO_V13'];
const checks = [], matrix = new Map();
const sha = value => createHash('sha256').update(value).digest('hex');
const plain = value => String(value || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');
const topTables = xml => {
  const result = []; let depth = 0, start = 0;
  for (const match of xml.matchAll(/<w:tbl>|<\/w:tbl>/g)) {
    if (match[0] === '<w:tbl>') { if (depth++ === 0) start = match.index; }
    else if (--depth === 0) result.push(xml.slice(start, match.index + match[0].length));
  }
  return result;
};
const nestedTables = xml => {
  const result = [], starts = [];
  for (const match of xml.matchAll(/<w:tbl>|<\/w:tbl>/g)) {
    if (match[0] === '<w:tbl>') starts.push(match.index);
    else {
      const start = starts.pop();
      assert.notEqual(start, undefined, 'Table closing tag must have an opening tag');
      result.push(xml.slice(start, match.index + match[0].length));
    }
  }
  assert.equal(starts.length, 0, 'Tables must be balanced');
  return result;
};
// The mirrors and option tables asserted below contain no nested tables.
const tableRows = table => [...String(table).matchAll(/<w:tr>[\s\S]*?<\/w:tr>/g)].map(row => [...row[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map(cell => cell[0]));
const all = (node, selector) => Array.from(node.querySelectorAll(selector));
const nodeIds = node => all(node, '.cp-q').map(q => q.getAttribute('data-qid'));
const domData = node => ({ tag: node.tagName, attrs: node.attrs, cls: node.className, text: node._text, children: Array.from(node.childNodes, domData) });
const bodyText = node => plain(node.textContent);
const occurrence = (value, needle) => value.split(needle).length - 1;
function renderHtml(extra = {}, key = false) { return paper[key ? 'renderInPlaceKey' : 'render'](sheet, { ...base, ...extra }); }
function renderWord(extra = {}, key = false) {
  const opts = normalizeSaudiPrintOpts({ ...base, ...extra, ...(key ? { keyStyle: 'inplace' } : {}) });
  const bytes = (key ? buildExamKeyDocx : buildExamSheetDocx)({ title: sheet.title, metaLine: 'السادس الابتدائي · العلوم', modelId, forms: [{ label: 'أ', questions }], opts, yamalMarkBytes });
  const entries = extractDocxXmlEntries(bytes);
  return { opts, xml: entries['word/document.xml'], entries, bytes };
}
function variant(headerLayout, questionLayout) {
  const id = headerLayout + ':' + questionLayout;
  if (!matrix.has(id)) matrix.set(id, { headerLayout, questionLayout, student: renderHtml({ headerLayout, questionLayout }), teacher: renderHtml({ headerLayout, questionLayout }, true), wordStudent: renderWord({ headerLayout, questionLayout }), wordTeacher: renderWord({ headerLayout, questionLayout }, true) });
  return matrix.get(id);
}
async function check(id, name, run) {
  try { checks.push({ id, name, status: 'pass', detail: await run() || 'ok' }); console.log('PASS ' + id + ' ' + name); }
  catch (error) { checks.push({ id, name, status: 'fail', error: String(error.stack || error) }); console.error('FAIL ' + id + ' ' + error.message); }
}

await check('VARIANTS-V13-01', 'HTML: both question layouts preserve mixed questions and item marks across nine headers', () => {
  let cases = 0; const ids = questions.map(q => q.id).sort();
  for (const headerLayout of layouts) for (const questionLayout of questionLayouts) {
    const { student, teacher } = variant(headerLayout, questionLayout);
    for (const node of [student, teacher]) {
      assert.equal(node.getAttribute('data-question-layout'), questionLayout, headerLayout);
      assert.ok(node.classList.contains('cp-layout-' + headerLayout), headerLayout);
      assert.deepEqual(nodeIds(node).sort(), ids, headerLayout + ':' + questionLayout);
      const content = bodyText(node);
      for (const phrase of visibleContent) assert.ok(content.includes(phrase), headerLayout + ':' + questionLayout + ': ' + phrase);
      const scoreRows = all(node, '.cp-admin-row').map(row => [row.getAttribute('data-score-ref'), row.getAttribute('data-max-points')]);
      assert.deepEqual(scoreRows.sort((a, b) => a[0].localeCompare(b[0])), [...expectedRows].sort((a, b) => a[0].localeCompare(b[0])));
      assert.equal(node.querySelector('.cp-admin-total').getAttribute('data-max-points'), String(expectedTotal));
    }
    const other = variant(headerLayout, questionLayout === 'table' ? 'open' : 'table');
    assert.deepEqual(nodeIds(student), nodeIds(other.student), 'Changing layout must preserve printed question order');
    cases++;
  }
  return { combinations: cases, headers: layouts.length, questionTypes: questions.length, scoreRowsPerDocument: expectedRows.length, total: expectedTotal };
});

await check('VARIANTS-V13-02', 'Word: question and option tables change while content and individual marks remain intact', () => {
  const signatures = {};
  for (const headerLayout of layouts) for (const questionLayout of questionLayouts) {
    const { wordStudent } = variant(headerLayout, questionLayout), { xml, opts } = wordStudent;
    assert.equal(opts.headerLayout, headerLayout); assert.equal(opts.questionLayout, questionLayout);
    const content = plain(xml);
    for (const phrase of visibleContent) assert.ok(content.includes(phrase), headerLayout + ':' + questionLayout + ': ' + phrase);
    for (const q of questions) assert.equal(occurrence(content, q.stem), 1, 'Question duplicated or lost: ' + q.id);
    const ts = topTables(xml), mirror = ts.find(table => plain(table).includes('الدرجة رقمًا'));
    assert.ok(mirror, 'An individual score mirror is required');
    const rows = tableRows(mirror);
    assert.equal(rows.length, expectedWordRows.length + 1);
    assert.ok(rows.every(row => row.length === 7));
    const labels = headerLayout === 'bilingual' ? expectedWordRows.map(label => label.replace('السؤال ', 'السؤال / Question ').replace('المجموع ', 'المجموع / Total ')) : expectedWordRows;
    assert.deepEqual(rows.slice(1).map(row => plain(row[0])), labels);
    assert.ok(rows.slice(1).every(row => row.slice(1).every(cell => plain(cell) === '')), 'Earned marks and staff cells must stay blank');
    // Short choices may sit inside a non-splitting question container. Inspect
    // the choices table itself, preserving the original border/cell contract.
    const options = nestedTables(xml).find(table => questions[0].options.every(option => plain(table).includes(option)) && !plain(table).includes(questions[0].stem));
    assert.ok(options, 'MCQ choices must be emitted together');
    const borders = options.match(/<w:tblBorders>([\s\S]*?)<\/w:tblBorders>/)?.[1] || '';
    assert.match(borders, questionLayout === 'table' ? /w:val="single"/ : /w:val="nil"/);
    const optionCells = tableRows(options).flat();
    assert.equal(optionCells.length, questionLayout === 'table' ? 8 : 4, 'Table separates label and value; open keeps one cell per choice');
    signatures[headerLayout + ':' + questionLayout] = { choices: optionCells.length, questionXmlSha256: sha(options) };
  }
  return { combinations: 18, signatures, total: expectedTotal };
});

await check('VARIANTS-V13-03', 'HTML review mirror: six signing rows and two three-row totals in Arabic and English', () => {
  let cases = 0;
  const expected = { ar: ['المصحح', 'التوقيع', 'المراجع', 'التوقيع', 'المدقق', 'التوقيع'], en: ['Grader', 'Signature', 'Reviewer', 'Signature', 'Auditor', 'Signature'] };
  for (const headerLayout of layouts) for (const headerLanguage of ['ar', 'en']) for (const coverMode of ['inline', 'separate']) {
    const node = renderHtml({ headerLayout, headerLanguage, scoreTableMode: 'review', coverMode });
    const mirrors = all(node, '.cp-review-mirror'); assert.equal(mirrors.length, 1);
    const mirror = mirrors[0], rows = Array.from(mirror.querySelector('tbody').children);
    assert.equal(rows.length, 6); assert.deepEqual(rows.map(row => row.children.length), [3, 2, 2, 3, 2, 2]);
    const roleLabels = headerLayout === 'bilingual' ? expected.ar.map((label, i) => label + ' / ' + expected.en[i]) : expected[headerLanguage];
    assert.deepEqual(rows.map(row => row.children[0].textContent), roleLabels);
    assert.ok(rows.every(row => row.children[0].getAttribute('scope') === 'row' && row.children[1].textContent === ''));
    const totals = all(mirror, '.cp-review-total'); assert.equal(totals.length, 2);
    assert.deepEqual(totals.map(cell => cell.getAttribute('rowspan')), ['3', '3']);
    const arTotals = ['الدرجة النهائية رقمًا', 'الدرجة النهائية كتابةً'], enTotals = ['Final mark in figures', 'Final mark in words'];
    const totalLabels = headerLayout === 'bilingual' ? arTotals.map((label, i) => label + ' / ' + enTotals[i]) : headerLanguage === 'en' ? enTotals : arTotals;
    assert.deepEqual(all(mirror, '.cp-review-total-label').map(n => n.textContent), totalLabels);
    assert.equal(totals[0].querySelector('b').textContent, String(expectedTotal));
    assert.equal(totals[0].querySelector('.cp-m-blank').textContent, '');
    assert.equal(totals[1].querySelector('.cp-review-total-value').textContent, '');
    cases++;
  }
  return { combinations: cases, signingRows: 6, totalCellRowspans: [3, 3], labelsVerified: ['ar', 'en'], coverModes: ['inline', 'separate'] };
});

await check('VARIANTS-V13-04', 'Word review mirror: six rows, two vertical merge groups and correct English role labels', () => {
  let cases = 0;
  const expected = { ar: ['المصحح', 'التوقيع', 'المراجع', 'التوقيع', 'المدقق', 'التوقيع'], en: ['Grader', 'Signature', 'Reviewer', 'Signature', 'Auditor', 'Signature'] };
  for (const headerLayout of layouts) for (const headerLanguage of ['ar', 'en']) for (const coverMode of ['inline', 'separate']) {
    const { xml } = renderWord({ headerLayout, headerLanguage, scoreTableMode: 'review', coverMode });
    const labels = headerLanguage === 'en' ? ['Final mark in figures', 'Final mark in words'] : ['الدرجة النهائية رقمًا', 'الدرجة النهائية كتابةً'];
    const mirrors = topTables(xml).filter(table => labels.every(label => plain(table).includes(label)));
    assert.equal(mirrors.length, 1);
    const rows = tableRows(mirrors[0]); assert.equal(rows.length, 6); assert.ok(rows.every(row => row.length === 3));
    const roleLabels = headerLayout === 'bilingual' ? expected.ar.map((label, i) => label + ' / ' + expected.en[i]) : expected[headerLanguage];
    assert.deepEqual(rows.map(row => plain(row[0])), roleLabels);
    assert.ok(rows.every(row => plain(row[1]) === ''));
    assert.deepEqual(rows.map(row => /<w:vMerge w:val="restart"\/>/.test(row[2]) ? 'restart' : /<w:vMerge\/>/.test(row[2]) ? 'continue' : 'missing'), ['restart', 'continue', 'continue', 'restart', 'continue', 'continue']);
    assert.ok(plain(rows[0][2]).includes(labels[0]) && plain(rows[0][2]).includes(String(expectedTotal)));
    assert.ok(plain(rows[3][2]).includes(labels[1]));
    assert.ok([1, 2, 4, 5].every(i => plain(rows[i][2]) === ''), 'Merged continuation cells must have no duplicated labels or marks');
    assert.doesNotMatch(plain(rows[3][2]).replace(labels[1], ''), /\d/, 'Final mark in words must stay blank');
    cases++;
  }
  return { combinations: cases, rows: 6, mergeGroups: [3, 3], englishRoles: expected.en };
});

await check('VARIANTS-V13-05', 'Naskh choice reaches student and teacher HTML plus real question runs in Word', () => {
  for (const headerLayout of layouts) for (const questionLayout of questionLayouts) {
    const v = variant(headerLayout, questionLayout);
    for (const node of [v.student, v.teacher]) assert.equal(node.getAttribute('data-exam-font'), 'naskh');
    for (const { xml, opts } of [v.wordStudent, v.wordTeacher]) {
      assert.equal(opts.font, 'naskh');
      for (const q of questions) {
        const paragraphs = [...xml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)].map(match => match[0]);
        const stem = paragraphs.find(paragraph => plain(paragraph).includes(q.stem));
        assert.ok(stem, q.id);
        const fonts = [...stem.matchAll(/<w:rFonts\b([^>]*)\/>/g)].map(match => match[1]);
        assert.ok(fonts.length > 0 && fonts.every(attrs => attrs.includes('w:ascii="Noto Sans"') && attrs.includes('w:cs="Noto Naskh Arabic"')), 'Question run lost its explicit Arabic/Latin font pair: ' + q.id);
      }
    }
  }
  return { combinations: 18, htmlBinding: 'data-exam-font=naskh', wordQuestionRunFonts: {arabic:'Noto Naskh Arabic',latin:'Noto Sans'}, actualFontLoaded: 'not assessed; requires document.fonts/browser and native Word checks' };
});

await check('VARIANTS-V13-06', 'Student output excludes private answers while teacher matching keys stay correct in both layouts', () => {
  for (const headerLayout of layouts) for (const questionLayout of questionLayouts) {
    const { student, teacher, wordStudent, wordTeacher } = variant(headerLayout, questionLayout);
    const studentDom = JSON.stringify(domData(student));
    const studentPackage = Object.values(wordStudent.entries).join('\n');
    assert.doesNotMatch(studentDom, /PRIVATE_|731\.25|left-length|left-mass|right-length|right-mass/);
    assert.doesNotMatch(studentPackage, /PRIVATE_|731\.25|left-length|left-mass|right-length|right-mass/);
    assert.equal(all(student, '.cp-ans-inplace,.cp-opt--correct,.cp-tf-opt--correct,.cp-omr-b--correct').length, 0);
    assert.doesNotMatch(wordStudent.xml, /w:color w:val="DC2626"|w:fill="FEF08A"/, 'Student receives teacher answer highlighting');
    for (const answer of keySentinels) {
      assert.ok(bodyText(teacher).includes(answer), 'Missing HTML teacher answer ' + answer);
      assert.ok(plain(wordTeacher.xml).includes(answer), 'Missing Word teacher answer ' + answer);
    }
    assert.ok(bodyText(teacher).includes('731.25') && plain(wordTeacher.xml).includes('731.25'));
    const match = teacher.querySelector('[data-qid="v13-match"]');
    assert.deepEqual(all(match, '.cp-ans-inplace').map(node => node.textContent), ['ب', 'أ']);
    const studentMatch = student.querySelector('[data-qid="v13-match"]');
    assert.equal(all(studentMatch, '.cp-ans-inplace').length, 0);
    assert.equal(occurrence(bodyText(studentMatch), '( ___ )'), 2);
    const wordMatch = topTables(wordTeacher.xml).find(table => ['المتر', 'الكيلوجرام', 'الكتلة', 'الطول'].every(phrase => plain(table).includes(phrase)));
    assert.ok(wordMatch);
    // Word may coalesce adjacent stem/choice tables. Find the two answer rows
    // by their public item text, independent of that packaging choice.
    const leftCells = tableRows(wordMatch).map(row => plain(row[0])).filter(cell => /\d\) (المتر|الكيلوجرام)/.test(cell));
    assert.equal(leftCells.length, 2);
    assert.match(leftCells[0], /1\) المتر\s+\( ب \)/);
    assert.match(leftCells[1], /2\) الكيلوجرام\s+\( أ \)/);
  }
  assert.equal(JSON.stringify(questions), original, 'Rendering must not mutate source questions, scores, or canonical answer keys');
  return { combinations: 18, privateAnswerTypes: ['fill', 'short', 'numeric', 'essay', 'reading'], canonicalMatching: ['1 → ب', '2 → أ'], sourceUnchanged: true };
});

await check('VARIANTS-V13-07', 'Explicit question layouts override template defaults for every header', () => {
  let cases = 0;
  for (const headerLayout of layouts) for (const tpl of ['exam', 'worksheet', 'booklet']) {
    for (const questionLayout of ['table', 'open', 'invalid', undefined]) {
      const expected = questionLayouts.includes(questionLayout) ? questionLayout : tpl === 'exam' ? 'table' : 'open';
      const opts = { ...base, headerLayout, tpl, template: tpl, questionLayout };
      assert.equal(paper.resolveHeaderOptions(opts, sheet).questionLayout, expected);
      assert.equal(normalizeSaudiPrintOpts(opts).questionLayout, expected);
      cases++;
    }
  }
  return { cases, templates: ['exam', 'worksheet', 'booklet'], headerIndependent: true };
});

const receipt = {
  generatedAt: new Date().toISOString(),
  scope: { sourceDom: true, generatedDocxXml: true, browser: false, realFontLoading: false, nativeWord: false, build: false, hosted: false },
  sourceSha256: { createPaper: sha(paperSource), docxExport: sha(wordSource), sharedDomHarness: sha(harnessSource.slice(fixtureStart, fixtureEnd)) },
  fixture: { questionTypes: questions.map(q => q.type), questions: questions.length, totalMarks: expectedTotal, headerLayouts: layouts, questionLayouts },
  passed: checks.filter(check => check.status === 'pass').length, total: checks.length, checks,
};
await fs.writeFile(path.join(output, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
console.log(JSON.stringify({ passed: receipt.passed, total: receipt.total, receipt: path.join(output, 'receipt.json'), scope: receipt.scope }));
if (receipt.passed !== receipt.total) process.exitCode = 1;
