#!/usr/bin/env node
// Focused regression checks after the central build. No browser, server,
// Worker fixture, provider, credentials or network are used by this file.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {createHash, webcrypto} from 'node:crypto';
import {parse} from 'acorn';
import * as questionPlan from '../cloudflare/published81/wisaa/question-plan.mjs';
import {parseExternalAiResponse} from '../cloudflare/published81/wisaa/content-engine.mjs';

const project = path.resolve(import.meta.dirname, '..');
const sourcePath = path.join(project, 'cloudflare/published81/wisaa/create-wizard.js');
const output = path.resolve(process.argv[2] || path.join(project, '../../phase1-implementation-evidence/state'));
const source = await fs.readFile(sourcePath, 'utf8');
const functions = new Map();
let parseClick, resetBinding;
function visit(node) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'FunctionDeclaration' && !functions.has(node.id.name)) functions.set(node.id.name, source.slice(node.start, node.end));
  if (node.type === 'VariableDeclarator' && node.id?.name === 'readBtn') {
    const props = node.init?.arguments?.[1]?.properties || [];
    const handler = props.find(p => p.key?.name === 'onclick');
    if (handler) parseClick = source.slice(handler.value.start, handler.value.end);
  }
  if (node.type === 'ExpressionStatement' && source.slice(node.start, node.start + 15) === '$("cw-reset").a') resetBinding = source.slice(node.start, node.end);
  for (const value of Object.values(node)) if (Array.isArray(value)) value.forEach(visit); else if (value && typeof value === 'object') visit(value);
}
visit(parse(source, {ecmaVersion: 'latest'}));
assert(parseClick, 'actual paste-button handler is available');
// Avoid relying on whitespace or a synthetic recreation of reset behavior.
if (!resetBinding) {
  const start = source.indexOf('$("cw-reset").addEventListener(');
  const end = source.indexOf('\nvar stage =', start);
  assert(start > 0 && end > start);
  resetBinding = source.slice(start, end);
}
const clone = value => JSON.parse(JSON.stringify(value));
const tick = () => new Promise(resolve => setImmediate(resolve));
const checks = [];
async function check(name, issue, fn) {
  try { const facts = await fn(); checks.push({name, issue, passed: true, ...(facts ? {facts} : {})}); }
  catch (error) { checks.push({name, issue, passed: false, error: String(error.stack || error)}); }
}
function q(id = 'old', stem = 'أي عدد يساوي أربعة؟') {
  return {id, type: 'mcq', stem, options: [{id: `${id}-a`, text: '٤'}, {id: `${id}-b`, text: '٥'}], answerKey: `${id}-a`, points: 1, pointsExplicit: false, difficulty: 'medium'};
}
function storage(map) { return {getItem: key => map.get(key) || null, setItem: (key, value) => map.set(key, String(value)), removeItem: key => map.delete(key)}; }
function fixture(shared = {session: new Map(), local: new Map()}) {
  const nodes = new Map(), statuses = [];
  const reset = {listeners: {}, addEventListener(name, fn) { this.listeners[name] = fn; }};
  nodes.set('cw-reset', reset);
  const c = vm.createContext({
    console, Date, JSON, Math, Number, String, Object, Array, Boolean, Map, Set, Promise,
    crypto: webcrypto, QUESTION_PLAN: questionPlan, AbortController: undefined,
    draftOwner: 'teacher-a:school-one', draftOperationSequence: 0,
    STORE: 'synthetic-state', UNDO_STORE: 'synthetic-undo',
    sessionStorage: storage(shared.session), localStorage: storage(shared.local),
    printFormSeed: 20261202, formsCache: {sig: '', data: null}, promptCache: {sig: '', text: ''},
    nlUndoStack: [], swappedExcludeIds: [], inlineReplaceSlotIdx: -1, inlineReplaceReason: '',
    tempLogo: '', tempImage: '', signedIn: true, accountReady: Promise.resolve(),
    CHECKS: ['key', 'marks', 'language', 'scope'], TYPES: {mcq: {nameAr: 'اختيار'}},
    MAP_TYPES: ['matching', 'word_image_match', 'image_labeling', 'classification'], SEQ_TYPES: ['word_order', 'sentence_order', 'image_sequence'],
    app: {prepend() {}}, $: id => nodes.get(id) || null,
    h: (tag, props = {}, ...children) => ({tag, ...props, children, isConnected: true, appendChild(child) {this.children.push(child);}, remove() {}}),
    icon: () => ({}), ar: n => String(n), nQuestions: n => `${n} أسئلة`,
    statusEl: {isConnected: true}, status: {isConnected: true, textContent: ''}, ta: {focus() {}},
    cmdInp: {focus() {}}, clarifyBox: {hidden: true, textContent: '', appendChild() {}},
    location: {search: '', pathname: '/synthetic'}, history: {replaceState() {}},
    uiConfirm: async () => true, save() {}, rerender() {}, isReducedMotion: () => true,
    sourceContextMismatch: () => false, parseDurationMinutes: () => 45,
    normWizardPromptAr: s => String(s), parseSingleReplaceIndex: () => -1,
    extractItemsFromNlDraft: d => d?.sections?.flatMap(s => s.items) || [],
    weightOf: () => 1, defaultTitle: () => 'اختبار اصطناعي', termLabel: () => 'الفصل الأول',
    isNonSchoolTrack: () => false, currentTerm: () => 1,
    questionMediaIssues: () => [], assertBlueprintReviewed() {}, assertPointsConsistent() {},
    poolPayload: items => clone(items),
    P: {keyIndexes(item) { const index = (item.options || []).findIndex(o => o.id === item.answerKey || o.text === item.answerKey); return index < 0 ? [] : [index]; }, prepareWordMedia: async sheets => clone(sheets)},
  });
  c.showInlineStatus = (_node, message) => statuses.push(message);
  c.showProviderRecovery = (_node, message, options) => { statuses.push(message); c.recovery = options; };
  c.gradeId = () => 'p' + c.S.grade;
  c.gradeLabel = () => String(c.S.grade);
  c.subjectLabel = () => c.S.subject;
  c.topicText = () => c.S.topic;
  c.examLanguage = () => c.S.contentLanguage === 'en' ? 'en' : 'ar';
  c.total = () => c.S.aiTotal;
  c.questionPlanFor = () => ({ok: true, types: ['mcq'], typeQuotas: {mcq: 1}, requestedCount: 1, totalPoints: 1, mode: 'single', preset: 'balanced'});
  c.sheetBase = () => ({title: c.S.title, modelId: c.S.documentId, contentVersionId: c.computeContentVersionId(), subjectLabel: c.S.subject, gradeLabel: String(c.S.grade)});
  const names = [
    'fresh','newDocumentId','copyQuestionData','copyAuthoredQuestion','formQuestionRecords','prepareAuthoredForms','authoredFormsBaseSignature','authoredFormsCurrent','authoredFormsReviewSnapshot','authoredFormsForSave','useShuffledFormsInstead','extractItemsFromNlDraft','ensureOptionIdentity','round2','fnv1aHex','includedItems','examDifficulty','examDifficultyMix',
    'assessmentScopeSnapshot','computeContentVersionId','documentModelId','draftCommitFingerprint','captureDraftState','beginDraftOperation','draftOperationCurrent','checkDraftOperation','newDraftOperationId',
    'reviewContextTokens','reviewInvalidationMessage','onContentMutated','oldScopeItem28','oldScope28','curriculumCheckNeeded','curriculumCaution','deliveryTitle','questionReviewCurrent',
    'undoBelongsToCurrentDraft','clearDraftHistory','saveUndoStack','pushUndoSnapshot','performUndo',
    'distributeHalfStepPoints','distributeTotalPoints','assignQuestionPoints','applyTotalPoints','actualQuestionPoints','hasAuthoredPoints','normalizeParsedPointTree','prepareParsedItems','commitParsedItems',
    'generateInApp','generationRecoveryOptions','runNlCommand','normStemForDup','swapQuestionSlot','commitSingleQuestionReplacement','hydrateBankKeys','ensureForms','assembleFromBank','availScopeKey',
    'applyQuickPrintStyle','schoolTemplatePrint','schoolTemplateStorage','readSchoolPrintTemplates','writeSchoolPrintTemplates','saveSchoolPrintTemplate','applySchoolPrintTemplate','schoolTemplateDocument','parseSchoolTemplateDocument',
    'activeTpl','printOpts','sanitizeSheetForPrint','hasRegisteredSourceQuestions','createDocxBody',
  ];
  for (const name of names) { assert(functions.has(name), `source function ${name}`); vm.runInContext(functions.get(name), c, {filename: sourcePath}); }
  vm.runInContext(resetBinding, c, {filename: sourcePath});
  vm.runInContext(`globalThis.parseClick = (${parseClick});`, c, {filename: sourcePath});
  c.S = c.fresh();
  Object.assign(c.S, {kind: 'test', stage: 'primary', grade: 3, subject: 'math', term: 1, edition: '1447', topic: 'الأعداد', title: 'مسودة اصطناعية', aiTotal: 1, items: [q()], storageOwner: c.draftOwner});
  c.S.print.total = 1;
  return {c, shared, statuses, reset: () => reset.listeners.click(), snapshot: () => JSON.stringify(c.S)};
}
function delayed(c) {
  const calls = [];
  c.api = (url, body) => new Promise(resolve => { calls.push({url, body: clone(body), resolve}); });
  return calls;
}
function approve(c) {
  c.S.reviewContentVersion = c.computeContentVersionId(true);
  c.S.reviewContextTokens = c.reviewContextTokens();
  c.S.checks = {0: true, 1: true, 2: true, 3: true};
}
const generated = id => ({ok: true, status: 200, data: {questions: [q(id)], source: 'synthetic'}});

