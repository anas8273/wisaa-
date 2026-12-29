#!/usr/bin/env node
// Real shared browser formatter in a synthetic DOM, server tokenizer, and
// generated Word XML. This is not a browser rendering or native Word claim.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {CLIENT_MATH_INIT,tokenizeMathAndBidi,renderMathHtml} from '../cloudflare/published81/wisaa/doc-math-qr.mjs';
import {docxParagraph,buildExamSheetDocx,extractDocxXmlEntries} from '../cloudflare/published81/wisaa/docx-export.mjs';

const root=path.resolve(import.meta.dirname,'..');
const source=path.join(root,'cloudflare/published81/wisaa');
const output=path.resolve(process.argv[2]||path.join(root,'../evidence/implementation-v14/verification/english-colon'));
await fs.mkdir(output,{recursive:true});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const checks=[];
async function check(id,name,run){try{const detail=await run();checks.push({id,name,status:'pass',detail});console.log('PASS '+id+' '+name);}catch(error){checks.push({id,name,status:'fail',error:String(error.stack||error)});console.error('FAIL '+id+' '+error.message);}}

// Reuse the existing node fixture and execute the application's actual shared
// formatter with the CLIENT_MATH_INIT that the build prefixes to wisaa-shell.js.
const harness=await fs.readFile(path.join(root,'scripts/check-wisaa-visual-output-v14.mjs'),'utf8');
const nodeStart=harness.indexOf('class Node {'),nodeEnd=harness.indexOf('const document=',nodeStart);
assert.ok(nodeStart>=0&&nodeEnd>nodeStart);
const nodeContext=vm.createContext({});
vm.runInContext(harness.slice(nodeStart,nodeEnd)+';globalThis.FixtureNode=Node;',nodeContext);
const Node=nodeContext.FixtureNode;
const document={createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t),createTextNode:t=>new Node('#text',String(t)),createDocumentFragment:()=>new Node('#fragment')};
const context=vm.createContext({window:{},document,URL,TextEncoder,Uint8Array,Set});
const shell=await fs.readFile(path.join(source,'wisaa-shell.js'),'utf8');
const from=shell.indexOf('  const MS = window.__WISAA_MATH_SPEC__');
const to=shell.indexOf('  window.WisaaMath = { appendMathNodes, hasTallMath, hasMatrix };',from);
assert.ok(from>=0&&to>from);
vm.runInContext(CLIENT_MATH_INIT+';(function(){function el(tag,cls,text){const n=document.createElement(tag);n.className=cls||"";if(text!=null)n.textContent=text;return n;}'+shell.slice(from,to)+'window.WisaaMath={appendMathNodes,hasTallMath,hasMatrix};})();',context);
vm.runInContext(await fs.readFile(path.join(source,'create-paper.js'),'utf8'),context);
const math=context.window.WisaaMath,paper=context.window.WisaaPaper;
function client(text,ltr=false){const p=new Node('p');math.appendMathNodes(p,text,ltr);return p;}
const mathText=node=>Array.from(node.querySelectorAll('.w-math')).filter(n=>!n.classList.contains('w-fexpr')).map(n=>n.textContent);
const plain=xml=>String(xml).replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/[\u200e\u200f]/g,'');
const sentence='Complete the sentence: Yesterday, I ........ to school.';
const fractional='Complete the sentence: Yesterday, I walked 3/4 of the way.';

await check('MATH-BOUNDARY-01','English prose colons never split word endings into a mathematical ratio',()=>{
  for(const text of [sentence,'Read: Compare the groups.','Note: Write the answer.','A: Choose the correct answer.'])for(const ltr of [false,true]){
    const node=client(text,ltr);
    assert.equal(node.textContent,text);
    assert.deepEqual(mathText(node),[]);
    assert.ok(!tokenizeMathAndBidi(text).some(t=>t.type==='math'));
    assert.ok(!renderMathHtml(text).includes('class="w-math"'));
    const xml=docxParagraph(text,{rtl:!ltr,forceLtr:ltr,richMode:'full'});
    assert.equal(plain(xml),text);
    assert.ok(!xml.includes('<m:oMath>'));
  }
  return {proseCases:4,directions:['rtl','ltr'],falseRatio:'e: Y rejected',originalCharacters:'preserved'};
});

