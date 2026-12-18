import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {parse} from 'acorn';

// Executes the actual workspace handlers with a bounded DOM model. This is not
// a browser, authentication, visual-layout, or hosted acceptance test.
const source=await fs.readFile(new URL('../cloudflare/published81/teacher-workspace.js',import.meta.url),'utf8');
const smart=await fs.readFile(new URL('../static-snapshot/assets/classroom-smart.js',import.meta.url),'utf8');
const questionVisuals=await fs.readFile(new URL('../static-snapshot/assets/question-visuals.js',import.meta.url),'utf8');
const journey=await fs.readFile(new URL('../cloudflare/published81/classroom-teacher-journey.mjs',import.meta.url),'utf8');
const functions=new Map(),invalidListeners=[];
function visit(value,code=source,found=functions){if(!value||typeof value!=='object')return;if(value.type==='FunctionDeclaration')found.set(value.id.name,code.slice(value.start,value.end));if(code===source&&value.type==='CallExpression'&&value.callee.type==='MemberExpression'&&value.callee.object.name==='form'&&value.callee.property.name==='addEventListener'&&value.arguments[0]?.value==='invalid')invalidListeners.push({handler:code.slice(value.arguments[1].start,value.arguments[1].end),capture:value.arguments[2]?.value});for(const child of Object.values(value)){if(Array.isArray(child))child.forEach(item=>visit(item,code,found));else if(child&&typeof child==='object')visit(child,code,found);}}
visit(parse(source,{ecmaVersion:'latest'}));
// Use the actual draft persistence functions, including their storage failure
// branch, rather than replacing that behavior with a successful mock.
const journeyAst=parse(journey,{ecmaVersion:'latest',sourceType:'module'}),runtimeParts=[];
for(const statement of journeyAst.body)if(statement.type==='VariableDeclaration')for(const declaration of statement.declarations)if(['builderDraftRuntime','builderHooks'].includes(declaration.id.name)){
 if(declaration.init.type==='Literal')runtimeParts.push(declaration.init.value);
 else{assert.equal(declaration.init.expressions.length,0);runtimeParts.push(declaration.init.quasis.map(part=>part.value.cooked).join(''));}
}
assert.equal(runtimeParts.length,2);const draftCode=runtimeParts.join('\n'),draftFunctions=new Map();visit(parse(draftCode,{ecmaVersion:'latest'}),draftCode,draftFunctions);
const checks=[];
{
 const choose=vm.runInNewContext('('+functions.get('balancedBankQuestions')+')');
 const candidates=['قراءة','قراءة','قياس','هندسة','قياس'].map((skill,id)=>({skill,id}));
 const ids=limit=>Array.from(choose(candidates,limit),item=>item.id);
 assert.deepEqual(ids(0),[]);
 assert.deepEqual(ids(2),[0,2]);
 assert.deepEqual(ids(60),[0,2,3,1,4]);
 checks.push('Bank suggestions rotate across the filtered skills, retain catalog order within each skill and honor remaining assignment capacity');
}
function element(tag='div',className='',text=''){
 const attrs=new Map(),value={tagName:tag.toUpperCase(),className,textContent:text,children:[],dataset:{},style:{overflow:''},disabled:false,inert:false,hidden:false,
  append(...nodes){this.children.push(...nodes);},replaceChildren(...nodes){this.children=[...nodes];},setAttribute(k,v){attrs.set(k,String(v));},removeAttribute(k){attrs.delete(k);},getAttribute(k){return attrs.get(k)??null;},focus(){this.focused=true;},classList:{toggle(){}},isConnected:true};
 return value;
}
function descendants(node){return (node?.children||[]).flatMap(child=>[child,...descendants(child)]);}
{
 const form=element('form');form.dataset.smartQuestionOrder='["q3","q1","q2"]';form.events=[];let remember;form.dispatchEvent=event=>{form.events.push(event.type);if(event.type==='input')remember?.();};
 const chosen=['q1','q2','q3'].map(id=>Object.assign(element('input'),{value:id,checked:true,closest:()=>({textContent:'سؤال '+id})}));
 chosen[2].dataset.bankMaterial=JSON.stringify({stimulus:{type:'table',caption:'عدد الكتب',columns:['اليوم','الكتب'],rows:[['الأحد','٣']]}});
 const preview=element('section'),status=element('p'),draftStatus=element('p'),fields={title:{value:'عنوان التكليف'},className:{value:'الثالث أ'},dueAt:{value:''}};
 const activityLabel={textContent:'نشاط <script>اختبار</script>',parentElement:{}};
 const activity={checked:true,closest:()=>activityLabel};
 form.querySelector=selector=>selector==='#teacherDraftStatus'?draftStatus:fields[selector.match(/^\[name="(.*)"\]$/)?.[1]]||null;
 form.querySelectorAll=selector=>selector==='[name=question]:checked'?chosen.filter(input=>input.checked):[];
 let storageAttempts=0;
 const ctx=vm.createContext({window:{},form,preview,status,current:()=>true,me:{id:'isolated-teacher'},ownerId:'isolated-teacher',sessionStorage:{setItem(){storageAttempts++;throw Error('simulated_storage_unavailable');}},selection:()=>({questions:3,activities:1}),node:element,icon(){},arabic:n=>String(n),Event:class{constructor(type){this.type=type;}},
  $(selector,parent){if(selector==='button:not([disabled])')return descendants(parent).find(node=>node.tagName==='BUTTON'&&!node.disabled);if(selector==='select[data-activity-mode]')return {selectedOptions:[{textContent:'تفاعلي'}]};const name=selector.match(/^\[name="(.*)"\]$/)?.[1];if(name)return fields[name];if(selector==='#grade'||selector==='#subject')return {selectedOptions:[{textContent:selector==='#grade'?'الثالث':'الرياضيات'}]};return null;},
  $$(selector,parent){if(selector==='#catalog [name="question"]:checked')return chosen.filter(input=>input.checked);if(selector==='#catalog [name="activity"]:checked')return [activity];if(selector==='.nu-question-order [data-nu-question]')return descendants(parent).filter(node=>node.dataset.nuQuestion);return [];}
 });
 vm.runInContext(smart,ctx);vm.runInContext(questionVisuals,ctx);vm.runInContext('let builderDraft={};\n'+['teacherBuilderKey','teacherBuilderSnapshot','rememberBuilder'].map(name=>draftFunctions.get(name)).join('\n'),ctx);remember=()=>ctx.rememberBuilder();
 vm.runInContext(['catalogueQuestion','appendCatalogueMaterial','renderReview'].map(name=>functions.get(name)).join('\n'),ctx);ctx.renderReview();
 const rows=()=>descendants(preview).filter(node=>node.dataset.nuQuestion);
 const materialRows=()=>rows().filter(row=>descendants(row).some(node=>node.className==='nu-review-material'));
 assert.deepEqual(rows().map(node=>node.dataset.nuQuestion),['q3','q1','q2']);
 assert.deepEqual(materialRows().map(row=>row.dataset.nuQuestion),['q3']);
 const material=descendants(materialRows()[0]).find(node=>node.className==='nu-review-material');
 assert.match(material.innerHTML,/<caption>عدد الكتب<\/caption>/u);assert.match(material.innerHTML,/<td>٣<\/td>/u);
 assert.equal(descendants(preview).find(node=>node.tagName==='LI'&&node.textContent.includes('تفاعلي')).textContent,'نشاط <script>اختبار</script> · تفاعلي');
 assert(!descendants(preview).some(node=>node.tagName==='SCRIPT'));
 const firstButtons=descendants(rows()[0]).filter(node=>node.tagName==='BUTTON');assert.equal(firstButtons[0].disabled,true);
 firstButtons[1].onclick();
 assert.deepEqual(JSON.parse(form.dataset.smartQuestionOrder),['q1','q3','q2']);
 assert.equal(form.events.at(-1),'input');assert(chosen.every(input=>input.checked));
 assert.equal(storageAttempts,1);assert(draftStatus.textContent.includes('تعذّر حفظ المسودة'));
 assert.equal(status.textContent,'حُدّث ترتيب الأسئلة. راجع حالة حفظ المسودة.');assert(!status.textContent.includes('حُفظ'));
 assert.deepEqual(rows().map(node=>node.dataset.nuQuestion),['q1','q3','q2']);
 assert.deepEqual(materialRows().map(row=>row.dataset.nuQuestion),['q3']);
 assert(descendants(rows()[1]).some(node=>node.focused));
 const before=form.dataset.smartQuestionOrder;form.dataset.busy='1';descendants(rows()[1]).find(node=>node.tagName==='BUTTON').onclick();assert.equal(form.dataset.smartQuestionOrder,before);delete form.dataset.busy;
 // The existing async form wrapper may restore button.disabled. The event
 // handler must still reject an out-of-range movement independently.
 const boundary=descendants(rows()[0]).find(node=>node.tagName==='BUTTON');boundary.disabled=false;boundary.onclick();assert.equal(form.dataset.smartQuestionOrder,before);
 chosen[1].checked=false;ctx.renderReview();assert.deepEqual(rows().map(node=>node.dataset.nuQuestion),['q1','q3']);
 checks.push('Only the question carrying catalogue media renders the table, and its caption and values stay with that question after reordering.');
 checks.push('Actual review order uses NafsSmart selection, preserves checked values, signals existing draft persistence, keeps focus, rejects busy/out-of-range movement and renders activity title and mode as text');
 checks.push('Reordering with actual draft persistence and unavailable sessionStorage preserves the storage error and announces only the order change, without claiming the draft was saved');
}
{
 const header=element('header'),root=element('main'),bar=element('div'),footer=element('footer'),toggle=element('button'),backdrop=element('button'),close=element('button');
 footer.inert=true;const body={style:{overflow:'clip'}};
 const ctx=vm.createContext({header,root,menuToggle:toggle,backdrop,document:{body},backgroundInert:new Map(),matchMedia:()=>({matches:true}),$(selector){return {'#nu-workbar':bar,'.page-footer':footer,'#nu-close-navigation':close}[selector]||null;}});
 vm.runInContext('let drawerOpen=false,oldOverflow="";'+functions.get('drawer'),ctx);
 ctx.drawer(true);assert(root.inert&&bar.inert&&footer.inert);assert.equal(header.inert,false);assert.equal(body.style.overflow,'hidden');assert(close.focused);assert.equal(header.getAttribute('aria-modal'),'true');
 ctx.drawer(true);ctx.drawer(false);assert.equal(body.style.overflow,'clip');assert.equal(root.inert,false);assert.equal(bar.inert,false);assert.equal(footer.inert,true);assert.equal(header.inert,true);assert.equal(header.getAttribute('role'),null);assert(backdrop.hidden);
 ctx.drawer(false);assert.equal(body.style.overflow,'clip');
 checks.push('Mobile menu hides background controls, restores original inert/overflow values, and repeated close/open does not corrupt another component’s state');
}
{
 let selected={questions:0,activities:0},submits=0,blocked=0,stopped=0,requests=0;
 const status=element('p'),form=element('form'),share=element('button'),manual=element('details'),manualSummary=element('summary'),suggest=element('button');
 const titleField=element('input'),groupField=element('input'),dueField=element('input');
 titleField.value=groupField.value=dueField.value='';
 const event={preventDefault(){blocked++;},stopImmediatePropagation(){stopped++;}};
 form.requestSubmit=()=>{requests++;const before=blocked;ctx.guardCreation(event);if(blocked===before){submits++;form.dataset.busy='1';}};
 const ctx=vm.createContext({form,status,share,titleField,groupField,dueField,manual,manualSummary,selection:()=>selected,$:()=>suggest,visible:()=>true});
 const actual=['dataValid','contentValid','move','requestCreation','guardCreation','blockImplicitSubmit'].map(name=>functions.get(name)).join('\n');
 vm.runInContext('let step=0,createRequested=false;const render=()=>{};\n'+actual+'\nconst getStep=()=>step;',ctx);
 ctx.move(1);assert.equal(vm.runInContext('getStep()',ctx),0);assert(suggest.focused);
 suggest.disabled=true;ctx.move(1);assert(manual.open&&manualSummary.focused);
 selected={questions:61,activities:0};ctx.move(1);assert.equal(vm.runInContext('getStep()',ctx),0);
 selected={questions:0,activities:1};ctx.requestCreation();assert.equal(requests,0);
 ctx.move(1);assert.equal(vm.runInContext('getStep()',ctx),1);
 ctx.guardCreation(event);assert.equal(blocked,1);assert.equal(stopped,1);
 ctx.requestCreation();assert(titleField.focused);assert.equal(requests,0);
 titleField.value='عنوان من المسودة';
 ctx.requestCreation();assert(groupField.focused);assert.equal(requests,0);
 groupField.value='مجموعة تحقق';dueField.value='2020-01-01T10:00';
 ctx.requestCreation();assert(dueField.focused);assert.equal(requests,0);
 dueField.value='';
 ctx.blockImplicitSubmit({...event,key:'Enter',isComposing:false,target:{matches:selector=>selector==='input'}});
 assert.equal(blocked,2);assert.equal(requests,0);
 ctx.blockImplicitSubmit({...event,key:'Enter',isComposing:true,target:{matches:()=>true}});
 ctx.blockImplicitSubmit({...event,key:'Enter',isComposing:false,target:{matches:()=>false}});
 assert.equal(blocked,2);
 ctx.requestCreation();assert.equal(requests,1);assert.equal(submits,1);assert(share.disabled);
 ctx.requestCreation();assert.equal(requests,1);
 ctx.guardCreation(event);assert.equal(stopped,2);
 ctx.move(0);assert.equal(vm.runInContext('getStep()',ctx),0);assert.equal(selected.activities,1);assert.equal(titleField.value,'عنوان من المسودة');
 checks.push('Content is the first step; review opens with an activity alone and blank title and group; empty selections focus the assistant or open the manual bank; limits and selected content survive navigation.');
 checks.push('Only the review create action can request form submission. Enter on an input and independent submits cannot create a link, and explicit creation still requires title, group and a valid future deadline.');
}
{
 // Exercise the actual capturing invalid listener together with the actual
 // tab selection and stage rendering functions. Timers model separate native
 // validation passes; this does not claim browser tooltip/focus validation.
 assert.equal(invalidListeners.length,1);assert.equal(invalidListeners[0].capture,true);
 function treeNode(tag='div',className='',text=''){
  const value=element(tag,className,text),classes=new Set(className.split(/\s+/).filter(Boolean));
  value.classList={add(...names){names.forEach(name=>classes.add(name));},toggle(name,on){if(on===undefined)on=!classes.has(name);if(on)classes.add(name);else classes.delete(name);},contains:name=>classes.has(name)};
  value.append=(...nodes)=>{for(const child of nodes){child.parentElement=value;value.children.push(child);}};
  value.before=other=>{const parent=value.parentElement;other.parentElement=parent;parent.children.splice(parent.children.indexOf(value),0,other);};
  value.closest=selector=>{for(let current=value;current;current=current.parentElement)if(selector==='[data-nu-panel]'?current.dataset.nuPanel!==undefined:selector==='details'?current.tagName==='DETAILS':selector==='.nu-catalog-pane'&&current.classList.contains('nu-catalog-pane'))return current;return null;};
  value.click=()=>value.onclick?.();return value;
 }
 const form=treeNode('form'),sections=[0,1].map(index=>{const section=treeNode('section');section.dataset.nuPanel=String(index);section.hidden=index!==1;form.append(section);return section;});
 const catalog=treeNode('div'),grid=treeNode('div','grid'),questionPane=treeNode('div'),activityPane=treeNode('div');sections[0].append(catalog);catalog.append(grid);grid.append(questionPane,activityPane);
 const outer=treeNode('details'),inner=treeNode('details'),count=treeNode('input'),selected=treeNode('input'),title=treeNode('input'),group=treeNode('input'),activity=treeNode('input');outer.open=false;inner.open=false;count.value='0';selected.value='q1';selected.checked=true;questionPane.append(outer,selected);outer.append(inner);inner.append(count);sections[1].append(title,group);activityPane.append(activity);
 const timers=[],status=treeNode('p'),stepper=treeNode('nav'),previous=treeNode('button'),next=treeNode('button');let prevented=0;
 const ctx=vm.createContext({sections,stepper,previous,next,status,titleField:title,groupField:group,contentStatus:()=>'',node:treeNode,icon(){},renderReview(){},setTimeout(fn,delay){assert.equal(delay,0);timers.push(fn);return timers.length;},document:{getElementById:id=>descendants(form).find(node=>node.id===id)||null},
  $(selector,parent){if(selector==='.nu-content-tabs')return descendants(parent).find(node=>node.classList.contains('nu-content-tabs'))||null;if(selector===':scope > .grid')return parent.children.find(node=>node.classList.contains('grid'))||null;return null;},
  $$(selector,parent){return selector==='[data-nu-step]'?descendants(parent).filter(node=>node.dataset.nuStep!==undefined):[];}
 });
 vm.runInContext('let step=1,invalidCycle=false;\n'+['render','installBankSuggestion','catalogueTabs'].map(name=>functions.get(name)).join('\n')+'\nconst invalidHandler='+invalidListeners[0].handler+';const getStep=()=>step;',ctx);
 ctx.catalogueTabs(catalog);const tabs=descendants(catalog).find(node=>node.classList.contains('nu-content-tabs'));tabs.children[1].click();
 assert.equal(questionPane.hidden,true);assert.equal(sections[0].hidden,true);assert.equal(outer.open,false);assert.equal(inner.open,false);
 const invalid=field=>{ctx.field=field;ctx.validationEvent={target:field,preventDefault(){prevented++;}};vm.runInContext('invalidHandler(validationEvent)',ctx);};
 invalid(count);
 assert.equal(vm.runInContext('getStep()',ctx),0);assert.equal(sections[0].hidden,false);assert.equal(sections[1].hidden,true);assert.equal(questionPane.hidden,false);assert.equal(activityPane.hidden,true);assert.equal(outer.open,true);assert.equal(inner.open,true);assert.equal(tabs.children[0].getAttribute('aria-selected'),'true');assert.equal(tabs.children[1].getAttribute('aria-selected'),'false');
 invalid(title);invalid(activity);
 assert.equal(vm.runInContext('getStep()',ctx),0);assert.equal(sections[1].hidden,true);assert.equal(questionPane.hidden,false);assert.equal(timers.length,1);
 timers.shift()();invalid(title);
 assert.equal(vm.runInContext('getStep()',ctx),1);assert.equal(sections[1].hidden,false);assert.equal(sections[0].hidden,true);assert.equal(timers.length,1);
 timers.shift()();invalid(activity);
 assert.equal(sections[0].hidden,false);assert.equal(activityPane.hidden,false);assert.equal(questionPane.hidden,true);assert.equal(tabs.children[1].getAttribute('aria-selected'),'true');assert.equal(prevented,0);assert.equal(count.value,'0');assert.equal(selected.checked,true);assert.equal(selected.value,'q1');
 checks.push('Native invalid handler reveals the existing field’s stage, inactive catalog tab and every collapsed details ancestor while preserving input values and native validation');
 checks.push('A multi-invalid validation cycle keeps its first field visible; after the zero-delay reset, a new cycle can reveal another stage or tab');
}
console.log(JSON.stringify({passed:true,groups:checks.length,checks,scope:'Actual extracted workspace handlers and actual NafsSmart ordering with an isolated DOM model; no browser, visual, live identity or production acceptance'},null,2));
