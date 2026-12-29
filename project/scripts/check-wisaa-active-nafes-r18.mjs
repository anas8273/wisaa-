import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {NAFES_ACTIVE_INVENTORY as inventory, WISAA_TRACKS,NAFES_BANK_MEASUREMENT as historical} from '../cloudflare/published81/wisaa/content-engine.mjs';
import {SKILL_ENRICHMENT_DATA as skillMap} from '../cloudflare/published81/skill-enrichment-data.js';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..');
const {outputFiles}=await build({
 stdin:{resolveDir:root,contents:`import './cloudflare/published81/modules/growth-entry.js';
 import {nafsQuestionBank as questions,nafsActivityBank as units} from './cloudflare/published81/modules/worker-v46.js';
 import {registerAdditionalQuestions} from './cloudflare/published81/question-variety.mjs';
 registerAdditionalQuestions(questions,units);export {questions};`},
 bundle:true,platform:'node',format:'esm',write:false,plugins:[{name:'audit',setup(b){
   b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'mock'}));
   b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const env={};'}));
 }}]
});
const {questions}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const ids=new Set(), keys=new Set(),scopes=new Set();
let depthPractice=0,reassessment=0;
for (const q of questions) {
  assert.ok(q.id&&!ids.has(q.id)); ids.add(q.id);
  const scope=[q.grade,q.subject].join('/');
  scopes.add(scope);keys.add(scope+'/'+q.skill);
  if(q.origin==='authored-depth-practice') {
    assert.ok(!q.reassessment&&!q.reservedForReassessment);
    depthPractice++;
  }
  if(q.reassessment) reassessment++;
  if(q.reservedForReassessment) assert.ok(q.reassessment);
  assert.ok(q.explanation?.trim()&&q.question?.trim()&&q.options[q.correct]?.trim());
}
assert.deepEqual([...keys].sort(),Object.keys(skillMap).sort());
const measured={baseItems:ids.size-depthPractice,depthPractice,training:ids.size-reassessment,reassessment,total:ids.size,skillKeys:keys.size,scopes:scopes.size,certified:false};
assert.deepEqual(measured,inventory);
assert.equal(measured.baseItems,historical.standardBankItems);
assert.equal(measured.reassessment,historical.reassessmentItems);
assert.equal(measured.training,historical.trainingItems+measured.depthPractice);
const track=WISAA_TRACKS.find(t=>t.id==='nafes');
assert.equal(track.itemCount,ids.size);
assert.equal(track.skillsCount,keys.size);
assert.ok(!track.coverageNote.includes('481'));
for(const num of Object.values(measured)) if(typeof num==='number')assert.ok(track.coverageNote.includes(String(num)));
console.log(JSON.stringify({measured,asOf:'assembly-only',historicalWorkbookVerification:false,officialApproval:false}));
