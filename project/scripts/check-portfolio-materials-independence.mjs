// Isolated source/catalog logic. No hosted authorization or human SME approval.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {build} from 'esbuild';
import {parse} from 'acorn';
import {projectPortfolioBank,select} from '../cloudflare/published81/portfolio-materials.js';
import {buildSkillEnrichment} from '../cloudflare/published81/skill-enrichment.mjs';
import {semanticMathEvidenceId} from '../cloudflare/published81/math-semantic-equivalence.mjs';
const root=path.resolve(import.meta.dirname,'..');
const output=path.resolve(process.argv.find(arg=>arg.endsWith('.json'))||'.sites-runtime/portfolio-materials-independence.json');
const unfixed=process.argv.includes('--expect-unfixed');
const compiled=await build({stdin:{contents:"import './cloudflare/published81/modules/growth-entry.js';import {nafsQuestionBank as questions,nafsActivityBank as units} from './cloudflare/published81/modules/worker-v46.js';import {registerAdditionalQuestions,additionalCatalog} from './cloudflare/published81/question-variety.mjs';registerAdditionalQuestions(questions,units);export {questions,additionalCatalog};",resolveDir:root},write:false,bundle:true,platform:'node',format:'esm',logLevel:'silent',plugins:[{name:'portfolio-check-env',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'portfolio-check'}));b.onLoad({filter:/.*/,namespace:'portfolio-check'},()=>({contents:'export const env={};'}));}}]});
const {questions,additionalCatalog}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const readJson=async file=>JSON.parse(await fs.readFile(path.join(root,file),'utf8'));
const passages={...(await readJson('static-snapshot/assets/practice-extension.json')).passages,...(await readJson('static-snapshot/assets/supplemental-questions.json')).passages};
const catalog=projectPortfolioBank(questions,new Set(),buildSkillEnrichment,additionalCatalog.figures,passages);
const keySource=await fs.readFile(path.join(root,'cloudflare/published81/review-entry.js'),'utf8');
const keyFunctions=parse(keySource,{ecmaVersion:'latest',sourceType:'module'}).body.filter(node=>node.type==='FunctionDeclaration'&&node.id.name==='portfolioMockKey');
assert.equal(keyFunctions.length,1,'Server key source boundary changed');
const serverKeys=vm.runInNewContext('('+keySource.slice(keyFunctions[0].start,keyFunctions[0].end)+')',{selectPortfolioMaterials:select,portfolioCatalog:async()=>catalog,questions});
const pairs=[['supp-g6-math-002','fresh28-gap-supp-g6-math-002-lights'],['supp-g9-math-002','fresh28-gap-supp-g9-math-002-small-number'],['supp-g9-math-005','fresh28-gap-supp-g9-math-005-two-roots']];
const records=[];
for(const pair of pairs){
 const anchor=questions.find(q=>q.id===pair[0]);assert.equal(semanticMathEvidenceId(pair[0]),semanticMathEvidenceId(pair[1]));
 const scope={grade:anchor.grade,subject:anchor.subject,skill:anchor.skillId};
 const row=select(catalog,scope).paths[0];
 const diagnosticIds=row.diagnostic.map(d=>d.item.id);
 const selected=[...row.diagnostic.map(d=>d.item),row.guided,row.check].filter(Boolean);
 const actualEvidence=selected.map(q=>semanticMathEvidenceId(q)||q.id);
 const duplicated=new Set(actualEvidence).size!==actualEvidence.length;
 assert.equal(duplicated,unfixed,'Known mathematical equivalent must not fill two portfolio places: '+anchor.skillId);
 if(unfixed)assert(pair.every(id=>diagnosticIds.includes(id)));
 else {
  assert.equal(new Set(row.primary.items.map(q=>q.evidenceId)).size,row.primary.items.length);
  assert(selected.every(q=>typeof q.evidenceId==='string'&&q.evidenceId));
  const keys=await serverKeys({},scope),byId=new Map(questions.map(q=>[q.id,q]));
  assert.equal(keys.length,diagnosticIds.length);
  for(const key of keys){assert(diagnosticIds.includes(key.id));const original=byId.get(key.id);assert.equal(key.index,original.correct);assert.equal(row.diagnostic.find(d=>d.item.id===key.id).item.options[key.index],original.options[original.correct]);}
 }
 records.push({skill:scope.skill,pair,diagnosticIds,guidedId:row.guided?.id||null,checkId:row.check?.id||null,duplicateEvidence:duplicated});
}
if(!unfixed){
 const projected=catalog.paths.flatMap(p=>p.skills.flatMap(s=>s.items));
 assert(projected.every(item=>Object.keys(item).every(key=>['id','evidenceId','question','options','stimulus'].includes(key))),'Public catalog cannot contain answer keys, hints or explanations');
 for(const path of catalog.paths)for(const skill of path.skills){
  const selection=select(catalog,{grade:path.grade,subject:path.subject,skill:skill.id}).paths[0];
  const items=[...selection.diagnostic.map(d=>d.item),selection.guided,selection.check].filter(Boolean);
  assert.equal(new Set(items.map(q=>q.evidenceId||q.id)).size,items.length,'No stage may reuse mathematical evidence: '+skill.id);
 }
 const item=(id,evidenceId)=>({id,evidenceId,question:id,options:['a','b','c','d'],stimulus:null});
 const fake=items=>({version:1,paths:[{grade:'g6',subject:'math',label:'isolated fixture',skills:[{id:'s',group:'g',label:'skill',items,enrichment:{task:'task',criteria:['criterion']}}]}]});
 const exhausted=select(fake([item('a','same'),item('alias','same')]),{skill:'s'}).paths[0];
 assert.equal(exhausted.diagnostic.length,1);assert.equal(exhausted.guided,null);assert.equal(exhausted.check,null);
 const legacy=select(fake([item('a',undefined),item('b',undefined),item('c',undefined)]),{skill:'s'}).paths[0];
 assert.equal(legacy.diagnostic.length,1);assert.equal(legacy.guided.id,'b');assert.equal(legacy.check.id,'c');
 const supplements=projected.filter(q=>q.id.startsWith('portfolio-'));
 assert.equal(supplements.length,6);assert(supplements.every(q=>q.evidenceId===q.id));
 const fixtureItems=[['a','same'],['alias','same'],['b','b'],['c','c'],['d','d'],['e','e']].map(([id,evidenceId])=>({id,evidenceId,grade:'g6',subject:'math',origin:'platform-original',reviewedPdf:false,sourcePage:null,skill:'fixture skill',skillId:'fixture-skill',group:'fixture group',question:id,options:['a','b','c','d']}));
 const bounded=projectPortfolioBank(fixtureItems,new Set(),()=>({task:'task',criteria:['criterion']}));
 const boundedItems=bounded.paths.find(p=>p.grade==='g6'&&p.subject==='math').skills[0].items;
 assert.equal(boundedItems.length,5);assert(boundedItems.some(q=>q.id==='e'),'Duplicate evidence must not consume one of the five catalog places');
}
const report={passed:true,recordedAt:new Date().toISOString(),evidenceType:'isolated-source-and-catalog-logic',mode:unfixed?'before-fix-reproduction':'after-fix',records,paths:catalog.paths.length,skills:catalog.paths.reduce((sum,p)=>sum+p.skills.length,0),questions:questions.length,pendingHumanSme:questions.filter(q=>q.provenance?.humanSmeReviewed===false).length,checks:unfixed?['Reproduced three existing semantic pairs occupying two diagnostic places.']:['Explicit evidence identity retained in public projection with no answer keys.','Same evidence cannot occupy diagnostic, guided practice and independent check places.','All 310 skill selections checked against evidence reuse.','Actual server key function extracted from source returns keys matching the public diagnostic choices.','Exhausted equivalent-only pool exposes no guided/check item.','Legacy catalogs use item identity as fallback; six authored reading supplements have explicit self identity.'],limits:['No browser rendering, hosted identity or authorization route was exercised.','No human subject-matter or psychometric approval was granted.','Only the existing explicit evidence registry determines equivalence.']};
await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
