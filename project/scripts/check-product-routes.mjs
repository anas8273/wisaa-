// Read-only finite route audit of the actual private bundle with isolated native-identity fixtures.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {parse} from 'acorn';
import {Miniflare} from 'miniflare';
import {review81Statements} from './generate-review81-schema.mjs';
const root=path.resolve(import.meta.dirname,'..'),assets=path.join(root,'dist/client'),origin='https://route-audit.test';
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
const mf=new Miniflare({cf:false,telemetry:{enabled:false},modules:true,script:await fs.readFile(path.join(root,'dist/server/index.js'),'utf8'),compatibilityDate:'2026-05-22',d1Databases:{DB:'route-audit-isolated'},bindings:{NAFS_REVIEW81_PRIVATE:'1',REVIEW81_OWNER_EMAIL:'owner@example.test'},serviceBindings:{ASSETS:async request=>{let name=decodeURIComponent(new URL(request.url).pathname);if(name.endsWith('/'))name+='index.html';if(!path.extname(name))name+='.html';const file=path.resolve(assets,'.'+name);if(!file.startsWith(assets+path.sep))return new Response('',{status:404});try{return new Response(await fs.readFile(file),{headers:{'Content-Type':mime[path.extname(file)]||'application/octet-stream'}});}catch{return new Response('',{status:404});}}}});
const headers={'oai-authenticated-user-id':'route-local-fixture','oai-authenticated-user-email':'owner@example.test'},results=[],bodies=new Map();
async function get(route){if(bodies.has(route))return bodies.get(route);const response=await mf.dispatchFetch(origin+route,{headers,redirect:'manual'});const body=await response.text();results.push({route,status:response.status,bytes:Buffer.byteLength(body),type:response.headers.get('Content-Type')});assert.equal(response.status,200,route+': '+body.slice(0,150));if(new URL(origin+route).pathname.endsWith('.js'))parse(body,{ecmaVersion:'latest',sourceType:'script'});bodies.set(route,body);return body;}
try{
 const db=await mf.getD1Database('DB');for(const sql of(await review81Statements({includeSeeds:true})).statements)await db.prepare(sql).run();
 const pages=['/','/create-test','/classroom','/easy-school','/easy-reports','/easy-help','/terms','/classroom-privacy'];
 const resources=new Set(['/api/public-metrics','/videos.json?v=2','/video-core.js?v=2','/questions.json','/reassessment.json','/easy-practice-v2.json','/easy-supplemental-v2.json','/journey-catalog.json','/easy-plan-resource-index.json']);
 for(const page of pages){const body=await get(page);assert(/<html/i.test(body),page);for(const match of body.matchAll(/<(?:script|link|img)\b[^>]*\b(?:src|href)=["']([^"']+)["']/g)){const url=new URL(match[1],origin+page);if(url.origin===origin)resources.add(url.pathname+url.search);}}
 for(const route of resources)await get(route);
 const c={window:{},URL};vm.runInNewContext(await get('/video-core.js?v=2'),c);const catalog=c.window.NafsVideoCore.validate(JSON.parse(await get('/videos.json?v=2')));assert(catalog.videos.length>0);
 for(const page of ['/','/create-test']){const html=await get(page);assert(html.includes('/review-journey-experience.js'));assert(html.includes('/review-journey-experience.css'));}
 assert((await get('/classroom.js')).includes('smartQuestionOrder'));
 for(const route of ['/easy-report.js','/classroom-report.js']){
  const code=await get(route);
  assert(code.includes('الأسئلة: ${n(a.questionCount)} · المهارات: ${n(a.skills.length)}'),route);
  assert(code.includes('المهارات المقاسة: ${n(skills.length)} من ${n(a.skills.length)}'),route);
 }
 assert((await get('/easy-remediation.js')).includes('الطلاب: ${n(target.length)} · الأسئلة: ${n(questions.length)} · المجموعة:'));
 // The ministry header and logo are opt-in: every occurrence must sit behind the teacher's preference.
 for(const route of ['/easy-export.js','/easy-report.js','/easy-overview-v3.js','/classroom-export.js','/classroom-report.js','/classroom-overview.js'])assert((await get(route)).includes('nafs-official-header-v1'),route);
 for(const [route,code] of bodies){
  if(!new URL(origin+route).pathname.endsWith('.js'))continue;
  for(const piece of code.split('/education-logo.png').slice(0,-1))assert(/nafs-official-header-v1'\)==='1';\}catch\{return false;\}\}\)\(\)\?'<img src="$/.test(piece),'Unconditional ministry logo in '+route);
  for(const piece of code.split('<b>المملكة العربية السعودية</b>').slice(0,-1))assert(/\}\)\(\)\?'$/.test(piece),'Unconditional ministry header in '+route);
 }
 assert((await get('/classroom.js')).includes('id="officialHeaderToggle"'));
 const report={passed:true,routes:results.length,videoCatalogCount:catalog.videos.length,results,limits:['Checks local shipping routes and catalog compatibility; external video playback and hosted OAuth are separate.']};
 if(process.argv[2])await fs.writeFile(process.argv[2],JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
}finally{await mf.dispose();}
