// Version-pinned OCR assets. Only the isolated worker may compile WebAssembly.
import {SECURITY_HEADERS} from './wisaa-http.mjs';
const ROOT='/assets/wisaa-visuals/vendor-ocr/7.0.0/';
const FILES=new Set(['tesseract.esm.min.js','worker.min.js','tesseract-core-lstm.wasm.js','tesseract-core-lstm.wasm','tesseract-core-simd-lstm.wasm.js','tesseract-core-simd-lstm.wasm','tesseract-core-relaxedsimd-lstm.wasm.js','tesseract-core-relaxedsimd-lstm.wasm','lang/ara.traineddata','lang/eng.traineddata','LICENSE-TESSERACT-JS.md','LICENSE-TESSERACT-CORE.txt','LICENSE-TESSDATA.txt','worker.min.js.LICENSE.txt','provenance.json']);
export async function routeOcrAsset(request,env) {
 const url=new URL(request.url),path=url.pathname.replace('/assets/assets/wisaa-visuals/','/assets/wisaa-visuals/');
 if(!path.startsWith('/assets/wisaa-visuals/vendor-ocr/'))return null;
 const name=path.startsWith(ROOT)?path.slice(ROOT.length):'';
 const headers={...SECURITY_HEADERS,'Cache-Control':'public, max-age=31536000, immutable'};
 if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{...headers,Allow:'GET, HEAD'}});
 if(!FILES.has(name)||!env?.ASSETS)return new Response(null,{status:404,headers:{...headers,'Cache-Control':'no-store'}});
 const response=await env.ASSETS.fetch(new Request(new URL(ROOT+name,url),{method:request.method}));
 if(!response.ok||/text\/html/i.test(response.headers.get('Content-Type')||'')){await response.body?.cancel();return new Response(null,{status:404,headers:{...headers,'Cache-Control':'no-store'}});}
 headers['Content-Type']=name.endsWith('.wasm')?'application/wasm':name.endsWith('.traineddata')?'application/octet-stream':name.endsWith('.js')?'application/javascript; charset=utf-8':name.endsWith('.json')?'application/json; charset=utf-8':'text/plain; charset=utf-8';
 headers['Content-Security-Policy']=name==='worker.min.js'?"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'":"default-src 'none'; sandbox";
 const etag=response.headers.get('ETag');if(etag)headers.ETag=etag;
 return new Response(request.method==='HEAD'?null:response.body,{status:response.status,headers});
}
