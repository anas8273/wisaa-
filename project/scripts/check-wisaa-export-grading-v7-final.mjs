#!/usr/bin/env node
import {wisaaCurrentStatements} from './generate-review81-schema.mjs';
// V7-Final Regression & COMPARE-AR Tasks 2/3/4 Verification Suite
// Covers:
//  1) Priority 1: Unified Forms Export Safety Gate (DOCX, ZIP, Supplementary, JSON preview, approvalHash/questionsVersion 409, preview-flag non-bypass)
//  2) Priority 1: includeKey:false & edition end-to-end propagation + student/audio privacy isolation + request overrides savedPreferences
//  3) COMPARE-AR Task 3: Post-grading answer-key correction (30 attempts: 8 +2, 5 -2, 17 unchanged, net +6) — Preview -> Cancel -> Approve+Audit -> Rollback + 3 trials + snapshot immutability
//  4) COMPARE-AR Task 2 & Task 4: OMR ambiguity queue (double-bubble, partial erasure, faint mark vs 30 clean sheets, 0 false flags) + Reports integrity (30 students: 28 submitted incl. genuine 0, 2 absent, duplicate imports blocked, denom=28, strict missed-skill remediation, Arabic DOCX & mobile RTL print view) + 3 trials
// Pure Node 22 ESM + Miniflare (zero external network calls).

import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { deflateSync, deflateRawSync } from 'node:zlib';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';

import {
  buildFormsInterchangePackage,
  validateFormsExportApproval,
} from '../cloudflare/published81/wisaa/wisaa-forms-bridge.mjs';
import { summarizeRekeyImpact, processOmrStrip } from '../cloudflare/published81/wisaa/grading-engine.mjs';
import {
  shuffleExamFormDeterministic,
  gradeByStableOptionId,
  reconcileQuestionAfterEdit,
  freezeExamSnapshotForAttempt,
  collectCatalogBankResult,
} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import { OMR_LAYOUT_V1, layoutPositionsMm } from '../cloudflare/published81/wisaa/omr-sheet.mjs';
import { decodePng, readOmrSheet, toStripInput } from '../cloudflare/published81/wisaa/omr-image.mjs';
import { readZip } from '../cloudflare/published81/wisaa/zip.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

// Serve only real application-owned print assets from this canonical build.
// Keep the concurrent shared fixture's origin/method guards, without a new dependency.
async function printAssetFixture(request) {
  let url;
  try { url = new URL(typeof request === 'string' || request instanceof URL ? String(request) : request.url); }
  catch { return new Response('missing', {status: 404}); }
  const method = String(request?.method || 'GET').toUpperCase();
  if (url.origin !== origin || url.username || url.password || !['GET', 'HEAD'].includes(method)) return new Response('missing', {status: 404});
  const pathname = url.pathname;
  const allowed = /^\/fonts\/noto-arabic-(?:400|700)\.ttf$/.test(pathname)
    || /^\/assets\/wisaa-visuals\/fonts\/noto-(?:naskh-arabic|sans-latin)-(?:400|700)\.ttf$/.test(pathname)
    || pathname === '/assets/wisaa-visuals/yamal-mark.png';
  if (!allowed) return new Response('missing', {status: 404});
  try {
    const bytes = await fs.readFile(path.join(root, 'dist/public-draft/assets', pathname));
    return new Response(method === 'HEAD' ? null : bytes, {headers: {
      'Content-Type': pathname.endsWith('.png') ? 'image/png' : 'font/ttf',
      'Content-Length': String(bytes.byteLength), 'Cache-Control': 'no-store',
    }});
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return new Response('missing', {status: 404});
    throw error;
  }
}
const canonical = path.join(root, '.sites-runtime/public81-draft-build/canonical-worker.js');
const origin = 'https://wisaa.test';
const day = 86_400_000;
const sha = v => createHash('sha256').update(v).digest('hex');
const hex = n => randomBytes(n).toString('hex');
const round2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const median = arr => { const s = [...arr].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : round2((s[m - 1] + s[m]) / 2); };

const outArgIdx = process.argv.indexOf('--out');
const outPath = outArgIdx >= 0 && process.argv[outArgIdx + 1] ? path.resolve(process.argv[outArgIdx + 1]) : null;
const runLoadRehearsal = process.argv.includes('--load-rehearsal');
const portArgIdx = process.argv.indexOf('--port');
const loadPort = portArgIdx >= 0 && Number(process.argv[portArgIdx + 1]) ? Number(process.argv[portArgIdx + 1]) : 8791;
const loadOutArgIdx = process.argv.indexOf('--load-out');
const loadOutPath = loadOutArgIdx >= 0 && process.argv[loadOutArgIdx + 1] ? path.resolve(process.argv[loadOutArgIdx + 1]) : null;

function latencyStats(samples) {
  if (!samples.length) return { count: 0, minMs: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, maxMs: 0, meanMs: 0 };
  const s = [...samples].sort((a, b) => a - b);
  const pct = p => s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))];
  return {
    count: s.length,
    minMs: round2(s[0]),
    p50Ms: round2(pct(50)),
    p95Ms: round2(pct(95)),
    p99Ms: round2(pct(99)),
    maxMs: round2(s[s.length - 1]),
    meanMs: round2(s.reduce((a, b) => a + b, 0) / s.length),
  };
}

async function readDocxText(bytes) {
  const entries = await readZip(bytes);
  const xml = entries.get('word/document.xml');
  assert.ok(xml, 'DOCX must contain word/document.xml');
  return new TextDecoder().decode(xml);
}

// ---------- Synthetic PNG OMR Sheet Renderer (same coordinate geometry as omr-sheet.mjs) ----------
const CRC_TBL = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32Buf(buf) { let c = 0xffffffff; for (const b of buf) c = CRC_TBL[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function pngChunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  Buffer.from(data).copy(out, 8);
  out.writeUInt32BE(crc32Buf(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function encodeGrayPng(width, height, gray) {
  const raw = Buffer.alloc(height * (width + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (width + 1)] = 0;
    raw.set(gray.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(raw, { level: 1 })), pngChunk('IEND', Buffer.alloc(0))]);
}

function renderSyntheticOmrPng({ questionCount = 20, formCode = 'أ', studentNumber = '104201', answers = {}, anomalies = {} }) {
  const P = layoutPositionsMm({ questionCount, writtenItems: [], layout: OMR_LAYOUT_V1 });
  const PW = OMR_LAYOUT_V1.pageMm.width, PH = OMR_LAYOUT_V1.pageMm.height;
  const W = 630, H = 891; // ~76 DPI (>=400px min side, fast & crisp)
  const sx = W / PW, sy = H / PH;
  const gray = new Uint8Array(W * H).fill(248);

  const fillRectMm = (cx, cy, wMm, hMm, val) => {
    const x0 = Math.max(0, Math.floor((cx - wMm / 2) * sx)), x1 = Math.min(W - 1, Math.ceil((cx + wMm / 2) * sx));
    const y0 = Math.max(0, Math.floor((cy - hMm / 2) * sy)), y1 = Math.min(H - 1, Math.ceil((cy + hMm / 2) * sy));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) gray[y * W + x] = val;
  };
  const fillDiscMm = (cx, cy, rMm, val) => {
    const x0 = Math.max(0, Math.floor((cx - rMm) * sx)), x1 = Math.min(W - 1, Math.ceil((cx + rMm) * sx));
    const y0 = Math.max(0, Math.floor((cy - rMm) * sy)), y1 = Math.min(H - 1, Math.ceil((cy + rMm) * sy));
    for (let y = y0; y <= y1; y++) {
      const dy = (y + 0.5) / sy - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = (x + 0.5) / sx - cx;
        if (dx * dx + dy * dy <= rMm * rMm) gray[y * W + x] = Math.min(gray[y * W + x], val);
      }
    }
  };
  const drawOutlineMm = (cx, cy, rMm) => {
    const x0 = Math.max(0, Math.floor((cx - rMm - 0.5) * sx)), x1 = Math.min(W - 1, Math.ceil((cx + rMm + 0.5) * sx));
    const y0 = Math.max(0, Math.floor((cy - rMm - 0.5) * sy)), y1 = Math.min(H - 1, Math.ceil((cy + rMm + 0.5) * sy));
    for (let y = y0; y <= y1; y++) {
      const dy = (y + 0.5) / sy - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = (x + 0.5) / sx - cx;
        const d = Math.hypot(dx, dy);
        if (Math.abs(d - rMm) <= 0.25) gray[y * W + x] = Math.min(gray[y * W + x], 165);
      }
    }
  };

  for (const f of P.fiducials) fillRectMm(f.x, f.y, P.fiducialSizeMm, P.fiducialSizeMm, 12);
  fillRectMm(P.orientationMark.x, P.orientationMark.y, P.orientationMark.w, P.orientationMark.h, 12);
  const r = P.bubbleRadiusMm;
  for (const b of P.formCode) {
    drawOutlineMm(b.x, b.y, r);
    if (b.code === formCode) fillDiscMm(b.x, b.y, r * 0.85, 22);
  }
  for (let c = 0; c < 6; c++) {
    const dig = Number(studentNumber[c]);
    for (let d = 0; d < 10; d++) {
      const b = P.studentNumber[c * 10 + d];
      drawOutlineMm(b.x, b.y, r);
      if (d === dig) fillDiscMm(b.x, b.y, r * 0.85, 22);
    }
  }
  for (const q of P.questions) {
    const chosen = answers[q.slot];
    const anom = anomalies[q.slot] || null;
    for (const o of q.options) {
      drawOutlineMm(o.x, o.y, r);
      if (anom?.kind === 'double' && (o.letter === anom.a || o.letter === anom.b)) {
        fillDiscMm(o.x, o.y, r * 0.85, 22);
      } else if (anom?.kind === 'partial_erasure') {
        if (o.letter === anom.main) fillDiscMm(o.x, o.y, r * 0.85, 22);
        else if (o.letter === anom.erased) fillDiscMm(o.x, o.y, r * 0.78, 178); // ~0.28 normalized fill (eraser residue)
      } else if (anom?.kind === 'faint') {
        if (o.letter === anom.letter) fillDiscMm(o.x, o.y, r * 0.78, 174); // ~0.30 normalized fill (faint pencil)
      } else if (o.letter === chosen) {
        fillDiscMm(o.x, o.y, r * 0.85, 22);
      }
    }
  }
  return encodeGrayPng(W, H, gray);
}

// Minimal XLSX generator for Noor duplicate-import idempotency check
function buildMinimalNoorXlsx(rows) {
  const strings = [], idx = new Map();
  const si = v => { if (!idx.has(v)) { idx.set(v, strings.length); strings.push(v); } return idx.get(v); };
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const col = i => String.fromCharCode(65 + i);
  const sheetXml = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => v === null ? '' : typeof v === 'number' ? `<c r="${col(ci)}${ri + 1}"><v>${v}</v></c>` : `<c r="${col(ci)}${ri + 1}" t="s"><v>${si(String(v))}</v></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const files = [
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="سادس أ" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>'],
    ['xl/worksheets/sheet1.xml', sheetXml],
    ['xl/sharedStrings.xml', `<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.length}" uniqueCount="${strings.length}">${strings.map(s => `<si><t>${esc(s)}</t></si>`).join('')}</sst>`],
  ];
  const locals = [], centrals = [];
  let off = 0;
  for (const [name, text] of files) {
    const data = Buffer.from(text, 'utf8'), comp = deflateRawSync(data), nb = Buffer.from(name), crc = crc32Buf(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nb.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, nb, comp); centrals.push(ch, nb); off += 30 + nb.length + comp.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}

// ---------- Miniflare Harness ----------
const workerCode = await fs.readFile(canonical, 'utf8');
const persistDir = path.join(os.tmpdir(), 'wisaa-exp-grd-v7f-' + process.pid);
const mf = new Miniflare({
  modules: true,
  script: workerCode,
  compatibilityDate: '2026-05-22',
  compatibilityFlags: ['nodejs_compat'],
  cf: false,
  telemetry: { enabled: false },
  d1Databases: { DB: 'wisaa-v7f' },
  d1Persist: persistDir,
  outboundService: async () => new Response('', { status: 503 }),
  serviceBindings: { ASSETS: printAssetFixture },
  bindings: {
    CLASSROOM_ORIGIN: origin,
    CLASSROOM_ENABLED: '1',
    CLASSROOM_SCHOOL_ENABLED: '1',
    CLASSROOM_PLANS_ENABLED: '1',
    CLASSROOM_ADMIN_EMAIL: 'owner@example.test',
    GOOGLE_CLIENT_ID: 'fx',
    GOOGLE_CLIENT_SECRET: 'fx',
    WISAA_TEST_CLOCK: '1',
    WISAA_AI_DAILY_LIMIT: '20',
  },
});

