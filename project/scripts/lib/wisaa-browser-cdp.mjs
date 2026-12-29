// Shared cross-platform Chrome/Edge/Chromium resolver & CDP fallback helper for Wisaa scripts.
// Supports:
//   1. Cross-platform binary discovery (Windows Chrome/Edge/Brave, macOS, Linux google-chrome/chromium).
//   2. Isolated headless launch (default for clean tests), with Linux container sandbox retry.
//   3. Automatic fallback to an already-running local user browser via CDP (WISAA_CDP_URL / CHROME_CDP_URL
//      or loopback 127.0.0.1:9222 / 9223), opening a dedicated tab and closing ONLY that tab on cleanup
//      so the user's running browser and tabs are never disturbed.
//   4. Opt-in preference for the user's running browser via WISAA_USE_USER_BROWSER=1.
import {spawn} from 'node:child_process';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const DEFAULT_USER_CDP_URLS = ['http://127.0.0.1:9222', 'http://127.0.0.1:9223'];

function isExistingFile(filePath) {
  if (!filePath || typeof filePath !== 'string') return false;
  try {
    return fsSync.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function searchPathExecutables(names) {
  const pathEnv = process.env.PATH || process.env.Path || '';
  if (!pathEnv) return null;
  const dirs = pathEnv.split(path.delimiter).filter(Boolean);
  const exts = process.platform === 'win32'
    ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';').filter(Boolean)
    : [''];
  for (const dir of dirs) {
    for (const name of names) {
      const hasExt = Boolean(path.extname(name));
      const variants = hasExt ? [name] : exts.map(ext => name + ext);
      for (const variant of variants) {
        const full = path.join(dir, variant);
        if (isExistingFile(full)) return full;
      }
    }
  }
  return null;
}

export function resolveBrowserExecutable({strictEnv = false} = {}) {
  const envCandidates = [
    process.env.WISAA_BROWSER_BIN,
    process.env.CHROME_BIN,
    process.env.NAFES_CHROME_PATH,
  ].filter(Boolean);

  for (const candidate of envCandidates) {
    if (isExistingFile(candidate)) return candidate;
  }
  if (strictEnv && envCandidates.length > 0) return null;

  const platformCandidates = [];
  if (process.platform === 'win32') {
    const roots = [
      process.env.ProgramFiles,
      process.env['ProgramFiles(x86)'],
      process.env.LOCALAPPDATA,
      'C:\\Program Files',
      'C:\\Program Files (x86)',
    ].filter(Boolean);
    const rels = [
      'Google\\Chrome\\Application\\chrome.exe',
      'Microsoft\\Edge\\Application\\msedge.exe',
      'BraveSoftware\\Brave-Browser\\Application\\brave.exe',
      'Chromium\\Application\\chrome.exe',
    ];
    for (const base of new Set(roots)) {
      for (const rel of rels) platformCandidates.push(path.join(base, rel));
    }
  } else if (process.platform === 'darwin') {
    platformCandidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    );
  } else {
    platformCandidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/microsoft-edge',
      '/usr/bin/microsoft-edge-stable',
      '/usr/bin/brave-browser',
      '/snap/bin/chromium',
    );
  }

  for (const candidate of platformCandidates) {
    if (isExistingFile(candidate)) return candidate;
  }

  const pathNames = process.platform === 'win32'
    ? ['chrome.exe', 'msedge.exe', 'brave.exe']
    : ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser'];
  return searchPathExecutables(pathNames);
}

export function getFreePort() {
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

function normalizeCdpUrl(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^/\s]+$/i.test(trimmed)) return '';
  return trimmed;
}

export async function probeCdpEndpoint(baseUrl, timeoutMs = 1500) {
  const normalized = normalizeCdpUrl(baseUrl);
  if (!normalized) return null;
  try {
    const res = await fetch(`${normalized}/json/version`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const version = await res.json();
    if (!version || typeof version !== 'object') return null;
    return {baseUrl: normalized, version};
  } catch {
    return null;
  }
}

async function openWebSocket(wsUrl, timeoutMs = 10000) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      try { ws.close(); } catch {}
      reject(new Error(`CDP WebSocket connect timeout (${timeoutMs}ms)`));
    }, timeoutMs);
    ws.addEventListener('open', () => { clearTimeout(timer); resolve(); }, {once: true});
    ws.addEventListener('error', err => {
      clearTimeout(timer);
      reject(new Error(`CDP WebSocket error: ${err?.message || 'connection failed'}`));
    }, {once: true});
  });
  return ws;
}

