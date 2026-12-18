import {mathFreshItems,mathFreshFigures} from './math-fresh-items.mjs';
import {readingFreshItems,readingFreshFigures} from './reading-fresh-items.mjs';
import {scienceFreshItems,scienceFreshFigures} from './science-fresh-items.mjs';
import {freshItemAnchors} from './fresh-item-anchors.mjs';
import {gapItemAnchors} from './gap-item-anchors.mjs';
import {gapItems as mathPrimaryGaps,gapFigures as mathPrimaryFigures} from './gap-math-primary.mjs';
import {gapItems as mathMiddleGaps,gapFigures as mathMiddleFigures} from './gap-math-middle.mjs';
import {gapItems as sciencePrimaryGaps,gapFigures as sciencePrimaryFigures} from './gap-science-primary.mjs';
import {gapItems as scienceMiddleGaps,gapFigures as scienceMiddleFigures} from './gap-science-middle.mjs';
import {gapItems as readingPrimaryGaps,gapFigures as readingPrimaryFigures} from './gap-reading-primary.mjs';
import {gapItems as readingMiddleGaps,gapFigures as readingMiddleFigures} from './gap-reading-middle.mjs';
export const allFreshItemAnchors={...freshItemAnchors,...gapItemAnchors};
const SOURCE='https://media.etec.gov.sa/media/sszdnh2h/%D9%86%D9%88%D8%A7%D8%AA%D8%AC-%D8%A7%D9%84%D8%AA%D8%B9%D9%84%D9%85-2026.pdf';
const normalize=s=>String(s).normalize('NFKC').replace(/\s+/g,' ').trim();
export function validateFreshQuestion(q){
 const anchor=allFreshItemAnchors[q?.referenceQuestionId];
 if(!q?.id?.startsWith('fresh28-')||!anchor||Object.entries(anchor).some(([k,v])=>q[k]!==v)||q.origin!=='authored-transfer-question'||!q.question?.trim()||!q.explanation?.trim()||q.options?.length!==4||q.options.some(s=>typeof s!=='string'||!s.trim())||!Number.isInteger(q.correct)||q.correct<0||q.correct>3)throw Error('invalid_fresh_question:'+q?.id);
 if(new Set(q.options.map(normalize)).size!==4)throw Error('duplicate_fresh_options:'+q.id);
 if(q.options[q.correct]!==String(q.proof?.expected))throw Error('incorrect_fresh_reviewed_key:'+q.id);
 if(q.reassessment!==false)throw Error('invalid_fresh_transport_lane:'+q.id);
 if(q.reviewedPdf!==false||q.sourcePage!==null||q.provenance?.officialQuestion!==false||q.provenance?.type!=='platform-authored'||q.provenance?.alignment!=='existing-skill')throw Error('invalid_fresh_provenance:'+q.id);
 if(!['knowledge','application','reasoning'].includes(q.cognitiveDemand))throw Error('invalid_fresh_demand:'+q.id);
 if(q.stimulus?.type==='image'&&!freshQuestionFigures['/'+q.stimulus.src])throw Error('missing_fresh_figure:'+q.id);
 return true;
}
export const freshQuestionFigures={...mathFreshFigures,...readingFreshFigures,...scienceFreshFigures,...mathPrimaryFigures,...mathMiddleFigures,...sciencePrimaryFigures,...scienceMiddleFigures,...readingPrimaryFigures,...readingMiddleFigures};
const items=[...mathFreshItems,...readingFreshItems,...scienceFreshItems,...mathPrimaryGaps,...mathMiddleGaps,...sciencePrimaryGaps,...scienceMiddleGaps,...readingPrimaryGaps,...readingMiddleGaps];
export const freshQuestions=items.map((raw,i)=>{
 const anchor=allFreshItemAnchors[raw.referenceQuestionId];if(!anchor)throw Error('unknown_fresh_anchor');
 const answer=raw.options[raw.correct],options=raw.options.filter((_,index)=>index!==raw.correct),correct=i%4;options.splice(correct,0,answer);
 // `reassessment` is the legacy browser transport lane, not a promise of
 // independent exposure. These authored items travel in the practice bank;
 // the server's independent selector separately proves freshness from history.
 const q={...anchor,...raw,options,correct,number:i+1,baseQuestionId:raw.referenceQuestionId,evidenceId:raw.id,skillId:anchor.skillId||'skill-'+raw.referenceQuestionId,origin:'authored-transfer-question',reviewedPdf:false,enrichment:false,reassessment:false,sourcePage:null,passage:null,stimulus:raw.stimulus||null,hint:'اقرأ المعطيات، وحدّد الفكرة المطلوبة، ثم تحقّق من سبب اختيارك.',provenance:{type:'platform-authored',label:'تدريب أصلي بموقف جديد',officialQuestion:false,alignment:'existing-skill',source:SOURCE,outcomeCode:null,referencePage:null,scope:'Selected existing skills; no full-outcome or psychometric-equivalence claim.'}};
 validateFreshQuestion(q);return q;
});
if(new Set(freshQuestions.map(q=>q.id)).size!==freshQuestions.length)throw Error('duplicate_fresh_id');
export const freshActivityUnits=Object.entries(allFreshItemAnchors).map(([id,a])=>({id:'fresh28-unit-'+id,title:'تطبيقات جديدة — '+a.skill,grade:a.grade,subject:a.subject,kind:'bank',questionIds:freshQuestions.filter(q=>q.referenceQuestionId===id).map(q=>q.id),matchIds:[],modes:['quiz','boxes','cards'],passage:null,relatedResources:[a.resource],weeks:[]}));
export const freshQuestionCatalog={questions:freshQuestions,activityUnits:freshActivityUnits,figures:freshQuestionFigures,passages:{}};
