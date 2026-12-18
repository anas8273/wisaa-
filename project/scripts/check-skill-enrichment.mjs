// Execute the real patched follow-up handlers with a minimal DOM. This checks
// task coverage and saved work; it does not claim a browser/device subject review.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {build, transform} from 'esbuild';
import {parse} from 'acorn';
import {Miniflare} from 'miniflare';
import {review81Statements} from './generate-review81-schema.mjs';
import {buildSkillEnrichment, patchSkillEnrichmentFollowup} from '../cloudflare/published81/skill-enrichment.mjs';
import {patchOutcomeStudentContext} from '../cloudflare/published81/student-journey.mjs';
import {files as outcomeAssets} from '../cloudflare/published81/modules/outcome-assets.js';

const root = path.resolve(import.meta.dirname, '..');
const builtMode = process.argv.includes('--built');
const output = path.resolve(process.argv.find((arg, index) => index > 1 && !arg.startsWith('--')) || '.sites-runtime/skill-enrichment-checks.json');
const source = await fs.readFile(path.join(root, 'cloudflare/published81/learning-followup.js'), 'utf8');
let script = patchSkillEnrichmentFollowup(source);
parse(script, {ecmaVersion: 'latest'});
assert.throws(() => patchSkillEnrichmentFollowup(script), /boundary_changed/);
const definition = parse(buildSkillEnrichment.toString(), {ecmaVersion: 'latest'}).body[0];
const familyObject = definition.body.body.filter(node => node.type === 'VariableDeclaration').flatMap(node => node.declarations).find(node => node.id.name === 'families').init;
for (const property of familyObject.properties) {
  const names = property.value.elements.flatMap(row => row.elements[0].elements.map(name => name.value));
  assert.equal(new Set(names).size, names.length, 'Duplicate explicit task mapping in ' + property.key.name);
}
const compiled = await build({stdin: {contents: "import './cloudflare/published81/modules/growth-entry.js';import {nafsQuestionBank as questions,nafsActivityBank as units} from './cloudflare/published81/modules/worker-v46.js';import {registerAdditionalQuestions} from './cloudflare/published81/question-variety.mjs';registerAdditionalQuestions(questions,units);export {questions};", resolveDir: root}, write: false, bundle: true, platform: 'node', format: 'esm', plugins: [{name: 'isolated-content-env', setup(b) {b.onResolve({filter: /^cloudflare:workers$/}, () => ({path: 'env', namespace: 'test'})); b.onLoad({filter: /.*/, namespace: 'test'}, () => ({contents: 'export const env={};'}));}}]});
const {questions} = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const skills = [...new Map(questions.map(q => [[q.grade, q.subject, q.skill].join('/'), {grade: q.grade, subject: q.subject, skillId: q.skillId || 'skill-' + q.id, name: q.skill, anchorId: q.id}])).values()];
const coverage = skills.map(skill => {
  const task = buildSkillEnrichment(skill);
  assert(task, 'Unmapped skill: ' + [skill.grade, skill.subject, skill.name].join('/'));
  assert.equal(task.kind, 'enrichment'); assert.equal(task.grading, 'self-review-only');
  assert.equal(task.criteria.length, 3); assert.equal(new Set(task.criteria).size, 3);
  assert(task.task.length > 60 && task.criteria.every(row => row.length > 15));
  return {...skill, familyId: task.familyId};
});
assert(coverage.length >= 259, 'The assembled bank must retain the baseline skill paths.');
assert.equal(buildSkillEnrichment({grade: 'g3', subject: 'science', name: 'الخلية النباتية'}), null);
assert.equal(buildSkillEnrichment({grade: 'g6', subject: 'math', name: 'غير موجودة'}), null);
const requiredTasks = [
  [{grade: 'g3', subject: 'math', name: 'استخدام خاصية الإبدال'}, /عملية طرح/],
  [{grade: 'g6', subject: 'math', name: 'تطبيق القاسم المشترك الأكبر'}, /١٨ قلمًا و٢٤ دفترًا/],
  [{grade: 'g9', subject: 'math', name: 'حل معادلة تربيعية بالتحليل'}, /جذراها ٢ و٥/],
  [{grade: 'g3', subject: 'reading', name: 'الأضداد'}, /ضدها المناسب/],
  [{grade: 'g9', subject: 'reading', name: 'المقارنة بين أدلة نصين'}, /نصين|النصين/],
  [{grade: 'g9', subject: 'science', name: 'الأرض والفضاء'}, /الفصول/],
  [{grade: 'g9', subject: 'science', name: 'تفسير البيانات'}, /ارتباط/],
  [{grade: 'g9', subject: 'science', name: 'استنتاج الحرارة النوعية من قياس مضبوط'}, /حرارتيهما النوعيتين/],
];
for (const [skill, expectation] of requiredTasks) assert.match(buildSkillEnrichment(skill).task, expectation);

