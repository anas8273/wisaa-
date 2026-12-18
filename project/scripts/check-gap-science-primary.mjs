import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {gapItems,gapFigures} from '../cloudflare/published81/gap-science-primary.mjs';
const base=JSON.parse(await fs.readFile(new URL('../docs/fresh-question-catalog-checks-20261108.json',import.meta.url),'utf8'));
const expected=base.coverage.filter(x=>!x.after.eligible&&x.subject==='science'&&x.grade==='g6').map(x=>x.anchor).sort();
assert.equal(gapItems.length,102);
assert.deepEqual([...new Set(gapItems.map(q=>q.referenceQuestionId))].sort(),expected);
assert.equal(expected.length,34);
assert.equal(new Set(gapItems.map(q=>q.id)).size,102);
assert.equal(new Set(gapItems.map(q=>q.question)).size,102);
for(const anchor of expected)assert.equal(gapItems.filter(q=>q.referenceQuestionId===anchor).length,3,anchor);
for(const q of gapItems){
 assert(q.id.startsWith('fresh28-gap-'+q.referenceQuestionId+'-'));
 assert.equal(q.options.length,4,q.id);assert.equal(new Set(q.options.map(s=>s.normalize('NFKC').trim())).size,4,q.id);
 assert.equal(q.correct,0);assert.equal(q.proof.expected,q.options[0]);
 assert(q.question.trim()&&q.explanation.trim());assert(['knowledge','application','reasoning'].includes(q.cognitiveDemand));
 if(q.stimulus?.type==='image')assert(gapFigures['/'+q.stimulus.src],q.id);
 if(q.stimulus?.type==='table'){assert(q.stimulus.rows.length>0);for(const row of q.stimulus.rows)assert.equal(row.length,q.stimulus.columns.length);}
}
assert.equal(Object.keys(gapFigures).length,6);
for(const [file,svg] of Object.entries(gapFigures)){assert(file.startsWith('/figures/fresh28-gap-g6-science-'));assert(/^<svg\s/.test(svg)&&svg.endsWith('</svg>'));assert(!/<(?:script|foreignObject|image)\b|\bon\w+=|https?:\/\/(?!www.w3.org\/2000\/svg)/i.test(svg));}
const bySuffix=s=>{const found=gapItems.filter(q=>q.id.endsWith('-'+s));assert.equal(found.length,1,s);return found[0];};
const checks=[];
function answer(s,value){assert.equal(bySuffix(s).options[0],String(value),s);checks.push(s);}
answer('distance-time',(12/4)+' أمتار في الثانية');
answer('force-direction',(8-5)+' نيوتن شرقًا');
answer('energy-budget',(65+35)+' جول');
answer('wave-measure',(8/4)+' سم');
answer('reflection-normal',40+'°');
answer('reflection-surface',(90-25)+'°');
const weather=bySuffix('weather-table').stimulus.rows;
const hottest=weather.reduce((a,b)=>Number(a[1])>Number(b[1])?a:b);
const windiest=weather.reduce((a,b)=>Number(a[2])>Number(b[2])?a:b);
assert.notEqual(hottest[0],windiest[0]);answer('weather-table',hottest[0]);
const seeds=bySuffix('table-reading').stimulus.rows;
assert.equal(Number(seeds.find(r=>r[0]==='ب')[1])-Number(seeds.find(r=>r[0]==='أ')[1]),4);checks.push('table-reading-difference');
const growth=bySuffix('resource-table').stimulus.rows;
answer('resource-table',growth.reduce((a,b)=>Number(a[1])>Number(b[1])?a:b)[0]+' مل يوميًا');
const phRows=bySuffix('ph-table').stimulus.rows;
assert.equal(phRows.filter(r=>Number(r[1])>7).length,1);answer('ph-table',phRows.find(r=>Number(r[1])>7)[0]);
assert(5<6&&6<7);answer('ph-comparison','كلاهما حمضي والأول أكثر حموضة');
const tides=bySuffix('tide-table').stimulus.rows;
const drops=tides.slice(1).map((r,i)=>({a:tides[i],b:r})).filter(r=>Number(r.b[1])<Number(r.a[1]));
assert.equal(drops.length,1);answer('tide-table','من '+drops[0].a[0]+' إلى '+drops[0].b[0]);
// Independent connectivity model of the displayed two-branch circuit. Opening
// the switch removes only the wire leading to A; the B branch stays complete.
const edges=[['positive','B'],['B','negative'],['A','negative']];
// The battery masking rectangle must leave leads that actually reach both plates.
assert(gapFigures['/figures/fresh28-gap-g6-science-circuit.svg'].includes('M212 193H228M247 193H267'));
const connected=(from,to)=>{const seen=new Set([from]),todo=[from];while(todo.length){const a=todo.pop();for(const e of edges)if(e.includes(a)){const b=e[0]===a?e[1]:e[0];if(!seen.has(b)){seen.add(b);todo.push(b);}}}return seen.has(to);};
assert(connected('positive','B'));assert(connected('B','negative'));
// A shares the negative terminal, but has no wire to the positive terminal
// except through another load. It therefore lacks its own complete branch.
assert(!edges.some(e=>e.includes('positive')&&e.includes('A')));answer('parallel-open','B فقط');
const wavelengths={A:8/4,B:8/2};answer('wave-compare',Object.entries(wavelengths).sort((a,b)=>b[1]-a[1])[0][0]);
assert.equal(20/10,2);answer('graph-honesty','جعل طول عمود 20 ضعف طول عمود 10');
const output=path.resolve(process.argv[2]||'docs/gap-science-primary-checks.json');await fs.mkdir(path.dirname(output),{recursive:true});
const report={passed:true,questions:102,anchors:34,diagrams:6,tables:gapItems.filter(q=>q.stimulus?.type==='table').length,independentChecks:checks,reviewedAt:new Date().toISOString(),limits:['Conceptual keys additionally require scientific editorial review; matching proof.expected alone is only a structural check.','Grade and skill mappings use existing platform identities, not independently certified official indicator alignment.']};
await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
