// Reproduce with node scripts/check-wisaa-forms-roundtrip-v21.mjs.
// Synthetic provider payloads only. No remote service, user data or database.
import assert from 'node:assert/strict';
import {buildFormsInterchangePackage,detectFormsMapDrift} from '../cloudflare/published81/wisaa/wisaa-forms-bridge.mjs';
import {buildPrivateGoogleDraft} from '../cloudflare/published81/wisaa/google-draft.mjs';
import {gradeResponse} from '../cloudflare/published81/wisaa/grading-engine.mjs';
import {analyzeFormsWorkbook} from '../cloudflare/published81/wisaa/wisaa-imports.mjs';
import {buildZipStored, readZip} from '../cloudflare/published81/wisaa/zip.mjs';

const questions=[
  {id:'q1',stem:'ما حاصل ٣ × ٤؟',type:'mcq',options:['٩','١٢','١٥'],answerKey:'١٢',points:3},
  {id:'q2',stem:'مجموع زاويتي المثلث الحادتين في مثلث قائم يساوي ٩٠ درجة.',type:'true_false',options:['خطأ','صواب'],answerKey:'صواب',points:2},
  {id:'q3',stem:'ما نصف ١٨؟',type:'mcq',options:['٨','٩','٦'],answerKey:'٩',points:5}
];
const req={questions,title:'تجربة وساع الخاصة',formCode:'أ',includeKey:true};
const {manifest,docxBytes,questionMap}=buildFormsInterchangePackage(questions,req);
const xml=new TextDecoder().decode((await readZip(docxBytes)).get('word/document.xml'));
const rendered=xml.replace(/<[^>]+>/g,"");
for(const q of questions)for(const s of [q.stem,...q.options])assert.ok(rendered.includes(s));
assert.equal(manifest.pointsImpact.autoReweighted,false);
const draft=buildPrivateGoogleDraft(manifest,req);
assert.equal(draft.points,10);
assert.equal(draft.liveVerified,false);
const headers=questions.map(q=>q.stem);
const observations={importedOptions:{},importedAnswerKeys:{},importedPoints:{}};
for(const r of questionMap) {
  observations.importedOptions[r.questionId]=r.options;
  observations.importedAnswerKeys[r.questionId]=r.answerKeyText;
  observations.importedPoints[r.questionId]=r.points;
}
const inspect=()=>detectFormsMapDrift(questionMap,headers,observations);
assert.ok(inspect().safeForAutoSkillAnalysis);
observations.importedPoints.q1++;
assert.equal(inspect().safeForAutoSkillAnalysis,false);
observations.importedPoints.q1--;
observations.importedAnswerKeys.q2='خطأ';
assert.equal(inspect().safeForAutoSkillAnalysis,false);
const roster=['a','b','c'].map(studentId=>({studentId,name:'طالب تجريبي',email:studentId+'@example.test'}));
const scores=[['١٢','خطأ','٩'],['١٢','صواب','٩'],['٩','خطأ','٨']].map(response=>
  questions.reduce((s,q,i)=>s+gradeResponse(q,response[i]).earnedPoints,0));
assert.deepEqual(scores,[8,10,0]);
const rows=roster.map(({studentId,email,name},i)=>[studentId,email,name,scores[i]]);
const csv=['Timestamp,Response ID,Email Address,Name,Score',...rows.map(r=>'2026-01-01T00:00:00Z,'+r.join(',')+'/10')].join('\r\n');
const ns='http://schemas.openxmlformats.org/';
const sheet= [['ID','Email','Name','Total points'],...rows].map((row,i)=>
  '<row r="'+(i+1)+'">'+row.map((val,j)=>'<c r="'+'ABCD'[j]+(i+1)+'" '+(typeof val==='number'?'><v>'+val+'</v>':'t="inlineStr"><is><t>'+val+'</t></is>')+'</c>').join('')+'</row>').join('');
const workbook=sheet=>buildZipStored([
  {name:'[Content_Types].xml',content:'<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'},
  {name:'_rels/.rels',content:'<Relationships xmlns="'+ns+'package/2006/relationships"><Relationship Id="rId1" Type="'+ns+'officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'},
  {name:'xl/workbook.xml',content:'<workbook xmlns="'+ns+'spreadsheetml/2006/main" xmlns:r="'+ns+'officeDocument/2006/relationships"><sheets><sheet name="Results" sheetId="1" r:id="rId1"/></sheets></workbook>'},
  {name:'xl/_rels/workbook.xml.rels',content:'<Relationships xmlns="'+ns+'package/2006/relationships"><Relationship Id="rId1" Type="'+ns+'officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'},
  {name:'xl/worksheets/sheet1.xml',content:'<worksheet xmlns="'+ns+'spreadsheetml/2006/main"><sheetData>'+sheet+'</sheetData></worksheet>'}
]);
const xlsx=workbook(sheet);
const noId=await analyzeFormsWorkbook(workbook(sheet.replace('>ID<','>Ref<')),roster,{maxScore:10,gradingConfirmed:true});
assert.equal(noId.canPersist,false);
assert.equal(noId.analysis.counts.graded,0);
assert.equal(noId.needsReview.filter(x=>x.reason==='missing_response_id').length,3);
for(const [input,provider] of [[csv,'google_forms'],[xlsx,'microsoft_forms']]) {
  const output=await analyzeFormsWorkbook(input,roster,{maxScore:10});
  assert.equal(output.provider,provider);
  assert.equal(output.matched.length,3);
  for(const [i,r] of roster.entries())assert.equal(output.matched.find(x=>x.studentId===r.studentId).score,scores[i]);
  if(input===csv){
    const again=await analyzeFormsWorkbook(input,roster,{maxScore:10,previousResponseIds:output.responseIds});
    assert.equal(again.matched.length,0);
    assert.equal(again.needsReview.filter(x=>x.reason==='duplicate_replay').length,3);
  }
}
console.log(JSON.stringify({localSynthetic:true,liveVerified:false,docx:true,googleDraft:true,scores,returnedBy:['csv','xlsx'],changedKeyBlocked:true,changedPointsBlocked:true,csvReplayBlocked:true}));
