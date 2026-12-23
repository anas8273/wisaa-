// V8 Teacher UX, Competitor-Killer Craft & V7 Cosmetic Closure Verification Suite
// Drives real local dev-public81-draft.mjs against headless Chrome CDP with zero external deps.
// Verifies all 6 V8 deliverables + all 4 V7 cosmetic notes + mobile >=44px touch targets + 0 overflow.
// Usage:
//   node scripts/check-wisaa-v8-ux.mjs
//   node scripts/check-wisaa-v8-ux.mjs --evidence-dir <privateDir>
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const chrome = process.env.CHROME_BIN || process.env.NAFES_CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const evIdx = process.argv.indexOf('--evidence-dir');
const evidenceDir = evIdx >= 0 && process.argv[evIdx + 1] ? path.resolve(process.argv[evIdx + 1]) : null;
const shotsDir = evidenceDir ? path.join(evidenceDir, 'v8-shots') : null;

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
  async waitFor(expr, label, timeoutMs = 14000) {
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
  '--no-build', '--host', '127.0.0.1', '--teacher-qa', '--plan-qa', '--port', String(port),
], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
let srvErr = '';
srv.stderr.on('data', d => { srvErr += String(d); });

async function waitServer() {
  const dl = Date.now() + 60000;
  while (Date.now() < dl) {
    try { const r = await fetch(origin + '/wisaa'); if (r.ok) return; } catch {}
    await sleep(250);
  }
  throw new Error('Local draft server failed to start: ' + srvErr);
}

