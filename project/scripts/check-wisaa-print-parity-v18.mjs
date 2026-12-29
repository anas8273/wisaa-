#!/usr/bin/env node
// DOM and DOCX parity. Synthetic heights here only exercise the pagination
// decisions. Run Chromium and a native DOCX reader separately to check fonts.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {buildExamSheetDocx,buildExamKeyDocx,extractDocxXmlEntries,normalizeSaudiPrintOpts,docxParagraph} from '../cloudflare/published81/wisaa/docx-export.mjs';

const read = path => readFile(new URL(path,import.meta.url),'utf8');
const source = file => read('../cloudflare/published81/wisaa/'+file);
const fixture = await read('check-wisaa-paper-v10.mjs');
const begin=fixture.indexOf('class Node {'), end=fixture.indexOf('function environment(',begin);
assert.ok(begin>=0 && end>begin);
const Node=vm.runInNewContext(fixture.slice(begin,end)+'\nNode;');
const document={createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t),createTextNode:t=>new Node('#text',String(t)),createDocumentFragment:()=>new Node('#fragment'),getElementById:()=>null,fonts:{ready:Promise.resolve()},body:new Node('body'),head:new Node('head'),title:'Local test',readyState:'complete',addEventListener(){}};
const window={},ctx=vm.createContext({window,document,URL,URLSearchParams,TextEncoder,Uint8Array,Map,WeakMap,location:{search:'',href:'https://local.example/create'},setTimeout});
for(const file of ['create-paper.js','visual-assets/wisaa-create-pdf.js'])vm.runInContext(await source(file),ctx);
const api=window.WisaaPaper;
const items=[
  {id:'powers',type:'mcq',stem:'احسب 2^3 × 5 + 1.',points:2,options:['40','41','80','81'],correctIndex:1},
  {id:'fractions',type:'mcq',stem:'اختر ما يكافئ 0.75.',points:2,options:['4/5','3/4','1/4','1/2'],correctIndex:1},
];
const opts=normalizeSaudiPrintOpts({header:'saudi',headerLayout:'school',scoreTableMode:'total',student:true,coverMode:'inline',headerLanguage:'ar',font:'naskh',ministry:false,subject:'الرياضيات',grade:'السادس الابتدائي',year:'1448/1449 هـ',term:'الفصل الدراسي الأول',duration:'45 دقيقة',digits:'ar',total:4,forms:1});
const sheet={modelId:'exam_4321_cv_11223344',formLabel:'أ',title:'اختبار الرياضيات',items};
const doc=(questions,key=false)=>extractDocxXmlEntries((key?buildExamKeyDocx:buildExamSheetDocx)({title:sheet.title,modelId:sheet.modelId,opts,forms:[{label:'أ',questions}]}))['word/document.xml'];
const asText=xml=>xml.replace(/<[^>]+>/g,'').replace(/[\u200e\u200f]/g,'');
const before=JSON.stringify({items,opts});
const student=api.render(sheet,opts), key=api.renderKey(sheet,opts), xml=doc(items), keyXml=doc(items,true);
for (const text of [student.textContent,asText(xml),key.textContent,asText(keyXml)]) {
  assert.ok(!text.includes('وزارة التعليم') && !text.includes('exam_'));
  assert.ok(text.includes('W-4321-11223344'));
  let last=-1;
  for(const token of ['المادة','الصف','الفصل','العام الدراسي','الزمن','اختبار الرياضيات','الصفحات']) {
    const index=text.indexOf(token,last+1);
    assert.ok(index>last,'missing or misplaced '+token);
    last=index;
  }
}
for (const text of [student.textContent,asText(xml)]) {
  assert.match(text,/اسم الطالب.*الشعبة.*رقم الجلوس.*الدرجة/s);
  assert.ok(!text.includes('الفصل / الشعبة') && !text.includes('للمعلم فقط'));
}
for (const text of [key.textContent,asText(keyXml)]) {
  assert.ok(text.includes('٤١'),text);
  assert.ok(text.indexOf('للمعلم فقط')<text.indexOf('الصفحات'));
}
assert.equal(student.querySelectorAll('.cp-sh-logo').length,0);
assert.equal(student.querySelectorAll('sup').length,1);
assert.equal(student.querySelector('sup').textContent,'٣');
assert.equal(student.querySelectorAll('.w-frac').length,4);
assert.equal((xml.match(/<m:f>/g)||[]).length,4);
assert.equal((xml.match(/<m:sSup>/g)||[]).length,1);
assert.match(xml,/<m:sup>[\s\S]*?>٣<\/m:t>/);
assert.equal((keyXml.match(/<m:f>/g)||[]).length,1);
for(const text of ['=SUM(A1:A4)','https://local.example/2^3','id_2^3','1448/1449','2^3^2']) {
  assert.ok(!docxParagraph(text).includes('<m:sSup>'));
}
assert.equal(before,JSON.stringify({items,opts}));
console.log('PASS school head, student and key separation, short identity, editable math and Arabic digits');

