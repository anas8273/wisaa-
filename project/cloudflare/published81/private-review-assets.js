// Sites may dispatch a matching static asset before the Worker. Keep every
// packaged file away from product URLs so identity and the preserved public
// response transformations always run first.
export const REVIEW_ASSET_ROOT = '/__review81_static__';
// These bundled fonts and brand images contain no account data. Their parent
// gateway has already verified identity; loading them must not create/refresh
// teacher sessions once per image/font. HTML, JSON, scripts, PDFs and API paths
// deliberately remain on the ordinary account-aware product route.
export function isSharedReviewAssetPath(pathname) {
  return /^\/fonts\/[a-zA-Z0-9_-]+\.(?:woff2?|ttf|otf)$/.test(pathname)
    || /^\/brand\/[a-zA-Z0-9_-]+\.(?:svg|png|webp|jpe?g)$/.test(pathname)
    || ['/favicon.ico','/icon.svg'].includes(pathname);
}
export async function sharedReviewAssetResponse(request, env) {
  const path = new URL(request.url).pathname;
  if (!['GET','HEAD'].includes(request.method) || !isSharedReviewAssetPath(path) || !env.ASSETS) return null;
  const response = await env.ASSETS.fetch(request);
  const type = (response.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  const expected = path.startsWith('/fonts/')
    ? /^(?:font\/(?:woff2?|ttf|otf)|application\/(?:font-woff|x-font-ttf|vnd.ms-opentype|octet-stream))$/
    : /^image\/(?:svg\+xml|png|webp|jpeg|x-icon|vnd.microsoft.icon)$/;
  // A missing asset may receive an HTML fallback from the hosting service.
  // Never serve that HTML through this non-personal path.
  if (!response.ok || !expected.test(type)) {
    await response.body?.cancel();
    return null;
  }
  const headers = new Headers(response.headers);
  headers.delete('Set-Cookie');
  headers.set('Cache-Control','private, no-store');
  headers.set('X-Content-Type-Options','nosniff');
  headers.set('X-Robots-Tag','noindex, nofollow, noarchive');
  headers.set('Referrer-Policy','no-referrer');
  if (request.method==='HEAD') await response.body?.cancel();
  return new Response(request.method==='HEAD'?null:response.body,{status:response.status,statusText:response.statusText,headers});
}
// Match the original-path rules in cloudflare/headers.txt. The native asset
// service sees a namespaced pathname, so its old /classroom* and /terms* rules
// would otherwise stop matching after this routing repair.
const classroomPolicy="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
const termsPolicy="default-src 'self'; script-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
function originalHeaders(pathname, existing) {
  const headers=new Headers(existing);
  headers.set('X-Content-Type-Options','nosniff');
  headers.set('Referrer-Policy','strict-origin-when-cross-origin');
  headers.set('X-Robots-Tag','noindex, nofollow');
  headers.set('Cache-Control','public, max-age=0, must-revalidate');
  if(pathname.startsWith('/classroom')){
    headers.set('Referrer-Policy','no-referrer');headers.set('X-Frame-Options','DENY');
    headers.set('Content-Security-Policy',classroomPolicy);headers.set('Cache-Control','private, no-store');
  }else if(pathname.startsWith('/terms')){
    headers.set('Referrer-Policy','no-referrer');headers.set('X-Frame-Options','DENY');headers.set('Content-Security-Policy',termsPolicy);
  }
  return headers;
}
export function isPrivateAssetPath(pathname) {
  return pathname === REVIEW_ASSET_ROOT || pathname.startsWith(REVIEW_ASSET_ROOT + '/');
}
export function privateReviewAssets(binding) {
  return {
    async fetch(input, init) {
      const request = input instanceof Request && init === undefined ? input : new Request(input, init);
      const original = new URL(request.url);
      if (isPrivateAssetPath(original.pathname)) return new Response('Not found', {status: 404});
      const internal = new URL(original);
      internal.pathname = REVIEW_ASSET_ROOT + original.pathname;
      const response = await binding.fetch(new Request(internal, request));
      const headers = originalHeaders(original.pathname,response.headers);
      const location = response.headers.get('Location');
      if(location){
        const redirected = new URL(location, internal);
        if(redirected.origin === internal.origin && isPrivateAssetPath(redirected.pathname)){
          redirected.pathname = redirected.pathname.slice(REVIEW_ASSET_ROOT.length) || '/';
          headers.set('Location', redirected.href);
        }
      }
      return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
    },
  };
}
