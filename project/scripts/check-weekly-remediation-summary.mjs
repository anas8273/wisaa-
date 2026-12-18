import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {setImmediate} from 'node:timers/promises';
import vm from 'node:vm';
import {patchIndependentReassessmentClient} from '../cloudflare/published81/independent-reassessment-client.mjs';

// Execute the patched classroom client through its real plan-load and copy handlers.
// DOM, teacher authorization, and clipboard are deterministic test doubles.
const snapshot = new URL('../static-snapshot/assets/classroom-remediation.js', import.meta.url);
const source = process.argv[2]
  ? await readFile(process.argv[2], 'utf8')
  : patchIndependentReassessmentClient(await readFile(snapshot, 'utf8'));

class TestElement {
  nodes = new Map();
  classList = {add() {}};
  isConnected = true;
  dataset = {};
  value = '';
  textContent = '';
  disabled = false;
  markup = '';

  set innerHTML(markup) {
    for (const node of this.nodes.values()) node.isConnected = false;
    this.nodes.clear();
    this.markup = markup;
  }

  get innerHTML() { return this.markup; }

  querySelector(selector) {
    if (this.nodes.has(selector)) return this.nodes.get(selector);
    const [marker] = selector.match(/data-[\w-]+|name=[\w-]+|type=submit/) ?? [];
    if (!marker || !this.markup.includes(marker.replace('=', '="'))) return null;
    const node = new TestElement();
    if (marker === 'data-rem-issue') node.markup = this.markup;
    if (marker === 'data-rem-week-manual') node.hidden = true;
    this.nodes.set(selector, node);
    return node;
  }

  after() {}
  addEventListener() {}
  setAttribute() {}
  focus() { this.focused = true; }
  select() { this.selected = true; }
}

const privateValues = [
  'learner-name-private', 'learner-id-private', 'class-name-private',
  'assignment-title-private', 'criterion-private', 'https://example.test/private-link',
  'teacher-name-private', 'school-name-private',
];
const group = {
  scope: 'group', eligible: true, grade: 'g6', subject: 'math',
  className: privateValues[2], criteria: privateValues[4],
  skills: ['جمع الكسور', 'مقارنة الكسور', 'قراءة خط الأعداد', 'مهارة رابعة'].map(name => ({name})),
  targetStudents: [{id: privateValues[1], name: privateValues[0], url: privateValues[5]}],
};

async function render(plan = group, options = {}) {
  const host = new TestElement();
  const writes = [];
  const calls = [];
  let current = true;
  let allowed = options.allowed !== false;
  let authorizations = 0;
  const navigator = options.unavailable ? {} : {clipboard: {
    async writeText(text) {
      if (options.denied) throw Error('clipboard permission denied');
      writes.push(text);
    },
  }};
  const context = {window: {}, navigator, crypto, document: {createElement: () => new TestElement()}};
  vm.runInNewContext(source, context, {filename: 'easy-remediation.js'});
  const api = async (route, options) => {
    calls.push([route, options?.method ?? 'GET']);
    return route.includes('/followups') ? {followups: [], offset: 0, total: 0} : plan;
  };
  await context.window.NafsRemediation.mount(host, {
    api,
    r: {
      assignment: {id: 'test-assignment', title: privateValues[3]}, students: group.targetStudents,
      teacher: {name: privateValues[6], school: privateValues[7]},
    },
    studentId: options.studentId,
    current: () => current,
    paidAction: async (execute, {assignmentId}) => {
      authorizations++;
      assert.equal(assignmentId, 'test-assignment');
      if (options.beforeAuthorize) await options.beforeAuthorize();
      if (allowed && (options.trialAssignmentId === undefined || options.trialAssignmentId === assignmentId)) {
        await execute();
      }
    },
  });
  await host.querySelector('[data-rem-load]').onclick();
  await setImmediate();
  assert(host.innerHTML.includes('data-rem-refresh'), host.innerHTML);
  return {
    host, writes, calls,
    authorizations: () => authorizations,
    revoke: () => { allowed = false; },
    leave: () => { current = false; },
    copy: host.querySelector('[data-rem-week-copy]'),
    field: host.querySelector('[data-rem-week-text]'),
    manual: host.querySelector('[data-rem-week-manual]'),
    status: host.querySelector('[data-rem-week-status]'),
  };
}

