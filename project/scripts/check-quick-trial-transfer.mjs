// Execute real client result/reset callbacks and real learning functions with a
// controlled storage bridge. --built reads routed, compiled private assets from
// an isolated D1 fixture. Neither mode claims hosted sign-in or browser QA.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {webcrypto, createHash} from 'node:crypto';
import {untimedAssessmentNames} from './untimed-assessment-checks.mjs';
import {parse} from 'acorn';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {files} from '../cloudflare/published81/modules/pdf-assets.js';
import {files as outcomeFiles} from '../cloudflare/published81/modules/outcome-assets.js';
import {patchQuickTrialProgression, patchLearningProgression} from '../cloudflare/published81/answer-progression.mjs';
import {patchLearningAssistance, patchSkillPlanAssistance} from '../cloudflare/published81/assistance-provenance.mjs';
import {patchConnectedLearningProvenance} from '../cloudflare/published81/connected-learning-provenance.mjs';
import {patchSkillPlanActivity} from '../cloudflare/published81/skill-activity.mjs';
import {review81Statements} from './generate-review81-schema.mjs';

const root = path.resolve(import.meta.dirname, '..'), built = process.argv.includes('--built');
const output = path.resolve(process.argv.find((v, i) => i > 1 && !v.startsWith('--')) || '.sites-runtime/quick-trial-transfer.json');
const checks = [], observations = [], limits = ['Controlled execution of application handlers and local storage; not a real browser, real identity, or mobile-device acceptance.', 'The transfer is personal practice only and never calls the classroom submission API.', 'Local result skill and activity links keep the current tab to carry its session receipt; manually opening a new tab without an opener does not inherit sessionStorage.'];
const baselineClient = patchQuickTrialProgression(files['/easy-client.js'].body);
const baselineOutcome = outcomeFiles['/easy-outcome.js'].body;
const baselineLearning = patchConnectedLearningProvenance(patchLearningAssistance(patchLearningProgression(await fs.readFile(path.join(root, 'static-snapshot/assets/learning.js'), 'utf8'))));
const stateStoreSource = await fs.readFile(path.join(root, 'static-snapshot/assets/state-store.js'), 'utf8');
let client, learning, plan, outcome, runtime, workerHash;
const planSource = patchSkillPlanAssistance(patchSkillPlanActivity(await fs.readFile(path.join(root, 'static-snapshot/assets/improvement.js'), 'utf8')));
const patchBundle = await build({entryPoints: [path.join(root, 'cloudflare/published81/quick-trial-learning-transfer.mjs')], bundle: true, minify: true, format: 'esm', write: false});
const patches = await import('data:text/javascript;base64,' + Buffer.from(patchBundle.outputFiles[0].text).toString('base64'));

