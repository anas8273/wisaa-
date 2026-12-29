// Private operator tool. No deploy hook, public route, learner data, AI or library writes.
// Telegram: dedicated opt-in Bot API events only. Never crawl t.me or dereference submissions.
import {createHash, randomUUID} from 'node:crypto';
import {open, rename, readFile, unlink, stat, link} from 'node:fs/promises';
import {parseArgs} from 'node:util';
import {realpathSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';

const host='https://www.mnhaji.com';
const watches=[
  host+'/',
  host+'/aimtihan-riadiaat-sadis/',
  host+'/aikhtibar-eulum-sadis/',
  host+'/اختبار-رياضيات-سادس-الفصل-الاول/'
];
// Explicit aliases confirmed in the source review. No redirects are followed.
const aliases=new Map([['40779',watches[1]],['40662',watches[2]],['15373',watches[3]]]);
function canonical(value){
  const u=new URL(value);
  return u.origin===host&&aliases.has(u.searchParams.get('p'))?new URL(aliases.get(u.searchParams.get('p'))).href:value;
}
const hash=v=>createHash('sha256').update(v).digest('hex');
const plain=s=>s.normalize('NFKC').toLowerCase().replace(/[\u061c\u0640\u064b-\u065f\u0670\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,'')
  .replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)&15)).replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/[^\p{L}\d]+/gu,' ').trim();
const publishers={
 'www.mnhaji.com':'منهجي','almanahj.com':'المناهج السعودية','media.etec.gov.sa':'هيئة تقويم التعليم والتدريب',
 'www.ajabatkum.com':'إجاباتكم','www.madti.net':'مادتي','www.madty.net':'مادتي','www.almualm.com':'المعلم التعليمي',
 'www.wajibati.net':'واجباتي','www.moe.gov.sa':'وزارة التعليم','moe.gov.sa':'وزارة التعليم'
};
const unique=a=>[...new Set(a)];
const types=[['nafes',/(?:^| )نافس(?: |$)/],['diagnostic',/تشخيص|قبلي/],['central',/مركزي/],
  ['periodic',/فتري|الفتره|منتصف|شهري|دوري/],['final',/نهائي|ختامي/],['summary',/تلخيص|ملخص/]];
const subjects=[
 ['التجويد للتحفيظ',/تجويد/],['المهارات الحياتية والأسرية',/مهارات (?:ال)?حياتيه/],
 ['التربية الفنية',/تربيه (?:ال)?فنيه/],['التربية البدنية',/تربيه (?:ال)?بدنيه/],
 ['علم البيئة',/علم (?:ال)?بيئه/],['التفسير',/(?:^| )(?:ال)?تفسير(?: |$)/],
 ['التاريخ',/(?:^| )التاريخ(?: |$)/],['اللياقة والثقافة الصحية',/لياقه (?:و)?(?:ال)?ثقافه الصحيه/],
 ['الهندسة',/(?:^| )الهندسه(?: |$)/],['علم البيانات',/علم (?:ال)?بيانات/],
 ['علوم الأرض والفضاء',/علوم (?:ال)?ارض والفضاء/],['الجغرافيا',/جغرافيا/],['الفقه ١',/(?:^| )(?:ال)?فقه 1(?: |$)/],
 ['رياضيات',/رياضيات/],['علوم',/(?:^| )(?:ال)?علوم(?! (?:ال)?ارض والفضاء)(?: |$)/],['لغتي',/لغتي|اللغه العربيه/],
  ['قراءة',/قراءه|المقروء/],['اللغة الإنجليزية',/انجليزي|english/],['الدراسات الاجتماعية',/اجتماعي/],
  ['الدراسات الإسلامية',/اسلامي/],['المهارات الرقمية',/مهارات (?:ال)?رقمي/],
  ['التقنية الرقمية',/تقنيه (?:ال)?رقمي/],['المواطنة الرقمية',/مواطنه (?:ال)?رقمي/],
  ['أحياء',/(?:^| )(?:ال)?احياء(?: |$)/],['كيمياء',/كيمياء/],['فيزياء',/فيزياء/],
  ['مبادئ القانون',/مبادئ القانون/],['الإدارة المالية',/اداره (?:ال)?مالي/],
  ['مبادئ الاقتصاد',/مبادئ الاقتصاد/],['مبادئ الإدارة',/مبادئ الاداره(?! المالي)/],
  ['التفكير الناقد',/تفكير الناقد|تفكير ناقد/],['الكتابة الوظيفية والإبداعية',/كتابه الوظيفيه|كتابه وظيفيه/]];
