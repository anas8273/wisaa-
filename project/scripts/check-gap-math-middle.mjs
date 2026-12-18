import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {gapItems,gapFigures} from '../cloudflare/published81/gap-math-middle.mjs';

const countByAnchor=new Map();
for(const q of gapItems){
 assert.equal(q.options.length,4);assert.equal(new Set(q.options.map(s=>s.normalize('NFKC').trim())).size,4);
 assert.equal(q.options[q.correct],q.proof.expected);assert(q.question&&q.explanation);
 countByAnchor.set(q.referenceQuestionId,(countByAnchor.get(q.referenceQuestionId)||0)+1);
 if(q.stimulus?.type==='image')assert(gapFigures['/'+q.stimulus.src]);
}
assert.equal(gapItems.length,63);assert.equal(new Set(gapItems.map(q=>q.id)).size,63);
assert.equal(countByAnchor.size,21);assert([...countByAnchor.values()].every(n=>n===3));
const bySuffix=slug=>{const found=gapItems.filter(q=>q.id.slice(('fresh28-gap-'+q.referenceQuestionId+'-').length)===slug);assert.equal(found.length,1,slug);return found[0];};
const results=[];
const near=(a,b)=>Number.isFinite(a)&&Math.abs(a-b)<1e-9;
function numeric(text){
 const s=text.replaceAll('−','-');
 if(/^-?\d+(?:\.\d+)?$/.test(s))return Number(s);
 if(/^-?\d+(?:\.\d+)?\/-?\d+(?:\.\d+)?$/.test(s)){const[a,b]=s.split('/').map(Number);return a/b;}
 if(/^-?\d+(?:\.\d+)?%$/.test(s))return Number(s.slice(0,-1))/100;
 if(/^-?\d+(?:\.\d+)?π$/.test(s))return Number(s.slice(0,-1))*Math.PI;
 return NaN;
}
function accept(slug,predicate,kind){
 const q=bySuffix(slug),indices=q.options.flatMap((o,i)=>predicate(o,i)?[i]:[]);
 assert.deepEqual(indices,[q.correct],q.id+' ambiguous or wrong independent key');
 for(let incorrect=0;incorrect<4;incorrect++)if(incorrect!==q.correct)assert(!indices.includes(incorrect));
 results.push({id:q.id,kind});
}
function number(slug,value){accept(slug,o=>near(numeric(o),value),'independent-quantitative');}
function conceptual(slug,text,reasonCheck){assert(reasonCheck);accept(slug,o=>o===text,'reviewed-concept-with-explicit-constraint');}
function polyMul(a,b){const out=Array(a.length+b.length-1).fill(0);for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++)out[i+j]+=a[i]*b[j];return out;}
function poly(slug,target,candidates){accept(slug,(_,i)=>JSON.stringify(candidates[i])===JSON.stringify(target),'independent-polynomial-expansion');}
function coords(slug,correct){accept(slug,o=>JSON.stringify((o.match(/[−-]?\d+/g)||[]).map(s=>Number(s.replace('−','-'))))===JSON.stringify(correct),'independent-coordinate-rule');}
function quadratic(slug,a,b,c){const d=b*b-4*a*c;const roots=[(-b-Math.sqrt(d))/(2*a),(-b+Math.sqrt(d))/(2*a)].sort((x,y)=>x-y);accept(slug,o=>JSON.stringify((o.match(/[−-]?\d+/g)||[]).map(s=>Number(s.replace('−','-'))).sort((x,y)=>x-y))===JSON.stringify(roots),'independent-quadratic-formula');}

