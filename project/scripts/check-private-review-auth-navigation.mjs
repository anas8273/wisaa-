import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {createHash} from 'node:crypto';
import * as nativeClient from '../cloudflare/published81/private-review-client.js';

const output = resolve(process.argv[2] || '.sites-runtime/private-review-auth-navigation.json');
const origin = 'https://private-review.test';
const scope = 'a'.repeat(32);
const checks = [];
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return {promise, resolve}; };
const turn = () => new Promise(done => setImmediate(done));

function fixture(path = '/classroom?grade=g9&subject=science#new') {
  const events = new Map(), documentEvents = new Map(), requests = [], navigations = [], frameAssignments = [], observedEvents = [];
  const state = {contextStatus: 200, contextScope: scope, contextMode: 'reviewer', contextHtml: false, contextGate: null, offline: false, logoutStatus: 200, logoutGate: null, reloads: 0, blockedTopNavigation: false};
  let document;
  const walk = node => [node, ...node.children.flatMap(walk)];
  function click(element) {
    const event = {target: element, defaultPrevented: false, stopped: false, preventDefault(){this.defaultPrevented = true;}, stopImmediatePropagation(){this.stopped = true;}};
    const pending = documentEvents.get('click')?.(event);
    if (!event.stopped) element.onclick?.(event);
    if (element.tagName === 'A' && !event.defaultPrevented) {
      navigations.push({href: element.href, target: element.target, blocked: state.blockedTopNavigation});
    }
    return pending;
  }
  class Element {
    constructor(tag = 'div') {this.tagName = tag.toUpperCase(); this.children = []; this.parentNode = null; this.dataset = {}; this.style = {}; this.attributes = {}; this.textContent = ''; this.id = ''; this.className = ''; this.disabled = false;}
    append(...nodes) {for (const node of nodes) {node.parentNode = this; this.children.push(node);}}
    prepend(...nodes) {for (const node of nodes) node.parentNode = this; this.children.unshift(...nodes);}
    replaceChildren(...nodes) {for (const child of this.children) child.parentNode = null; this.children = []; this.append(...nodes);}
    remove() {if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(node => node !== this); this.parentNode = null;}
    setAttribute(name, value) {this.attributes[name] = String(value);}
    closest(selectors) {if (selectors.split(',').some(selector => selector === '#' + this.id)) return this; return this.parentNode?.closest(selectors) || null;}
    click() {return click(this);}
  }
  class Store {
    constructor() {this.values = new Map();}
    get length() {return this.values.size;}
    getItem(key) {return this.values.get(String(key)) ?? null;}
    setItem(key, value) {this.values.set(String(key), String(value));}
    removeItem(key) {this.values.delete(String(key));}
    key(index) {return [...this.values.keys()][index] ?? null;}
    clear() {this.values.clear();}
  }
  const html = new Element('html'), head = new Element('head'), body = new Element('body'); html.append(head, body);
  document = {hidden: false, documentElement: html, head, body,
    createElement: tag => new Element(tag),
    querySelector: selector => selector.includes('nafs-review-scope') ? {content: scope} : selector.includes('nafs-review-mode') ? {content: 'reviewer'} : null,
    querySelectorAll: () => [],
    getElementById: id => walk(html).find(node => node.id === id) || null,
    addEventListener: (name, listener) => documentEvents.set(name, listener),
  };
  const url = new URL(origin + path);
  const location = {href: url.href, origin: url.origin, pathname: url.pathname, search: url.search, hash: url.hash, assign: value => frameAssignments.push(value), reload: () => state.reloads++};
  const localStorage = new Store(), sessionStorage = new Store();
  const context = {console, URL, Event, AbortController, setTimeout, clearTimeout, Storage: Store, localStorage, sessionStorage, document, location, addEventListener: (name, listener) => events.set(name, listener)};
  context.window = context; context.self = context; context.top = {};
  context.dispatchEvent = event => {observedEvents.push({type: event.type, verified: context.NafsReviewContext.isCurrent(), locked: Boolean(document.documentElement.dataset.reviewLocked)}); events.get(event.type)?.(event); return true;};
  context.fetch = async (input, options = {}) => {
    requests.push({input, options});
    if (state.offline) throw Error('offline');
    if (input === '/review-context') {
      if (state.contextGate) await state.contextGate.promise;
      if (state.contextHtml) return new Response('<html><body>Log in to access</body></html>', {headers: {'Content-Type': 'text/html'}});
      return Response.json(state.contextStatus === 200 ? {scope: state.contextScope, csrf: 'current-csrf', reviewMode: state.contextMode} : {error: 'private_sign_in_required'}, {status: state.contextStatus});
    }
    if (input === '/api/classroom/logout') {
      if (state.logoutGate) await state.logoutGate.promise;
      return Response.json({ok: state.logoutStatus === 200}, {status: state.logoutStatus});
    }
    if (input === '/api/wisaa/me' && state.expired) return new Response('Private review only', {status: 401});
    if (input === '/api/wisaa/learn/notebook') return Response.json({error:'learner_session_required'}, {status:401});
    if (input === '/api/classroom/profile' && state.profileGate) await state.profileGate.promise;
    return Response.json({ok: true}, {headers: {'X-Nafs-Review-Scope': scope}});
  };
  vm.runInContext(nativeClient.privateReviewClient, vm.createContext(context), {filename: 'served-private-review-client.js'});
  return {context, state, requests, navigations, frameAssignments, sessionStorage, observedEvents,
    lock: () => document.getElementById('review81-lock'),
    nodes: () => walk(html),
    control(tag, id) {const element = new Element(tag); element.id = id; body.append(element); return element;},
    click,
    async focus() {await events.get('focus')?.(); await turn();},
  };
}

