import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {assessBlueprintCompliance} from '../cloudflare/published81/wisaa/question-plan.mjs';
import {blueprintCompliance} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
const out=path.resolve(process.argv[2]||path.join(import.meta.dirname,'../../evidence/blueprint-compliance.json'));
const rows=[{unitId:'u1',title:'وحدة اصطناعية أ',learningOutcomeId:'o1',questions:2,marks:4,remember:1,understand:1,apply:0,analyze:0},{unitId:'u2',title:'وحدة اصطناعية ب',learningOutcomeId:'o2',questions:2,marks:4,remember:0,understand:0,apply:1,analyze:1}];
const spec={requestedCount:4,totalPoints:8,blueprint:{unitQuotas:rows,typeQuotas:{mcq:4}}};
const qs=['remember','understand','apply','analyze'].map((level,i)=>({id:'q'+i,type:'mcq',points:2,unitId:i<2?'u1':'u2',bloomLevel:level,learningOutcomeId:i<2?'o1':'o2'}));
const checks=[];
async function check(name,fn){try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:String(error.stack||error)});}}
await check('Exact declared metadata has per-unit and per-level counts and points without semantic certification',()=>{
 const r=assessBlueprintCompliance(spec,qs);assert.equal(r.metadataMatches,true);assert.equal(r.automaticMatchVerified,false);assert.equal(r.semanticMatchVerified,false);assert.equal(r.unitRows[0].actualCount,2);assert.equal(r.unitRows[0].actualPoints,4);assert.equal(r.unitRows[1].cells[3].actualPoints,2);assert.equal(r.unitRows[1].cells[3].countDelta,0);assert.equal(r.unitRows[1].cells[3].pointsDelta,null);assert.equal(r.unitRows[1].cells[3].pointsExpectation,'not_specified_by_blueprint');
});
await check('Human acknowledgement never erases missing unit, cognitive, outcome or semantic evidence',()=>{
 const missing=qs.map(({unitId,bloomLevel,learningOutcomeId,...q})=>q),a=assessBlueprintCompliance(spec,missing),b=assessBlueprintCompliance(spec,missing,true);
 assert.equal(b.teacherReviewed,true);assert.deepEqual(a.unverifiedDimensions,b.unverifiedDimensions);for(const dim of ['unit_distribution','unit_marks','cognitive_distribution','learning_outcomes','semantic_curriculum_alignment'])assert.ok(b.unverifiedDimensions.includes(dim));assert.equal(b.metadataMatches,false);
});
await check('Equal grand totals cannot hide the wrong unit distribution or its grades',()=>{
 const r=assessBlueprintCompliance(spec,qs.map(q=>({...q,unitId:'u1'})),true);assert.equal(r.countMatched,true);assert.equal(r.totalPointsMatched,true);assert.equal(r.teacherReviewed,false);assert.ok(r.mismatchedDimensions.includes('unit_distribution'));assert.ok(r.mismatchedDimensions.includes('unit_marks'));assert.equal(r.unitRows[0].countDelta,2);assert.equal(r.unitRows[1].pointsDelta,-4);
});
await check('Cognitive distribution is compared inside every unit, not only over the whole paper',()=>{
 const r=assessBlueprintCompliance(spec,qs.map((q,i)=>({...q,bloomLevel:qs[(i+2)%4].bloomLevel})),true);assert.equal(r.countMatched,true);assert.ok(r.mismatchedDimensions.includes('cognitive_distribution'));assert.equal(r.teacherReviewed,false);
});
await check('Unit marks retain hundredth precision and detect unequal allocation at the same total',()=>{
 const changed=qs.map((q,i)=>({...q,points:i===0?2.25:i===2?1.75:2})),r=assessBlueprintCompliance(spec,changed,true);assert.equal(r.actualPoints,8);assert.equal(r.unitRows[0].pointsDelta,.25);assert.equal(r.unitRows[1].pointsDelta,-.25);assert.equal(r.teacherReviewed,false);
});
await check('Out-of-scope IDs and wrong learning outcomes remain visible after acknowledgement',()=>{
 const r=assessBlueprintCompliance(spec,qs.map((q,i)=>i===0?{...q,unitId:'outside'}:i===3?{...q,learningOutcomeId:'other'}:q),true);assert.deepEqual(r.outOfScopeQuestionIds,['q0']);assert.ok(r.mismatchedDimensions.includes('learning_outcomes'));assert.equal(r.teacherReviewed,false);
});
await check('Missing reference IDs are not fabricated from matching titles or item metadata',()=>{
 const r=assessBlueprintCompliance({...spec,blueprint:{...spec.blueprint,unitQuotas:rows.map(({unitId,learningOutcomeId,...r})=>r)}},qs,true);assert.equal(r.missing.unitReference,2);assert.equal(r.missing.learningOutcomeReference,2);assert.equal(r.metadataMatches,false);assert.ok(r.unverifiedDimensions.includes('learning_outcomes'));
});
await check('Browser-shared and server workflow contracts give identical results and preserve inputs',()=>{
 const before=JSON.stringify({spec,qs});assert.deepEqual(blueprintCompliance(spec,qs,true),assessBlueprintCompliance(spec,qs,true));assert.equal(JSON.stringify({spec,qs}),before);assert.equal(assessBlueprintCompliance({},qs),null);
});
const report={scope:'Synthetic metadata comparison; no empirical cognitive calibration or official curriculum endorsement',passed:checks.filter(c=>c.passed).length,total:checks.length,checks};
await fs.mkdir(path.dirname(out),{recursive:true});await fs.writeFile(out,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));if(report.passed!==report.total)process.exitCode=1;
