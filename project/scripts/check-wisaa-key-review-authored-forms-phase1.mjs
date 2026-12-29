// Focused S19/S20 regressions. Local deterministic fixtures; no provider calls.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {validateQuestionBatch, evaluateAssessmentReadiness} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';
import {createSavedAssessment, getAssessmentByShareCode, buildAssessmentVariantPack, stripQuestionForStudent} from '../cloudflare/published81/wisaa/wisaa-assessments.mjs';
import {readZip} from '../cloudflare/published81/wisaa/zip.mjs';
import {generateWisaaQuestions, approveQuestionDraft} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';

const root = path.resolve(import.meta.dirname, '..');
const output = process.argv.find(arg => arg.startsWith('--out='))?.slice(6) || path.join(root, 'docs/wisaa/evidence/phase1-20261226/key-review-authored-forms.json');
const builtFile = path.join(root, 'dist/public-draft/worker.js');
const built = await fs.stat(builtFile);
for (const file of ['wisaa-assessments.mjs','wisaa-question-validator.mjs','wisaa-workflow.mjs']) assert.ok(built.mtimeMs >= (await fs.stat(path.join(root, 'cloudflare/published81/wisaa', file))).mtimeMs, 'Build the current source before this check: ' + file);
const results = [];
const test = async (name, run) => {
  try { await run(); results.push({name, passed:true}); console.log('PASS', name); }
  catch (error) { results.push({name, passed:false, error:String(error.stack || error)}); console.error('FAIL', name, error.message); }
};
const clone = value => JSON.parse(JSON.stringify(value));
const sample = (index, key = 0) => ({id:'pattern_' + index, type:'mcq', stem:['اختر البطاقة المناسبة للتصميم الأول.','حدّد البديل المطلوب في المهمة الثانية.','أي بطاقة توافق تعليمات النشاط الثالث؟','عيّن الاختيار المناسب للتمرين الرابع.','اختر البديل الذي يطابق نموذج المهمة الخامسة.','حدّد البطاقة الموافقة للنشاط السادس.','عيّن البطاقة الملائمة للمهمة السابعة.','حدد اختيارك للتمرين الثامن.'][index % 8], options:['الأزرق','الأحمر','الأخضر','الأصفر'].map((text, option) => ({id:'opt_' + option, text})), answerKey:'opt_' + key, points:1, skillId:'pattern_review', difficulty:'medium'});

await test('S19 extreme concentration is a review warning, not a deterministic error or automatic shuffle', () => {
  const questions = Array.from({length:5}, (_, i) => sample(i));
  const before = clone(questions);
  const batch = validateQuestionBatch(questions, {requestedCount:5}, {strict:false});
  assert.equal(batch.accepted.length, 5); assert.equal(batch.rejected.length, 0); assert.equal(batch.quarantined.length, 0);
  assert.ok(batch.answerKeyReview.statisticalCodes.includes('answer_key_dominance'));
  assert.equal(batch.answerKeyReview.automaticReordering, false);
  assert.ok(batch.accepted.every(question => question.reviewWarnings.includes('answer_key_dominance')));
  const pending = evaluateAssessmentReadiness(questions);
  assert.equal(pending.hasCriticalErrors, false); assert.equal(pending.reviewRequired, true); assert.equal(pending.exportReady, false);
  assert.equal(evaluateAssessmentReadiness(questions, {teacherApproved:true}).exportReady, true);
  assert.equal(approveQuestionDraft({questions:batch.accepted, requestedCount:5}, {role:'teacher'}).exportReady, true);
  assert.equal(validateQuestionBatch(batch.accepted, {requestedCount:5}, {strict:false}).quarantined.length, 0, 'revalidating an advisory-only draft must not turn it into quarantined content');
  assert.deepEqual(questions, before);
});

await test('S19 cyclic keys and unbalanced option lengths reach the common readiness report', () => {
  const cyclic = Array.from({length:8}, (_, i) => sample(i, i % 4));
  assert.ok(evaluateAssessmentReadiness(cyclic).answerKeyReview.statisticalCodes.includes('answer_key_periodicity'));
  const lengthy = Array.from({length:5}, (_, i) => {
    const question = sample(i); question.options[0].text = 'بطاقة زرقاء تحتوي تعليمات تفصيلية خاصة بالنشاط المقترح'; return question;
  });
  const review = evaluateAssessmentReadiness(lengthy);
  assert.equal(review.hasCriticalErrors, false);
  assert.ok(review.answerKeyReview.statisticalCodes.includes('answer_length_pattern'));
});

