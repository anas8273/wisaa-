#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fetchExamPrintAssets} from '../cloudflare/published81/wisaa/exam-print-assets.mjs';
import {buildExamSheetDocx,normalizeSaudiPrintOpts,extractDocxXmlEntries} from '../cloudflare/published81/wisaa/docx-export.mjs';

const root=path.resolve(import.meta.dirname,'..');
const output=path.resolve(process.argv[2]||path.join(root,'../evidence/implementation-v14/print-assets'));
const request=new Request('https://local.example/api/wisaa/create/sheet.docx');
const calls=[];
const binding={fetch:async req=>{
  const u=new URL(req.url);assert.equal(u.origin,'https://local.example');calls.push(u.pathname);
  const bytes=await fs.readFile(path.join(root,'dist/public-draft/assets',u.pathname));
  return new Response(bytes);
}};
const checks=[];
async function check(name,run){try{await run();checks.push({name,status:'pass'});console.log('PASS '+name);}catch(error){checks.push({name,status:'fail',error:String(error.stack||error)});console.error('FAIL '+name+': '+error.message);}}

await check('Application assets produce an embedded-font Word file with the original Yamal image',async()=>{
  const opts=normalizeSaudiPrintOpts({header:'saudi',headerLayout:'yamal',font:'sans',total:2,scoreTableMode:'none'});
  const assets=await fetchExamPrintAssets(opts,request,{ASSETS:binding});
  assert.equal(assets.requireEmbeddedFonts,true);
  assert.deepEqual(Object.keys(assets.fontAssets).sort(),['Noto Sans','Noto Sans Arabic']);
  assert.ok(assets.yamalMarkBytes.length>1000);
  const bytes=buildExamSheetDocx({title:'اختبار الخط والترويسة',forms:[{label:'أ',questions:[{id:'q1',type:'mcq',stem:'ما العدد الصحيح؟',options:['One','Two'],answerKey:'Two',correctIndex:1,points:2}]}],opts,...assets});
  const entries=extractDocxXmlEntries(bytes);
  assert.match(entries['word/fontTable.xml'],/Noto Sans Arabic/);
  assert.match(entries['word/fontTable.xml'],/Noto Sans/);
  assert.equal(Object.keys(entries).filter(k=>k.endsWith('.odttf')).length,4);
  assert.ok(Object.keys(entries).some(k=>k.startsWith('word/media/')));
  assert.match(entries['word/document.xml'],/yamal/i);
});

await check('Each font family is resolved from fixed paths and cached by static binding',async()=>{
  const before=calls.length;
  await fetchExamPrintAssets({font:'sans',headerLayout:'yamal_alt'},request,{ASSETS:binding});
  assert.equal(calls.length,before);
  const naskh=await fetchExamPrintAssets({font:'naskh',headerLayout:'school'},request,{ASSETS:binding});
  assert.deepEqual(Object.keys(naskh.fontAssets).sort(),['Noto Naskh Arabic','Noto Sans']);
  assert.equal(calls.length,before+2);
  const untouched=calls.length;
  assert.deepEqual(await fetchExamPrintAssets({font:'https://outside.invalid/a.ttf',headerLayout:'school',fontAssets:{bad:'request data'}},request,{ASSETS:binding}),{});
  assert.equal(calls.length,untouched);
});

await check('Unavailable assets fail clearly and do not poison a later retry',async()=>{
  let ready=false;
  const retry={fetch:async req=>ready?binding.fetch(req):new Response('missing',{status:404})};
  await assert.rejects(fetchExamPrintAssets({headerLayout:'yamal',font:'naskh'},request,{ASSETS:retry}),e=>e.code==='print_asset_unavailable');
  ready=true;
  assert.ok((await fetchExamPrintAssets({headerLayout:'yamal',font:'naskh'},request,{ASSETS:retry})).yamalMarkBytes.length>1000);
  await assert.rejects(fetchExamPrintAssets({font:'sans'},request,{}),e=>e.code==='print_asset_unavailable');
});

await fs.mkdir(output,{recursive:true});
const receipt={scope:'Built static assets → trusted resolver → Word package; no browser or native Word claim',checks,summary:{passed:checks.filter(c=>c.status==='pass').length,failed:checks.filter(c=>c.status==='fail').length},staticRequests:[...new Set(calls)]};
await fs.writeFile(path.join(output,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');
console.log(JSON.stringify(receipt.summary));
if(receipt.summary.failed)process.exitCode=1;
