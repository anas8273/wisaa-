import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {validateQuestionRecord, parseExternalAiResponse, buildMultiFormAssessment} from '../cloudflare/published81/wisaa/content-engine.mjs';
import {validateQuestionItem, evaluateAssessmentReadiness, validateQuestionBatch, normalizeGenerationSpec, validateSpecBeforeProvider} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';
import {buildQuestionPlan, checkQuestionPlan, getQuestionPlanBatch, resolveMatchingColumns} from '../cloudflare/published81/wisaa/question-plan.mjs';

// Bounded synthetic regressions. No provider, browser, external files or quota.
const checks = [];
async function check(name, run) {
  try { await run(); checks.push({name, passed:true}); }
  catch(error) { checks.push({name, passed:false, error:String(error.stack || error).slice(0,3000)}); }
}
const q = (patch={}) => ({id:'q1', type:'mcq', stem:'ما ناتج ٢ + ٣؟', options:['٥','٦','٧','٨'], answerKey:'٥', points:1, difficulty:'medium', ...patch});
const spec = {language:'ar', subjectId:'math', subject:'الرياضيات'};
const codes = item => validateQuestionItem(item,spec,{strict:false}).criticalErrors;
const reading = (patch={}) => ({id:'reading',type:'reading_comprehension',stem:'اقرأ النص ثم أجب.',passage:'زرعت سارة شجرة في حديقة المدرسة ثم رعتها بالماء كل صباح.',subQuestions:[{id:'a',type:'mcq',stem:'ماذا زرعت سارة في حديقة المدرسة؟',options:['شجرة','زهرة','قمح'],answerKey:'شجرة',points:1}],answerKey:{a:'شجرة'},points:1,...patch});

