#!/usr/bin/env node
// Focused source-level regression for V9 wizard transitions. No browser, build,
// real provider, or hosted service is used. Functions come from the real source.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {webcrypto, createHash} from 'node:crypto';
import {parse} from 'acorn';
import * as questionPlan from '../cloudflare/published81/wisaa/question-plan.mjs';

const project = path.resolve(import.meta.dirname, '..');
const repo = path.dirname(project);
const sourcePath = path.join(project, 'cloudflare/published81/wisaa/create-wizard.js');
const source = await fs.readFile(sourcePath, 'utf8');
const css = await fs.readFile(path.join(project, 'cloudflare/published81/wisaa/create-wizard.css'), 'utf8');
const paper = await fs.readFile(path.join(project, 'cloudflare/published81/wisaa/create-paper.js'), 'utf8');
const baselinePath = path.join(repo, 'evidence/v9/preedit/ux/create-wizard.js');
const baseline = await fs.readFile(baselinePath, 'utf8').catch(error => {
  if (error.code === 'ENOENT') return null;
  throw error;
});
const out = path.resolve(process.argv[2] || path.join(repo, 'evidence/v9/independent/ux-checks.json'));
const asts = new Map();
const plain = value => JSON.parse(JSON.stringify(value));
function nodeFor(text, predicate) {
  let ast = asts.get(text);
  if (!ast) { ast = parse(text, {ecmaVersion: 'latest', sourceType: 'script'}); asts.set(text, ast); }
  let found;
  function walk(node) {
    if (found || !node || typeof node !== 'object') return;
    if (predicate(node)) { found = node; return; }
    for (const v of Object.values(node)) {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') walk(v);
    }
  }
  walk(ast); assert.ok(found, 'Required source node missing'); return found;
}
function fn(text, name) {
  const node = nodeFor(text, n => n.type === 'FunctionDeclaration' && n.id?.name === name);
  return text.slice(node.start, node.end);
}
function declaration(text, name) {
  const node = nodeFor(text, n => n.type === 'VariableDeclarator' && n.id?.name === name);
  return 'var ' + text.slice(node.start, node.end) + ';';
}
function event(text, marker) {
  const node = nodeFor(text, n => n.type === 'Property' && n.key?.name === 'onclick' && n.value?.type === 'FunctionExpression' && text.slice(n.value.start, n.value.end).includes(marker));
  return '(' + text.slice(node.value.start, node.value.end) + ')';
}
function context(text = source) {
  const calls = [], statuses = [], failures = [];
  const ctx = vm.createContext({
    science34: false, crypto: webcrypto, QUESTION_PLAN: questionPlan, S: null, k: null,
    TYPES: {}, rerender() {}, onContentMutated() {}, draftOwner:'ux-fixture', draftOperationSequence:0,
    portablePrintFont:'majalla', $:()=>null, P:{keyIndexes:()=>[]},
    nlUndoStack:[], UNDO_STORE:'ux-undo', sessionStorage:{setItem(){}},
    gradeId: () => 'p6', gradeLabel: () => 'السادس الابتدائي', subjectLabel: () => 'الرياضيات',
    isNonSchoolTrack: () => false, trackName: () => '', normWizardPromptAr: String,
    topicText: () => 'موضوع اصطناعي للتحقق', parseDurationMinutes: () => 45,
    h: (...args) => ({args}), showInlineStatus: (_element, message) => statuses.push(message),
    showProviderRecovery: (_element, message, opts) => failures.push({message, status: opts.status}),
    api: async (_url, payload) => { calls.push(plain(payload)); return {aborted: true}; },
  });
  const names = ['newDocumentId', 'fresh', 'round2', 'kindObj', 'examKindTitle', 'defaultTitle',
    'groupsOf', 'countOf', 'activeTypes', 'total', 'weightOf', 'weightedTotalPoints',
    'questionPlanFor', 'applyAutoQuestionPlan', 'generateInApp', 'actualQuestionPoints',
    'hasAuthoredPoints', 'normalizeParsedPointTree', 'commitParsedItems'];
  if (text === source) names.push('examLanguage','examDifficulty','examDifficultyMix','sourceContextMismatch','sourceContextKey',
    'draftCommitFingerprint','captureDraftState','draftOperationCurrent','checkDraftOperation','beginDraftOperation','newDraftOperationId',
    'computeContentVersionId','authoredFormsReviewSnapshot','assessmentScopeSnapshot','fnv1aHex','includedItems','prepareParsedItems',
    'ensureOptionIdentity','pushUndoSnapshot','saveUndoStack','undoBelongsToCurrentDraft','copyAuthoredQuestion','restoredPrintSettings');
  // Keep the historical baseline executable without inventing newer behavior;
  // current functions must receive their real newly introduced dependencies.
  for (const name of ['copyQuestionData', 'generationRecoveryOptions']) {
    if (text.includes('function ' + name + '(')) names.push(name);
  }
  vm.runInContext(declaration(text, 'KINDS') + '\n' + names.map(name => fn(text, name)).join('\n'), ctx);
  ctx.selectKind = vm.runInContext(event(text, 'S.kind = k.id;'), ctx);
  ctx.S = ctx.fresh();
  ctx.choose = id => { ctx.k = {id}; ctx.selectKind(); };
  ctx.calls = calls; ctx.statuses = statuses; ctx.failures = failures;
  return ctx;
}
const checks = [];
async function check(id, name, run) {
  try { const detail = await run(); checks.push({id, name, pass: true, detail}); console.log('PASS ' + id + ' ' + name); }
  catch (error) { checks.push({id, name, pass: false, error: String(error.stack || error)}); console.error('FAIL ' + id + ' ' + error.message); }
}

