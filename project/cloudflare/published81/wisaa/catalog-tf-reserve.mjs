import {readPinned} from './catalog-pack-loader.mjs';
import {collectCatalogBankResultAsync} from './catalog-lib.mjs';
import {validateQuestionRecord} from './content-engine.mjs';
import {WisaaError} from './wisaa-http.mjs';

// Private, independently authored binary statements. Lesson references are
// anchors for scope only. Neither a stem nor an answer is derived from an MCQ.
export const TF_ROWS = Object.freeze([
  ["m1","131336c9dd8528523f51ee516a55bd92b833af8efb708433d954b88e11226290",68698,140,["digital","english","islamic","math","reading","science","social"]],
  ["m2","bff341f239c53ffd20d7832f169a147c1d5510a2cae6dd3d15132fa2e6ae2f21",70296,140,["digital","english","islamic","math","reading","science","social"]],
  ["m3","ebbfec01b595d8953f7b4c4c62b56e7f9bc6d1a27d588b1cedbff41a1d273504",79784,160,["critical","digital","english","islamic","math","reading","science","social"]],
  ["p1","febe59d28c2f813f6aea77e017e3fad705b9af77203224978443b3495a81831c",43178,100,["english","islamic","math","reading","science"]],
  ["p2","05cd4267a71acf0f5bf206327a4021af465117457c66d5a6822396415a92b618",45678,100,["english","islamic","math","reading","science"]],
  ["p3","6fef095af984ad252fa4b53c781bb6fced3c573499f775d09a62fcab0e8701a9",44914,100,["english","islamic","math","reading","science"]],
  ["p4","f46ae024fe74a846d98994cafabead5f18cf0bd3dc89320ebaba9923b8a16190",65736,140,["digital","english","islamic","math","reading","science","social"]],
  ["p5","3a8af60be28d7333956000478e5c282667acdfc30f6b47aa5176bfe85ef6629c",65048,140,["digital","english","islamic","math","reading","science","social"]],
  ["p6","524fc1db14f4388de1f02c14721ae8494d6b7d082bbbdaa9269a93110a790c16",69589,140,["digital","english","islamic","math","reading","science","social"]],
  ["s1","52415a032d1fdadd669b478e451a2e83b45fbeb0806b0c655736a2326f8f74da",96265,180,["biology","chemistry","critical","digital","english","islamic","math","physics","reading"]],
  ["s2","7b98695b500fb8123872060d01135b241138674c4b1dd22270ee3a85baf31fb4",97822,180,["biology","business","chemistry","digital","english","islamic","math","physics","reading"]],
  ["s3","0e232107f33b0081f890cbadb25907540ecae83a82b57d899534e5dab638964e",86700,160,["biology","business","chemistry","digital","english","math","physics","reading"]],
].map(row => { Object.freeze(row[4]); return Object.freeze(row); }));
const INDEX = new Map(TF_ROWS.map(([gradeId, sha256, bytes, count, subjects]) =>
  [gradeId, {key:'tf18-' + gradeId, gradeId, sha256, bytes, count, subjects}]));

function binary(row) {
  const options = [{id:'opt_1', text:'صواب'}, {id:'opt_2', text:'خطأ'}];
  const correctIndex = row.value ? 0 : 1;
  return {type:'true_false', stem:row.q, explanation:row.e, difficulty:row.difficulty, options,
    correctIndex, correctOptionId:options[correctIndex].id, answerKey:options[correctIndex].text};
}

function validate(pack, descriptor) {
  const invalid = () => { throw new WisaaError(503, 'catalog_pack_schema_invalid',
    'تعذّر التحقق من بنود الصواب والخطأ. أعد المحاولة.', {packKey:descriptor.key, retryable:true}); };
  if (pack?.schemaVersion !== 'wisaa.tf.v18.1' || pack.edition !== '1447' || pack.gradeId !== descriptor.gradeId
    || pack.humanExpertVerified !== false || pack.isOfficialExam !== false || pack.needsHumanSmeSignoff !== true
    || pack.sourceReviewState !== 'internal_checks_only' || pack.rightsStatus !== 'original_authored_1447h'
    || !Array.isArray(pack.items) || pack.items.length !== descriptor.count) invalid();
  const ids = new Set(), stems = new Set();
  for (const row of pack.items) {
    if (!row || !descriptor.subjects.includes(row.subject) || ![1,2].includes(row.semester)
      || ![row.id,row.q,row.e,row.anchor,row.lessonAr].every(x => typeof x === 'string' && x.trim())
      || !row.id.startsWith(descriptor.key + '-' + row.subject + '-s' + row.semester + '-')
      || !row.anchor.startsWith('ws-' + descriptor.gradeId + '-' + row.subject + '-final-s' + row.semester + '-')
      || ids.has(row.id) || stems.has(row.q) || typeof row.value !== 'boolean'
      || !['easy','medium','hard'].includes(row.difficulty) || !['understand','apply','analyze'].includes(row.bloom)
      || !validateQuestionRecord({...binary(row), id:row.id, points:1}).valid) invalid();
    ids.add(row.id); stems.add(row.q); Object.freeze(row);
  }
  Object.freeze(pack.items);
  return Object.freeze(pack);
}

