#!/usr/bin/env node
// Source-level pagination behavior with synthetic geometry, never a browser,
// CSS, font or native-print acceptance claim. The actual paginator is executed.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {createHash,webcrypto as crypto} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import * as QUESTION_PLAN from '../cloudflare/published81/wisaa/question-plan.mjs';

const project=path.resolve(import.meta.dirname,'..');
const input=path.join(project,'cloudflare/published81/wisaa/visual-assets/wisaa-create-pdf.js');
const source=await fs.readFile(input,'utf8');
const printSource=await fs.readFile(path.join(project,'cloudflare/published81/wisaa/create-print.js'),'utf8');
const output=path.resolve(process.argv[2]||path.join(project,'../evidence/r126/pagination'));
const checks=[];

class Node {
  constructor(tag,text='',capacity=600,rowHeight=24){this.tagName=tag.toUpperCase();this.nodeType=tag==='#text'?3:1;this.childNodes=[];this.parentNode=null;this.attrs={};this._text=text;this.className='';this.style={setProperty(k,v){this[k]=String(v);}};this.fixedHeight=0;this.capacity=capacity;this.rowHeight=rowHeight;this.complete=true;this.naturalWidth=1;}
  get children(){return this.childNodes.filter(n=>n.nodeType===1);}
  get textContent(){return this._text+this.childNodes.map(n=>n.textContent).join('');}
  set textContent(v){this.childNodes.slice().forEach(n=>n.remove());this._text=String(v??'');}
  get classList(){const n=this;return {contains(c){return n.className.split(/\s+/).includes(c);},add(...v){n.className=[...new Set([...n.className.split(/\s+/).filter(Boolean),...v])].join(' ');},remove(...v){n.className=n.className.split(/\s+/).filter(c=>!v.includes(c)).join(' ');},toggle(c,force){const on=force===undefined?!this.contains(c):!!force;if(on)this.add(c);else this.remove(c);return on;}};}
  setAttribute(k,v){if(k==='class')this.className=String(v);else this.attrs[k]=String(v);}
  getAttribute(k){return k==='class'?this.className:this.attrs[k]??null;}
  hasAttribute(k){return k==='class'?!!this.className:Object.hasOwn(this.attrs,k);}
  get clientWidth(){return 794;}
  removeAttribute(k){delete this.attrs[k];if(k==='id')delete this.id;if(k==='hidden')this.hidden=false;}
  appendChild(n){n.remove();n.parentNode=this;this.childNodes.push(n);return n;}
  insertBefore(n,ref){if(ref==null)return this.appendChild(n);assert.ok(this.childNodes.includes(ref));n.remove();n.parentNode=this;this.childNodes.splice(this.childNodes.indexOf(ref),0,n);return n;}
  append(...nodes){nodes.forEach(n=>this.appendChild(typeof n==='string'?new Node('#text',n,this.capacity,this.rowHeight):n));}
  remove(){if(this.parentNode)this.parentNode.childNodes=this.parentNode.childNodes.filter(n=>n!==this);this.parentNode=null;}
  contains(n){return n===this||this.childNodes.some(c=>c.contains(n));}
  matches(selector){return selector.split(',').some(part=>{const s=part.trim();const tag=s.match(/^[A-Za-z][\w-]*/)?.[0];if(tag&&tag.toUpperCase()!==this.tagName)return false;for(const c of s.matchAll(/\.([\w-]+)/g))if(!this.classList.contains(c[1]))return false;for(const a of s.matchAll(/\[([^=\]]+)(?:="?([^"\]]+)"?)?\]/g)){if(this.getAttribute(a[1])==null)return false;if(a[2]!=null&&this.getAttribute(a[1])!==a[2])return false;}return true;});}
  querySelectorAll(selector){const out=[];const visit=n=>{for(const c of n.children){if(c.matches(selector))out.push(c);visit(c);}};visit(this);return out;}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  cloneNode(deep){const n=new Node(this.tagName,this._text,this.capacity,this.rowHeight);n.nodeType=this.nodeType;n.className=this.className;n.attrs={...this.attrs};n.fixedHeight=this.fixedHeight;for(const k of ['hidden','id','src','complete','naturalWidth'])if(this[k]!==undefined)n[k]=this[k];if(deep)this.childNodes.forEach(c=>n.appendChild(c.cloneNode(true)));return n;}
  get tBodies(){return this.children.filter(n=>n.tagName==='TBODY');}
  get rows(){return this.children.filter(n=>n.tagName==='TR');}
  addEventListener(){}
  decode(){return Promise.resolve();}
  get height(){if(this.hidden)return 0;return this.fixedHeight||(this.classList.contains('cp-sec-r2')?this.rowHeight:this.children.reduce((n,c)=>n+c.height,0));}
  get clientHeight(){return this.classList.contains('cp-pdf-content')?this.capacity:this.height;}
  get scrollHeight(){return this.height;}
  getBoundingClientRect(){const siblings=this.parentNode?.children||[];const top=(this.parentNode?.getBoundingClientRect().top||0)+siblings.slice(0,siblings.indexOf(this)).reduce((n,c)=>n+c.height,0);return {top,bottom:top+this.height,left:0,right:794,width:794,height:this.height};}
}

function environment({capacity=600,rowHeight=24,printPage=false}={}){
  const element=(tag,cls='',text='',height=0)=>{const n=new Node(tag,text,capacity,rowHeight);n.className=cls;n.fixedHeight=height;return n;};
  const document={createElement:tag=>element(tag),getElementById:()=>null,fonts:{ready:Promise.resolve()},body:element('body'),head:element('head'),title:'Local source fixture',readyState:'complete',addEventListener(){}};
  const holder=element('div');document.body.append(holder);
  const status=element('p'),events=new Map();
  const dispatch=type=>{for(const callback of events.get(type)||[])callback();};
  const window={addEventListener(type,callback){events.set(type,[...(events.get(type)||[]),callback]);},print(){dispatch('beforeprint');}};
  if(printPage){holder.id='cp-root';document.body.append(status);document.getElementById=id=>id==='cp-root'?holder:id==='cp-pdf-status'?status:null;}
  const context=vm.createContext({window,document,URL,URLSearchParams,TextEncoder,Uint8Array,Map,WeakMap,location:{search:'',href:'https://fixture.invalid/'},setTimeout});
  vm.runInContext(source,context);
  return {window,document,element,holder,status,dispatch,context};
}
// Same fixed-height DOM as V13. Generate a real student job in an isolated
// popup session through the current sender. Stub only measured faces, the
// wizard preconditions, print preferences, and font availability.
const wizard=await fs.readFile(path.join(project,'cloudflare/published81/wisaa/create-wizard.js'),'utf8');
const senderStart=wizard.indexOf('var MAP_TYPES ='), senderEnd=wizard.indexOf('function hasRegisteredSourceQuestions(',senderStart);
assert.ok(senderStart>=0 && senderEnd>senderStart);
const PRINT_STORE='wisaa_create_print_v1';
function storage() {
  const entries=new Map();
  return {getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,String(v)),removeItem:k=>entries.delete(k)};
}
const deliveries=[];
async function installPrintMeasurement(e,papers){
  const sessionStorage=storage(),localStorage=storage(),openerStorage=storage();
  const sheets=papers.map((paper,index)=>({index,title:'ورقة تجريبية '+index,items:questionIds(paper).map(id=>({
    id,type:'mcq',stem:id,answerKey:'PRIVATE',options:['A','B','C','D'].map(text=>({id:text,text})),
  }))}));
  const contentVersionId=createHash('sha256').update(JSON.stringify(sheets)).digest('hex');
  for(const sheet of sheets) sheet.contentVersionId=contentVersionId;
  const sender={PRINT_STORE,crypto,QUESTION_PLAN,copyQuestionData:QUESTION_PLAN.copyQuestionRecord,
    localStorage,sessionStorage:openerStorage,assertBlueprintReviewed(){},assertPointsConsistent(){},
    printOpts:role=>{assert.equal(role,'student');return {contentVersionId,orientation:'portrait',font:'majalla'};}};
  vm.runInNewContext(wizard.slice(senderStart,senderEnd),sender);
  const jobId=sender.storePrint(sheets,false,{sessionStorage,location:{href:'about:blank'}});
  const raw=sessionStorage.getItem(PRINT_STORE),job=JSON.parse(raw);
  assert.equal(job.role,'student');assert.equal(job.jobId,jobId);assert.equal(job.version,contentVersionId);
  assert.equal(job.keyOnly,false);assert.equal(job.withKey,false);
  assert.ok(job.sheets.every(sheet=>sheet.contentVersionId===job.version));
  assert.doesNotMatch(raw,/PRIVATE|answerKey/);
  const location=new URL('https://fixture.invalid/wisaa/create/print#handoff='+jobId);
  const history={replaceState(_state,_title,url){
    assert.equal(url,location.pathname+location.search);location.hash='';
  }};
  Object.assign(e.context,{location,history,sessionStorage,localStorage});
  const renderOrder=[],fontCalls=[];
  Object.assign(e.window,{location,history,
    WisaaExamFonts:{async requireRendered(font){fontCalls.push(font);},async check(font){assert.equal(font,'majalla');return {warning:''};}},
    WisaaPaper:{render(sheet){
      const face=papers[sheet.index];
      assert.deepEqual(Array.from(sheet.items,q=>q.id),questionIds(face));
      renderOrder.push(sheet.index);return face;
    },digits:value=>String(value)}});
  vm.runInContext(printSource,e.context);
  await e.document.fonts.ready;await Promise.resolve();
  assert.equal(sessionStorage.getItem(PRINT_STORE),null);
  assert.equal(localStorage.getItem(PRINT_STORE),null);
  assert.equal(openerStorage.getItem(PRINT_STORE),null);
  assert.equal(location.hash,'');
  assert.deepEqual(renderOrder,papers.map((_,i)=>i));
  assert.deepEqual(fontCalls,['majalla']);
  assert.ok(!e.window.WisaaPrintBlocked);
  deliveries.push({role:job.role,version:job.version,papers:renderOrder.length,consumed:true});
}
function paper(e,sections,{prefix='sample',lang='ar',headerHeight=50,continuationHeight=50,closingHeight=20}={}){
  const p=e.element('article','cp-paper');p.setAttribute('data-document-code',prefix);p.setAttribute('data-digits-mode','en');
  const head=e.element('div','cp-header',prefix+' header',headerHeight);head.appendChild(e.element('span','', '1'));head.children[0].setAttribute('data-pages-val','');p.appendChild(head);
  const cont=e.element('div','cp-continuation-template cp-continuation-header','DOCUMENT-CONTINUATION',continuationHeight);cont.hidden=true;p.appendChild(cont);
  const body=e.element('div','cp-saudi-body');p.appendChild(body);
  const ids=[];
  for(const [sectionIndex,section] of sections.entries()){
    const banner=e.element('div','cp-sec-banner','',20);if(lang==='en')banner.setAttribute('dir','ltr');
    const row=e.element('div','cp-sec-r1');row.append(e.element('strong','',section.title),e.element('span','cp-sec-earned','Score'),e.element('span','cp-sec-max','8 marks'));
    banner.appendChild(row);const instruction=e.element('div','cp-sec-r2');instruction.append(e.element('span','cp-sec-inst','Instruction'),e.element('span','cp-sec-breakdown','4 × 2 = 8'));banner.appendChild(instruction);
    if(section.wordBank)banner.appendChild(e.element('div','cp-word-bank',section.wordBank,12));
    body.appendChild(banner);const list=e.element('ol','cp-qs');body.appendChild(list);
    section.heights.forEach((height,index)=>{const id=prefix+'-'+sectionIndex+'-'+index;ids.push(id);const q=e.element('li','cp-q','',height);q.setAttribute('data-qid',id);q.append(e.element('p','cp-q-stem',id));const options=e.element('ol','cp-opts');for(const label of ['A','B','C','D'])options.append(e.element('li','cp-opt',label+'-'+id));q.append(options);list.appendChild(q);});
  }
  p.appendChild(e.element('div','cp-closing','END',closingHeight));e.holder.appendChild(p);return {paper:p,ids};
}
const questionIds=p=>p.querySelectorAll('.cp-q').map(n=>n.getAttribute('data-qid'));
const serialize=n=>({tag:n.tagName,text:n._text,attrs:n.attrs,classes:n.className,hidden:n.hidden,children:n.children.map(serialize)});
function assertIntegrity(pages,ids){
  assert.deepEqual(pages.flatMap(questionIds),ids);
  for(const page of pages){const content=page.querySelector('.cp-pdf-content');assert.ok(content.scrollHeight<=content.clientHeight+1);for(const q of page.querySelectorAll('.cp-q'))assert.equal(q.querySelectorAll('.cp-opt').length,4);}
  for(const context of pages.flatMap(p=>p.querySelectorAll('.cp-sec-continuation'))){assert.equal(context.querySelectorAll('.cp-sec-earned,.cp-sec-max,.cp-sec-breakdown').length,0);assert.ok(!context.textContent.includes('4 × 2'));}
}
async function check(id,name,run){try{const detail=await run();checks.push({id,name,passed:true,detail});console.log('PASS '+id+' '+name);}catch(error){checks.push({id,name,passed:false,error:String(error.stack||error)});console.error('FAIL '+id+' '+error.message);}}

for(const lang of ['ar','en'])await check('SECTION-V13-'+lang,'Repeated section context survives balancing in '+lang,async()=>{
  const e=environment(),title=lang==='ar'?'السؤال الثالث : أكمل الفراغ':'Question 3: Complete the blanks';
  const f=paper(e,[{title,heights:[80,80,350,20,20,20,20],wordBank:'red · blue'}],{lang});const before=JSON.stringify(serialize(f.paper));
  const result=await e.window.WisaaPrintPages.paginatePreview(e.holder),pages=e.holder.querySelectorAll('.cp-pdf-sheet');assert.equal(result.pages,2);assert.deepEqual(pages.map(p=>questionIds(p).length),[2,5]);assertIntegrity(pages,f.ids);
  assert.equal(pages[0].querySelectorAll('.cp-sec-continuation').length,0);const contexts=pages[1].querySelectorAll('.cp-sec-continuation');assert.equal(contexts.length,1);
  const expected=lang==='ar'?'تابع '+title:title+' — continued';assert.equal(contexts[0].querySelector('strong').textContent,expected);assert.equal(contexts[0].getAttribute('dir'),lang==='ar'?'rtl':'ltr');assert.equal(contexts[0].querySelector('.cp-word-bank').textContent,'red · blue');
  assert.equal(pages[1].querySelectorAll('.cp-continuation-header').length,1);assert.equal(pages.flatMap(p=>p.querySelectorAll('.cp-sec-max')).length,1);assert.equal(JSON.stringify(serialize(f.paper)),before);
  return {pages:2,questionsPerPage:[2,5],continuedHeading:expected,sourceUnchanged:true};
});
await check('SECTION-V13-boundary','The balanced boundary uses the actual first question section, not the next original banner',async()=>{
  const e=environment(),f=paper(e,[{title:'السؤال الثالث : أكمل الفراغ',heights:[80,80,350]},{title:'السؤال الرابع : الإجابة القصيرة',heights:[20,20,20]}]);
  await e.window.WisaaPrintPages.paginatePreview(e.holder);const pages=e.holder.querySelectorAll('.cp-pdf-sheet');assert.equal(pages.length,2);assert.deepEqual(pages.map(p=>questionIds(p).length),[2,4]);assertIntegrity(pages,f.ids);
  assert.equal(pages[1].querySelector('.cp-sec-continuation').querySelector('strong').textContent,'تابع السؤال الثالث : أكمل الفراغ');
  const originals=pages[1].querySelectorAll('.cp-sec-banner').filter(n=>!n.classList.contains('cp-sec-continuation'));assert.equal(originals.length,1);assert.equal(originals[0].querySelector('strong').textContent,'السؤال الرابع : الإجابة القصيرة');
  return {contextSection:3,nextOriginalSection:4};
});
await check('SECTION-V13-new-section','A new section moved intact to the next page has no false continuation label',async()=>{
  const e=environment(),f=paper(e,[{title:'السؤال الأول',heights:[480]},{title:'السؤال الثاني',heights:[200]}]);await e.window.WisaaPrintPages.paginatePreview(e.holder);const pages=e.holder.querySelectorAll('.cp-pdf-sheet');assert.equal(pages.length,2);assertIntegrity(pages,f.ids);assert.equal(pages.flatMap(p=>p.querySelectorAll('.cp-sec-continuation')).length,0);assert.equal(pages[1].querySelector('.cp-sec-banner').querySelector('strong').textContent,'السؤال الثاني');return {falseContinuationLabels:0};
});
await check('SECTION-V13-context-height','Context height participates in overflow; an impossible continuation preserves the source and stops',async()=>{
  const e=environment({capacity:400,rowHeight:110}),f=paper(e,[{title:'السؤال الأول : سؤال طويل',heights:[200,300]}],{headerHeight:30});await assert.rejects(()=>e.window.WisaaPrintPages.paginatePreview(e.holder),/لا يتسع|أطول/);assert.ok(e.holder.contains(f.paper));assert.deepEqual(questionIds(e.holder),f.ids);assert.equal(e.document.body.querySelectorAll('.cp-pdf-workspace').length,0);return {clippedQuestions:0,sourcePreserved:true};
});
await check('SECTION-V13-collection','Collection numbering remains global across papers with section continuation',async()=>{
  const e=environment({capacity:400});e.holder.setAttribute('data-collection-page-scope','bundle');const a=paper(e,[{title:'السؤال الأول : الكسور',heights:[160,160,160]}],{prefix:'a',headerHeight:30});const b=paper(e,[{title:'السؤال الأول : العلوم',heights:[160,160,160]}],{prefix:'b',headerHeight:30});await e.window.WisaaPrintPages.paginatePreview(e.holder);const pages=e.holder.querySelectorAll('.cp-pdf-sheet');assert.equal(pages.length,4);assertIntegrity(pages,[...a.ids,...b.ids]);assert.deepEqual(pages.map(p=>p.querySelector('.cp-pdf-page-footer').children[2].textContent),['1 / 4','2 / 4','3 / 4','4 / 4']);assert.ok(pages.flatMap(p=>p.querySelectorAll('[data-pages-val]')).every(n=>n.textContent==='4'));return {pages:4,numbering:'global'};
});
await check('SECTION-V13-limit','The 64-page limit remains enforced without losing original questions',async()=>{
  const e=environment({capacity:100}),p=e.element('article','cp-paper'),list=e.element('ol','cp-qs');p.appendChild(list);for(let i=0;i<65;i++){const q=e.element('li','cp-q','Question '+i,60);q.setAttribute('data-qid','limit-'+i);list.appendChild(q);}e.holder.appendChild(p);await assert.rejects(()=>e.window.WisaaPrintPages.paginatePreview(e.holder),/64 صفحة/);assert.ok(e.holder.contains(p));assert.equal(questionIds(e.holder).length,65);assert.equal(e.document.body.querySelectorAll('.cp-pdf-workspace').length,0);return {limit:64,sourceQuestions:65};
});

await check('SECTION-V13-count-native','Native beforeprint and cleanup retain the measured five-page count instead of the legacy estimate of four',async()=>{
  const e=environment({capacity:850,printPage:true});
  const f=paper(e,[{title:'السؤال الأول : أسئلة متعددة',heights:Array(20).fill(170)}]);
  await installPrintMeasurement(e,[f.paper]);
  assert.equal(f.paper.getAttribute('data-measured-pages'),'4','The regression must start with a competing legacy estimate');
  assert.equal(f.paper.querySelector('[data-pages-val]').textContent,'4');
  await e.window.WisaaDirectPdf.printText();
  const workspace=e.document.body.querySelector('.cp-pdf-text-print'),pages=workspace.querySelectorAll('.cp-pdf-sheet');
  assert.equal(pages.length,5);assertIntegrity(pages,f.ids);
  assert.ok(e.status.textContent.startsWith('جاهز: 5 صفحات.'));
  assert.equal(f.paper.getAttribute('data-paginated-pages'),'5');
  assert.equal(f.paper.getAttribute('data-measured-pages'),'5');
  assert.equal(f.paper.querySelector('[data-pages-val]').textContent,'5');
  e.dispatch('afterprint');assert.equal(e.document.body.querySelectorAll('.cp-pdf-text-print').length,0);
  for(let i=0;i<3;i++){e.window.WisaaPrintMeasure();e.dispatch('beforeprint');}
  assert.equal(f.paper.querySelector('[data-pages-val]').textContent,'5');
  assert.equal(f.paper.getAttribute('data-measured-pages'),'5');
  assert.deepEqual(questionIds(e.holder),f.ids);assert.ok(e.holder.contains(f.paper));
  return {synthetic:true,questions:20,legacyEstimate:4,paginated:5,headerAfterCleanup:5,status:'جاهز: 5 صفحات',nativeFileSaved:false};
});
await check('SECTION-V13-count-preview','Legacy print callbacks preserve the full-document count on each measured preview page',async()=>{
  const e=environment({capacity:850,printPage:true});
  const f=paper(e,[{title:'السؤال الأول',heights:Array(20).fill(170)}]);await installPrintMeasurement(e,[f.paper]);
  const result=await e.window.WisaaPrintPages.paginatePreview(e.holder);assert.equal(result.pages,5);
  const pages=e.holder.querySelectorAll('.cp-pdf-sheet');assertIntegrity(pages,f.ids);
  e.window.WisaaPrintMeasure();e.dispatch('beforeprint');
  assert.ok(pages.every(page=>page.getAttribute('data-measured-pages')==='5'&&page.getAttribute('data-paginated-pages')==='5'));
  assert.ok(pages.flatMap(page=>page.querySelectorAll('[data-pages-val]')).every(value=>value.textContent==='5'));
  assert.deepEqual(pages.map(page=>page.querySelector('.cp-pdf-page-footer').children[2].textContent),['1 / 5','2 / 5','3 / 5','4 / 5','5 / 5']);
  return {previewPages:5,headersAfterBeforeprint:5,footerNumberingPreserved:true};
});
await check('SECTION-V13-count-scope','Native page-count retention respects independent forms and both collection scopes',async()=>{
  const results=[];
  for(const scope of ['', 'bundle', 'resource']){
    const e=environment({capacity:850,printPage:true});if(scope)e.holder.setAttribute('data-collection-page-scope',scope);
    const a=paper(e,[{title:'السؤال الأول',heights:Array(5).fill(170)}],{prefix:'form-a'}),b=paper(e,[{title:'السؤال الأول',heights:Array(9).fill(170)}],{prefix:'form-b'});
    await installPrintMeasurement(e,[a.paper,b.paper]);
    const result=await e.window.WisaaDirectPdf.prepareText();assert.equal(result.pages,5);
    const expected=scope?['5','5']:['2','3'];
    assert.deepEqual([a.paper,b.paper].map(p=>p.querySelector('[data-pages-val]').textContent),expected);
    const pages=e.document.body.querySelector('.cp-pdf-text-print').querySelectorAll('.cp-pdf-sheet');assertIntegrity(pages,[...a.ids,...b.ids]);
    assert.deepEqual(pages.map(page=>page.querySelector('.cp-pdf-page-footer').children[2].textContent),scope?['1 / 5','2 / 5','3 / 5','4 / 5','5 / 5']:['1 / 2','2 / 2','1 / 3','2 / 3','3 / 3']);
    e.dispatch('afterprint');e.window.WisaaPrintMeasure();
    assert.deepEqual([a.paper,b.paper].map(p=>p.querySelector('[data-pages-val]').textContent),expected);
    results.push({scope:scope||'independent forms',headerCounts:expected});
  }
  return {cases:results};
});
await check('SECTION-V13-count-language','Native ready status uses the Arabic singular, dual, plural and eleven-page forms',async()=>{
  const examples=[[1,'صفحة واحدة'],[2,'صفحتان'],[3,'3 صفحات'],[5,'5 صفحات'],[10,'10 صفحات'],[11,'11 صفحة']];
  for(const [count,label] of examples){
    const e=environment({capacity:600,printPage:true});paper(e,[{title:'السؤال الأول',heights:Array(count).fill(450)}]);
    await e.window.WisaaDirectPdf.printText();assert.equal(e.holder.getAttribute('data-native-pdf-pages'),String(count));
    assert.ok(e.status.textContent.startsWith('جاهز: '+label+'.'),e.status.textContent);
    assert.ok(e.status.textContent.includes('لم يُحفظ الملف حتى تؤكد الحفظ هناك'));
    e.dispatch('afterprint');
  }
  return {examples:Object.fromEntries(examples),nativeFileSaved:false};
});

await fs.mkdir(output,{recursive:true});
// Keep the original cases and every historical assertion byte-for-byte.
const historical=await fs.readFile(path.join(project,'scripts/check-wisaa-section-continuation-v13.mjs'),'utf8');
const thisSuite=await fs.readFile(import.meta.filename,'utf8');
const cases=text=>text.slice(text.indexOf('function paper(e,sections,'),text.indexOf('await fs.mkdir(output,'));
assert.ok(cases(historical).length>0);
assert.equal(cases(thisSuite),cases(historical));
// Run the unchanged paper suite, including its native-staging and CSS checks.
const paperOutput=path.join(output,'paper');
execFileSync(process.execPath,[path.join(project,'scripts/check-wisaa-paper-v10.mjs'),paperOutput],{stdio:'inherit'});
const paperReceipt=JSON.parse(await fs.readFile(path.join(paperOutput,'receipt.json'),'utf8'));
assert.equal(paperReceipt.summary.failed,0);
assert.ok(paperReceipt.checks.some(c=>c.id==='PAPER-NATIVE-STAGING' && c.status==='pass'));
assert.ok(paperReceipt.summary.passed>=28);
const receipt={schema:'wisaa.pagination.r126',paper:paperReceipt.summary,deliveries,wizardSha256:createHash('sha256').update(wizard).digest('hex'),scope:'Actual source paginator and print measurement callbacks; synthetic DOM and fixed heights only. No browser, CSS, font, saved native PDF, native Word, build or deployment acceptance.',sourceSha256:createHash('sha256').update(source).digest('hex'),printSourceSha256:createHash('sha256').update(printSource).digest('hex'),passed:checks.filter(c=>c.passed).length,total:checks.length,checks};
await fs.writeFile(path.join(output,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');
console.log(JSON.stringify({passed:receipt.passed,total:receipt.total,receipt:path.join(output,'receipt.json')}));
if(receipt.passed!==receipt.total || receipt.total!==11 || deliveries.length!==5)process.exitCode=1;
