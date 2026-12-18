#!/usr/bin/env node
// Wisa'a OMR pipeline check: synthetic raster sheets -> PNG -> decode -> read -> processOmrStrip.
// Usage: node scripts/check-wisaa-omr.mjs [receipt.json]
// Synthetic images only (no external libraries, no camera, no printed paper).

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

import { OMR_LAYOUT_V1, OMR_FORM_CODES, OMR_OPTION_LETTERS, layoutPositions, layoutPositionsMm, renderOmrSheetSvg } from '../cloudflare/published81/wisaa/omr-sheet.mjs';
import { decodePng, readOmrSheet, toStripInput, sha256Hex, OMR_THRESHOLDS } from '../cloudflare/published81/wisaa/omr-image.mjs';
import { processOmrStrip } from '../cloudflare/published81/wisaa/grading-engine.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const EVIDENCE_DIR = resolve(ROOT, 'docs/wisaa/evidence/omr-20261201');
const RECEIPT_PATH = resolve(process.argv[2] || resolve(EVIDENCE_DIR, 'receipt.json'));
mkdirSync(EVIDENCE_DIR, { recursive: true });
mkdirSync(dirname(RECEIPT_PATH), { recursive: true });

const failures = [];
const check = (cond, msg) => { if (!cond) failures.push(msg); return !!cond; };

// ---------------------------------------------------------------------------
// Deterministic PRNG
// ---------------------------------------------------------------------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash2 = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// ---------------------------------------------------------------------------
// PNG encoder (node:zlib + CRC32)
// ---------------------------------------------------------------------------
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  Buffer.from(data).copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
/** filterMode: 'cycle' (rows cycle filters 0..4, exercises decoder) | 'adaptive' (smallest). */
function encodePng({ width, height, data, colorType = 0, bitDepth = 8, interlace = 0, filterMode = 'cycle', level = 9 }) {
  const ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[colorType] || 1;
  const stride = width * ch;
  const raw = Buffer.alloc(height * (stride + 1));
  const prev = new Uint8Array(stride);
  const filt = (ft, cur, out) => {
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? cur[i - ch] : 0, b = prev[i], c = i >= ch ? prev[i - ch] : 0;
      let p;
      if (ft === 0) p = 0; else if (ft === 1) p = a; else if (ft === 2) p = b; else if (ft === 3) p = (a + b) >> 1;
      else { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[i] = (cur[i] - p) & 255;
    }
  };
  const tmp = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const cur = data.subarray(y * stride, (y + 1) * stride);
    let ft = y % 5;
    if (filterMode === 'adaptive') {
      let best = Infinity;
      for (let f = 0; f < 5; f++) { filt(f, cur, tmp); let s = 0; for (let i = 0; i < stride; i++) s += tmp[i] < 128 ? tmp[i] : 256 - tmp[i]; if (s < best) { best = s; ft = f; } }
    }
    raw[y * (stride + 1)] = ft;
    filt(ft, cur, tmp);
    raw.set(tmp, y * (stride + 1) + 1);
    prev.set(cur);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = bitDepth; ihdr[9] = colorType; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = interlace;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level })), chunk('IEND', Buffer.alloc(0))]);
}

// ---------------------------------------------------------------------------
// Homography helpers (independent of the module under test)
// ---------------------------------------------------------------------------
function homography(src, dst) {
  const A = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k]; }
  }
  return [...A.map((r, i) => r[8] / r[i]), 1];
}
function invert3(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
}
const applyH = (m, x, y) => { const w = m[6] * x + m[7] * y + m[8]; return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w]; };

// ---------------------------------------------------------------------------
// Ground truth
// ---------------------------------------------------------------------------
const QUESTION_COUNT = 60;
const WRITTEN_ITEMS = [
  { id: 'w1', label: 'س ٦١', maxPoints: 10 },
  { id: 'w2', label: 'س ٦٢', maxPoints: 8 },
  { id: 'w3', label: 'س ٦٣', maxPoints: 5 },
  { id: 'w4', label: 'س ٦٤', maxPoints: 6 },
  { id: 'w5', label: 'س ٦٥', maxPoints: 4 },
];
const WRITTEN_EARNED = [7, 8, 3, 0, 4];
const STUDENT_NUMBER = '204517';
const FORM_IDS = { 'أ': 'WISAA-QUIZ-7-A', 'ب': 'WISAA-QUIZ-7-B', 'ج': 'WISAA-QUIZ-7-C', 'د': 'WISAA-QUIZ-7-D' };
const ACTIVE_FORM = 'ب';

const rng0 = mulberry32(20261201);
const KEY = Array.from({ length: QUESTION_COUNT }, () => Math.floor(rng0() * 4));
const STUDENT = KEY.slice();
const wrongSlots = new Set();
while (wrongSlots.size < 13) wrongSlots.add(1 + Math.floor(rng0() * QUESTION_COUNT));
for (const s of wrongSlots) STUDENT[s - 1] = (KEY[s - 1] + 1 + Math.floor(rng0() * 3)) % 4;
const EXPECTED_OBJECTIVE = STUDENT.filter((v, i) => v === KEY[i]).length;
const EXPECTED_WRITTEN = WRITTEN_EARNED.reduce((a, b) => a + b, 0);
const EXPECTED_TOTAL = EXPECTED_OBJECTIVE + EXPECTED_WRITTEN;

