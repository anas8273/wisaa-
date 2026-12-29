// Source + server-loader contract checks. Requires the current central build;
// this suite does not deploy, call the network, or claim browser/SME validation.
import assert from 'node:assert/strict';
import {readFile, mkdir, stat, writeFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {
  MODELS, TOTAL_MODELS, TOTAL_ITEMS, modelById, listModels, fullItem, modelSummary, publicModel,
  ensureCatalogModel, preloadCatalogScope, preloadOffloadedPacksForIds, preloadAllOffloadedPacks,
  collectCatalogBankResult, collectCatalogBankResultAsync, catalogCoverage, unitsFor,
} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {readVerifiedBankPack, OFFLOADED_PACK_DESCRIPTORS} from '../cloudflare/published81/wisaa/catalog-pack-loader.mjs';
import {PRIVATE_BANK_ASSET_ROOT, isPrivateBankAssetPath} from '../cloudflare/published81/wisaa/private-bank-assets.mjs';
import {CATALOG_MODELS, CATALOG_ITEMS} from '../cloudflare/published81/wisaa/catalog-data.mjs';
import {loadExpandedCatalog} from '../cloudflare/published81/wisaa/catalog-expanded.mjs';
import {handleCatalogApi} from '../cloudflare/published81/wisaa/catalog-api.mjs';
import {WisaaError, jsonRes} from '../cloudflare/published81/wisaa/wisaa-http.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bankDir = path.join(root, 'cloudflare/published81/wisaa/bank-packs/v8-1447h');
const tests = [], failures = [];
const outArg = process.argv.find(arg => arg.startsWith('--out='));
const output = outArg?.slice(6) || path.join(root, '../evidence/phase1-bank-import/checks.json');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const run = async (name, fn) => {
  const start = Date.now();
  try { await fn(); tests.push({name, ok:true, ms:Date.now() - start}); }
  catch (error) { failures.push(name); tests.push({name, ok:false, message:String(error?.stack || error), ms:Date.now() - start}); }
};

function binding(transform = null) {
  const calls = [];
  return {calls, async fetch(request) {
    const url = new URL(request.url);
    assert.equal(url.origin, 'https://assets.local');
    assert.ok(url.pathname.startsWith(PRIVATE_BANK_ASSET_ROOT + '/'));
    const file = url.pathname.slice(PRIVATE_BANK_ASSET_ROOT.length + 1);
    assert.match(file, /^[pms][1-6]-[a-z_]+\.json$/);
    calls.push(file);
    const bytes = await readFile(path.join(bankDir, file));
    return transform ? transform(bytes, request, calls) : new Response(bytes, {headers:{'content-type':'application/json'}});
  }};
}
function assertNoKeys(value) {
  const forbidden = new Set(['c', 'e', 'answerKey', 'answerKeys', 'correctIndex', 'correctOptionId', 'explanation', 'previousKeyHash', 'originalItem', 'itemsMap']);
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) { assert.ok(!forbidden.has(key), 'public key field: ' + key); assertNoKeys(child); }
}
const assetBinding = binding(), env = {ASSETS:assetBinding};
const rawPacks = new Map();
const manifestBytes = await readFile(path.join(bankDir, 'manifest.json'));
const manifest = JSON.parse(manifestBytes);

