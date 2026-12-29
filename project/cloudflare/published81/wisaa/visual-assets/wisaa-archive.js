(()=>{
'use strict';
if(!Array.isArray(window.wisaaArchiveData?.resources)||!Array.isArray(window.wisaaArchiveData?.practice)){
 const msg=document.createElement('p');msg.setAttribute('role','alert');
 msg.textContent='تعذّر تحديث الفهرس. تحقّق من الاتصال ثم أعد المحاولة للتأكد من صلاحية المصادر.';
 const again=document.createElement('button');again.type='button';again.textContent='إعادة المحاولة';again.onclick=()=>location.reload();
 document.querySelector('main').replaceChildren(msg,again);return;
}
const {resources,practice}=window.wisaaArchiveData;
// Privacy-preserving zero-PII deduplicated growth funnel (G06).
// Stores ONLY a 5-bit mask per tab (no student IDs, titles, answers, URLs, timestamps, or fingerprints).
// One count per milestone per tab, strictly separating direct visits, QR landings, summary opens, starts, and completions.
function localMilestone(event){
 try{
  const key='wisaa.qa.index.v1';
  if(typeof sessionStorage!=='undefined'&&sessionStorage.getItem(key+'.enabled')==='0')return;
  const raw=typeof sessionStorage!=='undefined'?sessionStorage.getItem(key):null;
  if(raw!==null&&!/^(?:[1-9]|1[0-9]|2[0-9]|3[01])$/.test(raw))return;
  const before=Number(raw)||0,entry=before&3;
  if(entry===3)return;
  const flag={direct:1,qr:2,summary:4,start:8,complete:16}[event];
  if(!flag||(flag<4?entry:!entry)||before&flag||(flag===16&&!(before&8)))return;
  if(typeof sessionStorage!=='undefined')sessionStorage.setItem(key,String(before|flag));
  if(isLiveBrowser){
   const payload=JSON.stringify({milestone:event});
   if(typeof navigator!=='undefined'&&typeof navigator.sendBeacon==='function'){
    try{navigator.sendBeacon('/api/wisaa/growth/milestone',new Blob([payload],{type:'application/json'}));return}catch{}
   }
   fetch('/api/wisaa/growth/milestone',{method:'POST',keepalive:true,credentials:'same-origin',headers:{'Content-Type':'application/json'},body:payload}).catch(()=>{});
  }
 }catch{} // Storage unavailable or denied. Never block reading or exercises.
}
// Editorial links only. Neither a successful crawl nor a direct URL grants
// distribution rights. The queue is never imported as learner material.
// Check the catalogue again even when it arrived without the editorial projection.
// A link-only source may remain listed if the publisher forbids copying.
const stopStates=['revoked','withdrawn','blocked','denied','rejected','conflict','pending','pending_review','expired','unknown','unverified','suspended','false','0'];
const stopped=value=>value===false||value===0||(typeof value==='string'&&stopStates.includes(value.trim().toLowerCase()));
const denies=(source,fields)=>[source,source.rights,source.permissions].some(part=>
 stopped(part)||stopped(part?.status)||!!part?.revoked||!!part?.blocked||
 !!part?.withdrawn||fields.some(key=>part&&Object.hasOwn(part,key)&&(part[key]==null||stopped(part[key]))));
const isLiveBrowser=typeof fetch==='function'&&typeof document.addEventListener==='function'&&/^https?:$/.test(location.protocol);
let rightsState=(isLiveBrowser&&!window.wisaaArchiveRights)?'loading':'ready';
let liveRestrictions=[];
function normalizeRestrictions(payload){
 if(!payload||typeof payload!=='object')return [];
 const list=[];
 const raw=payload.restrictions??payload.items??[];
 if(Array.isArray(raw))for(const item of raw)if(item&&typeof item==='object')list.push(item);
 else if(raw&&typeof raw==='object')for(const [k,v] of Object.entries(raw))list.push({id:k,urlHash:k,...(v&&typeof v==='object'?v:{})});
 if(Array.isArray(payload.revokedIds))for(const id of payload.revokedIds)list.push({id:String(id),revoked:true,denied:['link','copy','distribution','automation']});
 return list;
}
function resourceRestrictions(r){
 const denied=new Set();let reason='';
 const cleanUrl=String(r?.url||'').split('#')[0];
 for(const item of liveRestrictions){
  const hit=(item.id&&r.id&&item.id===r.id)||(item.urlHash&&r.urlHash&&item.urlHash===r.urlHash)||(item.contentHash&&r.contentHash&&item.contentHash===r.contentHash)||(item.url&&cleanUrl&&String(item.url).split('#')[0]===cleanUrl);
  if(!hit)continue;
  if(item.revoked===true||stopped(item.status))for(const k of ['link','copy','distribution','automation'])denied.add(k);
  for(const k of (Array.isArray(item.denied)?item.denied:[]))denied.add(String(k));
  if(item.reason&&!reason)reason=String(item.reason);
 }
 return {denied,reason};
}
let data=[];
function rebuildData(){
 data=[];
 if(rightsState!=='ready')return;
 for(const raw of resources){
  if(!raw||raw.kind==='key'||raw.private||raw.ownerId||denies(raw,['link','reference','linkAllowed','canLink'])||raw.review==='conflict')continue;
  const {denied,reason}=resourceRestrictions(raw);
  if(denied.has('link')||denied.has('reference')||denied.has('view')||denied.has('attribution'))continue;
  const partDist=denied.has('distribution')||denied.has('copy');
  const partAuto=denied.has('automation')||denied.has('ai')||denied.has('retrieve');
  if(!partDist&&!partAuto){data.push(raw);continue;}
  const copy=Object.assign({},raw);
  if(partDist){copy.rights='attribution-only';copy.distributionRevoked=true;if(reason)copy.rightsNotice=reason;}
  if(partAuto)copy.noAutomation=true;
  data.push(copy);
 }
}
if(window.wisaaArchiveRights)liveRestrictions=normalizeRestrictions(window.wisaaArchiveRights);
rebuildData();

const $=id=>document.getElementById(id), n=x=>String(x).replace(/[0-9]/g,c=>'٠١٢٣٤٥٦٧٨٩'[c]);
function el(tag,parent,text,cls){const a=document.createElement(tag);if(text!=null)a.textContent=text;if(cls)a.className=cls;if(parent)parent.append(a);return a}
function button(parent,name,fn,selected){const a=el('button',parent,name);a.type='button';a.onclick=fn;if(selected!=null)a.setAttribute('aria-pressed',String(selected));return a}
function link(parent,name,url,cls){const a=el('a',parent,name,cls);if(/^https:\/\//.test(url)||(location.protocol==='http:'&&url.startsWith(location.origin+'/wisaa/'))){a.target='_blank';a.rel='noopener noreferrer';a.href=url}else if(url.startsWith('#')||/^\/wisaa\/model\/ws-[a-z0-9-]+$/.test(url))a.href=url;return a}
const grades=['كل الصفوف','الأول الابتدائي','الثاني الابتدائي','الثالث الابتدائي','الرابع الابتدائي','الخامس الابتدائي','السادس الابتدائي','الأول المتوسط','الثاني المتوسط','الثالث المتوسط','الأول الثانوي','الثاني الثانوي','الثالث الثانوي'];
const terms=['كل الفصول','الفصل الأول','الفصل الثاني','الفصل الثالث (سابقًا)'];
const types={central:'مركزية',nafes:'نافس',diagnostic:'تشخيصية',periodic:'فترية',final:'نهائية',all:'كل الاختبارات'};
const kinds={all:'الكل',past:'أعوام سابقة',practice:'تدريب ومحاكاة',checked:'عُوينت الترويسة',unmarked:'إخفاء المصادر الموسومة بحلول'};
const area={'رياضيات':'math','علوم':'science','قراءة':'reading','لغتي':'reading','اللغة الإنجليزية':'english'};
const unique=x=>[...new Set(x)];
const yr=r=>r.year?n(r.year)+'هـ':r.editionCE?n(r.editionCE)+'م':'العام غير مثبت';
const yearId=r=>r.year||String(r.editionCE||'unknown');
const yearValues=unique([...data.map(yearId),'1445','1446','1447']).sort().reverse();
const home=['http:','https:'].includes(location.protocol)?location.origin+'/wisaa':'https://wisaa.upgrade-nafes.top/wisaa';
function course(g,s){if(!g||(g==='12'&&s==='أحياء')||s==='إدارة الأعمال والقانون')return '';const c=courses.find(row=>row.grade===g&&row.subject===s);const id=c?.key.split('-')[1]||area[s];if(!c&&!(g==='6'&&area[s]))return '';if(!id)return '';if(c?.key.includes('-business-'))return '';const grade=+g<=6?'p'+g:+g<=9?'m'+(+g-6):'s'+(+g-9);const base=['http:','https:'].includes(location.protocol)?location.origin+'/wisaa':home;return base+'/browse/grade/'+grade+'/'+id}
function fill(name,values){for(const [id,label] of Object.entries(values))$(name).add(new Option(label,id))}
fill('grade',grades);fill('term',terms);$('term').add(new Option('الأول والثاني','12'));fill('year',{all:'كل الأعوام',...Object.fromEntries(yearValues.map(x=>[x,x==='unknown'?'غير محدد':n(x)+(x.startsWith('20')?'م':'هـ')]))});fill('kind',kinds);
let prevSubject='',mode='exam',type='central',subject='',picked=false,selection=new Set(),matches=[],active=0;
const sessions=new Map();
const variants=new Map((window.wisaaArchiveData.skillModels||[]).map(x=>[x.key,x]));
const focusSets=new Map((window.wisaaArchiveData.focused||[]).map(s=>[s.key,s]));
const cats={exam:'تجميعات',courses:'مقرّراتي',summary:'ملخصات',practice:'تدرّب ٦'};
const fields=['grade','term','year','kind','query'];
const txt=v=>String(v).toLowerCase().replace(/[۰-۹]/g,c=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[أإآ]/g,'ا').replace(/[\u064b-\u065fـ]/g,'').replace(/ة/g,'ه').replace(/مبادي(?= |$)/g,'مبادئ').replace(/الرياضيات/g,'رياضيات').replace(/العلوم/g,'علوم');
const label=r=>r.historical?'أرشيف خطة سابقة':r.kind==='past'?(r.checked?'سابق • عُوينت الترويسة':'سابق بحسب الناشر'):r.kind==='summary'?'ملخص خارجي':r.kind==='key'?'نسخة إجابة':r.publisher.startsWith('هيئة تقويم')?'تدريب الهيئة':'تدريب';
const meta=r=>[grades[r.grade],r.term?terms[r.term]:'دون فصل محدد',yr(r)].join('  ·  ');
function setDefaults(g='6',t='1'){subject='';picked=false;$('grade').value=g;$('term').value=t;$('kind').value='all';$('year').value='all';$('query').value=''}
const ARCHIVE_QUERY_KEY='wisaa.archive.query.v1';
function saveArchiveQueryState(){
 try{
  if(typeof sessionStorage==='undefined')return;
  const q=String($('query')?.value||'').trim().slice(0,100);
  if(!q||picked||qrScope){sessionStorage.removeItem(ARCHIVE_QUERY_KEY);return}
  sessionStorage.setItem(ARCHIVE_QUERY_KEY,JSON.stringify({q,mode,type,grade:$('grade').value,term:$('term').value}));
 }catch{}
}
function restoreArchiveQueryState(){
 try{
  if(typeof sessionStorage==='undefined')return;
  const raw=sessionStorage.getItem(ARCHIVE_QUERY_KEY);
  if(!raw)return;
  const saved=JSON.parse(raw);
  if(saved&&typeof saved.q==='string'&&saved.q.trim()&&saved.mode===mode&&saved.grade===$('grade').value&&saved.term===$('term').value){
   $('query').value=saved.q.slice(0,100);
  }
 }catch{}
}
function setMode(m){
 if(mode===m)return;
 qrScope=null;
 const g=$('grade').value,t=$('term').value,k=$('kind').value;
 if(m==='courses'){goCourse(g,t,subject);return}
 const keep=mode==='exam'||mode==='summary';
 mode=m;window.scrollTo(0,0);picked=false;subject='';$('query').value='';saveArchiveQueryState();
 if(m==='practice'){render();return}
 if(!keep){$('year').value='all';type='all'}
 if(m==='summary'&&k!=='unmarked')$('kind').value='all';
 render();syncView()
}
function chooseType(t){
 qrScope=null;
 type=t;subject='';picked=false;
 if(t==='nafes')$('term').value='0';
 render();syncView()
}
// Only address public, link-only catalogue entries. An address is never a
// credential. Restricted documents need a separately authorized server route.
let qrScope=null;
const eligibleForQr=r=>(!r.review||r.review==='duplicate')&&!r.unconfirmed&&!r.solutions&&!r.historical&&!r.private&&!r.ownerId&&
  ['past','practice','summary'].includes(r.kind)&&!/(?:نموذج إجابة|مفتاح الإجابة|مع الحل|مع إجابات|مع الإجابات)/.test(r.title);
function qrVersion(value){
 // Public version fingerprint, not a security token. Collisions are refused.
 let a=2166136261,b=5381;
 for(const c of value){const code=c.codePointAt(0);a=Math.imul(a^code,16777619);b=Math.imul(b,33)^code}
 return 'a'+[a,b].map(x=>(x>>>0).toString(36).padStart(7,'0')).join('')
}
function qrCatalog(){
 const groups=new Map(),versions=new Map();
 for(const r of data.filter(eligibleForQr))for(const s of r.subjects){
  const key=JSON.stringify([r.type,r.grade,r.term,yearId(r),r.kind,s]);
  if(!groups.has(key))groups.set(key,{sample:r,subject:s,rows:[]});
  groups.get(key).rows.push(r)
 }
 const add=(key,group,rows)=>{
  const ids=rows.map(r=>r.id).sort();
  const snapshot=rows.map(r=>JSON.stringify([r.id,r.url,r.title,r.publisher,r.rights,r.checked,r.period,r.note])).sort();
  const code=qrVersion(JSON.stringify([key,snapshot]));
  const scope={...group,rows,ids,code};
  versions.set(code,versions.has(code)?null:scope);
  return scope
 };
 for(const [key,g] of groups){
  g.all=add(key,g,g.rows);
  if(g.rows.length>1)g.singles=g.rows.map(r=>add(key,{sample:r,subject:g.subject},[r]));
 }
 return {groups,versions}
}
function qrChoices(){
 const matchIds=new Set(matches.map(r=>r.id)),cards=[];
 const {groups,versions}=qrCatalog();
 for(const g of groups.values()){
  if(subject&&subject!==g.subject)continue;
  const parts=g.all.ids.every(id=>matchIds.has(id))?[g.all]:(g.singles||[]).filter(s=>matchIds.has(s.ids[0]));
  for(const part of parts)if(versions.get(part.code))cards.push(part)
 }
 return cards
}
function restoreQr(p){
 if([...p].length!==1)return unavailable();
 const scope=qrCatalog().versions.get(p.get('q'));
 if(!scope)return unavailable('ربما سُحب حق الإحالة لهذا المصدر أو تغيّر تصنيفه في هذه النسخة. أوقفنا الطباعة والفتح حتى تختار من جديد.');
 const r=scope.sample;
 mode=r.type==='summary'?'summary':'exam';type=mode==='summary'?'all':r.type;
 $('grade').value=r.grade;$('term').value=String(r.term||0);$('year').value=yearId(r);
 $('kind').value=mode==='summary'?'all':r.kind;
 subject=scope.subject;selection.clear();picked=false;qrScope=scope;
 render();
 if(matches.length!==scope.ids.length||matches.some(r=>!scope.ids.includes(r.id)))return unavailable();
 localMilestone('qr');
 $('notice').textContent='وجهة الدليل · '+n(scope.ids.length)+' من المصادر. يمكنك تعديل المرشحات لبدء بحث جديد.'
}
function drawCode(a,url,matrix){
 const svg=name=>document.createElementNS('http://www.w3.org/2000/svg',name);
 const image=svg('svg'),bg=svg('rect'),path=svg('path'),{size,modules}=matrix;
 image.setAttribute('aria-hidden','true');image.setAttribute('viewBox','0 0 '+(size+8)+' '+(size+8));
 image.setAttribute('shape-rendering','crispEdges');
 bg.setAttribute('width',String(size+8));bg.setAttribute('height',String(size+8));bg.setAttribute('fill','#fff');
 let d='';
 for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(modules[y*size+x])d+='M'+(x+4)+' '+(y+4)+'h1v1h-1z';
 path.setAttribute('d',d);path.setAttribute('fill','#000');image.append(bg,path);a.append(image);
 el('span',a,'افتح في وِساع ↗','qrOpen')
}
function printQr(){
 if(rightsState!=='ready'){
  $('notice').textContent='تعذّر التحقق من سجل الحقوق؛ أُوقفت طباعة رموز QR حمايةً لحقوق المصادر.';return false
 }
 const cards=qrChoices();
 if(!cards.length||!['https:','http:'].includes(location.protocol)||typeof window.wisaaArchiveQr!=='function'){
  $('notice').textContent='لا توجد وجهة صالحة للترميز هنا. تحقّق من إتاحة الدليل على الموقع وجرّب من جديد.';return false
 }
 const pages=Math.ceil(cards.length/9);
 try{
  for(let k=0;k<pages;k++){
   const a=page(mode==='summary'?'دليل الملخصات':'دليل تجميعات الاختبارات','امسح الرمز أو اضغط عليه لفتح مصادر المادة في وِساع.',k+1,pages);
   a.className+=' qrSheet';
   const grid=el('div',a,null,'qrGrid');
   for(const card of cards.slice(9*k,9*k+9)){
    // Single ?q=<code> target URL (no redundant #q=<code>) so QR fits under 106B v6-M ceiling on 60+ char origins (H2-DOC-04).
    const url=location.origin+'/wisaa/archive?q='+card.code;
    const code=window.wisaaArchiveQr(url);
    const c=el('div',grid,null,'qrCell'),r=card.sample;
    const head=el('div',c,null,'qrHead');
    const markChar=(card.subject||'و').trim().replace(/^ال/,'').charAt(0)||'و';
    const markEl=el('span',head,markChar,'mark');
    markEl.setAttribute('data-bw-contrast','1');
    if(markEl.style){markEl.style.border='1.5px solid #000';markEl.style.color='#000';markEl.style.background='#fff'}
    el('b',head,card.subject);
    el('small',c,grades[r.grade]+' · '+(r.term?terms[r.term]:'دون فصل محدّد'));
    el('small',c,(types[r.type]||'ملخص')+' · '+(r.kind==='past'?'سابق • ':r.kind==='practice'?'تدريب • ':'')+yr(r));
    const a=link(c,'',url,'qrTarget');
    a.setAttribute('aria-label','فتح '+card.subject+' · '+meta(r));drawCode(a,url,code)
   }
   const footer=el('div',a,null,'bar footer');el('span',footer,'إحالات للناشرين · لا يشمل مفاتيح الإجابة أو المواد المعلّقة.');
   el('span',footer,'وِساع  /  المراجعة')
  }
 }catch{
  $('paper').replaceChildren();
  $('notice').textContent='تعذّر إنشاء الرموز كاملة. لم نطبع رابطًا مبتورًا. جرّب دليل الروابط النصية.';return false
 }
 return true
}

let invalidLink=false;
function unavailable(reasonText){
 invalidLink=true;selection.clear();picked=false;matches=[];scope=[];subject='';
 for(const name of ['paper','list','insights','tabs','study','subjects'])$(name).replaceChildren();
 $('share').disabled=$('print').disabled=true;
 $('study').hidden=false;$('browse').hidden=true;
 const info=el('section',$('study'),null,'tips');info.setAttribute('role','alert');
 el('h2',info,'تعذّر استرجاع الاختيار');
 el('p',info,reasonText||'ربما تغيّر تصنيف مصدر أو سُحب من هذه النسخة. أوقفنا الطباعة حتى تختار من جديد.');
 button(info,'العودة إلى المكتبة',()=>{if(location.search||location.hash){if(typeof history!=='undefined'&&history.replaceState)history.replaceState(null,'',location.pathname);location.hash='';restore()}else restore()});
}
function renderRightsOutage(){
 matches=[];scope=[];selection.clear();
 for(const name of ['paper','list','insights','subjects'])$(name)?.replaceChildren();
 if($('share'))$('share').disabled=true;
 if($('print'))$('print').disabled=true;
 if($('qr-print'))$('qr-print').hidden=true;
 $('browse').hidden=false;$('study').hidden=true;
 const box=el('section',$('list'),null,'tips rights-outage-banner');
 box.setAttribute('role','alert');
 if(rightsState==='loading'){
  el('h2',box,'جارٍ التحقق من سجل حقوق النشر والإحالات…');
  el('p',box,'لا يُعرض أي مصدر خارجي قبل التحقق من صلاحية إذنه الحالية من الخادم.');
  return;
 }
 el('h2',box,'توقّف الفهرس مؤقتًا — تعذّر التحقق من سجل الحقوق');
 el('p',box,'لم نتمكّن من التحقق من قائمة الإحالات الموقوفة أو المسحوبة على الخادم؛ أُوقف عرض الروابط والطباعة ورموز QR حمايةً لحقوق المصادر.');
 button(box,'إعادة التحقق من الحقوق الآن',()=>fetchLiveRights());
}
function restore(){
 if(rightsState!=='ready'){
  const p0=new URLSearchParams((location.hash||'').slice(1));
  if(p0.get('mode')!=='practice'&&p0.get('mode')!=='courses'){renderRightsOutage();return}
 }
 invalidLink=false;qrScope=null;
 const sp=new URLSearchParams(location.search||'');
 const p=new URLSearchParams((location.hash||'').slice(1));setDefaults();
 if(sp.has('q')||p.has('q')){
  if(sp.has('q')&&p.has('q')&&sp.get('q')!==p.get('q'))return unavailable();
  if(p.has('q')&&[...p].length!==1)return unavailable();
  if(sp.has('q')&&[...sp.keys()].some(k=>k!=='q'))return unavailable();
  return restoreQr(sp.has('q')?sp:p);
 }
 localMilestone('direct');
 mode=Object.hasOwn(cats,p.get('mode'))?p.get('mode'):'exam';type=Object.hasOwn(types,p.get('type'))?p.get('type'):'central';
 if((location.hash||'').length>12500||[...p.keys()].some(k=>![...fields,'subject','ids','type','mode','unit'].includes(k))||
  [...fields,'subject','ids','type','mode','unit'].some(k=>p.getAll(k).length>1)||
  (p.has('mode')&&p.get('mode')!==mode)||(p.has('type')&&p.get('type')!==type))return unavailable();
 for(const f of fields)if(p.has(f)){
  const value=p.get(f);if(value.length>100||(f!=='query'&&![...$(f).options].some(o=>o.value===value)))return unavailable();
  $(f).value=value;
 }
 const resolvePracticeIdx=raw=>{
   const norm=txt(raw||'');
   if(!norm)return -1;
   if(/رياضيات/.test(norm))return practice.findIndex(x=>/رياضيات/.test(txt(x.subject)));
   if(/علوم/.test(norm))return practice.findIndex(x=>/علوم/.test(txt(x.subject)));
   if(/لغت|قراء/.test(norm))return practice.findIndex(x=>/قراء|لغت/.test(txt(x.subject)));
   return practice.findIndex(x=>txt(x.subject)===norm);
 };
 if(p.has('unit')){
   // Accept only a published exercise identifier in its own grade and term (optional subject filter on six-0..2).
   const allowedUnitKeys=p.has('subject')?5:4;
   if(mode!=='practice'||!p.has('grade')||!p.has('term')||[...p.keys()].length!==allowedUnitKeys)return unavailable();
   const key=p.get('unit'),g=p.get('grade'),t=p.get('term');
   const general=practice.findIndex((_,i)=>key==='six-'+i);
   if(general>=0){
     if(g!=='6'||t!=='0')return unavailable();
     if(p.has('subject')){
       const bySubj=resolvePracticeIdx(p.get('subject'));
       if(bySubj<0)return unavailable();
       active=bySubj;
     }else{
       active=general;
     }
     selection.clear();picked=false;subject='';render();return}
   if(p.has('subject'))return unavailable();
   if(t==='0'){
     const generalGuide=extraUnits().find(x=>x.grade===g&&x.key===key&&x.term===null);
     if(!generalGuide)return unavailable();
     selection.clear();picked=false;render({training:generalGuide});return
   }
   if(!['1','2'].includes(t))return unavailable();
   const inScope=courses.some(c=>c.key===key&&c.grade===g&&String(c.term)===t);
   const specific=variants.get(key);
   if(specific){
    if(specific.grade!==g||String(specific.term)!==t)return unavailable();
    selection.clear();picked=false;subject=specific.subject;render({training:specific});return
   }
   const training=inScope?focusSets.get(key):[...(window.wisaaArchiveData.extensionSets||[]),...(window.wisaaArchiveData.guides||[])].find(c=>c.key===key&&c.grade===g&&(!c.term||String(c.term)===t));
   if(!training)return unavailable();
   selection.clear();picked=false;render({training});return;
 }
 if(mode==='practice'&&p.has('subject')&&!p.has('ids')){
   const rawSubj=p.get('subject')||'',g=$('grade').value||'6';
   const pIdx=resolvePracticeIdx(rawSubj);
   if(g==='6'||g==='0'){
     if(pIdx<0)return unavailable();
     $('grade').value='6';$('term').value='0';
     active=pIdx;subject='';selection.clear();picked=false;render();return;
   }
   const subjNorm=txt(rawSubj);
   const matchCourse=courses.find(c=>c.grade===g&&focusSets.has(c.key)&&(txt(c.subject)===subjNorm||(/لغت|قراء/.test(subjNorm)&&/لغت|قراء/.test(txt(c.subject)))));
   if(matchCourse){
     subject='';selection.clear();picked=false;render({training:focusSets.get(matchCourse.key)});return;
   }
   if(pIdx>=0){
     $('grade').value='6';$('term').value='0';
     active=pIdx;subject='';selection.clear();picked=false;render();return;
   }
   return unavailable();
 }
 subject=p.get('subject')||'';
 // Older course links used a shared group name. Resolve by grade and term only.
 if(mode==='courses'&&$('term').value==='12')return unavailable();
 if(mode==='courses'&&subject==='إدارة الأعمال والقانون'){
   const legacy=courses.find(c=>c.key===$('grade').value+'-business-'+$('term').value);
   if(!legacy)return unavailable();
   subject=legacy.subject;
 }
 const ids=p.has('ids')?p.get('ids').split(','):[];
 selection=new Set(data.filter(r=>ids.includes(r.id)&&(mode==='summary')===(r.type==='summary')).map(r=>r.id));
 if(ids.length!==selection.size||ids.length&&(!['summary','exam'].includes(mode)||subject))return unavailable();
 picked=!!selection.size;
 if(subject){
  const valid=mode==='courses'?courses.some(c=>c.subject===subject&&c.grade===$('grade').value&&String(c.term)===$('term').value):
   filter().some(r=>r.subjects.includes(subject))||mode==='summary'&&reviewItems().some(c=>c.subject===subject)||mode==='summary'&&['0','6'].includes($('grade').value)&&$('term').value==='0'&&practice.some(c=>c.subject===subject);
  if(!valid)return unavailable()
 }
 if(!p.has('query')&&!picked&&!qrScope)restoreArchiveQueryState();
 render()
 if(location.hash==='#mode=exam&type=all&grade=0&term=0'){
 try{
  const raw=sessionStorage.getItem('wisaa.archive.once');
  sessionStorage.removeItem('wisaa.archive.once');
  if(raw){history.replaceState(null,'',location.pathname);$('query').value=raw;smart({key:'Enter'})}
 }catch{}
}
}
function filter(){
 const [g,t,y,k,q]=fields.map(f=>$(f).value);
 const tokens=txt(q.trim()).split(/\s+/);
 return data.filter(r=>{
  if(qrScope&&!qrScope.ids.includes(r.id))return false;
  if((mode==='summary')!==(r.type==='summary'))return false;
  if(k==='unmarked'&&(r.solutions||r.kind==='key'))return false;
  if(picked)return selection.has(r.id);
  const hay=txt([r.title,r.subject,...r.subjects,r.publisher,meta(r),types[r.type],label(r),...(r.tags||[]),r.subjects.some(x=>['قراءة','لغتي'].includes(x))?'لغتي قراءة عربي':'',r.subject==='اللغة الإنجليزية'?'انجليزي english':'',r.grade,r.term?'ف'+r.term:'',r.url.includes('t.me/')?'تيليجرام تلجرام telegram':''].join(' '));
  return (mode==='summary'||type==='all'||r.type===type)&&(g==='0'||r.grade===g)&&(t==='0'||(t==='12'?[1,2].includes(r.term)&&!r.historical:String(r.term)===t))&&(y==='all'||y===yearId(r))&&(k==='all'||k===r.kind||(k==='unmarked'&&!r.solutions)||(k==='checked'&&r.checked))&&tokens.every(v=>hay.includes(v))
 });
}
function card(r,parent){
 const c=el('article',parent),row=el('div',c,null,'bar');
 el('span',row,label(r)+(r.review?' • للمراجعة':''),'tag '+r.kind);
 const pick=button(row,selection.has(r.id)?'✓ مختار':'+ اختر',()=>{if(selection.has(r.id))selection.delete(r.id);else selection.add(r.id);if(picked){render();syncView()}else{pick.textContent=selection.has(r.id)?'✓ مختار':'+ اختر';pick.setAttribute('aria-pressed',selection.has(r.id));count()}},selection.has(r.id));pick.setAttribute('aria-label','اختيار '+r.title);
 el('div',c,r.subjects.join(' • ')+(types[r.type]?'  /  '+types[r.type]:''),'eyebrow');
 el('h3',c,r.title);el('small',c,meta(r));
 if(r.unconfirmed)el('small',c,'تعذّر التحقق من فتح المادة. جرّب رابط الناشر أو اختر موردًا آخر.','solved');
 if(r.solutions)el('small',c,'قد يتضمّن المصدر إجابات. جرّب الحل أولًا.','solved');
 if(r.track)el('small',c,r.track+' فقط • لا يشمل المسار العام','solved');
 if(r.historical)el('small',c,'هذه الورقة من خطة سابقة.','solved');
 if(r.distributionRevoked)el('small',c,'إحالة فقط — سُحب حق التوزيع والنسخ'+(r.rightsNotice?' · '+r.rightsNotice:''),'solved');
 if(r.review==='topic-review')el('small',c,'يختلف اسم الموضوع عن اسم المادة المفهرسة. راجع عنوان الورقة أولًا.','solved');
 const details=el('details',c);el('summary',details,r.publisher);el('p',details,r.note);if(r.review&&r.review!=='source'&&r.review!=='topic-review')el('p',details,r.review==='conflict'?'يلزم التحقق من اختلاف البيانات قبل الاعتماد.':'يوجد وصف مشابه. لا يُستنتج أنه نموذج مستقل.');
 {const u=el('input',details);u.type='text';u.value=r.url;u.dir='ltr';u.readOnly=true;u.setAttribute('aria-label','عنوان المصدر');u.onclick=()=>u.select()}if(r.proofPage)link(details,'صفحة الناشر ↗',r.proofPage);if(r.proof)link(details,'معاينة الترويسة ↗',r.proof);
 const foot=el('div',c,null,'actions');link(foot,'فتح المصدر ↗',r.url,'open');if(location.protocol==='file:'&&courses.some(x=>x.grade===r.grade&&x.subject===r.subject&&x.term===r.term))button(foot,'مراجعة المادة',()=>goCourse(r.grade,String(r.term),r.subject));
 else if(location.protocol!=='file:'&&course(r.grade,r.subject))link(foot,'المادة في وِساع',course(r.grade,r.subject))
}
function sixthPractice(){
 if(mode!=='summary'||picked||!['0','6'].includes($('grade').value)||$('year').value!=='all'||$('term').value!=='0')return [];
 return practice.filter(p=>(!subject||subject===p.subject)&&txt(p.subject+' '+p.summary+' '+p.items.map(q=>q.skill).join(' ')).includes(txt($('query').value.trim())))
}
function count(){
 const pastCount=matches.filter(r=>r.kind==='past').length;
 $('count').textContent=matches.length
  ? n(matches.length)+' مصدرًا'+(picked?' مختارًا':'')+' • '+n(pastCount)+' من الأعوام السابقة'
  : '٠ نماذج مطابقة'+(picked?' في مختاراتك':'')+' • لا مصادر من الأعوام السابقة';
 if(mode==='summary'){
  const quick=sixthPractice();
  $('count').textContent='مراجعات وِساع · '+n(reviewItems().filter(x=>!subject||subject===x.subject).length)+(quick.length?'  /  تدريبات قصيرة · '+n(quick.length):'')+'  /  روابط خارجية · '+n(matches.length)
 }
 if($('resultsHeading'))$('resultsHeading').textContent=mode==='summary'?'نتائج الملخصات':'نتائج التجميعات';
 if($('filtersSummary')){
  const parts=[types[type]||'الكل'];
  if($('grade').value!=='0')parts.push(grades[$('grade').value]);
  if(subject)parts.push(subject);
  $('filtersSummary').textContent='تصفية النتائج والبحث · '+parts.join(' · ');
 }
 const size=data.filter(r=>selection.has(r.id)&&(r.type==='summary')===(mode==='summary')).length;
 $('pick').textContent=picked?'عودة إلى النتائج':'مختاراتي ('+n(size)+')';$('pick').disabled=!size&&!picked;$('pick').setAttribute('aria-pressed',picked)
}
function distinctPapers(rows){
 const papers=new Map();
 for(const r of rows){
   if(r.noAutomation||denies(r,['automation','automatedUse','ai','retrieve'])||r.review==='conflict')continue;
   const id=r.contentHash||r.paperId||r.url.split('#')[0];
   if(!papers.has(id))papers.set(id,r)
 }
 return [...papers.values()]
}
function skills(){
 const groups=new Map();
 for(const r of distinctPapers(matches.filter(v=>v.grade==='6'&&v.skills&&v.url.startsWith('https://media.etec.gov.sa/')))){
  for(const s of r.skills){if(subject&&s.subject!==subject)continue;
   if(!groups.has(s.skill))groups.set(s.skill,new Map());
   groups.get(s.skill).set(r.url,{q:s.question,title:r.title.includes('(أ)')?'أ':'ب'});
  }
 }
 const repeat=[...groups].filter(([,m])=>m.size>1);if(!repeat.length)return;
 const a=el('section',$('insights'),null,'tips');el('h2',a,'ماذا أراجع للسادس؟');
 el('p',a,'ظهرت هذه المهارات في نموذجَي التهيئة أ وب لعام ٢٠٢٦. هذا تكرار في عيّنة تدريبية واحدة، ولا يحدّد أسئلة الاختبار المقبل.');
 const box=el('div',a,null,'row');for(const [s,m] of repeat){const part=el('div',box,null,'skill');el('b',part,s);for(const [url,v] of m)link(part,v.title+' • س'+n(v.q),url)}
 button(a,'جرّب تدريبًا قصيرًا',()=>{active=Math.max(0,practice.findIndex(p=>p.subject===subject));setMode('practice')})
}
function render({training=null}={}){
 const focus=document.activeElement;
 const tabs=$('tabs');tabs.replaceChildren();for(const [k,v] of Object.entries(cats)){
  const caption=k==='practice'&&mode==='practice'&&training?'تدريبي':v;
  button(tabs,caption,()=>setMode(k),mode===k);
 }
 $('study').hidden=mode!=='practice';$('browse').hidden=mode==='practice';$('notice').replaceChildren();$('copy').hidden=true;$('copy').value='';$('paper').replaceChildren();
 if(mode==='courses'){$('study').hidden=false;$('browse').hidden=true;cards();return} if(mode==='practice'){study(training);return} $('study').replaceChildren();
 const exam=mode==='exam';
 $('lead').textContent=exam?'مكتبة وِساع  /  النماذج':'مكتبة وِساع  /  المراجعة';
 $('title').textContent=exam?'تجميعات الاختبارات':'ملخصات الطالب';
 document.title=$('title').textContent+' | وِساع';
 $('hint').textContent=exam?'اختر صفّك ومادتك، أو اكتب «مركزي سادس ف١» واضغط إدخال.':'راجع الفكرة أولًا، ثم اختبر فهمك.';
 $('types').hidden=!exam||picked;$('kindLabel').hidden=false;
 for(const option of $('kind').options)option.hidden=!exam&&!['unmarked','all'].includes(option.value);
 if(!exam&&$('kind').value!=='unmarked')$('kind').value='all';
 $('types').replaceChildren();for(const [k,v] of Object.entries(types))button($('types'),v,()=>chooseType(k),type===k);
 for(const f of [...fields,'find','cycle'])if($(f))$(f).disabled=picked;
 const pool=filter(),subs=unique(pool.flatMap(r=>r.subjects));
 if(!exam&&!picked)for(const x of reviewItems())if(!subs.includes(x.subject))subs.push(x.subject);
 if(!exam&&!picked&&['0','6'].includes($('grade').value)&&$('year').value==='all'&&$('term').value==='0'){
  for(const item of practice)if(!subs.includes(item.subject)&&txt(item.subject+' '+item.summary+' '+item.items.map(q=>q.skill).join(' ')).includes(txt($('query').value.trim())))subs.push(item.subject);
 }
 if(subject&&!subs.includes(subject)&&!picked)subs.unshift(subject);
 matches=pool.filter(r=>!subject||r.subjects.includes(subject));
 $('subjects').replaceChildren();$('subjects').hidden=picked||!subs.length;
 for(const s of ['',...subs])button($('subjects'),s||'جميع المواد',()=>{qrScope=null;subject=s;render();syncView()},subject===s);
 const chips=$('subjects'),selected=chips.querySelector('[aria-pressed=true]');
 if(subs.length>3){
  const more=el('select',chips,null,'subjectList');
  more.setAttribute('aria-label','اختيار المادة');
  for(const opt of ['',...subs])more.add(new Option(opt||'جميع المواد · '+n(subs.length),opt));
  more.value=subject;
  more.onchange=()=>{qrScope=null;subject=more.value;render();syncView();$('subjects').querySelector('.subjectList')?.focus?.({preventScroll:true})}
 }
 if(selected&&chips.scrollWidth>chips.clientWidth&&selected.getBoundingClientRect){
  const outer=chips.getBoundingClientRect(),inner=selected.getBoundingClientRect();
  chips.scrollLeft+=inner.left<outer.left?inner.left-outer.left:inner.right>outer.right?inner.right-outer.right:0
 }
 count();$('list').replaceChildren();$('insights').replaceChildren();
 if(!exam&&!picked&&['0','6'].includes($('grade').value)&&$('year').value==='all'&&$('term').value==='0'){
  const parts=sixthPractice();
  if(parts.length){el('h2',$('insights'),'دقائق للمراجعة • السادس الابتدائي');const row=el('div',$('insights'),null,'grid');
  for(const p of parts){const c=el('article',row,null,'mini');el('h3',c,p.subject+' • '+({'علوم':'المغناطيسية','قراءة':'المشكلة والحل','رياضيات':'الوسيط'})[p.subject]);el('p',c,p.summary);const more=el('details',c);el('summary',more,'ملخّص المهارات الخمس');more.ontoggle=()=>{if(more.open)localMilestone('summary')};for(const q of p.items){el('strong',more,q.skill);el('p',more,q.tip)}
  button(c,'طباعة الملخص',()=>{active=practice.indexOf(p);printAs('notes')});button(c,'تدرّب على المادة',()=>{active=practice.indexOf(p);setMode('practice')})}}
 }
 if(exam&&type==='nafes')skills();if(exam)bridge(true);else showReviews();
 if(!matches.length&&!$('insights').querySelector('.grid')&&!$('insights').querySelector('.studyDeck')){const a=el('section',$('list'),null,'tips');el('h2',a,'لا توجد روابط تطابق هذا الاختيار');if(!suggestLesson(a))el('p',a,'جرّب فصلًا آخر أو وسّع نطاق البحث.');
 if(!picked&&$('year').value!=='all'){
  const requested=$('year').value;$('year').value='all';
  const alternatives=unique(filter().filter(x=>!subject||x.subjects.includes(subject)).map(yearId)).filter(x=>x!=='unknown'&&x!==requested&&x.startsWith(requested.slice(0,2))).sort().reverse();
  $('year').value=requested;
  if(alternatives.length){
   el('p',a,'لا توجد إحالة مطابقة لعام '+n(requested)+'. هذه أعوام أخرى متاحة للاختيار.');
   for(const value of alternatives)button(a,'عرض '+n(value),()=>{$('year').value=value;render();syncView()})
  }
 }
 if(exam&&type==='nafes'&&$('grade').value==='3'&&txt($('query').value).includes('علوم')&&['all','2026'].includes($('year').value)){
   el('p',a,'في نموذج التهيئة المتاح لعام ٢٠٢٦ للثالث الابتدائي مجالا القراءة والرياضيات فقط.');
   button(a,'علوم الصف الثالث المدرسية',()=>{setDefaults('3','0');type='all';$('query').value='علوم';render();syncView()});
 }
 if(!picked&&$('grade').value!=='0'){
   const reqG=Number($('grade').value);
   const sameGradeAnyType=data.filter(r=>(r.type==='summary')===(mode==='summary')&&r.grade===reqG);
   if(type!=='all'&&sameGradeAnyType.length){
     el('p',a,'تتوفر '+n(sameGradeAnyType.length)+' مصادر مدرسية أو تدريبية لـ '+grades[String(reqG)]+' خارج هذا التصنيف (دون خلطها بالاختبارات السابقة).');
     button(a,'عرض مصادر '+grades[String(reqG)]+' المتاحة',()=>{type='all';$('year').value='all';$('kind').value='all';render();syncView()});
   } else {
     const availGrades=unique(data.filter(r=>(r.type==='summary')===(mode==='summary')&&(type==='all'||r.type===type)).map(r=>r.grade)).filter(g=>g>0&&g!==reqG).sort((x,y)=>Math.abs(x-reqG)-Math.abs(y-reqG));
     if(availGrades.length){
       const nearG=availGrades[0];
       el('p',a,'أقرب صف متاح ضمن هذا المسار: '+grades[String(nearG)]+'.');
       button(a,'الانتقال إلى '+grades[String(nearG)],()=>{$('grade').value=String(nearG);$('year').value='all';render();syncView()});
     }
   }
 }
 button(a,'عرض كل المصادر في هذا القسم',clear)}
 if(!picked&&$('term').value==='12'){
  for(const term of [1,2]){
   const rows=matches.filter(x=>x.term===term);
   if(!rows.length&&!exam)continue;
   el('h2',$('list'),terms[term]+' · '+n(rows.length)+' من المصادر');
   const grid=el('div',$('list'),null,'grid');for(const r of rows)card(r,grid)
  }
 }else{const grid=el('div',$('list'),null,'grid');for(const r of matches)card(r,grid)}
 for(const id of ['print','share']){
  $(id).disabled=!matches.length;
  $(id).hidden=!matches.length
 }
 if($('qr-print')){
   const enabled=['https:','http:'].includes(location.protocol)&&matches.some(eligibleForQr);
   $('qr-print').hidden=!enabled;$('qr-print').disabled=!enabled;
   $('qr-print').title='دليل للروابط المتاحة فقط، دون مفاتيح أو مواد معلّقة';
 }
 $('print').textContent=exam?'حفظ PDF':'دليل الروابط PDF';
 $('share').textContent=exam?'مشاركة':'مشاركة الروابط';
 $('pick').hidden=!matches.length&&!selection.size&&!picked;
 if(!qrScope&&!invalidLink)localMilestone('direct');
 if(focus&&focus.tagName==='BUTTON'&&!focus.isConnected){const btn=[...document.querySelectorAll('button')].find(b=>b.textContent===focus.textContent);if(btn)btn.focus({preventScroll:true})}
}
function clear(){qrScope=null;setDefaults('0','0');type='all';saveArchiveQueryState();render();syncView()}
for(const f of ['grade','term','kind','year'])$(f).onchange=()=>{qrScope=null;saveArchiveQueryState();render();syncView()};
$('query').onkeydown=smart;$('query').oninput=()=>{qrScope=null;saveArchiveQueryState();render();syncView()};
if($('find'))$('find').onclick=()=>smart({key:'Enter'});
$('reset').onclick=clear;
$('pick').onclick=()=>{qrScope=null;if(!picked)prevSubject=subject;picked=!picked;subject=picked?'':prevSubject;render();syncView()};
$('share').onclick=async()=>{
 // Share result identifiers, never free text or hidden filter state.
 if (!matches.length || invalidLink) return;
 const p=new URLSearchParams({mode});
 if(picked||$('query').value.trim()){
   p.set('ids',matches.map(r=>r.id).join(','));
 }else{
   p.set('type',type);p.set('subject',subject);
   for(const f of fields)if(f!=='query')p.set(f,$(f).value)
 }
 const value=location.protocol==='https:'||location.protocol==='http:'?location.origin+location.pathname+'#'+p:'تجميعات وِساع\n'+matches.map(r=>r.title+' • '+meta(r)+'\n'+r.url).join('\n\n');
 try{if(navigator.share&&value.length<3500){await navigator.share({text:value});return}
 await navigator.clipboard.writeText(value);$('notice').textContent='نُسخت '+(location.protocol==='file:'?'روابط المصادر':'وصلة الاختيار')+' للمشاركة.'}
 catch(e){if(e.name==='AbortError')return;$('copy').value=value;$('copy').hidden=false;$('copy').select();$('notice').textContent='انسخ النص المحدد للمشاركة.'}
};
// Short, original parallel checks with distinct IDs and distractor-specific feedback.
// A reassessment answer never changes the first attempt score.
const parallel=new Map([
 ['الوسيط',['ما وسيط الأعداد ١١، ٢، ٩، ٣، ٨؟',['٣','٨','٩'],1,'ترتيبها ٢، ٣، ٨، ٩، ١١. العدد الثالث هو ٨.','s03-par-median',['٣ هي القيمة الثانية بعد الترتيب لا الوسطى.','أحسنت! الترتيب ٢، ٣، ٨، ٩، ١١ والوسيط ٨.','٩ هي القيمة الرابعة بعد الترتيب وليست الثالثة الوسطى.']]],
 ['حجم المجسمات',['صندوق أبعاده الداخلية ٣ سم و٥ سم و٢ سم. كم سنتيمترًا مكعبًا يسع؟',['١٠','١٥','٣٠'],2,'نضرب الأبعاد الثلاثة. حاصل ٣ × ٥ × ٢ يساوي ٣٠ سم³.','s03-par-volume',['١٠ ناتج جمع الأبعاد (٣+٥+٢) وليس ضربها.','١٥ هي مساحة القاعدة فقط (٣×٥) دون الارتفاع ٢.','أحسنت! ٣ × ٥ × ٢ = ٣٠ سم³.']]],
 ['الاحتمال',['في كيس ثلاث كرات خضراء وواحدة حمراء متماثلة الحجم. ما احتمال سحب الحمراء عشوائيًا؟',['ربع','ثلث','نصف'],0,'من أربع كرات هناك كرة حمراء واحدة.','s03-par-prob',['أحسنت! كرة حمراء من ٤ كرات = ربع (١/٤).','الثلث يقسم الحمراء على الخضراء فقط بدل المجموع الكلي ٤.','النصف يتطلب تساوي الحمراء والخضراء.']]],
 ['النسبة المئوية',['كم يساوي ٢٥٪ من ٣٦؟',['١٢','٩','٢٥'],1,'٢٥٪ تساوي ربع الكمية، و٣٦ ÷ ٤ = ٩.','s03-par-pct',['١٢ تمثّل ثلث ٣٦ (٣٣٪) وليس الربع (٢٥٪).','أحسنت! ٢٥٪ = ربع ٣٦ = ٩.','٢٥ هو رقم النسبة نفسه ولم يُحسب من ٣٦.']]],
 ['القيمة المنزلية',['ما قيمة الرقم ٦ في ٤٦٢١؟',['٦','٦٠','٦٠٠'],2,'يقع رقم ٦ في منزلة المئات، فيمثّل ست مئات.','s03-par-place',['٦ هي منزلة الآحاد، بينما يسبق ٦ رقمان.','٦٠ هي منزلة العشرات، بينما يقع ٦ في المئات.','أحسنت! ٦ في منزلة المئات = ٦٠٠.']]],
 ['تصنيف الكائنات الحية',['أيها حيوان فقاري؟',['سمكة','دودة أرض','فراشة'],0,'للسمكة عمود فقري، بخلاف الدودة والفراشة.','s03-par-cells',['أحسنت! للسمكة عمود فقري فهي فقاري.','دودة الأرض لافقاري بلا عمود فقري.','الفراشة حشرة لافقارية لها هيكل خارجي لا عمود فقري.']]],
 ['المغناطيسية',['قُرّب قطبان شماليان لمغناطيسين. ماذا يحدث بينهما؟',['تجاذب','تنافر','ذوبان'],1,'يتنافر القطبان المتماثلان.','s03-par-magnet',['التجاذب يحدث بين القطبين المختلفين (شمالي وجنوبي).','أحسنت! الأقطاب المتشابهة تتنافر.','المغناطيسية قوة دفع أو جذب ولا تسبّب ذوبانًا.']]],
 ['الوراثة',['أي صفة عند الإنسان تُورث؟',['إتقان السباحة','قراءة الخط','لون العينين الطبيعي'],2,'يتأثر لون العينين بالجينات، أما القراءة والسباحة فمهارتان مكتسبتان.','s03-par-heredity',['السباحة مهارة مكتسبة بالتدريب.','قراءة الخط مهارة مكتسبة بالتعلّم.','أحسنت! لون العينين الطبيعي صفة وراثية.']]],
 ['الجهاز الهضمي',['في أي عضو يحدث معظم امتصاص المغذّيات المهضومة؟',['الأمعاء الدقيقة','الفم','المريء'],0,'يزيد السطح الداخلي للأمعاء الدقيقة مساحة امتصاص المغذّيات.','s03-par-digest',['أحسنت! الخملات في الأمعاء الدقيقة تمتص معظم المغذيات.','الفم للتقطيع وبداية الهضم لا لامتصاص المغذيات.','المريء ممر ينقل الطعام للمعدة فقط.']]],
 ['تفسير نتائج تجربة',['نمت نبتة ٤ سم ونبتة أخرى ٧ سم في أسبوع. ما الاستنتاج الذي تدعمه القراءات وحدها؟',['الضوء هو السبب','نمت الثانية ٣ سم أكثر','التربة هي السبب'],1,'فرق الزيادة ٧ − ٤ = ٣ سم. القراءات وحدها لا تحدّد السبب.','s03-par-exp',['لم تُختبر إضاءة مختلفة في المعطيات، فلا نجزم بالسبب.','أحسنت! الفارق المقاس فقط هو ٧ − ٤ = ٣ سم.','لم تُذكر بيانات عن التربة فلا يصح الجزم بها.']]],
 ['استخراج معلومة صريحة',['«اجتمع الفريق بعد العصر في الحديقة». أين كان الاجتماع؟',['في الحديقة','في المكتبة','في الملعب'],0,'ورد المكان صراحة في عبارة «في الحديقة».','s03-par-explicit',['أحسنت! ورد المكان صراحة: في الحديقة.','المكتبة غير مذكورة في الجملة.','الملعب غير مذكور في الجملة.']]],
 ['فهم المفردة في السياق',['«روت لينا النبتةَ بالماء». ماذا تعني روت هنا؟',['قصّت','سقت','قطفت'],1,'ذكر الماء والنبتة يدلان على السقي.','s03-par-vocab',['القصّ لا يكون بالماء.','أحسنت! السياق (النبتة + الماء) يثبت أن روت تعني سقت.','القطف يعني الجني ولا يناسبه الماء.']]],
 ['استنتاج الغرض',['«أغلق الصنبور بعد الاستخدام كي نحافظ على الماء». ما غرض النص؟',['الإخبار بموعد','وصف لون الماء','الحث على الترشيد'],2,'الأمر بالإغلاق وذِكر سببه يدلان على الحث على حفظ الماء.','s03-par-purpose',['لا يوجد موعد في الجملة.','لم تصف الجملة لون الماء.','أحسنت! الأمر مع السبب يهدفان للحث على الترشيد.']]],
 ['تحديد الفكرة الرئيسة',['«قرأ سالم قصة، واستعار كتابًا، واشترك في نادٍ للقراءة». ما الفكرة الجامعة؟',['اهتمام سالم بالقراءة','استعارة كتاب واحد','موعد النادي'],0,'يجمع الاهتمام بالقراءة كل الأفعال، والاستعارة وحدها تفصيل.','s03-par-main',['أحسنت! هذه الفكرة الجامعة لكل الجمل.','الاستعارة تفصيل واحد فقط من الأفعال الثلاثة.','لم يُذكر موعد النادي أصلًا.']]],
 ['تقويم الدليل',['قال الفريق إن عدد زوار المعرض زاد هذا الأسبوع. ما أقوى دليل؟',['رأي زائر','سجل العدد في أسبوعين متتاليين','صورة المدخل'],1,'تحتاج المقارنة إلى أعداد موثقة للفترتين بالطريقة نفسها.','s03-par-evidence',['رأي زائر واحد انطباع شخصي لا يثبت زيادة عددية.','أحسنت! سجل العدد لأسبوعين متتاليين دليل رقمي قابل للمقارنة.','صورة واحدة للمدخل لا تقيس إجمالي الأسبوعين.']]]
]);
function nextQuestion(parent,skill,current,save,primaryItemId=''){
 const item=parallel.get(skill);if(!item)return;
 const [stem,options,key,why,parId,parFb]=item;
 const parallelId=parId||('par-'+qrVersion(skill+stem));
 const section=el('section',parent,null,'parallel');
 section.setAttribute('data-parallel-id',parallelId);
 section.setAttribute('data-primary-id',primaryItemId||'');
 el('b',section,'تحقّق مرة أخرى بسؤال موازٍ مختلف · خارج الدرجة الأولى');
 el('small',section,'سؤال موازٍ مستقل للتثبيت · لا يُغيّر نتيجة المحاولة الأولى');
 el('p',section,stem);
 const answers=el('div',section,null,'row'),response=el('p',section,null,'distractor-fb');
 response.setAttribute('role','status');
 const buttons=options.map((name,index)=>button(answers,name,()=>mark(index,true)));
 function mark(index,changed){
  buttons.forEach((b,i)=>{b.disabled=true;b.setAttribute('aria-pressed',String(i===index))});
  const detail=Array.isArray(parFb)&&parFb[index]?parFb[index]:((index===key?'صحيح. ':'راجع الإجابة. ')+why);
  response.textContent=detail+' (تبقى نتيجة المحاولة الأولى محفوظة ومنفصلة.)';
  if(changed){
   const rec={skill,index,primaryItemId,parallelId,correct:index===key,feedback:detail,at:Date.now()};
   current.followups=current.followups||{};
   current.followups[skill]=rec;
   current.followup=rec;
   save();
  }
 }
 const savedRec=(current.followups&&current.followups[skill])||(current.followup?.skill===skill?current.followup:null);
 if(savedRec&&options[savedRec.index])mark(savedRec.index,false)
}
const PROGRESS_KEY='wisaa.summary.progress.v1';
function safeStore(){try{if(typeof localStorage!=='undefined'){localStorage.getItem(PROGRESS_KEY);return localStorage}}catch{}try{return sessionStorage}catch{return null}}
function readProgress(){
 const st=safeStore();if(!st)return {activities:[],lastPosition:null,share:null};
 try{const v=JSON.parse(st.getItem(PROGRESS_KEY)||'null');return v&&typeof v==='object'?{activities:Array.isArray(v.activities)?v.activities:[],lastPosition:v.lastPosition||null,share:v.share||null}:{activities:[],lastPosition:null,share:null}}catch{return {activities:[],lastPosition:null,share:null}}
}
function writeProgress(state){const st=safeStore();if(!st)return;try{st.setItem(PROGRESS_KEY,JSON.stringify(state))}catch{}}
function recordActivityCompletion(entry){
 const state=readProgress();
 const filtered=state.activities.filter(a=>a.key!==entry.key);
 filtered.push(entry);
 state.activities=filtered.slice(-20);
 state.lastPosition={key:entry.key,title:entry.title,subject:entry.subject,hash:entry.hash,at:entry.at};
 writeProgress(state);
 renderResumeBar();
}
function renderResumeBar(){
 const host=$('resumeBar');if(!host)return;
 const state=readProgress();
 if(!state.activities.length&&!state.lastPosition){host.hidden=true;host.replaceChildren();return}
 host.hidden=false;host.replaceChildren();
 const bar=el('section',host,null,'resume-banner');
 const info=el('div',bar);
 el('strong',info,'استئناف التعلّم · أتممت '+n(state.activities.length)+' '+(state.activities.length===1?'نشاط':'أنشطة'));
 if(state.lastPosition)el('p',info,'آخر موضع: '+state.lastPosition.title);
 const acts=el('div',bar,null,'row');
 if(state.lastPosition)button(acts,'استأنف من آخر موضع',()=>{
  if(state.lastPosition.hash){location.hash=state.lastPosition.hash;restore()}
 });
 const sharePanel=el('div',host,null,'share-progress-box');sharePanel.hidden=true;
 const drawShare=()=>{
  const cur=readProgress();sharePanel.replaceChildren();
  el('strong',sharePanel,'مشاركة ملخص التقدم مع ولي الأمر (اختيارية وآمنة)');
  el('p',sharePanel,'تعرض المشاركة ملخص تقدمك فقط (عدد الأنشطة والمهارات قيد المراجعة)، دون بيانات زملاء أو مفاتيح إجابة، ويمكنك إلغاؤها في أي لحظة.');
  if(cur.share&&!cur.share.revoked){
   el('p',sharePanel,'رمز المتابعة النشط: '+cur.share.code+' · الأنشطة المشمولة: '+n(cur.activities.length));
   button(sharePanel,'إلغاء إذن ولي الأمر فورًا',async()=>{
    if(isLiveBrowser&&cur.share.linkId){
     let ok=false;
     try{const rr=await fetch('/api/wisaa/family/progress-share/'+encodeURIComponent(cur.share.linkId)+'/revoke',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}'});ok=rr.ok||rr.status===404||rr.status===410}catch{}
     if(!ok){el('p',sharePanel,'تعذّر تأكيد إلغاء الإذن على الخادم الآن. أعد المحاولة قبل مغادرة الصفحة.','solved');return}
    }
    cur.share={...cur.share,revoked:true,revokedAt:Date.now()};writeProgress(cur);drawShare();
   });
  }else{
   if(cur.share?.revoked)el('p',sharePanel,'أُلغي الإذن السابق؛ لن يعرض الرابط القديم أي تقدم بعد الآن.');
   button(sharePanel,'إنشاء رابط مشاركة تقدم لولي الأمر',async()=>{
    const snapshot={activities:cur.activities.map(a=>({key:a.key,title:a.title,pct:a.pct,at:a.at})),reviewSkills:unique(cur.activities.flatMap(a=>a.missedSkills||[])),lastPosition:cur.lastPosition};
    let created=null;
    if(isLiveBrowser){try{const r=await fetch('/api/wisaa/family/progress-share',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({consentConfirmed:true,progress:snapshot})});if(r.ok)created=await r.json()}catch{}}
    if(!created||!created.linkId||!created.shareCode){
     const errP=el('p',sharePanel,'تعذّر إنشاء رابط مشاركة ولي الأمر على الخادم الآن؛ لم يُحفظ أي إذن ولم يُنشأ رمز محلي وهمي. تأكد من الاتصال وتسجيل الدخول ثم أعد المحاولة.','caution');
     errP.setAttribute('role','alert');
     return;
    }
    cur.share={code:created.shareCode,linkId:created.linkId,shareUrl:created.shareUrl||('/wisaa/family?code='+encodeURIComponent(created.shareCode)),createdAt:Date.now(),revoked:false};
    writeProgress(cur);drawShare();
   });
  }
 };
 button(acts,'مشاركة التقدم مع ولي الأمر',()=>{sharePanel.hidden=!sharePanel.hidden;if(!sharePanel.hidden)drawShare()});
}
function reviewCoverage(group,rows){
 // The denominator is the visible, versioned set of lesson cards, never a
 // proxy for the number of textbook lessons or for curriculum mastery.
 const summary=el('div',group,null,'coverage'),progress=el('span',summary);
 progress.setAttribute('role','status');
 const key=c=>'wisaa.review.'+qrVersion(JSON.stringify([window.wisaaArchiveData.revision,c.key,c.title,c.summary,c.tip,c.answer]));
 const done=new Set();
 try{for(const c of rows)if(sessionStorage.getItem(key(c))==='1')done.add(c.key)}catch{}
 const update=()=>{
  progress.textContent='راجعت '+n(done.size)+' من '+n(rows.length)+' من البطاقات المعروضة · '+n(Math.floor(done.size*100/rows.length))+'٪';
 };
 update();
 const status=el('small',summary,'التقدّم في علامة التبويب هذه فقط.');
 return (panel,c)=>{
  const b=button(panel,done.has(c.key)?'تمّت المراجعة ✓':'سجّل مراجعتي',()=>{
   if(done.has(c.key))done.delete(c.key);else{done.add(c.key);localMilestone('summary')}
   b.setAttribute('aria-pressed',String(done.has(c.key)));b.textContent=done.has(c.key)?'تمّت المراجعة ✓':'سجّل مراجعتي';update();
   try{if(done.has(c.key))sessionStorage.setItem(key(c),'1');else sessionStorage.removeItem(key(c))}
   catch{status.textContent='تعذّر حفظ التقدّم بعد مغادرة الصفحة.'}
  },done.has(c.key));b.className='trackReview'
 }
}
function renderSyllabusCompleteness(parent,gradeVal,termVal,subjectVal){
 const all=window.wisaaArchiveData.courseSyllabi||[];
 const matched=all.filter(s=>(gradeVal==='0'||s.grade===gradeVal)&&(!termVal||termVal==='0'||termVal==='12'||String(s.term)===termVal)&&(!subjectVal||s.subject===subjectVal));
 if(!matched.length)return;
 let report;
 try{report=JSON.parse($('insights')?.getAttribute('data-lesson-review')||'null')}catch{}
 for(const syl of matched){
  const box=el('section',parent,null,'completeness-box');
  if(syl.key!=='5-science-1'||report?.bookId!=='sa-p5-science-1448-part1'||report.edition!=='1448'||report.part!==1){
   el('h3',box,'مراجعة '+syl.subject+' · الصف '+n(Number(syl.grade)));
   el('small',box,'بطاقات تدريبية فقط. لا يتوفر سجل مستقل يثبت تغطية دروس هذه الطبعة.');
   continue;
  }
  el('h3',box,'علوم الخامس الابتدائي · الجزء الأول من طبعة ١٤٤٨ هـ');
  el('p',box,'دروس راجعها مختص مستقل: '+n(report.reviewedLessons)+' من '+n(report.totalLessons)+' ('+n(report.coveragePct)+'٪) · الوحدات المراجعة: '+n(report.verifiedUnits)+' من '+n(report.totalUnits));
  const bar=el('div',box,null,'completeness-bar');const fillEl=el('span',bar);fillEl.style&&((fillEl.style.width=report.coveragePct+'%'));
  el('small',box,'فهرس أولي من نسخة خارجية. لا يشمل الجزء الثاني، ولم يُتحقق من توزيع الدروس على الفصول. تقدّمك في البطاقات منفصل عن مراجعة المختص.');
  const uList=el('div',box,null,'unit-list');
  for(const u of report.units){
   const row=el('details',uList,null,'unit-row');
   el('summary',row,u.title+' · '+n(u.reviewedLessons)+' من '+n(u.totalLessons));
   const lessons=el('ol',row);
   for(const l of u.lessons)el('li',lessons,l.title+' · ص '+n(l.from)+'–'+n(l.to));
  }
 }
}

function study(unit=null){
 const p=unit||practice[active],key=unit?.key||'six-'+active;
 activeSet=unit;syncView(unit);
 // No identity, free text or scores. A content change invalidates the draft.
 const slot='wisaa.exercise.64.'+key;
 const version=qrVersion(JSON.stringify([window.wisaaArchiveData.revision,p.passage,p.items.map(q=>[q.stem,q.options,q.answer,q.why,parallel.get(q.skill)])]));
 const current=sessions.get(key)||{picks:[],done:false};
 if(!sessions.has(key))try{
  const saved=JSON.parse(sessionStorage.getItem(slot));
  const compatible=saved?.version===version||saved?.version===JSON.stringify([p.passage,p.items.map(q=>[q.stem,q.options])]);
  if(compatible&&Array.isArray(saved.picks)&&saved.picks.length===p.items.length&&saved.picks.every((v,i)=>v===null||Number.isInteger(v)&&v>=0&&v<p.items[i].options.length)){
    current.picks=saved.picks;
    current.done=saved.version===version&&saved.done===true&&saved.picks.every(Number.isInteger);
    if(current.done&&Number.isInteger(saved.followup?.index))current.followup=saved.followup;
    if(current.done&&saved.followups&&typeof saved.followups==='object')current.followups=saved.followups;
  }
 }catch{}
 sessions.set(key,current);
 function savePicks(){
  try{
   sessionStorage.setItem(slot,JSON.stringify({version,done:current.done,followup:current.followup,followups:current.followups,attempt1:current.attempt1,picks:p.items.map((_,i)=>current.picks[i]??null)}));
   saveStatus.textContent='تُحفظ اختيارات هذا التدريب في هذا التبويب فقط، بينما يُحفظ آخر موضع على جهازك.'
  }catch{saveStatus.textContent='لم تُحفظ الاختيارات. أبقِ هذه الصفحة مفتوحة حتى التصحيح.'}
 }
 function again(){
  try{sessionStorage.removeItem(slot)}catch{}
  sessions.set(key,{picks:[],done:false});study(unit)
 }

 const parent=$('study');parent.replaceChildren();window.scrollTo(0,0);const top=el('div',parent,null,'intro');const desc=el('div',top);el('span',desc,unit?'تدريب ذاتي • '+grades[unit.grade||String(unit.key).split('-')[0]]:'تدريب أصلي • السادس الابتدائي','eyebrow');el('h1',desc,p.variant?p.subject+' · نموذج '+p.variant:unit?unit.subject:'جرّب بنفسك');
 el('p',desc,p.variant?p.title+' · عشرة أسئلة من إعداد وِساع للتدرّب فقط. راجع نطاق المهارة مع معلمك.':unit?'أربع مسائل قصيرة. تدريب مستقل، لا يُثبت توزيع المقرر.':'خمسة أسئلة في كل مادة مع مثال محلول وتعليل لكل خيار.');
 const privacyBadge=el('p',desc,'محفوظ على جهازك فقط — لا يراه أحد ولا تُكشف درجاتك لأي طرف','privacy-badge');
 privacyBadge.setAttribute('role','note');
 const saveStatus=el('small',desc,current.picks.some(Number.isInteger)?'استعدنا اختياراتك المحفوظة في هذا التبويب، بينما يُحفظ آخر موضع على جهازك.':'تُحفظ اختيارات هذا التدريب في هذا التبويب فقط، بينما يُحفظ آخر موضع على جهازك.');
 saveStatus.setAttribute('role','status');
 const nav=el('div',parent,null,'row');
 if(unit)button(nav,'عودة إلى مقرّراتي',()=>{
  if($('term').value==='0')$('term').value='1';mode='courses';render();syncCourseUrl();
  const node=unit.variant?$('study').querySelector('[data-model-key="'+key+'"]'):$('study').querySelector('[data-skill="'+key+'"],[data-extra="'+key+'"]');
  if(node?.closest('.moreSkills'))node.closest('.moreSkills').open=true;
  node?.focus()
 });
 else for(const [i,v] of practice.entries())button(nav,v.subject,()=>{active=i;study()},active===i);
 if(!unit&&p.summary)el('p',parent,p.summary,'tips');
 const firstWorked=p.items.find(q=>q.workedExample)?.workedExample;
 if(firstWorked){
  const wx=el('section',parent,null,'worked-example');
  el('h2',wx,firstWorked.title||'مثال محلول قبل البدء');
  el('p',wx,firstWorked.problem);
  const ol=el('ol',wx);for(const step of (firstWorked.steps||[]))el('li',ol,String(step).replace(/^[٠-٩0-9]+\s*[.)\-–—]\s*/,''));
  if(firstWorked.takeaway)el('p',wx,firstWorked.takeaway,'takeaway');
 }
 if(unit?.summary){
   const review=el('section',parent,null,'tips');
   el('b',review,grades[unit.grade]+' • '+(unit.term?terms[unit.term]+' بحسب مرجع المراجعة':'دون فصل محدد'));
   el('p',review,unit.summary);el('b',review,'مثال');el('p',review,unit.example);
 }
 if(unit)button(nav,'طباعة ورقة التدريب',()=>printAs('student'));
 const clearButton=button(nav,'مسح اختياراتي',()=>{
  if(!current.picks.some(Number.isInteger))return;
  if(window.confirm('مسح اختيارات هذا التدريب والبدء من جديد؟'))again()
 });
 clearButton.disabled=!current.picks.some(Number.isInteger);
 const form=el('form',parent),choices=[];form.onsubmit=e=>e.preventDefault();
 if(p.passage)el('p',form,p.passage,'tips');
 for(const [i,item] of p.items.entries()){
  const a=el('fieldset',form);
  a.setAttribute('data-item-id',item.id||(key+'-q'+(i+1)));
  el('legend',a,n(i+1)+'  /  '+String(item.stem).replace(/^[٠-٩0-9]+\s*[.)\-]\s*/,''));
  const inputs=[];for(const [j,t] of item.options.entries()){
   const l=el('label',a);const b=el('input',l);b.type='radio';b.name='item'+i;b.value=j;b.checked=current.picks[i]===j;b.onchange=()=>{localMilestone('start');current.picks[i]=j;clearButton.disabled=false;savePicks()};inputs.push(b);el('span',l,String(t).replace(/^(?:[٠-٩0-9]+\s*[.)\-]\s*)?[أبجدهـ]\s*[.)\-]\s*/,'')).dir='auto'
  }
  const feedback=el('p',a,null,'distractor-fb');
  feedback.setAttribute('role','status');
  const checkOne=button(a,'تحقّق من هذا السؤال',()=>{
   const pickedIdx=inputs.findIndex(inp=>inp.checked);
   if(pickedIdx===-1){feedback.textContent='اختر إجابة لهذا السؤال أولًا ثم اضغط للتحقق.';inputs[0]?.focus();return}
   const good=pickedIdx===item.answer;
   a.className=good?'correct':'miss';
   const distractorText=Array.isArray(item.optionFeedback)&&item.optionFeedback[pickedIdx]?item.optionFeedback[pickedIdx]:'';
   feedback.textContent=distractorText||((good?'إجابة صحيحة. ':'الإجابة الصحيحة '+item.options[item.answer]+'. ')+item.why);
  });
  checkOne.className='check-one';
  checkOne.setAttribute('data-check-item',String(i));
  choices.push({a,inputs,feedback,checkOne});
 }
 const status=el('section',form);status.setAttribute('role','status');status.tabIndex=-1;
 const check=button(form,'صحّح إجاباتي',()=>{
  status.replaceChildren();
  const gap=choices.findIndex(({inputs})=>!inputs.some(a=>a.checked));
  if(gap!==-1){status.textContent='بقي السؤال '+n(gap+1)+' دون إجابة.';choices[gap].inputs[0].focus();return}
  const firstCompletion=!current.done;
  if(firstCompletion)localMilestone('complete');
  current.done=true;const missed=[];
  for(const [i,{a,inputs,feedback,checkOne}] of choices.entries()){
   const q=p.items[i],pickedIdx=inputs.findIndex(inp=>inp.checked),good=pickedIdx===q.answer;
   if(!good)missed.push(q.skill);
   for(const input of inputs)input.disabled=true;
   if(checkOne)checkOne.hidden=true;
   a.className=good?'correct':'miss';
   const distractorText=Array.isArray(q.optionFeedback)&&q.optionFeedback[pickedIdx]?q.optionFeedback[pickedIdx]:'';
   feedback.textContent=distractorText||((good?'إجابة صحيحة. ':'الإجابة الصحيحة '+q.options[q.answer]+'. ')+q.why);
  }
  if(!current.attempt1){
   current.attempt1={score:choices.length-missed.length,total:choices.length,itemIds:p.items.map((q,i)=>q.id||(key+'-q'+(i+1))),picks:[...current.picks],at:Date.now()};
  }
  savePicks();
  if(firstCompletion){
   const hashParams=new URLSearchParams({mode:'practice',grade:unit?String(unit.grade||$('grade').value):'6',term:unit?String(unit.term||0):'0',unit:key});
   recordActivityCompletion({key,title:(p.subject||'تدريب')+(p.title?' · '+p.title:''),subject:p.subject||'',score:current.attempt1.score,total:current.attempt1.total,pct:Math.round(current.attempt1.score*100/current.attempt1.total),missedSkills:unique(missed),hash:'#'+hashParams,at:Date.now()});
  }
  el('h2',status,n(choices.length-missed.length)+' من '+n(choices.length));
  const split=el('div',status,null,'attempt-split');
  el('span',split,'المحاولة الأولى (ثابتة): '+n(current.attempt1.score)+' من '+n(current.attempt1.total),'attempt-badge');
  el('span',split,'إعادة القياس الموازية تُسجّل منفصلة','attempt-badge');
  el('p',status,missed.length?'راجع '+unique(missed).join('، ')+' ثم أعد المحاولة.':'أحسنت في هذه الأسئلة. جرّب مادة أخرى.');
  if(missed.length){
   const priorities=p.items.filter((q,i)=>!choices[i].inputs[q.answer].checked).map(q=>({q,refs:unit?[]:distinctPapers(data.filter(r=>r.grade==='6'&&r.url.startsWith('https://media.etec.gov.sa/')&&r.skills?.some(s=>s.subject===p.subject&&s.skill===q.skill)))})).sort((a,b)=>b.refs.length-a.refs.length);
   const seenSkills=new Set();
   const uniquePriorities=priorities.filter(({q})=>{if(seenSkills.has(q.skill))return false;seenSkills.add(q.skill);return true});
   for(const [pIdx,{q,refs}] of uniquePriorities.entries()){
    const tip=el('div',status,null,'tips');
    el('h3',tip,(pIdx===0?'ابدأ بمراجعة ':'مراجعة مهارة إضافية: ')+q.skill);
    el('p',tip,'اخترناها لأنك أخطأت في سؤال «'+q.skill+'». '+q.tip);
    if(q.workedExample){
     const wMini=el('details',tip);el('summary',wMini,'راجع المثال المحلول لهذه المهارة');
     el('p',wMini,q.workedExample.problem);
     for(const st of (q.workedExample.steps||[]))el('p',wMini,st);
    }
    nextQuestion(tip,q.skill,current,savePicks,q.id||'');
    if(refs.length){
     el('p',tip,'بدأنا بهذه المهارة لأنك أخطأت فيها ووجدنا لها تدريبًا في '+n(refs.length)+' من نموذجَي الهيئة. هذا اقتراح للمراجعة فقط.');
     for(const r of refs){const it=r.skills.find(s=>s.skill===q.skill&&s.subject===p.subject);link(tip,r.title+' • السؤال '+n(it.question)+' ↗',r.url);el('br',tip)}
    }
   }
  }
  if(p.variant){
   button(status,'طباعة الإجابات وتفسيرها',()=>printAs('teacher'));
   const sibling=[...variants.values()].find(v=>v.courseKey===p.courseKey&&v.variant!==p.variant);
   if(sibling)button(status,'جرّب نموذج '+sibling.variant,()=>startVariant(sibling))
  }
  button(status,'إعادة التدريب',()=>{again();$('study').scrollIntoView()});
  check.hidden=true;status.focus();
 });check.className='primary';
 if(current.done)check.onclick();
 if(unit)return;
 const tools=el('div',parent,null,'row tools');button(tools,'طباعة تدريب المواد الثلاث',()=>printAs('student'));button(tools,'طباعة دليل الإجابة',()=>printAs('teacher'));
}
function page(title,sub,idx,total){
 const sheet=el('section',$('paper'),null,'sheet');
 const row=el('div',sheet,null,'bar printbar');el('b',row,'وِساع   /   '+(mode==='courses'||paperType==='notes'||paperType==='workshop'||paperType==='deck'?'ملخصات الطالب':paperType==='teacher'?'دليل المعلّم':mode==='practice'?'تدريب الطالب':'دليل المصادر'));el('span',row,n(idx)+'  /  '+n(total));
 el('h1',sheet,title);el('div',sheet,sub,'subtitle');return sheet
}
function foot(a,desc){const row=el('div',a,null,'bar footer');el('span',row,desc);link(row,'وِساع   ↗',home+'/browse')}
let activeSet=null;
function printVariant(p,teacher){
 const chunks=teacher?[[0,5],[5,10]]:[[0,4],[4,7],[7,10]];
 for(const [j,[start,end]] of chunks.entries()){
  const a=page(p.subject+' · '+p.variant,grades[p.grade]+'  /  '+p.title+'  /  '+(teacher?'الإجابة والتفسير':'اختر إجابة واحدة'),j+1,chunks.length);
  a.className+=' variantPage';
  for(let i=start;i<end;i++){
   const item=p.items[i],q=el('div',a,null,'question');
   el('b',q,n(i+1)+'   '+(teacher?item.skill+'   •   '+'أبجد'[item.answer]+'   '+item.options[item.answer]:item.stem));
   if(teacher)el('p',q,item.why);
   else{
    const row=el('div',q,null,'opts');
    for(const [k,opt] of item.options.entries())el('span',row,'أبجد'[k]+' )  '+opt)
   }
  }
  foot(a,'تدريب وِساع على المهارة • ليس اختبارًا رسميًا')
 }
}
function printStudy(teacher){
 if(activeSet?.variant){printVariant(activeSet,teacher&&sessions.get(activeSet.key)?.done);return}
 const material=activeSet?[activeSet]:practice;
 for(const [idx,p] of material.entries()){
  const a=page(p.subject+(activeSet?'':'  •  السادس الابتدائي'),teacher?'دليل الإجابة والتفسير':activeSet?'تدريب مستقل على المهارة   /   اختر إجابة واحدة لكل سؤال':'تدريب أصلي استعدادًا لنافس   /   اختر إجابة واحدة لكل سؤال',idx+1,material.length);
  if(p.passage&&!teacher)el('p',a,p.passage,'passage');
  for(const [i,item] of p.items.entries()){
   const q=el('div',a,null,'question');el('b',q,n(i+1)+'   '+(teacher?item.skill+'   •   '+'أبجد'[item.answer]+'   '+item.options[item.answer]:item.stem));
   if(teacher)el('p',q,item.why);
   else{const row=el('div',q,null,'opts');for(const [j,t] of item.options.entries())el('span',row,'أبجد'[j]+' )  '+t)}
  }
  foot(a,'مادة تدريبية مستقلة من وِساع • لا تمثل اختبارًا رسميًا')
 }
}
function printIndex(){
 if(!matches.length)return;
 const groups=new Map();
 for(const r of matches){
  const s=subject&&r.subjects.includes(subject)?subject:r.subject;
  if(!groups.has(s))groups.set(s,[]);
  groups.get(s).push(r);
 }
 const same=f=>unique(matches.map(f)).length===1?matches.map(f)[0]:'';
 const heading=mode==='summary'?'ملخصات الطالب':same(r=>types[r.type])==='نافس'?'تجميعات نافس':'تجميعات الاختبارات '+(same(r=>types[r.type])?'ال'+same(r=>types[r.type]):'');
 const context=[same(r=>grades[r.grade])||'صفوف متعددة',same(r=>terms[r.term])||'فصول متنوعة',same(yr)].filter(Boolean).join('   /   ');
 const blocks=[];
 for(const [s,rs] of groups){
  const batches=Math.ceil(rs.length/6);
  for(let i=0;i<batches;i++){
   const start=Math.ceil(i*rs.length/batches),end=Math.ceil((i+1)*rs.length/batches);
   const block={s,rs:rs.slice(start,end),first:i===0};
   const prev=blocks.at(-1);
   if(prev&&prev.length===1&&prev[0].rs.length+block.rs.length<=5)prev.push(block);
   else blocks.push([block]);
  }
 }
 const length=blocks.length+1;
 const a=page(heading,context,1,length);a.id='index-top';
 el('h2',a,'دليل المواد');el('p',a,'اضغط اسم المادة للانتقال إلى روابطها داخل الملف، أو اختر «في وِساع» لفتح مكتبة المادة المتاحة على المنصة.');
 const toc=el('div',a,null,groups.size>7?'toc dense':'toc');for(const [i,parts] of blocks.entries())for(const {s,first} of parts){
  if(!first)continue;const row=el('div',toc,null,'bar');link(row,s+'   ·   '+n(groups.get(s).length),'#sec-'+i+'-'+parts.findIndex(p=>p.s===s));const url=course(same(r=>r.grade),s);if(url)link(row,'في وِساع ↗',url);el('b',row,'ص '+n(i+2))
 }
 el('p',a,'يضمّ هذا الفهرس '+n(matches.length)+' من الروابط المختارة. قد يحتوي المصدر على إجابات. وصف «سابق بحسب الناشر» يحتاج مطابقة الورقة، والمحاكاة للتدريب فقط.','passage');
 foot(a,'نسخة ٢٧ ديسمبر ٢٠٢٦   •   حقوق الملفات لأصحابها');
 const stats=el('div',a,null,'stats');
 for(const [k,title] of Object.entries({past:'سابق بحسب المصدر',practice:'تدريب ومحاكاة',key:'مفتاح إجابة',summary:'ملخص'})){
  const number=matches.filter(r=>r.kind===k).length;if(!number)continue;
  const col=el('div',stats);el('b',col,n(number));el('span',col,title)
 }
 for(const [i,parts] of blocks.entries()){
  const b=page(parts.length>1?'نماذج المواد':parts[0].s,heading+'   /   '+context,i+2,length);
  for(const [j,{s,rs}] of parts.entries()){
   const nav=el('div',b,null,'bar sectionLink');nav.id='sec-'+i+'-'+j;el('strong',nav,s);
   const url=course(same(r=>r.grade),s);if(url)link(nav,'المادة في وِساع ↗',url);
   link(nav,'↑   دليل المواد','#index-top');
   for(const r of rs){
    const item=el('div',b,null,'entry');el('small',item,(types[r.type]||'ملخص')+'   /   '+label(r)+(r.unconfirmed?' • فتح غير متحقق':r.review?' • للمراجعة':'')+(r.solutions?' • قد يتضمن حلًا':'')+'   /   '+meta(r));
    const row=el('div',item,null,'bar');el('h3',row,r.title);link(row,'فتح المصدر   ↗   '+r.publisher,r.url);
    if(parts.reduce((a,t)=>a+t.rs.length,0)<=4)el('p',item,r.note)
   }
  }
  foot(b,'راجع تاريخ الورقة قبل التدريب   •   تُفتح الروابط عبر الإنترنت')
 }
}

