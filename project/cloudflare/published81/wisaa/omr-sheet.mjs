// Wisa'a (وِساع) OMR answer sheet layout + printable SVG.
// Pure ESM, no platform imports: runs in Cloudflare Workers and Node 22+.
//
// All geometry is authored in millimetres on an A4 portrait page (210 × 297 mm)
// and exported in normalized page coordinates (x / 210, y / 297).
// The SVG renderer draws every bubble from layoutPositions(), so the printed
// sheet and the reader always share exactly the same coordinates.

import { MARK_PATHS_MONO_PRINT } from './brand-assets.mjs';

export const OMR_PAGE_MM = Object.freeze({ width: 210, height: 297 });
export const OMR_OPTION_LETTERS = Object.freeze(['أ', 'ب', 'ج', 'د']);
export const OMR_FORM_CODES = Object.freeze(['أ', 'ب', 'ج', 'د']);
export const OMR_KEY_CODE = 'مفتاح';
export const OMR_MAX_QUESTIONS = 60;
export const OMR_MAX_WRITTEN_ITEMS = 5;
export const OMR_MAX_WRITTEN_SCORE = 10;
export const OMR_STUDENT_DIGITS = 6;

export const OMR_LAYOUT_V1 = Object.freeze({
  version: 'OMR_LAYOUT_V1',
  pageMm: OMR_PAGE_MM,
  bubbleRadiusMm: 2.5,
  bubbleStrokeMm: 0.3,
  // Solid square corner fiducials (centre + side length, mm).
  fiducialSizeMm: 8,
  fiducialsMm: Object.freeze([
    Object.freeze({ id: 'tl', x: 14, y: 14 }),
    Object.freeze({ id: 'tr', x: 196, y: 14 }),
    Object.freeze({ id: 'br', x: 196, y: 283 }),
    Object.freeze({ id: 'bl', x: 14, y: 283 }),
  ]),
  // Solid orientation bar, deliberately off-centre (top, right of centre). Its
  // horizontal, vertical and 180° mirror positions must stay blank so rotated
  // or mirrored captures are detected instead of being read wrongly.
  orientationMarkMm: Object.freeze({ x: 120, y: 12, w: 20, h: 4 }),
  formCodeRow: Object.freeze({ y: 58, xs: [172, 162, 152, 142], keyX: 122 }),
  studentBlock: Object.freeze({ x0: 152, dx: 7, y0: 72, dy: 6 }),
  writtenBlock: Object.freeze({ labelX: 134, x0: 124, dx: 8.6, y0: 78, dy: 10 }),
  answerGrid: Object.freeze({ rows: 15, columns: 4, y0: 138, dy: 8.8, colNumberX0: 196, colDx: 47, firstBubbleOffset: 9, optionDx: 7.5 }),
});

const fmt = n => Number(n.toFixed(4));

function normalizeWrittenItems(writtenItems) {
  let items;
  if (writtenItems === undefined || writtenItems === null) items = [];
  else if (typeof writtenItems === 'number') {
    items = Array.from({ length: writtenItems }, (_, i) => ({ id: `w${i + 1}`, label: `سؤال مقالي ${toArabicDigits(i + 1)}`, maxPoints: OMR_MAX_WRITTEN_SCORE }));
  } else if (Array.isArray(writtenItems)) items = writtenItems;
  else throw Object.assign(new Error('omr_invalid_written_items'), { code: 'omr_invalid_written_items' });
  if (items.length > OMR_MAX_WRITTEN_ITEMS) throw Object.assign(new Error('omr_too_many_written_items'), { code: 'omr_too_many_written_items' });
  return items.map((it, i) => {
    const maxPoints = Number(it?.maxPoints ?? OMR_MAX_WRITTEN_SCORE);
    if (!Number.isInteger(maxPoints) || maxPoints < 1 || maxPoints > OMR_MAX_WRITTEN_SCORE) {
      throw Object.assign(new Error('omr_written_max_points_out_of_range'), { code: 'omr_written_max_points_out_of_range', index: i });
    }
    return { id: String(it?.id ?? `w${i + 1}`), label: String(it?.label ?? `سؤال مقالي ${toArabicDigits(i + 1)}`), maxPoints };
  });
}

