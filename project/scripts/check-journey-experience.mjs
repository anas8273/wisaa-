import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {parse} from 'acorn';

const source=await fs.readFile('cloudflare/published81/journey-experience.js','utf8');
const searchSource=await fs.readFile('cloudflare/published81/journey-search.js','utf8');
parse(source,{ecmaVersion:'latest'});parse(searchSource,{ecmaVersion:'latest'});
const pure={window:{}};vm.runInNewContext(source,pure);const core=pure.window.NafsJourneyExperience;
const checks=[];
assert.equal(core.skillRoute('g9','science'),'#improvement/g9/science');
assert.equal(core.skillRoute('g3','science'),null);
assert.equal(core.skillRoute('__proto__','math'),null);
assert(core.matches('القِيمة المنزليّة — الأعداد ١٠٠','القيمة 100'));
assert(!core.matches('الكسور المتكافئة','الكسور جمع'));
checks.push('Explicit skill routes reject invalid grade/subject combinations and Arabic search normalizes diacritics, spelling and digits');

function fixture(){
 let focused=null;const documentEvents={};
 const documentEvent=(type,target)=>{for(const listener of documentEvents[type]||[])listener({type,target});};
 const selectorMatch=(node,selector)=>{
  if(selector.includes(','))return selector.split(',').some(part=>selectorMatch(node,part.trim()));
  const attrs=[...selector.matchAll(/\[([^=\]]+)(?:="([^"]*)")?\]/g)];
  for(const [,name,value] of attrs){const actual=node.getAttribute(name);if(actual===null||value!==undefined&&actual!==value)return false;}
  const plain=selector.replace(/\[[^\]]+\]/g,'');
  const id=plain.match(/#([\w-]+)/)?.[1];if(id&&node.id!==id)return false;
  for(const [,name]of plain.matchAll(/\.([\w-]+)/g))if(!node.className.split(/\s+/).includes(name))return false;
  const tag=plain.match(/^[a-z][\w-]*/i)?.[0];return !tag||node.tagName.toLowerCase()===tag.toLowerCase();
 };
 class Node{
  constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.parentElement=null;this.dataset={};this.attributes={};this.events={};this.hidden=false;this.className='';this.id='';this.value='';this._text='';}
  set textContent(value){this._text=String(value);this.children=[];}get textContent(){return this._text+this.children.map(node=>node.textContent).join('');}
  setAttribute(name,value){this.attributes[name]=String(value);if(name==='id')this.id=String(value);}getAttribute(name){if(name==='id')return this.id||null;if(name==='type')return this.type||null;if(name==='href')return this.href||null;return this.attributes[name]??null;}
  detach(node){if(node.parentElement)node.parentElement.children=node.parentElement.children.filter(child=>child!==node);node.parentElement=this;}
  append(...nodes){for(const node of nodes){this.detach(node);this.children.push(node);}}
  prepend(...nodes){for(const node of [...nodes].reverse()){this.detach(node);this.children.unshift(node);}}
  before(...nodes){const parent=this.parentElement;if(!parent)return;for(const node of nodes){parent.detach(node);parent.children.splice(parent.children.indexOf(this),0,node);}}
  after(...nodes){const parent=this.parentElement;if(!parent)return;let index=parent.children.indexOf(this)+1;for(const node of nodes){parent.detach(node);parent.children.splice(index++,0,node);}}
  replaceChildren(...nodes){for(const child of this.children)child.parentElement=null;this.children=[];this._text='';this.append(...nodes);}
  remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(child=>child!==this);this.parentElement=null;}
  descendants(){return this.children.flatMap(child=>[child,...child.descendants()]);}
  querySelectorAll(selector){const parts=selector.trim().split(/\s+/);return this.descendants().filter(node=>{if(!selectorMatch(node,parts.at(-1)))return false;let parent=node.parentElement;for(let index=parts.length-2;index>=0;index--){while(parent&&!selectorMatch(parent,parts[index]))parent=parent.parentElement;if(!parent)return false;parent=parent.parentElement;}return true;});}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  closest(selector){for(let node=this;node;node=node.parentElement)if(selectorMatch(node,selector))return node;return null;}
  addEventListener(type,listener){(this.events[type]||=[]).push(listener);}
  emit(type,extra={}){const event={target:this,prevented:false,stopped:false,preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;},stopImmediatePropagation(){this.stopped=true;},...extra};for(const listener of this.events[type]||[])listener(event);return event;}
  dispatchEvent(event){return this.emit(event.type);}
  get isConnected(){for(let node=this;node;node=node.parentElement)if(node===root)return true;return false;}
  contains(node){return node===this||this.descendants().includes(node);}
  focus(){if(!this.isConnected)return;const prior=focused;focused=this;if(prior?.isConnected)prior.emit('blur',{relatedTarget:this});this.emit('focus');documentEvent('focusin',this);}
  getClientRects(){for(let node=this;node;node=node.parentElement)if(node.hidden)return[];return[{}];}
 }
 const root=new Node('body');
 const make=(tag,id,className='',text='')=>{const node=new Node(tag);node.id=id;node.className=className;node.textContent=text;return node;};
 const home=make('section','easy-home'),copy=make('div','','nafs-start-copy'),intro=make('p','','nafs-intro','ابدأ التعلم'),form=make('form','nafs-quick-form');
 const title=make('h2','nafs-quick-title','', 'إنشاء اختبار'),tag=make('span','','nafs-tag','مجاني للطباعة');
 const gradeLabel=make('label',''),grade=make('select','nafs-quick-grade');grade.value='g9';gradeLabel.append(grade);
 const subjectLabel=make('label',''),subject=make('select','nafs-quick-subject');subject.value='science';subjectLabel.append(subject);
 const countLabel=make('label',''),count=make('select','nafs-quick-count');count.value='30';countLabel.append(count);
 const submit=make('button','','nafs-start-button','جهّز الاختبار');submit.type='submit';const note=make('p','','nafs-form-note');
 const oldNav=make('nav','','review-home-paths'),oldSkill=make('a','','','تدرّب على مهارة');oldSkill.href='#improvement';oldNav.append(oldSkill);
 copy.append(intro,oldNav);form.elements={grade,subject,count};form.append(title,tag,gradeLabel,subjectLabel,countLabel,submit,note);home.append(copy,form);root.append(home);
 const area=make('section','learningArea');root.append(area);
 const dialog=make('dialog','gettingStartedDialog');root.append(dialog);
 for(const id of ['guideStudent','guideTeacher']){const panel=make('section',id),steps=make('ol','','guide-steps'),tip=make('div','','guide-tip'),p=make('p','','','النص القديم');tip.append(p);panel.append(steps,tip);dialog.append(panel);}
 const location={hash:'#home'},navigation=[],selections=[];let learned={grade:'g3',subject:'math'};
 const document={readyState:'loading',body:root,documentElement:root,get activeElement(){return focused?.isConnected?focused:root;},hasFocus:()=>true,getElementById:id=>root.querySelector('#'+id),querySelector:selector=>root.querySelector(selector),createElement:tag=>new Node(tag),addEventListener(type,listener){(documentEvents[type]||=[]).push(listener);}};
 const window={nafsLearning:{context:()=>learned,setSelection:(grade,subject)=>{selections.push({grade,subject});learned={grade,subject};}},nafsUI:{navigate:(hash)=>{navigation.push(hash);location.hash=hash;}},addEventListener(){}};
 const context=vm.createContext({window,document,location,console,Event:class{constructor(type){this.type=type;}},requestAnimationFrame(){},MutationObserver:class{observe(){}}});vm.runInContext(source,context);
 return{api:window.NafsJourneyExperience,root,home,form,grade,subject,count,countLabel,submit,note,area,dialog,make,navigation,selections,location,documentEvent,focus:()=>document.activeElement,setContext:value=>{learned=value;}};
}
{
 const f=fixture();assert.deepEqual(JSON.parse(JSON.stringify(f.api.context())),{grade:'g9',subject:'science'});
 f.setContext({grade:'g9',subject:'science'});f.api.mountHome();const roles=f.form.querySelectorAll('.journey-role-picker button');assert.equal(roles.length,2);
 assert.equal(roles[0].getAttribute('aria-pressed'),'true');assert(f.countLabel.hidden);assert(f.submit.hidden);
 const start=f.form.querySelector('.journey-student-actions a');assert.equal(start.href,'#improvement/g9/science');assert.equal(start.emit('click').prevented,true);
 assert.equal(f.navigation.at(-1),'#improvement/g9/science');assert.deepEqual(f.selections.at(-1),{grade:'g9',subject:'science'});
 assert.equal(f.root.querySelector('.review-home-paths a'),null);
 const formCount=f.form.children.length;f.api.mountHome();assert.equal(f.form.children.length,formCount);
 checks.push('Mounted homepage uses visible g9/science instead of saved g3/math, carries the explicit path, removes the duplicate CTA and mounts only once');
}
{
 const f=fixture();f.api.mountHome();f.grade.value='g6';f.subject.value='reading';f.form.emit('change');
 const links=f.form.querySelectorAll('.journey-student-actions a');links[1].emit('click');assert.equal(f.navigation.at(-1),'#games');assert.deepEqual(f.selections.at(-1),{grade:'g6',subject:'reading'});
 const roles=f.form.querySelectorAll('.journey-role-picker button');roles[1].emit('click');assert(!f.submit.hidden);assert(!f.countLabel.hidden);assert(f.root.querySelector('#journeyStudentActions').hidden);
 assert.equal(f.form.emit('submit').prevented,false,'Teacher mode retains the original native form submission');
 roles[0].emit('click');const submission=f.form.emit('submit');assert(submission.prevented);assert.equal(f.navigation.at(-1),'#improvement/g6/reading');
 f.grade.value='g3';f.subject.value='science';f.form.emit('submit');assert.equal(f.focus(),f.grade);assert(f.root.querySelector('.journey-home-status').textContent);
 checks.push('Activity navigation carries the selected course; teacher submission stays intact; Enter in student mode opens the skill path and invalid combinations do not navigate');
}
{
 const f=fixture();f.setContext({grade:'g9',subject:'science'});f.api.mountHome();f.api.updateOnboarding();const teacher=f.root.querySelector('#guideTeacher');
 const links=teacher.querySelectorAll('a');assert.equal(links.length,4);assert.deepEqual(links.map(link=>link.href),['/create-test','/create-test','/classroom','/classroom']);
 assert(teacher.textContent.includes('رابط الطلاب'));assert(teacher.textContent.includes('إعادة القياس'));assert(!teacher.textContent.includes('لا تجمع نتائج'));
 const student=f.root.querySelector('#guideStudent'),steps=student.querySelectorAll('li');assert.equal(steps.length,4);
 steps[1].querySelector('button').emit('click');assert.deepEqual(f.selections.at(-1),{grade:'g9',subject:'science'});
 f.api.updateOnboarding();assert.equal(teacher.querySelectorAll('li').length,4);
 checks.push('Both onboarding tabs map to current student and teacher journeys, preserve course context and avoid the obsolete no-class-results claim');
}
{
 const f=fixture();f.home.hidden=true;f.location.hash='#improvement/g3/math';const list=f.make('div','','improve-list');
 for(let i=0;i<29;i++){const card=f.make('article','','improve-card'),heading=f.make('h2','', '',i<4?'الكُسور المتكافئة '+i:'القيمة المنزلية '+i),group=f.make('span','','subject-tag','الأعداد'),link=f.make('a','','','افتح خطة المهارة');link.href='#skill'+i;card.append(heading,group,link);list.append(card);}f.area.append(list);
 f.api.mountSkillSearch();const cards=list.querySelectorAll('.improve-card'),input=f.root.querySelector('#journeySkillSearch'),more=f.root.querySelector('.journey-skill-more');
 assert.equal(cards.filter(card=>!card.hidden).length,12);more.emit('click');assert.equal(cards.filter(card=>!card.hidden).length,24);assert.equal(f.focus(),cards[12].querySelector('a'));
 input.value='الكسور';input.emit('input');assert.equal(cards.filter(card=>!card.hidden).length,4);assert(more.hidden);
 input.value='غير موجود';input.emit('input');assert.equal(cards.filter(card=>!card.hidden).length,0);assert(!f.root.querySelector('.journey-skill-empty').hidden);
 f.root.querySelector('.journey-skill-search button').emit('click');assert.equal(cards.filter(card=>!card.hidden).length,12);assert.equal(f.focus(),input);
 const initial=f.area.children.length;f.api.mountSkillSearch();assert.equal(f.area.children.length,initial);
 checks.push('Skill catalog initially exposes 12 cards, reveals another page with focus, filters Arabic accurately, offers an empty/reset path and never duplicates controls');
}
{
 const c={window:{}};vm.runInNewContext(searchSource,c);const api=c.window.NafsJourneySearch;
 const rows=[{kind:'skill',id:'other-skill',title:'الكسور',search:'الكسور',grades:['g3'],subject:'math'},{kind:'question',id:'current-question',title:'سؤال في الكسور',search:'سؤال في الكسور',grades:['g9'],subject:'math'},{kind:'activity',id:'other-activity',title:'نشاط الكسور',search:'نشاط الكسور',grades:['g6'],subject:'math'}];
 const context={grade:'g9',subject:'math'},ranked=api.search({rows},{context});assert.equal(ranked[0].id,'current-question');
 const exact=api.search({rows},{query:'الكسور',context});assert.equal(exact[0].id,'other-skill');assert.equal(exact[1].id,'current-question');
 checks.push('Global search ranks an exact title first, then the selected course, while preserving diversity within each relevance tier');
}
{
 const f=fixture();f.setContext({grade:'g6',subject:'reading'});f.api.mountHome();assert.equal(f.grade.value,'g6');assert.equal(f.subject.value,'reading');f.form.emit('change');
 assert.deepEqual(f.selections.at(-1),{grade:'g6',subject:'reading'});
 f.setContext({grade:'g9',subject:'science'});f.api.syncHomeSelection();assert.equal(f.grade.value,'g9');assert.equal(f.subject.value,'science');
 f.api.setHomeMode('teacher');f.setContext({grade:'g3',subject:'math'});f.api.syncHomeSelection();assert.equal(f.grade.value,'g9');
 const c={window:{}};vm.runInNewContext(searchSource,c);const guide=c.window.NafsJourneySearch.pageGuide;
 assert.equal(guide({pathname:'/',hash:'#improvement/g9/science'}).current,'اختر مهارة');
 assert.equal(guide({pathname:'/',hash:'#improvement/g9/science/skill-1'}).current,'خطة المهارة');
 checks.push('Course changes persist before navigation, returning home restores the student course, teacher choices stay independent, and list guidance differs from a skill detail');
}
{
 const c={window:{}};vm.runInNewContext(searchSource,c);const guide=c.window.NafsJourneySearch.skillStageGuide;
 const stages=[{id:'learn',label:'الشرح والتدريب'},{id:'activity',label:'النشاط'},{id:'check',label:'إعادة القياس'}];
 const selected=guide(stages,1);assert.equal(selected.contextLabel,'الخطوة المختارة');assert.equal(selected.current,'خطة المهارة · النشاط');assert.equal(selected.href,'#check');assert(selected.next.includes('التنقل لا يغيّر الدرجة'));
 const last=guide(stages,99);assert.equal(last.selected,2);assert.equal(last.href,'/#progress');assert(last.next.includes('الإكمال يحتاج دليلًا من المحاولة'));
 assert.equal(guide(stages,-1).selected,0);assert.equal(guide([]),null);
 checks.push('Skill guidance names the selected step, not scroll position or completion, preserves the next action and requires attempt evidence at the last stage');
}
{
 const f=fixture();f.home.hidden=true;f.location.hash='#improvement/g3/math/skill-a';let exportClicks=0,printClicks=0;
 const renderSkill=()=>{
  const heading=f.make('div','','learn-heading'),title=f.make('h1','','','مهارة'),sheet=f.make('button','sheet-control','button light','تنزيل ورقة المهارة'),print=f.make('button','print-control','button light','طباعة الخطة');
  sheet.addEventListener('click',()=>exportClicks++);print.addEventListener('click',()=>printClicks++);heading.append(title,sheet,print);
  const evidence=f.make('section','','improve-evidence','دليل المحاولة'),exports=f.make('section','','skill-export-entry','أوراق المسار');
  f.area.replaceChildren(heading,evidence,exports);f.api.simplifySkillLayout();
  return{heading,sheet,print,evidence,exports,tools:f.area.querySelector('.journey-heading-tools'),proof:f.area.querySelector('.journey-evidence-details'),toolbar:exports.closest('.journey-disclosure')};
 };
 let current=renderSkill();assert.equal(f.area.querySelectorAll('.journey-disclosure').length,3);
 assert.equal(current.tools.open,false);assert.equal(current.proof.open,false);
 assert.equal(current.sheet.closest('.journey-heading-tools'),current.tools);assert.equal(current.evidence.closest('.journey-evidence-details'),current.proof);
 current.tools.open=true;current.tools.emit('toggle');current.proof.open=true;current.proof.emit('toggle');
 current.sheet.emit('click');current.print.emit('click');assert.equal(exportClicks,1);assert.equal(printClicks,1);
 f.api.simplifySkillLayout();assert.equal(f.area.querySelectorAll('.journey-disclosure').length,3,'Repeated observer work must not create nested or duplicate controls');
 // The product replaces the skill subtree on hydration; preserve the user's
 // expanded tools and evidence when the same route is reconstructed.
 current=renderSkill();assert.equal(current.tools.open,true);assert.equal(current.proof.open,true);assert.equal(current.toolbar.open,false);
 current.sheet.emit('click');current.print.emit('click');assert.equal(exportClicks,2);assert.equal(printClicks,2);
 // A different skill starts independently; returning to the prior skill keeps
 // only that route's disclosure choices, including an explicit close.
 f.location.hash='#improvement/g3/math/skill-b';current=renderSkill();assert.equal(current.tools.open,false);assert.equal(current.proof.open,false);
 current.toolbar.open=true;current.toolbar.emit('toggle');
 f.location.hash='#improvement/g3/math/skill-a';current=renderSkill();assert.equal(current.tools.open,true);assert.equal(current.proof.open,true);assert.equal(current.toolbar.open,false);
 current.proof.open=false;current.proof.emit('toggle');current=renderSkill();assert.equal(current.proof.open,false);assert.equal(current.tools.open,true);
 checks.push('Skill disclosures retain real controls and handlers, mount once, survive subtree reconstruction and isolate open/closed choices by route and disclosure kind');
}
{
 const f=fixture();f.home.hidden=true;f.location.hash='#improvement/g3/math/skill-focus';
 const renderSkill=(beforeWrap=()=>{})=>{
  const evidence=f.make('section','','improve-evidence','دليل المحاولة');f.area.replaceChildren(evidence);beforeWrap(evidence);f.api.simplifySkillLayout();
  return f.area.querySelector('.journey-evidence-details summary');
 };
 let summary=renderSkill();summary.focus();const replaced=summary;summary=renderSkill();
 assert.notEqual(summary,replaced);assert.equal(f.focus(),summary,'A same-route hydration must restore the focused summary after its old node was removed');
 f.api.simplifySkillLayout();assert.equal(f.focus(),summary);
 const other=f.make('button','outside-control','','عنصر آخر');f.root.append(other);
 summary=renderSkill(()=>other.focus());assert.equal(f.focus(),other,'An intervening focus choice must win');
 summary.focus();summary=renderSkill(evidence=>f.documentEvent('pointerdown',evidence));assert.equal(f.focus(),f.root,'A pointer choice during the render gap must cancel recovery');
 summary.focus();f.root.focus();summary=renderSkill();assert.equal(f.focus(),f.root,'An explicit blur while the summary is connected must remain respected');
 summary.focus();f.location.hash='#improvement/g3/math/another-skill';summary=renderSkill();assert.equal(f.focus(),f.root,'A different route must not inherit focus');
 f.location.hash='#improvement/g3/math/skill-focus';summary=renderSkill();assert.equal(f.focus(),f.root,'Returning to a route must not resurrect a stale focus intent');
 summary.focus();f.area.hidden=true;renderSkill();assert.equal(f.focus(),f.root,'Hidden learning content must not receive focus');
 checks.push('Focused disclosure summaries survive same-route subtree replacement without stealing focus from another control, an intervening pointer choice, explicit blur, navigation or hidden content');
}
const result={passed:true,groups:checks.length,checks,scope:'Actual mounted handlers in a controlled DOM and search logic; visual layout and hosted flows require browser verification.'};
if(process.argv[2])await fs.writeFile(process.argv[2],JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result));
