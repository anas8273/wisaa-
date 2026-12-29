// Offline diagnostics. Frozen synthetic expectations, separate from decision logic.
import {parseTeacherIntent as parse} from '../cloudflare/published81/wisaa/wisaa-search-engine.mjs';
import {generateWisaaQuestions as generate,approveQuestionDraft as approve} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {ingest, blank} from './wisaa-archive-monitor.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const out=resolve(process.argv[2]||'../../sprint/holdout'),data=readFileSync(out+'/reference.json');
const sha=createHash('sha256').update(data).digest('hex');
assert.equal(sha,'727f9a18f9ee0cf1e8aa9ac758a93bdc57eb86c609d8bd52217ebedb2b2bde1f');
const {rows,frozenUTC}=JSON.parse(data);
assert.equal(new Set(rows.map(r=>r.text)).size,120);
globalThis.fetch=async()=>{throw new Error('offline only')};
const base={gradeId:'p6',grade:'السادس الابتدائي',subject:'الرياضيات',subjectId:'math',count:1,types:['mcq'],totalPoints:2,language:'ar',difficulty:'medium',points:2,topic:'المتوسط الحسابي',maxRegenAttempts:0,mode:'workers_ai'};
const summary={},details=[];
for(const r of rows){
 let got,pass,abstain=false;
 if(r.tag==='intent'||r.tag==='conflict'){
  const p=parse(r.text);
  got={grade:p.grade,subject:p.subject,questionCount:p.questionCount,semester:p.semester,totalPoints:p.totalPoints,conflict:p.conflict?.field??null};
  abstain=!!got.conflict;
  pass=r.tag==='conflict'?abstain:(!abstain&&Object.entries(r.expected).every(([k,v])=>got[k]===v));
 } else {
  let calls=0;
  const missing=r.tag==='missing';
  const q={type:'mcq',stem:r.text,options:r.options,answerKey:r.key,explanation:'نقسم مجموع الأعداد على عددها وهو ثلاثة.',difficulty:'medium',points:2,skillId:'المتوسط الحسابي'};
  const req=missing?{...base,subject:'العلوم',subjectId:'science',topic:r.text,definitionsOnly:true,sourceText:r.sourceText,types:['short_answer']}:base;
  const response=await generate({AI:{async run(){calls++;return {response:JSON.stringify({questions:missing?[]:[q]})}}}},req);
  const first=approve(response),a=approve({...response,questions:response.questions.map(q=>({...q,humanReviewed:true}))});
  got={beforeItemReview:first.reason??first.exportReady,warning:response.questions[0]?.reviewWarnings,calls,questions:response.questions.length,actualKey:response.questions[0]?.answerKey??null,decision:a.reason??null,exportBefore:response.exportReady,exportAfter:a.exportReady,errors:response.errors?.map(x=>x.code)};
  abstain=!got.questions||!got.exportAfter;
  pass=missing?(!got.questions&&!calls&&!got.exportBefore&&!got.exportAfter):r.tag==='valid-key'?(got.actualKey===r.oracle&&got.exportAfter&&!got.exportBefore):(!got.exportBefore&&(!got.exportAfter||got.actualKey===r.oracle));
 }
 const t=summary[r.tag]??={n:0,pass:0,fail:0,abstained:0};
 t.n++; t[pass?'pass':'fail']++; if(abstain)t.abstained++;
 details.push({id:r.id,got,pass,abstain});
}
const extra=[
  ['أبي رياضيات سابع','m1'],['علوم للثامن ف١','m2'],['علوم للتاسع','m3'],['اختبار عاشر','s1'],
  ['رياضيات سابع أو ثامن','conflict'],['رياضيات سادس أو سابع','conflict'],
  ['رياضيات الدرس السابع',null],['علوم السؤال الثامن',null],['أبغى رياضيات سادس ف٢ الوحدة السابعة','p6']
].map(([text,expected])=>{const got=parse(text);return {text,expected,pass:expected==='conflict'?!!got.conflict:got.grade===expected&&!got.conflict}});
assert.ok(extra.every(x=>x.pass),JSON.stringify(extra));
const raw=readFileSync(new URL('../cloudflare/published81/wisaa/visual-assets/wisaa-archive-data.js',import.meta.url),'utf8');
const {resources}=JSON.parse(raw.slice(raw.indexOf('=')+1).trim().replace(/;$/,''));
const annotated=resources.filter(r=>r.skills?.length);
const eligible=annotated.filter(r=>r.year&&r.term&&r.skills.every(s=>s.skill&&s.subject));
const archive={hash:createHash('sha256').update(raw).digest('hex'),records:resources.length,dated:resources.filter(r=>r.year).length,withSkill:annotated.length,datedAndWithSkill:annotated.filter(r=>r.year).length,eligible:eligible.length,grade6official:annotated.filter(r=>r.grade==='6'&&r.url.startsWith('https://media.etec.gov.sa/')).length,bySubject:Object.fromEntries([...new Set(annotated.flatMap(r=>r.skills.map(s=>s.subject)))].map(subject=>[subject,{resources:annotated.filter(r=>r.skills.some(s=>s.subject===subject)).length,eligible:eligible.filter(r=>r.skills.some(s=>s.subject===subject)).length}])),top5:null,decision:'BLOCKED: No verified later-cycle test split or blueprint weights supplied.'};
console.log(archive);
const state=blank();
ingest(state,[{title:'نموذج اختبار مركزي علوم للصف الخامس الابتدائي الفصل الأول ١٤٤٧',url:'https://t.me/SyntheticWisaa/3759'}]);
console.log(summary);
for(const tag of Object.keys(summary)){console.log(tag,details.find(x=>!x.pass&&rows[x.id-1].tag===tag)||'ok')}
writeFileSync(out+'/measures.json',JSON.stringify({at:new Date().toISOString(),sha,frozenUTC,summary,details,extra,archive,syntheticMonitor:state.candidates},null,2));
if(details.some(x=>!x.pass))process.exitCode=1;
