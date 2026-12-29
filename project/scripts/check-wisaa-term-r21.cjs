const fs=require("fs"),vm=require("vm"),assert=require("assert/strict");
const js=fs.readFileSync(__dirname+'/../worker/private/review-center.html','utf8').split(';(()=>{\n const evidence19=').at(-1);
class El{children=[];selectedIndex=0;value='';dataset={};append(v){this.children.push(v)}add(v){this.append(v)}setAttribute(k,v){this[k]=v}replaceChildren(){this.children=[]}}
const els={},doc={getElementById:id=>els[id]??=new El(),createElement:()=>new El()},store=new Map();
vm.runInNewContext('const evidence19='+js.split('})();')[0],{document:doc,Option:El,localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},location:{hash:'#match18'}});
let report={};assert.equal(els.scope18.children.length,12);
for(let k of ['','risk','gap','edit','first','second','unknown']){
 els.filter18.value=k;let ids=new Set();
 for(let i=0;i<12;i++){els.scope18.selectedIndex=i;els.scope18.onchange();const cards=els.questions18.children;if(!k)assert.equal(cards.length,20);for(let c of cards){assert.match(c.children.find(x=>x.href).href,/^https:\/\/kotobisa.com\//);assert(!ids.has(c.dataset.item));ids.add(c.dataset.item)}}
 report[k||'total']=ids.size
}
assert.deepEqual(report,{total:240,risk:144,gap:21,edit:162,first:123,second:19,unknown:20});console.log(report)

function fields(){
 const box=els.questions18.children[0].children.find(el=>el.children.some(c=>c['aria-label']?.startsWith('فصل المدرسة')));
 return box.children.slice(-3);
}
els.scope18.selectedIndex=0;els.filter18.value='first';els.scope18.onchange();
const [select,source]=fields();
select.value='2';select.onchange();
assert.equal(store.size,0);
source.value='خطة المدرسة، الأسبوع الرابع';source.oninput();
assert.equal(store.size,1);
els.scope18.onchange();
assert.equal(fields()[0].value,'2');assert.equal(fields()[1].value,source.value);
const entry=fields()[1];entry.value='';entry.oninput();
assert.equal(store.size,0);
console.log('PASS school term requires evidence and survives switching, then clears');
