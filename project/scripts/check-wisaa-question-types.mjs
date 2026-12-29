// End-to-end verification of the 25 Wisa'a question types, multi-form invariants, Arabic docx export,
// Forms-export support, honest track statuses and language-lab sanity.
// Usage: node scripts/check-wisaa-question-types.mjs [receipt.json]
// Default receipt: docs/wisaa/evidence/content-20261201/question-types.json  (exit code 1 on any failure)

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  QUESTION_TYPES, WISAA_TRACKS, TRACK_STATUS_VALUES, NAFES_BANK_MEASUREMENT, NAFES_ACTIVE_INVENTORY,
  validateQuestionRecord, buildMultiFormAssessment,
  MAP_TYPES, SEQUENCE_TYPES, COMPOSITE_TYPES, MANUAL_RUBRIC_TYPES, TEACHER_CHECK_TYPES,
} from '../cloudflare/published81/wisaa/content-engine.mjs';
import { gradeResponse, processOmrStrip } from '../cloudflare/published81/wisaa/grading-engine.mjs';
import { QUESTION_TYPE_SAMPLES, TRACK_DRAFT_SAMPLES } from '../cloudflare/published81/wisaa/question-samples.mjs';
import { buildArabicDocx, extractDocxXmlEntries } from '../cloudflare/published81/wisaa/docx-export.mjs';
import { ALPHABET_DATA, CURRICULUM_BOOKS } from '../cloudflare/published81/wisaa/language-lab-data.mjs';
import { stripQuestionForStudent } from '../cloudflare/published81/wisaa/wisaa-assessments.mjs';

const root = path.resolve(import.meta.dirname, '..');
const evidenceDir = path.join(root, 'docs/wisaa/evidence/content-20261201');
const receiptPath = path.resolve(process.argv[2] || path.join(evidenceDir, 'question-types.json'));
const docxPath = path.join(evidenceDir, 'wisaa-25-question-types-ar.docx');

const results = [];
const facts = {};
async function test(name, fn) {
  try { await fn(); results.push({ name, passed: true }); }
  catch (err) { results.push({ name, passed: false, error: err?.stack || String(err) }); }
}
const near = (a, b) => (a === null || b === null ? a === b : Math.abs(Number(a) - Number(b)) < 0.011);
const LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي'];
const optList = q => (q.options || []).map((o, i) => (typeof o === 'string' ? { id: `opt_${i + 1}`, text: o } : o));
const keyTexts = q => {
  const opts = optList(q);
  const keys = Array.isArray(q.answerKey) ? q.answerKey : [q.answerKey];
  return keys.map(k => (opts.find(o => o.id === k) || opts.find(o => o.text === String(k)))?.text).filter(Boolean);
};
const expectedMode = t => (MANUAL_RUBRIC_TYPES.includes(t) || TEACHER_CHECK_TYPES.includes(t) ? 'manual' : COMPOSITE_TYPES.includes(t) ? 'composite' : 'deterministic');

