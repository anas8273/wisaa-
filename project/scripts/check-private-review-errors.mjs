import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {mkdir,writeFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {review81Statements} from './generate-review81-schema.mjs';

const origin='https://private-review-errors.test',checks=[];
const identity={'oai-authenticated-user-id':'isolated-error-page-owner','oai-authenticated-user-email':'isolated-errors@example.test'};
const navigation={...identity,Accept:'text/html,application/xhtml+xml','Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document'};
const compiled=await build({stdin:{contents:`import {privateReviewFetch} from './cloudflare/published81/private-review-adapter.js';const actual={fetch(){throw Error('isolated-kernel-error-must-stay-private')}};export default{fetch(r,e,c){const h=new Headers(r.headers);const mode=h.get('x-isolated-fetch-mode');if(mode)h.set('Sec-Fetch-Mode',mode);h.delete('x-isolated-fetch-mode');return privateReviewFetch(new Request(r,{headers:h}),e,c,actual)}};`,resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'browser',external:['cloudflare:workers']});
const instances=[];
function instance(options){const mf=new Miniflare({cf:false,telemetry:{enabled:false},modules:true,script:compiled.outputFiles[0].text,compatibilityDate:'2026-05-22',...options});instances.push(mf);return mf;}
// Node/Miniflare transport forces Sec-Fetch-Mode: cors. Restore only this
// non-credential fixture header inside the isolated test worker.
function fixtureFetch(mf,url,options={}){
  const headers=new Headers(options.headers);
  if(headers.has('Sec-Fetch-Mode'))headers.set('x-isolated-fetch-mode',headers.get('Sec-Fetch-Mode'));
  return mf.dispatchFetch(url,{...options,headers});
}
function checkCommon(response,status){
  assert.equal(response.status,status);
  assert.equal(response.headers.get('Cache-Control'),'private, no-store');
  assert.equal(response.headers.get('X-Content-Type-Options'),'nosniff');
  assert.equal(response.headers.get('Referrer-Policy'),'no-referrer');
  assert.equal(response.headers.get('X-Robots-Tag'),'noindex, nofollow, noarchive');
  assert.equal(response.headers.get('Location'),null);
  assert.equal(response.headers.get('Set-Cookie'),null);
}
async function checkHtml(response,{retryAfter=null,body=true}={}){
  checkCommon(response,503);
  assert.match(response.headers.get('Content-Type')||'',/^text\/html; charset=utf-8$/);
  assert.equal(response.headers.get('Retry-After'),retryAfter);
  const csp=response.headers.get('Content-Security-Policy');
  assert.match(csp,/default-src 'none'/);
  assert.match(csp,/script-src 'none'/);
  assert.match(csp,/base-uri 'none'/);
  assert.match(csp,/frame-ancestors 'self' https:\/\/chatgpt\.com(?:;|$)/);
  const html=await response.text();
  if(!body){assert.equal(html,'');return '';}
  assert.match(html,/<html lang="ar" dir="rtl">/);
  assert.match(html,/<h1(?: [^>]+)?>المعاينة غير متاحة مؤقتًا<\/h1>/);
  assert.match(html,/إعادة المحاولة/);
  assert(!/<script|<iframe|<img|<link/i.test(html));
  for(const value of Object.values(identity))assert(!html.includes(value));
  assert(!html.includes('isolated-kernel-error-must-stay-private'));
  return html;
}

try{
  const missingDb=instance({bindings:{NAFS_REVIEW81_PRIVATE:'1'}});
  const first=await fixtureFetch(missingDb,origin+'/classroom',{headers:navigation});
  await checkHtml(first,{retryAfter:'60'});
  checks.push('Authenticated HTML navigation with missing DB returns an Arabic 503 recovery page, not raw JSON; security and Retry-After headers remain intact');

  const missingFlag=instance({d1Databases:{DB:'isolated-error-missing-flag'}});
  await checkHtml(await fixtureFetch(missingFlag,origin+'/create-test',{headers:{...navigation,'Sec-Fetch-Dest':'iframe'}}),{retryAfter:'60'});
  await checkHtml(await fixtureFetch(missingDb,origin+'/classroom',{method:'HEAD',headers:navigation}),{retryAfter:'60',body:false});
  checks.push('Missing runtime flag and authenticated ChatGPT iframe navigation receive the same bounded page; HEAD retains headers with no response body');

  for(const pathname of ['/api/classroom/me','/api/review/pdf','/api','/review-context','/review-mode','/easy-export.js','/styles.css','/questions.json','/fonts/arabic.woff2','/brand/logo.svg','/__review81_static__/extensionless','/assets/extensionless']){
    const response=await fixtureFetch(missingDb,origin+pathname,{headers:navigation});
    checkCommon(response,503);assert.equal(response.headers.get('Content-Type'),'application/json');
    assert.deepEqual(await response.json(),{error:'private_review_unavailable',message:'المعاينة غير جاهزة مؤقتًا. أعد المحاولة بعد قليل.'});
  }
  for(const override of [{Accept:'application/json'},{'Sec-Fetch-Dest':'script'},{'Sec-Fetch-Dest':'style'},{'Sec-Fetch-Dest':'empty','Sec-Fetch-Mode':'cors'},{Accept:'text/html;q=0, application/json'}]){
    const response=await fixtureFetch(missingDb,origin+'/classroom',{headers:{...navigation,...override}});
    assert.equal(response.headers.get('Content-Type'),'application/json');assert.equal((await response.json()).error,'private_review_unavailable');
  }
  for(const method of ['POST','PUT']){
    const response=await fixtureFetch(missingDb,origin+'/classroom',{method,headers:navigation});
    checkCommon(response,503);assert.equal(response.headers.get('Content-Type'),'application/json');assert.equal((await response.json()).error,'private_review_unavailable');
  }
  const anonymous=await fixtureFetch(missingDb,origin+'/classroom',{headers:{Accept:'text/html'}});
  checkCommon(anonymous,401);assert.equal(anonymous.headers.get('Content-Type'),'application/json');
  assert.equal((await anonymous.json()).error,'private_sign_in_required');
  checks.push('API, context, assets, scripts, styles, non-navigation fetches, HTML q=0 and mutation requests keep their JSON contract; missing identity stays 401 without an auth bypass or redirect');

  const kernel=instance({d1Databases:{DB:'isolated-error-kernel'},bindings:{NAFS_REVIEW81_PRIVATE:'1',REVIEW81_OWNER_EMAIL:identity['oai-authenticated-user-email']}});
  const db=await kernel.getD1Database('DB');
  for(const statement of (await review81Statements()).statements)await db.prepare(statement).run();
  await checkHtml(await fixtureFetch(kernel,origin+'/create-test',{headers:navigation}));
  const api=await fixtureFetch(kernel,origin+'/api/kernel-failure',{headers:navigation});
  checkCommon(api,503);assert.equal(api.headers.get('Content-Type'),'application/json');
  assert.deepEqual(await api.json(),{error:'private_review_unavailable',message:'تعذّر تحميل المعاينة الخاصة. أعد المحاولة.'});
  checks.push('A downstream kernel exception after real isolated D1 account initialization receives the recovery page only for a navigation; the internal error never enters the response');

  const {privateReviewErrorResponse}=await import('../cloudflare/published81/private-review-errors.js');
  const oddUrl=origin+'//outside.example/path?next=%22%3E%3Cscript%3Ealert(1)%3C/script%3E&x=1';
  const value={error:'private_review_unavailable',message:'<img src=x onerror="secret()"> & "الرسالة"'};
  const direct=privateReviewErrorResponse(new Request(oddUrl,{headers:navigation}),value,503,{'Cache-Control':'private, no-store'});
  const html=await direct.text();
  assert(!html.includes(value.message));assert(html.includes('&lt;img src=x onerror=&quot;secret()&quot;&gt; &amp; &quot;الرسالة&quot;'));
  const href=html.match(/<a class="retry" href="([^"]+)"/)[1].replaceAll('&amp;','&').replaceAll('&quot;','"').replaceAll('&#39;',"'").replaceAll('&lt;','<').replaceAll('&gt;','>');
  assert.equal(new URL(href).origin,origin);assert.equal(new URL(href).href,oddUrl);
  assert(!html.includes('<script>'));assert(!html.includes('oai-authenticated'));
  const head=privateReviewErrorResponse(new Request(origin+'/classroom',{method:'HEAD',headers:navigation}),value,503,{});
  assert.equal(head.body,null);assert.match(head.headers.get('Content-Type'),/^text\/html/);
  const legacy=privateReviewErrorResponse(new Request(origin+'/classroom',{headers:{Accept:'text/html'}}),value,503,{});
  assert.match(legacy.headers.get('Content-Type'),/^text\/html/);
  const apiHead=await fixtureFetch(missingDb,origin+'/api/classroom/me',{method:'HEAD',headers:navigation});
  checkCommon(apiHead,503);assert.equal(apiHead.headers.get('Content-Type'),'application/json');assert.equal(await apiHead.text(),'');
  checks.push('Messages and retry URLs are HTML escaped; a double-slash path cannot become an external retry target; browsers without Fetch Metadata headers remain supported; HTML and API HEAD have no body');

  const result={passed:true,evidenceType:'isolated-server',checks,limits:['This checks error rendering and response contracts, not the cause of a hosted failure, real browser login, or public release acceptance.']};
  if(process.argv[2]){const output=resolve(process.argv[2]);await mkdir(dirname(output),{recursive:true});await writeFile(output,JSON.stringify(result,null,2)+'\n');}
  console.log(JSON.stringify(result));
}finally{await Promise.all(instances.map(mf=>mf.dispose()));}