const formAnswerKey = {
  formId: FORM_IDS[ACTIVE_FORM],
  answerKey: KEY.map((k, i) => ({ slot: i + 1, questionId: `q${i + 1}`, correctSlotLetter: OMR_OPTION_LETTERS[k], points: 1 })),
};

// ---------------------------------------------------------------------------
// Synthetic page model (mm) + rasterizer
// ---------------------------------------------------------------------------
const PAPER = 240, PENCIL = 92, PRINT_INK = 22, OUTLINE = 70;
const MM = layoutPositionsMm({ questionCount: QUESTION_COUNT, writtenItems: WRITTEN_ITEMS });
const R = MM.bubbleRadiusMm;

function buildElements(sheet) {
  const els = [];
  const fs = MM.fiducialSizeMm;
  for (const f of MM.fiducials) els.push({ t: 'rect', x0: f.x - fs / 2, y0: f.y - fs / 2, x1: f.x + fs / 2, y1: f.y + fs / 2, v: PRINT_INK });
  const om = MM.orientationMark;
  els.push({ t: 'rect', x0: om.x - om.w / 2, y0: om.y - om.h / 2, x1: om.x + om.w / 2, y1: om.y + om.h / 2, v: PRINT_INK });
  const rnd = mulberry32(77);
  const textLine = (cx, y, width, hgt, v = 60) => {
    let x = cx - width / 2;
    while (x < cx + width / 2) { const gw = 0.5 + rnd() * 1.6; els.push({ t: 'rect', x0: x, y0: y - hgt, x1: Math.min(cx + width / 2, x + gw), y1: y - (rnd() < 0.3 ? hgt * 0.4 : 0), v }); x += gw + 0.3 + rnd() * 0.6; }
  };
  textLine(105, 25, 60, 3.6); textLine(105, 32, 50, 2.6); textLine(105, 38.5, 92, 2.1); textLine(105, 44, 84, 1.8, 100);
  textLine(186, 59, 12, 2.4); textLine(169.5, 64, 18, 2.4); textLine(80, 64, 70, 2.2);
  for (const fc of MM.formCode) textLine(fc.x, fc.y - 3.8, fc.code.length > 1 ? 14 : 2, 2.1);
  for (let d = 0; d <= 9; d++) textLine(MM.studentNumber[0].x - 5.5, MM.studentNumber[d].y + 1, 1.4, 2, 80);
  for (const w of MM.writtenItems) { textLine(w.labelX, w.y - 0.2, 8, 2.2); textLine(w.labelX, w.y + 3, 5, 1.6, 100); for (const s of w.scores) textLine(s.x, s.y - 3.4, 1.2, 1.6, 110); }
  for (const q of MM.questions) textLine(q.numberX, q.y + 1, 2.4, 2, 70);
  for (let c = 0; c < 4; c++) for (const o of MM.questions[c * 15].options) textLine(o.x, o.y - 4.6 + 1, 1.8, 2.2);
  textLine(105, 294, 48, 1.8, 120);

  const rings = [...MM.formCode, ...MM.studentNumber, ...MM.questions.flatMap(q => q.options), ...MM.writtenItems.flatMap(w => w.scores)];
  for (const b of rings) els.push({ t: 'ring', cx: b.x, cy: b.y, r: R, sw: 0.3, v: OUTLINE });

  let seed = 1000;
  const mark = (b, v = PENCIL, scale = 0.9, extra = {}) => els.push({ t: 'mark', cx: b.x + (hash2(seed, 1, 3) - 0.5) * 0.5, cy: b.y + (hash2(seed, 2, 3) - 0.5) * 0.5, r: R * scale, v, seed: seed++, ...extra });
  // form code + key
  if (sheet.formCode) mark(MM.formCode[OMR_FORM_CODES.indexOf(sheet.formCode)]);
  if (sheet.key) mark(MM.formCode[4]);
  // student number
  if (sheet.studentNumber) [...sheet.studentNumber].forEach((d, c) => mark(MM.studentNumber[c * 10 + Number(d)]));
  // answers
  sheet.answers.forEach((a, i) => {
    const q = MM.questions[i];
    if (a === null) return;
    for (const opt of Array.isArray(a) ? a : [a]) mark(q.options[opt]);
  });
  for (const extra of sheet.extraMarks || []) mark(extra.bubble, extra.v, extra.scale ?? 0.9, { patchy: extra.patchy });
  // teacher written scores
  (sheet.written || []).forEach((s, k) => { for (const v of Array.isArray(s) ? s : [s]) mark(MM.writtenItems[k].scores[v], 80); });
  return els;
}

