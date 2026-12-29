// Candidate H2 surgical verification suite for sec-h2:
// - H2-BUG-01 (L01/W04/T01): Tab 1 save (S.items) -> Tab 2 empty boot onSave protection -> idempotent loadGuestDraft() exact restore
// - H2-UX-02 & H2-UX-03: Zero hardcoded light-only inline colors, CSS-variable dark/light tokens, >=44px styled export/import buttons
// - H2-DOC-04 (Q07): Single ?q=<code> QR URL (no redundant #q=<code>), fits <=106B v6-M on 64-byte preview origins + legacy #q= compatible
// - H2-UX-06 (M07): /wisaa/archive Back persistence restores BOTH grade AND search query; reset clears it
// - H2-UX-06 (Blind Card E + Analytics): /wisaa/learn auto-loads catalog-play error notebook on page load matching /wisaa/student + #noor-persist >=44px label
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {runInNewContext} from 'node:vm';
import {registerHooks} from 'node:module';

const hooks = registerHooks({
  resolve(s, c, next) { return s.endsWith('?raw') ? {url: new URL(s, c.parentURL).href, shortCircuit: true} : next(s, c); },
  load(u, c, next) { return u.endsWith('?raw') ? {format: 'module', source: 'export default "";', shortCircuit: true} : next(u, c); },
});
const learnMod = await import('../cloudflare/published81/wisaa/wisaa-learning.mjs');
const archivePage = await import('../cloudflare/published81/wisaa/archive-page.mjs');
const {encodeQrMatrix} = await import('../cloudflare/published81/wisaa/doc-math-qr.mjs');
hooks.deregister();

const assetsDir = new URL('../cloudflare/published81/wisaa/visual-assets/', import.meta.url);
const syncSrc = readFileSync(new URL('wisaa-draft-sync-ui.js', assetsDir), 'utf8');
const archiveSrc = readFileSync(new URL('wisaa-archive.js', assetsDir), 'utf8');
const archiveData = JSON.parse(readFileSync(new URL('wisaa-archive-data.js', assetsDir), 'utf8').trim().slice('window.wisaaArchiveData='.length, -1));
const clientSrc = readFileSync(new URL('../cloudflare/published81/wisaa/wisaa-client.js', import.meta.url), 'utf8');

let passed = 0;
async function check(id, fn) {
  await fn();
  passed++;
  console.log('PASS', id);
}

function createSyncTab(sharedLs, sharedIdb) {
  class MiniNode {
    constructor(tag) {
      this.tagName = tag.toUpperCase(); this.children = []; this.attrs = {}; this.dataset = {}; this.style = {};
      this.className = ''; this.textContent = ''; this.value = ''; this.checked = false; this.disabled = false; this.hidden = false;
    }
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    appendChild(ch) { if (ch) this.children.push(ch); return ch; }
    replaceChildren(...els) { this.children = els; this.textContent = ''; }
    remove() { this.removed = true; }
    querySelectorAll() { return []; }
  }
  const body = new MiniNode('body');
  const syncRoot = new MiniNode('div'); syncRoot.id = 'cw-sync-root';
  body.appendChild(syncRoot);
  const allNodes = () => { const f = n => [n, ...n.children.flatMap(f)]; return f(body); };
  const doc = {
    readyState: 'complete', body,
    createElement: t => new MiniNode(t),
    createTextNode: s => ({tagName: '#TEXT', children: [], textContent: String(s)}),
    getElementById: id => allNodes().find(n => n.id === id) || null,
    addEventListener() {},
  };
  const ls = {
    getItem: k => sharedLs.has(k) ? sharedLs.get(k) : null,
    setItem: (k, v) => sharedLs.set(k, String(v)),
    removeItem: k => sharedLs.delete(k),
  };
  const fakeIdb = {
    open() {
      const req = {};
      queueMicrotask(() => {
        req.result = {
          objectStoreNames: {contains: () => true},
          transaction() {
            const tx = {
              objectStore() {
                return {
                  put(val, key) { sharedIdb.set(key, structuredClone(val)); queueMicrotask(() => tx.oncomplete?.()); },
                  get(key) { const r = {}; queueMicrotask(() => { r.result = sharedIdb.has(key) ? structuredClone(sharedIdb.get(key)) : undefined; r.onsuccess?.(); }); return r; },
                  delete(key) { sharedIdb.delete(key); queueMicrotask(() => tx.oncomplete?.()); },
                };
              },
            };
            return tx;
          },
          close() {},
        };
        req.onsuccess?.();
      });
      return req;
    },
  };
  const win = {};
  runInNewContext(syncSrc, {window: win, document: doc, localStorage: ls, indexedDB: fakeIdb, crypto: globalThis.crypto, TextEncoder, Blob, URL, setTimeout});
  return {win, api: win.WisaaDraftSync, syncRoot, allNodes};
}