async function check(name, run) {
  try {await run(); checks.push({name, passed: true});}
  catch (error) {checks.push({name, passed: false, error: String(error.message || error)});}
}

await check('Unscoped 401 masks the page, suppresses pending old responses and keeps the owner draft', async () => {
  const f = fixture('/wisaa/create');
  f.sessionStorage.setItem('draft','only-A');
  f.state.profileGate = deferred();
  const old = f.context.fetch('/api/classroom/profile').then(()=>false,()=>true);
  f.state.contextStatus = 401;
  f.state.expired = true;
  await f.context.fetch('/api/wisaa/me').catch(()=>{});
  f.state.profileGate.resolve();
  assert.equal(await old, true, 'stale profile returned after private sign-in expired');
  assert.equal(f.context.NafsReviewContext.isCurrent(),false);
  assert.ok(f.lock());
  const n=f.requests.length;
  await assert.rejects(f.context.fetch('/api/classroom/profile',{method:'PUT'}));
  assert.equal(f.requests.length,n);
  assert.equal(f.sessionStorage.getItem('draft'),'only-A');
  f.state.contextStatus=200; f.state.expired=false; await f.focus();
  assert.equal(f.context.NafsReviewContext.isCurrent(),true);
  assert.equal(f.sessionStorage.getItem('draft'),'only-A');
});

await check('Revoked learner session does not sign out a verified teacher', async () => {
  const f=fixture('/wisaa/create');
  const res=await f.context.fetch('/api/wisaa/learn/notebook');
  assert.equal(res.status,401);
  assert.equal(f.context.NafsReviewContext.isCurrent(),true);
  assert.ok(!f.lock());
});

await check('Private auth change during an unscoped failure cannot unlock the previous workspace', async () => {
  const f=fixture('/wisaa/create');
  f.state.contextScope='b'.repeat(32);
  f.state.expired=true;
  await f.context.fetch('/api/wisaa/me').catch(()=>{});
  assert.equal(f.state.reloads,1);
  assert.equal(f.context.NafsReviewContext.isCurrent(),false);
  assert.ok(f.lock());
});

await check('Expired identity offers a real top-level sign-in link preserving path, query and fragment', async () => {
  const f = fixture(); f.state.contextStatus = 401; f.sessionStorage.setItem('draft', 'retained'); await f.focus();
  const link = f.nodes().find(node => node.tagName === 'A' && node.href?.startsWith('/signin-with-chatgpt?'));
  assert(link, 'The expired-session control must be an anchor, not iframe location.assign');
  assert.equal(link.target, '_top');
  assert.equal(new URL(link.href, origin).searchParams.get('return_to'), '/classroom?grade=g9&subject=science#new');
  await f.click(link); assert.equal(f.navigations.length, 1); assert.equal(f.frameAssignments.length, 0);
  assert.equal(f.context.NafsReviewContext.isCurrent(), false); assert.equal(f.sessionStorage.getItem('draft'), 'retained');
});

await check('HTML login responses stay locked, offer retry and sign-in, and never send a protected write', async () => {
  const f = fixture(); f.state.contextHtml = true; f.sessionStorage.setItem('draft', 'retained'); await f.focus();
  assert.equal(f.context.NafsReviewContext.isCurrent(), false);
  assert(f.nodes().some(node => node.tagName === 'A' && node.href?.startsWith('/signin-with-chatgpt?')));
  assert(f.nodes().some(node => node.tagName === 'BUTTON' && node.textContent === 'إعادة التحقق'));
  assert(!f.lock().children.some(node => node.textContent.includes('بسبب الاتصال')), 'HTML auth redirects are not proven network failures');
  await assert.rejects(f.context.fetch('/api/classroom/profile', {method: 'PUT'}));
  assert(!f.requests.some(row => row.options.method === 'PUT'));
  assert.equal(f.sessionStorage.getItem('draft'), 'retained');
  f.state.contextHtml = false; await f.focus(); assert.equal(f.context.NafsReviewContext.isCurrent(), true); assert.equal(f.lock(), null);
});