const grades=['اول','ثاني','ثالث','رابع','خامس','سادس'];
// Individually reviewed references, input metadata only. No new fetch targets.
const reviewPins=Object.freeze({
  "7aaae48ac98a7960403edf05cd1bdf050456715599b0cd1b34e023401be08774": "www.wajibatis.com",
  "d89744688d78fbc58763b18dd576468d00b410e481e3ba89d5a288db1ae555e4": "wajibi.net",
  "5fcdfd56173371379987dbbd56e47a2223e572aca115ee5ee49e2b7b80f6f6ff": "salisedu.com",
  "2cc756ace3643bd9f8e990f190e5898c28296a8737072482124259b8bc377ed6": "salisedu.com",
  "0e70c076fa092e2ba276c66f82dea027bb408d7baf0c04bd7ed4909d51f63964": "www.wajibatis.com",
  "7ca3eab7997bbef7e56f26077da8e6c9d801a723bd2dedcdc4ed2e7930d9fb82": "eduschool40.blog",
  "3c3e3c144c90d75c3efc517574b6f3e5fdbddf59db66020568536a34c2673636": "wajibi.net",
  "03d9a3e863b3cbe3878b6ffcfa1484ff4cd49646b5866e47df0940b71d43b357": "wajibi.net",
  "983f0691d32255bbcc10dcb9b36378017fb778e2c8690a4e91ad6fb2dd5215c8": "akhtbarati.com",
  "ad40f9ec7b6dcdad3422499dd4f07c64e03ccb20ae674b40f50412b7d5b3b049": "www.wajibatis.com",
  "f5bb28bca547c312ec876404dc9a33082d96c1d5b6e1cec8223d7237d81f3599": "salisedu.com"
});
function publicLink(value){
  if(typeof value!=='string'||value.length>650||/[\s\\\x00-\x1f]/.test(value)) return null;
  try{
    const u=new URL(value);
    if(u.protocol!=='https:'||u.port||u.password||u.username||u.href.length>650) return null;
    if(/%(?:2f|5c|2e|00)/i.test(u.pathname)||/(?:^|\/)\.{1,2}(?:\/|$)/.test(value))return null;
    if(u.hash&&(!/\.pdf$/i.test(u.pathname)||!/^#page=[1-9]\d{0,3}$/.test(u.hash)))return null;
    if(u.hostname==='t.me'){
      if(!/^\/[A-Za-z][A-Za-z0-9_]{3,31}\/[1-9]\d{0,10}$/.test(u.pathname)||u.search||/^\/(?:joinchat|share|proxy|login|contact)\//i.test(u.pathname)) return null;
      u.pathname=u.pathname.toLowerCase();return {url:u.href,publisher:'تيليجرام · '+u.pathname.split('/')[1]};
    }
    const pin=reviewPins[hash(u.href)];
    if(pin===u.hostname)return {url:u.href,publisher:pin};
    if(!Object.hasOwn(publishers,u.hostname))return null;
    const path=decodeURIComponent(u.pathname);
    if(!/^\/[\p{L}\p{M}0-9_\/.=-]*$/u.test(path)||/\/\/|\.\.|\.(?:zip|exe|js|html?)$/i.test(path))return null;
    const wp=/^\/wp-content\/uploads\/20\d{2}\/(?:0[1-9]|1[0-2])\/[\p{L}\p{M}0-9_-]+\.pdf$/iu.test(path);
    if(['www.madty.net','www.almualm.com'].includes(u.hostname)&&!wp)return null;
    if(u.hostname==='www.ajabatkum.com'&&!wp&&!/^\/[\p{L}\p{M}0-9_-]+\/$/u.test(path))return null;
    if(u.hostname==='www.madti.net'&&path!=='/diagnostic-pre-test-english-sixth-grade-primary-first-semester/')return null;
    const versioned=u.hostname==='almanahj.com'&&/^\/download_grade_sa\/(?:[1-9]|1[012])\/[0-9a-f]{32}\/\d{1,14}\.pdf$/.test(path)&&u.search==='?v=1';
    if(u.search&&!versioned&&!(u.origin==='https://www.mnhaji.com'&&u.pathname==='/'&&/^\?p=\d{1,10}$/.test(u.search)))return null;
    if(path==='/'&&!u.search)return null;
    return {url:u.href,publisher:publishers[u.hostname]};
  }catch{return null;}
}
function infer(text){
  const years=unique([...text.matchAll(/(?<!\d)14[0-9]{2}(?!\d)/g)].map(m=>m[0]));
  const terms=unique([...text.matchAll(/(?:^| )(?:ف ?|(?:ال)?(?:ترم|فصل) (?:الدراسي )?(?:ال)?)(اول|ثاني|ثالث|[123])(?= |$)/g)].map(m=>Number(m[1])||grades.indexOf(m[1])+1));
  const numeric=[...text.matchAll(/(?:^| )(?:لل|ال)?صف (\d{1,2})(?: (?:ال)?(ابتدائي|متوسط|ثانوي))?(?= |$)/g)].map(([,num,stage])=>{
    const n=Number(num);
    if(!n||n>12||stage&&n>(stage==='ابتدائي'?6:3))return null;
    return String(n+(stage==='متوسط'?6:stage==='ثانوي'?9:0));
  });
  const named=[...text.matchAll(/(?:^| )(?:ال)?(اول|ثاني|ثالث|رابع|خامس|سادس) (?:ال)?(ابتدائي|متوسط|ثانوي)(?= |$)/g)].map(m=>{
    const ix=grades.indexOf(m[1])+1;
    return ix>3&&m[2]!=='ابتدائي'?null:String(ix+({ابتدائي:0,متوسط:6,ثانوي:9}[m[2]]));
  });
  const classes=unique([...numeric,...named]);
  const kinds=types.filter(([,re])=>re.test(text)).map(([id])=>id);
  const topics=subjects.filter(([,re])=>re.test(text)).map(([id])=>id);
  const only=a=>a.length===1?a[0]:null;
  return {year:only(years),term:only(terms),grade:only(classes),subject:only(topics),type:only(kinds)||'unknown',
    ambiguous:classes.includes(null)||[years,terms,classes,kinds,topics].some(a=>a.length>1)};
}
const mask={title:'مادة محجوبة',url:'',publisher:'',type:'unknown',year:null,term:null,grade:null,subject:null};
const labels={central:'مركزي',periodic:'فتري',final:'نهائي',diagnostic:'تشخيصي',nafes:'نافس',summary:'ملخص',unknown:'مورد'};
export function blank(){
  return {schema:'wisaa.watch/1',mode:'private-review-only',candidates:[],changes:[],sources:{},updatedAt:null};
}
// A structured index supplies editor metadata, never evidence of rights or approval.
// Only labels from the product vocabulary survive. Raw messages, notes and keys stay out.
const knownSubjects=new Set([...subjects.map(([id])=>id),'متعدد المواد','كيمياء','فيزياء','أحياء','علوم الأرض والفضاء','التفكير الناقد','التربية البدنية','اللغة العربية','المهارات الحياتية والأسرية','إدارة الأعمال والقانون']);
const kindNames={practice:'تدريب',past:'سابق بحسب المصدر',key:'مفتاح إجابة',summary:'ملخص'};
function catalogEntry(r){
  if(!r||typeof r.title!=='string'||typeof r.type!=='string'||!Object.hasOwn(labels,r.type)||
     typeof r.kind!=='string'||!Object.hasOwn(kindNames,r.kind)||(r.type==='summary')!==(r.kind==='summary')||
     typeof r.grade!=='string'||!/^(?:[1-9]|1[012])$/.test(r.grade)||!knownSubjects.has(r.subject)||
     ![null,1,2,3].includes(r.term)||!(r.year===null||typeof r.year==='string'&&/^14\d{2}$/.test(r.year)))return null;
  const {type,grade,year,term,subject,kind}=r;
  return {type,grade,year,term,subject,kind};
}
// Rights from incoming metadata can only restrict use. This review queue
// never grants a license. Subsequent web or bot observations cannot restore one.
const actions=['link','copy','distribution','automation','training'];
function deniedActions(entry){
  if(entry.private||entry.ownerId)return actions;
  const blocked=new Set();
  const keys={
    link:['link','reference','linkAllowed','canLink'],
    distribution:['distribute','distribution','download','redistribute','canDistribute','canDownload'],
    copy:['copy','reproduce'],automation:['automation','automatedUse','ai','retrieve'],training:['training','train']
  };
  const prohibited=new Set(['withdrawn','revoked','blocked','rejected','denied','conflict','pending','pending_review','expired','unknown','unverified','suspended','false','0']);
  const stopped=value=>value===false||value===0||(typeof value==='string'&&prohibited.has(value.trim().toLowerCase()));
  const disallowed=(rights,key)=>Object.hasOwn(rights,key)&&(rights[key]==null||stopped(rights[key]));
  for(const rights of [entry.rights,entry.permissions,entry]){
    if(stopped(rights)||stopped(rights?.status)||rights?.blocked||rights?.withdrawn||rights?.revoked)return actions;
    if(rights&&typeof rights==='object'){
      for(const [action,fields] of Object.entries(keys)){
        if(fields.some(key=>disallowed(rights,key)))blocked.add(action);
      }
    }
  }
  return blocked.has('link')?actions:actions.filter(action=>blocked.has(action));
}
// A withdrawal may precede the first title or refer to a different page of
// the same PDF. Store only a source digest and restrictive decisions. Never
// accept permissions from a crawl, even when the URL is re-observed later.
const sourceDigest=url=>hash(canonical(publicLink(url)?.url||url).split('#')[0]);
function effectiveDenials(state,url,prior){
  const held=state.restrictions?.[sourceDigest(url)]?.denied;
  return actions.filter(key=>prior?.denied?.includes(key)||held?.includes(key));
}
function rememberRestrictions(state,entry,now){
  const denied=deniedActions(entry);
  if(!denied.length)return;
  const source=publicLink(entry.url);
  if(!source)return;
  const digest=sourceDigest(source.url);
  const registry=state.restrictions??={};
  const prior=registry[digest];
  if(prior&&denied.every(key=>prior.denied.includes(key)))return;
  const combined=actions.filter(key=>denied.includes(key)||prior?.denied.includes(key));
  registry[digest]={denied:combined,at:now,version:(prior?.version??0)+1};
  (state.restrictionHistory??=[]).push({digest,...registry[digest]});
}
function scopeTopic(a,b){
  // Some historical labels are broader families than the actual course.
  // Flag these for review while keeping the original title and assignment.
  return [['التقنية الرقمية','المهارات الرقمية'],['التجويد للتحفيظ','الدراسات الإسلامية'],['علم البيئة','علوم'],['التاريخ','الدراسات الاجتماعية']].some(([topic,course])=>a===topic&&b===course);
}
function contradictsSubject(a,b){
  if(!a||!b||a===b||b==='متعدد المواد')return false;
  // For primary Arabic the catalogue also uses the course name "لغتي".
  return !(['اللغة العربية','لغتي'].includes(a)&&['اللغة العربية','لغتي'].includes(b));
}
export function archivePolicy(index,state){
  const byId=new Map(state.candidates.map(row=>[row.id,row]));
  return Object.fromEntries(index.resources.map(entry=>{
    const origin=publicLink(entry.url);
    const item=origin&&byId.get('watch-'+hash(canonical(origin.url)).slice(0,24));
    if(!item||item.answerKeyOnly||item.kind==='key'||item.status==='rejected'||effectiveDenials(state,origin.url,item).includes('link'))return [entry.id,'blocked'];
    if(item.status==='conflict'||entry.review==='conflict')return [entry.id,'conflict'];
    if(item.topicReview)return [entry.id,'topic-review'];
    return [entry.id,item.status==='duplicate'?'duplicate':'link-only'];
  }));
}
// Build from an already curated catalogue only. The monitor may suppress
// or qualify existing links. It cannot add a new public resource or grant
// access to copied files, answer keys, or document bodies.
export function projectArchive(approved,state){
  const policy=archivePolicy(approved,state);
  const rows=new Map(state.candidates.map(r=>[r.id,r]));
  const resources=[];
  for(const r of approved.resources){
    if(r.kind==='key'||r.private||r.ownerId||deniedActions(r).includes('link')||['blocked','conflict'].includes(policy[r.id]))continue;
    const status=policy[r.id], item=rows.get('watch-'+hash(canonical(publicLink(r.url).url)).slice(0,24));
    // Never forward unknown flags, copied bytes, keys, or grants into the learner bundle.
    const source={rights:'link-only'};
    for(const key of ['id','title','url','type','grade','subject','subjects','term','year','kind','publisher','note','solutions','checked','proof','editionCE','questionCount','tags','skills','language','hasKey','review','unconfirmed','period','track','historical','proofPage','verifiedPage','noAutomation']){
      if(Object.hasOwn(r,key))source[key]=r[key];
    }
    if(['duplicate','topic-review'].includes(status))source.review=status;
    if(effectiveDenials(state,r.url,item).includes('automation')||deniedActions(r).includes('automation'))source.noAutomation=true;
    if(item.paperHash)source.contentHash=item.paperHash;
    resources.push(source);
  }
  return {...approved,resources};
}
export function ingest(state,records,now=new Date().toISOString()){
  const fromIndex=Array.isArray(records?.resources);
  if(fromIndex)records=records.resources;
  if(!Array.isArray(records)||records.length>2000)throw Error('input_shape');
  const rows=new Map(state.candidates.map(row=>[row.id,row]));
  const titles=new Map();
  for(const row of rows.values())if(row.status!=='rejected')titles.set(row.fingerprint,row.id);
  const stats={new:0,edited:0,repeat:0,rejected:0,ignored:0};
  for(const entry of records){
    if(entry)rememberRestrictions(state,entry,now);
    if(entry?.kind==='key' && typeof entry.url==='string' && !entry.title){
      const link=publicLink(entry.url);
      const prior=link&&rows.get('watch-'+hash(canonical(link.url)).slice(0,24));
      if(prior) prior.answerKeyOnly=true;
    }
    // A withdrawal can arrive without a second copy of the headline.
    if(entry&&deniedActions(entry).length&&(typeof entry.title!=='string'||!entry.title.trim()||entry.title.length>4500||fromIndex&&!catalogEntry(entry))){
      const origin=publicLink(entry.url);
      const old=origin&&rows.get('watch-'+hash(canonical(origin.url)).slice(0,24));
      if(!old){stats.ignored++;continue}
      const denied=effectiveDenials(state,origin.url,old);
      if(!denied.some(k=>!old.denied?.includes(k))){stats.repeat++;continue}
      const previousHash=old.versionHash,previousVersion=old.version,previousYear=old.year;
      old.denied=denied;old.versionHash=hash(JSON.stringify([previousHash,denied]));old.version++;old.updatedAt=now;
      if(denied.includes('link')){
        Object.assign(old,mask,{status:'rejected'});delete old.subjectsForReview;delete old.proposal;delete old.topicReview;delete old.similarTo;delete old.postYear;
        old.reason='سُحب حق الإحالة. المواد التي سبق تنزيلها خارج تحكم الفهرس.';
        stats.rejected++;titles.delete(old.fingerprint)
      }
      state.changes.push({id:old.id,at:now,previousYear,previousVersion,previousHash,status:old.status});
      stats.edited++;continue;
    }
    if(!entry||typeof entry.title!=='string'||entry.title.length>4500||!entry.title.trim()){stats.ignored++;continue;}
    const declared=fromIndex?catalogEntry(entry):null;
    if(fromIndex&&!declared){stats.ignored++;continue;}
    const source=publicLink(entry.url);
    if(!source){stats.ignored++;continue;}
    const text=plain(entry.title);
    // Opt-in metadata only. Never persist verbatim document headers or assume access rights.
    const malformed=entry.headerText!=null&&(typeof entry.headerText!=='string'||entry.headerText.length>800);
    const header=malformed?'':plain(entry.headerText||'');
    const compact=(text+' '+header).replace(/ /g,'');
    const id='watch-'+hash(canonical(source.url)).slice(0,24),old=rows.get(id);
    // Keep answer keys visible to editors, suppress their URLs even when an old
    // student catalogue is replayed. A key classification is not a revocation.
    if (entry.kind==='key' && old) old.answerKeyOnly=true;
    const denied=effectiveDenials(state,source.url,old);
    const suppliedHash=entry.contentSha256||entry.fileSha256||entry.contentHash;
    const paperHash=typeof suppliedHash==='string'&&/^[0-9a-f]{64}$/i.test(suppliedHash)?suppliedHash.toLowerCase():old?.paperHash;
    const risk=denied.includes('link')||malformed||entry.blocked===true||/تسريب|مسرب|غيرمصرح|ممنوعالنشر|سريجدا|اختبارالغد|اختباربكره|قبلالاختباربساع|leaked/.test(compact)
      || /\d{9}|@|https?:|[<>]/i.test(entry.title+' '+(malformed?'':entry.headerText||''))||/\d{9}/.test(compact);
    // A paper year and the year advertised by the publisher are distinct.
    // Read only an explicit attribution in a checked editorial note, never an arbitrary date.
    const years=declared&&entry.checked===true&&typeof entry.note==='string'&&entry.note.length<=4500
      ?unique([...plain(entry.note).matchAll(/(?:^| )يذكر (?:وصف )?الناشر (14\d{2})(?!\d)/g)].map(m=>m[1])):[];
    const announced=plain(String(entry.postYear||(years.length===1&&years[0])||old?.postYear||''));
    const fingerprint=hash(text);
    const metadataHash=hash(JSON.stringify([fingerprint,announced,risk,...(paperHash?[paperHash]:[]),entry.eventVersion||null,...(declared?[declared]:[]),...(header?[hash(header)]:[])]));
    const versionHash=denied.length?hash(JSON.stringify([metadataHash,denied])):metadataHash;
    const onlyRestriction=old&&metadataHash===(old.metadataHash||old.versionHash);
    if(old?.versionHash===versionHash){stats.repeat++;continue;}
    if(!declared&&!old&&!risk&&!/اختبار|امتحان|نماذج|نموذج|نافس|ملخص|تجميع|تشخيص|مراجعه/.test(text)){stats.ignored++;continue;}
    const {ambiguous,...inferred}=infer(text);
    const inner=header?infer(header):null;
    const fields=declared||inferred;
    // Preserve the discrepancy. The proposed header classification is a
    // review aid, never automatic publication or proof of authenticity.
    const proposal=inner&&!inner.ambiguous&&inner.type!=='unknown'?{
      type:inner.type,grade:inner.grade,subject:inner.subject,term:inner.term,year:inner.year,
      source:'header',reason:'الترويسة تصف الورقة مباشرة. طابقها بالأصل قبل الاعتماد.'
    }:null;
    const differs=(a,b)=>['grade','term','year','type','subject'].some(k=>
      a[k]!=null&&b[k]!=null&&a[k]!=='unknown'&&b[k]!=='unknown'&&a[k]!==b[k]);
    const conflictInside=!!inner&&(inner.ambiguous||differs(inner,fields)||differs(inner,inferred));
    const topicReview=declared&&scopeTopic(inferred.subject,declared.subject);
    const inconsistent=declared&&(['year','grade','term'].some(k=>inferred[k]!=null&&inferred[k]!==declared[k])
      || (!topicReview&&contradictsSubject(inferred.subject,declared.subject))
      || (inferred.type!=='unknown'&&inferred.type!==declared.type));
    const mismatch=years.some(y=>y!==announced)||(announced&&(!/^14\d\d$/.test(announced)||announced!==fields.year));
    const duplicate=titles.get(fingerprint);
    let status='pending',reason='تحقق من نوع الورقة وسنتها وحقوقها قبل الإضافة.';
    if(risk){
      status='rejected';reason=denied.includes('link')?'سُحب حق الإحالة. لا يتيح المنع استرجاع نسخ سبق تنزيلها.':'مؤشر تسريب أو بيانات خاصة أو محتوى غير مأمون. حُجب المصدر.';
      stats.rejected++;
     }else if(conflictInside){
      status='conflict';reason='تختلف ترويسة الورقة عن بيانات المصدر أو تجمع أكثر من تصنيف. راجع الأصل.';
    }else if(onlyRestriction){
      status=old.status;reason=old.reason;
    }else if(old||ambiguous||mismatch||inconsistent){
      status='conflict';
      reason=inconsistent?'تختلف بيانات العنوان عن بيانات الفهرس.':mismatch?'تختلف سنوات الإحالة والمصدر أو غابت إحداهما.':ambiguous?'العنوان يجمع أكثر من نوع أو مادة أو سنة.':'تغيّرت بيانات المصدر. يلزم فحص النسخة الجديدة.';
    }else if(duplicate){
      status='duplicate';reason='عنوان مطابق في مصدر آخر. قارن الورقتين قبل احتسابهما.';
    }
    const proposed=proposal&&!declared?Object.fromEntries(Object.keys(fields).map(k=>[k,k==="type"?proposal.type:fields[k]??proposal[k]])):fields;
    const title=[declared&&kindNames[declared.kind],proposed.type!=='summary'||!declared?labels[proposed.type]:null,proposed.subject,proposed.grade&&'الصف '+proposed.grade,proposed.term&&'ف'+proposed.term,proposed.year&&proposed.year+'هـ'].filter(Boolean).join(' · ');
    const row={id,...(risk?mask:{title,...source,...proposed}),reason,status,
      ...(old?.answerKeyOnly||entry.kind==='key'?{answerKeyOnly:true}:{}),
      version:(old?.version||0)+1,firstSeen:old?.firstSeen||now,updatedAt:now,
      fingerprint,metadataHash,versionHash,rights:'link-review-only',trainable:false,
      ...(!risk&&status==='conflict'?{subjectsForReview:{title:inferred.subject,field:declared?.subject,header:inner?.subject}}:{}),
      ...(paperHash?{paperHash}:{}),
      ...(!risk&&topicReview?{topicReview:inferred.subject}:{}),
      ...(denied.length?{denied}:{}),
      ...(!risk&&proposal?{proposal}:{}),
      ...(status==='duplicate'?{similarTo:onlyRestriction?old.similarTo:duplicate}:{}),
      ...(!risk&&/^14\d\d$/.test(announced)?{postYear:announced}:{})};
    if(old){
      if(titles.get(old.fingerprint)===id)titles.delete(old.fingerprint);
      state.changes.push({id,at:now,previousVersion:old.version,previousYear:old.year,previousHash:old.versionHash,status});
    }
    rows.set(id,row);
    if(!risk)titles.set(fingerprint,id);
    stats[old?'edited':'new']++;
  }
  state.candidates=[...rows.values()];
  // Multiple approved observations may identify the same bytes. Retain
  // provenance per channel while propagating withdrawals to every alias.
  const papers=new Map();
  for(const item of state.candidates)if(item.paperHash){
    if(!papers.has(item.paperHash))papers.set(item.paperHash,[]);
    papers.get(item.paperHash).push(item)
  }
  for(const items of papers.values())if(items.length>1){
    const denied=actions.filter(a=>items.some(item=>item.denied?.includes(a)));
    for(const item of items){
      if(denied.some(a=>!item.denied?.includes(a))){
        const previousHash=item.versionHash,previousYear=item.year,previousVersion=item.version;
        item.denied=denied;item.version++;item.updatedAt=now;
        item.versionHash=hash(JSON.stringify([previousHash,denied]));
        if(denied.includes('link')){
          Object.assign(item,mask,{status:'rejected'});delete item.subjectsForReview;delete item.proposal;delete item.similarTo;delete item.postYear;delete item.topicReview;
        }else if(item.status!=='rejected')item.status='conflict';
        item.reason='تغيّرت حقوق نسخة مطابقة. راجع الإحالات ولا تُعد إتاحة الملف.';
        state.changes.push({id:item.id,at:now,previousVersion,previousYear,previousHash,status:item.status});
      }
      if(item.status==='pending'){
        item.status='duplicate';item.similarTo=items.find(x=>x.id!==item.id).id;
        item.reason='نسخة مطابقة بالبصمة من إحالة أخرى. لا تُحسب مرتين.';
      }
    }
  }
  const seen=new Map();
  for(const item of state.candidates){
    if(item.status==='rejected')continue;
    if(item.status==='duplicate'){
      const other=rows.get(item.similarTo);
      if(!other||other.status==='rejected'||(other.fingerprint!==item.fingerprint&&(!item.paperHash||item.paperHash!==other.paperHash))){
        item.status='conflict';delete item.similarTo;
        item.reason='تغيّرت الإحالة المشابهة أو حُجبت. أعد فحص هذه الورقة بصورة مستقلة.';
      }
    }
    const prior=seen.get(item.fingerprint);
    if(!prior){seen.set(item.fingerprint,item);continue;}
    for(const target of [prior,item])if(target.status==='pending'||target.status==='duplicate'){
      target.status='duplicate';target.similarTo=(target===prior?item:prior).id;
      target.reason='عنوان مطابق لإحالة أخرى. قارن الصف والفصل والسنة والورقتين، فقد تكونان مختلفتين.';
    }
  }
  state.updatedAt=now;
  state.cycles=[...(state.cycles||[]).slice(-99),{at:now,size:records.length,...stats}];
  return stats;
}

// Strict subset. Unknown robots directives or ambiguous directives fail closed.
function allowed(robots,path){
  let scoped=false,matched=false;
  for(const raw of robots.split(/\r?\n/)){
    const line=raw.split('#')[0].trim();
    if(!line)continue;
    const [key,...rest]=line.split(':');const k=key.trim().toLowerCase(),v=rest.join(':').trim();
    if(k==='user-agent'){scoped=true;if(v==='*'||v.toLowerCase()==='wisaaarchive')matched=true;}
    else if(k==='disallow'&&v){
      if(!scoped||/[*$%]/.test(v)||path.startsWith(v))return false;
    }else if(!['allow','disallow','sitemap'].includes(k))return false;
  }
  return matched;
}
async function limited(res,max){
  if(!res?.ok||!res.body||Number(res.headers.get('content-length'))>max)throw Error('http_or_limit');
  const chunks=[];let bytes=0;
  for await(const chunk of res.body){bytes+=chunk.length;if(bytes>max)throw Error('size');chunks.push(chunk);}
  return Buffer.concat(chunks).toString('utf8');
}
async function page(url,kind,send){
  const res=await send(url,{headers:{'user-agent':'WisaaArchive/1.0'},redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!res.headers.get('content-type')?.toLowerCase().startsWith(kind))throw Error('type');
  if(/noindex|nofollow|noarchive|none/i.test(res.headers.get('x-robots-tag')||''))throw Error('restricted');
  const body=await limited(res,1_000_000);
  if(kind==='text/html'&&/<meta\b(?=[^>]{0,800}robots)[^>]{0,800}(?:noindex|nofollow|noarchive|none)/i.test(body))throw Error('restricted');
  return body;
}
function clean(value){return value.replace(/<[^>]{0,400}>/g,' ').replace(/&(?:nbsp|amp|#\d{1,6});/g,' ').replace(/\s+/g,' ').trim();}
export async function watchWeb(send=fetch){
  const robots=await page(host+'/robots.txt','text/plain',send);
  const items=[];let blocked=0;
  for(const url of watches){
    const path=decodeURIComponent(new URL(url).pathname);
    if(!allowed(robots,path)){blocked++;continue;}
    try{
      const html=await page(new URL(url).href,'text/html',send);
      const count=items.length;
      if(path==='/'){
        for(const m of html.matchAll(/<a\s[^>]{0,1200}?\bhref\s*=\s*["']([^"']{1,600})["'][^>]{0,800}>([\s\S]{1,500}?)<\/a\s*>/gi)){
          const title=clean(m[2]);
          if(!/اختبار|امتحان|ملخص|تجميع/.test(title))continue;
          try{
            const link=new URL(m[1],host);
            if(link.origin===host&&publicLink(link.href)&&!watches.some(w=>new URL(w).href===canonical(link.href)))
              items.push({title,url:link.href});
          }catch{}
          if(items.length>=80)break;
        }
      }else{
        const title=clean(html.match(/<h1\b[^>]{0,250}>([\s\S]{1,500}?)<\/h1>/i)?.[1]||'');
        if(title)items.push({title,url});
      }
      if(count===items.length)blocked++;
    }catch{blocked++;}
  }
  return {items,blocked};
}

// No subscriptions, webhooks, or outgoing messages. Use only on a dedicated authorized bot.
// The offset for the next poll is committed atomically together with the review queue.
export async function watchBot({token,channelId,channel,offset=0},send=fetch){
  if(!/^\d{4,16}:[a-zA-Z0-9_-]{25,120}$/.test(token||'')||!/^\-100\d{5,15}$/.test(channelId||'')
    || !/^[a-zA-Z][a-zA-Z0-9_]{3,31}$/.test(channel||'')||!Number.isSafeInteger(offset)||offset<0)throw Error('bot_configuration');
  const res=await send('https://api.telegram.org/bot'+token+'/getUpdates',{method:'POST',redirect:'error',
    signal:AbortSignal.timeout(15000),headers:{'content-type':'application/json'},
    body:JSON.stringify({offset,timeout:6,limit:50,allowed_updates:['channel_post','edited_channel_post']})});
  const data=JSON.parse(await limited(res,2_000_000));
  if(data.ok!==true||!Array.isArray(data.result))throw Error('bot_result');
  let next=offset;const items=[];
  for(const update of data.result){
    const post=update.channel_post||update.edited_channel_post;
    if(!Number.isSafeInteger(update.update_id)||update.update_id<offset)continue;
    next=Math.max(update.update_id+1,next);
    if(post?.chat?.type!=='channel'||String(post.chat.id)!==channelId||post.chat.username?.toLowerCase()!==channel.toLowerCase()
      ||!Number.isSafeInteger(post.message_id)||post.message_id<1)continue;
    const url='https://t.me/'+channel+'/'+post.message_id;
    if(post.has_protected_content||post.forward_origin||!(post.text||post.caption)){
      if(update.edited_channel_post)items.push({url,title:'محجوب',blocked:true});
      continue;
    }
    // Do not dereference the outbound links in a post, even when they look educational.
    const body=post.text||post.caption;
    if(typeof body!=='string'||body.length>4500)continue;
    const title=body.replace(/https?:\/\/[^\s<>]+/ig,' ').replace(/@[A-Za-z][A-Za-z0-9_]{3,31}(?!\w)/g,' ').trim();
    if(title)items.push({title,url,eventVersion:post.edit_date||null});
    else if(update.edited_channel_post)items.push({url,title:'محجوب',blocked:true});
  }
  return {items,offset:next};
}
async function load(file,max){
  if((await stat(file)).size>max)throw Error('state_too_large');
  return JSON.parse(await readFile(file,'utf8'));
}
export async function cycle({state:file,input,web,bot},send=fetch){
  if(!file?.endsWith('.json')||(!input&&!web&&!bot))throw Error('usage');
  const lock=await open(file+'.lock','wx',0o600);
  const temp=file+'.'+randomUUID()+'.tmp';
  try{
    let state;
    try{state=await load(file,12_000_000);}catch(e){if(e.code!=='ENOENT')throw e;state=blank();}
    if(state.schema!=='wisaa.watch/1'||!Array.isArray(state.candidates)||!Array.isArray(state.changes)||!state.sources)throw Error('invalid_store');
    const stats={};
    if(input)stats.input=ingest(state,await load(input,2_000_000));
    if(web){
      if(web!=='authorized')throw Error('web_permission');
      try{
        const {items,blocked}=await watchWeb(send);
        stats.web={...ingest(state,items),blocked,ok:blocked===0};
      }catch{stats.web={ok:false,error:'web_unavailable_or_disallowed'};}
    }
    if(bot){
      if(bot!=='authorized')throw Error('bot_permission');
      const token=process.env.WISAA_BOT_TOKEN,channel=process.env.WISAA_CHANNEL,channelId=process.env.WISAA_CHANNEL_ID;
      const scope=hash([token?.split(':')[0],channel,channelId].join('|'));
      if(state.sources.telegram&&state.sources.telegram.scope!==scope)throw Error('scope_changed');
      try{
        const result=await watchBot({token,channel,channelId,offset:state.sources.telegram?.offset??0},send);
        stats.bot=ingest(state,result.items);
        state.sources.telegram={scope,offset:result.offset};
      }catch{stats.bot={ok:false,error:'bot_unavailable_or_unconfigured'};}
    }
    const bytes=JSON.stringify(state,null,2)+'\n';
    if(Buffer.byteLength(bytes)>12_000_000)throw Error('review_capacity');
    const out=await open(temp,'wx',0o600);
    try{await out.writeFile(bytes);await out.sync();}finally{await out.close();}
    await rename(temp,file);
    return stats;
  }finally{await lock.close();await unlink(file+'.lock');}
}
// Standalone offline projection. Never overwrites a previous learner file.
// A reviewer decides when a fresh asset can replace a previous publication.
export async function projectLearnerIndex(stateFile,output){
  if(!stateFile?.endsWith('.json')||!output?.endsWith('.js'))throw Error('usage');
  const input=await load(stateFile,12_000_000);
  if(input.schema!=='wisaa.watch/1'||!Array.isArray(input.candidates)||!input.candidates.length)throw Error('invalid_store');
  const raw=(await readFile(new URL('../cloudflare/published81/wisaa/visual-assets/wisaa-archive-data.js',import.meta.url),'utf8')).trim();
  const prefix='window.wisaaArchiveData=';
  if(!raw.startsWith(prefix)||!raw.endsWith(';'))throw Error('invalid_archive');
  const catalogue=JSON.parse(raw.slice(prefix.length,-1)),approved=projectArchive(catalogue,input);
  const content=prefix+JSON.stringify(approved)+';\n';
  const temp=output+'.'+randomUUID()+'.tmp';
  const writer=await open(temp,'wx',0o600);
  try{
    try{await writer.writeFile(content);await writer.sync()}finally{await writer.close()}
    await link(temp,output)
  }finally{await unlink(temp)}
  return {before:catalogue.resources.length,after:approved.resources.length,sha256:hash(content)};
}
const escapeHtml=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function reviewCard(item){
  const subjects=item.subjectsForReview||{};
  const fields=[['حقل المادة',subjects.field],['عنوان المصدر',subjects.title],['ترويسة الورقة',subjects.header]];
  return '<article><b>معلّق للمراجعة</b><h2>'+escapeHtml(item.title)+'</h2><p>'+escapeHtml(item.reason)+'</p><dl>'+
    fields.map(([k,v])=>'<dt>'+k+'</dt><dd>'+escapeHtml(v||'غير محدد')+'</dd>').join('')+
    '</dl><small>طابق الأصل قبل التصنيف. لن يظهر المورد في الفهرس أو التصدير.</small></article>';
}
export function reviewPage(cards){
  return '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>مراجعة تعارضات الأرشيف</title><style>body{background:#eef5f5;color:#123d45;font:1rem/1.7 system-ui;padding:3vw}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr));gap:1rem}article{background:white;border-radius:1rem;padding:1.5rem}dl{display:grid;grid-template-columns:1fr 1fr}dd{font-weight:bold}b{color:#86500b}h2{font-size:1.1rem}</style><h1>وِساع · مراجعة تعارضات الأرشيف</h1><main>'+cards.join('')+'</main></html>';
}
async function run(){
  const {values:opts}=parseArgs({options:{review:{type:'string'},projection:{type:'string'},state:{type:'string'},input:{type:'string'},web:{type:'string'},bot:{type:'string'},
    cycles:{type:'string',default:'1'},minutes:{type:'string',default:'60'}}});
  if(opts.review){
    if(opts.input||opts.web||opts.bot||opts.projection||!opts.review.endsWith('.html'))throw Error('separate_review_step');
    const state=await load(opts.state,12_000_000);
    if(state.schema!=='wisaa.watch/1')throw Error('invalid_store');
    const cards=state.candidates.filter(x=>x.status==='conflict').map(reviewCard);
    const writer=await open(opts.review,'wx',0o600);
    try{await writer.writeFile(reviewPage(cards))}finally{await writer.close()}
    console.log(JSON.stringify({conflicts:cards.length}));return
  }
  if(opts.projection){
    if(opts.input||opts.web||opts.bot)throw Error('separate_projection_step');
    console.log(JSON.stringify(await projectLearnerIndex(opts.state,opts.projection)));return
  }
  const n=Number(opts.cycles),minutes=Number(opts.minutes);
  if(!Number.isInteger(n)||n<1||n>96||!Number.isInteger(minutes)||minutes<15||minutes>1440)throw Error('invalid_schedule');
  for(let i=0;i<n;i++){
    const result=await cycle(opts);
    console.log(JSON.stringify({cycle:i+1,...result}));
    if(result.web?.ok===false||result.bot?.ok===false){process.exitCode=2;break;}
    if(i+1<n)await wait(minutes*60000);
  }
}
function invokedDirectly(){
  if(!process.argv[1])return false;
  if(import.meta.url===pathToFileURL(process.argv[1]).href)return true;
  try{return import.meta.url===pathToFileURL(realpathSync(process.argv[1])).href;}catch{return false;}
}
if(invokedDirectly()){
  run().catch(e=>{console.error('Monitor stopped safely.',e.code==='EEXIST'?'Review the single-writer lock.':'Check inputs, permissions and queue integrity.');process.exitCode=1;});
}

// Private preview adapter. Caller provides its trusted, scoped grant registry and
// files. A URL or a crawler record never grants permission. No remote fetches.
export async function archiveFileResponse({id,approved,readState,readGrant,readFile}){
  const headers={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"};
  const unavailable=()=>new Response('غير متاح',{status:404,headers});
  async function authorize(){
    const state=await readState();
    const entries=approved.resources.filter(x=>x.id===id);
    if(entries.length!==1)return null;
    const r=entries[0],projected=projectArchive({resources:entries},state).resources[0];
    if(!projected||projected.review||!projected.contentHash||deniedActions(r).some(k=>['distribution','copy'].includes(k)))return null;
    const item=state.candidates.find(x=>x.id==='watch-'+hash(canonical(publicLink(r.url).url)).slice(0,24));
    if(!item||effectiveDenials(state,r.url,item).some(k=>['distribution','copy'].includes(k)))return null;
    const grant=await readGrant(id);
    if(grant?.id!==id||deniedActions(grant).some(k=>['link','copy','distribution'].includes(k))||grant.url!==r.url||grant.contentHash!==projected.contentHash||grant.distribution!==true||grant.copy!==true||grant.revoked||!Number.isFinite(grant.expires)||grant.expires<=Date.now())return null;
    return projected.contentHash;
  }
  try{
    const expected=await authorize();if(!expected)return unavailable();
    const data=Buffer.from(await readFile(expected));
    if(hash(data)!==expected||!data.subarray(0,5).equals(Buffer.from('%PDF-'))||await authorize()!==expected)return unavailable();
    return new Response(data,{headers:{...headers,'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="wisaa.pdf"'}});
  }catch{return unavailable()}
}
