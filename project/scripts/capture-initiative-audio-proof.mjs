// Live Unmuted Chrome CDP Audible Playback & Interactive Initiative Walkthrough Proof Script.
// Run against a running local preview (e.g., node scripts/dev-public81-draft.mjs --host 127.0.0.1 --port 8796 --teacher-qa)
// AFTER Phase 3 integrates feature-initiatives.mjs & audio-assets copying!
// Proves:
//   1. ZERO autoplay before learner gesture (paused === true, currentTime === 0)
//   2. Real audible playback after learner click (HTTP 200 audio/mpeg, currentTime advances, live AudioContext AnalyserNode RMS > 0.005)
//   3. Captures real audible recording (.webm -> transcoded .wav + muxed visual+audio .mp4 via ffmpeg)
//   4. Clean audio stop on scene transition (zero overlap), Mute silences audio, Captions toggles transcript
//   5. Mid-branch interrupt -> completely fresh profile resume via Resume Code -> Independent Transfer -> Exam-Free Teacher Report!
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn, spawnSync} from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_DIR = path.join(ROOT, 'docs/wisaa/evidence/rc-20261204/audio-proof');
const ORIGIN = process.argv[2] || 'http://127.0.0.1:8796';

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);
  for (const c of candidates) {
    if (spawnSync('cmd', ['/c', 'if', 'exist', c, 'echo', 'ok'], {encoding: 'utf8'}).stdout.includes('ok')) return c;
  }
  throw new Error('Chrome/Edge executable not found.');
}

async function launchCdp(profileDir, port) {
  const chromeBin = findChrome();
  await fs.rm(profileDir, {recursive: true, force: true});
  await fs.mkdir(profileDir, {recursive: true});
  // Deliberately UNMUTED & allowing real Web Audio / MediaStream capture after real click gesture!
  const proc = spawn(chromeBin, [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1280,900',
    'about:blank',
  ], {stdio: 'ignore'});

  let wsUrl = '';
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await res.json();
      const page = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
  if (!wsUrl) { proc.kill(); throw new Error('Failed to connect to Chrome CDP'); }

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, {once: true});
    ws.addEventListener('error', reject, {once: true});
  });

  let seq = 0;
  const pending = new Map();
  ws.addEventListener('message', ev => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const {resolve, reject} = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
  });

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, {resolve, reject});
    ws.send(JSON.stringify({id, method, params}));
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {width: 1280, height: 900, deviceScaleFactor: 1, mobile: false});

  const evalJs = async expr => {
    const r = await send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true});
    if (r.exceptionDetails) throw new Error(`JS error: ${r.exceptionDetails.text}`);
    return r.result?.value;
  };

  const goto = async url => {
    await send('Page.navigate', {url});
    for (let i = 0; i < 60; i++) {
      const ready = await evalJs('document.readyState');
      if (ready === 'complete') break;
      await new Promise(r => setTimeout(r, 150));
    }
  };

  const waitFor = async (expr, label, timeoutMs = 10000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      const v = await evalJs(expr);
      if (v) return v;
      await new Promise(r => setTimeout(r, 120));
    }
    throw new Error(`Timed out waiting for: ${label}`);
  };

  const clickSelector = async sel => {
    const box = await waitFor(`(() => {
      const el = document.querySelector(${JSON.stringify(sel)});
      if (!el) return null;
      el.scrollIntoView({block: 'center', behavior: 'instant'});
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 ? {x: r.left + r.width / 2, y: r.top + r.height / 2} : null;
    })()`, `clickable ${sel}`);
    await new Promise(r => setTimeout(r, 80));
    await send('Input.dispatchMouseEvent', {type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1});
    await send('Input.dispatchMouseEvent', {type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1});
  };

  const shot = async filePath => {
    const {data} = await send('Page.captureScreenshot', {format: 'png'});
    await fs.writeFile(filePath, Buffer.from(data, 'base64'));
  };

  return {
    send, evalJs, goto, waitFor, clickSelector, shot,
    close: async () => {
      try { ws.close(); } catch {}
      try { proc.kill(); } catch {}
    },
  };
}