function normalizeQuestionCount(questionCount) {
  const n = questionCount === undefined ? OMR_MAX_QUESTIONS : Number(questionCount);
  if (!Number.isInteger(n) || n < 1 || n > OMR_MAX_QUESTIONS) {
    throw Object.assign(new Error('omr_question_count_out_of_range'), {
      code: 'omr_question_count_out_of_range',
      status: 422,
      messageAr: 'ورقة التظليل (OMR) تدعم من ١ إلى ٦٠ سؤالًا كحد أقصى؛ قسّم الاختبار أو اطبعه دون OMR.',
    });
  }
  return n;
}

function normalizeOptionCount(optionCount) {
  if (optionCount === undefined || optionCount === null || optionCount === '') return OMR_OPTION_LETTERS.length;
  const n = Number(optionCount);
  if (!Number.isInteger(n) || n < 2 || n > OMR_OPTION_LETTERS.length) {
    throw Object.assign(new Error('omr_option_count_unsupported'), {
      code: 'omr_option_count_unsupported',
      status: 422,
      messageAr: 'ورقة التظليل (OMR) تدعم من خيارين إلى أربعة خيارات فقط (أ–د)؛ قلّل البدائل أو اطبع الورقة العادية دون OMR.',
    });
  }
  return n;
}

export function validateOmrSheetRequest({ questionCount, optionCount, options } = {}) {
  return {
    questionCount: normalizeQuestionCount(questionCount),
    optionCount: normalizeOptionCount(optionCount !== undefined ? optionCount : options),
  };
}

/** Bubble positions in millimetres (internal, also used by the renderer). */
export function layoutPositionsMm({ questionCount, optionCount, options, writtenItems, layout = OMR_LAYOUT_V1 } = {}) {
  if (!layout || layout.version !== 'OMR_LAYOUT_V1') throw Object.assign(new Error('omr_unknown_layout'), { code: 'omr_unknown_layout' });
  const qn = normalizeQuestionCount(questionCount);
  normalizeOptionCount(optionCount !== undefined ? optionCount : options);
  const items = normalizeWrittenItems(writtenItems);
  const L = layout;

  const formCode = OMR_FORM_CODES.map((code, i) => ({ code, x: L.formCodeRow.xs[i], y: L.formCodeRow.y }));
  formCode.push({ code: OMR_KEY_CODE, x: L.formCodeRow.keyX, y: L.formCodeRow.y });

  const studentNumber = [];
  for (let c = 0; c < OMR_STUDENT_DIGITS; c++) {
    for (let d = 0; d <= 9; d++) {
      studentNumber.push({ column: c, digit: d, x: L.studentBlock.x0 + c * L.studentBlock.dx, y: L.studentBlock.y0 + d * L.studentBlock.dy });
    }
  }

  const G = L.answerGrid;
  const questions = [];
  for (let slot = 1; slot <= qn; slot++) {
    const col = Math.floor((slot - 1) / G.rows);
    const row = (slot - 1) % G.rows;
    const numberX = G.colNumberX0 - col * G.colDx;
    const y = G.y0 + row * G.dy;
    questions.push({
      slot,
      column: col,
      row,
      numberX,
      y,
      options: OMR_OPTION_LETTERS.map((letter, j) => ({ letter, x: numberX - G.firstBubbleOffset - j * G.optionDx, y })),
    });
  }

  const W = L.writtenBlock;
  const written = items.map((it, k) => {
    const y = W.y0 + k * W.dy;
    const scores = [];
    for (let s = 0; s <= it.maxPoints; s++) scores.push({ score: s, x: W.x0 - s * W.dx, y });
    return { index: k, id: it.id, label: it.label, maxPoints: it.maxPoints, labelX: W.labelX, y, scores };
  });

  return {
    version: L.version,
    questionCount: qn,
    bubbleRadiusMm: L.bubbleRadiusMm,
    fiducialSizeMm: L.fiducialSizeMm,
    fiducials: L.fiducialsMm.map(f => ({ ...f })),
    orientationMark: { ...L.orientationMarkMm },
    formCode,
    studentNumber,
    questions,
    writtenItems: written,
  };
}