function rasterize(sheet, opts = {}) {
  const W = opts.width || 1240, H = opts.height || 1754;
  const s = (W * 0.9) / 210;
  const ox = (W - 210 * s) / 2, oy = (H - 297 * s) / 2;
  let corners = [[ox, oy], [ox + 210 * s, oy], [ox + 210 * s, oy + 297 * s], [ox, oy + 297 * s]];
  if (opts.corners) corners = opts.corners(corners, W, H);
  if (opts.rotateDeg) {
    const a = (opts.rotateDeg * Math.PI) / 180, cx = W / 2, cy = H / 2;
    corners = corners.map(([x, y]) => [cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a), cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)]);
  }
  const Hm = homography([[0, 0], [210, 0], [210, 297], [0, 297]], corners);
  const Hinv = invert3(Hm);
  const pxMm = 1 / s;
  const els = buildElements(sheet);
  const CELL = 4, GW = Math.ceil(210 / CELL) + 1, GH = Math.ceil(297 / CELL) + 1;
  const grid = Array.from({ length: GW * GH }, () => []);
  for (const e of els) {
    const bx0 = e.t === 'rect' ? e.x0 : e.cx - e.r - 1, bx1 = e.t === 'rect' ? e.x1 : e.cx + e.r + 1;
    const by0 = e.t === 'rect' ? e.y0 : e.cy - e.r - 1, by1 = e.t === 'rect' ? e.y1 : e.cy + e.r + 1;
    for (let gy = Math.max(0, Math.floor((by0 - 1) / CELL)); gy <= Math.min(GH - 1, Math.floor((by1 + 1) / CELL)); gy++)
      for (let gx = Math.max(0, Math.floor((bx0 - 1) / CELL)); gx <= Math.min(GW - 1, Math.floor((bx1 + 1) / CELL)); gx++) grid[gy * GW + gx].push(e);
  }
  const cov = d => (d <= -0.5 * pxMm ? 1 : d >= 0.5 * pxMm ? 0 : 0.5 - d / pxMm);
  const img = new Float32Array(W * H);
  const bgRng = mulberry32(opts.seed || 5);
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const [x, y] = applyH(Hinv, px + 0.5, py + 0.5);
      if (x < 0 || y < 0 || x > 210 || y > 297) { img[py * W + px] = 95 + 25 * hash2(px >> 3, py >> 3, 9); continue; }
      let v = PAPER;
      const cell = grid[Math.floor(y / CELL) * GW + Math.floor(x / CELL)];
      for (const e of cell) {
        let c = 0, val = e.v;
        if (e.t === 'rect') c = cov(Math.max(e.x0 - x, x - e.x1, e.y0 - y, y - e.y1));
        else if (e.t === 'ring') { const d = Math.hypot(x - e.cx, y - e.cy); c = cov(Math.abs(d - e.r) - e.sw / 2); }
        else {
          const dx = x - e.cx, dy = y - e.cy, d = Math.hypot(dx, dy), th = Math.atan2(dy, dx);
          const rr = e.r * (1 + 0.06 * Math.sin(3 * th + e.seed) + 0.035 * Math.sin(7 * th + 2 * e.seed));
          c = cov(d - rr);
          if (e.patchy && hash2(Math.floor(x * 3), Math.floor(y * 3), e.seed) < e.patchy) c *= 0.3;
          val = e.v + (hash2(Math.floor(x * 9), Math.floor(y * 9), e.seed) - 0.5) * 34; // graphite texture
        }
        if (c > 0) v = Math.min(v, v * (1 - c) + val * c);
      }
      img[py * W + px] = v;
    }
  }
  if (opts.blur) {
    const tmp = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let a = 0, n = 0; for (let k = -1; k <= 1; k++) { const xx = x + k; if (xx >= 0 && xx < W) { a += img[y * W + xx]; n++; } } tmp[y * W + x] = a / n; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let a = 0, n = 0; for (let k = -1; k <= 1; k++) { const yy = y + k; if (yy >= 0 && yy < H) { a += tmp[yy * W + x]; n++; } } img[y * W + x] = a / n; }
  }
  const gray = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = img[y * W + x];
      if (opts.lowContrast) v = 105 + v * 0.38;
      if (opts.shadow) v *= 1 - opts.shadow * (x / (W - 1)); // right side up to 45% darker
      if (opts.noise) { const u1 = Math.max(1e-9, bgRng()), u2 = bgRng(); v += opts.noise * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2); }
      if (opts.cutCorner && x / W + (H - 1 - y) / H < opts.cutCorner) v = 40;
      gray[y * W + x] = Math.max(0, Math.min(255, Math.round(v)));
    }
  }
  return { width: W, height: H, gray };
}

function downscale2(img) {
  const w = img.width >> 1, h = img.height >> 1, g = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = 2 * y * img.width + 2 * x; g[y * w + x] = (img.gray[o] + img.gray[o + 1] + img.gray[o + img.width] + img.gray[o + img.width + 1] + 2) >> 2; }
  return { width: w, height: h, gray: g };
}

// ---------------------------------------------------------------------------
// Scenarios
// ---------------------------------------------------------------------------
const baseSheet = () => ({ formCode: ACTIVE_FORM, studentNumber: STUDENT_NUMBER, answers: STUDENT.slice(), written: WRITTEN_EARNED.slice(), extraMarks: [] });
const truthFor = sheet => ({
  formCode: sheet.formCode, key: !!sheet.key, studentNumber: sheet.studentNumber,
  answers: sheet.answers.map(a => (a === null ? [] : (Array.isArray(a) ? a : [a]).map(i => OMR_OPTION_LETTERS[i]))),
  written: (sheet.written || []).map(s => (Array.isArray(s) ? null : s)),
});