await test('S19 mock generation carries the same review report into response, quality and draft', async () => {
  const questions = Array.from({length:5}, (_, index) => ({...sample(index), explanation:'تُحدّد تعليمات النشاط البطاقة المطلوبة للمهمة، وتُراجع ملاءمة البدائل قبل الاستخدام.'}));
  let calls = 0;
  const result = await generateWisaaQuestions({AI:{run:async () => {calls++;return {response:{questions}};}}}, {sourceMode:'workers_ai', grade:'الخامس الابتدائي', gradeId:'p5', subject:'العلوم', subjectId:'science', language:'ar', count:5, totalPoints:5, types:['mcq'], typeQuotas:{mcq:5}, difficulty:'medium', maxRegenAttempts:0});
  assert.equal(calls, 1); assert.equal(result.questions.length, 5, JSON.stringify(result.draft));
  for (const container of [result, result.quality, result.draft]) assert.ok(container.answerKeyReview.statisticalCodes.includes('answer_key_dominance'));
  assert.ok(result.questions.every(question => question.reviewWarnings.includes('answer_key_dominance')));
  assert.equal(result.exportReady, false);
});

await test('S19 explicit visual answer labels block export, while a matching image label remains advisory', () => {
  const ordinary = {...sample(0), media:{type:'image', src:'/assets/pattern.png', alt:'الأزرق'}};
  const cue = evaluateAssessmentReadiness([ordinary], {teacherApproved:true});
  assert.equal(cue.hasCriticalErrors, false); assert.equal(cue.exportReady, true);
  assert.ok(cue.answerKeyReview.visualFindings.some(finding => finding.code === 'answer_visual_cue'));
  const leaked = {...ordinary, media:{...ordinary.media, alt:'الإجابة الصحيحة: الأزرق'}};
  const gate = evaluateAssessmentReadiness([leaked], {teacherApproved:true});
  assert.equal(gate.hasCriticalErrors, true); assert.equal(gate.exportReady, false);
  assert.ok(gate.criticalErrors.some(item => item.codes.includes('answer_visual_leak')));
  const rejected = validateQuestionBatch([leaked], {}, {strict:false});
  assert.equal(rejected.accepted.length, 0); assert.ok(rejected.rejected[0].reasonCodes.includes('answer_visual_leak'));
  const hidden = {...ordinary, media:{type:'image', alt:'شكل', svg:'<svg xmlns="http://www.w3.org/2000/svg"><g data-answer="الأزرق"/></svg>'}};
  assert.equal(evaluateAssessmentReadiness([hidden], {teacherApproved:true}).hasCriticalErrors, true);
  const staleAliases = [
    {id:'tf_leak', type:'true_false', stem:'حدّد صحة العبارة التدريبية.', options:[{id:'opt_1',text:'صواب'},{id:'opt_2',text:'خطأ'}], answerKey:true, correctOptionId:'opt_2', points:1, media:{type:'image',src:'/assets/pattern.png',alt:'الإجابة الصحيحة: صواب'}},
    {...sample(0), type:'multi_select', answerKey:['opt_0','opt_1'], correctOptionId:'opt_2', media:{type:'image',src:'/assets/pattern.png',alt:'الإجابة الصحيحة: الأحمر'}},
  ];
  for (const question of staleAliases) assert.ok(evaluateAssessmentReadiness([question], {teacherApproved:true}).criticalErrors.some(item => item.codes.includes('answer_visual_leak')), 'a stale derived alias must not hide a leak of the actual key');
});

await test('S19 logical alternative order and student key isolation are preserved', () => {
  const ordered = {...sample(0), options:['١','٢','٣','٤'].map((text, i) => ({id:'opt_' + i, text})), shuffleOptions:false};
  const batch = validateQuestionBatch([ordered], {}, {strict:false});
  assert.equal(batch.accepted.length, 1); assert.equal(batch.accepted[0].shuffleOptions, false);
  assert.deepEqual(batch.accepted[0].options, ordered.options);
  const publicReview = evaluateAssessmentReadiness([stripQuestionForStudent(ordered)], {studentOnly:true});
  assert.equal(publicReview.answerKeyReview, null);
  assert.ok(!JSON.stringify(publicReview).includes('keyVector'));
});

