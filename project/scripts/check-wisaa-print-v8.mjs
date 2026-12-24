#!/usr/bin/env node
// Wisaa V8 Pro Print Engine, Table of Specifications, Ink-Saver B&W, Embedded OMR Strip,
// Listening Audio QR Origin Guard & Forms ?format=docx API Hardening Verification Suite.
// Usage:
//   node scripts/check-wisaa-print-v8.mjs
//   node scripts/check-wisaa-print-v8.mjs --render-dir "C:/path/to/scratch/pngs"
// Synthetic data only. Zero external network calls. Cleans up Word COM & Chrome CDP processes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';

import {
  buildExamSheetDocx, buildExamKeyDocx, extractDocxXmlEntries,
  normalizeSaudiPrintOpts, normalizeTurnOverStyle, resolveTurnOverMarker,
  computeSpecTable, resolveSafePublicAudioUrl, isSafePublicAudioUrl,
  collectAuthorizedAudioClips,
} from '../cloudflare/published81/wisaa/docx-export.mjs';
import { CLIENT_MATH_INIT } from '../cloudflare/published81/wisaa/doc-math-qr.mjs';
import { OMR_LAYOUT_V1 } from '../cloudflare/published81/wisaa/omr-sheet.mjs';
import { QUESTION_TYPE_SAMPLES } from '../cloudflare/published81/wisaa/question-samples.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORD_EXE = 'C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE';
const CHROME_EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const args = process.argv.slice(2);
const getArg = flag => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? path.resolve(args[i + 1]) : null;
};
const RENDER_DIR = getArg('--render-dir');
const WORK_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wisaa-print-v8-'));

const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
let canvasLib = null;
try { canvasLib = await import('@napi-rs/canvas'); } catch { /* optional */ }

const checks = [];
async function check(name, fn) {
  const t0 = Date.now();
  try {
    const details = await fn();
    checks.push({ name, passed: true, ms: Date.now() - t0, details: details ?? null });
    console.log(`PASS ${name}`);
  } catch (err) {
    checks.push({ name, passed: false, ms: Date.now() - t0, error: String(err?.stack || err) });
    console.error(`FAIL ${name}\n  ${String(err?.message || err)}`);
  }
}

// ============================================================================
// Helpers: Word 16 COM Batch, Chrome CDP Print, PDF Text/Overlap/PNG Analyzer
// ============================================================================
function listWinword() {
  try {
    const out = execFileSync('tasklist', ['/FI', 'IMAGENAME eq WINWORD.EXE', '/FO', 'CSV', '/NH'], { encoding: 'utf8' });
    return new Set([...out.matchAll(/"WINWORD\.EXE","(\d+)"/gi)].map(m => Number(m[1])));
  } catch { return new Set(); }
}

function runWordComBatch(jobs) {
  if (!fs.existsSync(WORD_EXE)) throw new Error('WINWORD.EXE not found at ' + WORD_EXE);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wisaa-wcom-v8-'));
  const jobsPath = path.join(tmp, 'jobs.json');
  const outPath = path.join(tmp, 'out.json');
  const psPath = path.join(tmp, 'run.ps1');
  fs.writeFileSync(jobsPath, JSON.stringify({ jobs }, null, 2), 'utf8');
  const ps = `
$ErrorActionPreference = 'Stop'
$cfg = Get-Content -Raw -Encoding UTF8 '${jobsPath.replace(/'/g, "''")}' | ConvertFrom-Json
$out = [ordered]@{ wordVersion = $null; jobs = @(); fatal = $null }
$before = @(Get-Process WINWORD -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
$word = $null
Add-Type -AssemblyName System.IO.Compression.FileSystem
try {
  $word = New-Object -ComObject Word.Application
  $after = @(Get-Process WINWORD -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
  $started = @($after | Where-Object { $before -notcontains $_ })
  $word.Visible = $false
  $word.DisplayAlerts = 0
  $origNum = $word.Options.ArabicNumeral
  $out.wordVersion = $word.Version + ' build ' + $word.Build
  foreach ($j in $cfg.jobs) {
    $r = [ordered]@{ label = $j.label; docx = $j.docx; pdf = $j.pdf; opened = $false; pages = 0; tables = 0; xmlParts = 0; xmlErrors = @(); error = $null }
    try {
      $zip = [System.IO.Compression.ZipFile]::OpenRead($j.docx)
      try {
        foreach ($e in $zip.Entries) {
          if ($e.FullName -match '\\.(xml|rels)$') {
            $sr = New-Object System.IO.StreamReader($e.Open(), [System.Text.Encoding]::UTF8)
            $txt = $sr.ReadToEnd(); $sr.Close()
            try { [xml]$x = $txt; $r.xmlParts++ } catch { $r.xmlErrors += ($e.FullName + ': ' + $_.Exception.Message) }
          }
        }
      } finally { $zip.Dispose() }
      $word.Options.ArabicNumeral = if ($j.englishNumerals) { 0 } else { 2 }
      $doc = $word.Documents.Open([string]$j.docx, $false, $true, $false)
      try {
        $r.opened = $true
        $doc.Fields.Update() | Out-Null
        foreach ($sec in $doc.Sections) {
          foreach ($hf in @($sec.Headers.Item(1), $sec.Headers.Item(2), $sec.Footers.Item(1), $sec.Footers.Item(2))) {
            try { $hf.Range.Fields.Update() | Out-Null } catch {}
          }
        }
        $doc.Repaginate()
        $r.pages = $doc.ComputeStatistics(2)
        $r.tables = $doc.Tables.Count
        if ($j.pdf) {
          $dir = Split-Path -Parent $j.pdf
          if ($dir) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
          $doc.ExportAsFixedFormat([string]$j.pdf, 17, $false, 0, 0, 1, 1, 0, $true, $true, 0, $true, $true, $false)
        }
      } finally {
        $saveNo = 0
        $doc.Close([ref]$saveNo) | Out-Null
        [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($doc)
      }
    } catch { $r.error = $_.Exception.Message }
    $out.jobs += $r
  }
  try { $word.Options.ArabicNumeral = $origNum } catch {}
} catch { $out.fatal = $_.Exception.Message }
finally {
  if ($word) { try { $saveNoF = 0; $word.Quit([ref]$saveNoF) } catch {}; [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) }
  [GC]::Collect(); [GC]::WaitForPendingFinalizers()
  Start-Sleep -Milliseconds 800
  foreach ($p in @($started)) { if ($p) { Stop-Process -Id $p -Force -ErrorAction SilentlyContinue } }
  $out | ConvertTo-Json -Depth 6 | Set-Content -Encoding UTF8 '${outPath.replace(/'/g, "''")}'
}
`;
  fs.writeFileSync(psPath, '\uFEFF' + ps, 'utf8');
  const before = listWinword();
  const res = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psPath], { encoding: 'utf8', timeout: 300_000 });
  const leftover = [...listWinword()].filter(p => !before.has(p));
  for (const pid of leftover) { try { process.kill(pid); } catch { /* ignore */ } }
  try {
    if (res.error) throw new Error('PowerShell COM failed: ' + res.error.message);
    if (!fs.existsSync(outPath)) throw new Error('Missing Word COM output: ' + (res.stderr || '').slice(-400));
    const parsed = JSON.parse(fs.readFileSync(outPath, 'utf8').replace(/^\uFEFF/, ''));
    if (parsed.fatal) throw new Error('Word COM fatal: ' + parsed.fatal);
    return parsed;
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

async function analyzePdf(pdfPath, { renderDir = null, prefix = '', scale = 1.35 } = {}) {
  const data = new Uint8Array(fs.readFileSync(pdfPath));
  const doc = await pdfjs.getDocument({ data, disableFontFace: true, verbosity: 0 }).promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const items = tc.items.filter(it => it && typeof it.str === 'string' && it.str.length > 0).map(it => ({
      str: it.str,
      x: Math.round(it.transform[4] * 10) / 10,
      y: Math.round(it.transform[5] * 10) / 10,
      w: Math.round((it.width || 0) * 10) / 10,
    }));
    const text = items.map(i => i.str).join(' ');
    const tofuHits = [...text.matchAll(/[\uFFFD\u25A1\u25AF□]/g)].map(m => m[0]);
    let pngPath = null;
    if (renderDir && canvasLib) {
      fs.mkdirSync(renderDir, { recursive: true });
      const rvp = page.getViewport({ scale });
      const canvas = canvasLib.createCanvas(Math.ceil(rvp.width), Math.ceil(rvp.height));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: rvp }).promise;
      pngPath = path.join(renderDir, `${prefix}-p${p}.png`);
      fs.writeFileSync(pngPath, canvas.toBuffer('image/png'));
    }
    pages.push({ page: p, text, tofuHits, pngPath });
  }
  if (typeof doc.cleanup === 'function') await doc.cleanup();
  return { numPages: pages.length, pages };
}

function normArSearch(s) {
  const norm = String(s || '')
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[يى]/g, 'ي')
    .replace(/[ھة]/g, 'ه');
  const nfkc = norm.replace(/\s+/g, '');
  const revWords = norm.trim().split(/\s+/).reverse().join('');
  return nfkc + '\n' + revWords + '\n' + [...nfkc].reverse().join('');
}

async function startLocalPrintServer() {
  const wisaaDir = path.join(ROOT, 'cloudflare/published81/wisaa');
  const fontsDir = path.join(ROOT, 'static-snapshot/fonts');
  const printCss = fs.readFileSync(path.join(wisaaDir, 'create-print.css'), 'utf8');
  const paperJs = fs.readFileSync(path.join(wisaaDir, 'create-paper.js'), 'utf8');
  const printJs = fs.readFileSync(path.join(wisaaDir, 'create-print.js'), 'utf8');
  const shellJs = CLIENT_MATH_INIT + '\n' + fs.readFileSync(path.join(wisaaDir, 'wisaa-shell.js'), 'utf8');
  const printHtml = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>طباعة الورقة — وِساع</title>
<link rel="stylesheet" href="/wisaa/create-print.css"></head><body class="cp-body">
<div class="cp-toolbar" id="cp-toolbar"><div class="cp-toolbar-info"><h1 class="cp-title">معاينة الطباعة</h1></div></div>
<div id="cp-root" class="cp-root"></div>
<script src="/wisaa/wisaa-shell.js" defer></script>
<script src="/wisaa/create-paper.js" defer></script>
<script src="/wisaa/create-print.js" defer></script>
</body></html>`;
  const server = http.createServer((req, res) => {
    const p = new URL(req.url, 'http://127.0.0.1').pathname;
    if (p === '/wisaa/create/print') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(printHtml); return; }
    if (p === '/wisaa/create-print.css') { res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' }); res.end(printCss); return; }
    if (p === '/wisaa/create-paper.js') { res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' }); res.end(paperJs); return; }
    if (p === '/wisaa/create-print.js') { res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' }); res.end(printJs); return; }
    if (p === '/wisaa/wisaa-shell.js') { res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' }); res.end(shellJs); return; }
    if (p.startsWith('/fonts/')) {
      const f = path.join(fontsDir, path.basename(p));
      if (fs.existsSync(f)) { res.writeHead(200, { 'Content-Type': 'font/woff2' }); res.end(fs.readFileSync(f)); return; }
    }
    res.writeHead(404); res.end('not found');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { server, baseUrl: `http://127.0.0.1:${server.address().port}` };
}

