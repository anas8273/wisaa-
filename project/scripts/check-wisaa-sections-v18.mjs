// Regression: a five-choice / five-true-false paper used to split into four sections in form B.
// Run with node scripts/check-wisaa-sections-v18.mjs. No built worker, network or persistent DB.
import assert from 'node:assert/strict';
import {Miniflare} from 'miniflare';
import {buildMultiFormAssessment} from '../cloudflare/published81/wisaa/content-engine.mjs';
import {createSavedAssessment,getAssessmentByShareCode} from '../cloudflare/published81/wisaa/wisaa-assessments.mjs';
import {wisaaPlatformStatements,wisaaCompleteStatements,wisaaLifecycleStatements,wisaaCurrentStatements} from './generate-review81-schema.mjs';

const questions = Array.from({length:10}, (_,i) => {
  const n=i+3, choice=i<5, answer=choice ? i%4 : i%2;
  return {
    id:'sum-'+i, type:choice?'mcq':'true_false', points:2,
    stem:choice ? 'ما ناتج جمع '+n+' و ٢؟' : 'مجموع '+n+' و ٢ يساوي '+(n+2+answer)+'.',
    options:(choice ? [0,1,2,3].map(j=>String(n+2+j-answer)) : ['صواب','خطأ']).map((text,j)=>({text,id:'opt_'+(j+1)})),
    answerKey:'opt_'+(answer+1), skillId:'addition', subject:'الرياضيات',
  };
});
const seed=20261202;
const ids = qs=>qs.map(q=>q.questionId || q.id);
const check = (qs,forms) => {
  assert.deepEqual(ids(forms[0].items),ids(qs));
  for(const form of forms) {
    assert.equal(form.totalPoints,qs.length*2);
    assert.deepEqual(ids(form.items).sort(),ids(qs).sort());
    form.items.forEach((it,index)=>{
      const orig=qs.find(q=>q.id===it.questionId);
      const slot=qs[index];
      for (const k of ['type','sectionId','passageId']) assert.equal(orig[k],slot[k]);
      if (slot.pinned||slot.locked) assert.equal(orig.id,slot.id);
      assert.equal(it.slot,index+1);
      assert.equal(it.bubbleSlot,index+1);
      assert.equal(it.correctOptionId,orig.answerKey);
      assert.equal(it.options[it.correctIndex].id,orig.answerKey);
      assert.equal(form.answerKey[index].questionId,orig.id);
      assert.equal(form.answerKey[index].correctSlotLetter,'أبجد'[it.correctIndex]);
    });
  }
};
const preview=buildMultiFormAssessment({seed},questions,2);
check(questions,preview.forms);
for (const start of [0,5]) assert.notDeepEqual(...preview.forms.map(f=>ids(f.items.slice(start,start+5))));
const anchored = questions.map((q,i)=>({...q,sectionId:i<2?'a':i<8?'b':'a', passageId:i<4?'p1':'p2',pinned:i===6,locked:i===9}));
for(let i=0;i<32;i++) check(anchored,buildMultiFormAssessment({seed:seed+i},anchored,4).forms);

const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response()}}',cf:false,telemetry:{enabled:false},
  d1Databases:{DB:'section-test'},d1Persist:false,outboundService:async()=>new Response('',{status:503})});
try {
  const db=await mf.getD1Database('DB');
  for(const group of [wisaaPlatformStatements,wisaaCompleteStatements,wisaaLifecycleStatements,wisaaCurrentStatements])
    for(const sql of await group()) await db.prepare(sql).run();
  const view = items => items.map(({questionId,slot,bubbleSlot,points,type,stem,options})=>[questionId,slot,bubbleSlot,points,type,stem,options.map(o=>[o.id,o.text])]);
  for(const pool of [questions,anchored]){
    const stored=await createSavedAssessment(db,{teacherId:'test',scopeId:'teacher:test',role:'teacher'},{
      title:'اختبار أقسام الورقة',questions:pool,blueprint:{seed},formCount:2,teacherApproved:true,status:'assigned',
      policy:{sessionMode:'practice',allowSessionlessPractice:true,durationMinutes:0},
    });
    const forms=buildMultiFormAssessment({seed},pool,2).forms;
    for(const [i,form] of forms.entries()) {
      const student=await getAssessmentByShareCode(db,stored.shareCode,{formCode:form.formCode});
      assert.deepEqual(view(stored.forms[i].items),view(form.items));
      assert.deepEqual(view(student.selectedForm.items),view(form.items));
      assert.ok(!/answerKey|correctOption|correctIndex|correctSlotLetter/.test(JSON.stringify(student)));
    }
  }
} finally {await mf.dispose();}
console.log('PASS sections V18: A/B 5+5, 32 seeded sets, protected sections and passages, keys, D1 and student projection.');
