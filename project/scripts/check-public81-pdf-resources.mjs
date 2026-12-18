// Exercise the actual patched preparation/export functions with resources that
// never settle. Virtual deadlines avoid a slow test while checking the real
// queue, frame, status and busy-state cleanup. No browser acceptance is implied.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {parse} from 'acorn';
import {createHash} from 'node:crypto';
import {patchPublic81Pdf} from '../cloudflare/published81/pdf-build-patch.mjs';

const root = path.resolve(import.meta.dirname, '..');
const original = await fs.readFile(path.join(root, 'cloudflare/published81/modules/pdf-assets.js'), 'utf8');
const patched = patchPublic81Pdf(original);
const module = parse(patched.code, {ecmaVersion: 'latest', sourceType: 'module'});
const asset = module.body[0].declaration.declarations[0].init.properties.find(property => property.key.value === '/easy-export.js');
const script = asset.value.properties.find(property => (property.key.name || property.key.value) === 'body').value.value;
const functions = new Map();
function visit(node) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'FunctionDeclaration') functions.set(node.id.name, script.slice(node.start, node.end));
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') visit(value);
  }
}
visit(parse(script, {ecmaVersion: 'latest'}));
const baselineModule = parse(original, {ecmaVersion: 'latest', sourceType: 'module'});
const baselineAsset = baselineModule.body[0].declaration.declarations[0].init.properties.find(property => property.key.value === '/easy-export.js');
const baselineScript = baselineAsset.value.properties.find(property => (property.key.name || property.key.value) === 'body').value.value;
let baselinePagination;
function findPagination(node) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'FunctionDeclaration' && node.id?.name === 'paginate') baselinePagination = baselineScript.slice(node.start, node.end);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(findPagination);
    else if (value && typeof value === 'object') findPagination(value);
  }
}
findPagination(parse(baselineScript, {ecmaVersion: 'latest'}));
const sheetHook='const sheetPages=await paginateSheetPages({doc,source,pages,newPage,getState:()=>state,inlineSvg,maxHeight:CONTENT_H});if(sheetPages)return sheetPages;\n  ';
const portfolioHook='const portfolioPages=await paginatePortfolioPages({doc,source,inlineSvg});if(portfolioPages)return portfolioPages;';
assert(functions.get('paginate').includes(sheetHook), 'authored worksheet pagination must be installed');
assert(functions.get('paginate').includes(portfolioHook)&&functions.has('paginatePortfolioPages'),'measured school leaves must be preserved before worksheet/report fallback');
assert.equal(functions.get('paginate').replace('async function paginate(', 'function paginate(').replace(sheetHook,'').replace(portfolioHook,''), baselinePagination, 'generic report pagination remains the original fallback');
assert(functions.has('applySheetMonochrome'), 'whole-page monochrome conversion must be included');
assert(functions.get('rasters').includes("let image;try{await applySheetMonochrome(canvas,el,()=>validItem(item)&&alive(options));image=el._nafesPortfolioBackground?await encodePortfolioPng(canvas,()=>validItem(item)&&alive(options)):el.classList.contains('nafs-portfolio-pdf-page')?canvas.toDataURL('image/jpeg',0.92):canvas.toDataURL('image/png');}finally{canvas.width=canvas.height=1;}"), 'grayscale precedes caching; exact RGBA PNG retains the legacy generic encoder and disposes the canvas on success, failure or cancellation');
assert(functions.get('rasters').includes('countedPortfolioBackgrounds.has(background)'),'the memory cap counts a shared school background once');
const selected = ['waitForPdfResource', 'prepare', 'pdf'];
assert(selected.every(name => functions.has(name)));
const flush = () => new Promise(resolve => setImmediate(resolve));

