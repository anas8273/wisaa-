#!/usr/bin/env node
// V10 paper contracts: source DOM and synthetic geometry only. Actual CSS,
// Arabic shaping and native browser print are verified separately in preview.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {resolveHeaderSettings} from '../cloudflare/published81/wisaa/docx-export.mjs';
const project=path.resolve(import.meta.dirname,'..');
const sourceDir=path.join(project,'cloudflare/published81/wisaa');
const output=path.resolve(process.argv[2] || path.join(project,'../evidence/implementation-v10/paper'));
await fs.mkdir(output,{recursive:true});
const paperSource=await fs.readFile(path.join(sourceDir,'create-paper.js'),'utf8');
const pdfSource=await fs.readFile(path.join(sourceDir,'visual-assets/wisaa-create-pdf.js'),'utf8');
const pdfCssSource=await fs.readFile(path.join(sourceDir,'visual-assets/wisaa-create-pdf.css'),'utf8');
const cssSource=await fs.readFile(path.join(sourceDir,'create-print.css'),'utf8');
const checks=[];
async function check(id,name,run) {
  try {const detail=await run();checks.push({id,name,status:'pass',detail:detail||'ok'});console.log('PASS '+id+' '+name);}
  catch(error) {checks.push({id,name,status:'fail',error:String(error.stack||error)});console.error('FAIL '+id+' '+error.message);}
}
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
function environment(configure) {
  const document={createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t),createTextNode:t=>new Node('#text',String(t)),createDocumentFragment:()=>new Node('#fragment'),getElementById:()=>null,fonts:{ready:Promise.resolve()},body:new Node('body'),head:new Node('head'),title:'Local fixture',readyState:'complete',addEventListener(){}};
  const window={};const sandbox={window,document,URL,URLSearchParams,TextEncoder,Uint8Array,Map,WeakMap,location:{search:'',href:'https://local.example/create'},setTimeout};
  if(configure)configure({document,window});
  const context=vm.createContext(sandbox);vm.runInContext(paperSource,context);vm.runInContext(pdfSource,context);
  return {document,window,paper:window.WisaaPaper};
}
const layouts=['school','compact','administrative','yamal','yamal_alt','academic','bilingual','worksheet','collection'];
const scoreModes=['none','total','sections','administrative','questions'];
const base={font:'naskh',header:'saudi',headerLayout:'school',scoreTableMode:'administrative',coverMode:'inline',headerLanguage:'ar',closingSignatures:false,ministry:false,basmala:true,school:'مدرسة التجربة المحلية',subject:'العلوم',grade:'السادس الابتدائي',term:'الفصل الدراسي الأول',year:'1448',round:'الدور الأول',period:'الثانية',duration:'45 دقيقة',digits:'en',color:'bw',forms:1};
const modelId='wsdoc_abcdefghijklmnopqrstuv_v_1234567890abcdef';
const questions=Array.from({length:8},(_,i)=>({id:'v10-q-'+(i+1),type:'mcq',stem:'سؤال تجريبي '+(i+1)+' لاختبار تخطيط الورقة.',options:['الخيار الأول','الخيار الثاني','الخيار الثالث','الخيار الرابع'],correctIndex:i%4,answerKey:['الخيار الأول','الخيار الثاني','الخيار الثالث','الخيار الرابع'][i%4],points:2.5,pointsExplicit:true}));
const sheet={title:'الاختبار النهائي — الفصل الدراسي الأول',subjectLabel:'العلوم',gradeLabel:'السادس الابتدائي',termLabel:'الفصل الدراسي الأول',formLabel:'أ',modelId,items:questions};
// Valid 1x1 RGBA fixture. The old image fails IDAT integrity checks.
const tinyLogo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMwX1X8HwAExAJUzJeRzQAAAABJRU5ErkJggg==';
const env=environment();
function render(extra={},changed=sheet,e=env){return e.paper.render(changed,{...base,...extra});}
function ids(node){return node.querySelectorAll('.cp-q').map(q=>q.getAttribute('data-qid'));}

