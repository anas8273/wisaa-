import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {gapItems,gapFigures} from '../cloudflare/published81/gap-math-primary.mjs';

const root=path.resolve(import.meta.dirname,'..');
const coverage=JSON.parse(await fs.readFile(path.join(root,'docs/fresh-question-catalog-checks-20261108.json'),'utf8')).coverage;
const expectedAnchors=coverage.filter(q=>!q.after.eligible&&q.subject==='math'&&['g3','g6'].includes(q.grade)).map(q=>q.anchor).sort();
assert.equal(gapItems.length,78);
assert.deepEqual([...new Set(gapItems.map(q=>q.referenceQuestionId))].sort(),expectedAnchors);
const normalize=s=>String(s).normalize('NFKC').replace(/\s+/g,' ').trim();
for(const q of gapItems){
 assert.equal(gapItems.filter(x=>x.referenceQuestionId===q.referenceQuestionId).length,3);
 assert(q.id.startsWith('fresh28-gap-'+q.referenceQuestionId+'-'));
 assert.equal(q.options.length,4);assert.equal(q.correct,0);
 assert.equal(new Set(q.options.map(normalize)).size,4);
 assert.equal(q.proof.expected,q.options[q.correct]);
 assert(q.question.trim()&&q.explanation.trim());
 assert(['knowledge','application','reasoning'].includes(q.cognitiveDemand));
 if(q.stimulus?.type==='image')assert(gapFigures['/'+q.stimulus.src]);
 if(q.stimulus?.type==='table')assert(q.stimulus.rows.every(row=>row.length===q.stimulus.columns.length));
}
assert.equal(new Set(gapItems.map(q=>q.id)).size,78);
assert.equal(new Set(gapItems.map(q=>normalize(q.question))).size,78);
const get=(anchor,suffix)=>{const q=gapItems.find(q=>q.id==='fresh28-gap-'+anchor+'-'+suffix);assert(q,'missing '+anchor+'/'+suffix);return q;};
const numberCheck=(anchor,suffix,value)=>{const q=get(anchor,suffix);assert.equal(Number(q.options[q.correct]),value,q.id);assert.equal(q.options.filter(s=>Number(s)===value).length,1,q.id+' numeric aliases');return q.id;};
const verified=[];
const round=(n,place)=>Math.round(n/place)*place;
const gcd=(a,b)=>b===0?a:gcd(b,a%b);
const lcm=(a,b)=>a*b/gcd(a,b);
const numericCases=[
 ['test-g3-math-23','nearest-ten',round(274,10)],
 ['test-g3-math-23','estimate-sum',round(186,100)+round(213,100)],
 ['test-g3-math-32','vertices',5],
 ['test-g3-math-32','right-corners',4],
 ['test-g3-math-33','table-total',12+19],
 ['test-g3-math-33','pictograph-key',3*4],
 ['test-g3-math-33','difference',28-20],
 ['test-g3-math-36','equal-sharing',32/4],
 ['test-g3-math-36','missing-start',17+9],
 ['test-g3-math-36','two-stages',23-7+5],
 ['test-g3-math-38','additive-identity',46-46],
 ['test-g3-math-38','zero-groups',6*0],
 ['test-g6-math-29','zero-equivalence',3.60],
 ['test-g6-math-40','straight-angle',180-115],
 ['test-g6-math-40','triangle-angle',180-50-60],
 ['test-g6-math-42','mean',[6,8,8,10].reduce((a,b)=>a+b)/4],
 ['test-g6-math-42','range',Math.max(20,38,25,29)-Math.min(20,38,25,29)],
 ['test-g6-math-44','substitution',3*7+5],
 ['test-g6-math-48','discount',80*(1-25/100)],
 ['test-g6-math-48','part-of-whole',40*30/100],
 ['supp-g3-math-001','array-turn',3*7/7],
 ['supp-g3-math-002','missing-factor',56/8],
 ['supp-g3-math-003','missing-numerator',5],
 ['supp-g3-math-004','unit-count',3+3+2],
 ['supp-g3-math-004','grid-rectangle',4*5],
 ['supp-g6-math-001','equal-bags',gcd(24,36)],
 ['supp-g6-math-001','ribbon-pieces',gcd(42,56)],
 ['supp-g6-math-001','coprime',gcd(8,15)],
 ['supp-g6-math-002','lights',lcm(6,8)],
 ['supp-g6-math-002','package-count',lcm(4,6)],
 ['supp-g6-math-002','divisible-period',lcm(5,15)],
 ['supp-g6-math-003','exponent-first',4+3**2*2],
 ['supp-g6-math-003','parentheses',(12-4)**2/8],
 ['supp-g6-math-004','table-rule',3*7+2],
 ['supp-g6-math-004','reverse-table',(27+1)/4],
 ['supp-g6-math-006','litres-to-ml',2.75*1000],
 ['supp-g6-math-006','ml-to-litres',650/1000],
 ['supp-g6-math-006','container-count',3*1000/250],
 ['supp-g6-math-007','distribute-mental',25*(4*4)],
 ['supp-g6-math-008','bars-combine',6+4],
 ['supp-g6-math-008','bars-difference',9-4],
 ['supp-g3-math-005','largest-value',Math.max(8,5,10,6)]
];
for(const args of numericCases)verified.push(numberCheck(...args));
const qRound=get('test-g3-math-23','rounding-range');assert.deepEqual(qRound.options.filter(s=>round(Number(s),100)===600),[qRound.options[qRound.correct]]);verified.push(qRound.id);
const frac=s=>{const m=/^(?:(\d+) و)?(\d+)\/(\d+)$/.exec(s);return m?Number(m[1]||0)+Number(m[2])/Number(m[3]):NaN;};
for(const [anchor,suffix,value] of [['test-g3-math-28','shaded-parts',5/8],['test-g3-math-28','unit-fraction',1/4],['test-g6-math-28','mixed-number',17/5],['test-g6-math-28','reverse-conversion',2+3/4]]){const q=get(anchor,suffix);assert.equal(frac(q.options[q.correct]),value);assert.equal(q.options.filter(s=>frac(s)===value).length,1);verified.push(q.id);}
const locate=get('test-g6-math-28','locate');const interval=locate.options[0].match(/\d+/g).map(Number);assert(23/6>interval[0]&&23/6<interval[1]);assert.equal(interval[1]-interval[0],1);verified.push(locate.id);
for(const [anchor,suffix,parse] of [['test-g6-math-29','decimals-order',Number],['supp-g3-math-003','order-fractions',frac]]){const q=get(anchor,suffix);const ordered=q.options.filter(s=>{const a=s.split('،').map(s=>parse(s.trim()));return a.every((v,i)=>i===0||a[i-1]<v);});assert.deepEqual(ordered,[q.options[0]]);verified.push(q.id);}
const between=get('test-g6-math-29','interval-choice');assert.deepEqual(between.options.filter(s=>Number(s)>4.08&&Number(s)<4.1),[between.options[0]]);verified.push(between.id);
const percent=get('test-g6-math-48','find-percent');assert.equal(Number(percent.options[0].replace('%','')),18/20*100);assert.equal(percent.options.filter(s=>Number(s.replace('%',''))===90).length,1);verified.push(percent.id);
const median=get('test-g6-math-42','median-outlier');const data=[4,5,6,7,38].sort((a,b)=>a-b);assert.equal(Number(median.options[0].match(/\d+/)[0]),data[Math.floor(data.length/2)]);verified.push(median.id);
const rule=get('supp-g6-math-004','find-rule');assert(rule.stimulus.rows.every(([a,b])=>Number(b)-Number(a)===6));verified.push(rule.id);
const point=get('supp-g6-math-005','point-read');assert.deepEqual(point.options[0].match(/\d+/g).map(Number),[2,4]);verified.push(point.id);
const move=get('supp-g6-math-005','horizontal-move');assert.deepEqual(move.options[0].match(/\d+/g).map(Number),[1+4,3]);verified.push(move.id);
const axis=get('supp-g6-math-005','axis-point');assert.deepEqual(axis.options.filter(s=>{const [x,y]=s.match(/\d+/g).map(Number);return x===0&&y>0;}),[axis.options[0]]);verified.push(axis.id);
// Algebraically equivalent distractors would waste a choice even when neither
// is the correct response. Compare coefficients, not only printed strings.
const likeTerms=get('test-g6-math-44','like-terms');
function linearCoefficients(s){let coefficient=0,constant=0;for(const term of s.replace(/\s/g,'').split('+')){if(term.endsWith('س'))coefficient+=Number(term.slice(0,-1)||1);else constant+=Number(term);}return[coefficient,constant];}
assert.deepEqual(linearCoefficients(likeTerms.options[0]),[2,6]);assert.equal(new Set(likeTerms.options.map(s=>JSON.stringify(linearCoefficients(s)))).size,4);
const operations=get('supp-g3-math-001','operation-boundary');const opValue=s=>{const[a,op,b]=s.split(' ');return op==='+'?Number(a)+Number(b):op==='×'?Number(a)*Number(b):Number(a)-Number(b);};assert.equal(new Set(operations.options.map(opValue)).size,4);
// Diagram data are checked independently from prose keys and exact SVG geometry.
const fractionSvg=gapFigures['/figures/fresh28-gap-primary-fraction.svg'];assert.equal((fractionSvg.match(/fill="#5a999b"/g)||[]).length,5);assert.equal((fractionSvg.match(/width="80" height="70"/g)||[]).length,8);
const areaSvg=gapFigures['/figures/fresh28-gap-primary-area.svg'];
const areaRows=new Map();
for(const rect of areaSvg.matchAll(/<rect x="(\d+)" y="(\d+)" width="50" height="50"/g)){
 const y=Number(rect[2]);if(!areaRows.has(y))areaRows.set(y,new Set());areaRows.get(y).add(Number(rect[1]));
}
assert.deepEqual([...areaRows].sort((a,b)=>a[0]-b[0]).map(([,xs])=>xs.size),[3,3,2]);
const areaItem=get('supp-g3-math-004','unit-count');
const describeArea=alt=>{
 assert.match(alt,/مربعات وحدة.*ثلاثة في الصف الأعلى.*ثلاثة في الأوسط.*اثنان في الأسفل/);
 assert.doesNotMatch(alt,/[8٨]|ثماني/);
};
describeArea(areaItem.stimulus.alt);
assert.equal(areaSvg.match(/aria-label="([^"]+)"/)[1],areaItem.stimulus.alt);
assert.equal(Number(areaItem.options[areaItem.correct]),[...areaRows.values()].reduce((total,xs)=>total+xs.size,0));
assert.throws(()=>describeArea('صورة هندسية'));
assert.throws(()=>describeArea(areaItem.stimulus.alt+' المجموع ٨.'));
assert(gapFigures['/figures/fresh28-gap-primary-point.svg'].includes('cx="181" cy="73"'));assert.equal((181-105)/38,2);assert.equal((225-73)/38,4);
for(const [name,values] of [['books',[6,9,4,7]],['water',[8,5,10,6]]]){
 const src=gapFigures['/figures/fresh28-gap-primary-'+name+'.svg'];const rects=[...src.matchAll(/<rect x="(\d+)" y="(\d+)" width="42" height="(\d+)"/g)];assert.equal(rects.length,4);rects.forEach((m,i)=>{assert.equal(Number(m[3])/15,values[i]);assert.equal(Number(m[2])+Number(m[3]),195);});
}
assert.equal(new Set(gapFigures['/figures/fresh28-gap-primary-pentagon.svg'].match(/points="([^"]+)"/)[1].split(' ')).size,5);
const report={passed:true,recordedAt:new Date().toISOString(),questions:gapItems.length,anchors:expectedAnchors.length,questionsPerAnchor:3,figures:Object.keys(gapFigures).length,tables:gapItems.filter(q=>q.stimulus?.type==='table').length,independentQuantitativeOrRepresentationChecks:verified.length,verifiedQuestionIds:verified,limits:['Conceptual explanations and distractors were manually reviewed, not independently certified by a human educator.','The anchor list is existing platform skill identity, not a verified mapping to every official outcome.','No official past-paper or unlimited-question claim.']};
if(process.argv[2]){const output=path.resolve(process.argv[2]);await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');}
console.log(JSON.stringify(report,null,2));
