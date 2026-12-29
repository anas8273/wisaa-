// Current fifth grade science bank. Historical V7 tests stay unchanged.
import assert from 'node:assert/strict';
import {generateWisaaQuestions} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
const mkMcq = (n, subj = 'math') => subj === 'math'
  ? {type: 'mcq', stem: `ما ناتج ${n + 2} × 3؟`, options: [String((n + 2) * 3), String((n + 2) * 3 + 1), String((n + 2) * 3 - 1), String((n + 2) * 3 + 2)], answerKey: String((n + 2) * 3), explanation: `${n + 2} × 3 = ${(n + 2) * 3}`, skillId: 'الضرب'}
  : {type: 'mcq', stem: `سؤال علوم رقم ${n}: أي الأجزاء الآتية يصنع الغذاء في النبات (${n})؟`, options: ['الأوراق', 'الجذور', 'الساق', 'البذور'], answerKey: 'الأوراق', explanation: 'تصنع الأوراق الغذاء بعملية البناء الضوئي.', skillId: 'النبات'};
for (const [mode,count,expectedBank,expectedAi] of [['bank',5,5,0],['hybrid',24,24,0],['hybrid',28,28,0],['hybrid',32,28,4]]) {
  let calls=0;
  const source=await generateWisaaQuestions({AI:{run:async()=>{calls++;return {response:{questions:[10,11,12,13].map(n=>mkMcq(n,'science'))}}}}}, {mode,gradeId:'p5', subjectId:'science',semester:1,subject:'علوم',grade:'خامس ابتدائي',examType:'final',count,types:['mcq']});
  const distribution=source.questions.reduce((counts,q)=>{counts[q.sourceChannel]=(counts[q.sourceChannel]||0)+1;return counts},{});
  console.log(JSON.stringify({mode,count,distribution,calls,provider:'local test double'}));
  assert.equal(source.questions.length,count);
  assert.equal(distribution.catalog_bank,expectedBank);
  assert.equal(distribution.workers_ai||0,expectedAi);
  assert.equal(calls,expectedAi?1:0);
  assert.equal(new Set(source.questions.map(q=>q.stem)).size,count);
}