await check('Late generation does not change a new document or edited request', 'S27', async () => {
  const variants = {
    document: c => {c.S = c.fresh(); c.S.subject = 'science'; c.S.items = [q('new-document')];},
    subject: c => {c.S.subject = 'science';}, grade: c => {c.S.grade = 6;},
    language: c => {c.S.contentLanguage = 'en';}, difficulty: c => {c.S.difficulty = 'hard';},
    source: c => {c.S.sourceText = 'نص مرجعي جديد ومختلف للتحقق من حالة الطلب.';},
    units: c => {c.S.units = ['unit-two'];}, edition: c => {c.S.edition = '1448';},
    count: c => {c.S.aiTotal = 5;}, marks: c => {c.S.print.total = 20;},
    question: c => {c.S.items[0].stem = 'تعديل أحدث للمعلم';}, owner: c => {c.draftOwner = 'teacher-b:school-two';},
  };
  for (const [name, mutate] of Object.entries(variants)) {
    const f = fixture(), calls = delayed(f.c), pending = f.c.generateInApp(null, f.c.statusEl, {});
    assert.equal(calls.length, 1, name); mutate(f.c); const current = f.snapshot();
    calls[0].resolve(generated('late')); await pending;
    assert.equal(f.snapshot(), current, name); assert(f.statuses.some(s => /لم نطبّق النتيجة القديمة/.test(s)), name);
  }
  return {variants: Object.keys(variants)};
});

