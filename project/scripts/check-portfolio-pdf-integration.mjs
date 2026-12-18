import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {parse} from 'acorn';
import {patchPublic81Pdf, PUBLIC81_PDF_BASELINE} from '../cloudflare/published81/pdf-build-patch.mjs';

// Execute the functions extracted from the generated asset, rather than a
// parallel implementation. DOM, canvas, PDFLib and delivery are deterministic
// doubles: this is an integration harness, not evidence of rendered pixels.
const root = path.resolve(import.meta.dirname, '..');
const source = fs.readFileSync(path.join(root, 'cloudflare/published81/modules/pdf-assets.js'), 'utf8');
const patch = patchPublic81Pdf(source), checks = [];
const sha = value => createHash('sha256').update(value).digest('hex');
function walk(node, visit) {
  if (!node || typeof node !== 'object') return;
  if (typeof node.type === 'string') visit(node);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(child => walk(child, visit));
    else if (value && typeof value === 'object') walk(value, visit);
  }
}
function assets(code) {
  const files = [];
  walk(parse(code, {ecmaVersion: 'latest', sourceType: 'module'}), node => {
    if (node.type === 'VariableDeclarator' && node.id?.name === 'files') files.push(node);
  });
  assert.equal(files.length, 1);
  return Object.fromEntries(files[0].init.properties.map(asset => [asset.key.name ?? asset.key.value,
    Object.fromEntries(asset.value.properties.map(row => [row.key.name ?? row.key.value, row.value.value]))]));
}
const before = assets(source), after = assets(patch.code), body = after['/easy-export.js'].body;
const ast = parse(body, {ecmaVersion: 'latest'});
function declaration(name, type = 'FunctionDeclaration') {
  const matches = [];
  walk(ast, node => {if (node.type === type && node.id?.name === name) matches.push(node);});
  assert.equal(matches.length, 1, name + ' is unique in the actual patched asset');
  return matches[0];
}
const fn = name => {const node = declaration(name); return body.slice(node.start, node.end);};
const variable = name => {const node = declaration(name, 'VariableDeclarator'); return 'const ' + body.slice(node.start, node.end) + ';';};
const compile = (context, names, variables = []) => {
  vm.createContext(context);
  vm.runInContext(variables.map(variable).join('\n') + '\n' + names.map(fn).join('\n') + '\n' +
    names.map(name => `globalThis.run_${name}=${name};`).join('\n'), context, {filename: 'actual-patched-easy-export.js'});
  return context;
};
async function check(name, run) {
  try {await run(); checks.push({name, pass: true});}
  catch (error) {checks.push({name, pass: false, error: String(error?.stack || error)});}
}
const jpeg = name => 'data:image/jpeg;base64,' + Buffer.from(name).toString('base64');
const png = name => 'data:image/png;base64,' + Buffer.from(name).toString('base64');
const bgA = jpeg('mock background A'), bgB = jpeg('answer background B');
const layered = [
  {image: png('foreground 1'), background: bgA, links: [], text: 'المقارنة ٣/٨ < ٥/٨'},
  {image: png('foreground 2'), background: bgA, links: [], text: 'الطرح ١٢ − ٥ = ٧'},
  {image: png('foreground 3'), background: bgB, links: [], text: 'معادلة ٢س + ٣ = ٩'},
  {image: jpeg('cover'), links: [], text: 'غلاف'},
];
const classes = (...names) => ({contains: name => names.includes(name)});
const deferred = () => {let resolve; const promise = new Promise(done => {resolve = done;}); return {promise, resolve};};

