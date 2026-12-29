#!/usr/bin/env node
// Executes the current generators and shared DOM math renderer. Source/OOXML
// evidence is distinct from the separately recorded LibreOffice visual review.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {buildExamSheetDocx,buildExamKeyDocx,buildCollectionBundleDocx,extractDocxXmlEntries,normalizeSaudiPrintOpts} from '../cloudflare/published81/wisaa/docx-export.mjs';
import {CLIENT_MATH_INIT,tokenizeMathAndBidi,renderMathHtml} from '../cloudflare/published81/wisaa/doc-math-qr.mjs';
const project=path.resolve(import.meta.dirname,'..');
const source=path.join(project,'cloudflare/published81/wisaa');
const out=path.resolve(process.argv[2]||path.join(project,'../evidence/implementation-v14/documents/final-v14b'));
await fs.mkdir(out,{recursive:true});
const hash=b=>createHash('sha256').update(b).digest('hex');
const checks=[];
async function check(id,name,run){try{const detail=await run();checks.push({id,name,status:'pass',detail});console.log('PASS '+id+' '+name);}catch(e){checks.push({id,name,status:'fail',error:String(e.stack||e)});console.error('FAIL '+id+' '+e.message);}}
const plain=xml=>String(xml).replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>');
function elements(xml,tag){const result=[],stack=[],re=new RegExp('<'+tag+'(?=[\\s>])[^>]*>|</'+tag+'>','g');for(const m of xml.matchAll(re)){if(m[0].startsWith('</')){const e=stack.pop();result.push({...e,end:m.index+m[0].length,xml:xml.slice(e.start,m.index+m[0].length)});}else stack.push({start:m.index,depth:stack.length});}return result.sort((a,b)=>a.start-b.start||a.depth-b.depth);}
const inputs={};for(const name of ['Current-Default-Arabic','Current-Compact-Dense','Current-Bilingual-English','Current-Writing-24-Lines'])inputs[name]=JSON.parse(await fs.readFile(path.join(import.meta.dirname,'fixtures/wisaa-output-v14',name+'-input.json'),'utf8'));
const ar=inputs['Current-Default-Arabic'],en=inputs['Current-Bilingual-English'];
const sourceHashes={};for(const name of ['docx-export.mjs','doc-math-qr.mjs','create-paper.js','create-print.css','wisaa-shell.js','question-plan.mjs','zip.mjs'])sourceHashes[name]=hash(await fs.readFile(path.join(source,name)));
class Node {
  constructor(tag,text=''){this.tagName=tag.toUpperCase();this.nodeType=tag==='#text'?3:tag==='#fragment'?11:1;this.childNodes=[];this.parentNode=null;this.attrs={};this._text=text;this.className='';this.style={setProperty(){}};}
  get children(){return this.childNodes.filter(n=>n.nodeType===1);}
  get textContent(){return this._text+this.childNodes.map(n=>n.textContent).join('');}
  set textContent(v){this.childNodes=[];this._text=String(v??'');}
  get classList(){const n=this;return {contains(c){return n.className.split(/\s+/).includes(c);},add(...cs){n.className=[...new Set([...n.className.split(/\s+/).filter(Boolean),...cs])].join(' ');},remove(...cs){n.className=n.className.split(/\s+/).filter(c=>!cs.includes(c)).join(' ');},toggle(c,on){if(on??!this.contains(c))this.add(c);else this.remove(c);}};}
  setAttribute(k,v){if(k==='class')this.className=String(v);else this.attrs[k]=String(v);}
  getAttribute(k){return k==='class'?this.className:this.attrs[k]??null;}
  removeAttribute(k){delete this.attrs[k];}
  appendChild(n){if(n.nodeType===11){n.childNodes.slice().forEach(c=>this.appendChild(c));return n;}n.remove();n.parentNode=this;this.childNodes.push(n);return n;}
  insertBefore(n,ref){if(!ref)return this.appendChild(n);const index=this.childNodes.indexOf(ref);assert.ok(index>=0);n.remove();n.parentNode=this;this.childNodes.splice(index,0,n);return n;}
  append(...ns){ns.forEach(n=>this.appendChild(typeof n==='string'?new Node('#text',n):n));}
  remove(){if(this.parentNode)this.parentNode.childNodes=this.parentNode.childNodes.filter(n=>n!==this);this.parentNode=null;}
  matches(s){return s.split(',').some(x=>{const t=x.trim(),tag=t.match(/^[A-Za-z][\w-]*/)?.[0];if(tag&&tag.toUpperCase()!==this.tagName)return false;for(const c of t.matchAll(/\.([\w-]+)/g))if(!this.classList.contains(c[1]))return false;return true;});}
  querySelectorAll(s){const out=[];const visit=n=>n.children.forEach(c=>{if(c.matches(s))out.push(c);visit(c);});visit(this);return out;}
  querySelector(s){return this.querySelectorAll(s)[0]||null;}
}
const document={createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t),createTextNode:t=>new Node('#text',String(t)),createDocumentFragment:()=>new Node('#fragment')};

