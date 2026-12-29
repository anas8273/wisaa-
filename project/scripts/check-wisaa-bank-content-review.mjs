import {restoreM3BeforeEditorial} from './restore-m3-science-r28.mjs';
import {restoreScienceV35} from './restore-wisaa-science-v35.mjs';
// Local, post-build regression checks. These validate records and their lineage,
// not curriculum alignment, real-world item difficulty or educator approval.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import test from 'node:test';
import {OFFLOADED_BANK_INDEX as index} from '../cloudflare/published81/wisaa/catalog-pack-index.mjs';
import {PRIVATE_BANK_ASSET_ROOT, isPrivateBankAssetPath} from '../cloudflare/published81/wisaa/private-bank-assets.mjs';

const root = resolve(import.meta.dirname, '..');
const source = join(root, 'cloudflare/published81/wisaa/bank-packs/v8-1447h');
const built = join(root, 'dist/public-draft/assets', PRIVATE_BANK_ASSET_ROOT);
const read = file => readFileSync(join(source, file));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const pretty = data => Buffer.from(JSON.stringify(data, null, 2) + '\n');
const manifest = JSON.parse(read('manifest.json'));
const ledger = JSON.parse(read('revision-ledger.json'));
const baseManifestHash = '8df78125de463863b86ae3ed3c279a8535563b4b2c7850e172148248b1999be5';
const baseLedgerHash = 'b214bd2e540f23dbd4cf1f520d72c8c3820e52ff87495889060e8ab4f0386b10';
const batch = ledger.entries.slice(76);
const packs = new Map(manifest.packs.map(p => [p.key, JSON.parse(read(p.key + '.json'))]));
const modelsOf = data => [...data.values()].flatMap(p => Object.values(p.semesters).flatMap(pool => pool.models));
const questions = new Map(modelsOf(packs).flatMap(m => m.items.map(q => [q.id, q])));
// AR6 restores the exact AR5 packs before the AR5 checks run.
const beforeAR6 = structuredClone(packs);
const ar5Manifest = structuredClone(manifest);
restoreM3BeforeEditorial(beforeAR6, ar5Manifest);
const editBytes6 = readFileSync(join(root, 'docs/wisaa/scope-archive-ar6.json'));
const edit6 = JSON.parse(editBytes6);
assert.equal(sha(editBytes6), manifest.scopeRepairAR6.historicalArchiveSha256);
assert.equal(edit6.baseManifest, '4308e672f0fe91b5bf38060c157c6d04cb42fad63fc6c0d6d3d20bb79bdb2bad');
assert.equal(manifest.scopeRepairAR6.officialApproval, false);
assert.equal(manifest.scopeRepairAR6.revisedItems, 5);
const expected6 = new Map([
  ['ws-p1-english-final-s1-a-q5', 'five books'],
  ['ws-p1-english-final-s2-a-q8', 'I have'],
  ['ws-p1-english-final-s2-a-q10', 'barks'],
  ['ws-p2-english-final-s1-a-q2', 'Father'],
  ['ws-p2-english-final-s2-a-q1', 'an apple']
]);
assert.deepEqual(edit6.changes.map(r => r.id).sort(), [...expected6.keys()].sort());
const old6 = new Map(edit6.changes.map(r => [r.id, r.previous]));
for (const model of modelsOf(beforeAR6)) model.items = model.items.map(q => old6.get(q.id) || q);
delete ar5Manifest.scopeRepairAR6;
ar5Manifest.generatedAt = edit6.generatedAtBefore;
for (const row of ar5Manifest.packs) {
  const bytes = pretty(beforeAR6.get(row.key));
  Object.assign(row, { bytes: bytes.length, sha256: sha(bytes) });
}
// Reverse AR6 first and verify the merged branch point, then reverse V36.
assert.equal(sha(pretty(ar5Manifest)), '8f10da9c26061ab6c38785217ebd6644ce351bd3a8244092fea231d8f40b4581');
restoreScienceV35(beforeAR6, ar5Manifest);
assert.equal(sha(pretty(ar5Manifest)), edit6.baseManifest);
test('AR6 English wording preserves keys, lineage and the human review gate', () => {
  for (const {id, previous, sha256} of edit6.changes) {
    const now = questions.get(id);
    assert.equal(previous.id, id);
    assert.equal(now.o[now.c], expected6.get(id));
    assert.equal(new Set(now.o).size, 4);
    for (const key of ['id','c','unitId','lessonId','difficulty','bloom']) assert.equal(now[key], previous[key], id);
    assert.notEqual(now.q, previous.q);
    assert.equal(now.revision, (previous.revision || 1) + 1);
    assert.equal(now.previousKeyHash, keyHash(previous));
    assert.equal(now.needsHumanSmeSignoff, true);
    assert.equal(now.humanExpertVerified, false);
    assert.equal(sha(JSON.stringify(now)), sha256);
  }
  assert.doesNotMatch(questions.get('ws-p1-english-final-s1-a-q5').q, /notebooks/);
  assert.match(questions.get('ws-p1-english-final-s2-a-q8').q, /hers/);
  assert.deepEqual(questions.get('ws-p1-english-final-s2-a-q10').o, ['barks','dog','big','The']);
  assert.match(questions.get('ws-p2-english-final-s1-a-q2').q, /أب/u);
  assert.equal(questions.get('ws-p2-english-final-s2-a-q1').o[3], 'a soccer ball');
});
const beforeAR5 = structuredClone(beforeAR6);
const historicalManifest = structuredClone(ar5Manifest);
const editBytes5=readFileSync(join(root,'docs/wisaa/scope-archive-ar5.json'));
const edit5=JSON.parse(editBytes5);
assert.equal(sha(editBytes5),manifest.scopeRepairAR5.historicalArchiveSha256);
assert.equal(edit5.baseManifest,'ba12571396a4deb2dfad309f530d0e225201d58c117f46581fade833179676ee');
assert.equal(edit5.changes.length,39);
assert.equal(manifest.scopeRepairAR5.revisedItems,edit5.changes.length);
assert.equal(manifest.scopeRepairAR5.officialApproval,false);
const oldById=new Map(edit5.changes.map(r=>[r.id,r.previous]));
assert.equal(oldById.size,edit5.changes.length);
for(const m of modelsOf(beforeAR5)) m.items=m.items.map(q=>oldById.get(q.id)||q);
assert.equal(edit5.titles.length,10);
for(const row of edit5.titles){
 const m=modelsOf(beforeAR5).find(m=>m.id===row.id);
 assert.equal(m.title,row.newTitle);
 assert.match(m.title,/^تدريب إضافي — .+ · نموذج [أب]$/u);
 m.title=row.previous;
}
delete historicalManifest.scopeRepairAR5;
historicalManifest.generatedAt=edit5.generatedAtBefore;
for (const row of historicalManifest.packs){
 const bytes=pretty(beforeAR5.get(row.key));
 Object.assign(row,{bytes:bytes.length,sha256:sha(bytes)});
}
assert.equal(sha(pretty(historicalManifest)),edit5.baseManifest);
test('AR5 editorial updates preserve key positions and historic source',()=>{
 for(const {id,previous,sha256} of edit5.changes){
  const now=questions.get(id);
  assert.equal(id,previous.id);
  assert.equal(now.id,id);
  if(!id.includes('-business-')&&!['ws-p3-reading-final-s2-b-q1','ws-p2-reading-final-s2-b-q7'].includes(id))assert.deepEqual(now.o,previous.o,id);
  assert.equal(now.c,previous.c,id);
  for(const key of ['unitId','lessonId','difficulty','bloom'])assert.equal(now[key],previous[key],id);
  assert.equal(now.revision,(previous.revision||1)+1);
  assert.equal(now.previousKeyHash,keyHash(previous));
  assert.ok(now.needsHumanSmeSignoff && !now.humanExpertVerified);
  assert.equal(sha(JSON.stringify(now)),sha256);
 }
});
// Keep the byte-level V26 ledger tests applicable to retired items. V28
// authored new questions with new IDs rather than changing old answer keys.
const archiveBytes=readFileSync(join(root,'docs/wisaa/scope-archive-v28.json'));
assert.equal(sha(archiveBytes),manifest.scopeRepairV28.historicalArchiveSha256);
const snapshot=JSON.parse(archiveBytes);
const archive29=readFileSync(join(root,'docs/wisaa/scope-archive-v29.json'));
assert.equal(sha(archive29),manifest.scopeRepairV29.historicalArchiveSha256);
const edits29=JSON.parse(archive29);
const before29=structuredClone(beforeAR5);
before29.set('s3-digital',edits29.courseV28);
before29.set('s3-biology',edits29.biologyV28);
const historical28=new Map(modelsOf(before29).flatMap(m=>m.items.map(q=>[q.id,q])));
test('V29 keeps V28 recoverable and labels both annual sets without inventing a biology textbook',()=>{
 const bio=packs.get('s3-biology');
 assert.match(bio.reference.titleAr,/إثرائي/);
 assert.ok(!bio.reference.id.startsWith('moe-'));
 for(const [semester,sem] of Object.entries(bio.semesters)){
   for(const m of sem.models)assert.match(m.title,/إثرائي/);
   const digital=packs.get('s3-digital').semesters[semester];
   assert.match(digital.unitAr,/كامل.*خطة المدرسة/);
   assert.equal(digital.units.length,3);
   for(const m of digital.models){
     assert.equal(new Set(m.items.map(q=>q.lessonId)).size,9);
     for(const q of m.items){
       assert.match(q.id,/-r29$/);
       const prev=historical28.get(q.id.slice(0,-4));
       assert.ok(prev && prev.q!==q.q && prev.lessonId!==q.lessonId);
       assert.ok(q.needsHumanSmeSignoff&&!q.humanExpertVerified);
     }
   }
 }
 const prev=structuredClone(historicalManifest);
 delete prev.scopeRepairV29;
 prev.generatedAt='2026-12-26T20:37:00.000Z';
 prev.distinctBloomVectors=264;prev.distinctDifficultyVectors=257;
 for(const row of prev.packs){
   const data=pretty(before29.get(row.key));
   Object.assign(row,{bytes:data.length,sha256:sha(data)});
 }
 assert.equal(edits29.baseHash,'cb415dadff8f9b5efe07072bce82deb8767cb4fac6218adaadaba2d95e450bcc');
 assert.equal(sha(pretty(prev)),edits29.baseHash);
});
const before28=structuredClone(before29);
for(const [key, pool] of Object.entries(snapshot.semesters)){
  const course=key.slice(0,-2), semester=key.at(-1);
  before28.get(course).semesters[semester]=pool;
}
const historicQuestions=new Map(modelsOf(before28).flatMap(m=>m.items.map(q=>[q.id,q])));
test('V28 replacements have disjoint IDs, with all original packs reconstitutable',()=>{
  const retired=[...historicQuestions.keys()].filter(id=>!historical28.has(id));
  const added=[...historical28.values()].filter(q=>!historicQuestions.has(q.id));
  assert.equal(added.length,60);assert.equal(retired.length,60);
  for(const q of added){
    assert.match(q.id,/-r28$/);
    const old=historicQuestions.get(q.id.slice(0,-4));
    assert.ok(old && old.q!==q.q && old.lessonId!==q.lessonId);
    assert.ok(q.needsHumanSmeSignoff && !q.humanExpertVerified);
  }
  const prev=structuredClone(historicalManifest);
  delete prev.scopeRepairV29; delete prev.scopeRepairV28;
  prev.generatedAt='2026-12-26T03:17:13.194Z';
  prev.distinctBloomVectors=267;prev.distinctDifficultyVectors=259;
  for(const row of prev.packs){
    const bytes=pretty(before28.get(row.key));
    Object.assign(row,{bytes:bytes.length,sha256:sha(bytes)});
  }
  assert.equal(snapshot.originalManifestSha256,'9c9deac218a74423dbb6bb03df33e5f956122d0224cc1e7923d8752e618a86d7');
  assert.equal(sha(pretty(prev)),snapshot.originalManifestSha256);
});
const answer = q => q.o[q.c];
const keyHash = q => sha(JSON.stringify([q.id, q.q, q.o, q.c]));
const question = short => historicQuestions.get('ws-' + short.replace('/', '-final-s'));
const duplicateKey = q => JSON.stringify([[...q.o].sort(), answer(q)]);