await check('PAPER-V10-01','All nine layouts and five mirrors preserve the shared Word option contract',()=>{
  let cases=0;
  for(const headerLayout of layouts)for(const scoreTableMode of scoreModes)for(const coverMode of ['inline','separate'])for(const headerLanguage of ['ar','en']){
    const input={...base,headerLayout,scoreTableMode,coverMode,headerLanguage};
    const before=JSON.stringify(input),browser=env.paper.resolveHeaderOptions(input,sheet),word=resolveHeaderSettings(input);
    for(const field of ['headerLayout','scoreTableMode','coverMode','headerLanguage','closingSignatures'])assert.equal(browser[field],word[field],field+' '+JSON.stringify(input));
    const paper=render(input);assert.equal(paper.getAttribute('data-header-layout'),headerLayout);assert.deepEqual(ids(paper),questions.map(q=>q.id));
    assert.equal(paper.querySelectorAll('.cp-admin-mirror').length,['administrative','questions'].includes(scoreTableMode)?1:0);
    assert.equal(JSON.stringify(input),before);cases++;
  }
  return {optionCases:cases,questionContent:'preserved'};
});
await check('PAPER-V10-02','Physical masthead order, full width title, optional ministry and optional logo remain correct',()=>{
  const name='مدرسة العلوم والتطبيقات العملية والمهارات التعليمية '.repeat(4);
  for(const headerLayout of layouts){
    const paper=render({headerLayout,school:name}),head=paper.querySelector('.cp-cliche-t1');
    assert.equal(head.getAttribute('dir'),'rtl');
    if(['school','administrative'].includes(headerLayout)) {
      const table=head.querySelector('.cp-reference-masthead');assert.equal(head.children.length,1);assert.equal(head.children[0],table);
      assert.deepEqual(table.querySelectorAll('col').map(col=>col.style.width),['36%','28%','12%','24%']);
      const rows=table.tBodies[0].rows;assert.equal(rows.length,5);
      assert.equal(rows[0].children[0].getAttribute('rowspan'),'5');assert.equal(rows[0].children[1].getAttribute('rowspan'),'5');
      assert.ok(rows[0].children[0].querySelector('.cp-sh-org'));assert.ok(rows[0].children[1].querySelector('.cp-sh-m'));
      assert.deepEqual(rows.map(row=>row.querySelector('th').textContent),['المادة','الصف','الفصل','العام الدراسي','الزمن']);
      assert.ok(rows.every(row=>row.querySelector('th').getAttribute('scope')==='row'));
    } else {
      assert.ok(head.children[0].classList.contains('cp-sh-org'));assert.ok(head.children[1].classList.contains('cp-sh-m'));assert.ok(head.children[2].classList.contains('cp-sh-meta-col'));
    }
    assert.equal(head.querySelector('.cp-title'),null);assert.equal(paper.querySelector('.cp-title').textContent,sheet.title);
    assert.ok(paper.querySelector('.cp-sh-org').textContent.includes(name.trim()));
    assert.equal(paper.querySelector('.cp-sh-logo'),null);assert.ok(!paper.textContent.includes('وزارة التعليم'));
    assert.equal(paper.querySelector('.cp-sh-basmala').textContent,'بسم الله الرحمن الرحيم');
    const withLogo=render({headerLayout,logoDataUrl:tinyLogo});assert.equal(withLogo.querySelector('.cp-sh-logo').src,tinyLogo);
    const first=paper.querySelector('.cp-header-v10').children[0];
    assert.equal(first.classList.contains('cp-sh-titleband'),['worksheet','collection'].includes(headerLayout));
  }
  const national=render({headerLayout:'yamal'}).querySelector('.cp-yamal-mark');assert.equal(national.tagName,'IMG');assert.equal(national.alt,'يا مال العز');assert.equal(national.src,'/assets/wisaa-visuals/yamal-mark.png');
  const framed=render({headerLayout:'yamal_alt'});assert.equal(framed.querySelector('.cp-yamal-mark').src,national.src);assert.ok(framed.querySelector('.cp-header-v10').classList.contains('cp-school-masthead'));
  assert.match(cssSource,/\.cp-header-v10\.cp-layout-compact \.cp-sh-logo\s*\{[^}]*max-inline-size:17mm/);
  return {visualGeometry:'not claimed by synthetic DOM',nationalArt:'unaltered campaign mark from the connected Drive guide; distinct open and grid structures'};
});
await check('PAPER-V10-03','Administrative mirrors preserve dynamic sections, seven columns and blank earned fields',()=>{
  const mixed=[...questions.slice(0,2),{id:'written',type:'short_answer',stem:'صف أثر الماء في النبات.',answerKey:'PRIVATE-ANSWER',points:3}];
  const paper=render({}, {...sheet,items:mixed}),table=paper.querySelector('.cp-admin-mirror');
  assert.equal(table.querySelector('thead').children[0].children.length,7);
  const rows=table.querySelectorAll('.cp-admin-row');assert.equal(rows.length,2);assert.deepEqual(rows.map(row=>row.getAttribute('data-max-points')),['5','3']);
  assert.equal(table.querySelector('.cp-admin-total').getAttribute('data-max-points'),'8');
  for(const row of rows){assert.equal(row.children.length,7);assert.ok(row.children.slice(1).every(c=>c.textContent===''));}
  assert.equal(paper.querySelectorAll('.cp-mirror-role').length,3);
  assert.deepEqual(paper.querySelectorAll('.cp-mirror-role').map(n=>n.children[0].textContent),['جمعه','راجعه','دققه']);
  assert.ok(!paper.textContent.includes('PRIVATE-ANSWER'));assert.equal(paper.querySelectorAll('.cp-ans-inplace,.cp-opt--correct').length,0);
  return {sectionWeights:[5,3],total:8,columns:7,roles:3};
});
await check('PAPER-V10-04','Item mirrors preserve reading subitem references and weights',()=>{
  const reading={id:'read',type:'reading_comprehension',stem:'اقرأ ثم أجب.',passage:'نص تجريبي عن أثر الماء في النبات.',subQuestions:[{id:'read-1',type:'short_answer',stem:'ما الموضوع؟',points:1,answerKey:'PRIVATE-1'},{id:'read-2',type:'short_answer',stem:'علّل إجابتك.',points:2,answerKey:'PRIVATE-2'}],points:3};
  const paper=render({scoreTableMode:'questions',digits:'ar'},{...sheet,items:[...questions.slice(0,2),reading]});
  const rows=paper.querySelectorAll('.cp-admin-row');assert.equal(rows.length,4);assert.deepEqual(rows.map(n=>n.getAttribute('data-score-ref')),['v10-q-1','v10-q-2','read-1','read-2']);
  assert.deepEqual(rows.map(n=>n.getAttribute('data-max-points')),['2.5','2.5','1','2']);
  assert.ok(rows[2].textContent.includes('٣.١'));assert.ok(rows[3].textContent.includes('٣.٢'));
  assert.equal(paper.querySelector('.cp-admin-total').getAttribute('data-max-points'),'8');assert.ok(!paper.textContent.includes('PRIVATE'));
});

