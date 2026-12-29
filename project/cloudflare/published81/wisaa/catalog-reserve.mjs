import {sciencePractice} from './science-practice-1448.mjs';
import {addLandforms} from './science-landforms-v37.mjs';
import {addChallenges} from './catalog-challenge-v29.mjs';
import {readQuestionReserve} from './catalog-pack-loader.mjs';
import {collectCatalogBankResultAsync} from './catalog-lib.mjs';

// Only a proven, in-scope base item can anchor an extra item. The regular
// catalog query applies grade, stage, term, track, course and edition filters.
// No cross-semester borrowing, automatic conversion or difficulty relabelling.
export async function bankCandidates(env, params, spec) {
  return sciencePractice(addLandforms(await reserveCandidates(env, params, spec), spec), spec);
}

async function reserveCandidates(env, params, spec) {
  const base = await collectCatalogBankResultAsync(env, params);
  const {gradeId, subject, semester, examType} = base.scope || {};
  if (!base.questions.length || base.semesterUnverified || base.semesterStatus !== 'proven'
    || ![1,2].includes(semester) || !subject || !gradeId || examType !== 'final' || !spec.types.includes('mcq')
    || base.scope.edition !== '1447' || typeof env?.ASSETS?.fetch !== 'function'
    || spec.sourceText || spec.topic || spec.passages.length || spec.media.length || spec.skills.length || spec.skillId
    || spec.lesson || spec.lessonId || spec.unit || spec.courseId || spec.period
    || (!spec.difficultyQuotas && !spec.pinnedQuestions.length && spec.requestedCount <= base.questions.length)) return base;

  const pack = await readQuestionReserve(env, gradeId);
  if (!pack) return base;
  const anchors = new Map(base.questions.map(q => [q.catalogItemId, q]));
  const questions = base.questions.slice();
  for (const item of pack.items) {
    if (item.subject !== subject || item.semester !== semester) continue;
    const anchor = anchors.get(item.anchor);
    if (!anchor || anchor.gradeId !== gradeId || anchor.subject !== subject || anchor.semester !== semester
      || anchor.examType !== examType || anchor.edition !== pack.edition || anchor.semesterStatus !== 'proven'
      || anchor.lessonAr !== item.lessonAr || (item.lessonId !== anchor.lessonId && !(item.lessonId == null && anchor.lessonId?.startsWith('editorial-')))
      || (item.unitId !== anchor.unitId && !(item.unitId == null && anchor.unitId?.startsWith('editorial-')))) continue;
    const options = item.o.map((text, i) => ({id:'opt_' + (i + 1), text}));
    questions.push({
      id:'bank_q_' + (questions.length + 1) + '_' + item.id, catalogItemId:item.id,
      type:'mcq', stem:item.q, options, answerKey:item.o[item.c], correctIndex:item.c, correctOptionId:options[item.c].id,
      explanation:item.e, difficulty:item.difficulty, difficultyCalibration:pack.difficultyCalibration,
      gradeId, subject, semester, examType, term:semester, edition:pack.edition,
      semesterTag:anchor.semesterTag, semesterStatus:anchor.semesterStatus, curriculumRef:anchor.curriculumRef,
      lessonAr:item.lessonAr, skillId:'', classificationStatus:'unclassified', eligibleForSkillAnalysis:false,
      lessonAnchorSkillId:anchor.skillId, lessonAnchorOutcomeAr:anchor.outcomeAr, lessonId:anchor.lessonId, unitId:anchor.unitId, unitAr:anchor.unitAr,
      sourceType:'catalog_bank', sourceVersion:item.id.endsWith('-r29')?'reserve-v29':item.id.endsWith('-r28')?'reserve-v28':'reserve-v18', sourceSha256:pack.sha256, lessonAnchorId:item.anchor,
      sourceReviewState:'internal_checks_only', needsHumanSmeSignoff:true, humanExpertVerified:false, isOfficialExam:false,
    });
  }
  // The workflow computes coverage and remaining quotas after final selection.
  return addChallenges(env, {...base, questions}, spec);
}