test('private post-build bytes match the current manifest and the metadata-only index', () => {
  assert.equal(index.manifestSha256, sha(read('manifest.json')));
  assert.equal(index.generatedAt, manifest.generatedAt);
  assert.equal(index.reviewBatchId, ledger.reviewBatch.id);
  assert.equal(index.sourceCommit, '41b7315882f91a9b43bf118c5efc767302ad28b0');
  assert.equal(manifest.reviewBatch.originalSourceCommit, index.sourceCommit);
  assert.equal(manifest.reviewBatch.baseCommit, '3408db34ce6f40bfb2f210cecc431407455dbe0d');
  assert.equal(ledger.reviewBatch.baseCommit, manifest.reviewBatch.baseCommit);
  assert.deepEqual(index.revisionLedger, manifest.revisionLedger);
  assert.equal(index.packRows.length, packs.size);
  const files = [['manifest.json', index.manifestSha256, pretty(manifest).length],
    [manifest.revisionLedger.file, manifest.revisionLedger.sha256, manifest.revisionLedger.bytes]];
  for (const [i, row] of manifest.packs.entries()) {
    assert.deepEqual(index.packRows[i].slice(0, 3), [row.key, row.sha256, row.bytes]);
    files.push([row.key + '.json', row.sha256, row.bytes]);
  }
  for (const [file, digest, length] of files) {
    const bytes = read(file);
    assert.equal(bytes.length, length, file);
    assert.equal(sha(bytes), digest, file);
    assert.equal(sha(readFileSync(join(built, file))), digest, 'Rebuild the private bank asset ' + file);
    assert.ok(isPrivateBankAssetPath(PRIVATE_BANK_ASSET_ROOT + '/' + file));
    assert.ok(isPrivateBankAssetPath('/assets' + PRIVATE_BANK_ASSET_ROOT + '/' + file));
  }
  assert.doesNotMatch(JSON.stringify(index), /"(?:originalItem|previousAnswerKey|newAnswerKey|previousKeyHash|correctIndex)"/);
});