/**
 * Normalized layout (0..1 of page width / height). Bubble radius is given both
 * as a fraction of page width (rx) and page height (ry) because A4 is not square.
 */
export function layoutPositions({ questionCount, writtenItems, layout = OMR_LAYOUT_V1 } = {}) {
  const mm = layoutPositionsMm({ questionCount, writtenItems, layout });
  const PW = layout.pageMm.width;
  const PH = layout.pageMm.height;
  const nx = x => fmt(x / PW);
  const ny = y => fmt(y / PH);
  const pt = p => ({ ...p, x: nx(p.x), y: ny(p.y) });
  return {
    version: mm.version,
    page: { widthMm: PW, heightMm: PH, orientation: 'portrait', paper: 'A4' },
    questionCount: mm.questionCount,
    bubbleRadius: { mm: mm.bubbleRadiusMm, rx: fmt(mm.bubbleRadiusMm / PW), ry: fmt(mm.bubbleRadiusMm / PH) },
    fiducials: mm.fiducials.map(f => ({ id: f.id, x: nx(f.x), y: ny(f.y), sizeX: fmt(mm.fiducialSizeMm / PW), sizeY: fmt(mm.fiducialSizeMm / PH) })),
    orientationMark: { x: nx(mm.orientationMark.x), y: ny(mm.orientationMark.y), w: fmt(mm.orientationMark.w / PW), h: fmt(mm.orientationMark.h / PH) },
    formCode: mm.formCode.map(pt),
    studentNumber: mm.studentNumber.map(pt),
    questions: mm.questions.map(q => ({ slot: q.slot, column: q.column, row: q.row, options: q.options.map(pt) })),
    writtenItems: mm.writtenItems.map(w => ({ index: w.index, id: w.id, label: w.label, maxPoints: w.maxPoints, scores: w.scores.map(pt) })),
  };
}

export function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
export const toArabicDigits = n => String(n).replace(/[0-9]/g, d => AR_DIGITS[Number(d)]);

/**
 * Printable A4 SVG. Every <circle class="omr-bubble"> carries data-* attributes
 * identifying its role so the printed geometry can be verified against
 * layoutPositions().
 */
