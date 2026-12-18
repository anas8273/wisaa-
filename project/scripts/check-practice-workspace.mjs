import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {parse} from 'acorn';
import {paperDisplayTitle,paperPreviewSignature} from '../cloudflare/published81/paper-layouts.mjs';
import {patchPracticeWorkspaceAssets} from '../cloudflare/published81/practice-workspace.mjs';
import {patchPublic81Pdf} from '../cloudflare/published81/pdf-build-patch.mjs';
import {patchPublic81Easy} from '../cloudflare/published81/easy-build-patch.mjs';
import {patchTeacherControls} from '../cloudflare/published81/teacher-controls-build-patch.mjs';

const checks=[],source=await fs.readFile('cloudflare/published81/practice-workspace.mjs','utf8');
const runtime=parse(source,{ecmaVersion:'latest',sourceType:'module'}).body.find(n=>n.type==='FunctionDeclaration'&&n.id.name==='practiceWorkspace');
const body=source.slice(runtime.body.start+1,runtime.body.end-1);
const original=await fs.readFile('cloudflare/published81/modules/pdf-assets.js','utf8');
const composed=patchPracticeWorkspaceAssets(patchTeacherControls(patchPublic81Easy(patchPublic81Pdf(original).code).code).code);
parse(composed,{ecmaVersion:'latest',sourceType:'module'});
assert.throws(()=>patchPracticeWorkspaceAssets(composed),/boundary_changed/);
checks.push('Workspace patch composes with the actual paper and teacher patches and rejects a duplicate application');

