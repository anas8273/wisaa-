// Focused boundary, provenance and cancellation checks. PDF/canvas/worker adapters
// are deliberate fixtures; this suite does not claim a real-browser OCR pass.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {buildZip} from '../cloudflare/published81/wisaa/zip.mjs';
import {openReferenceFile,extractPdfRange,validateReferenceSelection} from '../cloudflare/published81/wisaa/reference-import.mjs';
import {REFERENCE_MEDIA_LIMITS,imageAssetFromBytes,resolveDocxImageTarget,extractDocxImages,validateCrop,capturePdfPage,referenceCropAnchor,referenceImageCanvas,prepareReferenceAttachment} from '../cloudflare/published81/wisaa/reference-media.mjs';
import {REFERENCE_OCR_ASSETS,REFERENCE_OCR_LIMITS,createReferenceOcr,ocrResult,normalizeOcrLanguage} from '../cloudflare/published81/wisaa/reference-ocr.mjs';

const project=path.resolve(import.meta.dirname,'..');
const evidence=path.resolve(project,'../../phase1-implementation-evidence/reference-media');
await fs.mkdir(evidence,{recursive:true});
await fs.access(path.join(project,'dist/public-draft/worker.js'));
const checks=[];
const check=async(name,run)=>{try{await run();checks.push({name,ok:true});console.log('PASS '+name);}catch(error){checks.push({name,ok:false,error:String(error.stack||error).slice(0,5000)});console.error('FAIL '+name+': '+error.message);}};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const textBytes=text=>new TextEncoder().encode(text);
const png=new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5z0AAAAASUVORK5CYII=','base64'));
const source={name:'مرجع المعلم.docx',type:'docx',sha256:'a'.repeat(64)};
const file=(name,data)=>{const bytes=typeof data==='string'?textBytes(data):new Uint8Array(data);return {name,size:bytes.length,arrayBuffer:async()=>bytes.slice().buffer};};
const xmlParser=xml=>{
  const r=spawnSync('python',['-c',`import sys,json,xml.etree.ElementTree as E
try:
 root=E.fromstring(sys.stdin.read())
 def out(n):return {'tag':n.tag,'attrs':n.attrib,'text':n.text or '', 'tail':n.tail or '', 'children':[out(x) for x in n]}
 print(json.dumps(out(root),ensure_ascii=False))
except Exception: print('{}')`],{input:xml,encoding:'utf8'});
  assert.equal(r.status,0);const raw=JSON.parse(r.stdout);
  if(!raw.tag)return {getElementsByTagName:()=>[{}]};
  function node(v,parent){
    const m=/^(?:\{([^}]+)\})?(.*)$/.exec(v.tag),n={namespaceURI:m[1]||'',localName:m[2],parentNode:parent,childNodes:[]};
    n.getAttribute=key=>v.attrs?.[key]||'';n.getAttributeNS=(ns,key)=>v.attrs?.['{'+ns+'}'+key]||'';
    if(v.text)n.childNodes.push({namespaceURI:'',localName:'#text',childNodes:[],textContent:v.text,parentNode:n});
    for(const c of v.children){n.childNodes.push(node(c,n));if(c.tail)n.childNodes.push({namespaceURI:'',localName:'#text',childNodes:[],textContent:c.tail,parentNode:n});}
    Object.defineProperty(n,'textContent',{get:()=>n.childNodes.map(c=>c.textContent).join('')});
    n.getElementsByTagNameNS=(ns,name)=>{const found=[];const visit=p=>{for(const c of p.childNodes){if(c.namespaceURI===ns&&c.localName===name)found.push(c);visit(c);}};visit(n);return found;};return n;
  }
  const root=node(raw,null);return {getElementsByTagName:()=>[],getElementsByTagNameNS:(ns,name)=>[...(root.namespaceURI===ns&&root.localName===name?[root]:[]),...root.getElementsByTagNameNS(ns,name)]};
};
const doc=(body)=>'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>'+body+'</w:body></w:document>';
const para=id=>'<w:p><w:r><w:drawing><a:blip r:embed="'+id+'"/></w:drawing></w:r></w:p>';
const rel=(id,target,extra='')=>'<Relationship Id="'+id+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="'+target+'" '+extra+'/>';
const rels=body=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+body+'</Relationships>';
const entries=(document,relationships,extra=[])=>new Map([['[Content_Types].xml',textBytes('<Types/>')],['word/document.xml',textBytes(document)],['word/_rels/document.xml.rels',textBytes(relationships)],['word/media/image1.png',png],...extra]);
const fixtureCanvas=(width,height)=>({width,height,draws:[],getContext(){return {fillRect(){},drawImage:(...args)=>this.draws.push(args)};},async convertToBlob(){return new Blob([png],{type:'image/png'});}});
const pageFixture=(pageNo,text='',render=()=>({promise:Promise.resolve(),cancel(){}}))=>({
  getTextContent:async()=>({items:text?[{str:text,hasEOL:true,transform:[1,0,0,1,0,100]}]:[]}),
  getOperatorList:async()=>({fnArray:[7]}),
  getViewport:({scale})=>({width:1200*scale,height:1600*scale}),render,cleanup(){},
});
const pdfFixture=(texts,render)=>({source:{name:'صور الدرس.pdf',type:'pdf',sha256:'b'.repeat(64),totalPages:texts.length},imageOperatorCodes:[7],document:{getPage:async n=>pageFixture(n,texts[n-1],render)}});

