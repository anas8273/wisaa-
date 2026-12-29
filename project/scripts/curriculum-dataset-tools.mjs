// Offline preparation only. This module is never imported by the Worker.
import {createHash} from 'node:crypto';
import {questionSourceBindingHash} from '../cloudflare/published81/wisaa/source-grounding.mjs';

export const hash=value=>createHash('sha256').update(typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(value)).digest('hex');
export const normalize=value=>String(value??'').normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-1632)).replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-1776)).replace(/−/g,'-').replaceAll('/',' ÷ ').toLowerCase().replace(/([+\-×÷=<>≤≥√^*])/g,' $1 ').replace(/[^\p{L}\p{N}+\-×÷=<>≤≥√^*]+/gu,' ').trim().replace(/\s+/g,' ');
const template=value=>normalize(value).replace(/\d+/g,'#');
const optionText=value=>typeof value==='object'?String(value?.text??value?.label??''):String(value??'');
const sourceKey=s=>String(s.id??s.sourceId)+':'+Number(s.version);
const dimensions=['bookId','edition','gradeId','subjectId','semester','unitId','lessonId'];

class Groups {
  constructor(){this.parents=new Map();}
  root(id){if(!this.parents.has(id))this.parents.set(id,id);const p=this.parents.get(id);if(p!==id)this.parents.set(id,this.root(p));return this.parents.get(id);}
  join(a,b){a=this.root(a);b=this.root(b);if(a!==b)this.parents.set(a<b?b:a,a<b?a:b);}
}

export function registrySnapshotHash(source){
  const metadata=source.chunks?.[0]?.sourceMetadata;
  return hash({title:source.title,kind:source.kind,url:source.url||'',publishedOn:source.publishedOn||'',rightsKind:source.rightsKind,rightsNote:source.rightsNote,grantExpiresAt:source.grantExpiresAt??null,text:source.text,...(metadata?{sourceMetadata:metadata}:{})});
}

export function buildCorpusIndex(sources=[],now=Date.now()){
  const rows=[],byKey=new Map(),issues=[];
  for(const source of sources){
    const key=sourceKey(source),text=String(source.text??''),contentHash=hash(text),errors=[];
    if(!source.id||!Number.isSafeInteger(source.version)||source.version<1)errors.push('invalid_source_revision');
    if(source.sha256!==contentHash)errors.push('source_hash_mismatch');
    if(source.snapshotHash!==registrySnapshotHash(source))errors.push('source_snapshot_mismatch');
    if(source.currentVersion!==undefined&&Number(source.currentVersion)!==Number(source.version))errors.push('superseded_source');
    if(source.status!=='approved'||source.review?.kind!=='teacher_self_review'||!source.review.reviewedAt)errors.push('source_not_reviewed');
    if(source.grantExpiresAt&&Number(source.grantExpiresAt)<=now)errors.push('source_permission_expired');
    if(!['original','authorized','open_license','public_domain'].includes(source.rightsKind)||!source.rightsNote)errors.push('source_permission_missing');
    if(byKey.has(key)){if(byKey.get(key).sha256!==source.sha256||byKey.get(key).snapshotHash!==source.snapshotHash)throw Error('Conflicting immutable source revision: '+key);continue;}
    const segments=new Map();
    for(const chunk of source.chunks||[]){
      const textAtRange=text.slice(chunk.start,chunk.end),chunkErrors=[];
      if(!Number.isSafeInteger(chunk.start)||!Number.isSafeInteger(chunk.end)||chunk.start<0||chunk.end<=chunk.start||chunk.end>text.length||chunk.text!==textAtRange||hash(textAtRange)!==chunk.sha256)chunkErrors.push('segment_integrity_failed');
      if(segments.has(chunk.id))throw Error('Repeated segment id: '+key+':'+chunk.id);
      const spans=(source.pageSpans||[]).filter(p=>p.start<chunk.end&&p.end>chunk.start);
      if(spans.some(p=>!Number.isSafeInteger(p.page)||p.page<1||!Number.isSafeInteger(p.start)||!Number.isSafeInteger(p.end)||p.start<0||p.end>text.length||p.end<=p.start))chunkErrors.push('page_anchor_invalid');
      const row={sourceId:source.id,version:source.version,segmentId:chunk.id,sourceSha256:contentHash,snapshotHash:source.snapshotHash,fileSha256:source.fileSha256||null,segmentSha256:chunk.sha256,normalizedSegmentHash:hash(normalize(chunk.text)),start:chunk.start,end:chunk.end,text:chunk.text,pages:[...new Set(spans.map(p=>p.page))],pageSpans:spans,curriculum:source.curriculum||null,sourceReviewKind:source.review?.kind||null,verifiedForRetrieval:!errors.length&&!chunkErrors.length,issues:[...errors,...chunkErrors]};
      rows.push(row);segments.set(chunk.id,row);
    }
    if(!segments.size)errors.push('source_segments_missing');
    if(errors.length)issues.push({sourceId:source.id,version:source.version,reasons:errors});
    byKey.set(key,{...source,segments,issues:errors});
  }
  return {rows,byKey,issues};
}

