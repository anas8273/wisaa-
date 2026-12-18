import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {parse} from 'acorn';
import {patchPublic81Pdf, PUBLIC81_PDF_BASELINE} from '../cloudflare/published81/pdf-build-patch.mjs';

const root = path.resolve(import.meta.dirname, '..');
const original = fs.readFileSync(path.join(root, 'cloudflare/published81/modules/pdf-assets.js'), 'utf8');
const baseline = process.argv.includes('--baseline'), patch = patchPublic81Pdf(original);
const sha = value => createHash('sha256').update(value).digest('hex');
const checks = [];
async function check(name, run) {
  try {await run(); checks.push({name, pass: true});}
  catch (error) {checks.push({name, pass: false, error: String(error?.stack || error)});}
}
function assetBodies(source) {
  const declaration = parse(source, {ecmaVersion: 'latest', sourceType: 'module'}).body[0].declaration.declarations[0];
  return Object.fromEntries(declaration.init.properties.map(asset => [asset.key.value, Object.fromEntries(asset.value.properties.map(row => [row.key.name || row.key.value, row.value.value]))]));
}
function pdfFunction(body) {
  const found = [];
  function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'FunctionDeclaration' && node.id?.name === 'pdf') found.push(node);
    for (const value of Object.values(node)) if (Array.isArray(value)) value.forEach(walk); else if (value && typeof value === 'object') walk(value);
  }
  walk(parse(body, {ecmaVersion: 'latest'})); assert.equal(found.length, 1);
  return body.slice(found[0].start, found[0].end);
}
const originalAssets = assetBodies(original), patchedAssets = assetBodies(patch.code);
const body = (baseline ? originalAssets : patchedAssets)['/easy-export.js'].body;

// Execute the pinned asynchronous pdf() function itself. Raster/layout and
// download mechanisms are deterministic stubs, so this tests error propagation
// after delivery and preserves rendering failures; it is not browser PDF QA.
async function exercise({uuid = 'present', dispatchThrows = false, renderingFailure = false, deliveryOutcome = 'ready'} = {}) {
  const result = {pages: 1, filename: 'synthetic.pdf'}, item = {pages: []};
  const state = {delivered: false, released: false, events: [], onError: [], renderingCalls: 0, noticeRemoved:false};
  const context = {
    busy: false,
    document: {createElement: () => ({setAttribute() {}, style: {}, remove() {state.noticeRemoved=true;}}), querySelectorAll: () => [], body: {append() {}}},
    authorize: async () => true, alive: () => true, validItem: () => true,
    prepareLibraries: async () => {}, prepare: async () => item,
    retain: () => () => {state.released = true;},
    rasters: async () => {state.renderingCalls++; if (renderingFailure) throw Error('synthetic_render_failure');},
    PDFLib: {PDFDocument: {create: async () => ({setTitle() {}, setAuthor() {}, setCreator() {}, save: async () => new Uint8Array([37, 80, 68, 70])})}},
    delivery: async () => {state.delivered = true; return deliveryOutcome === 'cancelled' ? null : deliveryOutcome === 'failed' ? {error:'native_context_rejected'} : result;},
    crypto: uuid === 'missing' ? {} : {randomUUID: () => {if (uuid === 'throws') throw Error('synthetic_uuid_failure'); return 'synthetic-pdf-event-id';}},
    CustomEvent: function(type, options) {this.type = type; this.detail = options.detail;},
    window: {dispatchEvent(event) {if (dispatchThrows) throw Error('synthetic_dispatch_failure'); state.events.push({type: event.type, detail: event.detail});}},
  };
  if (uuid === 'no_crypto') delete context.crypto;
  vm.createContext(context);
  vm.runInContext(pdfFunction(body) + ';globalThis.runPDF=pdf;', context, {filename: 'pinned-easy-export.js'});
  try {
    const returned = await context.runPDF({title: 'اختبار اصطناعي', onError: message => state.onError.push(message)});
    return {...state, resolved: returned === result, cancelled:returned===null, busy: context.busy};
  } catch (error) {return {...state, resolved: false, error: error.message, busy: context.busy};}
}

