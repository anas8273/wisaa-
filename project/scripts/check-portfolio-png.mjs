import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {inflateSync, crc32} from 'node:zlib';
import {encodePortfolioPng} from '../cloudflare/published81/pdf-portfolio-png.mjs';

// Actual export plus its injected declaration. Native zlib independently
// validates PNG chunks and exact RGBA rows; stream doubles exercise lifecycle.
const root = path.resolve(import.meta.dirname, '..'), checks = [];
const pixels = new Uint8ClampedArray([0, 0, 0, 0, 25, 44, 69, 255, 11, 12, 13, 100, 240, 241, 242, 1]);
const canvas = () => ({width: 2, height: 2, reads: 0, fallbackCalls: 0,
  getContext() {this.reads++; return {getImageData: () => ({data: pixels})};},
  toDataURL() {this.fallbackCalls++; throw Error('Unexpected fallback with a native compression stream');}});
const declaration = encodePortfolioPng.toString();
function fixture({stall = false, throwStream = false, readFailure = false, noCompressionStream = false} = {}) {
  const state = {active: true, timers: new Map(), serial: 0, cancelled: false, aborted: false, released: 0};
  let completeRead;
  class FakeStream {
    constructor() {
      if (throwStream) throw Error('synthetic_native_stream_failure');
      this.readable = {getReader: () => ({read: () => readFailure ? Promise.reject(Error('synthetic_read_failure')) : new Promise(resolve => {completeRead = resolve;}),
        cancel() {state.cancelled = true; completeRead?.({done: true}); return Promise.resolve();}, releaseLock() {state.released++;}})};
      this.writable = {getWriter: () => ({write: async () => {}, close: async () => {}, abort: async () => {state.aborted = true;}, releaseLock() {state.released++;}})};
    }
  }
  const context = vm.createContext({Uint8Array, Uint32Array, DataView, btoa,
    CompressionStream: noCompressionStream ? undefined : stall || throwStream || readFailure ? FakeStream : CompressionStream,
    setTimeout: (callback, milliseconds) => {const id = ++state.serial; state.timers.set(id, {callback, milliseconds, type: 'timeout'}); return id;},
    setInterval: (callback, milliseconds) => {const id = ++state.serial; state.timers.set(id, {callback, milliseconds, type: 'interval'}); return id;},
    clearTimeout: id => state.timers.delete(id), clearInterval: id => state.timers.delete(id)});
  vm.runInContext(declaration + ';globalThis.encode=encodePortfolioPng;', context, {filename: 'actual-portfolio-png-injected.js'});
  return {state, run: (image = canvas()) => context.encode(image, () => state.active), context};
}
function verifyPng(encoded) {
  assert.ok(encoded.startsWith('data:image/png;base64,')); const bytes = Buffer.from(encoded.split(',')[1], 'base64');
  assert.deepEqual(Array.from(bytes.subarray(0, 8)), [137, 80, 78, 71, 13, 10, 26, 10]);
  const chunks = [], compressed = [];
  for (let offset = 8; offset < bytes.length;) {
    const length = bytes.readUInt32BE(offset), end = offset + length + 12; assert.ok(end <= bytes.length);
    const type = bytes.subarray(offset + 4, offset + 8).toString(), data = bytes.subarray(offset + 8, offset + 8 + length);
    assert.equal(bytes.readUInt32BE(offset + 8 + length), crc32(bytes.subarray(offset + 4, offset + 8 + length)) >>> 0, type + ' CRC');
    if (type === 'IHDR') {assert.equal(length, 13); assert.equal(data.readUInt32BE(0), 2); assert.equal(data.readUInt32BE(4), 2); assert.deepEqual(Array.from(data.subarray(8)), [8, 6, 0, 0, 0]);}
    if (type === 'IDAT') compressed.push(data);
    chunks.push(type); offset = end;
  }
  assert.deepEqual(chunks, ['IHDR', 'IDAT', 'IEND']);
  const rows = inflateSync(Buffer.concat(compressed)); assert.equal(rows.length, 18); assert.equal(rows[0], 0); assert.equal(rows[9], 0);
  assert.deepEqual(Array.from(Buffer.concat([rows.subarray(1, 9), rows.subarray(10, 18)])), Array.from(pixels));
}
const actualCanvas = canvas(), actualPng = await encodePortfolioPng(actualCanvas, () => true); verifyPng(actualPng);
assert.deepEqual([actualCanvas.width, actualCanvas.height, actualCanvas.reads, actualCanvas.fallbackCalls], [2, 2, 1, 0]);
checks.push('Actual export produces PNG RGBA8/noninterlaced with independently verified CRC32, zlib inflate and exact zero/opaque/partial-alpha channel values.');
{
  const f = fixture(), image = canvas(), before = Array.from(pixels), encoded = await f.run(image); verifyPng(encoded);
  assert.deepEqual(Array.from(pixels), before); assert.deepEqual([image.width, image.height, image.reads], [2, 2, 1]); assert.equal(f.state.timers.size, 0); assert.equal(f.state.released, 0);
  checks.push('Actual toString declaration runs without imports/module state; source pixels and dimensions remain unchanged and all virtual timers clear.');
}
for (const kind of ['cancel', 'timeout']) {
  const f = fixture({stall: true}), image = canvas(), operation = f.run(image);
  const timer = [...f.state.timers.values()].find(value => value.type === (kind === 'cancel' ? 'interval' : 'timeout'));
  if (kind === 'cancel') assert.equal(timer.milliseconds, 100); else assert.ok(timer.milliseconds > 0 && timer.milliseconds <= 20000);
  if (kind === 'cancel') f.state.active = false; timer.callback();
  await assert.rejects(operation, error => error.code === (kind === 'cancel' ? 'portfolio_cancelled' : 'portfolio_png_timeout'));
  assert.equal(f.state.cancelled, true); assert.equal(f.state.aborted, true); assert.equal(f.state.timers.size, 0); assert.equal(image.fallbackCalls, 0);
  assert.equal(f.state.released, 2);
  checks.push('Stalled native compression ' + kind + ' cancels reader/aborts writer, clears deadlines, and never falls back or returns a PNG.');
}
{
  const f = fixture(); f.state.active = false; const image = canvas(); await assert.rejects(f.run(image), error => error.code === 'portfolio_cancelled'); assert.equal(image.reads, 0);
  await assert.rejects(f.context.encode(image, () => {throw Error('invalid_current');}), error => error.code === 'portfolio_cancelled');
  f.state.active = true; const large = canvas(); large.width = 16777217; large.height = 1; await assert.rejects(f.run(large), /أبعاد/); assert.equal(large.reads, 0);
  for (const option of [{throwStream: true}, {readFailure: true}]) {
    const broken = fixture(option), candidate = canvas(); await assert.rejects(broken.run(candidate), /synthetic_/); assert.equal(broken.state.timers.size, 0); assert.equal(candidate.fallbackCalls, 0);
  }
  checks.push('Invalid current/dimensions reject before pixel access; constructor/read failures preserve their error and never invoke the legacy encoder.');
}
{
  const f = fixture({noCompressionStream: true}), image = {width: 2, height: 2, calls: 0, getContext() {throw Error('Fallback must not read pixels');}, toDataURL(type) {assert.equal(type, 'image/png'); this.calls++; return actualPng;}};
  assert.equal(await f.run(image), actualPng); assert.equal(image.calls, 1); assert.equal(f.state.timers.size, 0);
  await assert.rejects(f.run({...image, toDataURL: () => 'data:,'}), /PNG/);
  await assert.rejects(f.run({...image, toDataURL: () => null}), /PNG/);
  await assert.rejects(f.run({...image, toDataURL() {f.state.active = false; return actualPng;}}), error => error.code === 'portfolio_cancelled');
  checks.push('Only unavailable CompressionStream uses native canvas PNG, with pre/post current checks and a valid PNG prefix; malformed or cancelled fallback is rejected.');
}
const source = await fs.readFile(path.join(root, 'cloudflare/published81/pdf-portfolio-png.mjs'), 'utf8');
const report = {passed: true, evidenceType: 'harness-test', sourceSha256: createHash('sha256').update(source).digest('hex'), selfContainedInjection: true, nativeNodeCrc32: true, checks,
  limits: ['Synthetic two-pixel-row/stream lifecycle fixtures do not prove real page pixels. Independent same-canvas Chrome/Pillow and SDK/Poppler receipts are separate.', 'No full248 file-size/receipt, hosted identity, physical-device or overall acceptance claim.']};
if (process.argv[2]) {const output = path.resolve(process.argv[2]); await fs.mkdir(path.dirname(output), {recursive: true}); await fs.writeFile(output, JSON.stringify(report, null, 2) + '\n');}
console.log(JSON.stringify(report, null, 2));
