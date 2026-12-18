import assert from 'node:assert/strict';
import {createHash, randomBytes} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {Miniflare} from 'miniflare';
import {review81Statements} from './generate-review81-schema.mjs';
import {questionSignature} from '../cloudflare/published81/independent-reassessment.js';
import {localReassessmentCandidates, skillCheckpoint} from '../cloudflare/published81/student-journey.mjs';

const root = path.resolve(import.meta.dirname, '..');
const output = path.resolve(process.argv[2] || '.sites-runtime/reserved-reassessment.json');
const builtRoot = path.resolve(process.argv[3] || root);
const workerPath = path.join(builtRoot, 'dist/server/index.js');
const assetRoot = path.join(builtRoot, 'dist/client');
const worker = await fs.readFile(workerPath);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const oldKeysSha256 = '013b78b96b8a80693e5e2810a03bdea5952a447ae3c0d2df9e6725db90bdf4d5';
const draftPath = 'docs/nafes-audit/evidence/reference-20261126/curriculum/reassessment-drafts/items.json';
const authored = await fs.readFile(path.join(root, draftPath));
assert.equal(hash(authored), 'a6d712e2c6f9eff6b09ff142d391a3cec44aff0dc9578a5a0c8568f16a21445a');
const drafts = JSON.parse(authored).items;
// Old baseline selection consumed "alternative" alongside both activity questions.
// Simulate the real order: first assessment, linked support, then reassessment.
const checkpointFamily = ['anchor','alternative','practiceA','practiceB','reserve'].map(id=>({
  id, question:id, reassessment:id!=='anchor', reservedForReassessment:id==='reserve',
}));
const checkpointAnchor=checkpointFamily[0];
const activityIds=['anchor','practiceA','practiceB'];
const initialPool=localReassessmentCandidates(checkpointFamily,checkpointAnchor,{});
const checkpoint=skillCheckpoint({anchor:checkpointAnchor,questions:checkpointFamily,practiceIds:['anchor'],
  activity:{questionIds:activityIds},reassessmentIds:initialPool.map(q=>q.id),
  freshAlternativeCount:initialPool.length,independent:true},{});
assert.deepEqual(checkpoint.assessmentIds,['practiceA','practiceB']);
const exposure=Object.fromEntries([...checkpoint.assessmentIds,...activityIds].map(id=>[id,true]));
assert.deepEqual(localReassessmentCandidates(checkpointFamily,checkpointAnchor,{exposed:exposure}).map(q=>q.id),['alternative','reserve']);
const origin = 'https://reserved-reassessment.test';
const expected = new Map(drafts.map(draft => [draft.id.replace('draft-reassess-20261126-', 'remeasure-'), draft]));
const makeToken = () => randomBytes(16).toString('hex');
const localService = () => new Miniflare({
  modules: true, script: worker.toString(), compatibilityDate: '2026-05-22',
  cf: false, telemetry: {enabled: false}, d1Databases: {DB: 'reserved-reassessment-tests'},
  bindings: {NAFS_REVIEW81_PRIVATE: '1', REVIEW81_OWNER_EMAIL: 'owner@example.test'},
  serviceBindings: {ASSETS: async request => {
    const route = decodeURIComponent(new URL(request.url).pathname);
    const file = path.resolve(assetRoot, '.' + route);
    if (!file.startsWith(assetRoot + path.sep)) return new Response(null, {status: 404});
    try {return new Response(await fs.readFile(file));}
    catch (error) {if (error.code === 'ENOENT') return new Response(null, {status: 404}); throw error;}
  }},
});
let mf = localService();