function walk(node, fn) { if (!node || typeof node !== 'object') return; fn(node); for (const value of Object.values(node)) if (Array.isArray(value)) value.forEach(item => walk(item, fn)); else if (value && typeof value === 'object') walk(value, fn); }
const trees = new Map();
function tree(code) { if (!trees.has(code)) trees.set(code, parse(code, {ecmaVersion: 'latest'})); return trees.get(code); }
function declaration(code, name) {
  let found;
  walk(tree(code), n => { if (n.type === 'FunctionDeclaration' && n.id?.name === name) found = code.slice(n.start, n.end); else if (n.type === 'VariableDeclarator' && n.id?.name === name) found = 'var ' + name + '=' + code.slice(n.init.start, n.init.end) + ';'; });
  assert(found, 'Missing application declaration: ' + name); return found;
}
const store = () => {
  const data = new Map(); let failWrites = false;
  return {data, getItem: key => data.get(key) ?? null, setItem(key, value) { if (failWrites) throw Error('storage unavailable'); data.set(key, String(value)); }, removeItem: key => data.delete(key), setFailure: value => { failWrites = value; }};
};
const json = value => JSON.parse(JSON.stringify(value));
const scopeA = 'a'.repeat(32), scopeB = 'b'.repeat(32), id1 = '1'.repeat(32), id2 = '2'.repeat(32);
const questions = [
  {id: 'q1', evidenceId: 'source-q1', grade: 'g3', subject: 'math', skillId: 'skill-a', skill: 'جمع', group: 'الأعداد', question: '٢ + ٣', options: ['٤', '٥', '٦', '٧'], correct: 1},
  {id: 'q2', evidenceId: 'source-q2', grade: 'g3', subject: 'math', skillId: 'skill-b', skill: 'طرح', group: 'الأعداد', question: '٩ - ٣', options: ['٤', '٥', '٦', '٧'], correct: 2},
  {id: 'q1-alias', evidenceId: 'source-q1', grade: 'g3', subject: 'math', skillId: 'skill-a', skill: 'جمع', group: 'الأعداد', question: 'ثلاثة واثنان', options: ['٥', '٦', '٧', '٨'], correct: 0, reassessment: true},
  {id: 'q1-fresh', evidenceId: 'source-q1-fresh', grade: 'g3', subject: 'math', skillId: 'skill-a', skill: 'جمع', group: 'الأعداد', question: '٨ + ٦', options: ['١٢', '١٣', '١٤', '١٥'], correct: 2, reassessment: true},
  {id: 'other-path', evidenceId: 'source-other', grade: 'g9', subject: 'reading', skillId: 'other-skill', skill: 'قراءة', group: 'القراءة', question: 'فكرة', options: ['أ', 'ب', 'ج', 'د'], correct: 0},
];
function sender(code, storage, {scope = scopeA, receipt = id1, time = Date.now() - 1000, repeated = false, legacy = false, review = true} = {}) {
  const nodes = new Map(), rendered = [], events = [], listeners = new Map(), rootNode = {classList: {add() {}}, innerHTML: '', querySelector(selector) { if (!nodes.has(selector)) nodes.set(selector, {innerHTML: '', onclick: null, focus() {}}); return nodes.get(selector); }, scrollIntoView() {}};
  const draft = {requestId: 'request-a', grade: 'g3', subject: 'math', ids: ['q1', 'q2'], title: 'تجربة'};
  const context = {console, sessionStorage: storage, crypto: webcrypto, document: {querySelector: () => rootNode}, Event: class {constructor(type) { this.type = type; }}, CustomEvent: class {constructor(type, init) { this.type = type; this.detail = init?.detail; }}, confirm: () => true, setTimeout, clearTimeout, URL, URLSearchParams, AbortController, location: {href: 'https://test.local/create-test', pathname: '/create-test', search: ''}};
  context.window = context; context.dispatchEvent = event => { events.push(event.type); for (const fn of listeners.get(event.type) || []) fn(event); }; context.addEventListener = (name, fn) => { listeners.set(name, [...(listeners.get(name) || []), fn]); };
  if (review) context.NafsReviewContext = {scope, isCurrent: () => true};
  context.NafsOutcome = {render: (container, result) => { rendered.push(result); }};
  context.scrollTo = () => {};
  const suffix = `};window.quickTrialTest={render:renderInteractive,setup(value){draft=value.draft;selected=value.questions;passages={};trialIdentity='';},state:()=>({trialReceiptId:typeof trialReceiptId==='undefined'?null:trialReceiptId,trialCompletedAt:typeof trialCompletedAt==='undefined'?null:trialCompletedAt,trialRepeated:typeof trialRepeated==='undefined'?null:trialRepeated,trialChecked,trialAnswers,trialIdentity}),overrideRender(fn){renderInteractive=fn;},complete(answers){trialAnswers=answers;trialChecked=true;${code.includes('trialCompletedAt') ? 'trialCompletedAt=Date.now();' : ''}},queue:typeof queueQuickTrialResult==='undefined'?null:queueQuickTrialResult};`;
  assert.equal(code.split('};start();').length, 2);
  vm.runInNewContext(code.replace('};start();', suffix), context, {filename: 'actual-quick-test-client.js'});
  storage.setItem('nafs-local-attempt-v2', JSON.stringify({identity: JSON.stringify([draft.requestId, draft.ids]), answers: {q1: 0, q2: 2}, submitted: true, index: 1, ...(legacy ? {} : {receiptId: receipt, completedAt: time, repeated})}));
  context.quickTrialTest.setup({draft, questions: questions.slice(0, 2)});
  context.quickTrialTest.render();
  return {context, rootNode, nodes, rendered, events, draft};
}
function receiver(code, storage, {scope = scopeA, initial, review = true} = {}) {
  const saved = [], warnings = [], events = [], listeners = new Map(), durableStorage = store(), saveState = {fail: false, gate: null};
  const window = {addEventListener(name, fn) { listeners.set(name, [...(listeners.get(name) || []), fn]); }, dispatchEvent(event) { events.push(event.type); for (const fn of listeners.get(event.type) || []) fn(event); }};
  if (review) window.NafsReviewContext = {scope, isCurrent: () => true};
  else window.nafsSession = {authenticated: false, scope: 'guest', isCurrent: () => true};
  const c = vm.createContext({Date, Math, Set, Map, JSON, Promise, window, sessionStorage: storage, bank: {questions}, learn: null, learningBaseline: null, KEY: 'fixture-learning-state',
    view: 'practice', practiceScreen: 'setup',
    localStorage: {getItem: durableStorage.getItem, setItem(key, value) { if (saveState.fail) throw Error('storage unavailable'); durableStorage.setItem(key, value); }},
    navigator: {locks: {async request(key, options, commit) { if (saveState.gate) await saveState.gate(); return commit(); }}}, setTimeout, clearTimeout, AbortController,
    Event: class {constructor(type) { this.type = type; }}, updateCounts: () => saved.push(json(c.learn)),
    gradeIds: ['g3', 'g6', 'g9'], subjectNames: {math: 'رياضيات', reading: 'قراءة', science: 'علوم'}, labels: {practice: 'تدريب', test: 'اختبار', diagnostic: 'قياس', review: 'مراجعة'},
    toast: message => warnings.push(message)});
  for (const name of ['initial', 'questionById', 'safeText', 'copyLearning', 'validateLearning', 'reserveExposure', 'reserveAssistance', 'save', 'answerKey', 'sessionKey', 'mergeRows', 'mergeLearning']) vm.runInContext(declaration(code, name), c);
  for (const name of untimedAssessmentNames(code)) vm.runInContext(declaration(code, name), c);
  if (built && code === learning) {
    for (const name of ['timedPracticeMinutes', 'timedPracticeClock', 'timedPracticeTimer', 'timedDeadline', 'normalizeTimedPractice', 'timedPracticeNow', 'timedRoundIsVisible', 'settleTimedPractice', 'timedPracticeText', 'observeTimedPractice']) {
      vm.runInContext(declaration(code, name), c);
    }
    for (const name of ['sectionedSubjects','sectionedMinutes','sectionedRoundIndex','normalizeSectionedPractice','mergeSectionedPractice','sameSectionedRound','conflictingSectionedWrite','restoreSectionedViewAfterCommit','mergeSectionedRound','restoreSectionedPractice']) {
      vm.runInContext(declaration(code, name), c);
    }
  }
  if (code.includes('function importQuickTrialResults')) {
    for (const name of ['quickTrialTransferScope', 'quickTrialInboxKey', 'readQuickTrialInbox', 'writeQuickTrialInbox', 'quickTrialImport', 'quickTrialImportQueued', 'quickTrialRefresh', 'validQuickTrial', 'importQuickTrialResults']) vm.runInContext(declaration(code, name), c);
    walk(tree(code), n => { if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && n.callee.object.name === 'window' && n.callee.property.name === 'addEventListener' && ['nafs-quick-trial-ready', 'pageshow', 'nafs-review-verified'].includes(n.arguments[0]?.value)) vm.runInContext(code.slice(n.start, n.end), c); });
  }
  c.learn = initial ? c.validateLearning(json(initial)) : c.initial(); c.learningBaseline = c.copyLearning(c.learn);
  if (initial) durableStorage.setItem(c.KEY, JSON.stringify(c.learn));
  vm.runInContext(stateStoreSource, c); vm.runInContext(declaration(code, 'learningStore'), c);
  const p = {window: {}, document: undefined}; vm.runInNewContext(plan, p);
  return {c, saved, warnings, events, saveState, durableStorage, core: p.window.NafsImprovementCore, plan: () => p.window.NafsImprovementCore.plan(c.bank, [], c.learn, 'g3', 'math', 'q1'), reload() { c.learn = c.validateLearning(JSON.parse(durableStorage.getItem(c.KEY) || JSON.stringify(c.learn))); c.learningBaseline = c.copyLearning(c.learn); }};
}
function inbox(storage, scope = 'review-' + scopeA) { return JSON.parse(storage.getItem('nafs-quick-trial-handoff-v1:' + scope) || '{"rows":[]}').rows; }
function setInbox(storage, rows, scope = 'review-' + scopeA) { storage.setItem('nafs-quick-trial-handoff-v1:' + scope, JSON.stringify({version: 1, scope, rows})); }
async function renderedOutcome(code, scope) {
  const target = {innerHTML: ''}, host = {isConnected: true, innerHTML: '', querySelector: selector => selector === '[data-outcome-recommendations]' ? target : null, querySelectorAll: () => []};
  const c = {window: {}, AbortSignal: {timeout: () => undefined}, fetch: async route => {
    assert.equal(route, '/easy-plan-resource-index.json');
    return {ok: true, json: async () => ({questions, units: [{id: 'unit-q1', title: 'جمع', grade: 'g3', subject: 'math', questionIds: ['q1'], modes: ['quiz']}]})};
  }};
  vm.runInNewContext(code, c);
  const model = await c.window.NafsOutcome.render(host, {questions: questions.slice(0, 2), answers: {q1: 0, q2: 2}, grade: 'g3', subject: 'math', ...(scope === undefined ? {} : {scope})});
  assert.equal(model.correct, 1); assert.equal(model.total, 2);
  const actions = [...target.innerHTML.matchAll(/<a\b([^>]*)>([^<]*)<\/a>/g)].map(match => ({attrs: match[1], label: match[2]}));
  assert.equal(actions.length, 2, 'render must contain both the main skill action and the activity action');
  return {host, target, actions};
}

