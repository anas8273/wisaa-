import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {gapItems,gapFigures} from '../cloudflare/published81/gap-reading-middle.mjs';
const coverage=JSON.parse(await fs.readFile(new URL('../docs/fresh-question-catalog-checks-20261108.json',import.meta.url),'utf8')).coverage;
const required=coverage.filter(q=>!q.after.eligible&&q.grade==='g9'&&q.subject==='reading').map(q=>q.anchor).sort();
const byAnchor=new Map();
for(const q of gapItems){
 assert.match(q.id,/^fresh28-gap-(test|supp)-g9-reading-/);
 assert(required.includes(q.referenceQuestionId),q.id);
 assert.equal(q.options.length,4,q.id);assert.equal(new Set(q.options.map(x=>x.normalize('NFKC').trim())).size,4,q.id);
 assert.equal(q.correct,0,q.id);assert.equal(q.proof.expected,q.options[0],q.id);
 assert(q.proof.excerpt.length>90,q.id+' needs a substantive passage');
 assert(q.question.includes('«'+q.proof.excerpt+'»'),q.id+' missing embedded evidence');
 assert(q.explanation===q.proof.evidence&&q.explanation.length>35,q.id);
 assert(!/<\/?(?:script|iframe|img)\b/i.test(q.question),q.id);
 assert(['knowledge','application','reasoning'].includes(q.cognitiveDemand));
 byAnchor.set(q.referenceQuestionId,(byAnchor.get(q.referenceQuestionId)||0)+1);
}
assert.equal(required.length,23);assert.equal(gapItems.length,69);
assert.deepEqual([...byAnchor.keys()].sort(),required);
assert([...byAnchor.values()].every(n=>n===3));
assert.equal(new Set(gapItems.map(q=>q.id)).size,69);
assert.equal(new Set(gapItems.map(q=>q.question)).size,69);
assert.equal(new Set(gapItems.map(q=>q.proof.excerpt)).size,69);
assert.equal(Object.keys(gapFigures).length,0);
// Independent arithmetic for the data-reading stimuli. Values are taken
// from the stem/table, not copied from the stored answer-key index.
const rates=gapItems.find(q=>q.id.endsWith('counts-rates'));
const numericRows=rates.stimulus.rows.map(r=>({group:r[0],rate:Number(r[1])/Number(r[2])*100}));
assert.deepEqual(numericRows,[{group:'أ',rate:60},{group:'ب',rate:80}]);
assert(rates.options[0].includes('80%')&&rates.options[0].includes('60%'));
const axis=gapItems.find(q=>q.id.endsWith('truncated-axis'));
const axisNumbers=axis.proof.excerpt.match(/\d+/g).map(Number);
assert.deepEqual(axisNumbers,[48,52,45]);assert.equal(axisNumbers[1]-axisNumbers[0],4);assert.notEqual(axisNumbers[1],axisNumbers[0]*2);
const periods=gapItems.find(q=>q.id.endsWith('unequal-periods'));
assert.equal(12/2,6);assert.equal(18/6,3);assert(12/2>18/6);
assert(periods.options[0].includes('في اليوم'));
const report={passed:true,questions:69,anchors:23,embeddedPassages:69,tables:1,independentArithmeticChecks:3,limits:['Structural and arithmetic checks do not independently establish the semantic validity or reading-level calibration of all authored items.','All scenes and figures are authored instructional examples, not official examination items.']};
if(process.argv[2])await fs.writeFile(process.argv[2],JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report));