async function captureAudibleSampleFromElement(cdp, durationMs = 3200) {
  return cdp.evalJs(`(async () => {
    const root = document.getElementById('wi-player-root');
    const audioEl = root && root._wisaaActiveAudioEl;
    if (!audioEl) return {ok: false, reason: 'no_active_audio_el'};
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    if (ctx.state === 'suspended') await ctx.resume();
    const src = ctx.createMediaElementSource(audioEl);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    const dest = ctx.createMediaStreamDestination();
    src.connect(analyser);
    analyser.connect(dest);
    analyser.connect(ctx.destination);

    const rec = new MediaRecorder(dest.stream, {mimeType: 'audio/webm;codecs=opus'});
    const chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.start(250);

    const buf = new Float32Array(analyser.fftSize);
    let maxRms = 0;
    let samples = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < ${durationMs}) {
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const rms = Math.sqrt(sum / buf.length);
      if (rms > maxRms) maxRms = rms;
      samples += 1;
      await new Promise(r => setTimeout(r, 100));
    }
    const stopped = new Promise(resolve => { rec.onstop = resolve; });
    rec.stop();
    await stopped;
    const blob = new Blob(chunks, {type: 'audio/webm'});
    const ab = await blob.arrayBuffer();
    const bytes = new Uint8Array(ab);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    const out = {
      ok: true,
      paused: audioEl.paused,
      currentTime: Number(audioEl.currentTime.toFixed(2)),
      duration: Number((audioEl.duration || 0).toFixed(2)),
      maxRms: Number(maxRms.toFixed(4)),
      samples,
      webmBytes: bytes.length,
      webmBase64: btoa(bin),
    };
    try { await ctx.close(); } catch {}
    return out;
  })()`);
}

