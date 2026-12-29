#!/usr/bin/env node
// Local V8 regression: exact browser functions in an isolated VM, plus the
// built Worker DOCX API in Miniflare. No browser, real provider, or live service.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {parse} from 'acorn';
import {Miniflare} from 'miniflare';
import {parseTeacherIntent} from '../cloudflare/published81/wisaa/wisaa-search-engine.mjs';
import {normalizeGenerationSpec} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';
import {parseExternalAiResponse, QUESTION_TYPES} from '../cloudflare/published81/wisaa/content-engine.mjs';
import * as questionPlan from '../cloudflare/published81/wisaa/question-plan.mjs';
import {generateWisaaQuestions} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {extractDocxXmlEntries} from '../cloudflare/published81/wisaa/docx-export.mjs';

const root = path.resolve(import.meta.dirname, '..');

// Serve only real application-owned print assets from this canonical build.
// Keep the concurrent shared fixture's origin/method guards, without a new dependency.
async function printAssetFixture(request) {
  let url;
  try { url = new URL(typeof request === 'string' || request instanceof URL ? String(request) : request.url); }
  catch { return new Response('missing', {status: 404}); }
  const method = String(request?.method || 'GET').toUpperCase();
  if (url.origin !== 'https://wisaa.test' || url.username || url.password || !['GET', 'HEAD'].includes(method)) return new Response('missing', {status: 404});
  const pathname = url.pathname;
  const allowed = /^\/fonts\/noto-arabic-(?:400|700)\.ttf$/.test(pathname)
    || /^\/assets\/wisaa-visuals\/fonts\/noto-(?:naskh-arabic|sans-latin)-(?:400|700)\.ttf$/.test(pathname)
    || pathname === '/assets/wisaa-visuals/yamal-mark.png';
  if (!allowed) return new Response('missing', {status: 404});
  try {
    const bytes = await fs.readFile(path.join(root, 'dist/public-draft/assets', pathname));
    return new Response(method === 'HEAD' ? null : bytes, {headers: {
      'Content-Type': pathname.endsWith('.png') ? 'image/png' : 'font/ttf',
      'Content-Length': String(bytes.byteLength), 'Cache-Control': 'no-store',
    }});
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return new Response('missing', {status: 404});
    throw error;
  }
}
const sourceDir = path.join(root, 'cloudflare/published81/wisaa');
const out = path.resolve(process.argv.slice(2).find(arg => !arg.startsWith('--')) || path.join(root, 'docs/wisaa/evidence/create-v8/receipt.json'));
const onlyCheck = process.argv.find(arg => arg.startsWith('--only='))?.slice(7) || '';
const source = {};
for (const file of ['create-wizard.js', 'create-paper.js', 'blueprint-client.js', 'wisaa-client.js', 'catalog-app.js']) source[file] = await fs.readFile(path.join(sourceDir, file), 'utf8');
const asts = new Map();
function findNode(file, predicate) {
  const ast = asts.get(file) || parse(source[file], {ecmaVersion: 'latest', sourceType: 'script'});
  asts.set(file, ast);
  let result;
  const walk = node => {
    if (result || !node || typeof node !== 'object') return;
    if (predicate(node)) { result = node; return; }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(walk);
      else if (value && typeof value === 'object') walk(value);
    }
  };
  walk(ast);
  assert.ok(result, 'Source declaration not found');
  return result;
}
function fn(file, name) {
  const node = findNode(file, node => node.type === 'FunctionDeclaration' && node.id?.name === name);
  return source[file].slice(node.start, node.end);
}
function decl(file, name) {
  const node = findNode(file, node => node.type === 'VariableDeclarator' && node.id?.name === name);
  return 'var ' + source[file].slice(node.start, node.end) + ';';
}
function funcs(ctx, names, file = 'create-wizard.js') { vm.runInContext(names.map(name => fn(file, name)).join('\n'), ctx); }
const plain = value => JSON.parse(JSON.stringify(value));
const checks = [];
async function check(id, name, run) {
  if (onlyCheck && onlyCheck !== id) return;
  try { const detail = await run(); checks.push({id, name, pass: true, detail: detail || 'ok'}); console.log('PASS ' + id + ' ' + name); }
  catch (error) { checks.push({id, name, pass: false, error: String(error.stack || error)}); console.error('FAIL ' + id + ' ' + error.message); }
}
function storage() {
  const values = {};
  Object.defineProperties(values, {
    getItem: {value(key) { return Object.hasOwn(this, key) ? this[key] : null; }},
    setItem: {value(key, value) { this[key] = String(value); }},
    removeItem: {value(key) { delete this[key]; }},
  });
  return values;
}
const paperCtx = vm.createContext({window: {},document: {}, URL, TextEncoder, Uint8Array});
vm.runInContext(source['create-paper.js'], paperCtx);
const wizard = vm.createContext({
  crypto: webcrypto, URL, URLSearchParams, S: null, DATA: {units: []}, tempLogo: '',
  QUESTION_PLAN: questionPlan, TYPES: Object.fromEntries(QUESTION_TYPES.map(t => [t.id, t])),
  localStorage: storage(), sessionStorage: storage(), PRINT_STORE: 'fixture-print',
  formsCache: {sig: '', data: null}, save() {}, renderChrome() {},
  gradeId() { return 'p6'; }, gradeLabel() { return 'السادس الابتدائي'; },
  subjectLabel() { return 'الرياضيات'; }, defaultTitle() { return 'اختبار اصطناعي'; },
  kindObj() { return {title: 'اختبار'}; }, total() { return 2; },
  activeTypes() { return []; }, weightedTotalPoints() { return 0; },
  isNonSchoolTrack() { return false; }, currentTerm() { return 1; },
  P: paperCtx.window.WisaaPaper, ar: String, nQuestions: n => String(n),
});
vm.runInContext(['STAGES', 'SUBJECTS', 'WIZ_SUBJ_AR', 'WIZ_GRADE_AR', 'promptIntentSequence', 'PROMPT_GRADE_MAP', 'PROMPT_SUBJECT_MAP', 'MAP_TYPES', 'SEQ_TYPES'].map(name => decl('create-wizard.js', name)).join('\n'), wizard);
funcs(wizard, ['mixedBankScopeAR5', 'mixedBankItemAR5', 'mixedBankDraftAR5', 'visualChoiceIssue32', 'copyQuestionData', 'newDocumentId', 'fresh', 'round2', 'normalizeArDigits', 'normWizardPromptAr', 'parseArWordNumWiz', 'independentPlan','enrichWizardIntent', 'applyGradeIdToState', 'unitsFor', 'resolvePromptUnitScope', 'applyPromptIntent', 'termLabel', 'includedItems', 'fnv1aHex', 'computeContentVersionId', 'documentModelId', 'activeTpl', 'printOpts', 'previewTotalPoints', 'distributeTotalPoints', 'distributeHalfStepPoints', 'assignQuestionPoints', 'applyTotalPoints', 'onContentMutated', 'syncTotalToIncludedItems']);
funcs(wizard, ['groupsOf', 'countOf', 'activeTypes', 'total', 'weightOf', 'plannedTypePoints', 'weightedTotalPoints', 'questionPlanFor', 'applyAutoQuestionPlan', 'currentPlanComparison']);
funcs(wizard, ['actualQuestionPoints', 'hasExplicitPoints', 'resolvedItemPoints', 'pointsConflictInfo', 'nestedPointsConflict', 'assertPointsConsistent', 'hasAuthoredPoints', 'normalizeParsedPointTree', 'alignCompositeParentPoints', 'commitParsedItems', 'examKindTitle', 'defaultTitle']);
const draftFns = ['assessmentScopeSnapshot', 'authoredFormsReviewSnapshot', 'examLanguage', 'examDifficultyMix', 'captureDraftState', 'beginDraftOperation', 'draftOperationCurrent', 'checkDraftOperation', 'draftCommitFingerprint', 'newDraftOperationId', 'includedItems', 'computeContentVersionId', 'fnv1aHex', 'copyQuestionData', 'round2'];
funcs(wizard, ['ensureOptionIdentity','copyAuthoredQuestion','undoBelongsToCurrentDraft','deliveryTitle','oldScopeItem28','oldScope28','curriculumCheckNeeded','curriculumCaution','questionReviewCurrent','hasRegisteredSourceQuestions',...draftFns,...['reviewContextTokens', 'reviewInvalidationMessage', 'questionMediaIssues', 'authoredFormsCurrent', 'authoredFormsForSave', 'sourceContextMismatch', 'sourceContextKey', 'examDifficulty', 'prepareParsedItems', 'pushUndoSnapshot', 'saveUndoStack']]);
Object.assign(wizard, {draftOwner:'fixture-owner',draftOperationSequence:0,nlUndoStack:[],UNDO_STORE:'fixture-undo', $:()=>null});
wizard.S = wizard.fresh();
const questions = [
  {id: 'fixture1', type: 'mcq', stem: 'كم ناتج 2 + 2؟', options: [{id: 'a', text: '3'}, {id: 'b', text: '4'}, {id: 'c', text: '5'}, {id: 'd', text: '6'}], answerKey: '4', correctIndex: 1, points: 1},
  {id: 'fixture2', type: 'mcq', stem: 'كم ناتج 3 + 3؟', options: [{id: 'a', text: '4'}, {id: 'b', text: '5'}, {id: 'c', text: '6'}, {id: 'd', text: '7'}], answerKey: '6', correctIndex: 2, points: 2},
];
let docxBody, exactPromptDocxBody;

