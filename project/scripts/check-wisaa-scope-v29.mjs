// V29 Curriculum scope checks. Recalculate the numerical answer from the
// scenario, independently of its stored option index or published rationale.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {basename} from 'node:path';
import {curriculumReviewFor,isPracticeScope} from '../cloudflare/published81/wisaa/curriculum-scope-v19.mjs';
import {generateWisaaQuestions} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
const root=new URL('../cloudflare/published81/wisaa/bank-packs/v8-1447h/',import.meta.url);
const raw=f=>readFileSync(new URL(f,root));
const env={ASSETS:{fetch:async req=>new Response(raw(basename(new URL(req.url).pathname)))}};
const read=f=>JSON.parse(raw(f+'.json'));
const annual=read('s3-digital'), previous=JSON.parse(readFileSync(new URL('../docs/wisaa/scope-archive-v29.json',import.meta.url)));
const seen=new Set(), stems=new Set();
const number=v=>Number((v.match(/[٠-٩]+/u)?.[0]||'').replace(/[٠-٩]/g,c=>c.charCodeAt(0)-1632));
const key=q=>q.o[q.c];
const elapsed=(setup,a,b,finish)=>setup+Math.max(a,b)+finish;
const schedules=[elapsed(2,3,5,1),elapsed(1,2,6,2),elapsed(0,4+3,5,2)-elapsed(0,4,5,2),8-3];
const states=[(2+3)*2+3,(4*2-3)*2,0+4,(12/2+2)/2];
assert.equal(schedules[2],2);
const right=[/نطاق المشروع/,/التكلفة/,/الزمن/,/حجز الكتب/];
const lessons=['أساسيات تخطيط المشروع','بناء وأتمتة خطة المشروع','إدارة المهام','دورة حياة النظام','إنشاء المخطط','الأمن السيبراني','مقدمة عن تطبيقات الهواتف الذكية','بناء تطبيقات الهاتف الذكي','برمجة التطبيق'];
for(const semester of [1,2]){
 const pool=annual.semesters[semester];
 for(const [n,model] of pool.models.entries()){
  const i=(semester-1)*2+n, q=model.items;
  assert.deepEqual([...new Set(q.map(v=>v.lessonAr))],lessons);
  assert.match(key(q[0]),right[i]);
  if(i===2)assert.equal(key(q[2]),'يومان');
  else assert.equal(number(key(q[2])),schedules[i]);
  assert.equal(number(key(q[9])),states[i]);
 }
 const common={mode:'bank',gradeId:'s3',subjectId:'digital',semester,edition:'1447',examType:'final'};
 const exact=await generateWisaaQuestions(env,{...common,types:['mcq'],count:30});
 const tf=await generateWisaaQuestions(env,{...common,types:['true_false'],count:10});
 assert.equal(exact.questions.length,semester===1?22:24);
 assert.equal(tf.questions.length,10);
 for(const q of [...exact.questions,...tf.questions]){
  assert.ok(!seen.has(q.catalogItemId)&&!stems.has(q.stem));
  seen.add(q.catalogItemId);stems.add(q.stem);
  assert.equal(q.answerKey,q.options[q.correctIndex].text);
  assert.equal(q.correctOptionId,q.options[q.correctIndex].id);
  assert.equal(isPracticeScope(q),false);
  assert.equal(q.humanExpertVerified,false);
  assert.equal(q.isOfficialExam,false);
  assert.equal(q.needsHumanSmeSignoff,true);
  assert.match(q.catalogItemId,/-r29$/);
 }
 const biology=await generateWisaaQuestions(env,{...common,subjectId:'biology',types:['mcq'],count:20});
 assert.equal(biology.complete,false);
 assert.equal(biology.questions.length,20);
 assert.equal(biology.exportReady,false);
 assert.equal(biology.curriculumReview.practiceOnly,true);
 for(const q of biology.questions){
   assert.equal(curriculumReviewFor(q).practiceOnly,true);
   assert.match(q.curriculumRef.titleAr,/إثرائي/);
 }
}
assert.equal(seen.size,66);
const retired=[...Object.values(previous.courseV28.semesters).flatMap(s=>s.models.flatMap(m=>m.items)),...Object.values(previous.retired).flat()];
assert.equal(retired.length,74);
for(const q of retired){
 assert.ok(!seen.has(q.id));
 assert.ok(isPracticeScope({id:'bank_q_12_'+q.id}),q.id);
}
const additional=read('reserve18-s3').items.filter(q=>q.subject==='digital');
assert.equal(additional.length,6);
const value=(t,id)=>key(additional.find(q=>q.id==='ws-extra18-s3-digital-s'+t+'-0'+id+'-r29'));
assert.equal(elapsed(0,5,7,2)-elapsed(0,6,5,2),1);
assert.equal(value(1,1),'يتقدّم يومًا واحدًا');
assert.equal(number(value(1,2)),(6+4)/2+4);
assert.equal(number(value(2,1)),elapsed(0,5,2+4,2));
assert.equal(number(value(2,4)),(11+3)/2);
// Test the actual wizard summary, draft review and offline prompt fallback.
const js=readFileSync(new URL('../../create-wizard.js',root),'utf8');
const between=(a,b)=>{assert(js.includes(a)&&js.includes(b));return js.slice(js.indexOf(a),js.indexOf(b,js.indexOf(a)+1))};
const S={kind:'test',subject:'digital',grade:3,term:2,title:'اختبار نهائي — التقنية الرقمية ٣',items:[],print:{},skills:[],topic:'',extraTopic:''};
let state={S,gradeId:()=> 's'+S.grade,examKindTitle:()=>'',examLanguage:()=>'',examDifficultyLabel:()=>'',isNonSchoolTrack:()=>false,gradeLabel:()=>'',termLabel:()=>'',subjectLabel:()=>'',selectedUnits:()=>[],hasUnits:()=>false,activeTypes:()=>[],nQuestions:String,total:()=>10};
runInNewContext(between('function oldScopeItem28(','function questionReviewCurrent(')+between('function deliveryTitle(','function defaultTitle(')+between('function summaryRows(','function seg('),state);
for(const t of [1,2]){
 S.term=t; S.subject='digital'; S.items=[{id:'ws-s3-digital-final-s'+t+'-a-q1-r29'}];
 assert.equal(state.curriculumCheckNeeded(),false);
 assert.equal(state.deliveryTitle(),S.title);
 assert.match(state.summaryRows().flat().join(' '),/مراجعة مقرر التقنية الرقمية/);
 S.authoredForms={forms:[{questions:[{id:'bank_q_1_tf18-s3-digital-s2-03-r28'}]}]};
 assert.equal(state.curriculumCheckNeeded(),true);
 assert.match(state.deliveryTitle(),/^تدريب غير رسمي/);delete S.authoredForms;
 S.subject='biology'; S.items=[{catalogItemId:'ws-s3-biology-final-s'+t+'-a-q1'}];
 assert.equal(state.curriculumCheckNeeded(),true);assert.match(state.deliveryTitle(),/^تدريب غير رسمي/);
 assert.match(state.curriculumCaution(),/أحياء ٢/);
 assert.match(state.summaryRows().flat().join(' '),/تدريب إثرائي فقط/);
 S.items=[];S.grade=2;assert.equal(state.curriculumCheckNeeded(),false);S.grade=3;
}
assert(js.includes('if(offerPair && (!guide || courseKey==="s3-digital-2"))'));

state.QUESTION_PLAN=null;
runInNewContext(between('var WIZ_SUBJ_AR =','function resolvePromptUnitScope('),state);
for(const [label,subject] of [['الأحياء','biology'],['التقنية الرقمية','digital'],['الفيزياء','physics'],['الكيمياء','chemistry']]){
 const query='اختبار مادة '+label+' ثالث ثانوي الفصل الثاني';
 assert.equal(state.enrichWizardIntent(query,{}).subject,subject);
 assert.equal(state.enrichWizardIntent(query,{intent:{subject:'science',grade:'s3'}}).subject,subject);
}
assert.equal(state.enrichWizardIntent('الأحياء والتقنية الرقمية ثالث ثانوي',{}).conflict.field,'subject');
assert.equal(state.enrichWizardIntent('علوم أحياء سادس ابتدائي',{intent:{subject:'science',grade:'p6'}}).subject,null);
console.log(JSON.stringify({wizardScopeChecks:true,distinctNewItems:seen.size,retired:retired.length,independentNumericalChecks:12,annualSets:2,practiceScopes:2,certified:false}));