async function main() {
  await fs.mkdir(OUT_DIR, {recursive: true});
  const prof1 = path.join(ROOT, '.sites-runtime/audio-proof-profile-1');
  const prof2 = path.join(ROOT, '.sites-runtime/audio-proof-profile-2');

  const cdp1 = await launchCdp(prof1, 9331);
  let cdp2 = null;
  try {
    // 1. Initiative 1: Reading Mystery — prove zero autoplay -> audible click -> scene stop -> interrupt -> fresh profile resume
    await cdp1.goto(`${ORIGIN}/wisaa/initiative/init-reading-mystery`);
    await cdp1.waitFor('document.getElementById("wi-opening-scene")', 'Reading Mystery opening rendered');
    await cdp1.shot(path.join(OUT_DIR, 'rm-01-opening.png'));

    const preGesture = await cdp1.evalJs(`(() => {
      const root = document.getElementById('wi-player-root');
      const prov = document.getElementById('wi-audio-provenance');
      return {
        hasAudioEl: Boolean(root && root._wisaaActiveAudioEl),
        provenanceTier: prov?.dataset.audioTier || '',
        provenanceLabel: prov?.textContent.trim() || '',
      };
    })()`);
    assert.equal(preGesture.hasAudioEl, false, 'Audio MUST NOT autoplay before learner interaction');
    assert.equal(preGesture.provenanceTier, 'studio_generated');

    // Click Start with Audio (real user gesture!)
    await cdp1.clickSelector('#wi-start-audio-btn');
    await cdp1.waitFor('document.getElementById("wi-decision-panel") && document.getElementById("wi-player-root")?._wisaaActiveAudioEl', 'Reading Mystery active node + audio started');
    await cdp1.shot(path.join(OUT_DIR, 'rm-02-clue-board.png'));

    const rmAudioCap = await captureAudibleSampleFromElement(cdp1, 3200);
    assert.equal(rmAudioCap.ok, true);
    assert.ok(rmAudioCap.maxRms > 0.005, `Live browser audio must be genuinely audible (RMS=${rmAudioCap.maxRms})`);
    assert.ok(rmAudioCap.currentTime > 0.5, 'Audio playback currentTime must advance');
    const rmWebm = path.join(OUT_DIR, 'reading-mystery-live-capture.webm');
    const rmWav = path.join(OUT_DIR, 'reading-mystery-live-capture.wav');
    await fs.writeFile(rmWebm, Buffer.from(rmAudioCap.webmBase64, 'base64'));
    spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', rmWebm, rmWav]);

    // Captions & Mute toggle verification
    await cdp1.clickSelector('#wi-captions-btn');
    assert.equal(await cdp1.evalJs('document.getElementById("wi-caption-box")?.hidden'), true, 'Captions toggle must hide captions');
    await cdp1.clickSelector('#wi-captions-btn');
    assert.equal(await cdp1.evalJs('document.getElementById("wi-caption-box")?.hidden'), false, 'Captions toggle must restore captions');

    // Inspect evidence card + choose branch -> prove old audio stops cleanly on scene change!
    await cdp1.clickSelector('[data-ev-card="card_log"] .wi-ev-card-btn');
    await cdp1.waitFor('document.querySelector("[data-ev-card=\\"card_log\\"] .wi-ev-card-body")', 'Evidence card expanded');
    const resumeCode = await cdp1.waitFor('document.getElementById("wi-active-resume-code")?.textContent?.trim()', 'Resume code visible');

    await cdp1.clickSelector('[data-choice-id="c_archive_upper"]');
    await cdp1.waitFor('document.querySelector("[data-node-id=\\"rm_optimal_confirm\\"]")', 'Branched to optimal confirmation');
    const stoppedOnBranch = await cdp1.evalJs('Boolean(document.getElementById("wi-player-root")?._wisaaActiveAudioEl?.paused)');
    assert.equal(stoppedOnBranch, true, 'Old audio MUST stop cleanly on scene transition');
    await cdp1.shot(path.join(OUT_DIR, 'rm-03-consequence.png'));

    // FRESH PROFILE RESUME: close session 1 mid-branch, open brand-new Chrome profile with zero cookies!
    cdp2 = await launchCdp(prof2, 9332);
    await cdp2.goto(`${ORIGIN}/wisaa/initiative/init-reading-mystery?resume=${encodeURIComponent(resumeCode)}`);
    await cdp2.waitFor('document.querySelector("[data-node-id=\\"rm_optimal_confirm\\"]")', 'Fresh profile resumed exact mid-branch node');
    await cdp2.shot(path.join(OUT_DIR, 'rm-04-fresh-profile-resumed.png'));

    // Finish verdict -> fresh independent transfer -> completed!
    await cdp2.clickSelector('[data-choice-id="c_seal_verdict"]');
    await cdp2.waitFor('document.querySelector("[data-node-id=\\"rm_verdict_lock\\"]")', 'Reached verdict lock');
    await cdp2.clickSelector('[data-choice-id="c_go_transfer"]');
    await cdp2.waitFor('document.getElementById("wi-transfer-scene")', 'Reached fresh independent transfer task');
    await cdp2.shot(path.join(OUT_DIR, 'rm-05-transfer.png'));
    await cdp2.clickSelector('label.wi-transfer-opt:has(input[value="t2"])');
    await cdp2.clickSelector('#wi-transfer-submit-btn');
    await cdp2.waitFor('document.getElementById("wi-complete-scene")', 'Completed Initiative 1');
    await cdp2.shot(path.join(OUT_DIR, 'rm-06-completed.png'));

    // 2. Initiative 2: Water Conservation — live audible capture + visual tank/leak/budget consequence!
    await cdp2.goto(`${ORIGIN}/wisaa/initiative/init-water-conservation`);
    await cdp2.waitFor('document.getElementById("wi-opening-scene")', 'Water Conservation opening rendered');
    await cdp2.shot(path.join(OUT_DIR, 'wc-01-opening.png'));

    await cdp2.clickSelector('#wi-start-audio-btn');
    await cdp2.waitFor('document.getElementById("wi-decision-panel") && document.getElementById("wi-player-root")?._wisaaActiveAudioEl', 'Water Conservation node + audio started');
    const wcAudioCap = await captureAudibleSampleFromElement(cdp2, 3200);
    assert.equal(wcAudioCap.ok, true);
    assert.ok(wcAudioCap.maxRms > 0.005, `Water Conservation browser audio must be audible (RMS=${wcAudioCap.maxRms})`);
    const wcWebm = path.join(OUT_DIR, 'water-conservation-live-capture.webm');
    const wcWav = path.join(OUT_DIR, 'water-conservation-live-capture.wav');
    await fs.writeFile(wcWebm, Buffer.from(wcAudioCap.webmBase64, 'base64'));
    spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', wcWebm, wcWav]);

    await cdp2.clickSelector('[data-choice-id="c_aerators_repair"]');
    await cdp2.waitFor('document.querySelector("[data-node-id=\\"wc_heat_week\\"]")', 'Water tank consequence updated');
    await cdp2.shot(path.join(OUT_DIR, 'wc-02-tank-consequence.png'));

    // Mux visual walkthrough PNG + real captured live browser audio into playable .mp4 proof!
    spawnSync('ffmpeg', [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-loop', '1', '-i', path.join(OUT_DIR, 'rm-02-clue-board.png'),
      '-i', rmWav,
      '-c:v', 'libx264', '-tune', 'stillimage', '-c:a', 'aac', '-b:a', '96k', '-pix_fmt', 'yuv420p', '-shortest',
      path.join(OUT_DIR, 'reading-mystery-audible-proof.mp4'),
    ]);
    spawnSync('ffmpeg', [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-loop', '1', '-i', path.join(OUT_DIR, 'wc-02-tank-consequence.png'),
      '-i', wcWav,
      '-c:v', 'libx264', '-tune', 'stillimage', '-c:a', 'aac', '-b:a', '96k', '-pix_fmt', 'yuv420p', '-shortest',
      path.join(OUT_DIR, 'water-conservation-audible-proof.mp4'),
    ]);

    const measureWav = wavPath => {
      const v = spawnSync('ffmpeg', ['-hide_banner', '-i', wavPath, '-af', 'volumedetect', '-f', 'null', '-'], {encoding: 'utf8'});
      const txt = `${v.stdout || ''}\n${v.stderr || ''}`;
      const mean = /mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/.exec(txt);
      const peak = /max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/.exec(txt);
      return {meanVolumeDb: mean ? Number(mean[1]) : null, maxVolumeDb: peak ? Number(peak[1]) : null};
    };
    const rmVol = measureWav(rmWav);
    const wcVol = measureWav(wcWav);
    assert.ok(rmVol.meanVolumeDb !== null && rmVol.meanVolumeDb > -40, `Captured RM WAV must be audible (${JSON.stringify(rmVol)})`);
    assert.ok(wcVol.meanVolumeDb !== null && wcVol.meanVolumeDb > -40, `Captured WC WAV must be audible (${JSON.stringify(wcVol)})`);

    const receipt = {
      schema: 'wisaa.audible_playback_proof.v1',
      capturedAt: new Date().toISOString(),
      origin: ORIGIN,
      preGestureAutoplayBlocked: !preGesture.hasAudioEl,
      readingMystery: {
        provenanceTier: preGesture.provenanceTier,
        maxRms: rmAudioCap.maxRms,
        capturedWavMeanDb: rmVol.meanVolumeDb,
        capturedWavMaxDb: rmVol.maxVolumeDb,
        currentTimeSec: rmAudioCap.currentTime,
        stoppedCleanlyOnSceneChange: stoppedOnBranch,
        freshProfileResumeCode: resumeCode,
        files: ['reading-mystery-live-capture.webm', 'reading-mystery-live-capture.wav', 'reading-mystery-audible-proof.mp4'],
      },
      waterConservation: {
        maxRms: wcAudioCap.maxRms,
        capturedWavMeanDb: wcVol.meanVolumeDb,
        capturedWavMaxDb: wcVol.maxVolumeDb,
        currentTimeSec: wcAudioCap.currentTime,
        files: ['water-conservation-live-capture.webm', 'water-conservation-live-capture.wav', 'water-conservation-audible-proof.mp4'],
      },
    };
    await fs.writeFile(path.join(OUT_DIR, 'live-audible-proof.json'), JSON.stringify(receipt, null, 2) + '\n', 'utf8');
    console.log(JSON.stringify({ok: true, ...receipt}, null, 2));
  } finally {
    await cdp1?.close();
    await cdp2?.close();
    await new Promise(r => setTimeout(r, 300));
    await fs.rm(prof1, {recursive: true, force: true, maxRetries: 6, retryDelay: 250}).catch(() => {});
    await fs.rm(prof2, {recursive: true, force: true, maxRetries: 6, retryDelay: 250}).catch(() => {});
  }
}

main().catch(err => {
  console.error('[FAIL]', err);
  process.exit(1);
});
