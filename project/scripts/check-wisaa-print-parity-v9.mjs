// Source contracts and generated HTML/OOXML only. No build, browser or network.
import assert from 'node:assert/strict';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {libModel, publicModel, buildForms} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {parseSheetOpts} from '../cloudflare/published81/wisaa/catalog-api.mjs';
import {renderSheet, renderKeySheet} from '../cloudflare/published81/wisaa/catalog-pages.mjs';
import {distributeProportionalPoints} from '../cloudflare/published81/wisaa/question-plan.mjs';
import {buildExamSheetDocx, buildExamKeyDocx, extractDocxXmlEntries} from '../cloudflare/published81/wisaa/docx-export.mjs';

const project = path.resolve(import.meta.dirname, '..');
const output = path.resolve(process.argv[2] || path.join(project, '../evidence/v9/print-parity'));
await mkdir(output, {recursive: true});
const checks = [];
const row = {id:'lib_'+'1'.repeat(32),kind:'collection',title:'اختبار أوزان اصطناعي',subject:'العلوم',grade:'سادس ابتدائي',rights_note:'محتوى اختبار محلي'};
const question = (points, i) => ({type:'mcq', stem:'سؤال الوزن '+i, options:['الاختيار الأول','الاختيار الثاني'], answerKey:'opt_2', points});
const payload = {questions:[1,2.5,6.5].map(question)};
const m = libModel(row,payload,null,null);
const original = JSON.stringify(m), originalPayload = JSON.stringify(payload);
const opts = query => parseSheetOpts(new URL('https://wisaa.test/model/test/sheet?'+query),m);
const cents = qs => qs.reduce((s,q)=>s+Math.round(q.points*100),0);
const pointMap = f => Object.fromEntries(f.questions.map(q=>[q.id,q.points]));
const plain = s => s.replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>');
async function check(name,fn) {
  try { const detail=await fn(); checks.push({name,ok:true,detail}); console.log('PASS',name); }
  catch(error) { checks.push({name,ok:false,error:String(error.stack||error)}); console.error('FAIL',name,error.message); }
}

