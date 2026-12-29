import assert from 'node:assert/strict';
import {Miniflare} from 'miniflare';
import {wisaaPlatformStatements,wisaaCompleteStatements,wisaaLifecycleStatements,wisaaCurrentStatements} from './generate-review81-schema.mjs';
const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("local")}}',compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},d1Databases:{DB:'difficulty'},d1Persist:false,outboundService:async()=>new Response('blocked',{status:503})});
try {
const db=await mf.getD1Database('DB');
for(const group of [wisaaPlatformStatements,wisaaCompleteStatements,wisaaLifecycleStatements,wisaaCurrentStatements])for(const sql of await group())await db.prepare(sql).run();
for(const version of ['changed']){
 const {parseExternalAiResponse,validateQuestionRecord}=await import('../cloudflare/published81/wisaa/content-engine.mjs');
 const {checkQuestionPlan,buildQuestionPlan}=await import('../cloudflare/published81/wisaa/question-plan.mjs');
 const {compareExamVariants}=await import('../cloudflare/published81/wisaa/wisaa-workflow.mjs');
 const {validateQuestionItem}=await import('../cloudflare/published81/wisaa/wisaa-question-validator.mjs');
 const {saveBankQuestion,listBankQuestions,createSavedAssessment}=await import('../cloudflare/published81/wisaa/wisaa-assessments.mjs');
 const actor={scopeId:version,teacherId:version,role:'teacher'};
 const q={id:'q1',type:'mcq',stem:'ما ناتج ٥ + ٥؟',points:2,options:[{id:'a',text:'١٠'},{id:'b',text:'١٢'}],answerKey:'a'};
 const src=parseExternalAiResponse(JSON.stringify([q,{...q,id:'q2',stem:'ما ناتج ٤ + ٦؟',difficulty:'medium'}]));
 assert.equal(src.items.length,2);
 const plan=buildQuestionPlan({count:4,types:['mcq'],difficulty:'medium'});
 const match=checkQuestionPlan(Array(4).fill(src.items[0]),plan);
 for(const item of src.items)await saveBankQuestion(db,actor,item);
 const bank=await listBankQuestions(db,actor);
 const medium=await listBankQuestions(db,actor,{difficulty:'medium'});
 const saved=await createSavedAssessment(db,actor,{status:'draft',title:'اختبار',teacherApproved:true,formCount:1,questions:src.items},Date.now());
 const row=await db.prepare('select forms_json from wisaa_saved_assessments where id=?').bind(saved.id).first();
 const stored=JSON.parse(row.forms_json).forms[0];
 const out={version,parsed:src.items.map(q=>q.difficulty),bank:bank.map(q=>q.difficulty),filterMedium:medium.length,assessment:(stored.items||stored.questions||stored.sections?.[0]?.questions||[]).map(q=>q.difficulty),counts:match.actualDifficulties,match:match.complete};
 console.log(out);
 if(version==='changed'){
 assert.equal(out.filterMedium,1);
 assert.equal(out.parsed[0],null);
 assert.equal(out.match,false);
 assert.equal(out.counts.unknown,4);
 assert.equal(validateQuestionRecord({...q,difficulty:'unknown'}).valid,false);
 assert.equal(validateQuestionItem(q,{difficulty:'medium',types:['mcq']},{strict:true}).valid,false);
 assert.equal(validateQuestionItem(q,{},{strict:false}).normalized.difficulty,null);
 assert.equal(compareExamVariants({questions:[q]},{questions:[{...q,id:'q3',stem:'كم يبلغ عدد القارات؟'}]}).equivalent,false);
 assert.deepEqual(out.assessment,[null,'medium']);
 }
}
}finally{await mf.dispose();}
