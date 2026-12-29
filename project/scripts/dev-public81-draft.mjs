// Local-only server for the canonical public81 draft. No Sites identity adapter,
// real credentials, deployment configuration, or production D1. Synthetic local
// fixtures require the explicit --teacher-qa flag and disposable storage.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {spawnSync} from 'node:child_process';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {localMobileQaRequest, mobileQaResponseHeaders, mobileQaHtml, wisaaViewportPage, MOBILE_QA_MARKER} from './local-mobile-qa.mjs';
import {snapshotPublic81Preview} from './local-preview-snapshot.mjs';
import {localTeacherQaBindings,createLocalTeacherQa} from './local-teacher-qa.mjs';
import {planSchoolFamilyStatements,schoolPortfolioStatements,teacherBankStatements,teacherStimuliStatements,teacherActivationStatements,suggestionsStatements,wisaaPlatformStatements,wisaaCompleteStatements,wisaaLifecycleStatements,wisaaCurrentStatements} from './generate-review81-schema.mjs';

const root = path.resolve(import.meta.dirname, '..');
process.chdir(root);
const help = `Local public81 draft (original Google-session kernel)
Usage: npm run dev -- [--host [HOST]] [--port PORT] [--static-snapshot DIR]
       npm start -- [--host [HOST]] [--port PORT]

PORT environment variable is supported; --port takes precedence.
Default: 0.0.0.0:8787. --host alone also selects 0.0.0.0.
dev builds first; start uses dist/public-draft already built.
Both copy worker + assets to .sites-runtime/public81-preview before serving,
so a later private packaging build cannot remove the running preview's assets.
An available static-snapshot/ is selected automatically when building.
--mobile-qa enables GET /qa-mobile.html for the local 320/360/390 width comparison.
--teacher-qa explicitly enables disposable local fixture identities at /qa-teacher.html.
--native-pdf enables the local Chromium print service for authorized school PDF downloads.
Set NAFES_PLAYWRIGHT_MODULE and CHROME_BIN when the tools are outside node_modules/PATH.
--plan-qa enables the school, family and manual plan routes on the disposable D1 database.
--teacher-bank-qa enables the private question bank on the disposable D1 database.
--activation-qa enables teacher activation codes on the disposable D1 database.
--qa-origin URL sets the exact local browser origin for that fixture runtime.
No real account is authenticated by that fixture and it is never bundled for hosting.
Only localhost, loopback IPs and the managed terminal.local preview alias are allowed.
Marked HTML responses allow same-origin framing only in this local runner.
Google login needs real OAuth configuration and is not simulated here.
`;
const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log(help);
  process.exit(0);
}
let portValue = process.env.PORT || '8787';
let host = '0.0.0.0';
let noBuild = false;
let mobileQa = false;
let teacherQa = false;
let planQa = false;
let activationQa = false;
let teacherBankQa = false;
let nativePdf = false;
let qaOrigin = process.env.WISAA_LOCAL_QA_ORIGIN;
let staticSnapshot;
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === '--') continue;
  // Node's listener already fails on an occupied port; never choose another.
  if (arg === '--strictPort') continue;
  if (arg === '--no-build') { noBuild = true; continue; }
  if (arg === '--mobile-qa') { mobileQa = true; continue; }
  if (arg === '--teacher-qa') { teacherQa = true; continue; }
  if (arg === '--plan-qa') { planQa = true; continue; }
  if (arg === '--activation-qa') { activationQa = true; continue; }
  if (arg === '--teacher-bank-qa') { teacherBankQa = true; continue; }
  if (arg === '--native-pdf') { nativePdf = true; continue; }
  if (arg === '--host') {
    host = args[i + 1] && !args[i + 1].startsWith('-') ? args[++i] : '0.0.0.0';
    continue;
  }
  if (arg.startsWith('--host=')) { host = arg.slice(7); continue; }
  if (arg === '--port' || arg === '--static-snapshot' || arg === '--qa-origin') {
    const value = args[++i];
    if (!value || value.startsWith('-')) throw Error(`Missing value for ${arg}`);
    if (arg === '--port') portValue = value;
    else if (arg === '--qa-origin') qaOrigin = value;
    else staticSnapshot = value;
    continue;
  }
  if (arg.startsWith('--port=')) { portValue = arg.slice(7); continue; }
  if (arg.startsWith('--static-snapshot=')) { staticSnapshot = arg.slice(18); continue; }
  throw Error(`Unknown option: ${arg}. Use --help.`);
}
if (!/^\d+$/.test(String(portValue)) || Number(portValue) < 1 || Number(portValue) > 65535) {
  throw Error('PORT/--port must be an integer from 1 to 65535.');
}
if (!host || /[\s/\\?#]/.test(host) || host.includes('://')) {
  throw Error('--host must be a hostname or IP address, without a URL scheme or path.');
}
const port = Number(portValue);
const exists = async file => fs.access(file).then(() => true, () => false);
if (!noBuild) {
  if (!staticSnapshot && await exists(path.join(root, 'static-snapshot/static-source.json'))) {
    staticSnapshot = 'static-snapshot';
  }
  const buildArgs = ['scripts/build-public81-draft.mjs'];
  if (staticSnapshot) buildArgs.push('--static-snapshot', staticSnapshot);
  const built = spawnSync(process.execPath, buildArgs, {cwd: root, stdio: 'inherit'});
  if (built.error) throw built.error;
  if (built.status !== 0) process.exit(built.status || 1);
}
const output = await snapshotPublic81Preview(root);
// This runner deliberately does not read .env, Wrangler bindings, or secrets.
const {Miniflare} = await import('miniflare');
const assets = path.join(output, 'assets');
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.pdf': 'application/pdf',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.webm': 'audio/webm', '.wav': 'audio/wav', '.m4a': 'audio/mp4',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
};
const assetMemCache = new Map();
function matchesEtag(request, etag) {
  const inm = request.headers.get('If-None-Match');
  return Boolean(inm && etag && (inm.trim() === '*' || inm.split(',').some(part => part.trim() === etag)));
}
async function assetResponse(request) {
  if (!['GET', 'HEAD'].includes(request.method)) return new Response('Method not allowed', {status: 405});
  let url, name;
  try { url = new URL(request.url); name = decodeURIComponent(url.pathname); }
  catch { return new Response('Bad path', {status: 400}); }
  if (/[\\\0]/.test(name)) return new Response('Bad path', {status: 400});
  const baseCandidates = name.endsWith('/') ? [name + 'index.html'] : path.extname(name) ? [name] : [name + '.html', name + '/index.html'];
  const candidates = name.startsWith('/assets/wisaa-visuals/') ? [...baseCandidates, name.slice('/assets'.length)] : baseCandidates;
  for (const candidate of candidates) {
    const file = path.resolve(assets, '.' + candidate);
    if (!file.startsWith(assets + path.sep)) return new Response('Not found', {status: 404});
    try {
      let cached = assetMemCache.get(file);
      if (!cached) {
        const bytes = await fs.readFile(file);
        const etag = `W/"${bytes.length.toString(36)}-${createHash('sha1').update(bytes).digest('base64url').slice(0, 12)}"`;
        cached = {bytes, etag};
        assetMemCache.set(file, cached);
      }
      const {bytes, etag} = cached;
      const ext = path.extname(file).toLowerCase();
      const isHtml = ext === '.html';
      const cacheControl = isHtml ? 'no-store' : (url.searchParams.has('v') || name.startsWith('/fonts/')) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600';
      if (!isHtml && matchesEtag(request, etag)) {
        return new Response(null, {status: 304, headers: {
          'ETag': etag,
          'Cache-Control': cacheControl,
          'X-Content-Type-Options': 'nosniff',
        }});
      }
      return new Response(request.method === 'HEAD' ? null : bytes, {headers: {
        'Content-Type': mime[ext] || 'application/octet-stream',
        'Content-Length': String(bytes.length),
        'Cache-Control': cacheControl,
        'X-Content-Type-Options': 'nosniff',
        ...(isHtml ? {} : {'ETag': etag}),
      }});
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR', 'EISDIR'].includes(error.code)) throw error;
    }
  }
  return new Response('Not found', {status: 404});
}
const displayHost = ['0.0.0.0', '::'].includes(host) ? 'localhost' : host;
const urlHost = displayHost.includes(':') && !displayHost.startsWith('[') ? `[${displayHost}]` : displayHost;
if (qaOrigin && !teacherQa) throw Error('--qa-origin requires --teacher-qa.');
const origin = qaOrigin || (teacherQa && process.env.SITES_MANAGED_LINUX_CONTAINER === '1'
  ? `http://127.0.0.1:${port}` : `http://${urlHost}:${port}`);
