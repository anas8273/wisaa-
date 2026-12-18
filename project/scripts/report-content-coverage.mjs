// Read-only content coverage & quality report for the question/activity banks
// actually served. Loads the assembled server bank exactly like
// scripts/check-content-complete.mjs (worker-v46 bank + registerAdditionalQuestions),
// plus the built static JSON under dist/client/__review81_static__/.
// It never writes outside docs/nafes-audit/ and never mutates source files.
// Usage: node scripts/report-content-coverage.mjs [output.json]
import fs from 'node:fs/promises';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {build} from 'esbuild';

const root=path.resolve(import.meta.dirname,'..');
const output=path.resolve(process.argv[2]||path.join(root,'docs/nafes-audit/content-coverage-20261125.json'));
const staticRoot=path.join(root,'dist/client/__review81_static__');

// ---------- 1. Load the assembled bank (same approach as release checks) ----------
const entry="import './cloudflare/published81/modules/growth-entry.js';"+
 "import {nafsQuestionBank as questions,nafsActivityBank as units} from './cloudflare/published81/modules/worker-v46.js';"+
 "import {registerAdditionalQuestions,additionalCatalog,applyContentCorrections,extendQuestionResponse} from './cloudflare/published81/question-variety.mjs';"+
 "import {reviewedOptionEvidence} from './cloudflare/published81/reviewed-distractors.mjs';"+
 "import {outcomeCoverageCatalog} from './cloudflare/published81/outcome-coverage-catalog.mjs';"+
 "registerAdditionalQuestions(questions,units);"+
 "export {questions,units,additionalCatalog,reviewedOptionEvidence,outcomeCoverageCatalog,applyContentCorrections,extendQuestionResponse};";
const compiled=await build({stdin:{contents:entry,resolveDir:root},write:false,bundle:true,platform:'node',format:'esm',logLevel:'silent',
 plugins:[{name:'coverage-audit-env',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'empty-env',namespace:'audit'}));b.onLoad({filter:/.*/,namespace:'audit'},()=>({contents:'export const env={};'}));}}]});
const {questions,units,additionalCatalog,reviewedOptionEvidence,outcomeCoverageCatalog,applyContentCorrections,extendQuestionResponse}=
 await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));

// ---------- 2. Static served layers + passages ----------
const readJson=async f=>JSON.parse(await fs.readFile(f,'utf8'));
const passages={};
const staticLayers={};
async function walk(dir){for(const e of await fs.readdir(dir,{withFileTypes:true})){const f=path.join(dir,e.name);if(e.isDirectory()){if(!['vendor','fonts','brand'].includes(e.name))await walk(f);}else if(e.name.endsWith('.json')){let j;try{j=await readJson(f);}catch{continue;}if(j&&typeof j==='object'){if(j.passages&&typeof j.passages==='object')Object.assign(passages,j.passages);if(Array.isArray(j.questions))staticLayers[path.relative(staticRoot,f).replaceAll('\\','/')]=j;}}}}
await walk(staticRoot);