function fixture(initialPhase) {
  let phase = initialPhase, nextId = 0, lateResolve;
  const timers = new Map(), intervals = new Map(), frames = [], statuses = [], errors = [];
  const stalled = new Promise(resolve => {lateResolve = resolve;});
  const context = vm.createContext({
    generation: 0, serial: Promise.resolve(), entries: [], logo: 'data:image/png;prepared', busy: false,
    alive: () => true, validItem: () => false, trimEntries() {}, appendLegacy() {},
    delay: async () => {}, progress() {}, prepareLibraries: async () => {}, authorize: async () => true,
    paginate: () => [{}], retain: () => () => {},
    rasters: async () => {throw Error('a failed resource must not reach rasterization');},
    setTimeout(callback, milliseconds) {const id = ++nextId;timers.set(id, {callback, milliseconds});return id;},
    clearTimeout(id) {timers.delete(id);},
    setInterval(callback, milliseconds) {const id = ++nextId;intervals.set(id, {callback, milliseconds});return id;},
    clearInterval(id) {intervals.delete(id);},
    document: {
      querySelectorAll: () => [], body: {append() {}},
      createElement() {
        const status = {style: {}, setAttribute() {}, remove() {this.removed = true;}};
        statuses.push(status);return status;
      },
    },
    renderFrame: async () => {
      const image = {complete: phase !== 'image', naturalWidth: 1, decode: () => stalled};
      const doc = {
        fonts: {ready: phase === 'font' ? stalled : phase === 'rejected' ? Promise.reject(Error('font-fetch-failed')) : Promise.resolve()},
        images: ['image', 'logo'].includes(phase) ? [image] : [],
        querySelectorAll: selector => selector === '.nafs-pdf-moe img' && phase === 'logo' ? [image] : [],
      };
      const frame = {contentDocument: doc, isConnected: true, remove() {this.isConnected = false;}};
      frames.push(frame);return frame;
    },
  });
  vm.runInContext(selected.map(name => functions.get(name)).join('\n') + '\nglobalThis.actualPdf=pdf;globalThis.actualPrepare=prepare;', context);
  return {context, timers, intervals, frames, statuses, errors, lateResolve, setPhase(value) {phase = value;}};
}

const checks = [];
for (const phase of ['font', 'image', 'logo']) {
  const run = fixture(phase);
  const outcome = run.context.actualPdf({html: '<article>فحص الموارد</article>', onError: message => run.errors.push(message)}).then(
    () => ({ok: true}), error => ({ok: false, message: error.message}),
  );
  await flush();
  assert.equal(run.timers.size, 1, phase + ' must have exactly one pending resource deadline');
  const [id, timer] = [...run.timers][0];
  assert.equal(timer.milliseconds, 20000);
  run.timers.delete(id);timer.callback();
  const result = await outcome;
  assert.equal(result.ok, false);
  assert.match(result.message, /أعد المحاولة/);
  assert.deepEqual(run.errors, [result.message]);
  assert.equal(run.context.busy, false);
  assert.equal(run.frames[0].isConnected, false);
  assert.equal(run.statuses[0].removed, true);
  assert.equal(run.context.entries.length, 0);
  assert.equal(run.timers.size, 0);
  assert.equal(run.intervals.size, 0);

  // A late response cannot turn the timed-out request into a cached document.
  run.lateResolve();await flush();
  assert.equal(run.context.entries.length, 0);
  run.setPhase('success');
  const retry = await run.context.actualPrepare({html: '<article>إعادة المحاولة</article>'});
  assert(retry && retry.frame.isConnected);
  assert.equal(run.context.entries.length, 1);
  assert.equal(run.timers.size, 0, 'successful resource waits must clear their deadlines');
  assert.equal(run.intervals.size, 0, 'successful resource waits must clear cancellation watchers');
  checks.push({phase, boundedMilliseconds: timer.milliseconds, frameRemoved: true, exportUnlocked: true, lateResultIgnored: true, retrySucceeded: true, pendingTimers: 0});
}

const rejected = fixture('rejected');
await assert.rejects(rejected.context.actualPrepare({html: '<article>خطأ اتصال</article>'}), /font-fetch-failed/);
assert.equal(rejected.frames[0].isConnected, false);
assert.equal(rejected.timers.size, 0);
checks.push({phase: 'resource-rejection', originalErrorPreserved: true, frameRemoved: true, pendingTimers: 0});

for (const phase of ['font', 'image', 'logo']) for (const change of ['document','generation']) {
  const run=fixture(phase);
  const pending=run.context.actualPdf({html:'<article>إلغاء ثم إعادة المحاولة</article>'}).then(()=>null,error=>error);
  await flush();assert.equal(run.context.busy,true);assert.equal(run.intervals.size,1);
  if(change==='document')run.context.alive=()=>false;else run.context.generation++;
  for(const interval of [...run.intervals.values()]){assert.equal(interval.milliseconds,200);interval.callback();}
  const error=await pending;assert.match(error.message,/تغيّر المستند/);
  assert.equal(run.context.busy,false);assert.equal(run.frames[0].isConnected,false);assert.equal(run.statuses[0].removed,true);
  assert.equal(run.timers.size+run.intervals.size,0);assert.equal(run.context.entries.length,0);
  run.context.alive=()=>true;run.setPhase('success');
  const retry=await run.context.actualPrepare({html:'<article>المستند الجديد</article>'});assert(retry.frame.isConnected);
  run.lateResolve();await flush();
  assert.equal(run.context.entries.length,1);assert.equal(run.context.entries[0],retry);assert(retry.frame.isConnected);
  assert.equal(run.timers.size+run.intervals.size,0);
  checks.push({phase:phase+'-'+change+'-cancelled',pollMilliseconds:200,exportUnlocked:true,oldFrameRemoved:true,retrySucceeded:true,lateResultCannotReplaceRetry:true,pendingTimers:0});
}

