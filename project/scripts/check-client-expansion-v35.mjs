// Local private Worker + isolated D1 and files from a built client.
// Run "node scripts/check-client-expansion-v35.mjs dist" after a private build.
// Optional third argument: a previously captured receipt for exact comparison.
// "--legacy" as third argument records the exposure on a retained old build.
import assert from 'node:assert/strict';
import {Miniflare} from 'miniflare';
import {readFile,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {review81Statements} from './generate-review81-schema.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const paths=['math-primary','math-secondary','reading','science-primary','science-secondary'].map(s=>'/question-expansion/'+s+'.json');
const served=['questions','easy-practice-v2','easy-supplemental-v2','easy-generated-catalog','easy-plan-resource-index','reassessment'].map(p=>'/'+p+'.json');
const base=resolve(process.argv[2]||'dist');
const client=resolve(base,'client');
const worker=await readFile(resolve(base,'server/index.js'),'utf8');
const seen=new Set(),out={scriptRefs:[],guest:{},nonTeacher:{},nonTeacherRawKeys:{},internal:{},catalog:{},assetReads:[]};
assert(!worker.includes('question-expansion/'));
for(const f of await readdir(client,{recursive:true,withFileTypes:true})){
 if(!f.isFile()||!/\.(?:mjs|js|html|css|json)$/.test(f.name))continue;
 const p=resolve(f.parentPath,f.name);
 if((await readFile(p,'utf8')).includes('question-expansion/'))out.scriptRefs.push(p.slice(client.length));
}
const mf=new Miniflare({cf:false,telemetry:{enabled:false},modules:true,script:worker,compatibilityDate:'2026-05-22',compatibilityFlags:['nodejs_compat'],d1Databases:{DB:'local-asset-visibility'},bindings:{NAFS_REVIEW81_PRIVATE:'1',REVIEW81_OWNER_EMAIL:'owner@example.test'},outboundService:()=>new Response('',{status:403}),serviceBindings:{ASSETS:async req=>{
 const uri=new URL(req.url).pathname;
 if(!uri.startsWith('/__review81_static__/'))return new Response(null,{status:404});
 if(uri.includes('/question-expansion/'))seen.add(uri);
 try{return new Response(await readFile(client+uri),{headers:{'content-type':'application/json; charset=utf-8'}})}
 catch(e){if(e.code!=='ENOENT')throw e;return new Response(null,{status:404})}
}}});
const origin='https://private-review.test', headers={Origin:origin,'Sec-Fetch-Site':'same-origin','oai-authenticated-user-id':'non-teacher-fixture','oai-authenticated-user-email':'viewer@example.test'};
async function get(path,signedIn=true){
 const res=await mf.dispatchFetch(origin+path,{headers:signedIn?headers:{}});
 const text=await res.text();let json;try{json=JSON.parse(text)}catch{}
 return {status:res.status,sha:sha(text),json};
}
try{
 const db=await mf.getD1Database('DB');
 const {statements}=await review81Statements({includeSeeds:true});
 for(const sql of statements)await db.prepare(sql).run();
 out.teacherSampleStatus=(await get('/api/wisaa/teacher/samples/science34')).status;
 assert.equal(out.teacherSampleStatus,403);
 for(const path of served){
  const r=await get(path);
  out.catalog[path]={status:r.status,count:r.json?.questions?.length,sha:r.sha};
 }
 out.assetReads=[...seen];
 for(const path of paths){
  out.guest[path]=(await get(path,false)).status;
  out.internal[path]=(await get('/__review81_static__'+path)).status;
  const r=await get(path);
  out.nonTeacher[path]=r.status;
  out.nonTeacherRawKeys[path]=r.json?.questions?.filter(q=>Number.isInteger(q.correct)).length||0;
 }
 assert.deepEqual(out.assetReads,[]);
 assert.deepEqual(out.scriptRefs,[]);
 for(const path of served) {
   assert.equal(out.catalog[path].status,200);
   assert(out.catalog[path].count>0);
 }
 for(const path of paths){
   assert.equal(out.guest[path],401);
   assert.equal(out.internal[path],404);
   if(process.argv[3]==='--legacy'){
     assert.equal(out.nonTeacher[path],200);
     assert(out.nonTeacherRawKeys[path]>0);
   }else{
     assert.equal(out.nonTeacher[path],404);
     assert.equal(out.nonTeacherRawKeys[path],0);
   }
 }
 if(process.argv[3] && process.argv[3]!=='--legacy'){
   const before=JSON.parse(await readFile(resolve(process.argv[3]),'utf8'));
   assert.deepEqual(out.catalog,before.catalog);
   out.identicalStudentResponses=Object.keys(out.catalog).length;
 }
 console.log(JSON.stringify(out));
}finally{await mf.dispose()}
