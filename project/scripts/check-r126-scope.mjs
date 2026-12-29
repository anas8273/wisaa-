// Offline checks. The inventory is complete for the internal 1447 reference only.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {basename,join} from 'node:path';
import {MODELS, learnerView} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {unifiedSearchHub as hub,unifiedSearchModels as search,parseTeacherIntent as parse} from '../cloudflare/published81/wisaa/wisaa-search-engine.mjs';
import {generateWisaaQuestions,approveQuestionDraft,compareExamVariants} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {verifyMathItem,solveMathStem,evaluateAssessmentReadiness,normalizeGenerationSpec,validateQuestionItem} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';

const env={ASSETS:{fetch:async r=>new Response(readFileSync(join(import.meta.dirname,'../cloudflare/published81/wisaa/bank-packs/v8-1447h',basename(new URL(r.url).pathname))))}};
const bank=(scope,bindings=env)=>generateWisaaQuestions(bindings,{mode:'bank',count:1,types:['mcq'],...scope});
const restricted=new Set(['s1-biology-2','s1-critical-2','s3-digital-2','s3-reading-1','s3-biology-1','s3-biology-2','s2-business-1','s2-business-2','s3-business-1','s3-business-2','s2-chemistry-2','s3-chemistry-2']);
const matrix=[];
for(const course of new Set(MODELS.filter(m=>m.examType==='final').map(m=>m.gradeId+'-'+m.subject))){
  const [gradeId,subjectId]=course.split('-');
  for(const semester of [1,2]){
    const key=course+'-'+semester,blocked=restricted.has(key);
    const scope={gradeId,subjectId,semester,examType:'final',edition:'1447'};
    const found=search('ف'+semester,{grade:gradeId,subject:subjectId,examType:'final',edition:'1447'});
    assert.equal(found.models.length,blocked?0:2,key);
    const models=MODELS.filter(m=>m.gradeId===gradeId&&m.subject===subjectId&&m.examType==='final'&&m.semester===semester);
    assert.equal(models.length,2,key);
    for(const m of models) assert.equal(Boolean(learnerView(m).practiceOnly),blocked,m.id);
    const draft=await bank(scope);
    const approval=approveQuestionDraft(draft);
    const ready=evaluateAssessmentReadiness(draft.questions,{teacherApproved:true});
    assert.equal(draft.questions.length,1,key+' '+draft.note);
    assert.equal(draft.quality.practiceOnly,blocked,key);
    assert.equal(ready.practiceOnly,blocked,key);
    assert.equal(approval.exportReady,!blocked,key+' '+approval.reason);
    assert.equal(ready.exportReady,!blocked,key);
    matrix.push({key,models:found.models.map(m=>m.id),question:draft.questions[0].catalogItemId,practiceOnly:blocked,reason:draft.curriculumReview.reasonId,approved:approval.exportReady,ready:ready.exportReady});
  }
}
assert.equal(matrix.length,168);
assert.equal(matrix.filter(x=>x.practiceOnly).length,12);
console.log(JSON.stringify({reference:'V37-1447',matrix}));

