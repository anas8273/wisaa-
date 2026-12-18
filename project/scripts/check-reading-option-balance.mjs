import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {readingOptionEdits, applyReadingOptionEdits, applyReadingReviewEdits, hasAdaptedReadingReference, questionSourceLabel} from '../cloudflare/published81/reading-option-balance.mjs';
import {additionalCatalog, extendQuestionResponse} from '../cloudflare/published81/question-variety.mjs';
import {reviewedOptionEvidence} from '../cloudflare/published81/reviewed-distractors.mjs';
import {round3Catalog, validateRound3Catalog} from '../cloudflare/published81/round3-skill-completion.mjs';

const edited = Object.entries(readingOptionEdits);
const snapshot = value => structuredClone(value);
const original = ([id, record]) => ({
  id, subject: 'reading', resource: 'test-' + id.match(/g[369]-reading/)[0],
  ...(record.reassessmentBase ? {baseQuestionId: record.reassessmentBase} : {}),
  options: [...record.before], correct: record.correct, ...(record.sourcePage === undefined ? {} : {
    reviewedPdf: true, sourcePage: record.sourcePage,
  }),
});
const other = {id: 'test-g6-math-1', subject: 'math', grade: 'g6'};
const metadata = {id: edited[0][0], grade: 'g3', subject: 'reading'};
const inputs = edited.map(original);
const serving = [...inputs, other];
applyReadingOptionEdits(serving);
assert.equal(serving.at(-1), other);
for (const [i, [id, record]] of edited.entries()) {
  const expected = record.before.map((v, slot) => record.edits[slot]?.text ?? v);
  assert.deepEqual(inputs[i].options, record.before, id + '/source changed');
  assert.deepEqual(serving[i].options, expected, id);
  assert.equal(serving[i].correct, record.correct, id);
  assert.deepEqual(reviewedOptionEvidence[id].options, expected, id + '/learner feedback');
  assert.equal(new Set(reviewedOptionEvidence[id].reasons).size, 4, id);
  for (const [slot, change] of Object.entries(record.edits)) {
    if (change.reason) assert.equal(reviewedOptionEvidence[id].reasons[slot], change.reason, id + '/reason');
  }
}
const references = [...serving];
applyReadingOptionEdits(serving);
assert(serving.every((v, i) => v === references[i]), 'Second pass should preserve entry references');
const referenceFeedback = applyReadingReviewEdits(reviewedOptionEvidence);
assert.deepEqual(referenceFeedback, reviewedOptionEvidence);
assert.throws(() => applyReadingOptionEdits([metadata]), /reading_options_boundary_changed/);
const projected = extendQuestionResponse('/easy-plan-resource-index.json', {questions: [metadata], units: [], videos: []});
assert(projected.questions.every(q => !Object.hasOwn(q, 'correct') && !Object.hasOwn(q, 'options')));
const altered = snapshot(inputs[1]);
altered.options[0] += ' تغير المصدر';
const batch = [inputs[0], altered];
assert.throws(() => applyReadingOptionEdits(batch), /reading_options_boundary_changed/);
assert.equal(batch[0], inputs[0], 'A rejected batch changed an earlier entry');
assert.throws(() => applyReadingOptionEdits([{...inputs[0], subject: 'science'}]), /reading_subject_boundary_changed/);
assert.throws(() => applyReadingOptionEdits([{...inputs[0], correct: (inputs[0].correct + 1) % 4}]), /reading_options_boundary_changed/);
const pdf = inputs.find(q => q.reviewedPdf);
const digits = n => String(n).replace(/\d/g, value => '٠١٢٣٤٥٦٧٨٩'[Number(value)]);
const adapted = serving.find(q => q.id === pdf.id);
const {resources} = JSON.parse(await fs.readFile(new URL('../static-snapshot/assets/content.json', import.meta.url),'utf8'));
const resource = resources.find(r => r.id === adapted.resource);
for (const q of serving.filter(q => q.provenance?.sourceResource)) assert(hasAdaptedReadingReference(q, resources.find(r => r.id === q.resource)), q.id);
assert(!hasAdaptedReadingReference({...adapted, resource: 'another-file'}, resource));
assert(!hasAdaptedReadingReference({...adapted, origin: 'platform-original'}, resource));
assert(!hasAdaptedReadingReference(adapted, {...resource, pages:[]}));
assert(!hasAdaptedReadingReference({...adapted, provenance: {type:'platform-edited',sourceResource:adapted.resource,sourcePage:0}}, resource));
assert.equal(questionSourceLabel(adapted, digits), 'بدائل حرّرتها المنصة عن ملف الدعم المدرسي، صفحة ' + digits(pdf.sourcePage));
assert.equal(questionSourceLabel({...adapted, provenance: {type: 'platform-edited'}}, digits), 'سؤال حرّرته المنصة على النص المرجعي');
assert.equal(questionSourceLabel({...adapted, resource:'another-file'}, digits), 'سؤال حرّرته المنصة على النص المرجعي');
assert.equal(questionSourceLabel(pdf, digits), 'من ملف الدعم المدرسي، صفحة ' + digits(pdf.sourcePage) + ' · صياغة رقمية مراجعة');
assert.equal(questionSourceLabel({...adapted, origin: 'platform-original'}, digits), 'سؤال تدريبي أصلي للمنصة · ليس سؤالًا رسميًا');
assert.equal(questionSourceLabel({subject: 'math', sourcePage: null}, digits), 'سؤال تدريبي أصلي للمنصة · ليس سؤالًا رسميًا');
assert.throws(() => applyReadingOptionEdits([{...pdf, sourcePage: 9999}]), /reading_source_boundary_changed/);
assert.throws(() => applyReadingOptionEdits([{...inputs[0], proof: {kind: 'text-evidence', expected: 'تغيّر المرجع'}}]), /reading_proof_boundary_changed/);
assert.throws(() => applyReadingReviewEdits({[altered.id]: {...altered, reasons: ['أ', 'ب', 'ج', 'د']}}), /reading_options_boundary_changed/);
assert.throws(() => applyReadingReviewEdits({[inputs[0].id]: {...inputs[0], reasons: []}}), /reading_feedback_boundary_changed/);
const raw = await Promise.all(['questions', 'supplemental-questions', 'practice-extension', 'reassessment'].map(async name =>
  JSON.parse(await fs.readFile(new URL('../static-snapshot/assets/' + name + '.json', import.meta.url), 'utf8'))));
