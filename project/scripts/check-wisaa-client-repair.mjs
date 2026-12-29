import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {parse} from 'acorn';

const root = path.resolve(import.meta.dirname, '..');
const code = await fs.readFile(path.join(root, 'cloudflare/published81/wisaa/wisaa-client.js'), 'utf8');
const ast = parse(code, {ecmaVersion: 'latest'});
const functions = new Map();
const connectedReportLinks = [];
let reportsBlock = null;
function walk(node) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'FunctionDeclaration') functions.set(node.id.name, code.slice(node.start, node.end));
  if (node.type === 'IfStatement' && node.test.type === 'BinaryExpression' && node.test.left?.name === 'page' && node.test.right?.value === 'reports') reportsBlock = node.consequent;
  if (node.type === 'CallExpression' && node.callee.name === 'h' && node.arguments[0]?.value === 'a' && node.arguments[2] && code.slice(node.arguments[2].start, node.arguments[2].end).includes('افتح مسودة التقرير')) {
    const href = node.arguments[1]?.properties?.find(property => property.key.name === 'href')?.value;
    assert.ok(href, 'connected report anchor has a destination');
    connectedReportLinks.push(code.slice(href.start, href.end));
  }
  for (const value of Object.values(node)) if (Array.isArray(value)) value.forEach(walk); else if (value && typeof value === 'object') walk(value);
}
walk(ast);
function source(names) { return names.map(name => {assert.ok(functions.has(name), name); return functions.get(name);}).join('\n'); }
const checks = [];
async function check(name, action) {
  try { await action(); checks.push({name, passed: true}); }
  catch (error) { checks.push({name, passed: false, error: String(error.stack || error)}); }
}
const storage = new Map();
const requests = [];
function client(scopeId = 'school:alpha', teacherId = 'teacher-alpha') {
  const context = vm.createContext({crypto: webcrypto, TextEncoder, me: {scopeId, teacherId}, selectedSchool: () => scopeId,
    sessionStorage: {getItem: key => storage.get(key) || null, setItem: (key, val) => storage.set(key, val)},
    api: async (route, options) => {requests.push({route, options}); return {ok: true, data: {}};}});
  vm.runInContext('const durableOperationIds = new Map();\n' + source(['opId', 'stableOperationValue', 'operationIdFor', 'connectIntervention']), context);
  return context;
}
const input = {sourceType: 'assessment', sourceRef: 'assessment:test_one', expectedSourceVersion: 'assessment:test_one:3:2', title: 'خطة اصطناعية', supportStudents: [{name: 'PRIVATE_SENTINEL', score: 0}], cohortSummary: {counts: {enrolled: 999}}};
await check('Lost-response retries and a fresh page reuse an operation identity without storing grades', async () => {
  const c = client();
  await c.connectIntervention(input);
  const first = requests.at(-1).options.body;
  await c.connectIntervention({...input});
  assert.equal(requests.at(-1).options.body.operationId, first.operationId);
  await client().connectIntervention({title: input.title, expectedSourceVersion: input.expectedSourceVersion, sourceRef: input.sourceRef, sourceType: input.sourceType});
  assert.equal(requests.at(-1).options.body.operationId, first.operationId);
  assert.equal(Object.hasOwn(first, 'supportStudents'), false);
  assert.equal(Object.hasOwn(first, 'cohortSummary'), false);
  assert.equal(JSON.stringify([...storage]).includes('PRIVATE_SENTINEL'), false);
});
await check('A changed source version or actor gets a distinct operation identity', async () => {
  await client().connectIntervention(input);
  const id = requests.at(-1).options.body.operationId;
  await client().connectIntervention({...input, expectedSourceVersion: 'assessment:test_one:3:3'});
  assert.notEqual(requests.at(-1).options.body.operationId, id);
  await client('school:beta').connectIntervention(input);
  assert.notEqual(requests.at(-1).options.body.operationId, id);
  await client('school:alpha', 'teacher-beta').connectIntervention(input);
  assert.notEqual(requests.at(-1).options.body.operationId, id);
});
await check('An unsaved analysis cannot reach the connected-report endpoint', async () => {
  const before = requests.length;
  const response = await client().connectIntervention({sourceType: 'noor_import', sourceRef: 'noor-date'});
  assert.equal(response.ok, false); assert.equal(requests.length, before);
});