await check('Recovery announces only successful same-account verification after the privacy lock is released', async () => {
  const f = fixture(); f.state.contextGate = deferred();
  const verification = f.focus(); await turn();
  assert.equal(f.context.NafsReviewContext.isCurrent(), false); assert.equal(f.observedEvents.length, 0);
  f.state.contextGate.resolve(); await verification;
  assert.deepEqual(f.observedEvents, [{type: 'nafs-review-verified', verified: true, locked: false}]);
  f.state.offline = true; await f.focus();
  f.state.offline = false; f.state.contextHtml = true; await f.focus();
  f.state.contextHtml = false; f.state.contextStatus = 401; await f.focus();
  assert.equal(f.observedEvents.length, 1, 'Unavailable and expired identities cannot announce recovery');
  for (const overrides of [{contextScope: 'b'.repeat(32)}, {contextMode: 'free'}]) {
    const changed = fixture(); Object.assign(changed.state, overrides); await changed.focus();
    assert.equal(changed.observedEvents.length, 0); assert.equal(changed.state.reloads, 1);
  }
});

await check('Native teacher sign-in anchors retain default top-level navigation and suppress the original Google handler', async () => {
  const f = fixture('/classroom?return=teacher#assignment/123'); const anchor = f.control('a', 'google'); let originalCalls = 0;
  anchor.href = '/signin-with-chatgpt?return_to=%2Fclassroom'; anchor.target = '_top'; anchor.onclick = () => originalCalls++;
  await f.click(anchor);
  assert.equal(originalCalls, 0); assert.equal(f.frameAssignments.length, 0); assert.equal(f.navigations.length, 1);
  assert.equal(f.navigations[0].target, '_top');
  assert.equal(new URL(f.navigations[0].href, origin).searchParams.get('return_to'), '/classroom?return=teacher#assignment/123');
  assert.equal(f.requests.length, 0);
});

await check('A late original login button also uses a real top-level link without original OAuth requests', async () => {
  const f = fixture(); const button = f.control('button', 'google'); await f.click(button);
  assert.equal(f.frameAssignments.length, 0); assert.equal(f.navigations.length, 1); assert.equal(f.navigations[0].target, '_top');
  assert(f.nodes().some(node => node.tagName === 'A' && node.href?.startsWith('/signin-with-chatgpt?')));
  assert.equal(f.requests.length, 0);
});

await check('Logout revokes server state before top-level sign-out and leaves a usable link if automatic navigation is blocked', async () => {
  const f = fixture(); f.state.logoutGate = deferred(); f.state.blockedTopNavigation = true;
  const button = f.control('button', 'logout'); const result = f.click(button); await turn();
  assert.equal(f.navigations.length, 0); assert.equal(f.frameAssignments.length, 0);
  const post = f.requests.find(row => row.input === '/api/classroom/logout'); assert(post); assert.equal(post.options.method, 'POST'); assert.equal(post.options.headers['X-CSRF-Token'], 'current-csrf');
  f.state.logoutGate.resolve(); await result;
  assert.equal(f.frameAssignments.length, 0); assert.equal(f.navigations.length, 1); assert.equal(f.navigations[0].target, '_top');
  const link = f.nodes().find(node => node.tagName === 'A' && node.href?.startsWith('/signout-with-chatgpt?'));
  assert(link); assert.equal(link.target, '_top'); assert.equal(new URL(link.href, origin).searchParams.get('return_to'), '/classroom');
  assert.equal(f.context.NafsReviewContext.isCurrent(), false);
  const prior = f.requests.length; await f.focus(); assert.equal(f.requests.length, prior, 'Focus must not recreate a teacher session before the pending platform sign-out');
  await f.click(link); assert.equal(f.navigations.length, 2);
});

await check('Denied server logout never exposes platform sign-out; retry keeps unsent data', async () => {
  const f = fixture(); f.state.logoutStatus = 403; f.sessionStorage.setItem('draft', 'retained'); await f.click(f.control('button', 'logout'));
  assert.equal(f.navigations.length, 0); assert.equal(f.frameAssignments.length, 0);
  assert(!f.nodes().some(node => node.href?.startsWith('/signout-with-chatgpt?')));
  assert.equal(f.context.NafsReviewContext.isCurrent(), false);
  assert(f.nodes().some(node => node.tagName === 'BUTTON' && node.textContent === 'إعادة التحقق'));
  assert.equal(f.sessionStorage.getItem('draft'), 'retained');
  f.state.logoutStatus = 200; await f.focus(); assert.equal(f.context.NafsReviewContext.isCurrent(), true);
});

