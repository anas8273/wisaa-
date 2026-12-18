// The complete bounded catalog gets a turn before any question repeats.
// The log stores opaque content fingerprints, not answers or learner results.
import {mathEvidenceGroups} from './math-semantic-equivalence.mjs';
import {scienceEvidenceGroups} from './reviewed-task-equivalence.mjs';
export function createQuestionSelection({storage,random=Math.random,now=Date.now,equivalenceGroups=[],scienceEquivalenceGroups=[]}={}){
 const HISTORY='nafs-question-rotation-v2',LIMIT=6000;
 const normalize=s=>String(s??'').normalize('NFKC').replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/\s+/g,' ').trim();
 const stable=value=>value&&typeof value==='object'?(Array.isArray(value)?value.map(stable):Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])]))):typeof value==='string'?normalize(value):value;
 const groupIndex=groups=>new Map(groups.flatMap(group=>group.map(id=>[id,group[0]])));
 const reviewedBySubject={math:groupIndex(equivalenceGroups),science:groupIndex(scienceEquivalenceGroups)};
 const reviewed=q=>(q.subject==='math'||q.subject==='science')&&reviewedBySubject[q.subject].get(q.id);
 const fingerprint=q=>reviewed(q)?JSON.stringify([q.grade,q.subject,'reviewed-equivalent-task',reviewed(q)]):JSON.stringify([q.grade,q.subject,q.passage||'',normalize(q.question),stable(q.stimulus||null)]);
 // Four independent FNV-style lanes keep history compact. This is a novelty
 // checksum, never an identity, security or correctness decision.
 function digest(text){let a=0x811c9dc5,b=0x9e3779b9,c=0x85ebca6b,d=0xc2b2ae35;for(let i=0;i<text.length;i++){const x=text.charCodeAt(i);a=Math.imul(a^x,16777619);b=Math.imul(b^x,2246822519);c=Math.imul(c^x,3266489917);d=Math.imul(d^x,668265263);}return[a,b,c,d].map(v=>(v>>>0).toString(16).padStart(8,'0')).join('');}
 const key=q=>digest(fingerprint(q));
 const skill=q=>normalize(q.skill||q.skillId||q.id),domain=q=>String(q.group||q.skill||'عام');
 let memory={},last=null,persistent=true;
 function read(){if(!storage||!persistent)return memory;try{const data=JSON.parse(storage.getItem(HISTORY)||'{}');if(data&&typeof data==='object'&&!Array.isArray(data)){memory=data;return data;}}catch{persistent=false;}return memory;}
 function history(path){const rows=read()[path],[grade,subject]=path.split('/');return Array.isArray(rows)?rows.filter(r=>r&&typeof r.id==='string'&&/^[a-f0-9]{32}$/.test(r.fingerprint)&&Number.isFinite(r.at)).slice(-LIMIT).map(row=>reviewed({subject,id:row.id})?{...row,fingerprint:key({id:row.id,grade,subject})}:row):[];}
 function uniqueRows(rows){const grouped=new Map(),ids=new Set();for(const q of rows){if(!q||typeof q.id!=='string'||ids.has(q.id)||!q.question||q.options?.length!==4||new Set(q.options.map(normalize)).size!==4||!Number.isInteger(q.correct)||q.correct<0||q.correct>3)continue;ids.add(q.id);const f=fingerprint(q),prior=grouped.get(f);if(!prior)grouped.set(f,{q,correct:normalize(q.options[q.correct]),conflict:false});else if(!(reviewed(q))&&prior.correct!==normalize(q.options[q.correct]))prior.conflict=true;}return [...grouped.values()].filter(r=>!r.conflict).map(r=>r.q);}
 function choose(rows,count){
  if(!Number.isInteger(count)||count<1||count>60)throw Error('عدد الأسئلة غير صحيح.');
  const unique=uniqueRows(rows);if(unique.length<count)throw Error('عدد الأسئلة الصحيحة المختلفة المتاحة أقل من المطلوب. اختر عددًا أقل.');
  const path=unique[0].grade+'/'+unique[0].subject;if(unique.some(q=>q.grade+'/'+q.subject!==path))throw Error('يجب اختيار صف ومادة واحدين.');
  const prior=history(path),rank=new Map(prior.map((r,i)=>[r.fingerprint,i+1]));
  const pool=unique.map(q=>({q,key:key(q),age:rank.get(key(q))||0,tie:random()}));
  const selected=[],used=new Set(),skills=new Map(),domains=new Map();
  while(selected.length<count){
   const available=pool.filter(r=>!used.has(r.key)),fresh=available.filter(r=>!r.age),eligible=fresh.length?fresh:available;
   eligible.sort((a,b)=>(skills.get(skill(a.q))||0)-(skills.get(skill(b.q))||0)||(domains.get(domain(a.q))||0)-(domains.get(domain(b.q))||0)||a.age-b.age||a.tie-b.tie||a.q.id.localeCompare(b.q.id));
   const row=eligible[0];if(!row)throw Error('تعذّر اختيار أسئلة مختلفة.');selected.push(row.q);used.add(row.key);skills.set(skill(row.q),(skills.get(skill(row.q))||0)+1);domains.set(domain(row.q),(domains.get(domain(row.q))||0)+1);
  }
  const ordered=[];for(const q of selected){if(ordered.includes(q))continue;if(q.passage)ordered.push(...selected.filter(x=>x.passage===q.passage&&!ordered.includes(x)));else ordered.push(q);}
  last={keys:ordered.map(key).sort().join('|'),repeatedCount:ordered.filter(q=>rank.has(key(q))).length,available:unique.length,unseenRemaining:pool.filter(r=>!r.age&&!used.has(r.key)).length,historyKnown:true};return ordered;
 }
 function remember(rows){if(!rows.length)return false;const path=rows[0].grade+'/'+rows[0].subject;if(rows.some(q=>q.grade+'/'+q.subject!==path))return false;const old=read(),existing=history(path),keys=new Set(rows.map(key));memory={...old,[path]:[...existing.filter(r=>!keys.has(r.fingerprint)),...rows.map(q=>({id:q.id,fingerprint:key(q),at:now()}))].slice(-LIMIT)};
  try{const raw=JSON.stringify(memory);if(!storage)throw Error('no_storage');storage.setItem(HISTORY,raw);persistent=storage.getItem(HISTORY)===raw;return persistent;}catch{persistent=false;return false;}
 }
 function summary(rows){const known=last?.keys===rows.map(key).sort().join('|');return{count:rows.length,domains:[...new Set(rows.map(domain))].map(name=>({name,count:rows.filter(q=>domain(q)===name).length})),skills:new Set(rows.map(skill)).size,method:'full-catalog-novelty-then-balanced-skills',officialWeights:false,historyScope:'this-browser',persistent,...(known?last:{historyKnown:false,repeatedCount:null})};}
 return Object.freeze({choose,remember,summary,fingerprint,uniqueRows});
}
export const selectionScript='(()=>{let storage;try{storage=window.localStorage;}catch{}window.NafsSelection=('+createQuestionSelection.toString()+')({storage,equivalenceGroups:'+JSON.stringify(mathEvidenceGroups)+',scienceEquivalenceGroups:'+JSON.stringify(scienceEvidenceGroups)+'});})();';