await check('local raster has byte identity and unreviewed provenance',async()=>{
  const asset=await imageAssetFromBytes(png.buffer,source,{kind:'docx_embedded_image',paragraph:4,page:null});
  assert.equal(asset.sha256,sha(png));assert.equal(asset.provenance.sourceSha256,source.sha256);assert.equal(asset.provenance.page,null);assert.equal(asset.width,1);assert.equal(asset.height,1);assert.equal(asset.requiresVisualReview,true);
});
await check('image byte and pixel caps reject decompression-sized or unsupported input',async()=>{
  await assert.rejects(()=>imageAssetFromBytes(new Uint8Array(REFERENCE_MEDIA_LIMITS.imageBytes+1)),e=>e.code==='reference_image_size');
  const enormous=png.slice();const view=new DataView(enormous.buffer);view.setUint32(16,16000);view.setUint32(20,16000);
  await assert.rejects(()=>imageAssetFromBytes(enormous),e=>e.code==='reference_image_dimensions');
  await assert.rejects(()=>imageAssetFromBytes(textBytes('<svg><script>alert(1)</script></svg>')),e=>e.code==='unsupported_reference_image');
});
await check('DOCX only resolves package-local image paths without traversal or network',()=>{
  assert.equal(resolveDocxImageTarget('media/image1.png'),'word/media/image1.png');
  for(const target of ['https://example.com/a.png','//example.com/a.png','/word/media/x.png','../media/a.png','media/../a.png','media/%2e%2e/a.png','media/%2F/x.png','media\\x.png','media/x.png?token=secret','media/x.png#x','media/%00x.png'])assert.equal(resolveDocxImageTarget(target),null,target);
});
await check('DOCX relationship extraction preserves paragraph anchors and repeated occurrences',async()=>{
  const media=await extractDocxImages(entries(doc(para('r1')+para('r1')),rels(rel('r1','media/image1.png'))),source,xmlParser);
  assert.equal(media.assets.length,1);assert.deepEqual(media.assets[0].provenance.occurrences,[1,2]);assert.equal(media.assets[0].provenance.packagePath,'word/media/image1.png');assert.equal(media.assets[0].provenance.page,null);assert.equal(media.assets[0].provenance.relationshipId,'r1');
});
await check('external, missing and ambiguous DOCX image relationships cannot attach a guessed image',async()=>{
  const media=await extractDocxImages(entries(doc(para('external')+para('duplicate')+para('missing')),rels(rel('external','https://example.com/a.png','TargetMode="External"')+rel('duplicate','media/image1.png')+rel('duplicate','media/other.png')+rel('missing','media/missing.png'))),source,xmlParser);
  assert.equal(media.assets.length,0);assert.ok(media.unsupported.some(x=>x.reason==='external_or_unsafe_target'));assert.ok(media.unsupported.some(x=>x.reason==='duplicate_or_missing_relationship'));assert.ok(media.unsupported.some(x=>x.reason==='missing_image_part'));assert.ok(media.warnings.length);
});
await check('deleted drawings and DTD definitions do not enter the image gallery',async()=>{
  const media=await extractDocxImages(entries(doc('<w:del>'+para('r1')+'</w:del>'),rels(rel('r1','media/image1.png'))),source,xmlParser);assert.equal(media.assets.length,0);
  await assert.rejects(()=>extractDocxImages(entries(doc(para('r1')),'<!DOCTYPE x [<!ENTITY secret SYSTEM "file:///etc/passwd">]>'+rels(rel('r1','media/image1.png'))),source,xmlParser),e=>e.code==='unsafe_reference_xml');
});
await check('compressed DOCX images cannot exceed the gallery decoded-pixel budget',async()=>{
  const large=png.slice();const view=new DataView(large.buffer);view.setUint32(16,4000);view.setUint32(20,4000);
  const media=await extractDocxImages(entries(doc(para('r1')+para('r2')),rels(rel('r1','media/image1.png')+rel('r2','media/image2.png')),[['word/media/image1.png',large],['word/media/image2.png',large]]),source,xmlParser);
  assert.equal(media.assets.length,1);assert.ok(media.warnings.some(x=>x.includes('دقة الصور المتراكمة')));
});
await check('real image-only DOCX ZIP remains usable without invented body text',async()=>{
  const parts=entries(doc(para('r1')),rels(rel('r1','media/image1.png')));
  const zipped=await buildZip([...parts].map(([name,content])=>({name,content})),{compress:true});
  const opened=await openReferenceFile(file('صورة الدرس.docx',zipped),{parseXml:xmlParser});
  assert.equal(opened.text,'');assert.equal(opened.assets.length,1);assert.equal(opened.source.sha256,sha(zipped));assert.equal(opened.source.coverageReport.requiresReview,true);assert.equal(opened.source.coverageReport.visualContentExtracted,false);assert.equal(opened.source.coverageReport.visualMediaExtracted,true);
  await fs.writeFile(path.join(evidence,'image-only-reference.docx'),zipped);
});
await check('direct image import does not pretend that its words have already been read',async()=>{
  const opened=await openReferenceFile(file('الدرس.png',png));assert.equal(opened.text,'');assert.equal(opened.assets.length,1);assert.equal(opened.source.coverage,'image_only');assert.equal(opened.source.coverageReport.mode,'local_image');assert.equal(opened.source.coverageReport.visualContentExtracted,false);
});
await check('crop bounds are strict and composition retains the original page coordinates',()=>{
  for(const crop of [{x:-.1,y:0,width:1,height:1},{x:.8,y:0,width:.3,height:1},{x:0,y:0,width:0,height:1},{x:NaN,y:0,width:1,height:1}])assert.throws(()=>validateCrop(crop),e=>e.code==='invalid_reference_crop');
  const anchor=referenceCropAnchor({sha256:'c'.repeat(64),provenance:{page:8,sourceSha256:source.sha256,bbox:{x:.2,y:.1,width:.5,height:.6}}},{x:.4,y:.5,width:.2,height:.25});
  assert.equal(anchor.page,8);assert.equal(anchor.extractionReviewed,false);assert.deepEqual(anchor.bbox,{x:.4,y:.4,width:.1,height:.15,units:'relative',origin:'top_left'});
});
await check('PDF page captures are bounded, identify their page, and retain teacher crop geometry',async()=>{
  const canvases=[];const result=await capturePdfPage(pdfFixture(['']),1,{crop:{x:.2,y:.1,width:.5,height:.4},canvasFactory:(w,h)=>{const c=fixtureCanvas(w,h);canvases.push({c,initial:[w,h]});return c;}});
  assert.equal(result.asset.provenance.page,1);assert.equal(result.asset.provenance.kind,'pdf_page_capture');assert.equal(result.asset.provenance.sourceSha256,'b'.repeat(64));assert.equal(result.asset.provenance.bbox.x,.2);assert.ok(canvases.every(x=>x.initial[0]*x.initial[1]<=REFERENCE_MEDIA_LIMITS.renderPixels));assert.equal(canvases[0].c.width,1);assert.equal(result.canvas.width,result.asset.width);
});
await check('PDF render timeout releases its canvas instead of hanging the importer',async()=>{
  let cancelled=0;const canvases=[];
  await assert.rejects(()=>capturePdfPage(pdfFixture([''],()=>({promise:new Promise(()=>{}),cancel(){cancelled++;}})),1,{canvasFactory:(w,h)=>{const c=fixtureCanvas(w,h);canvases.push(c);return c;},renderTimeoutMs:15}),e=>e.code==='reference_render_timeout');
  assert.ok(cancelled);assert.ok(canvases.every(c=>c.width===1&&c.height===1));
});
await check('PDF capture cancellation rejects even if a defective adapter never settles',async()=>{
  let stop=false;const pending=capturePdfPage(pdfFixture([''],()=>({promise:new Promise(()=>{}),cancel(){}})),1,{canvasFactory:fixtureCanvas,isCancelled:()=>stop,renderTimeoutMs:1000});setTimeout(()=>{stop=true;},10);
  await assert.rejects(()=>pending,e=>e.code==='reference_cancelled');
});
await check('OCR reads the original selected crop at up to 4MP without attachment compression',async()=>{
  const canvas=await referenceImageCanvas({src:'fixture'},{crop:{x:.25,y:.25,width:.5,height:.5},imageLoader:async()=>({width:4000,height:4000}),canvasFactory:fixtureCanvas});
  assert.equal(canvas.width,2000);assert.equal(canvas.height,2000);assert.deepEqual(canvas.draws[0].slice(1),[1000,1000,2000,2000,0,0,2000,2000]);
});
await check('print attachment still requires review and retains a verifiable serialized-image hash',async()=>{
  const asset=await imageAssetFromBytes(png,source,{page:null,paragraph:5,kind:'docx_embedded_image'});
  const prepared=await prepareReferenceAttachment(asset,{crop:{x:0,y:0,width:.5,height:1},alt:'مثلث دون حل',imageLoader:async()=>({width:1000,height:1000}),canvasFactory:fixtureCanvas});
  assert.ok(prepared.src.length<=210000);assert.equal(prepared.provenance.extractionReviewed,false);assert.equal(prepared.needsVisualVerification,true);assert.equal(prepared.provenance.attachmentSha256,sha(prepared.src));assert.equal(prepared.provenance.attachmentHashEncoding,'data_url_utf8');assert.equal(prepared.provenance.paragraph,5);assert.equal(prepared.width,500);
});
await check('OCR output always requires review and reports confidence without a correctness claim',()=>{
  const result=ocrResult({text:'  اختبار\r\nالرياضيات  ',confidence:71.456},{requiresReview:false,engine:'other',confidence:100,text:'injected'});
  assert.equal(result.text,'اختبار\nالرياضيات');assert.equal(result.confidence,71.46);assert.equal(result.requiresReview,true);assert.equal(result.lowConfidence,true);assert.equal(result.engine,'tesseract.js');
  assert.equal(normalizeOcrLanguage('ara+eng'),'ara+eng');assert.throws(()=>normalizeOcrLanguage('ara+remote'),e=>e.code==='unsupported_ocr_language');
  assert.throws(()=>ocrResult({text:'x'.repeat(REFERENCE_OCR_LIMITS.characters+1)}),e=>e.code==='ocr_text_too_large');
});
await check('OCR worker contract selects only vendored local paths, no blob worker or remote fallback',async()=>{
  let observed,stopped=0;
  const reader=await createReferenceOcr({language:'ara',workerFactory:async(...args)=>{observed=args;return {setParameters:async()=>{},recognize:async()=>({data:{text:'قراءة محلية',confidence:94}}),terminate:async()=>{stopped++;}};}});
  assert.equal(observed[0],'ara');assert.equal(observed[1],1);assert.equal(observed[2].workerPath,REFERENCE_OCR_ASSETS.worker);assert.equal(observed[2].workerBlobURL,false);assert.equal(observed[2].corePath,REFERENCE_OCR_ASSETS.root);assert.equal(observed[2].langPath,REFERENCE_OCR_ASSETS.root+'/lang');assert.equal(observed[2].gzip,false);assert.equal(observed[2].legacyCore,false);assert.equal(observed[2].legacyLang,false);
  const result=await reader.recognize({width:100,height:80},{page:4,sourceSha256:source.sha256});assert.equal(result.page,4);assert.equal(result.requiresReview,true);await reader.terminate();assert.equal(stopped,1);
});
await check('OCR abort rejects a late recognition and terminates its worker',async()=>{
  const controller=new AbortController();let finish,stopped=0;
  const reader=await createReferenceOcr({signal:controller.signal,workerFactory:async()=>({setParameters:async()=>{},recognize:()=>new Promise(resolve=>{finish=resolve;}),terminate:async()=>{stopped++;}})});
  const pending=reader.recognize({width:100,height:80});controller.abort();await assert.rejects(()=>pending,e=>e.code==='reference_cancelled');finish({data:{text:'نتيجة متأخرة',confidence:100}});await reader.terminate();assert.equal(stopped,1);
});
await check('OCR initialization timeout also terminates a worker that arrives after cancellation',async()=>{
  let finish,stopped=0;
  const pending=createReferenceOcr({initTimeoutMs:10,workerFactory:()=>new Promise(resolve=>{finish=resolve;})});await assert.rejects(()=>pending,e=>e.code==='ocr_initialization_timeout');
  finish({terminate:async()=>{stopped++;}});await new Promise(resolve=>setTimeout(resolve,0));assert.equal(stopped,1);
});
await check('actual vendored ESM immediately terminates a hanging initialization on abort',async()=>{
  const oldWorker=globalThis.Worker,oldDocument=globalThis.document,oldWindow=globalThis.window,oldSelf=globalThis.self,created=[];
  globalThis.document={};globalThis.window={location:{href:'https://wisaa.invalid/wisaa/create'}};
  globalThis.self=globalThis;
  globalThis.Worker=class {constructor(url){this.url=url;this.terminated=false;this.messages=[];created.push(this);}postMessage(message){this.messages.push(message);}terminate(){this.terminated=true;}};
  try{
    const runtime=await import('../cloudflare/published81/wisaa/visual-assets/vendor-ocr/7.0.0/tesseract.esm.min.js');
    const controller=new AbortController(),pending=createReferenceOcr({signal:controller.signal,workerFactory:runtime.default.createWorker,initTimeoutMs:1000});
    await new Promise(resolve=>setTimeout(resolve,0));assert.equal(created.length,1);assert.equal(created[0].messages[0].action,'load');
    controller.abort();await assert.rejects(()=>pending,e=>e.code==='reference_cancelled');assert.equal(created[0].terminated,true);assert.equal(created[0].messages.length,1,'No model-loading job ran after cancellation');
  }finally{if(oldWorker===undefined)delete globalThis.Worker;else globalThis.Worker=oldWorker;if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;if(oldSelf===undefined)delete globalThis.self;else globalThis.self=oldSelf;}
});
await check('OCR page timeout and invalid dimensions fail explicitly',async()=>{
  let stopped=0;
  const reader=await createReferenceOcr({pageTimeoutMs:10,workerFactory:async()=>({setParameters:async()=>{},recognize:()=>new Promise(()=>{}),terminate:async()=>{stopped++;}})});
  await assert.rejects(()=>reader.recognize({width:0,height:0}),e=>e.code==='ocr_image_too_large');await assert.rejects(()=>reader.recognize({width:2001,height:2000}),e=>e.code==='ocr_image_too_large');await assert.rejects(()=>reader.recognize({width:100,height:80}),e=>e.code==='ocr_page_timeout');await reader.terminate();assert.equal(stopped,1);
});
await check('mixed PDF preserves native text, OCRs only blank pages, and assigns correct source spans',async()=>{
  const progressed=[],readPages=[];let terminated=0;
  const reference=pdfFixture(['النص الأصلي في الصفحة الأولى','','']);
  const result=await extractPdfRange(reference,1,3,{extractMedia:true,ocrMode:'blank',canvasFactory:fixtureCanvas,onProgress:p=>{if(p.ocr)progressed.push(p.page);},ocrFactory:async opts=>({recognize:async(canvas,meta)=>{readPages.push(meta.page);opts.onProgress({status:'recognizing text',progress:.5});return ocrResult({text:'النص المصور في الصفحة '+meta.page,confidence:meta.page===3?62:93},meta);},terminate:async()=>{terminated++;}})});
  assert.deepEqual(readPages,[2,3]);assert.deepEqual(progressed,[2,3]);assert.equal(terminated,1);assert.equal(result.assets.length,3);assert.equal(result.source.pageSpans[0].ocr,false);assert.equal(result.source.pageSpans[1].ocr,true);assert.deepEqual(result.source.coverageReport.lowConfidencePages,[3]);assert.equal(result.source.coverageReport.visualContentExtracted,false);
  for(const span of result.source.pageSpans)assert.equal(result.text.slice(span.start,span.end),span.page===1?'النص الأصلي في الصفحة الأولى':'النص المصور في الصفحة '+span.page);
  assert.throws(()=>validateReferenceSelection(result.text,result),e=>e.code==='reference_review_required');
  const selected=validateReferenceSelection(result.text,result,{reviewed:true});assert.deepEqual(selected.source.selectedPageNumbers,[1,2,3]);assert.equal(selected.source.extractionReviewed,true);
});
await check('OCR initialization failure is reported once, with gallery preserved for manual use',async()=>{
  let attempts=0;
  const result=await extractPdfRange(pdfFixture(['','']),1,2,{extractMedia:true,ocrMode:'blank',canvasFactory:fixtureCanvas,ocrFactory:async()=>{attempts++;throw new Error('model unavailable');}});
  assert.equal(attempts,1);assert.equal(result.assets.length,2);assert.equal(result.text.trim(),'');assert.deepEqual(result.source.coverageReport.unreadablePages,[1,2]);assert.ok(result.warnings.some(w=>w.includes('أوقفت بقية')));
});
await check('large PDF ranges retain text while reporting omitted high-resolution gallery pages',async()=>{
  const result=await extractPdfRange(pdfFixture(Array.from({length:10},(_,i)=>'نص الصفحة '+(i+1))),1,10,{extractMedia:true,canvasFactory:fixtureCanvas});
  assert.equal(result.source.pageSpans.length,10);assert.ok(result.assets.length<10);assert.ok(result.assets.reduce((n,a)=>n+a.width*a.height,0)<=REFERENCE_MEDIA_LIMITS.totalPixels);assert.ok(result.warnings.some(w=>w.includes('الدقة المتراكمة')));assert.ok(result.text.includes('نص الصفحة 10'));
});
await check('readable PDF text never invokes OCR in the default non-OCR API mode',async()=>{
  let attempts=0;const result=await extractPdfRange(pdfFixture(['نص مرجعي سليم يحتوي شرح الدرس']),1,1,{ocrFactory:async()=>{attempts++;throw new Error('unexpected');}});
  assert.equal(attempts,0);assert.equal(result.assets.length,0);assert.equal(result.source.coverageReport.mode,'local_text_only');
});
await check('DOCX image OCR selection never invents a physical page number',()=>{
  const text='مقطع مقروء من صورة مضمنة في ملف المعلم';const result=validateReferenceSelection(text,{text,source:{type:'docx',pageSpans:[{page:null,paragraph:5,start:0,end:text.length}],coverageReport:{requiresReview:true}}},{reviewed:true});
  assert.deepEqual(result.source.selectedPageNumbers,[]);
});
await check('vendored runtime, three LSTM variants, models and licenses match recorded hashes',async()=>{
  const vendor=path.join(project,'cloudflare/published81/wisaa/visual-assets/vendor-ocr/7.0.0'),manifest=JSON.parse(await fs.readFile(path.join(vendor,'provenance.json'),'utf8'));
  assert.equal(manifest.version,'7.0.0');assert.equal(manifest.modelCommit,'87416418657359cb625c412a48b6e1d6d41c29bd');
  for(const item of manifest.files){const bytes=await fs.readFile(path.join(vendor,item.name));assert.equal(sha(bytes),item.sha256,item.name);assert.equal(bytes.length,item.bytes,item.name);if(/\.wasm$/.test(item.name))assert.equal(bytes.subarray(0,4).toString('hex'),'0061736d');if(/\.js$/.test(item.name))assert.ok(!/\b(?:eval|Function)\s*\(/.test(bytes.toString('utf8')),item.name+' dynamic code');}
  assert.equal(manifest.files.filter(x=>/\.wasm$/.test(x.name)).length,3);assert.equal(manifest.files.filter(x=>/traineddata$/.test(x.name)).length,2);assert.equal(manifest.files.filter(x=>x.name.startsWith('LICENSE-')).length,3);
});
await check('central build copied every OCR binary and both runtime modules',async()=>{
  const base=path.join(project,'dist/public-draft/assets/assets/wisaa-visuals');await fs.access(path.join(base,'wisaa-reference-media.css'));
  for(const name of ['reference-import.mjs','reference-media.mjs','reference-ocr.mjs'])await fs.access(path.join(base,name));
  const manifest=JSON.parse(await fs.readFile(path.join(project,'cloudflare/published81/wisaa/visual-assets/vendor-ocr/7.0.0/provenance.json'),'utf8'));
  for(const item of manifest.files)assert.equal(sha(await fs.readFile(path.join(base,'vendor-ocr/7.0.0',item.name))),item.sha256,item.name);
});
const passed=checks.filter(x=>x.ok).length,failed=checks.length-passed;
const receipt={suite:'wisaa-reference-media-phase1',passed,failed,checks,browserVerified:false,pdfAdapter:'fixture',canvasAdapter:'fixture',ocrAdapter:'worker boundary fixture plus actual vendored ESM with a deliberately hanging native-worker fixture (recognition evidence is separate)',docxZip:'real compressed archive',xmlAdapter:'Python ElementTree mapped to DOM',remoteUploads:0};
await fs.writeFile(path.join(evidence,'boundary-receipt.json'),JSON.stringify(receipt,null,2));
console.log(JSON.stringify({passed,failed,browserVerified:false,evidence:path.join(evidence,'boundary-receipt.json')}));if(failed)process.exitCode=1;