await check('Changed identity rejects logout and duplicate clicks cannot revoke twice', async () => {
  const changed = fixture(); changed.state.contextScope = 'b'.repeat(32); await changed.click(changed.control('button', 'logout'));
  assert.equal(changed.state.reloads, 1); assert(!changed.requests.some(row => row.input === '/api/classroom/logout')); assert.equal(changed.navigations.length, 0);
  const f = fixture(); f.state.logoutGate = deferred(); const button = f.control('button', 'logout');
  const first = f.click(button); await turn(); const second = f.click(button); await turn();
  assert.equal(f.requests.filter(row => row.input === '/api/classroom/logout').length, 1);
  f.state.logoutGate.resolve(); await Promise.all([first, second]);
});

await check('Return destinations are same-origin relative paths', async () => {
  for (const path of ['//outside.example/steal#new', '/\\outside.example/steal']) {
    const f = fixture(path); f.context.location.pathname = path; f.state.contextStatus = 401; await f.focus();
    const link = f.nodes().find(node => node.tagName === 'A' && node.href?.startsWith('/signin-with-chatgpt?')); assert(link);
    assert.equal(new URL(link.href, origin).searchParams.get('return_to'), '/classroom');
  }
});

await check('Only the private response adapts Google copy and student-access wording; immutable source remains unchanged', async () => {
  assert.equal(typeof nativeClient.patchPrivateReviewClassroomClient, 'function');
  const source = await readFile('static-snapshot/assets/classroom.js', 'utf8');
  const before = createHash('sha256').update(source).digest('hex');
  const patched = nativeClient.patchPrivateReviewClassroomClient(source);
  assert(patched.includes('<a class="button primary" id="google" href="/signin-with-chatgpt?return_to=%2Fclassroom" target="_top">تسجيل الدخول باستخدام ChatGPT</a>'));
  assert(!patched.includes('لا يحتاج الطالب إلى حساب أو رمز خاص.'));
  assert(patched.includes('يحتاج الطالب إلى حساب ChatGPT المسموح له بدخول هذه المعاينة؛ لا يلزمه رمز طالب إضافي.'));
  assert.equal(createHash('sha256').update(await readFile('static-snapshot/assets/classroom.js', 'utf8')).digest('hex'), before);
  assert(source.includes('تسجيل الدخول باستخدام Google'));
});

await check('Create-test teacher sign-in saves the draft and returns to the same configuration through top-level ChatGPT sign-in', async () => {
  const controls = await readFile('cloudflare/published81/teacher-controls-build-patch.mjs', 'utf8');
  const patched = nativeClient.patchPrivateReviewEasyClient ? nativeClient.patchPrivateReviewEasyClient(controls) : controls;
  const start = patched.indexOf(' async function teacherSignIn(){'), end = patched.indexOf('\n async function authorizeTeacherKey', start);
  assert(start > 0 && end > start);
  const f = fixture('/create-test?grade=g3&subject=math#preview'), button = f.control('button', 'easy-teacher-signin');
  f.context.$ = () => button;
  f.context.remember = () => f.sessionStorage.setItem('draft', 'same configuration');
  f.context.status = () => {};
  f.context.request = () => {throw Error('Private sign-in must not call Google OAuth');};
  vm.runInContext(patched.slice(start, end) + '\nthis.teacherSignIn=teacherSignIn;', vm.createContext(f.context));
  await f.context.teacherSignIn();
  assert.equal(f.sessionStorage.getItem('draft'), 'same configuration');
  assert.equal(f.sessionStorage.getItem('nafs-easy-return'), '1');
  assert.equal(f.frameAssignments.length, 0, 'Private create-test must not send the iframe to classroom');
  assert.equal(f.navigations.length, 1); assert.equal(f.navigations[0].target, '_top');
  assert.equal(new URL(f.navigations[0].href, origin).searchParams.get('return_to'), '/create-test?grade=g3&subject=math#preview');
  assert(controls.includes("location.assign(result.url)"), 'Canonical Google implementation remains present');
});

const result = {passed: checks.every(row => row.passed), evidenceType: 'simulated-browser', source: 'cloudflare/published81/private-review-client.js', sourceSha256: createHash('sha256').update(nativeClient.privateReviewClient).digest('hex'), checks, limits: ['Executed actual client code in a minimal DOM/network fixture; no hosted sign-in or mobile browser acceptance.', 'Does not create accounts, store credentials, modify production identities, or establish Google sign-in acceptance.']};
await mkdir(dirname(output), {recursive: true}); await writeFile(output, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({passed: result.passed, checks: checks.length, failed: checks.filter(row => !row.passed).map(row => ({name: row.name, error: row.error})), output}, null, 2));
if (!result.passed) process.exitCode = 1;