await test('Student projection retains visual alternatives and nested structures without embedded key fields', () => {
  const image = {type: 'image', src: '/assets/example.png', alt: 'شكل هندسي', caption: 'تأمل الشكل', answerKey: 'secret-in-media', explanation: 'teacher-only'};
  const raw = {
    id: 'projection-composite', type: 'reading_comprehension', stem: 'اقرأ ثم أجب.', points: 2,
    passage: {title: 'قراءة', text: 'نص مشترك.', answerKey: 'secret-in-passage'}, media: image,
    answerKey: {child: 'a'},
    subQuestions: [{id: 'child', type: 'mcq', stem: 'اختر الشكل المناسب.', points: 2, media: image,
      options: [{id: 'a', text: '', media: image, answerKey: 'secret-in-option'}, {id: 'b', text: 'بديل'}], answerKey: 'a'}],
    categories: [{id: 'cat', text: 'فئة', media: image, correctIndex: 1}],
    items: [{id: 'part', text: 'عنصر', media: image, answerKey: 'secret-in-item'}],
  };
  const safe = stripQuestionForStudent(raw);
  assert.equal(safe.subQuestions[0].media.src, image.src);
  assert.equal(safe.subQuestions[0].options[0].media.src, image.src);
  assert.equal(safe.categories[0].text, 'فئة');
  assert.equal(safe.items[0].media.caption, 'تأمل الشكل');
  assert.equal(safe.passage.text, 'نص مشترك.');
  const forbidden = new Set(['answerKey', 'correctIndex', 'correctOptionId', 'correctOptionIds', 'correctOptionText', 'correctSlotLetter', 'acceptedAnswers', 'explanation', 'modelAnswer']);
  const inspect = value => {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) { assert.ok(!forbidden.has(key), `student payload contains ${key}`); inspect(child); }
  };
  inspect(safe);
  assert.ok(!JSON.stringify(safe).includes('secret-in-'));
  assert.equal(raw.subQuestions[0].options[0].media.answerKey, 'secret-in-media', 'student projection must not mutate teacher content');
  for (const sample of QUESTION_TYPE_SAMPLES) inspect(stripQuestionForStudent(sample));
});

// ---------------- 1. 25 types: validate → grade correct & wrong ----------------
const perType = [];
await test('Samples: exactly one original sample per QUESTION_TYPES id (25)', () => {
  assert.equal(QUESTION_TYPES.length, 25);
  assert.equal(QUESTION_TYPE_SAMPLES.length, 25);
  const ids = QUESTION_TYPE_SAMPLES.map(s => s.type).sort();
  assert.deepEqual(ids, QUESTION_TYPES.map(t => t.id).sort());
  for (const s of QUESTION_TYPE_SAMPLES) {
    assert.equal(s.reviewStatus, 'draft_needs_sme', s.id);
    assert.equal(s.countsTowardTrackItems, false, s.id);
  }
});

for (const t of QUESTION_TYPES) {
  const s = QUESTION_TYPE_SAMPLES.find(x => x.type === t.id);
  await test(`Type ${t.id}: validate + grade correct/wrong + gradingMode`, () => {
    assert.ok(s, `no sample for ${t.id}`);
    const v = validateQuestionRecord(s);
    assert.deepEqual(v.errors, [], `${t.id} validation errors`);
    assert.equal(v.valid, true);
    const rc = gradeResponse(s, s.sampleCorrectResponse);
    const rw = gradeResponse(s, s.sampleWrongResponse);
    for (const [label, r, exp] of [['correct', rc, s.expected.correct], ['wrong', rw, s.expected.wrong]]) {
      assert.equal(r.status, exp.status, `${t.id} ${label} status ${r.status}`);
      assert.ok(near(r.earnedPoints, exp.earnedPoints), `${t.id} ${label} earned ${r.earnedPoints} != ${exp.earnedPoints}`);
      assert.equal(r.gradingMode, expectedMode(t.id), `${t.id} ${label} gradingMode`);
    }
    if (expectedMode(t.id) === 'manual') {
      assert.equal(rc.earnedPoints, null); assert.equal(rc.isCorrect, null);
    } else {
      assert.equal(rc.isCorrect, true, `${t.id} correct response must be isCorrect`);
      assert.notEqual(rw.isCorrect, true, `${t.id} wrong response must not be isCorrect`);
    }
    if (s.partialCreditCheck) {
      const rp = gradeResponse(s, s.partialCreditCheck.response, s.partialCreditCheck.policy);
      assert.ok(near(rp.earnedPoints, s.partialCreditCheck.earnedPoints), `${t.id} partial ${rp.earnedPoints}`);
      const rb = gradeResponse(s, s.partialCreditCheck.response);
      assert.equal(rb.earnedPoints, 0, `${t.id} default policy must be binary/exact`);
    }
    // No silent JSON-equality fallback: map/sequence types reject structurally wrong responses explicitly.
    if (MAP_TYPES.includes(t.id)) assert.equal(gradeResponse(s, ['x']).reason, 'response_not_object_map');
    if (SEQUENCE_TYPES.includes(t.id)) {
      const reordered = { ...s.sampleCorrectResponse };
      assert.equal(gradeResponse(s, reordered).reason, 'response_not_sequence');
    }
    const omitted = gradeResponse(s, undefined);
    assert.equal(omitted.status, 'omitted'); assert.ok(omitted.gradingMode);
    perType.push({
      type: t.id, nameAr: t.nameAr, sampleId: s.id, gradingMode: rc.gradingMode, declaredGradingMode: t.gradingMode,
      correct: { status: rc.status, earnedPoints: rc.earnedPoints, maxPoints: rc.maxPoints },
      wrong: { status: rw.status, earnedPoints: rw.earnedPoints, maxPoints: rw.maxPoints },
      partialCreditChecked: Boolean(s.partialCreditCheck),
      supportsFormsExport: t.supportsFormsExport, supportsPrint: t.supportsPrint, supportsDigital: t.supportsDigital, formsConversionNote: t.formsConversionNote,
    });
  });
}

