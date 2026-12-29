// Run the exact release worker and actual client files against an isolated D1.
import assert from 'node:assert/strict';
import {Miniflare} from 'miniflare';
import {readFile,readdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {createHash} from 'node:crypto';
import {review81Statements} from './generate-review81-schema.mjs';
process.chdir(resolve(import.meta.dirname,'..'));
const root=resolve('dist/client');
const types={'.js':'application/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp'};
const assets=async req=>{
 const name=resolve(root,'.'+decodeURIComponent(new URL(req.url).pathname));
 if(!name.startsWith(root+'/'))return new Response(null,{status:403});
 try{return new Response(await readFile(name),{headers:{'Content-Type':types[extname(name)]||'application/octet-stream'}})}
 catch{return new Response(null,{status:404})}
};
const script=await readFile('dist/server/index.js','utf8');
const mf=new Miniflare({cf:false,telemetry:{enabled:false},modules:true,host:'127.0.0.1',port:0,script,compatibilityFlags:['nodejs_compat'],compatibilityDate:'2026-05-22',d1Databases:{DB:'unified35'},bindings:{NAFS_REVIEW81_PRIVATE:'1',REVIEW81_OWNER_EMAIL:'owner@example.test'},outboundService:()=>new Response('offline',{status:403}),serviceBindings:{ASSETS:assets}});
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

 assert.equal((await get('/api/wisaa/me')).status,200);
 for(const file of ['plex-400.woff2','plex-600.woff2','plex-700.woff2']){
   const path='/wisaa/welcome/'+file;
   assert.equal((await get(path,{})).status,401);
   const media=await get(path);
   assert.equal(media.status,200);
   assert.equal(media.headers.get('content-type'),'font/woff2');
   assert.deepEqual(Buffer.from(await media.arrayBuffer()),await readFile('worker/welcome/'+file));
 }
 const home=await (await get('/wisaa/home')).text();
 assert.match(home,/منصة سعودية للاختبارات والتدريب/);
 assert.match(home,/au-form" action="\/wisaa\/create"/);
 const rootResponse=await get('/');
 assert.equal(rootResponse.status,302);
 assert.equal(new URL(rootResponse.headers.get('location')).pathname,'/wisaa/home');
 assert.deepEqual(await (await get('/__wisaa_status',{})).json(),{release:'unified35',ok:true});
 for(const p of ['/wisaa/home','/wisaa/create','/wisaa/create?sample=science34','/wisaa/archive','/wisaa/library']){
   const r=await get(p),body=await r.text(),csp=r.headers.get('Content-Security-Policy')||'';
   console.log(p,r.status,body.length,r.headers.get('location')||'',csp.includes('127.0.0.1:8765'));
   if(r.status!==200||body.length<300)failures.push(p);
   if(p.startsWith('/wisaa/create')&&(!csp.includes('http://127.0.0.1:8765')||!body.includes('wisaa-teacher-tools')))failures.push(p+' teacher');
   for(const m of body.matchAll(/(?:href|src)=["']([^"']+?\.(?:css|m?js)(?:\?[^"']*)?)["']/gi)){
     const u=new URL(m[1],origin+p);
     if(u.origin===origin)sources.add(u.pathname);
   }
 }
 for(const p of sources){
   const r=await get(p),t=await r.text(),type=r.headers.get('content-type')||'';
   if(r.status!==200||t.length<100||t.trim().startsWith('<')||!type.includes(p.endsWith('.css')?'css':'javascript'))failures.push([p,r.status,type,t.length]);
 }
 const url='/wisaa/Wisaa-Teacher.pyz';
 assert.equal((await get(url,{})).status,401);
 assert.equal((await get(url,{...headers,'Sec-Fetch-Site':'cross-site'})).status,403);
 assert.equal((await get('/__review81_static__/downloads/Wisaa-Teacher.pyz')).status,404);
 const pack=await get(url);
 assert.equal(pack.status,200);
 assert.equal(createHash('sha256').update(Buffer.from(await pack.arrayBuffer())).digest('hex'),'cb329265801c4c995a87bb623f49f97ae34d57d6500e2898b6f21569a282c45d');
 console.log(JSON.stringify({sources:sources.size,failures}));
 assert.deepEqual(failures,[]);
}finally{await mf.dispose()}
