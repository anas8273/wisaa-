#!/usr/bin/env node
// Source-level event regression: real wizard handlers, deferred search responses,
// and an in-memory DOM/API. No browser, provider, built Worker, or network is used.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {parse} from 'acorn';
import * as plan from '../cloudflare/published81/wisaa/question-plan.mjs';
import {parseTeacherIntent} from '../cloudflare/published81/wisaa/wisaa-search-engine.mjs';

const project = path.resolve(import.meta.dirname, '..');
const sourcePath = path.join(project, 'cloudflare/published81/wisaa/create-wizard.js');
const source = await fs.readFile(sourcePath, 'utf8');
const functions = new Map(), variables = new Map();
function walk(node) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'FunctionDeclaration' && node.id && !functions.has(node.id.name)) functions.set(node.id.name, source.slice(node.start, node.end));
  if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && node.init && !variables.has(node.id.name)) variables.set(node.id.name, source.slice(node.init.start, node.init.end));
  for (const value of Object.values(node)) if (Array.isArray(value)) value.forEach(walk); else if (value && typeof value === 'object') walk(value);
}
walk(parse(source, {ecmaVersion: 'latest'}));
const plain = value => JSON.parse(JSON.stringify(value));
const tick = () => new Promise(resolve => setImmediate(resolve));