await test('Grading: unknown type is refused (no silent fallback), branching invalid transition rejected', () => {
  const u = gradeResponse({ type: 'mystery', answerKey: 'a' }, 'a');
  assert.equal(u.status, 'unsupported_type'); assert.equal(u.earnedPoints, null);
  const story = QUESTION_TYPE_SAMPLES.find(s => s.type === 'branching_story');
  assert.equal(gradeResponse(story, ['start', 'teacher2']).reason, 'invalid_transition');
  assert.equal(gradeResponse(story, ['start', 'ask']).status, 'incomplete_path');
  const numeric = QUESTION_TYPE_SAMPLES.find(s => s.type === 'numeric');
  assert.equal(gradeResponse(numeric, '170').reason, 'unit_mismatch');
});

// ---------------- 2. Multi-form (A–D) from the 25 samples ----------------
await test('Multi-form: 4 forms, fixed ids/versions, key-text invariance, non-option keys kept, bubble slots, gaps', () => {
  const multi = buildMultiFormAssessment({ id: 'wisaa-25-types', title: 'نماذج الأنواع الـ25', seed: 20261201 }, QUESTION_TYPE_SAMPLES, 4);
  assert.equal(multi.formCount, 4);
  assert.equal(multi.hasGaps, false);
  const baseIds = QUESTION_TYPE_SAMPLES.map(q => `${q.id}@${q.version}`).sort();
  const optionItems = QUESTION_TYPE_SAMPLES.filter(q => keyTexts(q).length > 0);
  const singleOptionItems = optionItems.filter(q => q.type !== 'multi_select' && keyTexts(q).length === 1);
  let shuffledSomewhere = 0;
  const invariance = [];
  for (const form of multi.forms) {
    assert.deepEqual(form.items.map(i => `${i.questionId}@${i.questionVersion}`).sort(), baseIds, `${form.formCode} ids`);
    assert.equal(form.bubbleSheetSlots, singleOptionItems.length, `${form.formCode} bubble slots`);
    assert.ok(form.bubbleSheetSlots <= form.bubbleSheetCapacity);
    assert.equal(form.nonBubbleItemCount, 25 - singleOptionItems.length);
    const bubbleSlots = form.items.filter(i => i.bubbleSlot !== null).map(i => i.bubbleSlot);
    assert.deepEqual(bubbleSlots, bubbleSlots.map((_, i) => i + 1), 'bubble slots sequential');
    for (const item of form.items) {
      const orig = QUESTION_TYPE_SAMPLES.find(q => q.id === item.questionId);
      const texts = keyTexts(orig);
      if (texts.length) {
        assert.deepEqual([...item.correctOptionText].sort(), [...texts].sort(), `${form.formCode} ${orig.id} key text`);
        const origOrder = optList(orig).map(o => o.text).join('|');
        if (item.options.map(o => o.text).join('|') !== origOrder) shuffledSomewhere++;
        // Letter printed on the key points at the same text in this form's option order.
        const letters = Array.isArray(item.correctSlotLetter) ? item.correctSlotLetter : [item.correctSlotLetter];
        assert.deepEqual(letters.map(l => item.options[LETTERS.indexOf(l)].text).sort(), [...texts].sort(), `${form.formCode} ${orig.id} letter→text`);
        // The form's own key grades its own correct option as correct.
        const resp = orig.type === 'multi_select' ? item.correctOptionIds : item.correctOptionId;
        assert.equal(gradeResponse({ type: orig.type, options: item.options, answerKey: item.answerKey, points: orig.points }, resp).isCorrect, true);
        invariance.push({ form: form.formCode, questionId: orig.id, keyText: texts, letter: item.correctSlotLetter });
      } else {
        assert.deepEqual(item.answerKey, orig.answerKey, `${form.formCode} ${orig.id} non-option key kept`);
      }
    }
  }
  assert.ok(shuffledSomewhere > 0, 'option shuffling must actually occur in forms B–D for invariance to be meaningful');
  const gap = buildMultiFormAssessment({ totalQuestions: 30 }, QUESTION_TYPE_SAMPLES, 4);
  assert.equal(gap.hasGaps, true); assert.equal(gap.gaps[0].shortfall, 5); assert.equal(gap.forms[0].items.length, 25);
  // Legacy Nafes-style pool with 0-based `correct` index (no answerKey) resolves to the same text in every form.
  const legacy = [{ id: 'n1', type: 'mcq', stem: 'سؤال قديم', options: ['أ', 'ب', 'ج', 'د'], correct: 2 }];
  for (const f of buildMultiFormAssessment({ seed: 5 }, legacy, 4).forms) assert.deepEqual(f.items[0].correctOptionText, ['ج']);
  facts.multiForm = {
    forms: multi.forms.map(f => ({ formId: f.formId, questionCount: f.questionCount, bubbleSheetSlots: f.bubbleSheetSlots, nonBubbleItemCount: f.nonBubbleItemCount, totalPoints: f.totalPoints })),
    optionBasedItems: optionItems.length, optionOrderChangedInstances: shuffledSomewhere, keyTextChecks: invariance.length,
  };
});