const db = await mf.getD1Database('DB');

async function migrate() {
  const meta = JSON.parse(await fs.readFile(path.join(root, 'cloudflare/published81/schema-metadata.json'), 'utf8')).result[0].results;
  for (const type of ['table', 'index', 'trigger']) {
    for (const row of meta.filter(r => r.type === type && r.sql && !/^(?:sqlite_|_cf_)/.test(r.name))) await db.prepare(row.sql).run();
  }
  for (const f of ['public82-content.sql', 'plans-schema.sql', 'school-readiness.sql', 'school-portfolio.sql', 'wisaa/wisaa-schema.sql', 'wisaa/wisaa-schema-v2.sql', 'wisaa/wisaa-schema-v3.sql']) {
    const raw = await fs.readFile(path.join(root, 'cloudflare/published81', f), 'utf8');
    for (const s of raw.split('--> statement-breakpoint').map(x => x.trim()).filter(Boolean)) await db.prepare(s).run();
  }
  for (const sql of await wisaaCurrentStatements()) await db.prepare(sql).run();
}

async function mkTeacher(label) {
  const id = hex(16), token = hex(32), csrf = hex(32), email = label + '@example.test';
  await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)').bind(id, 'fx-' + id, email, 'معلم ' + label, '', Date.now()).run();
  await db.prepare('INSERT INTO classroom_sessions VALUES(?,?,?,?)').bind(sha(token), id, csrf, Date.now() + 30 * day).run();
  await db.prepare('INSERT INTO classroom_access VALUES(?,?,?,?)').bind(email, Date.now() + 30 * day, id, Date.now()).run();
  return { id, email, cookie: '__Host-nafs_teacher=' + token, csrf };
}

async function req(p, { session, method = 'GET', data, headers = {}, binary = false } = {}) {
  const h = {
    Origin: origin,
    'Sec-Fetch-Site': 'same-origin',
    ...(session ? { Cookie: session.cookie, 'X-CSRF-Token': session.csrf } : {}),
    ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...headers,
  };
  const r = await mf.dispatchFetch(origin + p, { method, headers: h, redirect: 'manual', ...(data !== undefined ? { body: JSON.stringify(data) } : {}) });
  const ct = r.headers.get('Content-Type') || '';
  if (binary || (!ct.includes('json') && !ct.includes('text/html'))) {
    const bytes = new Uint8Array(await r.arrayBuffer());
    return { status: r.status, bytes, headers: r.headers, contentType: ct };
  }
  const body = ct.includes('json') ? await r.json() : await r.text();
  return { status: r.status, body, headers: r.headers, contentType: ct };
}

// Positive submission fixtures obtain their credential through the real student API.
async function submitWithStartedSession(p, options) {
  assert.match(p, /^\/api\/wisaa\/assessments\/join\/[^/]+\/submit$/);
  const started = await req(p.replace(/\/submit$/, '/start'), {
    method: 'POST', data: {studentName: options.data.studentName, studentRef: options.data.studentRef},
  });
  assert.equal(started.status, 200, JSON.stringify(started.body));
  const cookie = started.headers.get('Set-Cookie')?.split(';')[0];
  assert.ok(cookie, 'Student start must provide an ownership cookie');
  assert.equal(started.body._sessionToken, undefined);
  return req(p, {...options, headers: {...options.headers, Cookie: cookie}});
}

const checks = [];
const trialMetrics = {};
async function runCheck(id, title, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    checks.push({ id, title, passed: true, ms: Date.now() - t0, detail });
    console.log(`PASS  ${id} — ${title}`);
  } catch (err) {
    checks.push({ id, title, passed: false, ms: Date.now() - t0, error: String(err?.stack || err).slice(0, 1800) });
    console.error(`FAIL  ${id} — ${title}\n      ${err?.stack || err}`);
  }
}

// ---------- Fixtures ----------
const cleanMcqs = [
  { id: 'c1', type: 'mcq', stem: 'ما ناتج ١٢ + ٨؟', points: 2, skillId: 'الجمع', options: [{ id: 'opt_1', text: '٢٠' }, { id: 'opt_2', text: '١٨' }, { id: 'opt_3', text: '٢٢' }, { id: 'opt_4', text: '١٩' }], answerKey: 'opt_1', explanation: '١٢ + ٨ = ٢٠.' },
  { id: 'c2', type: 'mcq', stem: 'ما عاصمة المملكة العربية السعودية؟', points: 2, skillId: 'الجغرافيا', options: [{ id: 'opt_1', text: 'الرياض' }, { id: 'opt_2', text: 'جدة' }, { id: 'opt_3', text: 'الدمام' }, { id: 'opt_4', text: 'أبها' }], answerKey: 'opt_1', explanation: 'الرياض عاصمة المملكة.' },
];
const partialMix = [
  ...cleanMcqs,
  { id: 'm1', type: 'matching', stem: 'صل كل وحدة بما تقيسه', points: 4, skillId: 'القياس', items: [{ id: 'i1', text: 'المتر' }, { id: 'i2', text: 'الكيلوجرام' }], targets: [{ id: 't1', text: 'الطول' }, { id: 't2', text: 'الكتلة' }], answerKey: { i1: 't1', i2: 't2' } },
  { id: 'n1', type: 'numeric', stem: 'ما مساحة مربع طول ضلعه ٥ سم؟', points: 2, skillId: 'المساحة', unit: 'سم²', answerKey: '25' },
];
const convertedOnly = [partialMix[3]];
const badMathQ = { id: 'bad_q', type: 'mcq', stem: 'ما العدد الذي إذا قسمناه على 5 كان الناتج العدد نفسه؟', points: 2, options: [{ id: 'opt_1', text: '10' }, { id: 'opt_2', text: '15' }, { id: 'opt_3', text: '20' }, { id: 'opt_4', text: '25' }], answerKey: '20' };

function build20ArabicMcq(wrongKeyForQ3 = false) {
  const skills = ['جمع الأعداد', 'طرح الأعداد', 'الضرب الأساسي', 'الكسور البسيطة', 'المحيط والمساحة'];
  const list = [];
  for (let i = 0; i < 20; i++) {
    const a = 11 + i, b = 4 + (i % 7), sum = a + b;
    const id = `q_${i + 1}`;
    const opts = [
      { id: `${id}_o1`, text: String(sum) },
      { id: `${id}_o2`, text: String(sum + 2) },
      { id: `${id}_o3`, text: String(sum - 1) },
      { id: `${id}_o4`, text: String(sum + 5) },
    ];
    const isTarget = wrongKeyForQ3 && i === 2;
    list.push({
      id,
      type: 'mcq',
      stem: `السؤال ${i + 1}: ما مجموع العددين ${a} و ${b}؟`,
      points: 2,
      skillId: skills[i % skills.length],
      options: opts,
      answerKey: isTarget ? opts[1].id : opts[0].id, // q_3 intentionally wrong (opt2) when wrongKeyForQ3=true
      correctOptionId: isTarget ? opts[1].id : opts[0].id,
      correctIndex: isTarget ? 1 : 0,
      explanation: `المجموع الصحيح هو ${sum}.`,
      shuffleOptions: false,
    });
  }
  return list;
}

