// Wisa'a (وِساع) OMR image pipeline.
// Pure ESM: no platform imports. Works in Cloudflare Workers and Node 22+
// (uses DecompressionStream('deflate'), Blob/Response and crypto.subtle).
//
// Scope: reads SHADED BUBBLES only (answers, form code, key flag, student number
// and teacher-shaded written scores). It does not read handwriting.

import { OMR_LAYOUT_V1, OMR_KEY_CODE, OMR_FORM_CODES, layoutPositionsMm } from './omr-sheet.mjs';

export const OMR_READER_VERSION = 'wisaa-omr-reader-v1';

// Decision thresholds on the normalized fill value
//   f' = (bubbleDarkness - emptyBubbleBaseline) / (fiducialInk - emptyBubbleBaseline)
export const OMR_THRESHOLDS = Object.freeze({
  filled: 0.42,
  blank: 0.18,
  confidentMin: 0.75, // same default as processOmrStrip(minConfidence)
  minContrast: 0.12,
});

export const OMR_TF_CODING = Object.freeze({trueIndex: 0, falseIndex: 1, trueCode: 'ص', falseCode: 'خ', trueEn: 'T', falseEn: 'F', trueBubble: 'أ', falseBubble: 'ب', legendAr: 'ص/T = أ · خ/F = ب'});
export const OMR_MANUAL_EXCLUDED_TYPES = Object.freeze('essay,written,guided_writing,rewrite,oral,practical,letter_tracing,manual_rubric'.split(','));
const OMR_MANUAL_EXCLUDED_SET = new Set(OMR_MANUAL_EXCLUDED_TYPES);
const TF_T = new Set('0,أ,ا,a,t,true,ص,صح,صواب,opt_1'.split(','));
const TF_F = new Set('1,ب,b,f,false,خ,خطأ,خطا,opt_2'.split(','));
export const normalizeOmrTfChoice = v => (v === true || v === 0 || TF_T.has(String(v ?? '').trim().toLowerCase()))
  ? {index: 0, code: 'ص', codeEn: 'T', bubble: 'أ'}
  : (v === false || v === 1 || TF_F.has(String(v ?? '').trim().toLowerCase()))
    ? {index: 1, code: 'خ', codeEn: 'F', bubble: 'ب'}
    : null;

const omrError = (code, extra = {}) => Object.assign(new Error(code), { code, ...extra });

// ---------------------------------------------------------------------------
// Hashing
// ---------------------------------------------------------------------------
export async function sha256Hex(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

// ---------------------------------------------------------------------------
// PNG decoding
// ---------------------------------------------------------------------------
const PNG_SIG = [137, 80, 78, 71, 13, 10, 26, 10];
const MAX_PIXELS = 12_000_000;
let CRC_TABLE = null;
function crc32(bytes, start, end) {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function inflateZlib(bytes, maxOut) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxOut) {
        await reader.cancel();
        throw omrError('png_decompressed_too_large', { maxOut });
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.byteLength; }
  return out;
}

/**
 * Decode an 8-bit, non-interlaced PNG (grayscale, gray+alpha, RGB, RGBA) to
 * 8-bit luminance. Alpha is composited over white paper.
 */
