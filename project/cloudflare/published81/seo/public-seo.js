const origin = 'https://upgrade-nafes.top';
const siteName = 'منصة نافس';
const imagePath = '/brand/nafes-share-v7.jpg';
const iconPath = '/brand/nafes-icon-96.png';
const homeScriptPath = '/nafes-public-app.js';
const imageAlt = 'شعار منصة نافس واسمها على خلفية بيضاء';
const homeTitleSelector = '#nafs-start-title';
const noindex = 'noindex, nofollow, noarchive';

const pages = new Map([
  ['/', {
    title: 'منصة نافس | التدريب على اختبارات نافس',
    description: 'تدريبات على اختبارات نافس في القراءة والرياضيات والعلوم للصف الثالث والسادس الابتدائي والثالث المتوسط، مع نماذج تدريبية وأوراق عمل للطباعة.',
  }],
  ['/create-test', {
    title: 'إنشاء اختبار تدريبي | منصة نافس',
    description: 'أنشئ اختبارًا تدريبيًا أو ورقة عمل من أسئلة نافس التدريبية. اختر الصف والمادة والمهارات، ثم عاين النموذج أو حلّه أو اطبعه.',
  }],
  ['/easy-help', {
    title: 'دليل استخدام منصة نافس',
    description: 'تعرّف على طريقة التدريب وإنشاء الاختبارات ومشاركة التكليفات ومتابعة النتائج في منصة نافس، مع إجابات عن الأسئلة الشائعة.',
  }],
  ['/suggestions', {
    title: 'اقتراحات التطوير وخارطة الطريق | منصة نافس',
    description: 'شاركنا اقتراحاتك لتطوير منصة نافس، صوّت لأهم الميزات المطلوبة، وتابع خارطة التطوير والتحديثات المنفذة.',
  }],
]);

const aliases = new Map([
  ['/index.html', '/'],
  ['/create-test.html', '/create-test'],
  ['/create-test/', '/create-test'],
  ['/help', '/easy-help'],
  ['/help.html', '/easy-help'],
  ['/help/', '/easy-help'],
  ['/easy-help/', '/easy-help'],
  ['/suggestions/', '/suggestions'],
  ['/subscribe/', '/subscribe'],
  ['/privacy', '/classroom-privacy'],
  ['/privacy/', '/classroom-privacy'],
]);

const classroomPreview = {
  title: 'تكليفات نافس | منصة نافس',
  description: 'افتح رابط التكليف للوصول إلى التدريب أو الاختبار الذي شاركه معك معلمك في منصة نافس.',
};

const sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n'
  + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
  + [...pages.keys()].map(path => `  <url><loc>${origin}${path}</loc></url>\n`).join('')
  + '</urlset>\n';
const robots = [
  'User-agent: *',
  'Disallow: /api/',
  'Disallow: /admin',
  'Disallow: /private/',
  'Disallow: /signin-with-chatgpt',
  'Disallow: /signout-with-chatgpt',
  'Disallow: /wisaa/admin',
  'Disallow: /wisaa/login',
  'Disallow: /wisaa/school',
  'Disallow: /wisaa/reports',
  'Disallow: /wisaa/teacher-tools',
  'Disallow: /wisaa/library',
  'Disallow: /wisaa/my',
  'Disallow: /wisaa/live/',
  'Disallow: /wisaa/exam',
  'Disallow: /wisaa/family',
  'Disallow: /wisaa/studio',
  'Disallow: /wisaa/review',
  'Disallow: /wisaa/analytics',
  'Disallow: /wisaa/grading',
  'Disallow: /wisaa/create/print',
  `Sitemap: ${origin}/sitemap.xml`,
  `Sitemap: ${origin}/wisaa/sitemap.xml`,
  '',
].join('\n');