await check('MATH-BOUNDARY-02','Adding a fraction to English prose retains the whole words and real fraction in both directions',()=>{
  for(const ltr of [false,true]){
    const node=client(fractional,ltr);
    assert.deepEqual(mathText(node),[]);
    assert.ok(node.childNodes.some(n=>n.nodeType===3&&n.textContent.includes('sentence: Yesterday')));
    const fractions=node.querySelectorAll('.w-frac');assert.equal(fractions.length,1);
    assert.deepEqual(Array.from(fractions[0].children,n=>n.textContent),['3','4']);
    const xml=docxParagraph(fractional,{rtl:!ltr,forceLtr:ltr,richMode:'full'});
    assert.equal((xml.match(/<m:f>/g)||[]).length,1);
    assert.ok(!/<(?:w|m):t(?:\s[^>]*)?>e: Y<\/(?:w|m):t>/.test(xml));
    assert.equal(plain(xml),fractional.replace('3/4','34'));
  }
  return {directions:2,fraction:{numerator:'3',denominator:'4'},wholeWords:true};
});

await check('MATH-BOUNDARY-03','Isolated numeric and variable ratios and equations keep their existing mathematical grouping',()=>{
  for(const expression of ['3:4','٣:٤','12 : 3 : 4','x:y','a : b','x2:y2','x + 7 = 12','x + ٧ = ١٢','3:4 = 6:8']){
    const node=client(expression);
    assert.equal(node.textContent,expression);
    assert.deepEqual(mathText(node),[expression],expression);
    const token=tokenizeMathAndBidi(expression).find(t=>t.type==='math');
    assert.equal(token?.value,expression);
    assert.equal(plain(docxParagraph(expression,{rtl:true,richMode:'full'})),expression);
  }
  for(const text of ['إذا كان x + 7 = 12، فما قيمة x؟','إذا كان س + ٧ = ١٢، فما قيمة س؟']){
    assert.equal(client(text).textContent,text);
    assert.equal(plain(docxParagraph(text,{rtl:true,richMode:'full'})),text);
  }
  return {standaloneExpressions:9,mixedArabicEquations:2};
});

await check('MATH-BOUNDARY-04','English and Arabic fraction chains keep numerators, denominators and answer blanks',()=>{
  for(const [text,expected] of [['Complete: 3/4 = ___/12.',[['3','4'],['___','12']]],['أكمل: ٣/٤ = ........ /١٢.',[['٣','٤'],['........','١٢']]]]){
    for(const ltr of [false,true]){
      const node=client(text,ltr);
      assert.deepEqual(Array.from(node.querySelectorAll('.w-frac'),f=>Array.from(f.children,n=>n.textContent)),expected);
      assert.deepEqual(mathText(node),[]);
    }
    const token=tokenizeMathAndBidi(text).find(t=>t.type==='fraction_expr');assert.ok(token);
    assert.deepEqual(token.parts.filter(p=>p.kind==='frac').map(f=>[f.num,f.den]),expected);
    assert.equal((docxParagraph(text,{rtl:true,richMode:'full'}).match(/<m:f>/g)||[]).length,2);
  }
  return {languages:2,fractionsPerExpression:2,blankPreserved:true};
});