function uiContext() {
  const nodes = new Map();
  const get = id => {
    if (!nodes.has(id)) nodes.set(id, {dataset: {}, style: {}, textContent: '', attrs: {}, parentElement: {attrs: {}, setAttribute(k, v) {this.attrs[k] = v;}, removeAttribute(k) {delete this.attrs[k];}}});
    return nodes.get(id);
  };
  const context = vm.createContext({document:new EventTarget(),Event,$: get, me: {teacherId: 'synthetic'}, arNum: String, bdiCode: String,
    h: (tag, attrs, ...children) => ({tag, attrs, children}),
    show: (target, ...children) => {const node = typeof target === 'string' ? get(target) : target; node.children = children;},
    alertBox: text => ({text}), loginHref: () => '/wisaa/login', busy: () => {}});
  vm.runInContext('let lastAnalysisPayload=null, lastAnalysisReload=null, lastExcellence=[], analysisRevision=0;\n' + source(['beginAnalysisRequest', 'isCurrentAnalysisRequest', 'setAnalysisConnection', 'hydrateSchoolExecutiveCockpit']), context);
  return {context, get};
}
await check('Preview analysis offers an explicit save step and keeps bundle creation disabled', async () => {
  const {context, get} = uiContext();
  context.setAnalysisConnection({persisted: null}, async () => {});
  assert.equal(get('analytics-connect-btn').disabled, true);
  assert.ok(JSON.stringify(get('analytics-connect-out').children).includes('حفظ المصدر وتجهيز الربط'));
  context.setAnalysisConnection({interventionPayload: input});
  assert.equal(get('analytics-connect-btn').disabled, false);
});
await check('School hydration reports record completeness and preserves unknown skill metrics', async () => {
  const {context, get} = uiContext();
  context.hydrateSchoolExecutiveCockpit({schoolName: 'مدرسة اصطناعية', tamayoz: {activeMembersCount: 0, activeTeachersCount: 0, assessmentsCount: 10, avgDeltaPp: null, totalPlans: 0, remeasuredPlans: 0, approvedReports: 0, totalReports: 0, evidenceItems: 0, inReviewReports: 0, readinessScorePercent: 0, hasLiveMetrics: false, domains: []}});
  assert.equal(get('school-tamayoz-bar').style.inlineSize, '0%');
  assert.equal(get('school-heat-grid').dataset.sourceState, 'empty');
  assert.match(get('school-heat-badge').textContent, /لا قياس مرتبط/);
  assert.match(get('school-kpi-tamayoz-sub').textContent, /لا يمثل مستوى إتقان الطلاب/);
  assert.equal(get('school-tamayoz-export-btn').disabled, true);
});
// These tests control transport timing while executing the actual request,
// invalidation and connection functions. Presentation-only renderNoor is stubbed.
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => {resolve = yes; reject = no;});
  return {promise, resolve, reject};
}
function analysisClient() {
  const ui = uiContext(), {context, get} = ui;
  const pending = [], waiters = [];
  Object.assign(context, {
    api: (route, options) => {
      const response = deferred(), call = {route, options, response};
      if (waiters.length) waiters.shift()(call); else pending.push(call);
      return response.promise;
    },
    busy: (button, value) => {button.disabled = value;},
    fileToBase64: async file => file.name,
    valOrSample: id => get(id).value,
    fail: response => ({text: response.data?.messageAr || 'failed'}),
    REVIEW_REASON_AR: {},
  });
  context.renderNoor = (data, options = {}) => {
    context.setAnalysisConnection(data, options.saveSource);
    return {source: data.interventionPayload?.sourceRef || null};
  };
  get('noor-file').files = [{name: 'noor.xlsx'}];
  get('forms-file').files = [{name: 'forms.xlsx'}];
  get('noor-max').value = '20'; get('forms-max').value = '20';
  get('noor-persist').checked = true;
  get('noor-paste-input').value = 'اسم | درجة\nطالب | 10';
  get('forms-roster').value = 'طالب,learner@example.test';
  vm.runInContext('let lastFormsImportedHeaders=[];\n' + source(['prepareNoorAnalysis', 'runNoorFileAnalysis', 'runNoorTextAnalysis', 'runFormsAnalysis']), context);
  return {...ui, nextRequest: () => pending.length ? Promise.resolve(pending.shift()) : new Promise(resolve => waiters.push(resolve)),
    payload: () => vm.runInContext('lastAnalysisPayload', context),
    reload: () => vm.runInContext('lastAnalysisReload', context)};
}
function analysisResponse(sourceRef) {
  return {ok: true, data: {
    interventionPayload: {sourceType: 'noor_import', sourceRef, expectedSourceVersion: sourceRef + ':1'},
    analysis: {stats: {}}, groups: {supportGroup: [], excellenceGroup: []}, skippedRows: [],
    provider: 'microsoft_forms', disclaimerAr: sourceRef, maxScore: 20,
    matchedCount: 1, duplicateCount: 0, unmatchedCount: 0, ambiguousCount: 0,
    notSubmittedCount: 0, notSubmitted: [], needsReview: [], headers: [],
  }};
}
const analysisHandlers = [
  ['Noor Excel', 'runNoorFileAnalysis', 'noor-output'],
  ['Noor text', 'runNoorTextAnalysis', 'noor-output'],
  ['Forms', 'runFormsAnalysis', 'forms-out'],
];
for (const [label, name, output] of analysisHandlers) {
  await check(label + ': a failed new analysis invalidates the previously saved source', async () => {
    const ui = analysisClient(), {context, get} = ui;
    const first = context[name](), requestA = await ui.nextRequest();
    requestA.response.resolve(analysisResponse('source_A')); await first;
    assert.equal(ui.payload().sourceRef, 'source_A'); assert.equal(get('analytics-connect-btn').disabled, false);
    get('cert-from-excellence').disabled = false;
    vm.runInContext("lastExcellence=['previous student'];", context);
    const second = context[name]();
    assert.equal(ui.payload(), null); assert.equal(ui.reload(), null);
    assert.equal(get('analytics-connect-btn').disabled, true); assert.equal(get('cert-from-excellence').disabled, true);
    assert.equal(vm.runInContext('lastExcellence.length', context), 0);
    const requestB = await ui.nextRequest();
    requestB.response.resolve({ok: false, status: 0, data: {messageAr: 'current_source_network_failed'}}); await second;
    assert.equal(ui.payload(), null); assert.equal(get('analytics-connect-btn').disabled, true);
    assert.match(JSON.stringify(get(output).children), /current_source_network_failed/);
    assert.ok(!JSON.stringify(get('analytics-connect-out').children).includes('المصدر محفوظ وجاهز للربط'));
  });
  await check(label + ': a late old response cannot replace a newer result or revive a failed request', async () => {
    for (const currentSucceeds of [true, false]) {
      const ui = analysisClient(), {context, get} = ui;
      const oldTask = context[name](), oldRequest = await ui.nextRequest();
      const currentTask = context[name](), currentRequest = await ui.nextRequest();
      currentRequest.response.resolve(currentSucceeds ? analysisResponse('current_B') : {ok: false, status: 0, data: {messageAr: 'current_B_failed'}});
      await currentTask;
      const shown = JSON.stringify(get(output).children), connection = JSON.stringify(get('analytics-connect-out').children);
      oldRequest.response.resolve(analysisResponse('stale_A')); await oldTask;
      assert.equal(ui.payload()?.sourceRef || null, currentSucceeds ? 'current_B' : null);
      assert.equal(get('analytics-connect-btn').disabled, !currentSucceeds);
      assert.equal(JSON.stringify(get(output).children), shown);
      assert.equal(JSON.stringify(get('analytics-connect-out').children), connection);
    }
  });
}
await check('A late Noor response cannot overwrite a newer Forms source', async () => {
  const ui = analysisClient();
  const oldTask = ui.context.runNoorFileAnalysis(), oldRequest = await ui.nextRequest();
  const currentTask = ui.context.runFormsAnalysis(), currentRequest = await ui.nextRequest();
  currentRequest.response.resolve(analysisResponse('forms_B')); await currentTask;
  const noorBeforeLateResponse = JSON.stringify(ui.get('noor-output').children);
  const formsBeforeLateResponse = JSON.stringify(ui.get('forms-out').children);
  oldRequest.response.resolve(analysisResponse('noor_A')); await oldTask;
  assert.equal(ui.payload().sourceRef, 'forms_B');
  assert.equal(ui.get('analytics-connect-btn').disabled, false);
  assert.equal(JSON.stringify(ui.get('noor-output').children), noorBeforeLateResponse);
  assert.equal(JSON.stringify(ui.get('forms-out').children), formsBeforeLateResponse);
});
await check('A legacy readiness value of 21 with no live metrics stays unknown, including after a real snapshot', async () => {
  const {context, get} = uiContext();
  const base = {activeMembersCount: 1, activeTeachersCount: 0, assessmentsCount: 0, avgDeltaPp: null, totalPlans: 0, remeasuredPlans: 0, approvedReports: 0, totalReports: 0, evidenceItems: 0, inReviewReports: 0, domains: [{titleAr: 'legacy domain', percent: 40}]};
  context.hydrateSchoolExecutiveCockpit({tamayoz: {...base, hasLiveMetrics: true, readinessScorePercent: 75}});
  assert.equal(get('school-tamayoz-bar').parentElement.attrs['aria-valuenow'], '75');
  context.hydrateSchoolExecutiveCockpit({tamayoz: {...base, hasLiveMetrics: false, readinessScorePercent: 21}});
  assert.equal(get('school-kpi-tamayoz').textContent, '—');
  assert.equal(get('school-tamayoz-pct-pill').textContent, 'اكتمال الحزمة: —');
  assert.equal(get('school-kpi-grid').dataset.sourceState, 'empty');
  assert.equal(get('school-tamayoz-bar').style.inlineSize, '0%');
  assert.equal(Object.hasOwn(get('school-tamayoz-bar').parentElement.attrs, 'aria-valuenow'), false);
  assert.match(get('school-tamayoz-bar').parentElement.attrs['aria-valuetext'], /لا توجد مقاييس/);
  assert.ok(!JSON.stringify(get('school-tamayoz-domains').children).includes('40٪'));
  assert.equal(get('school-tamayoz-export-btn').disabled, true);
});

