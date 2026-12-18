import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createAcceptancePreview } from '../cloudflare/acceptance-preview/gateway.mjs';

const origin = 'https://nafes-acceptance-test.example-account.workers.dev';
const key = randomBytes(32).toString('hex');
const env = { PREVIEW_ORIGIN: origin, CLASSROOM_ORIGIN: origin, PREVIEW_ACCESS_KEY: key };
const context = {};
const calls = [];
const canonical = {
  async fetch(request, bindings, ctx) {
    assert.equal(this, canonical);
    assert.equal(bindings.CLASSROOM_ORIGIN, origin);
    assert.equal(ctx, context);
    calls.push({ request, body: request.method === 'POST' ? await request.text() : null });
    if (new URL(request.url).pathname === '/api/classroom/auth/callback') {
      const headers = new Headers({ Location: '/classroom.html' });
      headers.append('Set-Cookie', '__Host-nafs_teacher=teacher-fixture; Path=/; Secure; HttpOnly; SameSite=Lax');
      headers.append('Set-Cookie', '__Host-nafs_oauth=; Path=/; Secure; HttpOnly; Max-Age=0');
      return new Response(null, { status: 303, headers });
    }
    if (new URL(request.url).pathname === '/delegate-failure') throw Error('private internal failure');
    if (['/activation', '/admin', '/admin/activation', '/non-activation'].includes(new URL(request.url).pathname)) return new Response('activation', {
      headers: { 'Referrer-Policy': 'same-origin' },
    });
    if (new URL(request.url).pathname.endsWith('.pdf')) {
      return new Response(new Uint8Array([37, 80, 68, 70]), {
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': 'attachment; filename="fixture.pdf"',
          'Cache-Control': 'public, max-age=60',
          'CDN-Cache-Control': 'max-age=60',
          'Cloudflare-CDN-Cache-Control': 'max-age=60',
        },
      });
    }
    return new Response(request.method === 'HEAD' ? null : 'canonical result', { status: 200 });
  },
};
const gateway = createAcceptancePreview(canonical);
const accessPath = '/__preview/access';
const formType = 'application/x-www-form-urlencoded';
const visit = (path, init, bindings = env) =>
  gateway.fetch(new Request(new URL(path, origin), init), bindings, context);
