// Opaque-box real-browser E2E & Visual Verification Suite (Tier 1-4)
// Zero-dependency Node 24+ ESM script driving headless Chrome via CDP against scripts/dev-public81-draft.mjs.
//
// Usage:
//   node scripts/check-visual-e2e.mjs [--baseline] [--no-build] [--port PORT] [--cdp-port PORT] [--out-dir DIR]
//
// Flags:
//   --baseline    Run full sweep, save summary.json & screenshots, exit 0 if harness ran cleanly
//                 (strict mode without --baseline exits non-zero on any assertion/threshold failure).
//   --no-build    Skip build-public81-draft.mjs and reuse existing dist/public-draft.
//   --port N      Local dev server port (default: 8821).
//   --cdp-port N  Chrome remote debugging port (default: 9251).
//   --out-dir D   Output root (default: .sites-runtime/visual-e2e-20261127).

import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import zlib from 'node:zlib';
import {spawn, spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

const projectRoot = path.resolve(import.meta.dirname, '..');
const argv = process.argv.slice(2);

if (argv.includes('--help') || argv.includes('-h')) {
  console.log(`Usage: node scripts/check-visual-e2e.mjs [--baseline] [--no-build] [--port PORT] [--cdp-port PORT] [--out-dir DIR]`);
  process.exit(0);
}

function readArg(flag, fallback) {
  const eq = argv.find(a => a.startsWith(flag + '='));
  if (eq) return eq.slice(flag.length + 1);
  const idx = argv.indexOf(flag);
  if (idx >= 0 && argv[idx + 1] && !argv[idx + 1].startsWith('--')) return argv[idx + 1];
  return fallback;
}

const baselineMode = argv.includes('--baseline');
const noBuild = argv.includes('--no-build');
const explicitPort = readArg('--port', process.env.NAFES_E2E_PORT || '');
const explicitCdpPort = readArg('--cdp-port', process.env.NAFES_E2E_CDP_PORT || '');
const FORBIDDEN_PORTS = new Set([8788]);

function getFreePort(exclude = FORBIDDEN_PORTS) {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const chosen = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => {
        if (!chosen || exclude.has(chosen)) {
          resolve(getFreePort(exclude));
        } else {
          resolve(chosen);
        }
      });
    });
  });
}

const outDir = path.resolve(projectRoot, readArg('--out-dir', path.join('.sites-runtime', 'visual-e2e-20261127')));
const screenshotsDir = path.join(outDir, 'screenshots');
const downloadsDir = path.join(outDir, 'downloads');
const fixturesDir = path.join(outDir, 'fixtures');
const profileDir = path.join(outDir, `.chrome-profile-${process.pid}`);
const chromePath = process.env.NAFES_CHROME_PATH || process.env.CHROME_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const DESKTOP_VIEWPORTS = [
  {name: 'desktop-1440', width: 1440, height: 900, mobile: false},
  {name: 'desktop-1280', width: 1280, height: 800, mobile: false},
];
const MOBILE_VIEWPORTS = [
  {name: 'mobile-360', width: 360, height: 800, mobile: true},
  {name: 'mobile-390', width: 390, height: 844, mobile: true},
];
const ALL_VIEWPORTS = [...DESKTOP_VIEWPORTS, ...MOBILE_VIEWPORTS];
const THEMES = ['light', 'dark'];

const THRESHOLDS = {
  overflowPxMax: 2,
  clsMax: 0.1,
  mobileHeaderHMax: 150,
};

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function safeName(value) {
  return String(value || 'file').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 120);
}

// Create a valid 16x16 RGBA PNG fixture in pure Node (zero dependencies)
function createMinimalPng(width = 16, height = 16) {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[n] = c >>> 0;
  }
  const crc32 = buf => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 4, 'ascii');
    data.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x++) {
      const p = row + 1 + x * 4;
      raw[p] = 21; raw[p + 1] = 102; raw[p + 2] = 116; raw[p + 3] = 255;
    }
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function detectNativePdfCapability() {
  const playwrightModule = process.env.NAFES_PLAYWRIGHT_MODULE || '';
  const exePath = process.env.CHROME_BIN || process.env.NAFES_CHROME_PATH || '';
  try {
    const specifier = playwrightModule && (path.isAbsolute(playwrightModule) || /^[A-Za-z]:[\\/]/.test(playwrightModule))
      ? pathToFileURL(playwrightModule).href
      : playwrightModule || 'playwright-core';
    const mod = await import(specifier);
    const chromium = mod.chromium || mod.default?.chromium;
    if (typeof chromium?.launch !== 'function') return {enabled: false, reason: 'playwright_chromium_missing'};
    const resolvedExe = exePath || chromium.executablePath();
    await fs.access(resolvedExe);
    return {enabled: true, reason: 'playwright_available'};
  } catch {
    return {enabled: false, reason: 'playwright_unavailable'};
  }
}

function killProcessTree(proc) {
  if (!proc || !proc.pid) return;
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], {stdio: 'ignore'});
    } else {
      proc.kill('SIGKILL');
    }
  } catch {}
}

