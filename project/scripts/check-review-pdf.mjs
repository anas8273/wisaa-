import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import vm from 'node:vm';

// This harness supplies identities only to the isolated handler under test.
// It is never a hosted route and does not impersonate the Sites gateway.
const origin = 'https://review-pdf.test';
const account = {teacher_id:'teacher-a',scope:'scope-a',secret:'session-a',csrf:'csrf-a',reviewMode:'premium'};
const compiled = await build({stdin:{contents:`
  import {reviewPdfResponse} from './cloudflare/published81/review-pdf.js';
  export default {async fetch(request,env) {
    const account = JSON.parse(request.headers.get('X-Test-Account'));
    return await reviewPdfResponse(request,{},account) || new Response('not handled',{status:404});
  }};`,resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'browser'});
const mf = new Miniflare({modules:true,script:compiled.outputFiles[0].text,compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false}});
const checks = [];

function fixturePdf() {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    '<< /Length 42 >>\nstream\nBT /F1 18 Tf 72 760 Td (PDF delivery) Tj ET\nendstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let source = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object,index) => {
    offsets.push(Buffer.byteLength(source));
    source += `${index+1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(source);
  source += `xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(source);
}
const pdf = fixturePdf();
const digest = value => createHash('sha256').update(value).digest('hex');
async function req(path,{method='GET',body,identity=account,extra={},from=origin}={}) {
  if (body instanceof FormData) {
    const encoded = new Request(origin,{method:'POST',body});
    body = await encoded.arrayBuffer();
    extra = {'Content-Type':encoded.headers.get('Content-Type'),...extra};
  }
  return mf.dispatchFetch(origin+path,{method,headers:{'X-Test-Account':JSON.stringify(identity),Origin:from,...extra},...(body===undefined?{}:{body,duplex:'half'})});
}
async function expect(responsePromise,status,code) {
  const response = await responsePromise;
  assert.equal(response.status,status,await response.clone().text());
  if (code) assert.equal((await response.json()).error,code);
  return response;
}
function form({csrf=account.csrf,scope=account.scope,mode=account.reviewMode,bytes=pdf,type='application/pdf',filename='خطة علاجية (الثالث).pdf'}={}) {
  const body = new FormData();
  body.append('csrf',csrf);body.append('scope',scope);body.append('mode',mode);
  body.append('pdf',new Blob([bytes],{type}),filename);
  return body;
}
const download = (options={}) => req('/api/review/pdf',{method:'POST',body:form(),...options});

