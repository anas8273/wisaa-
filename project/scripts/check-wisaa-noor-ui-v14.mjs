// Focused V14 regression: real XLSX -> cohort -> real DOM/chart/CSV renderers.
// No build, browser, external API or hosted database is used here.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {createHash, webcrypto} from 'node:crypto';
import {parse} from 'acorn';
import {analyzeNoorWorkbook, parseGoogleFormsCsv} from '../cloudflare/published81/wisaa/wisaa-imports.mjs';
import {analyzeCohortScores, parseNoorTable} from '../cloudflare/published81/wisaa/analytics-engine.mjs';
import {renderWisaaAnalyticsPage} from '../cloudflare/published81/wisaa/wisaa-pages.mjs';

const project = path.resolve(import.meta.dirname, '..');
const root = path.dirname(project), output = path.join(root, 'evidence/implementation-v14/noor');
const sourcePath = path.join(project, 'cloudflare/published81/wisaa/wisaa-client.js');
const chartPath = path.join(project, 'cloudflare/published81/wisaa/visual-assets/wisaa-charts.js');
const code = await fs.readFile(sourcePath, 'utf8'), charts = await fs.readFile(chartPath, 'utf8');
const functions = new Map();
function walk(node) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'FunctionDeclaration') functions.set(node.id.name, code.slice(node.start, node.end));
  if (node.type === 'VariableDeclarator' && node.id?.type === 'Identifier' && ['ArrowFunctionExpression', 'FunctionExpression'].includes(node.init?.type)) functions.set(node.id.name, 'const ' + code.slice(node.start, node.end) + ';');
  if (node.type === 'VariableDeclarator' && node.id?.name === 'subScores') functions.set('subScores', 'const ' + code.slice(node.start, node.end) + ';');
  for (const value of Object.values(node)) if (Array.isArray(value)) value.forEach(walk); else if (value && typeof value === 'object') walk(value);
}
walk(parse(code, {ecmaVersion: 'latest'}));
const extract = names => names.map(name => {assert.ok(functions.has(name), name); return functions.get(name);}).join('\n');
class MiniNode {
  constructor(tag, text = '') {this.tag = tag; this.text = text; this.children = []; this.attributes = {}; this.style = {}; this.dataset = {}; this.handlers = {}; this.value = ''; this.hidden = false; this.disabled = false;}
  append(...items) {for (const x of items.flat(Infinity)) if (x !== null && x !== undefined && x !== false) {const n = x instanceof MiniNode ? x : new MiniNode('#text', String(x)); n.parentElement = this; this.children.push(n);}}
  replaceChildren(...items) {this.children = []; this.text = ''; this.append(...items);}
  setAttribute(name, value) {this.attributes[name] = String(value); if (['value', 'id', 'type'].includes(name)) this[name] = String(value); if (name === 'disabled') this.disabled = true; if (name === 'hidden') this.hidden = true;}
  getAttribute(name) {return this.attributes[name] ?? null;}
  removeAttribute(name) {delete this.attributes[name];}
  addEventListener(type, fn) {this.handlers[type] = fn;}
  dispatchEvent(event) {return this.handlers[event.type]?.({...event, target: this, currentTarget: this});}
  get textContent() {return this.text + this.children.map(n => n.textContent).join('');}
  set textContent(value) {this.text = String(value); this.children = [];}
  get firstChild() {return this.children[0] || null;}
  get childElementCount() {return this.children.filter(n => n.tag !== '#text').length;}
  scrollIntoView() {}
  focus() {}
}
const descendants = node => [node, ...node.children.flatMap(descendants)];
const round = x => Math.round(x * 100) / 100;
function ui({api} = {}) {
  const ids = new Map(), all = [], downloads = [], toasts = [], chartInputs = [], storage = new Map();
  const create = (tag, text = '') => {const n = new MiniNode(tag, text); all.push(n); return n;};
  const get = id => {if (!ids.has(id)) {const n = create('div'); n.id = id; ids.set(id, n);} return ids.get(id);};
  // Use the native listener registry so analysis invalidation reaches document subscribers.
  const document = Object.assign(new EventTarget(), {createElement: tag => create(tag), createElementNS: (_ns, tag) => create(tag), createTextNode: text => create('#text', text), getElementById: get, querySelectorAll: () => [], documentElement: create('html'), body: create('body')});
  const context = vm.createContext({document, Node: MiniNode, window: {}, navigator: {}, Blob, crypto: webcrypto, TextEncoder, Event, console,
    matchMedia: () => ({matches: true}), requestAnimationFrame: fn => fn(), $: get, arNum: x => x == null ? '—' : String(x), me: {teacherId: 'synthetic-teacher', scopeId: 'private:synthetic'}, selectedSchool: () => '',
    sessionStorage: {getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value)},
    api: api || (async () => ({ok: false, status: 0})), loginHref: () => '/wisaa/login',
    download: (blob, filename) => downloads.push({blob, filename}), uiToast: (message, tone) => toasts.push({message, tone}), polishDeltaGaugeSvg: () => {}});
  const names = ['h', 'safeHref', 'show', 'alertBox', 'busy', 'bdiCode', 'csvCell', 'downloadCsv', 'opId', 'stableOperationValue', 'operationIdFor',
    'beginAnalysisRequest', 'isCurrentAnalysisRequest', 'setAnalysisConnection', 'prepareNoorAnalysis', 'invalidateNoorDraft',
    'noorFinite', 'noorStatusLabel', 'noorResultModel', 'noorCsvRows', 'setNoorSourceSummary', 'renderNoor',
    'parseRemeasurementRows', 'submitPlanMutation', 'planLinkedReportNotice', 'reportRefreshTargets', 'refreshReportSource', 'loadSavedPlans', 'runFormsAnalysis', 'fail'];
  vm.runInContext('let lastExcellence=[],lastAnalysisPayload=null,lastAnalysisReload=null,analysisRevision=1,lastFormsImportedHeaders=[];const durableOperationIds=new Map(),REVIEW_REASON_AR={};\n' + extract(names), context);
  vm.runInContext(charts, context);
  const original = context.window.WisaaCharts;
  context.window.WisaaCharts = {...original, renderAnalyticsSuite: (target, data, opts) => {chartInputs.push(data); return original.renderAnalyticsSuite(target, data, opts);}};
  return {context, get, all, downloads, toasts, chartInputs, storage,
    render: data => {const nodes = context.renderNoor(data, {sourceName: 'مصدر اصطناعي'}); context.show('noor-output', ...nodes); return get('noor-output');},
    button: label => all.find(n => n.tag === 'button' && n.textContent === label),
    click: async node => {assert.ok(node, 'button exists'); return node.dispatchEvent({type: 'click'});}};
}
const checks = [];
async function check(name, action) {try {await action(); checks.push({name, passed: true}); console.log('PASS ' + name);} catch (error) {checks.push({name, passed: false, error: String(error.stack || error)}); console.error('FAIL ' + name + ': ' + error.message);}}
const fixturePath = path.join(project, 'scripts/fixtures/noor-v14-0-14-20-absent.xlsx');
const bytes = new Uint8Array(await fs.readFile(fixturePath));
const fixtureSha256 = createHash('sha256').update(bytes).digest('hex');
assert.equal(fixtureSha256, 'ad5de807c36ac9f5b69325a47d1567c39d0e04137830e2840e5b2d7170de4ed3');
const workbook = await analyzeNoorWorkbook(bytes, {maxScore: 20});
let golden = null;
await check('Actual XLSX rows drive all four groups, 3-score histogram, 33.33% mastery and 4-row CSV', async () => {
  const view = ui(), tree = view.render(workbook), chart = view.chartInputs[0];
  assert.equal(workbook.rows.length, 4); assert.equal(workbook.combined.counts.graded, 3);
  assert.deepEqual([chart.mastery, chart.practice, chart.support, chart.absent], [1, 1, 1, 1]);
  assert.deepEqual(Array.from(chart.scores).sort((a, b) => a - b), [0, 70, 100]);
  for (const key of ['excellence', 'practice', 'support', 'absent']) assert.equal(chart.groups[key].length, 1);
  const ring = descendants(tree).find(n => n.attributes['data-mastery-percent']);
  assert.equal(ring.attributes['data-mastery-percent'], '33.33'); assert.equal(ring.attributes['data-graded-count'], '3');
  assert.ok(descendants(tree).some(n => n.attributes['data-histogram-count'] === '3'));
  const barRoles=descendants(tree).filter(n=>n.tag==='rect' && n.attributes['data-wchart-fill']).map(n=>n.attributes['data-wchart-fill']);
  assert.deepEqual(barRoles,['crimson','practice','mastery'],'0%, 70%, and 100% use the same level colors as the cohort');
  assert.match(tree.textContent, /56.67/); assert.match(tree.textContent, /66.67/);
  assert.equal(view.get('noor-source-panel').open, false); assert.match(view.get('noor-source-meta').textContent, /عدد الصفوف: 4.*الدرجات المرصودة: 3.*20/);
  await view.click(view.button('تصدير التحليل CSV (Excel / نور)'));
  assert.equal(view.downloads.length, 1); const csv = await view.downloads[0].blob.text();
  assert.equal(csv.trim().split(/\r?\n/).length, 5); assert.match(csv, /غائب/); assert.match(csv, /,0,20,0%/);
  assert.match(view.toasts.at(-1).message, /عدد الصفوف: 4\./);
  golden = {counts: workbook.combined.counts, stats: workbook.combined.stats, groups: {mastery: chart.mastery, practice: chart.practice, support: chart.support, absent: chart.absent}, histogramEntries: chart.scores.length, masteryPercent: 33.33, csvRows: 4, sourceCollapsed: true};
  await fs.mkdir(output, {recursive: true}); await fs.writeFile(path.join(output, 'rendered-noor.txt'), tree.textContent); await fs.writeFile(path.join(output, 'actual-noor.csv'), csv);
});
await check('Pasted Noor data uses the same row contract and does not turn a missing maximum into zero percent', async () => {
  const text = 'اسم الطالب\tالدرجة\nطالب صفري\t0\nطالب ممارسة\t14\nطالب متقن\t20\nطالب غائب\tغائب';
  const known = parseNoorTable(text, {maxScore: 20}), view = ui(); view.render(known);
  assert.equal(view.chartInputs[0].practice, 1); assert.equal(view.context.noorCsvRows(view.context.noorResultModel(known)).length, 4);
  const unknown = parseNoorTable(text, {}), unconfirmed = ui(), tree = unconfirmed.render(unknown);
  assert.equal(unknown.rows.length, 4); assert.equal(unconfirmed.chartInputs[0].scores.length, 0);
  assert.equal(unconfirmed.chartInputs[0].canComputeMastery, false);
  assert.ok(descendants(tree).some(n => n.attributes['data-mastery-percent'] === 'unknown'));
  assert.ok(tree.textContent.includes('النسب غير متاحة')); assert.equal(unconfirmed.chartInputs[0].groups.support.length, 0);
  await unconfirmed.click(unconfirmed.button('تصدير التحليل CSV (Excel / نور)'));
  assert.equal((await unconfirmed.downloads[0].blob.text()).trim().split(/\r?\n/).length, 5);
});
function fromRecords(records) {const combined = analyzeCohortScores(records, {maxScore: 20, passThreshold: 10, masteryThreshold: 17}); return {combined, rows: combined.rows, maxScore: 20, thresholds: {supportCutoffPct: 60, excellenceCutoffPct: 85}};}
await check('Duplicate names with distinct IDs keep their individual groups, percentages and exported identities', async () => {
  const data = fromRecords([{studentId: 'ext:A', identitySource: 'explicit', name: 'اسم متشابه', score: 0}, {studentId: 'ext:B', identitySource: 'explicit', name: 'اسم متشابه', score: 20}]);
  const view = ui(); view.render(data); const model = view.context.noorResultModel(data);
  assert.equal(model.groups.support[0].studentId, 'ext:A'); assert.equal(model.groups.excellence[0].studentId, 'ext:B');
  assert.deepEqual(Array.from(view.context.noorCsvRows(model), r => r[1]), ['ext:A', 'ext:B']);
  assert.equal(model.masteryPercent, 50);
});
await check('All non-graded states and a duplicate remain in CSV without inflating the graded denominator', async () => {
  const states = ['غائب', 'لم يرصد', 'معفى', 'قيد التصحيح', 'غير مكتمل', '', 'غير صالح', -1, 25];
  const data = fromRecords([{studentId: 'A', name: 'صفر', score: 0}, {studentId: 'B', name: 'متقن', score: 20}, ...states.map((score, i) => ({studentId: 'status-' + i, name: 'حالة-' + i, score})), {studentId: 'A', name: 'صفر مكرر', score: 0}]);
  const view = ui(), tree = view.render(data), model = view.context.noorResultModel(data);
  assert.equal(model.rows.length, 12); assert.equal(model.graded.length, 2); assert.equal(model.masteryPercent, 50);
  assert.equal(view.context.noorCsvRows(model).length, 12); assert.equal(model.groups.absent.length, 2); assert.equal(model.groups.excluded.length, 8);
  assert.match(tree.textContent, /معفى/); assert.match(tree.textContent, /مكرر — مستبعد/); assert.match(tree.textContent, /قيد التصحيح/);
});
await check('Partial/empty payloads and stale CSV actions never create a success download', async () => {
  const partial = ui(); partial.render({combined: {counts: {enrolled: 4, graded: 3}, stats: {}}, classes: []});
  const button = partial.button('تصدير التحليل CSV (Excel / نور)'); assert.equal(button.disabled, true); await partial.click(button); assert.equal(partial.downloads.length, 0);
  assert.equal(partial.chartInputs.length, 0); assert.equal(partial.get('analytics-connect-btn').disabled, true);
  const empty = ui(); empty.render(fromRecords([])); await empty.click(empty.button('تصدير التحليل CSV (Excel / نور)')); assert.equal(empty.downloads.length, 0);
  const current = ui(); current.render(workbook); const oldButton = current.button('تصدير التحليل CSV (Excel / نور)');
  current.context.invalidateNoorDraft(); await current.click(oldButton);
  assert.equal(current.downloads.length, 0); assert.equal(current.get('noor-source-panel').open, true); assert.match(current.get('noor-output').textContent, /تغيّر الإدخال/);
});
await check('CSV uses actual escaping and keeps spreadsheet formulas inert', async () => {
  const data = fromRecords([{studentId: 'E', identitySource: 'explicit', name: '=1+1', score: 0}, {studentId: 'F', identitySource: 'explicit', name: 'اسم, بفاصلة', score: 20}]);
  const view = ui(); view.render(data); await view.click(view.button('تصدير التحليل CSV (Excel / نور)'));
  const csv = await view.downloads[0].blob.text(); assert.match(csv, /'=1\+1/); assert.match(csv, /"اسم, بفاصلة"/);
});
await check('Chart functions distinguish null/invalid percentages from the valid zero', async () => {
  const view = ui(), target = view.get('hist');
  view.context.window.WisaaCharts.renderScoreHistogram(target, [{percent: null}, {percent: ''}, {percent: false}, {percent: 0}, {percent: 70}, {percent: 100}]);
  assert.ok(descendants(target).some(n => n.attributes['data-histogram-count'] === '3'));
});
await check('Zero-only, absence-only and custom thresholds keep their actual denominators and labels', async () => {
  const zero = ui(), zeroTree = zero.render(fromRecords([{name: 'درجة صفرية', score: 0}]));
  assert.equal(zero.chartInputs[0].support, 1); assert.equal(zero.chartInputs[0].scores.length, 1);
  assert.ok(descendants(zeroTree).some(n => n.attributes['data-mastery-percent'] === '0' && n.attributes['data-graded-count'] === '1'));
  const absent = ui(), absentTree = absent.render(fromRecords([{name: 'طالب غائب', score: 'غائب'}]));
  assert.equal(absent.chartInputs[0].scores.length, 0); assert.equal(absent.chartInputs[0].gradedTotal, 0);
  assert.ok(descendants(absentTree).some(n => n.attributes['data-mastery-percent'] === 'unknown'));
  assert.ok(!absentTree.textContent.includes('أدخل الدرجة العظمى'));
  const custom = fromRecords([{name: 'طالب ممارسة', score: 14}]); custom.thresholds = {supportCutoffPct: 50, excellenceCutoffPct: 75};
  const customView = ui(), customTree = customView.render(custom);
  assert.equal(customView.chartInputs[0].practice, 1);
  assert.match(customTree.textContent, /٥٠٪ إلى أقل من ٧٥٪/);
  assert.ok(!customTree.textContent.includes('٦٠–٨٤'));
});
await check('Histogram colors follow custom cohort cutoffs and explain genuinely mixed percentage bands', async () => {
  const view=ui(), target=view.get('threshold-colors');
  view.context.window.WisaaCharts.renderScoreHistogram(target,[55,70,80,90],{supportCutoffPct:50,excellenceCutoffPct:75});
  assert.deepEqual(descendants(target).filter(n=>n.tag==='rect'&&n.attributes['data-wchart-fill']).map(n=>n.attributes['data-wchart-fill']),['practice','practice','mastery','mastery']);
  view.context.window.WisaaCharts.renderScoreHistogram(target,[60,70],{supportCutoffPct:65,excellenceCutoffPct:85});
  assert.deepEqual(descendants(target).filter(n=>n.tag==='rect'&&n.attributes['data-wchart-fill']).map(n=>n.attributes['data-wchart-fill']),['slate']);
  assert.match(target.textContent,/العمود الرمادي يجمع مستويات إتقان مختلفة/); assert.match(target.textContent,/لا يشمل الغائبين/);
});
await check('Forms actual import and UI keep a missing submission out of the three-grade denominator', async () => {
  const roster = [{name: 'طالب صفر', email: 'zero@example.test'}, {name: 'طالب ممارسة', email: 'practice@example.test'}, {name: 'طالب متقن', email: 'mastery@example.test'}, {name: 'طالب لم يسلم', email: 'missing@example.test'}];
  const csv = 'Name,Email,Total points,Response ID,Timestamp\nطالب صفر,zero@example.test,0,resp1,2026-12-25T09:00:00Z\nطالب ممارسة,practice@example.test,14,resp2,2026-12-25T09:01:00Z\nطالب متقن,mastery@example.test,20,resp3,2026-12-25T09:02:00Z';
  const forms = parseGoogleFormsCsv(csv, roster, {maxScore: 20});
  assert.equal(forms.analysis.counts.graded, 3); assert.equal(forms.analysis.counts.unrecorded, 1);
  assert.equal(forms.analysis.stats.equalWeightPercentMean, 56.67); assert.equal(forms.analysis.stats.masteryRatePercent, 33.33);
  const calls = [], view = ui({api: async (route, options) => {calls.push({route, options}); return {ok: true, data: forms};}});
  view.get('forms-file').files = [{name: 'forms.csv', type: 'text/csv', text: async () => csv}];
  view.get('forms-roster').value = roster.map(r => r.name + ',' + r.email).join('\n'); view.get('forms-max').value = '20';
  await view.context.runFormsAnalysis();
  assert.equal(calls[0].route, '/api/wisaa/import/forms'); assert.equal(calls[0].options.body.maxScore, 20);
  assert.match(view.get('forms-out').textContent, /56.67/); assert.match(view.get('forms-out').textContent, /لم يسلّم.*1.*طالب لم يسلم/);
  assert.equal(view.get('analytics-next-actions').hidden, false);
  assert.equal(view.chartInputs.length, 0, 'Forms current UI has numeric results; it does not claim a chart it never renders');
});
await check('Existing assessment chart input and legacy chart payload keep zero but exclude null percentages', async () => {
  const view = ui(); view.context.d = {submissions: [{percent: 0}, {percent: 70}, {percent: 100}, {percent: null}, {percent: ''}, {percent: false}]};
  const scores = vm.runInContext('(()=>{' + extract(['subScores']) + 'return subScores;})()', view.context);
  assert.deepEqual(Array.from(scores), [0, 70, 100]);
  const target = view.get('legacy-studio'); view.context.window.WisaaCharts.renderAnalyticsSuite(target, {mastery: 1, practice: 1, support: 1, absent: 1, scores});
  assert.ok(descendants(target).some(n => n.attributes['data-mastery-percent'] === '33.33' && n.attributes['data-graded-count'] === '3'));
  assert.ok(descendants(target).some(n => n.attributes['data-histogram-count'] === '3'));
});
await check('Post-measurement parser preserves explicit IDs and zero, rejects malformed rows and >2000 without trimming', async () => {
  const view = ui(), parseRows = view.context.parseRemeasurementRows;
  const parsed = parseRows('ext:123 | اسم متشابه | 0\nاسم فريد | غائب');
  assert.equal(parsed.errors.length, 0); assert.equal(parsed.records[0].studentId, 'ext:123'); assert.equal(parsed.records[0].score, '0'); assert.equal(parsed.records[0].identitySource, 'explicit'); assert.equal(Object.hasOwn(parsed.records[1], 'studentId'), false);
  assert.equal(parseRows('طالب | 1 | حقل | زائد').errors.length, 1);
  const large = parseRows(Array.from({length: 2001}, (_, i) => 'id' + i + ' | اسم | 10').join('\n'));
  assert.equal(large.records.length, 2001); assert.ok(large.errors.length > 0);
});
await check('Plan execution and remeasurement retry the same payload with a stable operation ID and expected version', async () => {
  const requests = [], view = ui({api: async (route, options) => {requests.push({route, ...options}); return {ok: false, status: 0};}});
  const payload = {executionEntry: {note: 'شاهد اصطناعي'}};
  await view.context.submitPlanMutation('plan_A', 0, payload); await view.context.submitPlanMutation('plan_A', 0, payload);
  assert.equal(requests[0].body.operationId, requests[1].body.operationId); assert.equal(requests[0].body.expectedVersion, 0);
  const post = {postMaxScore: 20, postRecords: [{studentId: 'ext:A', identitySource: 'explicit', name: 'اسم', score: '0'}]};
  await view.context.submitPlanMutation('plan_A', 0, post, true); await view.context.submitPlanMutation('plan_A', 0, post, true);
  assert.equal(requests[2].body.operationId, requests[3].body.operationId); assert.equal(requests[2].body.postRecords[0].studentId, 'ext:A');
  await view.context.submitPlanMutation('plan_A', 1, payload); assert.notEqual(requests[4].body.operationId, requests[0].body.operationId);
  assert.ok(!JSON.stringify([...view.storage]).includes('شاهد اصطناعي')); assert.ok(!JSON.stringify([...view.storage]).includes('ext:A'));
});
await check('Actual plan editor retains a failed note and resolves a linked stale report visibly after successful retry', async () => {
  const calls = []; let saves = 0;
  const plan = {id: 'plan_A', version: 0, title: 'خطة اصطناعية', status: 'draft', payload: {planStatus: 'draft', baseline: {metrics: {maxScore: 20}}}};
  const view = ui({api: async (route, options) => {
    calls.push({route, options}); if (!options) return {ok: true, data: {plans: [plan]}};
    if (++saves === 1) return {ok: false, status: 0, data: {messageAr: 'تعذر تأكيد الحفظ'}};
    plan.version = 1; return {ok: true, data: {plan: {...plan, operation: {replayed: true}, linkedReport: {id: 'report_A', status: 'source_changed', version: 2}}}};
  }});
  await view.context.loadSavedPlans();
  const note = view.all.find(n => n.attributes.placeholder?.startsWith('وصف شاهد التنفيذ'));
  note.value = 'شاهد واحد اصطناعي'; const save = view.button('حفظ التنفيذ');
  await view.click(save); assert.equal(note.value, 'شاهد واحد اصطناعي');
  await view.click(save); assert.equal(calls.filter(c => c.options)[0].options.body.operationId, calls.filter(c => c.options)[1].options.body.operationId);
  assert.match(view.get('plans-action-out').textContent, /تغيّر مصدر التقرير/);
  assert.ok(descendants(view.get('plans-action-out')).some(n => n.attributes.href === '/wisaa/reports?reportId=report_A'));
});
await check('A plan version conflict requires an explicit refresh and keeps note and post-measurement drafts intact', async () => {
  const calls = []; let reads = 0;
  const view = ui({api: async (route, options) => {
    calls.push({route, options});
    if (!options) return {ok: true, data: {plans: [{id: 'plan_A', version: reads++ ? 2 : 0, title: 'خطة اصطناعية', status: 'active', payload: {planStatus: 'active', assignedTo: 'مسؤول آخر', executionLog: [{note: 'شاهد سابق'}]}}]}};
    return {ok: false, status: 409, data: {error: 'plan_changed', messageAr: 'تغيّرت نسخة الخطة؛ بقيت المدخلات'}};
  }});
  await view.context.loadSavedPlans();
  const note = view.all.find(n => n.attributes.placeholder?.startsWith('وصف شاهد التنفيذ'));
  const post = view.all.find(n => n.tag === 'textarea' && n.attributes.placeholder?.startsWith('معرف الطالب'));
  note.value = 'مسودة شاهد محلية'; post.value = 'ext:9 | طالب | 0';
  await view.click(view.button('حفظ التنفيذ'));
  assert.equal(note.value, 'مسودة شاهد محلية'); assert.equal(post.value, 'ext:9 | طالب | 0');
  assert.equal(calls.filter(c => c.options)[0].options.body.expectedVersion, 0);
  await view.click(view.button('حدّث نسخة الخطة مع الاحتفاظ بمدخلاتي'));
  assert.equal(note.value, 'مسودة شاهد محلية'); assert.equal(post.value, 'ext:9 | طالب | 0');
  await view.click(view.button('حفظ التنفيذ'));
  const saves = calls.filter(c => c.options); assert.equal(saves[1].options.body.expectedVersion, 2); assert.notEqual(saves[0].options.body.operationId, saves[1].options.body.operationId);
});
await check('Actual remeasurement editor preserves explicit student IDs and post rows across a failed retry', async () => {
  const calls = [], plan = {id: 'plan_A', version: 3, title: 'خطة اصطناعية', status: 'active', payload: {planStatus: 'active', baseline: {metrics: {maxScore: 20}}}};
  const view = ui({api: async (route, options) => {if (!options) return {ok: true, data: {plans: [plan]}}; calls.push({route, options}); return {ok: false, status: 0, data: {messageAr: 'تعذر تأكيد القياس'}};}});
  await view.context.loadSavedPlans();
  const post = view.all.find(n => n.tag === 'textarea' && n.attributes.placeholder?.startsWith('معرف الطالب'));
  post.value = 'ext:9 | طالب صفري | 0\next:10 | طالب غائب | غائب';
  await view.click(view.button('احسب فرق القياس البعدي')); await view.click(view.button('احسب فرق القياس البعدي'));
  assert.equal(calls.length, 2); assert.equal(calls[0].options.body.operationId, calls[1].options.body.operationId); assert.equal(calls[0].options.body.expectedVersion, 3);
  assert.equal(calls[0].options.body.postRecords[0].studentId, 'ext:9'); assert.equal(calls[0].options.body.postRecords[0].score, '0');
  assert.equal(post.value, 'ext:9 | طالب صفري | 0\next:10 | طالب غائب | غائب');
});
await check('Report refresh offers explicit plan/import routes without guessing an import type from its title', async () => {
  const calls = [], view = ui({api: async (route, options) => {calls.push({route, ...options}); return {ok: true, data: {}};}});
  const targets = view.context.reportRefreshTargets({sections: [{computed: false, sourceRef: 'plan:plan_A'}, {computed: true, sourceType: 'noor_import', sourceRef: 'import_A'}, {computed: true, sourceRef: 'unknown_import', heading: 'نتائج نور'}]});
  assert.equal(targets.length, 2); assert.equal(targets[0].body.planId, 'plan_A'); assert.equal(targets[1].body.sourceType, 'noor_import');
  await view.context.refreshReportSource('report_A', 2, targets[0].body); await view.context.refreshReportSource('report_A', 2, targets[0].body);
  assert.equal(calls[0].body.operationId, calls[1].body.operationId); assert.equal(calls[0].body.expectedVersion, 2);
});
await check('Page exposes a replaceable source panel and clear shared next actions for Noor and Forms', async () => {
  const page = renderWisaaAnalyticsPage(); const html = typeof page === 'string' ? page : String(page);
  assert.match(html, /id="noor-source-panel"[^>]*open/); assert.match(html, /استكشف التحليل ببيانات فصل افتراضي/); assert.match(html, /أنشئ خطة علاجية وكراسة طالب ومسودة تقرير/); assert.match(html, /wisaa-charts\.css/);
  assert.ok(!html.includes('بناء الحزمة المتصلة'));
});
await fs.mkdir(output, {recursive: true});
// Independent review regressions: retained previous views must not act on stale results.
await check('Independent: retained previous chart cannot transfer old excellence students after a new analysis starts', async () => {
  const view = ui(), tree = view.render(workbook);
  const oldCertificateButton = descendants(tree).find(n => n.tag === 'button' && n.textContent.startsWith('تعبئة المتفوقين في الشهادات'));
  assert.ok(oldCertificateButton); assert.equal(oldCertificateButton.disabled, false);
  const previousNames = view.get('cert-names').value;
  const resets = [];
  const {document} = view.context;
  document.addEventListener('wisaa:analysis-reset', event => resets.push(event.target));
  view.context.beginAnalysisRequest();
  assert.equal(resets.length, 1, 'Starting a new analysis must invalidate linked certificates once');
  assert.equal(resets[0], document);
  // The stable previous chart intentionally remains visible while the next request runs.
  assert.ok(descendants(view.get('noor-output')).includes(oldCertificateButton));
  await view.click(oldCertificateButton);
  const facts = {beforeCertificateNames: previousNames, afterCertificateNames: view.get('cert-names').value, toast: view.toasts.at(-1), embeddedButtonRetained: true};
  await fs.writeFile(path.join(output, 'stale-certificate-action.json'), JSON.stringify(facts, null, 2) + '\n');
  assert.equal(view.get('cert-names').value, previousNames, 'An embedded chart action must not transfer names from an outdated analysis revision');
});
await check('Independent: retained previous CSV button remains guarded while another analysis request is pending', async () => {
  const view = ui(), tree = view.render(workbook);
  const oldCsv = descendants(tree).find(n => n.tag === 'button' && n.textContent === 'تصدير التحليل CSV (Excel / نور)');
  view.context.beginAnalysisRequest();
  assert.ok(descendants(view.get('noor-output')).includes(oldCsv));
  await view.click(oldCsv);
  assert.equal(view.downloads.length, 0); assert.match(view.toasts.at(-1).message, /تغيّر المصدر/);
});
await check('Independent: support clipboard action works on current results but must stop on a retained prior revision', async () => {
  const view = ui(), copied = [];
  view.context.navigator.clipboard = {writeText: async text => copied.push(text)};
  view.context.window.WisaaUI = {toast: (message, tone) => view.toasts.push({message, tone})};
  const tree = view.render(workbook);
  const supportCopy = descendants(tree).find(n => n.tag === 'button' && n.textContent.startsWith('نسخ قائمة الدعم العلاجي'));
  assert.ok(supportCopy); await view.click(supportCopy); assert.equal(copied.length, 1);
  view.context.beginAnalysisRequest();
  assert.ok(descendants(view.get('noor-output')).includes(supportCopy));
  await view.click(supportCopy);
  await fs.writeFile(path.join(output, 'stale-support-copy-action.json'), JSON.stringify({clipboardWrites: copied, toast: view.toasts.at(-1), expectedWriteCount: 1}, null, 2) + '\n');
  assert.equal(copied.length, 1, 'Current support copying must work, but a later revision must invalidate the retained old action');
});
await check('Canceled Noor file read sends zero requests and preserves the newer input values', async () => {
  const calls = [], view = ui({api: async (url, request) => {calls.push({url, request}); return {ok: false, status: 503, data: {}};}});
  let finishRead; const fileRead = new Promise(resolve => {finishRead = resolve;});
  view.context.fileToBase64 = () => fileRead;
  vm.runInContext(extract(['runNoorFileAnalysis']), view.context);
  view.get('noor-file').files = [{name: 'original-noor.xlsx'}]; view.get('noor-max').value = '20'; view.get('noor-persist').checked = false;
  view.get('forms-roster').value = 'كشف Forms مستقل';
  const pending = view.context.runNoorFileAnalysis();
  view.get('noor-max').value = '100'; view.get('noor-persist').checked = true; view.context.invalidateNoorDraft();
  finishRead('ORIGINAL_FILE_BYTES'); await pending;
  assert.equal(calls.length, 0); assert.equal(view.get('noor-max').value, '100'); assert.equal(view.get('noor-persist').checked, true);
  assert.equal(view.get('forms-roster').value, 'كشف Forms مستقل');
});
await check('Superseded Forms CSV and XLSX reads send zero requests and retain current editor inputs', async () => {
  for (const extension of ['csv', 'xlsx']) {
    const calls = [], view = ui({api: async (url, request) => {calls.push({url, request}); return {ok: false, status: 503, data: {}};}});
    let finishRead; const fileRead = new Promise(resolve => {finishRead = resolve;});
    view.context.fileToBase64 = () => fileRead;
    view.get('forms-file').files = [{name: 'original-forms.' + extension, type: extension === 'csv' ? 'text/csv' : '', text: () => fileRead}];
    view.get('forms-roster').value = 'Original Student,original@example.invalid'; view.get('forms-max').value = '20'; view.get('noor-persist').checked = false;
    view.get('noor-paste-input').value = 'جدول نور مستقل';
    const pending = view.context.runFormsAnalysis();
    view.get('forms-roster').value = 'Updated Student,updated@example.invalid'; view.get('forms-max').value = '100'; view.get('noor-persist').checked = true; view.context.beginAnalysisRequest();
    finishRead('ORIGINAL_FILE_CONTENT'); await pending;
    assert.equal(calls.length, 0, extension); assert.equal(view.get('forms-roster').value, 'Updated Student,updated@example.invalid');
    assert.equal(view.get('forms-max').value, '100'); assert.equal(view.get('noor-paste-input').value, 'جدول نور مستقل');
  }
});
await check('Current Noor XLSX read sends its original maximum and persist snapshot once', async () => {
  const calls = [], view = ui({api: async (url, request) => {calls.push({url, body: request.body}); return {ok: false, status: 503, data: {}};}});
  let finishRead; const fileRead = new Promise(resolve => {finishRead = resolve;});
  view.context.fileToBase64 = () => fileRead;
  vm.runInContext(extract(['runNoorFileAnalysis']), view.context);
  view.get('noor-file').files = [{name: 'original-noor.xlsx'}]; view.get('noor-max').value = '20'; view.get('noor-persist').checked = false;
  const pending = view.context.runNoorFileAnalysis();
  // Programmatic DOM changes deliberately omit input events to isolate the immutable request snapshot.
  view.get('noor-max').value = '100'; view.get('noor-persist').checked = true;
  finishRead('ORIGINAL_FILE_BYTES'); await pending;
  assert.equal(calls.length, 1); assert.equal(calls[0].url, '/api/wisaa/import/noor');
  assert.equal(calls[0].body.fileBase64, 'ORIGINAL_FILE_BYTES'); assert.equal(calls[0].body.maxScore, 20); assert.equal(calls[0].body.persist, false);
});
await check('Current Forms CSV and XLSX reads send the original roster, maximum and persist snapshot once', async () => {
  for (const extension of ['csv', 'xlsx']) {
    const calls = [], view = ui({api: async (url, request) => {calls.push({url, body: request.body}); return {ok: false, status: 503, data: {}};}});
    let finishRead; const fileRead = new Promise(resolve => {finishRead = resolve;});
    view.context.fileToBase64 = () => fileRead;
    view.get('forms-file').files = [{name: 'original-forms.' + extension, type: extension === 'csv' ? 'text/csv' : '', text: () => fileRead}];
    view.get('forms-roster').value = 'Original Student,original@example.invalid'; view.get('forms-max').value = '20'; view.get('noor-persist').checked = false;
    const pending = view.context.runFormsAnalysis();
    view.get('forms-roster').value = 'Updated Student,updated@example.invalid'; view.get('forms-max').value = '100'; view.get('noor-persist').checked = true;
    finishRead('ORIGINAL_FILE_CONTENT'); await pending;
    assert.equal(calls.length, 1, extension); const body = calls[0].body;
    assert.equal(calls[0].url, '/api/wisaa/import/forms'); assert.equal(body[extension === 'csv' ? 'csvText' : 'fileBase64'], 'ORIGINAL_FILE_CONTENT');
    assert.equal(body.maxScore, 20); assert.equal(body.persist, false); assert.equal(body.roster.length, 1);
    assert.equal(body.roster[0].name, 'Original Student'); assert.equal(body.roster[0].email, 'original@example.invalid');
    if (extension === 'csv') assert.equal(body.provider, 'google_forms');
  }
});
const result = {schema: 'wisaa.noor-ui-v14.source-regression.v1', finishedAt: new Date().toISOString(), fixtureSha256, noBuild: true, noBrowser: true, evidenceClass: 'actual XLSX/parser/client/chart/CSV functions with synthetic DOM; not visual acceptance', counts: {passed: checks.filter(x => x.passed).length, total: checks.length}, golden, checks, sourceSha256: {client: createHash('sha256').update(code).digest('hex'), charts: createHash('sha256').update(charts).digest('hex')}};
await fs.writeFile(path.join(output, 'noor-ui-regression.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result.counts)); if (result.counts.passed !== result.counts.total) process.exitCode = 1;