const authorized = await render();
assert.match(authorized.host.innerHTML, /خطة الأسبوع للمشاركة دون أسماء/);
assert(authorized.host.innerHTML.includes(privateValues[0]), 'private data was present in the source plan');
assert.equal(authorized.field.value, '');
await authorized.copy.onclick();
assert.equal(authorized.authorizations(), 1);
assert.equal(authorized.writes.length, 1);
const [shared] = authorized.writes;
assert.match(shared, /السادس الابتدائي · الرياضيات/);
assert.match(shared, /١\. جمع الكسور\n٢\. مقارنة الكسور\n٣\. قراءة خط الأعداد/);
assert(!shared.includes('مهارة رابعة'));
for (const value of privateValues) assert(!shared.includes(value), value);
assert.match(shared, /ورقة النشاط.*\n.*لعبة المهارات المستهدفة.*\n.*قياس متابعة دون تلميحات/);
assert.match(shared, /الطلاب الذين سلّموا القياسين ونسبة إجاباتهم الصحيحة قبل الدعم وبعده/);
assert.match(shared, /اترك المقارنة معلّقة.*نفدت البدائل/);
assert.equal(authorized.status.textContent, 'نُسخت خطة الأسبوع.');
assert.deepEqual(authorized.calls, [
  ['/assignments/test-assignment/remediation', 'GET'],
  ['/assignments/test-assignment/followups?offset=0', 'GET'],
]);

for (const options of [{denied: true}, {unavailable: true}]) {
  const fallback = await render(group, options);
  await fallback.copy.onclick();
  assert.equal(fallback.authorizations(), 1);
  assert.equal(fallback.writes.length, 0);
  assert.equal(fallback.manual.hidden, false);
  assert.equal(fallback.field.value, shared);
  assert(fallback.field.focused && fallback.field.selected);
  assert.match(fallback.status.textContent, /يمكنك نسخه يدويًا/);
  fallback.revoke();
  await fallback.copy.onclick();
  assert.equal(fallback.authorizations(), 2);
  assert.equal(fallback.field.value, '');
  assert.equal(fallback.manual.hidden, true);
  assert.equal(fallback.status.textContent, '');
}

const unauthorized = await render(group, {allowed: false});
await unauthorized.copy.onclick();
assert.equal(unauthorized.authorizations(), 1);
assert.equal(unauthorized.writes.length, 0);
assert.equal(unauthorized.field.value, '');
assert.equal(unauthorized.manual.hidden, true);

const otherTrial = await render(group, {trialAssignmentId: 'other-assignment'});
await otherTrial.copy.onclick();
assert.equal(otherTrial.authorizations(), 1);
assert.deepEqual(otherTrial.writes, []);
assert.equal(otherTrial.field.value, '');

const exactTrial = await render(group, {trialAssignmentId: 'test-assignment'});
await exactTrial.copy.onclick();
assert.deepEqual(exactTrial.writes, [shared]);

let authorize;
const stale = await render(group, {beforeAuthorize: () => new Promise(resolve => { authorize = resolve; })});
const pending = stale.copy.onclick();
await stale.copy.onclick();
assert.equal(stale.authorizations(), 1, 'copy requests do not overlap');
stale.leave();
authorize();
await pending;
assert.equal(stale.writes.length, 0);
assert.equal(stale.field.value, '');

for (const [plan, options] of [
  [{...group, eligible: false}, {}],
  [{...group, skills: []}, {}],
  [{...group, skills: [{name: ' '}]}, {}],
  [{...group, scope: 'student'}, {studentId: privateValues[1]}],
]) {
  const result = await render(plan, options);
  assert.equal(result.copy, null, `unexpected share action for scope ${plan.scope}`);
}

console.log(JSON.stringify({
  passed: true,
  evidence: 'Actual patched plan and copy handlers with deterministic DOM, role and clipboard fixtures.',
  checks: ['scoped eligibility','authorized aggregate payload','clipboard denied or unavailable','revoked access','exact trial assignment','stale or overlapping copy'],
}));
