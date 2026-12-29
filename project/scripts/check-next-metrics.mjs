// G06 — local, synthetic. Exercise unmodified archive source via DOM events.
// No real school, student, device, login, external service or browser session.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderArchive} from '../cloudflare/published81/wisaa/archive-page.mjs';
import {encodeQrMatrix} from '../cloudflare/published81/wisaa/doc-math-qr.mjs';
const assets=new URL('../cloudflare/published81/wisaa/visual-assets/',import.meta.url);
const read=f=>readFileSync(new URL('wisaa-archive'+f+'.js',assets),'utf8');
const original=JSON.parse(read('-data').trim().slice('window.wisaaArchiveData='.length,-1));
const source=read(''),html=renderArchive('local');
const tree=a=>[a,...a.children.flatMap(tree)],text=a=>tree(a).map(x=>x.textContent).join('\n');
const byClass=(a,name)=>tree(a).filter(x=>x.className?.split(' ').includes(name));
function ui(storage,hash='',origin='https://localhost'){
 const resources=original.resources;
 class Node{
  constructor(tag){this.nodeName=this.tagName=tag.toUpperCase();this.children=[];this.attrs={};this.className='';this.value='';this.options=[];this.hidden=false;this.textContent='';this.classList={add(){},toggle(){},remove(){}}}
  setAttribute(k,v){this.attrs[k]=String(v)}
  getAttribute(k){return this.attrs[k]}
  replaceChildren(...els){this.children=els;this.textContent=''}
  append(...els){this.children.push(...els)}
  add(opt){this.options.push(opt);if(this.options.length===1)this.value=opt.value}
  get childElementCount(){return this.children.length}
  querySelector(s){return s.startsWith('.')?byClass(this,s.slice(1))[0]:tree(this).find(x=>x.getAttribute('aria-pressed')==='true')}
  focus(){}
  scrollIntoView(){}
 }
 class Option{constructor(text,value){this.text=text;this.value=String(value)}}
 const nodes=new Map([...html.matchAll(/ id="([\w-]+)"/g)].map(([,name])=>[name,new Node('div')]));
 const f=k=>nodes.get(k);f('cycle').value='1448';
 const doc={getElementById:f,createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t),querySelectorAll:()=>[],activeElement:null};
 const loc={hash,origin,hostname:new URL(origin).hostname,pathname:'/wisaa/archive',protocol:'https:'};
 let printed=0;
 const w={addEventListener(){},scrollTo(){},print(){printed++},wisaaArchiveData:{...original,resources},wisaaArchiveQr:encodeQrMatrix};
 new Function('window','document','Option','location','sessionStorage','fetch','navigator',source)(w,doc,Option,loc,storage,()=>assert.fail('network'),{sendBeacon:()=>assert.fail('beacon')});
 return f;
}
const key='wisaa.qa.index.v1';
function tab(enabled=true){
 const m=new Map(),updates=[];
 if(enabled)m.set(key+'.enabled','1');
 return {getItem:k=>m.get(k)??null,removeItem:k=>m.delete(k),setItem(k,v){if(k===key)updates.push(v);m.set(k,v)},updates,bits:()=>Number(m.get(key)||0)};
}
const summary='#mode=summary&grade=6&term=0',practice='#mode=practice&grade=6&term=0&unit=six-0';
const selection='#mode=exam&type=central&grade=0&term=0&year=1447&kind=past';
const author=tab(false),emit=ui(author,selection);emit('qr-print').onclick();
const emitted=byClass(emit('paper'),'qrTarget').map(x=>new URL(x.href).hash);
assert.ok(emitted.length>0);
const decoded=process.argv[2]?JSON.parse(readFileSync(process.argv[2])).map(x=>new URL(x.decoded).hash):[];
const qr=decoded.length?decoded.find(x=>emitted.includes(x)):emitted[0];
assert.ok(qr && /^#q=a[0-9a-z]+$/.test(qr));
assert.equal(author.bits(),0);
const nonlocal=tab();ui(nonlocal,qr,'https://review.invalid');assert.equal(nonlocal.bits(),0);
const stale=tab();ui(stale,'#q=stale');assert.equal(stale.bits(),0);
const directTraining=tab();ui(directTraining,practice);assert.equal(directTraining.bits(),0);
const deny=tab();deny.getItem=()=>{throw Error('refused')};assert.ok(ui(deny,selection)('count').textContent);
const a=tab(),b=tab(),c=tab(),d=tab();
ui(a,qr);ui(a,qr);ui(a,selection);
assert.equal(a.bits(),2);
ui(b,selection);ui(b,selection);ui(c,qr);ui(d,selection);ui(d,qr);
assert.equal(d.bits(),1);
const detail=tree(byClass(ui(a,summary)('insights'),'mini')[0]).find(x=>x.tagName==='DETAILS');
assert.equal(a.bits(),2);
detail.open=true;detail.ontoggle();detail.ontoggle();detail.open=false;detail.ontoggle();
assert.equal(a.bits(),6);
function exercise(t){
 const view=ui(t,practice)('study');
 const choices=tree(view).filter(x=>x.tagName==='FIELDSET').map(x=>tree(x).find(y=>y.type==='radio'));
 const check=tree(view).find(x=>x.textContent==='صحّح إجاباتي');
 return {pick:i=>{choices[i].checked=true;choices[i].onchange()},n:choices.length,submit:()=>check.onclick()}
}
const start=exercise(a);start.submit();assert.equal(a.bits(),6);start.pick(0);start.pick(0);start.submit();
assert.equal(a.bits(),14);
const resume=exercise(a);
for(let i=1;i<resume.n;i++)resume.pick(i);
resume.submit();assert.equal(a.bits(),30);exercise(a);
assert.deepEqual(a.updates,['2','6','14','30']);
const partial=exercise(b);partial.pick(0);partial.submit();
const group=[a,b,c,d],count=i=>group.filter(t=>t.bits()&i).length;
const totals={visits:count(3),ordinary:count(1),qrLandings:count(2),summaryOpened:count(4),trainingStarted:count(8),trainingFinished:count(16)};
assert.deepEqual(totals,{visits:4,ordinary:2,qrLandings:2,summaryOpened:1,trainingStarted:2,trainingFinished:1});
console.log(JSON.stringify({id:'G06',scope:'local QA only, synthetic DOM, tab-level first-touch, no network',totals,repeatSuppression:true,disabledByDefault:true,nonlocalDenied:true,invalidDestinationExcluded:true,sourceOfQr:decoded.length?'digital QR decoded by independent reader':'validated emitted QR target',limits:'A camera scan and a click use the same address. Tab counts never estimate unique people. No actual phone or public traffic.',definitionsAr:{visits:'عدد علامات التبويب التجريبية التي فتحت فهرسًا صالحًا. الدخول الأول يحدد المصدر مرة واحدة.',qrLandings:'فتح رابط دليل صالح. لا يثبت استخدام الكاميرا.',summaryOpened:'فتح تفاصيل ملخص أو سؤال المراجعة أو تسجيل المراجعة. إظهار القائمة وحده لا يكفي.',trainingStarted:'أول اختيار لإجابة بعد زيارة الفهرس.',trainingFinished:'تصحيح جميع الأسئلة بعد بدء التدريب. لا تُحسب استعادة نتيجة سابقة.'},fractions:{qrVisits:[count(2),count(3)],summaryVisits:[count(4),count(3)],startsPerVisit:[count(8),count(3)],completionsPerStart:[count(16),count(8)]}},null,2));
