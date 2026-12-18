import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {gapItems,gapFigures} from '../cloudflare/published81/gap-science-middle.mjs';
const audit=JSON.parse(await fs.readFile(new URL('../docs/fresh-question-catalog-checks-20261108.json',import.meta.url),'utf8'));
const expected=audit.coverage.filter(r=>r.grade==='g9'&&r.subject==='science'&&!r.after.eligible).map(r=>r.anchor);
assert.equal(expected.length,46);assert.equal(gapItems.length,138);
const normalize=s=>s.normalize('NFKC').replace(/\s+/g,' ').trim();
for(const anchor of expected)assert.equal(gapItems.filter(q=>q.referenceQuestionId===anchor).length,3,anchor);
assert.equal(new Set(gapItems.map(q=>q.id)).size,138);
assert.equal(new Set(gapItems.map(q=>normalize(q.question))).size,138);
function valid(q){assert(expected.includes(q.referenceQuestionId));assert(q.id.startsWith('fresh28-gap-'+q.referenceQuestionId+'-'));assert.equal(q.options.length,4);assert.equal(new Set(q.options.map(normalize)).size,4);assert(q.options.every(o=>typeof o==='string'&&o.trim()));assert.equal(q.correct,0);assert.equal(q.options[q.correct],q.proof.expected);assert(q.explanation.length>15);assert(['knowledge','application','reasoning'].includes(q.cognitiveDemand));if(q.stimulus?.type==='image')assert(gapFigures['/'+q.stimulus.src]);if(q.stimulus?.type==='table')assert(q.stimulus.rows.every(r=>r.length===q.stimulus.columns.length));}
for(const q of gapItems){valid(q);const bad=structuredClone(q);bad.options[0]=bad.options[1];assert.throws(()=>valid(bad));const wrong=structuredClone(q);wrong.correct=1;assert.throws(()=>valid(wrong));}
// Recompute numeric reasoning from source quantities using distinct operations.
let computed=0;
for(const q of gapItems){const c=q.proof.calculation;if(!c)continue;let v;
 switch(c.operation){case'divide':case'probability':v=c.values[0]/c.values[1];break;case'sum':v=c.values.reduce((a,b)=>a+b,0);break;case'multiply':v=c.values.reduce((a,b)=>a*b,1);break;case'subtract':v=c.values[0]-c.values[1];break;case'inelastic':v=(c.m1*c.v1+c.m2*c.v2)/(c.m1+c.m2);break;case'specific-heat':v=c.energy/(c.mass*c.delta);break;case'balance':v=c.input-c.outputs.reduce((a,b)=>a+b,0);break;default:assert.fail(c.operation);}
 assert.equal(v,c.result,q.id);computed++;
}
// These expected choices are computed independently of proof.result and option order.
const find=(a,s)=>gapItems.find(q=>q.id==='fresh28-gap-'+a+'-'+s);
const check=(a,s,answer)=>assert.equal(find(a,s).options[find(a,s).correct],answer);
check('test-g9-science-50','gamete',String(16/2));
check('test-g9-science-55','mass',String(11+12));
check('test-g9-science-58','balance',(8+6)+' جم');
check('test-g9-science-61','acceleration',(12/3)+' م/ث²');
check('supp-g9-science-003','current',(9/3)+' أمبير');
check('supp-g9-science-003','voltage',(.5*8)+' فولت');
check('supp-g9-science-015','stick',((2*3+1*0)/(2+1))+' م/ث');
check('supp-g9-science-023','compute',(6000/(2*3))+' جول/(كجم·°س)');
check('supp-g9-science-024','missing',(80-50-10)+' جولًا');
check('supp-g9-science-033','budget','ينقص '+(120-90)+' وحدة');
check('supp-g9-science-033','balance',(100-20)+' وحدة');
assert.equal(find('supp-g9-science-034','altitude').options[0],'زاد ارتفاعه الزاوي بمقدار '+(55-25)+' درجة');
// Independent Punnett enumeration rather than relying on memorized ratios.
const cross=(p1,p2)=>[...p1].flatMap(x=>[...p2].map(y=>[x,y].sort().join('')));
assert.equal(cross('Aa','aa').filter(x=>x==='aa').length/cross('Aa','aa').length,1/2);
check('test-g9-science-51','cross','1/2');
assert.equal(Object.keys(gapFigures).length,6);
for(const figure of Object.values(gapFigures)){assert(figure.startsWith('<svg'));assert(!/<script|<foreignObject|href=/.test(figure));assert(figure.includes('aria-label='));}
const circuit=gapFigures['/figures/fresh28-gap-g9-parallel.svg'];assert(circuit.includes('M80 94V55H270M80 116V170H270'));assert(!circuit.includes('H350V170')); // No unintended wire-only shunt.
const atom=gapFigures['/figures/fresh28-gap-g9-atom.svg'];assert(atom.includes('r="48"'));assert(atom.includes('r="80"'));assert(atom.includes('cx="172" cy="104"'));assert(atom.includes('cx="268" cy="104"'));assert(atom.includes('cx="220" cy="24"'));assert(atom.includes('cx="220" cy="184"'));assert(!gapFigures['/figures/fresh28-gap-g9-fault.svg'].includes('L300 30'));
const report={passed:true,questions:138,anchors:46,figures:6,tables:gapItems.filter(q=>q.stimulus?.type==='table').length,computedNumericRelations:computed,independentAnswerCalculations:13,wrongKeyAndDuplicateOptionMutations:276,limits:['Programmatic consistency and selected independent calculations do not replace educator review.','Original finite questions aligned to existing platform skill labels, not verified official outcome codes.']};
if(process.argv[2])await fs.writeFile(process.argv[2],JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
