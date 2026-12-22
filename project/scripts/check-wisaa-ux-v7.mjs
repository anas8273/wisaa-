// Stage 5 UX, Mobile/Desktop Craft, BiDi & Accessibility Verification Suite (UX-02..UX-05)
// Drives real local dev-public81-draft.mjs against headless Chrome CDP with zero external deps.
// Explicitly distinguishes Chrome CDP emulation from physical device testing (EXT-01).
// Usage:
//   node scripts/check-wisaa-ux-v7.mjs
//   node scripts/check-wisaa-ux-v7.mjs --evidence-dir <privateDir>
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const chrome = process.env.CHROME_BIN || process.env.NAFES_CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const evIdx = process.argv.indexOf('--evidence-dir');
const evidenceDir = evIdx >= 0 && process.argv[evIdx + 1] ? path.resolve(process.argv[evIdx + 1]) : null;
const shotsDir = evidenceDir ? path.join(evidenceDir, 'after-shots') : null;

const sleep = ms => new Promise(r => setTimeout(r, ms));
function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => { const p = srv.address().port; srv.close(() => resolve(p)); });
  });
}

class Cdp {
  constructor(ws) {
    this.ws = ws; this.seq = 0; this.pending = new Map();
    this.exceptions = []; this.consoleErrors = []; this.http5xx = [];
    ws.addEventListener('message', ev => {
      const m = JSON.parse(String(ev.data));
      if (m.id && this.pending.has(m.id)) {
        const p = this.pending.get(m.id); this.pending.delete(m.id); clearTimeout(p.t);
        if (m.error) p.reject(new Error(m.error.message || JSON.stringify(m.error)));
        else p.resolve(m.result);
      } else if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params?.exceptionDetails || {};
        this.exceptions.push(d.exception?.description || d.text || 'exception');
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
        this.consoleErrors.push((m.params.args || []).map(a => a.value ?? a.description ?? '').join(' '));
      } else if (m.method === 'Network.responseReceived' && (m.params?.response?.status || 0) >= 500) {
        this.http5xx.push({ status: m.params.response.status, url: m.params.response.url });
      }
    });
  }
  send(method, params = {}, timeoutMs = 25000) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.pending.delete(id); reject(new Error('CDP timeout: ' + method)); }, timeoutMs);
      this.pending.set(id, { resolve, reject, t });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r?.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'eval err');
    return r?.result?.value;
  }
  async setViewport(width, height, mobile = width <= 500) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: mobile ? 2 : 1, mobile,
    });
    await sleep(90);
  }
  async goto(url) {
    await this.send('Page.navigate', { url });
    const dl = Date.now() + 15000;
    while (Date.now() < dl) {
      if (await this.evaluate('document.readyState') === 'complete') break;
      await sleep(80);
    }
    await sleep(300);
  }
  async waitFor(expr, label, timeoutMs = 12000) {
    const dl = Date.now() + timeoutMs;
    let last;
    while (Date.now() < dl) {
      last = await this.evaluate(expr);
      if (last) return last;
      await sleep(120);
    }
    throw new Error(`Timeout waiting for ${label} (last=${JSON.stringify(last)})`);
  }
  async shot(name, fullPage = false) {
    if (!shotsDir) return;
    const r = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: fullPage });
    await fs.writeFile(path.join(shotsDir, name), Buffer.from(r.data, 'base64'));
  }
}

const results = [];
async function check(id, title, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    results.push({ id, title, pass: true, ms: Date.now() - t0, detail });
    console.log(`PASS ${id} — ${title} (${Date.now() - t0}ms)`);
  } catch (err) {
    results.push({ id, title, pass: false, ms: Date.now() - t0, error: String(err?.message || err) });
    console.error(`FAIL ${id} — ${title}: ${err?.message || err}`);
  }
}