// ---------------- 3. Arabic docx with all 25 items ----------------
function studentBody(q) {
  const lines = [q.stem];
  if (q.media?.alt) lines.push(`[صورة: ${q.media.alt}]`);
  if (q.passage) lines.push(`النص: ${q.passage}`);
  if (q.audio?.ttsText) lines.push(`[مادة استماع — يُقرأ للطالب بالتحويل الصوتي (${q.audio.lang})]: ${q.audio.ttsText}`);
  const opts = optList(q);
  if (opts.length) opts.forEach((o, i) => lines.push(`${LETTERS[i]}) ${o.text}`));
  if (Array.isArray(q.items)) q.items.forEach((it, i) => lines.push(typeof it === 'string' ? `• ${it}` : `${i + 1}. ${it.text || ''}${it.media ? `[صورة: ${it.media.alt}]` : ''}`));
  if (Array.isArray(q.targets) && q.targets.some(t => t.text)) lines.push(`الخيارات: ${q.targets.map(t => t.text).join(' / ')}`);
  if (Array.isArray(q.labelBank)) lines.push(`بنك التسميات: ${q.labelBank.join(' / ')}`);
  if (Array.isArray(q.cells)) lines.push(`المربعات: ${q.cells.join(' ')}`);
  if (q.nodes) for (const [id, n] of Object.entries(q.nodes)) lines.push(`(${id}) ${n.text}${n.choices ? ' ← ' + n.choices.map(c => `${c.label} → (${c.next})`).join(' | ') : ''}`);
  if (Array.isArray(q.subQuestions)) q.subQuestions.forEach((sq, i) => {
    lines.push(`${i + 1}) ${sq.stem}`);
    optList(sq).forEach((o, j) => lines.push(`   ${LETTERS[j]}) ${o.text}`));
    if (!optList(sq).length) lines.push('   اكتب هنا: ________');
  });
  if (q.letter) lines.push(`الحرف: ${q.letter} — إرشاد الكتابة: ${q.strokeHint}`);
  if (Array.isArray(q.rubric)) lines.push(`معايير التقدير: ${q.rubric.map(r => `${r.criterion} (${r.max})`).join('، ')}`);
  if (!opts.length && !q.subQuestions) lines.push('اكتب هنا: ______________________');
  return lines.join('\n');
}
function teacherKey(q) {
  const opts = optList(q);
  const optLabel = k => { const i = opts.findIndex(o => o.id === k || o.text === String(k)); return i >= 0 ? `${LETTERS[i]}) ${opts[i].text}` : String(k); };
  const textOf = (arr, id) => (arr || []).find(x => (typeof x === 'object' ? x.id === id : x === id))?.text || id;
  let ans;
  if (MANUAL_RUBRIC_TYPES.includes(q.type)) ans = `تصحيح يدوي بسلم التقدير: ${q.rubric.map(r => `${r.criterion} /${r.max}: ${r.descriptor}`).join(' — ')}${q.modelAnswer ? ` | إجابة نموذجية: ${q.modelAnswer}` : ''}`;
  else if (TEACHER_CHECK_TYPES.includes(q.type)) ans = `تقييم المعلم بالملاحظة: ${q.strokeHint}`;
  else if (COMPOSITE_TYPES.includes(q.type)) ans = q.subQuestions.map((sq, i) => { const so = optList(sq); const k = so.findIndex(o => o.id === sq.answerKey); return `${i + 1}) ${k >= 0 ? `${LETTERS[k]}) ${so[k].text}` : (sq.acceptedAnswers || [sq.answerKey]).join(' / ')}`; }).join(' ؛ ');
  else if (q.type === 'branching_story') ans = `النهايات المقبولة: ${q.answerKey.map(k => `(${k}) ${q.nodes[k].text}`).join(' / ')}`;
  else if (MAP_TYPES.includes(q.type)) ans = Object.entries(q.answerKey).map(([k, v]) => `${textOf(q.items, k) === k && q.items?.find(i => i.id === k)?.media ? q.items.find(i => i.id === k).media.alt : textOf(q.items, k)} ← ${textOf(q.targets, v)}`).join(' ؛ ');
  else if (SEQUENCE_TYPES.includes(q.type)) ans = q.answerKey.map(id => { const it = (q.items || []).find(x => typeof x === 'object' && x.id === id); return it ? (it.text || it.media?.alt) : id; }).join(' ← ');
  else if (Array.isArray(q.answerKey)) ans = q.answerKey.map(optLabel).join(' + ');
  else if (opts.length) ans = optLabel(q.answerKey);
  else ans = `${(q.acceptedAnswers || [q.answerKey]).join(' / ')}${q.unit ? ` ${q.unit}` : ''}${q.tolerance ? ` (سماحية ±${q.tolerance})` : ''}`;
  return `الإجابة: ${ans}\nالتعليل: ${q.explanation}\nنمط التصحيح: ${expectedMode(q.type)}`;
}
const xmlEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