function evidenceFor(question,corpus){
  const e=question.sourceEvidence||{},source=corpus.byKey.get(String(e.sourceId)+':'+Number(e.version)),segment=source?.segments.get(e.segmentId),quote=String(e.quote||'');
  if(!source||!segment)return {ok:false,reason:'registered_evidence_missing'};
  if(!segment.verifiedForRetrieval)return {ok:false,reason:'source_not_eligible'};
  if(e.snapshotHash!==source.snapshotHash||e.segmentSha256!==segment.segmentSha256)return {ok:false,reason:'source_evidence_stale'};
  const offset=segment.text.indexOf(quote);if(quote.length<12||offset<0)return {ok:false,reason:'quote_not_in_segment'};
  const start=segment.start+offset,end=start+quote.length,spans=segment.pageSpans.filter(p=>p.start<end&&p.end>start),curriculum={...(source.curriculum||{})};
  for(const key of ['unitId','lessonId']){const unique=[...new Set(spans.map(p=>p[key]).filter(Boolean))];if(unique.length===1)curriculum[key]=unique[0];}
  return {ok:true,source,segment,quote,quoteSha256:hash(quote),pages:[...new Set(spans.map(p=>p.page))],curriculum};
}

function independentReview(ledger,record,questionHash,evidence,now){
  if(!ledger?.ledgerReference||!evidence.ok)return null;
  const review=(ledger.reviews||[]).find(r=>r.questionId===record.id&&r.questionHash===questionHash&&r.sourceSnapshotHash===evidence.source.snapshotHash&&r.segmentSha256===evidence.segment.segmentSha256&&r.quoteSha256===evidence.quoteSha256&&r.kind==='independent_sme'&&r.status==='approved');
  if(!review||!review.reviewedAt||!Number.isFinite(Date.parse(review.reviewedAt))||Date.parse(review.reviewedAt)>now||!review.evidenceReference)return null;
  const reviewer=(ledger.reviewers||[]).find(r=>r.id===review.reviewerId&&r.role==='independent_sme'&&r.qualifications&&r.approvalEvidence);
  if(!reviewer||!record.authorId||reviewer.id===record.authorId||reviewer.id===evidence.source.ownerId)return null;
  return {reviewerId:reviewer.id,reviewedAt:review.reviewedAt,evidenceReference:review.evidenceReference,ledgerReference:ledger.ledgerReference,kind:'independent_sme',questionHash,sourceSnapshotHash:evidence.source.snapshotHash,segmentSha256:evidence.segment.segmentSha256,quoteSha256:evidence.quoteSha256};
}

function datasetPermission(permissions,source,partition,now){
  const p=permissions?.[sourceKey(source)];
  return Boolean(p&&p.grantorId&&p.evidenceReference&&p.grantedAt&&Number.isFinite(Date.parse(p.grantedAt))&&Date.parse(p.grantedAt)<=now&&(!p.expiresAt||Date.parse(p.expiresAt)>now)&&p.revoked!==true&&(partition==='training'?p.trainingAllowed===true:p.evaluationAllowed===true));
}