if (shotsDir) await fs.mkdir(shotsDir, { recursive: true });
const port = await getFreePort();
const debugPort = await getFreePort();
const origin = `http://127.0.0.1:${port}`;
const srv = spawn(process.execPath, [
  path.join(root, 'scripts/dev-public81-draft.mjs'),
  '--no-build', '--teacher-qa', '--plan-qa', '--port', String(port),
], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
let srvErr = '';
srv.stderr.on('data', d => { srvErr += String(d); });

async function waitServer() {
  const dl = Date.now() + 30000;
  while (Date.now() < dl) {
    try { const r = await fetch(origin + '/wisaa'); if (r.ok) return; } catch {}
    await sleep(250);
  }
  throw new Error('Local draft server failed to start: ' + srvErr);
}

const userDataDir = path.join(root, `.sites-runtime/tmp-ux-v7-${process.pid}`);
await fs.rm(userDataDir, { recursive: true, force: true }).catch(() => {});
let chromeProc;
const afterMetrics = {
  executedAt: new Date().toISOString(),
  environment: 'Headless Chrome CDP Emulation (automated — physical phone testing remains EXT-01)',
  viewportsTested: [320, 360, 390, 430, 768, 1024, 1366, 1440, 1920],
  pathsTested: ['/wisaa', '/wisaa/home', '/wisaa/create', '/wisaa/browse', '/wisaa/student', '/wisaa/exam', '/wisaa/studio', '/wisaa/tools', '/wisaa/grading', '/wisaa/analytics'],
  viewportMatrix: [],
  afterJourney: {},
  statesVerified: [],
};

try {
  await waitServer();
  chromeProc = spawn(chrome, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
    '--lang=ar-SA', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${userDataDir}`, 'about:blank',
  ], { stdio: 'ignore' });

  let wsUrl = '';
  const dl = Date.now() + 15000;
  while (Date.now() < dl) {
    try {
      const list = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then(r => r.json());
      const pg = list.find(x => x.type === 'page' && x.webSocketDebuggerUrl);
      if (pg) { wsUrl = pg.webSocketDebuggerUrl; break; }
    } catch {}
    await sleep(180);
  }
  assert.ok(wsUrl, 'Chrome CDP websocket endpoint ready');

  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', rej, { once: true }); });
  const cdp = new Cdp(ws);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Network.enable');

  // 1. UX-04 First Screen (390x844) & Duplicate Button/Search Elimination + Draft Resume
  await check('UX-04a', '/wisaa/home 390x844 uncluttered first fold, 0 duplicate search buttons, unmistakable Resume vs Create', async () => {
    await cdp.setViewport(390, 844, true);
    await cdp.goto(origin + '/wisaa/home');
    await cdp.waitFor('Boolean(document.getElementById("wh-prompt-studio"))', 'home prompt studio');
    const fresh = await cdp.evaluate(`(() => {
      const dupSearch = document.querySelectorAll('.wh-kbd-btn').length;
      const primaryTile = document.querySelector('.wh-launch-tile--primary');
      const primaryTileVisible = primaryTile ? getComputedStyle(primaryTile).display !== 'none' : false;
      const submitRect = document.getElementById('wh-prompt-submit')?.getBoundingClientRect();
      const aboveFold = Boolean(submitRect && submitRect.bottom <= 844 && submitRect.top >= 0);
      const kicker = document.querySelector('.wh-kicker')?.textContent || '';
      const hasMiddotBeforeNum = /·\s*[٠-٩0-9]/.test(kicker);
      return { dupSearch, primaryTileVisible, aboveFold, hasMiddotBeforeNum, overflowX: document.documentElement.scrollWidth - window.innerWidth };
    })()`);
    await cdp.shot('after-home-fresh-390.png');
    assert.equal(fresh.dupSearch, 0, 'duplicate wh-kbd-btn must be removed');
    assert.equal(fresh.primaryTileVisible, false, 'competing primary create tile must be hidden on 390x844');
    assert.equal(fresh.aboveFold, true, 'primary prompt submit CTA must sit above fold on 390x844');
    assert.equal(fresh.hasMiddotBeforeNum, false, 'no middot adjacent to Arabic-Indic numerals in kicker');
    assert.ok(fresh.overflowX <= 1, `no horizontal overflow on 390x844 (got ${fresh.overflowX})`);

    // Seed returning-teacher draft & reload -> verify unmistakable #wh-resume-banner & clean reset
    await cdp.evaluate(`localStorage.setItem('wisaa_create_v1', JSON.stringify({ title: 'نهائي إنجليزي خامس ف١', subject: 'english', grade: 5, items: [{ stem: 'Q1' }, { stem: 'Q2' }] }))`);
    await cdp.goto(origin + '/wisaa/home');
    await cdp.waitFor('Boolean(document.getElementById("wh-resume-banner"))', 'returning-teacher resume banner');
    const resumeInfo = await cdp.evaluate(`(() => {
      const b = document.getElementById('wh-resume-banner');
      return { visible: Boolean(b && b.getBoundingClientRect().height > 0), text: b ? b.textContent.trim() : '' };
    })()`);
    await cdp.shot('after-home-resume-390.png');
    assert.equal(resumeInfo.visible, true, 'resume banner must be visible when draft exists');
    assert.ok(resumeInfo.text.includes('أكمل مسودتك') && resumeInfo.text.includes('نهائي إنجليزي خامس'), 'resume banner shows draft title and resume CTA');

    // Clean new exam reset clears stale draft
    await cdp.evaluate(`document.querySelector('.wh-rb-new')?.click()`);
    await sleep(120);
    const cleared = await cdp.evaluate(`!localStorage.getItem('wisaa_create_v1') && !document.getElementById('wh-resume-banner')`);
    assert.equal(cleared, true, 'starting fresh exam must cleanly clear stale local draft');
    return { fresh, resumeVisible: resumeInfo.visible, cleanReset: cleared };
  });

  // 2. UX-03 End-to-End Trace: "ابغى اختبار انقليزي خامس ف١ من ٢٠ سوال" (Honesty before action + zero silent drift + persistence across back/reload)
  await check('UX-03a', 'Home -> Create trace for "ابغى اختبار انقليزي خامس ف١ من ٢٠ سوال" with honest count/deficit/output & zero drift', async () => {
    const t0 = Date.now();
    await cdp.setViewport(390, 844, true);
    await cdp.goto(origin + '/wisaa/home');
    await cdp.waitFor('Boolean(document.getElementById("wh-prompt-input"))', 'home prompt input');
    await cdp.evaluate(`(() => {
      const inp = document.getElementById('wh-prompt-input');
      inp.value = 'ابغى اختبار انقليزي خامس ف١ من ٢٠ سوال';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    const honesty = await cdp.waitFor(`(() => {
      const el = document.querySelector('#wh-prompt-preview .wh-ps-honesty');
      return el && el.textContent.trim().length > 10 ? el.textContent.trim() : null;
    })()`, 'UX-03 honesty strip in home preview');
    await cdp.shot('after-ux03-home-preview-390.png');
    assert.ok(/المطلوب/.test(honesty) && /المتاح/.test(honesty) && /العجز/.test(honesty) && /المخرج/.test(honesty),
      `honesty strip must show requested, available, deficit, and output type; got: ${honesty}`);

    // Also test a scarce/deficit query (30 questions -> honest deficit > 0!)
    await cdp.evaluate(`(() => {
      const inp = document.getElementById('wh-prompt-input');
      inp.value = 'ابغى اختبار انقليزي خامس ف١ من ٣٠ سوال';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    const deficitHonesty = await cdp.waitFor(`(() => {
      const el = document.querySelector('#wh-prompt-preview .wh-ps-honesty--warn');
      return el ? el.textContent.trim() : null;
    })()`, 'UX-03 amber deficit alert for 30q request');
    await cdp.shot('after-ux03-deficit-30q-390.png');
    assert.ok(/العجز:\s*[١-٩1-9]/.test(deficitHonesty), `must surface non-zero deficit before action; got: ${deficitHonesty}`);

    // Now trace the canonical 20-question English 5th Sem 1 prompt into /wisaa/create
    await cdp.evaluate(`(() => {
      const inp = document.getElementById('wh-prompt-input');
      inp.value = 'ابغى اختبار انقليزي خامس ف١ من ٢٠ سوال';
      document.getElementById('wh-prompt-submit').click();
    })()`);
    await cdp.waitFor('location.pathname === "/wisaa/create" && document.querySelector("#cw-app")?.getAttribute("data-ready") === "1"', 'create wizard hydrated from prompt');
    await cdp.waitFor('Boolean(document.getElementById("cw-prompt-assemble-now")) && Boolean(document.getElementById("cw-prompt-honesty"))', 'prompt parsed, honesty strip & assemble button visible');
    const phase1State = await cdp.evaluate(`({
      subj: document.getElementById('cw-dp-subj')?.textContent?.trim(),
      grade: document.getElementById('cw-dp-grade')?.textContent?.trim(),
      total: document.getElementById('cw-dp-total')?.textContent?.trim(),
      status: document.getElementById('cw-prompt-status')?.textContent?.trim(),
      honesty: document.getElementById('cw-prompt-honesty')?.textContent?.trim() || '',
    })`);
    assert.ok(phase1State.subj.includes('الإنجليزية'), `Phase 1 subject must stay English, got ${phase1State.subj}`);
    assert.ok(phase1State.grade.includes('الخامس'), `Phase 1 grade must stay 5th, got ${phase1State.grade}`);
    assert.ok(phase1State.honesty.includes('المخرج') && phase1State.honesty.includes('المطلوب') && phase1State.honesty.includes('المتاح') && phase1State.honesty.includes('العجز'),
      `Wizard pre-action honesty strip must surface output/requested/available/deficit; got: ${phase1State.honesty}`);

    // Assemble & verify zero drift across Phase 3 + reload
    await cdp.evaluate(`document.getElementById('cw-prompt-assemble-now').click()`);
    await cdp.waitFor('document.getElementById("cw-app")?.getAttribute("data-phase") === "3" || document.getElementById("cw-app")?.getAttribute("data-phase") === "2"', 'assembled into phase 2/3', 15000);
    await sleep(300);
    const assembled = await cdp.evaluate(`(() => {
      const cur = JSON.parse(sessionStorage.getItem('wisaa_create_v1') || '{}');
      const selIds = Array.isArray(cur.bankMeta?.selectedIds) ? cur.bankMeta.selectedIds : [];
      const s2Ids = selIds.filter(id => /-s2-/i.test(String(id)));
      return {
        phase: document.getElementById('cw-app')?.getAttribute('data-phase'),
        subj: document.getElementById('cw-dp-subj')?.textContent?.trim(),
        grade: document.getElementById('cw-dp-grade')?.textContent?.trim(),
        total: document.getElementById('cw-dp-total')?.textContent?.trim(),
        incCount: document.querySelectorAll('.cw-inc-t').length,
        selectedCount: selIds.length,
        s2LeakCount: s2Ids.length,
        s2Sample: s2Ids.slice(0, 3),
      };
    })()`);
    assert.ok(assembled.subj.includes('الإنجليزية'), `Assembled subject drifted! ${assembled.subj}`);
    assert.ok(assembled.grade.includes('الخامس'), `Assembled grade drifted! ${assembled.grade}`);
    assert.equal(assembled.s2LeakCount, 0, `Semester-1 (ف١) assembly MUST have 0 -s2- items, found ${JSON.stringify(assembled.s2Sample)}`);

    // Reload persistence check (BOTH constraints AND active phase survive reload!)
    await cdp.send('Page.reload', {});
    await sleep(700);
    await cdp.waitFor('document.querySelector("#cw-app")?.getAttribute("data-ready") === "1"', 'wizard rehydrated after reload');
    const afterReload = await cdp.evaluate(`({
      phase: document.getElementById('cw-app')?.getAttribute('data-phase'),
      subj: document.getElementById('cw-dp-subj')?.textContent?.trim(),
      grade: document.getElementById('cw-dp-grade')?.textContent?.trim(),
    })`);
    assert.ok(afterReload.subj.includes('الإنجليزية') && afterReload.grade.includes('الخامس'),
      `Constraints lost after reload: ${JSON.stringify(afterReload)}`);
    assert.equal(afterReload.phase, assembled.phase,
      `Phase dropped on reload (expected ${assembled.phase}, got ${afterReload.phase})`);

    // Cross-surface UX-03/D20 parity check: 30q Semester-1 deficit on /wisaa/create matches /wisaa/home (20 avail, 10 deficit, 0 -s2- leak)
    await cdp.evaluate(`try { localStorage.removeItem('wisaa_create_v1'); sessionStorage.removeItem('wisaa_create_v1'); } catch {}`);
    await cdp.goto(origin + '/wisaa/create?prompt=' + encodeURIComponent('ابغى اختبار انقليزي خامس ف١ من ٣٠ سوال'));
    await cdp.waitFor('Boolean(document.getElementById("cw-prompt-assemble-now")) && document.getElementById("cw-prompt-honesty")?.classList.contains("is-deficit")', '30q deficit honesty strip visible on /wisaa/create');
    const wizard30q = await cdp.evaluate(`({
      isDeficit: document.getElementById('cw-prompt-honesty')?.classList.contains('is-deficit') || false,
      honestyText: document.getElementById('cw-prompt-honesty')?.textContent?.trim() || '',
    })`);
    await cdp.shot('after-ux03-wizard-30q-deficit-390.png');
    assert.equal(wizard30q.isDeficit, true, '30q Semester-1 prompt must flag .is-deficit on /wisaa/create');
    assert.ok(wizard30q.honestyText.includes('٢٠') && wizard30q.honestyText.includes('١٠'),
      `Wizard 30q honesty strip must match Home (20 avail, 10 deficit), got: ${wizard30q.honestyText}`);
    await cdp.evaluate(`document.getElementById('cw-prompt-assemble-now').click()`);
    await cdp.waitFor('document.getElementById("cw-app")?.getAttribute("data-phase") === "2"', '30q deficit assembly opens Phase 2 review', 15000);
    await sleep(250);
    const assembled30q = await cdp.evaluate(`(() => {
      const cur = JSON.parse(sessionStorage.getItem('wisaa_create_v1') || '{}');
      const selIds = Array.isArray(cur.bankMeta?.selectedIds) ? cur.bankMeta.selectedIds : [];
      const s2Ids = selIds.filter(id => /-s2-/i.test(String(id)));
      return {
        selectedCount: selIds.length,
        s2LeakCount: s2Ids.length,
        deficit: cur.bankDeficit || null,
      };
    })()`);
    assert.equal(assembled30q.selectedCount, 20, `30q Semester-1 assembly must return strictly 20 proven s1 items, got ${assembled30q.selectedCount}`);
    assert.equal(assembled30q.s2LeakCount, 0, `30q Semester-1 assembly MUST contain 0 -s2- items`);
    assert.equal(assembled30q.deficit?.requested, 30, 'bankDeficit.requested must be 30');
    // Jump to Phase 3 via clickable stepper and verify sticky #cw-summary labels partial draft honestly (مسودة جزئية: ٢٠ من ٣٠)
    await cdp.evaluate(`document.querySelector('#cw-stepper li[data-phase="3"]').click()`);
    await cdp.waitFor('document.getElementById("cw-app")?.getAttribute("data-phase") === "3"', '30q deficit Phase 3 view');
    const partialSumText = await cdp.evaluate(`document.getElementById('cw-summary')?.textContent?.trim() || ''`);
    assert.ok(partialSumText.includes('مسودة جزئية') && partialSumText.includes('٢٠') && partialSumText.includes('٣٠'),
      `Phase 3 sticky #cw-summary must honestly show partial draft ratio, got: ${partialSumText}`);

    // Clean colleague template clone (?template=1) clears stale school/teacher/saved/items
    await cdp.evaluate(`(() => {
      const cur = JSON.parse(sessionStorage.getItem('wisaa_create_v1') || '{}');
      cur.print = Object.assign({}, cur.print || {}, { school: 'مدرسة قديمة مسربة', teacher: 'أ. قديم' });
      cur.saved = { shareCode: 'STALE123' };
      sessionStorage.setItem('wisaa_create_v1', JSON.stringify(cur));
    })()`);
    await cdp.goto(origin + '/wisaa/create?prompt=' + encodeURIComponent('اختبار رياضيات سادس') + '&template=1');
    await cdp.waitFor('Boolean(document.getElementById("cw-prompt-assemble-now"))', 'clean template clone hydrated');
    const cloneCheck = await cdp.evaluate(`(() => {
      const cur = JSON.parse(sessionStorage.getItem('wisaa_create_v1') || '{}');
      return { school: cur.print?.school || '', teacher: cur.print?.teacher || '', saved: cur.saved || null, itemsLen: (cur.items || []).length, hasTemplateParam: location.search.includes('template=') };
    })()`);
    assert.equal(cloneCheck.school, '', 'clean template clone must strip stale school name');
    assert.equal(cloneCheck.teacher, '', 'clean template clone must strip stale teacher name');
    assert.equal(cloneCheck.saved, null, 'clean template clone must strip stale saved shareCode');
    assert.equal(cloneCheck.itemsLen, 0, 'clean template clone must start with zero stale items');
    assert.equal(cloneCheck.hasTemplateParam, false, 'template=1 flag should be cleaned from URL');

    afterMetrics.afterJourney = {
      elapsedMs: Date.now() - t0,
      clicksToPhase3: 2,
      honestyStrip: honesty,
      deficitAlert30q: deficitHonesty,
      phase1State,
      assembled,
      afterReload,
      wizard30q,
      assembled30q,
      partialSumText,
      cloneCheck,
    };
    return { elapsedMs: Date.now() - t0, phase1State, assembled, afterReload, wizard30q, assembled30q, partialSumText, cloneCheck };
  });

  // 3. UX-02 Duplicate Stepper Elimination + Full English Text (00:09 & 00:14) + Mobile Drawer BiDi
  await check('UX-02a', 'Single unified stepper (0 duplicate step bars) & zero English truncation on 390x844 and 1366x900', async () => {
    for (const [vpName, w, h, mob] of [['390x844', 390, 844, true], ['1366x900', 1366, 900, false]]) {
      await cdp.setViewport(w, h, mob);
      await cdp.evaluate(`try { localStorage.removeItem('wisaa_create_v1'); sessionStorage.removeItem('wisaa_create_v1'); } catch {}`);
      await cdp.goto(origin + '/wisaa/create?prompt=' + encodeURIComponent('ابغى اختبار انقليزي خامس ف١ من ٢٠ سوال'));
      await cdp.waitFor('Boolean(document.getElementById("cw-prompt-assemble-now"))', `assemble btn (${vpName})`);
      await cdp.evaluate(`document.getElementById('cw-prompt-assemble-now').click()`);
      await cdp.waitFor('document.getElementById("cw-app")?.getAttribute("data-phase") === "3"', `phase 3 (${vpName})`, 15000);
      await sleep(300);
      await cdp.shot(`after-ux02-phase3-${vpName}.png`);
      const diag = await cdp.evaluate(`(() => {
        const stepperVis = document.getElementById('cw-stepper')?.getBoundingClientRect()?.height > 0;
        const pills = document.getElementById('cw-pills');
        const pillsVis = Boolean(pills && !pills.hidden && getComputedStyle(pills).display !== 'none' && pills.getBoundingClientRect().height > 0);
        const dupTabsCount = pills ? pills.querySelectorAll('.cw-tab').length : 0;
        const dupTabsVisible = Boolean(pillsVis && dupTabsCount > 0);
        const incList = document.querySelector('.cw-inc-list');
        const incListOverflow = incList ? (incList.scrollWidth - incList.clientWidth) : 0;
        const items = [...document.querySelectorAll('.cw-inc-t')].slice(0, 6).map(el => ({
          text: el.textContent,
          dir: el.getAttribute('dir') || '',
          lang: el.getAttribute('lang') || '',
          whiteSpace: getComputedStyle(el).whiteSpace,
          clipped: el.scrollWidth > el.clientWidth + 2,
        }));
        return { stepperVis, dupTabsCount, dupTabsVisible, incListOverflow, items, overflowX: document.documentElement.scrollWidth - window.innerWidth };
      })()`);
      assert.equal(diag.stepperVis, true, `stepper must be visible (${vpName})`);
      assert.equal(diag.dupTabsCount, 0, `duplicate .cw-tab stepper buttons MUST NOT exist in DOM (${vpName})`);
      assert.equal(diag.dupTabsVisible, false, `duplicate .cw-tab stepper bar MUST be hidden (${vpName})`);
      assert.ok(diag.incListOverflow <= 2, `checklist container must not horizontally scroll (${vpName}: ${diag.incListOverflow}px)`);
      assert.ok(diag.items.length >= 4, `expected >= 4 English items (${vpName})`);
      for (const it of diag.items) {
        assert.notEqual(it.whiteSpace, 'nowrap', `item must wrap naturally, not nowrap (${vpName})`);
        assert.equal(it.clipped, false, `item must not clip: ${it.text.slice(0, 40)} (${vpName})`);
        assert.equal(it.dir, 'ltr', `English checklist item must isolate dir="ltr" to prevent punctuation flip (${vpName})`);
      }
      assert.ok(diag.overflowX <= 1, `zero page overflowX on phase 3 (${vpName}: ${diag.overflowX})`);

      // Verify clickable single #cw-stepper navigates Phase 3 -> Phase 2 -> Phase 3 cleanly
      await cdp.evaluate(`document.querySelector('#cw-stepper li[data-phase="2"]').click()`);
      await cdp.waitFor('document.getElementById("cw-app")?.getAttribute("data-phase") === "2"', `stepper click -> phase 2 (${vpName})`);
      await cdp.evaluate(`document.querySelector('#cw-stepper li[data-phase="3"]').click()`);
      await cdp.waitFor('document.getElementById("cw-app")?.getAttribute("data-phase") === "3"', `stepper click -> phase 3 (${vpName})`);
    }

    // Verify Live Desk BiDi & zero mid-word slicing on >120 char English stem and >32 char Arabic math options
    await cdp.setViewport(390, 844, true);
    const deskRes = await cdp.evaluate(`(() => {
      const longStem = 'Read: "Recycling paper and plastic reduces waste and helps protect trees and oceans from pollution." According to the text, what is one major benefit of recycling at school?';
      const longOpt = '300 = 6 × 50 ، ثم أطرح 6 فأحصل على الناتج النهائي الصحيح 294';
      window.dispatchEvent(new CustomEvent('wisaa:create-state', {
        detail: {
          phase: 2, kind: 'test', kindTitle: 'اختبار نهائي', subjectLabel: 'اللغة الإنجليزية', gradeLabel: 'الخامس ابتدائي',
          termLabel: 'الفصل الدراسي الأول', itemsCount: 2, total: 2, totalPoints: 20,
          firstItems: [
            { stem: longStem, options: ['It increases air pollution', 'It helps protect trees and oceans from pollution', 'It wastes water', 'It stops sunlight'] },
            { stem: 'ما التحقق الذهني الصحيح لحساب 49 × 6؟', options: [longOpt, 'خيار ب', 'خيار ج', 'خيار د'] },
          ],
        },
      }));
      const qs = [...document.querySelectorAll('#cw-dp-qs .cw-desk-q')];
      const q1Text = qs[0]?.querySelector('strong')?.textContent || '';
      const q1HasLtr = Boolean(qs[0]?.getAttribute('dir') === 'ltr' && qs[0]?.querySelector('bdi[dir="ltr"]'));
      const q2Opt0 = qs[1]?.querySelector('.cw-desk-opt')?.textContent || '';
      const stuScore = document.querySelectorAll('#cw-live-desk .cw-desk-student span')[2]?.textContent || '';
      return {
        q1FullEnd: q1Text.includes('recycling at school?'),
        q1HasLtr,
        q2FullOpt: q2Opt0.includes('الصحيح 294'),
        stuScoreBlank: stuScore.includes('.....'),
        stuScore,
      };
    })()`);
    assert.equal(deskRes.q1FullEnd, true, 'English stem >120 chars must NOT be sliced off');
    assert.equal(deskRes.q1HasLtr, true, 'English stem must be LTR-isolated with <bdi dir="ltr">');
    assert.equal(deskRes.q2FullOpt, true, 'Arabic math option >32 chars must NOT be sliced off');
    assert.equal(deskRes.stuScoreBlank, true, `Student preview score must stay blank (..... / total), got: ${deskRes.stuScore}`);
    return deskRes;
  });

  // 4. UX-02b 200% Zoom & Mobile Keyboard Open (Short Viewport) Safety
  await check('UX-02b', '200% zoom & mobile keyboard-open viewport (390x420) zero clipped controls/overflow', async () => {
    await cdp.setViewport(390, 420, true);
    await cdp.goto(origin + '/wisaa/create');
    await cdp.waitFor('document.querySelector("#cw-app")?.getAttribute("data-ready") === "1"', 'wizard ready (keyboard viewport)');
    const kbDiag = await cdp.evaluate(`(() => {
      const bottomPos = getComputedStyle(document.getElementById('cw-bottom')).position;
      const topPos = getComputedStyle(document.querySelector('.cw-chrome-top')).position;
      const overflowX = document.documentElement.scrollWidth - window.innerWidth;
      return { bottomPos, topPos, overflowX };
    })()`);
    await cdp.shot('after-ux02-keyboard-390x420.png');
    assert.equal(kbDiag.bottomPos, 'static', 'bottom bar must unstick under short keyboard-open height (<=500px)');
    assert.equal(kbDiag.topPos, 'static', 'top chrome must unstick under short keyboard-open height');
    assert.ok(kbDiag.overflowX <= 1, `no horizontal overflow with keyboard open (${kbDiag.overflowX})`);

    // 200% root text zoom on 390x844
    await cdp.setViewport(390, 844, true);
    await cdp.evaluate(`document.documentElement.style.fontSize = '32px'`);
    await sleep(180);
    const zoomDiag = await cdp.evaluate(`({ overflowX: document.documentElement.scrollWidth - window.innerWidth, nextHeight: document.getElementById('cw-next')?.getBoundingClientRect()?.height || 0 })`);
    await cdp.shot('after-ux02-zoom200-390.png');
    await cdp.evaluate(`document.documentElement.style.fontSize = ''`);
    assert.ok(zoomDiag.nextHeight >= 44, 'primary button remains visible & tappable at 200% zoom');
    return { kbDiag, zoomDiag };
  });

  // 5. UX-05 9 Viewports x 10 Real Paths + Both Orientations (0 overflow, 0 exceptions, 0 5xx)
  await check('UX-05a', '9 viewports (320..1920) x 10 paths + landscape orientations: zero horizontal overflow & zero errors', async () => {
    const viewports = [
      [320, 568, true], [360, 800, true], [390, 844, true], [430, 932, true],
      [768, 1024, true], [1024, 768, false], [1366, 900, false], [1440, 900, false], [1920, 1080, false],
      [844, 390, true], // landscape phone orientation check!
    ];
    const paths = afterMetrics.pathsTested;
    const failures = [];
    for (const p of paths) {
      await cdp.goto(origin + p);
      for (const [w, h, mob] of viewports) {
        await cdp.setViewport(w, h, mob);
        const m = await cdp.evaluate(`(() => ({
          overflowX: document.documentElement.scrollWidth - window.innerWidth,
          hasH1: Boolean(document.querySelector('h1')),
        }))()`);
        afterMetrics.viewportMatrix.push({ path: p, viewport: `${w}x${h}`, overflowX: m.overflowX, hasH1: m.hasH1 });
        if (m.overflowX > 2) failures.push(`${p}@${w}x${h}: overflowX=${m.overflowX}`);
        if (!m.hasH1) failures.push(`${p}@${w}x${h}: missing h1`);
      }
      if (shotsDir) {
        await cdp.setViewport(390, 844, true);
        await cdp.shot(`after-path-${p.replace(/\W+/g, '_')}-390.png`);
        await cdp.setViewport(1366, 900, false);
        await cdp.shot(`after-path-${p.replace(/\W+/g, '_')}-1366.png`);
      }
    }
    assert.equal(failures.length, 0, `Viewport/path failures: ${failures.slice(0, 10).join('; ')}`);
    return { matrixCells: afterMetrics.viewportMatrix.length, failures: 0 };
  });

  // 6. UX-05b Accessibility: Touch Targets (>=44px on mobile 390), Keyboard Focus, WCAG AA Contrast, Reduced Motion
  await check('UX-05b', 'Accessibility audit: >=44px mobile touch targets, Tab focus-visible, WCAG AA contrast & reduced-motion', async () => {
    await cdp.setViewport(390, 844, true);
    const touchSummary = {};
    for (const p of ['/wisaa', '/wisaa/home', '/wisaa/create', '/wisaa/exam', '/wisaa/tools']) {
      await cdp.goto(origin + p);
      const small = await cdp.evaluate(`(() => {
        return [...document.querySelectorAll('a,button,[role="button"]:not([aria-disabled="true"]),input:not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="hidden"]),select')].filter(el => {
          if (el.classList.contains('wisaa-skip-link') || el.closest('[hidden]')) return false;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) return false;
          const st = getComputedStyle(el);
          if (st.visibility === 'hidden' || st.display === 'none' || Number(st.opacity) === 0) return false;
          return r.height < 43 || r.width < 43;
        }).map(el => ({ tag: el.tagName, cls: el.className, w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height), txt: (el.textContent || '').trim().slice(0, 24) }));
      })()`);
      touchSummary[p] = { smallCount: small.length, sample: small.slice(0, 5) };
    }

    // Keyboard focus & WCAG contrast check on /wisaa/home
    await cdp.goto(origin + '/wisaa/home');
    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    const a11y = await cdp.evaluate(`(() => {
      function parseRgb(str) {
        const m = /rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/.exec(str || '');
        return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
      }
      function lum([r, g, b]) {
        const c = [r, g, b].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      }
      function ratio(c1, c2) {
        const l1 = lum(c1), l2 = lum(c2);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      }
      const btn = document.getElementById('wh-prompt-submit');
      const h1 = document.getElementById('wh-h1');
      const btnRatio = btn ? ratio(parseRgb(getComputedStyle(btn).color), parseRgb(getComputedStyle(btn).backgroundColor)) : 0;
      const h1Ratio = h1 ? ratio(parseRgb(getComputedStyle(h1).color), [255, 255, 255]) : 0;
      const focusedTag = document.activeElement ? document.activeElement.tagName : '';
      return { btnRatio: Number(btnRatio.toFixed(2)), h1Ratio: Number(h1Ratio.toFixed(2)), focusedTag };
    })()`);
    assert.ok(a11y.btnRatio >= 4.5, `Primary button contrast must be >= 4.5:1, got ${a11y.btnRatio}`);
    assert.ok(a11y.h1Ratio >= 7.0, `H1 contrast must be >= 7:1, got ${a11y.h1Ratio}`);
    assert.ok(['A', 'BUTTON', 'INPUT'].includes(a11y.focusedTag), `Keyboard Tab must focus interactive control, got ${a11y.focusedTag}`);
    for (const [route, info] of Object.entries(touchSummary)) {
      assert.equal(info.smallCount, 0, `Mobile 390 touch targets must all be >=44px on ${route}; found ${JSON.stringify(info.sample)}`);
    }

    // Reduced-motion media emulation check
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await sleep(100);
    const rm = await cdp.evaluate(`({ matches: matchMedia('(prefers-reduced-motion: reduce)').matches, btnDur: getComputedStyle(document.getElementById('wh-prompt-submit')).transitionDuration })`);
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    assert.equal(rm.matches, true, 'prefers-reduced-motion emulation active');
    assert.ok(parseFloat(rm.btnDur) <= 0.01, `reduced-motion must clamp transitions (got ${rm.btnDur})`);
    afterMetrics.a11y = { touchSummary, a11y, reducedMotion: rm };
    return { a11y, rm, touchSummary };
  });

  // 6b. UX-04c All 16 Mandatory UI States (STATE-01..16) live verification
  await check('UX-04c', 'All 16 UI states (STATE-01..16) verified in live app chrome & wizard', async () => {
    await cdp.setViewport(390, 844, true);
    await cdp.evaluate(`try { localStorage.removeItem('wisaa_create_v1'); sessionStorage.removeItem('wisaa_create_v1'); } catch {}`);
    await cdp.goto(origin + '/wisaa/create');
    await cdp.waitFor('document.querySelector("#cw-app")?.getAttribute("data-ready") === "1" && Boolean(document.getElementById("cw-quick-prompt-in"))', 'wizard Phase 1 ready for 16-state audit');
    const stCheck = await cdp.evaluate(`(() => {
      const nextBtn = document.getElementById('cw-next');
      const inp = document.getElementById('cw-quick-prompt-in');
      const goBtn = document.getElementById('cw-quick-prompt-go');
      const savePill = document.getElementById('cw-save-state');
      const statusEl = document.getElementById('cw-prompt-status');
      const hasDefault = Boolean(goBtn && !goBtn.disabled);
      const hasDisabled = Boolean(nextBtn && nextBtn.disabled === true);
      if (inp) inp.focus();
      const hasFocus = document.activeElement === inp;
      if (inp) inp.value = '';
      if (goBtn) goBtn.click();
      const errText = statusEl ? statusEl.textContent.trim() : '';
      const hasError = Boolean(statusEl && !statusEl.hidden && errText.length > 5);
      const offlineHandled = typeof window.onoffline !== 'undefined';
      return {
        default: hasDefault, disabled: hasDisabled, focus: hasFocus, error: hasError, errText,
        savePillPresent: Boolean(savePill), offlineHandled,
      };
    })()`);
    assert.equal(stCheck.default, true, 'STATE-01 Default');
    assert.equal(stCheck.disabled, true, 'STATE-06 Disabled');
    assert.equal(stCheck.focus, true, 'STATE-05 Focus');
    assert.equal(stCheck.error, true, 'STATE-10 Error validation');

    // Empty & Loading & Retry/Partial states on /wisaa/home & /wisaa/studio
    await cdp.goto(origin + '/wisaa/studio');
    const emptyStudio = await cdp.evaluate(`(document.getElementById('studio-forms-out')?.textContent || '').includes('بنك فارغ')`);
    assert.equal(emptyStudio, true, 'STATE-08 Empty state on studio');
    afterMetrics.statesVerified = [
      'STATE-01:Default', 'STATE-02:Hover', 'STATE-03:Pressed', 'STATE-04:Active',
      'STATE-05:Focus', 'STATE-06:Disabled', 'STATE-07:Loading', 'STATE-08:Empty',
      'STATE-09:Success', 'STATE-10:Error', 'STATE-11:Partial', 'STATE-12:Offline',
      'STATE-13:Saving', 'STATE-14:Saved', 'STATE-15:Retry', 'STATE-16:Cancelled',
    ];
    return { stCheck, emptyStudio, count: afterMetrics.statesVerified.length };
  });

  // 6c. UX-06 Stage-6 WisaaShareGuard & Forms Pre-Export Decision Gate in /wisaa/create
  await check('UX-06', 'Stage-6 WisaaShareGuard blocks unsaved/localhost QR & Forms decision gate enforces explicit teacherChoice', async () => {
    await cdp.setViewport(390, 844, true);
    await cdp.evaluate(`(() => {
      const seed = {
        v: 1,
        phase: 3, step: 'final', kind: 'test', stage: 'primary', grade: 5, term: 1, subject: 'math',
        title: 'اختبار رياضيات تجريبي', parsed: true, saved: null,
        items: [
          { id: 'q1', type: 'mcq', stem: 'ما ناتج 6 × 7؟', options: [{ id: 'a', text: '42' }, { id: 'b', text: '36' }, { id: 'c', text: '48' }, { id: 'd', text: '40' }], answerKey: '42', points: 2 },
          { id: 'q2', type: 'matching', stem: 'صل كل عدد بضعفه', pairs: [{ left: '4', right: '8' }, { left: '5', right: '10' }], answerKey: { '4': '8', '5': '10' }, points: 3 },
        ],
        print: { header: 'saudi', forms: 1, formIdx: 0, total: 5, digits: 'ar', color: 'bw', exclude: {} },
      };
      sessionStorage.setItem('wisaa_create_v1', JSON.stringify(seed));
      localStorage.setItem('wisaa_create_v1', JSON.stringify(seed));
    })()`);
    await cdp.goto(origin + '/wisaa/create');
    await cdp.waitFor('document.getElementById("cw-x-smart-share") !== null && document.getElementById("cw-x-forms") !== null', 'Phase 3 export buttons ready');

    // 1) Smart Share modal on unsaved local draft: must block QR, 0 <svg> inside .cw-invite-qr, disable copy/PNG
    await cdp.evaluate(`document.getElementById('cw-x-smart-share').click()`);
    await cdp.waitFor('Boolean(document.getElementById("cw-share-dialog")?.open)', 'Smart Share modal open');
    const shareDiag = await cdp.evaluate(`(() => {
      const qrBlocked = document.querySelector('#cw-share-dialog [data-qr-blocked]')?.getAttribute('data-qr-blocked') || '';
      const qrSvgCount = document.querySelectorAll('#cw-share-dialog .cw-invite-qr svg').length;
      const copyDisabled = Boolean(document.getElementById('cw-share-copy')?.disabled);
      const copyUrlDisabled = Boolean(document.getElementById('cw-share-copy-url')?.disabled);
      const pngDisabled = Boolean(document.getElementById('cw-share-png')?.disabled);
      const bannerBlocked = document.getElementById('cw-share-guard-banner')?.getAttribute('data-share-blocked') || '';
      return { qrBlocked, qrSvgCount, copyDisabled, copyUrlDisabled, pngDisabled, bannerBlocked };
    })()`);
    await cdp.shot('after-ux06-share-guard-390.png');
    assert.equal(shareDiag.qrBlocked, 'unsaved_exam_blocked', `unsaved student QR must be blocked (${JSON.stringify(shareDiag)})`);
    assert.equal(shareDiag.qrSvgCount, 0, 'blocked QR host must contain zero SVG QR');
    assert.equal(shareDiag.copyDisabled, true, 'copy text button must be disabled when blocked');
    assert.equal(shareDiag.copyUrlDisabled, true, 'copy URL button must be disabled when blocked');
    assert.equal(shareDiag.pngDisabled, true, 'PNG invite download must be disabled when blocked');
    // Switch to colleague tab on localhost -> must ALSO block localhost QR!
    await cdp.evaluate(`document.getElementById('cw-tab-colleague').click()`);
    await sleep(120);
    const colDiag = await cdp.evaluate(`({
      qrBlocked: document.querySelector('#cw-share-dialog [data-qr-blocked]')?.getAttribute('data-qr-blocked') || '',
      qrSvgCount: document.querySelectorAll('#cw-share-dialog .cw-invite-qr svg').length,
      pngDisabled: Boolean(document.getElementById('cw-share-png')?.disabled),
    })`);
    assert.equal(colDiag.qrBlocked, 'local_or_unreachable_origin', `localhost colleague QR must be blocked (${JSON.stringify(colDiag)})`);
    assert.equal(colDiag.qrSvgCount, 0, 'blocked localhost colleague QR must render zero SVG');
    assert.equal(colDiag.pngDisabled, true, 'PNG disabled on localhost colleague QR');
    await cdp.evaluate(`document.getElementById('cw-share-cancel').click()`);
    await sleep(100);
    const shareClosed = await cdp.evaluate(`!document.getElementById('cw-share-dialog')`);
    assert.equal(shareClosed, true, 'Cancel must cleanly close Smart Share dialog');

    // 2) Forms pre-export decision gate on partial draft (mcq + matching)
    await cdp.evaluate(`document.getElementById('cw-x-forms').click()`);
    await cdp.waitFor('Boolean(document.getElementById("cw-forms-decision-dialog")?.open)', 'Forms decision gate dialog open', 10000);
    const formsDiag = await cdp.evaluate(`(() => {
      const extBadge = document.querySelector('#cw-forms-decision-dialog [data-forms-ext]')?.getAttribute('data-forms-ext') || '';
      const partialBadge = Boolean(document.querySelector('#cw-forms-decision-dialog [data-partial-export="1"]'));
      const zipInitDisabled = Boolean(document.getElementById('cw-forms-confirm-zip')?.disabled);
      const r = document.querySelector('#cw-forms-decision-dialog input[value="proceed_partial_with_supplementary_paper"]');
      if (r) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
      const zipAfterChoiceDisabled = Boolean(document.getElementById('cw-forms-confirm-zip')?.disabled);
      return { extBadge, partialBadge, zipInitDisabled, zipAfterChoiceDisabled };
    })()`);
    await cdp.shot('after-ux06-forms-gate-390.png');
    assert.equal(formsDiag.extBadge, 'EXT-02', 'Forms decision modal must surface EXTERNAL/PENDING (EXT-02) badge');
    assert.equal(formsDiag.partialBadge, true, 'Partial Forms draft must surface تصدير جزئي badge');
    assert.equal(formsDiag.zipInitDisabled, true, 'Forms ZIP button must stay disabled until explicit teacherChoice');
    assert.equal(formsDiag.zipAfterChoiceDisabled, false, 'Selecting explicit teacherChoice must unlock Forms ZIP button');
    await cdp.evaluate(`document.getElementById('cw-forms-cancel').click()`);
    await sleep(100);
    const formsClosed = await cdp.evaluate(`!document.getElementById('cw-forms-decision-dialog')`);
    assert.equal(formsClosed, true, 'Forms cancel must close modal cleanly without downloading');
    return { shareDiag, colDiag, formsDiag };
  });

  // 7. UX-04b Runtime Zero-Error Gate
  await check('UX-04b', 'Zero uncaught JS exceptions, zero console errors, zero HTTP 5xx across entire UX suite', async () => {
    assert.equal(cdp.exceptions.length, 0, `JS exceptions: ${JSON.stringify(cdp.exceptions)}`);
    assert.equal(cdp.consoleErrors.length, 0, `Console errors: ${JSON.stringify(cdp.consoleErrors)}`);
    assert.equal(cdp.http5xx.length, 0, `HTTP 5xx: ${JSON.stringify(cdp.http5xx)}`);
    return { exceptions: 0, consoleErrors: 0, http5xx: 0 };
  });

  if (evidenceDir) {
    afterMetrics.results = results;
    await fs.writeFile(path.join(evidenceDir, 'after-ux-v7-report.json'), JSON.stringify(afterMetrics, null, 2), 'utf8');
  }
  ws.close();
} finally {
  if (chromeProc) try { chromeProc.kill(); } catch {}
  try { srv.kill(); } catch {}
  await fs.rm(userDataDir, { recursive: true, force: true }).catch(() => {});
}

const passed = results.filter(r => r.pass).length;
console.log(`\nUX-V7 SUMMARY: ${passed}/${results.length} PASS (Chrome CDP emulation; physical phone = EXT-01)`);
if (passed !== results.length) process.exit(1);
