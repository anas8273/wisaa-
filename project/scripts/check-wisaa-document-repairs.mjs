#!/usr/bin/env node
// Functional audit repairs: real export sanitizers/OOXML, exact browser
// functions in a small DOM, and optional local Chromium native-PDF evidence.
// Synthetic questions only. No Worker build, server or external service.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {parse} from 'acorn';
import {build} from 'esbuild';
import {buildExamSheetDocx, buildExamKeyDocx, normalizeSaudiPrintOpts, normalizeExamText, canonicalAnswerText, extractDocxXmlEntries} from '../cloudflare/published81/wisaa/docx-export.mjs';
import {CLIENT_MATH_INIT} from '../cloudflare/published81/wisaa/doc-math-qr.mjs';
import * as QUESTION_PLAN from '../cloudflare/published81/wisaa/question-plan.mjs';

const project=path.resolve(import.meta.dirname,'..'),dir=path.join(project,'cloudflare/published81/wisaa');
const out=path.resolve(process.argv.find(a=>a.startsWith('--out='))?.slice(6)||path.join(project,'../evidence/audit-repair/documents'));
await fs.mkdir(out,{recursive:true});
const source={};for(const file of ['create-wizard.js','create-paper.js','feature-create.mjs','docx-export.mjs','visual-assets/wisaa-create-pdf.js','visual-assets/wisaa-create-pdf.css','create-print.css'])source[file]=await fs.readFile(path.join(dir,file),'utf8');
const parts={};
for(const file of ['create-wizard.js','create-paper.js']) {
  const functions=new Map(),variables=new Map();
  const walk=n=>{if(!n||typeof n!=='object')return;if(n.type==='FunctionDeclaration')functions.set(n.id.name,source[file].slice(n.start,n.end));if(n.type==='VariableDeclarator'&&n.id?.name)variables.set(n.id.name,'var '+source[file].slice(n.start,n.end)+';');for(const v of Object.values(n))if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')walk(v);};
  walk(parse(source[file],{ecmaVersion:'latest'}));parts[file]={functions,variables};
}
function inject(ctx,names,file='create-wizard.js'){vm.runInContext(names.map(n=>parts[file].functions.get(n)||parts[file].variables.get(n)||assert.fail('Missing '+n)).join('\n'),ctx);}
const plain=v=>JSON.parse(JSON.stringify(v));
const checks=[];
async function check(id,name,fn){try{const detail=await fn();checks.push({id,name,status:'pass',detail});console.log('PASS',id,name);}catch(e){checks.push({id,name,status:'fail',error:e.stack||String(e)});console.error('FAIL',id,e.message);}}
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
const paperCtx=vm.createContext({window:{},document,URL,TextEncoder,Uint8Array,Set});
vm.runInContext(source['create-paper.js'],paperCtx);const P=paperCtx.window.WisaaPaper;
const wizard=vm.createContext({P,QUESTION_PLAN,Set,structuredClone,ar:String,gradeId:()=> 'p6',gradeLabel:()=> 'سادس ابتدائي',subjectLabel:()=> 'الرياضيات',tempLogo:'',documentModelId:()=> 'audit_document_001',total:()=>10,isNonSchoolTrack:()=>false});
inject(wizard,['copyQuestionData','MAP_TYPES','SEQ_TYPES','sanitizeSheetForPrint','SINGLE_CHOICE_TYPES','omrStats','availScopeKey','missingBankScope','getKnownAvailable','checkBankAvailability','activeTpl','examLanguage','printOpts','termLabel']);
wizard.S={kind:'test',subject:'math',term:1,edition:'1447',units:[],scopeNeedsSelection:false,print:{font:'naskh',header:'saudi',headerLayout:'school',scoreTableMode:'total',coverMode:'inline',digits:'ar',color:'bw',total:20,forms:1,subject:'',grade:'',school:'مدرسة الاختبار المحلي',duration:'45 دقيقة',keyStyle:'separate'}};
const rawPlugin={name:'raw-source',setup(b){b.onResolve({filter:/\?raw$/},a=>({path:path.resolve(a.resolveDir,a.path.slice(0,-4)),namespace:'raw'}));b.onLoad({filter:/.*/,namespace:'raw'},async a=>({contents:'export default '+JSON.stringify(await fs.readFile(a.path,'utf8')),loader:'js'}));}};
const bundle=await build({stdin:{resolveDir:project,contents:"export {sanitizeCreateItem,createExportIdentity} from './cloudflare/published81/wisaa/feature-create.mjs';"},bundle:true,write:false,format:'esm',platform:'node',plugins:[rawPlugin]});
const modulePath=path.join(out,'export-functions.mjs');await fs.writeFile(modulePath,bundle.outputFiles[0].contents);const F=await import(pathToFileURL(modulePath));
const matching={id:'audit-match',type:'matching',stem:'زاوج كل كسر بالنسبة المئوية المناسبة.',items:[{id:'half',text:'1/2'},{id:'quarter',text:'1/4'},{id:'fifth',text:'1/5'},{id:'three',text:'3/4'}],targets:[{id:'p25',text:'25%'},{id:'p75',text:'75%'},{id:'p20',text:'20%'},{id:'p50',text:'50%'}],answerKey:{half:'p50',quarter:'p25',fifth:'p20',three:'p75'},points:4};
const qMCQ=i=>({id:'audit-choice-'+i,type:'mcq',stem:'اختر ناتج الجمع '+i+' + 2.',options:[{id:'a',text:String(i+1)},{id:'b',text:String(i+2)},{id:'c',text:String(i+3)},{id:'d',text:String(i+4)}],answerKey:'b',points:1});
const fixtures=[...Array.from({length:8},(_,i)=>qMCQ(i+1)),{id:'space',type:'numeric',stem:'مستطيل طوله٨ سم وعرضه٥ سم. أوجد مساحته.',answerKey:'40',acceptedAnswers:['٤٠','۴۰','40'],unit:'سم²',points:2},matching,{id:'n9',type:'numeric',stem:'أكمل: مربع العدد٣ يساوي ___.',answerKey:'9',acceptedAnswers:['٩','۹','9'],points:1},{id:'n2500',type:'numeric',stem:'حوّل ٢٫٥ كيلومتر إلى أمتار.',answerKey:'2500',acceptedAnswers:['٢٥٠٠','2500'],points:1},{id:'essay',type:'essay',stem:'بيّن كيف تقارن بين نصف وربع باستخدام شكل أو تفسير.',modelAnswer:'النصف أكبر من الربع؛ لأن النصف يساوي ربعين من الكل نفسه.',rubric:[{criterion:'مقارنة صحيحة',max:2},{criterion:'تفسير أو رسم مناسب',max:2}],points:4,answerLines:4}];
const sheet={title:'اختبار تدقيق المخرجات — نموذج محلي',subjectLabel:'الرياضيات',gradeLabel:'سادس ابتدائي',termLabel:'الفصل الدراسي الأول',formLabel:'أ',modelId:'audit_document_001',items:fixtures};
const opts=normalizeSaudiPrintOpts({...plain(wizard.printOpts('student')),total:20,year:'1448',showExplain:false,includeSpecTable:false});
let student,key;
await check('EV-01','Named matching columns preserve visible order while only teacher projections retain key IDs',()=>{
  const before=JSON.stringify(sheet),publicSheet=plain(wizard.sanitizeSheetForPrint(sheet,false)),keySheet=plain(wizard.sanitizeSheetForPrint(sheet,true));
  student=publicSheet.items.map(q=>F.sanitizeCreateItem(q,false));key=keySheet.items.map(q=>F.sanitizeCreateItem(q,true));
  const expected=['p25','p75','p20','p50'];
  for(const list of [keySheet.items,key])assert.deepEqual(list.find(q=>q.id===matching.id).targets.map(x=>x.id),expected);
  for(const list of [publicSheet.items,student]){
    const publicMatching=list.find(q=>q.id===matching.id);
    assert.deepEqual(publicMatching.matchLeft,matching.items.map(x=>x.text));assert.deepEqual(publicMatching.matchRight,matching.targets.map(x=>x.text));
    for(const field of ['items','targets','categories'])assert.equal(publicMatching[field],undefined);
    for(const id of matching.items.concat(matching.targets).map(x=>x.id))assert.ok(!JSON.stringify(publicMatching).includes(JSON.stringify(id)),'Private matching id '+id);
  }
  const renderOrders=[sheet,publicSheet,keySheet].map(s=>P.render(s,opts).querySelectorAll('.cp-match-col')[1].children.map(n=>n.textContent));
  assert.deepEqual(renderOrders[0],renderOrders[1]);assert.deepEqual(renderOrders[1],renderOrders[2]);
  assert.ok(P.keyText(matching,'en',false).includes('1/2 ← 50%'));assert.equal(JSON.stringify(sheet),before);
  const inPlace=P.renderInPlaceKey(keySheet,opts).querySelectorAll('.cp-match-col')[0].textContent;assert.ok(inPlace.includes('(د)')&&inPlace.includes('(أ)'));
  for(const q of student)for(const secret of ['answerKey','correctIndex','modelAnswer','rubric','acceptedAnswers'])assert.ok(!(secret in q));
  return {teacherTargetIds:expected,studentDisplayOnly:true,studentAndKeyIdentity:sheet.modelId,sourceUnchanged:true};
});
await check('EV-01-LEGACY','Legacy text maps and deliberately reordered saved forms remain stable',()=>{
  const old={id:'legacy',type:'matching',stem:'زاوج.',answerKey:{'1/2':'50%','1/4':'25%','1/5':'20%'}};
  const legacy=plain(wizard.sanitizeSheetForPrint({items:[old]},false)).items[0];
  const legacyOrder=QUESTION_PLAN.resolveMatchingColumns(old).right.map(x=>x.text);
  assert.deepEqual(legacy.matchRight,legacyOrder);assert.deepEqual(F.sanitizeCreateItem(legacy,false).matchRight,legacyOrder);
  assert.notDeepEqual(legacyOrder,Object.values(old.answerKey));
  const reordered={...matching,targets:[matching.targets[2],matching.targets[0],matching.targets[3],matching.targets[1]]};
  for(const includeKey of [false,true]){
    const exported=F.sanitizeCreateItem(plain(wizard.sanitizeSheetForPrint({items:[reordered]},includeKey)).items[0],includeKey);
    assert.deepEqual(exported.matchRight,reordered.targets.map(x=>x.text));
    if(includeKey)assert.deepEqual(exported.targets.map(x=>x.id),['p20','p25','p50','p75']);else assert.equal(exported.targets,undefined);
  }
});
await check('EV-09','Known metadata fills empty header fields and reference stays distinct from academic year',()=>{
  const o=plain(wizard.printOpts('student'));assert.equal(o.subject,'الرياضيات');assert.equal(o.grade,'سادس ابتدائي');assert.equal(o.curriculumEdition,'1447');
  const normalized=normalizeSaudiPrintOpts({...o,year:'1448'});assert.equal(normalized.curriculumEdition,'1447');assert.equal(normalized.year,'1448');
  const text=P.render(sheet,normalized).textContent;assert.ok(text.includes('الرياضيات')&&text.includes('مرجع المنهج: ١٤٤٧'));
});
await check('EV-10','Compact defaults preserve all questions and separate administrative cover is explicit',()=>{
  assert.equal(opts.headerLayout,'school');assert.equal(opts.scoreTableMode,'total');assert.equal(opts.coverMode,'inline');
  const p=P.render(sheet,opts);assert.equal(p.querySelectorAll('.cp-q').length,fixtures.length);assert.equal(p.querySelectorAll('.cp-admin-mirror').length,0);
  const cover=P.render(sheet,{...opts,coverMode:'separate',scoreTableMode:'administrative'});assert.equal(cover.querySelectorAll('.cp-q').length,fixtures.length);assert.equal(cover.querySelectorAll('.cp-cover-break').length,1);
});
await check('EV-11','Arabic prose boundaries are repaired while algebra, decimal values and English remain intact',()=>{
  for(const text of ['للعددين١٢ و١٨','طوله٨ وعرضه٥','يساوي١٨٠درجة','للأعداد٤ إلى٣','طوله٢٫٤ متر']){
    assert.equal(P.normalizeExamText(text),normalizeExamText(text));assert.ok(!/للعددين١٢|طوله٨|عرضه٥|يساوي١٨٠|للأعداد٤|إلى٣/.test(normalizeExamText(text)));
  }
  for(const text of ['س2 + ص3 = 12','س^2 + 2س','2.4 m','H2O + CO2','A1:B2','12.50','٣/٤'])assert.equal(normalizeExamText(text),text);
  assert.equal(canonicalAnswerText('٢٫٥'),'2.5');assert.equal(P.canonicalAnswerText('٢٫٥'),'2.5');
});
await check('EV-13','Keys retain model answers, remove visually duplicate alternatives, and omit an entirely empty skill column',async()=>{
  const n=key.find(q=>q.id==='n9');assert.equal(n.acceptedAnswers.length,1);assert.equal(P.keyText(n,'ar',false),'٩');
  const essay=key.find(q=>q.id==='essay');assert.equal(essay.modelAnswer,fixtures.at(-1).modelAnswer);
  assert.equal(essay.answerLines,4);assert.equal(student.find(q=>q.id==='essay').answerLines,4);
  const alternative={type:'fill_blank',stem:'أكمل.',answerKey:['الرياض','مدينة الرياض','الرياض']};
  assert.equal(P.keyText(alternative,'ar',false),'الرياض (أو: مدينة الرياض)');
  const nested=F.sanitizeCreateItem({type:'reading_comprehension',stem:'أجب عن النص.',passage:'نص.',subQuestions:[{type:'numeric',stem:'اذكر القيمة.',answerKey:'9',unit:'متر',points:2,answerLines:3}]},true);
  assert.equal(nested.subQuestions[0].unit,'متر');assert.equal(nested.subQuestions[0].answerLines,3);
  assert.equal(nested.subQuestions[0].points,2);
  assert.equal(P.keyText(nested,'ar',false),'أ) ٩ متر (درجتان)');
  const word=buildExamKeyDocx({title:sheet.title,modelId:sheet.modelId,forms:[{label:'أ',questions:key}],opts});
  const xml=extractDocxXmlEntries(word)['word/document.xml'];assert.ok(!xml.includes('>المهارة<'));assert.ok(!xml.includes('أو:'));assert.ok(xml.includes('النصف أكبر'));
  const browserKey=P.renderKey({...sheet,items:key},opts);assert.ok(browserKey.querySelector('.cp-key-table').textContent.includes('الدرجة'));assert.ok(browserKey.textContent.includes('النصف أكبر'));
  await fs.writeFile(path.join(out,'Audit-Repaired-Key.docx'),word);
});
await check('EV-13-BW','Every Word text, border and shading colour obeys bw/inkSaver; browser colour tokens remain neutral without filters',()=>{
  const neutral=hex=>{const value=hex.replace(/^#/,'').toUpperCase();const full=value.length===3?value.split('').map(c=>c+c).join(''):value;return full.slice(0,2)===full.slice(2,4)&&full.slice(2,4)===full.slice(4,6);};
  const checked=[];
  for(const [role,builder,questions,inPlaceKey] of [['student',buildExamSheetDocx,student,false],['key',buildExamKeyDocx,key,false],['inplace-key',buildExamKeyDocx,key,true]]){
    const forms=[{label:'أ',questions},{label:'ب',questions}];
    for(const [color,inkSaver,mono] of [['bw',false,true],['teal',true,true],['teal',false,false]]) {
      const bytes=builder({title:sheet.title,modelId:sheet.modelId,forms,opts:{...opts,color,inkSaver,inPlaceKey}});
      const entries=extractDocxXmlEntries(bytes),word=Object.entries(entries).filter(([name])=>/^word\/.*\.xml$/.test(name));
      assert.ok(word.some(([name])=>name==='word/header-s1.xml'),'Repeated-form header must be covered');
      assert.ok(word.some(([name])=>name==='word/footer-s1.xml'),'Repeated-form footer must be covered');
      const xml=word.map(([,content])=>content).join('\n');
      const textColors=[...xml.matchAll(/<w:color\b[^>]*w:val="([A-F0-9]{6})"/gi)].map(m=>m[1]);
      const surfaceColors=[...xml.matchAll(/\bw:(?:color|fill)="([A-F0-9]{6})"/gi)].map(m=>m[1]);
      const drawingColors=[...xml.matchAll(/<a:srgbClr\b[^>]*val="([A-F0-9]{6})"/gi)].map(m=>m[1]);
      const colors=textColors.concat(surfaceColors,drawingColors);
      assert.ok(textColors.length>0&&surfaceColors.length>0);assert.match(xml,/<w:shd\b/);assert.match(xml,/<w:(?:tblBorders|tcBorders|pBdr|pgBorders)\b/);
      if(mono)for(const value of colors)assert.ok(neutral(value),`${role}: non-monochrome visual colour ${value}`);
      else {assert.ok(colors.some(value=>!neutral(value)),'Explicit colour must remain coloured');if(role!=='student')assert.ok(colors.includes('DC2626'),'The chosen teacher-key accent remains red');}
      checked.push({role,color,inkSaver,visualAttributes:colors.length});
    }
  }
  const css=source['create-print.css'],policy=css.slice(css.indexOf('/* Monochrome ink policy:'));
  assert.match(policy,/\.cp-paper\.cp-paper--bw/);assert.match(policy,/\.cp-paper\.cp-ink-saver/);assert.ok(!policy.includes('filter:'));
  const tokens=new Map([...policy.matchAll(/(--cp-tone-[\w-]+):\s*(#[0-9a-f]{6}|rgba\([^;]+\));/gi)].map(m=>[m[1],m[2]]));
  assert.ok(tokens.size>0);
  for(const [name,value] of tokens){if(value[0]==='#')assert.ok(neutral(value),name);else {const rgb=value.match(/\d+/g).slice(0,3);assert.ok(rgb.every(n=>n===rgb[0]),name);}}
  const withoutFallbacks=css.replace(/var\((--cp-tone-[\w-]+),\s*(#[0-9a-f]{3,6}|rgba\([^)]*\))\)/gi,(_all,name)=>{assert.ok(tokens.has(name),name);return 'neutral-token';});
  for(const match of withoutFallbacks.matchAll(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi))assert.ok(neutral(match[0]),'Uncovered CSS colour '+match[0]);
  assert.ok(css.includes('var(--cp-tone-94a3b8, #94a3b8)')&&css.includes('var(--cp-tone-f3f4f6, #f3f4f6)'),'Original border/shading colours remain the colour-mode fallbacks');
  return {modes:checked,forms:2,allWordXmlParts:true,browserNeutralTokens:tokens.size,filterAdded:false};
});
await check('EV-14','OMR accepts ten public single-choice items without requesting keys and blocks unrepresentable numbering',()=>{
  const publicTen=Array.from({length:10},(_,i)=>{const q=qMCQ(i);delete q.answerKey;return q;});
  assert.equal(wizard.omrStats(publicTen).eligible,true);assert.equal(wizard.omrStats(publicTen).bubbleN,10);
  assert.equal(wizard.omrStats(publicTen.map(q=>({...q,o:q.options,options:undefined}))).eligible,true);
  assert.equal(wizard.omrStats([...publicTen,{type:'essay'}]).eligible,true);
  assert.equal(wizard.omrStats([{type:'essay'},...publicTen]).eligible,false);
  assert.equal(wizard.omrStats([{...qMCQ(1),answerKey:['a','b']}]).eligible,false);
  assert.equal(wizard.omrStats([{...qMCQ(1),options:['9','٩']}]).eligible,false);
  assert.equal(wizard.omrStats(Array.from({length:61},(_,i)=>qMCQ(i))).eligible,false);
  assert.equal(wizard.omrStats([{...qMCQ(1),options:['1','2','3','4','5']}]).eligible,false);
  return {publicItems:10,hiddenKeysRequired:false,maxItems:60,OMRCoordinatesChanged:false};
});
await check('EV-17','Availability waits for complete scope, coalesces requests and ignores a stale response',async()=>{
  wizard.availCache={};wizard.availInFlight={};const calls=[],updates=[];let resolve;
  wizard.api=(_url,body)=>{calls.push(plain(body));return new Promise(r=>{resolve=r;});};
  const original=plain(wizard.S);
  for(const field of ['edition','term','subject']){wizard.S=plain(original);wizard.S[field]=field==='term'?0:'';wizard.checkBankAvailability(n=>updates.push(n));}
  assert.equal(calls.length,0);
  wizard.S=plain(original);wizard.checkBankAvailability(n=>updates.push(n));wizard.checkBankAvailability(n=>updates.push(n));assert.equal(calls.length,1);
  wizard.S.term=2;resolve({ok:true,data:{availableCount:353}});await new Promise(r=>setImmediate(r));assert.deepEqual(updates,[]);assert.equal(wizard.getKnownAvailable(),null);
  wizard.S.term=1;wizard.checkBankAvailability(n=>updates.push(n));assert.deepEqual(updates,[353]);assert.equal(calls.length,1);
  assert.equal(calls[0].semester,1);assert.equal(calls[0].edition,'1447');wizard.S=original;
  const counter=vm.createContext({canChoosePurpose:true,intent:{examType:'final'},availValEl:{},deficitValEl:{},honestyNoteEl:{appendChild(el){this.retry=el;}},h:(tag,props)=>({tag,...props}),honestyStrip:{classList:{toggle(){}}},S:{editionMismatch:false},reqQ:20,nQuestions:String,ar:String});
  inject(counter,['availabilityLimit','updateHonesty']);counter.updateHonesty(353);
  assert.equal(counter.deficitValEl.textContent,'يكفي لنموذج واحد من الاختيار المتعدد');assert.equal(counter.honestyNoteEl.hidden,false);assert.ok(counter.honestyNoteEl.textContent.includes('لا يثبت توفر أنواع الخطة الأخرى'));
  counter.updateHonesty(4);assert.ok(counter.deficitValEl.textContent.includes('16'));assert.ok(counter.honestyNoteEl.textContent.includes('الاختيار المتعدد'));
  counter.updateHonesty(null,{error:true});assert.equal(counter.deficitValEl.textContent,'غير معلوم');assert.equal(counter.honestyNoteEl.retry.id,'cw-retry-coverage');
  counter.intent.examType='';counter.updateHonesty(20);
  assert.equal(counter.availValEl.textContent,'بانتظار تحديد نوع الاختبار');
  counter.intent.examType='central';counter.updateHonesty(20);
  assert.equal(counter.availValEl.textContent,'مطابقة أولية فقط');
  assert.equal(counter.deficitValEl.textContent,'بانتظار فحص الخطة');
  return {incompleteRequests:0,coalescedRequests:1,staleCallbacks:0};
});
await check('DOCX-PACKAGE','Actual student/key OOXML preserve matching labels, source text and document identity',async()=>{
  const bytes=buildExamSheetDocx({title:sheet.title,modelId:sheet.modelId,forms:[{label:'أ',questions:student}],opts});
  const entries=extractDocxXmlEntries(bytes),xml=entries['word/document.xml'];
  for(const q of student)assert.ok(xml.includes(q.id)||xml.includes(normalizeExamText(q.stem).split(' ')[0]));
  assert.ok(xml.includes('طوله '));assert.ok(!xml.includes('طوله٨'));assert.ok(entries['docProps/core.xml'].includes(sheet.modelId));
  // Digits and percent signs can occupy separate bidi/font runs in OOXML.
  const visibleText=xml.replace(/<[^>]+>/g,'');
  const pos=['٢٥%','٧٥%','٢٠%','٥٠%'].map(s=>visibleText.indexOf(s));assert.ok(pos.every(x=>x>=0));assert.deepEqual(pos.slice().sort((a,b)=>a-b),pos);
  await fs.writeFile(path.join(out,'Audit-Repaired-Student.docx'),bytes);
  const esc=s=>String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;');
  const css=source['create-print.css'].replace(/url\('\/(assets\/wisaa-visuals\/)?fonts\/([^']+)'\)/g,(_,visual,name)=>
    'url("'+pathToFileURL(path.join(visual?path.join(dir,'visual-assets/fonts'):path.join(project,'static-snapshot/assets/fonts'),name))+'")');
  await fs.writeFile(path.join(out,'fixture-print.css'),css+'\n'+source['visual-assets/wisaa-create-pdf.css']);
  await fs.writeFile(path.join(out,'fixture-math.js'),CLIENT_MATH_INIT);
  for(const isKey of [false,true]) {
    const name=isKey?'Audit-Repaired-Key':'Audit-Repaired-Student';
    const data={...sheet,items:isKey?key:student};
    const js = `(async function(){
      const html=document.documentElement;
      try {
        document.getElementById("cp-root").appendChild(WisaaPaper.${isKey?'renderKey':'render'}(${JSON.stringify(data)},${JSON.stringify(opts)}));
        // The fixture runs on file://, outside the live font-status API.
        // Verify actual bundled faces in the browser before measuring A4.
        for(const family of ["WisaaNaskh","WisaaLatin"])for(const weight of [400,700]){
          const faces=await document.fonts.load(weight+' 16px '+family,family==='WisaaNaskh'?'اختبار':'Test');
          if(!faces.length||faces.some(f=>f.status!=='loaded'))throw Error('Font unavailable '+family+' '+weight);
        }
        await document.fonts.ready;
        const {pages}=await WisaaDirectPdf.prepareText();
        const measured=[...document.querySelectorAll('.cp-pdf-text-print .cp-pdf-content')];
        if(!pages||measured.length!==pages||measured.some(el=>!el.clientHeight||el.scrollHeight>el.clientHeight+1||el.scrollWidth>el.clientWidth+1))
          throw Error('Incomplete native page measurement');
        html.setAttribute("data-ready-pages",String(pages));
      }catch(error){
        html.setAttribute("data-error",error.message);
        document.body.textContent='PDF audit failed: '+error.message;
      }
    })();`;
    await fs.writeFile(path.join(out,name+'.js'),js);
    await fs.writeFile(path.join(out,name+'.html'),'<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>'+esc(name)+'</title><link rel="stylesheet" href="fixture-print.css"></head><body class="cp-body"><main id="cp-root" class="cp-root"></main><script src="fixture-math.js"></script><script src="'+esc(pathToFileURL(path.join(dir,'create-paper.js')))+'"></script><script src="'+esc(pathToFileURL(path.join(dir,'visual-assets/wisaa-create-pdf.js')))+'"></script><script src="'+name+'.js"></script></body></html>');
  }
  return {studentBytes:bytes.length,studentQuestions:student.length};
});
const wantsNativePdf=process.argv.includes('--native-pdf') && process.env.SKIP_CDP!=='1';
const nativeCommand=process.env.WISAA_CHROMIUM || '/usr/lib/chromium/chromium';
const hasNativeBinary=wantsNativePdf && await fs.access(nativeCommand).then(()=>true,()=>false);
if(!hasNativeBinary) {
  const reason=process.env.SKIP_CDP==='1'?'SKIP_CDP=1: browser/native-PDF verification is delegated to the permitted browser session':wantsNativePdf?'Local Chromium binary unavailable; this is an environment limitation':'Native-PDF is opt-in and is not invoked by the CI source suite';
  checks.push({id:'EV-12-NATIVE',name:'Native browser PDF verification',status:'skip',reason});console.log('SKIP EV-12-NATIVE',reason);
}
if(hasNativeBinary)await check('EV-12-NATIVE','Chromium native PDF contains searchable question text and the same ordered matching targets',async()=>{
  const documents=[];
  // Poppler inserts directional isolates and may print the percent sign on
  // the opposite side of an Arabic number. Preserve the numeric order.
  const plainText = t => t.normalize('NFKC').replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\u064b-\u065f]/g,'')
    .replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)&15)).replace(/٪/g,'%');
  const targets = t => Array.from(t.matchAll(/%[ \t]*(\d+)|(\d+)[ \t]*%/g),m=>m[1]||m[2]);
  assert.deepEqual(targets(plainText('٢٥٪ %٧٥ ٢٠% ٪٥٠')),['25','75','20','50']);
  for(const name of ['Audit-Repaired-Student','Audit-Repaired-Key']){
    const pdf=path.join(out,name+'.pdf');
    await fs.rm(pdf,{force:true});
    execFileSync(nativeCommand,['--headless','--no-sandbox','--disable-gpu','--allow-file-access-from-files','--no-pdf-header-footer','--virtual-time-budget=5000','--print-to-pdf='+pdf,pathToFileURL(path.join(out,name+'.html')).href],{timeout:45000,stdio:['ignore','pipe','pipe']});
    const inspect=(tool,args)=>execFileSync(tool,args,{encoding:'utf8',env:{...process.env,LC_ALL:'C'}});
    const text=inspect('pdftotext',['-layout',pdf,'-']);await fs.writeFile(path.join(out,name+'.txt'),text);
    const normalized=plainText(text), pages=normalized.replace(/\f$/,'').split('\f');
    assert.ok(text.length>400,'PDF has no meaningful text layer');
    const infos=inspect('pdfinfo',['-f','1','-l',String(pages.length),pdf]);
    await fs.writeFile(path.join(out,name+'-pdfinfo.txt'),infos);
    assert.equal(Number(infos.match(/^Pages:\s+(\d+)/m)?.[1]),pages.length);
    const sizes=[...infos.matchAll(/^Page\s+\d+ size:\s+([\d.]+) x ([\d.]+) pts/gm)];
    assert.equal(sizes.length,pages.length);
    for(const [,w,h] of sizes)assert.ok(Math.abs(w-210*72/25.4)<=0.5&&Math.abs(h-297*72/25.4)<=0.5,'Page exceeds A4 tolerance '+w+' x '+h);
    const first=pages[0].replace(/\s/g,'');
    assert.equal(Number(first.match(/الصفحات(?::(\d+)|(\d+):)/)?.slice(1).find(Boolean)),pages.length,'Header page count');
    for(const field of ['الرياضيات','سادسابتدائي','الفصلالدراسيالأول','مدرسةالاختبارالمحلي','1448','1447','45دقيقة'])assert.ok(first.includes(field),'Missing header field '+field);
    for(const [i,page] of pages.entries()){
      const fractions=[...page.matchAll(/(\d+)\s*\/\s*(\d+)/g)];
      assert.ok(fractions.some(([,l,r])=>+l===i+1&&+r===pages.length||+r===i+1&&+l===pages.length),'Missing page footer '+(i+1));
      assert.ok(page.trim().length>100,'Empty or truncated page');
    }
    const compact=normalized.replace(/\s/g,'');
    if(name.endsWith('Student')){
      assert.equal((compact.match(/اخترناتجالجمع/g)||[]).length,8);
      for(const stem of ['مستطيلطوله8سموعرضه5سم','زاوجكلكسر','مربعالعدد3','كيلومترإلىأمتار','كيفتقارنبيننصفوربع','انتهتالأسئلة'])assert.ok(compact.includes(stem),'Missing student text '+stem);
      assert.deepEqual(targets(normalized),matching.targets.map(t=>t.text.slice(0,-1)));
      assert.ok(!compact.includes('النصفأكبرمنالربع'));
    } else {
      for(const marker of ['للمعلمفقط','2500','40سم','النصفأكبرمنالربع','مقارنةصحيحة'])assert.ok(compact.includes(marker),'Missing key text '+marker);
      // The last row wraps across two lines. In layout mode Poppler may
      // place the row number and mark between the two parts of the rubric.
      assert.match(compact,/تفسير(?:(?:13|413|134))?أورسممناسب/,'Incomplete marking rubric');
      // Raw extraction retains each stacked numerator and denominator. Check
      // all four exact mappings even when the visual RTL order is reversed.
      const raw=plainText(inspect('pdftotext',['-raw',pdf,'-']));
      const mappings=[...raw.matchAll(/(\d+)%\s*←\s*(\d+)\s+(\d+)/g)].map(([,pct,n,d])=>[n+'/'+d,pct+'%']);
      const expected=matching.items.map(it=>[it.text,matching.targets.find(t=>t.id===matching.answerKey[it.id]).text]);
      assert.deepEqual(mappings.sort(),expected.sort());
    }
    documents.push({name,pages:pages.length,sizesPt:sizes.map(m=>m.slice(1,3).map(Number))});
  }
  return {renderer:'local Chromium native PDF from measured DOM',documents,rasterPages:false,networkUploads:0};
});
const sourceHashes={};for(const [file,text] of Object.entries(source))sourceHashes[file]={bytes:Buffer.byteLength(text),sha256:createHash('sha256').update(text).digest('hex')};
const receipt={suite:'wisaa-document-audit-repairs',runtime:process.version,sourceHashes,checks,passed:checks.filter(c=>c.status==='pass').length,total:checks.filter(c=>c.status!=='skip').length,skipped:checks.filter(c=>c.status==='skip').length,notRun:['native Microsoft Word','hosted Cloudflare','full Worker build','live browser workflow',...(!hasNativeBinary?['native browser PDF']:[])],fixture:'original synthetic questions; no teacher/student data'};
await fs.writeFile(path.join(out,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify({passed:receipt.passed,total:receipt.total}));if(receipt.passed!==receipt.total)process.exitCode=1;