// 1. H2-BUG-01: Tab 1 S.items save -> close -> Tab 2 empty boot onSave protection -> idempotent loadGuestDraft() exact restore
await check('H2-BUG-01 Tab 1 save (S.items) -> Tab 2 empty boot onSave blocked -> loadGuestDraft restores exact title/items/print/media', async () => {
  const lsMap = new Map(), idbMap = new Map();
  const tab1 = createSyncTab(lsMap, idbMap);
  assert.equal(tab1.win.WisaaDraftSync, tab1.win.WisaaDraftSyncUI);

  // Save a create-wizard-shaped draft using S.items (NOT S.questions!)
  const wizardDraft = {
    title: 'اختبار لغتي رابع ف٢',
    subject: 'reading',
    grade: 4,
    stage: 'primary',
    term: 2,
    examType: 'midterm',
    items: [
      {id: 'w1', type: 'mcq', stem: 'ما الفاعل في الجملة؟', options: ['الطالبُ', 'الدرسَ'], answerKey: 'الطالبُ', points: 2, imageDataUrl: 'data:image/png;base64,IMG1'},
      {id: 'w2', type: 'mcq', stem: 'ما جمع كلمة كتاب؟', options: ['كتب', 'كاتب'], answerKey: 'كتب', points: 3},
    ],
    print: {schoolName: 'ابتدائية النور', headerText: 'اختبار منتصف الفصل الثاني', logoDataUrl: 'data:image/png;base64,LOGO_H2'},
    sourceText: 'نص قرائي من الوحدة الثانية',
    sourceImage: 'data:image/png;base64,SRC_H2',
    referenceMedia: [{id: 'rm1', dataUrl: 'data:image/png;base64,REF_H2'}],
  };
  const saved = await tab1.api.onSave(wizardDraft, {signedIn: false});
  assert.equal(saved.ok, true);
  assert.equal(saved.record.items.length, 2);
  assert.equal(saved.record.questions.length, 2);

  // Close Tab 1 -> Open fresh Tab 2!
  const tab2 = createSyncTab(lsMap, idbMap);
  assert.equal(tab2.api.isHydrated(), false);

  // Simulate exact Candidate H race bug: create-wizard boot fires onSave(emptyS) BEFORE loadGuestDraft()!
  const emptyBoot = {title: '', subject: '', grade: '', stage: '', term: '', items: [], print: {}, sourceText: '', sourceImage: ''};
  const blockedBoot = await tab2.api.onSave(emptyBoot, {signedIn: false});
  assert.equal(blockedBoot.skipped, true);
  assert.equal(blockedBoot.reason, 'pre_hydration_empty_blocked');

  // Now await idempotent loadGuestDraft() twice -> MUST restore exact Tab 1 draft!
  const [restored1, restored2] = await Promise.all([tab2.api.loadGuestDraft(), tab2.api.loadGuestDraft()]);
  for (const r of [restored1, restored2]) {
    assert.ok(r, 'loadGuestDraft MUST return saved Tab 1 draft');
    assert.equal(r.title, 'اختبار لغتي رابع ف٢');
    assert.equal(r.subject, 'reading');
    assert.equal(r.grade, '4');
    assert.equal(r.term, '2');
    assert.equal(r.items.length, 2);
    assert.equal(r.questions.length, 2);
    assert.equal(r.items[0].stem, 'ما الفاعل في الجملة؟');
    assert.equal(r.items[0].imageDataUrl, 'data:image/png;base64,IMG1');
    assert.equal(r.print.schoolName, 'ابتدائية النور');
    assert.equal(r.print.logoDataUrl, 'data:image/png;base64,LOGO_H2');
    assert.equal(r.sourceText, 'نص قرائي من الوحدة الثانية');
    assert.equal(r.sourceImage, 'data:image/png;base64,SRC_H2');
    assert.equal(r.referenceMedia.length, 1);
  }
  assert.equal(tab2.api.isHydrated(), true);

  // Even AFTER hydration, accidental empty onSave MUST NOT wipe saved draft unless explicitClear:true!
  const blockedPost = await tab2.api.onSave(emptyBoot, {signedIn: false});
  assert.equal(blockedPost.skipped, true);
  assert.equal((await tab2.api.loadGuestDraft()).title, 'اختبار لغتي رابع ف٢');

  // Explicit clear works cleanly
  const cleared = await tab2.api.onSave(emptyBoot, {signedIn: false, explicitClear: true});
  assert.equal(cleared.cleared, true);
  assert.equal(await tab2.api.loadGuestDraft(), null);
});