// ---------- 3. Normalization ----------
const AR_DIGITS='٠١٢٣٤٥٦٧٨٩',FA_DIGITS='۰۱۲۳۴۵۶۷۸۹';
function norm(s){return String(s??'').normalize('NFKC')
 .replace(/[٠-٩]/g,c=>AR_DIGITS.indexOf(c)).replace(/[۰-۹]/g,c=>FA_DIGITS.indexOf(c))
 .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g,'').replace(/\u0640/g,'')
 .replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/ؤ/g,'و').replace(/ئ/g,'ي')
 .replace(/[\u200c-\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/[−–—]/g,'-').replace(/٫/g,'.').replace(/٬/g,',')
 .replace(/[«»"'“”‘’()\[\]{}:؛;،,.؟?!…\-]/g,' ').replace(/\s+/g,' ').trim().toLowerCase();}
// Option/number normalization keeps signs, decimal points, fractions and brackets.
function normKeep(s){return String(s??'').normalize('NFKC')
 .replace(/[٠-٩]/g,c=>AR_DIGITS.indexOf(c)).replace(/[۰-۹]/g,c=>FA_DIGITS.indexOf(c))
 .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g,'').replace(/\u0640/g,'')
 .replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/ؤ/g,'و').replace(/ئ/g,'ي')
 .replace(/[\u200c-\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/[−–]/g,'-').replace(/٫/g,'.').replace(/٬/g,',').replace(/،/g,',')
 .replace(/\s+/g,' ').trim();}
const numless=s=>norm(s).replace(/\d+(?:[.,/]\d+)*/g,'#');
const tokens=s=>new Set(norm(s).split(' ').filter(Boolean));
function jaccard(a,b){if(!a.size&&!b.size)return 1;let i=0;for(const t of a)if(b.has(t))i++;return i/(a.size+b.size-i);}
const stimText=st=>!st?'':st.type==='table'?[st.caption,...(st.columns||[]),...(st.rows||[]).flat()].join(' '):st.type==='image'?(st.alt||st.src||''):JSON.stringify(st);

// ---------- 4. Per-question facts ----------
const ALLOWED={g3:['math','reading'],g6:['math','reading','science'],g9:['math','reading','science']};
const figureSet=new Set(Object.keys(additionalCatalog.figures||{}));
const P0=[],P1=[],P2=[];
const issue=(list,id,code,detail)=>list.push({id,code,detail});
const byId=new Map();
const idDupes=[];for(const q of questions){if(byId.has(q.id))idDupes.push(q.id);byId.set(q.id,q);}
for(const id of idDupes)issue(P0,id,'duplicate_question_id','Same id appears twice in the assembled bank');

function feedbackState(q){
 if(Object.hasOwn(reviewedOptionEvidence,q.id)){
  const r=reviewedOptionEvidence[q.id],p=q.passage?passages[q.passage]:null;
  const ok=q.question===r.question&&q.correct===r.correct&&JSON.stringify(q.options)===JSON.stringify(r.options)&&
   JSON.stringify(q.stimulus??null)===JSON.stringify(r.stimulus??null)&&Boolean(q.passage)===(r.passage!==null&&r.passage!==undefined)&&
   (!q.passage||((p?.title??null)===(r.passageTitle??null)&&(p?.body??null)===r.passage))&&
   Array.isArray(r.reasons)&&r.reasons.length===q.options.length&&r.reasons.every(x=>typeof x==='string'&&x.trim());
  if(ok)return 'reviewed';
  const why=[];if(q.question!==r.question)why.push('stem');if(q.correct!==r.correct)why.push('correct');if(JSON.stringify(q.options)!==JSON.stringify(r.options))why.push('options');if(JSON.stringify(q.stimulus??null)!==JSON.stringify(r.stimulus??null))why.push('stimulus');if(q.passage&&((p?.body??null)!==r.passage||(p?.title??null)!==(r.passageTitle??null)))why.push('passage');if(!q.passage&&r.passage)why.push('passage-presence');if(!Array.isArray(r.reasons)||r.reasons.length!==q.options.length)why.push('reasons-length');
  return 'stale:'+why.join('+');
 }
 if(q.generation)return 'generated';
 return 'none';
}
function numericValue(s){const m=normKeep(s).replace(/,/g,'').replace(/\s+/g,'').match(/^([+-]?\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?))?$/);if(!m)return null;return Number(m[1])/(m[2]?Number(m[2]):1);}
// Very small independent arithmetic oracle: "ما ناتج a op b؟"
function printedBinary(q){if(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/.test(q.question))return null;const s=String(q.question).normalize('NFKC').replace(/[٠-٩]/g,c=>AR_DIGITS.indexOf(c)).replace(/[\u064B-\u065F\u200e\u200f\u2066-\u2069]/g,'').replace(/−/g,'-');
 const m=s.match(/^\s*ما\s+ناتج\s+\(?([+-]?\d+(?:\.\d+)?)\)?\s*([+\-×÷x*])\s*\(?([+-]?\d+(?:\.\d+)?)\)?\s*[؟?]\s*$/);if(!m)return null;const a=Number(m[1]),b=Number(m[3]);
 return {'+':a+b,'-':a-b,'×':a*b,'x':a*b,'*':a*b,'÷':a/b}[m[2]];}

const facts=[];
const imageChecks={total:0,svgInline:0,fileExists:0,missing:[]};
for(const q of questions){
 const f={id:q.id,grade:q.grade,subject:q.subject,group:q.group||'(بدون مجال)',skill:q.skill||'(بدون مهارة)',
  reassessment:q.reassessment===true,origin:q.origin||'legacy-unlabelled',hasExplanation:Boolean(String(q.explanation??'').trim()),
  hasHint:Boolean(String(q.hint??'').trim()),feedback:feedbackState(q),stimulus:q.stimulus?.type||(q.passage?'passage':'text-only'),
  difficulty:q.difficultyEstimate??q.difficulty??q.level??null,cognitive:q.cognitiveDemand??q.cognitiveDemandEstimate??null,
  outcome:Boolean(q.officialOutcomeIds?.length||q.officialIndicatorRefs?.length||q.provenance?.outcomeCode||q.generation?.outcomeCode),
  passage:q.passage||null};
 if(typeof f.difficulty==='object'&&f.difficulty)f.difficulty=JSON.stringify(f.difficulty);
 if(typeof f.cognitive==='object'&&f.cognitive)f.cognitive=f.cognitive.level??f.cognitive.label??JSON.stringify(f.cognitive);
 facts.push(f);
 // scope rule
 if(!(ALLOWED[q.grade]||[]).includes(q.subject))issue(P0,q.id,'invalid_grade_subject',q.grade+'/'+q.subject+' (g3 has no science in Nafes 2026)');
 // answer key sanity
 const opts=Array.isArray(q.options)?q.options:[];
 if(!Array.isArray(q.options))issue(P0,q.id,'options_not_array','');
 if(opts.length!==4)issue(P1,q.id,'options_count_not_4',String(opts.length));
 if(!Number.isInteger(q.correct)||q.correct<0||q.correct>=opts.length)issue(P0,q.id,'correct_index_out_of_range',String(q.correct)+' / '+opts.length);
 opts.forEach((o,i)=>{if(typeof o!=='string'||!o.trim())issue(P0,q.id,'empty_option','index '+i);});
 const no=opts.map(o=>normKeep(o).replace(/\s+/g,''));if(new Set(no).size!==no.length)issue(P0,q.id,'duplicate_options',JSON.stringify(opts));
 const nv=opts.map(numericValue);for(let a=0;a<nv.length;a++)for(let b=a+1;b<nv.length;b++)if(nv[a]!==null&&nv[b]!==null&&Math.abs(nv[a]-nv[b])<1e-9&&no[a]!==no[b])issue(P0,q.id,'numerically_equivalent_options',opts[a]+' = '+opts[b]);
 if(!String(q.question??'').trim())issue(P0,q.id,'empty_stem','');
 if(!f.hasExplanation)issue(P2,q.id,'missing_explanation','');
 const pb=printedBinary(q);if(pb!==null&&pb!==undefined){const v=numericValue(opts[q.correct]);if(v===null||Math.abs(v-pb)>1e-8)issue(P0,q.id,'printed_arithmetic_wrong_key',q.question+' → key '+opts[q.correct]+' expected '+pb);}
 if(/جميع ما سبق|كل ما سبق|لا شيء مما سبق|جميع الإجابات/.test(opts.join('|')))issue(P2,q.id,'all_none_of_above_option',opts.join(' | '));
 // passage & media
 if(q.passage&&!passages[q.passage])issue(P0,q.id,'missing_passage',q.passage);
 if(q.stimulus?.type==='image'){imageChecks.total++;const src=String(q.stimulus.src||'');
  if(figureSet.has('/'+src)){imageChecks.svgInline++;}
  else if(src&&existsSync(path.join(staticRoot,src))){imageChecks.fileExists++;}
  else{imageChecks.missing.push({id:q.id,src});issue(P0,q.id,'missing_image_file',src);}
  if(!String(q.stimulus.alt||'').trim())issue(P2,q.id,'image_without_alt',src);}
 if(q.stimulus?.type==='table'&&(!Array.isArray(q.stimulus.rows)||!q.stimulus.rows.length))issue(P1,q.id,'empty_table_stimulus','');
 if(f.feedback.startsWith('stale'))issue(P1,q.id,'option_feedback_stale_hidden',f.feedback);
 if(q.referenceQuestionId&&!byId.has(q.referenceQuestionId))issue(P1,q.id,'missing_reference_anchor',q.referenceQuestionId);
}

// ---------- 5. Duplicate detection ----------
// exact = same scope + normalized stem + passage + normalized stimulus + same normalized option set
const exactKey=q=>JSON.stringify([q.grade,q.subject,norm(q.question),q.passage||'',norm(stimText(q.stimulus)),[...(q.options||[]).map(normKeep)].sort()]);
const parent=new Map();const find=x=>{while(parent.get(x)!==x){parent.set(x,parent.get(parent.get(x)));x=parent.get(x);}return x;};
const union=(a,b)=>{a=find(a);b=find(b);if(a!==b)parent.set(b,a);};
const parentT=new Map();const findT=x=>{while(parentT.get(x)!==x){parentT.set(x,parentT.get(parentT.get(x)));x=parentT.get(x);}return x;};
const unionT=(a,b)=>{a=findT(a);b=findT(b);if(a!==b)parentT.set(b,a);};
for(const q of questions){parent.set(q.id,q.id);parentT.set(q.id,q.id);}
const exactGroups=new Map();for(const q of questions){const k=exactKey(q);if(!exactGroups.has(k))exactGroups.set(k,[]);exactGroups.get(k).push(q.id);}
const exactDupGroups=[...exactGroups.values()].filter(g=>g.length>1);
for(const g of exactDupGroups)for(const id of g.slice(1)){union(g[0],id);unionT(g[0],id);}
const exactRep=new Map();for(const g of exactGroups.values())for(const id of g)exactRep.set(id,g[0]);
// conflicting keys: same stem+passage+stimulus+option set but different correct option text
const conflictKeys=[];for(const g of exactDupGroups){const keys=new Set(g.map(id=>normKeep(byId.get(id).options[byId.get(id).correct])));if(keys.size>1){conflictKeys.push(g);for(const id of g)issue(P0,id,'same_item_conflicting_keys',g.join(','));}}
// same stem (+passage+stimulus) but different options
const stemGroups=new Map();for(const q of questions){const k=JSON.stringify([q.grade,q.subject,norm(q.question),q.passage||'',norm(stimText(q.stimulus))]);if(!stemGroups.has(k))stemGroups.set(k,[]);stemGroups.get(k).push(q.id);}
const sameStemDiffOptions=[...stemGroups.values()].filter(g=>g.length>1&&new Set(g.map(id=>exactRep.get(id))).size>1);
// near-duplicates within grade/subject/skill: Jaccard >= 0.85 on stem+stimulus tokens, same passage
const nearPairs=[],templatePairs=[];
const bySkill=new Map();for(const q of questions){const k=[q.grade,q.subject,q.group,q.skill].join('|');if(!bySkill.has(k))bySkill.set(k,[]);bySkill.get(k).push(q);}
const tokCache=new Map(questions.map(q=>[q.id,tokens(q.question+' '+stimText(q.stimulus))]));
const tmplCache=new Map(questions.map(q=>[q.id,numless(q.question+' '+stimText(q.stimulus))]));
for(const list of bySkill.values())for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){
 const a=list[i],b=list[j];if((a.passage||'')!==(b.passage||''))continue;if(exactRep.get(a.id)===exactRep.get(b.id))continue;
 const sim=jaccard(tokCache.get(a.id),tokCache.get(b.id));
 const numOnly=tmplCache.get(a.id)===tmplCache.get(b.id)&&norm(a.question+stimText(a.stimulus))!==norm(b.question+stimText(b.stimulus));
 if(sim>=0.85){union(a.id,b.id);unionT(a.id,b.id);nearPairs.push({a:a.id,b:b.id,similarity:+sim.toFixed(3),numbersOnly:numOnly,stemA:a.question.slice(0,140),stemB:b.question.slice(0,140)});}
 else if(numOnly){unionT(a.id,b.id);templatePairs.push({a:a.id,b:b.id,similarity:+sim.toFixed(3),stemA:a.question.slice(0,140),stemB:b.question.slice(0,140)});}
}
// cross-skill exact stems (same stem appears under different skills) — taxonomy risk
const crossSkill=[];{const m=new Map();for(const q of questions){const k=JSON.stringify([q.grade,q.subject,norm(q.question),q.passage||'',norm(stimText(q.stimulus))]);if(!m.has(k))m.set(k,new Set());m.get(k).add(q.group+' / '+q.skill);}
 for(const [k,v] of m)if(v.size>1){const [g,s,stem]=JSON.parse(k);crossSkill.push({grade:g,subject:s,stem:stem.slice(0,120),skills:[...v]});}}

