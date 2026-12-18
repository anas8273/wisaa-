// Shared print-style checks against the pinned browser paper generator.
// These source/markup checks do not claim browser pagination or phone receipt.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {parse} from 'acorn';
import {files} from '../cloudflare/published81/modules/pdf-assets.js';
import {DOCUMENT_STYLE} from '../cloudflare/published81/pdf-document-style.mjs';
import {patchPublic81Pdf} from '../cloudflare/published81/pdf-build-patch.mjs';

const root = path.resolve(import.meta.dirname, '..');
const output = path.resolve(process.argv[2] || path.join(root, 'docs/pdf-typography-checks.json'));
const checks = [];
const source = files['/easy-client.js'].body;
const declarations = new Map();
function visit(node) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'FunctionDeclaration') declarations.set(node.id.name, source.slice(node.start, node.end));
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') visit(value);
  }
}
visit(parse(source, {ecmaVersion: 'latest'}));

function expectDeclaration(selector, property, value) {
  const rule = [...DOCUMENT_STYLE.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(match => match[1].trim().split(',').includes(selector));
  assert(rule, 'Missing shared style for ' + selector);
  assert(rule[2].split(';').includes(property + ':' + value), selector + ' ' + property);
}

for (const selector of [
  '.nafs-pdf-content .exam-option-label',
  '.nafs-pdf-content .exam-option-text',
  '.nafs-pdf-content .skill-export-options',
  '.nafs-pdf-content .skill-export-options li',
]) expectDeclaration(selector, 'font-size', '17px!important');
for (const selector of [
  '.nafs-pdf-content .exam-question h2',
  '.nafs-pdf-content .rem-worksheet-question h3',
  '.nafs-pdf-content .skill-export-question h3',
]) expectDeclaration(selector, 'font-size', '22px!important');
expectDeclaration('.nafs-pdf-content .skill-export-document', 'padding', '0!important');
expectDeclaration('.nafs-pdf-content .exam-note', 'font-size', '14px!important');
expectDeclaration('#nafsPdfPages .nafs-pdf-footer a', 'font-size', '14px!important');
expectDeclaration('#nafsPdfPages .nafs-pdf-footer span', 'font-size', '14px!important');
checks.push({name: 'question-choice-and-worksheet-style-coverage', pass: true, questionPx: 22, choicePx: 17, notePx: 14});

const original = await fs.readFile(path.join(root, 'cloudflare/published81/modules/pdf-assets.js'), 'utf8');
const patched = patchPublic81Pdf(original);
const patchedModule = parse(patched.code, {ecmaVersion: 'latest', sourceType: 'module'});
const patchedAsset = patchedModule.body[0].declaration.declarations[0].init.properties.find(property => property.key.value === '/easy-export.js');
const patchedBody = patchedAsset.value.properties.find(property => (property.key.name || property.key.value) === 'body').value.value;
assert(patchedBody.includes(JSON.stringify(DOCUMENT_STYLE).slice(1, -1)));
const manifest = JSON.parse(await fs.readFile(path.join(root, 'cloudflare/published81/module-manifest.json'), 'utf8'));
for (const row of manifest) {
  const bytes = await fs.readFile(path.join(root, 'cloudflare/published81/modules', row.name));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), row.sha256);
}
checks.push({name: 'style-reaches-real-export-engine-and-pinned-modules-stay-exact', pass: true, modules: manifest.length});

const grades = {g3: 'الثالث الابتدائي', g6: 'السادس الابتدائي', g9: 'الثالث المتوسط'};
const subjects = {math: 'الرياضيات', reading: 'القراءة', science: 'العلوم'};
const data = await Promise.all(['questions', 'supplemental-questions', 'practice-extension'].map(async name =>
  JSON.parse(await fs.readFile(path.join(root, 'static-snapshot/assets', name + '.json'), 'utf8'))));
const questions = data.flatMap(value => value.questions || []);
const passages = Object.assign({}, ...data.map(value => value.passages || {}));
const formatter = await fs.readFile(path.join(root, 'static-snapshot/assets/nafs-text.js'), 'utf8');
const visuals = await fs.readFile(path.join(root, 'static-snapshot/assets/question-visuals.js'), 'utf8');
const context = vm.createContext({window: {}, grades, subjects, passages, letters: ['أ', 'ب', 'ج', 'د']});
vm.runInContext(formatter, context);
vm.runInContext(visuals, context);
vm.runInContext(source.slice(source.indexOf('esc=s=>'), source.indexOf("const key="))
  .replace(/^esc=/, 'const esc=').replace(/const grades=.*?;\n/, '') + declarations.get('paper') + ';globalThis.paper=paper;', context);
for (const [grade, label] of Object.entries(grades)) {
  for (const [subject, subjectLabel] of Object.entries(subjects)) {
    if (grade === 'g3' && subject === 'science') continue;
    const seen = new Set();
    context.selected = questions.filter(question => {
      if (question.grade !== grade || question.subject !== subject || seen.has(question.id)) return false;
      seen.add(question.id);
      return true;
    }).slice(0, 30);
    assert.equal(context.selected.length, 30);
    context.draft = {title: 'اختبار ' + subjectLabel, grade, subject};
    const student = context.paper(false);
    const teacher = context.paper(true);
    assert.equal((student.match(/class="exam-question"/g) || []).length, 30);
    assert.equal((student.match(/class="exam-option-label"/g) || []).length, 120);
    assert.equal((student.match(/class="exam-option-text"/g) || []).length, 120);
    assert.equal((teacher.match(/class="exam-answer"/g) || []).length, 30);
    assert(!student.includes('class="exam-key-table"'));
    const passageCount = new Set(context.selected.map(question => question.passage).filter(Boolean)).size;
    assert.equal((student.match(/class="exam-passage"/g) || []).length, passageCount);
    checks.push({name: 'actual-paper-markup-' + grade + '-' + subject, pass: true, grade: label, questions: 30, choices: 120, answerRows: 30, distinctPassages: passageCount});
  }
}
const report = {recordedAt: new Date().toISOString(), passed: true, checks, limits: [
  'Source style and actual document-builder checks. Browser computed cascade and page geometry are separate acceptance checks.',
  'Imported page artwork is outside the generated-document style system.',
  'No native mobile download, account login or payment was performed by this script.',
]};
await fs.mkdir(path.dirname(output), {recursive: true});
await fs.writeFile(output, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