test('the private review batch has a complete record, no silently moved keys and no implied signoff', () => {
  assert.equal(ledger.reviewBatch.baseEntryCount, 76);
  assert.equal(ledger.reviewBatch.newEntryCount+ledger.reviewV21.newEntryCount+ledger.reviewV26.newEntryCount, batch.length);
  assert.equal(manifest.reviewBatch.revisionCount+ledger.reviewV21.newEntryCount+ledger.reviewV26.newEntryCount, batch.length);
  assert.equal(ledger.entries.length, ledger.totalRevisedItems);
  assert.equal(manifest.revisionLedger.revisedItemsCount, ledger.totalRevisedItems);
  assert.equal(ledger.p0ContentFixesCount, ledger.entries.filter(r => r.severity === 'P0').length);
  assert.equal(ledger.keyOrAnswerChangedCount, ledger.entries.filter(r => r.keyIndexChanged || r.answerTextChanged).length);
  assert.equal(new Set(ledger.entries.map(r => r.itemId)).size, ledger.entries.length);
  assert.equal(new Set(batch.map(r => r.issueRef)).size, batch.length);
  assert.equal(ledger.humanExpertVerifiedCount, 0);
  assert.equal(manifest.humanExpertVerifiedCount, 0);
  assert.equal(manifest.isOfficialExam, false);
  for (const row of batch) {
    const q = historicQuestions.get(row.itemId), old = row.originalItem;
    assert.equal(q.id, old.id);
    assert.equal(q.c, old.c, q.id);
    assert.equal(row.newCorrectIndex, q.c);
    assert.equal(row.previousCorrectIndex, old.c);
    assert.equal(row.previousAnswerKey, answer(old));
    assert.equal(row.newAnswerKey, answer(q));
    assert.equal(row.answerTextChanged, answer(q) !== answer(old));
    assert.equal(row.keyIndexChanged, false);
    assert.equal(row.previousKeyHash, keyHash(old));
    assert.equal(q.previousKeyHash, keyHash(old));
    assert.equal(row.newKeyHash, keyHash(q));
    assert.equal(q.revision, (old.revision ?? 1) + 1);
    assert.equal(row.revision, q.revision);
    assert.equal(row.quarantinedPreviousVersion, true);
    for (const field of ['bloom', 'difficulty', 'unitId', 'lessonId']) assert.equal(q[field], old[field], q.id);
    for (const value of [row, q]) {
      assert.equal(value.humanExpertVerified, false);
      assert.equal(value.needsHumanSmeSignoff, true);
    }
  }
});

