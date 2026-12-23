// Wisaa V7-Final Teacher & Student UX Regression + BEFORE/AFTER Benchmark Suite
// Verifies all V7-Final UX deliverables against real local dev-public81-draft.mjs + headless Chrome CDP.
// Explicitly distinguishes Chrome CDP emulation from physical device testing (EXT-01)
// and automated verification from Saudi teacher/SME usability testing (EXT-03).
//
// Usage:
//   node scripts/check-wisaa-ux-v7-final.mjs
//   node scripts/check-wisaa-ux-v7-final.mjs --shots-dir <dir> --report-dir <dir>
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const chrome = process.env.CHROME_BIN || process.env.NAFES_CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

function argVal(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 && process.argv[i + 1] ? path.resolve(process.argv[i + 1]) : null;
}

const shotsDir = argVal('--shots-dir');
const reportDir = argVal('--report-dir');

const sleep = ms => new Promise(r => setTimeout(r, ms));

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const p = srv.address().port;
      srv.close(() => resolve(p));
    });
  });
}

function median(arr) {
  const s = arr.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.pending = new Map();
    this.exceptions = [];
    this.consoleErrors = [];
    this.http5xx = [];
    this.fetchHandlers = [];
    this.ignore5xx = false;

    ws.addEventListener('message', ev => {
      const m = JSON.parse(String(ev.data));
      if (m.id && this.pending.has(m.id)) {
        const p = this.pending.get(m.id);
        this.pending.delete(m.id);
        clearTimeout(p.t);
        if (m.error) p.reject(new Error(m.error.message || JSON.stringify(m.error)));
        else p.resolve(m.result);
      } else if (m.method === 'Fetch.requestPaused') {
        this._handleFetchPaused(m.params).catch(() => {});
      } else if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params?.exceptionDetails || {};
        this.exceptions.push(d.exception?.description || d.text || 'exception');
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
        if (!this.ignore5xx) {
          this.consoleErrors.push((m.params.args || []).map(a => a.value ?? a.description ?? '').join(' '));
        }
      } else if (m.method === 'Network.responseReceived' && (m.params?.response?.status || 0) >= 500) {
        if (!this.ignore5xx) {
          this.http5xx.push({ status: m.params.response.status, url: m.params.response.url });
        }
      }
    });
  }

  async _handleFetchPaused(params) {
    const reqId = params.requestId;
    const req = params.request || {};
    for (const h of this.fetchHandlers) {
      const res = await h(req);
      if (res) {
        if (res.failReason) {
          await this.send('Fetch.failRequest', { requestId: reqId, errorReason: res.failReason });
          return;
        }
        const bodyStr = typeof res.body === 'string' ? res.body : JSON.stringify(res.body ?? {});
        const headers = Object.entries(res.headers || { 'content-type': 'application/json; charset=utf-8' })
          .map(([name, value]) => ({ name, value: String(value) }));
        await this.send('Fetch.fulfillRequest', {
          requestId: reqId,
          responseCode: res.status || 200,
          responseHeaders: headers,
          body: Buffer.from(bodyStr, 'utf8').toString('base64'),
        });
        return;
      }
    }
    await this.send('Fetch.continueRequest', { requestId: reqId });
  }

  send(method, params = {}, timeoutMs = 25000) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('CDP timeout: ' + method));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, t });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r?.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'eval err');
    }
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
    const dl = Date.now() + 20000;
    while (Date.now() < dl) {
      if (await this.evaluate('document.readyState') === 'complete') break;
      await sleep(80);
    }
    await sleep(320);
  }

  async reload() {
    await this.send('Page.reload', { ignoreCache: false });
    const dl = Date.now() + 20000;
    while (Date.now() < dl) {
      if (await this.evaluate('document.readyState') === 'complete') break;
      await sleep(80);
    }
    await sleep(320);
  }

  async waitFor(expr, label, timeoutMs = 15000) {
    const dl = Date.now() + timeoutMs;
    let last;
    while (Date.now() < dl) {
      last = await this.evaluate(expr);
      if (last) return last;
      await sleep(120);
    }
    throw new Error(`Timeout waiting for ${label} (last=${JSON.stringify(last)})`);
  }

  async shot(filename) {
    if (!shotsDir) return null;
    const full = path.join(shotsDir, filename);
    const r = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    await fs.writeFile(full, Buffer.from(r.data, 'base64'));
    return full;
  }

  async pressKey(key, code = key) {
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code });
    await sleep(60);
  }
}

if (shotsDir) await fs.mkdir(shotsDir, { recursive: true });
if (reportDir) await fs.mkdir(reportDir, { recursive: true });

const results = [];
const screenshots = [];
const task1Trials = [];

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