// A minimal event-capable DOM is enough to exercise actual selector changes and
// pending preview promises. It does not make any browser/layout claim.
function termUi({withArchived = false} = {}) {
  const all = [], requests = [], pendingPreviews = [], pendingRestorePreviews = [], operationRequests = [], reloads = [];
  class Element {
    constructor(tag, attrs = {}, children = []) {
      this.tag = tag; this.attrs = attrs; this.value = attrs.value || ''; this.checked = false;
      this.disabled = attrs.disabled === true; this.hidden = attrs.hidden === true;
      this.listeners = {}; this.children = children.flat(Infinity).filter(v => v !== null && v !== undefined);
      if (attrs.onclick) this.onclick = attrs.onclick;
      all.push(this);
    }
    addEventListener(event, action) {(this.listeners[event] ||= []).push(action);}
    fire(event) {for (const action of this.listeners[event] || []) action({target: this, currentTarget: this});}
    replaceChildren(...children) {this.children = children.flat(Infinity).filter(v => v !== null && v !== undefined);}
    append(...children) {this.children.push(...children.flat(Infinity).filter(v => v !== null && v !== undefined));}
  }
  const h = (tag, attrs, ...children) => new Element(tag, attrs, children);
  const text = node => typeof node === 'string' || typeof node === 'number' ? String(node) : (node?.children || []).map(text).join('');
  const descendants = node => [node, ...(node?.children || []).flatMap(child => child instanceof Element ? descendants(child) : [])];
  const host = h('section', {});
  const terms = ['term_A', 'term_B'].map(termId => ({termId, yearId: '1448', termLabel: termId, version: 1, status: 'open'}));
  if (withArchived) terms.push(
    {termId: 'term_archived_A', yearId: '1447', termLabel: 'الفصل الأول', version: 2, status: 'archived', archiveId: 'archive_A'},
    {termId: 'term_archived_B', yearId: '1448', termLabel: 'الفصل الأول', version: 2, status: 'archived', archiveId: 'archive_B'});
  const context = vm.createContext({h, show: (node, ...children) => node.replaceChildren(...children), arNum: String,
    alertBox: message => h('p', {}, message), fail: response => h('p', {}, response.data?.messageAr || 'failed'),
    busy: (node, value) => {node.disabled = value;}, ASSESSMENT_STATUS_AR: {},
    operationIdFor: async (kind, body) => {operationRequests.push({kind, body}); return 'op000000000000000000000001';}, loadSchoolLifecycle: message => reloads.push(message),
    api: (route, options) => {
      requests.push({route, options});
      if (route === '/api/wisaa/school/terms') return Promise.resolve({ok: true, data: {terms}});
      if (route.startsWith('/api/wisaa/school/terms/entities')) return Promise.resolve({ok: true, data: {items: [], hasMore: false, nextCursor: null}});
      if (route === '/api/wisaa/school/rollover/preview') {const response = deferred(); pendingPreviews.push({response, termId: options.body.termId}); return response.promise;}
      if (route === '/api/wisaa/school/rollover') return Promise.resolve({ok: true, data: {noteAr: 'archived fixture'}});
      if (route === '/api/wisaa/school/rollover/restore/preview') {const response = deferred(); pendingRestorePreviews.push({response, archiveId: options.body.archiveId}); return response.promise;}
      if (route === '/api/wisaa/school/rollover/restore') return Promise.resolve({ok: true, data: {noteAr: 'restored fixture'}});
      throw new Error('Unexpected route '+route);
    }});
  vm.runInContext(source(['loadAcademicTermManager']), context);
  return {context, host, all, requests, pendingPreviews, pendingRestorePreviews, operationRequests, reloads, text, descendants,
    button: label => descendants(host).find(node => node.tag === 'button' && text(node) === label)};
}
function previewResponse(termId, previewId) {
  return {ok: true, data: {previewId, confirmationToken: 'fixture_confirmation', term: {termId, yearId: '1448', termLabel: termId}, counts: {assessments: 0, plans: 0, liveSessions: 0}, unclassifiedCount: 0, items: [], expiresAt: 1798200900000}};
}
await check('Changing the selected term while its preview is pending discards that response and blocks the stale execute handler', async () => {
  const ui = termUi(); await ui.context.loadAcademicTermManager(ui.host);
  const selector = ui.all.find(node => node.tag === 'select' && node.attrs['aria-label'] === 'الفصل المستهدف');
  const preview = ui.button('معاينة العناصر قبل الأرشفة');
  assert.ok(selector); assert.ok(preview);
  selector.value = 'term_A'; selector.fire('change');
  const pendingA = preview.onclick({currentTarget: preview});
  assert.equal(ui.pendingPreviews[0].termId, 'term_A');
  selector.value = 'term_B'; selector.fire('change');
  ui.pendingPreviews[0].response.resolve(previewResponse('term_A', 'preview_A')); await pendingA;
  assert.equal(ui.button('تأكيد أرشفة القائمة المعروضة'), undefined);
  assert.ok(!ui.text(ui.host).includes('معاينة: 1448 — term_A'));
  const pendingB = preview.onclick({currentTarget: preview});
  ui.pendingPreviews[1].response.resolve(previewResponse('term_B', 'preview_B')); await pendingB;
  const executeB = ui.button('تأكيد أرشفة القائمة المعروضة'); assert.ok(executeB);
  const reviewB = ui.descendants(ui.host).find(node => node.tag === 'input' && node.attrs.type === 'checkbox');
  const reasonB = ui.descendants(ui.host).find(node => node.attrs?.['aria-label'] === 'سبب أرشفة الفصل');
  reviewB.checked = true; reasonB.value = 'سبب اختباري صالح';
  // Keep an old handler reference to verify the execution guard itself, not
  // only that changing the selector removed its visible button.
  selector.value = 'term_A'; selector.fire('change');
  await executeB.onclick({currentTarget: executeB});
  assert.equal(ui.requests.filter(request => request.route === '/api/wisaa/school/rollover').length, 0);
  assert.match(ui.text(ui.host), /تغيّر الفصل المختار/);
  selector.value = 'term_B'; selector.fire('change');
  const currentB = preview.onclick({currentTarget: preview});
  ui.pendingPreviews[2].response.resolve(previewResponse('term_B', 'preview_B_current')); await currentB;
  ui.descendants(ui.host).find(node => node.tag === 'input' && node.attrs.type === 'checkbox').checked = true;
  ui.descendants(ui.host).find(node => node.attrs?.['aria-label'] === 'سبب أرشفة الفصل').value = 'أرشفة الفصل الحالي';
  const executeCurrent = ui.button('تأكيد أرشفة القائمة المعروضة'); await executeCurrent.onclick({currentTarget: executeCurrent});
  const archiveCalls = ui.requests.filter(request => request.route === '/api/wisaa/school/rollover');
  assert.equal(archiveCalls.length, 1); assert.equal(archiveCalls[0].options.body.previewId, 'preview_B_current');
  assert.equal(ui.reloads.length, 1);
});

