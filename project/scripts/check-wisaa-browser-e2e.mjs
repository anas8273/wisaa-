// Real Chrome CDP Interactive Browser E2E Suite for Wisa'a (وِساع — من Upgrade).
// Drives actual clicks, typing, form submissions, navigation, and DOM verification across EVERY
// Wisa'a workspace against the real local dev server (dev-public81-draft.mjs --no-build --teacher-qa --plan-qa)
// with zero external npm dependencies (Node 24+ native WebSocket + fetch).
// Asserts: 0 uncaught JS exceptions, 0 console errors, 0 HTTP 5xx, and true closed-loop persistence.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'docs/wisaa/evidence/browser-e2e-20261201-r3');
const chrome = process.env.CHROME_BIN || process.env.NAFES_CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const sleep = ms => new Promise(r => setTimeout(r, ms));
function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.pending = new Map();
    this.events = [];
    this.exceptions = [];
    this.consoleErrors = [];
    this.browserLogs = [];
    this.failedRequests = [];
    this.dialogs = [];
    this.networkUrls = [];
    this.http4xx = [];
    this.http5xx = [];
    ws.addEventListener('message', ev => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        clearTimeout(p.timer);
        if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else p.resolve(msg.result);
      } else if (msg.method) {
        if (msg.method === 'Target.attachedToTarget' && msg.params?.targetInfo?.type === 'iframe' && msg.params?.sessionId) {
          const sid = msg.params.sessionId;
          this.sendSession(sid, 'Network.enable').catch(() => {});
          this.sendSession(sid, 'Log.enable').catch(() => {});
        } else if (msg.method === 'Runtime.exceptionThrown') {
          const d = msg.params?.exceptionDetails || {};
          this.exceptions.push({text: d.text, description: d.exception?.description, url: d.url, line: d.lineNumber});
        } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
          const text = (msg.params.args || []).map(a => a.value ?? a.description ?? '').join(' ');
          this.consoleErrors.push(text);
        } else if (msg.method === 'Log.entryAdded' && msg.params?.entry?.level === 'error') {
          this.browserLogs.push({source: msg.params.entry.source, text: msg.params.entry.text, url: msg.params.entry.url, sessionId: msg.sessionId || 'root'});
        } else if (msg.method === 'Network.loadingFailed' && !msg.params?.canceled) {
          this.failedRequests.push({type: msg.params?.type, errorText: msg.params?.errorText, blockedReason: msg.params?.blockedReason, corsErrorStatus: msg.params?.corsErrorStatus, sessionId: msg.sessionId || 'root'});
        } else if (msg.method === 'Page.javascriptDialogOpening') {
          this.dialogs.push({type: msg.params?.type || '', message: msg.params?.message || '', url: msg.params?.url || ''});
          this.send('Page.handleJavaScriptDialog', {accept: false}).catch(() => {});
        } else if (msg.method === 'Network.requestWillBeSent') {
          this.networkUrls.push({url: msg.params?.request?.url || '', at: Date.now()});
          if (this.networkUrls.length > 500) this.networkUrls.shift();
        } else if (msg.method === 'Network.responseReceived') {
          const st = msg.params?.response?.status || 0;
          const u = msg.params?.response?.url || '';
          if (st >= 500) this.http5xx.push({status: st, url: u});
          else if (st >= 400) this.http4xx.push({status: st, url: u});
        }
      }
    });
  }
  send(method, params = {}, timeoutMs = 25000) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, timeoutMs);
      this.pending.set(id, {resolve, reject, timer});
      this.ws.send(JSON.stringify({id, method, params}));
    });
  }
  sendSession(sessionId, method, params = {}, timeoutMs = 15000) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, timeoutMs);
      this.pending.set(id, {resolve, reject, timer});
      this.ws.send(JSON.stringify({id, sessionId, method, params}));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true});
    if (res?.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Eval exception');
    }
    return res?.result?.value;
  }
  async goto(url) {
    await this.send('Page.navigate', {url});
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const state = await this.eval('document.readyState');
      if (state === 'complete') break;
      await sleep(100);
    }
    await sleep(300);
  }
  async waitFor(expression, label, timeoutMs = 12000) {
    const deadline = Date.now() + timeoutMs;
    let lastVal;
    while (Date.now() < deadline) {
      lastVal = await this.eval(expression);
      if (lastVal) return lastVal;
      await sleep(150);
    }
    throw new Error(`Timed out waiting for: ${label} (last=${JSON.stringify(lastVal)})`);
  }
  async click(selector) {
    const ok = await this.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el || el.disabled) return false; el.scrollIntoView({block:'center'}); el.click(); return true; })()`);
    assert.ok(ok, `Could not click ${selector}`);
  }
  async fill(selector, value) {
    const ok = await this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      el.value = ${JSON.stringify(value)};
      el.dispatchEvent(new Event('input', {bubbles: true}));
      el.dispatchEvent(new Event('change', {bubbles: true}));
      return true;
    })()`);
    assert.ok(ok, `Could not fill ${selector}`);
  }
  async pressKey({key, code, text = '', modifiers = 0, windowsVirtualKeyCode = 0}) {
    await this.send('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      key,
      code,
      modifiers,
      windowsVirtualKeyCode,
      nativeVirtualKeyCode: windowsVirtualKeyCode,
    });
    if (text) {
      await this.send('Input.dispatchKeyEvent', {type: 'char', text, unmodifiedText: text, modifiers});
    }
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key,
      code,
      modifiers,
      windowsVirtualKeyCode,
      nativeVirtualKeyCode: windowsVirtualKeyCode,
    });
  }
  close() { try { this.ws.close(); } catch {} }
}

async function openCdp(port) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const targets = await res.json();
        const page = targets.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) {
          const ws = new WebSocket(page.webSocketDebuggerUrl);
          await new Promise((resolve, reject) => {
            ws.addEventListener('open', resolve, {once: true});
            ws.addEventListener('error', reject, {once: true});
          });
          return new Cdp(ws);
        }
      }
    } catch {}
    await sleep(200);
  }
  throw new Error('Could not connect to Chrome CDP');
}

async function waitForServer(origin, getLogs) {
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(origin + '/wisaa');
      if (r.status === 200) return;
    } catch {}
    await sleep(250);
  }
  throw new Error(`Dev server did not become ready at ${origin}\n${getLogs ? getLogs() : ''}`);
}

await fs.mkdir(outDir, {recursive: true});
const externalOrigin = process.argv.slice(2).find(a => /^https?:\/\//i.test(a)) || '';
const serverPort = externalOrigin ? 0 : await getFreePort();
const cdpPort = await getFreePort();
const origin = externalOrigin ? externalOrigin.replace(/\/+$/, '') : `http://127.0.0.1:${serverPort}`;
const profileDir = path.join(root, '.sites-runtime', `wisaa-e2e-profile-${process.pid}`);
await fs.rm(profileDir, {recursive: true, force: true});
await fs.mkdir(profileDir, {recursive: true});

let serverLogs = '';
let server = null;
if (!externalOrigin) {
  server = spawn(process.execPath, [
    path.join(root, 'scripts/dev-public81-draft.mjs'),
    '--no-build',
    '--host', '127.0.0.1',
    '--port', String(serverPort),
    '--teacher-qa',
    '--plan-qa',
  ], {cwd: root, stdio: ['ignore', 'pipe', 'pipe']});
  server.stdout.on('data', d => { serverLogs += String(d); });
  server.stderr.on('data', d => { serverLogs += String(d); });
}

let browser, cdp;
const steps = [];
async function step(name, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    steps.push({name, ok: true, ms: Date.now() - t0, detail: detail ?? null});
    console.log('PASS', name);
  } catch (e) {
    steps.push({name, ok: false, ms: Date.now() - t0, error: e.message});
    console.error('FAIL', name, e);
    throw e;
  }
}