function restoreBase() {
  const original = structuredClone(before28), archive = new Map(batch.map(r => [r.itemId, r.originalItem]));
  const edits=JSON.parse(readFileSync(join(root,'docs/wisaa/corrections-v21.json')));
  assert.equal(sha(read(edits.pack)),edits.current);
  const prior=structuredClone(packs.get('p6-science'));
  for(const old of edits.originals){
    assert.equal(questions.get(old.id).c,old.c);
    assert.ok(!archive.has(old.id));
    archive.set(old.id,old);
  }
  for(const pool of Object.values(prior.semesters)) for(const m of pool.models)
    m.items=m.items.map(q=>edits.originals.find(old=>old.id===q.id)||q);
  assert.equal(sha(pretty(prior)),edits.previous);
  for (const m of modelsOf(original)) m.items = m.items.map(q => archive.get(q.id) || q);
  return original;
}
test('replaying archived originals restores every byte of the imported manifest and revision log', () => {
  for (const meta of [ledger.reviewBatch, manifest.reviewBatch]) {
    assert.equal(meta.baseManifestSha256, baseManifestHash);
    assert.equal(meta.baseLedgerSha256, baseLedgerHash);
  }
  const oldLedger = structuredClone(ledger);
  delete oldLedger.reviewBatch;delete oldLedger.reviewV21;delete oldLedger.reviewV26;
  Object.assign(oldLedger, {generatedAt:'2026-12-24T15:00:00.000Z', totalRevisedItems:76,
    p0ContentFixesCount:37, keyOrAnswerChangedCount:25, entries:ledger.entries.slice(0, 76)});
  const rawLedger = pretty(oldLedger);
  assert.equal(sha(rawLedger), baseLedgerHash);
  const restored = restoreBase(), oldManifest = structuredClone(historicalManifest);
  delete oldManifest.reviewBatch; delete oldManifest.scopeRepairV29;delete oldManifest.scopeRepairV28;
  oldManifest.distinctBloomVectors=267;oldManifest.distinctDifficultyVectors=259;
  oldManifest.generatedAt = '2026-12-24T15:04:50.821Z';
  Object.assign(oldManifest.revisionLedger, {sha256:sha(rawLedger), bytes:rawLedger.length, revisedItemsCount:76});
  for (const row of oldManifest.packs) {
    const bytes = pretty(restored.get(row.key));
    Object.assign(row, {bytes:bytes.length, sha256:sha(bytes)});
  }
  assert.equal(sha(pretty(oldManifest)), baseManifestHash);
});