try {
  await migrate();
  const T1 = await mkTeacher('t1');
  const T2 = await mkTeacher('t2');

  // =========================================================================
  // SECTION 1: PRIORITY 1 — UNIFIED FORMS EXPORT SAFETY GATE
  // =========================================================================
  await runCheck('P1-FORMS-01', 'Clean 100%-compatible Forms export succeeds directly across DOCX, ZIP, JSON with zero unnecessary friction', async () => {
    const rDocx = await req('/api/wisaa/forms/export-package?format=docx', { method: 'POST', data: { title: 'اختبار مباشر', questions: cleanMcqs }, binary: true });
    assert.equal(rDocx.status, 200);
    assert.ok(rDocx.contentType.includes('wordprocessingml'));
    const rZip = await req('/api/wisaa/forms/export-package?format=zip', { method: 'POST', data: { title: 'اختبار مباشر', questions: cleanMcqs }, binary: true });
    assert.equal(rZip.status, 200);
    assert.ok(rZip.contentType.includes('zip'));
    const rJson = await req('/api/wisaa/forms/export-package?format=json', { method: 'POST', data: { title: 'اختبار مباشر', questions: cleanMcqs } });
    assert.equal(rJson.status, 200);
    assert.equal(rJson.body.approvalRequired, false);
    assert.equal(rJson.body.approvalSatisfied, true);
    assert.ok(typeof rJson.body.docxBase64 === 'string' && rJson.body.docxBase64.length > 100);
    assert.ok(rJson.body.approvalHash?.startsWith('fap_'));
    assert.ok(rJson.body.questionsVersion?.startsWith('fv1_'));
    return { docxBytes: rDocx.bytes.length, zipBytes: rZip.bytes.length };
  });

  await runCheck('P1-FORMS-02', 'Unified gate blocks direct DOCX, ZIP, and supplementary when partial/converted lacks valid teacherChoice (422 missing, 400 invalid)', async () => {
    for (const fmt of ['docx', 'zip', 'supplementary']) {
      const rMiss = await req(`/api/wisaa/forms/export-package?format=${fmt}`, { method: 'POST', data: { title: 'جزئي', questions: partialMix } });
      assert.equal(rMiss.status, 422, `format=${fmt} missing choice must fail 422, got ${rMiss.status}`);
      assert.equal(rMiss.body.error, 'teacher_choice_required');
      assert.ok(rMiss.body.approvalHash && rMiss.body.questionsVersion, 'error payload must include approvalHash & questionsVersion');

      const rInv = await req(`/api/wisaa/forms/export-package?format=${fmt}`, { method: 'POST', data: { title: 'جزئي', questions: partialMix, teacherChoice: 'bogus_bypass_value' } });
      assert.equal(rInv.status, 400, `format=${fmt} invalid choice must fail 400, got ${rInv.status}`);
      assert.equal(rInv.body.error, 'invalid_teacher_choice');
    }
    // Invalid teacherChoice rejected 400 on standalone supplementary-paper.docx & JSON too
    const rSuppInv = await req('/api/wisaa/forms/supplementary-paper.docx', { method: 'POST', data: { title: 'ملحق', questions: partialMix, teacherChoice: 'hack_choice' } });
    assert.equal(rSuppInv.status, 400);
    assert.equal(rSuppInv.body.error, 'invalid_teacher_choice');
    const rJsonInv = await req('/api/wisaa/forms/export-package?format=json', { method: 'POST', data: { title: 'جزئي', questions: partialMix, teacherChoice: 'unknown_opt' } });
    assert.equal(rJsonInv.status, 400);
    assert.equal(rJsonInv.body.error, 'invalid_teacher_choice');

    // Converted-only (0 excluded, 1 numeric converted) also blocked on direct DOCX until acknowledged
    const rConvDocx = await req('/api/wisaa/forms/export-package?format=docx', { method: 'POST', data: { title: 'محول', questions: convertedOnly } });
    assert.equal(rConvDocx.status, 422);
    assert.equal(rConvDocx.body.error, 'teacher_choice_required');
    const rConvOk = await req('/api/wisaa/forms/export-package?format=docx', { method: 'POST', data: { title: 'محول', questions: convertedOnly, teacherChoice: 'converted_review_acknowledged' }, binary: true });
    assert.equal(rConvOk.status, 200);
    return { formatsBlocked: ['docx', 'zip', 'supplementary'] };
  });

  await runCheck('P1-FORMS-03', 'JSON Preview NEVER emits docxBase64 when approval required or preview flag set; preview flags NEVER bypass final DOCX/ZIP gate', async () => {
    const prev1 = await req('/api/wisaa/forms/export-package', { method: 'POST', data: { title: 'معاينة', questions: partialMix, format: 'json' } });
    assert.equal(prev1.status, 200);
    assert.equal(prev1.body.approvalRequired, true);
    assert.equal(prev1.body.approvalSatisfied, false);
    assert.equal('docxBase64' in prev1.body, false, 'JSON without approval MUST NOT include docxBase64');
    assert.ok(prev1.body.approvalHash && prev1.body.questionsVersion);

    // Explicit preview/dryRun/mode=preview NEVER emits docxBase64 even on clean exam OR with teacherChoice!
    for (const extra of [{ mode: 'preview' }, { preview: true }, { dryRun: true }, { format: 'preview' }]) {
      const rp = await req('/api/wisaa/forms/export-package', { method: 'POST', data: { title: 'معاينة', questions: partialMix, teacherChoice: 'proceed_partial_with_supplementary_paper', ...extra } });
      assert.equal(rp.status, 200);
      assert.equal('docxBase64' in rp.body, false, `Explicit preview ${JSON.stringify(extra)} MUST NEVER return docxBase64`);
    }

    // Preview flags MUST NEVER bypass final DOCX/ZIP/supplementary safety gate!
    for (const bypass of [
      '/api/wisaa/forms/export-package?format=docx&preview=1',
      '/api/wisaa/forms/export-package?format=zip&preview=1&mode=preview',
      '/api/wisaa/forms/export-package?format=supplementary&preview=1',
    ]) {
      const rb = await req(bypass, { method: 'POST', data: { title: 'محاولة تجاوز', questions: partialMix, preview: true, draftPreview: true, allowDraftPreview: true, mode: 'preview' } });
      assert.equal(rb.status, 422, `${bypass} must NOT bypass teacherChoice gate, got ${rb.status}`);
      assert.equal(rb.body.error, 'teacher_choice_required');
    }
    // Critical error gate also NOT bypassed by preview flag on final binary DOCX/ZIP OR saved-assessment supplementary-paper.docx!
    const rCritBypass = await req('/api/wisaa/forms/export-package?format=docx&preview=1', {
      method: 'POST',
      data: { title: 'معيب', subject: 'رياضيات', questions: [badMathQ], preview: true, allowDraftPreview: true },
    });
    assert.equal(rCritBypass.status, 422);
    assert.equal(rCritBypass.body.error, 'critical_question_errors');

    const badDraft = await req('/api/wisaa/assessments', {
      method: 'POST', session: T1,
      data: { title: 'مسودة معيبة للملحق', status: 'draft', formCount: 1, subject: 'رياضيات', questions: [badMathQ] },
    });
    assert.equal(badDraft.status, 201);
    const badId = badDraft.body.assessment.id;
    const suppNoPrev = await req(`/api/wisaa/assessments/${badId}/supplementary-paper.docx`, { session: T1 });
    assert.equal(suppNoPrev.status, 422);
    assert.equal(suppNoPrev.body.error, 'critical_question_errors');
    const suppWithPrev = await req(`/api/wisaa/assessments/${badId}/supplementary-paper.docx?preview=1`, { session: T1 });
    assert.equal(suppWithPrev.status, 200);
    assert.ok(suppWithPrev.contentType.includes('application/json'), 'GET supplementary-paper.docx?preview=1 must return JSON preview, NEVER downloadable DOCX');
    assert.equal(suppWithPrev.body.preview, true);
    assert.equal(suppWithPrev.body.downloadable, false);
    assert.equal(suppWithPrev.body.exportReady, false);
    assert.ok(Array.isArray(suppWithPrev.body.criticalErrors) && suppWithPrev.body.criticalErrors.length > 0);
    assert.equal('docxBase64' in suppWithPrev.body, false);
    return { previewBase64Leaked: false, previewBypassBlocked: true, savedSuppPreviewJsonOnly: true };
  });

  await runCheck('P1-FORMS-04', 'Deterministic approvalHash & questionsVersion binding succeeds on match and rejects 409 on ANY edit/point/exclusion drift', async () => {
    const p1 = await req('/api/wisaa/forms/export-package?mode=preview', { method: 'POST', data: { title: 'حزمة مربوطة', questions: partialMix } });
    assert.equal(p1.status, 200);
    const { approvalHash: h1, questionsVersion: v1 } = p1.body;
    assert.ok(h1 && v1);

    // Matching hash + valid choice succeeds for DOCX, ZIP (+supplementary), and supplementary!
    const okDocx = await req('/api/wisaa/forms/export-package?format=docx', {
      method: 'POST', binary: true,
      data: { title: 'حزمة مربوطة', questions: partialMix, teacherChoice: 'proceed_partial_acknowledge_loss', approvalHash: h1, questionsVersion: v1 },
    });
    assert.equal(okDocx.status, 200);
    const okZip = await req('/api/wisaa/forms/export-package?format=zip', {
      method: 'POST', binary: true,
      data: { title: 'حزمة مربوطة', questions: partialMix, teacherChoice: 'proceed_partial_with_supplementary_paper', approvalHash: h1, questionsVersion: v1 },
    });
    assert.equal(okZip.status, 200);
    const zEntries = await readZip(okZip.bytes);
    assert.ok(zEntries.has('wisaa-forms-quick-import.docx') && zEntries.has('supplementary-paper.docx') && zEntries.has('wisaa-forms-manifest.json'));

    // Mutate question points (2 -> 5) -> hash & version MUST change, stale approval MUST fail 409!
    const mutatedPts = partialMix.map(q => (q.id === 'c1' ? { ...q, points: 5 } : q));
    const p2 = await req('/api/wisaa/forms/export-package?mode=preview', { method: 'POST', data: { title: 'حزمة مربوطة', questions: mutatedPts } });
    assert.notEqual(p2.body.approvalHash, h1);
    assert.notEqual(p2.body.questionsVersion, v1);

    for (const fmt of ['docx', 'zip', 'supplementary', 'json']) {
      const stale = await req(`/api/wisaa/forms/export-package?format=${fmt}`, {
        method: 'POST',
        data: { title: 'حزمة مربوطة', questions: mutatedPts, teacherChoice: 'proceed_partial_with_supplementary_paper', approvalHash: h1, questionsVersion: v1 },
      });
      assert.equal(stale.status, 409, `format=${fmt} stale approvalHash must fail 409, got ${stale.status}`);
      assert.equal(stale.body.error, 'stale_forms_approval');
    }
    const staleSupp = await req('/api/wisaa/forms/supplementary-paper.docx', {
      method: 'POST',
      data: { title: 'ملحق', questions: mutatedPts, approvalHash: h1 },
    });
    assert.equal(staleSupp.status, 409);
    assert.equal(staleSupp.body.error, 'stale_forms_approval');

    // Also mutate exclusion impact (drop excluded item -> full/converted) -> stale hash fails 409
    const mutatedExcl = partialMix.filter(q => q.id !== 'm1');
    const staleExcl = await req('/api/wisaa/forms/export-package?format=docx', {
      method: 'POST',
      data: { title: 'حزمة مربوطة', questions: mutatedExcl, teacherChoice: 'converted_review_acknowledged', approvalHash: h1 },
    });
    assert.equal(staleExcl.status, 409);
    assert.equal(staleExcl.body.error, 'stale_forms_approval');

    // Round-2 QA regression: mutating MCQ answerKey OR excluded matching items (without bumping version) MUST invalidate approvalHash & fail 409!
    const mutatedKey = partialMix.map(q => (q.id === 'c2' ? { ...q, answerKey: 'opt_2' } : q));
    const staleKey = await req('/api/wisaa/forms/export-package?format=docx', {
      method: 'POST',
      data: { title: 'حزمة مربوطة', questions: mutatedKey, teacherChoice: 'proceed_partial_acknowledge_loss', approvalHash: h1 },
    });
    assert.equal(staleKey.status, 409, 'Mutating answerKey must invalidate approvalHash with 409');
    assert.equal(staleKey.body.error, 'stale_forms_approval');

    const mutatedExcludedItems = partialMix.map(q => (q.id === 'm1' ? { ...q, items: [{ id: 'i1', text: 'السنتيمتر' }, { id: 'i2', text: 'الكيلوجرام' }] } : q));
    const staleExclItems = await req('/api/wisaa/forms/export-package?format=docx', {
      method: 'POST',
      data: { title: 'حزمة مربوطة', questions: mutatedExcludedItems, teacherChoice: 'proceed_partial_with_supplementary_paper', approvalHash: h1 },
    });
    assert.equal(staleExclItems.status, 409, 'Mutating excluded matching items must invalidate approvalHash with 409');
    assert.equal(staleExclItems.body.error, 'stale_forms_approval');
    return { h1, h2: p2.body.approvalHash, staleRejected409: true, keyAndExcludedContentBound: true };
  });

  // =========================================================================
  // SECTION 2: PRIORITY 1 — includeKey:false & edition PROPAGATION + ISOLATION
  // =========================================================================
  await runCheck('P1-KEY-01', 'includeKey:false propagates end-to-end across generate, studio DOCX, Forms JSON/ZIP/DOCX/supp, variant-pack & share links', async () => {
    // 1. /api/wisaa/content/generate with includeKey: false (bank mode)
    const genNoKey = await req('/api/wisaa/content/generate', {
      method: 'POST',
      data: { sourceMode: 'bank', gradeId: 'p5', subjectId: 'science', semester: 1, edition: '1447', count: 5, types: ['mcq'], includeKey: false },
    });
    assert.equal(genNoKey.status, 200);
    assert.equal(genNoKey.body.includeKey, false);
    assert.equal(genNoKey.body.teacherKeyAttached, false);
    assert.equal(genNoKey.body.studentKeyVisible, false);
    assert.equal(genNoKey.body.questions.length, 5);
    for (const q of genNoKey.body.questions) {
      assert.equal(q.answerKey, undefined, 'includeKey:false generate must strip answerKey');
      assert.equal(q.correctIndex, undefined, 'includeKey:false generate must strip correctIndex');
      assert.equal(q.correctOptionId, undefined, 'includeKey:false generate must strip correctOptionId');
      assert.equal(q.explanation, undefined, 'includeKey:false generate must strip explanation');
    }

    // 2. /api/wisaa/studio/export.docx with includeKey: false blocks mode='key' (422) and strips keys/inPlaceKey from sheet
    const stuKeyBlocked = await req('/api/wisaa/studio/export.docx', {
      method: 'POST',
      data: { title: 'اختبار', mode: 'key', includeKey: false, questions: cleanMcqs },
    });
    assert.equal(stuKeyBlocked.status, 422);
    assert.equal(stuKeyBlocked.body.error, 'key_excluded_by_request');

    const stuSheet = await req('/api/wisaa/studio/export.docx', {
      method: 'POST', binary: true,
      data: { title: 'ورقة طالب', mode: 'sheet', includeKey: false, inPlaceKey: true, keyStyle: 'inplace', includeExplain: true, questions: cleanMcqs },
    });
    assert.equal(stuSheet.status, 200);
    const stuXml = await readDocxText(stuSheet.bytes);
    assert.ok(!stuXml.includes('للمعلّم فقط') && !stuXml.includes('الرياض عاصمة المملكة') && !stuXml.includes('١٢ + ٨ = ٢٠'), 'student DOCX with includeKey:false must NEVER leak key or explanation');

    // 3. Forms export with includeKey: false strips keys from JSON questionMap & ZIP manifest
    const formsNoKey = await req('/api/wisaa/forms/export-package?format=json', {
      method: 'POST',
      data: { title: 'Forms بلا مفتاح', questions: cleanMcqs, includeKey: false },
    });
    assert.equal(formsNoKey.status, 200);
    assert.equal(formsNoKey.body.includeKey, false);
    assert.equal(formsNoKey.body.manifest.containsAnswerKeys, false);
    for (const m of formsNoKey.body.questionMap) {
      assert.equal(m.answerKey, null);
      assert.equal(m.answerKeyText, null);
    }
    const formsZipNoKey = await req('/api/wisaa/forms/export-package?format=zip', {
      method: 'POST', binary: true,
      data: { title: 'Forms ZIP بلا مفتاح', questions: partialMix, includeKey: false, teacherChoice: 'proceed_partial_with_supplementary_paper' },
    });
    assert.equal(formsZipNoKey.status, 200);
    const fz = await readZip(formsZipNoKey.bytes);
    const fzMan = JSON.parse(new TextDecoder().decode(fz.get('wisaa-forms-manifest.json')));
    assert.equal(fzMan.includeKey, false);
    assert.equal(fzMan.containsAnswerKeys, false);
    assert.ok(fzMan.questionMap.every(e => e.answerKey === null && e.answerKeyText === null));
    const fzSuppXml = await readDocxText(fz.get('supplementary-paper.docx'));
    assert.ok(!fzSuppXml.includes('مفتاح الإجابة') && !fzSuppXml.includes('answerKey'));

    // 4. Saved assessment variant-pack with includeKey=0 excludes key file & keySummary, rejects part=key
    const asmRes = await req('/api/wisaa/assessments', {
      method: 'POST', session: T1,
      data: { title: 'اختبار بلا مفتاح', status: 'assigned', formCount: 1, includeKey: true, questions: cleanMcqs },
    });
    assert.equal(asmRes.status, 201);
    const asmId = asmRes.body.assessment.id;
    const shareCode = asmRes.body.assessment.shareCode;

    const vpMetaNoKey = await req(`/api/wisaa/assessments/${asmId}/variant-pack?part=meta&includeKey=0`, { session: T1 });
    assert.equal(vpMetaNoKey.status, 200);
    assert.equal(vpMetaNoKey.body.includeKey, false);
    assert.equal(vpMetaNoKey.body.teacherKeyExcluded, true);
    assert.deepEqual(vpMetaNoKey.body.keySummary, []);

    const vpKeyBlocked = await req(`/api/wisaa/assessments/${asmId}/variant-pack?part=key&includeKey=0`, { session: T1 });
    assert.equal(vpKeyBlocked.status, 422);
    assert.equal(vpKeyBlocked.body.error, 'key_excluded_by_request');

    const vpZipNoKey = await req(`/api/wisaa/assessments/${asmId}/variant-pack?part=zip&includeKey=0`, { session: T1, binary: true });
    assert.equal(vpZipNoKey.status, 200);
    const vpz = await readZip(vpZipNoKey.bytes);
    const vpzNames = [...vpz.keys()];
    assert.ok(!vpzNames.some(n => n.includes('teacher-key')), 'variant-pack ZIP with includeKey=0 must NOT contain teacher key DOCX');
    const vpzMan = JSON.parse(new TextDecoder().decode(vpz.get('variant-pairing-manifest.json')));
    assert.equal(vpzMan.includeKey, false);
    assert.equal(vpzMan.containsAnswerKeys, false);

    // 5. Student endpoints NEVER expose answer keys, teacher files, or private audio (even when teacher created assessment with includeKey:true!)
    const studentJoinPath = `/api/wisaa/assessments/join/${shareCode}`;
    assert.equal((await req(studentJoinPath)).status, 401, 'Assigned assessment requires its student credential');
    const studentStart = await req(studentJoinPath + '/start', {method: 'POST', data: {studentName: 'طالب فحص المفاتيح', studentRef: 'KEY-ISOLATION'}});
    assert.equal(studentStart.status, 200);
    const studentCookie = studentStart.headers.get('Set-Cookie')?.split(';')[0];
    assert.ok(studentCookie);
    const studentJoin = await req(studentJoinPath, {headers: {Cookie: studentCookie}});
    assert.equal(studentJoin.status, 200);
    const sJoinStr = JSON.stringify(studentJoin.body);
    assert.ok(!sJoinStr.includes('answerKey') && !sJoinStr.includes('correctOptionId') && !sJoinStr.includes('الرياض عاصمة المملكة'));
    const shareIdx = await req(`/api/wisaa/assessments/${asmId}/share-bundle-index`, { session: T1 });
    assert.equal(shareIdx.status, 200);
    assert.equal(shareIdx.body.containsAnswerKeys, false);
    assert.equal(shareIdx.body.containsPii, false);

    // Unauthenticated student cannot reach teacher files, rekey, or private listening script
    assert.equal((await req(`/api/wisaa/assessments/${asmId}/variant-pack?part=key`)).status, 401);
    assert.equal((await req(`/api/wisaa/assessments/${asmId}/submissions`)).status, 401);
    assert.equal((await req(`/api/wisaa/assessments/${asmId}/rekey/preview`, { method: 'POST', data: { questionId: 'c1', newAnswerKey: 'opt_2' } })).status, 401);
    assert.equal((await req('/api/wisaa/audio/teacher-script/exam-listen-09-water')).status, 401);
    const studClip = await req('/api/wisaa/audio/student-clip/exam-listen-09-water');
    assert.equal(studClip.status, 200);
    assert.equal(studClip.body.transcript, undefined);
    assert.equal(studClip.body.script, undefined);
    const teachScript = await req('/api/wisaa/audio/teacher-script/exam-listen-09-water', { session: T1 });
    assert.equal(teachScript.status, 200);
    return { channelsVerified: ['generate', 'studio.docx', 'forms.json', 'forms.zip', 'supplementary.docx', 'variant-pack', 'student.join', 'audio.teacher-script'] };
  });

  await runCheck('P1-EDITION-01', 'Explicit edition propagates through wisaa-api -> catalog-lib & current request overrides stale savedPreferences', async () => {
    // Saved preferences say edition='1447', subject='math', includeKey=true; current request overrides with edition='1448', subject='science', includeKey=false!
    const r1448 = await req('/api/wisaa/content/generate', {
      method: 'POST',
      data: {
        sourceMode: 'bank',
        gradeId: 'p5',
        subjectId: 'science',
        semester: 1,
        count: 10,
        types: ['mcq'],
        edition: '١٤٤٨ هـ',
        includeKey: false,
        savedPreferences: { edition: '1447', subjectId: 'math', includeKey: true },
      },
    });
    assert.equal(r1448.status, 200);
    assert.equal(r1448.body.edition, '1448');
    assert.equal(r1448.body.scope.edition, '1448');
    assert.equal(r1448.body.scope.subject, 'science', 'current subject must override savedPreferences.subjectId');
    assert.equal(r1448.body.includeKey, false, 'current includeKey:false must override savedPreferences.includeKey:true');
    assert.equal(r1448.body.matchedCount, 0, '1447-mapped models must NOT silently match explicit edition 1448');
    assert.ok(r1448.body.staleCandidatesCount > 0, '1447 models must be surfaced as staleCandidatesCount for edition 1448');
    assert.equal(r1448.body.semesterStatus, 'stale');

    // Arabic digits '١٤٤٧ هـ' normalize cleanly to '1447' and match proven 1447 models
    const r1447 = await req('/api/wisaa/content/generate', {
      method: 'POST',
      data: {
        sourceMode: 'bank',
        gradeId: 'p5',
        subjectId: 'science',
        semester: 1,
        count: 10,
        types: ['mcq'],
        edition: '١٤٤٧ هـ',
        includeKey: false,
        savedPreferences: { edition: '1448', includeKey: true },
      },
    });
    assert.equal(r1447.status, 200);
    assert.equal(r1447.body.edition, '1447');
    assert.equal(r1447.body.matchedCount, 10);
    assert.equal(r1447.body.includeKey, false);
    assert.ok(r1447.body.questions.every(q => q.answerKey === undefined));

    // Direct catalog-lib normalization check
    const direct1448 = collectCatalogBankResult({ gradeId: 'p5', subjectId: 'science', semester: 1, edition: '١٤٤٨', count: 10, types: ['mcq'] });
    assert.equal(direct1448.scope.edition, '1448');
    assert.equal(direct1448.matchedCount, 0);
    return { edition1448StaleCount: r1448.body.staleCandidatesCount, edition1447Matched: r1447.body.matchedCount };
  });

  // =========================================================================
  // SECTION 3: COMPARE-AR TASK 3 — POST-GRADING KEY CORRECTION (3 TRIALS)
  // =========================================================================
  await runCheck('COMPARE-TASK-3', 'Post-grading answer-key correction (30 attempts: 8 +2, 5 -2, 17 unchanged, net +6): Preview -> Cancel -> Approve+Audit -> Rollback (3 repeated trials + snapshot immutability)', async () => {
    const trials = [];
    for (let trial = 1; trial <= 3; trial++) {
      const tStart = Date.now();
      const qs20 = build20ArabicMcq(true); // q_3 has intentional wrong key q_3_o2; true key is q_3_o1
      const created = await req('/api/wisaa/assessments', {
        method: 'POST', session: T1,
        data: { title: `اختبار مهمة ٣ — تجربة ${trial}`, status: 'assigned', formCount: 1, blueprint: { shuffleOptions: false }, questions: qs20 },
      });
      assert.equal(created.status, 201, JSON.stringify(created.body));
      const asmId = created.body.assessment.id;
      const code = created.body.assessment.shareCode;

      // Submit 30 synthetic student attempts:
      // 0..7   (8 students): pick TRUE key q_3_o1 (initially 0 pts on q_3 -> +2 after rekey)
      // 8..12  (5 students): pick OLD wrong key q_3_o2 (initially 2 pts on q_3 -> -2 after rekey)
      // 13..29 (17 students): pick distractor q_3_o3 / q_3_o4 (initially 0 pts -> 0 change, UNTOUCHED)
      const submittedIds = { trueKey: [], oldWrongKey: [], unaffected: [] };
      const initialScores = new Map();
      for (let s = 0; s < 30; s++) {
        const answers = {};
        for (let qi = 0; qi < 20; qi++) {
          const q = qs20[qi];
          if (qi === 2) {
            answers[q.id] = s < 8 ? `${q.id}_o1` : (s < 13 ? `${q.id}_o2` : (s % 2 === 0 ? `${q.id}_o3` : `${q.id}_o4`));
          } else {
            // Deterministic varied answers on other 19 items
            answers[q.id] = ((s + qi) % 3 === 0) ? `${q.id}_o2` : `${q.id}_o1`;
          }
        }
        const sub = await submitWithStartedSession(`/api/wisaa/assessments/join/${code}/submit`, {
          method: 'POST',
          data: { studentName: `طالب تجريبي ${s + 1}`, studentRef: `T3-${trial}-${s + 1}`, answers },
        });
        assert.equal(sub.status, 201);
        const sid = sub.body.submissionId;
        initialScores.set(sid, sub.body.finalEarned);
        if (s < 8) submittedIds.trueKey.push(sid);
        else if (s < 13) submittedIds.oldWrongKey.push(sid);
        else submittedIds.unaffected.push(sid);
      }

      // Snapshot raw DB rows BEFORE preview/cancel/approve
      const snapshotDb = async () => {
        const { results } = await db.prepare('SELECT id, earned, answers_json FROM wisaa_assessment_submissions WHERE assessment_id=? ORDER BY id ASC').bind(asmId).all();
        return new Map(results.map(r => [r.id, { earned: Number(r.earned), answersJson: r.answers_json }]));
      };
      const beforeSnap = await snapshotDb();
      assert.equal(beforeSnap.size, 30);

      // Step 1: Preview impact (ZERO DB writes!)
      const prev = await req(`/api/wisaa/assessments/${asmId}/rekey/preview`, {
        method: 'POST', session: T1,
        data: { questionId: 'q_3', newAnswerKey: 'q_3_o1', policy: 'regrade_all' },
      });
      assert.equal(prev.status, 200, JSON.stringify(prev.body));
      assert.equal(prev.body.preview, true);
      assert.equal(prev.body.committed, false);
      assert.equal(prev.body.totalSubmissions, 30);
      assert.equal(prev.body.affectedCount, 13);
      assert.equal(prev.body.increasedCount, 8);
      assert.equal(prev.body.decreasedCount, 5);
      assert.equal(prev.body.unaffectedCount, 17);
      assert.equal(prev.body.totalIncrease, 16);
      assert.equal(prev.body.totalDecrease, -10);
      assert.equal(prev.body.netDelta, 6);
      assert.ok(prev.body.previewHash?.startsWith('rk_'));
      assert.ok(prev.body.affectedSubmissions.filter(x => x.delta === 2).length === 8);
      assert.ok(prev.body.affectedSubmissions.filter(x => x.delta === -2).length === 5);

      // Step 2: Cancel (no commit) -> verify ALL 30 DB rows & assessment version are 100% untouched!
      const afterCancelSnap = await snapshotDb();
      assert.equal(afterCancelSnap.size, 30);
      for (const [id, rowBefore] of beforeSnap.entries()) {
        assert.equal(afterCancelSnap.get(id).earned, rowBefore.earned);
        assert.equal(afterCancelSnap.get(id).answersJson, rowBefore.answersJson);
      }
      const asmAfterCancel = await db.prepare('SELECT version FROM wisaa_saved_assessments WHERE id=?').bind(asmId).first();
      assert.equal(Number(asmAfterCancel.version), 1, 'Cancel must leave assessment version untouched');

      // Step 3: Stale previewHash rejected 409; Peer teacher T2 blocked 404
      const staleHashRes = await req(`/api/wisaa/assessments/${asmId}/rekey`, {
        method: 'POST', session: T1,
        data: { questionId: 'q_3', newAnswerKey: 'q_3_o1', reason: 'تصحيح مفتاح اللجنة', previewHash: 'rk_stale000000000000000000' },
      });
      assert.equal(staleHashRes.status, 409);
      assert.equal(staleHashRes.body.error, 'stale_rekey_preview');
      const crossTeacher = await req(`/api/wisaa/assessments/${asmId}/rekey`, {
        method: 'POST', session: T2,
        data: { questionId: 'q_3', newAnswerKey: 'q_3_o1', reason: 'محاولة غير مصرح بها' },
      });
      assert.equal(crossTeacher.status, 404);

      // Step 4: Approve & Commit with matching previewHash
      const commit = await req(`/api/wisaa/assessments/${asmId}/rekey`, {
        method: 'POST', session: T1,
        data: { questionId: 'q_3', newAnswerKey: 'q_3_o1', policy: 'regrade_all', reason: 'تصحيح مفتاح السؤال الثالث بعد مراجعة اللجنة', previewHash: prev.body.previewHash },
      });
      assert.equal(commit.status, 200, JSON.stringify(commit.body));
      assert.equal(commit.body.committed, true);
      assert.equal(commit.body.rollbackSupported, true);
      assert.ok(commit.body.rekeyId?.startsWith('rky_'));
      assert.equal(commit.body.affectedCount, 13);
      assert.equal(commit.body.increasedCount, 8);
      assert.equal(commit.body.decreasedCount, 5);
      assert.equal(commit.body.unaffectedCount, 17);
      assert.equal(commit.body.netDelta, 6);
      assert.equal(commit.body.auditLogEntry.actorId, T1.id);
      assert.ok(commit.body.auditLogEntry.timestamp);

      const afterCommitSnap = await snapshotDb();
      assert.equal(afterCommitSnap.size, 30, 'Commit must NOT duplicate any attempts');
      for (const sid of submittedIds.trueKey) {
        assert.equal(afterCommitSnap.get(sid).earned, round2(beforeSnap.get(sid).earned + 2), '8 true-key attempts must rise by +2');
      }
      for (const sid of submittedIds.oldWrongKey) {
        assert.equal(afterCommitSnap.get(sid).earned, round2(beforeSnap.get(sid).earned - 2), '5 old-key attempts must drop by -2');
      }
      for (const sid of submittedIds.unaffected) {
        assert.equal(afterCommitSnap.get(sid).earned, beforeSnap.get(sid).earned, '17 unaffected scores must remain unchanged');
        assert.equal(afterCommitSnap.get(sid).answersJson, beforeSnap.get(sid).answersJson, '17 unaffected answers_json must NOT be touched');
      }

      // Step 5: Rollback restores exact prior scores & key without duplicates or touching the 17 unaffected!
      const rb = await req(`/api/wisaa/assessments/${asmId}/rekey/rollback`, {
        method: 'POST', session: T1,
        data: { rekeyId: commit.body.rekeyId, reason: 'استرجاع تجريبي بعد التحقق' },
      });
      assert.equal(rb.status, 200, JSON.stringify(rb.body));
      assert.equal(rb.body.rolledBack, true);
      assert.equal(rb.body.restoredCount, 13);
      assert.equal(rb.body.unaffectedCount, 17);
      assert.equal(rb.body.restoredKey, 'q_3_o2');

      const afterRbSnap = await snapshotDb();
      assert.equal(afterRbSnap.size, 30, 'Rollback must NOT duplicate attempts');
      for (const [sid, orig] of beforeSnap.entries()) {
        assert.equal(afterRbSnap.get(sid).earned, orig.earned, `Rollback must restore exact original score for ${sid}`);
      }
      for (const sid of submittedIds.unaffected) {
        assert.equal(afterRbSnap.get(sid).answersJson, beforeSnap.get(sid).answersJson, 'Rollback must NOT touch the 17 unaffected rows');
      }

      // Double-rollback blocked 409; immutable audit history keeps both rekey & rollback entries
      const dupRb = await req(`/api/wisaa/assessments/${asmId}/rekey/rollback`, {
        method: 'POST', session: T1,
        data: { rekeyId: commit.body.rekeyId },
      });
      assert.equal(dupRb.status, 409);
      assert.equal(dupRb.body.error, 'rekey_already_rolled_back');

      const hist = await req(`/api/wisaa/assessments/${asmId}/rekey/history`, { session: T1 });
      assert.equal(hist.status, 200);
      assert.equal(hist.body.auditLogs.length, 2);
      assert.deepEqual(hist.body.auditLogs.map(a => a.kind), ['assessment_rekey_audit', 'assessment_rekey_rollback']);

      trials.push({ trial, ms: Date.now() - tStart, affectedCount: 13, increasedCount: 8, decreasedCount: 5, unaffectedCount: 17, netDelta: 6, rollbackRestored: 13 });
    }

    // Also verify reconcileQuestionAfterEdit + frozen attempt snapshot immutability + pure summarizeRekeyImpact
    const pureSummary = summarizeRekeyImpact(30, [...Array(8).fill({ delta: 2 }), ...Array(5).fill({ delta: -2 })]);
    assert.deepEqual(pureSummary, { totalSubmissions: 30, affectedCount: 13, unaffectedCount: 17, increasedCount: 8, decreasedCount: 5, unchangedScoreCount: 0, totalIncrease: 16, totalDecrease: -10, netDelta: 6 });

    const qs = build20ArabicMcq(false);
    const frozenSnap = freezeExamSnapshotForAttempt({ id: 'exam_t3', version: '1.0', questions: qs }, 'att_1');
    const editedQ3 = reconcileQuestionAfterEdit(qs[2], { options: [...qs[2].options].reverse() });
    assert.equal(editedQ3.correctOptionId, qs[2].correctOptionId);
    assert.equal(editedQ3.options[editedQ3.correctIndex].id, qs[2].correctOptionId);
    assert.equal(frozenSnap.questions[2].options[0].id, qs[2].options[0].id, 'frozen student attempt snapshot must remain immutable');
    assert.throws(() => { frozenSnap.questions[2].stem = 'mutated'; }, TypeError);

    // Round-2 QA regression: LIFO rollback per questionId blocks out-of-order rollback (prevents silent dual-credit corruption!)
    const lifoAsm = await req('/api/wisaa/assessments', {
      method: 'POST', session: T1,
      data: { title: 'فحص ترتيب الاسترجاع LIFO', status: 'assigned', formCount: 1, blueprint: { shuffleOptions: false }, questions: [cleanMcqs[0]] },
    });
    assert.equal(lifoAsm.status, 201);
    const lId = lifoAsm.body.assessment.id, lCode = lifoAsm.body.assessment.shareCode;
    const s1 = (await submitWithStartedSession(`/api/wisaa/assessments/join/${lCode}/submit`, { method: 'POST', data: { studentName: 'طالب ١', studentRef: 'L1', answers: { c1: 'opt_1' } } })).body.submissionId;
    const s2 = (await submitWithStartedSession(`/api/wisaa/assessments/join/${lCode}/submit`, { method: 'POST', data: { studentName: 'طالب ٢', studentRef: 'L2', answers: { c1: 'opt_2' } } })).body.submissionId;
    const s3 = (await submitWithStartedSession(`/api/wisaa/assessments/join/${lCode}/submit`, { method: 'POST', data: { studentName: 'طالب ٣', studentRef: 'L3', answers: { c1: 'opt_3' } } })).body.submissionId;
    const rk1 = (await req(`/api/wisaa/assessments/${lId}/rekey`, { method: 'POST', session: T1, data: { questionId: 'c1', newAnswerKey: 'opt_2', reason: 'تعديل أول للمفتاح' } })).body.rekeyId;
    const rk2 = (await req(`/api/wisaa/assessments/${lId}/rekey`, { method: 'POST', session: T1, data: { questionId: 'c1', newAnswerKey: 'opt_3', reason: 'تعديل ثان للمفتاح' } })).body.rekeyId;
    const outOfOrder = await req(`/api/wisaa/assessments/${lId}/rekey/rollback`, { method: 'POST', session: T1, data: { rekeyId: rk1, reason: 'محاولة استرجاع خارج الترتيب' } });
    assert.equal(outOfOrder.status, 409, 'Out-of-order rollback MUST be blocked with 409');
    assert.equal(outOfOrder.body.error, 'rekey_superseded_rollback_blocked');
    assert.equal(outOfOrder.body.latestRekeyId, rk2);
    // Strict LIFO unwind: rollback rk2 first, then rk1 -> exact original scores {s1:2, s2:0, s3:0}
    const rb2 = await req(`/api/wisaa/assessments/${lId}/rekey/rollback`, { method: 'POST', session: T1, data: { rekeyId: rk2, reason: 'استرجاع الأحدث أولًا' } });
    assert.equal(rb2.status, 200);
    const rb1 = await req(`/api/wisaa/assessments/${lId}/rekey/rollback`, { method: 'POST', session: T1, data: { rekeyId: rk1, reason: 'استرجاع الأول بعد الأحدث' } });
    assert.equal(rb1.status, 200);
    const lifoSubs = await db.prepare('SELECT id, earned FROM wisaa_assessment_submissions WHERE assessment_id=?').bind(lId).all();
    const scoreById = Object.fromEntries(lifoSubs.results.map(r => [r.id, Number(r.earned)]));
    assert.deepEqual(scoreById, { [s1]: 2, [s2]: 0, [s3]: 0 }, 'LIFO unwind must restore exact original scores with zero dual-credit corruption');

    trialMetrics.task3_rekey_rollback = { trials, medianMs: median(trials.map(t => t.ms)), failures: 0, accuracyPct: 100, lifoRollbackVerified: true };
    return trialMetrics.task3_rekey_rollback;
  });

  // =========================================================================
  // SECTION 4: COMPARE-AR TASK 2 (OMR AMBIGUITY) & TASK 4 (REPORTS INTEGRITY)
  // =========================================================================
  await runCheck('COMPARE-TASK-2', 'Shuffled A/B variants (30 responses) + OMR PNG ambiguity queue (double-bubble, partial erasure, faint mark -> needsReview, 0 silent wrong grades, 0 false positives on 30 clean sheets) x3 trials', async () => {
    const trials = [];
    const qs20 = build20ArabicMcq(false);
    const formA = shuffleExamFormDeterministic({ formCode: 'A', questions: qs20 }, { formCode: 'A', examId: 't2', seed: 101 });
    const formB = shuffleExamFormDeterministic({ formCode: 'B', questions: qs20 }, { formCode: 'B', examId: 't2', seed: 101 });
    assert.notEqual(formA.questions.map(q => q.id).join(), formB.questions.map(q => q.id).join());

    const letters = ['أ', 'ب', 'ج', 'د'];
    const buildOmrKey = (form, formId) => ({
      formId,
      answerKey: form.questions.map((q, idx) => ({
        slot: idx + 1,
        bubbleSlot: idx + 1,
        questionId: q.id,
        points: 2,
        correctOptionId: q.correctOptionId,
        correctSlotLetter: letters[q.correctIndex],
      })),
    });
    const keyA = buildOmrKey(formA, 'FORM-A-V7F');
    const keyB = buildOmrKey(formB, 'FORM-B-V7F');

    for (let trial = 1; trial <= 3; trial++) {
      const tStart = Date.now();
      let cleanExact = 0, falseFlaggedClean = 0, silentWrong = 0;

      // 30 synthetic responses (15 Form A + 15 Form B) verified both via stable optionId & OMR strip
      for (let s = 0; s < 30; s++) {
        const isA = s % 2 === 0;
        const form = isA ? formA : formB;
        const key = isA ? keyA : keyB;
        let expected = 0, earnedOpt = 0;
        const answers = {};
        form.questions.forEach((q, qi) => {
          const wantRight = ((s * 3 + qi) % 4) !== 0;
          const pickedIdx = wantRight ? q.correctIndex : ((q.correctIndex + 1) % 4);
          answers[qi + 1] = letters[pickedIdx];
          const g = gradeByStableOptionId(q, q.options[pickedIdx].id);
          earnedOpt += g.earnedPoints;
          if (wantRight) expected += 2;
        });
        assert.equal(earnedOpt, expected);
        // Full PNG render + decode + read + grade for first 6 sheets (3 A + 3 B) + strip check for all 30
        if (s < 6) {
          const png = renderSyntheticOmrPng({ questionCount: 20, formCode: isA ? 'أ' : 'ب', studentNumber: String(200000 + trial * 100 + s), answers });
          const res = await req('/api/wisaa/omr/read', {
            method: 'POST',
            data: { pngBase64: png.toString('base64'), questionCount: 20, formIdByCode: { 'أ': 'FORM-A-V7F', 'ب': 'FORM-B-V7F' }, answerKey: key },
          });
          assert.equal(res.status, 200);
          assert.equal(res.body.graded.status, 'ready_for_approval');
          assert.equal(res.body.graded.needsReview.length, 0, 'Clean PNG sheet must NOT be falsely flagged');
          assert.equal(res.body.graded.totalEarned, expected);
          cleanExact++;
        } else {
          const cleanStrip = {
            formId: key.formId,
            studentId: `S-${s}`,
            marks: Object.entries(answers).map(([slot, ltr]) => ({ slot: Number(slot), selected: [ltr], confidence: 0.96, status: 'filled' })),
          };
          const gr = processOmrStrip(cleanStrip, key);
          if (gr.needsReview.length > 0) falseFlaggedClean++;
          if (gr.totalEarned !== expected) silentWrong++;
          else cleanExact++;
        }
      }
      assert.equal(cleanExact, 30);
      assert.equal(falseFlaggedClean, 0);
      assert.equal(silentWrong, 0);

      // 3 intentional ambiguous PNG sheets: double-bubble, partial erasure, faint mark -> ALL flagged to needsReview (0 silent wrong grades!)
      const baseAns = Object.fromEntries(formA.questions.map((q, qi) => [qi + 1, letters[q.correctIndex]]));
      const ambigCases = [
        { name: 'double_bubble', anomalies: { 4: { kind: 'double', a: 'أ', b: 'ج' } }, expectIssue: 'multiple_marks' },
        { name: 'partial_erasure', anomalies: { 7: { kind: 'partial_erasure', main: 'ب', erased: 'د' } }, expectIssue: 'low_confidence', expectDetail: 'partial_erasure' },
        { name: 'faint_mark', anomalies: { 11: { kind: 'faint', letter: 'أ' } }, expectIssue: 'low_confidence', expectDetail: 'faint_mark' },
      ];
      let flaggedAmbig = 0;
      for (let ai = 0; ai < ambigCases.length; ai++) {
        const ac = ambigCases[ai];
        const png = renderSyntheticOmrPng({ questionCount: 20, formCode: 'أ', studentNumber: String(300000 + trial * 10 + ai), answers: baseAns, anomalies: ac.anomalies });
        const img = await decodePng(png);
        const read = readOmrSheet(img, { questionCount: 20 });
        assert.equal(read.ok, true, `${ac.name} PNG must decode & locate fiducials`);
        const strip = toStripInput(read, { formIdByCode: { 'أ': 'FORM-A-V7F' } });
        const gr = processOmrStrip(strip, keyA);
        assert.equal(gr.status, 'pending_teacher_review', `${ac.name} must route to pending_teacher_review`);
        assert.equal(gr.totalEarned, null, `${ac.name} must NOT receive silent numeric grade`);
        assert.ok(gr.needsReview.some(n => n.issue === ac.expectIssue && (!ac.expectDetail || n.detail === ac.expectDetail)), `${ac.name} missing expected review entry: ${JSON.stringify(gr.needsReview)}`);
        flaggedAmbig++;
      }
      assert.equal(flaggedAmbig, 3);
      trials.push({ trial, ms: Date.now() - tStart, cleanExact, falseFlaggedClean, flaggedAmbig, silentWrong });
    }
    trialMetrics.task2_omr_shuffle = { trials, medianMs: median(trials.map(t => t.ms)), failures: 0, falseFlaggedClean: 0, silentWrong: 0, ambigFlagged: '3/3' };
    return trialMetrics.task2_omr_shuffle;
  });

  await runCheck('COMPARE-TASK-4', 'Reports integrity (30 students: 28 submitted incl. genuine 0, 2 absent + duplicate imports blocked -> denom=28, strict missed-skill remediation, traceable aggregates, Arabic DOCX & mobile RTL print) x3 trials', async () => {
    const trials = [];
    for (let trial = 1; trial <= 3; trial++) {
      const tStart = Date.now();
      const qs10 = build20ArabicMcq(false).slice(0, 10); // 10 questions x 2 pts = 20 pts, 5 distinct skills
      const created = await req('/api/wisaa/assessments', {
        method: 'POST', session: T1,
        data: { title: `اختبار مهمة ٤ — تجربة ${trial}`, status: 'assigned', formCount: 1, blueprint: { shuffleOptions: false }, questions: qs10 },
      });
      assert.equal(created.status, 201);
      const asmId = created.body.assessment.id;
      const code = created.body.assessment.shareCode;

      // 28 submitted students:
      // - Student 1: GENUINE 0 score (all 10 answers wrong!)
      // - Students 2..9 (8 students): miss ONLY skills 'الكسور البسيطة' (q_4, q_9) & 'المحيط والمساحة' (q_5, q_10) -> score 12/20 (60%) or 10/20 (50%)
      // - Students 10..28 (19 students): perfect 20/20 (never miss any skill!)
      // Thus ONLY skills actually missed by support/average students are strictly tracked; skill 'جمع الأعداد' is only missed by student 1!
      const expectedScores = [];
      for (let s = 0; s < 28; s++) {
        const answers = {};
        let exp = 0;
        qs10.forEach((q, qi) => {
          let right;
          if (s === 0) right = false; // genuine 0/20
          else if (s <= 8) right = !(qi === 3 || qi === 4 || qi === 8 || qi === 9 || (s <= 4 && qi === 2)); // misses 4-5 items
          else right = true; // 20/20
          answers[q.id] = right ? `${q.id}_o1` : `${q.id}_o2`;
          if (right) exp += 2;
        });
        expectedScores.push(exp);
        const sub = await submitWithStartedSession(`/api/wisaa/assessments/join/${code}/submit`, {
          method: 'POST',
          data: { studentName: `طالب كشف ${s + 1}`, studentRef: `T4-${trial}-${s + 1}`, answers },
        });
        assert.equal(sub.status, 201);
        assert.equal(sub.body.finalEarned, exp);
      }

      // 2 absent students recorded explicitly
      for (let a = 29; a <= 30; a++) {
        const abs = await req(`/api/wisaa/assessments/${asmId}/paper-submission`, {
          method: 'POST', session: T1,
          data: { studentName: `طالب غائب ${a}`, studentRef: `T4-${trial}-${a}`, attendanceStatus: 'absent', note: 'غائب بعذر' },
        });
        assert.equal(abs.status, 201);
      }

      // Duplicate import attempts MUST be blocked idempotently across ALL channels (row count stays 30!)
      // 1) Duplicate roster/absent entry
      const dupAbsent = await req(`/api/wisaa/assessments/${asmId}/paper-submission`, {
        method: 'POST', session: T1,
        data: { studentName: 'طالب غائب 29', studentRef: `T4-${trial}-29`, attendanceStatus: 'absent' },
      });
      assert.equal(dupAbsent.status, 201);
      assert.equal(dupAbsent.body.idempotentDuplicate, true);

      // 2) Duplicate online clientSubmissionId double-submit replay
      const dupClientId = `csub_t4_${trial}_dup0001`;
      const extAsmRes = await req('/api/wisaa/assessments', {
        method: 'POST', session: T1,
        data: { title: `اختبار استيراد خارجي مكرر ${trial}`, status: 'assigned', formCount: 1, questions: qs10.slice(0, 2) },
      });
      assert.equal(extAsmRes.status, 201);
      const extAsmId = extAsmRes.body.assessment.id;
      const extRowPayload = {
        channel: 'forms',
        externalFormId: `ext-f-${trial}`,
        rows: [{ responseId: `resp_${trial}_01`, studentId: `EXT-${trial}-1`, studentName: 'طالب خارجي ١', score: 4, maxPoints: 4, sourceUpdatedAt: Date.now() }],
      };
      const ext1 = await req(`/api/wisaa/assessments/${extAsmId}/external-results`, { method: 'POST', session: T1, data: extRowPayload });
      assert.equal(ext1.status, 200);
      assert.equal(ext1.body.counts.inserted, 1);
      const ext2 = await req(`/api/wisaa/assessments/${extAsmId}/external-results`, { method: 'POST', session: T1, data: extRowPayload });
      assert.equal(ext2.status, 200);
      assert.equal(ext2.body.counts.inserted, 0);
      assert.equal(ext2.body.counts.noop, 1, 'Duplicate external-results replay must be noop_identical_replay');
      assert.equal(ext2.body.results[0].status, 'noop_identical_replay');

      // 3) Duplicate Noor XLSX import
      const noorXlsx = buildMinimalNoorXlsx([
        ['اسم الطالب', 'الدرجة'],
        ['طالب كشف 1', 0],
        ['طالب غائب 29', 'غائب'],
      ]);
      const noor1 = await req('/api/wisaa/import/noor', { method: 'POST', session: T1, data: { fileBase64: noorXlsx.toString('base64'), maxScore: 20, persist: true } });
      assert.equal(noor1.status, 200);
      const noor2 = await req('/api/wisaa/import/noor', { method: 'POST', session: T1, data: { fileBase64: noorXlsx.toString('base64'), maxScore: 20, persist: true } });
      assert.equal(noor2.status, 200);
      assert.equal(noor2.body.persisted.reimport, true, 'Duplicate Noor workbook import must be idempotent');
      // Connect the owned persisted import using its returned source version;
      // caller-supplied cohort rows must never replace the saved snapshot.
      assert.equal(noor1.body.interventionPayload.sourceType, 'noor_import');
      assert.ok(noor1.body.interventionPayload.expectedSourceVersion);
      const noorBundleInput = {...noor1.body.interventionPayload, operationId: `document-audit-noor-${trial}`, title: `حزمة مصدر نور محفوظ — ${trial}`};
      const noorBundle = await req('/api/wisaa/analytics/connect-intervention', {method:'POST', session:T1, data:noorBundleInput});
      assert.equal(noorBundle.status, 201, JSON.stringify(noorBundle.body));
      const noorReplay = await req('/api/wisaa/analytics/connect-intervention', {method:'POST', session:T1, data:noorBundleInput});
      assert.equal(noorReplay.status, 201, JSON.stringify(noorReplay.body));
      assert.equal(noorReplay.body.plan.id, noorBundle.body.plan.id, 'The same saved import operation must reuse its plan');
      assert.equal(noorReplay.body.report.id, noorBundle.body.report.id, 'The same saved import operation must reuse its report');

      // Query submissions & verify denominators + traceability!
      const subs = await req(`/api/wisaa/assessments/${asmId}/submissions`, { session: T1 });
      assert.equal(subs.status, 200);
      assert.equal(subs.body.totalCount, 30);
      assert.equal(subs.body.gradedSubmissionsCount, 28);
      assert.equal(subs.body.absentCount, 2);
      assert.equal(subs.body.cohortSummary.counts.enrolled, 30);
      assert.equal(subs.body.cohortSummary.counts.graded, 28);
      assert.equal(subs.body.cohortSummary.counts.absent, 2);
      assert.equal(subs.body.cohortSummary.contract.denominator, 28, 'Denominator MUST be 28 (NEVER 30!)');

      const handSum = expectedScores.reduce((a, b) => a + b, 0);
      const handMean = round2(handSum / 28);
      assert.equal(subs.body.cohortSummary.stats.totalEarned, handSum);
      assert.equal(subs.body.cohortSummary.stats.mean, handMean);
      assert.equal(subs.body.cohortSummary.stats.min, 0, 'Genuine 0 score student MUST be in graded stats');
      assert.equal(subs.body.cohortSummary.stats.max, 20);
      // Verify absent students are NOT scored 0 and NOT in supportStudents
      assert.ok(subs.body.nonGradedStudents.length === 2 && subs.body.nonGradedStudents.every(s => s.status === 'absent'));
      assert.ok(!subs.body.supportStudents.some(s => s.name.includes('غائب')), 'Absent students must NOT be in supportStudents');
      assert.ok(subs.body.supportStudents.some(s => s.name === 'طالب كشف 1' && s.score === 0), 'Genuine 0 student must be in supportStudents');

      // Every aggregate traceable to underlying item answers
      const itemEarnedSum = subs.body.submissions
        .filter(s => s.attendanceStatus === 'graded')
        .reduce((acc, s) => acc + s.items.reduce((a, it) => a + Number(it.earnedPoints || 0), 0), 0);
      assert.equal(round2(itemEarnedSum), handSum, 'Sum of all underlying item scores must equal cohort totalEarned');
      assert.ok(subs.body.itemAnalysis.allowed === true && subs.body.itemAnalysis.itemStats.length === 10);

      // Generate connected intervention plan & report -> remediation maps strictly to missed skills
      const actualMissedSkills = new Set(subs.body.missedSkillsSummary.map(s => s.skillId));
      const iv = await req('/api/wisaa/analytics/connect-intervention', {
        method: 'POST', session: T1,
        data: { ...subs.body.interventionPayload, expectedSourceVersion: subs.body.interventionPayload.sourceVersion, operationId: `document-audit-assessment-${trial}`, title: `تقرير مهمة ٤ تجربة ${trial}` },
      });
      assert.equal(iv.status, 201, JSON.stringify(iv.body));
      const planSkills = iv.body.plan.payload.baseline.prioritizedSkills.map(s => s.skill);
      assert.ok(planSkills.length > 0);
      for (const sk of planSkills) {
        assert.ok(actualMissedSkills.has(sk), `Remediation skill "${sk}" must map strictly to actually missed skills`);
      }

      // Verify printed Arabic report DOCX & mobile RTL HTML print view
      const repId = iv.body.report.id;
      const repDocx = await req(`/api/wisaa/reports/${repId}/export.docx`, { session: T1, binary: true });
      assert.equal(repDocx.status, 200);
      const repXml = await readDocxText(repDocx.bytes);
      assert.ok(repXml.includes('28') && repXml.includes('الغائبون (دون احتساب صفر): 2'), 'Report DOCX must show graded=28 and absent=2');
      assert.ok(!repXml.includes('وزارة التعليم'), 'Report DOCX must NEVER include hardcoded وزارة التعليم');

      const repPrint = await req(`/api/wisaa/reports/${repId}/print`, { session: T1 });
      assert.equal(repPrint.status, 200);
      assert.ok(repPrint.body.includes('lang="ar" dir="rtl"'), 'Print HTML must be Arabic RTL');
      assert.ok(repPrint.body.includes('name="viewport" content="width=device-width, initial-scale=1"'), 'Print HTML must be mobile responsive');
      assert.ok(!repPrint.body.includes('وزارة التعليم'));

      trials.push({ trial, ms: Date.now() - tStart, enrolled: 30, denominator: 28, absent: 2, minScore: 0, mean: handMean, missedSkillsCount: planSkills.length });
    }
    trialMetrics.task4_reports = { trials, medianMs: median(trials.map(t => t.ms)), failures: 0, denominatorExact: 28, absentExcludedFromZero: true, duplicateBlocked: true, rtlMobilePass: true };
    return trialMetrics.task4_reports;
  });

  const passed = checks.filter(c => c.passed).length;
  const failed = checks.length - passed;
  const summary = {
    suite: 'check-wisaa-export-grading-v7-final',
    timestamp: new Date().toISOString(),
    nodeVersion: process.version,
    passed,
    failed,
    total: checks.length,
    trialMetrics,
    checks,
  };
  if (outPath) {
    await fs.mkdir(path.dirname(outPath), { recursive: true });
    await fs.writeFile(outPath, JSON.stringify(summary, null, 2), 'utf8');
  }
  console.log(`\n=== WISAA EXPORT & GRADING V7-FINAL SUMMARY: ${passed}/${checks.length} PASS (failed=${failed}) ===`);
  if (failed > 0) process.exitCode = 1;
} finally {
  await mf.dispose();
  await fs.rm(persistDir, { recursive: true, force: true }).catch(() => {});
}