export function renderOmrSheetSvg({ title = 'ورقة إجابة', formCode = 'أ', formId = '', questionCount = 60, optionCount, options, writtenItems = [], schoolName = '', layout = OMR_LAYOUT_V1 } = {}) {
  const P = layoutPositionsMm({ questionCount, optionCount, options, writtenItems, layout });
  const L = layout;
  const r = P.bubbleRadiusMm;
  const sw = L.bubbleStrokeMm;
  const font = "font-family=\"'WisaaArabic','IBM Plex Sans Arabic','Noto Naskh Arabic','Segoe UI','Tahoma',sans-serif\"";
  const out = [];
  const t = (x, y, size, text, extra = '', fill = '#111827') => out.push(`<text x="${fmt(x)}" y="${fmt(y)}" font-size="${size}" text-anchor="middle" direction="rtl" ${font} fill="${fill}"${extra}>${escapeXml(text)}</text>`);
  const bubble = (x, y, attrs) => out.push(`<circle class="omr-bubble" cx="${fmt(x)}" cy="${fmt(y)}" r="${r}" fill="none" stroke="#333" stroke-width="${sw}" ${attrs}/>`);

  out.push(`<?xml version="1.0" encoding="UTF-8"?>`);
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 210 297" direction="rtl" data-omr-layout="${escapeXml(P.version)}" data-question-count="${P.questionCount}">`);
  out.push(`<style>@page { size: 210mm 297mm; margin: 0; } @media print { svg { width: 210mm; height: 297mm; display: block; } }</style>`);
  out.push(`<rect x="0" y="0" width="210" height="297" fill="#fff"/>`);

  // Fiducials + orientation bar (LOCKED coordinates — never shift).
  const fs = P.fiducialSizeMm;
  for (const f of P.fiducials) out.push(`<rect class="omr-fiducial" data-id="${f.id}" x="${fmt(f.x - fs / 2)}" y="${fmt(f.y - fs / 2)}" width="${fs}" height="${fs}" fill="#000"/>`);
  const om = P.orientationMark;
  out.push(`<rect class="omr-orientation" x="${fmt(om.x - om.w / 2)}" y="${fmt(om.y - om.h / 2)}" width="${om.w}" height="${om.h}" fill="#000"/>`);

  // Compact monochrome Wisaa v5.0 emblem inside safe top header band (x=40..51, y=18..29, clear of fiducials & orientation mirrors)
  out.push(`<g transform="translate(40 18) scale(0.17)" aria-hidden="true">${MARK_PATHS_MONO_PRINT}</g>`);

  // Header (kept inside x 54..160 mm so corner fiducial windows stay clean).
  t(108, 24.5, 5.0, title, ' font-weight="700"', '#0A1628');
  if (schoolName) t(108, 30.8, 3.4, schoolName, '', '#1F2937');
  t(108, 37.2, 2.8, `النموذج: ${formCode}${formId ? ` · رقم النموذج: ${formId}` : ''} · ظلّل الدائرة كاملة بقلم رصاص`, '', '#1F2937');
  t(108, 42.6, 2.4, 'لا تكتب أو تظلل خارج الدوائر · لا تطوِ الورقة · امسح الخطأ جيدًا', '', '#374151');

  // Student Name & Class writable line (cleanly between instructions y=42.6 and form labels y=54.2)
  out.push(`<text x="188" y="49.2" font-size="2.8" text-anchor="start" direction="rtl" ${font} font-weight="700" fill="#111827">اسم الطالب:</text>`);
  out.push(`<line x1="88" y1="49.6" x2="171" y2="49.6" stroke="#64748B" stroke-width="0.3" stroke-dasharray="1.1 0.9"/>`);
  out.push(`<text x="84" y="49.2" font-size="2.8" text-anchor="start" direction="rtl" ${font} font-weight="700" fill="#111827">الفصل:</text>`);
  out.push(`<line x1="26" y1="49.6" x2="74" y2="49.6" stroke="#64748B" stroke-width="0.3" stroke-dasharray="1.1 0.9"/>`);

  // Form code row (LOCKED bubble positions).
  t(186, P.formCode[0].y + 1, 3.2, 'النموذج', ' font-weight="700"', '#111827');
  for (const fc of P.formCode) {
    t(fc.x, fc.y - 3.8, fc.code === OMR_KEY_CODE ? 2.6 : 3, fc.code === OMR_KEY_CODE ? `${OMR_KEY_CODE} (للمعلم)` : fc.code, '', '#111827');
    bubble(fc.x, fc.y, `data-role="form" data-code="${escapeXml(fc.code)}"`);
  }

  // Student number block (LOCKED y0=72 bubbles; 1.5mm breathing gap below form bubbles y=60.65 & 4.0mm boxes cleanly above y=69.35).
  const sb = L.studentBlock;
  t(sb.x0 + (OMR_STUDENT_DIGITS - 1) * sb.dx / 2, 64.1, 2.3, 'رقم الطالب', ' font-weight="700"', '#111827');
  for (let c = 0; c < OMR_STUDENT_DIGITS; c++) out.push(`<rect x="${fmt(sb.x0 + c * sb.dx - 2.9)}" y="64.9" width="5.8" height="4.0" rx="0.5" fill="none" stroke="#475569" stroke-width="0.3"/>`);
  for (let d = 0; d <= 9; d++) t(sb.x0 - 5.2, sb.y0 + d * sb.dy + 1, 2.7, toArabicDigits(d), '', '#222');
  for (const s of P.studentNumber) bubble(s.x, s.y, `data-role="student" data-column="${s.column}" data-digit="${s.digit}"`);

  // Mixed-grading block (teacher shades the score after grading the written answer).
  // Labels anchored at right edge x=142.8 (text-anchor="start" in RTL) so they sit cleanly in [129..142.8],
  // never touching bubble 0 (right edge 126.5) or student digit column (left edge 145.5).
  if (P.writtenItems.length) {
    t(80, 64, 3, 'درجات الأسئلة الكتابية — يظللها المعلم بعد التصحيح', ' font-weight="700"', '#111827');
    for (const w of P.writtenItems) {
      out.push(`<text x="142.8" y="${fmt(w.y - 0.3)}" font-size="2.35" text-anchor="start" direction="rtl" ${font} fill="#111827" font-weight="700">${escapeXml(w.label)}</text>`);
      out.push(`<text x="142.8" y="${fmt(w.y + 2.7)}" font-size="2.0" text-anchor="start" direction="rtl" ${font} fill="#374151">${escapeXml(`عن ${toArabicDigits(w.maxPoints)}`)}</text>`);
      for (const s of w.scores) {
        t(s.x, s.y - 3.4, 2.2, toArabicDigits(s.score), '', '#222');
        bubble(s.x, s.y, `data-role="written" data-item="${escapeXml(w.id)}" data-score="${s.score}"`);
      }
    }
  }

  // Answer grid.
  const G = L.answerGrid;
  const cols = Math.ceil(P.questionCount / G.rows);
  for (let c = 0; c < cols; c++) {
    const numberX = G.colNumberX0 - c * G.colDx;
    OMR_OPTION_LETTERS.forEach((letter, j) => t(numberX - G.firstBubbleOffset - j * G.optionDx, G.y0 - 4.6, 3, letter, ' font-weight="700"', '#111827'));
  }
  for (const q of P.questions) {
    t(q.numberX, q.y + 1, 2.8, toArabicDigits(q.slot), '', '#111827');
    for (const o of q.options) bubble(o.x, o.y, `data-role="answer" data-slot="${q.slot}" data-letter="${escapeXml(o.letter)}"`);
  }

  t(105, 293.5, 2.5, `وِساع · ${P.version}`, '', '#374151');
  out.push('</svg>');
  return out.join('\n');
}

