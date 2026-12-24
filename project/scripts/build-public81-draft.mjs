// Local build of the canonical public81 product and its pending additions.
// This script has no deployment action, production bindings, or Sites adapter.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {build, transform} from 'esbuild';
import {CLIENT_MATH_INIT} from '../cloudflare/published81/wisaa/doc-math-qr.mjs';
import {buildSchoolReportFilters} from './build-school-report-filters.mjs';
import {buildPortfolioAssets} from './build-portfolio-assets.mjs';
import {copyVerifiedAssets} from './copy-verified-assets.mjs';
import {prepareStatic} from './prepare-public81-static.mjs';
import {updateGradeThreePacks, updateGradeThreeUnits, updateGradeThreeVideoLinks} from '../cloudflare/published81/grade-three-activities.mjs';
import {patchTestSubmission} from '../cloudflare/published81/answer-progression.mjs';
import {patchPublic81AI} from '../cloudflare/published81/ai-build-patch.mjs';
import {patchPublic81Weekly} from '../cloudflare/published81/weekly-prompt-patch.mjs';
import {patchPublic81Pdf} from '../cloudflare/published81/pdf-build-patch.mjs';
import {patchPublic81Easy} from '../cloudflare/published81/easy-build-patch.mjs';
import {patchPracticeWorkspaceAssets} from '../cloudflare/published81/practice-workspace.mjs';
import {patchTeacherControls} from '../cloudflare/published81/teacher-controls-build-patch.mjs';
import {patchIndependentReassessmentKernel} from '../cloudflare/published81/independent-reassessment-build-patch.mjs';
import {patchServerReliability} from '../cloudflare/published81/server-reliability-build-patch.mjs';
import {patchTeacherWriteIntegrity} from '../cloudflare/published81/teacher-write-integrity.mjs';
import {patchTeacherBankKernel} from '../cloudflare/published81/teacher-bank-build-patch.mjs';
import {patchContentReviewModule} from '../cloudflare/published81/content-review-write-integrity.mjs';

const root=path.resolve(import.meta.dirname,'..');process.chdir(root);
const source=path.join(root,'cloudflare/published81');
const generated=path.join(root,'.sites-runtime/public81-draft-build');
const output=path.join(root,'dist/public-draft');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
await fs.mkdir(generated,{recursive:true});
await buildSchoolReportFilters(root,generated);
const manifest=JSON.parse(await fs.readFile(path.join(source,'module-manifest.json'),'utf8'));
for(const row of manifest){if(sha(await fs.readFile(path.join(source,'modules',row.name)))!==row.sha256)throw Error('Published baseline changed: '+row.name);}

const patch=patchPublic81AI(await fs.readFile(path.join(source,'modules/worker-v46.js'),'utf8'));
const independentPatch=patchIndependentReassessmentKernel(patch.code);
const serverReliabilityPatch=patchServerReliability(patchTestSubmission(independentPatch.code));
const teacherWritePatch=patchTeacherWriteIntegrity(serverReliabilityPatch.code);
const contentReviewPatch=patchContentReviewModule(await fs.readFile(path.join(source,'modules/content-review.js'),'utf8'));
const weeklyPatch=patchPublic81Weekly(await fs.readFile(path.join(source,'modules/weekly-report.js'),'utf8'));
const pdfPatch=patchPublic81Pdf(await fs.readFile(path.join(source,'modules/pdf-assets.js'),'utf8'));
const easyPatch=patchPublic81Easy(pdfPatch.code);
const teacherControlsPatch=patchTeacherControls(easyPatch.code);
for(const[name,bytes]of[['worker-v46.js',patchTeacherBankKernel(teacherWritePatch.code)],['weekly-report.js',weeklyPatch.code],['pdf-assets.js',patchPracticeWorkspaceAssets(teacherControlsPatch.code)],['content-review.js',contentReviewPatch.code]])await fs.writeFile(path.join(generated,name),bytes);
await fs.copyFile(path.join(source,'modules/content-review-assets.js'),path.join(generated,'content-review-assets.js'));
await fs.copyFile(path.join(source,'ai-policy.js'),path.join(generated,'ai-policy.js'));
await fs.copyFile(path.join(source,'independent-reassessment.js'),path.join(generated,'independent-reassessment.js'));
await fs.copyFile(path.join(source,'math-semantic-equivalence.mjs'),path.join(generated,'math-semantic-equivalence.mjs'));
await fs.copyFile(path.join(source,'reviewed-task-equivalence.mjs'),path.join(generated,'reviewed-task-equivalence.mjs'));

