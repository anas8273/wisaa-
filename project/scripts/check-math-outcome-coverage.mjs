// Independent double-entry mathematical check of the 96 original gap items.
// Quantities below were transcribed from the displayed questions and solved
// independently; no answer/proof metadata is consumed as an oracle.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {mathOutcomeCoverageCatalog as catalog,validateMathOutcomeCoverage} from '../cloudflare/published81/math-outcome-coverage.mjs';
import {buildSkillEnrichment} from '../cloudflare/published81/skill-enrichment.mjs';
const root=path.resolve(import.meta.dirname,'..');
const output=path.resolve(process.argv[2]||path.join(root,'docs/quality/math-outcome-coverage-20261108.json'));
const pins=JSON.parse(await fs.readFile(path.join(root,'scripts/fixtures/math-outcome-reviewed-20261108.json'),'utf8'));
const hash=value=>crypto.createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
validateMathOutcomeCoverage();assert.equal(catalog.questions.length,96);assert.equal(catalog.skills.length,37);
const normalized=s=>String(s).normalize('NFKC').replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replaceAll('−','-').replace(/\s+/g,' ').trim();
function scalar(raw){
 let s=String(raw).replaceAll('−','-').replace(/سم[²³]|سم|لترات|لتر|كجم|°/g,'').replaceAll(',','').trim();
 const mixed=s.match(/^(\d+) و(\d+)\/(\d+)$/);if(mixed)return Number(mixed[1])+Number(mixed[2])/Number(mixed[3]);
 s=s.replace(/(\d*)√(\d+)/g,(_,a,b)=>String((a?Number(a):1)*Math.sqrt(Number(b)))).replace(/(\d*)π/g,(_,a)=>String((a?Number(a):1)*Math.PI)).replaceAll('²','**2').replaceAll('³','**3').replaceAll('×','*');
 if(!/^[\d.()+*/\- ]+$/.test(s))return NaN;
 try{return Function('"use strict";return ('+s+');')();}catch{return NaN;}
}
const get=(key,n)=>{const skill=catalog.skills.find(s=>s.key===key);assert(skill,key);const q=catalog.questions.find(q=>q.id===skill.anchorId.replace(/-1$/,'-'+n));assert(q,key+'/'+n);return q;};
const records=[];
function accept(key,n,predicate,method,derivation){const q=get(key,n),indices=q.options.flatMap((s,i)=>predicate(s)?[i]:[]);assert.deepEqual(indices,[q.correct],'Wrong or ambiguous answer: '+q.id);records.push({id:q.id,method,derivation,correctMatches:indices.length,contentSha256:hash(q),humanSubjectTeacherApproval:false});}
const near=(a,b)=>Number.isFinite(a)&&Math.abs(a-b)<1e-8;
function number(key,n,value,derivation){accept(key,n,s=>near(scalar(s),value),'independent-calculation-from-separately-transcribed-printed-data',derivation||String(value));}
function concept(key,n,answer,reason){assert(reason?.length);accept(key,n,s=>normalized(s)===normalized(answer),'two-agent-concept-and-all-options-review',reason);}
function coordinates(key,n,wanted){accept(key,n,s=>JSON.stringify((normalized(s).match(/-?\d+(?:\.\d+)?/g)||[]).map(Number))===JSON.stringify(wanted),'independent-coordinate-calculation',JSON.stringify(wanted));}
function roots(key,n,wanted){accept(key,n,s=>JSON.stringify((normalized(s).match(/-?\d+/g)||[]).map(Number).sort((a,b)=>a-b))===JSON.stringify(wanted),'independent-equation-cases',JSON.stringify(wanted));}