export async function prepareCurriculumDataset({sources=[],records=[],reviewLedger=null,permissions={},scope=[],now=Date.now(),seed='wisaa-curriculum-v1'}={}){
  const corpus=buildCorpusIndex(sources,now),groups=new Groups(),aliases=new Map(),rows=[],sourceGroup=new Map();
  const link=(alias,node)=>{const other=aliases.get(alias);if(other)groups.join(other,node);else aliases.set(alias,node);};
  for(const source of corpus.byKey.values()){
    const node='source:'+sourceKey(source);groups.root(node);sourceGroup.set(sourceKey(source),node);
    link('identity:'+source.id,node);if(source.curriculum?.bookId)link('book:'+source.curriculum.bookId,node);if(source.fileSha256)link('file:'+source.fileSha256,node);
    for(const segment of source.segments.values()){
      link('excerpt:'+segment.normalizedSegmentHash,node);
      const words=normalize(segment.text).split(' ');for(let i=0;i<=words.length-12;i++)link('window:'+hash(words.slice(i,i+12).join(' ')),node);
    }
  }
  const seenIds=new Set();
  for(const record of records){
    if(!record.id||seenIds.has(record.id))throw Error('Question id missing or repeated: '+String(record.id));seenIds.add(record.id);
    const question=record.question||record,evidence=evidenceFor(question,corpus),questionHash=await questionSourceBindingHash(question),stem=String(question.stem??question.q??''),options=(question.options||question.o||[]).map(optionText),visual=question.media?.provenance?.assetSha256||question.media?.provenance?.mediaSha256||question.media?.assetId||question.img||'',passage=question.passage?.text||question.passage||record.passageText||'';
    const fingerprint=hash([normalize(stem),options.map(normalize).sort(),visual,normalize(passage)]),templateHash=hash([template(stem),options.map(template).sort(),visual,template(passage)]),node='question:'+record.id;
    groups.root(node);link('question:'+fingerprint,node);link('template:'+templateHash,node);if(visual)link('media:'+visual,node);
    const sourceId=sourceGroup.get(String(question.sourceEvidence?.sourceId)+':'+Number(question.sourceEvidence?.version));if(sourceId)groups.join(node,sourceId);
    const declared={...(record.curriculum||{})},curriculum=evidence.ok?evidence.curriculum:declared,review=independentReview(reviewLedger,record,questionHash,evidence,now),reasons=[];
    if(!evidence.ok)reasons.push(evidence.reason);
    if(!review)reasons.push('independent_sme_review_missing');
    const missing=dimensions.filter(key=>curriculum[key]===undefined||curriculum[key]===null||curriculum[key]==='');
    if(!Array.isArray(curriculum.learningOutcomeIds)||!curriculum.learningOutcomeIds.length)missing.push('learningOutcomeIds');
    if(missing.length)reasons.push('curriculum_scope_incomplete');
    if(!question.learningOutcomeId)reasons.push('question_learning_outcome_missing');
    else if(!(curriculum.learningOutcomeIds||[]).includes(question.learningOutcomeId))reasons.push('question_learning_outcome_out_of_source_scope');
    if(!evidence.pages?.length)reasons.push('source_page_missing');
    const visualAnchor=question.media?.provenance,box=visualAnchor?.bbox;
    if(visual&&!(evidence.ok&&evidence.source.fileSha256&&visualAnchor?.sourceSha256===evidence.source.fileSha256&&/^[a-f0-9]{64}$/i.test(String(visualAnchor.mediaSha256||''))&&visualAnchor.extractionReviewed===true&&evidence.pages.includes(visualAnchor.page)&&box?.units==='relative'&&box?.origin==='top_left'&&[box.x,box.y,box.width,box.height].every(Number.isFinite)&&box.x>=0&&box.y>=0&&box.width>0&&box.height>0&&box.x+box.width<=1&&box.y+box.height<=1))reasons.push('visual_source_review_missing');
    rows.push({id:record.id,modelId:record.modelId||null,origin:record.origin||'provided',authorId:record.authorId||null,question,questionHash,fingerprint,templateHash,groupNode:node,curriculum,missingCurriculumFields:missing,evidence,review,reasons,hasImage:Boolean(visual),hasPassage:Boolean(passage)});
  }
  const duplicates=new Map();for(const row of rows){const bucket=duplicates.get(row.fingerprint)||[];bucket.push(row);duplicates.set(row.fingerprint,bucket);}
  for(const bucket of duplicates.values())if(bucket.length>1)for(const row of bucket)row.reasons.push('duplicate_question_cluster');
  const training=[],validation=[],test=[],quarantine=[],inventory=[],coverage=new Map();
  const cellFor=curriculum=>{const dim=Object.fromEntries(dimensions.map(k=>[k,curriculum?.[k]??null])),key=JSON.stringify(dim);if(!coverage.has(key))coverage.set(key,{...dim,declaredQuestions:0,sourceBoundQuestions:0,independentlyReviewedQuestions:0,trainingQuestions:0,validationQuestions:0,testQuestions:0,withImage:0,withPassage:0,learningOutcomeIds:[],expectedScope:false});return coverage.get(key);};
  for(const expected of scope)cellFor(expected).expectedScope=true;
  for(const row of rows){
    const root=groups.root(row.groupNode),splitValue=parseInt(hash(seed+':'+root).slice(0,8),16)%100,partition=splitValue<15?'test':splitValue<30?'validation':'training',groupId=hash(root);
    if(row.evidence.ok&&!datasetPermission(permissions,row.evidence.source,partition,now))row.reasons.push('explicit_dataset_permission_missing');
    const accepted=!row.reasons.length,cell=cellFor(row.curriculum);cell.declaredQuestions++;if(row.evidence.ok)cell.sourceBoundQuestions++;if(row.review)cell.independentlyReviewedQuestions++;if(row.hasImage)cell.withImage++;if(row.hasPassage)cell.withPassage++;
    cell.learningOutcomeIds=[...new Set([...cell.learningOutcomeIds,...(row.curriculum.learningOutcomeIds||[])])].sort();
    const entry={id:row.id,modelId:row.modelId,origin:row.origin,questionHash:row.questionHash,fingerprint:row.fingerprint,templateHash:row.templateHash,groupId,partition,curriculum:row.curriculum,hasImage:row.hasImage,hasPassage:row.hasPassage,sourceBound:row.evidence.ok,independentlyReviewed:Boolean(row.review),eligible:accepted,missingCurriculumFields:row.missingCurriculumFields,reasons:row.reasons};inventory.push(entry);
    const item={...entry,question:row.question,review:row.review,sourceEvidence:row.evidence.ok?{sourceId:row.evidence.source.id,version:row.evidence.source.version,snapshotHash:row.evidence.source.snapshotHash,segmentId:row.evidence.segment.segmentId,segmentSha256:row.evidence.segment.segmentSha256,quote:row.evidence.quote,quoteSha256:row.evidence.quoteSha256,pages:row.evidence.pages}:null};
    if(!accepted)quarantine.push(item);else{({training,validation,test})[partition].push(item);cell[partition+'Questions']++;}
  }
  const datasets={training,validation,test},leakage=[];
  for(const field of ['groupId','fingerprint','templateHash']){const seen=new Map();for(const [partition,items] of Object.entries(datasets))for(const item of items){const prior=seen.get(item[field]);if(prior&&prior!==partition)leakage.push({field,value:item[field],partitions:[prior,partition]});seen.set(item[field],partition);}}
  if(leakage.length)throw Error('Dataset leakage: '+JSON.stringify(leakage));
  const reasons={};for(const row of quarantine)for(const reason of row.reasons)reasons[reason]=(reasons[reason]||0)+1;
  return {corpus:corpus.rows,inventory,training,validation,test,evaluation:[...validation,...test],quarantine,coverage:[...coverage.values()],manifest:{schema:'wisaa.curriculum-dataset.v1',preparedAt:new Date(now).toISOString(),seed,sourceCount:corpus.byKey.size,segmentCount:corpus.rows.length,sourceIssues:corpus.issues,registryInputStatus:sources.length?'provided_local_export':'not_provided',reviewLedgerStatus:reviewLedger?.ledgerReference?'provided_local_ledger':'not_provided',questionCount:rows.length,sourceBoundQuestionCount:inventory.filter(r=>r.sourceBound).length,independentlyReviewedQuestionCount:inventory.filter(r=>r.independentlyReviewed).length,trainingCount:training.length,validationCount:validation.length,testCount:test.length,quarantineCount:quarantine.length,quarantineReasons:reasons,duplicateClusters:[...duplicates.values()].filter(v=>v.length>1).map(v=>({fingerprint:v[0].fingerprint,ids:v.map(r=>r.id)})),leakage:{detected:0,policy:'Same source across revisions, book, file, normalized excerpt, overlapping 12-word windows, question and numeric template remain in one partition. Duplicate question clusters are quarantined.',semanticGuarantee:false},coverageDenominator:scope.length?'provided_scope_cells_not_independent_curriculum_verification':'not_provided',completeCurriculumCoverage:false,modelTrainingPerformed:false,modelEvaluationPerformed:false,officialCurriculumApproved:false}};
}