// Missing archived input is explicitly unavailable, never a successful comparison.
const historical = {id:'UX-BEFORE', path:path.relative(repo,baselinePath), status:'unavailable', sha256:null};
if (baseline === null) console.log('UNAVAILABLE UX-BEFORE missing historical input: '+historical.path);
else {
  historical.sha256=createHash('sha256').update(baseline).digest('hex');
  try {
    const before=context(baseline);before.choose('worksheet');
    assert.equal(before.S.typePreset,'balanced');
    historical.quotas=plain(before.questionPlanFor().typeQuotas);
    const text=context(baseline),reference='هذا نص مرجعي اصطناعي طويل كفاية لتجربة مسار الرفع والانتقال بين البطاقات.';
    text.S.kind='test';text.S.sourceText=reference;
    await text.generateInApp(null,{},{});assert.equal(text.calls[0].sourceText,reference);
    const paste=context(baseline);paste.S.bankDeficit={requested:20,available:9};
    paste.commitParsedItems({title:'عنوان الأسئلة المستوردة',items:Array.from({length:20},(_,i)=>({id:'paste-'+i,type:'short_answer',stem:'سؤال اصطناعي '+i,answerKey:'جواب',points:1}))});
    assert.equal(paste.S.bankDeficit.available,9);
    historical.status='passed';
  } catch(error) { historical.status='failed';historical.error=String(error.stack||error);process.exitCode=1; }
  console.log(historical.status.toUpperCase()+' UX-BEFORE');
}

await check('UX-01', 'Direct worksheet selects the training mix and preserves existing questions', () => {
  const ctx = context(); const items = ctx.S.items = [{id: 'existing', stem: 'سؤال محفوظ'}];
  ctx.choose('worksheet');
  assert.equal(ctx.S.promptIntent.examType, 'worksheet');
  assert.equal(ctx.S.typePreset, 'worksheet');
  assert.deepEqual(plain(ctx.questionPlanFor().typeQuotas), {mcq: 4, true_false: 2, fill_blank: 6, short_answer: 8});
  assert.strictEqual(ctx.S.items, items);
  return {after: plain(ctx.questionPlanFor().typeQuotas), existingItemsPreserved: true};
});

