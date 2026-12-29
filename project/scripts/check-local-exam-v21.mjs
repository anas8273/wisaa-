import assert from 'node:assert/strict';
import fs from 'node:fs';
import {buildLocalExam} from './local-exam-v21.mjs';
import {fitRanker} from './local-ranking-v21.mjs';
const sample=JSON.parse(fs.readFileSync(new URL('./local-sample-0.json',import.meta.url)));
const mock=async({json})=>Response.json({teacherReviewRequired:true,stem:'ما المقصود بـ «'+(await json()).definition+'»؟'});
for(const patch of [{source:''},{points:0},{facts:sample.facts.slice(0,3)},{facts:sample.facts.concat([sample.facts[0]])}])
 await assert.rejects(()=>buildLocalExam({...sample,...patch},mock));
await assert.rejects(()=>buildLocalExam(sample,async()=>Response.json({},{status:503})));
assert.equal(fitRanker().rows,30);
assert.ok(fitRanker().score('مضلع له سبعة أضلاع','مضلع له عشرة أضلاع')>fitRanker().score('مضلع له سبعة أضلاع','عملية تكوين الغذاء في النبات'));
function check({student,teacher}){
 assert.equal(teacher.rankerRows,30);assert.equal(teacher.bankFallback,false);
 assert.equal(student.questions.length,6);assert.equal(student.totalPoints,12);
 assert.equal(teacher.key.length,6);
 for(const [i,q] of student.questions.entries()){
  const k=teacher.key[i];assert.equal(q.id,k.id);assert.ok(!('answerKey' in q)&&!('quote' in q));
  assert.ok(!q.stem.includes(k.answerKey));
  if(q.type==='mcq'){
   assert.equal(new Set(q.options.map(o=>o.text)).size,4);
   assert.equal(q.options.find(o=>o.id===k.correctOptionId).text,k.answerKey);
  }
 }
}
check(await buildLocalExam(sample,mock));
for(const prefix of process.argv.slice(2)){
 const read=k=>JSON.parse(fs.readFileSync(prefix+'.'+k+'.json'));
 const teacher=read('teacher');check({teacher,student:read('student')});
 console.log(prefix,teacher.elapsedMs,teacher.key.map(k=>k.inferenceMs));
}