async function waitForHttp(url, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return res;
    } catch {}
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class BrowserCdp {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.closed = false;
    this.pending = new Map();
    this.listeners = [];
    ws.addEventListener('message', ev => {
      let msg;
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (msg.id && this.pending.has(msg.id)) {
        const entry = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        clearTimeout(entry.timer);
        if (msg.error) entry.reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else entry.resolve(msg.result);
      } else if (msg.method) {
        for (const entry of [...this.listeners]) {
          if (entry.method === msg.method && (entry.sessionId === undefined || entry.sessionId === msg.sessionId)) {
            entry.fn(msg.params, msg.sessionId);
          }
        }
      }
    });
    ws.addEventListener('close', ev => {
      this.rejectAllPending(new Error(`CDP WebSocket closed (code=${ev?.code ?? 'unknown'})`));
    });
    ws.addEventListener('error', ev => {
      this.rejectAllPending(new Error(`CDP WebSocket error: ${ev?.message || 'socket error'}`));
    });
  }
  rejectAllPending(reason) {
    this.closed = true;
    const err = reason instanceof Error ? reason : new Error(String(reason || 'CDP WebSocket closed'));
    for (const [id, entry] of this.pending.entries()) {
      this.pending.delete(id);
      clearTimeout(entry.timer);
      entry.reject(err);
    }
  }
  send(method, params = {}, sessionId = undefined, timeoutMs = 30000) {
    if (this.closed || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`CDP WebSocket not open for ${method}`));
    }
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP timeout (${timeoutMs}ms) on ${method}`));
        }
      }, timeoutMs);
      this.pending.set(id, {resolve, reject, timer});
      const payload = sessionId ? {id, method, params, sessionId} : {id, method, params};
      try {
        this.ws.send(JSON.stringify(payload));
      } catch (err) {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          clearTimeout(timer);
        }
        reject(err);
      }
    });
  }
  on(method, fn, sessionId = undefined) {
    const entry = {method, fn, sessionId};
    this.listeners.push(entry);
    return () => {
      this.listeners = this.listeners.filter(item => item !== entry);
    };
  }
}

const VITALS_INIT_SCRIPT = `(() => {
  const vitals = { lcpMs: null, cls: 0, shifts: 0 };
  Object.defineProperty(window, '__nafesE2EVitals', { value: vitals, enumerable: false, configurable: true });
  try {
    let sessionValue = 0, sessionEntries = [];
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        if (entry.hadRecentInput) continue;
        const first = sessionEntries[0], last = sessionEntries[sessionEntries.length - 1];
        if (sessionValue && last && first && (entry.startTime - last.startTime < 1000) && (entry.startTime - first.startTime < 5000)) {
          sessionValue += entry.value;
          sessionEntries.push(entry);
        } else {
          sessionValue = entry.value;
          sessionEntries = [entry];
        }
        if (sessionValue > vitals.cls) vitals.cls = Number(sessionValue.toFixed(4));
        vitals.shifts++;
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch {}
  try {
    new PerformanceObserver(list => {
      const entries = list.getEntries();
      if (entries.length) vitals.lcpMs = Math.round(entries[entries.length - 1].startTime);
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  } catch {}
})();`;

const PAGE_AUDIT_PROBE = `(() => {
  const vw = window.innerWidth;
  const docW = Math.max(document.documentElement.scrollWidth || 0, document.body?.scrollWidth || 0);
  const overflowPx = Math.max(0, docW - document.documentElement.clientWidth);
  const dir = document.documentElement.dir || '';
  const theme = document.documentElement.dataset.theme || 'light';
  const title = document.title || '';
  const h1 = (document.querySelector('h1')?.textContent || '').trim().slice(0, 120);
  const headerEl = document.querySelector('header.site-header, header.nafs-shell-header, header.top, header.card-masthead');
  const headerH = headerEl ? Math.round(headerEl.getBoundingClientRect().height) : 0;
  const qaBannerEl = document.querySelector('.nafs-local-qa-banner');
  const qaBannerH = qaBannerEl ? Math.round(qaBannerEl.getBoundingClientRect().height) : 0;

  const isVisible = el => {
    if (!el || el.hidden) return false;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  };

  // Raw leak tokens
  const rawTokens = [];
  const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const el = node.parentElement;
    if (!el || ['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT'].includes(el.tagName)) continue;
    const txt = (node.data || '').trim();
    if (!txt) continue;
    if (/\\b(undefined|NaN|\\[object Object\\])\\b/.test(txt) && isVisible(el)) {
      if (rawTokens.length < 10) rawTokens.push(txt.slice(0, 100));
    }
  }

  // Broken visible images
  const brokenImages = [];
  for (const img of document.images) {
    if (img.complete && img.naturalWidth === 0 && isVisible(img)) {
      brokenImages.push((img.getAttribute('src') || img.src || '').slice(0, 120));
    }
  }

  // BiDi wrapping diagnostic: mixed LTR codes in RTL text not wrapped in <bdi> / dir="ltr" / direction:ltr
  const bidiUnwrapped = [];
  const bidiRe = /([RMS][369٣٦٩]-[\\d٠-٩]{2}|[\\d٠-٩]+(?:-[\\d٠-٩]+){2,})/g;
  const hasLtrIsolation = el => {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      if (cur.tagName === 'BDI') return true;
      const d = (cur.getAttribute('dir') || '').toLowerCase();
      if (d === 'ltr') return true;
      const cs = getComputedStyle(cur);
      if (cs.direction === 'ltr' && /isolate|bidi-override|plaintext/.test(cs.unicodeBidi || '')) return true;
      if (cur.hasAttribute('data-no-localize')) {
        // Check if it also provides LTR isolation
        if (cs.direction === 'ltr') return true;
      }
      cur = cur.parentElement;
    }
    return false;
  };
  const bidiWalker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
  while (bidiWalker.nextNode()) {
    const node = bidiWalker.currentNode;
    const el = node.parentElement;
    if (!el || ['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'CODE', 'PRE'].includes(el.tagName)) continue;
    const txt = node.data || '';
    const matches = txt.match(bidiRe);
    if (!matches || !isVisible(el)) continue;
    // Only flag if inside RTL context (contains Arabic or RTL parent without LTR isolation)
    const hasArabic = /[\\u0600-\\u06FF]/.test(txt) || /[\\u0600-\\u06FF]/.test(el.textContent || '');
    if (hasArabic && !hasLtrIsolation(el)) {
      if (bidiUnwrapped.length < 10) {
        bidiUnwrapped.push({
          tokens: matches.slice(0, 3),
          tag: el.tagName.toLowerCase(),
          className: (typeof el.className === 'string' ? el.className : '').slice(0, 60),
          sample: txt.trim().slice(0, 80),
        });
      }
    }
  }

  // Smart FAB check
  const fab = document.getElementById('nafsSmartAssistantFab');
  const fabInfo = fab ? { present: true, hidden: !!fab.hidden, visible: isVisible(fab) } : { present: false, hidden: null, visible: false };

  // Vitals + Navigation timing
  const nav = performance.getEntriesByType('navigation')[0];
  const vitals = window.__nafesE2EVitals || { lcpMs: null, cls: 0, shifts: 0 };
  const loadMs = nav ? Math.round(nav.loadEventEnd || nav.domComplete || nav.responseEnd || 0) : null;

  return {
    href: location.href,
    vw,
    dir,
    theme,
    title,
    h1,
    overflowPx,
    headerH,
    qaBannerH,
    rawTokens,
    brokenImages,
    bidiUnwrapped,
    fab: fabInfo,
    cls: vitals.cls,
    clsShifts: vitals.shifts,
    lcpMs: vitals.lcpMs,
    loadMs,
    navStatus: nav?.responseStatus ?? null,
  };
})()`;

function buildContrastProbe(selectors) {
  return `((selectors) => {
    const parseColor = str => {
      if (!str || str === 'none' || str === 'transparent') return null;
      const s = str.trim();
      const mRgb = /^rgba?\\(\\s*([0-9.]+%?)\\s*[,\\s]\\s*([0-9.]+%?)\\s*[,\\s]\\s*([0-9.]+%?)(?:\\s*[,/]\\s*([0-9.]+%?))?\\s*\\)$/i.exec(s);
      if (mRgb) {
        const ch = v => v.endsWith('%') ? Math.max(0, Math.min(1, parseFloat(v) / 100)) : Math.max(0, Math.min(1, parseFloat(v) / 255));
        const a = mRgb[4] !== undefined ? (mRgb[4].endsWith('%') ? parseFloat(mRgb[4]) / 100 : parseFloat(mRgb[4])) : 1;
        return { r: ch(mRgb[1]), g: ch(mRgb[2]), b: ch(mRgb[3]), a: Math.max(0, Math.min(1, a)) };
      }
      const mSrgb = /^color\\(\\s*srgb\\s+([0-9.eE+-]+%?)\\s+([0-9.eE+-]+%?)\\s+([0-9.eE+-]+%?)(?:\\s*\\/\\s*([0-9.eE+-]+%?))?\\s*\\)$/i.exec(s);
      if (mSrgb) {
        const ch = v => v.endsWith('%') ? Math.max(0, Math.min(1, parseFloat(v) / 100)) : Math.max(0, Math.min(1, parseFloat(v)));
        const a = mSrgb[4] !== undefined ? (mSrgb[4].endsWith('%') ? parseFloat(mSrgb[4]) / 100 : parseFloat(mSrgb[4])) : 1;
        return { r: ch(mSrgb[1]), g: ch(mSrgb[2]), b: ch(mSrgb[3]), a: Math.max(0, Math.min(1, a)) };
      }
      return null;
    };

    const compositeOver = (fg, bg) => {
      const a = fg.a;
      return {
        r: fg.r * a + bg.r * (1 - a),
        g: fg.g * a + bg.g * (1 - a),
        b: fg.b * a + bg.b * (1 - a),
        a: 1,
      };
    };

    const extractGradientStops = bgImage => {
      if (!bgImage || bgImage === 'none' || !/gradient\\(/i.test(bgImage)) return [];
      const tokens = bgImage.match(/rgba?\\([^)]+\\)|color\\(\\s*srgb\\s+[^)]+\\)/gi) || [];
      return tokens.map(parseColor).filter(Boolean);
    };

    const toLinear = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    const luminance = c => 0.2126 * toLinear(c.r) + 0.7152 * toLinear(c.g) + 0.0722 * toLinear(c.b);
    const contrastRatio = (c1, c2) => {
      const l1 = luminance(c1);
      const l2 = luminance(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const fmtRgb = c => 'rgb(' + Math.round(c.r * 255) + ', ' + Math.round(c.g * 255) + ', ' + Math.round(c.b * 255) + ')';

    const resolveBackgroundCandidates = el => {
      const chain = [];
      let cur = el;
      while (cur && cur.nodeType === 1) {
        chain.push(cur);
        cur = cur.parentElement;
      }
      chain.reverse();
      let candidates = [{ r: 1, g: 1, b: 1, a: 1 }];
      for (const node of chain) {
        const cs = getComputedStyle(node);
        const bg = parseColor(cs.backgroundColor);
        if (bg && bg.a > 0) {
          if (bg.a >= 0.999) {
            candidates = [{ r: bg.r, g: bg.g, b: bg.b, a: 1 }];
          } else {
            candidates = candidates.map(base => compositeOver(bg, base));
          }
        }
        if ((!bg || bg.a === 0) && cs.backgroundImage && /gradient\\(/i.test(cs.backgroundImage)) {
          const stops = extractGradientStops(cs.backgroundImage);
          if (stops.length > 0) {
            const next = [];
            for (const stop of stops) {
              for (const base of candidates) {
                next.push(stop.a >= 0.999 ? { r: stop.r, g: stop.g, b: stop.b, a: 1 } : compositeOver(stop, base));
              }
            }
            if (next.length > 0) candidates = next.slice(0, 12);
          }
        }
      }
      return candidates;
    };

    const isVisibleElement = el => {
      if (!el || el.hidden || el.closest('[hidden]')) return false;
      if (el.closest('.np-reference-transcript')) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      if (Number(cs.opacity) < 0.05) return false;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      if (r.width <= 1 && r.height <= 1 && cs.overflow === 'hidden') return false;
      return true;
    };

    const seen = new Set();
    const selectorCounts = {};
    const violations = [];
    let checkedCount = 0;
    let minRatioObserved = null;

    for (const sel of selectors) {
      const nodes = [...document.querySelectorAll(sel)];
      let selChecked = 0;
      for (const el of nodes) {
        if (seen.has(el)) continue;
        if (!isVisibleElement(el)) continue;
        const txt = (el.textContent || '').replace(/\\s+/g, ' ').trim();
        if (!txt) continue;
        const cs = getComputedStyle(el);
        const fg = parseColor(cs.color);
        if (!fg || fg.a < 0.05) continue;

        seen.add(el);
        selChecked++;
        checkedCount++;

        const bgCandidates = resolveBackgroundCandidates(el);
        let worstRatio = Infinity;
        let worstBg = bgCandidates[0];
        let worstFg = fg;
        for (const bg of bgCandidates) {
          const effFg = fg.a >= 0.999 ? fg : compositeOver(fg, bg);
          const ratio = contrastRatio(effFg, bg);
          if (ratio < worstRatio) {
            worstRatio = ratio;
            worstBg = bg;
            worstFg = effFg;
          }
        }

        const fontSize = parseFloat(cs.fontSize) || 16;
        const fontWeight = cs.fontWeight === 'bold' ? 700 : cs.fontWeight === 'normal' ? 400 : (parseFloat(cs.fontWeight) || 400);
        const isLarge = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
        const minRatio = isLarge ? 3.0 : 4.5;

        if (minRatioObserved === null || worstRatio < minRatioObserved) {
          minRatioObserved = Number(worstRatio.toFixed(2));
        }

        if (worstRatio < minRatio) {
          if (violations.length < 25) {
            violations.push({
              selector: sel,
              tag: el.tagName.toLowerCase(),
              className: (typeof el.className === 'string' ? el.className : '').slice(0, 80),
              text: txt.slice(0, 60),
              ratio: Number(worstRatio.toFixed(2)),
              minRatio,
              fg: fmtRgb(worstFg),
              bg: fmtRgb(worstBg),
              fontSize: Math.round(fontSize * 10) / 10,
              fontWeight,
            });
          }
        }
      }
      selectorCounts[sel] = selChecked;
    }

    return {
      theme: document.documentElement.dataset.theme || '',
      checkedCount,
      minRatioObserved,
      selectorCounts,
      violations,
      passed: checkedCount > 0 && violations.length === 0,
    };
  })(${JSON.stringify(selectors)})`;
}

function isRecoverableCdpError(err) {
  const msg = String(err?.message || err || '');
  return /CDP timeout|Target closed|Session closed|Inspected target navigated or closed|Detached|Cannot find context with specified id|No target with given id|Execution context was destroyed|WebSocket not open/i.test(msg);
}

async function main() {
  const startedAt = Date.now();
  await fs.access(chromePath).catch(() => {
    throw new Error(`Chrome binary not found at ${chromePath}. Set NAFES_CHROME_PATH.`);
  });

  const port = explicitPort ? Number(explicitPort) : await getFreePort(FORBIDDEN_PORTS);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || FORBIDDEN_PORTS.has(port)) {
    throw new Error(`Invalid or forbidden E2E server port: ${port} (port 8788 is excluded)`);
  }
  const cdpPort = explicitCdpPort ? Number(explicitCdpPort) : await getFreePort(new Set([...FORBIDDEN_PORTS, port]));
  if (!Number.isInteger(cdpPort) || cdpPort < 1 || cdpPort > 65535 || cdpPort === port) {
    throw new Error(`Invalid CDP port: ${cdpPort}`);
  }
  const origin = `http://127.0.0.1:${port}`;

  await fs.rm(outDir, {recursive: true, force: true, maxRetries: 4, retryDelay: 200});
  await fs.mkdir(screenshotsDir, {recursive: true});
  await fs.mkdir(downloadsDir, {recursive: true});
  await fs.mkdir(fixturesDir, {recursive: true});

  const samplePngPath = path.join(fixturesDir, 'sample-work.png');
  await fs.writeFile(samplePngPath, createMinimalPng(16, 16));

  const nativeProbe = await detectNativePdfCapability();
  const nativePdfEnabled = nativeProbe.enabled;

  const serverArgs = [
    path.join(projectRoot, 'scripts', 'dev-public81-draft.mjs'),
    '--host', '127.0.0.1',
    '--port', String(port),
    '--teacher-qa',
    '--plan-qa',
    '--activation-qa',
    '--teacher-bank-qa',
    '--mobile-qa',
    '--qa-origin', origin,
  ];
  if (noBuild) serverArgs.push('--no-build');
  if (nativePdfEnabled) serverArgs.push('--native-pdf');

  let serverProc = null;
  let chromeProc = null;
  let browserCdp = null;
  let shuttingDown = false;

  const cleanup = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    try { browserCdp?.ws?.close(); } catch {}
    killProcessTree(chromeProc);
    killProcessTree(serverProc);
    await sleep(400);
    await fs.rm(profileDir, {recursive: true, force: true, maxRetries: 8, retryDelay: 250}).catch(() => {});
  };

  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.once(sig, () => {
      void cleanup().finally(() => process.exit(130));
    });
  }

  const summary = {
    startedAt: new Date(startedAt).toISOString(),
    mode: baselineMode ? 'baseline' : 'strict',
    origin,
    port,
    nativePdfEnabled,
    nativePdfReason: nativeProbe.reason,
    thresholds: THRESHOLDS,
    serverStartupMs: null,
    tier1Screens: [],
    tier2Flows: [],
    tier3Flows: [],
    tier4Checks: [],
    downloads: [],
    darkModeContrast: [],
    diagnostics: {
      consoleErrors: [],
      runtimeExceptions: [],
      logErrors: [],
      networkErrors: [],
      guestAuthProbes401: [],
      bidiFindings: [],
      suggestionsRoadmap: null,
    },
    counts: {
      tier1Total: 0,
      tier1Passed: 0,
      tier1ThresholdBreaches: 0,
      tier2Total: 0,
      tier2Passed: 0,
      tier3Total: 0,
      tier3Passed: 0,
      tier4Total: 0,
      tier4Passed: 0,
      downloadsVerified: 0,
      assertionFailures: 0,
      thresholdFailures: 0,
    },
    durationMs: 0,
    passed: false,
  };

  const dlState = {
    seq: 0,
    active: new Map(),
    waiters: [],
  };

  try {
    const serverStartTs = Date.now();
    serverProc = spawn(process.execPath, serverArgs, {
      cwd: projectRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let serverStdout = '';
    let serverStderr = '';
    const readyPromise = new Promise((resolve, reject) => {
      let buffer = '';
      serverProc.stdout.on('data', chunk => {
        const str = chunk.toString('utf8');
        serverStdout += str;
        buffer += str;
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('{')) continue;
          try {
            const parsed = JSON.parse(trimmed);
            if (parsed.localDraft === true) resolve(parsed);
          } catch {}
        }
      });
      serverProc.stderr.on('data', chunk => { serverStderr += chunk.toString('utf8'); });
      serverProc.once('exit', code => {
        reject(new Error(`dev-public81-draft exited prematurely with code ${code}\nSTDOUT:\n${serverStdout.slice(-1500)}\nSTDERR:\n${serverStderr.slice(-1500)}`));
      });
    });

    await Promise.race([
      readyPromise,
      sleep(noBuild ? 90000 : 240000).then(() => { throw new Error('Timed out waiting for dev-public81-draft readiness JSON'); }),
    ]);
    await waitForHttp(`${origin}/api/classroom/status`, 15000);
    summary.serverStartupMs = Date.now() - serverStartTs;

    chromeProc = spawn(chromePath, [
      '--headless=new',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--hide-scrollbars',
      'about:blank',
    ], {stdio: 'ignore'});

    const versionInfo = await (await waitForHttp(`http://127.0.0.1:${cdpPort}/json/version`, 30000)).json();
    const ws = new WebSocket(versionInfo.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, {once: true});
      ws.addEventListener('error', err => reject(new Error(`CDP WebSocket error: ${err?.message || 'failed'}`)), {once: true});
    });
    browserCdp = new BrowserCdp(ws);

    browserCdp.on('Browser.downloadWillBegin', params => {
      dlState.active.set(params.guid, {
        guid: params.guid,
        suggestedFilename: params.suggestedFilename || `download-${++dlState.seq}`,
        url: params.url,
        state: 'inProgress',
      });
    });

    browserCdp.on('Browser.downloadProgress', async params => {
      const rec = dlState.active.get(params.guid) || {guid: params.guid, suggestedFilename: `download-${++dlState.seq}`};
      rec.state = params.state;
      rec.totalBytes = params.totalBytes;
      rec.receivedBytes = params.receivedBytes;
      dlState.active.set(params.guid, rec);
      if (params.state === 'completed' || params.state === 'canceled') {
        for (const w of [...dlState.waiters]) w(rec);
      }
    });

    async function createContextSession(roleName) {
      const {browserContextId} = await browserCdp.send('Target.createBrowserContext');
      await browserCdp.send('Browser.setDownloadBehavior', {
        behavior: 'allowAndName',
        downloadPath: downloadsDir,
        browserContextId,
        eventsEnabled: true,
      });

      async function initTargetDomains(sid) {
        await browserCdp.send('Page.enable', {}, sid);
        await browserCdp.send('Runtime.enable', {}, sid);
        await browserCdp.send('Log.enable', {}, sid);
        await browserCdp.send('Network.enable', {}, sid);
        await browserCdp.send('DOM.enable', {}, sid);
        await browserCdp.send('Page.addScriptToEvaluateOnNewDocument', {source: VITALS_INIT_SCRIPT}, sid);
      }

      const {targetId: initialTargetId} = await browserCdp.send('Target.createTarget', {url: 'about:blank', browserContextId});
      const {sessionId: initialSessionId} = await browserCdp.send('Target.attachToTarget', {targetId: initialTargetId, flatten: true});

      const ctxState = {
        roleName,
        browserContextId,
        targetId: initialTargetId,
        sessionId: initialSessionId,
        label: `${roleName}:init`,
        expectedHttpStatuses: new Set(),
        reqUrls: new Map(),
      };

      await initTargetDomains(ctxState.sessionId);

      const unsubscribers = [];
      const onSessionEvent = (method, fn) => {
        const off = browserCdp.on(method, (params, evSessionId) => {
          if (evSessionId === ctxState.sessionId) fn(params, evSessionId);
        });
        unsubscribers.push(off);
        return off;
      };

      onSessionEvent('Page.javascriptDialogOpening', () => {
        if (!ctxState.sessionId) return;
        void browserCdp.send('Page.handleJavaScriptDialog', {accept: true}, ctxState.sessionId).catch(() => {});
      });

      const GUEST_AUTH_PROBE_PATHS = new Set(['/api/classroom/me', '/api/classroom/school', '/api/classroom/family/me']);

      onSessionEvent('Runtime.consoleAPICalled', p => {
        if (p.type === 'error') {
          const text = (p.args || []).map(a => a.value ?? a.description ?? '').join(' ').slice(0, 300);
          // Ignore network-level resource errors if they were intentionally expected (e.g. 401/403 negative probe)
          if (ctxState.expectedHttpStatuses.size > 0 && /\b(401|403|404)\b/.test(text)) return;
          summary.diagnostics.consoleErrors.push({step: ctxState.label, text});
        }
      });

      onSessionEvent('Runtime.exceptionThrown', p => {
        const text = (p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'exception').slice(0, 350);
        summary.diagnostics.runtimeExceptions.push({step: ctxState.label, text});
      });

      onSessionEvent('Log.entryAdded', p => {
        const entry = p.entry || {};
        if (entry.level !== 'error') return;
        if (String(entry.text || '').includes('kaspersky-labs.com')) return;
        if (entry.source === 'network') return;
        summary.diagnostics.logErrors.push({step: ctxState.label, source: entry.source, text: String(entry.text || '').slice(0, 300)});
      });

      onSessionEvent('Network.requestWillBeSent', p => {
        if (p.requestId && p.request?.url) ctxState.reqUrls.set(p.requestId, p.request.url);
      });

      onSessionEvent('Network.responseReceived', p => {
        const res = p.response || {};
        const status = res.status || 0;
        const url = res.url || ctxState.reqUrls.get(p.requestId) || '';
        if (!url.startsWith(origin)) return;
        let pathname = '';
        try { pathname = new URL(url).pathname; } catch {}
        if (ctxState.roleName === 'guest' && status === 401 && GUEST_AUTH_PROBE_PATHS.has(pathname)) {
          summary.diagnostics.guestAuthProbes401.push({step: ctxState.label, status, pathname});
          return;
        }
        if (status >= 500 || (status >= 400 && !ctxState.expectedHttpStatuses.has(status))) {
          summary.diagnostics.networkErrors.push({step: ctxState.label, status, url});
        }
      });

      async function resetTarget() {
        const oldTargetId = ctxState.targetId;
        ctxState.sessionId = null;
        ctxState.reqUrls.clear();
        ctxState.expectedHttpStatuses = new Set();
        if (oldTargetId) {
          await browserCdp.send('Target.closeTarget', {targetId: oldTargetId}, undefined, 10000).catch(() => {});
        }
        const {targetId} = await browserCdp.send('Target.createTarget', {url: 'about:blank', browserContextId});
        const {sessionId} = await browserCdp.send('Target.attachToTarget', {targetId, flatten: true});
        ctxState.targetId = targetId;
        ctxState.sessionId = sessionId;
        await initTargetDomains(sessionId);
        return {targetId, sessionId};
      }

      async function evalJs(expression) {
        const res = await browserCdp.send('Runtime.evaluate', {
          expression,
          awaitPromise: true,
          returnByValue: true,
        }, ctxState.sessionId);
        if (res.exceptionDetails) {
          throw new Error(`Eval error in ${ctxState.label}: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
        }
        return res.result?.value;
      }

      async function setViewport(vp) {
        await browserCdp.send('Emulation.setDeviceMetricsOverride', {
          width: vp.width,
          height: vp.height,
          deviceScaleFactor: 1,
          mobile: vp.mobile,
        }, ctxState.sessionId);
      }

      async function navigate(url, vp = DESKTOP_VIEWPORTS[1], {settleMs = 450, expectedStatuses = [], forceReload = false} = {}) {
        ctxState.expectedHttpStatuses = new Set(expectedStatuses);
        await setViewport(vp);
        const currentHref = await evalJs('location.href').catch(() => 'about:blank');
        const targetUrl = new URL(url, origin);
        let curUrl;
        try { curUrl = new URL(currentHref); } catch { curUrl = null; }

        const sameDocument = curUrl && curUrl.origin === targetUrl.origin && curUrl.pathname === targetUrl.pathname && curUrl.search === targetUrl.search && curUrl.href !== 'about:blank';
        if (sameDocument && !forceReload) {
          if (curUrl.hash !== targetUrl.hash) {
            await evalJs(`location.hash = ${JSON.stringify(targetUrl.hash || '#')}`);
            await sleep(settleMs);
          }
        } else {
          if (sameDocument && forceReload) {
            await browserCdp.send('Page.navigate', {url: 'about:blank'}, ctxState.sessionId);
            await sleep(100);
          }
          let resolveLoad;
          const loadPromise = new Promise(r => { resolveLoad = r; });
          const off = browserCdp.on('Page.loadEventFired', () => resolveLoad(), ctxState.sessionId);
          try {
            await browserCdp.send('Page.navigate', {url: targetUrl.href}, ctxState.sessionId);
            await Promise.race([loadPromise, sleep(20000)]);
          } finally {
            off();
          }
          await evalJs(`Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 2500))]).catch(()=>{})`).catch(() => {});
          await evalJs(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`).catch(() => {});
          await sleep(settleMs);
        }
        ctxState.expectedHttpStatuses = new Set();
      }

      async function waitForSelector(selector, timeoutMs = 15000) {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
          const ok = await evalJs(`!!document.querySelector(${JSON.stringify(selector)})`).catch(() => false);
          if (ok) return true;
          await sleep(150);
        }
        throw new Error(`Timeout waiting for selector "${selector}" in ${ctxState.label}`);
      }

      async function waitForCondition(expression, timeoutMs = 15000, desc = expression) {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
          const ok = await evalJs(`Boolean(${expression})`).catch(() => false);
          if (ok) return true;
          await sleep(150);
        }
        throw new Error(`Timeout waiting for condition (${desc}) in ${ctxState.label}`);
      }

      async function captureScreenshot(filename, width) {
        const metrics = await browserCdp.send('Page.getLayoutMetrics', {}, ctxState.sessionId);
        const fullH = Math.max(300, Math.min(Math.ceil(metrics.cssContentSize?.height || 900), 6000));
        const shot = await browserCdp.send('Page.captureScreenshot', {
          format: 'png',
          captureBeyondViewport: true,
          clip: {x: 0, y: 0, width, height: fullH, scale: 1},
        }, ctxState.sessionId);
        const filePath = path.join(screenshotsDir, filename);
        await fs.writeFile(filePath, Buffer.from(shot.data, 'base64'));
        return path.relative(projectRoot, filePath).replace(/\\/g, '/');
      }

      async function setFileInput(selector, filePath) {
        const doc = await browserCdp.send('DOM.getDocument', {depth: -1}, ctxState.sessionId);
        const node = await browserCdp.send('DOM.querySelector', {nodeId: doc.root.nodeId, selector}, ctxState.sessionId);
        if (!node.nodeId) throw new Error(`File input not found: ${selector}`);
        await browserCdp.send('DOM.setFileInputFiles', {nodeId: node.nodeId, files: [filePath]}, ctxState.sessionId);
      }

      async function captureDownload(triggerFn, timeoutMs = 40000) {
        const beforeGuids = new Set(dlState.active.keys());
        let settled = false;
        const donePromise = new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            if (!settled) {
              settled = true;
              dlState.waiters = dlState.waiters.filter(x => x !== onProgress);
              reject(new Error(`Timed out waiting for download in ${ctxState.label}`));
            }
          }, timeoutMs);
          const onProgress = rec => {
            if (beforeGuids.has(rec.guid)) return;
            if (rec.state === 'completed') {
              settled = true;
              clearTimeout(timer);
              dlState.waiters = dlState.waiters.filter(x => x !== onProgress);
              resolve(rec);
            } else if (rec.state === 'canceled') {
              settled = true;
              clearTimeout(timer);
              dlState.waiters = dlState.waiters.filter(x => x !== onProgress);
              reject(new Error(`Download canceled: ${rec.suggestedFilename}`));
            }
          };
          dlState.waiters.push(onProgress);
        });

        await triggerFn();
        const rec = await donePromise;
        const guidPath = path.join(downloadsDir, rec.guid);
        const bytes = await fs.readFile(guidPath);
        const outFileName = `${String(++dlState.seq).padStart(2, '0')}-${safeName(rec.suggestedFilename)}`;
        const finalPath = path.join(downloadsDir, outFileName);
        await fs.rename(guidPath, finalPath).catch(async () => {
          await fs.writeFile(finalPath, bytes);
          await fs.rm(guidPath, {force: true}).catch(() => {});
        });
        return {
          suggestedFilename: rec.suggestedFilename,
          savedFile: path.relative(projectRoot, finalPath).replace(/\\/g, '/'),
          bytes,
        };
      }

      async function loginQa(action) {
        ctxState.label = `${roleName}:qa-login:${action}`;
        await navigate(`${origin}/qa-teacher.html`, DESKTOP_VIEWPORTS[1], {settleMs: 300});
        await waitForSelector(`button[value="${action}"]`);
        let resolveLoad;
        const loadPromise = new Promise(r => { resolveLoad = r; });
        const off = browserCdp.on('Page.loadEventFired', () => resolveLoad(), ctxState.sessionId);
        try {
          await evalJs(`document.querySelector('button[value="${action}"]').click()`);
          await Promise.race([loadPromise, sleep(15000)]);
        } finally {
          off();
        }
        await sleep(500);
      }

      async function dispose() {
        for (const off of unsubscribers) off();
        unsubscribers.length = 0;
        ctxState.sessionId = null;
        await browserCdp.send('Target.disposeBrowserContext', {browserContextId}).catch(() => {});
      }

      return {
        ctxState,
        setLabel: l => { ctxState.label = l; },
        resetTarget,
        evalJs,
        setViewport,
        navigate,
        waitForSelector,
        waitForCondition,
        captureScreenshot,
        setFileInput,
        captureDownload,
        loginQa,
        dispose,
      };
    }

    function verifyDownloadBytes(dl, kind) {
      const {bytes} = dl;
      let ok = false;
      let detail = '';
      if (kind === 'pdf') {
        ok = bytes.subarray(0, 5).toString('ascii') === '%PDF-' && bytes.length > 200;
        detail = `header=${bytes.subarray(0, 8).toString('ascii')}, bytes=${bytes.length}`;
      } else if (kind === 'csv-bom') {
        const hasBom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
        const text = bytes.toString('utf8');
        ok = hasBom && text.includes(',') && text.split(/\r?\n/).length >= 2;
        detail = `bom=${hasBom}, bytes=${bytes.length}`;
      } else if (kind === 'txt-bom') {
        const hasBom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
        ok = hasBom && bytes.length > 20;
        detail = `bom=${hasBom}, bytes=${bytes.length}`;
      } else if (kind === 'json') {
        try {
          const parsed = JSON.parse(bytes.toString('utf8'));
          ok = typeof parsed === 'object' && parsed !== null;
          detail = `keys=${Object.keys(parsed).slice(0, 5).join(',')}, bytes=${bytes.length}`;
        } catch (err) {
          detail = `json_parse_error: ${err.message}`;
        }
      } else if (kind === 'html') {
        const text = bytes.toString('utf8');
        ok = /<!doctype html>/i.test(text) && text.includes('dir="rtl"') && bytes.length > 200;
        detail = `bytes=${bytes.length}`;
      }
      summary.downloads.push({
        suggestedFilename: dl.suggestedFilename,
        savedFile: dl.savedFile,
        kind,
        bytes: bytes.length,
        ok,
        detail,
      });
      if (ok) summary.counts.downloadsVerified++;
      return {ok, detail};
    }

    async function setThemeState(session, theme, routeUrl = `${origin}/`) {
      const targetHref = new URL(routeUrl, origin).href;
      const curOrigin = await session.evalJs('location.origin').catch(() => '');
      if (curOrigin !== origin) {
        await session.navigate(targetHref, DESKTOP_VIEWPORTS[1], {settleMs: 300});
      }
      await session.evalJs(`(() => {
        localStorage.setItem('nafs-theme-v1', ${JSON.stringify(theme)});
        if (window.NafsPlatformPolish && typeof window.NafsPlatformPolish.setTheme === 'function') {
          window.NafsPlatformPolish.setTheme(${JSON.stringify(theme)});
        }
      })()`);
      let state = await session.evalJs(`({
        href: location.href,
        domTheme: document.documentElement.dataset.theme || '',
        storedTheme: localStorage.getItem('nafs-theme-v1') || ''
      })`);
      if (state.domTheme !== theme) {
        await session.navigate(targetHref, DESKTOP_VIEWPORTS[1], {settleMs: 350, forceReload: true});
        await session.evalJs(`(() => {
          localStorage.setItem('nafs-theme-v1', ${JSON.stringify(theme)});
          if (window.NafsPlatformPolish && typeof window.NafsPlatformPolish.setTheme === 'function') {
            window.NafsPlatformPolish.setTheme(${JSON.stringify(theme)});
          }
        })()`);
        state = await session.evalJs(`({
          href: location.href,
          domTheme: document.documentElement.dataset.theme || '',
          storedTheme: localStorage.getItem('nafs-theme-v1') || ''
        })`);
      }
      if (state.domTheme !== theme || state.storedTheme !== theme) {
        throw new Error(`setThemeState(${theme}) failed on ${targetHref}: ${JSON.stringify(state)}`);
      }
      return state;
    }

    async function assertDarkContrast(session, surfaceName, selectors, screenshot = null) {
      const probe = await session.evalJs(buildContrastProbe(selectors));
      const record = {
        surface: surfaceName,
        theme: probe?.theme || '',
        checkedCount: probe?.checkedCount || 0,
        minRatioObserved: probe?.minRatioObserved ?? null,
        selectorCounts: probe?.selectorCounts || {},
        violations: probe?.violations || [],
        screenshot,
        passed: probe?.theme === 'dark' && (probe?.checkedCount || 0) > 0 && (probe?.violations?.length || 0) === 0,
      };
      summary.darkModeContrast.push(record);
      if (record.theme !== 'dark') {
        throw new Error(`Dark contrast check (${surfaceName}) ran in non-dark theme: ${record.theme}`);
      }
      if (record.checkedCount === 0) {
        throw new Error(`Dark contrast check (${surfaceName}) matched 0 visible text elements: ${JSON.stringify(record.selectorCounts)}`);
      }
      if (record.violations.length > 0) {
        throw new Error(`WCAG 2.1 dark-mode contrast violation on ${surfaceName} (${record.violations.length} failures, minRatio=${record.minRatioObserved}): ${JSON.stringify(record.violations.slice(0, 6))}`);
      }
      return record;
    }

    async function runTier1Audit(session, {group, route, supportsDarkTheme = true, waitSelector = null}) {
      const themesToRun = supportsDarkTheme ? THEMES : ['light'];
      // Ensure localStorage origin is initialized once
      const curOrigin = await session.evalJs('location.origin').catch(() => '');
      if (curOrigin !== origin) await session.navigate(`${origin}/easy-help`, DESKTOP_VIEWPORTS[1], {settleMs: 250});

      for (const theme of themesToRun) {
        await session.evalJs(`localStorage.setItem('nafs-theme-v1', ${JSON.stringify(theme)})`);
        for (const vp of ALL_VIEWPORTS) {
          const stepId = `${group}:${route} [${vp.name} ${theme}]`;
          session.setLabel(stepId);
          summary.counts.tier1Total++;

          const errsBefore = summary.diagnostics.consoleErrors.length + summary.diagnostics.runtimeExceptions.length + summary.diagnostics.networkErrors.length;
          const maxAttempts = 2;
          let probe = null;
          let screenshotPath = null;

          for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            try {
              await session.navigate(`${origin}${route}`, vp, {settleMs: 450, forceReload: true});
              if (waitSelector) await session.waitForSelector(waitSelector, 15000).catch(() => {});
              // Wait briefly if classroom/school workspace still shows initial loading
              await session.waitForCondition(`!document.querySelector('[data-initial-loading]')`, 8000, 'loading_clear').catch(() => {});

              probe = await session.evalJs(PAGE_AUDIT_PROBE);
              const slug = `${group}_${route.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'home'}_${vp.name}_${theme}.png`;
              screenshotPath = await session.captureScreenshot(slug, vp.width);
              break;
            } catch (err) {
              if (attempt < maxAttempts && isRecoverableCdpError(err)) {
                console.error(`[E2E] Recoverable CDP error on ${stepId} (attempt ${attempt}/${maxAttempts}): ${err.message} — resetting target`);
                await session.resetTarget();
                await session.navigate(`${origin}/easy-help`, DESKTOP_VIEWPORTS[1], {settleMs: 250});
                await session.evalJs(`localStorage.setItem('nafs-theme-v1', ${JSON.stringify(theme)})`);
                continue;
              }
              throw err;
            }
          }

          const errsAfter = summary.diagnostics.consoleErrors.length + summary.diagnostics.runtimeExceptions.length + summary.diagnostics.networkErrors.length;
          const hardFailures = [];
          const thresholdBreaches = [];

          if (errsAfter > errsBefore) hardFailures.push(`new_runtime_or_network_errors=${errsAfter - errsBefore}`);
          if (probe.navStatus && probe.navStatus >= 400) hardFailures.push(`http_status=${probe.navStatus}`);
          if (probe.dir !== 'rtl') hardFailures.push(`dir=${probe.dir || 'missing'}`);
          if (probe.overflowPx > THRESHOLDS.overflowPxMax) hardFailures.push(`overflowPx=${probe.overflowPx}`);
          if (probe.rawTokens.length > 0) hardFailures.push(`rawTokens=${probe.rawTokens.join('; ')}`);
          if (probe.brokenImages.length > 0) hardFailures.push(`brokenImages=${probe.brokenImages.join(', ')}`);
          if (supportsDarkTheme && probe.theme !== theme) hardFailures.push(`theme_mismatch=${probe.theme}!=${theme}`);

          if (probe.cls >= THRESHOLDS.clsMax) thresholdBreaches.push(`cls=${probe.cls}`);
          if (vp.mobile && probe.headerH >= THRESHOLDS.mobileHeaderHMax) thresholdBreaches.push(`mobile_headerH=${probe.headerH}`);

          if (probe.bidiUnwrapped.length > 0) {
            const bidiSummary = probe.bidiUnwrapped.map(x => `${x.tag}:${x.tokens.join(',')}`).join('; ');
            hardFailures.push(`bidiUnwrapped=${bidiSummary}`);
            summary.diagnostics.bidiFindings.push({
              step: stepId,
              route,
              viewport: vp.name,
              theme,
              items: probe.bidiUnwrapped,
            });
          }

          const passed = hardFailures.length === 0 && thresholdBreaches.length === 0;
          if (passed) summary.counts.tier1Passed++;
          if (hardFailures.length > 0) summary.counts.assertionFailures++;
          if (thresholdBreaches.length > 0) {
            summary.counts.tier1ThresholdBreaches++;
            summary.counts.thresholdFailures++;
          }

          summary.tier1Screens.push({
            id: stepId,
            group,
            route,
            viewport: vp.name,
            theme,
            status: probe.navStatus,
            overflowPx: probe.overflowPx,
            dir: probe.dir,
            headerH: probe.headerH,
            qaBannerH: probe.qaBannerH,
            cls: probe.cls,
            lcpMs: probe.lcpMs,
            loadMs: probe.loadMs,
            fab: probe.fab,
            bidiUnwrappedCount: probe.bidiUnwrapped.length,
            screenshot: screenshotPath,
            hardFailures,
            thresholdBreaches,
            passed,
          });
        }
      }
    }

    async function recordFlow(bucket, countKey, passKey, id, description, fn) {
      console.error(`[E2E] Running ${id}: ${description}`);
      summary.counts[countKey]++;
      const entry = {id, description, passed: false, details: null, error: null};
      try {
        entry.details = await fn();
        entry.passed = true;
        summary.counts[passKey]++;
      } catch (err) {
        entry.error = err.message || String(err);
        summary.counts.assertionFailures++;
      }
      bucket.push(entry);
    }

    // =========================================================================
    // ISOLATED CONTEXTS SETUP
    // =========================================================================
    const guestCtx = await createContextSession('guest');
    const ownerCtx = await createContextSession('plan-owner');
    const teacherACtx = await createContextSession('teacher-a');
    const teacherBCtx = await createContextSession('teacher-b');
    const studentCtx = await createContextSession('student');

    // Seed School + Director invite via plan-owner -> teacher-a so Director routes are testable in Tier 1 & Tier 3
    const schoolId = '0000000000000000000000000000d404';
    await ownerCtx.loginQa('plan-owner');
    await ownerCtx.evalJs(`(async () => {
      const me = await (await fetch('/api/classroom/me')).json();
      const h = {'Content-Type':'application/json','X-CSRF-Token':me.csrf};
      await fetch('/api/classroom/school/schools', {method:'POST', headers:h, body:JSON.stringify({id:'${schoolId}', name:'مدرسة النموذج الموحد'})});
      await fetch('/api/classroom/plans/school/${schoolId}', {method:'PUT', headers:h, body:JSON.stringify({requestId:'0000000000000000000000000000e501', action:'activate', expectedVersion:0, days:90, seats:10})});
      await fetch('/api/classroom/school/schools/${schoolId}/invites', {method:'POST', headers:h, body:JSON.stringify({role:'director', email:'teacher-a@nafes-local.example.test'})});
    })()`);

    await teacherACtx.loginQa('teacher-a');
    await teacherACtx.evalJs(`(async () => {
      const me = await (await fetch('/api/classroom/me')).json();
      const h = {'Content-Type':'application/json','X-CSRF-Token':me.csrf};
      const ctx = await (await fetch('/api/classroom/school')).json();
      const inv = ctx.invitations?.[0];
      if (inv) await fetch('/api/classroom/school/join', {method:'POST', headers:h, body:JSON.stringify({id:inv.id})});
      await fetch('/api/classroom/school/schools/${schoolId}/portfolio', {method:'PUT', headers:h, body:JSON.stringify({key:'overview', text:'خطة المدرسة المجمعة لاختبارات نافس ٢٠٢٦ — متابعة المهارات وقياس الأثر قبل وبعد.', revision:0})});
    })()`);

    await teacherBCtx.loginQa('teacher-b');
    // Setup Family plan + link on teacher-b for /family route coverage
    await teacherBCtx.evalJs(`(async () => { window.__famMe = await (await fetch('/api/classroom/family/me')).json(); })()`);
    const famInfo = await teacherBCtx.evalJs('window.__famMe');
    if (famInfo?.planReference) {
      await ownerCtx.evalJs(`(async () => {
        const me = await (await fetch('/api/classroom/me')).json();
        const h = {'Content-Type':'application/json','X-CSRF-Token':me.csrf};
        await fetch('/api/classroom/plans/family/' + ${JSON.stringify(famInfo.planReference)}, {method:'PUT', headers:h, body:JSON.stringify({requestId:'0000000000000000000000000000f601', action:'activate', expectedVersion:0, days:30, seats:3})});
      })()`);
    }

    // =========================================================================
    // TIER 1: UNIVERSAL SHELL, VIEWPORT, LIGHT/DARK, RTL & VITALS MATRIX
    // =========================================================================
    const tier1Routes = [
      {ctx: guestCtx, group: 'guest', route: '/', supportsDarkTheme: true, waitSelector: '#nafs-quick-form'},
      {ctx: guestCtx, group: 'guest', route: '/app', supportsDarkTheme: true, waitSelector: '#v2-role-nav'},
      {ctx: guestCtx, group: 'guest', route: '/create-test', supportsDarkTheme: true, waitSelector: '#easy-form'},
      {ctx: guestCtx, group: 'guest', route: '/classroom', supportsDarkTheme: true, waitSelector: '#google'},
      {ctx: guestCtx, group: 'guest', route: '/school-plan#card-review', supportsDarkTheme: true, waitSelector: '#plan-form'},
      {ctx: guestCtx, group: 'guest', route: '/school-readiness#school-portfolio', supportsDarkTheme: true, waitSelector: '#school-portfolio'},
      {ctx: guestCtx, group: 'guest', route: '/card-activity.html?resource=M3-01', supportsDarkTheme: false, waitSelector: '#card-bridge:not([hidden])'},
      {ctx: guestCtx, group: 'guest', route: '/suggestions', supportsDarkTheme: true, waitSelector: '#sg-list'},
      {ctx: guestCtx, group: 'guest', route: '/easy-help', supportsDarkTheme: true, waitSelector: '#faq-search-input'},
      {ctx: guestCtx, group: 'guest', route: '/learning-sources', supportsDarkTheme: true, waitSelector: '#source-groups'},
      {ctx: teacherACtx, group: 'teacher', route: '/classroom', supportsDarkTheme: true, waitSelector: '.dashboard-summary'},
      {ctx: teacherACtx, group: 'director', route: '/school-readiness#school-portfolio', supportsDarkTheme: true, waitSelector: 'fieldset.pf-builder'},
      {ctx: teacherACtx, group: 'teacher', route: '/teacher-bank', supportsDarkTheme: true, waitSelector: '#bank-workspace'},
      {ctx: teacherACtx, group: 'teacher', route: '/activation', supportsDarkTheme: true, waitSelector: '#activation-teacher'},
      {ctx: teacherBCtx, group: 'family', route: '/family', supportsDarkTheme: true, waitSelector: '#familyContent'},
      {ctx: ownerCtx, group: 'owner', route: '/plans', supportsDarkTheme: true, waitSelector: '#plan-admin'},
      {ctx: ownerCtx, group: 'owner', route: '/admin', supportsDarkTheme: true, waitSelector: '.table-wrap'},
      {ctx: ownerCtx, group: 'owner', route: '/admin/activation', supportsDarkTheme: true, waitSelector: '#activation-admin'},
      {ctx: ownerCtx, group: 'owner', route: '/content-review', supportsDarkTheme: false, waitSelector: '#contentReviewWorkspace'},
    ];

    for (const item of tier1Routes) {
      console.error(`[E2E] Tier 1: ${item.group} ${item.route}`);
      await runTier1Audit(item.ctx, item);
    }

    // Reset all Tier 1-audited contexts to light before Tier 2/3/4 interactive tests
    await setThemeState(guestCtx, 'light', `${origin}/`);
    await setThemeState(teacherACtx, 'light', `${origin}/classroom`);
    await setThemeState(teacherBCtx, 'light', `${origin}/family`);
    await setThemeState(ownerCtx, 'light', `${origin}/plans`);

    // =========================================================================
    // TIER 2: PUBLIC INTERACTIVE FLOWS, CLIENT EXPORTS & CARD QR BRIDGE
    // =========================================================================
    await recordFlow(summary.tier2Flows, 'tier2Total', 'tier2Passed', 'T2-01', '/ Role tabs, theme toggle, g3 science exclusion & cockpit', async () => {
      guestCtx.setLabel('T2-01:/');
      await guestCtx.navigate(`${origin}/`, DESKTOP_VIEWPORTS[0], {settleMs: 500});
      try {
        await guestCtx.waitForSelector('#nafsThemeToggle');
        const initialTheme = await guestCtx.evalJs(`document.documentElement.dataset.theme`);
        if (initialTheme !== 'light') {
          throw new Error(`Expected initialTheme === 'light', got ${initialTheme}`);
        }
        await guestCtx.evalJs(`document.getElementById('nafsThemeToggle').click()`);
        await sleep(150);
        const flippedTheme = await guestCtx.evalJs(`document.documentElement.dataset.theme`);
        const savedTheme = await guestCtx.evalJs(`localStorage.getItem('nafs-theme-v1')`);
        if (flippedTheme !== 'dark' || savedTheme !== 'dark') {
          throw new Error(`Theme toggle 1st click failed (expected dark): initial=${initialTheme}, flipped=${flippedTheme}, saved=${savedTheme}`);
        }
        await guestCtx.evalJs(`document.getElementById('nafsThemeToggle').click()`);
        await sleep(150);
        const restoredTheme = await guestCtx.evalJs(`document.documentElement.dataset.theme`);
        const restoredSaved = await guestCtx.evalJs(`localStorage.getItem('nafs-theme-v1')`);
        if (restoredTheme !== 'light' || restoredSaved !== 'light') {
          throw new Error(`Theme toggle 2nd click failed (expected light): restored=${restoredTheme}, saved=${restoredSaved}`);
        }

        // Role tabs
        await guestCtx.evalJs(`document.getElementById('nafs-role-tab-teacher').click()`);
        await sleep(150);
        const teacherPanelVisible = await guestCtx.evalJs(`!document.getElementById('nafsRoleExplorerPanel').hidden && document.getElementById('nafs-quick-form').hidden`);
        if (!teacherPanelVisible) throw new Error('Role tab teacher did not show #nafsRoleExplorerPanel');
        await guestCtx.evalJs(`document.getElementById('nafs-role-tab-student').click()`);
        await sleep(150);
        const studentFormRestored = await guestCtx.evalJs(`!document.getElementById('nafs-quick-form').hidden`);
        if (!studentFormRestored) throw new Error('Student tab did not restore #nafs-quick-form');

        // g3 science pill disabled
        await guestCtx.evalJs(`document.querySelector('.nx-pill-group[data-pill-kind="grade"] button.nx-pill[data-opt-value="g3"]').click()`);
        await sleep(150);
        const g3SciDisabled = await guestCtx.evalJs(`!!document.querySelector('.nx-pill-group[data-pill-kind="subject"] button.nx-pill[data-opt-value="science"]')?.disabled`);
        if (!g3SciDisabled) throw new Error('Selecting g3 did not disable science pill');

        // Cockpit question interaction (Q1 + advance to Q2)
        await guestCtx.waitForSelector('.nx-cockpit button.nx-cockpit-opt');
        const initialMeter = await guestCtx.evalJs(`(document.querySelector('.nx-cockpit-meter b')?.textContent || '').trim()`);
        await guestCtx.evalJs(`document.querySelector('.nx-cockpit button.nx-cockpit-opt').click()`);
        await sleep(200);
        const q1State = await guestCtx.evalJs(`({
          whyText: (document.querySelector('.nx-cockpit-why')?.textContent || '').trim(),
          whyClass: document.querySelector('.nx-cockpit-why')?.className || '',
          meterText: (document.querySelector('.nx-cockpit-meter b')?.textContent || '').trim(),
          afterVal: Number(document.querySelector('.nx-cockpit-track')?.getAttribute('aria-valuenow') || 0)
        })`);
        if (!q1State.whyText || (!q1State.whyClass.includes('is-right') && !q1State.whyClass.includes('is-wrong')) || q1State.meterText === initialMeter || !q1State.meterText.includes('من ١')) {
          throw new Error(`Cockpit Q1 did not update feedback/meter: ${JSON.stringify({initialMeter, q1State})}`);
        }
        await guestCtx.evalJs(`document.querySelector('.nx-cockpit-next')?.click()`);
        await sleep(150);
        await guestCtx.evalJs(`document.querySelector('.nx-cockpit button.nx-cockpit-opt')?.click()`);
        await sleep(150);
        const q2Meter = await guestCtx.evalJs(`(document.querySelector('.nx-cockpit-meter b')?.textContent || '').trim()`);
        if (!q2Meter.includes('من ٢')) {
          throw new Error(`Cockpit Q2 next/answer did not advance meter: ${q2Meter}`);
        }
        return {initialTheme, flippedTheme, restoredTheme, g3SciDisabled, q1State, q2Meter};
      } finally {
        await setThemeState(guestCtx, 'light', origin + '/');
      }
    });

    await recordFlow(summary.tier2Flows, 'tier2Total', 'tier2Passed', 'T2-02', '/#improvement/g6/math, #practice, #games & #coach', async () => {
      guestCtx.setLabel('T2-02:/#improvement');
      await guestCtx.navigate(`${origin}/#improvement/g6/math`, DESKTOP_VIEWPORTS[1], {settleMs: 600});
      await guestCtx.waitForSelector('.improve-card');
      const improveCards = await guestCtx.evalJs(`document.querySelectorAll('.improve-card').length`);
      const masteryPills = await guestCtx.evalJs(`document.querySelectorAll('.nafs-mastery-pill').length`);
      const improveShot = await guestCtx.captureScreenshot('t2_02_improvement_g6_math_1280.png', 1280);
      await guestCtx.evalJs(`document.querySelector('.improve-list .improve-card a[data-improvement-route]').click()`);
      await guestCtx.waitForSelector('.improve-steps .improve-step');
      const stepsCount = await guestCtx.evalJs(`document.querySelectorAll('.improve-steps .improve-step').length`);

      guestCtx.setLabel('T2-02:/#practice');
      await guestCtx.navigate(`${origin}/#practice`, DESKTOP_VIEWPORTS[1], {settleMs: 500});
      await guestCtx.waitForSelector('.mode-card[data-mode="practice"]');
      const modeCards = await guestCtx.evalJs(`document.querySelectorAll('.mode-card[data-mode]').length`);
      await guestCtx.evalJs(`document.querySelector('.mode-card[data-mode="practice"]').click()`);
      await guestCtx.waitForSelector('.question-card');
      const practiceShot = await guestCtx.captureScreenshot('t2_02_practice_session_1280.png', 1280);

      guestCtx.setLabel('T2-02:/#games');
      await guestCtx.navigate(`${origin}/#games`, DESKTOP_VIEWPORTS[1], {settleMs: 500});
      await guestCtx.waitForSelector('#activityGrid [data-studio-card]');
      const studioCards = await guestCtx.evalJs(`document.querySelectorAll('#activityGrid [data-studio-card]').length`);

      guestCtx.setLabel('T2-02:/#coach');
      await guestCtx.navigate(`${origin}/#coach`, DESKTOP_VIEWPORTS[1], {settleMs: 500});
      await guestCtx.waitForSelector('#coachForm');
      const coachPresent = await guestCtx.evalJs(`!!document.getElementById('coachForm') && !!document.getElementById('coachServiceStatus')`);
      if (!improveCards || !stepsCount || modeCards < 6 || !studioCards || !coachPresent) {
        throw new Error(`SPA subviews incomplete: improve=${improveCards}, steps=${stepsCount}, modes=${modeCards}, studio=${studioCards}, coach=${coachPresent}`);
      }
      return {improveCards, masteryPills, stepsCount, modeCards, studioCards, coachPresent, screenshots: [improveShot, practiceShot]};
    });

    await recordFlow(summary.tier2Flows, 'tier2Total', 'tier2Passed', 'T2-03', '/#library PDF download & #settingsDialog JSON export', async () => {
      guestCtx.setLabel('T2-03:/#library');
      await guestCtx.navigate(`${origin}/#library`, DESKTOP_VIEWPORTS[1], {settleMs: 600});
      await guestCtx.waitForSelector('#resourceGrid .resource-card button[data-action="open"]');
      await guestCtx.evalJs(`document.querySelector('#resourceGrid .resource-card button[data-action="open"], #resourceGrid .resource-card button.card-title').click()`);
      await guestCtx.waitForCondition(`document.getElementById('resourceDialog')?.open === true`, 10000, 'resourceDialog.open');
      await guestCtx.waitForSelector('#downloadResource:not([disabled])');
      const pdfDl = await guestCtx.captureDownload(() => guestCtx.evalJs(`document.getElementById('downloadResource').click()`), 45000);
      const pdfVerify = verifyDownloadBytes(pdfDl, 'pdf');
      if (!pdfVerify.ok) throw new Error(`Library PDF invalid: ${pdfVerify.detail}`);
      await guestCtx.evalJs(`document.getElementById('resourceDialog').close()`);

      guestCtx.setLabel('T2-03:#settingsDialog');
      await guestCtx.evalJs(`document.getElementById('quickSettings').click()`);
      await guestCtx.waitForCondition(`document.getElementById('settingsDialog')?.open === true`, 5000, 'settingsDialog.open');
      const jsonDl = await guestCtx.captureDownload(() => guestCtx.evalJs(`document.getElementById('exportState').click()`), 15000);
      const jsonVerify = verifyDownloadBytes(jsonDl, 'json');
      if (!jsonVerify.ok) throw new Error(`Settings JSON invalid: ${jsonVerify.detail}`);
      await guestCtx.evalJs(`document.getElementById('settingsDialog').close()`);
      return {libraryPdf: pdfVerify, settingsJson: jsonVerify};
    });

    await recordFlow(summary.tier2Flows, 'tier2Total', 'tier2Passed', 'T2-04', '/app workspaces (#student, #teacher, #school, #family)', async () => {
      guestCtx.setLabel('T2-04:/app');
      await guestCtx.navigate(`${origin}/app`, DESKTOP_VIEWPORTS[1], {settleMs: 500});
      const visited = {};
      let studentSkillNodes = 0;
      let schoolStageText = '';
      for (const ws of ['student', 'teacher', 'school', 'family']) {
        await guestCtx.evalJs(`document.querySelector('.v2-nav-item[data-workspace="${ws}"]').click()`);
        await sleep(250);
        if (ws === 'student') {
          await guestCtx.waitForSelector('#v2-canvas .v2-skill-node', 10000);
          studentSkillNodes = await guestCtx.evalJs(`document.querySelectorAll('#v2-canvas .v2-skill-node').length`);
        }
        if (ws === 'school') {
          schoolStageText = await guestCtx.evalJs(`(document.getElementById('v2-canvas')?.textContent || '').trim()`);
        }
        visited[ws] = await guestCtx.evalJs(`({
          hash: location.hash,
          ariaCurrent: document.querySelector('.v2-nav-item[data-workspace="${ws}"]')?.getAttribute('aria-current'),
          heading: (document.getElementById('v2-heading')?.textContent || '').trim()
        })`);
        if (visited[ws].ariaCurrent !== 'page' || visited[ws].hash !== '#' + ws) {
          throw new Error(`/app tab ${ws} failed: ${JSON.stringify(visited[ws])}`);
        }
      }
      if (studentSkillNodes <= 0) {
        throw new Error(`/app #student skill nodes missing: count=${studentSkillNodes}`);
      }
      if (!schoolStageText.includes('A4 HTML وCSV وTXT') || schoolStageText.includes('تصدير PDF')) {
        throw new Error(`/app #school export honesty mismatch: ${schoolStageText.slice(0, 300)}`);
      }
      await guestCtx.evalJs(`document.querySelector('.v2-nav-item[data-workspace="teacher"]').click()`);
      await sleep(200);
      await guestCtx.evalJs(`document.querySelector('.v2-btn-amber')?.click()`);
      await guestCtx.waitForSelector('.v2-packet-preview');
      const previewInfo = await guestCtx.evalJs(`({
        visible: !document.querySelector('.v2-packet-preview')?.hidden,
        disclaimer: (document.querySelector('.v2-packet-preview h4')?.textContent || '').trim()
      })`);
      if (!previewInfo.visible || !previewInfo.disclaimer.includes('مثال توضيحي')) {
        throw new Error(`/app #teacher demo packet preview/disclaimer invalid: ${JSON.stringify(previewInfo)}`);
      }
      return {visited, studentSkillNodes, previewVisible: previewInfo.visible, previewDisclaimer: previewInfo.disclaimer};
    });

    await recordFlow(summary.tier2Flows, 'tier2Total', 'tier2Passed', 'T2-05', '/create-test paper generation & PDF exports', async () => {
      guestCtx.setLabel('T2-05:/create-test');
      await guestCtx.navigate(`${origin}/create-test`, DESKTOP_VIEWPORTS[1], {settleMs: 500});
      await guestCtx.waitForSelector('#easy-generate:not([disabled])', 20000);
      await guestCtx.evalJs(`
        document.getElementById('easy-grade').value = 'g6';
        document.getElementById('easy-grade').dispatchEvent(new Event('change', {bubbles:true}));
        document.getElementById('easy-subject').value = 'math';
        document.getElementById('easy-subject').dispatchEvent(new Event('change', {bubbles:true}));
        document.getElementById('easy-count').value = '10';
        document.getElementById('easy-count').dispatchEvent(new Event('change', {bubbles:true}));
        document.getElementById('easy-generate').click();
      `);
      await guestCtx.waitForSelector('#easy-preview:not([hidden]) #easy-paper .easy-exam');
      await guestCtx.evalJs(`document.getElementById('easy-paper-layout-preview')?.click()`);
      await guestCtx.waitForSelector('#easy-paper-preview-output .nafs-document-preview .nafs-document-page img', 45000);
      const previewPages = await guestCtx.evalJs(`document.querySelectorAll('#easy-paper-preview-output .nafs-document-page').length`);
      const guestKeyHidden = await guestCtx.evalJs(`!!document.getElementById('easy-key')?.hidden`);
      if (!previewPages || !guestKeyHidden) {
        throw new Error(`Create-test preview/guest guard mismatch: previewPages=${previewPages}, guestKeyHidden=${guestKeyHidden}`);
      }
      const paperShot = await guestCtx.captureScreenshot('t2_05_create_test_preview_1280.png', 1280);
      const studentPdf = await guestCtx.captureDownload(() => guestCtx.evalJs(`document.getElementById('easy-pdf').click()`), 45000);
      const studentPdfCheck = verifyDownloadBytes(studentPdf, 'pdf');

      teacherACtx.setLabel('T2-05:/create-test-teacher-key');
      await teacherACtx.navigate(`${origin}/create-test`, DESKTOP_VIEWPORTS[1], {settleMs: 500});
      await teacherACtx.waitForSelector('#easy-generate:not([disabled])', 20000);
      await teacherACtx.evalJs(`
        document.getElementById('easy-grade').value = 'g6';
        document.getElementById('easy-grade').dispatchEvent(new Event('change', {bubbles:true}));
        document.getElementById('easy-subject').value = 'math';
        document.getElementById('easy-subject').dispatchEvent(new Event('change', {bubbles:true}));
        document.getElementById('easy-count').value = '10';
        document.getElementById('easy-count').dispatchEvent(new Event('change', {bubbles:true}));
        document.getElementById('easy-generate').click();
      `);
      await teacherACtx.waitForSelector('#easy-preview:not([hidden]) #easy-key:not([hidden]):not([disabled])', 20000);
      const keyPdf = await teacherACtx.captureDownload(() => teacherACtx.evalJs(`document.getElementById('easy-key').click()`), 45000);
      const keyPdfCheck = verifyDownloadBytes(keyPdf, 'pdf');
      if (!studentPdfCheck.ok || !keyPdfCheck.ok) {
        throw new Error(`Create-test PDF failed: student=${studentPdfCheck.detail}, key=${keyPdfCheck.detail}`);
      }
      return {previewPages, guestKeyHidden, studentPdfCheck, keyPdfCheck, screenshot: paperShot};
    });

    await recordFlow(summary.tier2Flows, 'tier2Total', 'tier2Passed', 'T2-06', '/school-plan#card-review plan, HTML/CSV/TXT exports & portfolio transfer', async () => {
      guestCtx.setLabel('T2-06:/school-plan');
      await guestCtx.navigate(`${origin}/school-plan#card-review`, DESKTOP_VIEWPORTS[1], {settleMs: 500});
      const cardOpen = await guestCtx.evalJs(`document.getElementById('card-review')?.open === true`);
      if (!cardOpen) throw new Error('#card-review did not auto-open on #card-review hash');
      await guestCtx.evalJs(`document.getElementById('example').click()`);
      await guestCtx.waitForSelector('#plan-result:not([hidden]) #document-body');

      const htmlDl = await guestCtx.captureDownload(() => guestCtx.evalJs(`document.getElementById('download-plan-doc').click()`), 15000);
      const csvDl = await guestCtx.captureDownload(() => guestCtx.evalJs(`document.getElementById('csv').click()`), 15000);
      const txtDl = await guestCtx.captureDownload(() => guestCtx.evalJs(`document.getElementById('txt').click()`), 15000);
      const htmlOk = verifyDownloadBytes(htmlDl, 'html');
      const csvOk = verifyDownloadBytes(csvDl, 'csv-bom');
      const txtOk = verifyDownloadBytes(txtDl, 'txt-bom');
      if (!htmlOk.ok || !csvOk.ok || !txtOk.ok) {
        throw new Error(`School plan exports failed: html=${htmlOk.ok}, csv=${csvOk.ok}, txt=${txtOk.ok}`);
      }

      await guestCtx.evalJs(`document.getElementById('export-portfolio').click()`);
      await guestCtx.waitForCondition(`location.pathname === '/school-readiness' && location.hash === '#school-portfolio'`, 10000, 'portfolio_redirect');
      await guestCtx.waitForSelector('#school-portfolio [data-sp-section="remediation"][aria-current="true"]', 10000);
      const transferLanding = await guestCtx.evalJs(`({
        transfer: JSON.parse(localStorage.getItem('nafs-school-plan-transfer-v1') || 'null'),
        remBtn: (document.querySelector('#school-portfolio [data-sp-section="remediation"]')?.textContent || '').trim(),
        pathwayHref: document.querySelector('#pf-editor-panel a.pf-pathway-link')?.getAttribute('href') || '',
        statusText: (document.querySelector('#school-portfolio [role="status"]')?.textContent || '').trim()
      })`);
      if (!transferLanding.transfer?.text || transferLanding.transfer?.section !== 'remediation' || !transferLanding.remBtn.includes('•') || transferLanding.pathwayHref !== '/school-plan' || !transferLanding.statusText.includes('تم ترحيل خطة الأسبوعين')) {
        throw new Error(`School plan transfer/remediation pathway mismatch: ${JSON.stringify(transferLanding)}`);
      }
      // Save the transferred remediation section locally so drafts.size becomes 0 and leaving the page does not trigger a beforeunload intervention
      await guestCtx.evalJs(`document.querySelector('#school-portfolio .pf-editor button.pf-primary-download')?.click()`);
      await guestCtx.waitForCondition(`(document.querySelector('#school-portfolio [role="status"]')?.textContent || '').includes('حُفظ قسم')`, 10000, 'save_transferred_remediation');
      return {cardOpen, htmlOk, csvOk, txtOk, transferSection: transferLanding.transfer.section, pathwayHref: transferLanding.pathwayHref};
    });

    await recordFlow(summary.tier2Flows, 'tier2Total', 'tier2Passed', 'T2-07', '/school-readiness#school-portfolio guest local mode (14 sections, preview, HTML export)', async () => {
      guestCtx.setLabel('T2-07:/school-readiness-guest');
      await guestCtx.navigate(`${origin}/school-readiness#school-portfolio`, DESKTOP_VIEWPORTS[1], {settleMs: 500});
      await guestCtx.waitForSelector('#school-portfolio .pf-grid nav button[data-sp-section]');
      const sectionsCount = await guestCtx.evalJs(`document.querySelectorAll('#school-portfolio .pf-grid nav button[data-sp-section]').length`);
      const builderHidden = await guestCtx.evalJs(`document.querySelector('#school-portfolio fieldset.pf-builder')?.hidden === true`);
      if (sectionsCount !== 14 || !builderHidden) {
        throw new Error(`Guest portfolio mismatch: sections=${sectionsCount}, builderHidden=${builderHidden}`);
      }
      await guestCtx.evalJs(`(() => {
        const ta = document.querySelector('#school-portfolio .pf-editor textarea');
        ta.value = 'تدوين تجريبي محلي لقسم النظرة العامة';
        ta.dispatchEvent(new Event('input', {bubbles:true}));
        document.querySelector('#school-portfolio .pf-editor button.pf-primary-download').click();
      })()`);
      await guestCtx.waitForCondition(`(document.querySelector('#school-portfolio [role="status"]')?.textContent || '').includes('حُفظ قسم')`, 10000, 'guest_portfolio_saved');

      // Preview dialog
      await guestCtx.evalJs(`[...document.querySelectorAll('#school-portfolio .pf-output-actions button')].find(b => b.textContent.includes('معاينة الملف الكامل')).click()`);
      await guestCtx.waitForCondition(`document.querySelector('dialog.pf-proof')?.open === true`, 15000, 'pf-proof.open');
      const proofShot = await guestCtx.captureScreenshot('t2_07_school_portfolio_proof_1280.png', 1280);
      await guestCtx.evalJs(`document.querySelector('dialog.pf-proof').close()`);

      // Offline HTML download
      const htmlDl = await guestCtx.captureDownload(() => guestCtx.evalJs(`[...document.querySelectorAll('#school-portfolio .pf-output-actions button')].find(b => b.textContent.includes('حفظ نسخة HTML دون اتصال')).click()`), 25000);
      const htmlOk = verifyDownloadBytes(htmlDl, 'html');
      if (!htmlOk.ok) throw new Error(`Guest portfolio offline HTML invalid: ${htmlOk.detail}`);
      return {sectionsCount, builderHidden, htmlOk, screenshot: proofShot};
    });

    await recordFlow(summary.tier2Flows, 'tier2Total', 'tier2Passed', 'T2-08', '/card-activity.html (M3-01, R3-01, S6-01): bridge, hint, rubric, PNG & TXT/HTML downloads', async () => {
      const checks = {};
      for (const [id, expectedHref] of [
        ['R3-01', '/#improvement/g3/reading'],
        ['S6-01', '/#improvement/g6/science'],
        ['M3-01', '/#improvement/g3/math'],
      ]) {
        guestCtx.setLabel(`T2-08:${id}`);
        await guestCtx.navigate(`${origin}/card-activity.html?resource=${id}`, DESKTOP_VIEWPORTS[1], {settleMs: 400});
        await guestCtx.waitForSelector('#card-bridge:not([hidden])');
        const info = await guestCtx.evalJs(`({
          scope: document.getElementById('card-scope')?.textContent.trim(),
          title: document.getElementById('card-title')?.textContent.trim(),
          practiceHref: document.getElementById('card-practice-link')?.getAttribute('href'),
          joinHref: document.getElementById('card-join-link')?.getAttribute('href'),
          answerEnabled: !document.getElementById('card-answer')?.disabled
        })`);
        if (info.practiceHref !== expectedHref || info.joinHref !== '/classroom#join' || !info.answerEnabled) {
          throw new Error(`Card ${id} mismatch: ${JSON.stringify(info)}`);
        }
        checks[id] = info;
      }

      // Interactive flow on M3-01
      await guestCtx.evalJs(`document.getElementById('card-hint').click()`);
      const hintExpanded = await guestCtx.evalJs(`document.getElementById('card-hint').getAttribute('aria-expanded') === 'true' && !document.getElementById('card-hint-text').hidden`);
      if (!hintExpanded) throw new Error('Card hint did not expand');

      await guestCtx.evalJs(`(() => {
        const ans = document.getElementById('card-answer');
        ans.value = 'محاولة الطالب التجريبية للبطاقة M3-01';
        ans.dispatchEvent(new Event('input', {bubbles:true}));
      })()`);
      await guestCtx.waitForSelector('#card-download:not([disabled])');
      const txtDl = await guestCtx.captureDownload(() => guestCtx.evalJs(`document.getElementById('card-download').click()`), 15000);
      const txtOk = verifyDownloadBytes(txtDl, 'txt-bom');
      if (!txtOk.ok || !txtDl.bytes.toString('utf8').includes('M3-01')) throw new Error(`Card TXT download failed: ${txtOk.detail}`);

      await guestCtx.evalJs(`document.getElementById('card-review').click()`);
      const reviewAttrs = await guestCtx.evalJs(`({
        expanded: document.getElementById('card-review')?.getAttribute('aria-expanded'),
        controls: document.getElementById('card-review')?.getAttribute('aria-controls')
      })`);
      if (reviewAttrs.expanded !== 'true' || reviewAttrs.controls !== 'card-review-panel') {
        throw new Error(`Card review ARIA mismatch: ${JSON.stringify(reviewAttrs)}`);
      }
      const rubricCount = await guestCtx.evalJs(`document.querySelectorAll('#card-review-panel input[type="checkbox"]').length`);
      if (rubricCount !== 3) throw new Error(`Expected 3 rubric checkboxes, got ${rubricCount}`);

      await guestCtx.evalJs(`(() => { const det = document.querySelector('details.card-attachment'); if (det) det.open = true; })()`);
      await guestCtx.setFileInput('#card-image', samplePngPath);
      await guestCtx.waitForCondition(`!document.getElementById('card-image-preview').hidden && document.getElementById('card-image-preview').naturalWidth > 0`, 10000, 'card_image_preview');
      const shot = await guestCtx.captureScreenshot('t2_08_card_activity_with_png_1280.png', 1280);
      const htmlDl = await guestCtx.captureDownload(() => guestCtx.evalJs(`document.getElementById('card-download').click()`), 15000);
      const htmlOk = verifyDownloadBytes(htmlDl, 'html');
      const htmlStr = htmlDl.bytes.toString('utf8');
      if (!htmlOk.ok || !htmlStr.includes('Content-Security-Policy') || !htmlStr.includes('data:image/png;base64,')) {
        throw new Error(`Card HTML image export failed: ${htmlOk.detail}`);
      }

      // Non-g3/math #card-practice-link routing check (S6-01 -> g6/science)
      guestCtx.setLabel('T2-08:S6-01-practice-link');
      await guestCtx.navigate(`${origin}/card-activity.html?resource=S6-01`, DESKTOP_VIEWPORTS[1], {settleMs: 400});
      await guestCtx.waitForSelector('#card-practice-link');
      await guestCtx.evalJs(`document.getElementById('card-practice-link').click()`);
      await guestCtx.waitForSelector('#learningArea:not([hidden]) [data-improve-grade]', 12000);
      const landed = await guestCtx.evalJs(`({
        href: location.href,
        hash: location.hash,
        grade: document.querySelector('[data-improve-grade]')?.value || '',
        subject: document.querySelector('[data-improve-subject]')?.value || ''
      })`);
      if (landed.grade !== 'g6' || landed.subject !== 'science' || !landed.hash.startsWith('#improvement/g6/science')) {
        throw new Error(`Non-g3/math #card-practice-link routing bug (expected #improvement/g6/science): ${JSON.stringify(landed)}`);
      }
      return {checks, hintExpanded, reviewAttrs, rubricCount, txtOk, htmlOk, landed, screenshot: shot};
    });

    await recordFlow(summary.tier2Flows, 'tier2Total', 'tier2Passed', 'T2-09', '/suggestions, /easy-help & /learning-sources interactive filters & roadmap diagnostic', async () => {
      guestCtx.setLabel('T2-09:/suggestions');
      await guestCtx.navigate(`${origin}/suggestions`, DESKTOP_VIEWPORTS[1], {settleMs: 500});
      await guestCtx.waitForSelector('#sg-list article, #sg-list .sg-card, #sg-list > *');
      const roadmap = await guestCtx.evalJs(`[...document.querySelectorAll('.sg-roadmap-list li')].map(li => ({
        text: li.textContent.trim(),
        tagClass: li.querySelector('.sg-tag')?.className || '',
        tagText: (li.querySelector('.sg-tag')?.textContent || '').trim()
      }))`);
      const roadmapTexts = roadmap.map(r => r.text);
      summary.diagnostics.suggestionsRoadmap = roadmapTexts;
      if (roadmap.length !== 4 || !roadmap[0].text.includes('٢٥٦٢') || /٢٤٢٦|2426/.test(roadmap[0].text)) {
        throw new Error(`Suggestions roadmap Q1 count stale/mismatch: ${JSON.stringify(roadmap[0])}`);
      }
      if (!roadmap[1].tagClass.includes('sg-status-in_progress') || roadmap[1].tagClass.includes('sg-status-shipped')) {
        throw new Error(`Suggestions roadmap CLASS-02 status mismatch (expected sg-status-in_progress): ${JSON.stringify(roadmap[1])}`);
      }
      await guestCtx.evalJs(`document.querySelector('#sg-status-pills button[data-status="planned"]').click()`);
      await sleep(200);
      const plannedPressed = await guestCtx.evalJs(`document.querySelector('#sg-status-pills button[data-status="planned"]').getAttribute('aria-pressed')`);

      guestCtx.setLabel('T2-09:/easy-help');
      await guestCtx.navigate(`${origin}/easy-help`, DESKTOP_VIEWPORTS[1], {settleMs: 400});
      await guestCtx.waitForSelector('#faq-search-input');
      const initialFaq = await guestCtx.evalJs(`document.getElementById('faq-count')?.textContent.trim()`);
      await guestCtx.evalJs(`
        const inp = document.getElementById('faq-search-input');
        inp.value = 'PDF';
        inp.dispatchEvent(new Event('input', {bubbles:true}));
      `);
      await sleep(200);
      const filteredFaq = await guestCtx.evalJs(`document.getElementById('faq-count')?.textContent.trim()`);

      guestCtx.setLabel('T2-09:/learning-sources');
      await guestCtx.navigate(`${origin}/learning-sources`, DESKTOP_VIEWPORTS[1], {settleMs: 400});
      await guestCtx.waitForSelector('#source-grade-filter');
      await guestCtx.evalJs(`
        const sel = document.getElementById('source-grade-filter');
        sel.value = 'g6';
        sel.dispatchEvent(new Event('change', {bubbles:true}));
      `);
      await sleep(200);
      const visibleGrades = await guestCtx.evalJs(`[...document.querySelectorAll('#source-groups .source-grade')].filter(el => !el.hidden).map(el => el.dataset.grade)`);
      if (plannedPressed !== 'true' || !visibleGrades.includes('g6')) {
        throw new Error(`Secondary filters mismatch: planned=${plannedPressed}, visibleGrades=${JSON.stringify(visibleGrades)}`);
      }
      return {plannedPressed, initialFaq, filteredFaq, visibleGrades, roadmapItems: roadmapTexts.length};
    });

    await recordFlow(summary.tier2Flows, 'tier2Total', 'tier2Passed', 'T2-10', 'Dark-mode WCAG 2.1 contrast audit on /#practice (table), /#improvement/g6/math & dialog.pf-proof', async () => {
      try {
        // 1. /#practice (.question-card + .question-stimulus table) via deterministic supp-g6-science-011
        guestCtx.setLabel('T2-10:dark-practice-table');
        await guestCtx.navigate(`${origin}/easy-help`, DESKTOP_VIEWPORTS[1], {settleMs: 250});
        await guestCtx.evalJs(`(() => {
          try {
            const raw = localStorage.getItem('nafs-learning-v2:guest');
            if (raw) {
              const parsed = JSON.parse(raw);
              if (parsed && parsed.active) {
                parsed.active = null;
                localStorage.setItem('nafs-learning-v2:guest', JSON.stringify(parsed));
              }
            }
          } catch {}
        })()`);
        await setThemeState(guestCtx, 'dark', `${origin}/#improvement/g6/science/supp-g6-science-011`);
        await guestCtx.navigate(`${origin}/#improvement/g6/science/supp-g6-science-011`, DESKTOP_VIEWPORTS[1], {settleMs: 600, forceReload: true});
        await guestCtx.waitForSelector('[data-improve-start="supp-g6-science-011"]', 15000);
        await guestCtx.evalJs(`document.querySelector('[data-improve-start="supp-g6-science-011"]').click()`);
        await guestCtx.waitForSelector('.question-card, [data-do="replace-start"]', 15000);
        await guestCtx.evalJs(`document.querySelector('[data-do="replace-start"]')?.click()`);
        await guestCtx.waitForSelector('.question-card .question-stimulus table td', 15000);
        await sleep(250);
        const practiceDarkShot = await guestCtx.captureScreenshot('t2_02_practice_session_dark_1280.png', 1280);
        const practiceContrast = await assertDarkContrast(guestCtx, 'practice_session_table_dark', [
          '.question-card legend',
          '.question-card .question-top span',
          '.question-card .answer-option .option-copy',
          '.question-card .answer-option .option-letter',
          '.question-card .question-stimulus table caption',
          '.question-card .question-stimulus table th',
          '.question-card .question-stimulus table td',
        ], practiceDarkShot);

        // 2. /#improvement/g6/math (.improve-summary + .nafs-mastery-pill)
        guestCtx.setLabel('T2-10:dark-improvement');
        await guestCtx.navigate(`${origin}/#improvement/g6/math`, DESKTOP_VIEWPORTS[1], {settleMs: 600});
        await guestCtx.waitForSelector('.improve-summary', 15000);
        await guestCtx.waitForSelector('.nafs-mastery-pill', 15000);
        await sleep(200);
        const improveDarkShot = await guestCtx.captureScreenshot('t2_02_improvement_g6_math_dark_1280.png', 1280);
        const improveContrast = await assertDarkContrast(guestCtx, 'improvement_g6_math_dark', [
          '.improve-summary strong',
          '.improve-summary span',
          '.improve-summary p',
          '.nafs-mastery-pill',
          '.improve-card h2',
          '.improve-card p',
        ], improveDarkShot);

        // 3. dialog.pf-proof (.np-book alternating rows + .pf-proof-actions)
        guestCtx.setLabel('T2-10:dark-portfolio-proof');
        await guestCtx.navigate(`${origin}/school-readiness#school-portfolio`, DESKTOP_VIEWPORTS[1], {settleMs: 600});
        await guestCtx.waitForSelector('#school-portfolio .pf-output-actions button', 15000);
        await guestCtx.evalJs(`[...document.querySelectorAll('#school-portfolio .pf-output-actions button')].find(b => b.textContent.includes('معاينة الملف الكامل')).click()`);
        await guestCtx.waitForCondition(`document.querySelector('dialog.pf-proof')?.open === true`, 15000, 'dark_pf_proof_open');
        await guestCtx.waitForSelector('dialog.pf-proof .np-book tbody tr td', 15000);
        await sleep(250);
        let proofDarkShot;
        let proofContrast;
        try {
          proofDarkShot = await guestCtx.captureScreenshot('t2_07_school_portfolio_proof_dark_1280.png', 1280);
          proofContrast = await assertDarkContrast(guestCtx, 'school_portfolio_proof_dark', [
            'dialog.pf-proof .pf-proof-actions strong',
            'dialog.pf-proof .pf-proof-actions button',
            'dialog.pf-proof .np-book th',
            'dialog.pf-proof .np-book tbody tr:nth-child(odd) td',
            'dialog.pf-proof .np-book tbody tr:nth-child(even) td',
            'dialog.pf-proof .np-book .np-page h2',
            'dialog.pf-proof .np-book .np-page h3',
            'dialog.pf-proof .np-book .np-page p',
          ], proofDarkShot);
        } finally {
          await guestCtx.evalJs(`document.querySelector('dialog.pf-proof')?.close()`).catch(() => {});
        }

        return {
          practice: {checkedCount: practiceContrast.checkedCount, minRatioObserved: practiceContrast.minRatioObserved, screenshot: practiceDarkShot},
          improvement: {checkedCount: improveContrast.checkedCount, minRatioObserved: improveContrast.minRatioObserved, screenshot: improveDarkShot},
          portfolioProof: {checkedCount: proofContrast.checkedCount, minRatioObserved: proofContrast.minRatioObserved, screenshot: proofDarkShot},
        };
      } finally {
        await setThemeState(guestCtx, 'light', origin + '/');
      }
    });

    // =========================================================================
    // TIER 3: AUTHENTICATED QA FLOWS (TEACHER, STUDENT, DIRECTOR, OWNER, FAMILY)
    // =========================================================================
    let createdAssignment = {id: '', shareUrl: '', title: 'تكليف الفحص البصري الشامل E2E'};

    await recordFlow(summary.tier3Flows, 'tier3Total', 'tier3Passed', 'T3-01', 'teacher-a creates assignment on /classroom#new & gets share link', async () => {
      teacherACtx.setLabel('T3-01:/classroom#new');
      await teacherACtx.navigate(`${origin}/classroom#new`, DESKTOP_VIEWPORTS[1], {settleMs: 500});
      await teacherACtx.waitForSelector('form#create #selectQuestions');
      const hasBanner = await teacherACtx.evalJs(`!!document.querySelector('.nafs-local-qa-banner')`);
      await teacherACtx.evalJs(`(() => {
        const form = document.getElementById('create');
        const manual = form.querySelector('details.nu-manual-bank');
        if (manual) manual.open = true;
        form.querySelector('[name="grade"]').value = 'g6';
        form.querySelector('[name="grade"]').dispatchEvent(new Event('change', {bubbles:true}));
      })()`);
      await sleep(350);
      await teacherACtx.waitForCondition(`document.querySelectorAll('#catalog input[name="question"]').length >= 3`, 10000, 'catalog_questions');
      await teacherACtx.evalJs(`(() => {
        const form = document.getElementById('create');
        const manual = form.querySelector('details.nu-manual-bank');
        if (manual) manual.open = true;
        const boxes = [...document.querySelectorAll('#catalog input[name="question"]')].slice(0, 3);
        for (const b of boxes) { b.checked = true; b.dispatchEvent(new Event('change', {bubbles:true})); }
      })()`);
      await sleep(200);
      // Advance 2-step wizard if active (teacher-workspace.js)
      await teacherACtx.evalJs(`(() => {
        const nextBtn = document.querySelector('#create button.nu-next');
        if (nextBtn && !nextBtn.hidden) nextBtn.click();
      })()`);
      await teacherACtx.waitForSelector('#create [name="title"]', 8000);
      await teacherACtx.evalJs(`(() => {
        const form = document.getElementById('create');
        const t = form.querySelector('[name="title"]');
        const c = form.querySelector('[name="className"]');
        t.value = ${JSON.stringify(createdAssignment.title)};
        t.dispatchEvent(new Event('input', {bubbles:true}));
        c.value = 'السادس أ — اختبار E2E';
        c.dispatchEvent(new Event('input', {bubbles:true}));
      })()`);
      await teacherACtx.waitForSelector('#createButton:not([disabled])', 8000);
      await teacherACtx.evalJs(`document.getElementById('createButton').click()`);
      await teacherACtx.waitForCondition(`!!(document.getElementById('shareLink')?.value || document.getElementById('shareLink')?.textContent?.includes('#join/'))`, 15000, 'shareLink');
      const shareUrl = await teacherACtx.evalJs(`document.getElementById('shareLink')?.value || document.getElementById('shareLink')?.textContent || document.getElementById('shareLink')?.href || ''`);
      const match = /(#join\/[a-f0-9]{36})/.exec(shareUrl);
      if (!match) throw new Error(`Invalid share link generated: ${shareUrl}`);
      createdAssignment.shareUrl = `${origin}/classroom${match[1]}`;

      // Resolve created assignment ID via dashboard
      await teacherACtx.navigate(`${origin}/classroom`, DESKTOP_VIEWPORTS[1], {settleMs: 500});
      await teacherACtx.waitForSelector('[data-assignment]');
      createdAssignment.id = await teacherACtx.evalJs(`
        const el = [...document.querySelectorAll('[data-assignment]')].find(n => n.textContent.includes('تكليف الفحص البصري الشامل') && /E[2٢]E/.test(n.textContent));
        el?.getAttribute('data-assignment') || '';
      `);
      if (!createdAssignment.id) throw new Error('Created assignment not listed on teacher-a dashboard');

      await teacherACtx.waitForSelector('.nafs-archive-panel [data-open-archive]', 10000);
      const archivePlacementOk = await teacherACtx.evalJs(`(() => {
        const ws = document.getElementById('workspace');
        const kids = [...(ws?.children || [])];
        const secIdx = kids.findIndex(el => el.classList.contains('assignment-section'));
        const archIdx = kids.findIndex(el => el.classList.contains('nafs-archive-panel'));
        return secIdx >= 0 && archIdx === secIdx + 1;
      })()`);
      if (!archivePlacementOk) throw new Error('.nafs-archive-panel is not immediately after .assignment-section');
      await teacherACtx.evalJs(`(() => {
        const det = document.querySelector('.nafs-archive-panel details.nafs-archive-tools');
        if (det && !det.open) det.open = true;
        document.querySelector('.nafs-archive-panel [data-open-archive]').click();
      })()`);
      await teacherACtx.waitForCondition(`document.querySelector('dialog.nafs-archive-dialog')?.open === true`, 10000, 'archive_dialog_open');
      await teacherACtx.evalJs(`document.querySelector('dialog.nafs-archive-dialog [data-close-archive]')?.click()`);
      await teacherACtx.waitForCondition(`!document.querySelector('dialog.nafs-archive-dialog')`, 5000, 'archive_dialog_closed');

      return {hasBanner, assignmentId: createdAssignment.id, shareUrl: createdAssignment.shareUrl, archivePlacementOk};
    });

    await recordFlow(summary.tier3Flows, 'tier3Total', 'tier3Passed', 'T3-02', 'student joins assignment via share link, answers & submits in isolated context', async () => {
      if (!createdAssignment.shareUrl) throw new Error('Missing assignment shareUrl from T3-01');
      studentCtx.setLabel('T3-02:/classroom#join');
      await studentCtx.navigate(createdAssignment.shareUrl, DESKTOP_VIEWPORTS[1], {settleMs: 600});
      await studentCtx.waitForSelector('#studentDisplayName, #questionForm');
      const nameInputPresent = await studentCtx.evalJs(`!!document.getElementById('studentDisplayName')`);
      if (nameInputPresent) {
        await studentCtx.evalJs(`(() => {
          const inp = document.getElementById('studentDisplayName');
          inp.value = 'طالب اختبار E2E';
          inp.dispatchEvent(new Event('input', {bubbles:true}));
          const joinBtn = document.getElementById('joinButton');
          if (joinBtn) joinBtn.click();
        })()`);
      }
      await studentCtx.waitForSelector('#questionForm input[name="choice"]', 15000);
      const fabHiddenOnStudent = await studentCtx.evalJs(`document.getElementById('nafsSmartAssistantFab')?.hidden === true`);

      // Answer all questions sequentially
      for (let i = 0; i < 10; i++) {
        await studentCtx.evalJs(`(() => {
          const ch = document.querySelector('#questionForm input[name="choice"]');
          if (ch) { ch.checked = true; ch.dispatchEvent(new Event('change', {bubbles:true})); }
        })()`);
        await sleep(150);
        const submitReady = await studentCtx.evalJs(`(() => {
          const sub = document.getElementById('submitAnswers');
          const nxt = document.getElementById('nextQ');
          if (sub && !sub.hidden && !sub.disabled) { sub.click(); return 'submitted'; }
          if (nxt && !nxt.hidden && !nxt.disabled) { nxt.click(); return 'next'; }
          return 'none';
        })()`);
        if (submitReady === 'submitted') break;
        await sleep(200);
      }
      await studentCtx.waitForCondition(`document.body.innerText.includes('أُرسلت') || document.body.innerText.includes('تم تسليم') || document.body.innerText.includes('نتيجت') || !document.getElementById('questionForm')`, 15000, 'student_submitted');
      if (!fabHiddenOnStudent) throw new Error('Smart FAB must be hidden on /classroom#join student session');
      const shot = await studentCtx.captureScreenshot('t3_02_student_submitted_1280.png', 1280);
      return {fabHiddenOnStudent, screenshot: shot};
    });

    await recordFlow(summary.tier3Flows, 'tier3Total', 'tier3Passed', 'T3-03', 'teacher-a report CSV/PDF exports & remediation PDF', async () => {
      if (!createdAssignment.id) throw new Error('Missing assignmentId from T3-01');
      teacherACtx.setLabel('T3-03:/classroom#assignment');
      await teacherACtx.navigate(`${origin}/classroom#assignment/${createdAssignment.id}`, DESKTOP_VIEWPORTS[1], {settleMs: 600});
      await teacherACtx.waitForSelector('#exportReport');
      await teacherACtx.waitForCondition(`/طالب اختبار E[2٢]E/.test(document.getElementById('studentReport')?.textContent || '')`, 10000, 'student_in_report_select');
      await teacherACtx.evalJs(`(() => {
        const lay = document.getElementById('reportLayout');
        if (lay && lay.value !== 'detailed') {
          lay.value = 'detailed';
          lay.dispatchEvent(new Event('change', {bubbles:true}));
        }
      })()`);
      await teacherACtx.waitForCondition(`/طالب اختبار E[2٢]E/.test(document.getElementById('reportContent')?.textContent || '')`, 10000, 'student_in_report');
      const reportShot = await teacherACtx.captureScreenshot('t3_03_classroom_report_1280.png', 1280);

      const resCsv = await teacherACtx.captureDownload(() => teacherACtx.evalJs(`document.getElementById('exportReport').click()`), 20000);
      const anaCsv = await teacherACtx.captureDownload(() => teacherACtx.evalJs(`document.getElementById('exportAnalysis').click()`), 20000);
      const repPdf = await teacherACtx.captureDownload(() => teacherACtx.evalJs(`document.getElementById('downloadReport').click()`), 45000);
      const resOk = verifyDownloadBytes(resCsv, 'csv-bom');
      const anaOk = verifyDownloadBytes(anaCsv, 'csv-bom');
      const repOk = verifyDownloadBytes(repPdf, 'pdf');
      if (!resOk.ok || !anaOk.ok || !repOk.ok) {
        throw new Error(`Classroom report exports failed: res=${resOk.ok}, ana=${anaOk.ok}, pdf=${repOk.ok}`);
      }

      // Open remediation
      await teacherACtx.evalJs(`document.getElementById('openRemediation')?.click()`);
      await teacherACtx.waitForSelector('#remediationPanel [data-rem-load], #remediationPanel [data-rem-pdf-plan], #remediationPanel [data-rem-pdf-worksheet]', 15000);
      await teacherACtx.evalJs(`document.querySelector('#remediationPanel [data-rem-load]')?.click()`);
      await teacherACtx.waitForSelector('#remediationPanel [data-rem-pdf-plan], #remediationPanel [data-rem-pdf-worksheet]', 20000);
      const remShot = await teacherACtx.captureScreenshot('t3_03_remediation_panel_1280.png', 1280);
      const remPdf = await teacherACtx.captureDownload(() => teacherACtx.evalJs(`(document.querySelector('[data-rem-pdf-plan]') || document.querySelector('[data-rem-pdf-worksheet]')).click()`), 45000);
      const remOk = verifyDownloadBytes(remPdf, 'pdf');
      if (!remOk.ok) throw new Error(`Remediation PDF invalid: ${remOk.detail}`);

      return {resOk, anaOk, repOk, remOk, screenshots: [reportShot, remShot]};
    });

    await recordFlow(summary.tier3Flows, 'tier3Total', 'tier3Passed', 'T3-04', 'teacher-b data isolation on /classroom', async () => {
      teacherBCtx.setLabel('T3-04:teacher-b-isolation');
      await teacherBCtx.navigate(`${origin}/classroom`, DESKTOP_VIEWPORTS[1], {settleMs: 500});
      await teacherBCtx.waitForSelector('.dashboard-summary');
      const leaked = await teacherBCtx.evalJs(`document.body.innerText.includes(${JSON.stringify(createdAssignment.title)}) || !!document.querySelector('[data-assignment="${createdAssignment.id}"]')`);
      if (leaked) throw new Error(`teacher-a assignment leaked into teacher-b dashboard!`);
      return {isolated: true};
    });

    await recordFlow(summary.tier3Flows, 'tier3Total', 'tier3Passed', 'T3-05', 'plan-owner /plans, /admin, /admin/activation & /content-review JSON export', async () => {
      ownerCtx.setLabel('T3-05:/plans');
      await ownerCtx.navigate(`${origin}/plans`, DESKTOP_VIEWPORTS[1], {settleMs: 400});
      await ownerCtx.waitForSelector('#plan-lookup');
      await ownerCtx.evalJs(`
        document.getElementById('plan-scope').value = 'school';
        document.getElementById('plan-id').value = '${schoolId}';
        document.querySelector('#plan-lookup button[type="submit"], #plan-lookup button').click();
      `);
      await ownerCtx.waitForCondition(`(document.getElementById('plan-status')?.textContent || '').trim().length > 0`, 10000, 'plan_status_non_empty');
      const planStatusText = await ownerCtx.evalJs(`(document.getElementById('plan-status')?.textContent || '').trim()`);

      ownerCtx.setLabel('T3-05:/admin');
      await ownerCtx.navigate(`${origin}/admin`, DESKTOP_VIEWPORTS[1], {settleMs: 400});
      await ownerCtx.waitForSelector('.table-wrap table');
      const adminTableRegion = await ownerCtx.evalJs(`document.querySelector('.table-wrap')?.getAttribute('role') === 'region'`);
      if (!adminTableRegion) throw new Error('/admin .table-wrap missing role="region"');

      ownerCtx.setLabel('T3-05:/admin/activation');
      await ownerCtx.navigate(`${origin}/admin/activation`, DESKTOP_VIEWPORTS[1], {settleMs: 400});
      await ownerCtx.waitForSelector('#activation-admin');

      ownerCtx.setLabel('T3-05:/content-review');
      await ownerCtx.navigate(`${origin}/content-review`, DESKTOP_VIEWPORTS[1], {settleMs: 500});
      await ownerCtx.waitForSelector('[data-review-export]');
      const crJson = await ownerCtx.captureDownload(() => ownerCtx.evalJs(`document.querySelector('[data-review-export]').click()`), 20000);
      const crOk = verifyDownloadBytes(crJson, 'json');
      if (!crOk.ok) throw new Error(`Content-review JSON export invalid: ${crOk.detail}`);
      return {planStatusText, crOk};
    });

    await recordFlow(summary.tier3Flows, 'tier3Total', 'tier3Passed', 'T3-06', 'director /school-readiness#school-portfolio: quick-jump, 14 sections, includeArchive, proof & HTML/PDF', async () => {
      teacherACtx.setLabel('T3-06:director-portfolio');
      await teacherACtx.navigate(`${origin}/school-readiness#school-portfolio`, DESKTOP_VIEWPORTS[1], {settleMs: 600});
      await teacherACtx.waitForSelector('.school-quick-jump a');
      await teacherACtx.waitForSelector('#school-portfolio .pf-output-actions button.pf-primary-download:not([disabled])', 15000);
      const jumpCount = await teacherACtx.evalJs(`document.querySelectorAll('.school-quick-jump a').length`);
      const sectionsCount = await teacherACtx.evalJs(`document.querySelectorAll('#school-portfolio .pf-grid nav button[data-sp-section]').length`);
      if (jumpCount !== 5 || sectionsCount !== 14) {
        throw new Error(`Director portfolio mismatch: jumpCount=${jumpCount}, sections=${sectionsCount}`);
      }
      let scopingNoteStatus = '';
      if (!nativePdfEnabled) {
        scopingNoteStatus = await teacherACtx.evalJs(`(document.querySelector('#school-portfolio [role="status"]')?.textContent || '').trim()`);
        if (!scopingNoteStatus.includes('١٢٠') || !scopingNoteStatus.includes('طباعة سريعة وحفظ PDF (A4)')) {
          throw new Error(`Director portfolio missing 120-page scoping note when !nativePdfEnabled: "${scopingNoteStatus}"`);
        }
      }

      // Verify includeArchive unchecked omits .np-archive-references, checked includes it
      await teacherACtx.evalJs(`(() => {
        const parts = document.querySelector('#school-portfolio details.pf-parts');
        if (parts) parts.open = true;
        const box = document.querySelector('input[name="portfolio-include-archive"]');
        if (box && box.checked) { box.checked = false; box.dispatchEvent(new Event('change', {bubbles:true})); }
      })()`);
      await sleep(200);
      await teacherACtx.evalJs(`[...document.querySelectorAll('#school-portfolio .pf-output-actions button')].find(b => b.textContent.includes('معاينة الملف الكامل')).click()`);
      await teacherACtx.waitForCondition(`document.querySelector('dialog.pf-proof')?.open === true`, 20000, 'director_proof_unchecked');
      const archiveWhenUnchecked = await teacherACtx.evalJs(`document.querySelectorAll('dialog.pf-proof .np-archive-references').length`);
      await teacherACtx.evalJs(`document.querySelector('dialog.pf-proof').close()`);

      await teacherACtx.evalJs(`(() => {
        const box = document.querySelector('input[name="portfolio-include-archive"]');
        if (box && !box.checked) { box.checked = true; box.dispatchEvent(new Event('change', {bubbles:true})); }
      })()`);
      await sleep(200);
      await teacherACtx.evalJs(`[...document.querySelectorAll('#school-portfolio .pf-output-actions button')].find(b => b.textContent.includes('معاينة الملف الكامل')).click()`);
      await teacherACtx.waitForCondition(`document.querySelector('dialog.pf-proof')?.open === true`, 20000, 'director_proof_checked');
      const archiveWhenChecked = await teacherACtx.evalJs(`document.querySelectorAll('dialog.pf-proof .np-archive-references').length`);
      const directorProofShot = await teacherACtx.captureScreenshot('t3_06_director_proof_archive_1280.png', 1280);
      await teacherACtx.evalJs(`document.querySelector('dialog.pf-proof').close()`);

      // Reset includeArchive unchecked
      await teacherACtx.evalJs(`(() => {
        const box = document.querySelector('input[name="portfolio-include-archive"]');
        if (box && box.checked) { box.checked = false; box.dispatchEvent(new Event('change', {bubbles:true})); }
      })()`);

      const htmlDl = await teacherACtx.captureDownload(() => teacherACtx.evalJs(`[...document.querySelectorAll('#school-portfolio .pf-output-actions button')].find(b => b.textContent.includes('حفظ نسخة HTML دون اتصال')).click()`), 30000);
      const htmlOk = verifyDownloadBytes(htmlDl, 'html');
      if (!htmlOk.ok) throw new Error(`Director offline HTML failed: ${htmlOk.detail}`);

      let pdfOutcome = null;
      if (nativePdfEnabled) {
        const pdfDl = await teacherACtx.captureDownload(() => teacherACtx.evalJs(`document.querySelector('#school-portfolio .pf-output-actions button.pf-primary-download').click()`), 90000);
        pdfOutcome = verifyDownloadBytes(pdfDl, 'pdf');
        if (!pdfOutcome.ok) throw new Error(`Director native PDF failed: ${pdfOutcome.detail}`);
      } else {
        pdfOutcome = {skippedNative: true, reason: 'nativePdfEnabled=false (checked in T4-03)'};
      }

      if (archiveWhenUnchecked !== 0 || archiveWhenChecked < 1) {
        throw new Error(`includeArchive toggle mismatch: unchecked=${archiveWhenUnchecked}, checked=${archiveWhenChecked}`);
      }
      return {jumpCount, sectionsCount, archiveWhenUnchecked, archiveWhenChecked, htmlOk, pdfOutcome, screenshot: directorProofShot};
    });

    await recordFlow(summary.tier3Flows, 'tier3Total', 'tier3Passed', 'T3-07', 'teacher-a /teacher-bank, /activation & teacher-b /family invite claim', async () => {
      teacherACtx.setLabel('T3-07:/teacher-bank');
      await teacherACtx.navigate(`${origin}/teacher-bank`, DESKTOP_VIEWPORTS[1], {settleMs: 500});
      await teacherACtx.waitForSelector('#bank-workspace:not([hidden]) #bank-editor');
      const bankVisible = await teacherACtx.evalJs(`!document.getElementById('bank-workspace').hidden`);

      teacherACtx.setLabel('T3-07:/activation');
      await teacherACtx.navigate(`${origin}/activation`, DESKTOP_VIEWPORTS[1], {settleMs: 400});
      await teacherACtx.waitForSelector('#activation-teacher');

      // Family invite issue as teacher-a -> claim as teacher-b
      let inviteClaimed = false;
      if (famInfo?.recipientCode && createdAssignment.id) {
        teacherACtx.setLabel('T3-07:family-invite');
        const inviteUrl = await teacherACtx.evalJs(`(async () => {
          const me = await (await fetch('/api/classroom/me')).json();
          const h = {'Content-Type':'application/json','X-CSRF-Token':me.csrf};
          const rep = await (await fetch('/api/classroom/assignments/${createdAssignment.id}')).json();
          const st = rep.students?.[0];
          if (!st) return '';
          const inv = await (await fetch('/api/classroom/family/invitations', {
            method:'POST', headers:h,
            body:JSON.stringify({assignmentId:'${createdAssignment.id}', studentId:st.id, recipientCode:${JSON.stringify(famInfo.recipientCode)}, relationshipConfirmed:true})
          })).json();
          return inv.url || '';
        })()`);
        if (inviteUrl) {
          teacherBCtx.setLabel('T3-07:/family-claim');
          await teacherBCtx.navigate(inviteUrl.startsWith('http') ? inviteUrl : `${origin}${inviteUrl}`, DESKTOP_VIEWPORTS[1], {settleMs: 700});
          await teacherBCtx.waitForCondition(`[...document.querySelectorAll('#familyContent button')].some(b => b.textContent.includes('قبول الدعوة'))`, 10000, 'family_claim_button');
          await teacherBCtx.evalJs(`[...document.querySelectorAll('#familyContent button')].find(b => b.textContent.includes('قبول الدعوة')).click()`);
          await teacherBCtx.waitForCondition(`document.querySelectorAll('#familyContent article.report-share-item h3').length > 0 && document.getElementById('familyContent').textContent.includes('طالب') && document.getElementById('familyContent').textContent.includes('النتيجة')`, 10000, 'family_claimed');
          inviteClaimed = await teacherBCtx.evalJs(`document.querySelectorAll('#familyContent article.report-share-item h3').length > 0 && document.getElementById('familyContent').textContent.includes('طالب')`);
        }
      }
      if (!bankVisible || !inviteClaimed) {
        throw new Error(`/teacher-bank or /family claim incomplete: bankVisible=${bankVisible}, inviteClaimed=${inviteClaimed}`);
      }
      return {bankVisible, inviteClaimed};
    });

    await recordFlow(summary.tier3Flows, 'tier3Total', 'tier3Passed', 'T3-08', 'Dark-mode WCAG 2.1 contrast audit on /classroom #remediationPanel', async () => {
      if (!createdAssignment.id) throw new Error('Missing assignmentId from T3-01');
      teacherACtx.setLabel('T3-08:dark-remediation-panel');
      try {
        const assignmentUrl = `${origin}/classroom#assignment/${createdAssignment.id}`;
        await setThemeState(teacherACtx, 'dark', assignmentUrl);
        await teacherACtx.navigate(assignmentUrl, DESKTOP_VIEWPORTS[1], {settleMs: 600, forceReload: true});
        await teacherACtx.waitForSelector('#openRemediation', 15000);
        await teacherACtx.evalJs(`document.getElementById('openRemediation')?.click()`);
        await teacherACtx.waitForSelector('#remediationPanel [data-rem-load], #remediationPanel [data-rem-pdf-plan], #remediationPanel [data-rem-pdf-worksheet]', 15000);
        await teacherACtx.evalJs(`document.querySelector('#remediationPanel [data-rem-load]')?.click()`);
        await teacherACtx.waitForSelector('#remediationPanel [data-rem-pdf-plan]', 20000);
        await teacherACtx.waitForSelector('#remediationPanel .rem-issue-section', 15000);
        await sleep(250);
        const remDarkShot = await teacherACtx.captureScreenshot('t3_03_remediation_panel_dark_1280.png', 1280);
        const remContrast = await assertDarkContrast(teacherACtx, 'remediation_panel_dark', [
          '#remediationPanel .heading .eyebrow',
          '#remediationPanel .heading h2',
          '#remediationPanel .heading .pill',
          '#remediationPanel .rem-summary > div strong',
          '#remediationPanel .rem-summary > div span',
          '#remediationPanel .rem-skill-evidence > div b',
          '#remediationPanel .rem-skill-evidence > div span',
          '#remediationPanel .rem-skill-evidence > div small',
          '#remediationPanel .rem-issue-section .eyebrow',
          '#remediationPanel .rem-issue-section h3',
          '#remediationPanel .rem-issue-section label.field',
          '#remediationPanel .rem-issue-section .report-note',
          '#remediationPanel .rem-issue-section button[type="submit"]',
          '#remediationPanel .actions button',
        ], remDarkShot);
        return {checkedCount: remContrast.checkedCount, minRatioObserved: remContrast.minRatioObserved, screenshot: remDarkShot};
      } finally {
        await setThemeState(teacherACtx, 'light', `${origin}/classroom`);
      }
    });

    // =========================================================================
    // TIER 4: NEGATIVE, BOUNDARY & SUPPRESSOR RULES
    // =========================================================================
    await recordFlow(summary.tier4Checks, 'tier4Total', 'tier4Passed', 'T4-01', 'shouldHideSmartFab rules across desktop/mobile & exam/app routes', async () => {
      guestCtx.setLabel('T4-01:fab');
      await guestCtx.navigate(`${origin}/`, DESKTOP_VIEWPORTS[1], {settleMs: 450});
      const homeDesktopVisible = await guestCtx.evalJs(`document.getElementById('nafsSmartAssistantFab')?.hidden === false`);
      await guestCtx.navigate(`${origin}/`, MOBILE_VIEWPORTS[0], {settleMs: 450});
      const homeMobileVisible = await guestCtx.evalJs(`document.getElementById('nafsSmartAssistantFab')?.hidden === false`);
      await guestCtx.navigate(`${origin}/#games`, DESKTOP_VIEWPORTS[1], {settleMs: 400});
      const gamesHidden = await guestCtx.evalJs(`document.getElementById('nafsSmartAssistantFab')?.hidden === true`);
      await guestCtx.navigate(`${origin}/#coach`, DESKTOP_VIEWPORTS[1], {settleMs: 400});
      const coachHidden = await guestCtx.evalJs(`document.getElementById('nafsSmartAssistantFab')?.hidden === true`);
      await guestCtx.navigate(`${origin}/#practice`, DESKTOP_VIEWPORTS[1], {settleMs: 450});
      await guestCtx.waitForSelector('.mode-card[data-mode="test"]');
      await guestCtx.evalJs(`document.querySelector('.mode-card[data-mode="test"]').click()`);
      await guestCtx.waitForSelector('.question-card, [data-do="replace-start"]');
      await guestCtx.evalJs(`document.querySelector('[data-do="replace-start"]')?.click()`);
      await guestCtx.waitForSelector('.question-card');
      await sleep(200);
      const practiceTestHidden = await guestCtx.evalJs(`document.getElementById('nafsSmartAssistantFab')?.hidden === true`);
      await guestCtx.navigate(`${origin}/app`, DESKTOP_VIEWPORTS[1], {settleMs: 450});
      const appDesktopVisible = await guestCtx.evalJs(`document.getElementById('nafsSmartAssistantFab')?.hidden === false`);
      await guestCtx.navigate(`${origin}/app`, MOBILE_VIEWPORTS[0], {settleMs: 450});
      const appMobileHidden = await guestCtx.evalJs(`document.getElementById('nafsSmartAssistantFab')?.hidden === true`);
      await guestCtx.navigate(`${origin}/app`, MOBILE_VIEWPORTS[1], {settleMs: 450});
      const appMobile390Hidden = await guestCtx.evalJs(`document.getElementById('nafsSmartAssistantFab')?.hidden === true`);

      if (!homeDesktopVisible || !homeMobileVisible || !gamesHidden || !coachHidden || !practiceTestHidden || !appDesktopVisible || !appMobileHidden || !appMobile390Hidden) {
        throw new Error(`FAB rule mismatch: ${JSON.stringify({homeDesktopVisible, homeMobileVisible, gamesHidden, coachHidden, practiceTestHidden, appDesktopVisible, appMobileHidden, appMobile390Hidden})}`);
      }
      return {homeDesktopVisible, homeMobileVisible, gamesHidden, coachHidden, practiceTestHidden, appDesktopVisible, appMobileHidden, appMobile390Hidden};
    });

    await recordFlow(summary.tier4Checks, 'tier4Total', 'tier4Passed', 'T4-02', 'Grade 3 science exclusion across /, /app, /create-test, /classroom#new, /school-plan', async () => {
      guestCtx.setLabel('T4-02:g3-science');
      await guestCtx.navigate(`${origin}/`, DESKTOP_VIEWPORTS[1], {settleMs: 400});
      await guestCtx.waitForSelector('.nx-pill-group[data-pill-kind="grade"] button.nx-pill[data-opt-value="g3"]');
      await guestCtx.evalJs(`document.querySelector('.nx-pill-group[data-pill-kind="grade"] button.nx-pill[data-opt-value="g3"]').click()`);
      await sleep(150);
      const homeSciDisabled = await guestCtx.evalJs(`!!document.querySelector('.nx-pill-group[data-pill-kind="subject"] button.nx-pill[data-opt-value="science"]')?.disabled`);

      await guestCtx.navigate(`${origin}/create-test`, DESKTOP_VIEWPORTS[1], {settleMs: 400});
      await guestCtx.evalJs(`(() => {
        document.getElementById('easy-grade').value = 'g3';
        document.getElementById('easy-grade').dispatchEvent(new Event('change', {bubbles:true}));
      })()`);
      await sleep(150);
      const createTestSciDisabled = await guestCtx.evalJs(`!!document.getElementById('easy-science')?.disabled`);

      await guestCtx.navigate(`${origin}/school-plan`, DESKTOP_VIEWPORTS[1], {settleMs: 400});
      await guestCtx.evalJs(`(() => {
        const g = document.querySelector('#plan-form [name="grade"]');
        g.value = 'g3'; g.dispatchEvent(new Event('change', {bubbles:true}));
      })()`);
      await sleep(150);
      const schoolPlanSciExcluded = await guestCtx.evalJs(`![...document.querySelectorAll('#plan-form [name="subject"] option')].some(o => o.value === 'science' && !o.disabled && !o.hidden)`);

      await guestCtx.navigate(`${origin}/app`, DESKTOP_VIEWPORTS[1], {settleMs: 450});
      await guestCtx.waitForSelector('#v2-canvas .v2-pill');
      await guestCtx.evalJs(`(() => {
        const g3 = [...document.querySelectorAll('#v2-canvas .v2-pill')].find(b => b.textContent.includes('الثالث الابتدائي'));
        if (g3) g3.click();
      })()`);
      await sleep(200);
      const appSciDisabled = await guestCtx.evalJs(`!![...document.querySelectorAll('#v2-canvas .v2-pill')].find(b => b.textContent.includes('العلوم'))?.disabled`);

      teacherACtx.setLabel('T4-02:classroom-g3');
      await teacherACtx.navigate(`${origin}/classroom#new`, DESKTOP_VIEWPORTS[1], {settleMs: 400});
      await teacherACtx.waitForSelector('form#create [name="grade"]');
      await teacherACtx.evalJs(`(() => {
        const g = document.querySelector('form#create [name="grade"]');
        g.value = 'g3'; g.dispatchEvent(new Event('change', {bubbles:true}));
      })()`);
      await sleep(150);
      const classroomSciExcluded = await teacherACtx.evalJs(`![...document.querySelectorAll('form#create [name="subject"] option')].some(o => o.value === 'science' && !o.disabled && !o.hidden)`);

      if (!homeSciDisabled || !createTestSciDisabled || !schoolPlanSciExcluded || !appSciDisabled || !classroomSciExcluded) {
        throw new Error(`g3 science exclusion failed: ${JSON.stringify({homeSciDisabled, createTestSciDisabled, schoolPlanSciExcluded, appSciDisabled, classroomSciExcluded})}`);
      }
      return {homeSciDisabled, createTestSciDisabled, schoolPlanSciExcluded, appSciDisabled, classroomSciExcluded};
    });

    await recordFlow(summary.tier4Checks, 'tier4Total', 'tier4Passed', 'T4-03', 'Non-native PDF fallback 120-page guard on /school-readiness', async () => {
      if (nativePdfEnabled) return {skipped: true, reason: 'nativePdfEnabled=true'};
      teacherACtx.setLabel('T4-03:non-native-pdf-guard');
      await teacherACtx.navigate(`${origin}/school-readiness#school-portfolio`, DESKTOP_VIEWPORTS[1], {settleMs: 500});
      await teacherACtx.waitForSelector('#school-portfolio .pf-output-actions button.pf-primary-download');
      await teacherACtx.evalJs(`(() => {
        const gradeSel = document.querySelector('select[name="portfolio-grade"]');
        if (gradeSel) { gradeSel.value = ''; gradeSel.dispatchEvent(new Event('change', {bubbles:true})); }
        const volSel = document.querySelector('select[name="portfolio-volume"]');
        if (volSel) { volSel.value = 'all'; volSel.dispatchEvent(new Event('change', {bubbles:true})); }
      })()`);
      await sleep(250);
      await teacherACtx.evalJs(`document.querySelector('#school-portfolio .pf-output-actions button.pf-primary-download').click()`);
      const deadline = Date.now() + 25000;
      let settled = false;
      let lastStatus = '';
      while (Date.now() < deadline) {
        const probe = await teacherACtx.evalJs(`({
          st: (document.querySelector('#school-portfolio [role="status"]')?.textContent || '').trim(),
          disabled: !!document.querySelector('#school-portfolio .pf-output-actions button.pf-primary-download')?.disabled
        })`);
        lastStatus = probe.st;
        if (!probe.disabled && probe.st.length > 0 && !probe.st.includes('جارٍ تجهيز')) {
          settled = true;
          break;
        }
        await sleep(500);
      }
      if (!settled) {
        // Abort slow 246-page client rasterization cleanly
        await teacherACtx.navigate(`${origin}/easy-help`, DESKTOP_VIEWPORTS[1], {settleMs: 200});
        throw new Error(`Non-native PDF fallback lacks pre-flight warning/120-page guard and enters slow client rasterization: "${lastStatus}"`);
      }
      if (!lastStatus.includes('١٢٠') || !lastStatus.includes('يتجاوز حد التصدير')) {
        throw new Error(`Unexpected T4-03 status (expected localized 120-page cap message): "${lastStatus}"`);
      }
      return {statusText: lastStatus};
    });

    await recordFlow(summary.tier4Checks, 'tier4Total', 'tier4Passed', 'T4-04', 'Guest access guards (/classroom #google, /admin 401, /content-review denied)', async () => {
      guestCtx.setLabel('T4-04:/classroom-guest');
      await guestCtx.navigate(`${origin}/classroom`, DESKTOP_VIEWPORTS[1], {settleMs: 400});
      const guestHasGoogleOnly = await guestCtx.evalJs(`!!document.getElementById('google') && !document.querySelector('[data-assignment]')`);

      guestCtx.setLabel('T4-04:/admin-401');
      await guestCtx.navigate(`${origin}/admin`, DESKTOP_VIEWPORTS[1], {settleMs: 300, expectedStatuses: [401]});
      const adminStatus = await guestCtx.evalJs(`performance.getEntriesByType('navigation')[0]?.responseStatus || 0`);

      guestCtx.setLabel('T4-04:/content-review-guest');
      await guestCtx.navigate(`${origin}/content-review`, DESKTOP_VIEWPORTS[1], {settleMs: 400, expectedStatuses: [401, 403]});
      const reviewItemsExposed = await guestCtx.evalJs(`document.querySelectorAll('[data-review-list] > *').length`);

      if (!guestHasGoogleOnly || adminStatus !== 401 || reviewItemsExposed > 0) {
        throw new Error(`Guest guard mismatch: google=${guestHasGoogleOnly}, adminStatus=${adminStatus}, reviewItems=${reviewItemsExposed}`);
      }
      return {guestHasGoogleOnly, adminStatus, reviewItemsExposed};
    });

    await Promise.all([
      guestCtx.dispose(),
      ownerCtx.dispose(),
      teacherACtx.dispose(),
      teacherBCtx.dispose(),
      studentCtx.dispose(),
    ]);
  } finally {
    await cleanup();
  }

  summary.durationMs = Date.now() - startedAt;
  const totalDiagnosticErrors =
    summary.diagnostics.consoleErrors.length +
    summary.diagnostics.runtimeExceptions.length +
    summary.diagnostics.logErrors.length +
    summary.diagnostics.networkErrors.length;

  const strictOk =
    summary.counts.assertionFailures === 0 &&
    summary.counts.thresholdFailures === 0 &&
    totalDiagnosticErrors === 0 &&
    summary.darkModeContrast.every(x => x.passed);

  summary.counts.diagnosticErrors = totalDiagnosticErrors;
  summary.passed = strictOk;

  await fs.writeFile(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 2));

  const consoleSummary = {
    mode: summary.mode,
    outDir: path.relative(projectRoot, outDir).replace(/\\/g, '/'),
    nativePdfEnabled: summary.nativePdfEnabled,
    durationMs: summary.durationMs,
    counts: summary.counts,
    bidiFindingRoutes: summary.diagnostics.bidiFindings.length,
    darkModeContrastSurfaces: summary.darkModeContrast.length,
    darkModeContrastPassed: summary.darkModeContrast.filter(x => x.passed).length,
    strictPassed: strictOk,
  };
  console.log(JSON.stringify(consoleSummary, null, 2));

  if (!baselineMode && !strictOk) {
    process.exitCode = 1;
  }
}

main().catch(err => {
  console.error('HARNESS_ERROR:', err?.stack || err);
  process.exit(1);
});