await check('CREATE-01', 'Parsed period and round survive wizard state and print options', async () => {
  const prompt = 'اختبار رياضيات سادس ابتدائي الفصل الثاني الفترة الثانية الدور الثاني 20 سؤالا 40 درجة طبعة 1447';
  const intent = parseTeacherIntent(prompt);
  wizard.fetch = async () => ({ok: true, json: async () => ({intent})});
  await wizard.applyPromptIntent(prompt, null, null);
  const opts = plain(wizard.printOpts('student'));
  assert.equal(opts.period, 'الثانية');
  assert.equal(opts.round, 'الدور الثاني');
  assert.equal(opts.term, 'الفصل الدراسي الثاني');
  assert.equal(opts.curriculumEdition, '1447');
  assert.equal(opts.year, '');
  return {period: opts.period, round: opts.round, semester: wizard.S.term, curriculumEdition: opts.curriculumEdition, academicYear: opts.year};
});

await check('CREATE-02', 'Custom totals alter real item and child weights exactly', () => {
  wizard.S.items = structuredClone(questions);
  wizard.applyTotalPoints(31);
  assert.deepEqual(plain(wizard.S.items.map(q => q.points)), [15.5, 15.5]);
  wizard.S.items = [{id: 'reading', type: 'reading_comprehension', stem: 'نص اختبار اصطناعي', subQuestions: structuredClone(questions)}, structuredClone(questions[0])];
  wizard.applyTotalPoints(5.25);
  const q = plain(wizard.S.items);
  assert.equal(Math.round(q.reduce((sum, item) => sum + item.points, 0) * 100), 525);
  assert.equal(Math.round(q[0].subQuestions.reduce((sum, item) => sum + item.points, 0) * 100), Math.round(q[0].points * 100));
  const previous = JSON.stringify(q);
  assert.throws(() => wizard.applyTotalPoints(0.01));
  assert.equal(JSON.stringify(plain(wizard.S.items)), previous);
  wizard.S.items = structuredClone(questions);
  wizard.applyTotalPoints(31);
  wizard.S.print.exclude.fixture2 = true;
  wizard.syncTotalToIncludedItems();
  assert.equal(wizard.S.print.total, 15.5);
  wizard.S.print.exclude = {};
  wizard.applyTotalPoints(31);
  return {customTotal: 31, points: plain(wizard.S.items.map(q => q.points)), compositeTotal: 5.25, tooSmallTotalRejected: true};
});

await check('CREATE-03', 'Document identity is stable per revision and different for a new document', () => {
  // The isolated print host supplies the two embedded Noto Naskh files.
  wizard.S.print.font = 'naskh'; wizard.S.print.automaticFont = false;
  const first = wizard.documentModelId();
  assert.equal(first, wizard.documentModelId());
  wizard.S.items[0].stem += ' مراجعة';
  const revised = wizard.documentModelId();
  assert.notEqual(first, revised);
  const newState = wizard.fresh();
  assert.notEqual(wizard.S.documentId, newState.documentId);
  wizard.S.print.forms = 4;
  assert.notEqual(revised, wizard.documentModelId());
  wizard.S.print.forms = 1;
  const opts = plain(wizard.printOpts('student'));
  docxBody = {title: 'اختبار نقاط ٣١', modelId: opts.modelId, contentVersionId: opts.contentVersionId, gradeLabel: 'السادس الابتدائي', subjectLabel: 'الرياضيات', sheets: [{formLabel: 'أ', items: plain(wizard.S.items)}], opts};
  return {stable: first, revised, distinctNewDocument: true};
});

await check('CREATE-04', 'Zero coverage, unknown units, and absent reference never widen the bank request', async () => {
  const calls = [], messages = [];
  const ctx = vm.createContext({
    S: {...plain(wizard.S), subject: 'math', term: 2, edition: '1447', units: ['requested-unit'], scopeNeedsSelection: false},
    gradeId: () => 'p6', isNonSchoolTrack: () => false, total: () => 8,
    h: (...args) => ({args}), showInlineStatus: (_el, text) => messages.push(text),
    api: async (_url, body) => { calls.push(plain(body)); return {ok: true, data: {items: [], availableCount: 0, gapAr: 'لا تتوفر أسئلة في هذا النطاق'}}; },
  });
  Object.assign(ctx,{QUESTION_PLAN:questionPlan,draftOwner:'fixture-owner',draftOperationSequence:0,$:()=>null});
  funcs(ctx, [...draftFns, 'assembleFromBank', 'availScopeKey', 'openManualQuestionReview']);
  await ctx.assembleFromBank(null, {}, {ignoreUnits: true, allowDefaultFallback: true});
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].unitIds, ['requested-unit']);
  assert.equal(calls[0].semester, 2);
  assert.equal(calls[0].edition, '1447');
  ctx.S.scopeNeedsSelection = true; ctx.S.units = [];
  await ctx.assembleFromBank(null, {}, {});
  ctx.S.scopeNeedsSelection = false; ctx.S.subject = '';
  await ctx.assembleFromBank(null, {}, {allowDefaultFallback: true});
  ctx.S.subject = 'math'; ctx.S.edition = '';
  await ctx.assembleFromBank(null, {}, {});
  assert.equal(calls.length, 1);
  assert.ok(messages.some(text => text.includes('اختر طبعة')));
  wizard.DATA.units = [{id: 'named-unit', gradeId: 'p6', subject: 'math', title: 'الأعداد والعمليات', terms: [2]}];
  wizard.resolvePromptUnitScope('اختبار من الأعداد والعمليات فقط', {});
  assert.deepEqual(plain(wizard.S.units), ['named-unit']);
  wizard.resolvePromptUnitScope('اختبار الوحدة الثانية فقط', {});
  assert.equal(wizard.S.scopeNeedsSelection, true);
  assert.deepEqual(plain(wizard.S.units), []);
  return {requests: calls, unresolvedScopeBlocked: true, noDefaultSubject: true};
});