function buildWisaaDomainRobots(publicOrigin) {
  return [
    'User-agent: *',
    'Allow: /wisaa',
    'Disallow: /api/',
    'Disallow: /admin',
    'Disallow: /private/',
    'Disallow: /wisaa/admin',
    'Disallow: /wisaa/login',
    'Disallow: /wisaa/school',
    'Disallow: /wisaa/reports',
    'Disallow: /wisaa/teacher-tools',
    'Disallow: /wisaa/library',
    'Disallow: /wisaa/my',
    'Disallow: /wisaa/live/',
    'Disallow: /wisaa/exam',
    'Disallow: /wisaa/family',
    'Disallow: /wisaa/studio',
    'Disallow: /wisaa/review',
    'Disallow: /wisaa/analytics',
    'Disallow: /wisaa/grading',
    'Disallow: /wisaa/create/print',
    `Sitemap: ${publicOrigin}/wisaa/sitemap.xml`,
    '',
  ].join('\n');
}

const seoAssets = new Map([
  ['/robots.txt', { body: robots, type: 'text/plain; charset=utf-8', maxAge: 3600 }],
  ['/sitemap.xml', { body: sitemap, type: 'application/xml; charset=utf-8', maxAge: 3600 }],
  [imagePath, { assetPath: imagePath, type: 'image/jpeg', maxAge: 31536000, immutable: true }],
  ['/brand/nafes-share-v1.jpg', { assetPath: '/brand/nafes-share-v1.jpg', type: 'image/jpeg', maxAge: 31536000, immutable: true }],
  [iconPath, { assetPath: iconPath, type: 'image/png', maxAge: 86400 }],
]);

const escapeHtml = value => value.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const meta = (attribute, name, value) => `<meta ${attribute}="${name}" content="${escapeHtml(value)}">`;
const remove = { element(element) { element.remove(); } };

function previewTags({ title, description }, url) {
  const image = origin + imagePath;
  return [
    meta('property', 'og:type', 'website'),
    meta('property', 'og:locale', 'ar_SA'),
    meta('property', 'og:site_name', siteName),
    meta('property', 'og:title', title),
    meta('property', 'og:description', description),
    meta('property', 'og:url', url),
    meta('property', 'og:image', image),
    meta('property', 'og:image:type', 'image/jpeg'),
    meta('property', 'og:image:width', '1200'),
    meta('property', 'og:image:height', '630'),
    meta('property', 'og:image:alt', imageAlt),
    meta('name', 'twitter:card', 'summary_large_image'),
    meta('name', 'twitter:title', title),
    meta('name', 'twitter:description', description),
    meta('name', 'twitter:image', image),
    meta('name', 'twitter:image:alt', imageAlt),
  ].join('\n');
}

function pageMetadata(response, path, method) {
  const page = pages.get(path);
  const headers = new Headers(response.headers);
  if (page) {
    headers.delete('X-Robots-Tag');
  } else {
    headers.set('X-Robots-Tag', noindex);
    headers.set('Cache-Control', 'private, no-store');
  }
  headers.delete('Content-Length');
  headers.delete('ETag');
  if (method === 'HEAD') return new Response(null, { status: response.status, headers });

  const canonical = page ? origin + path : null;
  const rewriter = new HTMLRewriter()
    .on('head meta[property^="og:" i]', remove)
    .on('head meta[name^="twitter:" i]', remove)
    .on('head meta[name="robots" i]', remove)
    .on('head', { element(element) {
      const robotsTag = page ? '' : meta('name', 'robots', noindex) + '\n';
      element.append('\n' + robotsTag + previewTags(page ?? classroomPreview, canonical ?? origin + '/classroom') + '\n', { html: true });
    } });

  if (page) {
    rewriter
      .on('head meta[name="description" i]', remove)
      .on('head link[rel~="canonical" i]', remove)
      .on('head link[rel~="icon" i]', remove)
      .on('head title', { element(element) { element.setInnerContent(page.title); } })
      .on('head', { element(element) {
        element.append(
          '\n' + meta('name', 'description', page.description)
          + `\n<link rel="canonical" href="${canonical}">\n<link rel="icon" type="image/png" sizes="96x96" href="${iconPath}">\n`,
          { html: true },
        );
      } });
  }

  if (path === '/') {
    const website = {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      url: canonical,
      name: siteName,
      alternateName: ['Upgrade Nafes', 'نافس'],
      inLanguage: 'ar-SA',
    };
    rewriter
      .on('head', { element(element) {
        element.append(`<script type="application/ld+json">${JSON.stringify(website)}</script>\n`, { html: true });
      } })
      .on('head script[src]', { element(element) {
        const src = new URL(element.getAttribute('src'), origin);
        if (src.origin === origin && src.pathname === '/app.js') {
          element.setAttribute('src', homeScriptPath + src.search);
        }
      } })
      .on(homeTitleSelector, { element(element) {
        element.setInnerContent('منصة نافس<br><span>تدريب على الاختبارات</span>', { html: true });
      } });
  }
  return rewriter.transform(new Response(response.body, { status: response.status, headers }));
}

