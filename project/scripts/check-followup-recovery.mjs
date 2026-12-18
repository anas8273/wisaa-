import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {transform} from 'esbuild';
import {Miniflare} from 'miniflare';
import {patchSkillEnrichmentFollowup} from '../cloudflare/published81/skill-enrichment.mjs';
import {review81Statements} from './generate-review81-schema.mjs';

const built = process.argv.includes('--built');
const output = process.argv.slice(2).find(value => value !== '--built');
let script = (await transform(patchSkillEnrichmentFollowup(await fs.readFile('cloudflare/published81/learning-followup.js', 'utf8')), {minify: true, target: 'es2022'})).code;
let workerSha256 = null;
if (built) {
  const worker = await fs.readFile('dist/server/index.js', 'utf8');
  workerSha256 = createHash('sha256').update(worker).digest('hex');
  const mf = new Miniflare({cf:false,telemetry:{enabled:false},modules: true, script: worker, compatibilityDate: '2026-05-22', d1Databases: {DB: 'followup-recovery-isolated-check'}, bindings: {NAFS_REVIEW81_PRIVATE: '1', REVIEW81_OWNER_EMAIL: 'owner@example.test'}});
  try {
    const db = await mf.getD1Database('DB');
    for (const sql of (await review81Statements({includeSeeds: true})).statements) await db.prepare(sql).run();
    const response = await mf.dispatchFetch('https://followup-recovery.test/review-learning-followup.js', {headers: {'oai-authenticated-user-id': 'followup-local-fixture', 'oai-authenticated-user-email': 'owner@example.test'}});
    assert.equal(response.status, 200);
    script = await response.text();
  } finally {await mf.dispose();}
}

class Node {
  constructor() {this.isConnected = true; this.value = ''; this.disabled = false; this.textContent = ''; this._html = ''; this.nodes = new Map(); this.listeners = new Map();}
  set innerHTML(value) {
    this._html = value;
    for (const node of this.nodes.values()) node.isConnected = false;
    this.nodes.clear();
    if (value.includes('data-followup-retry-links')) this.nodes.set('[data-followup-retry-links]', new Node());
  }
  get innerHTML() {return this._html;}
  setAttribute() {}
  addEventListener(type, callback) {this.listeners.set(type, callback);}
  focus() {}
  querySelector(selector) {return this.nodes.get(selector) || null;}
  querySelectorAll() {return [...this.nodes.values()];}
  append(node) {this.child = node; this.nodes.set('[data-personal-followup]', node);}
  dispatchClick() {
    // DOM dispatch clears currentTarget as soon as the listener returns its
    // promise. It does not remain available during the async continuation.
    const event = {currentTarget: this};
    const pending = this.listeners.get('click')(event);
    event.currentTarget = null;
    return pending;
  }
}
function panelNode() {
  const panel = new Node();
  // The full mounted code writes innerHTML first. This test DOM supplies the
  // resulting fields on demand, retaining dynamic retry-button replacement.
  const originalQuery = panel.querySelector.bind(panel);
  panel.querySelector = selector => {
    if (originalQuery(selector)) return originalQuery(selector);
    if (/^\[data-followup-/.test(selector) || selector === 'h3') panel.nodes.set(selector, new Node());
    return originalQuery(selector);
  };
  return panel;
}
function deferred() {let resolve, reject; const promise = new Promise((done, fail) => {resolve = done; reject = fail;}); return {promise, resolve, reject};}
function fixture() {
  const requests = [], pending = [], storage = new Map();
  let current = true;
  const window = {addEventListener() {}, NafsOutcome: {resourceLinks: () => ({skillURL: '/#improvement/g3/math/test'})}};
  const context = vm.createContext({window, console, Date, Map, Set, URL, AbortSignal, queueMicrotask, location: {hash: '#progress'}, localStorage: {getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value)}, document: {readyState: 'loading', addEventListener() {}, createElement: panelNode, querySelector: () => null, querySelectorAll: () => []}, fetch: (url, options) => {requests.push({url, options}); const gate = deferred(); pending.push(gate); return gate.promise;}});
  vm.runInContext(script, context);
  const host = new Node();
  const skill = {grade: 'g3', subject: 'math', name: 'استخدام خاصية الإبدال', skillId: 'commutative', needsSupport: true};
  const panel = window.NafsLearningFollowup.mount(host, [skill], {current: () => current, catalogError: true});
  const retry = () => panel.querySelector('[data-followup-handoff]').querySelector('[data-followup-retry-links]');
  return {panel, retry, requests, pending, setCurrent: value => {current = value;}};
}
const checks = [];
{
  const f = fixture(), button = f.retry(), text = f.panel.querySelector('[data-followup-text]');
  text.value = 'تفسير الطالب الذي يجب ألا يضيع عند فشل الشبكة';
  const failed = button.dispatchClick();
  assert.equal(button.disabled, true);
  f.pending[0].reject(new Error('offline'));
  await failed;
  assert.equal(button.disabled, false, 'Retry must be usable after rejection even though event.currentTarget is null');
  assert.equal(text.value, 'تفسير الطالب الذي يجب ألا يضيع عند فشل الشبكة');
  assert.match(f.panel.querySelector('[data-followup-status]').textContent, /بقي نص تطبيقك/);
  const retry = button.dispatchClick();
  assert.equal(f.requests.length, 2, 'The second retry performs a fresh request after the first rejection');
  f.pending[1].resolve({ok: true, json: async () => ({questions: [], units: []})});
  await retry;
  assert.equal(f.retry(), null, 'Successful retry replaces the obsolete error action');
  assert.equal(button.isConnected, false);
  assert.equal(text.value, 'تفسير الطالب الذي يجب ألا يضيع عند فشل الشبكة');
  checks.push('Rejected catalog retry restores its button and preserves the draft; a second retry succeeds and safely replaces the disconnected action');
}
{
  const f = fixture(), button = f.retry();
  const pending = button.dispatchClick();
  f.setCurrent(false);
  f.pending[0].reject(new Error('late network failure'));
  await pending;
  assert.equal(button.disabled, false);
  assert.doesNotMatch(f.panel.querySelector('[data-followup-status]').textContent, /لم يكتمل تحميل الروابط/);
  checks.push('A late rejected retry does not write an error into a different route and does not throw during button cleanup');
}
{
  const f = fixture(), button = f.retry();
  const pending = button.dispatchClick();
  f.pending[0].resolve({ok: false, json: async () => ({})});
  await pending;
  assert.equal(button.disabled, false);
  assert.match(f.panel.querySelector('[data-followup-status]').textContent, /يمكنك المحاولة مجددًا/);
  checks.push('Non-success HTTP responses leave a usable retry action, not a permanently disabled control');
}
const report = {recordedAt: new Date().toISOString(), passed: true, groups: checks.length, evidenceType: 'simulated-browser', checks, builtAsset: built, workerSha256, scope: 'The complete mounted follow-up module with DOM currentTarget lifetime modeled explicitly; this is not a real-browser, hosted identity, or physical-device acceptance.'};
if (output) {await fs.mkdir(path.dirname(path.resolve(output)), {recursive: true}); await fs.writeFile(output, JSON.stringify(report, null, 2) + '\n');}
console.log(JSON.stringify(report));