/** Standalone A4 print-safe HTML wrapper for the OMR sheet SVG (zero margins, 100% scale banner, 1 or 2 per page). */
export function renderOmrPrintHtml(opts = {}) {
  const perPage = Number(opts.perPage) === 2 ? 2 : 1;
  // Strip standalone SVG <style> (@page 210x297 portrait & svg 210x297 print override) so the wrapper @page & 2-up landscape rules win.
  const svg = renderOmrSheetSvg(opts)
    .replace(/^<\?xml[^>]*>\s*/i, '')
    .replace(/<style>[\s\S]*?<\/style>/i, '');
  const title = escapeXml(opts.title || 'ورقة إجابة OMR — وِساع');
  const originRaw = String(opts.origin || '').trim().replace(/\/+$/, '');
  const fontBase = /^https?:\/\/[A-Za-z0-9.\-:]+$/.test(originRaw) ? originRaw : '';
  const bodySheets = perPage === 2
    ? `<div class="omr-wrap omr-wrap--2up"><div class="omr-half">${svg}</div><div class="omr-cut" aria-hidden="true"></div><div class="omr-half">${svg}</div></div>`
    : `<div class="omr-wrap">${svg}</div>`;
  const scaleBanner = perPage === 2
    ? 'توفير ورق (٢ ورقة/صفحة A4 أفقي) — للطباعة القياسية للمسح الضوئي بالكاميرا يُنصح بمقياس ١٠٠٪ وورقة واحدة بالصفحة.'
    : 'تذكير مهم للمسح الضوئي: اضبط مقياس الطباعة على ١٠٠٪ (الحجم الفعلي / Actual Size) بدون تصغير أو هوامش إضافية.';
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>`
    + `<style>`
    + `@font-face{font-family:'WisaaArabic';src:url('${fontBase}/fonts/arabic-400.woff2') format('woff2');font-weight:400;font-style:normal;font-display:swap}`
    + `@font-face{font-family:'WisaaArabic';src:url('${fontBase}/fonts/arabic-700.woff2') format('woff2');font-weight:700;font-style:normal;font-display:swap}`
    + (perPage === 2 ? `@page{size:297mm 210mm;margin:0}` : `@page{size:210mm 297mm;margin:0}`)
    + `*{box-sizing:border-box}html,body{margin:0;padding:0;background:#f1f5f9;font-family:'WisaaArabic','Segoe UI',Tahoma,sans-serif;color:#0a1628}`
    + `.omr-bar{position:sticky;top:0;z-index:20;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding:10px 16px;background:#0a1628;color:#f8fafc;border-bottom:2px solid #1d4ed8}`
    + `.omr-scale-note{display:inline-flex;align-items:center;gap:8px;font-size:.9rem;font-weight:600;color:#fef3c7}`
    + `.omr-scale-badge{padding:2px 9px;border-radius:999px;background:#1d4ed8;color:#fff;font-weight:700;font-size:.82rem}`
    + `.omr-bar-actions{display:flex;align-items:center;gap:8px}`
    + `.omr-btn{display:inline-flex;align-items:center;gap:6px;padding:8px 16px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#f8fafc;font:inherit;font-weight:700;font-size:.88rem;text-decoration:none;cursor:pointer}`
    + `.omr-btn--primary{background:#1d4ed8;border-color:#1d4ed8;color:#fff}`
    + `.omr-stage{display:flex;justify-content:center;padding:14px}`
    + `.omr-wrap{width:210mm;height:297mm;background:#fff;box-shadow:0 8px 28px rgba(10,22,40,.14);overflow:hidden}`
    + `.omr-wrap svg{display:block;width:210mm;height:297mm}`
    + `.omr-wrap--2up{width:297mm;height:210mm;display:grid;grid-template-columns:1fr 1px 1fr;align-items:center}`
    + `.omr-half{width:148mm;height:210mm;display:flex;align-items:center;justify-content:center;overflow:hidden}`
    + `.omr-half svg{width:148mm;height:209.3mm}`
    + `.omr-cut{height:100%;border-inline-start:1px dashed #94a3b8}`
    + `@media print{html,body{background:#fff${perPage === 2 ? ';height:210mm;overflow:hidden' : ';height:297mm;overflow:hidden'}}.omr-bar{display:none!important}.omr-stage{padding:0;display:block}.omr-wrap{margin:0;box-shadow:none}}`
    + `</style><script src="/wisaa/catalog-sheet.js?v=20261229e" defer></script></head>`
    + `<body data-auto-print="0"><header class="omr-bar"><div class="omr-scale-note"><span class="omr-scale-badge">مقياس ١٠٠٪</span><span>${escapeXml(scaleBanner)}</span></div>`
    + `<div class="omr-bar-actions"><button type="button" id="sh-print" class="omr-btn omr-btn--primary">طباعة / حفظ PDF</button><a href="/wisaa/grading" class="omr-btn">العودة للتصحيح</a></div></header>`
    + `<main class="omr-stage">${bodySheets}</main></body></html>`;
}
