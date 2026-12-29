// A pinned plan maps two distinct tasks to an all-or-nothing editorial
// challenge. Its answers cover both right, first only, second only, neither.
// No single legacy item is reassigned a harder difficulty or a new skill.
import {readPinned} from './catalog-pack-loader.mjs';
import {pairedCandidates} from './catalog-pairs-v19.mjs';
import {addTrueFalse} from './catalog-tf-reserve.mjs';
import {sha256Hex} from './wisaa-http.mjs';

const planFile={key:'challenge29',bytes:126528,sha256:'7b52685d01766406a33fd3cd509467f7c1c3835690a6b7290e7dea1a4c5569d2'};

export async function addChallenges(env,base,spec) {
  const {scope,questions}=base;
  const {gradeId,subject,semester,examType,edition}=scope;
  const target=spec.difficultyQuotas?.hard;
  if(!target || target!==spec.requestedCount || spec.types.length!==1 || spec.types[0]!=='mcq'
    || spec.pinnedQuestions.length || spec.cognitiveLevels?.length || spec.unitIds?.length || spec.unitId
    || spec.sourceReference || base.teacherOverrideApplied || scope.period || questions.filter(q=>q.difficulty==='hard').length>=target) return base;

  const code=[gradeId,subject,semester].join('-');
  const plan=(await readPinned(env,planFile,p=>p))[code];
  if(!plan) return base;
  // Keep the immutable source plan. Re-pin its task inputs to the exact
  // reviewed option order. Never accept a modified or stale distractor.
  const [sourcePin,authored,tasks]=plan;
  const reviewedPins = {
    's2-biology-2': ['733960e1e85eb7d61e8a', 'd60ce337c44f59a2994a'],
    's2-physics-2': ['56e9df133186545599a7', '38b8403dc0ef51b5a32b'],
    's3-digital-2': ['26e82a230c8f467f3644', '69759f207799ef85c11c'],
    's3-physics-1': ['b02655fcf9d6ffa597bd', '09002cdf5bf5e8be5ec7'],
  };
  const expected = reviewedPins[code];
  if (expected && sourcePin !== expected[0]) return base;
  const signature = expected ? expected[1] : sourcePin;
  const variants=await pairedCandidates(env,{gradeId,subjectId:subject,semester,edition,examType},questions);
  const bank=await addTrueFalse(env,base,{...spec,types:['mcq','true_false']});
  // A narrower query, different set of item IDs or a stale pack must never
  // be interpreted with the indices of another plan.
  const rows=[...bank.questions,...variants].sort((a,b)=>a.catalogItemId<b.catalogItemId?-1:1);
  // A surviving ID does not guarantee that an option is still a distractor:
  // pin the task and option order along with its type, key, difficulty and curriculum anchors.
  const evidence=rows.map(q=>[q.catalogItemId,q.stem,q.type,q.difficulty,q.correctIndex,q.options.map(o=>o.text),q.unitId||'',q.lessonId||'']);
  if((await sha256Hex(JSON.stringify(evidence))).slice(0,20)!==signature) return base;
  const out=questions.concat(variants.filter(q=>q.difficulty==='hard'));
  const en=subject==='english';
  function add(a,b,stem,choices,c,explanation) {
    const options=choices.map((text,i)=>({id:'opt_'+(i+1),text}));
    const key=(b?'ws-challenge31-':'ws-authored31-')+code+'-'+(out.length+1);
    out.push({id:key,catalogItemId:key,type:'mcq',stem,options,answerKey:choices[c],correctIndex:c,correctOptionId:options[c].id,
      gradeId,subject,semester,term:semester,examType,edition,semesterStatus:a.semesterStatus,semesterTag:a.semesterTag,
      curriculumRef:a.curriculumRef,lessonAnchorId:a.catalogItemId,lessonAr:b&&a.lessonAr!==b.lessonAr?a.lessonAr+' / '+b.lessonAr:a.lessonAr,
      ...(b?{challengeParts:[a.catalogItemId,b.catalogItemId]}:{lessonId:a.lessonId,unitId:a.unitId,unitAr:a.unitAr}),
      difficulty:'hard',difficultyCalibration:'editorial_estimate_only',classificationStatus:'unclassified',eligibleForSkillAnalysis:false,
      explanation,sourceVersion:b?'compound-v29':'authored-v29',sourceType:'catalog_bank',sourceSha256:planFile.sha256,
      sourceReviewState:'internal_checks_only',needsHumanSmeSignoff:true,humanExpertVerified:false,isOfficialExam:false});
  }
  for(const [i,stem,choices,c,e] of authored) add(rows[i],null,stem,choices,c,e);
  for(const [i,j,x,y,c] of tasks) {
    const a=rows[i],b=rows[j];
    if(!a || !b || i===j || !a.unitId || a.unitId!==b.unitId || b.type!=='mcq' || x===a.correctIndex || y===b.correctIndex ||
       !a.options[x] || !b.options[y] || !Number.isInteger(c) || c<0 || c>3) return base;
    if(![a,b].some(q=>q.difficulty==='medium'||q.difficulty==='hard'))continue;
    const claim=a.type==='true_false';
    const first=claim?(en?'Judge (1) and answer (2)':'قيّم العبارة وأجب عن السؤال'):(en?'Solve both in order':'اختر الإجابتين بالترتيب');
    const stem=first+(en?': (1) ':': (أ) ')+a.stem+(en?'  (2) ':'  (ب) ')+b.stem;
    if(stem.length>260) return base;
    const choices=[0,1,2,3].map(k=>{
      const left=(k^c)&1?x:a.correctIndex, right=(k^c)&2?y:b.correctIndex;
      const t=claim&&en?['True','False'][left]:a.options[left].text;
      return (en?'(1) ':'(أ) ')+t+(en?'   (2) ':'   (ب) ')+b.options[right].text;
    });
    add(a,b,stem,choices,c,(en?'(1) ':'(أ) ')+a.explanation+(en?' (2) ':' (ب) ')+b.explanation);
  }
  return {...base,questions:out};
}