const context=vm.createContext({window:{},document,URL,TextEncoder,Uint8Array,Set});
const shell=await fs.readFile(path.join(source,'wisaa-shell.js'),'utf8');
const mathStart=shell.indexOf('  const MS = window.__WISAA_MATH_SPEC__');
const mathEnd=shell.indexOf('  window.WisaaMath = { appendMathNodes, hasTallMath, hasMatrix };',mathStart);
assert.ok(mathStart>=0&&mathEnd>mathStart);
vm.runInContext(CLIENT_MATH_INIT+'; (function(){function el(tag,cls,text){var n=document.createElement(tag);n.className=cls||"";if(text!=null)n.textContent=text;return n;}'+shell.slice(mathStart,mathEnd)+'window.WisaaMath={appendMathNodes,hasTallMath,hasMatrix};})();',context);
vm.runInContext(await fs.readFile(path.join(source,'create-paper.js'),'utf8'),context);
const P=context.window.WisaaPaper;
const sheet=p=>({title:p.title,modelId:p.modelId,formLabel:p.forms[0].label,items:p.forms[0].questions,subjectLabel:p.opts.subject,gradeLabel:p.opts.grade});
const xmlOf=bytes=>extractDocxXmlEntries(bytes)['word/document.xml'];
const generated=[];
async function save(name,bytes){await fs.writeFile(path.join(out,name),bytes);generated.push({file:name,bytes:bytes.length,sha256:hash(bytes)});return xmlOf(bytes);}
const studentXml=xmlOf(buildExamSheetDocx(ar)),keyXml=xmlOf(buildExamKeyDocx(ar)),englishXml=xmlOf(buildExamSheetDocx(en));

