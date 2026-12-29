// Built-worker integration checks for the V10 browser-resource offload.
// No provider, real account, browser automation or production database.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {parse} from 'acorn';
import {Miniflare} from 'miniflare';
import {REVIEW_STATIC_ASSETS,readReviewStaticAsset} from '../cloudflare/published81/wisaa/review-static-assets.mjs';

const root=path.resolve(import.meta.dirname,'..');
const output=path.resolve(process.argv[2]||path.join(root,'../evidence/implementation-v10/static-assets/receipt.json'));
const worker=path.join(root,'dist/public-draft/worker.js');
const origin='https://wisaa.test';
const checks=[];
let assetMode='normal';
const mf=new Miniflare({modules:true,scriptPath:worker,compatibilityDate:'2026-05-22',compatibilityFlags:['nodejs_compat'],cf:false,telemetry:{enabled:false},
  d1Databases:{DB:'wisaa-static-v10'},d1Persist:false,outboundService:async()=>new Response('blocked',{status:503}),
  bindings:{CLASSROOM_ORIGIN:origin},serviceBindings:{ASSETS:async request=>{
    if(assetMode==='html')return new Response('<!doctype html><title>fallback</title>',{headers:{'Content-Type':'text/html'}});
    if(assetMode==='missing')return new Response('missing',{status:404});
    const filename=new URL(request.url).pathname;
    const target=path.resolve(root,'dist/public-draft/assets','.'+filename);
    if(!target.startsWith(path.join(root,'dist/public-draft/assets')+path.sep))return new Response('',{status:404});
    try{return new Response(await fs.readFile(target),{headers:{'Content-Type':filename.endsWith('.css')?'text/css; charset=utf-8':filename.endsWith('.wasm')?'application/wasm':filename.endsWith('.traineddata')?'application/octet-stream':'application/javascript; charset=utf-8'}});}catch{return new Response('',{status:404});}
  }}});
async function check(name,fn){try{const facts=await fn();checks.push({name,passed:true,facts});}catch(error){checks.push({name,passed:false,error:String(error.stack||error)});}}
try{
  await check('Every preserved public script route serves its exact built resource',async()=>{
    for(const [route,name]of Object.entries(REVIEW_STATIC_ASSETS)){
      const response=await mf.dispatchFetch(origin+route+'?v=v10');
      assert.equal(response.status,200,route);
      assert.match(response.headers.get('Content-Type')||'',name.endsWith('.css')?/text\/css/:/javascript/);
      assert.equal(response.headers.get('X-Content-Type-Options'),'nosniff');
      const text=await response.text();
      assert.equal(text,await fs.readFile(path.join(root,'dist/public-draft/assets/runtime-review',name),'utf8'),route);
      if(!name.endsWith('.css'))parse(text,{ecmaVersion:'latest',sourceType:'module'});
      else assert.match(text,/[.#][A-Za-z_-][A-Za-z0-9_-]*[^{]*\{/, 'CSS resource retains rules');
    }
    return {routes:Object.keys(REVIEW_STATIC_ASSETS).length};
  });
  await check('Private answer-bearing bank paths are denied by the actual built Worker',async()=>{
    for(const route of ['/__wisaa_private/bank/v8-1447h/p3-math.json','/assets/__wisaa_private/bank/v8-1447h/p3-math.json','/wisaa-bank/v8-1447h/p3-math.json','/%5f%5fwisaa_private/bank/v8-1447h/p3-math.json','/assets/assets/wisaa-bank/v8-1447h/p3-math.json']){
      for(const method of ['GET','HEAD','POST']){const response=await mf.dispatchFetch(origin+route,{method});assert.equal(response.status,404,method+' '+route);assert.match(response.headers.get('Cache-Control'),/no-store/);await response.arrayBuffer();}
    }
  });
  await check('Local OCR uses isolated worker WebAssembly permission and fixed asset types',async()=>{
    const prefix='/assets/wisaa-visuals/vendor-ocr/7.0.0/';
    for(const name of ['worker.min.js','tesseract-core-lstm.wasm','lang/ara.traineddata']){
      const response=await mf.dispatchFetch(origin+prefix+name);assert.equal(response.status,200,name);
      assert.match(response.headers.get('Content-Type'),name.endsWith('.wasm')?/application\/wasm/:name.endsWith('.traineddata')?/application\/octet-stream/:/javascript/);
      const policy=response.headers.get('Content-Security-Policy')||'';
      assert.equal(policy.includes("'unsafe-eval'"),false);
      assert.equal(policy.includes("'wasm-unsafe-eval'"),name==='worker.min.js');await response.arrayBuffer();
    }
    const invalid=await mf.dispatchFetch(origin+prefix+'arbitrary.js');assert.equal(invalid.status,404);await invalid.arrayBuffer();
    const page=await mf.dispatchFetch(origin+'/wisaa/create');const policy=page.headers.get('Content-Security-Policy');assert.ok(policy.includes("worker-src 'self'"));assert.ok(!policy.includes('unsafe-eval'));await page.arrayBuffer();
  });
  await check('HEAD, conditional cache and method rejection preserve route semantics',async()=>{
    const url=origin+'/review-teacher-workspace.js?v=v10';
    const get=await mf.dispatchFetch(url),etag=get.headers.get('ETag');
    assert.ok(etag);await get.arrayBuffer();
    const head=await mf.dispatchFetch(url,{method:'HEAD'});assert.equal(head.status,200);assert.equal(await head.text(),'');
    assert.equal(head.headers.get('ETag'),etag);
    const cached=await mf.dispatchFetch(url,{headers:{'If-None-Match':etag}});assert.equal(cached.status,304);assert.equal(await cached.text(),'');
    const post=await mf.dispatchFetch(url,{method:'POST'});assert.equal(post.status,405);await post.arrayBuffer();
  });
  await check('Missing or HTML-fallback assets fail closed, never as executable JavaScript',async()=>{
    for(const mode of ['missing','html']){assetMode=mode;const response=await mf.dispatchFetch(origin+'/review-teacher-workspace.js');assert.equal(response.status,404);assert.equal((await response.json()).error,'asset_unavailable');}
    assetMode='normal';
  });
  await check('Asset lookup has a fixed allowlist and no untrusted path fetch',async()=>{
    let calls=0;const env={ASSETS:{fetch:async()=>{calls++;return new Response('bad')}}};
    assert.equal(await readReviewStaticAsset(env,origin,'/../secrets.js'),null);
    assert.equal(await readReviewStaticAsset(env,origin,'//untrusted.test/file.js'),null);
    assert.equal(await readReviewStaticAsset(env,origin,'__proto__'),null);
    assert.equal(await readReviewStaticAsset(env,origin,'constructor'),null);
    assert.equal(calls,0);
  });
}finally{await mf.dispose();}
const bytes=await fs.readFile(worker);
const receipt={suite:'wisaa-static-assets-v10',workerSha256:createHash('sha256').update(bytes).digest('hex'),scope:'built local Worker with static asset binding',passed:checks.every(x=>x.passed),checks};
await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(receipt,null,2)+'\n');
for(const row of checks)console.log((row.passed?'PASS ':'FAIL ')+row.name+(row.error?' '+row.error:''));
console.log(JSON.stringify({passed:receipt.passed,receipt:output}));
if(!receipt.passed)process.exitCode=1;