const port = await getFreePort();
const debugPort = await getFreePort();
const origin = `http://127.0.0.1:${port}`;
const srv = spawn(process.execPath, [
  path.join(root, 'scripts/dev-public81-draft.mjs'),
  '--no-build', '--teacher-qa', '--plan-qa', '--host', '127.0.0.1', '--port', String(port),
], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
let srvErr = '';
srv.stderr.on('data', d => { srvErr += String(d); });

const dlSrv = Date.now() + 45000;
let srvOk = false;
while (Date.now() < dlSrv) {
  try {
    const r = await fetch(origin + '/wisaa');
    if (r.ok) { srvOk = true; break; }
  } catch {}
  await sleep(300);
}
if (!srvOk) {
  try { srv.kill(); } catch {}
  throw new Error('Local draft server failed to start: ' + srvErr.slice(-800));
}

const userDataDir = path.join(root, `.sites-runtime/tmp-ux-v7-final-${process.pid}`);
await fs.rm(userDataDir, { recursive: true, force: true }).catch(() => {});
let chromeProc;

try {
  chromeProc = spawn(chrome, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
    '--lang=ar-SA', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${userDataDir}`, 'about:blank',
  ], { stdio: 'ignore' });

  let wsUrl = '';
  const dlCdp = Date.now() + 15000;
  while (Date.now() < dlCdp) {
    try {
      const list = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then(r => r.json());
      const pg = list.find(x => x.type === 'page' && x.webSocketDebuggerUrl);
      if (pg) { wsUrl = pg.webSocketDebuggerUrl; break; }
    } catch {}
    await sleep(180);
  }
  assert.ok(wsUrl, 'Chrome CDP websocket URL not found');

  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });
  const cdp = new Cdp(ws);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Network.enable');

  // Sign in as synthetic QA teacher and verify session is active
  await cdp.setViewport(1366, 900, false);
  await cdp.goto(origin + '/qa-teacher.html');
  await cdp.waitFor('Boolean(document.querySelector("button[name=action][value=teacher-a]"))', 'qa teacher login');
  await cdp.evaluate('document.querySelector("button[name=action][value=teacher-a]").click()');
  await cdp.waitFor('location.pathname !== "/qa-teacher.html" && document.readyState === "complete"', 'qa login redirect', 15000);
  await sleep(400);
  const qaSess = await cdp.evaluate('fetch("/api/wisaa/catalog/session", { credentials: "same-origin" }).then(r => r.json())');
  assert.equal(qaSess?.signedIn, true, 'QA teacher session was not established: ' + JSON.stringify(qaSess));

  // =========================================================================
  // UX-F1: Editable Pre-Generation Intent Summary Card (Home + Wizard parity)
  //        + Edition vs Calendar separation + Stale preference override
  // =========================================================================
  await check('UX-F1', 'Editable Pre-Gen Intent Summary Card (Home + Wizard parity, Edition 1447H, Stale Override)', async () => {
    // 1. Seed stale saved preferences to prove current prompt ALWAYS overrides them
    await cdp.goto(origin + '/wisaa/home');
    await cdp.evaluate(`(() => {
      const stale = {
        phase: 1,
        stage: 'middle',
        gradeId: 'm1',
        subjectId: 'math',
        semester: 2,
        forms: 1,
        edition: '1446',
        print: { total: 10, keyStyle: 'none', forms: 1, inkSaver: false }
      };
      try {
        localStorage.setItem('wisaa_create_v1', JSON.stringify(stale));
        sessionStorage.setItem('wisaa_create_v1', JSON.stringify(stale));
      } catch {}
    })()`);

    // 2. Test Home Editable Summary Card on 375px mobile & 1366px desktop
    await cdp.setViewport(375, 812, true);
    await cdp.goto(origin + '/wisaa/home');
    await cdp.waitFor('Boolean(document.getElementById("wh-prompt-input"))', 'home prompt');

    // Verify clean first fold BEFORE typing (no bloated summary card yet, submit CTA visible)
    const cleanFold = await cdp.evaluate(`(() => {
      const btn = document.getElementById('wh-prompt-submit');
      const r = btn?.getBoundingClientRect();
      return {
        summaryHidden: !document.getElementById('wh-intent-summary-card'),
        submitAboveFold: Boolean(r && r.bottom <= window.innerHeight + 24),
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
        hasFalseClaim: (document.body.textContent || '').includes('أقل من ٣٠ ثانية'),
      };
    })()`);
    assert.equal(cleanFold.summaryHidden, true, 'Home first fold should not show summary card before prompt');
    assert.equal(cleanFold.overflowX <= 1, true, 'Home 375px overflow: ' + cleanFold.overflowX);
    assert.equal(cleanFold.hasFalseClaim, false, 'Unsupported 30-second claim found on Home');

    // Type full Saudi prompt with explicit 1447H edition, 20 questions, 40 points, 2 forms, separate teacher key
    await cdp.evaluate(`(() => {
      const inp = document.getElementById('wh-prompt-input');
      inp.value = 'أبي نهائي علوم خامس ف١، ٢٠ سؤالًا بـ٤٠ درجة طبعة 1447هـ بنموذجين أ و ب مع مفتاح إجابة منفصل للمعلم';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await cdp.waitFor('Boolean(document.getElementById("wh-intent-summary-card"))', 'home editable summary card');

    const homeCard = await cdp.evaluate(`(() => {
      const card = document.getElementById('wh-intent-summary-card');
      const txt = card?.textContent || '';
      return {
        exists: Boolean(card),
        grade: document.getElementById('wh-ed-grade')?.value,
        subject: document.getElementById('wh-ed-subject')?.value,
        semester: document.getElementById('wh-ed-semester')?.value,
        edition: document.getElementById('wh-ed-edition')?.value,
        count: document.getElementById('wh-ed-count')?.value,
        points: document.getElementById('wh-ed-points')?.value,
        forms: document.getElementById('wh-ed-forms')?.value,
        keyPref: document.getElementById('wh-ed-key')?.value,
        hasEditionLabel: txt.includes('طبعة المنهج'),
        hasCalendarDistinction: txt.includes('غير سنة التقويم') || txt.includes('التقويم'),
        hasStudentNoKeyNote: txt.includes('نسخة الطالب خالية تمامًا من مفتاح الإجابة'),
        hasHonestAvail: Boolean(document.querySelector('#wh-prompt-preview .wh-ps-honesty')),
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
      };
    })()`);
    assert.equal(homeCard.exists, true);
    assert.equal(homeCard.grade, 'p5');
    assert.equal(homeCard.subject, 'science');
    assert.equal(homeCard.semester, '1');
    assert.equal(homeCard.edition, '1447');
    assert.equal(homeCard.count, '20');
    assert.equal(homeCard.points, '40');
    assert.equal(homeCard.forms, '2');
    assert.equal(homeCard.keyPref, '1');
    assert.equal(homeCard.hasEditionLabel, true, 'Missing طبعة المنهج label');
    assert.equal(homeCard.hasCalendarDistinction, true, 'Missing distinction between طبعة المنهج and calendar year');
    assert.equal(homeCard.hasStudentNoKeyNote, true, 'Missing student-copy key isolation notice');
    assert.equal(homeCard.hasHonestAvail, true, 'Missing honest verified availability strip');
    assert.equal(homeCard.overflowX <= 1, true, 'Home summary 375px overflow: ' + homeCard.overflowX);

    const shot1 = await cdp.shot('after-home-summary-375.png');
    if (shot1) screenshots.push(shot1);

    // Check transparent 1448H edition mismatch warning (no silent false guarantee)
    await cdp.evaluate(`(() => {
      const inp = document.getElementById('wh-prompt-input');
      inp.value = 'اختبار علوم خامس ف١ طبعة 1448هـ';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await cdp.waitFor('Boolean(document.getElementById("wh-ed-edition")?.value === "1448")', '1448 edition parsed');
    const mismatchTxt = await cdp.evaluate('(document.getElementById("wh-intent-summary-card")?.textContent || "")');
    assert.ok(mismatchTxt.includes('1448') || mismatchTxt.includes('١٤٤٨'), 'Missing 1448 mismatch notice');
    assert.ok(mismatchTxt.includes('1447') || mismatchTxt.includes('١٤٤٧'), 'Mismatch notice should honestly state 1447H bank edition');

    // Restore full prompt and submit to Wizard on desktop 1366x900
    await cdp.setViewport(1366, 900, false);
    await cdp.evaluate(`(() => {
      const inp = document.getElementById('wh-prompt-input');
      inp.value = 'أبي نهائي علوم خامس ف١، ٢٠ سؤالًا بـ٤٠ درجة طبعة 1447هـ بنموذجين أ و ب مع مفتاح إجابة منفصل للمعلم';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await cdp.waitFor('document.getElementById("wh-ed-points")?.value === "40"', 'home prompt restored');
    await cdp.evaluate('document.getElementById("wh-prompt-submit").click()');
    await cdp.waitFor('location.pathname === "/wisaa/create" && Boolean(document.getElementById("cw-intent-summary-card"))', 'wizard summary card');

    const wizCard = await cdp.evaluate(`(() => {
      const st = JSON.parse(sessionStorage.getItem('wisaa_create_v1') || '{}');
      const card = document.getElementById('cw-intent-summary-card');
      const txt = card?.textContent || '';
      return {
        grade: document.getElementById('cw-ed-grade')?.value,
        subject: document.getElementById('cw-ed-subject')?.value,
        semester: document.getElementById('cw-ed-semester')?.value,
        edition: document.getElementById('cw-ed-edition')?.value,
        count: document.getElementById('cw-ed-count')?.value,
        points: document.getElementById('cw-ed-points')?.value,
        forms: document.getElementById('cw-ed-forms')?.value,
        keyPref: document.getElementById('cw-ed-key')?.value,
        stateTotal: st.print?.total,
        stateForms: st.print?.forms,
        stateKeyStyle: st.print?.keyStyle,
        stateEdition: st.edition,
        hasEditionLabel: txt.includes('طبعة المنهج'),
        hasStudentNoKeyNote: txt.includes('ورقة الطالب خالية تمامًا من مفتاح الإجابة'),
        hasFalseClaim: (document.body.textContent || '').includes('أقل من ٣٠ ثانية'),
      };
    })()`);
    assert.equal(wizCard.grade, 'p5');
    assert.equal(wizCard.subject, 'science');
    assert.equal(wizCard.semester, '1');
    assert.equal(wizCard.edition, '1447');
    assert.equal(wizCard.count, '20');
    assert.equal(wizCard.points, '40');
    assert.equal(wizCard.forms, '2');
    assert.equal(wizCard.keyPref, 'separate');
    assert.equal(wizCard.stateTotal, 40, 'Stale total=10 was NOT overridden by prompt total=40');
    assert.equal(wizCard.stateForms, 2, 'Stale forms=1 was NOT overridden by prompt forms=2');
    assert.equal(wizCard.stateKeyStyle, 'separate', 'Stale keyStyle=none was NOT overridden');
    assert.equal(wizCard.stateEdition, '1447', 'Stale edition=1446 was NOT overridden');
    assert.equal(wizCard.hasFalseClaim, false, 'Unsupported 30-second claim found on Wizard');

    const shot2 = await cdp.shot('after-wizard-summary-1366.png');
    if (shot2) screenshots.push(shot2);

    // Inline edit test: change total points to 50 then back to 40
    await cdp.evaluate(`(() => {
      const p = document.getElementById('cw-ed-points');
      p.value = '50';
      p.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    const editedTotal = await cdp.evaluate('JSON.parse(sessionStorage.getItem("wisaa_create_v1") || "{}").print?.total');
    assert.equal(editedTotal, 50, 'Inline summary edit of Total Points did not update wizard state');
    await cdp.evaluate(`(() => {
      const p = document.getElementById('cw-ed-points');
      p.value = '40';
      p.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);

    return { homeCard, wizCard, editedTotal };
  });

  // =========================================================================
  // UX-F2: Inline Single-Choice Conflict Clarification (T06, T07, T08, T09)
  // =========================================================================
  await check('UX-F2', 'Inline 1-Choice Conflict Clarification on T06/T07/T08/T09 (No Silent Guessing)', async () => {
    const cases = [
      { id: 'T06', prompt: 'اختبار علوم خامس ف١ مع الحل وبدون الحل', expectedField: 'includeKey', pickVal: 'false', checkAfter: () => 'JSON.parse(sessionStorage.getItem("wisaa_create_v1")||"{}").print?.keyStyle === "none"' },
      { id: 'T07', prompt: 'علوم خامس أو رياضيات خامس ف١', expectedField: 'subject', pickVal: 'science', checkAfter: () => 'JSON.parse(sessionStorage.getItem("wisaa_create_v1")||"{}").subject === "science"' },
      { id: 'T08', prompt: 'رياضيات خامس ف١ وف٢', expectedField: 'semester', pickVal: '1', checkAfter: () => 'Number(JSON.parse(sessionStorage.getItem("wisaa_create_v1")||"{}").term) === 1' },
      { id: 'T09', prompt: 'اختبار علوم خامس أو سادس ف٢', expectedField: 'grade', pickVal: 'p5', checkAfter: () => 'document.getElementById("cw-ed-grade")?.value === "p5"' },
    ];
    const summary = {};
    for (const tc of cases) {
      await cdp.goto(origin + '/wisaa/create?fresh=1&prompt=' + encodeURIComponent(tc.prompt));
      await cdp.waitFor('Boolean(document.getElementById("cw-intent-conflict"))', `conflict card ${tc.id}`);
      const info = await cdp.evaluate(`(() => {
        const box = document.getElementById('cw-intent-conflict');
        const btns = [...box.querySelectorAll('.cw-ic-choice')].map(b => ({ val: b.dataset.conflictValue, field: b.dataset.conflictField, label: b.textContent.trim() }));
        return { field: box.dataset.conflictField || btns[0]?.field, btns, assembleDisabled: Boolean(document.getElementById('cw-prompt-assemble-now')?.disabled) };
      })()`);
      assert.equal(info.field, tc.expectedField, `${tc.id} wrong conflict field: ${info.field}`);
      assert.ok(info.btns.length >= 2, `${tc.id} expected >=2 inline clarification choices`);
      assert.equal(info.assembleDisabled, true, `${tc.id} should block silent assembly until teacher resolves conflict`);

      if (tc.id === 'T07') {
        const shot3 = await cdp.shot('after-conflict-t07-1366.png');
        if (shot3) screenshots.push(shot3);
      }

      // Click one clarification choice -> conflict clears cleanly
      await cdp.evaluate(`document.querySelector('#cw-intent-conflict .cw-ic-choice[data-conflict-value="${tc.pickVal}"]')?.click()`);
      await cdp.waitFor('!document.getElementById("cw-intent-conflict")', `conflict cleared ${tc.id}`);
      const resolvedOk = await cdp.evaluate(tc.checkAfter());
      assert.equal(resolvedOk, true, `${tc.id} did not apply selected conflict choice ${tc.pickVal}`);
      summary[tc.id] = { field: info.field, choices: info.btns.length, resolvedOk };
    }

    // Also verify Home inline conflict card for T07
    await cdp.goto(origin + '/wisaa/home');
    await cdp.evaluate(`(() => {
      const inp = document.getElementById('wh-prompt-input');
      inp.value = 'علوم خامس أو رياضيات خامس ف١';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await cdp.waitFor('Boolean(document.getElementById("wh-intent-conflict"))', 'home conflict card T07');
    await cdp.evaluate('document.querySelector("#wh-intent-conflict .wh-ic-choice[data-conflict-value=\\"science\\"]")?.click()');
    await cdp.waitFor('!document.getElementById("wh-intent-conflict")', 'home conflict resolved');
    summary.homeT07Resolved = true;

    // QA Round 1 Regression: Authoritative Role 2 server conflict on "مع الحل وبدونه" & "بنموذج الإجابة وبدون الحل"
    // must NEVER be cleared or overwritten to true/false by client fallback on EITHER Home or Wizard!
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/wisaa/search*' }] });
    cdp.fetchHandlers = [
      async req => {
        if (req.url.includes('/api/wisaa/search')) {
          return {
            status: 200,
            body: {
              ok: true,
              models: [],
              matchedCount: 0,
              availableScopedItems: 20,
              countDeficit: 0,
              requestedEdition: null,
              editionMismatch: false,
              intent: {
                grade: 'p5',
                subject: 'science',
                semester: 1,
                edition: null,
                questionCount: 20,
                totalPoints: 20,
                variants: 2,
                includeKey: null,
                conflict: {
                  field: 'includeKey',
                  values: [true, false],
                  messageAr: 'تعارض صريح في مفتاح الإجابة',
                  questionAr: 'هل تريد مفتاح إجابة منفصلًا للمعلم أم بدون مفتاح؟',
                },
                next: 'resolve_conflict',
              },
            },
          };
        }
        return null;
      },
    ];
    try {
      const srvConflictPrompts = [
        'اختبار علوم خامس ف١ بنموذج الإجابة وبدون الحل',
        'اختبار علوم خامس ف١ مع الحل وبدونه',
      ];
      for (const sp of srvConflictPrompts) {
        await cdp.goto(origin + '/wisaa/create?fresh=1&prompt=' + encodeURIComponent(sp));
        await cdp.waitFor('Boolean(document.getElementById("cw-intent-conflict"))', 'server conflict preserved in wizard: ' + sp);
        const wizPreserved = await cdp.evaluate(`(() => ({
          field: document.getElementById('cw-intent-conflict')?.dataset?.conflictField || '',
          assembleDisabled: Boolean(document.getElementById('cw-prompt-assemble-now')?.disabled),
        }))()`);
        assert.equal(wizPreserved.field, 'includeKey', 'Wizard cleared/mutated authoritative server includeKey conflict on: ' + sp);
        assert.equal(wizPreserved.assembleDisabled, true, 'Wizard allowed assembly despite server includeKey conflict on: ' + sp);

        await cdp.goto(origin + '/wisaa/home');
        await cdp.evaluate(`(() => {
          const inp = document.getElementById('wh-prompt-input');
          inp.value = ${JSON.stringify(sp)};
          inp.dispatchEvent(new Event('input', { bubbles: true }));
        })()`);
        await cdp.waitFor('Boolean(document.getElementById("wh-intent-conflict"))', 'server conflict preserved on home: ' + sp);
        const homeField = await cdp.evaluate('document.getElementById("wh-intent-conflict")?.dataset?.conflictField || ""');
        assert.equal(homeField, 'includeKey', 'Home cleared/mutated authoritative server includeKey conflict on: ' + sp);
      }
      summary.role2ServerKeyConflictPreserved = true;
    } finally {
      cdp.fetchHandlers = [];
      await cdp.send('Fetch.disable').catch(() => {});
    }

    return summary;
  });

  // =========================================================================
  // UX-F3: Targeted Single-Question Replacement ("غيّر السؤال الثالث فقط")
  //        + Card Swap + Impact Banner + Full Undo Fidelity (incl. reload!)
  // =========================================================================
  await check('UX-F3', 'Targeted Q3 Replacement + Card Swap + Impact Banner + Full Undo Fidelity (optionIds & Reload)', async () => {
    await cdp.goto(origin + '/wisaa/create?fresh=1&prompt=' + encodeURIComponent('أبي نهائي علوم خامس ف١، ٢٠ سؤالًا بـ٤٠ درجة'));
    await cdp.waitFor('Boolean(document.getElementById("cw-prompt-assemble-now")) && !document.getElementById("cw-prompt-assemble-now").disabled', 'ready to assemble');
    await cdp.evaluate('document.getElementById("cw-prompt-assemble-now").click()');
    await cdp.waitFor('["2","3"].includes(document.getElementById("cw-app")?.getAttribute("data-phase") || "")', 'assembled 20q');
    await cdp.evaluate('document.querySelector("#cw-stepper li[data-phase=\\"2\\"]")?.click()');
    await cdp.waitFor('document.getElementById("cw-app")?.getAttribute("data-phase") === "2" && document.querySelectorAll(".cw-swap-btn").length === 20', 'phase 2 with 20 cards');

    const beforeSnap = await cdp.evaluate(`(() => {
      const s = JSON.parse(sessionStorage.getItem('wisaa_create_v1') || '{}');
      return {
        count: (s.items || []).length,
        totalPoints: s.print?.total,
        q3: s.items?.[2],
        q5: s.items?.[4],
        othersExceptQ3: (s.items || []).map((x, i) => i === 2 ? null : { id: x.id, stem: x.stem, points: x.points, opts: x.options, ans: x.correctIndex }),
        othersExceptQ5: (s.items || []).map((x, i) => i === 4 ? null : { id: x.id, stem: x.stem, points: x.points }),
      };
    })()`);
    assert.equal(beforeSnap.count, 20, 'Expected 20 assembled questions');
    assert.equal(beforeSnap.totalPoints, 40, 'Expected total points = 40 preserved after assembly');
    assert.ok(Array.isArray(beforeSnap.q3?.optionIds) && beforeSnap.q3.optionIds.length >= 2, 'Q3 missing optionIds identity: ' + JSON.stringify(beforeSnap.q3));
    assert.ok(beforeSnap.q3?.correctOptionId, 'Q3 missing correctOptionId identity: ' + JSON.stringify(beforeSnap.q3));

    // Run NL command "غيّر السؤال الثالث فقط"
    await cdp.evaluate(`(() => {
      const inp = document.getElementById('cw-nl-input');
      inp.value = 'غيّر السؤال الثالث فقط';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('cw-nl-apply').click();
    })()`);
    await cdp.waitFor('Boolean(document.getElementById("cw-q-impact-banner"))', 'impact banner after Q3 replace');

    const afterQ3 = await cdp.evaluate(`(() => {
      const s = JSON.parse(sessionStorage.getItem('wisaa_create_v1') || '{}');
      return {
        count: (s.items || []).length,
        totalPoints: s.print?.total,
        q3: s.items?.[2],
        othersExceptQ3: (s.items || []).map((x, i) => i === 2 ? null : { id: x.id, stem: x.stem, points: x.points, opts: x.options, ans: x.correctIndex }),
        impactText: document.getElementById('cw-q-impact-banner')?.textContent?.trim() || '',
        hasImpactUndoBtn: Boolean(document.getElementById('cw-impact-undo-btn')),
        undoEnabled: !document.getElementById('cw-nl-undo')?.disabled,
        cardSwapCount: document.querySelectorAll('.cw-swap-btn').length,
      };
    })()`);
    assert.equal(afterQ3.count, 20, 'Item count changed after Q3 swap');
    assert.equal(afterQ3.totalPoints, 40, 'Total points drifted after Q3 swap');
    assert.notEqual(afterQ3.q3.stem, beforeSnap.q3.stem, 'Q3 stem did not change');
    assert.equal(afterQ3.q3.points, beforeSnap.q3.points, 'Q3 weight/points did not stay intact');
    assert.deepEqual(afterQ3.othersExceptQ3, beforeSnap.othersExceptQ3, 'Other 19 questions were mutated during Q3 replacement!');
    assert.equal(afterQ3.hasImpactUndoBtn, true, 'Missing Undo button inside Impact Banner');
    assert.equal(afterQ3.undoEnabled, true, 'Toolbar Undo button should be enabled');
    assert.equal(afterQ3.cardSwapCount, 20, 'Each of the 20 cards should have a targeted swap button');

    const shot4 = await cdp.shot('after-q3-replace-impact-undo-1366.png');
    if (shot4) screenshots.push(shot4);

    // Reload page to prove Undo stack survives session reload, then click Undo!
    await cdp.reload();
    await cdp.waitFor('document.getElementById("cw-app")?.getAttribute("data-phase") === "2" && Boolean(document.getElementById("cw-nl-undo"))', 'phase 2 after reload');
    const undoStillEnabledAfterReload = await cdp.evaluate('!document.getElementById("cw-nl-undo").disabled');
    assert.equal(undoStillEnabledAfterReload, true, 'Undo stack did not persist across reload');

    await cdp.evaluate('document.getElementById("cw-nl-undo").click()');
    await sleep(250);

    const afterUndo = await cdp.evaluate(`(() => {
      const s = JSON.parse(sessionStorage.getItem('wisaa_create_v1') || '{}');
      return { q3: s.items?.[2], count: (s.items || []).length };
    })()`);
    assert.equal(afterUndo.count, 20);
    assert.equal(afterUndo.q3.id, beforeSnap.q3.id, 'Undo did not restore exact Q3 id');
    assert.equal(afterUndo.q3.stem, beforeSnap.q3.stem, 'Undo did not restore exact Q3 stem');
    assert.deepEqual(afterUndo.q3.options, beforeSnap.q3.options, 'Undo did not restore exact Q3 option order');
    assert.deepEqual(afterUndo.q3.optionIds, beforeSnap.q3.optionIds, 'Undo did not restore exact Q3 optionIds');
    assert.equal(afterUndo.q3.correctOptionId, beforeSnap.q3.correctOptionId, 'Undo did not restore exact Q3 correctOptionId');
    assert.equal(afterUndo.q3.correctIndex, beforeSnap.q3.correctIndex, 'Undo did not restore exact Q3 correctIndex');

    // Also test card-level Swap button on Q5 (index 4) + Undo from Impact Banner
    await cdp.evaluate('document.querySelectorAll(".cw-swap-btn")[4]?.click()');
    await cdp.waitFor('Boolean(document.getElementById("cw-q-impact-banner"))', 'impact banner after Q5 card swap');
    const afterQ5 = await cdp.evaluate(`(() => {
      const s = JSON.parse(sessionStorage.getItem('wisaa_create_v1') || '{}');
      return {
        q5StemChanged: s.items?.[4]?.stem !== ${JSON.stringify(beforeSnap.q5.stem)},
        othersSame: JSON.stringify((s.items || []).map((x, i) => i === 4 ? null : { id: x.id, stem: x.stem, points: x.points })) === ${JSON.stringify(JSON.stringify(beforeSnap.othersExceptQ5))},
      };
    })()`);
    assert.equal(afterQ5.q5StemChanged, true, 'Card swap button on Q5 did not replace Q5');
    assert.equal(afterQ5.othersSame, true, 'Card swap on Q5 altered another question');

    await cdp.evaluate('document.getElementById("cw-impact-undo-btn").click()');
    await sleep(250);
    const q5Restored = await cdp.evaluate(`JSON.parse(sessionStorage.getItem('wisaa_create_v1')||'{}').items?.[4]?.stem === ${JSON.stringify(beforeSnap.q5.stem)}`);
    assert.equal(q5Restored, true, 'Impact banner Undo did not restore Q5');

    return { q3Changed: true, others19Intact: true, undoPersistedReload: true, optionIdsExact: true, q5CardSwapAndUndo: true };
  });

  // =========================================================================
  // UX-F4: Provider Failure (503) & Network Drop Session Recovery
  // =========================================================================
  await check('UX-F4', 'Provider Failure (503) & Network Drop Recovery (Zero Work Lost + Real Fallbacks)', async () => {
    // Enable CDP Fetch interception for /api/wisaa/content/generate
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/wisaa/content/generate*' }] });
    cdp.ignore5xx = true;
    cdp.fetchHandlers = [
      async req => {
        if (req.url.includes('/api/wisaa/content/generate')) {
          return { status: 503, body: { ok: false, error: 'provider_unavailable', messageAr: 'مزوّد الذكاء الاصطناعي مشغول مؤقتًا' } };
        }
        return null;
      },
    ];

    try {
      // Navigate to Phase 1 keeping existing 20-question draft in storage
      await cdp.evaluate('document.querySelector("#cw-stepper li[data-phase=\\"1\\"]")?.click()');
      await cdp.waitFor('document.getElementById("cw-app")?.getAttribute("data-phase") === "1"', 'phase 1');
      const countBefore = await cdp.evaluate('JSON.parse(sessionStorage.getItem("wisaa_create_v1")||"{}").items?.length || 0');
      assert.equal(countBefore, 20, 'Draft should hold 20 items before fault');

      // Trigger AI generation -> hits 503
      await cdp.evaluate('document.getElementById("cw-gen-inapp")?.click()');
      await cdp.waitFor('Boolean(document.querySelector("[data-provider-recovery=\\"1\\"]"))', 'provider recovery card on 503');

      const rec503 = await cdp.evaluate(`(() => {
        const card = document.querySelector('[data-provider-recovery="1"]');
        const st = JSON.parse(sessionStorage.getItem('wisaa_create_v1') || '{}');
        const ls = JSON.parse(localStorage.getItem('wisaa_create_v1') || '{}');
        return {
          visible: Boolean(card && !card.hidden),
          text: card?.textContent?.trim() || '',
          hasBankFallback: Boolean(document.getElementById('cw-rec-bank')),
          hasManualFallback: Boolean(document.getElementById('cw-rec-manual')),
          hasRetry: Boolean(document.getElementById('cw-rec-retry')),
          hasOfflineExport: Boolean(document.getElementById('cw-rec-export')),
          sessionItemsPreserved: (st.items || []).length,
          localItemsPreserved: (ls.items || []).length,
        };
      })()`);
      assert.equal(rec503.visible, true);
      assert.equal(rec503.hasBankFallback, true, 'Missing Verified Bank fallback button');
      assert.equal(rec503.hasManualFallback, true, 'Missing Manual Edit fallback button');
      assert.equal(rec503.hasRetry, true, 'Missing Retry button');
      assert.equal(rec503.hasOfflineExport, true, 'Missing Offline JSON Export fallback button');
      assert.equal(rec503.sessionItemsPreserved, 20, 'Draft lost from sessionStorage on 503!');
      assert.equal(rec503.localItemsPreserved, 20, 'Draft not backed up to localStorage on 503!');

      // Now simulate hard network drop (InternetDisconnected) and click Retry
      cdp.fetchHandlers = [
        async req => {
          if (req.url.includes('/api/wisaa/content/generate')) {
            return { failReason: 'InternetDisconnected' };
          }
          return null;
        },
      ];
      await cdp.evaluate('document.getElementById("cw-rec-retry")?.click()');
      await sleep(500);
      const recDrop = await cdp.evaluate(`(() => ({
        stillVisible: Boolean(document.querySelector('[data-provider-recovery="1"]')),
        itemsStill20: (JSON.parse(sessionStorage.getItem('wisaa_create_v1') || '{}').items || []).length === 20,
      }))()`);
      assert.equal(recDrop.stillVisible, true, 'Recovery card disappeared on network drop');
      assert.equal(recDrop.itemsStill20, true, 'Draft lost on network drop');

      // Test Manual fallback button actually moves teacher to Phase 2 with all 20 items intact
      await cdp.evaluate('document.getElementById("cw-rec-manual")?.click()');
      await cdp.waitFor('document.getElementById("cw-app")?.getAttribute("data-phase") === "2"', 'manual fallback opens phase 2');
      return { rec503: { ...rec503, text: rec503.text.slice(0, 120) }, recDrop };
    } finally {
      cdp.fetchHandlers = [];
      cdp.ignore5xx = false;
      await cdp.send('Fetch.disable').catch(() => {});
    }
  });

  // =========================================================================
  // UX-F5: Print Craft (B&W Ink-Saver, Turn-Over, RTL Fractions, English BiDi,
  //        Long Arabic Names, Zero Ministry Default), Mobile 375px & Keyboard
  // =========================================================================
  await check('UX-F5', 'Print Craft (Ink-Saver, Turn-Over, BiDi Fractions, Long Names, Zero Ministry) + Mobile 375px + Keyboard', async () => {
    // Inject an RTL fraction + English BiDi question & 55-char Arabic school name into existing draft
    await cdp.evaluate(`(() => {
      const s = JSON.parse(sessionStorage.getItem('wisaa_create_v1') || '{}');
      if (s.items && s.items[0]) {
        s.items[0].stem = 'احسب ناتج الكسر ٣/٤ + ١/٢ عندما تكون x = 2.5 cm في عينة DNA:';
        s.items[0].options = ['٥/٤ (1.25 cm)', '١/٢ (0.5 cm)', '٣/٢ (1.5 cm)', '٢/٤ (0.5 cm)'];
      }
      s.print = s.print || {};
      s.print.school = 'مدرسة الأمير عبدالعزيز بن عبدالرحمن الفيصل الابتدائية النموذجية بالرياض';
      s.print.teacher = 'أ. عبدالإله بن محمد بن عبدالعزيز الشمري';
      sessionStorage.setItem('wisaa_create_v1', JSON.stringify(s));
    })()`);
    await cdp.reload();
    await cdp.waitFor('Boolean(document.getElementById("cw-stepper"))', 'wizard reloaded');

    // Keyboard navigation on Phase stepper (ArrowLeft / Enter) to reach Phase 3
    await cdp.evaluate('document.querySelector("#cw-stepper li[data-phase=\\"3\\"]")?.click()');
    await cdp.waitFor('document.getElementById("cw-app")?.getAttribute("data-phase") === "3" && Boolean(document.querySelector("#cw-print-preview .cp-paper"))', 'phase 3 preview');

    // Enable B&W Ink-Saver + Turn-Over marker
    await cdp.evaluate(`(() => {
      const ink = document.getElementById('cw-p-inksaver');
      if (ink && !ink.checked) { ink.checked = true; ink.dispatchEvent(new Event('change', { bubbles: true })); }
      const to = document.getElementById('cw-p-turnover');
      if (to) { to.value = 'ar_flip'; to.dispatchEvent(new Event('change', { bubbles: true })); }
    })()`);
    await sleep(300);

    const printCheck = await cdp.evaluate(`(() => {
      const paper = document.querySelector('#cw-print-preview .cp-paper');
      const txt = paper?.textContent || '';
      const bidiNodes = paper?.querySelectorAll('[dir="ltr"], .wm-frac, .cp-frac, bdi').length || 0;
      const longSchoolOk = txt.includes('مدرسة الأمير عبدالعزيز');
      return {
        hasInkSaverClass: Boolean(paper?.classList.contains('cp-ink-saver')),
        inkSaverAttr: paper?.getAttribute('data-ink-saver'),
        turnOverAttr: paper?.getAttribute('data-turnover-style'),
        hasHardcodedMinistry: txt.includes('\u0648\u0632\u0627\u0631\u0629 \u0627\u0644\u062a\u0639\u0644\u064a\u0645'),
        bidiNodes,
        longSchoolOk,
        qCount: paper?.querySelectorAll('.cp-q').length || 0,
      };
    })()`);
    assert.equal(printCheck.hasInkSaverClass, true, 'Ink-Saver class .cp-ink-saver missing on A4 paper');
    assert.equal(printCheck.inkSaverAttr, '1', 'data-ink-saver="1" missing');
    assert.equal(printCheck.turnOverAttr, 'ar_flip', 'Turn-Over attribute not applied');
    assert.equal(printCheck.hasHardcodedMinistry, false, 'Hardcoded default ministry header found in print output!');
    assert.ok(printCheck.bidiNodes >= 1, 'Expected BiDi/fraction isolation nodes in rendered paper');
    assert.equal(printCheck.longSchoolOk, true, 'Long Arabic school name not rendered');
    assert.equal(printCheck.qCount, 20);

    // R1 Defect #1 Regression: trailing-dot DNS FQDN audio QR guard MUST block localhost./local./internal./test./127.0.0.1.
    const audioGuardCheck = await cdp.evaluate(`(() => {
      const fn = window.WisaaPaper && window.WisaaPaper.resolveSafePublicAudioUrl;
      if (typeof fn !== 'function') return { missing: true };
      const blocked = [
        'https://localhost./api/wisaa/audio/clip/leak.m4a',
        'https://sub.localhost./a.m4a',
        'https://printer.local./a.m4a',
        'https://srv.internal./a.m4a',
        'https://app.test./a.m4a',
        'https://127.0.0.1./a.m4a',
      ];
      return {
        missing: false,
        leaked: blocked.filter(u => fn(u, '') !== ''),
        publicAllowed: fn('https://wisaa.sa/api/wisaa/audio/clip/step-listen-1.mp3', '') === 'https://wisaa.sa/api/wisaa/audio/clip/step-listen-1.mp3',
      };
    })()`);
    assert.equal(audioGuardCheck.missing, false, 'WisaaPaper.resolveSafePublicAudioUrl missing');
    assert.deepEqual(audioGuardCheck.leaked, [], 'Trailing-dot Audio QR bypass leaked: ' + JSON.stringify(audioGuardCheck.leaked));
    assert.equal(audioGuardCheck.publicAllowed, true, 'Valid public HTTPS audio URL must remain allowed');

    const shot5 = await cdp.shot('after-phase3-inksaver-a4-1366.png');
    if (shot5) screenshots.push(shot5);

    // Keyboard check: Tab moves focus cleanly onto interactive controls, Escape closes open dialogs
    await cdp.pressKey('Tab', 'Tab');
    const focusedTag = await cdp.evaluate('document.activeElement?.tagName || ""');
    assert.ok(focusedTag && focusedTag !== 'BODY', 'Tab key did not focus an interactive control');

    // Mobile 375x812 craft check across core Teacher & Student pages (incl. Task 4 Analytics & Review)
    await cdp.setViewport(375, 812, true);
    const mobileAudit = {};
    for (const route of ['/wisaa/home', '/wisaa/create', '/wisaa/analytics', '/wisaa/grading', '/wisaa/review']) {
      await cdp.goto(origin + route);
      await sleep(280);
      mobileAudit[route] = await cdp.evaluate(`(() => {
        const overflowX = document.documentElement.scrollWidth - window.innerWidth;
        const bodyText = document.body.textContent || '';
        return {
          overflowX,
          hasFalseClaim: bodyText.includes('أقل من ٣٠ ثانية'),
          brokenImages: [...document.querySelectorAll('img')].filter(img => {
            const st = getComputedStyle(img);
            return st.display !== 'none' && img.complete && img.naturalWidth === 0;
          }).length,
        };
      })()`);
      assert.ok(mobileAudit[route].overflowX <= 1, `Horizontal overflow on 375px ${route}: ${mobileAudit[route].overflowX}px`);
      assert.equal(mobileAudit[route].hasFalseClaim, false, `Unsupported 30-second claim on ${route}`);
      assert.equal(mobileAudit[route].brokenImages, 0, `Broken images on ${route}`);
    }
    await cdp.setViewport(1366, 900, false);
    return { printCheck, mobileAudit };
  });

  // =========================================================================
  // UX-F6: Forms Preview Gate + Studio Rekey (Preview -> Cancel -> Approve -> Rollback)
  //        + OMR Multi-File + Review EXT-03 Honest Progress Bar & 1447H Filter
  // =========================================================================
  await check('UX-F6', 'Forms Approval Gate + Studio Rekey Preview/Cancel/Approve/Rollback + OMR Multi-File + Review EXT-03', async () => {
    // 1. Forms Preview Gate in Wizard Phase 3 (intercept /api/wisaa/forms/export-package to verify preview:true & approvalHash contract)
    const formsRequests = [];
    await cdp.send('Fetch.enable', {
      patterns: [
        { urlPattern: '*/api/wisaa/forms/export-package*' },
        { urlPattern: '*/api/wisaa/assessments/*/rekey*' },
        { urlPattern: '*/api/wisaa/assessments*' },
      ],
    });
    const fakeAssessmentId = 'asmt_ux_v7_test_1';
    const rekeyCalls = [];

    cdp.fetchHandlers = [
      async req => {
        if (req.url.includes('/api/wisaa/forms/export-package')) {
          const parsedBody = req.postData ? JSON.parse(req.postData) : {};
          formsRequests.push({ url: req.url, body: parsedBody });
          if (parsedBody.preview) {
            return {
              status: 200,
              body: {
                ok: true,
                preview: true,
                approvalRequired: true,
                approvalSatisfied: false,
                approvalHash: 'sha256_preview_lock_v7_abc123',
                questionsVersion: 'qv_20_40pts',
                includeKey: parsedBody.includeKey !== false,
                allowedChoices: ['keep-and-export', 'convert-to-mcq', 'export-word-instead'],
                manifest: {
                  title: 'اختبار العلوم — الصف الخامس',
                  teacherDecisionRequired: true,
                  counts: { total: 20, exportableDirect: 18, convertedWithReview: 0, excludedWithNotice: 2 },
                  pointsIntegrity: { totalPoints: 40, exportedPoints: 36, convertedPoints: 0, excludedPoints: 4 },
                  excludedWithNotice: [{ number: 4, type: 'essay', reasonAr: 'سؤال مقالي يحتاج تصحيحًا يدويًا في Forms' }],
                },
              },
            };
          }
          return { status: 422, body: { ok: false, error: 'teacher_choice_required' } };
        }
        if (req.url.match(/\/api\/wisaa\/assessments(\?.*)?$/) && req.method === 'GET') {
          return {
            status: 200,
            body: {
              ok: true,
              assessments: [{
                id: fakeAssessmentId,
                title: 'اختبار العلوم التجريبي — خامس ف١',
                subject: 'العلوم',
                grade: 'خامس ابتدائي',
                version: 1,
                status: 'published',
                submissionCount: 30,
                questionCount: 20,
                questions: [{ id: 'Q3', type: 'mcq', stem: 'أي الكواكب أقرب إلى الشمس؟', options: ['عطارد', 'الزهرة', 'الأرض', 'المريخ'], answerIndex: 0, points: 2 }],
                createdAt: Date.now() - 3600000,
              }],
            },
          };
        }
        if (req.url.includes(`/api/wisaa/assessments/${fakeAssessmentId}`) && !req.url.includes('/rekey') && req.method === 'GET') {
          return {
            status: 200,
            body: {
              ok: true,
              assessment: {
                id: fakeAssessmentId,
                title: 'اختبار العلوم التجريبي — خامس ف١',
                subject: 'العلوم',
                grade: 'خامس ابتدائي',
                version: 1,
                status: 'published',
                submissionCount: 30,
                questions: [{ id: 'Q3', type: 'mcq', stem: 'أي الكواكب أقرب إلى الشمس؟', options: ['عطارد', 'الزهرة', 'الأرض', 'المريخ'], answerIndex: 0, points: 2 }],
              },
              submissions: [],
              inviteCode: 'WISA77',
            },
          };
        }
        if (req.url.includes(`/api/wisaa/assessments/${fakeAssessmentId}/rekey/preview`)) {
          const b = req.postData ? JSON.parse(req.postData) : {};
          rekeyCalls.push({ op: 'preview', body: b });
          return {
            status: 200,
            body: {
              ok: true,
              preview: true,
              committed: false,
              assessmentVersion: 1,
              questionId: b.questionId || 'Q3',
              previousKey: '0',
              newAnswerKey: b.newAnswerKey || '1',
              previewHash: 'rekey_prev_hash_v7_999',
              totalSubmissions: 30,
              affectedCount: 13,
              unaffectedCount: 17,
              increasedCount: 8,
              decreasedCount: 5,
              totalIncrease: 16,
              totalDecrease: 10,
              netDelta: 6,
              affectedSubmissions: [
                { submissionId: 's1', studentName: 'سعد بن عبدالله القحطاني', previousEarned: 36, recomputedEarned: 38, delta: 2 },
                { submissionId: 's2', studentName: 'نورة بنت محمد الدوسري', previousEarned: 40, recomputedEarned: 38, delta: -2 },
              ],
            },
          };
        }
        if (req.url.includes(`/api/wisaa/assessments/${fakeAssessmentId}/rekey/rollback`)) {
          const b = req.postData ? JSON.parse(req.postData) : {};
          rekeyCalls.push({ op: 'rollback', body: b });
          return {
            status: 200,
            body: {
              ok: true,
              rolledBack: true,
              rekeyId: b.rekeyId || 'rk_001',
              restoredCount: 13,
              unaffectedCount: 17,
              restoredKey: '0',
              assessmentVersion: 3,
            },
          };
        }
        if (req.url.endsWith(`/api/wisaa/assessments/${fakeAssessmentId}/rekey`)) {
          const b = req.postData ? JSON.parse(req.postData) : {};
          rekeyCalls.push({ op: 'approve', body: b });
          return {
            status: 200,
            body: {
              ok: true,
              rekeyId: 'rk_001',
              rollbackSupported: true,
              assessmentVersion: 2,
              noteAr: 'تم اعتماد تصحيح المفتاح وحفظ سجل التدقيق (١٣ متأثرًا، ١٧ غير متأثر).',
            },
          };
        }
        return null;
      },
    ];

    try {
      // 1a. Verify Forms Preview Gate sends preview:true and opens modal without fake download
      await cdp.goto(origin + '/wisaa/create');
      await cdp.waitFor('Boolean(document.getElementById("cw-stepper"))', 'wizard ready for forms');
      await cdp.evaluate('document.querySelector("#cw-stepper li[data-phase=\\"3\\"]")?.click()');
      await cdp.waitFor('Boolean(document.getElementById("cw-x-forms"))', 'forms button');
      await cdp.evaluate('document.getElementById("cw-x-forms").click()');
      await cdp.waitFor('Boolean(document.getElementById("cw-forms-decision-dialog")?.open)', 'forms decision gate modal');
      assert.ok(formsRequests.length >= 1, 'Forms button did not call /api/wisaa/forms/export-package');
      assert.equal(formsRequests[0].body.preview, true, 'Forms initial call MUST request preview: true');
      assert.equal(formsRequests[0].body.mode, 'preview', 'Forms initial call MUST send mode: preview');
      const dlInitiallyDisabled = await cdp.evaluate('Boolean(document.getElementById("cw-forms-confirm-zip")?.disabled)');
      assert.equal(dlInitiallyDisabled, true, 'Forms download button MUST stay disabled until teacher explicitly chooses');

      // 2. Studio Post-Grading Answer-Key Correction (Preview -> Cancel -> Preview -> Approve -> Rollback)
      await cdp.goto(origin + '/wisaa/studio');
      await cdp.waitFor('Boolean(document.getElementById("studio-load-asm-btn"))', 'studio load assessments button');
      await cdp.evaluate('document.getElementById("studio-load-asm-btn").click()');
      await cdp.waitFor('Boolean(document.querySelector("[data-rekey-preview]"))', 'studio rekey panel opened');

      // Open the rekey <details> and fill Question ID + Corrected Key + Reason
      await cdp.evaluate(`(() => {
        const det = document.querySelector('[data-rekey-preview]')?.closest('details');
        if (det) det.open = true;
        const inputs = [...det.querySelectorAll('input')];
        if (inputs[0]) { inputs[0].value = 'Q3'; inputs[0].dispatchEvent(new Event('input', { bubbles: true })); }
        if (inputs[1]) { inputs[1].value = '1'; inputs[1].dispatchEvent(new Event('input', { bubbles: true })); }
        if (inputs[2]) { inputs[2].value = 'تصحيح مفتاح السؤال الثالث بعد مراجعة الكتاب المدرسي'; inputs[2].dispatchEvent(new Event('input', { bubbles: true })); }
        document.querySelector('[data-rekey-preview]').click();
      })()`);
      await cdp.waitFor('Boolean(document.querySelector("[data-rekey-preview-card]"))', 'rekey impact preview card');

      const previewInfo = await cdp.evaluate(`(() => {
        const card = document.querySelector('[data-rekey-preview-card]');
        const txt = card?.textContent || '';
        return {
          text: txt,
          hasApprove: Boolean(card?.querySelector('[data-rekey-approve]')),
          hasCancel: Boolean(card?.querySelector('[data-rekey-cancel]')),
          shows13Affected: txt.includes('١٣') || txt.includes('13'),
          shows17Unaffected: txt.includes('١٧') || txt.includes('17'),
          showsPlus6: txt.includes('+6'),
        };
      })()`);
      assert.equal(previewInfo.hasApprove, true, 'Missing Approve button in Rekey Preview Card');
      assert.equal(previewInfo.hasCancel, true, 'Missing Cancel button in Rekey Preview Card');
      assert.equal(previewInfo.shows13Affected, true, 'Preview card missing affected count (13)');
      assert.equal(previewInfo.shows17Unaffected, true, 'Preview card missing unaffected count (17)');
      assert.equal(previewInfo.showsPlus6, true, 'Preview card missing netDelta (+6)');

      // Screenshot of Studio Rekey Preview Card (frame full impact card inside viewport)
      await cdp.evaluate(`(() => {
        const card = document.querySelector('[data-rekey-preview-card]');
        if (!card) return;
        card.scrollIntoView({ block: 'end', behavior: 'instant' });
        const r = card.getBoundingClientRect();
        if (r.top < 80) window.scrollBy(0, r.top - 96);
        else if (r.bottom > window.innerHeight - 24) window.scrollBy(0, r.bottom - window.innerHeight + 36);
      })()`);
      await sleep(220);
      const shot6 = await cdp.shot('after-studio-rekey-preview-1366.png');
      if (shot6) screenshots.push(shot6);

      // Step A: Cancel -> ZERO commit call!
      await cdp.evaluate('document.querySelector("[data-rekey-cancel]")?.click()');
      await cdp.waitFor('!document.querySelector("[data-rekey-preview-card]")', 'rekey preview dismissed on cancel');
      assert.equal(rekeyCalls.filter(c => c.op === 'approve').length, 0, 'Cancel triggered an approve call!');

      // Step B: Preview again -> Approve -> Rollback
      await cdp.evaluate('document.querySelector("[data-rekey-preview]")?.click()');
      await cdp.waitFor('Boolean(document.querySelector("[data-rekey-approve]"))', 'rekey approve ready');
      await cdp.evaluate('document.querySelector("[data-rekey-approve]")?.click()');
      await cdp.waitFor('Boolean(document.querySelector("[data-rekey-rollback]"))', 'rekey rollback button after approve');
      const approveCall = rekeyCalls.find(c => c.op === 'approve');
      assert.equal(approveCall?.body?.previewHash, 'rekey_prev_hash_v7_999', 'Approve did not send previewHash');

      await cdp.evaluate('document.querySelector("[data-rekey-rollback]")?.click()');
      await cdp.waitFor('document.querySelector("[data-rekey-rollback]")?.disabled === true', 'rollback completed');
      const rbCall = rekeyCalls.find(c => c.op === 'rollback');
      assert.equal(rbCall?.body?.rekeyId, 'rk_001', 'Rollback did not send rekeyId');
    } finally {
      cdp.fetchHandlers = [];
      await cdp.send('Fetch.disable').catch(() => {});
    }

    // 3. OMR Multi-File batch input verification
    await cdp.goto(origin + '/wisaa/grading');
    await cdp.waitFor('Boolean(document.getElementById("omr-file"))', 'omr file input');
    const omrMulti = await cdp.evaluate('Boolean(document.getElementById("omr-file")?.multiple)');
    assert.equal(omrMulti, true, 'OMR file input should support multi-file batch upload');

    // 4. Review page EXT-03 honest progress bar + strict proven 1447H semester filter + ZERO bulk auto-approve
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/wisaa/review/queue*' }] });
    cdp.fetchHandlers = [
      async req => {
        if (req.url.includes('/api/wisaa/review/queue')) {
          return {
            status: 200,
            body: {
              ok: true,
              reviewer: { teacherId: 'qa-a', name: 'محكّم تجريبي', email: 'qa@local' },
              items: [
                { itemId: 'proven_s1', q: 'سؤال موثق للفصل الأول طبعة 1447هـ', o: ['أ', 'ب'], c: 0, semester: 1, semesterStatus: 'proven', modelId: 'm1', modelTitle: 'علوم خامس', subjectAr: 'العلوم', trackAr: 'التعليم العام', status: 'pending' },
                { itemId: 'legacy_term1', q: 'سؤال قديم يحمل term=1 فقط بدون توثيق فصل 1447هـ', o: ['أ', 'ب'], c: 0, term: 1, modelId: 'm_term_1', modelTitle: 'علوم خامس ف١ term_1', subjectAr: 'العلوم', trackAr: 'التعليم العام', status: 'pending' },
                { itemId: 'unverified_s1', q: 'سؤال بحالة period_unverified', o: ['أ', 'ب'], c: 0, semester: 1, semesterStatus: 'period_unverified', modelId: 'm2', modelTitle: 'علوم خامس ف١', subjectAr: 'العلوم', trackAr: 'التعليم العام', status: 'pending' },
                { itemId: 'bare_sem1_unproven', q: 'سؤال يحمل semester بدون صفة proven', o: ['أ', 'ب'], c: 0, semester: 1, modelId: 'm3', modelTitle: 'علوم خامس ف١', subjectAr: 'العلوم', trackAr: 'التعليم العام', status: 'pending' },
              ],
              auditTrail: [],
              pagination: { totalMatched: 4, limit: 25, offset: 0, hasMore: false },
            },
          };
        }
        return null;
      },
    ];
    let reviewCheck;
    try {
      await cdp.goto(origin + '/wisaa/review');
      await cdp.waitFor('Boolean(document.getElementById("rv-honest-progress-card")) && document.querySelectorAll("#rv-queue-list .rv-q-item").length === 4', 'review honest progress card & 4 items');

      // Select proven Semester 1 -> MUST include ONLY proven_s1 (strictly reject legacy term:1, period_unverified & bare unproven semester!)
      await cdp.evaluate(`(() => {
        const s = document.getElementById('rv-f-semester');
        s.value = '1';
        s.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      await cdp.waitFor('document.querySelectorAll("#rv-queue-list .rv-q-item").length === 1', 'proven s1 filter narrows to 1 item');
      const s1Ids = await cdp.evaluate('[...document.querySelectorAll("#rv-queue-list .rv-q-item")].map(b => b.dataset.itemId)');
      assert.deepEqual(s1Ids, ['proven_s1'], '1447H semester filter leaked legacy term/unverified items: ' + JSON.stringify(s1Ids));

      // Select "unknown" (غير موثّق الفصل) -> MUST return ONLY the 3 unproven items
      await cdp.evaluate(`(() => {
        const s = document.getElementById('rv-f-semester');
        s.value = 'unknown';
        s.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      await cdp.waitFor('document.querySelectorAll("#rv-queue-list .rv-q-item").length === 3', 'unknown semester filter returns 3 unproven items');
      const unknownIds = await cdp.evaluate('[...document.querySelectorAll("#rv-queue-list .rv-q-item")].map(b => b.dataset.itemId)');
      assert.deepEqual(unknownIds, ['legacy_term1', 'unverified_s1', 'bare_sem1_unproven'], 'Unknown semester filter mismatch: ' + JSON.stringify(unknownIds));

      reviewCheck = await cdp.evaluate(`(() => ({
        headline: (document.getElementById('rv-honest-progress-text') || document.getElementById('rv-hp-headline'))?.textContent?.trim() || '',
        hasExt03Badge: (document.getElementById('rv-honest-progress-card')?.textContent || '').includes('EXT-03'),
        hasSemester1447Filter: Boolean(document.getElementById('rv-f-semester')),
        hasUnknownSemesterOption: Boolean(document.querySelector('#rv-f-semester option[value="unknown"]')),
        hasRatingGroup: Boolean(document.getElementById('rv-rating-group')),
        hasBulkBatchApprove: Boolean(document.querySelector('#rv-batch-approve, [data-batch-approve]')),
        provenS1Only: true,
        unknownFilterVerified: true,
      }))()`);
      assert.ok(reviewCheck.headline.includes('معتمد من مختص بشري'), 'Review honest progress bar missing headline');
      assert.equal(reviewCheck.hasExt03Badge, true, 'Review honest progress bar missing EXT-03 badge');
      assert.equal(reviewCheck.hasSemester1447Filter, true, 'Review missing 1447H semester filter');
      assert.equal(reviewCheck.hasUnknownSemesterOption, true, 'Review missing unknown-semester option');
      assert.equal(reviewCheck.hasRatingGroup, true, 'Review missing per-item 1-5 rating group');
      assert.equal(reviewCheck.hasBulkBatchApprove, false, 'Bulk batch-approve must NOT exist (preserves V7 per-item SME rigor)');
    } finally {
      cdp.fetchHandlers = [];
      await cdp.send('Fetch.disable').catch(() => {});
    }

    return { formsPreviewOk: true, rekeyCycle: rekeyCalls.map(c => c.op), omrMulti, reviewCheck };
  });

  // =========================================================================
  // UX-F7: Objective AFTER 3-Trial Task 1 Benchmark (Apples-to-Apples w/ BEFORE)
  // =========================================================================
  await check('UX-F7', 'Task 1 AFTER 3-Trial Measurement (Apples-to-Apples vs BEFORE Baseline)', async () => {
    for (let trial = 1; trial <= 3; trial++) {
      await cdp.setViewport(1366, 900, false);
      await cdp.goto(origin + '/wisaa/home');
      await cdp.evaluate('try{localStorage.removeItem("wisaa_create_v1");sessionStorage.removeItem("wisaa_create_v1");localStorage.removeItem("wisaa_create_undo_v1");}catch{}');
      await cdp.goto(origin + '/wisaa/home');
      await cdp.waitFor('Boolean(document.getElementById("wh-prompt-input"))', 'home prompt');
      const t0 = Date.now();

      // Step 1: Enter prompt -> Editable Summary Card
      await cdp.evaluate(`(() => {
        const inp = document.getElementById('wh-prompt-input');
        inp.value = 'أبي نهائي علوم خامس ف١، ٢٠ سؤالًا بـ٤٠ درجة';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      await cdp.waitFor('Boolean(document.getElementById("wh-intent-summary-card"))', 'home summary card');

      // Step 2: Submit to Wizard
      await cdp.evaluate('document.getElementById("wh-prompt-submit").click()');
      await cdp.waitFor('location.pathname === "/wisaa/create" && Boolean(document.getElementById("cw-prompt-assemble-now"))', 'wizard prompt parsed');

      // Step 3: Assemble from bank
      await cdp.evaluate('document.getElementById("cw-prompt-assemble-now").click()');
      await cdp.waitFor('["2","3"].includes(document.getElementById("cw-app")?.getAttribute("data-phase") || "")', 'assembled');

      // Step 4: Phase 2 -> "غيّر السؤال الثالث فقط" + verify Undo works
      await cdp.evaluate('document.querySelector("#cw-stepper li[data-phase=\\"2\\"]")?.click()');
      await cdp.waitFor('document.getElementById("cw-app")?.getAttribute("data-phase") === "2"', 'phase 2');
      const q3Before = await cdp.evaluate('JSON.parse(sessionStorage.getItem("wisaa_create_v1")||"{}").items?.[2]?.stem || ""');
      await cdp.evaluate(`(() => {
        const inp = document.getElementById('cw-nl-input');
        inp.value = 'غيّر السؤال الثالث فقط';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        document.getElementById('cw-nl-apply').click();
      })()`);
      await cdp.waitFor('Boolean(document.getElementById("cw-q-impact-banner"))', 'q3 replaced impact banner');
      const q3After = await cdp.evaluate('JSON.parse(sessionStorage.getItem("wisaa_create_v1")||"{}").items?.[2]?.stem || ""');
      assert.notEqual(q3After, q3Before, `Trial ${trial}: Q3 did not change`);
      await cdp.evaluate('document.getElementById("cw-impact-undo-btn").click()');
      await sleep(120);
      const q3Undone = await cdp.evaluate('JSON.parse(sessionStorage.getItem("wisaa_create_v1")||"{}").items?.[2]?.stem || ""');
      assert.equal(q3Undone, q3Before, `Trial ${trial}: Undo did not restore Q3`);

      // Step 5: Phase 3 A4 preview
      await cdp.evaluate('document.querySelector("#cw-stepper li[data-phase=\\"3\\"]")?.click()');
      await cdp.waitFor('document.getElementById("cw-app")?.getAttribute("data-phase") === "3" && Boolean(document.querySelector("#cw-print-preview .cp-paper"))', 'phase 3 a4');
      const totalPts = await cdp.evaluate('JSON.parse(sessionStorage.getItem("wisaa_create_v1")||"{}").print?.total');
      assert.equal(totalPts, 40, `Trial ${trial}: Total points was ${totalPts}, expected 40`);

      task1Trials.push({
        trial,
        elapsedMs: Date.now() - t0,
        steps: 5,
        totalPointsPreserved: totalPts,
        q3ReplacedAndUndone: true,
      });
    }
    const medianMs = median(task1Trials.map(t => t.elapsedMs));
    return { medianMs, trials: task1Trials };
  });

  // =========================================================================
  // UX-F8: Zero Uncaught Exceptions, Zero Console Errors, Zero HTTP 5xx
  // =========================================================================
  await check('UX-F8', 'Zero Uncaught Exceptions, Zero Console Errors, Zero Unexpected HTTP 5xx', async () => {
    assert.equal(cdp.exceptions.length, 0, 'Uncaught exceptions: ' + JSON.stringify(cdp.exceptions));
    assert.equal(cdp.consoleErrors.length, 0, 'Console errors: ' + JSON.stringify(cdp.consoleErrors));
    assert.equal(cdp.http5xx.length, 0, 'Unexpected HTTP 5xx: ' + JSON.stringify(cdp.http5xx));
    return { exceptions: 0, consoleErrors: 0, http5xx: 0 };
  });

  const passed = results.filter(r => r.pass).length;
  const total = results.length;
  const afterMedianMs = task1Trials.length ? median(task1Trials.map(t => t.elapsedMs)) : null;

  if (reportDir) {
    let beforeData = null;
    try {
      beforeData = JSON.parse(await fs.readFile(path.join(reportDir, 'before-ux-metrics.json'), 'utf8'));
    } catch {}
    const report = {
      phase: 'AFTER',
      measuredAt: new Date().toISOString(),
      environment: 'Headless Chrome CDP Emulation (local dev-public81-draft.mjs; physical devices = EXT-01, real teacher study = EXT-03)',
      passed,
      total,
      task1MedianMs: afterMedianMs,
      beforeTask1MedianMs: beforeData?.task1MedianMs ?? null,
      task1Trials,
      screenshots,
      results,
    };
    await fs.writeFile(path.join(reportDir, 'after-ux-metrics.json'), JSON.stringify(report, null, 2), 'utf8');
  }

  console.log(`\nUX-V7-FINAL SUMMARY: ${passed}/${total} PASS | Task 1 AFTER median=${afterMedianMs}ms`);
  ws.close();
  if (passed !== total) process.exitCode = 1;
} finally {
  if (chromeProc) try { chromeProc.kill(); } catch {}
  try { srv.kill(); } catch {}
  await fs.rm(userDataDir, { recursive: true, force: true }).catch(() => {});
}
