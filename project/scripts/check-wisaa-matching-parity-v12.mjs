#!/usr/bin/env node
// Matching permutation parity through the actual wizard, Word API sanitizer,
// standalone HTML renderer and OOXML. No browser/Word-layout or build claim.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {parse} from 'acorn';
import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import * as plan from '../cloudflare/published81/wisaa/question-plan.mjs';
import {buildMultiFormAssessment} from '../cloudflare/published81/wisaa/content-engine.mjs';
import {buildExamSheetDocx, buildExamKeyDocx, extractDocxXmlEntries, normalizeSaudiPrintOpts, normalizeExamText, canonicalAnswerText, fetchLocalSvgAssets, DOCX_MIME} from '../cloudflare/published81/wisaa/docx-export.mjs';
import {isEnglishQuestions, WISAA_MONO_PRINT_SVG} from '../cloudflare/published81/wisaa/doc-math-qr.mjs';
import {fetchExamPrintAssets} from '../cloudflare/published81/wisaa/exam-print-assets.mjs';
const project=path.resolve(import.meta.dirname,'..'),sourceDir=path.join(project,'cloudflare/published81/wisaa');
const output=path.resolve(process.argv[2]||path.join(project,'../evidence/implementation-v12/matching-parity'));

// Keep one stable ASSETS binding for the actual resolver's font cache.
const printAssetsEnv={ASSETS:{fetch:async request=>{
 let url;
 try{url=new URL(typeof request==='string'||request instanceof URL?String(request):request.url);}
 catch{return new Response('missing',{status:404});}
 const method=String(request?.method||'GET').toUpperCase();
 if(url.origin!=='https://wisaa.test'||url.username||url.password||!['GET','HEAD'].includes(method))return new Response('missing',{status:404});
 const pathname=url.pathname;
 const allowed=/^\/fonts\/noto-arabic-(?:400|700)\.ttf$/.test(pathname)
  || /^\/assets\/wisaa-visuals\/fonts\/noto-(?:naskh-arabic|sans-latin)-(?:400|700)\.ttf$/.test(pathname)
  || pathname==='/assets/wisaa-visuals/yamal-mark.png';
 if(!allowed)return new Response('missing',{status:404});
 try{
  const bytes=await fs.readFile(path.join(project,'dist/public-draft/assets',pathname));
  return new Response(method==='HEAD'?null:bytes,{headers:{'Content-Type':pathname.endsWith('.png')?'image/png':'font/ttf','Content-Length':String(bytes.byteLength),'Cache-Control':'no-store'}});
 }catch(error){if(error.code==='ENOENT'||error.code==='ENOTDIR')return new Response('missing',{status:404});throw error;}
}}};
await fs.mkdir(output,{recursive:true});
const paperSource=await fs.readFile(path.join(sourceDir,'create-paper.js'),'utf8');
const wizardSource=await fs.readFile(path.join(sourceDir,'create-wizard.js'),'utf8');
const featureSource=await fs.readFile(path.join(sourceDir,'feature-create.mjs'),'utf8');
const checks=[];
async function check(id,name,run){try{const detail=await run(),status=detail?.notRun?'not_run':'pass';checks.push({id,name,status,detail:detail||'ok'});console.log((status==='not_run'?'SKIP ':'PASS ')+id+' '+name);}catch(error){checks.push({id,name,status:'fail',error:String(error.stack||error)});console.error('FAIL '+id+' '+error.message);}}
const clone=value=>JSON.parse(JSON.stringify(value));
const norm=value=>String(value||'').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٪/g,'%').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/\s+/g,' ').trim();
const modelId='wsdoc_v12_matching_parity_20261225';
const opts={font:'sans',language:'ar',header:'saudi',headerLayout:'school',scoreTableMode:'none',ministry:false,school:'مدرسة المراجعة',subject:'الرياضيات',grade:'السادس',digits:'ar',color:'bw',total:4,includeSpecTable:false,showExplain:false};
const sheetBase={title:'مطابقة المزاوجة بين الصيغ',modelId,contentVersionId:'matching-v12',subjectLabel:'الرياضيات',gradeLabel:'السادس'};
function declarations(source){const functions=new Map(),variables=new Map();function walk(n){if(!n||typeof n!=='object')return;if(n.type==='FunctionDeclaration'&&n.id){functions.set(n.id.name,source.slice(n.start,n.end));return;}if(n.type==='VariableDeclarator'&&n.id.type==='Identifier'&&n.init)variables.set(n.id.name,'var '+source.slice(n.start,n.end)+';');for(const v of Object.values(n))if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')walk(v);}walk(parse(source,{ecmaVersion:'latest',sourceType:'module'}));return{functions,variables};}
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
  get height(){if(this.hidden)return 0;return this.fixedHeight||this.children.reduce((sum,n)=>sum+n.height,0);}
  get clientHeight(){return this.classList.contains('cp-pdf-content')?600:this.height;}
  get scrollHeight(){return this.height;}
  getBoundingClientRect(){const siblings=this.parentNode?.children||[];const top=(this.parentNode?.getBoundingClientRect().top||0)+siblings.slice(0,siblings.indexOf(this)).reduce((sum,n)=>sum+n.height,0);return {top,bottom:top+this.height,left:0,right:794,width:794,height:this.height};}
}
function environment() {
  const document={createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t),createTextNode:t=>new Node('#text',String(t)),createDocumentFragment:()=>new Node('#fragment'),getElementById:()=>null,fonts:{ready:Promise.resolve()},body:new Node('body'),head:new Node('head'),title:'Local fixture',readyState:'complete',addEventListener(){}};
  const window={};const sandbox={window,document,URL,URLSearchParams,TextEncoder,Uint8Array,Map,WeakMap,location:{search:'',href:'https://local.example/create'},setTimeout};
  const context=vm.createContext(sandbox);vm.runInContext(paperSource,context);
  return {document,window,paper:window.WisaaPaper,context};
}
function wizard(source=wizardSource){
 // Load the actual top-level wizard functions. UI initialization is deliberately
 // absent; this harness supplies a synthetic approved draft, then executes the
 // real async media/projection and stale-draft guards before the API boundary.
 const ctx=vm.createContext({QUESTION_PLAN:plan,AR:'٠١٢٣٤٥٦٧٨٩',FORM_LETTERS:['أ','ب','ج','د'],MAP_TYPES:['matching','word_image_match','image_labeling','classification'],SEQ_TYPES:['word_order','sentence_order','image_sequence'],P:env.paper,structuredClone,Set,Map,Promise,Date,JSON,Math,draftOwner:'fixture:matching',draftOperationSequence:0,formsCache:{sig:'',data:null},tempLogo:'',CHECKS:['key','marks','language','scope'],$:()=>null});
 const {functions}=declarations(source);vm.runInContext([...functions.values()].join('\n'),ctx);
 ctx.S=ctx.fresh();Object.assign(ctx.S,{documentId:modelId,title:sheetBase.title,kind:'test',stage:'primary',grade:6,subject:'math',term:1,edition:'1448'});Object.assign(ctx.S.print,clone(opts),{exclude:{},forms:1});
 ctx.sheetBase=()=>clone(sheetBase);ctx.gradeId=()=> 'p6';ctx.gradeLabel=()=>sheetBase.gradeLabel;ctx.subjectLabel=()=>sheetBase.subjectLabel;ctx.termLabel=()=> 'الفصل الدراسي الأول';ctx.isNonSchoolTrack=()=>false;
 // This suite measures matching/export parity; blueprint consent is covered by
 // the dedicated state suite. The real point/review/version guards stay active.
 ctx.assertBlueprintReviewed=()=>{};
 return ctx;
}
async function feature(source=featureSource){
 // Import the real ESM module graph, including its media and shared validators,
 // instead of manually duplicating an expanding dependency list in a VM.
 const raw={name:'matching-raw',setup(b){b.onResolve({filter:/\?raw$/},a=>({path:path.resolve(a.resolveDir,a.path.slice(0,-4)),namespace:'raw'}));b.onLoad({filter:/.*/,namespace:'raw'},async a=>({contents:await fs.readFile(a.path,'utf8'),loader:'text'}));}};
 const bundled=await build({stdin:{contents:source,resolveDir:sourceDir,sourcefile:'fixture-feature-create.mjs'},bundle:true,write:false,format:'esm',platform:'node',logLevel:'silent',plugins:[raw]});
 return import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
}
const env=environment(),client=wizard(),server=await feature();
function asSheet(questions){return {...sheetBase,formLabel:'أ',items:clone(questions)};}
function apiQuestion(question,key=false,api=server){return clone(api.sanitizeCreateItem(clone(question),key));}
async function apiDocx(sheet,key=false,api=server,c=client,extraOpts={}){
 const total=sheet.items.reduce((sum,q)=>sum+Number(q.points||1),0);
 c.S.items=clone(sheet.items);Object.assign(c.S.print,{...opts,...extraOpts,total,exclude:{}});c.S.contentLanguage=extraOpts.language || 'ar';
 c.S.reviewContentVersion=c.computeContentVersionId(true);c.S.reviewContextTokens=c.reviewContextTokens();c.S.checks={0:true,1:true,2:true,3:true};
 assert.equal(c.questionReviewCurrent(),true,'Fixture must be a complete, current teacher-reviewed draft before export');
 const body=clone(await c.createDocxBody([sheet],key));assert.equal(body.opts.total,total);Object.assign(body.opts,extraOpts);
 const request=new Request('https://wisaa.test/api/wisaa/create/'+(key?'key':'sheet')+'.docx',{method:'POST',headers:{Origin:'https://wisaa.test','Content-Type':'application/json'},body:JSON.stringify(body)});
 class WisaaError extends Error{constructor(status,code,message,details){super(message);Object.assign(this,{status,code,details});}}
 const response=await api.handleApi(request,printAssetsEnv,null,{WisaaError,readJson:r=>r.json(),binaryRes:(bytes,mime)=>new Response(bytes,{headers:{'Content-Type':mime}})});
 assert.equal(response.status,200);return new Uint8Array(await response.arrayBuffer());
}
const decode=text=>String(text).replace(/&(?:amp|lt|gt|quot|apos);|&#(?:x[\da-f]+|\d+);/gi,m=>({ '&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'" }[m]??String.fromCodePoint(parseInt(m.slice(2,-1).replace(/^x/i,''),/^&#x/i.test(m)?16:10))));
function xmlTree(xml){const root={tag:'root',children:[],text:''},stack=[root];for(const m of xml.matchAll(/<\/?([\w:.-]+)\b[^>]*>|([^<]+)/g)){if(m[2]){stack.at(-1).text+=decode(m[2]);continue;}if(m[0].startsWith('</')){assert.equal(stack.at(-1).tag,m[1]);stack.pop();continue;}const node={tag:m[1],children:[],text:'',raw:m[0]};stack.at(-1).children.push(node);if(!m[0].endsWith('/>'))stack.push(node);}assert.equal(stack.length,1);return root;}
function allNodes(node,tag){return [...(node.tag===tag?[node]:[]),...node.children.flatMap(c=>allNodes(c,tag))];}
function wordText(node){return (node.tag==='w:t'||node.tag==='m:t'?node.text:'')+node.children.map(wordText).join('');}
function wordMatches(bytes){
 const xml=extractDocxXmlEntries(bytes)['word/document.xml'],tree=xmlTree(xml);return allNodes(tree,'w:tbl').map(table=>table.children.filter(n=>n.tag==='w:tr').map(row=>row.children.filter(n=>n.tag==='w:tc').map(cell=>norm(wordText(cell))))).filter(rows=>rows.length>1&&rows[0].length===2&&(/العمود \(أ\)|Column \(A\)/.test(rows[0][0]))).map(rows=>({left:rows.slice(1).map(r=>r[0]),right:rows.slice(1).map(r=>r[1]).filter(Boolean)}));
}
function htmlMatches(sheet,{key=false,language='ar'}={}){const paper=(key?env.paper.renderInPlaceKey:env.paper.render)(sheet,{...opts,language,total:sheet.items.reduce((n,q)=>n+Number(q.points||1),0)});return paper.querySelectorAll('.cp-match').map(match=>{const cols=match.querySelectorAll('.cp-match-col');return {left:cols[0].children.map(n=>norm(n.textContent)),right:cols[1].children.map(n=>norm(n.textContent))};});}
function badges(rows){return rows.map(text=>norm(text).match(/\(\s*([^()]+?)\s*\)\s*$/)?.[1]||'');}
function noStudentSecrets(question){for(const key of ['answerKey','correctIndex','correctOptionId','acceptedAnswers','explanation','rubric','modelAnswer'])assert.equal(Object.hasOwn(question,key),false,key);for(const child of question.subQuestions||[])noStudentSecrets(child);}
const q18={id:'review-18',type:'matching',stem:'صل كل كسر بالنسبة المئوية المكافئة له.',points:4,items:[{id:'f1',text:'١/٢'},{id:'f2',text:'١/٤'},{id:'f3',text:'٣/٤'},{id:'f4',text:'١/٥'}],targets:[{id:'p25',text:'٢٥٪'},{id:'p75',text:'٧٥٪'},{id:'p20',text:'٢٠٪'},{id:'p50',text:'٥٠٪'}],answerKey:{f1:'p50',f2:'p25',f3:'p75',f4:'p20'},explanation:'TEACHER_PRIVATE_SENTINEL'};
const expected=['أ) 25%','ب) 75%','ج) 20%','د) 50%'];
await check('MATCH-01','Regression fixture reproduces the old double projection from the captured V12b source',async()=>{
 const baseline=path.join(output,'baseline');let oldWizard,oldFeature;try{oldWizard=await fs.readFile(path.join(baseline,'create-wizard.js'),'utf8');oldFeature=await fs.readFile(path.join(baseline,'feature-create.mjs'),'utf8');}catch{return {notRun:true,baseline:'Historical captured V12b source is not present; this optional old-bug reproduction was not executed. Current-path parity checks below remain mandatory.'};}
 const c=wizard(oldWizard),api=await feature(oldFeature),sheet=asSheet([q18]);const oldStudent=clone(c.sanitizeSheetForPrint(sheet,false));const oldWord=await apiDocx(sheet,false,api,c);
 const pdfOrder=htmlMatches(oldStudent)[0].right,wordOrder=wordMatches(oldWord)[0].right;
 assert.deepEqual(pdfOrder,expected);assert.deepEqual(wordOrder,['أ) 75%','ب) 20%','ج) 50%','د) 25%']);assert.notDeepEqual(pdfOrder,wordOrder);
 await fs.writeFile(path.join(output,'before-projection.json'),JSON.stringify({pdfOrder,wordOrder,matchRight:oldStudent.items[0].matchRight,targets:oldStudent.items[0].targets},null,2)+'\n');
 return {pdfOrder,wordOrder,cause:'client rotated matchRight while HTML preferred retained targets and Word dropped targets'};
});
await check('MATCH-02','Question 18 keeps identical visible columns and letter assignments in raw preview, student PDF DOM and actual Word API output',async()=>{
 const sheet=asSheet([q18]),before=JSON.stringify(sheet),student=clone(client.sanitizeSheetForPrint(sheet,false));const bytes=await apiDocx(sheet),word=wordMatches(bytes)[0];
 assert.deepEqual(htmlMatches(sheet)[0].right,expected);assert.deepEqual(htmlMatches(student)[0].right,expected);assert.deepEqual(word.right,expected);assert.equal(JSON.stringify(sheet),before);
 noStudentSecrets(student.items[0]);assert.equal(student.items[0].items,undefined);assert.equal(student.items[0].targets,undefined);assert.ok(!JSON.stringify(student).includes('"f1"'));assert.ok(!JSON.stringify(student).includes('"p50"'));
 const files=extractDocxXmlEntries(bytes),xml=files['word/document.xml'];assert.ok(!xml.includes('TEACHER_PRIVATE_SENTINEL'));assert.ok(!wordText(xmlTree(xml)).includes('p50'));
 assert.match(files['word/fontTable.xml'],/Noto Sans Arabic/);assert.match(files['word/fontTable.xml'],/w:name="Noto Sans"/);
 assert.equal(Object.keys(files).filter(name=>name.endsWith('.odttf')).length,4,'The actual API embeds the Arabic and Latin font pairs');
 await fs.writeFile(path.join(output,'Wisaa-V12-Matching-Student.docx'),bytes);return {right:word.right,leftBlank:word.left.every(s=>/\(\s*\)/.test(s)),modelId};
});
await check('MATCH-03','Teacher in-place keys point to the exact student column letters without changing semantic key ids',async()=>{
 const sheet=asSheet([q18]),before=JSON.stringify(q18);const teacher=apiQuestion(q18,true);
 assert.deepEqual(teacher.answerKey,q18.answerKey);assert.deepEqual(teacher.items,q18.items);assert.deepEqual(teacher.targets,q18.targets);
 const bytes=await apiDocx(sheet,true,server,client,{inPlaceKey:true,keyStyle:'inplace'});
 const html=htmlMatches(sheet,{key:true})[0],word=wordMatches(bytes)[0];assert.deepEqual(word.right,expected);assert.deepEqual(html.right,expected);assert.deepEqual(badges(html.left),['د','أ','ب','ج']);assert.deepEqual(badges(word.left),badges(html.left));assert.equal(JSON.stringify(q18),before);
 const printKey=clone(client.sanitizeSheetForPrint(sheet,true)),projectedHtml=htmlMatches(printKey,{key:true})[0];assert.deepEqual(printKey.items[0].answerKey,q18.answerKey);assert.deepEqual(badges(projectedHtml.left),badges(html.left));assert.deepEqual(projectedHtml.right,html.right);
 const standaloneKey=await apiDocx(sheet,true),keyText=norm(wordText(xmlTree(extractDocxXmlEntries(standaloneKey)['word/document.xml'])));for(const id of ['f1','f2','p25','p50'])assert.ok(!keyText.includes(id),id);for(const percentage of ['25%','75%','20%','50%'])assert.ok(keyText.includes(percentage),percentage);
 await fs.writeFile(path.join(output,'Wisaa-V12-Matching-Key.docx'),bytes);return {letters:badges(word.left),keyMapPreserved:true};
});
await check('MATCH-04','Explicit targets, categories and legacy matchRight preserve authored order and extra distractors across both formats',async()=>{
 for(const field of ['targets','categories','matchRight']){
  const question={...clone(q18),id:'explicit-'+field};delete question.targets;question[field]=[...clone(q18.targets),{id:'distractor',text:'١٠٠٪'}];const sheet=asSheet([question]);const expectedRight=htmlMatches(sheet)[0].right;const student=clone(client.sanitizeSheetForPrint(sheet,false));assert.deepEqual(htmlMatches(student)[0].right,expectedRight);assert.deepEqual(wordMatches(await apiDocx(sheet))[0].right,expectedRight);assert.equal(expectedRight.length,5);
  const keyed=apiQuestion(question,true);assert.deepEqual(keyed.answerKey,q18.answerKey);assert.equal(keyed.targets.at(-1).id,'distractor');
 }
});
await check('MATCH-05','Legacy map-only questions use one deterministic non-identity shuffle in preview, sanitization, Word and their in-place keys',async()=>{
 for(let seed=0;seed<20;seed++){
  const question={id:'legacy-'+seed,type:'matching',stem:'صل كل كلمة بما يناسبها '+seed,answerKey:{'الأول':'ألف','الثاني':'باء','الثالث':'جيم','الرابع':'دال'},points:4};
  const before=JSON.stringify(question),sheet=asSheet([question]),raw=htmlMatches(sheet)[0];const columns=plan.resolveMatchingColumns(question);
  assert.notDeepEqual(columns.right.map(x=>x.text),Object.values(question.answerKey));const student=clone(client.sanitizeSheetForPrint(sheet,false));assert.deepEqual(htmlMatches(student)[0].right,raw.right);const teacher=apiQuestion(question,true);assert.deepEqual(teacher.answerKey,question.answerKey);
  const word=wordMatches(await apiDocx(sheet,false,server,client,{subject:'لغتي'}))[0];assert.deepEqual(word.right,raw.right);
  const keyedBytes=buildExamKeyDocx({title:sheet.title,modelId,forms:[{label:'أ',questions:[teacher]}],opts:{...opts,inPlaceKey:true}});assert.deepEqual(badges(wordMatches(keyedBytes)[0].left),badges(htmlMatches(sheet,{key:true})[0].left));assert.equal(JSON.stringify(question),before);
 }
 return {seeds:20,identityPermutation:'rejected for each fallback fixture'};
});
await check('MATCH-06','Projection and server normalization are idempotent and never rotate an already fixed list',()=>{
 for(const question of [q18,{id:'legacy-idempotent',type:'matching',stem:'صل كل عنصر بما يناسبه.',points:2,answerKey:{'أول':'ثان','ثالث':'رابع'}}]){
  const once=clone(client.sanitizeSheetForPrint(asSheet([question]),false)),twice=clone(client.sanitizeSheetForPrint(once,false));assert.deepEqual(twice,once);assert.deepEqual(apiQuestion(once.items[0]).matchRight,once.items[0].matchRight);assert.deepEqual(apiQuestion(apiQuestion(question)).matchRight,apiQuestion(question).matchRight);noStudentSecrets(twice.items[0]);
 }
});
await check('MATCH-07','Nested matching in reading keeps its full table, target labels and key letters through the actual API',async()=>{
 for(const language of ['ar','en']){
  const child={...clone(q18),id:'nested-pairs',stem:language==='en'?'Match each fraction with its percentage.':q18.stem};
  const question={id:'reading-pairs',type:'reading_comprehension',stem:language==='en'?'Read the passage and match each fraction.':'اقرأ النص ثم صل العناصر.',passage:language==='en'?'Students practise converting fractions to equivalent percentages.':'يتعلم الطلاب التحويل بين الكسور والنسب المئوية.',subQuestions:[child],answerKey:{'nested-pairs':clone(child.answerKey)},points:4};
  const sheet=asSheet([question]),student=clone(client.sanitizeSheetForPrint(sheet,false)),raw=htmlMatches(sheet,{language})[0];const bytes=await apiDocx(sheet,false,server,client,{language}),word=wordMatches(bytes);assert.equal(word.length,1);assert.deepEqual(word[0].right,raw.right);assert.deepEqual(htmlMatches(student,{language})[0].right,raw.right);noStudentSecrets(student.items[0]);
  const teacher=apiQuestion(question,true);assert.deepEqual(teacher.subQuestions[0].answerKey,child.answerKey);assert.equal(teacher.subQuestions[0].targets.length,4);
  const key=await apiDocx(sheet,true,server,client,{inPlaceKey:true,keyStyle:'inplace',language});assert.deepEqual(badges(wordMatches(key)[0].left),badges(htmlMatches(sheet,{key:true,language})[0].left));
  if(language==='ar'){await fs.writeFile(path.join(output,'Wisaa-V12-Nested-Matching-Student.docx'),bytes);await fs.writeFile(path.join(output,'Wisaa-V12-Nested-Matching-Key.docx'),key);}
 }
});
await check('MATCH-08','All four actual generated forms retain question/key identities and the same matching letter layout per form',async()=>{
 const mcq={id:'choice',type:'mcq',stem:'اختر الإجابة الصحيحة.',points:1,options:[{id:'a',text:'أول'},{id:'b',text:'ثان'},{id:'c',text:'ثالث'}],answerKey:'b'};
 const questions=[clone(q18),mcq];client.S.items=questions;const before=JSON.stringify(questions),data=buildMultiFormAssessment({id:'matching-four-forms',seed:20261202,totalQuestions:2,shuffleOptions:true},questions,4);const sheets=clone(client.formSheets(data));assert.equal(sheets.length,4);
 for(const sheet of sheets){const match=sheet.items.find(q=>q.id==='review-18');assert.deepEqual(match.answerKey,q18.answerKey);assert.deepEqual(match.targets,q18.targets);const bytes=await apiDocx(sheet);assert.deepEqual(wordMatches(bytes)[0].right,htmlMatches(clone(client.sanitizeSheetForPrint(sheet,false)))[0].right);assert.deepEqual(wordMatches(bytes)[0].right,expected);}
 assert.equal(JSON.stringify(questions),before);return {forms:4,sourceAndKeys:'unchanged'};
});
await check('MATCH-09','Twenty matching rows retain the same order and all keys without the former sixteen-entry truncation',async()=>{
 for(const language of ['ar','en']){
  const question={id:'twenty-pairs-'+language,type:'matching',stem:language==='ar'?'صل كل عبارة بالمقابل الصحيح.':'Match each phrase with the correct item.',points:20,items:Array.from({length:20},(_,i)=>({id:'l'+i,text:(language==='ar'?'العبارة ':'Phrase ')+i})),targets:Array.from({length:20},(_,i)=>({id:'r'+((i+7)%20),text:(language==='ar'?'المقابل ':'Target ')+((i+7)%20)})),answerKey:Object.fromEntries(Array.from({length:20},(_,i)=>['l'+i,'r'+i]))};const sheet=asSheet([question]);const studentWord=wordMatches(await apiDocx(sheet,false,server,client,{language,subject:language==='en'?'English':'لغتي'}))[0];assert.equal(studentWord.right.length,20);assert.deepEqual(studentWord.right,htmlMatches(sheet,{language})[0].right);const teacher=apiQuestion(question,true);assert.equal(Object.keys(teacher.answerKey).length,20);assert.deepEqual(teacher.answerKey,question.answerKey);assert.equal(teacher.targets.length,20);
  const key=await apiDocx(sheet,true,server,client,{inPlaceKey:true,keyStyle:'inplace',language,subject:language==='en'?'English':'لغتي'});const keyedWord=wordMatches(key)[0],keyedHtml=htmlMatches(sheet,{key:true,language})[0];assert.deepEqual(keyedWord.right,keyedHtml.right);assert.deepEqual(badges(keyedWord.left),badges(keyedHtml.left));assert.ok(keyedWord.right[10].startsWith('11)'));
 }
});
const receipt={suite:'wisaa-matching-parity-v12',scope:'Source HTML DOM, actual wizard projection and same-origin Word API function plus OOXML; no browser, PDF rasterization, native Word or deployment claim.',passed:checks.every(x=>x.status!=='fail'),summary:{passed:checks.filter(x=>x.status==='pass').length,failed:checks.filter(x=>x.status==='fail').length,notRun:checks.filter(x=>x.status==='not_run').length},checks};await fs.writeFile(path.join(output,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify({passed:receipt.passed,summary:receipt.summary,checks:checks.length,receipt:path.join(output,'receipt.json')}));if(!receipt.passed)process.exitCode=1;
