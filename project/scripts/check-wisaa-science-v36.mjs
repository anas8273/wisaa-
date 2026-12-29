import {restoreM3BeforeEditorial} from './restore-m3-science-r28.mjs';
import {restoreScienceV35} from './restore-wisaa-science-v35.mjs';
// Run in project/ with the original private pack files. No network or live worker.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {basename} from 'node:path';
import {generateWisaaQuestions} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {OFFLOADED_BANK_INDEX as idx} from '../cloudflare/published81/wisaa/catalog-pack-index.mjs';
const read=name=>readFileSync(new URL('../cloudflare/published81/wisaa/bank-packs/v8-1447h/'+name,import.meta.url));
const sha=b=>createHash('sha256').update(b).digest('hex');
const manifest=read('manifest.json'), data=read('m2-science.json');
assert.equal(sha(manifest),idx.manifestSha256);
// Check the integrated manifest, then reverse only the two AR6 pack descriptors
// on a copy. The older V36 test still checks the original whole-manifest pin.
const live=JSON.parse(manifest);
const prior=structuredClone(live);
restoreM3BeforeEditorial(new Map([['m3-science',JSON.parse(read('m3-science.json'))]]), prior);
assert.equal(prior.scopeRepairAR6.historicalArchiveSha256,'21a71043eb88b921983b7427ee23d2f9538908e69ce7f8ef3dde20a253378c4e');
delete prior.scopeRepairAR6;
prior.generatedAt='2026-12-27T02:33:00.000Z';
for(const [key,sha256,bytes] of [
  ['p1-english','d0c756e651bcdb1ebc0e4d4286d8211826cb897504ff887dece7c47229cce0d5',53266],
  ['p2-english','b5a075040f7b44174dafa382a8bbe0619ee048996b1f6d1b9141df9b8112b726',53079],
]){
  const row=prior.packs.find(x=>x.key===key);
  const raw=read(key+'.json');
  assert.equal(row.sha256,sha(raw));
  assert.equal(row.bytes,raw.length);
  Object.assign(row,{sha256,bytes});
}
assert.equal(sha(JSON.stringify(prior,null,2)+'\n'),'8f10da9c26061ab6c38785217ebd6644ce351bd3a8244092fea231d8f40b4581');
restoreScienceV35(new Map([['m2-science',JSON.parse(data)]]),prior);
const desc=JSON.parse(manifest).packs.find(x=>x.key==='m2-science');
assert.equal(desc.sha256,sha(data));
assert.equal(desc.bytes,data.length);
assert.deepEqual(idx.packRows.find(x=>x[0]===desc.key).slice(1,3),[desc.sha256,desc.bytes]);
const env={ASSETS:{fetch:async request=>new Response(read(basename(new URL(request.url).pathname)))}};
const get=lesson=>generateWisaaQuestions(env,{mode:'bank',gradeId:'m2',subjectId:'science',semester:2,examType:'final',edition:'1447',types:['mcq'],count:20,lesson});
const digestion=await get('الجهاز الهضمي والمواد الغذائية');
assert.equal(digestion.questions.length,2);
assert.ok(digestion.questions.every(q=>q.lessonId==='wsl-v8-m2-science-s2-u1-l1'));
assert.ok(!digestion.needsClarification);
const hormones=await get('الغدد الصماء وتنظيم سكر الدم');
assert.deepEqual(hormones.questions.map(q=>q.catalogItemId),['ws-m2-science-final-s2-b-q10']);
assert.match(hormones.questions[0].stem,/الأنسولين/);
const plants=await get('النباتات اللابذرية');
const fern=plants.questions.find(q=>q.catalogItemId==='ws-m2-science-final-s2-b-q8');
assert.match(fern.stem,/المشيج الذكري/);
assert.doesNotMatch(fern.stem,/تلقيح/);
assert.match(fern.explanation,/الإخصاب/);
for (const partial of [digestion,hormones,plants]) {
  assert.equal(partial.complete,false);
  assert.equal(partial.exportReady,false);
}
console.log(JSON.stringify({pins:true,scopeQueries:3,digestion:2,hormones:1,fern:true,officialApproval:false}));