await test('Docx: all 25 items, alt-text & TTS in student section, no answers before teacher key', async () => {
  const STUDENT_H = 'القسم الأول: ورقة الطالب (25 سؤالًا — دون إجابات)';
  const TEACHER_H = 'القسم الثاني: مفتاح المعلم (منفصل — لا يُسلَّم للطالب)';
  const sections = [
    { heading: STUDENT_H, body: 'عينات أصلية لكل نوع من أنواع الأسئلة الـ25 — مسودة تحتاج تحكيم مختص.' },
    ...QUESTION_TYPE_SAMPLES.map((q, i) => ({ heading: `السؤال ${i + 1} — ${QUESTION_TYPES.find(t => t.id === q.type).nameAr}`, body: studentBody(q) })),
    { heading: TEACHER_H, body: 'يتضمن الإجابة والتعليل ونمط التصحيح (آلي حتمي / يدوي / مركب).' },
    ...QUESTION_TYPE_SAMPLES.map((q, i) => ({ heading: `مفتاح السؤال ${i + 1} (${q.id})`, body: teacherKey(q) })),
  ];
  const bytes = buildArabicDocx({
    title: 'وِساع — عينات أنواع الأسئلة الـ25', subtitle: 'تصدير تحقق محلي', contentStatus: 'مسودة تحتاج تحكيم مختص', approvalStatus: 'لم يقدم',
    docVersion: 'v1.0', issuedAt: '2026-12-01', sections,
  });
  await fs.mkdir(evidenceDir, { recursive: true });
  await fs.writeFile(docxPath, bytes);
  const xml = extractDocxXmlEntries(bytes)['word/document.xml'];
  assert.ok(xml.includes('<w:bidi/>') && xml.includes('<w:rtl/>'));
  const split = xml.indexOf(xmlEsc(TEACHER_H));
  assert.ok(split > 0, 'teacher key heading present');
  const student = xml.slice(0, split);
  const teacher = xml.slice(split);
  for (const q of QUESTION_TYPE_SAMPLES) {
    assert.ok(student.includes(xmlEsc(q.stem)), `stem of ${q.id} in student section`);
    if (q.media?.alt) assert.ok(student.includes(xmlEsc(q.media.alt)), `alt of ${q.id}`);
    for (const it of q.items || []) if (it.media) assert.ok(student.includes(xmlEsc(it.media.alt)), `item alt ${it.id}`);
    if (q.audio) assert.ok(student.includes(xmlEsc(q.audio.ttsText)), 'TTS text in student section');
    assert.ok(!student.includes(xmlEsc(q.explanation)), `explanation of ${q.id} leaked into student section`);
    if (q.modelAnswer) assert.ok(!student.includes(xmlEsc(q.modelAnswer)), 'model answer leaked');
    assert.ok(teacher.includes(xmlEsc(`مفتاح السؤال ${QUESTION_TYPE_SAMPLES.indexOf(q) + 1} (${q.id})`)));
  }
  assert.ok(!student.includes('الإجابة:') && !student.includes('التعليل:'), 'no answer/explanation markers in student section');
  assert.equal((teacher.match(/الإجابة:/g) || []).length, 25);
  facts.docx = { path: path.relative(root, docxPath).replaceAll('\\', '/'), bytes: bytes.length, sections: sections.length };
});