const checks=[];
for(const [q,expected] of [['الرخصة العامة','license'],['الرخصة التخصصية','license'],['القدرات','qudrat'],['التحصيلي','tahsili'],['STEP','step']]){
  const r=hub(q,{restored:{grade:'p6',subject:'science',semester:1},grade:'p6'});
  assert.equal(r.intent.grade,null);assert.equal(r.intent.examType,expected);assert.equal(r.didYouMean,null);
  if(q==='الرخصة التخصصية'){assert.equal(r.models.length,0);assert.match(r.noticeAr,/التخصصية/);}
  else assert.ok(r.models.length && r.models.every(m=>!m.gradeId&&m.examType===expected));
  checks.push({q,intent:r.intent,models:r.models.length,notice:r.noticeAr});
}
const dual=hub('أبي نهائي كيمياء ثاني ثانوي الترمين');
assert.deepEqual(dual.intent.requestedSemesters,[1,2]);assert.equal(dual.intent.semester,null);
assert.match(dual.noticeAr,/ورقتين منفصلتين/);assert.equal(dual.models.length,0);
assert.equal(hub('أبي نهائي كيمياء ثاني ثانوي الفصل الأول').models.length,2);
assert.equal(hub('أبي نهائي كيمياء ثاني ثانوي الفصل الثاني').practiceOnly,true);
checks.push({q:dual.query,intent:dual.intent});
for(const purpose of ['تشخيصي','فتري','نهائي']){
  const expected={'تشخيصي':'diagnostic','فتري':'midterm','نهائي':'final'}[purpose];
  for(const semester of [1,2]){
    const q='علوم خامس '+purpose+' ف'+semester;
    const i=parse(q);assert.deepEqual([i.examType,i.semester,i.period],[expected,semester,null]);
    checks.push({q,examType:i.examType,semester:i.semester});
  }
}
const earth='علوم الأرض والفضاء';
assert.equal(parse(earth+' ثالث ثانوي').subject,'earth_space');
assert.equal(hub(earth+' ثالث ثانوي').models.length,0);
assert.equal((await bank({subject:earth,gradeId:'s3'})).questions.length,0);
for(const q of ['قراءة نافس سادس','اللغة العربية سادس'])assert.equal(parse(q).subject,'reading');
const nafes={examType:'nafes',subjectId:'science',count:5};
const nr=await bank({...nafes,gradeId:'p3'}), valid=await bank({...nafes,gradeId:'p6'});
assert.equal(nr.questions.length,0);assert.match(nr.note,/القراءة أو الرياضيات/);
assert.match(hub('نافس علوم ثالث ابتدائي لدورة ٢٠٢٦').noticeAr,/القراءة أو الرياضيات/);
assert.equal(valid.questions.length,5);assert.ok(valid.questions.every(q=>q.gradeId==='p6'&&q.subject==='science'&&q.examType==='nafes'));
const science={subjectId:'science',gradeId:'p5'};
const central=await bank({...science,examType:'central',edition:'1448'});
assert.ok(central.simulationOnly);assert.equal(central.officialAttributionVerified,false);assert.match(central.note,/إدارة التعليم/);
assert.match(hub('مركزي علوم خامس لعام ١٤٤٨').noticeAr,/إدارة التعليم/);
const final={...science,semester:1,examType:'final'};
const lesson=await bank({...final,lesson:'تصنيف المخلوقات الحية',count:10});
assert.ok(lesson.questions.length>0 && lesson.deficit>0);assert.equal(lesson.deficit+lesson.questions.length,10);
assert.ok(lesson.questions.every(q=>q.lessonId && q.lessonAr.includes('تصنيف المخلوقات الحية') && q.edition==='1447' && q.curriculumRef.id));
const rect={type:'mcq',stem:'ما مساحة مستطيل طوله ٥ وعرضه ٦؟',options:['١٢ وحدة مربعة','٢٢ وحدة مربعة','٣٠ وحدة مربعة','٦ وحدة مربعة'],answerKey:'١٢ وحدة مربعة',explanation:'٣ × ٤ = ١٢'};
for(const options of [rect.options,rect.options.slice().reverse()]){
  const bad={...rect,options};assert.ok(verifyMathItem(bad).errors.includes('wrong_key'));
  assert.equal(evaluateAssessmentReadiness([bad],{teacherApproved:true}).exportReady,false);
  const stale={...bad,answerKey:'٣٠ وحدة مربعة'};
  assert.ok(verifyMathItem(stale).errors.includes('explanation_inconsistent'));
  assert.deepEqual(verifyMathItem({...stale,explanation:'٥ × ٦ = ٣٠'}).errors,[]);
}
assert.equal(solveMathStem('ما مساحة مستطيل طوله ٥ م وعرضه ٦ سم؟'),null);
let calls=0;
const hybrid=await bank({...final,mode:'hybrid',count:24},{AI:{run:async()=>{calls++;return {response:{questions:[]}};}}});
assert.equal(hybrid.questions.length,24);assert.equal(calls,0);
const unitSpec=normalizeGenerationSpec({mode:'ai',gradeId:'p4',subjectId:'math',types:['mcq'],count:1,unitIds:['unit-fixture']});
const fixture={type:'mcq',stem:'ما ناتج 4 × 3؟',options:['12','13','14','15'],answerKey:'12',explanation:'4 × 3 = 12',skillId:'الضرب'};
assert.ok(validateQuestionItem(fixture,unitSpec,{providerScope:true}).structuralErrors.includes('generation_scope_conflict'));
assert.ok(validateQuestionItem({...fixture,unitId:'unit-fixture'},unitSpec,{providerScope:true}).valid);
console.log(JSON.stringify({checks,nafes:[nr.note,valid.questions.map(q=>q.catalogItemId)],central:central.note,lesson:lesson.questions.map(q=>[q.catalogItemId,q.lessonId,q.curriculumRef.id,q.edition]),deficit:lesson.deficit,oldRectangleKeyBlocked:true,hybridCount:hybrid.questions.length,providerCalls:calls,unscopedUnitBlocked:true}));

const unitIds=['x','y'];
const blueprint={bloom:{remember:0,understand:0,apply:100,analyze:0},unitQuotas:unitIds.map((unitId,i)=>({unitId,title:unitId,questions:1,marks:[12,8][i],remember:0,understand:0,apply:1,analyze:0}))};
const provider={AI:{run:async()=>({response:{questions:[
  {...fixture,id:'mul',unitId:'x',bloomLevel:'apply'},
  {...fixture,id:'sum',unitId:'y',bloomLevel:'apply',skillId:'الجمع',stem:'ما ناتج 7 + 8؟',answerKey:'15',explanation:'7 + 8 = 15'}
]}})}};
const weighted=await bank({mode:'ai',gradeId:'p4',subjectId:'math',count:2,totalPoints:20,unitIds,blueprint},provider);
const formA=weighted.questions.map((q,i)=>({...q,id:'fixture-'+i})), formB=formA.slice().reverse();
assert.deepEqual(formA.map(q=>q.points),[12,8],JSON.stringify(weighted.draft?.rejected));
const relation=compareExamVariants({questions:formA},{questions:formB});
assert.equal(relation.variantRelation,'shuffled_copy');
assert.equal(relation.equivalent,false);
console.log(JSON.stringify({weights:formA.map(q=>[q.unitId,q.points]),relation:relation.variantRelation,totals:[relation.totalPointsA,relation.totalPointsB]}));
