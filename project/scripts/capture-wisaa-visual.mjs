// Real Chrome CDP visual verification & screenshot capture for Wisa'a pages.
// Uses Emulation.setDeviceMetricsOverride so 360px and 390px viewports are exact on Windows
// (avoiding the OS minimum window width ~500px that --window-size hits), checks RTL direction,
// horizontal overflow (scrollWidth <= clientWidth + 2), console/page errors, and broken images.
// Usage: node scripts/capture-wisaa-visual.mjs <afterOrigin> [--strict]
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'docs/wisaa/evidence/visual-20261201-cdp');
const chrome = process.env.CHROME_BIN || process.env.NAFES_CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const args = process.argv.slice(2);
const strict = args.includes('--strict');
const afterOrigin = args.find(a => /^https?:\/\//i.test(a)) || 'http://127.0.0.1:8791';

const VIEWPORTS = [
  {name: '360', width: 360, height: 900, mobile: true},
  {name: '390', width: 390, height: 900, mobile: true},
  {name: '1280', width: 1280, height: 960, mobile: false},
];
const PAGES = [
  ['landing', '/wisaa'],
  ['hub', '/wisaa/home'],
  ['browse', '/wisaa/browse'],
  ['browse-subject', '/wisaa/browse/grade/p6/math'],
  ['category-nafes', '/wisaa/category/nafes'],
  ['category-qiyas', '/wisaa/category/qiyas'],
  ['category-qiyas-qudrat', '/wisaa/category/qiyas/qudrat'],
  ['category-finals', '/wisaa/category/finals'],
  ['category-central', '/wisaa/category/central'],
  ['browse-secondary', '/wisaa/browse/secondary'],
  ['blueprint', '/wisaa/blueprint'],
  ['builder', '/wisaa/builder'],
  ['initiatives', '/wisaa/initiatives'],
  ['initiative-reading', '/wisaa/initiative/init-reading-mystery'],
  ['initiative-water', '/wisaa/initiative/init-water-conservation'],
  ['review', '/wisaa/review'],
  ['teachers', '/wisaa/teachers'],
  ['model', '/wisaa/model/nf-p6-math-12-1'],
  ['model-print', '/wisaa/model/nf-p6-math-12-1/print'],
  ['model-play', '/wisaa/model/nf-p6-math-12-1/play'],
  ['model-play-exam', '/wisaa/model/ws-qdr-quant-1/play?mode=exam'],
  ['step-listening-exam', '/wisaa/model/ws-step-listening-1/play?mode=exam'],
  ['library', '/wisaa/library'],
  ['my', '/wisaa/my'],
  ['community', '/wisaa/community'],
  ['create', '/wisaa/create'],
  ['tools-hub', '/wisaa/tools'],
  ['pro', '/wisaa/pro'],
  ['about', '/wisaa/about'],
  ['contact', '/wisaa/contact'],
  ['login', '/wisaa/login'],
  ['lab-alphabet', '/wisaa/language-lab/alphabet'],
  ['lab-sounds', '/wisaa/language-lab/sounds'],
  ['lab-words', '/wisaa/language-lab/words'],
  ['learn', '/wisaa/learn'],
  ['exam', '/wisaa/exam'],
  ['family', '/wisaa/family'],
  ['studio', '/wisaa/studio'],
  ['grading', '/wisaa/grading'],
  ['analytics', '/wisaa/analytics'],
  ['reports', '/wisaa/reports'],
  ['tools', '/wisaa/teacher-tools'],
  ['lab', '/wisaa/language-lab'],
  ['lab-rounds', '/wisaa/language-lab/rounds'],
  ['live-host', '/wisaa/live/host'],
  ['live-join', '/wisaa/live/join'],
  ['live-display', '/wisaa/live/display'],
  ['student', '/wisaa/student'],
  ['school', '/wisaa/school'],
  ['admin', '/wisaa/admin'],
  ['privacy', '/wisaa/privacy'],
  ['terms', '/wisaa/terms'],
];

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

const sleep = ms => new Promise(r => setTimeout(r, ms));

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.pending = new Map();
    this.consoleErrors = [];
    this.exceptions = [];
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
        if (msg.method === 'Runtime.exceptionThrown') {
          const d = msg.params?.exceptionDetails || {};
          this.exceptions.push({text: d.text, description: d.exception?.description, url: d.url, line: d.lineNumber});
        } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
          const text = (msg.params.args || []).map(a => a.value ?? a.description ?? '').join(' ');
          this.consoleErrors.push(text);
        } else if (msg.method === 'Network.responseReceived') {
          const st = msg.params?.response?.status || 0;
          const u = msg.params?.response?.url || '';
          if (st >= 500) this.http5xx.push({status: st, url: u});
        }
      }
    });
  }
  resetErrors() {
    this.consoleErrors.length = 0;
    this.exceptions.length = 0;
    this.http5xx.length = 0;
  }
  snapshotErrors() {
    return {
      consoleErrors: [...this.consoleErrors],
      exceptions: [...this.exceptions],
      http5xx: [...this.http5xx],
    };
  }
  send(method, params = {}, timeoutMs = 25000) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, timeoutMs);
      this.pending.set(id, {resolve, reject, timer});
      this.ws.send(JSON.stringify({id, method, params}));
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