// ---------------- 4. Forms export support per type ----------------
await test('Forms export support reported per type from QUESTION_TYPES flags', () => {
  facts.formsExport = QUESTION_TYPES.map(t => ({ type: t.id, supportsFormsExport: t.supportsFormsExport, note: t.formsConversionNote }));
  for (const t of QUESTION_TYPES) assert.equal(typeof t.supportsFormsExport, 'boolean');
  facts.formsExportSupported = facts.formsExport.filter(x => x.supportsFormsExport).length;
});

// ---------------- 5. Track honesty ----------------
await test('Tracks: statuses match measured counts; draft samples never counted', async () => {
  const measurement = JSON.parse(await fs.readFile(path.join(root, NAFES_BANK_MEASUREMENT.source), 'utf8'));
  assert.equal(WISAA_TRACKS.length, 10);
  for (const t of WISAA_TRACKS) {
    assert.ok(TRACK_STATUS_VALUES.includes(t.status), `${t.id} status ${t.status}`);
    for (const k of ['itemCount', 'skillsCount', 'reviewState', 'rightsNote', 'coverageNote']) assert.ok(t[k] !== undefined && t[k] !== '', `${t.id}.${k}`);
    if (t.itemCount === 0) assert.notEqual(t.status, 'reviewed_local_bank', `${t.id} has 0 items but claims a bank`);
    if (t.status === 'reviewed_local_bank') assert.ok(t.itemCount > 0);
    const drafts = TRACK_DRAFT_SAMPLES[t.id] || [];
    assert.equal(t.draftSampleCount, drafts.length, `${t.id} draftSampleCount`);
    assert.ok(drafts.length <= 6);
    for (const d of drafts) {
      assert.equal(validateQuestionRecord(d).valid, true, d.id);
      assert.equal(d.reviewStatus, 'draft_needs_sme'); assert.equal(d.countsTowardTrackItems, false);
      const r = gradeResponse(d, d.answerKey && typeof d.answerKey === 'object' ? d.answerKey : d.answerKey);
      assert.ok(['graded'].includes(r.status), `${d.id} gradable`);
    }
    assert.ok(!/active_starter_bank|active_parity_track/.test(t.status));
  }
  const nafes = WISAA_TRACKS.find(t => t.id === 'nafes');
  assert.equal(nafes.status, 'reviewed_local_bank');
  assert.equal(NAFES_BANK_MEASUREMENT.standardBankItems, measurement.assembledBank.uniqueItems);
  assert.equal(NAFES_BANK_MEASUREMENT.trainingItems, measurement.assembledBank.training);
  assert.equal(NAFES_BANK_MEASUREMENT.skills, measurement.assembledBank.skills);
  assert.equal(NAFES_ACTIVE_INVENTORY.baseItems, measurement.assembledBank.uniqueItems);
  assert.equal(NAFES_ACTIVE_INVENTORY.reassessment, measurement.assembledBank.reassessment);
  assert.equal(NAFES_ACTIVE_INVENTORY.training, measurement.assembledBank.training + NAFES_ACTIVE_INVENTORY.depthPractice);
  assert.equal(NAFES_ACTIVE_INVENTORY.baseItems + NAFES_ACTIVE_INVENTORY.depthPractice, NAFES_ACTIVE_INVENTORY.total);
  assert.equal(NAFES_ACTIVE_INVENTORY.certified, false);
  assert.equal(nafes.itemCount, NAFES_ACTIVE_INVENTORY.total);
  assert.equal(nafes.skillsCount, NAFES_ACTIVE_INVENTORY.skillKeys);
  assert.equal(measurement.assembledBank.duplicateIdRows, 0);
  assert.equal(NAFES_BANK_MEASUREMENT.reassessmentItems, measurement.assembledBank.reassessment);
  assert.equal(NAFES_BANK_MEASUREMENT.previewOnlyReservedAlternatives, measurement.reserved79.count);
  assert.equal(measurement.reserved79.idsInStandardBank, 0);
  assert.equal(measurement.workbook406.idsInStandardBank, 406);
  assert.equal(measurement.workbook406.humanApprovals, 0);
  assert.ok(/0/.test(nafes.reviewState) && nafes.coverageNote.includes('2562') && nafes.coverageNote.includes(String(NAFES_ACTIVE_INVENTORY.total)));
  const coverage = JSON.parse(await fs.readFile(path.join(root, 'docs/wisaa/content-coverage.json'), 'utf8'));
  const v37ExpandedTracks = new Set(['nafes', 'general-ed', 'central-exams']);
  for (const t of WISAA_TRACKS) {
    const c = coverage.tracks.find(x => x.id === t.id);
    assert.ok(c, `coverage.json missing ${t.id}`);
    assert.equal(c.status, t.status);
    if (v37ExpandedTracks.has(t.id)) {
      assert.ok(t.itemCount >= c.itemCount, `${t.id} active itemCount (${t.itemCount}) below historical baseline (${c.itemCount})`);
    } else {
      assert.equal(c.itemCount, t.itemCount);
      assert.equal(c.skillsCount, t.skillsCount);
    }
  }
  facts.tracks = WISAA_TRACKS.map(t => ({ id: t.id, status: t.status, itemCount: t.itemCount, skillsCount: t.skillsCount, draftSampleCount: t.draftSampleCount }));
});