function setGeometry(paper,{questionHeight=80}={}) {
  for(const [selector,height] of [['.cp-cliche-t1',80],['.cp-sh-titleband',40],['.cp-cliche-t2',35],['.cp-admin-mirror',0],['.cp-admin-row',32],['.cp-admin-total',35],['.cp-mirror-review',80],['.cp-cover-guide',40],['.cp-cover-code',20],['.cp-sec-banner',30],['.cp-closing',20],['.cp-continuation-header',50]])paper.querySelectorAll(selector).forEach(n=>n.fixedHeight=height);
  paper.querySelectorAll('.cp-admin-mirror').forEach(table=>table.querySelector('thead').fixedHeight=45);
  paper.querySelectorAll('.cp-q').forEach(n=>n.fixedHeight=questionHeight);
  return paper;
}
for(const count of [20,40])for(const coverMode of ['inline','separate'])await check('PAPER-V10-05-'+count+'-'+coverMode,'Paginated '+count+'-item mirror and '+coverMode+' cover retain every score row and question',async()=>{
  const e=environment(),holder=new Node('div'),items=Array.from({length:count},(_,i)=>({...questions[i%questions.length],id:'bulk-'+(i+1),stem:'الفقرة '+(i+1),points:1}));
  e.document.body.append(holder);const paper=setGeometry(render({headerLayout:'yamal',scoreTableMode:'questions',coverMode},{...sheet,items},e));holder.append(paper);
  const result=await e.window.WisaaPrintPages.paginatePreview(holder),pages=holder.querySelectorAll('.cp-pdf-sheet');
  assert.ok(result.pages>=3);assert.deepEqual(pages.flatMap(ids),items.map(q=>q.id));
  const mirrorRows=pages.flatMap(p=>p.querySelectorAll('.cp-admin-row'));assert.deepEqual(mirrorRows.map(r=>r.getAttribute('data-score-ref')),items.map(q=>q.id));
  assert.equal(pages.flatMap(p=>p.querySelectorAll('.cp-admin-total')).length,1);assert.equal(pages.flatMap(p=>p.querySelectorAll('.cp-mirror-review')).length,1);
  assert.ok(pages.every(p=>p.querySelector('.cp-pdf-content').scrollHeight<=p.querySelector('.cp-pdf-content').clientHeight+1));
  const tablePages=pages.filter(p=>p.querySelector('.cp-admin-mirror'));assert.ok(tablePages.length>1);assert.ok(tablePages.every(p=>p.querySelector('.cp-admin-mirror').querySelector('thead').children[0].children.length===7));
  assert.ok(pages.filter(p=>p.querySelector('.cp-admin-total')).every(p=>p.querySelector('.cp-mirror-review')));
  if(coverMode==='separate')assert.ok(pages.filter(p=>p.querySelector('.cp-cover')).every(p=>p.querySelectorAll('.cp-q').length===0));
  assert.equal(pages[0].querySelector('[data-pages-val]').textContent,String(result.pages));
  await fs.writeFile(path.join(output,'mirror-'+count+'-'+coverMode+'-pagination.json'),JSON.stringify({synthetic:true,capacity:600,pages:pages.map((p,i)=>({page:i+1,height:p.querySelector('.cp-pdf-content').scrollHeight,questions:ids(p),mirror:p.querySelectorAll('.cp-admin-row').map(r=>r.getAttribute('data-score-ref'))}))},null,2)+'\n');
  return {synthetic:true,pages:result.pages,tablePages:tablePages.length,mirrorRows:mirrorRows.length,questions:items.length,clipped:0};
});

