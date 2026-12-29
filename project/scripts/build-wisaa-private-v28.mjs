import {shareKernelCatalog} from './share-kernel-catalog.mjs';
import {compactFeedback} from './feedback-build.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {build,transform} from 'esbuild';
import {REVIEW_STATIC_ASSETS,GATED_REVIEW_STATIC_ASSETS} from '../cloudflare/published81/wisaa/review-static-assets.mjs';
import assert from 'node:assert/strict';
const root=path.resolve(import.meta.dirname,'..');
const source=path.join(root,'cloudflare/published81');
const generated=path.join(root,'.sites-runtime/public81-draft-build');
const dist=path.join(root,'dist/server');
const bytes=async file=>await fs.readFile(file);
const digest=b=>createHash('sha256').update(b).digest('hex');
const canonical=await bytes(path.join(generated,'canonical-worker.js'));
assert.equal(digest(canonical),digest(await bytes(path.join(root,'dist/public-draft/worker.js'))));
const manifest=JSON.parse(await fs.readFile(path.join(source,'module-manifest.json'),'utf8'));
for(const row of manifest) assert.equal(digest(await bytes(path.join(source,'modules',row.name))),row.sha256);

export const WISAA_OFFLOADED_ASSETS=[
 // Pure-browser JS served standalone via /wisaa/*.js (wisaa-shell.js is pre-prefixed with CLIENT_MATH_INIT at build time)
 'wisaa-shell.js','wordlab-client.js','create-wizard.js','catalog-play.js',
 'wisaa-client.js','catalog-app.js','initiatives-client.js',
 'review-client.js','create-paper.js','builder-client.js',
 'blueprint-client.js','site-client.js','create-print.js','catalog-sheet.js','question-plan.mjs','reference-import.mjs','reference-ocr.mjs','reference-media.mjs','google-draft.mjs','zip.mjs',
 // Pure-browser CSS served standalone via /wisaa/*.css (none embedded inline in SSR <style> or print templates)
 'wisaa-ui.css','catalog.css','create-wizard.css','wordlab.css','site-pages.css',
 'wisaa-app.css','review.css','initiatives.css','create-print.css',
 'catalog-sheet.css','blueprint.css','site-landing.css',
];
const wisaaOffloadedSet=new Set(WISAA_OFFLOADED_ASSETS);
const reviewOffloadedSet=new Set([...Object.values(REVIEW_STATIC_ASSETS),...Object.values(GATED_REVIEW_STATIC_ASSETS)]);
const plugins=[shareKernelCatalog(source,generated),compactFeedback(source),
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
  if((path.dirname(args.path)===source||path.dirname(args.path)===generated)&&reviewOffloadedSet.has(path.basename(norm))){
   return {contents:'',loader:'text'};
  }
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
const result=await build({absWorkingDir:root,entryPoints:[path.join(root,'worker/forms-private-v28.js')],outfile:path.join(dist,'index.js'),bundle:true,format:'esm',platform:'browser',target:'es2022',charset:'utf8',external:['cloudflare:workers'],loader:{'.jpg':'binary','.png':'binary'},plugins,minify:true,metafile:true});
const inputs=Object.keys(result.metafile.inputs);
for(const name of ['worker/public81-review.js','private-review-adapter.js','review-entry.js','.sites-runtime/public81-draft-build/worker-v46.js','forms-relay28.mjs'])assert(inputs.some(x=>x.endsWith(name)),name);
const code=await bytes(path.join(dist,'index.js'));
const gzip=gzipSync(code,{level:9}).length;
const config={name:'wisaa-v28-private-adapter',main:'index.js',compatibility_date:'2026-05-22',compatibility_flags:['nodejs_compat'],workers_dev:false,preview_urls:false,assets:{directory:'../client',binding:'ASSETS',run_worker_first:true},d1_databases:[{binding:'DB',database_name:'wisaa-private-review',migrations_dir:'../../drizzle'}],vars:{NAFS_REVIEW81_PRIVATE:'1'}};
const provenance={private:true,requiresNativeSitesGateway:true,productionBindings:false,publicDeployment:false,entry:'worker/forms-private-v28.js',canonicalSha:digest(canonical),privateSha:digest(code),bytes:code.length,gzipBytes:gzip,belowThreeMiB:gzip<3*1024*1024,belowThreeMillion:gzip<3000000,frozen:manifest.length,inputs:inputs.length};
await fs.writeFile(path.join(dist,'wrangler.json'),JSON.stringify(config,null,2));
await fs.writeFile(path.join(dist,'manifest.json'),JSON.stringify(provenance,null,2));
console.log(provenance);

const client=path.join(root,'dist','client','__review81_static__');
// Clear the private client output first so incremental builds cannot retain stale
// files or hit ERR_FS_CP_EINVAL when build asset directories share hard-linked inodes.
await fs.rm(client,{recursive:true,force:true,maxRetries:5,retryDelay:150});
await fs.mkdir(client,{recursive:true});
// The old expansion JSON files expose pre-correction practice answers.
// Keep the original inputs outside the private client.
const assets=path.join(root,'dist','public-draft','assets');
await fs.cp(assets,client,{recursive:true,filter:file=>file!==path.join(assets,'question-expansion')});
console.log('Private review assets ready');
const tool='Wisaa-Teacher.pyz';
let pkg;
try {pkg=await bytes(path.join(root,'tools/wisaa-forms',tool))}catch(e){
 if(e.code!=='ENOENT')throw e;
 pkg=await bytes(path.join(root,'worker/private',tool));
}
assert.equal(digest(pkg),'cb329265801c4c995a87bb623f49f97ae34d57d6500e2898b6f21569a282c45d');
await fs.mkdir(path.join(client,'downloads'),{recursive:true});
await fs.writeFile(path.join(client,'downloads',tool),pkg);
await fs.rm(path.join(client,'welcome'),{recursive:true,force:true});
await fs.cp(path.join(root,'worker/welcome'),path.join(client,'welcome'),{recursive:true});

// Metadata only. Never place local editorial decisions or backup files here.
await fs.copyFile(path.join(root,'worker/private/review-center.html'),path.join(client,'downloads/review-center.bin'));
// Private QA receipt. The Worker digest describes this build; the live check
// recomputes asset hashes independently and does not claim runtime self-hashing.
const files={};
for(const n of ['create-wizard.js','create-wizard.css','wisaa-forms-ui.js','google-draft.mjs','wisaa-archive.js','wisaa-shell.js','wisaa-sw.js','wisaa-author.js','wisaa-client.js']){
 files[n]=digest(await bytes(path.join(client,'wisaa-visuals',n)));
}
await fs.writeFile(path.join(client,'private-proof.json'),JSON.stringify({release:'20261229e',files,canonicalSha:digest(canonical),privateSha:digest(code)}));
