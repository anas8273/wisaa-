// Plickers-Style Classroom Camera Answer Cards (R20) — DISTINCT from OMR Bubble Sheets.
// Pure ESM (Cloudflare Workers + Node 22+, zero node: imports).
//
// Encoding geometry (8x8 binary grid surrounded by a white quiet zone):
//   - Outer 1-cell solid black border (row/col 0 and 7 = 1).
//   - Inner 6x6 corners carry asymmetric orientation markers:
//       (1,1)=1, (6,1)=1, (1,6)=1, (6,6)=0  -> uniquely identifies 0°/90°/180°/270° rotation!
//       UP edge -> 0° = أ (0), 90° CW = ب (1), 180° = ج (2), 270° CW = د (3).
//   - Inner 4x4 center (rows 2..5, cols 2..5 = 16 bits):
//       Row 2: d5, d4, d3, d2
//       Row 3: d1, d0, p0, p1
//       Row 4: ~d5, ~d4, ~d3, ~d2   (bitwise complement guard)
//       Row 5: ~d1, ~d0, p2, p3     (parity guard)
//     Any glare, occlusion, blur, or bit-flip breaks complement/parity -> `needs_review` (0 confident-wrong!).

import { WisaaError, newId, sha256Hex, escHtml } from './wisaa-http.mjs';
import { decodePng } from './omr-image.mjs';
import { WISAA_LOGO_MONO_PRINT_SVG } from './brand-assets.mjs';

export const CARD_CHOICE_LETTERS = Object.freeze(['أ', 'ب', 'ج', 'د']);
export const MAX_CLASSROOM_CARDS = 60;

const clip = (v, n) => String(v ?? '').trim().slice(0, n);

function parityBits(cardId) {
  const b = [5, 4, 3, 2, 1, 0].map(k => (cardId >> k) & 1);
  return [
    b[0] ^ b[1] ^ b[2] ^ 1,
    b[3] ^ b[4] ^ b[5] ^ 1,
    b[0] ^ b[2] ^ b[4],
    b[1] ^ b[3] ^ b[5],
  ];
}

/**
 * Generates the deterministic 8x8 binary module matrix (1=black, 0=white) for cardId 1..40.
 */
export function encodeCardMatrix(cardId) {
  const id = Number(cardId);
  if (!Number.isInteger(id) || id < 1 || id > MAX_CLASSROOM_CARDS) {
    throw new WisaaError(400, 'invalid_card_id', `رقم البطاقة يجب أن يكون بين 1 و ${MAX_CLASSROOM_CARDS}.`);
  }
  const m = Array.from({ length: 8 }, () => new Array(8).fill(0));
  // Solid black outer border
  for (let i = 0; i < 8; i++) {
    m[0][i] = 1;
    m[7][i] = 1;
    m[i][0] = 1;
    m[i][7] = 1;
  }
  // Asymmetric inner corners (3 black, 1 white at bottom-right (6,6))
  m[1][1] = 1;
  m[1][6] = 1;
  m[6][1] = 1;
  m[6][6] = 0;

  // Inner edge timing ring (alternating pattern for skew resilience)
  m[1][3] = 1;
  m[3][1] = 1;
  m[6][4] = 1;
  m[4][6] = 1;

  // 4x4 center payload (6 bits + 6 complement bits + 4 parity bits)
  const b = [5, 4, 3, 2, 1, 0].map(k => (id >> k) & 1);
  const p = parityBits(id);
  const center = [
    [b[0], b[1], b[2], b[3]],
    [b[4], b[5], p[0], p[1]],
    [b[0] ^ 1, b[1] ^ 1, b[2] ^ 1, b[3] ^ 1],
    [b[4] ^ 1, b[5] ^ 1, p[2], p[3]],
  ];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      m[r + 2][c + 2] = center[r][c];
    }
  }
  return m;
}

export function rotateMatrixCW(matrix, quarterTurns) {
  const turns = ((quarterTurns % 4) + 4) % 4;
  let cur = matrix.map(r => [...r]);
  const n = cur.length;
  for (let t = 0; t < turns; t++) {
    const next = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        next[c][n - 1 - r] = cur[r][c];
      }
    }
    cur = next;
  }
  return cur;
}

/**
 * Renders printable Arabic RTL classroom answer cards (2 cards per A4 page SVG or single card SVG).
 * Rotating the physical card so letter أ/ب/ج/د is at the top encodes choice 0/1/2/3.
 */
