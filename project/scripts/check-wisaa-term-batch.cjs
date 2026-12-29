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
// Independent negative cases against the real inline review handler. All inputs synthetic.
els.toEco18.onclick();
const {lesson18:lesson,period18:period,proof18:proof,applyEco18:apply,export18:save}=els;
const run=()=>{lesson.value=lesson.children[1].value;period.value='2';proof.value='خطة مدرسية تجريبية للأسبوع التاسع';proof.oninput();apply.onclick();save.onclick();assert.equal(download.approved,false)};
save.onclick();
const candidates=download.rows.filter(r=>r.reference.crosscheck23?.lesson===lesson.children[1].value);
assert.equal(candidates.length,2);
const card=els.questions18.children.find(el=>el.dataset.item===candidates[0].id);
const mark=card.children.find(el=>el['aria-label']?.startsWith('قرار السؤال'));
mark.value='conflict';mark.onchange();
const [key]=store.keys(),expected=store.get(key);
run();
const protectedItem=()=>download.rows.find(r=>r.id===candidates[0].id);
assert.equal(protectedItem().schoolTerm,null,'conflicting observation was assigned a term');
assert.equal(store.get(key),expected);assert.equal(protectedItem().observation.status,'conflict');
assert.equal(download.rows.filter(r=>r.schoolTerm).length,1);
els.undoEco18.onclick();mark.value='';mark.onchange();
assert.equal(store.size,0);
mark.value='compare';mark.onchange();run();
assert.equal(protectedItem().schoolTerm,null,'incomplete page edit was assigned a term');
els.undoEco18.onclick();mark.value='';mark.onchange();
// Another tab writes an observation after the selection was rendered.
store.set(key,JSON.stringify({status:'missing',page:''}));
run();
assert.equal(protectedItem().schoolTerm,null,'a newer decision was ignored');
assert.equal(download.rows.filter(r=>r.schoolTerm).length,1);
els.undoEco18.onclick();store.delete(key);
run();
assert.equal(download.rows.filter(r=>r.schoolTerm).length,2);
assert.equal(download.rows.length,240);
console.log('PASS: existing conflict, pending comparison, more recent stored decision, mixed and all-available batch, undo, non-approval, CSP, worker digest');