await run('current central build precedes contract checks', async () => {
  const built = await stat(path.join(root, 'dist/public-draft/worker.js'));
  for (const file of ['catalog-lib.mjs', 'catalog-semester.mjs', 'catalog-pack-index.mjs', 'catalog-pack-loader.mjs', 'catalog-api.mjs', 'feature-catalog.mjs', 'feature-blueprint.mjs']) {
    assert.ok(built.mtimeMs >= (await stat(path.join(root, 'cloudflare/published81/wisaa', file))).mtimeMs, 'Rebuild before checking: ' + file);
  }
});
if (failures.length) {
  await mkdir(path.dirname(output), {recursive:true});
  await writeFile(output, JSON.stringify({ok:false, tests}, null, 2) + '\n');
  throw new Error('A current central build is required before the bank checks.');
}
const rawHook = registerHooks({load(url, context, next) {
  if (url.endsWith('?raw')) return {format:'module', source:'export default ' + JSON.stringify(readFileSync(fileURLToPath(url.slice(0, -4)), 'utf8')), shortCircuit:true};
  return next(url, context);
}});
const blueprint = await import('../cloudflare/published81/wisaa/feature-blueprint.mjs');
const catalogPages = await import('../cloudflare/published81/wisaa/feature-catalog.mjs');
rawHook.deregister();
const routeHelpers = {WisaaError, jsonRes, readJson:request => request.json(), optionalTeacher:async () => null,
  teacher:async () => { throw new WisaaError(401, 'sign_in_required'); },
  htmlRes:(html, status = 200) => new Response(html, {status, headers:{'content-type':'text/html'}})};

await run('all source pack sizes and SHA-256 values match manifest', async () => {
  assert.equal(manifest.packs.length, 81);
  for (const row of manifest.packs) {
    const bytes = await readFile(path.join(bankDir, row.key + '.json'));
    assert.equal(bytes.byteLength, row.bytes, row.key);
    assert.equal(sha(bytes), row.sha256, row.key);
    rawPacks.set(row.key, JSON.parse(bytes));
  }
  const ledger = await readFile(path.join(bankDir, manifest.revisionLedger.file));
  assert.equal(sha(ledger), manifest.revisionLedger.sha256);
});

await run('cold metadata preserves every legacy ID and adds exact 324 source models', async () => {
  const expanded = loadExpandedCatalog();
  assert.equal(TOTAL_MODELS, 674); assert.equal(TOTAL_ITEMS, 6554); assert.equal(MODELS.length, 674);
  for (const old of [...CATALOG_MODELS, ...expanded.models]) assert.equal(modelById(old.id)?.id, old.id);
  for (const id of [...Object.keys(CATALOG_ITEMS), ...Object.keys(expanded.items)]) assert.ok(fullItem(id), id);
  const ids = new Set(MODELS.map(model => model.id)); assert.equal(ids.size, MODELS.length);
  let count = 0;
  for (const pack of rawPacks.values()) for (const [semester, pool] of Object.entries(pack.semesters)) for (const source of pool.models) {
    const indexed = modelById(source.id); assert.ok(indexed);
    for (const field of ['id', 'title', 'durationMin', 'variantCode', 'verifiedVariantPairId']) assert.equal(indexed[field], source[field]);
    assert.deepEqual(indexed.items, source.items.map(item => item.id));
    assert.equal(indexed.semester, Number(semester)); assert.equal(indexed.semesterEdition, '1447');
    assert.equal(indexed.contentLoaded, false); assert.equal(indexed.humanExpertVerified, false);
    count++;
  }
  assert.equal(count, 324); assert.equal(assetBinding.calls.length, 0);
  assertNoKeys(listModels());
  const coverage = catalogCoverage();
  assert.equal(coverage.modelCount, 674); assert.equal(coverage.questionCount, 6554);
  assert.equal(coverage.offloadedQuestionCount, 3240); assert.equal(coverage.loadedOffloadedQuestionCount, 0);
  assert.equal(coverage.provenCurriculumQuestionCount, 3360);
  assert.equal(coverage.humanReviewedModelCount, 0); assert.equal(coverage.completeCurriculumCoverage, false);
  const facets = blueprint.buildBlueprintFacets();
  assert.equal(facets.totalModels, 674); assert.equal(facets.totalItems, 6554); assertNoKeys(facets);
  assert.ok(facets.units.some(unit => unit.id === 'wsu-v8-p5-math-s1'));
});