// ---------------- 5b. Learner-serving fields & OMR guards ----------------
await test('Samples expose id/type/stem/options{id,text}/answerKey/explanation/skillId/version/nameAr', () => {
  for (const s of QUESTION_TYPE_SAMPLES) {
    for (const k of ['id', 'type', 'stem', 'explanation', 'skillId', 'version', 'nameAr']) assert.ok(s[k], `${s.id}.${k}`);
    assert.ok('answerKey' in s, `${s.id}.answerKey`);
    if (['mcq', 'true_false', 'multi_select', 'missing_letter', 'harakat_practice'].includes(s.type)) {
      assert.ok(Array.isArray(s.options) && s.options.every(o => o && typeof o.id === 'string' && typeof o.text === 'string'), `${s.id} options {id,text}`);
    }
  }
});

await test('OMR: non-numeric written marks never become 0; missing strip formId is blocked', () => {
  const key = { formId: 'F-A', answerKey: [{ slot: 1, questionId: 'q1', correctSlotLetter: 'أ', points: 1 }] };
  for (const bad of [null, undefined, '', 'abc', NaN]) {
    const r = processOmrStrip({ formId: 'F-A', studentId: 's1', marks: [{ slot: 1, selected: 'أ', confidence: 1 }], teacherWrittenMarks: [{ id: 'w1', maxPoints: 5, earnedPoints: bad }] }, key);
    assert.equal(r.status, 'pending_teacher_review', `written ${String(bad)}`);
    assert.equal(r.totalEarned, null);
    assert.ok(r.needsReview.some(n => n.issue === 'invalid_written_mark'));
  }
  const okNum = processOmrStrip({ formId: 'F-A', studentId: 's1', marks: [{ slot: 1, selected: 'أ', confidence: 1 }], teacherWrittenMarks: [{ id: 'w1', maxPoints: 5, earnedPoints: '4' }] }, key);
  assert.equal(okNum.totalEarned, 5);
  const missing = processOmrStrip({ studentId: 's1', marks: [{ slot: 1, selected: 'أ' }] }, key);
  assert.equal(missing.ok, false); assert.equal(missing.blockedReason, 'form_id_missing'); assert.ok(missing.messageAr);
  const bothMissing = processOmrStrip({ studentId: 's1', marks: [{ slot: 1, selected: 'أ', confidence: 1 }] }, { answerKey: key.answerKey });
  assert.equal(bothMissing.ok, true);
});