await check('MATH-BOUNDARY-05','Actual exam DOM and Word output retain the English stem and mixed fraction item',async()=>{
  const items=[{id:'colon-original',type:'fill_blank',stem:sentence,answerKey:'went',points:1},{id:'colon-fraction',type:'short_answer',stem:fractional,answerKey:'3/4',points:1,answerLines:2}];
  const sheet={title:'English punctuation regression',modelId:'v14-math-word-boundary',items};
  const opts={header:'saudi',headerLayout:'bilingual',headerLanguage:'en',font:'sans',isLtr:true,digits:'en',scoreTableMode:'none',ministry:false,total:2};
  const before=JSON.stringify({sheet,opts});
  const dom=paper.render(sheet,opts),stems=dom.querySelectorAll('.cp-q-stem');
  assert.equal(stems[0].textContent,sentence);assert.equal(stems[0].childNodes.length,1);
  assert.deepEqual(mathText(stems[1]),[]);assert.equal(stems[1].querySelectorAll('.w-frac').length,1);
  const bytes=buildExamSheetDocx({title:sheet.title,modelId:sheet.modelId,forms:[{label:'A',questions:items}],opts});
  const xml=extractDocxXmlEntries(bytes)['word/document.xml'];
  assert.ok(xml.includes('>'+sentence+'</w:t>'),'The original English sentence stays in one native Word text run');
  assert.ok(!/<(?:w|m):t(?:\s[^>]*)?>e: Y<\/(?:w|m):t>/.test(xml));
  assert.equal((xml.match(/<m:f>/g)||[]).length,1);
  assert.equal(JSON.stringify({sheet,opts}),before);
  await fs.writeFile(path.join(output,'English-Colon-Student.docx'),bytes);
  return {items:2,charactersAndInput:'preserved',wordFile:'English-Colon-Student.docx'};
});

await check('MATH-BOUNDARY-06','Numbers and operators adjacent to English labels preserve whole words, including Grade 6 - Mathematics',async()=>{
  const prose=['1 + apples','10: marks','40-point exam','Grade 6 - Mathematics'];
  for(const text of prose)for(const ltr of [false,true]){
    const node=client(text,ltr);
    assert.equal(node.textContent,text);assert.deepEqual(mathText(node),[]);
    assert.ok(!tokenizeMathAndBidi(text).some(token=>token.type==='math'));
    assert.ok(!renderMathHtml(text).includes('class="w-math"'));
    const xml=docxParagraph(text,{rtl:!ltr,forceLtr:ltr,richMode:'full'});
    assert.equal(plain(xml),text);assert.ok(!xml.includes('<m:oMath'));
  }
  const items=prose.map((stem,i)=>({id:'prose-boundary-'+i,type:'short_answer',stem,answerKey:'Teacher response',points:1,answerLines:1}));
  const sheet={title:'English prose boundaries',modelId:'v14-grade-mathematics-boundary',items};
  const opts={header:'saudi',headerLayout:'bilingual',headerLanguage:'en',grade:'Grade 6 - Mathematics',subject:'Mathematics',font:'sans',isLtr:true,digits:'en',scoreTableMode:'none',ministry:false,total:4};
  const before=JSON.stringify({sheet,opts}),dom=paper.render(sheet,opts),stems=dom.querySelectorAll('.cp-q-stem');
  assert.deepEqual(Array.from(stems,node=>node.textContent),prose);
  for(const stem of stems)assert.deepEqual(mathText(stem),[]);
  const bytes=buildExamSheetDocx({title:sheet.title,modelId:sheet.modelId,forms:[{label:'A',questions:items}],opts});
  const xml=extractDocxXmlEntries(bytes)['word/document.xml'];
  assert.ok(!xml.includes('<m:oMath'));
  for(const text of prose)assert.ok(plain(xml).includes(text));
  assert.equal(JSON.stringify({sheet,opts}),before);
  await fs.writeFile(path.join(output,'Math-Prose-Boundaries-Student.docx'),bytes);
  return {proseCases:prose,directions:['rtl','ltr'],gradeHeader:'Grade 6 - Mathematics',wordFile:'Math-Prose-Boundaries-Student.docx'};
});

const sourceHashes={};for(const file of ['doc-math-qr.mjs','wisaa-shell.js','create-paper.js','docx-export.mjs'])sourceHashes[file]=hash(await fs.readFile(path.join(source,file)));
const receipt={suite:'wisaa-math-word-boundaries-v14',scope:'Actual shared formatter in synthetic DOM, server tokenizer and generated OOXML; no browser or Word-layout claim',checks,summary:{passed:checks.filter(c=>c.status==='pass').length,failed:checks.filter(c=>c.status==='fail').length},sourceHashes,bundlePaths:{server:'docx-export.mjs imports the shared helper into Worker use',browser:'build-public81-draft.mjs prefixes CLIENT_MATH_INIT to the offloaded wisaa-shell.js asset'}};
await fs.writeFile(path.join(output,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');
console.log(JSON.stringify(receipt.summary));if(receipt.summary.failed)process.exitCode=1;