await check('UX-02', 'New test choice removes stale purpose and refreshes only the automatic title', () => {
  const outcomes = [];
  for (const old of ['diagnostic', 'final']) {
    const ctx = context(); ctx.S.kind = 'test'; ctx.S.promptIntent = {examType: old, retainedScope: 'unit-2'};
    ctx.S.typePreset = 'diagnostic'; ctx.S.title = ctx.defaultTitle(); ctx.choose('test');
    assert.equal(ctx.S.promptIntent.examType, 'quiz');
    assert.equal(ctx.S.promptIntent.retainedScope, 'unit-2');
    assert.equal(ctx.S.typePreset, 'balanced');
    assert.equal(ctx.S.title, ctx.defaultTitle());
    assert.deepEqual(plain(ctx.questionPlanFor().typeQuotas), {mcq: 8, true_false: 4, fill_blank: 4, short_answer: 4});
    outcomes.push({old, purpose: ctx.S.promptIntent.examType, title: ctx.S.title});
    ctx.S.title = 'عنوان المعلم الخاص'; ctx.choose('worksheet');
    assert.equal(ctx.S.title, 'عنوان المعلم الخاص');
  }
  return {outcomes, customTitlePreserved: true};
});

await check('UX-03', 'Manual quotas, explicit single type, weights and existing questions survive purpose changes', () => {
  const outcomes = [];
  for (const groups of [{mcq: [{skill: 'مهارة محددة', count: 3}], short_answer: [{skill: '', count: 2}]}, {mcq: [{skill: '', count: 7}]}]) {
    const ctx = context(); ctx.S.aiChooses = false; ctx.S.groups = structuredClone(groups);
    ctx.S.weights = {mcq: 2, short_answer: 3}; ctx.S.typePreset = 'diagnostic';
    ctx.S.items = [{id: 'locked', stem: 'سؤال محفوظ', pinned: true, points: 2}];
    const originalGroups = ctx.S.groups, originalItems = ctx.S.items, originalWeights = ctx.S.weights;
    ctx.choose('worksheet'); ctx.choose('test');
    assert.strictEqual(ctx.S.groups, originalGroups); assert.strictEqual(ctx.S.items, originalItems); assert.strictEqual(ctx.S.weights, originalWeights);
    assert.equal(ctx.S.aiChooses, false); assert.equal(ctx.S.typePreset, 'diagnostic');
    assert.equal(ctx.S.promptIntent.examType, 'quiz');
    const plan = ctx.questionPlanFor(); assert.equal(plan.ok, true);
    assert.deepEqual(plain(plan.typeQuotas), Object.fromEntries(Object.entries(groups).map(([id, entries]) => [id, entries[0].count])));
    outcomes.push({mode: plan.mode, quotas: plain(plan.typeQuotas), totalPoints: plan.totalPoints});
  }
  return {outcomes, identityAndContentPreserved: true};
});

await check('UX-04', 'Owner draft restoration keeps the selected worksheet mix and questions', () => {
  const ctx = context(); ctx.choose('worksheet'); ctx.S.items = [{id: 'draft', stem: 'محفوظ'}];
  const owner = 'teacher-fixture:school-fixture'; ctx.S.storageOwner = owner;
  const serialized = JSON.stringify(ctx.S);
  ctx.STORE = 'fixture'; ctx.draftOwner = owner; ctx.signedIn = true;
  ctx.sessionStorage = {getItem: () => serialized, removeItem() {}}; ctx.localStorage = {getItem: () => null};
  const start = source.indexOf('var S = fresh();'); const end = source.indexOf('function clearActiveDraftForIdentity(', start);
  assert.ok(start >= 0 && end > start); vm.runInContext(source.slice(start, end), ctx);
  assert.equal(ctx.S.typePreset, 'worksheet'); assert.equal(ctx.S.promptIntent.examType, 'worksheet');
  assert.deepEqual(plain(ctx.questionPlanFor().typeQuotas), {mcq: 4, true_false: 2, fill_blank: 6, short_answer: 8});
  assert.equal(ctx.S.items[0].id, 'draft');
  return {purpose: ctx.S.promptIntent.examType, quotas: plain(ctx.questionPlanFor().typeQuotas), restoredItems: ctx.S.items.length};
});