// ---------- 6. Aggregation ----------
const inc=(o,k,n=1)=>{o[k]=(o[k]||0)+n;return o;};
function summarize(list){
 const tr=list.filter(f=>!f.reassessment),ra=list.filter(f=>f.reassessment);
 const uniq=(arr,fn)=>new Set(arr.map(f=>fn(f.id))).size;
 const o={total:list.length,training:tr.length,reassessment:ra.length,
  uniqueExact:uniq(list,id=>exactRep.get(id)),uniqueNear:uniq(list,find),uniqueTemplate:uniq(list,findT),
  uniqueTrainingNear:uniq(tr,find),uniqueTrainingTemplate:uniq(tr,findT),uniqueReassessmentNear:uniq(ra,find),
  explanation:list.filter(f=>f.hasExplanation).length,hint:list.filter(f=>f.hasHint).length,
  feedbackReviewed:list.filter(f=>f.feedback==='reviewed').length,feedbackGenerated:list.filter(f=>f.feedback==='generated').length,
  feedbackStale:list.filter(f=>f.feedback.startsWith('stale')).length,feedbackNone:list.filter(f=>f.feedback==='none').length,
  outcomeMapped:list.filter(f=>f.outcome).length,stimulus:{},origin:{},difficulty:{},cognitive:{}};
 for(const f of list){inc(o.stimulus,f.stimulus);inc(o.origin,f.origin);if(f.difficulty!==null)inc(o.difficulty,String(f.difficulty));if(f.cognitive!==null)inc(o.cognitive,String(f.cognitive));}
 o.feedbackCoveragePct=+(100*(o.feedbackReviewed+o.feedbackGenerated)/Math.max(1,o.total)).toFixed(1);
 return o;
}
const groupBy=(arr,fn)=>{const m=new Map();for(const x of arr){const k=fn(x);if(!m.has(k))m.set(k,[]);m.get(k).push(x);}return m;};
const overall=summarize(facts);
const scopes=Object.fromEntries([...groupBy(facts,f=>f.grade+'/'+f.subject)].sort().map(([k,v])=>[k,summarize(v)]));
const domains=[...groupBy(facts,f=>[f.grade,f.subject,f.group].join('|'))].map(([k,v])=>{const [grade,subject,group]=k.split('|');return{grade,subject,group,skills:new Set(v.map(f=>f.skill)).size,...summarize(v)};}).sort((a,b)=>(a.grade+a.subject+a.group).localeCompare(b.grade+b.subject+b.group,'ar'));
// activity coverage per question
const unitByQ=new Map();for(const u of units)for(const id of u.questionIds||[]){if(!unitByQ.has(id))unitByQ.set(id,new Set());for(const m of u.modes||[])unitByQ.get(id).add(m);}
const skills=[...groupBy(facts,f=>[f.grade,f.subject,f.group,f.skill].join('|'))].map(([k,v])=>{const [grade,subject,group,skill]=k.split('|');const s=summarize(v);const modes=new Set();for(const f of v)for(const m of unitByQ.get(f.id)||[])modes.add(m);
 return{grade,subject,group,skill,...s,interactionModes:[...modes].sort(),inActivityUnits:v.filter(f=>unitByQ.has(f.id)).length};}).sort((a,b)=>(a.grade+a.subject+a.group+a.skill).localeCompare(b.grade+b.subject+b.group+b.skill,'ar'));

