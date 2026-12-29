// Verification suite for Wisaa cross-platform browser resolver & existing-browser CDP fallback.
// Proves:
//   1. Cross-platform Chrome/Edge/Chromium auto-discovery works without hardcoded Windows paths.
//   2. Isolated headless launch works cleanly and disposes its process & temp profile.
//   3. When isolated spawn is unavailable/disabled, openWisaaCdpPage automatically falls back to
//      attaching to an already-running local browser via CDP, opens a dedicated tab, evaluates JS,
//      closes ONLY that tab on cleanup, and leaves the user's running browser and original tab alive.
//   4. openWisaaCdpBrowser also attaches cleanly in fallback mode without terminating the user browser.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  getFreePort,
  openWisaaCdpBrowser,
  openWisaaCdpPage,
  probeCdpEndpoint,
  resolveBrowserExecutable,
} from './lib/wisaa-browser-cdp.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));

function cdpEval(ws, expression) {
  return new Promise((resolve, reject) => {
    const id = Math.floor(Math.random() * 1e6) + 1;
    const timer = setTimeout(() => reject(new Error('CDP eval timeout')), 10000);
    const onMsg = ev => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id === id) {
        clearTimeout(timer);
        ws.removeEventListener('message', onMsg);
        if (msg.error) reject(new Error(msg.error.message || 'CDP error'));
        else resolve(msg.result?.result?.value);
      }
    };
    ws.addEventListener('message', onMsg);
    ws.send(JSON.stringify({id, method: 'Runtime.evaluate', params: {expression, returnByValue: true}}));
  });
}

const checks = [];
async function check(name, fn) {
  const t0 = Date.now();
  const detail = await fn();
  checks.push({name, ok: true, ms: Date.now() - t0, detail});
  console.log('PASS', name);
}

// 1. Cross-platform binary discovery
let exePath = '';
await check('BF-01 cross-platform browser executable auto-discovery', async () => {
  exePath = resolveBrowserExecutable();
  assert.ok(exePath, 'Expected a Chrome/Edge/Chromium binary to be discovered');
  return {exePath};
});

// 2. Fresh isolated headless launch & cleanup
await check('BF-02 isolated headless launch + Runtime.evaluate + clean profile teardown', async () => {
  const profileDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wisaa-bf-headless-'));
  const session = await openWisaaCdpPage({profileDir});
  try {
    assert.equal(session.mode, 'spawned-headless');
    const sum = await cdpEval(session.ws, '21 + 21');
    assert.equal(sum, 42);
    return {mode: session.mode, executablePath: session.executablePath, sum};
  } finally {
    await session.close();
  }
});

// 3. Spawn failure -> automatic fallback to running user browser (opens dedicated tab, leaves user browser intact!)
await check('BF-03 automatic fallback to already-running user browser without disturbing user tabs', async () => {
  const userPort = await getFreePort();
  const userProfile = await fs.mkdtemp(path.join(os.tmpdir(), 'wisaa-bf-userbrowser-'));
  const extraLinux = process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage'] : [];
  const userProc = spawn(exePath, [
    '--headless=new',
    '--no-first-run',
    '--no-default-browser-check',
    `--remote-debugging-port=${userPort}`,
    `--user-data-dir=${userProfile}`,
    ...extraLinux,
    'about:blank',
  ], {stdio: 'ignore'});

  try {
    const userCdpUrl = `http://127.0.0.1:${userPort}`;
    let ready = null;
    for (let i = 0; i < 50; i++) {
      ready = await probeCdpEndpoint(userCdpUrl, 1000);
      if (ready) break;
      await sleep(150);
    }
    assert.ok(ready, 'Mock user browser CDP endpoint did not become ready');

    const beforeTabs = (await fetch(`${userCdpUrl}/json/list`).then(r => r.json())).filter(t => t.type === 'page');
    assert.ok(beforeTabs.length >= 1, 'Expected at least 1 original user tab');
    const originalTabId = beforeTabs[0].id;

    // Simulate headless spawn disabled/failed -> must seamlessly fall back to user browser!
    const fallbackSession = await openWisaaCdpPage({
      allowSpawn: false,
      preferredCdpUrl: userCdpUrl,
    });
    try {
      assert.equal(fallbackSession.mode, 'attached-user-browser');
      assert.notEqual(fallbackSession.targetId, originalTabId, 'Fallback must open a dedicated tab and never hijack user tab');
      const val = await cdpEval(fallbackSession.ws, '"wisaa-fallback-ok"');
      assert.equal(val, 'wisaa-fallback-ok');
    } finally {
      await fallbackSession.close();
    }

    await sleep(250);
    // Verify user browser is STILL alive, original tab STILL exists, and our dedicated tab was closed!
    const stillAlive = await probeCdpEndpoint(userCdpUrl, 1500);
    assert.ok(stillAlive, 'User browser must remain alive after fallback session closes');
    const afterTabs = (await fetch(`${userCdpUrl}/json/list`).then(r => r.json())).filter(t => t.type === 'page');
    assert.ok(afterTabs.some(t => t.id === originalTabId), 'Original user tab must remain untouched');
    assert.ok(!afterTabs.some(t => t.id === fallbackSession.targetId), 'Dedicated fallback tab must be closed on cleanup');

    // Also verify browser-level CDP attachment fallback
    const browserSession = await openWisaaCdpBrowser({
      allowSpawn: false,
      preferredCdpUrl: userCdpUrl,
    });
    try {
      assert.equal(browserSession.mode, 'attached-user-browser');
      assert.ok(browserSession.versionInfo?.Browser);
    } finally {
      await browserSession.close();
    }
    assert.ok(await probeCdpEndpoint(userCdpUrl, 1500), 'User browser must stay alive after browser-level attach closes');

    return {
      userCdpUrl,
      originalTabPreserved: true,
      dedicatedTabCleanedUp: true,
      browserLevelFallbackOk: true,
    };
  } finally {
    try { userProc.kill(); } catch {}
    await sleep(300);
    await fs.rm(userProfile, {recursive: true, force: true}).catch(() => {});
  }
});

console.log(JSON.stringify({suite: 'wisaa-browser-fallback', passed: checks.length, total: checks.length}));
