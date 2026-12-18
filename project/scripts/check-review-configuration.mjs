import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {isSharedReviewAssetPath,sharedReviewAssetResponse} from '../cloudflare/published81/private-review-assets.js';

const output=path.resolve(process.argv[2]||'.sites-runtime/review-configuration.json');
const built=await build({stdin:{contents:`import {privateReviewFetch} from './cloudflare/published81/private-review-adapter.js';const actual={fetch(){throw Error('must_not_reach_product')}};export default{fetch(r,e,c){return privateReviewFetch(r,e,c,actual)}};`,resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'browser',external:['cloudflare:workers']});
const checks=[];
for(const route of ['/api/report.svg','/review-context','/classroom','/classroom.html','/questions.json','/easy-client.js','/api/review/pdf','/fonts/a.woff2/more','/__review81_static__/icon.svg'])assert.equal(isSharedReviewAssetPath(route),false,route);
let assetReads=0;
const fallbackAssets={ASSETS:{async fetch(){assetReads++;return new Response('<html>page fallback</html>',{headers:{'Content-Type':'text/html'}});}}};
assert.equal(await sharedReviewAssetResponse(new Request('https://config.test/brand/missing.svg'),fallbackAssets),null);
assert.equal(await sharedReviewAssetResponse(new Request('https://config.test/brand/nafs.svg',{method:'POST'}),fallbackAssets),null);
assert.equal(assetReads,1);
checks.push('Shared asset shortcut excludes HTML, JSON, scripts, APIs, PDF and non-read requests; hosting HTML fallback cannot escape the account-aware route');
for(const scenario of [
 {name:'missing enable flag',d1Databases:{DB:'configuration-only-test'},bindings:{}},
 {name:'missing DB binding',d1Databases:{},bindings:{NAFS_REVIEW81_PRIVATE:'1'}},
]){
 const mf=new Miniflare({cf:false,telemetry:{enabled:false},modules:true,script:built.outputFiles[0].text,compatibilityDate:'2026-05-22',d1Databases:scenario.d1Databases,bindings:scenario.bindings});
 try{
  const anonymous=await mf.dispatchFetch('https://config.test/');
  assert.equal(anonymous.status,401);
  const response=await mf.dispatchFetch('https://config.test/',{headers:{'oai-authenticated-user-id':'local-config-check','oai-authenticated-user-email':'configuration@example.test'}});
  assert.equal(response.status,503);assert.equal(response.headers.get('Retry-After'),'60');
  assert.equal(response.headers.get('Cache-Control'),'private, no-store');
  const value=await response.json();assert.equal(value.error,'private_review_unavailable');assert(value.message);
  assert(!JSON.stringify(value).includes('configuration@example.test'));
  checks.push(scenario.name+': fail closed with retry guidance before product/database use; anonymous identity rejected');
 }finally{await mf.dispose();}
}
await mkdir(path.dirname(output),{recursive:true});
await writeFile(output,JSON.stringify({passed:true,checks,limits:['Hosted runtime values must separately be verified with native Sites environment tools.']},null,2)+'\n');
console.log(JSON.stringify({passed:true,checks:checks.length,output}));
