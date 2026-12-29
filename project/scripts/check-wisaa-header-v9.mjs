#!/usr/bin/env node
// Source-level document contracts. The synthetic DOM geometry below tests the
// pagination algorithm, not a browser, native Word, fonts, or visual fidelity.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {parseLogoDataUrl,buildExamSheetDocx, buildExamKeyDocx, extractDocxXmlEntries,
  normalizeSaudiPrintOpts, resolveHeaderSettings} from '../cloudflare/published81/wisaa/docx-export.mjs';

const project=path.resolve(import.meta.dirname,'..');
const sourceDir=path.join(project,'cloudflare/published81/wisaa');
const output=path.resolve(process.argv[2] || path.join(project,'../evidence/v9/header'));
await fs.mkdir(output,{recursive:true});
const paperSource=await fs.readFile(path.join(sourceDir,'create-paper.js'),'utf8');
const pdfSource=await fs.readFile(path.join(sourceDir,'visual-assets/wisaa-create-pdf.js'),'utf8');
const checks=[];
async function check(id,name,run) {
  try {const detail=await run(); checks.push({id,name,status:'pass',detail:detail||'ok'}); console.log('PASS '+id+' '+name);}
  catch(error) {checks.push({id,name,status:'fail',error:String(error.stack||error)}); console.error('FAIL '+id+' '+error.message);}
}
const plain=value=>JSON.parse(JSON.stringify(value));
const xmlText=xml=>String(xml).replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"');

