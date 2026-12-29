const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict"),crypto=require('node:crypto');
const src=fs.readFileSync(__dirname+'/../worker/private/review-center.html','utf8');
const hash=(s,mode)=>crypto.createHash('sha256').update(s).digest(mode);
assert(src.includes("script-src 'sha256-"+hash(src.split('<script>')[1].split('</script>')[0],'base64')+"'"));
assert(fs.readFileSync(__dirname+'/../worker/forms-private-v28.js','utf8').includes(hash(src,'hex')));
const js=src.split(';(()=>{\n const evidence19=').at(-1);
class El{
 children=[];selectedIndex=0;value='';dataset={};
 constructor(text,value=''){this.textContent=text;this.value=value}
 append(v){this.children.push(v)}
 add(v){this.append(v)}
 setAttribute(k,v){this[k]=v}
 replaceChildren(){this.children=[]}
 click(){}
}
const els={},doc={getElementById:id=>els[id]??=new El(),createElement:()=>new El()},store=new Map();
let fail=false,download;
const storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>{if(fail)throw Error('quota');store.set(k,v)},removeItem:k=>store.delete(k)};
vm.runInNewContext('const evidence19='+js.split('})();')[0],{document:doc,Option:El,crypto,localStorage:storage,location:{hash:'#match18'},Blob:class {constructor(data){download=JSON.parse(data[0])}},URL:{createObjectURL:()=>''},setTimeout(){}});
const {toEco18:go,eco18:panel,lesson18:lesson,period18:period,proof18:proof,applyEco18:apply,undoEco18:undo,export18:save}=els;
assert.equal(panel.hidden,true);
go.onclick();
assert.equal(panel.hidden,false);assert.equal(els.questions18.children.length,20);
assert.equal(lesson.children.length,13);
period.value='1';proof.value='خطة الأسبوع الرابع';proof.oninput();
assert.equal(apply.disabled,true);apply.onclick();assert.equal(store.size,0);
lesson.value=lesson.children[1].value;lesson.onchange();
proof.value='١';proof.oninput();apply.onclick();assert.equal(store.size,0);
proof.value='خطة الأسبوع الرابع';proof.oninput();assert.equal(apply.disabled,false);
fail=true;apply.onclick();assert.equal(store.size,0);assert.equal(undo.disabled,true);
fail=false;apply.onclick();assert.equal(store.size,2);
const keys=[...store.keys()];
assert(keys.every(k=>k.includes('ws-s3-business-final-s1-')&&k.includes(':school21:')));
save.onclick();
assert.equal(download.approved,false);assert.equal(download.revision,'r26');
assert.equal(download.rows.length,240);
const affected=download.rows.filter(r=>r.schoolTerm);
assert.equal(affected.length,2);
assert(affected.every(r=>r.reference.crosscheck23.lesson===lesson.value&&r.schoolTerm.term==='1'&&r.reference.distribution.candidate===null&&!r.reference.distribution.approved&&!r.observation));
period.value='2';apply.onclick();assert.equal(store.size,2);
assert([...store.values()].every(s=>JSON.parse(s).term==='1'));
const newer=JSON.stringify({term:'2',source:'خطة جديدة للمدرسة'});
store.set(keys[0],newer);
undo.onclick();assert.equal(store.size,1);assert.equal(store.get(keys[0]),newer);
save.onclick();assert.equal(download.rows.find(r=>r.schoolTerm).schoolTerm.term,'2');
apply.onclick();assert.equal(store.size,2);assert.equal(store.get(keys[0]),newer);
const card=els.questions18.children.find(c=>keys[1].includes(c.dataset.item+':'));
const ref=card.children.find(el=>el.children.some(c=>c['aria-label']?.startsWith('فصل المدرسة'))).children.at(-2);
ref.value='تعديل لاحق يدوي';ref.oninput();
els.scope18.selectedIndex=0;els.scope18.onchange();assert.equal(panel.hidden,true);
go.onclick();undo.onclick();assert.equal(store.size,2);
assert.equal(JSON.parse(store.get(keys[1])).source,'تعديل لاحق يدوي');
assert.equal(store.get(keys[0]),newer);
console.log('PASS 12 lessons / 20 economics items, single explicit lesson, no overwrite, quota, local-only, changed after batch, scope switch, undo, export, CSP and worker checksum');

const aligned=download.rows.map(r=>r.reference.pacing26).filter(Boolean);
assert.equal(aligned.length,162);
for(const [a,n] of Object.entries({'different-term':105,'same-term-unconfirmed':37,unknown:20}))assert.equal(aligned.filter(r=>r.alignment===a&&!r.approved).length,n);