// gaps: fewer than 5 unique (near-dup collapsed) training items
const gaps=skills.filter(s=>s.uniqueTrainingNear<5).map(s=>({grade:s.grade,subject:s.subject,group:s.group,skill:s.skill,uniqueTrainingNear:s.uniqueTrainingNear,uniqueTrainingTemplate:s.uniqueTrainingTemplate,training:s.training,reassessment:s.reassessment,total:s.total,
 priority:s.uniqueTrainingNear<=1?'P1':s.uniqueTrainingNear<=3?'P2':'P3'}))
 .sort((a,b)=>a.uniqueTrainingNear-b.uniqueTrainingNear||a.uniqueTrainingTemplate-b.uniqueTrainingTemplate||b.reassessment-a.reassessment||(a.grade+a.subject).localeCompare(b.grade+b.subject));
// template-heavy skills: many items but few templates
const templateHeavy=skills.filter(s=>s.training>=10&&s.uniqueTrainingTemplate<5).map(s=>({grade:s.grade,subject:s.subject,skill:s.skill,training:s.training,uniqueTrainingNear:s.uniqueTrainingNear,uniqueTrainingTemplate:s.uniqueTrainingTemplate}));
const scopeSkillDepth=Object.fromEntries(Object.keys(scopes).map(sc=>{const rows=skills.filter(s=>s.grade+'/'+s.subject===sc);return[sc,{skills:rows.length,skillsBelow5:rows.filter(s=>s.uniqueTrainingNear<5).length,skillsWithoutReassessment:rows.filter(s=>s.reassessment===0).length,skillsWithoutActivity:rows.filter(s=>!s.interactionModes.length).length}];}));

