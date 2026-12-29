// Current source authorization is rechecked before approval, printing or assignment.
// A teacher acknowledgement describes this request; it is never an SME endorsement.
import {WisaaError} from './wisaa-http.mjs';
import {revalidateQuestionSourceEvidence} from './source-generation.mjs';
const contract=q=>q?.sourceEvidence?.schema==='wisaa.source-evidence.v1'||Boolean(q?.sourceReference?.registrySelection);
export function hasExamSourceEvidence(questions) {
 return Array.isArray(questions)&&questions.some(q=>contract(q)||hasExamSourceEvidence(q?.subQuestions));
}
export function hasRegisteredExamSource(questions) {
 return Array.isArray(questions)&&questions.some(q=>Boolean(q?.sourceReference?.registrySelection)||(contract(q)&&Boolean(q?.sourceEvidence?.sourceId))||hasRegisteredExamSource(q?.subQuestions));
}
export async function verifyExamSourceQuestions(db,actor,questions,{acknowledge=false,priorReviewCurrent=false,final=true,now=Date.now()}={}) {
 if(!Array.isArray(questions)||questions.length>200)throw new WisaaError(422,'invalid_source_question_list','عدد الأسئلة غير صالح للمراجعة.');
 const visit=async(raw,index)=>{
  let q={...raw};
  if(contract(q)){
   const registered=Boolean(q?.sourceReference?.registrySelection)||(contract(q)&&Boolean(q?.sourceEvidence?.sourceId));
   let result;
   try {result=await revalidateQuestionSourceEvidence(db,actor,q,now);}
   catch(error){if(final)throw error;result={question:{...q,sourceEvidence:{schema:'wisaa.source-evidence.v1',status:'unverified',reason:error.code||'source_unavailable',humanExpertVerified:false,officialCurriculumVerified:false},needsHumanReview:true},sourceValid:false};}
   q=result.question;
   delete q.teacherReview;
   q.humanReviewed=false;
   if(final&&registered&&!result.sourceValid)throw new WisaaError(422,'source_evidence_invalid','تعذر إثبات اقتباس السؤال من النسخة الحالية للمصدر؛ راجعه قبل التصدير أو الاعتماد.',{itemIndex:index+1,reason:q.sourceEvidence?.reason});
   if(final&&!acknowledge&&!priorReviewCurrent)throw new WisaaError(409,'source_answer_review_required','راجع المحتوى ومفاتيح الإجابات الحالية قبل الإخراج؛ وجود الاقتباس لا يثبت صحة الجواب.',{itemIndex:index+1});
   if(priorReviewCurrent)q.humanReviewed=true;
   if(acknowledge){
    q.humanReviewed=true;
    q.teacherReview={kind:'teacher_self_review',reviewerId:actor?.teacherId||null,reviewedAt:now,questionHash:q.sourceEvidence?.questionHash||null,snapshotHash:q.sourceEvidence?.snapshotHash||null,contentReviewed:true,answerKeysChecked:true,officialCurriculumVerified:false,humanExpertVerified:false};
   }
  }
  if(Array.isArray(raw?.subQuestions))q.subQuestions=await Promise.all(raw.subQuestions.map(visit));
  return q;
 };
 return Promise.all(questions.map(visit));
}