// Exercise the string-embedded helper after minification too. Function names
// inside a compiled module must not break names used in the runtime template.
const module = await build({entryPoints: [path.join(root, 'cloudflare/published81/skill-enrichment.mjs')], write: false, bundle: true, platform: 'node', format: 'esm', minify: true});
const minifiedModule = await import('data:text/javascript;base64,' + Buffer.from(module.outputFiles[0].text).toString('base64'));
const minifiedPatched = minifiedModule.patchSkillEnrichmentFollowup(source);
parse(minifiedPatched, {ecmaVersion: 'latest'});
script = (await transform(minifiedPatched, {minify: true, target: 'es2022'})).code;
let workerSha256 = null;
if (builtMode) {
  const worker = await fs.readFile(path.join(root, 'dist/server/index.js'), 'utf8');
  workerSha256 = createHash('sha256').update(worker).digest('hex');
  const mf = new Miniflare({cf:false,telemetry:{enabled:false},modules: true, script: worker, compatibilityDate: '2026-05-22', d1Databases: {DB: 'skill-enrichment-isolated-check'}, bindings: {NAFS_REVIEW81_PRIVATE: '1', REVIEW81_OWNER_EMAIL: 'owner@example.test'}});
  try {
    const db = await mf.getD1Database('DB');
    for (const sql of (await review81Statements({includeSeeds: true})).statements) await db.prepare(sql).run();
    const response = await mf.dispatchFetch('https://enrichment.test/review-learning-followup.js', {headers: {'oai-authenticated-user-id': 'enrichment-local-fixture', 'oai-authenticated-user-email': 'owner@example.test'}});
    assert.equal(response.status, 200, 'Built follow-up asset unavailable');
    script = await response.text();
    parse(script, {ecmaVersion: 'latest'});
  } finally {await mf.dispose();}
}

class Node {
  constructor() {this.isConnected = true; this.value = ''; this.disabled = false; this.textContent = ''; this._html = ''; this.nodes = new Map(); this.attributes = {};}
  set innerHTML(value) {this._html = value; if (value.includes('<details')) this.nodes.set('details', new Node()); else this.nodes.delete('details');}
  get innerHTML() {return this._html;}
  setAttribute(name, value) {this.attributes[name] = value;}
  addEventListener() {}
  focus() {this.focused = true;}
  querySelector(selector) {return this.nodes.get(selector) || null;}
  querySelectorAll() {return [...this.nodes.values()];}
  append(node) {this.child = node; this.nodes.set('[data-personal-followup]', node);}
}
function panelNode() {
  const panel = new Node();
  for (const name of ['skill', 'text', 'date', 'status', 'form', 'save', 'load', 'task', 'rubric', 'reference', 'handoff', 'due']) panel.nodes.set('[data-followup-' + name + ']', new Node());
  panel.nodes.set('h3', new Node()); return panel;
}
function runtime(storage = new Map()) {
  const listeners = new Map(), session = {authenticated: true, scope: 'account-' + 'a'.repeat(64), isCurrent: () => true};
  const learning = {answers: {}, sessions: []};
  const context = vm.createContext({console, Date, Map, Set, URL, AbortSignal, queueMicrotask, location: {hash: '#progress'}, localStorage: {getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value)}, document: {readyState: 'loading', addEventListener() {}, createElement: panelNode, querySelector: () => null, querySelectorAll: () => []}, window: {nafsSession: session, nafsLearning: {getState: () => learning}, addEventListener: (name, fn) => listeners.set(name, fn)}});
  vm.runInContext(script, context);
  return {api: context.window.NafsLearningFollowup, context, session, storage, learning, listeners};
}
const selected = [
  {grade: 'g3', subject: 'math', skillId: 'skill-property', name: 'استخدام خاصية الإبدال', needsSupport: false},
  {grade: 'g3', subject: 'reading', skillId: 'skill-antonyms', name: 'الأضداد', needsSupport: false},
];
const r = runtime();
assert.equal(r.api.version, 'published81-personal-followup-v2', 'Built asset lacks enrichment integration');
for (const skill of skills) assert.equal(JSON.stringify(r.api.buildSkillEnrichment(skill)), JSON.stringify(buildSkillEnrichment(skill)), 'Built task differs from reviewed source: ' + skill.name);
assert.equal(r.api.rubricFor({...selected[0], needsSupport: true}).kind, 'remediation');
assert.equal(r.api.rubricFor(selected[0]).kind, 'enrichment');
assert.equal(r.api.rubricFor({...selected[0], needsSupport: true, supportReason: 'initial'}).kind, 'initial');
assert.doesNotMatch(r.api.taskFor({...selected[0], needsSupport: true, supportReason: 'initial'}), /التي أخطأت|صحح الخطأ/);
assert.equal(r.api.rubricFor({...selected[0], needsSupport: true, supportReason: 'independent'}).kind, 'independent');
assert.match(r.api.taskFor({...selected[0], needsSupport: true, supportReason: 'independent'}), /دون فتح التلميح/);
assert.equal(r.api.rubricFor({...selected[0], name: 'مهارة مستقبلية غير موجودة'}).kind, 'reflection');
assert.match(r.api.taskFor({...selected[0], name: 'مهارة مستقبلية غير موجودة'}), /لم تُضف مهمة إثرائية/);

