// Independent structural and printed-stem audit of the complete assembled bank.
// This does not treat generator parameters or proof.expected as a math oracle.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {build} from 'esbuild';
import {applyContentQualityCorrections} from '../cloudflare/published81/content-quality-corrections.mjs';
import {updateGradeThreePacks} from '../cloudflare/published81/grade-three-activities.mjs';

const root=path.resolve(import.meta.dirname,'..');
const output=path.resolve(process.argv[2]||'.sites-runtime/content-audit/complete.json');
const compiled=await build({stdin:{contents:"import './cloudflare/published81/modules/growth-entry.js';import {nafsQuestionBank as questions,nafsActivityBank as units} from './cloudflare/published81/modules/worker-v46.js';import {registerAdditionalQuestions,additionalCatalog} from './cloudflare/published81/question-variety.mjs';registerAdditionalQuestions(questions,units);export {questions,units,additionalCatalog};",resolveDir:root},write:false,bundle:true,platform:'node',format:'esm',plugins:[{name:'content-audit-environment',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'empty-env',namespace:'audit'}));b.onLoad({filter:/.*/,namespace:'audit'},()=>({contents:'export const env={};'}));}}]});
const {questions,units,additionalCatalog}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const assetRoot=path.join(root,'static-snapshot/assets');
const passages={};
async function collectPassages(dir){for(const entry of await fs.readdir(dir,{withFileTypes:true})){const file=path.join(dir,entry.name);if(entry.isDirectory())await collectPassages(file);else if(entry.name.endsWith('.json'))Object.assign(passages,JSON.parse(await fs.readFile(file,'utf8')).passages||{});}}
await collectPassages(assetRoot);
const context=vm.createContext({window:{}});vm.runInContext(await fs.readFile(path.join(assetRoot,'question-visuals.js'),'utf8'),context);
const normalize=s=>String(s??'').normalize('NFKC').replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[\u064b-\u065f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/−/g,'-').replace(/\s+/g,' ').trim();
const canonical=s=>normalize(s).replace(/\s+/g,'');
function numeric(s){const match=normalize(s).replace(/,/g,'').match(/^([+-]?\d+(?:\.\d+)?)(?:\s*\/\s*([+-]?\d+(?:\.\d+)?))?([^\d×:^]*)$/);if(!match)return null;const value=Number(match[1])/(match[2]?Number(match[2]):1);return Number.isFinite(value)?{value,unit:match[3].trim()}:null;}
function binary(s){const match=normalize(s).match(/^\(?([+-]?\d+(?:\.\d+)?(?:\/\d+)?)\)?\s*([+\-×÷])\s*\(?([+-]?\d+(?:\.\d+)?(?:\/\d+)?)\)?$/);if(!match)return null;const a=numeric(match[1])?.value,b=numeric(match[3])?.value;if(a===undefined||b===undefined)return null;return {'+':()=>a+b,'-':()=>a-b,'×':()=>a*b,'÷':()=>a/b}[match[2]]();}