// ---------- 7. Activities / interaction types ----------
const games=await readJson(path.join(staticRoot,'games-data.json')).catch(()=>({}));
const unitRows=units.map(u=>({id:u.id,grade:u.grade,subject:u.subject,kind:u.kind,modes:u.modes||[],questions:(u.questionIds||[]).length,packId:u.packId||null}));
const activity={units:units.length,byKind:{},byMode:{},byScopeMode:{},issues:[]};
for(const u of unitRows){inc(activity.byKind,u.kind);for(const m of u.modes){inc(activity.byMode,m);activity.byScopeMode[u.grade+'/'+u.subject]??={};inc(activity.byScopeMode[u.grade+'/'+u.subject],m);}}
const unitIdSeen=new Set();
for(const u of units){
 if(unitIdSeen.has(u.id))activity.issues.push({id:u.id,code:'duplicate_unit_id'});unitIdSeen.add(u.id);
 if(!(ALLOWED[u.grade]||[]).includes(u.subject))activity.issues.push({id:u.id,code:'invalid_grade_subject'});
 if(!u.modes?.length)activity.issues.push({id:u.id,code:'no_modes'});
 for(const id of u.questionIds||[]){const q=byId.get(id);if(!q)activity.issues.push({id:u.id,code:'unknown_question',detail:id});else if(q.grade!==u.grade||q.subject!==u.subject)activity.issues.push({id:u.id,code:'cross_scope_question',detail:id});}
 if((u.questionIds||[]).length&&new Set(u.questionIds).size!==u.questionIds.length)activity.issues.push({id:u.id,code:'repeated_question_in_unit'});
 if(u.packId){const key={match:'matches',order:'orders',error:'errors',evidence:'evidence'}[u.kind];if(!games[key]?.find(p=>(p.id||p.passage)===u.packId))activity.issues.push({id:u.id,code:'missing_game_pack',detail:u.packId});}
 if(u.passage&&!passages[u.passage])activity.issues.push({id:u.id,code:'missing_unit_passage',detail:u.passage});
}
for(const i of activity.issues)issue(i.code.startsWith('unknown')||i.code.startsWith('missing')||i.code==='invalid_grade_subject'?P0:P1,i.id,'activity_'+i.code,i.detail||'');
activity.questionsInAnyUnit=facts.filter(f=>unitByQ.has(f.id)).length;
activity.trainingQuestionsNotInAnyUnit=facts.filter(f=>!f.reassessment&&!unitByQ.has(f.id)).length;
activity.gamePacks=Object.fromEntries(Object.entries(games).filter(([,v])=>Array.isArray(v)).map(([k,v])=>[k,{packs:v.length,byScope:v.reduce((o,p)=>inc(o,(p.grade||'?')+'/'+(p.subject||'?')),{})}]));
const legacyActivities=await readJson(path.join(staticRoot,'activities.json')).catch(()=>null);
if(legacyActivities)activity.staticActivitiesJson={count:legacyActivities.activities?.length||0,byType:(legacyActivities.activities||[]).reduce((o,a)=>inc(o,a.type||a.kind||a.mode||'?'),{})};