// 2. H2-UX-02 & H2-UX-03: Zero hardcoded light-only inline backgrounds/text; >=44px styled buttons
await check('H2-UX-02/H2-UX-03 zero hardcoded #fff/#f8fafc/#0f172a in sync UI, theme CSS tokens & >=44px export/import buttons', async () => {
  assert.doesNotMatch(syncSrc, /['"]#(?:fff|ffffff|f8fafc|0f172a|334155|475569|fef3c7|cbd5e1|e2e8f0|bae6fd)['"]/i,
    'wisaa-draft-sync-ui.js MUST NOT hardcode light-only hex colors!');
  const tab = createSyncTab(new Map(), new Map());
  const nodes = tab.allNodes();
  const bar = nodes.find(n => String(n.className || '').includes('cw-sync-banner'));
  assert.ok(bar, 'Guest bar must carry .cw-sync-banner class');
  assert.match(bar.style.background, /var\(--w-card/);
  assert.match(bar.style.color, /var\(--w-ink/);
  const expBtn = nodes.find(n => String(n.className || '').includes('cw-sync-export-btn'));
  const impBtn = nodes.find(n => String(n.className || '').includes('cw-sync-import-btn'));
  assert.ok(expBtn && impBtn);
  assert.equal(expBtn.style.minHeight, '44px');
  assert.equal(impBtn.style.minHeight, '44px');
  assert.match(expBtn.style.background, /var\(--w-soft/);
  assert.match(expBtn.style.color, /var\(--w-ink/);
});

// Helper VM for archive H2 tests
function createArchiveTab({search = '', hash = '', origin = 'https://wisaa-candidate-h2-preview-0123456789abcdef.chatgpt.site', ssMap = new Map()}) {
  const html = archivePage.renderArchive('local');
  class Node {
    constructor(tag) {
      this.nodeName = this.tagName = tag.toUpperCase(); this.children = []; this.attrs = {}; this.style = {};
      this.className = ''; this.value = ''; this.options = []; this.hidden = false; this.disabled = false; this.textContent = '';
      this.classList = {add() {}, toggle() {}, remove() {}};
    }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    replaceChildren(...els) { this.children = els; this.textContent = ''; }
    append(...els) { this.children.push(...els); }
    add(opt) { this.options.push(opt); if (this.options.length === 1) this.value = opt.value; }
    get childElementCount() { return this.children.length; }
    querySelector() { return null; }
    focus() {}
    scrollIntoView() {}
  }
  class Option { constructor(text, value) { this.text = text; this.value = String(value); } }
  const nodes = new Map([...html.matchAll(/ id="([\w-]+)"/g)].map(([, name]) => [name, new Node('div')]));
  const f = k => nodes.get(k);
  f('cycle').value = '1448';
  const doc = {getElementById: f, createElement: t => new Node(t), createElementNS: (_, t) => new Node(t), querySelectorAll: () => [], documentElement: {dataset: {}}};
  const loc = {search, hash, origin, hostname: new URL(origin).hostname, pathname: '/wisaa/archive', protocol: 'https:'};
  const hist = {pushState(_s, _t, u) { if (String(u).startsWith('#')) loc.hash = String(u); }, replaceState(_s, _t, u) { if (String(u).startsWith('#')) loc.hash = String(u); }};
  const ss = {getItem: k => ssMap.get(k) ?? null, setItem: (k, v) => ssMap.set(k, String(v)), removeItem: k => ssMap.delete(k)};
  let printed = 0;
  const win = {addEventListener() {}, scrollTo() {}, print() { printed++; }, wisaaArchiveData: archiveData, wisaaArchiveQr: encodeQrMatrix};
  runInNewContext(archiveSrc, {window: win, document: doc, Option, location: loc, history: hist, sessionStorage: ss, URLSearchParams});
  const tree = a => [a, ...(a?.children || []).flatMap(tree)];
  return {f, loc, ssMap, tree, printed: () => printed};
}

// 3. H2-DOC-04 (Q07): Single ?q=<code> QR URL without redundant #q= fits <=106B on 64-byte origin!
await check('H2-DOC-04 single ?q=<code> QR target fits under 106B on 64-byte preview origin (zero redundant #q=)', async () => {
  const origin64 = 'https://wisaa-candidate-h2-preview-0123456789abcdef.chatgpt.site';
  assert.equal(origin64.length, 64);
  const tab = createArchiveTab({hash: '#mode=exam&type=central&grade=6&term=1&year=1447&kind=past', origin: origin64});
  tab.f('qr-print').onclick();
  assert.equal(tab.printed(), 1);
  const links = tab.tree(tab.f('paper')).filter(n => n.className === 'qrTarget');
  assert.ok(links.length > 0);
  for (const a of links) {
    const u = new URL(a.href);
    assert.ok(u.searchParams.has('q'), 'QR URL must include ?q=<code>');
    assert.equal(u.hash, '', 'QR URL must NOT duplicate #q=<code>');
    assert.ok(new TextEncoder().encode(a.href).length <= 106, `QR URL ${a.href} exceeds 106B`);
    assert.doesNotThrow(() => encodeQrMatrix(a.href));
    // Reopen via ?q=<code>
    const reopened = createArchiveTab({search: u.search, origin: origin64});
    assert.match(reopened.f('notice').textContent, /وجهة الدليل/);
    // Legacy #q=<code> remains backward-compatible
    const legacy = createArchiveTab({hash: '#q=' + u.searchParams.get('q'), origin: origin64});
    assert.match(legacy.f('notice').textContent, /وجهة الدليل/);
  }
});

// 4. H2-UX-06 (M07): /wisaa/archive Back navigation restores BOTH grade AND search query
await check('H2-UX-06 /wisaa/archive persists search query across Back navigation alongside grade, and clears on reset', async () => {
  const ssMap = new Map();
  const tab1 = createArchiveTab({hash: '#mode=exam&type=all&grade=6&term=0', ssMap});
  tab1.f('grade').value = '6';
  tab1.f('grade').onchange();
  tab1.f('query').value = 'نافس';
  tab1.f('query').oninput();
  const savedHash = tab1.loc.hash;
  assert.ok(savedHash.includes('grade=6'));
  assert.ok(ssMap.has('wisaa.archive.query.v1'));

  // Simulate user navigating to a card and clicking Browser Back (fresh page load with saved hash + same tab sessionStorage)
  const tabBack = createArchiveTab({hash: savedHash, ssMap});
  assert.equal(tabBack.f('grade').value, '6', 'Grade must persist on Back');
  assert.equal(tabBack.f('query').value, 'نافس', 'Search query must persist on Back');

  // Reset clears persisted query
  tabBack.f('reset').onclick();
  assert.equal(ssMap.has('wisaa.archive.query.v1'), false);
});

// 5. H2-UX-06 (Blind Card E /wisaa/learn error notebook sync + #noor-persist >=44px hit label)
await check('H2-UX-06 /wisaa/learn error-notebook syncs catalog-play mistakes on load matching /wisaa/student + #noor-persist >=44px label', async () => {
  // Verify D1 learningQueue exposes catalog-play mistakes with notebookCount matching notebook.length
  const sql = new DatabaseSync(':memory:');
  const cfRoot = new URL('../cloudflare/', import.meta.url);
  for (const row of JSON.parse(readFileSync(new URL('published81/schema-metadata.json', cfRoot), 'utf8')).result[0].results) {
    if (row.type === 'table' && row.sql && !/^(?:sqlite_|_cf_)/.test(row.name)) sql.exec(row.sql);
  }
  for (const f of readdirSync(new URL('migrations/', cfRoot)).sort().filter(f => /^00(1[2-9]|2[0-9])_.*sql$/.test(f))) {
    sql.exec(readFileSync(new URL('migrations/' + f, cfRoot), 'utf8'));
  }
  const prepare = (s, params = []) => ({
    bind(...args) { return prepare(s, args); },
    async first(k) { const r = sql.prepare(s).get(...params); return (k ? r?.[k] : r) ?? null; },
    async all() { return {results: sql.prepare(s).all(...params), success: true}; },
    run() { const m = sql.prepare(s).run(...params); return {meta: {changes: m.changes, last_row_id: m.lastInsertRowid}, success: true, results: []}; },
  });
  const db = {prepare};
  const now = Date.UTC(2026, 11, 29, 4, 0, 0);
  const lrn = await learnMod.resolveLearner(db, new Request('https://wisaa.test/api/wisaa/catalog/check'), now, {create: true});
  const regQ = await learnMod.registerCatalogSource(db, lrn, {
    permissionVerified: true, kind: 'catalog', modelId: 'ws-p6-math-1', itemId: 'item_1', version: '1',
    question: {type: 'mcq', stem: 'ما ناتج ٦ × ٧؟', options: [{id: 'opt_1', text: '٤٢'}, {id: 'opt_2', text: '٣٦'}], answerKey: 'opt_1', explanation: '٦ × ٧ = ٤٢', points: 1},
  }, now);
  await learnMod.recordAttempt(db, lrn, {itemId: regQ.id, clientAttemptId: 'play_miss_001', response: 'opt_2', mode: 'practice'}, now, learnMod.reviewIntervals());
  const q = await learnMod.learningQueue(db, lrn, now);
  assert.equal(q.notebook.length, 1);
  assert.equal(q.notebookCount, 1);
  assert.equal(q.notebook[0].itemId, regQ.id);
  assert.equal(q.notebook[0].stem, 'ما ناتج ٦ × ٧؟');

  // Verify wisaa-client.js probes & renders error notebook immediately on /wisaa/learn load + auto-hydrates on "راجع" + >=44px #noor-persist label
  assert.match(clientSrc, /refreshQueue\(\{probe: true, onOpenItem: openFromNotebook\}\)/);
  assert.match(clientSrc, /data-notebook-count/);
  assert.match(clientSrc, /ensureLearnSession/);
  assert.match(clientSrc, /persistLbl\.style\.minHeight = '44px'/);
});

console.log(JSON.stringify({suite: 'check-wisaa-sec-h2', passed, failed: 0, ok: true}));