await check('CREATE-05', 'Teacher/school drafts restore only for the verified owner and logout clears the durable copy', () => {
  const localStorage = storage(), sessionStorage = storage();
  const actor = 'teacher-A:school-A', key = 'wisaa_create_v2:' + encodeURIComponent(actor);
  const ownerB = 'teacher-B:school-B', keyB = 'wisaa_create_v2:' + encodeURIComponent(ownerB);
  const ctx = vm.createContext({
    S: {...plain(wizard.S), title: 'PRIVATE SYNTHETIC A'}, STORE: key, draftOwner: actor, signedIn: true, science34: false,
    localStorage, sessionStorage, storageNote: '', tempLogo: '', lastSaveOk: false, updateSavePill() {},
  });
  funcs(ctx, ['save']); ctx.save();
  assert.ok(localStorage.getItem(key));
  assert.equal(localStorage.getItem('wisaa_create_v1'), null);
  const start = source['create-wizard.js'].indexOf('var S = fresh();');
  const end = source['create-wizard.js'].indexOf('function clearActiveDraftForIdentity(', start);
  const restore = source['create-wizard.js'].slice(start, end);
  const restored = vm.createContext({science34: false, localStorage, sessionStorage, STORE: keyB, draftOwner: ownerB, signedIn: true, fresh: () => ({v: 1, title: '', print: {}}), QUESTION_PLAN: questionPlan});
  vm.runInContext(restore, restored);
  assert.equal(restored.S.title, '');
  // Even if an incorrectly keyed record is present, its internal owner must match.
  localStorage.setItem(keyB, localStorage.getItem(key));
  vm.runInContext(restore, restored);
  assert.equal(restored.S.title, '');
  const clearedEvents = [];
  const logout = vm.createContext({
    LOGIN_NEXT_KEY: 'login-next', LAST_ACTOR_KEY: 'wisaa_last_actor_v1', localStorage, sessionStorage,
    document: {querySelectorAll: () => []}, $: () => null,
    window: {dispatchEvent: event => clearedEvents.push(event.detail)}, CustomEvent: class {constructor(type, init) { this.type = type; this.detail = init.detail; }},
  });
  sessionStorage.setItem('wisaa_last_actor_v1', actor);
  localStorage.setItem('wisaa_create_v1', 'legacy-private-draft');
  funcs(logout, ['clearTransientTeacherState'], 'wisaa-client.js'); logout.clearTransientTeacherState();
  assert.equal(localStorage.getItem(key), null);
  assert.equal(sessionStorage.getItem(key), null);
  assert.equal(localStorage.getItem('wisaa_create_v1'), null);
  assert.equal(clearedEvents[0].owner, actor);
  ctx.signedIn = false; ctx.STORE = 'wisaa_create_v2:guest'; ctx.draftOwner = 'guest'; ctx.save();
  assert.equal(localStorage.getItem(ctx.STORE), null);
  assert.ok(sessionStorage.getItem(ctx.STORE));
  assert.doesNotMatch(source['catalog-app.js'], /getItem\("wisaa_create_v1"\)/);
  return {differentActorRestored: false, mismatchedOwnerRestored: false, durableLogoutCleared: true, guestDurableDraft: false};
});

await check('CREATE-06', 'Blueprint 40-question / 80-mark request retains units and the full Bloom matrix', () => {
  const ctx = vm.createContext({
    stageEl: {value: 'primary'}, gradeEl: {value: 'p6', text: 'السادس الابتدائي'}, subjectEl: {value: 'math', text: 'الرياضيات'}, examTypeEl: {value: 'final'},
    QUESTION_PLAN: questionPlan, typePlanEl: {value: 'balanced'},
    TYPE_LABELS: {mcq: 'اختيار من متعدد', true_false: 'صواب وخطأ', fill_blank: 'أكمل الفراغ', short_answer: 'إجابة قصيرة'},
    selectedOptionText: el => el.text, $: () => null, autoTitle: () => 'جدول اصطناعي',
  });
  funcs(ctx, ['requestedQuestionPlan', 'buildBlueprintGenerationPayload'], 'blueprint-client.js');
  const table = {totalQ: 40, totalMarks: 80, bloom: {remember: 25, understand: 25, apply: 25, analyze: 25}, rows: [
    {id: 'unit-A', title: 'وحدة أ', questions: 20, marks: 40, remember: 5, understand: 5, apply: 5, analyze: 5},
    {id: 'unit-B', title: 'وحدة ب', questions: 20, marks: 40, remember: 5, understand: 5, apply: 5, analyze: 5},
  ]};
  const payload = plain(ctx.buildBlueprintGenerationPayload(table));
  const spec = normalizeGenerationSpec(payload);
  assert.equal(spec.requestedCount, 40); assert.equal(spec.totalPoints, 80);
  assert.deepEqual(payload.unitIds, ['unit-A', 'unit-B']);
  assert.deepEqual(spec.blueprint.bloom, table.bloom);
  assert.equal(spec.blueprint.unitQuotas.length, 2);
  assert.deepEqual(payload.typeQuotas, {mcq: 16, true_false: 8, fill_blank: 8, short_answer: 8});
  assert.deepEqual(spec.blueprint.typeQuotas, payload.typeQuotas);
  assert.deepEqual(payload.cognitiveLevels, ['remember', 'understand', 'apply', 'analyze']);
  assert.equal(payload.allowBankFallback, false);
  assert.match(source['blueprint-client.js'], /storageOwner: storage\.owner/);
  assert.match(source['blueprint-client.js'], /generationAttempt\.operationId/);
  return {requestedCount: spec.requestedCount, totalPoints: spec.totalPoints, unitIds: payload.unitIds, matrixRetained: true, automaticBloomMatchClaimed: false};
});

await check('CREATE-07', 'Legacy Google helper excludes private answers and rejects fractional marks', () => {
  const P = paperCtx.window.WisaaPaper;
  const key = 'PRIVATE_REFERENCE_SENTINEL';
  const script = P.buildGoogleFormsAppsScript({title: 'اختبار اصطناعي', items: [{type: 'short_answer', stem: 'سؤال نصي اصطناعي', answerKey: key, points: 1}]}, {total: 1});
  assert.ok(!script.includes(key));
  assert.throws(() => P.buildGoogleFormsAppsScript({items: [{type: 'short_answer', stem: 'سؤال كسري اصطناعي', answerKey: key, points: 0.5}]}, {total: 0.5}), /Google Forms/);
  assert.match(script, /Teacher action/);
  return {answerAppearsInScript: false, fractionalMarksRejected: true};
});