async function runChromePrintJobs(baseUrl, printJobs) {
  if (!fs.existsSync(CHROME_EXE)) throw new Error('chrome.exe not found at ' + CHROME_EXE);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'wisaa-cdp-v8-'));
  const port = 9480 + Math.floor(Math.random() * 400);
  const proc = spawn(CHROME_EXE, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run', '--no-default-browser-check',
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: 'ignore' });
  const results = [];
  try {
    let wsUrl = '';
    for (let i = 0; i < 45; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/json/list`);
        const list = await res.json();
        const tab = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
        if (tab) { wsUrl = tab.webSocketDebuggerUrl; break; }
      } catch { /* wait */ }
      await new Promise(r => setTimeout(r, 200));
    }
    assert.ok(wsUrl, 'Headless Chrome CDP failed to open');
    const ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let mid = 0;
    const pending = new Map();
    ws.onmessage = ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
      }
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++mid;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
    await send('Page.enable');
    await send('Runtime.enable');
    for (const job of printJobs) {
      await send('Page.navigate', { url: `${baseUrl}/wisaa/create/print` });
      await new Promise(r => setTimeout(r, 400));
      await send('Runtime.evaluate', {
        expression: `sessionStorage.setItem('wisaa_create_print_v1', ${JSON.stringify(JSON.stringify(job.payload))}); location.reload();`,
        awaitPromise: false,
      });
      await new Promise(r => setTimeout(r, 850));
      const domCheck = await send('Runtime.evaluate', {
        expression: `(() => {
          if (window.WisaaPrintMeasure) window.WisaaPrintMeasure();
          const p = document.querySelector('.cp-paper');
          const qNum = document.querySelector('.cp-q-num');
          const secR1 = document.querySelector('.cp-sec-r1');
          const omrEl = document.querySelector('.cp-omr-bottom');
          const closingEl = document.querySelector('.cp-closing');
          const footEl = document.querySelector('.cp-foot');
          const tailAnchor = closingEl || footEl;
          const specEl = document.querySelector('.cp-spec-wrap');
          const audioEl = document.querySelector('.cp-audio-qr');
          const turnEls = [...document.querySelectorAll('.cp-turnover')];
          const turnVisible = turnEls.filter(el => {
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden';
          });
          const turnTexts = turnEls.map(el => (el.querySelector('.cp-turnover-text')?.textContent || el.textContent || '').trim());
          const turnPages = turnEls.map(el => Number(el.getAttribute('data-turnover-page') || 0));
          const turnAllBeforeTail = tailAnchor
            ? turnEls.every(el => (el.compareDocumentPosition(tailAnchor) & Node.DOCUMENT_POSITION_FOLLOWING) > 0)
            : true;
          const tText = p ? (p.getAttribute('data-turnover-text') || '') : '';
          const posRel = (omrEl && closingEl) ? (omrEl.compareDocumentPosition(closingEl) & Node.DOCUMENT_POSITION_FOLLOWING) > 0 : null;
          return {
            hasPaper: Boolean(p),
            inkSaverClass: p ? p.classList.contains('cp-ink-saver') : false,
            inkSaverAttr: p ? p.getAttribute('data-ink-saver') : '',
            qNumBg: qNum ? getComputedStyle(qNum).backgroundColor : '',
            qNumColor: qNum ? getComputedStyle(qNum).color : '',
            secR1Bg: secR1 ? getComputedStyle(secR1).backgroundColor : '',
            turnOverStyle: p ? p.getAttribute('data-turnover-style') : '',
            turnOverText: tText,
            turnOverActive: p ? p.getAttribute('data-turnover-active') : '',
            turnOverDomCount: turnEls.length,
            turnOverVisibleCount: turnVisible.length,
            turnOverTexts: turnTexts,
            turnOverPages: turnPages,
            turnOverAllBeforeTail: turnAllBeforeTail,
            turnOverBg: turnEls[0] ? getComputedStyle(turnEls[0]).backgroundColor : '',
            sHasTurnOver: Boolean(turnVisible.length > 0 && tText && document.body.innerText.includes(tText)),
            bodyTextHasTurnOverAr: document.body.innerText.includes('يتبع') || document.body.innerText.includes('اقلب الصفحة'),
            measuredPages: p ? Number(p.getAttribute('data-measured-pages') || 0) : 0,
            hasSpecTable: Boolean(specEl),
            specRows: specEl ? specEl.querySelectorAll('.cp-spec-table > tbody > tr').length : 0,
            specText: specEl ? specEl.innerText : '',
            hasEmbeddedOmr: Boolean(omrEl),
            omrBeforeClosing: posRel,
            omrBubbles: omrEl ? omrEl.querySelectorAll('.cp-omr-cb').length : 0,
            omrFilledKeys: omrEl ? omrEl.querySelectorAll('.cp-omr-b--correct').length : 0,
            omrSeatBoxes: omrEl ? omrEl.querySelectorAll('.cp-omr-seat-box').length : 0,
            hasAudioQr: Boolean(audioEl),
            audioQrSvgCount: audioEl ? audioEl.querySelectorAll('svg').length : 0,
            bodyTextHasSpec: document.body.innerText.includes('جدول المواصفات') || document.body.innerText.includes('Table of Specifications'),
            bodyTextHasAudioQr: document.body.innerText.includes('امسح للاستماع') || document.body.innerText.includes('Scan to Listen'),
          };
        })()`,
        returnByValue: true,
      });
      const pdfRes = await send('Page.printToPDF', {
        printBackground: true,
        preferCSSPageSize: true,
        displayHeaderFooter: false,
      });
      fs.mkdirSync(path.dirname(job.pdfPath), { recursive: true });
      fs.writeFileSync(job.pdfPath, Buffer.from(pdfRes.data, 'base64'));
      if (job.screenPngPath) {
        fs.mkdirSync(path.dirname(job.screenPngPath), { recursive: true });
        await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 1400, deviceScaleFactor: 1, mobile: false });
        const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
        fs.writeFileSync(job.screenPngPath, Buffer.from(shot.data, 'base64'));
      }
      results.push({ label: job.label, pdfPath: job.pdfPath, dom: domCheck.result.value });
    }
    ws.close();
  } finally {
    try { proc.kill(); } catch { /* ignore */ }
    await new Promise(r => setTimeout(r, 250));
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
  }
  return results;
}

// ============================================================================
// Synthetic V8 Test Datasets (Zero Real PII, Rich Units × Bloom × Listening)
// ============================================================================
const SPEC_QS = [
  // Unit 1: القيمة المنزلية (4 items, 6 pts: 1 remember, 1 understand, 1 apply, 1 analyze)
  { id: 'sp1', type: 'mcq', unitAr: 'القيمة المنزلية', bloom: 'remember', points: 1, stem: 'ما القيمة المنزلية للرقم ٧ في العدد ٧٣٤٢؟', options: ['٧', '٧٠', '٧٠٠', '٧٠٠٠'], correctIndex: 3, answerKey: '٧٠٠٠' },
  { id: 'sp2', type: 'mcq', unitAr: 'القيمة المنزلية', bloom: 'understand', points: 1.5, stem: 'أي العبارات التالية تصف تقريب العدد ٤٨٦ لأقرب مئة؟', options: ['٤٠٠', '٤٨٠', '٤٩٠', '٥٠٠'], correctIndex: 3, answerKey: '٥٠٠' },
  { id: 'sp3', type: 'mcq', unitAr: 'القيمة المنزلية', bloom: 'apply', points: 1.5, stem: 'رتّب الأعداد ٥١٢، ٥٢١، ٥٠٩ من الأصغر إلى الأكبر:', options: ['٥٠٩، ٥١٢، ٥٢١', '٥٢١، ٥١٢، ٥٠٩', '٥١٢، ٥٠٩، ٥٢١', '٥٠٩، ٥٢١، ٥١٢'], correctIndex: 0, answerKey: '٥٠٩، ٥١٢، ٥٢١' },
  { id: 'sp4', type: 'mcq', unitAr: 'القيمة المنزلية', bloom: 'analyze', points: 2, stem: 'قارن بين العددين ٣٠٥٤ و ٣٥٠٤ وحدّد سبب كبر الثاني:', options: ['رقم المئات أكبر', 'رقم الآحاد أكبر', 'رقم الآلاف أكبر', 'كلاهما متساويان'], correctIndex: 0, answerKey: 'رقم المئات أكبر' },
  // Unit 2: الكسور الاعتيادية (4 items, 7 pts)
  { id: 'sp5', type: 'mcq', unitAr: 'الكسور الاعتيادية', bloom: 'remember', points: 1, stem: 'ما البسط في الكسر 3/5؟', options: ['3', '5', '8', '2'], correctIndex: 0, answerKey: '3' },
  { id: 'sp6', type: 'mcq', unitAr: 'الكسور الاعتيادية', bloom: 'understand', points: 2, stem: 'أي الكسور التالية يكافئ 1/2؟', options: ['2/3', '3/6', '4/5', '2/5'], correctIndex: 1, answerKey: '3/6' },
  { id: 'sp7', type: 'mcq', unitAr: 'الكسور الاعتيادية', bloom: 'apply', points: 2, stem: 'احسب ناتج جمع 1/4 + 2/4:', options: ['3/8', '3/4', '1/2', '2/8'], correctIndex: 1, answerKey: '3/4' },
  { id: 'sp8', type: 'true_false', unitAr: 'الكسور الاعتيادية', bloom: 'analyze', points: 2, stem: 'الكسر 5/6 أكبر من الكسر 3/4 لأن الفرق إلى الواحد أصغر.', options: ['صواب', 'خطأ'], correctIndex: 0, answerKey: 'صواب' },
  // Unit 3: القياس والهندسة (4 items, 7 pts)
  { id: 'sp9', type: 'mcq', unitAr: 'القياس والهندسة', bloom: 'remember', points: 1, stem: 'كم عدد أضلاع المثلث؟', options: ['٢', '٣', '٤', '٥'], correctIndex: 1, answerKey: '٣' },
  { id: 'sp10', type: 'mcq', unitAr: 'القياس والهندسة', bloom: 'understand', points: 2, stem: 'ما الوحدة الأنسب لقياس طول غرفة الصف؟', options: ['المليمتر', 'السنتيمتر', 'المتر', 'الكيلومتر'], correctIndex: 2, answerKey: 'المتر' },
  { id: 'sp11', type: 'mcq', unitAr: 'القياس والهندسة', bloom: 'apply', points: 2, stem: 'احسب محيط مستطيل طوله ٦ سم وعرضه ٤ سم:', options: ['١٠ سم', '٢٠ سم', '٢٤ سم', '١٦ سم'], correctIndex: 1, answerKey: '٢٠ سم' },
  { id: 'sp12', type: 'short_answer', unitAr: 'القياس والهندسة', bloom: 'analyze', points: 2, stem: 'فسّر لماذا تتضاعف مساحة المربع أربع مرات عند مضاعفة طول ضلعه.', answerKey: 'لأن المساحة تساوي الضلع في نفسه (2×2 = 4 أضعاف).' },
];

const OMR_20_QS = [
  ...Array.from({ length: 16 }, (_, i) => ({
    id: `omr_${i + 1}`, type: 'mcq', unitAr: i < 8 ? 'الوحدة الأولى' : 'الوحدة الثانية',
    bloom: ['remember', 'understand', 'apply', 'analyze'][i % 4], points: 1,
    stem: `سؤال موضوعي لاختبار شريط التظليل المدمج رقم ${i + 1} — اختر الإجابة الصحيحة؟`,
    options: ['الخيار الأول', 'الخيار الثاني', 'الخيار الثالث', 'الخيار الرابع'],
    correctIndex: [0, 2, 1, 3, 2, 0, 3, 1][i % 8],
    answerKey: ['الخيار الأول', 'الخيار الثالث', 'الخيار الثاني', 'الخيار الرابع', 'الخيار الثالث', 'الخيار الأول', 'الخيار الرابع', 'الخيار الثاني'][i % 8],
  })),
  { id: 'omr_17', type: 'true_false', unitAr: 'الوحدة الثانية', bloom: 'understand', points: 1, stem: 'تدور الأرض حول الشمس دورة كاملة كل عام.', options: ['صواب', 'خطأ'], correctIndex: 0, answerKey: 'صواب' },
  { id: 'omr_18', type: 'true_false', unitAr: 'الوحدة الثانية', bloom: 'remember', points: 1, stem: 'الرياض عاصمة المملكة العربية السعودية.', options: ['صواب', 'خطأ'], correctIndex: 0, answerKey: 'صواب' },
  { id: 'omr_19', type: 'short_answer', unitAr: 'الوحدة الثانية', bloom: 'apply', points: 1, stem: 'اذكر مثالًا واحدًا على مصدر طاقة متجددة.', answerKey: 'الطاقة الشمسية' },
  { id: 'omr_20', type: 'short_answer', unitAr: 'الوحدة الثانية', bloom: 'analyze', points: 1, stem: 'لماذا يُفضّل استخدام الطاقة الشمسية؟', answerKey: 'لأنها نظيفة ومتجددة.' },
];

const PACK09_AUDIO_QS = [
  {
    id: 'p09_1', type: 'mcq', unitAr: 'فهم المسموع', bloom: 'understand', points: 2,
    audioUrl: 'https://wisaa.sa/api/wisaa/audio/clip/exam-listen-09-water.m4a',
    audioLang: 'ar-SA',
    audioLabel: 'المقطع الصوتي الأول — ترشيد استهلاك المياه',
    stem: 'ما الموضوع الرئيس للمقطع الصوتي المسموع؟',
    options: ['ترشيد استهلاك المياه في المدرسة والمنزل', 'افتتاح معرض الكتاب السنوي', 'تغيير جدول الحافلات', 'رحلة مدرسية إلى المتحف'],
    correctIndex: 0, answerKey: 'ترشيد استهلاك المياه في المدرسة والمنزل',
  },
  {
    id: 'p09_2', type: 'true_false', unitAr: 'فهم المسموع', bloom: 'remember', points: 2,
    stem: 'يسهم إصلاح التسريبات المائية في الحفاظ على الموارد الطبيعية.',
    options: ['صواب', 'خطأ'], correctIndex: 0, answerKey: 'صواب',
  },
];

const EN_MULTI_QS = Array.from({ length: 16 }, (_, i) => ({
  id: `enm_${i + 1}`, type: 'mcq', unitAr: i < 8 ? 'Vocabulary' : 'Grammar',
  bloom: ['remember', 'understand', 'apply', 'analyze'][i % 4], points: 1,
  stem: `Question ${i + 1}: Choose the grammatically accurate completion for the sentence about daily school routines and science projects.`,
  options: ['writes carefully every morning', 'wrote yesterday at noon', 'writing quickly now', 'written in the lab'],
  correctIndex: i % 4,
  answerKey: ['writes carefully every morning', 'wrote yesterday at noon', 'writing quickly now', 'written in the lab'][i % 4],
}));

const saudiBase = {
  hdr: 'saudi', header: 'saudi', clicheTemplate: 'detailed', mirror: 'detailed', border: true, sigTable: true, basmala: true, ministry: false,
  eduDir: 'إدارة التعليم بمنطقة الرياض', school: 'مدرسة الأفق الابتدائية (نموذج V8)',
  teacher: 'أ. عبدالله السبيعي', principal: 'أ. فهد العتيبي',
  subject: 'الرياضيات', grade: 'الخامس الابتدائي', digits: 'ar', duration: '٤٥ دقيقة',
};

// ============================================================================
// 1. Unit & Parity Checks (OMR Lock, Spec Table Math, Turn-Over Resolver, Audio Origin Guard)
// ============================================================================
await check('V8-PRINT-00-UNIT: OMR studentY0=72 Lock, Spec Table Math, Turn-Over Styles & Strict Audio Origin Guard', () => {
  assert.equal(OMR_LAYOUT_V1.studentBlock.y0, 72, 'OMR studentY0=72 MUST remain untouched');
  const norm = normalizeSaudiPrintOpts({
    inkSaver: true, color: 'teal', turnOverStyle: 'ar_flip', embeddedOmrStrip: true, includeSpecTable: true,
    audioUrl: 'https://wisaa.sa/api/wisaa/audio/clip/step-listen-1.mp3',
  });
  assert.equal(norm.inkSaver, true);
  assert.equal(norm.color, 'bw', 'inkSaver must force monochrome bw palette');
  assert.equal(norm.turnOverStyle, 'ar_flip');
  assert.equal(norm.embeddedOmrStrip, true);
  assert.equal(norm.includeSpecTable, true);
  assert.equal(norm.ministry, false);
  assert.equal(norm.gov2, '');

  // All 5 turnOverStyle tokens
  assert.deepEqual(resolveTurnOverMarker('auto', false), { style: 'ar_arrow', text: 'يتبع ←', isLtr: false });
  assert.deepEqual(resolveTurnOverMarker('auto', true), { style: 'en_turnover', text: 'Turn over →', isLtr: true });
  assert.deepEqual(resolveTurnOverMarker('ar_arrow', true), { style: 'ar_arrow', text: 'يتبع ←', isLtr: false });
  assert.deepEqual(resolveTurnOverMarker('ar_flip', false), { style: 'ar_flip', text: 'اقلب الصفحة ←', isLtr: false });
  assert.deepEqual(resolveTurnOverMarker('en_turnover', false), { style: 'en_turnover', text: 'Turn over →', isLtr: true });
  assert.deepEqual(resolveTurnOverMarker('none', false), { style: 'none', text: '', isLtr: false });
  assert.equal(normalizeTurnOverStyle('اقلب الصفحة'), 'ar_flip');

  // Table of Specifications math accuracy (exact points + 100% weight sum)
  const specDocx = computeSpecTable(SPEC_QS, 20, false);
  assert.equal(specDocx.rows.length, 3);
  assert.equal(specDocx.totals.count, 12);
  assert.equal(specDocx.totals.points, 20);
  assert.equal(specDocx.totals.remember, 3);
  assert.equal(specDocx.totals.understand, 3);
  assert.equal(specDocx.totals.apply, 3);
  assert.equal(specDocx.totals.analyze, 3);
  const wSum = Math.round(specDocx.rows.reduce((s, r) => s + r.weightPct, 0) * 10) / 10;
  assert.equal(wSum, 100, `Weight percentages must sum to 100%, got ${wSum}`);
  assert.equal(specDocx.rows[0].points, 6);
  assert.equal(specDocx.rows[0].weightPct, 30);
  assert.equal(specDocx.rows[1].points, 7);
  assert.equal(specDocx.rows[1].weightPct, 35);
  assert.equal(specDocx.rows[2].points, 7);
  assert.equal(specDocx.rows[2].weightPct, 35);

  // Verify create-paper.js VM parity for computeSpecTable, resolveTurnOverMarker & resolveSafePublicAudioUrl
  const fakeDoc = { createElement: () => ({ style: { setProperty() {} }, setAttribute() {}, appendChild() {} }), createElementNS: () => ({ setAttribute() {}, appendChild() {} }), createTextNode: () => ({}) };
  const sb = { window: null, document: fakeDoc, TextEncoder, URL };
  sb.window = sb;
  vm.runInNewContext(CLIENT_MATH_INIT, sb);
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'cloudflare/published81/wisaa/create-paper.js'), 'utf8'), sb);
  const specBrowser = sb.WisaaPaper.computeSpecTable(SPEC_QS, 20, false);
  assert.deepEqual(JSON.parse(JSON.stringify(specBrowser)), specDocx, 'Browser and DOCX computeSpecTable must be 100% identical');

  // Regression (Defect 2): Bare Arabic Bloom labels (no ال prefix) + prefixed + English synonyms MUST match 100% in DOCX & Chrome
  const bareArabicBloomQs = [
    { id: 'ba1', type: 'mcq', unitAr: 'الأولى', bloom: 'تذكر', points: 1, stem: 'س١' },
    { id: 'ba2', type: 'mcq', unitAr: 'الأولى', bloom: 'فهم', points: 1, stem: 'س٢' },
    { id: 'ba3', type: 'mcq', unitAr: 'الأولى', bloom: 'تطبيق', points: 1, stem: 'س٣' },
    { id: 'ba4', type: 'mcq', unitAr: 'الأولى', bloom: 'تحليل', points: 1, stem: 'س٤' },
    { id: 'ba5', type: 'mcq', unitAr: 'الثانية', bloom: 'معرفة', points: 1, stem: 'س٥' },
    { id: 'ba6', type: 'mcq', unitAr: 'الثانية', bloom: 'استيعاب', points: 1, stem: 'س٦' },
    { id: 'ba7', type: 'mcq', unitAr: 'الثانية', bloom: 'تقويم', points: 1, stem: 'س٧' },
    { id: 'ba8', type: 'mcq', unitAr: 'الثانية', bloom: 'حفظ', points: 1, stem: 'س٨' },
  ];
  const baDocx = computeSpecTable(bareArabicBloomQs, 8, false);
  const baBrowser = JSON.parse(JSON.stringify(sb.WisaaPaper.computeSpecTable(bareArabicBloomQs, 8, false)));
  assert.deepEqual(baDocx, baBrowser, 'Bare Arabic Bloom labels MUST match 100% between DOCX and Chrome');
  assert.deepEqual(
    { remember: baDocx.totals.remember, understand: baDocx.totals.understand, apply: baDocx.totals.apply, analyze: baDocx.totals.analyze },
    { remember: 3, understand: 2, apply: 1, analyze: 2 },
    'Bare Arabic Bloom labels must map accurately (3/2/1/2)',
  );

  // Regression (Defect 3): Stem-inferred Bloom keywords (Arabic & English) MUST match 100% between DOCX and Chrome
  const stemInferredQs = [
    { id: 'si1', type: 'mcq', unitAr: 'جبر', points: 1, stem: 'برهن صحة العبارة التالية.' },
    { id: 'si2', type: 'mcq', unitAr: 'جبر', points: 1, stem: 'ناقش أثر التغير في القيمة ثم قيّم النتيجة.' },
    { id: 'si3', type: 'mcq', unitAr: 'جبر', points: 1, stem: 'أثبت أن المثلثين متطابقان.' },
    { id: 'si4', type: 'mcq', unitAr: 'EN', points: 1, stem: 'Compare and justify how you infer the trend.' },
    { id: 'si5', type: 'mcq', unitAr: 'هندسة', points: 1, stem: 'حلّ المعادلة ثم طبّق القانون لحساب مساحة وحجم ووزن المجسم.' },
    { id: 'si6', type: 'mcq', unitAr: 'EN', points: 1, stem: 'Compute and apply the rule to find the value.' },
    { id: 'si7', type: 'mcq', unitAr: 'لغتي', points: 1, stem: 'ما المقصود بالمفهوم الذي يُعبّر عن الظاهرة؟' },
    { id: 'si8', type: 'mcq', unitAr: 'EN', points: 1, stem: 'Describe why we interpret this meaning.' },
    { id: 'si9', type: 'mcq', unitAr: 'علوم', points: 1, stem: 'ما عاصمة المملكة العربية السعودية؟' },
  ];
  const siDocx = computeSpecTable(stemInferredQs, 9, false);
  const siBrowser = JSON.parse(JSON.stringify(sb.WisaaPaper.computeSpecTable(stemInferredQs, 9, false)));
  assert.deepEqual(siDocx, siBrowser, 'Stem-inferred Bloom counts MUST match 100% between DOCX and Chrome');
  assert.deepEqual(
    { remember: siDocx.totals.remember, understand: siDocx.totals.understand, apply: siDocx.totals.apply, analyze: siDocx.totals.analyze },
    { remember: 1, understand: 2, apply: 2, analyze: 4 },
    'Stem-inferred Bloom buckets must classify accurately (1/2/2/4)',
  );

  // Strict Audio QR Origin & Security Guard (blocked vs allowed, incl. trailing-dot FQDN bypass regression)
  const blockedUrls = [
    'http://localhost:8787/api/wisaa/audio/clip/step-listen-1.mp3',
    'https://localhost/api/wisaa/audio/clip/step-listen-1.mp3',
    'https://localhost./api/wisaa/audio/clip/leak.m4a',
    'https://sub.localhost/a.mp3',
    'https://sub.localhost./a.m4a',
    'https://127.0.0.1/a.mp3',
    'https://127.0.0.1./a.m4a',
    'https://127.0.0.1:8787/a.mp3',
    'https://0.0.0.0/a.mp3',
    'https://10.0.0.5/a.mp3',
    'https://10.0.0.5./a.m4a',
    'https://192.168.1.10/a.mp3',
    'https://172.16.0.1/a.mp3',
    'https://172.31.255.1/a.mp3',
    'https://169.254.169.254/a.mp3',
    'https://100.64.0.1/a.mp3',
    'https://[::1]/a.mp3',
    'https://[::ffff:127.0.0.1]/a.mp3',
    'https://fe80::1/a.mp3',
    'https://school.local/a.mp3',
    'https://printer.local./a.m4a',
    'https://srv.internal./a.m4a',
    'https://wisaa.test/a.mp3',
    'https://app.test./a.m4a',
    'https://intranet/a.mp3',
    'https://intranet./a.m4a',
    'https://wisaa..sa/a.mp3',
    'http://wisaa.sa/api/wisaa/audio/clip/step-listen-1.mp3',
    '/' + '/wisaa.sa/api/wisaa/audio/clip/step-listen-1.mp3',
    'javascript:alert(1)',
    'data:audio/mpeg;base64,AAA',
    'https://wisaa.sa/api/wisaa/audio/clip/step-listen-1.mp3?transcript=secret',
    'https://wisaa.sa/api/wisaa/audio/clip/step-listen-1.mp3?answerKey=A',
    'https://wisaa.sa/api/wisaa/audio/clip/step-listen-1.mp3#transcript=leak',
    'https://user:pass@wisaa.sa/a.mp3',
  ];
  for (const u of blockedUrls) {
    assert.equal(isSafePublicAudioUrl(u), false, `DOCX guard MUST block: ${u}`);
    assert.equal(sb.WisaaPaper.resolveSafePublicAudioUrl(u, ''), '', `Browser guard MUST block: ${u}`);
  }
  assert.equal(resolveSafePublicAudioUrl('/api/wisaa/audio/clip/step-listen-1.mp3', 'http://127.0.0.1:8787'), '', 'Relative audio on localhost must be blocked');
  assert.equal(resolveSafePublicAudioUrl('/api/wisaa/audio/clip/step-listen-1.mp3', 'https://wisaa.sa'), 'https://wisaa.sa/api/wisaa/audio/clip/step-listen-1.mp3');
  assert.equal(sb.WisaaPaper.resolveSafePublicAudioUrl('/api/wisaa/audio/clip/step-listen-1.mp3', 'https://wisaa.sa'), 'https://wisaa.sa/api/wisaa/audio/clip/step-listen-1.mp3');
  assert.equal(isSafePublicAudioUrl('https://wisaa.sa/api/wisaa/audio/clip/step-listen-1.mp3'), true);

  // V8-RV-08: Audio QR language & origin guard (no cross-language leak, no fake wisaa.sa fallback)
  assert.equal(collectAuthorizedAudioClips(PACK09_AUDIO_QS, { audioAuthorized: true }, false, true).length, 0, 'Arabic audio clip MUST be blocked on English exam');
  assert.equal(collectAuthorizedAudioClips([{ audioUrl: 'https://demo.workers.dev/api/wisaa/audio/clip/step-listen-1.mp3', audioLang: 'en-US' }], { audioAuthorized: true }, false, false).length, 0, 'English audio clip MUST be blocked on Arabic exam');
  assert.equal(collectAuthorizedAudioClips([{ audioUrl: '/api/wisaa/audio/clip/exam-listen-09-water.m4a', audioLang: 'ar-SA' }], { audioAuthorized: true, publicOrigin: '' }, false, false).length, 0, 'Relative audio URL without publicOrigin MUST NOT invent fake wisaa.sa');
  assert.equal(collectAuthorizedAudioClips([{ audioUrl: 'https://other.example.org/api/wisaa/audio/clip/exam-listen-09-water.m4a', audioLang: 'ar-SA' }], { audioAuthorized: true, publicOrigin: 'https://demo.workers.dev' }, false, false).length, 0, 'Audio URL from mismatched origin MUST be blocked when publicOrigin is set');
  assert.equal(collectAuthorizedAudioClips([{ audioUrl: '/api/wisaa/audio/clip/exam-listen-09-water.m4a', audioLang: 'ar-SA' }], { audioAuthorized: true, publicOrigin: 'https://demo.workers.dev' }, false, false).length, 1, 'Language-matched authorized relative audio with publicOrigin MUST pass');

  // V8-RV-14: computeSpecTable prefers real lessonAr over unitAr when present
  const lessonSpec = computeSpecTable([
    { id: 'l1', type: 'mcq', lessonAr: 'الخلايا', unitAr: 'الوحدة الأولى', bloom: 'remember', points: 2 },
    { id: 'l2', type: 'mcq', lessonAr: 'جهاز الدوران', unitAr: 'الوحدة الأولى', bloom: 'apply', points: 2 },
  ], 4, false);
  assert.deepEqual(lessonSpec.rows.map(r => r.topic), ['الخلايا', 'جهاز الدوران'], 'computeSpecTable MUST trace real lessonAr over synthetic/coarse unitAr');

  return { blockedTested: blockedUrls.length, specUnits: specDocx.rows.length, specTotal: specDocx.totals.points };
});

// ============================================================================
// 2. Build Real V8 DOCX Files + Open/Export via Microsoft Word 16 COM
// ============================================================================
const wordJobs = [];
const emitDocx = (label, bytes, englishNumerals = false) => {
  const docxPath = path.join(WORK_DIR, `${label}.docx`);
  const pdfPath = path.join(WORK_DIR, `${label}.pdf`);
  fs.writeFileSync(docxPath, bytes);
  wordJobs.push({ label, docx: docxPath, pdf: pdfPath, englishNumerals });
  return { docxPath, pdfPath, xmlEntries: extractDocxXmlEntries(bytes) };
};

// Ink-Saver B&W (even when color='teal' passed -> must strip all color!)
const inkStu = emitDocx('v8-inksaver-student', buildExamSheetDocx({
  title: 'اختبار الرياضيات — وضع توفير الحبر', modelId: 'v8-ink', forms: [{ label: 'أ', questions: SPEC_QS }],
  opts: { ...saudiBase, color: 'teal', inkSaver: true, includeSpecTable: true, total: 20 },
}));
const inkKey = emitDocx('v8-inksaver-key', buildExamKeyDocx({
  title: 'اختبار الرياضيات — وضع توفير الحبر', modelId: 'v8-ink', forms: [{ label: 'أ', questions: SPEC_QS }],
  opts: { ...saudiBase, color: 'teal', inkSaver: true, includeSpecTable: true, total: 20 },
}));
const inkInPlace = emitDocx('v8-inksaver-inplace-key', buildExamKeyDocx({
  title: 'اختبار الرياضيات — مفتاح مضمن مع جدول المواصفات', modelId: 'v8-ink-ip', forms: [{ label: 'أ', questions: SPEC_QS }],
  opts: { ...saudiBase, color: 'teal', inkSaver: true, inPlaceKey: true, includeSpecTable: true, total: 20 },
}));
// P0 Regression: Detailed In-Place Math Key with stacked & mixed OMML fractions (3/4 and 2 3/4)
const mathFracKey = emitDocx('v8-math-frac-inplace-key', buildExamKeyDocx({
  title: 'اختبار الرياضيات — الكسور', modelId: 'v8-math-frac',
  forms: [{
    label: 'ب',
    questions: [
      { id: 'mf1', type: 'mcq', points: 2, lessonAr: 'جمع الكسور', bloom: 'apply', stem: 'احسب ناتج جمع 1/4 + 2/4 =', options: ['3/8', '3/4', '1/2', '2/8'], correctIndex: 1, answerKey: '3/4' },
      { id: 'mf2', type: 'mcq', points: 2, lessonAr: 'الأعداد الكسرية', bloom: 'understand', stem: 'اكتب 11/4 على صورة عدد كسري:', options: ['2 3/4', '3 1/4', '2 1/4', '1 3/4'], correctIndex: 0, answerKey: '2 3/4' },
    ],
  }],
  opts: { ...saudiBase, inPlaceKey: true, total: 4 },
}));

// Turn-Over Marker: all 5 styles on multi-page + 1-page negative test
const turnFlip = emitDocx('v8-turnover-ar-flip', buildExamSheetDocx({
  title: 'اختبار متعدد الصفحات — الرياضيات', modelId: 'v8-tf', forms: [{ label: 'أ', questions: OMR_20_QS }],
  opts: { ...saudiBase, turnOverStyle: 'ar_flip', total: 20 },
}));
const turnArrow = emitDocx('v8-turnover-ar-arrow', buildExamSheetDocx({
  title: 'اختبار متعدد الصفحات — العلوم', modelId: 'v8-ta', forms: [{ label: 'أ', questions: OMR_20_QS }],
  opts: { ...saudiBase, turnOverStyle: 'ar_arrow', total: 20 },
}));
const turnEn = emitDocx('v8-turnover-en', buildExamSheetDocx({
  title: 'English Turn-Over Verification Exam', modelId: 'v8-te', forms: [{ label: 'A', questions: EN_MULTI_QS }],
  opts: { ...saudiBase, isLtr: true, digits: 'en', subject: 'English Language', grade: '5th Primary', turnOverStyle: 'auto', total: 16 },
}), true);
const turnNone = emitDocx('v8-turnover-none', buildExamSheetDocx({
  title: 'اختبار الرياضيات الشامل — بلا تذييل إضافي', modelId: 'v8-tn', forms: [{ label: 'أ', questions: OMR_20_QS }],
  opts: { ...saudiBase, turnOverStyle: 'none', total: 20 },
}));
const turnOnePage = emitDocx('v8-turnover-1page', buildExamSheetDocx({
  title: 'اختبار صفحة واحدة', modelId: 'v8-t1', forms: [{ label: 'أ', questions: PACK09_AUDIO_QS }],
  opts: { ...saudiBase, clicheTemplate: 'compact', mirror: 'compact', turnOverStyle: 'ar_flip', total: 4 },
}));

// Embedded Compact Bottom OMR Bubble Strip (Arabic 20Q + English 16Q)
const omrStuAr = emitDocx('v8-embedded-omr-student-ar', buildExamSheetDocx({
  title: 'اختبار العلوم — مع شريط التظليل المدمج', modelId: 'v8-omr-ar', forms: [{ label: 'ب', questions: OMR_20_QS }],
  opts: { ...saudiBase, clicheTemplate: 'compact', mirror: 'compact', embeddedOmrStrip: true, inkSaver: true, total: 20 },
}));
const omrStuEn = emitDocx('v8-embedded-omr-student-en', buildExamSheetDocx({
  title: 'English Exam — Compact OMR Strip', modelId: 'v8-omr-en', forms: [{ label: 'A', questions: EN_MULTI_QS }],
  opts: { ...saudiBase, clicheTemplate: 'compact', mirror: 'compact', isLtr: true, digits: 'en', subject: 'English Language', grade: '5th Primary', embeddedOmrStrip: true, total: 16 },
}), true);

// Listening Audio QR Badge (Pack 09+): Public HTTPS Key, Authorized Student, Unauthorized Student, Localhost Blocked
const audioKeyPublic = emitDocx('v8-audio-qr-key-public', buildExamKeyDocx({
  title: 'اختبار الاستماع (الحزمة 09)', modelId: 'v8-p09-pub', forms: [{ label: 'أ', questions: PACK09_AUDIO_QS }],
  opts: { ...saudiBase, clicheTemplate: 'compact', mirror: 'compact', includeSpecTable: true, total: 4 },
}));
const audioStuAuth = emitDocx('v8-audio-qr-student-auth', buildExamSheetDocx({
  title: 'ورقة الاستماع المأذونة (الحزمة 09)', modelId: 'v8-p09-sauth', forms: [{ label: 'أ', questions: PACK09_AUDIO_QS }],
  opts: { ...saudiBase, clicheTemplate: 'compact', mirror: 'compact', audioAuthorized: true, total: 4 },
}));
const audioStuUnauth = emitDocx('v8-audio-qr-student-unauth', buildExamSheetDocx({
  title: 'ورقة طالب غير مأذونة للصوت', modelId: 'v8-p09-sunauth', forms: [{ label: 'أ', questions: PACK09_AUDIO_QS }],
  opts: { ...saudiBase, clicheTemplate: 'compact', mirror: 'compact', total: 4 },
}));
const audioKeyLocalhost = emitDocx('v8-audio-qr-key-localhost', buildExamKeyDocx({
  title: 'اختبار الاستماع على localhost', modelId: 'v8-p09-loc', forms: [{ label: 'أ', questions: PACK09_AUDIO_QS.map(q => ({ ...q, audioUrl: 'http://localhost:8787/api/wisaa/audio/clip/step-listen-1.mp3' })) }],
  opts: { ...saudiBase, clicheTemplate: 'compact', mirror: 'compact', audioUrl: 'http://127.0.0.1:8787/api/wisaa/audio/clip/step-listen-1.mp3', total: 4 },
}));

let wordVersion = null;
await check('V8-PRINT-01-WORD16-COM: Real Word 16 COM Opens All 14 V8 DOCX Packages (0 XML Errors) & Exports PDFs', () => {
  const res = runWordComBatch(wordJobs);
  wordVersion = res.wordVersion;
  for (const j of res.jobs) {
    assert.equal(j.opened, true, `Word failed to open ${j.label}: ${j.error}`);
    assert.equal(j.xmlErrors.length, 0, `XML errors in ${j.label}: ${j.xmlErrors.join('; ')}`);
    assert.ok(j.pages >= 1, `Invalid page count for ${j.label}`);
    assert.ok(fs.existsSync(j.pdf), `Word PDF missing for ${j.label}`);
  }
  return { wordVersion, converted: res.jobs.length, pages: Object.fromEntries(res.jobs.map(j => [j.label, j.pages])) };
});

await check('V8-PRINT-02-WORD-AUDIT: Ink-Saver, All 5 Turn-Over Styles, Spec Table Key-Only (0 Student Leak), Embedded OMR & Audio QR', async () => {
  // 1. Ink-Saver OOXML audit (zero colored fills / accents in student & key!)
  const inkStuXml = inkStu.xmlEntries['word/document.xml'];
  const inkKeyXml = inkKey.xmlEntries['word/document.xml'];
  const inkIpXml = inkInPlace.xmlEntries['word/document.xml'];
  for (const badCol of ['1D4ED8', 'EFF6FF', 'DC2626', 'FEF08A', '6D28D9']) {
    assert.ok(!inkStuXml.includes(badCol), `Ink-saver student DOCX must not contain color ${badCol}`);
    assert.ok(!inkKeyXml.includes(badCol), `Ink-saver key DOCX must not contain color ${badCol}`);
    assert.ok(!inkIpXml.includes(badCol), `Ink-saver in-place key DOCX must not contain color ${badCol}`);
  }
  assert.ok(inkStuXml.includes('000000') && inkStuXml.includes('F5F5F5'), 'Ink-saver DOCX uses crisp #000000 and #F5F5F5');
  // V8-RV-09 / V8-RV-11: Detailed standalone Cover Page 1 (page break before Q1, zero ministry default, zero dev tokens)
  assert.ok(inkStuXml.includes('<w:br w:type="page"/>'), 'Detailed template MUST have explicit page break after standalone Cover Page 1');
  const inkCoverPart = inkStuXml.slice(0, inkStuXml.indexOf('<w:br w:type="page"/>'));
  assert.ok(!inkCoverPart.includes('القيمة المنزلية'), 'Standalone Cover Page 1 MUST contain ZERO questions');
  assert.ok(!inkStuXml.includes('وزارة التعليم'), 'Default DOCX MUST NOT hardcode وزارة التعليم');
  for (const devTok of ['توفير الحبر', 'نموذج V8', 'Ink-Saver', 'K01', 'ws-']) {
    assert.ok(!inkStuXml.includes(devTok), `Student DOCX MUST strip internal dev token: ${devTok}`);
  }

  // 2. Spec Table: 0 leakage in Student DOCX/PDF even though includeSpecTable:true was passed!
  assert.ok(!inkStuXml.includes('جدول المواصفات') && !inkStuXml.includes('Table of Specifications'), 'Student DOCX MUST NEVER leak Table of Specifications');
  // P0 Regression: Highlighted OMML fraction answers (3/4 & 2 3/4) in Detailed in-place Teacher Key MUST NOT vanish!
  const mfXml = mathFracKey.xmlEntries['word/document.xml'];
  assert.ok(/<m:f><m:num>[^<]*<m:r>.*?B91C1C.*?<m:t[^>]*>٣<\/m:t>.*?<m:den>.*?<m:t[^>]*>٤<\/m:t>/.test(mfXml), 'Highlighted 3/4 OMML fraction MUST be preserved in Word DOCX XML');
  assert.ok(/<m:oMath><m:r>.*?B91C1C.*?<m:t[^>]*>٢ <\/m:t>.*?<m:f>.*?<m:t[^>]*>٣<\/m:t>.*?<m:t[^>]*>٤<\/m:t>/.test(mfXml), 'Highlighted 2 3/4 mixed OMML fraction MUST be preserved in Word DOCX XML');
  const mfPdf = await analyzePdf(mathFracKey.pdfPath, { renderDir: RENDER_DIR, prefix: 'word-math-frac-key' });
  assert.equal(mfPdf.pages.reduce((s, p) => s + p.tofuHits.length, 0), 0, 'Zero tofu in Math OMML fraction key PDF');
  const mfP2Txt = mfPdf.pages[mfPdf.numPages - 1].text;
  assert.ok((mfP2Txt.match(/٣/g) || []).length >= 4 && (mfP2Txt.match(/٤/g) || []).length >= 8 && (mfP2Txt.match(/٢/g) || []).length >= 5, `Word 16 Math Key PDF must retain visible highlighted 3/4 & 2 3/4 digits, got: ${mfP2Txt}`);
  // P1 Regression: Compact Word footers MUST NOT leak raw modelId slugs
  assert.ok(!omrStuAr.xmlEntries['word/footer1.xml'].includes('v8-omr-ar'), 'Compact Word footer MUST NOT leak raw modelId slug');
  assert.ok(!audioKeyPublic.xmlEntries['word/footer1.xml'].includes('v8-p09-pub'), 'Compact Key Word footer MUST NOT leak raw modelId slug');
  assert.ok(inkKeyXml.includes('جدول المواصفات الوزاري'), 'Separate Teacher Key DOCX MUST contain Table of Specifications');
  assert.ok(inkIpXml.includes('جدول المواصفات الوزاري'), 'In-place Teacher Key DOCX MUST contain Table of Specifications');
  const inkStuPdf = await analyzePdf(inkStu.pdfPath, { renderDir: RENDER_DIR, prefix: 'word-inksaver-student' });
  const inkKeyPdf = await analyzePdf(inkKey.pdfPath, { renderDir: RENDER_DIR, prefix: 'word-inksaver-key-spec' });
  const inkIpPdf = await analyzePdf(inkInPlace.pdfPath, { renderDir: RENDER_DIR, prefix: 'word-inksaver-inplace-spec' });
  assert.equal(inkStuPdf.pages.reduce((s, p) => s + p.tofuHits.length, 0), 0, 'Zero tofu in ink-saver student PDF');
  assert.equal(inkKeyPdf.pages.reduce((s, p) => s + p.tofuHits.length, 0), 0, 'Zero tofu in ink-saver key+spec PDF');
  assert.ok(!normArSearch(inkStuPdf.pages.map(p => p.text).join('')).includes('جدولالمواصفات'), 'Student PDF zero spec table leak');
  const keySearch = normArSearch(inkKeyPdf.pages.map(p => p.text).join(''));
  assert.ok(keySearch.includes('جدولالمواصفات') && keySearch.includes('المنزل') && keySearch.includes('الكسور') && keySearch.includes('الهندس'), 'Teacher Key PDF renders full Spec Table units');

  // 3. Turn-Over Markers: all 5 styles in Word 16 exported PDFs, NEVER on last page!
  const tfPdf = await analyzePdf(turnFlip.pdfPath, { renderDir: RENDER_DIR, prefix: 'word-turnover-flip' });
  assert.ok(tfPdf.numPages >= 2, `ar_flip test doc must be >= 2 pages, got ${tfPdf.numPages}`);
  assert.ok(normArSearch(tfPdf.pages[0].text).includes('اقلبالصفحه'), 'ar_flip Page 1 MUST show اقلب الصفحة');
  assert.ok(!normArSearch(tfPdf.pages[tfPdf.numPages - 1].text).includes('اقلبالصفحه'), 'ar_flip LAST page MUST NOT show اقلب الصفحة');

  const taPdf = await analyzePdf(turnArrow.pdfPath);
  assert.ok(taPdf.numPages >= 2, `ar_arrow test doc must be >= 2 pages, got ${taPdf.numPages}`);
  assert.ok(normArSearch(taPdf.pages[0].text).includes('يتبع'), 'ar_arrow Page 1 MUST show يتبع');
  assert.ok(!normArSearch(taPdf.pages[taPdf.numPages - 1].text).includes('يتبع'), 'ar_arrow LAST page MUST NOT show يتبع');

  const tePdf = await analyzePdf(turnEn.pdfPath);
  assert.ok(tePdf.numPages >= 2, `en auto test doc must be >= 2 pages, got ${tePdf.numPages}`);
  assert.ok(tePdf.pages[0].text.includes('Turn over'), 'English auto Page 1 MUST show Turn over');
  assert.ok(!tePdf.pages[tePdf.numPages - 1].text.includes('Turn over'), 'English auto LAST page MUST NOT show Turn over');

  const tnPdf = await analyzePdf(turnNone.pdfPath);
  assert.ok(tnPdf.numPages >= 2, `none test doc must be >= 2 pages, got ${tnPdf.numPages}`);
  const tnAll = normArSearch(tnPdf.pages.map(p => p.text).join(''));
  assert.ok(!tnAll.includes('يتبع') && !tnAll.includes('اقلبالصفحه') && !tnPdf.pages.map(p => p.text).join('').includes('Turn over'), 'turnOverStyle:none MUST NOT show any turn-over marker');

  const t1Pdf = await analyzePdf(turnOnePage.pdfPath);
  assert.equal(t1Pdf.numPages, 1, '1-page doc must be 1 page');
  assert.ok(!normArSearch(t1Pdf.pages[0].text).includes('اقلبالصفحه'), '1-page doc MUST NOT show turn-over marker even when ar_flip set');

  // 4. Embedded Compact Bottom OMR Bubble Strip (Student AR + EN, T/F labels + legend + manual essay box, 0 answer leaks, 0 tofu)
  const omrArXml = omrStuAr.xmlEntries['word/document.xml'];
  assert.ok(omrArXml.includes('ورقة التظليل المدمجة') && omrArXml.includes('رقم الجلوس') && omrArXml.includes('◯'), 'Arabic embedded OMR strip XML present');
  assert.ok(omrArXml.includes('◯ ص') && omrArXml.includes('◯ خ') && omrArXml.includes('دليل الصواب والخطأ'), 'Arabic OMR strip MUST explicitly label T/F rows (ص/خ) + legend');
  assert.ok(omrArXml.includes('جدول رصد الأسئلة المقالية'), 'Arabic OMR strip MUST include manual-grading score table for excluded written items');
  assert.ok(!omrArXml.includes('●') && !omrArXml.includes('DC2626') && !omrArXml.includes('FEF08A'), 'Student embedded OMR strip must have 0 filled answer keys');
  assert.ok(omrArXml.indexOf('ورقة التظليل المدمجة') < omrArXml.indexOf('انتهت الأسئلة'), 'Embedded OMR strip MUST appear ABOVE signatures/closing banner');
  const omrArPdf = await analyzePdf(omrStuAr.pdfPath, { renderDir: RENDER_DIR, prefix: 'word-embedded-omr-ar' });
  const omrEnPdf = await analyzePdf(omrStuEn.pdfPath, { renderDir: RENDER_DIR, prefix: 'word-embedded-omr-en' });
  assert.equal(omrArPdf.pages.reduce((s, p) => s + p.tofuHits.length, 0), 0, 'Zero tofu in Arabic embedded OMR PDF');
  assert.equal(omrEnPdf.pages.reduce((s, p) => s + p.tofuHits.length, 0), 0, 'Zero tofu in English embedded OMR PDF');
  assert.ok(omrEnPdf.pages.map(p => p.text).join(' ').includes('Embedded Answer Bubble Strip'), 'English embedded OMR strip present in PDF');

  // 5. Listening Audio QR Badge (Public HTTPS vs Unauthorized vs Localhost Blocked)
  assert.ok(audioKeyPublic.xmlEntries['word/document.xml'].includes('امسح للاستماع'), 'Public HTTPS Key DOCX MUST include امسح للاستماع');
  assert.ok(Object.keys(audioKeyPublic.xmlEntries).some(k => k.startsWith('word/media/img') && k.endsWith('.png')), 'Public HTTPS Key DOCX MUST embed QR PNG media');
  assert.ok(audioStuAuth.xmlEntries['word/document.xml'].includes('امسح للاستماع'), 'Authorized Student Audio DOCX MUST include امسح للاستماع');
  assert.ok(!audioStuUnauth.xmlEntries['word/document.xml'].includes('امسح للاستماع'), 'Unauthorized Student DOCX MUST NOT include audio QR');
  assert.ok(!audioKeyLocalhost.xmlEntries['word/document.xml'].includes('امسح للاستماع'), 'Localhost audioUrl MUST be blocked from QR in DOCX');
  assert.ok(!Object.keys(audioKeyLocalhost.xmlEntries).some(k => k.startsWith('word/media/img')), 'Localhost audioUrl MUST embed 0 QR images');
  const audPubPdf = await analyzePdf(audioKeyPublic.pdfPath, { renderDir: RENDER_DIR, prefix: 'word-audio-qr-key' });
  assert.equal(audPubPdf.pages.reduce((s, p) => s + p.tofuHits.length, 0), 0, 'Zero tofu in Audio QR Key PDF');

  return {
    inkSaverPages: { stu: inkStuPdf.numPages, key: inkKeyPdf.numPages, inPlace: inkIpPdf.numPages },
    turnOverPages: { flip: tfPdf.numPages, arrow: taPdf.numPages, en: tePdf.numPages, none: tnPdf.numPages, onePage: t1Pdf.numPages },
    embeddedOmrPages: { ar: omrArPdf.numPages, en: omrEnPdf.numPages },
    audioQrVerified: true,
  };
});

// ============================================================================
// 3. Chrome CDP Real /wisaa/create/print Verification (All 5 Print Features + Visual PNGs)
// ============================================================================
await check('V8-PRINT-03-CHROME-CDP: Ink-Saver, All 5 Turn-Over Styles, Spec Table (Key-Only), Embedded OMR & Audio QR in Chrome A4', async () => {
  const { server, baseUrl } = await startLocalPrintServer();
  try {
    const chromeJobs = [
      {
        label: 'chrome-inksaver-omr-student',
        pdfPath: path.join(WORK_DIR, 'chrome-inksaver-omr-student.pdf'),
        payload: {
          withKey: false,
          opts: { ...saudiBase, clicheTemplate: 'compact', mirror: 'compact', color: 'teal', inkSaver: true, embeddedOmrStrip: true, includeSpecTable: true, turnOverStyle: 'ar_flip', total: 20 },
          sheets: [{ title: 'اختبار العلوم — توفير الحبر + شريط التظليل المدمج', subjectLabel: 'العلوم', gradeLabel: 'الخامس الابتدائي', formLabel: 'أ', items: OMR_20_QS }],
        },
      },
      {
        label: 'chrome-key-spec-audio-public',
        pdfPath: path.join(WORK_DIR, 'chrome-key-spec-audio-public.pdf'),
        payload: {
          withKey: true, keyOnly: true,
          opts: { ...saudiBase, clicheTemplate: 'compact', mirror: 'compact', inkSaver: true, includeSpecTable: true, audioUrl: 'https://wisaa.sa/api/wisaa/audio/clip/exam-listen-09-water.m4a', audioLang: 'ar-SA', audioLabel: 'المقطع الصوتي المعتمد', total: 20 },
          sheets: [{ title: 'نموذج إجابة الرياضيات مع جدول المواصفات والصوت', subjectLabel: 'الرياضيات', gradeLabel: 'الخامس الابتدائي', formLabel: 'أ', items: SPEC_QS }],
        },
      },
      {
        label: 'chrome-turnover-en-multi',
        pdfPath: path.join(WORK_DIR, 'chrome-turnover-en-multi.pdf'),
        payload: {
          withKey: false,
          opts: { ...saudiBase, clicheTemplate: 'detailed', mirror: 'detailed', isLtr: true, digits: 'en', subject: 'English Language', grade: '5th Primary', turnOverStyle: 'auto', total: 16 },
          sheets: [{ title: 'English Language Assessment', subjectLabel: 'English Language', gradeLabel: '5th Primary', formLabel: 'A', items: EN_MULTI_QS }],
        },
      },
      {
        label: 'chrome-turnover-ar-arrow-20q',
        pdfPath: path.join(WORK_DIR, 'chrome-turnover-ar-arrow-20q.pdf'),
        screenPngPath: RENDER_DIR ? path.join(RENDER_DIR, 'chrome-screen-turnover-ar-arrow-20q.png') : null,
        payload: {
          withKey: false,
          opts: { ...saudiBase, clicheTemplate: 'detailed', mirror: 'detailed', turnOverStyle: 'ar_arrow', total: 20 },
          sheets: [{ title: 'اختبار العلوم — ٢٠ سؤالًا', subjectLabel: 'العلوم', gradeLabel: 'الخامس الابتدائي', formLabel: 'أ', items: OMR_20_QS }],
        },
      },
      {
        label: 'chrome-turnover-1page',
        pdfPath: path.join(WORK_DIR, 'chrome-turnover-1page.pdf'),
        payload: {
          withKey: false,
          opts: { ...saudiBase, clicheTemplate: 'compact', mirror: 'compact', turnOverStyle: 'ar_arrow', total: 3 },
          sheets: [{ title: 'اختبار قصير صفحة واحدة', subjectLabel: 'العلوم', gradeLabel: 'الخامس الابتدائي', formLabel: 'أ', items: OMR_20_QS.slice(0, 3) }],
        },
      },
      {
        label: 'chrome-turnover-none',
        pdfPath: path.join(WORK_DIR, 'chrome-turnover-none.pdf'),
        payload: {
          withKey: false,
          opts: { ...saudiBase, clicheTemplate: 'detailed', mirror: 'detailed', turnOverStyle: 'none', total: 20 },
          sheets: [{ title: 'اختبار متعدد الصفحات بدون علامة قلب الصفحة', subjectLabel: 'الرياضيات', gradeLabel: 'الخامس الابتدائي', formLabel: 'أ', items: OMR_20_QS }],
        },
      },
      {
        label: 'chrome-audio-localhost-blocked',
        pdfPath: path.join(WORK_DIR, 'chrome-audio-localhost-blocked.pdf'),
        payload: {
          withKey: true, keyOnly: true,
          opts: { ...saudiBase, clicheTemplate: 'compact', mirror: 'compact', audioUrl: 'http://127.0.0.1:8787/api/wisaa/audio/clip/step-listen-1.mp3', total: 4 },
          sheets: [{ title: 'حجب الصوت المحلي', subjectLabel: 'لغتي', gradeLabel: 'الخامس الابتدائي', formLabel: 'أ', items: PACK09_AUDIO_QS.map(q => ({ ...q, audioUrl: '/api/wisaa/audio/clip/step-listen-1.mp3' })) }],
        },
      },
    ];
    const results = await runChromePrintJobs(baseUrl, chromeJobs);
    const byLabel = Object.fromEntries(results.map(r => [r.label, r]));

    // 1. Ink-Saver + Embedded OMR Student + Zero Spec Leak + ar_flip
    const stu = byLabel['chrome-inksaver-omr-student'];
    assert.equal(stu.dom.inkSaverClass, true, 'Chrome ink-saver class must be applied');
    assert.equal(stu.dom.inkSaverAttr, '1');
    assert.equal(stu.dom.qNumBg, 'rgb(255, 255, 255)', `Ink-saver .cp-q-num bg must be white, got ${stu.dom.qNumBg}`);
    assert.equal(stu.dom.qNumColor, 'rgb(0, 0, 0)', `Ink-saver .cp-q-num color must be pure black, got ${stu.dom.qNumColor}`);
    assert.equal(stu.dom.secR1Bg, 'rgb(255, 255, 255)', `Ink-saver .cp-sec-r1 bg must be white, got ${stu.dom.secR1Bg}`);
    assert.equal(stu.dom.hasSpecTable, false, 'Student Chrome DOM MUST NOT render Spec Table even if includeSpecTable:true');
    assert.equal(stu.dom.bodyTextHasSpec, false, 'Student Chrome DOM MUST NOT contain جدول المواصفات');
    assert.equal(stu.dom.hasEmbeddedOmr, true, 'Student Chrome DOM MUST render embedded OMR strip');
    assert.equal(stu.dom.omrBeforeClosing, true, 'Embedded OMR strip MUST be placed ABOVE signatures/closing');
    assert.ok(stu.dom.omrBubbles >= 68, `Expected >= 68 bubbles for 18 objective items, got ${stu.dom.omrBubbles}`);
    assert.equal(stu.dom.omrFilledKeys, 0, 'Student embedded OMR strip MUST have 0 filled answer keys');
    assert.equal(stu.dom.omrSeatBoxes, 5, 'Embedded OMR strip MUST include 5 seat number boxes');
    assert.equal(stu.dom.turnOverStyle, 'ar_flip');
    assert.equal(stu.dom.turnOverText, 'اقلب الصفحة ←');
    assert.equal(stu.dom.sHasTurnOver, true, 'Chrome ar_flip 20Q MUST render visible .cp-turnover marker in screen DOM');
    assert.equal(stu.dom.turnOverDomCount, stu.dom.measuredPages - 1, `Expected ${stu.dom.measuredPages - 1} .cp-turnover dividers, got ${stu.dom.turnOverDomCount}`);
    assert.equal(stu.dom.turnOverAllBeforeTail, true, 'Every .cp-turnover MUST precede closing/signatures (never on last page)');
    assert.equal(stu.dom.turnOverBg, 'rgb(255, 255, 255)', `Ink-saver .cp-turnover bg must be white, got ${stu.dom.turnOverBg}`);
    const stuPdf = await analyzePdf(stu.pdfPath, { renderDir: RENDER_DIR, prefix: 'chrome-inksaver-omr-student' });
    assert.ok(stuPdf.numPages >= 2, `Chrome ar_flip test must be >= 2 pages, got ${stuPdf.numPages}`);
    assert.ok(normArSearch(stuPdf.pages[0].text).includes('اقلبالصفحه'), 'Chrome Page 1 MUST print اقلب الصفحة');
    assert.ok(!normArSearch(stuPdf.pages[stuPdf.numPages - 1].text).includes('اقلبالصفحه'), 'Chrome LAST page MUST NOT print اقلب الصفحة');

    // 1b. BUG-QA-TURNOVER Regression: 20-question exam with turnOverStyle:'ar_arrow' on /wisaa/create/print
    const arArrow = byLabel['chrome-turnover-ar-arrow-20q'];
    assert.ok(arArrow.dom.measuredPages >= 2, `20Q ar_arrow exam must measure >= 2 pages, got ${arArrow.dom.measuredPages}`);
    assert.equal(arArrow.dom.turnOverStyle, 'ar_arrow');
    assert.equal(arArrow.dom.turnOverText, 'يتبع ←');
    assert.equal(arArrow.dom.turnOverActive, '1');
    assert.equal(arArrow.dom.sHasTurnOver, true, 'BUG-QA-TURNOVER: 20Q ar_arrow MUST render visible .cp-turnover / يتبع ← on /wisaa/create/print');
    assert.equal(arArrow.dom.turnOverDomCount, arArrow.dom.measuredPages - 1, 'Must render exact N-1 .cp-turnover bars on non-final pages');
    assert.equal(arArrow.dom.turnOverVisibleCount, arArrow.dom.turnOverDomCount, 'All .cp-turnover bars must be visible on screen');
    assert.ok(arArrow.dom.turnOverTexts.every(t => t === 'يتبع ←'), `Unexpected turn-over texts: ${JSON.stringify(arArrow.dom.turnOverTexts)}`);
    assert.ok(arArrow.dom.turnOverPages.every(p => p >= 1 && p < arArrow.dom.measuredPages), `Turn-over page indices must exclude last page: ${JSON.stringify(arArrow.dom.turnOverPages)}`);
    assert.equal(arArrow.dom.turnOverAllBeforeTail, true, 'All .cp-turnover bars MUST appear before closing banner (never after last page)');
    const arArrowPdf = await analyzePdf(arArrow.pdfPath, { renderDir: RENDER_DIR, prefix: 'chrome-turnover-ar-arrow-20q' });
    assert.ok(arArrowPdf.numPages >= 2, `20Q ar_arrow PDF must be >= 2 pages, got ${arArrowPdf.numPages}`);
    assert.ok(normArSearch(arArrowPdf.pages[0].text).includes('يتبع'), '20Q ar_arrow PDF Page 1 MUST print يتبع');
    assert.ok(!normArSearch(arArrowPdf.pages[arArrowPdf.numPages - 1].text).includes('يتبع'), '20Q ar_arrow PDF LAST page MUST NOT print يتبع');

    // 1c. 1-page exam with turnOverStyle:'ar_arrow' -> NEVER show .cp-turnover or يتبع
    const onePg = byLabel['chrome-turnover-1page'];
    assert.equal(onePg.dom.measuredPages, 1, `1-page exam must measure 1 page, got ${onePg.dom.measuredPages}`);
    assert.equal(onePg.dom.turnOverActive, '0');
    assert.equal(onePg.dom.turnOverDomCount, 0, '1-page exam MUST render 0 .cp-turnover elements');
    assert.equal(onePg.dom.sHasTurnOver, false);
    assert.equal(onePg.dom.bodyTextHasTurnOverAr, false, '1-page exam DOM MUST NOT show يتبع');
    const onePgPdf = await analyzePdf(onePg.pdfPath);
    assert.equal(onePgPdf.numPages, 1);
    assert.ok(!normArSearch(onePgPdf.pages[0].text).includes('يتبع'), '1-page PDF MUST NOT print يتبع');

    // 2. Teacher Key + Spec Table + Public Audio QR
    const key = byLabel['chrome-key-spec-audio-public'];
    assert.equal(key.dom.hasSpecTable, true, 'Teacher Key Chrome DOM MUST render Spec Table');
    assert.equal(key.dom.specRows, 3, `Spec Table must have 3 unit rows (got ${key.dom.specRows}): ${key.dom.specText}`);
    assert.equal(key.dom.hasAudioQr, true, 'Public HTTPS Audio QR MUST render on Teacher Key');
    assert.equal(key.dom.audioQrSvgCount, 1, 'Audio QR box must contain 1 vector SVG');
    const keyPdf = await analyzePdf(key.pdfPath, { renderDir: RENDER_DIR, prefix: 'chrome-key-spec-audio' });
    assert.ok(normArSearch(keyPdf.pages.map(p => p.text).join('')).includes('جدولالمواصفات'), 'Chrome Teacher Key PDF contains Spec Table');
    assert.ok(normArSearch(keyPdf.pages.map(p => p.text).join('')).includes('امسحللاستماع'), 'Chrome Teacher Key PDF contains Audio QR label');

    // 3. English auto -> Turn over → on non-final pages (DOM + PDF), NOT on last page
    const enJob = byLabel['chrome-turnover-en-multi'];
    assert.equal(enJob.dom.turnOverStyle, 'en_turnover');
    assert.equal(enJob.dom.turnOverText, 'Turn over →');
    assert.equal(enJob.dom.sHasTurnOver, true, 'Chrome EN multi MUST render visible .cp-turnover in screen DOM');
    assert.equal(enJob.dom.turnOverDomCount, enJob.dom.measuredPages - 1);
    assert.ok(enJob.dom.turnOverTexts.every(t => t === 'Turn over →'));
    assert.equal(enJob.dom.turnOverAllBeforeTail, true);
    const enPdf = await analyzePdf(enJob.pdfPath, { renderDir: RENDER_DIR, prefix: 'chrome-turnover-en' });
    assert.ok(enPdf.numPages >= 2, `Chrome EN multi must be >= 2 pages, got ${enPdf.numPages}`);
    assert.ok(enPdf.pages[0].text.includes('Turn over'), 'Chrome EN Page 1 MUST print Turn over');
    assert.ok(!enPdf.pages[enPdf.numPages - 1].text.includes('Turn over'), 'Chrome EN LAST page MUST NOT print Turn over');

    // 4. turnOverStyle: 'none' -> NO marker on any page (DOM or PDF)
    const noneJob = byLabel['chrome-turnover-none'];
    assert.equal(noneJob.dom.turnOverStyle, 'none');
    assert.equal(noneJob.dom.turnOverActive, '0');
    assert.equal(noneJob.dom.turnOverDomCount, 0, 'turnOverStyle:none MUST render 0 .cp-turnover markers');
    assert.equal(noneJob.dom.sHasTurnOver, false);
    const nonePdf = await analyzePdf(noneJob.pdfPath);
    const noneTxt = normArSearch(nonePdf.pages.map(p => p.text).join(''));
    assert.ok(!noneTxt.includes('يتبع') && !noneTxt.includes('اقلبالصفحه'), 'Chrome turnOverStyle:none MUST NOT print any turn-over marker');

    // 5. Localhost Audio QR MUST BE BLOCKED on 127.0.0.1
    const locJob = byLabel['chrome-audio-localhost-blocked'];
    assert.equal(locJob.dom.hasAudioQr, false, 'Localhost Audio QR MUST NOT render in Chrome DOM');
    assert.equal(locJob.dom.bodyTextHasAudioQr, false, 'Localhost Audio QR text MUST NOT appear');

    return {
      chromeStudentPages: stuPdf.numPages,
      chromeKeyPages: keyPdf.numPages,
      chromeEnPages: enPdf.numPages,
      chromeNonePages: nonePdf.numPages,
      localhostAudioBlocked: true,
    };
  } finally {
    server.close();
  }
});

// ============================================================================
// 4. Live Miniflare Worker API Hardening: Obs #1 (?format=docx gate) + V8 Print Options Forwarding
// ============================================================================
await check('V8-PRINT-04-API-HARDENING: Forms ?format=docx 422 teacherChoice Gate & Studio/Create DOCX V8 Options Forwarding', async () => {
  const workerPath = path.join(ROOT, '.sites-runtime/public81-draft-build/canonical-worker.js');
  const workerCode = fs.readFileSync(workerPath, 'utf8');
  const origin = 'https://wisaa.sa';
  const mf = new Miniflare({
    modules: true,
    script: workerCode,
    compatibilityDate: '2026-05-22',
    compatibilityFlags: ['nodejs_compat'],
    cf: false,
    telemetry: { enabled: false },
    d1Databases: { DB: 'wisaa-print-v8-d1' },
    d1Persist: false,
    outboundService: async () => new Response('no outbound', { status: 503 }),
    serviceBindings: { ASSETS: async () => new Response('missing', { status: 404 }) },
    bindings: {
      CLASSROOM_ENABLED: '1', CLASSROOM_SCHOOL_ENABLED: '1', CLASSROOM_PLANS_ENABLED: '1',
      CLASSROOM_ORIGIN: origin, GOOGLE_CLIENT_ID: 'fx', GOOGLE_CLIENT_SECRET: 'fx', CLASSROOM_ADMIN_EMAIL: 'admin@wisaa.sa',
    },
  });
  try {
    const call = async (p, data, { binary = false, orig = origin } = {}) => {
      const res = await mf.dispatchFetch(orig + p, {
        method: 'POST',
        headers: { Origin: orig, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (binary) return { status: res.status, headers: res.headers, bytes: new Uint8Array(await res.arrayBuffer()) };
      const txt = await res.text();
      let body; try { body = JSON.parse(txt); } catch { body = txt; }
      return { status: res.status, headers: res.headers, body };
    };

    const partialQs = QUESTION_TYPE_SAMPLES.filter(q => ['mcq', 'numeric', 'matching', 'essay'].includes(q.type));
    const convertedOnlyQs = [QUESTION_TYPE_SAMPLES.find(q => q.type === 'numeric')];
    const directOnlyQs = [QUESTION_TYPE_SAMPLES.find(q => q.type === 'mcq')];

    // 1. JSON preview (omitted format and ?format=json) stays OPEN without teacherChoice
    const rJson = await call('/api/wisaa/forms/export-package', { title: 'معاينة JSON', questions: partialQs });
    assert.equal(rJson.status, 200, 'JSON preview must remain open without teacherChoice');
    assert.equal(rJson.body.manifest.partialExport, true);

    // 2. Obs #1 CLOSED: ?format=docx AND body { format:'docx' } MUST enforce 422 teacher_choice_required on partial (excluded > 0)
    const rDocxMissing = await call('/api/wisaa/forms/export-package?format=docx', { title: 'جزئي DOCX', questions: partialQs });
    assert.equal(rDocxMissing.status, 422, `Expected 422 on ?format=docx without teacherChoice, got ${rDocxMissing.status}`);
    assert.equal(rDocxMissing.body.error, 'teacher_choice_required');
    assert.equal(rDocxMissing.body.partialExport, true);

    const rDocxBodyMissing = await call('/api/wisaa/forms/export-package', { title: 'جزئي DOCX body', format: 'docx', questions: partialQs });
    assert.equal(rDocxBodyMissing.status, 422);
    assert.equal(rDocxBodyMissing.body.error, 'teacher_choice_required');

    const rDocxConvOnlyOnPartial = await call('/api/wisaa/forms/export-package?format=docx', { title: 'جزئي DOCX', questions: partialQs, teacherChoice: 'converted_review_acknowledged' });
    assert.equal(rDocxConvOnlyOnPartial.status, 422);
    assert.equal(rDocxConvOnlyOnPartial.body.error, 'teacher_choice_required');

    // 3. ?format=docx with valid teacherChoice -> 200 valid DOCX
    const rDocxAck = await call('/api/wisaa/forms/export-package?format=docx', { title: 'جزئي DOCX موافق', questions: partialQs, teacherChoice: 'proceed_partial_acknowledge_loss' }, { binary: true });
    assert.equal(rDocxAck.status, 200);
    assert.equal(rDocxAck.bytes[0], 0x50);
    assert.equal(rDocxAck.bytes[1], 0x4b);

    const rDocxAlias = await call('/api/wisaa/forms/export-package?format=docx', { title: 'جزئي DOCX ملحق', questions: partialQs, teacherChoice: 'partial_plus_supplementary_paper' }, { binary: true });
    assert.equal(rDocxAlias.status, 200);

    // 4. ?format=docx on converted-only (excluded=0, converted>0) -> 422 without choice, 200 with converted_review_acknowledged
    const rDocxConvMiss = await call('/api/wisaa/forms/export-package?format=docx', { title: 'محوّل DOCX', questions: convertedOnlyQs });
    assert.equal(rDocxConvMiss.status, 422);
    assert.equal(rDocxConvMiss.body.error, 'teacher_choice_required');
    assert.equal(rDocxConvMiss.body.partialExport, false);

    const rDocxConvOk = await call('/api/wisaa/forms/export-package?format=docx', { title: 'محوّل DOCX موافق', questions: convertedOnlyQs, teacherChoice: 'converted_review_acknowledged' }, { binary: true });
    assert.equal(rDocxConvOk.status, 200);

    // 5. ?format=docx on full_direct -> 200 without teacherChoice
    const rDocxDirect = await call('/api/wisaa/forms/export-package?format=docx', { title: 'مباشر DOCX', questions: directOnlyQs }, { binary: true });
    assert.equal(rDocxDirect.status, 200);

    // 6. Studio & Create DOCX endpoints forward inkSaver, turnOverStyle, embeddedOmrStrip, includeSpecTable, audioUrl!
    const stStu = await call('/api/wisaa/studio/export.docx', {
      title: 'اختبار الاستوديو V8', mode: 'student', questions: SPEC_QS,
      opts: { inkSaver: true, turnOverStyle: 'ar_flip', embeddedOmrStrip: true, includeSpecTable: true, audioUrl: '/api/wisaa/audio/clip/exam-listen-09-water.m4a', audioLang: 'ar-SA' },
    }, { binary: true });
    assert.equal(stStu.status, 200, `studio student export failed: ${stStu.status}`);
    const stStuEntries = extractDocxXmlEntries(stStu.bytes);
    assert.ok(stStuEntries['word/footer1.xml'].includes('اقلب الصفحة ←'), 'Studio student DOCX forwarded turnOverStyle=ar_flip');
    assert.ok(stStuEntries['word/document.xml'].includes('ورقة التظليل المدمجة'), 'Studio student DOCX forwarded embeddedOmrStrip=true');
    assert.ok(!stStuEntries['word/document.xml'].includes('جدول المواصفات'), 'Studio student DOCX MUST NOT leak Spec Table');
    assert.ok(!stStuEntries['word/document.xml'].includes('1D4ED8'), 'Studio student DOCX forwarded inkSaver=true');
    assert.ok(!stStuEntries['word/document.xml'].includes('امسح للاستماع'), 'Studio unauthorized student DOCX MUST NOT show audio QR');

    const stKey = await call('/api/wisaa/studio/export.docx', {
      title: 'اختبار الاستوديو V8', mode: 'key', questions: SPEC_QS,
      opts: { inkSaver: true, turnOverStyle: 'ar_flip', includeSpecTable: true, audioUrl: '/api/wisaa/audio/clip/exam-listen-09-water.m4a', audioLang: 'ar-SA' },
    }, { binary: true });
    assert.equal(stKey.status, 200, `studio key export failed: ${stKey.status}`);
    const stKeyEntries = extractDocxXmlEntries(stKey.bytes);
    assert.ok(stKeyEntries['word/document.xml'].includes('جدول المواصفات الوزاري'), 'Studio key DOCX forwarded includeSpecTable=true');
    assert.ok(stKeyEntries['word/document.xml'].includes('امسح للاستماع'), 'Studio key DOCX on https://wisaa.sa rendered relative Audio QR');
    assert.ok(stKeyEntries['word/footer1.xml'].includes('اقلب الصفحة ←'), 'Studio key DOCX forwarded turnOverStyle=ar_flip');

    // Create wizard DOCX endpoints (/api/wisaa/create/sheet.docx & /api/wisaa/create/key.docx)
    const crKey = await call('/api/wisaa/create/key.docx', {
      title: 'معالج وِساع V8',
      sheets: [{ formLabel: 'أ', items: SPEC_QS }],
      opts: { inkSaver: true, turnOverStyle: 'en_turnover', includeSpecTable: true, audioUrl: 'https://wisaa.sa/api/wisaa/audio/clip/exam-listen-09-water.m4a', audioLang: 'ar-SA' },
    }, { binary: true });
    assert.equal(crKey.status, 200, `create/key.docx failed: ${crKey.status}`);
    const crKeyEntries = extractDocxXmlEntries(crKey.bytes);
    assert.ok(crKeyEntries['word/document.xml'].includes('جدول المواصفات الوزاري'), 'create/key.docx forwarded includeSpecTable=true');
    assert.ok(crKeyEntries['word/footer1.xml'].includes('Turn over →'), 'create/key.docx forwarded turnOverStyle=en_turnover');
    assert.ok(crKeyEntries['word/document.xml'].includes('امسح للاستماع'), 'create/key.docx forwarded audioUrl QR');

    // Regression (Defect 1 live Miniflare): trailing-dot FQDN localhost/local MUST NEVER embed Audio QR media!
    for (const badAudio of ['https://localhost./api/wisaa/audio/clip/leak.m4a', 'https://printer.local./a.m4a']) {
      const crBad = await call('/api/wisaa/create/key.docx', {
        title: 'اختبار حظر النطاق المنتهي بنقطة',
        sheets: [{ formLabel: 'أ', items: SPEC_QS }],
        opts: { inkSaver: true, includeSpecTable: true, audioUrl: badAudio },
      }, { binary: true });
      assert.equal(crBad.status, 200);
      const crBadEntries = extractDocxXmlEntries(crBad.bytes);
      assert.ok(!crBadEntries['word/document.xml'].includes('امسح للاستماع'), `Live API MUST block trailing-dot QR: ${badAudio}`);
      assert.ok(!Object.keys(crBadEntries).some(k => k.startsWith('word/media/')), `Live API MUST NOT embed QR PNG media for ${badAudio}`);
    }

    return { formsDocxGateClosed: true, studioForwarded: true, createKeyForwarded: true, trailingDotBlockedLive: true };
  } finally {
    await mf.dispose();
  }
});

const failed = checks.filter(c => !c.passed);
console.log(JSON.stringify({
  suite: 'wisaa-print-v8',
  wordVersion,
  total: checks.length,
  passed: checks.length - failed.length,
  failed: failed.length,
  renderDir: RENDER_DIR || null,
}, null, 2));

try { fs.rmSync(WORK_DIR, { recursive: true, force: true }); } catch { /* ignore */ }
if (failed.length > 0) process.exit(1);