// The managed preview's returned browser URL may use a public loopback port
// different from the listener PORT. An explicit local origin configures the
// fixture's canonical identity; its strict same-origin/CSRF checks stay intact.
const qaPublicPort = teacherQa && qaOrigin && process.env.SITES_MANAGED_LINUX_CONTAINER === '1'
  ? Number(new URL(origin).port || (new URL(origin).protocol === 'https:' ? 443 : 80)) : port;
const nativePdfRenderer=nativePdf
  ? await (await import('./native-portfolio-renderer.mjs')).createNativePortfolioRenderer()
  : null;
const isLoopbackHost = ['127.0.0.1', 'localhost', '::1'].includes(host.toLowerCase());
const localOptInBindings = isLoopbackHost ? {
  ...(process.env.WISAA_LOCAL_MAIL_SINK === '1' ? {WISAA_LOCAL_MAIL_SINK: '1'} : {}),
  ...(process.env.WISAA_GOOGLE_REST_API === '1' ? {WISAA_GOOGLE_REST_API: '1'} : {}),
  ...(process.env.WISAA_RUNNER_MULTI_TEACHER === '1' ? {WISAA_RUNNER_MULTI_TEACHER: '1'} : {}),
  ...(process.env.WISAA_LOCAL_ALLOW_GEMINI === '1' ? {
    ...(process.env.GEMINI_API_KEY ? {GEMINI_API_KEY: process.env.GEMINI_API_KEY} : {}),
    ...(process.env.GEMINI_API_KEY_2 ? {GEMINI_API_KEY_2: process.env.GEMINI_API_KEY_2} : {}),
    ...(process.env.GEMINI_API_KEY_3 ? {GEMINI_API_KEY_3: process.env.GEMINI_API_KEY_3} : {}),
  } : {}),
} : {};
const allowLocalGeminiOutbound = isLoopbackHost && process.env.WISAA_LOCAL_ALLOW_GEMINI === '1';
const mf = new Miniflare({
  modules: [{type: 'ESModule', path: path.join(output, 'worker.js')}],
  compatibilityDate: '2026-05-22', compatibilityFlags: ['nodejs_compat'],
  host: '127.0.0.1', port: 0, cf: false, telemetry: {enabled: false},
  d1Databases: {DB: 'nafs-public81-local-draft-only'}, d1Persist: false,
  bindings: {CLASSROOM_ENABLED: '1', CLASSROOM_ORIGIN: origin,
    ...localTeacherQaBindings({enabled:teacherQa,origin,port:qaPublicPort}),
    ...(planQa?{CLASSROOM_PLANS_ENABLED:'1',CLASSROOM_SCHOOL_ENABLED:'1',CLASSROOM_FAMILY_ENABLED:'1'}:{}),
    ...(activationQa?{CLASSROOM_ACTIVATION_ENABLED:'1'}:{}),
    ...(teacherBankQa?{CLASSROOM_TEACHER_BANK_ENABLED:'1'}:{}),
    ...localOptInBindings},
  // External services are intentionally unavailable in the fixture runtime (except explicit opt-in Gemini API on loopback).
  ...(teacherQa?{outboundService:async req=>{
    if (allowLocalGeminiOutbound) {
      try {
        const u = new URL(req.url);
        if (u.protocol === 'https:' && u.hostname === 'generativelanguage.googleapis.com') {
          const reqBody = !['GET', 'HEAD'].includes(req.method) ? await req.arrayBuffer() : undefined;
          const outHeaders = new Headers(req.headers);
          outHeaders.delete('host');
          outHeaders.delete('content-length');
          return await fetch(u.href, {method: req.method, headers: outHeaders, ...(reqBody ? {body: reqBody} : {})});
        }
      } catch (err) {
        return new Response(JSON.stringify({error: 'local_gemini_outbound_error', message: String(err?.message || err)}), {status: 502, headers: {'Content-Type': 'application/json'}});
      }
    }
    return new Response('Local QA has no external service access',{status:503});
  }}:{}),
  serviceBindings: {ASSETS: assetResponse,...(teacherQa && !qaOrigin && host==='127.0.0.1' && process.env.WISAA_LOCAL_MODEL && process.env.WISAA_LOCAL_RUNTIME ?
    {WISAA_LOCAL_WRITER:(await import('./local-wisaa-assistant-v19.mjs')).makeWriter(process.env.WISAA_LOCAL_MODEL, process.env.WISAA_LOCAL_RUNTIME)}:{}),...(nativePdfRenderer?{NAFES_PORTFOLIO_PDF:nativePdfRenderer}:{})},
});
let server;
let closing = false;
async function close(code = 0) {
  if (closing) return;
  closing = true;
  if (server?.listening) {
    server.close();
    server.closeAllConnections();
  }
  await mf.dispose();
  process.exitCode = code;
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => close().catch(console.error));
try {
  const db = await mf.getD1Database('DB');
  const baseline = path.join(root, 'schema/baseline.sql');
  const baselineSql = await exists(baseline) ? await fs.readFile(baseline, 'utf8') : '';
  // Some handoffs contain a legacy site_* baseline, not the public schema.
  // Use a SQL baseline only when it actually contains the classroom schema.
  let schemaSource;
  if (/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"\[]?classroom_teachers\b/i.test(baselineSql)
    && /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"\[]?classroom_sessions\b/i.test(baselineSql)) {
    await db.exec(baselineSql);
    schemaSource = 'schema/baseline.sql';
  } else {
    const metadata = JSON.parse(await fs.readFile(path.join(root, 'cloudflare/published81/schema-metadata.json'), 'utf8'));
    const order = {table: 0, index: 1, trigger: 2};
    const definitions = metadata.result.flatMap(row => row.results || [])
      .filter(row => row.sql && !row.name.startsWith('sqlite_'))
      .sort((a, b) => (order[a.type] ?? 3) - (order[b.type] ?? 3));
    for (const row of definitions) await db.prepare(row.sql).run();
    schemaSource = 'cloudflare/published81/schema-metadata.json';
  }
  const additions = await fs.readFile(path.join(root, 'cloudflare/published81/public82-content.sql'), 'utf8');
  for (const sql of additions.split('--> statement-breakpoint').filter(sql => sql.trim())) await db.prepare(sql).run();
  for(const sql of await suggestionsStatements())await db.prepare(sql).run();
  for(const sql of await wisaaPlatformStatements())await db.prepare(sql).run();
  for(const sql of await wisaaCompleteStatements())await db.prepare(sql).run();
  for(const sql of await wisaaLifecycleStatements())await db.prepare(sql).run();
  for(const sql of await wisaaCurrentStatements())await db.prepare(sql).run();
  if(planQa){for(const sql of await planSchoolFamilyStatements())await db.prepare(sql).run();for(const sql of await schoolPortfolioStatements())await db.prepare(sql).run();}
  if(activationQa)for(const sql of await teacherActivationStatements())await db.prepare(sql).run();
  if(teacherBankQa){for(const sql of await teacherBankStatements())await db.prepare(sql).run();for(const sql of await teacherStimuliStatements())await db.prepare(sql).run();}
  const teacherQaRuntime=await createLocalTeacherQa({enabled:teacherQa,origin,port:qaPublicPort,db,
    dispatchFetch:mf.dispatchFetch.bind(mf),ephemeral:true,planQa});
  server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://' + (request.headers.host || `${urlHost}:${port}`));
      if (url.pathname === '/qa-teacher.html') await fs.writeFile(path.join(root,'.sites-runtime','wisaa-qa-last-request.json'),JSON.stringify({previewOnly:true,expectedOrigin:origin,requestOrigin:url.origin,teacherQa,port}));
      if (url.pathname === '/qa-mobile.html') {
        if (!localMobileQaRequest(url, request.method, mobileQa)) { response.writeHead(404); response.end('Not found'); return; }
        response.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "frame-ancestors 'none'"});
        response.end(request.method === 'HEAD' ? undefined : url.searchParams.get('single')==='1' ? wisaaViewportPage() : mobileQaHtml);
        return;
      }
      const headers = new Headers();
      for (let i = 0; i < request.rawHeaders.length; i += 2) headers.append(request.rawHeaders[i], request.rawHeaders[i + 1]);
      const chunks = [];
      let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > 32 * 1024 * 1024) { response.writeHead(413); response.end(); return; }
        chunks.push(chunk);
      }
      const dispatchUrl = new URL(url);
      // The kernel sees its ordinary URL; the iframe retains the actual route in location.
      if (localMobileQaRequest(url, request.method, mobileQa)) dispatchUrl.searchParams.delete(MOBILE_QA_MARKER);
      const body=!['GET','HEAD'].includes(request.method)?Buffer.concat(chunks):undefined;
      if (teacherQa && ['0.0.0.0', '::'].includes(host) && ['GET', 'HEAD'].includes(request.method)
        && url.pathname === '/qa-teacher.html' && !url.search
        && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname.toLowerCase())
        && url.origin !== origin) {
        response.writeHead(302, {Location: origin + '/qa-teacher.html', 'Cache-Control': 'no-store'});
        response.end();
        return;
      }
      const fixtureResponse=await teacherQaRuntime.handle(new Request(url,{method:request.method,headers,...(body?{body}:{})}));
      let result = fixtureResponse || await mf.dispatchFetch(dispatchUrl.href, {
        method: request.method, headers:teacherQaRuntime.requestHeaders(headers,{url}), redirect: 'manual',
        ...(body ? {body} : {}),
      });
      if (teacherQa && !fixtureResponse && request.method === 'GET' && result.status === 200
        && ['/classroom', '/classroom.html'].includes(url.pathname)
        && (result.headers.get('content-type') || '').includes('text/html')) {
        const htmlText = await result.text();
        const qaBar = '<aside class="nafs-local-qa-banner" aria-label="بوابة المعاينة المحلية">'
          + '<span>معاينة محلية بدون ربط Google خارجي — يمكنك الدخول فورًا بحساب تجريبي مفعّل (معلم / قائد مدرسة / مشرف / طالب):</span>'
          + `<a href="${origin}/qa-teacher.html">تبديل الدور والدخول التجريبي السريع ←</a></aside>`;
        const patchedHtml = htmlText.replace('<main id="workspace"', qaBar + '<main id="workspace"');
        const patchedHeaders = new Headers(result.headers);
        patchedHeaders.delete('content-length');
        result = new Response(patchedHtml, {status: result.status, headers: patchedHeaders});
      }
      const outputHeaders = mobileQaResponseHeaders(teacherQaRuntime.responseHeaders(result.headers,{url}), {url, method: request.method, enabled: mobileQa});
      for (const h of ['transfer-encoding', 'connection', 'keep-alive', 'mf-content-encoding', 'content-encoding']) outputHeaders.delete(h);
      const cookies = outputHeaders.getSetCookie();
      outputHeaders.delete('Set-Cookie');
      if (response.destroyed) {
        await result.body?.cancel().catch(() => {});
        return;
      }
      if (!result.body || request.method === 'HEAD') {
        await result.body?.cancel().catch(() => {});
        response.writeHead(result.status, {
          ...Object.fromEntries(outputHeaders), ...(cookies.length ? {'Set-Cookie': cookies} : {}),
        });
        response.end();
      } else if ((outputHeaders.get('content-type') || '').includes('text/event-stream')) {
        response.writeHead(result.status, {
          ...Object.fromEntries(outputHeaders), ...(cookies.length ? {'Set-Cookie': cookies} : {}),
        });
        await pipeline(Readable.fromWeb(result.body), response);
      } else {
        let buf = Buffer.from(await result.arrayBuffer());
        if (response.destroyed) return;
        const ct = String(outputHeaders.get('content-type') || '').toLowerCase();
        const acceptEnc = String(request.headers['accept-encoding'] || '');
        const compressible = result.status === 200 && buf.length >= 1024 && /\bgzip\b/i.test(acceptEnc)
          && /^(?:text\/|application\/(?:javascript|json|xml|manifest\+json)|image\/svg\+xml)/.test(ct);
        if (compressible) {
          buf = gzipSync(buf, {level: 6});
          outputHeaders.set('Content-Encoding', 'gzip');
          const vary = outputHeaders.get('Vary');
          outputHeaders.set('Vary', vary ? (/\baccept-encoding\b/i.test(vary) ? vary : vary + ', Accept-Encoding') : 'Accept-Encoding');
        }
        outputHeaders.set('Content-Length', String(buf.length));
        response.writeHead(result.status, {
          ...Object.fromEntries(outputHeaders), ...(cookies.length ? {'Set-Cookie': cookies} : {}),
        });
        response.end(buf);
      }
    } catch (error) {
      if (response.destroyed || request.aborted || error?.code === 'ERR_STREAM_PREMATURE_CLOSE' || error?.code === 'ECONNRESET') return;
      console.error('Local draft request failed:', error.message);
      if (response.headersSent) response.destroy(error);
      else { response.writeHead(500, {'Content-Type': 'text/plain; charset=utf-8'}); response.end('Local draft request failed.'); }
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
  server.on('error', error => { console.error(error.message); close(1).catch(console.error); });
  await fs.writeFile(path.join(root,'.sites-runtime','wisaa-preview-state.json'),JSON.stringify({previewOnly:true,startedAt:new Date().toISOString(),host,port,origin,teacherQa,mobileQa,sourceRoot:root}));
  console.log(JSON.stringify({localDraft: true, host, port, url: origin, previewSnapshot: path.relative(root, output), mobileQa: mobileQa ? origin + '/qa-mobile.html' : null,
    schemaSource, isolatedDatabase: true, databasePersists: false, originalGoogleAuth: true,
    googleConfigured: false, syntheticLocalIdentity:teacherQa,privateIdentityAdapter: false, productionBindings: false, published: false,nativePdf}));
} catch (error) {
  await close(1);
  throw error;
}