await check('The latest generation wins; style-only edits are retained', 'S27/S02', async () => {
  const f = fixture(), calls = delayed(f.c);
  const older = f.c.generateInApp(null, f.c.statusEl, {}), newer = f.c.generateInApp(null, f.c.statusEl, {});
  f.c.S.print.font = 'sans'; f.c.S.print.coverMode = 'separate';
  calls[1].resolve(generated('newer')); await newer;
  assert.equal(f.c.S.items[0].id, 'newer'); assert.equal(f.c.S.print.font, 'sans'); assert.equal(f.c.S.print.coverMode, 'separate');
  const current = f.snapshot(); calls[0].resolve(generated('older')); await older; assert.equal(f.snapshot(), current);
});

await check('Recovery inspects the same operation only while its draft still matches', 'S27/WA-49', async () => {
  for (const changed of [false, true]) {
    const f = fixture(), calls = delayed(f.c), pending = f.c.generateInApp(null, f.c.statusEl, {});
    calls[0].resolve({ok: false, status: 0, message: 'synthetic timeout'}); await pending;
    assert.equal(typeof f.c.recovery.onCheck, 'function');
    if (changed) f.c.S.subject = 'science';
    f.c.recovery.onCheck();
    if (changed) { assert.equal(calls.length, 1); continue; }
    assert.equal(calls[1].url, '/api/wisaa/content/operations/inspect');
    assert.equal(calls[1].body.operationId, calls[0].body.operationId);
    calls[1].resolve({ok: true, data: {state: 'completed', result: generated('recovered').data}}); await tick();
    assert.equal(f.c.S.items[0].id, 'recovered');
  }
});