export async function decodePng(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length < 8 || PNG_SIG.some((v, i) => b[i] !== v)) throw omrError('png_bad_signature');
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let pos = 8;
  let ihdr = null;
  const idat = [];
  let idatLen = 0;
  let sawEnd = false;
  while (pos + 12 <= b.length) {
    const len = view.getUint32(pos);
    const type = String.fromCharCode(b[pos + 4], b[pos + 5], b[pos + 6], b[pos + 7]);
    const dataStart = pos + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > b.length) throw omrError('png_truncated');
    const crc = view.getUint32(dataEnd);
    if (crc32(b, pos + 4, dataEnd) !== crc) throw omrError('png_crc_mismatch', { chunk: type });
    if (type === 'IHDR') {
      ihdr = {
        width: view.getUint32(dataStart),
        height: view.getUint32(dataStart + 4),
        bitDepth: b[dataStart + 8],
        colorType: b[dataStart + 9],
        compression: b[dataStart + 10],
        filter: b[dataStart + 11],
        interlace: b[dataStart + 12],
      };
    } else if (type === 'IDAT') {
      idat.push(b.subarray(dataStart, dataEnd));
      idatLen += len;
    } else if (type === 'IEND') {
      sawEnd = true;
      break;
    }
    pos = dataEnd + 4;
  }
  if (!ihdr) throw omrError('png_missing_ihdr');
  if (!sawEnd || idat.length === 0) throw omrError('png_truncated');
  const { width, height, bitDepth, colorType, interlace } = ihdr;
  if (!width || !height) throw omrError('png_bad_dimensions');
  if (width * height > MAX_PIXELS) throw omrError('png_too_large', { width, height });
  if (colorType === 3) throw omrError('png_palette_unsupported');
  if (bitDepth !== 8) throw omrError('png_bit_depth_unsupported', { bitDepth });
  if (interlace !== 0) throw omrError('png_interlaced_unsupported');
  if (ihdr.compression !== 0 || ihdr.filter !== 0) throw omrError('png_bad_header');
  const channelsByType = { 0: 1, 2: 3, 4: 2, 6: 4 };
  const ch = channelsByType[colorType];
  if (!ch) throw omrError('png_color_type_unsupported', { colorType });

  const compressed = new Uint8Array(idatLen);
  let off = 0;
  for (const part of idat) { compressed.set(part, off); off += part.length; }
  const stride = width * ch;
  const expectedRaw = height * (stride + 1);
  let raw;
  try { raw = await inflateZlib(compressed, expectedRaw); } catch (e) { if (e?.code === 'png_decompressed_too_large') throw e; throw omrError('png_inflate_failed'); }

  if (raw.length < expectedRaw) throw omrError('png_truncated');
  const bpp = ch;
  let prev = new Uint8Array(stride);
  let cur = new Uint8Array(stride);
  const gray = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    const ft = raw[rowStart];
    const src = raw.subarray(rowStart + 1, rowStart + 1 + stride);
    switch (ft) {
      case 0: cur.set(src); break;
      case 1: for (let i = 0; i < stride; i++) cur[i] = (src[i] + (i >= bpp ? cur[i - bpp] : 0)) & 255; break;
      case 2: for (let i = 0; i < stride; i++) cur[i] = (src[i] + prev[i]) & 255; break;
      case 3: for (let i = 0; i < stride; i++) cur[i] = (src[i] + (((i >= bpp ? cur[i - bpp] : 0) + prev[i]) >> 1)) & 255; break;
      case 4:
        for (let i = 0; i < stride; i++) {
          const a = i >= bpp ? cur[i - bpp] : 0;
          const bb = prev[i];
          const c = i >= bpp ? prev[i - bpp] : 0;
          const p = a + bb - c;
          const pa = Math.abs(p - a), pb = Math.abs(p - bb), pc = Math.abs(p - c);
          const pr = pa <= pb && pa <= pc ? a : pb <= pc ? bb : c;
          cur[i] = (src[i] + pr) & 255;
        }
        break;
      default: throw omrError('png_bad_filter_type', { row: y, filterType: ft });
    }
    const o = y * width;
    if (ch === 1) gray.set(cur, o);
    else if (ch === 2) for (let x = 0; x < width; x++) { const g = cur[2 * x], a = cur[2 * x + 1]; gray[o + x] = Math.round((g * a + 255 * (255 - a)) / 255); }
    else if (ch === 3) for (let x = 0; x < width; x++) gray[o + x] = Math.round(0.299 * cur[3 * x] + 0.587 * cur[3 * x + 1] + 0.114 * cur[3 * x + 2]);
    else for (let x = 0; x < width; x++) {
      const l = 0.299 * cur[4 * x] + 0.587 * cur[4 * x + 1] + 0.114 * cur[4 * x + 2];
      const a = cur[4 * x + 3];
      gray[o + x] = Math.round((l * a + 255 * (255 - a)) / 255);
    }
    const t = prev; prev = cur; cur = t;
  }
  return { width, height, gray, colorType, bitDepth };
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------
function solveLinear(A, rhs) {
  const n = rhs.length;
  const M = A.map((row, i) => [...row, rhs[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-12) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      if (f === 0) continue;
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/** Homography h (row-major 3×3, h[8]=1) mapping src[i] -> dst[i] for 4 points. */
export function solveHomography(src, dst) {
  const A = [];
  const rhs = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i];
    const [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); rhs.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); rhs.push(v);
  }
  const s = solveLinear(A, rhs);
  return s ? [...s, 1] : null;
}

export function applyHomography(h, x, y) {
  const w = h[6] * x + h[7] * y + h[8];
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
}