const unlock = (body = 'key=' + key, options = {}) => visit(accessPath + (options.search || ''), {
  method: 'POST',
  headers: { Origin: origin, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': formType, ...options.headers },
  body,
  ...(body instanceof ReadableStream ? { duplex: 'half' } : {}),
}, options.env);

function assertPrivate(response, referrer = 'no-referrer') {
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(response.headers.get('cdn-cache-control'), 'no-store');
  assert.equal(response.headers.get('cloudflare-cdn-cache-control'), 'no-store');
  assert.equal(response.headers.get('referrer-policy'), referrer);
  assert.match(response.headers.get('x-robots-tag'), /noindex/);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
}

for (const bad of [
  {},
  { ...env, CLASSROOM_ORIGIN: 'https://upgrade-nafes.top' },
  { ...env, PREVIEW_ORIGIN: origin + '/' },
  { ...env, PREVIEW_ORIGIN: origin + ':443' },
  { ...env, PREVIEW_ORIGIN: origin.replace(/^https/, 'http') },
  { ...env, PREVIEW_ORIGIN: 'https://other.example.com', CLASSROOM_ORIGIN: 'https://other.example.com' },
  { ...env, PREVIEW_ORIGIN: 'https://upgrade-nafes-preview.example-account.workers.dev',
    CLASSROOM_ORIGIN: 'https://upgrade-nafes-preview.example-account.workers.dev' },
]) {
  assert.equal((await visit(accessPath, {}, bad)).status, 404);
}
for (const invalid of [undefined, 'tiny', 'f'.repeat(64), 'z'.repeat(64)]) {
  const response = await visit(accessPath, {}, { ...env, PREVIEW_ACCESS_KEY: invalid });
  assert.equal(response.status, 503);
  assertPrivate(response);
}
assert.equal((await visit('https://another.example-account.workers.dev/classroom')).status, 404);
const privateDomain = 'https://acceptance.upgrade-nafes.top';
assert.equal((await visit(privateDomain + accessPath, {}, {
  ...env, PREVIEW_ORIGIN: privateDomain, CLASSROOM_ORIGIN: privateDomain,
})).status, 200);
for (const publicOrigin of ['https://upgrade-nafes.top', 'https://www.upgrade-nafes.top']) {
  assert.equal((await visit(publicOrigin + accessPath, {}, {
    ...env, PREVIEW_ORIGIN: publicOrigin, CLASSROOM_ORIGIN: publicOrigin,
  })).status, 404);
}
assert.equal(calls.length, 0);

const gate = await visit('/classroom', { headers: { 'Sec-Fetch-Dest': 'document' } });
assert.equal(gate.status, 303);
assert.equal(gate.headers.get('location'), accessPath);
assertPrivate(gate);
for (const path of ['/', '/create-test', '/admin/activation/unknown']) {
  const response = await visit(path, { headers: { 'Sec-Fetch-Dest': 'document' } });
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), accessPath);
}
for (const path of ['/activation', '/admin', '/admin/activation']) {
  const search = '?continue=' + encodeURIComponent(path);
  const response = await visit(path + '?ignored=fixture', { headers: { Accept: 'text/html' } });
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), accessPath + search);
  assertPrivate(response);
  const form = await visit(accessPath + search);
  assert.equal(form.status, 200);
  assert((await form.text()).includes('action="' + accessPath + search + '"'));
  const incorrect = await unlock('key=' + 'f'.repeat(64), { search });
  assert.equal(incorrect.status, 401);
  assert(!incorrect.headers.has('set-cookie'));
  assert((await incorrect.text()).includes('action="' + accessPath + search + '"'));
  const completed = await unlock(undefined, { search });
  assert.equal(completed.status, 303);
  assert.equal(completed.headers.get('location'), path);
  assert.match(completed.headers.get('set-cookie'), /^__Host-nafs_preview=/);
  assert.equal((await visit(path)).status, 401);
}
for (const search of [
  '?continue=https://evil.example/',
  '?continue=%2F%2Fevil.example%2F',
  '?continue=%2Fadmin%2F..%2Factivation',
  '?continue=%2Factivation%3Fkey%3Dfixture',
  '?continue=%2Fadmin%23report',
  '?continue=%2Fadmin%0D%0ALocation%3A%2Fevil',
  '?continue=%2Fadmin&continue=%2Factivation',
  '?continue=%2Fadmin&unknown=fixture',
  '?continue=',
]) {
  assert.equal((await visit(accessPath + search)).status, 400);
  const response = await unlock(undefined, { search });
  assert.equal(response.status, 400);
  assert(!response.headers.has('location'));
  assert(!response.headers.has('set-cookie'));
}
const login = await visit(accessPath);
assert.equal(login.status, 200);
assertPrivate(login, 'same-origin');
const page = await login.text();
assert.match(page, /معاينة نافس الخاصة/);
assert.match(page, /name="key" type="password"/);
assert.doesNotMatch(page, new RegExp(key));
assert.match(login.headers.get('content-security-policy'), /frame-ancestors 'none'/);
assert.equal(await (await visit(accessPath, { method: 'HEAD' })).text(), '');

for (const path of ['/classroom.js', '/style.css', '/vault/key.pdf', '/assets/paper.pdf',
  '/api/classroom/me', '/api/classroom/auth/callback?state=fixture&code=unused']) {
  const response = await visit(path, { headers: { 'Sec-Fetch-Dest': 'script' } });
  assert.equal(response.status, 401);
  assertPrivate(response);
}
assert.equal((await visit('/__preview/other')).status, 404);
assert.equal((await visit(accessPath, { method: 'PUT' })).status, 405);
assert.equal((await visit(accessPath, { method: 'DELETE' })).headers.get('allow'), 'GET, HEAD, POST');
assert.equal((await visit('/api/classroom/auth/start', { method: 'POST' })).status, 401);
assert.equal((await visit('/classroom.js?key=' + key)).status, 401);
assert.equal(calls.length, 0);

