// Source-level import boundaries. PDF adapter fixtures; real ZIP/DOCX content with a standard-library XML adapter.
// The root performs actual browser/PDF.js interaction separately. No browser automation or network here.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {buildZip} from '../cloudflare/published81/wisaa/zip.mjs';
import {REFERENCE_IMPORT_LIMITS, PDF_REFERENCE_ASSETS, validateReferenceFile, validateReferenceExcerpt, decodeReferenceText, extractDocxXmlText, openReferenceFile, validatePdfRange, extractPdfRange} from '../cloudflare/published81/wisaa/reference-import.mjs';
const root=path.resolve(import.meta.dirname,'../..'), receipts=[];
const check=async(name,fn)=>{await fn();receipts.push({name,ok:true});console.log('PASS '+name)};
const file=(name,data)=>{const b=typeof data==='string'?new TextEncoder().encode(data):new Uint8Array(data);return {name,size:b.length,arrayBuffer:async()=>b.slice().buffer}};
const xmlParser=xml=>{
 const result=spawnSync('python',['-c',`import sys,json,xml.etree.ElementTree as E
try:
 r=E.fromstring(sys.stdin.read())
 def out(n): return {'tag':n.tag,'text':n.text or '', 'tail':n.tail or '', 'children':[out(x) for x in n]}
 print(json.dumps(out(r),ensure_ascii=False))
except Exception: print('{}')`],{input:xml,encoding:'utf8'});
 assert.equal(result.status,0);
 const raw=JSON.parse(result.stdout);if(!raw.tag)return {getElementsByTagName:()=>[{}]};
 function node(v,parent){const m=/^(?:\{([^}]+)\})?(.*)$/.exec(v.tag);const n={namespaceURI:m[1]||'',localName:m[2],parentNode:parent,childNodes:[]};
  if(v.text)n.childNodes.push({namespaceURI:'',localName:'#text',childNodes:[],textContent:v.text,parentNode:n});
  for(const c of v.children){n.childNodes.push(node(c,n));if(c.tail)n.childNodes.push({namespaceURI:'',localName:'#text',childNodes:[],textContent:c.tail,parentNode:n});}
  Object.defineProperty(n,'textContent',{get:()=>n.childNodes.map(c=>c.textContent).join('')});
  n.getElementsByTagNameNS=(ns,local)=>{const all=[];const visit=x=>{for(const c of x.childNodes){if(c.namespaceURI===ns&&c.localName===local)all.push(c);visit(c);}};visit(n);return all};return n;}
 const r=node(raw,null);return {getElementsByTagName:()=>[],getElementsByTagNameNS:(ns,name)=>[...(r.namespaceURI===ns&&r.localName===name?[r]:[]),...r.getElementsByTagNameNS(ns,name)]};
};
const docxXml='<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>الكسور تمثل أجزاء الكل.</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>النصف يساوي أربعة أثمان.</w:t><w:tab/><w:t>1/2 = 4/8</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p><w:del><w:r><w:t>نص محذوف لا يقرأ</w:t></w:r></w:del><w:r><w:t>&lt;script&gt;نص مرجعي لا ينفذ&lt;/script&gt;</w:t></w:r><w:drawing><w:p><w:r><w:t>رسم ليس متنًا</w:t></w:r></w:p></w:drawing></w:p></w:body></w:document>';
await check('file type, zero-byte and 10MiB limits reject explicitly',()=>{
 assert.equal(validateReferenceFile(file('مرجع.PDF','%PDF-1.7')).type,'pdf');
 assert.throws(()=>validateReferenceFile(file('lesson.doc','test')),e=>e.code==='unsupported_reference_file');
 assert.throws(()=>validateReferenceFile(file('empty.txt','')),e=>e.code==='empty_reference_file');
 assert.throws(()=>validateReferenceFile({name:'big.txt',size:REFERENCE_IMPORT_LIMITS.fileBytes+1,arrayBuffer:async()=>new ArrayBuffer(0)}),e=>e.code==='reference_file_too_large');
});
await check('UTF8/UTF16 preserve Arabic and newlines; malformed/binary text rejected',()=>{
 assert.equal(decodeReferenceText(new TextEncoder().encode('درس عربي\r\nسطر ثانٍ')),'درس عربي\nسطر ثانٍ');
 const utf16=Buffer.concat([Buffer.from([255,254]),Buffer.from('كسور عربية','utf16le')]);assert.equal(decodeReferenceText(utf16),'كسور عربية');
 assert.throws(()=>decodeReferenceText(Uint8Array.of(0xff,0x98,0x01)),e=>e.code==='unsupported_text_encoding');
 assert.throws(()=>decodeReferenceText(Uint8Array.of(0,65)),e=>e.code==='unsupported_text_encoding');
});
await check('excerpt exact6000,6001 and short source never silently truncated',()=>{
 assert.equal(validateReferenceExcerpt('ن'.repeat(6000)).length,6000);
 assert.throws(()=>validateReferenceExcerpt('ن'.repeat(6001)),e=>e.code==='reference_excerpt_too_long'&&e.actualLength===6001);
 assert.throws(()=>validateReferenceExcerpt('قصير'),e=>e.code==='reference_excerpt_too_short');
});
await check('TXT full text above generation limit stays intact for selection',async()=>{
 const f=await openReferenceFile(file('lesson.txt','شرح علمي '.repeat(1000)));assert.equal(f.text.length,9000);assert.equal(f.source.coverage,'whole_text');
 await assert.rejects(()=>openReferenceFile(file('large.txt','ن'.repeat(200001))),e=>e.code==='reference_text_too_large');
 await assert.rejects(()=>openReferenceFile(file('empty.txt','   ')),e=>e.code==='empty_reference_text');
});
await check('DOCX real compressed archive extracts body/tables, decodes literal markup, excludes deleted/drawing text',async()=>{
 const bytes=await buildZip([{name:'[Content_Types].xml',content:'<Types/>'},{name:'word/document.xml',content:docxXml},{name:'word/header1.xml',content:'secret header not selected'}],{compress:true});
 const f=await openReferenceFile(file('lesson.docx',bytes),{parseXml:xmlParser});
 assert.ok(f.text.includes('الكسور تمثل أجزاء الكل.'));assert.ok(f.text.includes('1/2 = 4/8'));assert.ok(f.text.includes('<script>نص مرجعي لا ينفذ</script>'));assert.ok(!f.text.includes('نص محذوف'));assert.ok(!f.text.includes('رسم ليس متنًا'));assert.ok(!f.text.includes('secret header'));assert.equal(f.source.coverage,'main_body');assert.ok(f.warnings.some(w=>w.includes('لم تُقرأ')));assert.equal(f.source.coverageReport.imageCount,1);assert.equal(f.source.coverageReport.requiresReview,true);assert.deepEqual(f.source.coverageReport.omittedParts,['word/header1.xml']);
 const fixtureDir=path.join(root,'evidence/v9/reference');await fs.mkdir(fixtureDir,{recursive:true});await fs.writeFile(path.join(fixtureDir,'Reference-v9-Fixture.docx'),bytes);await fs.writeFile(path.join(fixtureDir,'Reference-v9-Fixture.txt'),'الكسور تمثل أجزاء من الكل. النصف يساوي أربعة أثمان. الربع يساوي ثمنين. عند جمع كسرين لهما المقام نفسه نجمع البسطين ونثبت المقام. الكسور تساعدنا على تقسيم الأشياء بالتساوي.');
});
await check('DOCX editable math preserves operands and fraction/power structure in reference text',()=>{
 const xml='<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><w:body><w:p><w:r><w:t>احسب: </w:t></w:r><m:oMath><m:r><m:t>٧ × ٨</m:t></m:r></m:oMath></w:p><w:p><m:oMath><m:f><m:num><m:r><m:t>1</m:t></m:r></m:num><m:den><m:r><m:t>2</m:t></m:r></m:den></m:f><m:r><m:t> + </m:t></m:r><m:sSup><m:e><m:r><m:t>x</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup></m:oMath></w:p></w:body></w:document>';
 const text=extractDocxXmlText(xml,xmlParser);
 assert.ok(text.includes('٧ × ٨'));
 assert.ok(text.includes('(1)/(2) + (x)^(2)'));
});
await check('PDF reader URLs use the same registered vendor routes as the existing app reader',async()=>{
 const entry=await fs.readFile(path.resolve(import.meta.dirname,'../cloudflare/published81/review-entry.js'),'utf8');
 const routes=entry.match(/const pdfVendorPaths=new Set\(\[(.*?)\]\)/s)?.[1] || '';
 assert.ok(routes.includes("'"+PDF_REFERENCE_ASSETS.module+"'"));
 assert.ok(routes.includes("'"+PDF_REFERENCE_ASSETS.worker+"'"));
 for(const route of Object.values(PDF_REFERENCE_ASSETS)) await fs.access(path.resolve(import.meta.dirname,'../dist/public-draft/assets'+route));
});
await check('DOCX XML entities, broken XML, non-Word ZIP and too many entries rejected',async()=>{
 assert.throws(()=>extractDocxXmlText('<!DOCTYPE x [<!ENTITY evil "hi">]><x/>',xmlParser),e=>e.code==='unsafe_reference_xml');
 assert.throws(()=>extractDocxXmlText('<broken>',xmlParser),e=>e.code==='invalid_docx_xml');
 await assert.rejects(()=>openReferenceFile(file('notword.docx',buildZip([{name:'plain.txt',content:'x'}])),{parseXml:xmlParser}),e=>e.code==='invalid_docx');
 await assert.rejects(()=>openReferenceFile(file('many.docx',buildZip(Array.from({length:1001},(_,i)=>({name:'item'+i,content:'a'})))),{parseXml:xmlParser}),e=>e.code==='invalid_docx');
});
let pageCalls=[],cleanups=[],destroyed=0;
const pdfDocument={numPages:25,getPage:async n=>{pageCalls.push(n);return {getTextContent:async()=>({items:n===3?[]:[{str:'الصفحة '+n+' تحتوي نصًا مرجعيًا عن الكسور',hasEOL:true,transform:[1,0,0,1,0,100]}]}),cleanup:()=>cleanups.push(n)}}};
const pdfLoader=async()=>({getDocument:opts=>{assert.equal(opts.isEvalSupported,false);assert.ok(opts.data instanceof Uint8Array);assert.equal(opts.useWorkerFetch,false);return {promise:Promise.resolve(pdfDocument),destroy:async()=>{destroyed++}}}});
let pdf;
await check('PDF metadata does not extract unselected pages',async()=>{
 pdf=await openReferenceFile(file('lesson.pdf','%PDF-1.7\nfixture'),{pdfLoader});assert.equal(pdf.source.totalPages,25);assert.deepEqual(pageCalls,[]);
});
await check('PDF range boundaries accept 23..60 pages and reject over60, negatives, fractions, inverted/outside ranges',()=>{
 assert.deepEqual(validatePdfRange(1,23,23),{from:1,to:23});
 assert.deepEqual(validatePdfRange(2,61,65),{from:2,to:61});
 for(const a of [[1,61,65],[0,1,25],[2,1,25],[1.5,2,25],[24,26,25]])assert.throws(()=>validatePdfRange(...a),e=>['invalid_pdf_range','pdf_range_too_large'].includes(e.code));
});
await check('PDF extracts only selected pages and reports blank pages separately',async()=>{
 const r=await extractPdfRange(pdf,2,4);assert.deepEqual(pageCalls,[2,3,4]);assert.deepEqual(cleanups,[2,3,4]);assert.equal(r.source.coverage,'selected_pdf_pages');assert.deepEqual(r.source.blankPages,[3]);assert.ok(r.text.includes('الصفحة 2'));assert.ok(r.text.includes('الصفحة 4'));assert.ok(r.warnings.some(w=>w.includes('٣')||w.includes('3')));
});
await check('scanned/empty PDF and cancelled work are explicit, no OCR claim',async()=>{
 await assert.rejects(()=>extractPdfRange(pdf,3,3),e=>e.code==='pdf_no_text'&&e.message.includes('OCR'));
 const before=pageCalls.length;await assert.rejects(()=>extractPdfRange(pdf,1,2,{isCancelled:()=>true}),e=>e.code==='reference_cancelled');assert.equal(pageCalls.length,before);
});
await check('encrypted/malformed PDF and mismatched file bytes reject',async()=>{
 await assert.rejects(()=>openReferenceFile(file('bad.pdf','random bytes'),{pdfLoader}),e=>e.code==='invalid_pdf');
 await assert.rejects(()=>openReferenceFile(file('locked.pdf','%PDF-1.7'),{pdfLoader:async()=>({getDocument:()=>({promise:Promise.reject(Object.assign(new Error('password'),{name:'PasswordException'})),destroy:async()=>{}})})}),e=>e.code==='encrypted_pdf');
 await assert.rejects(()=>openReferenceFile({name:'x.txt',size:10,arrayBuffer:async()=>new ArrayBuffer(1)}),e=>e.code==='reference_size_changed');
 await pdf.destroy();assert.equal(destroyed,1);
});
await check('PDF extraction cap rejects whole operation without truncating',async()=>{
 const huge={source:{totalPages:1},document:{getPage:async()=>({getTextContent:async()=>({items:[{str:'x'.repeat(200001)}]}),cleanup(){}})}};
 await assert.rejects(()=>extractPdfRange(huge,1,1),e=>e.code==='reference_text_too_large');
});
const result={suite:'wisaa-reference-v9',passed:receipts.length,checks:receipts,browserVerified:false,pdfAdapter:'fixture',docxZip:'real compressed archive',xmlAdapter:'Python ElementTree mapped to DOM interfaces',networkCalls:0};
await fs.mkdir(path.join(root,'evidence/v9/reference'),{recursive:true});await fs.writeFile(path.join(root,'evidence/v9/reference/receipt.json'),JSON.stringify(result,null,2));console.log(JSON.stringify({passed:receipts.length,browserVerified:false,networkCalls:0}));
