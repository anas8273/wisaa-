// Wisa'a feature router: dispatches app-shell feature modules (pages, assets, APIs).
// Each feature module exports:
//   assets: {[path]: {type, body}}                       static same-origin assets (CSS/JS)
//   renderPage(path, url, {request, env, ctx, helpers}): string|Response|null|Promise  full HTML (via appLayout), a Response (custom status), or null
//   handleApi(request, env, ctx, helpers): Response|null  /api/wisaa/<feature>/* endpoints
// Features run BEFORE the legacy page map so they may own /wisaa and /wisaa/language-lab.
import shellJs from './wisaa-shell.js?raw';
import { CLIENT_MATH_INIT } from './doc-math-qr.mjs';
import * as catalog from './feature-catalog.mjs';
import * as create from './feature-create.mjs';
import * as wordlab from './feature-wordlab.mjs';
import * as site from './feature-site.mjs';
import * as blueprint from './feature-blueprint.mjs';
import * as review from './feature-review.mjs';
import * as audioStudio from './audio-studio.mjs';
import * as initiatives from './feature-initiatives.mjs';

const FEATURES = [site, catalog, create, wordlab, blueprint, review, audioStudio, initiatives];
const CORE_ASSETS = {
  '/wisaa/wisaa-shell.js': {type: 'application/javascript; charset=utf-8', body: CLIENT_MATH_INIT + '\n' + shellJs},
};

function assetEtag(body) {
  const s = typeof body === 'string' ? body : '';
  let h1 = 0x811c9dc5, h2 = 0x9e3779b9;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return `W/"${s.length.toString(36)}-${h1.toString(36)}-${h2.toString(36)}"`;
}

function serveStaticAsset(request, asset, securityHeaders) {
  const etag = assetEtag(asset.body);
  const headers = {...securityHeaders, 'Content-Type': asset.type, 'Cache-Control': 'public, max-age=300', ETag: etag};
  const inm = request.headers.get('If-None-Match');
  if (inm && (inm === '*' || inm.split(',').some(p => p.trim() === etag))) {
    return new Response(null, {status: 304, headers});
  }
  return new Response(request.method === 'HEAD' ? null : asset.body, {headers});
}

export async function routeWisaaApp(request, env, ctx, helpers) {
  const url = new URL(request.url);
  const path = url.pathname.length > 7 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  const method = request.method;
  if (method === 'GET' || method === 'HEAD') {
    const core = CORE_ASSETS[path];
    if (core) return serveStaticAsset(request, core, helpers.SECURITY_HEADERS);
    for (const f of FEATURES) {
      const a = f.assets?.[path];
      if (a) return serveStaticAsset(request, a, helpers.SECURITY_HEADERS);
    }
    if (path.startsWith('/wisaa')) {
      for (const f of FEATURES) {
        // renderPage may return an HTML string, a full Response (custom status/headers), or a Promise of either.
        const out = await f.renderPage?.(path, url, {request, env, ctx, helpers});
        if (out instanceof Response) return out;
        if (out) {
          let html = String(out);
          const v = helpers.ASSET_VER || '20261229a';
          if (path === '/wisaa/create' && !html.includes('wisaa-import-ui.js')) {
            html = html.replace('</head>', `<link rel="modulepreload" href="/wisaa/question-plan.mjs?v=${v}"><link rel="modulepreload" href="/wisaa/google-draft.mjs?v=${v}"></head>`)
              .replace('</body>', `<script src="/assets/wisaa-visuals/wisaa-import-ui.js?v=${v}" defer fetchpriority="low"></script><script src="/assets/wisaa-visuals/wisaa-forms-ui.js?v=${v}" defer fetchpriority="low"></script></body>`);
          } else if (path === '/wisaa/login' && !html.includes('wisaa-admin.js')) {
            html = html.replace('</head>', `<link rel="stylesheet" href="/assets/wisaa-visuals/wisaa-admin.css?v=${v}"></head>`)
              .replace('</body>', `<script src="/assets/wisaa-visuals/wisaa-admin.js?v=${v}" defer></script></body>`);
          } else if (path === '/wisaa' || path === '/wisaa/') {
            html = html.replace(/<script src="\/wisaa\/wisaa-client\.js\?v=[^"]+" defer><\/script>\s*/, '');
          } else if (path === '/wisaa/library') {
            html = html
              .replace('<span class="wc-guest" id="wc-guest"></span>', '<span class="wc-guest" id="wc-guest">حفظ محلي على هذا الجهاز</span>')
              .replace('id="wc-lib-empty" hidden>', 'id="wc-lib-empty"><span class="wisaa-empty-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 10h8"/><path d="M8 14h5"/></svg></span>')
              .replace(/wisaa-client\.js\?v=([^"&]+)"/, 'wisaa-client.js?v=$1&amp;surface=author"')
              .replace('</head>', '<style>.wc-guest{min-block-size:28px;display:inline-flex;align-items:center}.wc-lib-note{content-visibility:auto;contain-intrinsic-block-size:auto 160px}</style></head>');
          }
          return helpers.htmlRes(html);
        }
      }
    }
  }
  if (path.startsWith('/api/wisaa/')) {
    for (const f of FEATURES) {
      const res = await f.handleApi?.(request, env, ctx, helpers);
      if (res) return res;
    }
  }
  return null;
}