function restorePreviewResponse(archiveId, previewId, confirmationToken) {
  return {ok: true, data: {previewId, confirmationToken, term: {termId: archiveId === 'archive_A' ? 'term_archived_A' : 'term_archived_B', yearId: archiveId === 'archive_A' ? '1447' : '1448', termLabel: 'الفصل الأول'},
    items: [{entityType: 'assessment', entityId: 'assessment_1', title: 'اختبار محفوظ', beforeStatus: 'assigned', afterStatus: 'closed'}, {entityType: 'plan', entityId: 'plan_1', title: 'خطة محفوظة', beforeStatus: 'active', afterStatus: 'archived'}], expiresAt: 1798200900000}};
}
await check('Changing an archived selection during a pending restore preview suppresses the response and its old confirmation handler', async () => {
  const ui = termUi({withArchived: true}); await ui.context.loadAcademicTermManager(ui.host);
  const selector = ui.all.find(node => node.tag === 'select' && node.attrs['aria-label'] === 'الفصل المؤرشف المراد استرجاعه');
  const preview = ui.button('معاينة استرجاع الأرشفة');
  assert.ok(selector); assert.ok(preview); assert.equal(preview.disabled, false);
  assert.deepEqual(selector.children.map(node => node.attrs.value), ['', 'archive_A', 'archive_B']);
  selector.value = 'archive_A'; selector.fire('change');
  const pendingA = preview.onclick({currentTarget: preview});
  assert.equal(ui.pendingRestorePreviews[0].archiveId, 'archive_A');
  selector.value = 'archive_B'; selector.fire('change');
  ui.pendingRestorePreviews[0].response.resolve(restorePreviewResponse('archive_A', 'restore_preview_A', 'restore_token_A')); await pendingA;
  assert.equal(ui.button('تأكيد استرجاع الحالات المعروضة'), undefined);
  assert.ok(!ui.text(ui.host).includes('معاينة الاسترجاع: 1447 — الفصل الأول'));
  const pendingB = preview.onclick({currentTarget: preview});
  ui.pendingRestorePreviews[1].response.resolve(restorePreviewResponse('archive_B', 'restore_preview_B', 'restore_token_B')); await pendingB;
  const executeB = ui.button('تأكيد استرجاع الحالات المعروضة'); assert.ok(executeB);
  assert.match(ui.text(ui.host), /من «مغلق» إلى «مُتاح للطلاب»/);
  ui.descendants(ui.host).find(node => node.tag === 'input' && node.attrs.type === 'checkbox').checked = true;
  ui.descendants(ui.host).find(node => node.attrs?.['aria-label'] === 'سبب استرجاع أرشفة الفصل').value = 'سبب استرجاع اختباري';
  selector.value = 'archive_A'; selector.fire('change');
  await executeB.onclick({currentTarget: executeB});
  assert.equal(ui.requests.filter(request => request.route === '/api/wisaa/school/rollover/restore').length, 0);
  assert.match(ui.text(ui.host), /تغيّر الفصل المؤرشف المختار/);
  // Returning to the same archive still cannot revive an earlier revision.
  selector.value = 'archive_B'; selector.fire('change');
  await executeB.onclick({currentTarget: executeB});
  assert.equal(ui.requests.filter(request => request.route === '/api/wisaa/school/rollover/restore').length, 0);
  assert.equal(ui.operationRequests.length, 0);
});
await check('Restore requires reviewed states and a reason, then posts preview/token/operation identity rather than a term label', async () => {
  const ui = termUi({withArchived: true}); await ui.context.loadAcademicTermManager(ui.host);
  const selector = ui.all.find(node => node.tag === 'select' && node.attrs['aria-label'] === 'الفصل المؤرشف المراد استرجاعه');
  const preview = ui.button('معاينة استرجاع الأرشفة');
  await preview.onclick({currentTarget: preview});
  assert.equal(ui.pendingRestorePreviews.length, 0);
  selector.value = 'archive_A'; selector.fire('change');
  const waiting = preview.onclick({currentTarget: preview});
  const previewCall = ui.requests.at(-1);
  assert.equal(previewCall.route, '/api/wisaa/school/rollover/restore/preview');
  assert.equal(previewCall.options.method, 'POST');
  assert.deepEqual(JSON.parse(JSON.stringify(previewCall.options.body)), {archiveId: 'archive_A'});
  ui.pendingRestorePreviews[0].response.resolve(restorePreviewResponse('archive_A', 'restore_preview_current', 'restore_token_current')); await waiting;
  const execute = ui.button('تأكيد استرجاع الحالات المعروضة');
  const reviewed = ui.descendants(ui.host).find(node => node.tag === 'input' && node.attrs.type === 'checkbox');
  const reason = ui.descendants(ui.host).find(node => node.attrs?.['aria-label'] === 'سبب استرجاع أرشفة الفصل');
  reason.value = 'سبب صحيح طويل'; await execute.onclick({currentTarget: execute});
  assert.equal(ui.operationRequests.length, 0);
  reviewed.checked = true; reason.value = '1234'; await execute.onclick({currentTarget: execute});
  assert.equal(ui.operationRequests.length, 0);
  assert.equal(ui.requests.filter(request => request.route === '/api/wisaa/school/rollover/restore').length, 0);
  reason.value = '  تصحيح أرشفة الفصل الخطأ  '; await execute.onclick({currentTarget: execute});
  const calls = ui.requests.filter(request => request.route === '/api/wisaa/school/rollover/restore');
  assert.equal(calls.length, 1); assert.equal(calls[0].options.method, 'POST');
  const body = JSON.parse(JSON.stringify(calls[0].options.body));
  assert.deepEqual(Object.keys(body).sort(), ['previewId', 'confirmationToken', 'confirmed', 'reason', 'operationId'].sort());
  assert.equal(body.previewId, 'restore_preview_current'); assert.equal(body.confirmationToken, 'restore_token_current');
  assert.equal(body.confirmed, true); assert.equal(body.reason, 'تصحيح أرشفة الفصل الخطأ');
  assert.match(body.operationId, /^op[0-9a-f]{24}$/);
  assert.equal(ui.operationRequests.length, 1); assert.equal(ui.operationRequests[0].kind, 'academic-term-rollover-restore');
  assert.equal(ui.operationRequests[0].body.previewId, body.previewId);
  assert.equal(Object.hasOwn(body, 'termLabel'), false); assert.equal(Object.hasOwn(body, 'yearId'), false);
  assert.deepEqual(ui.reloads, ['restored fixture']);
});

