import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {Miniflare} from 'miniflare';
import * as library from '../cloudflare/published81/wisaa/wisaa-library.mjs';
import * as bundles from '../cloudflare/published81/wisaa/collection-bundle.mjs';
import {extractDocxXmlEntries,normalizeSaudiPrintOpts,buildExamSheetDocx} from '../cloudflare/published81/wisaa/docx-export.mjs';
const root=path.resolve(import.meta.dirname,'..'),out=path.resolve(process.argv[2]||path.join(root,'../evidence/implementation-v12/collections'));
await fs.mkdir(out,{recursive:true});
const yamalMarkBytes=new Uint8Array(await fs.readFile(path.join(root,'cloudflare/published81/wisaa/visual-assets/yamal-mark.png')));
const resolvePrintAssets=async opts=>['yamal','yamal_alt'].includes(opts?.headerLayout)?{yamalMarkBytes}:{};
const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("collection source verification")}}',compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},d1Databases:{DB:'collections-v12'},d1Persist:false,outboundService:async()=>new Response('blocked',{status:503})}),db=await mf.getD1Database('DB');
const schema=await fs.readFile(path.join(root,'cloudflare/migrations/0013_wisaa_complete.sql'),'utf8'),part=schema.slice(schema.indexOf('CREATE TABLE IF NOT EXISTS wisaa_library_items'),schema.indexOf('CREATE TABLE IF NOT EXISTS wisaa_teacher_records'));
for(const sql of part.split(';').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
for(const file of ['cloudflare/migrations/0017_wisaa_library_versions_shares.sql','cloudflare/migrations/0020_wisaa_collection_bundles.sql'])for(const sql of (await fs.readFile(path.join(root,file),'utf8')).split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
const now=Date.now(),owner={teacherId:'bundle_owner',scopeId:'t:bundle_owner'},peer={teacherId:'bundle_peer',scopeId:'t:bundle_peer'},permission={licenseStatus:'original',sourceName:'محتوى أصلي للتحقق من حزمة الموارد',ownerName:'معلم اصطناعي للتحقق',permissionScope:'copy_and_adapt',declarationAccepted:true};
const q1={id:'c1',type:'mcq',stem:'أي عدد ينتج من جمع تسعة وخمسة؟',options:['12','13','14','15'],correctIndex:2,answerKey:'14',points:2,explanation:'شرح سري فريد للمعلّم: 9 + 5 = 14'};
const q2={id:'c2',type:'numeric',stem:'احسب مساحة مستطيل طوله ستة سنتيمترات وعرضه خمسة.',answerKey:'30',acceptedAnswers:['30','٣٠'],unit:'سم²',points:3,tolerance:0};
const q3={id:'c3',type:'essay',stem:'فسّر لماذا يفيد التحقق من الحل بطريقة أخرى.',modelAnswer:'إجابة نموذجية سرية: تكشف الطريقة المستقلة أخطاء الحساب.',rubric:[{name:'وضوح التفسير',max:2}],points:2,answerLines:5};
const q4={id:'c4',type:'true_false',stem:'المثلث له ثلاثة أضلاع.',options:['صواب','خطأ'],answerKey:'صواب',correctIndex:0,points:1};
const q5={id:'c5',type:'reading_comprehension',stem:'اقرأ النص ثم أجب عن السؤالين.',passage:'زرعت سلمى شتلتين في حديقة المدرسة، واعتنت بهما طوال الأسبوع.',points:4,subQuestions:[{id:'s1',type:'short_answer',stem:'ماذا زرعت سلمى؟',answerKey:'شتلتين',acceptedAnswers:['شتلتين'],points:2},{id:'s2',type:'short_answer',stem:'أين زرعت سلمى الشتلتين؟',answerKey:'في حديقة المدرسة',modelAnswer:'مفتاح داخلي لا يرسل للطالب',points:2}]};
const q6={id:'c6',type:'short_answer',stem:'اكتب فائدة واحدة للاعتناء بالنباتات.',answerKey:'تحسين البيئة',acceptedAnswers:['تحسين البيئة'],points:2,answerLines:3};
let sourceA,sourceB,sourceC,collection,bundle,token;const checks=[];
async function check(name,fn){try{const facts=await fn();checks.push({name,passed:true,...(facts?{facts}:{})});}catch(e){checks.push({name,passed:false,error:String(e.stack||e)});}}
const rejects=(fn,code)=>assert.rejects(fn,e=>e.code===code);
const plainXml=xml=>[...xml.matchAll(/<(?:w|m):t\b[^>]*>([\s\S]*?)<\/(?:w|m):t>/g)].map(m=>m[1]).join('').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'');
// Reuse the paper suite's synthetic DOM, then execute the real collection
// client, paginator and download entry point. No browser or CSS claims here.
const paperTest=await fs.readFile(path.join(root,'scripts/check-wisaa-paper-v10.mjs'),'utf8');
const fixtureContext=vm.createContext({});
const fixtureStart=paperTest.indexOf('class Node {'),fixtureEnd=paperTest.indexOf('function environment(');
assert.ok(fixtureStart>=0&&fixtureEnd>fixtureStart,'Shared paper DOM fixture boundaries must exist');
vm.runInContext(paperTest.slice(fixtureStart,fixtureEnd)+';globalThis.FixtureNode=Node;',fixtureContext);
const FixtureNode=fixtureContext.FixtureNode;
for(const name of ['id','href'])Object.defineProperty(FixtureNode.prototype,name,{get(){return this.attrs[name]||'';},set(value){this.attrs[name]=String(value);},configurable:true});
Object.defineProperty(FixtureNode.prototype,'firstChild',{get(){return this.childNodes[0]||null;}});
const baseHeight=Object.getOwnPropertyDescriptor(FixtureNode.prototype,'height').get;
Object.defineProperty(FixtureNode.prototype,'height',{get(){return this.hidden?0:this.fixedHeight|| (this.classList.contains('cb-resource-head')?70:this.tagName==='A'?10:baseHeight.call(this));}});
FixtureNode.prototype.click=function(){};
const browserSource=await Promise.all(['create-paper.js','visual-assets/wisaa-create-pdf.js','visual-assets/collection-bundle.js'].map(file=>fs.readFile(path.join(root,'cloudflare/published81/wisaa',file),'utf8')));
async function paginationFixture(resourceId=''){
 const nodes=Object.fromEntries(['cp-root','cp-pdf','cp-native-text','cb-word','cp-pdf-status','cb-title','cb-summary'].map(id=>[id,new FixtureNode(id==='cp-root'?'main':'div')]));
 nodes['cp-root'].setAttribute('aria-busy','true');
 const document={createElement:t=>new FixtureNode(t),createElementNS:(_,t)=>new FixtureNode(t),createTextNode:t=>new FixtureNode('#text',String(t)),createDocumentFragment:()=>new FixtureNode('#fragment'),getElementById:id=>nodes[id]||null,body:new FixtureNode('body'),head:new FixtureNode('head'),fonts:{ready:Promise.resolve()},title:'حزمة تحقق الترقيم',readyState:'complete',addEventListener(){}};
 document.body.append(...Object.values(nodes));
 const pathname='/wisaa/collections/'+'t'.repeat(43),search=resourceId?'?resource='+resourceId:'',origin='https://wisaa.example';
 const resources=[{id:'r1',title:'مورد متعدد الصفحات',questions:Array.from({length:4},(_,i)=>({...q1,id:'paging-'+i}))},{id:'r2',title:'مورد مستقل قصير',questions:[{...q4,id:'paging-single'}]}].map(r=>({...r,subject:'مهارات',grade:'ابتدائي',sourceVersion:1,contentHash:'1'.repeat(64),questionCount:r.questions.length,points:r.questions.reduce((n,q)=>n+q.points,0),path:pathname+'?resource='+r.id,print:{header:'saudi',headerLayout:'school',scoreTableMode:'none',coverMode:'inline',digits:'en',color:'slate'}}));
 const manifest={title:'حزمة ترقيم أصلية',version:1,path:pathname,resources:resourceId?resources.filter(r=>r.id===resourceId):resources,resourceCount:2,questionCount:5,expiresAt:Date.now()+86400000};
 const rendered=[],pdfRuns=[];let downloads=0;
 const window={qrcode:()=>({addData(){},make(){},getModuleCount:()=>1,isDark:()=>true}),html2canvas:async page=>{rendered.push(page.cloneNode(true));return {width:1,height:1,toBlob:cb=>cb(new Blob([new Uint8Array([0])]))};},PDFLib:{PDFName:{of:s=>s},PDFString:{of:s=>s},rgb:(r,g,b)=>({r,g,b}),PDFDocument:{create:async()=>{const run={pages:[],annotations:[]};pdfRuns.push(run);return {context:{obj:x=>x,register:x=>x},setTitle(){},setAuthor(){},setCreator(){},setSubject(){},setKeywords(){},addPage(){const ref=run.pages.length+1,p={ref,drawImage(){},drawRectangle(){},getWidth:()=>595.276,getHeight:()=>841.89,node:{addAnnot:a=>run.annotations.push({page:ref,...a})}};run.pages.push(p);return p;},embedPng:async()=>({}),save:async()=>new Uint8Array([37,80,68,70])};}}}};
 window.html2canvas.wisaaArabicRunFix='same-line-v1';
 class FixtureURL extends URL{static createObjectURL(){downloads++;return 'blob:fixture';}static revokeObjectURL(){}}
 const sandbox={window,document,URL:FixtureURL,URLSearchParams,Blob,Map,WeakMap,Uint8Array,TextEncoder,location:{pathname,search,origin,hostname:'wisaa.example',href:origin+pathname+search},fetch:async()=>({ok:true,json:async()=>manifest}),setTimeout:fn=>{fn();return 1;},getComputedStyle:()=>({getPropertyValue:()=> '#123f43'})};
 const context=vm.createContext(sandbox);vm.runInContext(browserSource[0],context);
 const originalRender=window.WisaaPaper.render;
 window.WisaaPaper.render=(...args)=>{const p=originalRender(...args);for(const [selector,height]of [['.cp-cliche-t1',80],['.cp-sh-titleband',40],['.cp-cliche-t2',35],['.cp-sec-banner',30],['.cp-closing',20],['.cp-continuation-header',50],['.cp-q',160]])p.querySelectorAll(selector).forEach(n=>n.fixedHeight=height);return p;};
 vm.runInContext(browserSource[1],context);vm.runInContext(browserSource[2],context);
 for(let i=0;i<100&&nodes['cp-root'].getAttribute('aria-busy')!=='false';i++)await new Promise(resolve=>setImmediate(resolve));
 assert.equal(nodes['cp-root'].getAttribute('aria-busy'),'false',nodes['cp-pdf-status'].textContent);assert.equal(nodes['cp-pdf'].disabled,false,nodes['cp-pdf-status'].textContent);
 return {root:nodes['cp-root'],window,document,rendered,pdfRuns,status:nodes['cp-pdf-status'],downloads:()=>downloads};
}
const pageNumbers=pages=>Array.from(pages,p=>p.querySelector('.cp-pdf-page-footer').querySelector('b').textContent);
try{
await check('Three original source resources become one ordered collection',async()=>{
 const create=(title,questions,headerLayout)=>library.createLibraryItem(db,owner,{kind:'form',title,subject:'الرياضيات والقراءة',grade:'المرحلة الابتدائية',provenance:permission,payload:{questions,print:{headerLayout,teacher:'اسم معلم خاص',school:'مدرسة نموذجية',scoreTableMode:'sections'}}},now);
 [sourceA,sourceB,sourceC]=await Promise.all([create('المورد الأول — العمليات والمساحة',[q1,q2],'school'),create('المورد الثاني — التفسير والهندسة',[q3,q4],'yamal'),create('المورد الثالث — فهم المقروء',[q5,q6],'academic')]);
 collection=await library.createLibraryItem(db,owner,{kind:'collection',title:'حزمة المهارات المتنوعة',subject:'مهارات',grade:'ابتدائي',provenance:permission,payload:{description:'ثلاثة موارد أصلية للتحقق من الترتيب والفهرس والإصدارات. ليست نماذج وزارية أو توقعًا لاختبار قادم.',children:[sourceA,sourceB,sourceC].map(s=>({title:s.title,sourceItemId:s.id,sourceVersion:s.version,payload:s.payload}))}},now+1);
 assert.equal(collection.payload.children.length,3);
});
await check('Creation pins the current version and refuses stale or foreign ownership',async()=>{
 await rejects(()=>bundles.createCollectionBundle(db,owner,collection.id,{expectedVersion:999},now+2),'library_version_conflict');
 await rejects(()=>bundles.createCollectionBundle(db,peer,collection.id,{expectedVersion:1},now+2),'library_item_not_found');
 bundle=await bundles.createCollectionBundle(db,owner,collection.id,{expectedVersion:1,expiresInDays:30},now+2);token=bundle.path.split('/').pop();
 assert.equal(bundle.audience,'student');assert.equal(bundle.resourceCount,3);assert.equal(bundle.questionCount,6);assert.deepEqual(bundle.resources.map(r=>r.id),['r1','r2','r3']);assert.deepEqual(bundle.resources.map(r=>r.sourceVersion),[1,1,1]);
 const stored=await db.prepare('SELECT token_hash,manifest_json FROM wisaa_library_bundles WHERE id=?').bind(bundle.id).first();assert.match(stored.token_hash,/^[a-f0-9]{64}$/);assert.notEqual(stored.token_hash,token);assert.equal(stored.manifest_json.includes('127.0.0.1'),false);assert.equal(stored.manifest_json.includes('https://'),false);
 await fs.writeFile(path.join(out,'Wisaa-V12-Collection-Student.json'),JSON.stringify(bundle,null,2));return {resources:3,questions:6,version:1};
});
await check('Student projection has no answer keys, rubric, private names or listening script, including nested items',async()=>{
 const view=await bundles.getPublicCollectionBundle(db,token,{},now+3),json=JSON.stringify(view);
 for(const forbidden of ['answerKey','modelAnswer','correctIndex','acceptedAnswers','rubric','tolerance','شرح سري فريد','اسم معلم خاص','مفتاح داخلي'])assert.equal(json.includes(forbidden),false,forbidden);
 assert.equal(view.resources[0].subject,sourceA.subject);assert.equal(view.resources[0].grade,sourceA.grade);assert.equal(view.resources[0].print.headerLayout,'school');assert.equal(view.resources[0].print.school,'مدرسة نموذجية');assert.equal(view.resources[2].questions[0].subQuestions.length,2);
 const long='نص عربي '.repeat(5000)+'نهاية محفوظة';const complete=bundles.studentBundleQuestion({id:'long',type:'mcq',stem:long,passage:long,options:[long],points:1});assert.equal(complete.stem,long);assert.equal(complete.passage,long);assert.equal(complete.options[0],long);
 const audio=bundles.studentBundleQuestion({id:'a',type:'listening',stem:'استمع',audio:{ttsText:'نص الاستماع سري',transcript:'سر'},points:1});assert.equal(audio.audio,undefined);
 assert.throws(()=>bundles.studentBundleQuestion({id:'a',stem:'صورة',media:{svg:'<svg/>'}}),e=>e.code==='bundle_media_requires_image');
 assert.throws(()=>bundles.studentBundleQuestion({id:'a',stem:'صورة',media:{src:'/assets/../private.svg'}}),e=>e.code==='bundle_media_requires_image');
 assert.throws(()=>bundles.studentBundleQuestion({id:'a',stem:'صورة',media:{src:'javascript:bad'}}),e=>e.code==='bundle_media_requires_image');
 const nested=bundles.studentBundleQuestion({id:'a',stem:'اختر',options:[{id:'a',text:'خيار',correct:true,answerKey:'سر',score:2}],points:1});assert.deepEqual(nested.options,[{id:'a',text:'خيار'}]);
});
await check('Each resource has its own pinned URL and preserves resource-specific headers',async()=>{
 const view=await bundles.getPublicCollectionBundle(db,token,{resourceId:'r2'},now+3);assert.equal(view.resources.length,1);assert.equal(view.resources[0].title,sourceB.title);assert.equal(view.resources[0].print.headerLayout,'yamal');assert.equal(view.resources[0].questionCount,2);assert.equal(view.resources[0].path,bundle.path+'?resource=r2');
 await rejects(()=>bundles.getPublicCollectionBundle(db,token,{resourceId:'r999'},now+3),'bundle_resource_not_found');
 await rejects(()=>bundles.getPublicCollectionBundle(db,token,{resourceId:'r4'},now+3),'bundle_resource_not_found');
});
await check('Updates of the collection or source never alter an issued bundle',async()=>{
 await library.updateLibraryItem(db,owner,sourceA.id,{expectedVersion:1,changeReason:'تغيير سؤال في الأصل',payload:{...sourceA.payload,questions:[{...q1,stem:'سؤال أحدث غير موجود بالحزمة'}]}},now+4);
 await library.updateLibraryItem(db,owner,collection.id,{expectedVersion:1,changeReason:'عكس ترتيب الحزمة',payload:{...collection.payload,children:[...collection.payload.children].reverse()}},now+5);
 const old=await bundles.getPublicCollectionBundle(db,token,{},now+6);assert.equal(old.version,1);assert.equal(old.resources[0].title,sourceA.title);assert.equal(old.resources[0].questions[0].stem,q1.stem);
});
await check('Owner key read is authenticated and cannot be acquired through the public token',async()=>{
 await rejects(()=>bundles.getTeacherCollectionBundle(db,null,bundle.id,now+7),'login_required');
 await rejects(()=>bundles.getTeacherCollectionBundle(db,peer,bundle.id,now+7),'bundle_not_found');
 const key=await bundles.getTeacherCollectionBundle(db,owner,bundle.id,now+7);assert.equal(key.audience,'teacher');assert.equal(key.resources[2].questions[0].subQuestions[0].answerKey,'شتلتين');assert.equal(key.resources[0].path,undefined);
 await fs.writeFile(path.join(out,'Wisaa-V12-Collection-Key-Local-Fixture.json'),JSON.stringify(key,null,2));
});
await check('Word bundle has cover, clickable index, three bookmarks, three QR images, resource versions and no student key',async()=>{
 const result=await bundles.exportPublicCollectionDocx(db,token,{resolvePrintAssets,origin:'https://wisaa.example'},now+8),entries=extractDocxXmlEntries(result.bytes),xml=entries['word/document.xml'];
 assert.equal(result.resourceCount,3);assert.equal(result.questionCount,6);
 for(const r of [sourceA,sourceB,sourceC])assert.ok(xml.includes(r.title));
 for(let i=1;i<=3;i++){assert.ok(xml.includes('w:anchor="WisaaResource'+i+'"'));assert.ok(xml.includes('w:name="WisaaResource'+i+'"'));assert.ok(xml.includes('PAGEREF WisaaResource'+i));assert.ok(xml.includes('?resource=r'+i));}
 for(const text of ['شرح سري فريد','إجابة نموذجية سرية','مفتاح داخلي','اسم معلم خاص'])assert.equal(xml.includes(text),false,text);
 assert.ok(xml.includes('فهرس الموارد'));assert.ok(plainXml(xml).includes('إصدار المصدر: 1'));assert.ok(xml.includes('HYPERLINK'));assert.ok(Object.keys(entries).filter(k=>k.startsWith('word/media/img')&&k.endsWith('.png')).length>=3);
 await fs.writeFile(path.join(out,'Wisaa-V12-Collection-Student.docx'),result.bytes);await fs.writeFile(path.join(out,'Wisaa-V12-Collection-Student.xml'),xml);
 return {bytes:result.bytes.length,bookmarks:3,qrImages:3,indexPageReferences:3};
});
await check('Teacher Word keeps the same resource order and answer keys but no public capability URL',async()=>{
 await rejects(()=>bundles.exportTeacherCollectionKey(db,peer,bundle.id,{resolvePrintAssets,origin:'https://wisaa.example'},now+8),'bundle_not_found');
 const result=await bundles.exportTeacherCollectionKey(db,owner,bundle.id,{resolvePrintAssets,origin:'https://wisaa.example'},now+8),xml=extractDocxXmlEntries(result.bytes)['word/document.xml'];
 assert.ok(xml.includes('شرح سري فريد'));assert.ok(xml.includes('إجابة نموذجية سرية'));assert.equal(xml.includes(token),false);assert.ok(xml.includes('مفاتيح الإجابة'));
 await fs.writeFile(path.join(out,'Wisaa-V12-Collection-Key.docx'),result.bytes);return {bytes:result.bytes.length};
});
await check('Chosen ministry, basmala, gender, date and font survive student and teacher bundle projection',async()=>{
 const print={header:'saudi',headerLayout:'school',ministry:true,gov1:'المملكة العربية السعودية',gov2:'وزارة التعليم',school:'مدرسة مراجعة',basmala:false,studentGender:'girls',staffGender:'female',date:'1448/05/10',day:'الأحد',period:'الأولى',font:'traditional',closingSignatures:true,coverMode:'separate',teacher:'اسم خاص لا يشارك',principal:'اسم خاص آخر'};
 const source=await library.createLibraryItem(db,owner,{kind:'form',title:'مورد ترويسة محفوظة',provenance:permission,payload:{questions:[q1],print}},now+8),issued=await bundles.createCollectionBundle(db,owner,source.id,{expectedVersion:1},now+8),t=issued.path.split('/').pop();
 const pub=await bundles.getPublicCollectionBundle(db,t,{},now+8),key=await bundles.getTeacherCollectionBundle(db,owner,issued.id,now+8),base=normalizeSaudiPrintOpts(print);
 for(const view of [pub,key]){const raw=view.resources[0].print,n=normalizeSaudiPrintOpts(raw);for(const name of ['headerLayout','ministry','gov1','gov2','basmala','studentGender','staffGender','date','day','period','font','coverMode','closingSignatures'])assert.equal(n[name],base[name],name);assert.equal(raw.teacher,undefined);assert.equal(raw.principal,undefined);}
});
await check('Local SVG diagrams, including reading subquestions, are embedded in both Word outputs or fail explicitly',async()=>{
 const p1='/assets/figures/v12-parallel.svg',p2='/assets/figures/v12-triangle.svg',svg1='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 100"><path d="M10 25H170M10 75H170M45 5L130 95" fill="none" stroke="black" stroke-width="3"/></svg>',svg2='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 100"><path d="M10 90L90 10L170 90Z" fill="none" stroke="black" stroke-width="3"/></svg>';
 const qs=[{...q1,media:{src:p1,alt:'مستقيمان وقاطع'}},{...q5,subQuestions:[{...q5.subQuestions[0],media:{src:p2,alt:'مثلث توضيحي'}},q5.subQuestions[1]]}];
 const source=await library.createLibraryItem(db,owner,{kind:'form',title:'مورد رسوم محلية',provenance:permission,payload:{questions:qs,print:{headerLayout:'school',keyStyle:'inplace'}}},now+8),issued=await bundles.createCollectionBundle(db,owner,source.id,{expectedVersion:1},now+8),t=issued.path.split('/').pop();
 await rejects(()=>bundles.exportPublicCollectionDocx(db,t,{resolvePrintAssets,origin:'https://wisaa.example'},now+8),'bundle_illustration_unavailable');
 await rejects(()=>bundles.exportPublicCollectionDocx(db,t,{resolvePrintAssets,origin:'https://wisaa.example',resolveSvgAssets:async()=>new Map()},now+8),'bundle_illustration_unavailable');
 let foundNested=false;const resolveSvgAssets=async forms=>{foundNested=forms[0].questions.some(q=>q.media?.src===p2);return new Map([[p1,svg1],[p2,svg2]]);};
 const student=await bundles.exportPublicCollectionDocx(db,t,{resolvePrintAssets,origin:'https://wisaa.example',resolveSvgAssets},now+8),single=await bundles.exportPublicCollectionDocx(db,t,{resolvePrintAssets,origin:'https://wisaa.example',resourceId:'r1',resolveSvgAssets},now+8),teacher=await bundles.exportTeacherCollectionKey(db,owner,issued.id,{resolvePrintAssets,origin:'https://wisaa.example',resolveSvgAssets},now+8);
 assert.equal(foundNested,true);
 for(const result of [student,single,teacher]){const entries=extractDocxXmlEntries(result.bytes),svgs=Object.entries(entries).filter(([name])=>name.endsWith('.svg'));assert.equal(svgs.length,2);assert.ok(svgs.some(([,text])=>text.includes('M10 25H170')));assert.ok(svgs.some(([,text])=>text.includes('M10 90L90 10L170 90Z')));}
 await fs.writeFile(path.join(out,'Wisaa-V12-Collection-Illustrated-Student.docx'),student.bytes);await fs.writeFile(path.join(out,'Wisaa-V12-Collection-Illustrated-Key.docx'),teacher.bytes);
});
await check('Resource-specific Word export includes only the selected resource',async()=>{
 const result=await bundles.exportPublicCollectionDocx(db,token,{resolvePrintAssets,origin:'https://wisaa.example',resourceId:'r2'},now+8),xml=extractDocxXmlEntries(result.bytes)['word/document.xml'];
 assert.equal(result.resourceCount,1);assert.ok(xml.includes(q3.stem));assert.equal(xml.includes(q1.stem),false);assert.equal(xml.includes(q5.stem),false);
});
await check('Word page fields identify the whole bundle or independent resource; ordinary exams keep their label',async()=>{
 const all=await bundles.exportPublicCollectionDocx(db,token,{resolvePrintAssets,origin:'https://wisaa.example'},now+8),single=await bundles.exportPublicCollectionDocx(db,token,{resolvePrintAssets,origin:'https://wisaa.example',resourceId:'r2'},now+8),key=await bundles.exportTeacherCollectionKey(db,owner,bundle.id,{resolvePrintAssets,origin:'https://wisaa.example'},now+8);
 for(const result of [all,key]){const entries=extractDocxXmlEntries(result.bytes);assert.ok(plainXml(entries['word/document.xml']).includes('صفحات الحزمة'));assert.ok(entries['word/document.xml'].includes('NUMPAGES'));assert.ok(Object.entries(entries).some(([name,xml])=>name.startsWith('word/footer')&&xml.includes('PAGE')&&xml.includes('NUMPAGES')));}
 const one=extractDocxXmlEntries(single.bytes)['word/document.xml'];assert.ok(plainXml(one).includes('صفحات المورد'));assert.equal(plainXml(one).includes('صفحات الحزمة'),false);
 for(const [headerLanguage,label]of [['ar','الصفحات'],['en','Pages']]){const xml=extractDocxXmlEntries(buildExamSheetDocx({title:'اختبار عادي',forms:[{label:'أ',questions:[q1]}],opts:normalizeSaudiPrintOpts({header:'saudi',headerLayout:'school',headerLanguage})}))['word/document.xml'];assert.ok(plainXml(xml).includes(label));assert.equal(plainXml(xml).includes('صفحات الحزمة'),false);assert.equal(plainXml(xml).includes('Bundle pages'),false);}
 return {bundle:'NUMPAGES / صفحات الحزمة',resource:'NUMPAGES / صفحات المورد',ordinary:'existing labels and fields'};
});
await check('Measured multi-page collection has one global sequence, correct index destinations and stable repeat export',async()=>{
 const e=await paginationFixture();assert.equal(e.root.getAttribute('data-bundle-pages'),'4');
 assert.equal(e.root.querySelector('.cb-cover').getAttribute('data-digits-mode'),'en','Cover numbering uses the first resource’s requested digits');
 assert.deepEqual(Array.from(e.root.querySelectorAll('[data-resource-page]'),n=>n.textContent),['2','4']);
 for(const val of e.root.querySelectorAll('[data-pages-val]')){assert.equal(val.textContent,'4');assert.equal(val.parentNode.querySelector('b').textContent,'صفحات الحزمة:');}
 const source=e.root.cloneNode(true);await e.window.WisaaPrintPages.paginatePreview(source);assert.deepEqual(pageNumbers(source.querySelectorAll('.cp-pdf-sheet')),['1 / 4','2 / 4','3 / 4','4 / 4']);
  const native=await e.window.WisaaDirectPdf.prepareText();assert.equal(native.pages,4);
  assert.deepEqual(pageNumbers(e.document.body.querySelector('.cp-pdf-text-print').querySelectorAll('.cp-pdf-sheet')),['1 / 4','2 / 4','3 / 4','4 / 4']);
  e.window.WisaaDirectPdf.releaseText();assert.equal(e.document.body.querySelector('.cp-pdf-text-print'),null);
 for(let run=0;run<2;run++){
  await e.window.WisaaDirectPdf.download();const pages=e.rendered.slice(run*4,(run+1)*4);assert.equal(pages.length,4,e.status.textContent);assert.deepEqual(pageNumbers(pages),['1 / 4','2 / 4','3 / 4','4 / 4']);
  assert.deepEqual(pages.map(p=>p.getAttribute('data-bundle-resource')),[null,'r1','r1','r2']);
  for(const page of pages)for(const value of page.querySelectorAll('[data-pages-val]'))assert.equal(value.textContent,'4');
  const annotations=e.pdfRuns[run].annotations;assert.equal(annotations.length,6);assert.deepEqual(annotations.filter(a=>a.page===1).map(a=>a.Dest[0]),[2,4]);assert.deepEqual(annotations.filter(a=>a.Dest&&a.page!==1).map(a=>a.Dest[0]),[1,1]);assert.deepEqual(annotations.filter(a=>a.A).map(a=>new URL(a.A.URI).search),['?resource=r1','?resource=r2']);
 }
 assert.equal(e.downloads(),2);assert.equal(e.window.html2canvas.wisaaArabicRunFix,'same-line-v1');assert.equal(e.root.querySelectorAll('.cp-pdf-sheet').length,0);
 return {pages:4,resourcePages:{r1:[2,3],r2:[4]},index:[2,4],internalLinks:4,externalLinks:2,repeatedExports:2,scope:'real collection client and PDF entry point; synthetic geometry/canvas/PDF adapters'};
});
await check('Independent r2 exports 1/1, while ordinary forms retain per-form numbering',async()=>{
 const single=await paginationFixture('r2');assert.equal(single.root.getAttribute('data-bundle-pages'),'1');assert.equal(single.root.querySelectorAll('.cb-cover').length,0);assert.equal(single.root.querySelectorAll('[data-resource-page]').length,0);
 for(const value of single.root.querySelectorAll('[data-pages-val]')){assert.equal(value.textContent,'1');assert.equal(value.parentNode.querySelector('b').textContent,'صفحات المورد:');}
 await single.window.WisaaDirectPdf.download();assert.deepEqual(pageNumbers(single.rendered),['1 / 1']);assert.equal(single.pdfRuns[0].annotations.length,1);assert.equal(new URL(single.pdfRuns[0].annotations[0].A.URI).search,'?resource=r2');
 const ordinary=await paginationFixture();ordinary.root.removeAttribute('data-collection-page-scope');ordinary.root.querySelector('.cb-cover').remove();
 for(const value of ordinary.root.querySelectorAll('[data-pages-val]'))value.parentNode.querySelector('b').textContent='الصفحات:';
 await ordinary.window.WisaaDirectPdf.download();assert.deepEqual(pageNumbers(ordinary.rendered),['1 / 2','2 / 2','1 / 1']);
 assert.deepEqual(ordinary.rendered.flatMap(p=>Array.from(p.querySelectorAll('[data-pages-val]'),v=>v.textContent)),['2','1']);
 assert.ok(ordinary.rendered.flatMap(p=>Array.from(p.querySelectorAll('[data-pages-val]'),v=>v.parentNode.querySelector('b').textContent)).every(t=>t==='الصفحات:'));
 return {independentPages:1,independentNumber:'1 / 1',ordinaryNumbers:['1 / 2','2 / 2','1 / 1'],ordinaryHeaderCounts:[2,1]};
});
await check('Live revocation of a nested source stops every public URL and export',async()=>{
 const current=await library.getLibraryItem(db,owner,sourceB.id);await library.updateLibraryItem(db,owner,sourceB.id,{expectedVersion:1,changeReason:'سحب إذن المصدر',payload:{...current.payload,provenance:{...current.payload.provenance,revoked:true}}},now+9);
 await rejects(()=>bundles.getPublicCollectionBundle(db,token,{},now+10),'bundle_source_permission_inactive');await rejects(()=>bundles.getPublicCollectionBundle(db,token,{resourceId:'r1'},now+10),'bundle_source_permission_inactive');await rejects(()=>bundles.exportPublicCollectionDocx(db,token,{resolvePrintAssets,origin:'https://wisaa.example'},now+10),'bundle_source_permission_inactive');
});
await check('Bundle revocation, expiry, and history remain owner-scoped',async()=>{
 await rejects(()=>bundles.revokeCollectionBundle(db,peer,bundle.id,now+11),'bundle_not_found');
 const list=await bundles.listCollectionBundles(db,owner,collection.id);assert.equal(list.bundles.length,1);
 await bundles.revokeCollectionBundle(db,owner,bundle.id,now+11);await rejects(()=>bundles.getPublicCollectionBundle(db,token,{},now+12),'bundle_inactive');
 const simple=await bundles.createCollectionBundle(db,owner,sourceC.id,{expectedVersion:1,expiresInDays:1},now+13),t=simple.path.split('/').pop();await rejects(()=>bundles.getPublicCollectionBundle(db,t,{},now+13+86400001),'bundle_inactive');
});
await check('Invalid marks and inconsistent reading weights cannot be silently changed on bundle export',async()=>{
 for(const [q,code] of [[{...q2,points:-3},'bundle_question_points'],[{...q5,points:1},'bundle_composite_points']]){
  const item=await library.createLibraryItem(db,owner,{kind:'form',title:'تحقق الدرجات',provenance:permission,payload:{questions:[q]}},now+14);
  await rejects(()=>bundles.createCollectionBundle(db,owner,item.id,{expectedVersion:1},now+14),code);
 }
});
await check('Empty resource and unproved grants fail explicitly before creating a downloadable snapshot',async()=>{
 const bad=await library.createLibraryItem(db,owner,{kind:'collection',title:'حزمة ناقصة',provenance:permission,payload:{children:[{title:'فارغ',payload:{provenance:permission,questions:[]}}]}},now+14);
 await rejects(()=>bundles.createCollectionBundle(db,owner,bad.id,{expectedVersion:1},now+14),'bundle_resource_empty');
 const no=await library.createLibraryItem(db,owner,{kind:'collection',title:'حزمة بلا إذن',payload:{questions:[q1]}},now+14);await rejects(()=>bundles.createCollectionBundle(db,owner,no.id,{expectedVersion:1},now+14),'source_permission_missing');
});
}finally{await mf.dispose();}
const receipt={schema:'wisaa.collections.v12.source-verification.v1',checkedAt:new Date().toISOString(),passed:checks.filter(x=>x.passed).length,total:checks.length,checks,limits:['Tests call source services on temporary D1; they do not prove hosted authorization or a live browser.','Word package XML and QR presence are checked here; native Word rendering and phone scanning are separate gates.','Fixture examples are original synthetic material, not official exam questions.']};
await fs.writeFile(path.join(out,'verification.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt,null,2));if(receipt.passed!==receipt.total)process.exitCode=1;