async function serveHomeScript(worker, request, env, ctx, url) {
  const source = new URL('/app.js' + url.search, origin);
  const response = await worker.fetch(new Request(source, { method: request.method }), env, ctx);
  if (response.status !== 200) return response;

  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
  headers.delete('Content-Length');
  headers.delete('ETag');
  headers.delete('Content-Encoding');
  if (request.method === 'HEAD') return new Response(null, { headers });

  const script = await response.text();
  // Preserve the server title on the default view and the existing titles in the other views.
  const homeTitle = JSON.stringify(pages.get('/').title);
  const body = script.replace("document.title=viewTitles[view]+' | نافس';",
    `document.title=view==='home'?${homeTitle}:viewTitles[view]+' | نافس';`);
  return new Response(body, { headers });
}

const privatePages = new Set([
  '/classroom', '/classroom.html', '/admin', '/admin/activation', '/activation',
  '/plans', '/school-readiness', '/school-readiness.html', '/school-plan',
  '/teacher-bank', '/family', '/easy-school', '/easy-school.html',
  '/easy-reports', '/easy-reports.html',
]);

export function withPublicSeo(worker) {
  return {
    ...worker,
    async fetch(request, env, ctx) {
      const url = new URL(request.url);
      const path = url.pathname;
      const wisaaOrigin = String(env?.WISAA_PUBLIC_ORIGIN || '').trim().replace(/\/+$/, '');
      const isWisaaPublicHost = Boolean(
        url.origin !== origin && (
          (wisaaOrigin && url.origin === wisaaOrigin)
          || (url.protocol === 'https:' && (url.hostname === 'wisaa.sa' || url.hostname === 'www.wisaa.sa'))
        )
      );
      if (isWisaaPublicHost && ['GET', 'HEAD'].includes(request.method) && path === '/') {
        return Response.redirect(url.origin + '/wisaa' + url.search, 302);
      }
      if (isWisaaPublicHost && ['GET', 'HEAD'].includes(request.method) && path === '/robots.txt') {
        return new Response(request.method === 'HEAD' ? null : buildWisaaDomainRobots(url.origin), {
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'public, max-age=3600',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      }
      if (url.origin !== origin || !['GET', 'HEAD'].includes(request.method)) {
        return worker.fetch(request, env, ctx);
      }

      const alias = aliases.get(path);
      if (alias) return Response.redirect(origin + alias + url.search, 301);

      const asset = seoAssets.get(path);
      if (asset) {
        const headers = {
          'Content-Type': asset.type,
          'Cache-Control': `public, max-age=${asset.maxAge}${asset.immutable ? ', immutable' : ''}`,
          'X-Content-Type-Options': 'nosniff',
        };
        if (asset.assetPath) {
          if (!env?.ASSETS || typeof env.ASSETS.fetch !== 'function') {
            return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
          }
          const assetRes = await env.ASSETS.fetch(new Request(new URL(asset.assetPath, request.url), { method: request.method }));
          if (!assetRes.ok) {
            await assetRes.body?.cancel?.();
            return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
          }
          if (request.method === 'HEAD') {
            await assetRes.body?.cancel?.();
            return new Response(null, { status: 200, headers });
          }
          return new Response(assetRes.body, { status: 200, headers });
        }
        return new Response(request.method === 'HEAD' ? null : asset.body, { headers });
      }

      if (path === homeScriptPath) return serveHomeScript(worker, request, env, ctx, url);
      const response = await worker.fetch(request, env, ctx);
      const html = response.status === 200 && /^text\/html(?:;|$)/i.test(response.headers.get('Content-Type') ?? '');
      if (html && (pages.has(path) || privatePages.has(path))) {
        return pageMetadata(response, path, request.method);
      }
      return response;
    },
  };
}