async function createDedicatedTab(baseUrl, version) {
  for (const method of ['PUT', 'GET']) {
    try {
      const res = await fetch(`${baseUrl}/json/new?about:blank`, {
        method,
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const target = await res.json();
        if (target?.id && target?.webSocketDebuggerUrl) {
          return {targetId: target.id, webSocketDebuggerUrl: target.webSocketDebuggerUrl};
        }
      }
    } catch {}
  }

  // Fallback via browser-level CDP WebSocket Target.createTarget
  if (version?.webSocketDebuggerUrl) {
    const browserWs = await openWebSocket(version.webSocketDebuggerUrl, 6000);
    try {
      const targetId = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Target.createTarget timeout')), 5000);
        browserWs.addEventListener('message', ev => {
          const msg = JSON.parse(String(ev.data));
          if (msg.id === 1) {
            clearTimeout(timer);
            if (msg.error) reject(new Error(msg.error.message || 'Target.createTarget failed'));
            else resolve(msg.result?.targetId || '');
          }
        });
        browserWs.send(JSON.stringify({id: 1, method: 'Target.createTarget', params: {url: 'about:blank'}}));
      });
      if (targetId) {
        const listRes = await fetch(`${baseUrl}/json/list`, {signal: AbortSignal.timeout(4000)});
        if (listRes.ok) {
          const list = await listRes.json();
          const page = list.find(t => t.id === targetId && t.webSocketDebuggerUrl);
          if (page) return {targetId, webSocketDebuggerUrl: page.webSocketDebuggerUrl};
        }
      }
    } finally {
      try { browserWs.close(); } catch {}
    }
  }

  throw new Error(`Unable to open a dedicated tab on existing CDP endpoint ${baseUrl}`);
}

async function waitForFirstPageTarget(baseUrl, proc, timeoutMs = 20000) {
  let exitCode = null;
  let exitSignal = null;
  const onExit = (code, signal) => { exitCode = code; exitSignal = signal; };
  proc?.once('exit', onExit);
  const deadline = Date.now() + timeoutMs;
  try {
    while (Date.now() < deadline) {
      if (exitCode !== null || exitSignal !== null) {
        throw new Error(`Browser exited before CDP became ready (code=${exitCode}, signal=${exitSignal})`);
      }
      try {
        const res = await fetch(`${baseUrl}/json/list`, {signal: AbortSignal.timeout(1500)});
        if (res.ok) {
          const targets = await res.json();
          const page = targets.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
          if (page) return {targetId: page.id, webSocketDebuggerUrl: page.webSocketDebuggerUrl};
        }
      } catch {}
      await sleep(150);
    }
    throw new Error(`Timed out waiting for Chrome CDP at ${baseUrl}`);
  } finally {
    proc?.off('exit', onExit);
  }
}

async function waitForBrowserVersion(baseUrl, proc, timeoutMs = 25000) {
  let exitCode = null;
  let exitSignal = null;
  const onExit = (code, signal) => { exitCode = code; exitSignal = signal; };
  proc?.once('exit', onExit);
  const deadline = Date.now() + timeoutMs;
  try {
    while (Date.now() < deadline) {
      if (exitCode !== null || exitSignal !== null) {
        throw new Error(`Browser exited before CDP version became ready (code=${exitCode}, signal=${exitSignal})`);
      }
      const probed = await probeCdpEndpoint(baseUrl, 1500);
      if (probed?.version?.webSocketDebuggerUrl) return probed.version;
      await sleep(150);
    }
    throw new Error(`Timed out waiting for Chrome CDP version at ${baseUrl}`);
  } finally {
    proc?.off('exit', onExit);
  }
}

function getCandidateUserCdpUrls(explicitUrl = '') {
  const urls = [
    normalizeCdpUrl(explicitUrl),
    normalizeCdpUrl(process.env.WISAA_CDP_URL || ''),
    normalizeCdpUrl(process.env.CHROME_CDP_URL || ''),
    ...DEFAULT_USER_CDP_URLS,
  ].filter(Boolean);
  return [...new Set(urls)];
}