await run('single model lookup reads only its private pack and exposes key-free public items', async () => {
  const model = await ensureCatalogModel(env, 'ws-p5-math-final-s1-b');
  assert.equal(model.contentLoaded, true); assert.deepEqual(assetBinding.calls, ['p5-math.json']);
  assert.equal(fullItem('ws-p5-math-final-s1-b-q6', model).o[fullItem('ws-p5-math-final-s1-b-q6', model).c], 'الخارج ١٣٧ والباقي ٢');
  assert.equal(publicModel(model).items.length, 10); assertNoKeys(publicModel(model)); assertNoKeys(modelSummary(model));
  assert.equal(await ensureCatalogModel({}, 'not-a-model'), null);
  assert.ok(await ensureCatalogModel({}, CATALOG_MODELS[0].id));
});

await run('scope assembly preserves grade subject semester edition and source metadata', async () => {
  const result = await collectCatalogBankResultAsync(env, {gradeId:'p5', subject:'math', semester:1, edition:'1447', examType:'final', count:20, types:['mcq']});
  assert.equal(result.questions.length, 20); assert.equal(result.deficit, 0);
  for (const q of result.questions) {
    assert.equal(q.gradeId, 'p5'); assert.equal(q.subject, 'math'); assert.equal(q.semester, 1); assert.equal(q.edition, '1447');
    assert.ok(q.unitId && q.lessonId && q.curriculumRef?.id); assert.ok(q.bloom && q.bloomRationaleAr);
    assert.equal(q.humanExpertVerified, false); assert.equal(q.needsHumanSmeSignoff, true);
    assert.equal(q.rightsStatus, 'original_authored_1447h');
  }
  const deficit = await collectCatalogBankResultAsync(env, {gradeId:'p5', subject:'math', semester:1, edition:'1447', examType:'final', count:30});
  assert.equal(deficit.questions.length, 20); assert.equal(deficit.deficit, 10);
  assert.equal(new Set(result.questions.map(q => q.catalogItemId)).size, 20);
  const unitId = result.questions[0].unitId;
  assert.ok(unitsFor('p5', 'math').some(unit => unit.id === unitId));
  const byUnit = await collectCatalogBankResultAsync(env, {gradeId:'p5', subject:'math', semester:1, edition:'1447', unitId, count:20});
  assert.ok(byUnit.questions.length > 0); assert.ok(byUnit.questions.every(q => q.unitId === unitId));
});

await run('unsupported scopes cannot fetch or silently convert the new MCQ bank', async () => {
  const initial = assetBinding.calls.length;
  for (const params of [{semester:3}, {semester:1, edition:'1448'}, {period:1}, {term:1}, {examType:'diagnostic'}]) {
    await preloadCatalogScope(env, {gradeId:'p5', subject:'math', ...params});
  }
  assert.equal(assetBinding.calls.length, initial);
  const nextEdition = await collectCatalogBankResultAsync(env, {gradeId:'p5', subject:'math', semester:1, edition:'1448', count:20});
  assert.equal(nextEdition.questions.length, 0); assert.equal(nextEdition.staleCandidatesCount, 20);
  const tf = await collectCatalogBankResultAsync(env, {gradeId:'p5', subject:'math', semester:1, edition:'1447', types:['true_false'], count:20});
  assert.equal(tf.questions.length, 0);
  await preloadOffloadedPacksForIds(env, ['../../manifest', 'ws-m9-math-final-s1-a-q1', '__proto__']);
  assert.equal(assetBinding.calls.length, initial);
});