async function exercisePdf({rasters = layered, school = true, pauseBackground, pauseEmbedding, invalidate = 'active', invalidNavigation = false} = {}) {
  const state = {active: true, valid: true, log: [], pages: [], onError: [], released: false, noticeRemoved: false};
  const gate = deferred(), entered = deferred();
  const item = {pages: rasters.map(() => ({classList: classes(...(school ? ['nafs-portfolio-pdf-page'] : []))})), rasters};
  const result = {pages: item.pages.length, filename: 'harness-only.pdf'};
  const imageObject = image => ({image, async embed() {
    state.log.push(['embedStart', image]);
    if (image === pauseEmbedding) {entered.resolve(); await gate.promise;}
    state.log.push(['embedFinish', image]);
  }});
  const pdfDoc = {
    setTitle() {}, setAuthor() {}, setCreator() {},
    async embedPng(image) {state.log.push(['embedPng', image]); return imageObject(image);},
    async embedJpg(image) {
      state.log.push(['embedJpg', image]);
      if (image === pauseBackground) {entered.resolve(); await gate.promise;}
      return imageObject(image);
    },
    addPage(size) {
      const index = state.pages.length, page = {drawImage(image, box) {
        state.log.push(['draw', index, image.image, JSON.parse(JSON.stringify(box))]);
      }};
      assert.deepEqual(Array.from(size), [595.28, 841.89]);
      state.pages.push(page); state.log.push(['addPage', index]); return page;
    },
    async save() {state.log.push(['save']); return new Uint8Array([37, 80, 68, 70]);},
  };
  const context = compile({
    busy: false,
    document: {createElement: () => ({setAttribute() {}, style: {}, remove() {state.noticeRemoved = true;}}),
      querySelectorAll: () => [], body: {append() {}}},
    authorize: async () => {state.log.push(['authorize']); return true;},
    alive: () => state.active, validItem: () => state.valid,
    prepareLibraries: async () => {}, prepare: async () => item,
    retain: () => () => {state.released = true;},
    rasters: async actualItem => {assert.equal(actualItem, item); state.log.push(['rasters']);},
    PDFLib: {PDFDocument: {create: async () => pdfDoc}},
    addLinks: (_doc, page, element) => {assert.ok(state.pages.includes(page)); assert.ok(item.pages.includes(element)); state.log.push(['links']);},
    delay: async () => {},
    appendPortfolioNavigation: (doc, pages) => {
      assert.equal(doc, pdfDoc); assert.equal(pages, item.pages);
      state.log.push(['navigation', state.pages.length]);
      return {applied: true, unresolved: invalidNavigation ? 1 : 0, invalidRects: 0};
    },
    delivery: async (bytes, _options, actualItem) => {
      assert.deepEqual(Array.from(bytes), [37, 80, 68, 70]); assert.equal(actualItem, item);
      state.log.push(['delivery']); return result;
    },
    crypto: {}, window: {dispatchEvent() {throw Error('no telemetry id in harness');}}, CustomEvent: function() {},
  }, ['pdf', 'worksheetTextLines', 'addWorksheetTextLayer']);
  const running = context.run_pdf({title: 'اختبار دمج معزول', onError: message => state.onError.push(message)});
  if (pauseBackground || pauseEmbedding) {
    // A broken earlier integration must fail this test, not leave it waiting
    // forever for an embed call that was never reached.
    await Promise.race([entered.promise, running.then(
      () => {throw Error('PDF settled before reaching the background await');},
      error => {throw error;},
    )]);
    state[invalidate] = false; gate.resolve();
  }
  try {state.returned = await running;} catch (error) {state.error = error.message;}
  state.busy = context.busy;
  return {state, result};
}

function rasterElement({school = true, background, image, name = 'صفحة'} = {}) {
  return {
    classList: classes(...(school ? ['nafs-portfolio-pdf-page'] : ['nafs-legacy-page'])),
    getBoundingClientRect: () => ({width: 794, left: 0, top: 0}), querySelector: () => null, querySelectorAll: () => [],
    innerText: name, background, image,
  };
}
function rasterHarness(pages, {encodingError} = {}) {
  const state = {active: true, valid: true, renders: 0, releases: 0, encodings: [], nativeEncodings: [], canvases: []};
  const context = compile({
    rasterSerial: Promise.resolve(), validItem: () => state.valid, alive: () => state.active,
    progress() {}, retain: () => () => {state.releases++;}, prepareLibraries: async () => {}, delay: async () => {},
    renderPdfPage: async (_item, el) => {
      state.renders++;
      if (el.background) el._nafesPortfolioBackground = el.background;
      const canvas = {width: 1588, height: 2246, toDataURL(type, quality) {state.encodings.push({type, quality}); return el.image;}};
      state.canvases.push(canvas); return canvas;
    },
    applySheetMonochrome: async () => {}, safeUrl: () => null,
    encodePortfolioPng: async (canvas, current) => {
      assert.equal(current(), true); state.nativeEncodings.push(canvas);
      if (encodingError) throw encodingError;
      return canvas.toDataURL('image/png');
    },
  }, ['rasters']);
  const item = {pages, options: {}};
  return {state, item, run: () => context.run_rasters(item)};
}