await check('Late NL keeps the newest manual content and cannot create an old undo entry', 'S27', async () => {
  const f = fixture(), calls = delayed(f.c), pending = f.c.runNlCommand('أعد التوزيع على درجتين', '');
  f.c.S.items = [q('manual-newer')]; const current = f.snapshot();
  calls[0].resolve({ok: true, data: {draft: {totalPoints: 2, sections: [{items: [q('old-nl')]}]}}}); await pending;
  assert.equal(f.snapshot(), current); assert.equal(f.c.nlUndoStack.length, 0);
});

await check('NL retries reuse one operationId; a new command receives a different ID', 'S26/S27', async () => {
  const f = fixture(), calls = delayed(f.c), pending = f.c.runNlCommand('أعد التوزيع على درجتين', '');
  calls[0].resolve({ok: false, status: 0, message: 'synthetic timeout'}); await pending;
  f.c.recovery.onRetry(); assert.equal(calls.length, 2);
  assert.equal(calls[1].body.operationId, calls[0].body.operationId); assert.deepEqual(calls[1].body.draft, calls[0].body.draft);
  assert(!('env' in (calls[1].body.opts || {}))); assert(!('callback' in (calls[1].body.opts || {})));
  calls[1].resolve({ok: true, data: {draft: {totalPoints: 2, sections: [{items: [q('nl-success')]}]}}}); await tick();
  assert.equal(f.c.S.items[0].id, 'nl-success');
  const next = f.c.runNlCommand('راجع الحلول', ''); assert.notEqual(calls[2].body.operationId, calls[0].body.operationId);
  calls[2].resolve({ok: true, data: {audit: {issues: [], warnings: []}}}); await next;
  assert(f.statuses.some(s => /لا تثبت صحة/.test(s)));
});

await check('Reset clears undo memory and storage; foreign-document snapshots cannot restore', 'S28', async () => {
  const f = fixture(); f.c.pushUndoSnapshot({labelAr: 'قبل تعديل'}); const foreign = clone(f.c.nlUndoStack[0]);
  f.c.S.items = [q('edited')]; const priorId = f.c.S.documentId; await f.reset();
  assert.notEqual(f.c.S.documentId, priorId); assert.equal(f.c.nlUndoStack.length, 0); assert.equal(f.c.sessionStorage.getItem(f.c.UNDO_STORE), null);
  f.c.S.items = [q('new-document')]; f.c.nlUndoStack.push(foreign); const current = f.snapshot();
  assert.equal(f.c.performUndo(), false); assert.equal(f.snapshot(), current);
});

await check('Valid undo within one document restores points, exclusions and content', 'S28', async () => {
  const f = fixture(); f.c.S.print.exclude = {old: true}; f.c.S.totalExplicit = true;
  f.c.pushUndoSnapshot(); f.c.S.items = [q('new')]; f.c.S.print.exclude = {}; f.c.S.print.total = 9;
  assert.equal(f.c.performUndo(), true); assert.equal(f.c.S.items[0].id, 'old'); assert.equal(f.c.S.print.total, 1);
  assert.equal(f.c.S.totalExplicit, true); assert.equal(f.c.S.print.exclude.old, true);
});

await check('Rejected JSON keeps every previous draft field and undo entry unchanged', 'S30', async () => {
  const f = fixture(), before = f.snapshot(), priorUndo = JSON.stringify(f.c.nlUndoStack);
  const parsed = parseExternalAiResponse('{"questions":['); assert.equal(parsed.items.length, 0);
  assert.throws(() => f.c.commitParsedItems(parsed), /لم تتغير المسودة السابقة/);
  assert.equal(f.snapshot(), before); assert.equal(JSON.stringify(f.c.nlUndoStack), priorUndo);
});