await check('Arabic arithmetic control remains valid and independently checked',()=>{
  const result=validateQuestionItem(q(),spec,{strict:false}); assert.equal(result.valid,true,JSON.stringify(result)); assert.equal(result.mathVerified,true);
});
await check('Arabic prefix does not hide English stem or English choices',()=>{
  assert.ok(codes(q({stem:'اختر: Which shape has three straight sides?',options:['triangle','square','circle','rectangle'],answerKey:'triangle'})).includes('language_mismatch'));
  assert.ok(codes(q({stem:'ما اسم الشكل الذي له ثلاثة أضلاع؟',options:['triangle','square','circle','rectangle'],answerKey:'triangle'})).includes('language_mismatch'));
});
await check('English and neutral symbols remain legitimate',()=>{
  const en=validateQuestionItem(q({stem:'What is the result of 2 + 3?',options:['5','6','7','8'],answerKey:'5'}),{language:'en',subjectId:'math'},{strict:false}); assert.equal(en.valid,true,JSON.stringify(en));
  const neutral=validateQuestionItem(q({stem:'اختر التعبير الصحيح.',options:['x + 2','x + 3','x + 4','x + 5'],answerKey:'x + 2'}),spec,{strict:false}); assert.ok(!neutral.criticalErrors.includes('language_mismatch'));
});
await check('Child fields undergo language and numeric-key validation',()=>{
  const result=validateQuestionItem(reading({subQuestions:[{id:'a',type:'numeric',stem:'What is the required number?',answerKey:'letters',points:1}],answerKey:{a:'letters'}}),{language:'ar',subjectId:'reading'},{strict:false});
  assert.equal(result.valid,false); assert.ok(result.criticalErrors.some(c=>c.includes('language_mismatch'))); assert.ok(result.criticalErrors.some(c=>c.includes('numeric')));
});
await check('Source text and unresolved passage identifiers cannot stand for a printed stimulus',()=>{
  const item=q({stem:'حسب النص، ما لون الحقيبة؟',options:['أحمر','أزرق','أخضر'],answerKey:'أزرق'});
  assert.ok(validateQuestionItem(item,{language:'ar',subjectId:'reading',sourceText:'هذه مادة مرجعية طويلة لا تظهر على ورقة الطالب.'},{strict:false}).criticalErrors.includes('missing_stimulus'));
  assert.ok(validateQuestionItem({...item,passageId:'absent'},{language:'ar',subjectId:'reading'},{strict:false}).criticalErrors.includes('unresolved_passage'));
  const resolved=validateQuestionItem({...item,passageId:'p1'},{language:'ar',subjectId:'reading',passages:[{id:'p1',text:'حمل سعيد حقيبة زرقاء إلى المدرسة في صباح يوم الأحد.'}]},{strict:false});
  assert.equal(resolved.valid,true,JSON.stringify(resolved)); assert.equal(resolved.normalized.passage.id,'p1');
});
await check('Composite points, parent keys and branch capacity are enforced',()=>{
  assert.ok(validateQuestionRecord(reading({points:2})).errors.includes('composite_points_mismatch'));
  assert.ok(validateQuestionRecord(reading({answerKey:{a:'زهرة'}})).errors.some(c=>c.includes('parent_answer_key_conflict')));
  const many=Array.from({length:31},(_,i)=>({id:'s'+i,type:'numeric',stem:'اكتب العدد المطلوب.',answerKey:i,points:1}));
  assert.ok(validateQuestionRecord(reading({subQuestions:many,answerKey:Object.fromEntries(many.map(s=>[s.id,s.answerKey])),points:31})).errors.includes('too_many_sub_questions'));
});
await check('Manual composite branches accept null as an unkeyed rubric slot without hiding contradictions',()=>{
 const child={id:'essay_child',type:'essay',stem:'اكتب مثالًا يوضح التعاون.',points:2,rubric:[{criterion:'ارتباط المثال',max:2}]};
 const composite=reading({subQuestions:[child],answerKey:{essay_child:null},points:2});
 assert.equal(validateQuestionRecord(composite).valid,true,JSON.stringify(validateQuestionRecord(composite)));
 assert.equal(validateQuestionRecord({...composite,answerKey:{essay_child:'إجابة مفروضة'}}).valid,false);
 assert.equal(validateQuestionRecord({...composite,subQuestions:[{...child,type:'short_answer'}]}).valid,false);
 const tracing={...child,type:'letter_tracing',rubric:undefined,stem:'تتبّع الحرف ب.'};
 assert.equal(validateQuestionRecord({...composite,subQuestions:[tracing]}).valid,true);
 assert.equal(validateQuestionRecord({...composite,subQuestions:[tracing],answerKey:{essay_child:'ب'}}).valid,false);
});
await check('Rubric signs, totals and omitted grading contracts are enforced',()=>{
  const essay={id:'essay',type:'essay',stem:'اكتب فقرة عن التعاون.',points:3,rubric:[{criterion:'المعنى',max:-1},{criterion:'اللغة',max:4}]};
  assert.ok(validateQuestionRecord(essay).errors.includes('invalid_rubric'));
  assert.ok(validateQuestionRecord({...essay,rubric:[{criterion:'المعنى',max:2}]}).errors.includes('rubric_points_mismatch'));
  assert.equal(evaluateAssessmentReadiness([{...essay,rubric:null}],{subject:'لغتي',teacherApproved:true}).exportReady,false);
});
await check('Duplicate option IDs and contradictory legacy keys are rejected',()=>{
  assert.ok(codes(q({options:[{id:'same',text:'٥'},{id:'same',text:'٦'},{id:'last',text:'٧'}]})).includes('duplicate_option_id'));
  assert.ok(validateQuestionRecord(q({key:1})).errors.includes('answer_key_conflict'));
});
await check('Every option-key alias stays aligned in shuffled forms',()=>{
  const item=q({key:0,correct:0,c:0});
  const result=buildMultiFormAssessment({totalQuestions:1,seed:148},[item],6);
  for(const form of result.forms) { const item=form.items[0]; assert.equal(item.options[item.correctIndex].text,'٥'); assert.equal(item.key,item.correctIndex); assert.equal(item.correct,item.correctIndex); assert.equal(item.c,item.correctIndex); }
});
await check('Student-only projection skips keys without skipping structure',()=>{
  const student={...q()}; for(const k of ['answerKey','correctIndex','correctOptionId']) delete student[k];
  const valid=validateQuestionItem(student,spec,{strict:false,studentOnly:true}); assert.equal(valid.valid,true,JSON.stringify(valid));
  const bad=validateQuestionItem({...student,options:[{id:'d',text:'٥'},{id:'d',text:'٦'}]},spec,{strict:false,studentOnly:true}); assert.equal(bad.valid,false);
});
await check('Difficulty enums and existing unlabeled records are distinguished',()=>{
  assert.ok(codes(q({difficulty:'impossible'})).includes('invalid_difficulty'));
  assert.equal(validateQuestionRecord(q({difficulty:undefined})).normalized.difficulty,null);
  assert.equal(validateQuestionRecord(q({difficulty:null})).normalized.difficulty,null);
  assert.equal(validateQuestionRecord(q({difficulty:'medium'})).normalized.difficulty,'medium');
  const hard=validateQuestionItem(q({difficulty:undefined}),{...spec,difficulty:'hard'},{strict:true}); assert.equal(hard.valid,false); assert.ok(hard.criticalErrors.includes('difficulty_mismatch'));
});
await check('Difficulty percentages become exact integer quotas and are checked',()=>{
  const plan=buildQuestionPlan({count:10,types:['mcq'],mode:'single',difficulty:'mixed',difficultyMix:{easy:20,medium:50,hard:30}});
  assert.deepEqual(plan.difficultyQuotas,{easy:2,medium:5,hard:3});
  assert.equal(checkQuestionPlan(Array.from({length:10},(_,i)=>q({id:'q'+i})),plan).ok,false);
  assert.deepEqual(getQuestionPlanBatch(plan,[q({difficulty:'easy'})],9).difficultyQuotas,{easy:1,medium:5,hard:3});
  assert.equal(buildQuestionPlan({count:10,types:['mcq'],difficultyMix:{easy:20,medium:50,hard:20}}).ok,false);
  assert.equal(validateSpecBeforeProvider(normalizeGenerationSpec({subject:'الرياضيات',count:5,types:['mcq'],difficulty:'banana'})).ok,false);
});
await check('A provider batch cannot exceed a difficulty quota',()=>{
  const result=validateQuestionBatch([q(),q({id:'q2',stem:'ما ناتج ٣ + ٤؟',options:['٧','٨','٩','١٠'],answerKey:'٧'})],{...spec,requestedCount:2,difficultyQuotas:{medium:1,hard:1}},{strict:false});
  assert.equal(result.accepted.length,1); assert.ok(result.rejected[0].reasonCodes.includes('difficulty_quota_exceeded'));
});
await check('Exact duplicates block export even after teacher approval',()=>{
  const duplicate={...q(),id:'different-id',options:['٨','٦','٥','٧']};
  const result=evaluateAssessmentReadiness([q(),duplicate],{...spec,teacherApproved:true}); assert.equal(result.exportReady,false); assert.ok(result.criticalErrors.some(r=>r.codes.includes('duplicate_question')));
});
await check('Near duplicates prompt review; changed numeric tasks do not collapse',()=>{
  const a=q({stem:'ما اللون المستخدم لطلاء باب الفصل في المدرسة؟',options:['أحمر','أزرق','أخضر'],answerKey:'أحمر'});
  const b={...a,id:'q2',options:['أحمر','أصفر','أبيض']};
  const result=evaluateAssessmentReadiness([a,b],{language:'ar',subjectId:'general'}); assert.equal(result.qualityStatus,'needs_teacher_review'); assert.ok(result.warnings.some(r=>r.codes.includes('near_duplicate')));
  const numbers=evaluateAssessmentReadiness([q(),q({id:'q2',stem:'ما ناتج ٣ + ٤؟',options:['٧','٨','٩','١٠'],answerKey:'٧'})],spec); assert.equal(numbers.exportReady,true,JSON.stringify(numbers));
});
await check('Unsupported mathematics needs explicit review rather than a verification claim',()=>{
  const item=q({stem:'ما قياس الزاوية الداخلية في مضلع منتظم له تسعة أضلاع؟',options:['١٢٠','١٤٠','١٦٠','١٨٠'],answerKey:'١٤٠'});
  const result=evaluateAssessmentReadiness([item],spec); assert.equal(result.hasCriticalErrors,false,JSON.stringify(result)); assert.equal(result.needsHumanReview,true); assert.equal(result.exportReady,false); assert.equal(result.qualityStatus,'needs_teacher_review');
  assert.equal(evaluateAssessmentReadiness([item],{...spec,teacherApproved:true}).exportReady,true);
});
await check('Position-dependent distractors retain order and require review',()=>{
  const result=validateQuestionItem(q({stem:'اختر الوصف المناسب للأعداد المذكورة.',options:['وصف أول','وصف ثان','جميع ما سبق'],answerKey:'جميع ما سبق'}),{language:'ar'},{strict:false});
  assert.ok(result.warnings.includes('position_dependent_options')); assert.equal(result.normalized.shuffleOptions,false);
});
await check('Pasted section headings preserve all six questions and infer true/false',()=>{
  const text='الاختيار من متعدد\n1. ما ناتج ٢ + ٣؟\nأ) ٥\nب) ٦\nج) ٧\nالإجابة: أ\n\n2. ما ناتج ٣ + ٣؟\nأ) ٦\nب) ٧\nج) ٨\nالإجابة: أ\n\n3. ما ناتج ٤ + ٣؟\nأ) ٧\nب) ٨\nج) ٩\nالإجابة: أ\n\n4. ما ناتج ٥ + ٣؟\nأ) ٨\nب) ٩\nج) ١٠\nالإجابة: أ\n\nصح أو خطأ\n5. للمربع أربعة أضلاع.\nالإجابة: صح\n\n6. المثلث له خمسة أضلاع.\nالإجابة: خطأ';
  const result=parseExternalAiResponse(text); assert.equal(result.issues.length,0,JSON.stringify(result)); assert.equal(result.items.length,6); assert.deepEqual(result.items.map(q=>q.type),['mcq','mcq','mcq','mcq','true_false','true_false']);
});
await check('Matching projection never turns accessibility alt text into a visible answer',()=>{
  const result=resolveMatchingColumns({items:[{id:'photo',media:{alt:'اسم الحل السري'}}],targets:[{id:'label',text:'نص الخيار'}],answerKey:{photo:'label'}});
  assert.equal(result.left[0].text,''); assert.equal(result.right[0].text,'نص الخيار');
});
await check('Image-only choices and all twelve supported options survive normalization',()=>{
  const options=Array.from({length:12},(_,i)=>({id:'image_'+i,text:'',media:{type:'image',src:'/assets/synthetic_'+i+'.png',alt:'وصف بديل '+i}}));
  const result=validateQuestionItem(q({stem:'اختر الصورة المطابقة للنموذج.',options,answerKey:'image_10'}),{language:'ar'},{strict:false});
  assert.equal(result.valid,true,JSON.stringify(result)); assert.equal(result.normalized.options.length,12); assert.equal(result.normalized.options[10].media.src,options[10].media.src); assert.equal(result.normalized.options[10].text,'');
  assert.equal(validateQuestionRecord(q({options:[...options,{id:'extra',text:'زيادة'}],answerKey:'image_10'})).valid,false);
});

const report={schema:'wisaa.phase1.question-contract.v1',scope:'Synthetic local contract checks; no SME, hosted or browser acceptance.',passed:checks.filter(c=>c.passed).length,total:checks.length,checks};
const out=path.resolve(process.argv[2] || path.join(import.meta.dirname,'../../evidence/phase1-question-contract.json'));
await fs.mkdir(path.dirname(out),{recursive:true}); await fs.writeFile(out,JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
if(report.passed!==report.total)process.exitCode=1;