function balanceFixture(heights){const e=environment(),holder=new Node('div'),items=heights.map((_,i)=>({...questions[i%8],id:'balance-'+i})),paper=render({scoreTableMode:'none'},{...sheet,items},e);paper.querySelector('.cp-header-v10').fixedHeight=50;paper.querySelectorAll('.cp-sec-banner').forEach(n=>n.fixedHeight=20);paper.querySelectorAll('.cp-q').forEach((n,i)=>n.fixedHeight=heights[i]);paper.querySelectorAll('.cp-closing').forEach(n=>n.fixedHeight=20);paper.querySelectorAll('.cp-continuation-header').forEach(n=>n.fixedHeight=50);e.document.body.append(holder);holder.append(paper);return {e,holder,items,paper};}
await check('PAPER-V10-06','A large question is balanced by measured heights even if the last page has more items',async()=>{
  const {e,holder,items}=balanceFixture([80,80,350,20,20,20,20]);
  const result=await e.window.WisaaPrintPages.paginatePreview(holder),pages=holder.querySelectorAll('.cp-pdf-sheet');assert.equal(result.pages,2);assert.deepEqual(pages.map(p=>p.querySelectorAll('.cp-q').length),[2,5]);
  const heights=pages.map(p=>p.querySelector('.cp-pdf-content').scrollHeight);assert.ok(Math.abs(heights[0]-heights[1])<450);assert.deepEqual(pages.flatMap(ids),items.map(q=>q.id));return {synthetic:true,heights,questionsPerPage:[2,5]};
});
await check('PAPER-V10-07','Tall atomic questions move only when measured height balance improves including continuation identity',async()=>{
  const cases=[
    // First fixed budget: header50 + section20. Second: continuation50 +
    // section continuation20 + closing20. Move the400-unit question only
    // when the complete second-page budget improves the measured gap.
    {itemHeights:[40,40,400,40],expectedCounts:[2,2],expectedHeights:[150,530],greedyHeights:[550,130],alternativeHeights:[150,530],shouldMove:true},
    {itemHeights:[40,40,400,80],expectedCounts:[3,1],expectedHeights:[550,170],greedyHeights:[550,170],alternativeHeights:[150,570],shouldMove:false}
  ];
  const details=[];
  for(const fixture of cases){
    const {e,holder,items}=balanceFixture(fixture.itemHeights);
    const result=await e.window.WisaaPrintPages.paginatePreview(holder),pages=holder.querySelectorAll('.cp-pdf-sheet');
    const questionsPerPage=pages.map(p=>p.querySelectorAll('.cp-q').length),heights=pages.map(p=>p.querySelector('.cp-pdf-content').scrollHeight);
    const gap=values=>Math.abs(values[0]-values[1]);
    assert.equal(result.pages,2);assert.deepEqual(questionsPerPage,fixture.expectedCounts);assert.deepEqual(heights,fixture.expectedHeights);
    assert.ok(heights.every(height=>height<=600));assert.deepEqual(pages.flatMap(ids),items.map(q=>q.id));
    assert.equal(pages[1].querySelectorAll('.cp-continuation-header').length,1);assert.equal(pages[1].querySelectorAll('.cp-pdf-cont').length,0);
    assert.equal(pages[1].querySelectorAll('.cp-sec-continuation').length,1);
    if(fixture.shouldMove)assert.ok(gap(heights)<gap(fixture.greedyHeights));
    else {assert.deepEqual(heights,fixture.greedyHeights);assert.ok(gap(heights)<gap(fixture.alternativeHeights));}
    details.push({...fixture,questionsPerPage,heights,selectedGap:gap(heights)});
  }
  return {synthetic:true,capacity:600,atomicQuestionsPreserved:true,cases:details};
});
await check('PAPER-V10-08','An oversized atomic question stops export while preserving the original content',async()=>{
  const {e,holder,paper}=balanceFixture([700]);await assert.rejects(()=>e.window.WisaaPrintPages.paginatePreview(holder),/لا يتسع|أطول/);assert.ok(holder.contains(paper));assert.equal(ids(holder).length,1);assert.equal(e.document.body.querySelectorAll('.cp-pdf-workspace').length,0);
});
await check('PAPER-V10-09','Answer line counts accept integers from one to twenty-four and reject malformed settings',()=>{
  const cases=[['short_answer',undefined,3],['essay',undefined,5],['short_answer',1,1],['essay',24,24],['short_answer',0,3],['essay',25,5],['short_answer',2.4,3],['short_answer','invalid',3]];
  for(const [type,answerLines,expected] of cases){const p=render({scoreTableMode:'none'},{...sheet,items:[{id:'lines',type,stem:'أجب كتابةً.',answerLines,answerKey:'PRIVATE-ANSWER',points:1}]});assert.equal(p.querySelectorAll('.cp-line').length,expected,type+' '+answerLines);assert.ok(!p.textContent.includes('PRIVATE-ANSWER'));}
  const p=render({scoreTableMode:'none'},{...sheet,items:[{id:'read',type:'reading_comprehension',stem:'اقرأ ثم أجب.',passage:'نص تجريبي.',points:1,subQuestions:[{id:'sub',type:'short_answer',stem:'ما الفكرة؟',points:1,answerKey:'PRIVATE'}]}]});assert.equal(p.querySelectorAll('.cp-line').length,2);return {range:'integer 1..24',defaults:{short:3,essay:5,readingSubitem:2}};
});
await check('PAPER-V10-10','Matching and ordering display canonical item labels rather than internal answer identifiers',()=>{
  const matching={id:'match',type:'matching',stem:'صل وحدة القياس بما تقيسه.',points:2,items:[{id:'left-m',text:'المتر'},{id:'left-kg',text:'الكيلوجرام'}],targets:[{id:'right-mass',text:'الكتلة'},{id:'right-length',text:'الطول'}],answerKey:{'left-m':'right-length','left-kg':'right-mass'}};
  const ordered={id:'order',type:'sentence_order',stem:'رتب مراحل نمو النبات.',points:2,items:[{id:'stage-leaf',text:'أوراق'},{id:'stage-seed',text:'بذرة'},{id:'stage-root',text:'جذر'}],options:[],answerKey:['stage-seed','stage-root','stage-leaf']};
  const changed={...sheet,items:[matching,ordered]},student=render({scoreTableMode:'none'},changed),key=env.paper.renderInPlaceKey(changed,{...base,scoreTableMode:'none'});
  for(const term of ['المتر','الكيلوجرام','الكتلة','الطول','بذرة','جذر','أوراق'])assert.ok(student.textContent.includes(term),term);
  for(const paper of [student,key])for(const id of ['left-m','left-kg','right-mass','right-length','stage-leaf','stage-seed','stage-root'])assert.ok(!paper.textContent.includes(id),id);
  assert.equal(student.querySelectorAll('.cp-ans-inplace').length,0);assert.ok(key.querySelectorAll('.cp-ans-inplace').length>=2);assert.ok(key.textContent.includes('بذرة ← جذر ← أوراق'));
});
await check('PAPER-V10-11','Missing, invalid, generic or blocked portfolio destinations produce status cards without QR',()=>{
  const cases=[{}, {studentInviteUrl:'javascript:alert(1)',colleagueInviteUrl:'https://name:pass@example.test/s/x'}, {studentInviteUrl:'https://wisaa.sa/s/student',colleagueInviteUrl:'/t/colleague'}, {studentInviteUrl:'https://wisaa.sa/s/actual',colleagueInviteUrl:'https://wisaa.sa/t/actual',studentQrBlockedReason:'لم يحفظ المورد بعد',colleagueQrBlockedReason:'لم تنشأ المشاركة بعد'}];
  for(const data of cases){const p=env.paper.renderSchoolPortfolio({...data,title:'حقيبة محلية',exams:[{title:'اختبار العلوم',grade:'السادس',subject:'العلوم',items:questions}]},{digits:'en'}),cards=p.querySelector('.cp-sp-cards');assert.equal(cards.querySelectorAll('svg').length,0);assert.equal(cards.querySelectorAll('a').length,0);assert.equal(cards.querySelectorAll('.cp-sp-card--pending').length,2);assert.ok(cards.textContent.includes('احفظ الاختبار'));assert.ok(!p.textContent.includes('قابل للإلغاء'));assert.ok(p.querySelectorAll('a').some(a=>a.getAttribute('href')==='#sp-toc'));}
  const valid=env.paper.renderSchoolPortfolio({title:'حقيبة محلية',studentInviteUrl:'/s/resource-123',colleagueInviteUrl:'https://wisaa.sa/t/resource-456',exams:[]},{}),cards=valid.querySelector('.cp-sp-cards');assert.equal(cards.querySelectorAll('svg').length,2);assert.deepEqual(cards.querySelectorAll('a').map(a=>a.getAttribute('href')),['https://wisaa.sa/s/resource-123','https://wisaa.sa/t/resource-456']);assert.ok(!valid.textContent.includes('قابل للإلغاء'));
  return {missingOrBlockedCases:cases.length,validDestinations:2,genericFallbacks:0};
});
await check('PAPER-V10-12','Document code stays short while the complete identity is preserved as metadata',()=>{
  const p=render({coverMode:'separate'});assert.equal(p.getAttribute('data-document-code'),modelId.slice(0,7)+'…'+modelId.slice(-8));assert.equal(p.getAttribute('data-model-id'),modelId);assert.equal(p.querySelector('.cp-cover-code').querySelector('bdi').title,modelId);assert.equal(p.querySelector('.cp-cover-code').querySelector('bdi').textContent.length,16);
});
await check('PAPER-V10-13','Direct PDF declares raster output and offers an explicit native text-print action',()=>{
  assert.equal(typeof env.window.WisaaDirectPdf.printText,'function');assert.match(pdfSource,/تم تنزيل PDF صوري للطباعة/);assert.match(pdfSource,/window\.print\(\)/);assert.match(pdfSource,/getElementById\('cp-native-text'\)/);return {nativePrint:'provided; browser save must be checked manually',directPdf:'image pages with link annotations'};
});
await check('PAPER-NATIVE-STAGING','Native A4 staging stays out of screen flow and preserves text through prepare, reprepare and afterprint',async()=>{
  const staging=pdfCssSource.match(/\.cp-pdf-workspace\s*\{([^}]+)\}/)?.[1]||'';
  assert.match(staging,/position:\s*fixed\b/,'Offscreen staging must not extend document scroll bounds');
  assert.ok(!/display:\s*none|visibility:\s*hidden/.test(staging),'Shared raster/preview measurement must remain laid out');
  assert.match(pdfCssSource,/@media screen\s*\{\s*\.cp-pdf-text-print\s*\{\s*visibility:\s*hidden\s*;?\s*\}\s*\}/);
  const print=pdfCssSource.slice(pdfCssSource.lastIndexOf('@media print'));
  const native=print.match(/body\.cp-native-pdf-active \.cp-pdf-text-print\s*\{([^}]+)\}/)?.[1]||'';
  for(const rule of [/display:\s*block!important/,/visibility:\s*visible!important/,/position:\s*static!important/,/left:\s*auto!important/,/width:\s*210mm!important/])assert.match(native,rule);
  assert.match(print,/height:\s*297mm!important/);assert.match(print,/height:\s*270mm!important/);
  assert.match(pdfCssSource,/\.cp-pdf-preview\s*\{[^}]*position:\s*static!important/);
  let root,printed=0;const events=new Map();
  const e=environment(({document,window})=>{
    root=new Node('main');root.id='cp-root';document.body.append(root);
    document.getElementById=id=>id==='cp-root'?root:null;
    window.addEventListener=(type,listener)=>events.set(type,listener);
    window.print=()=>{printed++;assert.ok(document.body.classList.contains('cp-native-pdf-active'));assert.ok(document.body.querySelector('.cp-pdf-text-print'));};
  });
  const paper=setGeometry(render({scoreTableMode:'none'},sheet,e));root.append(paper);
  const originalText=root.textContent,originalIds=ids(root),api=e.window.WisaaDirectPdf;
  const first=await api.prepareText();assert.ok(first.pages>1);
  const workspace=e.document.body.querySelector('.cp-pdf-text-print'),pages=workspace.querySelectorAll('.cp-pdf-sheet');
  // Page numbers alone belong in the margin. The matching reference must stay with the last content block.
  assert.equal(workspace.querySelectorAll('.cp-document-id').length,1);
  assert.equal(pages.at(-1).querySelector('.cp-document-id').textContent,paper.querySelector('.cp-document-id').textContent);
  assert.ok(pages.at(-1).querySelector('.cp-q'));
  assert.equal(pages.length,first.pages);assert.deepEqual(pages.flatMap(ids),originalIds);assert.equal(workspace.querySelectorAll('canvas').length,0);
  assert.ok(pages.every(p=>p.querySelector('.cp-pdf-content').scrollHeight<=p.querySelector('.cp-pdf-content').clientHeight+1));
  const second=await api.prepareText();assert.equal(second.pages,first.pages);assert.equal(workspace.parentNode,null);assert.equal(e.document.body.querySelectorAll('.cp-pdf-text-print').length,1);
  events.get('afterprint')();assert.equal(e.document.body.querySelectorAll('.cp-pdf-workspace').length,0);assert.ok(!e.document.body.classList.contains('cp-native-pdf-active'));
  await api.printText();assert.equal(printed,1);events.get('afterprint')();
  assert.equal(root.textContent,originalText);assert.deepEqual(ids(root),originalIds);assert.ok(root.contains(paper));
  paper.querySelector('.cp-q').fixedHeight=700;
  await assert.rejects(()=>api.prepareText(),/لا يتسع|أطول/);assert.equal(e.document.body.querySelectorAll('.cp-pdf-workspace').length,0);assert.ok(!e.document.body.classList.contains('cp-native-pdf-active'));
  return {pages:first.pages,questions:originalIds.length,textPreserved:true,screenPolicy:'fixed staging; native copy hidden only on screen',printPolicy:'static visible A4 text',measuredBrowserScrollWidth:'not measured by this source suite'};
});