// A sanitized source handoff can supply the pinned prebuilt static snapshot,
// avoiding dependency on the retired private Site's Git history.
const snapshotArg=process.argv.indexOf('--static-snapshot');
let staticSource;
if(snapshotArg>=0){
 const snapshot=path.resolve(process.argv[snapshotArg+1]||'');
 const record=JSON.parse(await fs.readFile(path.join(snapshot,'static-source.json'),'utf8'));
 if(record.commit!=='63d7f1f20f53a28cc9af38a8ea309da1f2d1be18'||!Array.isArray(record.files)||!record.files.length)throw Error('Unrecognized public81 static snapshot');
 const assets=path.join(snapshot,'assets');
 const listed=new Set(record.files.map(row=>row.path));
 if(listed.size!==record.files.length)throw Error('Duplicate snapshot paths');
 const actual=[];
 async function visit(directory,prefix=''){for(const entry of await fs.readdir(directory,{withFileTypes:true})){const relative=prefix+entry.name;if(entry.isDirectory())await visit(path.join(directory,entry.name),relative+'/');else if(entry.isFile())actual.push(relative);else throw Error('Unsupported snapshot entry: '+relative);}}
 await visit(assets);
 if(actual.length!==listed.size||actual.some(name=>!listed.has(name)))throw Error('Static snapshot manifest does not cover its complete asset tree');
 for(const row of record.files){
  if(typeof row.path!=='string'||path.isAbsolute(row.path)||row.path.split(/[\\/]/).some(part=>part==='..'))throw Error('Unsafe snapshot path');
  if(sha(await fs.readFile(path.join(assets,row.path)))!==row.sha256)throw Error('Static snapshot changed: '+row.path);
 }
 staticSource={...record,assets,snapshotVerified:true};
}else staticSource=await prepareStatic();