// Execute the complete reports-page block, including its actual accountReady
// registration and renderer. Transport and DOM are controlled; no browser claim.
function reportUi(search, {signedIn = true} = {}) {
  assert.ok(reportsBlock, 'reports page block');
  const nodes = new Map(), requests = [], pending = [], account = deferred();
  let boot, scope = 'school_alpha', scrolled = 0;
  class Element {
    constructor(tag, attrs = {}, children = []) {this.tag = tag; this.attrs = attrs; this.value = attrs.value || ''; this.children = children.flat(Infinity).filter(value => value != null && value !== false); this.listeners = {};}
    addEventListener(event, fn) {(this.listeners[event] ||= []).push(fn);}
    replaceChildren(...children) {this.children = children.flat(Infinity).filter(value => value != null && value !== false);}
    append(...children) {this.children.push(...children.flat(Infinity).filter(value => value != null && value !== false));}
    scrollIntoView() {scrolled++;}
  }
  const get = id => {if (!nodes.has(id)) nodes.set(id, new Element('div')); return nodes.get(id);};
  const h = (tag, attrs, ...children) => new Element(tag, attrs, children);
  const text = node => typeof node === 'string' || typeof node === 'number' ? String(node) : (node?.children || []).map(text).join('');
  const context = vm.createContext({$: get, h, me: signedIn ? {teacherId: 'teacher_alpha', schoolId: 'school_alpha', role: 'teacher'} : null,
    selectedSchool: () => scope, location: {search}, URLSearchParams, arNum: String,
    show: (target, ...children) => (typeof target === 'string' ? get(target) : target).replaceChildren(...children),
    alertBox: message => h('p', {role: 'alert'}, message), fail: response => h('p', {role: 'alert'}, response.data?.messageAr || 'failed'),
    loginHref: () => '/wisaa/login', busy: () => {}, uiToast: () => {}, clearTimeout, setTimeout,
    accountReady: {then: action => {boot = account.promise.then(action); return boot;}},
    api: (route, options) => {
      requests.push({route, options});
      if (route.startsWith('/api/wisaa/reports?')) return Promise.resolve({ok: true, data: {reports: [{id: 'rep_other_first', title: 'تقرير آخر في أول القائمة', approvalStatus: 'not_submitted', version: 1}]}});
      const response = deferred(); pending.push({route, response}); return response.promise;
    },
  });
  const block = code.slice(reportsBlock.start + 1, reportsBlock.end - 1);
  vm.runInContext(source(['reportRefreshTargets', 'refreshReportSource']) + '\n' + block + '\nglobalThis.reportOpen=open;globalThis.reportState=()=>openReport;', context);
  return {context, get, requests, pending, text: id => text(get(id)), current: () => context.reportState(), scrolled: () => scrolled,
    changeScope: value => {scope = value;}, boot: () => boot, start: async () => {account.resolve(); await Promise.resolve(); await Promise.resolve();}};
}
const reportResponse = id => ({ok: true, data: {report: {id, title: 'مسودة ' + id, facts: 'حقائق محفوظة', sections: [], documentIdentity: 'مسودة', templateOrigin: 'user', version: 1, approvalStatus: 'not_submitted'}, evidence: []}});
await check('All three connected-bundle anchors encode the created report as the sole reportId query value', async () => {
  assert.equal(connectedReportLinks.length, 3);
  for (const expression of connectedReportLinks) for (const id of ['rep_created_123', 'rep_a&other=wrong#fragment']) {
    const href = vm.runInNewContext(expression, {b: {report: {id}}}), url = new URL(href, 'https://example.test');
    assert.equal(url.pathname, '/wisaa/reports'); assert.equal(url.searchParams.get('reportId'), id);
    assert.equal([...url.searchParams].length, 1); assert.equal(url.hash, '');
  }
});
await check('The reports accountReady hook opens the exact linked report, renders it and never opens the first list item or entity fallback', async () => {
  const ui = reportUi('?reportId=rep%5Ftarget&entity=unrelated_entity');
  assert.equal(ui.requests.length, 0, 'no report read before accountReady');
  await ui.start();
  assert.equal(ui.pending.length, 1); assert.equal(ui.pending[0].route, '/api/wisaa/reports/rep_target');
  assert.match(ui.text('rep-detail'), /جارٍ فتح التقرير/);
  ui.pending[0].response.resolve(reportResponse('rep_target')); await ui.boot();
  assert.equal(ui.current().id, 'rep_target'); assert.match(ui.text('rep-detail'), /مسودة rep_target/);
  assert.equal(ui.scrolled(), 1);
  assert.ok(!ui.requests.some(request => request.route.includes('rep_other_first') || request.route.includes('/entities/')));
});
await check('Bad, duplicate, unavailable and signed-out report links show their real state without opening another report', async () => {
  for (const query of ['?reportId=', '?reportId=..%2Fsecret', '?reportId=%E0%A4%A', '?reportId=rep_a&reportId=rep_b']) {
    const ui = reportUi(query); await ui.start(); await ui.boot();
    assert.equal(ui.pending.length, 0); assert.equal(ui.current(), null); assert.match(ui.text('rep-detail'), /رابط التقرير غير صالح/);
  }
  const guest = reportUi('?reportId=rep_target', {signedIn: false}); await guest.start(); await guest.boot();
  assert.equal(guest.requests.length, 0); assert.match(guest.text('rep-detail'), /سجّل الدخول/);
  for (const status of [401, 403, 404]) {
    const ui = reportUi('?reportId=rep_target'); await ui.start();
    ui.pending[0].response.resolve({ok: false, status, data: {error: 'report_not_available'}}); await ui.boot();
    assert.equal(ui.current(), null);
    assert.match(ui.text('rep-detail'), status === 401 ? /سجّل الدخول/ : /غير موجود أو غير متاح/);
    assert.equal(ui.pending.length, 1); assert.equal(ui.scrolled(), 0);
  }
});
await check('An older report-open response cannot replace a newer selection or its current failure state', async () => {
  for (const currentSucceeds of [true, false]) {
    const ui = reportUi('?reportId=rep_old'); await ui.start();
    const currentTask = ui.context.reportOpen('rep_current');
    ui.pending[1].response.resolve(currentSucceeds ? reportResponse('rep_current') : {ok: false, status: 404, data: {}}); await currentTask;
    const shown = ui.text('rep-detail'), current = ui.current()?.id || null, scrolled = ui.scrolled();
    ui.pending[0].response.resolve(reportResponse('rep_old')); await ui.boot();
    assert.equal(ui.text('rep-detail'), shown); assert.equal(ui.current()?.id || null, current); assert.equal(ui.scrolled(), scrolled);
  }
});
await check('A report read cannot cross a changed account/scope or render a mismatching API identity', async () => {
  for (const change of ['scope', 'account', 'mismatch']) {
    const ui = reportUi('?reportId=rep_target'); await ui.start();
    if (change === 'scope') ui.changeScope('school_beta');
    if (change === 'account') ui.context.me = {teacherId: 'teacher_beta', schoolId: 'school_alpha', role: 'teacher'};
    ui.pending[0].response.resolve(reportResponse(change === 'mismatch' ? 'rep_wrong' : 'rep_target')); await ui.boot();
    assert.equal(ui.current(), null); assert.equal(ui.scrolled(), 0);
    assert.match(ui.text('rep-detail'), change === 'mismatch' ? /لم تطابق استجابة الخادم/ : /تغيّرت مساحة العمل أو الحساب/);
  }
});