// Match numbers actually printed in the stem or data table, never metadata.
export function solvePrintedQuestion(q){
 // NFKC flattens 2³ into 23. This bounded arithmetic parser must not
 // reinterpret unsupported exponents; the outcome oracle checks those items.
 if(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]/.test(q.question))return null;
 const s=normalize(q.question);let m;
 if(m=s.match(/^ما ناتج (.+)[؟?]$/)){const value=binary(m[1]);if(value!==null)return{value,method:'printed-binary-operation'};}
 if(m=s.match(/^ما القيمة المنزلية للرقم (\d) في منزلة (المئات|الآلاف) في العدد (\d+)[؟?]$/)){const place=m[2]==='المئات'?100:1000;assert.equal(Math.floor(Number(m[3])/place)%10,Number(m[1]));return{value:Number(m[1])*place,method:'printed-place-value'};}
 if(m=s.match(/^عدد المجموعات المتساوية: (\d+)، وعدد البطاقات في كل مجموعة: (\d+)\. كم عدد البطاقات كلها[؟?]$/))return{value:Number(m[1])*Number(m[2]),method:'printed-group-count'};
 if(m=s.match(/^وزعت (\d+) بطاقة بالتساوي على (\d+) مجموعات\. كم بطاقة في كل مجموعة[؟?]$/))return{value:Number(m[1])/Number(m[2]),method:'printed-card-sharing'};
 if(m=s.match(/^عدد البطاقات: (\d+)، وعدد المجموعات المتساوية: (\d+)\. كم بطاقة في كل مجموعة[؟?]$/))return{value:Number(m[1])/Number(m[2]),method:'printed-card-sharing'};
 if(m=s.match(/^ما العدد التالي في النمط: (\d+)، (\d+)، (\d+)، [.…]+[؟?]$/)){const [a,b,c]=m.slice(1).map(Number);assert.equal(c-b,b-a);return{value:c+c-b,method:'printed-arithmetic-sequence'};}
 if(m=s.match(/^مستطيل طوله (\d+) سم وعرضه (\d+) سم\. ما محيطه بالسنتيمتر[؟?]$/))return{value:2*(Number(m[1])+Number(m[2])),method:'printed-perimeter'};
 if(m=s.match(/^بدأ نشاط الساعة (\d+):(\d+) صباحا واستمر (\d+) دقيقة\. متى انتهى[؟?]$/)){const minutes=Number(m[1])*60+Number(m[2])+Number(m[3]);return{text:Math.floor(minutes/60)+':'+String(minutes%60).padStart(2,'0'),method:'printed-clock-duration'};}
 if(m=s.match(/^اشترت مريم شريطا طوله ([\d.]+) متر وآخر طوله ([\d.]+) متر\. ما مجموع الطولين بالمتر[؟?]$/))return{value:Number(m[1])+Number(m[2]),method:'printed-decimal-lengths'};
 if(m=s.match(/^شارك (\d+)% من (\d+) طالبا في نشاط المكتبة\. كم طالبا شارك[؟?]$/))return{value:Number(m[1])*Number(m[2])/100,method:'printed-percent-count'};
 if(m=s.match(/^ما مساحة المستطيل الموضح بالمتر المربع إذا كان طوله (\d+) م وعرضه (\d+) م[؟?]$/))return{value:Number(m[1])*Number(m[2]),method:'printed-rectangle-area'};
 if(m=s.match(/^صندوق على شكل متوازي مستطيلات أبعاده (\d+) سم و(\d+) سم و(\d+) سم\. ما حجمه بالسنتيمتر المكعب[؟?]$/))return{value:Number(m[1])*Number(m[2])*Number(m[3]),method:'printed-cuboid-volume'};
 if(s==='يوضح الجدول عدد الصفحات التي قرأها طالب خلال ثلاثة أيام. ما المتوسط الحسابي لعدد الصفحات في اليوم؟'&&q.stimulus?.type==='table'){const values=q.stimulus.rows.map(r=>Number(r[1]));assert(values.every(Number.isFinite));return{value:values.reduce((a,b)=>a+b,0)/values.length,method:'printed-table-mean'};}
 if(m=s.match(/^نسبة عدد الأقلام الزرقاء إلى الحمراء (\d+) إلى (\d+)\. إذا كان عدد الزرقاء (\d+)، فكم عدد الحمراء[؟?]$/))return{value:Number(m[3])/Number(m[1])*Number(m[2]),method:'printed-ratio'};
 if(m=s.match(/^وزعت (\d+) ورقة بالتساوي على (\d+) مجموعة\. كم ورقة نالت كل مجموعة[؟?]$/))return{value:Number(m[1])/Number(m[2]),method:'printed-paper-sharing'};
 if(m=s.match(/^حل المعادلة (\d+)x \+ (\d+) = (\d+)\. ما قيمة x[؟?]$/))return{value:(Number(m[3])-Number(m[2]))/Number(m[1]),method:'printed-linear-equation'};
 if(m=s.match(/^ما ميل المستقيم المار بالنقطتين \((\d+), (\d+)\) و\((\d+), (\d+)\)[؟?]$/))return{value:(Number(m[4])-Number(m[2]))/(Number(m[3])-Number(m[1])),method:'printed-coordinate-slope'};
 if(m=s.match(/^المثلث في الرسم قائم الزاوية، وطولا ضلعي القائمة (\d+) سم و(\d+) سم\. ما طول الوتر بالسنتيمتر[؟?]$/))return{value:Math.hypot(Number(m[1]),Number(m[2])),method:'printed-right-triangle'};
 if(m=s.match(/^زاويتان متكاملتان، قياس إحداهما (\d+)°\. ما قياس الأخرى بالدرجات[؟?]$/))return{value:180-Number(m[1]),method:'printed-supplementary-angles'};
 if(m=s.match(/^سعر حقيبة (\d+) ريالا\. ما السعر بعد خصم (\d+)% بالريال[؟?]$/))return{value:Number(m[1])*(1-Number(m[2])/100),method:'printed-discount-price'};
 if(m=s.match(/^ما المدى للقيم ([\d، ]+)[؟?]$/)){const values=m[1].split('،').map(Number);return{value:Math.max(...values)-Math.min(...values),method:'printed-range'};}
 if(m=s.match(/^في كيس (\d+) كرات زرقاء و(\d+) كرات حمراء، جميعها متماثلة في الحجم\. سحبت كرة عشوائيا\. ما احتمال أن تكون زرقاء[؟?]$/))return{value:Number(m[1])/(Number(m[1])+Number(m[2])),method:'printed-probability'};
 return null;
}