const workshops=new Map((window.wisaaArchiveData.workshops||[]).map(x=>[x.key,x]));
let selectedReview=null;
function extraUnits(){return [...(window.wisaaArchiveData.extensionSets||[]),...(window.wisaaArchiveData.guides||[])]}
function reviewItems(){
 const g=$('grade').value,t=$('term').value;
 if(picked||$('year').value!=='all'||t==='3')return [];
 const words=txt($('query').value).trim().split(/\s+/).filter(Boolean);
 return [...courses,...extraUnits()].filter(c=>{
   if(g!=='0'&&g!==c.grade||t!=='0'&&t!=='12'&&c.term&&t!==String(c.term))return false;
   const names=c.subject==='لغتي'?'عربي قراءة اللغة العربية':c.subject==='اللغة الإنجليزية'?'انجليزي english':'';
   const hay=txt([c.subject,names,c.title,c.summary,c.tip,c.example,workshops.get(c.key)?.objective,...(c.items||[]).map(q=>q.skill)].filter(Boolean).join(' '));
   return words.every(word=>hay.includes(word))
 })
}
function renderInteractiveMiniCheck(parent,c,summaryLabel){
 const reveal=el('details',parent,null,'mini-check');
 el('summary',reveal,summaryLabel);
 reveal.ontoggle=()=>{if(reveal.open)localMilestone('summary')};
 const focused=focusSets.get(c.key);
 const variantMatch=[...variants.values()].find(v=>v.courseKey===c.key);
 const pool=focused?.items?.length?focused.items:(variantMatch?.items?.length?variantMatch.items:null);
 if(pool&&pool.length){
  const q1=pool[0],q2=pool[1]||null;
  el('p',reveal,q1.stem,'mini-stem');
  const row=el('div',reveal,null,'row'),fb=el('p',reveal,null,'distractor-fb'),retryHost=el('div',reveal,null,'mini-retry');
  fb.setAttribute('role','status');
  const btns=q1.options.map((opt,idx)=>button(row,opt,()=>{
   localMilestone('start');
   btns.forEach((b,k)=>{b.disabled=true;b.setAttribute('aria-pressed',String(k===idx))});
   const good=idx===q1.answer;
   const detail=Array.isArray(q1.optionFeedback)&&q1.optionFeedback[idx]?q1.optionFeedback[idx]:((good?'أحسنت! ':'إجابة غير دقيقة. ')+(q1.why||c.answer||''));
   fb.textContent=detail;
   retryHost.replaceChildren();
   if(!good&&q2){
    const parBox=el('section',retryHost,null,'parallel mini-parallel');
    parBox.setAttribute('data-parallel-id',q2.id||(c.key+'-par'));
    el('b',parBox,'سؤال موازٍ فوري لتثبيت المهارة');
    el('p',parBox,q2.stem);
    const pRow=el('div',parBox,null,'row'),pFb=el('p',parBox,null,'distractor-fb');
    pFb.setAttribute('role','status');
    const pBtns=q2.options.map((po,pi)=>button(pRow,po,()=>{
     pBtns.forEach((b,k)=>{b.disabled=true;b.setAttribute('aria-pressed',String(k===pi))});
     pFb.textContent=(Array.isArray(q2.optionFeedback)&&q2.optionFeedback[pi])||((pi===q2.answer?'أحسنت! ':'راجع الفكرة: ')+(q2.why||''));
    }));
   }else if(!good){
    const parBox=el('section',retryHost,null,'parallel mini-parallel');
    el('b',parBox,'مراجعة سريعة للخطأ');
    el('p',parBox,q1.tip||c.tip||'أعد قراءة القاعدة ثم جرّب سؤالًا آخر من المقرر.');
   }
  }));
  return reveal;
 }
 el('p',reveal,c.check,'mini-stem');
 const w=workshops.get(c.key);
 const ansWrap=el('div',reveal,null,'mini-answer-wrap');
 const fb=el('p',reveal,null,'distractor-fb'),retryHost=el('div',reveal,null,'mini-retry');
 fb.setAttribute('role','status');
 const showBtn=button(ansWrap,'أظهر الحل وقيّم إجابتك',()=>{
  localMilestone('start');
  showBtn.hidden=true;
  el('p',ansWrap,'الحل النموذجي: '+c.answer,'mini-solution');
  const assess=el('div',ansWrap,null,'row');
  button(assess,'أجبت صحيحًا ✓',()=>{
   fb.textContent='أحسنت! أتقنت هذه الخطوة ويمكنك الانتقال للمهارة التالية.';
   retryHost.replaceChildren();
  });
  button(assess,'أخطأت — أعطني سؤالًا موازيًا',()=>{
   fb.textContent=(w?.trap?('تنبيه الخطأ الشائع: '+w.trap+' '):'')+(c.tip||'راجع القاعدة وجرّب السؤال الموازي أدناه.');
   retryHost.replaceChildren();
   const parBox=el('section',retryHost,null,'parallel mini-parallel');
   parBox.setAttribute('data-parallel-id',c.key+'-mini-par');
   el('b',parBox,'سؤال موازٍ للتثبيت الفوري');
   el('p',parBox,w?.check||('طبّق قاعدة «'+(c.title||c.subject)+'» على مثال جديد من عندك ثم قارن خطواتك بالقاعدة: '+(c.tip||c.summary||'')));
   if(w?.answer){
    const sol=el('details',parBox);el('summary',sol,'تحقّق من حل السؤال الموازي');
    el('p',sol,w.answer);if(w.why)el('p',sol,w.why);
   }
  });
 });
 return reveal;
}
function showReviews(){
 const rows=reviewItems().filter(c=>!subject||c.subject===subject);
 if(!rows.length)return;
 const group=el('section',$('insights'),null,'studyDeck');
 const top=el('div',group,null,'bar');
 el('h2',top,'مراجعة سريعة');
 el('small',group,'بطاقات مهارات مختارة. لا تثبت تغطية جميع دروس الكتاب أو طبعته.');
 const track=reviewCoverage(group,rows);
 renderSyllabusCompleteness(group,$('grade').value,$('term').value,subject);
 button(top,'طباعة المراجعات · '+n(rows.length),()=>printAs('deck')).className='printDeck';
 const grid=el('div',group,null,'grid');
 let end=0;
 function next(){
  for(const c of rows.slice(end,end+6)){
   const panel=el('article',grid,null,'summaryTile');panel.setAttribute('data-review-key',c.key);
   el('div',panel,grades[c.grade]+' • '+(c.term?terms[c.term]:'تدريب عام'),'eyebrow');
   el('h3',panel,c.subject+(c.title?' · '+c.title:''));
   if(c.advice||c.scopeNote)el('small',panel,c.advice||c.scopeNote,'solved');
   el('p',panel,c.summary||c.tip);
   if(c.models){
    renderInteractiveMiniCheck(panel,c,'جرّب سؤالًا');
    addWorkshop(panel,c);
    button(panel,businessArchive(c)?'افتح المراجعة والتدريب':'افتح المراجعة والنماذج',()=>goCourse(c.grade,String(c.term),c.subject)).className='goStudy'
   }else{
    el('p',panel,c.example,'example');
    button(panel,'تدرّب على أربعة أسئلة',()=>{
     $('grade').value=c.grade;$('term').value=String(c.term||0);
     mode='practice';render({training:c})
    }).className='goStudy'
   }
   track(panel,c)
  }
  end+=6;
 }
 next();
 if(rows.length>end){
   const more=button(group,'المزيد من المراجعات',()=>{next();more.hidden=end>=rows.length});
   more.className='showNext'
 }
 if(matches.length)el('h2',$('list'),'روابط الملخصات الخارجية');
}
function startVariant(model){
 $('grade').value=model.grade;$('term').value=String(model.term);subject=model.subject;
 mode='practice';paperType='index';render({training:model})
}
function modelOptions(item,c){
 const available=[...variants.values()].filter(v=>v.courseKey===c.key);if(!available.length)return;
 const group=el('div',item,null,'skillVariants');
 el('strong',group,'تدرّب على المهارة • ١٠ أسئلة');
 const row=el('div',group,null,'row');
 for(const v of available){
  const choice=button(row,'نموذج '+v.variant,()=>startVariant(v));
  choice.setAttribute('data-model-key',v.key);
  choice.setAttribute('aria-label','نموذج '+v.variant+' · '+c.title)
 }
}
function addWorkshop(item,c){
 modelOptions(item,c);
 const w=workshops.get(c.key);if(!w)return;
 const panel=el('details',item,null,'workshop');
 el('summary',panel,'مثال محلول وسؤال جديد');
 el('strong',panel,w.objective);el('p',panel,w.explanation);
 el('b',panel,'مثال محلول');el('p',panel,w.worked);
 el('p',panel,w.trap,'caution');el('b',panel,'دورك الآن');el('p',panel,w.check);
 const ans=el('details',panel);el('summary',ans,'الحل والتفسير');el('p',ans,w.answer);el('p',ans,w.why);
 button(panel,'اطبع بطاقة التدريب',()=>{selectedReview=c;printAs('workshop')})
}
function printDeck(){
 const rows=reviewItems().filter(c=>!subject||c.subject===subject);
 const parts=[];
 for(const c of rows){
  const size=[c.title,c.summary,c.tip,c.advice,c.scopeNote,c.check,c.example].join('').length;
  if(!parts.length||parts.at(-1).rows.length===3||parts.at(-1).size+size>890)parts.push({rows:[],size:0});
  const part=parts.at(-1);part.rows.push(c);part.size+=size
 }
 for(const [i,part] of parts.entries()){
  const sheet=page(subject||'مراجعات وِساع','اقرأ الفكرة ثم اكتب خطواتك أو طبّقها على مثال جديد.',i+1,parts.length);
  for(const c of part.rows){
   const item=el('div',sheet,null,'question deckItem');
   el('small',item,grades[c.grade]+'  /  '+(c.term?terms[c.term]:'تدريب عام'));
   el('h3',item,c.subject+(c.title?' · '+c.title:''));
   if(c.advice||c.scopeNote)el('small',item,c.advice||c.scopeNote);
   el('p',item,c.summary||c.tip);
   el('b',item,c.check||c.example);
   el('div',item,null,'writingLine');
  }
  foot(sheet,'إعداد وِساع  •  مراجعة تدريبية مختصرة')
 }
}
function printWorkshop(){
 const c=selectedReview;if(!c)return;const w=workshops.get(c.key);
 const sheet=page(c.subject+' · '+c.title,grades[c.grade]+' / '+(c.advice?'تدريب إثرائي':terms[c.term]),1,1);
 el('p',sheet,w.objective,'passage');el('p',sheet,w.explanation);
 el('h2',sheet,'مثال محلول');el('p',sheet,w.worked);el('p',sheet,w.trap,'passage');
 el('h2',sheet,'دورك الآن');el('p',sheet,w.check);
 for(let i=0;i<3;i++)el('div',sheet,null,'writingLine');
 if(c.advice||c.scopeNote)el('small',sheet,c.advice||c.scopeNote);
 foot(sheet,'تدريب أصلي من وِساع • لا يُعدّ نموذج اختبار سابق')
}