await check('CREATE-08', 'Native text-PDF preparation and ordinary print retain separate URL intents', async () => {
  const windows = [];
  const ctx = vm.createContext({URLSearchParams, window: {open() { const result = {location: {}, close() {}}; windows.push(result); return result; }},
    ensureForms: async () => null, formSheets: () => [], storePrint() {}, requireQuestionReview: () => true, setStatus: text => { throw new Error(text); },
  });
  Object.assign(ctx,{QUESTION_PLAN:questionPlan,S:plain(wizard.S),draftOwner:'fixture-owner',draftOperationSequence:0,$:()=>null,gradeId:wizard.gradeId,
    questionReviewCurrent:()=>true,api:async(url,body)=>{assert.equal(url,'/api/wisaa/content/validate');assert.equal(body.questions.length,2);return {ok:true,data:{hasCriticalErrors:false}};}});
  funcs(ctx, [...draftFns, ...['preflightSourceReview', 'hasRegisteredSourceQuestions'], 'openPrint']);
  await ctx.openPrint(false, true); await ctx.openPrint('only', true); await ctx.openPrint(false);
  assert.equal(windows[0].location.href, '/wisaa/create/print?download=text');
  assert.equal(windows[1].location.href, '/wisaa/create/print?key=only&download=text');
  assert.equal(windows[2].location.href, '/wisaa/create/print');
  return {urls: windows.map(win => win.location.href), browserDownloadVerified: false};
});

await check('CREATE-10', 'Blueprint exports require explicit review and a content edit invalidates it', () => {
  funcs(wizard, ['blueprintReviewNeeded', 'assertBlueprintReviewed']);
  wizard.S.blueprintSpec = {bloom: {remember: 100}, unitQuotas: [{questions: 2, marks: 31}]};
  assert.throws(() => wizard.assertBlueprintReviewed(), /بلوم/);
  wizard.S.blueprintReviewedVersion = wizard.computeContentVersionId();
  assert.doesNotThrow(() => wizard.assertBlueprintReviewed());
  wizard.S.items[0].stem += ' تغيير محتوى';
  assert.throws(() => wizard.assertBlueprintReviewed(), /بلوم/);
  wizard.S.blueprintSpec = null;
  return {unreviewedExportBlocked: true, editedReviewInvalidated: true, platformApprovalClaimed: false};
});

await check('CREATE-11', 'Results arriving after logout cannot enter the next account draft', async () => {
  for (const mode of ['fetch', 'json', 'blob']) {
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    const response = {ok: true, status: 200, json: async () => mode === 'json' ? pending : ({questions: [{stem: 'PRIVATE OLD ACCOUNT'}]}), blob: async () => mode === 'blob' ? pending : new Blob(['PRIVATE OLD ACCOUNT'])};
    const ctx = vm.createContext({
      draftOwner: 'teacher-A:school-A', accountReady: Promise.resolve(), csrf: null, selectedSchool: () => '',
      fetch: async () => mode === 'fetch' ? pending : response, errMsg: () => 'failure',
    });
    funcs(ctx, ['api']);
    const result = ctx.api('/api/wisaa/content/generate', {}, mode === 'blob' ? {raw: true} : {});
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    ctx.draftOwner = 'teacher-B:school-B';
    release(mode === 'fetch' ? response : mode === 'blob' ? new Blob(['PRIVATE OLD ACCOUNT']) : {questions: [{stem: 'PRIVATE OLD ACCOUNT'}]});
    const value = await result;
    assert.equal(value.ok, false); assert.equal(value.aborted, true); assert.equal(value.identityChanged, true);
    assert.equal(value.data, undefined); assert.equal(value.blob, undefined);
  }
  return {discardedAt: ['fetch completion', 'JSON parsing completion', 'blob completion'], oldContentReturned: false};
});

await check('CREATE-12', 'A delayed edition search preserves a later form-count edit and the original period', async () => {
  const prompt = 'اختبار شهري رياضيات سادس ابتدائي الفصل الأول الفترة الثانية من 20 درجة، 8 أسئلة اختيار من متعدد';
  wizard.S = wizard.fresh();
  wizard.fetch = async () => ({ok: true, json: async () => ({intent: parseTeacherIntent(prompt)})});
  await wizard.applyPromptIntent(prompt, null, null);
  wizard.S.print.forms = 2;
  let release;
  wizard.fetch = url => new Promise(resolve => { release = () => resolve({ok: true, json: async () => ({intent: parseTeacherIntent(new URL(url, 'https://wisaa.test').searchParams.get('q'))})}); });
  const pending = wizard.applyPromptIntent(prompt, null, null, {grade: 'p6', subject: 'math', semester: 1, edition: '1447', count: 8, points: 20, forms: 2, includeKey: true});
  wizard.S.print.forms = 1;
  wizard.S.formsExplicit = true;
  release();
  await pending;
  assert.equal(wizard.S.print.forms, 1);
  assert.equal(wizard.S.edition, '1447');
  assert.equal(wizard.S.print.period, 'الثانية');
  assert.equal(wizard.examKindTitle(), 'اختبار شهري');
  assert.match(wizard.defaultTitle(), /اختبار شهري.*الفترة الثانية/);
  const releases = [];
  wizard.fetch = url => new Promise(resolve => releases.push(() => resolve({ok: true, json: async () => ({intent: parseTeacherIntent(new URL(url, 'https://wisaa.test').searchParams.get('q'))})})));
  const older = wizard.applyPromptIntent(prompt, null, null, {grade: 'p6', subject: 'math', semester: 2, edition: '1447', count: 8, points: 20, forms: 1});
  const latest = wizard.applyPromptIntent(prompt, null, null, {grade: 'p6', subject: 'math', semester: 1, edition: '1447', count: 8, points: 20, forms: 1});
  wizard.S.print.total = 24; wizard.S.print.keyStyle = 'none';
  releases[1](); await latest;
  releases[0](); await older;
  assert.equal(wizard.S.term, 1); assert.equal(wizard.S.print.total, 24); assert.equal(wizard.S.print.keyStyle, 'none');
  return {forms: wizard.S.print.forms, edition: wizard.S.edition, period: wizard.S.print.period, monthlyTitlePreserved: true, lateOlderRequestIgnored: true, laterMarksAndKeyPreserved: true};
});

