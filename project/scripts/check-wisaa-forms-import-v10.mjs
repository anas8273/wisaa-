// V10 regression contract: real module functions, DOCX ZIP, temporary D1 and
// text-extraction adapters. No browser, live Forms account or provider calls.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {Miniflare} from 'miniflare';
import {buildFormsInterchangePackage, detectFormsMapDrift, saveFormsTemplate, listFormsTemplates, FORMS_INTERCHANGE_LIMITS} from '../cloudflare/published81/wisaa/wisaa-forms-bridge.mjs';
import {buildZip, readZip} from '../cloudflare/published81/wisaa/zip.mjs';
import {openReferenceFile, extractPdfRange, extractDocxXmlContent, validateReferenceSelection} from '../cloudflare/published81/wisaa/reference-import.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const out = path.join(root, 'evidence/implementation-v10/forms-import');
await fs.mkdir(out, {recursive: true});
const checks = [];
async function check(name, fn) { try { const facts = await fn(); checks.push({name, passed: true, facts}); console.log('PASS ' + name); } catch (error) { checks.push({name, passed: false, error: String(error.stack || error)}); console.log('FAIL ' + name + '\n' + error.stack); } }
const q = {id: 'v10-q1', type: 'mcq', stem: 'ما ناتج جمع اثنين واثنين؟', options: [{id: 'a', text: '4'}, {id: 'b', text: '5'}], answerKey: 'a', points: 2, skillId: 'addition'};
const file = (name, content) => { const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : new Uint8Array(content); return {name, size: bytes.length, arrayBuffer: async () => bytes.slice().buffer}; };
const xmlOf = async bytes => new TextDecoder().decode((await readZip(bytes)).get('word/document.xml'));
const keyOf = entry => entry.questionId + (entry.subQuestionId ? '::' + entry.subQuestionId : '');
function observed(map) { return {importedOptions: Object.fromEntries(map.map(e => [keyOf(e), e.options])), importedAnswerKeys: Object.fromEntries(map.map(e => [keyOf(e), e.answerKeyText])), importedPoints: Object.fromEntries(map.map(e => [keyOf(e), e.points]))}; }
const xmlParser = xml => {
  const result = spawnSync('python', ['-c', `import sys,json,xml.etree.ElementTree as E
try:
 r=E.fromstring(sys.stdin.read())
 def out(n): return {'tag':n.tag,'text':n.text or '', 'tail':n.tail or '', 'children':[out(x) for x in n]}
 print(json.dumps(out(r),ensure_ascii=False))
except Exception: print('{}')`], {input: xml, encoding: 'utf8'});
  assert.equal(result.status, 0); const raw = JSON.parse(result.stdout);
  if (!raw.tag) return {getElementsByTagName: () => [{}]};
  function node(value, parent) {
    const match = /^(?:\{([^}]+)\})?(.*)$/.exec(value.tag);
    const n = {namespaceURI: match[1] || '', localName: match[2], parentNode: parent, childNodes: []};
    if (value.text) n.childNodes.push({namespaceURI: '', localName: '#text', childNodes: [], textContent: value.text, parentNode: n});
    for (const child of value.children) { n.childNodes.push(node(child, n)); if (child.tail) n.childNodes.push({namespaceURI: '', localName: '#text', childNodes: [], textContent: child.tail, parentNode: n}); }
    Object.defineProperty(n, 'textContent', {get: () => n.childNodes.map(c => c.textContent).join('')});
    n.getElementsByTagNameNS = (ns, name) => { const found = []; const visit = p => { for (const c of p.childNodes) { if (c.namespaceURI === ns && c.localName === name) found.push(c); visit(c); } }; visit(n); return found; };
    return n;
  }
  const doc = node(raw, null); return {getElementsByTagName: () => [], getElementsByTagNameNS: (ns, name) => [...(doc.namespaceURI === ns && doc.localName === name ? [doc] : []), ...doc.getElementsByTagNameNS(ns, name)]};
};