const anchor = {id: 'assessment-anchor', grade: 'g3', subject: 'math', skill: selected[0].name, skillId: selected[0].skillId};
const freshAssessment = {grade: anchor.grade, subject: anchor.subject, mode: 'test', score: 2, total: 2, assisted: 0, focus: {purpose: 'assessment', questionId: anchor.id}};
for (const [history, assessment, heading] of [
  ['review', freshAssessment, 'وسّع فهمك بمهمة تطبيقية'],
  ['extend', {...freshAssessment, score: 1}, 'صحّح الفكرة ثم طبّقها'],
  ['extend', {...freshAssessment, assisted: 1}, 'فسّر الفكرة دون تلميح'],
  ['extend', {...freshAssessment, focus: {...freshAssessment.focus, repeat: true}}, 'طبّق الفكرة على مثال جديد'],
  ['review', null, 'صحّح الفكرة ثم طبّقها'],
]) {
  const planRun = runtime();
  const host = new Node();
  planRun.context.location.hash = '#improvement/g3/math/' + anchor.id;
  planRun.context.document.querySelector = selector => selector === '#learningArea .improve-followup' ? host : null;
  planRun.context.window.nafsLearning.context = () => ({bank: {questions: [anchor]}});
  // The routed planner always includes the practice and reassessment lists,
  // including an empty list when the skill has no independent follow-up.
  const plan = {
    anchor, grade: anchor.grade, subject: anchor.subject, evidence: {status: history},
    baseQuestions: [anchor], questions: [anchor], practiceIds: [anchor.id],
    reassessmentIds: [], independent: false, freshAlternativeCount: 0,
  };
  planRun.context.window.NafsImprovementCore = {plan: () => plan};
  planRun.learning.sessions = [...(assessment ? [assessment] : []), {...freshAssessment, score: 0, subject: 'reading'}];
  planRun.api.scanPlan();
  assert.equal(host.child.querySelector('h3').textContent, heading);
}
assert(r.api.limits.records >= skills.length);
const host = new Node(), panel = r.api.mount(host, selected);
const field = name => panel.querySelector('[data-followup-' + name + ']');
assert.match(field('task').textContent, /خاصية الإبدال/);
assert.match(field('rubric').innerHTML, /لا يُصحح آليًا ولا يمنح درجة إتقان/);
field('text').value = '   '; field('form').onsubmit({preventDefault() {}});
assert.equal(Object.keys(r.api.read().state.records).length, 0);
assert.match(field('status').textContent, /اكتب تطبيقًا/);
field('text').value = '٣ + ٤ = ٤ + ٣، و٢ × ٥ = ٥ × ٢. يمكن أخذ أربع كرات من سبع، ولا يمكن أخذ سبع من أربع فقط.';
field('form').onsubmit({preventDefault() {}});
assert.equal(Object.keys(r.api.read().state.records).length, 1);
const savedText = field('text').value;
field('skill').value = '1'; field('skill').onchange();
assert.match(field('task').textContent, /ضدها المناسب/);
assert.match(field('rubric').innerHTML, /ضدًا مناسبًا/);
assert.equal(field('text').value, '');
field('text').value = 'هادئ ضدها صاخب. تغير وصف المكتبة من مكان هادئ إلى مكان صاخب.';
field('form').onsubmit({preventDefault() {}});
field('skill').value = '0'; field('skill').onchange();
assert.equal(field('text').value, savedText);
assert.equal(Object.keys(r.api.read().state.records).length, 2);
assert.deepEqual(r.learning, {answers: {}, sessions: []});

