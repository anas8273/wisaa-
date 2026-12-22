// Pure-JS, Zero-Dependency Arabic RTL & Bilingual OOXML (.docx) Document Generator for Wisa'a (وِساع).
// Works identically in Cloudflare Workers and Node.js (no node: imports).
// Produces editable Microsoft Word .docx packages with:
//   - true RTL (w:bidi, w:rtl, w:bidiVisual) + strict LTR isolation for English, URLs, serials, & math,
//   - native Word OMML (<m:oMath>) for stacked fractions and bracketed 2x2/3x3 matrices,
//   - DrawingML inline images (PNG, scannable QR PNG, and vector SVG via Office 2016+ asvg:svgBlip),
//   - proportional column widths, cell padding, zebra striping, total row highlights, repeating headers (w:tblHeader),
//   - genuine handwriting space lines (paragraph borders) & callout boxes for passages,
//   - schema-ordered element children so Word opens files without repair prompts,
//   - deterministic output for identical input (fixed zip timestamps, createdAt derived from issuedAt).

import { buildZipStored, readZipStoredSync, readZip, decodeUtf8 } from './zip.mjs';
import {
  buildDocxRichContent, renderQrPngBytes, wisaaLogoMonoPrintPng, fallbackDiagramPng, isMostlyLatin,
  isEnglishQuestions, optionLettersFor, optionLayoutKind, localizeDigitsSmart, WISAA_MONO_PRINT_SVG,
} from './doc-math-qr.mjs';

const NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_M = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
const NS_WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const NS_PIC = 'http://schemas.openxmlformats.org/drawingml/2006/picture';
const NS_ASVG = 'http://schemas.microsoft.com/office/drawing/2016/SVG/main';
const NS_PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

// A4 in twips (1 mm = 56.6929 twips; 1 mm = 36000 EMU)
const A4_SHORT = 11906;
const A4_LONG = 16838;
const EMU_PER_MM = 36000;

