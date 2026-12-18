import assert from 'node:assert/strict';
import {parse} from 'acorn';
import {localMobileQaRequest, mobileQaResponseHeaders, mobileQaHtml} from './local-mobile-qa.mjs';

const source = new Headers({
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'nonce-original'; frame-ancestors 'none'; form-action 'self'",
  'X-Frame-Options': 'DENY', 'Cache-Control': 'private', 'Set-Cookie': 'example=kept; HttpOnly',
});
const url = new URL('http://terminal.local:4173/create-test?__local_mobile_qa=1');
const options = {url, method: 'GET', enabled: true};
const transformed = mobileQaResponseHeaders(source, options);
assert.equal(transformed.get('X-Frame-Options'), 'SAMEORIGIN');
assert.equal(transformed.get('Content-Security-Policy'), "default-src 'self'; script-src 'self' 'nonce-original'; form-action 'self'; frame-ancestors 'self'");
assert.equal(transformed.get('Set-Cookie'), source.get('Set-Cookie'));
assert.equal(source.get('X-Frame-Options'), 'DENY');
assert.equal(transformed.get('X-Local-Mobile-QA'), 'same-origin-frame-only');
for (const variant of [
  {...options, enabled: false}, {...options, method: 'POST'},
  {...options, url: new URL('https://nafes.example/create-test?__local_mobile_qa=1')},
  {...options, url: new URL('http://terminal.local.evil.example/?__local_mobile_qa=1')},
  {...options, url: new URL('http://terminal.local:4173/create-test')},
  {...options, url: new URL('http://terminal.local:4173/create-test?__local_mobile_qa=0')},
]) assert.deepEqual([...mobileQaResponseHeaders(source, variant)], [...source]);
const json = new Headers(source); json.set('Content-Type', 'application/json');
assert.deepEqual([...mobileQaResponseHeaders(json, options)], [...json]);
for (const hostname of ['localhost', '127.0.0.1', '[::1]', 'terminal.local']) {
  assert(localMobileQaRequest(new URL(`http://${hostname}/qa-mobile.html`), 'GET', true));
}
assert(!localMobileQaRequest(new URL('http://terminal.local/qa-mobile.html'), 'DELETE', true));
assert.match(mobileQaHtml, /iframe width="360"/);
assert.match(mobileQaHtml, /iframe width="390"/);
assert.match(mobileQaHtml, /src="\/\?__local_mobile_qa=1"/);
assert.match(mobileQaHtml, /viewport:win.innerWidth/);
assert.doesNotMatch(mobileQaHtml, /setInterval\s*\(/);
assert.match(mobileQaHtml, /addEventListener\('load',\(\)=>measure\(frame\)\)/);
assert.match(mobileQaHtml, /getElementById\('measure'\)\.addEventListener\('click'/);
for (const match of mobileQaHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)) parse(match[1], {ecmaVersion: 'latest'});
console.log('Local mobile QA gates, unchanged headers, original-route frames and script syntax: PASS');
