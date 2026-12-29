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
  await req(api,401,{identity:null});
  await req(api,401,{identity:null,extra:{'Cookie':'__Host-nafs_teacher=fake','X-Wisaa-Role':'teacher'}});
  await req('/wisaa/create',401,{identity:null});
  await req('/wisaa/create',200,{identity:'b'});
  await req(api,403,{identity:'b'});
  const {teacherId}=await req('/review-context',200);
  assert(teacherId);
  await req('/wisaa/create',200,{teacherTools:true});
  await req('/wisaa/create?sample=science34',200,{teacherTools:true});
  await req('/wisaa/create/print',200);
  await req(api,200);
  await req(api+'?gradeId=p5&subjectId=science&semester=1',200,{extra:{'X-Wisaa-Scope':'personal:'+teacherId}});
  for(const query of ['gradeId=p4','subjectId=math','semester=2','gradeId=p5&gradeId=p5','schoolId=foreign','teacherId=other'])await req(api+'?'+query,403);
  for(const extra of [
    {Origin:'https://foreign.test'},{'Sec-Fetch-Site':'cross-site'},{'Sec-Fetch-Dest':'document'},
    {'X-Wisaa-Grade':'p6'},{'X-Wisaa-Subject':'math'},{'X-Wisaa-Semester':'2'},{'X-Wisaa-Role':'teacher'},
    {'X-Wisaa-Teacher-Id':teacherId},{'X-Wisaa-Scope':'personal:foreign'},{'X-Wisaa-School':'school-A'},
    {'X-Wisaa-Scope':'school:school-B'}])await req(api,403,{extra});
  for(const method of ['POST','HEAD','OPTIONS'])await req(api,405,{method});
  await db.prepare('INSERT INTO review81_nafs_schools(id,name,created_by,created_at) VALUES(?,?,?,?)').bind('school-A','school fixture',teacherId,Date.now()).run();
  await db.prepare("INSERT INTO review81_nafs_school_members(teacher_id,school_id,role,active,consented_at) VALUES(?,?,'teacher',1,?)").bind(teacherId,'school-A',Date.now()).run();
  const {teacherId:staff}=await req('/review-context',200,{identity:'staff'});
  await req(api,403,{identity:'staff'});
  await db.prepare("INSERT INTO review81_nafs_school_members(teacher_id,school_id,role,active,consented_at) VALUES(?,?,'teacher',1,?)").bind(staff,'school-A',Date.now()).run();
  const school={'X-Wisaa-School':'school-A','X-Wisaa-Scope':'school:school-A'};
  await req(api,200,{extra:school});
  await req('/wisaa/create',200,{identity:'staff',teacherTools:true});
  await req(api,200,{identity:'staff',extra:school});
  await req(api,200,{identity:'staff'});
  await db.prepare("UPDATE review81_nafs_school_members SET active=0 WHERE teacher_id=?").bind(staff).run();
  await req(api,403,{identity:'staff',extra:school});
  await req('/wisaa/create?sample=science34',200,{identity:'staff'});
  await req(api,403,{identity:'staff'});
  await req(api,403,{identity:'b',extra:school});
  await req(api,403,{extra:{...school,'X-Wisaa-Scope':'school:school-B'}});
  await req(api,403,{extra:{...school,'X-Wisaa-Scope':'personal'}});
  await db.prepare("UPDATE review81_nafs_school_members SET active=0 WHERE teacher_id=?").bind(teacherId).run();
  await req(api,403,{extra:school});
  assert.equal(externalRequests,0);
  console.log(JSON.stringify({built,...counts,questions:fixture.length,images:images.length,privateMarkerOnly:true,externalRequests}));
}finally{await mf.dispose()}