// The AR6.5 release has exactly 10 server-side distractor edits pinned to the
// original source. Check both vectors independently and retain exact key text.
// All other items must still match their pinned source byte-for-byte.
const ar65=new Map(Object.entries({
  "ws-s2-biology-final-s2-a-q2-r28": [
    "9916a11a5eaf5ca77364eb1233670a9534c9ae8830d9f67fc7e1dabef2320f82",
    "d60bb43bb4cc3b5e57c1bdf3dbbc535a019e9382aa5d6c6eb518abc80b1facee"
  ],
  "ws-s2-biology-final-s2-a-q6-r28": [
    "fa285b4411d999831ed893acce94449477b0557b03c55e959ead15990e0a1e54",
    "7a28c2542d7693de85c5d311be55a9fb0abd87ea41dcd9bfa9aed9e342aa88d6"
  ],
  "ws-s2-biology-final-s2-a-q7-r28": [
    "8aeaa2352ab5bca7c7f0585cb73f26dc93383f0e870407adc6495eb5a79b1902",
    "bbf81699c3bea6981ba2947eb96f2dbdc9f54fa6a1275d03f02b196a08130230"
  ],
  "ws-s2-biology-final-s2-a-q8-r28": [
    "0b50296edcc0603d74aab0ac93778371e2d263d1255a9d63960a20114d40faaa",
    "b18a4e20d0ca3e66bcde1c1ab836c3cb2519313e4531c74558a33981f0c901dc"
  ],
  "ws-s2-biology-final-s2-b-q7-r28": [
    "ca0be03f69920a10ed80441706a387439c18d87a27eca52bcfb2ef506b66de7d",
    "4b1a2b769e88d76014ff06ccd17c939da697f38012803b30867705b511302105"
  ],
  "ws-s2-physics-final-s2-b-q3-r28": [
    "e4dae0ee1164fd09bddd0c5a11a42e778b81801596c64220cafe8195e8ccf3c2",
    "eba3eac65d21ff06d3dc51c6936626911dab23b6862c1336c9dc25196a3db0eb"
  ],
  "ws-s3-digital-final-s2-a-q6-r29": [
    "86b89c9751e3579a2b1a18ffd566d32bee6481864a59c3e91c33472051aec0ee",
    "d9cec00d221dc40a4791c58686a8d977924d10d50ffc77912bdb0bd7b215ca27"
  ],
  "ws-s3-digital-final-s2-a-q7-r29": [
    "b5ef945929b72f049eccef4fddfee85af859dedc155098d089060436607981a7",
    "b52a68e7e4af651dc562be153c4dd5a852a35fdf82ca8f2e7fe5bf1c36c338e4"
  ],
  "ws-s3-physics-final-s1-a-q7-r28": [
    "3e9d99b42ba01d05ecade984cbf144ae9651744ea8214273d668436eaffdabe3",
    "d692d61c0bd9c3eb26748fa711f3fe6872cb32fafea9de4afe1899b76b817ec3"
  ],
  "ws-s3-physics-final-s1-b-q7-r28": [
    "68320f4080d4e90ae3749203b1cfa71320f821ba7bb740fb5bedcaf75b8a83f2",
    "8eea9d03b3046ff002d8e05ba424b586c36c57b0ab4efdf31d0f0ae2495416bd"
  ]
}));
const seenRevisions=new Set(), chemistryLabels=new Set();
await run('all 3240 items pass the shared structural validator and retain exact source keys', async () => {
  await preloadAllOffloadedPacks(env);
  const ids = new Set(), difficulty = {}, blooms = {};
  for (const pack of rawPacks.values()) for (const pool of Object.values(pack.semesters)) for (const model of pool.models) {
    for (const source of model.items) {
      assert.ok(!ids.has(source.id)); ids.add(source.id);
      const item = fullItem(source.id, modelById(model.id)); assert.ok(item);
      const expected=ar65.get(source.id);
      if(expected){
        assert.deepEqual([sha(JSON.stringify(source.o)),sha(JSON.stringify(item.o))],expected,source.id);
        assert.equal(item.o[item.c],source.o[source.c],source.id);
        assert.equal(new Set(item.o).size,4,source.id);
        seenRevisions.add(source.id);
      }else assert.deepEqual(item.o,source.o,source.id);
      // The 1447 chemistry pack intentionally retains an archived title typo.
      // Validate the correction only for these four rows, never arbitrary titles.
      if (/^ws-s2-chemistry-final-s2-[ab]-q[56]$/.test(source.id)){
        assert.equal(source.unitId,'wsu-v8-s2-chemistry-s2-u3');
        assert.equal(source.unitAr,'الوحدة الثالثة: المخلوقات والمحاليل');
        assert.equal(item.unitAr,'الوحدة الثالثة: المخاليط والمحاليل');
        chemistryLabels.add(source.id);
      }else assert.equal(item.unitAr,source.unitAr,source.id);
      for (const field of ['q', 'c', 'e', 'unitId', 'lessonId', 'lessonAr', 'bloom', 'difficulty', 'bloomRationaleAr']) assert.deepEqual(item[field], source[field]);
      assert.equal(item.humanExpertVerified, false);
      difficulty[item.difficulty] = (difficulty[item.difficulty] || 0) + 1;
      blooms[item.bloom] = (blooms[item.bloom] || 0) + 1;
    }
    assertNoKeys(publicModel(modelById(model.id)));
  }
  assert.equal(chemistryLabels.size,4);
  assert.equal(seenRevisions.size,10);
  assert.equal(ids.size, 3240); assert.equal(assetBinding.calls.length, 81);
  assert.deepEqual(difficulty, {easy:1602, medium:1423, hard:215});
  assert.deepEqual(blooms, {remember:819, understand:1291, apply:936, analyze:194});
  assert.equal(catalogCoverage().loadedOffloadedQuestionCount, 3240);
  assert.equal(collectCatalogBankResult({gradeId:'p5', subject:'math', semester:2, edition:'1447', count:20}).questions.length, 20);
});

