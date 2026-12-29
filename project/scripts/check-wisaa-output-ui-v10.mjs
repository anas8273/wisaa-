// Local functional regressions for the V10 output controls. No browser/provider.
// DOM geometry, fonts and physical device acceptance are assessed separately by root.
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {parse} from 'acorn';
import * as plan from '../cloudflare/published81/wisaa/question-plan.mjs';
import {resolveHeaderSettings} from '../cloudflare/published81/wisaa/docx-export.mjs';
const project=path.resolve(import.meta.dirname,'..');
const dir=path.join(project,'cloudflare/published81/wisaa');
const source=await fs.readFile(path.join(dir,'create-wizard.js'),'utf8');
const motion=await fs.readFile(path.join(dir,'visual-assets/wisaa-motion.js'),'utf8');
function sourceParts(text) {
 const fns=new Map(),vars=new Map();
 function walk(n) {if(!n||typeof n!=='object')return; if(n.type==='FunctionDeclaration'&&n.id&&(n.id.name!=='save'||n.params.length===0))fns.set(n.id.name,text.slice(n.start,n.end)); if(n.type==='VariableDeclarator'&&n.id.type==='Identifier'&&n.init)vars.set(n.id.name,text.slice(n.init.start,n.init.end)); for(const v of Object.values(n))if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')walk(v);}
 walk(parse(text,{ecmaVersion:'latest'})); return {fns,vars};
}
const parts=sourceParts(source),motionParts=sourceParts(motion);
// Use the wizard persistence function, not the nested download helper save(text,blob,name).
assert.match(parts.fns.get('save'),/sessionStorage[.]setItem/);
class N {
 constructor(tag,text=''){this.tagName=tag.toUpperCase();this.nodeType=tag==='#text'?3:1;this.children=[];this.parentElement=null;this.attrs={};this.listeners={};this._text=text;this.className='';this.hidden=false;this.disabled=false;this.inert=false;this.dataset={};this.style={setProperty(k,v){this[k]=v;}};this.clientWidth=390;this.doc=null;}
 get childNodes(){return this.children;}
 get id(){return this.attrs.id||'';}set id(v){this.attrs.id=String(v);}
 get value(){return this._value??'';}set value(v){this._value=String(v);}
 get textContent(){return this._text+this.children.map(c=>c.textContent).join('');}set textContent(v){this.children.forEach(c=>c.parentElement=null);this.children=[];this._text=String(v??'');}
 get classList(){const n=this;return {contains(c){return n.className.split(/\s+/).includes(c);},add(...cs){n.className=[...new Set([...n.className.split(/\s+/).filter(Boolean),...cs])].join(' ');},remove(...cs){n.className=n.className.split(/\s+/).filter(c=>!cs.includes(c)).join(' ');},toggle(c,on){if(on===undefined)on=!this.contains(c);if(on)this.add(c);else this.remove(c);return on;}};}
 get firstElementChild(){return this.children.find(c=>c.nodeType===1)||null;}
 get isConnected(){return this===this.doc?.body||!!this.parentElement?.isConnected;}
 setAttribute(k,v){if(k==='class')this.className=String(v);else this.attrs[k]=String(v);if(k==='hidden')this.hidden=true;}
 getAttribute(k){return k==='class'?this.className:this.attrs[k]??null;}
 removeAttribute(k){delete this.attrs[k];if(k==='hidden')this.hidden=false;}
 appendChild(n){n.remove();n.parentElement=this;this.children.push(n);return n;}
 insertBefore(n,ref){if(!ref)return this.appendChild(n);const index=this.children.indexOf(ref);if(index<0)throw Error('Missing insertion target');n.remove();n.parentElement=this;this.children.splice(index,0,n);return n;}
 append(...ns){ns.forEach(n=>this.appendChild(typeof n==='string'?this.doc.createTextNode(n):n));}
 remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(n=>n!==this);this.parentElement=null;}
 contains(n){return this===n||this.children.some(c=>c.contains(n));}
 matches(selector){return selector.split(',').some(x=>{let q=x.trim();if(q.includes(':not([disabled])')&&this.disabled)return false;if(q.includes(':not([tabindex="-1"])')&&this.getAttribute('tabindex')==='-1')return false;q=q.replace(/:not\([^)]*\)/g,'');if(q==='[inert]')return this.inert;const tag=q.match(/^[A-Za-z][\w-]*/)?.[0];if(tag&&tag.toUpperCase()!==this.tagName)return false;const id=q.match(/#([\w-]+)/)?.[1];if(id&&this.id!==id)return false;for(const c of q.matchAll(/\.([\w-]+)/g))if(!this.classList.contains(c[1]))return false;for(const a of q.matchAll(/\[([^=\]]+)(?:="?([^"\]]+)"?)?\]/g)){if(this.getAttribute(a[1])===null)return false;if(a[2]!==undefined&&this.getAttribute(a[1])!==a[2])return false;}return true;});}
 querySelectorAll(s){const out=[];const walk=n=>n.children.forEach(c=>{if(c.nodeType===1&&c.matches(s))out.push(c);walk(c);});walk(this);return out;}
 querySelector(s){return this.querySelectorAll(s)[0]||null;}
 closest(s){for(let n=this;n;n=n.parentElement)if(n.matches(s))return n;return null;}
 addEventListener(k,f){(this.listeners[k]??=[]).push(f);}
 fire(k,e={}){e.target??=this;e.currentTarget=this;e.preventDefault??=()=>{e.prevented=true;};e.stopPropagation??=()=>{};for(const f of this.listeners[k]||[])f(e);return e;}
 click(){if(!this.disabled)this.fire('click');}
 focus(){this.doc.activeElement=this;}
 setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b;}
 scrollIntoView(o){this.scrollRequest=o;}
 setCustomValidity(s){this.validationMessage=s;}
 reportValidity(){return !this.validationMessage;}
 getClientRects(){return this.hidden||this.parentElement?.getClientRects().length===0?[]:[{}];}
 getBoundingClientRect(){return {left:0,right:390,top:0,bottom:180,width:390,height:180};}
 showModal(){this.open=true;}
 close(){this.open=false;this.fire('close');}
}
function setup(names=[],extras={}) {
 const document={activeElement:null,listeners:{},createElement(tag){const n=new N(tag);n.doc=this;return n;},createTextNode(text){const n=new N('#text',String(text));n.doc=this;return n;},createElementNS(_,tag){return this.createElement(tag);},getElementById(id){return this.body.id===id?this.body:this.body.querySelectorAll('*').find(n=>n.id===id)||null;},querySelectorAll(s){return this.body.querySelectorAll(s);},querySelector(s){return this.body.querySelector(s);},addEventListener(k,f){(this.listeners[k]??=[]).push(f);},fire(k,e){e.preventDefault??=()=>{e.prevented=true;};e.stopPropagation??=()=>{};for(const f of this.listeners[k]||[])f(e);return e;}};
 document.body=document.createElement('body');document.documentElement=document.createElement('html');
 const window={innerWidth:1280,addEventListener(){},scrollTo(o){this.lastScroll=o;}};
 const ctx=vm.createContext({science34:false,msDevices28:null,document,window,console,structuredClone,Map,Set,URL,URLSearchParams,AR:'٠١٢٣٤٥٦٧٨٩',QUESTION_PLAN:plan,setTimeout(){},clearTimeout(){},tempLogo:'',storageNote:'',signedIn:true,me:{teacherId:'local',scopeId:'test'},draftOwner:'local:test',STORE:'draft-local-test',guestDraftOffer:null,previewFullSize:false,DATA:{types:[{id:'short_answer',nameAr:'إجابة قصيرة'},{id:'essay',nameAr:'مقالي'},{id:'reading_comprehension',nameAr:'قراءة'}]},FORM_LETTERS:['أ','ب','ج','د'],TURNOVER_OPTIONS:[['auto','تلقائي']],COLOR_LIST:[['bw','أبيض وأسود']],navigator:{onLine:true},...extras});
 Object.assign(ctx,{draftOperationSequence:0,gradeId:()=> 'p6',inlineReplaceSlotIdx:-1,inlineReplaceReason:'',swappedExcludeIds:[]});
 Object.assign(ctx,{portablePrintFont:'majalla',localStorage:extras.localStorage || {getItem:()=>null}});
 const base=['restoredPrintSettings','schoolPrintTemplatePanel','schoolTemplateStorage','readSchoolPrintTemplates',...['assessmentScopeSnapshot', 'authoredFormsReviewSnapshot', 'examLanguage', 'examDifficultyMix', 'captureDraftState', 'beginDraftOperation', 'draftOperationCurrent', 'checkDraftOperation', 'draftCommitFingerprint', 'newDraftOperationId', 'fnv1aHex', 'computeContentVersionId', 'referenceMediaLibrary', 'saveUndoStack', 'clearDraftHistory', 'paintPrintFontNotice'],'add','h','$','ar','fresh','activeTpl','copyQuestionData','round2','distributeTotalPoints','assignQuestionPoints','actualQuestionPoints','nestedPointsConflict','alignCompositeParentPoints','hasAuthoredPoints','normalizeParsedPointTree','includedItems'];
 ctx.newDocumentId=()=> 'local_document';
 vm.runInContext([...new Set([...base,...names])].map(n=>{assert.ok(parts.fns.has(n),n);return parts.fns.get(n);}).join('\n'),ctx);
 ctx.S=ctx.fresh();ctx.S.storageOwner=ctx.draftOwner;
 ctx.icon=()=>ctx.h('span',{'aria-hidden':'true'});ctx.tile=ctx.icon;
 ctx.HEADER_FAMILIES=vm.runInContext(parts.vars.get('HEADER_FAMILIES'),ctx);
 ctx.P={LETTERS:['أ','ب','ج','د','هـ','و'],keyIndexes:()=>[],render:(_sheet,opts)=>ctx.h('section',{'data-header-layout':opts.headerLayout,class:'cp-paper'})};
 return ctx;
}
const checks=[];
async function test(id,label,fn){try{await fn();checks.push({id,label,status:'pass'});console.log('PASS '+id+' '+label);}catch(e){checks.push({id,label,status:'fail',error:e.stack||String(e)});console.error('FAIL '+id+' '+e.message);}}
const copy=x=>JSON.parse(JSON.stringify(x));
await test('OUTPUT-01','Nine selectable actual layout controls preserve independent mirror and cover choices',()=>{
 const c=setup(['seg','toggle','card','viewPrint']);
 Object.assign(c,{blueprintReviewCard:()=>null,planComparisonCard:()=>null,pointsConflictCard:()=>null,buildKeyBiasNotice:()=>null,paintExports(){},refreshPreview(){},refreshPointsConflictNotice(){},defaultTitle:()=> 'اختبار التجربة',subjectLabel:()=> 'علوم',gradeLabel:()=> 'السادس',sheetBase:()=>({title:'اختبار'}),printOpts:()=>copy(c.S.print),isLatinDominant:()=>false,rerender(){c.rendered=true;},schedulePreview(){},save(){},nQuestions:()=>'',isReducedMotion:()=>true});
 c.S.items=[{id:'q1',type:'short_answer',stem:'سؤال محفوظ',points:2,answerKey:'الإجابة',acceptedAnswers:['الجواب']}];c.S.phase=3;c.S.print.coverMode='separate';c.S.print.scoreTableMode='questions';
 const v=c.viewPrint();c.document.body.appendChild(v);
 assert.equal(v.querySelectorAll('.cw-template-choice').length,9);assert.equal(v.querySelectorAll('.cw-template-compare').length,9);
 for(const f of c.HEADER_FAMILIES){c.document.getElementById('cw-header-'+f[0]).click();assert.equal(c.S.print.headerLayout,f[0]);assert.equal(resolveHeaderSettings(copy(c.S.print)).headerLayout,f[0]);assert.equal(c.S.print.scoreTableMode,'questions');assert.equal(c.S.print.coverMode,'separate');assert.deepEqual(copy(c.S.items[0].acceptedAnswers),['الجواب']);}
  const group=v.querySelectorAll('.cw-seg').find(n=>n.getAttribute('aria-label')==='مستوى الرصد');
  const modes=['none','total','review','sections','administrative','questions'];assert.equal(group.children.length,modes.length);group.children.forEach((b,i)=>{b.click();assert.equal(c.S.print.scoreTableMode,modes[i]);assert.equal(c.S.print.coverMode,'separate');});
  const bodyLayout=v.querySelectorAll('.cw-seg').find(n=>n.getAttribute('aria-label')==='تنسيق الأسئلة');
  const beforeItems=JSON.stringify(c.S.items),beforeHeader=c.S.print.headerLayout;
  assert.equal(bodyLayout.children.length,2);bodyLayout.children.forEach((button,i)=>{button.click();assert.equal(c.S.print.questionLayout,['table','open'][i]);assert.equal(c.S.print.headerLayout,beforeHeader);assert.equal(c.S.print.scoreTableMode,'questions');assert.equal(c.S.print.coverMode,'separate');assert.equal(JSON.stringify(c.S.items),beforeItems);});
 assert.equal(c.S.print.ministry,false);assert.equal(v.querySelectorAll('.cw-output-choice').length,3);
});
await test('OUTPUT-02','Listening and reading children share score normalization and conflict detection',()=>{
 const c=setup();
 for(const type of ['reading_comprehension','listening']){
  const q={type,points:3,subQuestions:[{type:'short_answer',points:1},{type:'short_answer',points:3}]};
  assert.equal(c.actualQuestionPoints(q),4);assert.ok(c.nestedPointsConflict([q]));c.alignCompositeParentPoints([q]);assert.equal(q.points,4);assert.equal(c.nestedPointsConflict([q]),'');
  const normalized=c.normalizeParsedPointTree({type,points:3,pointsExplicit:true,subQuestions:[{type:'short_answer',points:1,pointsExplicit:false},{type:'short_answer',points:1,pointsExplicit:false}]});
  assert.equal(normalized.subQuestions.reduce((s,q)=>s+q.points,0),3);
 }
});
await test('OUTPUT-03','Saving under quota pressure preserves live image and logo, and describes the actual store',()=>{
 const c=setup(['save','saveDescription','updateSavePill']);const sessions=new Map(),durable=new Map();
 c.sessionStorage={setItem(k,v){if(v.includes('image/png'))throw new Error('quota');sessions.set(k,v);}};c.localStorage={setItem(k,v){durable.set(k,v);},removeItem(k){durable.delete(k);}};
 c.S.items=[{id:'q',type:'short_answer',stem:'سؤال',answerKey:'جواب'}];c.S.sourceImage='data:image/png;base64,REFERENCE';c.S.print.logoDataUrl='data:image/png;base64,LOGO';c.save();
 assert.equal(c.S.sourceImage,'data:image/png;base64,REFERENCE');assert.equal(c.S.print.logoDataUrl,'data:image/png;base64,LOGO');assert.ok(c.lastSaveOk);
 assert.equal(JSON.parse(sessions.get(c.STORE)).sourceImage,'');assert.equal(JSON.parse(durable.get(c.STORE)).print.logoDataUrl,'');assert.match(c.saveDescription(),/الشعار والمرفق لهذا التبويب/);
 c.signedIn=false;c.save();assert.equal(durable.has(c.STORE),false);assert.match(c.saveDescription(),/أعد إرفاق الصورة/);
 c.sessionStorage.setItem=()=>{throw new Error('unavailable');};c.save();assert.equal(c.lastSaveOk,false);assert.match(c.saveDescription(),/تعذّر الحفظ/);
});
await test('OUTPUT-04','Question editor stores 24 answer lines without dropping alternative keys and rejects 0',()=>{
 const c=setup(['editor']);Object.assign(c,{inlineReplaceSlotIdx:-1,inlineReplaceReason:'',ensureOptionIdentity:q=>q,pushUndoSnapshot(){},commitSingleQuestionReplacement(_i,_q,d){c.committed=copy(d);},toLatinDigits:String});
 const q={id:'answer',type:'short_answer',stem:'ما عاصمة المملكة؟',answerKey:'الرياض',acceptedAnswers:['مدينة الرياض'],points:2,answerLines:3};const form=c.editor(q,0);c.document.body.appendChild(form);
 const input=c.document.getElementById('cw-answer-lines-0-main');input.value='0';input.fire('input');form.querySelectorAll('button').find(b=>b.textContent==='حفظ التعديل').click();assert.equal(c.committed,undefined);assert.match(form.querySelector('[role="alert"]').textContent,/١ إلى ٢٤/);
 input.value='24';input.fire('input');form.querySelectorAll('button').find(b=>b.textContent==='حفظ التعديل').click();assert.equal(c.committed.answerLines,24);assert.deepEqual(c.committed.acceptedAnswers,['الرياض','مدينة الرياض']);assert.equal(q.answerLines,3);
});
await test('OUTPUT-05','Rubric editor refuses a score mismatch and commits a complete teacher rubric',()=>{
 const c=setup(['editor']);Object.assign(c,{inlineReplaceSlotIdx:-1,inlineReplaceReason:'',ensureOptionIdentity:q=>q,pushUndoSnapshot(){},commitSingleQuestionReplacement(_i,_q,d){c.committed=copy(d);},toLatinDigits:String});
 const q={id:'essay',type:'essay',stem:'اشرح أثر الماء في النبات.',answerKey:null,points:3,rubric:[{name:'صحة المعنى',max:1},{name:'وضوح المثال',max:1}]};const form=c.editor(q,0);c.document.body.appendChild(form);const save=form.querySelectorAll('button').find(b=>b.textContent==='حفظ التعديل');save.click();assert.equal(c.committed,undefined);assert.match(form.querySelector('[role="alert"]').textContent,/لا يساوي درجة السؤال/);
 form.querySelectorAll('button').find(b=>b.textContent==='اعتماد المجموع درجةً للسؤال').click();save.click();assert.equal(c.committed.points,2);assert.equal(c.committed.rubric.length,2);assert.equal(c.committed.rubric.reduce((n,r)=>n+r.max,0),2);
});
await test('OUTPUT-06','Rerender preserves focused control and selection; step navigation focuses and announces the title',()=>{
 const c=setup(['rerender']);const stage=c.h('section',{id:'cw-stage'}),title=c.h('h1',{id:'cw-title',text:'الأسئلة وأعدادها'}),status=c.h('p',{id:'cw-step-status'});c.document.body.append(title,status,stage);c.stage=stage;c.S.phase=1;c.S.step='kind';
 c.VIEWS={kind:()=>c.h('input',{id:'control',type:'text',value:'محتوى'})};Object.assign(c,{save(){},renderChrome(){},fitPrintPreview(){}});
 const before=c.h('input',{id:'control',type:'text'});stage.appendChild(before);before.selectionStart=2;before.selectionEnd=4;before.focus();c.rerender(false);assert.equal(c.document.activeElement.id,'control');assert.notEqual(c.document.activeElement,before);assert.equal(c.document.activeElement.selectionStart,2);
 c.rerender(true);assert.equal(c.document.activeElement,title);assert.match(status.textContent,/الأسئلة وأعدادها/);assert.equal(c.window.lastScroll.behavior,'auto');
});
await test('OUTPUT-07','Mobile A4 dialog isolates siblings, traps keyboard focus and restores earlier inert state',()=>{
 const c=setup();const app=c.h('div',{id:'cw-app'}),chrome=c.h('header'),body=c.h('div'),stage=c.h('section'),desk=c.h('aside',{id:'cw-live-desk'}),bar=c.h('div',{class:'cw-desk-bar'}),label=c.h('span',{class:'cw-desk-label',text:'الورقة'}),zoom=c.h('button',{id:'zoom'},'تكبير'),trigger=c.h('button',{id:'cw-mobile-preview-btn'},'المعاينة'),alreadyInert=c.h('div');alreadyInert.inert=true;bar.append(label,zoom);desk.append(bar);body.append(stage,desk);app.append(chrome,body,trigger);c.document.body.append(app,alreadyInert);c.mk=(tag,cls,text)=>c.h(tag,{class:cls,text});
 vm.runInContext(motionParts.fns.get('initMobileA4Sheet'),c);c.initMobileA4Sheet();trigger.focus();trigger.click();
 const close=c.document.getElementById('cw-mobile-sheet-close');assert.equal(desk.getAttribute('role'),'dialog');assert.equal(desk.getAttribute('aria-modal'),'true');assert.equal(stage.inert,true);assert.equal(chrome.inert,true);assert.equal(trigger.inert,true);assert.equal(c.document.activeElement,close);
 close.focus();const tab=c.document.fire('keydown',{key:'Tab',shiftKey:false});assert.equal(tab.prevented,true);assert.equal(c.document.activeElement,zoom);
 c.document.fire('keydown',{key:'Escape'});assert.equal(stage.inert,false);assert.equal(chrome.inert,false);assert.equal(trigger.inert,false);assert.equal(alreadyInert.inert,true);assert.equal(desk.getAttribute('role'),null);assert.equal(c.document.activeElement,trigger);
});
await test('OUTPUT-08','Quick drawer and print-text entry retain honest, labelled output contracts',async()=>{
 assert.match(source,/id: "cw-fast-ai", "aria-expanded": String\(!!S.quickAiOpen\), "aria-controls": "cw-quick-ai-drawer"/);
 assert.match(source,/trigger\.setAttribute\("aria-expanded", "false"\); trigger\.focus\(\)/);
 const feature=await fs.readFile(path.join(dir,'feature-create.mjs'),'utf8');assert.match(feature,/id="cp-native-text"[^>]*>حفظ PDF نصي \/ طباعة</);assert.match(feature,/id="cp-pdf"[^>]*>تنزيل PDF صوري</);assert.match(feature,/id="cw-step-status"[^>]*role="status"/);
 const windows=[],c=setup(['openPrint',...['preflightSourceReview', 'hasRegisteredSourceQuestions']]);c.S.items=[{id:'pdf-fixture',type:'short_answer',stem:'ما عاصمة المملكة؟',answerKey:'الرياض',points:1}];
 c.questionReviewCurrent=()=>true;
 c.api=async(url,body)=>{assert.equal(url,'/api/wisaa/content/validate');assert.equal(body.questions[0].id,'pdf-fixture');return {ok:true,data:{hasCriticalErrors:false}};};c.window.open=()=>{const win={location:{},close(){}};windows.push(win);return win;};
 Object.assign(c,{ensureForms:async()=>null,formSheets:()=>[],storePrint(){},requireQuestionReview:()=>true,setStatus(message){throw new Error(message);}});
 await c.openPrint(false,true);await c.openPrint('only',true);await c.openPrint(false);
 assert.deepEqual(windows.map(win=>win.location.href),['/wisaa/create/print?download=text','/wisaa/create/print?key=only&download=text','/wisaa/create/print']);
 const css=await fs.readFile(path.join(dir,'create-wizard.css'),'utf8');assert.match(css,/--cw-chrome-height/);assert.match(css,/\.cw-layout-dialog::backdrop/);
 assert.equal(/behavior: "smooth"/.test(source),false,'every explicit smooth scroll respects reduced motion');
});
await test('OUTPUT-09','Header comparison paginates every question and preserves cover and mirror, instead of a four-question sample',async()=>{
 const c=setup(['scalePaperPreview','showHeaderComparison'],{getComputedStyle:()=>({width:'793.6875px',height:'1122.5px',paddingLeft:'10px',paddingRight:'10px'})});const renderCalls=[],pageCalls=[];
 c.S.items=Array.from({length:40},(_,i)=>({id:'full_'+i,type:'short_answer',stem:'السؤال '+(i+1),points:2,answerKey:'جواب'}));
 c.S.print.coverMode='separate';c.S.print.scoreTableMode='questions';c.S.print.forms=1;
 c.formSheets=()=>[{title:'اختبار كامل',items:c.S.items}];c.printOpts=()=>copy(c.S.print);
 c.P.render=(sheet,opts)=>{renderCalls.push({count:sheet.items.length,opts:copy(opts)});return c.h('section',{class:'cp-paper'});};
 c.window.WisaaPrintPages={async paginatePreview(holder){pageCalls.push(holder);return {pages:5};}};
 c.showHeaderComparison('yamal');await new Promise(resolve=>setImmediate(resolve));
 assert.equal(renderCalls.length,2);assert.equal(pageCalls.length,2);
 for(const call of renderCalls){assert.equal(call.count,40);assert.equal(call.opts.coverMode,'separate');assert.equal(call.opts.scoreTableMode,'questions');}
 const statuses=c.document.body.querySelectorAll('.cw-compare-status');assert.equal(statuses.length,2);for(const status of statuses)assert.match(status.textContent,/٤٠ سؤالًا.*٥ صفحات.*كامل/);
 const choose=c.document.body.querySelectorAll('button').filter(b=>b.textContent==='اعتماد هذه الترويسة');assert.ok(choose.every(b=>!b.disabled));
});
// Cross-tab identity regression: shared localStorage, separate sessionStorage.
// fetch below is a literal in-memory account fixture; no network/API is called.
function identityStorage() {
 const entries={};Object.defineProperties(entries,{getItem:{value(k){return Object.hasOwn(this,k)?this[k]:null;}},setItem:{value(k,v){this[k]=String(v);}},removeItem:{value(k){delete this[k];}}});return entries;
}
const identityClientSource=await fs.readFile(path.join(dir,'wisaa-client.js'),'utf8');
const identityClientParts=sourceParts(identityClientSource);
function identityWizard(session,local,owner) {
 const c=setup(['save','saveDescription','updateSavePill','draftOwnerFor','clearActiveDraftForIdentity','readLibraryImportBackup','writeLibraryImportBackup','clearLibraryImportBackup']);
 Object.assign(c,{sessionStorage:session,localStorage:local,draftOwner:owner,STORE:'wisaa_create_v2:'+encodeURIComponent(owner),UNDO_STORE:'wisaa_create_undo_v2:'+encodeURIComponent(owner),signedIn:!owner.startsWith('guest:'),stage:null,formsCache:{sig:'',data:null},nlUndoStack:[],tempImage:'',tempLogo:'',applyAutoQuestionPlan(){}});
 c.S=c.fresh();c.S.storageOwner=owner;c.libraryBackupOwner=owner;c.libraryBackupKey=c.STORE+':before-library-import';return c;
}
function identityAccount(tab,sharedWrite,teacher) {
 const account=vm.createContext({sessionStorage:tab.sessionStorage,localStorage:tab.localStorage,LOGIN_NEXT_KEY:'wisaa_login_next_v1',LAST_ACTOR_KEY:'wisaa_last_actor_v1',scopeKey:'wisaa_scope',document:{querySelectorAll:()=>[]},$:()=>null,me:null,csrf:null,serverSignedIn:true,selectedSchool:()=>'',takeLoginNext:()=>'',renderAccount(){},location:{pathname:'/wisaa/home',search:'',replace(){throw Error('Unexpected fixture navigation');}},CustomEvent:class{constructor(type,init){this.type=type;this.detail=init.detail;}},window:{dispatchEvent(event){tab.clearActiveDraftForIdentity(event.detail?.owner||'');tab.clearLibraryImportBackup(event.detail?.owner||'');}}});
 account.fetch=async route=>({ok:true,status:200,json:async()=>route==='/api/wisaa/catalog/session'?{signedIn:account.serverSignedIn}:route==='/api/classroom/me'?{csrf:'synthetic'}:teacher});
 vm.runInContext(['clearTransientTeacherState','loadAccount'].map(n=>identityClientParts.fns.get(n)).join('\n'),account);return account;
}
function restoreGuest(tab) {
 tab.signedIn=false;tab.me=null;tab.draftOwner=tab.draftOwnerFor(null,false);tab.STORE='wisaa_create_v2:'+encodeURIComponent(tab.draftOwner);tab.UNDO_STORE='wisaa_create_undo_v2:'+encodeURIComponent(tab.draftOwner);
 const start=source.indexOf('var S = fresh();'),end=source.indexOf('function clearActiveDraftForIdentity(',start);vm.runInContext(source.slice(start,end),tab);
 tab.libraryBackupOwner=tab.draftOwner;tab.libraryBackupKey=tab.STORE+':before-library-import';
}
await test('OUTPUT-10','Guest A survives teacher login in tab B, a private library import, teacher logout, and A reload',async()=>{
 const shared=identityStorage(),sessionA=identityStorage(),sessionB=identityStorage(),events=[];
 sessionA.setItem('wisaa_create_guest_session_v2','guest-tab-a');sessionB.setItem('wisaa_create_guest_session_v2','guest-tab-b');
 const owner='synthetic_teacher:synthetic_scope';let a;
 const localB={getItem:k=>shared.getItem(k),removeItem:k=>shared.removeItem(k),setItem(k,v){shared.setItem(k,v);if(k==='wisaa_identity_epoch_v2'){const e=JSON.parse(v);events.push(e);a.clearActiveDraftForIdentity(e.owner||'');a.clearLibraryImportBackup(e.owner||'');}}};
 a=identityWizard(sessionA,shared,'guest:guest-tab-a');const b=identityWizard(sessionB,localB,owner);
 a.S.phase=3;a.S.kind='test';a.S.title='مسودة الزائر: عشرون سؤالًا';a.S.items=Array.from({length:20},(_,i)=>({id:'guest-q-'+i,type:'short_answer',stem:'سؤال اصطناعي '+i,answerKey:'إجابة '+i,answerLines:5}));Object.assign(a.S.print,{headerLayout:'yamal_alt',scoreTableMode:'administrative',coverMode:'separate',forms:4,school:'مدرسة اصطناعية',duration:'٦٠ دقيقة'});a.save();
 const original=copy(a.S),originalKey=a.STORE;
 const account=identityAccount(b,localB,{teacherId:'synthetic_teacher',scopeId:'synthetic_scope'});await account.loadAccount();assert.equal(a.S.items.length,20);
 b.writeLibraryImportBackup();assert.equal(b.readLibraryImportBackup().draft.items.length,0,'the other tab backup really was an empty teacher draft');
 b.S.title='نسخة مكتبة خاصة بالحساب';b.S.items=Array.from({length:20},(_,i)=>({id:'private-q-'+i,type:'short_answer',stem:'محتوى المعلم '+i,answerKey:'PRIVATE-'+i}));b.save();
 account.serverSignedIn=false;await account.loadAccount();
 const snapshotKept=!!sessionA.getItem(originalKey);restoreGuest(a);
 assert.deepEqual({eventOwner:events.at(-1).owner,snapshotKept,restoredQuestions:a.S.items.length,restoredPhase:a.S.phase},{eventOwner:owner,snapshotKept:true,restoredQuestions:20,restoredPhase:3},'logout must preserve the original guest snapshot and scope its event');assert.deepEqual(copy(a.S.items),original.items);assert.deepEqual(copy(a.S.print),original.print);assert.equal(a.S.phase,3);
 assert.equal(a.readLibraryImportBackup(),null,'a guest must not receive the private teacher backup');
 assert.equal(sessionB.getItem('wisaa_create_v2:'+encodeURIComponent(owner)),null);assert.equal(shared.getItem('wisaa_create_v2:'+encodeURIComponent(owner)),null);assert.equal(sessionB.getItem('wisaa_create_v2:'+encodeURIComponent(owner)+':before-library-import'),null);
});
await test('OUTPUT-11','An ownerless legacy identity event cannot delete or replace a known guest draft',()=>{
 const session=identityStorage(),local=identityStorage();session.setItem('wisaa_create_guest_session_v2','guest-legacy');const c=identityWizard(session,local,'guest:guest-legacy');c.S.title='مسودة الزائر';c.S.items=[{id:'retained',stem:'محتوى الزائر',answerKey:'جواب'}];c.save();c.writeLibraryImportBackup();const before=session.getItem(c.STORE),backup=session.getItem(c.libraryBackupKey),owner=c.draftOwner;
 c.clearActiveDraftForIdentity('');c.clearLibraryImportBackup('');assert.equal(c.draftOwner,owner);assert.equal(session.getItem(c.STORE),before);assert.equal(session.getItem(c.libraryBackupKey),backup);assert.equal(c.S.items.length,1);
});
await test('OUTPUT-12','Account cleanup preserves the same-tab guest identity while clearing departing teacher snapshots',async()=>{
 for(const known of [true,false]){
  const session=identityStorage(),local=identityStorage();const owner='teacher-one:scope-one',guestOwner='guest:same-tab',guestKey='wisaa_create_v2:'+encodeURIComponent(guestOwner);session.setItem('wisaa_create_guest_session_v2','same-tab');session.setItem(guestKey,JSON.stringify({v:1,storageOwner:guestOwner,items:[{id:'guest-original'}],print:{headerLayout:'school'}}));session.setItem('wisaa_create_undo_v2:'+encodeURIComponent(guestOwner),'guest undo');
  const c=identityWizard(session,local,owner);c.S.title='PRIVATE';c.S.items=[{id:'private'}];c.save();c.writeLibraryImportBackup();if(known)session.setItem('wisaa_last_actor_v1',owner);
  const a=identityAccount(c,local,{teacherId:'teacher-one',scopeId:'scope-one'});a.clearTransientTeacherState();
  assert.equal(session.getItem('wisaa_create_guest_session_v2'),'same-tab');assert.ok(session.getItem(guestKey));assert.equal(session.getItem('wisaa_create_undo_v2:'+encodeURIComponent(guestOwner)),'guest undo');
  assert.equal(session.getItem('wisaa_create_v2:'+encodeURIComponent(owner)),null);assert.equal(local.getItem('wisaa_create_v2:'+encodeURIComponent(owner)),null);assert.equal(session.getItem('wisaa_create_v2:'+encodeURIComponent(owner)+':before-library-import'),null);restoreGuest(c);assert.equal(c.S.items[0].id,'guest-original');
 }
});
await test('OUTPUT-13','An unrelated actor event cannot delete another owner’s library backup or expose it to a guest',()=>{
 const session=identityStorage(),local=identityStorage(),owner='teacher-one:scope-one';const c=identityWizard(session,local,owner);c.S.title='PRIVATE BACKUP';c.S.items=[{id:'private-q'}];c.writeLibraryImportBackup();const backup=session.getItem(c.libraryBackupKey);
 c.clearActiveDraftForIdentity('teacher-two:scope-two');c.clearLibraryImportBackup('teacher-two:scope-two');assert.equal(session.getItem(c.libraryBackupKey),backup);
 c.draftOwner='guest:separate-tab';assert.equal(c.readLibraryImportBackup(),null);
});
await test('OUTPUT-14','Known and ownerless departures still clear active authenticated drafts and invalidate their identity',()=>{
 for(const eventOwner of ['teacher-one:scope-one','']){
  const session=identityStorage(),local=identityStorage(),owner='teacher-one:scope-one';const c=identityWizard(session,local,owner);c.S.title='PRIVATE';c.S.items=[{id:'private'}];c.save();c.writeLibraryImportBackup();const key=c.STORE,backup=c.libraryBackupKey;
  c.clearActiveDraftForIdentity(eventOwner);c.clearLibraryImportBackup(eventOwner);assert.equal(session.getItem(key),null);assert.equal(local.getItem(key),null);assert.equal(session.getItem(backup),null);assert.equal(c.S.items.length,0);assert.notEqual(c.draftOwner,owner);assert.equal(c.signedIn,null);assert.equal(c.me,null);
 }
});
await test('OUTPUT-15','Visual preview scaling preserves the measured paper nodes on fit, resize and 100 percent',()=>{
 const width=793.6875,height=4519.5;
 const c=setup(['scalePaperPreview'],{getComputedStyle:n=>n.classList.contains('cw-paper-scale-content')?{width:width+'px',height:height+'px'}:{paddingLeft:'10px',paddingRight:'10px'}});
 const host=c.h('div',{class:'cw-layout-compare-paper'}),paper=c.h('div',{class:'cp-pdf-workspace cp-pdf-preview','data-preview-pages':'4'});host.clientWidth=565;host.style.zoom='.685';
 const pages=Array.from({length:4},(_,i)=>c.h('section',{class:'cp-pdf-sheet','data-page':String(i+1)},'المحتوى '+i));pages.forEach(p=>paper.appendChild(p));host.appendChild(paper);c.document.body.appendChild(host);
 c.scalePaperPreview(host,false);const frame=host.firstElementChild,layer=frame.firstElementChild;
 assert.equal(frame.className,'cw-paper-scale');assert.equal(layer.firstElementChild,paper);assert.equal(layer.style.transform,'scale('+(545/width)+')');assert.equal(frame.style.inlineSize,'545px');assert.equal(frame.style.blockSize,Math.ceil(height*545/width)+'px');assert.equal(host.style.zoom,'');
 host.clientWidth=320;c.scalePaperPreview(host,false);assert.equal(host.firstElementChild,frame);assert.equal(frame.style.inlineSize,'300px');assert.equal(layer.style.transform,'scale('+(300/width)+')');
 c.scalePaperPreview(host,true);assert.equal(layer.style.transform,'scale(1)');assert.equal(frame.style.inlineSize,width+'px');assert.equal(frame.style.blockSize,Math.ceil(height)+'px');assert.deepEqual(paper.children,pages);assert.equal(paper.getAttribute('data-preview-pages'),'4');assert.equal(paper.style.zoom,undefined);assert.equal(paper.style.transform,undefined);
});

const receipt={suite:'wisaa-output-ui-v10',scope:'actual UI functions in a minimal DOM; no browser layout claim',passed:checks.every(c=>c.status==='pass'),checks};
const target=path.resolve(process.argv[2]||path.join(project,'../evidence/implementation-v10/output-ui/receipt.json'));await fs.mkdir(path.dirname(target),{recursive:true});await fs.writeFile(target,JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify({passed:receipt.passed,checks:checks.length,receipt:target}));if(!receipt.passed)process.exitCode=1;