await check('CREATE-13', 'Exact monthly 8-question / 20-mark prompt reaches types, parsed state and every export payload', async () => {
  funcs(wizard, ['groupsOf', 'countOf', 'activeTypes', 'total', 'weightOf', 'plannedTypePoints', 'weightedTotalPoints', 'setCount', 'sheetBase', 'formSheets', 'poolPayload', 'sanitizeSheetForPrint', 'storePrint', 'createDocxBody', 'blueprintReviewNeeded', 'assertBlueprintReviewed']);
  wizard.S = wizard.fresh();
  wizard.S.print.font='naskh'; wizard.S.print.automaticFont=false;
  const prompt = 'اختبار شهري رياضيات سادس ابتدائي الفصل الأول الفترة الثانية من 20 درجة، 8 أسئلة اختيار من متعدد';
  wizard.fetch = async () => ({ok: true, json: async () => ({intent: parseTeacherIntent(prompt)})});
  await wizard.applyPromptIntent(prompt, null, null);
  assert.equal(wizard.examKindTitle(), 'اختبار شهري');
  assert.equal(wizard.S.print.period, 'الثانية');
  assert.equal(wizard.total(), 8);
  assert.equal(wizard.weightedTotalPoints(), 20);
  assert.deepEqual(plain(wizard.plannedTypePoints('mcq').points), Array(8).fill(2.5));
  wizard.setCount('mcq', 10);
  assert.deepEqual(plain(wizard.plannedTypePoints('mcq').points), Array(10).fill(2));
  assert.equal(wizard.weightedTotalPoints(), 20);
  wizard.setCount('mcq', 8);
  const raw = Array.from({length: 8}, (_, i) => `${i + 1}. كم ناتج ${i + 1} + ${i + 1}؟\nأ) ${i}\nب) ${(i + 1) * 2}\nج) ${i + 10}\nد) ${i + 20}\nالإجابة: ب`).join('\n\n');
  const parsed = parseExternalAiResponse(raw);
  assert.equal(parsed.items.length, 8, JSON.stringify(parsed.issues));
  assert.ok(parsed.items.every(q => q.pointsExplicit === false));
  wizard.commitParsedItems(parsed);
  assert.deepEqual(plain(wizard.S.items.map(q => q.points)), Array(8).fill(2.5));
  assert.equal(wizard.previewTotalPoints(), 20);
  assert.equal(wizard.pointsConflictInfo(), null);
  const sheets = wizard.formSheets(null);
  const pool = wizard.poolPayload(wizard.S.items);
  vm.runInContext(decl('create-wizard.js','CHECKS'),wizard);
  function review() {
    wizard.S.checks=Object.fromEntries(wizard.CHECKS.map((_,i)=>[i,true]));
    wizard.S.reviewContentVersion=wizard.computeContentVersionId(true);
    assert.equal(wizard.questionReviewCurrent(),true);
  }
  await assert.rejects(wizard.createDocxBody(sheets,false),/مراجعة المحتوى/);
  review();
  const docx = await wizard.createDocxBody(sheets, false);
  exactPromptDocxBody = plain(docx);
  wizard.storePrint(sheets, false);
  const print = JSON.parse(wizard.sessionStorage.getItem('fixture-print'));
  for (const items of [pool, docx.sheets[0].items, print.sheets[0].items]) assert.deepEqual(plain(items.map(q => q.points)), Array(8).fill(2.5));
  assert.equal(docx.opts.total, 20); assert.equal(print.opts.total, 20);
  assert.equal(print.opts.period, 'الثانية'); assert.match(docx.title, /اختبار شهري/);
  assert.ok(print.sheets[0].items.every(q => !Object.hasOwn(q, 'answerKey')));
  const rendering = vm.createContext({}); funcs(rendering, ['r2', 'pointsFor', 'resolveItemPoints'], 'create-paper.js');
  assert.deepEqual(plain(rendering.resolveItemPoints(wizard.S.items, 20)), {pts: Array(8).fill(2.5), total: 20});
  const sourceMarks = parsed.items.map(q => ({...q, points: 1, pointsExplicit: true}));
  wizard.commitParsedItems({items: sourceMarks, issues: []});
  assert.deepEqual(plain(wizard.pointsConflictInfo()), {actual: 8, requested: 20});
  assert.equal(wizard.previewTotalPoints(), 8);
  assert.equal(rendering.resolveItemPoints(wizard.S.items, 20).total, 8);
  assert.throws(() => wizard.poolPayload(wizard.S.items), /مجموع درجات/);
  await assert.rejects(wizard.createDocxBody(wizard.formSheets(null), false), /مجموع درجات/);
  assert.throws(() => wizard.storePrint(wizard.formSheets(null), false), /مجموع درجات/);
  wizard.applyTotalPoints(20);
  assert.equal(wizard.pointsConflictInfo(), null);
  review(); await assert.doesNotReject(wizard.createDocxBody(wizard.formSheets(null), false));
  wizard.S.print.total = 5;
  const reading = {id: 'read-fixture', type: 'reading_comprehension', stem: 'اقرأ النص الاصطناعي', points: 5, pointsExplicit: true, subQuestions: [{id: 'sub1', type: 'short_answer', stem: 'سؤال أول', answerKey: 'أ'}, {id: 'sub2', type: 'short_answer', stem: 'سؤال ثان', answerKey: 'ب'}]};
  wizard.commitParsedItems({items: [reading], issues: []});
  assert.deepEqual(plain(wizard.S.items[0].subQuestions.map(q => q.points)), [2.5, 2.5]);
  assert.equal(wizard.pointsConflictInfo(), null);
  assert.equal(rendering.resolveItemPoints(wizard.S.items, 5).total, 5);
  reading.subQuestions = reading.subQuestions.map(q => ({...q, points: 3, pointsExplicit: true}));
  wizard.S.print.total = 6;
  wizard.commitParsedItems({items: [reading], issues: []});
  assert.match(wizard.pointsConflictInfo().nested, /القراءة/);
  assert.throws(() => wizard.poolPayload(wizard.S.items), /القراءة/);
  wizard.alignCompositeParentPoints(wizard.S.items); wizard.syncTotalToIncludedItems();
  assert.equal(wizard.pointsConflictInfo(), null);
  assert.equal(wizard.S.items[0].points, 6);
  let noticesRemoved = 0, chromeUpdates = 0;
  const noticeCtx = vm.createContext({$: id => id === 'cw-points-conflict' ? {remove() { noticesRemoved++; }} : null, pointsConflictInfo: () => ({actual: 8, requested: 20}), renderChrome() { chromeUpdates++; }});
  funcs(noticeCtx, ['refreshPointsConflictNotice']);
  noticeCtx.refreshPointsConflictNotice(); assert.equal(noticesRemoved, 0);
  noticeCtx.pointsConflictInfo = () => null;
  noticeCtx.refreshPointsConflictNotice(); assert.equal(noticesRemoved, 1); assert.equal(chromeUpdates, 2);
  assert.match(decl('create-wizard.js', 'customIn'), /onchange:\s*refreshPointsConflictNotice/);
  return {prompt: 'monthly / p6 math / semester 1 / period 2 / 8 questions / 20 marks', plannedWeights: Array(8).fill(2.5), parsedWeights: Array(8).fill(2.5), sameStateIn: ['review', 'paper', 'PDF payload', 'Word payload', 'Forms payload', 'assessment pool'], authoredPointConflictBlocked: true, rendererRescalesStoredPoints: false, parentMarksAllocatedToUnspecifiedChildren: true, explicitParentChildConflictBlocked: true, resolvedWarningRemovedOnCustomFieldCommit: true};
});