const SCENARIOS = [];
const add = (name, build, raster, expect) => SCENARIOS.push({ name, build, raster, expect });

const readyExpect = { ok: true, status: 'ready_for_approval', total: EXPECTED_TOTAL };
add('clean', baseSheet, {}, readyExpect);
add('rotated_plus3', baseSheet, { rotateDeg: 3 }, readyExpect);
add('rotated_minus4', baseSheet, { rotateDeg: -4 }, readyExpect);
add('phone_perspective_scale', baseSheet, {
  blur: true,
  corners: (c, W, H) => [[c[0][0] + 55, c[0][1] + 40], [c[1][0] - 25, c[1][1] + 60], [c[2][0] + 8, c[2][1] - 5], [c[3][0] - 10, c[3][1] - 25]],
}, readyExpect);
add('shadow_gradient_45pct', baseSheet, { shadow: 0.45 }, readyExpect);
add('gaussian_noise_sigma12', baseSheet, { noise: 12 }, readyExpect);
add('low_contrast', baseSheet, { lowContrast: true, noise: 3 }, readyExpect);
add('rotated_plus3_shadow_noise', baseSheet, { rotateDeg: 3, shadow: 0.45, noise: 6 }, readyExpect);
add('upside_down_180', baseSheet, { rotateDeg: 180 }, { ...readyExpect, rotationDeg: 180 });
add('weak_light_mark', () => { const s = baseSheet(); s.answers[6] = null; s.extraMarks.push({ bubble: MM.questions[6].options[STUDENT[6]], v: 182 }); s.weakSlot = 7; return s; },
  { noise: 4 }, { ok: true, status: 'pending_teacher_review', total: null, ambiguousSlot: 7, slotStatusIn: ['weak'] });
add('eraser_residue_plus_new_mark', () => {
  const s = baseSheet(); const old = (STUDENT[11] + 2) % 4;
  s.extraMarks.push({ bubble: MM.questions[11].options[old], v: 198, scale: 0.85, patchy: 0.45 }); s.eraserSlot = 12; s.eraserOld = old; return s;
}, { noise: 4 }, { ok: true, eraserSlot: 12 });
add('double_mark', () => { const s = baseSheet(); s.answers[19] = [STUDENT[19], (STUDENT[19] + 1) % 4]; return s; }, {}, { ok: true, status: 'pending_teacher_review', total: null, ambiguousSlot: 20, slotStatusIn: ['multiple'] });
add('blank_question', () => { const s = baseSheet(); s.answers[32] = null; return s; }, {}, { ok: true, status: 'pending_teacher_review', total: null, ambiguousSlot: 33, slotStatusIn: ['blank'], ambiguityListed: false });
add('written_score_double_shaded', () => { const s = baseSheet(); s.written[2] = [3, 4]; return s; }, {}, { ok: true, status: 'pending_teacher_review', total: null, writtenUnclear: 'w3' });
add('answer_key_sheet', () => ({ formCode: ACTIVE_FORM, key: true, studentNumber: null, answers: KEY.slice(), written: [], extraMarks: [] }), {}, { ok: true, isKey: true, blockedReason: 'key_sheet_detected' });
add('missing_fiducial_cut_corner', baseSheet, { cutCorner: 0.2 }, { ok: false, error: 'fiducials_not_found' });
add('mirrored_capture', baseSheet, { corners: c => [c[1], c[0], c[3], c[2]] }, { ok: false, error: 'fiducials_not_found' });
add('wrong_form_code_vs_key', () => { const s = baseSheet(); s.formCode = 'ج'; return s; }, {}, { ok: true, blockedReason: 'form_version_mismatch' });

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------
const results = [];
const pngCache = {};
const cleanConfidence = {};

async function runPipeline(pngBytes, existingFingerprints) {
  const t0 = performance.now();
  const img = await decodePng(pngBytes);
  const t1 = performance.now();
  const read = readOmrSheet(img, { questionCount: QUESTION_COUNT, writtenItems: WRITTEN_ITEMS });
  const t2 = performance.now();
  const pageHash = await sha256Hex(pngBytes);
  const strip = toStripInput(read, { formIdByCode: FORM_IDS, pageHash });
  const graded = strip ? processOmrStrip(strip, formAnswerKey, { existingFingerprints }) : processOmrStrip(null, formAnswerKey);
  return { img, read, strip, graded, pageHash, decodeMs: +(t1 - t0).toFixed(1), readMs: +(t2 - t1).toFixed(1) };
}