const ids=new Set(),byId=new Map(questions.map(q=>[q.id,q])),scopes={},skills=new Map(),numericChecks=[],stimulusCounts={},imagePaths=new Set(),exactStems=new Map(),repeatPairs=[];
for(const q of questions){
 assert(q.id&&!ids.has(q.id),'Duplicate or missing question identity: '+q.id);ids.add(q.id);
 assert(({g3:['math','reading'],g6:['math','reading','science'],g9:['math','reading','science']}[q.grade]||[]).includes(q.subject),'Invalid scope: '+q.id);
 assert(q.question?.trim()&&q.explanation?.trim()&&q.skill?.trim()&&q.group?.trim(),'Missing semantic fields: '+q.id);
 assert(Array.isArray(q.options)&&q.options.length===4&&q.options.every(o=>typeof o==='string'&&o.trim())&&Number.isInteger(q.correct)&&q.correct>=0&&q.correct<4,'Malformed response: '+q.id);
 assert.equal(new Set(q.options.map(canonical)).size,4,'Duplicate option text: '+q.id);
 const values=q.options.map(numeric);for(let a=0;a<4;a++)for(let b=a+1;b<4;b++)if(values[a]&&values[b]&&values[a].unit===values[b].unit)assert(Math.abs(values[a].value-values[b].value)>1e-10,'Numerically equivalent options: '+q.id);
 const scope=q.grade+'/'+q.subject;scopes[scope]=(scopes[scope]||0)+1;
 const skillKey=scope+'/'+q.skill;if(!skills.has(skillKey))skills.set(skillKey,[]);skills.get(skillKey).push(q.id);
 for(const anchorId of [q.referenceQuestionId,q.baseQuestionId].filter(Boolean)){const anchor=byId.get(anchorId);assert(anchor,'Missing anchor: '+q.id);assert.equal(anchor.grade,q.grade,'Cross-grade anchor: '+q.id);assert.equal(anchor.subject,q.subject,'Cross-subject anchor: '+q.id);assert.equal(anchor.skill,q.skill,'Wrong skill anchor: '+q.id);}
 if(q.passage)assert(typeof q.passage==='string'&&passages[q.passage],'Missing reading passage: '+q.id);
 if(q.stimulus){stimulusCounts[q.stimulus.type]=(stimulusCounts[q.stimulus.type]||0)+1;assert(context.window.NafsQuestionVisuals.validate(q.stimulus),'Invalid diagram/table: '+q.id);if(q.stimulus.type==='image'){imagePaths.add(q.stimulus.src);const svg=additionalCatalog.figures['/'+q.stimulus.src];if(!svg)await fs.access(path.join(assetRoot,q.stimulus.src));else{assert(svg.startsWith('<svg'),'Invalid SVG: '+q.id);assert(!/<script|<foreignObject|on\w+=/i.test(svg),'Unsafe SVG: '+q.id);}}}
 const sig=JSON.stringify([scope,canonical(q.question),q.passage||'',q.stimulus||null]);if(exactStems.has(sig))repeatPairs.push([exactStems.get(sig),q.id]);else exactStems.set(sig,q.id);
 const solved=solvePrintedQuestion(q);if(solved){const selected=normalize(q.options[q.correct]),actual=numeric(selected);assert(solved.text?selected===solved.text:actual&&Math.abs(actual.value-solved.value)<1e-8,'Printed stem has incorrect answer: '+q.id);numericChecks.push({id:q.id,method:solved.method});}
}
const unitIds=new Set();
const games=updateGradeThreePacks(JSON.parse(await fs.readFile(path.join(assetRoot,'games-data.json'),'utf8')));
for(const unit of units){assert(unit.id&&!unitIds.has(unit.id),'Duplicate activity ID');unitIds.add(unit.id);assert(unit.modes?.length,'Activity without modes: '+unit.id);
 if(unit.kind==='number'){assert(['g3','g6','g9'].includes(unit.grade)&&unit.subject==='math'&&unit.modes.includes('number'),'Invalid number lab: '+unit.id);continue;}
 if(unit.packId){const key={match:'matches',order:'orders',error:'errors',evidence:'evidence'}[unit.kind],pack=games[key]?.find(p=>(p.id||p.passage)===unit.packId);assert(pack,'Missing game pack: '+unit.id);
  if(unit.kind==='evidence'){const passage=passages[unit.passage];assert(passage,'Missing evidence passage: '+unit.id);const sentences=passage.body.match(/[^.؟!?]+[.؟!?]?/g)?.map(s=>s.trim()).filter(Boolean)||[];assert(sentences.includes(pack.evidence),'Correct evidence cannot be selected: '+unit.id);assert(pack.claim?.trim()&&pack.explanation?.trim(),'Incomplete evidence activity: '+unit.id);}
  else{assert.equal(pack.grade,unit.grade);assert.equal(pack.subject,unit.subject);}
  continue;}
 assert(Array.isArray(unit.questionIds)&&unit.questionIds.length,'Empty question activity: '+unit.id);assert.equal(new Set(unit.questionIds).size,unit.questionIds.length,'Repeated question in activity: '+unit.id);for(const id of unit.questionIds){const q=byId.get(id);assert(q,'Unknown activity question: '+unit.id+'/'+id);assert.equal(q.grade,unit.grade);assert.equal(q.subject,unit.subject);}
}
const generated=questions.filter(q=>q.generation);assert.equal(numericChecks.filter(c=>byId.get(c.id).generation).length,generated.length,'Every computed stem must have an independent parser');
const divisionVariants=questions.filter(q=>q.id.startsWith('gen26-g3-math-divide-'));
assert.equal(divisionVariants.length,32);
for(const q of divisionVariants){const copy=structuredClone(q);applyContentQualityCorrections([copy]);assert.deepEqual(copy,q,'Language correction must be idempotent');assert(q.question.startsWith('عدد البطاقات: '));}
const invalidDivision=structuredClone(divisionVariants[0]);invalidDivision.question='Changed upstream stem';assert.throws(()=>applyContentQualityCorrections([invalidDivision]),/division_language_boundary_changed/);
// Check the meaning of the keyed answers against observations in the passages
// and the units or controlled variables specified by the task.
const canteen = byId.get('round3-g9-reading-summary-scope-tr-1');
assert.match(canteen.question, /طبّق مقصف/);
const trees = byId.get('round3-g9-reading-summary-scope-ra-1');
assert.match(trees.options[trees.correct], /حرارة الرصيف/);
assert.doesNotMatch(trees.options[trees.correct], /تكلفة|تكاليف/);
const safety = byId.get('round3-g9-reading-summary-scope-ra-2');
assert.match(safety.question, /بدقة متقاربة/);
assert.match(safety.options[safety.correct], /تقارب/);
assert.doesNotMatch(safety.explanation, /تساوي الدقة|تكافؤ الدقة/);
const mass = byId.get('round3-g9-math-english-units-ra-1');
assert.match(mass.question, /الطن القصير/);
assert.equal(Number(mass.options[mass.correct]), 1.75 * 2000);
const magnet = byId.get('round3-g6-science-exp-design-tr-1');
assert.match(magnet.options[magnet.correct], /تثبيت شدة التيار/);
assert.match(magnet.explanation, /شدة التيار/);
const readingSet = questions.filter(q => /^round3-g9-reading-(summary-scope|main-arg)-/.test(q.id));
const choiceLength = value => [...value.normalize('NFKC').replace(/[\p{M}\s\p{P}]/gu, '')].length;
assert.equal(readingSet.length, 7);
assert(readingSet.some(q => q.options.some(option => choiceLength(option) > choiceLength(q.options[q.correct]))),
  'Selecting the longest answer must not solve the entire reading set');