// Removes characters that are illegal in XML 1.0 and escapes markup characters.
export function xmlEsc(str) {
  return String(str ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function safeColor(c, fallback) {
  return /^[0-9A-Fa-f]{6}$/.test(String(c || '')) ? String(c).toUpperCase() : fallback;
}
function safeInt(n, fallback, min = 0, max = 100000) {
  const v = Math.round(Number(n));
  return Number.isFinite(v) && v >= min && v <= max ? v : fallback;
}
function safeFont(f, fallback) {
  const s = String(f || '').trim();
  return s && s.length <= 64 && /^[\p{L}\p{N} _-]+$/u.test(s) ? s : fallback;
}

function limitErr(msg, ar) { const e = new Error(msg); e.code = 'docx_limit_exceeded'; e.messageAr = ar; throw e; }
export function runXml(text, { bold = false, italic = false, underline = false, shading = '', vertAlign = '', size = 24, color = '0A1628', font = 'Arial', csFont = font, rtl = true, forceLtr = false } = {}) {
  const rFonts = `<w:rFonts w:ascii="${xmlEsc(font)}" w:hAnsi="${xmlEsc(font)}" w:cs="${xmlEsc(csFont)}"/>`;
  const bXml = bold ? '<w:b/><w:bCs/>' : '';
  const iXml = italic ? '<w:i/><w:iCs/>' : '';
  const uXml = underline ? '<w:u w:val="single"/>' : '';
  const shdXml = shdTag(shading, 'FEF08A');
  const vaXml = (vertAlign === 'subscript' || vertAlign === 'superscript') ? `<w:vertAlign w:val="${vertAlign}"/>` : '';
  const rtlXml = rtl
    ? `<w:rtl/><w:lang w:val="en-US" w:bidi="ar-SA"/>`
    : (forceLtr ? `<w:rtl w:val="0"/><w:lang w:val="en-US" w:bidi="en-US"/>` : `<w:lang w:val="en-US"/>`);
  return `<w:r><w:rPr>${rFonts}${bXml}${iXml}<w:color w:val="${color}"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/>${uXml}${shdXml}${vaXml}${rtlXml}</w:rPr>`
    + `<w:t xml:space="preserve">${xmlEsc(text)}</w:t></w:r>`;
}

/**
 * Media registry for inline PNG, QR PNG, and Vector SVG DrawingML embeds inside a .docx package.
 * Zero entries => zero media files / zero extra relationships (100% compatible with minimal packages).
 */
export function createDocxMediaRegistry() {
  const items = []; // { rId, partName, content, ext }
  const svgCache = new Map();
  const imgCache = new Map();
  let docPrId = 10;
  let imgSeq = 0;

  function drawingXml({ cx, cy, pngRid, svgRid = null, name = 'image', alt = '' }) {
    const id = ++docPrId;
    const extLst = svgRid
      ? `<a:extLst><a:ext uri="{96DAC541-7B7A-43D3-8B79-37D633B846F1}"><asvg:svgBlip xmlns:asvg="${NS_ASVG}" r:embed="${svgRid}"/></a:ext></a:extLst>`
      : '';
    return `<w:r><w:drawing>`
      + `<wp:inline distT="0" distB="0" distL="0" distR="0">`
      + `<wp:extent cx="${cx}" cy="${cy}"/>`
      + `<wp:effectExtent l="0" t="0" r="0" b="0"/>`
      + `<wp:docPr id="${id}" name="${xmlEsc(name)}" descr="${xmlEsc(alt || name)}"/>`
      + `<wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="${NS_A}" noChangeAspect="1"/></wp:cNvGraphicFramePr>`
      + `<a:graphic xmlns:a="${NS_A}"><a:graphicData uri="${NS_PIC}">`
      + `<pic:pic xmlns:pic="${NS_PIC}">`
      + `<pic:nvPicPr><pic:cNvPr id="${id}" name="${xmlEsc(name)}" descr="${xmlEsc(alt || name)}"/><pic:cNvPicPr/></pic:nvPicPr>`
      + `<pic:blipFill><a:blip r:embed="${pngRid}">${extLst}</a:blip><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
      + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>`
      + `</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }

  const toEmu = mm => Math.max(90000, Math.round(Number(mm) * EMU_PER_MM));
  return {
    items,
    addImage(imgBytes, { ext = 'png', widthMm = 30, heightMm = 30, name = '', alt = '', cacheKey = '' } = {}) {
      const safeExt = ext === 'jpeg' || ext === 'jpg' ? 'jpeg' : 'png';
      const cx = toEmu(widthMm), cy = toEmu(heightMm);
      let cached = cacheKey ? imgCache.get(cacheKey) : null;
      if (!cached) {
        const idx = ++imgSeq, rId = `rIdImg${idx}`, partName = `word/media/img${idx}.${safeExt}`;
        items.push({ rId, partName, content: imgBytes instanceof Uint8Array ? imgBytes : new Uint8Array(imgBytes), ext: safeExt });
        cached = { rId, idx };
        if (cacheKey) imgCache.set(cacheKey, cached);
      }
      return drawingXml({ cx, cy, pngRid: cached.rId, name: name || `img${cached.idx}`, alt });
    },
    addPng(pngBytes, opts = {}) { return this.addImage(pngBytes, { ...opts, ext: 'png' }); },
    addSvg(svgText, { widthMm = 90, heightMm = 54, name = '', alt = '', fallbackPng = null } = {}) {
      const svgStr = String(svgText || '').trim(), cx = toEmu(widthMm), cy = toEmu(heightMm);
      let cached = !fallbackPng && svgCache.get(svgStr);
      if (!cached) {
        const idx = ++imgSeq, pngRid = `rIdImgPng${idx}`, svgRid = `rIdImgSvg${idx}`;
        const svgBytes = new TextEncoder().encode(svgStr.startsWith('<?xml') ? svgStr : XML_DECL + '\n' + svgStr);
        const isWisaaLogo = svgStr === WISAA_MONO_PRINT_SVG || (svgStr.includes('وِساع') && svgStr.includes('viewBox="0 0 132 40"'));
        items.push(
          { rId: pngRid, partName: `word/media/img${idx}-fb.png`, content: fallbackPng || (isWisaaLogo ? wisaaLogoMonoPrintPng() : fallbackDiagramPng()), ext: 'png' },
          { rId: svgRid, partName: `word/media/img${idx}.svg`, content: svgBytes, ext: 'svg' },
        );
        cached = { pngRid, svgRid, idx };
        if (!fallbackPng) svgCache.set(svgStr, cached);
      }
      return drawingXml({ cx, cy, pngRid: cached.pngRid, svgRid: cached.svgRid, name: name || `svg${cached.idx}`, alt });
    },
    addQr(urlText, { sizeMm = 24, alt = 'رمز QR للتحقق' } = {}) {
      return this.addPng(renderQrPngBytes(urlText, { modulePx: 3, quiet: 4 }).bytes, { widthMm: sizeMm, heightMm: sizeMm, name: 'qr', alt });
    },
  };
}

/**
 * Paragraph builder (RTL or LTR) with automatic OMML math + BiDi isolation, optional shading, borders, and indentation.
 * Child order strictly follows CT_PPr schema order:
 *   keepNext, keepLines, pageBreakBefore, pBdr, shd, bidi, spacing, ind, jc.
 */
export function docxParagraph(text, opts = {}) {
  const {
    bold = false, italic = false, underline = false, runShading = '', size = 24, color = '0A1628', keepNext = false, keepLines = false, pageBreakBefore = false,
    spacingBefore = 0, spacingAfter = 120, lineSpacing = null, align = null, font = 'Arial', csFont = font,
    runs = null, rtl = true, forceLtr = false, rich = true, enableOmml = true, richMode = 'auto',
    shading = '', shadingFill = '', borderBottom = null, borderStart = null, borderBox = null,
    indentStart = 0, indentEnd = 0, rawRunXml = '',
  } = opts;
  const effectiveShading = shading || shadingFill;
  // Under Word compatibilityMode="15" (Word 2013+/16/365), legacy `right`/`left` in <w:jc> are mapped
  // to logical `end`/`start`, which flips `right` to physical LEFT inside `<w:bidi/>` paragraphs!
  // Always emit unambiguous logical `start`/`end` so physical RIGHT/LEFT match caller intent in Word 16.
  const effectiveAlign = align || 'start';
  const jc = effectiveAlign === 'center' ? 'center'
    : effectiveAlign === 'both' ? 'both'
      : effectiveAlign === 'start' ? 'start'
        : effectiveAlign === 'end' ? 'end'
          : effectiveAlign === 'right' ? (rtl ? 'start' : 'end')
            : effectiveAlign === 'left' ? (rtl ? 'end' : 'start')
              : 'start';
  const sz = safeInt(size, 24, 2, 3276);
  const col = safeColor(color, '0A1628');
  const f = safeFont(font, 'Arial');
  const cf = safeFont(csFont, f);

  let pBdr = '';
  if (borderBox || borderBottom || borderStart) {
    const parts = [];
    if (borderBox) {
      const bc = safeColor(typeof borderBox === 'string' ? borderBox : borderBox.color, 'CBD5E1');
      const bsz = safeInt(typeof borderBox === 'object' ? borderBox.sz : 4, 4, 2, 24);
      for (const side of SIDES4) parts.push(`<w:${side} w:val="single" w:sz="${bsz}" w:space="6" w:color="${bc}"/>`);
    } else {
      if (borderStart) {
        const bc = safeColor(typeof borderStart === 'string' ? borderStart : borderStart.color, '1D4ED8');
        const bsz = safeInt(typeof borderStart === 'object' ? borderStart.sz : 18, 18, 4, 36);
        const side = rtl ? 'right' : 'left';
        parts.push(`<w:${side} w:val="single" w:sz="${bsz}" w:space="8" w:color="${bc}"/>`);
      }
      if (borderBottom) {
        const bc = safeColor(typeof borderBottom === 'string' ? borderBottom : borderBottom.color, '94A3B8');
        const bsz = safeInt(typeof borderBottom === 'object' ? borderBottom.sz : 4, 4, 2, 24);
        const bval = typeof borderBottom === 'object' && borderBottom.val ? borderBottom.val : 'single';
        parts.push(`<w:bottom w:val="${xmlEsc(bval)}" w:sz="${bsz}" w:space="2" w:color="${bc}"/>`);
        if (typeof borderBottom === 'object' && borderBottom.between) {
          parts.push(`<w:between w:val="${xmlEsc(bval)}" w:sz="${bsz}" w:space="2" w:color="${bc}"/>`);
        }
      }
    }
    if (parts.length) pBdr = `<w:pBdr>${parts.join('')}</w:pBdr>`;
  }

  const shdXml = shdTag(effectiveShading, 'F8FAFC');
  const bidiXml = rtl ? '<w:bidi/>' : (forceLtr ? '<w:bidi w:val="0"/>' : '');
  const spacingLine = lineSpacing ? ` w:line="${safeInt(lineSpacing, 276, 20, 2400)}" w:lineRule="${opts.lineRule === 'exact' ? 'exact' : 'auto'}"` : '';
  const spacingXml = `<w:spacing w:before="${safeInt(spacingBefore, 0)}" w:after="${safeInt(spacingAfter, 120)}"${spacingLine}/>`;
  const indXml = (indentStart || indentEnd)
    ? `<w:ind w:start="${safeInt(indentStart, 0, 0, 5000)}" w:end="${safeInt(indentEnd, 0, 0, 5000)}"/>`
    : '';

  let innerRuns = '';
  if (rawRunXml) {
    innerRuns = rawRunXml;
  } else if (Array.isArray(runs) && runs.length) {
    innerRuns = runs.map(r => {
      if (r?.rawXml) return r.rawXml;
      const rRtl = r?.rtl ?? rtl;
      const rOpts = {
        bold: !!(r?.bold ?? bold),
        italic: !!(r?.italic ?? italic),
        underline: !!(r?.underline ?? underline),
        shading: r?.shading || runShading,
        size: safeInt(r?.size ?? sz, sz, 2, 3276),
        color: safeColor(r?.color, col),
        font: safeFont(r?.font, f),
        csFont: safeFont(r?.csFont, cf),
        rtl: rRtl,
        forceLtr: (r?.forceLtr ?? forceLtr) && !rRtl,
      };
      if (r?.rich === true) {
        return buildDocxRichContent(r?.text ?? '', (t, o) => runXml(t, { ...o, underline: rOpts.underline, shading: rOpts.shading, forceLtr: (o.forceLtr ?? r?.forceLtr ?? forceLtr) && !o.rtl }), { ...rOpts, rtlParagraph: rtl, enableOmml, richMode });
      }
      return runXml(r?.text ?? '', rOpts);
    }).join('');
  } else if (rich && text) {
    const richFn = (s, uFlag = underline) => buildDocxRichContent(s, (t, o) => runXml(t, { ...o, underline: uFlag || o.underline, shading: runShading, forceLtr: (o.forceLtr ?? forceLtr) && !o.rtl }), {
      rtlParagraph: rtl, bold, size: sz, color: col, font: f, csFont: cf, enableOmml, richMode,
    });
    const renderRichSeg = seg => {
      if (rtl && enableOmml && AR_VAR_EQ_RE.test(seg)) {
        AR_VAR_EQ_RE.lastIndex = 0;
        const segs = [];
        let last = 0, m;
        while ((m = AR_VAR_EQ_RE.exec(seg)) !== null) {
          if (m.index > last) segs.push(richFn(seg.slice(last, m.index)));
          const eq = m[0].replace(/\s+$/, '');
          segs.push(runXml(eq, { bold, italic, underline, shading: runShading, size: sz, color: col, font: f, csFont: cf, rtl: true }));
          last = m.index + eq.length;
        }
        if (last < seg.length) segs.push(richFn(seg.slice(last)));
        return segs.join('');
      }
      return richFn(seg);
    };
    if (/<u>[^<]{1,80}<\/u>/.test(text)) {
      innerRuns = text.split(/(<u>[^<]{1,80}<\/u>)/g).filter(Boolean).map(part => {
        if (part.startsWith('<u>') && part.endsWith('</u>')) return richFn(part.slice(3, -4), true);
        return renderRichSeg(part);
      }).join('');
    } else {
      innerRuns = renderRichSeg(text);
    }
    // Prevent Word 16 from promoting a standalone <m:oMath> (no sibling <w:r>) into centered display math
    if (innerRuns.startsWith('<m:oMath>') && !innerRuns.includes('<w:r>')) {
      innerRuns = '<w:r><w:t/></w:r>' + innerRuns;
    }
  } else {
    innerRuns = runXml(text, { bold, italic, underline, shading: runShading, size: sz, color: col, font: f, csFont: cf, rtl, forceLtr });
  }
  // Keep pure Arabic-Indic math runs strictly LTR inside <m:t> (NEVER apply \u202D to Latin letters,
  // which triggers Word 16 OMML missing-glyph boxes & horizontal bounding-box overlap!).
  if (innerRuns.includes('<m:t')) {
    innerRuns = innerRuns.replace(/(<m:t\b[^>]*>)([^<]*[\u0660-\u0669][^<]*)(<\/m:t>)/g, (m, a, t, c) => (/[\u0621-\u064AA-Za-z]/.test(t) ? m : `${a}\u202D${t}\u202C${c}`));
  }

  return `<w:p><w:pPr>`
    + `${keepNext ? '<w:keepNext/>' : ''}${keepLines ? '<w:keepLines/>' : ''}${pageBreakBefore ? '<w:pageBreakBefore/>' : ''}`
    + `${pBdr}${shdXml}${bidiXml}${spacingXml}${indXml}<w:jc w:val="${jc}"/>`
    + `</w:pPr>${innerRuns}</w:p>`;
}

/** Genuine ruled handwriting space lines (bottom+between bordered paragraphs with comfortable ~6.5mm height). */
export function docxWritingLines(count = 3, { rtl = true, color = '94A3B8', spacingBefore = 200, spacingAfter = 80, indentStart = 200, val = 'dotted', font = 'Arial', csFont = font, size = 21, keepLinesTogether = true } = {}) {
  const n = Math.max(1, Math.min(20, Math.round(Number(count) || 3)));
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push(docxParagraph('', {
      rtl, size, font, csFont, spacingBefore, spacingAfter, indentStart,
      keepNext: keepLinesTogether && i < n - 1,
      borderBottom: { color, sz: 6, val, between: true }, rich: false,
    }));
  }
  return out.join('');
}

const SIDES4 = ['top', 'left', 'bottom', 'right'];
const boxMar = (tag, v, h) => `<w:${tag}>${SIDES4.map((s, i) => `<w:${s} w:w="${i % 2 ? h : v}" w:type="dxa"/>`).join('')}</w:${tag}>`;
const tblBordersXml = (oSz, iSz, oCol, iCol = oCol, on = true) => `<w:tblBorders>${[...SIDES4, 'insideH', 'insideV'].map((s, k) => (on ? `<w:${s} w:val="single" w:sz="${k < 4 ? oSz : iSz}" w:space="0" w:color="${k < 4 ? oCol : iCol}"/>` : `<w:${s} w:val="nil"/>`)).join('')}</w:tblBorders>`;
const shdTag = (fill, fb = 'F8FAFC') => (fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${safeColor(fill, fb)}"/>` : '');
const fitAspectMm = (pw, ph, maxW, maxH, minW = 8, minH = 8) => {
  if (!(pw > 0 && ph > 0)) return { widthMm: maxW, heightMm: maxH };
  const r = pw / ph;
  let w = maxW, h = w / r;
  if (h > maxH) { h = maxH; w = h * r; }
  return { widthMm: Math.max(minW, Math.round(w * 10) / 10), heightMm: Math.max(minH, Math.round(h * 10) / 10) };
};

/** Computes sensible proportional column widths in twips when explicit `colWidths` weights aren't supplied. */
function computeColumnWidths(hdrs, bodyRows, colCount, tblW, explicitWeights) {
  if (Array.isArray(explicitWeights) && explicitWeights.length === colCount) {
    const clean = explicitWeights.map(w => Math.max(0.2, Number(w) || 1));
    const sum = clean.reduce((a, b) => a + b, 0);
    const widths = clean.map(w => Math.max(480, Math.floor((w / sum) * tblW)));
    const diff = tblW - widths.reduce((a, b) => a + b, 0);
    widths[widths.length - 1] += diff;
    return widths;
  }
  if (colCount <= 1) return [tblW];
  // Auto-proportion based on header + sample body text length (bounded so no column collapses or hogs everything)
  const cellLen = v => {
    if (v === null || v === undefined) return 0;
    if (typeof v === 'object') return v.xml ? 18 : String(v.text ?? '').length;
    return String(v).length;
  };
  const scores = new Array(colCount).fill(0);
  const sampleRows = bodyRows.slice(0, 25);
  for (let c = 0; c < colCount; c++) {
    const hLen = cellLen(hdrs[c]);
    let maxB = 0;
    let sumB = 0;
    for (const row of sampleRows) {
      const l = cellLen(Array.isArray(row) ? row[c] : '');
      if (l > maxB) maxB = l;
      sumB += l;
    }
    const avgB = sampleRows.length ? sumB / sampleRows.length : 0;
    // Narrow numeric/code columns (e.g. "م", "السؤال", "الرمز") stay tight; prose columns ("الشرح", "الوحدة") expand!
    const eff = Math.max(hLen * 0.75, Math.min(maxB, avgB * 1.45 + 3));
    scores[c] = Math.max(5, Math.min(48, eff));
  }
  const sum = scores.reduce((a, b) => a + b, 0);
  const minCol = Math.min(Math.floor(tblW / (colCount * 1.6)), 820);
  const widths = scores.map(s => Math.max(minCol, Math.floor((s / sum) * tblW)));
  const total = widths.reduce((a, b) => a + b, 0);
  if (total !== tblW) {
    // Adjust proportionally from widest column
    const scale = tblW / total;
    for (let i = 0; i < colCount; i++) widths[i] = Math.floor(widths[i] * scale);
    widths[colCount - 1] += tblW - widths.reduce((a, b) => a + b, 0);
  }
  return widths;
}

/**
 * RTL or LTR table with repeating header row, proportional column widths, cell padding,
 * optional zebra striping, total-row highlighting, and rich OMML/XML cells.
 */
export function docxTable(headers, rows, opts = {}) {
  const {
    width = A4_SHORT - 2268, headerFill = '0A1628', headerColor = 'FFFFFF', borders = true, fontSize = 20, headerFontSize = 21,
    align = null, colAligns = null, colWidths = null, cellColor = '0A1628', repeatHeader = true,
    zebra = true, zebraFill = 'F8FAFC', highlightLastRow = false, totalFill = 'EFF6FF',
    rtl = true, cellPadV = 72, cellPadH = 110, borderColor = 'CBD5E1', insideColor = 'E2E8F0',
    outerBorderSz = 4, insideBorderSz = 4, minRowHeight = 0, richMode = 'auto', keepTogether = false, keepWithNext = false,
    font = 'Arial', csFont = font,
  } = opts;
  const hdrs = Array.isArray(headers) ? headers : [];
  const bodyRows = Array.isArray(rows) ? rows : [];
  if (bodyRows.length > 500) limitErr('docx_too_many_rows', 'عدد صفوف الجدول يتجاوز الحد المسموح (500 صف).');
  const colCount = Math.max(1, hdrs.length, Array.isArray(colWidths) ? colWidths.length : 0, ...bodyRows.map(r => (Array.isArray(r) ? r.length : 0)));
  if (colCount > 20) limitErr('docx_too_many_cols', 'عدد أعمدة الجدول يتجاوز الحد المسموح (20 عمودًا).');
  if (colCount * (bodyRows.length + (hdrs.length ? 1 : 0)) > 5000) limitErr('docx_too_many_cells', 'عدد خلايا الجدول يتجاوز الحد المسموح (5000 خلية).');

  const tblW = safeInt(width, A4_SHORT - 2268, 500, 30000);
  const widths = computeColumnWidths(hdrs, bodyRows, colCount, tblW, colWidths);
  const defaultAlign = align || (rtl ? 'right' : 'left');

  const tc = (content, colIdx, fill, vAlign = 'center', span = 1) => {
    const sp = Math.max(1, Math.min(colCount - colIdx, span));
    let w = 0;
    for (let k = 0; k < sp; k++) w += widths[colIdx + k];
    return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>`
      + (sp > 1 ? `<w:gridSpan w:val="${sp}"/>` : '')
      + `${shdTag(fill, 'F8FAFC')}<w:vAlign w:val="${vAlign}"/></w:tcPr>${content}</w:tc>`;
  };

  const renderCell = (v, { isHeader = false, isTotal = false, colIdx = 0, rowFill = '', keepNext = false }) => {
    const span = (v && typeof v === 'object' && v.span > 1) ? v.span : 1;
    if (v && typeof v === 'object' && v.xml) {
      return { html: tc(v.xml, colIdx, v.fill || rowFill, v.vAlign || 'center', span), span };
    }
    const text = v === null || v === undefined ? '' : (typeof v === 'object' ? String(v.text ?? '') : String(v));
    const cellRtl = (typeof v === 'object' && v !== null && typeof v.rtl === 'boolean')
      ? v.rtl
      : (rtl && !isMostlyLatin(text));
    const cellAlign = (typeof v === 'object' && v !== null && v.align)
      || (Array.isArray(colAligns) && colAligns[colIdx])
      || (isHeader ? defaultAlign : (!cellRtl ? 'left' : defaultAlign));
    const cellFill = (typeof v === 'object' && v !== null && v.fill) || rowFill;
    const pXml = docxParagraph(text, {
      bold: isHeader || isTotal || !!(typeof v === 'object' && v?.bold),
      size: isHeader ? headerFontSize : safeInt(typeof v === 'object' ? v?.size : fontSize, fontSize, 12, 72),
      color: isHeader ? safeColor(headerColor, 'FFFFFF') : safeColor(typeof v === 'object' ? v?.color : cellColor, cellColor),
      keepNext: keepNext || !!(typeof v === 'object' && v?.keepNext),
      spacingBefore: 20,
      spacingAfter: 20,
      align: cellAlign,
      rtl: cellRtl,
      forceLtr: !cellRtl,
      font,
      csFont,
      rich: !isHeader,
      richMode: typeof v === 'object' && v?.richMode ? v.richMode : richMode,
    });
    return { html: tc(pXml, colIdx, cellFill, isHeader ? 'center' : (text.length > 60 ? 'top' : 'center'), span), span };
  };

  let headerRow = '';
  if (hdrs.length) {
    const cells = [];
    for (let i = 0; i < colCount;) {
      const c = renderCell(hdrs[i], { isHeader: true, colIdx: i, rowFill: headerFill, keepNext: keepTogether && bodyRows.length > 0 });
      cells.push(c.html);
      i += c.span;
    }
    headerRow = `<w:tr><w:trPr><w:cantSplit/>${repeatHeader ? '<w:tblHeader/>' : ''}</w:trPr>${cells.join('')}</w:tr>`;
  }

  const trH = minRowHeight > 0 ? `<w:trHeight w:val="${safeInt(minRowHeight, 400, 100, 4000)}" w:hRule="atLeast"/>` : '';
  const body = bodyRows.map((row, rIdx) => {
    const r = Array.isArray(row) ? row : [];
    const isTotal = highlightLastRow && rIdx === bodyRows.length - 1;
    const rowFill = isTotal ? totalFill : (zebra && borders && hdrs.length && rIdx % 2 === 1 ? zebraFill : '');
    const rowKeepNext = (keepTogether && rIdx < bodyRows.length - 1) || (keepWithNext && rIdx === bodyRows.length - 1);
    const cells = [];
    for (let i = 0; i < colCount;) {
      const c = renderCell(r[i], { isTotal, colIdx: i, rowFill, keepNext: rowKeepNext });
      cells.push(c.html);
      i += c.span;
    }
    return `<w:tr><w:trPr><w:cantSplit/>${trH}</w:trPr>${cells.join('')}</w:tr>`;
  }).join('');

  const oSz = safeInt(outerBorderSz, 4, 2, 24), iSz = safeInt(insideBorderSz, 4, 2, 24);
  const grid = widths.map(w => `<w:gridCol w:w="${w}"/>`).join('');
  const bidiTbl = rtl ? '<w:bidiVisual/>' : '';
  const cellMar = boxMar('tblCellMar', safeInt(cellPadV, 72, 0, 400), safeInt(cellPadH, 110, 0, 400));

  return `<w:tbl>`
    + `<w:tblPr>${bidiTbl}<w:tblW w:w="${tblW}" w:type="dxa"/><w:jc w:val="center"/>`
    + tblBordersXml(oSz, iSz, safeColor(borderColor, 'CBD5E1'), safeColor(insideColor, 'E2E8F0'), borders)
    + `<w:tblLayout w:type="fixed"/>${cellMar}</w:tblPr>`
    + `<w:tblGrid>${grid}</w:tblGrid>`
    + headerRow
    + (body || (headerRow ? '' : `<w:tr>${tc(docxParagraph('', { font, csFont }), 0, '')}</w:tr>`))
    + `</w:tbl>`;
}

function fieldRpr(o) {
  const f = safeFont(o.font, 'Arial'), cf = safeFont(o.csFont, f);
  const rt = o.rtl === false ? '<w:rtl w:val="0"/><w:lang w:val="en-US"/>' : '<w:rtl/><w:lang w:val="en-US" w:bidi="ar-SA"/>';
  return `<w:rPr><w:rFonts w:ascii="${xmlEsc(f)}" w:hAnsi="${xmlEsc(f)}" w:cs="${xmlEsc(cf)}"/>${o.bold ? '<w:b/><w:bCs/>' : ''}<w:color w:val="${o.color}"/><w:sz w:val="${o.size}"/><w:szCs w:val="${o.size}"/>${rt}</w:rPr>`;
}
const fldC = (rpr, t) => `<w:r>${rpr}<w:fldChar w:fldCharType="${t}"/></w:r>`;
const fldI = (rpr, s) => `<w:r>${rpr}<w:instrText xml:space="preserve">${s}</w:instrText></w:r>`;

function fieldRuns(instr, placeholder, o) {
  const r = fieldRpr(o);
  return fldC(r, 'begin') + fldI(r, ` ${instr} `) + fldC(r, 'separate') + `<w:r>${r}<w:t>${xmlEsc(placeholder)}</w:t></w:r>` + fldC(r, 'end');
}

function ifContRuns(totalFld, text, o) {
  const r = fieldRpr(o);
  return fldC(r, 'begin') + fldI(r, ' IF ') + fieldRuns('PAGE', '1', o) + fldI(r, ' &lt; ') + fieldRuns(totalFld, '1', o)
    + fldI(r, ` &quot;${xmlEsc(text)}&quot; &quot;&quot; `) + fldC(r, 'separate') + `<w:r>${r}<w:t/></w:r>` + fldC(r, 'end');
}

function emptyHeaderXml(badgeText = '', rtlSection = true, { font = 'Arial', csFont = font } = {}) {
  const inner = badgeText
    ? docxParagraph(badgeText, { bold: true, size: 16, color: 'DC2626', font, csFont, spacingBefore: 0, spacingAfter: 0, align: 'center', rtl: rtlSection, forceLtr: !rtlSection, enableOmml: false })
    : '<w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr></w:p>';
  return XML_DECL + `<w:hdr xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:m="${NS_M}">${inner}</w:hdr>`;
}

function headerXml(text, rtlSection = true, { font = 'Arial', csFont = font, keyBadge = '' } = {}) {
  const base = { size: 17, color: '334155', font, csFont, spacingAfter: 40, align: 'center', rtl: rtlSection, forceLtr: !rtlSection, borderBottom: { color: 'CBD5E1', sz: 4, val: 'single' }, enableOmml: false };
  const pXml = keyBadge
    ? docxParagraph('', { ...base, runs: [{ text }, { text: '  ·  ', color: '94A3B8' }, { text: keyBadge, bold: true, color: 'DC2626' }] })
    : docxParagraph(text, base);
  return XML_DECL + `<w:hdr xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:m="${NS_M}">${pXml}</w:hdr>`;
}

function footerXml(note, { saudi = false, isLtr = false, perFormSections = false, font = 'Arial', csFont = font, isKey = false } = {}) {
  const enF = saudi && isLtr, ro = { size: 17, color: '334155', font, csFont, rtl: !enF, forceLtr: enF };
  const totalFld = perFormSections ? 'SECTIONPAGES' : 'NUMPAGES';
  const contXml = saudi ? ifContRuns(totalFld, isLtr ? '  ·  Continued →' : '  ·  يتبع ←', { ...ro, bold: true }) : '';
  const p = `<w:p><w:pPr>${enF ? '<w:bidi w:val="0"/>' : '<w:bidi/>'}<w:spacing w:before="20" w:after="0"/><w:jc w:val="center"/></w:pPr>`
    + runXml(enF ? 'Page ' : (saudi ? 'الصفحة ' : 'صفحة '), ro) + fieldRuns('PAGE', '1', ro) + runXml(enF ? ' of ' : ' من ', ro) + fieldRuns(totalFld, '1', ro) + contXml + `</w:p>`;
  const nOpts = { size: saudi ? 15 : 16, color: saudi ? (isKey ? 'DC2626' : '64748B') : '475569', font, csFont, spacingBefore: saudi ? 16 : 0, spacingAfter: 0, align: 'center', enableOmml: false };
  const noteP = Array.isArray(note) ? docxParagraph('', { ...nOpts, runs: note }) : (note ? docxParagraph(note, { ...nOpts, bold: saudi && isKey }) : '');
  return XML_DECL + `<w:ftr xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:m="${NS_M}">${saudi ? `${p}${noteP}` : `${noteP}${p}`}</w:ftr>`;
}

function stylesXml({ font, csFont, rtlSection = true }) {
  const bidi = rtlSection ? '<w:bidi/>' : '';
  return XML_DECL + `<w:styles xmlns:w="${NS_W}">`
    + `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${xmlEsc(font)}" w:eastAsia="${xmlEsc(font)}" w:hAnsi="${xmlEsc(font)}" w:cs="${xmlEsc(csFont)}"/>`
    + `<w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US" w:eastAsia="en-US"${rtlSection ? ' w:bidi="ar-SA"' : ''}/></w:rPr></w:rPrDefault>`
    + `<w:pPrDefault><w:pPr><w:spacing w:after="100" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
    + `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr>${bidi}<w:jc w:val="start"/></w:pPr>${rtlSection ? '<w:rPr><w:rtl/></w:rPr>' : ''}</w:style>`
    + `<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/><w:unhideWhenUsed/></w:style>`
    + `<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/><w:tblPr>${rtlSection ? '<w:bidiVisual/>' : ''}<w:tblInd w:w="0" w:type="dxa"/>${boxMar('tblCellMar', 72, 110)}</w:tblPr></w:style>`
    + `<w:style w:type="numbering" w:default="1" w:styleId="NoList"><w:name w:val="No List"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/></w:style>`
    + `<w:style w:type="paragraph" w:styleId="Header"><w:name w:val="header"/><w:basedOn w:val="Normal"/><w:pPr>${bidi}<w:jc w:val="center"/></w:pPr></w:style>`
    + `<w:style w:type="paragraph" w:styleId="Footer"><w:name w:val="footer"/><w:basedOn w:val="Normal"/><w:pPr>${bidi}<w:jc w:val="center"/></w:pPr></w:style>`
    + `</w:styles>`;
}

function settingsXml(rtlSection = true) {
  return XML_DECL + `<w:settings xmlns:w="${NS_W}">`
    + `<w:zoom w:percent="100"/><w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/>`
    + `<w:updateFields w:val="true"/>`
    + `<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat>`
    + `<w:themeFontLang w:val="en-US"${rtlSection ? ' w:bidi="ar-SA"' : ''}/>`
    + `</w:settings>`;
}

function isoCreated(createdAt, issuedAt) {
  const c = String(createdAt || '');
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(c)) return c;
  const d = String(issuedAt || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return `${d}T00:00:00Z`;
  return '2026-01-01T00:00:00Z';
}

function coreXml({ title, subject, creator, created, rtlSection = true }) {
  return XML_DECL + `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">`
    + `<dc:title>${xmlEsc(title)}</dc:title>`
    + (subject ? `<dc:subject>${xmlEsc(subject)}</dc:subject>` : '')
    + `<dc:creator>${xmlEsc(creator)}</dc:creator><cp:lastModifiedBy>${xmlEsc(creator)}</cp:lastModifiedBy>`
    + `<dc:language>${rtlSection ? 'ar-SA' : 'en-US'}</dc:language>`
    + `<dcterms:created xsi:type="dcterms:W3CDTF">${created}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${created}</dcterms:modified>`
    + `</cp:coreProperties>`;
}

function appXml() {
  return XML_DECL + `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">`
    + `<Application>Wisaa Platform</Application><DocSecurity>0</DocSecurity><Company>Wisaa</Company><AppVersion>16.0000</AppVersion>`
    + `</Properties>`;
}

/**
 * Low-level package builder: wraps body XML into a complete, Word-valid .docx (sync, stored zip).
 * Supports optional `media` registry (PNG, QR PNG, Vector SVG via Office 2016+ asvg:svgBlip).
 */
export function buildDocxPackage(bodyXml, opts = {}) {
  const {
    title = 'مستند وِساع', subject = '', creator = 'منصة وِساع', orientation = 'portrait',
    margins = 1020, headerDist = 520, footerDist = 520, borderSpace = 24, differentFirstPage = false,
    headerText = title, footerNote = '', headerFooter = true, pageNumbers = true, pageBorder = false,
    font = 'Arial', csFont = 'Arial', createdAt = '', issuedAt = '', vAlign = '', media = null, rtlSection = true, isLtr = false,
    perFormSections = false, firstHeaderBadge = '', headerKeyBadge = '', isKey = false,
  } = opts;
  const landscape = orientation === 'landscape';
  const [mTop, mRight, mBottom, mLeft] = margins && typeof margins === 'object'
    ? ['top', 'right', 'bottom', 'left'].map(k => safeInt(margins[k], 1020, 0, 4000))
    : new Array(4).fill(safeInt(margins, 1020, 0, 4000));
  const hDist = safeInt(headerDist, 520, 0, 2000);
  const fDist = safeInt(footerDist, 520, 0, 2000);
  const bSpace = safeInt(borderSpace, 24, 0, 31);
  const f = safeFont(font, 'Arial');
  const cf = safeFont(csFont, 'Arial');
  const withHF = headerFooter !== false;
  const diffFirst = withHF && !!differentFirstPage;
  const mediaItems = Array.isArray(media?.items) ? media.items : [];
  const hasPng = mediaItems.some(it => it.ext === 'png');
  const hasJpeg = mediaItems.some(it => it.ext === 'jpeg');
  const hasSvg = mediaItems.some(it => it.ext === 'svg');

  const pgSz = landscape
    ? `<w:pgSz w:w="${A4_LONG}" w:h="${A4_SHORT}" w:orient="landscape"/>`
    : `<w:pgSz w:w="${A4_SHORT}" w:h="${A4_LONG}"/>`;
  const borderColor = typeof pageBorder === 'string' ? safeColor(pageBorder, '1D4ED8') : '1D4ED8';
  const pgBorders = pageBorder
    ? `<w:pgBorders w:offsetFrom="page">${SIDES4.map(s => `<w:${s} w:val="double" w:sz="12" w:space="${bSpace}" w:color="${borderColor}"/>`).join('')}</w:pgBorders>`
    : '';
  // CT_SectPr order: headerReference/footerReference, pgSz, pgMar, pgBorders, pgNumType, cols, vAlign, titlePg, bidi
  const sectPr = `<w:sectPr>`
    + (withHF
      ? `<w:headerReference w:type="default" r:id="rIdHeader1"/>`
        + (diffFirst ? `<w:headerReference w:type="first" r:id="rIdHeader2"/>` : '')
        + `<w:footerReference w:type="default" r:id="rIdFooter1"/>`
        + (diffFirst ? `<w:footerReference w:type="first" r:id="rIdFooter2"/>` : '')
      : '')
    + pgSz
    + `<w:pgMar w:top="${mTop}" w:right="${mRight}" w:bottom="${mBottom}" w:left="${mLeft}" w:header="${hDist}" w:footer="${fDist}" w:gutter="0"/>`
    + pgBorders
    + (perFormSections ? '<w:pgNumType w:start="1"/>' : '')
    + `<w:cols w:space="708"/>`
    + (['center', 'top', 'bottom', 'both'].includes(vAlign) ? `<w:vAlign w:val="${vAlign}"/>` : '')
    + (diffFirst ? `<w:titlePg/>` : '')
    + (rtlSection ? `<w:bidi/>` : '') + `</w:sectPr>`;
  const finalBodyXml = perFormSections
    ? String(bodyXml || '').replace(/<!--WISAA_FORM_SECTPR-->/g, `<w:p><w:pPr>${sectPr}</w:pPr></w:p>`)
    : bodyXml;

  const documentXml = XML_DECL
    + `<w:document xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:m="${NS_M}" xmlns:wp="${NS_WP}" xmlns:a="${NS_A}" xmlns:pic="${NS_PIC}"><w:body>`
    + finalBodyXml
    + sectPr
    + `</w:body></w:document>`;

  const WML_CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
  const overrides = [
    ['/word/document.xml', `${WML_CT}document.main+xml`],
    ['/word/styles.xml', `${WML_CT}styles+xml`],
    ['/word/settings.xml', `${WML_CT}settings+xml`],
    ...(withHF ? [
      ['/word/header1.xml', `${WML_CT}header+xml`],
      ...(diffFirst ? [['/word/header2.xml', `${WML_CT}header+xml`]] : []),
      ['/word/footer1.xml', `${WML_CT}footer+xml`],
      ...(diffFirst ? [['/word/footer2.xml', `${WML_CT}footer+xml`]] : []),
    ] : []),
    ['/docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml'],
    ['/docProps/app.xml', 'application/vnd.openxmlformats-officedocument.extended-properties+xml'],
  ];
  const contentTypesXml = XML_DECL
    + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
    + `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`
    + `<Default Extension="xml" ContentType="application/xml"/>`
    + (hasPng ? `<Default Extension="png" ContentType="image/png"/>` : '')
    + (hasJpeg ? `<Default Extension="jpeg" ContentType="image/jpeg"/>` : '')
    + (hasSvg ? `<Default Extension="svg" ContentType="image/svg+xml"/>` : '')
    + overrides.map(([p, t]) => `<Override PartName="${p}" ContentType="${t}"/>`).join('')
    + `</Types>`;

  const REL_O = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  const rel = (id, type, target) => `<Relationship Id="${id}" Type="${type}" Target="${target}"/>`;
  const relsXml = XML_DECL + `<Relationships xmlns="${NS_PKG_REL}">`
    + rel('rId1', `${REL_O}officeDocument`, 'word/document.xml')
    + rel('rId2', 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', 'docProps/core.xml')
    + rel('rId3', `${REL_O}extended-properties`, 'docProps/app.xml')
    + `</Relationships>`;

  const mediaRels = mediaItems.map(it => rel(it.rId, `${REL_O}image`, it.partName.replace(/^word\//, ''))).join('');
  const wordRelsXml = XML_DECL + `<Relationships xmlns="${NS_PKG_REL}">`
    + rel('rIdStyles', `${REL_O}styles`, 'styles.xml')
    + rel('rIdSettings', `${REL_O}settings`, 'settings.xml')
    + (withHF ? rel('rIdHeader1', `${REL_O}header`, 'header1.xml')
      + (diffFirst ? rel('rIdHeader2', `${REL_O}header`, 'header2.xml') : '')
      + rel('rIdFooter1', `${REL_O}footer`, 'footer1.xml')
      + (diffFirst ? rel('rIdFooter2', `${REL_O}footer`, 'footer2.xml') : '') : '')
    + mediaRels + `</Relationships>`;

  const files = [
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: relsXml },
    { name: 'docProps/core.xml', content: coreXml({ title, subject, creator, created: isoCreated(createdAt, issuedAt), rtlSection }) },
    { name: 'docProps/app.xml', content: appXml() },
    { name: 'word/_rels/document.xml.rels', content: wordRelsXml },
    { name: 'word/document.xml', content: documentXml },
    { name: 'word/styles.xml', content: stylesXml({ font: f, csFont: cf, rtlSection }) },
    { name: 'word/settings.xml', content: settingsXml(rtlSection) },
  ];
  if (withHF) {
    const ftrXml = pageNumbers ? footerXml(footerNote, { saudi: diffFirst, isLtr, perFormSections, font: f, csFont: cf, isKey }) : (XML_DECL + `<w:ftr xmlns:w="${NS_W}" xmlns:r="${NS_R}">${docxParagraph(footerNote, { size: 16, color: '475569', font: f, csFont: cf, spacingAfter: 0, align: 'center', enableOmml: false })}</w:ftr>`);
    files.push({ name: 'word/header1.xml', content: headerXml(headerText, rtlSection, { font: f, csFont: cf, keyBadge: headerKeyBadge }) });
    if (diffFirst) files.push({ name: 'word/header2.xml', content: emptyHeaderXml(firstHeaderBadge, rtlSection, { font: f, csFont: cf }) });
    files.push({ name: 'word/footer1.xml', content: ftrXml });
    if (diffFirst) files.push({ name: 'word/footer2.xml', content: ftrXml });
  }
  for (const it of mediaItems) {
    files.push({ name: it.partName, content: it.content });
  }
  return buildZipStored(files);
}

/**
 * Converts a `pages` array into body XML, one page per item (page break before every page except the first).
 * Supported block types: 'p' | 'table' | 'spacer' | 'writingLines' | 'qr' | 'svg' | 'png' | 'xml'
 */
export function pagesToBodyXml(pages, { tableWidth, media = null } = {}) {
  const out = [];
  (Array.isArray(pages) ? pages : []).forEach((page, pi) => {
    const blocks = Array.isArray(page?.blocks) ? page.blocks
      : (Array.isArray(page?.paragraphs) ? page.paragraphs.map(p => ({ type: 'p', ...p })) : []);
    let first = true;
    const needBreak = pi > 0;
    for (const blk of blocks) {
      if (!blk || typeof blk !== 'object') continue;
      const pb = first && needBreak;
      const addBrk = () => { if (pb) out.push(docxParagraph('', { pageBreakBefore: true, size: 2, spacingAfter: 0, rich: false })); };
      const addMedia = (drw, capSz = 18, capOpts = {}) => {
        out.push(docxParagraph('', { rawRunXml: drw, align: blk.align || 'center', spacingBefore: 60, spacingAfter: 40, pageBreakBefore: pb }));
        if (blk.caption) out.push(docxParagraph(blk.caption, { size: capSz, color: '475569', align: blk.align || 'center', spacingAfter: 100, ...capOpts }));
      };
      if (blk.type === 'table') { addBrk(); out.push(docxTable(blk.headers || [], blk.rows || [], { width: tableWidth, ...blk })); }
      else if (blk.type === 'spacer') out.push(docxParagraph('', { size: safeInt(blk.size, 12, 2, 400), spacingAfter: 0, pageBreakBefore: pb, rich: false }));
      else if (blk.type === 'writingLines') { addBrk(); out.push(docxWritingLines(blk.count || 3, blk)); }
      else if (blk.type === 'qr' && media && blk.url) addMedia(media.addQr(blk.url, { sizeMm: blk.sizeMm || 24, alt: blk.alt || 'رمز QR' }), 17, { rtl: !isMostlyLatin(blk.caption), enableOmml: false });
      else if (blk.type === 'svg' && media && blk.svg) addMedia(media.addSvg(blk.svg, { widthMm: blk.widthMm || 88, heightMm: blk.heightMm || 52, alt: blk.alt || 'شكل توضيحي' }));
      else if (blk.type === 'png' && media && blk.bytes) addMedia(media.addPng(blk.bytes, { widthMm: blk.widthMm || 88, heightMm: blk.heightMm || 52, alt: blk.alt || 'صورة' }));
      else if (blk.type === 'xml' && blk.xml) { addBrk(); out.push(String(blk.xml)); }
      else out.push(docxParagraph(blk.text, { ...blk, pageBreakBefore: pb || !!blk.pageBreakBefore }));
      first = false;
    }
    if (first) out.push(docxParagraph('', { pageBreakBefore: needBreak, rich: false }));
  });
  // Body must end with a paragraph after a table (Word requirement)
  if (out.length && out[out.length - 1].startsWith('<w:tbl>')) out.push(docxParagraph('', { size: 2, spacingAfter: 0, rich: false }));
  return out.join('');
}

function qrCardTable(mediaReg, usable, url, label, sizeMm = 24) {
  const drw = mediaReg.addQr(url, { sizeMm, alt: 'رمز QR للتحقق' });
  return docxTable([], [[
    { xml: docxParagraph(label, { bold: true, size: 20, spacingAfter: 40 }) + docxParagraph(url, { size: 18, color: '1D4ED8', rtl: false, align: 'left', spacingAfter: 0, enableOmml: false }) },
    { xml: docxParagraph('', { rawRunXml: drw, align: 'center', spacingAfter: 0 }), vAlign: 'center' },
  ]], { width: usable, borders: true, borderColor: 'CBD5E1', colWidths: [4.2, 1.3], repeatHeader: false, zebra: false, cellPadV: 80, cellPadH: 100 });
}

export function buildArabicDocx({
  title = 'مستند وِساع',
  subtitle = '',
  documentIdentity = 'هوية منصة وِساع',
  templateOrigin = 'مصمم للمنصة',
  contentStatus = 'مسودة',
  approvalStatus = 'لم يقدم',
  docVersion = 'v1.0',
  issuedAt = new Date().toISOString().slice(0, 10),
  sections = [],
  tables = [],
  orientation = 'portrait',
  pages = null,
  showProvenance = true,
  headerFooter = true,
  footerNote = '',
  pageBorder = false,
  createdAt = '',
  brandLogoSvg = '',
  qrUrl = '',
  qrCaption = '',
  media = null,
} = {}) {
  const landscape = orientation === 'landscape';
  const usable = (landscape ? A4_LONG : A4_SHORT) - 2 * 1020;
  const mediaReg = media || createDocxMediaRegistry();
  const bodyParts = [];

  if (Array.isArray(pages) && pages.length) {
    if (pages.length > 500) limitErr('docx_too_many_pages', 'عدد الصفحات يتجاوز الحد المسموح (500 صفحة).');
    bodyParts.push(pagesToBodyXml(pages, { tableWidth: usable, media: mediaReg }));
  } else {
    if (Array.isArray(sections) && sections.length > 100) limitErr('docx_too_many_sections', 'عدد الأقسام يتجاوز الحد المسموح (100 قسم).');
    if (Array.isArray(tables) && tables.length > 20) limitErr('docx_too_many_tables', 'عدد الجداول يتجاوز الحد المسموح (20 جدولًا).');

    if (brandLogoSvg) {
      const logoRun = mediaReg.addSvg(brandLogoSvg, { widthMm: 36, heightMm: 10.9, name: 'wisaa-mono-logo', alt: 'شعار وِساع' });
      bodyParts.push(docxTable(
        [],
        [[
          { xml: docxParagraph(title, { bold: true, size: 32, color: '0A1628', keepNext: true, spacingAfter: 40 })
            + (subtitle ? docxParagraph(subtitle, { size: 22, color: '475569', spacingAfter: 0 }) : '') },
          { xml: docxParagraph('', { rawRunXml: logoRun, align: 'left', spacingAfter: 0 }), vAlign: 'center' },
        ]],
        { width: usable, borders: false, colWidths: [4.2, 1.3], repeatHeader: false, zebra: false, cellPadV: 20, cellPadH: 40 },
      ));
      bodyParts.push(docxParagraph('', { size: 6, spacingAfter: 80, borderBottom: { color: '1D4ED8', sz: 12, val: 'single' }, rich: false }));
    } else {
      bodyParts.push(docxParagraph(title, { bold: true, size: 34, color: '0A1628', keepNext: true, spacingAfter: 80 }));
      if (subtitle) bodyParts.push(docxParagraph(subtitle, { size: 23, color: '475569', spacingAfter: 140 }));
    }

    if (showProvenance !== false) {
      bodyParts.push(docxTable(
        ['هوية المستند', 'أصل القالب', 'حالة المحتوى', 'حالة الاعتماد', 'الإصدار والتاريخ'],
        [[documentIdentity, templateOrigin, contentStatus, approvalStatus, { text: `${docVersion} — ${issuedAt}`, rtl: false, align: 'center' }]],
        { width: usable, colWidths: [2.3, 1.6, 1.4, 1.7, 1.8], zebra: false },
      ));
      bodyParts.push(docxParagraph('تنبيه: اختيار هوية المدرسة أو القالب لا يغيّر علامة المنصة ولا يعني اعتمادًا رسميًا تلقائيًا للمحتوى.', { size: 17, color: '475569', spacingAfter: 140 }));
    }

    let paragraphBudget = 0;
    const chkPara = () => { if (++paragraphBudget > 2500) limitErr('docx_too_many_paragraphs', 'عدد الفقرات يتجاوز الحد المسموح (2500 فقرة).'); };
    for (const sec of Array.isArray(sections) ? sections : []) {
      if (!sec || typeof sec !== 'object') continue;
      let pendingBreak = !!sec.pageBreakBefore;
      const take = () => { const v = pendingBreak; pendingBreak = false; return v; };
      if (sec.heading) { chkPara(); bodyParts.push(docxParagraph(sec.heading, { bold: true, size: 26, color: '1D4ED8', keepNext: true, spacingBefore: 120, spacingAfter: 80, pageBreakBefore: take() })); }
      if (sec.body) {
        for (const line of String(sec.body).split(/\r?\n/)) {
          if (!line.trim()) continue;
          chkPara();
          const lineRtl = typeof sec.rtl === 'boolean' ? sec.rtl : !isMostlyLatin(line);
          if (/\.{18,}/.test(line)) {
            const prefix = line.replace(/\.{18,}.*$/, '').trim();
            if (prefix) bodyParts.push(docxParagraph(prefix, { size: 21, bold: true, color: '334155', spacingBefore: 70, spacingAfter: 20, keepNext: true, pageBreakBefore: take(), rtl: lineRtl }));
            bodyParts.push(docxWritingLines(1, { rtl: lineRtl, spacingBefore: prefix ? 120 : 180, spacingAfter: 70 }));
          } else {
            bodyParts.push(docxParagraph(line, { size: 22, spacingBefore: 0, spacingAfter: 70, pageBreakBefore: take(), rtl: lineRtl }));
          }
        }
      }
      if (sec.svg) {
        const drw = mediaReg.addSvg(sec.svg, { widthMm: sec.widthMm || 88, heightMm: sec.heightMm || 52, alt: sec.alt || 'شكل توضيحي' });
        bodyParts.push(docxParagraph('', { rawRunXml: drw, align: 'center', spacingBefore: 60, spacingAfter: 60, pageBreakBefore: take() }));
      }
      if (sec.qrUrl) bodyParts.push(qrCardTable(mediaReg, usable, sec.qrUrl, sec.qrLabel || 'امسح رمز الاستجابة السريعة (QR) للوصول إلى رابط الشاهد الرقمي:', sec.qrSizeMm || 24));
      if (sec.sourceRef) bodyParts.push(docxParagraph(`المصدر / لقطة البيانات: ${sec.sourceRef}`, { size: 17, color: '475569', spacingAfter: 110, pageBreakBefore: take(), enableOmml: false }));
      if (pendingBreak) bodyParts.push(docxParagraph('', { pageBreakBefore: true, rich: false }));
    }

    for (const tbl of Array.isArray(tables) ? tables : []) {
      if (!tbl || typeof tbl !== 'object') continue;
      let pendingBreak = !!tbl.pageBreakBefore;
      if (tbl.caption) { bodyParts.push(docxParagraph(tbl.caption, { bold: true, size: 24, color: '0A1628', keepNext: true, spacingBefore: 100, spacingAfter: 60, pageBreakBefore: pendingBreak })); pendingBreak = false; }
      if (Array.isArray(tbl.headers) && Array.isArray(tbl.rows)) {
        if (pendingBreak) bodyParts.push(docxParagraph('', { pageBreakBefore: true, size: 2, spacingAfter: 0, rich: false }));
        bodyParts.push(docxTable(tbl.headers, tbl.rows, { width: usable, colWidths: tbl.colWidths, colAligns: tbl.colAligns, highlightLastRow: !!tbl.highlightLastRow, fontSize: tbl.fontSize || 20, headerFontSize: tbl.headerFontSize || 21, rtl: tbl.rtl !== false }));
        bodyParts.push(docxParagraph('', { size: 10, spacingAfter: 80, rich: false }));
      }
    }

    if (qrUrl) {
      bodyParts.push(qrCardTable(mediaReg, usable, qrUrl, qrCaption || 'رمز الاستجابة السريعة (QR) للتحقق من المستند:'), docxParagraph('', { size: 6, spacingAfter: 40, rich: false }));
    }
  }

  return buildDocxPackage(bodyParts.join(''), {
    title: String(title ?? ''),
    subject: String(subtitle ?? ''),
    orientation: landscape ? 'landscape' : 'portrait',
    headerText: String(title ?? ''),
    footerNote: footerNote ? String(footerNote) : `${documentIdentity} — ${docVersion}`,
    headerFooter: headerFooter !== false,
    pageBorder,
    issuedAt,
    createdAt,
    media: mediaReg,
  });
}

const AR_D = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
// Arabic-variable algebraic equations/inequalities (e.g. `3س - 5 = 10`, `2س + 4 ≤ 12`) stay unified in RTL text
const AR_VAR_EQ_RE = /(?<![A-Za-z0-9\u0600-\u06FF])(?:[0-9\u0660-\u0669]+\s*)?[سصعنهكمأبجد]\s*(?:[=+−\-×÷·≤≥≠<>]\s*(?:[±−\-]?\s*[0-9\u0660-\u0669]+(?:\.[0-9\u0660-\u0669]+)?\s*[سصعنهكمأبجد]?|[سصعنهكمأبجد])\s*)+/g;
const SIGNED_NUM_RE = /^[±−-]\s*[0-9\u0660-\u0669]+(?:[.\u066B][0-9\u0660-\u0669]+)?$/;
const PLAIN_NUM_RE = /^[0-9\u0660-\u0669]+(?:[.\u066B][0-9\u0660-\u0669]+)?$/;
const inlineOmmlNum = (txt, size = 20, color = '0F172A') => {
  const safe = /[\u0660-\u0669]/.test(txt) ? `\u202D${txt}\u202C` : txt;
  return `<w:r><w:t/></w:r><m:oMath><m:r><m:rPr><m:nor/></m:rPr><w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math" w:cs="Cambria Math"/><w:color w:val="${color}"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/><w:rtl w:val="0"/><w:lang w:val="en-US"/></w:rPr><m:t>${xmlEsc(safe)}</m:t></m:r></m:oMath>`;
};
const DOCX_COLORS = {
  teal: ['1D4ED8', 'EFF6FF', 'F8FAFC'], sky: ['0A1628', 'F1F5F9', 'F8FAFC'],
  indigo: ['1E40AF', 'EEF2FF', 'F8FAFC'], violet: ['6D28D9', 'EDE9FE', 'F5F3FF'],
  rose: ['B91C1C', 'FEF2F2', 'FFF5F5'], amber: ['B45309', 'FEF3C7', 'FFFBEB'],
  emerald: ['059669', 'ECFDF5', 'F0FDF4'], bw: ['111827', 'F3F4F6', 'FAFAFA'],
};
const EXAM_FONT_MAP = {
  majalla: 'Sakkal Majalla',
  traditional: 'Traditional Arabic',
  arial: 'Arial',
  default: 'Arial',
};
const accentPalette = c => { const [main, tint, soft] = DOCX_COLORS[c] || DOCX_COLORS.teal; return { main, tint, soft, border: main }; };
const SAUDI_ORD = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر'];
const SEC_META = {
  mcq: ['الاختيار من متعدد', 'Multiple Choice', 'اختر الإجابة الصحيحة لكل فقرة مما يلي:', 'Choose the correct answer for each item:'],
  tf: ['الصواب والخطأ', 'True or False', 'ضع علامة (✓) أمام العبارة الصحيحة وعلامة (✗) أمام العبارة الخاطئة:', 'Mark (T) for True or (F) for False:'],
  reading: ['فهم المقروء', 'Reading Comprehension', 'اقرأ النص التالي ثم أجب عن الأسئلة:', 'Read the passage and answer:'],
  match: ['المزاوجة', 'Matching', 'زاوج بين العمود (أ) وما يناسبه من العمود (ب):', 'Match each item in Column (A) with its pair in Column (B):'],
  order: ['الترتيب', 'Ordering', 'رتّب العناصر التالية بالترتيب الصحيح:', 'Put the following items in the correct order:'],
  fill: ['أكمل الفراغ', 'Fill in the Blanks', 'أكمل الفراغات التالية:', 'Complete the blanks:'],
  written: ['الأسئلة المقالية والإجابة القصيرة', 'Written Questions', 'أجب في الفراغ المخصص لكل سؤال:', 'Answer each question in the space provided:'],
};
const OPT_TYPES = new Set(['mcq', 'multi_select', 'missing_letter', 'harakat_practice']);
const OMR_TYPES = new Set(['mcq', 'true_false', 'tf', 'multi_select', 'missing_letter', 'harakat_practice']);
const MATCH_TYPES = new Set(['matching', 'word_image_match', 'image_labeling', 'classification', 'match']);
const ORDER_TYPES = new Set(['word_order', 'sentence_order', 'image_sequence', 'order']);
const LONG_TYPES = new Set(['essay', 'guided_writing', 'rewrite']);
const LETTER_IDX = { 'أ': 0, 'ا': 0, 'إ': 0, 'آ': 0, a: 0, 'ب': 1, b: 1, 'ج': 2, c: 2, 'د': 3, d: 3, 'هـ': 4, 'ه': 4, e: 4, 'و': 5, f: 5 };
const EN_FORM_MAP = { 'أ': 'A', 'ب': 'B', 'ج': 'C', 'د': 'D' };
const EN_TERM_MAP = { 'الفصل الدراسي الأول': 'First Term', 'الفصل الدراسي الثاني': 'Second Term' };
const EN_ROUND_MAP = { 'الدور الأول': 'First Session', 'الدور الثاني': 'Second Session', 'البديل': 'Makeup' };
const EN_PERIOD_MAP = { 'الأولى': '1st', 'الثانية': '2nd', 'الثالثة': '3rd' };
const EN_SUBJ_MAP = { 'اللغة الإنجليزية': 'English Language', 'كفايات الإنجليزية (STEP)': 'English (STEP)', 'الإنجليزية': 'English' };
const EN_GRADE_MAP = { 'اختبار كفايات STEP': 'STEP Proficiency' };
const LOGO_DATA_URL_RE = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=\r\n]+)$/;
const SAUDI_DISC = 'أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي';
const SAUDI_KEY_DISC = 'مفتاح إجابة سري للمعلم فقط — أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي';
const clipOpt = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const toAsciiDigits = s => String(s ?? '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

/** Strictly validates & decodes a sanitized PNG/JPEG data URL (<= 160 KiB decoded) and preserves aspect ratio within 24×16 mm. */
export function parseLogoDataUrl(raw, { maxW = 24, maxH = 16 } = {}) {
  const s = typeof raw === 'string' ? raw.trim() : '';
  const m = s.length >= 32 && s.length <= 220000 && LOGO_DATA_URL_RE.exec(s);
  if (!m) return null;
  const ext = m[1] === 'jpeg' ? 'jpeg' : 'png';
  let bin;
  try { bin = atob(m[2].replace(/\s+/g, '')); } catch { return null; }
  const len = bin.length;
  if (len < 16 || len > 165000) return null;
  const b = new Uint8Array(len);
  for (let i = 0; i < len; i++) b[i] = bin.charCodeAt(i);
  let pw = 0, ph = 0;
  if (ext === 'png') {
    if (len < 24 || [137, 80, 78, 71, 13, 10, 26, 10].some((v, i) => b[i] !== v)) return null;
    pw = ((b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19]) >>> 0;
    ph = ((b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23]) >>> 0;
  } else {
    if (b[0] !== 0xFF || b[1] !== 0xD8 || b[2] !== 0xFF) return null;
    for (let i = 2; i + 9 < len && b[i] === 0xFF;) {
      const mk = b[i + 1], sl = (b[i + 2] << 8) | b[i + 3];
      if (mk === 0xD9 || mk === 0xDA || sl < 2) break;
      if ((mk >= 0xC0 && mk <= 0xCF) && mk !== 0xC4 && mk !== 0xC8 && mk !== 0xCC) { ph = (b[i + 5] << 8) | b[i + 6]; pw = (b[i + 7] << 8) | b[i + 8]; break; }
      i += 2 + sl;
    }
  }
  return { ext, bytes: b, ...fitAspectMm(pw, ph, maxW, maxH, 8, 8) };
}

const normGen = (v, mVal, fVal) => {
  const s = clipOpt(v, 16).toLowerCase();
  return s === 'boys' || s === 'male' ? mVal : s === 'girls' || s === 'female' ? fVal : 'neutral';
};
const isInPlaceOpt = o => (o?.inPlaceKey !== undefined && o.inPlaceKey !== null && o.inPlaceKey !== ''
  ? (o.inPlaceKey === true || o.inPlaceKey === '1' || o.inPlaceKey === 1 || o.inPlaceKey === 'true')
  : clipOpt(o?.keyStyle, 16).toLowerCase() === 'inplace');

/** Shared Saudi/Print option normalizer for catalog-api, feature-create, and feature-blueprint. */
export function normalizeSaudiPrintOpts(raw = {}, def = {}) {
  const o = raw || {};
  const tplRaw = clipOpt(o.tpl ?? o.template, 20);
  const hdrRaw = clipOpt(o.hdr ?? o.header, 20);
  const alias = tplRaw === 'saudi';
  const tpl = !alias && (tplRaw === 'worksheet' || tplRaw === 'booklet') ? tplRaw : 'exam';
  const school = clipOpt(o.schoolName || o.school, 80);
  const teacher = clipOpt(o.teacher, 60);
  const hdr = (alias || hdrRaw === 'saudi') ? 'saudi' : hdrRaw === 'full' ? 'full' : hdrRaw === 'simple' ? 'simple' : (def.defaultHdr || 'saudi');
  const isSaudi = hdr === 'saudi';
  const b = (v, d) => (v === undefined || v === null || v === '' ? d : v === true || v === '1' || v === 1 || v === 'true');
  const ministry = isSaudi ? b(o.ministry, false) : false;
  const rawLogo = typeof o.logoDataUrl === 'string' ? o.logoDataUrl.trim() : '';
  const logoDataUrl = (isSaudi && rawLogo.length >= 32 && rawLogo.length <= 220000 && LOGO_DATA_URL_RE.test(rawLogo)) ? rawLogo : '';
  const fontKey = Object.hasOwn(EXAM_FONT_MAP, o.font) ? o.font : 'default';
  const mirror = (o.clicheTemplate ?? o.mirror) === 'detailed' ? 'detailed' : 'compact';
  return {
    hdr, tpl, school, teacher, ministry,
    border: b(o.border, isSaudi),
    sigTable: b(o.sigTable, isSaudi && tpl === 'exam'),
    basmala: isSaudi ? b(o.basmala, true) : false,
    mirror, clicheTemplate: mirror,
    studentGender: normGen(o.studentGender, 'boys', 'girls'),
    staffGender: normGen(o.staffGender, 'male', 'female'),
    teacherRole: clipOpt(o.teacherRole, 50),
    principalRole: clipOpt(o.principalRole, 50),
    inPlaceKey: isInPlaceOpt(o),
    gov1: isSaudi && ministry ? (o.gov1 !== undefined ? clipOpt(o.gov1, 60) : 'المملكة العربية السعودية') : '',
    gov2: isSaudi && ministry ? (o.gov2 !== undefined ? clipOpt(o.gov2, 60) : '') : '',
    eduDir: clipOpt(o.eduDir, 80),
    eduOffice: clipOpt(o.eduOffice, 80),
    principal: clipOpt(o.principal, 60),
    term: o.term !== undefined ? clipOpt(o.term, 40) : (def.term ?? (isSaudi ? 'الفصل الدراسي الأول' : '')),
    year: o.year !== undefined ? clipOpt(o.year, 24) : (isSaudi ? '١٤٤٨ هـ' : ''),
    round: o.round !== undefined ? clipOpt(o.round, 30) : (isSaudi ? 'الدور الأول' : ''),
    day: clipOpt(o.day, 30),
    period: o.period !== undefined ? clipOpt(o.period, 24) : (isSaudi && tpl === 'exam' ? 'الأولى' : ''),
    duration: o.duration !== undefined ? clipOpt(o.duration, 30) : (def.duration || ''),
    date: clipOpt(o.date, 30),
    subject: clipOpt(o.subject || o.subjectAr, 60) || def.subject || '',
    grade: clipOpt(o.grade || o.gradeAr, 60) || def.grade || '',
    logoDataUrl,
    font: fontKey,
    digits: ['ar', 'en'].includes(o.digits) ? o.digits : 'auto',
    color: Object.hasOwn(DOCX_COLORS, o.color) ? o.color : (isSaudi ? 'bw' : 'teal'),
    grades: b(o.grades ?? o.gradeTable, true),
    explain: b(o.explain ?? o.showExplain, true),
    student: b(o.student ?? o.studentInfo, true),
    omr: b(o.omr, false),
  };
}

/** Shared local static SVG fetcher (never fetches external URLs). */
export async function fetchLocalSvgAssets(forms, request, env) {
  const map = new Map();
  if (!env?.ASSETS || typeof env.ASSETS.fetch !== 'function' || !request?.url) return map;
  const baseOrigin = new URL(request.url).origin;
  const paths = new Set();
  for (const f of forms || []) for (const q of f.questions || []) {
    const p = q.img || q.media?.src || '';
    if (p && !p.includes('..') && /^\/(?!\/)[A-Za-z0-9/_.-]+\.svg$/i.test(p)) paths.add(p);
  }
  await Promise.all([...paths].map(async p => {
    for (const c of [p, p.startsWith('/assets/') ? p : '/assets' + p]) {
      try {
        const resolved = new URL(c, request.url);
        if (resolved.origin !== baseOrigin) continue;
        const res = await env.ASSETS.fetch(new Request(resolved.toString()));
        if (res?.ok) { const t = await res.text(); if (t.includes('<svg')) { map.set(p, t); return; } }
      } catch { /* fallback caption */ }
    }
  }));
  return map;
}

const questionFamily = q => {
  const t = String(q?.type || '').trim();
  return (!t || OPT_TYPES.has(t)) ? 'mcq' : (t === 'true_false' || t === 'tf') ? 'tf' : t === 'reading_comprehension' ? 'reading' : MATCH_TYPES.has(t) ? 'match' : ORDER_TYPES.has(t) ? 'order' : t === 'fill_blank' ? 'fill' : 'written';
};
const groupQuestionSections = qs => {
  const gs = [];
  (Array.isArray(qs) ? qs : []).forEach((q, idx) => {
    const family = questionFamily(q), sid = q?.sectionId ? String(q.sectionId).trim() : '', last = gs[gs.length - 1];
    if (last && (sid ? last.sectionId === sid : (!last.sectionId && last.family === family))) {
      last.items.push({ q, idx });
    } else {
      gs.push({
        family,
        sectionId: sid,
        title: q?.sectionTitle ? String(q.sectionTitle).trim() : '',
        instructions: q?.sectionInstructions ? String(q.sectionInstructions).trim() : '',
        wordBank: Array.isArray(q?.sectionWordBank) && q.sectionWordBank.length ? q.sectionWordBank : null,
        items: [{ q, idx }],
      });
    }
  });
  return gs;
};
const round2 = v => Math.round(Number(v) * 100) / 100;
const itemPts = q => {
  const p = Number(q?.points ?? q?.marks);
  return Number.isFinite(p) && p > 0 ? round2(p) : 0;
};
const allocateSectionMarks = (secs, totalMarks) => {
  const totalQ = secs.reduce((s, g) => s + g.items.length, 0) || 1;
  const tot = round2(Number(totalMarks) || totalQ);
  const exp = secs.map(sec => sec.items.map(({ q }) => itemPts(q)));
  const flat = exp.flat(), hasAny = flat.some(p => p > 0), allExp = hasAny && flat.every(p => p > 0);
  const expSum = round2(flat.reduce((a, b) => a + b, 0));
  if (allExp && Math.abs(expSum - tot) < 0.005) return exp.map(a => round2(a.reduce((x, y) => x + y, 0)));
  const unitFill = hasAny ? Math.max(0, tot - expSum) / (flat.filter(p => !(p > 0)).length || 1) : 0;
  const weights = hasAny ? exp.map(a => a.reduce((s, p) => s + (p > 0 ? p : unitFill), 0)) : secs.map(g => g.items.length);
  const wSum = weights.reduce((a, b) => a + b, 0) || 1;
  let used = 0;
  return weights.map((w, i) => {
    if (i === weights.length - 1) return Math.max(0, round2(tot - used));
    const raw = (w / wSum) * tot;
    const m = Math.min(!hasAny && Number.isInteger(tot) && tot >= totalQ ? Math.round(raw * 2) / 2 : round2(raw), Math.max(0, round2(tot - used)));
    used = round2(used + m);
    return m;
  });
};
const INTERNAL_ID_RE = /\b(?:cv_asm|rj|asm|ver|op)_[A-Za-z0-9_-]+\b/g;
const stripInternalIds = s => String(s ?? '')
  .replace(/(?:^|\s*[·|—-]\s*)(?:معرّف النسخة\s*:\s*)?(?:cv_asm|rj|asm|ver|op)_[A-Za-z0-9_-]+/g, '')
  .replace(/(?:معرّف النسخة\s*:\s*)?\b(?:cv_asm|rj|asm|ver|op)_[A-Za-z0-9_-]+\b/g, '')
  .replace(/^[\s·|—-]+|[\s·|—-]+$/g, '')
  .replace(/\s{2,}/g, ' ')
  .trim();
const isInternalId = id => /^(?:cv_asm|rj|asm|ver|op)_[A-Za-z0-9_-]+$/i.test(String(id || '').trim());
const pairTagObj = (id, lbl) => {
  const cleanId = id && !isInternalId(id) ? String(id) : '';
  return { id: cleanId, lbl: String(lbl || 'أ') };
};
const pairTagRuns = (tag, { size = 15, color = '475569', bold = true, font = 'Arial', csFont = font } = {}) => {
  if (!tag || (!tag.id && !tag.lbl)) return [];
  const lblAr = hasArTxt(tag.lbl);
  if (!tag.id) {
    return [{ text: lblAr ? `النموذج (${tag.lbl})` : `Form (${tag.lbl})`, bold, size, color, font, csFont, rtl: lblAr, forceLtr: !lblAr }];
  }
  return [
    { text: `\u200E${tag.id}\u200E`, bold, size, color, font: 'Calibri', csFont: 'Calibri', rtl: false, forceLtr: true },
    { text: ` (${tag.lbl})`, bold, size, color, font, csFont, rtl: lblAr, forceLtr: !lblAr },
  ];
};
const optText = o => (o && typeof o === 'object' ? String(o.text ?? '') : String(o ?? ''));
const optId = (o, i) => (o && typeof o === 'object' && o.id ? String(o.id) : `opt_${i + 1}`);
const spP = (before = 0, after = 35, keepNext = false, fontOpts = null) => docxParagraph('', { size: 2, spacingBefore: before, spacingAfter: after, lineSpacing: 20, lineRule: 'exact', keepNext, rich: false, ...(fontOpts ? { font: fontOpts.font, csFont: fontOpts.csFont } : {}) });

const optsOf = q => (Array.isArray(q?.options) ? q.options : (Array.isArray(q?.o) ? q.o : []));
const numKeyIdx = q => (Number.isInteger(q?.key) ? q.key : (Number.isInteger(q?.correctIndex) ? q.correctIndex : -1));

function matchOptionIndices(rawOpts, q) {
  const numIdx = numKeyIdx(q);
  if (numIdx >= 0 && (!rawOpts.length || numIdx < rawOpts.length)) return [numIdx];
  const ak = q?.answerKey;
  if (!rawOpts.length || ak == null || ak === '') return [];
  const hits = [];
  for (const k of (Array.isArray(ak) ? ak : [ak])) {
    const ks = String(k).trim();
    let hit = rawOpts.findIndex((o, i) => optId(o, i) === ks || optText(o).trim() === ks);
    if (hit < 0) {
      const m = /^opt_([1-9]\d?)$/i.exec(ks);
      if (m && Number(m[1]) <= rawOpts.length) hit = Number(m[1]) - 1;
    }
    if (hit < 0) {
      const c = ks.replace(/^[\(\[]+|[\)\]\.\-:\s]+$/g, '').toLowerCase();
      if (Object.hasOwn(LETTER_IDX, c) && LETTER_IDX[c] < rawOpts.length) hit = LETTER_IDX[c];
    }
    if (hit >= 0 && !hits.includes(hit)) hits.push(hit);
  }
  return hits;
}

function formatRubricText(rubric, qLtr, D) {
  if (!Array.isArray(rubric) || !rubric.length) return '';
  return rubric.map(r => {
    if (typeof r === 'string') return D(r.trim());
    if (!r || typeof r !== 'object') return '';
    const name = String(r.criterion ?? r.name ?? r.title ?? r.descriptor ?? '').trim();
    if (!name) return '';
    const desc = r.descriptor && r.descriptor !== name ? `: ${D(String(r.descriptor).trim())}` : '';
    const pts = Number(r.max ?? r.points ?? r.score);
    const pTag = Number.isFinite(pts) && pts > 0 ? ` (${qLtr ? round2(pts) : D(String(round2(pts)))})` : '';
    return `${D(name)}${pTag}${desc}`;
  }).filter(Boolean).join(' · ');
}

function resolveKeyEntry(q, letters, isLtr, D) {
  if (q.type === 'reading_comprehension' && Array.isArray(q.subQuestions) && q.subQuestions.length) {
    const parts = q.subQuestions.map((sq, si) => {
      const sub = resolveKeyEntry(sq, letters, isLtr, D);
      return `${isLtr ? String.fromCharCode(97 + si) : (letters[si] || si + 1)}) ${sub.text && sub.text !== '—' ? sub.text : sub.code}`;
    });
    return { code: isLtr ? 'Comp' : 'فهم', text: parts.join(' · ') };
  }
  const rawOpts = optsOf(q), opts = rawOpts.map(optText), fam = questionFamily(q), ak = q.answerKey;
  const qLtr = isLtr || isMostlyLatin(q.q || q.stem || '');
  if (fam === 'tf') {
    const s = String(ak ?? '').trim().toLowerCase(), ni = numKeyIdx(q);
    if (ak === true || ni === 0 || ['true', '1', 't', 'صواب', 'صح', '✓'].includes(s) || (rawOpts[0] && optId(rawOpts[0], 0) === String(ak))) return { code: isLtr ? 'T' : '✓', text: isLtr ? 'True' : 'صواب' };
    if (ak === false || ni === 1 || ['false', '0', 'f', 'خطأ', '✗'].includes(s) || (rawOpts[1] && optId(rawOpts[1], 1) === String(ak))) return { code: isLtr ? 'F' : '✗', text: isLtr ? 'False' : 'خطأ' };
  }
  const hits = matchOptionIndices(rawOpts, q);
  if (hits.length) return { code: hits.map(i => letters[i] || String(i + 1)).join(isLtr ? ',' : '،'), text: hits.map(i => D(opts[i] || '')).join(isLtr ? ', ' : '، ') };
  if (ak && typeof ak === 'object' && !Array.isArray(ak)) return { code: isLtr ? 'Match' : 'مزاوجة', text: Object.keys(ak).map(k => `${D(k)} ← ${D(ak[k])}`).join('، ') };
  if (Array.isArray(ak) && ak.length) return { code: isLtr ? 'Order' : 'ترتيب', text: ak.map(v => D(v)).join(' ← ') };
  const rubLtr = qLtr || (Array.isArray(q.rubric) && q.rubric.some(r => isMostlyLatin(typeof r === 'string' ? r : (r?.criterion ?? r?.name ?? r?.title ?? ''))));
  const rubStr = formatRubricText(q.rubric, rubLtr, D);
  if (ak != null && String(ak).trim() !== '') {
    let ans = D(String(ak).trim());
    const extra = Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers.map(a => String(a ?? '').trim()).filter(a => a && a !== String(ak).trim()) : [];
    if (extra.length) ans += ` (${qLtr ? 'Also' : 'أو'}: ${extra.map(D).join(qLtr ? ', ' : '، ')})`;
    return { code: rubStr ? (rubLtr ? 'Rubric' : 'مقالي') : (isLtr ? 'Ans' : 'إجابة'), text: rubStr ? `${ans} — ${rubStr}` : ans };
  }
  if (rubStr) return { code: rubLtr ? 'Rubric' : 'مقالي', text: rubStr };
  const lng = LONG_TYPES.has(String(q.type || ''));
  return { code: lng ? (isLtr ? 'Rubric' : 'مقالي') : '—', text: lng ? (isLtr ? 'Graded by rubric' : 'يُصحَّح بسلّم تقدير') : '—' };
}

/** Non-destructive K05 reviewer check for MCQ answer-key concentration or consecutive letter runs. */
export function checkKeyDistributionBias(questions) {
  const mcqs = (Array.isArray(questions) ? questions : []).filter(q => questionFamily(q) === 'mcq' && q?.type !== 'multi_select');
  const letters = optionLettersFor(isEnglishQuestions(mcqs) || mcqs.some(q => /^[A-Fa-f]$/.test(String(q?.answerKey || '').trim())));
  const counts = {};
  let totalMcq = 0, maxLetter = '', maxCount = 0, maxRun = 0, curRun = 0, prev = '';
  for (const q of mcqs) {
    const hits = matchOptionIndices(optsOf(q), q);
    if (hits.length !== 1 || hits[0] >= letters.length) continue;
    const l = letters[hits[0]];
    totalMcq++;
    counts[l] = (counts[l] || 0) + 1;
    if (counts[l] > maxCount) { maxCount = counts[l]; maxLetter = l; }
    curRun = l === prev ? curRun + 1 : 1;
    prev = l;
    if (curRun > maxRun) maxRun = curRun;
  }
  const maxRatio = totalMcq ? Math.round((maxCount / totalMcq) * 1000) / 1000 : 0;
  const flagged = (totalMcq >= 8 && maxRatio >= 0.75) || maxRun >= 5;
  const warningAr = flagged
    ? `تنبيه للمراجع: تكرر المفتاح (${maxLetter}) في ${maxCount}/${totalMcq} (${Math.round(maxRatio * 100)}٪)${maxRun >= 5 ? `، متتالية ${maxRun}` : ''} — راجع التوزيع دون تعديل الإجابة.`
    : '';
  return { flagged, maxLetter, maxRatio, maxRun, totalMcq, counts, warningAr };
}

function examEnv(opts, forms, metaLine) {
  const isSaudi = opts.hdr === 'saudi';
  const isDetailed = isSaudi && (opts.clicheTemplate === 'detailed' || opts.mirror === 'detailed');
  const hasBorder = opts.border !== undefined ? Boolean(opts.border) : isSaudi;
  // Detailed keeps exact K03 ±2mm geometry (1.16/1.80/1.20/1.20 cm); Compact uses paper-efficient 1.20/1.38/1.20/1.20 cm margins!
  const margins = isDetailed
    ? { top: 658, bottom: 1020, left: 680, right: 680 }
    : (isSaudi ? { top: 680, bottom: 780, left: 680, right: 680 } : (hasBorder ? 980 : 1020));
  const usable = isDetailed ? 10522 : (isSaudi ? (A4_SHORT - 2 * 680) : (A4_SHORT - 2 * margins));
  const isLtr = typeof opts.isLtr === 'boolean' ? opts.isLtr : isEnglishQuestions(forms[0]?.questions);
  const useEn = opts.digits === 'en' || (isLtr && opts.digits !== 'ar');
  const num = n => (useEn ? String(n) : AR_D(n));
  const fmtMark = v => { const s = String(round2(v)); return useEn ? s : AR_D(s).replace('.', '٫'); };
  const D = s => localizeDigitsSmart(s, opts.digits);
  const bits = String(metaLine || '').split(/\s*·\s*/).filter(Boolean);
  const colorKey = Object.hasOwn(DOCX_COLORS, opts.color) ? opts.color : (isSaudi ? 'bw' : 'teal');
  const examFont = EXAM_FONT_MAP[opts.font] || 'Arial';
  const q0 = forms[0]?.questions || [];
  const allPts = q0.length > 0 && q0.every(q => itemPts(q) > 0);
  const sumPts = allPts ? round2(q0.reduce((s, q) => s + itemPts(q), 0)) : 0;
  return {
    isSaudi, isDetailed, hasBorder, margins, usable, media: createDocxMediaRegistry(),
    isLtr, useEn, letters: optionLettersFor(isLtr), num, fmtMark, D, colorKey, pal: accentPalette(colorKey),
    font: examFont, csFont: examFont,
    totalMarks: Number(opts.total) > 0 ? round2(opts.total) : (sumPts || q0.length || 1),
    saudiGrade: String(opts.grade || bits[0] || '').trim(),
    saudiSubject: String(opts.subject || bits[1] || '').trim(),
  };
}

function finishExamDocx(bodyParts, env, { title, subject, headerText, footerNote, isKey, inPlaceKey = false, singleTag, singleName, perFormSections = false }) {
  if (!bodyParts.length || bodyParts[bodyParts.length - 1].startsWith('<w:tbl>')) bodyParts.push(spP(0, 0, false, env));
  const cleanTitle = stripInternalIds(title);
  const cleanHeader = stripInternalIds(headerText);
  const cleanFootNote = stripInternalIds(footerNote);
  let effFoot = cleanFootNote || `${cleanTitle} — منصة وِساع`;
  if (env.isSaudi) {
    let base = cleanFootNote && cleanFootNote.includes('للاستخدام المدرسي الداخلي')
      ? cleanFootNote
      : (isKey ? SAUDI_KEY_DISC : `${cleanFootNote ? cleanFootNote + ' · ' : ''}${SAUDI_DISC}`);
    if (singleTag) base = base.replace(/\s*·\s*[A-Za-z0-9_-]+$/, '');
    effFoot = singleTag && singleTag.id
      ? [{ text: `${base} · رمز المطابقة: `, bold: isKey, color: isKey ? 'DC2626' : '64748B', rtl: true }, ...pairTagRuns(singleTag, { size: 15, color: isKey ? 'DC2626' : '475569', font: env.font, csFont: env.csFont }), ...(singleName ? [{ text: ` · ${singleName}`, color: '64748B', rtl: true }] : [])]
      : (singleName ? `${base} · ${singleName}` : base);
  }
  const hfTop = env.isSaudi ? 340 : (env.hasBorder ? 560 : 520);
  const hfBot = env.isDetailed ? 460 : (env.isSaudi ? 380 : (env.hasBorder ? 560 : 520));
  const effHdr = env.isSaudi ? (env.isLtr ? `Continued: ${cleanHeader}` : `تابع اختبار: ${cleanHeader}`) : cleanHeader;
  const keyBadge = env.isSaudi && isKey ? (env.isLtr ? 'Answer Key — Teacher Copy' : 'للمعلّم فقط') : '';
  const firstBadge = env.isSaudi && (inPlaceKey || isKey) ? (env.isLtr ? 'Answer Key — Teacher Copy' : 'للمعلّم فقط — نموذج الإجابة') : '';
  return buildDocxPackage(bodyParts.join(''), {
    title: cleanTitle, subject: stripInternalIds(subject), headerText: effHdr, footerNote: effFoot, margins: env.margins, headerDist: hfTop, footerDist: hfBot,
    pageBorder: env.hasBorder ? (env.isSaudi && env.colorKey === 'bw' ? '111827' : env.pal.border) : false,
    borderSpace: env.isSaudi ? 10 : 20, differentFirstPage: env.isSaudi, headerFooter: true, media: env.media,
    rtlSection: !(env.isSaudi && env.isLtr), isLtr: env.isLtr,
    font: env.font, csFont: env.csFont, perFormSections,
    firstHeaderBadge: firstBadge, headerKeyBadge: keyBadge, isKey,
  });
}

function buildCompositeTable(rowsSpec, { width, rtl = true, outerBorderSz = 12, insideBorderSz = 6, borderColor = '111827', cellPadV = 45, cellPadH = 65 } = {}) {
  const tblW = safeInt(width, A4_SHORT - 1960, 500, 30000);
  const rk = v => Math.round(v * 10);
  const ptsSet = new Set([0, 1000]);
  for (const r of rowsSpec) { let a = 0; for (const c of r.cells) { a += rk(c.w); ptsSet.add(a); } }
  const pts = [...ptsSet].sort((a, b) => a - b);
  const gridCols = [];
  for (let i = 0, used = 0; i < pts.length - 1; i++) {
    const w = i === pts.length - 2 ? (tblW - used) : Math.round(((pts[i + 1] - pts[i]) / 1000) * tblW);
    gridCols.push(w); used += w;
  }
  const bc = safeColor(borderColor, '111827'), emptyP = '<w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr></w:p>';
  const rowsXml = rowsSpec.map(r => {
    let acc = 0;
    const cellsXml = r.cells.map(c => {
      const cw10 = rk(c.w), s = pts.indexOf(acc), e = pts.indexOf(acc + cw10), sp = Math.max(1, e - s);
      acc += cw10;
      let cw = 0; for (let k = s; k < e; k++) cw += gridCols[k];
      const vm = c.vMerge === 'restart' ? '<w:vMerge w:val="restart"/>' : c.vMerge === 'continue' ? '<w:vMerge/>' : '';
      const tb = c.topSz ? `<w:tcBorders><w:top w:val="single" w:sz="${c.topSz}" w:space="0" w:color="${bc}"/></w:tcBorders>` : '';
      const shd = shdTag(c.fill, 'FFFFFF');
      const mar = (c.padV != null || c.padH != null) ? boxMar('tcMar', c.padV ?? cellPadV, c.padH ?? cellPadH) : '';
      return `<w:tc><w:tcPr><w:tcW w:w="${cw}" w:type="dxa"/>${sp > 1 ? `<w:gridSpan w:val="${sp}"/>` : ''}${vm}${tb}${shd}${mar}<w:vAlign w:val="${c.vAlign || 'center'}"/></w:tcPr>${c.xml || emptyP}</w:tc>`;
    }).join('');
    return `<w:tr><w:trPr><w:cantSplit/>${r.h ? `<w:trHeight w:val="${r.h}" w:hRule="atLeast"/>` : ''}</w:trPr>${cellsXml}</w:tr>`;
  }).join('');
  return `<w:tbl><w:tblPr>${rtl ? '<w:bidiVisual/>' : ''}<w:tblW w:w="${tblW}" w:type="dxa"/><w:jc w:val="center"/>`
    + tblBordersXml(outerBorderSz, insideBorderSz, bc)
    + `<w:tblLayout w:type="fixed"/>${boxMar('tblCellMar', cellPadV, cellPadH)}</w:tblPr>`
    + `<w:tblGrid>${gridCols.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rowsXml}</w:tbl>`;
}

const hasArTxt = s => /[\u0600-\u06FF]/.test(s) && !isMostlyLatin(s);
const scoreSlashRuns = (mk, isLtr, size = 20, gap = '\u00A0\u00A0\u00A0\u00A0\u00A0') => (isLtr
  ? [{ text: `${gap} / ${mk}`, bold: true, size, color: '111827', rtl: false, forceLtr: true }]
  : [{ text: `\u200F${gap} / \u200F${mk}`, bold: true, size, color: '111827', rtl: true }]);

function saudiRoleLabels(opts, isLtr, isKey) {
  const studG = normGen(opts.studentGender, 'boys', 'girls'), staffG = normGen(opts.staffGender, 'male', 'female');
  const fem = staffG === 'female' ? 'ة' : staffG === 'neutral' ? '/ة' : '';
  const sig = staffG === 'female' ? 'وتوقيعها' : staffG === 'neutral' ? 'والتوقيع' : 'وتوقيعه';
  const studentLbl = isLtr ? 'Student Name: ' : studG === 'boys' ? 'اسم الطالب : ' : studG === 'girls' ? 'اسم الطالبة : ' : 'اسم الطالب / الطالبة : ';
  const staffDet = isLtr ? ['Marker', 'Reviewer', 'Auditor'] : ['المصحح', 'المراجع', 'المدقق'].map(w => `${w}${fem} ${sig}`);
  const staffCmp = isLtr ? staffDet.map(w => `${w} & Signature`) : staffDet.map(w => `اسم ${w}`);
  const teacherRole = String(opts.teacherRole || '').trim() || (isLtr ? 'Subject Teacher' : `معلم${fem} المادة`);
  const principalRole = String(opts.principalRole || '').trim() || (isLtr ? (isKey ? 'Reviewer / Principal' : 'School Principal') : `${isKey ? `المراجع${fem} / ` : ''}مدير${fem} المدرسة`);
  return { studentLbl, staffDet, staffCmp, teacherRole, principalRole };
}

function buildSaudiOfficialBlock(env, { title, isKey, showFormBadge, formLabel, opts, estPages, name = '', secs = [], secMarks = [], showSig = false, perFormSections = false }) {
  const { media, usable, isDetailed, isLtr, useEn, num, fmtMark, D, saudiSubject, saudiGrade, totalMarks, font, csFont } = env;
  const INK = '111827', HDR = 'F3F4F6', rtl = !isLtr, fSz = isLtr ? 18 : 19;
  const roles = saudiRoleLabels(opts, isLtr, isKey);
  const p = (t, o = {}) => docxParagraph(t, { enableOmml: false, rtl, forceLtr: isLtr, color: INK, font, csFont, spacingBefore: 0, spacingAfter: 18, ...o });
  const pc = (t, o = {}) => p(t, { align: 'center', ...o });
  const cAuto = (t, o = {}) => { const r = isLtr ? hasArTxt(t) : !isMostlyLatin(t); return pc(t, { rtl: r, forceLtr: !r, ...o }); };
  const kvLine = (lbl, val, size = fSz, after = 16, boldVal = false) => {
    const v = String(val || ''), vr = isLtr ? hasArTxt(v) : !isMostlyLatin(v);
    return p('', { size, align: 'start', spacingAfter: after, runs: [{ text: lbl, bold: true }, { text: v, bold: boldVal, rtl: vr, forceLtr: !vr }] });
  };

  const minOn = opts.ministry === true;
  const s = (v, d = '') => (v !== undefined ? String(v).trim() : d);
  const rawG1 = minOn ? s(opts.gov1, 'المملكة العربية السعودية') : '', rawG2 = minOn ? s(opts.gov2, '') : '';
  const rawDir = s(opts.eduDir), rawOff = s(opts.eduOffice), rawSch = s(opts.school);
  const rawTerm = s(opts.term, 'الفصل الدراسي الأول'), rawRnd = s(opts.round, 'الدور الأول'), rawYr = s(opts.year, '١٤٤٨ هـ');
  const rawDay = s(opts.day), rawDate = s(opts.date), rawPer = s(opts.period), rawDur = s(opts.duration);

  const gov1 = isLtr && rawG1 === 'المملكة العربية السعودية' ? 'Kingdom of Saudi Arabia' : D(rawG1);
  const gov2 = isLtr && rawG2 === 'وزارة التعليم' ? 'Ministry of Education' : D(rawG2);
  const term = isLtr ? (EN_TERM_MAP[rawTerm] || rawTerm) : D(rawTerm);
  const rnd = isLtr ? (EN_ROUND_MAP[rawRnd] || rawRnd) : D(rawRnd);
  const yr = isLtr ? toAsciiDigits(rawYr).replace(/العام\s+الدراسي\s*/g, '').replace(/هـ/g, 'H').trim() : D(rawYr);
  const per = isLtr ? (EN_PERIOD_MAP[rawPer] || rawPer) : D(rawPer);
  const subj = isLtr ? (EN_SUBJ_MAP[saudiSubject] || saudiSubject) : D(saudiSubject);
  const grd = isLtr ? (EN_GRADE_MAP[saudiGrade] || saudiGrade) : D(saudiGrade);
  const dur = isLtr
    ? (/^\s*[0-9٠-٩]+\s*دقيق/.test(rawDur) ? `${toAsciiDigits(rawDur).match(/\d+/)?.[0] || ''} min` : /^\s*[0-9٠-٩]+\s*ساع/.test(rawDur) ? `${toAsciiDigits(rawDur).match(/\d+/)?.[0] || ''} hr` : toAsciiDigits(rawDur))
    : D(rawDur);
  const fLbl = isLtr ? (EN_FORM_MAP[formLabel] || formLabel) : formLabel;

  // Optional custom uploaded PNG/JPEG logo (ZERO Wisaa SaaS mark!)
  const pLogo = opts.logoDataUrl ? parseLogoDataUrl(opts.logoDataUrl, isDetailed ? { maxW: 22, maxH: 14 } : undefined) : null;
  const logoRun = pLogo ? media.addImage(pLogo.bytes, { ext: pLogo.ext, widthMm: pLogo.widthMm, heightMm: pLogo.heightMm, name: 'school-logo', alt: 'شعار المدرسة', cacheKey: opts.logoDataUrl }) : '';

  const col1Xml = [
    gov1 && cAuto(gov1, { bold: true, size: 21, spacingBefore: 6 }),
    gov2 && cAuto(gov2, { bold: true, size: 21 }),
    cAuto(rawDir ? D(rawDir) : (isLtr ? 'Education Directorate: ............' : 'إدارة التعليم بمنطقة ................'), { size: fSz }),
    rawOff && cAuto(D(rawOff), { size: fSz }),
    isLtr
      ? pc('', { rtl: false, forceLtr: true, size: 18, spacingAfter: 6, runs: [{ text: 'School: ', bold: true }, { text: rawSch || '........................', rtl: hasArTxt(rawSch), forceLtr: !hasArTxt(rawSch) }] })
      : pc(`المدرسة: ${rawSch ? D(rawSch) : '........................'}`, { size: 19, spacingAfter: 6 }),
  ].filter(Boolean).join('');

  const termRnd = term && rnd ? `${term} (${rnd})` : (term || rnd);
  const tAr = isLtr && hasArTxt(title);
  const col2Xml = [
    !isLtr && opts.basmala !== false && pc('بسم الله الرحمن الرحيم', { bold: true, size: isDetailed ? 18 : 20, spacingBefore: 6, spacingAfter: 16 }),
    logoRun && pc('', { rawRunXml: logoRun, spacingBefore: 4, spacingAfter: 16 }),
    pc(isKey ? `${D(title)} — ${isLtr ? 'Answer Key' : 'نموذج الإجابة'}` : D(title), { bold: true, size: isDetailed ? 20 : 23, rtl: isLtr ? tAr : true, forceLtr: isLtr && !tAr, spacingBefore: 4, spacingAfter: 16, enableOmml: true, richMode: 'auto' }),
    isKey && pc(isLtr ? 'Confidential — Teacher Copy' : 'سري للمعلم فقط', { bold: true, size: 17, color: 'DC2626', spacingAfter: 14 }),
    isLtr
      ? ([termRnd, yr].filter(Boolean).length ? pc([termRnd, yr].filter(Boolean).join(' — '), { size: isDetailed ? 17 : 18, spacingAfter: showFormBadge ? 12 : 6 }) : '')
      : [termRnd && pc(termRnd, { size: isDetailed ? 17 : 19, spacingAfter: 12 }), yr && pc(yr.includes('العام') ? yr : `العام الدراسي ${yr}`, { size: isDetailed ? 17 : 19, spacingAfter: showFormBadge ? 12 : 6 })].filter(Boolean).join(''),
    showFormBadge && pc(isLtr ? `(Form ${fLbl})` : `(النموذج ${fLbl})`, { bold: true, size: isDetailed ? 17 : fSz, spacingAfter: 6 }),
  ].filter(Boolean).join('');

  const dateBlank = isLtr ? '\u00A0\u00A0\u00A0 / \u00A0\u00A0\u00A0 / 1448 H' : `\u200F\u00A0\u00A0\u00A0\u00A0 / \u00A0\u00A0\u00A0\u00A0 / ${useEn ? '1448 هـ' : '١٤٤٨ هـ'}`;
  const pagesLine = p('', {
    align: 'start', spacingAfter: 6,
    rawRunXml: runXml(isLtr ? 'Pages: ' : 'عدد الصفحات : ', { bold: true, size: fSz, color: INK, font, csFont, rtl, forceLtr: isLtr })
      + fieldRuns(perFormSections ? 'SECTIONPAGES' : 'NUMPAGES', num(estPages), { size: fSz, color: INK, font, csFont, bold: false, rtl }),
  });
  const dots = isLtr ? '............' : '................';
  const col3Xml = [
    kvLine(isLtr ? 'Subject: ' : 'المادة : ', subj || dots),
    kvLine(isLtr ? 'Grade: ' : 'الصف : ', grd || dots),
    kvLine(isLtr ? 'Day: ' : 'اليوم : ', rawDay ? D(rawDay) : dots),
    kvLine(isLtr ? 'Date: ' : 'التاريخ : ', rawDate ? (isLtr ? toAsciiDigits(rawDate) : D(rawDate)) : dateBlank),
    per && kvLine(isLtr ? 'Period: ' : 'الفترة : ', per),
    kvLine(isLtr ? 'Time: ' : 'الزمن : ', dur || dots),
    pagesLine,
  ].filter(Boolean).join('');

  // Exact 5A physical proportions from left: 6.70 / 3.60 / 8.26 cm (36.1 / 19.4 / 44.5% of 18.56 cm)
  const hW = isDetailed ? (rtl ? [44.5, 19.4, 36.1] : [36.1, 19.4, 44.5]) : [32, 38, 30];
  const rows = [{ cells: [{ w: hW[0], xml: col1Xml, padV: 50, padH: 60 }, { w: hW[1], xml: col2Xml, padV: 50, padH: 50 }, { w: hW[2], xml: col3Xml, padV: 50, padH: 65 }] }];

  if (!isKey && (opts.student !== false || name)) {
    const sv = String(name || '').trim();
    const sW = isDetailed ? [54, 22.8, 23.2] : [54, 22, 24];
    rows.push({
      cells: [
        { w: sW[0], xml: kvLine(roles.studentLbl, sv || (isLtr ? '..........................' : '..............................'), 18, 10, Boolean(sv)), topSz: 8, padV: 38, padH: 65 },
        { w: sW[1], xml: kvLine(isLtr ? 'Class: ' : 'الصف / الفصل : ', '........', 18, 10), topSz: 8, padV: 38, padH: 55 },
        { w: sW[2], xml: kvLine(isLtr ? 'Seat No.: ' : 'رقم الجلوس : ', '..........', 18, 10), topSz: 8, padV: 38, padH: 55 },
      ],
    });
  }

  if (!isKey && showSig) {
    const mh = (w, txt, ex = {}) => ({ w, fill: HDR, padV: 34, padH: 36, ...ex, xml: p(txt, { bold: true, size: ex.sz || 18, align: 'center', spacingBefore: 4, spacingAfter: 4 }) });
    const slashP = (mk, sz = 18, gap = '\u00A0\u00A0\u00A0\u00A0\u00A0') => docxParagraph('', { enableOmml: false, rtl, forceLtr: isLtr, font, csFont, align: 'center', spacingBefore: 4, spacingAfter: 4, runs: scoreSlashRuns(mk, isLtr, sz, gap) });
    if (isDetailed) {
      const sig3 = (fill, vMerge) => [0, 1, 2].map(() => ({ w: 11.6, fill, vMerge }));
      rows.push(
        { cells: [mh(30.6, isLtr ? 'Question' : 'السؤال', { vMerge: 'restart', topSz: 8 }), mh(34.6, isLtr ? 'Score' : 'الدرجة', { topSz: 8 }), ...roles.staffDet.map(l => mh(11.6, l, { vMerge: 'restart', topSz: 8, sz: 16 }))] },
        { cells: [{ w: 30.6, fill: HDR, vMerge: 'continue' }, mh(9.3, isLtr ? 'Num.' : 'رقمًا', { sz: 16 }), mh(25.3, isLtr ? 'Words' : 'كتابةً', { sz: 16 }), ...sig3(HDR, 'continue')] },
      );
      (secs.length ? secs : [{ family: 'mcq' }]).forEach((sec, si) => {
        const [tAr, tEn] = SEC_META[sec.family] || SEC_META.written;
        const secLbl = sec.title || (isLtr ? tEn : tAr);
        rows.push({ h: 330, cells: [{ w: 30.6, xml: p(isLtr ? `Q${num(si + 1)}: ${secLbl}` : `س${num(si + 1)}: ${secLbl}`, { bold: true, size: 17, align: 'start', spacingAfter: 4 }), padV: 26, padH: 45 }, { w: 9.3, xml: slashP(fmtMark(secMarks[si] ?? totalMarks), 17, '\u00A0\u00A0'), padV: 26, padH: 20 }, { w: 25.3, xml: '', padV: 26, padH: 40 }, ...sig3('FFFFFF', si === 0 ? 'restart' : 'continue')] });
      });
      rows.push({ h: 350, cells: [{ w: 30.6, fill: HDR, xml: p(isLtr ? 'Total' : 'المجموع', { bold: true, size: 18, align: 'center', spacingAfter: 4 }), padV: 26, padH: 40 }, { w: 9.3, fill: HDR, xml: slashP(fmtMark(totalMarks), 17, '\u00A0\u00A0'), padV: 26, padH: 20 }, { w: 25.3, fill: HDR, xml: '', padV: 26, padH: 40 }, ...sig3('FFFFFF', 'continue')] });
    } else {
      if (secs.length > 1) {
        const sep = { text: '   |   ', color: '64748B' }, sr = [];
        secs.forEach((_, si) => {
          if (si > 0) sr.push(sep);
          sr.push({ text: isLtr ? `Q${num(si + 1)}: ` : `س${num(si + 1)}: `, bold: true }, ...scoreSlashRuns(fmtMark(secMarks[si]), isLtr, 17, '\u00A0\u00A0\u00A0'));
        });
        sr.push(sep, { text: isLtr ? 'Total: ' : 'المجموع: ', bold: true }, ...scoreSlashRuns(fmtMark(totalMarks), isLtr, 17, '\u00A0\u00A0\u00A0'));
        rows.push({ cells: [{ w: 100, fill: 'FAFAFA', topSz: 8, padV: 24, padH: 55, xml: pc('', { size: 17, spacingBefore: 2, spacingAfter: 2, runs: sr }) }] });
      }
      const ts = secs.length > 1 ? 0 : 8;
      rows.push(
        { cells: [mh(14, isLtr ? 'Score (Num.)' : 'الدرجة رقمًا', { topSz: ts, sz: 17 }), mh(18, isLtr ? 'Score (Words)' : 'الدرجة كتابةً', { topSz: ts, sz: 17 }), ...roles.staffCmp.map((l, k) => mh(k === 2 ? 24 : 22, l, { topSz: ts, sz: 17 }))] },
        { h: 380, cells: [{ w: 14, fill: 'FFFFFF', xml: slashP(fmtMark(totalMarks), 19), padV: 28, padH: 30 }, ...[18, 22, 22, 24].map(w => ({ w, fill: 'FFFFFF', xml: '' }))] },
      );
    }
  }

  return buildCompositeTable(rows, { width: usable, rtl, outerBorderSz: 12, insideBorderSz: 6, borderColor: INK, cellPadV: 40, cellPadH: 60 });
}

function formatSaudiMarkLabel(val, isLtr, fmtMark) {
  const n = round2(val);
  if (isLtr) return n === 1 ? '1 Mark' : `${fmtMark(n)} Marks`;
  if (n === 1) return 'درجة واحدة';
  if (n === 2) return 'درجتان';
  if (Number.isInteger(n) && n >= 3 && n <= 10) return `${fmtMark(n)} درجات`;
  return `${fmtMark(n)} درجة`;
}

function buildSaudiSectionBanner(env, secIdx, family, secMark, secItems = [], secMeta = null) {
  const { usable, pal, colorKey, isLtr, num, fmtMark, font, csFont } = env;
  const [tAr, tEn, iAr, iEn] = SEC_META[family] || SEC_META.written;
  const isClassic = colorKey === 'bw', barFill = isClassic ? 'F3F4F6' : pal.tint, barBorder = isClassic ? '111827' : pal.border;
  const customTitle = secMeta?.title ? String(secMeta.title).trim() : '';
  const customInstr = secMeta?.instructions ? String(secMeta.instructions).trim() : '';
  const titleText = isLtr ? `Question ${num(secIdx + 1)}: ${customTitle || tEn}` : `السؤال ${SAUDI_ORD[secIdx] || AR_D(secIdx + 1)} : ${customTitle || tAr}`;
  const base = formatSaudiMarkLabel(secMark, isLtr, fmtMark), cnt = secItems.length;
  const pts = secItems.map(({ q }) => itemPts(q));
  const u0 = pts.every(p => p > 0) ? (new Set(pts).size === 1 ? pts[0] : 0) : round2(secMark / (cnt || 1));
  const unit = cnt > 1 && u0 > 0 && Math.abs(round2(u0 * cnt) - round2(secMark)) < 0.01 && (pts[0] > 0 || Math.abs(u0 * 2 - Math.round(u0 * 2)) < 0.001) ? u0 : 0;
  const markLabel = unit
    ? (isLtr ? `${cnt} items × ${fmtMark(unit)} = ${base}` : `${cnt === 2 ? 'فقرتان' : (cnt <= 10 ? `${num(cnt)} فقرات` : `${num(cnt)} فقرة`)} × ${fmtMark(unit)} = ${base}`)
    : base;
  const bannerTbl = docxTable([], [
    [
      { xml: docxParagraph(titleText, { bold: true, size: 21, color: '111827', font, csFont, rtl: !isLtr, forceLtr: isLtr, keepNext: true, spacingBefore: 14, spacingAfter: 14, enableOmml: false }), fill: barFill },
      { xml: docxParagraph('', { size: 19, font, csFont, align: 'center', keepNext: true, spacingBefore: 14, spacingAfter: 14, rich: false }), fill: 'FFFFFF' },
      { xml: docxParagraph(markLabel, { bold: true, size: unit ? 18 : 19, color: '111827', font, csFont, rtl: !isLtr, forceLtr: isLtr, align: 'center', keepNext: true, spacingBefore: 14, spacingAfter: 14, rich: false }), fill: barFill },
    ],
    [{ xml: docxParagraph(customInstr || (isLtr ? iEn : iAr), { size: 18, color: '1F2937', font, csFont, rtl: !isLtr, forceLtr: isLtr, keepNext: true, spacingBefore: 10, spacingAfter: 10, enableOmml: false }), fill: 'FFFFFF', span: 3 }],
  ], {
    width: usable, rtl: !isLtr, font, csFont, outerBorderSz: 8, insideBorderSz: 4, borderColor: barBorder, insideColor: barBorder,
    colWidths: unit ? [5.6, 0.9, 3.5] : [7.0, 1.3, 1.7], repeatHeader: false, zebra: false, cellPadV: 30, cellPadH: 60, keepTogether: true,
  });
  if (!Array.isArray(secMeta?.wordBank) || !secMeta.wordBank.length) return bannerTbl;
  const wbLbl = isLtr ? 'Word Bank: ' : 'بنك الكلمات: ';
  const wbTxt = secMeta.wordBank.map(w => String(w || '').trim()).filter(Boolean).join('   ·   ');
  return bannerTbl + docxParagraph('', {
    align: 'center', size: 19, color: '111827', font, csFont, rtl: !isLtr, forceLtr: isLtr, keepNext: true,
    shadingFill: 'F8FAFC', borderBox: { color: barBorder, sz: 4 }, spacingBefore: 40, spacingAfter: 45, enableOmml: false,
    runs: [{ text: wbLbl, bold: true }, { text: wbTxt, bold: false }],
  });
}

function buildSaudiClosingBlock(env, { opts, isKey, pairTag, name }) {
  const { usable, pal, colorKey, isLtr, font, csFont } = env;
  const isClassic = colorKey === 'bw';
  const roles = saudiRoleLabels(opts, isLtr, isKey);
  const studG = normGen(opts.studentGender, 'boys', 'girls');
  const closingAr = studG === 'girls' ? 'انتهت الأسئلة — مع تمنياتنا لكنّ بالتوفيق والنجاح' : 'انتهت الأسئلة — مع تمنياتنا لكم بالتوفيق والنجاح';
  const parts = [];
  if (!isKey) {
    parts.push(docxParagraph(isLtr ? 'End of Questions — Best Wishes for Your Success' : closingAr, {
      bold: true, size: 19, color: '111827', font, csFont, rtl: !isLtr, forceLtr: isLtr, align: 'center',
      shadingFill: isClassic ? 'F3F4F6' : pal.soft, borderBox: { color: isClassic ? '111827' : pal.border, sz: 6 }, spacingBefore: 90, spacingAfter: 55, keepNext: true, enableOmml: false,
    }));
  }
  const sig = (role, val, sl) => {
    const vr = val ? (isLtr ? hasArTxt(val) : !isMostlyLatin(val)) : !isLtr;
    return {
      xml: docxParagraph('', {
        align: 'center', size: 19, color: '111827', font, csFont, rtl: !isLtr, forceLtr: isLtr, spacingBefore: 16, spacingAfter: 32, keepNext: true, enableOmml: false,
        runs: [{ text: `${role}: `, bold: true }, { text: val || '........................', color: '1E293B', rtl: vr, forceLtr: !vr }],
      }) + docxParagraph(`${sl}: ........................`, { size: 18, color: '475569', font, csFont, rtl: !isLtr, forceLtr: isLtr, align: 'center', spacingAfter: 8, enableOmml: false }),
    };
  };
  parts.push(docxTable([], [[
    sig(roles.teacherRole, String(opts.teacher || '').trim(), isLtr ? 'Signature' : 'التوقيع'),
    sig(roles.principalRole, String(opts.principal || '').trim(), isLtr ? 'Signature / Stamp' : 'التوقيع / الختم'),
  ]], {
    width: usable, rtl: !isLtr, font, csFont, borders: false, colWidths: [1, 1], repeatHeader: false, zebra: false, cellPadV: 24, cellPadH: 70, keepTogether: true,
  }));
  if ((pairTag && pairTag.id) || name) {
    parts.push(docxParagraph('', {
      size: 15, color: '64748B', font, csFont, align: 'center', spacingBefore: 20, spacingAfter: 10, enableOmml: false,
      runs: [...(pairTag && pairTag.id ? [{ text: 'رمز المطابقة: ', rtl: true }, ...pairTagRuns(pairTag, { size: 15, color: '475569', font, csFont })] : []), ...(name ? [{ text: `${pairTag && pairTag.id ? '  ·  ' : ''}${name}`, rtl: true }] : [])],
    }));
  }
  return parts.join('');
}

function estimateDocxPages(questions, { showSig, mirror, tpl, passageLookup }) {
  let mm = (showSig ? (mirror === 'detailed' ? 92 : 74) : 58) + 24;
  const seenP = new Set();
  for (const q of questions || []) {
    if (q.p && !seenP.has(q.p)) {
      seenP.add(q.p);
      const ps = typeof passageLookup === 'function' ? passageLookup(q.p) : null;
      if (ps) mm += 14 + Math.ceil(String(ps.text || '').length / 86) * 5.6;
    } else if (q.passage) {
      mm += 10 + Math.ceil(String(q.passage).length / 86) * 5.4;
    }
    const opts = Array.isArray(q.o) ? q.o : (Array.isArray(q.options) ? q.options : []);
    const fam = questionFamily(q);
    mm += 9 + Math.floor(String(q.q || q.stem || '').length / 75) * 4.5 + ((q.img || q.media?.src) ? 46 : 0);
    if (fam === 'mcq' && opts.length) {
      const lay = optionLayoutKind(opts);
      mm += lay === '4col' ? 11 : lay === '2col' ? 20 : opts.reduce((s, o) => s + 9 + Math.floor(optText(o).length / 75) * 4.5, 2);
      if (tpl === 'worksheet') mm += 18;
      else if (tpl === 'booklet') mm += 26;
    } else if (fam === 'written' || fam === 'fill') {
      mm += LONG_TYPES.has(String(q.type || '')) ? 42 : fam === 'fill' ? 18 : 34;
    } else {
      mm += 14;
    }
  }
  return Math.max(1, Math.ceil(mm / 250));
}

const KEY_RED = 'DC2626';
const KEY_BG = 'FEF08A';

function renderQuestionBlock(q, qi, ctx) {
  const { media, usable, pal, isLtr, isSaudi, isDetailed = false, letters, num, fmtMark, D, tpl, pageIdx, svgByPath, passageLookup, state, font = 'Arial', csFont = font, inPlaceKey = false, showItemPts = false, isLastItem = false } = ctx;
  const fOpts = { font, csFont };
  const qGap = isDetailed ? 148 : 40;
  const stemGap = isDetailed ? 30 : 6;
  const stemPad = isDetailed ? 20 : 10;
  const optPadV = isDetailed ? 44 : 24;
  const optCellSp = isDetailed ? 18 : 12;
  const out = [];
  if (q.p && q.p !== state.lastP) {
    const ps = typeof passageLookup === 'function' ? passageLookup(q.p) : null;
    if (ps) {
      const pLtr = isMostlyLatin(ps.text || ps.title || ''), pBase = { font, csFont, rtl: !pLtr, forceLtr: pLtr, enableOmml: false };
      out.push(docxParagraph(D(ps.title || (pLtr ? 'Reading Passage' : 'نص القراءة')), { ...pBase, bold: true, size: 22, color: pal.main, keepNext: true, spacingBefore: 80, spacingAfter: 40, shadingFill: 'F1F5F9', borderBottom: { color: pal.border, sz: 6, val: 'single' } }));
      const paras = String(ps.text || '').split(/\r?\n+/).map(s => s.trim()).filter(Boolean);
      const keepShort = paras.length <= 2 && String(ps.text || '').length <= 650;
      paras.forEach((pTxt, pi) => out.push(docxParagraph(D(pTxt), { ...pBase, size: 20, color: '1E293B', keepNext: keepShort || pi === 0, spacingBefore: 20, spacingAfter: pi === paras.length - 1 ? 80 : 40, shadingFill: 'F8FAFC' })));
    }
  } else if (!q.p && q.passage && q.passage !== state.lastInlineP) {
    const paras = String(q.passage).trim().split(/\r?\n+/).map(s => s.trim()).filter(Boolean), pLtr = isLtr || isMostlyLatin(q.passage);
    const keepShort = paras.length <= 2 && String(q.passage || '').length <= 650;
    paras.forEach((pTxt, pi) => out.push(docxParagraph(D(pTxt), { size: 20, color: '1E293B', font, csFont, rtl: !pLtr, forceLtr: pLtr, keepNext: keepShort || pi === 0, spacingBefore: pi === 0 ? 60 : 20, spacingAfter: pi === paras.length - 1 ? 75 : 40, shadingFill: 'F8FAFC', borderStart: { color: pal.border, sz: 14 }, enableOmml: false })));
  }
  state.lastP = q.p || null;
  state.lastInlineP = q.passage || null;

  const baseStem = D(q.q || q.stem || ''), qLtr = isLtr || isMostlyLatin(baseStem), fam = questionFamily(q);
  const qPts = showItemPts ? itemPts(q) : 0;
  const qStem = qPts > 0 ? `${baseStem} (${formatSaudiMarkLabel(qPts, qLtr, fmtMark)})` : baseStem;
  const rawOpts = optsOf(q), qOpts = rawOpts.map(optText);
  const qLets = qLtr === isLtr ? letters : optionLettersFor(qLtr);
  const ansStr = (item, lets, ltr) => { const k = resolveKeyEntry(item, lets, ltr, D); return k.text !== '—' ? k.text : k.code; };
  const imgPath = q.img || q.media?.src || '', svgText = (svgByPath && imgPath && svgByPath.get(imgPath)) || q.media?.svg || '';
  const mMaxW = Number(q.media?.maxW) > 0 ? Number(q.media.maxW) : (q.media?.compact ? 44 : 86);
  const mMaxH = Number(q.media?.maxH) > 0 ? Number(q.media.maxH) : (q.media?.compact ? 25 : 48);
  const dataImg = (!svgText && typeof imgPath === 'string' && imgPath.startsWith('data:image/'))
    ? parseLogoDataUrl(imgPath, { maxW: mMaxW, maxH: mMaxH })
    : null;
  let pushedMedia = false;
  const pushMedia = () => {
    if (pushedMedia) return;
    const alt = q.alt || q.media?.alt || (qLtr ? 'Illustration' : 'شكل توضيحي'), figName = `fig-${pageIdx}-${qi + 1}`;
    const drw = (svgText && svgText.includes('<svg')) ? media.addSvg(svgText, { ...parseSvgAspectMm(svgText, mMaxW, mMaxH), name: figName, alt })
      : dataImg ? media.addImage(dataImg.bytes, { ...dataImg, name: figName, alt, cacheKey: imgPath }) : '';
    if (drw) { out.push(docxParagraph('', { rawRunXml: drw, align: 'center', keepNext: true, spacingBefore: 24, spacingAfter: 30 })); pushedMedia = true; }
    else if (imgPath || q.alt || q.media?.alt) { out.push(docxParagraph(`[شكل توضيحي: ${q.alt || q.media?.alt || imgPath}]`, { italic: true, size: 18, color: '475569', font, csFont, align: 'center', keepNext: true, spacingAfter: 30, enableOmml: false })); pushedMedia = true; }
  };
  const qP = (t, o = {}) => docxParagraph(t, { font, csFont, rtl: !qLtr, forceLtr: qLtr, ...o });
  const qT = (h, r, o = {}) => docxTable(h, r, { width: usable, rtl: !qLtr, font, csFont, repeatHeader: false, zebra: false, ...o });
  const pillCell = (kn = false) => ({ xml: qP(num(qi + 1), { bold: true, size: 19, color: 'FFFFFF', align: 'center', keepNext: kn, spacingAfter: 0, enableOmml: false }), fill: pal.main });
  const stemCell = (fill = '', kn = false) => ({ xml: qP(qStem, { bold: true, size: 22, color: '0A1628', keepNext: kn, keepLines: true, spacingBefore: stemPad, spacingAfter: stemPad, richMode: 'full' }), fill });
  const keyAnsP = (txt, rtlDir, sp = { before: 40, after: 40 }, indent = 0, kn = false) => docxParagraph(txt, {
    bold: true, underline: true, size: 21, color: KEY_RED, shadingFill: KEY_BG, font, csFont,
    rtl: rtlDir, forceLtr: !rtlDir, indentStart: indent, keepNext: kn, spacingBefore: sp.before, spacingAfter: sp.after, richMode: 'full',
  });
  const keyWrite = (item, lets, ltr, nW, indent = 200) => {
    const sb = 120, sa = 36;
    if (!inPlaceKey) return docxWritingLines(nW, { rtl: !ltr, font, csFont, spacingBefore: sb, spacingAfter: sa, indentStart: indent, size: 21 });
    const t = ansStr(item, lets, ltr);
    return keyAnsP(t, !(ltr || isMostlyLatin(t)), { before: sb, after: sa }, indent, nW > 1)
      + (nW > 1 ? docxWritingLines(nW - 1, { rtl: !ltr, font, csFont, spacingBefore: sb, spacingAfter: sa, indentStart: indent, size: 21 }) : '');
  };

  const optGrid = (opts, rawList, item, ltr, saudiBox, tblW, sz, padV, padH, keepTail = false) => {
    const lets = optionLettersFor(ltr), hitSet = inPlaceKey ? new Set(matchOptionIndices(rawList, item)) : null;
    const lay = optionLayoutKind(opts), cols = lay === '4col' ? Math.min(4, opts.length) : lay === '1col' ? 1 : Math.min(2, opts.length);
    const totalRows = Math.ceil(opts.length / cols), rows = [], hasSigned = opts.some(s => SIGNED_NUM_RE.test(s.trim()));
    const tabW = cols === 4 ? 380 : cols === 2 ? 420 : 460, valW = Math.max(600, Math.floor(tblW / cols) - tabW), sAlign = cols === 4 ? 'center' : 'start';
    for (let r = 0; r < opts.length; r += cols) {
      const kn = keepTail || Math.floor(r / cols) < totalRows - 1, row = [];
      for (let c = 0; c < cols; c++) {
        const idx = r + c;
        if (idx < opts.length) {
          const txt = D(opts[idx]), oLtr = ltr || isMostlyLatin(txt), lChar = lets[idx] || num(idx + 1), hit = !!(hitSet && hitSet.has(idx));
          const omml = (hasSigned && PLAIN_NUM_RE.test(txt.trim())) || (SIGNED_NUM_RE.test(txt.trim()) && txt.includes('\u066B'));
          if (saudiBox) {
            row.push(
              { xml: docxParagraph(lChar, { bold: true, underline: hit, size: 20, color: hit ? KEY_RED : pal.main, font, csFont, rtl: !ltr, forceLtr: ltr, align: 'center', keepNext: kn, spacingBefore: optCellSp, spacingAfter: optCellSp, enableOmml: false }), fill: hit ? KEY_BG : pal.tint },
              { xml: omml ? docxParagraph('', { rawRunXml: inlineOmmlNum(txt.trim(), sz, hit ? KEY_RED : '0F172A'), font, csFont, rtl: !ltr, align: sAlign, keepNext: kn, keepLines: true, spacingBefore: optCellSp, spacingAfter: optCellSp }) : docxParagraph(txt, { bold: hit, underline: hit, size: sz, color: hit ? KEY_RED : '0F172A', font, csFont, rtl: !oLtr, forceLtr: oLtr, align: sAlign, keepNext: kn, keepLines: true, spacingBefore: optCellSp, spacingAfter: optCellSp, richMode: 'full' }), fill: hit ? KEY_BG : 'FFFFFF' },
            );
          } else {
            row.push({
              fill: hit ? KEY_BG : '',
              xml: docxParagraph('', {
                size: sz, color: hit ? KEY_RED : '1E293B', bold: hit, underline: hit, font, csFont, rtl: !ltr, forceLtr: ltr, keepNext: kn, keepLines: true, spacingBefore: 14, spacingAfter: 14, richMode: 'full',
                runs: [{ text: ltr ? `(${lChar})  ` : `(${lChar})\u200F  `, bold: true, color: hit ? KEY_RED : pal.main, rich: false }, omml ? { rawXml: inlineOmmlNum(txt.trim(), sz, hit ? KEY_RED : '1E293B') } : { text: txt, rtl: !oLtr, rich: true }],
              }),
            });
          }
        } else {
          const blank = { xml: qP('', { size: 12, spacingAfter: 0, keepNext: kn, rich: false }), fill: saudiBox ? 'FFFFFF' : '' };
          row.push(blank);
          if (saudiBox) row.push(blank);
        }
      }
      rows.push(row);
    }
    return qT([], rows, saudiBox
      ? { width: tblW, rtl: !ltr, borderColor: '94A3B8', insideColor: 'CBD5E1', colWidths: Array.from({ length: cols * 2 }, (_, i) => (i % 2 ? valW : tabW)), cellPadV: padV, cellPadH: padH, keepTogether: totalRows <= 4 }
      : { width: tblW, rtl: !ltr, borders: false, colWidths: new Array(cols).fill(1), cellPadV: padV, cellPadH: padH, keepTogether: totalRows <= 4 });
  };

  if (isSaudi && fam === 'tf') {
    pushMedia();
    const tfKey = inPlaceKey ? resolveKeyEntry(q, qLets, qLtr, D) : null;
    const hitTrue = !!(tfKey && ['T', '✓'].includes(tfKey.code));
    const hitFalse = !!(tfKey && ['F', '✗'].includes(tfKey.code));
    const lblTrue = qOpts.length === 2 ? D(qOpts[0]) : (qLtr ? 'True' : 'صواب');
    const lblFalse = qOpts.length === 2 ? D(qOpts[1]) : (qLtr ? 'False' : 'خطأ');
    const tfChoiceCell = (lbl, isHit) => ({
      xml: qP(isHit ? `( ✓ ) ${lbl}` : `(   ) ${lbl}`, {
        bold: true, underline: isHit, size: 19, color: isHit ? KEY_RED : '111827',
        align: 'center', keepNext: isLastItem, spacingBefore: 12, spacingAfter: 12, enableOmml: false,
      }),
      fill: isHit ? KEY_BG : 'F8FAFC',
    });
    const choiceW = qLtr ? 1020 : 1080;
    out.push(spP(32, 0, true, fOpts), qT([], [[pillCell(isLastItem), stemCell('FFFFFF', isLastItem), tfChoiceCell(lblTrue, hitTrue), tfChoiceCell(lblFalse, hitFalse)]], {
      borderColor: '94A3B8', insideColor: '94A3B8', colWidths: [480, usable - 480 - choiceW * 2, choiceW, choiceW], cellPadV: 36, cellPadH: 50, minRowHeight: 380,
    }));
    return out.join('');
  }
  if (q.type === 'reading_comprehension' && Array.isArray(q.subQuestions) && q.subQuestions.length) {
    out.push(qP(`${num(qi + 1)}. ${qStem}`, { bold: true, size: 22, color: '0A1628', keepNext: true, spacingBefore: 85, spacingAfter: 45, richMode: 'full' }));
    pushMedia();
    q.subQuestions.forEach((sq, si) => {
      const sqStem = D(sq.stem || sq.q || ''), sqLtr = qLtr || isMostlyLatin(sqStem), rawSqOpts = optsOf(sq), sqOpts = rawSqOpts.map(optText);
      const subTag = sqLtr ? `${String.fromCharCode(97 + si)}) ` : `${letters[si] || num(si + 1)}) `;
      out.push(docxParagraph(`${subTag}${sqStem}`, { bold: true, size: 21, color: '0A1628', font, csFont, rtl: !sqLtr, forceLtr: sqLtr, indentStart: 220, keepNext: true, spacingBefore: 45, spacingAfter: 30, richMode: 'full' }));
      if (sqOpts.length) out.push(optGrid(sqOpts, rawSqOpts, sq, sqLtr, false, usable - 260, 20, 20, 50));
      else out.push(keyWrite(sq, optionLettersFor(sqLtr), sqLtr, Number(sq.lines) > 0 ? Number(sq.lines) : 1, 260));
    });
    return out.join('');
  }
  if (isSaudi && (fam === 'written' || fam === 'fill')) {
    const qType = String(q.type || '');
    const nLines = LONG_TYPES.has(qType) ? 4 : qType === 'short_answer' ? 2 : qType === 'fill_blank' || qType === 'numeric' ? 1 : 3;
    const dashed = (cnt, knAll = false) => Array.from({ length: cnt }, () => qP(knAll ? '\u00A0' : '', { size: 21, spacingBefore: 140, spacingAfter: 45, keepNext: knAll, borderBottom: { color: '64748B', sz: 4, val: 'dashed', between: true }, rich: false })).join('');
    let innerXml;
    if (inPlaceKey) {
      const ansTxt = ansStr(q, qLets, qLtr), ansRtl = !(qLtr || isMostlyLatin(ansTxt));
      const remLines = Math.max(0, nLines - Math.max(1, Math.ceil(ansTxt.length / 72)));
      innerXml = qType === 'numeric'
        ? qP('', {
          bold: true, size: 20, color: '334155', spacingBefore: 90, spacingAfter: 70, keepNext: isLastItem, enableOmml: false,
          runs: [{ text: qLtr ? 'Answer:   ' : 'الإجابة:   ' }, { text: ` ${ansTxt} `, underline: true, shading: KEY_BG, size: 21, color: KEY_RED, rtl: ansRtl, forceLtr: !ansRtl }, ...(q.unit ? [{ text: `   ${q.unit}` }] : [])],
        })
        : keyAnsP(ansTxt, ansRtl, { before: 140, after: 45 }, 0, isLastItem) + dashed(remLines, isLastItem);
    } else {
      innerXml = qType === 'numeric'
        ? qP(qLtr ? `Answer:   ____________________   ${q.unit || ''}` : `الإجابة:   ____________________   ${q.unit || ''}`, { bold: true, size: 20, color: '334155', spacingBefore: 90, spacingAfter: 70, keepNext: isLastItem, enableOmml: false })
        : dashed(nLines, isLastItem);
    }
    const wBox = { outerBorderSz: 6, borderColor: '94A3B8', insideColor: '94A3B8', cellPadV: 32, cellPadH: 65, keepTogether: true };
    out.push(spP(36, 0, true, fOpts), qT([], [[pillCell(true), stemCell(pal.soft, true)]], { ...wBox, colWidths: [480, usable - 480] }));
    pushMedia();
    if (isLastItem && qType !== 'numeric') {
      const rows = [];
      if (inPlaceKey) {
        const ansTxt = ansStr(q, qLets, qLtr), ansRtl = !(qLtr || isMostlyLatin(ansTxt));
        const remLines = Math.max(0, nLines - Math.max(1, Math.ceil(ansTxt.length / 72)));
        rows.push([{ xml: keyAnsP(ansTxt, ansRtl, { before: 120, after: 40 }, 0, true), fill: 'FFFFFF', vAlign: 'top' }]);
        for (let li = 0; li < remLines; li++) rows.push([{ xml: qP('\u00A0', { size: 21, spacingBefore: 120, spacingAfter: 40, keepNext: true, borderBottom: { color: '64748B', sz: 4, val: 'dashed' }, rich: false }), fill: 'FFFFFF', vAlign: 'top' }]);
      } else {
        for (let li = 0; li < nLines; li++) rows.push([{ xml: qP('\u00A0', { size: 21, spacingBefore: 120, spacingAfter: 40, keepNext: true, borderBottom: { color: '64748B', sz: 4, val: 'dashed' }, rich: false }), fill: 'FFFFFF', vAlign: 'top' }]);
      }
      out.push(qT([], rows, { ...wBox, insideColor: 'FFFFFF', colWidths: [usable], keepTogether: true, keepWithNext: true }));
    } else {
      out.push(qT([], [[{ xml: innerXml, fill: 'FFFFFF', vAlign: 'top' }]], { ...wBox, colWidths: [usable], keepWithNext: isLastItem }));
    }
    return out.join('');
  }

  if (isSaudi) {
    out.push(spP(qGap, 0, true, fOpts), qT([], [[pillCell(true), stemCell('', true)]], { borders: false, colWidths: [460, usable - 460], cellPadV: isDetailed ? 28 : 20, cellPadH: 50, keepTogether: true }));
  } else {
    out.push(qP(`${num(qi + 1)}. ${qStem}`, { bold: true, size: 22, color: '0F172A', keepNext: true, keepLines: true, spacingBefore: 85, spacingAfter: 45, richMode: 'full' }));
  }
  pushMedia();
  if (isSaudi && !pushedMedia) out.push(spP(stemGap, 0, true, fOpts));

  if (fam === 'tf') {
    const tfL = qOpts.length === 2 ? qOpts.map(D) : (qLtr ? ['True', 'False'] : ['صواب', 'خطأ']);
    const tfKey = inPlaceKey ? resolveKeyEntry(q, qLets, qLtr, D) : null;
    const hitIdx = tfKey ? (['T', '✓'].includes(tfKey.code) ? 0 : ['F', '✗'].includes(tfKey.code) ? 1 : -1) : -1;
    out.push(qT([], [tfL.map((l, idx) => {
      const hit = idx === hitIdx;
      return { fill: hit ? KEY_BG : '', xml: qP(`${hit ? '( ✓ )' : '(   )'}  ${l}`, { bold: hit, underline: hit, size: 21, color: hit ? KEY_RED : '1E293B', keepLines: true, spacingBefore: 20, spacingAfter: 20, enableOmml: false }) };
    })], { width: Math.round((usable - 180) * 0.65), borders: false, colWidths: [1, 1], cellPadV: 24, cellPadH: 70 }));
  } else if (fam === 'match') {
    const left = Array.isArray(q.matchLeft) && q.matchLeft.length ? q.matchLeft : qOpts, right = Array.isArray(q.matchRight) ? q.matchRight : [], rLen = Math.max(left.length, right.length);
    if (rLen) {
      const akMap = inPlaceKey && q.answerKey && typeof q.answerKey === 'object' && !Array.isArray(q.answerKey) ? q.answerKey : null;
      const mRows = Array.from({ length: rLen }, (_, j) => {
        const lItem = left[j];
        let leftCell = lItem !== undefined ? `${num(j + 1)}) ${D(lItem)}   (     )` : '';
        if (akMap && lItem !== undefined) {
          const mv = akMap[lItem], ri = mv !== undefined ? right.findIndex(x => String(x).trim() === String(mv).trim()) : -1;
          const badge = ri >= 0 ? (qLets[ri] || num(ri + 1)) : (mv !== undefined ? D(mv) : '');
          if (badge) leftCell = { xml: qP('', { size: 19, color: '0A1628', spacingBefore: 16, spacingAfter: 16, enableOmml: false, runs: [{ text: `${num(j + 1)}) ${D(lItem)}   ` }, { text: `( ${badge} )`, bold: true, underline: true, shading: KEY_BG, color: KEY_RED }] }) };
        }
        return [leftCell, right[j] !== undefined ? `${qLets[j] || num(j + 1)}) ${D(right[j])}` : ''];
      });
      out.push(qT(qLtr ? ['Column (A)', 'Column (B)'] : ['العمود (أ)', 'العمود (ب)'], mRows, { width: usable - 120, headerFill: pal.tint, headerColor: pal.main, borderColor: '94A3B8', insideColor: 'CBD5E1', colWidths: [1.1, 1], fontSize: 19, headerFontSize: 19, cellPadV: 40, cellPadH: 70, keepTogether: rLen <= 8 }));
    } else out.push(docxWritingLines(2, { rtl: !qLtr, font, csFont, spacingBefore: 140, spacingAfter: 40 }));
  } else if (fam === 'order') {
    if (qOpts.length) {
      const hasSignedOrd = qOpts.some(s => SIGNED_NUM_RE.test(s.trim()));
      const cells = qOpts.map(s => {
        const txt = D(s), oLtr = qLtr || isMostlyLatin(txt);
        const xml = hasSignedOrd && PLAIN_NUM_RE.test(txt.trim())
          ? qP('', { rawRunXml: inlineOmmlNum(txt.trim(), 20, '0F172A'), align: 'center', keepNext: true, spacingBefore: 15, spacingAfter: 15 })
          : docxParagraph(txt, { size: 20, color: '0F172A', font, csFont, rtl: !oLtr, forceLtr: oLtr, align: 'center', keepNext: true, spacingBefore: 15, spacingAfter: 15, richMode: 'full' });
        return { xml, fill: pal.soft };
      });
      out.push(qT([], [cells], { width: usable - 160, borderColor: '94A3B8', insideColor: 'CBD5E1', colWidths: new Array(qOpts.length).fill(1), cellPadV: 30, cellPadH: 45, keepTogether: true }));
    }
    out.push(keyWrite(q, qLets, qLtr, 2));
  } else if (fam === 'mcq' && qOpts.length) {
    out.push(optGrid(qOpts, rawOpts, q, qLtr, isSaudi, isSaudi ? usable - 100 : usable - 180, 21, isSaudi ? optPadV : 24, isSaudi ? 46 : 70, isLastItem && tpl === 'exam'));
    if (tpl === 'worksheet' || tpl === 'booklet') out.push(docxWritingLines(tpl === 'booklet' ? 3 : 2, { rtl: !qLtr, font, csFont, spacingBefore: 160, spacingAfter: 40 }));
  } else {
    out.push(keyWrite(q, qLets, qLtr, LONG_TYPES.has(String(q.type || '')) ? 5 : q.type === 'short_answer' ? 3 : 2));
  }
  return out.join('');
}

/** Computes proportional mm dimensions from an SVG's viewBox (or width/height) within maxW × maxH. */
export function parseSvgAspectMm(svgText, maxW = 88, maxH = 52) {
  const s = String(svgText || '');
  const vb = /viewBox\s*=\s*["']\s*[\d.eE+-]+\s+[\d.eE+-]+\s+([\d.eE+-]+)\s+([\d.eE+-]+)\s*["']/i.exec(s);
  let w = vb ? Number(vb[1]) : 0, h = vb ? Number(vb[2]) : 0;
  if (!(w > 0 && h > 0)) {
    w = Number(/\bwidth\s*=\s*["']([\d.]+)/i.exec(s)?.[1]) || 160;
    h = Number(/\bheight\s*=\s*["']([\d.]+)/i.exec(s)?.[1]) || 96;
  }
  return fitAspectMm(w, h, maxW, maxH, 16, 10);
}

function logoHdrBlock(env, brandLogoSvg, name, tXml, after = 70) {
  const logoRun = env.media.addSvg(brandLogoSvg, { widthMm: 34, heightMm: 10.3, name, alt: 'شعار وِساع' });
  return docxTable([], [[{ xml: tXml }, { xml: docxParagraph('', { rawRunXml: logoRun, align: 'end', spacingAfter: 0 }) }]], { width: env.usable, borders: false, colWidths: [4.3, 1.3], repeatHeader: false, zebra: false, font: env.font, csFont: env.csFont, cellPadV: 20, cellPadH: 30 })
    + docxParagraph('', { size: 4, font: env.font, csFont: env.csFont, spacingAfter: after, borderBottom: { color: env.pal.main, sz: 12, val: 'single' }, rich: false });
}

function renderExamFormsDocx({
  title = 'ورقة أسئلة', metaLine = '', modelId = '', forms = [], opts = {},
  svgByPath = null, passageLookup = null, footerNote = '', brandLogoSvg = WISAA_MONO_PRINT_SVG,
}, inPlaceKey = false) {
  title = stripInternalIds(title) || 'ورقة أسئلة';
  metaLine = stripInternalIds(metaLine);
  const env = examEnv(opts, forms, metaLine);
  const { isSaudi, usable, isLtr, letters, num, fmtMark, D, pal, totalMarks, font, csFont } = env;
  const tpl = opts.tpl === 'worksheet' || opts.tpl === 'booklet' ? opts.tpl : 'exam';
  const showSig = isSaudi && (opts.sigTable !== undefined ? Boolean(opts.sigTable) : tpl === 'exam');
  const names = !inPlaceKey && Array.isArray(opts.names) && opts.names.length ? opts.names : [null];
  const assigns = [];
  if (names[0] && forms.length > 1 && opts.variant == null) names.forEach((name, i) => assigns.push({ name, form: forms[i % forms.length] }));
  else names.forEach(name => forms.forEach(form => assigns.push({ name, form })));
  const tplLabel = tpl === 'worksheet' ? (isLtr ? 'Worksheet' : 'ورقة عمل تطبيقية') : tpl === 'booklet' ? (isLtr ? 'Practice Booklet' : 'كتيّب تدريبي') : (isLtr ? 'Assessment Sheet' : 'ورقة أسئلة');
  const bodyParts = [];
  const perFormSections = assigns.length > 1;
  const roles = saudiRoleLabels(opts, isLtr, false);

  assigns.forEach(({ name, form: f }, pageIdx) => {
    const n = f.questions.length || 1, pairTag = pairTagObj(modelId, f.label);
    const showBadge = forms.length > 1 || opts.variant != null;
    const secs = groupQuestionSections(f.questions), secMarks = allocateSectionMarks(secs, totalMarks);
    const estPages = estimateDocxPages(f.questions, { showSig, mirror: env.isDetailed ? 'detailed' : 'compact', tpl, passageLookup });
    if (pageIdx > 0) bodyParts.push('<!--WISAA_FORM_SECTPR-->');

    if (isSaudi) {
      // In-place key keeps exact student cover block (zero height shift -> 100% K07 page parity; red badge lives in header/footer void!)
      bodyParts.push(buildSaudiOfficialBlock(env, { title, isKey: false, showFormBadge: showBadge, formLabel: f.label, opts, estPages, name: name || '', secs, secMarks, showSig, perFormSections }), spP(0, env.isDetailed ? 75 : 55, false, env));
    } else {
      const formTitle = showBadge ? (isLtr ? `${D(title)} — Form (${f.label})` : `${D(title)} — النموذج (${f.label})`) : D(title);
      if (brandLogoSvg) {
        const tXml = docxParagraph(formTitle, { bold: true, size: 30, color: pal.main, font, csFont, spacingAfter: 30, richMode: 'auto' })
          + docxParagraph(`${tplLabel}${metaLine ? ` · ${metaLine}` : ''} · ${isLtr ? `Questions: ${num(n)}` : `عدد الأسئلة: ${num(n)}`}${inPlaceKey ? (isLtr ? ' · Answer Key — Teacher Copy' : ' · للمعلّم فقط') : ''}`, { size: 19, color: inPlaceKey ? KEY_RED : '475569', bold: inPlaceKey, font, csFont, spacingAfter: 20, enableOmml: false })
          + (showBadge ? docxParagraph('', { font, csFont, spacingAfter: 0, enableOmml: false, runs: [{ text: 'رمز مطابقة المفتاح: ', bold: true, size: 17, color: '334155', font, csFont, rtl: true }, ...pairTagRuns(pairTag, { size: 17, color: '334155', font, csFont })] }) : '');
        bodyParts.push(logoHdrBlock(env, brandLogoSvg, `wisaa-logo-${pageIdx}`, tXml, 70));
      } else bodyParts.push(docxParagraph(formTitle, { bold: true, size: 30, color: pal.main, font, csFont, align: 'center', spacingAfter: 40 }));

      if (opts.hdr === 'full') bodyParts.push(docxTable([], [[`المدرسة: ${opts.school || '........................'}`, `${roles.teacherRole}: ${opts.teacher || '....................'}`]], { width: usable, colWidths: [1, 1], repeatHeader: false, zebra: false, font, csFont, fontSize: 19, cellPadV: 50, cellPadH: 90 }), spP(0, 40, false, env));
      if (opts.student !== false || name) {
        const sc = isLtr ? [`Student Name: ${name || '....................................'}`, 'Class: .............', 'Date: ..../..../......'] : [`${roles.studentLbl}${name || '....................................'}`, 'الفصل: .............', 'التاريخ: ..../..../......'];
        bodyParts.push(docxTable([], [sc], { width: usable, colWidths: [2.8, 1.1, 1.2], repeatHeader: false, zebra: false, rtl: !isLtr, font, csFont, fontSize: 19, cellPadV: 55, cellPadH: 90 }), spP(0, 40, false, env));
      }
    }

    if (opts.grades && tpl === 'exam' && !showSig && !isSaudi) {
      const gh = isLtr ? ['Questions', 'Marks / Q', 'Total Marks', 'Student Score'] : ['عدد الأسئلة', 'درجة السؤال', 'الدرجة الكلية', 'درجة الطالب'];
      bodyParts.push(docxTable(gh, [[num(n), fmtMark(totalMarks / n), fmtMark(totalMarks), '']], { width: usable, colWidths: [1, 1, 1, 1.2], align: 'center', headerFill: pal.main, repeatHeader: false, zebra: false, rtl: !isLtr, font, csFont, fontSize: 19, headerFontSize: 19, cellPadV: 45, cellPadH: 60 }), spP(0, 45, false, env));
    }

    const qState = { lastP: null, lastInlineP: null };
    const qCtx = { ...env, tpl, pageIdx, svgByPath, passageLookup, state: qState, inPlaceKey };
    if (isSaudi) {
      secs.forEach((sec, si) => {
        if (si > 0) bodyParts.push(spP(env.isDetailed ? 80 : 45, env.isDetailed ? 30 : 25, false, env));
        bodyParts.push(buildSaudiSectionBanner(env, si, sec.family, secMarks[si], sec.items, sec));
        const secPts = sec.items.map(({ q }) => itemPts(q));
        const mixedPts = secPts.some(p => p > 0) && new Set(secPts.filter(p => p > 0)).size > 1;
        // Compact 2-column picture/prompt card grid for short fill_blank sections (Vocabulary / Orthography) -> exact Student/Key height parity + eliminates 9-page bloat!
        const useFillGrid = opts.compactFillGrid !== false && sec.items.length >= 4
          && sec.items.every(({ q }) => q.type === 'fill_blank' && !q.passage && !q.p && !q.noGrid && String(q.q || q.stem || '').length <= 105);
        if (useFillGrid) {
          const gridRows = [];
          for (let i = 0; i < sec.items.length; i += 2) {
            const pair = [sec.items[i], sec.items[i + 1] || null];
            gridRows.push(pair.map(entry => {
              if (!entry) return { xml: spP(0, 0, false, env), fill: 'FFFFFF' };
              const { q, idx } = entry;
              const baseStem = D(q.q || q.stem || ''), qLtr = isLtr || isMostlyLatin(baseStem);
              const qPts = mixedPts ? itemPts(q) : 0;
              const qStem = qPts > 0 ? `${baseStem} (${formatSaudiMarkLabel(qPts, qLtr, fmtMark)})` : baseStem;
              const qLets = qLtr === isLtr ? letters : optionLettersFor(qLtr);
              const cellParts = [];
              cellParts.push(docxParagraph(`${num(idx + 1)}. ${qStem}`, {
                bold: true, size: 19, color: '0A1628', font, csFont, rtl: !qLtr, forceLtr: qLtr,
                spacingBefore: 16, spacingAfter: 24, keepNext: true, richMode: 'full',
              }));
              const imgPath = q.img || q.media?.src || '', svgText = (svgByPath && imgPath && svgByPath.get(imgPath)) || q.media?.svg || '';
              if (svgText && svgText.includes('<svg')) {
                const alt = q.alt || q.media?.alt || (qLtr ? 'Picture clue' : 'شكل توضيحي');
                const drw = env.media.addSvg(svgText, { ...parseSvgAspectMm(svgText, 30, 19), name: `fig-${pageIdx}-${idx + 1}`, alt });
                cellParts.push(docxParagraph('', { rawRunXml: drw, align: 'center', keepNext: true, spacingBefore: 12, spacingAfter: 20 }));
              }
              if (inPlaceKey) {
                const k = resolveKeyEntry(q, qLets, qLtr, D);
                const ansTxt = k.text !== '—' ? k.text : k.code;
                const ansRtl = !(qLtr || isMostlyLatin(ansTxt));
                cellParts.push(docxParagraph(ansTxt, {
                  bold: true, underline: true, size: 19, color: KEY_RED, shadingFill: KEY_BG, font, csFont,
                  rtl: ansRtl, forceLtr: !ansRtl, align: 'center', spacingBefore: 44, spacingAfter: 24, richMode: 'full',
                }));
              } else {
                cellParts.push(docxParagraph('______________________', {
                  size: 19, color: '64748B', font, csFont, rtl: !qLtr, forceLtr: qLtr,
                  align: 'center', spacingBefore: 44, spacingAfter: 24, enableOmml: false,
                }));
              }
              return { xml: cellParts.join(''), fill: 'FFFFFF', vAlign: 'top' };
            }));
          }
          bodyParts.push(spP(24, 0, true, env), docxTable([], gridRows, {
            width: usable, rtl: !isLtr, font, csFont, borderColor: '94A3B8', insideColor: 'CBD5E1',
            colWidths: [1, 1], repeatHeader: false, zebra: false, cellPadV: 32, cellPadH: 60,
          }));
        } else {
          const isLastSec = si === secs.length - 1;
          sec.items.forEach(({ q, idx }, itemPos) => {
            const isLast = isLastSec && itemPos === sec.items.length - 1 && !opts.omr && tpl === 'exam';
            const isPenultShort = isLastSec && sec.items.length >= 3 && f.questions.length >= 8 && itemPos === sec.items.length - 2
              && !opts.omr && tpl === 'exam' && (questionFamily(q) === 'mcq' || questionFamily(q) === 'tf')
              && !q.passage && !q.p && !q.img && !q.media?.src;
            bodyParts.push(renderQuestionBlock(q, idx, {
              ...qCtx,
              showItemPts: mixedPts,
              isLastItem: isLast || isPenultShort,
            }));
          });
        }
      });
    } else {
      const inst = tpl === 'worksheet' ? (isLtr ? 'Read each question carefully, show your working in the space provided, and circle the correct choice.' : 'اقرأ كل سؤال بعناية، واستخدم المساحة المخصصة للحل والتفكير قبل اختيار الإجابة الصحيحة.')
        : tpl === 'booklet' ? (isLtr ? 'Practice Booklet — Answer every question step by step and check your understanding at the end.' : 'كتيّب تدريبي — أجب عن الأسئلة بالخطوات، ثم راجع فهمك في بطاقة التحقق الذاتي أسفل الصفحة.')
          : (isLtr ? 'Directions: Read each question carefully and circle the letter of the best answer.' : 'التعليمات: اقرأ كل سؤال جيدًا، ثم ضع دائرة حول رمز الإجابة الصحيحة.');
      bodyParts.push(docxParagraph(inst, { bold: true, size: 20, color: pal.main, font, csFont, rtl: !isLtr, forceLtr: isLtr, spacingBefore: 40, spacingAfter: 90, enableOmml: false }));
      f.questions.forEach((q, qi) => bodyParts.push(renderQuestionBlock(q, qi, qCtx)));
    }

    if (tpl === 'booklet') {
      bodyParts.push(spP(0, 60, false, env), docxTable(
        isLtr ? ['Self-Check', 'Completed Independently', 'Needs Review', 'Teacher Note'] : ['بطاقة التحقق الذاتي', 'أنجزته بمفردي', 'أحتاج مراجعة', 'ملاحظة المعلم'],
        [[isLtr ? 'Practice Mastery' : 'مستوى الإتقان', '☐ نعم   ☐ جزئيًا', '☐ نعم   ☐ لا', '']],
        { width: usable, headerFill: pal.main, rtl: !isLtr, font, csFont, fontSize: 19, headerFontSize: 19, repeatHeader: false, zebra: false },
      ));
    }
    if (opts.omr) {
      const omrP = (txt, o = {}) => docxParagraph(txt, { size: 17, color: '475569', font, csFont, rtl: !isLtr, forceLtr: isLtr, spacingBefore: 20, spacingAfter: 24, enableOmml: false, ...o });
      bodyParts.push(omrP('', { keepNext: true, spacingBefore: 90, spacingAfter: 30, runs: [{ text: isLtr ? `Embedded Answer Bubble Strip — Form (${f.label}) · ` : `ورقة التظليل المدمجة — النموذج (${f.label}) · `, bold: true, size: 20, color: pal.main }, ...pairTagRuns(pairTag, { size: 20, color: pal.main, font, csFont })] }));
      const omrItems = [], excludedNos = [];
      f.questions.forEach((q, idx) => {
        const t = String(q?.type || 'mcq').trim(), rawO = optsOf(q), isTf = questionFamily(q) === 'tf';
        const optCnt = isTf ? Math.max(2, rawO.length) : rawO.length;
        if (OMR_TYPES.has(t) && optCnt >= 2) omrItems.push({ qNo: idx + 1, optCnt: Math.min(6, optCnt), q, rawO, isTf });
        else excludedNos.push(idx + 1);
      });
      const maxOpts = omrItems.reduce((m, it) => Math.max(m, it.optCnt), 0), bubbleCount = Math.min(6, Math.max(4, maxOpts));
      if (omrItems.length) {
        const hBase = [isLtr ? '#' : 'س', ...letters.slice(0, bubbleCount)];
        const makeRowCells = it => {
          const hits = inPlaceKey ? new Set(it.isTf ? (['T', '✓'].includes(resolveKeyEntry(it.q, letters, isLtr, D).code) ? [0] : [1]) : matchOptionIndices(it.rawO, it.q)) : null;
          return [num(it.qNo), ...Array.from({ length: bubbleCount }, (_, k) => (k >= it.optCnt ? '' : (hits?.has(k) ? { text: '●', bold: true, color: KEY_RED, fill: KEY_BG, align: 'center' } : '◯')))];
        };
        const twoCol = omrItems.length > 10 && bubbleCount <= 4, half = Math.ceil(omrItems.length / 2), rc = twoCol ? half : omrItems.length;
        const omrRows = Array.from({ length: rc }, (_, r) => (twoCol
          ? [...makeRowCells(omrItems[r]), ...(r + half < omrItems.length ? makeRowCells(omrItems[r + half]) : new Array(bubbleCount + 1).fill(''))]
          : makeRowCells(omrItems[r])));
        bodyParts.push(docxTable(twoCol ? [...hBase, ...hBase] : hBase, omrRows, { width: twoCol ? usable : Math.round(usable * (bubbleCount > 4 ? 0.72 : 0.55)), headerFill: pal.main, align: 'center', font, csFont, fontSize: 19, headerFontSize: 19, cellPadV: 22, cellPadH: 40, rtl: !isLtr, zebra: true, keepTogether: rc <= 16, keepWithNext: rc <= 8 }));
      } else bodyParts.push(omrP(isLtr ? 'No bubble-eligible items.' : 'لا توجد أسئلة موضوعية للتظليل.', { keepNext: true }));
      if (excludedNos.length) bodyParts.push(omrP(isLtr ? `Excluded written items: ${excludedNos.join(', ')}` : `استُبعدت الأسئلة المقالية (${excludedNos.map(num).join('، ')}) للتصحيح اليدوي.`, { keepNext: true }));
      if (maxOpts > 4) bodyParts.push(omrP(isLtr ? `OMR notice: ${maxOpts} options (${letters[0]}–${letters[maxOpts - 1]}) exceed 4-bubble scan.` : `تنبيه تظليل: ${num(maxOpts)} خيارات (${letters[0]}–${letters[maxOpts - 1]}) تتجاوز الماسح رباعي الخيارات.`, { bold: true, color: 'B45309', keepNext: true }));
    }
    if (isSaudi) bodyParts.push(buildSaudiClosingBlock(env, { opts, isKey: false, pairTag: (assigns.length > 1 || opts.variant != null) ? pairTag : null, name: assigns.length > 1 ? (name || '') : '' }));
  });

  const kTitle = inPlaceKey ? `${title} — ${isSaudi ? 'نموذج الإجابة' : 'مفتاح الإجابة'}` : String(title ?? '');
  return finishExamDocx(bodyParts, env, {
    title: kTitle, subject: inPlaceKey ? `${metaLine} · للمعلم فقط` : `${metaLine} — ${tplLabel}`, headerText: String(title ?? ''),
    footerNote: inPlaceKey ? (footerNote || SAUDI_KEY_DISC) : footerNote, isKey: inPlaceKey, inPlaceKey,
    singleTag: assigns.length === 1 ? pairTagObj(modelId, assigns[0].form.label) : null, singleName: assigns.length === 1 ? (assigns[0].name || '') : '',
    perFormSections,
  });
}

export function buildExamSheetDocx(params = {}) {
  return renderExamFormsDocx(params, false);
}

export function buildExamKeyDocx({
  title = 'مفتاح الإجابة', metaLine = '', modelId = '', forms = [], opts = {},
  svgByPath = null, passageLookup = null,
  contentStatus = 'مفتاح إجابة — للمعلم فقط', templateOrigin = 'بنك وِساع', approvalStatus = 'للاستخدام المدرسي الداخلي',
  footerNote = '', brandLogoSvg = WISAA_MONO_PRINT_SVG,
} = {}) {
  title = stripInternalIds(title) || 'مفتاح الإجابة';
  metaLine = stripInternalIds(metaLine);
  if (isInPlaceOpt(opts)) {
    return renderExamFormsDocx({ title, metaLine, modelId, forms, opts, svgByPath, passageLookup, footerNote, brandLogoSvg }, true);
  }
  const env = examEnv(opts, forms, metaLine);
  const { isSaudi, usable, isLtr, letters, num, D, pal, colorKey, font, csFont } = env;
  const showExplain = opts.explain !== false, bodyParts = [];
  const perFormSections = forms.length > 1;

  forms.forEach((f, fi) => {
    const pairTag = pairTagObj(modelId, f.label), showBadge = forms.length > 1 || opts.variant != null;
    if (fi > 0) bodyParts.push('<!--WISAA_FORM_SECTPR-->');
    if (isSaudi) {
      bodyParts.push(buildSaudiOfficialBlock(env, { title, isKey: true, showFormBadge: showBadge, formLabel: f.label, opts, estPages: Math.max(1, Math.ceil((f.questions.length + 3) / 12)), perFormSections }), spP(0, 50, false, env));
    } else {
      if (brandLogoSvg) {
        const tXml = docxParagraph(`${D(title)} — مفتاح الإجابة${showBadge ? ` (النموذج ${f.label})` : ''}`, { bold: true, size: 28, color: pal.main, font, csFont, spacingAfter: 30 })
          + docxParagraph('', { size: 18, color: '475569', font, csFont, spacingAfter: 0, enableOmml: false, runs: [{ text: `${metaLine ? `${metaLine} · ` : ''}عدد الأسئلة: ${num(f.questions.length)} · سري للمعلم فقط · رمز المطابقة: `, rtl: true }, ...pairTagRuns(pairTag, { size: 18, color: '334155', font, csFont })] });
        bodyParts.push(logoHdrBlock(env, brandLogoSvg, `wisaa-key-logo-${fi}`, tXml, 60));
      }
      if (fi === 0) bodyParts.push(docxTable(['هوية المستند', 'أصل القالب', 'حالة المحتوى', 'حالة الاعتماد'], [[opts.school ? `${opts.school} — عبر منصة وِساع` : 'هوية منصة وِساع', templateOrigin, contentStatus, approvalStatus]], { width: usable, colWidths: [2.2, 1.9, 2.0, 1.5], headerFill: '0A1628', font, csFont, fontSize: 18, headerFontSize: 18, repeatHeader: false, zebra: false }), spP(0, 60, false, env));
    }
    const res = f.questions.map(q => resolveKeyEntry(q, letters, isLtr, D));
    const keyRtl = !(isSaudi && isLtr);
    const enFormLbl = EN_FORM_MAP[f.label] || f.label;
    const stripHead = isSaudi
      ? (isLtr
        ? (showBadge ? `Quick Answer Strip — Form (${enFormLbl})` : 'Quick Answer Strip')
        : (showBadge ? `الشريط السريع — النموذج (${f.label})` : 'الشريط السريع لنموذج الإجابة'))
      : '';
    bodyParts.push(
      isSaudi
        ? docxParagraph(stripHead, { bold: true, size: 20, color: '111827', font, csFont, rtl: keyRtl, forceLtr: !keyRtl, keepNext: true, spacingBefore: 40, spacingAfter: 25, enableOmml: false })
        : docxParagraph('', { bold: true, size: 21, color: pal.main, font, csFont, keepNext: true, spacingBefore: 50, spacingAfter: 30, enableOmml: false, runs: showBadge ? [{ text: `الشريط السريع — النموذج (${f.label}) · `, rtl: true }, ...pairTagRuns(pairTag, { size: 21, color: pal.main, font, csFont })] : [{ text: 'الشريط السريع لمفتاح الإجابة', rtl: true }] }),
      docxParagraph(res.map((r, i) => `${num(i + 1)}-${r.code}`).join('   |   '), { bold: true, size: 19, color: '111827', font, csFont, shadingFill: isSaudi ? 'F3F4F6' : pal.soft, borderBox: isSaudi ? { color: '111827', sz: 4 } : null, spacingBefore: 25, spacingAfter: 90, rtl: !isLtr, forceLtr: isLtr, enableOmml: false }),
    );
    const baseH = isSaudi && isLtr ? ['Q.', 'Key', 'Correct Answer', 'Skill'] : ['السؤال', 'الرمز', 'نص الإجابة الصحيحة', 'المهارة'];
    const headers = showExplain ? [...baseH, isSaudi && isLtr ? 'Explanation' : 'الشرح / التعليل'] : baseH;
    const rows = f.questions.map((q, i) => {
      const { code, text: ans } = res[i], aLtr = isLtr || isMostlyLatin(ans);
      const row = [num(i + 1), { text: code, bold: true, color: isSaudi ? '111827' : pal.main, align: 'center', rtl: !isLtr && !/^[A-Za-z]+$/.test(code) }, { text: ans || '—', rtl: !aLtr, align: 'start', richMode: 'full' }, q.s || q.skillId || q.unitAr || '—'];
      if (showExplain) row.push({ text: D(q.e || q.explanation || '—'), richMode: 'full' });
      return row;
    });
    bodyParts.push(docxTable(headers, rows, {
      width: usable, rtl: keyRtl, font, csFont,
      headerFill: isSaudi ? (colorKey === 'bw' ? 'F3F4F6' : pal.tint) : pal.main,
      headerColor: isSaudi ? '111827' : 'FFFFFF',
      borderColor: isSaudi ? '111827' : 'CBD5E1', insideColor: isSaudi ? '94A3B8' : 'E2E8F0',
      colWidths: showExplain ? [0.65, 0.75, 2.3, 1.8, 3.5] : [0.7, 0.8, 3.25, 2.65],
      colAligns: ['center', 'center', 'start', 'start', ...(showExplain ? ['start'] : [])],
      fontSize: 19, headerFontSize: 19, repeatHeader: true, zebra: true, richMode: 'full',
    }));
    bodyParts.push(isSaudi ? spP(0, 50, false, env) + buildSaudiClosingBlock(env, { opts, isKey: true, pairTag: (forms.length > 1 || opts.variant != null) ? pairTag : null, name: '' }) : spP(0, 60, false, env));
  });

  const kTitle = `${title} — ${isSaudi ? 'نموذج الإجابة' : 'مفتاح الإجابة'}`;
  return finishExamDocx(bodyParts, env, {
    title: kTitle, subject: `${metaLine} · للمعلم فقط`, headerText: kTitle,
    footerNote: footerNote || `مفتاح إجابة خاص بالمعلم — أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي · ${modelId}`,
    isKey: true, singleTag: forms.length === 1 ? pairTagObj(modelId, forms[0].label) : null, singleName: '',
    perFormSections,
  });
}

/**
 * Parses a stored ZIP/.docx Uint8Array and returns { filename: utf8Text } (sync; stored entries only).
 * For deflated .docx files produced by Word, use `readDocxXmlEntries` (async).
 */
export function extractDocxXmlEntries(bytes) {
  const out = {};
  for (const [name, data] of readZipStoredSync(bytes)) out[name] = decodeUtf8(data);
  return out;
}

/** Async variant supporting deflated entries (e.g. files saved by Microsoft Word). */
export async function readDocxXmlEntries(bytes, opts) {
  const out = {};
  for (const [name, data] of await readZip(bytes, opts)) out[name] = decodeUtf8(data);
  return out;
}