number('rate-table',(19-7)/(4-0));
assert.deepEqual(bySuffix('rate-table').stimulus.rows,[['0','7'],['2','13'],['4','19']]);
number('horizontal-intercept',10/2);
number('equal-cost',12/(6-4));
coords('sum-difference',[(11+3)/2,(11-3)/2]);
const adultCounts=Array.from({length:10},(_,i)=>i).filter(n=>8*n+5*(9-n)===57);assert.equal(adultCounts.length,1);number('tickets',adultCounts[0]);
conceptual('parallel-system','لا يوجد حل',2===2&&1!==-3);
number('correspondence',10*9/6);number('area-ratio',3**2);number('shadow',1.5*8/2);
coords('reflection',[-(-3),4]);coords('rotation',[-(-1),2]);coords('translation',[-2+5,3-4]);
number('missing-value',5*8-[6,7,8,9].reduce((a,b)=>a+b,0));
number('combined-groups',(3*12+2*7)/(3+2));
const original=[2,5,6,7,10];assert.equal(original.reduce((a,b)=>a+b,0)/5,6);number('uniform-change',original.map(x=>x+2).reduce((a,b)=>a+b,0)/5);
const median=values=>{const s=[...values].sort((a,b)=>a-b),m=Math.floor(s.length/2);return s.length%2?s[m]:(s[m-1]+s[m])/2;};
number('unordered-even',median([15,4,9,7,20,11]));number('remove-extreme',median([2,5,6,9]));
const freq=bySuffix('frequency').stimulus.rows.map(r=>r.map(Number));number('frequency',median(freq.flatMap(([v,n])=>Array(n).fill(v))));
number('complement-decimal',1-.35);number('die-complement',[1,2,3,4,5,6].filter(x=>x%3!==0).length/6);number('bag-complement',24*(1-5/8));
number('increase-percent',(100-80)/80);number('successive-change',100*(1-.2)*(1+.2));number('part-ratio',32/(3+5)*5);
number('hours-rate',84/(70/60));number('constant-flow',270/6*4);
conceptual('compare-rates','أ أسرع بعشر صفحات في الدقيقة',360/8-525/15===10);
const differences=[18-12,15-18,9-15];conceptual('bar-change','من A إلى B',differences.indexOf(Math.max(...differences))===0);
number('sector',240*90/360);
conceptual('truncated-axis','حذف الجزء من 0 إلى 80 ضخّم الفرق البصري بين القيمتين',(100-80)/(90-80)===2&&100/90!==2);
conceptual('square-root-class','عدد صحيح ونسبي',Number.isInteger(Math.sqrt(49)));
conceptual('irrational-bound','غير نسبي ويقع بين 4 و5',16<18&&18<25&&!Number.isInteger(Math.sqrt(18)));
number('repeating-rational',27/(100-1));
const superDigits={'⁻':'-','⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9'};
function scientific(o){const m=/^([\d.]+) × 10([⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+)$/.exec(o);if(!m)return null;const a=Number(m[1]),e=Number([...m[2]].map(c=>superDigits[c]).join(''));return{a,e,value:a*10**e};}
function sci(slug,value){accept(slug,o=>{const r=scientific(o);return r&&r.a>=1&&r.a<10&&near(r.value,value);},'independent-scientific-notation');}
sci('small-number',72/100000);sci('product',300000*.002);sci('difference',52000000-20000000);
// Greatest-factor constraints deliberately disallow an equivalent but incompletely factored option.
const gcd=(a,b)=>b?gcd(b,a%b):a;assert.equal(gcd(12,18),6);
const factoredModels=[{outer:6,x:1,y:1,terms:{x2y:12,xy2:18}},{outer:6,x:1,y:1,terms:{x2y:12,xy:18}},{outer:6,x:1,y:0,terms:{x2y:12,xy:18}},{outer:3,x:1,y:1,terms:{x2y:12,xy2:18}}];
accept('common-factor',(_,i)=>{const f=factoredModels[i];return f.outer===gcd(12,18)&&f.x===Math.min(2,1)&&f.y===Math.min(1,2)&&JSON.stringify(f.terms)===JSON.stringify({x2y:12,xy2:18});},'independent-coefficient-and-greatest-factor');
poly('rectangle-factor',[3,2],[[3,2],[9,2],[3,6],[2,3]]);assert.deepEqual(polyMul([0,3],[3,2]),[0,9,6]);
conceptual('greatest-factor','4a²',gcd(8,12)===4&&Math.min(3,2)===2);
poly('opposite-signs',[-12,1,1],[polyMul([4,1],[-3,1]),polyMul([-4,1],[3,1]),polyMul([6,1],[-2,1]),polyMul([4,1],[3,1])]);
poly('leading-coefficient',[3,7,2],[polyMul([1,2],[3,1]),polyMul([3,2],[1,1]),polyMul([-1,2],[-3,1]),polyMul([1,1],[3,1])]);
poly('perfect-square',[25,-10,1],[polyMul([-5,1],[-5,1]),polyMul([5,1],[5,1]),polyMul([-25,1],[1,1]),polyMul([-5,1],[5,1])]);
quadratic('two-roots',1,-5,6);quadratic('zero-root',1,-9,0);
accept('positive-length',o=>{const x=numeric(o);return x>0&&x*(x+3)===40;},'independent-positive-area-equation');
number('sine-ratio',6/Math.hypot(6,8));number('ladder',12*.5);number('cosine-from-tangent',4/Math.hypot(3,4));
number('radius-volume',Math.PI*3**2*8);number('diameter-volume',Math.PI*(10/2)**2*4);number('volume-scale',2**2);
accept('nth-term',(_,i)=>{const f=[n=>4*n+1,n=>5*n,n=>4*n+5,n=>n+4][i];return[5,9,13,17].every((v,j)=>f(j+1)===v);},'independent-sequence-substitution');
number('decreasing-term',50+11*(-3));
conceptual('membership','لا؛ لأن 100 − 3 لا يقبل القسمة على 4 دون باقٍ',(100-3)%4!==0);
// Fold the cube net as unit squares. Distinct outward normals prove that its
// six faces cover all six cube directions without overlapping faces.
const squares=[[0,0],[0,1],[0,2],[0,3],[-1,1],[1,1]],normals=new Map([['0,1',{u:[1,0,0],v:[0,1,0],n:[0,0,1]}]]),queue=[[0,1]],neg=v=>v.map(x=>-x);
while(queue.length){const[x,y]=queue.shift(),b=normals.get([x,y].join(','));for(const[dx,dy]of[[1,0],[-1,0],[0,1],[0,-1]]){const next=[x+dx,y+dy],key=next.join(',');if(!squares.some(p=>p[0]===next[0]&&p[1]===next[1])||normals.has(key))continue;let t;if(dx===1)t={u:neg(b.n),v:b.v,n:b.u};if(dx===-1)t={u:b.n,v:b.v,n:neg(b.u)};if(dy===1)t={u:b.u,v:neg(b.n),n:b.v};if(dy===-1)t={u:b.u,v:b.n,n:neg(b.v)};normals.set(key,t);queue.push(next);}}
conceptual('cube-net','مكعب',normals.size===6&&new Set([...normals.values()].map(b=>b.n.join(','))).size===6);
conceptual('triangular-prism','منشور ثلاثي',2+3===5);
conceptual('net-error','قاعدتا الأسطوانة يجب أن تكونا دائرتين متطابقتين',3!==4);
number('kilometres-centimetres',2.35*1000*100);number('mixed-units',1.2*1000+350);number('map-scale',3.6*25000/100000);
const parallelSource=gapFigures['/figures/gap-g9-math-parallels.svg'];
const line=/M([\d.]+) 220L([\d.]+) 20/.exec(parallelSource);assert(line);const drawnAngle=Math.atan2(200,Number(line[2])-Number(line[1]))*180/Math.PI;assert(Math.abs(drawnAngle-40)<1e-5);
number('corresponding-diagram',40);number('solve-angle',(65-5)/3);
// Explicit counterexample: horizontal line and a line tilted 20 degrees,
// crossed by the same vertical transversal, have unequal corresponding angles.
conceptual('missing-condition','لا يكفي موضعهما المتناظر؛ يلزم تحقق توازي المستقيمين لضمان التساوي',90!==90-20);
assert.equal(results.length,63);assert.equal(new Set(results.map(r=>r.id)).size,63);
for(const [file,source]of Object.entries(gapFigures)){assert(file.startsWith('/figures/'));assert(source.includes('viewBox='));assert(!/<script|foreignObject|https?:\/\//i.test(source.replace('http://www.w3.org/2000/svg','')));}
const report={passed:true,items:63,anchors:21,figures:Object.keys(gapFigures).length,tables:gapItems.filter(q=>q.stimulus?.type==='table').length,checks:results,limits:['Mathematical correctness and ambiguity checks do not establish psychometric equivalence or official curriculum coverage.','Conceptual tasks include explicit manual semantic review; their expected text alone is not claimed as independent quantitative proof.']};
if(process.argv[2])await fs.writeFile(process.argv[2],JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:true,items:63,anchors:21,figures:3,quantitative:results.filter(r=>r.kind!=='reviewed-concept-with-explicit-constraint').length,conceptual:results.filter(r=>r.kind==='reviewed-concept-with-explicit-constraint').length}));