// ---------- 8. Static layers vs bank ----------
const layerReport={};
for(const [name,j] of Object.entries(staticLayers)){
 const copy=structuredClone(j.questions);try{applyContentCorrections(copy);}catch(e){/* boundary guards may reject partial layers */}
 let notInBank=0,keyMismatch=[],optionMismatch=0,stemMismatch=0;const scopesL={};
 for(const q of copy){inc(scopesL,(q.grade||'?')+'/'+(q.subject||'?'));const b=byId.get(q.id);if(!b){notInBank++;continue;}
  if(Array.isArray(q.options)&&Number.isInteger(q.correct)&&normKeep(q.options[q.correct])!==normKeep(b.options[b.correct]))keyMismatch.push(q.id);
  if(JSON.stringify(q.options)!==JSON.stringify(b.options))optionMismatch++;if(q.question!==b.question)stemMismatch++;}
 for(const id of keyMismatch)issue(name.startsWith('question-expansion/')?P2:P1,id,'static_layer_key_differs_from_server_bank',name+(name.startsWith('question-expansion/')?' (raw pre-correction file; not referenced by any client/server JS)':''));
 layerReport[name]={questions:j.questions.length,scopes:scopesL,notInServerBank:notInBank,keyTextMismatchVsBank:keyMismatch,optionTextMismatchVsBank:optionMismatch,stemMismatchVsBank:stemMismatch};
}
const reassessJson=staticLayers['reassessment.json'];
const servedReassessJson=reassessJson?extendQuestionResponse('/reassessment.json',structuredClone(reassessJson)):null;
const reassessIds=new Set((servedReassessJson?.questions||[]).map(q=>q.id));
const staticReassessIds=new Set((reassessJson?.questions||[]).map(q=>q.id));
const reassessmentConsistency={reassessmentJsonQuestions:reassessIds.size,staticReassessmentJsonQuestions:staticReassessIds.size,bankFlaggedReassessment:facts.filter(f=>f.reassessment).length,
 flaggedButNotInJson:facts.filter(f=>f.reassessment&&!reassessIds.has(f.id)).length,inJsonButNotFlagged:[...reassessIds].filter(id=>byId.get(id)&&byId.get(id).reassessment!==true).length,
 skillGroups:reassessJson?.skillGroups?.length||0};