function comparePairs(data) {
  let pairs = 0, repeated = 0;
  for (const p of data.values()) for (const pool of Object.values(p.semesters)) {
    const [a, b] = pool.models;
    for (const [i, q] of a.items.entries()) {
      pairs++;
      if (duplicateKey(q) === duplicateKey(b.items[i])) repeated++;
    }
  }
  return {pairs, repeated};
}

test('all same-position A/B pairs avoid the identical unordered options + key pattern', () => {
  assert.deepEqual(comparePairs(restoreBase()), {pairs:1620, repeated:40});
  assert.deepEqual(comparePairs(packs), {pairs:1620, repeated:0});
  const simulated = structuredClone(packs);
  const [a, b] = simulated.get('m1-english').semesters[1].models;
  b.items[0].o = [...a.items[0].o].reverse();
  b.items[0].c = 3 - a.items[0].c;
  assert.equal(comparePairs(simulated).repeated, 1);
});

test('all 3,240 stems, alternatives and model vectors agree with the manifest', () => {
  assert.equal(packs.size, 81);
  const models = modelsOf(packs);
  assert.equal(models.length, 324);
  assert.equal(questions.size, 3240);
  assert.equal(new Set([...questions.values()].map(q => q.q.replace(/\s+/g, ' ').trim())).size, questions.size);
  const unique = field => new Set(models.map(m => m.items.map(q => q[field]).join(','))).size;
  assert.equal(unique('c'), models.length);
  assert.equal(unique('difficulty'), manifest.distinctDifficultyVectors);
  assert.equal(unique('bloom'), manifest.distinctBloomVectors);
  for (const q of questions.values()) {
    assert.equal(new Set(q.o.map(s => s.trim())).size, 4, q.id);
    assert.ok(answer(q)?.trim(), q.id);
    if (/-[a-z]+-final-/.test(q.id) && /-(math|physics|chemistry)-/.test(q.id)) {
      assert.doesNotMatch([q.q, ...q.o, q.e, q.h].join(' '), /micro[CF]|\^|\*|sqrt\(|\btheta\b|->/, q.id);
    }
  }
});

const guards = [
  ['p1-science/1-b-q2', /الضوء/, 'الهواء'],
  ['s1-physics/1-b-q8', /قوتان.*30 N.*الشرق.*50 N.*الغرب/, '20 N نحو الغرب'],
  ['s2-math/2-a-q9', /60°.*المسافة الأفقية.*مسقط الطائرة.*100/, '100√3 م'],
  ['p1-reading/1-b-q7', /بهذا الترتيبِ.*لَ، بَ، نٌ/, 'لَبَنٌ'],
  ['p1-reading/1-a-q6', /«كَتَبَ»/, 'كَ – تَ – بَ'],
  ['m1-english/1-a-q4', /in a row.*in the middle/, 'between'],
  ['m1-english/2-b-q5', /deadline compulsory/, 'must'],
  ['s3-math/1-a-q1', /√\(x − 5\)/, 'كل عدد حقيقي أكبر من أو يساوي ٥'],
  ['p2-reading/1-a-q4', /اثنين من المعلّمين/, 'المعلمان'],
  ['p2-reading/1-a-q6', /تبدأ باسم/, 'الوطنُ غالٍ علينا.'],
  ['p2-reading/1-b-q3', /بهمزة قطع/, 'أَخِي'],
  ['p2-reading/1-b-q2', /قائمة \(ا\)/, 'دعا'],
  ['p3-math/2-a-q8', /قاعدتان دائريتان.*سطح جانبي/, 'الأسطوانة'],
  ['s1-digital/1-a-q3', /اختلاف المدخلين.*تساويهما/, 'البوابة XOR'],
  ['p1-english/1-b-q10', /pen.*red/, 'A red pen'],
  ['p1-english/1-a-q4', /أحمر/, 'red'],
  ['p1-science/1-a-q4', /الأرنب.*جحره/, 'المأوى'],
  ['s3-math/2-a-q2', /قطبي.*4.*30°/, 'x = 2√3, y = 2'],
  ['s3-physics/1-a-q3', /0.2 m.*4 μC.*9 × 10⁹/, '9 × 10⁵ N/C'],
];
for (const [id, marker, expected] of guards) {
  test('reported issue stays corrected: ' + id, () => {
    const q = question(id);
    const entry = batch.find(row => row.itemId === q.id);
    assert.equal(entry.category, 'CONTENT26');
    const valid = item => marker.test(item.q) && answer(item) === expected;
    assert.ok(valid(q));
    assert.ok(!valid(entry.originalItem), 'the regression check must reject the previous item');
    assert.ok(!valid({...q, c:(q.c + 1) % 4}), 'must reject a moved answer key');
  });
}
test('numerical controls for paired trigonometry, physics and ellipse questions', () => {
  assert.equal(answer(question('s1-physics/1-b-q8')), (50 - 30) + ' N نحو الغرب');
  assert.ok(Math.abs(100 * Math.tan(Math.PI / 3) - 100 * Math.sqrt(3)) < 1e-10);
  assert.equal(Math.round(9e9 * 4e-6 / 0.2 ** 2), 9e5);
  assert.equal(answer(question('s3-physics/1-b-q3')), Math.round(2e5 * 0.3 ** 2 / 9e9 * 1e6) + ' μC');
  assert.equal(answer(question('s2-physics/1-b-q8')), (450 / 600 * 100) + '%');
  const angleSolutions = Array.from({length:360}, (_, i) => i).filter(i => Math.abs(2 * Math.cos(i * Math.PI / 180) + 1) < 1e-10);
  assert.equal(answer(question('s3-math/1-b-q8')), angleSolutions.join('° و ') + '°');
  assert.equal(answer(question('s3-math/1-a-q9')), '(±' + Math.sqrt(25 - 9) + ', 0)');
  assert.equal(answer(question('s3-math/1-b-q9')), '(0, ±' + Math.sqrt(25 - 16) + ')');
  assert.equal(answer(question('s3-math/2-b-q2')), 'x = 4, y = 4√3');
});

test('V26 restores the preceding 300-entry ledger and all packs byte for byte', () => {
  const meta = ledger.reviewV26;
  assert.equal(meta.baseEntryCount, 300);
  assert.equal(meta.newEntryCount, 12);
  assert.equal(meta.baseLedgerSha256, '65a506bf8d28fc1d5003a3acc437e98b26ff9ac10c0803e824221df286569a2d');
  assert.equal(meta.baseManifestSha256, 'cc5a85387aa2d498760bd49ab50c0666a34234904885be889016bc059e7165c3');
  const previous = structuredClone(ledger);
  delete previous.reviewV26;
  Object.assign(previous, {entries:ledger.entries.slice(0,300),totalRevisedItems:300,
    p0ContentFixesCount:47,keyOrAnswerChangedCount:103});
  const bytes = pretty(previous);
  assert.equal(sha(bytes), meta.baseLedgerSha256);
  const restored = structuredClone(historicalManifest), originals = structuredClone(before28);
  delete restored.scopeRepairV29;delete restored.scopeRepairV28;restored.generatedAt="2026-12-26T03:17:13.194Z";
  restored.distinctBloomVectors=267;restored.distinctDifficultyVectors=259;
  Object.assign(restored.revisionLedger, {bytes:bytes.length,sha256:sha(bytes),revisedItemsCount:300});
  const archive = new Map(ledger.entries.slice(300).map(r => [r.itemId,r.originalItem]));
  for (const m of modelsOf(originals)) m.items = m.items.map(q => archive.get(q.id) || q);
  for (const p of restored.packs) {
    const data = pretty(originals.get(p.key));
    Object.assign(p, {bytes:data.length,sha256:sha(data)});
  }
  assert.equal(sha(pretty(restored)),meta.baseManifestSha256);
});

test('V26 independent question checks for W027–031 and W120', () => {
  for (const [id, pattern, key] of [
    ['p6-reading/2-a-q4', /_____/,'قاضٍ'],
    ['p4-reading/1-b-q10', /استخدمها/,'القطار'],
    ['p2-english/1-b-q3', /glad/,'happy'],
    ['p2-english/1-a-q6', /Sixteen, seventeen, eighteen, nineteen, _____/,'twenty'],
    ['p1-science/2-b-q7', /بعيدًا عنها/,'دفع'],
    ['p1-english/2-b-q1', /shoes/,'feet'],
    ['p1-english/2-b-q8', /own/i,'I have'],
    ['p6-english/1-b-q4', /required/,'must'],
    ['s3-math/2-b-q3', /a \+ bi/,'3√3 + 3i']
  ]) {
    const q = question(id);
    assert.match(q.q,pattern,id);
    assert.equal(answer(q),key,id);
  }
  assert.doesNotMatch(question('p6-reading/2-a-q4').q,/قاضٍ/);
  assert.doesNotMatch(question('p1-science/2-b-q7').q,/دفع/);
  assert.doesNotMatch(question('p4-reading/1-b-q10').q,/المفضلة/);
  for (const suffix of ['1-a-q1','1-a-q9','1-b-q9']) {
    const q = question('p3-english/'+suffix);
    const txt = [q.q,...q.o].join(' ');
    assert.doesNotMatch(txt,/oclock/i);
    assert.match(txt,/o'clock/i);
  }
  assert.ok(Math.abs(6*Math.cos(Math.PI/6)-3*Math.sqrt(3))<1e-12);
  assert.ok(Math.abs(6*Math.sin(Math.PI/6)-3)<1e-12);
});
