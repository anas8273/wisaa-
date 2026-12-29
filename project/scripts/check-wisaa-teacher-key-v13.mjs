#!/usr/bin/env node
// Focused HTML teacher-key regressions. Source DOM only; actual PDF acceptance
// is performed from the UI download, separately from these semantic checks.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';

const project=path.resolve(import.meta.dirname,'..');
const output=path.resolve(process.argv[2]||path.join(project,'../evidence/implementation-v13/html-teacher-key/regression'));
await fs.mkdir(output,{recursive:true});
const source=await fs.readFile(path.join(project,'cloudflare/published81/wisaa/create-paper.js'),'utf8');
const harness=await fs.readFile(path.join(project,'scripts/check-wisaa-paper-v10.mjs'),'utf8');
const start=harness.indexOf('class Node {'),end=harness.indexOf('function environment(');
assert.ok(start>=0&&end>start);
const nodeContext=vm.createContext({});
vm.runInContext(harness.slice(start,end)+';globalThis.FixtureNode=Node;',nodeContext);
const Node=nodeContext.FixtureNode;
const document={createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t),createTextNode:t=>new Node('#text',String(t)),createDocumentFragment:()=>new Node('#fragment'),getElementById:()=>null,fonts:{ready:Promise.resolve()},body:new Node('body'),head:new Node('head'),title:'Teacher key regression',readyState:'complete',addEventListener(){}};
const window={};
vm.runInContext(source,vm.createContext({window,document,URL,URLSearchParams,TextEncoder,Uint8Array,Map,WeakMap,setTimeout,location:{search:'',href:'https://local.example/create'}}));
const P=window.WisaaPaper;
const opts={header:'saudi',headerLayout:'school',font:'naskh',digits:'ar',color:'bw',includeSpecTable:true,showExplain:false};
const questions=[
  {id:'matching',type:'matching',stem:'زاوج بين القيم.',points:4,items:[{id:'a',text:'النصف'},{id:'b',text:'الربع'}],targets:[{id:'x',text:'خمسون بالمئة'},{id:'y',text:'خمسة وعشرون بالمئة'}],answerKey:{a:'x',b:'y'}},
  {id:'essay',type:'essay',stem:'علّل المقارنة.',points:4,modelAnswer:'نحاذي المنازل العشرية ثم نقارن الأعداد حتى نهاية الإجابة الكاملة.',rubric:[{name:'توضيح المحاذاة',max:2},{name:'المقارنة الصحيحة',max:2}]},
  {id:'reading',type:'reading_comprehension',stem:'اقرأ ثم أجب.',points:4,passage:'نص قصير.',subQuestions:[{id:'r1',type:'short_answer',answerKey:'٤٠',points:2},{id:'r2',type:'short_answer',answerKey:'١٠',points:2}]},
  {id:'numeric',type:'numeric',stem:'أوجد طول الجزء.',answerKey:'0.8',unit:'متر',points:2},
  {id:'fraction',type:'numeric',stem:'أوجد الكسر.',answerKey:'1/2',points:2},
  {id:'choice',type:'mcq',stem:'اختر القيمة.',options:['أول','ثان'],correctIndex:1,answerKey:'ثان',points:2},
  {id:'tf',type:'true_false',stem:'عبارة صحيحة.',answerKey:true,points:2},
];
const render=(items=questions,more={},sheetMore={})=>P.renderKey({title:'فحص مفتاح المعلم',items,modelId:'exam_teacher_key_regression',formLabel:'أ',...sheetMore},{...opts,...more});
const checks=[];
function check(id,name,fn){try{fn();checks.push({id,name,status:'pass'});console.log('PASS '+id+' '+name);}catch(error){checks.push({id,name,status:'fail',error:String(error.stack||error)});console.error('FAIL '+id+' '+error.message);}}

check('TEACHER-KEY-V13-01','Quick strip uses complete type labels while detailed answers remain complete',()=>{
  const key=render(),strip=key.querySelector('.cp-key-strip').children.map(n=>n.textContent);
  assert.equal(strip[0],'س١: مزاوجة');assert.equal(strip[1],'س٢: مقالي');assert.equal(strip[2],'س٣: فهم');
  assert.equal(strip[3],'س٤: ٠٫٨ متر');assert.equal(strip[4],'س٥: ١/٢');assert.equal(strip[5],'س٦: ب');assert.equal(strip[6],'س٧: ✓');
  const rows=key.querySelector('.cp-key-table').tBodies[0].rows;
  for(const text of ['النصف','الربع','خمسون بالمئة','خمسة وعشرون بالمئة'])assert.ok(rows[0].textContent.includes(text));
  assert.ok(rows[1].textContent.includes(questions[1].modelAnswer));
  assert.ok(rows[1].textContent.includes('توضيح المحاذاة')&&rows[1].textContent.includes('المقارنة الصحيحة'));
  assert.equal((rows[2].textContent.match(/درجتان/g)||[]).length,2);
});

