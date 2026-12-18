// Executable regression for the patched browser code; no OS receipt is inferred.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {parse} from 'acorn';
import {patchPublic81Pdf} from '../cloudflare/published81/pdf-build-patch.mjs';

const original = await fs.readFile(new URL('../cloudflare/published81/modules/pdf-assets.js', import.meta.url), 'utf8');
const module = parse(patchPublic81Pdf(original).code, {sourceType:'module', ecmaVersion:'latest'});
const assets = module.body[0].declaration.declarations[0].init.properties;
const script = assets.find(p => p.key.value === '/easy-export.js').value.properties.find(p => (p.key.name ?? p.key.value) === 'body').value.value;
const declarations = new Map();
function collect(node) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'FunctionDeclaration') declarations.set(node.id.name, script.slice(node.start,node.end));
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === 'object') collect(value);
  }
}
collect(parse(script, {ecmaVersion:'latest'}));
function setup({protectedFile=false, embedded=false, reviewFile=false, contextHandler, formDataEvent=true, dataTransfer=false, onError=true, autoDownload=false, bytes=new Uint8Array([37,80,68,70]), pages=1}={}) {
  const state = {allowed:true, current:true, checks:0, previews:0, clicks:0, revoked:[], files:[], times:[], errors:[], requests:[], phases:[], events:new Map()};
  const window = {location:new URL('https://review.example/classroom?mode=review#assignment/abc')};
  window.FormDataEvent = formDataEvent ? function FormDataEvent() {} : undefined;
  if (dataTransfer) {
    window.File = class extends Blob {constructor(parts,name,options){super(parts,options);this.name=name;}};
    window.DataTransfer = class {constructor(){this.files=[];this.items={add:file=>this.files.push(file)};}};
  }
  window.self = window;
  window.top = embedded ? {} : window;
  window.addEventListener=(name,fn)=>state.events.set(name,fn);
  window.removeEventListener=(name,fn)=>{if(state.events.get(name)===fn)state.events.delete(name);};
  window.fetch=async (path,options={})=>{
    state.requests.push({path,options});
    assert.equal(path,'/review-context','PDF bytes must only be submitted by the native form, never fetch');
    return contextHandler ? contextHandler(state,options) : {ok:true,json:async()=>({csrf:'review-csrf',scope:'test-review-scope',reviewMode:'premium'})};
  };
  function element(tag) {
    return {tag,style:{},children:[],events:new Map(),
      append(...nodes){this.children.push(...nodes);},
      addEventListener(name,fn){this.events.set(name,fn);},
      remove(){this.removed=true;},click(){state.clicks++;},
      requestSubmit(){const event={cancelled:false,preventDefault(){this.cancelled=true;}};this.onsubmit?.(event);if(!event.cancelled)state.formSubmits=(state.formSubmits||0)+1;},
    };
  }
  const document = {
    querySelector: () => reviewFile ? {content:'test-review-scope'} : null,
    createTextNode: text => text,
    createElement: element,
    body:{append(){}},
  };
  let seq = 0;
  const c = vm.createContext({
    Blob, AbortController, window, document, generation:0, deliveries:new Set(), VERSION:'check',
    safeName:()=> 'خطة صفية.pdf', alive:()=>state.current,
    preview:async()=>{state.previews++;}, clear:()=>{}, URL:{
      createObjectURL(file){state.files.push(file);return 'blob:review-pdf';},
      revokeObjectURL(url){state.revoked.push(url);},
    },
    setTimeout(fn,ms){const id=++seq;state.times.push({id,fn,ms});return id;},clearTimeout(id){const timer=state.times.find(t=>t.id===id);if(timer)timer.cleared=true;},setInterval:()=>++seq,clearInterval(){},
  });
  vm.runInContext(['discardDelivery','authorize','delivery'].map(n=>declarations.get(n)).join('\n'),c);
  const options = {title:'خطة صفية',autoDownload,...(onError?{onError:error=>state.errors.push(error)}:{}),onDeliveryState:value=>state.phases.push(value)};
  if (protectedFile) options.authorize = async()=>{state.checks++;return state.allowed;};
  const result = c.delivery(bytes,options,{pages:Array.from({length:pages},()=>({}))},{
    replaceChildren(...controls){state.controls=controls;},remove(){state.removed=true;},
  });
  // Some tests inspect an earlier asynchronous phase before awaiting its result.
  // Keep expected preflight errors observed without changing their rejection.
  result.catch(()=>{});
  const descendants = nodes => nodes.flatMap(node=>[node,...descendants(node?.children || [])]);
  const controls = () => descendants(state.controls);
  return {state,window,result,discard:()=>{for(const record of c.deliveries)c.discardDelivery(record);},control:label=>controls().find(el=>el?.textContent===label),form:()=>controls().find(el=>el?.tag==='form'),fileDetails:()=>controls().find(el=>el?.className==='nafs-pdf-file-details')};
}
const settle = () => new Promise(resolve => setImmediate(resolve));
{
  const {state,result,form,control}=setup({protectedFile:true,reviewFile:true,autoDownload:true});
  await result;
  assert.equal(state.formSubmits,1,'one automatic native form submission after account verification');
  assert.equal(form().target,'_self');assert.equal(form().action,'/api/review/pdf');
  assert.equal(state.requests.length,1);assert.equal(state.phases.at(-1).state,'download-requested');
  assert.equal(control('تنزيل الملف').type,'submit','manual fallback remains available');
  state.current=false;form().requestSubmit();assert.equal(state.formSubmits,1,'invalidated source cancels subsequent submission');
}
{
  const {state,result}=setup({autoDownload:true});await result;
  assert.equal(state.clicks,1);assert.equal(state.phases.at(-1).state,'download-requested');
}
{
  const {state,control,fileDetails} = setup({embedded:true});
  const link = control('تنزيل الملف');
  assert.equal(link.tag,'a'); assert.equal(link.href,'blob:review-pdf'); assert.equal(link.download,'خطة صفية.pdf');
  assert.match(link.style.cssText,/min-height:44px/);
  assert.equal(fileDetails().children[0].tag,'bdi');
  assert.equal(fileDetails().children[0].textContent,link.download);
  assert.equal(fileDetails().children[1],'حجم الورق A4 · الصفحات ١ · ٤ بايت');
  assert.equal(state.files[0].type,'application/pdf'); assert.equal(state.files.length,1); assert.equal(state.clicks,1);
  assert.equal(link.onclick({preventDefault(){assert.fail('valid link cancelled');}}),undefined);
  assert.equal(control('فتح صفحة المصدر في تبويب مستقل').href,'https://review.example/classroom?mode=review#assignment/abc');
  const timeout=state.times.find(t=>t.ms===300000); assert(timeout); timeout.fn();
  let cancelled=false; link.onclick({preventDefault(){cancelled=true;}}); assert(cancelled); assert.equal(state.removed,true); assert.deepEqual(state.revoked,['blob:review-pdf']);
}
{
  const {state,control} = setup({protectedFile:true});
  const download = control('تنزيل الملف'), view = control('معاينة الصفحات');
  assert.equal(download.tag,'button'); assert.equal(download.href,undefined); assert.equal(view.href,undefined);
  assert.equal(control('فتح صفحة المصدر في تبويب مستقل'),undefined);
  await download.onclick(); assert.equal(state.checks,1); assert.equal(state.clicks,2);
  await view.onclick(); assert.equal(state.checks,2); assert.equal(state.previews,1);
  state.allowed=false; await view.onclick(); assert.equal(state.previews,1); assert.equal(state.removed,true);
}
for (const allowed of [false,true]) {
  const {state,window,control} = setup({protectedFile:true});
  const calls=[];
  let choose;
  window.showSaveFilePicker=options=>{
    calls.push('choose'); assert.equal(options.suggestedName,'خطة صفية.pdf');
    return new Promise(resolve=>{choose=resolve;});
  };
  const pending=control('تنزيل الملف').onclick();
  assert.deepEqual(calls,['choose']); assert.equal(state.checks,0);
  state.allowed=allowed;
  choose({async createWritable(){calls.push('create');return {
    write:async blob=>{assert.equal(blob.type,'application/pdf'); calls.push('write');},
    close:async()=>calls.push('close'), abort:async()=>calls.push('abort'),
  };}});
  await pending; assert.equal(state.checks,1);
  assert.deepEqual(calls,allowed?['choose','create','write','close']:['choose']);
  assert.equal(state.clicks,1); assert.deepEqual(state.errors,[]);
}
{
  // Classroom report options omit onError. A real picker/write exception
  // must therefore remain visible in delivery's own status, with retry intact.
  const {state,window,control}=setup({protectedFile:true,onError:false});
  const download=control('تنزيل الملف'),view=control('معاينة الصفحات'),close=control('إغلاق');
  let writes=0,closes=0,aborts=0,fail=true;
  window.showSaveFilePicker=async()=>({createWritable:async()=>({
    async write(){writes++;if(fail)throw Object.assign(Error('simulated disk failure'),{name:'NotAllowedError'});},
    async close(){closes++;},async abort(){aborts++;},
  })});
  await download.onclick();
  assert.equal(writes,1);assert.equal(closes,0);assert.equal(aborts,1);assert.equal(state.checks,1);
  const notice=state.controls.find(value=>typeof value==='string');
  assert(notice.includes('تعذّر إكمال تنزيل ملف PDF'));assert(notice.includes('أعد المحاولة'));assert(!/حُفظ|تم حفظ|اكتمل التنزيل/.test(notice));
  assert.equal(state.phases.at(-1).state,'error');assert.equal(download.disabled,false);assert.equal(state.removed,undefined);
  assert.equal(control('تنزيل الملف'),download);assert.equal(control('معاينة الصفحات'),view);assert.equal(control('إغلاق'),close);assert.deepEqual(state.errors,[]);
  fail=false;await download.onclick();
  assert.equal(writes,2);assert.equal(closes,1);assert.equal(state.checks,2,'retry must reauthorize');
  assert.equal(state.controls.find(value=>typeof value==='string'),'ملف PDF جاهز.');assert.equal(state.phases.at(-1).state,'ready');
  assert.equal(state.clicks,1,'file-handle delivery is not a new anchor-download event');
}
{
  const {state,window,control}=setup({protectedFile:true,onError:false});
  window.showSaveFilePicker=async()=>{throw Object.assign(Error('user cancelled'),{name:'AbortError'});};
  await control('تنزيل الملف').onclick();
  assert.equal(state.controls.find(value=>typeof value==='string'),'ملف PDF جاهز.');assert(!state.phases.some(value=>value.state==='error'));
  assert.equal(control('تنزيل الملف').disabled,false);assert.equal(state.checks,0);
}
{
  const {state,control,form,fileDetails}=setup({reviewFile:true,embedded:true,protectedFile:true});
  assert.equal(control('تنزيل الملف'),undefined);
  assert.equal(fileDetails(),undefined);
  await settle();
  const button=control('تنزيل الملف'),native=form();
  assert.equal(button.tag,'button'); assert.equal(button.type,'submit');
  assert.equal(fileDetails().children[1],'حجم الورق A4 · الصفحات ١ · ٤ بايت');
  assert.match(control('معاينة الصفحات').style.cssText,/min-height:44px/);
  assert.equal(native.action,'/api/review/pdf');assert.equal(native.method,'POST');
  assert.equal(native.enctype,'multipart/form-data');assert.equal(native.target,'_self');
  assert.equal(native.download,undefined);
  assert.equal(state.requests.length,1);assert.equal(state.clicks,0);assert.equal(state.checks,2);
  assert.equal(state.files.length,0,'native form must not retain an unused Blob URL');
  assert(state.times.find(t=>t.ms===10000)?.cleared,'context deadline must clear after success');
  assert(state.controls.some(value=>typeof value==='string'&&value.includes('دون حفظ نسخة على الخادم')));
  assert.equal(control('فتح صفحة المصدر في تبويب مستقل').href,'https://review.example/classroom?mode=review#assignment/abc');
  const data=new FormData();
  for(const field of native.children.filter(child=>child.tag==='input'))data.append(field.name,field.value);
  native.events.get('formdata')({formData:data});
  assert.equal(data.get('csrf'),'review-csrf');assert.equal(data.get('scope'),'test-review-scope');assert.equal(data.get('mode'),'premium');
  assert.equal(data.get('pdf').name,'خطة صفية.pdf');assert.equal(data.get('pdf').type,'application/pdf');
  assert.deepEqual(new Uint8Array(await data.get('pdf').arrayBuffer()),new Uint8Array([37,80,68,70]));
  assert.equal(native.onsubmit({preventDefault(){assert.fail('valid native submission prevented');}}),undefined);
  state.current=false;
  let prevented=false; native.onsubmit({preventDefault(){prevented=true;}});
  assert(prevented);assert.equal(state.removed,true);assert.equal(state.events.size,0);
}
{
  const {fileDetails,result} = setup({bytes:new Uint8Array(1536),pages:3});
  const ready = await result;
  assert.equal(ready.bytes,1536);
  assert.equal(fileDetails().children[1],'حجم الورق A4 · الصفحات ٣ · ١٫٥ كيلوبايت');
}
{
  let finishContext;
  const {state,control}=setup({reviewFile:true,contextHandler:()=>new Promise(resolve=>{finishContext=resolve;})});
  await settle();control('إغلاق').onclick();
  finishContext({ok:true,json:async()=>({csrf:'review-csrf',scope:'test-review-scope',reviewMode:'premium'})});
  await settle();assert.equal(control('تنزيل الملف'),undefined);assert.equal(state.removed,true);assert.equal(state.events.size,0);
}
{
  let attempts=0;
  const {state,control}=setup({reviewFile:true,contextHandler:async()=>{
    attempts++;return attempts===1 ? {ok:false} : {ok:true,json:async()=>({csrf:'review-csrf',scope:'test-review-scope',reviewMode:'premium'})};
  }});
  await settle();assert.equal(control('تنزيل الملف'),undefined);assert.equal(control('إعادة المحاولة').disabled,false);
  await control('إعادة المحاولة').onclick();assert.equal(attempts,2);assert.equal(control('تنزيل الملف').type,'submit');
  state.events.get('pagehide')();assert.equal(state.removed,true);assert.equal(state.events.size,0);
}
{
  let finishContext;
  const {state,control}=setup({reviewFile:true,protectedFile:true,contextHandler:()=>new Promise(resolve=>{finishContext=resolve;})});
  await settle();state.allowed=false;
  finishContext({ok:true,json:async()=>({csrf:'review-csrf',scope:'test-review-scope',reviewMode:'premium'})});
  await settle();assert.equal(control('تنزيل الملف'),undefined);assert.equal(state.removed,true);assert.equal(state.checks,2);
}
{
  const {state,control}=setup({reviewFile:true,contextHandler:async()=>({ok:true,json:async()=>({csrf:'review-csrf',scope:'another-account',reviewMode:'premium'})})});
  await settle();assert.equal(control('تنزيل الملف'),undefined);assert(state.controls.some(value=>typeof value==='string'&&value.includes('تغيّر حساب الدخول')));
}
{
  const {form}=setup({reviewFile:true,formDataEvent:false,dataTransfer:true});
  await settle();const file=form().children.find(child=>child.type==='file');
  assert.equal(file.name,'pdf');assert.equal(file.files.length,1);assert.equal(file.files[0].name,'خطة صفية.pdf');assert.equal(file.files[0].type,'application/pdf');
}
{
  const {state,control}=setup({reviewFile:true,embedded:true,formDataEvent:false});
  await settle();assert.equal(control('تنزيل الملف'),undefined);assert(control('فتح صفحة المصدر في تبويب مستقل'));assert(state.controls.some(value=>typeof value==='string'&&value.includes('افتح صفحة المصدر')));
}
{
  let attempts=0;
  const {state,control}=setup({reviewFile:true,contextHandler:async(_,options)=>{
    if (++attempts > 1) return {ok:true,json:async()=>({csrf:'review-csrf',scope:'test-review-scope',reviewMode:'premium'})};
    return new Promise((_,reject)=>options.signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true}));
  }});
  await settle();const deadline=state.times.find(t=>t.ms===10000);assert(deadline);deadline.fn();
  await settle();assert(state.requests[0].options.signal.aborted);assert.equal(control('إعادة المحاولة').disabled,false);
  assert(state.controls.some(value=>typeof value==='string'&&value.includes('خلال المهلة')));
  await control('إعادة المحاولة').onclick();assert.equal(control('تنزيل الملف').type,'submit');assert(deadline.cleared);
}
{
  const {state,discard}=setup({reviewFile:true,contextHandler:async(_,options)=>new Promise((_,reject)=>options.signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true}))});
  await settle();assert.equal(state.events.size,1);discard();await settle();
  assert.equal(state.events.size,0,'global invalidation must release pagehide handler and its captured PDF');
  assert(state.requests[0].options.signal.aborted);assert(state.times.find(t=>t.ms===10000).cleared);assert.equal(state.removed,true);
}
{
  let finishContext;
  const {state,control,result}=setup({reviewFile:true,contextHandler:()=>new Promise(resolve=>{finishContext=resolve;})});
  let settled=false;result.then(()=>{settled=true;});
  await settle();assert.equal(settled,false,'export result must remain pending until a usable native form exists');
  assert.deepEqual(state.phases.map(value=>value.state),['preparing']);
  finishContext({ok:true,json:async()=>({csrf:'review-csrf',scope:'test-review-scope',reviewMode:'premium'})});
  const ready=await result;
  assert.equal(ready.pages,1);assert.equal(control('تنزيل الملف').type,'submit');
  assert.deepEqual(state.phases.map(value=>value.state),['preparing','ready']);
  assert.equal(state.clicks,0,'ready does not claim that the user pressed the native download button');
}
{
  let attempts=0;
  const {state,control,result}=setup({reviewFile:true,contextHandler:async()=>++attempts===1?{ok:false}:{ok:true,json:async()=>({csrf:'review-csrf',scope:'test-review-scope',reviewMode:'premium'})}});
  assert.match((await result).error,/التحقق من الحساب/,'failed verification must return an explicit internal error');
  assert.equal(control('تنزيل الملف'),undefined);assert(control('إعادة المحاولة'));
  assert.deepEqual(state.phases.map(value=>value.state),['preparing','error']);
  assert.equal(state.errors.length,0,'the public PDF entry owns error propagation to existing callers');
  assert.equal(await control('إعادة المحاولة').onclick(),true,'same prepared document can recover without rebuilding');
  assert.deepEqual(state.phases.map(value=>value.state),['preparing','error','preparing','ready']);
  assert.equal(control('تنزيل الملف').type,'submit');assert.equal(state.clicks,0);
}
{
  let finishContext;
  const {state,discard,result}=setup({reviewFile:true,contextHandler:()=>new Promise(resolve=>{finishContext=resolve;})});
  await settle();discard();
  finishContext({ok:true,json:async()=>({csrf:'review-csrf',scope:'test-review-scope',reviewMode:'premium'})});
  assert.equal(await result,null,'a stale late authorization cannot report readiness');
  assert(!state.phases.some(value=>value.state==='ready'));
}
await assert.rejects(setup({reviewFile:true,bytes:new Uint8Array(24*1024*1024+1)}).result,/٢٤ ميجابايت/);
assert.match(declarations.get('pdf'),/const result\s*=\s*await delivery\(/,'the real export entry must await native readiness');
assert.match(declarations.get('pdf'),/status=null;if\(result\?\.error\)throw Error\(result.error\)/,'native failures must reach every caller without removing retry controls');
console.log('PASS: local delivery and authorization; private native multipart form; awaited readiness and errors before result; retry and cancellation state; same-frame target; context deadline; handler cleanup; file-size preflight. Ready is not browser receipt.');