try {
  await expect(req('/elsewhere'),404);
  for (const method of ['GET','HEAD','DELETE','PUT']) await expect(req('/api/review/pdf',{method}),405);
  await expect(req('/api/review/pdf/11111111-1111-1111-1111-111111111111'),404,'not_found');
  await expect(download({from:'https://different.test'}),403,'csrf_rejected');
  await expect(download({body:form({csrf:'wrong'})}),403,'csrf_rejected');
  await expect(download({body:form({scope:'scope-b'})}),403,'csrf_rejected');
  await expect(download({body:form({mode:'free'})}),403,'csrf_rejected');
  await expect(download({body:form(),identity:{...account,csrf:'rotated-session-csrf'}}),403,'csrf_rejected');
  await expect(download({body:form(),identity:{...account,teacher_id:'teacher-b',scope:'scope-b',csrf:'csrf-b'}}),403,'csrf_rejected');
  await expect(download({body:form(),identity:{...account,reviewMode:'expired'}}),403,'csrf_rejected');
  checks.push('Native POST checks origin, account scope, session CSRF and current mode; GET and old stored links expose no PDF');

  await expect(download({body:'not multipart',extra:{'Content-Type':'text/plain'}}),415,'pdf_form_required');
  await expect(download({body:'bad multipart',extra:{'Content-Type':'multipart/form-data; boundary=missing'}}),400,'invalid_pdf_form');
  await expect(download({body:form({type:'text/plain'})}),415,'pdf_required');
  await expect(download({body:form({bytes:'<html>not a PDF</html>'})}),415,'pdf_required');
  await expect(download({body:form({bytes:'%PDF-1.7\npartial output'})}),422,'incomplete_pdf');
  await expect(download({body:form({bytes:pdf.subarray(0,pdf.length-9)})}),422,'incomplete_pdf');
  await expect(download({body:form({bytes:pdf.toString().replace(/startxref\n\d+/, 'startxref\n999999999')})}),422,'incomplete_pdf');
  await expect(download({body:form({bytes:pdf.toString().replace(/startxref\n\d+/, 'startxref\n10')})}),422,'incomplete_pdf');
  const duplicate = form();duplicate.append('csrf',account.csrf);
  await expect(download({body:duplicate}),400,'invalid_pdf_form');
  const extra = form();extra.append('unexpected','value');
  await expect(download({body:extra}),400,'invalid_pdf_form');
  const missing = form();missing.delete('pdf');
  await expect(download({body:missing}),400,'invalid_pdf_form');
  checks.push('Multipart parser rejects malformed, missing, duplicate and extra fields, incorrect media type, non-PDF content and incomplete PDF trailers/cross-reference offsets');

  const response = await expect(download(),200);
  assert.equal(response.headers.get('Content-Type'),'application/pdf');
  assert.equal(Number(response.headers.get('Content-Length')),pdf.byteLength);
  assert.equal(response.headers.get('Cache-Control'),'private, no-store');
  assert.equal(response.headers.get('X-Content-Type-Options'),'nosniff');
  assert.equal(response.headers.get('X-Nafs-Review-Scope'),account.scope);
  assert.equal(response.headers.get('X-Nafs-Review-Mode'),account.reviewMode);
  const disposition = response.headers.get('Content-Disposition');
  assert(disposition.startsWith('attachment; filename="document.pdf"; filename*=UTF-8'));
  assert.equal(decodeURIComponent(disposition.split("UTF-8''")[1]),'خطة علاجية (الثالث).pdf');
  assert.equal(digest(Buffer.from(await response.arrayBuffer())),digest(pdf));
  checks.push('Without any storage binding, response streams complete one-page PDF bytes with Arabic attachment filename and private no-store headers');

  // Exercise both formats emitted by the exact PDF library shipped to the
  // browser, including its default compressed cross-reference stream.
  const library = vm.createContext({Uint8Array,ArrayBuffer,DataView,TextEncoder,TextDecoder,setTimeout,clearTimeout});
  vm.runInContext(await fs.readFile(new URL('../static-snapshot/assets/vendor/pdf-lib.min.js',import.meta.url),'utf8'),library);
  for (const useObjectStreams of [true,false]) {
    const document = await library.PDFLib.PDFDocument.create();document.addPage();
    const generated = await document.save({useObjectStreams});
    const delivered = await expect(download({body:form({bytes:generated})}),200);
    assert.equal(digest(Buffer.from(await delivered.arrayBuffer())),digest(generated));
    await expect(download({body:form({bytes:generated.slice(0,-6)})}),422,'incomplete_pdf');
  }
  checks.push('Actual shipped pdf-lib output passes with xref tables and compressed xref streams; truncating either format fails');

  const tooLarge = new Uint8Array(24*1024*1024+1);tooLarge.set(new TextEncoder().encode('%PDF-'));
  await expect(download({body:form({bytes:tooLarge})}),413,'pdf_too_large');
  const oversizedBody = new Uint8Array(24*1024*1024+16385);
  await expect(download({body:oversizedBody,extra:{'Content-Type':'multipart/form-data; boundary=test'}}),413,'pdf_too_large');
  const reader = new ReadableStream({start(controller){controller.enqueue(oversizedBody);controller.close();}});
  await expect(download({body:reader,extra:{'Content-Type':'multipart/form-data; boundary=test'}}),413,'pdf_too_large');
  checks.push('PDF limit and streamed multipart-body limit reject excessive bytes before an attachment is returned');
  console.log(JSON.stringify({passed:checks.length,checks,scope:'Isolated real Miniflare native multipart handler checks with no storage. Actual browser/mobile receipt remains separate acceptance.'},null,2));
} finally {
  await mf.dispose();
}
