// Offline. The DOM uses the existing product test doubles. Output samples
// go through handleApi, with packaged fonts and no network or live records.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import vm from 'node:vm';
import {readJson,WisaaError} from '../cloudflare/published81/wisaa/wisaa-http.mjs';
import {extractDocxXmlEntries,resolveAnswerLines} from '../cloudflare/published81/wisaa/docx-export.mjs';
import {createLocalPrintAssetsBinding} from './wisaa-local-print-assets.mjs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const harness=read('check-wisaa-paper-v10.mjs');
const Node=vm.runInNewContext(harness.slice(harness.indexOf('class Node {'),harness.indexOf('function environment('))+'\nNode;');
const document={createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t),createTextNode:t=>new Node('#text',String(t)),createDocumentFragment:()=>new Node('#fragment')};
const window={};
const source=read('../cloudflare/published81/wisaa/create-paper.js');
vm.runInNewContext(source,{window,document,URL,URLSearchParams,TextEncoder,Uint8Array,Map,WeakMap,location:{search:'',href:'https://wisaa.test/create'}});
const P=window.WisaaPaper;
const opts={font:'naskh',header:'saudi',headerLayout:'school',grade:'الخامس الابتدائي',subject:'الرياضيات',language:'ar',digits:'en',scoreTableMode:'total',schoolName:'مدرسة تجريبية',total:10};
const sheet={title:'مساحة المستطيل ومحيطه',formLabel:'أ'};
const rows=[
  {id:'a1',type:'mcq',stem:'ما وحدة قياس مساحة المستطيل؟',options:['متر','متر مربع','لتر','كيلوغرام'],correctIndex:1,answerKey:'متر مربع',points:2},
  {id:'a2',type:'mcq',stem:'ما مساحة مستطيل طوله ٨ سم وعرضه ٥ سم بالسنتيمتر المربع؟',options:['٤٠','٢٦','١٣','٣'],correctIndex:0,answerKey:'٤٠',points:2},
  {id:'a3',type:'numeric',stem:'حديقة مستطيلة طولها ٩ أمتار وعرضها ٤ أمتار. احسب محيطها.',unit:'متر',answerKey:26,points:3,answerLines:3},
  {id:'a4',type:'numeric',stem:'مساحة مستطيل ٤٨ مترًا مربعًا وطوله ٨ أمتار. أوجد عرضه.',unit:'متر',answerKey:6,points:3,answerLines:2}
];
const results=[];
function check(id,run){
  try{run();results.push({id,pass:true});}
  catch(e){results.push({id,pass:false,message:e.message.slice(0,210)});}
}
function marks(weights,total){
  const items=weights.map((values,i)=>({...rows[i%4],points:undefined,...values}));
  const frozen=JSON.stringify(items);
  const key=P.renderKey({...sheet,items},{...opts,total});
  const result=Array.from(key.querySelector('.cp-key-table').querySelectorAll('tbody')[0].children,tr=>Number(tr.children[2].textContent));
  assert.equal(JSON.stringify(items),frozen);
  return result;
}
check('remaining cents reconcile to 10 marks in private teacher table',()=>assert.deepEqual(marks([{}, {}, {}],10),[3.34,3.33,3.33]));
check('partial weights never silently lower declared total',()=>assert.deepEqual(marks([{points:3},{},{}],10),[3,3.5,3.5]));
check('legacy marks remain visible after reopen',()=>assert.deepEqual(marks([{marks:2},{marks:4}],6),[2,4]));
check('no implicit rescale of fully explicit items on preview',()=>assert.deepEqual(marks([{points:2},{points:4}],10),[2,4]));
check('infeasible missing weights require correction',()=>assert.throws(()=>marks([{points:4},{}],4),/درج/));
check('point allocator distributes two integer cents without drift',()=>assert.deepEqual(Array.from(P.pointsFor(6,10)),[1.67,1.67,1.67,1.67,1.66,1.66]));
for(const spec of [{lines:7},{lines:11,answerLines:4},{answerLines:24}]){
  check('number of answer rows matches Word '+JSON.stringify(spec),()=>{
    const q={...rows[2],...spec};if(!spec.answerLines)delete q.answerLines;
    const html=P.render({...sheet,items:[q]},{...opts,total:3});
    assert.equal(html.querySelectorAll('.cp-line').length+html.querySelectorAll('.cp-ans-box-line').length,resolveAnswerLines(q,1));
  });
}
console.log(JSON.stringify(results,null,2));
console.log('Passed',results.filter(r=>r.pass).length,'of',results.length);
if(results.some(r=>!r.pass))process.exitCode=1;
if(process.argv[2]){
  registerHooks({load(url,c,next){return url.endsWith('?raw')?{format:'module',source:'export default '+JSON.stringify(readFileSync(new URL(url),'utf8')),shortCircuit:true}:next(url,c)}});
  const {handleApi}=await import('../cloudflare/published81/wisaa/feature-create.mjs');
  const origin='https://wisaa.test',env={ASSETS:{fetch:createLocalPrintAssetsBinding(origin)}};
  mkdirSync(process.argv[2],{recursive:true});
  for(const orientation of ['portrait','landscape'])for(const key of [false,true]){
    const request=new Request(origin+'/api/wisaa/create/'+(key?'key':'sheet')+'.docx',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
      body:JSON.stringify({sheets:[{...sheet,items:rows}],title:sheet.title,teacherApproved:true,includeKey:key,opts:{...opts,orientation,headerLayout:'compact'}})});
    const out=await handleApi(request,env,{}, {readJson,WisaaError,binaryRes:value=>value});
    const doc=extractDocxXmlEntries(out)['word/document.xml'];
    assert.equal(doc.includes('w:orient="landscape"'),orientation==='landscape');
    const name='math-'+orientation+'-'+(key?'key':'student')+'.docx';
    writeFileSync(join(process.argv[2],name),out);console.log(name,out.length);
  }
}