for (const sc of SCENARIOS.filter(s => !process.env.OMR_ONLY || process.env.OMR_ONLY.split(',').includes(s.name) || s.name === 'clean')) {
  const sheet = sc.build();
  const truth = truthFor(sheet);
  const tr0 = performance.now();
  const img = rasterize(sheet, sc.raster);
  const renderMs = +(performance.now() - tr0).toFixed(1);
  const png = encodePng({ width: img.width, height: img.height, data: img.gray, filterMode: 'cycle', level: 6 });
  pngCache[sc.name] = { png, img };
  const run = await runPipeline(png, new Set());
  const { read, graded } = run;
  const row = { scenario: sc.name, renderMs, decodeMs: run.decodeMs, readMs: run.readMs, pngBytes: png.length, readOk: read.ok };
  const e = sc.expect;

  if (!read.ok) {
    row.error = read.error; row.detail = read.detail; row.fiducials = read.fiducials; if (read.attempts) row.attempts = read.attempts;
    row.confidentWrong = 0; row.ambiguousCount = null; row.questionAccuracy = null; row.bubbleAccuracy = null;
    row.processOmrStrip = graded.error || graded.blockedReason || graded.status;
    check(e.ok === false && read.error === e.error, `${sc.name}: expected ${e.ok ? 'ok read' : e.error}, got read error ${read.error}`);
    check(graded.ok === false && graded.error === 'missing_strip_or_key', `${sc.name}: failed read must not be graded`);
    results.push(row);
    continue;
  }
  check(e.ok !== false, `${sc.name}: expected read failure ${e.error} but read succeeded`);

  // Metrics
  let confidentWrong = 0, correctConfident = 0, bubbleOk = 0, bubbleN = 0;
  const faint = new Set();
  if (sheet.weakSlot) faint.add(`${sheet.weakSlot}:${STUDENT[sheet.weakSlot - 1]}`);
  if (sheet.eraserSlot) faint.add(`${sheet.eraserSlot}:${sheet.eraserOld}`);
  read.marks.forEach((m, i) => {
    const truthSel = truth.answers[i];
    const isConf = m.selected.length > 0 && m.confidence >= OMR_THRESHOLDS.confidentMin;
    const same = m.selected.length === truthSel.length && m.selected.every(l => truthSel.includes(l));
    if (isConf && !same) confidentWrong++;
    if (isConf && same) correctConfident++;
    m.fill.forEach((f, j) => {
      if (faint.has(`${m.slot}:${j}`)) return;
      bubbleN++;
      const truthFilled = truthSel.includes(OMR_OPTION_LETTERS[j]);
      if ((f >= OMR_THRESHOLDS.filled) === truthFilled) bubbleOk++;
    });
  });
  if (read.studentNumber !== null && read.studentNumber !== truth.studentNumber) confidentWrong++;
  if (read.formCode !== null && read.formCode !== truth.formCode) confidentWrong++;
  if (read.isAnswerKeySheet !== truth.key) confidentWrong++;
  read.writtenMarks.forEach((wm, k) => { if (wm.earnedPoints !== null && wm.earnedPoints !== truth.written[k]) confidentWrong++; });

  Object.assign(row, {
    rotationDeg: read.rotationDeg,
    skewDeg: read.quality.skewDeg,
    contrast: read.quality.contrast,
    noiseSigma: read.quality.noiseSigma,
    questionAccuracy: +(correctConfident / QUESTION_COUNT).toFixed(4),
    bubbleAccuracy: +(bubbleOk / bubbleN).toFixed(4),
    bubblesEvaluated: bubbleN,
    confidentWrong,
    ambiguousCount: read.ambiguities.length,
    ambiguities: read.ambiguities.map(a => ({ kind: a.kind, slot: a.slot, id: a.id, column: a.column, issue: a.issue, confidence: a.confidence })),
    formCode: read.formCode,
    studentNumber: read.studentNumber,
    isAnswerKeySheet: read.isAnswerKeySheet,
    processOmrStrip: graded.blockedReason || graded.status || graded.error,
    totalEarned: graded.totalEarned ?? null,
    needsReview: (graded.needsReview || []).map(n => ({ slot: n.slot, writtenItemId: n.writtenItemId, issue: n.issue })),
  });
  check(confidentWrong === 0, `${sc.name}: ${confidentWrong} confident-wrong reads`);
  if (sc.name === 'clean') read.marks.forEach(m => { cleanConfidence[m.slot] = m.confidence; });

  if (e.status) check(graded.status === e.status, `${sc.name}: expected status ${e.status}, got ${graded.status || graded.blockedReason}`);
  if ('total' in e) check(graded.totalEarned === e.total, `${sc.name}: expected totalEarned ${e.total}, got ${graded.totalEarned}`);
  if (e.status === 'ready_for_approval') {
    check(graded.objectiveEarned === EXPECTED_OBJECTIVE && graded.writtenEarned === EXPECTED_WRITTEN, `${sc.name}: objective/written ${graded.objectiveEarned}/${graded.writtenEarned} != ${EXPECTED_OBJECTIVE}/${EXPECTED_WRITTEN}`);
    check(read.ambiguities.length === 0, `${sc.name}: unexpected ambiguities ${JSON.stringify(read.ambiguities.slice(0, 3))}`);
    check(read.studentNumber === STUDENT_NUMBER && read.formCode === ACTIVE_FORM, `${sc.name}: student/form misread`);
  }
  if (e.rotationDeg !== undefined) check(read.rotationDeg === e.rotationDeg, `${sc.name}: rotationDeg ${read.rotationDeg}`);
  if (e.ambiguousSlot) {
    const m = read.marks[e.ambiguousSlot - 1];
    row.targetSlot = { slot: m.slot, status: m.status, selected: m.selected, confidence: m.confidence, fill: m.fill };
    check(e.slotStatusIn.includes(m.status), `${sc.name}: slot ${e.ambiguousSlot} status ${m.status}`);
    check(!(m.selected.length === 1 && m.confidence >= OMR_THRESHOLDS.confidentMin), `${sc.name}: slot ${e.ambiguousSlot} read with confident single answer`);
    if (e.ambiguityListed !== false) check(read.ambiguities.some(a => a.slot === e.ambiguousSlot), `${sc.name}: slot ${e.ambiguousSlot} not listed as ambiguity`);
    check((graded.needsReview || []).some(n => n.slot === e.ambiguousSlot), `${sc.name}: slot ${e.ambiguousSlot} not routed to teacher review`);
  }
  if (e.eraserSlot) {
    const m = read.marks[e.eraserSlot - 1];
    const newLetter = OMR_OPTION_LETTERS[STUDENT[e.eraserSlot - 1]];
    const oldLetter = OMR_OPTION_LETTERS[sheet.eraserOld];
    row.targetSlot = { slot: m.slot, status: m.status, selected: m.selected, confidence: m.confidence, fill: m.fill, newLetter, oldLetter, cleanConfidence: cleanConfidence[m.slot] };
    const newChosen = m.selected.length === 1 && m.selected[0] === newLetter;
    const ambiguous = m.confidence < OMR_THRESHOLDS.confidentMin;
    check(!(m.selected.includes(oldLetter) && m.confidence >= OMR_THRESHOLDS.confidentMin), `${sc.name}: erased option read confidently`);
    check(newChosen || ambiguous, `${sc.name}: new mark not chosen and not ambiguous`);
    check(m.confidence < (cleanConfidence[m.slot] ?? 1), `${sc.name}: confidence not lowered by residue (${m.confidence} vs clean ${cleanConfidence[m.slot]})`);
    row.eraserOutcome = newChosen ? (ambiguous ? 'new_mark_chosen_low_confidence_review' : 'new_mark_chosen_lower_confidence') : 'ambiguous';
  }
  if (e.writtenUnclear) {
    const wm = read.writtenMarks.find(w => w.id === e.writtenUnclear);
    check(wm && wm.earnedPoints === null && wm.issue === 'written_score_unclear', `${sc.name}: written item not flagged unclear`);
    check((graded.needsReview || []).some(n => n.writtenItemId === e.writtenUnclear && n.issue === 'invalid_written_mark'), `${sc.name}: unclear written score not routed to review`);
  }
  if (e.isKey) check(read.isAnswerKeySheet === true, `${sc.name}: key bubble not detected`);
  if (e.blockedReason) check(graded.ok === false && graded.blockedReason === e.blockedReason, `${sc.name}: expected ${e.blockedReason}, got ${graded.blockedReason || graded.status}`);
  results.push(row);
}