export async function addTrueFalse(env, base, spec) {
  if (!spec.types.includes('true_false')) return base;
  // Remove only the old mechanical conversion, not a genuine binary item.
  const kept = base.questions.filter(q => !(q.type === 'true_false' &&
    /^العبارة الآتية صحيحة:\s*إجابة «/.test(q.stem)));
  const dropped = kept.length !== base.questions.length;
  if (dropped) base = {...base, questions:kept};
  const {gradeId, subject, semester, examType, edition, stage, track, unitIds} = base.scope || {};
  const descriptor = INDEX.get(gradeId);
  if (!descriptor?.subjects.includes(subject) || ![1,2].includes(semester) || examType !== 'final'
    || edition !== '1447' || typeof env?.ASSETS?.fetch !== 'function'
    || spec.sourceText || spec.topic || spec.passages?.length || spec.media?.length || spec.skills?.length || spec.skillId
    || spec.lesson || spec.lessonId || spec.unit || spec.courseId || spec.period || base.scope.period
    || base.teacherOverrideApplied || base.semesterStatus === 'stale') return base;

  // A TF-only scan returns no MCQs. Re-query in exactly the same scope for
  // lesson anchors without returning those MCQs or relaxing the semester.
  const bank = dropped || !spec.types.includes('mcq') || !kept.length
    ? await collectCatalogBankResultAsync(env, {gradeId, subjectId:subject, semester, examType, edition,
      stage, track, unitIds, count:30, types:['mcq']}) : base;
  if (bank.semesterUnverified || bank.semesterStatus !== 'proven' || !bank.questions.length) return base;
  const anchors = new Map(bank.questions.map(q => [q.catalogItemId, q]));
  const pack = await readPinned(env, descriptor, validate);
  const questions = kept.slice();
  const existing = new Set(questions.map(q => q.catalogItemId));
  if (dropped && spec.types.includes('mcq')) {
    for (const q of bank.questions) if (!existing.has(q.catalogItemId)) questions.push(q);
  }
  for (const row of pack.items) {
    if (row.subject !== subject || row.semester !== semester || existing.has(row.id)) continue;
    const anchor = anchors.get(row.anchor);
    if (!anchor || anchor.gradeId !== gradeId || anchor.subject !== subject || anchor.semester !== semester
      || anchor.examType !== examType || anchor.edition !== edition || anchor.semesterStatus !== 'proven'
      || anchor.lessonAr !== row.lessonAr || (row.lessonId !== anchor.lessonId && !(row.lessonId == null && anchor.lessonId?.startsWith('editorial-')))
      || (row.unitId !== anchor.unitId && !(row.unitId == null && anchor.unitId?.startsWith('editorial-')))) continue;
    questions.push({...binary(row), id:'bank_q_' + (questions.length + 1) + '_' + row.id, catalogItemId:row.id,
      gradeId, subject, semester, examType, term:semester, edition, bloom:row.bloom, difficultyCalibration:'editorial_estimate_only',
      semesterTag:anchor.semesterTag, semesterStatus:anchor.semesterStatus, curriculumRef:anchor.curriculumRef,
      lessonAr:row.lessonAr, skillId:'', classificationStatus:'unclassified', eligibleForSkillAnalysis:false,
      lessonAnchorSkillId:anchor.skillId, lessonAnchorOutcomeAr:anchor.outcomeAr, lessonId:anchor.lessonId, unitId:anchor.unitId, unitAr:anchor.unitAr,
      sourceType:'catalog_bank', sourceVersion:row.id.endsWith('-r29')?'tf-reserve-v29':row.id.endsWith('-r28')?'tf-reserve-v28':row.id.endsWith('-r19')?'tf-reserve-v19':'tf-reserve-v18', sourceSha256:descriptor.sha256,
      lessonAnchorId:row.anchor, rightsStatus:pack.rightsStatus, sourceReviewState:pack.sourceReviewState,
      needsHumanSmeSignoff:true, humanExpertVerified:false, isOfficialExam:false});
  }
  if (questions.length === kept.length) return base;
  return {...base, questions, semesterStatus:bank.semesterStatus, semesterTag:bank.semesterTag,
    semesterMatchLabel:bank.semesterMatchLabel, semesterUnverified:false};
}