// ---------------------------------------------------------------------------
// Illumination normalization: darkness = 1 - gray / localPaperWhite
// Paper white is estimated per block (90th percentile), then a grey-scale
// dilation removes ink (fiducials, filled bubbles) and a box blur smooths it.
// Division removes shadows / uneven light multiplicatively.
// ---------------------------------------------------------------------------
function darknessMap(gray, w, h) {
  const B = Math.max(8, Math.round(Math.min(w, h) / 40));
  const gw = Math.ceil(w / B);
  const gh = Math.ceil(h / B);
  let grid = new Float32Array(gw * gh);
  const hist = new Uint32Array(256);
  for (let by = 0; by < gh; by++) {
    for (let bx = 0; bx < gw; bx++) {
      hist.fill(0);
      const x0 = bx * B, y0 = by * B, x1 = Math.min(w, x0 + B), y1 = Math.min(h, y0 + B);
      let n = 0;
      for (let y = y0; y < y1; y++) { const o = y * w; for (let x = x0; x < x1; x++) { hist[gray[o + x]]++; n++; } }
      const target = n * 0.9;
      let acc = 0, v = 0;
      for (; v < 256; v++) { acc += hist[v]; if (acc >= target) break; }
      grid[by * gw + bx] = Math.max(8, v);
    }
  }
  const pass = (src, radius, op) => {
    const tmp = new Float32Array(gw * gh);
    const dst = new Float32Array(gw * gh);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      let a = op === 'max' ? 0 : 0, n = 0;
      for (let k = -radius; k <= radius; k++) { const xx = x + k; if (xx < 0 || xx >= gw) continue; const v = src[y * gw + xx]; if (op === 'max') a = Math.max(a, v); else { a += v; n++; } }
      tmp[y * gw + x] = op === 'max' ? a : a / n;
    }
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      let a = 0, n = 0;
      for (let k = -radius; k <= radius; k++) { const yy = y + k; if (yy < 0 || yy >= gh) continue; const v = tmp[yy * gw + x]; if (op === 'max') a = Math.max(a, v); else { a += v; n++; } }
      dst[y * gw + x] = op === 'max' ? a : a / n;
    }
    return dst;
  };
  grid = pass(grid, 2, 'max');
  grid = pass(grid, 2, 'mean');
  const dark = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let gy = (y + 0.5) / B - 0.5; if (gy < 0) gy = 0; if (gy > gh - 1) gy = gh - 1;
    const y0 = Math.floor(gy), y1 = Math.min(gh - 1, y0 + 1), fy = gy - y0;
    for (let x = 0; x < w; x++) {
      let gx = (x + 0.5) / B - 0.5; if (gx < 0) gx = 0; if (gx > gw - 1) gx = gw - 1;
      const x0 = Math.floor(gx), x1 = Math.min(gw - 1, x0 + 1), fx = gx - x0;
      const bg = (grid[y0 * gw + x0] * (1 - fx) + grid[y0 * gw + x1] * fx) * (1 - fy) + (grid[y1 * gw + x0] * (1 - fx) + grid[y1 * gw + x1] * fx) * fy;
      let d = 1 - gray[y * w + x] / bg;
      if (d < 0) d = 0; else if (d > 1) d = 1;
      dark[y * w + x] = Math.round(d * 255);
    }
  }
  return dark;
}

function sampleDark(dark, w, h, x, y) {
  if (!(x >= 0 && y >= 0 && x <= w - 1 && y <= h - 1)) return NaN;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
  const fx = x - x0, fy = y - y0;
  const v = (dark[y0 * w + x0] * (1 - fx) + dark[y0 * w + x1] * fx) * (1 - fy) + (dark[y1 * w + x0] * (1 - fx) + dark[y1 * w + x1] * fx) * fy;
  return v / 255;
}