const givenPassage = {title: '<نص اختبار>', body: 'نص فعلي <script> لا يعامل كترميز.'};
const outcomeSkill = {...selected[1], wrong: 0, unanswered: 0, total: 1, correct: 1, questionIds: ['read-q']};
r.context.window.NafsOutcome = {analysis: () => ({skills: [outcomeSkill]}), resourceLinks: () => null};
let outcome = r.api.skillsForOutcome({questions: [{id: 'read-q', passage: givenPassage}], answers: {'read-q': {choice: 0, assisted: true}}}, {total: 1}, null);
assert.equal(outcome[0].supportReason, 'independent'); assert.equal(outcome[0].needsSupport, true);
assert.equal(outcome[0].reference.body, givenPassage.body);
const refPanel = r.api.mount(new Node(), outcome);
assert.match(refPanel.querySelector('[data-followup-reference]').innerHTML, /&lt;script&gt;/);
assert.doesNotMatch(refPanel.querySelector('[data-followup-reference]').innerHTML, /<script>/);
outcome = r.api.skillsForOutcome({questions: [{id: 'read-q', passage: givenPassage}], answers: {'read-q': {choice: 0}}, hints: {'read-q': true}}, {total: 1}, null);
assert.equal(outcome[0].supportReason, 'independent');
// Assistance attached to another question or later global history must not
// retroactively change a completed independent answer.
r.learning.assistance = {'read-q': {time: Date.now()}};
outcome = r.api.skillsForOutcome({questions: [{id: 'read-q', passage: givenPassage}], answers: {'read-q': {choice: 0}}, hints: {'other-q': true}}, {total: 1}, null);
assert.equal(outcome[0].supportReason, 'extend');
{
  const outcomeRun=runtime();
  vm.runInContext(patchOutcomeStudentContext(outcomeAssets['/easy-outcome.js'].body),outcomeRun.context);
  const questions=['first-right','later-missing','later-wrong'].map(id=>({
    id,grade:'g6',subject:'reading',skill:'الاستنتاج',skillId:'one-skill',
    question:'سؤال '+id,correct:0,options:['أ','ب','ج','د'],passage:{title:id,body:'سياق '+id},
  }));
  const catalog={questions,units:[]};
  for(const [answers,reason,target] of [
    [{'first-right':0,'later-wrong':1},'review','later-wrong'],
    [{'first-right':0,'later-wrong':0},'incomplete','later-missing'],
    [{'first-right':0,'later-missing':0,'later-wrong':0},'extend','first-right'],
  ]){
    const input={questions,answers},model=outcomeRun.context.window.NafsOutcome.analysis(questions,answers);
    const [skill]=outcomeRun.api.skillsForOutcome(input,model,catalog);
    assert.equal(skill.supportReason,reason);
    assert.equal(skill.reference.body,'سياق '+target);
    assert.equal(skill.links.skillURL,'/#improvement/g6/reading/'+target);
  }
  const complete=Object.fromEntries(questions.map(q=>[q.id,{choice:0}]));
  for(const assistance of [
    {answers:{...complete,'later-missing':{choice:0,assisted:true}}},
    {hints:{'later-missing':true}},
    {assistedIds:['later-missing']},
  ]){
    const input={questions,answers:complete,...assistance};
    const model=outcomeRun.context.window.NafsOutcome.analysis(questions,input.answers,input);
    const [skill]=outcomeRun.api.skillsForOutcome(input,model,catalog);
    assert.equal(skill.supportReason,'independent');
    assert.equal(skill.reference.body,'سياق later-missing');
    assert.equal(outcomeRun.context.window.NafsOutcome.resourceLinks(model.skills[0],catalog).skillURL,skill.links.skillURL);
    assert.equal(skill.links.skillURL,'/#improvement/g6/reading/later-missing');
  }
}
r.context.window.nafsLearning.context = () => ({bank: {questions: [{id: 'read-ref', passage: 'passage-id'}], passages: {'passage-id': givenPassage}}});
assert.equal(r.api.referenceForQuestions([{id: 'read-ref'}]).body, givenPassage.body);
const exposed = [];
r.context.window.nafsLearning.markExposure = ids => exposed.push(...ids);
const inlineReference = r.api.referenceForQuestions([{id: 'inline-reading', question: 'النص الأول: وصف. النص الثاني: وصف آخر.'}]);
assert.equal(inlineReference.kind, 'question');
const inlinePanel = r.api.mount(new Node(), [{...selected[1], reference: inlineReference}]);
const details = inlinePanel.querySelector('[data-followup-reference]').querySelector('details');
assert.deepEqual(exposed, []);
details.open = true; details.ontoggle();
assert.deepEqual(exposed, ['inline-reading']);
vm.runInContext(await fs.readFile(path.join(root, 'static-snapshot/assets/nafs-text.js'), 'utf8'), r.context);
const mathPanel = r.api.mount(new Node(), [{grade: 'g9', subject: 'math', name: 'حل معادلات القيمة المطلقة', needsSupport: false}]);
assert.match(mathPanel.querySelector('[data-followup-task]').innerHTML, /nafs-math/);
assert.match(mathPanel.querySelector('[data-followup-task]').innerHTML, /unicode-bidi:isolate-override/);

