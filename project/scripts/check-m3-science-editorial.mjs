// Offline regression through the same pinned bank loader and workflow as the app.
import {readFileSync} from 'node:fs';
import {basename} from 'node:path';
import assert from 'node:assert/strict';
import {generateWisaaQuestions} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
const dir=new URL('../cloudflare/published81/wisaa/bank-packs/v8-1447h/', import.meta.url);
const read=f=>readFileSync(new URL(f,dir));
const env={ASSETS:{fetch:async request=>new Response(read(basename(new URL(request.url).pathname)))}};
const rows=new Map();
const pack=JSON.parse(read('m3-science.json'));
for(const semester of [1,2]){
  const draft=await generateWisaaQuestions(env,{mode:'bank',gradeId:'m3',subjectId:'science',semester,examType:'final',edition:'1447',types:['mcq'],count:20});
  assert.equal(draft.questions.length,20);
  for (const q of draft.questions){
    const ref=pack.semesters[semester].models.flatMap(m=>m.items).find(r=>r.id===q.catalogItemId);
    assert.ok(ref&&!rows.has(q.catalogItemId));
    assert.deepEqual([q.stem,q.options.map(o=>o.text),q.correctIndex,q.answerKey,q.explanation],[ref.q,ref.o,ref.c,ref.o[ref.c],ref.e]);
    assert.equal(new Set(q.options.map(o=>o.text)).size,4);
    assert.deepEqual([q.humanExpertVerified,q.isOfficialExam,q.needsHumanSmeSignoff,q.edition],[false,false,true,'1447']);
    rows.set(q.catalogItemId,q);
  }
}
const q=id=>rows.get('ws-m3-science-final-s'+id);
const failures=[];
const tests=[
  ['one Richter distractor',q('1-a-q2').options.filter(o=>/ر[ي]?ختر/.test(o.text)).length===1&&/ميركالي/.test(q('1-a-q2').answerKey)],
  ['composite volcano',/البراكين المركبة/.test(q('1-a-q3').stem)&&!/ستراتوسفير/.test(q('1-a-q3').stem)&&/اللابة.*الرماد/.test(q('1-a-q3').answerKey)],
  ['local magnitude not exact energy',/سعة.*الموجات/.test(q('1-b-q2').stem)&&/ريختر/.test(q('1-b-q2').answerKey)&&!/الطاقة الإجمالية/.test(q('1-b-q2').stem)],
  ['P and S travel-time comparison',/المحطة الأولى/.test(q('1-a-q10').stem)&&/أبعد/.test(q('1-a-q10').answerKey)],
  ['specific evidence for liquid outer core',/الثانوية/.test(q('1-b-q10').stem)&&/سائل/.test(q('1-b-q10').answerKey)],
  ['Ohm fixed resistance',/فرق الجهد/.test(q('2-a-q4').stem)&&/الضعف/.test(q('2-a-q4').answerKey)],
  ['seed colour and dominant allele',/البذور/.test(q('2-a-q9').stem)&&/يسود/.test(q('2-a-q9').stem)&&/جميع.*صفراء هجينة/.test(q('2-a-q9').answerKey)],
  ['no second fourfold answer',!/تتضاعف مرتين/.test(JSON.stringify(q('2-b-q3').options))&&/أربعة أمثال/.test(q('2-b-q3').answerKey)],
  ['parallel circuit independent brightness',/ثابت الجهد/.test(q('2-b-q5').stem)&&/يظل سطوعهما/.test(q('2-b-q5').answerKey)],
  ['reading frame context',/مشفّرة/.test(q('2-b-q8').stem)&&/إزاحة إطار القراءة/.test(q('2-b-q8').answerKey)],
  ['complete dominance',/سيادة تامة/.test(q('2-b-q9').stem)&&/خمسة وعشرون/.test(q('2-b-q9').answerKey)]
];
for(const [id,ok] of tests) if(!ok) failures.push(id);
console.log(JSON.stringify({served:rows.size,matchedKeys:rows.size,edition:pack.edition,officialApproval:false,checks:tests.length,failed:failures.length,failures}));
if(failures.length) process.exitCode=1;