class Node {
  constructor(tag, document, text = '') { this.tagName = tag.toUpperCase(); this.nodeType = tag === '#text' ? 3 : 1; this.document = document; this.children = []; this.listeners = {}; this.attrs = {}; this.className = ''; this._text = text; this.hidden = false; this.disabled = false; }
  get id() { return this.attrs.id || ''; }
  set id(value) { this.attrs.id = String(value); }
  get textContent() { return this._text + this.children.map(child => child.textContent).join(''); }
  set textContent(value) { this._text = String(value ?? ''); this.children.forEach(child => { child.parentElement = null; }); this.children = []; }
  get value() { return this._value ?? (this.tagName === 'SELECT' ? (this.children.find(child => child.selected) || this.children[0])?.value || '' : ''); }
  set value(value) { this._value = String(value); }
  get classList() {
    const node = this;
    return { contains(name) { return node.className.split(/\s+/).includes(name); }, add(name) { if (!this.contains(name)) node.className += ' ' + name; }, remove(name) { node.className = node.className.split(/\s+/).filter(value => value !== name).join(' '); }, toggle(name, enabled) { if (enabled ?? !this.contains(name)) this.add(name); else this.remove(name); } };
  }
  setAttribute(name, value) { this.attrs[name] = String(value); if (name === 'hidden') this.hidden = true; }
  getAttribute(name) { return this.attrs[name] ?? null; }
  appendChild(child) { child.parentElement = this; this.children.push(child); return child; }
  matches(selector) {
    return selector === '*' || (selector.startsWith('#') ? this.id === selector.slice(1) : selector.startsWith('.') ? this.classList.contains(selector.slice(1)) : this.tagName === selector.toUpperCase());
  }
  closest(selector) {
    for (let node = this; node; node = node.parentElement) if (node.matches(selector)) return node;
    return null;
  }
  querySelectorAll(selector) {
    const found = [];
    const visit = node => node.children.forEach(child => { if (child.nodeType === 1 && child.matches(selector)) found.push(child); visit(child); });
    visit(this); return found;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  addEventListener(name, listener) { (this.listeners[name] ??= []).push(listener); }
  fire(name) { for (const listener of this.listeners[name] || []) listener({target: this, currentTarget: this, preventDefault() {}}); }
  click() { if (!this.disabled) this.fire('click'); }
  focus() { this.document.activeElement = this; }
  scrollIntoView(options) { this.scrollOptions = options; }
}

function setup() {
  const document = {createElement(tag) { return new Node(tag, this); }, createTextNode(text) { return new Node('#text', this, String(text)); }, getElementById(id) { return this.body.querySelector('#' + id); }};
  document.body = document.createElement('body');
  const calls = [], rendered = [];
  const context = vm.createContext({homeBrief:'',science34:false,
    document, URL, URLSearchParams, structuredClone, console, QUESTION_PLAN: plan, DATA: {units: [], types: [], tracks: []}, TYPES: {},
    newDocumentId: () => 'synthetic-scope-race', isNonSchoolTrack: () => false, save() {}, renderChrome() {},
    toLatinDigits: value => String(value).replace(/[٠-٩]/g, digit => '٠١٢٣٤٥٦٧٨٩'.indexOf(digit)),
    fetch: async url => ({ok: true, json: async () => ({intent: parseTeacherIntent(new URL(url, 'https://fixture.invalid').searchParams.get('q'))})}),
    api: async (url, body) => { calls.push({url, body: plain(body)}); return {ok: true, data: {items: [], availableCount: 0, gapAr: 'ستفتح المسودة للمراجعة لإكمال العجز'}}; },
    applyTotalPoints(value) { context.S.print.total = value; }, hasAuthoredPoints: item => item.pointsExplicit === true,
    showProviderRecovery(_element, message) { throw new Error('Unexpected network failure: ' + message); },
  });
  for (const name of ['AR', 'STAGES', 'SUBJECTS', 'KINDS', 'WIZ_SUBJ_AR', 'WIZ_GRADE_AR', 'PROMPT_GRADE_MAP', 'PROMPT_SUBJECT_MAP', 'promptIntentSequence', 'availCache', 'availInFlight']) {
    assert.ok(variables.has(name), name); vm.runInContext('var ' + name + ' = ' + variables.get(name) + ';', context);
  }
  Object.assign(context,{draftOwner:'synthetic',draftOperationSequence:0});
  context.signedIn=false;
  const needed = ['annualCentralPanel','mixedBankScopeAR5','weightOf','nPointsAr','independentPlan', ...['assessmentScopeSnapshot', 'authoredFormsReviewSnapshot', 'examLanguage', 'examDifficultyMix', 'captureDraftState', 'beginDraftOperation', 'draftOperationCurrent', 'checkDraftOperation', 'draftCommitFingerprint', 'newDraftOperationId', 'includedItems', 'computeContentVersionId', 'fnv1aHex', 'copyQuestionData', 'round2', 'openManualQuestionReview'],'add', 'h', '$', 'ar', 'nQuestions', 'fresh', 'round2', 'normalizeArDigits', 'normWizardPromptAr', 'parseArWordNumWiz', 'enrichWizardIntent', 'applyGradeIdToState', 'unitsFor', 'resolvePromptUnitScope', 'applyPromptIntent', 'termLabel', 'stageObj', 'gradeId', 'gradeLabel', 'subjectObj', 'subjectLabel', 'kindObj', 'examKindTitle', 'defaultTitle', 'groupsOf', 'countOf', 'activeTypes', 'total', 'applyAutoQuestionPlan', 'showInlineStatus', 'missingBankScope', 'availScopeKey', 'getKnownAvailable', 'checkBankAvailability', 'openBankScopeSummary', 'openManualQuestionReview', 'assembleFromBank', 'go', 'lead'];
  vm.runInContext(needed.map(name => { assert.ok(functions.has(name), name); return functions.get(name); }).join('\n'), context);
  context.S = context.fresh();
  context.icon = context.tile = context.kindMiniPreview = () => context.h('span', {'aria-hidden': 'true'});
  context.VIEWS = vm.runInContext('(' + variables.get('VIEWS') + ')', context);
  context.rerender = () => {
    rendered.push({phase: context.S.phase, step: context.S.step});
    document.body.textContent = '';
    document.body.appendChild(context.S.phase === 1 && context.S.step === 'kind' ? context.VIEWS.kind() : context.h('textarea', {id: 'cw-raw'}));
  };
  context.rerender();
  return {context, document, calls, rendered};
}
async function prepare(fixture, prompt) {
  const {context: c} = fixture;
  await c.applyPromptIntent(prompt, c.$('cw-prompt-status'), c.$('cw-prompt-parsed'));
  await tick();
}
function deferSearch(fixture) {
  const requests = [];
  fixture.context.fetch = url => new Promise(resolve => {
    const query = new URL(url, 'https://fixture.invalid').searchParams.get('q');
    requests.push({query, release() { resolve({ok: true, json: async () => ({intent: parseTeacherIntent(query)})}); }});
  });
  return requests;
}
function change(fixture, id, value) {
  const control = fixture.context.$(id);
  assert.ok(control, 'Missing real summary control ' + id);
  control.value = String(value); control.fire('change');
}
const checks = [];
async function check(id, name, run) {
  try { const detail = await run(); checks.push({id, name, status: 'pass', detail}); console.log('PASS ' + id + ' ' + name); }
  catch (error) { checks.push({id, name, status: 'fail', error: error.stack || String(error)}); console.error('FAIL ' + id + ' ' + error.message); }
}

await check('SCOPE-COUNT', 'Fix negative counts in the summary without dismissing unrelated warnings', async () => {
  const f=setup(),c=f.context;
  await prepare(f,'رياضيات سادس ف١ -٥ أسئلة');
  assert.equal(c.S.promptConflict.field,'questionCount');assert.equal(c.$('cw-ed-count').value,'');
  change(f,'cw-ed-count',61);await tick();assert.equal(c.$('cw-ed-count').value,'');assert.equal(c.S.promptConflict.field,'questionCount');
  change(f,'cw-ed-count',5);await tick();
  assert.equal(c.total(),5);assert.equal(c.S.promptConflict,null);
  await prepare(f,'رياضيات وعلوم سادس ف١ ٥ أسئلة');
  assert.equal(c.S.promptConflict.field,'subject');
  change(f,'cw-ed-count',6);await tick();
  assert.equal(c.total(),6);assert.equal(c.S.promptConflict.field,'subject');
  await prepare(f,'رياضيات سادس ف١ -٥ أسئلة');
  const original=c.fetch;
  c.fetch=async url=>({ok:true,json:async()=>({intent:{...(await (await original(url)).json()).intent,conflict:{field:'grade',questionAr:'حدّد الصف',values:[]}}})});
  change(f,'cw-ed-count',7);await tick();
  assert.equal(c.total(),7);assert.equal(c.S.promptConflict.field,'grade');
  return {correctedCount:5,unrelatedWarningPreserved:true};
});

await check('SCOPE-FAST', 'Fast assembly uses the count confirmed in the summary', async () => {
  const f=setup(),c=f.context;
  await prepare(f,'رياضيات سادس ف١ ٦ أسئلة طبعة ١٤٤٧');
  change(f,'cw-ed-count',7);await tick();
  const calls=f.calls.length;
  c.$('cw-fast-bank').click();await tick();
  assert.equal(f.calls.length,calls+1);assert.equal(f.calls.at(-1).body.count,7);
  return {requested:f.calls.at(-1).body.count};
});

await check('SCOPE-RACE-01', 'Rapid semester, edition and count edits survive reversed search responses', async () => {
  const f = setup(), c = f.context;
  await prepare(f, 'رياضيات سادس ٢٠ سؤال');
  assert.equal(c.S.term, 0); assert.equal(c.S.edition, '');
  const pending = deferSearch(f);
  change(f, 'cw-ed-semester', 1); change(f, 'cw-ed-edition', 1447); change(f, 'cw-ed-count', 10);
  assert.equal(pending.length, 3);
  assert.match(pending[1].query, /ف1/); assert.match(pending[2].query, /ف1.*1447.*10 سؤال/);
  assert.equal(c.$('cw-prompt-bank-now').disabled, true);
  c.$('cw-fast-bank').click(); assert.equal(f.calls.length, 0, 'Pending edits must not assemble the old scope');
  change(f, 'cw-ed-points', 35); change(f, 'cw-ed-forms', 4); change(f, 'cw-ed-key', 'none');
  pending[2].release(); await tick();
  assert.equal(c.S.term, 1); assert.equal(c.S.edition, '1447'); assert.equal(c.total(), 10);
  assert.equal(c.S.print.total, 35); assert.equal(c.S.print.forms, 4); assert.equal(c.S.print.keyStyle, 'none');
  const accepted = JSON.stringify(plain(c.S));
  pending[1].release(); await tick(); pending[0].release(); await tick();
  assert.equal(JSON.stringify(plain(c.S)), accepted, 'Older responses must not overwrite the accepted state');
  assert.equal(c.$('cw-ed-semester').value, '1'); assert.equal(c.$('cw-ed-edition').value, '1447'); assert.equal(c.$('cw-ed-count').value, '10');
  assert.equal(c.$('cw-prompt-parsed').getAttribute('aria-busy'), 'false'); assert.equal(c.$('cw-prompt-bank-now').disabled, false);
  assert.deepEqual(f.calls.map(call => [call.body.gradeId, call.body.subject, call.body.semester, call.body.edition, call.body.count]), [['p6', 'math', 1, '1447', 10]]);
  return {responseOrder: [3, 2, 1], semester: c.S.term, edition: c.S.edition, count: c.total(), points: c.S.print.total, forms: c.S.print.forms};
});

await check('SCOPE-RACE-02', 'Explicitly cleared scope fields are not restored from the earlier prompt', async () => {
  const f = setup(), c = f.context;
  await prepare(f, 'رياضيات سادس ف١ ٢٠ سؤال طبعة ١٤٤٧');
  const beforeCalls = f.calls.length, pending = deferSearch(f);
  change(f, 'cw-ed-semester', 0); change(f, 'cw-ed-subject', ''); change(f, 'cw-ed-grade', ''); change(f, 'cw-ed-edition', '');
  pending[3].release(); await tick();
  for (const index of [0, 2, 1]) { pending[index].release(); await tick(); }
  assert.equal(c.S.term, 0); assert.equal(c.S.subject, ''); assert.equal(c.gradeId(), ''); assert.equal(c.S.edition, '');
  assert.equal(c.S.print.term, ''); assert.equal(c.S.print.subject, ''); assert.equal(c.S.print.grade, '');
  assert.equal(f.calls.length, beforeCalls, 'Clearing scope must not trigger a broadened bank check');
  assert.deepEqual(plain(c.missingBankScope()), ['الصف', 'المادة', 'الفصل الدراسي', 'طبعة مرجع الأسئلة']);
  return {cleared: plain(c.missingBankScope()), extraBankRequests: 0};
});

await check('SCOPE-RACE-03', 'Fast bank opens and focuses scope controls without default curriculum or assembly', async () => {
  const f = setup(), c = f.context;
  c.$('cw-fast-bank').click(); await tick();
  assert.equal(c.$('cw-prompt-parsed').hidden, false);
  assert.equal(f.document.activeElement.id, 'cw-ed-grade');
  assert.equal(c.gradeId(), ''); assert.equal(c.S.subject, ''); assert.equal(c.S.term, 0); assert.equal(c.S.edition, '');
  assert.equal(f.calls.length, 0); assert.match(c.$('cw-prompt-status').textContent, /أكمل.*ملخص الطلب/);
  change(f, 'cw-ed-grade', 'p6'); change(f, 'cw-ed-subject', 'math'); change(f, 'cw-ed-semester', 1); change(f, 'cw-ed-edition', 1447);
  await tick();
  assert.equal(c.gradeId(), 'p6'); assert.equal(c.S.subject, 'math'); assert.equal(c.S.term, 1); assert.equal(c.S.edition, '1447');
  assert.equal(c.S.phase, 1); assert.equal(c.S.items.length, 0);
  assert.equal(f.calls.length, 1, 'Only the availability request may run before explicit assembly');
  assert.equal(f.calls[0].body.forms, 1);
  return {focused: 'cw-ed-grade', defaultScope: false, availabilityOnlyAfterComplete: true};
});

await check('SCOPE-RACE-04', 'Zero coverage offers a working manual editor without widening or losing the draft', async () => {
  const f = setup(), c = f.context;
  await prepare(f, 'رياضيات سادس ف١ ١٠ أسئلة طبعة ١٤٤٧');
  c.S.items = [{id: 'existing-question', type: 'short_answer', stem: 'سؤال اصطناعي محفوظ', answerKey: 'إجابة محفوظة', points: 2, pointsExplicit: true}];
  c.S.raw = 'نص المعلم محفوظ'; c.S.units = ['selected-unit']; c.S.sourceText = 'مرجع المعلم المحلي';
  const preserved = plain({scope: c.availScopeKey(), items: c.S.items, raw: c.S.raw, sourceText: c.S.sourceText});
  const status = c.$('cw-prompt-status');
  await c.assembleFromBank(null, status, {count: 10});
  assert.equal(c.S.phase, 1, 'No promise of automatic navigation when zero questions were added');
  assert.doesNotMatch(status.textContent, /ستفتح المسودة/); assert.match(status.textContent, /لم تُضف أسئلة/);
  assert.deepEqual(f.calls.at(-1).body.unitIds, ['selected-unit']); assert.equal(f.calls.at(-1).body.semester, 1); assert.equal(f.calls.at(-1).body.edition, '1447');
  c.$('cw-bank-empty-manual').click();
  assert.equal(c.S.phase, 2); assert.equal(f.document.activeElement.id, 'cw-raw');
  assert.deepEqual(plain({scope: c.availScopeKey(), items: c.S.items, raw: c.S.raw, sourceText: c.S.sourceText}), preserved);
  return {manualEditorOpened: true, preservedQuestions: c.S.items.length, scope: c.availScopeKey(), widened: false};
});

await check('SCOPE-RACE-05', 'An unresolved requested unit opens unit selection without assembling all units', async () => {
  const f = setup(), c = f.context;
  Object.assign(c.S, {kind: 'test', stage: 'primary', grade: 6, subject: 'math', term: 1, edition: '1447', scopeNeedsSelection: true, units: []});
  await c.openBankScopeSummary({count: 10});
  assert.equal(c.S.phase, 1); assert.equal(c.S.step, 'units'); assert.equal(c.S.scopeNeedsSelection, true);
  assert.equal(f.calls.length, 0); assert.deepEqual(plain(c.S.units), []);
  return {step: c.S.step, bankRequests: 0, unresolvedScopePreserved: true};
});

const result = {generatedAt: new Date().toISOString(), source: {path: sourcePath, sha256: createHash('sha256').update(source).digest('hex')}, checks, passed: checks.filter(check => check.status === 'pass').length, failed: checks.filter(check => check.status === 'fail').length, boundaries: ['Exact source functions and DOM change/click listeners with in-memory search/API fixtures.', 'No network, browser, live provider, or PDF acceptance is claimed.']};
const output = path.resolve(process.argv[2] || path.join(project, '../evidence/audit-repair/documents/quick-scope-race.json'));
await fs.mkdir(path.dirname(output), {recursive: true}); await fs.writeFile(output, JSON.stringify(result, null, 2) + '\n');
console.log(`${result.passed}/${checks.length} passed; receipt: ${output}`);
if (result.failed) process.exitCode = 1;