// Duplicate upload: same PNG bytes twice, shared fingerprint set.
const dupSet = new Set();
const first = await runPipeline(pngCache.clean.png, dupSet);
if (first.graded.ok && first.graded.fingerprint) dupSet.add(first.graded.fingerprint);
const second = await runPipeline(Buffer.from(pngCache.clean.png), dupSet);
const duplicateRow = {
  scenario: 'same_png_uploaded_twice',
  firstStatus: first.graded.status,
  firstFingerprint: first.graded.fingerprint,
  sameHash: first.pageHash === second.pageHash,
  secondIdempotentDuplicate: second.graded.idempotentDuplicate === true,
  confidentWrong: 0,
};
check(duplicateRow.sameHash, 'duplicate: page hashes differ');
check(first.graded.status === 'ready_for_approval' && first.graded.idempotentDuplicate === false, 'duplicate: first upload not graded');
check(duplicateRow.secondIdempotentDuplicate, 'duplicate: second upload not idempotentDuplicate');
check(first.graded.fingerprint === `${FORM_IDS[ACTIVE_FORM]}:${STUDENT_NUMBER}`, 'duplicate: fingerprint not formId:studentNumber');
results.push(duplicateRow);

// ---------------------------------------------------------------------------
// Decoder unit tests
// ---------------------------------------------------------------------------
const decoderTests = [];
async function decTest(name, fn) { try { const r = await fn(); decoderTests.push({ name, pass: r === true }); check(r === true, `decoder: ${name}`); } catch (err) { decoderTests.push({ name, pass: false, error: String(err.code || err.message) }); check(false, `decoder: ${name} threw ${err.code || err.message}`); } }
async function expectCode(bytes, code) { try { await decodePng(bytes); return false; } catch (err) { return err.code === code; } }
const px = [[10, 200, 30], [255, 0, 0], [0, 255, 0], [0, 0, 255], [128, 128, 128], [250, 250, 250]];
const lum = ([r, g, b]) => Math.round(0.299 * r + 0.587 * g + 0.114 * b);
await decTest('gray8_all_filters', async () => { const d = new Uint8Array(37 * 11).map((_, i) => (i * 37) & 255); const r = await decodePng(encodePng({ width: 37, height: 11, data: d })); return r.gray.every((v, i) => v === d[i]); });
await decTest('rgb8', async () => { const d = Uint8Array.from(px.flat()); const r = await decodePng(encodePng({ width: 3, height: 2, data: d, colorType: 2 })); return px.every((p, i) => r.gray[i] === lum(p)); });
await decTest('rgba8_alpha_over_white', async () => { const d = Uint8Array.from(px.flatMap((p, i) => [...p, i === 0 ? 0 : 255])); const r = await decodePng(encodePng({ width: 3, height: 2, data: d, colorType: 6 })); return r.gray[0] === 255 && px.slice(1).every((p, i) => r.gray[i + 1] === lum(p)); });
await decTest('gray_alpha8', async () => { const d = Uint8Array.from([0, 255, 0, 0, 100, 128, 200, 255]); const r = await decodePng(encodePng({ width: 2, height: 2, data: d, colorType: 4 })); return r.gray[0] === 0 && r.gray[1] === 255 && r.gray[2] === Math.round((100 * 128 + 255 * 127) / 255) && r.gray[3] === 200; });
await decTest('reject_interlaced', () => expectCode(encodePng({ width: 4, height: 4, data: new Uint8Array(16), interlace: 1 }), 'png_interlaced_unsupported'));
await decTest('reject_16bit', () => expectCode(encodePng({ width: 4, height: 4, data: new Uint8Array(32), bitDepth: 16 }), 'png_bit_depth_unsupported'));
await decTest('reject_palette', () => expectCode(encodePng({ width: 4, height: 4, data: new Uint8Array(16), colorType: 3 }), 'png_palette_unsupported'));
await decTest('reject_bad_signature', () => expectCode(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]), 'png_bad_signature'));
await decTest('reject_crc_corruption', () => { const b = Buffer.from(encodePng({ width: 8, height: 8, data: new Uint8Array(64) })); b[40] ^= 0xff; return expectCode(b, 'png_crc_mismatch'); });
await decTest('reject_truncated', () => { const b = encodePng({ width: 8, height: 8, data: new Uint8Array(64) }); return expectCode(b.subarray(0, b.length - 20), 'png_truncated'); });

