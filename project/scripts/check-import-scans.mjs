// Offline synthetic tests. OCR and canvas are hand-written test doubles.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {deflateSync,crc32} from 'node:zlib';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const base=resolve(process.argv[2]||resolve(import.meta.dirname,'..'),'cloudflare/published81/wisaa');
const path=base+'/reference-import.mjs';
const m=await import(path);
let network=0;
globalThis.fetch=async()=>{network++;throw Error('offline')};
const tests=[];
async function check(name,fn){try{await fn();tests.push({name,ok:true})}catch(e){tests.push({name,ok:false,reason:e.message.slice(0,125)})}}
function png(n){
  function num(x){const b=Buffer.alloc(4);b.writeUInt32BE(x);return b;}
  function chunk(type,data){const body=Buffer.concat([Buffer.from(type),data]);return Buffer.concat([num(data.length),body,num(crc32(body))]);}
  const bytes=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([num(1),num(1),Buffer.from([8,2,0,0,0])])),chunk('IDAT',deflateSync(Buffer.from([0,n,120,250]))),chunk('IEND',Buffer.alloc(0))]);
  return new File([bytes],'private'+n+'.png',{type:'image/png'});
}
const files=[png(2),png(1)];
const q=(i,stem='ما نتيجة الجمع؟')=>[i+'. '+stem+' (٢ درجة)','أ) أربعة','ب) خمسة','ج) ستة','د) سبعة'].join('\n');
const expected={questions:2,points:4};
const rows=[q(1),q(2,'كم عدد الزوايا؟')],text=rows.join('\n\n');
const noIssues=out=>assert.deepEqual(out.issues,[]);
const fig=i=>({id:'f'+i,src:'data:image/png;base64,'+i,questionIndex:1,alt:'رسم تعليمي',verified:true,provenance:{sourceName:'private.png',page:1}});
const scan={text,source:{coverage:'whole_pdf_text',type:'pdf',totalPages:2,selectedPages:{from:1,to:2},pageSpans:rows.map((s,i)=>({page:i+1,ocr:true,extractedChars:s.length,start:text.indexOf(s),end:text.indexOf(s)+s.length})),coverageReport:{requiresReview:true,ocrPages:[1,2],imagePages:[1,2]}}};
await check('Reviewed full scanned PDF',()=>noIssues(m.inspectLiteralPaper(scan,expected,{reviewed:true})));
await check('Unreviewed scanned PDF blocked',()=>assert.equal(m.inspectLiteralPaper(scan,expected).items.length,0));
await check('Two images cannot overwrite each other silently',()=>assert.equal(m.inspectLiteralPaper({text,source:{}},expected,{boundFigures:[fig(1),fig(2)]}).items.length,0));
await check('Verified figure retained without private source name',()=>{
 const out=m.inspectLiteralPaper({text,source:{}},expected,{boundFigures:[fig(1)]});
 assert.equal(out.items[0].media.src,fig(1).src);assert.ok(!JSON.stringify(out.items).includes('private.png'));
});
const read=async (pages=rows,controller=null)=>{
 const ref=await m.openReferenceFiles(files),seen=[],canvases=[];let terminated=0;
 try{
 const result=await m.readReferenceImages(ref,{
  signal:controller?.signal,
  canvas:async asset=>{const c={width:9,height:9,src:asset.sha256};canvases.push(c);return c},
  ocrFactory:async()=>({
   terminate:async()=>{terminated++},
   recognize:async (c,meta)=>{seen.push(meta.page);assert.equal(c.src,ref.assets[meta.page-1].sha256);controller?.abort();return {text:pages[meta.page-1],confidence:meta.page===1?91:68,lowConfidence:meta.page===2,page:meta.page}}})
 });
 assert.deepEqual(seen,[1,2]);return result;
 }finally{assert.equal(terminated,1);assert.ok(canvases.every(c=>c.width===1&&c.height===1))}
};
await check('Read all images in picker order, provenance, no auto-key',async()=>{
 const r=await read();assert.equal(r.text,text);assert.deepEqual(r.source.coverageReport.lowConfidencePages,[2]);
 assert.deepEqual(r.assets.map(a=>a.provenance.page),[1,2]);
 const reversed=await m.openReferenceFiles([...files].reverse());assert.notEqual(r.source.sha256,reversed.source.sha256);
 const out=m.inspectLiteralPaper(r,expected,{reviewed:true});noIssues(out);assert.deepEqual(out.items.map(q=>q.anchor.page),[1,2]);assert.ok(out.items.every(q=>q.answerKey===''&&q.needsKeyReview));
 assert.equal(m.inspectLiteralPaper(r,expected).items.length,0);
});
await check('Missing second image text blocks entire transfer',async()=>await assert.rejects(read([rows[0],'']),e=>e.code==='reference_missing_pages'&&e.page===2));
await check('Cancel after OCR page 1',async()=>await assert.rejects(read(rows,new AbortController()),e=>e.code==='reference_cancelled'));
await check('Mixed files blocked rather than dropping the second',async()=>await assert.rejects(m.openReferenceFiles([files[0],new File(['example'],'demo.txt')]),e=>e.code==='reference_mixed_batch'));
await check('Duplicate photo blocked',async()=>await assert.rejects(m.openReferenceFiles([files[0],files[0]]),e=>e.code==='reference_duplicate_page'));
await check('Missing visual reference is not excused by review',async()=>{
 const r=await read([q(1,'وفق الشكل التالي، ما البعد؟'),rows[1]]);
 assert.equal(m.inspectLiteralPaper(r,expected,{reviewed:true}).items.length,0);
 const out=m.inspectLiteralPaper(r,expected,{reviewed:true,boundFigures:[fig(1)]});noIssues(out);assert.equal(out.items[0].media.src,fig(1).src);
});
await check('Cropped or incomplete coverage stays blocked',()=>{
 for (const coverage of ['ocr_image','image_only','selected_pdf_pages'])assert.equal(m.inspectLiteralPaper({...scan,source:{...scan.source,coverage}},expected,{reviewed:true}).items.length,0);
});
await check('Unseen PDF pages cannot be approved',()=>assert.equal(m.inspectLiteralPaper({...scan,source:{...scan.source,pageSpans:scan.source.pageSpans.slice(0,1)}},expected,{reviewed:true}).items.length,0));
await check('Private text cannot be approved',async()=>{
 const r=await read([q(1,'اسم الطالب: مثال تجريبي'),rows[1]]);
 assert.ok(m.inspectLiteralPaper(r,expected,{reviewed:true}).issues.some(f=>f.code==='reference_private_data'));
});
await check('Two distinct PNGs survive real literalPaperTransfer and commitParsedItems',async()=>{
 const vm=await import('node:vm'),wizard=await readFile(base+'/create-wizard.js','utf8'),plan=await import(base+'/question-plan.mjs');
 const S={documentId:'active',items:[],checks:{old:true},print:{total:20},totalExplicit:true};
 const context={S,structuredClone,draftOwner:'teacher',captureDraftState:()=>({}),draftOperationCurrent:()=>true,onContentMutated(){},touch(){},rerender(){},defaultTitle:()=>'اختبار',copyQuestionData:plan.copyQuestionRecord,P:null,round2:x=>x};
 const extract=(a,b)=>wizard.slice(wizard.indexOf('function '+a+'('),wizard.indexOf('function '+b+'('));
 const callback=vm.runInNewContext(extract('literalPaperTransfer','curriculumReferenceCard')+extract('ensureOptionIdentity','distributeHalfStepPoints')+extract('hasAuthoredPoints','viewQuestions')+'literalPaperTransfer',context);
 const transfer=callback({isConnected:true},'active','teacher');
 const boundFigures=await Promise.all(files.map(async(file,i)=>({...fig(i+1),questionIndex:i+1,src:'data:image/png;base64,'+Buffer.from(await file.arrayBuffer()).toString('base64'),provenance:{sourceName:'private.png',page:i+1,extractionReviewed:true}})));
 const payload={...m.inspectLiteralPaper(scan,expected,{reviewed:true,boundFigures}),current:()=>true,sourceType:'pdf',edited:false};
 await transfer(payload);
 assert.equal(S.items.length,2);assert.equal(S.print.total,4);
 S.items.forEach((q,i)=>{assert.equal(q.media.src,boundFigures[i].src);assert.equal(q.media.provenance.page,i+1);assert.equal(q.sourceReference.selectedPageNumbers[0],i+1);assert.equal(q.answerKey,'');assert.equal(q.needsKeyReview,true)});
});
const failed=tests.filter(t=>!t.ok).length;
console.log(JSON.stringify({source:createHash('sha256').update(await readFile(path)).digest('hex'),scope:'synthetic PNG files, mock OCR and canvas, PDF spans and figure bindings, no browser or real Forms',network,passed:tests.length-failed,failed,tests},null,2));
if(failed||network)process.exitCode=1;