// ---------- 9. Outcome mapping ----------
const outcome={catalogSkills:(outcomeCoverageCatalog.skills||[]).length,catalogQuestions:(outcomeCoverageCatalog.questions||[]).length,
 bySource:{officialOutcomeIds:facts.filter((f,i)=>questions[i].officialOutcomeIds?.length).length,officialIndicatorRefs:facts.filter((f,i)=>questions[i].officialIndicatorRefs?.length).length,provenanceOutcomeCode:questions.filter(q=>q.provenance?.outcomeCode).length,generationOutcomeCode:questions.filter(q=>q.generation?.outcomeCode).length},
 scopes:Object.fromEntries(Object.entries(scopes).map(([k,v])=>[k,{mapped:v.outcomeMapped,total:v.total,pct:+(100*v.outcomeMapped/v.total).toFixed(1)}])),
 distinctOutcomeCodes:{},skillsWithAnyMappedItem:skills.filter(s=>s.outcomeMapped>0).length,skillsTotal:skills.length};
for(const q of questions){const codes=new Set([...(q.officialOutcomeIds||[]),q.provenance?.outcomeCode,q.generation?.outcomeCode].filter(Boolean));for(const c of codes){outcome.distinctOutcomeCodes[q.grade+'/'+q.subject]??=new Set();outcome.distinctOutcomeCodes[q.grade+'/'+q.subject].add(String(c));}}
outcome.distinctOutcomeCodes=Object.fromEntries(Object.entries(outcome.distinctOutcomeCodes).map(([k,v])=>[k,v.size]));

