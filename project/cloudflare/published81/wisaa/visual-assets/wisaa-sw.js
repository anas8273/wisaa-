// Wisa'a Static Asset Service Worker (wisaa-static-20261229f).
// Strictly caches ONLY static assets under /assets/wisaa-visuals/, /wisaa/*.{css,js,svg}, and /fonts/.
// /api/* is ALWAYS network-only (never intercepted); HTML navigations are strictly network-first.
const CACHE_NAME = 'wisaa-static-20261229f';
const STATIC_ASSET_RE = /\.(?:css|js|mjs|woff2|ttf|webp|png|svg|webmanifest)$/i;
const PRECACHE_URLS = [
  '/fonts/arabic-400.woff2',
  '/fonts/arabic-700.woff2',
  '/wisaa/wisaa-ui.css?v=20261229f',
  '/wisaa/wisaa-app.css?v=20261229f',
  '/wisaa/wisaa-client.js?v=20261229f&surface=author',
  '/wisaa/wisaa-shell.js?v=20261229f',
  '/assets/wisaa-visuals/wisaa-theme-boot.js?v=20261229f',
  '/assets/wisaa-visuals/wisaa-ui-kit.js?v=20261229f',
  '/assets/wisaa-visuals/wisaa-import-ui.js?v=20261229f',
  '/assets/wisaa-visuals/wisaa-forms-ui.js?v=20261229f',
  '/assets/wisaa-visuals/wisaa-draft-sync-ui.js?v=20261229f',
];

const OFFLINE_HTML = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>لا يوجد اتصال — وِساع</title>
<style>
@font-face{font-family:'WisaaArabic';src:url('/fonts/arabic-400.woff2') format('woff2');font-weight:400;font-display:swap}
@font-face{font-family:'WisaaArabic';src:url('/fonts/arabic-700.woff2') format('woff2');font-weight:700;font-display:swap}
body{margin:0;min-block-size:100vh;display:grid;place-items:center;padding:24px;background:#F8FAFC;color:#0A1628;font-family:'WisaaArabic',system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;text-align:center}
main{max-inline-size:440px;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:18px;padding:30px 26px;box-shadow:0 14px 36px rgba(10,22,40,.08)}
.badge{display:inline-block;padding:4px 12px;border-radius:999px;background:#ECFDF5;color:#047857;font-size:.82rem;font-weight:700;margin-bottom:12px}
h1{margin:0 0 8px;font-size:1.35rem;color:#0A1628}p{margin:0 0 20px;color:#475569;line-height:1.75}
a{display:inline-block;padding:11px 22px;border-radius:12px;background:#1D4ED8;color:#FFFFFF;text-decoration:none;font-weight:700}
@media(prefers-color-scheme:dark){body{background:#060B18;color:#F8FAFC}main{background:#0E172A;border-color:rgba(148,163,184,.2)}h1{color:#F8FAFC}p{color:#CBD5E1}.badge{background:rgba(16,185,129,.16);color:#34D399}}
</style>
</head>
<body><main><span class="badge">وضع عدم الاتصال · وِساع</span><h1>لا يوجد اتصال بالإنترنت</h1><p>تعذّر تحميل هذه الصفحة الآن. تأكد من اتصالك بالشبكة ثم أعد المحاولة — مسوداتك المحلية محفوظة بأمان على جهازك.</p><a href="/wisaa/home">إعادة المحاولة</a></main></body></html>`;

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => Promise.allSettled(PRECACHE_URLS.map(u => cache.add(u))))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('wisaa-static-') && k !== CACHE_NAME).map(k => caches.delete(k))))
      .catch(() => {})
      .then(() => self.clients.claim())
  );
});

function isCacheableStatic(url) {
  const p = url.pathname;
  if (p === '/wisaa/sw.js' || p.endsWith('/wisaa-archive-data.js')) return false;
  if (p === '/wisaa/create-wizard-data.json') return true;
  if (p.startsWith('/assets/wisaa-visuals/') || p.startsWith('/fonts/')) return STATIC_ASSET_RE.test(p);
  if (p.startsWith('/wisaa/') && /\.(?:css|js|mjs|svg)$/i.test(p)) return true;
  return false;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Strictly network-only for all API requests (never intercept or cache).
  if (url.pathname.startsWith('/api/')) return;

  // Never serve yesterday's withdrawn references from the application cache.
  if (url.pathname.endsWith('/wisaa-archive-data.js')) {
    event.respondWith(fetch(req,{cache:'no-store'}));
    return;
  }
  // Cache-first ONLY for static assets and fonts.
  // Immutable versioned query-string assets and fonts return directly from CACHE_NAME without
  // redundant background network revalidation on warm navigations.
  if (isCacheableStatic(url)) {
    const isImmutable = url.searchParams.has('v') || url.pathname.startsWith('/fonts/');
    event.respondWith(
      caches.open(CACHE_NAME).then(async cache => {
        const cached = await cache.match(req);
        if (cached && isImmutable) return cached;
        const networkPromise = fetch(req).then(res => {
          const ct = (res.headers.get('Content-Type') || '').toLowerCase();
          if (res.ok && res.type === 'basic' && !ct.includes('text/html')) {
            cache.put(req, res.clone()).catch(() => {});
          }
          return res;
        }).catch(() => null);
        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }
        const net = await networkPromise;
        return net || new Response('', {status: 504, statusText: 'Offline'});
      }).catch(() => fetch(req))
    );
    return;
  }

  // Strictly network-first for HTML navigations (never serve stale HTML on live connections).
  const accept = req.headers.get('Accept') || '';
  if (req.mode === 'navigate' || accept.includes('text/html')) {
    event.respondWith(
      fetch(req).catch(() => new Response(OFFLINE_HTML, {
        status: 503,
        headers: {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'},
      }))
    );
  }
});
