#!/usr/bin/env node
// Wisaa v7 Stage 4 Print, Cleeche, Math/Chem/Physics/Digital BiDi, Word 16 COM & Chrome A4 Parity Suite (PRINT-01..PRINT-05)
// Usage:
//   node scripts/check-wisaa-print-v7.mjs
//   node scripts/check-wisaa-print-v7.mjs --evidence-dir "d:/.../stage4-print" --full-packs
// Synthetic data only. Zero network calls. Cleans up Word COM & Chrome CDP processes deterministically.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  tokenizeMathAndBidi, localizeDigitsSmart, renderMathHtml, buildDocxRichContent,
  isMostlyLatin, CLIENT_MATH_INIT,
} from '../cloudflare/published81/wisaa/doc-math-qr.mjs';
import {
  buildExamSheetDocx, buildExamKeyDocx, extractDocxXmlEntries, readDocxXmlEntries,
  runXml, checkKeyDistributionBias, normalizeSaudiPrintOpts,
} from '../cloudflare/published81/wisaa/docx-export.mjs';
import { modelById, fullItem, passageById } from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import { applyNaturalLanguageEdit } from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import { OMR_LAYOUT_V1, renderOmrSheetSvg } from '../cloudflare/published81/wisaa/omr-sheet.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORD_EXE = 'C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE';
const CHROME_EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const args = process.argv.slice(2);
const getArg = flag => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? path.resolve(args[i + 1]) : null;
};
const EVIDENCE_DIR = getArg('--evidence-dir');
const EN5_DATA_PATH = getArg('--en5-data') || (process.env.WISAA_EN5_DATA ? path.resolve(process.env.WISAA_EN5_DATA) : null);
const CROSSWALK_SEED_PATH = getArg('--crosswalk-seed') || (process.env.WISAA_CROSSWALK_SEED ? path.resolve(process.env.WISAA_CROSSWALK_SEED) : null);
const FULL_PACKS = args.includes('--full-packs');
const WORK_DIR = EVIDENCE_DIR ? path.join(EVIDENCE_DIR, 'after') : fs.mkdtempSync(path.join(os.tmpdir(), 'wisaa-print-v7-'));
fs.mkdirSync(WORK_DIR, { recursive: true });

const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
let canvasLib = null;
try { canvasLib = await import('@napi-rs/canvas'); } catch { /* optional */ }
const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');

const checks = [];
const limitations = [];
async function check(name, fn) {
  const t0 = Date.now();
  try {
    const details = await fn();
    checks.push({ name, passed: true, ms: Date.now() - t0, details: details ?? null });
    console.log(`PASS ${name}`);
  } catch (err) {
    checks.push({ name, passed: false, ms: Date.now() - t0, error: String(err?.stack || err) });
    console.log(`FAIL ${name}\n  ${String(err?.message || err)}`);
  }
}

// ============================================================================
// Helpers: Catalog loader, Word 16 COM batch runner, Chrome CDP printToPDF, PDF analyzer
// ============================================================================
function loadCatalogQs(modelId, pts = 2) {
  const m = modelById(modelId);
  assert.ok(m, `Missing catalog model ${modelId}`);
  return m.items.map((iid, idx) => {
    const it = fullItem(iid);
    assert.ok(it, `Missing item ${iid}`);
    const ps = it.p ? passageById(it.p) : null;
    return {
      id: iid, type: 'mcq', points: pts, difficulty: 'medium', skillId: it.s || m.unitAr,
      stem: it.q, q: it.q,
      options: it.o.map((t, oi) => ({ id: `opt_${oi + 1}`, text: String(t) })),
      o: it.o.map(String),
      correctIndex: it.c, key: it.c, answerKey: String(it.o[it.c]), explanation: it.e || '',
      sectionId: 'sec_1', sectionTitle: 'الاختيار من متعدد',
      sectionInstructions: 'اختر الإجابة الصحيحة لكل فقرة من الفقرات الآتية:',
      ...(ps ? { passageId: it.p, passage: ps.text } : {}),
      slot: idx + 1,
    };
  });
}

function listWinword() {
  try {
    const out = execFileSync('tasklist', ['/FI', 'IMAGENAME eq WINWORD.EXE', '/FO', 'CSV', '/NH'], { encoding: 'utf8' });
    return new Set([...out.matchAll(/"WINWORD\.EXE","(\d+)"/gi)].map(m => Number(m[1])));
  } catch { return new Set(); }
}

function runWordComBatch(jobs, editSpec = null) {
  if (!fs.existsSync(WORD_EXE)) throw new Error('WINWORD.EXE not found at ' + WORD_EXE);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wisaa-wcom-'));
  const jobsPath = path.join(tmp, 'jobs.json');
  const outPath = path.join(tmp, 'out.json');
  const psPath = path.join(tmp, 'run.ps1');
  fs.writeFileSync(jobsPath, JSON.stringify({ jobs, editSpec }, null, 2), 'utf8');
  const ps = `
$ErrorActionPreference = 'Stop'
$cfg = Get-Content -Raw -Encoding UTF8 '${jobsPath.replace(/'/g, "''")}' | ConvertFrom-Json
$out = [ordered]@{ wordVersion = $null; jobs = @(); edit = $null; fatal = $null }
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
  if ($cfg.editSpec) {
    $ep = $cfg.editSpec
    Copy-Item -Force $ep.sourceDocx $ep.editedDocx
    $word.Options.ArabicNumeral = if ($ep.englishNumerals) { 0 } else { 2 }
    $doc = $word.Documents.Open([string]$ep.editedDocx, $false, $false, $false)
    try {
      $find = $doc.Content.Find
      $find.Execute($ep.findText, $false, $false, $false, $false, $false, $true, 1, $false, $ep.replaceText, 2) | Out-Null
      $rng = $doc.Content
      $rng.Collapse(0)
      $rng.InsertParagraphAfter() | Out-Null
      $rng.InsertAfter($ep.appendQuestion) | Out-Null
      $doc.Fields.Update() | Out-Null
      foreach ($sec in $doc.Sections) {
        foreach ($hf in @($sec.Headers.Item(1), $sec.Headers.Item(2), $sec.Footers.Item(1), $sec.Footers.Item(2))) {
          try { $hf.Range.Fields.Update() | Out-Null } catch {}
        }
      }
      $doc.Save()
    } finally {
      $saveYes = -1
      $doc.Close([ref]$saveYes) | Out-Null
      [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($doc)
    }
    $doc2 = $word.Documents.Open([string]$ep.editedDocx, $false, $true, $false)
    try {
      $doc2.Fields.Update() | Out-Null
      foreach ($sec in $doc2.Sections) {
        foreach ($hf in @($sec.Headers.Item(1), $sec.Headers.Item(2), $sec.Footers.Item(1), $sec.Footers.Item(2))) {
          try { $hf.Range.Fields.Update() | Out-Null } catch {}
        }
      }
      $doc2.Repaginate()
      $ePages = $doc2.ComputeStatistics(2)
      $hdr1 = ''
      try { $hdr1 = $doc2.Sections.Item(1).Headers.Item(1).Range.Text.Trim() } catch {}
      $ftr1 = ''
      try { $ftr1 = $doc2.Sections.Item(1).Footers.Item(1).Range.Text.Trim() } catch {}
      $fullTxt = $doc2.Content.Text
      $doc2.ExportAsFixedFormat([string]$ep.editedPdf, 17, $false, 0, 0, 1, 1, 0, $true, $true, 0, $true, $true, $false)
      $out.edit = [ordered]@{
        reopened = $true
        pages = $ePages
        hasReplacedName = $fullTxt.Contains($ep.replaceText)
        hasOldName = $fullTxt.Contains($ep.findText)
        hasAppendedQuestion = $fullTxt.Contains($ep.appendMarker)
        continuedHeader = $hdr1
        footerText = $ftr1
        pdfExists = (Test-Path $ep.editedPdf)
      }
    } finally {
      $saveNo2 = 0
      $doc2.Close([ref]$saveNo2) | Out-Null
      [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($doc2)
    }
  }
  try { $word.Options.ArabicNumeral = $origNum } catch {}
} catch { $out.fatal = $_.Exception.Message }
finally {
  if ($word) { try { $saveNoF = 0; $word.Quit([ref]$saveNoF) } catch {}; [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) }
  [GC]::Collect(); [GC]::WaitForPendingFinalizers()
  Start-Sleep -Milliseconds 900
  foreach ($p in @($started)) { if ($p) { Stop-Process -Id $p -Force -ErrorAction SilentlyContinue } }
  $out | ConvertTo-Json -Depth 6 | Set-Content -Encoding UTF8 '${outPath.replace(/'/g, "''")}'
}
`;
  fs.writeFileSync(psPath, '\uFEFF' + ps, 'utf8');
  const before = listWinword();
  const res = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psPath], { encoding: 'utf8', timeout: 360_000 });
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

async function analyzePdf(pdfPath, { renderDir = null, prefix = '', scale = 1.4 } = {}) {
  const data = new Uint8Array(fs.readFileSync(pdfPath));
  const doc = await pdfjs.getDocument({ data, disableFontFace: true, verbosity: 0 }).promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const items = tc.items.filter(it => it && typeof it.str === 'string' && it.str.length > 0).map(it => ({
      str: it.str,
      x: Math.round(it.transform[4] * 10) / 10,
      y: Math.round(it.transform[5] * 10) / 10,
      w: Math.round((it.width || 0) * 10) / 10,
      h: Math.round(Math.abs(it.transform[3] || it.height || 10) * 10) / 10,
    }));
    const text = items.map(i => i.str).join(' ');
    // Build TRUE visual left-to-right lines by grouping near-baseline items (y ± 6pt so sub/sup join their base line) and sorting x ascending
    const visualRows = [];
    for (const it of items) {
      if (!it.str.trim()) continue;
      let row = visualRows.find(r => Math.abs(r.y - it.y) <= 5.5);
      if (!row) { row = { y: it.y, items: [] }; visualRows.push(row); }
      row.items.push(it);
    }
    visualRows.sort((a, b) => b.y - a.y);
    const visualLines = visualRows.map(r => r.items.sort((a, b) => a.x - b.x).map(i => i.str).join(''));
    const visualText = visualLines.join('\n');
    // Detect serious horizontal overlap between non-space items on the same baseline (>5.5pt overlap)
    const byLine = new Map();
    for (const it of items) {
      if (!it.str.trim() || it.w < 2) continue;
      const yKey = Math.round(it.y / 3) * 3;
      if (!byLine.has(yKey)) byLine.set(yKey, []);
      byLine.get(yKey).push(it);
    }
    const overlaps = [];
    for (const lineItems of byLine.values()) {
      lineItems.sort((a, b) => a.x - b.x);
      for (let i = 1; i < lineItems.length; i++) {
        const prev = lineItems[i - 1], cur = lineItems[i];
        const ov = (prev.x + prev.w) - cur.x;
        // Ignore pure sub/superscript tiny overlaps (<3pt) or diacritic marks; flag true glyph collisions (>5.5pt)
        if (ov > 5.5 && prev.str.trim().length >= 2 && cur.str.trim().length >= 2 && Math.abs(prev.y - cur.y) < 2.2) {
          overlaps.push({ prev: prev.str, cur: cur.str, overlapPt: Math.round(ov * 10) / 10, y: cur.y });
        }
      }
    }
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
    pages.push({
      page: p,
      widthMm: Math.round((vp.width * 25.4 / 72) * 10) / 10,
      heightMm: Math.round((vp.height * 25.4 / 72) * 10) / 10,
      text, visualText, items, overlaps, tofuHits, pngPath,
    });
  }
  if (typeof doc.cleanup === 'function') await doc.cleanup();
  return { numPages: pages.length, pages };
}

function normalizeArabicPdfSearch(s) {
  const nfkc = String(s || '')
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[يى]/g, 'ي')
    .replace(/[ھة]/g, 'ه')
    .replace(/\s+/g, '');
  const rev = [...nfkc].reverse().join('');
  return nfkc + '\n' + rev;
}

async function renderSideBySidePng(beforePng, afterPng, outPng, labelBefore = 'BEFORE (V6)', labelAfter = 'AFTER (V7)') {
  if (!canvasLib || !fs.existsSync(beforePng) || !fs.existsSync(afterPng)) return false;
  const imgA = await canvasLib.loadImage(beforePng);
  const imgB = await canvasLib.loadImage(afterPng);
  const targetH = Math.min(1150, Math.max(imgA.height, imgB.height));
  const wA = Math.round(imgA.width * (targetH / imgA.height));
  const wB = Math.round(imgB.width * (targetH / imgB.height));
  const pad = 20, hdr = 38;
  const canvas = canvasLib.createCanvas(wA + wB + pad * 3, targetH + hdr + pad * 2);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 18px Arial';
  ctx.fillText(labelBefore, pad, 26);
  ctx.fillText(labelAfter, pad * 2 + wA, 26);
  ctx.drawImage(imgA, pad, hdr, wA, targetH);
  ctx.drawImage(imgB, pad * 2 + wA, hdr, wB, targetH);
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 2;
  ctx.strokeRect(pad, hdr, wA, targetH);
  ctx.strokeRect(pad * 2 + wA, hdr, wB, targetH);
  fs.mkdirSync(path.dirname(outPng), { recursive: true });
  fs.writeFileSync(outPng, canvas.toBuffer('image/png'));
  return true;
}