await check('verified-baseline-single-asset-and-injected-functions-parse', () => {
  assert.equal(sha(source), PUBLIC81_PDF_BASELINE.moduleSha256);
  assert.equal(sha(body), patch.manifest.patchedAssetSha256);
  for (const [name, asset] of Object.entries(before)) if (name !== '/easy-export.js') assert.deepEqual(after[name], asset);
  for (const name of ['pdf', 'rasters', 'pageImages', 'renderPdfPage', 'renderPdfPageAttempt', 'portfolioBackgroundKey', 'withPortfolioPaintMode', 'renderPortfolioPage', 'encodePortfolioPng']) fn(name);
});
await check('pdf-three-layered-leaves-two-backgrounds-and-cover-preserve-layer-order', async () => {
  const {state, result} = await exercisePdf();
  assert.equal(state.returned, result); assert.equal(state.error, undefined); assert.deepEqual(state.onError, []);
  assert.equal(state.pages.length, 4); assert.equal(state.released, true); assert.equal(state.busy, false);
  const jpgs = state.log.filter(row => row[0] === 'embedJpg').map(row => row[1]);
  assert.deepEqual(jpgs, [bgA, bgB, layered[3].image], 'the shared background is embedded once per PDF document');
  assert.deepEqual(state.log.filter(row => row[0] === 'embedPng').map(row => row[1]), layered.slice(0, 3).map(row => row.image));
  assert.deepEqual(state.log.filter(row => row[0] === 'draw').map(row => row.slice(1, 3)), [
    [0, bgA], [0, layered[0].image], [1, bgA], [1, layered[1].image], [2, bgB], [2, layered[2].image], [3, layered[3].image],
  ]);
  assert.deepEqual(state.log.filter(row => row[0] === 'embedStart').map(row => row[1]), [
    layered[0].image, bgA, layered[1].image, layered[2].image, bgB, layered[3].image,
  ], 'school PNG, shared JPEG backgrounds and JPEG cover are embedded eagerly');
  for (const draw of state.log.filter(row => row[0] === 'draw')) {
    const embeddedAt = state.log.findIndex(row => row[0] === 'embedFinish' && row[1] === draw[2]);
    assert.ok(embeddedAt >= 0 && embeddedAt < state.log.indexOf(draw), 'embedding completes before drawing that layer');
  }
  for (const row of state.log.filter(row => row[0] === 'draw')) assert.deepEqual(row[3], {x: 0, y: 0, width: 595.28, height: 841.89});
  const operations = state.log.map(row => row[0]);
  assert.ok(operations.lastIndexOf('draw') < operations.indexOf('navigation'));
  assert.deepEqual(state.log.find(row => row[0] === 'navigation'), ['navigation', 4]);
  assert.ok(operations.indexOf('navigation') < operations.indexOf('save'));
  assert.ok(operations.indexOf('save') < operations.indexOf('delivery'));
});
await check('background-embedding-cache-is-scoped-to-one-pdf-document', async () => {
  const first = await exercisePdf(), second = await exercisePdf();
  for (const {state} of [first, second]) assert.equal(state.log.filter(row => row[0] === 'embedJpg' && row[1] === bgA).length, 1);
});
await check('cancellation-during-background-await-prevents-draw-save-navigation-and-delivery', async () => {
  const {state} = await exercisePdf({pauseBackground: bgA});
  assert.equal(state.returned, null); assert.equal(state.error, undefined); assert.deepEqual(state.onError, []);
  for (const operation of ['draw', 'navigation', 'save', 'delivery']) assert.equal(state.log.some(row => row[0] === operation), false, operation);
  assert.equal(state.released, true); assert.equal(state.noticeRemoved, true); assert.equal(state.busy, false);
});
for (const layer of ['foreground', 'background']) for (const invalidate of ['active', 'valid']) {
  await check(`${invalidate}-cancellation-during-eager-${layer}-embed-prevents-delivery`, async () => {
    const image = layer === 'foreground' ? layered[0].image : bgA;
    const {state} = await exercisePdf({pauseEmbedding: image, invalidate});
    assert.equal(state.returned, null); assert.equal(state.error, undefined); assert.deepEqual(state.onError, []);
    assert.equal(state.log.filter(row => row[0] === 'embedStart' && row[1] === image).length, 1);
    assert.equal(state.log.filter(row => row[0] === 'embedFinish' && row[1] === image).length, 1);
    for (const operation of ['draw', 'navigation', 'save', 'delivery']) assert.equal(state.log.some(row => row[0] === operation), false, operation);
    assert.equal(state.pages.length, layer === 'foreground' ? 0 : 1);
    assert.equal(state.released, true); assert.equal(state.noticeRemoved, true); assert.equal(state.busy, false);
  });
}
await check('generic-png-still-embeds-and-draws-one-image-without-school-navigation', async () => {
  const image = png('generic report'), {state, result} = await exercisePdf({school: false, rasters: [{image}]});
  assert.equal(state.returned, result); assert.equal(state.log.filter(row => row[0] === 'embedJpg').length, 0);
  assert.deepEqual(state.log.filter(row => row[0] === 'embedPng'), [['embedPng', image]]);
  assert.deepEqual(state.log.filter(row => row[0] === 'draw').map(row => row.slice(1, 3)), [[0, image]]);
  assert.equal(state.log.some(row => ['embedStart', 'embedFinish'].includes(row[0])), false, 'generic PNG retains the existing lazy embedding behavior');
  assert.equal(state.log.some(row => row[0] === 'navigation'), false);
});
await check('invalid-school-navigation-cannot-save-or-deliver', async () => {
  const {state} = await exercisePdf({invalidNavigation: true});
  assert.match(state.error, /فهرس/); assert.equal(state.onError.length, 1);
  assert.equal(state.log.some(row => ['save', 'delivery'].includes(row[0])), false);
  assert.equal(state.released, true); assert.equal(state.busy, false);
});
await check('raster-encoding-uses-lossless-foreground-school-jpeg-cover-and-generic-png', async () => {
  const harness = rasterHarness([
    rasterElement({background: bgA, image: png('fg')}), rasterElement({image: jpeg('cover')}), rasterElement({school: false, image: png('generic')}),
  ]);
  const first = await harness.run(), second = await harness.run();
  assert.equal(first, second); assert.equal(first, harness.item.rasters); assert.equal(harness.state.renders, 3); assert.equal(harness.state.releases, 1);
  assert.deepEqual(harness.state.encodings, [{type: 'image/png', quality: undefined}, {type: 'image/jpeg', quality: 0.92}, {type: 'image/png', quality: undefined}]);
  assert.equal(harness.state.nativeEncodings.length, 1, 'only the cached school foreground uses the native lossless encoder');
  assert.equal(first[0].background, bgA); assert.equal(Object.hasOwn(first[1], 'background'), false); assert.equal(Object.hasOwn(first[2], 'background'), false);
  for (const canvas of harness.state.canvases) assert.deepEqual([canvas.width, canvas.height], [1, 1]);
});
await check('raster-character-budget-counts-each-background-once-and-rejects-overflow', async () => {
  // Length-only encoder tokens avoid allocating 80 MB in a harness. They test
  // the actual accounting branch, not real encoding or attainable PDF size.
  const budgetToken = length => ({length}), shared = budgetToken(35_000_000);
  const runBudget = uniqueLength => rasterHarness([
    rasterElement({background: shared, image: budgetToken(5_000_000)}),
    rasterElement({background: shared, image: budgetToken(5_000_000)}),
    rasterElement({background: budgetToken(uniqueLength), image: budgetToken(5_000_000)}),
  ]);
  const fits = runBudget(30_000_000); assert.equal((await fits.run()).length, 3, 'exactly 80M chars fits when the shared background is counted once');
  const over = runBudget(30_000_001); await assert.rejects(over.run(), /حجم المستند كبير/);
  assert.equal(over.item.rasters, undefined); assert.equal(over.item.rasterPromise, null);
  assert.equal(over.state.releases, 1); for (const canvas of over.state.canvases) assert.deepEqual([canvas.width, canvas.height], [1, 1]);
});
await check('failed-native-png-disposes-canvas-and-cannot-publish-a-raster-cache', async () => {
  const cancelled = Error('تغيّر المستند؛ أعد فتح المعاينة.'); cancelled.code = 'portfolio_cancelled';
  const harness = rasterHarness([rasterElement({background: bgA, image: png('discarded')})], {encodingError: cancelled});
  await assert.rejects(harness.run(), error => error === cancelled);
  assert.equal(harness.item.rasters, undefined); assert.equal(harness.item.rasterPromise, null);
  assert.equal(harness.state.releases, 1);
  assert.equal(harness.state.canvases.length, 1);
  assert.deepEqual([harness.state.canvases[0].width, harness.state.canvases[0].height], [1, 1]);
});
await check('preview-and-print-use-the-same-cached-two-layer-markup-with-escaped-overlays', () => {
  const context = compile({}, ['pageImages'], ['escape']);
  const fixture = layered.map(row => ({...row}));
  fixture[0].links = [{href: 'https://drive.google.com/file/d/x?x=1&y=2', text: '<مرجع>', x: 10, y: 20, width: 30, height: 40}];
  fixture[0].text = '<script>untrusted text</script>';
  const item = {rasters: fixture, pages: Array(4).fill({}), options: {title: '<عنوان>'}};
  const html = context.run_pageImages(item), again = context.run_pageImages(item);
  assert.equal(html, again); assert.equal((html.match(/<section /g) || []).length, 4);
  assert.equal((html.match(/aria-hidden="true"/g) || []).length, 3);
  assert.equal((html.match(/style="position:relative;display:block;width:100%;height:auto"/g) || []).length, 4);
  const sections = html.split('</section>').filter(Boolean);
  for (let index = 0; index < 3; index++) {
    const section = sections[index]; assert.ok(section.indexOf('src="' + fixture[index].background + '"') < section.indexOf('src="' + fixture[index].image + '"'));
    assert.ok(section.includes('position:absolute;inset:0;width:100%;height:100%'));
  }
  assert.equal(sections[3].includes('aria-hidden="true"'), false);
  assert.ok(html.includes('x=1&amp;y=2')); assert.ok(html.includes('&lt;مرجع&gt;')); assert.ok(html.includes('&lt;عنوان&gt;'));
  assert.ok(html.includes('&lt;script&gt;untrusted text&lt;/script&gt;')); assert.equal(html.includes('<script>'), false);
  for (const caller of ['mount', 'printDocument']) {
    let calls = 0; walk(declaration(caller), node => {if (node.type === 'CallExpression' && node.callee?.name === 'pageImages') calls++;});
    assert.equal(calls, 1, caller + ' reuses the actual pageImages function');
  }
});
await check('only-school-article-with-flow-uses-layered-renderer-and-capture-mode-is-forwarded', async () => {
  const calls = [], item = {}, options = {};
  const context = compile({validItem: actual => actual === item, alive: actual => actual === options,
    renderPdfPageAttempt: async (element, current, deadline, mode) => {assert.equal(current(), true); calls.push(['attempt', element.name, deadline, mode]); return {element, mode};},
    renderPortfolioPage: async (actual, element, current, attempt) => {
      assert.equal(actual, item); assert.equal(current(), true); calls.push(['layered', element.name]);
      await attempt('background'); return attempt('foreground');
    },
  }, ['renderPdfPage']);
  const make = (name, school, article, flow) => ({name, classList: classes(...(school ? ['nafs-portfolio-pdf-page'] : [])), matches: selector => selector === 'article.np-page' && article, querySelector: () => flow ? {} : null});
  await context.run_renderPdfPage(item, make('eligible', true, true, true), options);
  for (const element of [make('cover', true, true, false), make('generic', false, true, true), make('other-tag', true, false, true)]) await context.run_renderPdfPage(item, element, options);
  assert.deepEqual(calls, [
    ['layered', 'eligible'], ['attempt', 'eligible', 20000, 'background'], ['attempt', 'eligible', 20000, 'foreground'],
    ['attempt', 'cover', 20000, undefined], ['attempt', 'generic', 20000, undefined], ['attempt', 'other-tag', 20000, undefined],
  ]);
});
await check('actual-render-attempt-keeps-foreground-transparent-and-ignores-only-other-school-leaves', async () => {
  const calls = [], timers = new Set(), owner = {querySelectorAll: () => []};
  const captured = {width: 1588, height: 2246, released: false, _nafesReleaseWordCapture() {this.released = true;}};
  let serial = 0;
  const context = compile({
    setTimeout: () => {const token = ++serial; timers.add(token); return token;}, setInterval: () => {const token = ++serial; timers.add(token); return token;},
    clearTimeout: token => timers.delete(token), clearInterval: token => timers.delete(token),
    html2canvas: async (element, options) => {calls.push({element, options}); return options.canvas || {width: 1588, height: 2246};},
    portfolioWordCanvas: (_element, words) => {assert(Array.isArray(words)); return captured;},
  }, ['renderPdfPageAttempt']);
  const school = {classList: classes('nafs-portfolio-pdf-page'), ownerDocument: owner};
  const sibling = {classList: classes('nafs-portfolio-pdf-page')}, generic = {classList: classes(), ownerDocument: owner};
  await context.run_renderPdfPageAttempt(school, () => true, 20000, 'foreground');
  assert.equal(calls[0].options.backgroundColor, null); assert.equal(calls[0].options.scale, 2);
  assert.equal(Object.hasOwn(calls[0].options, 'canvas'), false, 'ordinary school pages use the pinned renderer and its original font context');
  assert.equal(calls[0].options.ignoreElements(school), false); assert.equal(calls[0].options.ignoreElements(sibling), true); assert.equal(calls[0].options.ignoreElements(generic), false);
  await context.run_renderPdfPageAttempt(school, () => true, 20000, 'background'); assert.equal(calls[1].options.backgroundColor, '#ffffff');
  await context.run_renderPdfPageAttempt(generic, () => true, 20000); assert.equal(calls[2].options.backgroundColor, '#ffffff'); assert.equal(calls[2].options.ignoreElements(sibling), false);
  assert.equal(Object.hasOwn(calls[2].options, 'canvas'), false, 'generic documents keep their original canvas creation');
  assert.equal(Object.hasOwn(calls[1].options, 'canvas'), false, 'school backgrounds also use the ordinary renderer');
  assert.equal(await context.run_renderPdfPageAttempt(school, () => true, 20000, 'foreground', []), captured);
  assert.equal(calls[3].options.canvas, captured); assert.equal(captured.released, true);
  assert.deepEqual([captured.width, captured.height], [1588, 2246]);
  assert.equal(timers.size, 0); await assert.rejects(context.run_renderPdfPageAttempt(school, () => false, 20000, 'foreground'), /تغيّر المستند/); assert.equal(timers.size, 0); assert.equal(calls.length, 4);
});
await check('source-link-host-additions-remain-exact-https-hosts-without-credentials', () => {
  const context = {URL, location: {href: 'https://nafes.example/school-readiness', origin: 'https://nafes.example'}};
  vm.createContext(context); vm.runInContext(variable('safeUrl') + ';globalThis.run=safeUrl;', context);
  for (const url of ['https://drive.google.com/file/d/reference/view', 'https://etec.gov.sa/', 'https://www.etec.gov.sa/', 'https://youtu.be/reference']) assert.equal(context.run(url), url);
  for (const url of ['http://drive.google.com/file/d/reference', 'https://drive.google.com.attacker.example/', 'https://user:pass@drive.google.com/', 'javascript:alert(1)', 'data:text/html,hello']) assert.equal(context.run(url), null);
});

const pass = checks.every(row => row.pass);
const report = {suite: 'portfolio-pdf-integration', pass, passed: pass, recordedAt: new Date().toISOString(), evidenceType: 'harness-test',
  evidence: 'harness-test: actual AST-extracted patched asset functions; deterministic DOM/canvas/PDFLib/delivery doubles; no browser or rendered-PDF claim',
  fixture: {layeredPages: 3, distinctBackgrounds: 2, sharedBackgroundUses: 2, jpegCovers: 1},
  hashes: {originalModule: sha(source), patchedAsset: sha(body)},
  limits: ['Navigation implementation is stubbed here and belongs to its separate unit test.', '80M branch uses length-only encoder tokens; no inferred full-book size.', 'Background/foreground visual parity requires actual Chromium/PDF acceptance.'],
  checks};
if (process.argv[2]) {
  const output = path.resolve(process.argv[2]);
  fs.mkdirSync(path.dirname(output), {recursive: true});
  fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
}
console.log(JSON.stringify(report, null, 2));
if (!pass) process.exitCode = 1;
