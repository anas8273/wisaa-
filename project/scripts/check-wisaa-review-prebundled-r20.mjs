// Run the exact release worker and actual client files against an isolated D1.
import assert from 'node:assert/strict';
import {Miniflare} from 'miniflare';
import {readFile,readdir} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {review81Statements} from './generate-review81-schema.mjs';
process.chdir(resolve(import.meta.dirname,'..'));
const root=resolve('dist/client');
const types={'.js':'application/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp'};
const assets=async req=>{
 const name=resolve(root,'.'+decodeURIComponent(new URL(req.url).pathname));
 if(!name.startsWith(root+sep))return new Response(null,{status:403});
 try{return new Response(await readFile(name),{headers:{'Content-Type':types[extname(name)]||'application/octet-stream'}})}
 catch{return new Response(null,{status:404})}
};
const script=await readFile('dist/server/index.js','utf8');
const mf=new Miniflare({cf:false,telemetry:{enabled:false},modules:[{type:'ESModule',path:resolve('dist/server/index.js'),contents:script}],host:'127.0.0.1',port:0,compatibilityFlags:['nodejs_compat'],compatibilityDate:'2026-05-22',d1Databases:{DB:'unified35'},bindings:{NAFS_REVIEW81_PRIVATE:'1',REVIEW81_OWNER_EMAIL:'owner@example.test'},outboundService:()=>new Response('offline',{status:403}),serviceBindings:{ASSETS:assets}});
const origin='https://private-review.test',headers={'oai-authenticated-user-id':'fixture-owner','oai-authenticated-user-email':'owner@example.test',Origin:origin,'Sec-Fetch-Site':'same-origin'};
const get=(p,h=headers)=>mf.dispatchFetch(origin+p,{headers:h,redirect:'manual'});
const sources=new Set(['/wisaa/google-draft.mjs','/wisaa/create-wizard.js','/wisaa/create-wizard.css']);
const failures=[];
try{
 const db=await mf.getD1Database('DB');
 for(const sql of (await review81Statements({includeSeeds:true})).statements)await db.prepare(sql).run();
 // Match the private host's supplemental D1 schema in this isolated test database.
 for(const name of (await readdir('drizzle')).filter(n=>n.endsWith('.sql')&&!n.startsWith('0000')).sort()){
   for(const sql of (await readFile('drizzle/'+name,'utf8')).split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
 }


 const route='/wisaa/review-center';
 const stranger={...headers,'oai-authenticated-user-id':'fixture-other','oai-authenticated-user-email':'other@example.test'};
 const res=await get(route);
 assert.equal(res.status,200);
 const doc=await res.text();
 assert.equal(doc,await readFile('worker/private/review-center.html','utf8'));
 assert.match(res.headers.get('cache-control'),/no-store/);
 assert.match(res.headers.get('content-security-policy'),/frame-ancestors 'none'/);
 assert.match(doc,/connect-src 'none'/);
 const payload=doc.split('<script>')[1].split('</script>')[0];
 const sha=createHash('sha256').update(payload).digest('base64');
 assert(doc.includes("script-src 'sha256-"+sha+"'"));
 const outcomes=[];
 for(const [uri,h,method,expect] of [[route,{},'GET',401],[route,stranger,'GET',403],[route,headers,'POST',405],[route,headers,'HEAD',200],['/__review81_static__/downloads/review-center.bin',headers,'GET',404]]){
   const r=await mf.dispatchFetch(origin+uri,{headers:h,method,redirect:'manual'});assert.equal(r.status,expect);assert.equal(await r.text(),method==='GET'&&expect===401?'Private review only':'');outcomes.push(r.status)
 }
 for(const [identity,owner] of [[headers,true],[stranger,false]]){
   const r=await get('/wisaa/archive',identity);const txt=await r.text();
   assert.equal(r.status,200);assert.equal(txt.includes('href="'+route+'"'),owner);
   assert(!txt.includes('دفعة المساء'));
   // Verify all four emitted references against this build, not the retired ws42.
   const v=(await readFile('cloudflare/published81/wisaa/wisaa-shell.mjs','utf8')).match(/ASSET_VER\s*=\s*'([^']+)'/)[1];
   assert.equal(v,'20261229e');
   for(const suffix of ['.css','-data.js','-qr.js','.js']){
     const url='/assets/wisaa-visuals/wisaa-archive'+suffix+'?v='+v;
     assert(txt.includes('"'+url+'"'),url);
     assert((await readFile(resolve(root,'__review81_static__'+url.split('?')[0]))).length>0,url);
   }
 }
 console.log(JSON.stringify({privateRoute:true,ownerCopyVerified:true,deniedWithoutIdentity:true,ownerNavigationScoped:true,statuses:outcomes,method:'built worker + isolated D1',liveSession:false}));
}finally{await mf.dispose()}
