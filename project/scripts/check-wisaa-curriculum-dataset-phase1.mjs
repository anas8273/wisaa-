import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {splitSourceText} from '../cloudflare/published81/wisaa/wisaa-source-registry.mjs';
import {questionSourceBindingHash} from '../cloudflare/published81/wisaa/source-grounding.mjs';
import {prepareCurriculumDataset,buildCorpusIndex,registrySnapshotHash,evaluateHeldOutPredictions,hash} from './curriculum-dataset-tools.mjs';

const out=path.resolve(process.argv[2]||path.join(import.meta.dirname,'../../../phase1-implementation-evidence/source-grounding')),now=Date.now(),checks=[];
await fs.mkdir(out,{recursive:true});async function check(name,fn){try{checks.push({name,passed:true,facts:await fn()});console.log('PASS '+name);}catch(error){checks.push({name,passed:false,error:String(error.stack||error)});console.log('FAIL '+name+'\n'+error.stack);}}
// Entirely original fixtures. The words below are labels for isolation checks,
// not real books, educational reviews, or evidence that a model was trained.
async function fixture(word,index){
  const text='ترتبط كلمة '+word+' بالماء في هذا المثال التدريبي المصطنع فقط.',curriculum={bookId:'fixture-book-'+word,bookTitle:'كتاب فحص مصطنع '+word,edition:'fixture-1',gradeId:'p2',subjectId:'reading',semester:1,unitId:'fixture-unit-'+word,lessonId:'fixture-lesson-'+word,learningOutcomeIds:['fixture-outcome-'+word],status:'teacher_declared'},pageSpans=[{page:1,start:0,end:text.length,ocr:false,unitId:curriculum.unitId,lessonId:curriculum.lessonId,status:'teacher_declared'}],source={id:'src_fixture_'+index,version:1,currentVersion:1,title:'مصدر تقني مصطنع '+word,kind:'authored',url:'',publishedOn:'',rightsKind:'original',rightsNote:'مادة أصلية مصطنعة للفحص التقني فقط، لم تؤخذ من كتاب خارجي.',grantExpiresAt:null,text,sha256:hash(text),curriculum,fileSha256:hash('synthetic-bytes-'+word),pageSpans,ownerId:'fixture-author',status:'approved',review:{kind:'teacher_self_review',reviewedAt:now-2000},chunks:await splitSourceText(text)};
  source.chunks[0].sourceMetadata={curriculum,fileSha256:source.fileSha256,pageSpans};source.snapshotHash=registrySnapshotHash(source);
  const question={id:'fixture-q-'+index,type:'mcq',stem:'بماذا ترتبط كلمة '+word+' في النص المصطنع؟',options:['الماء','التراب','الهواء'],correctIndex:0,answerKey:'الماء',points:1,learningOutcomeId:curriculum.learningOutcomeIds[0],sourceEvidence:{sourceId:source.id,version:1,segmentId:'c1',quote:text,snapshotHash:source.snapshotHash,segmentSha256:source.chunks[0].sha256}};
  return {source,record:{id:question.id,authorId:'fixture-author',origin:'synthetic_fixture_only',question,curriculum}};
}
const labels=['النهر','السحاب','الندى','البحر','البركة','العين','الثلج','الشلال','الواحة','الجدول','الساقية','النبع','المطر','الضباب','الخزان','البئر','القناة','الغدير','الينبوع','المحيط','الرذاذ','الودق','البخار','المصب','الرافد','المجرى','السد','المستنقع','البحيرة','القطرة','الحوض','الساحل'];
const fixtures=await Promise.all(labels.map(fixture)),sources=fixtures.map(f=>f.source),records=fixtures.map(f=>f.record);
async function approvalInputs(sources,records){
  const reviewLedger={ledgerReference:'synthetic-ledger-only',reviewers:[{id:'fixture-independent-sme',role:'independent_sme',qualifications:'Synthetic role for executable contract testing only',approvalEvidence:'synthetic-reviewer-evidence'}],reviews:[]},permissions={};
  for(const record of records){const source=sources.find(s=>s.id===record.question.sourceEvidence.sourceId&&s.version===record.question.sourceEvidence.version);reviewLedger.reviews.push({questionId:record.id,questionHash:await questionSourceBindingHash(record.question),sourceSnapshotHash:source.snapshotHash,segmentSha256:record.question.sourceEvidence.segmentSha256,quoteSha256:hash(record.question.sourceEvidence.quote),kind:'independent_sme',status:'approved',reviewerId:'fixture-independent-sme',reviewedAt:new Date(now-1000).toISOString(),evidenceReference:'synthetic-review-'+record.id});}
  for(const source of sources)permissions[source.id+':'+source.version]={trainingAllowed:true,evaluationAllowed:true,grantorId:'fixture-author',grantedAt:new Date(now-1000).toISOString(),evidenceReference:'synthetic-permission-only'};
  return {reviewLedger,permissions};
}
const approval=await approvalInputs(sources,records);let prepared;
await check('Bare expert flags and loaded books never create an approved training set',async()=>{
  const result=await prepareCurriculumDataset({sources,records:records.map(r=>({...r,question:{...r.question,humanExpertVerified:true,teacherApproved:true}})),now});
  assert.equal(result.training.length,0);assert.equal(result.evaluation.length,0);assert.equal(result.manifest.independentlyReviewedQuestionCount,0);assert.equal(result.quarantine.length,records.length);assert.equal(result.manifest.modelTrainingPerformed,false);
});
await check('Explicit independent review and data permissions produce separated train/validation/test records',async()=>{
  prepared=await prepareCurriculumDataset({sources,records,...approval,now});assert.equal(prepared.quarantine.length,0);assert.equal(prepared.inventory.length,records.length);assert.ok(prepared.training.length>0);assert.ok(prepared.validation.length>0);assert.ok(prepared.test.length>0);assert.equal(prepared.manifest.leakage.detected,0);
  const seen=new Map();for(const partition of ['training','validation','test'])for(const row of prepared[partition]){assert.ok(!seen.has(row.groupId)||seen.get(row.groupId)===partition);seen.set(row.groupId,partition);}
  return {training:prepared.training.length,validation:prepared.validation.length,test:prepared.test.length,fixtureOnly:true};
});
await check('Book revisions and normalized duplicate excerpts stay in one partition',async()=>{
  const a=structuredClone(fixtures[0]),b=structuredClone(fixtures[1]);b.source.curriculum.bookId=a.source.curriculum.bookId;b.source.chunks[0].sourceMetadata.curriculum=b.source.curriculum;b.source.snapshotHash=registrySnapshotHash(b.source);b.record.question.sourceEvidence.snapshotHash=b.source.snapshotHash;
  let result=await prepareCurriculumDataset({sources:[a.source,b.source],records:[a.record,b.record],...await approvalInputs([a.source,b.source],[a.record,b.record]),now});assert.equal(result.inventory[0].groupId,result.inventory[1].groupId);assert.equal(result.inventory[0].partition,result.inventory[1].partition);
  b.source.curriculum.bookId='another-book';b.source.text=a.source.text.replaceAll(' ','  ');b.source.sha256=hash(b.source.text);b.source.chunks=await splitSourceText(b.source.text);b.source.pageSpans[0].end=b.source.text.length;b.source.chunks[0].sourceMetadata={curriculum:b.source.curriculum,fileSha256:b.source.fileSha256,pageSpans:b.source.pageSpans};b.source.snapshotHash=registrySnapshotHash(b.source);b.record.question.sourceEvidence={...b.record.question.sourceEvidence,snapshotHash:b.source.snapshotHash,segmentSha256:b.source.chunks[0].sha256,quote:b.source.text};
  result=await prepareCurriculumDataset({sources:[a.source,b.source],records:[a.record,b.record],...await approvalInputs([a.source,b.source],[a.record,b.record]),now});assert.equal(result.inventory[0].groupId,result.inventory[1].groupId);
});
await check('Overlapping passage windows prevent leakage across differently chunked source files',async()=>{
  const a=structuredClone(fixtures[2]),b=structuredClone(fixtures[3]),shared='هذا مقطع مصطنع طويل يربط بين مفاهيم متنوعة داخل اختبار تقنية الإسناد ولا يمثل فقرة من أي منهج رسمي';
  for(const [fixture,prefix]of [[a,'ألف '],[b,'باء ']]){const s=fixture.source;s.text=prefix+shared;s.sha256=hash(s.text);s.chunks=await splitSourceText(s.text);s.pageSpans[0].end=s.text.length;s.chunks[0].sourceMetadata={curriculum:s.curriculum,fileSha256:s.fileSha256,pageSpans:s.pageSpans};s.snapshotHash=registrySnapshotHash(s);Object.assign(fixture.record.question.sourceEvidence,{snapshotHash:s.snapshotHash,segmentSha256:s.chunks[0].sha256,quote:shared});}
  const result=await prepareCurriculumDataset({sources:[a.source,b.source],records:[a.record,b.record],...await approvalInputs([a.source,b.source],[a.record,b.record]),now});assert.equal(result.inventory[0].groupId,result.inventory[1].groupId);
});
await check('Numeric templates share a partition while different arithmetic operations are not exact duplicates',async()=>{
  const a=structuredClone(fixtures[4]),b=structuredClone(fixtures[5]),c=structuredClone(fixtures[6]);a.record.question.stem='أوجد ناتج 2 + 2';b.record.question.stem='أوجد ناتج 4 + 4';c.record.question.stem='أوجد ناتج 2 - 2';a.record.question.options=['4','5','6'];b.record.question.options=['8','9','10'];c.record.question.options=['4','5','6'];
  const ss=[a.source,b.source,c.source],rs=[a.record,b.record,c.record],result=await prepareCurriculumDataset({sources:ss,records:rs,...await approvalInputs(ss,rs),now});assert.equal(result.inventory[0].templateHash,result.inventory[1].templateHash);assert.equal(result.inventory[0].groupId,result.inventory[1].groupId);assert.notEqual(result.inventory[0].fingerprint,result.inventory[2].fingerprint);assert.equal(result.manifest.duplicateClusters.length,0);
});
await check('Exact duplicates with conflicting answer keys are quarantined together',async()=>{
  const a=structuredClone(fixtures[7]),b=structuredClone(fixtures[8]);b.record.question.stem=a.record.question.stem;b.record.question.options=a.record.question.options;b.record.question.correctIndex=1;b.record.question.answerKey='التراب';
  const ss=[a.source,b.source],rs=[a.record,b.record],result=await prepareCurriculumDataset({sources:ss,records:rs,...await approvalInputs(ss,rs),now});assert.equal(result.quarantine.length,2);assert.ok(result.quarantine.every(q=>q.reasons.includes('duplicate_question_cluster')));assert.equal(result.manifest.duplicateClusters.length,1);
});
await check('Changed question, self review, missing permissions and expired source remain outside the data sets',async()=>{
  const changed=structuredClone(records);changed[0].question.answerKey='تم تعديل الإجابة';let result=await prepareCurriculumDataset({sources,records:changed,...approval,now});assert.equal(result.inventory[0].independentlyReviewed,false);
  const self=structuredClone(approval);self.reviewLedger.reviewers[0].id='fixture-author';self.reviewLedger.reviews=self.reviewLedger.reviews.map(r=>({...r,reviewerId:'fixture-author'}));result=await prepareCurriculumDataset({sources,records,...self,now});assert.equal(result.manifest.independentlyReviewedQuestionCount,0);
  result=await prepareCurriculumDataset({sources,records,reviewLedger:approval.reviewLedger,now});assert.equal(result.quarantine.length,records.length);assert.ok(result.quarantine.every(q=>q.reasons.includes('explicit_dataset_permission_missing')));
  const expired=structuredClone(sources[0]);expired.grantExpiresAt=now-1;expired.snapshotHash=registrySnapshotHash(expired);assert.ok(buildCorpusIndex([expired],now).issues[0].reasons.includes('source_permission_expired'));
});
await check('Missing curriculum cells are retained; no empty corpus is labeled full coverage',async()=>{
  const result=await prepareCurriculumDataset({records:[{id:'unlinked',question:{id:'unlinked',type:'mcq',stem:'سؤال أصلي غير مسند',options:['أ','ب'],correctIndex:0},curriculum:{gradeId:'p2',subjectId:'math'}}],scope:[{bookId:'required-but-missing',edition:'required-edition',gradeId:'p6',subjectId:'science',semester:2}],now});
  assert.equal(result.manifest.registryInputStatus,'not_provided');assert.equal(result.manifest.completeCurriculumCoverage,false);assert.equal(result.manifest.sourceBoundQuestionCount,0);assert.ok(result.coverage.some(c=>c.bookId==='required-but-missing'&&c.declaredQuestions===0&&c.expectedScope));assert.equal(result.training.length,0);
});
await check('A figure needs the same source file hash, actual page anchor, crop bounds and explicit review',async()=>{
  const fixture=structuredClone(fixtures[9]);fixture.record.question.media={provenance:{sourceSha256:fixture.source.fileSha256,mediaSha256:hash('synthetic image bytes'),page:1,bbox:{x:0,y:0,width:1,height:1,units:'relative',origin:'top_left'},extractionReviewed:true}};
  for(const [patch,expected]of [[{},true],[{sourceSha256:hash('different source book')},false],[{page:99},false],[{extractionReviewed:false},false],[{bbox:{x:0,y:0,width:2,height:1,units:'relative',origin:'top_left'}},false]]){
    const row=structuredClone(fixture.record);Object.assign(row.question.media.provenance,patch);const result=await prepareCurriculumDataset({sources:[fixture.source],records:[row],...await approvalInputs([fixture.source],[row]),now});assert.equal(result.inventory[0].eligible,expected);if(!expected)assert.ok(result.quarantine[0].reasons.includes('visual_source_review_missing'));
  }
  const second=structuredClone(fixtures[10]);second.record.question.media=structuredClone(fixture.record.question.media);second.record.question.media.provenance.sourceSha256=second.source.fileSha256;
  const ss=[fixture.source,second.source],rs=[fixture.record,second.record],result=await prepareCurriculumDataset({sources:ss,records:rs,...await approvalInputs(ss,rs),now});assert.equal(result.inventory[0].groupId,result.inventory[1].groupId);
});
await check('Corrupted segments and conflicting immutable source revisions cannot enter the corpus',()=>{
  const broken=structuredClone(sources[0]);broken.chunks[0].text+=' تلف';const corpus=buildCorpusIndex([broken],now);assert.equal(corpus.rows[0].verifiedForRetrieval,false);assert.ok(corpus.rows[0].issues.includes('segment_integrity_failed'));
  const conflicting=structuredClone(sources[0]);conflicting.sha256='f'.repeat(64);assert.throws(()=>buildCorpusIndex([sources[0],conflicting],now),/Conflicting immutable/);
});
await check('Held-out evaluation reports missing gold honestly and separates answer scoring from quote existence',()=>{
  const empty=evaluateHeldOutPredictions();assert.equal(empty.status,'not_run_no_eligible_gold');assert.equal(empty.answerAccuracy,null);assert.equal(empty.quotationRate,null);
  const gold=prepared.evaluation,predictions=gold.map(g=>({id:g.id,answer:g.question.answerKey,sourceEvidence:g.sourceEvidence}));predictions[0].answer='إجابة خاطئة متعمدة للفحص';
  const report=evaluateHeldOutPredictions({gold,predictions,sources,now});assert.equal(report.correctCount,gold.length-1);assert.equal(report.verifiedQuotationCount,gold.length);assert.equal(report.independentSemanticAccuracy,null);assert.equal(report.modelTrainingPerformed,false);
  assert.throws(()=>evaluateHeldOutPredictions({gold:[prepared.training[0]],predictions,sources,now}),/held-out/);
  return {gold:gold.length,correct:report.correctCount,quotationVerified:report.verifiedQuotationCount,scope:'synthetic evaluation logic only'};
});
const receipt={at:new Date(now).toISOString(),scope:'Original synthetic fixtures; tests the data-preparation contract only, not Saudi curriculum or trained model quality',total:checks.length,passed:checks.filter(c=>c.passed).length,checks};
await fs.writeFile(path.join(out,'curriculum-dataset-checks.json'),JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify({total:receipt.total,passed:receipt.passed,out}));if(receipt.passed!==receipt.total)process.exitCode=1;