// ---------------------------------------------------------------------------
// Fiducial detection (dark square blob per image corner window)
// ---------------------------------------------------------------------------
function findCornerBlob(dark, w, h, corner) {
  const win = Math.round(0.22 * Math.min(w, h));
  const x0 = corner === 'tl' || corner === 'bl' ? 0 : w - win;
  const y0 = corner === 'tl' || corner === 'tr' ? 0 : h - win;
  const ww = win, wh = win;
  const hist = new Uint32Array(256);
  for (let y = 0; y < wh; y++) for (let x = 0; x < ww; x++) hist[dark[(y0 + y) * w + x0 + x]]++;
  const target = ww * wh * 0.995;
  let acc = 0, p995 = 0;
  for (; p995 < 256; p995++) { acc += hist[p995]; if (acc >= target) break; }
  const thr = Math.max(Math.round(0.2 * 255), Math.round(0.55 * p995));
  const label = new Int32Array(ww * wh);
  const minDim = Math.min(w, h);
  const minArea = (0.012 * minDim) ** 2;
  const maxArea = (0.09 * minDim) ** 2;
  const cx = corner === 'tl' || corner === 'bl' ? 0 : w;
  const cy = corner === 'tl' || corner === 'tr' ? 0 : h;
  const stack = [];
  let best = null;
  const cands = [];
  let next = 0;
  for (let sy = 0; sy < wh; sy++) {
    for (let sx = 0; sx < ww; sx++) {
      const si = sy * ww + sx;
      if (label[si] || dark[(y0 + sy) * w + x0 + sx] < thr) continue;
      next++;
      label[si] = next;
      stack.push(si);
      let area = 0, sumX = 0, sumY = 0, sumXX = 0, sumYY = 0, sumD = 0, touches = false;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      const pix = [];
      while (stack.length) {
        const i = stack.pop();
        const px = i % ww, py = (i - px) / ww;
        area++; sumX += px; sumY += py; sumXX += px * px; sumYY += py * py; sumD += dark[(y0 + py) * w + x0 + px];
        if (px < minX) minX = px; if (px > maxX) maxX = px; if (py < minY) minY = py; if (py > maxY) maxY = py;
        if (px === 0 || py === 0 || px === ww - 1 || py === wh - 1) touches = true;
        if (area <= maxArea + 1) pix.push(px, py);
        for (let q = 0; q < 4; q++) {
          let j;
          if (q === 0) { if (px === 0) continue; j = i - 1; }
          else if (q === 1) { if (px === ww - 1) continue; j = i + 1; }
          else if (q === 2) { if (py === 0) continue; j = i - ww; }
          else { if (py === wh - 1) continue; j = i + ww; }
          if (label[j]) continue;
          const jx = j % ww, jy = (j - jx) / ww;
          if (dark[(y0 + jy) * w + x0 + jx] < thr) continue;
          label[j] = next;
          stack.push(j);
        }
      }
      if (touches || area < minArea || area > maxArea) continue;
      const mx = sumX / area, my = sumY / area;
      const polar = (sumXX / area - mx * mx) + (sumYY / area - my * my); // J / area
      let maxD2 = 0;
      for (let k = 0; k < pix.length; k += 2) { const dx = pix[k] - mx, dy = pix[k + 1] - my; const d2 = dx * dx + dy * dy; if (d2 > maxD2) maxD2 = d2; }
      const squareness = area / maxD2; // square ≈ 2.0, disc ≈ 3.14
      const compact = area / polar;    // filled square ≈ 6.0, filled disc ≈ 6.28, hollow shapes lower
      const bw = maxX - minX + 1, bh = maxY - minY + 1;
      const aspect = bw / bh;
      if (squareness < 1.55 || squareness > 2.55 || compact < 5.0 || aspect < 0.6 || aspect > 1.65) continue;
      const gx = x0 + mx + 0.5, gy = y0 + my + 0.5;
      const dist = Math.hypot(gx - cx, gy - cy);
      const cand = { x: gx, y: gy, areaPx: area, meanDark: sumD / area / 255, squareness: Number(squareness.toFixed(3)), dist };
      cands.push(cand);
    }
  }
  if (!cands.length) return null;
  // Printed fiducials are the darkest solid squares; discard paler blobs
  // (background texture islands, pencil marks) before picking the one
  // nearest to the image corner.
  const maxDark = Math.max(...cands.map(c => c.meanDark));
  for (const c of cands) if (c.meanDark >= 0.8 * maxDark && (!best || c.dist < best.dist)) best = c;
  return best;
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------
const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const round3 = v => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);
function median(arr) {
  if (!arr.length) return NaN;
  const s = Float64Array.from(arr).sort();
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function decideGroup(fills, noisePenalty) {
  const T = OMR_THRESHOLDS;
  const idx = fills.map((f, i) => i).sort((a, b) => fills[b] - fills[a]);
  const filled = idx.filter(i => fills[i] >= T.filled);
  const weak = idx.filter(i => fills[i] > T.blank && fills[i] < T.filled);
  const top = fills[idx[0]];
  const second = idx.length > 1 ? fills[idx[1]] : 0;
  if (filled.length === 0 && weak.length === 0) {
    return { status: 'blank', selected: [], confidence: round3((0.5 + 0.5 * clamp01((T.blank - top) / T.blank)) * noisePenalty) };
  }
  if (filled.length === 1 && weak.length === 0) {
    const mTop = clamp01((top - T.filled) / 0.25);
    const mSecond = clamp01((T.blank - second) / T.blank);
    return { status: 'filled', selected: [filled[0]], confidence: round3((0.5 + 0.5 * Math.min(mTop, mSecond)) * noisePenalty) };
  }
  if (filled.length === 1 && weak.length >= 1) {
    // A clear mark plus a faint one (eraser residue or a light extra mark).
    const sep = clamp01((top - fills[weak[0]]) / 0.6);
    return { status: 'weak_second', selected: [filled[0]], weakAlso: weak, confidence: round3(Math.min(0.5, 0.25 + 0.25 * sep) * noisePenalty) };
  }
  if (filled.length === 0) {
    return { status: 'weak', selected: weak, confidence: round3(0.5 * clamp01((top - T.blank) / (T.filled - T.blank)) * noisePenalty) };
  }
  const lowest = Math.min(...filled.map(i => fills[i]));
  return { status: 'multiple', selected: filled, confidence: round3((0.5 + 0.5 * clamp01((lowest - T.filled) / 0.25)) * noisePenalty) };
}

function inkSamplePoints(rMm) {
  const pts = [[0, 0]];
  const rings = [[0.2, 6], [0.4, 12], [0.6, 18]];
  for (const [f, n] of rings) for (let k = 0; k < n; k++) { const a = (2 * Math.PI * k) / n + f; pts.push([Math.cos(a) * f * rMm, Math.sin(a) * f * rMm]); }
  return pts;
}

/**
 * Read a grayscale page image.
 * @returns {{ok:boolean, error?:string, ...}}
 */
export function readOmrSheet(image, { questionCount = 60, writtenItems = [], questionMeta = [], layout = OMR_LAYOUT_V1 } = {}) {
  const started = Date.now();
  const { gray, width: w, height: h } = image || {};
  if (!gray || !w || !h || gray.length !== w * h) return { ok: false, error: 'invalid_image' };
  if (Math.min(w, h) < 400) return { ok: false, error: 'image_too_small', detail: 'min side must be ≥ 400 px (≈ 50 DPI on A4)' };
  const P = layoutPositionsMm({ questionCount, writtenItems, layout });
  const PW = layout.pageMm.width, PH = layout.pageMm.height;
  const dark = darknessMap(gray, w, h);

  const corners = ['tl', 'tr', 'br', 'bl'];
  const found = corners.map(c => findCornerBlob(dark, w, h, c));
  const fiducialsOut = found.map((f, i) => (f ? { corner: corners[i], x: round3(f.x), y: round3(f.y), areaPx: f.areaPx, meanDark: round3(f.meanDark) } : { corner: corners[i], missing: true }));
  if (found.some(f => !f)) {
    return { ok: false, error: 'fiducials_not_found', detail: 'missing_corner_blob', fiducials: fiducialsOut, readerVersion: OMR_READER_VERSION };
  }
  const areas = found.map(f => f.areaPx);
  if (Math.max(...areas) > 3.5 * Math.min(...areas)) {
    return { ok: false, error: 'fiducials_not_found', detail: 'inconsistent_blob_sizes', fiducials: fiducialsOut, readerVersion: OMR_READER_VERSION };
  }

  const inkRef = median(found.map(f => f.meanDark));
  const layoutFid = P.fiducials.map(f => [f.x / PW, f.y / PH]); // tl,tr,br,bl
  const toImg = (H, xmm, ymm) => applyHomography(H, xmm / PW, ymm / PH);
  const dAt = (H, xmm, ymm) => { const [u, v] = toImg(H, xmm, ymm); return sampleDark(dark, w, h, u, v); };

  // Try the 4 cyclic corner assignments (0°, 90°, 180°, 270° captures).
  // Mirrored captures cannot satisfy the asymmetric orientation bar check.
  let chosen = null;
  const attempts = [];
  for (let k = 0; k < 4; k++) {
    const dst = layoutFid.map((_, i) => [found[(i + k) % 4].x, found[(i + k) % 4].y]);
    const H = solveHomography(layoutFid, dst);
    if (!H) { attempts.push({ rotation: k * 90, valid: false, reason: 'singular' }); continue; }
    const fs = P.fiducialSizeMm;
    let inside = 0, insideN = 0, ringBad = 0;
    for (const f of P.fiducials) {
      for (const dx of [-0.35, 0, 0.35]) for (const dy of [-0.35, 0, 0.35]) {
        const v = dAt(H, f.x + dx * fs, f.y + dy * fs);
        insideN++;
        if (v >= 0.5 * inkRef) inside++;
      }
      for (const [dx, dy] of [[-7, -7], [0, -7], [7, -7], [-7, 0], [7, 0], [-7, 7], [0, 7], [7, 7]]) {
        const v = dAt(H, f.x + dx, f.y + dy);
        if (!(v <= 0.35 * inkRef)) ringBad++;
      }
    }
    const om = P.orientationMark;
    const barPts = [-8, -4, 0, 4, 8].map(dx => [om.x + dx, om.y]);
    const mirrors = [[PW - om.x, om.y], [om.x, PH - om.y], [PW - om.x, PH - om.y]];
    const bar = Math.min(...barPts.map(([x, y]) => dAt(H, x, y)));
    const mirrorMax = Math.max(...mirrors.flatMap(([mx, my]) => [-8, 0, 8].map(dx => dAt(H, mx + dx, my))));
    const valid = inside === insideN && ringBad <= 1 && bar >= 0.5 * inkRef && mirrorMax <= 0.3 * inkRef;
    attempts.push({ rotation: k * 90, valid, fiducialInterior: `${inside}/${insideN}`, ringBad, bar: round3(bar), mirrorMax: round3(mirrorMax) });
    if (valid && !chosen) chosen = { H, k };
  }
  if (!chosen) {
    return { ok: false, error: 'fiducials_not_found', detail: 'geometry_or_orientation_validation_failed', fiducials: fiducialsOut, attempts, readerVersion: OMR_READER_VERSION };
  }
  const { H } = chosen;

  // Ink reference: fiducial interiors through the homography.
  const inkSamples = [];
  for (const f of P.fiducials) for (const dx of [-2.5, 0, 2.5]) for (const dy of [-2.5, 0, 2.5]) inkSamples.push(dAt(H, f.x + dx, f.y + dy));
  const ink = median(inkSamples);

  // Measure every bubble (inner disc only, away from the printed outline).
  const offs = inkSamplePoints(P.bubbleRadiusMm);
  const measure = (xmm, ymm) => {
    let s = 0, n = 0;
    for (const [dx, dy] of offs) { const v = dAt(H, xmm + dx, ymm + dy); if (Number.isFinite(v)) { s += v; n++; } }
    return n === offs.length ? s / n : NaN;
  };
  const formRaw = P.formCode.map(b => measure(b.x, b.y));
  const studentRaw = P.studentNumber.map(b => measure(b.x, b.y));
  const qRaw = P.questions.map(q => q.options.map(o => measure(o.x, o.y)));
  const wRaw = P.writtenItems.map(it => it.scores.map(s => measure(s.x, s.y)));
  const all = [...formRaw, ...studentRaw, ...qRaw.flat(), ...wRaw.flat()];
  if (all.some(v => !Number.isFinite(v))) {
    return { ok: false, error: 'bubbles_outside_image', fiducials: fiducialsOut, readerVersion: OMR_READER_VERSION };
  }
  const baseline = median(all);
  const range = ink - baseline;
  const skewDeg = (() => {
    const [ax, ay] = toImg(H, P.fiducials[0].x, P.fiducials[0].y);
    const [bx, by] = toImg(H, P.fiducials[1].x, P.fiducials[1].y);
    return round3((Math.atan2(by - ay, bx - ax) * 180) / Math.PI);
  })();
  if (!(range >= OMR_THRESHOLDS.minContrast)) {
    return { ok: false, error: 'low_contrast', fiducials: fiducialsOut, quality: { skewDeg, contrast: round3(range) }, readerVersion: OMR_READER_VERSION };
  }
  const norm = v => (v - baseline) / range;
  const nAll = all.map(norm);
  const emptyish = nAll.filter(v => v < OMR_THRESHOLDS.blank);
  const med0 = median(emptyish);
  const noiseSigma = 1.4826 * median(emptyish.map(v => Math.abs(v - med0)));
  const noisePenalty = clamp01(1 - Math.max(0, noiseSigma - 0.03) * 6);

  const ambiguities = [];

  // Form code letters + KEY bubble.
  const formN = formRaw.map(norm);
  const letterDecision = decideGroup(formN.slice(0, OMR_FORM_CODES.length), noisePenalty);
  const keyF = formN[OMR_FORM_CODES.length];
  let formCode = null;
  if (letterDecision.status === 'filled' && letterDecision.confidence >= OMR_THRESHOLDS.confidentMin) formCode = OMR_FORM_CODES[letterDecision.selected[0]];
  else ambiguities.push({ kind: 'form_code', issue: `form_code_${letterDecision.status}`, confidence: letterDecision.confidence });
  let isAnswerKeySheet = false;
  let keyBubbleUnclear = false;
  if (keyF >= OMR_THRESHOLDS.filled) isAnswerKeySheet = true;
  else if (keyF > OMR_THRESHOLDS.blank) { keyBubbleUnclear = true; ambiguities.push({ kind: 'key', issue: 'key_bubble_weak', fill: round3(keyF) }); }

  // Student number.
  const studentN = studentRaw.map(norm);
  const digits = [];
  const studentNumberIssues = [];
  for (let c = 0; c < 6; c++) {
    const colF = studentN.slice(c * 10, c * 10 + 10);
    const d = decideGroup(colF, noisePenalty);
    if (d.status === 'filled' && d.confidence >= OMR_THRESHOLDS.confidentMin) digits.push(String(d.selected[0]));
    else { digits.push(null); studentNumberIssues.push({ column: c, issue: `digit_${d.status}`, confidence: d.confidence }); }
  }
  const studentNumber = studentNumberIssues.length ? null : digits.join('');
  for (const s of studentNumberIssues) ambiguities.push({ kind: 'student_number', ...s });

  // Answers (with explicit True/False coding & strict exclusion of essay/written items).
  const metaBySlot = new Map();
  for (const qm of (Array.isArray(questionMeta) ? questionMeta : [])) {
    const sl = Number(qm?.bubbleSlot ?? qm?.slot);
    if (Number.isInteger(sl) && sl >= 1) metaBySlot.set(sl, qm);
  }
  const manualGradingSlots = [];
  const marks = P.questions.map((q, qi) => {
    const qm = metaBySlot.get(q.slot);
    const qType = String(qm?.type || '').trim().toLowerCase();
    if (qm && (qm.bubble === false || qm.manual === true || OMR_MANUAL_EXCLUDED_SET.has(qType))) {
      manualGradingSlots.push({ slot: q.slot, questionId: qm.questionId || null, type: qType || 'essay', status: 'manual_grading_required' });
      return {
        slot: q.slot,
        questionType: qType || 'essay',
        excludedFromOmr: true,
        manualGradingRequired: true,
        selected: [],
        confidence: null,
        status: 'manual_grading_required',
        fill: [],
      };
    }
    const f = qRaw[qi].map(norm);
    const d = decideGroup(f, noisePenalty);
    const selected = d.selected.map(i => q.options[i].letter);
    const isTf = qType === 'true_false' || qType === 'tf';
    const m = {
      slot: q.slot,
      selected,
      confidence: d.confidence,
      status: d.status,
      fill: f.map(round3),
      ...(isTf ? { questionType: 'true_false', tfCoding: OMR_TF_CODING } : {}),
    };
    if (d.status === 'multiple') ambiguities.push({ kind: 'question', slot: q.slot, issue: 'multiple_marks', selected, confidence: d.confidence });
    else if (d.status === 'weak') ambiguities.push({ kind: 'question', slot: q.slot, issue: 'weak_mark', selected, confidence: d.confidence });
    else if (d.status === 'weak_second') ambiguities.push({ kind: 'question', slot: q.slot, issue: 'faint_second_mark_or_eraser_residue', selected, faint: d.weakAlso.map(i => q.options[i].letter), confidence: d.confidence });
    else if (d.status === 'filled' && d.confidence < OMR_THRESHOLDS.confidentMin) ambiguities.push({ kind: 'question', slot: q.slot, issue: 'low_margin', selected, confidence: d.confidence });
    else if (isTf && d.status === 'filled') {
      const idx0 = d.selected[0];
      if (idx0 > 1) {
        m.status = 'invalid_tf_option';
        ambiguities.push({ kind: 'question', slot: q.slot, issue: 'invalid_tf_option', selected, confidence: d.confidence });
      } else {
        m.tfSelected = normalizeOmrTfChoice(idx0);
      }
    }
    return m;
  });

  // Teacher-shaded written scores.
  const writtenMarks = P.writtenItems.map((it, k) => {
    const f = wRaw[k].map(norm);
    const d = decideGroup(f, noisePenalty);
    if (d.status === 'filled' && d.confidence >= OMR_THRESHOLDS.confidentMin) {
      return { id: it.id, maxPoints: it.maxPoints, earnedPoints: it.scores[d.selected[0]].score, confidence: d.confidence, fill: f.map(round3) };
    }
    const issue = { id: it.id, maxPoints: it.maxPoints, earnedPoints: null, issue: 'written_score_unclear', reading: d.status, confidence: d.confidence, fill: f.map(round3) };
    ambiguities.push({ kind: 'written', id: it.id, issue: 'written_score_unclear', reading: d.status });
    return issue;
  });

  return {
    ok: true,
    readerVersion: OMR_READER_VERSION,
    layoutVersion: P.version,
    rotationDeg: chosen.k * 90,
    fiducials: fiducialsOut,
    formCode,
    isAnswerKeySheet,
    keyBubbleUnclear,
    studentNumber,
    studentNumberIssues,
    marks,
    writtenMarks,
    manualGradingSlots,
    tfCoding: OMR_TF_CODING,
    ambiguities,
    needsManualReview: ambiguities.length > 0 || manualGradingSlots.length > 0,
    quality: {
      skewDeg,
      contrast: round3(range),
      emptyBaseline: round3(baseline),
      inkReference: round3(ink),
      noiseSigma: round3(noiseSigma),
      noisePenalty: round3(noisePenalty),
      thresholds: { ...OMR_THRESHOLDS },
    },
    timingMs: Date.now() - started,
  };
}

// ---------------------------------------------------------------------------
// Bridge to grading-engine.mjs processOmrStrip()
// ---------------------------------------------------------------------------
export const OMR_UNREADABLE_WRITTEN_SCORE = 'written_score_unclear';

/**
 * Convert a readOmrSheet() result to the processOmrStrip() input shape.
 * Returns null when the read failed (processOmrStrip then refuses with
 * missing_strip_or_key) so a failed read can never be graded as blanks.
 *
 * Safety choices (processOmrStrip only checks formId when it is truthy, and
 * Number(null) === 0):
 *  - unreadable form code / weak KEY bubble -> sentinel formId, which is
 *    blocked as form_version_mismatch instead of skipping the check;
 *  - unclear written score -> earnedPoints is the string 'written_score_unclear'
 *    (Number() -> NaN -> invalid_written_mark -> teacher review), never null/0.
 */
export function toStripInput(readResult, { formIdByCode = {}, pageHash = '' } = {}) {
  if (!readResult || readResult.ok !== true) return null;
  let formId;
  if (readResult.keyBubbleUnclear) formId = '__OMR_KEY_BUBBLE_UNCLEAR__';
  else if (!readResult.formCode) formId = '__OMR_FORM_CODE_UNREADABLE__';
  else formId = formIdByCode[readResult.formCode] || `__OMR_FORM_CODE_UNMAPPED_${readResult.formCode}__`;
  const studentNumber = readResult.studentNumber || null;
  return {
    formId,
    studentId: studentNumber,
    isAnswerKeySheet: readResult.isAnswerKeySheet === true,
    pageHash: pageHash || undefined,
    sheetFingerprint: `${formId}:${studentNumber ?? `unread-${pageHash || 'nohash'}`}`,
    marks: readResult.marks.map(m => ({
      slot: m.slot,
      selected: [...m.selected],
      confidence: m.confidence,
      status: m.status,
      ...(m.questionType ? { questionType: m.questionType } : {}),
      ...(m.excludedFromOmr ? { excludedFromOmr: true, manualGradingRequired: true } : {}),
      ...(m.tfSelected ? { tfSelected: m.tfSelected } : {}),
    })),
    teacherWrittenMarks: readResult.writtenMarks.map(wm => ({
      id: wm.id,
      maxPoints: wm.maxPoints,
      earnedPoints: Number.isFinite(wm.earnedPoints) ? wm.earnedPoints : OMR_UNREADABLE_WRITTEN_SCORE,
    })),
    omr: {
      readerVersion: readResult.readerVersion,
      layoutVersion: readResult.layoutVersion,
      formCode: readResult.formCode,
      keyCode: OMR_KEY_CODE,
      studentNumberIssues: readResult.studentNumberIssues,
      ambiguities: readResult.ambiguities,
      quality: readResult.quality,
    },
  };
}