await check('strict-module-and-asset-hashes-preserve-other-recovery-assets', () => {
  assert.equal(sha(original), PUBLIC81_PDF_BASELINE.moduleSha256);
  assert.equal(sha(originalAssets['/easy-export.js'].body), PUBLIC81_PDF_BASELINE.assetSha256);
  assert.equal(patch.manifest.patchedAssetSha256, sha(patchedAssets['/easy-export.js'].body));
  assert.equal(patch.manifest.targetCount, 1); assert.equal(patch.manifest.originalModulesModified, false);
  for (const [name, asset] of Object.entries(originalAssets)) if (name !== '/easy-export.js') assert.deepEqual(patchedAssets[name], asset);
  assert.throws(() => patchPublic81Pdf(original + '\n'), /public81_pdf_module_hash_changed/);
  assert.throws(() => patchPublic81Pdf(patch.code), /public81_pdf_module_hash_changed/);
});
for (const uuid of ['missing', 'no_crypto', 'throws']) await check('delivered-pdf-survives-uuid-' + uuid, async () => {
  const actual = await exercise({uuid});
  assert.equal(actual.delivered, true); assert.equal(actual.released, true); assert.equal(actual.resolved, true);
  assert.equal(actual.error, undefined); assert.deepEqual(actual.onError, []); assert.equal(actual.events.length, 0); assert.equal(actual.busy, false);
});
await check('delivered-pdf-survives-optional-event-dispatch-error', async () => {
  const actual = await exercise({dispatchThrows: true});
  assert.equal(actual.delivered, true); assert.equal(actual.resolved, true); assert.equal(actual.error, undefined);
  assert.deepEqual(actual.onError, []); assert.equal(actual.busy, false); assert.equal(actual.released, true);
});
await check('supported-uuid-notifies-once-after-successful-delivery', async () => {
  const actual = await exercise();
  assert.equal(actual.delivered, true); assert.equal(actual.resolved, true); assert.equal(actual.events.length, 1);
  assert.equal(actual.events[0].type, 'nafs:pdf-prepared'); assert.equal(actual.events[0].detail.id, 'synthetic-pdf-event-id');
  assert.deepEqual(actual.onError, []); assert.equal(actual.busy, false); assert.equal(actual.released, true);
});
await check('real-rendering-failure-still-rejects-and-never-delivers-or-notifies', async () => {
  const actual = await exercise({renderingFailure: true});
  assert.equal(actual.resolved, false); assert.equal(actual.delivered, false); assert.equal(actual.error, 'synthetic_render_failure');
  assert.deepEqual(actual.onError, ['synthetic_render_failure']); assert.equal(actual.events.length, 0);
  assert.equal(actual.renderingCalls, 1); assert.equal(actual.busy, false); assert.equal(actual.released, true);
});
await check('native-context-failure-reaches-caller-with-retry-notice-retained', async () => {
  const actual = await exercise({deliveryOutcome:'failed'});
  assert.equal(actual.resolved,false);assert.equal(actual.error,'native_context_rejected');
  assert.deepEqual(actual.onError,['native_context_rejected']);assert.equal(actual.events.length,0);
  assert.equal(actual.noticeRemoved,false,'retry notice belongs to delivery after preparation ends');
  assert.equal(actual.busy,false);assert.equal(actual.released,true);
});
await check('cancelled-delivery-does-not-publish-prepared-event', async () => {
  const actual = await exercise({deliveryOutcome:'cancelled'});
  assert.equal(actual.cancelled,true);assert.equal(actual.resolved,false);assert.equal(actual.events.length,0);
  assert.deepEqual(actual.onError,[]);assert.equal(actual.busy,false);assert.equal(actual.released,true);
});
const pass = checks.every(row => row.pass);
console.log(JSON.stringify({suite: 'public81-pdf-notification', mode: baseline ? 'baseline-expected-failure' : 'patched-candidate', pass,
  scope: 'AST-extracted actual pdf function; deterministic raster/delivery stubs, no browser, network, production data or module writes',
  manifest: patch.manifest, checks}, null, 2));
if (!pass) process.exitCode = 1;