await fs.mkdir(outDir, {recursive: true});
const profileDir = path.join(root, '.sites-runtime', `wisaa-cdp-profile-${process.pid}`);
await fs.rm(profileDir, {recursive: true, force: true});
await fs.mkdir(profileDir, {recursive: true});
const cdpPort = await getFreePort();
const proc = spawn(chrome, [
  '--headless=new',
  '--disable-gpu',
  '--no-first-run',
  '--no-default-browser-check',
  '--hide-scrollbars',
  `--remote-debugging-port=${cdpPort}`,
  `--user-data-dir=${profileDir}`,
  'about:blank',
], {stdio: 'ignore'});

let cdp;
const results = [];
const failures = [];
try {
  cdp = await openCdp(cdpPort);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Network.enable');
  await cdp.send('Emulation.setDefaultBackgroundColorOverride', {color: {r: 255, g: 255, b: 255, a: 1}});

  for (const [name, p] of PAGES) {
    for (const vp of VIEWPORTS) {
      cdp.resetErrors();
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: 1,
        mobile: vp.mobile,
      });
      await cdp.send('Page.navigate', {url: afterOrigin + p});
      const readyDeadline = Date.now() + 4500;
      while (Date.now() < readyDeadline) {
        const chk = await cdp.send('Runtime.evaluate', {
          returnByValue: true,
          expression: `document.readyState === 'complete' && Boolean((document.querySelector('h1')?.textContent || '').trim())`,
        }).catch(() => null);
        if (chk?.result?.value) break;
        await sleep(120);
      }
      await sleep(340);
      const evalRes = await cdp.send('Runtime.evaluate', {
        returnByValue: true,
        expression: `(() => {
          const parseRgb = s => {
            const m = /rgba?\\(\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)(?:\\s*,\\s*([\\d.]+))?/.exec(s || '');
            if (!m) return null;
            const a = m[4] === undefined ? 1 : Number(m[4]);
            return a === 0 ? null : [+m[1], +m[2], +m[3]];
          };
          const effBg = node => {
            let cur = node;
            while (cur && cur.nodeType === 1) {
              const cs = getComputedStyle(cur);
              const rgb = parseRgb(cs.backgroundColor) || parseRgb(cs.backgroundImage);
              if (rgb) return rgb;
              cur = cur.parentElement;
            }
            return [255, 255, 255];
          };
          const lum = rgb => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]); };
          const ratio = (a, b) => { if (!a || !b) return 0; const l1 = lum(a), l2 = lum(b); return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100; };
          const isVis = el => {
            if (!el || el.hidden || el.closest('[hidden], .wisaa-sr-only')) return false;
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          };
          const vw = window.innerWidth;
          const cw = document.documentElement.clientWidth;
          const sw = Math.max(document.documentElement.scrollWidth || 0, document.body?.scrollWidth || 0);
          const overflowPx = Math.max(0, sw - cw);
          const dir = document.documentElement.dir || '';
          const h1s = [...document.querySelectorAll('h1')];
          const h1Count = h1s.length;
          const h1 = (h1s[0]?.textContent || '').trim();
          const brokenImgs = [...document.images].filter(i => i.complete && i.naturalWidth === 0).map(i => i.getAttribute('src') || '');
          const header = document.querySelector('header.wisaa-header');
          const headerH = header ? Math.round(header.getBoundingClientRect().height) : 0;
          const headerInner = document.querySelector('.wisaa-header-inner');
          const headerInnerH = headerInner ? Math.round(headerInner.getBoundingClientRect().height) : 0;
          const nav = document.querySelector('.wisaa-nav');
          const navOverflowPx = nav ? Math.max(0, nav.scrollWidth - nav.clientWidth) : 0;
          const brand = document.querySelector('.wisaa-brand-link');
          const brandBox = brand ? brand.getBoundingClientRect() : null;
          const lettersGrid = document.querySelector('.wisaa-letters-grid');
          const lettersDir = lettersGrid ? getComputedStyle(lettersGrid).direction : null;
          const stuckLoading = (document.getElementById('live-sessions-list')?.textContent || '').includes('جارٍ تحميل الجلسات');
          const bodyCs = getComputedStyle(document.body);
          const bodyContrast = ratio(parseRgb(bodyCs.color), effBg(document.body));
          const pBtn = [...document.querySelectorAll('.wisaa-btn-primary, .wisaa-btn--primary, .ws-btn-primary, .wc-btn-primary')].find(isVis) || null;
          const primaryBtnContrast = pBtn ? ratio(parseRgb(getComputedStyle(pBtn).color), effBg(pBtn)) : -1;
          let undersizedTargets = [];
          if (vw === 390) {
            const sel = 'button:not([disabled]), input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([disabled]), select:not([disabled]), a.wisaa-btn, a.wisaa-btn-primary, a.wisaa-btn-secondary, a.wisaa-btn-ghost, a.wisaa-icon-btn, a.wisaa-bnav-item, a.wc-btn, a.ws-btn, a.ws-btn-primary, .sp-doc-list a, .wisaa-chip, .wisaa-crumb-back, .wc-opt';
            for (const el of document.querySelectorAll(sel)) {
              if (!isVis(el) || el.classList.contains('wisaa-skip-link') || el.classList.contains('wisaa-link-btn') || el.classList.contains('wc-linkbtn')) continue;
              const r = el.getBoundingClientRect();
              if (r.height < 43.5) {
                undersizedTargets.push({tag: el.tagName.toLowerCase(), id: el.id || '', cls: String(el.className || '').slice(0, 60), text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30), w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10});
              }
            }
          }
          return {vw, cw, sw, overflowPx, dir, h1, h1Count, brokenImgs, headerH, headerInnerH, navOverflowPx, brandW: brandBox ? Math.round(brandBox.width) : 0, brandH: brandBox ? Math.round(brandBox.height) : 0, lettersDir, stuckLoading, bodyContrast, primaryBtnContrast, undersizedTargets};
        })()`,
      });
      const m = evalRes?.result?.value || {};
      const errs = cdp.snapshotErrors();
      const shotFile = path.join(outDir, `${name}-${vp.name}.png`);
      const shot = await cdp.send('Page.captureScreenshot', {format: 'png', captureBeyondViewport: false});
      await fs.writeFile(shotFile, Buffer.from(shot.data, 'base64'));
      if (['landing', 'hub', 'teachers', 'model', 'lab', 'blueprint', 'builder', 'initiatives', 'review', 'step-listening-exam'].includes(name) && vp.name === '1280') {
        const fullShot = await cdp.send('Page.captureScreenshot', {format: 'png', captureBeyondViewport: true});
        await fs.writeFile(path.join(outDir, `${name}-1280-full.png`), Buffer.from(fullShot.data, 'base64'));
      }
      const desktopSingleRow = vp.width >= 1200 ? (m.headerInnerH <= 76 && (m.navOverflowPx ?? 0) <= 2) : true;
      const lettersOk = name === 'lab' ? m.lettersDir === 'ltr' : true;
      const loadingOk = name === 'live-host' ? !m.stuckLoading : true;
      const contrastOk = (m.bodyContrast ?? 0) >= 7 && (m.primaryBtnContrast === -1 || (m.primaryBtnContrast ?? 0) >= 4.5);
      const touchOk = vp.name === '390' ? (m.undersizedTargets || []).length === 0 : true;
      const errsOk = !errs.consoleErrors.length && !errs.exceptions.length && !errs.http5xx.length;
      const ok = m.dir === 'rtl' && (m.overflowPx ?? 999) <= 2 && !(m.brokenImgs || []).length && Boolean(m.h1) && m.h1Count === 1 && desktopSingleRow && lettersOk && loadingOk && contrastOk && touchOk && errsOk;
      const entry = {page: p, viewport: vp.name, theme: 'light', ok, ...m, ...errs, screenshot: path.relative(root, shotFile)};
      results.push(entry);
      if (!ok) failures.push(entry);
    }
  }

  // Dark-mode visual & WCAG contrast checks across 27 primary & secondary workspaces at 1280px
  const DARK_PAGES = [
    ['landing', '/wisaa'],
    ['hub', '/wisaa/home'],
    ['create', '/wisaa/create'],
    ['studio', '/wisaa/studio'],
    ['grading', '/wisaa/grading'],
    ['analytics', '/wisaa/analytics'],
    ['reports', '/wisaa/reports'],
    ['library', '/wisaa/library'],
    ['tools', '/wisaa/teacher-tools'],
    ['blueprint', '/wisaa/blueprint'],
    ['builder', '/wisaa/builder'],
    ['browse', '/wisaa/browse'],
    ['model-play', '/wisaa/model/nf-p6-math-12-1/play'],
    ['student', '/wisaa/student'],
    ['school', '/wisaa/school'],
    ['admin', '/wisaa/admin'],
    ['live-host', '/wisaa/live/host'],
    ['live-join', '/wisaa/live/join'],
    ['live-display', '/wisaa/live/display'],
    ['lab', '/wisaa/language-lab'],
    ['initiatives', '/wisaa/initiatives'],
    ['pro', '/wisaa/pro'],
    ['family', '/wisaa/family'],
    ['login', '/wisaa/login'],
    ['teachers', '/wisaa/teachers'],
    ['review', '/wisaa/review'],
    ['learn', '/wisaa/learn'],
  ];
  await cdp.send('Emulation.setDeviceMetricsOverride', {width: 1280, height: 960, deviceScaleFactor: 1, mobile: false});
  for (const [name, p] of DARK_PAGES) {
    cdp.resetErrors();
    await cdp.send('Page.navigate', {url: afterOrigin + p});
    const darkReadyDeadline = Date.now() + 4500;
    while (Date.now() < darkReadyDeadline) {
      const chk = await cdp.send('Runtime.evaluate', {
        returnByValue: true,
        expression: `document.readyState === 'complete' && Boolean((document.querySelector('h1')?.textContent || '').trim())`,
      }).catch(() => null);
      if (chk?.result?.value) break;
      await sleep(120);
    }
    await sleep(350);
    await cdp.send('Runtime.evaluate', {
      expression: `(() => {
        if (document.documentElement.getAttribute('data-theme') !== 'dark') {
          const btn = document.getElementById('wisaa-theme-toggle');
          if (btn) btn.click();
          else document.documentElement.setAttribute('data-theme', 'dark');
        }
        if (document.documentElement.getAttribute('data-theme') !== 'dark') {
          document.documentElement.setAttribute('data-theme', 'dark');
        }
      })()`,
    });
    await sleep(400); // wait for 160ms CSS background transitions to complete
    const evalDark = await cdp.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const parseRgb = s => {
          const m = /rgba?\\(\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)(?:\\s*,\\s*([\\d.]+))?/.exec(s || '');
          if (!m) return null;
          const a = m[4] === undefined ? 1 : Number(m[4]);
          return a === 0 ? null : [+m[1], +m[2], +m[3]];
        };
        const effBg = node => {
          let cur = node;
          while (cur && cur.nodeType === 1) {
            const cs = getComputedStyle(cur);
            const rgb = parseRgb(cs.backgroundColor) || parseRgb(cs.backgroundImage);
            if (rgb) return rgb;
            cur = cur.parentElement;
          }
          return [9, 13, 22];
        };
        const lum = rgb => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]); };
        const ratio = (a, b) => { if (!a || !b) return 0; const l1 = lum(a), l2 = lum(b); return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100; };
        const isVis = el => {
          if (!el || el.hidden || el.closest('[hidden], .wisaa-sr-only')) return false;
          const cs = getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        };
        const btn = [...document.querySelectorAll('.wisaa-btn-primary, .wisaa-btn--primary, .ws-btn-primary, .wc-btn-primary')].find(isVis) || null;
        const primaryBtnContrast = btn ? ratio(parseRgb(getComputedStyle(btn).color), effBg(btn)) : -1;
        const fab = document.getElementById('wisaa-ai-fab');
        const fabVis = isVis(fab);
        const fabContrast = fabVis ? ratio(parseRgb(getComputedStyle(fab).color), effBg(fab)) : 99;
        const bodyCs = getComputedStyle(document.body);
        const bodyContrast = ratio(parseRgb(bodyCs.color), effBg(document.body));
        const sw = Math.max(document.documentElement.scrollWidth || 0, document.body?.scrollWidth || 0);
        const overflowPx = Math.max(0, sw - document.documentElement.clientWidth);
        const h1Count = document.querySelectorAll('h1').length;
        return {theme: document.documentElement.getAttribute('data-theme'), primaryBtnContrast, fabContrast, bodyContrast, overflowPx, h1Count};
      })()`,
    });
    const m = evalDark?.result?.value || {};
    const errs = cdp.snapshotErrors();
    const shotFile = path.join(outDir, `${name}-1280-dark.png`);
    const shot = await cdp.send('Page.captureScreenshot', {format: 'png', captureBeyondViewport: false});
    await fs.writeFile(shotFile, Buffer.from(shot.data, 'base64'));
    const errsOk = !errs.consoleErrors.length && !errs.exceptions.length && !errs.http5xx.length;
    const ok = m.theme === 'dark' && m.overflowPx <= 2 && m.h1Count === 1 && (m.primaryBtnContrast === -1 || m.primaryBtnContrast >= 4.5) && m.fabContrast >= 4.5 && m.bodyContrast >= 7 && errsOk;
    const entry = {page: p, viewport: '1280', theme: 'dark', ok, ...m, ...errs, screenshot: path.relative(root, shotFile)};
    results.push(entry);
    if (!ok) failures.push(entry);
  }
} finally {
  cdp?.close();
  try { proc.kill(); } catch {}
  await sleep(300);
  await fs.rm(profileDir, {recursive: true, force: true}).catch(() => {});
}

const summary = {
  generatedAt: new Date().toISOString(),
  method: 'Chrome Headless CDP Emulation.setDeviceMetricsOverride',
  afterOrigin,
  totalChecks: results.length,
  passedChecks: results.filter(r => r.ok).length,
  failedChecks: failures.length,
  results,
};
await fs.writeFile(path.join(outDir, 'manifest.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify({totalChecks: summary.totalChecks, passedChecks: summary.passedChecks, failedChecks: summary.failedChecks, outDir}));
if (strict && failures.length) {
  console.error('VISUAL FAILURES:', JSON.stringify(failures, null, 2));
  process.exit(1);
}
