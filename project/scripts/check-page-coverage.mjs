// Shipping canonical Worker, disposable D1, synthetic sessions. No browser or hosted writes.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {planSchoolFamilyStatements,schoolPortfolioStatements,teacherActivationStatements,teacherBankStatements,teacherStimuliStatements,suggestionsStatements} from './generate-review81-schema.mjs';

const root=path.resolve(import.meta.dirname,'..');
const output=path.resolve(process.argv[2]||'.sites-runtime/page-coverage.json');
const worker=path.join(root,'.sites-runtime/public81-draft-build/canonical-worker.js');
const origin='https://page-coverage.test';
const routes=['/','/app','/create-test','/classroom','/easy-school','/easy-reports','/easy-help','/learning-sources','/suggestions','/school-plan','/school-readiness','/family','/teacher-bank','/activation','/plans','/admin','/admin/activation','/content-review','/subscribe','/terms','/classroom-privacy'];
const sha=value=>createHash('sha256').update(value).digest('hex');
const session='a'.repeat(64),teacherId='1'.repeat(32),csrf='c'.repeat(64);
const checks=[],resources=new Set();
const mf=new Miniflare({modules:true,scriptPath:worker,compatibilityDate:'2026-05-22',compatibilityFlags:['nodejs_compat'],cf:false,telemetry:{enabled:false},d1Databases:{DB:'pages-disposable-only'},bindings:{CLASSROOM_ENABLED:'1',CLASSROOM_ORIGIN:origin,CLASSROOM_ADMIN_EMAIL:'admin@example.test',GOOGLE_CLIENT_ID:'page-local.invalid',GOOGLE_CLIENT_SECRET:'local-only',CLASSROOM_PLANS_ENABLED:'1',CLASSROOM_SCHOOL_ENABLED:'1',CLASSROOM_FAMILY_ENABLED:'1',CLASSROOM_ACTIVATION_ENABLED:'1',CLASSROOM_TEACHER_BANK_ENABLED:'1'},assets:{directory:path.join(root,'dist/client/__review81_static__'),binding:'ASSETS',routerConfig:{has_user_worker:true,invoke_user_worker_ahead_of_assets:true},assetConfig:{html_handling:'auto-trailing-slash',not_found_handling:'none'}},outboundService:async()=>new Response('External services disabled for isolated page audit',{status:503})});
try {
 const db=await mf.getD1Database('DB');
 const metadata=JSON.parse(await fs.readFile(path.join(root,'cloudflare/published81/schema-metadata.json'),'utf8'));
 const order={table:0,index:1,trigger:2};
 for(const row of metadata.result.flatMap(v=>v.results||[]).filter(v=>v.sql&&!v.name.startsWith('sqlite_')).sort((a,b)=>(order[a.type]??3)-(order[b.type]??3)))await db.prepare(row.sql).run();
 for(const sql of (await fs.readFile(path.join(root,'cloudflare/published81/public82-content.sql'),'utf8')).split('--> statement-breakpoint').filter(v=>v.trim()))await db.prepare(sql).run();
 for(const statements of [planSchoolFamilyStatements,schoolPortfolioStatements,teacherActivationStatements,teacherBankStatements,teacherStimuliStatements,suggestionsStatements])for(const sql of await statements())await db.prepare(sql).run();
 await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)').bind(teacherId,'page-local','admin@example.test','مدير اصطناعي','مدرسة تحقق اصطناعية',Date.now()).run();
 await db.prepare('INSERT INTO classroom_sessions(token_hash,teacher_id,csrf,expires_at) VALUES(?,?,?,?)').bind(sha(session),teacherId,csrf,Date.now()+3600000).run();
 for(const role of ['anonymous','admin'])for(const route of routes){
  const response=await mf.dispatchFetch(origin+route,{headers:role==='admin'?{Cookie:'__Host-nafs_teacher='+session}:{},redirect:'manual'});
  const html=await response.text();
  const redirect=route==='/easy-school';
  const expected=redirect?302:role==='anonymous'&&['/admin','/admin/activation'].includes(route)?401:200;
  const isHtml=/text\/html/.test(response.headers.get('Content-Type')||'');
  checks.push({role,route,status:response.status,expected,location:response.headers.get('Location'),bytes:Buffer.byteLength(html),html:isHtml,title:html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]||'',passed:response.status===expected&&(redirect?response.headers.get('Location')==='/school-readiness':isHtml)});
  for(const match of html.matchAll(/<(?:script|link|img)\b[^>]*\b(?:src|href)=["']([^"']+)["']/g)){
   const url=new URL(match[1],origin+route);if(url.origin===origin)resources.add(url.pathname+url.search);
  }
 }
 for(const route of resources){const response=await mf.dispatchFetch(origin+route);await response.body?.cancel();checks.push({role:'resource',route,status:response.status,passed:response.status===200});}
 const response=await mf.dispatchFetch(origin+'/journey-catalog.json');
 assert.equal(response.status,200);const catalog=await response.json();
 const training=catalog.questions.filter(q=>!q.reassessment),scopes={};
 for(const q of training){const key=q.grade+'/'+q.subject;(scopes[key]??=[]).push(q);}
 const catalogCounts=Object.fromEntries(Object.entries(scopes).map(([scope,rows])=>[scope,{training:rows.length,skills:new Set(rows.map(q=>q.skillId||q.skill)).size}]));
 assert(Object.keys(catalogCounts).length===8);
 assert(catalogCounts['g6/math'].training>24,'The app catalog must include bank extensions');
 assert(!catalog.questions.some(q=>Object.hasOwn(q,'correct')||Object.hasOwn(q,'options')),'Tour metadata must not contain answer keys');
 const report={passed:checks.every(v=>v.passed),evidenceType:'isolated-server',recordedAt:new Date().toISOString(),workerSha256:sha(await fs.readFile(worker)),pageRoutes:routes.length,pageRoleChecks:routes.length*2,resources:resources.size,catalogCounts,checks,limits:['HTTP markup and same-origin assets only; this is not a visual, interaction, hosted Google identity or physical-device audit.','Hash routes and modal states share HTML; they require separate browser acceptance.','All sessions and records are disposable synthetic data. No production data or external AI service was used.']};
 await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({passed:report.passed,pageRoutes:report.pageRoutes,pageRoleChecks:report.pageRoleChecks,resources:report.resources,catalogCounts,failures:checks.filter(v=>!v.passed)}));
 if(!report.passed)process.exitCode=1;
}finally{await mf.dispose();}
