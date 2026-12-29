#!/usr/bin/env node
// Source/OOXML regression checks for the observed V9 Word math rendering defect.
// Generated fixtures are for a separate renderer review, not native Word proof.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {buildOmmlTextXml, buildOmmlFractionExprXml, buildOmmlMatrixXml,
  buildDocxRichContent} from '../cloudflare/published81/wisaa/doc-math-qr.mjs';
import {buildArabicDocx, buildExamSheetDocx, docxParagraph, runXml,
  extractDocxXmlEntries, normalizeSaudiPrintOpts} from '../cloudflare/published81/wisaa/docx-export.mjs';

const output = path.resolve(process.argv[2] || '../evidence/v9/word-render/source-after');
await fs.mkdir(output, {recursive: true});
const checks = [];
const decode = text => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const mathTexts = xml => [...xml.matchAll(/<m:t\b[^>]*>([^<]*)<\/m:t>/g)].map(m => decode(m[1]));
const visibleText = xml => decode(xml.replace(/<[^>]+>/g, ''));
async function check(id, name, fn) {
  try { await fn(); checks.push({id, name, status: 'pass'}); console.log('PASS ' + id + ' ' + name); }
  catch (error) { checks.push({id, name, status: 'fail', error: String(error.stack || error)}); console.error('FAIL ' + id + ' ' + error.message); }
}

const expressions = ['٧ × ٨', '٩ × ٦', '٣٫٢٥ − ١٫٨', '٦٧ > ٥٩', '٤٢ ÷ ٦', '٢٬٣٤٨ + ١٬٤٢٧', '−٧٫٥', '(-2, 4)'];
await check('WORDM-01', 'Both multiplication operands are separate editable math runs', () => {
  for (const value of expressions.slice(0, 2)) {
    const xml = docxParagraph('ما ناتج ' + value + '؟', {rtl: true, richMode: 'full'});
    assert.deepEqual(mathTexts(xml).filter(s => s.trim()), value.split(' '));
    assert.equal((xml.match(/<m:oMath>/g) || []).length, 1);
    assert.ok(!/[\u202A-\u202E\u2066-\u2069]/.test(xml));
  }
});
await check('WORDM-02', 'Noncommutative, signed and decimal tokens preserve source order and all symbols', () => {
  for (const value of expressions) {
    const xml = buildOmmlTextXml(value);
    assert.equal(mathTexts(xml).join(''), value);
    assert.ok(!/[\u202A-\u202E\u2066-\u2069]/.test(xml));
    assert.ok(xml.includes('<w:rtl w:val="0"/>'));
  }
});
await check('WORDM-03', 'Fractions remain native numerator and denominator objects', () => {
  const xml = buildOmmlFractionExprXml([{kind: 'frac', num: '٢ + ٣', den: '٤'}, {kind: 'op', value: ' + '}, {kind: 'frac', num: '١', den: '٢'}]);
  assert.equal((xml.match(/<m:f>/g) || []).length, 2);
  assert.ok(xml.includes('<m:num>') && xml.includes('<m:den>'));
  assert.equal(mathTexts(xml).join(''), '٢ + ٣٤ + ١٢');
  assert.ok(!xml.includes('<w:drawing>'));
});
await check('WORDM-04', 'Matrices preserve native rows, cells and editable numbers', () => {
  const xml = buildOmmlMatrixXml('A =', [['١', '٢'], ['٣', '٤']]);
  assert.equal((xml.match(/<m:mr>/g) || []).length, 2);
  assert.ok(xml.includes('<m:m>') && xml.includes('<m:d>'));
  assert.deepEqual(mathTexts(xml).filter(s => /^[١٢٣٤]$/.test(s)), ['١', '٢', '٣', '٤']);
  assert.ok(!xml.includes('<w:drawing>'));
});
await check('WORDM-05', 'Scientific subscript, superscript and Latin text keep native runs', () => {
  const chemistry = buildDocxRichContent('الصيغة C₆H₁₂O₆', runXml, {rtlParagraph: true, richMode: 'full'});
  const physics = buildDocxRichContent('ما قيمة 10^-3 بوحدة المتر؟', runXml, {rtlParagraph: true, richMode: 'full'});
  assert.ok(chemistry.includes('<w:vertAlign w:val="subscript"/>'));
  assert.ok(physics.includes('<w:vertAlign w:val="superscript"/>'));
  assert.ok(!/[\u202A-\u202E\u2066-\u2069]/.test(chemistry + physics));
});