// =========================================================================
// SECTION 6: ISOLATED LOCAL LOAD & RESILIENCE REHEARSAL (--load-rehearsal)
// =========================================================================
async function executeLocalLoadRehearsal(port, savePath) {
  const srvOrigin = `http://127.0.0.1:${port}`;
  console.log(`\n=== SECTION 6: ISOLATED LOCAL LOAD & RESILIENCE REHEARSAL (${srvOrigin}) ===`);
  let gitSha = 'unknown';
  try { gitSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(); } catch {}

  const child = spawn(process.execPath, [
    path.join(root, 'scripts/dev-public81-draft.mjs'),
    '--no-build', '--host', '127.0.0.1', '--port', String(port), '--teacher-qa', '--plan-qa',
  ], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });

  let readyUrl = '';
  let stderrBuf = '';
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`dev-public81-draft did not become ready within 25s. stderr=${stderrBuf}`)), 25000);
      let stdoutBuf = '';
      child.stdout.on('data', d => {
        stdoutBuf += d.toString('utf8');
        for (const line of stdoutBuf.split(/\r?\n/)) {
          if (line.includes('"ready":true') || line.includes(`127.0.0.1:${port}`)) {
            readyUrl = srvOrigin;
            clearTimeout(timer);
            resolve();
            return;
          }
        }
      });
      child.stderr.on('data', d => { stderrBuf += d.toString('utf8').slice(-2000); });
      child.once('exit', code => { clearTimeout(timer); reject(new Error(`dev-public81-draft exited early (${code}). stderr=${stderrBuf}`)); });
    });

    const tRehearsalStart = Date.now();
    // Authenticate synthetic local QA teacher (teacher-a -> tier 'teacher', maxCertBatch=200)
    const qaHtml = await fetch(`${srvOrigin}/qa-teacher.html`).then(r => r.text());
    const nonce = /name="nonce" value="([a-f0-9]{64})"/.exec(qaHtml)?.[1];
    assert.ok(nonce, 'Local QA nonce missing from /qa-teacher.html');
    const loginRes = await fetch(`${srvOrigin}/__local_teacher_qa/session`, {
      method: 'POST', redirect: 'manual',
      headers: { Origin: srvOrigin, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `action=teacher-a&nonce=${encodeURIComponent(nonce)}`,
    });
    assert.equal(loginRes.status, 303);
    const setCookies = loginRes.headers.getSetCookie ? loginRes.headers.getSetCookie() : [loginRes.headers.get('set-cookie') || ''];
    const teacherCookie = setCookies.map(c => c.split(';')[0]).filter(c => c.startsWith('nafs_local_qa_teacher=')).join('; ');
    assert.ok(teacherCookie, 'Local QA teacher cookie missing');
    const meJson = await fetch(`${srvOrigin}/api/classroom/me`, { headers: { Cookie: teacherCookie, Origin: srvOrigin } }).then(r => r.json());
    const csrf = meJson.csrf;
    assert.ok(csrf, 'Teacher CSRF token missing from /api/classroom/me');

    const tHeaders = { Cookie: teacherCookie, Origin: srvOrigin, 'Sec-Fetch-Site': 'same-origin', 'X-CSRF-Token': csrf, 'Content-Type': 'application/json' };
    const sHeaders = { Origin: srvOrigin, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' };

    // Create 20-question Arabic MCQ assessment (40 pts total, 2 forms)
    const qs20 = build20ArabicMcq(false);
    const asmRes = await fetch(`${srvOrigin}/api/wisaa/assessments`, {
      method: 'POST', headers: tHeaders,
      body: JSON.stringify({ title: 'اختبار بروفة الحمل المحلية — ٢٠ سؤالًا', status: 'assigned', formCount: 2, blueprint: { shuffleOptions: false }, questions: qs20 }),
    });
    assert.equal(asmRes.status, 201);
    const asmBody = await asmRes.json();
    const asmId = asmBody.assessment.id;
    const shareCode = asmBody.assessment.shareCode;

    // ---------------------------------------------------------------------
    // WORKLOAD A: 36 Concurrent Student Submissions + 12 Double-Submit Races
    // ---------------------------------------------------------------------
    const studentCount = 36;
    const duplicateRaceCount = 12; // 6 session-backed double-submit races + 6 clientSubmissionId retries
    const expectedByRef = new Map();
    const startLatencies = [];
    const submitLatencies = [];
    const dupLatencies = [];
    let submitFailures = 0;

    // Start 36 concurrent sessions first (realistic exam room)
    const studentPlans = Array.from({ length: studentCount }, (_, i) => {
      const ref = `LOAD-S-${String(i + 1).padStart(3, '0')}`;
      const answers = {};
      let expected = 0;
      qs20.forEach((q, qi) => {
        const right = ((i + qi) % 5) !== 0;
        answers[q.id] = right ? `${q.id}_o1` : `${q.id}_o2`;
        if (right) expected += 2;
      });
      expectedByRef.set(ref, expected);
      return { idx: i, name: `طالب بروفة ${i + 1}`, ref, answers, expected, clientSubId: `load_csub_${String(i + 1).padStart(4, '0')}_v7f` };
    });

    const startedSessions = await Promise.all(studentPlans.map(async sp => {
      const t0 = performance.now();
      const r = await fetch(`${srvOrigin}/api/wisaa/assessments/join/${shareCode}/start`, {
        method: 'POST', headers: sHeaders,
        body: JSON.stringify({ studentName: sp.name, studentRef: sp.ref }),
      });
      startLatencies.push(performance.now() - t0);
      assert.equal(r.status, 200);
      const b = await r.json();
      const cookie = r.headers.get('Set-Cookie')?.split(';')[0];
      assert.ok(cookie, 'Each load fixture requires its own student credential');
      return { ...sp, studentKey: b.studentKey, cookie };
    }));

    // Fire ALL 36 student submits + 12 simultaneous duplicate double-submit races in ONE concurrent Promise.all burst!
    const submitTasks = startedSessions.map(async st => {
      const t0 = performance.now();
      const r = await fetch(`${srvOrigin}/api/wisaa/assessments/join/${shareCode}/submit`, {
        method: 'POST', headers: {...sHeaders, Cookie: st.cookie},
        body: JSON.stringify({ studentName: st.name, studentRef: st.ref, studentKey: st.studentKey, clientSubmissionId: st.clientSubId, answers: st.answers }),
      });
      submitLatencies.push(performance.now() - t0);
      if (r.status !== 201 && r.status !== 200) submitFailures++;
      const b = await r.json().catch(() => ({}));
      return { status: r.status, body: b, st };
    });

    const dupTasks = startedSessions.slice(0, duplicateRaceCount).map(async (st, idx) => {
      const t0 = performance.now();
      const payload = idx < 6
        ? { studentName: st.name, studentRef: st.ref, studentKey: st.studentKey, answers: st.answers } // session-backed double-click race
        : { studentName: st.name, studentRef: st.ref, clientSubmissionId: st.clientSubId, answers: st.answers }; // clientSubmissionId duplicate retry
      const r = await fetch(`${srvOrigin}/api/wisaa/assessments/join/${shareCode}/submit`, {
        method: 'POST', headers: {...sHeaders, Cookie: st.cookie},
        body: JSON.stringify(payload),
      });
      dupLatencies.push(performance.now() - t0);
      const b = await r.json().catch(() => ({}));
      return { status: r.status, replayed: Boolean(b.replayed), error: b.error || null, submissionId: b.submissionId || null };
    });

    const [submitResults, dupResults] = await Promise.all([Promise.all(submitTasks), Promise.all(dupTasks)]);
    const allSubsRes = await fetch(`${srvOrigin}/api/wisaa/assessments/${asmId}/submissions`, { headers: { Cookie: teacherCookie, Origin: srvOrigin } });
    assert.equal(allSubsRes.status, 200);
    const allSubs = await allSubsRes.json();

    const persistedCount = allSubs.totalCount;
    const dataLossCount = Math.max(0, studentCount - persistedCount);
    const duplicateSubmissionsCount = Math.max(0, persistedCount - studentCount);
    let exactScoreMatches = 0;
    for (const row of allSubs.submissions) {
      if (expectedByRef.get(row.studentRef) === row.finalEarned) exactScoreMatches++;
    }
    const scoreAccuracyPct = round2((exactScoreMatches / studentCount) * 100);
    assert.equal(persistedCount, studentCount, `Expected exact ${studentCount} persisted submissions, got ${persistedCount}`);
    assert.equal(dataLossCount, 0);
    assert.equal(duplicateSubmissionsCount, 0);
    assert.equal(scoreAccuracyPct, 100);
    assert.equal(submitFailures, 0);
    const dupCleanHandled = dupResults.filter(d => d.replayed || d.status === 409 || d.status === 201).length;
    assert.equal(dupCleanHandled, duplicateRaceCount);

    // ---------------------------------------------------------------------
    // WORKLOAD B: OMR Batch Processing (27 Clean + 3 Ambiguous + 2 Duplicate Rescans)
    // ---------------------------------------------------------------------
    const letters = ['أ', 'ب', 'ج', 'د'];
    const omrKey = {
      formId: 'LOAD-OMR-FORM-A',
      answerKey: qs20.map((q, idx) => ({ slot: idx + 1, bubbleSlot: idx + 1, questionId: q.id, points: 2, correctOptionId: q.correctOptionId, correctSlotLetter: letters[q.correctIndex] })),
    };
    const omrBatchSpecs = [];
    for (let i = 0; i < 27; i++) {
      const answers = {};
      let expected = 0;
      qs20.forEach((q, qi) => {
        const right = ((i * 2 + qi) % 4) !== 0;
        answers[qi + 1] = letters[right ? q.correctIndex : ((q.correctIndex + 1) % 4)];
        if (right) expected += 2;
      });
      omrBatchSpecs.push({ kind: 'clean', studentNumber: String(500001 + i), answers, anomalies: {}, expected });
    }
    const perfectAns = Object.fromEntries(qs20.map((q, qi) => [qi + 1, letters[q.correctIndex]]));
    omrBatchSpecs.push(
      { kind: 'double_bubble', studentNumber: '500101', answers: perfectAns, anomalies: { 3: { kind: 'double', a: 'أ', b: 'ج' } }, expected: null },
      { kind: 'partial_erasure', studentNumber: '500102', answers: perfectAns, anomalies: { 8: { kind: 'partial_erasure', main: 'أ', erased: 'د' } }, expected: null },
      { kind: 'faint_mark', studentNumber: '500103', answers: perfectAns, anomalies: { 14: { kind: 'faint', letter: 'أ' } }, expected: null },
    );

    const omrPngs = omrBatchSpecs.map(spec => ({
      ...spec,
      pngBase64: renderSyntheticOmrPng({ questionCount: 20, formCode: 'أ', studentNumber: spec.studentNumber, answers: spec.answers, anomalies: spec.anomalies }).toString('base64'),
    }));

    const omrLatencies = [];
    let omrFailures = 0, omrCleanExact = 0, omrFalseFlags = 0, omrAmbigFlagged = 0, omrSilentWrong = 0;
    // Process in concurrent batches of 6 sheets
    for (let off = 0; off < omrPngs.length; off += 6) {
      const slice = omrPngs.slice(off, off + 6);
      await Promise.all(slice.map(async item => {
        const t0 = performance.now();
        const r = await fetch(`${srvOrigin}/api/wisaa/omr/read`, {
          method: 'POST', headers: tHeaders,
          body: JSON.stringify({ pngBase64: item.pngBase64, questionCount: 20, formIdByCode: { 'أ': 'LOAD-OMR-FORM-A' }, answerKey: omrKey, persist: true }),
        });
        omrLatencies.push(performance.now() - t0);
        if (r.status !== 200) { omrFailures++; return; }
        const b = await r.json();
        if (item.kind === 'clean') {
          if (b.graded?.needsReview?.length > 0) omrFalseFlags++;
          if (b.graded?.totalEarned === item.expected) omrCleanExact++;
          else omrSilentWrong++;
        } else {
          if (b.graded?.status === 'pending_teacher_review' && b.graded?.totalEarned === null && b.graded?.needsReview?.length > 0) omrAmbigFlagged++;
          else omrSilentWrong++;
        }
      }));
    }
    // 2 duplicate OMR rescans must return duplicate:true idempotently
    let omrDupBlocked = 0;
    for (const dupSheet of omrPngs.slice(0, 2)) {
      const r = await fetch(`${srvOrigin}/api/wisaa/omr/read`, {
        method: 'POST', headers: tHeaders,
        body: JSON.stringify({ pngBase64: dupSheet.pngBase64, questionCount: 20, formIdByCode: { 'أ': 'LOAD-OMR-FORM-A' }, answerKey: omrKey, persist: true }),
      });
      const b = await r.json();
      if (r.status === 200 && b.duplicate === true) omrDupBlocked++;
    }
    assert.equal(omrFailures, 0);
    assert.equal(omrCleanExact, 27);
    assert.equal(omrFalseFlags, 0);
    assert.equal(omrAmbigFlagged, 3);
    assert.equal(omrSilentWrong, 0);
    assert.equal(omrDupBlocked, 2);

    // ---------------------------------------------------------------------
    // WORKLOAD C: 200-Certificate Batch (ZIP bundle + DOCX)
    // ---------------------------------------------------------------------
    const certRows = Array.from({ length: 200 }, (_, i) => ({
      name: `طالب متميز ${i + 1}`,
      className: `سادس ${(i % 4) + 1}`,
      title: 'شهادة شكر وتفوق',
      achievement: 'لإتقان مهارات الفصل الدراسي الأول',
    }));
    const certTpl = { schoolName: 'ابتدائية الأفق النموذجية', principalName: 'أ. خالد العتيبي', teacherName: 'أ. فهد القحطاني', date: '١٤٤٨/٠٥/١٥ هـ' };

    const tCertZip0 = performance.now();
    const certZipRes = await fetch(`${srvOrigin}/api/wisaa/certificates/bundle`, {
      method: 'POST', headers: tHeaders,
      body: JSON.stringify({ rows: certRows, template: certTpl }),
    });
    const certZipMs = round2(performance.now() - tCertZip0);
    assert.equal(certZipRes.status, 200);
    const certZipBytes = new Uint8Array(await certZipRes.arrayBuffer());
    const certZipEntries = await readZip(certZipBytes);
    const certEntryCount = [...certZipEntries.keys()].filter(k => k.endsWith('.docx') || k.endsWith('.html') || k.endsWith('.svg')).length;
    assert.ok(certEntryCount >= 200, `Expected >=200 certificate entries in ZIP, got ${certEntryCount}`);

    const tCertDocx0 = performance.now();
    const certDocxRes = await fetch(`${srvOrigin}/api/wisaa/certificates/docx`, {
      method: 'POST', headers: tHeaders,
      body: JSON.stringify({ rows: certRows, template: certTpl }),
    });
    const certDocxMs = round2(performance.now() - tCertDocx0);
    assert.equal(certDocxRes.status, 200);
    const certDocxBytes = new Uint8Array(await certDocxRes.arrayBuffer());
    const certDocxXml = await readDocxText(certDocxBytes);
    assert.ok(certDocxXml.includes('طالب متميز 1') && certDocxXml.includes('طالب متميز 200'), '200-certificate DOCX must contain all 200 students');
    assert.ok(!certDocxXml.includes('وزارة التعليم'), '200-certificate DOCX must NOT contain hardcoded وزارة التعليم');

    const mem = process.memoryUsage();
    const tzOffsetMin = -new Date().getTimezoneOffset();
    const tzSign = tzOffsetMin >= 0 ? '+' : '-';
    const tzStr = `UTC${tzSign}${String(Math.floor(Math.abs(tzOffsetMin) / 60)).padStart(2, '0')}:${String(Math.abs(tzOffsetMin) % 60).padStart(2, '0')}`;

    const report = {
      schema: 'wisaa.load_rehearsal.v1',
      status: 'PASS',
      executedAtIso: new Date().toISOString(),
      localTimezone: tzStr,
      gitCommitSha: gitSha,
      runtime: {
        serverCommand: `node scripts/dev-public81-draft.mjs --no-build --host 127.0.0.1 --port ${port} --teacher-qa --plan-qa`,
        origin: srvOrigin,
        nodeVersion: process.version,
        platform: `${process.platform}-${process.arch}`,
        cpuCount: os.cpus().length,
        totalElapsedMs: Date.now() - tRehearsalStart,
      },
      scopeAndEpistemicCaveat: {
        isNationalScaleProof: false,
        thresholdClassification: 'local_proposed_rehearsal_thresholds_not_production_SLOs',
        caveatAr: 'تنبيه منهجي صريح: بروفة الحمل المحلية لـ 36 طالبًا متزامنًا ودفعة 30 ورقة OMR و200 شهادة على خادم محلي معزول (Miniflare + D1 مؤقت) تثبت السلامة المنطقية ومنع التكرار وعدم فقدان البيانات محليًا، وليست إثباتًا لسعة الإنتاج الوطني أو التزامن متعدد المدارس على Cloudflare Workers/D1 الفعلي.',
        caveatEn: 'EXPLICIT CAVEAT: This 36-student isolated local load rehearsal (Miniflare + ephemeral local D1) validates concurrency correctness, zero duplicate writes, zero data loss, and local latency envelopes, and is NOT proof of full national-scale / multi-school production capacity on hosted Cloudflare Workers/D1.',
      },
      workloads: {
        concurrentStudentSubmissions: {
          distinctStudents: studentCount,
          concurrentDuplicateRaces: duplicateRaceCount,
          persistedSubmissions: persistedCount,
          dataLossCount,
          duplicateSubmissionsCount,
          failureCount: submitFailures,
          failureRate: round2(submitFailures / studentCount),
          scoreAccuracyPct,
          duplicateRacesCleanlyHandled: dupCleanHandled,
          sessionStartLatency: latencyStats(startLatencies),
          submitLatency: latencyStats(submitLatencies),
          duplicateRaceLatency: latencyStats(dupLatencies),
        },
        omrBatchProcessing: {
          totalSheetsProcessed: omrPngs.length,
          cleanSheets: 27,
          ambiguousSheets: 3,
          duplicateRescans: 2,
          concurrency: 6,
          failureCount: omrFailures,
          failureRate: round2(omrFailures / omrPngs.length),
          cleanScoreAccuracyPct: round2((omrCleanExact / 27) * 100),
          falsePositivesOnClean: omrFalseFlags,
          ambiguousCorrectlyFlagged: omrAmbigFlagged,
          silentWrongGrades: omrSilentWrong,
          duplicateRescansBlockedIdempotently: omrDupBlocked,
          latency: latencyStats(omrLatencies),
        },
        certificates200Batch: {
          certificateCount: 200,
          failureCount: 0,
          failureRate: 0,
          zipBundleLatencyMs: certZipMs,
          zipBundleBytes: certZipBytes.length,
          zipCertificateEntries: certEntryCount,
          docxLatencyMs: certDocxMs,
          docxBytes: certDocxBytes.length,
          hardcodedMinistryDefaultAbsent: true,
        },
      },
      resourceUsageHarness: {
        rssMiB: round2(mem.rss / 1048576),
        heapUsedMiB: round2(mem.heapUsed / 1048576),
        heapTotalMiB: round2(mem.heapTotal / 1048576),
        externalMiB: round2(mem.external / 1048576),
      },
    };

    if (savePath) {
      await fs.mkdir(path.dirname(savePath), { recursive: true });
      await fs.writeFile(savePath, JSON.stringify(report, null, 2), 'utf8');
    }
    console.log(JSON.stringify({
      rehearsal: 'PASS',
      students: `${persistedCount}/${studentCount} (loss=${dataLossCount}, dup=${duplicateSubmissionsCount}, acc=${scoreAccuracyPct}%)`,
      submitP50P95P99Ms: [report.workloads.concurrentStudentSubmissions.submitLatency.p50Ms, report.workloads.concurrentStudentSubmissions.submitLatency.p95Ms, report.workloads.concurrentStudentSubmissions.submitLatency.p99Ms],
      omr: `clean=${omrCleanExact}/27 falseFlags=${omrFalseFlags} ambig=${omrAmbigFlagged}/3 dup=${omrDupBlocked}/2`,
      omrP50P95P99Ms: [report.workloads.omrBatchProcessing.latency.p50Ms, report.workloads.omrBatchProcessing.latency.p95Ms, report.workloads.omrBatchProcessing.latency.p99Ms],
      certs200: { zipMs: certZipMs, zipBytes: certZipBytes.length, docxMs: certDocxMs, docxBytes: certDocxBytes.length },
      savedTo: savePath || null,
    }, null, 2));
  } finally {
    try { child.kill(); } catch {}
    await new Promise(r => setTimeout(r, 300));
  }
}

if (runLoadRehearsal && !process.exitCode) {
  try {
    await executeLocalLoadRehearsal(loadPort, loadOutPath);
  } catch (err) {
    console.error('FAIL  SECTION-6 LOAD REHEARSAL:', err?.stack || err);
    process.exitCode = 1;
  }
}
