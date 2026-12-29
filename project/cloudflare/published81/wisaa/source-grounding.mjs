// Source evidence proves a quotation's location, never the correctness of an
// answer, an official curriculum match, or an independent expert review.
import {sha256Hex} from './wisaa-http.mjs';
const OMIT=new Set(['sourceEvidence','sourceReference','teacherApproved','humanReviewed','teacherReview','humanExpertVerified','officialCurriculumVerified','reviewStatus','reviewWarnings','needsHumanReview','mathVerification']);
function canonical(value) {
  if(Array.isArray(value))return value.map(canonical);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).filter(k=>!OMIT.has(k)).sort().map(k=>[k,canonical(value[k])]));
  return value;
}
export async function questionSourceBindingHash(question) {return sha256Hex(JSON.stringify(canonical(question||{})));}
export function sourceGroundingPromptData(context) {
  if(!context)return null;
  return {sourceId:context.sourceId,version:context.version,segments:context.segments.map(s=>({id:s.id,text:s.text,pages:s.pages||[]})),instruction:'لكل سؤال أعد sourceEvidence:{segmentId,quote} باقتباس حرفي يدعم السؤال من المقاطع المعطاة. لا تخترع صفحة أو معرّفًا أو درجة اعتماد. صحة الجواب تحتاج مراجعة مستقلة.'};
}
export function resolveExactQuestionPages(question, sourceReference = null, sourceText = '') {
  const ref = sourceReference && typeof sourceReference === 'object' ? sourceReference : question?.sourceReference;
  const spans = Array.isArray(ref?.pageSpans) ? ref.pageSpans.filter(p => p && Number.isInteger(p.page) && p.page > 0 && Number.isInteger(p.start) && Number.isInteger(p.end)) : [];
  if (!spans.length) return [];
  const baseOffset = Number.isInteger(ref?.selectedRange?.start) ? ref.selectedRange.start : 0;
  let start = null, end = null;
  const loc = question?.sourceLocator || question?.sourceEvidence?.localRange;
  if (loc && Number.isInteger(loc.start) && Number.isInteger(loc.end) && loc.end > loc.start) {
    start = baseOffset + loc.start;
    end = baseOffset + loc.end;
  } else {
    const quote = String(question?.sourceEvidence?.quote || question?.sourceExcerpt || '').trim();
    const raw = String(sourceText || '');
    if (quote.length >= 8 && raw) {
      const idx = raw.indexOf(quote);
      if (idx >= 0) { start = baseOffset + idx; end = start + quote.length; }
    }
  }
  if (start === null || end === null) return [];
  return [...new Set(spans.filter(p => p.start < end && p.end > start).map(p => p.page))];
}
export async function annotateQuestionSourceEvidence(question,context,{checkBinding=false,sourceReference=null,sourceText=''}={}) {
  const q={...question},claim=question?.sourceEvidence&&typeof question.sourceEvidence==='object'?question.sourceEvidence:{};
  const questionHash=await questionSourceBindingHash(q);
  const bindingChanged=checkBinding&&Boolean(claim.questionHash)&&claim.questionHash!==questionHash;
  const base={schema:'wisaa.source-evidence.v1',status:'unverified',questionHash,bindingChanged,answerSupport:'requires_teacher_review',humanExpertVerified:false,officialCurriculumVerified:false};
  let reason='unregistered_reference',citation=null;
  if(context){
    const segment=context.segments.find(s=>s.id===claim.segmentId);
    const quote=typeof claim.quote==='string'?claim.quote.trim():'';
    reason=(claim.sourceId&&claim.sourceId!==context.sourceId)||(claim.version&&Number(claim.version)!==context.version)?'source_identity_mismatch':!segment?'missing_or_unknown_segment':quote.length<12||quote.length>1400?'invalid_evidence_quote':!segment.text.includes(quote)?'quote_not_in_segment':null;
    if(!reason&&claim.snapshotHash&&claim.snapshotHash!==context.snapshotHash)reason='source_snapshot_changed';
    if(!reason&&claim.segmentSha256&&claim.segmentSha256!==segment.sha256)reason='source_segment_changed';
    if(!reason){
      const offset=segment.text.indexOf(quote),quoteStart=segment.start+offset;
      const spans=(segment.pageSpans||[]).filter(p=>p.start<quoteStart+quote.length&&p.end>quoteStart),pages=spans.map(p=>p.page),curriculum={...(context.curriculum||{})};
      for(const field of ['unitId','lessonId']){const values=[...new Set(spans.map(s=>s[field]).filter(Boolean))];if(values.length===1)curriculum[field]=values[0];}
      citation={sourceId:context.sourceId,version:context.version,sourceSha256:context.sourceSha256,snapshotHash:context.snapshotHash,segmentId:segment.id,segmentSha256:segment.sha256,quote,quoteSha256:await sha256Hex(quote),start:quoteStart,end:quoteStart+quote.length,pages:[...new Set(pages)],sourceName:context.sourceName,curriculum:Object.keys(curriculum).length?curriculum:null,fileSha256:context.fileSha256||null,reviewKind:'teacher_self_review',reviewedAt:context.reviewedAt};
    }
  }
  q.sourceEvidence={...base,...(citation?{...citation,status:'quote_verified'}:{reason,sourceId:context?.sourceId||String(claim.sourceId||'').slice(0,120),version:context?.version||Number(claim.version)||null,sourceSha256:context?.sourceSha256||null,segmentId:typeof claim.segmentId==='string'?claim.segmentId.slice(0,20):'',quote:typeof claim.quote==='string'?claim.quote.slice(0,1400):''})};
  // A teacher-local text position is a navigation aid only. Never promote it
  // to a verified citation or a page number on re-reading a saved draft.
  const pos=claim.localRange;
  if(!citation&&pos&&Number.isInteger(pos.line)&&pos.line>0&&Number.isInteger(pos.start)&&pos.start>=pos.line-1&&
     Number.isInteger(pos.end)&&pos.end<=6000&&q.sourceEvidence.quote&&pos.end-pos.start===q.sourceEvidence.quote.length)
    q.sourceEvidence.localRange={line:pos.line,start:pos.start,end:pos.end};
  if(!citation){
    const localPages=resolveExactQuestionPages(q,sourceReference||q.sourceReference,sourceText);
    if(localPages.length){
      q.sourceEvidence.localPages=localPages;
      if(q.sourceReference&&typeof q.sourceReference==='object')q.sourceReference={...q.sourceReference,questionPages:localPages,selectedPageNumbers:localPages};
    }
  }
  delete q.teacherApproved;
  q.humanExpertVerified=false;
  q.needsHumanReview=true;
  q.reviewWarnings=[...new Set([...(Array.isArray(q.reviewWarnings)?q.reviewWarnings:[]).filter(w=>!['source_answer_support_unverified','source_evidence_unverified','source_content_changed_since_evidence'].includes(w)),citation?'source_answer_support_unverified':'source_evidence_unverified',...(bindingChanged?['source_content_changed_since_evidence']:[])])];
  if(Array.isArray(q.subQuestions))q.subQuestions=await Promise.all(q.subQuestions.map(child=>annotateQuestionSourceEvidence(child,context,{checkBinding,sourceReference,sourceText})));
  return q;
}
export function questionEvidenceSummary(question) {
  const evidence=question?.sourceEvidence;
  return {status:evidence?.status==='quote_verified'?'quotation_recorded':'unverified',requiresServerRevalidation:true,answerSupport:'requires_teacher_review',officialCurriculumVerified:false};
}