await fs.rm(output,{recursive:true,force:true,maxRetries:5,retryDelay:150});
await fs.mkdir(output,{recursive:true});
await copyVerifiedAssets(staticSource.assets,path.join(output,'assets'));
await fs.copyFile(path.join(source,'static-overrides/help.html'),path.join(output,'assets/help.html'));
// Revise the shipped copies together. The historical asset manifest stays verifiable.
for (const [filename, revise] of [
 ['activities.json', catalog => updateGradeThreeUnits(catalog.activities)],
 ['games-data.json', updateGradeThreePacks],
 ['videos.json', catalog => updateGradeThreeVideoLinks(catalog.videos)],
]) {
 const target=path.join(output,'assets',filename);
 const catalog=JSON.parse(await fs.readFile(target,'utf8'));
 revise(catalog);
 await fs.writeFile(target,JSON.stringify(catalog)+'\n');
}
await buildPortfolioAssets(root,path.join(output,'assets'));
const schoolPdfAssets=path.join(output,'assets/vendor/nafes-pdf');
await fs.mkdir(schoolPdfAssets,{recursive:true});
for(const [sourceName,targetName] of [['build/pdf.min.mjs','pdf.js'],['build/pdf.worker.min.mjs','pdf.worker.js'],['LICENSE','LICENSE.txt']]){
 await fs.copyFile(path.join(root,'node_modules/pdfjs-dist',sourceName),path.join(schoolPdfAssets,targetName));
}
const wisaaAudioSrc=path.join(source,'wisaa/audio-assets');
const wisaaAudioDst=path.join(output,'assets/wisaa-audio');
try{
 const audioEntries=(await fs.readdir(wisaaAudioSrc,{withFileTypes:true})).filter(e=>e.isFile()&&/\.(?:mp3|ogg|webm|wav|m4a)$/i.test(e.name));
 if(audioEntries.length){
  await fs.mkdir(wisaaAudioDst,{recursive:true});
  for(const entry of audioEntries)await fs.copyFile(path.join(wisaaAudioSrc,entry.name),path.join(wisaaAudioDst,entry.name));
 }
}catch(err){if(err?.code!=='ENOENT')throw err;}
const wisaaBankSrc=path.join(source,'wisaa/bank-packs/v8-1447h');
const wisaaBankDst=path.join(output,'assets/wisaa-bank/v8-1447h');
try{
 const bankEntries=(await fs.readdir(wisaaBankSrc,{withFileTypes:true})).filter(e=>e.isFile()&&/\.json$/i.test(e.name));
 if(bankEntries.length){
  await fs.mkdir(wisaaBankDst,{recursive:true});
  for(const entry of bankEntries)await fs.copyFile(path.join(wisaaBankSrc,entry.name),path.join(wisaaBankDst,entry.name));
 }
}catch(err){if(err?.code!=='ENOENT')throw err;}
const wisaaVisualsSrc=path.join(source,'wisaa/visual-assets');
const seoBrandDst=path.join(output,'assets/brand');
await fs.mkdir(seoBrandDst,{recursive:true});
for(const seoImg of ['nafes-share-v1.jpg','nafes-share-v7.jpg','nafes-icon-96.png']){
 await fs.copyFile(path.join(source,'seo',seoImg),path.join(seoBrandDst,seoImg));
}
const wisaaVisualsDsts=[path.join(output,'assets/wisaa-visuals'),path.join(output,'assets/assets/wisaa-visuals')];
try{
 const visualEntries=(await fs.readdir(wisaaVisualsSrc,{withFileTypes:true})).filter(e=>e.isFile()&&/\.(?:webp|png|svg|css|js|webmanifest)$/i.test(e.name));
 if(visualEntries.length){
  for(const dst of wisaaVisualsDsts){
   await fs.mkdir(dst,{recursive:true});
   for(const entry of visualEntries)await fs.copyFile(path.join(wisaaVisualsSrc,entry.name),path.join(dst,entry.name));
  }
 }
 const exam5aSrc=path.join(wisaaVisualsSrc,'exam-5a');
 const exam5aEntries=(await fs.readdir(exam5aSrc,{withFileTypes:true}).catch(()=>[])).filter(e=>e.isFile()&&/\.svg$/i.test(e.name));
 if(exam5aEntries.length){
  for(const dst of wisaaVisualsDsts){
   const sub=path.join(dst,'exam-5a');
   await fs.mkdir(sub,{recursive:true});
   for(const entry of exam5aEntries)await fs.copyFile(path.join(exam5aSrc,entry.name),path.join(sub,entry.name));
  }
 }
}catch(err){if(err?.code!=='ENOENT')throw err;}
export const WISAA_OFFLOADED_ASSETS=[
 // Pure-browser JS served standalone via /wisaa/*.js (wisaa-shell.js is pre-prefixed with CLIENT_MATH_INIT at build time)
 'wisaa-shell.js','wordlab-client.js','create-wizard.js','catalog-play.js',
 'wisaa-client.js','catalog-app.js','initiatives-client.js',
 'review-client.js','create-paper.js','builder-client.js',
 'blueprint-client.js','site-client.js','create-print.js','catalog-sheet.js',
 // Pure-browser CSS served standalone via /wisaa/*.css (none embedded inline in SSR <style> or print templates)
 'wisaa-ui.css','catalog.css','create-wizard.css','wordlab.css','site-pages.css',
 'wisaa-app.css','review.css','initiatives.css','create-print.css',
 'catalog-sheet.css','blueprint.css','site-landing.css',
];
const wisaaOffloadedSet=new Set(WISAA_OFFLOADED_ASSETS);
for(const dst of wisaaVisualsDsts)await fs.mkdir(dst,{recursive:true});
for(const assetName of WISAA_OFFLOADED_ASSETS){
 const rawBody=await fs.readFile(path.join(source,'wisaa',assetName),'utf8');
 const raw=assetName==='wisaa-shell.js'?(CLIENT_MATH_INIT+'\n'+rawBody):rawBody;
 const loader=assetName.toLowerCase().endsWith('.css')?'css':'js';
 const out=await transform(raw,{loader,minify:true,charset:'utf8',target:'es2022'});
 for(const dst of wisaaVisualsDsts)await fs.writeFile(path.join(dst,assetName),out.code,'utf8');
}
const plugins=[
 {name:'published-kernel-patch',setup(b){b.onResolve({filter:/worker-v46\.js$/},()=>({path:path.join(generated,'worker-v46.js')}));}},
 {name:'published-weekly-task-patch',setup(b){b.onResolve({filter:/weekly-report\.js$/},()=>({path:path.join(generated,'weekly-report.js')}));}},
 {name:'published-pdf-notification-patch',setup(b){b.onResolve({filter:/pdf-assets\.js$/},()=>({path:path.join(generated,'pdf-assets.js')}));}},
 {name:'published-content-review-patch',setup(b){b.onResolve({filter:/content-review\.js$/},()=>({path:path.join(generated,'content-review.js')}));}},
 {name:'raw-product-browser-assets',setup(b){b.onResolve({filter:/\?raw$/},args=>({
  path:args.path==='./school-report-filters.generated.js?raw'
   ?path.join(generated,'school-report-filters.js')
   :path.resolve(args.resolveDir,args.path.slice(0,-4)),
  namespace:'product-raw'
 }));b.onLoad({filter:/.*/,namespace:'product-raw'},async args=>{
  const norm=args.path.replace(/\\/g,'/');
  if(norm.includes('/cloudflare/published81/wisaa/')&&wisaaOffloadedSet.has(path.basename(norm))){
   return {contents:'',loader:'text'};
  }
  const raw=await fs.readFile(args.path,'utf8');
  const base=path.basename(norm);
  if(norm.includes('/cloudflare/published81/')&&/\.(?:js|css)$/i.test(norm)&&base!=='learning-followup.js'&&base!=='mobile-layout.css'&&base!=='school-plan.css'){
   const loader=norm.toLowerCase().endsWith('.css')?'css':'js';
   const out=await transform(raw,{loader,minify:true,charset:'utf8',target:'es2022'});
   return {contents:out.code,loader:'text'};
  }
  return {contents:raw,loader:'text'};
 });}},
];
const result=await build({entryPoints:[path.join(source,'public-entry.js')],outfile:path.join(output,'worker.js'),bundle:true,format:'esm',platform:'browser',target:'es2022',charset:'utf8',external:['cloudflare:workers'],loader:{'.jpg':'binary','.png':'binary'},plugins,minify:true,metafile:true});
const inputs=Object.keys(result.metafile.inputs);
if(inputs.some(file=>/private-review-(?:adapter|assets)|worker\/public81-review\.js/.test(file)))throw Error('Private Site adapter leaked into canonical draft');
if(!['public-entry.js','review-entry.js','seo/public-seo.js','worker-v46.js'].every(name=>inputs.some(file=>file.endsWith(name))))throw Error('Canonical public entry, SEO, or preserved kernel missing');
if(!inputs.some(file=>file.replace(/\\/g,'/').endsWith('.sites-runtime/public81-draft-build/content-review.js'))||inputs.some(file=>file.replace(/\\/g,'/').endsWith('modules/content-review.js')))throw Error('Patched content-review module missing or unpatched module leaked');
const config={name:'nafs-canonical-local-draft',main:'worker.js',compatibility_date:'2026-05-22',compatibility_flags:['nodejs_compat'],workers_dev:false,assets:{directory:'assets',binding:'ASSETS',run_worker_first:true},d1_databases:[{binding:'DB',database_name:'nafs-local-draft-only',database_id:'00000000-0000-4000-8000-000000000000'}],vars:{CLASSROOM_ORIGIN:'http://localhost:8787'}};
await fs.writeFile(path.join(output,'wrangler.local.json'),JSON.stringify(config,null,2));
const provenance={baselineVersion:81,baselineVersionId:'6a7faef4-e4f4-4a40-8ecb-bb709a1c9d7f',entry:'cloudflare/published81/review-entry.js',identity:'original-google-session-kernel',privateSiteAdapterIncluded:false,databaseNamespace:'original-classroom-schema; no production binding attached',staticSource,patch:patch.manifest,independentPatch:independentPatch.manifest,serverReliabilityPatch:serverReliabilityPatch.manifest,weeklyPatch:weeklyPatch.manifest,pdfPatch:pdfPatch.manifest,easyPatch:easyPatch.manifest,teacherControlsPatch:teacherControlsPatch.manifest,originalModulesPreserved:manifest.length,publicDeployment:false,productionMigrationsApplied:false,localRuntimeCompatibility:'2026-05-22',publishedCompatibility:'2026-10-27',remainingAcceptance:['production schema migration review','live Google account and role acceptance','full student journey and protected download acceptance','360/390 browser and physical phone acceptance','visual print and curriculum review']};
provenance.teacherWritePatch=teacherWritePatch.manifest;
provenance.contentReviewWritePatch=contentReviewPatch.manifest;
provenance.entry='cloudflare/published81/public-entry.js';
await fs.writeFile(path.join(output,'build-provenance.json'),JSON.stringify(provenance,null,2));
await fs.writeFile(path.join(output,'module-inputs.json'),JSON.stringify(inputs,null,2));
await fs.copyFile(path.join(output,'worker.js'),path.join(generated,'canonical-worker.js'));
console.log(JSON.stringify({built:true,baseline:81,localOnly:true,publicDeployment:false,originalGoogleAuth:true,privateSiteAdapterIncluded:false,originalModulesPreserved:manifest.length,output}));