check('TEACHER-KEY-V13-02','English quick labels and Arabic composite mark grammar are preserved',()=>{
  const strip=render(questions,{headerLanguage:'en',digits:'en'},{subjectLabel:'English'}).querySelector('.cp-key-strip').children.map(n=>n.textContent);
  assert.deepEqual(Array.from(strip.slice(0,3)),['Q1: Match','Q2: Rubric','Q3: Comp']);
  const composite={type:'reading_comprehension',subQuestions:[1,2,3,11].map((points,i)=>({id:'g'+i,type:'short_answer',answerKey:'جواب',points}))};
  const ar=P.keyText(composite,'ar',false),en=P.keyText(composite,'en',true);
  for(const mark of ['درجة واحدة','درجتان','٣ درجات','١١ درجة'])assert.ok(ar.includes('('+mark+')'));
  assert.ok(!ar.includes('٢ درجة')&&!ar.includes('٢ درجتان'));
  assert.ok(en.includes('(2 marks)'),'The existing English key format stays intact');
});

check('TEACHER-KEY-V13-03','Measurement units stay in numeric answers and never become curriculum rows',()=>{
  const numeric=questions[3],before=JSON.stringify(numeric);
  const general=P.computeSpecTable([numeric],2,false);
  assert.equal(general.rows.length,1);assert.equal(general.rows[0].topic,'عام');
  assert.equal(P.keyText(numeric,'ar',false),'٠٫٨ متر');
  assert.equal(P.computeSpecTable([numeric],2,true).rows[0].topic,'General');
  for(const [field,label] of [['unitAr','الوحدة الثالثة'],['unitTitle','الكسور'],['topic','القياس'],['skillLabel','قسمة الأطوال'],['skillId','التحويل بين الوحدات'],['sectionTitle','فصل المقارنة']]){
    assert.equal(P.computeSpecTable([{...numeric,[field]:label}],2,false).rows[0].topic,label);
  }
  assert.equal(P.computeSpecTable([{...numeric,unitTitle:'الوحدة المحددة',skillLabel:'المهارة المحددة'}],2,false).rows[0].topic,'الوحدة المحددة');
  assert.equal(P.computeSpecTable([{type:'mcq',unit:'الوحدة القديمة',points:1}],1,false).rows[0].topic,'الوحدة القديمة');
  assert.equal(P.computeSpecTable([{type:'mcq',unit:'الوحدة القديمة',skillLabel:'المهارة الصريحة',points:1}],1,false).rows[0].topic,'المهارة الصريحة');
  assert.equal(JSON.stringify(numeric),before);
});

check('TEACHER-KEY-V13-04','Bloom provenance distinguishes explicit levels from DOK and heuristics without changing totals',()=>{
  const items=[
    {type:'mcq',bloom:'remember',points:1},
    {type:'numeric',bloomLevel:'apply',points:2},
    {type:'essay',dok:4,points:3},
    {type:'numeric',cognitiveLevel:'dok2',points:4},
    {type:'mcq',difficulty:'medium',bloom:'not-supplied',points:5},
  ];
  const spec=P.computeSpecTable(items,15,false);
  assert.deepEqual(JSON.parse(JSON.stringify(spec.bloomSource)),{explicitCount:2,estimatedCount:3});
  assert.deepEqual(JSON.parse(JSON.stringify(spec.totals)),{remember:1,understand:2,apply:1,analyze:1,count:5,weightPct:100,points:15});
  assert.deepEqual(JSON.parse(JSON.stringify(spec.bloomPct)),{remember:20,understand:40,apply:20,analyze:20});
  assert.equal(spec.rows[0].points,15);assert.equal(spec.rows[0].weightPct,100);
});

check('TEACHER-KEY-V13-05','Estimated specification tables identify their source and count; explicit tables retain ordinary title',()=>{
  const key=render(),title=key.querySelector('.cp-spec-title').textContent,note=key.querySelector('.cp-spec-note');
  assert.ok(title.includes('جدول مواصفات مبدئي'));
  assert.ok(note&&note.textContent.includes('٧ من ٧')&&note.textContent.includes('مراجعته قبل الاعتماد'));
  const explicit=render(questions.map(q=>({...q,bloom:'apply'})));
  assert.ok(!explicit.querySelector('.cp-spec-title').textContent.includes('مبدئي'));
  assert.equal(explicit.querySelector('.cp-spec-note'),null);
  const en=render(questions,{headerLanguage:'en',digits:'en'},{subjectLabel:'English'});
  assert.ok(en.querySelector('.cp-spec-title').textContent.includes('Preliminary'));
  assert.ok(en.querySelector('.cp-spec-note').textContent.includes('7 of 7'));
});

check('TEACHER-KEY-V13-06','Teacher rendering preserves question inputs and the sum of marks',()=>{
  const before=JSON.stringify(questions),key=render(),rows=key.querySelector('.cp-key-table').tBodies[0].rows;
  assert.equal(JSON.stringify(questions),before);
  const en=v=>String(v).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace('٫','.');
  assert.equal(rows.reduce((total,row)=>total+Number(en(row.children[2].textContent)),0),20);
  assert.equal(P.computeSpecTable(questions,20,false).totals.points,20);
});

await fs.writeFile(path.join(output,'result.json'),JSON.stringify({checks,passed:checks.filter(c=>c.status==='pass').length,failed:checks.filter(c=>c.status==='fail').length},null,2));
if(checks.some(c=>c.status==='fail'))process.exitCode=1;
