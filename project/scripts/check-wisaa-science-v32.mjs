import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gradeResponse} from '../cloudflare/published81/wisaa/grading-engine.mjs';
import {validateQuestionItem} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';
import {buildMultiFormAssessment} from '../cloudflare/published81/wisaa/content-engine.mjs';
import {stripQuestionForStudent} from '../cloudflare/published81/wisaa/wisaa-assessments.mjs';
import {analyzeFormsWorkbook} from '../cloudflare/published81/wisaa/wisaa-imports.mjs';
import {buildZipStored} from '../cloudflare/published81/wisaa/zip.mjs';
const questions=JSON.parse(readFileSync(new URL('../../review/science-access-v31a/Wisaa-Science-Fixture-V31a.json',import.meta.url),'utf8'));
const expected=[1,2,3,0,2,1,0,3,0,1].map(n=>'opt_'+(n+1));
const result={normalizedChoices:0,picturePermutations:0,forms:0,studentImages:0,scores:0,blankChecks:0,workbooks:0};
const allOrders=a=>a.length===1?[a]:a.flatMap((x,i)=>allOrders(a.filter((_,j)=>i!==j)).map(b=>[x,...b]));
for(const strict of [true,false]){
  for(const [i,q] of questions.entries()){
    const checked=validateQuestionItem(q,{},{strict});
    assert.ok(checked.valid);
    const item=checked.normalized;
    assert.equal(item.correctOptionId,expected[i]);
    for(const o of item.options){
      assert.equal(gradeResponse(item,o.id).earnedPoints,Number(o.id===expected[i]));
      result.normalizedChoices++;
    }
  }
  for(const order of allOrders(questions[1].options)){
    const raw={...questions[1],options:order,o:order,c:order.findIndex(o=>o.id==='opt_3')};
    let item=validateQuestionItem(raw,{},{strict}).normalized;
    item=validateQuestionItem(item,{},{strict}).normalized;
    assert.equal(item.answerKey,'opt_3');
    for(const o of order){
      assert.equal(gradeResponse(item,o.id).earnedPoints,Number(o.id==='opt_3'));
      result.picturePermutations++;
    }
  }
}
const normalized=questions.map(q=>validateQuestionItem(q,{},{strict:true}).normalized);
const {forms}=buildMultiFormAssessment({seed:311,totalQuestions:10},normalized,12);
assert.equal(forms.length,12);
const wrong=[{}, {q2:1,q5:1}, Object.fromEntries(questions.map(q=>[q.id,1]))];
for(const q of questions)for(let n=1;n<=3;n++)wrong.push({[q.id]:n});
for(const f of forms){
  assert.equal(f.items.length,10);
  result.forms++;
  for(const item of f.items){
    const src=questions.find(q=>q.id===item.questionId);
    const student=stripQuestionForStudent(item);
    for(const field of ['answerKey','correctOptionId','correctIndex','c','explanation','correctOptionText'])assert.ok(!(field in student));
    if(src.media){
      assert.equal(student.media.src,src.media.src);
      assert.equal(student.media.alt,src.media.alt);
      result.studentImages++;
    }
    if(item.questionId==='q2'){
      for(const o of student.options){
        const original=src.options.find(a=>a.id===o.id);
        assert.equal(o.media.src,original.media.src);
        assert.equal(o.media.alt,original.media.alt);
        result.studentImages++;
      }
      for(const empty of ['',' ', '  ','\t','\u00a0','\u2002',null,undefined]){
        assert.equal(gradeResponse(item,empty).status,'omitted');
        assert.equal(gradeResponse(item,empty).earnedPoints,0);
        result.blankChecks++;
      }
    }
  }
  for(const errors of wrong){
    let actual=0;
    for(const item of f.items){
      const index=questions.findIndex(q=>q.id===item.questionId);
      const id='opt_'+((questions[index].c+(errors[item.questionId]||0))%4+1);
      actual+=gradeResponse(item,id).earnedPoints;
    }
    assert.equal(actual,10-Object.keys(errors).length);
    result.scores++;
  }
}
assert.equal(result.studentImages,60);
const roster=[{studentId:'ext:1',name:'ريم',className:'أ'},{studentId:'ext:2',name:'هند',className:'ب'}];
async function workbook({cls='أ',previousResponseIds=[],id='١',id2='2',date=46382.45,date1904=false,header='إجمالي النقاط',previousLatestTimestamp,grade='٨',reverse=false,studentId='١'}={}){
  const head=['ID','اسم الطالب','الصف',header,'وقت الإكمال','رقم الطالب'];
  const data=[[id,'ريم',cls,grade,date,studentId],[id2,'هند','ب','10',date,'2']];
  const rows=[head,...(reverse?data.reverse():data)];
  const xml=rows.map((r,i)=>'<row r="'+(i+1)+'">'+r.map((s,j)=>'<c r="'+'ABCDEF'[j]+(i+1)+'" '+(typeof s==='number'?'><v>'+s+'</v>':'t="inlineStr"><is><t>'+s+'</t></is>')+'</c>').join('')+'</row>').join('');
  const bytes=buildZipStored([
    {name:'xl/workbook.xml',content:'<workbook><workbookPr date1904="'+Number(date1904)+'"/><sheets><sheet name="Results" sheetId="1" r:id="rId1"/></sheets></workbook>'},
    {name:'xl/_rels/workbook.xml.rels',content:'<Relationships><Relationship Id="rId1" Type="x/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'},
    {name:'xl/worksheets/sheet1.xml',content:'<worksheet><sheetData>'+xml+'</sheetData></worksheet>'}
  ]);
  result.workbooks++;
  return analyzeFormsWorkbook(bytes,roster,{maxScore:10,gradingConfirmed:true,previousResponseIds,previousLatestTimestamp});
}
for(const header of ['إجمالي النقاط','مجموع النقاط','الدرجة','Total points','اجمالي النقاط']){
  for(const reverse of [true,false]){
    const w=await workbook({header,reverse});
    assert.equal(w.canPersist,true);
    const a=w.analysis.gradedItems.find(x=>x.studentId==='ext:1');
    assert.equal(a.className,'أ');assert.equal(a.percent,80);
    assert.equal(w.analysis.gradedItems.find(x=>x.studentId==='ext:2').percent,100);
  }
}
for(const [options,why] of [
  [{cls:'ب'},'identity_conflict'],[{studentId:'٢'},'identity_conflict'],
  [{id:'١',id2:'1'},'duplicate_replay'],[{id:'۱',id2:'١'},'duplicate_replay'],
  [{previousResponseIds:['1']},'duplicate_replay'],[{id:'1',previousResponseIds:['١']},'duplicate_replay'],
  [{id:''},'missing_response_id'],
  [{date:45000,previousLatestTimestamp:'2025-01-01'},'older_timestamp_file'],
  [{date:43538,date1904:true,previousLatestTimestamp:'2025-01-01'},'older_timestamp_file']
]){
  const w=await workbook(options);assert.equal(w.canPersist,false);
  assert.ok(w.needsReview.some(n=>n.reason===why),why);
}
for(const date1904 of [false,true]){
  const w=await workbook({date:46382.45-(date1904?1462:0),date1904,previousLatestTimestamp:'2025-01-01'});
  assert.equal(w.canPersist,true);
  assert.equal(w.latestTimestamp,Math.round((46382.45-25569)*86400000));
}
assert.equal((await workbook({grade:'١١'})).canPersist,false);
console.log(JSON.stringify(result));