function html(node){if(node.nodeType===3)return esc(node._text);if(node.nodeType===11)return node.childNodes.map(html).join('');const attrs={...node.attrs};if(node.className)attrs.class=node.className;for(const key of ['id','src','alt','title'])if(node[key])attrs[key]=node[key];if(node.hidden)attrs.hidden='hidden';const tag=node.tagName.toLowerCase(),a=Object.entries(attrs).map(([k,v])=>' '+k+'="'+esc(v)+'"').join('');return '<'+tag+a+'>'+esc(node._text)+node.childNodes.map(html).join('')+(['img','br','hr','input','meta','link'].includes(tag)?'':'</'+tag+'>');}
function esc(s){return String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
const fixtureOptions=layouts.map(headerLayout=>({...base,headerLayout,scoreTableMode:headerLayout==='worksheet'?'total':'administrative',logoDataUrl:tinyLogo}));
await fs.mkdir(path.join(output,'fixtures'),{recursive:true});
for(const opts of fixtureOptions){const paper=render(opts);const content='<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Wisaa V10 '+opts.headerLayout+'</title><style>'+cssSource+'</style></head><body class="cp-body"><main id="cp-root">'+html(paper)+'</main></body></html>';await fs.writeFile(path.join(output,'fixtures','header-'+opts.headerLayout+'.html'),content);}
await fs.writeFile(path.join(output,'fixture-options.json'),JSON.stringify({sheet,options:fixtureOptions,limit:'Static source fixtures. Real browser, font and print acceptance are separate.'},null,2)+'\n');
await check('PAPER-V10-14','Listening subquestions retain labels, mirror weights and answer spaces without revealing the transcript',()=>{
  const q={id:'listen',type:'listening',stem:'استمع ثم أجب.',audio:{ttsText:'PRIVATE-AUDIO-TRANSCRIPT'},points:4,subQuestions:[{id:'listen-a',type:'short_answer',stem:'الفقرة الأولى من الاستماع.',points:2,answerKey:'PRIVATE-FIRST',answerLines:24},{id:'listen-b',type:'short_answer',stem:'الفقرة الثانية من الاستماع.',points:2,answerKey:'PRIVATE-SECOND',answerLines:2}],answerKey:{'listen-a':'PRIVATE-FIRST','listen-b':'PRIVATE-SECOND'}};
  const p=render({scoreTableMode:'questions'},{...sheet,items:[q]});
  assert.ok(p.textContent.includes('الفقرة الأولى من الاستماع.'));assert.ok(p.textContent.includes('الفقرة الثانية من الاستماع.'));
  assert.equal(p.querySelectorAll('.cp-line').length,26);assert.equal(p.querySelectorAll('.cp-admin-row').length,2);
  for(const hidden of ['PRIVATE-AUDIO-TRANSCRIPT','PRIVATE-FIRST','PRIVATE-SECOND'])assert.ok(!p.textContent.includes(hidden));
});
await check('PAPER-V10-15','Long-mirror cover puts the introduction before score rows, preventing a trailing guide-only page',()=>{
 const p=render({scoreTableMode:'questions',coverMode:'separate'},{...sheet,items:Array.from({length:40},(_,i)=>({...questions[i%questions.length],id:'cover-'+i}))});
 const header=p.querySelector('.cp-header-v10'),children=header.children,guide=header.querySelector('.cp-cover-guide'),code=header.querySelector('.cp-cover-code'),mirror=header.querySelector('.cp-admin-mirror');
 assert.ok(guide&&code&&mirror);assert.ok(children.indexOf(guide)<children.indexOf(code));assert.ok(children.indexOf(code)<children.indexOf(mirror));assert.equal(p.querySelectorAll('.cp-admin-row').length,40);
});
await check('PAPER-V10-16','Numeric responses retain working space and keys show the required unit without duplication',()=>{
 for(const answerKey of ['0.8','0.8 متر']){
  const q={id:'numeric-unit',type:'numeric',stem:'حوّل الطول إلى متر.',answerKey,unit:'متر',points:2,answerLines:24}, changed={...sheet,items:[q]};
  const student=render({scoreTableMode:'none'},changed),key=env.paper.renderInPlaceKey(changed,{...base,scoreTableMode:'none',digits:'en'});
  assert.equal(student.querySelectorAll('.cp-line').length,23);assert.equal(student.querySelectorAll('.cp-ans-box-line').length,1);
  assert.ok(key.querySelector('.cp-ans-inplace').textContent.includes('0.8 متر'));assert.ok(!key.textContent.includes('متر متر'));
  assert.ok(!student.textContent.includes('0.8'));assert.ok(!student.textContent.includes('٠.٨'));
 }
});
// Exercise the real download entry point. The Canvas/PDF doubles carry raw
// RGBA bytes through toBlob -> embedPng, so these tests detect a missing or
// misplaced conversion without relying on CSS filters or source regexes.
async function rasterDownloadFixture({classes=[],pixels,width,height=1,readFailure=false,missingContext=false}) {
  const state={contextCalls:0,reads:[],writes:[],encoded:[],embedded:[],frames:[],downloads:0,saved:false};
  const rgba=Uint8ClampedArray.from(pixels);
  assert.equal(rgba.length,width*height*4);
  const canvas={width,height,getContext(kind){
    state.contextCalls++;assert.equal(kind,'2d');if(missingContext)return null;
    return {getImageData(x,y,w,h){
      if(readFailure)throw new Error('Synthetic canvas read failure');
      assert.equal(x,0);assert.equal(w,width);assert.ok(y>=0&&h>0&&y+h<=height);
      state.reads.push({y,height:h});return {data:rgba.slice(y*width*4,(y+h)*width*4),width:w,height:h};
    },putImageData(image,x,y){assert.equal(x,0);state.writes.push({y,height:image.height});rgba.set(image.data,y*width*4);}};
  },toBlob(callback,type){assert.equal(type,'image/png');state.encoded.push(Array.from(rgba));callback(new Blob([rgba],{type}));}};
  const root=new Node('main'),button=new Node('button'),status=new Node('p'),paper=new Node('section');
  paper.className=['cp-paper','cp-paper--saudi','cp-paper--border',...classes].join(' ');
  const question=new Node('div','اختبار ألوان التصدير');question.className='cp-q';question.fixedHeight=40;paper.append(question);root.append(paper);
  const document={createElement(tag){const n=new Node(tag);if(tag==='a')n.click=()=>state.downloads++;return n;},getElementById(id){return {'cp-root':root,'cp-pdf':button,'cp-pdf-status':status}[id]||null;},body:new Node('body'),head:new Node('head'),fonts:{ready:Promise.resolve()},title:'اختبار RGB',readyState:'complete',addEventListener(){}};
  document.body.append(root,button,status);
  const pdf={setTitle(){},setAuthor(){},setCreator(){},setSubject(){},setKeywords(){},addPage(){return {drawImage(){},drawRectangle(value){state.frames.push(value.borderColor);},getWidth(){return 595.276;},getHeight(){return 841.89;}};},async embedPng(bytes){state.embedded.push(Array.from(new Uint8Array(bytes)));return {};},async save(){state.saved=true;return new Uint8Array([37,80,68,70]);}};
  const window={html2canvas:async()=>canvas,PDFLib:{PDFDocument:{create:async()=>pdf},rgb:(r,g,b)=>({r,g,b})}};
  window.html2canvas.wisaaArabicRunFix='same-line-v1';
  class LocalURL extends URL {static createObjectURL(){return 'blob:wisaa-rgb-test';}static revokeObjectURL(){}}
  const sandbox={window,document,URL:LocalURL,URLSearchParams,Blob,Map,WeakMap,location:{search:'',href:'https://local.example/print'},setTimeout(callback){callback();return 1;},getComputedStyle(){return {getPropertyValue(){return '#007765';}};}};
  vm.runInContext(pdfSource,vm.createContext(sandbox));await window.WisaaDirectPdf.download();
  assert.equal(button.disabled,false);assert.equal(document.body.querySelectorAll('.cp-pdf-workspace').length,0);
  return {...state,status:status.textContent};
}
const colourSamples=[
  {name:'white',before:[255,255,255,255],gray:[255,255,255,255]},
  {name:'black',before:[0,0,0,255],gray:[0,0,0,255]},
  {name:'neutral',before:[128,128,128,255],gray:[128,128,128,255]},
  {name:'logo green',before:[0,166,150,255],gray:[130,130,130,255]},
  {name:'red',before:[255,0,0,255],gray:[54,54,54,255]},
  {name:'green',before:[0,255,0,255],gray:[182,182,182,255]},
  {name:'blue',before:[0,0,255,255],gray:[18,18,18,255]},
  {name:'translucent',before:[12,180,130,96],gray:[141,141,141,96]},
  {name:'transparent',before:[255,0,0,0],gray:[54,54,54,0]}
];
const colourRow=colourSamples.flatMap(s=>s.before),grayRow=colourSamples.flatMap(s=>s.gray);
await check('PAPER-V10-17','BW download converts final RGB pixels before PNG embedding, including the last partial band',async()=>{
  const height=513,pixels=Array.from({length:height},()=>colourRow).flat(),expected=Array.from({length:height},()=>grayRow).flat();
  const result=await rasterDownloadFixture({classes:['cp-paper--bw'],pixels,width:colourSamples.length,height});
  assert.equal(result.downloads,1);assert.equal(result.saved,true);assert.deepEqual(result.encoded,[expected]);assert.deepEqual(result.embedded,[expected]);
  assert.deepEqual(result.reads,[{y:0,height:256},{y:256,height:256},{y:512,height:1}]);assert.deepEqual(result.writes,result.reads);
  assert.equal(result.frames.length,2);assert.ok(result.frames.every(c=>c.r===24/255&&c.r===c.g&&c.g===c.b));
  return {scope:'real download function with synthetic canvas/PDF doubles',height,bands:result.reads,samples:colourSamples.map((s,i)=>({name:s.name,before:s.before,after:result.embedded[0].slice(i*4,i*4+4)})),alpha:'unchanged',vectorFrame:'grayscale'};
});
await check('PAPER-V10-18','Ink-saving alone converts final RGB pixels even when the BW class is absent',async()=>{
  const result=await rasterDownloadFixture({classes:['cp-ink-saver'],pixels:colourRow,width:colourSamples.length});
  assert.equal(result.downloads,1);assert.deepEqual(result.embedded,[grayRow]);assert.ok(result.frames.every(c=>c.r===c.g&&c.g===c.b));
  return {samples:colourSamples.map((s,i)=>({name:s.name,before:s.before,after:result.embedded[0].slice(i*4,i*4+4)})),bwClass:false,inkSaverClass:true};
});
await check('PAPER-V10-19','Colour download preserves every original RGBA byte and skips pixel reads and writes',async()=>{
  const result=await rasterDownloadFixture({pixels:colourRow,width:colourSamples.length,readFailure:true});
  assert.equal(result.downloads,1);assert.equal(result.contextCalls,0);assert.deepEqual(result.reads,[]);assert.deepEqual(result.writes,[]);assert.deepEqual(result.encoded,[colourRow]);assert.deepEqual(result.embedded,[colourRow]);
  assert.ok(result.frames.every(c=>c.r===17/255&&c.g===24/255&&c.b===39/255));
  return {samples:colourSamples.map((s,i)=>({name:s.name,before:s.before,after:result.embedded[0].slice(i*4,i*4+4)})),pixelBufferAccesses:0,vectorFrame:'original RGB'};
});
await check('PAPER-V10-20','A failed monochrome conversion stops the download rather than silently exporting colour',async()=>{
  for(const failure of [{readFailure:true},{missingContext:true}]){
    const result=await rasterDownloadFixture({classes:['cp-paper--bw'],pixels:colourRow,width:colourSamples.length,...failure});
    assert.equal(result.saved,false);assert.equal(result.downloads,0);assert.deepEqual(result.encoded,[]);assert.deepEqual(result.embedded,[]);assert.match(result.status,/تعذّر تطبيق الأسود والأبيض/);
  }
  return {cases:['pixel read error','missing 2D context'],downloads:0,status:'explicit failure; no colour fallback'};
});
await check('PAPER-V12-MODEL-ANSWER','Essay modelAnswer is shown only on teacher keys, including nested reading',()=>{
  const env=environment(),essay={id:'model-only',type:'essay',stem:'فسر العلاقة.',points:2,modelAnswer:'PRIVATE-MODEL-ANSWER',rubric:[{criterion:'سبب منطقي',max:2}]};
  const sample={...sheet,items:[essay,{id:'compound-model',type:'reading_comprehension',stem:'اقرأ وأجب.',passage:'نص توضيحي.',points:2,subQuestions:[{...essay,id:'sub-model'}]}]};
  const student=env.paper.render(sample,base),teacher=env.paper.renderKey(sample,base);
  assert.ok(!student.textContent.includes('PRIVATE-MODEL-ANSWER'));assert.equal(teacher.textContent.split('PRIVATE-MODEL-ANSWER').length-1,2);assert.ok(teacher.textContent.includes('سبب منطقي'));
});
await check('PAPER-V12-SUB-MEDIA','Reading subquestions retain their figure and options in the same subitem',()=>{
  const env=environment(),q={id:'r-img',type:'reading_comprehension',stem:'اقرأ الشكل ثم أجب.',passage:'معلومات مرتبطة بالشكل.',points:2,media:{src:'/assets/figures/main.svg',alt:'الرسم الرئيسي'},subQuestions:[{id:'c-img',type:'mcq',stem:'ما القياس؟',options:['20','40'],answerKey:0,points:2,media:{src:'/assets/figures/child.svg',alt:'رسم الفقرة'}}]};
  const paper=env.paper.render({...sheet,items:[q]},base),figures=paper.querySelectorAll('.cp-figure'),sub=paper.querySelector('.cp-subq');
  assert.equal(figures.length,2);assert.equal(sub.querySelector('.cp-figure').src,'/assets/figures/child.svg');assert.equal(sub.querySelector('.cp-figure').alt,'رسم الفقرة');assert.equal(sub.querySelectorAll('.cp-opt').length,2);
});
await check('PAPER-V16-REFERENCE-GRID','School and administrative headers use the connected four-column reference grid without constraining it to the old three-column wrapper',()=>{
  const rule=selector=>{
    const at=cssSource.indexOf(selector+' {');
    const found=at<0?null:cssSource.slice(at).match(/^[^{]+\{([^}]+)\}/);
    assert.ok(found,'Missing exact CSS rule: '+selector);
    return Object.fromEntries(found[1].split(';').filter(value=>value.trim()).map(value=>{const at=value.indexOf(':');return [value.slice(0,at).trim(),value.slice(at+1).trim()];}));
  };
  const tableStyle=rule('.cp-reference-masthead');
  assert.equal(tableStyle.width,'100%');assert.equal(tableStyle['table-layout'],'fixed');assert.equal(tableStyle['border-collapse'],'collapse');assert.equal(tableStyle.border,'.25mm solid #111');
  const wrapperStyle=rule('.cp-paper .cp-cliche-t1:has(>.cp-reference-masthead)');
  assert.equal(wrapperStyle.display,'block!important');assert.equal(wrapperStyle['min-block-size'],'0!important');assert.equal(wrapperStyle.border,'0!important');
  for(const tag of ['th','td']) {const cell=rule('.cp-reference-masthead '+tag);assert.equal(cell.border,'.25mm solid #111');assert.equal(cell['vertical-align'],'middle');assert.equal(cell['text-align'],'center');}
  assert.equal(rule('.cp-paper .cp-reference-masthead .cp-sh-m').border,'0!important','The merged table cell supplies the only centre-column frame');
  const titleStyle=rule('.cp-reference-title');assert.equal(titleStyle.border,'0!important');assert.equal(titleStyle.background,'transparent!important');
  for(const headerLayout of ['school','administrative']) {
    const paper=render({headerLayout}),head=paper.querySelector('.cp-cliche-t1'),table=head.querySelector('.cp-reference-masthead'),rows=table.tBodies[0].rows;
    assert.equal(head.children.length,1);assert.equal(head.children[0],table);assert.equal(table.getAttribute('dir'),'rtl');
    assert.deepEqual(table.querySelectorAll('col').map(col=>col.style.width),['36%','28%','12%','24%']);
    assert.equal(rows.length,5);assert.deepEqual(rows.map(row=>row.querySelector('.cp-reference-label').textContent),['المادة','الصف','الفصل','العام الدراسي','الزمن']);
    assert.ok(rows.every(row=>row.querySelector('.cp-reference-value').getAttribute('dir')==='auto'));
    for(const cell of rows[0].children.slice(0,2))assert.equal(cell.getAttribute('rowspan'),'5');
    assert.equal(table.querySelector('.cp-title'),null);assert.ok(paper.querySelector('.cp-reference-title').contains(paper.querySelector('.cp-title')));
    assert.deepEqual(ids(paper),questions.map(q=>q.id));
    const review=render({headerLayout,scoreTableMode:'review'});
    assert.equal(review.querySelectorAll('.cp-review-mirror').length,1);
    if(headerLayout==='school') {const children=review.querySelector('.cp-header-v10').children;assert.ok(children.indexOf(review.querySelector('.cp-review-mirror'))<children.indexOf(review.querySelector('.cp-reference-title')));}
  }
  for(const headerLayout of layouts.filter(layout=>!['school','administrative'].includes(layout)))assert.equal(render({headerLayout}).querySelector('.cp-reference-masthead'),null,headerLayout+' keeps its own header family');
  return {referenceLayouts:2,columns:[36,28,12,24],metadataRows:5,otherHeaderFamilies:7,scope:'DOM plus exact CSS contracts; actual computed layout is checked in the browser'};
});
await check('PAPER-V14-BILINGUAL-REVIEW','Only the bilingual review mirror redistributes column width and retains the shared type size',()=>{
  const flat=[...cssSource.replace(/\/\*[\s\S]*?\*\//g,'').matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([,selectors,body])=>selectors.split(',').map(selector=>({selector:selector.trim(),declarations:Object.fromEntries(body.split(';').filter(s=>s.trim()).map(s=>{const i=s.indexOf(':');return [s.slice(0,i).trim(),s.slice(i+1).trim()];}))})));
  const cellClasses=['cp-review-role','cp-review-write','cp-review-total'];
  const defaults=cellClasses.map(c=>flat.find(r=>r.selector==='.cp-review-mirror .'+c));
  assert.deepEqual(defaults.map(r=>r.declarations.width),['18%','42%','40%']);
  const scoped=flat.filter(r=>r.selector.includes('.cp-layout-bilingual')&&r.selector.includes('.cp-review-mirror'));
  assert.deepEqual(scoped.map(r=>r.selector),['.cp-header-v10.cp-layout-bilingual .cp-review-mirror .cp-review-role','.cp-header-v10.cp-layout-bilingual .cp-review-mirror .cp-review-write']);
  assert.deepEqual(scoped.map(r=>r.declarations),[{width:'26%'},{width:'34%'}],'The override changes width only');
  assert.equal(flat.find(r=>r.selector==='.cp-review-mirror').declarations['font-size'],'10.5pt');
  function matches(node,selector){
    const tokens=selector.trim().split(/\s+/);
    function walk(current,index){
      if(!current||[...tokens[index].matchAll(/\.([\w-]+)/g)].some(([,c])=>!current.classList.contains(c)))return false;
      if(!index)return true;
      for(let a=current.parentNode;a;a=a.parentNode)if(walk(a,index-1))return true;
      return false;
    }
    return walk(node,tokens.length-1);
  }
  for(const headerLayout of layouts)for(const coverMode of ['inline','separate']){
    const paper=render({headerLayout,coverMode,scoreTableMode:'review',font:'sans'}),mirror=paper.querySelector('.cp-review-mirror');
    const widths=cellClasses.map((c,i)=>{const node=mirror.querySelector('.'+c),rules=scoped.filter(r=>matches(node,r.selector));return Object.assign({},defaults[i].declarations,...rules.map(r=>r.declarations)).width;});
    assert.deepEqual(widths,headerLayout==='bilingual'?['26%','34%','40%']:['18%','42%','40%'],headerLayout+' '+coverMode);
    assert.equal(widths.reduce((n,w)=>n+parseFloat(w),0),100);
  }
  return {layoutsChecked:layouts.length,coverModes:2,bilingualPercent:[26,34,40],otherPercent:[18,42,40],fontSizePt:10.5,scope:'CSS and generated DOM; root browser verifies actual line wrapping'};
});
const sourceHashes={};for(const file of ['create-paper.js','create-print.css','visual-assets/wisaa-create-pdf.js','visual-assets/wisaa-create-pdf.css']){const bytes=await fs.readFile(path.join(sourceDir,file));sourceHashes[file]={bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};}
const receipt={version:10,scope:'paper source DOM, shared option contract, synthetic layout geometry and direct-export RGB behavior with canvas/PDF doubles',runtime:process.version,sourceHashes,checks,summary:{passed:checks.filter(c=>c.status==='pass').length,failed:checks.filter(c=>c.status==='fail').length},notRun:['actual browser visual/CSS measurements','actual downloaded PDF colour inspection','native browser text-PDF export','native Microsoft Word','Worker build and service integration','production deployment'],fixtures:'fixtures/header-*.html and fixture-options.json'};
await fs.writeFile(path.join(output,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify(receipt.summary));if(receipt.summary.failed)process.exitCode=1;