export function renderClassroomCardDeckSvg(rosterInput = [], { title = 'بطاقات الإجابة الصفية بالكاميرا — وِساع', count = 8 } = {}) {
  const roster = Array.isArray(rosterInput) && rosterInput.length
    ? rosterInput.slice(0, MAX_CLASSROOM_CARDS).map((item, idx) => ({
        cardId: Number.isInteger(item?.cardId) && item.cardId >= 1 && item.cardId <= MAX_CLASSROOM_CARDS ? item.cardId : (idx + 1),
        label: clip(typeof item === 'string' ? item : (item?.alias || item?.name || `طالب ${idx + 1}`), 40),
      }))
    : Array.from({ length: Math.max(1, Math.min(MAX_CLASSROOM_CARDS, Number(count) || 8)) }, (_, idx) => ({
        cardId: idx + 1,
        label: `بطاقة رقم ${idx + 1}`,
      }));

  const cols = 2;
  const cardW = 340;
  const cardH = 340;
  const gap = 24;
  const marginX = 48;
  const headerH = 68;
  const rows = Math.ceil(roster.length / cols);
  const totalW = marginX * 2 + cols * cardW + (cols - 1) * gap;
  const totalH = headerH + rows * cardH + Math.max(0, rows - 1) * gap + 48;

  const cardsSvg = roster.map((entry, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const ox = marginX + col * (cardW + gap);
    const oy = headerH + row * (cardH + gap);
    const mat = encodeCardMatrix(entry.cardId);
    const cell = 26;
    const gridSize = cell * 8; // 208
    const gx = ox + Math.round((cardW - gridSize) / 2);
    const gy = oy + Math.round((cardH - gridSize) / 2);

    const rects = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if (mat[r][c] === 1) {
          rects.push(`<rect x="${gx + c * cell}" y="${gy + r * cell}" width="${cell}" height="${cell}" fill="#0f172a"/>`);
        }
      }
    }
    // Edge choice labels positioned discreetly on each side (top=أ, right=ب, bottom=ج, left=د)
    return `<g data-card-id="${entry.cardId}">
      <rect x="${ox}" y="${oy}" width="${cardW}" height="${cardH}" rx="12" fill="#ffffff" stroke="#94a3b8" stroke-dasharray="6 4"/>
      <rect x="${gx - 12}" y="${gy - 12}" width="${gridSize + 24}" height="${gridSize + 24}" fill="#ffffff"/>
      ${rects.join('')}
      <text x="${ox + cardW / 2}" y="${oy + 30}" text-anchor="middle" font-size="22" font-weight="800" fill="#1d4ed8">أ</text>
      <text x="${ox + cardW - 24}" y="${oy + cardH / 2 + 7}" text-anchor="middle" font-size="22" font-weight="800" fill="#1d4ed8">ب</text>
      <text x="${ox + cardW / 2}" y="${oy + cardH - 18}" text-anchor="middle" font-size="22" font-weight="800" fill="#1d4ed8">ج</text>
      <text x="${ox + 24}" y="${oy + cardH / 2 + 7}" text-anchor="middle" font-size="22" font-weight="800" fill="#1d4ed8">د</text>
      <text x="${ox + 16}" y="${oy + 22}" font-size="11" font-weight="700" fill="#475569">#${entry.cardId}</text>
      <text x="${ox + cardW - 16}" y="${oy + 22}" text-anchor="end" font-size="11" fill="#475569">${escHtml(entry.label)}</text>
    </g>`;
  }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}" font-family="'WisaaArabic', Tahoma, 'Noto Sans Arabic', sans-serif">
  <rect width="100%" height="100%" fill="#ffffff"/>
  <text x="${totalW / 2}" y="30" text-anchor="middle" font-size="18" font-weight="800" fill="#0f172a">${escHtml(title)}</text>
  <text x="${totalW / 2}" y="52" text-anchor="middle" font-size="12" fill="#475569">ارفع البطاقة بحيث يكون الحرف المختار (أ / ب / ج / د) في الأعلى — رموز مميزة تمنع كشف الإجابة للزملاء</text>
  ${cardsSvg}
