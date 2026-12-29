// Independent alternatives are supplemental drafts. A pinned record describes
// its own task, options, key and level. It can be used only with an in-scope,
// verified source item for the same lesson and declared skill.
import {readPinned} from './catalog-pack-loader.mjs';
import {PAIR_ROWS} from './catalog-pairs-index.mjs';
import {WisaaError} from './wisaa-http.mjs';
import {excludeFromPairPool} from './curriculum-scope-v19.mjs';

const packs = new Map(PAIR_ROWS.map(([gradeId,sha256,bytes,count]) =>
  [gradeId,{key:'pair19-'+gradeId,gradeId,sha256,bytes,count}]));
const required = ['anchor','lessonAr','lessonId','unitId','subject','skillId','q','e'];
function validate(pack,desc) {
  const invalid=()=>{throw new WisaaError(503,'catalog_pack_schema_invalid','تعذّر التحقّق من حزمة بدائل النموذج.')};
  if(pack?.schema!=='wisaa.independent.alternatives.v19'||pack.gradeId!==desc.gradeId||
    pack.edition!=='1447'||pack.examType!=='final'||pack.humanExpertVerified!==false||
    pack.isOfficialExam!==false||pack.needsHumanSmeSignoff!==true||pack.sourceReviewState!=='internal_checks_only'||
    pack.rightsStatus!=='original_authored_1447h'||pack.difficultyCalibration!=='editorial_estimate_only'||
    !Array.isArray(pack.items)||pack.items.length!==desc.count)invalid();
  const ids=new Set(),stems=new Set();
  for(const q of pack.items) {
    if(!q||!q.id?.startsWith('ws-pair19-'+pack.gradeId+'-'+q.subject+'-'+q.semester+'-')||
      ![1,2].includes(q.semester)||ids.has(q.id)||stems.has(q.q)||required.some(k=>typeof q[k]!=='string'||!q[k].trim())||
      !['easy','medium','hard'].includes(q.difficulty)||!['remember','understand','apply','analyze','evaluate','create'].includes(q.bloom)||
      !Array.isArray(q.o)||q.o.length!==4||q.o.some(v=>typeof v!=='string'||!v.trim())||new Set(q.o).size!==4||
      !Number.isInteger(q.c)||q.c<0||q.c>=4)invalid();
    ids.add(q.id);stems.add(q.q);Object.freeze(q.o);Object.freeze(q);
  }
  Object.freeze(pack.items);
  return Object.freeze(pack);
}

export async function pairedCandidates(env,draft,bank) {
  const {gradeId,subjectId,semester,edition,examType}=draft;
  const descriptor=packs.get(gradeId);
  if(!descriptor||!bank.length||!env?.ASSETS?.fetch||edition!=='1447'||examType!=='final'||
    !subjectId||![1,2].includes(+semester)||draft.sourceText||draft.sourceReference||
    draft.period||draft.topic||draft.passage||draft.lessonId||draft.skillId||excludeFromPairPool(draft))return [];
  const anchors=new Map(bank.map(q=>[q.catalogItemId,q]));
  const pack=await readPinned(env,descriptor,validate);
  const pool=[];
  for(const row of pack.items) {
    if(row.subject!==subjectId||row.semester!==+semester)continue;
    const a=anchors.get(row.anchor);
    if(!a||a.gradeId!==gradeId||a.subject!==subjectId||a.edition!==edition||a.semester!==row.semester||
      a.examType!==examType||a.semesterStatus!=='proven'||a.lessonAr!==row.lessonAr||a.lessonId!==row.lessonId||
      a.unitId!==row.unitId||a.skillId!==row.skillId||a.difficulty!==row.difficulty||a.bloom!==row.bloom||
      (a.learningOutcomeId||'')!==(row.learningOutcomeId||''))continue;
    const options=row.o.map((text,i)=>({id:'opt_'+(i+1),text}));
    pool.push({id:row.id,catalogItemId:row.id,type:'mcq',stem:row.q,options,answerKey:row.o[row.c],
      correctIndex:row.c,correctOptionId:options[row.c].id,explanation:row.e,gradeId,subject:row.subject,edition,
      examType,semester:row.semester,term:row.semester,semesterStatus:a.semesterStatus,semesterTag:a.semesterTag,
      lessonAr:row.lessonAr,lessonId:row.lessonId,unitId:row.unitId,unitAr:a.unitAr,skillId:row.skillId,
      ...(row.learningOutcomeId?{learningOutcomeId:row.learningOutcomeId}:{}),curriculumRef:a.curriculumRef,
      difficulty:row.difficulty,bloom:row.bloom,difficultyCalibration:pack.difficultyCalibration,
      lessonAnchorId:row.anchor,sourceType:'catalog_bank',sourceVersion:'pairs-v19',sourceSha256:descriptor.sha256,
      sourceReviewState:pack.sourceReviewState,rightsStatus:pack.rightsStatus,isOfficialExam:false,humanExpertVerified:false,needsHumanSmeSignoff:true});
  }
  return pool;
}