const passage=Array.from({length:40},(_,i)=>'جملة رقم '+i+' في الفقرة التجريبية لفحص ترتيب النص.').join(' ');
const reading={id:'read',type:'reading_comprehension',passage,stem:'اقرأ النص ثم أجب.',points:4,subQuestions:Array.from({length:8},(_,i)=>({id:'q'+i,type:'short_answer',stem:'اشرح الفكرة '+i,points:.5,answerLines:2,answerKey:'إجابة داخلية'}))};
const original=api.render({...sheet,items:[reading]},opts),holder=new Node('div');
const originalText=original.querySelector('.cp-passage').textContent;
const wordReading=doc([reading]);
const content=asText(wordReading);
assert.ok(content.includes(originalText) && content.indexOf(reading.stem)<content.indexOf(originalText));
assert.ok(!content.includes('إجابة داخلية'));
for(const q of original.querySelectorAll('.cp-subq'))q.fixedHeight=195;
original.querySelector('.cp-q-head').fixedHeight=50;
holder.appendChild(original);
const result=await window.WisaaPrintPages.paginatePreview(holder);
assert.ok(result.pages>=3);
assert.equal(holder.querySelectorAll('[data-qid]').length,1);
assert.equal(holder.querySelectorAll('.cp-question-follow').length,result.pages-1);
assert.equal(holder.querySelectorAll('.cp-subq').length,8);
assert.equal(holder.querySelectorAll('.cp-line').length,16);
assert.equal(holder.querySelectorAll('.cp-sec-max').length,1);
assert.equal(holder.querySelectorAll('.cp-document-id').length,1);
assert.equal(holder.querySelectorAll('.cp-passage-p').map(p=>p.textContent).join(''),originalText);
assert.ok(!holder.textContent.includes('إجابة داخلية'));
console.log('PASS multi-page reading, passage order, unique child questions, continuation and closing');
// Unicode powers should use the same editable equation and selected digits
// as caret notation. This section intentionally has compact single-line items.
const testItems=Array.from({length:10},(_,i)=>({id:'short'+i,type:'mcq',stem:'ما قيمة العدد '+(i+1)+' مرفوعًا للقوة الرابعة؟',points:2,options:[(i+1)+'⁴','١٧','١٩','٢١'],correctIndex:0}));
const splitDoc=doc(testItems);
assert.equal((splitDoc.match(/<m:sSup>/g)||[]).length,10);
assert.equal((splitDoc.match(/<w:pageBreakBefore\/>/g)||[]).length,1);
assert.equal((splitDoc.split('<w:pageBreakBefore/>')[0].match(/<m:sSup>/g)||[]).length,4);
assert.ok(!doc(testItems.slice(0,4)).includes('<w:pageBreakBefore/>'));
assert.ok(!doc(testItems.map(q=>({...q,stem:'فقرة '.repeat(30)}))).includes('<w:pageBreakBefore/>'));
const statements=Array.from({length:5},(_,i)=>({id:'tf'+i,type:'true_false',stem:'العدد '+(2*i+2)+' من الأعداد الزوجية.',options:['صواب','خطأ'],points:2,correctIndex:0}));
const combined=[...testItems.slice(0,5),...statements];
const mixedXml=doc(combined);
assert.equal((mixedXml.match(/<w:pageBreakBefore\/>/g)||[]).length,1);
assert.equal((mixedXml.split('<w:pageBreakBefore/>')[0].match(/<m:sSup>/g)||[]).length,3);
assert.ok(!doc([...testItems.slice(0,5),...statements.map(q=>({...q,stem:'عبارة '.repeat(30)}))]).includes('<w:pageBreakBefore/>'));
console.log('PASS short mixed table across both sides; long statements retain natural flow');
