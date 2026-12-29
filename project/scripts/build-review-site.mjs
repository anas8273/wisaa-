// Owner-private Sites wrapper over the canonical public81 build. No production binding or publication.
import fs from 'node:fs/promises';
import path from 'node:path';
import {build,transform} from 'esbuild';
import {REVIEW_ASSET_ROOT} from '../cloudflare/published81/private-review-assets.js';
import {generateReview81Schema} from './generate-review81-schema.mjs';
import {copyVerifiedAssets} from './copy-verified-assets.mjs';
const root=path.resolve(import.meta.dirname,'..');process.chdir(root);
await fs.rm(path.join(root,'dist'),{recursive:true,force:true,maxRetries:5,retryDelay:150});
// Reuse the canonical hash-verified snapshot preparation and guarded patches.
if(!process.argv.includes('--static-snapshot'))process.argv.push('--static-snapshot','static-snapshot');
const {WISAA_OFFLOADED_ASSETS,verifiedCatalogues}=await import('./build-public81-draft.mjs');
const wisaaOffloadedSet=new Set(WISAA_OFFLOADED_ASSETS);
await generateReview81Schema();
const draft=path.join(root,'dist/public-draft'),generated=path.join(root,'.sites-runtime/public81-draft-build');
// Retain the matching canonical worker for isolated regression checks; it is
// not packaged into the hosted private deployment.
await fs.copyFile(path.join(draft,'worker.js'),path.join(generated,'canonical-worker.js'));
const provenance=JSON.parse(await fs.readFile(path.join(draft,'build-provenance.json'),'utf8'));
await fs.mkdir(path.join(root,'dist/server'),{recursive:true});
await fs.mkdir(path.join(root,'dist/client',REVIEW_ASSET_ROOT.slice(1)),{recursive:true});
const packagedAssets=await copyVerifiedAssets(path.join(draft,'assets'),path.join(root,'dist/client',REVIEW_ASSET_ROOT.slice(1)));
for(const sub of ['wisaa-visuals','assets/wisaa-visuals']){
 for(const assetName of WISAA_OFFLOADED_ASSETS){
  await fs.access(path.join(root,'dist/client',REVIEW_ASSET_ROOT.slice(1),sub,assetName));
 }
}
provenance.packagedAssets=packagedAssets;
const plugins=[verifiedCatalogues,
 {name:'published-kernel-patch',setup(b){b.onResolve({filter:/worker-v46\.js$/},()=>({path:path.join(generated,'worker-v46.js')}));}},
 {name:'published-weekly-task-patch',setup(b){b.onResolve({filter:/weekly-report\.js$/},()=>({path:path.join(generated,'weekly-report.js')}));}},
 {name:'published-pdf-notification-patch',setup(b){b.onResolve({filter:/pdf-assets\.js$/},()=>({path:path.join(generated,'pdf-assets.js')}));}},
 {name:'published-content-review-patch',setup(b){b.onResolve({filter:/content-review\.js$/},()=>({path:path.join(generated,'content-review.js')}));}},
 {name:'raw-review-browser-assets',setup(b){b.onResolve({filter:/\?raw$/},args=>({
  path:args.path==='./school-report-filters.generated.js?raw'
   ?path.join(generated,'school-report-filters.js')
   :path.resolve(args.resolveDir,args.path.slice(0,-4)),
  namespace:'review-raw'
 }));b.onLoad({filter:/.*/,namespace:'review-raw'},async args=>{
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
const result=await build({entryPoints:[path.join(root,'worker/public81-review.js')],outfile:path.join(root,'dist/server/index.js'),bundle:true,format:'esm',platform:'browser',target:'es2022',charset:'utf8',external:['cloudflare:workers'],plugins,minify:true,metafile:true});
if(!Object.keys(result.metafile.inputs).some(v=>v.endsWith('private-review-adapter.js')))throw Error('Native Sites identity adapter missing');
if(!Object.keys(result.metafile.inputs).some(v=>v.replace(/\\/g,'/').endsWith('.sites-runtime/public81-draft-build/content-review.js'))||Object.keys(result.metafile.inputs).some(v=>v.replace(/\\/g,'/').endsWith('modules/content-review.js')))throw Error('Patched content-review module missing or unpatched module leaked');
const config={name:'nafes-private-lab-1108',main:'index.js',compatibility_date:'2026-05-22',compatibility_flags:['nodejs_compat'],assets:{directory:'../client',binding:'ASSETS',run_worker_first:true},d1_databases:[{binding:'DB',database_name:'site-creator-d1',database_id:'00000000-0000-4000-8000-000000000000',migrations_dir:'../../drizzle'}],observability:{enabled:true},vars:{NAFS_REVIEW81_PRIVATE:'1'}};
await fs.writeFile(path.join(root,'dist/server/wrangler.json'),JSON.stringify(config,null,2)+'\n');
await fs.writeFile(path.join(root,'docs/review-build-provenance.json'),JSON.stringify({...provenance,privateIdentity:'native Sites gateway only; staging adapter',originalGoogleAuthPreservedInCanonical:true,privateSiteAdapterIncluded:true,assetNamespace:REVIEW_ASSET_ROOT,databaseNamespace:'review81_',requiredHostedEnvironment:{NAFS_REVIEW81_PRIVATE:'1'},hostedEnvironmentMustBeVerifiedViaSites:true,publicDeployment:false,productionBindings:false,syntheticHostedSessions:false},null,2)+'\n');
await fs.rm(draft,{recursive:true,force:true});
console.log(JSON.stringify({built:true,baseline:81,ownerPrivateReview:true,nativeSitesIdentity:true,originalModulesPreserved:provenance.originalModulesPreserved,publicDeployment:false,packagedAssets}));