assert.equal((await unlock(undefined, { headers: { Origin: 'https://another.example-account.workers.dev' } })).status, 403);
assert.equal((await unlock(undefined, { headers: { 'Sec-Fetch-Site': 'same-site' } })).status, 403);
assert.equal((await unlock(undefined, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
assert.equal((await unlock(undefined, { headers: { 'Content-Type': 'application/json' } })).status, 415);
assert.equal((await unlock(undefined, { headers: { 'Content-Encoding': 'gzip' } })).status, 415);
assert.equal((await unlock(undefined, { search: '?key=' + key })).status, 400);
assert.equal((await unlock('key=' + key + '&key=' + key)).status, 400);
assert.equal((await unlock('pass=' + key)).status, 400);
assert.equal((await unlock('key=' + 'f'.repeat(300), { headers: { 'Content-Length': '304' } })).status, 413);
const oversized = new ReadableStream({ start(controller) {
  controller.enqueue(new TextEncoder().encode('key=' + 'f'.repeat(200)));
  controller.enqueue(new TextEncoder().encode('f'.repeat(100)));
  controller.close();
} });
assert.equal((await unlock(oversized)).status, 413);
const wrong = await unlock('key=' + 'f'.repeat(64));
assert.equal(wrong.status, 401);
assert.equal(wrong.headers.get('set-cookie'), null);
assertPrivate(wrong, 'same-origin');
assert.equal(calls.length, 0);

const success = await unlock();
assert.equal(success.status, 303);
assert.equal(success.headers.get('location'), '/classroom');
assertPrivate(success);
const cookie = success.headers.get('set-cookie');
assert.match(cookie, /^__Host-nafs_preview=\d{10}\.[a-f0-9]{32}\.[a-f0-9]{64}; Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=28800$/);
assert.doesNotMatch(cookie, new RegExp(key));
const bearer = cookie.split(';', 1)[0];
const [expiry, nonce, signature] = bearer.slice('__Host-nafs_preview='.length).split('.');
for (const invalid of [
  '__Host-nafs_preview=' + key,
  '__Host-nafs_preview=' + expiry + '.' + nonce + '.' + (signature[0] === 'f' ? '0' : 'f') + signature.slice(1),
  '__Host-nafs_preview=' + (Number(expiry) + 1) + '.' + nonce + '.' + signature,
  bearer + '; ' + bearer,
]) {
  const response = await visit('/classroom.js', { headers: { Cookie: invalid } });
  assert.equal(response.status, 401);
}
const rotated = await visit('/classroom.js', { headers: { Cookie: bearer } }, { ...env, PREVIEW_ACCESS_KEY: randomBytes(32).toString('hex') });
assert.equal(rotated.status, 401);
const otherOrigin = 'https://nafes-acceptance-other.example-account.workers.dev';
assert.equal((await visit(otherOrigin + '/classroom.js', { headers: { Cookie: bearer } }, {
  ...env, PREVIEW_ORIGIN: otherOrigin, CLASSROOM_ORIGIN: otherOrigin,
})).status, 401);
const originalNow = Date.now;
try {
  Date.now = () => Number(expiry) * 1000;
  assert.equal((await visit('/classroom.js', { headers: { Cookie: bearer } })).status, 401);
} finally {
  Date.now = originalNow;
}
assert.equal(calls.length, 0);

const callbackPath = '/api/classroom/auth/callback?state=fixture&code=one-time';
const callback = await visit(callbackPath, {
  headers: { Cookie: '__Host-nafs_oauth=oauth-fixture; ' + bearer, 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Dest': 'document' },
});
assert.equal(callback.status, 303);
assert.equal(callback.headers.get('location'), '/classroom.html');
assert.equal(callback.headers.getSetCookie().length, 2);
assertPrivate(callback);
assert.equal(calls.at(-1).request.url, origin + callbackPath);
assert.equal(calls.at(-1).request.headers.get('cookie'), '__Host-nafs_oauth=oauth-fixture');

const pdf = await visit('/assets/paper.pdf', { headers: { Cookie: bearer } });
assert.equal(pdf.status, 200);
assertPrivate(pdf);
assert.equal(pdf.headers.get('content-disposition'), 'attachment; filename="fixture.pdf"');
assert.equal(await pdf.text(), '%PDF');
assert.equal(calls.at(-1).request.headers.get('cookie'), null);

const teacherRequest = await visit('/api/classroom/assignments', {
  method: 'POST',
  body: '{"title":"fixture"}',
  headers: { Origin: origin, Cookie: bearer + '; __Host-nafs_teacher=teacher-fixture', 'X-CSRF-Token': 'canonical-csrf-fixture' },
});
assert.equal(teacherRequest.status, 200);
assert.equal(calls.at(-1).body, '{"title":"fixture"}');
assert.equal(calls.at(-1).request.headers.get('x-csrf-token'), 'canonical-csrf-fixture');
assert.equal(calls.at(-1).request.headers.get('cookie'), '__Host-nafs_teacher=teacher-fixture');
assertPrivate(teacherRequest);
const delegateError = await visit('/delegate-failure', { headers: { Cookie: bearer } });
assert.equal(delegateError.status, 503);
assert.equal(await delegateError.text(), 'Preview unavailable');
assertPrivate(delegateError);
assertPrivate(await visit('/activation', { headers: { Cookie: bearer } }), 'same-origin');
assertPrivate(await visit('/admin', { headers: { Cookie: bearer } }), 'same-origin');
assertPrivate(await visit('/admin/activation', { headers: { Cookie: bearer } }), 'same-origin');
assertPrivate(await visit('/non-activation', { headers: { Cookie: bearer } }));

console.log('Acceptance preview gateway passed host and secret isolation, allowlisted continuation, bounded form, CSRF, token expiry and forgery, OAuth navigation, PDF and response security.');