// ---------------------------------------------------------------------------
// SVG geometry check (drawn bubbles == layoutPositions)
// ---------------------------------------------------------------------------
const svg = renderOmrSheetSvg({ title: 'اختبار الوحدة السابعة — لغتي', formCode: ACTIVE_FORM, formId: FORM_IDS[ACTIVE_FORM], questionCount: QUESTION_COUNT, writtenItems: WRITTEN_ITEMS, schoolName: 'مدرسة <التجربة> & "وِساع"' });
const norm = layoutPositions({ questionCount: QUESTION_COUNT, writtenItems: WRITTEN_ITEMS });
const circles = [...svg.matchAll(/<circle class="omr-bubble" cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"[^>]*data-role="(\w+)"([^>]*)\/>/g)].map(m => ({ cx: +m[1], cy: +m[2], r: +m[3], role: m[4], attrs: m[5] }));
const expectedBubbles = [
  ...norm.formCode.map(b => ({ role: 'form', ...b })),
  ...norm.studentNumber.map(b => ({ role: 'student', ...b })),
  ...norm.writtenItems.flatMap(w => w.scores.map(s => ({ role: 'written', ...s }))),
  ...norm.questions.flatMap(q => q.options.map(o => ({ role: 'answer', ...o }))),
];
let svgMaxErrMm = 0;
const svgMatch = circles.length === expectedBubbles.length && expectedBubbles.every((b, i) => {
  const c = circles[i];
  const err = Math.max(Math.abs(c.cx - b.x * 210), Math.abs(c.cy - b.y * 297));
  svgMaxErrMm = Math.max(svgMaxErrMm, err);
  return c.role === b.role && err < 0.02 && Math.abs(c.r - norm.bubbleRadius.mm) < 1e-9;
});
const svgEscaped = svg.includes('مدرسة &lt;التجربة&gt; &amp; &quot;وِساع&quot;') && !svg.includes('<التجربة>');
check(svgMatch, `svg: drawn bubbles do not match layoutPositions (${circles.length} vs ${expectedBubbles.length}, max err ${svgMaxErrMm})`);
check(svgEscaped, 'svg: text not escaped');
check(svg.includes('class="omr-fiducial"') && (svg.match(/class="omr-fiducial"/g) || []).length === 4, 'svg: 4 fiducials missing');
const svgPath = resolve(EVIDENCE_DIR, 'omr-sheet-v1-sample.svg');
writeFileSync(svgPath, svg, 'utf8');

// ---------------------------------------------------------------------------
// Evidence PNGs (< 1 MB each)
// ---------------------------------------------------------------------------
const evidence = [];
for (const [name, file] of [['clean', 'sample-clean.png'], ['rotated_plus3_shadow_noise', 'sample-rotated-shadow.png'], ['weak_light_mark', 'sample-ambiguous-weak-mark.png']]) {
  if (!pngCache[name]) { check(false, `evidence ${file}: scenario ${name} not run (OMR_ONLY filter)`); continue; }
  let img = pngCache[name].img;
  let note = 'exact test image (re-encoded with adaptive filters)';
  let bytes = encodePng({ width: img.width, height: img.height, data: img.gray, filterMode: 'adaptive', level: 9 });
  if (bytes.length >= 1_000_000) { img = downscale2(img); bytes = encodePng({ width: img.width, height: img.height, data: img.gray, filterMode: 'adaptive', level: 9 }); note = '2× downscaled copy of the test image (size limit)'; }
  const p = resolve(EVIDENCE_DIR, file);
  writeFileSync(p, bytes);
  const roundTrip = await decodePng(bytes);
  const reread = readOmrSheet(roundTrip, { questionCount: QUESTION_COUNT, writtenItems: WRITTEN_ITEMS });
  evidence.push({ scenario: name, path: relative(ROOT, p).replace(/\\/g, '/'), bytes: bytes.length, width: img.width, height: img.height, sha256: createHash('sha256').update(bytes).digest('hex'), note, rereadOk: reread.ok, rereadAmbiguities: reread.ok ? reread.ambiguities.length : null });
  check(bytes.length < 1_000_000, `evidence ${file} >= 1MB`);
}

// ---------------------------------------------------------------------------
// Receipt
// ---------------------------------------------------------------------------
const fileHash = p => createHash('sha256').update(readFileSync(resolve(ROOT, p))).digest('hex');
const totalConfidentWrong = results.reduce((a, r) => a + (r.confidentWrong || 0), 0);
check(totalConfidentWrong === 0, `total confident-wrong reads = ${totalConfidentWrong}`);
const receipt = {
  check: 'wisaa-omr-image-pipeline',
  generatedAt: new Date().toISOString(),
  node: process.version,
  pass: failures.length === 0,
  failures,
  evidenceClass: 'software_synthetic_only',
  modules: ['cloudflare/published81/wisaa/omr-sheet.mjs', 'cloudflare/published81/wisaa/omr-image.mjs', 'cloudflare/published81/wisaa/grading-engine.mjs', 'scripts/check-wisaa-omr.mjs'].map(p => ({ path: p, sha256: fileHash(p) })),
  layout: { version: OMR_LAYOUT_V1.version, questionCount: QUESTION_COUNT, writtenItems: WRITTEN_ITEMS, bubbleRadiusMm: OMR_LAYOUT_V1.bubbleRadiusMm },
  thresholds: OMR_THRESHOLDS,
  groundTruth: { formCode: ACTIVE_FORM, formId: FORM_IDS[ACTIVE_FORM], studentNumber: STUDENT_NUMBER, objectiveExpected: EXPECTED_OBJECTIVE, writtenExpected: EXPECTED_WRITTEN, totalExpected: EXPECTED_TOTAL, totalPossible: QUESTION_COUNT + 33, wrongSlots: [...wrongSlots].sort((a, b) => a - b) },
  rasterizer: { dpi: 150, size: '1240x1754', pencilGray: PENCIL, printInkGray: PRINT_INK, paperGray: PAPER, notes: 'procedural page model in mm, analytic anti-aliasing, graphite texture, irregular mark edges; PNG rows cycle filter types 0..4' },
  totals: { scenarios: results.length, totalConfidentWrong, decoderTests: decoderTests.filter(t => t.pass).length + '/' + decoderTests.length, svgBubblesMatched: svgMatch, svgMaxErrMm },
  scenarios: results,
  decoderTests,
  svg: { path: relative(ROOT, svgPath).replace(/\\/g, '/'), bubbles: circles.length, matchesLayoutPositions: svgMatch, textEscaped: svgEscaped },
  evidence,
  limitations: [
    'Synthetic images only: every sheet was rasterized procedurally by this script. No real phone camera capture, scanner output or printed paper was used; real-world accuracy is NOT measured here.',
    'Distortions are simulated (rotation, projective keystone/scale, 3x3 blur, multiplicative shadow gradient, gaussian noise, contrast compression, cut corner, mirror). Motion blur, glare/specular highlights, paper curl/folds, JPEG artefacts and real graphite reflectance are not simulated.',
    'Arabic handwriting OCR is NOT in scope. OMR reads only shaded bubbles; written answers are graded by the teacher, who shades the score bubbles that the reader then records.',
    'Only 8-bit non-interlaced PNG is decoded (no JPEG/HEIC); phone uploads must be converted to PNG client-side or by another component.',
    'processOmrStrip does not see student-number ambiguities; toStripInput sets studentId null and exposes them under strip.omr.studentNumberIssues for the API layer to enforce.',
    'processOmrStrip converts earnedPoints with Number(), so null would silently become 0; toStripInput therefore passes the string sentinel "written_score_unclear" for unreadable teacher scores (routes to invalid_written_mark review).',
    'Thresholds were tuned on this synthetic set only and need calibration against authenticated school scans before use with real students.',
  ],
};
writeFileSync(RECEIPT_PATH, JSON.stringify(receipt, null, 2), 'utf8');

const table = results.map(r => ({ scenario: r.scenario, read: r.readOk === false ? r.error : (r.readOk ? 'ok' : '-'), acc: r.questionAccuracy, bubbleAcc: r.bubbleAccuracy, confWrong: r.confidentWrong, ambiguous: r.ambiguousCount, grading: r.processOmrStrip ?? (r.secondIdempotentDuplicate ? 'idempotentDuplicate' : ''), total: r.totalEarned, readMs: r.readMs }));
console.table(table);
console.log(`receipt: ${RECEIPT_PATH}`);
if (failures.length) { console.error('FAIL\n' + failures.map(f => ' - ' + f).join('\n')); process.exit(1); }
console.log('PASS');