async function tryAttachUserCdpPage(urls) {
  for (const url of urls) {
    const probed = await probeCdpEndpoint(url, 1500);
    if (!probed) continue;
    const {targetId, webSocketDebuggerUrl} = await createDedicatedTab(probed.baseUrl, probed.version);
    const ws = await openWebSocket(webSocketDebuggerUrl);
    return {
      ws,
      mode: 'attached-user-browser',
      cdpUrl: probed.baseUrl,
      executablePath: null,
      targetId,
      proc: null,
      async close() {
        try { ws.close(); } catch {}
        try {
          await fetch(`${probed.baseUrl}/json/close/${encodeURIComponent(targetId)}`, {
            signal: AbortSignal.timeout(2000),
          });
        } catch {}
      },
    };
  }
  return null;
}

async function tryAttachUserCdpBrowser(urls) {
  for (const url of urls) {
    const probed = await probeCdpEndpoint(url, 1500);
    if (!probed?.version?.webSocketDebuggerUrl) continue;
    const ws = await openWebSocket(probed.version.webSocketDebuggerUrl);
    return {
      ws,
      versionInfo: probed.version,
      mode: 'attached-user-browser',
      cdpUrl: probed.baseUrl,
      executablePath: null,
      proc: null,
      async close() {
        try { ws.close(); } catch {}
      },
    };
  }
  return null;
}

async function spawnHeadlessBrowser({profileDir, cdpPort, extraArgs = [], linuxNoSandbox = false}) {
  const executablePath = resolveBrowserExecutable();
  if (!executablePath) {
    throw new Error('No Chrome/Edge/Chromium executable found on this machine.');
  }
  if (profileDir) {
    await fs.rm(profileDir, {recursive: true, force: true}).catch(() => {});
    await fs.mkdir(profileDir, {recursive: true});
  }
  const port = cdpPort || await getFreePort();
  const baseArgs = [
    '--headless=new',
    '--no-first-run',
    '--no-default-browser-check',
    `--remote-debugging-port=${port}`,
    ...(profileDir ? [`--user-data-dir=${profileDir}`] : []),
    ...(linuxNoSandbox ? ['--no-sandbox', '--disable-dev-shm-usage'] : []),
    ...extraArgs,
    'about:blank',
  ];
  const proc = spawn(executablePath, baseArgs, {stdio: 'ignore'});
  return {proc, port, executablePath, baseUrl: `http://127.0.0.1:${port}`};
}

function buildHelpfulFailureMessage(spawnErr, urls) {
  return [
    `Browser CDP launch failed (${spawnErr?.message || 'unknown error'}) and no running local browser was reachable at ${urls.join(', ')}.`,
    'Fixes: (1) Install Google Chrome or Microsoft Edge (or set CHROME_BIN), OR',
    '(2) Launch your browser with --remote-debugging-port=9222 (or set WISAA_CDP_URL=http://127.0.0.1:9222) so Wisaa scripts attach to it automatically.',
  ].join(' ');
}

/**
 * Opens a CDP WebSocket connected to a single page target.
 * - Default: spawns isolated headless Chrome/Edge/Chromium; if spawn fails, automatically falls back
 *   to an already-running local user browser via CDP (WISAA_CDP_URL / 127.0.0.1:9222 / 9223).
 * - If WISAA_USE_USER_BROWSER=1 or WISAA_CDP_URL / CHROME_CDP_URL is set: tries user browser first,
 *   then falls back to isolated headless launch (unless WISAA_CDP_STRICT=1).
 */