async function request(route, {data, csrf, cookie, status = 200} = {}) {
  const headers = {Origin: origin, 'Sec-Fetch-Site': 'same-origin',
    'oai-authenticated-user-id': 'reserved-reviewer', 'oai-authenticated-user-email': 'owner@example.test'};
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  if (csrf) headers['X-CSRF-Token'] = csrf;
  if (cookie) headers.Cookie = cookie;
  const response = await mf.dispatchFetch(origin + route, {
    method: data === undefined ? 'GET' : 'POST', headers, redirect: 'manual',
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const body = await response.json();
  assert.equal(response.status, status, route + ' ' + JSON.stringify(body).slice(0,250));
  return {body, headers: response.headers};
}

const get = async route => (await request(route)).body;
const quizRoute = id => '/api/classroom/assignments/' + id;
async function join(assignment, credentials) {
  const shareCode = assignment.url.split('/').at(-1);
  const response = await request('/api/classroom/join', {data: {shareCode, ...credentials}});
  assert(response.body.questions.every(q => !('correct' in q) && !('explanation' in q) && !('reasons' in q)));
  return {questions: response.body.questions, id: response.body.student.id, csrf: response.body.csrf,
    cookie: response.headers.get('Set-Cookie').split(';')[0]};
}
async function submit(student, answers) {
  const {body} = await request('/api/classroom/student/submit', {...student, data: {answers}});
  const restored = await request('/api/classroom/student', {cookie: student.cookie});
  assert.deepEqual(restored.body.submission, body.submission);
  return body.submission;
}
const signedDraftText = (s, id) => id === 'remeasure-g9-math-absolute'
  ? s.replace('بالحرف س،', 'بالرمز x،') : s.replaceAll('⁄', '/');
const signedDraftOption = (s, id) => id === 'remeasure-g9-math-absolute'
  ? s.replace('، وس = ', '، حيث x = ').replace('س', 'x') : s.replaceAll('⁄', '/');

try {
  const schema = (await review81Statements({includeSeeds:true})).statements;
  async function initializeClassroom() {
    const db = await mf.getD1Database('DB');
    for (const sql of schema) await db.prepare(sql).run();
    return (await get('/review-context')).csrf;
  }
  let teacherCsrf = await initializeClassroom();
  const create = async payload => (await request('/api/classroom/assignments', {
    csrf: teacherCsrf, status: 201, data: {...payload, requestId: makeToken(), dueAt: null, activities: [], kind: 'test'},
  })).body;
  const routes = ['/questions.json', '/easy-supplemental-v2.json', '/easy-practice-v2.json', '/reassessment.json'];
  const banks = await Promise.all(routes.map(get));
  const questions = banks.flatMap(bank => bank.questions);
  const byId = new Map(questions.map(q => [q.id, q]));
  const keys = questions.filter(q => !expected.has(q.id)).map(q => [q.id,q.correct])
    .sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0);
  const preserved = hash(JSON.stringify(keys));
  assert.equal(keys.length, 2534);
  assert.equal(preserved, oldKeysSha256, 'A previous question ID or canonical answer position changed');
  assert.equal(questions.length, 2562); assert.equal(byId.size, questions.length);
  assert.equal(banks[3].questions.length, 608);
  const beforeRetest = banks.slice(0,3).flatMap(bank => bank.questions);
  assert(beforeRetest.every(q => !expected.has(q.id)));
  for (const bank of banks) for (const unit of (bank.activityUnits || []))
    assert(!(unit.questionIds || []).some(id => expected.has(id)), unit.id + ' exposes a reserved item in practice');
  const signatures = new Map();
  for (const q of questions) {
    const signature = questionSignature(q, q.grade, q.subject);
    signatures.set(signature, (signatures.get(signature) || 0) + 1);
  }
  const paths = new Map();
  for (const [id, draft] of expected) {
    const q = byId.get(id);
    assert(q?.reassessment && q.reservedForReassessment, id);
    assert.equal(q.grade, draft.grade); assert.equal(q.subject, draft.subject);
    assert.equal(q.skillId, draft.skillId);
    assert.equal(q.skill, draft.skill); assert.equal(q.group, draft.domain);
    assert.equal(q.baseQuestionId, draft.existingTrainingIds[0]); assert.equal(q.referenceQuestionId, q.baseQuestionId);
    assert.equal(q.evidenceId, id); assert.equal(signatures.get(questionSignature(q,q.grade,q.subject)), 1);
    assert.deepEqual(q.options, draft.options.map(s => signedDraftOption(s, id)));
    assert.equal(q.question, signedDraftText(draft.stem, id)); assert.equal(q.correct, draft.correctIndex);
    assert.equal(q.explanation, draft.explanation.replaceAll('⁄', '/')); assert(q.hint?.trim());
    assert.equal(q.provenance.officialQuestion, false); assert.equal(q.provenance.reviewStatus, 'pending-subject-review');
    assert.equal(q.provenance.draftId, draft.id); assert.equal(q.provenance.outcomeCode, draft.reference.outcomeCode);
    assert.equal(q.provenance.referencePage, draft.reference.pdfPage); assert.equal(q.provenance.indicator, draft.reference.indicator);
    assert.equal(decodeURI(q.provenance.source), draft.reference.url.split('#')[0]);
    assert(draft.existingTrainingIds.every(trainingId => byId.has(trainingId)));
    const family = [...draft.existingTrainingIds.map(trainingId => byId.get(trainingId)), q];
    const anchor = family[0];
    const fresh = localReassessmentCandidates(family, anchor, {});
    const initial = skillCheckpoint({
      anchor, grade:q.grade, subject:q.subject, questions:family, baseQuestions:family.slice(0,-1),
      practiceIds:draft.existingTrainingIds, reassessmentIds:fresh.map(row => row.id),
      freshAlternativeCount:fresh.length, independent:fresh.length > 0,
    }, {});
    assert(initial.assessmentIds.length && initial.assessmentIds.every(trainingId => draft.existingTrainingIds.includes(trainingId)));
    const experienced = {exposed: Object.fromEntries([...draft.existingTrainingIds,...initial.assessmentIds].map(id => [id,1]))};
    assert.deepEqual(localReassessmentCandidates(family, anchor, experienced).map(row => row.id), [id]);
    experienced.exposed[id] = 2;
    assert.deepEqual(localReassessmentCandidates(family, anchor, experienced), []);
    assert(!('reasons' in q) && !('distractorReasons' in q));
    const {review} = await get('/question-option-review/' + id + '.json');
    assert.deepEqual(review.options, q.options); assert.equal(review.question, q.question);
    assert.equal(review.correct, q.correct); assert.equal(review.reasons.length, 4);
    assert.equal(new Set(review.reasons).size, 4); assert(review.reasons.every(reason => typeof reason === 'string' && reason.trim().length >= 20));
    assert.equal(review.reasons[q.correct], q.explanation);
    const key = q.grade + '/' + q.subject;
    if (!paths.has(key)) paths.set(key, []);
    paths.get(key).push(q);
  }

  const results = [];
  for (const [scope, selected] of paths) {
    // Each subject has its own synthetic classroom and database. Issuing
    // assessments for all five from one teacher would exceed the normal quota.
    if (results.length) {
      await mf.dispose();
      mf = localService();
      teacherCsrf = await initializeClassroom();
    }
    const [grade, subject] = scope.split('/');
    const common = {grade, subject, className: 'مجموعة تجريبية'};
    const ordinaryCatalog = await get('/api/classroom/catalog?grade=' + grade + '&subject=' + subject);
    assert(ordinaryCatalog.questions.every(question => !expected.has(question.id)), scope + ' ordinary teacher catalogue exposes a reserved item');
    const staleDraft = await request('/api/classroom/assignments', {csrf:teacherCsrf, status:400, data:{
      ...common, requestId:makeToken(), title:'مسودة عادية', kind:'test', joinMode:'name',
      questionIds:[selected[0].id], activities:[], students:[], dueAt:null,
    }});
    assert.equal(staleDraft.body.error, 'invalid_questions');
    const source = await create({...common, title: 'قياس أولي', joinMode: 'name', students: [],
      questionIds: selected.map(q => q.baseQuestionId)});
    const baseline = await get(quizRoute(source.id));
    const learner = await join(source, {name: 'طالب مراجعة', attemptToken: randomBytes(32).toString('hex')});
    const wrong = Object.fromEntries(baseline.questions.map(q => [q.id, {choice:(q.correct + 1) % 4}]));
    assert.equal((await submit(learner, wrong)).score, 0);

    for (const [index, q] of selected.entries()) {
      const skillId = JSON.stringify([q.group,q.skill]);
      const followupUrl = quizRoute(source.id) + '/remediation?skillId=' + encodeURIComponent(skillId);
      const support = await get(followupUrl);
      assert(support.eligible, q.id); assert(support.questionIds.length, q.id);
      assert(support.questionIds.every(id => !expected.has(id)), 'Support disclosed ' + q.id);
      const assessment = await get(followupUrl + '&stage=check');
      assert(assessment.eligible && assessment.independence.verified, q.id);
      assert.deepEqual(assessment.questionIds, [q.id]); assert(assessment.warnings.some(w => w.includes('فقرة متابعة واحدة')));
      const followup = await create({...common, title: 'إعادة قياس ' + q.skill, joinMode: 'code',
        students: assessment.targetStudents.map(s => s.name), questionIds: assessment.questionIds,
        remediation: {sourceAssignmentId: source.id, stage: 'check', skillId, targetRevision: assessment.targetRevision}});
      const checkStudent = await join(followup, {code: followup.roster[0].code});
      assert.deepEqual(checkStudent.questions.map(row => row.id), [q.id]);
      assert.equal(checkStudent.questions[0].question, q.question);
      assert.deepEqual(checkStudent.questions[0].options, q.options);
      const correct = index % 2 === 0;
      const choice = correct ? q.correct : (q.correct + 1) % 4;
      const receipt = await submit(checkStudent, {[q.id]: {choice}});
      assert.equal(receipt.score, Number(correct));
      const stored = await get(quizRoute(followup.id));
      const row = stored.students.find(s => s.id === checkStudent.id);
      assert.equal(row.score, receipt.score); assert.equal(row.answers[q.id].choice, choice);
      const final = await get(followupUrl + '&stage=check');
      assert.equal(final.eligible, false, q.id + ' was offered again'); assert.deepEqual(final.questionIds, []);
      results.push({scope, id:q.id, trainingCount:support.questionIds.length, sourceScore:0, followupScore:row.score,
        savedAnswer:choice, selectedExactlyOnce:true, exhaustedAfterSubmission:true});
    }
  }
  assert.equal(results.length,28); assert.equal(paths.size,5);
  assert.equal(hash(await fs.readFile(workerPath)), hash(worker));
  const evidence = {passed:true, environment:'Built owner-private Worker, native local workerd/D1, synthetic teacher and students',
    workerSha256:hash(worker), originalIdsAndKeys:keys.length, originalIdsAndKeysSha256:preserved, originalReassessment:580,
    totalQuestions:questions.length, reassessmentQuestions:banks[3].questions.length, added:results.length,
    draftSha256:hash(authored), scopes:[...paths.keys()], optionReasons:4*expected.size, results};
  await fs.mkdir(path.dirname(output), {recursive:true});
  await fs.writeFile(output, JSON.stringify(evidence,null,2) + '\n');
  console.log(JSON.stringify({passed:true, questions:questions.length, reassessments:banks[3].questions.length, accepted:results.length, worker:hash(worker)}));
} finally {
  await mf.dispose();
}