await check('CREATE-14', 'General and small-count prompts use real mixed plans and match the server contract', async () => {
  for (const [count, expected] of [[20, {mcq:8,true_false:4,fill_blank:4,short_answer:4}], [1,{short_answer:1}], [2,{mcq:1,short_answer:1}]]) {
    wizard.S = wizard.fresh();
    const prompt = `اختبار رياضيات سادس ابتدائي من ${count} سؤال طبعة1447`;
    wizard.fetch = async () => ({ok:true,json:async()=>({intent:parseTeacherIntent(prompt)})});
    await wizard.applyPromptIntent(prompt,null,null);
    const plan=plain(wizard.questionPlanFor());
    assert.equal(plan.ok,true);assert.deepEqual(plan.typeQuotas,expected);assert.equal(wizard.total(),count);
    const normalized=normalizeGenerationSpec({count:plan.requestedCount,types:plan.types,typeQuotas:plan.typeQuotas,questionPlanMode:plan.mode,typePreset:plan.preset,totalPoints:plan.totalPoints});
    assert.deepEqual(normalized.questionPlan.typeQuotas,expected);
  }
  return {counts:[20,1,2],sameBrowserServerContract:true};
});

await check('CREATE-15', 'Explicit single types and fully specified quotas override mixed defaults', async () => {
  const cases=[
    ['اختبار رياضيات سادس ابتدائي 8 أسئلة اختيار من متعدد من20درجة',{mcq:8}],
    ['اختبار رياضيات سادس ابتدائي 5 صح وخطأ',{true_false:5}],
    ['اختبار رياضيات سادس ابتدائي10 أسئلة:4اختيار متعدد و3صح وخطأ و2أكمل و1إجابة قصيرة',{mcq:4,true_false:3,fill_blank:2,short_answer:1}],
    ['اختبار رياضيات سادس ابتدائي10 سؤال:4اختيار متعدد و6صح وخطأ',{mcq:4,true_false:6}],
  ];
  for(const [prompt,expected] of cases){
    wizard.S=wizard.fresh();wizard.fetch=async()=>({ok:true,json:async()=>({intent:parseTeacherIntent(prompt)})});
    await wizard.applyPromptIntent(prompt,null,null);
    const plan=plain(wizard.questionPlanFor());assert.equal(plan.ok,true,JSON.stringify(plan));assert.deepEqual(plan.typeQuotas,expected);
    assert.equal(wizard.S.aiChooses,false);assert.equal(wizard.total(),Object.values(expected).reduce((a,b)=>a+b,0));
  }
  return {explicitRequests:cases.length,silentTypeReplacement:false};
});

await check('CREATE-16', 'Conflicting quota sums block generation until a manual count edit resolves them', async () => {
  for(const word of ['أسئلة','سؤال']){
    wizard.S=wizard.fresh();const prompt=`اختبار رياضيات سادس ابتدائي10 ${word}:8اختيار متعدد و4صح وخطأ`;
    wizard.fetch=async()=>({ok:true,json:async()=>({intent:parseTeacherIntent(prompt)})});await wizard.applyPromptIntent(prompt,null,null);
    const bad=plain(wizard.questionPlanFor());assert.equal(bad.ok,false);assert.equal(bad.errors[0].code,'question_plan_intent_conflict');
    assert.equal(wizard.S.promptConflict.field,'questionPlan');assert.equal(wizard.countOf('mcq'),8);assert.equal(wizard.countOf('true_false'),4);
    wizard.setCount('mcq',6);const fixed=plain(wizard.questionPlanFor());assert.equal(fixed.ok,true);assert.deepEqual(fixed.typeQuotas,{mcq:6,true_false:4});assert.equal(wizard.S.promptConflict,null);
    wizard.S.questionPlanIntentError="تعارض سابق";wizard.S.promptConflict={field:"questionPlan"};wizard.S.aiChooses=true;wizard.applyAutoQuestionPlan(20,"balanced");assert.equal(wizard.questionPlanFor().ok,true);assert.equal(wizard.S.promptConflict,null);
  }
  return {conflictShown:true,requestedQuotasPreserved:true,manualResolutionWorks:true,explicitPresetClearsConflict:true};
});

await check('CREATE-17', 'A manual mix survives a same-count scope prompt and unsupported direct types remain visible errors', async () => {
  wizard.S=wizard.fresh();wizard.S.groups={mcq:[{skill:'addition',count:8}],short_answer:[{skill:'reasoning',count:12}]};wizard.S.aiChooses=false;
  const before=plain(wizard.S.groups),prompt='اختبار رياضيات سادس ابتدائي20 سؤال طبعة1447';
  wizard.fetch=async()=>({ok:true,json:async()=>({intent:parseTeacherIntent(prompt)})});await wizard.applyPromptIntent(prompt,null,null);
  assert.deepEqual(plain(wizard.S.groups),before);assert.equal(wizard.S.aiChooses,false);
  wizard.S.groups={matching:[{skill:'',count:3}]};assert.equal(wizard.questionPlanFor().ok,true,'Matching now has a structured provider contract and editor');
  wizard.S.groups={word_order:[{skill:'',count:3}]};const plan=plain(wizard.questionPlanFor());assert.equal(plan.ok,false);assert.ok(plan.errors.some(e=>e.code==='unsupported_plan_type'&&e.type==='word_order'));assert.equal(wizard.countOf('word_order'),3);
  return {manualQuotasKept:true,unsupportedTypeNotDeleted:true};
});

await check('CREATE-18', 'A returned MCQ-only draft cannot export as a mixed plan until the real acceptance control is used', () => {
  wizard.S=wizard.fresh();wizard.S.items=Array.from({length:20},(_,i)=>({...structuredClone(questions[0]),id:'partial-'+i}));
  wizard.S.requestedQuestionPlan=questionPlan.buildQuestionPlan({count:20,totalPoints:20});wizard.S.print.total=20;
  funcs(wizard,['planComparisonCard']);
  wizard.h=(tag,attrs={},...children)=>({tag,attrs,children,appendChild(child){this.children.push(child);}});
  wizard.rerender=()=>{};
  assert.equal(wizard.currentPlanComparison(wizard.S.items).complete,false);
  assert.throws(()=>wizard.assertBlueprintReviewed(),/التوزيع/);
  const card=wizard.planComparisonCard(wizard.S.items),accept=card.children.find(n=>n&&n.tag==='button');assert.ok(accept);
  accept.attrs.onclick();assert.doesNotThrow(()=>wizard.assertBlueprintReviewed());assert.deepEqual(plain(wizard.S.acceptedQuestionPlan.typeQuotas),{mcq:20});assert.ok(wizard.S.questionPlanAdjustment.at);
  wizard.S.items[0].type='short_answer';assert.throws(()=>wizard.assertBlueprintReviewed(),/التوزيع/);
  return {partialExportBlocked:true,actualTeacherControlUsed:true,laterTypeChangeInvalidatesMatch:true};
});