const courses=window.wisaaArchiveData.courses;
let scope=[];
function goCourse(g,t,s){
 setDefaults(g==='0'?'6':g,t==='0'||t==='12'?'1':t);mode='courses';type='all';subject=s||'';render();syncCourseUrl();window.scrollTo(0,0)
}
function pushOrReplaceHash(nextHash){
 if(typeof history==='undefined')return;
 if(location.hash===nextHash)return;
 try{
  if(typeof history.pushState==='function')history.pushState(null,'',nextHash);
  else if(typeof history.replaceState==='function')history.replaceState(null,'',nextHash);
 }catch{}
}
function syncView(unit){
 if(typeof history==='undefined'||invalidLink)return;
 // Never serialize typed searches, decisions or responses into the address bar.
 const p=new URLSearchParams({mode,grade:$('grade').value,term:$('term').value});
 if(mode==='practice'){
   p.set('unit',unit?.key||'six-'+active);
   if(!unit){p.set('grade','6');p.set('term','0')}
 }
 else {
   if(mode==='exam')p.set('type',type);
   for(const f of ['year','kind'])if($(f).value!=='all')p.set(f,$(f).value);
   if(picked&&matches.length)p.set('ids',matches.map(x=>x.id).join(','));
   else if(subject)p.set('subject',subject);
 }
 pushOrReplaceHash('#'+p);
}
function syncCourseUrl(){
 if(typeof history==='undefined')return;
 const p=new URLSearchParams({mode:'courses',grade:$('grade').value,term:$('term').value,subject});
 pushOrReplaceHash('#'+p);
}
// The archive labels describe historical contents, never a current syllabus.
function businessArchive(c){
 return c.key.includes('-business-') && !!c.supplement
}
function showHistoricalIndex(box, rows){
 const old=rows.filter(businessArchive);
 if(!old.length)return;
 const panel=el('details',box,null,'previousTopics');
 el('summary',panel,'فهرس قديم خارج المقررات • '+old.map(c=>c.supplement).join('، '));
 el('p',panel,'صُنّفت هذه النماذج حسب موضوع أسئلتها. أرقام الصف والفصل في الرابط تخصّ الأرشيف وحده. لا تدخل في نماذج المقرر أو ملخصه.');
 for(const c of old){
  const group=el('section',panel,null,'oldSubject');
  const label=c.supplement;
  el('h3',group,label);
  el('p',group,'تدريب سابق غير مسند إلى فصلك الحالي.');
  const links=el('div',group,null,'actions');
  for(const [i,id] of c.models.entries()){
    const a=link(links,'تدريب '+label+' • '+'أب'[i],'/wisaa/model/'+id,'open');
    if(location.protocol==='file:')a.onclick=e=>{e.preventDefault();if(window.previewModel)window.previewModel({...c,subject:label},id);else a.textContent='افتح وِساع لعرض النموذج'};
  }
 }
}
function cards(){
 const box=$('study');box.replaceChildren();
 const head=el('div',box,null,'intro');const intro=el('div',head);
 el('div',intro,'وِساع   /   مراجعة حسب المقرر','eyebrow');el('h1',intro,'مقرّراتي');
 el('p',intro,'مهارة مختارة من كل مادة. اقرأ المثال، ثم جرّب السؤال قبل فتح الحل.');
 const controls=el('section',box,null,'controls');const form=el('div',controls,null,'pair');
 for(const [f,title]of [['grade','الصف'],['term','الفصل الدراسي']]){
  const label=el('label',form,title);const choice=el('select',label);choice.id='course-'+f;
  for(const o of $(f).options)if(o.value!=='0'&&(f!=='term'||o.value!=='12'))choice.add(new Option(o.text,o.value));
  if($(f).value==='0')$(f).value=f==='term'?'1':'6';choice.value=$(f).value;
  choice.onchange=()=>{$(f).value=choice.value;subject='';cards();syncCourseUrl();$('course-'+f).focus({preventScroll:true})}
 }
 const g=$('grade').value,t=$('term').value;
 const group=courses.filter(c=>c.grade===g&&String(c.term)===t);
 if(!group.some(c=>c.subject===subject))subject='';
 scope=group.filter(c=>!subject||c.subject===subject).sort((a,b)=>Number(businessArchive(a))-Number(businessArchive(b)));
 if(!scope.length){
  const msg=el('section',box,null,'tips');el('h2',msg,'الفصل الثالث في الأرشيف التاريخي');el('p',msg,'لا توجد له بطاقات حالية. تصفّح روابط الأعوام السابقة لهذا الصف.');
  button(msg,'فتح الأرشيف',()=>{mode='exam';type='all';render();syncView()});return
 }
 const strip=el('div',controls,null,'row');for(const s of ['',...group.map(x=>x.subject)])button(strip,s||'جميع المواد',()=>{subject=s;cards();syncCourseUrl();$('study').querySelector('.controls button[aria-pressed=true]')?.focus({preventScroll:true})},s===subject);
 const bar=el('div',box,null,'bar tools');
 el('strong',bar,(scope.length===1?'مهارة واحدة':n(scope.length)+' مهارات')+' • '+grades[g]).setAttribute('role','status');
 const tools=el('div',bar,null,'row');
 button(tools,'حفظ الملخصات PDF',()=>printAs('guide')).className='primary';
 button(tools,'نسخ رابط المراجعة',async()=>{
   const state=new URLSearchParams({mode:'courses',grade:g,term:t,subject});
   tools.querySelector('.copyResult')?.remove();tools.querySelector('input')?.remove();const message=el('small',tools,null,'copyResult');message.setAttribute('role','status');
   if(!['https:','http:'].includes(location.protocol)){message.textContent='المشاركة متاحة عند تشغيل وِساع.';return}
   const address=location.origin+location.pathname+'#'+state;
   try{await navigator.clipboard.writeText(address);message.textContent='نُسخ رابط الصف والفصل والمادة.'}
   catch{const field=el('input',tools);field.value=address;field.readOnly=true;field.dir='ltr';field.setAttribute('aria-label','رابط المراجعة');field.select()}
 });

 const extras=[...(window.wisaaArchiveData.extensionSets||[]),...(window.wisaaArchiveData.guides||[])].filter(it=>it.grade===g&&(!it.term||it.term===+t));
 if(!subject&&extras.length){
  const tray=el('details',box,null,'moreSkills');
  el('summary',tray,'مراجعات إضافية للصف • '+extras.map(z=>z.subject).join('، '));
  el('p',tray,'اختر مهارة لقراءة ملخصها ثم حل أربعة أسئلة. هذه مراجعات إرشادية خارج نماذج الاختبارات.');
  const row=el('div',tray,null,'row');
  for(const it of extras){
    const choose=button(row,it.subject+(it.term?'':' • دون فصل محدد'),()=>{mode='practice';paperType='index';render({training:it})});
    choose.setAttribute('data-extra',it.key);
  }
 }
 const grid=el('div',box,null,'grid');
 for(const c of scope){
  const item=el('article',grid,null,'lesson');const tag=el('div',item,null,'bar');
  el('strong',tag,c.subject,'tag');el('small',tag,c.advice?'تدريب إضافي':terms[t]);
  if(c.advice||c.scopeNote)el('div',item,c.advice||c.scopeNote,'caution');
  el('h2',item,c.title);el('p',item,c.tip);
  renderInteractiveMiniCheck(item,c,'اختبر فهمك');
  addWorkshop(item,c);
  const focused=focusSets.get(c.key);
  if(focused){
   const q=button(item,'تدرّب على المهارة · ٤ أسئلة',()=>{mode='practice';paperType='index';render({training:focused})});
   q.className='primary';q.setAttribute('data-skill',c.key);
  }
  if(!businessArchive(c)){
  let modelBox=item;
  if(c.supplement){
    modelBox=el('details',item,null,'supplement');
    el('summary',modelBox,'من الأرشيف • '+c.supplement);
    el('p',modelBox,'مادة إضافية من الفهرس القديم تختلف عن تدريب المهارة أعلاه. راجع نطاقها مع معلّمك.');
  }
  const links=el('div',modelBox,null,'actions');
  for(const [i,id] of c.models.entries()){
   const a=link(links,'نموذج '+'أب'[i]+' · ١٠ أسئلة','/wisaa/model/'+id,'open');if(location.protocol==='file:'){a.onclick=e=>{e.preventDefault();if(window.previewModel){window.previewModel(c,id);return}let msg=item.querySelector('.localOnly');if(!msg)msg=el('p',item,'تحتاج النماذج إلى تشغيل نسخة وِساع الخاصة. يمكنك تجربة سؤال المهارة هنا.','localOnly');msg.setAttribute('role','status')};}a.setAttribute('aria-label',(c.supplement||c.subject)+' نموذج '+'أب'[i])
  }
  }
  const avail=data.filter(r=>!r.track&&!r.historical&&r.type!=='summary'&&r.grade===g&&String(r.term)===t&&r.subjects.includes(c.subject));
  const keys=avail.filter(r=>r.kind==='key').length;
  if(avail.length)button(item,'التجميعات  ·  '+n(avail.length-keys)+(keys?'   /   مفاتيح الإجابة  ·  '+n(keys):''),()=>{setDefaults(g,t);subject=c.subject;mode='exam';type='all';render();syncView();window.scrollTo(0,0)}).className='slim';
  else if(c.related){
   button(item,'اختبارات '+c.related+' لهذا الصف',()=>{setDefaults(g,t);subject=c.related;mode='exam';type='all';render();syncView();window.scrollTo(0,0)}).className='slim';
  } else el('small',item,'لم تثبت إحالة مناسبة للمقرر الحالي في هذا الفصل.');
  const legacy=data.filter(r=>r.historical&&r.grade===g&&String(r.term)===t&&r.subjects.includes(c.subject));
  if(legacy.length)for(const h of legacy)link(item,'أرشيف سابق فقط • '+yr(h),h.url,'legacy');

 }
 // A specific course must never offer a historical link to another subject.
 if(!subject)showHistoricalIndex(box,scope)
}
function guides(){
 if(!scope.length)return;
 const pages=Math.ceil(scope.length/3);
 for(let j=0;j<pages;j++){
  const a=page('ملخصات الطالب',grades[scope[0].grade]+'  /  '+terms[scope[0].term]+'  /  مهارة مختارة من كل مادة',j+1,pages);
  for(const c of scope.slice(j*3,j*3+3)){const item=el('section',a,null,'entry guide');el('h3',item,c.subject+'   •   '+c.title+(c.advice?'  (راجع توزيع المقرر)':''));el('p',item,c.tip);el('strong',item,c.check);el('p',item,c.answer,'passage')}
  foot(a,'مراجعة قصيرة   •   لا تغني عن دراسة المقرر')
 }
}
// Keep alternatives separate from actual matches, sharing and printing.
function suggestLesson(box){
 const grade=$('grade').value,t=$('term').value;
 if(picked||grade==='0'||t==='3'||$('year').value!=='all'||$('kind').value!=='all')return false;
 const words=txt($('query').value).replace(/(?:^| )الفتره (?:الاولى|الثانيه|الثالثه)$/,'').trim();
 if(!words)return false;
 const aliases=new Map([['لغتي','لغتي'],['انجليزي','اللغة الإنجليزية'],['انجليزيه','اللغة الإنجليزية'],['لغه انجليزيه','اللغة الإنجليزية'],['english','اللغة الإنجليزية']]);
 const subjectKey=txt(aliases.get(words)||words);
 const choices=courses.filter(c=>!c.advice&&c.grade===grade&&txt(c.subject)===subjectKey&&
   (t==='0'||t==='12'||String(c.term)===t));
 if(!choices.length)return false;
 el('p',box,'يمكنك مراجعة مهارة من المادة نفسها. هذه بطاقة تدريب بديلة، وقد يختلف نطاقها عن طلبك.');
 const options=el('div',box,null,'row lesson-alternatives');
 for(const c of choices)button(options,'مراجعة '+c.subject+' • '+terms[c.term],()=>{
   goCourse(grade,String(c.term),c.subject);
   $('study').querySelector('.lesson h2')?.setAttribute('tabindex','-1');
   $('study').querySelector('.lesson h2')?.focus({preventScroll:true});
 });
 return true;
}
function bridge(exam){
 const g=$('grade').value,t=$('term').value;
 if(picked||g==='0'||t==='12'||t==='3'||$('query').value||$('year').value!=='all'||$('kind').value!=='all')return;
 const s=subject==='قراءة'?'لغتي':subject;
 if(!courses.some(c=>(!c.advice||c.key.includes('-business-'))&&c.grade===g&&(!s||c.subject===s)&&(t==='0'||String(c.term)===t)))return;
 const a=el('div',$('insights'),null,'bar bridge');
 el('b',a,exam?'اختبر فهمك قبل الحل':'مهارات من مقرّراتك');
 button(a,'راجع '+(s||grades[g]),()=>goCourse(g,t,s));
}
function smart(event){
 if(event.key!=='Enter'||picked||event.isComposing)return;
 qrScope=null;
 let q=txt($('query').value).replace(/(?:^| )(?:ال)?(?:ترم|فصل) *([123])(?= |$)/g,' ف$1').replace(/[،؟!.,؛]/g,' ').replace(/\s+/g,' ').trim();
 q=q.replace(/(^| )لل(?=فصل|ترم|فتره|اول|ثاني|ثالث|رابع|خامس|سادس|صف)/g,'$1ال');
 if(/(?:^| )(?:ال)?(?:ثالث|رابع|خامس|سادس|سابع|ثامن|تاسع) عشر(?= |$)/.test(q))return stop('اختر صفًا من ١ إلى ١٢.');
 q=q.replace(/(^| )(?:(?:لل|ال)?صف )?(?:ال)?(حادي عشر|ثاني عشر)(?= |$)/g,(_,p,s)=>p+'الصف '+(s==='حادي عشر'?11:12));
 const stages=['','اول','ثاني','ثالث','رابع','خامس','سادس'];
 function take(rx,convert){const seen=[];q=q.replace(rx,(...args)=>{seen.push(convert(...args));return ' '}).trim().replace(/\s+/g,' ');return unique(seen)}
 function stop(note){
   $('copy').value='';$('copy').hidden=true;$('paper').replaceChildren();
   matches=[];$('list').replaceChildren();$('insights').replaceChildren();$('subjects').replaceChildren();
   $('notice').textContent=note;$('count').textContent='عدّل الطلب أولًا';
   if($('qr-print'))$('qr-print').hidden=true;
   $('share').disabled=$('print').disabled=true
 }
 const cycle=Number($('cycle')?.value)||1448;
 q=q.replace(/(?:^| )(?:ال)?(?:ترمين|ترمان|فصلين|فصلان)(?: الدراسيين)?(?= |$)/g,' ف12')
    .replace(/(?:^| )ف *([12]) *(?:و|و )? *ف *([12])(?= |$)/g,(whole,a,b)=>a===b?whole:' ف12')
    .replace(/(?:^| )(?:العام الماضي|عام الماضي|السنه الماضيه|العام اللي فات|السنه اللي فاتت|العام السابق)(?= |$)/g,' '+(cycle-1)+' سابقه')
    .replace(/(?:^| )منتصف الفصل(?! (?:الدراسي )?(?:ال)?(?:اول|ثاني|ثالث|[123]))(?= |$)/g,' منتصف');
 if(/(?:المتوقع|المحتمل|راح تجي|توقعات|بتجي|بيجي|اللي تجي)/.test(q)){
   stop('لا يمكن معرفة أسئلة الاختبار المقبل. نعرض تكرار المهارات في عيّنات تدريبية مع ذكر حجم العيّنة عند كفايتها.');
   button($('notice'),'راجع مهارات نافس للسادس',()=>{setDefaults('6','0');mode='exam';type='nafes';render();syncView()});
   return
 }
 if(/^(?:كل|جميع) (?:ال)?صفوف$/.test(q)){clear();return}
 if(/(?:^| )(?:الرخصه المهنيه|رخصه مهنيه|الرخصه|ستيب|step)(?: |$)/.test(q)){
  const requested=$('query').value;setDefaults('0','0');type='all';mode='exam';$('query').value=requested;render();
  stop('هذا الفهرس للمقرّرات المدرسية. التدريب المهني واختبارات اللغة المتخصصة غير متاحين هنا.');return
 }
 if(/(?:^| )(?:ال)?(?:سابع|ثامن|تاسع|عاشر) (?:ال)?(?:ابتدائي|متوسط|ثانوي)(?= |$)/.test(q))return stop('راجع الصف والمرحلة. اختر الصف من القائمة.');
 q=q.replace(/(^| )و(?=(?:ال)?(?:اول|ثاني|ثالث|رابع|خامس|سادس|الصف|فصل|ترم|ف[123])(?: |$))/g,'$1');
 const both=take(/(?:^| )ف12(?= |$)/g,()=>true).length;
 const years=take(/(?:^| )(?:(?:لعام|عام|سنه|لسنه|لعام الدراسي|العام الدراسي) )?(14\d\d|20\d\d)\s*(?:ه|م)?(?=$| )/g,(_,yr)=>yr);
 const periods=take(/(?:^| )(?:ال)?فتره (?:ال)?(اولي|اولى|ثانيه|ثالثه|[123])(?= |$)/g,(_,p)=>({اولي:1,اولى:1,ثانيه:2,ثالثه:3})[p]||+p);
 const termsFound=take(/(?:^| )(?:(?:ال)?(?:ترم|فصل) (?:الدراسي )?(?:ال)?|ف *)(اول|ثاني|ثالث|[123])(?= |$)/g,(_,v)=>+v||stages.indexOf(v));
 if(/(?:^| )(?:لل|ال)?صف (?:0|1[3-9]|[2-9]\d|\d{3,})(?= |$)/.test(q))return stop('اختر صفًا من ١ إلى ١٢.');
 const levels=take(/(?:^| )(?:(?:لل|ال)?صف )?(?:ال)?(اول|ثاني|ثالث|رابع|خامس|سادس|1[012]|[1-9])(?: (?:ال)?(متوسط|ثانوي|ابتدائي))?(?=$| )/g,(all,level,stage)=>{
    if(!stage&&+level&&!all.includes('صف'))return null;
    const grade=+level||stages.indexOf(level);
    if(stage&&grade>(stage==='ابتدائي'?6:3))return -1;
    return grade+({متوسط:6,ثانوي:9}[stage]||0)
 }).filter(x=>x!==null);
 const kindsFound=take(/(?:^| )(?:ال)?(مركزي|نافس|فتري|نهائي|تشخيصي|ملخص|منتصف)(?:ه|ات)?(?= |$)/g,(_,k)=>({مركزي:'central',نافس:'nafes',فتري:'periodic',منتصف:'periodic',نهائي:'final',تشخيصي:'diagnostic',ملخص:'summary'})[k]);
 const isPast=take(/(?:^| )(?:ال)?(?:قديمه?|سابقه?|اعوام سابقه)(?=$| )/g,()=>true).length;
 if(termsFound.length>1||both&&termsFound.length)return stop('حدّد فصلًا دراسيًا واحدًا أو اختر كل الفصول.');
 if(years.length>1||periods.length>1||levels.length>1||levels[0]===-1||kindsFound.length>1)return stop('تحقق من الصف والسنة وحدد نوعًا واحدًا للاختبار.');
 if(years[0]&&!yearValues.includes(years[0]))return stop('لا يوجد مصدر موثّق لهذا العام في الفهرس.');
 let target=kindsFound[0]||(periods.length?'periodic':'');
 if(periods.length&&target!=='periodic')return stop('حدّد الاختبار الفتري أو النوع الآخر المطلوب.');
 if(!both&&!target&&!levels.length&&!termsFound.length&&!years.length&&!isPast&&!/(مالي|قانون|ادار|اقتصاد)/.test(q)){render();return}
 q=q.replace(/(^| )(ابي|ابغي|ابغى|اريد|ودي|عطني|عطيني|اعطني|احتاج|اختبار|اختبارات|فصليه|فصلي|نموذج|نماذج|تجميعات|الصف|لو سمحت|في|للصف|الدراسي|ماده|لماده|حق|حقه|لي|ورقه|ورق|بس|من|فضلك|تجميعه|وريني|ممكن|ابغا|لو|سمحت)(?= |$)/g,' ').replace(/\s+/g,' ').trim();
 const business=['الإدارة المالية','مبادئ الإدارة','مبادئ القانون','مبادئ الاقتصاد'].find(s=>txt(s)===q);
 if(business){
   const grade=['مبادئ الإدارة','مبادئ القانون'].includes(business)?'12':'11';
   if(levels.length&&String(levels[0])!==grade)return stop('راجع الصف. '+business+' في '+grades[grade]+' بمسار إدارة الأعمال في دليل ١٤٤٧.');
   if(!levels.length)levels.push(+grade);
 }
 if(/(?:^| )(?:اداره المدرسه|اداره المدارس|الاداره المدرسيه)(?= |$)/.test(q))return stop('هذا بحث في مواد الطلاب. لإدارة المدرسة استخدم لوحة المدرسة.');
 if(levels[0])$('grade').value=String(levels[0]);
 if(both)$('term').value='12';else if(termsFound[0])$('term').value=String(termsFound[0]);
 else if(target==='nafes'||levels[0])$('term').value='0';
 if(target)mode=target==='summary'?'summary':'exam';
 else if(isPast)mode='exam';
 type=target&&target!=='summary'?target:'all';
 $('year').value=years[0]||'all';if($('kind').value!=='unmarked')$('kind').value=isPast&&mode==='exam'?'past':'all';
 if(periods[0])q=(q+' الفتره '+['','الاولى','الثانيه','الثالثه'][periods[0]]).trim();
 const examSubject=mode==='exam'&&q&&filterSubject(q);
 const named=mode==='summary'&&q&&[...courses,...extraUnits()].find(c=>txt(c.subject)===q&&($('grade').value==='0'||c.grade===$('grade').value)&&(!c.term||['0','12',String(c.term)].includes($('term').value))&&$('year').value==='all'&&$('term').value!=='3');
 $('query').value=named||examSubject?'':q;subject=named?named.subject:(examSubject||'');saveArchiveQueryState();render();syncView();
 if($('filtersPanel')&&typeof window.innerWidth==='number'&&window.innerWidth<=640)$('filtersPanel').open=false;
 function filterSubject(term){
  const previous=$('query').value;
  $('query').value='';
  const match=filter().flatMap(row=>row.subjects).find(s=>txt(s)===term);
  $('query').value=previous;
  return match
 }
}
let paperType='index';
function prepare(){ $('paper').replaceChildren();if(invalidLink)return false;if(paperType==='qr')return printQr();if(mode==='summary'&&(paperType==='deck'||(!matches.length&&paperType==='index'))){printDeck();return}if(paperType==='workshop'){printWorkshop();return}if(mode==='courses'){guides();return}if(paperType==='notes'){
 const p=practice[active],a=page('ملخص '+p.subject,'السادس الابتدائي   /   مراجعة خمس مهارات',1,1);
 el('p',a,p.summary,'passage');for(const [i,q] of p.items.entries()){const item=el('div',a,null,'question');el('b',item,n(i+1)+'   '+q.skill);el('p',item,q.tip)}
 foot(a,'وِساع  •  مراجعة قصيرة تتبعها أسئلة تدريبية')
 }else if(mode==='practice')printStudy(paperType==='teacher');else printIndex() }