await run('binding absence missing asset and HTML fallback fail closed', async () => {
  await assert.rejects(readVerifiedBankPack({}, 'p1-math'), error => error.code === 'catalog_pack_binding_unavailable');
  await assert.rejects(readVerifiedBankPack({ASSETS:binding(() => new Response('missing', {status:404}))}, 'p1-math'), error => error.code === 'catalog_pack_unavailable');
  await assert.rejects(readVerifiedBankPack({ASSETS:binding(() => new Response('<html>fallback</html>', {headers:{'content-type':'text/html'}}))}, 'p1-math'), error => error.code === 'catalog_pack_invalid_response');
});

await run('public catalog API hydrates a requested model without returning keys', async () => {
  const routeBinding = binding();
  const response = await handleCatalogApi(new Request('https://wisaa.test/api/wisaa/catalog/model/ws-p6-science-final-s2-a'), {ASSETS:routeBinding}, {}, routeHelpers);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.model.items.length, 10); assert.equal(data.model.semester, 2); assertNoKeys(data);
  assert.deepEqual(routeBinding.calls, ['p6-science.json']);
});

await run('blueprint assemble reads only its scope and refreshes stale unit metadata', async () => {
  const routeBinding = binding(), routeEnv = {ASSETS:routeBinding};
  const body = {gradeId:'p5', subject:'math', semester:1, edition:'1447', count:12, examType:'final', unitIds:['wsu-v8-p5-math-s1'], unitQuotas:[{unitId:'wsu-v8-p5-math-s1',questions:12}]};
  const request = new Request('https://wisaa.test/api/wisaa/builder/assemble', {method:'POST', headers:{origin:'https://wisaa.test','content-type':'application/json'}, body:JSON.stringify(body)});
  const response = await blueprint.handleApi(request, routeEnv, {}, routeHelpers);
  assert.equal(response.status, 200);
  const data = await response.json(); assertNoKeys(data);
  assert.equal(data.items.length, 12); assert.equal(data.quotasApplied, true);
  assert.ok(data.items.every(item => item.semester === 1 && item.edition === '1447' && item.bloom === fullItem(item.id).bloom));
  assert.deepEqual(routeBinding.calls, ['p5-math.json']);
  const facets = blueprint.buildBlueprintFacets();
  assert.equal(facets.totalModels, 674); assert.equal(facets.totalItems, 6554);
  assert.ok(facets.units.some(unit => unit.id === 'wsu-v8-p5-math-s1-u1'));
});

