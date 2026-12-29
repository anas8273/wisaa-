import {depthFeedback} from './nafes-depth-v37.mjs';
import reviews from './distractor-reviews.json' with {type: 'json'};
import readingReviews from './reading-distractor-reviews.json' with {type: 'json'};
import scienceReviews from './science-distractor-reviews.json' with {type: 'json'};
import expandedScience from './expansion-science-option-feedback.json' with {type: 'json'};
import expandedReading from './expansion-reading-option-feedback.json' with {type: 'json'};
import otherReading from './reading-option-feedback.json' with {type: 'json'};
import otherScience from './science-option-feedback.json' with {type: 'json'};
import otherMath from './math-option-feedback.json' with {type: 'json'};
import {generatedMathOptionReasons} from './generated-math-option-reasons.mjs';
import {round3OptionReviews} from './round3-skill-completion.mjs';
import {reassessmentGapReviews} from './reassessment-gap-items.mjs';
import {applyReadingReviewEdits} from './reading-option-balance.mjs';

const scienceNotes=Object.fromEntries(Object.entries(scienceReviews).map(([id,{question,options,correct,passage,reasons}])=>
 [id,{question,options,correct,passage,reasons}]
));
export const additionalReviews=applyReadingReviewEdits({...expandedScience,...expandedReading,...otherReading,...otherScience,...otherMath,...round3OptionReviews,...reassessmentGapReviews,...depthFeedback});
const immediateReviews=applyReadingReviewEdits({...reviews,...readingReviews,...scienceNotes});
export const reviewedOptionEvidence={...immediateReviews,...additionalReviews};

export const reviewedOptionRuntime = String.raw`
 function reviewedOptionNotes(question,deferred=false,bodyOnly=false){
  let reasons;
  if(Object.hasOwn(reviewedOptionEvidence,question.id)){
   const review=reviewedOptionEvidence[question.id];
   const passage=question.passage?bank.passages[question.passage]:null;
   if(question.question!==review.question||question.correct!==review.correct||
      JSON.stringify(question.options)!==JSON.stringify(review.options)||
      JSON.stringify(question.stimulus??null)!==JSON.stringify(review.stimulus??null)||
      Boolean(question.passage)!==(review.passage!==null)||
      (passage?.title??null)!==(review.passageTitle??null)||(passage?.body??null)!==review.passage||
      !Array.isArray(review.reasons)||review.reasons.length!==question.options.length||
      !review.reasons.every(reason=>typeof reason==='string'&&reason.trim()))return '';
   reasons=review.reasons;
  }else if(question.generation){
   reasons=(${generatedMathOptionReasons.toString()})(question);
  }else if(deferred&&/^[a-z0-9-]{1,150}$/.test(question.id)){
   return '<details class="review-option-notes" data-review-question="'+esc(question.id)+'"><summary>لماذا كل خيار صحيح أو غير صحيح؟</summary><div data-review-body aria-live="polite"></div></details>';
  }
  if(!reasons)return '';
  const items=question.options.map((option,index)=>
   '<li><strong>'+numberSpan(option)+'</strong> · '+(index===question.correct?'صحيح':'غير صحيح')+'<p>'+numberSpan(reasons[index])+'</p></li>'
  ).join('');
  return bodyOnly?'<ul>'+items+'</ul>':'<details class="review-option-notes"><summary>لماذا كل خيار صحيح أو غير صحيح؟</summary><ul>'+items+'</ul></details>';
 }
 const pendingOptionReviews=new Map();
 async function loadReviewedOptionEvidence(id){
  if(Object.hasOwn(reviewedOptionEvidence,id))return reviewedOptionEvidence[id];
  if(pendingOptionReviews.has(id))return pendingOptionReviews.get(id);
  const request=(async()=>{
   const response=await fetch('/question-option-review/'+encodeURIComponent(id)+'.json',{credentials:'same-origin'});
   if(response.status===404)return null;
   if(!response.ok)throw Error('option_review_fetch');
   const item=await response.json();
   if(item.id!==id||!item.review||!Array.isArray(item.review.reasons)||!Array.isArray(item.review.options))throw Error('option_review_shape');
   reviewedOptionEvidence[id]=item.review;
   return item.review;
  })();
  pendingOptionReviews.set(id,request);
  try{return await request;}finally{pendingOptionReviews.delete(id);}
 }
 async function showDeferredOptionReview(details){
  const id=details.dataset.reviewQuestion,body=details.querySelector('[data-review-body]');
  if(!body||body.dataset.ready||body.dataset.busy)return;
  const retry=details.querySelector('[data-retry-option-review]');
  retry?.setAttribute('aria-disabled','true');
  body.dataset.busy='1';
  body.textContent='جارٍ تحميل شرح الخيارات…';
  try{
   const review=await loadReviewedOptionEvidence(id);
   if(!details.isConnected)return;
   const question=questionById(id);
   const markup=question&&review?reviewedOptionNotes(question,false,true):'';
   if(markup)body.innerHTML=markup;
   else body.textContent='شرح الخيارات غير متاح لهذا السؤال. يمكنك مراجعة تفسير الإجابة المعروض مع السؤال.';
   body.dataset.ready='1';
   if(retry && document.activeElement===retry)details.querySelector('summary').focus({preventScroll:true});
   retry?.remove();
  }catch{
   if(!details.isConnected)return;
   body.textContent='تعذّر تحميل شرح الخيارات.';
   if(!retry){
    const button=document.createElement('button');
    button.type='button';button.className='text-button';
    button.dataset.retryOptionReview='';button.textContent='أعد المحاولة';
    details.append(button);
   }
  }finally{retry?.removeAttribute('aria-disabled');delete body.dataset.busy;}
 }
 document.addEventListener('toggle',event=>{
  const el=event.target;
  if(el.open&&el.matches?.('details[data-review-question]'))showDeferredOptionReview(el);
 },true);
 document.addEventListener('click',event=>{
  const retry=event.target.closest?.('[data-retry-option-review]');
  if(retry)showDeferredOptionReview(retry.closest('details[data-review-question]'));
 });
`;

export function patchReviewedDistractors(source){
 let code=source;
 const replace=(before,after)=>{
  if(code.split(before).length!==2)throw Error('reviewed_distractors_boundary_changed');
  code=code.replace(before,()=>after);
 };
 const render=' function renderQuestion(){';
 replace(render,' const reviewedOptionEvidence='+JSON.stringify(immediateReviews)+';\n'+reviewedOptionRuntime+render);
 const navigation='\n  <div class="session-navigation">';
 replace(navigation,'\n  ${feedback?reviewedOptionNotes(q,true):\'\'}'+navigation);
 const result='<p>${numberSpan(q.explanation)}</p><button class="text-button" data-coach-question=';
 replace(result,'<p>${numberSpan(q.explanation)}</p>${reviewedOptionNotes(q,true)}<button class="text-button" data-coach-question=');
 return code;
}