try {
  if (built) {
    const assets = path.join(root, 'dist/client'), worker = await fs.readFile(path.join(root, 'dist/server/index.js'), 'utf8');
    workerHash = createHash('sha256').update(worker).digest('hex');
    runtime = new Miniflare({cf: false, telemetry: {enabled: false}, modules: true, script: worker, compatibilityDate: '2026-05-22', d1Databases: {DB: 'quick-trial-local'}, bindings: {NAFS_REVIEW81_PRIVATE: '1', REVIEW81_OWNER_EMAIL: 'owner@example.test'}, serviceBindings: {ASSETS: async request => { let name = decodeURIComponent(new URL(request.url).pathname); if (name.endsWith('/')) name += 'index.html'; if (!path.extname(name)) name += '.html'; const file = path.resolve(assets, '.' + name); if (!file.startsWith(assets + path.sep)) return new Response('', {status: 404}); try { return new Response(await fs.readFile(file), {headers: {'Content-Type': name.endsWith('.html') ? 'text/html; charset=utf-8' : name.endsWith('.js') ? 'text/javascript; charset=utf-8' : name.endsWith('.json') ? 'application/json' : 'application/octet-stream'}}); } catch { return new Response('', {status: 404}); } }}});
    const db = await runtime.getD1Database('DB'); for (const sql of (await review81Statements({includeSeeds: true})).statements) await db.prepare(sql).run();
    async function get(route) { const response = await runtime.dispatchFetch('https://quick-trial.test' + route, {headers: {'oai-authenticated-user-id': 'quick-trial-fixture', 'oai-authenticated-user-email': 'owner@example.test'}}); assert.equal(response.status, 200, route); return response.text(); }
    [client, learning, plan, outcome] = await Promise.all(['/easy-client.js', '/easy-learning.js', '/easy-improvement.js', '/easy-outcome.js'].map(get));
    const [quickPage, planPage] = await Promise.all(['/create-test', '/'].map(get));
    const quickScope = quickPage.match(/<meta name="nafs-review-scope" content="([a-f0-9]{32})"/), planScope = planPage.match(/<meta name="nafs-review-scope" content="([a-f0-9]{32})"/);
    assert(quickScope && planScope, 'both routed pages must contain the verified review scope'); assert.equal(quickScope[1], planScope[1]);
    const quickNative = quickPage.indexOf('/review81-native.js'), planNative = planPage.indexOf('/review81-native.js');
    assert(quickNative >= 0 && quickPage.indexOf('/easy-client.js') > quickNative, 'private storage scope loads before the quick-test client');
    assert(planNative >= 0 && planPage.indexOf('/easy-learning.js') > planNative, 'private storage scope loads before learning');
    checks.push('Isolated built HTML serves the quick-test page and learning page with the same verified review scope, with the private storage bridge before their application scripts.');
  } else {
    client = patches.patchQuickTrialTransferClient(baselineClient);
    learning = patches.patchQuickTrialTransferLearning(baselineLearning); plan = planSource; outcome = patches.patchQuickTrialTransferOutcome(baselineOutcome);
  }
  [client, learning, plan, outcome].forEach(tree);
  // Verify the symptom against the old real result-rendering callback.
  {
    const storage = store(), original = sender(baselineClient, storage), target = receiver(baselineLearning, storage);
    assert.equal(original.rendered.length, 1); assert.equal(original.rendered[0].scope, 'local');
    assert.equal(inbox(storage).length, 0); assert.equal(target.plan().evidence.measured, 0); assert.equal(target.plan().evidence.label, 'لم تُقَس بعد');
    observations.push('Before the patch, a completed quick-test result is visible but no transfer is stored and the actual skill plan reports لم تُقَس بعد.');
  }
  {
    const previous = await renderedOutcome(baselineOutcome, 'local');
    assert(previous.actions.every(action => /target="_blank"/.test(action.attrs) && /rel="noopener"/.test(action.attrs))); assert(previous.target.innerHTML.includes('التدريب يفتح في تبويب آخر'));
    observations.push('The original local-result primary skill and activity actions opened a new noopener tab; that navigation cannot carry the current tab’s result receipt.');
    for (const scope of ['local', undefined]) {
      const local = await renderedOutcome(outcome, scope);
      assert(local.actions.every(action => /target="_self"/.test(action.attrs) && !/target="_blank"/.test(action.attrs)));
      assert(local.actions[0].attrs.includes('/#improvement/g3/math/q1')); assert(local.target.innerHTML.includes('التدريب يفتح في هذا التبويب')); assert(!local.target.innerHTML.includes('التدريب يفتح في تبويب آخر'));
      assert(local.host.innerHTML.includes('لا تُرسل إلى المعلم'));
    }
    const shared = await renderedOutcome(outcome, 'shared'); assert(shared.actions.every(action => /target="_blank"/.test(action.attrs) && /rel="noopener"/.test(action.attrs))); assert(shared.target.innerHTML.includes('التدريب يفتح في تبويب آخر')); assert(shared.host.innerHTML.includes('حُفظت هذه الدرجة لدى المعلم'));
    checks.push('The actual local outcome renderer keeps both the primary skill action and activity action in the current tab and says so; the shared classroom renderer retains its existing new-tab targets, noopener and saved-teacher-result wording.');
  }
  {
    const storage = store(), source = sender(client, storage), target = receiver(learning, storage);
    assert.equal(inbox(storage).length, 1); assert(source.rootNode.innerHTML.includes('التدريب شخصي ولا يُرسل إلى المعلم')); assert(source.rootNode.innerHTML.includes('في هذا التبويب'));
    const untouched = {grade: 'g9', subject: 'reading', mode: 'practice', ids: ['other-path'], orders: {'other-path': [0, 1, 2, 3]}, responses: {}, hints: {}, index: 0, started: Date.now() - 10000, finished: false};
    target.c.learn.active = json(untouched); target.c.learn.answers['other-path'] = [{correct: true, assisted: false, time: Date.now() - 10000}];
    assert.equal(await target.c.importQuickTrialResults(), true);
    assert.equal(target.c.learn.sessions.length, 1); assert.equal(target.c.learn.sessions[0].score, 1); assert.equal(target.c.learn.sessions[0].total, 2);
    assert.equal(target.c.learn.answers.q1[0].correct, false); assert.equal(target.c.learn.answers.q1[0].assisted, false); assert.equal(target.c.learn.answers.q2[0].assisted, false);
    assert.deepEqual(json(target.c.learn.active), untouched); assert.equal(target.c.learn.answers['other-path'].length, 1);
    assert(target.c.learn.exposed.q1); assert(target.c.learn.exposed.q2); assert(target.c.learn.assistance['q1-alias']);
    assert.equal(target.plan().evidence.status, 'review'); assert.equal(target.plan().evidence.wrong, 1); assert.deepEqual(Array.from(target.plan().reassessmentIds), ['q1-fresh']);
    assert.equal(inbox(storage)[0].delivered, true);
    source.context.quickTrialTest.render(); await target.c.importQuickTrialResults(); target.reload(); await target.c.importQuickTrialResults();
    assert.equal(target.c.learn.sessions.length, 1); assert.equal(target.c.learn.answers.q1.length, 1); assert.equal(target.c.learn.sessions[0].roundId, id1);
    checks.push('A submitted local test reaches the matching skill plan, records the actual score once, excludes exposed and semantic-equivalent questions from fresh reassessment, and preserves another active path.');
    const oldPlan = target.plan(); assert.equal(oldPlan.evidence.status, 'review');
    const beforeReset = source.context.quickTrialTest.state(); let resetRenders = 0;
    source.context.quickTrialTest.overrideRender(() => { resetRenders++; }); source.nodes.get('[data-trial-reset]').onclick();
    const resetState = source.context.quickTrialTest.state(); assert.equal(resetState.trialRepeated, true); assert.equal(resetState.trialChecked, false); assert.notEqual(resetState.trialReceiptId, beforeReset.trialReceiptId); assert.equal(resetRenders, 1);
    source.context.quickTrialTest.complete({q1: 1, q2: 2}); assert.equal(source.context.quickTrialTest.queue(), true); await target.c.importQuickTrialResults(); target.reload();
    assert.equal(target.c.learn.sessions.length, 2); assert.equal(target.c.learn.answers.q1.at(-1).correct, true); assert.equal(target.c.learn.answers.q1.at(-1).assisted, true); assert.equal(target.c.learn.sessions.at(-1).assisted, 2);
    assert.equal(target.plan().evidence.status, 'independent'); assert.equal(target.plan().evidence.correct, 0);
    checks.push('Reload/back-style re-render does not duplicate an attempt; the real reset callback starts a new receipt and a retry after feedback is marked assisted, not independent improvement.');
  }
  {
    const storage = store(), time = Date.now() - 100000; sender(client, storage, {time}); const target = receiver(learning, storage);
    target.c.learn.answers.q1 = Array.from({length: 5}, (_, i) => ({correct: true, assisted: false, time: time + 1000 + i}));
    const prior = json(target.c.learn.answers.q1); target.c.learn.assistance.q1 = time + 30000;
    assert.equal(await target.c.importQuickTrialResults(), true); target.reload();
    assert.deepEqual(json(target.c.learn.answers.q1), prior, 'an older pending result must not displace newer answer history');
    assert.equal(target.c.learn.sessions[0].assisted, 0, 'later assistance does not retroactively alter an earlier independent attempt');
    assert.equal(target.c.learn.assistance.q1, time); assert.equal(target.c.learn.assistance['q1-alias'], time);
    const fresh = receiver(learning, storage); const first = {...inbox(storage)[0], delivered: false}, next = {...json(first), id: id2, time: time + 100, answers: {q1: 1, q2: 2}};
    setInbox(storage, [next, first]); assert.equal(await fresh.c.importQuickTrialResults(), true); fresh.reload();
    assert.equal(fresh.c.learn.sessions[0].roundId, id1); assert.equal(fresh.c.learn.sessions[0].assisted, 0); assert.equal(fresh.c.learn.sessions[1].assisted, 2);
    const assistedStorage = store(); sender(client, assistedStorage, {time}); const assisted = receiver(learning, assistedStorage); assisted.c.reserveAssistance(['q1-alias']);
    for (const id of ['q1', 'q1-alias']) assisted.c.learn.assistance[id] = time - 100;
    await assisted.c.importQuickTrialResults(); assert.equal(assisted.c.learn.answers.q1[0].assisted, true); assert.equal(assisted.c.learn.answers.q2[0].assisted, false);
    checks.push('Delayed receipts are applied chronologically without displacing newer answers; assistance after completion does not alter earlier independent work, while earlier semantic-family feedback and earlier queued results carry forward.');
  }
  {
    const storage = store(); sender(client, storage); const target = receiver(learning, storage);
    target.saveState.fail = true; assert.equal(await target.c.importQuickTrialResults(), false); assert.equal(inbox(storage)[0].delivered, false);
    target.saveState.fail = false; assert.equal(await target.c.importQuickTrialResults(), true); assert.equal(target.c.learn.sessions.length, 1); assert.equal(target.c.learn.answers.q1.length, 1);
    checks.push('A failed durable learning write leaves the result pending; retry saves the same receipt without adding another score.');
  }
  {
    const storage = store(); sender(client, storage, {scope: scopeA}); const target = receiver(learning, storage, {scope: scopeB});
    assert.equal(await target.c.importQuickTrialResults(), true); assert.equal(target.c.learn.sessions.length, 0); assert.equal(inbox(storage)[0].delivered, false);
    const guestStorage = store(); sender(client, guestStorage, {review: false}); const accountTarget = receiver(learning, guestStorage, {review: false});
    accountTarget.c.window.nafsSession = {authenticated: true, scope: 'account-' + 'c'.repeat(64), isCurrent: () => true};
    await accountTarget.c.importQuickTrialResults(); assert.equal(accountTarget.c.learn.sessions.length, 0); assert.equal(inbox(guestStorage, 'guest').length, 1);
    const guestTarget = receiver(learning, guestStorage, {review: false}); assert.equal(await guestTarget.c.importQuickTrialResults(), true); assert.equal(guestTarget.c.learn.sessions.length, 1); assert.equal(inbox(guestStorage, 'guest')[0].delivered, true);
    const unknownTarget = receiver(learning, storage); unknownTarget.c.window.NafsReviewContext.isCurrent = () => false;
    assert.equal(await unknownTarget.c.importQuickTrialResults(), false); assert.equal(unknownTarget.c.learn.sessions.length, 0);
    checks.push('Receipts never move between review accounts, from a browser guest into an authenticated learning account, or into an unverified session.');
  }
  {
    const storage = store(); sender(client, storage); const target = receiver(learning, storage); let release;
    target.saveState.gate = () => new Promise(resolve => { release = resolve; }); const pending = target.c.importQuickTrialResults();
    target.c.window.NafsReviewContext.isCurrent = () => false; release(); assert.equal(await pending, false); assert.equal(inbox(storage)[0].delivered, false);
    assert.equal(storage.data.has('nafs-quick-trial-handoff-v1:review-' + scopeB), false);
    checks.push('Identity invalidation during an asynchronous save cannot acknowledge the old receipt under a new account.');
  }
  {
    const storage = store(), source = sender(client, storage), target = receiver(learning, storage);
    let current = false; target.c.window.NafsReviewContext.isCurrent = () => current;
    target.c.window.dispatchEvent({type: 'pageshow', persisted: true}); assert.equal(target.c.learn.sessions.length, 0); assert.equal(inbox(storage)[0].delivered, false);
    current = true; target.c.window.dispatchEvent({type: 'nafs-review-verified'}); await target.c.quickTrialImport;
    assert.equal(target.c.learn.sessions.length, 1); assert.equal(inbox(storage)[0].delivered, true); assert(target.events.includes('nafs-learning-hydrated'), 'the visible skill plan is notified after recovery imports the result');
    target.c.window.dispatchEvent({type: 'nafs-review-verified'}); await target.c.quickTrialImport; assert.equal(target.c.learn.sessions.length, 1);
    storage.removeItem('nafs-quick-trial-handoff-v1:review-' + scopeA); source.context.NafsReviewContext.isCurrent = () => false; source.context.quickTrialTest.render(); assert.equal(inbox(storage).length, 0);
    source.context.NafsReviewContext.isCurrent = () => true; source.context.dispatchEvent({type: 'nafs-review-verified'}); assert.equal(inbox(storage).length, 1); assert.equal(inbox(storage)[0].id, id1);
    checks.push('A suspended result or plan retries automatically after same-account verification, refreshes the visible plan after durable save, and does not repeat scores on later verification.');
  }
  {
    for (const mutate of [r => { r.ids.push('unknown'); r.answers.unknown = 0; }, r => { r.answers.q1 = 9; }, r => { r.grade = 'g9'; }, r => { r.ids[1] = 'q1'; }, r => { delete r.answers.q2; }]) {
      const storage = store(); sender(client, storage); const rows = inbox(storage); mutate(rows[0]); setInbox(storage, rows); const target = receiver(learning, storage);
      assert.equal(await target.c.importQuickTrialResults(), false); assert.equal(target.c.learn.sessions.length, 0); assert.equal(inbox(storage)[0].delivered, false); assert(target.warnings.length);
    }
    checks.push('Unknown or withdrawn questions, invalid choices, wrong paths, duplicates and incomplete receipts fail closed without a fabricated result or an acknowledged transfer.');
  }
  {
    const storage = store(), source = sender(client, storage, {legacy: true}); assert.equal(source.context.quickTrialTest.state().trialRepeated, true);
    const target = receiver(learning, storage); await target.c.importQuickTrialResults(); assert.equal(target.c.learn.sessions[0].assisted, 2);
    const broken = store(); broken.setFailure(true); const stable = sender(client, store()); stable.context.sessionStorage = broken; assert.equal(stable.context.quickTrialTest.queue(), false);
    const current = sender(client, store()); current.context.NafsReviewContext.isCurrent = () => false; assert.equal(current.context.quickTrialTest.queue(), false);
    checks.push('Previously submitted legacy attempts without a receipt are conservative review evidence; storage failure or unknown identity cannot claim the result was linked.');
  }
  assert.throws(() => patches.patchQuickTrialTransferClient(client), /boundary_changed/);
  assert.throws(() => patches.patchQuickTrialTransferLearning(learning), /boundary_changed/);
  assert.throws(() => patches.patchQuickTrialTransferOutcome(outcome), /boundary_changed/);
  const report = {recordedAt: new Date().toISOString(), passed: true, mode: built ? 'actual-built-routes' : 'minified-patch-module-plus-preserved-source', workerSha256: workerHash, observations, checks, limits};
  await fs.mkdir(path.dirname(output), {recursive: true}); await fs.writeFile(output, JSON.stringify(report, null, 2) + '\n'); console.log(JSON.stringify(report));
} catch (error) {
  const report = {recordedAt: new Date().toISOString(), passed: false, mode: built ? 'actual-built-routes' : 'candidate-source', observations, checks, error: String(error), limits};
  await fs.mkdir(path.dirname(output), {recursive: true}); await fs.writeFile(output, JSON.stringify(report, null, 2) + '\n'); console.error(error.stack?.replace(/data:text\/javascript;base64,[A-Za-z0-9+/=]+/g, 'minified-patch-module') || String(error)); process.exitCode = 1;
} finally { if (runtime) await runtime.dispose(); }