await check('A nested allocation failure leaves the complete previous draft untouched', 'S30', async () => {
  const f = fixture(); f.c.S.totalExplicit = true; f.c.S.print.total = 1;
  const input = Array.from({length: 20}, (_, i) => ({id: `reading-${i}`, type: 'reading_comprehension', stem: 'اقرأ النص وأجب عن الأسئلة.', passage: 'نص اصطناعي لفحص حدود الدرجات وحفظ المسودة فقط.', pointsExplicit: false,
    answerKey: Object.fromEntries(Array.from({length: 10}, (_, j) => [`r-${i}-${j}`, `r-${i}-${j}-a`])), subQuestions: Array.from({length: 10}, (_, j) => q(`r-${i}-${j}`))}));
  const parsed = parseExternalAiResponse(JSON.stringify(input)); assert.equal(parsed.items.length, 20, JSON.stringify(parsed.issues));
  const before = f.snapshot(), priorUndo = JSON.stringify(f.c.nlUndoStack);
  assert.throws(() => f.c.commitParsedItems(parsed), /الدرجة الكلية أقل/);
  assert.equal(f.snapshot(), before); assert.equal(JSON.stringify(f.c.nlUndoStack), priorUndo);
});

await check('Partial paste requires a decision and retains a complete undo snapshot', 'S30', async () => {
  const f = fixture(), data = {items: [q('accepted')], issues: [{messageAr: 'سؤال ثانٍ غير صالح'}]}, before = f.snapshot();
  assert.throws(() => f.c.commitParsedItems(data), /وافق على الاستيراد الجزئي/); assert.equal(f.snapshot(), before);
  f.c.commitParsedItems(data, {allowPartial: true}); assert.equal(f.c.S.items[0].id, 'accepted'); assert.equal(f.c.nlUndoStack.length, 1);
  assert.equal(f.c.performUndo(), true); assert.equal(f.c.S.items[0].id, 'old');
});

await check('The actual paste button refuses a response for text edited during the request', 'S27/S30', async () => {
  const f = fixture(), calls = delayed(f.c); f.c.S.raw = 'النص القديم';
  const button = {disabled: false}, pending = f.c.parseClick({currentTarget: button});
  f.c.S.raw = 'النص الجديد'; const current = f.snapshot();
  calls[0].resolve({ok: true, data: {items: [q('old-paste')], issues: []}}); await pending;
  assert.equal(f.snapshot(), current); assert.equal(button.disabled, false);
});

await check('Reordering a pending replacement cannot replace another question', 'S27', async () => {
  const f = fixture(), calls = delayed(f.c); f.c.S.items.push(q('second'));
  const target = f.c.S.items[0], pending = f.c.swapQuestionSlot(target, 0, null, {statusEl: f.c.statusEl});
  assert.equal(calls.length, 1); f.c.S.items.reverse(); const current = f.snapshot();
  calls[0].resolve({ok: true, data: {items: [{id: 'replacement', q: 'سؤال بديل', o: ['١','٢']}], passages: {}}}); await pending;
  assert.equal(f.snapshot(), current); assert.equal(f.c.nlUndoStack.length, 0);
});

