// Execute the real patched prepare() with measured canvas allocations.
// Layout and image decoding are controlled here. Browser visual QA is separate.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {parse} from 'acorn';
import {patchPublic81Pdf} from '../cloudflare/published81/pdf-build-patch.mjs';

const root = path.resolve(import.meta.dirname, '..');
const original = await fs.readFile(path.join(root, 'cloudflare/published81/modules/pdf-assets.js'), 'utf8');
const patched = patchPublic81Pdf(original);
const module = parse(patched.code, {ecmaVersion: 'latest', sourceType: 'module'});
const asset = module.body[0].declaration.declarations[0].init.properties.find(property => property.key.value === '/easy-export.js');
const script = asset.value.properties.find(property => (property.key.name || property.key.value) === 'body').value.value;
let preparation, resourceWait;
function visit(node) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'FunctionDeclaration' && node.id?.name === 'prepare') preparation = script.slice(node.start, node.end);
  if (node.type === 'FunctionDeclaration' && node.id?.name === 'waitForPdfResource') resourceWait = script.slice(node.start, node.end);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') visit(value);
  }
}
visit(parse(script, {ecmaVersion: 'latest'}));
assert(preparation && resourceWait);

async function measure(naturalWidth, naturalHeight) {
  const allocations = [], stages = [], canvases = [];
  let yielded = 0;
  const image = {naturalWidth, naturalHeight, complete: true, decode: async () => {}};
  const document = {
    fonts: {ready: Promise.resolve()},
    images: [image],
    querySelectorAll(selector) {return selector === '.nafs-pdf-moe img' ? [image] : [];},
    createElement(tag) {
      assert.equal(tag, 'canvas');
      const canvas = {width: 0, height: 0, toDataURL: () => 'data:image/png;bounded-logo'};
      canvas.getContext = () => ({
        drawImage(...args) {canvas.drawArguments = args;},
        getImageData(x, y, width, height) {
          allocations.push({width, height, bytes: width * height * 4});
          const data = new Uint8ClampedArray(width * height * 4);
          // Two opaque dark pixels exercise the retained crop operation.
          data[3] = 255;
          data[data.length - 1] = 255;
          return {data};
        },
      });
      canvases.push(canvas);
      return canvas;
    },
  };
  const frame = {contentDocument: document, isConnected: true, remove() {this.isConnected = false;}};
  const context = vm.createContext({
    setTimeout, clearTimeout, setInterval, clearInterval,
    generation: 0, serial: Promise.resolve(), entries: [], logo: null,
    alive: () => true, validItem: () => false, trimEntries() {}, appendLegacy() {},
    renderFrame: async () => frame, paginate: () => [{}],
    delay: async () => {yielded++;},
    progress(options, stage) {stages.push(stage);},
  });
  vm.runInContext(resourceWait + '\n' + preparation + ';globalThis.runPreparation=prepare;', context);
  const result = await context.runPreparation({html: '<article>اختبار</article>', title: 'اختبار'});
  assert(result);
  assert.equal(allocations.length, 1);
  const allocation = allocations[0];
  assert(allocation.width <= 832 && allocation.height <= 832);
  assert(allocation.bytes <= 2768896);
  assert.deepEqual(canvases[0].drawArguments.slice(1), [0, 0, allocation.width, allocation.height]);
  assert(canvases[1].width <= 416 && canvases[1].height <= 256);
  assert.deepEqual(stages, ['frame', 'pagination', 'resources', 'logo', 'layout']);
  assert.equal(yielded, 3);
  assert.equal(image.src, 'data:image/png;bounded-logo');
  return {source: [naturalWidth, naturalHeight], allocation, finalLogo: [canvases[1].width, canvases[1].height], stages};
}

const checks = [];
for (const dimensions of [[4500, 4500], [10000, 2], [200, 100]]) checks.push(await measure(...dimensions));
assert.throws(() => patchPublic81Pdf(patched.code), /module_hash_changed/);
assert.throws(() => patchPublic81Pdf(original + '\n'), /module_hash_changed/);
const result = {passed: true, checks, changedSourceRejected: true, duplicatePatchRejected: true,
  limits: ['Controlled DOM/canvas allocation test of actual prepare(). Native raster rendering and download receipt require browser QA.']};
await fs.writeFile(path.join(root, 'docs/pdf-preparation-checks.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result, null, 2));
