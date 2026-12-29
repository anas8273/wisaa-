// Private offline regression. Only run after reviewing the local project code.
// This intentionally tests logic against a minimal DOM. Run browser QA separately.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {renderArchive} from '../cloudflare/published81/wisaa/archive-page.mjs';
import {listModels,modelById} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
const html=renderArchive('test');
const file=name=>readFileSync(new URL('../cloudflare/published81/wisaa/visual-assets/wisaa-archive'+name+'.js',import.meta.url),'utf8');
const script=file('-data')+file('');
const data=JSON.parse(file('-data').trim().slice('window.wisaaArchiveData='.length,-1));
// Archive IDs retain their historical semester. A subset is explicitly
// unconfirmed for display. A missing or additional exception is a failure.
const advisory=new Set('10-biology-2 10-critical-2 11-business-1 11-business-2 11-chemistry-2 12-biology-1 12-biology-2 12-business-1 12-business-2 12-chemistry-2 12-digital-2 12-reading-1'.split(' '));
const current=listModels().filter(m=>m.gradeId&&(m.semesterStatus==='proven'||m.practiceOnly));
assert.equal(current.filter(m=>m.practiceOnly).length,24);
assert.equal(current.filter(m=>m.semesterStatus==='proven').length,312);
const ids=data.courses.flatMap(c=>c.models);
assert.equal(ids.length,336);
assert.equal(new Set(ids).size,336);
assert.deepEqual([...ids].sort(),current.map(m=>m.id).sort());
for(const c of data.courses) for(const id of c.models){
 const m=current.find(m=>m.id===id);
 const [g,s,t]=c.key.split('-');
 assert.equal(m.gradeId,Number(g)<=6?'p'+g:Number(g)<=9?'m'+(Number(g)-6):'s'+(Number(g)-9));
 assert.equal(m.subject,s);
 const original=modelById(id);
 assert.equal(Number(original.semester),+t);
 assert.equal(original.semesterStatus,'proven');
 assert.equal(!!m.practiceOnly,advisory.has(c.key),id);
 if(advisory.has(c.key)){
   assert.ok(c.advice);
   assert.equal(m.semester,null);assert.equal(m.term,null);assert.equal(m.termAr,'');
   assert.notEqual(m.semesterStatus,'proven');assert.equal(m.examTypeAr,'تدريب إضافي');
   assert.doesNotMatch(m.title,/الاختبار النهائي/);
 }else assert.equal(Number(m.semester),+t);
 assert.equal(m.count,10);
}
const logic=(preview=false)=>{
const doc=new Map;class Elem{
 constructor(tag){this.nodeName=tag.toUpperCase();this.textContent='';this.attrs={};this.hidden=false;this.value='';this.options=[];this.children=[];this.className='';this.checked=false;this.classList={add:()=>{},remove:()=>{},toggle:()=>{}}}
 set id(v){this._id=v;doc.set(v,this)}get id(){return this._id}
 setAttribute(k,v){this.attrs[k]=v} getAttribute(k){return this.attrs[k]}
 append(...es){this.children.push(...es)}replaceChildren(...es){this.children=[...es]}add(e){this.options.push(e);if(this.options.length===1)this.value=e.value}
 get childElementCount(){return this.children.length}focus(){}scrollIntoView(){}
 all(){return this.children.flatMap(x=>x instanceof Elem?[x,...x.all()]:[])}
 querySelector(k){return this.all().find(x=>k.includes('button')?x.nodeName==='BUTTON'&&x.attrs['aria-pressed']:x.className==='grid')}
}
class Opt{constructor(txt,id){this.text=txt;this.value=id}}
const f=i=>doc.get(i);let src=html;for(let [,id] of src.split('<script>')[0].matchAll(/ id="([A-Za-z]+)"/g)){let e=new Elem('div');e.id=id}
let D={getElementById:f,createElement:t=>new Elem(t),activeElement:null,querySelectorAll:()=>[]};let w={addEventListener:()=>{},scrollTo:()=>{},print:()=>{}};
const Params=URLSearchParams;
let s=preview?src.split('<script>')[1].split('</script>')[0]:script;
let run=new Function("window","document","Option","URLSearchParams","location",s.replace("restore()\n})();","restore();return {setMode,chooseType,render,filter,printAs,enter:goCourse,smart,study,view:()=>({mode,type,scope,matches,subject})}\n})();").replace("(()=>{\n'use strict';","return (()=>{\n'use strict';"));
let c=run(w,D,Opt,Params,{hash:'',protocol:'https:',origin:'https://example.invalid'});let cases=0;function assert(ok,label){if(!ok)throw Error(label);cases++}
let a=w.wisaaArchiveData.resources;
const quarantined=new Set(["539cc325aeb1","7ec829eb756e","2241f83dfa4c","a5f7766a2526","27fd67416127","b686126ce3d0","ea31153df668","691ee0b32f65","9c77d30bcf81","ar31extra000","ar31extra006","ar31extra007","cd21198e0066"]);
assert(a.length===389,'learner count');
assert(new Set(a.map(x=>x.url)).size===389,'unique');
assert(a.every(r=>r.kind!=='key'&&!quarantined.has(r.id)),'no key or conflicted source in student payload');
assert(a.filter(x=>x.id==='a341d3713ca0'&&x.kind==='practice'&&x.year===null).length===1&&new Set([...a.filter(x=>x.id!=='a341d3713ca0').map(x=>x.id),...quarantined]).size===401,'all historical entries accounted for');

let counts={courses:0,models:0,printed:0,tests:0};
for(let i=1;i<=12;i++)for(let t=1;t<=3;t++){
 let g=String(i),term=String(t);
 c.enter(g,term);let sc=c.view().scope,ms=sc.flatMap(c=>c.models||[]);
 let links=f("study").all().filter(x=>x.href?.startsWith('/wisaa/model/'));
 if(t<3){assert(sc.length&&sc.every(x=>x.grade===g&&x.term===t),'scope');counts.courses+=sc.length;
 if(!preview){assert(links.length===sc.length*2&&links.every((e,k)=>e.href==='/wisaa/model/'+ms[k]),'links');counts.models+=links.length;c.printAs('guide');let pg=f('paper').all().filter(x=>x.className==='entry guide');assert(pg.length===sc.length,'print guides');counts.printed+=pg.length}}
 else assert(sc.length===0,'historical');
 c.setMode('exam');f('grade').value=g;f('term').value=term;c.chooseType('all');let r=c.view().matches;
 let expected=a.filter(x=>x.grade===g&&x.term===t&&x.type!=='summary');assert(r.length===expected.length&&r.length>0&&r.every(x=>expected.includes(x)),'grade '+g+' '+term);
 c.printAs('index');let urls=f('paper').all().filter(e=>e.href).map(e=>e.href);assert(expected.every(x=>urls.includes(x.url)),'index');
 assert(urls.includes('https://example.invalid/wisaa/browse'),'private footer must keep the origin');
 for(let type of ['central','diagnostic','periodic','final']){c.chooseType(type);let m=c.view().matches;assert(m.length===expected.filter(x=>x.type===type).length&&m.every(x=>x.type===type),'types')}
 c.chooseType('nafes');assert(c.view().matches.every(x=>x.grade===g&&x.type==='nafes'),'grade preserved');
 c.setMode('summary');f('term').value=term;c.render();let summaries=c.view().matches;assert(summaries.length===a.filter(x=>x.grade===g&&x.term===t&&x.type==='summary').length&&summaries.every(x=>x.type==='summary'),'summary')
}
c.setMode('exam');f('query').value='أبي مركزي سادس ف١ رياضيات قديم';c.smart({key:'Enter'});let m=c.view().matches;
assert(m.length>0&&m.every(x=>x.type==='central'&&x.grade==='6'&&x.term===1&&x.subject==='رياضيات'&&x.kind==='past'),'search '+f('query').value);
f('query').value='أبي مركزي سادس ف۱ رياضيات قديم';c.smart({key:'Enter'});
assert(m.length===c.view().matches.length&&m.every(r=>c.view().matches.includes(r)),'Eastern digits');
f('query').value='أبي تشخيصي سادس ف١';c.smart({key:'Enter'});assert(c.view().matches.length>0&&c.view().matches.every(r=>r.type==='diagnostic'&&r.grade==='6'&&r.term===1),'clear previous past filter');
c.setMode('practice');assert(f('study').all().filter(e=>e.nodeName==='FIELDSET').length===5,'practice');
for(let x of w.wisaaArchiveData.practice){for(let q of x.items){assert(!!q.options[q.answer]&&!!q.why,'answer');counts.tests++}}
return {preview,cases,...counts,searchResults:m.length,review:'isolated JS logic using minimal DOM, no browser layout or print rendering'}
};
console.log(JSON.stringify(logic(false)));
