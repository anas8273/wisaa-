import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {assessmentReference,otherPart,sciencePracticeOnly,scienceReviewProgress,scienceLessons,gradeFiveBook} from '../cloudflare/published81/wisaa/curriculum-1448.mjs';
import {curriculumReviewFor} from '../cloudflare/published81/wisaa/curriculum-scope-v19.mjs';
const report={tested:0,failures:[],officialQuestionVerification:false,schoolPacingVerified:false};
function test(label,ok){report.tested++;if(!ok)report.failures.push(label)}
const src=readFileSync(new URL('../worker/private/review-center.html',import.meta.url),'utf8');
const raw=src.split('const evidence19=')[1].split('\n')[0];
const evidence=JSON.parse(raw.split('; const scopes=')[0]);
const groups=JSON.parse(raw.split('const scopes=')[1].split(',by=id')[0]);
assert.equal(groups.length,12);assert.equal(Object.keys(evidence).length,240);
const matrix=[];let total=0;
for(const g of groups){
 assert.equal(g.items.length,20);
 for(const [id,unit,text,options,key,why] of g.items){
  const item=evidence[id]; assert.ok(item);
  const [,gradeId,subjectId,,s]=id.split('-'),semester=Number(s.slice(1));
  const scope={gradeId,subjectId,semester,mode:'bank',edition:'1447',catalogItemId:id};
  const check=curriculumReviewFor(scope);total++;
  test('restricted '+id,check.practiceOnly&&!check.certified);
  test('scope metadata '+id,check.reviewReference?.semesterVerified===false&&check.reviewReference?.level==='annual_plan_only'&&check.reviewReference.edition===5);
  test('question contract '+id,options.length===4&&new Set(options).size===4&&Number.isInteger(key)&&!!options[key]&&!!text.trim()&&!!why.trim());
  if(!item.distribution){assert.equal(item.match,'فهرس فصلي');continue}
  const d=item.distribution;
  test('no automatic approval '+id,d.approved===false&&item.match==='توزيع الفصل مطلوب');
  const candidate=d.candidate??null;
  matrix.push({id,version:item.version,sourceVersion:createHash('sha256').update(JSON.stringify([id,unit,text,options,key,why,item])).digest('hex'),previousTerm:semester,candidate,alignment:candidate==null?'unknown':candidate===semester?'same-term-unconfirmed':'different-term',source:d.source,sourcePage:d.page,track:d.track,referenceType:d.level,approval:false});
 }
}
assert.equal(total,240);assert.equal(new Set(matrix.map(x=>x.id)).size,162);
for(const [v,n] of [[1,123],[2,19],[null,20]])assert.equal(matrix.filter(x=>x.candidate===v).length,n);
const plan=assessmentReference({gradeId:'s3',subjectId:'earth_space'});
test('annual plan fifth edition updated URL',plan.url==='https://www.moe.gov.sa/media/uploads/dd/dd9025f42a453285c54fba38480916b20e19bb2d5da658a7fa8231100f5cabae.pdf#page=27'&&!plan.semesterVerified);
for(const q of ['الجزء الثّاني','بالجزء الثاني','ج ۲','الجزء ٤','(الجزء٢)','الجزء: الثالث','الجزء الرابع','الجزء 12','ج٢،'])test(q,otherPart(q));
for(const q of ['الفصل الثاني','ج١','الجزء الأول','جـ ١','الدرس الثاني','الجزء: 1'])test(q,!otherPart(q));
test('retained practice id',sciencePracticeOnly({id:'ws-1448-p5-sci-123',catalogItemId:'elsewhere'}));
const dec={bookId:gradeFiveBook.id,edition:'1448',lessonId:scienceLessons[0].lessonId,authorId:'a',reviewerId:'b',contentVersion:'v1',revision:1,decision:'approved',independentlyVerified:true};
for(const delta of [{authorId:' b '},{reviewerId:' '},{contentVersion:' '},{authorId:1,reviewerId:'1'},{lessonId:'na'},{part:2},{revision:Number.MAX_SAFE_INTEGER+1}])
 test('invalid review '+JSON.stringify(delta),scienceReviewProgress([{...dec,...delta}]).reviewed===0);
test('two conflicting versions',scienceReviewProgress([dec,{...dec,contentVersion:'v2'}]).reviewed===0);
test('increasing revision',scienceReviewProgress([dec,{...dec,revision:2,contentVersion:'v2'}]).reviewed===1);
test('duplicate valid',scienceReviewProgress([dec,dec]).reviewed===1);
test('withdrawn',scienceReviewProgress([{...dec,revision:2,decision:'withdrawn'},dec]).reviewed===0);
report.byAlignment=Object.fromEntries(['same-term-unconfirmed','different-term','unknown'].map(k=>[k,matrix.filter(x=>x.alignment===k).length]));
report.groupCount=groups.length;report.questions=total;report.pacingRequired=matrix.length;report.pacingMatrix=matrix;
console.log(JSON.stringify(report,null,2));
if(report.failures.length)process.exitCode=1;