const questions = [{id: 'word-math-q1', type: 'mcq', stem: 'ما ناتج ٧ × ٨؟', options: ['٥٤', '٥٦', '٦٣', '٦٤'], correctIndex: 1, points: 1}];
const base = {header: 'saudi', headerLayout: 'school', scoreTableMode: 'sections', coverMode: 'inline', headerLanguage: 'ar', ministry: false, basmala: true, school: 'مدرسة المراجعة المحلية', subject: 'الرياضيات', grade: 'السادس الابتدائي', digits: 'ar', total: 1};
await check('WORDM-06', 'Student name has exactly one colon in all gender and header language choices', () => {
  for (const gender of ['boys', 'girls', 'neutral']) for (const language of ['ar', 'en']) for (const layout of ['school', 'bilingual']) {
    const xml = extractDocxXmlEntries(buildExamSheetDocx({title: 'اختبار محلي', modelId: 'word-label-check', forms: [{label: 'أ', questions}], opts: normalizeSaudiPrintOpts({...base, studentGender: gender, headerLanguage: language, headerLayout: layout})}))['word/document.xml'];
    const text = visibleText(xml);
    assert.ok(!/[:：]\s*[:：]/.test(text));
    assert.ok(text.includes(language === 'en' ? 'Student name' : gender === 'boys' ? 'اسم الطالب' : gender === 'girls' ? 'اسم الطالبة' : 'اسم الطالب / الطالبة'));
  }
});
await check('WORDM-07', 'Signed decimal options retain all signs and digits without directional overrides', () => {
  const signed = [{...questions[0], stem: 'اختر العدد الصحيح.', options: ['−٧٫٥', '٧٫٥', '−٢٫٥', '٢٫٥']}];
  const xml = extractDocxXmlEntries(buildExamSheetDocx({title: 'اختبار الأعداد', forms: [{label: 'أ', questions: signed}], opts: normalizeSaudiPrintOpts(base)}))['word/document.xml'];
  const joined = mathTexts(xml).join('');
  assert.ok(joined.includes('−٧٫٥') && joined.includes('٧٫٥') && joined.includes('−٢٫٥') && joined.includes('٢٫٥'));
  assert.ok(!/[\u202A-\u202E\u2066-\u2069]/.test(xml));
});

const paragraphs = [
  {text: 'فحص رياضيات Word بعد الإصلاح — محرك بديل', bold: true, size: 28},
  ...expressions.map((value, i) => ({text: `${i + 1}. احسب: ${value}`, richMode: 'full', size: 26, spacingAfter: 180})),
  {text: '٩. الكسور: ١/٢ + ٢/٣', richMode: 'full', size: 26, spacingAfter: 180},
  {text: '١٠. المصفوفة: [[١,٢],[٣,٤]]', richMode: 'full', size: 26, spacingAfter: 180},
  {text: '١١. الصيغة C₆H₁₂O₆ وقيمة 10^-3', richMode: 'full', size: 26, spacingAfter: 180},
];
const fixtureSpec = {title: 'فحص توافق Word', issuedAt: '2026-12-25', pages: [{paragraphs}], pageBorder: true, showProvenance: false};
await fs.writeFile(path.join(output, 'math-fixture-input.json'), JSON.stringify(fixtureSpec, null, 2) + '\n');
await fs.writeFile(path.join(output, 'Wisaa-Word-Math-After.docx'), buildArabicDocx(fixtureSpec));
await fs.writeFile(path.join(output, 'Wisaa-Word-Header-After.docx'), buildExamSheetDocx({title: 'اختبار محلي لتوافق Word', forms: [{label: 'أ', questions}], opts: normalizeSaudiPrintOpts({...base, studentGender: 'boys'})}));
const receipt = {suite: 'wisaa-docx-math-v9', evidenceClass: 'source_ooxml_not_native_word', total: checks.length, passed: checks.filter(c => c.status === 'pass').length, checks, rendererReview: 'separate_manual_step'};
await fs.writeFile(path.join(output, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
console.log(JSON.stringify({total: receipt.total, passed: receipt.passed, output}));
if (receipt.passed !== receipt.total) process.exitCode = 1;