await check('Late bank assembly, key hydration and multi-form data cannot mutate a newer draft', 'S27', async () => {
  const bank = fixture(); bank.c.S.term=1;bank.c.S.edition='1447';
  const bankCalls = delayed(bank.c), pendingBank = bank.c.assembleFromBank(null, bank.c.statusEl, {});
  assert.equal(bankCalls.length,1,'A complete grade/subject/term/edition fixture must reach the delayed bank request');
  bank.c.S.items = [q('manual-bank')]; const current = bank.snapshot();
  bankCalls[0].resolve({ok: true, data: {items: [{id: 'bank-old'}]}}); await pendingBank; assert.equal(bank.snapshot(), current);
  const keys = fixture(); keys.c.S.items[0].sourceRef = 'catalog:old'; keys.c.S.items[0].answerKey = '';
  const keyCalls = delayed(keys.c), pendingKeys = keys.c.hydrateBankKeys(); await tick();
  keys.c.S.items[0].stem = 'تعديل أحدث قبل وصول المفتاح'; const keyState = keys.snapshot();
  keyCalls[0].resolve({ok: true, data: {keys: {old: {answerKey: '٤'}}}}); await pendingKeys; assert.equal(keys.snapshot(), keyState);
  const forms = fixture(); forms.c.S.print.forms = 2; const formCalls = delayed(forms.c), pendingForms = forms.c.ensureForms();
  forms.c.S.items = [q('new-forms')]; formCalls[0].resolve({ok: true, data: {forms: [{items: [q('stale-form')]}]}});
  await assert.rejects(pendingForms, /تغيّرت المسودة/); assert.equal(forms.c.S.forms, null); assert.equal(forms.c.formsCache.data, null);
});

await check('Source, curriculum, difficulty and language invalidate review with a reason; style does not', 'S13', async () => {
  for (const [field, mutate, reason] of [
    ['source', c => {c.S.sourceText = 'مرجع جديد';}, /المصدر المرجعي/],
    ['reference-version', c => {c.S.sourceReference = {id: 'reference', version: 2};}, /المصدر المرجعي/],
    ['units', c => {c.S.units = ['u2'];}, /نطاق المنهج/],
    ['difficulty', c => {c.S.difficulty = 'hard';}, /مستوى الصعوبة/],
    ['language', c => {c.S.contentLanguage = 'en';}, /لغة الاختبار/],
  ]) {
    const f = fixture(); approve(f.c); assert.equal(f.c.questionReviewCurrent(), true); mutate(f.c);
    assert.equal(f.c.questionReviewCurrent(), false, field); assert.match(f.c.S.reviewInvalidationReason, reason); assert.deepEqual(clone(f.c.S.checks), {});
  }
  const f = fixture(); approve(f.c); const version = f.c.computeContentVersionId(true);
  Object.assign(f.c.S.print, {font: 'sans', color: 'rose', textSize: 'large', coverMode: 'separate'});
  assert.equal(f.c.computeContentVersionId(true), version); assert.equal(f.c.questionReviewCurrent(), true);
});

await check('All quick styles preserve chosen font, cover and question/score tables', 'S02/S01', async () => {
  const f = fixture(); assert.equal(f.c.S.print.font, 'majalla'); assert.equal(f.c.printOpts('student').font, 'majalla');
  Object.assign(f.c.S.print, {font: 'traditional', coverMode: 'separate', questionLayout: 'table', scoreTableMode: 'administrative', school: 'مدرسة اصطناعية', color: 'indigo'});
  const fields = ['font','coverMode','questionLayout','scoreTableMode','school','color'];
  const before = Object.fromEntries(fields.map(k => [k, f.c.S.print[k]]));
  for (const style of ['formal','compact','primary']) { f.c.applyQuickPrintStyle(style); assert.deepEqual(Object.fromEntries(fields.map(k => [k, f.c.S.print[k]])), before); }
});