try {
  await waitForServer(origin, () => serverLogs.slice(-1500));
  browser = spawn(chrome, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${profileDir}`,
    'about:blank',
  ], {stdio: 'ignore'});
  cdp = await openCdp(cdpPort);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Network.enable');
  await cdp.send('Target.setAutoAttach', {autoAttach: true, waitForDebuggerOnStart: false, flatten: true});
  await cdp.send('Emulation.setDeviceMetricsOverride', {width: 1280, height: 960, deviceScaleFactor: 1, mobile: false});

  // 0. Guest hygiene & boundaries: zero 4xx on guest page loads, /wisaa/login guest view, friendly 404, teacher-gated /key (401)
  await step('E2E-00 guest loads have zero 4xx, /wisaa/login guest UI, friendly 404, and /key 401 gate', async () => {
    cdp.http4xx.length = 0;
    for (const gp of ['/wisaa', '/wisaa/home', '/wisaa/language-lab', '/wisaa/language-lab/rounds', '/wisaa/create', '/wisaa/initiatives', '/wisaa/review', '/wisaa/login']) {
      await cdp.goto(origin + gp);
      await sleep(300);
    }
    assert.deepEqual(cdp.http4xx, [], 'Guest page loads must produce ZERO 4xx responses, got: ' + JSON.stringify(cdp.http4xx));
    const reviewSummaryGuest = await fetch(origin + '/api/wisaa/review/summary').then(r => r.json());
    assert.equal(reviewSummaryGuest.ok, true, 'public review summary must return ok:true');
    if (!externalOrigin) {
      assert.equal(reviewSummaryGuest.humanApprovedItems, 0, 'fresh review summary must start at humanApprovedItems === 0');
    } else {
      assert.equal(Number.isInteger(reviewSummaryGuest.humanApprovedItems), true, 'review summary must report integer humanApprovedItems');
    }
    const reviewQueueGuest = await fetch(origin + '/api/wisaa/review/queue');
    assert.equal(reviewQueueGuest.status, 401, 'guest /api/wisaa/review/queue must return HTTP 401');
    const reviewExportGuest = await fetch(origin + '/api/wisaa/review/export.json');
    assert.equal(reviewExportGuest.status, 401, 'guest /api/wisaa/review/export.json must return HTTP 401');
    const audioManifestGuest = await fetch(origin + '/api/wisaa/audio/manifest').then(r => r.json());
    assert.equal(audioManifestGuest.ok, true, 'public audio manifest must return ok:true');
    const loginBtn = await cdp.waitFor('document.getElementById("wisaa-login-google")?.textContent || ""', 'guest login Google button');
    assert.ok(loginBtn.includes('Google'));
    const r404 = await fetch(origin + '/wisaa/nonexistent-parity-check');
    assert.equal(r404.status, 404, 'unknown /wisaa/* page must return HTTP 404');
    const html404 = await r404.text();
    assert.ok(html404.includes('لم نجد هذه الصفحة'), 'unknown /wisaa/* page must return friendly Arabic 404 HTML');
    const rKeyGuest = await fetch(origin + '/wisaa/model/nf-p6-math-12-1/key');
    assert.equal(rKeyGuest.status, 401, 'guest /key sheet must return HTTP 401');
    return {guest4xx: 0, status404: r404.status, keyGuestStatus: rKeyGuest.status};
  });

  // 1. Local QA teacher login via /qa-teacher.html + Hub verification
  await step('E2E-01 sign in as local QA teacher-a and verify /wisaa/home app home & smart search', async () => {
    await cdp.goto(origin + '/qa-teacher.html');
    await cdp.waitFor('document.querySelector("button[name=action][value=teacher-a]") !== null', 'teacher-a button');
    await cdp.click('button[name=action][value=teacher-a]');
    await sleep(900);
    await cdp.goto(origin + '/wisaa/home');
    const accountText = await cdp.waitFor('(() => { const t = document.getElementById("wisaa-account-bar")?.textContent || ""; return t.includes("مرحبًا") ? t : ""; })()', 'signed-in account bar');
    const searchCount = await cdp.waitFor('document.querySelectorAll("#wisaa-search-results article").length', 'hub search results');
    assert.ok(searchCount >= 1);
    return {accountText: accountText.slice(0, 80), searchCount};
  });

  // 2. Studio: parse default sample (verifying R3-01 fix: 2س+3=11 -> 4!), build 4 forms, save assessment with shareCode
  let examHref = '';
  let shareCode = '';
  await step('E2E-02 Studio parse (2س+3=11 -> 4), build 4 forms, save assigned assessment', async () => {
    await cdp.goto(origin + '/wisaa/studio');
    await cdp.waitFor('document.getElementById("wisaa-account-bar")?.textContent.includes("مرحبًا")', 'studio signed-in');
    await cdp.click('#studio-parse-btn');
    const parseText = await cdp.waitFor('(() => { const t = document.getElementById("studio-parse-out")?.textContent || ""; return t.includes("أسئلة صالحة") ? t : ""; })()', 'studio parse output');
    assert.ok(parseText.includes('المفتاح: 4'), 'R3-01 browser check: 2س+3=11 must parse answerKey=4, got: ' + parseText);
    assert.ok(parseText.includes('المفتاح: 18'), 'second question must parse answerKey=18');
    await cdp.click('#studio-build-forms-btn');
    const formsRows = await cdp.waitFor('document.querySelectorAll("#studio-forms-out tbody tr").length === 4', '4 forms table');
    assert.ok(formsRows);
    await cdp.click('#studio-save-asm-btn');
    examHref = await cdp.waitFor('document.querySelector("#studio-saved-out a[href^=\\"/wisaa/exam?code=\\"]")?.getAttribute("href") || ""', 'student exam link');
    shareCode = new URL(origin + examHref).searchParams.get('code') || '';
    assert.ok(shareCode.length >= 6, 'shareCode present');
    return {shareCode, examHref};
  });

  // 3. Student Exam (/wisaa/exam?code=...) real DOM solve & submission (also verify AI FAB hidden!)
  await step('E2E-03 Student /wisaa/exam solve & submit via share code (AI FAB hidden)', async () => {
    await cdp.goto(origin + examHref);
    const codeVal = await cdp.eval('document.getElementById("exam-code")?.value || ""');
    assert.equal(codeVal, shareCode);
    const fabDisplay = await cdp.eval('getComputedStyle(document.getElementById("wisaa-ai-fab")).display');
    assert.equal(fabDisplay, 'none', 'AI FAB must be hidden during /wisaa/exam');
    await cdp.fill('#exam-student-name', 'سالم التجريبي');
    await cdp.fill('#exam-student-ref', '3A-07');
    await cdp.click('#exam-load-btn');
    const qCount = await cdp.waitFor('document.querySelectorAll("#exam-questions .wisaa-exam-item").length', 'exam questions loaded');
    assert.equal(qCount, 2);
    const examUiCheck = await cdp.eval(`(() => ({
      hasCalc: Boolean(document.getElementById('wc-calc-toggle') || document.getElementById('wc-calc-drawer')),
      progressVisible: document.getElementById('exam-progress-wrap')?.hidden === false,
      jumpCount: document.querySelectorAll('#exam-jump-rail .wexam-jump-btn').length,
    }))()`);
    assert.equal(examUiCheck.hasCalc, false, 'Practice calculator MUST be absent on /wisaa/exam');
    assert.equal(examUiCheck.progressVisible, true, '#exam-progress-wrap must render visibly on /wisaa/exam');
    assert.equal(examUiCheck.jumpCount, 2, '#exam-jump-rail must render 2 quick-jump buttons');
    // Select one right option ("4") and one wrong option ("14") so student lands at 50% (<60% support group!)
    const picked = await cdp.eval(`(() => {
      let count = 0;
      for (const item of document.querySelectorAll('#exam-questions .wisaa-exam-item')) {
        const stem = item.textContent || '';
        const labels = [...item.querySelectorAll('label.wisaa-option')];
        const target = stem.includes('2س')
          ? labels.find(l => l.textContent.trim() === '4')
          : labels.find(l => l.textContent.trim() === '14');
        if (target) { target.querySelector('input').click(); count++; }
      }
      return count;
    })()`);
    assert.equal(picked, 2, 'must click radio options for both exam questions');
    const progAfter = await cdp.waitFor('(() => { const t = document.querySelector("#exam-progress-wrap .wexam-progress-label")?.textContent || ""; return t.includes("١٠٠") || t.includes("100") ? t : ""; })()', 'exam progress updated to 100%');
    assert.ok(progAfter.length > 0);
    await cdp.click('#exam-submit-btn');
    const resultText = await cdp.waitFor('(() => { const t = document.getElementById("exam-result")?.textContent || ""; return t.includes("تم تسليم الاختبار بنجاح") ? t : ""; })()', 'exam submit confirmation');
    assert.ok(resultText.includes('50%'), 'expected 1/2 = 50% in exam result: ' + resultText);
    return {resultText: resultText.slice(0, 140)};
  });

  // 4. Back in Studio: inspect submission & trigger Connected Intervention Plan + Word Workbook + Locked Report
  await step('E2E-04 Studio view student submission & build Connected Intervention + Word Workbook + Report', async () => {
    await cdp.goto(origin + '/wisaa/studio');
    await cdp.waitFor('document.getElementById("wisaa-account-bar")?.textContent.includes("مرحبًا")', 'studio account');
    await cdp.click('#studio-load-asm-btn');
    await cdp.waitFor('document.querySelector("#studio-saved-out button") !== null', 'saved assessments list');
    await cdp.eval(`(() => {
      const btn = [...document.querySelectorAll('#studio-saved-out button')].find(b => b.textContent.includes('عرض التسليمات'));
      if (!btn) throw new Error('Submissions button not found');
      btn.click();
    })()`);
    const subText = await cdp.waitFor('(() => { const t = document.getElementById("studio-submissions-out")?.textContent || ""; return t.includes("سالم التجريبي") ? t : ""; })()', 'student submission visible in Studio');
    assert.ok(subText.includes('50%'));
    await cdp.eval(`(() => {
      const btn = [...document.querySelectorAll('#studio-submissions-out button')].find(b => b.textContent.includes('بناء خطة علاجية'));
      if (!btn || btn.disabled) throw new Error('Connect intervention button disabled/missing');
      btn.click();
    })()`);
    const workbookHref = await cdp.waitFor('document.querySelector("#studio-intervention-out a[href*=\\"/workbook.docx\\"]")?.getAttribute("href") || ""', 'workbook docx link');
    assert.ok(workbookHref.includes('/api/wisaa/plans/'));
    return {workbookHref};
  });

  // 4b. Manual rubric grading flow in real Chrome: mixed MCQ + essay -> pending badge -> empty-score guard -> manual grade + audit trail
  await step('E2E-04b Studio + Exam manual rubric grading (empty-score guard, audit trail, connectBtn unlock)', async () => {
    const mixedJson = JSON.stringify([
      {id: 'e2e_mcq', type: 'mcq', stem: 'ناتج 4 × 3؟', points: 2, options: [{id: 'a', text: '12'}, {id: 'b', text: '10'}], answerKey: 'a'},
      {id: 'e2e_essay', type: 'essay', stem: 'اشرح فكرة الكسور المتكافئة باختصار.', points: 4, rubric: [{criterion: 'وضوح الفكرة', max: 4}]},
    ]);
    await cdp.fill('#studio-topic', 'اختبار مقالي للتصحيح اليدوي');
    await cdp.fill('#studio-paste-in', mixedJson);
    await cdp.click('#studio-parse-btn');
    await cdp.waitFor('document.getElementById("studio-parse-out")?.textContent.includes("أسئلة صالحة للمراجعة: 2")', 'mixed parse');
    await cdp.click('#studio-save-asm-btn');
    const essayExamHref = await cdp.waitFor(`(() => {
      const box = document.getElementById("studio-saved-out");
      if (!box || !box.textContent.includes("حُفظ الاختبار")) return "";
      const a = box.querySelector('a[href^="/wisaa/exam?code="]');
      const href = a ? a.getAttribute("href") : "";
      return href && href !== ${JSON.stringify(examHref)} ? href : "";
    })()`, 'mixed exam link');
    // Student solves MCQ + writes essay on /wisaa/exam
    await cdp.goto(origin + essayExamHref);
    await cdp.fill('#exam-student-name', 'نورة المقالية');
    await cdp.click('#exam-load-btn');
    await cdp.waitFor('document.querySelectorAll("#exam-questions .wisaa-exam-item").length === 2', 'mixed exam loaded');
    await cdp.eval(`(() => {
      const opt = [...document.querySelectorAll('#exam-questions label.wisaa-option')].find(l => l.textContent.trim() === '12');
      if (opt) opt.querySelector('input').click();
      const ta = document.querySelector('#exam-questions textarea');
      if (ta) { ta.value = 'الكسور المتكافئة تمثل القيمة نفسها مثل 1/2 و 2/4.'; ta.dispatchEvent(new Event('input', {bubbles: true})); }
    })()`);
    await cdp.click('#exam-submit-btn');
    const pendingRes = await cdp.waitFor('(() => { const t = document.getElementById("exam-result")?.textContent || ""; return t.includes("بانتظار التصحيح اليدوي") ? t : ""; })()', 'pending manual exam result');
    assert.ok(pendingRes.includes('4 درجة'));
    // Teacher inspects submission in Studio
    await cdp.goto(origin + '/wisaa/studio');
    await cdp.waitFor('document.getElementById("wisaa-account-bar")?.textContent.includes("مرحبًا")', 'studio back');
    await cdp.click('#studio-load-asm-btn');
    await cdp.waitFor('document.getElementById("studio-saved-out")?.textContent.includes("اختبار مقالي للتصحيح اليدوي")', 'mixed asm in list');
    await cdp.eval(`(() => {
      const card = [...document.querySelectorAll('#studio-saved-out .wisaa-subcard')].find(c => c.textContent.includes('اختبار مقالي للتصحيح اليدوي'));
      card.querySelector('button').click();
    })()`);
    await cdp.waitFor('document.getElementById("studio-submissions-out")?.textContent.includes("نورة المقالية")', 'essay submission rendered');
    // Connect button must be disabled while gradedSubmissionsCount === 0
    const connectDisabledBefore = await cdp.eval(`(() => {
      const b = [...document.querySelectorAll('#studio-submissions-out button')].find(x => x.textContent.includes('بناء خطة علاجية'));
      return Boolean(b && b.disabled);
    })()`);
    assert.equal(connectDisabledBefore, true, 'connectBtn must be disabled while 0 submissions are fully graded');
    // Clicking manual grade with empty score must show client alert and NOT submit 0
    await cdp.eval(`(() => {
      const btn = [...document.querySelectorAll('#studio-submissions-out button')].find(x => x.textContent.includes('اعتماد الدرجة اليدوية'));
      const box = btn.closest('.wisaa-subcard');
      const reason = box.querySelector('input[type=text]');
      reason.value = 'سبب تجريبي بدون درجة';
      reason.dispatchEvent(new Event('input', {bubbles: true}));
      btn.click();
    })()`);
    const emptyGuardText = await cdp.waitFor('(() => { const t = document.getElementById("studio-submissions-out")?.textContent || ""; return t.includes("أدخل الدرجة الرقمية أولًا") ? t : ""; })()', 'empty score guard alert');
    assert.ok(emptyGuardText.includes('أدخل الدرجة الرقمية'));
    // Now enter real score (3) + reason and submit
    await cdp.eval(`(() => {
      const btn = [...document.querySelectorAll('#studio-submissions-out button')].find(x => x.textContent.includes('اعتماد الدرجة اليدوية'));
      const box = btn.closest('.wisaa-subcard');
      const sc = box.querySelector('input[type=number]');
      sc.value = '3';
      sc.dispatchEvent(new Event('input', {bubbles: true}));
      const rs = box.querySelector('input[type=text]');
      rs.value = 'توضيح الفكرة بمثال صحيح';
      rs.dispatchEvent(new Event('input', {bubbles: true}));
      btn.click();
    })()`);
    const gradedText = await cdp.waitFor('(() => { const t = document.getElementById("studio-submissions-out")?.textContent || ""; return t.includes("سجل التدقيق اليدوي") && t.includes("5 / 6") ? t : ""; })()', 'manual rubric graded + audit trail');
    const connectDisabledAfter = await cdp.eval(`(() => {
      const b = [...document.querySelectorAll('#studio-submissions-out button')].find(x => x.textContent.includes('بناء خطة علاجية'));
      return Boolean(b && b.disabled);
    })()`);
    assert.equal(connectDisabledAfter, false, 'connectBtn must unlock after manual grading completes');
    return {graded: gradedText.includes('5 / 6'), unlocked: !connectDisabledAfter};
  });

  // 4c. Analytics saved remedial plans & independent pre/post remeasurement UI (R27 + UI-01 + UI-04)
  await step('E2E-04c /wisaa/analytics saved remedial plans, short-note guard & remeasurement UI', async () => {
    await cdp.goto(origin + '/wisaa/analytics');
    await cdp.waitFor('document.getElementById("wisaa-account-bar")?.textContent.includes("مرحبًا")', 'analytics signed-in');
    await cdp.click('#plans-refresh-btn');
    const plansText = await cdp.waitFor('(() => { const t = document.getElementById("plans-list-out")?.textContent || ""; return t.includes("إعادة قياس بعدي مستقل") && t.includes("كراسة الطالب") ? t : ""; })()', 'saved remedial plans UI rendered');
    // Verify UI-04 guard: entering a 2-char execution note shows an explicit warning instead of silently dropping it
    await cdp.eval(`(() => {
      const card = document.querySelector('#plans-list-out .wisaa-subcard');
      const det = card.querySelector('details');
      det.open = true;
      const inputs = det.querySelectorAll('input');
      const noteInp = inputs[inputs.length - 1];
      noteInp.value = 'تم';
      noteInp.dispatchEvent(new Event('input', {bubbles: true}));
      det.querySelector('button').click();
    })()`);
    const shortWarn = await cdp.waitFor('(() => { const t = document.getElementById("plans-list-out")?.textContent || ""; return t.includes("3 أحرف على الأقل") ? t : ""; })()', 'UI-04 short note warning');
    assert.ok(shortWarn.includes('3 أحرف على الأقل'));
    // Now enter a valid note + owner and verify PATCH succeeds and updates status to قيد التنفيذ
    await cdp.eval(`(() => {
      const card = document.querySelector('#plans-list-out .wisaa-subcard');
      const det = card.querySelector('details');
      const inputs = det.querySelectorAll('input');
      inputs[0].value = 'المعلم خالد';
      inputs[0].dispatchEvent(new Event('input', {bubbles: true}));
      inputs[inputs.length - 1].value = 'حصة دعم صباحية مع بطاقة خروج';
      inputs[inputs.length - 1].dispatchEvent(new Event('input', {bubbles: true}));
      det.querySelector('button').click();
    })()`);
    const updatedPlans = await cdp.waitFor('(() => { const t = document.getElementById("plans-list-out")?.textContent || ""; return t.includes("المعلم خالد") && t.includes("شواهد التنفيذ: 1") ? t : ""; })()', 'saved plan execution updated');
    assert.ok(updatedPlans.includes('قيد التنفيذ'));
    return {plansLoaded: plansText.includes('إعادة قياس بعدي مستقل'), shortNoteGuarded: true, executionLogged: true};
  });

  // 5. Learn page: interactive practice + 6-stage Writing Coach + 3-tier Differentiation (verifying R3-06 fixes!)
  await step('E2E-05 /wisaa/learn interactive item + 6-stage Writing Coach + 3-tier Differentiation', async () => {
    await cdp.goto(origin + '/wisaa/learn');
    await cdp.click('#learn-start-btn');
    await cdp.waitFor('document.querySelector("#learn-question .wisaa-question-stem") !== null', 'first learn question');
    // Answer item (radio or text) and submit
    await cdp.eval(`(() => {
      const rad = document.querySelector('#learn-question input[type=radio], #learn-question input[type=checkbox]');
      if (rad) rad.click();
      else {
        const inp = document.querySelector('#learn-question input.wisaa-input');
        if (inp) { inp.value = '8'; inp.dispatchEvent(new Event('input', {bubbles: true})); }
      }
    })()`);
    await cdp.click('#learn-submit-btn');
    const fb = await cdp.waitFor('(() => { const t = document.getElementById("learn-feedback")?.textContent || ""; return t.trim().length > 3 ? t : ""; })()', 'learn feedback');
    const learnSubmitReenabled = await cdp.eval('document.getElementById("learn-submit-btn").disabled === false && document.getElementById("learn-submit-btn").getAttribute("aria-busy") === "false"');
    assert.equal(learnSubmitReenabled, true, 'UI-01: #learn-submit-btn must re-enable after async click');
    // Writing coach check (must have Arabic criteria names & feedback — ZERO "undefined"!)
    await cdp.click('#learn-writing-check-btn');
    const wcText = await cdp.waitFor('(() => { const t = document.getElementById("learn-writing-output")?.textContent || ""; return t.includes("•") || t.includes("✓") ? t : ""; })()', 'writing coach feedback');
    assert.ok(!wcText.includes('undefined'), 'Writing Coach must not render undefined: ' + wcText);
    // Save draft to D1 & list saved drafts (verifying R3-06 double-wrap fix & UI-01 button re-enable!)
    await cdp.click('#learn-writing-save-btn');
    await cdp.waitFor('document.getElementById("learn-writing-output")?.textContent.includes("حُفظت المسودة")', 'writing draft saved');
    const writeSaveReenabled = await cdp.eval('document.getElementById("learn-writing-save-btn").disabled === false');
    assert.equal(writeSaveReenabled, true, 'UI-01: #learn-writing-save-btn must re-enable after async save');
    await cdp.click('#learn-writing-list-btn');
    const draftCount = await cdp.waitFor('document.querySelectorAll("#learn-writing-output li button").length', 'saved writing drafts list');
    assert.ok(draftCount >= 1);
    // 3-tier Differentiation (verifying R3-06 disclaimerAr & steps!)
    await cdp.eval('document.querySelector("details.wisaa-details").open = true');
    await cdp.click('#diff-build-btn');
    const diffInfo = await cdp.waitFor('(() => { const el = document.getElementById("diff-out"); const cards = el?.querySelectorAll(".wisaa-diff-grid .wisaa-subcard").length || 0; return cards === 3 ? {cards, text: el.textContent} : null; })()', '3-tier differentiation cards');
    assert.ok(diffInfo.text.includes('مسودات تمايز') || diffInfo.text.includes('الهدف المشترك'));
    assert.ok(!diffInfo.text.includes('undefined'));
    return {feedback: fb.slice(0, 60), draftCount, diffCards: diffInfo.cards};
  });

  // 6. Language Lab: start curriculum round, verify LTR English alphabet grid, interactive hero flashcard, select answers, submit & verify progress update
  await step('E2E-06 /wisaa/language-lab LTR alphabet grid + hero flashcard + interactive curriculum round', async () => {
    await cdp.goto(origin + '/wisaa/language-lab');
    const alphaDir = await cdp.eval('getComputedStyle(document.querySelector(".wisaa-letters-grid")).direction');
    assert.equal(alphaDir, 'ltr', 'English alphabet grid must flow LTR');
    await cdp.click('#lab-fc-next');
    const fcAfter = await cdp.waitFor('(() => { const g = document.getElementById("lab-fc-glyph")?.textContent || ""; return g === "Bb" ? g : ""; })()', 'hero flashcard advanced to Bb');
    assert.equal(fcAfter, 'Bb');
    await cdp.click('#lab-start-round-btn');
    const qCount = await cdp.waitFor('document.querySelectorAll("#lab-round-panel fieldset").length', 'language round questions');
    assert.ok(qCount >= 2);
    await cdp.eval(`(() => {
      for (const fs of document.querySelectorAll('#lab-round-panel fieldset')) {
        const r = fs.querySelector('input[type=radio]');
        if (r) r.click();
      }
      const btn = [...document.querySelectorAll('#lab-round-panel button')].find(b => b.textContent.includes('اعتماد إجابات الجولة'));
      btn.click();
    })()`);
    const roundRes = await cdp.waitFor('(() => { const t = document.getElementById("lab-round-panel")?.textContent || ""; return t.includes("النتيجة:") ? t : ""; })()', 'language round result');
    const progText = await cdp.waitFor('(() => { const t = document.getElementById("lab-progress-bar")?.textContent || ""; return t.includes("مكتمل:") ? t : ""; })()', 'language progress bar updated');
    return {roundRes: roundRes.slice(0, 80), progText: progText.slice(0, 80)};
  });

  // 7. Teacher Tools & Community Library: save performance evidence + create library item
  await step('E2E-07 /wisaa/teacher-tools save QR performance evidence & community library item', async () => {
    await cdp.goto(origin + '/wisaa/teacher-tools');
    await cdp.waitFor('document.getElementById("wisaa-account-bar")?.textContent.includes("مرحبًا")', 'tools signed-in');
    await cdp.fill('#tr-qr', 'https://example.edu.sa/evidence/e2e-1');
    await cdp.click('#tr-save-btn');
    const recText = await cdp.waitFor('(() => { const b = document.getElementById("tr-save-btn"); const t = document.getElementById("tr-out")?.textContent || ""; return b && !b.disabled && t.includes("شاهد أداء وظيفي") ? t : ""; })()', 'localized performance evidence listed');
    const hasDataRecordType = await cdp.eval('document.querySelector("#tr-out li[data-record-type=\\"performance_evidence\\"]") !== null');
    assert.equal(hasDataRecordType, true, '#tr-out <li> must preserve data-record-type="performance_evidence"');
    assert.equal(await cdp.eval('document.getElementById("tr-save-btn").disabled === false'), true, 'UI-01: #tr-save-btn must re-enable');
    await cdp.click('#lib-create-btn');
    const libText = await cdp.waitFor('(() => { const b = document.getElementById("lib-create-btn"); const t = document.getElementById("lib-out")?.textContent || ""; return b && !b.disabled && t.includes("حقيبة أنشطة المعادلات الخطية") ? t : ""; })()', 'library item listed');
    assert.equal(await cdp.eval('document.getElementById("lib-create-btn").disabled === false'), true, 'UI-01: #lib-create-btn must re-enable');
    await cdp.click('#school-lifecycle-load-btn');
    const lcText = await cdp.waitFor('(() => { const t = document.getElementById("school-lifecycle-out")?.textContent || ""; return t.trim().length > 5 ? t : ""; })()', 'school lifecycle panel response');
    assert.ok(!lcText.includes('[object'), 'UI-06: lifecycle click handler must not pass MouseEvent as notice');
    return {recFound: recText.includes('شاهد أداء وظيفي'), hasDataRecordType, libFound: libText.includes('حقيبة أنشطة المعادلات الخطية'), lifecyclePanelOk: lcText.length > 5};
  });

  // 8. Reports: create draft report & verify provenance table opens
  await step('E2E-08 /wisaa/reports create report draft & verify provenance table', async () => {
    await cdp.goto(origin + '/wisaa/reports');
    await cdp.waitFor('document.getElementById("wisaa-account-bar")?.textContent.includes("مرحبًا")', 'reports signed-in');
    await cdp.fill('#rep-facts', 'نُفذت مبادرة القراءة الصباحية بحضور 28 طالبًا مع توثيق بطاقات المتابعة.');
    await cdp.click('#rep-save-btn');
    const det = await cdp.waitFor('(() => { const t = document.getElementById("rep-detail")?.textContent || ""; return t.includes("هوية المستند") && t.includes("حالة الاعتماد") ? t : ""; })()', 'report detail provenance');
    assert.equal(await cdp.eval('document.getElementById("rep-save-btn").disabled === false'), true, 'UI-01: #rep-save-btn must re-enable');
    // Entry mode 4 (pasted form structure parse) + save draft with sections
    await cdp.eval('document.getElementById("rep-upload-box").open = true');
    await cdp.fill('#rep-upload-text', 'نموذج متابعة زيارة صفية\n1. أهداف الزيارة:\nمراجعة التفاعل الصفي\n2. التوصيات:\nتوسيع بطاقات الخروج');
    await cdp.click('#rep-parse-upload-btn');
    await cdp.waitFor('document.getElementById("rep-upload-out")?.textContent.includes("أقسام")', 'uploaded report structure parsed');
    assert.equal(await cdp.eval('document.getElementById("rep-parse-upload-btn").disabled === false'), true, 'UI-01: #rep-parse-upload-btn must re-enable');
    return {hasProvenance: det.includes('هوية المستند'), uploadParsed: true};
  });

  // 8b. Family Portal (/wisaa/family): issue pairing code -> claim as guardian -> verify child-only digest
  await step('E2E-08b /wisaa/family teacher pairing code -> guardian claim -> child-only digest & prefs', async () => {
    await cdp.goto(origin + '/wisaa/family');
    await cdp.waitFor('document.getElementById("wisaa-account-bar")?.textContent.includes("مرحبًا")', 'family signed-in');
    await cdp.fill('#fam-student-name', 'سالم التجريبي');
    await cdp.fill('#fam-student-ref', '3A-07');
    await cdp.click('#fam-confirm-rel');
    await cdp.click('#fam-create-link-btn');
    const codeText = await cdp.waitFor('(() => { const m = /FAM-[A-Z0-9]{8}/.exec(document.getElementById("fam-teacher-out")?.textContent || ""); return m ? m[0] : ""; })()', 'family pairing code issued');
    assert.equal(await cdp.eval('document.getElementById("fam-create-link-btn").disabled === false'), true, 'UI-01: #fam-create-link-btn must re-enable');
    await cdp.fill('#fam-code', codeText);
    await cdp.click('#fam-claim-btn');
    const digestText = await cdp.waitFor('(() => { const t = document.getElementById("fam-digest-out")?.textContent || ""; return t.includes("موجز الطالب: سالم") ? t : ""; })()', 'guardian digest visible');
    assert.equal(await cdp.eval('document.getElementById("fam-claim-btn").disabled === false'), true, 'UI-01: #fam-claim-btn must re-enable');
    assert.ok(digestText.includes('خطوة منزلية مقترحة'));
    return {codeText, digestOk: digestText.includes('سالم')};
  });

  // 9. Live Host: create live classroom session, start it & verify joinCode + displayCode + SVG QR + camera card scan panel visible
  let liveJoinCode = '';
  let liveDisplayCode = '';
  await step('E2E-09 /wisaa/live/host create & start live session with joinCode, displayCode, SVG QR & camera card scan UI', async () => {
    await cdp.goto(origin + '/wisaa/live/host');
    await cdp.waitFor('document.getElementById("wisaa-account-bar")?.textContent.includes("مرحبًا")', 'live-host signed-in');
    await cdp.click('#live-create-btn');
    const codes = await cdp.waitFor('(() => { const cs = [...document.querySelectorAll("#live-host-panel .wisaa-code")].map(e => e.textContent.trim()); return cs.length >= 2 ? cs : null; })()', 'live session codes');
    assert.equal(await cdp.eval('document.getElementById("live-create-btn").disabled === false'), true, 'UI-01: #live-create-btn must re-enable');
    const qrCount = await cdp.waitFor('document.querySelectorAll("#live-host-panel .wlive-qr-box svg").length >= 2', 'host SVG QR codes rendered');
    assert.equal(qrCount, true, 'live host must render inline SVG QR codes for students & smartboard');
    await cdp.eval(`(() => { const b = [...document.querySelectorAll('#live-host-panel button')].find(x => x.textContent.trim() === 'ابدأ'); if (b) b.click(); })()`);
    const cardScanVisible = await cdp.waitFor('document.getElementById("live-card-scan-panel")?.hidden === false', 'camera card scan panel unlocked when session is live');
    liveJoinCode = codes[0];
    liveDisplayCode = codes[1];
    return {joinCode: codes[0], displayCode: codes[1], cardScanVisible, qrCount};
  });

  // 9b. Public Marketing Landing (/wisaa) & Pro (/wisaa/pro) real entitlements
  await step('E2E-09b /wisaa landing & /wisaa/pro real facts and live plan-status (no invented prices)', async () => {
    await cdp.goto(origin + '/wisaa');
    const landingStats = await cdp.waitFor('document.querySelector(".ws-stats")?.textContent || ""', 'landing stats strip');
    assert.ok(landingStats.includes('٢٥') || landingStats.includes('25'), 'must show 25 real question types');
    const landingNums = (landingStats.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).match(/\d+/g) || []).map(Number);
    assert.ok(landingNums.some(n => n >= 326), `must show real catalog models count (>=326); got ${JSON.stringify(landingNums)}`);
    await cdp.goto(origin + '/wisaa/pro');
    const entText = await cdp.waitFor('(() => { const el = document.getElementById("sp-entitlement-box"); return el && !el.hidden && el.textContent.trim().length > 10 ? el.textContent.trim() : ""; })()', 'pro live plan status box');
    const proBody = await cdp.eval('document.body.textContent || ""');
    assert.ok(proBody.includes('بوابة الدفع الإلكتروني غير مفعّلة'), 'must clearly state payment gateway is not enabled');
    assert.ok(!proBody.includes('ريال / شهر'), 'must not display fabricated SAR monthly pricing');
    return {landingOk: true, entText: entText.slice(0, 80)};
  });

  // 9c. Catalog Browse + Model + Interactive Quiz Player (server-side check, zero key leak)
  await step('E2E-09c /wisaa/browse -> /wisaa/model/<id>/play checks answer via server with zero key leak', async () => {
    const rawModel = await fetch(origin + '/api/wisaa/catalog/model/nf-p6-math-12-1').then(r => r.json());
    const modelItems = rawModel?.model?.items;
    assert.ok(Array.isArray(modelItems) && modelItems.length >= 1, 'catalog model items present');
    for (const it of modelItems) {
      assert.equal(Object.prototype.hasOwnProperty.call(it, 'c'), false, 'public catalog model API must never expose answer key c');
    }
    await cdp.goto(origin + '/wisaa/browse');
    await cdp.waitFor('document.querySelectorAll("a[href^=\\"/wisaa/browse/\\"]").length >= 3', 'browse stage links');
    await cdp.goto(origin + '/wisaa/model/nf-p6-math-12-1/play');
    await cdp.waitFor('document.querySelectorAll("#wc-play .wc-opt").length >= 2', 'quiz player options loaded');
    await cdp.click('#wc-play .wc-opt');
    await cdp.click('#wc-pmain');
    const fbText = await cdp.waitFor('(() => { const el = document.querySelector("#wc-play .wc-feedback"); return el ? el.textContent.trim() : ""; })()', 'server-verified answer feedback');
    assert.ok(fbText.includes('إجابة صحيحة') || fbText.includes('إجابة غير صحيحة'), 'expected server verification feedback');
    return {items: modelItems.length, feedback: fbText.slice(0, 60)};
  });

  // 9d. Guided Create Wizard (/wisaa/create): 3-phase flow + A4 live preview + non-official header governance
  await step('E2E-09d /wisaa/create 3-phase wizard -> parse -> Phase 3 A4 preview (no hardcoded Ministry header)', async () => {
    await cdp.goto(origin + '/wisaa/create');
    await cdp.waitFor('document.querySelector("#cw-app")?.getAttribute("data-ready") === "1"', 'create wizard hydrated');
    await cdp.eval(`(() => {
      const btn = [...document.querySelectorAll('#cw-stage button')].find(b => b.textContent.includes('أسئلة من نص أو صورة'));
      if (!btn) throw new Error('text kind option not found');
      btn.click();
    })()`);
    await cdp.click('#cw-next');
    await cdp.waitFor('document.getElementById("cw-source") !== null', 'source step rendered');
    await cdp.fill('#cw-source', 'الكسور المتكافئة تمثل نفس القيمة العددية مثل نصف وربعين.');
    await cdp.click('#cw-next');
    await cdp.waitFor('document.querySelector(".cw-preset") !== null', 'types step rendered');
    await cdp.click('.cw-preset');
    await cdp.click('#cw-next');
    await cdp.waitFor('document.getElementById("cw-own") !== null', 'final step rendered');
    await cdp.click('#cw-own');
    await cdp.waitFor('document.getElementById("cw-raw") !== null', 'phase 2 raw textarea');
    await cdp.fill('#cw-raw', '1. ما ناتج 5 + 7؟\nأ) 10\nب) 12\nج) 14\nد) 15\nالإجابة: ب\nالشرح: 5 + 7 = 12.');
    await cdp.click('#cw-parse');
    await cdp.waitFor('document.querySelector("#cw-results .cp-paper") !== null', 'phase 2 parsed paper preview');
    await cdp.click('#cw-next');
    const paperText = await cdp.waitFor('(() => { const p = document.querySelector("#cw-stage .cp-paper"); return p ? p.textContent : ""; })()', 'phase 3 live print preview');
    assert.ok(paperText.includes('ما ناتج'), 'phase 3 preview shows parsed question');
    // Toggle full header if available and ensure zero hardcoded Ministry header
    await cdp.eval(`(() => {
      const fullBtn = [...document.querySelectorAll('#cw-stage button')].find(b => b.textContent.trim() === 'كاملة');
      if (fullBtn) fullBtn.click();
    })()`);
    await sleep(200);
    const fullHeaderText = await cdp.eval('document.querySelector("#cw-stage .cp-paper")?.textContent || ""');
    assert.equal(fullHeaderText.includes('وزارة التعليم'), false, 'Phase 3 full A4 header must not fabricate Ministry of Education header');
    return {parsedInPhase3: true, nonOfficialHeader: true};
  });

  // 9e. Word Lab sub-pages (/alphabet, /sounds, /words, /rounds)
  await step('E2E-09e /wisaa/language-lab sub-pages (26 letters, 44 phonemes, 1,728 words / 35 levels, rounds)', async () => {
    await cdp.goto(origin + '/wisaa/language-lab/alphabet');
    const letterCount = await cdp.waitFor('document.querySelectorAll(".wl-lcard").length', '26 alphabet cards');
    assert.equal(letterCount, 26);
    await cdp.goto(origin + '/wisaa/language-lab/sounds');
    const soundCount = await cdp.waitFor('document.querySelectorAll(".wl-scard").length', '44 phoneme cards');
    assert.equal(soundCount, 44);
    await cdp.goto(origin + '/wisaa/language-lab/words');
    const wordLevels = await cdp.waitFor('document.querySelectorAll("[data-wl-mount=\\"levels\\"] button").length', 'word levels hydrated');
    assert.ok(wordLevels >= 34, 'expected >= 34 word levels for 1,728 words, got ' + wordLevels);
    return {letterCount, soundCount, wordLevels};
  });

  // 9f. Parity round-2 features: signed-in /wisaa/login, teacher /key PDF sheet, named student copies, unit kind filter, report API, 3-way theme, Word Lab sound modal
  await step('E2E-09f parity r2: /wisaa/login signed-in, /key sheet, named copies, kind filter, report API, 3-way theme & sound modal', async () => {
    await cdp.goto(origin + '/wisaa/login');
    const signedName = await cdp.waitFor('document.getElementById("wisaa-login-name")?.textContent || ""', 'signed-in teacher name on /wisaa/login');
    assert.ok(signedName.includes('مرحبًا'));
    assert.ok(await cdp.eval('document.getElementById("wisaa-logout") !== null'), 'logout button present on /wisaa/login');
    // 3-way theme cycle: default auto -> dark -> light -> auto
    const cycle = await cdp.eval(`(() => {
      localStorage.removeItem('wisaa_theme');
      window.WisaaTheme?.set('auto');
      const m0 = document.documentElement.getAttribute('data-theme-mode');
      document.getElementById('wisaa-theme-toggle')?.click();
      const m1 = document.documentElement.getAttribute('data-theme-mode');
      document.getElementById('wisaa-theme-toggle')?.click();
      const m2 = document.documentElement.getAttribute('data-theme-mode');
      document.getElementById('wisaa-theme-toggle')?.click();
      const m3 = document.documentElement.getAttribute('data-theme-mode');
      return [m0, m1, m2, m3];
    })()`);
    assert.deepEqual(cycle, ['auto', 'dark', 'light', 'auto'], '3-way theme must cycle auto -> dark -> light -> auto');
    // Teacher /key PDF page (authenticated via browser context)
    const keyStatus = await cdp.eval(`(async () => { const r = await fetch('/wisaa/model/nf-p6-math-12-1/key', {credentials: 'same-origin'}); const t = await r.text(); return {status: r.status, hasKey: t.includes('مفتاح الإجابة')}; })()`);
    assert.equal(keyStatus.status, 200);
    assert.equal(keyStatus.hasKey, true);
    // Named student copies on /sheet
    const namedHtml = await fetch(origin + '/wisaa/model/nf-p6-math-12-1/sheet?noprint=1&names=' + encodeURIComponent('أحمد العتيبي\nسارة الشمري')).then(r => r.text());
    assert.ok(namedHtml.includes('أحمد العتيبي') && namedHtml.includes('سارة الشمري'), 'named copies must prefill each student name');
    // Unit page kind filter (#wc-f-kind)
    await cdp.goto(origin + '/wisaa/browse/grade/p6/math?u=all');
    const hasKindFilter = await cdp.waitFor('document.getElementById("wc-f-kind") !== null', 'unit kind filter');
    assert.equal(hasKindFilter, true);
    // Report API (PII rejected + clean report accepted)
    const repPii = await cdp.eval(`(async () => { const r = await fetch('/api/wisaa/catalog/report', {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({modelId: 'nf-p6-math-12-1', itemNo: 1, text: 'خطأ في السؤال تواصل على test@example.com'})}); return r.status; })()`);
    assert.equal(repPii, 400, 'catalog report must reject PII email');
    const repOk = await cdp.eval(`(async () => { const r = await fetch('/api/wisaa/catalog/report', {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({modelId: 'nf-p6-math-12-1', itemNo: 1, text: 'يوجد خطأ مطبعي في خيار السؤال الأول للتحقق.'})}); return r.status; })()`);
    assert.ok(repOk === 200 || repOk === 201, 'clean catalog report must succeed, got ' + repOk);
    // Word Lab sound modal: slow example + practice pair launches filtered quiz
    await cdp.goto(origin + '/wisaa/language-lab/sounds');
    await cdp.waitFor('document.querySelectorAll(".wl-scard").length === 44', 'sounds cards');
    await cdp.eval(`document.querySelector('.wl-scard[data-wl-sound="i-short"], .wl-scard')?.click()`);
    const slowBtn = await cdp.waitFor('document.querySelector("[data-wl-slow-example]") !== null', 'sound modal slow button');
    assert.equal(slowBtn, true);
    const pairBtn = await cdp.eval('document.querySelector("[data-wl-practice-pair]") !== null');
    if (pairBtn) {
      await cdp.click('[data-wl-practice-pair]');
      const quizTitle = await cdp.waitFor('document.querySelector("[data-wl-mount=\\"quiz\\"] strong")?.textContent || ""', 'filtered minimal-pair quiz');
      assert.ok(quizTitle.includes('تدريب الفرق'), 'expected filtered minimal-pair quiz title, got: ' + quizTitle);
    }
    return {signedName: signedName.slice(0, 40), cycle, keyStatus: keyStatus.status, repPii, repOk, pairBtn};
  });

  // 9g. Flagship Expansion: Blueprint, Smart Builder (key isolation + DOCX), 12-Grade / Masarat / Finals / Central / Qiyas hubs, Timed Exam Simulation + Flag + Skill Mastery + Retry-Mistakes
  await step('E2E-09g blueprint, smart builder, 12-grade/Masarat/Finals/Central/Qiyas hubs & timed exam simulation', async () => {
    // 1. Blueprint (/wisaa/blueprint)
    await cdp.goto(origin + '/wisaa/blueprint');
    const bpRows = await cdp.waitFor('document.querySelectorAll("#bp-pv-tbody tr").length', 'blueprint table rows');
    assert.ok(bpRows >= 4, 'blueprint default rows rendered');
    await cdp.fill('#bp-total-q', '24');
    await sleep(150);
    const bpHref = await cdp.eval('document.getElementById("bp-to-builder-link")?.getAttribute("href") || ""');
    assert.ok(bpHref.includes('total=24'), 'blueprint handoff link must reflect total=24, got: ' + bpHref);
    const bpDocx = await fetch(origin + '/api/wisaa/blueprint/export.docx', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Origin: origin},
      body: JSON.stringify({
        title: 'جدول مواصفات رياضيات ثالث متوسط',
        stage: 'middle',
        gradeId: 'm3',
        subject: 'math',
        examType: 'final',
        totalQuestions: 24,
        totalMarks: 24,
        bloom: {remember: 30, understand: 30, apply: 25, analyze: 15},
        units: [{title: 'الوحدة 1', periods: 6}, {title: 'الوحدة 2', periods: 8}, {title: 'الوحدة 3', periods: 6}],
      }),
    });
    assert.equal(bpDocx.status, 200, 'blueprint export.docx must return 200');
    const bpBytes = new Uint8Array(await bpDocx.arrayBuffer());
    assert.equal(bpBytes[0], 0x50, 'blueprint docx ZIP P');
    assert.equal(bpBytes[1], 0x4b, 'blueprint docx ZIP K');

    // 2. Smart Bank Builder (/wisaa/builder) + strict key isolation + sameOrigin guard
    const crossOriginAsm = await fetch(origin + '/api/wisaa/builder/assemble', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Origin: 'https://evil.example'},
      body: JSON.stringify({gradeId: 'm3', subject: 'math', count: 10, forms: 1}),
    });
    assert.equal(crossOriginAsm.status, 403, 'builder assemble must reject cross-origin with 403');
    await cdp.goto(origin + '/wisaa/builder');
    await cdp.waitFor('document.querySelectorAll("#bld-units-list input[type=checkbox]").length >= 1', 'builder units loaded');
    await cdp.click('#bld-assemble-btn');
    const bldCount = await cdp.waitFor('document.querySelectorAll("#bld-questions-host .bld-q-card").length', 'assembled question cards');
    assert.ok(bldCount >= 5, 'assembled questions rendered, got ' + bldCount);
    // API-level key isolation & guest 401 gate on key.docx
    const asmData = await fetch(origin + '/api/wisaa/builder/assemble', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Origin: origin},
      body: JSON.stringify({gradeId: 'm3', subject: 'math', count: 10, forms: 2}),
    }).then(r => r.json());
    assert.equal(asmData.ok, true);
    assert.ok(asmData.items.length >= 5);
    for (const it of asmData.items) {
      assert.equal(Object.prototype.hasOwnProperty.call(it, 'c'), false, 'builder assemble must never leak key c');
      assert.equal(Object.prototype.hasOwnProperty.call(it, 'answerKey'), false, 'builder assemble must never leak answerKey');
      assert.equal(Object.prototype.hasOwnProperty.call(it, 'correctIndex'), false, 'builder assemble must never leak correctIndex');
      assert.equal(Object.prototype.hasOwnProperty.call(it, 'e'), false, 'builder assemble must never leak explanation e');
    }
    const guestKeyRes = await fetch(origin + '/api/wisaa/builder/key.docx', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Origin: origin},
      body: JSON.stringify({itemIds: asmData.selectedIds, forms: 2, seed: asmData.seed}),
    });
    assert.equal(guestKeyRes.status, 401, 'builder key.docx must reject guest with 401');
    const teacherKeyRes = await cdp.eval(`(async () => {
      const r = await fetch('/api/wisaa/builder/key.docx', {
        method: 'POST', credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({itemIds: ${JSON.stringify(asmData.selectedIds)}, forms: 2, seed: ${Number(asmData.seed) || 1}})
      });
      const buf = new Uint8Array(await r.arrayBuffer());
      return {status: r.status, pk: buf[0] === 0x50 && buf[1] === 0x4b};
    })()`);
    assert.equal(teacherKeyRes.status, 200, 'signed-in teacher builder key.docx must return 200');
    assert.equal(teacherKeyRes.pk, true, 'builder key.docx must be valid ZIP/DOCX');

    // 3. New 12-grade / Masarat / Finals / Central / Qiyas routes
    for (const route of ['/wisaa/category/finals', '/wisaa/category/central', '/wisaa/category/qiyas/qudrat', '/wisaa/browse/secondary', '/wisaa/browse/grade/s1/physics']) {
      await cdp.goto(origin + route);
      const count = await cdp.waitFor('document.querySelectorAll(".wc-mcard, .wisaa-list-card, .wc-subj-card").length', 'cards on ' + route);
      assert.ok(count >= 1, 'expected items on ' + route);
    }

    // 4. Timed Exam Simulation + Flag-for-Review + grade-batch (sameOrigin + zero-effort key-scrape immunity) + Per-Skill Mastery + Retry-Mistakes
    const crossOriginBatch = await fetch(origin + '/api/wisaa/catalog/grade-batch', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Origin: 'https://evil.example'},
      body: JSON.stringify({modelId: 'ws-qdr-quant-1', answers: [{itemId: 'ws-qdr-quant-1-q1', choice: 0}]}),
    });
    assert.equal(crossOriginBatch.status, 403, 'grade-batch must reject cross-origin requests with 403');
    const batchProbe = await cdp.eval(`(async () => {
      const r = await fetch('/api/wisaa/catalog/grade-batch', {
        method: 'POST', credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({modelId: 'ws-qdr-quant-1', answers: [{itemId: 'ws-qdr-quant-1-q1', choice: 0}]})
      });
      return r.json();
    })()`);
    assert.equal(batchProbe.ok, true, 'same-origin grade-batch must succeed');
    assert.equal(batchProbe.answered, 1);
    const skippedRows = batchProbe.results.filter(r => r.status === 'skip');
    assert.ok(skippedRows.length >= 1, 'unanswered items marked skip');
    for (const sr of skippedRows) {
      assert.equal(Object.prototype.hasOwnProperty.call(sr, 'correctIndex'), false, 'grade-batch must never leak correctIndex for skipped items');
      assert.equal(Object.prototype.hasOwnProperty.call(sr, 'explanation'), false, 'grade-batch must never leak explanation for skipped items');
    }

    await cdp.goto(origin + '/wisaa/model/ws-qdr-quant-1/play?mode=exam');
    const timerTxt = await cdp.waitFor('document.getElementById("wc-play-timer")?.textContent?.trim() || ""', 'exam simulation countdown timer');
    assert.ok(timerTxt.includes(':'), 'timer should display mm:ss, got: ' + timerTxt);
    // Flag Q1
    await cdp.click('#wc-pflag');
    const flagged = await cdp.eval('document.getElementById("wc-pflag")?.getAttribute("aria-pressed")');
    assert.equal(flagged, 'true', 'flag button must toggle aria-pressed=true');
    // Pick Q1 option and submit simulation early via #wc-psubmit-now
    await cdp.click('#wc-play .wc-opt');
    await cdp.waitFor('document.getElementById("wc-psubmit-now")?.hidden === false', 'exam early submit button enabled');
    await cdp.click('#wc-psubmit-now');
    const skillsCount = await cdp.waitFor('document.querySelectorAll(".wc-skills-box .wc-skill-row").length', 'per-skill mastery breakdown');
    assert.ok(skillsCount >= 1, 'expected per-skill mastery rows on exam end screen');
    // Post-submit jump-grid guard (M-01): jumping to a skipped question must keep options locked & show "عرض النتيجة"
    await cdp.click('#wc-play-jump-btn');
    await cdp.waitFor('document.getElementById("wc-jump")?.hidden === false', 'jump grid opened after submit');
    await cdp.eval(`document.querySelectorAll('#wc-jump button')[1]?.click()`);
    const postSubmitCheck = await cdp.waitFor('(() => { const b = document.getElementById("wc-pmain"); if (!b) return null; return {btnText: b.textContent.trim(), allDisabled: [...document.querySelectorAll(".wc-opt")].every(x => x.disabled), hasTimer: Boolean(document.getElementById("wc-play-timer"))}; })()', 'post-submit locked review state');
    assert.equal(postSubmitCheck.btnText, 'عرض النتيجة', 'post-submit jump view must offer return to results');
    assert.equal(postSubmitCheck.allDisabled, true, 'post-submit skipped question options must remain locked');
    assert.equal(postSubmitCheck.hasTimer, false, 'post-submit review must not show frozen timer');
    await cdp.click('#wc-pmain');
    await cdp.waitFor('document.querySelectorAll(".wc-skills-box .wc-skill-row").length >= 1', 'returned to end screen cleanly');
    const retryMissed = await cdp.eval('document.getElementById("wc-play-retry-missed") !== null');
    if (retryMissed) {
      await cdp.click('#wc-play-retry-missed');
      const retryActive = await cdp.waitFor('document.querySelectorAll("#wc-play .wc-opt").length >= 2', 'retry-mistakes subrun started');
      assert.equal(retryActive, true, 'retry-mistakes subrun should load questions');
    }

    return {bpRows, bldCount, teacherKeyOk: teacherKeyRes.pk, timerTxt, skillsCount, retryMissed};
  });

  // 9h. Human SME Review Workbench (/wisaa/review), STEP Listening Exam Mode & Word Lab Human Recording Studio
  await step('E2E-09h /wisaa/review SME workbench, STEP listening player + transcript gating, Word Lab recording studio', async () => {
    // 1. Strict guest isolation checks via cookie-free Node fetch
    const guestQueue = await fetch(origin + '/api/wisaa/review/queue');
    assert.equal(guestQueue.status, 401, 'guest /api/wisaa/review/queue must return 401');
    const guestExport = await fetch(origin + '/api/wisaa/review/export.json');
    assert.equal(guestExport.status, 401, 'guest /api/wisaa/review/export.json must return 401');
    const summaryBefore = await fetch(origin + '/api/wisaa/review/summary').then(r => r.json());
    if (!externalOrigin) {
      assert.equal(summaryBefore.humanApprovedItems, 0, 'humanApprovedItems must be 0 before any human decision');
      assert.equal(summaryBefore.approved, 0, 'approved must be 0 before any human decision');
    }
    const baseApproved = Number(summaryBefore.approved) || 0;

    // 2. Signed-in human reviewer flow on /wisaa/review
    await cdp.goto(origin + '/wisaa/review?track=qudrat');
    await cdp.waitFor('document.getElementById("rv-workbench")?.hidden === false', 'signed-in SME workbench visible');
    const guestGateHidden = await cdp.eval('document.getElementById("rv-guest-gate")?.hidden === true');
    assert.equal(guestGateHidden, true, 'guest gate must be hidden when signed in');
    const queueCount = await cdp.waitFor('document.querySelectorAll("#rv-queue-list .rv-q-item").length', 'review queue items rendered');
    assert.ok(queueCount >= 10, 'expected >= 10 qudrat items in review queue, got ' + queueCount);
    // Verify default pagination (omitted ?limit -> 25) and zero reviewerEmail leak
    const apiQueue = await cdp.eval(`(async () => {
      const r = await fetch('/api/wisaa/review/queue', {credentials: 'same-origin'});
      const d = await r.json();
      return {status: r.status, count: d.items?.length || 0, limit: d.pagination?.limit};
    })()`);
    assert.equal(apiQueue.status, 200, 'signed-in /api/wisaa/review/queue must return 200');
    assert.equal(apiQueue.limit, 25, 'omitted ?limit must default to 25');
    assert.equal(apiQueue.count, 25, 'default queue page must return 25 items');

    // Fill reviewer specialty, check all 4 SME rubric boxes, add note, and approve item #1
    await cdp.fill('#rv-specialty-input', 'مشرف رياضيات وقياس');
    await cdp.click('#rv-chk-scientificAccuracy');
    await cdp.click('#rv-chk-curriculumAlignment');
    await cdp.click('#rv-chk-languageIntegrity');
    await cdp.click('#rv-chk-distractorQuality');
    await cdp.fill('#rv-note-input', 'السؤال دقيق علميًا ولغويًا والمشتتات متوازنة ومطابقة للمهارة.');
    await cdp.click('#rv-btn-approve');
    const decStatus = await cdp.waitFor('(() => { const el = document.getElementById("rv-decision-status"); return el && !el.hidden && el.textContent.includes("تم تسجيل الاعتماد البشري") ? el.textContent : ""; })()', 'human approval saved');
    assert.ok(decStatus.includes('تم تسجيل الاعتماد البشري'), 'expected approval confirmation: ' + decStatus);
    const kpiAfter = await cdp.eval('document.getElementById("rv-kpi-approved")?.dataset.value || ""');
    assert.ok(Number(kpiAfter) >= Math.max(1, baseApproved), 'KPI approved counter must reflect saved approval, got ' + kpiAfter);

    // Verify persistence via public /summary and signed-in /export.json (zero reviewerEmail leak)
    const summaryAfter = await fetch(origin + '/api/wisaa/review/summary').then(r => r.json());
    assert.ok(summaryAfter.approved >= 1, 'summary approved must persist >= 1');
    assert.ok(summaryAfter.humanApprovedItems >= 1, 'summary humanApprovedItems must persist >= 1');
    const ledgerRes = await cdp.eval(`(async () => {
      const r = await fetch('/api/wisaa/review/export.json', {credentials: 'same-origin'});
      const d = await r.json();
      return {
        status: r.status,
        schema: d.schema,
        decisionsCount: d.decisionsCount,
        hasEmailInRecord: (d.decisions || []).some(x => Object.prototype.hasOwnProperty.call(x, 'reviewerEmail')),
        specialty: d.decisions?.[0]?.reviewerSpecialty || '',
      };
    })()`);
    assert.equal(ledgerRes.status, 200, 'signed-in export.json must return 200');
    assert.equal(ledgerRes.schema, 'wisaa.sme_certification_ledger.v1');
    assert.ok(ledgerRes.decisionsCount >= 1, 'ledger must contain >= 1 signed decision');
    assert.equal(ledgerRes.hasEmailInRecord, false, 'PDPL: decisions record must never leak reviewerEmail');
    assert.ok(Boolean(ledgerRes.specialty), 'reviewer specialty persisted');

    // 3. STEP Listening Model (/wisaa/model/ws-step-listening-1/play?mode=exam)
    await cdp.goto(origin + '/wisaa/model/ws-step-listening-1/play?mode=exam');
    const audioInfo = await cdp.waitFor(`(() => {
      const p = document.getElementById('wc-audio-player');
      const tier = document.getElementById('wc-audio-tier');
      const rep = document.getElementById('wc-audio-replay');
      const locked = document.querySelector('.wa-transcript-locked[data-transcript-state="locked"]');
      if (!p || !tier || !rep || !locked) return null;
      return {
        clipId: p.dataset.clipId,
        tier: tier.dataset.audioTier,
        tierText: tier.textContent.trim(),
        replayMax: rep.dataset.replayMax,
        bodyHasTranscript: (document.body.textContent || '').includes('air-conditioning repairs'),
      };
    })()`, 'STEP listening player rendered with locked transcript');
    assert.equal(audioInfo.clipId, 'step-listen-1');
    assert.equal(audioInfo.tier, 'studio_generated', 'STEP listening clip must honestly report studio_generated MP3 provenance');
    assert.ok(audioInfo.tierText.includes('سرد صوتي مولّد'), 'honest Arabic studio_generated provenance label visible, got: ' + audioInfo.tierText);
    const stepAudioRes = await fetch(origin + '/api/wisaa/audio/clip/step-listen-1');
    assert.equal(stepAudioRes.status, 200, 'STEP listening MP3 clip must return HTTP 200');
    assert.ok((stepAudioRes.headers.get('content-type') || '').includes('audio/mpeg'), 'STEP listening clip must serve audio/mpeg');
    assert.equal(audioInfo.replayMax, '2', 'STEP exam replay cap must be 2');
    assert.equal(audioInfo.bodyHasTranscript, false, 'transcript text MUST be hidden from DOM before submit in exam mode');

    // Answer Q1 and submit exam early -> verify post-submit transcript reveal
    await cdp.click('#wc-play .wc-opt');
    await cdp.waitFor('document.getElementById("wc-psubmit-now")?.hidden === false', 'STEP exam submit button enabled');
    await cdp.click('#wc-psubmit-now');
    const revealed = await cdp.waitFor(`(() => {
      const box = document.getElementById('wc-end-transcripts');
      const body = document.getElementById('wc-transcript-body');
      if (!box || !body) return null;
      return {
        state: box.dataset.transcriptState,
        visible: !body.hidden,
        hasScript1: body.textContent.includes('air-conditioning repairs'),
        hasScript3: body.textContent.includes('fog collectors'),
      };
    })()`, 'post-submit STEP transcripts revealed');
    assert.equal(revealed.state, 'unlocked');
    assert.equal(revealed.visible, true);
    assert.equal(revealed.hasScript1, true, 'script 1 transcript must appear after submit');
    assert.equal(revealed.hasScript3, true, 'script 3 transcript must appear after submit');

    // 4. Word Lab Human Recording Studio Drawer (/wisaa/language-lab)
    await cdp.goto(origin + '/wisaa/language-lab');
    const provTier = await cdp.waitFor('document.getElementById("wl-provenance-pill")?.dataset.audioTier || ""', 'Word Lab provenance pill');
    assert.equal(provTier, 'tts_fallback');
    await cdp.click('#wl-open-studio-btn');
    const studioInfo = await cdp.waitFor(`(() => {
      const st = document.getElementById('wl-recording-studio');
      if (!st) return null;
      return {
        hasExportZip: Boolean(document.getElementById('wa-export-zip')),
        hasExportManifest: Boolean(document.getElementById('wa-export-manifest')),
        hasRecToggle: Boolean(document.getElementById('wa-rec-toggle')),
        hasStepScript: st.textContent.includes('step-listen-1'),
      };
    })()`, 'Word Lab Human Recording Studio modal opened');
    assert.equal(studioInfo.hasExportZip, true);
    assert.equal(studioInfo.hasExportManifest, true);
    assert.equal(studioInfo.hasRecToggle, true);
    assert.equal(studioInfo.hasStepScript, true);
    await cdp.click('.wl-modal-close');

    return {approvedPersisted: summaryAfter.approved, ledgerDecisions: ledgerRes.decisionsCount, stepClip: audioInfo.clipId, transcriptGated: !audioInfo.bodyHasTranscript && revealed.hasScript1, studioOk: studioInfo.hasExportZip};
  });

  // 9i. Interactive Initiatives Hub (/wisaa/initiatives), Both Flagships, Audible MP3 Endpoints & D1 Checkpoint/Resume
  await step('E2E-09i /wisaa/initiatives hub, both flagships (Reading Mystery & Water Conservation), audio MP3s, D1 checkpoint/resume & exam-free report', async () => {
    // Verify real static-assets MP3 serving for both flagship initiatives
    for (const clipId of ['init-rm-open', 'init-wc-open']) {
      const r = await fetch(origin + '/api/wisaa/audio/clip/' + clipId);
      assert.equal(r.status, 200, `Expected 200 for ${clipId}`);
      assert.ok((r.headers.get('content-type') || '').includes('audio/mpeg'), `Expected audio/mpeg for ${clipId}`);
      const buf = await r.arrayBuffer();
      assert.ok(buf.byteLength > 20000, `Expected non-empty MP3 bytes for ${clipId}`);
    }

    // 1. Open /wisaa/initiatives hub as signed-in teacher and create a class assignment link for Reading Mystery
    await cdp.goto(origin + '/wisaa/initiatives');
    const flagshipCount = await cdp.waitFor('document.querySelectorAll("#wi-flagships-list .wi-card").length', '2 flagship initiative cards');
    assert.ok(flagshipCount >= 2, 'expected >= 2 flagship initiatives, got ' + flagshipCount);
    await cdp.click('#wi-create-assign-btn');
    const assignHref = await cdp.waitFor('document.querySelector("#wi-assign-out a[href*=\\"/wisaa/initiative/\\"]")?.getAttribute("href") || ""', 'initiative class share link created');
    assert.ok(assignHref.includes('/wisaa/initiative/'), 'expected shareable initiative link, got ' + assignHref);

    // 2. Play Flagship 1 (Reading Mystery): skippable opening -> branching choice -> D1 checkpoint -> cross-reload resume via ?resume=
    await cdp.goto(origin + assignHref);
    await cdp.waitFor('document.getElementById("wi-opening-scene") !== null', 'Reading Mystery opening scene');
    const provRm = await cdp.eval('document.getElementById("wi-audio-provenance")?.dataset.audioTier || ""');
    assert.equal(provRm, 'studio_generated', 'Reading Mystery must expose honest studio_generated tier');
    await cdp.fill('#wi-learner-name', 'سارة الحربي');
    await cdp.click('#wi-skip-opening-btn');
    await cdp.waitFor('document.querySelectorAll("#wi-choices-list button").length >= 2', 'Reading Mystery branching choices');
    const resumeCode = await cdp.waitFor('document.getElementById("wi-active-resume-code")?.textContent?.trim() || ""', 'D1 resume code generated');
    assert.ok(resumeCode.startsWith('RES-'), 'expected RES-... code, got ' + resumeCode);
    await cdp.click('#wi-choices-list button');
    await cdp.waitFor('document.getElementById("wi-last-feedback") !== null', 'observable visual consequence & feedback shown');
    // Reopen fresh with ?resume=<code> (clear localStorage first to prove server D1 resume)
    await cdp.eval('localStorage.clear();');
    await cdp.goto(origin + '/wisaa/initiative/init-reading-mystery?resume=' + encodeURIComponent(resumeCode));
    const resumedNode = await cdp.waitFor('document.getElementById("wi-decision-panel")?.dataset.nodeId || document.getElementById("wi-transfer-scene")?.dataset.scenePhase || ""', 'resumed from D1 checkpoint');
    assert.ok(Boolean(resumedNode), 'expected mid-branch D1 resume to restore active stage');

    // 3. Open Flagship 2 (Water Conservation) and verify distinct eco-tank visual simulation + branching
    await cdp.goto(origin + '/wisaa/initiative/init-water-conservation');
    await cdp.waitFor('document.getElementById("wi-opening-scene") !== null', 'Water Conservation opening scene');
    await cdp.click('#wi-skip-opening-btn');
    const waterStage = await cdp.waitFor('(() => { const p = document.getElementById("wi-visual-panel"); const c = document.querySelectorAll("#wi-choices-list button").length; return p && c >= 2 ? {svg: Boolean(p.querySelector("svg")), choices: c} : null; })()', 'Water Conservation SVG visual simulation + choices');
    assert.equal(waterStage.svg, true, 'Water Conservation must render interactive SVG tank visual');

    // 4. Return to /wisaa/initiatives and generate exam-free teacher initiative report from activity evidence
    await cdp.goto(origin + '/wisaa/initiatives');
    await cdp.click('#wi-gen-report-btn');
    const reportStatus = await cdp.waitFor('(() => { const t = document.getElementById("wi-report-out")?.textContent || ""; return t.includes("تقرير") && (t.includes("دون اختبار") || t.includes("نجاح") || t.includes("إنشاء") || t.includes("استوديو")) ? t : ""; })()', 'exam-free initiative report generated');
    assert.ok(reportStatus.length > 10, 'expected exam-free initiative report confirmation');

    return {flagshipCount, resumeCode, resumedNode, waterSvg: waterStage.svg, reportGenerated: true};
  });

  // 10a. Mobile/Tablet Drawer Account Bar (390px) & Real School-Name Plumbing
  await step('E2E-10a 390px mobile drawer #wisaa-drawer-account-bar hydrated with real school name (no sch-up), scope switcher & logout', async () => {
    await cdp.send('Emulation.setDeviceMetricsOverride', {width: 390, height: 844, deviceScaleFactor: 1, mobile: true});
    try {
      await cdp.goto(origin + '/wisaa/home');
      await cdp.waitFor('document.getElementById("wisaa-drawer-account-bar")?.textContent.includes("مرحبًا")', 'drawer account bar hydrated');
      await cdp.click('.wisaa-drawer-toggle');
      const drawerInfo = await cdp.waitFor(`(() => {
        const d = document.getElementById('wisaa-drawer');
        const bar = document.getElementById('wisaa-drawer-account-bar');
        if (!d || d.hidden || !bar) return null;
        const sel = bar.querySelector('select.wisaa-scope-select');
        const opts = sel ? [...sel.options].map(o => ({v: o.value, t: o.textContent.trim()})) : [];
        const logout = bar.querySelector('.wisaa-bar-logout');
        return {open: !d.hidden, text: bar.textContent.trim(), opts, hasLogout: Boolean(logout)};
      })()`, 'mobile drawer open with hydrated account bar');
      assert.equal(drawerInfo.open, true);
      assert.ok(drawerInfo.text.includes('مرحبًا'), 'drawer account bar must greet teacher');
      assert.ok(drawerInfo.opts.length >= 1, 'scope switcher select must render options');
      assert.equal(drawerInfo.opts.some(o => /sch-up/i.test(o.t)), false, 'scope switcher must never show truncated sch-up: ' + JSON.stringify(drawerInfo.opts));
      assert.equal(drawerInfo.hasLogout, true, 'drawer account bar must expose logout button');
      const meData = await cdp.eval(`(async () => { const r = await fetch('/api/wisaa/me', {credentials:'same-origin'}); return r.json(); })()`);
      for (const m of (meData.memberships || [])) {
        assert.ok(Object.prototype.hasOwnProperty.call(m, 'schoolName'), 'resolveActor membership must expose schoolName');
        assert.ok(!/sch-up/i.test(String(m.schoolName || '')), 'schoolName must not be truncated sch-up');
      }
      await cdp.click('#wisaa-drawer-close');
      return {opts: drawerInfo.opts.map(o => o.t), memberships: (meData.memberships || []).length};
    } finally {
      await cdp.send('Emulation.setDeviceMetricsOverride', {width: 1280, height: 960, deviceScaleFactor: 1, mobile: false});
    }
  });

  // 10b. 4-Theme Certificates + Single Criterion + Fonts + Duplicate Counter
  await step('E2E-10b /wisaa/analytics 4-theme certificates, single criterion, #cert-count-pill duplicates & clean iframe fonts', async () => {
    await cdp.goto(origin + '/wisaa/analytics');
    await cdp.waitFor('document.querySelectorAll(".wcert-theme-btn[data-cert-theme]").length === 4', '4 certificate theme radio buttons');
    for (const theme of ['sapphire', 'heritage', 'navy', 'mono']) {
      await cdp.click(`.wcert-theme-btn[data-cert-theme="${theme}"]`);
      const st = await cdp.eval(`(() => [...document.querySelectorAll('.wcert-theme-btn[data-cert-theme]')].map(b => ({t: b.dataset.certTheme, a: b.getAttribute('aria-checked'), act: b.classList.contains('is-active')})))()`);
      const active = st.filter(x => x.a === 'true' && x.act);
      assert.equal(active.length, 1, 'exactly 1 certificate theme active');
      assert.equal(active[0].t, theme, 'selected theme matches ' + theme);
    }
    await cdp.fill('#cert-names', 'أحمد علي\nاحمد علي\nنورة القحطاني،ط');
    const dupPill = await cdp.waitFor(`(() => {
      const p = document.getElementById('cert-count-pill');
      return p && p.classList.contains('is-warn') && p.textContent.includes('مكرر') ? p.textContent.trim() : '';
    })()`, '#cert-count-pill duplicate detection');
    assert.ok(dupPill.includes('مكرر'), 'expected duplicate warning in #cert-count-pill, got: ' + dupPill);

    const uniqueCrit = 'التميّز القياسي في اختبار الفترة الأولى';
    await cdp.fill('#cert-criterion', uniqueCrit);
    await cdp.click('.wcert-theme-btn[data-cert-theme="heritage"]');
    const consoleCountBefore = cdp.consoleErrors.length;
    const browserLogCountBefore = cdp.browserLogs.length;
    const failedReqCountBefore = cdp.failedRequests.length;
    await cdp.click('#cert-preview-btn');
    const previewHtml = await cdp.waitFor('document.querySelector("#cert-out iframe.wisaa-cert-frame")?.getAttribute("srcdoc") || ""', 'certificate preview iframe srcdoc');
    await sleep(700);
    assert.equal(cdp.consoleErrors.length, consoleCountBefore, 'certificate preview iframe must produce 0 console errors: ' + JSON.stringify(cdp.consoleErrors.slice(consoleCountBefore)));
    assert.equal(cdp.browserLogs.length, browserLogCountBefore, 'certificate preview iframe must produce 0 browser/CORS log errors: ' + JSON.stringify(cdp.browserLogs.slice(browserLogCountBefore)));
    const newFontFails = cdp.failedRequests.slice(failedReqCountBefore).filter(f => f.type === 'Font' || f.corsErrorStatus);
    assert.deepEqual(newFontFails, [], 'certificate preview iframe must have 0 blocked font/CORS requests: ' + JSON.stringify(newFontFails));
    const certCards = (previewHtml.match(/<section\s+class="cert\b/g) || []).length;
    const critOccurrences = previewHtml.split(uniqueCrit).length - 1;
    assert.ok(certCards >= 1, 'certificate preview must render >= 1 certificate sheet');
    assert.equal(critOccurrences, certCards, `criterion must appear once per certificate (not duplicated): cards=${certCards}, occurrences=${critOccurrences}`);
    assert.ok(previewHtml.includes(origin + '/fonts/arabic-400.woff2'), 'preview @font-face must resolve absolute fontBaseUrl');
    assert.ok(previewHtml.includes('#064E3B'), 'heritage theme colors applied in preview HTML');

    await cdp.click('.wcert-theme-btn[data-cert-theme="sapphire"]');
    await cdp.click('#cert-preview-btn');
    const sapphireHtml = await cdp.waitFor(`(() => {
      const h = document.querySelector('#cert-out iframe.wisaa-cert-frame')?.getAttribute('srcdoc') || '';
      return h.includes('#1D4ED8') ? h : '';
    })()`, 'sapphire theme preview updated');
    assert.ok(sapphireHtml.includes('#1D4ED8'));
    return {dupPill, certCards, critOccurrences, consoleErrorsDelta: cdp.consoleErrors.length - consoleCountBefore};
  });

  // 10c. Executive SVG Analytics + Class-Snapshot + 1-Click Populate Certificates
  await step('E2E-10c /wisaa/analytics Noor analysis -> SVG charts + .wsnap-chip chips + 1-click Populate Certificates', async () => {
    await cdp.eval(`document.querySelector('#noor-card details.wisaa-details').open = true`);
    await cdp.fill('#noor-max', '20');
    await cdp.click('#noor-analyze-btn');
    const chartStats = await cdp.waitFor(`(() => {
      const out = document.getElementById('noor-output');
      if (!out) return null;
      const donut = out.querySelector('svg.wchart-donut-svg');
      const hist = out.querySelector('svg.wchart-hist-svg');
      const chips = out.querySelectorAll('.wsnap-chip').length;
      const popBtn = [...out.querySelectorAll('.wsnap-actions button')].find(b => b.textContent.includes('تعبئة المتفوقين'));
      if (!donut || !hist || chips < 2 || !popBtn) return null;
      return {donut: true, hist: true, chips, popText: popBtn.textContent.trim()};
    })()`, 'SVG analytics charts + Class-Snapshot chips');
    await cdp.fill('#cert-names', '');
    await cdp.eval(`(() => {
      const btn = [...document.querySelectorAll('#noor-output .wsnap-actions button')].find(b => b.textContent.includes('تعبئة المتفوقين'));
      if (!btn || btn.disabled) throw new Error('Populate certificates button missing/disabled');
      btn.click();
    })()`);
    const populatedNames = await cdp.waitFor('document.getElementById("cert-names")?.value.trim() || ""', '#cert-names populated by 1-click');
    assert.ok(populatedNames.length >= 3, '1-click populate must fill #cert-names');
    return {...chartStats, populatedCount: populatedNames.split(/\r?\n/).filter(Boolean).length};
  });

  // 10d. Command Palette (Ctrl+K) & ? Shortcuts Modal
  await step('E2E-10d Ctrl+K command palette (Quick Actions + wisaa_recent_pages + arrows + Esc) & ? shortcuts modal', async () => {
    await cdp.goto(origin + '/wisaa/home');
    await cdp.waitFor('document.getElementById("wisaa-gsearch") !== null', 'command palette dialog present');
    await cdp.eval('document.activeElement?.blur?.()');
    await cdp.pressKey({key: 'k', code: 'KeyK', modifiers: 2, windowsVirtualKeyCode: 75});
    const palette = await cdp.waitFor(`(() => {
      const dlg = document.getElementById('wisaa-gsearch');
      if (!dlg || dlg.hidden) return null;
      const txt = document.getElementById('wisaa-gsearch-results')?.textContent || '';
      const items = [...document.querySelectorAll('#wisaa-gsearch-results .wcmd-item')];
      const selIdx = items.findIndex(n => n.getAttribute('aria-selected') === 'true');
      return items.length >= 5 ? {txt, count: items.length, selIdx} : null;
    })()`, 'Ctrl+K command palette opened with Quick Actions & recent pages');
    assert.ok(palette.txt.includes('إجراءات سريعة'), 'palette must render Quick Actions group');
    assert.ok(palette.txt.includes('تمت زيارتها مؤخرًا'), 'palette must render wisaa_recent_pages group');
    assert.equal(palette.selIdx, 0, 'first palette item selected initially');
    await cdp.waitFor('document.activeElement?.id === "wisaa-gsearch-input"', 'command palette input focused');
    await cdp.pressKey({key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40});
    const idxDown = await cdp.waitFor(`(() => {
      const items = [...document.querySelectorAll('#wisaa-gsearch-results .wcmd-item')];
      return items.findIndex(n => n.getAttribute('aria-selected') === 'true') === 1 ? 1 : 0;
    })()`, 'ArrowDown moves selection to index 1');
    assert.equal(idxDown, 1);
    await cdp.pressKey({key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38});
    const idxUp = await cdp.waitFor(`(() => {
      const items = [...document.querySelectorAll('#wisaa-gsearch-results .wcmd-item')];
      return items.findIndex(n => n.getAttribute('aria-selected') === 'true') === 0;
    })()`, 'ArrowUp moves selection back to index 0');
    assert.equal(idxUp, true);
    await cdp.pressKey({key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27});
    const closedPalette = await cdp.waitFor('document.getElementById("wisaa-gsearch")?.hidden === true', 'Escape closes command palette');
    assert.equal(closedPalette, true);

    await cdp.eval('document.activeElement?.blur?.()');
    await cdp.pressKey({key: '?', code: 'Slash', text: '?', modifiers: 8, windowsVirtualKeyCode: 191});
    const shortcutsModal = await cdp.waitFor(`(() => {
      const m = document.querySelector('.wui-backdrop .wui-modal');
      if (!m) return null;
      return {title: m.querySelector('.wui-modal-title')?.textContent?.trim() || '', rows: m.querySelectorAll('.wcmd-shortcut-row').length};
    })()`, '? opens keyboard shortcuts modal via WisaaUI');
    assert.equal(shortcutsModal.title, 'اختصارات لوحة المفاتيح');
    assert.ok(shortcutsModal.rows >= 6, 'expected >= 6 shortcut rows, got ' + shortcutsModal.rows);
    await cdp.pressKey({key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27});
    const modalClosed = await cdp.waitFor('document.querySelector(".wui-backdrop") === null', 'Escape closes shortcuts modal');
    assert.equal(modalClosed, true);
    return {paletteItems: palette.count, shortcutsRows: shortcutsModal.rows};
  });

  // 10e. ZipGrade OMR Studio (/wisaa/grading)
  await step('E2E-10e /wisaa/grading ZipGrade OMR Studio: #omr-form-code in grid, camera modal fallback, ambiguity resolver & batch queue', async () => {
    await cdp.goto(origin + '/wisaa/grading');
    await cdp.waitFor('typeof window.WisaaOmrStudio?.openCameraModal === "function"', 'WisaaOmrStudio loaded');
    const inGrid = await cdp.eval('document.querySelector("#omr-card .wisaa-form-grid #omr-form-code") !== null');
    assert.equal(inGrid, true, '#omr-form-code must reside inside .wisaa-form-grid');
    await cdp.click('#omr-cam-btn');
    const camModal = await cdp.waitFor(`(() => {
      const m = document.querySelector('.womr-cam-modal[role="dialog"]');
      if (!m) return null;
      const status = m.querySelector('.womr-cam-status')?.textContent?.trim() || '';
      const hasReticle = Boolean(m.querySelector('svg.womr-reticle'));
      return status.length > 5 ? {status, hasReticle} : null;
    })()`, 'OMR camera modal opened with viewfinder / graceful fallback');
    assert.equal(camModal.hasReticle, true, 'camera modal must render 4-corner reticle SVG');
    await cdp.pressKey({key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27});
    await cdp.waitFor('document.querySelector(".womr-cam-modal") === null', 'OMR camera modal closed');

    // Mount ambiguity resolver & test tap-to-resolve + live score recalc + add to batch queue
    await cdp.eval(`(() => {
      sessionStorage.removeItem('wisaa_omr_batch_v1');
      const letters = [...'أبجدأبجدأبجدأبجدأبجد'];
      window.WisaaOmrStudio.renderAmbiguityResolver('omr-resolve-box', {
        graded: {
          objectiveEarned: 18,
          writtenEarned: 0,
          totalPossible: 20,
          studentId: 'سالم-3A',
          needsReview: [
            {slot: 5, issue: 'low_confidence', messageAr: 'تظليل ضعيف'},
            {slot: 9, issue: 'multiple_marks', messageAr: 'تظليل متعدد'},
          ],
          gradedSlots: [{slot: 5, maxPoints: 1}, {slot: 9, maxPoints: 1}],
        },
      }, letters, {formCode: 'أ'});
    })()`);
    const resolverRows = await cdp.waitFor('document.querySelectorAll("#omr-resolve-box .womr-resolve-row").length', 'ambiguity resolver rows mounted');
    assert.equal(resolverRows, 2);
    // Tap 'أ' on slot 5 (matches key[4] === 'أ' -> score increments 18 -> 19)
    await cdp.eval(`(() => {
      const row = document.querySelector('#omr-resolve-box .womr-resolve-row[data-slot="5"]');
      const btn = [...row.querySelectorAll('.womr-bub-btn')].find(b => b.textContent.trim() === 'أ');
      btn.click();
    })()`);
    const liveScore = await cdp.waitFor('(() => { const t = document.querySelector("#omr-resolve-box .womr-score-live")?.textContent || ""; return t.includes("١٩") ? t : ""; })()', 'ambiguity resolver live score recalculated to 19/20');
    assert.ok(liveScore.includes('١٩'));
    await cdp.eval(`(() => {
      const btn = [...document.querySelectorAll('#omr-resolve-box button')].find(b => b.textContent.includes('إضافة الورقة إلى دفعة الفصل'));
      btn.click();
    })()`);
    const batchText = await cdp.waitFor('document.querySelector("#omr-batch-box .womr-batch-card")?.textContent || ""', 'OMR batch queue card mounted');
    assert.ok(batchText.includes('سالم-3A') || batchText.includes('دفعة الفصل'), 'batch queue must render added sheet');
    await cdp.eval('sessionStorage.removeItem("wisaa_omr_batch_v1")');
    return {inGrid, camStatus: camModal.status.slice(0, 60), resolverRows, liveScore: liveScore.slice(0, 50)};
  });

  // 10f. Live Classroom HUD + QR + Auto-Fill + Single H1 + Zero Student Names + Stopped Polling
  await step('E2E-10f /wisaa/live/join?code= + /wisaa/live/display?pair= (4-shape tiles, 1 <h1>, zero student names, polling stops on end)', async () => {
    assert.ok(liveJoinCode && liveDisplayCode, 'live session codes from E2E-09 required');
    await cdp.goto(origin + '/wisaa/live/join?code=' + encodeURIComponent(liveJoinCode));
    const prefilledCode = await cdp.eval('document.getElementById("live-join-code")?.value || ""');
    assert.equal(prefilledCode, liveJoinCode, '/wisaa/live/join?code=... must auto-fill #live-join-code');
    const secretStudent = 'طارق السري';
    await cdp.fill('#live-join-name', secretStudent);
    await cdp.click('#live-join-btn');
    const tileInfo = await cdp.waitFor(`(() => {
      const btns = [...document.querySelectorAll('#live-student-panel .wlive-shapes-grid button')];
      if (btns.length < 2) return null;
      return {
        count: btns.length,
        hasSvg: btns.every(b => Boolean(b.querySelector('svg'))),
        hasColorClasses: btns.some(b => b.classList.contains('wlive-tile--a')) && btns.some(b => b.classList.contains('wlive-tile--b')),
      };
    })()`, 'live student 4-color/4-shape tiles rendered');
    assert.equal(tileInfo.hasSvg, true, 'live answer tiles must render shape SVGs');
    assert.equal(tileInfo.hasColorClasses, true, 'live answer tiles must carry wlive-tile--a/b classes');
    await cdp.click('#live-student-panel .wlive-shapes-grid button');
    await cdp.waitFor('document.getElementById("live-student-panel")?.textContent.includes("سُجلت إجابتك")', 'live student answer confirmed');

    await cdp.goto(origin + '/wisaa/live/display?pair=' + encodeURIComponent(liveDisplayCode));
    const displayState = await cdp.waitFor(`(() => {
      const pair = document.getElementById('live-display-pair');
      const panel = document.getElementById('live-display-panel');
      if (!pair || !pair.hidden || !panel) return null;
      const bars = panel.querySelectorAll('.wlive-bar').length;
      const qrSvg = Boolean(panel.querySelector('.wlive-qr-box svg'));
      if (bars < 2 || !qrSvg) return null;
      return {
        h1Count: document.querySelectorAll('h1').length,
        bars,
        qrSvg,
        leaksStudentName: (document.body.textContent || '').includes(${JSON.stringify(secretStudent)}),
      };
    })()`, 'live display auto-paired with 4-shape HUD & SVG QR');
    assert.equal(displayState.h1Count, 1, '/wisaa/live/display must have exactly 1 <h1>');
    assert.equal(displayState.leaksStudentName, false, '/wisaa/live/display MUST contain ZERO student names');

    // End the live session via authenticated teacher API while staying on /wisaa/live/display, then verify polling stops!
    const endRes = await cdp.eval(`(async () => {
      const meR = await fetch('/api/classroom/me', {credentials:'same-origin'});
      const csrfTok = meR.ok ? (await meR.json()).csrf : '';
      const listR = await fetch('/api/wisaa/live', {credentials:'same-origin'}).then(r => r.json());
      const s = (listR.sessions || []).find(x => x.joinCode === ${JSON.stringify(liveJoinCode)});
      if (!s) return {ok: false, err: 'not_found'};
      const cur = await fetch('/api/wisaa/live/' + encodeURIComponent(s.id), {credentials:'same-origin'}).then(r => r.json());
      const ctrl = await fetch('/api/wisaa/live/' + encodeURIComponent(s.id) + '/control', {
        method: 'POST', credentials: 'same-origin',
        headers: {'Content-Type': 'application/json', 'X-CSRF-Token': csrfTok},
        body: JSON.stringify({action: 'end', expectedRevision: cur.revision}),
      });
      return {ok: ctrl.ok, status: ctrl.status};
    })()`);
    assert.equal(endRes.ok, true, 'ending live session must succeed: ' + JSON.stringify(endRes));
    await cdp.waitFor('document.getElementById("live-display-panel")?.textContent.includes("انتهت الجلسة الصفية")', 'live display transitioned to ended state');
    await sleep(400);
    const markAt = Date.now();
    await sleep(4600); // > 2x the 2000ms display poll interval
    const pollsAfterEnd = cdp.networkUrls.filter(u => u.at > markAt && u.url.includes('/api/wisaa/live/display'));
    assert.equal(pollsAfterEnd.length, 0, 'live display polling MUST stop cleanly after session ends, saw: ' + JSON.stringify(pollsAfterEnd));
    return {tileCount: tileInfo.count, displayH1: displayState.h1Count, leaksStudentName: false, pollsAfterEnd: 0};
  });

  // 10g. Student Mastery Cockpit & Practice Calculator (present in practice, absent in exam)
  await step('E2E-10g /wisaa/student #wc-student-cockpit & /wisaa/model/.../play Practice Calculator (absent in mode=exam)', async () => {
    await cdp.goto(origin + '/wisaa/student');
    const cockpit = await cdp.waitFor(`(() => {
      const c = document.getElementById('wc-student-cockpit');
      if (!c) return null;
      return {
        hasRing: Boolean(c.querySelector('svg')),
        textLen: c.textContent.trim().length,
        hasCta: Boolean(c.querySelector('a[href]')),
      };
    })()`, '#wc-student-cockpit rendered on /wisaa/student');
    assert.equal(cockpit.hasRing, true, 'student cockpit must render SVG XP/Level ring');
    assert.equal(cockpit.hasCta, true, 'student cockpit must render resume/start CTA');

    await cdp.goto(origin + '/wisaa/model/nf-p6-math-12-1/play');
    await cdp.waitFor('document.getElementById("wc-calc-toggle") !== null', 'practice calculator toggle present in practice mode');
    await cdp.click('#wc-calc-toggle');
    await cdp.waitFor('document.getElementById("wc-calc-drawer") && !document.getElementById("wc-calc-drawer").hidden', 'practice calculator drawer opened');
    await cdp.eval(`(() => {
      const clickKey = lbl => {
        const b = [...document.querySelectorAll('#wc-calc-drawer .wcalc-btn')].find(x => x.textContent.trim() === lbl);
        if (!b) throw new Error('calc key missing: ' + lbl);
        b.click();
      };
      clickKey('7'); clickKey('+'); clickKey('5'); clickKey('=');
    })()`);
    const calcRes = await cdp.waitFor('document.getElementById("wc-calc-res")?.textContent?.trim() || ""', 'calculator computed result');
    assert.ok(calcRes.includes('12'), 'calculator must compute 7 + 5 = 12, got: ' + calcRes);
    await cdp.fill('#wc-scratchpad', '٧ + ٥ = ١٢');

    await cdp.goto(origin + '/wisaa/model/ws-qdr-quant-1/play?mode=exam');
    await cdp.waitFor('document.getElementById("wc-play-timer") !== null', 'exam mode loaded');
    const examHasCalc = await cdp.eval('Boolean(document.getElementById("wc-calc-toggle") || document.getElementById("wc-calc-drawer"))');
    assert.equal(examHasCalc, false, 'practice calculator MUST be absent in mode=exam');
    return {cockpitOk: true, calcRes, examHasCalc};
  });

  // 10h. SEO, OG, Manifest & Service Worker Verification
  await step('E2E-10h SEO/OG tags on /wisaa, HTTP 200 OG PNG, valid RTL webmanifest & /wisaa/sw.js with Service-Worker-Allowed', async () => {
    const landingHtml = await fetch(origin + '/wisaa').then(r => r.text());
    assert.ok(/<meta\s+name="description"\s+content="[^"]{15,}"/i.test(landingHtml), '/wisaa missing meta[name="description"]');
    assert.ok(/<meta\s+property="og:image"\s+content="\/assets\/wisaa-visuals\/wisaa-og-card\.png"/i.test(landingHtml), '/wisaa missing meta[property="og:image"]');
    assert.ok(/<meta\s+name="twitter:card"\s+content="summary_large_image"/i.test(landingHtml), '/wisaa missing meta[name="twitter:card"]');
    assert.ok(/<link\s+rel="canonical"\s+href="[^"]+"/i.test(landingHtml), '/wisaa missing link[rel="canonical"]');
    assert.ok(/<link\s+rel="manifest"\s+href="\/assets\/wisaa-visuals\/wisaa-manifest\.webmanifest"/i.test(landingHtml), '/wisaa missing link[rel="manifest"]');

    const ogRes = await fetch(origin + '/assets/wisaa-visuals/wisaa-og-card.png');
    assert.equal(ogRes.status, 200, 'OG card PNG must return HTTP 200');
    assert.ok((ogRes.headers.get('content-type') || '').includes('image/png'), 'OG card must return image/png');
    const ogBuf = new Uint8Array(await ogRes.arrayBuffer());
    assert.ok(ogBuf.byteLength > 5000 && ogBuf[0] === 0x89 && ogBuf[1] === 0x50, 'OG card must be valid non-empty PNG');

    const manRes = await fetch(origin + '/assets/wisaa-visuals/wisaa-manifest.webmanifest');
    assert.equal(manRes.status, 200, 'webmanifest must return HTTP 200');
    const manifest = await manRes.json();
    assert.equal(manifest.dir, 'rtl');
    assert.equal(manifest.lang, 'ar');
    assert.ok(Array.isArray(manifest.shortcuts) && manifest.shortcuts.length >= 4, 'manifest must have >= 4 shortcuts');

    const swRes = await fetch(origin + '/wisaa/sw.js');
    assert.equal(swRes.status, 200, '/wisaa/sw.js must return HTTP 200');
    assert.ok((swRes.headers.get('content-type') || '').includes('javascript'), '/wisaa/sw.js must return JavaScript');
    assert.equal(swRes.headers.get('service-worker-allowed'), '/wisaa/', '/wisaa/sw.js must send Service-Worker-Allowed: /wisaa/');
    return {ogBytes: ogBuf.byteLength, manifestShortcuts: manifest.shortcuts.length, swAllowed: swRes.headers.get('service-worker-allowed')};
  });

  // 10i. Agency Redesign: Play-First Landing Playground (4 modes) & Full-Viewport 50/50 Split /wisaa/login
  await step('E2E-10i /wisaa Play-First 4-mode playground & /wisaa/login 50/50 split with zero sidebar/footer', async () => {
    await cdp.goto(origin + '/wisaa');
    await cdp.waitFor('document.getElementById("ws-school-input") !== null', 'landing playground school input');
    const customSchool = 'متوسطة النخبة الرقمية';
    await cdp.fill('#ws-school-input', customSchool);
    const liveSchool = await cdp.waitFor('document.querySelector("#ws-paper-school, .ws-paper-sheet [data-school-live]")?.textContent?.trim() || ""', 'live school header updated');
    assert.equal(liveSchool, customSchool, 'live school input must update A4 header');
    await cdp.click('.ws-paper-opt[data-q-idx="0"]');
    const paperFb = await cdp.waitFor('document.querySelector("[data-q-fb=\\"0\\"]")?.textContent?.trim() || ""', 'instant feedback on landing paper click');
    assert.ok(paperFb.length >= 4, 'clicking .ws-paper-opt must show instant feedback');

    // Tab 2: OMR Q6 ambiguity resolution -> ١٠٠٪
    await cdp.click('.ws-play-tab[data-play-tab="omr"]');
    await cdp.waitFor('document.querySelector("#ws-panel-omr:not([hidden]) .ws-omr-bub.is-ambig") !== null', 'OMR tab opened with ambiguous Q6 bubble');
    await cdp.click('#ws-panel-omr .ws-omr-bub.is-ambig');
    const omrScore = await cdp.waitFor('(() => { const t = document.querySelector("[data-omr-score]")?.textContent || ""; return t.includes("١٠٠") ? t.trim() : ""; })()', 'OMR ambiguous Q6 resolved to ١٠٠٪');
    assert.ok(omrScore.includes('١٠٠'), 'resolving Q6 bubble must reach ١٠٠٪, got: ' + omrScore);

    // Tab 3: Certificate name & theme update
    await cdp.click('.ws-play-tab[data-play-tab="certs"]');
    await cdp.waitFor('document.querySelector("#ws-panel-certs:not([hidden]) #ws-cert-name-input") !== null', 'Certs tab opened');
    await cdp.fill('#ws-cert-name-input', 'فيصل الغامدي');
    const certRecipient = await cdp.waitFor('document.querySelector("[data-cert-recipient]")?.textContent?.trim() || ""', 'certificate recipient synced');
    assert.equal(certRecipient, 'فيصل الغامدي');
    await cdp.click('#ws-panel-certs [data-cert-theme="heritage"]');
    const certVariant = await cdp.eval('document.querySelector("[data-cert-frame]")?.dataset.themeVariant || ""');
    assert.equal(certVariant, 'heritage', 'certificate theme must switch to heritage');

    // Tab 4: Blueprint stepper recalculates weights
    await cdp.click('.ws-play-tab[data-play-tab="blueprint"]');
    await cdp.waitFor('document.querySelector("#ws-panel-blueprint:not([hidden]) .ws-bp-step") !== null', 'Blueprint tab opened');
    const bpBefore = await cdp.eval('document.querySelector("[data-bp-summary]")?.textContent?.trim() || ""');
    await cdp.click('#ws-panel-blueprint .ws-bp-step[data-bp-unit="0"][data-bp-dir="1"]');
    const bpAfter = await cdp.waitFor(`(() => { const t = document.querySelector("[data-bp-summary]")?.textContent?.trim() || ""; return t && t !== ${JSON.stringify(bpBefore)} ? t : ""; })()`, 'blueprint stepper recalculated weights');

    // /wisaa/login full-viewport 50/50 split with 0 sidebar & 0 footer + working theme toggle
    await cdp.goto(origin + '/wisaa/login');
    const loginLayout = await cdp.waitFor(`(() => {
      const split = document.querySelector('.wlogin-split');
      const showcase = document.querySelector('.wlogin-showcase');
      const panel = document.querySelector('.wlogin-panel');
      if (!split || !showcase || !panel) return null;
      return {
        splitOk: split.getBoundingClientRect().width >= 1000,
        sidebarCount: document.querySelectorAll('.wisaa-sidebar').length,
        footerCount: document.querySelectorAll('footer.wisaa-footer, footer.wisaa-app-foot').length,
        hasThemeToggle: Boolean(document.getElementById('wisaa-theme-toggle')),
      };
    })()`, '/wisaa/login 50/50 split layout');
    assert.equal(loginLayout.splitOk, true, '/wisaa/login must render full-viewport 50/50 split');
    assert.equal(loginLayout.sidebarCount, 0, '/wisaa/login must have 0 sidebar');
    assert.equal(loginLayout.footerCount, 0, '/wisaa/login must have 0 footer');
    assert.equal(loginLayout.hasThemeToggle, true, '/wisaa/login must expose #wisaa-theme-toggle');
    const beforeTheme = await cdp.eval('document.documentElement.getAttribute("data-theme-mode") || ""');
    await cdp.click('#wisaa-theme-toggle');
    const afterTheme = await cdp.eval('document.documentElement.getAttribute("data-theme-mode") || ""');
    assert.notEqual(afterTheme, beforeTheme, '#wisaa-theme-toggle on /wisaa/login must toggle theme');
    await cdp.eval('window.WisaaTheme?.set("light")');

    return {liveSchool, omrScore, certRecipient, certVariant, bpChanged: bpBefore !== bpAfter, loginLayout};
  });

  // 10j. Agency Redesign: Tabbed Analytics, School Tamayoz DOCX, Hybrid AI/Bank Create (390px Sheet), Student Daily & BiDi/Docked Calc, 3D Flip WordLab
  await step('E2E-10j Agency workspaces: /analytics tabs+sample+certs, /school tamayoz .docx, /create AI+390px sheet, /student daily+BiDi calc, /language-lab 3D flip', async () => {
    // 1. /wisaa/analytics initial .wchart-preview-sample, auto-activating tabs, unclipped certs preview
    await cdp.goto(origin + '/wisaa/analytics');
    const sampleCharts = await cdp.waitFor(`(() => {
      const box = document.querySelector('.wchart-preview-sample');
      if (!box) return null;
      return box.querySelector('svg.wchart-donut-svg') && box.querySelector('svg.wchart-hist-svg') ? true : null;
    })()`, 'initial .wchart-preview-sample SVG charts on /wisaa/analytics');
    assert.equal(sampleCharts, true);
    await cdp.click('[data-ws-tabs="analytics"] .ws-tab-btn[data-tab-target="certs"]');
    await cdp.waitFor('document.querySelector("[data-ws-tabs=\\"analytics\\"] .ws-tab-panel[data-tab-id=\\"certs\\"]")?.classList.contains("is-active")', 'analytics certs tab activated');
    await cdp.fill('#cert-names', 'رهف العتيبي');
    await cdp.click('#cert-preview-btn');
    const certBox = await cdp.waitFor(`(() => {
      const f = document.querySelector('#cert-out iframe.wisaa-cert-frame');
      if (!f) return null;
      const r = f.getBoundingClientRect();
      return r.width >= 380 && r.height >= 240 ? {w: Math.round(r.width), h: Math.round(r.height)} : null;
    })()`, 'unclipped certificate preview iframe');

    // 2. /wisaa/school executive Nafes/Tamayoz Cockpit & POST /api/wisaa/school/tamayoz-export (.docx)
    await cdp.goto(origin + '/wisaa/school');
    const schoolUi = await cdp.waitFor(`(() => {
      const kpis = document.querySelectorAll('.wschool-kpi-grid > *').length;
      const heat = document.querySelectorAll('.wschool-heat-grid > *').length;
      const btn = document.getElementById('school-tamayoz-export-btn');
      return kpis >= 4 && heat >= 6 && btn ? {kpis, heat, hasExportBtn: true} : null;
    })()`, '/wisaa/school executive Nafes/Tamayoz cockpit');
    // Provision an active school membership for teacher-a via plan-owner QA flow (if not already a member)
    const meTeacher = await cdp.eval(`fetch('/api/wisaa/me', {credentials:'same-origin'}).then(r => r.json())`);
    const meClassroom = await cdp.eval(`fetch('/api/classroom/me', {credentials:'same-origin'}).then(r => r.json())`);
    let activeSchoolId = meTeacher?.memberships?.[0]?.schoolId || '';
    if (!activeSchoolId) {
      const qaHtml = await fetch(origin + '/qa-teacher.html').then(r => r.text());
      const nonce = /name="nonce" value="([^"]+)"/.exec(qaHtml)?.[1] || '';
      assert.ok(nonce, 'qa-teacher.html nonce required to provision test school');
      const ownerLogin = await fetch(origin + '/__local_teacher_qa/session', {
        method: 'POST', redirect: 'manual',
        headers: {'Content-Type': 'application/x-www-form-urlencoded', Origin: origin},
        body: `nonce=${encodeURIComponent(nonce)}&action=plan-owner`,
      });
      const ownerCookie = (ownerLogin.headers.getSetCookie ? ownerLogin.headers.getSetCookie() : [ownerLogin.headers.get('set-cookie') || '']).map(c => c.split(';')[0]).join('; ');
      const ownerMe = await fetch(origin + '/api/classroom/me', {headers: {Cookie: ownerCookie, Origin: origin}}).then(r => r.json());
      const ownerHeaders = {Cookie: ownerCookie, Origin: origin, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json', 'X-CSRF-Token': ownerMe.csrf};
      const sid = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
      const mkSch = await fetch(origin + '/api/classroom/school/schools', {
        method: 'POST', headers: ownerHeaders, body: JSON.stringify({id: sid, name: 'ابتدائية الأفق النموذجية'}),
      });
      assert.ok(mkSch.status === 200 || mkSch.status === 201, 'plan-owner school create failed: ' + mkSch.status);
      const grant = await fetch(origin + '/api/classroom/plans/school/' + sid, {
        method: 'PUT', headers: ownerHeaders,
        body: JSON.stringify({requestId: crypto.randomUUID().replaceAll('-', ''), action: 'activate', expectedVersion: 0, days: 30, seats: 3}),
      });
      assert.ok(grant.status === 200 || grant.status === 409, 'plan-owner school activate failed: ' + grant.status);
      const teacherEmail = meClassroom?.teacher?.email || meTeacher?.email || '';
      assert.ok(teacherEmail, 'teacher-a email required for school invite');
      const invRes = await fetch(origin + '/api/classroom/school/schools/' + sid + '/invites', {
        method: 'POST', headers: ownerHeaders, body: JSON.stringify({email: teacherEmail, role: 'director'}),
      });
      const invBody = await invRes.json();
      assert.ok(invRes.status === 200 || invRes.status === 201, 'school invite failed: ' + JSON.stringify(invBody));
      const joinOk = await cdp.eval(`(async () => {
        const meR = await fetch('/api/classroom/me', {credentials:'same-origin'}).then(r => r.json());
        const r = await fetch('/api/classroom/school/join', {
          method: 'POST', credentials: 'same-origin',
          headers: {'Content-Type': 'application/json', 'X-CSRF-Token': meR.csrf},
          body: JSON.stringify({id: ${JSON.stringify(invBody.id)}}),
        });
        return {status: r.status, text: await r.text()};
      })()`);
      assert.ok(joinOk.status === 200 || joinOk.status === 201, 'teacher-a school join failed: ' + JSON.stringify(joinOk));
      activeSchoolId = sid;
    }
    const tamayozDocx = await cdp.eval(`(async () => {
      const r = await fetch('/api/wisaa/school/tamayoz-export', {
        method: 'POST', credentials: 'same-origin',
        headers: {'X-Wisaa-Scope': ${JSON.stringify('school:' + activeSchoolId)}},
      });
      const ct = r.headers.get('content-type') || '';
      const buf = new Uint8Array(await r.arrayBuffer());
      return {status: r.status, ct, bytes: buf.byteLength, pk: buf[0] === 0x50 && buf[1] === 0x4b};
    })()`);
    assert.equal(tamayozDocx.status, 200, 'POST /api/wisaa/school/tamayoz-export must return 200 for school member: ' + JSON.stringify(tamayozDocx));
    assert.ok(tamayozDocx.ct.includes('wordprocessingml.document'), 'tamayoz-export must return DOCX MIME type');
    assert.equal(tamayozDocx.pk, true, 'tamayoz-export must return valid ZIP/DOCX magic bytes');
    assert.ok(tamayozDocx.bytes > 5000, 'tamayoz-export DOCX must be non-empty, got ' + tamayozDocx.bytes);

    // 3. /wisaa/create Step-1 #cw-fast-bank, POST /api/wisaa/content/generate & 390px stepper + bottom sheet
    await cdp.eval('sessionStorage.clear()');
    await cdp.goto(origin + '/wisaa/create');
    await cdp.waitFor('document.getElementById("cw-fast-bank") !== null', '#cw-fast-bank present on Step 1');
    const genRes = await cdp.eval(`(async () => {
      const r = await fetch('/api/wisaa/content/generate', {
        method: 'POST', credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({topic: 'الكسور المتكافئة', stage: 'primary', subject: 'math', count: 3})
      });
      const d = await r.json();
      return {status: r.status, ok: d.ok, count: Array.isArray(d.questions) ? d.questions.length : 0, source: d.source || ''};
    })()`);
    assert.equal(genRes.status, 200);
    assert.equal(genRes.ok, true);
    assert.ok(genRes.count >= 2, 'POST /api/wisaa/content/generate must return valid questions: ' + JSON.stringify(genRes));

    await cdp.send('Emulation.setDeviceMetricsOverride', {width: 390, height: 844, deviceScaleFactor: 1, mobile: true});
    try {
      await cdp.goto(origin + '/wisaa/create');
      await cdp.waitFor('document.getElementById("cw-mobile-preview-btn") !== null', '#cw-mobile-preview-btn on 390px');
      const mobileOverflow = await cdp.eval('Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)');
      assert.ok(mobileOverflow <= 2, '/wisaa/create 390px stepper must not overflow horizontally, got ' + mobileOverflow);
      await cdp.click('#cw-mobile-preview-btn');
      const sheetOpen = await cdp.waitFor('document.getElementById("cw-live-desk")?.classList.contains("is-sheet-open")', '#cw-mobile-preview-btn opens bottom sheet');
      assert.equal(sheetOpen, true);
      await cdp.pressKey({key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27});
      await cdp.waitFor('!document.getElementById("cw-live-desk")?.classList.contains("is-sheet-open")', 'Escape closes mobile A4 bottom sheet');
    } finally {
      await cdp.send('Emulation.setDeviceMetricsOverride', {width: 1280, height: 960, deviceScaleFactor: 1, mobile: false});
    }

    // 4. /wisaa/student #wstu-daily-mount playable 1-question challenge & /wisaa/model/:id/play BiDi + docked calculator
    await cdp.goto(origin + '/wisaa/student');
    await cdp.waitFor('document.querySelector("#wstu-daily-mount .wstu-daily-opt") !== null', '#wstu-daily-mount rendered');
    await cdp.click('#wstu-daily-mount .wstu-daily-opt');
    const dailyFb = await cdp.waitFor('document.querySelector("#wstu-daily-mount .wstu-daily-fb")?.textContent?.trim() || ""', 'student daily challenge instant feedback');
    assert.ok(dailyFb.length >= 6);

    await cdp.goto(origin + '/wisaa/model/nf-p6-math-12-1/play');
    const hasBidi = await cdp.waitFor('document.querySelector("#wc-play bdi[dir=\\"ltr\\"]") !== null', 'BiDi math <bdi dir="ltr"> rendered');
    assert.equal(hasBidi, true);
    await cdp.click('#wc-calc-toggle');
    const calcDocked = await cdp.waitFor('document.querySelector("#wc-calc-drawer.wcalc-drawer.is-docked:not([hidden])") !== null', 'docked .wcalc-drawer.is-docked opened');
    assert.equal(calcDocked, true);

    // 5. /wisaa/language-lab 1-line #wl-provenance-pill & 3D flip card #lab-fc-flip
    await cdp.goto(origin + '/wisaa/language-lab');
    const labMeta = await cdp.waitFor(`(() => {
      const pill = document.getElementById('wl-provenance-pill');
      const flip = document.getElementById('lab-fc-flip');
      if (!pill || !flip) return null;
      return {tier: pill.dataset.audioTier, pillH: Math.round(pill.getBoundingClientRect().height)};
    })()`, '1-line #wl-provenance-pill & #lab-fc-flip');
    assert.equal(labMeta.tier, 'tts_fallback');
    assert.ok(labMeta.pillH <= 48, '1-line #wl-provenance-pill must stay compact, got ' + labMeta.pillH);
    await cdp.click('#lab-fc-flip');
    const flipped = await cdp.waitFor('document.getElementById("lab-fc-flip-card")?.classList.contains("is-flipped")', '3D flip card toggled .is-flipped');
    assert.equal(flipped, true);

    return {certBox, schoolUi, tamayozBytes: tamayozDocx.bytes, genRes, hasBidi, calcDocked, labMeta, flipped};
  });

  // 10k. Unified Arabic Search across Catalog API, Hub API, Typos, Arabic Digits, Synonyms & Ctrl+K Command Palette
  await step('E2E-10k Unified Arabic Search (Arabic digits, grade precision, synonyms, typo tolerance & Ctrl+K palette)', async () => {
    const qGrade6 = await fetch(origin + '/api/wisaa/catalog/search?q=' + encodeURIComponent('٦')).then(r => r.json());
    assert.ok(Array.isArray(qGrade6.results) && qGrade6.results.length >= 1, 'catalog/search?q=٦ must return Grade 6 models');
    assert.ok(qGrade6.results.some(m => m.gradeId === 'p6'), 'q=٦ must match p6 models');

    const qMath6 = await fetch(origin + '/api/wisaa/catalog/search?q=' + encodeURIComponent('رياضيات 6')).then(r => r.json());
    assert.ok(Array.isArray(qMath6.results) && qMath6.results.length >= 1, 'catalog/search?q=رياضيات 6 must return results');
    assert.equal(qMath6.results[0].gradeId, 'p6', 'top match for رياضيات 6 must be Grade 6 (p6), got ' + qMath6.results[0]?.gradeId);
    assert.equal(qMath6.results[0].subject, 'math', 'top match for رياضيات 6 must be math');

    const qMath3Mid = await fetch(origin + '/api/wisaa/catalog/search?q=' + encodeURIComponent('رياضيات 3 متوسط')).then(r => r.json());
    assert.ok(Array.isArray(qMath3Mid.results) && qMath3Mid.results.length >= 1, 'catalog/search?q=رياضيات 3 متوسط must return results');
    assert.equal(qMath3Mid.results[0].gradeId, 'm3', 'top match for رياضيات 3 متوسط must be m3 (not p3), got ' + qMath3Mid.results[0]?.gradeId);

    const qSyn = await fetch(origin + '/api/wisaa/catalog/search?q=' + encodeURIComponent('الفترة الاولى')).then(r => r.json());
    assert.ok(Array.isArray(qSyn.results) && qSyn.results.length >= 1, 'synonym query الفترة الاولى must return models');

    const qTypo = await fetch(origin + '/api/wisaa/catalog/search?q=' + encodeURIComponent('الرياضايت')).then(r => r.json());
    assert.ok(Array.isArray(qTypo.results) && qTypo.results.length >= 1, 'typo query الرياضايت must return fuzzy matches');
    assert.ok(typeof qTypo.didYouMean === 'string' && qTypo.didYouMean.length > 0, 'typo query الرياضايت must return didYouMean suggestion');

    const hubPlan = await fetch(origin + '/api/wisaa/search?q=' + encodeURIComponent('خطة علاجية')).then(r => r.json());
    assert.ok(Array.isArray(hubPlan.results) && hubPlan.results.some(x => x.href === '/wisaa/analytics'), '/api/wisaa/search?q=خطة علاجية must return /wisaa/analytics');

    // Ctrl+K Command Palette with "نافس" & "٦" on /wisaa/home
    await cdp.goto(origin + '/wisaa/home');
    await cdp.waitFor('document.getElementById("wisaa-gsearch") !== null', 'command palette element');
    await cdp.pressKey({key: 'k', code: 'KeyK', modifiers: 2, windowsVirtualKeyCode: 75});
    await cdp.waitFor('document.getElementById("wisaa-gsearch")?.hidden === false', 'Ctrl+K dialog opened');
    await cdp.fill('#wisaa-gsearch-input', 'نافس');
    const palCount = await cdp.waitFor('(() => { const n = document.querySelectorAll("#wisaa-gsearch-results .wcmd-item").length; return n >= 2 ? n : 0; })()', 'Ctrl+K results for نافس');
    assert.ok(palCount >= 2, 'Ctrl+K palette for نافس must show >= 2 results, got ' + palCount);
    await cdp.fill('#wisaa-gsearch-input', '٦');
    const palGrade6 = await cdp.waitFor('(() => { const n = document.querySelectorAll("#wisaa-gsearch-results .wcmd-item").length; return n >= 2 ? n : 0; })()', 'Ctrl+K results for ٦');
    assert.ok(palGrade6 >= 2, 'Ctrl+K palette for ٦ must show >= 2 results, got ' + palGrade6);
    await cdp.pressKey({key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27});

    return {grade6Count: qGrade6.results.length, math6Top: qMath6.results[0].id, synCount: qSyn.results.length, typoDidYouMean: qTypo.didYouMean, hubResults: hubPlan.results.length, palCount, palGrade6};
  });

  // 10l. Publish-Readiness Outputs (Guest Tamayoz DOCX + Spoofed 403, Studio DOCX, Cert Print Fonts, OMR Print 100%, Cards A4, BiDi Math Sheet & Sitemap)
  await step('E2E-10l Outputs: Tamayoz guest 200 & spoof 403, Studio DOCX, Cert Print fonts, OMR Print 100%, Cards A4, BiDi math & sitemap.xml', async () => {
    // 1. Guest Tamayoz executive preview returns 200 valid DOCX; spoofed unauthorized X-Wisaa-School returns 403
    const guestTam = await fetch(origin + '/api/wisaa/school/tamayoz-export', {method: 'POST', headers: {Origin: origin}});
    assert.equal(guestTam.status, 200, 'guest POST /api/wisaa/school/tamayoz-export must return 200 executive preview DOCX');
    const guestBuf = new Uint8Array(await guestTam.arrayBuffer());
    assert.ok(guestBuf[0] === 0x50 && guestBuf[1] === 0x4b && guestBuf.byteLength > 4000, 'guest Tamayoz must return valid DOCX');

    const spoofTam = await fetch(origin + '/api/wisaa/school/tamayoz-export', {
      method: 'POST',
      headers: {Origin: origin, 'X-Wisaa-School': 'nonexistent-spoofed-school-999'},
    });
    assert.equal(spoofTam.status, 403, 'spoofed X-Wisaa-School must still return 403');

    // 2. Studio Word export (/api/wisaa/studio/export.docx)
    const studioDoc = await fetch(origin + '/api/wisaa/studio/export.docx', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Origin: origin},
      body: JSON.stringify({
        title: 'اختبار الكسور التجريبي',
        subject: 'الرياضيات',
        hdr: 'saudi',
        questions: [{type: 'mcq', stem: 'ما ناتج ٣/٤ ÷ ١/٢؟', options: ['٣/٨', '١ و١/٢', '٣/٢٠', '٢/٣'], correctIndex: 1}],
      }),
    });
    assert.equal(studioDoc.status, 200, 'POST /api/wisaa/studio/export.docx must return 200');
    const studioBuf = new Uint8Array(await studioDoc.arrayBuffer());
    assert.ok(studioBuf[0] === 0x50 && studioBuf[1] === 0x4b && studioBuf.byteLength > 5000, 'studio export must return valid DOCX');

    // 3. Certificate Print HTML has absolute origin fonts & zero <img>/<svg> by default
    const certPrint = await fetch(origin + '/api/wisaa/certificates/print', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Origin: origin},
      body: JSON.stringify({rows: [{name: 'عمر السبيعي', gender: 'm'}], template: {schoolName: 'مدرسة الأفق', title: 'شهادة تفوق', theme: 'sapphire'}}),
    });
    assert.equal(certPrint.status, 200);
    const certHtml = await certPrint.text();
    assert.ok(certHtml.includes(origin + '/fonts/arabic-400.woff2'), 'certificate print must embed absolute font origin URL');
    assert.ok(!/<img|<svg|<canvas|background-image/i.test(certHtml), 'default certificate print must remain image-free');

    // 4. OMR Print 100% scale banner & Classroom Cards A4 Print (4 per page)
    const omrPrint = await fetch(origin + '/api/wisaa/omr/print?questions=20&written=1&form=' + encodeURIComponent('أ'));
    assert.equal(omrPrint.status, 200, 'GET /api/wisaa/omr/print must return 200');
    const omrHtml = await omrPrint.text();
    assert.ok(omrHtml.includes('١٠٠٪') && omrHtml.includes('اسم الطالب:') && omrHtml.includes('OMR_LAYOUT_V1'), 'OMR print must include 100% scale notice, student name line & OMR_LAYOUT_V1');

    const omrPrint2 = await fetch(origin + '/api/wisaa/omr/print?questions=20&written=1&perPage=2&form=' + encodeURIComponent('أ'));
    assert.equal(omrPrint2.status, 200, 'GET /api/wisaa/omr/print?perPage=2 must return 200');
    assert.ok((omrPrint2.headers.get('permissions-policy') || '').includes('microphone=(self)'), 'Permissions-Policy must allow microphone=(self) for WordLab voice studio');
    const omrHtml2 = await omrPrint2.text();
    assert.ok(omrHtml2.includes('@page{size:297mm 210mm;margin:0}') && !omrHtml2.includes('@page { size: 210mm 297mm'), 'OMR 2-up print must stay A4 landscape without inner portrait <style> override');

    const cardsPrint = await fetch(origin + '/api/wisaa/live/cards.print?count=8');
    assert.equal(cardsPrint.status, 200, 'GET /api/wisaa/live/cards.print must return 200');
    const cardsHtml = await cardsPrint.text();
    assert.equal((cardsHtml.match(/class="cc-page/g) || []).length, 2, '8 classroom cards must paginate into 2 A4 pages (4 cards/page)');

    // 5. BiDi Math + Algebraic Fraction + 4col Options + Zero Hardcoded وزارة التعليم on A4 Sheet
    const sheetHtml = await fetch(origin + '/wisaa/model/ws-p6-math-final-1/sheet?noprint=1').then(r => r.text());
    assert.ok(!sheetHtml.includes('وزارة التعليم'), '/wisaa/model/.../sheet must NOT hardcode وزارة التعليم');
    assert.ok(sheetHtml.includes('<bdi class="w-math w-fexpr w-math-expr" dir="ltr">'), 'sheet must wrap full math fraction expression in <bdi dir="ltr">');
    assert.ok(/<span class="w-num">س<\/span><span class="w-den">(?:<span class="w-an" dir="ltr">)?٢٠/.test(sheetHtml), 'sheet must render algebraic fraction س/٢٠ as stacked fraction');
    assert.ok(!sheetHtml.includes('<span class="w-den">ساعة</span>'), 'sheet must NOT turn كم/ساعة unit into a stacked fraction');
    assert.ok(sheetHtml.includes('sh-opts--4col'), 'compact fraction options must stay in 4-column grid');

    // 6. Wisaa Sitemap XML
    const smRes = await fetch(origin + '/wisaa/sitemap.xml');
    assert.equal(smRes.status, 200, 'GET /wisaa/sitemap.xml must return 200');
    const smXml = await smRes.text();
    assert.ok(smXml.includes('<urlset') && smXml.includes('/wisaa/model/ws-p6-math-final-1'), 'sitemap.xml must list public Wisaa & model URLs');

    return {guestTamBytes: guestBuf.byteLength, studioBytes: studioBuf.byteLength, omrOk: true, cardsPages: 2, sheetBidiOk: true, sitemapBytes: smXml.length};
  });

  // 11. Zero native browser dialogs / uncaught JS exceptions / console errors / unexpected browser log errors / 5xx responses across the entire real-browser run
  await step('E2E-11 zero native dialogs, zero uncaught JS exceptions, zero console/CORS/CSP log errors, zero HTTP 5xx', async () => {
    const unexpectedLogs = cdp.browserLogs.filter(e => !(
      e.source === 'network' &&
      /status of 40[03]/.test(String(e.text || '')) &&
      /\/api\/wisaa\/(?:school\/lifecycle|catalog\/report)/.test(String(e.url || ''))
    ));
    assert.deepEqual(cdp.dialogs, [], 'Native browser dialogs fired: ' + JSON.stringify(cdp.dialogs));
    assert.deepEqual(cdp.exceptions, [], 'Uncaught JS exceptions: ' + JSON.stringify(cdp.exceptions));
    assert.deepEqual(cdp.consoleErrors, [], 'Console errors: ' + JSON.stringify(cdp.consoleErrors));
    assert.deepEqual(unexpectedLogs, [], 'Browser log errors (incl. CORS/CSP): ' + JSON.stringify(unexpectedLogs));
    assert.deepEqual(cdp.http5xx, [], 'HTTP 5xx responses: ' + JSON.stringify(cdp.http5xx));
    return {dialogs: 0, exceptions: 0, consoleErrors: 0, unexpectedBrowserLogs: 0, http5xx: 0};
  });
} finally {
  cdp?.close();
  try { browser?.kill(); } catch {}
  try { server?.kill(); } catch {}
  await sleep(300);
  await fs.rm(profileDir, {recursive: true, force: true}).catch(() => {});
}

const summary = {
  generatedAt: new Date().toISOString(),
  method: 'Real Chrome Headless CDP Interactive Browser E2E against dev-public81-draft.mjs --teacher-qa --plan-qa',
  totalSteps: steps.length,
  passedSteps: steps.filter(s => s.ok).length,
  failedSteps: steps.filter(s => !s.ok).length,
  steps,
};
await fs.writeFile(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify({suite: 'wisaa-browser-e2e', total: summary.totalSteps, passed: summary.passedSteps, failed: summary.failedSteps}));
if (summary.failedSteps > 0) process.exit(1);