const mf = new Miniflare({modules: true, script: 'export default {fetch(){return new Response("fixture")}}', compatibilityDate: '2026-05-22', cf: false, telemetry: {enabled: false}, d1Databases: {DB: 'forms-import-v10'}, d1Persist: false, outboundService: async () => new Response('blocked', {status: 503})});
try {
  const db = await mf.getD1Database('DB');
  const sql = await fs.readFile(new URL('../cloudflare/migrations/0013_wisaa_complete.sql', import.meta.url), 'utf8');
  await db.prepare(sql.match(/CREATE TABLE IF NOT EXISTS wisaa_forms_templates[\s\S]*?\n\);/)[0]).run();
  const actor = {teacherId: 'teacher-v10', scopeId: 'teacher:v10', schoolId: null, admin: false};
  const template = {title: 'نموذج تحقق اصطناعي', duplicateUrl: 'https://forms.office.com/Pages/ShareFormPage.aspx?id=SYNTHETIC&sharetoken=SYNTHETIC', visibility: 'private'};
  let saved, basePackage = buildFormsInterchangePackage([q]);

  await check('WA-05 long constraints and answer choices survive Word and question map exactly', async () => {
    const stem = 'سياق السؤال '.repeat(75) + 'القيد الأخير: اختر الحالة التي لا تنطبق.';
    const option = 'عبارة توضيحية '.repeat(40) + 'نهاية الخيار المهمة';
    const pkg = buildFormsInterchangePackage([{...q, stem, options: [{id: 'a', text: option}, {id: 'b', text: 'بديل'}]}]);
    const xml = await xmlOf(pkg.docxBytes);
    assert.equal(pkg.questionMap[0].formsHeader, stem); assert.equal(pkg.questionMap[0].options[0].text, option);
    assert.ok(xml.includes('القيد الأخير: اختر الحالة التي لا تنطبق.')); assert.ok(xml.includes('نهاية الخيار المهمة'));
    assert.equal(pkg.manifest.exportStatus, 'converted_with_review');
    await fs.writeFile(path.join(out, 'Forms-Long-Text-Fixture.docx'), pkg.docxBytes);
    return {stemChars: stem.length, optionChars: option.length, fullTextPreserved: true};
  });
  await check('WA-05 dotted answer space preserves the constraint after the blank', async () => {
    const stem = 'أكمل .................... بشرط أن يكون موجبًا';
    const pkg = buildFormsInterchangePackage([{...q, stem}]);
    assert.equal(pkg.questionMap[0].formsHeader, stem); assert.ok((await xmlOf(pkg.docxBytes)).includes('بشرط أن يكون موجبًا'));
  });
  await check('WA-05 declared text limits reject before exporting, never silently truncate', () => {
    assert.throws(() => buildFormsInterchangePackage([{...q, stem: 'س'.repeat(FORMS_INTERCHANGE_LIMITS.stemChars + 1)}]), e => e.code === 'forms_text_too_long');
    assert.throws(() => buildFormsInterchangePackage([{...q, options: ['س'.repeat(FORMS_INTERCHANGE_LIMITS.optionChars + 1), 'ص']}]), e => e.code === 'forms_text_too_long');
    assert.throws(() => buildFormsInterchangePackage([{...q, type: 'reading_comprehension', passage: 'س'.repeat(FORMS_INTERCHANGE_LIMITS.passageChars + 1), subQuestions: [q]}]), e => e.code === 'forms_text_too_long');
  });
  await check('WA-34 complex mathematics and tables require review while basic fractions stay intact', () => {
    const simple = buildFormsInterchangePackage([{...q, stem: 'أي قيمة تساوي الكسر 1/2؟'}]);
    assert.equal(simple.manifest.exportStatus, 'full_direct');
    for (const stem of ['أوجد قيمة التكامل ∫₀¹ (x² + √x) dx؟', 'اقرأ الجدول: | الزمن | المسافة |']) {
      const pkg = buildFormsInterchangePackage([{...q, stem}]);
      assert.equal(pkg.manifest.exportStatus, 'converted_with_review'); assert.equal(pkg.manifest.teacherDecisionRequired, true); assert.equal(pkg.questionMap[0].reviewRequired, true);
    }
  });
  await check('WA-06 real temporary D1 preserves options, stable IDs, keys, points and snapshot fingerprint', async () => {
    saved = await saveFormsTemplate(db, actor, {...template, questionMap: basePackage.questionMap});
    const loaded = (await listFormsTemplates(db, actor)).find(t => t.id === saved.id);
    assert.deepEqual(loaded.questionMap[0].options, q.options); assert.equal(loaded.questionMap[0].answerKey, 'a'); assert.equal(loaded.questionMap[0].points, 2);
    assert.equal(loaded.questionMap[0].snapshotFingerprint, basePackage.questionMap[0].snapshotFingerprint); assert.match(loaded.questionMapSnapshotVersion, /^fmap2_/);
    assert.equal(loaded.liveVerified, false);
  });
  await check('WA-06 changed or deleted options are detected after registry save/load', () => {
    for (const options of [['4', 'بديل جديد'], ['4'], []]) {
      const result = detectFormsMapDrift(saved.questionMap, [q.stem], {...observed(saved.questionMap), importedOptions: {[q.id]: options}});
      assert.equal(result.hasDrift, true); assert.equal(result.safeForAutoSkillAnalysis, false); assert.equal(result.optionTextDrifted.length, 1);
    }
  });
  await check('WA-06 header-only and legacy keyless snapshots remain incomplete, not automatically safe', () => {
    const result = detectFormsMapDrift(saved.questionMap, [q.stem]);
    assert.equal(result.hasDrift, false); assert.equal(result.safeForAutoSkillAnalysis, false); assert.equal(result.status, 'verification_incomplete');
    assert.ok(result.missingEvidence.some(e => e.code === 'current_options_missing')); assert.ok(result.missingEvidence.some(e => e.code === 'current_answer_key_missing'));
    const legacy = detectFormsMapDrift([{questionId: q.id, formsHeader: q.stem, type: 'mcq', points: 2}], [q.stem], observed(saved.questionMap));
    assert.equal(legacy.safeForAutoSkillAnalysis, false); assert.ok(legacy.missingEvidence.some(e => e.code === 'template_options_missing'));
  });
  await check('WA-06 complete reordered snapshot resolves key by content, never the old option position', () => {
    const result = detectFormsMapDrift(saved.questionMap, [q.stem], {...observed(saved.questionMap), importedOptions: {[q.id]: [{id: 'b', text: '5'}, {id: 'a', text: '4'}]}, importedAnswerKeys: {[q.id]: 'a'}});
    assert.equal(result.safeForAutoSkillAnalysis, true); assert.equal(result.optionOrderChanged.length, 1);
    const changed = detectFormsMapDrift(saved.questionMap, [q.stem], {...observed(saved.questionMap), importedOptions: {[q.id]: [{id: 'a', text: '5'}, {id: 'b', text: '4'}]}, importedAnswerKeys: {[q.id]: 'a'}});
    assert.equal(changed.safeForAutoSkillAnalysis, false); assert.equal(changed.optionIdDrifted.length, 1); assert.equal(changed.answerKeyDrifted.length, 1);
  });
  await check('WA-06 key and point edits block analysis even with identical question titles/options', () => {
    const result = detectFormsMapDrift(saved.questionMap, [q.stem], {...observed(saved.questionMap), importedAnswerKeys: {[q.id]: '5'}, importedPoints: {[q.id]: 3}});
    assert.equal(result.hasDrift, true); assert.equal(result.answerKeyDrifted.length, 1); assert.equal(result.pointsDrifted.length, 1);
    const versionless = detectFormsMapDrift(saved.questionMap, [q.stem], {...observed(saved.questionMap), expectedVersion: '2'}); assert.equal(versionless.safeForAutoSkillAnalysis, false);
  });
  await check('WA-06 numeric option content never loses a decimal prefix during matching', () => {
    const pkg = buildFormsInterchangePackage([{...q, options: [{id: 'a', text: '1.5'}, {id: 'b', text: '2.5'}]}]);
    const result = detectFormsMapDrift(pkg.questionMap, [q.stem], {...observed(pkg.questionMap), importedOptions: {[q.id]: ['5', '2.5']}});
    assert.equal(result.optionTextDrifted.length, 1); assert.equal(result.safeForAutoSkillAnalysis, false);
  });
  await check('WA-06 reading subquestions compare against their own snapshots despite a shared parent ID', () => {
    const pkg = buildFormsInterchangePackage([{id: 'reading', type: 'reading_comprehension', stem: 'اقرأ النص ثم أجب.', passage: 'نص قراءة اصطناعي للتحقق.', subQuestions: [q, {...q, id: 'v10-q2', stem: 'السؤال الفرعي الثاني؟', options: [{id: 'x', text: 'الرياض'}, {id: 'y', text: 'جدة'}], answerKey: 'y'}]}]);
    const result = detectFormsMapDrift(pkg.questionMap, pkg.questionMap.map(e => e.formsHeader), observed(pkg.questionMap));
    assert.equal(result.safeForAutoSkillAnalysis, true); assert.equal(result.evidence.optionsVerified, 2);
  });
  await check('WA-35 exactly200 items round-trip through export/storage/drift; 201 is rejected in every path', async () => {
    const questions = Array.from({length: 200}, (_, i) => ({...q, id: 'b' + i, stem: 'سؤال تحقق مستقل ' + i}));
    const pkg = buildFormsInterchangePackage(questions); assert.equal(pkg.questionMap.length, 200);
    const tpl = await saveFormsTemplate(db, actor, {...template, questionMap: pkg.questionMap}); assert.equal(tpl.questionMap.length, 200);
    const result = detectFormsMapDrift(tpl.questionMap, ['ID', 'Name', ...tpl.questionMap.map(e => e.formsHeader)], observed(tpl.questionMap));
    assert.equal(result.safeForAutoSkillAnalysis, true); assert.equal(result.ignoredMetadataHeaders.length, 2);
    assert.throws(() => buildFormsInterchangePackage([...questions, {...q, id: 'extra'}]), e => e.code === 'forms_export_too_large');
    assert.throws(() => buildFormsInterchangePackage([{id: 'r201', type: 'reading_comprehension', stem: 'نص', subQuestions: [...questions, q]}]), e => e.code === 'forms_export_too_large');
    await assert.rejects(() => saveFormsTemplate(db, actor, {...template, questionMap: [...pkg.questionMap, pkg.questionMap[0]]}), e => e.code === 'question_map_too_large');
    assert.throws(() => detectFormsMapDrift([...pkg.questionMap, pkg.questionMap[0]], []), e => e.code === 'forms_drift_input_too_large');
    assert.throws(() => detectFormsMapDrift(pkg.questionMap, Array.from({length: 201}, (_, i) => 'سؤال ' + i)), e => e.code === 'forms_drift_input_too_large');
  });
  await check('WA-35 UTF8 snapshot size is bounded explicitly and student keys remain absent from keyless exports', () => {
    const questions = Array.from({length: 100}, (_, i) => ({...q, id: 'large' + i, stem: 'س'.repeat(3000) + i}));
    assert.throws(() => buildFormsInterchangePackage(questions), e => e.code === 'question_map_too_large');
    const pkg = buildFormsInterchangePackage([{...q, type: 'short_answer', options: [], answerKey: 'الرياض', acceptedAnswers: ['مدينة الرياض']}], {includeKey: false});
    assert.equal(pkg.questionMap[0].answerKey, null); assert.equal(pkg.questionMap[0].acceptedAnswers, null);
  });
  const wns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', mns = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
  const docxXml = `<w:document xmlns:w="${wns}" xmlns:m="${mns}"><w:body><w:p><w:r><w:t>شرح نصي كافٍ لاختبار القراءة من الملف.</w:t></w:r><w:drawing><w:p><w:r><w:t>رسم لا يقرأ</w:t></w:r></w:p></w:drawing></w:p><w:p><m:oMath><m:nary><m:e><m:r><m:t>x</m:t></m:r></m:e></m:nary></m:oMath></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>جدول نصي</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>`;
  await check('WA-33 DOCX reports omitted images/parts, unsupported math and a source fingerprint', async () => {
    const direct = extractDocxXmlContent(docxXml, xmlParser); assert.equal(direct.coverageReport.imageCount, 1); assert.ok(direct.coverageReport.unsupportedMath.includes('nary')); assert.equal(direct.coverageReport.tableCount, 1);
    const bytes = buildZip([{name: '[Content_Types].xml', content: '<Types/>'}, {name: 'word/document.xml', content: docxXml}, {name: 'word/header1.xml', content: '<header/>'}]);
    const result = await openReferenceFile(file('Reference-Coverage.docx', bytes), {parseXml: xmlParser});
    assert.equal(result.source.coverageReport.requiresReview, true); assert.deepEqual(result.source.coverageReport.omittedParts, ['word/header1.xml']); assert.match(result.source.sha256, /^[a-f0-9]{64}$/);
    assert.throws(() => validateReferenceSelection(result.text, result), e => e.code === 'reference_review_required');
    assert.equal(validateReferenceSelection(result.text, result, {reviewed: true}).source.completeSource, false);
    await fs.writeFile(path.join(out, 'Reference-Coverage-Fixture.docx'), bytes);
  });
  await check('WA-33 PDF reports selected pages, blank/image pages and exact excerpt location', async () => {
    const texts = ['نص الصفحة الأولى يشرح الكسور بالتفصيل.', '', 'نص الصفحة الثالثة يشرح جمع الكسور.'];
    const doc = {numPages: 3, getPage: async n => ({getTextContent: async () => ({items: texts[n - 1] ? [{str: texts[n - 1], hasEOL: true}] : []}), getOperatorList: async () => ({fnArray: n === 2 ? [90] : []}), cleanup() {}})};
    const opened = await openReferenceFile(file('Reference.pdf', '%PDF-1.7\nfixture'), {pdfLoader: async () => ({OPS: {paintImageXObject: 90}, getDocument: () => ({promise: Promise.resolve(doc), destroy: async () => {}})})});
    const extracted = await extractPdfRange(opened, 1, 3); assert.deepEqual(extracted.source.blankPages, [2]); assert.deepEqual(extracted.source.coverageReport.imagePages, [2]);
    const selection = validateReferenceSelection(texts[2], extracted, {reviewed: true}); assert.deepEqual(selection.source.selectedPageNumbers, [3]); assert.equal(selection.source.selectionScope, 'verbatim_excerpt'); assert.equal(selection.source.completeSource, false);
    assert.equal(extracted.text.slice(selection.source.selectedRange.start, selection.source.selectedRange.end), texts[2]);
    await fs.writeFile(path.join(out, 'Reference-Coverage-Result.json'), JSON.stringify(selection.source, null, 2));
  });
  await check('WA-33 visual-dependent excerpt cannot be accepted by merely ticking review', () => {
    const extracted = {source: {type: 'pdf', coverageReport: {requiresReview: true, visualContentExtracted: false}}, text: 'بالاعتماد على الشكل التالي، احسب مساحة المنطقة المظللة.'};
    assert.throws(() => validateReferenceSelection(extracted.text, extracted, {reviewed: true}), e => e.code === 'reference_visual_dependency');
    const rewritten = 'مستطيل طوله ست وحدات وعرضه ثلاث وحدات. احسب مساحته.';
    const result = validateReferenceSelection(rewritten, extracted, {reviewed: true}); assert.equal(result.source.selectionScope, 'edited_excerpt'); assert.equal(result.source.selectedRange, null);
  });
} finally { await mf.dispose(); }

const sourceHashes = {};
for (const name of ['wisaa-forms-bridge.mjs', 'reference-import.mjs', 'wisaa-client.js']) { const bytes = await fs.readFile(path.join(import.meta.dirname,'../cloudflare/published81/wisaa', name)); sourceHashes[name] = createHash('sha256').update(bytes).digest('hex'); }
const receipt = {date: '2026-12-25', suite: 'wisaa-forms-import-v10', scope: ['WA-05', 'WA-06', 'WA-33', 'WA-34', 'WA-35'], passed: checks.filter(c => c.passed).length, total: checks.length, checks, sourceHashes, limits: FORMS_INTERCHANGE_LIMITS, evidence: 'Real source functions and DOCX ZIP; temporary SQLite/D1; PDF adapter and XML parser adapter. No browser, live Forms, provider call or deployment.'};
await fs.writeFile(path.join(out, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
console.log(JSON.stringify({passed: receipt.passed, total: receipt.total, receipt: path.join(out, 'receipt.json')}));
if (receipt.passed !== receipt.total) process.exitCode = 1;
