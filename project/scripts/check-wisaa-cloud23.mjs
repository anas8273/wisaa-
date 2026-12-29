// Run from the project root. Real private adapter, classroom auth handler,
// review schema, D1 and HTMLRewriter. No external calls, no live user data.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';

import {readFile, readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {review81Statements} from './generate-review81-schema.mjs';
process.chdir(resolve(import.meta.dirname,'..'));

const fixture=JSON.parse(await readFile('worker/private/teacher-science34.json','utf8'));
const images=fixture.flatMap(q=>[q,...q.options]).map(item=>item.media?.src).filter(Boolean);
const fixtureSignals=[...fixture.map(q=>q.stem),...images.map(src=>src.slice(0,170))];
const built=process.argv.includes('--built');
let externalRequests=0;
const compiled=built?null:await build({stdin:{contents:`
  import backend from './cloudflare/published81/modules/growth-entry.js';
  import {privateReviewFetch} from './cloudflare/published81/private-review-adapter.js';
  import {renderPage} from './cloudflare/published81/wisaa/feature-create.mjs';
  const app={fetch(r,e,c){
    const path=new URL(r.url).pathname;
    if(path==='/wisaa/create'||path==='/wisaa/create/print')return new Response(renderPage(path),{headers:{'Content-Type':'text/html; charset=utf-8'}});
    return backend.fetch(r,e,c);
  }};
  export default{fetch(r,e,c){return privateReviewFetch(r,e,c,app)}}`,resolveDir:process.cwd()},
  bundle:true,write:false,format:'esm',platform:'browser',external:['cloudflare:workers'],
  plugins:[{name:'raw',setup(b){
    b.onResolve({filter:/\?raw$/},args=>({path:resolve(args.resolveDir,args.path.slice(0,-4)),namespace:'raw'}));
    b.onLoad({filter:/.*/,namespace:'raw'},async args=>({contents:await readFile(args.path,'utf8'),loader:'text'}));
  }}]});
const script=built?await readFile('dist/server/index.js','utf8'):compiled.outputFiles[0].text;
if(built){
  const publicScript=await readFile('dist/public-draft/worker.js','utf8');
  for(const signal of fixtureSignals)assert(!publicScript.includes(signal));
  const files=await readdir('dist/client',{recursive:true,withFileTypes:true});
  for(const file of files) {
    if(!file.isFile())continue;
    assert(!file.name.includes('teacher-science34'));
    if(!/\.(?:json|jsonl|js|mjs|html)$/i.test(file.name))continue;
    const text=await readFile(resolve(file.parentPath,file.name),'utf8');
    for(const signal of fixtureSignals)assert(!text.includes(signal),file.name);
  }
  assert(!publicScript.includes('teacher_sample_forbidden'));
  assert(script.includes('teacher_sample_forbidden'));
}
const mf=new Miniflare({cf:false,telemetry:{enabled:false},modules:true,host:'127.0.0.1',port:0,script,compatibilityFlags:['nodejs_compat'],compatibilityDate:'2026-05-22',d1Databases:{DB:'teacher-sample-fixture'},bindings:{NAFS_REVIEW81_PRIVATE:'1',REVIEW81_OWNER_EMAIL:'owner@example.test'},outboundService:()=>{externalRequests++;return new Response('offline',{status:403})},serviceBindings:{ASSETS:()=>new Response(null,{status:404})}});
const origin='https://private-review.test',api='/api/wisaa/teacher/samples/science34';
const marker='<meta name="wisaa-teacher-tools" content="enabled">';
const counts={requests:0,denied:0,samples:0};
const digest=obj=>createHash('sha256').update(JSON.stringify(obj)).digest('hex');
async function req(path,status,{identity='owner',method='GET',extra={},teacherTools=false}={}){
  const response=await mf.dispatchFetch(origin+path,{method,headers:{
    ...(identity?{'oai-authenticated-user-id':'fixture-'+identity,'oai-authenticated-user-email':identity+'@example.test','oai-authenticated-user-full-name':'Teacher'}:{}),
    Origin:origin,'Sec-Fetch-Site':'same-origin','Sec-Fetch-Mode':'cors','Sec-Fetch-Dest':'empty',...extra}});
  const text=await response.text();
  let body;try{body=JSON.parse(text)}catch{body=text}
  const label=method+' '+path+' '+Object.keys(extra).join('/')+' '+(body?.error||'');
  assert.equal(response.status,status,label);
  if(status!==401 || !built)assert.match(response.headers.get('Cache-Control')||'',/no-store/);
  assert(!response.headers.get('Set-Cookie')?.includes('__Host-nafs_teacher'));
  counts.requests++;
  if(status>=400)counts.denied++;
  if(status===200 && path.startsWith(api)){
    counts.samples++;
    assert.equal(response.headers.get('Cross-Origin-Resource-Policy'),'same-origin');
    assert.equal(response.headers.get('Access-Control-Allow-Origin'),null);
    assert.deepEqual(Object.keys(body).sort(),['gradeId','questions','semester','subjectId']);
    assert.equal(body.gradeId,'p5');assert.equal(body.subjectId,'science');assert.equal(body.semester,1);
    assert.equal(digest(body.questions),digest(fixture));
  }else{
    for(const signal of fixtureSignals)assert(!text.includes(signal),label);
    if(!path.startsWith('/wisaa/create'))assert(!text.includes('"answerKey"'));
  }
  if(teacherTools){
    assert.equal(text.split(marker).length,2);
    assert(text.indexOf(marker)<text.indexOf('</head>'));
  }else assert(!text.includes(marker));
  return body;
}
try{
  const db=await mf.getD1Database('DB');
  const {statements}=await review81Statements({includeSeeds:true});
  for(const sql of statements)await db.prepare(sql).run();

 for(const name of (await readdir('drizzle')).filter(n=>n.endsWith('.sql')&&!n.startsWith('0000')).sort()){
   for(const sql of (await readFile('drizzle/'+name,'utf8')).split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
 }
  const {csrf}=await req('/api/classroom/me',200);
  const user=await req('/api/wisaa/me',200);
  assert(user.teacherId && user.scopeId && csrf);
  async function probe(status,override={},payload={op:'ready'}){
    const res=await mf.dispatchFetch(origin+'/api/wisaa/teacher/cloud-quiz',{method:'POST',headers:{
      'oai-authenticated-user-id':'fixture-owner','oai-authenticated-user-email':'owner@example.test',
      'Content-Type':'application/json',Origin:origin,'X-CSRF-Token':csrf,...override},body:JSON.stringify(payload)});
    assert.equal(res.status,status);
    assert.match(res.headers.get('Cache-Control'),/no-store/);
    if(status===200)assert.deepEqual(await res.json(),{ready:false});
  }
  await probe(200);
  await probe(403,{'oai-authenticated-user-email':'other@example.test'});
  await probe(403,{'X-CSRF-Token':'changed'});
  await probe(403,{Origin:'https://other.test'});
  await probe(503,{},{op:'submit'});
  assert.equal(externalRequests,0);
  console.log('PASS owner unavailable, nonowner, CSRF, Origin, offline submit, zero external requests');
}finally{await mf.dispose()}
