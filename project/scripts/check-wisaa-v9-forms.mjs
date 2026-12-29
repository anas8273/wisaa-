// Regression coverage for link-purpose separation and teacher attestation. No live provider calls.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Miniflare} from 'miniflare';
import {validateFormsTemplateUrl, validateFormsRespondentUrl, saveFormsTemplate, listFormsTemplates} from '../cloudflare/published81/wisaa/wisaa-forms-bridge.mjs';
const mf = new Miniflare({modules:true,script:'export default {fetch(){return new Response("fixture")}}',compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},d1Databases:{DB:'forms-v9'},d1Persist:false,outboundService:async()=>new Response('blocked',{status:503})});
let passed=0;
const check=async(name,fn)=>{await fn();passed++;console.log('PASS '+name)};
try {
const db=await mf.getD1Database('DB');
const sql=await fs.readFile(new URL('../cloudflare/migrations/0013_wisaa_complete.sql',import.meta.url),'utf8');
await db.prepare(sql.match(/CREATE TABLE IF NOT EXISTS wisaa_forms_templates[\s\S]*?\n\);/)[0]).run();
const actor={teacherId:'teacher-forms-v9',scopeId:'teacher:forms-v9',schoolId:null,admin:false};
const ms='https://forms.office.com/Pages/ShareFormPage.aspx?id=TEST_ONLY&sharetoken=TEST_ONLY';
await check('template and respondent URLs remain separate for both providers',()=>{
 assert.equal(validateFormsTemplateUrl(ms).kind,'template');
 assert.equal(validateFormsTemplateUrl(ms.replace('forms.office.com','forms.cloud.microsoft')).provider,'microsoft_forms');
 assert.equal(validateFormsTemplateUrl('https://docs.google.com/forms/d/TEST_ONLY/copy').provider,'google_forms');
 for(const u of ['https://forms.office.com/r/TEST_ONLY','https://forms.office.com/Pages/ResponsePage.aspx?id=TEST_ONLY','https://forms.office.com/Pages/DesignPageV2.aspx?id=TEST_ONLY','https://docs.google.com/forms/d/TEST_ONLY/edit','https://docs.google.com/forms/d/e/TEST_ONLY/viewform','https://forms.gle/TEST_ONLY']) assert.throws(()=>validateFormsTemplateUrl(u),e=>e.code==='template_url_not_duplicate');
 for(const u of ['https://forms.office.com/r/TEST_ONLY','https://forms.cloud.microsoft/Pages/ResponsePage.aspx?id=TEST_ONLY','https://docs.google.com/forms/d/e/TEST_ONLY/viewform','https://forms.gle/TEST_ONLY']) assert.equal(validateFormsRespondentUrl(u).kind,'respondent');
 assert.throws(()=>validateFormsRespondentUrl(ms),e=>e.code==='respondent_url_is_edit_link');
 assert.throws(()=>validateFormsRespondentUrl('https://docs.google.com/forms/d/TEST_ONLY/edit'),e=>e.code==='respondent_url_is_edit_link');
 for(const u of ['http://forms.office.com/r/TEST_ONLY','https://forms.office.com.evil.test/r/TEST_ONLY','https://user:pass@forms.office.com/r/TEST_ONLY','javascript:alert(1)','https://forms.office.com:444/r/TEST_ONLY']) assert.throws(()=>validateFormsTemplateUrl(u),e=>e.code==='invalid_forms_url');
});
const base={title:'قالب اختبار محلي',duplicateUrl:ms,visibility:'private',questionMap:[{header:'سؤال تجريبي',questionId:'q1'}]};
let tpl;
await check('saved link is unverified until an explicit teacher attestation',async()=>{
 tpl=await saveFormsTemplate(db,actor,base);
 assert.equal(tpl.liveVerified,false);assert.equal(tpl.teacherVerified,false);assert.equal(tpl.lastVerifiedAt,null);
 await assert.rejects(()=>saveFormsTemplate(db,actor,{...base,id:tpl.id,linkStatus:'verified'}),e=>e.code==='verification_attestation_required');
});
await check('teacher attestation never becomes automated/live verification',async()=>{
 const time=Date.now();tpl=await saveFormsTemplate(db,actor,{...base,id:tpl.id,linkStatus:'verified',verificationMethod:'teacher_attestation',lastVerifiedAt:time+86400000},time);
 assert.equal(tpl.teacherVerified,true);assert.equal(tpl.liveVerified,false);assert.equal(tpl.externalVerificationStatus,'teacher_attested');assert.equal(tpl.lastVerifiedAt,time);
 tpl=await saveFormsTemplate(db,actor,{...base,id:tpl.id,title:'قالب معدّل'});
 assert.equal(tpl.teacherVerified,false);assert.equal(tpl.linkStatus,'unverified');
});
await check('null or legacy timestamps cannot assert verification',async()=>{
 await db.prepare('UPDATE wisaa_forms_templates SET question_map_json=? WHERE id=?').bind(JSON.stringify({__meta:{linkStatus:'verified',lastVerifiedAt:null,verificationMethod:'teacher_attestation'},items:base.questionMap}),tpl.id).run();
 const list=await listFormsTemplates(db,actor);const row=list.find(t=>t.id===tpl.id);assert.equal(row.teacherVerified,false);assert.equal(row.liveVerified,false);assert.equal(row.lastVerifiedAt,null);
});
await check('200 map entries preserved; 201 rejected by the shared V10 contract, no student data or foreign ownership',async()=>{
 const questionMap=Array.from({length:200},(_,i)=>({header:'س '+i,questionId:'q'+i}));
 const saved=await saveFormsTemplate(db,actor,{...base,questionMap});assert.equal(saved.questionMap.length,200);assert.equal(saved.questionMap.at(-1).questionId,'q199');
 await assert.rejects(()=>saveFormsTemplate(db,actor,{...base,questionMap:Array(201).fill({header:'س'})}),e=>e.code==='question_map_too_large');
 await assert.rejects(()=>saveFormsTemplate(db,actor,{...base,questionMap:[{header:'س',studentName:'private'}]}),e=>e.code==='student_data_forbidden');
 await assert.rejects(()=>saveFormsTemplate(db,{...actor,teacherId:'other'}, {...base,id:saved.id}),e=>e.code==='not_template_owner');
});
console.log(JSON.stringify({suite:'wisaa-v9-forms',passed,liveProviderCalls:0}));
} finally {await mf.dispose();}