await check('CREATE-19', 'Generation payload preserves explicit type quotas and per-type marks through the real UI handler', async () => {
  funcs(wizard,['generationRecoveryOptions','generateInApp','ensureOptionIdentity','parseDurationMinutes','toLatinDigits']);
  vm.runInContext(decl('create-wizard.js','AR'),wizard);
  wizard.S=wizard.fresh();wizard.S.kind='test';wizard.S.groups={mcq:[{skill:'',count:2}],short_answer:[{skill:'',count:1}]};wizard.S.aiChooses=false;wizard.S.weights={mcq:1,short_answer:3};
  wizard.$=()=>null;wizard.topicText=()=> 'جمع الأعداد';wizard.showInlineStatus=()=>{};wizard.showProviderRecovery=(_el,text)=>{throw new Error(text);};wizard.rerender=()=>{};
  let request;
  wizard.api=async(url,payload)=>{request={url,body:plain(payload)};return {ok:true,data:{questions:[...questions.map((q,i)=>({...q,id:'gen-'+i})),{id:'gen-short',type:'short_answer',stem:'ما ناتج7+8؟',answerKey:'15',options:[],points:1}],exportReady:true,source:'synthetic_test'}};};
  await wizard.generateInApp(null,null,{});
  assert.equal(request.url,'/api/wisaa/content/generate');assert.equal(request.body.questionPlanMode,'custom');assert.deepEqual(request.body.typeQuotas,{mcq:2,short_answer:1});assert.equal(request.body.totalPoints,5);assert.equal(request.body.count,3);
  assert.equal(wizard.S.items.length,3);assert.deepEqual(plain(wizard.S.items.map(q=>q.points)),[1,1,3]);assert.equal(wizard.S.print.total,5);assert.equal(wizard.currentPlanComparison(wizard.S.items).complete,true);
  return {payloadQuotas:request.body.typeQuotas,totalPoints:5,actualWeights:[1,1,3],externalCalls:0};
});

await check('CREATE-20', 'A non-MCQ swap bypasses the MCQ bank, keeps its type and weight, and leaves other slots intact', async () => {
  funcs(wizard,['swapQuestionSlot','normStemForDup','pushUndoSnapshot','saveUndoStack','commitSingleQuestionReplacement']);
  wizard.swappedExcludeIds=[];wizard.nlUndoStack=[];wizard.UNDO_STORE='fixture-undo';wizard.inlineReplaceSlotIdx=-1;wizard.inlineReplaceReason='';wizard.signedIn=true;
  wizard.S=wizard.fresh();wizard.S.kind='test';wizard.S.subject='math';wizard.S.edition='1447';wizard.S.items=[{id:'short-original',type:'short_answer',stem:'ما ناتج7+8؟',answerKey:'15',options:[],points:3},structuredClone(questions[0])];wizard.S.print.total=4;
  const untouched=JSON.stringify(wizard.S.items[1]),calls=[];
  wizard.api=async(url,payload)=>{calls.push({url,body:plain(payload)});return{ok:true,data:{questions:[{id:'short-replacement',type:'short_answer',stem:'ما ناتج8+9؟',answerKey:'17',options:[],points:1}]}};};
  const changed=await wizard.swapQuestionSlot(wizard.S.items[0],0,null,{statusEl:{}});
  assert.equal(changed,true);assert.equal(calls.length,1);assert.equal(calls[0].url,'/api/wisaa/content/generate');assert.deepEqual(calls[0].body.types,['short_answer']);assert.equal(calls[0].body.questionPlanMode,'single');assert.equal(calls[0].body.allowBankFallback,false);assert.equal(calls[0].body.totalPoints,3);
  assert.equal(wizard.S.items[0].type,'short_answer');assert.equal(wizard.S.items[0].points,3);assert.equal(JSON.stringify(wizard.S.items[1]),untouched);assert.equal(wizard.nlUndoStack.length,1);
  return {bankCalls:0,slotType:'short_answer',preservedPoints:3,unchangedOtherSlot:true};
});

await check('CREATE-21', 'Workers AI output capacity is bounded by the actual batch and truncated output stays incomplete', async () => {
  let seq=0, mcq=0, forceBias=false;
  // Balanced deterministic positions for capacity. Keep the all-first-key
  // defect from the original fixture as a separate negative control.
  const positions=[1,0,3,2,0,2,3,1,1,3,2,0,3,1,0,2,2,1,3,0,1,3,0,2,3,2,0,1,2,0,1,3,2,1,3,0,2,0,3,1,1];
  const item=type=>{const a=21+(++seq)*3,b=37+seq*7,key=String(a+b),choices=[1,2,3].map(x=>String(a+b+x));if(type==='mcq') choices.splice(forceBias?0:positions[mcq++%positions.length],0,key);return {id:'capacity-'+seq,type,stem:type==='true_false'?`هل ${a}+${b}=${a+b}؟`:type==='fill_blank'?`أكمل ${a}+${b}=____`:`ما ناتج ${a}+${b}؟`,options:type==='mcq'?choices:type==='true_false'?['صواب','خطأ']:[],answerKey:type==='true_false'?'صواب':key,explanation:`${a}+${b}=${a+b}`,skillId:'addition',points:1};};
  const observed=[];
  const env={AI:{run:async(_model,args)=>{const prompt=args.messages.find(m=>m.role==='user').content,target=Number(/أنشئ بالضبط (\d+)/.exec(prompt)[1]);const quotas=Object.fromEntries([...(/حصص الأنواع المطلوبة بالضبط: ([^\n]+)/.exec(prompt)[1]).matchAll(/([a-z_]+):(\d+)/g)].map(m=>[m[1],Number(m[2])]));observed.push({target,maxTokens:args.max_tokens});return {response:JSON.stringify({questions:Object.entries(quotas).flatMap(([type,n])=>Array.from({length:n},()=>item(type)))})};}}};
  const result=await generateWisaaQuestions(env,{sourceMode:'workers_ai',subject:'الرياضيات',count:101,totalPoints:20,questionPlanMode:'mixed',maxRegenAttempts:0,allowBankFallback:false});
  assert.equal(result.complete,true);assert.deepEqual(observed.map(c=>c.target),[30,30,30,11]);assert.deepEqual(observed.map(c=>c.maxTokens),[8192,8192,8192,3328]);
  for(const count of [1,5,20]){const before=observed.length;const r=await generateWisaaQuestions(env,{sourceMode:'workers_ai',subject:'الرياضيات',count,totalPoints:20,questionPlanMode:'mixed',maxRegenAttempts:0,allowBankFallback:false});assert.equal(r.complete,true);assert.equal(observed[before].maxTokens,Math.min(8192,Math.max(1800,512+256*count)));}
  forceBias=true;
  const biased=await generateWisaaQuestions(env,{sourceMode:'workers_ai',subject:'الرياضيات',count:20,totalPoints:20,types:['mcq'],questionPlanMode:'single',maxRegenAttempts:0,allowBankFallback:false});
  assert.equal(biased.exportReady,false); assert.equal(biased.quality.answerKeyReview.needsTeacherReview,true);
  assert.equal(biased.questions.length,20);
  assert.ok(biased.questions.every(q=>q.needsHumanReview && q.reviewWarnings.includes('answer_key_dominance')));
  assert.ok(biased.quality.answerKeyReview.statisticalCodes.includes('answer_key_dominance'));
  const unresolved=await generateWisaaQuestions({AI:{run:async()=>({response:JSON.stringify({questions:[{type:'fill_blank',stem:'أكمل ٧٨ + ____ = ٢٤٨',answerKey:'١٧٠',points:1}]})})}},{sourceMode:'workers_ai',subject:'الرياضيات',count:1,totalPoints:1,types:['fill_blank'],questionPlanMode:'single',maxRegenAttempts:0,allowBankFallback:false});
  assert.equal(unresolved.complete,false);assert.equal(unresolved.exportReady,false);
  assert.ok(unresolved.draft.quarantined.some(q=>q.quarantineReasons.includes('math_unverified')));
  const truncated=await generateWisaaQuestions({AI:{run:async()=>({response:'{"questions":['+JSON.stringify(item('short_answer'))+',{"type":"mcq","stem":"غير مكتمل'})}},{sourceMode:'workers_ai',subject:'الرياضيات',count:30,totalPoints:30,questionPlanMode:'mixed',maxRegenAttempts:0,allowBankFallback:false});
  assert.equal(truncated.complete,false);assert.equal(truncated.exportReady,false);assert.ok(truncated.questions.length<30);
  return {batchCounts:[30,30,30,11],tokenCaps:[8192,8192,8192,3328],truncatedRejectedAsComplete:true,liveProviderVerified:false};
});