await run('page and answer-key routes keep the teacher gate before private reads', async () => {
  const routeBinding = binding(), routeEnv = {ASSETS:routeBinding};
  const keyUrl = new URL('https://wisaa.test/wisaa/model/ws-p1-math-final-s1-a/key');
  const gate = await catalogPages.renderPage(keyUrl.pathname, keyUrl, {env:routeEnv, helpers:routeHelpers});
  assert.equal(gate.status, 401); assert.equal(routeBinding.calls.length, 0);
  const keyRequest = new Request('https://wisaa.test/api/wisaa/builder/resolve-keys', {method:'POST', headers:{origin:'https://wisaa.test','content-type':'application/json'}, body:JSON.stringify({itemIds:['ws-p1-math-final-s1-a-q1']})});
  await assert.rejects(blueprint.handleApi(keyRequest, routeEnv, {}, routeHelpers), error => error.status === 401);
  assert.equal(routeBinding.calls.length, 0);
  const pageUrl = new URL('https://wisaa.test/wisaa/model/ws-p1-math-final-s1-a');
  const page = await catalogPages.renderPage(pageUrl.pathname, pageUrl, {env:routeEnv, helpers:routeHelpers});
  assert.equal(typeof page, 'string'); assert.ok(page.includes('الرياضيات'));
  assert.deepEqual(routeBinding.calls, ['p1-math.json']);
});

await run('corrupted or oversized private assets cannot register or poison retries', async () => {
  const corrupt = binding(bytes => { const changed = Uint8Array.from(bytes); changed[changed.length - 10] ^= 1; return new Response(changed); });
  await assert.rejects(readVerifiedBankPack({ASSETS:corrupt}, 'p1-math'), error => error.code === 'catalog_pack_integrity_failed');
  const bigger = binding(bytes => new Response(Buffer.concat([bytes, Buffer.from(' ')])));
  await assert.rejects(readVerifiedBankPack({ASSETS:bigger}, 'p1-math'), error => error.code === 'catalog_pack_size_invalid');
  const retry = binding((bytes, request, calls) => calls.length === 1 ? new Response('offline', {status:503}) : new Response(bytes));
  await assert.rejects(readVerifiedBankPack({ASSETS:retry}, 'p1-math'));
  assert.ok(await readVerifiedBankPack({ASSETS:retry}, 'p1-math'));
  assert.equal(retry.calls.length, 2);
});

await run('concurrent requests share one verified read per binding and pack', async () => {
  const concurrent = binding();
  const [a, b] = await Promise.all([readVerifiedBankPack({ASSETS:concurrent}, 'p2-math'), readVerifiedBankPack({ASSETS:concurrent}, 'p2-math')]);
  assert.equal(a, b); assert.equal(concurrent.calls.length, 1); assert.ok(Object.isFrozen(a));
});

await run('unresponsive private assets have a bounded timeout', async () => {
  const start = Date.now();
  const slow = {fetch:request => new Promise((resolve, reject) => request.signal.addEventListener('abort', () => reject(new Error('aborted')), {once:true}))};
  await assert.rejects(readVerifiedBankPack({ASSETS:slow}, 'p2-math'), error => error.code === 'catalog_pack_timeout');
  assert.ok(Date.now() - start < 7000);
});

await run('private path aliases are denied by the shared external-route guard', async () => {
  for (const raw of [`${PRIVATE_BANK_ASSET_ROOT}/p5-math.json`, `/assets${PRIVATE_BANK_ASSET_ROOT}/p5-math.json`, '/wisaa-bank/v8-1447h/p5-math.json', '/%5f%5fwisaa_private/bank/v8-1447h/p5-math.json']) assert.equal(isPrivateBankAssetPath(raw), true);
  assert.equal(isPrivateBankAssetPath('/wisaa/browse'), false);
});

const report = {schemaVersion:'wisaa.phase1.bank-import-checks.v1', checkedAt:new Date().toISOString(), ok:!failures.length,
  scope:'Node source/loader checks after central build; no network calls, hosted proof, browser check or independent curriculum/SME review',
  manifestSha256:sha(manifestBytes), packs:OFFLOADED_PACK_DESCRIPTORS.length, expectedModels:674, expectedItems:6554,
  tests, passed:tests.filter(test => test.ok).length, failed:failures.length};
await mkdir(path.dirname(output), {recursive:true});
await writeFile(output, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ok:report.ok, passed:report.passed, failed:report.failed, output, failures}, null, 2));
if (failures.length) process.exitCode = 1;