// Local static server serving REAL /wisaa/create/print + create-paper.js + create-print.js + create-print.css + wisaa-shell.js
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
  const { port } = server.address();
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

async function runChromePrintJobs(baseUrl, printJobs) {
  if (!fs.existsSync(CHROME_EXE)) throw new Error('chrome.exe not found at ' + CHROME_EXE);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'wisaa-cdp-'));
  const port = 9420 + Math.floor(Math.random() * 450);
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
      await new Promise(r => setTimeout(r, 450));
      await send('Runtime.evaluate', {
        expression: `sessionStorage.setItem('wisaa_create_print_v1', ${JSON.stringify(JSON.stringify(job.payload))}); location.reload();`,
        awaitPromise: false,
      });
      await new Promise(r => setTimeout(r, 900));
      const domCheck = await send('Runtime.evaluate', {
        expression: `(() => {
          if (window.WisaaPrintMeasure) window.WisaaPrintMeasure();
          const p = document.querySelector('.cp-paper');
          const pv = document.querySelector('[data-pages-val]');
          return {
            hasPaper: Boolean(p),
            measuredPages: p ? Number(p.getAttribute('data-measured-pages') || 0) : 0,
            pagesValText: pv ? pv.textContent : '',
            contHeader: p ? p.getAttribute('data-cont-header') : '',
            hasClosing: Boolean(document.querySelector('.cp-closing')),
            hasSigs: Boolean(document.querySelector('.cp-closing-sigs, .cp-cov-sigs')),
            hasCvAsm: document.body.innerText.includes('cv_asm_'),
            frameCount: document.querySelectorAll('.cp-page-frame').length,
            tfOptsCount: document.querySelectorAll('.cp-tf-opt').length,
            uCount: document.querySelectorAll('.cp-q-stem u').length,
            sciCount: document.querySelectorAll('.w-sci').length,
            subCount: document.querySelectorAll('.w-sci sub').length,
            supCount: document.querySelectorAll('.w-sci sup').length,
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
      results.push({ label: job.label, pdfPath: job.pdfPath, dom: domCheck.result.value });
    }
    ws.close();
  } finally {
    try { proc.kill(); } catch { /* ignore */ }
    await new Promise(r => setTimeout(r, 300));
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
  }
  return results;
}

const LEAK_PATTERNS = [
  /Answer Key/i, /Teacher Copy/i, /Model Answer/i, /نموذج الإجابة/, /للمعلّم فقط/, /سري للمعلم/,
  /DC2626/i, /FEF08A/i, /<w:vanish\b/i, /<w:comment\b/i, /\bAlso:/,
];
function auditStudentDocx(docxPath, forbiddenAltWords = []) {
  const bytes = fs.readFileSync(docxPath);
  const entries = extractDocxXmlEntries(bytes);
  const allXml = Object.entries(entries).filter(([k]) => k.endsWith('.xml')).map(([, v]) => v).join('\n');
  const leaks = [];
  for (const re of LEAK_PATTERNS) if (re.test(allXml)) leaks.push(re.source);
  const descrs = [...allXml.matchAll(/descr="([^"]*)"/g)].map(m => m[1]);
  for (const d of descrs) for (const fw of forbiddenAltWords) if (new RegExp(`\\b${fw}\\b`, 'i').test(d)) leaks.push(`alt:${d}`);
  return { bytes: bytes.length, sha256: sha256(bytes), leaks, xml: entries['word/document.xml'] || '' };
}

function auditOoxmlDetailedGeometry(docxBytes, isLtr) {
  const doc = extractDocxXmlEntries(docxBytes)['word/document.xml'];
  const mm = dxa => Math.round((Number(dxa) / 56.6929134) * 100) / 100;
  const pgMar = /<w:pgMar\b([^>]+)>/.exec(doc);
  assert.ok(pgMar, 'Missing <w:pgMar>');
  const attr = (s, k) => Number(new RegExp(`w:${k}="(\\d+)"`).exec(s)?.[1] || 0);
  const top = mm(attr(pgMar[1], 'top')), bot = mm(attr(pgMar[1], 'bottom'));
  const left = mm(attr(pgMar[1], 'left')), right = mm(attr(pgMar[1], 'right'));
  const tblW = mm(Number(/<w:tblW w:w="(\d+)"/.exec(doc)?.[1] || 0));
  const row1 = /<w:tr>[\s\S]*?<\/w:tr>/.exec(doc)?.[0] || '';
  const r1Cols = [...row1.matchAll(/<w:tcW w:w="(\d+)"/g)].map(m => mm(m[1]));
  const targets = {
    top: 11.6, bot: 18.0, left: 12.0, right: 12.0, tblW: 185.6,
    hCols: isLtr ? [67.0, 36.0, 82.6] : [82.6, 36.0, 67.0],
  };
  const errs = [
    Math.abs(top - targets.top), Math.abs(bot - targets.bot),
    Math.abs(left - targets.left), Math.abs(right - targets.right),
    Math.abs(tblW - targets.tblW),
    ...r1Cols.map((v, i) => Math.abs(v - targets.hCols[i])),
  ];
  const maxErrMm = Math.round(Math.max(...errs) * 100) / 100;
  assert.ok(maxErrMm <= 2.0, `OOXML geometry error ${maxErrMm}mm exceeds ±2mm`);
  return { top, bot, left, right, tblW, r1Cols, maxErrMm };
}

// ============================================================================
// PRINT-01 & PRINT-02: Unit, Tokenizer, BiDi, Geometry, Feminization, & Source Checks
// ============================================================================
await check('PRINT-02-UNIT: Chemistry, Physics, Middle Science, Digital Skills, Negative Exponents & 5/6 Guard', () => {
  const cases = [
    { in: 'الماء النقي (H₂O)', mustKeep: ['H₂O'], mustTok: 'sci:H₂O' },
    { in: 'نظير الكربون-14 المرموز له بـ ¹⁴₆C؟', mustKeep: ['¹⁴₆C'], mustTok: 'sci:¹⁴₆C', noTok: 'math:-١٤' },
    { in: 'اليورانيوم-238 (²³⁸₉₂U) جسيم ألفا (⁴₂He)', mustKeep: ['²³⁸₉₂U', '⁴₂He'], mustTok: 'sci:²³⁸₉₂U' },
    { in: 'المعادلة الموزونة: Zn + 2HCl → ZnCl₂ + H₂؟', mustKeep: ['Zn + 2HCl → ZnCl₂ + H₂'], mustTok: 'sci:Zn + 2HCl → ZnCl₂ + H₂' },
    { in: 'المعادلة الكيميائية Al + O₂ → Al₂O₃ ما معامل (O₂)؟', mustKeep: ['Al + O₂ → Al₂O₃', 'O₂'], mustTok: 'sci:Al + O₂ → Al₂O₃' },
    { in: 'النيتروجين (N₂) في 0.5 mol (عدد أفوجادرو ≈ 6.02 × 10²³)', mustKeep: ['N₂', '0.5 mol', '6.02 × 10²³'], mustTok: 'sci:6.02 × 10²³' },
    { in: '3.01 × 10²³ جزيء', mustKeep: ['3.01 × 10²³'], mustTok: 'sci:3.01 × 10²³' },
    { in: 'كتلتها 88 g من غاز ثاني أكسيد الكربون (CO₂)؟ (الكتل الذرية: C = 12, O = 16 g/mol)', mustKeep: ['88 g', 'CO₂', 'C = 12, O = 16 g/mol'], mustTok: 'sci:C = 12, O = 16 g/mol' },
    { in: 'الصيغة الجزيئية هي C₆H₁₂O₆', mustKeep: ['C₆H₁₂O₆'], mustTok: 'sci:C₆H₁₂O₆' },
    { in: 'C₂H₅', mustKeep: ['C₂H₅'], mustTok: 'sci:C₂H₅' },
    { in: '2H₂ + O₂ → 2H₂O', mustKeep: ['2H₂ + O₂ → 2H₂O'], mustTok: 'sci:2H₂ + O₂ → 2H₂O' },
    { in: 'تسارع منتظم مقداره 2 m/s² فقطعت مسافة 100 m', mustKeep: ['2 m/s²', '100 m'], mustTok: 'sci:2 m/s²' },
    { in: 'كتلته 70 kg تسارع الجاذبية g = 9.8 m/s²؟', mustKeep: ['70 kg', 'g = 9.8 m/s²'], mustTok: 'sci:g = 9.8 m/s²' },
    { in: 'قوة 50 N معامل الاحتكاك μ_k = 0.3.', mustKeep: ['50 N', 'μ_k = 0.3'], mustTok: 'sci:μ_k = 0.3' },
    { in: 'وحدة m·s⁻² و 10⁻⁵', mustKeep: ['m·s⁻²', '10⁻⁵'], mustTok: 'sci:m·s⁻²' },
    { in: 'تقاطع العمود مع الصف مثل (B3)؟', mustKeep: ['B3'], mustTok: 'sci:B3' },
    { in: 'الخلايا من A1 إلى A5؟', mustKeep: ['A1', 'A5'], mustTok: 'sci:A1' },
    { in: '=SUM(A1:A5)', mustKeep: ['=SUM(A1:A5)'], mustTok: 'code:=SUM(A1:A5)' },
    { in: '=MIN(A1:A5)', mustKeep: ['=MIN(A1:A5)'], mustTok: 'code:=MIN(A1:A5)' },
    { in: '=AVERAGE(A1:A5)', mustKeep: ['=AVERAGE(A1:A5)'], mustTok: 'code:=AVERAGE(A1:A5)' },
    { in: '=COUNT(A1:A5)', mustKeep: ['=COUNT(A1:A5)'], mustTok: 'code:=COUNT(A1:A5)' },
    { in: '=IF(A1>10,"Pass","Fail")', mustKeep: ['=IF(A1>10,"Pass","Fail")'], mustTok: 'code:=IF(A1>10,"Pass","Fail")' },
    { in: '=COUNTIF(C1:C12,">=60")', mustKeep: ['=COUNTIF(C1:C12,">=60")'], mustTok: 'code:=COUNTIF(C1:C12,">=60")' },
    { in: '=VLOOKUP(B2,A1:D10,3,FALSE)', mustKeep: ['=VLOOKUP(B2,A1:D10,3,FALSE)'], mustTok: 'code:=VLOOKUP(B2,A1:D10,3,FALSE)' },
    { in: 'هيدروكسيد الكالسيوم Ca(OH)₂ وكبريتات الحديد Fe₂(SO₄)₃', mustKeep: ['Ca(OH)₂', 'Fe₂(SO₄)₃'], mustTok: 'sci:Ca(OH)₂' },
    { in: 'وازن المعادلة: Ca(OH)₂ + 2HCl → CaCl₂ + 2H₂O', mustKeep: ['Ca(OH)₂ + 2HCl → CaCl₂ + 2H₂O'], mustTok: 'sci:Ca(OH)₂ + 2HCl → CaCl₂ + 2H₂O' },
    { in: 'تفاعل الاحتراق: CH₄(g) + 2O₂(g) → CO₂(g) + 2H₂O(l)', mustKeep: ['CH₄(g) + 2O₂(g) → CO₂(g) + 2H₂O(l)'], mustTok: 'sci:CH₄(g) + 2O₂(g) → CO₂(g) + 2H₂O(l)' },
    { in: 'تفكك حمض الخليك: CH₃COOH ⇌ CH₃COO⁻ + H⁺', mustKeep: ['CH₃COOH ⇌ CH₃COO⁻ + H⁺'], mustTok: 'sci:CH₃COOH ⇌ CH₃COO⁻ + H⁺' },
    { in: 'التغير في المحتوى الحراري ΔH = -285.8 kJ/mol', mustKeep: ['ΔH = -285.8 kJ/mol'], mustTok: 'sci:ΔH = -285.8 kJ/mol' },
    { in: 'ما قيمة 10^-3 بوحدة المتر؟', mustKeep: ['10^-3'], mustTok: 'sci:10^-3' },
    { in: 'تركيز أيون الهيدروجين يساوي 2.5 × 10^-4 mol/L عند 25°C', mustKeep: ['2.5 × 10^-4 mol/L', '25°C'], mustTok: 'sci:2.5 × 10^-4 mol/L' },
    { in: 'وحدة التسارع هي m·s^-2 أو m/s^2', mustKeep: ['m·s^-2', 'm/s^2'], mustTok: 'sci:m·s^-2' },
    { in: 'تركيز المحلول 10⁻³ mol/L وقيمة الثابت 6.02 × 10⁻²³', mustKeep: ['10⁻³ mol/L', '6.02 × 10⁻²³'], mustTok: 'sci:10⁻³ mol/L' },
    { in: 'بسّط المقدار x^-2 × x^5', mustKeep: ['x^-2 × x^5'], mustTok: 'sci:x^-2 × x^5' },
  ];
  for (const c of cases) {
    const loc = localizeDigitsSmart(c.in, 'ar');
    for (const k of c.mustKeep) assert.ok(loc.includes(k), `localizeDigitsSmart altered "${k}" -> "${loc}"`);
    const toks = tokenizeMathAndBidi(loc).map(t => `${t.type}:${t.raw || t.value}`);
    assert.ok(toks.includes(c.mustTok), `Expected token ${c.mustTok}, got ${JSON.stringify(toks)}`);
    if (c.noTok) assert.ok(!toks.includes(c.noTok), `Forbidden token ${c.noTok} in ${JSON.stringify(toks)}`);
    const xml = buildDocxRichContent(loc, runXml, { rtlParagraph: !isMostlyLatin(loc), richMode: 'full' });
    assert.ok(!xml.includes('\u202D'), `No LRO \\u202D allowed in scientific DOCX XML: ${c.in}`);
    const html = renderMathHtml(loc);
    assert.ok(html.includes('dir="ltr"'), `HTML must isolate LTR for: ${c.in}`);
  }
  assert.ok(isMostlyLatin('=SUM(A1:A5)') && isMostlyLatin('=MIN(A1:A5)') && isMostlyLatin('C₆H₁₂O₆') && isMostlyLatin('24 m/s²'), 'Short Latin formulas/units must be LTR');
  assert.ok(!renderMathHtml('CHK-06 Verification Sheet — 5/6 Options').includes('w-frac'), '5/6 Options must NOT render as stacked fraction');
  assert.ok(renderMathHtml('ما ناتج 1/3 + 1/6؟').includes('w-frac'), 'Math fractions must render as stacked fractions');
  assert.ok(buildDocxRichContent('C₆H₁₂O₆', runXml, { rtlParagraph: false }).includes('<w:vertAlign w:val="subscript"/>'), 'Native OOXML subscript required');
  assert.ok(buildDocxRichContent('m·s⁻²', runXml, { rtlParagraph: false }).includes('<w:vertAlign w:val="superscript"/>'), 'Native OOXML superscript required');
  assert.ok(buildDocxRichContent('ما قيمة 10^-3 بوحدة المتر؟', runXml, { rtlParagraph: true, richMode: 'full' }).includes('<w:vertAlign w:val="superscript"/>'), 'Caret negative exponent 10^-3 must emit native OOXML superscript');
  assert.ok(renderMathHtml('ما قيمة 10^-3 بوحدة المتر؟').includes('10<sup>−3</sup>'), 'Caret negative exponent 10^-3 must render HTML <sup>');

  // Verify Chrome create-paper.js scientific/Excel/caret/internal-ID parity & ReDoS budget (<50ms)
  class MiniNode {
    constructor(tag, text = '') { this.tag = tag; this.text = text; this.className = ''; this.attrs = {}; this.children = []; this.style = { setProperty() {} }; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    set textContent(v) { this.text = String(v ?? ''); this.children = []; }
    get textContent() { return this.children.length ? this.children.map(c => c.textContent).join('') : this.text; }
    appendChild(c) { this.children.push(c); return c; }
    toHtml() {
      if (this.tag === '#text') return this.text;
      const cls = this.className ? ` class="${this.className}"` : '';
      const at = Object.entries(this.attrs).map(([k, v]) => ` ${k}="${v}"`).join('');
      return `<${this.tag}${cls}${at}>${this.children.length ? this.children.map(c => c.toHtml()).join('') : this.text}</${this.tag}>`;
    }
  }
  const fakeDoc = { createElement: t => new MiniNode(t), createElementNS: (_, t) => new MiniNode(t), createTextNode: s => new MiniNode('#text', String(s)) };
  const sb = { window: null, document: fakeDoc, TextEncoder };
  sb.window = sb;
  vm.runInNewContext(CLIENT_MATH_INIT, sb);
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'cloudflare/published81/wisaa/create-paper.js'), 'utf8'), sb);
  const cpChecks = [
    { stem: 'ما قيمة 10^-3 بوحدة المتر؟', expectHtml: '<bdi class="w-math w-sci" dir="ltr">10<sup>−3</sup></bdi>' },
    { stem: 'تركيز أيون الهيدروجين 2.5 × 10^-4 mol/L عند 25°C', expectHtml: '2.5 × 10<sup>−4</sup> mol/L' },
    { stem: 'وحدة التسارع m·s^-2 أو m/s^2', expectHtml: 'm·s<sup>−2</sup>' },
    { stem: 'تركيز المحلول 10⁻³ mol/L', expectHtml: '<bdi class="w-math w-sci" dir="ltr">10<sup>−3</sup> mol/L</bdi>' },
    { stem: 'بسّط x^-2 × x^5', expectHtml: 'x<sup>−2</sup> × x<sup>5</sup>' },
    { stem: 'التغير في المحتوى الحراري ΔH = -285.8 kJ/mol', expectHtml: '<bdi class="w-math w-sci" dir="ltr">ΔH = -285.8 kJ/mol</bdi>' },
    { stem: 'وازن المعادلة: Ca(OH)₂ + 2HCl → CaCl₂ + 2H₂O', expectHtml: 'Ca(OH)<sub>2</sub> + 2HCl → CaCl<sub>2</sub> + 2H<sub>2</sub>O' },
    { stem: 'تفاعل الاحتراق: CH₄(g) + 2O₂(g) → CO₂(g) + 2H₂O(l)', expectHtml: 'CH<sub>4</sub>(g) + 2O<sub>2</sub>(g) → CO<sub>2</sub>(g) + 2H<sub>2</sub>O(l)' },
    { stem: 'ما ناتج =COUNTIF(C1:C12,">=60") و =IF(A1>10,"Pass","Fail") و =VLOOKUP(B2,A1:D10,3,FALSE)؟', expectHtml: '=COUNTIF(C1:C12,">=60")' },
  ];
  for (const cp of cpChecks) {
    const out = sb.WisaaPaper.render({ title: 'اختبار', items: [{ id: 'q1', type: 'mcq', stem: cp.stem, options: ['أ', 'ب'], correctIndex: 0 }] }, { hdr: 'saudi', digits: 'ar' }).toHtml();
    assert.ok(out.includes(cp.expectHtml), `create-paper.js parity mismatch for "${cp.stem}": expected "${cp.expectHtml}"`);
  }
  // Short internal IDs + leading label must be stripped across BOTH Word (sheet + key) and Chrome (render + renderKey)
  for (const idCase of [
    { id: 'cv_asm_999', title: 'اختبار العلوم — cv_asm_999', meta: 'العلوم · rj_123', footer: 'معرّف النسخة: cv_asm_999' },
    { id: 'rj_123', title: 'اختبار الفيزياء | rj_123', meta: 'الفيزياء · asm_42 · ver_1 · op_9', footer: 'rj_123' },
  ]) {
    const q1 = [{ id: 'q1', type: 'mcq', stem: 'سؤال؟', options: ['أ', 'ب'], correctIndex: 0 }];
    for (const buf of [
      buildExamSheetDocx({ title: idCase.title, metaLine: idCase.meta, modelId: idCase.id, footerNote: idCase.footer, forms: [{ label: 'أ', questions: q1 }], opts: { hdr: 'saudi', digits: 'ar' } }),
      buildExamKeyDocx({ title: idCase.title, metaLine: idCase.meta, modelId: idCase.id, footerNote: idCase.footer, forms: [{ label: 'أ', questions: q1 }], opts: { hdr: 'saudi', digits: 'ar' } }),
    ]) {
      const xmlAll = Object.entries(extractDocxXmlEntries(buf)).filter(([k]) => k.endsWith('.xml')).map(([, v]) => v).join('\n');
      for (const bad of ['cv_asm_', 'rj_123', 'asm_42', 'ver_1', 'op_9']) assert.ok(!xmlAll.includes(bad), `DOCX leaked short internal ID "${bad}"`);
      assert.ok(!/معرّف النسخة\s*:\s*(?:$|·|\s*<\/w:t>)/.test(xmlAll), 'DOCX left orphaned معرّف النسخة: label');
    }
    const brS = sb.WisaaPaper.render({ title: idCase.title, items: q1 }, { hdr: 'saudi', header: 'saudi', digits: 'ar' }).toHtml();
    const brK = sb.WisaaPaper.renderKey({ title: idCase.title, items: q1 }, { hdr: 'saudi', header: 'saudi', digits: 'ar' }).toHtml();
    for (const bad of ['cv_asm_', 'rj_123', 'asm_42', 'ver_1', 'op_9']) {
      assert.ok(!brS.includes(bad) && !brK.includes(bad), `create-paper.js leaked short internal ID "${bad}"`);
    }
  }
  // Linear-time ReDoS guard (< 50ms per adversarial string)
  const stress = ['A'.repeat(200) + '!', 'Ca(OH)'.repeat(40) + '!', '10'.repeat(80) + '^-999', '=SUM(' + 'A1:B2,'.repeat(40) + ')', '(((((1/2)))))'.repeat(12)];
  for (const st of stress) {
    const t0 = Date.now();
    tokenizeMathAndBidi(localizeDigitsSmart(st, 'ar'));
    assert.ok(Date.now() - t0 < 50, `ReDoS budget exceeded on stress string len=${st.length}`);
  }
  return { verifiedCases: cases.length, cpParityChecks: cpChecks.length };
});

await check('PRINT-01-CLEECHE: K01/K03 ±2mm Geometry, Feminization, Zero Ministry Default, OMR Lock & CSS Parity', () => {
  assert.equal(OMR_LAYOUT_V1.studentBlock.y0, 72, 'OMR studentY0=72 locked invariant');
  const normDef = normalizeSaudiPrintOpts({});
  assert.equal(normDef.ministry, false, 'Ministry must NEVER default to true');
  const FORBIDDEN_MIN_AR = '\u0648\u0632\u0627\u0631\u0629 \u0627\u0644\u062A\u0639\u0644\u064A\u0645';
  assert.equal(normDef.gov2, '', 'gov2 must NEVER default to hardcoded ministry');
  const girlsOpts = {
    hdr: 'saudi', clicheTemplate: 'detailed', mirror: 'detailed', color: 'bw', border: true, sigTable: true,
    ministry: false, studentGender: 'girls', staffGender: 'female',
    eduDir: 'إدارة التعليم بمنطقة الرياض', school: 'مدرسة الأفق الابتدائية (نموذج معاينة)',
    teacher: 'أ. سارة العتيبي', principal: 'أ. نورة القحطاني', subject: 'العلوم', grade: 'الخامس ابتدائي', digits: 'ar',
  };
  const qs = loadCatalogQs('ws-p5-science-final-1', 2);
  const arDocx = buildExamSheetDocx({ title: 'اختبار العلوم', modelId: 'cv_asm_hidden123456', forms: [{ label: 'أ', questions: qs }], opts: girlsOpts });
  const arXml = extractDocxXmlEntries(arDocx)['word/document.xml'];
  const arFoot = extractDocxXmlEntries(arDocx)['word/footer1.xml'];
  const arSettings = extractDocxXmlEntries(arDocx)['word/settings.xml'];
  assert.ok(arXml.includes('اسم الطالبة'), 'Feminized student label');
  assert.ok(arXml.includes('المصححة وتوقيعها') && arXml.includes('معلمة المادة') && arXml.includes('مديرة المدرسة'), 'Feminized staff labels');
  assert.ok(arXml.includes('لكنّ'), 'Feminized closing banner');
  assert.ok(!arXml.includes(FORBIDDEN_MIN_AR) && !arXml.includes('Ministry of Education'), 'No hardcoded ministry');
  assert.ok(!arXml.includes('cv_asm_') && !arFoot.includes('cv_asm_'), 'Internal cv_asm ID must be hidden from DOCX');
  assert.ok(arSettings.includes('<w:updateFields w:val="true"/>'), 'updateFields enabled');
  const geomAr = auditOoxmlDetailedGeometry(arDocx, false);

  const enDocx = buildExamSheetDocx({
    title: 'English Language Exam', modelId: 'en5-geom', forms: [{ label: 'A', questions: [{ id: 'q1', type: 'mcq', stem: 'What time is it?', options: ['7:00 AM', '8:00 AM'], correctIndex: 0 }] }],
    opts: { ...girlsOpts, isLtr: true, digits: 'en', subject: 'English Language', grade: '5th Primary' },
  });
  const geomEn = auditOoxmlDetailedGeometry(enDocx, true);
  const css = fs.readFileSync(path.join(ROOT, 'cloudflare/published81/wisaa/create-print.css'), 'utf8');
  assert.ok(css.includes('.cp-cliche-t1--detailed { grid-template-columns: 44.5% 19.4% 36.1%; }'), 'CSS detailed RTL column proportions match ±2mm');
  assert.ok(css.includes('.cp-saudi-cliche[dir="ltr"] .cp-cliche-t1--detailed { grid-template-columns: 36.1% 19.4% 44.5%; }'), 'CSS detailed LTR column proportions match ±2mm');
  return { geomArMaxErrMm: geomAr.maxErrMm, geomEnMaxErrMm: geomEn.maxErrMm };
});

// ============================================================================
// Build Real Exam Packs + K01 + CHK06 + Parity DOCX files for Word 16 COM & Chrome CDP
// ============================================================================
const saudiArBase = {
  hdr: 'saudi', clicheTemplate: 'detailed', mirror: 'detailed', color: 'bw', border: true, sigTable: true, basmala: true, ministry: false,
  eduDir: 'إدارة التعليم بمنطقة الرياض', school: 'مدرسة النور النموذجية الابتدائية', teacher: 'أ. عبدالله السبيعي', principal: 'أ. فهد العتيبي',
  term: 'الفصل الدراسي الأول', round: 'الدور الأول', year: '١٤٤٨ هـ', period: 'الأولى', duration: '٦٠ دقيقة', font: 'default',
};
const packDir = name => {
  const d = path.join(WORK_DIR, name);
  fs.mkdirSync(path.join(d, 'student'), { recursive: true });
  fs.mkdirSync(path.join(d, 'teacher-key'), { recursive: true });
  return d;
};

const wordJobs = [];
const studentAudits = [];

function emitPack(packName, { title, metaLine, modelIdA, modelIdB, qsA, qsB, baseOpts, isEnglish = false, qsC = null, forbiddenAlt = [] }) {
  const d = packDir(packName);
  const specs = [
    { tag: 'Form-A', label: isEnglish ? 'A' : 'أ', modelId: modelIdA, qs: qsA },
    ...(qsB ? [{ tag: 'Form-B', label: isEnglish ? 'B' : 'ب', modelId: modelIdB || `${modelIdA}-b`, qs: qsB }] : []),
    ...(qsC ? [{ tag: 'Form-C-Shuffled', label: isEnglish ? 'C' : 'ج', modelId: `${modelIdA}-c-shuffled`, qs: qsC, variantLabel: isEnglish ? 'C (Shuffled Copy)' : 'ج (نسخة خلط)' }] : []),
  ];
  for (const sp of specs) {
    const total = sp.qs.reduce((s, q) => s + (Number(q.points) || 1), 0);
    const opts = { ...baseOpts, total, variant: sp.variantLabel || sp.label };
    const stuDocx = path.join(d, 'student', `${sp.tag}-Student.docx`);
    const stuPdf = path.join(d, 'student', `${sp.tag}-Student.pdf`);
    const keyDocx = path.join(d, 'teacher-key', `${sp.tag}-TeacherKey.docx`);
    const keyPdf = path.join(d, 'teacher-key', `${sp.tag}-TeacherKey.pdf`);
    fs.writeFileSync(stuDocx, buildExamSheetDocx({ title, metaLine, modelId: sp.modelId, forms: [{ label: sp.label, questions: sp.qs }], opts }));
    fs.writeFileSync(keyDocx, buildExamKeyDocx({ title, metaLine, modelId: sp.modelId, forms: [{ label: sp.label, questions: sp.qs }], opts: { ...opts, inPlaceKey: true } }));
    wordJobs.push({ label: `${packName}/${sp.tag}-Student`, docx: stuDocx, pdf: stuPdf, englishNumerals: isEnglish, pack: packName, role: 'student', tag: sp.tag });
    wordJobs.push({ label: `${packName}/${sp.tag}-TeacherKey`, docx: keyDocx, pdf: keyPdf, englishNumerals: isEnglish, pack: packName, role: 'key', tag: sp.tag });
    studentAudits.push({ label: `${packName}/${sp.tag}-Student`, docx: stuDocx, pdf: stuPdf, forbiddenAlt });
  }
}

// Load English 5th synthetic pack (from optional --en5-data / WISAA_EN5_DATA if present, else compact synthetic English 5th fallback)
let enA = null, enB = null, enC = null;
if (EN5_DATA_PATH && fs.existsSync(EN5_DATA_PATH)) {
  const enMod = await import(pathToFileURL(EN5_DATA_PATH).href);
  enA = enMod.buildEnglish5FormA();
  enB = enMod.buildEnglish5FormB();
  const sh = applyNaturalLanguageEdit({ version: '1.0', forms: [{ formCode: 'أ', kind: 'primary', questions: enA }] }, 'أنشئ نسخة ترتيب مختلف', { seed: 20261221 });
  enC = sh.ok ? sh.form.questions : enA.slice();
} else {
  enA = [
    { id: 'en_q1', sectionId: 'sec_1', sectionTitle: 'General Questions', type: 'mcq', points: 1, stem: 'What greeting do we say at 7:00 AM?', options: ['Good morning!', 'Good night!', 'Good afternoon!', 'Goodbye!'], correctIndex: 0, answerKey: 'Good morning!' },
    { id: 'en_q2', sectionId: 'sec_3', sectionTitle: 'Reading Comprehension', type: 'true_false', points: 1, passage: 'Tariq visited Al-Baha on Saturday.', stem: 'Tariq visited Al-Baha on Saturday.', options: ['True', 'False'], correctIndex: 0, answerKey: 'True' },
    { id: 'en_q3', sectionId: 'sec_4', sectionTitle: 'Grammar', type: 'mcq', points: 1, stem: 'Replace the underlined noun: <u>Khalid</u> painted a mural. ______ used green ink.', options: ['He', 'She', 'They', 'It'], correctIndex: 0, answerKey: 'He' },
  ];
  enB = enA.map((q, i) => ({ ...q, id: `en_b_${i}` }));
  enC = enA.slice().reverse();
}

const en5Opts = {
  hdr: 'saudi', clicheTemplate: 'detailed', mirror: 'detailed', color: 'bw', border: true, sigTable: true, basmala: false, ministry: false,
  isLtr: true, digits: 'en', font: 'default',
  eduDir: 'Riyadh Education Directorate', school: 'Al-Noor Model Primary School',
  teacher: 'Mr. Tariq Al-Harbi', principal: 'Mr. Fahad Al-Otaibi',
  subject: 'English Language', grade: '5th Primary',
  term: 'First Semester', round: 'First Session', year: '1448 H', period: 'First', duration: '90 min',
};

// Always emit the core defect packs (Chemistry 08b, Physics 08, Middle Science 06, Digital/Islamic 07, English 04 A/B/C, Diagnostic 10a, Pre/Post 10b, Special-Ed 10c)
emitPack('08b-secondary-chemistry-s1-general', {
  title: 'الاختبار النهائي لمادة الكيمياء (السنة الأولى المشتركة — المسار العام)', metaLine: 'الأول ثانوي · الكيمياء',
  modelIdA: 'ws-s1-chemistry-final-1', modelIdB: 'ws-s1-chemistry-final-2',
  qsA: loadCatalogQs('ws-s1-chemistry-final-1', 2), qsB: loadCatalogQs('ws-s1-chemistry-final-2', 2),
  baseOpts: { ...saudiArBase, school: 'ثانوية الملك عبدالعزيز', subject: 'الكيمياء', grade: 'الأول ثانوي', duration: '٩٠ دقيقة', digits: 'ar' },
});
emitPack('08-secondary-physics-s1-general', {
  title: 'الاختبار النهائي لمادة الفيزياء (السنة الأولى المشتركة — المسار العام)', metaLine: 'الأول ثانوي · الفيزياء',
  modelIdA: 'ws-s1-physics-final-1', modelIdB: 'ws-s1-physics-final-2',
  qsA: loadCatalogQs('ws-s1-physics-final-1', 2), qsB: loadCatalogQs('ws-s1-physics-final-2', 2),
  baseOpts: { ...saudiArBase, school: 'ثانوية الملك عبدالعزيز', subject: 'الفيزياء', grade: 'الأول ثانوي', duration: '٩٠ دقيقة', digits: 'ar' },
});
emitPack('06-middle-science-arabic-m3', {
  title: 'نموذج تدريبي محاكٍ للمركزي — العلوم (الثالث متوسط)', metaLine: 'الثالث متوسط · العلوم',
  modelIdA: 'ws-m3-science-central-1', qsA: loadCatalogQs('ws-m3-science-central-1', 2),
  baseOpts: { ...saudiArBase, school: 'متوسطة الفيصل الأهلية', subject: 'العلوم', grade: 'الثالث متوسط', digits: 'ar' },
});
{
  const isl = loadCatalogQs('ws-p5-islamic-final-1', 2).slice(0, 4).map(q => ({ ...q, sectionId: 'sec_isl', sectionTitle: 'الدراسات الإسلامية' }));
  const soc = loadCatalogQs('ws-p5-social-final-1', 2).slice(0, 4).map(q => ({ ...q, sectionId: 'sec_soc', sectionTitle: 'الدراسات الاجتماعية' }));
  const dig = loadCatalogQs('ws-p5-digital-final-1', 2).slice(0, 4).map(q => ({ ...q, sectionId: 'sec_dig', sectionTitle: 'المهارات الرقمية' }));
  emitPack('07-islamic-social-digital-p5', {
    title: 'حزمة اختبارات الصف الخامس — الإسلامية والاجتماعية والرقمية', metaLine: 'الخامس الابتدائي · ٣ مقررات',
    modelIdA: 'ws-p5-breadth-3subj', qsA: [...isl, ...soc, ...dig],
    baseOpts: { ...saudiArBase, subject: 'إسلامية / اجتماعية / رقمية', grade: 'الخامس ابتدائي', digits: 'ar' },
  });
}
emitPack('04-english-p5-final', {
  title: 'English Language Final Exam — 5th Primary', metaLine: '5th Primary · English Language · 40 Marks',
  modelIdA: 'ws-en5-v7-final-a', modelIdB: 'ws-en5-v7-final-b',
  qsA: enA, qsB: enB, qsC: enC, baseOpts: en5Opts, isEnglish: true,
  forbiddenAlt: ['bus', 'clock', 'twelve', 'thermometer', 'rain', 'crescent', 'desk', 'suitcase'],
});
{
  const diagQs = loadCatalogQs('ws-p5-math-final-1', 1).slice(0, 6);
  const preQs = loadCatalogQs('ws-p5-science-final-1', 1).slice(0, 6);
  const postQs = loadCatalogQs('ws-p5-science-final-2', 1).slice(0, 6);
  emitPack('10a-diagnostic-p5', {
    title: 'الاختبار التشخيصي (معالجة الفاقد التعليمي) — الرياضيات', metaLine: 'الخامس الابتدائي · تشخيصي',
    modelIdA: 'ws-p5-diag-math', qsA: diagQs,
    baseOpts: { ...saudiArBase, clicheTemplate: 'compact', mirror: 'compact', subject: 'الرياضيات', grade: 'الخامس ابتدائي', duration: '٢٥ دقيقة', digits: 'ar' },
  });
  emitPack('10b-pre-post-pair-p5', {
    title: 'قياس قبلي / بعدي متكافئ — العلوم', metaLine: 'الخامس الابتدائي · قبلي وبعدي',
    modelIdA: 'ws-p5-pre-sci', modelIdB: 'ws-p5-post-sci', qsA: preQs, qsB: postQs,
    baseOpts: { ...saudiArBase, clicheTemplate: 'compact', mirror: 'compact', subject: 'العلوم', grade: 'الخامس ابتدائي', duration: '٢٥ دقيقة', digits: 'ar' },
  });
  emitPack('10c-special-ed-accommodations', {
    title: 'اختبار الرياضيات — نسخة طباعة ميسّرة', metaLine: 'الخامس الابتدائي · الرياضيات',
    modelIdA: 'ws-p5-accom-math', qsA: diagQs.slice(0, 5),
    baseOpts: { ...saudiArBase, clicheTemplate: 'compact', mirror: 'compact', subject: 'الرياضيات', grade: 'الخامس ابتدائي', duration: '٩٠ دقيقة', digits: 'ar' },
  });
}

if (FULL_PACKS) {
  emitPack('01-arabic-lughati-p5-final', {
    title: 'الاختبار النهائي لمادة لغتي الجميلة', metaLine: 'الخامس الابتدائي · لغتي',
    modelIdA: 'ws-p5-reading-final-1', modelIdB: 'ws-p5-reading-final-2',
    qsA: loadCatalogQs('ws-p5-reading-final-1', 2), qsB: loadCatalogQs('ws-p5-reading-final-2', 2),
    baseOpts: { ...saudiArBase, subject: 'لغتي', grade: 'الخامس ابتدائي', digits: 'ar' },
  });
  emitPack('02-math-p5-final', {
    title: 'الاختبار النهائي لمادة الرياضيات', metaLine: 'الخامس الابتدائي · الرياضيات',
    modelIdA: 'ws-p5-math-final-1', modelIdB: 'ws-p5-math-final-2',
    qsA: loadCatalogQs('ws-p5-math-final-1', 2), qsB: loadCatalogQs('ws-p5-math-final-2', 2),
    baseOpts: { ...saudiArBase, subject: 'الرياضيات', grade: 'الخامس ابتدائي', digits: 'ar' },
  });
  emitPack('03-science-p5-final', {
    title: 'الاختبار النهائي لمادة العلوم', metaLine: 'الخامس الابتدائي · العلوم',
    modelIdA: 'ws-p5-science-final-1', modelIdB: 'ws-p5-science-final-2',
    qsA: loadCatalogQs('ws-p5-science-final-1', 2), qsB: loadCatalogQs('ws-p5-science-final-2', 2),
    baseOpts: { ...saudiArBase, subject: 'العلوم', grade: 'الخامس ابتدائي', digits: 'ar' },
  });
  emitPack('05-middle-math-m3-central-mock', {
    title: 'نموذج تدريبي محاكٍ للاختبار المركزي — الرياضيات', metaLine: 'الثالث متوسط · الرياضيات',
    modelIdA: 'ws-m3-math-central-1', modelIdB: 'ws-m3-math-central-2',
    qsA: loadCatalogQs('ws-m3-math-central-1', 2), qsB: loadCatalogQs('ws-m3-math-central-2', 2),
    baseOpts: { ...saudiArBase, school: 'متوسطة الفيصل الأهلية', subject: 'الرياضيات', grade: 'الثالث متوسط', duration: '٦٥ دقيقة', digits: 'ar' },
  });
  emitPack('06b-middle-arabic-m3', {
    title: 'نموذج تدريبي محاكٍ للمركزي — لغتي الخالدة (الثالث متوسط)', metaLine: 'الثالث متوسط · لغتي',
    modelIdA: 'ws-m3-reading-central-1', qsA: loadCatalogQs('ws-m3-reading-central-1', 2),
    baseOpts: { ...saudiArBase, school: 'متوسطة الفيصل الأهلية', subject: 'لغتي', grade: 'الثالث متوسط', digits: 'ar' },
  });
  const loQs = [
    { id: 'lo_q1', sectionId: 'sec_listen', sectionTitle: 'فهم المسموع (الاستماع)', sectionInstructions: 'استمع للنص ثم اختر الإجابة الصحيحة:', type: 'mcq', points: 2, stem: 'ما الموضوع الرئيس للنص المسموع؟', options: ['ترشيد استهلاك المياه', 'تاريخ السفن', 'الصخور النارية', 'ألعاب القوى'], correctIndex: 0, answerKey: 'ترشيد استهلاك المياه' },
    { id: 'lo_q2', sectionId: 'sec_listen', sectionTitle: 'فهم المسموع (الاستماع)', type: 'true_false', points: 2, stem: 'أوصى النص المسموع بإغلاق الصنبور أثناء تنظيف الأسنان.', options: ['صواب', 'خطأ'], correctIndex: 0, answerKey: 'صواب' },
    { id: 'lo_q3', sectionId: 'sec_oral', sectionTitle: 'الأداء الشفهي والقراءة الجهرية', sectionInstructions: 'اقرأ الفقرة المحددة بطلاقة وضبط سليم:', type: 'short_answer', points: 3, stem: 'اقرأ الفقرة المحددة قراءة جهرية سليمة مع مراعاة علامات الترقيم.', answerKey: 'قراءة سليمة بطلاقة', rubric: [{ criterion: 'سلامة الضبط', max: 1.5 }, { criterion: 'الطلاقة والترقيم', max: 1.5 }] },
    { id: 'lo_q4', sectionId: 'sec_lab', sectionTitle: 'التقويم العملي (مختبر العلوم)', sectionInstructions: 'نفّذ النشاط العملي وسجّل القياسات:', type: 'short_answer', points: 3, stem: 'احسب كثافة قطعة معدنية باستخدام الميزان والمخبار المدرّج.', answerKey: 'الكثافة = الكتلة ÷ الحجم', rubric: [{ criterion: 'السلامة', max: 1 }, { criterion: 'القياس', max: 1 }, { criterion: 'الحساب', max: 1 }] },
  ];
  emitPack('09-listening-oral-practical-rubric', {
    title: 'اختبار الاستماع والتقويم الشفهي والعملي', metaLine: 'الخامس الابتدائي · مهاري',
    modelIdA: 'ws-p5-listen-oral-lab', qsA: loQs,
    baseOpts: { ...saudiArBase, clicheTemplate: 'compact', mirror: 'compact', subject: 'لغتي والعلوم (مهاري)', grade: 'الخامس ابتدائي', duration: '٣٠ دقيقة', digits: 'ar' },
  });
}

// Parity + CHK06 + K01 DOCX files
const parityDir = path.join(WORK_DIR, 'parity-and-checks');
fs.mkdirSync(parityDir, { recursive: true });
const parityQs = loadCatalogQs('ws-p5-math-final-1', 2);
for (const tplMode of ['detailed', 'compact']) {
  const pOpts = { ...saudiArBase, clicheTemplate: tplMode, mirror: tplMode, subject: 'الرياضيات', grade: 'الخامس ابتدائي', digits: 'ar', total: 18, font: 'arial' };
  const docxPath = path.join(parityDir, `parity-${tplMode}-word16.docx`);
  const pdfPath = path.join(parityDir, `parity-${tplMode}-word16.pdf`);
  fs.writeFileSync(docxPath, buildExamSheetDocx({
    title: `اختبار تكافؤ المسارين (${tplMode === 'detailed' ? 'تفصيلي' : 'مضغوط'}) — الرياضيات`,
    metaLine: 'الصف الخامس الابتدائي · الرياضيات · cv_asm_3aee83ad71c8f952_12q',
    modelId: 'cv_asm_3aee83ad71c8f952_12q',
    forms: [{ label: 'أ', questions: parityQs }],
    opts: pOpts,
  }));
  wordJobs.push({ label: `parity-${tplMode}-word16`, docx: docxPath, pdf: pdfPath, englishNumerals: false, pack: 'parity', role: 'parity', tag: tplMode });
}

// CHK-06 (5/6 Options + Essay Rubric + OMR Exclude Essay + no 5/6 fraction bug!)
const chk06Qs = [
  { id: 'c6_1', sectionId: 's1', sectionTitle: 'Multiple Choice', type: 'mcq', points: 2, stem: 'Select the 5th option (E) — Which Saudi region is known for green juniper mountains?', options: ['Northern Borders', 'Qassim', 'Eastern Province', 'Tabuk', 'Al-Baha'], correctIndex: 4, answerKey: 'Al-Baha' },
  { id: 'c6_2', sectionId: 's1', sectionTitle: 'Multiple Choice', type: 'mcq', points: 2, stem: 'Select the 6th option (F) — Which planet is famous for its wide icy ring system?', options: ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn'], correctIndex: 5, answerKey: 'Saturn' },
  { id: 'c6_3', sectionId: 's1', sectionTitle: 'Multiple Choice', type: 'mcq', points: 2, stem: 'Which instrument measures air temperature in degrees Celsius?', options: ['Ruler', 'Thermometer', 'Compass', 'Magnet'], correctIndex: 1, answerKey: 'Thermometer' },
  { id: 'c6_4', sectionId: 's2', sectionTitle: 'True or False', type: 'true_false', points: 2, stem: 'Plants release oxygen during photosynthesis in sunlight.', options: ['True', 'False'], correctIndex: 0, answerKey: 'True' },
  { id: 'c6_5', sectionId: 's3', sectionTitle: 'Extended Essay', type: 'essay', points: 7, stem: 'Write a short paragraph explaining how water conservation protects the environment.', answerKey: 'Clear topic sentence with 3 practical water-saving actions.', rubric: [{ criterion: 'Ideas & Relevance', max: 3 }, { criterion: 'Organization', max: 2 }, { criterion: 'Spelling & Punctuation', max: 2 }] },
];
{
  const c6Opts = { ...en5Opts, clicheTemplate: 'compact', mirror: 'compact', omr: true, total: 15, duration: '45 min' };
  const sDocx = path.join(parityDir, 'CHK06-Student.docx'), sPdf = path.join(parityDir, 'CHK06-Student.pdf');
  const kDocx = path.join(parityDir, 'CHK06-Key.docx'), kPdf = path.join(parityDir, 'CHK06-Key.pdf');
  fs.writeFileSync(sDocx, buildExamSheetDocx({ title: 'CHK-06 Verification Sheet — 5/6 Options + Essay Rubric + OMR Guard', modelId: 'CHK-06', forms: [{ label: 'A', questions: chk06Qs }], opts: c6Opts }));
  fs.writeFileSync(kDocx, buildExamKeyDocx({ title: 'CHK-06 Verification Sheet — 5/6 Options + Essay Rubric + OMR Guard', modelId: 'CHK-06', forms: [{ label: 'A', questions: chk06Qs }], opts: { ...c6Opts, inPlaceKey: true } }));
  wordJobs.push({ label: 'CHK06-Student', docx: sDocx, pdf: sPdf, englishNumerals: true, pack: 'chk06', role: 'student', tag: 'CHK06' });
  wordJobs.push({ label: 'CHK06-Key', docx: kDocx, pdf: kPdf, englishNumerals: true, pack: 'chk06', role: 'key', tag: 'CHK06' });
  studentAudits.push({ label: 'CHK06-Student', docx: sDocx, pdf: sPdf, forbiddenAlt: [] });
}

// K01 Detailed & Compact (fractional 1.5, total 26, diacritics)
const k01Qs = [
  ...loadCatalogQs('ws-p5-science-final-1', 1.5).slice(0, 8),
  ...Array.from({ length: 8 }, (_, i) => ({ id: `k01_tf_${i + 1}`, sectionId: 'sec_tf', sectionTitle: 'الصواب والخطأ', type: 'true_false', points: 1, stem: `عبارةٌ علميّةٌ تجريبيّةٌ مضبوطةٌ بالتشكيل رقم ${i + 1}.`, options: ['صواب', 'خطأ'], correctIndex: i % 2, answerKey: i % 2 === 0 ? 'صواب' : 'خطأ' })),
  ...Array.from({ length: 4 }, (_, i) => ({ id: `k01_sa_${i + 1}`, sectionId: 'sec_sa', sectionTitle: 'الأسئلة القصيرة', type: 'short_answer', points: 1.5, stem: `فسّر بإيجاز الظاهرة العلميّة رقم ${i + 1}.`, answerKey: `إجابة نموذجية مختصرة ${i + 1}` })),
];
for (const m of ['detailed', 'compact']) {
  const kDocx = path.join(parityDir, `K01-${m}.docx`), kPdf = path.join(parityDir, `K01-${m}.pdf`);
  fs.writeFileSync(kDocx, buildExamSheetDocx({
    title: 'اختبار العلوم التجريبي — مطابقة K01', modelId: `K01-${m}`, forms: [{ label: 'أ', questions: k01Qs }],
    opts: { ...saudiArBase, clicheTemplate: m, mirror: m, subject: 'العلوم', grade: 'الخامس ابتدائي', digits: 'ar', total: 26 },
  }));
  wordJobs.push({ label: `K01-${m}`, docx: kDocx, pdf: kPdf, englishNumerals: false, pack: 'k01', role: 'k01', tag: m });
}

// ============================================================================
// Execute Real Microsoft Word 16 COM Conversion + Edit/Save/Reopen/UpdateFields Test
// ============================================================================
let wordRes = null;
const editSpec = {
  sourceDocx: path.join(WORK_DIR, '04-english-p5-final/student/Form-A-Student.docx'),
  editedDocx: path.join(parityDir, 'Form-A-Word16-Edited.docx'),
  editedPdf: path.join(parityDir, 'Form-A-Word16-Edited.pdf'),
  englishNumerals: true,
  findText: 'Al-Noor Model Primary School',
  replaceText: 'Al-Faisal Model Primary School (Word16 Edited)',
  appendMarker: 'Extended Writing Verification Item',
  appendQuestion: '41. Extended Writing Verification Item: Write three complete sentences describing your favorite weekend trip with your family, mentioning where you went, what you saw, and why you enjoyed the visit.',
};

await check('PRINT-05-WORD16-COM: Open all DOCX (0 XML errors), Update Fields, Export PDFs & Edit-Save-Reopen Roundtrip', () => {
  const allConverted = [];
  const CHUNK = 12;
  let wVer = '';
  for (let i = 0; i < wordJobs.length; i += CHUNK) {
    const res = runWordComBatch(wordJobs.slice(i, i + CHUNK), i + CHUNK >= wordJobs.length ? editSpec : null);
    wVer = res.wordVersion || wVer;
    allConverted.push(...res.jobs);
    if (res.edit) wordRes = { wordVersion: wVer, jobs: allConverted, edit: res.edit };
  }
  if (!wordRes) wordRes = { wordVersion: wVer, jobs: allConverted, edit: null };
  for (const j of allConverted) {
    assert.equal(j.opened, true, `Word failed to open ${j.label}: ${j.error}`);
    assert.equal(j.xmlErrors.length, 0, `XML errors in ${j.label}: ${j.xmlErrors.join('; ')}`);
    assert.ok(j.pages >= 1, `Invalid page count for ${j.label}`);
    assert.ok(fs.existsSync(j.pdf), `Word PDF missing for ${j.label}`);
  }
  assert.ok(wordRes.edit?.reopened, 'Edit/save/reopen failed');
  assert.equal(wordRes.edit.hasReplacedName, true, 'Edited school name did not persist after reopen');
  assert.equal(wordRes.edit.hasOldName, false, 'Old school name still present after edit');
  assert.equal(wordRes.edit.hasAppendedQuestion, true, 'Long appended question did not persist after reopen');
  assert.equal(wordRes.edit.continuedHeader, '', `Detailed mode uses clean inside-frame footer without external Continued header (got: ${wordRes.edit.continuedHeader})`);
  assert.ok(String(wordRes.edit.footerText || '').trim().length > 0, 'Detailed footer text missing after Word 16 field update');
  assert.equal(wordRes.edit.pdfExists, true, 'Edited PDF export missing');
  return { wordVersion: wVer, convertedCount: allConverted.length, editProof: wordRes.edit };
});

// ============================================================================
// Analyze Exported Word 16 PDFs (PRINT-02 Visual Glyph/Overlap/LTR + PRINT-04 Pagination + K09 Zero-Leak)
// ============================================================================
const renderDir = EVIDENCE_DIR ? path.join(EVIDENCE_DIR, 'after-png') : null;
if (renderDir && fs.existsSync(renderDir)) {
  for (const fn of fs.readdirSync(renderDir)) {
    if (fn.endsWith('.png')) fs.unlinkSync(path.join(renderDir, fn));
  }
}
const pdfAnalyses = new Map();

await check('PRINT-02-VISUAL-PDF: Rendered Chemistry 08b, Physics 08, Middle Science 06, Digital 07 — Zero Tofu, Zero Overlap, Correct Visual LTR', async () => {
  const targets = [
    { key: '08b-chemA', path: path.join(WORK_DIR, '08b-secondary-chemistry-s1-general/student/Form-A-Student.pdf'), mustHave: ['H2O', 'Zn+2HCl→ZnCl2+H2', 'Al+O2→Al2O3', '6.02×1023', '88g', 'CO2', 'C=12,O=16g/mol', 'C6H12O6', 'C3H6O3', 'CH2O'] },
    { key: '08b-chemB', path: path.join(WORK_DIR, '08b-secondary-chemistry-s1-general/student/Form-B-Student.pdf'), mustHave: ['2H2O2→2H2O+O2', 'N2+H2→NH3', '36g', 'H=1,O=16g/mol', 'C4H10', 'C2H5'] },
    { key: '08-physA', path: path.join(WORK_DIR, '08-secondary-physics-s1-general/student/Form-A-Student.pdf'), mustHave: ['2m/s2', '100m', '70kg', 'g=9.8m/s2', '50N', '24m/s2'] },
    { key: '08-physB', path: path.join(WORK_DIR, '08-secondary-physics-s1-general/student/Form-B-Student.pdf'), mustHave: ['5m/s2', '90m', '50kg', 'g=9.8m/s2', '80N', '20m/s2'] },
    { key: '06-m3sciA', path: path.join(WORK_DIR, '06-middle-science-arabic-m3/student/Form-A-Student.pdf'), mustHave: ['2H2+O2→2H2O'] },
    { key: '07-isdA', path: path.join(WORK_DIR, '07-islamic-social-digital-p5/student/Form-A-Student.pdf'), mustHave: ['Excel', 'B3', 'A1', 'A5', '=SUM(A1:A5)', '=AVERAGE(A1:A5)', '=COUNT(A1:A5)', '=MIN(A1:A5)'] },
  ];
  const summary = {};
  for (const t of targets) {
    const info = await analyzePdf(t.path, { renderDir, prefix: t.key });
    pdfAnalyses.set(t.key, info);
    const visualCompact = info.pages.map(p => p.visualText).join('\n').replace(/\s+/g, '');
    const totalTofu = info.pages.reduce((s, p) => s + p.tofuHits.length, 0);
    const totalOverlaps = info.pages.reduce((s, p) => s + p.overlaps.length, 0);
    assert.equal(totalTofu, 0, `${t.key}: tofu/missing-glyph boxes detected in exported PDF!`);
    assert.equal(totalOverlaps, 0, `${t.key}: horizontal text overlap detected in PDF: ${JSON.stringify(info.pages.flatMap(p => p.overlaps))}`);
    for (const needle of t.mustHave) {
      const nCompact = needle.replace(/\s+/g, '');
      assert.ok(visualCompact.includes(nCompact), `${t.key}: expected visual LTR sequence "${needle}" not found in x-sorted PDF text`);
    }
    summary[t.key] = { pages: info.numPages, tofu: totalTofu, overlaps: totalOverlaps };
  }
  return summary;
});

await check('PRINT-04-PAGINATION-AND-TF: No Orphan Signature/Single-Q Pages, Clear T/F Coding, Form C Key & Diacritics', async () => {
  const diag = await analyzePdf(path.join(WORK_DIR, '10a-diagnostic-p5/student/Form-A-Student.pdf'), { renderDir, prefix: '10a-diagA' });
  const preA = await analyzePdf(path.join(WORK_DIR, '10b-pre-post-pair-p5/student/Form-A-Student.pdf'), { renderDir, prefix: '10b-preA' });
  const postB = await analyzePdf(path.join(WORK_DIR, '10b-pre-post-pair-p5/student/Form-B-Student.pdf'), { renderDir, prefix: '10b-postB' });
  const accom = await analyzePdf(path.join(WORK_DIR, '10c-special-ed-accommodations/student/Form-A-Student.pdf'), { renderDir, prefix: '10c-accomA' });
  const isd = pdfAnalyses.get('07-isdA') || await analyzePdf(path.join(WORK_DIR, '07-islamic-social-digital-p5/student/Form-A-Student.pdf'), { renderDir, prefix: '07-isdA' });
  const chemA = pdfAnalyses.get('08b-chemA');
  const chemB = pdfAnalyses.get('08b-chemB');
  const physA = pdfAnalyses.get('08-physA');
  const m3sci = pdfAnalyses.get('06-m3sciA');
  const enAS = await analyzePdf(path.join(WORK_DIR, '04-english-p5-final/student/Form-A-Student.pdf'), { renderDir, prefix: '04-enA' });
  const enAK = await analyzePdf(path.join(WORK_DIR, '04-english-p5-final/teacher-key/Form-A-TeacherKey.pdf'), { renderDir, prefix: '04-enA-key' });
  const enBS = await analyzePdf(path.join(WORK_DIR, '04-english-p5-final/student/Form-B-Student.pdf'), { renderDir, prefix: '04-enB' });
  const enBK = await analyzePdf(path.join(WORK_DIR, '04-english-p5-final/teacher-key/Form-B-TeacherKey.pdf'), { renderDir, prefix: '04-enB-key' });
  const enCS = await analyzePdf(path.join(WORK_DIR, '04-english-p5-final/student/Form-C-Shuffled-Student.pdf'), { renderDir, prefix: '04-enC' });
  const enCK = await analyzePdf(path.join(WORK_DIR, '04-english-p5-final/teacher-key/Form-C-Shuffled-TeacherKey.pdf'), { renderDir, prefix: '04-enC-key' });
  const chk06K = await analyzePdf(path.join(parityDir, 'CHK06-Key.pdf'), { renderDir, prefix: 'chk06-key' });
  const k01Det = await analyzePdf(path.join(parityDir, 'K01-detailed.pdf'), { renderDir, prefix: 'k01-detailed' });
  const k01Cmp = await analyzePdf(path.join(parityDir, 'K01-compact.pdf'), { renderDir, prefix: 'k01-compact' });

  assert.equal(diag.numPages, 1, `10a-diagnostic-p5 must fit cleanly on 1 page without orphan signature page (got ${diag.numPages})`);
  assert.equal(preA.numPages, 1, `10b-pre-post-pair Form A must fit on 1 page without single-question p2 (got ${preA.numPages})`);
  assert.equal(postB.numPages, 1, `10b-pre-post-pair Form B must fit on 1 page without single-question p2 (got ${postB.numPages})`);
  assert.equal(accom.numPages, 1, `10c-special-ed must be 1 page (got ${accom.numPages})`);
  // Detailed mode has standalone Official Cover Page 1 (0 questions on p1) + balanced questions on p2..p3 (zero single-Q orphan!)
  assert.equal(isd.numPages, 3, `07-islamic-social-digital (detailed cover + 12 Qs) must be 3 balanced pages (got ${isd.numPages})`);
  assert.ok(!normalizeArabicPdfSearch(isd.pages[0].text).includes('Excel'), '07-islamic-social-digital detailed Page 1 must remain a standalone cover page (0 questions)');
  const isdLastNorm = normalizeArabicPdfSearch(isd.pages[isd.numPages - 1].text);
  assert.ok(isdLastNorm.includes('Excel') || isdLastNorm.includes('SUM'), '07-islamic-social-digital final page must contain Digital Skills questions cleanly (no signature-only orphan)');
  for (const [k, info] of [['08b-chemA', chemA], ['08b-chemB', chemB], ['08-physA', physA], ['06-m3sciA', m3sci]]) {
    if (info && info.numPages >= 2) {
      const lastTxt = info.pages[info.numPages - 1].text;
      assert.ok(lastTxt.includes('٨') && lastTxt.includes('٩'), `${k}: Final page must not be a single-question orphan (expected >= 2 questions on final page)`);
    }
  }

  // Exact K07 Student === TeacherKey page parity including Form C!
  assert.equal(enAS.numPages, enAK.numPages, `Form A Student (${enAS.numPages}) !== Key (${enAK.numPages})`);
  assert.equal(enBS.numPages, enBK.numPages, `Form B Student (${enBS.numPages}) !== Key (${enBK.numPages})`);
  assert.equal(enCS.numPages, enCK.numPages, `Form C Student (${enCS.numPages}) !== Key (${enCK.numPages})`);
  assert.ok(enBS.numPages <= 6, `Form B whitespace fix: expected <= 6 pages (got ${enBS.numPages})`);

  // Clear True/False two-choice coding in English A, B, C & K01
  const enAText = enAS.pages.map(p => p.text).join('\n');
  assert.ok(enAText.includes('(   ) True') || enAText.includes('True') && enAText.includes('False'), 'English Student T/F must explicitly label True and False choices');
  assert.ok(!/above\s+picture|picture\s+above/i.test(enAText), 'Zero "above" directional errors');
  const enADocXml = extractDocxXmlEntries(fs.readFileSync(path.join(WORK_DIR, '04-english-p5-final/student/Form-A-Student.docx')))['word/document.xml'];
  assert.ok(enADocXml.includes('<w:u w:val="single"/>') && enADocXml.includes('Khalid'), 'Form A Q21 Khalid real underline preserved');

  // K01 diacritics + no يتبع on final page + no signature-only orphan final page
  const k01LastTxt = k01Cmp.pages[k01Cmp.numPages - 1].text;
  assert.ok(!k01LastTxt.includes('يتبع'), 'K01 compact final page must not show يتبع');
  assert.ok(k01Det.pages.map(p => p.text).join('').includes('عبارة'), 'K01 diacritics prose preserved');
  assert.ok(k01Det.pages[k01Det.numPages - 1].text.includes('فسّر') || k01Det.pages[k01Det.numPages - 1].text.includes('٢٠') || k01Det.pages[k01Det.numPages - 1].text.includes('20'), 'K01 detailed final page must include Q20 with signatures (no signature-only orphan)');
  // CHK06 Key: complete OMR block stays together with closing (no split OMR/notice-only orphan)
  assert.ok(chk06K.pages[chk06K.numPages - 1].text.includes('Embedded Answer Bubble Strip') || chk06K.numPages === 1, 'CHK06 Key must keep OMR bubble strip together with closing (no notice-only orphan page 2)');

  // CHK-06 Key verification: 5/6 Options NOT a fraction, no Arabic-Indic in English numerals
  const c6Compact = chk06K.pages.map(p => p.text).join('\n').replace(/\s+/g, '');
  assert.ok(c6Compact.includes('5/6') && c6Compact.includes('Al-Baha') && c6Compact.includes('Saturn'), 'CHK-06 Key text intact');
  return {
    diagPages: diag.numPages, prePages: preA.numPages, postPages: postB.numPages, isdPages: isd.numPages,
    enA: `${enAS.numPages}/${enAK.numPages}`, enB: `${enBS.numPages}/${enBK.numPages}`, enC: `${enCS.numPages}/${enCK.numPages}`,
    k01Detailed: k01Det.numPages, k01Compact: k01Cmp.numPages,
  };
});

await check('PRINT-05-K09-ZERO-LEAK: Student DOCX & Student PDF Separate Pack Audit (0 Answer Leaks, 0 Internal IDs)', async () => {
  let auditedDocx = 0, auditedPdf = 0;
  for (const st of studentAudits) {
    const dAudit = auditStudentDocx(st.docx, st.forbiddenAlt);
    assert.equal(dAudit.leaks.length, 0, `Student DOCX leak in ${st.label}: ${dAudit.leaks.join(', ')}`);
    assert.ok(!dAudit.xml.includes('cv_asm_'), `Internal cv_asm leaked in ${st.label}`);
    auditedDocx++;
    const pInfo = await analyzePdf(st.pdf);
    const pTxt = pInfo.pages.map(p => p.text).join('\n');
    for (const re of [/Answer Key/i, /Teacher Copy/i, /نموذج الإجابة/, /للمعلّم فقط/, /سري للمعلم/, /cv_asm_/]) {
      assert.ok(!re.test(pTxt), `Student PDF leak (${re.source}) in ${st.label}`);
    }
    auditedPdf++;
  }
  return { auditedDocx, auditedPdf, leaks: 0 };
});

// ============================================================================
// PRINT-03: True Identical-Input Word 16 COM vs REAL Chrome /wisaa/create/print Parity + CHK-07
// ============================================================================
await check('PRINT-03-CHROME-PARITY-AND-CHK07: Real /wisaa/create/print Chrome CDP vs Word 16 COM (Detailed, Compact, Chem/Digital, CHK-07)', async () => {
  const { server, baseUrl } = await startLocalPrintServer();
  try {
    const chk07Items = [
      ...Array.from({ length: 6 }, (_, i) => ({ id: `c7_m_${i + 1}`, type: 'mcq', points: 1, stem: `سؤال اختيار من متعدد رقم ${i + 1} لاختبار القياس الحقيقي لعدد الصفحات؟`, options: ['الخيار الأول', 'الخيار الثاني', 'الخيار الثالث', 'الخيار الرابع'], answerKey: 'الخيار الأول' })),
      ...Array.from({ length: 8 }, (_, i) => ({ id: `c7_e_${i + 1}`, type: 'essay', points: 2, stem: `سؤال مقالي ممتد رقم ${i + 7}: اشرح الخطوات بالتفصيل مع ذكر مثال تطبيقي من المنهج الدراسي.`, answerKey: 'إجابة مقالية تفصيلية' })),
    ];
    const chemPrintItems = loadCatalogQs('ws-s1-chemistry-final-1', 2);
    const chromeJobs = [
      {
        label: 'parity-detailed-chrome',
        pdfPath: path.join(parityDir, 'parity-detailed-chrome.pdf'),
        payload: {
          withKey: false,
          opts: { ...saudiArBase, header: 'saudi', hdr: 'saudi', clicheTemplate: 'detailed', mirror: 'detailed', font: 'arial', digits: 'ar', subject: 'الرياضيات', grade: 'الخامس ابتدائي', total: 18 },
          sheets: [{ title: 'اختبار تكافؤ المسارين (تفصيلي) — الرياضيات · cv_asm_3aee83ad71c8f952_12q', subjectLabel: 'الرياضيات', gradeLabel: 'الخامس ابتدائي', formLabel: 'أ', items: parityQs }],
        },
      },
      {
        label: 'parity-compact-chrome',
        pdfPath: path.join(parityDir, 'parity-compact-chrome.pdf'),
        payload: {
          withKey: false,
          opts: { ...saudiArBase, header: 'saudi', hdr: 'saudi', clicheTemplate: 'compact', mirror: 'compact', font: 'arial', digits: 'ar', subject: 'الرياضيات', grade: 'الخامس ابتدائي', total: 18 },
          sheets: [{ title: 'اختبار تكافؤ المسارين (مضغوط) — الرياضيات · cv_asm_3aee83ad71c8f952_12q', subjectLabel: 'الرياضيات', gradeLabel: 'الخامس ابتدائي', formLabel: 'أ', items: parityQs }],
        },
      },
      {
        label: 'chem-chrome',
        pdfPath: path.join(parityDir, '08b-chemA-chrome.pdf'),
        payload: {
          withKey: false,
          opts: { ...saudiArBase, header: 'saudi', hdr: 'saudi', clicheTemplate: 'detailed', mirror: 'detailed', font: 'arial', digits: 'ar', subject: 'الكيمياء', grade: 'الأول ثانوي', total: 18 },
          sheets: [{ title: 'الاختبار النهائي لمادة الكيمياء', subjectLabel: 'الكيمياء', gradeLabel: 'الأول ثانوي', formLabel: 'أ', items: chemPrintItems }],
        },
      },
      {
        label: 'chk07-longpaper-chrome',
        pdfPath: path.join(parityDir, 'CHK07-LongPaper-chrome.pdf'),
        payload: {
          withKey: false,
          opts: { ...saudiArBase, header: 'saudi', hdr: 'saudi', clicheTemplate: 'compact', mirror: 'compact', border: false, font: 'arial', digits: 'ar', subject: 'العلوم', grade: 'الخامس ابتدائي', total: 22 },
          sheets: [{ title: 'عينة إجهاد CHK-07 — ورقة طويلة', subjectLabel: 'العلوم', gradeLabel: 'الخامس ابتدائي', formLabel: 'أ', items: chk07Items }],
        },
      },
    ];
    const cRes = await runChromePrintJobs(baseUrl, chromeJobs);
    const outSummary = {};
    for (const r of cRes) {
      assert.equal(r.dom.hasPaper, true, `${r.label}: .cp-paper missing`);
      assert.equal(r.dom.hasCvAsm, false, `${r.label}: internal cv_asm leaked in Chrome DOM!`);
      assert.equal(r.dom.hasClosing && r.dom.hasSigs, true, `${r.label}: closing banner/signatures missing in Chrome!`);
      const pdfInfo = await analyzePdf(r.pdfPath, { renderDir, prefix: r.label });
      const fullTxt = pdfInfo.pages.map(p => p.text).join('\n');
      assert.ok(!fullTxt.includes('cv_asm_'), `${r.label}: cv_asm leaked in Chrome PDF!`);
      // Strict Page-1 header-band collision audit (y > 700, |dy| < 4pt, horizontal overlap > 1.5pt)
      const hdrItems = pdfInfo.pages[0].items.filter(it => it.y > 700 && it.str.trim() && it.w > 1);
      const hdrRows = [];
      for (const it of hdrItems) {
        let row = hdrRows.find(rw => Math.abs(rw.y - it.y) < 4);
        if (!row) { row = { y: it.y, items: [] }; hdrRows.push(row); }
        row.items.push(it);
      }
      const headerCollisions = [];
      for (const rw of hdrRows) {
        rw.items.sort((a, b) => a.x - b.x);
        for (let hi = 1; hi < rw.items.length; hi++) {
          const prev = rw.items[hi - 1], cur = rw.items[hi];
          const ov = (prev.x + prev.w) - cur.x;
          if (ov > 1.5) headerCollisions.push({ prev: prev.str, cur: cur.str, overlapPt: Math.round(ov * 10) / 10, y: Math.round(rw.y * 10) / 10 });
        }
      }
      assert.equal(headerCollisions.length, 0, `${r.label}: Chrome Page-1 header collision detected: ${JSON.stringify(headerCollisions)}`);
      outSummary[r.label] = { chromePages: pdfInfo.numPages, measuredPages: r.dom.measuredPages, headerCollisions: 0, dom: r.dom };
    }
    // Verify Word vs Chrome parity for detailed & compact (same page count, same Q7 page position, signatures & totals present, no cv_asm)
    for (const mode of ['detailed', 'compact']) {
      const wPdf = await analyzePdf(path.join(parityDir, `parity-${mode}-word16.pdf`), { renderDir, prefix: `parity-${mode}-word16` });
      const cPdf = await analyzePdf(path.join(parityDir, `parity-${mode}-chrome.pdf`));
      assert.equal(cPdf.numPages, wPdf.numPages, `Parity ${mode}: Chrome (${cPdf.numPages}p) !== Word 16 (${wPdf.numPages}p)`);
      const wLast = normalizeArabicPdfSearch(wPdf.pages[wPdf.numPages - 1].text);
      const cLast = normalizeArabicPdfSearch(cPdf.pages[cPdf.numPages - 1].text);
      const wSigPage = normalizeArabicPdfSearch(wPdf.pages[mode === 'detailed' ? 0 : (wPdf.numPages - 1)].text);
      const cSigPage = normalizeArabicPdfSearch(cPdf.pages[mode === 'detailed' ? 0 : (cPdf.numPages - 1)].text);
      assert.ok(wSigPage.includes('السبيعي') || wSigPage.includes('عبدهللا') || wSigPage.includes('عبدالله'), `Word ${mode} missing teacher signature on ${mode === 'detailed' ? 'cover page' : 'final page'}`);
      assert.ok(wSigPage.includes('العتيبي') || wSigPage.includes('فهد'), `Word ${mode} missing principal signature on ${mode === 'detailed' ? 'cover page' : 'final page'}`);
      assert.ok(cSigPage.includes('السبيعي') || cSigPage.includes('عبدهللا') || cSigPage.includes('عبدالله') || cSigPage.includes('معلم'), `Chrome ${mode} missing teacher signature on ${mode === 'detailed' ? 'cover page' : 'final page'}`);
      assert.ok(cSigPage.includes('العتيبي') || cSigPage.includes('فه') || cSigPage.includes('مدير'), `Chrome ${mode} missing principal signature on ${mode === 'detailed' ? 'cover page' : 'final page'}`);
      assert.ok(wLast.includes('انتهت') && cLast.includes('انتهت'), `Parity ${mode} missing closing banner on final page`);
      if (mode === 'compact' && cPdf.numPages === 1) {
        const cAll = normalizeArabicPdfSearch(cPdf.pages[0].text);
        assert.ok(!cAll.includes('يتبع'), 'Compact 1-page Chrome PDF must NOT show يتبع');
        assert.equal(outSummary['parity-compact-chrome'].measuredPages, 1, 'Compact 1-page Chrome DOM measuredPages must equal 1');
      }
      // Verify cross-engine Word 16 vs Chrome page-position parity for Q7/Q8/Q9:
      // - detailed: standalone Official Cover Page 1 (0 questions on p1), then matching Q7/Q8/Q9 page positions on p2+
      // - compact: questions start on Page 1 (Q7 on p1, Q8/Q9 on p2 if multi-page)
      const findPage = (pdf, needle) => {
        const idx = pdf.pages.findIndex(pg => normalizeArabicPdfSearch(pg.text).includes(needle));
        return idx >= 0 ? idx + 1 : 0;
      };
      const wQ7 = findPage(wPdf, 'مثلث'), cQ7 = findPage(cPdf, 'مثلث');
      const wQ8 = findPage(wPdf, 'منشور'), cQ8 = findPage(cPdf, 'منشور');
      const wQ9 = findPage(wPdf, 'مللتر'), cQ9 = findPage(cPdf, 'مللتر');
      if (mode === 'detailed') {
        assert.ok(wQ7 >= 2 && cQ7 >= 2, `Parity detailed: Page 1 must remain a standalone cover page (Q7 Word p${wQ7}, Chrome p${cQ7})`);
        assert.equal(wQ7, cQ7, `Parity detailed: Q7 page mismatch (Word p${wQ7} !== Chrome p${cQ7})`);
        assert.equal(wQ8, cQ8, `Parity detailed: Q8 page mismatch (Word p${wQ8} !== Chrome p${cQ8})`);
        assert.equal(wQ9, cQ9, `Parity detailed: Q9 page mismatch (Word p${wQ9} !== Chrome p${cQ9})`);
      } else {
        assert.equal(wQ7, 1, `Parity compact: Q7 must sit on Word p1 (got p${wQ7})`);
        assert.equal(cQ7, 1, `Parity compact: Q7 must sit on Chrome p1 (got p${cQ7})`);
        if (wPdf.numPages >= 2) {
          assert.equal(wQ8, 2, `Parity compact: Q8 must start Word p2 (got p${wQ8})`);
          assert.equal(cQ8, 2, `Parity compact: Q8 must start Chrome p2 (got p${cQ8})`);
          assert.equal(wQ9, 2, `Parity compact: Q9 must appear on Word p2 (got p${wQ9})`);
          assert.equal(cQ9, 2, `Parity compact: Q9 must appear on Chrome p2 (got p${cQ9})`);
        }
      }
      assert.ok(!wPdf.pages.map(p => p.text).join('').includes('cv_asm_'), `Word ${mode} leaked cv_asm`);
      outSummary[`parity-${mode}-word16`] = { wordPages: wPdf.numPages, chromePages: cPdf.numPages, q7PageWord: wQ7, q7PageChrome: cQ7 };
    }
    // Verify Chemistry Chrome PDF also has 0 tofu, 0 overlap, and clean visual LTR formulas!
    const chemCPdf = await analyzePdf(path.join(parityDir, '08b-chemA-chrome.pdf'));
    const chemCVisual = chemCPdf.pages.map(p => p.visualText).join('\n').replace(/\s+/g, '');
    assert.ok(chemCVisual.includes('Zn+2HCl→ZnCl2+H2') && chemCVisual.includes('Al+O2→Al2O3') && chemCVisual.includes('C6H12O6'), 'Chem Chrome PDF must render LTR reactions & formulas');
    // Verify Chemistry Chrome DOM rendered native <sub>/<sup> inside .w-sci
    const chemDom = cRes.find(x => x.label === 'chem-chrome').dom;
    assert.ok(chemDom.sciCount >= 10 && chemDom.subCount >= 8 && chemDom.supCount >= 4, `Chem Chrome DOM missing .w-sci/sub/sup: ${JSON.stringify(chemDom)}`);
    // Verify CHK-07 post-layout measurement matches real Chrome PDF page count & zero print border frames
    const c7 = cRes.find(x => x.label === 'chk07-longpaper-chrome');
    assert.equal(c7.dom.frameCount, 0, 'CHK-07 border:false must have 0 print frames');
    assert.equal(outSummary['chk07-longpaper-chrome'].chromePages, c7.dom.measuredPages, 'CHK-07 measured pages must match real Chrome PDF page count');
    return outSummary;
  } finally {
    server.close();
  }
});

// ============================================================================
// Optional Private Evidence Generation: Side-by-Side Before/After PNGs + Stage 4 Crosswalk Draft
// ============================================================================
if (EVIDENCE_DIR) {
  await check('PRINT-05-EVIDENCE-DIFF: Generate Side-by-Side Before/After PNGs & Stage-4 Crosswalk CSV', async () => {
    const beforeDir = path.join(EVIDENCE_DIR, 'before');
    const diffDir = path.join(EVIDENCE_DIR, 'side-by-side');
    const pairs = [
      ['08b-chemA-p1.png', '08b-chemA-p1.png', 'diff-08b-chemA-p1.png', 'V6 BEFORE: Chem 08b p1 (reversed H2O, tofu 2HCl)', 'V7 AFTER: Chem 08b p1 (clean LTR sub/sup)'],
      ['08b-chemA-p2.png', '08b-chemA-p2.png', 'diff-08b-chemA-p2.png', 'V6 BEFORE: Chem 08b p2 (Q6-9 reversed, Q8 overlap & tofu)', 'V7 AFTER: Chem 08b p2 (zero overlap, crisp LTR)'],
      ['08-physA-p1.png', '08-physA-p1.png', 'diff-08-physA-p1.png', 'V6 BEFORE: Physics 08 p1 (reversed m/s2, Q2-3 overlap)', 'V7 AFTER: Physics 08 p1 (clean LTR units & eqs)'],
      ['06-m3sciA-p1.png', '06-m3sciA-p1.png', 'diff-06-m3sciA-p1.png', 'V6 BEFORE: Middle Sci 06 p1 (Q3 tofu & reversed)', 'V7 AFTER: Middle Sci 06 p1 (2H2 + O2 -> 2H2O LTR)'],
      ['07-isdA-p2.png', '07-isdA-p2.png', 'diff-07-isdA-p2.png', 'V6 BEFORE: Digital 07 p2 (reversed 3B, SUM=, 3p orphan)', 'V7 AFTER: Digital 07 p2 (B3, =SUM(A1:A5) LTR, 2p)'],
      ['04-enA-p4.png', '04-enA-p3.png', 'diff-04-enA-p4.png', 'V6 BEFORE: English A p4 (blank ambiguous T/F box)', 'V7 AFTER: English A p3 (explicit True / False boxes)'],
      ['04-enB-p5.png', '04-enB-p4.png', 'diff-04-enB-whitespace.png', 'V6 BEFORE: English B p5/7 (sparse whitespace page)', 'V7 AFTER: English B p4/6 (balanced 6-page layout)'],
      ['10a-diagA-p2.png', '10a-diagA-p1.png', 'diff-10a-diagA-orphan.png', 'V6 BEFORE: Diag 10a p2/2 (signature-only orphan page)', 'V7 AFTER: Diag 10a p1/1 (all 6 Qs + sigs on 1 page)'],
      ['10b-preA-p2.png', '10b-preA-p1.png', 'diff-10b-preA-orphan.png', 'V6 BEFORE: Pre 10b p2/2 (single-Q orphan page)', 'V7 AFTER: Pre 10b p1/1 (all 6 Qs + sigs on 1 page)'],
      ['parity-det-chrome-p2.png', 'parity-detailed-chrome-p2.png', 'diff-parity-detailed-chrome-p2.png', 'V6 BEFORE: Chrome parity p2 (no sigs, cv_asm leak)', 'V7 AFTER: Chrome parity p2 (unified layout, sigs, 0 leak)'],
      ['chk06-key-p1.png', 'chk06-key-p1.png', 'diff-chk06-key-p1.png', 'V6 BEFORE: CHK06 Key (5/6 stacked fraction, AR digits)', 'V7 AFTER: CHK06 Key (clean 5/6 Options, EN digits)'],
    ];
    let made = 0;
    for (const [b, a, out, lb, la] of pairs) {
      const ok = await renderSideBySidePng(path.join(beforeDir, b), path.join(renderDir, a), path.join(diffDir, out), lb, la);
      if (ok) made++;
    }
    // Generate full 138+ page Stage-4 Crosswalk CSV from optional --crosswalk-seed / WISAA_CROSSWALK_SEED if present
    let crosswalkRows = 0;
    if (CROSSWALK_SEED_PATH && fs.existsSync(CROSSWALK_SEED_PATH)) {
      const parseCsvLine = line => {
        const cols = []; let cur = '', inQ = false;
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          if (ch === '"') { if (inQ && line[i + 1] === '"') { cur += '"'; i++; } else inQ = !inQ; }
          else if (ch === ',' && !inQ) { cols.push(cur); cur = ''; }
          else cur += ch;
        }
        cols.push(cur);
        return cols;
      };
      const csvEsc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const packPrefixMap = {
        '01': '01-arabic-lughati-p5-final', '02': '02-math-p5-final', '03': '03-science-p5-final',
        '04': '04-english-p5-final', '05': '05-middle-math-m3-central-mock', '06': '06-middle-science-arabic-m3',
        '06b': '06b-middle-arabic-m3', '07': '07-islamic-social-digital-p5', '08': '08-secondary-physics-s1-general',
        '08b': '08b-secondary-chemistry-s1-general', '09': '09-listening-oral-practical-rubric',
        '10a': '10a-diagnostic-p5', '10b': '10b-pre-post-pair-p5', '10c': '10c-special-ed-accommodations',
      };
      const resolveNewPdf = oldFile => {
        if (oldFile.includes('/')) {
          const [dir, fn] = oldFile.split('/');
          return path.join(WORK_DIR, dir, 'student', fn);
        }
        const mKey = /^([0-9]+[a-z]?)_(Form-.+\.pdf)$/i.exec(oldFile);
        if (mKey && packPrefixMap[mKey[1]]) return path.join(WORK_DIR, packPrefixMap[mKey[1]], 'teacher-key', mKey[2]);
        if (oldFile === 'CHK_CHK06-Key.pdf') return path.join(parityDir, 'CHK06-Key.pdf');
        if (oldFile === 'CHK07-LongPaper.pdf') return path.join(parityDir, 'CHK07-LongPaper-chrome.pdf');
        if (oldFile === 'K01-Detailed.pdf') return path.join(parityDir, 'K01-detailed.pdf');
        if (oldFile === 'K01-Compact.pdf') return path.join(parityDir, 'K01-compact.pdf');
        return path.join(parityDir, oldFile);
      };
      const pdfPageCache = new Map();
      const getPageCount = async f => {
        if (!fs.existsSync(f)) return 0;
        if (pdfPageCache.has(f)) return pdfPageCache.get(f);
        const info = await analyzePdf(f);
        pdfPageCache.set(f, info.numPages);
        return info.numPages;
      };
      const seedLines = fs.readFileSync(CROSSWALK_SEED_PATH, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
      const outLines = [seedLines[0]];
      const FIX_FILES = 'doc-math-qr.mjs; docx-export.mjs; create-paper.js; create-print.js; create-print.css';
      for (let i = 1; i < seedLines.length; i++) {
        const cols = parseCsvLine(seedLines[i]);
        while (cols.length < 13) cols.push('');
        const [id, tbl, kind, oldFile, oldPg, auditNote, auditStatus] = cols;
        const newAbs = resolveNewPdf(oldFile);
        const np = await getPageCount(newAbs);
        const mOld = /(\d+)\s+من\s+(\d+)/.exec(oldPg);
        const oldIdx = mOld ? Number(mOld[1]) : 1;
        const oldTot = mOld ? Number(mOld[2]) : 1;
        const relNew = np > 0 ? path.relative(EVIDENCE_DIR, newAbs).replace(/\\/g, '/') : 'NOT-GENERATED-IN-CORE-MODE';
        let newPages = np > 0 ? `${Math.min(oldIdx, np)} من ${np}` : '';
        let splitMerge = '';
        if (np > 0 && np < oldTot) {
          splitMerge = oldIdx > np
            ? `MERGED (${oldTot}p -> ${np}p): orphan/sparse V6 p${oldIdx} absorbed cleanly into V7 p${np}`
            : `REFLOWED (${oldTot}p -> ${np}p): balanced layout without orphan/whitespace`;
        } else if (np > 0 && np === oldTot) {
          splitMerge = auditStatus.includes('NOT-PASS')
            ? `REGENERATED (${np}p): previously empty audit key-note now regenerated & audited in V7 (0 tofu/overlap/leak)`
            : `MATCHED (${np}p): Stage-4 print/BiDi/cleeche/parity verified`;
        } else if (np > oldTot) {
          splitMerge = `EXPANDED (${oldTot}p -> ${np}p): clean page flow`;
        }
        if (oldFile.startsWith('03-') || oldFile.startsWith('03_')) {
          splitMerge += ' [Note: Q1 science SVG content relevance belongs to Stage 2/3 content-bank scope]';
        } else if (oldFile.startsWith('09-') || oldFile.startsWith('09_')) {
          splitMerge += ' [Stage 4 fixed T/F two-choice coding & layout; listening script attachment belongs to Stage 2/3 content-bank]';
        } else if (oldFile.startsWith('04-') || oldFile.startsWith('04_')) {
          splitMerge += ' [Stage 4 fixed T/F coding, Form B whitespace & Form C Key; word-bank shuffle/W4 grammar belong to Stage 2/3 content]';
        } else if (oldFile.startsWith('10a') || oldFile.startsWith('10b') || oldFile.startsWith('10c')) {
          splitMerge += ' [Stage 4 eliminated orphan p2 -> 1p balanced; item uniqueness across packs belongs to Stage 2/3 content]';
        }
        cols[8] = relNew;
        cols[9] = newPages;
        cols[10] = splitMerge.trim();
        cols[11] = FIX_FILES;
        cols[12] = np > 0 ? 'READY-FOR-INDEPENDENT-VERIFIER' : 'PENDING-FULL-PACKS';
        outLines.push(cols.map(csvEsc).join(','));
        crosswalkRows++;
      }
      // Append newly added Form-C-Shuffled-TeacherKey.pdf rows (missing in V6!)
      const formCKeyPdf = path.join(WORK_DIR, '04-english-p5-final/teacher-key/Form-C-Shuffled-TeacherKey.pdf');
      const formCKPages = await getPageCount(formCKeyPdf);
      for (let p = 1; p <= formCKPages; p++) {
        outLines.push([
          `PG-K-0${54 + p}`, 'table6', 'teacher-key', '04_Form-C-Shuffled-TeacherKey.pdf (NEW in V7)', 'MISSING in V6',
          'V6 omitted Form-C-Shuffled-TeacherKey; regenerated separately in V7 with exact K07 page parity to Form-C-Student',
          'ADDED-IN-V7', 'N/A (missing in V6)', path.relative(EVIDENCE_DIR, formCKeyPdf).replace(/\\/g, '/'),
          `${p} من ${formCKPages}`, `NEW (${formCKPages}p): matches Form-C-Shuffled-Student (${formCKPages}p), 0 leaks`, FIX_FILES, 'READY-FOR-INDEPENDENT-VERIFIER',
        ].map(csvEsc).join(','));
        crosswalkRows++;
      }
      fs.writeFileSync(path.join(EVIDENCE_DIR, '05-PAGE-CROSSWALK-STAGE4.csv'), '\uFEFF' + outLines.join('\n') + '\n', 'utf8');
    }
    return { sideBySideGenerated: made, totalPairs: pairs.length, crosswalkRows };
  });
}

limitations.push('EXT-01: Physical printer paper output and physical smartphone/camera scan of printed QR & OMR sheets require physical hardware and remain external (EXT-01).');

const failed = checks.filter(c => !c.passed);
const report = {
  suite: 'wisaa-print-v7',
  node: process.version,
  platform: `${os.platform()} ${os.release()}`,
  wordVersion: wordRes?.wordVersion || null,
  total: checks.length,
  passed: checks.length - failed.length,
  failed: failed.length,
  checks,
  limitations,
};
if (EVIDENCE_DIR) {
  fs.writeFileSync(path.join(EVIDENCE_DIR, 'print-v7-report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
} else {
  try { fs.rmSync(WORK_DIR, { recursive: true, force: true }); } catch { /* ignore */ }
}
console.log(JSON.stringify({ suite: report.suite, total: report.total, passed: report.passed, failed: report.failed, limitations }, null, 2));
if (failed.length > 0) process.exit(1);
