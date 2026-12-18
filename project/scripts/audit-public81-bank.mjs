// Independent read-only baseline audit. Runs the real release-81 module graph;
// it never connects to a database, mutates application source, or publishes.
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {build} from 'esbuild';
const root=path.resolve(import.meta.dirname,'..');
const output=path.resolve(process.argv[2]||path.join(root,'docs/bank-audit-20261107.json'));
const compiled=await build({stdin:{contents:"import './cloudflare/published81/modules/growth-entry.js'; export {nafsQuestionBank as questions} from './cloudflare/published81/modules/worker-v46.js';",resolveDir:root},write:false,bundle:true,platform:'node',format:'esm',plugins:[{name:'readonly-audit-environment',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'empty-env',namespace:'audit'}));b.onLoad({filter:/.*/,namespace:'audit'},()=>({contents:'export const env={};'}));}}]});
const {questions}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const assets=path.join(root,'static-snapshot/assets');
const passages={};
async function readPassages(dir){for(const entry of await fs.readdir(dir,{withFileTypes:true})){const file=path.join(dir,entry.name);if(entry.isDirectory())await readPassages(file);else if(entry.name.endsWith('.json')){const data=JSON.parse(await fs.readFile(file,'utf8'));Object.assign(passages,data.passages||{});}}}
await readPassages(assets);
const context=vm.createContext({window:{}});
vm.runInContext(await fs.readFile(path.join(assets,'question-visuals.js'),'utf8'),context);
const plain=s=>String(s??'').normalize('NFKC').replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[\u064b-\u065f\u200e\u200f]/g,'').replace(/−/g,'-');
const canonical=s=>plain(s).replace(/\s+/g,'').replace(/,/g,'');
function rational(s){s=plain(s).replace(/,/g,'').trim();const m=s.match(/^(-?\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?))?([^\d×^:]*)$/);if(!m)return null;const n=Number(m[1])/(m[2]?Number(m[2]):1);return Number.isFinite(n)?{n,unit:m[3].trim()}:null;}
function expression(s){const m=plain(s).replace(/,/g,'').trim().match(/^(-?\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?)\s*([+\-×÷])\s*(-?\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?)$/);if(!m)return null;const a=rational(m[1])?.n,b=rational(m[3])?.n;if(a===undefined||b===undefined)return null;return {'+':()=>a+b,'-':()=>a-b,'×':()=>a*b,'÷':()=>a/b}[m[2]]();}
// Parse the printed stem independently, rather than trusting generation.expected.
function solvePrintedStem(q){const s=plain(q.question);let m;
 if(m=s.match(/^ما ناتج (.+)[؟?]$/)){const n=expression(m[1]);if(n!==null)return {value:n,method:'printed-binary-arithmetic'};}
 if(m=s.match(/^مستطيل طوله (\d+) سم وعرضه (\d+) سم\. ما محيطه بالسنتيمتر[؟?]$/))return {value:2*(Number(m[1])+Number(m[2])),method:'printed-rectangle-perimeter'};
 if(m=s.match(/^ما العدد التالي في النمط: (\d+)، (\d+)، (\d+)، [.…]+[؟?]$/)){const [a,b,c]=m.slice(1).map(Number);if(c-b===b-a)return {value:c+(c-b),method:'printed-arithmetic-sequence'};}
 if(m=s.match(/^بدأ نشاط الساعة (\d+):(\d+) صباحا واستمر (\d+) دقيقة\. متى انتهى[؟?]$/)){const t=Number(m[1])*60+Number(m[2])+Number(m[3]);return {text:Math.floor(t/60)+':'+String(t%60).padStart(2,'0'),method:'printed-clock-addition'};}
 if(m=s.match(/^وضعت بطاقات في (\d+) مجموعات متساوية، في كل مجموعة (\d+) بطاقات\. كم عدد البطاقات كلها[؟?]$/))return {value:Number(m[1])*Number(m[2]),method:'printed-equal-groups-product'};
 if(m=s.match(/^وزعت (\d+) بطاقة بالتساوي على (\d+) مجموعات\. كم بطاقة في كل مجموعة[؟?]$/))return {value:Number(m[1])/Number(m[2]),method:'printed-equal-groups-division'};
 if(m=s.match(/^ما القيمة المنزلية للرقم (\d) في منزلة (المئات|الآلاف) في العدد (\d+)[؟?]$/)){const multiplier=m[2]==='المئات'?100:1000;const digit=Math.floor(Number(m[3])/multiplier)%10;if(digit!==Number(m[1]))return {invalidStem:true,method:'printed-place-value'};return {value:digit*multiplier,method:'printed-place-value'};}
 return null;
}
const errors=[],qualityFlags=[],numericChecks=[],scopeCounts={},stimulusCounts={},ids=new Set(),duplicates=new Map();
for(const q of questions){
 const scope=q.grade+'/'+q.subject;scopeCounts[scope]=(scopeCounts[scope]||0)+1;
 if(!q.id||ids.has(q.id))errors.push({id:q.id,kind:'missing-or-duplicate-id'});ids.add(q.id);
 if(!['g3','g6','g9'].includes(q.grade)||!['math','reading','science'].includes(q.subject)||(q.grade==='g3'&&q.subject==='science'))errors.push({id:q.id,kind:'invalid-grade-subject'});
 if(!q.question?.trim()||!q.explanation?.trim()||!Array.isArray(q.options)||q.options.length!==4||q.options.some(o=>typeof o!=='string'||!o.trim())||!Number.isInteger(q.correct)||q.correct<0||q.correct>3){errors.push({id:q.id,kind:'malformed-question'});continue;}
 if(new Set(q.options.map(canonical)).size!==4)errors.push({id:q.id,kind:'identical-option-text'});
 const values=q.options.map(rational);for(let a=0;a<4;a++)for(let b=a+1;b<4;b++)if(values[a]&&values[b]&&values[a].unit===values[b].unit&&Math.abs(values[a].n-values[b].n)<1e-10)qualityFlags.push({id:q.id,kind:'equivalent-numeric-options',indices:[a,b],options:[q.options[a],q.options[b]],correctIndex:q.correct});
 if(q.passage&&!passages[q.passage])errors.push({id:q.id,kind:'missing-passage',passage:q.passage});
 if(q.stimulus){stimulusCounts[q.stimulus.type]=(stimulusCounts[q.stimulus.type]||0)+1;if(!context.window.NafsQuestionVisuals.validate(q.stimulus))errors.push({id:q.id,kind:'invalid-stimulus'});if(q.stimulus.type==='image'){try{await fs.access(path.join(assets,q.stimulus.src));}catch{errors.push({id:q.id,kind:'missing-image',path:q.stimulus.src});}}}
 const fingerprint=[scope,canonical(q.question),q.passage||'',JSON.stringify(q.stimulus||{}),canonical(q.options[q.correct])].join('|');
 if(duplicates.has(fingerprint))qualityFlags.push({id:q.id,kind:'exact-semantic-repeat',otherId:duplicates.get(fingerprint)});else duplicates.set(fingerprint,q.id);
 const solution=solvePrintedStem(q);if(solution){const selected=q.options[q.correct],actual=rational(selected);const pass=!solution.invalidStem&&(solution.text!==undefined?plain(selected)===solution.text:actual&&Math.abs(actual.n-solution.value)<1e-9);numericChecks.push({id:q.id,method:solution.method,pass:!!pass,expected:solution.text??solution.value,selected});if(!pass)errors.push({id:q.id,kind:'numeric-answer-mismatch',solution,selected});}
}
const report={recordedAt:new Date().toISOString(),baseline:'Immutable release81 module graph including verifiedVariants',questions:questions.length,passages:Object.keys(passages).length,scopeCounts,stimulusCounts,structuralPass:errors.length===0,errors,qualityFlags,numericChecks:{count:numericChecks.length,pass:numericChecks.every(c=>c.pass),generatedChecked:numericChecks.filter(c=>c.id.startsWith('gen26-')).length,results:numericChecks},limits:['Full structural coverage is not a complete pedagogical or source-provenance approval.','Numeric solvers cover only explicitly recognized printed-stem families; unmatched questions are not scored as verified.','SVG existence/schema checks do not prove every visual label or rendering.','This audit reports the immutable baseline, before additive current-turn corrections.']};
await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({output,questions:report.questions,passages:report.passages,structuralPass:report.structuralPass,errors:report.errors,qualityFlags:report.qualityFlags,numericChecks:report.numericChecks.count,generatedChecked:report.numericChecks.generatedChecked,stimulusCounts:report.stimulusCounts},null,2));
if(errors.length)process.exitCode=1;