await check('PRINT-01 default preserves 1 + 2.5 + 6.5 = 10 for all shuffled forms',()=>{
  const o=opts('forms=4'), forms=buildForms(m,o.sel,o.forms,{totalPoints:o.total});
  assert.equal(o.total,10);
  assert.deepEqual(publicModel(m).items.map(q=>q.points),[1,2.5,6.5]);
  for(const f of forms) { assert.equal(cents(f.questions),1000); assert.deepEqual(pointMap(f),{q1:1,q2:2.5,q3:6.5}); }
  assert.ok(forms.every(f=>f.questions.every(q=>!('key' in q)&&!('e' in q))));
  return {total:10,weights:[1,2.5,6.5],forms:4};
});
await check('PRINT-02 explicit 10 and 20 retain proportions and key parity without source mutation',()=>{
  for(const total of [10,20]) {
    const o=opts('forms=4&total='+total), forms=buildForms(m,o.sel,o.forms,{totalPoints:o.total});
    const keys=buildForms(m,o.sel,o.forms,{totalPoints:o.total,withKeys:true});
    const expected={q1:total/10,q2:total/4,q3:total*0.65};
    forms.forEach((f,i)=>{assert.equal(cents(f.questions),total*100);assert.deepEqual(pointMap(f),expected);assert.deepEqual(pointMap(keys[i]),expected);assert.deepEqual(f.questions.map(q=>q.id),keys[i].questions.map(q=>q.id));});
  }
  assert.equal(JSON.stringify(m),original);assert.equal(JSON.stringify(payload),originalPayload);
  return {original:[1,2.5,6.5],at20:[2,5,13]};
});
await check('PRINT-03 partial selection and large automatic totals sum stored weights',()=>{
  const o=opts('sel=1,2');assert.equal(o.total,9);
  assert.deepEqual(buildForms(m,o.sel,1,{totalPoints:o.total})[0].questions.map(q=>q.points),[2.5,6.5]);
  const large=libModel(row,{questions:Array.from({length:501},(_,i)=>question(2.5,i))},null,null);
  const p=parseSheetOpts(new URL('https://wisaa.test/sheet'),large);
  assert.equal(p.total,1252.5);assert.equal(cents(buildForms(large,p.sel,1,{totalPoints:p.total})[0].questions),125250);
});
await check('PRINT-04 cents sum exactly and no question rounds to zero',()=>{
  assert.deepEqual(distributeProportionalPoints([1,2.5,6.5],1),[0.1,0.25,0.65]);
  assert.deepEqual(distributeProportionalPoints([1,1,1],1),[0.34,0.33,0.33]);
  assert.deepEqual(distributeProportionalPoints([1,2.5,6.5],0.03),[0.01,0.01,0.01]);
  for(const total of [0.03,0.1,1,10.01,20]) {
    const a=distributeProportionalPoints([1,2.5,6.5],total);
    assert.equal(a.reduce((s,x)=>s+Math.round(x*100),0),Math.round(total*100));assert.ok(a.every(x=>x>0));
  }
});
await check('PRINT-05 invalid or too-small custom totals fail explicitly',()=>{
  for(const total of ['0','-1','0.02','1.001','201','abc','']) assert.throws(()=>opts('total='+total),e=>e.code==='invalid_total_points');
  assert.throws(()=>distributeProportionalPoints([1,2.5,6.5],0.02),e=>e.code==='total_points_too_small');
  assert.throws(()=>distributeProportionalPoints([1,0,6.5]),e=>e.code==='invalid_question_points');
});
await check('PRINT-06 HTML papers and keys display the real per-question grades',()=>{
  for(const total of [10,20]) {
    const o=opts('hdr=simple&digits=en&grades=1&total='+total);
    const forms=buildForms(m,o.sel,1,{totalPoints:o.total});
    const h=renderSheet(m,o,forms), key=renderKeySheet(m,o,buildForms(m,o.sel,1,{totalPoints:o.total,withKeys:true}));
    assert.ok(h.includes('متفاوتة حسب السؤال'));assert.ok(h.includes('<td>'+total+'</td>'));
    const marks=[...h.matchAll(/<small class="sh-q-points">\(([^<]+)\)<\/small>/g)].map(match=>Number(match[1].split(' ')[0]));
    assert.deepEqual(marks,total===10?[1,2.5,6.5]:[2,5,13]);
    assert.ok(key.includes('<th>الدرجة</th>'));
    for(const value of marks) assert.ok(key.includes('<td>'+value+'</td>'));
    assert.ok(!h.includes('متوسط')&&!h.includes('3.33'));
  }
});
await check('PRINT-07 DOCX keeps weighted scores in student and key documents',async()=>{
  for(const total of [10,20]) for(const hdr of ['simple','saudi']) {
    const o=opts('hdr='+hdr+'&digits=en&grades=1&total='+total);
    for(const key of [false,true]) {
      const forms=buildForms(m,o.sel,1,{totalPoints:o.total,withKeys:key});
      const bytes=(key?buildExamKeyDocx:buildExamSheetDocx)({title:m.title,metaLine:'العلوم',modelId:m.id,forms,opts:o});
      const e=extractDocxXmlEntries(bytes), text=plain(e['word/document.xml']);
      for(const value of total===10?['2.5','6.5']:['5','13']) assert.ok(text.includes(value));
      assert.ok(text.includes(String(total)));if(hdr==='simple'&&!key)assert.ok(text.includes('متفاوتة حسب السؤال'));
      if(key)assert.ok(text.includes('الدرجة الكلية: '+total));
      assert.ok(e['docProps/core.xml'].includes(m.id));
      if(total===20&&hdr==='saudi')await writeFile(path.join(output,key?'Weighted-20-Key.docx':'Weighted-20-Student.docx'),bytes);
    }
  }
});
await check('PRINT-08 browser preview imports the same allocator and keeps decimal input',async()=>{
  const app=await readFile(path.join(project,'cloudflare/published81/wisaa/catalog-app.js'),'utf8');
  const print=app.slice(app.indexOf('if (page === "catalog-print")'),app.indexOf('if (page === "catalog-library")'));
  assert.ok(print.includes('engine.distributeProportionalPoints'));assert.ok(print.includes('import(pointsModuleUrl.href)'));
  assert.ok(!print.includes('st.total || n;'));assert.ok(!print.includes('Math.round(total / n'));
  assert.ok(print.includes('marks.get(it.id)'));assert.ok(print.includes('!!scoreError'));
  assert.ok(print.includes('بنفس نسب الأوزان الأصلية'));
  const pages=await readFile(path.join(project,'cloudflare/published81/wisaa/catalog-pages.mjs'),'utf8');
  assert.match(pages,/min="0\.01" max="200" step="0\.01"[^>]+id="wc-total-custom"/);
  return {scope:'source wiring contract only; no browser execution'};
});

const sourceHashes={};
for(const file of ['create-paper.js','create-print.css','question-plan.mjs','catalog-lib.mjs','catalog-api.mjs','catalog-app.js','catalog-pages.mjs','docx-export.mjs']) {
  const bytes=await readFile(path.join(project,'cloudflare/published81/wisaa',file));
  sourceHashes[file]={bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
}
const receipt={suite:'wisaa-print-parity-v9',scope:'source functions, HTML and OOXML only',sourceHashes,checks,passed:checks.filter(x=>x.ok).length,total:checks.length,notRun:['Worker build','browser computed styles','native Microsoft Word','live services','deployment']};
await writeFile(path.join(output,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');
console.log(JSON.stringify({passed:receipt.passed,total:receipt.total}));
if(receipt.passed!==receipt.total)process.exitCode=1;