// ---------------- 6. Language lab ----------------
await test('Language lab: 26 letters start with their letter; per-book disclaimer present', () => {
  assert.equal(ALPHABET_DATA.length, 26);
  for (const l of ALPHABET_DATA) assert.ok(l.word.toUpperCase().startsWith(l.upper), `${l.upper}: ${l.word}`);
  for (const b of CURRICULUM_BOOKS) {
    assert.ok(/ليست منسوخة/.test(b.disclaimerAr) && /مختص/.test(b.disclaimerAr) && /الترخيص/.test(b.disclaimerAr), b.id);
  }
});

const failed = results.filter(r => !r.passed);
const summary = {
  passed: failed.length === 0,
  checkedAt: new Date().toISOString(),
  total: results.length,
  passedCount: results.length - failed.length,
  failedCount: failed.length,
  deterministicTypes: perType.filter(p => p.gradingMode === 'deterministic').map(p => p.type),
  manualTypes: perType.filter(p => p.gradingMode === 'manual').map(p => p.type),
  compositeTypes: perType.filter(p => p.gradingMode === 'composite').map(p => p.type),
  perType,
  facts,
  results,
};
await fs.mkdir(path.dirname(receiptPath), { recursive: true });
await fs.writeFile(receiptPath, JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify({ passed: summary.passed, total: summary.total, failed: failed.map(f => ({ name: f.name, error: f.error.split('\n').slice(0, 3).join(' | ') })),
  deterministic: summary.deterministicTypes.length, manual: summary.manualTypes.length, composite: summary.compositeTypes.length, receipt: receiptPath }, null, 2));
if (!summary.passed) process.exit(1);
