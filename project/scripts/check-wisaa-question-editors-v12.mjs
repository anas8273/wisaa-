// V12 typed editor interactions against actual question validation, grading and DOCX.
// Minimal DOM only: this is not evidence of browser layout or native Word acceptance.
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {parse} from 'acorn';
import * as plan from '../cloudflare/published81/wisaa/question-plan.mjs';
import {validateQuestionRecord, QUESTION_TYPES} from '../cloudflare/published81/wisaa/content-engine.mjs';
import {gradeResponse} from '../cloudflare/published81/wisaa/grading-engine.mjs';
import {buildExamSheetDocx, buildExamKeyDocx, extractDocxXmlEntries} from '../cloudflare/published81/wisaa/docx-export.mjs';
import {resolveHeaderSettings} from '../cloudflare/published81/wisaa/docx-export.mjs';
const project=path.resolve(import.meta.dirname,'..');
const dir=path.join(project,'cloudflare/published81/wisaa');
const source=await fs.readFile(path.join(dir,'create-wizard.js'),'utf8');
const motion=await fs.readFile(path.join(dir,'visual-assets/wisaa-motion.js'),'utf8');
function sourceParts(text) {
 const fns=new Map(),vars=new Map();
 function walk(n) {if(!n||typeof n!=='object')return; if(n.type==='FunctionDeclaration'&&n.id)fns.set(n.id.name,text.slice(n.start,n.end)); if(n.type==='VariableDeclarator'&&n.id.type==='Identifier'&&n.init)vars.set(n.id.name,text.slice(n.init.start,n.init.end)); for(const v of Object.values(n))if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')walk(v);}
 walk(parse(text,{ecmaVersion:'latest'})); return {fns,vars};
}
const parts=sourceParts(source),motionParts=sourceParts(motion);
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
 const ctx=vm.createContext({science34:false,document,window,console,structuredClone,Map,Set,URL,URLSearchParams,AR:'٠١٢٣٤٥٦٧٨٩',QUESTION_PLAN:plan,setTimeout(){},clearTimeout(){},tempLogo:'',storageNote:'',signedIn:true,me:{teacherId:'local',scopeId:'test'},draftOwner:'local:test',STORE:'draft-local-test',guestDraftOffer:null,previewFullSize:false,DATA:{types:[{id:'short_answer',nameAr:'إجابة قصيرة'},{id:'essay',nameAr:'مقالي'},{id:'reading_comprehension',nameAr:'قراءة'}]},FORM_LETTERS:['أ','ب','ج','د'],TURNOVER_OPTIONS:[['auto','تلقائي']],COLOR_LIST:[['bw','أبيض وأسود']],navigator:{onLine:true},...extras});
 const base=['visualChoiceIssue32','referenceMediaLibrary','add','h','$','ar','fresh','activeTpl','copyQuestionData','round2','distributeTotalPoints','assignQuestionPoints','actualQuestionPoints','nestedPointsConflict','alignCompositeParentPoints','hasAuthoredPoints','normalizeParsedPointTree','includedItems'];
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
const paperSource=await fs.readFile(path.join(dir,'create-paper.js'),'utf8');
const outDir=path.resolve(process.argv[2]||path.join(project,'../evidence/implementation-v12/question-editors'));
await fs.mkdir(outDir,{recursive:true});
const fixtures=[
 {id:'ed-mcq',type:'mcq',stem:'اختر ناتج جمع ثلاثة وأربعة.',options:[{id:'a',text:'خمسة'},{id:'b',text:'سبعة'},{id:'c',text:'تسعة'}],answerKey:'b',points:2},
 {id:'ed-tf',type:'true_false',stem:'المربع له أربعة أضلاع متساوية.',options:[{id:'t',text:'صواب'},{id:'f',text:'خطأ'}],answerKey:true,points:1},
 {id:'ed-fill',type:'fill_blank',stem:'الكلمة المناسبة للفراغ: عاصمة المملكة هي ______.',answerKey:['الرياض','مدينة الرياض'],acceptedAnswers:['الرياض عاصمة المملكة'],points:1},
 {id:'ed-short',type:'short_answer',stem:'اذكر فائدة واحدة للقراءة.',answerKey:'اكتساب المعرفة',acceptedAnswers:['زيادة المعرفة'],answerLines:4,points:2},
 {id:'ed-numeric',type:'numeric',stem:'أوجد طول القطعة المعروضة.',answerKey:'٣/٤',unit:'متر',tolerance:'٠٫٠١',points:2},
 {id:'ed-matching',type:'matching',stem:'صل كل شكل بوصفه المناسب.',items:[{id:'square',text:'مربع'},{id:'triangle',text:'مثلث'}],targets:[{id:'three',text:'ثلاثة أضلاع'},{id:'four',text:'أربعة أضلاع'},{id:'round',text:'دائرة'}],answerKey:{square:'four',triangle:'three'},points:2},
 {id:'ed-essay',type:'essay',stem:'اشرح كيف تحافظ على الماء في المدرسة.',answerKey:'نموذج المعلم الخاص: إغلاق الصنبور والإبلاغ عن التسرب.',rubric:[{name:'خطوة عملية',max:1},{name:'تفسير واضح',max:1}],points:2,answerLines:5},
 {id:'ed-reading',type:'reading_comprehension',stem:'اقرأ النص ثم أجب عن الفقرات.',passage:'زرع خالد شتلتين في حديقة المدرسة، ثم سقاها كل صباح ولاحظ نمو الأوراق.',answerKey:{r1:'المدرسة',r2:2},points:3,subQuestions:[{id:'r1',type:'short_answer',stem:'أين زرع خالد الشتلتين؟',answerKey:'المدرسة',acceptedAnswers:['حديقة المدرسة'],points:1,answerLines:2},{id:'r2',type:'numeric',stem:'كم شتلة زرع خالد؟',answerKey:2,tolerance:0,unit:'شتلة',points:2}]}
].map(q=>({...q,subject:'تدريب أصلي',grade:'عام',sourceType:'teacher_authored',sourceReference:{name:'fixture-original',sha256:'a'.repeat(64)},reviewStatus:'pending_review',skillId:'fixture-skill',media:{type:'image',alt:'رسم توضيحي محفوظ',src:'/assets/retained-example.svg'}}));
function widget(question){
 const c=setup(['editor','ensureOptionIdentity'],{WeakMap,uiConfirm:async()=>true});
 c.DATA.types=QUESTION_TYPES;
 vm.runInContext(paperSource,c);c.P=c.window.WisaaPaper;
 Object.assign(c,{inlineReplaceSlotIdx:-1,inlineReplaceReason:'',pushUndoSnapshot(s){c.undo=s;},commitSingleQuestionReplacement(_i,_q,next,_mode,needsReview){c.committed=copy(next);c.needsReview=needsReview;},toLatinDigits:plan.normalizeQuestionDigits});
 c.original=copy(question);c.form=c.editor(question,0);c.document.body.appendChild(c.form);return c;
}
function byId(c,id){const node=c.document.getElementById(id);assert.ok(node,`Missing UI control ${id}`);return node;}
function input(c,id,value){const n=byId(c,id);n.value=value;n.fire('input');return n;}
function button(c,text,within=c.form){const b=within.querySelectorAll('button').find(n=>n.textContent===text);assert.ok(b,`Missing button ${text}`);return b;}
function aria(c,label,within=c.form){const n=within.querySelectorAll('*').find(n=>n.getAttribute('aria-label')===label);assert.ok(n,`Missing labelled control ${label}`);return n;}
function save(c){c.committed=undefined;button(c,'حفظ التعديل').click();return c.committed;}
function valid(q){const r=validateQuestionRecord(q);assert.equal(r.valid,true,JSON.stringify(r.errors));return r.normalized;}
async function changeType(c,type,slot='0'){const select=byId(c,'cw-editor-type-'+slot);select.value=type;select.fire('change');await new Promise(r=>setImmediate(r));}
const committed=[];
await test('EDITOR-01','All eight typed editors retain authored metadata and pass the shared server question contract',()=>{
 for(const fixture of fixtures){const c=widget(copy(fixture));const result=save(c);assert.ok(result,c.form.querySelector('[role="alert"]').textContent);valid(result);assert.deepEqual(result.sourceReference,fixture.sourceReference);assert.deepEqual(result.media,fixture.media);assert.equal(result.skillId,fixture.skillId);assert.equal(result.points,fixture.points);assert.deepEqual(c.original,fixture);assert.ok(!JSON.stringify(result).includes('_keyIds'));assert.ok(!JSON.stringify(result).includes('_matchEditor'));committed.push(result);}
});
await test('EDITOR-02','MCQ key survives earlier-option deletion and text editing, and deleting the key requires reselection',()=>{
 const c=widget(copy(fixtures[0]));aria(c,'حذف الخيار أ').click();input(c,'cw-option-0-0','سبعة تمامًا');const result=save(c);assert.equal(result.answerKey,'سبعة تمامًا');assert.equal(result.correctOptionId,'b');assert.equal(result.correctIndex,0);assert.equal(gradeResponse(valid(result),'b').earnedPoints,2);
 const d=widget(copy(fixtures[0]));aria(d,'حذف الخيار ب').click();assert.equal(save(d),undefined);assert.match(d.form.querySelector('[role="alert"]').textContent,/حدّد الخيار الصحيح/);const choose=aria(d,'الخيار ب صحيح');choose.checked=true;choose.fire('change');assert.equal(save(d).correctOptionId,'c');
});
await test('EDITOR-03','Invalid blank or duplicate options cannot partially mutate a draft on failed save',()=>{
 const c=widget(copy(fixtures[0]));input(c,'cw-option-0-1','');assert.equal(save(c),undefined);assert.match(c.form.querySelector('[role="alert"]').textContent,/أكمل نص كل خيار/);input(c,'cw-option-0-1','خمسة');assert.equal(save(c),undefined);assert.match(c.form.querySelector('[role="alert"]').textContent,/متكررة/);input(c,'cw-option-0-1','سبعة');assert.equal(save(c).options.length,3);assert.deepEqual(c.original,fixtures[0]);
});
await test('EDITOR-04','Text alternatives are editable without JSON and remain valid after replacing the primary answer',()=>{
 const c=widget(copy(fixtures[2]));input(c,'cw-text-key-0','المدينة الصحيحة');input(c,'cw-accepted-answers-0','صيغة بديلة\nصيغة أخرى\nصيغة بديلة');const result=save(c);assert.equal(result.answerKey,'المدينة الصحيحة');assert.deepEqual(result.acceptedAnswers,['المدينة الصحيحة','صيغة بديلة','صيغة أخرى']);const record=valid(result);for(const response of ['المدينة الصحيحة','صيغة بديلة','صيغة أخرى'])assert.equal(gradeResponse(record,response).earnedPoints,1);assert.equal(gradeResponse(record,'مدينة الرياض').earnedPoints,0);
});
await test('EDITOR-05','Arabic fractions, units and numeric tolerance are edited and graded consistently',()=>{
 const c=widget(copy(fixtures[4]));input(c,'cw-numeric-key-0','٣/٤');input(c,'cw-numeric-unit-0','سم');input(c,'cw-numeric-tolerance-0','-٠٫٠٢');assert.equal(save(c),undefined);assert.match(c.form.querySelector('[role="alert"]').textContent,/السماحية/);input(c,'cw-numeric-tolerance-0','٠٫٠٢');const result=save(c);assert.equal(result.answerKey,.75);assert.equal(result.unit,'سم');assert.equal(result.tolerance,.02);const record=valid(result);assert.equal(gradeResponse(record,'0.76 سم').earnedPoints,2);assert.equal(gradeResponse(record,'0.8 سم').earnedPoints,0);
 const d=widget(copy(fixtures[4]));input(d,'cw-numeric-key-0','٣/٠');assert.equal(save(d),undefined);input(d,'cw-numeric-key-0','3 + 4');assert.equal(save(d),undefined);
});
await test('EDITOR-06','Matching keeps stable ids and distractors while visible labels change; removed targets require a new mapping',()=>{
 const c=widget(copy(fixtures[5]));input(c,'cw-match-left-0-0','الشكل المربع');input(c,'cw-match-target-0-1','أربعة أضلاع متساوية');let result=save(c);assert.equal(result.items[0].id,'square');assert.equal(result.targets[1].id,'four');assert.equal(result.targets.length,3);assert.equal(result.answerKey.square,'four');assert.equal(gradeResponse(valid(result),{square:'four',triangle:'three'}).earnedPoints,2);
 const d=widget(copy(fixtures[5]));aria(d,'حذف مقابل التوصيل ٢').click();assert.equal(save(d),undefined);assert.match(d.form.querySelector('[role="alert"]').textContent,/اختر المقابل الصحيح/);const select=byId(d,'cw-match-key-0-0');select.value='round';select.fire('change');result=save(d);assert.equal(result.targets.length,2);assert.equal(result.answerKey.square,'round');
});
await test('EDITOR-07','Matching adds and removes complete rows without leaking editing-only state',()=>{
 const c=widget(copy(fixtures[5]));button(c,'أضف عنصر توصيل').click();button(c,'أضف مقابلًا أو بديلًا').click();input(c,'cw-match-left-0-2','مستطيل');input(c,'cw-match-target-0-3','أربعة أضلاع متقابلة');const select=byId(c,'cw-match-key-0-2');const target=select.children.at(-1).value;select.value=target;select.fire('change');let result=save(c);assert.equal(result.items.length,3);assert.equal(result.targets.length,4);assert.equal(result.answerKey[result.items[2].id],target);assert.ok(!Object.hasOwn(result,'_matchEditor'));valid(result);
 aria(c,'حذف عنصر التوصيل ٣').click();result=save(c);assert.equal(result.items.length,2);assert.equal(Object.keys(result.answerKey).length,2);assert.equal(result.targets.length,4);
});
await test('EDITOR-08','Reading edits text, child questions and their weights and keeps a single summed parent score',()=>{
 const c=widget(copy(fixtures[7]));input(c,'cw-passage-0','نص جديد: زرعت سارة شتلتين في الحديقة.');input(c,'cw-editor-stem-0-sub-0','أين زرعت سارة الشتلتين؟');input(c,'cw-text-key-0-sub-0','الحديقة');const child=byId(c,'cw-subquestion-0-0');const points=aria(c,'درجة الفقرة',child);points.value='4';points.fire('input');assert.match(c.form.querySelector('.cw-composite-total').textContent,/٦/);let result=save(c);assert.equal(result.points,6);assert.equal(result.subQuestions[0].points,4);assert.equal(result.subQuestions[1].points,2);assert.equal(result.answerKey.r1,'الحديقة');assert.equal(result.passage,'نص جديد: زرعت سارة شتلتين في الحديقة.');valid(result);
 aria(c,'تأخير الفقرة ١').click();result=save(c);assert.deepEqual(result.subQuestions.map(x=>x.id),['r2','r1']);assert.equal(result.subQuestions[1].points,4);assert.equal(result.points,6);assert.equal(gradeResponse(valid(result),{r1:'الحديقة',r2:'2 شتلة'}).earnedPoints,6);
});
await test('EDITOR-09','Reading add/delete updates actual question count and weights; missing text or key blocks saving',async()=>{
 const c=widget(copy(fixtures[7]));button(c,'أضف فقرة إلى النص').click();assert.equal(save(c),undefined);input(c,'cw-editor-stem-0-sub-2','متى سقى خالد الشتلتين؟');input(c,'cw-text-key-0-sub-2','كل صباح');let result=save(c);assert.equal(result.subQuestions.length,3);assert.equal(result.points,4);assert.equal(new Set(result.subQuestions.map(q=>q.id)).size,3);
 aria(c,'حذف الفقرة ٢').click();await new Promise(r=>setImmediate(r));result=save(c);assert.equal(result.subQuestions.length,2);assert.equal(result.points,2);assert.ok(!Object.hasOwn(result.answerKey,'r2'));input(c,'cw-passage-0','');assert.equal(c.form.querySelector('[role="alert"]').hidden,true);c.committed=undefined;assert.equal(save(c),undefined);assert.match(c.form.querySelector('[role="alert"]').textContent,/نص القراءة/);
});
await test('EDITOR-10','Rejected type conversion is inert; switching back restores all type-specific fields before save',async()=>{
 const c=widget(copy(fixtures[5]));c.uiConfirm=async()=>false;await changeType(c,'numeric');assert.ok(c.document.getElementById('cw-match-left-0-0'));assert.equal(save(c).type,'matching');c.uiConfirm=async()=>true;await changeType(c,'numeric');input(c,'cw-numeric-key-0','٤');input(c,'cw-numeric-unit-0','سم');await changeType(c,'matching');const restored=save(c);assert.deepEqual(restored.items,fixtures[5].items);assert.deepEqual(restored.targets,fixtures[5].targets);assert.deepEqual(restored.answerKey,fixtures[5].answerKey);assert.deepEqual(restored.media,fixtures[5].media);
 await changeType(c,'numeric');assert.equal(byId(c,'cw-numeric-key-0').value,'٤');assert.equal(byId(c,'cw-numeric-unit-0').value,'سم');const converted=save(c);assert.equal(converted.type,'numeric');assert.equal(converted.answerKey,4);assert.equal(converted.points,2);assert.equal(converted.items,undefined);assert.equal(converted.targets,undefined);assert.ok(c.undo);valid(converted);
});
await test('EDITOR-11','Reading conversion does not retain a stale choice key; child types use the same validators',async()=>{
 const c=widget(copy(fixtures[0]));await changeType(c,'reading_comprehension');input(c,'cw-passage-0','نص تعليمي أصلي يحتوي معلومات واضحة.');button(c,'أضف فقرة إلى النص').click();input(c,'cw-editor-stem-0-sub-0','كم معلومة واضحة في المثال؟');await changeType(c,'numeric','0-sub-0');input(c,'cw-numeric-key-0-sub-0','٢');input(c,'cw-numeric-tolerance-0-sub-0','0');const result=save(c);assert.equal(result.type,'reading_comprehension');assert.equal(result.options,undefined);assert.equal(result.correctOptionId,undefined);assert.equal(result.subQuestions[0].answerKey,2);assert.equal(result.points,1);valid(result);
});
await test('EDITOR-12','Rubric invalid values or score mismatch cannot be hidden by saving; the accepted total is explicit',()=>{
 const c=widget(copy(fixtures[6]));button(c,'أضف معيارًا').click();input(c,'cw-rubric-name-0-2','مثال من المدرسة');assert.equal(save(c),undefined);assert.match(c.form.querySelector('[role="alert"]').textContent,/لا يساوي درجة السؤال/);button(c,'اعتماد المجموع درجةً للسؤال').click();const result=save(c);assert.equal(result.points,3);assert.equal(result.rubric.length,3);assert.equal(gradeResponse(valid(result),'إجابة الطالب').status,'pending_manual_rubric');assert.match(result.answerKey,/نموذج المعلم الخاص/);
});
await test('EDITOR-13','Edited source questions are unchanged before commit and no temporary editor state reaches the record',()=>{
 const q=copy(fixtures[7]),before=copy(q),c=widget(q);input(c,'cw-editor-stem-0-sub-0','سؤال معدل داخل المحرر');const result=save(c);assert.deepEqual(q,before);assert.equal(c.needsReview,true);const serialized=JSON.stringify(result);for(const key of ['_rawPoints','_rawKey','_rawAnswerLines','_keyIds','_matchEditor'])assert.ok(!serialized.includes(key));assert.equal(result.subQuestions[0].answerLines,2);
});
await test('EDITOR-14','Eight edited question types export through actual DOCX paths with teacher content separated',async()=>{
 assert.equal(committed.length,8);const questions=committed.map(valid),title='معاينة المحررات الثمانية — نموذج أصلي';
 const opts={header:'saudi',headerLayout:'school',ministry:false,school:'مدرسة المراجعة',subject:'تدريب أصلي',grade:'عام',total:15,color:'bw',digits:'ar',showExplain:false,includeSpecTable:false};
 const svgByPath=new Map([['/assets/retained-example.svg','<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 72"><rect x="4" y="4" width="60" height="60" fill="none" stroke="black"/><path d="M74 64 L104 4 L134 64 Z" fill="none" stroke="black"/></svg>']]);
 assert.throws(()=>buildExamSheetDocx({title,forms:[{label:'أ',questions}],opts}), /print_image_unavailable/);
 const student=buildExamSheetDocx({title,forms:[{label:'أ',questions}],opts,svgByPath}),key=buildExamKeyDocx({title,forms:[{label:'أ',questions}],opts,svgByPath});
 const studentXml=extractDocxXmlEntries(student)['word/document.xml'],keyXml=extractDocxXmlEntries(key)['word/document.xml'];
 for(const q of questions)assert.ok(studentXml.includes(q.stem),q.id);assert.ok(studentXml.includes(questions[7].passage));assert.ok(studentXml.includes('أربعة أضلاع'));assert.ok(!studentXml.includes('نموذج المعلم الخاص'));assert.ok(keyXml.includes('نموذج المعلم الخاص'));assert.ok(keyXml.includes('متر'));assert.ok(keyXml.includes('أربعة أضلاع'));
 await fs.writeFile(path.join(outDir,'Wisaa-V12-Editor-Student.docx'),student);await fs.writeFile(path.join(outDir,'Wisaa-V12-Editor-Key.docx'),key);await fs.writeFile(path.join(outDir,'edited-question-fixtures.json'),JSON.stringify(questions,null,2)+'\n');
});
await test('EDITOR-15','Manual score edits inside the replacement editor update the real draft total, while generated replacements retain prior weights',()=>{
 const question=copy(fixtures[7]),c=widget(question);c.S.items=[question];c.S.print.total=3;c.inlineReplaceSlotIdx=0;c.onContentMutated=()=>{};c.rerender=()=>{};
 vm.runInContext(parts.fns.get('commitSingleQuestionReplacement')+'\n'+parts.fns.get('syncTotalToIncludedItems'),c);
 const child=byId(c,'cw-subquestion-0-0'),points=aria(c,'درجة الفقرة',child);points.value='4';points.fire('input');button(c,'حفظ التعديل').click();assert.equal(c.S.items[0].points,6);assert.equal(c.S.print.total,6);assert.equal(c.S.items[0].subQuestions[0].points,4);
 const previous={id:'fixed',type:'short_answer',stem:'السؤال السابق',points:3,answerKey:'أ'};c.S.items=[previous];c.S.print.total=3;c.commitSingleQuestionReplacement(0,previous,{id:'next',type:'short_answer',stem:'السؤال البديل',points:7,answerKey:'ب'},'استبدال',false);assert.equal(c.S.items[0].points,3);assert.equal(c.S.print.total,3);
});
await test('EDITOR-16','True/false keeps exactly two choices and selecting false stores a real false key, not an option from the old type',()=>{
 const fixture={...copy(fixtures[1]),answerKey:false},c=widget(fixture);assert.equal(save(c).correctOptionId,'f');assert.equal(c.form.querySelectorAll('button').some(b=>b.textContent==='خيار'),false);assert.equal(aria(c,'حذف الخيار أ').disabled,true);const choose=aria(c,'الخيار أ صحيح');choose.checked=true;choose.fire('change');const result=save(c);assert.equal(result.correctOptionId,'t');assert.equal(gradeResponse(valid(result),'t').earnedPoints,1);
});
await test('EDITOR-17','Imported composite child-id collisions are rejected by editor and server without renaming or mutating the source',()=>{
 for(const type of ['reading_comprehension','listening'])for(const ids of [['reused','reused'],[1,'1'],[0,'0']]){
  const question={id:'reading-collision',type,stem:'اقرأ النص ثم أجب عن السؤالين.',passage:'لدى سلمى قلم واحد ولدى منى قلمان.',audio:{ttsText:'لدى سلمى قلم واحد ولدى منى قلمان.'},points:2,answerKey:{[String(ids[0])]:2},subQuestions:[{id:ids[0],type:'numeric',stem:'كم قلمًا لدى سلمى؟',answerKey:1,points:1},{id:ids[1],type:'numeric',stem:'كم قلمًا لدى منى؟',answerKey:2,points:1}]};
  const before=copy(question),server=validateQuestionRecord(question);assert.equal(server.valid,false);assert.ok(server.errors.includes('sub_question_2:duplicate_id'));assert.deepEqual(question,before);assert.deepEqual(server.normalized.subQuestions.map(q=>q.id),ids);
  const c=widget(question);assert.equal(save(c),undefined);assert.match(c.form.querySelector('[role="alert"]').textContent,/معرّف الفقرة مكرر/);assert.equal(c.undo,undefined);assert.deepEqual(question,before);assert.deepEqual(c.original,before);
  // Another save cannot silently repair or collapse the two imported identifiers.
  assert.equal(save(c),undefined);assert.match(c.form.querySelector('[role="alert"]').textContent,/معرّف الفقرة مكرر/);assert.deepEqual(question.subQuestions.map(q=>q.id),ids);
 }
});
await test('EDITOR-18','Two distinct imported child ids retain two answer slots and independently earn their full score',()=>{
 for(const type of ['reading_comprehension','listening']){
  const question={id:'reading-independent',type,stem:'اقرأ النص ثم أجب عن السؤالين.',passage:'لدى سلمى قلم واحد ولدى منى قلمان.',audio:{ttsText:'لدى سلمى قلم واحد ولدى منى قلمان.'},points:2,answerKey:{salma:1,mona:2},subQuestions:[{id:'salma',type:'numeric',stem:'كم قلمًا لدى سلمى؟',answerKey:1,points:1},{id:'mona',type:'numeric',stem:'كم قلمًا لدى منى؟',answerKey:2,points:1}]};
  const before=copy(question);valid(question);const c=widget(question),saved=save(c);assert.ok(saved);assert.deepEqual(saved.subQuestions.map(q=>q.id),['salma','mona']);assert.deepEqual(saved.answerKey,{salma:1,mona:2});assert.equal(Object.keys(saved.answerKey).length,2);assert.deepEqual(question,before);
  const record=valid(saved);assert.equal(gradeResponse(record,{salma:1,mona:2}).earnedPoints,2);assert.equal(gradeResponse(record,{salma:1,mona:1}).earnedPoints,1);assert.equal(gradeResponse(record,{salma:2,mona:2}).earnedPoints,1);
 }
});
await test('EDITOR-19','A missing imported child id remains missing and is rejected rather than silently renamed on opening the editor',()=>{
 const question=copy(fixtures[7]);delete question.subQuestions[0].id;const before=copy(question),server=validateQuestionRecord(question);assert.equal(server.valid,false);assert.ok(server.errors.includes('sub_question_1:missing_id'));const c=widget(question);assert.equal(save(c),undefined);assert.match(c.form.querySelector('[role="alert"]').textContent,/معرّف الفقرة مفقود/);assert.deepEqual(question,before);assert.equal(c.undo,undefined);
});
await test('EDITOR-20','Legacy criteria keep explicit max or points and never receive guessed marks on opening',()=>{
 const old={...copy(fixtures[6]),rubric:['وضوح الشرح']},before=copy(old),c=widget(old);
 assert.equal(byId(c,'cw-rubric-max-0-0').value,'');assert.equal(save(c),undefined);assert.deepEqual(old,before);
 input(c,'cw-rubric-max-0-0','2');const fixed=save(c);assert.equal(fixed.rubric[0].max,2);assert.equal(fixed.rubric[0].criterion,'وضوح الشرح');valid(fixed);assert.deepEqual(old,before);
 for (const row of [{max:null,points:'٢'},{max:2,points:99},{points:2}]) {
   const a=widget({...copy(fixtures[6]),rubric:[{criterion:'وضوح الشرح',...row}]});
   assert.equal(Number(byId(a,'cw-rubric-max-0-0').value),2);assert.equal(save(a).rubric[0].max,2);
 }
});
const receipt={suite:'wisaa-question-editors-v12',scope:'Actual editor functions driven in a minimal DOM, then shared validation/grading and OOXML export. No browser layout, provider, native Word or physical device claim.',passed:checks.every(c=>c.status==='pass'),checks};
await fs.writeFile(path.join(outDir,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify({passed:receipt.passed,checks:checks.length,receipt:path.join(outDir,'receipt.json')}));if(!receipt.passed)process.exitCode=1;
