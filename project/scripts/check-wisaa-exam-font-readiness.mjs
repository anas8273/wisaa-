import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fetchExamPrintAssets,examPrintFontStatus} from '../cloudflare/published81/wisaa/exam-print-assets.mjs';
import {normalizeSaudiPrintOpts,validateExamFontAsset} from '../cloudflare/published81/wisaa/docx-export.mjs';
const root=path.resolve(import.meta.dirname,'..'),out=path.resolve(process.argv[2]||path.join(root,'../evidence/exam-font-readiness.json'));
const request=new Request('https://font-check.test/api/wisaa/content/print-fonts'),calls=[];
const binding={fetch:async req=>{const url=new URL(req.url);assert.equal(url.origin,'https://font-check.test');calls.push(url.pathname);try{return new Response(await fs.readFile(path.join(root,'dist/public-draft/assets',url.pathname)));}catch(error){if(error.code==='ENOENT')return new Response('missing',{status:404});throw error;}}};
const checks=[];
assert.equal(normalizeSaudiPrintOpts({}).font,'majalla');checks.push({name:'Default is the requested Sakkal family',passed:true});
const status=await examPrintFontStatus(request,{ASSETS:binding});
assert.equal(status.defaultFont,'majalla');const sakkalAvailable=status.fonts.find(f=>f.key==='majalla').available;
assert.equal(status.portableDefault,sakkalAvailable?'majalla':'naskh');
assert.equal(status.fonts.find(f=>f.key==='naskh').portable,true);assert.equal(status.fonts.find(f=>f.key==='sans').portable,true);
checks.push({name:'Readiness reports actual Sakkal availability and verifies shipped alternatives',passed:true,sakkalAvailable});
if(sakkalAvailable){const assets=await fetchExamPrintAssets({},request,{ASSETS:binding});assert.ok(assets.fontAssets['Sakkal Majalla']);}
else await assert.rejects(fetchExamPrintAssets({},request,{ASSETS:binding}),e=>e.code==='missing_exam_font');
checks.push({name:'Default export uses actual Sakkal assets or fails explicitly without substitution',passed:true});
const explicit=await fetchExamPrintAssets({font:'naskh'},request,{ASSETS:binding});assert.ok(explicit.fontAssets['Noto Naskh Arabic']);assert.equal(explicit.requireEmbeddedFonts,true);
checks.push({name:'Explicit alternative remains usable with actual embedded assets',passed:true});
// Simulate Worker cancellation. A missing licence ends request A before
// its parallel Latin font loads finish. Request B must own its subrequests.
let first=true, finish;
const cancelled=new Promise(resolve=>{finish=resolve;});
const interrupted={fetch:req=>first?(req.url.endsWith('license.json')?Promise.resolve(new Response('missing',{status:404})):cancelled):binding.fetch(req)};
await assert.rejects(fetchExamPrintAssets({font:'majalla'},request,{ASSETS:interrupted}),e=>e.code==='missing_exam_font');
first=false;
let timer;
try {
  const retry=await Promise.race([
    fetchExamPrintAssets({font:'naskh'},request,{ASSETS:interrupted}),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Word retry reused cancelled I/O')),3000);}),
  ]);
  for (const font of ['Noto Naskh Arabic','Noto Sans']) for (const weight of ['regular','bold']) assert.ok(retry.fontAssets[font][weight].byteLength>1000);
} finally {clearTimeout(timer);finish(new Response('cancelled',{status:503}));}
checks.push({name:'Changing to Naskh after a missing licence completes independently of cancelled font requests',passed:true});
const falseGrant={fetch:async req=>String(req.url).endsWith('sakkal-majalla-license.json')?Response.json({family:'Sakkal Majalla',webEmbedding:true,documentEmbedding:true,regularSha256:'a'.repeat(64),boldSha256:'b'.repeat(64)}):new Response(new Uint8Array(256))};
await assert.rejects(fetchExamPrintAssets({font:'majalla'},request,{ASSETS:falseGrant}),e=>e.code==='missing_exam_font');
assert.throws(()=>validateExamFontAsset(new Uint8Array(64),'Sakkal Majalla','regular'));
checks.push({name:'An unverified manifest or invalid font bytes cannot establish readiness',passed:true});
await fs.mkdir(path.dirname(out),{recursive:true});const result={checkedOn:'2026-12-26',passed:true,checks,status,limits:sakkalAvailable?['Native Word appearance requires a visual check in Word.']:['The licensed Sakkal binaries were not available. Successful actual Sakkal embedding and native Word appearance remain pending those assets.']};await fs.writeFile(out,JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