class Node {
  constructor(tag,text='') {this.tagName=tag.toUpperCase();this.nodeType=tag==='#text'?3:tag==='#fragment'?11:1;this.childNodes=[];this.parentNode=null;this.attrs={};this._text=text;this.className='';this.fixedHeight=0;this.style={setProperty(){}};this.complete=true;this.naturalWidth=1;}
  get children(){return this.childNodes.filter(n=>n.nodeType===1);}
  get textContent(){return this._text+this.childNodes.map(n=>n.textContent).join('');}
  set textContent(value){this.childNodes.slice().forEach(n=>n.remove());this._text=String(value??'');}
  get classList(){const node=this;return {contains(c){return node.className.split(/\s+/).includes(c);},add(...cs){node.className=[...new Set([...node.className.split(/\s+/).filter(Boolean),...cs])].join(' ');},remove(...cs){node.className=node.className.split(/\s+/).filter(c=>!cs.includes(c)).join(' ');}};}
  setAttribute(k,v){if(k==='class')this.className=String(v);else this.attrs[k]=String(v);}
  getAttribute(k){return k==='class'?this.className:this.attrs[k]??null;}
  hasAttribute(k){return k==='class'?this.className!=='' : Object.hasOwn(this.attrs,k);}
  removeAttribute(k){delete this.attrs[k];if(k==='id')delete this.id;if(k==='hidden')this.hidden=false;}
  appendChild(node){if(node.nodeType===11){node.childNodes.slice().forEach(n=>this.appendChild(n));return node;}node.remove();node.parentNode=this;this.childNodes.push(node);return node;}
  insertBefore(node,ref){if(ref==null)return this.appendChild(node);if(!this.childNodes.includes(ref))throw new Error('NotFoundError');node.remove();node.parentNode=this;this.childNodes.splice(this.childNodes.indexOf(ref),0,node);return node;}
  append(...nodes){nodes.forEach(n=>this.appendChild(typeof n==='string'?new Node('#text',n):n));}
  remove(){if(this.parentNode)this.parentNode.childNodes=this.parentNode.childNodes.filter(n=>n!==this);this.parentNode=null;}
  contains(node){return node===this || this.childNodes.some(c=>c.contains(node));}
  matches(selector){return selector.split(',').some(part=>{const s=part.trim();const tag=s.match(/^[A-Za-z][\w-]*/)?.[0];if(tag&&tag.toUpperCase()!==this.tagName)return false;for(const c of s.matchAll(/\.([\w-]+)/g))if(!this.classList.contains(c[1]))return false;for(const a of s.matchAll(/\[([^=\]]+)(?:="?([^"\]]+)"?)?\]/g)){if(this.getAttribute(a[1])==null)return false;if(a[2]!=null&&this.getAttribute(a[1])!==a[2])return false;}return true;});}
  querySelectorAll(selector){const result=[];const visit=node=>{for(const child of node.children){if(child.matches(selector))result.push(child);visit(child);}};visit(this);return result;}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  cloneNode(deep){const n=new Node(this.tagName,this._text);n.nodeType=this.nodeType;n.className=this.className;n.attrs={...this.attrs};Object.assign(n.style,this.style);n.fixedHeight=this.fixedHeight;for(const k of ['hidden','id','src','alt','title','complete','naturalWidth'])if(this[k]!==undefined)n[k]=this[k];if(deep)this.childNodes.forEach(c=>n.appendChild(c.cloneNode(true)));return n;}
  get tBodies(){return this.children.filter(n=>n.tagName==='TBODY');}
  get rows(){return this.children.filter(n=>n.tagName==='TR');}
  decode(){return Promise.resolve();}
  addEventListener(){}
  // Explicit synthetic budgets: these are not measurements of production CSS.
  get height(){if(this.hidden)return 0;if(this.fixedHeight)return this.fixedHeight;if(this.classList.contains('cp-continuation-header'))return 50;if(this.classList.contains('cp-sec-continuation'))return 20;return this.children.reduce((sum,n)=>sum+n.height,0);}
  get clientHeight(){return this.classList.contains('cp-pdf-content')?600:this.height;}
  get scrollHeight(){return this.height;}
  getBoundingClientRect(){const siblings=this.parentNode?.children||[];const top=(this.parentNode?.getBoundingClientRect().top||0)+siblings.slice(0,siblings.indexOf(this)).reduce((sum,n)=>sum+n.height,0);return {top,bottom:top+this.height,left:0,right:794,width:794,height:this.height};}
}
function environment() {
  const document={createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t),createTextNode:t=>new Node('#text',String(t)),createDocumentFragment:()=>new Node('#fragment'),getElementById:()=>null,fonts:{ready:Promise.resolve()},body:new Node('body'),head:new Node('head'),title:'Local fixture',readyState:'complete',addEventListener(){}};
  const window={};const sandbox={window,document,URL,URLSearchParams,TextEncoder,Uint8Array,Map,WeakMap,location:{search:'',href:'https://local.example/create'},setTimeout};
  const context=vm.createContext(sandbox);vm.runInContext(paperSource,context);vm.runInContext(pdfSource,context);
  return {document,window,paper:window.WisaaPaper};
}
const env=environment();
const questions=Array.from({length:8},(_,i)=>({id:'header-fixture-'+(i+1),type:'mcq',stem:'سؤال تجريبي '+(i+1)+' لاختبار تخطيط الورقة.',options:['الخيار الأول','الخيار الثاني','الخيار الثالث','الخيار الرابع'],correctIndex:i%4,answerKey:['الخيار الأول','الخيار الثاني','الخيار الثالث','الخيار الرابع'][i%4],points:2.5,pointsExplicit:true}));
const modelId='wsdoc_abcdefghijklmnopqrstuv_v_1234567890abcdef';
const sheet={title:'اختبار شهري تجريبي في العلوم والمهارات التطبيقية — مراجعة شاملة',subjectLabel:'العلوم',gradeLabel:'السادس الابتدائي',termLabel:'الفصل الدراسي الأول',formLabel:'أ',modelId,items:questions};
const base={font:'naskh',header:'saudi',headerLayout:'school',scoreTableMode:'sections',coverMode:'inline',headerLanguage:'ar',closingSignatures:false,ministry:false,basmala:true,school:'مدرسة التجربة المحلية',subject:'العلوم',grade:'السادس الابتدائي',term:'الفصل الدراسي الأول',year:'1448',round:'الدور الأول',period:'الثانية',duration:'45 دقيقة',digits:'en',total:20,color:'bw',forms:2,showFormBadge:true};
// Valid 1x1 RGBA fixture. The old image fails IDAT integrity checks.
const tinyLogo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMwX1X8HwAExAJUzJeRzQAAAABJRU5ErkJggg==';
function render(extra={},changed=sheet){return env.paper.render(changed,{...base,...extra});}
function makeDoc(extra={},forms=[{label:'أ',questions}],key=false){const opts=normalizeSaudiPrintOpts({...base,...extra});return (key?buildExamKeyDocx:buildExamSheetDocx)({title:sheet.title,metaLine:'السادس الابتدائي · العلوم',modelId,forms,opts});}
function entries(bytes){return extractDocxXmlEntries(bytes);}
const fields=['headerLayout','scoreTableMode','coverMode','headerLanguage','closingSignatures'];

await check('HEADER-01','Browser and DOCX option contracts agree; new settings override legacy independently',()=>{
  let count=0;
  const inputs=[{}, {hdr:'full'}, {hdr:'simple'}, {mirror:'detailed'}, {sigTable:'false'}, {sigTable:null}, {clicheTemplate:'',mirror:'detailed'}, {headerLayout:'invalid',scoreTableMode:'invalid',mirror:'detailed'}];
  for(const headerLayout of ['school','compact','academic','bilingual','worksheet','collection'])for(const scoreTableMode of ['none','total','sections'])for(const coverMode of ['inline','separate'])for(const headerLanguage of ['ar','en'])inputs.push({...base,headerLayout,scoreTableMode,coverMode,headerLanguage,mirror:'compact',clicheTemplate:'detailed'});
  for(const input of inputs){const original=JSON.stringify(input),browser=env.paper.resolveHeaderOptions(input,sheet),word=resolveHeaderSettings(input);for(const field of fields)assert.deepEqual(browser[field],word[field],field+' '+JSON.stringify(input));assert.equal(JSON.stringify(input),original);count++;}
  return {optionCases:count};
});
await check('HEADER-02','Title spans outside the logo column, with no automatic ministry, logo, or blank directorate block',()=>{
  const p=render({duration:'',school:'مدرسة طويلة الاسم للاختبارات العلمية والتربوية والأنشطة التطبيقية '.repeat(3)});
  assert.equal(p.querySelector('.cp-sh-m').querySelector('.cp-title'),null);
  assert.equal(p.querySelector('.cp-sh-titleband').querySelector('.cp-title').textContent,sheet.title);
  assert.equal(p.querySelector('.cp-cliche-t1').getAttribute('dir'),'rtl');
  assert.equal(p.querySelector('.cp-sh-org').children.length,1);
  assert.equal(p.querySelector('.cp-sh-logo'),null);
  assert.ok(!p.textContent.includes('وزارة التعليم'));
  const table=p.querySelector('.cp-reference-masthead');assert.ok(table);
  assert.deepEqual(table.querySelectorAll('col').map(col=>col.style.width),['36%','28%','12%','24%']);
  assert.equal(table.tBodies[0].rows.length,5);
  const duration=table.tBodies[0].rows.find(row=>row.querySelector('th').textContent==='الزمن');
  assert.equal(duration.querySelector('.cp-reference-value').textContent,'........................');
  assert.ok(!table.textContent.includes('45'));
  assert.ok(p.querySelector('.cp-sh-org').textContent.includes('الأنشطة التطبيقية'));
});
await check('HEADER-03','Basmala and uploaded logo survive English questions; absent and invalid logos stay absent',()=>{
  const changed={...sheet,subjectLabel:'English',items:questions.map((q,i)=>({...q,stem:'Choose the correct answer '+(i+1),options:['one','two','three','four']}))};
  const p=render({headerLayout:'bilingual',headerLanguage:'en',logoDataUrl:tinyLogo},changed);
  assert.equal(p.querySelector('.cp-sh-basmala').textContent,'بسم الله الرحمن الرحيم');
  assert.equal(p.querySelector('.cp-sh-basmala').getAttribute('dir'),'rtl');
  assert.equal(p.querySelector('.cp-sh-logo').src,tinyLogo);
  assert.equal(p.querySelector('.cp-q').getAttribute('dir'),'ltr');
  assert.ok(p.querySelector('.cp-cliche-t2').textContent.includes('Student name'));
  assert.ok(p.querySelector('.cp-cliche-t2').textContent.includes('اسم الطالب'));
  assert.ok(p.querySelector('.cp-score-v9').textContent.includes('Allocated marks'));
  const bare=render({basmala:false,logoDataUrl:'https://invalid.example/logo.png'});
  assert.equal(bare.querySelector('.cp-sh-logo'),null);assert.equal(bare.querySelector('.cp-sh-basmala'),null);
});
await check('HEADER-04','Partial selection and independent score modes reflect real weights without changing questions',()=>{
  const selected={...sheet,items:questions.slice(0,3)};
  const p=render({},selected),table=p.querySelector('.cp-score-v9');
  assert.equal(table.querySelector('.cp-sig-tot').children[1].textContent,'7.5');
  assert.equal(p.querySelectorAll('.cp-q').length,3);
  for(const mode of ['none','total','sections']){const changed=render({scoreTableMode:mode},selected);assert.equal(changed.getAttribute('data-header-layout'),'school');assert.deepEqual(changed.querySelectorAll('.cp-q').map(q=>q.getAttribute('data-qid')),selected.items.map(q=>q.id));assert.equal(!!changed.querySelector('.cp-score-v9'),mode==='sections');assert.equal(!!changed.querySelector('.cp-ss-score'),mode==='total');}
  assert.deepEqual(questions.map(q=>q.points),Array(8).fill(2.5));
});
await check('HEADER-05','Cover, continuation and key preserve document identity and question order',()=>{
  const student=render({coverMode:'separate'}),key=env.paper.renderInPlaceKey(sheet,{...base,coverMode:'separate'});
  for(const p of [student,key]){assert.equal(p.querySelectorAll('.cp-cover').length,1);assert.equal(p.querySelectorAll('.cp-cover-break').length,1);assert.equal(p.querySelectorAll('.cp-continuation-template,.cp-continuation-manual').length,0);assert.equal(p.getAttribute('data-header-repeat'),'first-page');assert.equal(p.getAttribute('data-model-id'),modelId);assert.ok(p.querySelector('.cp-cover-code').textContent.includes('…'));assert.equal(p.querySelector('.cp-cover-code').querySelector('bdi').title,modelId);assert.deepEqual(p.querySelectorAll('.cp-q').map(n=>n.getAttribute('data-qid')),questions.map(q=>q.id));}
  assert.equal(student.querySelectorAll('.cp-opt--correct,.cp-ans-inplace').length,0);
  assert.equal(student.querySelectorAll('.cp-closing-sigs').length,0);
  assert.equal(render({closingSignatures:true}).querySelectorAll('.cp-closing-sigs').length,1);
  return {questions:8,total:20,fullIdentityStored:true};
});
assert.equal(parseLogoDataUrl('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZMCsAAAAASUVORK5CYII='),null);
assert.equal(parseLogoDataUrl(tinyLogo).bytes.length,70);
await check('HEADER-06','Bilingual DOCX retains its three-column masthead and full-width title table',async()=>{
  const longSchool='مدرسة الاختبار المحلي ذات الاسم الطويل للعلوم والمهارات والتطبيقات '.repeat(3).trim();
  const bytes=makeDoc({school:longSchool,logoDataUrl:tinyLogo,headerLanguage:'en',headerLayout:'bilingual'}),e=entries(bytes),xml=e['word/document.xml'];
  const tables=[...xml.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>/g)].map(m=>m[0]);
  assert.equal((tables[0].match(/<w:gridCol /g)||[]).length,3);
  assert.ok(tables[0].includes('school-logo'));assert.ok(xmlText(tables[0]).includes('بسم الله الرحمن الرحيم'));
  assert.ok(!xmlText(tables[0]).includes(sheet.title));
  assert.equal((tables[1].match(/<w:gridCol /g)||[]).length,1);assert.ok(xmlText(tables[1]).includes(sheet.title));
  assert.ok(xmlText(tables[0]).includes(longSchool));assert.ok(xmlText(tables[0]).includes('Pages: '));assert.match(tables[0],/NUMPAGES/);
  assert.ok(xmlText(xml).includes('اسم الطالب'));assert.ok(xmlText(xml).includes('Student name'));
  assert.ok(e['docProps/core.xml'].includes(modelId));
  await fs.writeFile(path.join(output,'Header-v9-Bilingual-Student.docx'),bytes);
  return {fixture:'Header-v9-Bilingual-Student.docx',nativeWord:'not-run'};
});
await check('HEADER-07','DOCX cover uses explicit page break and the same identity, with no default footer clutter',async()=>{
  const bytes=makeDoc({coverMode:'separate'}),e=entries(bytes),xml=e['word/document.xml'];
  assert.match(xml,/<w:pageBreakBefore\/>/);assert.ok(xmlText(xml).includes('قبل البدء'));assert.ok(xmlText(xml).includes('عدد الفقرات: 8'));
  assert.ok(!xmlText(e['word/footer1.xml']).includes('للاستخدام المدرسي الداخلي'));assert.ok(!xmlText(xml).includes('التوقيع / الختم'));
  assert.match(e['word/footer1.xml'],/PAGE/);assert.match(e['word/footer1.xml'],/NUMPAGES/);
  assert.ok(!xml.includes('وزارة التعليم'));
  await fs.writeFile(path.join(output,'Header-v9-Cover-Student.docx'),bytes);
  await fs.writeFile(path.join(output,'Header-v9-Cover-Key.docx'),makeDoc({coverMode:'separate',keyStyle:'inplace'},undefined,true));
});
await check('HEADER-08','DOCX multi-form sections keep identity on their first page and correct per-form page fields',async()=>{
  const bytes=makeDoc({coverMode:'separate'},[{label:'أ',questions},{label:'ب',questions:questions.slice().reverse()}]),e=entries(bytes),xml=e['word/document.xml'];
  for(const [part,label] of [['word/header1.xml','أ'],['word/header-s1.xml','ب']]) {
    const header=xmlText(e[part]);assert.ok(header.includes('تابع: '+sheet.title.slice(0,30)));assert.ok(header.includes('العلوم'));assert.ok(header.includes('النموذج '+label));
    assert.match(e[part],/<w:instrText[^>]*>\s*PAGE\s*<\/w:instrText>/);
    assert.ok(!header.includes('اسم الطالب'));
  }
  assert.equal(xmlText(e['word/header2.xml']).trim(),'','The full opening header is rendered in the first-page body only');
  assert.ok(xmlText(xml).includes('النموذج أ'));assert.ok(xmlText(xml).includes('النموذج ب'));
  assert.ok(!xmlText(e['word/footer-s1.xml']).includes('النموذج'));assert.ok(!xmlText(e['word/footer-s1.xml']).includes('اسم الطالب'));assert.match(e['word/footer-s1.xml'],/PAGEREF WisaaFormEnd2/);
  assert.match(xml,/<w:bookmarkStart w:id="9001" w:name="WisaaFormEnd2"\/>/);
  assert.match(xml,/<w:headerReference w:type="default" r:id="rIdHeaderS1"\/>/);
  assert.match(xml,/<w:footerReference w:type="first" r:id="rIdFooterS1"\/>/);
  assert.equal((xml.match(/<w:pgNumType w:start="1"\/>/g)||[]).length,2);
  await fs.writeFile(path.join(output,'Header-v9-Two-Forms.docx'),bytes);
});
await check('HEADER-09','Student/key weights and authored content remain intact in DOCX; legacy internal IDs remain hidden',()=>{
  for(const isKey of [false,true]){const e=entries(makeDoc({keyStyle:isKey?'inplace':'separate'},undefined,isKey));const text=xmlText(e['word/document.xml']);for(const q of questions)assert.ok(text.includes(q.stem),q.id);assert.ok(text.includes('20'));assert.ok(text.includes('2.5'));}
  const e=entries(buildExamSheetDocx({title:'اختبار العلوم — cv_asm_hidden',modelId:'cv_asm_hidden',forms:[{label:'أ',questions}],opts:normalizeSaudiPrintOpts({...base,coverMode:'separate'})}));
  assert.ok(!Object.values(e).join('\n').includes('cv_asm_hidden'));
});

function measuredPaper(e,extra={}) {
  const p=e.paper.render(sheet,{...base,...extra});
  p.querySelectorAll('.cp-header-v9').forEach(n=>n.fixedHeight=60);
  p.querySelectorAll('.cp-sec-banner').forEach(n=>n.fixedHeight=30);
  p.querySelectorAll('.cp-q').forEach(n=>n.fixedHeight=70);
  p.querySelectorAll('.cp-closing').forEach(n=>n.fixedHeight=20);
  p.querySelectorAll('.cp-continuation-header').forEach(n=>n.fixedHeight=50);
  p.querySelectorAll('.cp-cover').forEach(n=>n.fixedHeight=550);
  return p;
}
await check('HEADER-10','Shared paginator counts compact identity and section context in the minimum feasible height gap',async()=>{
  const e=environment(),holder=new Node('div');e.document.body.append(holder);holder.append(measuredPaper(e));
  const result=await e.window.WisaaPrintPages.paginatePreview(holder),pages=holder.querySelectorAll('.cp-pdf-sheet');
  assert.equal(result.pages,2);
  const questionsPerPage=pages.map(p=>p.querySelectorAll('.cp-q').length);
  const heights=pages.map(p=>p.querySelector('.cp-pdf-content').scrollHeight);
  // First page: full header60 + section30. Continuation page: compact
  // identity50 + repeated section context20 + closing20. Both fixed budgets
  // are90, so a [4,4] split is the unique zero-gap solution in this fixture.
  const candidates=Array.from({length:7},(_,i)=>{
    const count=i+1,height=[60+30+count*70,50+20+(8-count)*70+20];
    return {questions:[count,8-count],heights:height,gap:Math.abs(height[0]-height[1])};
  }).filter(candidate=>candidate.heights.every(height=>height<=600));
  const minimumHeightGap=Math.min(...candidates.map(candidate=>candidate.gap));
  assert.equal(minimumHeightGap,0);
  assert.deepEqual(heights,[60+30+questionsPerPage[0]*70,50+20+questionsPerPage[1]*70+20]);
  assert.ok(heights.every(height=>height<=600));
  assert.equal(Math.abs(heights[0]-heights[1]),minimumHeightGap);
  assert.deepEqual(pages.flatMap(p=>p.querySelectorAll('.cp-q').map(q=>q.getAttribute('data-qid'))),questions.map(q=>q.id));
  assert.equal(pages[0].querySelector('.cp-continuation-header'),null);assert.equal(pages[1].querySelectorAll('.cp-continuation-header').length,1);assert.equal(pages[1].querySelectorAll('.cp-pdf-cont').length,0);
  assert.equal(pages[1].querySelector('.cp-pdf-turn').textContent,'');assert.equal(pages[0].querySelector('[data-pages-val]').textContent,'2');
  assert.equal(e.document.head.children.length,0);
  return {geometry:'synthetic; not browser measured',capacity:600,questionsPerPage,heights,minimumHeightGap,equallyOptimal:candidates.filter(candidate=>candidate.gap===minimumHeightGap),vendorScriptsLoaded:0};
});
await check('HEADER-11','A separate cover has no question; following pages carry one compact identity without duplicating the full cover',async()=>{
  const e=environment(),holder=new Node('div');e.document.body.append(holder);holder.append(measuredPaper(e,{coverMode:'separate'}));
  const result=await e.window.WisaaPrintPages.paginatePreview(holder),pages=holder.querySelectorAll('.cp-pdf-sheet');
  assert.equal(result.pages,3);assert.equal(pages[0].querySelectorAll('.cp-q').length,0);assert.equal(pages[0].querySelectorAll('.cp-cover').length,1);
  assert.equal(pages[1].querySelectorAll('.cp-continuation-header').length,1);assert.equal(pages[1].querySelectorAll('.cp-pdf-cont').length,0);assert.equal(pages[1].querySelector('.cp-header-v9'),null);
  assert.deepEqual(pages.flatMap(p=>p.querySelectorAll('.cp-q').map(q=>q.getAttribute('data-qid'))),questions.map(q=>q.id));
  assert.equal(pages[0].querySelector('[data-pages-val]').textContent,'3');
});
await check('HEADER-12','Oversized unit fails without cropping or replacing the original paper',async()=>{
  const e=environment(),holder=new Node('div'),p=measuredPaper(e);e.document.body.append(holder);holder.append(p);p.querySelector('.cp-q').fixedHeight=700;
  await assert.rejects(()=>e.window.WisaaPrintPages.paginatePreview(holder),/لا يتسع|أطول/);
  assert.equal(holder.contains(p),true);assert.equal(holder.querySelectorAll('.cp-q').length,8);assert.equal(e.document.body.querySelectorAll('.cp-pdf-workspace').length,0);
});
await check('HEADER-13','A stale preview cannot overwrite a later request, and repeated calls do not repaginate pages',async()=>{
  const e=environment(),holder=new Node('div');e.document.body.append(holder);let release;e.document.fonts.ready=new Promise(resolve=>release=resolve);holder.append(measuredPaper(e));
  const first=e.window.WisaaPrintPages.paginatePreview(holder);holder.textContent='';const latest=measuredPaper(e,{headerLayout:'academic'});holder.append(latest);const second=e.window.WisaaPrintPages.paginatePreview(holder);release();
  assert.equal((await first).stale,true);assert.equal((await second).pages,2);assert.ok(holder.querySelectorAll('.cp-pdf-sheet').every(p=>p.getAttribute('data-header-layout')==='academic'));
  assert.equal((await e.window.WisaaPrintPages.paginatePreview(holder)).pages,2);assert.equal(e.document.body.querySelectorAll('.cp-pdf-workspace').length,1);
});

await check('HEADER-14','Balanced 20 questions retain four sections and the same score mirror in HTML and DOCX',()=>{
  const mixed=['mcq','true_false','fill_blank','short_answer'].flatMap((type,t)=>Array.from({length:t===0?8:4},(_,i)=>({id:type+'-'+i,type,stem:type==='fill_blank'?'أكمل الفراغ: الماء ........':type==='short_answer'?'فسّر إجابتك كتابةً.':'عبارة تجريبية '+i,options:type==='mcq'?['الأول','الثاني','الثالث','الرابع']:type==='true_false'?['صحيح','خطأ']:[],correctIndex:0,answerKey:type==='fill_blank'?'سائل':type==='short_answer'?'تفسير تجريبي':type==='true_false'?'صحيح':'الأول',points:1})));
  const expected=['الاختيار من متعدد','الصواب والخطأ','أكمل الفراغ','الإجابة القصيرة'];
  const p=render({}, {...sheet,items:mixed}), sections=p.querySelectorAll('.cp-sec-banner'), rows=p.querySelector('.cp-score-v9').tBodies[0].rows;
  assert.equal(sections.length,4);assert.equal(p.querySelectorAll('.cp-q').length,20);
  sections.forEach((sec,i)=>assert.ok(sec.querySelector('strong').textContent.includes(expected[i])));
  assert.ok(sections[2].textContent.includes('أكمل الفراغات التالية:'));
  assert.equal(rows.length,5);expected.forEach((title,i)=>assert.ok(rows[i].children[0].textContent.includes(title)));
  assert.deepEqual(rows.map(row=>row.children[1].textContent),['8','4','4','4','20']);
  assert.ok(rows.slice(0,4).every(row=>row.children[2].textContent===''));
  const xml=entries(makeDoc({},[{label:'أ',questions:mixed}]))['word/document.xml'];
  const text=xmlText(xml);expected.forEach(title=>assert.ok(text.includes(title)));
  assert.ok(text.includes('القسم الثالث : أكمل الفراغ'));assert.ok(text.includes('أكمل الفراغات التالية:'));
  assert.ok(text.includes('الدرجة المخصصة'));assert.ok(text.includes('الدرجة المستحقة'));
  const scoreTable=[...xml.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>/g)].map(m=>m[0]).find(tbl=>xmlText(tbl).includes('الدرجة المخصصة'));
  const cells=[...scoreTable.matchAll(/<w:tr>[\s\S]*?<\/w:tr>/g)].map(row=>[...row[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map(c=>xmlText(c[0])));
  assert.deepEqual(cells.slice(1).map(row=>row[1]),['8','4','4','4','20']);
  return {sections:4,questions:20,allocated:[8,4,4,4],total:20,earnedCells:'blank'};
});
await check('HEADER-15','Wizard loads V9 print CSS after its base styles; screen document rules stay isolated',async()=>{
  const page=await fs.readFile(path.join(sourceDir,'feature-create.mjs'),'utf8');
  const styleLists=[...page.matchAll(/styles:\s*\[([^\]]+)\]/g)].map(match=>[...match[1].matchAll(/'([^']+)'/g)].map(value=>value[1]));
  const wizardStyles=styleLists.filter(list=>list.includes('/wisaa/create-wizard.css'));
  assert.equal(wizardStyles.length,1,'One wizard stylesheet declaration');
  assert.deepEqual(wizardStyles[0].slice(0,3),['/wisaa/create-wizard.css','/wisaa/create-print.css','/assets/wisaa-visuals/wisaa-create-pdf.css']);
  assert.equal(new Set(wizardStyles[0]).size,wizardStyles[0].length,'No duplicated stylesheets');
  assert.ok(wizardStyles[0].includes('/assets/wisaa-visuals/wisaa-reference-media.css'),'Reference-media controls retain their own stylesheet');
  const css=await fs.readFile(path.join(sourceDir,'create-print.css'),'utf8');
  assert.match(css,/body\.cp-body\s*\{/);assert.ok(!/html,\s*body\s*\{/.test(css.slice(0,css.indexOf('@media print'))));
  assert.match(css,/\.cp-header-engine-v9 \.cp-sh-titleband\s*\{[^}]*text-align:center/);
  assert.match(css,/\.cp-header-engine-v9 \.cp-sh-titleband \.cp-title\s*\{[^}]*text-align:inherit/);
  return {scope:'stylesheet loading and selector contract only; computed browser styles are checked separately'};
});

await check('HEADER-16','All nine styles retain one full opening identity, compact continuation identities and number-only footers',async()=>{
  let paginatedCases=0,keyCases=0;
  for(const headerLayout of ['school','compact','administrative','yamal','yamal_alt','academic','bilingual','worksheet','collection']) {
    for(const coverMode of ['inline','separate']) {
      for(const key of [false,true]) {
        const e=environment(),holder=new Node('div');e.document.body.append(holder);
        const opts={...base,headerLayout,coverMode,font:'sans'};
        const p=key?e.paper.renderInPlaceKey(sheet,opts):e.paper.render(sheet,opts);
        p.querySelectorAll('.cp-header-v9').forEach(n=>n.fixedHeight=60);
        p.querySelectorAll('.cp-sec-banner').forEach(n=>n.fixedHeight=30);
        p.querySelectorAll('.cp-q').forEach(n=>n.fixedHeight=70);
        p.querySelectorAll('.cp-closing').forEach(n=>n.fixedHeight=20);
        p.querySelectorAll('.cp-cover').forEach(n=>n.fixedHeight=550);
        holder.append(p);await e.window.WisaaPrintPages.paginatePreview(holder);
        const pages=holder.querySelectorAll('.cp-pdf-sheet');
        assert.ok(pages.length>=2,headerLayout);
        assert.equal(pages.flatMap(page=>page.querySelectorAll('.cp-header-v9')).length,1,headerLayout);
        assert.equal(pages.flatMap(page=>page.querySelectorAll('.cp-cliche-t2')).length,1,headerLayout);
        assert.deepEqual(pages.flatMap(page=>page.querySelectorAll('.cp-q').map(q=>q.getAttribute('data-qid'))),questions.map(q=>q.id));
        for(const [index,page] of pages.entries()) {
          assert.equal(page.getAttribute('data-exam-font'),'sans');
          const footer=page.querySelector('.cp-pdf-page-footer');
          assert.equal(footer.children[0].textContent,'');
          assert.ok(footer.children[2].textContent.includes('/'));
          if(index>0) {
            assert.equal(page.querySelectorAll('.cp-header-v9,.cp-cliche-t2,.cp-title,.cp-pdf-cont').length,0,headerLayout);
            assert.equal(page.querySelectorAll('.cp-continuation-header').length,1,headerLayout);
            const identity=page.querySelector('.cp-continuation-identity').textContent;
            assert.ok(identity.includes(sheet.title.slice(0,30)),headerLayout);
            assert.equal((identity.match(/النموذج/g)||[]).length,1,'One model label per continuation identity');
            assert.equal(identity.includes('مفتاح المعلم'),key,'Only teacher continuation identities carry the key badge');
            assert.equal(page.querySelector('.cp-continuation-page').textContent,'الصفحة '+(index+1)+' من '+pages.length);
          }
        }
        paginatedCases++;
      }
      const p=env.paper.renderKey(sheet,{...base,headerLayout,coverMode,font:'sans'});
      assert.equal(p.getAttribute('data-header-repeat'),'first-page');
      assert.equal(p.getAttribute('data-page-footer'),'numbers-only');
      assert.equal(p.querySelectorAll('.cp-cliche-t2').length,0);
      keyCases++;
    }
  }
  return {paginatedCases,keyCases,geometry:'synthetic; exported files receive a separate visual review'};
});

const files=['create-paper.js','create-print.css','docx-export.mjs','visual-assets/wisaa-create-pdf.js','visual-assets/wisaa-create-pdf.css'];
const sourceHashes={};for(const file of files){const content=await fs.readFile(path.join(sourceDir,file));sourceHashes[file]={bytes:content.length,sha256:createHash('sha256').update(content).digest('hex')};}
const receipt={version:9,scope:'source-level DOM/OOXML and synthetic geometry only',runtime:process.version,sourceHashes,checks,summary:{passed:checks.filter(c=>c.status==='pass').length,failed:checks.filter(c=>c.status==='fail').length},notRun:['Worker build/integration','real browser CSS/font/image pagination','native Microsoft Word 16/365','live services','production deployment'],pdfOutput:'shared pagination for native text print and optional 240dpi image PDF; rendering not invoked by this source suite'};
await fs.writeFile(path.join(output,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');
console.log(JSON.stringify(receipt.summary));
if(receipt.summary.failed)process.exitCode=1;