const raw = new DatabaseSync(':memory:');
raw.exec('CREATE TABLE wisaa_saved_assessments (id TEXT PRIMARY KEY, scope_id TEXT, owner_id TEXT, title TEXT, track_id TEXT, share_code TEXT UNIQUE, policy_json TEXT, forms_json TEXT, version INTEGER, status TEXT, created_at INTEGER, updated_at INTEGER)');
const statement = (sql, args = []) => ({bind:(...values) => statement(sql, values), first:async () => raw.prepare(sql).get(...args) || null, all:async () => ({results:raw.prepare(sql).all(...args)}), run:async () => ({success:true, meta:{changes:Number(raw.prepare(sql).run(...args).changes)}})});
const db = {prepare:sql => statement(sql), batch:async statements => {raw.exec('BEGIN'); try {const result=[];for(const item of statements) result.push(await item.run()); raw.exec('COMMIT'); return result;} catch(error) {raw.exec('ROLLBACK');throw error;}}};
const actor = {teacherId:'phase1_teacher', scopeId:'teacher:phase1_teacher', role:'teacher'};
const math = (id, stem, choices, key, difficulty) => ({id, type:'mcq', stem, options:choices.map((text, i) => ({id:'opt_' + i, text})), answerKey:'opt_' + key, points:1, subject:'الرياضيات', grade:'الرابع الابتدائي', skillId:'arithmetic', difficulty, humanExpertVerified:true});
const primary = [math('a_1','بطاقة ألف: ما ناتج ٢ + ٣؟',['٥','٦','٧','٨'],0,'easy'), math('a_2','بطاقة ألف الثانية: ما ناتج ٩ − ٣؟',['٤','٥','٦','٧'],2,'medium')];
const alternative = [math('b_1','بطاقة باء: ما ناتج ٤ + ٥؟',['٧','٩','١٠','١١'],1,'hard'), math('b_2','بطاقة باء الثانية: ما ناتج ١٠ − ٢؟',['٦','٧','٨','٩'],2,'medium')];
const shuffled = clone(primary).reverse().map(question => ({...question, options:[...question.options].reverse()}));
const request = {title:'نماذج مؤلفة محفوظة', trackId:'general-ed', status:'assigned', teacherApproved:true, formCount:3, expectedTotalPoints:2, blueprint:{totalQuestions:2, totalPoints:2}, policy:{sessionMode:'practice', allowSessionlessPractice:true, durationMinutes:0, sourceReview:{kind:'forged', reviewerId:'intruder'}}, questions:primary, authoredForms:[{formCode:'أ',kind:'primary',questions:primary},{formCode:'ب',kind:'independent_variant',questions:alternative,humanEquivalenceVerified:true},{formCode:'ج',kind:'shuffled_copy',questions:shuffled}]};
let assessment;

await test('S20 authored B and reordered C persist exact question IDs, answers, difficulty and honest metadata', async () => {
  assessment = await createSavedAssessment(db, actor, request);
  const row = await db.prepare('SELECT forms_json, policy_json FROM wisaa_saved_assessments WHERE id=?').bind(assessment.id).first();
  const forms = JSON.parse(row.forms_json).forms;
  assert.deepEqual(forms[1].items.map(item => item.questionId), alternative.map(item => item.id));
  assert.deepEqual(forms[1].items.map(item => item.answerKey), alternative.map(item => item.answerKey));
  assert.deepEqual(forms[1].items.map(item => item.difficulty), ['hard','medium']);
  assert.deepEqual(forms[2].items.map(item => item.questionId), shuffled.map(item => item.id));
  assert.deepEqual(forms[2].items[0].options, shuffled[0].options);
  assert.equal(forms[2].kind, 'shuffled_copy');
  assert.equal(forms[1].humanEquivalenceVerified, false); assert.equal(forms[1].statisticalEquivalenceClaim, false);
  assert.ok(forms.every(form => form.items.every(item => item.humanExpertVerified === false)));
  const review = JSON.parse(row.policy_json).sourceReview;
  assert.equal(review.kind, 'teacher_self_review'); assert.equal(review.reviewerId, actor.teacherId);
  assert.equal(review.formsHash, createHash('sha256').update(JSON.stringify(forms)).digest('hex'));
  const student = await getAssessmentByShareCode(db, assessment.shareCode, {formCode:'FORM-ب'});
  assert.deepEqual(student.selectedForm.items.map(item => item.questionId), alternative.map(item => item.id));
  assert.ok(!JSON.stringify(student).includes('answerKey'));
});