await check('UX-05', 'Hidden source stays local outside the text route; explicit source overrides work', async () => {
  const reference = 'هذا نص مرجعي اصطناعي طويل كفاية لتجربة مسار الرفع والانتقال بين البطاقات.';
  const ctx = context(); ctx.S.sourceText = reference; ctx.choose('test');
  // A mismatched source now blocks submission until the teacher explicitly
  // supplies, removes, or reconnects it. Assert zero hidden transmission.
  await ctx.generateInApp(null, {}, {});
  assert.equal(ctx.calls.length,0); assert.equal(ctx.S.sourceText,reference);
  assert.match(ctx.statuses.at(-1),/راجع المقطع المرجعي/);
  ctx.choose('text'); await ctx.generateInApp(null, {}, {}); assert.equal(ctx.calls[0].sourceText, reference);
  ctx.choose('test'); await ctx.generateInApp(null, {}, {sourceText: 'مرجع صريح لطلب سريع'});
  assert.equal(ctx.calls[1].sourceText, 'مرجع صريح لطلب سريع');
  await ctx.generateInApp(null, {}, {sourceText: ''}); assert.equal(ctx.calls[2].sourceText, '');
  assert.equal(ctx.S.sourceText,reference);
  return {hiddenReferenceRequests:0, localReferencePreserved:true, textRouteAndExplicitOverrides:true};
});

await check('UX-06', 'Pasted replacement clears the old bank deficit while retaining title rules', () => {
  const data = {title: 'عنوان الأسئلة المستوردة', items: Array.from({length: 20}, (_, i) => ({id: 'paste-' + i, type: 'short_answer', stem: 'سؤال اصطناعي ' + i, answerKey: 'جواب', points: 1}))};
  const ctx = context(); ctx.S.bankDeficit = {requested: 20, available: 9}; ctx.commitParsedItems(data);
  assert.equal(ctx.S.bankDeficit, null); assert.equal(ctx.S.items.length, 20); assert.equal(ctx.S.print.total, 20);
  assert.equal(ctx.S.title, data.title); assert.equal(ctx.S.genSource, 'pasted');
  ctx.S.title = 'عنوان خاص'; ctx.commitParsedItems({...data, title: 'عنوان جديد'}); assert.equal(ctx.S.title, 'عنوان خاص');
  assert.ok(source.includes('if (S.raw.length > 200000)'));
  assert.ok(source.includes('لم تُحذف أو تُقرأ أجزاء منه'));
  return {afterDeficit: ctx.S.bankDeficit, importedCount: ctx.S.items.length, customTitleAndOversizeRejectionPreserved: true};
});

await check('UX-07', 'Provider failure preserves questions and exposes the failure status', async () => {
  const ctx = context(); ctx.choose('test'); const items = ctx.S.items = [{id: 'original', stem: 'مسودة باقية'}];
  ctx.api = async () => ({ok: false, status: 503, message: 'المزود غير متاح مؤقتًا', data: {}});
  await ctx.generateInApp(null, {}, {});
  assert.strictEqual(ctx.S.items, items); assert.equal(ctx.failures.length, 1); assert.equal(ctx.failures[0].status, 503);
  return {existingQuestionsPreserved: true, recovery: plain(ctx.failures[0]), scope: 'recovery invocation; not browser rendering'};
});