let mf;
await check('CREATE-09', 'Built DOCX API emits the same document identity and 31 actual marks in paper/key', async () => {
  const canonical = path.join(root, '.sites-runtime/public81-draft-build/canonical-worker.js');
  const script = await fs.readFile(canonical, 'utf8');
  mf = new Miniflare({modules: true, script, compatibilityDate: '2026-05-22', compatibilityFlags: ['nodejs_compat'], cf: false, telemetry: {enabled: false},
    bindings: {CLASSROOM_ORIGIN: 'https://wisaa.test', CLASSROOM_ENABLED: '1'}, outboundService: async () => new Response('', {status: 503}), serviceBindings: {ASSETS: printAssetFixture}});
  const request = async (endpoint, body) => mf.dispatchFetch('https://wisaa.test' + endpoint, {method: 'POST', headers: {Origin: 'https://wisaa.test', 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json'}, body: JSON.stringify(body)});
  const artifacts = path.dirname(out); await fs.mkdir(artifacts, {recursive: true});
  // These bodies must come from the real wizard paths above. Never send an
  // undefined body and misreport a dependent VM setup failure as a DOCX defect.
  assert.ok(docxBody?.sheets?.[0]?.items?.length, 'CREATE-03 must prepare a real valid question sheet before the Worker contract check');
  assert.equal(docxBody.sheets[0].items.reduce((sum, q) => sum + q.points, 0), 31);
  assert.ok(docxBody.sheets[0].items.every(q => q.stem && q.type === 'mcq' && q.options.length === 4 && q.options.some(o => o.text === q.answerKey)));
  const texts = [];
  for (const kind of ['sheet', 'key']) {
    const response = await request('/api/wisaa/create/' + kind + '.docx', {...docxBody, includeKey: kind === 'key'});
    assert.equal(response.status, 200, await response.clone().text());
    const bytes = new Uint8Array(await response.arrayBuffer());
    await fs.writeFile(path.join(artifacts, 'create-v8-' + kind + '.docx'), bytes);
    const xmls = extractDocxXmlEntries(bytes);
    const xml = Object.values(xmls).join('\n');
    assert.ok(xml.includes(docxBody.modelId));
    assert.ok(xml.includes('٣١') || xml.includes('31'));
    // The separate key is a compact answer list; detailed weights appear on
    // the paper (and the optional in-place key), not on the compact key rows.
    if (kind === 'sheet') assert.ok(xml.includes('١٥٫٥') || xml.includes('١٥.٥') || xml.includes('15.5'));
    assert.ok(xml.includes('الثانية') && xml.includes('الدور الثاني'));
    assert.doesNotMatch(xml, /١٤٤٨|1448 H/);
    const footer = Object.entries(xmls).filter(([key]) => /footer/.test(key)).map(([, value]) => value).join('\n');
    assert.doesNotMatch(footer, /يتبع|Continued| IF /);
    texts.push({kind, byteLength: bytes.length, identity: docxBody.modelId});
  }
  const inconsistent = structuredClone(docxBody); inconsistent.sheets[0].items[0].points = 1;
  const rejected = await request('/api/wisaa/create/sheet.docx', inconsistent);
  assert.equal(rejected.status, 422);
  const body = await rejected.json(); assert.equal(body.error, 'total_points_mismatch');
  assert.ok(exactPromptDocxBody, 'The exact prompt and parse path must run before the Word contract check');
  const exactWord = await request('/api/wisaa/create/sheet.docx', exactPromptDocxBody);
  assert.equal(exactWord.status, 200, await exactWord.clone().text());
  const exactBytes = new Uint8Array(await exactWord.arrayBuffer());
  await fs.writeFile(path.join(artifacts, 'create-v8-monthly-8x2_5.docx'), exactBytes);
  const exactXml = Object.values(extractDocxXmlEntries(exactBytes)).join('\n');
  assert.match(exactXml, /اختبار شهري/); assert.match(exactXml, /الثانية/);
  assert.ok(exactXml.includes('٢٫٥') || exactXml.includes('٢.٥') || exactXml.includes('2.5'));
  assert.ok(exactXml.includes('٢٠') || exactXml.includes('20'));
  texts.push({kind: 'exact-monthly-prompt', byteLength: exactBytes.length, marks: 20, questionWeights: Array(8).fill(2.5)});
  const largeTotal = structuredClone(docxBody);
  largeTotal.opts.total = 601;
  largeTotal.sheets[0].items = Array.from({length: 6}, (_, index) => ({...structuredClone(questions[index % 2]), id: 'large_' + index, points: index < 4 ? 100 : 100.5}));
  const duplicateResponse = await request('/api/wisaa/create/sheet.docx', largeTotal);
  assert.equal(duplicateResponse.status,422);
  const duplicateFailure = await duplicateResponse.json();
  assert.equal(duplicateFailure.error,'invalid_print_questions');
  assert.equal(duplicateFailure.criticalErrors.filter(e=>e.codes.includes('duplicate_question')).length,4);
  largeTotal.sheets[0].items.forEach((question,i)=>{
    const n=i+2, key=2*n, position=[1,2,0,3,1,0][i];
    question.stem='ما ناتج '+n+' + '+n+'؟';
    question.options=question.options.map((o,j)=>({...o,text:String(key+j-position)}));
    question.correctIndex=position;
    question.answerKey=String(key);
  });
  const largeResponse = await request('/api/wisaa/create/sheet.docx', largeTotal);
  assert.equal(largeResponse.status, 200, await largeResponse.clone().text());
  const largeXml = Object.values(extractDocxXmlEntries(new Uint8Array(await largeResponse.arrayBuffer()))).join('\n');
  assert.ok(largeXml.includes('١٠٠٫٥') || largeXml.includes('100.5'));
  return {documents: texts, mismatchedTotalRejected: true, finalPageContinuationRemoved: true, nativeWordVerified: false};
});
if (mf) await mf.dispose();

const receipt = {kind: 'V8 create regression — local VM and Miniflare', fixturesOnly: true, browserUsed: false, externalNetworkAllowed: false, liveAI: false, nativeWord: false, checks, passed: checks.filter(check => check.pass).length, failed: checks.filter(check => !check.pass).length};
await fs.mkdir(path.dirname(out), {recursive: true});
await fs.writeFile(out, JSON.stringify(receipt, null, 2) + '\n');
console.log(JSON.stringify({passed: receipt.passed, failed: receipt.failed, receipt: out}));
if (receipt.failed) process.exitCode = 1;