const reloaded = runtime(r.storage), panel2 = reloaded.api.mount(new Node(), selected);
assert.equal(panel2.querySelector('[data-followup-text]').value, savedText);
assert.match(panel2.querySelector('[data-followup-status]').textContent, /استعدنا تطبيقك/);
assert.match(panel2.querySelector('[data-followup-rubric]').innerHTML, /في الطرح/);
const currentRecord = reloaded.api.findRecord(reloaded.api.read().state, selected[0]).record;
const changed = reloaded.api.saveRecord(selected[0], {text: 'تعديل من تبويب آخر', reviewOn: ''}, {expectedUpdatedAt: currentRecord.updatedAt, expectedKey: reloaded.api.scope().key});
assert(changed.ok);
panel2.querySelector('[data-followup-text]').value = 'نص أقدم لم يوافق صاحبه على استبدال العمل الأحدث';
panel2.querySelector('[data-followup-form]').onsubmit({preventDefault() {}});
assert.match(panel2.querySelector('[data-followup-status]').textContent, /تبويب آخر/);
assert.equal(reloaded.api.findRecord(reloaded.api.read().state, selected[0]).record.text, 'تعديل من تبويب آخر');
reloaded.session.scope = 'account-' + 'b'.repeat(64);
panel2.querySelector('[data-followup-form]').onsubmit({preventDefault() {}});
assert.match(panel2.querySelector('[data-followup-status]').textContent, /تغيّر الحساب/);
assert.equal(Object.keys(reloaded.api.read().state.records).length, 0);

const completeStore = runtime();
for (const skill of skills) {
  const saved = completeStore.api.saveRecord(skill, {text: 'تطبيق شخصي لمهارة ' + skill.name, reviewOn: ''}, {expectedKey: completeStore.api.scope().key});
  assert.equal(saved.ok, true, 'Cannot save work for ' + skill.name);
}
assert.equal(Object.keys(runtime(completeStore.storage).api.read().state.records).length, skills.length);

const result = {passed: true, checkedAt: new Date().toISOString(), builtMode, workerSha256, scope: builtMode ? 'Actual built worker asset served using an isolated D1 database and local fixture identity, then executed in a simulated DOM; every served task compared with the reviewed source.' : 'Explicit task mapping against complete current bank; patched and minified follow-up handlers in isolated DOM; no subject-expert or physical-device acceptance.', skills: coverage.length, taskFamilies: new Set(coverage.map(row => row.familyId)).size, checks: ['Every current skill name has an explicit mapped extension task and three criteria; unknown/invalid paths do not silently acquire a generated task.', 'Targeted content checks distinguish broad skill names such as seasons, correlation, heat capacity and algebra.', 'Minified module and minified browser script retain all runtime functions.', 'Initial, assisted, incomplete, remediation and enrichment states use distinct directions without inventing an error or altering old assistance.', 'Whitespace-only submissions are rejected; actual work saves, restores after reload and follows the selected skill.', 'Stale cross-tab writes and changed-account writes are rejected without overwriting current work.', 'The current account can save and reload a record for every skill in the assembled bank.', 'Reading passages and inline contexts render escaped text; opening an inline question marks exposure without assistance or scoring.', 'Saving open-response practice never changes learning answers or scored sessions.'], coverage, limits: ['A written task is not automatically graded; criteria support self-review or teacher review.', 'A simulated DOM does not establish mobile layout, keyboard behavior or full browser acceptance.', 'The authored tasks are curriculum-specific extensions, not official questions or psychometrically equated measurements.']};
await fs.mkdir(path.dirname(output), {recursive: true});
await fs.writeFile(output, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({passed: result.passed, skills: result.skills, taskFamilies: result.taskFamilies, checks: result.checks.length, output}));
