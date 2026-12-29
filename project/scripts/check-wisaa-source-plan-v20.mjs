import assert from 'node:assert/strict';
import {generateWisaaQuestions} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';

// Six valid definitions suffice for four choices and one written response.
// Reserving the last definition blindly would leak the answer or lose MCQs.
const items=[
 'التبخر هو تحول الماء السائل إلى بخار.',
 'التكاثف هو تحول بخار الماء إلى قطرات سائلة.',
 'التجمد هو تحول الماء السائل إلى جليد.',
 'الانصهار هو تحول الجليد إلى سائل.',
 'الهطول هو نزول المطر من السحب إلى الأرض.',
 'الماء هو مركب يتكون من الهيدروجين والأكسجين.'
];
const run=(rows,type='short_answer',mcq=4)=>generateWisaaQuestions({},{
  definitionsOnly:true,mode:'auto',subject:'العلوم',gradeId:'p6',semester:1,sourceText:rows.join('\n'),
  count:mcq+1,totalPoints:mcq+1,types:['mcq',type],typeQuotas:{mcq,[type]:1},
  questionPlanMode:'custom',difficulty:'easy'
});
for(const type of ['short_answer','fill_blank']){
 for(let offset=0;offset<items.length;offset++){
   const rows=items.slice(offset).concat(items.slice(0,offset));
   const r=await run(rows,type);
   assert.equal(r.matchedCount,5,JSON.stringify([type,offset,r.note]));
   assert.equal(r.planCheck.complete,true);
   assert.equal(r.exportReady,false);
   assert.equal(r.provider.liveCallExecuted,false);
   const written=r.questions.find(q=>q.type===type);
   assert.ok(written&&written.answerKey!=='الماء');
   for(const q of r.questions){
    assert.ok(!q.stem.includes(written.answerKey));
    assert.ok(q.options.every(o=>!o.text.includes(written.answerKey)));
    assert.equal(rows.join('\n').slice(q.sourceLocator.start,q.sourceLocator.end),q.sourceExcerpt);
    if(q.type==='mcq'){
      assert.equal(new Set(q.options.map(o=>o.text)).size,4);
      assert.equal(q.options[q.correctIndex].text,q.answerKey);
    }
   }
 }
}
const text=[
 'يُعرَّف التبخر بأنه تحوّل الماء السائل إلى بخار.',
 'تُعَرَّفُ الطاقة بأنّها القدرة على إنجاز شغل.',
 'يُعرَّف التجمد بأنه تحوّل السائل إلى جليد ويُعرَّف الانصهار بأنه التحول العكسي.',
 'يعرف الطالب بأنه يراجع الدرس بإتقان.'
].join('\n');
for(const type of ['fill_blank','short_answer']){
 const result=await generateWisaaQuestions({},{
  definitionsOnly:true,mode:'auto',subject:'العلوم',gradeId:'p6',semester:1,sourceText:text,
  count:2,totalPoints:2,types:[type],typeQuotas:{[type]:2},
  questionPlanMode:'custom',difficulty:'easy'
 });
 assert.deepEqual(result.questions.map(q=>q.answerKey),['التبخر','الطاقة']);
 assert.equal(result.extraction.ignored,2);
 for(const q of result.questions){
  assert.ok(!q.stem.includes(q.answerKey));
  assert.equal(text.slice(q.sourceLocator.start,q.sourceLocator.end),q.sourceExcerpt);
  if(type==='fill_blank')assert.ok(q.stem.replace('____',q.answerKey).includes(q.sourceExcerpt));
 }
}
console.log(JSON.stringify({mixedPlans:10,passivePlans:2,answerIsolation:true,sourceOffsets:true}));
