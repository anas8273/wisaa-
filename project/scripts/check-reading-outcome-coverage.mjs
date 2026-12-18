// A reviewed, finite reading expansion. These checks protect item meaning and
// transport metadata; they do not perform automated semantic certification.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {readingOutcomeCoverageCatalog as catalog,readingOutcomeCoverageAnchorIds,validateReadingOutcomeCoverage} from '../cloudflare/published81/reading-outcome-coverage.mjs';
const root=path.resolve(import.meta.dirname,'..');
const answers=new Map([
 ['coverage29-g3-reading-word-class-1','اسم، فعل، حرف'],
 ['coverage29-g3-reading-word-class-2','من'],
 ['coverage29-g3-reading-realistic-event-1','تكلم الشجرة بصوت وطلبها قراءة القصة'],
 ['coverage29-g3-reading-realistic-event-2','يمكن أن تقع؛ فالقطة تستطيع القيام بهذه الحركات'],
 ['coverage29-g3-reading-alternative-ending-1','حوّلت هناء أثر الماء إلى غيمة في لوحتها، ثم عرضتها'],
 ['coverage29-g3-reading-alternative-ending-2','تدرّب سامي على صوت الشخصية الغائبة وأدّى الدور مع أخته'],
 ['coverage29-g6-reading-lexical-relations-1','واسع وفسيح متقاربان في المعنى، وضيق ضدهما'],
 ['coverage29-g6-reading-lexical-relations-2','جلي وواضح مترادفان، وغامض ضدهما'],
 ['coverage29-g9-reading-summary-scope-1','أظهرت تجربة تمديد محدودة فوائد وعائقًا في العودة، فأوصى التقرير بمتابعة مشروطة بتنسيق النقل والإشراف'],
 ['coverage29-g9-reading-summary-scope-2','وثق الفريق موقع المدخل من مصادر متفقة، وأبقى تاريخ التجديد غير محسوم ودعا إلى أدلة إضافية'],
]);
const scope={
 'word-class':['g3','1-1-1-2-3',10,2],
 'realistic-event':['g3','3-1-1-2-3',10,3],
 'alternative-ending':['g3','3-1-1-2-3',10,5],
 'lexical-relations':['g6','1-1-1-2-6',12,3],
 'summary-scope':['g9','3-1-1-2-9',14,5],
};
assert.equal(catalog.questions.length,10);assert.equal(catalog.skills.length,5);assert.equal(catalog.activityUnits.length,5);
assert.equal(new Set(catalog.questions.map(q=>q.id)).size,10);
assert.equal(new Set(catalog.questions.map(q=>q.proof.excerpt)).size,10);
assert.equal(new Set(catalog.questions.map(q=>q.question)).size,10);
assert.deepEqual(Object.keys(catalog.figures),[]);assert.deepEqual(Object.keys(catalog.passages),[]);
validateReadingOutcomeCoverage(catalog);
for(const s of catalog.skills){
 assert.deepEqual([s.grade,s.outcomeCode,s.referencePage,s.indicator],scope[s.key]);
 assert(readingOutcomeCoverageAnchorIds.includes(s.anchorId));
 const qs=catalog.questions.filter(q=>q.referenceQuestionId===s.anchorId);
 assert.equal(qs.length,2);assert(qs.some(q=>q.id===s.anchorId));
 const unit=catalog.activityUnits.find(u=>u.grade===s.grade&&u.questionIds.includes(s.anchorId));
 assert(unit);assert.deepEqual(unit.questionIds,qs.map(q=>q.id));assert.deepEqual(unit.modes,['quiz','boxes','cards']);
}
for(const q of catalog.questions){
 assert.equal(q.options[q.correct],answers.get(q.id),'Reviewed reading answer changed: '+q.id);
 assert(q.question.startsWith('اقرأ النص: «'));assert(q.question.includes('»\n'));
 assert(q.explanation.length>65);assert(q.provenance.scope.includes('not full indicator coverage'));
 assert(!/<\/?(?:script|iframe|img)\b/i.test(q.question));
}
// Independently derive the two word-class answers from finite lexical facts,
// rather than copying the stored proof.expected or generated correct index.
const classes={خالد:'اسم',قرأ:'فعل',في:'حرف',من:'حرف',قطفت:'فعل',زهرة:'اسم',الحديقة:'اسم'};
const first=catalog.questions.find(q=>q.id==='coverage29-g3-reading-word-class-1');
assert.equal(first.options[first.correct],['خالد','قرأ','في'].map(word=>classes[word]).join('، '));
const second=catalog.questions.find(q=>q.id==='coverage29-g3-reading-word-class-2');
assert.deepEqual(second.options.filter(word=>classes[word]==='حرف'),[second.options[second.correct]]);
// Distinguish possible from verified, and make the ending constraint explicit.
const possible=catalog.questions.find(q=>q.id==='coverage29-g3-reading-realistic-event-2');
assert(possible.options[possible.correct].startsWith('يمكن أن تقع'));
assert(possible.explanation.includes('لا يثبت أنها وقعت فعلًا'));
assert(catalog.questions.find(q=>q.id==='coverage29-g3-reading-alternative-ending-2').question.includes('نهاية واقعية أخرى'));
// Keys may move on printed models; explanations must identify ideas rather
// than a positional letter/ordinal that would become false after shuffling.
assert(catalog.questions.every(q=>!/(الخيار|الإجابة) (الأول|الثاني|الثالث|الرابع|[أبجد])(?:\s|$)/.test(q.explanation)));
let rejectedMutations=0;
for(const mutate of [
 c=>{c.questions[0].correct=(c.questions[0].correct+1)%4;},
 c=>{c.questions[1].options[0]=c.questions[1].options[1];},
 c=>{c.questions[0].question=c.questions[0].question.replace(c.questions[0].proof.excerpt,'نص آخر');},
 c=>{c.questions[0].provenance.officialQuestion=true;},
 c=>{c.questions[0].provenance.indicator=99;},
 c=>{c.questions.shift();},
]){const changed=structuredClone(catalog);mutate(changed);assert.throws(()=>validateReadingOutcomeCoverage(changed));rejectedMutations++;}
const result={passed:true,recordedAt:new Date().toISOString(),questions:10,skills:5,gradeCounts:{g3:6,g6:2,g9:2},units:5,inlineTexts:10,independentLexicalChecks:2,rejectedMutations,sourceSha256:createHash('sha256').update(await fs.readFile(path.join(root,'cloudflare/published81/reading-outcome-coverage.mjs'))).digest('hex'),limits:['The ten authored questions target selected missing components, not every official indicator.','Choosing a summary or ending is bounded practice; independent writing remains an open-response task, not an automatically measured writing score.','Structural and lexical checks protect the reviewed content; they are not human educator certification or psychometric calibration.','This script does not establish runtime registration, hosted access, mobile PDF layout or actual student learning.']};
const output=path.resolve(process.argv[2]||'.sites-runtime/reading-outcome-coverage-checks.json');await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({...result,limits:undefined,output}));