await check('Shell, cache namespace and all versioned precache URLs share the repaired asset version', async () => {
  const shell = await fs.readFile(path.join(root, 'cloudflare/published81/wisaa/wisaa-shell.mjs'), 'utf8');
  const sw = await fs.readFile(path.join(root, 'cloudflare/published81/wisaa/visual-assets/wisaa-sw.js'), 'utf8');
  const version = shell.match(/ASSET_VER = '([^']+)'/)[1];
  assert.ok(sw.includes("CACHE_NAME = 'wisaa-static-" + version + "'"));
  const urls = [...sw.matchAll(/\?v=([^'"\s]+)/g)].map(match => {
    const params=new URLSearchParams('v='+match[1]);
    assert.equal(params.getAll('v').length,1);
    if(params.has('surface'))assert.equal(params.get('surface'),'author');
    return params.get('v');
  });
  assert.ok(sw.includes('/wisaa/wisaa-client.js?v='+version+'&surface=author'));
  assert.ok(urls.length > 0); assert.deepEqual([...new Set(urls)], [version]);
});

const out = path.join(root, '../evidence/audit-repair/integration/client-repair.json');
await fs.mkdir(path.dirname(out), {recursive: true});
const result = {suite: 'wisaa-client-repair', passed: checks.filter(c => c.passed).length, total: checks.length, checks};
await fs.writeFile(out, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result, null, 2));
if (result.passed !== result.total) process.exitCode = 1;
