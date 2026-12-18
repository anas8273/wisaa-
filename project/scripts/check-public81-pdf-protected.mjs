// Actual routed asset and actual pdf()/delivery() regression checks. No login,
// real learner data, browser automation or claim about native file receipt.
import assert from 'node:assert/strict';
import {patchOfficialHeader} from '../cloudflare/published81/official-header.mjs';
import {patchCountWording} from '../cloudflare/published81/count-wording.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {parse} from 'acorn';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {patchProtectedPdfAsset,protectedPdfPaths} from '../cloudflare/published81/pdf-protected-downloads.mjs';
import {patchClassroomTeacherJourney} from '../cloudflare/published81/classroom-teacher-journey.mjs';
import {patchIndependentReassessmentClient} from '../cloudflare/published81/independent-reassessment-client.mjs';
import {patchClassroomProgression} from '../cloudflare/published81/answer-progression.mjs';
import {REVIEW_ASSET_ROOT} from '../cloudflare/published81/private-review-assets.js';
const root=path.resolve(import.meta.dirname,'..'),out=path.resolve(process.argv[2]||path.join(root,'docs/pdf-current-checks'));
await fs.mkdir(out,{recursive:true});
const checks=[],sha=s=>createHash('sha256').update(s).digest('hex');
async function check(name,fn){try{const evidence=await fn();checks.push({name,pass:true,evidence});}catch(error){checks.push({name,pass:false,error:error.stack||String(error)});}}
function walk(n,fn){if(!n||typeof n!=='object')return;fn(n);for(const v of Object.values(n))if(Array.isArray(v))v.forEach(x=>walk(x,fn));else if(v&&typeof v==='object')walk(v,fn);}
function funcs(code,names){const found=new Map();walk(parse(code,{ecmaVersion:'latest'}),n=>{if(n.type==='FunctionDeclaration'&&names.includes(n.id?.name)){assert(!found.has(n.id.name));found.set(n.id.name,code.slice(n.start,n.end));}});for(const name of names)assert(found.has(name),name);return names.map(n=>found.get(n)).join('\n');}
function pdfCalls(code){const found=[];walk(parse(code,{ecmaVersion:'latest'}),n=>{if(n.type==='CallExpression'&&n.callee?.type==='MemberExpression'&&n.callee.property?.name==='pdf'&&n.callee.object?.property?.name==='NafsExport')found.push(n);});return found;}
const publicBuild=await fs.access(path.join(root,'dist/public-draft/worker.js')).then(()=>true,()=>false);
const assets=path.join(root,publicBuild?'dist/public-draft/assets':'dist/client/'+REVIEW_ASSET_ROOT.slice(1));
const candidatePath=path.join(root,publicBuild?'dist/public-draft/worker.js':'.sites-runtime/public81-draft-build/canonical-worker.js');
const asset=async req=>{let name=new URL(req.url).pathname;if(!path.extname(name))name+='.html';try{return new Response(await fs.readFile(path.resolve(assets,'.'+name)),{headers:{'Content-Type':name.endsWith('.js')?'application/javascript':'text/html'}});}catch{return new Response('not found',{status:404});}};
// Test-only configuration opens the normal authentication boundary. These
// placeholders are not valid OAuth credentials; no auth start/callback is run.
const options={modules:true,compatibilityDate:'2026-05-22',compatibilityFlags:['nodejs_compat'],cf:false,telemetry:{enabled:false},d1Databases:{DB:'isolated-pdf-regression-only'},bindings:{CLASSROOM_ENABLED:'1',CLASSROOM_ORIGIN:'https://pdf-regression.test',GOOGLE_CLIENT_ID:'pdf-negative-test.invalid',GOOGLE_CLIENT_SECRET:'isolated-negative-test-only',CLASSROOM_ADMIN_EMAIL:'pdf-review@example.test'},serviceBindings:{ASSETS:asset}};
const baseline=await build({entryPoints:[path.join(root,'cloudflare/published81/modules/growth-entry.js')],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022',external:['cloudflare:workers']});
const original=new Miniflare({...options,script:baseline.outputFiles[0].text});
const candidate=new Miniflare({...options,scriptPath:candidatePath});
let exportCode;
try{
await check('all-three-effective-protected-pdf-integrations-have-authorization-callbacks',async()=>{
 const evidence=[];for(const route of protectedPdfPaths){const before=await original.dispatchFetch('https://pdf-regression.test'+route),after=await candidate.dispatchFetch('https://pdf-regression.test'+route);assert.equal(before.status,200);assert.equal(after.status,200);const a=await before.text(),b=await after.text();const protectedCode=await patchProtectedPdfAsset(route,a);let expected=protectedCode;if(route==='/easy-remediation.js')expected=patchIndependentReassessmentClient(expected);if(route==='/classroom.js')expected=patchClassroomTeacherJourney(patchClassroomProgression(expected));expected=patchCountWording(route,patchOfficialHeader(route,expected));if(route==='/easy-remediation.js'){assert.match(b,/const reportReference=/);assert.match(b,/const treatmentActivities=/);assert.match(b,/const optionalPlanSection=/);assert(b.includes("await api(base+'/remediation'+query)"));}else assert.equal(expected,b);assert.equal(after.headers.get('X-Nafs-Protected-PDF'),'session-recheck-v1');const calls=pdfCalls(b);assert(calls.length>0);for(const call of calls){const opt=call.arguments[0];assert.equal(opt.type,'ObjectExpression');const auth=opt.properties.filter(p=>p.key?.name==='authorize');assert.equal(auth.length,1);assert.equal(auth[0].value.async,true);}await assert.rejects(()=>patchProtectedPdfAsset(route,a+'\n'),/protected_pdf_source_changed/);await assert.rejects(()=>patchProtectedPdfAsset(route,b),/protected_pdf_source_changed/);evidence.push({route,originalSha256:sha(a),patchedSha256:sha(b),pdfCalls:calls.length});}return evidence;
});
await check('shared-export-style-and-baseline-integrity',async()=>{
 const res=await candidate.dispatchFetch('https://pdf-regression.test/easy-export.js');assert.equal(res.status,200);exportCode=await res.text();assert(exportCode.includes('Nafes unified A4 document typography'));assert(exportCode.includes('font-size:17px!important'));assert(exportCode.includes('font-size:15.5px!important'));assert(exportCode.includes('@page{size:A4 portrait;margin:0}'));const list=JSON.parse(await fs.readFile(path.join(root,'cloudflare/published81/module-manifest.json'),'utf8'));for(const row of list)assert.equal(sha(await fs.readFile(path.join(root,'cloudflare/published81/modules',row.name))),row.sha256);return {originalModulesVerified:list.length,generatedTextPx:17,tableTextPx:15.5,sourceWorksheetsRestyled:false,visualPaginationVerified:false};
});
await check('unauthenticated-protected-api-and-source-availability',async()=>{
 const id='00000000000000000000000000000001',routes=['/api/classroom/me','/api/classroom/assignments','/api/classroom/assignments/'+id,'/api/classroom/assignments/'+id+'/remediation'];const result=[];for(const route of routes){const r=await candidate.dispatchFetch('https://pdf-regression.test'+route);assert([401,403].includes(r.status),route+' '+r.status);result.push({route,status:r.status});}return result;
});
}finally{await original.dispose();await candidate.dispose();}
const vendor=await fs.readFile(path.join(assets,'vendor/pdf-lib.min.js'),'utf8');
const source=exportCode;
async function exercise({denyAt=0,renderFailure=false,uuid='missing'}={}){
 let checks=0,delivered=null;const state={renders:0,events:0,errors:[],cleared:0},item={pages:[{}],rasters:[{image:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='}]};
 const c={console,Uint8Array,ArrayBuffer,DataView,TextEncoder,TextDecoder,Blob,setTimeout,clearTimeout,document:{querySelector:()=>null,createElement:()=>({setAttribute(){},style:{},remove(){}}),querySelectorAll:()=>[],body:{append(){}}},window:{dispatchEvent(){state.events++;}},CustomEvent:function(type,options){this.type=type;this.detail=options.detail;},busy:false,VERSION:'actual-check',alive:()=>true,validItem:()=>true,clear:()=>state.cleared++,prepareLibraries:async()=>{},prepare:async()=>item,retain:()=>()=>{},rasters:async()=>{state.renders++;if(renderFailure)throw Error('render-check-failure');},addLinks(){},delay:()=>Promise.resolve(),delivery:(bytes)=>{delivered=Buffer.from(bytes);return {bytes:bytes.length,pages:item.pages.length};}};
 c.window=c.window;vm.createContext(c);vm.runInContext(vendor,c);
 vm.runInContext(funcs(source,['authorize','worksheetTextLines','addWorksheetTextLayer','pdf'])+';globalThis.actualPDF=pdf;',c);
 if(uuid==='present')c.crypto={randomUUID:()=> 'event-check'};
 c.opts={title:'فحص تصدير معزول',authorize:async()=>{checks++;return checks!==denyAt;},onError:m=>state.errors.push(m)};
 let result,error;try{result=await vm.runInContext('actualPDF(opts)',c);}catch(e){error=e.message;}
 return {state,checks,result,error,delivered,c};
}
await check('actual-pdf-loop-writes-parseable-A4-with-real-pdf-lib',async()=>{const run=await exercise();assert(!run.error,run.error);assert(run.delivered);assert(run.checks>=2);const file=path.join(out,'engine-smoke-only.pdf');await fs.writeFile(file,run.delivered);const ctx=run.c;ctx.actualBytes=new Uint8Array(run.delivered);const parsed=await vm.runInContext('PDFLib.PDFDocument.load(actualBytes)',ctx);assert.equal(parsed.getPageCount(),1);const {width,height}=parsed.getPage(0).getSize();assert.equal(width,595.28);assert.equal(height,841.89);return {file,bytes:run.delivered.length,pages:1,A4Points:[width,height],scope:'actual pdf() and real PDF library; deterministic raster, not visual/layout acceptance'};});
await check('session-denied-at-start-never-renders-or-delivers',async()=>{const r=await exercise({denyAt:1});assert(!r.error);assert.equal(r.state.renders,0);assert.equal(r.delivered,null);assert.equal(r.state.cleared,1);return {rendered:false,delivered:false};});
await check('session-revoked-after-render-never-delivers',async()=>{const r=await exercise({denyAt:2});assert(!r.error);assert.equal(r.state.renders,1);assert.equal(r.delivered,null);assert.equal(r.state.cleared,1);return {rendered:true,delivered:false};});
await check('render-errors-are-reported-and-never-count-as-delivery',async()=>{const r=await exercise({renderFailure:true});assert.equal(r.error,'render-check-failure');assert.equal(r.delivered,null);assert.deepEqual(r.state.errors,['render-check-failure']);return {error:r.error,delivered:false};});
// Execute actual delivery() and authorize() handlers with controlled DOM and
// URL objects. No browser/OS download receipt is inferred from a.click().
await check('prepared-notice-rechecks-session-on-download-and-view',async()=>{
 let allowed=true,clicks=0,cleared=0,nextId=0;const timers=new Map(),created=[],revoked=[];
 const context={Blob,VERSION:'delivery-check',generation:0,deliveries:new Set(),alive:()=>true,clear:()=>cleared++,safeName:s=>s+'.pdf',URL:{createObjectURL:()=> 'blob:check-'+(++nextId),revokeObjectURL:u=>revoked.push(u)},setTimeout:fn=>{timers.set(++nextId,fn);return nextId;},clearTimeout:i=>timers.delete(i),setInterval:fn=>{timers.set(++nextId,fn);return nextId;},clearInterval:i=>timers.delete(i),document:{querySelector:()=>null,createTextNode:s=>s,body:{append(){}},createElement(tag){const e={type:tag,style:{},children:[],append(...nodes){this.children.push(...nodes);},click(){clicks++;},remove(){}};created.push(e);return e;}},window:{open:()=>({opener:1,location:{replace(){throw Error('unauthorized viewer navigation');}},close(){}})}};
 vm.createContext(context);vm.runInContext(funcs(source,['authorize','discardDelivery','delivery'])+';globalThis.actualDelivery=delivery;',context);const status={replaceChildren(){},remove(){}};const options={title:'اختبار',authorize:async()=>allowed};await context.actualDelivery(new Uint8Array([37,80,68,70]),options,{pages:[{}]},status);assert.equal(clicks,1);allowed=false;const download=created.find(e=>e.textContent==='تنزيل الملف');await download.onclick();assert.equal(clicks,1);assert.equal(cleared,1);assert.equal(context.deliveries.size,0);assert.equal(revoked.length,1);
 allowed=true;created.length=0;await context.actualDelivery(new Uint8Array([37,80,68,70]),options,{pages:[{}]},status);allowed=false;await created.find(e=>e.textContent==='معاينة الصفحات').onclick();assert.equal(cleared,2);assert.equal(context.deliveries.size,0);return {initialAutoClick:true,deniedReDownload:true,deniedViewer:true,blobUrlRevoked:true,nativeDownloadTested:false};
});
const report={recordedAt:new Date().toISOString(),passed:checks.every(c=>c.pass),checks,limits:['No real Google session or teacher account was created or reused.','PDF smoke uses a deterministic one-pixel raster, so it does not certify visual page layout.','Browser/native phone download receipt, physical printing and all imported source worksheet typography remain unverified.']};
await fs.writeFile(path.join(out,'pdf-checks.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));if(!report.passed)process.exitCode=1;