// The real renderFrame/printDocument waits are tested separately, including
// a late old iframe load while a newer print still owns the busy lock.
function frameFixture(initialPhase) {
  let phase=initialPhase,nextId=0,current=true,valid=true,prints=0,releases=0;
  const timers=new Map(),intervals=new Map(),frames=[];
  let resolveResource;const stalled=new Promise(resolve=>{resolveResource=resolve;});
  const item={pages:[{}]};
  const context=vm.createContext({
    busy:false,printFrames:new Set(),CSS:'',VERSION:'resource-check',clean(){},localizeDocument(){},safeUrl:x=>x,escape:x=>x,
    DOMParser:class {parseFromString(){return {querySelectorAll:()=>[],body:{innerHTML:'<p>المستند</p>'}};}},
    alive:()=>current,validItem:()=>valid,authorize:async()=>current,
    prepare:async()=>item,retain:()=>()=>{releases++;},rasters:async()=>[],pageImages:()=>'<img>',
    document:{body:{append(){}},createElement(tag){assert.equal(tag,'iframe');
      const frame={title:'',style:{},isConnected:true,setAttribute(){},remove(){this.isConnected=false;},
        contentDocument:{body:{},fonts:{ready:phase==='font'?stalled:Promise.resolve()},images:phase==='image'?[{complete:false,decode:()=>stalled}]:[]},
        contentWindow:{addEventListener(name,fn){frame[name]=fn;},focus(){},print(){prints++;}},
      };frames.push(frame);return frame;
    }},
    setTimeout(callback,milliseconds){const id=++nextId;timers.set(id,{callback,milliseconds});return id;},clearTimeout:id=>timers.delete(id),
    setInterval(callback,milliseconds){const id=++nextId;intervals.set(id,{callback,milliseconds});return id;},clearInterval:id=>intervals.delete(id),
  });
  vm.runInContext(['waitForPdfResource','renderFrame','printDocument'].map(name=>functions.get(name)).join('\n'),context);
  return {context,timers,intervals,frames,item,prints:()=>prints,releases:()=>releases,resolveResource,
    change(){current=false;},restore(){current=true;valid=true;phase='success';},invalidate(){valid=false;}};
}
for(const phase of ['load','font','image']){
  const run=frameFixture(phase),pending=run.context.renderFrame('<p>الورقة</p>',[],()=>run.context.alive()).then(()=>null,error=>error);
  await flush();const old=run.frames[0],lateLoad=old.onload;
  if(phase!=='load'){old.onload();await flush();}
  run.change();for(const timer of [...run.intervals.values()])timer.callback();
  const error=await pending;assert.match(error.message,/تغيّر المستند/);assert.equal(old.isConnected,false);assert.equal(old.onload,null);
  assert.equal(run.timers.size+run.intervals.size,0);lateLoad();run.resolveResource();await flush();
  assert.equal(run.frames.filter(f=>f.isConnected).length,0);
  checks.push({phase:'frame-'+phase+'-cancelled',pollMilliseconds:200,frameRemoved:true,loadHandlerReleased:true,pendingTimers:0});
}
for(const phase of ['load','image'])for(const change of ['document','item']){
  const run=frameFixture(phase),pending=run.context.printDocument({}).then(()=>null,error=>error);
  await flush();const old=run.frames[0],lateLoad=old.onload;
  if(phase==='image'){old.onload();await flush();}
  if(change==='document')run.change();else run.invalidate();
  for(const timer of [...run.intervals.values()])timer.callback();
  const error=await pending;assert.match(error.message,/تغيّر المستند/);assert.equal(run.context.busy,false);assert.equal(old.isConnected,false);assert.equal(old.onload,null);
  assert.equal(run.context.printFrames.size,0);assert.equal(run.prints(),0);assert.equal(run.releases(),1);assert.equal(run.timers.size+run.intervals.size,0);
  run.restore();const retry=run.context.printDocument({});await flush();assert.equal(run.context.busy,true);const fresh=run.frames.at(-1);
  lateLoad();run.resolveResource();await flush();assert.equal(run.context.busy,true,'an old late load must not unlock the new print');assert(fresh.isConnected);
  fresh.onload();const result=await retry;assert.equal(result.pages,1);assert.equal(run.prints(),1);assert.equal(run.context.busy,false);assert.equal(run.releases(),2);
  assert.equal(run.intervals.size,0);assert([...run.timers.values()].every(timer=>timer.milliseconds===60000),'only the existing post-print cleanup timer remains');
  fresh.afterprint();assert.equal(run.context.printFrames.size,0);assert.equal(fresh.isConnected,false);
  checks.push({phase:'print-'+phase+'-'+change+'-cancelled',pollMilliseconds:200,frameRemoved:true,exportUnlocked:true,loadHandlerReleased:true,retrySucceeded:true,lateOldLoadPreservesNewBusyLock:true});
}