// ---------- 10. Static scoring review ----------
const scoring=[];
const workerSrc=await fs.readFile(path.join(root,'cloudflare/published81/modules/worker-v46.js'),'utf8');
{const i=workerSrc.indexOf('n==="/student/submit"&&t==="POST"');const seg=i>=0?workerSrc.slice(i,i+2600):'';
 scoring.push({location:'cloudflare/published81/modules/worker-v46.js /api/classroom/student/submit',
  finding:seg.includes('for(let f of m.questions)')&&seg.includes('y===f.correct&&C++')?'Score = count of snapshot questions whose answers[id].choice===correct; answers is an object keyed by id, so one answer per question id. Double count possible only if the assignment snapshot contains the same question id twice.':'pattern not found — manual review needed',
  onConflict:(seg.match(/ON CONFLICT\([^)]*\)[^"]{0,160}/)||[''])[0]});}
const learningSrc=await fs.readFile(path.join(staticRoot,'learning.js'),'utf8');
scoring.push({location:'dist/client/__review81_static__/learning.js finish()/record()',
 finding:(learningSrc.includes('function record(q,r,s){if(r.recorded)return;r.recorded=true;')?'record() is idempotent per response (r.recorded guard), so check-button + finish() do not double-record per-question history. ':'record() guard NOT found. ')+
 'Session score = s.ids.filter(correct).length: duplicates in s.ids would double count. '+(learningSrc.includes('new Set(a.ids).size===a.ids.length')?'Restored sessions are rejected when ids repeat; ':'')+'new sessions are built from selectQuestions rows / bank filters (unique ids) and the reassessment path copies ids ([...ids]) without an explicit dedup — low risk, depends on caller passing unique ids.'});
const dupInUnits=units.filter(u=>(u.questionIds||[]).length!==new Set(u.questionIds||[]).size).map(u=>u.id);
scoring.push({location:'activity units (source of assignment question lists)',finding:dupInUnits.length?'Units with repeated question ids: '+dupInUnits.join(','):'No activity unit repeats a question id, so unit-based assignments cannot double count through repetition.'});
const nearDupAcross=nearPairs.filter(p=>byId.get(p.a).reassessment!==byId.get(p.b).reassessment).length;
scoring.push({location:'training vs reassessment independence',finding:nearDupAcross+' near-duplicate pairs span training↔reassessment items (same skill); evidence can be inflated if both are counted as independent.'});

// ---------- 11. Output ----------
const pick=(arr,n)=>arr.slice(0,n);
const dedupIssues=list=>{const seen=new Set();return list.filter(x=>{const k=x.id+'|'+x.code;if(seen.has(k))return false;seen.add(k);return true;});};
const report={generatedAt:new Date().toISOString(),method:{bank:'worker-v46 nafsQuestionBank + registerAdditionalQuestions (same as scripts/check-content-complete.mjs)',
  staticLayers:'dist/client/__review81_static__/**/*.json with questions[] (after applyContentCorrections, compared by id)',
  normalization:'NFKC; Arabic-Indic digits→Latin; strip harakat/tatweel/bidi; أإآٱ→ا, ى→ي, ة→ه, ؤ→و, ئ→ي; punctuation removed',
  exactDuplicate:'same grade/subject + normalized stem + passage id + normalized stimulus + same normalized option set',
  nearDuplicate:'same grade/subject/group/skill and same passage, Jaccard(token set of stem+stimulus) ≥ 0.85 (union-find clusters)',
  templateDuplicate:'additionally collapses items whose normalized stem+stimulus differ only in numbers',
  gapRule:'skill with < 5 unique (near-duplicate-collapsed) training (non-reassessment) items',
  limits:['easy-practice-v2.json / easy-supplemental-v2.json / easy-generated-catalog.json are served from upstream ASSETS and are not present locally; their server-side additions (additionalCatalog) are included via the assembled bank.','D1 withdrawn-question filtering at runtime is not reflected.','Arithmetic key oracle covers only stems of the form "ما ناتج a op b؟"; other semantic correctness requires subject-matter review.','Option feedback "reviewed" means the reviewed record exactly matches the served item (same rule as reviewedOptionNotes runtime).']},
 overall,scopes,scopeSkillDepth,domains,skills,
 duplicates:{exactDuplicateGroups:exactDupGroups.length,itemsInExactDuplicateGroups:exactDupGroups.reduce((a,g)=>a+g.length,0),exactExamples:pick(exactDupGroups.map(g=>({ids:g,stem:byId.get(g[0]).question.slice(0,140)})),10),
  conflictingKeyGroups:conflictKeys,sameStemDifferentOptionsGroups:sameStemDiffOptions.length,sameStemDifferentOptionsExamples:pick(sameStemDiffOptions.map(g=>({ids:g,stem:byId.get(g[0]).question.slice(0,140)})),10),
  nearDuplicatePairs:nearPairs.length,nearDuplicatePairsNumbersOnly:nearPairs.filter(p=>p.numbersOnly).length,nearExamples:pick([...nearPairs].sort((a,b)=>a.similarity-b.similarity),5).concat(pick(nearPairs.filter(p=>p.numbersOnly),5)),
  templateOnlyPairs:templatePairs.length,templateExamples:pick(templatePairs,10),crossSkillSameStem:crossSkill.length,crossSkillExamples:pick(crossSkill,10),nearPairsSpanningTrainingAndReassessment:nearDupAcross},
 gaps:{count:gaps.length,byScope:gaps.reduce((o,g)=>inc(o,g.grade+'/'+g.subject),{}),rows:gaps},templateHeavySkills:templateHeavy,
 media:{...imageChecks,stimulusTypes:overall.stimulus,passagesLoaded:Object.keys(passages).length},
 activity:{...activity,units:unitRows.length},staticLayers:layerReport,reassessmentConsistency,outcome,scoring,
 issues:{P0:dedupIssues(P0),P1:dedupIssues(P1),P2count:dedupIssues(P2).length,P2byCode:dedupIssues(P2).reduce((o,x)=>inc(o,x.code),{}),P2examples:pick(dedupIssues(P2),20)}};
await fs.mkdir(path.dirname(output),{recursive:true});
await fs.writeFile(output,JSON.stringify(report,null,1)+'\n');
console.log(JSON.stringify({output,questions:overall.total,training:overall.training,reassessment:overall.reassessment,uniqueExact:overall.uniqueExact,uniqueNear:overall.uniqueNear,uniqueTemplate:overall.uniqueTemplate,
 skills:skills.length,gaps:gaps.length,gapsByScope:report.gaps.byScope,P0:report.issues.P0.length,P1:report.issues.P1.length,P2:report.issues.P2count,P0codes:report.issues.P0.reduce((o,x)=>inc(o,x.code),{}),P1codes:report.issues.P1.reduce((o,x)=>inc(o,x.code),{}),
 images:imageChecks.total,missingImages:imageChecks.missing.length,exactDupGroups:exactDupGroups.length,nearPairs:nearPairs.length,templatePairs:templatePairs.length,feedbackPct:overall.feedbackCoveragePct,scopes:Object.fromEntries(Object.entries(scopes).map(([k,v])=>[k,[v.total,v.training,v.reassessment,v.uniqueTrainingNear]]))},null,1));