</svg>`;
}

const AR_D = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);

/**
 * Paginated A4 print HTML for classroom camera answer cards (4 cards per A4 page, 2x2 grid,
 * WisaaArabic font, v5.0 monochrome Wisaa logo, configurable 1..60 student count).
 */
export function renderClassroomCardsPrintHtml(rosterInput = [], { title = 'بطاقات الإجابة الصفية بالكاميرا — وِساع', count = 20, origin = '' } = {}) {
  const roster = Array.isArray(rosterInput) && rosterInput.length
    ? rosterInput.slice(0, MAX_CLASSROOM_CARDS).map((item, idx) => ({
        cardId: Number.isInteger(item?.cardId) && item.cardId >= 1 && item.cardId <= MAX_CLASSROOM_CARDS ? item.cardId : (idx + 1),
        label: clip(typeof item === 'string' ? item : (item?.alias || item?.name || `طالب ${AR_D(idx + 1)}`), 40),
      }))
    : Array.from({ length: Math.max(1, Math.min(MAX_CLASSROOM_CARDS, Number(count) || 20)) }, (_, idx) => ({
        cardId: idx + 1,
        label: `بطاقة رقم ${AR_D(idx + 1)}`,
      }));
  const originRaw = String(origin || '').trim().replace(/\/+$/, '');
  const fontBase = /^https?:\/\/[A-Za-z0-9.\-:]+$/.test(originRaw) ? originRaw : '';
  const pages = [];
  for (let i = 0; i < roster.length; i += 4) pages.push(roster.slice(i, i + 4));

  const renderCardSvg = entry => {
    const mat = encodeCardMatrix(entry.cardId);
    const cell = 24;
    const gridSize = cell * 8; // 192
    const W = 310, H = 310;
    const gx = Math.round((W - gridSize) / 2);
    const gy = Math.round((H - gridSize) / 2);
    const rects = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if (mat[r][c] === 1) rects.push(`<rect x="${gx + c * cell}" y="${gy + r * cell}" width="${cell}" height="${cell}" fill="#0a1628"/>`);
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="cc-card-svg" role="img" aria-label="بطاقة إجابة رقم ${entry.cardId}">
      <rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="12" fill="#ffffff" stroke="#64748b" stroke-width="1.5" stroke-dasharray="6 4"/>
      <rect x="${gx - 12}" y="${gy - 12}" width="${gridSize + 24}" height="${gridSize + 24}" fill="#ffffff"/>
      ${rects.join('')}
      <text x="${W / 2}" y="29" text-anchor="middle" font-size="22" font-weight="800" fill="#1d4ed8">أ</text>
      <text x="${W - 22}" y="${H / 2 + 7}" text-anchor="middle" font-size="22" font-weight="800" fill="#1d4ed8">ب</text>
      <text x="${W / 2}" y="${H - 14}" text-anchor="middle" font-size="22" font-weight="800" fill="#1d4ed8">ج</text>
      <text x="22" y="${H / 2 + 7}" text-anchor="middle" font-size="22" font-weight="800" fill="#1d4ed8">د</text>
      <text x="16" y="22" font-size="11.5" font-weight="700" fill="#334155">#${entry.cardId}</text>
      <text x="${W - 16}" y="22" text-anchor="end" font-size="11.5" font-weight="600" fill="#334155">${escHtml(entry.label)}</text>
    </svg>`;
  };

  const pagesHtml = pages.map((chunk, pIdx) => `<section class="cc-page${pIdx === pages.length - 1 ? ' cc-page--last' : ''}">
    <header class="cc-head">
      <div class="cc-brand">${WISAA_LOGO_MONO_PRINT_SVG}</div>
      <div class="cc-titles"><h1>${escHtml(title)}</h1><p>ارفع البطاقة بحيث يكون الحرف المختار (أ / ب / ج / د) في الأعلى — قُصّ على الخط المتقطّع</p></div>
      <div class="cc-pg-num">صفحة ${AR_D(pIdx + 1)} من ${AR_D(pages.length)}</div>
    </header>
    <div class="cc-grid">${chunk.map(e => `<div class="cc-slot" data-card-id="${e.cardId}">${renderCardSvg(e)}</div>`).join('')}</div>
    <footer class="cc-foot"><span>أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي</span><span>إجمالي البطاقات: ${AR_D(roster.length)}</span></footer>
  </section>`).join('\n');

  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escHtml(title)}</title>