concept('pattern',1,'مثلث','Repeating ordered pair circle/triangle; circle occupies the last visible position.');
concept('pattern',2,'أزرق','Position8 has residue2 in a length3 pattern red/blue/green.');
concept('pattern',3,'مربع صغير','Position4 restarts the stated three-position unit.');
concept('symmetry',1,'ينطبق نصفاه أحدهما على الآخر','Vertical line x240 bisects rectangle x100..380; reflection maps each half to the other.');
number('symmetry',2,2+2,'Two midline axes and two diagonal axes of a square.');
concept('symmetry',3,'مثلث متساوي الساقين غير متساوي الأضلاع','Non-equilateral isosceles triangle has one reflection axis; other listed shapes have multiple axes.');
concept('capacity',1,'الملليلتر','Small fluid capacity uses millilitres, not mass/length units.');
number('capacity',2,5-2,'5 L minus2 L =3 L.');
concept('capacity',3,'الكيس الثاني أثقل بمقدار 3 كجم','The second mass7kg exceeds4kg by3kg.');
number('fraction-operations',1,3/4-1/6,'9/12 minus2/12 =7/12.');
number('fraction-operations',2,(2/3)*(3/5),'Cancel3; result2/5.');
number('fraction-operations',3,(3/4)/(1/8),'Six eighths divided into one-eighth lengths =6.');
number('mixed-operations',1,1+1/2+2+3/4,'1.5+2.75 =4.25.');
number('mixed-operations',2,(3+1/3)-(1+3/4),'40/12 minus21/12 =19/12.');
number('mixed-operations',3,(1+1/2)/(3/4),'1.5 divided by0.75 =2.');
number('decimal-operations',1,(325-180)/100,'Subtract325 and180 hundredths.');
number('decimal-operations',2,(12*4)/100,'Twelve tenths times four tenths =48 hundredths.');
number('decimal-operations',3,45/3,'Scale dividend and divisor equally.');
number('one-step',1,23-8);number('one-step',2,42/6);number('one-step',3,9*5);
coordinates('transformations',1,[2+4,3+1]);coordinates('transformations',2,[2*5-2,4]);coordinates('transformations',3,[2*3-4,2*3-3]);
number('circumference',1,2*3.14*5);number('circumference',2,(22/7)*14);number('circumference',3,37.68/3.14);
number('prism-surface',1,2*(5*3+5*2+3*2));number('prism-surface',2,6*4**2);number('prism-surface',3,2*(12+18+24));
number('plane-area',1,8*5/2);number('plane-area',2,7*4,'Use perpendicular height4, not oblique side5.');number('plane-area',3,9*6-3*2);
number('outcome-count',1,3*2);number('outcome-count',2,2*6);number('outcome-count',3,2*2);
assert.deepEqual(get('outcome-count',3).stimulus.rows,[['حليب','صغير'],['حليب','كبير'],['عصير','صغير'],['عصير','كبير']]);
number('metric',1,2.75*1000);number('metric',2,3.2*1000);number('metric',3,60+35);
number('growing-pattern',1,[1,2,3,4].reduce((a,b)=>a+b));number('growing-pattern',2,4**2);
const prime=n=>Number.isInteger(n)&&n>1&&Array.from({length:Math.max(0,Math.floor(Math.sqrt(n))-1)},(_,i)=>i+2).every(d=>n%d!==0);
accept('prime-factors',1,s=>prime(scalar(s)),'independent-trial-division','29 has no divisor from2 through floor(sqrt29)=5.');
accept('prime-factors',2,s=>{const factors=s.split('×').map(x=>x.trim()),bases=factors.map(x=>Number(x.replace(/[²³]/g,'')));return bases.every(prime)&&near(scalar(s),36);},'independent-prime-bases-and-product','Both bases must be prime and their powered product must equal36;6×6 fails prime bases.');
concept('charts',1,'من الأحد إلى الإثنين','Displayed sequence2,6,4 gives successive changes+4,-2; first is the only rise.');
number('charts',2,40/4);number('large-integers',1,2748625+1536487);number('large-integers',2,5000000-2748625);
roots('absolute',1,[3-5,3+5]);roots('absolute',2,[-4]);number('absolute',3,0,'Absolute value is nonnegative, so cannot equal-3.');
number('radicals',1,Math.sqrt(50)+Math.sqrt(8));number('radicals',2,3/Math.sqrt(3));number('radicals',3,Math.sqrt(12)*Math.sqrt(3));
number('powers',1,2**(3+4));number('powers',2,5**-2);
number('quadratic-function',1,1,'Minimum of square is0; add1.');number('quadratic-function',2,-1,'Negative square is maximized when x+1=0.');
concept('quadratic-function',3,'جميع الأعداد الحقيقية الأكبر من أو تساوي0','Squares are nonnegative and every nonnegative real y is achieved at sqrt(y).');
roots('function-domain',1,[4,7]);
concept('function-domain',2,'{(1, 2)، (1, 5)، (3, 4)}','Input1 has two distinct outputs; other supplied relations have one output per input.');
number('polygon-angles',1,(5-2)*180);number('polygon-angles',2,360/6);number('polygon-angles',3,360/90);
concept('congruence',1,'المثلثان متطابقان بقاعدة ضلع–ضلع–ضلع','Three corresponding side lengths4,5,6 are equal and satisfy triangle inequality.');
concept('congruence',2,'تساوي ضلعين والزاوية المحصورة بينهما في المثلثين','SAS included-angle condition sufficient; AAA/perimeter/area alone are not.');
coordinates('coordinates',1,[(-2+6)/2,(4+8)/2]);number('coordinates',2,Math.hypot(4-1,6-2));coordinates('coordinates',3,[2*3-1,2*5-2]);
number('solid-volume',1,Math.PI*3**2*4/3);number('solid-volume',2,36*5/3);number('solid-volume',3,5*4*2+3*4*2);
number('solid-surface',1,2*Math.PI*2**2+2*Math.PI*2*3);number('solid-surface',2,6**2+4*(6*5/2));number('solid-surface',3,2*(3*4/2)+(3+4+5)*10);
number('composite-area',1,8*6-Math.PI);number('composite-area',2,10*4+Math.PI*(4/2)**2/2);
concept('sampling',1,'اختيار طلاب عشوائيًا من قائمة جميع الطلاب موزعين على الصفوف','Random selection across population strata avoids listed convenience/transport-based exclusions; no guarantee of perfect representation.');
concept('sampling',2,'لأن طريقة اختيار العينة قد تبالغ في تمثيل محبي القراءة','Volunteers in a reading club are selected on a factor linked to the measured reading preference.');
number('dispersion',1,20-8);number('dispersion',2,([1,3,5].map(x=>Math.abs(x-3)).reduce((a,b)=>a+b))/3);
coordinates('dispersion',3,[(0-2)**2/2+(4-2)**2/2,Math.sqrt(((0-2)**2+(4-2)**2)/2)]);
number('compound-probability',1,(1/2)*(1/6));number('compound-probability',2,(2/5)*(1/4));number('compound-probability',3,20/50);
number('combinatorics',1,(4*3)/2);number('combinatorics',2,4*3);
number('english-units',1,2.5*16);number('english-units',2,1.5*16);
number('rotation-symmetry',1,360/4);number('rotation-symmetry',2,360/3);
concept('compound-inequality',1,'−3 < x ≤ 3','Subtract2 from all three parts; preserve strict lower and nonstrict upper endpoints.');
concept('compound-inequality',2,'x < −2 أو x ≥ 3','Solve each inequality separately; OR is union, not intersection.');
number('inverse-trig',1,Math.round((Math.asin(0.6)*180/Math.PI)*10)/10);number('inverse-trig',2,Math.atan(1)*180/Math.PI);
assert.deepEqual(get('data-displays',1).stimulus.rows,[['1','2، 5'],['2','3، 4'],['3','1']]);number('data-displays',1,[12,15,23,24,31][2]);number('data-displays',2,15);
assert.equal(records.length,catalog.questions.length);assert.equal(new Set(records.map(r=>r.id)).size,96);
for(const q of catalog.questions){assert.equal(hash(q),pins.questions[q.id],'New/changed outcome item requires renewed review: '+q.id);assert(records.some(r=>r.id===q.id));}
assert.equal(Object.keys(pins.questions).length,96);
for(const[src,source]of Object.entries(catalog.figures)){assert.equal(hash(source),pins.figures[src],'New/changed diagram requires review: '+src);assert(!/<script|foreignObject|on\w+=/i.test(source));}
assert(catalog.figures['/figures/coverage29-math-box.svg'].includes('x="245" y="190"'));
assert(catalog.figures['/figures/coverage29-math-box.svg'].includes('M245 75V135'));
assert(catalog.figures['/figures/coverage29-math-line.svg'].includes('120,133 240,69 360,101'));
const enrichment=catalog.skills.map(skill=>{const task=buildSkillEnrichment(skill);assert(task?.grading==='self-review-only');assert.equal(task.criteria.length,3);assert.equal(hash(task),pins.enrichment[skill.anchorId],'Changed enrichment needs semantic review: '+skill.name);return{skill:skill.name,grade:skill.grade,anchorId:skill.anchorId,taskSha256:hash(task),reviewMethod:'independent-math-grade-target-and-rubric-review',humanSubjectTeacherApproval:false};});
// A changed key or changed printed item must not pass merely because its four
// options and metadata still have valid shape.
const q=get('fraction-operations',1),mutated={...q,correct:(q.correct+1)%4};assert(!near(scalar(mutated.options[mutated.correct]),3/4-1/6));
assert.notEqual(hash({...q,question:q.question.replace('3/4','1/4')}),pins.questions[q.id]);
const report={recordedAt:new Date().toISOString(),passed:true,questions:96,skills:37,counts:Object.fromEntries(['g3','g6','g9'].map(grade=>[grade,catalog.questions.filter(q=>q.grade===grade).length])),source:'https://media.etec.gov.sa/media/sszdnh2h/%D9%86%D9%88%D8%A7%D8%AA%D8%AC-%D8%A7%D9%84%D8%AA%D8%B9%D9%84%D9%85-2026.pdf',sourceCheckedAt:'2026-11-08',officialPagesRead:[18,19,20,22,23,24,25,26,27,28,29,30,31],method:'All96 new stems/options/explanations reviewed independently by two agents; explicit double-entry arithmetic/concept checks below; no proof.expected oracle.',sourceModuleSha256:hash(await fs.readFile(path.join(root,'cloudflare/published81/math-outcome-coverage.mjs'),'utf8')),figures:6,records,coverage:catalog.skills.map(skill=>({...skill,questionIds:catalog.questions.filter(q=>q.referenceQuestionId===skill.anchorId).map(q=>q.id),status:'selected-previously-missing-target-now-has-2-or-3-authored-items',fullIndicatorCoverage:false})),enrichment,limits:['This closes selected confirmed topic gaps, not every sub-indicator, cognitive level or official blueprint weight.','Primary source was read; codes locate intended targets and do not validate authored answers or confer official status.','Quantitative tests independently transcribe displayed quantities and are guarded by pinned reviewed text; they are not a general Arabic word-problem parser.','Two-agent semantic review is not a human subject-teacher or psychometric approval.','Source geometry reviewed; browser/PDF physical print acceptance remains separate.']};
await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:true,output,questions:96,skills:37,numericalOrCoordinateChecks:records.filter(r=>r.method!=='two-agent-concept-and-all-options-review').length,conceptualChecks:records.filter(r=>r.method==='two-agent-concept-and-all-options-review').length,figures:6,enrichment:enrichment.length}));