export async function openWisaaCdpPage({
  profileDir = '',
  cdpPort = 0,
  extraArgs = ['--disable-gpu', '--hide-scrollbars'],
  timeoutMs = 20000,
  preferredCdpUrl = '',
  allowSpawn = !/^(1|true|yes)$/i.test(process.env.WISAA_DISABLE_BROWSER_SPAWN || ''),
} = {}) {
  const explicitCdp = normalizeCdpUrl(preferredCdpUrl || process.env.WISAA_CDP_URL || process.env.CHROME_CDP_URL || '');
  const preferUserBrowser = Boolean(explicitCdp) || /^(1|true|yes)$/i.test(process.env.WISAA_USE_USER_BROWSER || '');
  const strictCdp = /^(1|true|yes)$/i.test(process.env.WISAA_CDP_STRICT || '');
  const userUrls = getCandidateUserCdpUrls(explicitCdp);

  if (preferUserBrowser) {
    const attached = await tryAttachUserCdpPage(userUrls);
    if (attached) return attached;
    if (strictCdp || !allowSpawn) {
      throw new Error(`Could not attach to running browser CDP at ${userUrls.join(', ')}`);
    }
  }

  let lastSpawnError = null;
  if (allowSpawn) {
    const attempts = process.platform === 'linux' ? [false, true] : [false];
    for (const linuxNoSandbox of attempts) {
      let launched = null;
      try {
        const attemptPort = cdpPort && !linuxNoSandbox ? cdpPort : await getFreePort();
        launched = await spawnHeadlessBrowser({profileDir, cdpPort: attemptPort, extraArgs, linuxNoSandbox});
        const target = await waitForFirstPageTarget(launched.baseUrl, launched.proc, timeoutMs);
        const ws = await openWebSocket(target.webSocketDebuggerUrl);
        return {
          ws,
          mode: 'spawned-headless',
          cdpUrl: launched.baseUrl,
          executablePath: launched.executablePath,
          targetId: target.targetId,
          proc: launched.proc,
          async close() {
            try { ws.close(); } catch {}
            try { launched.proc.kill(); } catch {}
            await sleep(300);
            if (profileDir) await fs.rm(profileDir, {recursive: true, force: true}).catch(() => {});
          },
        };
      } catch (err) {
        lastSpawnError = err;
        try { launched?.proc?.kill(); } catch {}
      }
    }
  } else {
    lastSpawnError = new Error('Browser spawn disabled (WISAA_DISABLE_BROWSER_SPAWN=1)');
  }

  // Automatic fallback to user's already-running browser when isolated headless launch fails
  const fallbackAttached = await tryAttachUserCdpPage(userUrls);
  if (fallbackAttached) return fallbackAttached;

  throw new Error(buildHelpfulFailureMessage(lastSpawnError, userUrls));
}

/**
 * Opens a browser-level CDP WebSocket (for suites like check-visual-e2e.mjs that use Target.* / Browser.*).
 */
export async function openWisaaCdpBrowser({
  profileDir = '',
  cdpPort = 0,
  extraArgs = ['--disable-gpu', '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--hide-scrollbars'],
  timeoutMs = 30000,
  preferredCdpUrl = '',
  allowSpawn = !/^(1|true|yes)$/i.test(process.env.WISAA_DISABLE_BROWSER_SPAWN || ''),
} = {}) {
  const explicitCdp = normalizeCdpUrl(preferredCdpUrl || process.env.WISAA_CDP_URL || process.env.CHROME_CDP_URL || '');
  const preferUserBrowser = Boolean(explicitCdp) || /^(1|true|yes)$/i.test(process.env.WISAA_USE_USER_BROWSER || '');
  const strictCdp = /^(1|true|yes)$/i.test(process.env.WISAA_CDP_STRICT || '');
  const userUrls = getCandidateUserCdpUrls(explicitCdp);

  if (preferUserBrowser) {
    const attached = await tryAttachUserCdpBrowser(userUrls);
    if (attached) return attached;
    if (strictCdp || !allowSpawn) {
      throw new Error(`Could not attach to running browser CDP at ${userUrls.join(', ')}`);
    }
  }

  let lastSpawnError = null;
  if (allowSpawn) {
    const attempts = process.platform === 'linux' ? [false, true] : [false];
    for (const linuxNoSandbox of attempts) {
      let launched = null;
      try {
        const attemptPort = cdpPort && !linuxNoSandbox ? cdpPort : await getFreePort();
        launched = await spawnHeadlessBrowser({profileDir, cdpPort: attemptPort, extraArgs, linuxNoSandbox});
        const versionInfo = await waitForBrowserVersion(launched.baseUrl, launched.proc, timeoutMs);
        const ws = await openWebSocket(versionInfo.webSocketDebuggerUrl);
        return {
          ws,
          versionInfo,
          mode: 'spawned-headless',
          cdpUrl: launched.baseUrl,
          executablePath: launched.executablePath,
          proc: launched.proc,
          async close() {
            try { ws.close(); } catch {}
            try { launched.proc.kill(); } catch {}
            await sleep(300);
            if (profileDir) await fs.rm(profileDir, {recursive: true, force: true}).catch(() => {});
          },
        };
      } catch (err) {
        lastSpawnError = err;
        try { launched?.proc?.kill(); } catch {}
      }
    }
  } else {
    lastSpawnError = new Error('Browser spawn disabled (WISAA_DISABLE_BROWSER_SPAWN=1)');
  }

  const fallbackAttached = await tryAttachUserCdpBrowser(userUrls);
  if (fallbackAttached) return fallbackAttached;

  throw new Error(buildHelpfulFailureMessage(lastSpawnError, userUrls));
}