function answerOf(q){
  if(q.correctOptionId&&Array.isArray(q.options))return optionText(q.options.find(o=>o.id===q.correctOptionId));
  if(Number.isInteger(q.correctIndex)&&q.options?.[q.correctIndex]!==undefined)return optionText(q.options[q.correctIndex]);
  if(Number.isInteger(q.c)&&q.o?.[q.c]!==undefined)return optionText(q.o[q.c]);
  return typeof q.answerKey==='string'||typeof q.answerKey==='number'?String(q.answerKey):null;
}

export function evaluateHeldOutPredictions({gold=[],predictions=[],sources=[],now=Date.now()}={}){
  if(gold.some(g=>!['test','validation'].includes(g.partition)||!g.review||g.eligible!==true))throw Error('Evaluation requires held-out, independently reviewed eligible gold records.');
  const byId=new Map();for(const p of predictions){if(byId.has(p.id))throw Error('Repeated prediction id: '+p.id);byId.set(p.id,p);}
  const corpus=buildCorpusIndex(sources,now),details=[];let answered=0,scorable=0,correct=0,grounded=0;
  for(const item of gold){const p=byId.get(item.id),answer=answerOf(item.question),supported=['mcq','true_false','numeric','short_answer'].includes(item.question.type||'mcq')&&answer!==null;if(supported)scorable++;if(p)answered++;
    const isCorrect=supported&&p?new Set([answer,...(item.question.acceptedAnswers||[])].map(normalize)).has(normalize(p.answer)):null;if(isCorrect)correct++;
    const evidence=p?evidenceFor({sourceEvidence:p.sourceEvidence},corpus):{ok:false};if(evidence.ok)grounded++;
    details.push({id:item.id,predictionPresent:Boolean(p),scorable:supported,answerCorrect:isCorrect,quotationVerified:evidence.ok,answerSupport:'requires_semantic_review'});
  }
  return {schema:'wisaa.held-out-evaluation.v1',status:gold.length?'evaluated_provided_predictions':'not_run_no_eligible_gold',goldCount:gold.length,predictionCount:predictions.length,answeredCount:answered,scorableCount:scorable,correctCount:correct,answerAccuracy:scorable?correct/scorable:null,verifiedQuotationCount:grounded,quotationRate:gold.length?grounded/gold.length:null,unsupportedAnswerCount:gold.length-scorable,unusedPredictionIds:predictions.filter(p=>!gold.some(g=>g.id===p.id)).map(p=>p.id),independentSemanticAccuracy:null,officialCurriculumApproved:false,modelTrainingPerformed:false,details};
}
