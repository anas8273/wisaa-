import assert from 'node:assert/strict';
import {Miniflare} from 'miniflare';
import fs from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'../dist/public-draft');
const origin='http://127.0.0.1:8872';
const mf=new Miniflare({
 modules:[{type:'ESModule',path:path.join(root,'worker.js')}],
 host:'127.0.0.1',port:0,compatibilityDate:'2026-05-22',compatibilityFlags:['nodejs_compat'],cf:false,telemetry:{enabled:false},
 bindings:{CLASSROOM_ORIGIN:origin,CLASSROOM_ENABLED:'1'},
 d1Databases:{DB:'archive-test-disposable'},d1Persist:false,
 outboundService:async()=>new Response('No outbound access',{status:503}),
 serviceBindings:{ASSETS:async req=>{
  const pathname=new URL(req.url).pathname;
  if(!/^\/(?:assets\/wisaa-visuals|fonts)\/[\w.-]+$/.test(pathname))return new Response('Not found',{status:404});
  try{const bytes=await fs.readFile(path.join(root,'assets',pathname));
   return new Response(req.method==='HEAD'?null:bytes,{headers:{'content-type':pathname.endsWith('.css')?'text/css':pathname.endsWith('.js')?'application/javascript':'font/woff2'}});
  }catch{return new Response('Not found',{status:404})}
 }}
});
try{
 await mf.ready;
 for(const method of ['GET','HEAD']){
 const res=await mf.dispatchFetch(origin+'/wisaa/archive',{method});const html=await res.text();
 console.log(method,res.status,res.headers.get('cache-control'),html.length);
 assert.equal(res.status,200);assert.match(res.headers.get('cache-control'),/no-store/);
 if(method==='HEAD')assert.equal(html,'');else{
  assert.match(html,/wisaa-archive-data.js/);
  for(const weight of [400,700]){
   const response=await mf.dispatchFetch(origin+'/fonts/arabic-'+weight+'.woff2');
   assert.equal(response.status,200);const buf=await response.arrayBuffer();assert.ok(buf.byteLength>20000);console.log('font',weight,buf.byteLength);
  }
  for(const [,src] of html.matchAll(/(?:src|href)="(\/assets\/wisaa-visuals\/wisaa-archive[^"]+)"/g)){
    const asset=await mf.dispatchFetch(origin+src);assert.equal(asset.status,200);
    const body=await asset.arrayBuffer();assert.ok(body.byteLength>1000);console.log(src,body.byteLength);
  }
 }}
 for(const page of ['library','community','teacher-tools']){
  const r=await mf.dispatchFetch(origin+'/wisaa/'+page);const html=await r.text();
  console.log(page,r.status,html.includes('href="/wisaa/archive"'));assert.equal(r.status,200);assert.ok(html.includes('href="/wisaa/archive"'));
 }
}finally{await mf.dispose()}