function printAs(t){paperType=t;if(prepare()===false){paperType='index';return}window.print()}
if($('qr-print'))$('qr-print').onclick=()=>printAs('qr');
window.addEventListener('beforeprint',prepare);window.addEventListener('afterprint',()=>{paperType='index';$('paper').replaceChildren()});
$('print').onclick=()=>printAs('index');
function applyRightsOverlay(payload){
 if(!payload||payload.outage===true){
  rightsState='outage';liveRestrictions=[];rebuildData();renderRightsOutage();return;
 }
 rightsState='ready';
 liveRestrictions=normalizeRestrictions(payload);
 rebuildData();
 if(!invalidLink)restore();
}
function fetchLiveRights(){
 if(!isLiveBrowser)return Promise.resolve();
 rightsState='loading';rebuildData();
 return fetch('/api/wisaa/archive/rights',{credentials:'same-origin',cache:'no-store'})
  .then(r=>{if(!r.ok)throw new Error('rights_http_'+r.status);return r.json()})
  .then(p=>{
   if(!p||typeof p!=='object'||!Array.isArray(p.restrictions))throw new Error('rights_malformed');
   applyRightsOverlay(p);
  })
  .catch(()=>{applyRightsOverlay({outage:true})});
}
window.wisaaArchiveApplyRights=applyRightsOverlay;
window.wisaaArchiveState=()=>({rightsState,count:data.length,restrictions:liveRestrictions.length});
if($('filtersPanel')&&typeof window.innerWidth==='number'&&window.innerWidth<=640)$('filtersPanel').open=false;
if($('themeToggle')&&typeof document.documentElement==='object'){
 const applyTheme=t=>{try{if(t==='dark'||t==='light')document.documentElement.dataset.theme=t;else delete document.documentElement.dataset.theme}catch{}};
 try{applyTheme(localStorage.getItem('wisaa_theme')||'')}catch{}
 $('themeToggle').onclick=()=>{
  const cur=document.documentElement.dataset?.theme;
  const next=cur==='dark'?'light':'dark';
  applyTheme(next);
  try{localStorage.setItem('wisaa_theme',next)}catch{}
 };
}
const updates=$('news-grade');
if(updates&&window.wisaaArchiveData.guides?.length){
 const guides=window.wisaaArchiveData.guides;
 for(const g of unique(guides.map(x=>x.grade)).sort((a,b)=>a-b))updates.add(new Option(grades[g],g));
 updates.onchange=()=>{
   const row=$('news-links');row.replaceChildren();
   for(const c of guides.filter(x=>x.grade===updates.value)){
    const a=el('a',row,c.subject);
    a.href='#'+new URLSearchParams({mode:'practice',grade:c.grade,term:'0',unit:c.key});
    a.onclick=()=>{$('news').open=false}
   }
 };
 updates.onchange()
}
renderResumeBar();
if(isLiveBrowser){fetchLiveRights();}
window.addEventListener('pageshow',e=>{if(e?.persisted)restore()});
window.addEventListener('popstate',restore);
window.addEventListener('hashchange',restore);restore()
})();
