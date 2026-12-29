import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {ownerDevice,observe,eligible} from '../worker/owner-device.mjs';
import {Script,runInNewContext} from 'node:vm';
import test from 'node:test';
let corrupt=false,down=false;
const env={DB:{prepare:()=>({first:async()=>down?0:1})}, ASSETS:{fetch:async req=>{
 const p=new URL(req.url).pathname;
 if(corrupt&&p.endsWith('wisaa-forms-ui.js'))return new Response('mutated');
 return new Response(await readFile('dist/client'+p));
}}};
const r=(part='',ok=true,method='GET')=>ownerDevice(new Request('https://example.invalid/wisaa/field'+part,{method}),env,ok);
test('owner only, no writes',async()=>{for(const p of ['','.js','.json']){assert.equal((await r(p,false)).status,403);assert.equal((await r(p,true,'POST')).status,405)}});
test('only explicitly selected paths',async()=>{for(const p of ['/wisaa/home','/wisaa/create','/wisaa/library']){
 const u=new URL('https://example.invalid'+p);assert(!eligible(u,'GET'));u.search='?field=cold';assert(eligible(u,'GET'));assert(!eligible(u,'POST'));u.search+='&item=42';assert(!eligible(u,'GET'));}
 const f=await observe(new Response('<html><head></head><body></body></html>',{headers:{'Content-Type':'text/html'}}));assert((await f.text()).includes('field.js'));assert.equal(f.headers.get('Cache-Control'),'private, no-store')
});
test('collector local only, no fabricated missing values',async()=>{
 const src=await(await r('.js')).text();new Script(src);
 const out=new Map(),records={};
 const box={performance:{interactionCount:1},URLSearchParams,location:{pathname:'/wisaa/create',search:'?field=warm'},innerWidth:390,sessionStorage:{setItem:(k,s)=>out.set(k,JSON.parse(s))},window:{},addEventListener:()=>{}};
 runInNewContext(src,box);const get=()=>[...out.values()][0];assert.equal(get().lcp,null);assert.equal(get().cls,null);assert.equal(get().inp,null);
 box.PerformanceObserver=box.window.PerformanceObserver=class {static supportedEntryTypes=['layout-shift','event','largest-contentful-paint'];constructor(f){this.f=f}observe({type}){records[type]=(...a)=>this.f({getEntries:()=>a})}};
 runInNewContext(src,box);records['largest-contentful-paint']({startTime:2410});records['layout-shift']({value:1,hadRecentInput:true},{startTime:20,value:.09},{startTime:1050,value:.02});records.event({interactionId:3,duration:104},{interactionId:3,duration:160});
 assert.equal(get().lcp,2410);assert.equal(get().cls,.09);assert.equal(get().inp,160);assert(!JSON.stringify(get()).includes('interactionId'));
});
test('nine independent assets; no secret fields in response',async()=>{let a=await r('.json');let data=await a.json();assert.equal(data.ok,true);assert.equal(data.assets.length,9);assert.equal(data.runnerConfigured,false);assert.equal(data.build.worker,JSON.parse(await readFile('dist/server/manifest.json')).privateSha);});
test('modified bytes and DB unavailable both fail',async()=>{corrupt=true;let a=await r('.json');assert.equal(a.status,503);assert.equal((await a.json()).assets.filter(t=>!t.match).length,1);corrupt=false;down=true;assert.equal((await r('.json')).status,503);down=false});

test('static fallback reflects real hosting checks without JS and does not assert provider access',async()=>{
 down=false;
 try{
  const html=await(await r()).text();assert.match(html,/تطابقت الأصول التسعة/);assert.match(html,/غير مربوط/);assert.match(html,/href="\/wisaa\/field.json"/);
  corrupt=true;const bad=await(await r()).text();assert.doesNotMatch(bad,/تطابقت الأصول التسعة/);assert.match(bad,/تعذّر التحقق/);
 }finally{corrupt=false}
});