await check('V14-01','Blank fractions use one ordered expression in shared DOM and native OMML',()=>{
 for(const [text,blank] of [['أكمل: ٣/٤ = ........ /١٢.','........'],['Complete: 3/4 = ___/12.','___'],['3/4 = 9/___','___']]){
  const token=tokenizeMathAndBidi(text).find(t=>t.type==='fraction_expr');assert.ok(token);
  const fracs=token.parts.filter(p=>p.kind==='frac');assert.equal(fracs.length,2);assert.ok(fracs.some(f=>f.num===blank||f.den===blank));
  assert.equal((renderMathHtml(text).match(/class="w-frac"/g)||[]).length,2);
 }
 for(const text of ['2026/12/25','m/s','https://example.invalid/3/4'])assert.ok(!tokenizeMathAndBidi(text).some(t=>t.type==='fraction_expr'));
 const html=P.render(sheet(ar),ar.opts),q=html.querySelectorAll('.cp-q').find(n=>n.getAttribute('data-qid')===ar.forms[0].questions[9].id);
 assert.deepEqual(q.querySelectorAll('.w-frac').map(n=>n.children.map(c=>c.textContent)),[['٣','٤'],['........','١٢']]);
 const maths=elements(studentXml,'m:oMath').find(m=>plain(m.xml).includes('........'));
 assert.ok(maths);assert.equal(elements(maths.xml,'m:f').length,2);
 assert.deepEqual(elements(maths.xml,'m:f').map(f=>[plain(elements(f.xml,'m:num')[0].xml),plain(elements(f.xml,'m:den')[0].xml)]),[['٣','٤'],['........','١٢']]);
 return {fractions:2,blankPreserved:true,mathOrder:'3/4 = blank/12',browserRuntime:'actual shared math formatter in synthetic DOM'};
});
await check('V14-02','Bilingual Score is a label plus one nonbreaking LTR earned/maximum expression',()=>{
 const cell=elements(englishXml,'w:tc').find(c=>plain(c.xml).includes('الدرجة / Score'));
 assert.ok(cell);const ps=elements(cell.xml,'w:p');assert.equal(ps.length,2);
 assert.equal(plain(ps[0].xml),'الدرجة / Score');assert.equal(plain(ps[1].xml),'___\u00a0/\u00a020');
 assert.ok(ps[1].xml.includes('<w:rtl w:val="0"/>'));
 return {lines:2,label:'الدرجة / Score',value:'___ / 20'};
});
await check('V14-03','Sections and global question numbers have separate labels in Arabic and English',()=>{
 for(const [input,word,label] of [[ar,studentXml,'القسم'],[en,englishXml,'Section']]){
 const paper=P.render(sheet(input),input.opts),heads=paper.querySelectorAll('.cp-sec-banner').map(n=>n.querySelector('strong').textContent);
 assert.ok(heads.length>3&&heads.every(h=>h.startsWith(label+' ')));
 assert.deepEqual(paper.querySelectorAll('.cp-q-num').map(n=>n.textContent),input.forms[0].questions.map((_,i)=>P.digits(i+1,input===ar?'ar':'en')));
 assert.ok(plain(word).includes(label+' '));assert.ok(!/Question [1-9]: (Multiple Choice|True or False)|السؤال (الأول|الثاني) :/.test(plain(word)));
 }
 return {ArabicQuestions:20,EnglishQuestions:10,sectionLabels:['القسم','Section']};
});
await check('V14-04','Long answers retain all 24 lines and a native repeated question-identity row',async()=>{
 const arabic=inputs['Current-Writing-24-Lines'];
 const english=structuredClone(arabic);english.title='Extended writing — continuation check';english.modelId='visual-writing-24-en';english.opts={...english.opts,headerLanguage:'en',headerLayout:'bilingual',digits:'en',isLtr:true,subject:'English',grade:'Grade 5',school:'Local review school',term:'First Semester'};
 english.forms[0].questions[0].stem='Plan a school project. Explain your goal, materials, responsibilities, stages, and how you would evaluate the result.';
 for(const [name,input,label] of [['V14-Writing-24-Arabic',arabic,'مساحة إجابة السؤال ١'],['V14-Writing-24-English',english,'Answer space — Question 1']]){
  const xml=await save(name+'.docx',buildExamSheetDocx(input));
  assert.equal((xml.match(/w:val="dashed"/g)||[]).length,24);
  const table=elements(xml,'w:tbl').find(t=>t.xml.includes(label));assert.ok(table);
  const rows=elements(table.xml,'w:tr').filter(r=>r.depth===0);assert.equal(rows.length,25);
  assert.ok(rows[0].xml.includes('<w:tblHeader/>'));assert.equal(plain(rows[0].xml),label);
  assert.equal(P.render(sheet(input),input.opts).querySelectorAll('.cp-line').length,24);
 }
 return {ArabicLines:24,EnglishLines:24,repeatUses:'native table header, separate from prompt table'};
});
await check('V14-05','Unequal item marks agree across HTML and editable Word',async()=>{
 const p=structuredClone(ar);p.title='تطابق درجات البنود';p.modelId='visual-points-20';p.opts.total=20;p.forms[0].questions=p.forms[0].questions.slice(0,3).map((q,i)=>({...q,points:[6.5,6.5,7][i]}));
 const html=P.render(sheet(p),p.opts),xml=await save('V14-Unequal-Marks-Student.docx',buildExamSheetDocx(p));
 const pointLabels=html.querySelectorAll('.cp-q-pts').map(n=>n.textContent);assert.deepEqual(pointLabels,['(٦٫٥)','(٦٫٥)','(٧)']);
 assert.equal((plain(xml).match(/٦٫٥ درجة/g)||[]).length,2);assert.ok(plain(xml).includes('٧ درجات'));
 assert.equal(html.querySelectorAll('.cp-sec-max').length,1);assert.ok(html.querySelector('.cp-sec-max').textContent.includes('٢٠'));
 assert.equal(P.render(sheet(ar),ar.opts).querySelectorAll('.cp-q-pts').length,0,'Uniform sections retain their clear shared breakdown');
 await fs.writeFile(path.join(out,'V14-Unequal-Marks-input.json'),JSON.stringify(p,null,2));
 return {perItem:[6.5,6.5,7],total:20,sharedHTMLForTextAndImagePDF:true};
});
await check('V14-06','Compact reference key retains every answer, matching pair, rubric, child answer and font size',()=>{
 function answerTables(xml){return elements(xml,'w:tbl').map(t=>({...t,rows:elements(t.xml,'w:tr').filter(r=>r.depth===0)})).filter(t=>{
  const cells=elements(t.rows[0]?.xml||'','w:tc').filter(c=>c.depth===0).map(c=>plain(c.xml));
  return ['س','السؤال'].includes(cells[0])&&cells[1]==='الرمز';
 });}
 function entries(tables){return tables.flatMap(t=>t.rows.slice(1).flatMap(row=>{
  const cells=elements(row.xml,'w:tc').filter(c=>c.depth===0).map(c=>plain(c.xml));
  return [cells.slice(0,4),...(cells.length===8?[cells.slice(4,8)]:[])].filter(c=>c[0]);
 }));}
 const tables=answerTables(keyXml), actual=entries(tables);
 const fullWidth=entries(answerTables(xmlOf(buildExamKeyDocx({...ar,opts:{...ar.opts,explain:true}}))));
 assert.equal(actual.length,20);assert.equal(new Set(actual.map(e=>e[0])).size,20);
 for(const expected of fullWidth)assert.deepEqual(actual.find(e=>e[0]===expected[0]),expected,'No answer, key, mark or numbering may change');
 assert.deepEqual(tables.map(t=>elements(t.rows[0].xml,'w:tc').filter(c=>c.depth===0).length),[8,4]);
 assert.deepEqual(entries([tables[1]]).map(e=>e[0]),['١٨','١٩','٢٠'],'Detailed items remain full width');
 const text=tables.map(t=>plain(t.xml)).join('\n');
 for(const snippet of ['محاذاة المنازل','كتابة المقارنة','٥٠٪','٢٥٪','٧٥٪','٢٠٪','٤٠ (درجتان)','١٠ (درجتان)'])assert.ok(text.includes(snippet),'Missing '+snippet);
 for(const table of tables)for(const row of table.rows.slice(1))assert.ok(row.xml.includes('<w:sz w:val="21"/>'),'Body type size retained');
 const long=structuredClone(ar), longAnswer='إجابة نموذجية طويلة مع وحدة القياس والبدائل المقبولة تبقى كاملة بعرض الصفحة دون اختصار';
 long.forms[0].questions[13].answerKey=longAnswer;
 const longTable=answerTables(xmlOf(buildExamKeyDocx(long))).find(t=>plain(t.xml).includes(longAnswer));
 assert.ok(longTable);assert.equal(elements(longTable.rows[0].xml,'w:tc').filter(c=>c.depth===0).length,4,'Long answer falls back to full width');
 assert.equal(P.renderKey(sheet(ar),ar.opts).querySelectorAll('.cp-key-table')[0].querySelectorAll('tbody')[0].children.length,20);
 return {answers:20,fontSizePt:10.5,omittedAnswers:0,shortAnswerColumns:2,fullWidthItems:[18,19,20],longAnswerFallback:true,spaceSaving:'adaptive paired short answers, natural minimum leading, reduced padding; redundant quick strip omitted only for this layout'};
});
await check('V14-07','English True and False keep each nonbreaking response label at the chosen font size',()=>{
 const cases=[['default',22,'Sakkal Majalla','Sakkal Majalla'],['sans',24,'Noto Sans','Noto Sans Arabic'],['arial',22,'Arial','Arial'],['naskh',25,'Noto Sans','Noto Naskh Arabic']];
 for(const [font,size,latin,arabic] of cases){
  const xml=font==='default'?englishXml:xmlOf(buildExamSheetDocx({...en,opts:{...en.opts,font}}));
  for(const label of ['True','False']){
   const p=elements(xml,'w:p').find(p=>plain(p.xml)==='(\u00a0\u00a0)\u00a0'+label);assert.ok(p,'Missing nonbreaking '+label+' for '+font);
   assert.ok(p.xml.includes('<w:sz w:val="'+size+'"/>'),'Latin option type size retained for '+font);
   assert.ok(p.xml.includes('<w:szCs w:val="'+size+'"/>'),'Complex-script option type size retained for '+font);
   assert.ok(p.xml.includes('w:ascii="'+latin+'"'),'Latin font retained for '+font);
   assert.ok(p.xml.includes('w:cs="'+arabic+'"'),'Arabic font retained for '+font);
  }
 }
 return {labels:['( ) True','( ) False'],optionSizePt:Object.fromEntries(cases.map(([font,size])=>[font,size/2])),nonbreakingLabels:true};
});
await check('V14-08','Standalone resource reuses version, clickable URL, QR and diagram without bundle cover/index',async()=>{
 const resource={title:'مورد مستقل — كسور',sourceVersion:3,contentHash:'a'.repeat(64),points:2,grade:'سادس ابتدائي',subject:'الرياضيات',url:'https://wisaa.example/resources/synthetic-v3',print:{header:'saudi',headerLayout:'school',color:'bw',school:'مدرسة المراجعة',scoreTableMode:'total'},questions:[{id:'resource-1',type:'mcq',stem:'اختر الكسر الموافق للشكل.',points:2,options:['1/2','1/3','1/4','1/5'],answerKey:0,modelAnswer:'PRIVATE_KEY_MUST_NOT_LEAK',media:{svg:'<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80" viewBox="0 0 160 80"><rect x="10" y="10" width="140" height="60" fill="white" stroke="black"/><path d="M80 10V70" stroke="black"/><rect x="10" y="10" width="70" height="60" fill="#ddd" stroke="black"/></svg>',alt:'مستطيل نصفه مظلل',maxW:40,maxH:20}}]};
 const input={title:'حزمة اختبار المصدر',version:4,resources:[resource],resourceOnly:true,mode:'student'};
 const bytes=buildCollectionBundleDocx(input),xml=await save('V14-Standalone-Resource.docx',bytes),files=extractDocxXmlEntries(bytes),text=plain(xml);
 for(const value of ['إصدار المصدر: 3','صفحات المورد','النسخة الرقمية لهذا المورد','افتح المورد الرقمي في وِساع','اختر الكسر الموافق للشكل.'])assert.ok(text.includes(value),'Missing '+value);
 for(const value of ['فهرس الموارد','طريقة استخدام الحزمة','PRIVATE_KEY_MUST_NOT_LEAK','صفحات الحزمة'])assert.ok(!text.includes(value),'Unexpected '+value);
 assert.ok(xml.includes('HYPERLINK &quot;'+resource.url+'&quot;'));assert.ok((xml.match(/<w:drawing>/g)||[]).length>=2);
 assert.ok(!xml.includes('<w:pageBreakBefore/>'));
 assert.throws(()=>buildCollectionBundleDocx({...input,resources:[resource,resource]}),/exactly one/);
 const bundle=xmlOf(buildCollectionBundleDocx({...input,resourceOnly:false}));assert.ok(plain(bundle).includes('فهرس الموارد')&&plain(bundle).includes('صفحات الحزمة'));assert.ok(bundle.includes('<w:pageBreakBefore/>'));
 return {resourceOnly:true,sourceVersion:3,QR:true,clickableURL:true,diagram:true,cover:false,keyLeak:false};
});
for(const [name,input] of Object.entries(inputs))for(const role of name==='Current-Writing-24-Lines'?['Student']:['Student','Key'])await save(name+'-'+role+'.docx',(role==='Student'?buildExamSheetDocx:buildExamKeyDocx)(input));
for(const [name,sha] of Object.entries(sourceHashes))assert.equal(hash(await fs.readFile(path.join(source,name))),sha,'Source changed while checking '+name);
const result={suite:'wisaa-visual-output-v14',generatedAtUTC:new Date().toISOString(),evidenceClass:'source, synthetic DOM and OOXML; separate LibreOffice render review required',total:checks.length,passed:checks.filter(c=>c.status==='pass').length,checks,sourceHashes,generated,externalGates:{nativeMicrosoftWord:'not run',browserPDF:'root-owned review'}};
await fs.writeFile(path.join(out,'verification.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({suite:result.suite,total:result.total,passed:result.passed,out}));if(result.passed!==result.total)process.exitCode=1;