await check('School templates persist separately and never carry questions or exam metadata', 'S18', async () => {
  const f = fixture(); Object.assign(f.c.S.print, {school: 'مدرسة اصطناعية', font: 'majalla', coverMode: 'separate', questionLayout: 'table', scoreTableMode: 'administrative', color: 'indigo', subject: 'لا يُنقل', total: 40, forms: 4, date: 'لا يُنقل'});
  f.c.S.items[0].stem = 'SYNTHETIC_QUESTION_NOT_IN_TEMPLATE';
  const saved = f.c.saveSchoolPrintTemplate('قالب المدرسة', '');
  const document = f.c.schoolTemplateDocument('قالب للنقل');
  assert(!JSON.stringify(document).includes('SYNTHETIC_QUESTION_NOT_IN_TEMPLATE'));
  for (const key of ['total','forms','subject','grade','date','exclude','items','answerKey']) assert.equal(document.print[key], undefined, key);
  const next = fixture(f.shared); next.c.S.items = [q('next-exam')]; const exam = {id: next.c.S.documentId, items: clone(next.c.S.items), total: next.c.S.print.total, forms: next.c.S.print.forms};
  const restored = next.c.readSchoolPrintTemplates(); assert.equal(restored.length, 1); assert.equal(restored[0].id, saved.id);
  next.c.applySchoolPrintTemplate(restored[0]); assert.equal(next.c.S.print.color, 'indigo'); assert.equal(next.c.S.print.coverMode, 'separate');
  assert.deepEqual({id: next.c.S.documentId, items: clone(next.c.S.items), total: next.c.S.print.total, forms: next.c.S.print.forms}, exam);
  next.c.S.print.school = 'تعديل لم يُحفظ في القالب'; assert.equal(next.c.readSchoolPrintTemplates()[0].print.school, 'مدرسة اصطناعية');
  const imported = next.c.parseSchoolTemplateDocument(JSON.stringify(document)); next.c.applySchoolPrintTemplate(imported); assert.equal(next.c.S.print.school, 'مدرسة اصطناعية');
  next.c.draftOwner = 'teacher-b:school-two'; assert.equal(next.c.readSchoolPrintTemplates().length, 0);
});

await check('Matching media survives projection without answer keys or semantic IDs in student labels', 'S09/S11/S12', async () => {
  const f = fixture(), image = {type: 'image', src: 'data:image/png;base64,AA==', alt: 'وصف بديل', caption: 'رسم توضيحي', maxW: 200, maxH: 100};
  const item = {id: 'match', type: 'word_image_match', stem: 'صل الكلمة بالصورة.', items: [{id: 'left', text: 'كلمة', media: image}], targets: [{id: 'right', text: 'شكل', media: image}], answerKey: {left: 'right'}, points: 1};
  const student = f.c.sanitizeSheetForPrint({items: [item]}, false).items[0];
  assert.equal(student.answerKey, undefined); assert.equal(student.items, undefined); assert.equal(student.matchLeft[0].id, undefined);
  assert.equal(student.matchLeft[0].media.src, image.src); assert.equal(student.matchRight[0].media.maxW, 200);
  const teacher = f.c.sanitizeSheetForPrint({items: [item]}, true).items[0]; assert.equal(teacher.items[0].id, 'left'); assert.equal(teacher.targets[0].media.caption, 'رسم توضيحي');
});

await check('Word media preparation runs before projection and rejects stale print settings', 'S27/S11', async () => {
  const f = fixture(); approve(f.c); let finish;
  f.c.P.prepareWordMedia = sheets => new Promise(resolve => {finish = () => resolve(clone(sheets));});
  const pending = f.c.createDocxBody([{items: f.c.S.items}], false); f.c.S.print.font = 'sans'; finish();
  await assert.rejects(pending, /تغيّرت الأسئلة أو إعدادات الطباعة/);
  const clean = fixture(); approve(clean.c); let prepared = false;
  clean.c.P.prepareWordMedia = async sheets => { prepared = true; return clone(sheets); };
  const body = await clean.c.createDocxBody([{items: clean.c.S.items}], false);
  assert(prepared); assert.equal(body.opts.font, 'majalla'); assert.equal(body.sheets[0].items[0].answerKey, undefined);
});

const after = await fs.readFile(sourcePath, 'utf8');
const report = {
  schema: 'wisaa.phase1.state-regression.v1', finishedAtUtc: new Date().toISOString(),
  source: sourcePath, sourceSha256: createHash('sha256').update(source).digest('hex'), sourceUnchanged: after === source,
  passed: checks.filter(c => c.passed).length, failed: checks.filter(c => !c.passed).length, checks,
  evidenceClass: 'Actual current wizard functions and paste/reset handlers; synthetic API, storage and renderer. No browser, provider, Worker or hosted verification.',
};
await fs.mkdir(output, {recursive: true});
await fs.writeFile(path.join(output, 'state-regression-results.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({passed: report.passed, failed: report.failed, sourceUnchanged: report.sourceUnchanged, output}, null, 2));
if (report.failed || !report.sourceUnchanged) process.exitCode = 1;
