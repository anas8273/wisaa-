// Recoverable navigation failures need a page the visitor can use. API clients
// and asset requests keep the original JSON contract, status and headers.
function htmlNavigation(request) {
  if (!['GET','HEAD'].includes(request.method)) return false;
  const destination=request.headers.get('Sec-Fetch-Dest');
  const mode=request.headers.get('Sec-Fetch-Mode');
  if (destination && !['document','iframe','frame'].includes(destination)) return false;
  if (mode && mode!=='navigate') return false;
  const acceptsHtml=(request.headers.get('Accept')||'').split(',').some(range=>{
    const [type,...parameters]=range.trim().toLowerCase().split(';').map(value=>value.trim());
    const quality=parameters.find(value=>value.startsWith('q='));
    return type==='text/html' && (!quality || (Number(quality.slice(2))>0 && Number(quality.slice(2))<=1));
  });
  if (!acceptsHtml) return false;
  let pathname;
  try { pathname=decodeURIComponent(new URL(request.url).pathname); } catch { return false; }
  if (/^\/(?:api|assets|fonts|brand|__review81_static__)(?:\/|$)/i.test(pathname)) return false;
  if (['/review-context','/review-mode'].includes(pathname)) return false;
  // A browser can navigate directly to a script or a stylesheet. Never turn
  // those failures into HTML, even if its navigation Accept header asks for it.
  const extension=pathname.match(/\.([^/.]+)\/?$/)?.[1].toLowerCase();
  return !extension || extension==='html';
}

const escapeHtml=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const errorPolicy="default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'self' https://chatgpt.com";

export function privateReviewErrorResponse(request,value,status,responseHeaders) {
  if (!htmlNavigation(request)) return Response.json(value,{status,headers:responseHeaders});
  const headers=new Headers(responseHeaders);
  headers.set('Content-Type','text/html; charset=utf-8');
  headers.set('Content-Security-Policy',errorPolicy);
  if (request.method==='HEAD') return new Response(null,{status,headers});
  const url=new URL(request.url);
  // Keep an absolute same-origin URL: a pathname beginning with // must never
  // become a network-path reference to another host. Do not reflect credentials.
  const retry=escapeHtml(url.origin+url.pathname+url.search);
  const message=escapeHtml(value.message||'تعذّر تحميل المعاينة الخاصة. أعد المحاولة بعد قليل.');
  const html=`<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>المعاينة غير متاحة مؤقتًا | نافس</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;min-height:100svh;background:#f5f9f7;color:#183d42;font:1.125rem/1.8 system-ui,-apple-system,"Segoe UI",sans-serif;display:grid;place-items:center;padding:24px}main{width:100%;max-width:620px;background:#fff;border:1px solid #d6e3de;border-radius:24px;padding:clamp(24px,6vw,48px);box-shadow:0 12px 40px #143b3e08}.brand{font-size:1.5rem;font-weight:800;color:#0d4b53;margin:0 0 24px}.label{display:inline-block;margin:0 0 12px;padding:3px 12px;border-radius:50px;background:#edf5f1;color:#3d5c51;font-size:.875rem}h1{font-size:clamp(1.625rem,5vw,2.125rem);line-height:1.5;margin:0 0 16px}p{margin:0 0 24px;overflow-wrap:anywhere}.retry{display:inline-flex;align-items:center;justify-content:center;min-height:48px;border-radius:12px;background:#0d4b53;color:#fff;padding:10px 24px;font-weight:700;text-decoration:none}.retry:hover{background:#113e44}.retry:focus-visible{outline:3px solid #975400;outline-offset:5px}@media(max-width:380px){body{padding:16px}.retry{width:100%}}@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto}}
</style>
</head>
<body><main aria-labelledby="review-error-title">
<p class="brand">نافس</p><p class="label">المعاينة الخاصة</p>
<h1 id="review-error-title">المعاينة غير متاحة مؤقتًا</h1>
<p>${message}</p>
<a class="retry" href="${retry}">إعادة المحاولة</a>
</main></body></html>`;
  return new Response(html,{status,headers});
}
