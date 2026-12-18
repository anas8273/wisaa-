// Explicit local Chromium integration check; not a default CI dependency.
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {deflateSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {createNativePortfolioRenderer} from './native-portfolio-renderer.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const out=process.argv.find(value=>value.startsWith('--out='))?.slice(6);
const result={startedAt:new Date().toISOString(),scope:'Explicit local Chromium with synthetic Arabic pages and a school approval form.',checks:[],passed:false,closed:false};
let server;
try {
  const renderer=await createNativePortfolioRenderer();
  const vendor=await fs.readFile(new URL('../static-snapshot/assets/vendor/pdf-lib.min.js',import.meta.url),'utf8'),lib={};new Function('exports','module',vendor)(lib,{exports:lib});
  const font=await fs.readFile(new URL('../static-snapshot/assets/fonts/noto-arabic-400.ttf',import.meta.url));
  // A real RGB PNG is embedded locally; native printing must retain its image.
  function crc(bytes){let value=0xffffffff;for(const byte of bytes){value^=byte;for(let i=0;i<8;i++)value=(value>>>1)^((value&1)?0xedb88320:0);}return (value^0xffffffff)>>>0;}
  function chunk(name,data){const label=Buffer.from(name),length=Buffer.alloc(4),checksum=Buffer.alloc(4);length.writeUInt32BE(data.length);checksum.writeUInt32BE(crc(Buffer.concat([label,data])));return Buffer.concat([length,label,data,checksum]);}
  const dimensions=Buffer.alloc(13);dimensions.writeUInt32BE(64);dimensions.writeUInt32BE(32,4);dimensions[8]=8;dimensions[9]=2;const pixels=Buffer.alloc((64*3+1)*32);for(let y=0;y<32;y++)for(let x=0;x<64;x++){const at=y*(64*3+1)+1+x*3;pixels[at]=20+x*2;pixels[at+1]=100+y*3;pixels[at+2]=130;}
  const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',dimensions),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
  let networkRequests=0;server=http.createServer((_request,response)=>{networkRequests++;response.writeHead(200);response.end('unexpected network');});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const remote='http://127.0.0.1:'+server.address().port+'/must-not-load';
  const html='<!doctype html><html lang="ar" dir="rtl"><head><meta http-equiv="refresh" content="0;url='+remote+'"><base href="'+remote+'"><script>fetch('+JSON.stringify(remote)+')</script><style>@font-face{font-family:NativeCheck;src:url(data:font/ttf;base64,'+font.toString('base64')+')}@page{size:A4;margin:0}*{box-sizing:border-box}html,body{margin:0}section{width:210mm;height:297mm;padding:20mm;break-after:page;font:24pt NativeCheck;direction:rtl}section:last-child{break-after:auto}h1{font-size:28pt}aside{background-image:url('+remote+');height:10px}</style></head><body>'+[1,2,3].map((n)=>'<section><h1>اختبار الطباعة العربية '+n+'</h1><p>هذه صفحة محلية للتحقق من اتصال الحروف واتجاه النص.</p><img alt="صورة محلية" width="128" height="64" src="data:image/png;base64,'+png.toString('base64')+'"><aside></aside><a href="#page-'+n+'">رابط الصفحة</a><p id="page-'+n+'">نهاية الصفحة</p></section>').join('')+'</body></html>';
  const request=(value,signal)=>new Request('http://renderer.invalid/',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value),signal});
  assert.equal((await renderer(new Request('http://renderer.invalid/'))).status,405);
  assert.equal((await renderer(request({html,pages:601}))).status,400);
  assert.equal((await renderer(new Request('http://renderer.invalid/',{method:'POST',headers:{'Content-Type':'application/json','Content-Length':String(16*1024*1024+1)},body:'{}'}))).status,413);
  result.checks.push({name:'method-input-and-byte-limits',passed:true});
  const controller=new AbortController(),cancelled=renderer(request({html,pages:3},controller.signal)),abortTimer=setTimeout(()=>controller.abort(),200);let cancelledResponse;try{cancelledResponse=await cancelled;}finally{clearTimeout(abortTimer);}assert.equal(cancelledResponse.status,499);result.checks.push({name:'cancelled-job-releases-single-job-lease',passed:true});
  const pending=renderer(request({html,pages:3}));assert.equal((await renderer(request({html,pages:3}))).status,429);const response=await pending;assert.equal(response.status,200,await response.clone().text());const bytes=new Uint8Array(await response.arrayBuffer());const pdf=await lib.PDFDocument.load(bytes);assert.equal(pdf.getPageCount(),3);assert(pdf.getPages().every(page=>Math.abs(page.getWidth()-595.28)<=1&&Math.abs(page.getHeight()-841.89)<=1));assert(bytes.length<24*1024*1024);assert(pdf.catalog.has(lib.PDFName.of('StructTreeRoot')));assert(pdf.catalog.has(lib.PDFName.of('Outlines')));let images=0;for(const [,object]of pdf.context.enumerateIndirectObjects())if(object.dict?.get(lib.PDFName.of('Subtype'))===lib.PDFName.of('Image'))images++;assert(images>0);assert.equal(networkRequests,0);
  result.checks.push({name:'actual-chromium-arabic-data-font-local-png-three-a4-pages',passed:true,pages:3,bytes:bytes.length,pdfSha256:sha(bytes),embeddedImages:images,tagged:true,outline:true,externalRequestsCompleted:networkRequests},{name:'concurrent-request-rejected-and-closed-before-return',passed:true});
  const names=['school','term','prepared','reviewer','principal','date','next','signature','decision'];
  const rows=names.map(name=>'<dt>حقل '+name+'</dt><dd data-approval-field="'+name+'"></dd>').join('');
  const document='<html lang="ar" dir="rtl"><style>@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0}.np-page{width:210mm;height:297mm;padding:15mm}dd{height:9mm;border-bottom:1px solid}</style><body><main class="np-book np-office"><article class="np-page" data-section="approval"><dl class="np-approval-fields">'+rows+'</dl></article></main></body></html>';
  const formResponse=await renderer(request({html:document,pages:1}));
  assert.equal(formResponse.status,200);
  const formPdf=await lib.PDFDocument.load(await formResponse.arrayBuffer()),form=formPdf.getForm(),sheet=formPdf.getPages()[0];
  const keys=names.filter(name=>name!=='signature').map(name=>'nafes_approval_'+name);
  assert.deepEqual(form.getFields().map(field=>field.getName()).sort(),keys.sort());
  for(const key of keys){
    const field=form.getTextField(key),widget=field.acroField.getWidgets()[0],box=widget.getRectangle();
    assert.equal(field.getText(),undefined);assert.equal(widget.P().toString(),sheet.ref.toString());
    assert(box.width>20&&box.height>10&&box.x>=0&&box.y>=0&&box.x+box.width<=sheet.getWidth()&&box.y+box.height<=sheet.getHeight());
  }
  assert.equal(form.getTextField('nafes_approval_decision').isMultiline(),true);
  const resources=form.acroForm.dict.lookup(lib.PDFName.of('DR'),lib.PDFDict);
  assert(resources.lookup(lib.PDFName.of('Font'),lib.PDFDict).has(lib.PDFName.of('SchoolArabic')));
  result.checks.push({name:'school-approval-preserves-eight-printable-editable-fields-and-arabic-font; signature-line-remains-manual',passed:true});
  result.moduleSha256=sha(await fs.readFile(new URL('./native-portfolio-renderer.mjs',import.meta.url)));result.checkSha256=sha(await fs.readFile(new URL('./check-native-portfolio-renderer.mjs',import.meta.url)));result.vendorSha256=sha(vendor);result.passed=true;
}catch(error){result.error=error.code||error.message;process.exitCode=1;}
finally{if(server)await new Promise(resolve=>server.close(resolve));result.closed=true;result.finishedAt=new Date().toISOString();if(out){await fs.mkdir(path.dirname(path.resolve(out)),{recursive:true});await fs.writeFile(path.resolve(out),JSON.stringify(result,null,2)+'\n');}console.log(JSON.stringify(result));}