// Execute the actual rasters() queue and its render wrapper. The renderer's
// asynchronous iframe/font work is controlled; no native raster claim is made.
function renderFixture() {
  let nextId=0, valid=true, current=true, releases=0, synchronousFailure=false;
  const timers=new Map(),intervals=new Map(),frames=[],pending=[];
  const frame=()=>{const value={connected:true,remove(){this.connected=false;}};frames.push(value);return value;};
  const unrelated=frame();
  const owner={querySelectorAll(){return frames.filter(f=>f.connected);}};
  const element={ownerDocument:owner,innerText:'سؤال واحد',classList:{contains:()=>false},getBoundingClientRect:()=>({width:794,left:0,top:0}),
    querySelector:selector=>selector==='.nafs-pdf-content'?{scrollWidth:730,getBoundingClientRect:()=>({bottom:900})}:{getBoundingClientRect:()=>({top:1000})},querySelectorAll:()=>[]};
  const item={pages:[element],options:{}};
  const context=vm.createContext({
    rasterSerial:Promise.resolve(),validItem:()=>valid,alive:()=>current,
    retain:()=>()=>{releases++;},prepareLibraries:async()=>{},progress(){},delay:async()=>{},applySheetMonochrome:async()=>false,
    html2canvas:(element,options)=>{assert.equal(options.logging,false);assert.equal(options.scale,2);const clone=frame();if(synchronousFailure)throw Error('synchronous-render-failure');return new Promise((resolve,reject)=>pending.push({resolve,reject,clone,element}));},
    setTimeout(fn,ms){const id=++nextId;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id),
    setInterval(fn,ms){const id=++nextId;intervals.set(id,{fn,ms});return id;},clearInterval:id=>intervals.delete(id),
  });
  vm.runInContext(['renderPdfPageAttempt','renderPdfPage','rasters'].map(name=>functions.get(name)).join('\n'),context);
  return {context,item,timers,intervals,frames,pending,unrelated,releases:()=>releases,invalidate(){valid=false;},change(){current=false;},failSynchronously(){synchronousFailure=true;}};
}
const canvas=()=>({width:1588,height:2246,toDataURL:()=>'data:image/png;completed-page'});
{
  const run=renderFixture();
  const firstPage=run.item.pages[0],secondPage={...firstPage,innerText:'السؤال التالي'};
  run.item.pages.push(secondPage);
  const job=run.context.rasters(run.item);await flush();
  const completed=run.pending.shift();assert.equal(completed.element,firstPage);
  completed.resolve({...canvas(),toDataURL:()=>'data:image/png;first-page'});await flush();
  const old=run.pending.shift();assert.equal(old.element,secondPage);assert(old.clone.connected);
  const initial=[...run.timers.values()][0];assert.equal(initial.ms,20000);initial.fn();await flush();
  assert(!old.clone.connected&&run.unrelated.connected);
  const next=run.pending.shift();assert.equal(next.element,secondPage);assert(next.clone.connected);
  assert.equal(run.pending.length,0);assert.equal(run.releases(),0);
  assert.equal(run.timers.size,1);assert.equal([...run.timers.values()][0].ms,35000);
  const late=canvas();old.resolve(late);await flush();assert.deepEqual([late.width,late.height],[1,1]);assert(next.clone.connected,'late completion must not remove retry clone');
  next.resolve(canvas());const pages=await job;
  assert.deepEqual(Array.from(pages,page=>page.image),['data:image/png;first-page','data:image/png;completed-page']);
  assert(!next.clone.connected&&run.unrelated.connected);
  assert.equal(run.timers.size+run.intervals.size,0);assert.equal(run.releases(),1);
  checks.push({phase:'page-render-timeout-retries-only-current-page',initialMilliseconds:20000,retryMilliseconds:35000,cloneRemoved:true,lateCanvasDisposed:true,completedPagePreserved:true,pendingTimers:0});
}
{
  const run=renderFixture(),job=run.context.rasters(run.item);await flush();
  run.pending.shift();
  [...run.timers.values()][0].fn();await flush();
  const retry=run.pending.shift();assert(retry.clone.connected);
  [...run.timers.values()][0].fn();
  await assert.rejects(job,{code:'pdf_render_timeout'});
  assert(!retry.clone.connected);assert.equal(run.item.rasters,undefined);assert.equal(run.item.rasterPromise,null);
  assert.equal(run.releases(),1);assert.equal(run.timers.size+run.intervals.size,0);
  assert.equal(run.pending.length,0);
  checks.push({phase:'page-render-retry-timeout',boundedAttempts:2,cloneRemoved:true,exportUnlocked:true,pendingTimers:0});
}
{
  const run=renderFixture(),job=run.context.rasters(run.item);await flush();
  run.pending.shift();
  [...run.timers.values()][0].fn();await flush();
  const retry=run.pending.shift();run.change();[...run.intervals.values()][0].fn();
  await assert.rejects(job,/تغيّر المستند/);
  assert(!retry.clone.connected);assert.equal(run.pending.length,0);assert.equal(run.timers.size+run.intervals.size,0);
  checks.push({phase:'page-render-retry-cancelled',cloneRemoved:true,exportUnlocked:true,pendingTimers:0});
}
for(const reason of ['document','generation']){
  const run=renderFixture(),outcome=run.context.rasters(run.item).then(()=>({ok:true}),error=>({ok:false,message:error.message}));await flush();const pending=run.pending.shift();
  if(reason==='document')run.change();else run.invalidate();
  [...run.intervals.values()][0].fn();const result=await outcome;assert.equal(result.ok,false);assert.match(result.message,/تغيّر المستند/);assert.equal(pending.clone.connected,false);assert.equal(run.item.rasters,undefined);assert.equal(run.item.rasterPromise,null);
  pending.reject(Error('late-render-error'));await flush();assert.equal(run.timers.size+run.intervals.size,0);assert.equal(run.releases(),1);
  checks.push({phase:'page-render-'+reason+'-cancelled',cloneRemoved:true,lateFailureHandled:true,pendingTimers:0});
}
{
  const run=renderFixture();run.failSynchronously();await assert.rejects(run.context.rasters(run.item),/synchronous-render-failure/);
  assert.equal(run.frames.filter(f=>f.connected).length,1);assert.equal(run.unrelated.connected,true);assert.equal(run.timers.size+run.intervals.size,0);assert.equal(run.releases(),1);
  checks.push({phase:'page-render-synchronous-failure',cloneRemoved:true,originalErrorPreserved:true,pendingTimers:0});
}

// Inspect the exact emitted functions so all additional resource phases, not
// only preparation, use the same cleanup helper.
assert(functions.get('renderFrame').includes("أعد المحاولة.',10000,current)"));
assert(functions.get('printDocument').includes('await waitForPdfResource(Promise.all([...frame.contentDocument.images]'));
assert(!functions.get('renderFrame').includes('setTimeout(resolve,10000)'));
assert(!functions.get('prepare').includes('await doc.fonts.ready'));
assert(!functions.get('prepare').includes('await Promise.all'));
assert.throws(() => patchPublic81Pdf(patched.code), /module_hash_changed/);
const sha = value => createHash('sha256').update(value).digest('hex');
const manifest = JSON.parse(await fs.readFile(path.join(root, 'cloudflare/published81/module-manifest.json'), 'utf8'));
for (const item of manifest) assert.equal(sha(await fs.readFile(path.join(root, 'cloudflare/published81/modules', item.name))), item.sha256, item.name);
console.log(JSON.stringify({passed: true, checks, originalGenericPaginationPreserved: true, measuredWorksheetPagination: true, originalModulesVerified: manifest.length, limits: ['Actual patched functions with controlled resources and virtual deadlines; browser rasterization and native download receipt are separate acceptance.']}, null, 2));