await check('UX-08', 'All nine current template choices preserve independent grading and cover settings', () => {
  const ctx = context();
  const gallery = nodeFor(source, n => n.type === 'VariableDeclarator' && n.id?.name === 'HEADER_FAMILIES');
  const families = vm.runInContext(source.slice(gallery.init.start, gallery.init.end), ctx);
  assert.deepEqual(plain(families.map(f => f[0])), ['school', 'compact', 'administrative', 'yamal', 'yamal_alt', 'academic', 'bilingual', 'worksheet', 'collection']);
  const chooseHeader = vm.runInContext(event(source, 'S.print.headerLayout = f[0];'), ctx);
  ctx.S.print.scoreTableMode = 'total'; ctx.S.print.coverMode = 'separate'; ctx.S.print.closingSignatures = true;
  for (const family of families) {
    ctx.f = family; chooseHeader();
    assert.equal(ctx.S.print.headerLayout, family[0]); assert.equal(ctx.S.print.scoreTableMode, 'total');
    assert.equal(ctx.S.print.coverMode, 'separate'); assert.equal(ctx.S.print.closingSignatures, true);
  }
  return {families: plain(families), independentSettingsPreserved: true};
});

await check('UX-09', 'Thumbnails retain bounded A4 flow and actual fitting adapts to their measured widths', () => {
  assert.match(paper, /var paperCls = "cp-paper cp-paper--"/);
  assert.match(paper, /var paper = el\("article", paperCls\)/);
  assert.equal(css.includes('.cw-template-thumb>.cp-sheet'), false);
  assert.match(css, /\.cw-template-thumb\{[^}]*position:relative;overflow:hidden;block-size:118px/);
  assert.match(css, /\.cw-template-thumb>\.cp-paper\{position:absolute;[^}]*inline-size:210mm!important;[^}]*transform:scale\(\.15\)/);
  assert.match(css, /\.cw-template-thumb>\.cp-paper\{transform:scale\(var\(--cw-thumb-scale,\.2\)\)!important\}/);
  const recorded = [];
  const thumbs = [136, 220, 0].map((width, index) => ({clientWidth: width, style: {setProperty(name, value) { recorded.push({index, name, value: Number(value)}); }}}));
  const holder = {parentElement: {clientWidth: 390}, style: {}};
  const control = {attrs: {}, setAttribute(name, value) { this.attrs[name] = value; }, textContent: ''};
  const scaleCalls=[];
  const fit = vm.createContext({document: {querySelectorAll: selector => { assert.equal(selector, '.cw-template-thumb'); return thumbs; }}, $: id => id === 'cw-print-preview' ? holder : id === 'cw-preview-zoom' ? control : null, previewFullSize: false,scalePaperPreview(target,fullSize){scaleCalls.push({target,fullSize});}});
  vm.runInContext(fn(source, 'fitPrintPreview'), fit); fit.fitPrintPreview();
  assert.equal(recorded.length, 2); // A hidden, zero-width thumbnail must not receive a zero scale.
  for (const item of recorded) { assert.equal(item.name, '--cw-thumb-scale'); assert.ok(Math.abs(item.value * (210 * 96 / 25.4) - thumbs[item.index].clientWidth) < 1e-9); }
  assert.equal(scaleCalls[0].target,holder);assert.equal(scaleCalls[0].fullSize,false);
  assert.equal(control.attrs['aria-pressed'], 'false');
  fit.previewFullSize = true; fit.fitPrintPreview();assert.equal(scaleCalls[1].target,holder);assert.equal(scaleCalls[1].fullSize,true);assert.equal(control.attrs['aria-pressed'], 'true');assert.equal(holder.style.zoom,undefined);
  return {scope: 'actual fitting function + CSS source contract; not measured browser geometry', paperWidthMm: 210, fittedWidths: [136, 220], zeroWidthSkipped: true, fullSizeScale: 1, scaling:'shared visual transform helper', overflow: 'hidden', childFlow: 'absolute'};
});

const receipt = {schema: 'wisaa.ux-review.v9', evidenceType: 'source functions in isolated VM + CSS source contract', sourceSha256: createHash('sha256').update(source).digest('hex'), baselineSha256: historical.sha256, historical, passed: checks.filter(c => c.pass).length, total: checks.length, checks};
await fs.mkdir(path.dirname(out), {recursive: true}); await fs.writeFile(out, JSON.stringify(receipt, null, 2) + '\n');
console.log(JSON.stringify({passed: receipt.passed, total: receipt.total, historical: historical.status, receipt: out}));
if (receipt.passed !== receipt.total) process.exitCode = 1;