await test('S20 variant B student/key/ZIP exports use its stored content and matching identity', async () => {
  assert.ok(assessment);
  const metadata = await buildAssessmentVariantPack(db, actor, assessment.id, {form:'ب', part:'meta'});
  assert.ok(metadata.meta.keySummary.every(item => /^b_/.test(item.questionId)));
  const archive = await buildAssessmentVariantPack(db, actor, assessment.id, {form:'1', part:'zip', printOpts:{font:'naskh'}});
  const entries = await readZip(archive.bytes);
  for (const name of ['01-student-form-b.docx','02-teacher-key-form-b.docx']) {
    const doc = await readZip(entries.get(name));
    const xml = new TextDecoder().decode(doc.get('word/document.xml'));
    const visible = [...xml.matchAll(/<(?:w|m):t\b[^>]*>([\s\S]*?)<\/(?:w|m):t>/g)].map(match => match[1]).join(' ');
    if (name.startsWith('01-')) {
      assert.ok(visible.includes('بطاقة باء'), 'student B must contain its own stems');
      assert.ok(!visible.includes('بطاقة ألف'));
    } else {
      const digits = visible.replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
      assert.match(digits, /(?:^|\D)9(?:\D|$)/, 'teacher B key must contain its first correct answer');
      assert.match(digits, /(?:^|\D)8(?:\D|$)/, 'teacher B key must contain its second correct answer');
    }
    assert.ok(new TextDecoder().decode(doc.get('docProps/core.xml')).includes(metadata.meta.formId));
  }
  const manifest = JSON.parse(new TextDecoder().decode(entries.get('variant-pairing-manifest.json')));
  assert.equal(manifest.formId, metadata.meta.formId);
});

await test('S20 invalid identities, count/points mismatches and forged review are rejected or ignored', async () => {
  const attempt = async (change, code) => {const body=clone(request);change(body);await assert.rejects(() => createSavedAssessment(db,actor,body), error => error.code === code);};
  await attempt(body => {body.authoredForms[1].questions[1].id='b_1';}, 'authored_form_question_identity');
  await attempt(body => {body.authoredForms[1].questions.pop();}, 'authored_form_totals_mismatch');
  await attempt(body => {body.authoredForms[1].questions[0].points=2;}, 'authored_form_totals_mismatch');
  await attempt(body => {body.authoredForms[1].questions[0].id='a_1';}, 'authored_form_id_conflict');
  await attempt(body => {body.authoredForms[0].questions[0].stem='محتوى مختلف عن النموذج الأساسي';}, 'authored_primary_mismatch');
  await attempt(body => {body.formCount=4;}, 'invalid_authored_forms');
  for (const type of ['multi_select','numeric']) await attempt(body => {
    const first = type === 'multi_select'
      ? {...sample(0), type, answerKey:['opt_0'], correctOptionId:'legacy_hint'}
      : {id:'shared_numeric', type, stem:'أدخل عددًا موجبًا وفق اختيار المعلم.', answerKey:5, correctOptionId:'legacy_hint', options:[], points:1};
    const primary = [first, sample(1)];
    const changed = {...clone(first), answerKey:type === 'multi_select' ? ['opt_1'] : 7};
    body.questions=clone(primary); body.formCount=2;
    body.authoredForms=[{formCode:'أ',kind:'primary',questions:clone(primary)},{formCode:'ب',kind:'independent_variant',questions:[changed,sample(2)]}];
  }, 'authored_form_id_conflict');
  const unapproved = await createSavedAssessment(db, actor, {...request, teacherApproved:false});
  assert.equal(unapproved.policy.sourceReview, undefined);
});

raw.close();
const receipt = {schemaVersion:'wisaa.phase1.key-review-authored-forms.v1', checkedDate:'2026-12-26', workerSha256:createHash('sha256').update(await fs.readFile(builtFile)).digest('hex'), total:results.length, passed:results.filter(result => result.passed).length, failed:results.filter(result => !result.passed).length, results, limits:['Local source functions and SQLite with current build prerequisite; this is not hosted or browser evidence.','Answer-pattern findings are heuristics and do not establish pedagogical or statistical equivalence.','Word is inspected as OOXML here, not opened in desktop Microsoft Word.']};
await fs.mkdir(path.dirname(output), {recursive:true}); await fs.writeFile(output, JSON.stringify(receipt,null,2)+'\n');
console.log(JSON.stringify({total:receipt.total,passed:receipt.passed,failed:receipt.failed,output}));
process.exitCode = receipt.failed ? 1 : 0;