const wind = byId.get('expand-test-g6-science-60-b');
assert.match(wind.options[wind.correct], /بصورة غير متساوية/);
assert(wind.options.some(option => /يرتفع البارد ويهبط الدافئ/.test(option)));
assert(wind.options.some(option => /من الضغط المنخفض إلى الضغط المرتفع/.test(option)));
// Mutation checks show the oracle actually depends on the printed numbers,
// and a wrong answer cannot survive just by retaining valid metadata.
const test=questions.find(q=>q.id==='gen27-g6-math-percent-01');
assert.equal(solvePrintedQuestion({question:'ما ناتج 2³ × 2⁴؟'}),null,'Exponent typography must not become concatenated digits');
assert.equal(solvePrintedQuestion({question:'ما ناتج 23 × 24؟'}).value,552,'Plain binary arithmetic remains supported');
assert.notEqual(solvePrintedQuestion({...test,question:test.question.replace('80','120')}).value,numeric(test.options[test.correct]).value);
assert.notEqual(solvePrintedQuestion(test).value,numeric(test.options[(test.correct+1)%4]).value);
const report={passed:true,recordedAt:new Date().toISOString(),questions:questions.length,activities:units.length,scopeCounts:scopes,distinctSkills:skills.size,passages:Object.keys(passages).length,stimulusCounts,uniqueImages:imagePaths.size,numericChecks:{total:numericChecks.length,allGeneratedPrintedStems:generated.length,methods:[...new Set(numericChecks.map(c=>c.method))],records:numericChecks},exactStemRepeatPairs:repeatPairs,checks:['All assembled questions have complete four-choice records and valid keys.','All eight allowed grade-subject tracks checked; all activity and variant anchors resolve within grade, subject and skill.','No normalized duplicate option text or simple numeric-equivalent distractors.','Every referenced passage, visual and table schema resolves.','Every generated math item is independently solved from printed stem or displayed table, without generation parameters or proof.expected.','Mutation probes reject changed printed quantities and wrong keys.'],limits:['Structural checks are exhaustive; semantic pedagogy, reading interpretation and scientific factual validation are not exhaustive.','Numeric parser covers only the recorded matched stem families; unmatched math items are not certified by this oracle.','Exact stem repeats are reported separately; independent selection removes repeat signatures.','Image source existence and schema checks alone do not establish visual legibility; the science figures received a separate visual review.']};
await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:true,output,questions:report.questions,activities:report.activities,skills:report.distinctSkills,scopeCounts:scopes,printedMathChecks:numericChecks.length,allGeneratedPrintedStems:generated.length,exactStemRepeatPairs:repeatPairs.length},null,2));