const userDataDir = path.join(root, `.sites-runtime/tmp-ux-v8-${process.pid}`);
await fs.rm(userDataDir, { recursive: true, force: true }).catch(() => {});
let chromeProc;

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

  // 1. V8-UX-01: School Profile Persistence + Feminine Auto-Toggle + 1-Click Reset + Recent 3 Presets + Home Quick-Recall
  await check('V8-UX-01', 'School profile (wisaa_school_profile_v8) persistence, auto-feminine, 0 ministry default, recent-3 recall & 1-click reset', async () => {
    await cdp.setViewport(1366, 900, false);
    await cdp.goto(origin + '/wisaa/create');
    await cdp.waitFor('document.getElementById("cw-school-profile-card") !== null', 'school profile card on /wisaa/create');
    await cdp.evaluate(`(() => {
      const det = document.getElementById('cw-school-profile-card');
      det.open = true;
      document.getElementById('cw-prof-edudir').value = 'الإدارة العامة للتعليم بمنطقة الرياض';
      document.getElementById('cw-prof-school').value = 'ابتدائية البيان النموذجية';
      document.getElementById('cw-prof-teacher').value = 'أ. نورة العتيبي';
      document.getElementById('cw-prof-principal').value = 'أ. سارة الدوسري';
      document.getElementById('cw-prof-total').value = '30';
      document.getElementById('cw-prof-turnover').value = 'ar_flip';
      const fem = document.getElementById('cw-prof-fem');
      fem.checked = true; fem.dispatchEvent(new Event('change', { bubbles: true }));
      const ink = document.getElementById('cw-prof-ink');
      ink.checked = true; ink.dispatchEvent(new Event('change', { bubbles: true }));
      const omr = document.getElementById('cw-prof-omr-strip');
      omr.checked = true; omr.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('cw-profile-save-btn').click();
    })()`);
    await sleep(200);
    const savedProfile = await cdp.evaluate(`(() => {
      const p = JSON.parse(localStorage.getItem('wisaa_school_profile_v8') || 'null');
      const cur = JSON.parse(sessionStorage.getItem('wisaa_create_v1') || '{}');
      const lblTeacher = document.querySelector('label[for="cw-prof-teacher"]')?.textContent?.trim() || '';
      const lblPrincipal = document.querySelector('label[for="cw-prof-principal"]')?.textContent?.trim() || '';
      return { p, curPrint: cur.print || {}, lblTeacher, lblPrincipal };
    })()`);
    assert.equal(savedProfile.p?.school, 'ابتدائية البيان النموذجية');
    assert.equal(savedProfile.p?.staffGender, 'female');
    assert.equal(savedProfile.p?.studentGender, 'girls');
    assert.equal(savedProfile.p?.inkSaver, true);
    assert.equal(savedProfile.p?.turnOverStyle, 'ar_flip');
    assert.equal(savedProfile.p?.embeddedOmrStrip, true);
    assert.equal(savedProfile.p?.defaultTotal, 30);
    assert.equal(savedProfile.curPrint.ministry, false, 'ministry default must remain false');
    assert.equal(savedProfile.curPrint.gov2, '', 'gov2 must stay empty with zero hardcoded default');
    assert.equal(savedProfile.lblTeacher, 'اسم المعلمة', 'auto-feminine label should update to اسم المعلمة');
    assert.equal(savedProfile.lblPrincipal, 'مديرة المدرسة', 'auto-feminine label should update to مديرة المدرسة');

    // Clear session draft + seed recent presets & verify fresh exam auto-fills from profile
    await cdp.evaluate(`(() => {
      sessionStorage.removeItem('wisaa_create_v1');
      localStorage.removeItem('wisaa_create_v1');
      localStorage.setItem('wisaa_recent_presets_v8', JSON.stringify([
        { id: 'test|p5|english|1|20', label: 'اختبار — اللغة الإنجليزية — الخامس الابتدائي — ف١ (٢٠ سؤال)', kind: 'test', stage: 'primary', grade: 5, gradeId: 'p5', subject: 'english', term: 1, count: 20, total: 20, prompt: 'اختبار إنجليزي خامس ف١ من ٢٠ سؤالًا', at: Date.now() },
        { id: 'worksheet|p6|math|1|10', label: 'ورقة عمل — الرياضيات — السادس الابتدائي — ف١ (١٠ سؤال)', kind: 'worksheet', stage: 'primary', grade: 6, gradeId: 'p6', subject: 'math', term: 1, count: 10, total: 10, prompt: 'ورقة عمل رياضيات سادس ف١ من ١٠ أسئلة', at: Date.now() - 1000 },
      ]));
    })()`);
    await cdp.goto(origin + '/wisaa/create');
    await cdp.waitFor('document.getElementById("cw-recent-presets") !== null', 'recent 3 presets strip rendered');
    const prefilled = await cdp.evaluate(`(() => {
      const cur = JSON.parse(sessionStorage.getItem('wisaa_create_v1') || '{}');
      return { school: cur.print?.school, teacher: cur.print?.teacher, inkSaver: cur.print?.inkSaver, turnOverStyle: cur.print?.turnOverStyle, embeddedOmrStrip: cur.print?.embeddedOmrStrip, total: cur.print?.total, recentCount: document.querySelectorAll('#cw-recent-presets .cw-recent-pill').length };
    })()`);
    assert.equal(prefilled.school, 'ابتدائية البيان النموذجية', 'fresh exam must auto-fill school from profile');
    assert.equal(prefilled.teacher, 'أ. نورة العتيبي', 'fresh exam must auto-fill teacher from profile');
    assert.equal(prefilled.inkSaver, true, 'fresh exam must auto-fill inkSaver');
    assert.equal(prefilled.turnOverStyle, 'ar_flip', 'fresh exam must auto-fill turnOverStyle');
    assert.equal(prefilled.embeddedOmrStrip, true, 'fresh exam must auto-fill embeddedOmrStrip');
    assert.equal(prefilled.recentCount, 2, 'recent presets strip should show saved presets');

    // Check /wisaa/home quick-recall bar on 390x844 mobile (still above fold + 0 overflow + >=44px touch!)
    await cdp.setViewport(390, 844, true);
    await cdp.goto(origin + '/wisaa/home');
    await cdp.waitFor('document.getElementById("wh-quick-recall") !== null', 'quick-recall bar on /wisaa/home');
    const homeDiag = await cdp.evaluate(`(() => {
      const submitRect = document.getElementById('wh-prompt-submit')?.getBoundingClientRect();
      const qr = document.getElementById('wh-quick-recall');
      const modes = document.querySelectorAll('#wh-mode-pills .wh-mode-pill').length;
      const counts = document.querySelectorAll('#wh-count-pills .wh-count-pill').length;
      const small = [...document.querySelectorAll('#wh-prompt-studio button, #wh-prompt-studio a')].filter(el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && (r.width < 43 || r.height < 43);
      }).length;
      return {
        aboveFold: Boolean(submitRect && submitRect.bottom <= 844),
        submitBottom: Math.round(submitRect?.bottom || 0),
        qrText: qr ? qr.textContent.trim() : '',
        modes, counts, small,
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
      };
    })()`);
    await cdp.shot('v8-home-quick-recall-390.png');
    assert.equal(homeDiag.aboveFold, true, `submit CTA must stay above 844px fold on 390x844 (bottom=${homeDiag.submitBottom})`);
    assert.ok(homeDiag.qrText.includes('ابتدائية البيان النموذجية'), 'home quick-recall surfaces saved school name');
    assert.equal(homeDiag.modes, 5, 'home must show all 5 creation mode pills');
    assert.equal(homeDiag.counts, 3, 'home must show all 3 quick count presets');
    assert.equal(homeDiag.small, 0, 'all controls inside #wh-prompt-studio must be >=44x44px');
    assert.ok(homeDiag.overflowX <= 1, `zero overflowX on /wisaa/home 390px (${homeDiag.overflowX})`);

    // Test 1-click recall navigation (?recall=0)
    await cdp.evaluate(`document.querySelector('#wh-quick-recall .cw-recent-pill, #wh-quick-recall .wh-qr-preset').click()`);
    await cdp.waitFor('location.pathname === "/wisaa/create" && document.getElementById("cw-app")?.getAttribute("data-ready") === "1"', 'recalled into /wisaa/create');
    const recalled = await cdp.evaluate(`(() => {
      const cur = JSON.parse(sessionStorage.getItem('wisaa_create_v1') || '{}');
      return { subject: cur.subject, grade: cur.grade, term: cur.term, step: cur.step };
    })()`);
    assert.equal(recalled.subject, 'english');
    assert.equal(recalled.grade, 5);
    assert.equal(recalled.term, 1);

    // Verify clean colleague template (?template=1 WITHOUT &prompt=) clears prior draft & does NOT leak saved school profile!
    await cdp.goto(origin + '/wisaa/create?template=1');
    await cdp.waitFor('document.getElementById("cw-app")?.getAttribute("data-ready") === "1"', 'clean ?template=1 (no prompt) hydrated');
    const cleanTplOnly = await cdp.evaluate(`(() => {
      const cur = JSON.parse(sessionStorage.getItem('wisaa_create_v1') || '{}');
      const deskInp = document.querySelector('#cw-desk-inline-bar input[type="text"]');
      return {
        school: cur.print?.school || '',
        teacher: cur.print?.teacher || '',
        eduDir: cur.print?.eduDir || '',
        principal: cur.print?.principal || '',
        deskSchoolVal: deskInp ? deskInp.value : '',
        hasTemplateParam: location.search.includes('template='),
      };
    })()`);
    assert.equal(cleanTplOnly.school, '', 'bare ?template=1 must NOT leak prior draft or saved school into sessionStorage');
    assert.equal(cleanTplOnly.teacher, '', 'bare ?template=1 must NOT leak prior teacher');
    assert.equal(cleanTplOnly.eduDir, '', 'bare ?template=1 must NOT leak prior eduDir');
    assert.equal(cleanTplOnly.deskSchoolVal, '', 'bare ?template=1 must NOT leak prior school into live desk DOM');
    assert.equal(cleanTplOnly.hasTemplateParam, false, 'bare ?template=1 must strip template param from URL');

    // Test 1-click Reset of school profile
    await cdp.setViewport(1366, 900, false);
    await cdp.evaluate(`(() => { sessionStorage.removeItem('wisaa_create_v1'); localStorage.removeItem('wisaa_create_v1'); })()`);
    await cdp.goto(origin + '/wisaa/create');
    await cdp.waitFor('document.getElementById("cw-profile-reset-btn") !== null', 'profile reset button');
    await cdp.evaluate(`(() => {
      document.getElementById('cw-school-profile-card').open = true;
      document.getElementById('cw-profile-reset-btn').click();
    })()`);
    await sleep(180);
    const afterReset = await cdp.evaluate(`(() => ({
      stored: localStorage.getItem('wisaa_school_profile_v8'),
      school: JSON.parse(sessionStorage.getItem('wisaa_create_v1') || '{}').print?.school || '',
    }))()`);
    assert.equal(afterReset.stored, null, '1-click reset must clear wisaa_school_profile_v8');
    assert.equal(afterReset.school, '', '1-click reset must clear current school field');
    return { prefilled, homeDiag, recalled, afterReset };
  });

  // 2. V8-UX-02: Anti-Cyclic Quality Bar + Manual-Edit Cyclic Detection + Auto Rebalance + Bloom Table of Specifications Math
  await check('V8-UX-02', 'Anti-cyclic quality meter detects cyclic/skewed edits, rebalances preserving answers, and Table of Specifications math is exact', async () => {
    await cdp.setViewport(1366, 900, false);
    await cdp.evaluate(`(() => {
      // Seed 8 questions with a deliberate cyclic A,B,C,D,A,B,C,D pattern across 2 units & 4 Bloom levels
      const makeQ = (i, unit, bloom, correctIdx) => {
        const opts = ['إجابة أولى ' + i, 'إجابة ثانية ' + i, 'إجابة ثالثة ' + i, 'إجابة رابعة ' + i];
        return {
          id: 'v8_q_' + i, type: 'mcq', stem: 'سؤال تجريبي رقم ' + i + ' في ' + unit,
          options: opts.map((t, oi) => ({ id: 'o' + oi, text: t })),
          answerKey: opts[correctIdx],
          unit, skillId: unit, bloom, points: 2.5, difficulty: 'medium',
        };
      };
      const items = [
        makeQ(1, 'الوحدة الأولى: الكسور', 'remember', 0),
        makeQ(2, 'الوحدة الأولى: الكسور', 'understand', 1),
        makeQ(3, 'الوحدة الأولى: الكسور', 'apply', 2),
        makeQ(4, 'الوحدة الأولى: الكسور', 'analyze', 3),
        makeQ(5, 'الوحدة الثانية: القياس', 'remember', 0),
        makeQ(6, 'الوحدة الثانية: القياس', 'understand', 1),
        makeQ(7, 'الوحدة الثانية: القياس', 'apply', 2),
        makeQ(8, 'الوحدة الثانية: القياس', 'analyze', 3),
      ];
      const seed = { v: 1, phase: 2, step: 'final', kind: 'test', stage: 'primary', grade: 5, term: 1, subject: 'math', title: 'اختبار رياضيات تجريبي V8', parsed: true, items, print: { header: 'saudi', forms: 1, formIdx: 0, total: 20, digits: 'ar', color: 'bw', exclude: {}, includeSpecTable: true } };
      sessionStorage.setItem('wisaa_create_v1', JSON.stringify(seed));
      localStorage.setItem('wisaa_create_v1', JSON.stringify(seed));
    })()`);
    await cdp.goto(origin + '/wisaa/create');
    await cdp.waitFor('document.getElementById("cw-quality-bar") !== null', 'Phase 2 quality bar');
    const cyclicState = await cdp.evaluate(`(() => {
      const bar = document.getElementById('cw-quality-bar');
      const beforeAns = JSON.parse(sessionStorage.getItem('wisaa_create_v1')).items.map(q => q.answerKey);
      document.getElementById('cw-spec-toggle-btn').click();
      const rows = [...document.querySelectorAll('#cw-spec-panel tbody tr')].map(tr => [...tr.cells].map(td => td.textContent.trim()));
      const foot = [...document.querySelectorAll('#cw-spec-panel tfoot tr > *')].map(td => td.textContent.trim());
      return { tone: bar.getAttribute('data-key-balance'), text: bar.querySelector('.cw-qbar-text')?.textContent || '', hasRebalanceBtn: Boolean(document.getElementById('cw-rebalance-keys-btn')), rows, foot, beforeAns };
    })()`);
    assert.equal(cyclicState.tone, 'warn', `cyclic A,B,C,D,A,B,C,D must trigger amber warning (got ${cyclicState.tone}: ${cyclicState.text})`);
    assert.equal(cyclicState.hasRebalanceBtn, true, 'rebalance button must appear when cyclic');
    assert.equal(cyclicState.rows.length, 2, 'Table of Specifications must have 2 unit rows');
    assert.equal(cyclicState.foot[5], '٨', `Spec table total count must be ٨ (got ${cyclicState.foot[5]})`);
    assert.equal(cyclicState.foot[6], '١٠٠٪', `Spec table total weight must be ١٠٠٪ (got ${cyclicState.foot[6]})`);
    assert.equal(cyclicState.foot[7], '٢٠', `Spec table total marks must be ٢٠ (got ${cyclicState.foot[7]})`);

    // Click auto-rebalance and verify tone -> ok AND every single answerKey preserved!
    await cdp.evaluate(`document.getElementById('cw-rebalance-keys-btn').click()`);
    await sleep(200);
    const rebalanced = await cdp.evaluate(`(() => {
      const bar = document.getElementById('cw-quality-bar');
      const afterAns = JSON.parse(sessionStorage.getItem('wisaa_create_v1')).items.map(q => q.answerKey);
      return { tone: bar.getAttribute('data-key-balance'), text: bar.querySelector('.cw-qbar-text')?.textContent || '', afterAns };
    })()`);
    await cdp.evaluate(`document.getElementById('cw-quality-bar')?.scrollIntoView({ block: 'start' })`);
    await sleep(160);
    await cdp.shot('v8-phase2-quality-spec-1366.png');
    assert.equal(rebalanced.tone, 'ok', `rebalanced exam must turn green/ok (got ${rebalanced.tone}: ${rebalanced.text})`);
    assert.deepEqual(rebalanced.afterAns, cyclicState.beforeAns, 'rebalancing options must preserve 100% of exact correct answers');
    return { cyclicTone: cyclicState.tone, rebalancedTone: rebalanced.tone, specFoot: cyclicState.foot };
  });

  // 3. V8-UX-03: Auto Score Distributor (0.5 steps) + Smart Single-Question Swap (zero duplicates!) + Phase 3 Print/OMR Pro Controls
  await check('V8-UX-03', 'Auto score distributor (0.5 steps), smart single-question swap (0 duplicates) & Phase 3 print/OMR pro controls', async () => {
    await cdp.setViewport(1366, 900, false);
    await cdp.evaluate(`(() => { sessionStorage.removeItem('wisaa_create_v1'); localStorage.removeItem('wisaa_create_v1'); })()`);
    await cdp.goto(origin + '/wisaa/create?prompt=' + encodeURIComponent('اختبار إنجليزي خامس ف١ من ١٠ أسئلة'));
    await cdp.waitFor('document.getElementById("cw-prompt-assemble-now") !== null', 'assemble ready');
    await cdp.evaluate(`document.getElementById('cw-prompt-assemble-now').click()`);
    await cdp.waitFor('document.getElementById("cw-app")?.getAttribute("data-phase") === "3"', 'assembled 10 items -> Phase 3', 15000);
    // Go to Phase 2 for Score Distributor + Swap
    await cdp.evaluate(`document.querySelector('#cw-stepper li[data-phase="2"]').click()`);
    await cdp.waitFor('document.getElementById("cw-score-distributor") !== null', 'Phase 2 score distributor');

    // Click 15 marks across 10 items -> exact 1.5 per question (clean 0.5 step!)
    await cdp.evaluate(`document.querySelector('[data-score-preset="15"]').click()`);
    await sleep(180);
    const dist15 = await cdp.evaluate(`(() => {
      const cur = JSON.parse(sessionStorage.getItem('wisaa_create_v1') || '{}');
      const pts = (cur.items || []).map(q => q.points);
      const sum = Math.round(pts.reduce((a, b) => a + b, 0) * 100) / 100;
      const badge = document.getElementById('cw-score-sum-badge')?.textContent || '';
      return { pts, sum, total: cur.print?.total, badge, firstId: cur.items[0]?.id, firstStem: cur.items[0]?.stem };
    })()`);
    assert.equal(dist15.sum, 15, `Score sum must equal 15 exact (got ${dist15.sum})`);
    assert.equal(dist15.pts.every(p => Math.abs(p * 2 - Math.round(p * 2)) < 0.001), true, `All distributed points must be clean 0.5 steps (${JSON.stringify(dist15.pts)})`);
    assert.ok(dist15.badge.includes('✓'), `Score sum badge should show checkmark: ${dist15.badge}`);

    // Click Swap button on Q1 -> verify replaced without duplicate IDs or stems!
    await cdp.evaluate(`document.querySelector('.cw-swap-btn').click()`);
    await cdp.waitFor(`(() => { const cur = JSON.parse(sessionStorage.getItem('wisaa_create_v1') || '{}'); return cur.items?.[0]?.id && cur.items[0].id !== ${JSON.stringify(dist15.firstId)}; })()`, 'Q1 swapped to new unique bank item', 12000);
    const afterSwap = await cdp.evaluate(`(() => {
      const cur = JSON.parse(sessionStorage.getItem('wisaa_create_v1') || '{}');
      const ids = cur.items.map(q => q.id);
      const stems = cur.items.map(q => q.stem.trim().toLowerCase());
      return {
        newFirstId: ids[0],
        count: ids.length,
        uniqueIds: new Set(ids).size,
        uniqueStems: new Set(stems).size,
        preservedPoints: cur.items[0]?.points,
      };
    })()`);
    assert.notEqual(afterSwap.newFirstId, dist15.firstId, 'Swapped slot must receive a different question ID');
    assert.equal(afterSwap.uniqueIds, afterSwap.count, 'Swapped exam must have ZERO duplicate question IDs');
    assert.equal(afterSwap.uniqueStems, afterSwap.count, 'Swapped exam must have ZERO duplicate stems');
    assert.equal(afterSwap.preservedPoints, 1.5, 'Swapped slot must preserve its 1.5 assigned points');

    // Jump to Phase 3 -> verify ALL Pro Print & OMR controls + Student vs Teacher specTable isolation
    await cdp.evaluate(`document.querySelector('#cw-stepper li[data-phase="3"]').click()`);
    await cdp.waitFor('document.getElementById("cw-p-inksaver") !== null && document.getElementById("cw-p-turnover") !== null', 'Phase 3 V8 print controls');
    const p3 = await cdp.evaluate(`(() => {
      const turnOpts = [...document.getElementById('cw-p-turnover').options].map(o => o.value);
      const ink = document.getElementById('cw-p-inksaver');
      ink.checked = true; ink.dispatchEvent(new Event('change', { bubbles: true }));
      const turn = document.getElementById('cw-p-turnover');
      turn.value = 'ar_flip'; turn.dispatchEvent(new Event('change', { bubbles: true }));
      const emb = document.getElementById('cw-p-embedded-omr');
      emb.checked = true; emb.dispatchEvent(new Event('change', { bubbles: true }));
      const spec = document.getElementById('cw-p-spec-table');
      spec.checked = true; spec.dispatchEvent(new Event('change', { bubbles: true }));
      return {
        turnOpts,
        hasInkClass: document.getElementById('cw-print-preview')?.classList.contains('cp-ink-saver'),
        formsEquiv: document.getElementById('cw-forms-equiv-note')?.textContent || '',
        curPrint: JSON.parse(sessionStorage.getItem('wisaa_create_v1') || '{}').print || {},
      };
    })()`);
    await sleep(500);
    await cdp.evaluate(`document.getElementById('cw-p-inksaver')?.scrollIntoView({ block: 'center' })`);
    await sleep(160);
    await cdp.shot('v8-phase3-print-pro-1366.png');
    assert.deepEqual(p3.turnOpts, ['auto', 'ar_arrow', 'ar_flip', 'en_turnover', 'none'], 'All 5 turnOverStyle contract values must exist');
    assert.equal(p3.hasInkClass, true, 'inkSaver toggle must apply .cp-ink-saver live preview class');
    assert.equal(p3.curPrint.inkSaver, true);
    assert.equal(p3.curPrint.turnOverStyle, 'ar_flip');
    assert.equal(p3.curPrint.embeddedOmrStrip, true);
    assert.equal(p3.curPrint.includeSpecTable, true);
    assert.ok(p3.formsEquiv.includes('shuffled_copy'), `4-form label must transparently note C/D shuffled_copy: ${p3.formsEquiv}`);

    // Verify Phase 3 school profile save syncs ALL Phase 3 DOM inputs AND redistributes item points with zero sum mismatch!
    await cdp.evaluate(`(() => {
      const det = document.getElementById('cw-school-profile-p3');
      det.open = true;
      document.getElementById('cw-prof-school').value = 'مدرسة الفلاح الابتدائية';
      document.getElementById('cw-prof-teacher').value = 'أ. فهد الشمري';
      document.getElementById('cw-prof-edudir').value = 'تعليم جدة';
      document.getElementById('cw-prof-total').value = '25';
      document.getElementById('cw-prof-turnover').value = 'en_turnover';
      const inkP = document.getElementById('cw-prof-ink');
      inkP.checked = true; inkP.dispatchEvent(new Event('change', { bubbles: true }));
      const omrP = document.getElementById('cw-prof-omr-strip');
      omrP.checked = true; omrP.dispatchEvent(new Event('change', { bubbles: true }));
      const spP = document.getElementById('cw-prof-spec');
      spP.checked = false; spP.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('cw-profile-save-btn').click();
    })()`);
    await sleep(220);
    const p3Sync = await cdp.evaluate(`(() => {
      const cur = JSON.parse(sessionStorage.getItem('wisaa_create_v1') || '{}');
      const pts = (cur.items || []).map(q => Number(q.points) || 0);
      const ptsSum = Math.round(pts.reduce((a, b) => a + b, 0) * 100) / 100;
      return {
        pfSchool: document.getElementById('cw-pf-school')?.value || '',
        pfTeacher: document.getElementById('cw-pf-teacher')?.value || '',
        pfEduDir: document.getElementById('cw-pf-eduDir')?.value || '',
        inlineSchool: document.getElementById('cw-inline-school')?.value || '',
        pInk: Boolean(document.getElementById('cw-p-inksaver')?.checked),
        pTurn: document.getElementById('cw-p-turnover')?.value || '',
        pOmr: Boolean(document.getElementById('cw-p-embedded-omr')?.checked),
        pSpec: Boolean(document.getElementById('cw-p-spec-table')?.checked),
        statusVis: Boolean(document.getElementById('cw-school-profile-p3-status') && !document.getElementById('cw-school-profile-p3-status').hidden),
        total: cur.print?.total,
        ptsSum,
      };
    })()`);
    assert.equal(p3Sync.pfSchool, 'مدرسة الفلاح الابتدائية', 'Phase 3 #cw-pf-school must sync after profile save');
    assert.equal(p3Sync.pfTeacher, 'أ. فهد الشمري', 'Phase 3 #cw-pf-teacher must sync after profile save');
    assert.equal(p3Sync.pfEduDir, 'تعليم جدة', 'Phase 3 #cw-pf-eduDir must sync after profile save');
    assert.equal(p3Sync.inlineSchool, 'مدرسة الفلاح الابتدائية', 'Phase 3 #cw-inline-school must sync after profile save');
    assert.equal(p3Sync.pInk, true, 'Phase 3 #cw-p-inksaver must sync after profile save');
    assert.equal(p3Sync.pTurn, 'en_turnover', 'Phase 3 #cw-p-turnover must sync after profile save');
    assert.equal(p3Sync.pOmr, true, 'Phase 3 #cw-p-embedded-omr must sync after profile save');
    assert.equal(p3Sync.pSpec, false, 'Phase 3 #cw-p-spec-table must sync after profile save');
    assert.equal(p3Sync.statusVis, true, 'Phase 3 profile save confirmation banner must remain visible after re-render');
    assert.equal(p3Sync.total, 25, 'Phase 3 total must update to 25');
    assert.equal(p3Sync.ptsSum, 25, `Phase 3 item points must redistribute cleanly to 25 (got ${p3Sync.ptsSum})`);
    // Clean up saved profile so subsequent checks start cleanly
    await cdp.evaluate(`localStorage.removeItem('wisaa_school_profile_v8')`);
    return { dist15Sum: dist15.sum, afterSwap, p3TurnOpts: p3.turnOpts, hasInkClass: p3.hasInkClass, p3Sync };
  });

  // 4. V8-UX-04: All 5 Creation Modes (incl. مهمة أدائية) + Quick Count Presets on /wisaa/home & /wisaa/create (390x844)
  await check('V8-UX-04', 'All 5 modes (incl. مهمة أدائية) & quick counts (10/20/30) work end-to-end on 390x844 with 0 overflow & >=44px targets', async () => {
    await cdp.setViewport(390, 844, true);
    await cdp.evaluate(`(() => { sessionStorage.removeItem('wisaa_create_v1'); localStorage.removeItem('wisaa_create_v1'); })()`);
    await cdp.goto(origin + '/wisaa/home');
    await cdp.waitFor('document.getElementById("wh-mode-pills") !== null', 'home mode pills');
    await cdp.evaluate(`(() => {
      document.querySelector('#wh-mode-pills [data-mode="performance"]').click();
      document.querySelector('#wh-count-pills [data-count="20"]').click();
      document.getElementById('wh-prompt-submit').click();
    })()`);
    await cdp.waitFor('location.pathname === "/wisaa/create" && document.getElementById("cw-app")?.getAttribute("data-ready") === "1"', 'navigated to /wisaa/create with performance mode');
    const createMob = await cdp.evaluate(`(() => {
      const cur = JSON.parse(sessionStorage.getItem('wisaa_create_v1') || '{}');
      const small = [...document.querySelectorAll('#cw-v8-quick-modes button, #cw-v8-quick-counts button')].filter(el => {
        const r = el.getBoundingClientRect();
        return r.width < 43 || r.height < 43;
      }).length;
      return {
        kind: cur.kind,
        total: cur.print?.total,
        modeCount: document.querySelectorAll('#cw-v8-quick-modes button').length,
        countPresets: document.querySelectorAll('#cw-v8-quick-counts button').length,
        small,
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
      };
    })()`);
    assert.equal(createMob.kind, 'performance', 'performance mode must hydrate into /wisaa/create');
    assert.equal(createMob.total, 20, 'quick count 20 must hydrate into /wisaa/create');
    assert.equal(createMob.modeCount, 5);
    assert.equal(createMob.countPresets, 3);
    assert.equal(createMob.small, 0, 'all mode/count pills on 390px must be >=44x44px');
    assert.ok(createMob.overflowX <= 1, `zero overflowX on /wisaa/create 390px (${createMob.overflowX})`);
    return createMob;
  });

  // 5. V8-UX-05: Upgraded /wisaa/review Portal — Honest Progress Bar, 1447H Semester Filter, Specialist Sign-Off & Batch Approval
  await check('V8-UX-05', '/wisaa/review honest progress bar (0 initial), 1447H semester filter & batch human SME sign-off', async () => {
    await cdp.setViewport(1366, 900, false);
    // Guest view first: honest 0 approved!
    await cdp.goto(origin + '/wisaa/review');
    const guestProg = await cdp.waitFor('document.getElementById("rv-honest-progress-text")?.textContent?.trim() || ""', 'guest honest progress bar');
    assert.ok(guestProg.includes('معتمد من مختص بشري') && guestProg.includes('٠ من'), `Guest progress bar must honestly start at 0: ${guestProg}`);

    // Sign in as local QA teacher-a
    await cdp.goto(origin + '/qa-teacher.html');
    await cdp.waitFor('document.querySelector("button[name=action][value=teacher-a]") !== null', 'qa teacher login');
    await cdp.evaluate(`document.querySelector('button[name=action][value=teacher-a]').click()`);
    await cdp.waitFor(`fetch('/api/wisaa/catalog/session', {credentials:'same-origin'}).then(r=>r.json()).then(d=>Boolean(d && d.signedIn)).catch(()=>false)`, 'teacher-a session active', 12000);

    await cdp.goto(origin + '/wisaa/review');
    await cdp.waitFor('document.getElementById("rv-workbench")?.hidden === false && document.querySelectorAll("#rv-queue-list .rv-q-check").length >= 2', 'review workbench & batch checkboxes ready');
    const reviewUi = await cdp.evaluate(`(() => {
      const semOpts = [...(document.getElementById('rv-f-semester')?.options || [])].map(o => o.value);
      const roleOpts = [...(document.getElementById('rv-role-select')?.options || [])].map(o => o.value);
      const ratingCount = document.querySelectorAll('#rv-rating-group .rv-rating-btn').length;
      return { semOpts, roleOpts, ratingCount };
    })()`);
    assert.deepEqual(reviewUi.semOpts, ['', '1', '2', 'unknown'], '1447H semester filter options must exist');
    assert.ok(reviewUi.roleOpts.includes('curriculum_specialist') && reviewUi.roleOpts.includes('subject_supervisor'));
    assert.equal(reviewUi.ratingCount, 5, '5-level quality rating pills must exist');

    // Select 2 items and run batch sign-off
    await cdp.evaluate(`(() => {
      const chks = [...document.querySelectorAll('#rv-queue-list .rv-q-check')].slice(0, 2);
      chks.forEach(c => { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
      document.getElementById('rv-batch-open-btn').click();
    })()`);
    await cdp.waitFor('Boolean(document.getElementById("rv-batch-dialog")?.open)', 'batch sign-off modal open');
    await cdp.evaluate(`(() => {
      document.getElementById('rv-batch-name').value = 'أ. خالد السبيعي';
      const sp = document.getElementById('rv-batch-specialty');
      sp.value = 'مشرف رياضيات ومناهج ١٤٤٧ هـ';
      sp.dispatchEvent(new Event('input', { bubbles: true }));
      const att = document.getElementById('rv-batch-attest-all');
      att.checked = true; att.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('rv-batch-confirm-btn').click();
    })()`);
    await cdp.waitFor('!document.getElementById("rv-batch-dialog") && Number(document.getElementById("rv-honest-progress-text")?.dataset.approved || 0) >= 2', 'batch sign-off completed and honest progress bar updated', 15000);
    const afterBatch = await cdp.evaluate(`({
      progText: document.getElementById('rv-honest-progress-text')?.textContent?.trim() || '',
      approved: Number(document.getElementById('rv-honest-progress-text')?.dataset.approved || 0),
      auditRows: document.querySelectorAll('#rv-audit-tbody tr').length,
    })`);
    await cdp.shot('v8-review-portal-1366.png');
    assert.ok(afterBatch.approved >= 2, `Honest approved count must reflect 2 signed batch decisions (got ${afterBatch.approved})`);
    assert.ok(afterBatch.auditRows >= 2, `Audit trail must record both batch decisions (got ${afterBatch.auditRows})`);
    return { guestProg, reviewUi, afterBatch };
  });

  // 6. V8-UX-06: All 4 V7 Cosmetic Polish Notes Closed & Visually Captured
  await check('V8-UX-06', 'All 4 V7 cosmetic notes closed: (a) 390px 2x2 options, (b) no [object Object], (c) unclipped delta SVG, (d) unclipped studio invite', async () => {
    // (a) 390px Phase 2 .cw-paper-card MCQ options <= 2 columns, zero overlap
    await cdp.setViewport(390, 844, true);
    await cdp.evaluate(`(() => {
      const seed = {
        v: 1, phase: 2, step: 'final', kind: 'test', stage: 'primary', grade: 5, term: 1, subject: 'english',
        title: 'English 5th Sem 1 Mobile Options Check', parsed: true,
        items: [
          { id: 'en1', type: 'mcq', stem: 'How _____ apples are in the basket?', options: [{ id: 'a', text: 'many' }, { id: 'b', text: 'much' }, { id: 'c', text: 'several' }, { id: 'd', text: 'little' }], answerKey: 'many' },
          { id: 'en2', type: 'mcq', stem: 'According to the text, where is the cat sleeping?', options: [{ id: 'a', text: 'In the kitchen near the door' }, { id: 'b', text: 'On the warm sofa' }, { id: 'c', text: 'Under the big green tree' }, { id: 'd', text: 'Behind the blue chair' }], answerKey: 'In the kitchen near the door' },
        ],
        print: { header: 'saudi', forms: 1, formIdx: 0, total: 2, digits: 'ar', color: 'bw', exclude: {} },
      };
      sessionStorage.setItem('wisaa_create_v1', JSON.stringify(seed));
      localStorage.setItem('wisaa_create_v1', JSON.stringify(seed));
    })()`);
    await cdp.goto(origin + '/wisaa/create');
    await cdp.waitFor('document.querySelector(".cw-paper-card .cp-opts--4col") !== null', 'Phase 2 4-option English card');
    await cdp.evaluate(`(() => {
      const el = document.querySelector('.cw-paper-card .cp-opts--4col');
      if (el) window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - 290));
    })()`);
    await sleep(180);
    const fixA = await cdp.evaluate(`(() => {
      const grids = [...document.querySelectorAll('.cw-paper-card .cp-opts--4col')];
      const colCounts = grids.map(g => getComputedStyle(g).gridTemplateColumns.trim().split(/\\s+/).filter(Boolean).length);
      let overlaps = 0;
      for (const g of grids) {
        const rects = [...g.querySelectorAll('.cp-opt')].map(o => o.getBoundingClientRect());
        for (let i = 0; i < rects.length; i++) {
          for (let j = i + 1; j < rects.length; j++) {
            const a = rects[i], b = rects[j];
            if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) overlaps++;
          }
        }
      }
      return { colCounts, overlaps, overflowX: document.documentElement.scrollWidth - window.innerWidth };
    })()`);
    await cdp.shot('v8-cosmetic-a-390-options.png');
    assert.ok(fixA.colCounts.length >= 1 && fixA.colCounts.every(c => c <= 2), `390px .cp-opts--4col must be <=2 cols (never cramped 4 cols), got ${JSON.stringify(fixA.colCounts)}`);
    assert.equal(fixA.overlaps, 0, 'Zero overlapping options on 390px mobile');
    assert.ok(fixA.overflowX <= 1, `Zero overflowX on 390px Phase 2 (${fixA.overflowX})`);

    // (b) & (d) /wisaa/studio: object answerKeys formatted in Arabic (ZERO [object Object]) + unclipped share invitation textarea
    await cdp.setViewport(1366, 900, false);
    await cdp.goto(origin + '/wisaa/studio');
    await cdp.waitFor('document.getElementById("studio-paste-in") !== null', 'studio loaded');
    await cdp.evaluate(`(() => {
      const sample25 = [
        { type: 'mcq', stem: 'ما ناتج ٦ × ٧؟', options: ['٤٢', '٣٦', '٤٨', '٤٠'], answerKey: '٤٢', points: 2 },
        { type: 'matching', stem: 'صل بين الدولة وعاصمتها', answerKey: { 'السعودية': 'الرياض', 'مصر': 'القاهرة' }, points: 2 },
        { type: 'classification', stem: 'صنّف الكائنات الحية', answerKey: { 'ثدييات': ['أسد', 'جمل'], 'طيور': ['صقر'] }, points: 2 },
        { type: 'word_image_match', stem: 'طابق الكلمة بالصورة', answerKey: { 'شمس': 'صورة الشمس', 'قمر': 'صورة الهلال' }, points: 2 },
        { type: 'essay', stem: 'اشرح أهمية ترشيد المياه في ثلاث جمل.', answerKey: '', rubric: [{ criterion: 'وضوح الفكرة', maxPoints: 2 }, { criterion: 'سلامة اللغة', maxPoints: 1 }], points: 3 },
      ];
      document.getElementById('studio-paste-in').value = JSON.stringify(sample25);
      document.getElementById('studio-parse-btn').click();
    })()`);
    const studioParse = await cdp.waitFor('(() => { const el = document.getElementById("studio-parse-out"); return el && el.querySelectorAll("li").length >= 4 ? el.textContent : ""; })()', 'studio parsed object keys');
    await cdp.evaluate(`document.getElementById('studio-parse-out')?.scrollIntoView({ block: 'center' })`);
    await sleep(140);
    await cdp.shot('v8-cosmetic-b-studio-keys.png');
    assert.equal(studioParse.includes('[object Object]'), false, `Studio preview MUST NOT contain [object Object]: ${studioParse}`);
    assert.ok(studioParse.includes('السعودية ← الرياض'), `Matching key must format cleanly in Arabic: ${studioParse}`);

    // Save assessment in studio -> check share invite textarea height >= 116px & unclipped!
    await cdp.evaluate(`document.getElementById('studio-save-asm-btn').click()`);
    await cdp.waitFor('document.querySelector("[data-share-kit] textarea.wisaa-share-invite-ta") !== null', 'studio share kit rendered', 12000);
    await sleep(160);
    await cdp.evaluate(`document.querySelector('[data-share-kit]')?.scrollIntoView({ block: 'center' })`);
    await sleep(120);
    const fixD = await cdp.evaluate(`(() => {
      const ta = document.querySelector('[data-share-kit] textarea.wisaa-share-invite-ta');
      const r = ta.getBoundingClientRect();
      return { height: Math.round(r.height), clientHeight: ta.clientHeight, scrollHeight: ta.scrollHeight, valLen: ta.value.length };
    })()`);
    await cdp.shot('v8-cosmetic-d-studio-invite.png');
    assert.ok(fixD.height >= 116, `Studio invite textarea height must be >=116px (got ${fixD.height}px)`);
    assert.ok(fixD.scrollHeight <= fixD.clientHeight + 6, `Studio invite textarea must not clip vertically (scroll=${fixD.scrollHeight}, client=${fixD.clientHeight})`);

    // (c) /wisaa/analytics: trigger Noor analysis + build plan + post remeasurement -> verify renderDeltaGauge SVG unclipped!
    await cdp.goto(origin + '/wisaa/analytics');
    await cdp.waitFor('document.getElementById("noor-analyze-btn") !== null', 'analytics page loaded');
    await cdp.evaluate(`(() => {
      const det = document.querySelector('#noor-card details.wisaa-details');
      if (det) det.open = true;
      const ta = document.getElementById('noor-paste-input');
      if (ta) ta.value = 'اسم الطالب\\tالدرجة\\nسالم العلي\\t8\\nفهد ناصر\\t9\\nراشد سالم\\t7\\nخالد سعد\\tغائب';
      const maxIn = document.getElementById('noor-max');
      if (maxIn) maxIn.value = '20';
      document.getElementById('noor-analyze-btn').click();
    })()`);
    await cdp.waitFor('document.getElementById("analytics-connect-btn") !== null && document.getElementById("analytics-connect-btn").disabled === false', 'noor analysis completed & connect button unlocked', 10000);
    await cdp.evaluate(`document.getElementById('analytics-connect-btn').click()`);
    await cdp.waitFor('[...document.querySelectorAll("#plans-list-out button")].some(b => b.textContent.includes("احسب فرق القياس البعدي"))', 'saved plan with remeasurement form', 12000);
    await cdp.evaluate(`(() => {
      const det = [...document.querySelectorAll('details')].find(d => d.textContent.includes('إعادة قياس بعدي'));
      if (det) {
        det.open = true;
        const ta = det.querySelector('textarea');
        if (ta) ta.value = 'سالم العلي | 17\\nفهد ناصر | 18\\nراشد سالم | 16\\nخالد سعد | غائب';
        const btn = [...det.querySelectorAll('button')].find(b => b.textContent.includes('احسب فرق القياس البعدي'));
        if (btn) btn.click();
      }
    })()`);
    await cdp.waitFor('document.querySelector(".wchart-delta-svg") !== null', 'delta gauge SVG rendered', 12000);
    await sleep(160);
    await cdp.evaluate(`document.querySelector('.wchart-delta')?.scrollIntoView({ block: 'center' })`);
    await sleep(140);
    const fixC = await cdp.evaluate(`(() => {
      const svg = document.querySelector('.wchart-delta-svg');
      const sr = svg.getBoundingClientRect();
      const texts = [...svg.querySelectorAll('text')].map(t => {
        const tr = t.getBoundingClientRect();
        return {
          txt: t.textContent.trim(),
          leftMargin: Math.round(tr.left - sr.left),
          rightMargin: Math.round(sr.right - tr.right),
        };
      });
      return { viewBox: svg.getAttribute('viewBox'), dir: svg.getAttribute('direction'), texts };
    })()`);
    await cdp.shot('v8-cosmetic-c-delta-gauge.png');
    assert.equal(fixC.viewBox, '0 0 444 92', `Delta SVG must have widened viewBox (got ${fixC.viewBox})`);
    assert.equal(fixC.dir, 'ltr', 'Delta SVG must lock direction=ltr for deterministic anchors');
    for (const t of fixC.texts) {
      assert.ok(t.leftMargin >= 4 && t.rightMargin >= 4, `Delta SVG text "${t.txt}" clipped! leftMargin=${t.leftMargin}, rightMargin=${t.rightMargin}`);
    }
    return { fixA, fixBNoObjObj: true, fixC, fixD };
  });

  // 7. V8-UX-07: Zero Runtime Exceptions, Zero Console Errors, Zero HTTP 5xx
  await check('V8-UX-07', 'Zero uncaught JS exceptions, zero console errors, zero HTTP 5xx across entire V8 UX suite', async () => {
    assert.equal(cdp.exceptions.length, 0, `JS exceptions: ${JSON.stringify(cdp.exceptions)}`);
    assert.equal(cdp.consoleErrors.length, 0, `Console errors: ${JSON.stringify(cdp.consoleErrors)}`);
    assert.equal(cdp.http5xx.length, 0, `HTTP 5xx: ${JSON.stringify(cdp.http5xx)}`);
    return { exceptions: 0, consoleErrors: 0, http5xx: 0 };
  });

  if (evidenceDir) {
    await fs.writeFile(path.join(evidenceDir, 'v8-ux-report.json'), JSON.stringify({ executedAt: new Date().toISOString(), results }, null, 2), 'utf8');
  }
  ws.close();
} finally {
  if (chromeProc) try { chromeProc.kill(); } catch {}
  try { srv.kill(); } catch {}
  await fs.rm(userDataDir, { recursive: true, force: true }).catch(() => {});
}

const passed = results.filter(r => r.pass).length;
console.log(`\nUX-V8 SUMMARY: ${passed}/${results.length} PASS (Chrome CDP emulation; physical phone = EXT-01)`);
if (passed !== results.length) process.exit(1);