function fixture(){
 const nodes=new Map(),storage=new Map(),events=new Map(),state={statuses:[],updates:0,steps:[],storageError:false,scrolled:0};
 class Node{
  constructor(tag='div',id=''){this.tagName=tag;this.children=[];this.attributes={};this.dataset={};this.hidden=false;this.disabled=false;this.value='';this.textContent='';if(id)this.id=id;}
  set id(value){this._id=value;nodes.set(value,this);}get id(){return this._id;}
  append(...children){for(const child of children){if(child.parentElement)child.parentElement.children=child.parentElement.children.filter(x=>x!==child);child.parentElement=this;this.children.push(child);}}
  after(...children){this.parentElement?.append(...children);}
  setAttribute(key,value){this.attributes[key]=String(value);}removeAttribute(key){delete this.attributes[key];}
  getAttribute(key){return this.attributes[key];}
  set innerHTML(value){this.children=[];for(const match of value.matchAll(/<([a-z0-9]+)[^>]*\bid="([^"]+)"[^>]*>/g)){const child=new Node(match[1],match[2]);child.hidden=match[0].includes(' hidden');this.append(child);}}
  querySelector(selector){if(selector==='.easy-preview-top')return top;return selector.startsWith('#')?nodes.get(selector.slice(1))||null:null;}
  querySelectorAll(selector){return this.children.flatMap(child=>[...(selector==='button'&&child.tagName==='button'?[child]:[]),...child.querySelectorAll(selector)]);}
  focus(){state.focus=this.id;}
 }
 const root=new Node(),preview=new Node('section','easy-preview'),top=new Node('div');root.append(preview);preview.append(top);preview.hidden=true;
 const ids=['easy-steps','easy-paper','easy-paper-settings','easy-teacher-tools','easy-form','easy-generate','easy-paper-purpose','easy-pdf','easy-print','easy-edit','easy-status','easy-retry','easy-grade','easy-subject','easy-count','easy-title','easy-school','easy-teacher'];
 for(const id of ids)root.append(new Node('div',id));const actions=new Node();actions.append(nodes.get('easy-pdf'),nodes.get('easy-print'));top.append(actions);
 const progress=[new Node('li'),new Node('li'),new Node('li')];
 nodes.get('easy-grade').onchange=()=>{state.gradeChanged=true;};
 const bank=Array.from({length:10},(_,i)=>({id:'q'+i,grade:'g3',subject:'math'}));
 const draft={v:1,requestId:'first',grade:'g3',subject:'math',count:10,ids:bank.map(q=>q.id),title:'اختبار الرياضيات',customTitle:'',paperLayout:'sidebar',paperPurpose:'test',school:'مدرسة',teacher:'معلم'};
 const c=vm.createContext({console,bank,draft,grades:{g3:'الثالث',g6:'السادس',g9:'التاسع'},subjects:{math:'رياضيات',reading:'قراءة',science:'علوم'},exporting:false,saving:false,num:String,paperDisplayTitle,$:selector=>nodes.get(selector.slice(1))||null,document:{createElement:tag=>new Node(tag),querySelectorAll:()=>progress},localStorage:{getItem:key=>{if(state.storageError)throw Error('blocked');return storage.get(key)||null;},setItem:(key,value)=>{if(state.storageError)throw Error('quota');storage.set(key,value);},removeItem:key=>{if(state.storageError)throw Error('blocked');storage.delete(key);}},window:{scrollTo(){state.scrolled++;},addEventListener:(name,handler)=>events.set(name,handler)},randomId:()=> 'restored-id',remember(){state.remembered=true;},updatePreview(){state.updates++;},step:value=>state.steps.push(value),status:(...args)=>state.statuses.push(args)});
 vm.runInContext(body+'\nthis.api={mountPracticeWorkspace,refreshWorkspace,workspaceDraft,setWorkspaceMode,finishWorkspaceLoad};',c);c.api.mountPracticeWorkspace();
 return {c,nodes,storage,events,state,api:c.api,node:id=>nodes.get(id),draft,preview,root};
}
{
 const f=fixture();assert.equal(f.node('easy-workspace-modes').getAttribute('role'),'tablist');assert.equal(f.node('easy-form').getAttribute('aria-busy'),'true');
 f.preview.hidden=false;f.api.refreshWorkspace();
 const solve=f.node('easy-mode-solve'),paper=f.node('easy-mode-paper'),teacher=f.node('easy-mode-teacher');
 assert.equal(solve.tabIndex,0);assert.equal(paper.tabIndex,-1);assert.equal(f.node('easy-paper').hidden,false);assert.equal(f.node('easy-teacher-tools').hidden,true);
 let prevented=0;solve.onkeydown({key:'ArrowLeft',preventDefault(){prevented++;}});assert.equal(f.state.focus,'easy-mode-paper');assert.equal(paper.getAttribute('aria-selected'),'true');assert.equal(f.node('easy-paper-tools').hidden,false);assert.equal(f.node('easy-paper').hidden,true);
 paper.onkeydown({key:'End',preventDefault(){prevented++;}});assert.equal(f.state.focus,'easy-mode-teacher');assert.equal(f.node('easy-teacher-tools').hidden,false);assert.equal(f.state.steps.at(-1),3);
 teacher.onkeydown({key:'Home',preventDefault(){prevented++;}});assert.equal(f.state.focus,'easy-mode-solve');assert.equal(prevented,3);
 f.api.setWorkspaceMode('unknown');assert.equal(solve.getAttribute('aria-selected'),'true');
 const count=f.root.children.length;f.api.mountPracticeWorkspace();assert.equal(f.root.children.length,count);
 checks.push('Actual mounted tabs support RTL arrows, Home/End, one keyboard tab stop, matching visible panels and idempotent mounting');
}
{
 const f=fixture();f.preview.hidden=false;f.api.refreshWorkspace();f.api.setWorkspaceMode('paper');f.api.refreshWorkspace();assert.equal(f.node('easy-paper-tools').hidden,false);
 f.c.draft={...f.draft,requestId:'new-model'};f.api.refreshWorkspace();assert.equal(f.node('easy-paper').hidden,false);assert.equal(f.node('easy-paper-tools').hidden,true);
 f.api.finishWorkspaceLoad();assert.equal(f.node('easy-form').getAttribute('aria-busy'),undefined);
 checks.push('Refreshing the same model preserves the active tab; a new model starts in solve mode and bank completion clears loading state');
}
{
 const f=fixture();f.node('easy-save-local').onclick();const stored=JSON.parse(f.storage.get('nafs-saved-practice-v1'));
 assert.deepEqual(stored.ids,f.draft.ids);assert.match(f.node('easy-save-state').textContent,/هذه النسخة محفوظة/);
 f.draft.paperLayout='classic';f.api.refreshWorkspace();assert.match(f.node('easy-save-state').textContent,/يختلف عن المسودة/);f.draft.paperLayout='sidebar';
 f.node('easy-model-purpose').onchange({target:{value:'practice'}});assert.equal(f.node('easy-paper-purpose').value,'practice');assert.equal(f.node('easy-generate').textContent,'جهّز التدريب');assert.equal(stored.paperLayout,'sidebar');assert.equal(stored.school,undefined);assert.equal(stored.teacher,undefined);
 stored.url='https://example.test/unrelated';stored.teacherAccountId='another';stored.assignmentId='old';f.storage.set('nafs-saved-practice-v1',JSON.stringify(stored));
 f.c.exporting=true;f.node('easy-restore').onclick();assert.equal(f.state.updates,0);f.c.exporting=false;f.node('easy-restore').onclick();
 assert.equal(f.c.draft.requestId,'restored-id');assert.deepEqual(Array.from(f.c.draft.ids),f.draft.ids);assert.equal(f.c.draft.url,undefined);assert.equal(f.c.draft.teacherAccountId,undefined);assert.equal(f.c.draft.school,'');assert.equal(f.c.draft.teacher,'');assert.equal(f.node('easy-count').value,'10');assert(f.state.gradeChanged);assert.equal(f.state.updates,1);
 checks.push('Save/restore handlers preserve question order and paper settings, omit personal/link metadata and refuse restore during export');
}
{
 const f=fixture();f.node('easy-save-local').onclick();const valid=JSON.parse(f.storage.get('nafs-saved-practice-v1'));
 for(const changed of [{ids:Array(10).fill('q1')},{count:30},{grade:'__proto__'},{subject:'science'},{title:'x'.repeat(301)}]){
  f.storage.set('nafs-saved-practice-v1',JSON.stringify({...valid,...changed}));assert.equal(f.api.workspaceDraft().state,'obsolete');
 }
 f.api.refreshWorkspace();assert.equal(f.node('easy-restore').hidden,true);assert.equal(f.node('easy-remove-saved').hidden,false);
 f.node('easy-remove-saved').onclick();assert.equal(f.api.workspaceDraft().state,'empty');
 f.state.storageError=true;f.api.refreshWorkspace();assert.equal(f.node('easy-save-local').disabled,true);f.node('easy-save-local').onclick();assert.equal(f.state.statuses.at(-1)[1],true);assert.equal(f.c.draft.requestId,'first');
 checks.push('Corrupt, duplicated, wrong-course and oversized drafts are rejected; blocked storage reports a useful error without losing the active model');
}
{
 const f=fixture();
 f.api.finishWorkspaceLoad();assert.equal(f.node('easy-saved-drafts').hidden,true);
 f.node('easy-save-local').onclick();assert.equal(f.node('easy-saved-drafts').hidden,false);assert.equal(f.node('easy-restore').hidden,false);
 f.storage.clear();f.events.get('storage')({key:'nafs-saved-practice-v1'});assert.equal(f.node('easy-saved-drafts').hidden,true);
 checks.push('The saved-draft section appears when it has a saved model and hides after deletion in another tab');
}
{
 const f=fixture();f.node('easy-save-local').onclick();const active=f.c.draft;
 f.node('easy-remove-saved').focus();f.node('easy-remove-saved').onclick();
 assert.equal(f.node('easy-remove-saved').hidden,true);assert.equal(f.node('easy-restore').hidden,true);assert.equal(f.state.focus,'easy-grade');assert.equal(f.node('easy-grade').hidden,false);
 assert(f.state.statuses.at(-1)[0].includes('حُذفت المسودة'));assert.notEqual(f.state.statuses.at(-1)[1],true);assert.equal(f.c.draft,active);
 f.node('easy-save-local').onclick();f.node('easy-remove-saved').focus();f.state.storageError=true;f.node('easy-remove-saved').onclick();
 assert.equal(f.state.focus,'easy-remove-saved');assert.equal(f.node('easy-remove-saved').hidden,false);assert.equal(f.storage.has('nafs-saved-practice-v1'),true);assert.equal(f.state.statuses.at(-1)[1],true);
 checks.push('Successful draft deletion announces the result and focuses the visible grade selector without clearing the active model; failed deletion retains the draft, focus and retry control');
}
{
 // Execute the actual composed export handler. Its ready/failure message must
 // follow delivery state, including an in-notice retry after the first promise
 // rejected. No native download or browser receipt is simulated as a pass.
 const module=parse(composed,{ecmaVersion:'latest',sourceType:'module'});
 const asset=module.body[0].declaration.declarations[0].init.properties.find(p=>p.key.value==='/easy-client.js');
 const client=asset.value.properties.find(p=>(p.key.name||p.key.value)==='body').value.value;
 let fn;
 function find(n){if(!n||typeof n!=='object')return;if(n.type==='FunctionDeclaration'&&n.id?.name==='exportFile')fn=n;for(const value of Object.values(n)){if(Array.isArray(value))value.forEach(find);else if(value&&typeof value==='object')find(value);}}
 find(parse(client,{ecmaVersion:'latest'}));assert(fn);
 let finish,options,teacherKey='teacher-1';
 const statuses=[],model={requestId:'first',ids:['q1'],title:'ورقة',school:'',teacher:'',paperLayout:'sidebar',paperPurpose:'test'};
 const controls=[{disabled:false},{disabled:false}];
 const settings={_paperLowInk:false};
 const c=vm.createContext({draft:model,exporting:false,document:{querySelectorAll:()=>controls,querySelector:()=>settings},num:String,paper:()=>'<p>test</p>',paperDisplayTitle:()=>model.title,status:(...args)=>statuses.push(args),authorizeTeacherKey:async()=>true,teacherSessionKey:()=>teacherKey,refreshTeacherControls(){},window:{NafsExport:{dismissDownloads(){},pdf:async input=>{options=input;input.onDeliveryState({state:'preparing',pages:1});return new Promise((resolve,reject)=>{finish={resolve,reject};});}}}});
 vm.runInContext(paperPreviewSignature.toString()+'\n'+client.slice(fn.start,fn.end),c);
 const pending=c.exportFile(false);
 assert(statuses.at(-1)[0].includes('جارٍ التحقق'));
 assert.equal(c.exporting,true);
 options.onDeliveryState({state:'error',message:'تعذر الحساب',pages:1});finish.reject(Error('تعذر الحساب'));
 await pending;
 assert.deepEqual(statuses.at(-1),['تعذر الحساب',true]);assert.equal(c.exporting,false);assert.equal(c.draft,model);
 options.onDeliveryState({state:'preparing',pages:1});assert.notEqual(statuses.at(-1)[1],true);
 options.onDeliveryState({state:'ready',pages:1});assert(statuses.at(-1)[0].includes('اضغط «تنزيل الملف»'));assert.notEqual(statuses.at(-1)[1],true);
 const count=statuses.length;c.draft={...model,requestId:'second'};
 options.onDeliveryState({state:'ready',pages:1});assert.equal(statuses.length,count,'late readiness cannot overwrite a different model');
 checks.push('Actual export handler reports verification failure, retains the model, updates a successful in-notice retry and ignores stale readiness for a changed model');
 c.draft=model;
 const cancelled=c.exportFile(false);
 assert(controls.every(control=>control.disabled));
 assert(statuses.at(-1)[0].includes('جارٍ التحقق'));
 finish.resolve(null);await cancelled;
 assert(statuses.at(-1)[0].includes('أُلغي تجهيز'),'Closing pending delivery must replace the waiting message with a terminal cancellation message');
 assert.notEqual(statuses.at(-1)[1],true);assert.equal(c.exporting,false);assert(controls.every(control=>!control.disabled));assert.equal(c.draft,model);
 const retry=c.exportFile(false);options.onDeliveryState({state:'ready',pages:1});finish.resolve({pages:1});await retry;
 assert(statuses.at(-1)[0].includes('جاهز للتنزيل'));assert(!statuses.at(-1)[0].includes('أُلغي'));assert.equal(c.exporting,false);
 for(const changed of ['model','teacher','ink']){
  c.draft=model;teacherKey='teacher-1';settings._paperLowInk=false;
  const pending=c.exportFile(changed==='teacher');await new Promise(resolve=>setImmediate(resolve));
  const before=statuses.length;
  if(changed==='model')c.draft={...model,requestId:'new-model'};
  if(changed==='teacher')teacherKey='teacher-2';
  if(changed==='ink')settings._paperLowInk=true;
  assert.equal(options.current(),false);
  finish.resolve(null);await pending;
  assert.equal(statuses.length,before,`An old cancellation must not overwrite a changed ${changed}`);
  assert.equal(c.exporting,false);
 }
 checks.push('Closing pending PDF delivery ends the waiting message without losing the model, restores controls, permits a successful retry, and never writes cancellation into another model or teacher session');
}
console.log(JSON.stringify({passed:true,groups:checks.length,checks,scope:'Real mounted workspace handlers in a controlled DOM; page layout and browser rendering are checked separately'}));
