// Entry navigation and control regressions against the actual SSR and client source.
// Node VM DOM stubs only; does not prove visual/browser/hosted acceptance.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {renderStartExperience, renderHomeV12} from '../cloudflare/published81/wisaa/start-experience.mjs';
import {renderLanding} from '../cloudflare/published81/wisaa/site-landing.mjs';

const project = path.resolve(import.meta.dirname, '..');
const out = path.resolve(project, '../evidence/implementation-v12/start-experience');
const source = await fs.readFile(path.join(project, 'cloudflare/published81/wisaa/site-client.js'), 'utf8');
const body = renderStartExperience({home: true});
const home = renderHomeV12();
const landing = renderLanding();
const checks = [];
const test = (id, description, fn) => { fn(); checks.push({id, description, status: 'pass'}); console.log('PASS ' + id + ' ' + description); };
const attrs = text => Object.fromEntries([...text.matchAll(/([\w-]+)="([^"]*)"/g)].map(m => [m[1], m[2]]));
const links = html => [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map(m => ({...attrs(m[1]), text: m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()}));

class Control {
  constructor(attributes = {}) { this.attributes = {...attributes}; this.events = {}; this.hidden = false; this.textContent = ''; this.classes = new Set(); this.classList = {toggle: (name, value) => value ? this.classes.add(name) : this.classes.delete(name)}; }
  getAttribute(name) { return this.attributes[name] ?? null; }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  addEventListener(name, fn) { (this.events[name] ??= []).push(fn); }
  click() { for (const fn of this.events.click || []) fn({target: this}); }
}
function setup(page = 'hub') {
  const roles = [...body.matchAll(/<button\b([^>]*data-wx-role="[^"]+"[^>]*)>/g)].map(m => new Control(attrs(m[1])));
  const templates = [...body.matchAll(/<button\b([^>]*data-wx-template="[^"]+"[^>]*)>/g)].map(m => new Control(attrs(m[1])));
  const panels = [...body.matchAll(/<div\b([^>]*data-wx-role-panel="[^"]+"[^>]*)>/g)].map(m => { const n = new Control(attrs(m[1])); n.hidden = /\bhidden\b/.test(m[1]); return n; });
  const paper = new Control(attrs(body.match(/<article\b([^>]*id="wx-paper"[^>]*)>/)[1]));
  const status = new Control(), note = new Control();
  const ids = {'#wx-paper': paper, '#wx-role-status': status, '#wx-preview-note': note};
  const entry = {querySelector: selector => ids[selector] || null, querySelectorAll: selector => ({'[data-wx-role]': roles, '[data-wx-role-panel]': panels, '[data-wx-template]': templates}[selector] || [])};
  const document = {querySelector(){return null},body: {dataset: {wisaaPage: page}}, getElementById: () => null, querySelectorAll: selector => selector === '[data-wx-start]' && page === 'hub' ? [entry] : [], addEventListener() {}};
  const calls = {network: 0, storage: 0};
  const noStorage = {setItem() { calls.storage++; throw new Error('Entry role controls must not mutate storage'); }, getItem() { calls.storage++; throw new Error('Entry role controls must not inspect account storage'); }};
  vm.runInNewContext(source, {document, window: {addEventListener() {}}, navigator: {}, localStorage: noStorage, sessionStorage: noStorage, fetch() { calls.network++; throw new Error('Entry controls must not call account APIs'); }});
  return {roles, templates, panels, paper, status, note, calls};
}

test('START-01', 'Public and app entry expose creation, real library editor, student exam, training and login links', () => {
  for (const html of [landing, home]) {
    const anchors = links(html);
    assert.ok(anchors.some(a => a.href === '/wisaa/create' && a.text.includes('أنشئ اختبارًا')));
    for (const href of ['/wisaa/teacher-tools#lib-card', '/wisaa/exam', '/wisaa/learn', '/wisaa/live/join', '/wisaa/browse']) assert.ok(anchors.some(a => a.href === href), href);
    assert.ok(anchors.some(a => a.href?.startsWith('/wisaa/login')), 'Existing sign-in remains available');
    assert.doesNotMatch(html, /٢٥ نوع سؤال|موثّق خلال|في ٣ دقائق/);
    assert.ok(html.includes('نموذج توضيحي'));
  }
  assert.match(home, /id="wisaa-smart-search-form"/);
  assert.match(home, /id="wisaa-search-results"/);
});

test('START-02', 'Role changes reveal the matching real route group and announce the choice without account mutation', () => {
  const s = setup();
  assert.equal(s.panels[0].hidden, false); assert.equal(s.panels[1].hidden, true);
  for (const choice of ['student', 'teacher', 'student']) {
    s.roles.find(b => b.getAttribute('data-wx-role') === choice).click();
    for (const panel of s.panels) assert.equal(panel.hidden, panel.getAttribute('data-wx-role-panel') !== choice);
    for (const button of s.roles) assert.equal(button.getAttribute('aria-pressed'), String(button.getAttribute('data-wx-role') === choice));
    assert.match(s.status.textContent, choice === 'student' ? /الطالب والطالبة/ : /المعلم والمعلمة/);
  }
  assert.deepEqual(s.calls, {network: 0, storage: 0});
});

test('START-03', 'Header illustration controls switch all three previews and keep the actual-design boundary explicit', () => {
  const s = setup();
  for (const template of ['yamal', 'compact', 'school']) {
    s.templates.find(b => b.getAttribute('data-wx-template') === template).click();
    assert.equal(s.paper.getAttribute('data-template'), template);
    assert.equal(s.templates.filter(b => b.getAttribute('aria-pressed') === 'true').length, 1);
    assert.match(s.note.textContent, /توضيحي/); assert.match(s.note.textContent, /داخل المصمم/);
  }
  s.templates[0].setAttribute('data-wx-template', '__proto__'); s.templates[0].click();
  assert.equal(s.paper.getAttribute('data-template'), 'school', 'An unknown preview cannot change the display');
  assert.deepEqual(s.calls, {network: 0, storage: 0});
});

test('START-04', 'The shared site client remains inert on an unrelated information page', () => {
  const s = setup('site-about');
  assert.equal(s.roles.every(b => Object.keys(b.events).length === 0), true);
  assert.deepEqual(s.calls, {network: 0, storage: 0});
});

test('START-05', 'Entry anchors resolve to a section and the illustration does not submit or overwrite an exam', () => {
  const ids = new Set([...landing.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
  for (const anchor of links(landing).filter(a => a.href?.startsWith('#'))) assert.ok(ids.has(anchor.href.slice(1)), anchor.href);
  for (const button of [...body.matchAll(/<button\b([^>]*data-wx-(?:role|template)="[^"]+"[^>]*)>/g)]) assert.equal(attrs(button[1]).type, 'button');
  assert.doesNotMatch(body, /<script|on(?:click|load)=|javascript:/i);
  assert.equal(links(body).some(a => a.href?.startsWith('/wisaa/create?')), false, 'Illustrative selection is not presented as an applied document setting');
});

await fs.mkdir(out, {recursive: true});
const receipt = {date: '2026-12-25', status: 'source-controls-passed', passed: checks.length, total: checks.length, evidence: 'Actual SSR output and whole site-client.js executed in Node VM with small DOM/event stubs. No browser, build, hosted, real-user, or export acceptance.', checks};
await fs.writeFile(path.join(out, 'source-controls.json'), JSON.stringify(receipt, null, 2) + '\n');
console.log(JSON.stringify({passed: checks.length, total: checks.length, receipt: path.join(out, 'source-controls.json')}));