<style>
@font-face{font-family:'WisaaArabic';src:url('${fontBase}/fonts/arabic-400.woff2') format('woff2');font-weight:400;font-style:normal;font-display:swap}
@font-face{font-family:'WisaaArabic';src:url('${fontBase}/fonts/arabic-600.woff2') format('woff2');font-weight:600;font-style:normal;font-display:swap}
@font-face{font-family:'WisaaArabic';src:url('${fontBase}/fonts/arabic-700.woff2') format('woff2');font-weight:700;font-style:normal;font-display:swap}
@page{size:A4 portrait;margin:8mm}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#f1f5f9;color:#0a1628;font-family:'WisaaArabic','Segoe UI',Tahoma,sans-serif;letter-spacing:0}
.cc-bar{position:sticky;top:0;z-index:20;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding:10px 16px;background:#0a1628;color:#f8fafc;border-bottom:2px solid #1d4ed8}
.cc-bar-actions{display:flex;align-items:center;gap:8px}
.cc-btn{display:inline-flex;align-items:center;gap:6px;padding:8px 16px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#f8fafc;font:inherit;font-weight:700;font-size:.88rem;text-decoration:none;cursor:pointer}
.cc-btn--primary{background:#1d4ed8;border-color:#1d4ed8;color:#fff}
.cc-page{width:194mm;min-height:278mm;margin:12px auto;padding:6mm 7mm;background:#fff;box-shadow:0 8px 26px rgba(10,22,40,.12);display:flex;flex-direction:column;break-after:page;page-break-after:always}
.cc-page--last{break-after:auto;page-break-after:auto}
.cc-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding-bottom:4mm;margin-bottom:5mm;border-bottom:1.5px solid #cbd5e1}
.cc-brand svg{width:28mm;height:auto;display:block}
.cc-titles{flex:1;text-align:center}
.cc-titles h1{margin:0 0 2px;font-size:13pt;font-weight:700;color:#0a1628}
.cc-titles p{margin:0;font-size:8.5pt;color:#475569}
.cc-pg-num{font-size:8.5pt;font-weight:700;color:#334155;white-space:nowrap}
.cc-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:7mm;flex:1;align-content:start}
.cc-slot{display:flex;align-items:center;justify-content:center;break-inside:avoid}
.cc-card-svg{width:88mm;height:88mm;display:block;font-family:'WisaaArabic','Segoe UI',Tahoma,sans-serif}
.cc-foot{display:flex;justify-content:space-between;align-items:center;margin-top:auto;padding-top:3mm;border-top:1px solid #e2e8f0;font-size:8pt;color:#475569}
@media print{html,body{background:#fff}.cc-bar{display:none!important}.cc-page{width:auto;min-height:278mm;margin:0;padding:0;box-shadow:none}}
</style>
<script src="/wisaa/catalog-sheet.js?v=20261218a" defer></script>
</head>
<body data-auto-print="0">
<header class="cc-bar">
  <div><strong>${escHtml(title)}</strong> · ${AR_D(roster.length)} بطاقة (${AR_D(pages.length)} ${pages.length === 1 ? 'صفحة A4' : pages.length === 2 ? 'صفحتان A4' : 'صفحات A4'})</div>
  <div class="cc-bar-actions"><button type="button" id="sh-print" class="cc-btn cc-btn--primary">طباعة / حفظ PDF</button><a href="/wisaa/grading" class="cc-btn">العودة</a></div>
</header>
${pagesHtml}
</body></html>`;
}

const MAX_CARD_PNG_BYTES = 1024 * 1024;       // 1 MB max per single card PNG
const MAX_BATCH_PNG_BYTES = 6 * 1024 * 1024;  // 6 MB total decoded bytes per scan batch
const MAX_CARD_DIM = 1200;                    // Max width or height before inflation
const MAX_CARD_PIXELS = 1_000_000;            // 1 MP max per card (prevents decompression bomb DoS)

function readPngHeaderDims(bytes) {
  if (!bytes || bytes.length < 24) return null;
  // PNG magic 89 50 4E 47 0D 0A 1A 0A + IHDR chunk at byte 12
  if (bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4E || bytes[3] !== 0x47
    || bytes[4] !== 0x0D || bytes[5] !== 0x0A || bytes[6] !== 0x1A || bytes[7] !== 0x0A
    || bytes[12] !== 0x49 || bytes[13] !== 0x48 || bytes[14] !== 0x44 || bytes[15] !== 0x52) {
    return null;
  }
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: dv.getUint32(16, false), height: dv.getUint32(20, false) };
}

/**
 * Finds candidate square bounding boxes of dark connected components (4-connected).
 * Because the 8x8 solid black outer border is separated from printed letters (أ/ب/ج/د),
 * card numbers, and dashed cut-lines by a white quiet zone, connected-component isolation
 * finds the exact 8x8 card square even when full SVG card chrome is present in the image.
 */
function findCandidateCardBoxes(gray, width, height, thresh) {
  const n = width * height;
  const visited = new Uint8Array(n);
  const queue = new Int32Array(n);
  const boxes = [];

  for (let i = 0; i < n; i++) {
    if (visited[i] || gray[i] >= thresh) continue;
    visited[i] = 1;
    let head = 0, tail = 0;
    queue[tail++] = i;
    let minX = i % width, maxX = minX;
    let minY = (i / width) | 0, maxY = minY;
    let pixels = 0;

    while (head < tail) {
      const idx = queue[head++];
      pixels++;
      const x = idx % width;
      const y = (idx / width) | 0;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      if (x > 0 && !visited[idx - 1] && gray[idx - 1] < thresh) { visited[idx - 1] = 1; queue[tail++] = idx - 1; }
      if (x + 1 < width && !visited[idx + 1] && gray[idx + 1] < thresh) { visited[idx + 1] = 1; queue[tail++] = idx + 1; }
      if (y > 0 && !visited[idx - width] && gray[idx - width] < thresh) { visited[idx - width] = 1; queue[tail++] = idx - width; }
      if (y + 1 < height && !visited[idx + width] && gray[idx + width] < thresh) { visited[idx + width] = 1; queue[tail++] = idx + width; }
    }

    const boxW = maxX - minX + 1;
    const boxH = maxY - minY + 1;
    if (boxW >= 32 && boxH >= 32) {
      const aspect = Math.max(boxW, boxH) / Math.min(boxW, boxH);
      if (aspect <= 1.35) {
        boxes.push({ minX, maxX, minY, maxY, boxW, boxH, area: boxW * boxH, pixels });
      }
    }
  }
  boxes.sort((a, b) => b.area - a.area);
  return boxes;
}

function decodeBoxCandidate(gray, width, height, box, thresh, contrast, roster) {
  const { minX, minY, boxW, boxH } = box;
  const cellW = boxW / 8;
  const cellH = boxH / 8;
  const observed = Array.from({ length: 8 }, () => new Array(8).fill(0));
  const confidences = [];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sx0 = Math.max(0, Math.floor(minX + (c + 0.3) * cellW));
      const sx1 = Math.min(width - 1, Math.ceil(minX + (c + 0.7) * cellW));
      const sy0 = Math.max(0, Math.floor(minY + (r + 0.3) * cellH));
      const sy1 = Math.min(height - 1, Math.ceil(minY + (r + 0.7) * cellH));
      let sum = 0, cnt = 0;
      for (let y = sy0; y <= sy1; y++) {
        for (let x = sx0; x <= sx1; x++) {
          sum += gray[y * width + x];
          cnt++;
        }
      }
      const mean = cnt ? sum / cnt : 255;
      observed[r][c] = mean < thresh ? 1 : 0;
      confidences.push(Math.abs(mean - thresh) / (contrast * 0.5));
    }
  }

  let borderDark = 0;
  for (let i = 0; i < 8; i++) {
    borderDark += observed[0][i] + observed[7][i];
    if (i > 0 && i < 7) borderDark += observed[i][0] + observed[i][7];
  }
  if (borderDark < 26) {
    return { status: 'needs_review', reason: 'border_incomplete', messageAr: 'إطار البطاقة مقطوع أو محجوب جزئيًا؛ أعد المسح.' };
  }

  const corners = [
    { name: 'BR', r: 6, c: 6, choiceIndex: 0, cwBack: 0 },
    { name: 'TR', r: 1, c: 6, choiceIndex: 1, cwBack: 1 },
    { name: 'TL', r: 1, c: 1, choiceIndex: 2, cwBack: 2 },
    { name: 'BL', r: 6, c: 1, choiceIndex: 3, cwBack: 3 },
  ];
  const whiteCorners = corners.filter(k => observed[k.r][k.c] === 0);
  if (whiteCorners.length !== 1) {
    return {
      status: 'needs_review',
      reason: 'ambiguous_orientation',
      messageAr: 'تعذر تحديد اتجاه البطاقة بثقة (زاوية الاتجاه غير واضحة)؛ راجعها يدويًا أو أعد المسح.',
    };
  }
  const orient = whiteCorners[0];
  const normalized = rotateMatrixCW(observed, orient.cwBack);

  if (normalized[1][3] !== 1 || normalized[3][1] !== 1 || normalized[6][4] !== 1 || normalized[4][6] !== 1) {
    return { status: 'needs_review', reason: 'timing_ring_mismatch', messageAr: 'تشوه في شبكة البطاقة؛ أعد التصوير.' };
  }

  const bits = [normalized[2][2], normalized[2][3], normalized[2][4], normalized[2][5], normalized[3][2], normalized[3][3]];
  const comp = [normalized[4][2], normalized[4][3], normalized[4][4], normalized[4][5], normalized[5][2], normalized[5][3]];
  const pObs = [normalized[3][4], normalized[3][5], normalized[5][4], normalized[5][5]];

  for (let i = 0; i < 6; i++) {
    if ((bits[i] ^ comp[i]) !== 1) {
      return { status: 'needs_review', reason: 'checksum_mismatch', messageAr: 'قراءة البطاقة غير متطابقة (فشل فحص التكامل)؛ تحتاج مراجعة المعلم.' };
    }
  }
  const cardId = (bits[0] << 5) | (bits[1] << 4) | (bits[2] << 3) | (bits[3] << 2) | (bits[4] << 1) | bits[5];
  if (cardId < 1 || cardId > MAX_CLASSROOM_CARDS) {
    return { status: 'needs_review', reason: 'unknown_card_id', messageAr: `رقم البطاقة (${cardId}) خارج النطاق المعتمد.` };
  }
  const pExp = parityBits(cardId);
  for (let i = 0; i < 4; i++) {
    if (pObs[i] !== pExp[i]) {
      return { status: 'needs_review', reason: 'parity_mismatch', messageAr: 'فشل تحقق التطابق لبطاقة الطالب؛ تحتاج مراجعة المعلم.' };
    }
  }

  const rosterEntry = Array.isArray(roster)
    ? roster.find(r => Number(r?.cardId) === cardId)
    : null;
  const minConf = Math.min(...confidences);
  const avgConf = confidences.reduce((a, b) => a + b, 0) / confidences.length;

  return {
    status: 'ok',
    cardId,
    choiceIndex: orient.choiceIndex,
    choiceLetter: CARD_CHOICE_LETTERS[orient.choiceIndex],
    studentName: rosterEntry?.name || `بطاقة #${cardId}`,
    studentRef: rosterEntry?.studentRef || `card:${cardId}`,
    rosterMatched: Boolean(rosterEntry),
    confidence: Math.round(avgConf * 1000) / 1000,
    minCellConfidence: Math.round(minConf * 1000) / 1000,
  };
}

/**
 * Decodes a single classroom answer card PNG image.
 * Strictly caps PNG byte size & IHDR dimensions BEFORE inflation (DoS guard),
 * isolates the 8x8 card border via connected-component analysis (immune to printed
 * SVG choice letters/labels/cut-lines), and validates outer border, asymmetric corners,
 * 6-bit complement check, and 4-bit parity check (0 confident-wrong).
 */
export async function decodeClassroomCardPng(pngBytes, roster = []) {
  if (!(pngBytes instanceof Uint8Array) || pngBytes.length === 0) {
    return { status: 'needs_review', reason: 'invalid_png', messageAr: 'بيانات صورة البطاقة فارغة أو غير صالحة.' };
  }
  if (pngBytes.length > MAX_CARD_PNG_BYTES) {
    return { status: 'needs_review', reason: 'image_too_large', messageAr: 'حجم صورة البطاقة يتجاوز الحد المسموح (1 ميجابايت).' };
  }
  const dims = readPngHeaderDims(pngBytes);
  if (!dims) {
    return { status: 'needs_review', reason: 'invalid_png', messageAr: 'تعذر قراءة ترويسة PNG صالحة للبطاقة.' };
  }
  if (dims.width < 48 || dims.height < 48) {
    return { status: 'needs_review', reason: 'image_too_small', messageAr: 'دقة صورة البطاقة منخفضة جدًا؛ قرّب الكاميرا.' };
  }
  if (dims.width > MAX_CARD_DIM || dims.height > MAX_CARD_DIM || dims.width * dims.height > MAX_CARD_PIXELS) {
    return { status: 'needs_review', reason: 'image_dimensions_out_of_bounds', messageAr: 'أبعاد صورة البطاقة تتجاوز الحد المسموح (1200×1200 بكسل)؛ التقط الصورة بدقة متوسطة.' };
  }

  let img;
  try {
    img = await decodePng(pngBytes);
  } catch (err) {
    return { status: 'needs_review', reason: 'invalid_png', messageAr: 'تعذر فك صورة البطاقة؛ أعد التصوير بصيغة PNG صالحة.', error: err?.message };
  }
  const { width, height, gray } = img;
  if (width < 48 || height < 48 || width > MAX_CARD_DIM || height > MAX_CARD_DIM || !gray || gray.length < width * height) {
    return { status: 'needs_review', reason: 'image_too_small', messageAr: 'دقة صورة البطاقة غير صالحة؛ قرّب الكاميرا.' };
  }

  let minL = 255, maxL = 0;
  for (let i = 0; i < gray.length; i++) {
    const v = gray[i];
    if (v < minL) minL = v;
    if (v > maxL) maxL = v;
  }
  const contrast = maxL - minL;
  if (contrast < 40) {
    return { status: 'needs_review', reason: 'low_contrast', messageAr: 'تباين الإضاءة ضعيف جدًا؛ وجّه إضاءة متوازنة على البطاقة.' };
  }
  const thresh = minL + contrast * 0.5;

  // Step 1: Try top 5 largest square dark connected components (handles full printed SVG cards with labels/borders)
  const candidates = findCandidateCardBoxes(gray, width, height, thresh);
  let firstFailure = null;
  for (const box of candidates.slice(0, 5)) {
    const res = decodeBoxCandidate(gray, width, height, box, thresh, contrast, roster);
    if (res.status === 'ok') return res;
    if (!firstFailure) firstFailure = res;
  }

  // Step 2: Fallback to global dark bounding box (for bare grids whose border had 2 opposite cuts)
  let minX = width, maxX = -1, minY = height, maxY = -1;
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      if (gray[rowOff + x] < thresh) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const boxW = maxX - minX + 1;
  const boxH = maxY - minY + 1;
  if (boxW < 32 || boxH < 32) {
    return firstFailure || { status: 'needs_review', reason: 'card_not_found', messageAr: 'لم يُعثر على إطار البطاقة؛ تأكد من ظهور البطاقة كاملة.' };
  }
  const aspect = Math.max(boxW, boxH) / Math.min(boxW, boxH);
  if (aspect > 1.35) {
    return firstFailure || { status: 'needs_review', reason: 'card_distorted', messageAr: 'زاوية تصوير البطاقة مائلة أو مقصوصة؛ أعد التقاطها بمواجهة الكاميرا.' };
  }
  const globalRes = decodeBoxCandidate(gray, width, height, { minX, maxX, minY, maxY, boxW, boxH }, thresh, contrast, roster);
  if (globalRes.status === 'ok') return globalRes;
  return firstFailure || globalRes;
}

/**
 * Ingests one or more scanned classroom card images into an active live session.
 * Links each decoded card to its roster student participant and records the answer for
 * `session.current_index` without duplicates, routing ambiguous scans to `needsReview`.
 */
export async function ingestClassroomCardScans(db, actor, sessionId, body, base64ToBytesFn, now = Date.now()) {
  const row = await db.prepare('SELECT * FROM wisaa_live_sessions WHERE id=? AND scope_id=? AND owner_id=?')
    .bind(String(sessionId), actor.scopeId, actor.teacherId).first();
  if (!row) throw new WisaaError(404, 'live_not_found', 'الجلسة غير موجودة أو لست مالكها.');
  if (row.state !== 'live') {
    throw new WisaaError(409, row.state === 'ended' ? 'live_ended' : 'live_not_started', 'ابدأ الجلسة الحية أولًا قبل مسح بطاقات الإجابة.');
  }
  const questions = JSON.parse(row.questions_json);
  const q = questions[row.current_index];
  if (!q) throw new WisaaError(409, 'question_missing', 'لا يوجد سؤال نشط حاليًا.');

  const roster = Array.isArray(body.roster) ? body.roster.slice(0, MAX_CLASSROOM_CARDS) : [];
  const scans = Array.isArray(body.scans)
    ? body.scans.slice(0, MAX_CLASSROOM_CARDS)
    : (body.pngBase64 ? [{ pngBase64: body.pngBase64 }] : []);
  if (!scans.length) {
    throw new WisaaError(400, 'card_scans_required', 'أرسل صورة بطاقة إجابة واحدة على الأقل (PNG).');
  }

  const accepted = [];
  const duplicates = [];
  const needsReview = [];
  const seenCardIds = new Set();
  let totalBatchBytes = 0;

  for (let idx = 0; idx < scans.length; idx++) {
    const scan = scans[idx] || {};
    let decoded;
    if (scan.pngBase64) {
      let bytes;
      try {
        bytes = base64ToBytesFn(scan.pngBase64, MAX_CARD_PNG_BYTES);
      } catch (err) {
        needsReview.push({
          scanIndex: idx + 1,
          status: 'needs_review',
          reason: err?.code === 'file_too_large' ? 'image_too_large' : 'invalid_base64',
          messageAr: 'تعذر قراءة بيانات صورة البطاقة أو تجاوزت الحجم المسموح (1 ميجابايت).',
        });
        continue;
      }
      totalBatchBytes += bytes.length;
      if (totalBatchBytes > MAX_BATCH_PNG_BYTES) {
        needsReview.push({
          scanIndex: idx + 1,
          status: 'needs_review',
          reason: 'batch_size_exceeded',
          messageAr: 'تجاوز إجمالي حجم دفعة صور البطاقات الحد المسموح (6 ميجابايت)؛ قسّم المسح على دفعتين.',
        });
        continue;
      }
      decoded = await decodeClassroomCardPng(bytes, roster);
    } else {
      needsReview.push({ scanIndex: idx + 1, status: 'needs_review', reason: 'missing_image', messageAr: 'الصورة غير مرفقة.' });
      continue;
    }

    if (decoded.status !== 'ok') {
      needsReview.push({ scanIndex: idx + 1, ...decoded });
      continue;
    }
    if (decoded.choiceIndex >= q.options.length) {
      needsReview.push({
        scanIndex: idx + 1,
        cardId: decoded.cardId,
        choiceLetter: decoded.choiceLetter,
        reason: 'choice_out_of_range',
        messageAr: `اختيار البطاقة (${decoded.choiceLetter}) خارج عدد خيارات السؤال الحالي (${q.options.length}).`,
      });
      continue;
    }
    if (seenCardIds.has(decoded.cardId)) {
      duplicates.push({ scanIndex: idx + 1, cardId: decoded.cardId, studentName: decoded.studentName, reason: 'duplicate_in_batch' });
      continue;
    }
    seenCardIds.add(decoded.cardId);

    // Deterministic participant token_hash bound to (session, cardId) so repeated scans map to the same student
    const cardTokenHash = await sha256Hex(`wisaa-card|${row.id}|${decoded.cardId}`);
    let part = await db.prepare('SELECT id FROM wisaa_live_participants WHERE session_id=? AND token_hash=?')
      .bind(row.id, cardTokenHash).first();
    if (!part) {
      const pid = newId('lp');
      await db.prepare('INSERT INTO wisaa_live_participants (id, session_id, display_name, token_hash, joined_at, last_seen_at) VALUES (?,?,?,?,?,?)')
        .bind(pid, row.id, clip(decoded.studentName, 60), cardTokenHash, now, now).run();
      part = { id: pid };
    } else {
      await db.prepare('UPDATE wisaa_live_participants SET last_seen_at=? WHERE id=?').bind(now, part.id).run();
    }

    const isCorrect = decoded.choiceIndex === q.answer ? 1 : 0;
    const ins = await db.prepare(
      'INSERT INTO wisaa_live_answers (session_id, participant_id, question_index, answer, is_correct, answered_at) VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING'
    ).bind(row.id, part.id, row.current_index, decoded.choiceIndex, isCorrect, now).run();

    if (ins.meta?.changes) {
      accepted.push({ scanIndex: idx + 1, ...decoded, participantId: part.id, questionIndex: row.current_index, isCorrect: Boolean(isCorrect) });
    } else {
      duplicates.push({ scanIndex: idx + 1, cardId: decoded.cardId, studentName: decoded.studentName, reason: 'already_answered_question' });
    }
  }

  return {
    sessionId: row.id,
    questionIndex: row.current_index,
    acceptedCount: accepted.length,
    duplicateCount: duplicates.length,
    needsReviewCount: needsReview.length,
    accepted,
    duplicates,
    needsReview,
    noteAr: needsReview.length
      ? `سُجلت ${accepted.length} بطاقة مؤكدة، وتحتاج ${needsReview.length} بطاقة مراجعة المعلم (لا تُحتسب صفرًا ولا يُخمَّن اختيارها).`
      : `سُجلت ${accepted.length} بطاقة إجابة بنجاح للسؤال ${row.current_index + 1}.`,
  };
}
