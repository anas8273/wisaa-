import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {evaluateAssessmentReadiness as check,solveMathStem} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';
import {gradeResponse} from '../cloudflare/published81/wisaa/grading-engine.mjs';
import {stripQuestionForStudent} from '../cloudflare/published81/wisaa/wisaa-assessments.mjs';
import {buildExamSheetDocx,buildExamKeyDocx} from '../cloudflare/published81/wisaa/docx-export.mjs';
import {readZip} from '../cloudflare/published81/wisaa/zip.mjs';
const dir=path.resolve(process.argv[2]||path.join(import.meta.dirname,'../../../sprint/keys'));
await fs.mkdir(dir,{recursive:true});
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const q={id:'rectangle',questionVersion:'1',type:'mcq',optionBased:true,stem:'ما مساحة مستطيل طوله ٣ وعرضه ٤؟',options:['١٢ وحدة مربعة','٢٢ وحدة مربعة','٣٠ وحدة مربعة','٦ وحدة مربعة'].map((text,i)=>({id:'opt_'+(i+1),text})),answerKey:'opt_1',correctOptionId:'opt_1',correctIndex:0,explanation:'٣ × ٤ = ١٢',points:2,skillId:'المساحة'};
const ready=q=>check([q],{teacherApproved:true}).exportReady;
assert.ok(ready(q));
function perm(a){return a.length?a.flatMap((x,i)=>perm(a.filter((_,j)=>i!==j)).map(b=>[x,...b])):[[]];}
const permutations=[],findings=[];
const stems=['ما مساحة مستطيل طوله ٥ وعرضه ٦؟','ما مساحة المستطيل إذا كان الطول ٥ والعرض ٦؟','مستطيل عرضه ٦ وطوله ٥، ما مساحته؟','احسب مساحة مستطيل أبعاده ٥ × ٦.','ما مساحة مستطيل طوله 5 وعرضه 6؟'];
for(const options of perm(q.options)){
 const prior={...q,stem:stems[0],questionVersion:'2',options,correctIndex:options.findIndex(o=>o.id===q.answerKey)};
 const stale={...prior,answerKey:'opt_3',correctOptionId:'opt_3',correctIndex:options.findIndex(o=>o.id==='opt_3')};
 const valid={...stale,explanation:'٥ × ٦ = ٣٠'};
 assert.equal(ready(prior),false);
 assert.equal(ready(stale),false);
 assert.equal(ready(valid),true);
 const student=stripQuestionForStudent(valid);
 assert.ok(!('answerKey' in student || 'explanation' in student || 'correctIndex' in student || 'correctOptionId' in student));
 const marks=student.options.map(o=>({id:o.id,...gradeResponse(valid,o.id)}));
 assert.deepEqual(marks.map(m=>m.earnedPoints),options.map(o=>o.text.startsWith('٣٠')?2:0));
 const files={};
 for(const [name,render] of [['student',buildExamSheetDocx],['key',buildExamKeyDocx]]){
  const bytes=await render({title:'مراجعة المساحة',templateOrigin:'تمرين محلي',approvalStatus:'للاختبار فقط',forms:[{code:'A',questions:[valid]}]});
  const xml=new TextDecoder().decode((await readZip(bytes)).get('word/document.xml'));
  const text=xml.replace(/<[^>]*>/g,'').replace(/\s+/g,' ');
  assert.ok(!text.includes(q.explanation));
  if(name==='student'){
   assert.ok(text.includes(valid.stem)&&!text.includes(valid.explanation),text);
   let ix=-1;for(const o of options){const hit=text.indexOf(o.text);assert.ok(hit>ix,text);ix=hit;}
  }else assert.ok(text.includes('س١: '+'أبجد'[valid.correctIndex])&&text.includes('٣٠ وحدة مربعة')&&text.includes(valid.explanation),text);
  if(permutations.length===4){await fs.writeFile(path.join(dir,name+'.docx'),bytes);files[name]={sha256:sha(bytes),text};}
 }
 permutations.push({student,teacher:valid,marks,files});
}
for(const stem of stems){
 const before={...q,stem};
 const after={...before,correctIndex:2,correctOptionId:'opt_3',answerKey:'opt_3',explanation:'٥ × ٦ = ٣٠'};
 const outcome={stem,solver:solveMathStem(stem),oldKeyAccepted:ready(before),newKeyAccepted:ready(after)};
 outcome.ok=!outcome.oldKeyAccepted&&outcome.newKeyAccepted;
 findings.push(outcome);
}
for(const stem of ['ما مساحة مستطيل طوله ٥ م وعرضه ٦ سم؟','احسب محيط مستطيل أبعاده ٥ × ٦.','ما مساحة مستطيل طوله ٥ وعرضه ٦ إذا زاد طوله بمقدار ٢؟'])assert.notEqual(solveMathStem(stem)?.quantity,'area');
const report={id:'V03',head:execFileSync('git',['rev-parse','HEAD'],{cwd:import.meta.dirname,encoding:'utf8'}).trim(),validatorSha:sha(await fs.readFile(path.join(import.meta.dirname,'../cloudflare/published81/wisaa/wisaa-question-validator.mjs'))),method:'Programmatic direct source calls. No browser, external services or live student data.',prior:q,findings,permutations};
await fs.writeFile(path.join(dir,'V03.json'),JSON.stringify(report,null,2));
console.log(permutations.length,findings);
assert.equal(findings.filter(f=>!f.ok).length,0);
