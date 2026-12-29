// No remote calls, browser or deployment. DOM emulation checks archive behavior,
// not physical printing or a human review. WISAA_AUDIT_DIR adds historic probes.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {renderArchive} from '../cloudflare/published81/wisaa/archive-page.mjs';
import {encodeQrMatrix,renderQrPngBytes,renderQrSvg} from '../cloudflare/published81/wisaa/doc-math-qr.mjs';
import {blank,ingest,archivePolicy,projectArchive,projectLearnerIndex} from './wisaa-archive-monitor.mjs';
const assets=new URL('../cloudflare/published81/wisaa/visual-assets/',import.meta.url);
const read=f=>readFileSync(new URL('wisaa-archive'+f+'.js',assets),'utf8');
const original=JSON.parse(read('-data').trim().slice('window.wisaaArchiveData='.length,-1));
const source=read(''),html=renderArchive('local');
const audit=process.env.WISAA_AUDIT_DIR,saveDir=process.env.WISAA_ARCHIVE_PROOFS;
const store=()=>{const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
const tree=a=>[a,...a.children.flatMap(tree)],text=a=>tree(a).map(x=>x.textContent).join('\n');
const byClass=(a,name)=>tree(a).filter(x=>x.className?.split(' ').includes(name));
function ui(addr='',resources=original.resources,storage=store(),origin='https://review.invalid'){
 const search=addr.startsWith('?')?addr.split('#')[0]:'';
 const hash=addr.includes('#')?addr.slice(addr.indexOf('#')):'';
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
 const loc={search,hash,origin,pathname:'/wisaa/archive',protocol:'https:'};
 let printed=0;
 const w={addEventListener(){},scrollTo(){},print(){printed++},wisaaArchiveData:{...original,resources},wisaaArchiveQr:encodeQrMatrix};
 const api=source.replace("(()=>{\n'use strict';","return (()=>{\n'use strict';").replace('restore()\n})();',`restore();return {qrChoices,distinctPapers,render,parallel,study,setMode,smart,view:()=>({mode,type,subject,matches,invalidLink,qrScope})}\n})();`);
 const lib=new Function('window','document','Option','location','sessionStorage',api)(w,doc,Option,loc,storage);
 return {...lib,f,printed:()=>printed,find(q){f('query').value=q;f('find').onclick();return lib.view()}};
}
const base={title:'اختبار رياضيات',grade:'6',year:'1446',term:1,type:'central',subject:'رياضيات',subjects:['رياضيات'],kind:'past',url:'https://almanahj.com/sa/id=17667',publisher:'مصدر تجريبي',id:'item1'};
test('A01 • no NAFES practice is relabelled as a past paper',()=>{
 const a=ui('#mode=exam&type=nafes&grade=0&term=0');
 assert.equal(a.view().matches.length,17);a.f('kind').value='past';a.f('kind').onchange();
 assert.equal(a.view().matches.length,0);
});
test('A02 • selected cycle resolves last year and offers older stock only after confirmation',()=>{
 const a=ui('',[base]);a.find('أبي مركزي سادس رياضيات العام الماضي');
 assert.equal(a.f('year').value,'1447');assert.equal(a.view().matches.length,0);
 const alternative=tree(a.f('list')).find(x=>x.textContent==='عرض ١٤٤٦');assert.ok(alternative);alternative.onclick();
 assert.equal(a.view().matches[0].year,'1446');
 a.f('cycle').value='1447';a.find('مركزي سادس رياضيات العام الماضي');assert.equal(a.f('year').value,'1446');
});
test('A03/A04 • no accidental approval or merging by title, recover queue from JSON snapshot',()=>{
 const s=blank(),other={...base,url:'https://almanahj.com/sa/id=17668',id:'item2'},index={resources:[base,other]};
 ingest(s,index);assert.deepEqual(s.candidates.map(x=>x.status),['duplicate','duplicate']);
 const restored=JSON.parse(JSON.stringify(s));assert.equal(ingest(restored,index).repeat,2);
 assert.equal(restored.cycles.length,2);assert.equal(restored.candidates.length,2);
 assert.equal(projectArchive(index,restored).resources.length,2);
});
test('A05/A07 • withdrawal of only distribution survives replay, withdrawal of reference removes all persisted aliases',()=>{
 const s=blank(),doc={...base,contentSha256:'a'.repeat(64),rights:{link:true,distribute:true},downloadUrl:'private-path'};
 const rows={resources:[doc]};ingest(s,rows);
 ingest(s,{resources:[{...doc,rights:{link:true,distribute:false}}]});
 assert.equal(s.changes.length,1);assert.deepEqual(s.candidates[0].denied,['distribution']);
 const alias={...doc,title:'اختبار الصف السادس رياضيات',url:'https://almanahj.com/sa/id=17668',id:'item2'};
 ingest(s,{resources:[doc,alias]});
 assert.ok(s.candidates.every(x=>x.denied.includes('distribution')));
 const limited=projectArchive(rows,s).resources[0];assert.equal(limited.rights,'link-only');assert.ok(!limited.downloadUrl);
 ingest(s,{resources:[{...doc,rights:{revoked:true}}]});ingest(s,{resources:[doc,alias]});
 assert.ok(s.candidates.every(r=>!r.url&&r.status==='rejected'));
 assert.equal(projectArchive({resources:[doc,alias]},s).resources.length,0);assert.ok(s.changes.length>=3);
});
test('A06 • quoted document header wins as a proposal, discrepancies stay held',()=>{
 const s=blank();
 ingest(s,[{title:'نماذج اختبار نافس',headerText:'اختبار تشخيصي الدراسات الإسلامية ثاني ابتدائي',url:'https://t.me/StudyPractice/25'}]);
 const r=s.candidates[0];assert.equal(r.status,'conflict');assert.equal(r.type,'diagnostic');assert.equal(r.proposal.type,'diagnostic');assert.equal(r.proposal.subject,'الدراسات الإسلامية');assert.equal(r.proposal.grade,'2');assert.equal(r.proposal.source,'header');
});
test('A08 • mismatched course names remain segregated in both directions',()=>{
 for(const [subject,title] of [['علوم','اختبار رياضيات'],['رياضيات','اختبار علوم']]){
  const index={resources:[{...base,subject,title}]},s=blank();ingest(s,index);assert.equal(s.candidates[0].status,'conflict');
  assert.equal(archivePolicy(index,s)[base.id],'conflict');assert.equal(ui('',projectArchive(index,s).resources).view().matches.length,0)
 }
});
test('Q01/Q02/Q03/Q06 • selected ten destinations, pagination, state reconstruction, missing/stale, role guard',()=>{
 const a=ui('#mode=exam&type=central&grade=0&term=0&year=1447&kind=past');
 const chosen=a.qrChoices().slice(0,10);assert.equal(chosen.length,10);
 const selected=chosen.flatMap(x=>x.ids);const visible=ui('#mode=exam&ids='+selected.join(','));
 visible.f('qr-print').onclick();assert.equal(visible.printed(),1);
 const pages=byClass(visible.f('paper'),'qrSheet'),links=byClass(visible.f('paper'),'qrTarget');
 assert.deepEqual(pages.map(p=>byClass(p,'qrCell').length),[9,1]);assert.equal(new Set(links.map(x=>x.href)).size,10);
 const addresses=[];
 if(saveDir)mkdirSync(saveDir,{recursive:true});
 for(const a of links){
  const link=new URL(a.href),qPart=link.search||link.hash,restored=ui(qPart),v=restored.view(),scope=chosen.find(x=>x.code===qPart.slice(3));
  assert.ok(scope);assert.equal(v.subject,scope.subject);assert.equal(v.type,scope.sample.type);
  assert.equal(restored.f('grade').value,scope.sample.grade);assert.equal(restored.f('term').value,String(scope.sample.term));
  assert.equal(restored.f('year').value,'1447');assert.equal(restored.f('grade').disabled,false);
  assert.deepEqual(v.matches.map(x=>x.id).sort(),scope.ids);
  assert.ok(v.matches.every(x=>x.kind==='past'&&!x.solutions&&!x.review));assert.ok(!v.invalidLink);
  assert.ok(ui(qPart,original.resources.filter(r=>r.id!==scope.ids[0])).view().invalidLink);
  assert.ok(ui(qPart,original.resources.map(r=>r.id===scope.ids[0]?{...r,grade:'12'}:r)).view().invalidLink);
  assert.ok(ui(qPart+'&type=all').view().invalidLink);
  const filename=scope.code+'.png';addresses.push({url:a.href,subject:v.subject,grade:scope.sample.grade,ids:scope.ids,filename});
  if(saveDir)writeFileSync(join(saveDir,filename),renderQrPngBytes(a.href,{modulePx:6}).bytes);
 }
 if(saveDir)writeFileSync(join(saveDir,'destinations.json'),JSON.stringify(addresses,null,2));
 const miss=ui();miss.find('مركزي علوم خامس ف٢');assert.equal(miss.view().matches.length,0);
 assert.ok(miss.f('qr-print').hidden);miss.f('qr-print').onclick();assert.equal(miss.printed(),0);
 const none=ui('',[{...base,private:true},{...base,kind:'key'},{...base,solutions:true}]);
 assert.equal(none.qrChoices().length,0);
 const over=ui('',[base],store(),'https://'+'x'.repeat(85)+'.invalid');over.f('qr-print').onclick();assert.equal(over.printed(),0);assert.equal(over.f('paper').children.length,0);
});
test('Q07 • reject oversized UTF-8 before generating PNG/SVG/QR, boundary 106 included',()=>{
 for(const render of [encodeQrMatrix,renderQrPngBytes,renderQrSvg]){
  assert.throws(()=>render('ي'.repeat(54)),RangeError);assert.throws(()=>render('x'.repeat(107)),RangeError);assert.doesNotThrow(()=>render('x'.repeat(106)));
 }
});
test('S01/S02 • external links, scope and supported national training',()=>{
 const a=ui();assert.equal(a.find('ملخص علوم خامس ف١').matches.length,1);assert.equal(a.find('ملخص رياضيات سادس ف٢').matches.length,0);
 assert.match(text(a.f('insights')),/لا تثبت تغطية/);
 assert.equal(a.find('نافس علوم ثالث ابتدائي ٢٠٢٦').matches.length,0);assert.match(text(a.f('list')),/القراءة والرياضيات فقط/);
 assert.ok(a.find('نافس علوم سادس ابتدائي ٢٠٢٦').matches.length>0);
});
test('S03/S04/S06 • distinct missed skills, separate parallel exercise, tab-only restoration',()=>{
 const missed=[];
 for(const wrong of [0,1]){
  const local=store(),hash='#mode=practice&grade=6&term=0&unit=six-0',a=ui(hash,original.resources,local);
  const node=a.f('study'),items=original.practice[0].items;
  const fields=tree(node).filter(x=>x.tagName==='FIELDSET');
  for(const [i,f] of fields.entries()){
   const index=(items[i].answer+(wrong===i?1:0))%items[i].options.length;
   const choice=tree(f).filter(x=>x.type==='radio')[index];choice.checked=true;choice.onchange()
  }
  tree(node).find(x=>x.textContent==='صحّح إجاباتي').onclick();
  const tip=tree(node).find(x=>x.textContent.startsWith('ابدأ بمراجعة'));assert.ok(tip.textContent.includes(items[wrong].skill));missed.push(tip.textContent);
  const follow=byClass(node,'parallel')[0];assert.ok(follow);tree(follow).find(x=>x.tagName==='BUTTON').onclick();
  assert.match(text(node),/٤ من ٥/);
  const open=ui(hash,original.resources,local).f('study');assert.match(text(open),/٤ من ٥/);
  assert.ok(tree(byClass(open,'parallel')[0]).filter(x=>x.tagName==='BUTTON').every(x=>x.disabled));
  assert.doesNotMatch(text(ui(hash).f('study')),/٤ من ٥/);
  for(const unit of original.practice)for(const q of unit.items){
   const [stem,options,key,why]=a.parallel.get(q.skill);assert.notEqual(stem,q.stem);assert.ok(options[key]&&why)
  }
 }
 assert.notEqual(missed[0],missed[1]);
});
test('S05/S07 • no prediction from mirrored papers, progress counts displayed cards only',()=>{
 const a=ui();assert.equal(a.distinctPapers([1,2,3].map(i=>({contentHash:'f'.repeat(64),url:'https://review.invalid/'+i}))).length,1);
 a.find('أهم المهارات المتوقعة');assert.match(text(a.f('notice')),/لا يمكن معرفة/);
 a.find('ملخص علوم خامس ف١');const first=byClass(a.f('insights'),'trackReview')[0];first.onclick();assert.match(text(a.f('insights')),/راجعت ١ من/);
 first.onclick();assert.match(text(a.f('insights')),/راجعت ٠ من/);
});
test('V01 • both semesters, grade and chemistry persist as explicit constraints even on no result',()=>{
 const a=ui();const v=a.find('أبي نهائي كيمياء ثاني ثانوي الترمين');
 assert.equal(v.type,'final');assert.equal(a.f('grade').value,'11');assert.equal(a.f('term').value,'12');
 assert.ok(a.f('query').value==='كيمياء'||v.subject==='كيمياء');
 assert.match(text(a.f('list')),/الفصل الأول/);assert.match(text(a.f('list')),/الفصل الثاني/);
 a.f('term').value='1';a.f('term').onchange();assert.equal(a.view().type,'final');assert.equal(a.f('grade').value,'11');
 a.find('نهائي كيمياء ثاني ثانوي ف١ وف٢');assert.equal(a.f('term').value,'12');
 a.find('أبي نهائي كيمياء ثاني ثانوي الترمين وف١');assert.equal(a.f('count').textContent,'عدّل الطلب أولًا')
});
if(audit)test('A01/A03/A04/Q07 • unmodified historic index, incoming queue, and long URI controls',()=>{
 const load=name=>JSON.parse(readFileSync(join(audit,name),'utf8')),i=load('inputs/Wisaa-Index-AR5.json'),q=load('inputs/Wisaa-Queue-AR5.json'),links=load('qr/in.json');
 const s=blank();ingest(s,i);ingest(s,q);const resumed=JSON.parse(JSON.stringify(s));
 assert.equal(ingest(resumed,i).new,0);assert.equal(ingest(resumed,q).new,0);assert.equal(resumed.candidates.length,433);
 assert.deepEqual(['pending','conflict','duplicate'].map(k=>resumed.candidates.filter(x=>x.status===k).length),[397,8,28]);
 const nafes=i.resources.filter(x=>x.type==='nafes');assert.equal(nafes.length,18);assert.equal(nafes.filter(x=>x.kind==='past').length,0);
 assert.equal(links.length,9);for(const item of links)assert.throws(()=>encodeQrMatrix(item.url),RangeError);
});
if(audit)test('V01 • execute all archived phrase probes with empty independent storage',()=>{
 const {query}=JSON.parse(readFileSync(join(audit,'data.json'),'utf8'));
 const results=query.map(({q})=>{
  const a=ui(),v=a.find(q),f=a.f;
  return {q,mode:v.mode,subject:v.subject,type:v.type,grade:f('grade').value,year:f('year').value,term:f('term').value,kind:f('kind').value,query:f('query').value,count:v.matches.length,notice:f('notice').textContent};
 });
 if(saveDir)writeFileSync(join(saveDir,'queries.json'),JSON.stringify(results,null,2));
 assert.equal(results.length,30);assert.equal(results[0].count,5);assert.equal(results[2].count,0);assert.equal(results[17].term,'12');assert.equal(results[24].grade,'0');assert.equal(results[13].grade,'0');
});
test('A05/A07 • no-title rights events, fresh approved projection cannot resurrect a withdrawn body',async()=>{
 const scratch=mkdtempSync(join(tmpdir(),'archive-r126-'));
 try{
  const s=blank(),state=join(scratch,'state.json'),file=join(scratch,'catalogue.js');
  ingest(s,original);
  const item=original.resources.find(r=>r.kind==='past'&&!r.review&&!r.solutions&&r.subject==='رياضيات'&&r.grade==='6'&&r.type==='central');
  assert.ok(item);assert.equal(ingest(s,[{url:item.url,rights:{distribution:false}}]).edited,1);
  assert.equal(ingest(s,[{url:item.url,rights:{distribution:false}}]).repeat,1);
  assert.ok(projectArchive(original,s).resources.find(x=>x.id===item.id));
  assert.equal(ingest(s,[{url:item.url,revoked:true}]).rejected,1);
  ingest(s,original);
  writeFileSync(state,JSON.stringify(s));const out=await projectLearnerIndex(state,file);
  assert.ok(out.before>out.after&&out.after>300);assert.match(out.sha256,/^[a-f0-9]{64}$/);
  const fresh=JSON.parse(readFileSync(file,'utf8').trim().slice('window.wisaaArchiveData='.length,-1));
  assert.ok(!fresh.resources.some(x=>x.id===item.id||x.url===item.url));
  assert.ok(fresh.resources.every(x=>x.rights==='link-only'&&!x.headerText&&x.kind!=='key'));
  await assert.rejects(projectLearnerIndex(state,file),{code:'EEXIST'});
  const u=ui('#mode=exam&ids='+item.id,fresh.resources);assert.ok(u.view().invalidLink);assert.equal(u.printed(),0)
 }finally{rmSync(scratch,{recursive:true,force:true})}
});

test('QR rights • invalidate only affected scopes, persist a missing title withdrawal across republish',()=>{
 const scopes=ui().qrChoices().filter(x=>x.ids.length);
 const a=scopes[0],r=original.resources.find(x=>x.id===a.ids[0]);
 const b=scopes.find(x=>x.ids.every(id=>!a.ids.includes(id)));
 assert.ok(b);
 for(const denial of [{status:'withdrawn'},{status:'revoked'},{permissions:{reference:false}},
    {rights:{link:'denied'}},{rights:{blocked:true}},{private:true},{ownerId:'synthetic'}]){
  const blocked=original.resources.map(x=>x.id===r.id?{...x,...denial}:x);
  assert.ok(ui('#q='+a.code,blocked).view().invalidLink);
  assert.ok(!ui('#q='+b.code,blocked).view().invalidLink);
  const state=blank(),approved={resources:[r]};
  ingest(state,approved);assert.equal(projectArchive(approved,state).resources.length,1);
  ingest(state,[{url:r.url,...denial}]);ingest(state,approved);
  assert.equal(projectArchive(approved,state).resources.length,0);
 }
});
test('A07 • key stays in the editorial queue but cannot be projected via a prior label',()=>{
 const s=blank(),approved={resources:[base]};
 ingest(s,approved);assert.equal(projectArchive(approved,s).resources.length,1);
 ingest(s,{resources:[{...base,kind:'key'}]});ingest(s,approved);
 assert.equal(s.candidates[0].answerKeyOnly,true);
 assert.equal(projectArchive(approved,s).resources.length,0);
});