const paths = ['/questions.json', '/easy-supplemental-v2.json', '/easy-practice-v2.json', '/reassessment.json'];
const anchors = new Map([...raw[0].questions, ...raw[1].questions].map(q => [q.id, q]));
let projectedReassessments = 0;
for (const [i, source] of raw.entries()) {
  const delivered = new Map(extendQuestionResponse(paths[i], snapshot(source)).questions.map(q => [q.id, q]));
  for (const q of source.questions.filter(q => Object.hasOwn(readingOptionEdits, q.id))) {
    const record = readingOptionEdits[q.id], current = delivered.get(q.id);
    assert.equal(current.correct, record.correct, q.id);
    assert.deepEqual(current.options, reviewedOptionEvidence[q.id].options, q.id);
    if (!record.reassessmentBase) continue;
    projectedReassessments++;
    assert.equal(i, 3);
    assert.equal(q.baseQuestionId, record.reassessmentBase);
    assert.equal(anchors.get(q.baseQuestionId).subject, 'reading', q.id);
    for (const absent of ['grade', 'subject', 'sourcePage', 'reviewedPdf']) assert(!Object.hasOwn(current, absent), q.id + '/' + absent);
  }
}
assert.equal(projectedReassessments, 112);
const legacy = raw[3].questions.find(q => q.id === 'retest-g3-reading-2');
assert.throws(() => applyReadingOptionEdits([{...legacy, baseQuestionId:'test-g3-reading-2'}]), /reading_anchor_boundary_changed/);
assert.throws(() => applyReadingOptionEdits([{...legacy, subject:'math'}]), /reading_subject_boundary_changed/);
assert.throws(() => applyReadingOptionEdits([{...legacy, subject:null}]), /reading_subject_boundary_changed/);
assert.throws(() => applyReadingOptionEdits([{...pdf, subject:undefined}]), /reading_subject_boundary_changed/);
assert(validateRound3Catalog(), 'The underlying catalogue must retain its source/review agreement');
for (const q of round3Catalog.questions.filter(q => q.id in readingOptionEdits)) {
  assert.deepEqual(q.options, readingOptionEdits[q.id].before, q.id);
  assert.deepEqual(additionalCatalog.questions.find(x => x.id === q.id).options, reviewedOptionEvidence[q.id].options);
}
console.log(JSON.stringify({passed: true, editedItems: edited.length, metadataOnly: true, immutableSources: true, idempotence: true, sourceLabelCases: 6, adaptedPagesMatched: serving.filter(q => q.provenance?.sourceResource).length, rawRoutes: paths.length, projectedReassessments, rejectedMutations: 12}));
