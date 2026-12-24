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

const OXML = 'http://schemas.openxmlformats.org/', OD = `${OXML}officeDocument/2006/`, DM = `${OXML}drawingml/2006/`;
const NS_W = `${OXML}wordprocessingml/2006/main`, NS_R = `${OD}relationships`, NS_M = `${OD}math`;
const NS_WP = `${DM}wordprocessingDrawing`, NS_A = `${DM}main`, NS_PIC = `${DM}picture`;
const NS_ASVG = 'http://schemas.microsoft.com/office/drawing/2016/SVG/main', NS_PKG_REL = `${OXML}package/2006/relationships`;
const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const rep = (n, fn) => Array.from({ length: n }, fn);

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
    .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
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

const lim = (c, k, ar, max) => { if (c) { const e = new Error('docx_too_many_' + k); e.code = 'docx_limit_exceeded'; e.messageAr = `عدد ${ar} يتجاوز الحد المسموح (${max}).`; throw e; } };
const W_NS = `xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:m="${NS_M}"`;
const dir = r => ({ rtl: r, forceLtr: !r });
function rPrXml({ bold = false, italic = false, underline = false, shading = '', vertAlign = '', size = 24, color = '0A1628', font = 'Arial', csFont = font, rtl = true, forceLtr = false } = {}) {
  const f = xmlEsc(font), cf = xmlEsc(csFont), uVal = underline === 'thick' ? 'thick' : underline ? 'single' : '';
  return `<w:rPr><w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${cf}"/>`
    + (bold ? '<w:b/><w:bCs/>' : '') + (italic ? '<w:i/><w:iCs/>' : '')
    + `<w:color w:val="${color}"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/>`
    + (uVal ? `<w:u w:val="${uVal}"/>` : '') + shdTag(shading, 'FEF08A')
    + (vertAlign === 'subscript' || vertAlign === 'superscript' ? `<w:vertAlign w:val="${vertAlign}"/>` : '')
    + (rtl ? '<w:rtl/><w:lang w:val="en-US" w:bidi="ar-SA"/>' : (forceLtr ? '<w:rtl w:val="0"/><w:lang w:val="en-US" w:bidi="en-US"/>' : '<w:lang w:val="en-US"/>'))
    + '</w:rPr>';
}
export function runXml(text, o = {}) {
  return `<w:r>${rPrXml(o)}<w:t xml:space="preserve">${xmlEsc(text)}</w:t></w:r>`;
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
    const id = ++docPrId, nd = `id="${id}" name="${xmlEsc(name)}" descr="${xmlEsc(alt || name)}"`, ex = `cx="${cx}" cy="${cy}"`;
    const extLst = svgRid ? `<a:extLst><a:ext uri="{96DAC541-7B7A-43D3-8B79-37D633B846F1}"><asvg:svgBlip xmlns:asvg="${NS_ASVG}" r:embed="${svgRid}"/></a:ext></a:extLst>` : '';
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent ${ex}/><wp:effectExtent l="0" t="0" r="0" b="0"/>`
      + `<wp:docPr ${nd}/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="${NS_A}" noChangeAspect="1"/></wp:cNvGraphicFramePr>`
      + `<a:graphic xmlns:a="${NS_A}"><a:graphicData uri="${NS_PIC}"><pic:pic xmlns:pic="${NS_PIC}">`
      + `<pic:nvPicPr><pic:cNvPr ${nd}/><pic:cNvPicPr/></pic:nvPicPr>`
      + `<pic:blipFill><a:blip r:embed="${pngRid}">${extLst}</a:blip><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
      + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${ex}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>`
      + '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
  }

  const toEmu = mm => Math.max(90000, Math.round(Number(mm) * EMU_PER_MM));
  const addMedia = (cache, key, mk) => { let c = key ? cache.get(key) : null; if (!c) { c = mk(++imgSeq); if (key) cache.set(key, c); } return c; };
  return {
    items,
    addImage(imgBytes, { ext = 'png', widthMm = 30, heightMm = 30, name = '', alt = '', cacheKey = '' } = {}) {
      const safeExt = ext === 'jpeg' || ext === 'jpg' ? 'jpeg' : 'png';
      const c = addMedia(imgCache, cacheKey, idx => {
        const rId = `rIdImg${idx}`;
        items.push({ rId, partName: `word/media/img${idx}.${safeExt}`, content: imgBytes instanceof Uint8Array ? imgBytes : new Uint8Array(imgBytes), ext: safeExt });
        return { rId, idx };
      });
      return drawingXml({ cx: toEmu(widthMm), cy: toEmu(heightMm), pngRid: c.rId, name: name || `img${c.idx}`, alt });
    },
    addPng(pngBytes, opts = {}) { return this.addImage(pngBytes, { ...opts, ext: 'png' }); },
    addSvg(svgText, { widthMm = 90, heightMm = 54, name = '', alt = '', fallbackPng = null } = {}) {
      const svgStr = String(svgText || '').trim();
      const c = addMedia(svgCache, fallbackPng ? '' : svgStr, idx => {
        const pngRid = `rIdImgPng${idx}`, svgRid = `rIdImgSvg${idx}`;
        const isLogo = svgStr === WISAA_MONO_PRINT_SVG || (svgStr.includes('وِساع') && svgStr.includes('viewBox="0 0 132 40"'));
        items.push(
          { rId: pngRid, partName: `word/media/img${idx}-fb.png`, content: fallbackPng || (isLogo ? wisaaLogoMonoPrintPng() : fallbackDiagramPng()), ext: 'png' },
          { rId: svgRid, partName: `word/media/img${idx}.svg`, content: new TextEncoder().encode(svgStr.startsWith('<?xml') ? svgStr : `${XML_DECL}\n${svgStr}`), ext: 'svg' },
        );
        return { pngRid, svgRid, idx };
      });
      return drawingXml({ cx: toEmu(widthMm), cy: toEmu(heightMm), pngRid: c.pngRid, svgRid: c.svgRid, name: name || `svg${c.idx}`, alt });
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
  // Logical start/end keeps physical RIGHT/LEFT consistent under compatibilityMode="15" + <w:bidi/>
  const jc = { center: 'center', both: 'both', start: 'start', end: 'end', right: rtl ? 'start' : 'end', left: rtl ? 'end' : 'start' }[align] || 'start';
  const sz = safeInt(size, 24, 2, 3276), col = safeColor(color, '0A1628'), f = safeFont(font, 'Arial'), cf = safeFont(csFont, f);

  let pBdr = '';
  if (borderBox || borderBottom || borderStart) {
    const bTag = (sd, v, s, sp, c) => `<w:${sd} w:val="${xmlEsc(v)}" w:sz="${s}" w:space="${sp}" w:color="${c}"/>`;
    const bObj = (v, dC, dS) => (typeof v === 'object' ? [safeColor(v.color, dC), safeInt(v.sz, dS, 2, 36), v.val || 'single', v.between] : [safeColor(v, dC), dS, 'single', false]);
    const parts = [];
    if (borderBox) { const [bc, bsz] = bObj(borderBox, 'CBD5E1', 4); for (const sd of SIDES4) parts.push(bTag(sd, 'single', bsz, 6, bc)); }
    else {
      if (borderStart) { const [bc, bsz] = bObj(borderStart, '1D4ED8', 18); parts.push(bTag(rtl ? 'right' : 'left', 'single', bsz, 8, bc)); }
      if (borderBottom) { const [bc, bsz, bv, bt] = bObj(borderBottom, '94A3B8', 4); parts.push(bTag('bottom', bv, bsz, 2, bc)); if (bt) parts.push(bTag('between', bv, bsz, 2, bc)); }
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

  const richRun = (s, o, u = underline) => buildDocxRichContent(s, (t, ro) => runXml(t, { ...ro, underline: u || ro.underline, shading: o.shading, forceLtr: (ro.forceLtr ?? o.forceLtr) && !ro.rtl }), { ...o, rtlParagraph: rtl, enableOmml, richMode });
  let innerRuns = '';
  if (rawRunXml) innerRuns = rawRunXml;
  else if (Array.isArray(runs) && runs.length) {
    innerRuns = runs.map(r => {
      if (r?.rawXml) return r.rawXml;
      const rRtl = r?.rtl ?? rtl, rU = r?.underline !== undefined ? r.underline : underline;
      const rOpts = { bold: !!(r?.bold ?? bold), italic: !!(r?.italic ?? italic), underline: rU === 'thick' ? 'thick' : !!rU, shading: r?.shading || runShading, size: safeInt(r?.size ?? sz, sz, 2, 3276), color: safeColor(r?.color, col), font: safeFont(r?.font, f), csFont: safeFont(r?.csFont, cf), rtl: rRtl, forceLtr: (r?.forceLtr ?? forceLtr) && !rRtl };
      return r?.rich === true ? richRun(r?.text ?? '', rOpts, rOpts.underline) : runXml(r?.text ?? '', rOpts);
    }).join('');
  } else if (rich && text) {
    const baseR = { bold, italic, underline, shading: runShading, size: sz, color: col, font: f, csFont: cf, forceLtr };
    const richFn = (s, u = underline) => richRun(s, baseR, u);
    const renderRichSeg = seg => {
      if (!rtl || !enableOmml || !AR_VAR_EQ_RE.test(seg)) return richFn(seg);
      AR_VAR_EQ_RE.lastIndex = 0;
      const segs = []; let last = 0, m;
      while ((m = AR_VAR_EQ_RE.exec(seg)) !== null) {
        if (m.index > last) segs.push(richFn(seg.slice(last, m.index)));
        const eq = m[0].replace(/\s+$/, '');
        segs.push(runXml(eq, { ...baseR, rtl: true, forceLtr: false }));
        last = m.index + eq.length;
      }
      if (last < seg.length) segs.push(richFn(seg.slice(last)));
      return segs.join('');
    };
    innerRuns = text.includes('<u>')
      ? text.split(/(<u>[^<]{1,80}<\/u>)/g).filter(Boolean).map(pt => (pt.startsWith('<u>') && pt.endsWith('</u>') ? richFn(pt.slice(3, -4), true) : renderRichSeg(pt))).join('')
      : renderRichSeg(text);
    if (innerRuns.startsWith('<m:oMath>') && !innerRuns.includes('<w:r>')) innerRuns = '<w:r><w:t/></w:r>' + innerRuns;
  } else innerRuns = runXml(text, { bold, italic, underline, shading: runShading, size: sz, color: col, font: f, csFont: cf, rtl, forceLtr });
  // Keep Arabic-Indic operator math runs strictly LTR inside <m:t> (NEVER wrap pure digits or Latin letters,
  // which triggers Word 16 OMML collapsed barless mixed fractions and missing-glyph boxes!).
  if (innerRuns.includes('<m:t')) {
    innerRuns = innerRuns.replace(/(<m:t\b[^>]*>)([^<]*[\u0660-\u0669][^<]*)(<\/m:t>)/g, (m, a, t, c) => (!/[\u0621-\u064AA-Za-z]/.test(t) && /[+−\-×÷·=<>≤≥≠,،()\[\]]/.test(t) ? `${a}\u202D${t}\u202C${c}` : m));
  }

  return `<w:p><w:pPr>`
    + `${keepNext ? '<w:keepNext/>' : ''}${keepLines ? '<w:keepLines/>' : ''}${pageBreakBefore ? '<w:pageBreakBefore/>' : ''}`
    + `${pBdr}${shdXml}${bidiXml}${spacingXml}${indXml}<w:jc w:val="${jc}"/>`
    + `</w:pPr>${innerRuns}</w:p>`;
}

export function docxWritingLines(count = 3, { rtl = true, color = '94A3B8', spacingBefore = 200, spacingAfter = 80, indentStart = 200, val = 'dotted', font = 'Arial', csFont = font, size = 21, keepLinesTogether = true } = {}) {
  const n = Math.max(1, Math.min(20, Math.round(Number(count) || 3)));
  return rep(n, (_, i) => docxParagraph('', { rtl, size, font, csFont, spacingBefore, spacingAfter, indentStart, keepNext: keepLinesTogether && i < n - 1, borderBottom: { color, sz: 6, val, between: true }, rich: false })).join('');
}

const SIDES4 = ['top', 'left', 'bottom', 'right'];
const boxMar = (tag, v, h) => `<w:${tag}>${SIDES4.map((s, i) => `<w:${s} w:w="${i % 2 ? h : v}" w:type="dxa"/>`).join('')}</w:${tag}>`;
const tblBordersXml = (oSz, iSz, oCol, iCol = oCol, on = true) => `<w:tblBorders>${[...SIDES4, 'insideH', 'insideV'].map((s, k) => (on ? `<w:${s} w:val="single" w:sz="${k < 4 ? oSz : iSz}" w:space="0" w:color="${k < 4 ? oCol : iCol}"/>` : `<w:${s} w:val="nil"/>`)).join('')}</w:tblBorders>`;
const tblWrap = (tblW, rtl, oSz, iSz, oCol, iCol, on, pv, ph, widths, inner) => `<w:tbl><w:tblPr>${rtl ? '<w:bidiVisual/>' : ''}<w:tblW w:w="${tblW}" w:type="dxa"/><w:jc w:val="center"/>${tblBordersXml(oSz, iSz, oCol, iCol, on)}<w:tblLayout w:type="fixed"/>${boxMar('tblCellMar', pv, ph)}</w:tblPr><w:tblGrid>${widths.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${inner}</w:tbl>`;
const shdTag = (fill, fb = 'F8FAFC') => (fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${safeColor(fill, fb)}"/>` : '');
const fitAspectMm = (pw, ph, maxW, maxH, minW = 8, minH = 8) => {
  if (!(pw > 0 && ph > 0)) return { widthMm: maxW, heightMm: maxH };
  const r = pw / ph;
  let w = maxW, h = w / r;
  if (h > maxH) { h = maxH; w = h * r; }
  return { widthMm: Math.max(minW, Math.round(w * 10) / 10), heightMm: Math.max(minH, Math.round(h * 10) / 10) };
};

const sum = a => a.reduce((x, y) => x + y, 0);
function computeColumnWidths(hdrs, bodyRows, colCount, tblW, explicitWeights) {
  if (Array.isArray(explicitWeights) && explicitWeights.length === colCount) {
    const clean = explicitWeights.map(w => Math.max(0.2, Number(w) || 1)), s = sum(clean);
    const widths = clean.map(w => Math.max(480, Math.floor((w / s) * tblW)));
    widths[colCount - 1] += tblW - sum(widths);
    return widths;
  }
  if (colCount <= 1) return [tblW];
  const cellLen = v => (v == null ? 0 : typeof v === 'object' ? (v.xml ? 18 : String(v.text ?? '').length) : String(v).length);
  const sample = bodyRows.slice(0, 25), scores = rep(colCount, (_, c) => {
    const lens = sample.map(r => cellLen(Array.isArray(r) ? r[c] : '')), maxB = Math.max(0, ...lens), avgB = lens.length ? sum(lens) / lens.length : 0;
    return Math.max(5, Math.min(48, Math.max(cellLen(hdrs[c]) * 0.75, Math.min(maxB, avgB * 1.45 + 3))));
  });
  const s = sum(scores), minCol = Math.min(Math.floor(tblW / (colCount * 1.6)), 820);
  const widths = scores.map(v => Math.max(minCol, Math.floor((v / s) * tblW))), tot = sum(widths);
  if (tot !== tblW) {
    const sc = tblW / tot;
    for (let i = 0; i < colCount; i++) widths[i] = Math.floor(widths[i] * sc);
    widths[colCount - 1] += tblW - sum(widths);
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
  const hdrs = Array.isArray(headers) ? headers : [], bodyRows = Array.isArray(rows) ? rows : [];
  lim(bodyRows.length > 500, 'rows', 'صفوف الجدول', '500 صف');
  const colCount = Math.max(1, hdrs.length, Array.isArray(colWidths) ? colWidths.length : 0, ...bodyRows.map(r => (Array.isArray(r) ? r.length : 0)));
  lim(colCount > 20, 'cols', 'أعمدة الجدول', '20 عمودًا');
  lim(colCount * (bodyRows.length + (hdrs.length ? 1 : 0)) > 5000, 'cells', 'خلايا الجدول', '5000 خلية');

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
    const obj = v && typeof v === 'object' ? v : null, span = obj?.span > 1 ? obj.span : 1;
    if (obj?.xml) return { html: tc(obj.xml, colIdx, obj.fill || rowFill, obj.vAlign || 'center', span), span };
    const text = v == null ? '' : String(obj ? (obj.text ?? '') : v);
    const cellRtl = typeof obj?.rtl === 'boolean' ? obj.rtl : (rtl && !isMostlyLatin(text));
    const cellAlign = obj?.align || (Array.isArray(colAligns) && colAligns[colIdx]) || (isHeader ? defaultAlign : (!cellRtl ? 'left' : defaultAlign));
    const pXml = docxParagraph(text, {
      bold: isHeader || isTotal || !!obj?.bold, size: isHeader ? headerFontSize : safeInt(obj?.size, fontSize, 12, 72),
      color: isHeader ? safeColor(headerColor, 'FFFFFF') : safeColor(obj?.color, cellColor), keepNext: keepNext || !!obj?.keepNext,
      spacingBefore: 20, spacingAfter: 20, align: cellAlign, rtl: cellRtl, forceLtr: !cellRtl, font, csFont, rich: !isHeader, richMode: obj?.richMode || richMode,
    });
    return { html: tc(pXml, colIdx, obj?.fill || rowFill, isHeader ? 'center' : (text.length > 60 ? 'top' : 'center'), span), span };
  };

  const buildRow = (arr, isHeader, isTotal, rowFill, keepNext, trPrExtra = '') => {
    const cells = [];
    for (let i = 0; i < colCount;) { const c = renderCell(arr[i], { isHeader, isTotal, colIdx: i, rowFill, keepNext }); cells.push(c.html); i += c.span; }
    return `<w:tr><w:trPr><w:cantSplit/>${trPrExtra}</w:trPr>${cells.join('')}</w:tr>`;
  };
  const headerRow = hdrs.length ? buildRow(hdrs, true, false, headerFill, keepTogether && bodyRows.length > 0, repeatHeader ? '<w:tblHeader/>' : '') : '';
  const trH = minRowHeight > 0 ? `<w:trHeight w:val="${safeInt(minRowHeight, 400, 100, 4000)}" w:hRule="atLeast"/>` : '';
  const body = bodyRows.map((row, rIdx) => {
    const isTotal = highlightLastRow && rIdx === bodyRows.length - 1;
    const rowFill = isTotal ? totalFill : (zebra && borders && hdrs.length && rIdx % 2 === 1 ? zebraFill : '');
    const rowKeepNext = (keepTogether && rIdx < bodyRows.length - 1) || (keepWithNext && rIdx === bodyRows.length - 1);
    return buildRow(Array.isArray(row) ? row : [], false, isTotal, rowFill, rowKeepNext, trH);
  }).join('');

  return tblWrap(tblW, rtl, safeInt(outerBorderSz, 4, 2, 24), safeInt(insideBorderSz, 4, 2, 24), safeColor(borderColor, 'CBD5E1'), safeColor(insideColor, 'E2E8F0'), borders, safeInt(cellPadV, 72, 0, 400), safeInt(cellPadH, 110, 0, 400), widths, headerRow + (body || (headerRow ? '' : `<w:tr>${tc(docxParagraph('', { font, csFont }), 0, '')}</w:tr>`)));
}

const fldI = (r, s) => `<w:r>${r}<w:instrText xml:space="preserve">${s}</w:instrText></w:r>`;
const fldWrap = (r, body, val = '') => `<w:r>${r}<w:fldChar w:fldCharType="begin"/></w:r>${body}<w:r>${r}<w:fldChar w:fldCharType="separate"/></w:r><w:r>${r}${val ? `<w:t>${xmlEsc(val)}</w:t>` : '<w:t/>'}</w:r><w:r>${r}<w:fldChar w:fldCharType="end"/></w:r>`;
function fieldRpr(o) {
  const f = safeFont(o.font, 'Arial');
  return rPrXml({ bold: !!o.bold, size: o.size, color: o.color, font: f, csFont: safeFont(o.csFont, f), rtl: o.rtl !== false, forceLtr: o.rtl === false });
}
const fieldRuns = (instr, ph, o) => { const r = fieldRpr(o); return fldWrap(r, fldI(r, ` ${instr} `), ph); };
const ifContRuns = (totalFld, text, o) => { const r = fieldRpr(o); return fldWrap(r, fldI(r, ' IF ') + fieldRuns('PAGE', '1', o) + fldI(r, ' &lt; ') + fieldRuns(totalFld, '1', o) + fldI(r, ` &quot;${xmlEsc(text)}&quot; &quot;&quot; `)); };

const isBoolOn = v => v === true || v === '1' || v === 1 || v === 'true';
const TURN_MAP = { ar_arrow: 'يتبع ←', ar_flip: 'اقلب الصفحة ←', en_turnover: 'Turn over →', none: '' };
export function normalizeTurnOverStyle(v) {
  if (v === false) return 'none';
  const s = String(v ?? '').trim().toLowerCase();
  return s === 'auto' || Object.hasOwn(TURN_MAP, s) ? s
    : /^(off|false|بدون)$/.test(s) ? 'none'
      : s === 'flip' || s.includes('اقلب') ? 'ar_flip'
        : s === 'arrow' || s.includes('يتبع') ? 'ar_arrow'
          : s === 'en' || /turn\s*over/.test(s) ? 'en_turnover' : 'auto';
}
export function resolveTurnOverMarker(style, isLtr) {
  const raw = normalizeTurnOverStyle(style), st = raw === 'auto' ? (isLtr ? 'en_turnover' : 'ar_arrow') : raw;
  return { style: st, text: TURN_MAP[st], isLtr: st === 'none' ? Boolean(isLtr) : st === 'en_turnover' };
}

const hdrWrap = inner => `${XML_DECL}<w:hdr ${W_NS}>${inner}</w:hdr>`;
function footerXml(note, { saudi = false, detailed = false, detailMeta = null, isLtr = false, perFormSections = false, font = 'Arial', csFont = font, isKey = false, turnOverStyle = 'auto', inkSaver = false } = {}) {
  const enF = saudi && isLtr && !detailed, ink = inkSaver ? '000000' : '', ro = { size: detailed ? 20 : 17, bold: detailed, color: ink || (detailed ? '364647' : '334155'), font, csFont, ...dir(!enF) }, totalFld = perFormSections ? 'SECTIONPAGES' : 'NUMPAGES';
  const normTurn = normalizeTurnOverStyle(turnOverStyle), tm = normTurn !== 'none' && (saudi || normTurn !== 'auto') ? resolveTurnOverMarker(normTurn, isLtr) : { text: '', isLtr };
  const contXml = tm.text ? ifContRuns(totalFld, `  ·  ${tm.text}`, { ...ro, bold: 1, ...dir(!tm.isLtr) }) : '';
  if (detailed && detailMeta) {
    const pre = [detailMeta.grade, detailMeta.form].filter(Boolean).join('   /   ');
    const p = `<w:p><w:pPr><w:bidi/><w:spacing w:before="0" w:after="0" w:line="280" w:lineRule="exact"/><w:jc w:val="center"/></w:pPr>`
      + (pre ? runXml(`/   ${pre}   /   `, ro) : '') + runXml('الصفحة ', ro) + fieldRuns('PAGE', '1', ro) + runXml(' من ', ro) + fieldRuns(totalFld, '1', ro) + contXml + '</w:p>';
    return `${XML_DECL}<w:ftr ${W_NS}>${p}</w:ftr>`;
  }
  const p = `<w:p><w:pPr>${enF ? '<w:bidi w:val="0"/>' : '<w:bidi/>'}<w:spacing w:before="20" w:after="0"/><w:jc w:val="center"/></w:pPr>`
    + runXml(enF ? 'Page ' : (saudi ? 'الصفحة ' : 'صفحة '), ro) + fieldRuns('PAGE', '1', ro) + runXml(enF ? ' of ' : ' من ', ro) + fieldRuns(totalFld, '1', ro) + contXml + '</w:p>';
  const nOpts = { size: saudi ? 15 : 16, color: ink || (saudi ? (isKey ? 'DC2626' : '64748B') : '475569'), font, csFont, spacingBefore: saudi ? 16 : 0, spacingAfter: 0, align: 'center', enableOmml: false };
  const noteP = Array.isArray(note) ? docxParagraph('', { ...nOpts, runs: note }) : (note ? docxParagraph(note, { ...nOpts, bold: saudi && isKey }) : '');
  return `${XML_DECL}<w:ftr ${W_NS}>${saudi ? `${p}${noteP}` : `${noteP}${p}`}</w:ftr>`;
}

export function buildDocxPackage(bodyXml, opts = {}) {
  const {
    title = 'مستند وِساع', subject = '', creator = 'منصة وِساع', orientation = 'portrait',
    margins = 1020, headerDist = 520, footerDist = 520, borderSpace = 24, differentFirstPage = false,
    headerText = title, footerNote = '', headerFooter = true, pageNumbers = true, pageBorder = false,
    font = 'Arial', csFont = 'Arial', createdAt = '', issuedAt = '', vAlign = '', media = null, rtlSection = true, isLtr = false,
    perFormSections = false, firstHeaderBadge = '', headerKeyBadge = '', isKey = false, turnOverStyle = 'auto', inkSaver = false,
    detailed = false, detailMeta = null, suppressContHeader = false,
  } = opts;
  const landscape = orientation === 'landscape';
  const [mTop, mLeft, mBottom, mRight] = SIDES4.map(k => safeInt(margins && typeof margins === 'object' ? margins[k] : margins, 1020, 0, 4000));
  const hDist = safeInt(headerDist, 520, 0, 2000), fDist = safeInt(footerDist, 520, 0, 2000), bSpace = safeInt(borderSpace, 24, 0, 31);
  const f = safeFont(font, 'Arial'), cf = safeFont(csFont, 'Arial'), ef = xmlEsc(f), ecf = xmlEsc(cf);
  const withHF = headerFooter !== false, diffFirst = withHF && !!differentFirstPage, mediaItems = Array.isArray(media?.items) ? media.items : [];
  const pgSz = landscape ? `<w:pgSz w:w="${A4_LONG}" w:h="${A4_SHORT}" w:orient="landscape"/>` : `<w:pgSz w:w="${A4_SHORT}" w:h="${A4_LONG}"/>`;
  const pbObj = pageBorder && typeof pageBorder === 'object' ? pageBorder : null;
  const borderColor = safeColor(pbObj ? pbObj.color : (typeof pageBorder === 'string' ? pageBorder : ''), '1D4ED8');
  const bVal = pbObj?.val === 'single' ? 'single' : 'double', bSz = safeInt(pbObj?.sz, 12, 2, 24);
  const pgBorders = pageBorder ? `<w:pgBorders w:offsetFrom="page">${SIDES4.map(s => `<w:${s} w:val="${bVal}" w:sz="${bSz}" w:space="${bSpace}" w:color="${borderColor}"/>`).join('')}</w:pgBorders>` : '';
  const hfSlots = withHF ? ['header', 'footer'].flatMap(k => (diffFirst ? [['1', 'default'], ['2', 'first']] : [['1', 'default']]).map(([n, tp]) => [k[0].toUpperCase() + k.slice(1), k, n, tp])) : [];
  const sectPr = `<w:sectPr>${hfSlots.map(([K, k, n, tp]) => `<w:${k}Reference w:type="${tp}" r:id="rId${K}${n}"/>`).join('')}${pgSz}`
    + `<w:pgMar w:top="${mTop}" w:right="${mRight}" w:bottom="${mBottom}" w:left="${mLeft}" w:header="${hDist}" w:footer="${fDist}" w:gutter="0"/>${pgBorders}`
    + `${perFormSections ? '<w:pgNumType w:start="1"/>' : ''}<w:cols w:space="708"/>${['center', 'top', 'bottom', 'both'].includes(vAlign) ? `<w:vAlign w:val="${vAlign}"/>` : ''}${diffFirst ? '<w:titlePg/>' : ''}${rtlSection ? '<w:bidi/>' : ''}</w:sectPr>`;
  const finalBodyXml = perFormSections ? String(bodyXml || '').replace(/<!--WISAA_FORM_SECTPR-->/g, `<w:p><w:pPr>${sectPr}</w:pPr></w:p>`) : bodyXml;
  const documentXml = `${XML_DECL}<w:document ${W_NS} xmlns:wp="${NS_WP}" xmlns:a="${NS_A}" xmlns:pic="${NS_PIC}"><w:body>${finalBodyXml}${sectPr}</w:body></w:document>`;

  const O_DOC = 'application/vnd.openxmlformats-officedocument.', O_PKG = 'application/vnd.openxmlformats-package.', WML_CT = `${O_DOC}wordprocessingml.`;
  const overrides = [
    ['/word/document.xml', `${WML_CT}document.main+xml`], ['/word/styles.xml', `${WML_CT}styles+xml`], ['/word/settings.xml', `${WML_CT}settings+xml`],
    ...hfSlots.map(([, k, n]) => [`/word/${k}${n}.xml`, `${WML_CT}${k}+xml`]),
    ['/docProps/core.xml', `${O_PKG}core-properties+xml`], ['/docProps/app.xml', `${O_DOC}extended-properties+xml`],
  ];
  const contentTypesXml = `${XML_DECL}<Types xmlns="${OXML}package/2006/content-types">`
    + `<Default Extension="rels" ContentType="${O_PKG}relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>`
    + ['png', 'jpeg', 'svg'].map(e => (mediaItems.some(it => it.ext === e) ? `<Default Extension="${e}" ContentType="image/${e === 'svg' ? 'svg+xml' : e}"/>` : '')).join('')
    + overrides.map(([p, t]) => `<Override PartName="${p}" ContentType="${t}"/>`).join('') + '</Types>';

  const REL_O = `${NS_R}/`, rel = (id, type, target) => `<Relationship Id="${id}" Type="${type}" Target="${target}"/>`;
  const relsXml = `${XML_DECL}<Relationships xmlns="${NS_PKG_REL}">${rel('rId1', `${REL_O}officeDocument`, 'word/document.xml')}${rel('rId2', `${NS_PKG_REL}/metadata/core-properties`, 'docProps/core.xml')}${rel('rId3', `${REL_O}extended-properties`, 'docProps/app.xml')}</Relationships>`;
  const wordRelsXml = `${XML_DECL}<Relationships xmlns="${NS_PKG_REL}">${rel('rIdStyles', `${REL_O}styles`, 'styles.xml')}${rel('rIdSettings', `${REL_O}settings`, 'settings.xml')}${hfSlots.map(([K, k, n]) => rel(`rId${K}${n}`, `${REL_O}${k}`, `${k}${n}.xml`)).join('')}${mediaItems.map(it => rel(it.rId, `${REL_O}image`, it.partName.replace(/^word\//, ''))).join('')}</Relationships>`;

  const bidi = rtlSection ? '<w:bidi/>' : '', st = (tp, id, nm, body, def = '') => `<w:style w:type="${tp}"${def} w:styleId="${id}"><w:name w:val="${nm}"/>${body}</w:style>`, hid = pri => `<w:uiPriority w:val="${pri}"/><w:semiHidden/><w:unhideWhenUsed/>`;
  const styDoc = `${XML_DECL}<w:styles xmlns:w="${NS_W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${ef}" w:eastAsia="${ef}" w:hAnsi="${ef}" w:cs="${ecf}"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US" w:eastAsia="en-US"${rtlSection ? ' w:bidi="ar-SA"' : ''}/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="100" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
    + st('paragraph', 'Normal', 'Normal', `<w:qFormat/><w:pPr>${bidi}<w:jc w:val="start"/></w:pPr>${rtlSection ? '<w:rPr><w:rtl/></w:rPr>' : ''}`, ' w:default="1"')
    + st('character', 'DefaultParagraphFont', 'Default Paragraph Font', hid(1), ' w:default="1"')
    + st('table', 'TableNormal', 'Normal Table', `${hid(99)}<w:tblPr>${rtlSection ? '<w:bidiVisual/>' : ''}<w:tblInd w:w="0" w:type="dxa"/>${boxMar('tblCellMar', 72, 110)}</w:tblPr>`, ' w:default="1"')
    + st('numbering', 'NoList', 'No List', hid(99), ' w:default="1"')
    + ['Header', 'Footer'].map(k => st('paragraph', k, k.toLowerCase(), `<w:basedOn w:val="Normal"/><w:pPr>${bidi}<w:jc w:val="center"/></w:pPr>`)).join('') + '</w:styles>';
  const created = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(String(createdAt || '')) ? String(createdAt) : (/^\d{4}-\d{2}-\d{2}$/.test(String(issuedAt || '')) ? `${issuedAt}T00:00:00Z` : '2026-01-01T00:00:00Z');
  const coreDoc = `${XML_DECL}<cp:coreProperties xmlns:cp="${OXML}package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xmlEsc(title)}</dc:title>${subject ? `<dc:subject>${xmlEsc(subject)}</dc:subject>` : ''}<dc:creator>${xmlEsc(creator)}</dc:creator><cp:lastModifiedBy>${xmlEsc(creator)}</cp:lastModifiedBy><dc:language>${rtlSection ? 'ar-SA' : 'en-US'}</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${created}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${created}</dcterms:modified></cp:coreProperties>`;
  const appDoc = `${XML_DECL}<Properties xmlns="${OD}extended-properties" xmlns:vt="${OD}docPropsVTypes"><Application>Wisaa Platform</Application><DocSecurity>0</DocSecurity><Company>Wisaa</Company><AppVersion>16.0000</AppVersion></Properties>`;
  const setDoc = `${XML_DECL}<w:settings xmlns:w="${NS_W}"><w:zoom w:percent="100"/><w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/><w:updateFields w:val="true"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat><w:themeFontLang w:val="en-US"${rtlSection ? ' w:bidi="ar-SA"' : ''}/></w:settings>`;

  const entries = [
    ['[Content_Types].xml', contentTypesXml], ['_rels/.rels', relsXml], ['docProps/core.xml', coreDoc], ['docProps/app.xml', appDoc],
    ['word/_rels/document.xml.rels', wordRelsXml], ['word/document.xml', documentXml], ['word/styles.xml', styDoc], ['word/settings.xml', setDoc],
  ];
  if (withHF) {
    const ink = inkSaver ? '000000' : '', bd = inkSaver ? '333333' : '', hBase = { font: f, csFont: cf, align: 'center', ...dir(rtlSection), enableOmml: false };
    const emptyHdr = '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr></w:p>';
    const h1O = { ...hBase, size: 17, color: ink || '334155', spacingAfter: 40, borderBottom: { color: bd || 'CBD5E1', sz: 4, val: 'single' } };
    const h1 = hdrWrap(suppressContHeader ? emptyHdr : (headerKeyBadge ? docxParagraph('', { ...h1O, runs: [{ text: headerText }, { text: '  ·  ', color: bd || '94A3B8' }, { text: headerKeyBadge, bold: 1, color: ink || 'DC2626' }] }) : docxParagraph(headerText, h1O)));
    const h2 = hdrWrap(firstHeaderBadge && !suppressContHeader ? docxParagraph(firstHeaderBadge, { ...hBase, bold: 1, size: 16, color: ink || 'DC2626', spacingAfter: 0 }) : emptyHdr);
    const ftrXml = pageNumbers ? footerXml(footerNote, { saudi: diffFirst, detailed, detailMeta, isLtr, perFormSections, font: f, csFont: cf, isKey, turnOverStyle, inkSaver }) : `${XML_DECL}<w:ftr xmlns:w="${NS_W}" xmlns:r="${NS_R}">${docxParagraph(footerNote, { size: 16, color: ink || '475569', font: f, csFont: cf, spacingAfter: 0, align: 'center', enableOmml: false })}</w:ftr>`;
    entries.push(['word/header1.xml', h1], ['word/footer1.xml', ftrXml]);
    if (diffFirst) entries.push(['word/header2.xml', h2], ['word/footer2.xml', ftrXml]);
  }
  return buildZipStored([...entries.map(([name, content]) => ({ name, content })), ...mediaItems.map(it => ({ name: it.partName, content: it.content }))]);
}

const mkP = base => (t, sz, col, sb, sa, ex) => docxParagraph(t, { ...base, ...(sz ? { size: sz } : {}), ...(col ? { color: col } : {}), ...(sb != null ? { spacingBefore: sb } : {}), ...(sa != null ? { spacingAfter: sa } : {}), ...ex });
const mkT = base => (h, r, cw, pv, ph, ex) => docxTable(h, r, { ...base, ...(cw ? { colWidths: cw } : {}), ...(pv != null ? { cellPadV: pv } : {}), ...(ph != null ? { cellPadH: ph } : {}), ...ex });

/**
 * Converts a `pages` array into body XML, one page per item (page break before every page except the first).
 * Supported block types: 'p' | 'table' | 'spacer' | 'writingLines' | 'qr' | 'svg' | 'png' | 'xml'
 */
export function pagesToBodyXml(pages, { tableWidth, media = null } = {}) {
  const out = [], bp = mkP({});
  (Array.isArray(pages) ? pages : []).forEach((page, pi) => {
    const blocks = Array.isArray(page?.blocks) ? page.blocks : (Array.isArray(page?.paragraphs) ? page.paragraphs.map(p => ({ type: 'p', ...p })) : []);
    let first = true;
    const needBreak = pi > 0;
    for (const blk of blocks) {
      if (!blk || typeof blk !== 'object') continue;
      const pb = first && needBreak, addBrk = () => { if (pb) out.push(bp('', 2, 0, 0, 0, { pageBreakBefore: 1, rich: false })); };
      const addMedia = (drw, capSz = 18, capOpts = {}) => {
        out.push(bp('', 0, 0, 60, 40, { rawRunXml: drw, align: blk.align || 'center', pageBreakBefore: pb }));
        if (blk.caption) out.push(bp(blk.caption, capSz, '475569', 0, 100, { align: blk.align || 'center', ...capOpts }));
      };
      if (blk.type === 'table') { addBrk(); out.push(docxTable(blk.headers || [], blk.rows || [], { width: tableWidth, ...blk })); }
      else if (blk.type === 'spacer') out.push(bp('', safeInt(blk.size, 12, 2, 400), 0, 0, 0, { pageBreakBefore: pb, rich: false }));
      else if (blk.type === 'writingLines') { addBrk(); out.push(docxWritingLines(blk.count || 3, blk)); }
      else if (blk.type === 'qr' && media && blk.url) addMedia(media.addQr(blk.url, { sizeMm: blk.sizeMm || 24, alt: blk.alt || 'رمز QR' }), 17, { rtl: !isMostlyLatin(blk.caption), enableOmml: false });
      else if ((blk.type === 'svg' && blk.svg || blk.type === 'png' && blk.bytes) && media) {
        const mO = { widthMm: blk.widthMm || 88, heightMm: blk.heightMm || 52, alt: blk.alt || (blk.type === 'svg' ? 'شكل توضيحي' : 'صورة') };
        addMedia(blk.type === 'svg' ? media.addSvg(blk.svg, mO) : media.addPng(blk.bytes, mO));
      }
      else if (blk.type === 'xml' && blk.xml) { addBrk(); out.push(String(blk.xml)); }
      else out.push(docxParagraph(blk.text, { ...blk, pageBreakBefore: pb || !!blk.pageBreakBefore }));
      first = false;
    }
    if (first) out.push(bp('', 0, 0, 0, 120, { pageBreakBefore: needBreak, rich: false }));
  });
  if (out.length && out[out.length - 1].startsWith('<w:tbl>')) out.push(bp('', 2, 0, 0, 0, { rich: false }));
  return out.join('');
}

function qrCardTable(mediaReg, usable, url, label, sizeMm = 24, sub = '', env = null) {
  const drw = mediaReg.addQr(url, { sizeMm, alt: env ? label : 'رمز QR للتحقق' });
  const P = env ? env.P : mkP({}), c = env ? env.ink : '0A1628', uc = env?.inkSaver ? c : '1D4ED8';
  return docxTable([], [[
    { fill: env ? env.bg('F8FAFC') : '', xml: P(label, 20, c, 0, sub ? 16 : 40, { bold: 1 }) + (sub ? P(sub, 18, c, 0, 12) : '') + P(url, sub ? 16 : 18, uc, 0, sub ? 6 : 0, { ...dir(false), align: 'left', enableOmml: false }) },
    { fill: env ? 'FFFFFF' : '', xml: P('', 0, 0, 0, sub ? 4 : 0, { rawRunXml: drw, align: 'center' }), vAlign: 'center' },
  ]], { width: usable, borders: true, borderColor: env ? c : 'CBD5E1', insideColor: env ? env.bdrIn : 'E2E8F0', outerBorderSz: env ? 8 : 4, colWidths: [4.2, 1.3], repeatHeader: false, zebra: false, cellPadV: env ? 36 : 80, cellPadH: env ? 64 : 100, ...(env ? { rtl: !env.isLtr, font: env.font, csFont: env.csFont, keepTogether: 1 } : {}) });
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
  const landscape = orientation === 'landscape', usable = (landscape ? A4_LONG : A4_SHORT) - 2 * 1020, mediaReg = media || createDocxMediaRegistry(), bodyParts = [], bp = mkP({});

  if (Array.isArray(pages) && pages.length) {
    lim(pages.length > 500, 'pages', 'الصفحات', '500 صفحة');
    bodyParts.push(pagesToBodyXml(pages, { tableWidth: usable, media: mediaReg }));
  } else {
    lim(Array.isArray(sections) && sections.length > 100, 'sections', 'الأقسام', '100 قسم');
    lim(Array.isArray(tables) && tables.length > 20, 'tables', 'الجداول', '20 جدولًا');

    if (brandLogoSvg) {
      const tXml = bp(title, 32, '0A1628', 0, 40, { bold: 1, keepNext: 1 }) + (subtitle ? bp(subtitle, 22, '475569', 0, 0) : '');
      bodyParts.push(logoHdrBlock({ media: mediaReg, usable, font: 'Arial', csFont: 'Arial', pal: { main: '1D4ED8' } }, brandLogoSvg, 'wisaa-mono-logo', tXml, 80, 36, 10.9, 'left', [4.2, 1.3], 40));
    } else {
      bodyParts.push(bp(title, 34, '0A1628', 0, 80, { bold: 1, keepNext: 1 }));
      if (subtitle) bodyParts.push(bp(subtitle, 23, '475569', 0, 140));
    }

    if (showProvenance !== false) {
      bodyParts.push(
        docxTable(['هوية المستند', 'أصل القالب', 'حالة المحتوى', 'حالة الاعتماد', 'الإصدار والتاريخ'], [[documentIdentity, templateOrigin, contentStatus, approvalStatus, { text: `${docVersion} — ${issuedAt}`, rtl: false, align: 'center' }]], { width: usable, colWidths: [2.3, 1.6, 1.4, 1.7, 1.8], zebra: false }),
        bp('تنبيه: اختيار هوية المدرسة أو القالب لا يغيّر علامة المنصة ولا يعني اعتمادًا رسميًا تلقائيًا للمحتوى.', 17, '475569', 0, 140),
      );
    }

    let paragraphBudget = 0;
    const chkPara = () => lim(++paragraphBudget > 2500, 'paragraphs', 'الفقرات', '2500 فقرة');
    for (const sec of Array.isArray(sections) ? sections : []) {
      if (!sec || typeof sec !== 'object') continue;
      let pendingBreak = !!sec.pageBreakBefore;
      const take = () => { const v = pendingBreak; pendingBreak = false; return v; };
      if (sec.heading) { chkPara(); bodyParts.push(bp(sec.heading, 26, '1D4ED8', 120, 80, { bold: 1, keepNext: 1, pageBreakBefore: take() })); }
      if (sec.body) {
        for (const line of String(sec.body).split(/\r?\n/)) {
          if (!line.trim()) continue;
          chkPara();
          const lineRtl = typeof sec.rtl === 'boolean' ? sec.rtl : !isMostlyLatin(line);
          if (/\.{18,}/.test(line)) {
            const prefix = line.replace(/\.{18,}.*$/, '').trim();
            if (prefix) bodyParts.push(bp(prefix, 21, '334155', 70, 20, { bold: 1, keepNext: 1, pageBreakBefore: take(), rtl: lineRtl }));
            bodyParts.push(docxWritingLines(1, { rtl: lineRtl, spacingBefore: prefix ? 120 : 180, spacingAfter: 70 }));
          } else bodyParts.push(bp(line, 22, 0, 0, 70, { pageBreakBefore: take(), rtl: lineRtl }));
        }
      }
      if (sec.svg) bodyParts.push(bp('', 0, 0, 60, 60, { rawRunXml: mediaReg.addSvg(sec.svg, { widthMm: sec.widthMm || 88, heightMm: sec.heightMm || 52, alt: sec.alt || 'شكل توضيحي' }), align: 'center', pageBreakBefore: take() }));
      if (sec.qrUrl) bodyParts.push(qrCardTable(mediaReg, usable, sec.qrUrl, sec.qrLabel || 'امسح رمز الاستجابة السريعة (QR) للوصول إلى رابط الشاهد الرقمي:', sec.qrSizeMm || 24));
      if (sec.sourceRef) bodyParts.push(bp(`المصدر / لقطة البيانات: ${sec.sourceRef}`, 17, '475569', 0, 110, { pageBreakBefore: take(), enableOmml: false }));
      if (pendingBreak) bodyParts.push(bp('', 0, 0, 0, 120, { pageBreakBefore: 1, rich: false }));
    }

    for (const tbl of Array.isArray(tables) ? tables : []) {
      if (!tbl || typeof tbl !== 'object') continue;
      let pendingBreak = !!tbl.pageBreakBefore;
      if (tbl.caption) { bodyParts.push(bp(tbl.caption, 24, '0A1628', 100, 60, { bold: 1, keepNext: 1, pageBreakBefore: pendingBreak })); pendingBreak = false; }
      if (Array.isArray(tbl.headers) && Array.isArray(tbl.rows)) {
        if (pendingBreak) bodyParts.push(bp('', 2, 0, 0, 0, { pageBreakBefore: 1, rich: false }));
        bodyParts.push(docxTable(tbl.headers, tbl.rows, { width: usable, colWidths: tbl.colWidths, colAligns: tbl.colAligns, highlightLastRow: !!tbl.highlightLastRow, fontSize: tbl.fontSize || 20, headerFontSize: tbl.headerFontSize || 21, rtl: tbl.rtl !== false }), bp('', 10, 0, 0, 80, { rich: false }));
      }
    }

    if (qrUrl) bodyParts.push(qrCardTable(mediaReg, usable, qrUrl, qrCaption || 'رمز الاستجابة السريعة (QR) للتحقق من المستند:'), bp('', 6, 0, 0, 40, { rich: false }));
  }

  const tStr = String(title ?? '');
  return buildDocxPackage(bodyParts.join(''), {
    title: tStr, subject: String(subtitle ?? ''), orientation: landscape ? 'landscape' : 'portrait', headerText: tStr,
    footerNote: footerNote ? String(footerNote) : `${documentIdentity} — ${docVersion}`, headerFooter: headerFooter !== false,
    pageBorder, issuedAt, createdAt, media: mediaReg,
  });
}

const AR_D = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
// Arabic-variable algebraic equations/inequalities (e.g. `3س - 5 = 10`, `2س + 4 ≤ 12`) stay unified in RTL text
const AR_VAR_EQ_RE = /(?<![A-Za-z0-9\u0600-\u06FF])(?:[0-9\u0660-\u0669]+\s*)?[سصعنهكمأبجد]\s*(?:[=+−\-×÷·≤≥≠<>]\s*(?:[±−\-]?\s*[0-9\u0660-\u0669]+(?:\.[0-9\u0660-\u0669]+)?\s*[سصعنهكمأبجد]?|[سصعنهكمأبجد])\s*)+/g;
const SIGNED_NUM_RE = /^[±−-]\s*[0-9\u0660-\u0669]+(?:[.\u066B][0-9\u0660-\u0669]+)?$/;
const PLAIN_NUM_RE = /^[0-9\u0660-\u0669]+(?:[.\u066B][0-9\u0660-\u0669]+)?$/;
const inlineOmmlNum = (txt, size = 20, color = '0F172A') => `<w:r><w:t/></w:r><m:oMath><m:r><m:rPr><m:nor/></m:rPr>${rPrXml({ font: 'Cambria Math', size, color, rtl: false, forceLtr: true })}<m:t>${xmlEsc(/[\u0660-\u0669]/.test(txt) ? `\u202D${txt}\u202C` : txt)}</m:t></m:r></m:oMath>`;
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
const S = s => new Set(s.split(' '));
const OPT_TYPES = S('mcq multi_select missing_letter harakat_practice');
const MATCH_TYPES = S('matching word_image_match image_labeling classification match');
const ORDER_TYPES = S('word_order sentence_order image_sequence order');
const LONG_TYPES = S('essay guided_writing rewrite');
const LETTER_GROUPS = ['أاإآa', 'بb', 'جc', 'دd', 'هe', 'وf'];
const EN_MAP = {
  'أ': 'A', 'ب': 'B', 'ج': 'C', 'د': 'D', 'الفصل الدراسي الأول': 'First Term', 'الفصل الدراسي الثاني': 'Second Term',
  'الدور الأول': 'First Session', 'الدور الثاني': 'Second Session', 'البديل': 'Makeup', 'الأولى': '1st', 'الثانية': '2nd', 'الثالثة': '3rd',
  'اللغة الإنجليزية': 'English Language', 'كفايات الإنجليزية (STEP)': 'English (STEP)', 'الإنجليزية': 'English', 'اختبار كفايات STEP': 'STEP Proficiency',
};
const LOGO_DATA_URL_RE = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=\r\n]+)$/;
const SAUDI_DISC = 'أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي';
const SAUDI_KEY_DISC = `مفتاح إجابة سري للمعلم فقط — ${SAUDI_DISC}`;
const clipOpt = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const toAsciiDigits = s => String(s ?? '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

export function parseLogoDataUrl(raw, { maxW = 24, maxH = 16 } = {}) {
  const s = typeof raw === 'string' ? raw.trim() : '', m = s.length >= 32 && s.length <= 220000 && LOGO_DATA_URL_RE.exec(s);
  if (!m) return null;
  let bin; try { bin = atob(m[2].replace(/\s+/g, '')); } catch { return null; }
  const ext = m[1] === 'jpeg' ? 'jpeg' : 'png', len = bin.length;
  if (len < 16 || len > 165000) return null;
  const b = Uint8Array.from(bin, ch => ch.charCodeAt(0)), u16 = i => (b[i] << 8) | b[i + 1], u32 = i => ((u16(i) << 16) | u16(i + 2)) >>> 0;
  let pw = 0, ph = 0;
  if (ext === 'png') {
    if (len < 24 || u32(0) !== 0x89504e47 || u32(4) !== 0x0d0a1a0a) return null;
    pw = u32(16); ph = u32(20);
  } else {
    if (u16(0) !== 0xffd8 || b[2] !== 255) return null;
    for (let i = 2; i + 9 < len && b[i] === 255;) {
      const mk = b[i + 1], sl = u16(i + 2);
      if (mk === 217 || mk === 218 || sl < 2) break;
      if (mk >= 192 && mk <= 207 && mk !== 196 && mk !== 200 && mk !== 204) { ph = u16(i + 5); pw = u16(i + 7); break; }
      i += 2 + sl;
    }
  }
  return { ext, bytes: b, ...fitAspectMm(pw, ph, maxW, maxH, 8, 8) };
}

const normGen = (v, mVal, fVal) => { const s = clipOpt(v, 16).toLowerCase(); return s === 'boys' || s === 'male' ? mVal : s === 'girls' || s === 'female' ? fVal : 'neutral'; };
const isInPlaceOpt = o => (o?.inPlaceKey != null && o.inPlaceKey !== '' ? isBoolOn(o.inPlaceKey) : clipOpt(o?.keyStyle, 16).toLowerCase() === 'inplace');

/** Shared Saudi/Print option normalizer for catalog-api, feature-create, and feature-blueprint. */
export function normalizeSaudiPrintOpts(raw = {}, def = {}) {
  const o = raw || {}, c = (k, n = 60) => clipOpt(o[k], n), d = (k, fb, n = 60) => (o[k] !== undefined ? c(k, n) : fb);
  const tplRaw = clipOpt(o.tpl ?? o.template, 20), hdrRaw = clipOpt(o.hdr ?? o.header, 20), alias = tplRaw === 'saudi';
  const tpl = !alias && (tplRaw === 'worksheet' || tplRaw === 'booklet') ? tplRaw : 'exam';
  const hdr = (alias || hdrRaw === 'saudi') ? 'saudi' : hdrRaw === 'full' ? 'full' : hdrRaw === 'simple' ? 'simple' : (def.defaultHdr || 'saudi');
  const isSaudi = hdr === 'saudi', b = (v, fb) => (v == null || v === '' ? fb : isBoolOn(v)), ministry = isSaudi ? b(o.ministry, false) : false;
  const rawLogo = typeof o.logoDataUrl === 'string' ? o.logoDataUrl.trim() : '';
  const logoDataUrl = isSaudi && rawLogo.length >= 32 && rawLogo.length <= 220000 && LOGO_DATA_URL_RE.test(rawLogo) ? rawLogo : '';
  const mirror = (o.clicheTemplate ?? o.mirror) === 'detailed' ? 'detailed' : 'compact', inkSaver = b(o.inkSaver, false);
  const examYear = clipOpt(o.examYear, 24) || d('year', isSaudi ? '١٤٤٨ هـ' : '', 24);
  return {
    hdr, tpl, school: clipOpt(o.schoolName || o.school, 80), teacher: c('teacher'), ministry,
    border: b(o.border, isSaudi), sigTable: b(o.sigTable, isSaudi && tpl === 'exam'), basmala: isSaudi ? b(o.basmala, true) : false,
    mirror, clicheTemplate: mirror, studentGender: normGen(o.studentGender, 'boys', 'girls'), staffGender: normGen(o.staffGender, 'male', 'female'),
    teacherRole: c('teacherRole', 50), principalRole: c('principalRole', 50), inPlaceKey: isInPlaceOpt(o),
    inkSaver, turnOverStyle: normalizeTurnOverStyle(o.turnOverStyle), embeddedOmrStrip: b(o.embeddedOmrStrip, false), includeSpecTable: b(o.includeSpecTable, false),
    audioUrl: c('audioUrl', 512), audioLabel: clipOpt(o.audioLabel || o.audioTitle, 140), audioLang: c('audioLang', 20), audioAuthorized: b(o.audioAuthorized ?? o.audioSheetAuthorized), publicOrigin: c('publicOrigin', 200),
    gov1: isSaudi && ministry ? d('gov1', 'المملكة العربية السعودية') : '', gov2: isSaudi && ministry ? d('gov2', '') : '',
    eduDir: c('eduDir', 80), eduOffice: c('eduOffice', 80), principal: c('principal'),
    term: d('term', def.term ?? (isSaudi ? 'الفصل الدراسي الأول' : ''), 40), year: examYear, examYear,
    round: d('round', isSaudi ? 'الدور الأول' : '', 30), day: c('day', 30), period: d('period', isSaudi && tpl === 'exam' ? 'الأولى' : '', 24),
    duration: d('duration', def.duration || '', 30), date: c('date', 30),
    subject: clipOpt(o.subject || o.subjectAr, 60) || def.subject || '', grade: clipOpt(o.grade || o.gradeAr, 60) || def.grade || '',
    logoDataUrl, font: Object.hasOwn(EXAM_FONT_MAP, o.font) ? o.font : 'default', digits: ['ar', 'en'].includes(o.digits) ? o.digits : 'auto',
    color: inkSaver ? 'bw' : (Object.hasOwn(DOCX_COLORS, o.color) ? o.color : (isSaudi ? 'bw' : 'teal')),
    grades: b(o.grades ?? o.gradeTable, true), explain: b(o.explain ?? o.showExplain, true), student: b(o.student ?? o.studentInfo, true), omr: b(o.omr, false),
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
  const gs = [], tr = v => (v ? String(v).trim() : '');
  (Array.isArray(qs) ? qs : []).forEach((q, idx) => {
    const family = questionFamily(q), sid = tr(q?.sectionId), last = gs[gs.length - 1];
    if (last && (sid ? last.sectionId === sid : (!last.sectionId && last.family === family))) last.items.push({ q, idx });
    else gs.push({ family, sectionId: sid, title: tr(q?.sectionTitle), instructions: tr(q?.sectionInstructions), wordBank: Array.isArray(q?.sectionWordBank) && q.sectionWordBank.length ? q.sectionWordBank : null, items: [{ q, idx }] });
  });
  return gs;
};
const round2 = v => Math.round(Number(v) * 100) / 100;
const itemPts = q => {
  const p = Number(q?.points ?? q?.marks);
  return Number.isFinite(p) && p > 0 ? round2(p) : 0;
};
const allocateSectionMarks = (secs, totalMarks) => {
  const totalQ = sum(secs.map(g => g.items.length)) || 1, tot = round2(Number(totalMarks) || totalQ);
  const exp = secs.map(sec => sec.items.map(({ q }) => itemPts(q))), flat = exp.flat();
  const hasAny = flat.some(p => p > 0), expSum = round2(sum(flat));
  if (hasAny && flat.every(p => p > 0) && Math.abs(expSum - tot) < 0.005) return exp.map(a => round2(sum(a)));
  const unitFill = hasAny ? Math.max(0, tot - expSum) / (flat.filter(p => !(p > 0)).length || 1) : 0;
  const weights = hasAny ? exp.map(a => sum(a.map(p => (p > 0 ? p : unitFill)))) : secs.map(g => g.items.length), wSum = sum(weights) || 1;
  let used = 0;
  return weights.map((w, i) => {
    if (i === weights.length - 1) return Math.max(0, round2(tot - used));
    const raw = (w / wSum) * tot, m = Math.min(!hasAny && Number.isInteger(tot) && tot >= totalQ ? Math.round(raw * 2) / 2 : round2(raw), Math.max(0, round2(tot - used)));
    used = round2(used + m);
    return m;
  });
};
const DEV_TOK_RE = /(?:^|\s*[·|—\-–]\s*)?(?:معرّف النسخة\s*:\s*)?(?:\b(?:(?:cv_asm|rj|asm|ver|op)_[A-Za-z0-9_-]+|ws-[a-z0-9-]+|K0[1-9]|V[678](?:-[A-Za-z0-9]+)?|Ink-?Saver)\b|(?:عينة|نموذج)\s+V[678]\w*|(?:نموذج\s+)?الكليشة السعودية (?:المفصل[ةه]|المختصر[ةه])|(?:وضع|نسخة)?\s*توفير الحبر)/gi;
const stripInternalIds = s => String(s ?? '').replace(DEV_TOK_RE, ' ').replace(/\(\s*[·|—\-–]*\s*\)/g, '').replace(/(?:\s*[·|—\-–]\s*){2,}/g, ' — ').replace(/^[\s·|—\-–]+|[\s·|—\-–]+$/g, '').replace(/\s{2,}/g, ' ').trim();
const isInternalId = id => /^(?:(?:cv_asm|rj|asm|ver|op)_[A-Za-z0-9_-]+|(?:ws|v[678]|k0[1-9])-[a-z0-9-]+|k0[1-9])$/i.test(String(id || '').trim());
const stripConflictingYear = (s, ey) => {
  const y0 = (toAsciiDigits(ey).match(/14[45]\d/) || [])[0];
  return !y0 ? s : String(s ?? '').replace(/(?:\s*\(\s*(?:(?:طبعة|منهج|Edition)\s*)?|\s*[,،·—-]\s*)([1١][4٤][3-5٣-٥][\d٠-٩])\s*(?:هـ|H)?\s*\)?/gi, (m, y) => (toAsciiDigits(y) === y0 || (!m.includes('(') && !/[هH]/i.test(m)) ? m : '')).replace(/\s{2,}/g, ' ').trim();
};
const pairTagObj = (id, lbl) => {
  const cleanId = id && !isInternalId(id) ? String(id) : '';
  return { id: cleanId, lbl: String(lbl || 'أ') };
};
const pairTagRuns = (tag, { size = 15, color = '475569', bold = true, font = 'Arial', csFont = font } = {}) => {
  if (!tag || (!tag.id && !tag.lbl)) return [];
  const lblAr = hasArTxt(tag.lbl), b = { bold, size, color, font, csFont, ...dir(lblAr) };
  return tag.id
    ? [{ ...b, text: `\u200E${tag.id}\u200E`, font: 'Calibri', csFont: 'Calibri', ...dir(false) }, { ...b, text: ` (${tag.lbl})` }]
    : [{ ...b, text: lblAr ? `النموذج (${tag.lbl})` : `Form (${tag.lbl})` }];
};
const optText = o => (o && typeof o === 'object' ? String(o.text ?? '') : String(o ?? ''));
const optId = (o, i) => (o && typeof o === 'object' && o.id ? String(o.id) : `opt_${i + 1}`);
const spP = (before = 0, after = 35, keepNext = false, fontOpts = null) => docxParagraph('', { size: 2, spacingBefore: before, spacingAfter: after, lineSpacing: 20, lineRule: 'exact', keepNext, rich: false, ...(fontOpts ? { font: fontOpts.font, csFont: fontOpts.csFont } : {}) });

const optsOf = q => (Array.isArray(q?.options) ? q.options : (Array.isArray(q?.o) ? q.o : []));
const numKeyIdx = q => (Number.isInteger(q?.key) ? q.key : (Number.isInteger(q?.correctIndex) ? q.correctIndex : -1));

function matchOptionIndices(rawOpts, q) {
  const numIdx = numKeyIdx(q), ak = q?.answerKey;
  if (numIdx >= 0 && (!rawOpts.length || numIdx < rawOpts.length)) return [numIdx];
  if (!rawOpts.length || ak == null || ak === '') return [];
  const hits = [];
  for (const k of (Array.isArray(ak) ? ak : [ak])) {
    const ks = String(k).trim(), m = /^opt_([1-9]\d?)$/i.exec(ks), c = ks.replace(/^[\(\[]+|[\)\]\.\-:\s]+$/g, '').toLowerCase();
    let hit = rawOpts.findIndex((o, i) => optId(o, i) === ks || optText(o).trim() === ks);
    if (hit < 0 && m && +m[1] <= rawOpts.length) hit = +m[1] - 1;
    if (hit < 0) { const li = c === 'هـ' ? 4 : (c.length === 1 ? LETTER_GROUPS.findIndex(g => g.includes(c)) : -1); if (li >= 0 && li < rawOpts.length) hit = li; }
    if (hit >= 0 && !hits.includes(hit)) hits.push(hit);
  }
  return hits;
}

function formatRubricText(rubric, qLtr, D) {
  if (!Array.isArray(rubric) || !rubric.length) return '';
  return rubric.map(r => {
    if (typeof r === 'string') return D(r.trim());
    const name = r && typeof r === 'object' ? String(r.criterion ?? r.name ?? r.title ?? r.descriptor ?? '').trim() : '';
    if (!name) return '';
    const pts = Number(r.max ?? r.points ?? r.score), pTag = Number.isFinite(pts) && pts > 0 ? ` (${qLtr ? round2(pts) : D(String(round2(pts)))})` : '';
    return `${D(name)}${pTag}${r.descriptor && r.descriptor !== name ? `: ${D(String(r.descriptor).trim())}` : ''}`;
  }).filter(Boolean).join(' · ');
}

function resolveKeyEntry(q, letters, isLtr, D) {
  if (q.type === 'reading_comprehension' && Array.isArray(q.subQuestions) && q.subQuestions.length) {
    return { code: isLtr ? 'Comp' : 'فهم', text: q.subQuestions.map((sq, si) => { const sub = resolveKeyEntry(sq, letters, isLtr, D); return `${isLtr ? String.fromCharCode(97 + si) : (letters[si] || si + 1)}) ${sub.text && sub.text !== '—' ? sub.text : sub.code}`; }).join(' · ') };
  }
  const rawOpts = optsOf(q), opts = rawOpts.map(optText), fam = questionFamily(q), ak = q.answerKey, qLtr = isLtr || isMostlyLatin(q.q || q.stem || '');
  if (fam === 'tf') {
    const s = String(ak ?? '').trim().toLowerCase(), ni = numKeyIdx(q);
    if (ak === true || ni === 0 || /^(?:true|1|t|صواب|صح|✓)$/.test(s) || (rawOpts[0] && optId(rawOpts[0], 0) === String(ak))) return { code: isLtr ? 'T' : '✓', text: isLtr ? 'True' : 'صواب' };
    if (ak === false || ni === 1 || /^(?:false|0|f|خطأ|✗)$/.test(s) || (rawOpts[1] && optId(rawOpts[1], 1) === String(ak))) return { code: isLtr ? 'F' : '✗', text: isLtr ? 'False' : 'خطأ' };
  }
  const hits = matchOptionIndices(rawOpts, q);
  if (hits.length) return { code: hits.map(i => letters[i] || String(i + 1)).join(isLtr ? ',' : '،'), text: hits.map(i => D(opts[i] || '')).join(isLtr ? ', ' : '، ') };
  if (ak && typeof ak === 'object' && !Array.isArray(ak)) return { code: isLtr ? 'Match' : 'مزاوجة', text: Object.keys(ak).map(k => `${D(k)} ← ${D(ak[k])}`).join('، ') };
  if (Array.isArray(ak) && ak.length) return { code: isLtr ? 'Order' : 'ترتيب', text: ak.map(v => D(v)).join(' ← ') };
  const rubLtr = qLtr || (Array.isArray(q.rubric) && q.rubric.some(r => isMostlyLatin(typeof r === 'string' ? r : (r?.criterion ?? r?.name ?? r?.title ?? '')))), rubStr = formatRubricText(q.rubric, rubLtr, D), rubC = rubLtr ? 'Rubric' : 'مقالي';
  if (ak != null && String(ak).trim() !== '') {
    let ans = D(String(ak).trim());
    const extra = Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers.map(a => String(a ?? '').trim()).filter(a => a && a !== String(ak).trim()) : [];
    if (extra.length) ans += ` (${qLtr ? 'Also' : 'أو'}: ${extra.map(D).join(qLtr ? ', ' : '، ')})`;
    return { code: rubStr ? rubC : (isLtr ? 'Ans' : 'إجابة'), text: rubStr ? `${ans} — ${rubStr}` : ans };
  }
  if (rubStr) return { code: rubC, text: rubStr };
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

const AUDIO_BAD_RE = /(?:^|\.)(?:localhost|local|internal|test|invalid|example)$/i;
const PRIV4_RE = /^(?:0|10|127|169\.254|192\.168|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./;
const AUDIO_DENY_RE = /(?:^|[?&#/])(?:(?:tran)?script|(?:audio_|tts_?)text|(?:answer|with|teacher|model)_?(?:key|answer)|key_?only|correct_?(?:opt|ind)|solution|rubric|email|phone|passw|secret|token|csrf|session)/i;
const BLOOM_KEYS = ['remember', 'understand', 'apply', 'analyze'];
const BLOOM_RAW = [
  /^(?:remember|recall|knowledge|(?:ال)?(?:تذكّ?ر|معرفة|حفظ))$/,
  /^(?:understand|comprehen|explain|(?:ال)?(?:فهم|استيعاب))/,
  /^(?:appl(?:y|ication)|use|solve|calculate|(?:ال)?تطبيق)/,
  /^(?:analy|evaluat|creat|synth|hots|higher|(?:ال)?(?:تحليل|تقويم|تركيب|استدلال)|عليا)/,
];

export function resolveSafePublicAudioUrl(rawUrl, orig = '') {
  let s = String(rawUrl ?? '').trim();
  if (!s || s.length > 512 || s.startsWith('//')) return '';
  if (s[0] === '/') { if (!/^https:\/\//i.test(orig)) return ''; try { s = new URL(s, orig).href; } catch { return ''; } }
  let u; try { u = new URL(s); } catch { return ''; }
  const host = u.hostname.toLowerCase().replace(/\.+$/, ''), h = host.replace(/^\[|\]$/g, '');
  if (!host || host.includes('..') || u.protocol !== 'https:' || u.username || u.password || AUDIO_BAD_RE.test(host) || h.includes(':') || !host.includes('.') || PRIV4_RE.test(h)) return '';
  let dec = s; try { dec = decodeURIComponent(s); } catch {}
  return AUDIO_DENY_RE.test(`${s}\n${dec}`) || /@/.test(u.search + u.hash) ? '' : u.href;
}
export const isSafePublicAudioUrl = (rawUrl, orig = '') => Boolean(resolveSafePublicAudioUrl(rawUrl, orig));

const normClipLang = v => (/^ar(?:\b|[-_])|arabic|عرب/i.test(String(v || '').trim()) ? 'ar' : /^en(?:\b|[-_])|english|انجل|إنجل/i.test(String(v || '').trim()) ? 'en' : '');
const knownClipLang = u => (/(?:exam-listen-09-water|init-(?:rm|wc)-)/i.test(u) ? 'ar' : /(?:step-listen-|exam-listen-en-)/i.test(u) ? 'en' : '');

export function collectAuthorizedAudioClips(qs, opts = {}, isKey = false, isLtr = false) {
  if (opts?.audioAuthorized === false) return [];
  const orig = String(opts?.publicOrigin || '').trim(), examLang = isLtr ? 'en' : 'ar', auth = isBoolOn(opts?.audioAuthorized);
  const clips = [], seen = new Set(), optLang = normClipLang(opts?.audioLang || opts?.audio?.lang);
  let origHost = '';
  if (/^https:\/\//i.test(orig)) { try { origHost = new URL(orig).origin; } catch {} }
  for (const src of [opts, ...(Array.isArray(qs) ? qs : [])]) {
    if (!src || typeof src !== 'object') continue;
    const a = src.audio, u = src.audioAuthorized !== false && a?.authorized !== false && (src.audioUrl || a?.url);
    if (!u || (!isKey && !(src === opts ? auth : (auth || isBoolOn(src.audioAuthorized) || isBoolOn(a?.authorized))))) continue;
    const safe = resolveSafePublicAudioUrl(u, orig);
    if (!safe || seen.has(safe) || (origHost && new URL(safe).origin !== origHost)) continue;
    const el = normClipLang(src.audioLang || a?.lang || (src === opts ? '' : optLang)), kl = knownClipLang(safe), cl = el || kl;
    if (!cl || cl !== examLang || (kl && el && kl !== el)) continue;
    seen.add(safe);
    clips.push({ url: safe, lang: cl, label: stripInternalIds(clipOpt(src.audioLabel || src.audioTitle || a?.label || a?.title, 120)) });
    if (clips.length >= 3) break;
  }
  return clips;
}

function audioQrXml(env, qs, opts, isKey) {
  const clips = collectAuthorizedAudioClips(qs, opts, isKey, env.isLtr);
  if (!clips.length) return '';
  const ttl = env.isLtr ? 'Scan to Listen' : 'امسح للاستماع';
  return clips.map((c, i) => qrCardTable(env.media, env.usable, c.url, ttl, 22, c.label || (env.isLtr ? `Audio (${env.num(i + 1)})` : `المقطع الصوتي (${env.num(i + 1)})`), env) + spP(0, 34, false, env)).join('');
}

function normalizeBloomLevel(q) {
  const raw = String(q?.bloom || q?.bloomLevel || q?.cognitiveLevel || q?.cognitive_level || q?.cognitive || q?.dok || '').trim().toLowerCase();
  if (raw) { const i = BLOOM_RAW.findIndex((r, idx) => raw === `${idx + 1}` || raw === `dok${idx + 1}` || r.test(raw)); if (i >= 0) return BLOOM_KEYS[i]; }
  const t = String(q?.type || '').toLowerCase(), f = questionFamily(q), st = String(q?.stem || q?.q || ''), d = String(q?.difficulty || '').toLowerCase();
  return LONG_TYPES.has(t) || t === 'classification' || f === 'reading' || d === 'hard' || /قارن|استنتج|حلّ?ل|برهن|علّ?ل|ناقش|قيّ?م|أثبت|analy|compare|evaluat|justify|infer/i.test(st) ? 'analyze'
    : t === 'numeric' || t === 'short_answer' || f === 'order' || /احسب|أوجد|حلّ|حل المعادلة|طبّ?ق|ناتج|مساحة|حجم|وزن|calc|solve|compute|apply|find the value/i.test(st) ? 'apply'
      : f === 'tf' || f === 'fill' || f === 'match' || d === 'medium' || /فسّ?ر|لماذا|اشرح|ما المقصود|يُ?عبّ?ر|explain|describe|why|interpret|meaning/i.test(st) ? 'understand' : 'remember';
}

const pct10 = vals => {
  const tot = sum(vals);
  if (!(tot > 0)) return vals.map(() => 0);
  const raw = vals.map(v => (v / tot) * 1000), fl = raw.map(Math.floor);
  let rem = 1000 - sum(fl);
  raw.map((v, i) => [v - fl[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (rem-- > 0) fl[i]++; });
  return fl.map(x => x / 10);
};
const zSpec = () => ({ remember: 0, understand: 0, apply: 0, analyze: 0, count: 0, weightPct: 0, points: 0 });

export function computeSpecTable(questions, totalMarks = 0, isLtr = false) {
  const qs = Array.isArray(questions) ? questions : [], totals = zSpec(), map = new Map();
  if (qs.length) {
    const base = qs.map(q => itemPts(q) || 1), bSum = round2(sum(base)) || 1, target = Number(totalMarks) > 0 ? round2(totalMarks) : bSum;
    const pts = Math.abs(target - bSum) < 0.01 ? base : base.map(p => round2((p / bSum) * target)), drift = round2(target - sum(pts));
    if (Math.abs(drift) >= 0.005) pts[pts.length - 1] = round2(Math.max(0, pts[pts.length - 1] + drift));
    qs.forEach((q, idx) => {
      const topic = stripInternalIds(String(q?.lessonAr || q?.lessonTitle || q?.lesson || q?.unitAr || q?.unitTitle || q?.topic || q?.unit || q?.skillLabel || q?.skill || q?.skillId || q?.s || q?.sectionTitle || '').trim()) || (isLtr ? 'General' : 'عام');
      const r = map.get(topic) || (map.set(topic, { topic, ...zSpec() }), map.get(topic)), l = normalizeBloomLevel(q), p = pts[idx] || 0;
      r[l]++; r.count++; r.points = round2(r.points + p); totals[l]++; totals.count++; totals.points = round2(totals.points + p);
    });
  }
  const rows = [...map.values()], wp = pct10(rows.map(r => r.points || r.count)), bp = pct10(BLOOM_KEYS.map(k => totals[k]));
  rows.forEach((r, i) => { r.weightPct = wp[i]; });
  totals.weightPct = rows.length ? 100 : 0;
  return { rows, totals, bloomPct: Object.fromEntries(BLOOM_KEYS.map((k, i) => [k, bp[i]])) };
}

function buildSpecTableDocx(env, questions, { pageBreakBefore = false, keepWithNext = false } = {}) {
  const { isLtr, num, fmtMark, D, pal, inkSaver, ink, ic, hdrFill, bdr, isSaudi, P, T } = env, spec = computeSpecTable(questions, env.totalMarks, isLtr);
  if (!spec.rows.length) return '';
  const pct = v => `${fmtMark(v)}${isLtr ? '%' : '٪'}`, flat = inkSaver || isSaudi, bHdr = isLtr ? ['Remember', 'Understand', 'Apply', 'Analyze'] : ['تذكر', 'فهم', 'تطبيق', 'تحليل'];
  const mkR = (lbl, r) => [lbl, ...BLOOM_KEYS.map(k => num(r[k])), num(r.count), pct(r.weightPct), fmtMark(r.points)];
  const rows = [...spec.rows.map(r => mkR(D(r.topic), r)), mkR(isLtr ? 'Total' : 'المجموع', spec.totals)];
  return P(isLtr ? 'Table of Specifications — Teacher Copy' : 'جدول المواصفات الوزاري — للمعلم فقط', 20, ink, pageBreakBefore ? 0 : 70, 32, { bold: 1, align: 'center', shading: flat ? hdrFill : pal.tint, borderBox: { color: ink, sz: 6 }, keepNext: 1, pageBreakBefore })
    + T([isLtr ? 'Lesson / Unit' : 'الدرس / الوحدة', ...bHdr, ...(isLtr ? ['Items', 'Weight %', 'Marks'] : ['الفقرات', 'الوزن ٪', 'الدرجة'])], rows, [32, 8, 8, 8, 8, 9, 10, 9], 30, 42, { repeatHeader: true, headerFill: flat ? hdrFill : pal.main, headerColor: flat ? ink : 'FFFFFF', cellColor: ink, borderColor: ink, insideColor: bdr, totalFill: flat ? hdrFill : 'EFF6FF', colAligns: ['start', ...new Array(7).fill('center')], fontSize: 18, headerFontSize: 18, zebra: !inkSaver, highlightLastRow: 1, keepTogether: rows.length <= 12, keepWithNext: true })
    + P(`${isLtr ? 'Bloom: ' : 'توزيع بلوم: '}${bHdr.map((l, i) => `${l} ${pct(spec.bloomPct[BLOOM_KEYS[i]])}`).join(' · ')}`, 17, ic('334155'), 24, keepWithNext ? 24 : 44, { bold: 1, align: 'center', keepNext: keepWithNext });
}

function buildOmrSectionDocx(env, form, inPlaceKey) {
  const { isLtr, letters, num, fmtMark, D, pal, inkSaver, ink, ic, hdrFill, bdr, kCol, kBg, isSaudi, P, T } = env;
  const omrP = (txt, o) => P(txt, 17, ic('334155'), 18, 20, { align: 'center', keepNext: 1, ...o });
  const omrItems = [], excl = [];
  form.questions.forEach((q, idx) => {
    const rawO = optsOf(q), fam = questionFamily(q), isTf = fam === 'tf', optCnt = isTf ? Math.max(2, rawO.length) : rawO.length;
    if ((fam === 'mcq' || isTf) && optCnt >= 2) omrItems.push([idx + 1, Math.min(6, optCnt), q, rawO, isTf]);
    else excl.push({ qNo: idx + 1, pts: itemPts(q) || 1 });
  });
  const hasTf = omrItems.some(it => it[4]), maxOpts = Math.max(0, ...omrItems.map(it => it[1])), bCnt = Math.min(6, Math.max(4, maxOpts));
  const hBase = [isLtr ? '#' : 'س', ...letters.slice(0, bCnt)], hFill = inkSaver || isSaudi ? hdrFill : pal.tint, fLbl = isLtr ? (EN_MAP[form.label] || form.label) : form.label;
  const tfLbls = isLtr ? ['T', 'F'] : ['ص', 'خ'];
  const mkCells = it => {
    if (!it) return new Array(bCnt + 1).fill('');
    const [qNo, optCnt, q, rawO, isTf] = it;
    const hits = inPlaceKey ? new Set(isTf ? (['T', '✓'].includes(resolveKeyEntry(q, letters, isLtr, D).code) ? [0] : [1]) : matchOptionIndices(rawO, q)) : null;
    return [{ text: num(qNo), bold: 1 }, ...rep(bCnt, (_, k) => {
      if (isTf) return k >= 2 ? { text: '—', color: ic('94A3B8') } : { text: `${hits?.has(k) ? '●' : '◯'} ${tfLbls[k]}`, bold: 1, color: hits?.has(k) ? kCol : ink, ...(hits?.has(k) ? { fill: kBg } : {}) };
      return k >= optCnt ? '' : (hits?.has(k) ? { text: '●', bold: 1, color: kCol, fill: kBg } : '◯');
    })];
  };
  const parts = [spP(40, 0, true, env), T([], [[[isLtr ? 'Embedded Answer Bubble Strip (OMR)' : 'ورقة التظليل المدمجة (OMR)', hFill, 'start'], [`${isLtr ? 'Seat No.: ' : 'رقم الجلوس : '}☐ ☐ ☐ ☐ ☐`, hFill, 'center'], [isLtr ? `(Form ${fLbl})` : `(النموذج ${fLbl})`, 'FFFFFF', 'center']].map(([txt, fill, align]) => ({ fill, xml: P(txt, 18, ink, 0, 0, { bold: 1, align, keepNext: 1 }) }))], [4.2, 3.6, 2.2], 20, 44, { outerBorderSz: 8, borderColor: ink, insideColor: ink, keepTogether: 1, keepWithNext: 1 })];
  if (hasTf) parts.push(omrP(isLtr ? 'True/False (T/F): A = True (✓) · B = False (✗) — Shade one bubble.' : 'دليل الصواب والخطأ (ص/خ): أ = صواب (✓) · ب = خطأ (✗) — ظلل دائرة واحدة.', { bold: 1, color: ink }));
  if (omrItems.length) {
    const n = omrItems.length, groups = bCnt > 4 ? (n > 8 ? 2 : 1) : (n >= 25 ? 4 : n >= 13 ? 3 : n >= 6 ? 2 : 1), perCol = Math.ceil(n / groups), fs = groups >= 3 ? 17 : 18;
    parts.push(T(rep(groups, () => hBase).flat(), rep(perCol, (_, r) => rep(groups, (_, g) => mkCells(omrItems[g * perCol + r])).flat()), null, 14, 16, {
      headerFill: hFill, headerColor: ink, cellColor: ink, borderColor: ink, insideColor: bdr, outerBorderSz: 8,
      align: 'center', fontSize: fs, headerFontSize: fs, zebra: !inkSaver, keepTogether: perCol <= 18, keepWithNext: true,
    }));
  } else parts.push(omrP(isLtr ? 'No OMR items.' : 'لا توجد فقرات للتظليل.'));
  if (excl.length) {
    parts.push(
      omrP(isLtr ? `Manual Grading — Written items (${excl.map(e => num(e.qNo)).join(', ')}):` : `جدول رصد الأسئلة المقالية (تصحيح يدوي: ${excl.map(e => num(e.qNo)).join('، ')}):`, { bold: 1, color: ink }),
      T(isLtr ? ['Item', 'Max', 'Score', 'Marker'] : ['السؤال', 'القصوى', 'الدرجة', 'المصحح'], excl.map(e => [`${isLtr ? 'Q' : 'س'} ${num(e.qNo)}`, fmtMark(e.pts), '', '']), [2.2, 2, 2.4, 3.4], 16, 36, { headerFill: hFill, headerColor: ink, cellColor: ink, borderColor: ink, insideColor: bdr, outerBorderSz: 6, align: 'center', fontSize: 17, headerFontSize: 17, keepTogether: excl.length <= 8, keepWithNext: true }),
    );
  }
  if (maxOpts > 4) parts.push(omrP(isLtr ? `OMR: ${maxOpts} options (${letters[0]}–${letters[maxOpts - 1]}) > 4 bubbles.` : `تنبيه تظليل: ${num(maxOpts)} خيارات (${letters[0]}–${letters[maxOpts - 1]}) تتجاوز ٤ فقاعات.`, { bold: 1, color: ic('B45309') }));
  return parts.join('');
}

function examEnv(opts, forms, metaLine) {
  const isSaudi = opts.hdr === 'saudi', isDetailed = isSaudi && (opts.clicheTemplate === 'detailed' || opts.mirror === 'detailed');
  const hasBorder = opts.border !== undefined ? Boolean(opts.border) : isSaudi;
  const margins = isDetailed ? { top: 660, bottom: 1020, left: 692, right: 692 } : (isSaudi ? { top: 680, bottom: 780, left: 680, right: 680 } : (hasBorder ? 980 : 1020));
  const usable = isDetailed ? 10522 : (isSaudi ? (A4_SHORT - 1360) : (A4_SHORT - 2 * margins));
  const isLtr = typeof opts.isLtr === 'boolean' ? opts.isLtr : isEnglishQuestions(forms[0]?.questions);
  const useEn = opts.digits === 'en' || (isLtr && opts.digits !== 'ar'), num = n => (useEn ? String(n) : AR_D(n));
  const fmtMark = v => { const s = String(round2(v)); return useEn ? s : AR_D(s).replace('.', '٫'); };
  const D = s => localizeDigitsSmart(s, opts.digits), bits = String(metaLine || '').split(/\s*·\s*/).filter(Boolean);
  const inkSaver = isBoolOn(opts.inkSaver), ic = c => (inkSaver ? '000000' : c), bg = c => (inkSaver ? 'FFFFFF' : c);
  const colorKey = inkSaver ? 'bw' : (Object.hasOwn(DOCX_COLORS, opts.color) ? opts.color : (isSaudi ? 'bw' : 'teal'));
  const pal = inkSaver ? { main: '000000', tint: 'F5F5F5', soft: 'FFFFFF', border: '000000' } : accentPalette(colorKey);
  const font = EXAM_FONT_MAP[opts.font] || 'Arial', q0 = forms[0]?.questions || [], allPts = q0.length > 0 && q0.every(q => itemPts(q) > 0);
  const sumPts = allPts ? round2(q0.reduce((s, q) => s + itemPts(q), 0)) : 0;
  const P = mkP({ font, csFont: font, ...dir(!isLtr), enableOmml: false });
  const T = mkT({ width: usable, rtl: !isLtr, font, csFont: font, repeatHeader: false, zebra: false, fontSize: 19, headerFontSize: 19 });
  const examYear = String(opts.examYear || opts.year || (isSaudi ? '١٤٤٨ هـ' : '')).trim();
  return {
    isSaudi, isDetailed, hasBorder, margins, usable, media: createDocxMediaRegistry(),
    isLtr, useEn, letters: optionLettersFor(isLtr), num, fmtMark, D, colorKey, pal, inkSaver, ic, bg,
    ink: ic('161D1E'), hdrFill: inkSaver ? 'F5F5F5' : 'E7EDEF', slateBdr: inkSaver ? '000000' : '3A484C',
    bdr: inkSaver ? '333333' : '94A3B8', bdrIn: inkSaver ? '333333' : 'CBD5E1',
    kCol: ic('B91C1C'), kBg: inkSaver ? 'F5F5F5' : KEY_BG,
    P, T, turnOverStyle: normalizeTurnOverStyle(opts.turnOverStyle), font, csFont: font, examYear,
    totalMarks: Number(opts.total) > 0 ? round2(opts.total) : (sumPts || q0.length || 1),
    saudiGrade: stripInternalIds(String(opts.grade || bits[0] || '').trim()), saudiSubject: stripInternalIds(String(opts.subject || bits[1] || '').trim()),
  };
}

function finishExamDocx(bodyParts, env, { title, subject, headerText, footerNote, isKey, inPlaceKey = false, singleTag, singleName, perFormSections = false, detailForm = '' }) {
  if (!bodyParts.length || bodyParts[bodyParts.length - 1].startsWith('<w:tbl>')) bodyParts.push(spP(0, 0, false, env));
  const cleanTitle = stripConflictingYear(stripInternalIds(title), env.examYear);
  const cleanHeader = stripConflictingYear(stripInternalIds(headerText), env.examYear), cleanFoot = stripInternalIds(footerNote);
  let effFoot = cleanFoot || `${cleanTitle} — منصة وِساع`;
  if (env.isSaudi) {
    let base = cleanFoot.includes('للاستخدام المدرسي الداخلي') ? cleanFoot : (isKey ? SAUDI_KEY_DISC : `${cleanFoot ? `${cleanFoot} · ` : ''}${SAUDI_DISC}`);
    if (singleTag) base = base.replace(/\s*·\s*[A-Za-z0-9_-]+$/, '');
    const fCol = isKey ? env.kCol : env.ic('64748B'), tCol = isKey ? env.kCol : env.ic('475569');
    effFoot = singleTag?.id
      ? [{ text: `${base} · رمز المطابقة: `, bold: isKey, color: fCol, rtl: true }, ...pairTagRuns(singleTag, { size: 15, color: tCol, font: env.font, csFont: env.csFont }), ...(singleName ? [{ text: ` · ${singleName}`, color: env.ic('64748B'), rtl: true }] : [])]
      : (singleName ? `${base} · ${singleName}` : base);
  }
  const bdrD = env.hasBorder ? 560 : 520, detFull = env.isDetailed && (!isKey || inPlaceKey);
  const detGrade = env.saudiGrade ? (hasArTxt(env.saudiGrade) ? (env.saudiGrade.startsWith('الصف') ? env.saudiGrade : `الصف ${env.saudiGrade}`) : env.saudiGrade) : '';
  const detMeta = detFull ? { grade: detGrade, form: detailForm ? `${inPlaceKey ? 'نموذج الإجابة' : 'النموذج'} ${detailForm}` : '' } : null;
  const pageBorder = !env.hasBorder ? false : (detFull ? { color: env.slateBdr, val: 'single', sz: 6 } : (env.inkSaver || (env.isSaudi && env.colorKey === 'bw') ? env.ink : env.pal.border));
  return buildDocxPackage(bodyParts.join(''), {
    title: cleanTitle, subject: stripInternalIds(subject),
    headerText: env.isSaudi ? `${env.isLtr ? 'Continued' : 'تابع اختبار'}: ${cleanHeader}` : cleanHeader, footerNote: effFoot,
    margins: env.margins, headerDist: detFull ? 280 : (env.isSaudi ? 340 : bdrD), footerDist: detFull ? 595 : (env.isSaudi ? 380 : bdrD),
    pageBorder, borderSpace: detFull ? 23 : (env.isSaudi ? 10 : 20), differentFirstPage: env.isSaudi, headerFooter: true, media: env.media,
    rtlSection: !(env.isSaudi && env.isLtr), isLtr: env.isLtr, font: env.font, csFont: env.csFont, perFormSections,
    firstHeaderBadge: env.isSaudi && (inPlaceKey || isKey) ? (env.isLtr ? 'Answer Key — Teacher Copy' : 'للمعلّم فقط — نموذج الإجابة') : '',
    headerKeyBadge: env.isSaudi && isKey ? (env.isLtr ? 'Answer Key — Teacher Copy' : 'للمعلّم فقط') : '', isKey,
    turnOverStyle: env.turnOverStyle, inkSaver: env.inkSaver, detailed: detFull, detailMeta: detMeta, suppressContHeader: detFull,
  });
}

function buildCompositeTable(rowsSpec, width, rtl, borderColor) {
  const tblW = safeInt(width, A4_SHORT - 1960, 500, 30000), rk = v => Math.round(v * 10), ptsSet = new Set([0, 1000]);
  for (const r of rowsSpec) { let a = 0; for (const c of r.c) ptsSet.add(a += rk(c.w)); }
  const pts = [...ptsSet].sort((a, b) => a - b), gridCols = [];
  for (let i = 0, used = 0; i < pts.length - 1; i++) { const w = i === pts.length - 2 ? tblW - used : Math.round(((pts[i + 1] - pts[i]) / 1000) * tblW); gridCols.push(w); used += w; }
  const bc = safeColor(borderColor, '111827'), emptyP = '<w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr></w:p>';
  const rowsXml = rowsSpec.map(r => {
    let acc = 0;
    const cellsXml = r.c.map(c => {
      const cw10 = rk(c.w), s = pts.indexOf(acc), e = pts.indexOf(acc += cw10), sp = Math.max(1, e - s), cw = sum(gridCols.slice(s, e));
      const vm = c.m === 1 ? '<w:vMerge w:val="restart"/>' : c.m === 2 ? '<w:vMerge/>' : '';
      const tb = c.t ? `<w:tcBorders><w:top w:val="single" w:sz="${c.t}" w:space="0" w:color="${bc}"/></w:tcBorders>` : '';
      const mar = c.v != null || c.h != null ? boxMar('tcMar', c.v ?? 40, c.h ?? 60) : '';
      return `<w:tc><w:tcPr><w:tcW w:w="${cw}" w:type="dxa"/>${sp > 1 ? `<w:gridSpan w:val="${sp}"/>` : ''}${vm}${tb}${shdTag(c.f, 'FFFFFF')}${mar}<w:vAlign w:val="center"/></w:tcPr>${c.x || emptyP}</w:tc>`;
    }).join('');
    return `<w:tr><w:trPr><w:cantSplit/>${r.h ? `<w:trHeight w:val="${r.h}" w:hRule="atLeast"/>` : ''}</w:trPr>${cellsXml}</w:tr>`;
  }).join('');
  return tblWrap(tblW, rtl, 12, 6, bc, bc, true, 40, 60, gridCols, rowsXml);
}

const hasArTxt = s => /[\u0600-\u06FF]/.test(s) && !isMostlyLatin(s);
const scoreSlashRuns = (mk, isLtr, size = 20, gap = '\u00A0\u00A0\u00A0\u00A0\u00A0') => (isLtr
  ? [{ text: `${gap} / ${mk}`, bold: true, size, color: '111827', ...dir(false) }]
  : [{ text: `\u200F${gap} / \u200F${mk}`, bold: true, size, color: '111827', rtl: true }]);

function saudiRoleLabels(opts, isLtr, isKey) {
  const studG = normGen(opts.studentGender, 'boys', 'girls'), staffG = normGen(opts.staffGender, 'male', 'female');
  const fem = staffG === 'female' ? 'ة' : staffG === 'neutral' ? '/ة' : '';
  const sig = staffG === 'female' ? 'وتوقيعها' : staffG === 'neutral' ? 'والتوقيع' : 'وتوقيعه';
  const studentLbl = isLtr ? 'Student Name: ' : `اسم ${studG === 'boys' ? 'الطالب' : studG === 'girls' ? 'الطالبة' : 'الطالب / الطالبة'} : `;
  const staffCmp = isLtr ? ['Marker', 'Reviewer', 'Auditor'].map(w => `${w} & Signature`) : ['المصحح', 'المراجع', 'المدقق'].map(w => `اسم ${w}${fem} ${sig}`);
  const teacherRole = String(opts.teacherRole || '').trim() || (isLtr ? 'Subject Teacher' : `معلم${fem} المادة`);
  const principalRole = String(opts.principalRole || '').trim() || (isLtr ? (isKey ? 'Reviewer / Principal' : 'School Principal') : `${isKey ? `المراجع${fem} / ` : ''}مدير${fem} المدرسة`);
  return { studG, fem, sig, studentLbl, staffCmp, teacherRole, principalRole };
}

const toArCover = v => {
  const t = String(v || '').trim(), m = /^([456])th Primary$/i.exec(t);
  if (m) return `الصف ${['الرابع', 'الخامس', 'السادس'][+m[1] - 4]} الابتدائي`;
  return Object.entries(EN_MAP).find(([, e]) => e === t || e.replace('Term', 'Semester') === t)?.[0] || t;
};
const dotsN = n => '.'.repeat(n);
const exSpacer = (line, before = 0) => `<w:p><w:pPr><w:spacing w:before="${before}" w:after="0" w:line="${line}" w:lineRule="exact"/><w:jc w:val="center"/></w:pPr></w:p>`;
const PAGE_BREAK_P = '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr><w:r><w:br w:type="page"/></w:r></w:p>';

const dxaTbl = (cols, rowsXml, { rtl = true, bdr = '3A484C', inBdr = bdr, sz = 5, inSz = sz, borders = true, ph = 63 } = {}) =>
  tblWrap(sum(cols), rtl, sz, inSz, bdr, inBdr, borders, 0, ph, cols, rowsXml);
const dxaRow = (cells, h = 0) => `<w:tr><w:trPr><w:cantSplit/>${h > 0 ? `<w:trHeight w:val="${h}" w:hRule="atLeast"/>` : ''}</w:trPr>${cells.join('')}</w:tr>`;
const dxaCell = (w, xml, fill = '', span = 1, ph = null, vMerge = 0) =>
  `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}${vMerge === 1 ? '<w:vMerge w:val="restart"/>' : vMerge === 2 ? '<w:vMerge/>' : ''}${shdTag(fill, 'E7EDEF')}${ph != null ? boxMar('tcMar', 0, ph) : ''}<w:vAlign w:val="center"/></w:tcPr>${xml || exSpacer(20)}</w:tc>`;
const dxaP = (env, t, sz, line, al, ex = {}) => docxParagraph(t, { font: env.font, csFont: env.csFont, size: sz, color: env.ink, bold: 1, spacingBefore: 0, spacingAfter: 0, lineSpacing: line, align: al, enableOmml: false, ...ex });

function saudiHeaderMeta(env, opts, title, maxH = 16) {
  const s = (v, d = '') => (v !== undefined ? String(v).trim() : d), cl = k => stripInternalIds(s(opts[k]));
  const minOn = opts.ministry === true, rawG1 = minOn ? s(opts.gov1, 'المملكة العربية السعودية') : '', rawG2 = minOn ? s(opts.gov2, '') : '';
  const [rawDir, rawOff, rawSch, rawDay, rawDate, rawPer, rawDur] = ['eduDir', 'eduOffice', 'school', 'day', 'date', 'period', 'duration'].map(cl);
  const rawTerm = s(opts.term, 'الفصل الدراسي الأول'), rawRnd = s(opts.round, 'الدور الأول'), rawYr = env.examYear || s(opts.year, '١٤٤٨ هـ');
  const pLogo = opts.logoDataUrl ? parseLogoDataUrl(opts.logoDataUrl, { maxW: 24, maxH }) : null;
  const logoRun = pLogo ? env.media.addImage(pLogo.bytes, { ext: pLogo.ext, widthMm: pLogo.widthMm, heightMm: pLogo.heightMm, name: 'school-logo', alt: 'شعار المدرسة', cacheKey: opts.logoDataUrl }) : '';
  return { rawG1, rawG2, rawDir, rawOff, rawSch, rawDay, rawDate, rawPer, rawDur, rawTerm, rawRnd, rawYr, cleanTtl: stripConflictingYear(stripInternalIds(title), rawYr), logoRun, cl };
}

function buildSaudiDetailedCoverPage(env, { title, inPlaceKey, showFormBadge, formLabel, opts, estPages, name = '', secs = [], secMarks = [], perFormSections = false }) {
  const { isLtr, num, fmtMark, D, saudiSubject, saudiGrade, totalMarks, font, csFont, ink: INK, hdrFill: SHD, slateBdr: BDR, kCol, kBg } = env;
  const { studG, fem, sig: sigW, teacherRole: tRole, principalRole: pRole } = saudiRoleLabels(opts, false, false), m = saudiHeaderMeta(env, opts, title, 15);
  const cP = (t, sz = 22, line = 310, align = 'center', ex = {}) => dxaP(env, t, sz, line, align, { lineRule: 'exact', ...dir(ex.rtl ?? true), ...ex });
  const totalFld = perFormSections ? 'SECTIONPAGES' : 'NUMPAGES', fO = { size: 22, bold: 1, color: INK, font, csFont, rtl: true };
  const subjAr = toArCover(saudiSubject) || dotsN(20), rawGrd = toArCover(saudiGrade);
  const gradeAr = rawGrd ? (hasArTxt(rawGrd) && !rawGrd.startsWith('الصف') ? `الصف ${rawGrd}` : rawGrd) : `الصف ${dotsN(20)}`;
  const yrAr = D(m.rawYr.replace(/العام\s+الدراسي\s*/g, '').replace(/\s*H\b/i, ' هـ').trim());
  const durAr = m.rawDur ? D(m.rawDur).replace(/(\d+)\s*min\b/i, '$1 دقيقة').replace(/(\d+)\s*hr\b/i, '$1 ساعة') : dotsN(20);
  const fDisp = String(formLabel || 'أ').trim(), totAr = D(String(round2(totalMarks))), bO = { bdr: BDR };

  const rXml = [m.rawG1 && cP(D(m.rawG1), 23, 350), m.rawG2 && cP(D(m.rawG2), 23, 350), cP(m.rawDir ? D(m.rawDir) : `إدارة التعليم  ${dotsN(28)}`, 22, 350), m.rawOff && cP(D(m.rawOff), 22, 350), cP(m.rawSch ? `المدرسة: ${D(m.rawSch)}` : `المدرسة  ${dotsN(32)}`, 22, 350)].filter(Boolean).join('');
  const cXml = [opts.basmala !== false && cP('بسم الله الرحمن الرحيم', 20, 320), m.logoRun && cP('', 20, 860, 'center', { rawRunXml: m.logoRun })].filter(Boolean).join('') || cP('', 20);
  const lXml = cP(`المادة  •  ${subjAr}`, 22, 350) + cP(gradeAr, 22, 350) + cP(`زمن الاختبار  •  ${durAr}`, 22, 350) + cP('', 22, 350, 'center', { rawRunXml: runXml('عدد الصفحات  •  ', fO) + fieldRuns(totalFld, num(estPages), fO) });
  const t1 = dxaTbl(isLtr ? [3798, 2041, 4683] : [4683, 2041, 3798], dxaRow(isLtr ? [dxaCell(3798, lXml), dxaCell(2041, cXml), dxaCell(4683, rXml)] : [dxaCell(4683, rXml), dxaCell(2041, cXml), dxaCell(3798, lXml)], 1840), { rtl: !isLtr, bdr: BDR });

  const bCore = `${hasArTxt(m.cleanTtl) ? m.cleanTtl : `الاختبار النهائي لمادة ${subjAr}`}${showFormBadge || fDisp ? `  •  النموذج ${fDisp}` : ''}`;
  const r1Txt = inPlaceKey ? (bCore.startsWith('نموذج إجابة') ? bCore : `نموذج إجابة ${bCore}`) : bCore;
  const r1Xml = inPlaceKey ? cP('', 25, 350, 'center', { runs: [{ text: r1Txt, bold: 1, color: kCol, underline: 'thick', shading: kBg, size: 25, rtl: true }] }) : cP(r1Txt, 25, 350);
  const t2 = dxaTbl([10522], dxaRow([dxaCell(10522, r1Xml, SHD)], 530) + dxaRow([dxaCell(10522, cP([toArCover(m.rawTerm), `العام الدراسي ${yrAr}`, toArCover(m.rawRnd)].filter(Boolean).join('      ـ      ')))], 450), bO);

  const isG = studG === 'girls', isB = studG === 'boys';
  const [gr, i1, i2, i3] = isG ? ['عزيزتي الطالبة،', 'استعيني بالله، ثم أجيبي', 'اكتبي اسمك الرباعي ورقم جلوسك، وتأكدي', 'راجعي'] : [isB ? 'عزيزي الطالب،' : 'عزيزي الطالب / عزيزتي الطالبة،', 'استعن بالله، ثم أجب', `${isB ? 'اكتب اسمك الرباعي ورقم جلوسك' : 'اكتب الاسم الرباعي ورقم الجلوس'}، وتأكد`, 'راجع'];
  const t3 = dxaTbl([10522], dxaRow([dxaCell(10522, cP(gr, 22, 350, 'start') + cP(`${i1} عن جميع الأسئلة في المكان المخصص.`, 22, 350, 'start') + cP('', 22, 350, 'start', { rawRunXml: runXml(`${i2} من اكتمال صفحات الاختبار (`, fO) + fieldRuns(totalFld, num(estPages), fO) + runXml(' صفحات).', fO) }) + cP(`${i3} إجاباتك قبل تسليم الورقة. الدرجة الكلية ${totAr} درجة.`, 22, 350, 'start'), '', 1, 145)], 1730), { bdr: BDR, ph: 145 });

  const t4 = dxaTbl([2250, 1730, 3270, 3272],
    dxaRow([dxaCell(2250, cP(`اسم ${isG ? 'الطالبة' : isB ? 'الطالب' : 'الطالب/ة'} رباعيًا`), SHD), dxaCell(8272, cP(name ? D(name) : '', 22, 310, 'start'), '', 3)], 652)
    + dxaRow([dxaCell(3980, cP(`رقم الجلوس  ${dotsN(16)}`, 21, 310, 'start'), '', 2, 100), dxaCell(3270, cP(gradeAr)), dxaCell(3272, cP(`المادة  ${subjAr}`))], 595)
    + dxaRow([dxaCell(10522, cP(`اليوم  ${m.rawDay ? D(m.rawDay) : dotsN(24)}            التاريخ  ${m.rawDate ? D(m.rawDate) : `${dotsN(8)} / ${dotsN(8)} / ${yrAr}`}`, 21), '', 4)], 595), bO);

  const W5 = [3227, 974, 2667, 1218, 1218, 1218], r5 = (arr, h, f = '', vm = 0) => dxaRow(W5.map((w, i) => dxaCell(w, arr[i] || '', f, 1, i === 2 ? 90 : null, i >= 3 ? vm : 0)), h);
  const secList = secs.length ? secs : [{ family: 'mcq' }], secRowH = secList.length <= 6 ? 830 : Math.max(460, Math.floor(4980 / secList.length));
  const t5 = dxaTbl(W5,
    r5([cP('السؤال', 23), cP('الدرجة', 22, 280) + cP('رقمًا', 22, 280), cP('الدرجة كتابةً', 23), ...['المصحح', 'المراجع', 'المدقق'].map(r => cP(`${r}${fem} ${sigW}`, 21, 280))], 852, SHD)
    + secList.map((sec, si) => {
      const rawNm = String(sec.title || (SEC_META[sec.family] || SEC_META.written)[isLtr ? 1 : 0]).replace(/^(?:[IVX]+\.\s*|\d+[).]\s*)/i, '').trim(), sR = !isMostlyLatin(rawNm);
      return r5([cP(rawNm, 22, 280, 'center', { rtl: sR }) + cP(`( ${fmtMark(secMarks[si] ?? totalMarks)} )`, 22, 280, 'center', { rtl: sR }), '', cP('فقط', 20, 310, 'end')], secRowH, '', si ? 2 : 1);
    }).join('')
    + r5([cP('المجموع', 23), cP('ـــــــ', 21, 250) + cP(fmtMark(totalMarks), 22, 270, 'center', { rtl: !isLtr }), cP('فقط', 20, 310, 'end')], 886, SHD), bO);
  const t6 = dxaTbl([5261, 5261], dxaRow([dxaCell(5261, cP(`${tRole}  :  ${m.cl('teacher') || dotsN(28)}`, 21)), dxaCell(5261, cP(`${pRole}  :  ${m.cl('principal') || dotsN(28)}`, 21))], 610), { borders: false });

  return [t1, 88, t2, 185, t3, 185, t4, 258, t5, 145, t6].map((x, i) => (i % 2 ? exSpacer(x) : x)).join('') + PAGE_BREAK_P;
}

function buildSaudiOfficialBlock(env, { title, isKey, showFormBadge, formLabel, opts, estPages, name = '', secs = [], secMarks = [], showSig = false, perFormSections = false }) {
  const { usable, isLtr, useEn, num, fmtMark, D, saudiSubject, saudiGrade, totalMarks, font, csFont, ink: INK, hdrFill: HDR, kCol, P } = env;
  const rtl = !isLtr, fSz = isLtr ? 18 : 19, roles = saudiRoleLabels(opts, isLtr, isKey), m = saudiHeaderMeta(env, opts, title, 16);
  const p = (t, sz, sb, sa, o) => P(t, sz, INK, sb ?? 0, sa ?? 18, o), pc = (t, sz, sb, sa, o) => p(t, sz, sb, sa, { align: 'center', ...o });
  const cAuto = (t, sz, sb, sa, o) => pc(t, sz, sb, sa, { ...dir(isLtr ? hasArTxt(t) : !isMostlyLatin(t)), ...o });
  const kvLine = (lbl, val, size = fSz, after = 16, boldVal = false) => p('', size, 0, after, { align: 'start', runs: [{ text: lbl, bold: 1 }, { text: String(val || ''), bold: boldVal, ...dir(isLtr ? hasArTxt(String(val || '')) : !isMostlyLatin(String(val || ''))) }] });

  const gov1 = isLtr && m.rawG1 === 'المملكة العربية السعودية' ? 'Kingdom of Saudi Arabia' : D(m.rawG1);
  const gov2 = isLtr && m.rawG2 === 'وزارة التعليم' ? 'Ministry of Education' : D(m.rawG2);
  const [term, rnd, per, subj, grd, fLbl] = [m.rawTerm, m.rawRnd, m.rawPer, saudiSubject, saudiGrade, formLabel].map(v => (isLtr ? (EN_MAP[v] || v) : D(v)));
  const yr = isLtr ? toAsciiDigits(m.rawYr).replace(/العام\s+الدراسي\s*/g, '').replace(/هـ/g, 'H').trim() : D(m.rawYr);
  const dur = isLtr ? toAsciiDigits(m.rawDur).replace(/^\s*(\d+)\s*(?:دقيق\S*|ساع\S*)/, (_, d) => `${d} ${m.rawDur.includes('ساع') ? 'hr' : 'min'}`) : D(m.rawDur);

  const col1Xml = [
    gov1 && cAuto(gov1, 21, 6, 18, { bold: 1 }), gov2 && cAuto(gov2, 21, 0, 18, { bold: 1 }),
    cAuto(m.rawDir ? D(m.rawDir) : (isLtr ? 'Education Directorate: ............' : 'إدارة التعليم بمنطقة ................'), fSz),
    m.rawOff && cAuto(D(m.rawOff), fSz),
    isLtr ? pc('', 18, 0, 6, { ...dir(false), runs: [{ text: 'School: ', bold: 1 }, { text: m.rawSch || dotsN(24), ...dir(hasArTxt(m.rawSch)) }] })
      : pc(`المدرسة: ${m.rawSch ? D(m.rawSch) : dotsN(24)}`, 19, 0, 6),
  ].filter(Boolean).join('');

  const termRnd = term && rnd ? `${term} (${rnd})` : (term || rnd), tAr = isLtr && hasArTxt(m.cleanTtl);
  const col2Xml = [
    !isLtr && opts.basmala !== false && pc('بسم الله الرحمن الرحيم', 20, 6, 16, { bold: 1 }),
    m.logoRun && pc('', 0, 4, 16, { rawRunXml: m.logoRun }),
    pc(isKey ? `${D(m.cleanTtl)} — ${isLtr ? 'Answer Key' : 'نموذج الإجابة'}` : D(m.cleanTtl), 23, 4, 16, { bold: 1, ...dir(isLtr ? tAr : true), enableOmml: true, richMode: 'auto' }),
    isKey && pc(isLtr ? 'Confidential — Teacher Copy' : 'سري للمعلم فقط', 17, 0, 14, { bold: 1, color: kCol }),
    isLtr ? ([termRnd, yr].filter(Boolean).length ? pc([termRnd, yr].filter(Boolean).join(' — '), 18, 0, showFormBadge ? 12 : 6) : '')
      : [termRnd && pc(termRnd, 19, 0, 12), yr && pc(yr.includes('العام') ? yr : `العام الدراسي ${yr}`, 19, 0, showFormBadge ? 12 : 6)].filter(Boolean).join(''),
    showFormBadge && pc(isLtr ? `(Form ${fLbl})` : `(النموذج ${fLbl})`, fSz, 0, 6, { bold: 1 }),
  ].filter(Boolean).join('');

  const yrDigit = toAsciiDigits(m.rawYr).match(/14\d\d/)?.[0] || '1448';
  const dateBlank = isLtr ? `\u00A0\u00A0\u00A0 / \u00A0\u00A0\u00A0 / ${yrDigit} H` : `\u200F\u00A0\u00A0\u00A0\u00A0 / \u00A0\u00A0\u00A0\u00A0 / ${useEn ? `${yrDigit} هـ` : `${AR_D(yrDigit)} هـ`}`;
  const pr = { size: fSz, color: INK, font, csFont, ...dir(rtl) }, dots = dotsN(isLtr ? 12 : 16);
  const col3Xml = [
    ['Subject: ', 'المادة : ', subj || dots], ['Grade: ', 'الصف : ', grd || dots], ['Day: ', 'اليوم : ', m.rawDay ? D(m.rawDay) : dots],
    ['Date: ', 'التاريخ : ', m.rawDate ? (isLtr ? toAsciiDigits(m.rawDate) : D(m.rawDate)) : dateBlank], ...(per ? [['Period: ', 'الفترة : ', per]] : []), ['Time: ', 'الزمن : ', dur || dots],
  ].map(([e, a, v]) => kvLine(isLtr ? e : a, v)).join('')
    + p('', 0, 0, 6, { align: 'start', rawRunXml: runXml(isLtr ? 'Pages: ' : 'عدد الصفحات : ', { ...pr, bold: 1 }) + fieldRuns(perFormSections ? 'SECTIONPAGES' : 'NUMPAGES', num(estPages), pr) });

  const rows = [{ c: [[32, col1Xml, 60], [38, col2Xml, 50], [30, col3Xml, 65]].map(([w, x, h]) => ({ w, x, v: 50, h })) }];
  if (!isKey && (opts.student !== false || name)) {
    const sv = String(name || '').trim();
    rows.push({
      c: [
        [54, kvLine(roles.studentLbl, sv || dotsN(isLtr ? 26 : 30), 18, 10, Boolean(sv)), 65],
        [22, kvLine(isLtr ? 'Class: ' : 'الصف / الفصل : ', dotsN(8), 18, 10), 55],
        [24, kvLine(isLtr ? 'Seat No.: ' : 'رقم الجلوس : ', dotsN(10), 18, 10), 55],
      ].map(([w, x, h]) => ({ w, x, t: 8, v: 38, h })),
    });
  }

  if (!isKey && showSig) {
    const mh = (w, txt, t) => ({ w, f: HDR, v: 34, h: 36, t, x: pc(txt, 17, 4, 4, { bold: 1 }) });
    if (secs.length > 1) {
      const sep = { text: '   |   ', color: '64748B' }, sr = [];
      secs.forEach((_, si) => { if (si) sr.push(sep); sr.push({ text: `${isLtr ? 'Q' : 'س'}${num(si + 1)}: `, bold: 1 }, ...scoreSlashRuns(fmtMark(secMarks[si]), isLtr, 17, '\u00A0\u00A0\u00A0')); });
      sr.push(sep, { text: isLtr ? 'Total: ' : 'المجموع: ', bold: 1 }, ...scoreSlashRuns(fmtMark(totalMarks), isLtr, 17, '\u00A0\u00A0\u00A0'));
      rows.push({ c: [{ w: 100, f: 'FAFAFA', t: 8, v: 24, h: 55, x: pc('', 17, 2, 2, { runs: sr }) }] });
    }
    const t = secs.length > 1 ? 0 : 8;
    rows.push(
      { c: [mh(14, isLtr ? 'Score (Num.)' : 'الدرجة رقمًا', t), mh(18, isLtr ? 'Score (Words)' : 'الدرجة كتابةً', t), ...roles.staffCmp.map((l, k) => mh(k === 2 ? 24 : 22, l, t))] },
      { h: 380, c: [{ w: 14, f: 'FFFFFF', x: pc('', 0, 4, 4, { runs: scoreSlashRuns(fmtMark(totalMarks), isLtr, 19) }), v: 28, h: 30 }, ...[18, 22, 22, 24].map(w => ({ w, f: 'FFFFFF', x: '' }))] },
    );
  }

  return buildCompositeTable(rows, usable, rtl, INK);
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
  const { pal, colorKey, isLtr, num, fmtMark, inkSaver, ink, ic, bg, hdrFill, P, T } = env;
  const [tAr, tEn, iAr, iEn] = SEC_META[family] || SEC_META.written;
  const isClassic = colorKey === 'bw' || inkSaver, barFill = isClassic ? hdrFill : pal.tint, barBorder = isClassic ? ink : pal.border;
  const titleText = isLtr ? `Question ${num(secIdx + 1)}: ${secMeta?.title?.trim() || tEn}` : `السؤال ${SAUDI_ORD[secIdx] || AR_D(secIdx + 1)} : ${secMeta?.title?.trim() || tAr}`;
  const base = formatSaudiMarkLabel(secMark, isLtr, fmtMark), cnt = secItems.length, pts = secItems.map(({ q }) => itemPts(q));
  const u0 = pts.every(x => x > 0) ? (new Set(pts).size === 1 ? pts[0] : 0) : round2(secMark / (cnt || 1));
  const unit = cnt > 1 && u0 > 0 && Math.abs(round2(u0 * cnt) - round2(secMark)) < 0.01 && (pts[0] > 0 || Math.abs(u0 * 2 - Math.round(u0 * 2)) < 0.001) ? u0 : 0;
  const markLabel = unit
    ? (isLtr ? `${cnt} items × ${fmtMark(unit)} = ${base}` : `${cnt === 2 ? 'فقرتان' : (cnt <= 10 ? `${num(cnt)} فقرات` : `${num(cnt)} فقرة`)} × ${fmtMark(unit)} = ${base}`)
    : base;
  const bannerTbl = T([], [
    [{ xml: P(titleText, 21, ink, 14, 14, { bold: 1, keepNext: 1 }), fill: barFill }, { xml: P('', 19, ink, 14, 14, { align: 'center', keepNext: 1, rich: false }), fill: 'FFFFFF' }, { xml: P(markLabel, unit ? 18 : 19, ink, 14, 14, { bold: 1, align: 'center', keepNext: 1, rich: false }), fill: barFill }],
    [{ xml: P(secMeta?.instructions?.trim() || (isLtr ? iEn : iAr), 18, ic('1F2937'), 10, 10, { keepNext: 1 }), fill: 'FFFFFF', span: 3 }],
  ], unit ? [5.6, 0.9, 3.5] : [7.0, 1.3, 1.7], 30, 60, { outerBorderSz: 8, insideBorderSz: 4, borderColor: barBorder, insideColor: barBorder, keepTogether: 1 });
  if (!Array.isArray(secMeta?.wordBank) || !secMeta.wordBank.length) return bannerTbl;
  return bannerTbl + P('', 19, ink, 40, 45, { align: 'center', keepNext: 1, shading: bg('F8FAFC'), borderBox: { color: barBorder, sz: 4 }, runs: [{ text: isLtr ? 'Word Bank: ' : 'بنك الكلمات: ', bold: 1 }, { text: secMeta.wordBank.map(w => String(w || '').trim()).filter(Boolean).join('   ·   ') }] });
}

function buildSaudiClosingBlock(env, { opts, isKey, pairTag, name, compactDetailed = false }) {
  const { pal, colorKey, isLtr, isDetailed, font, csFont, inkSaver, ink, ic, bg, P, T } = env;
  const isClassic = colorKey === 'bw' || inkSaver, roles = saudiRoleLabels(opts, isLtr, isKey);
  const closingAr = `انتهت الأسئلة — مع تمنياتنا ل${normGen(opts.studentGender, 'boys', 'girls') === 'girls' ? 'كنّ' : 'كم'} بالتوفيق والنجاح`;
  if (compactDetailed || (isDetailed && !isKey)) {
    const tVal = stripInternalIds(String(opts.teacher || '').trim()), pVal = stripInternalIds(String(opts.principal || '').trim());
    const cLine = P(isLtr ? 'انتهت الأسئلة، بالتوفيق لك' : closingAr, 20, ink, 110, 32, { bold: 1, align: 'center', rtl: true, keepNext: 1 });
    const tRuns = isLtr
      ? [{ text: 'Teacher: ', bold: 1, ...dir(false) }, { text: tVal || '........................', bold: 1, ...dir(hasArTxt(tVal)) }]
      : [{ text: `${roles.teacherRole}: ${tVal || '....................'}${pVal ? `        |        ${roles.principalRole}: ${pVal}` : ''}`, bold: 1, rtl: true }];
    return cLine + P('', 19, ink, 0, 16, { bold: 1, align: 'center', ...dir(!isLtr), runs: tRuns });
  }
  const parts = isKey ? [] : [P(isLtr ? 'End of Questions — Best Wishes for Your Success' : closingAr, 19, ink, 60, 36, { bold: 1, align: 'center', shading: bg(isClassic ? 'F3F4F6' : pal.soft), borderBox: { color: isClassic ? ink : pal.border, sz: 6 }, keepNext: 1 })];
  const sig = (role, val, sl) => {
    const vr = val ? (isLtr ? hasArTxt(val) : !isMostlyLatin(val)) : !isLtr;
    return {
      xml: P('', 18, ink, 10, 20, { align: 'center', keepNext: 1, runs: [{ text: `${role}: `, bold: 1 }, { text: val || '........................', color: ic('1E293B'), ...dir(vr) }] })
        + P(`${sl}: ........................`, 17, ic('475569'), 0, 4, { align: 'center' }),
    };
  };
  parts.push(T([], [[sig(roles.teacherRole, stripInternalIds(String(opts.teacher || '').trim()), isLtr ? 'Signature' : 'التوقيع'), sig(roles.principalRole, stripInternalIds(String(opts.principal || '').trim()), isLtr ? 'Signature / Stamp' : 'التوقيع / الختم')]], [1, 1], 18, 60, { borders: false, keepTogether: 1 }));
  if ((pairTag && pairTag.id) || name) {
    parts.push(P('', 15, '64748B', 16, 8, { align: 'center', ...dir(true), runs: [...(pairTag && pairTag.id ? [{ text: 'رمز المطابقة: ', rtl: true }, ...pairTagRuns(pairTag, { size: 15, color: '475569', font, csFont })] : []), ...(name ? [{ text: `${pairTag && pairTag.id ? '  ·  ' : ''}${name}`, rtl: true }] : [])] }));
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
    } else if (q.passage) mm += 10 + Math.ceil(String(q.passage).length / 86) * 5.4;
    const opts = optsOf(q), fam = questionFamily(q);
    mm += 9 + Math.floor(String(q.q || q.stem || '').length / 75) * 4.5 + (q.img || q.media?.src ? 46 : 0);
    if (fam === 'mcq' && opts.length) {
      const lay = optionLayoutKind(opts);
      mm += (lay === '4col' ? 11 : lay === '2col' ? 20 : opts.reduce((s, o) => s + 9 + Math.floor(optText(o).length / 75) * 4.5, 2)) + (tpl === 'booklet' ? 26 : tpl === 'worksheet' ? 18 : 0);
    } else mm += fam === 'written' || fam === 'fill' ? (LONG_TYPES.has(String(q.type || '')) ? 42 : fam === 'fill' ? 18 : 34) : 14;
  }
  return Math.max(1, Math.ceil(mm / 250));
}

const ansStrOf = (item, lets, ltr, D) => { const k = resolveKeyEntry(item, lets, ltr, D); return k.text !== '—' ? k.text : k.code; };
const qStemOf = (q, showPts, qLtr, fmtMark, D) => { const b = D(q.q || q.stem || ''), p = showPts ? itemPts(q) : 0; return p > 0 ? `${b} (${formatSaudiMarkLabel(p, qLtr, fmtMark)})` : b; };
const KEY_RED = 'DC2626', KEY_BG = 'FEF08A';

function renderQuestionBlock(q, qi, ctx) {
  const { media, usable, pal, isLtr, isSaudi, isDetailed = false, inkSaver = false, ic = c => c, bg = c => c, kCol = KEY_RED, kBg = KEY_BG, bdr: bdrCol = '94A3B8', bdrIn = 'CBD5E1', letters, num, fmtMark, D, tpl, pageIdx, svgByPath, passageLookup, state, font = 'Arial', csFont = font, inPlaceKey = false, showItemPts = false, isLastItem = false } = ctx;
  const fOpts = { font, csFont }, [qGap, stemGap, stemPad, optPadV, optCellSp] = isDetailed ? [148, 30, 20, 44, 18] : [40, 6, 10, 24, 12], out = [];
  const pushPassage = (txt, pLtr, firstBefore, lastAfter, ex) => {
    const pp = mkP({ font, csFont, ...dir(!pLtr), enableOmml: false }), paras = String(txt || '').trim().split(/\r?\n+/).map(s => s.trim()).filter(Boolean), keepShort = paras.length <= 2 && String(txt || '').length <= 650;
    paras.forEach((pTxt, pi) => out.push(pp(D(pTxt), 20, '1E293B', pi ? 20 : firstBefore, pi === paras.length - 1 ? lastAfter : 40, { keepNext: keepShort || !pi, shading: 'F8FAFC', ...ex })));
  };
  if (q.p && q.p !== state.lastP) {
    const ps = typeof passageLookup === 'function' ? passageLookup(q.p) : null;
    if (ps) {
      const pLtr = isMostlyLatin(ps.text || ps.title || '');
      out.push(docxParagraph(D(ps.title || (pLtr ? 'Reading Passage' : 'نص القراءة')), { font, csFont, ...dir(!pLtr), enableOmml: false, bold: 1, size: 22, color: pal.main, keepNext: 1, spacingBefore: 80, spacingAfter: 40, shading: 'F1F5F9', borderBottom: { color: pal.border, sz: 6, val: 'single' } }));
      pushPassage(ps.text, pLtr, 20, 80);
    }
  } else if (!q.p && q.passage && q.passage !== state.lastInlineP) {
    pushPassage(q.passage, isLtr || isMostlyLatin(q.passage), 60, 75, { borderStart: { color: pal.border, sz: 14 } });
  }
  state.lastP = q.p || null;
  state.lastInlineP = q.passage || null;

  const baseStem = D(q.q || q.stem || ''), qLtr = isLtr || isMostlyLatin(baseStem), fam = questionFamily(q), qStem = qStemOf(q, showItemPts, qLtr, fmtMark, D);
  const rawOpts = optsOf(q), qOpts = rawOpts.map(optText), qLets = qLtr === isLtr ? letters : optionLettersFor(qLtr);
  const ansStr = (item, lets, ltr) => ansStrOf(item, lets, ltr, D);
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
    if (drw) { out.push(qP('', 0, 0, 24, 30, { rawRunXml: drw, align: 'center', keepNext: 1 })); pushedMedia = true; }
    else if (imgPath || q.alt || q.media?.alt) { out.push(qP(`[شكل توضيحي: ${q.alt || q.media?.alt || imgPath}]`, 18, '475569', 0, 30, { italic: 1, align: 'center', keepNext: 1, enableOmml: false })); pushedMedia = true; }
  };
  const qP = mkP({ font, csFont, ...dir(!qLtr) }), bd = { borderColor: bdrCol, insideColor: bdrIn }, kFull = { bold: 1, keepNext: 1, richMode: 'full' };
  const qT = mkT({ width: usable, rtl: !qLtr, font, csFont, repeatHeader: false, zebra: false });
  const wl = (n, ltr, sb = 140, sa = 40, ind) => docxWritingLines(n, { rtl: !ltr, font, csFont, spacingBefore: sb, spacingAfter: sa, ...(ind ? { indentStart: ind } : {}), size: 21 });
  const pillCell = (kn = false) => ({ xml: qP(num(qi + 1), 19, ic('FFFFFF'), 0, 0, { bold: 1, align: 'center', keepNext: kn, enableOmml: false }), fill: inkSaver ? 'F5F5F5' : pal.main });
  const stemCell = (fill = '', kn = false) => ({ xml: qP(qStem, 22, ic('0A1628'), stemPad, stemPad, { bold: 1, keepNext: kn, keepLines: 1, richMode: 'full' }), fill });
  const keyAnsP = (txt, rtlDir, sb = 40, sa = 40, indent = 0, kn = false) => qP(txt, 21, kCol, sb, sa, { bold: 1, underline: 1, shading: kBg, ...dir(rtlDir), indentStart: indent, keepNext: kn, richMode: 'full' });
  const keyWrite = (item, lets, ltr, nW, indent = 200) => {
    if (!inPlaceKey) return wl(nW, ltr, 120, 36, indent);
    const t = ansStr(item, lets, ltr);
    return keyAnsP(t, !(ltr || isMostlyLatin(t)), 120, 36, indent, nW > 1) + (nW > 1 ? wl(nW - 1, ltr, 120, 36, indent) : '');
  };

  const optGrid = (opts, rawList, item, ltr, saudiBox, tblW, sz, padV, padH, keepTail = false) => {
    const lets = optionLettersFor(ltr), hitSet = inPlaceKey ? new Set(matchOptionIndices(rawList, item)) : null;
    const lay = optionLayoutKind(opts), cols = lay === '4col' ? Math.min(4, opts.length) : lay === '1col' ? 1 : Math.min(2, opts.length);
    const totalRows = Math.ceil(opts.length / cols), rows = [], hasSigned = opts.some(s => SIGNED_NUM_RE.test(s.trim()));
    const tabW = cols === 4 ? 380 : cols === 2 ? 420 : 460, valW = Math.max(600, Math.floor(tblW / cols) - tabW), sAlign = cols === 4 ? 'center' : 'start';
    const op = mkP({ font, csFont, ...dir(!ltr) });
    for (let r = 0; r < opts.length; r += cols) {
      const kn = keepTail || Math.floor(r / cols) < totalRows - 1, row = [];
      for (let c = 0; c < cols; c++) {
        const idx = r + c;
        if (idx < opts.length) {
          const txt = D(opts[idx]), oLtr = ltr || isMostlyLatin(txt), lChar = lets[idx] || num(idx + 1), hit = !!(hitSet && hitSet.has(idx));
          const omml = (hasSigned && PLAIN_NUM_RE.test(txt.trim())) || (SIGNED_NUM_RE.test(txt.trim()) && txt.includes('\u066B'));
          const tc = hit ? kCol : ic(saudiBox ? '0F172A' : '1E293B'), sh = { bold: hit, underline: hit, keepNext: kn, keepLines: 1, richMode: 'full' };
          if (saudiBox) {
            row.push(
              { xml: op(lChar, 20, hit ? kCol : pal.main, optCellSp, optCellSp, { bold: 1, underline: hit, align: 'center', keepNext: kn, enableOmml: false }), fill: hit ? kBg : pal.tint },
              { xml: omml ? op('', 0, 0, optCellSp, optCellSp, { rawRunXml: inlineOmmlNum(txt.trim(), sz, tc), align: sAlign, keepNext: kn, keepLines: 1 }) : op(txt, sz, tc, optCellSp, optCellSp, { ...sh, ...dir(!oLtr), align: sAlign }), fill: hit ? kBg : 'FFFFFF' },
            );
          } else {
            row.push({ fill: hit ? kBg : '', xml: op('', sz, tc, 14, 14, { ...sh, runs: [{ text: ltr ? `(${lChar})  ` : `(${lChar})\u200F  `, bold: 1, color: hit ? kCol : pal.main, rich: false }, omml ? { rawXml: inlineOmmlNum(txt.trim(), sz, tc) } : { text: txt, rtl: !oLtr, rich: true }] }) });
          }
        } else {
          const blank = { xml: qP('', 12, 0, 0, 0, { keepNext: kn, rich: false }), fill: saudiBox ? 'FFFFFF' : '' };
          row.push(blank); if (saudiBox) row.push(blank);
        }
      }
      rows.push(row);
    }
    return qT([], rows, saudiBox ? rep(cols * 2, (_, i) => (i % 2 ? valW : tabW)) : new Array(cols).fill(1), padV, padH, saudiBox
      ? { width: tblW, rtl: !ltr, ...bd, keepTogether: totalRows <= 4 }
      : { width: tblW, rtl: !ltr, borders: false, keepTogether: totalRows <= 4 });
  };

  const tfInfo = fam === 'tf' ? (() => {
    const k = inPlaceKey ? resolveKeyEntry(q, qLets, qLtr, D) : null;
    return { lbls: qOpts.length === 2 ? qOpts.map(D) : (qLtr ? ['True', 'False'] : ['صواب', 'خطأ']), hit: k ? (['T', '✓'].includes(k.code) ? 0 : ['F', '✗'].includes(k.code) ? 1 : -1) : -1 };
  })() : null;
  if (isSaudi && tfInfo) {
    pushMedia();
    const cw = qLtr ? 1020 : 1080;
    const tfCells = tfInfo.lbls.map((lbl, idx) => ({ xml: qP(`${idx === tfInfo.hit ? '( ✓ )' : '(   )'} ${lbl}`, 19, idx === tfInfo.hit ? kCol : ic('111827'), 12, 12, { bold: 1, underline: idx === tfInfo.hit, align: 'center', keepNext: isLastItem, enableOmml: false }), fill: idx === tfInfo.hit ? kBg : bg('F8FAFC') }));
    out.push(spP(32, 0, true, fOpts), qT([], [[pillCell(isLastItem), stemCell('FFFFFF', isLastItem), ...tfCells]], [480, usable - 480 - cw * 2, cw, cw], 36, 50, { borderColor: bdrCol, insideColor: bdrCol, minRowHeight: 380 }));
    return out.join('');
  }
  if (q.type === 'reading_comprehension' && Array.isArray(q.subQuestions) && q.subQuestions.length) {
    out.push(qP(`${num(qi + 1)}. ${qStem}`, 22, '0A1628', 85, 45, kFull));
    pushMedia();
    q.subQuestions.forEach((sq, si) => {
      const sqStem = D(sq.stem || sq.q || ''), sqLtr = qLtr || isMostlyLatin(sqStem), rawSqOpts = optsOf(sq), sqOpts = rawSqOpts.map(optText);
      const subTag = sqLtr ? `${String.fromCharCode(97 + si)}) ` : `${letters[si] || num(si + 1)}) `;
      out.push(qP(`${subTag}${sqStem}`, 21, '0A1628', 45, 30, { ...kFull, ...dir(!sqLtr), indentStart: 220 }));
      out.push(sqOpts.length ? optGrid(sqOpts, rawSqOpts, sq, sqLtr, false, usable - 260, 20, 20, 50) : keyWrite(sq, optionLettersFor(sqLtr), sqLtr, Number(sq.lines) > 0 ? Number(sq.lines) : 1, 260));
    });
    return out.join('');
  }
  if (isSaudi && (fam === 'written' || fam === 'fill')) {
    const qType = String(q.type || ''), nLines = LONG_TYPES.has(qType) ? 4 : qType === 'short_answer' ? 2 : qType === 'fill_blank' || qType === 'numeric' ? 1 : 3;
    const ansTxt = inPlaceKey ? ansStr(q, qLets, qLtr) : '', ansRtl = !(qLtr || isMostlyLatin(ansTxt));
    const remLines = inPlaceKey ? Math.max(0, nLines - Math.max(1, Math.ceil(ansTxt.length / 72))) : nLines;
    const splitRows = isLastItem && qType !== 'numeric', sb = splitRows ? 120 : 140, sa = splitRows ? 40 : 45;
    const dashP = () => qP(isLastItem ? '\u00A0' : '', 21, 0, sb, sa, { keepNext: isLastItem, borderBottom: { color: inkSaver ? '333333' : '64748B', sz: 4, val: 'dashed', between: !splitRows }, rich: false });
    const wBox = { outerBorderSz: 6, borderColor: bdrCol, insideColor: bdrCol, keepTogether: 1 };
    out.push(spP(36, 0, true, fOpts), qT([], [[pillCell(true), stemCell(pal.soft, true)]], [480, usable - 480], 32, 65, wBox));
    pushMedia();
    const cellOf = xml => [{ xml, fill: 'FFFFFF', vAlign: 'top' }];
    const bodyRows = splitRows
      ? [...(inPlaceKey ? [cellOf(keyAnsP(ansTxt, ansRtl, sb, sa, 0, true))] : []), ...rep(remLines, () => cellOf(dashP()))]
      : [cellOf(qType === 'numeric'
        ? (inPlaceKey
          ? qP('', 20, ic('334155'), 90, 70, { bold: 1, keepNext: isLastItem, enableOmml: false, runs: [{ text: qLtr ? 'Answer:   ' : 'الإجابة:   ' }, { text: ` ${ansTxt} `, underline: 1, shading: kBg, size: 21, color: kCol, ...dir(ansRtl) }, ...(q.unit ? [{ text: `   ${q.unit}` }] : [])] })
          : qP(`${qLtr ? 'Answer' : 'الإجابة'}:   ____________________   ${q.unit || ''}`, 20, ic('334155'), 90, 70, { bold: 1, keepNext: isLastItem, enableOmml: false }))
        : (inPlaceKey ? keyAnsP(ansTxt, ansRtl, sb, sa, 0, isLastItem) : '') + rep(remLines, dashP).join(''))];
    out.push(qT([], bodyRows, [usable], 32, 65, { ...wBox, ...(splitRows ? { insideColor: 'FFFFFF' } : {}), keepWithNext: isLastItem }));
    return out.join('');
  }

  if (isSaudi) out.push(spP(qGap, 0, true, fOpts), qT([], [[pillCell(true), stemCell('', true)]], [460, usable - 460], isDetailed ? 28 : 20, 50, { borders: false, keepTogether: 1 }));
  else out.push(qP(`${num(qi + 1)}. ${qStem}`, 22, ic('0F172A'), 85, 45, { ...kFull, keepLines: 1 }));
  pushMedia();
  if (isSaudi && !pushedMedia) out.push(spP(stemGap, 0, true, fOpts));

  if (tfInfo) {
    out.push(qT([], [tfInfo.lbls.map((l, idx) => ({ fill: idx === tfInfo.hit ? kBg : '', xml: qP(`${idx === tfInfo.hit ? '( ✓ )' : '(   )'}  ${l}`, 21, idx === tfInfo.hit ? kCol : ic('1E293B'), 20, 20, { bold: idx === tfInfo.hit, underline: idx === tfInfo.hit, keepLines: 1, enableOmml: false }) }))], [1, 1], 24, 70, { width: Math.round((usable - 180) * 0.65), borders: false }));
  } else if (fam === 'match') {
    const left = Array.isArray(q.matchLeft) && q.matchLeft.length ? q.matchLeft : qOpts, right = Array.isArray(q.matchRight) ? q.matchRight : [], rLen = Math.max(left.length, right.length);
    if (rLen) {
      const akMap = inPlaceKey && q.answerKey && typeof q.answerKey === 'object' && !Array.isArray(q.answerKey) ? q.answerKey : null;
      const mRows = rep(rLen, (_, j) => {
        const lItem = left[j];
        let leftCell = lItem !== undefined ? `${num(j + 1)}) ${D(lItem)}   (     )` : '';
        if (akMap && lItem !== undefined) {
          const mv = akMap[lItem], ri = mv !== undefined ? right.findIndex(x => String(x).trim() === String(mv).trim()) : -1;
          const badge = ri >= 0 ? (qLets[ri] || num(ri + 1)) : (mv !== undefined ? D(mv) : '');
          if (badge) leftCell = { xml: qP('', 19, ic('0A1628'), 16, 16, { enableOmml: false, runs: [{ text: `${num(j + 1)}) ${D(lItem)}   ` }, { text: `( ${badge} )`, bold: 1, underline: 1, shading: kBg, color: kCol }] }) };
        }
        return [leftCell, right[j] !== undefined ? `${qLets[j] || num(j + 1)}) ${D(right[j])}` : ''];
      });
      out.push(qT(qLtr ? ['Column (A)', 'Column (B)'] : ['العمود (أ)', 'العمود (ب)'], mRows, [1.1, 1], 40, 70, { width: usable - 120, headerFill: pal.tint, headerColor: pal.main, ...bd, fontSize: 19, headerFontSize: 19, keepTogether: rLen <= 8 }));
    } else out.push(wl(2, qLtr));
  } else if (fam === 'order') {
    if (qOpts.length) {
      const hasSignedOrd = qOpts.some(s => SIGNED_NUM_RE.test(s.trim())), cells = qOpts.map(s => {
        const txt = D(s), oLtr = qLtr || isMostlyLatin(txt), tc = ic('0F172A');
        return { fill: pal.soft, xml: hasSignedOrd && PLAIN_NUM_RE.test(txt.trim()) ? qP('', 0, 0, 15, 15, { rawRunXml: inlineOmmlNum(txt.trim(), 20, tc), align: 'center', keepNext: 1 }) : qP(txt, 20, tc, 15, 15, { ...dir(!oLtr), align: 'center', keepNext: 1, richMode: 'full' }) };
      });
      out.push(qT([], [cells], new Array(qOpts.length).fill(1), 30, 45, { width: usable - 160, ...bd, keepTogether: 1 }));
    }
    out.push(keyWrite(q, qLets, qLtr, 2));
  } else if (fam === 'mcq' && qOpts.length) {
    out.push(optGrid(qOpts, rawOpts, q, qLtr, isSaudi, isSaudi ? usable - 100 : usable - 180, 21, isSaudi ? optPadV : 24, isSaudi ? 46 : 70, isLastItem && tpl === 'exam'));
    if (tpl === 'worksheet' || tpl === 'booklet') out.push(wl(tpl === 'booklet' ? 3 : 2, qLtr, 160, 40));
  } else out.push(keyWrite(q, qLets, qLtr, LONG_TYPES.has(String(q.type || '')) ? 5 : q.type === 'short_answer' ? 3 : 2));
  return out.join('');
}

/** Computes proportional mm dimensions from an SVG's viewBox (or width/height) within maxW × maxH. */
export function parseSvgAspectMm(svgText, maxW = 88, maxH = 52) {
  const s = String(svgText || ''), vb = /viewBox\s*=\s*["'][^"']*?([\d.eE+-]+)\s+([\d.eE+-]+)\s*["']/i.exec(s);
  const w = Number(vb?.[1]) || Number(/\bwidth\s*=\s*["']([\d.]+)/i.exec(s)?.[1]) || 160;
  const h = Number(vb?.[2]) || Number(/\bheight\s*=\s*["']([\d.]+)/i.exec(s)?.[1]) || 96;
  return fitAspectMm(w, h, maxW, maxH, Math.min(16, maxW), Math.min(10, maxH));
}

function resolveItemSvg(q, svgByPath) {
  const p = q?.img || q?.media?.src || '', s = (svgByPath && p && svgByPath.get(p)) || q?.media?.svg || '';
  return s && s.includes('<svg') ? s : '';
}

function renderFramedSection(env, sec, si, secMark, { svgByPath, pageIdx, inPlaceKey, isLastSec }) {
  const { media, usable, isLtr, letters, num, fmtMark, D, font, csFont, ink: INK, slateBdr: BDR, kCol, kBg, inkSaver, hdrFill } = env;
  const fBg = inkSaver ? 'F5F5F5' : 'F0F4F6', tCol = inkSaver ? '000000' : 'B91C1C', letBg = inkSaver ? 'F5F5F5' : 'F1F5F9';
  const [tAr, tEn, iAr, iEn] = SEC_META[sec.family] || SEC_META.written;
  const rawTitle = sec.title || (isLtr ? `${['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'][si] || (si + 1)}. ${tEn}` : tAr);
  const sTitle = (!isLtr && !isMostlyLatin(rawTitle) && !rawTitle.startsWith('السؤال')) ? `السؤال ${SAUDI_ORD[si] || AR_D(si + 1)} : ${rawTitle}` : rawTitle;
  const sRtl = !isLtr && !isMostlyLatin(sTitle), kRun = { bold: 1, color: kCol, underline: 'thick', shading: kBg };
  const pF = (t, sz, al = 'start', kn = 0, o = {}) => dxaP(env, t, sz, o.line || 280, al, { keepNext: kn, ...dir(o.rtl ?? sRtl), enableOmml: o.omml ?? false, richMode: o.richMode || 'auto', ...o });
  const instLines = String(sec.instructions || (isLtr ? iEn : iAr)).split(/\r?\n/).filter(Boolean);
  const secHead = (cols, ih = 495) => {
    const rW = cols[cols.length - 1], sp = cols.length;
    return [
      dxaRow([dxaCell(usable - rW, pF(sTitle, 24, 'start', 1, { color: tCol }), fBg, sp - 1, 110), dxaCell(rW, pF(`___ / ${fmtMark(secMark)}`, 21, 'center', 1, { rtl: false }), hdrFill, 1, 60)], 580),
      dxaRow([dxaCell(usable, instLines.map(ln => pF(D(ln), 20, 'start', 1, { line: 260 })).join(''), '', sp, 110)], instLines.length > 1 ? Math.max(ih, 875) : ih),
    ];
  };
  const svgDraw = (q, idx, mm, alt) => { const sv = resolveItemSvg(q, svgByPath); return sv ? pF('', 16, 'center', 0, { rawRunXml: media.addSvg(sv, { ...parseSvgAspectMm(sv, mm, mm), name: `f5a-${pageIdx}-${si}-${idx}`, alt }) }) : ''; };
  const allVisual = sec.items.length > 0 && sec.items.every(({ q }) => Boolean(resolveItemSvg(q, svgByPath)));
  const mkT = (cols, rows) => dxaTbl(cols, rows.join(''), { rtl: sRtl, bdr: BDR, inBdr: inkSaver ? '333333' : '64748B', sz: 5, inSz: 4, ph: 70 });
  const runS = (t, ex = {}) => ({ text: t, bold: 1, ...dir(sRtl), ...ex });

  if (sec.family === 'tf' && allVisual) {
    const cols = [475, 5703, 1823, 1252, 1269], tfLbl = sRtl ? ['صواب', 'خطأ'] : ['True', 'False'], rows = secHead(cols);
    sec.items.forEach(({ q, idx }, pos) => {
      const k = inPlaceKey ? resolveKeyEntry(q, letters, isLtr, D) : null, hit = k ? (['T', '✓'].includes(k.code) ? 0 : ['F', '✗'].includes(k.code) ? 1 : -1) : -1, kn = isLastSec && pos === sec.items.length - 1;
      const tfC = (i, w) => dxaCell(w, hit === i ? pF('', 22, 'center', kn, { runs: [runS(tfLbl[i], { ...kRun, size: 22 })] }) : pF(tfLbl[i], 22, 'center', kn), '', 1, 40);
      rows.push(dxaRow([dxaCell(475, pF(num(pos + 1), 21, 'center', kn), letBg, 1, 30), dxaCell(5703, pF(D(q.q || q.stem || ''), 22, 'start', kn, { omml: true, richMode: 'full' }), '', 1, 95), dxaCell(1823, svgDraw(q, idx, 13.5, `Item ${pos + 1}`), '', 1, 30), tfC(0, 1252), tfC(1, 1269)], 910));
    });
    return mkT(cols, rows);
  }

  const picGrid5 = (isOrth, wbWords = null) => {
    const rows = [];
    for (let r = 0; r < sec.items.length; r += 5) {
      const kn = isLastSec && r + 5 >= sec.items.length, picC = [], midC = [], botC = [];
      for (let c = 0; c < 5; c++) {
        const entry = sec.items[r + c], w = c === 4 ? 2106 : 2104, sp = isOrth && c === 4 ? 2 : 1;
        if (!entry) { picC.push(dxaCell(w, '', '', sp)); midC.push(dxaCell(w, '', '', sp)); if (isOrth) botC.push(dxaCell(w, '', '', sp)); continue; }
        const { q, idx } = entry, itemNo = r + c + 1;
        picC.push(dxaCell(w, svgDraw(q, idx, isOrth ? 26.5 : 28.5, `Pic ${itemNo}`), '', sp, 40));
        if (isOrth) {
          const rawO = optsOf(q), hits = inPlaceKey ? new Set(matchOptionIndices(rawO, q)) : null, cRuns = [];
          rawO.map(optText).forEach((ch, ci) => { if (ci) cRuns.push(runS('   /   ')); cRuns.push(runS(ch, { ...(hits?.has(ci) ? kRun : {}), size: 22 })); });
          midC.push(dxaCell(w, pF(`${num(itemNo)}) ${D(q.q || q.stem || '')}`, 21, 'center', 1, { rich: false }), '', sp, 30));
          botC.push(dxaCell(w, pF('', 22, 'center', kn, { runs: cRuns }), '', sp, 30));
        } else {
          let ansXml = pF(`${num(itemNo)})   (     )`, 21, 'center', kn);
          if (inPlaceKey) {
            const ak = String(q.answerWord ?? q.answerKey ?? '').trim(), hitWb = wbWords.find(x => x.t.toLowerCase() === ak.toLowerCase() || String(x.n) === ak);
            ansXml = pF('', 21, 'center', kn, { runs: [runS(`${num(itemNo)})   ( `), runS(` ${hitWb ? num(hitWb.n) : ak} `, { ...kRun, size: 21 }), runS(' )')] });
          }
          midC.push(dxaCell(w, ansXml, '', sp, 30));
        }
      }
      rows.push(dxaRow(picC, isOrth ? 2130 : 2205), dxaRow(midC, isOrth ? 634 : 594));
      if (isOrth) rows.push(dxaRow(botC, 634));
    }
    return rows;
  };

  if (sec.family === 'match' && allVisual && Array.isArray(sec.wordBank) && sec.wordBank.length) {
    const wbWords = sec.wordBank.map((w, i) => (typeof w === 'object' ? { n: w.num ?? (i + 1), t: String(w.word ?? w.text ?? '').trim() } : { n: i + 1, t: String(w).trim() }));
    const half = wbWords.length > 5 ? Math.ceil(wbWords.length / 2) : wbWords.length, wbLine = a => a.map(w => `${num(w.n)}. ${w.t}`).join('    ');
    const wbXml = pF(wbLine(wbWords.slice(0, half)), 21, 'center', 1, { line: 310 }) + (half < wbWords.length ? pF(wbLine(wbWords.slice(half)), 21, 'center', 1, { line: 310 }) : '');
    return mkT([9260, 1262], [...secHead([9260, 1262], 578), dxaRow([dxaCell(usable, wbXml, '', 2, 80)], 1054)]) + exSpacer(50) + mkT([2104, 2104, 2104, 2104, 2106], picGrid5(false, wbWords));
  }
  if (allVisual && sec.items.every(({ q }) => q.type === 'missing_letter')) {
    const cols = [2104, 2104, 2104, 2104, 844, 1262];
    return mkT(cols, [...secHead(cols, 578), ...picGrid5(true)]);
  }
  if (sec.family === 'fill' && Array.isArray(sec.wordBank) && sec.wordBank.length) {
    const cols = [9260, 1262], rows = [...secHead(cols), dxaRow([dxaCell(usable, pF(sec.wordBank.map(w => String(w || '').trim()).filter(Boolean).join('   –   '), 22, 'center', 1), fBg, 2, 90)], 658)];
    sec.items.forEach(({ q }, pos) => {
      const stem = D(q.q || q.stem || ''), ans = inPlaceKey ? ansStrOf(q, letters, isLtr, D) : '', kn = isLastSec && pos === sec.items.length - 1, m = /_{3,}/.exec(stem);
      const cellXml = inPlaceKey && ans
        ? pF('', 22, 'start', kn, { runs: m ? [runS(`${num(pos + 1)})  ${stem.slice(0, m.index)}`), runS(ans, { ...kRun, size: 22 }), runS(stem.slice(m.index + m[0].length))] : [runS(`${num(pos + 1)})  ${stem}  `), runS(ans, { ...kRun, size: 22 })] })
        : pF(`${num(pos + 1)})  ${stem}`, 22, 'start', kn);
      rows.push(dxaRow([dxaCell(usable, cellXml, '', 2, 110)], 912));
    });
    return mkT(cols, rows);
  }
  if (env.isDetailed && sec.family === 'mcq' && sec.items.every(({ q }) => optsOf(q).length >= 2 && !q.p && !q.passage && !resolveItemSvg(q, svgByPath) && !q.img)) {
    const maxOpts = Math.max(...sec.items.map(({ q }) => optsOf(q).length)), maxLen = Math.max(...sec.items.flatMap(({ q }) => optsOf(q).map(o => optText(o).length)));
    const cpr = (maxLen > 38 || sec.items.some(({ q }) => optionLayoutKind(optsOf(q)) === '1col')) ? 1 : maxOpts === 2 ? 2 : (maxOpts === 3 && maxLen <= 28) ? 3 : (maxOpts <= 4 && maxLen <= 12) ? 4 : 2;
    const isRef2 = cpr === 2 && maxOpts === 2 && !sRtl;
    const grid = cpr === 3 ? [260, 3247, 260, 3247, 260, 1986, 1262] : isRef2 ? [430, 5440, 430, 2960, 1262] : cpr === 2 ? [430, 4831, 430, 3569, 1262] : cpr === 4 ? [340, 2290, 340, 2290, 340, 2290, 340, 1030, 1262] : [460, 8800, 1262];
    const c3 = cpr === 3 && sec.items.length >= 6, m2 = cpr === 2 && maxOpts > 2, rows = secHead(grid);
    sec.items.forEach(({ q }, pos) => {
      const rawO = optsOf(q), opts = rawO.map(optText), hits = inPlaceKey ? new Set(matchOptionIndices(rawO, q)) : null, qStem = D(q.q || q.stem || ''), qLtr = isLtr || isMostlyLatin(qStem), qLets = optionLettersFor(qLtr);
      rows.push(dxaRow([dxaCell(usable, pF(`${num(pos + 1)})  ${qStem}`, c3 ? 21 : 22, 'start', 1, { rtl: !qLtr, omml: true, richMode: 'full' }), '', grid.length, 95)], c3 ? 432 : (isRef2 ? 552 : (m2 ? 350 : 440))));
      for (let r = 0; r < opts.length; r += cpr) {
        const kn = (isLastSec && pos === sec.items.length - 1) || (r + cpr < opts.length), cells = [];
        for (let c = 0; c < cpr; c++) {
          const oi = r + c, isL = c === cpr - 1, tabW = grid[c * 2], valW = grid[c * 2 + 1] + (isL ? 1262 : 0), vSp = isL ? 2 : 1;
          if (oi < opts.length) {
            const txt = D(opts[oi]), oLtr = qLtr || isMostlyLatin(txt), al = cpr >= 3 ? 'center' : 'start', sz = c3 ? 20 : 21;
            cells.push(dxaCell(tabW, pF(qLets[oi] || num(oi + 1), c3 ? 19 : 20, 'center', kn, { rtl: !qLtr }), letBg, 1, 20));
            cells.push(dxaCell(valW, hits?.has(oi) ? pF('', sz, al, kn, { rtl: !oLtr, runs: [{ text: txt, ...kRun, size: sz, ...dir(!oLtr), rich: true }] }) : pF(txt, sz, al, kn, { rtl: !oLtr, omml: true, richMode: 'full' }), '', vSp, 70));
          } else cells.push(dxaCell(tabW, '', 'FFFFFF'), dxaCell(valW, '', '', vSp));
        }
        rows.push(dxaRow(cells, c3 ? 408 : (isRef2 ? 552 : (m2 ? 330 : 420))));
      }
    });
    return mkT(grid, rows);
  }
  return '';
}

function logoHdrBlock(env, brandLogoSvg, name, tXml, after = 70, wMm = 34, hMm = 10.3, al = 'end', cw = [4.3, 1.3], ph = 30) {
  const logoRun = env.media.addSvg(brandLogoSvg, { widthMm: wMm, heightMm: hMm, name, alt: 'شعار وِساع' });
  return docxTable([], [[{ xml: tXml }, { xml: docxParagraph('', { rawRunXml: logoRun, align: al, spacingAfter: 0 }), vAlign: 'center' }]], { width: env.usable, borders: false, colWidths: cw, repeatHeader: false, zebra: false, font: env.font, csFont: env.csFont, cellPadV: 20, cellPadH: ph })
    + docxParagraph('', { size: ph === 40 ? 6 : 4, font: env.font, csFont: env.csFont, spacingAfter: after, borderBottom: { color: env.pal.main, sz: 12, val: 'single' }, rich: false });
}

function renderExamFormsDocx({
  title = 'ورقة أسئلة', metaLine = '', modelId = '', forms = [], opts = {},
  svgByPath = null, passageLookup = null, footerNote = '', brandLogoSvg = WISAA_MONO_PRINT_SVG,
}, inPlaceKey = false) {
  title = stripInternalIds(title) || 'ورقة أسئلة';
  metaLine = stripInternalIds(metaLine);
  const env = examEnv(opts, forms, metaLine);
  const { isSaudi, isLtr, letters, num, fmtMark, D, pal, totalMarks, font, csFont, inkSaver, ink, hdrFill, bdr, bdrIn, kCol, kBg, P, T } = env;
  const tpl = opts.tpl === 'worksheet' || opts.tpl === 'booklet' ? opts.tpl : 'exam';
  const showSig = isSaudi && (opts.sigTable !== undefined ? Boolean(opts.sigTable) : tpl === 'exam');
  const names = !inPlaceKey && Array.isArray(opts.names) && opts.names.length ? opts.names : [null], assigns = [];
  if (names[0] && forms.length > 1 && opts.variant == null) names.forEach((name, i) => assigns.push({ name, form: forms[i % forms.length] }));
  else names.forEach(name => forms.forEach(form => assigns.push({ name, form })));
  const tplLabel = tpl === 'worksheet' ? (isLtr ? 'Worksheet' : 'ورقة عمل تطبيقية') : tpl === 'booklet' ? (isLtr ? 'Practice Booklet' : 'كتيّب تدريبي') : (isLtr ? 'Assessment Sheet' : 'ورقة أسئلة');
  const bodyParts = [], perFormSections = assigns.length > 1, roles = saudiRoleLabels(opts, isLtr, false);

  assigns.forEach(({ name, form: f }, pageIdx) => {
    const n = f.questions.length || 1, pairTag = pairTagObj(modelId, f.label), showBadge = forms.length > 1 || opts.variant != null;
    const secs = groupQuestionSections(f.questions), secMarks = allocateSectionMarks(secs, totalMarks);
    const estPages = estimateDocxPages(f.questions, { showSig, mirror: env.isDetailed ? 'detailed' : 'compact', tpl, passageLookup });
    if (pageIdx > 0) bodyParts.push('<!--WISAA_FORM_SECTPR-->');

    if (isSaudi) {
      if (env.isDetailed) {
        bodyParts.push(buildSaudiDetailedCoverPage(env, { title, inPlaceKey, showFormBadge: showBadge, formLabel: f.label, opts, estPages, name: name || '', secs, secMarks, perFormSections }));
      } else {
        bodyParts.push(buildSaudiOfficialBlock(env, { title, isKey: false, showFormBadge: showBadge, formLabel: f.label, opts, estPages, name: name || '', secs, secMarks, showSig, perFormSections }), spP(0, 55, false, env));
      }
    } else {
      const formTitle = showBadge ? (isLtr ? `${D(title)} — Form (${f.label})` : `${D(title)} — النموذج (${f.label})`) : D(title);
      if (brandLogoSvg) {
        const tXml = P(formTitle, 30, pal.main, 0, 30, { bold: 1, ...dir(true), enableOmml: true, richMode: 'auto' })
          + P(`${tplLabel}${metaLine ? ` · ${metaLine}` : ''} · ${isLtr ? `Questions: ${num(n)}` : `عدد الأسئلة: ${num(n)}`}${inPlaceKey ? (isLtr ? ' · Answer Key — Teacher Copy' : ' · للمعلّم فقط') : ''}`, 19, inPlaceKey ? kCol : '475569', 0, 20, { bold: inPlaceKey, ...dir(true) })
          + (showBadge ? P('', 0, 0, 0, 0, { ...dir(true), runs: [{ text: 'رمز المطابقة: ', bold: 1, size: 17, color: '334155', font, csFont, rtl: true }, ...pairTagRuns(pairTag, { size: 17, color: '334155', font, csFont })] }) : '');
        bodyParts.push(logoHdrBlock(env, brandLogoSvg, `wisaa-logo-${pageIdx}`, tXml, 70));
      } else bodyParts.push(P(formTitle, 30, pal.main, 0, 40, { bold: 1, ...dir(true), align: 'center', enableOmml: true }));

      if (opts.hdr === 'full') bodyParts.push(T([], [[`المدرسة: ${opts.school || '........................'}`, `${roles.teacherRole}: ${opts.teacher || '....................'}`]], [1, 1], 50, 90, { rtl: true }), spP(0, 40, false, env));
      if (opts.student !== false || name) {
        bodyParts.push(T([], [[`${roles.studentLbl}${name || '....................................'}`, `${isLtr ? 'Class' : 'الفصل'}: .............`, `${isLtr ? 'Date' : 'التاريخ'}: ..../..../......`]], [2.8, 1.1, 1.2], 55, 90), spP(0, 40, false, env));
      }
    }

    if (opts.grades && tpl === 'exam' && !showSig && !isSaudi) {
      const gh = isLtr ? ['Questions', 'Marks / Q', 'Total Marks', 'Student Score'] : ['عدد الأسئلة', 'درجة السؤال', 'الدرجة الكلية', 'درجة الطالب'];
      bodyParts.push(T(gh, [[num(n), fmtMark(totalMarks / n), fmtMark(totalMarks), '']], [1, 1, 1, 1.2], 45, 60, { align: 'center', headerFill: inkSaver ? hdrFill : pal.main, headerColor: inkSaver ? ink : 'FFFFFF', borderColor: inkSaver ? ink : 'CBD5E1', insideColor: inkSaver ? bdr : 'E2E8F0' }), spP(0, 45, false, env));
    }

    const aq = audioQrXml(env, f.questions, opts, inPlaceKey);
    if (aq) bodyParts.push(aq);

    const embedOmr = isBoolOn(opts.embeddedOmrStrip), qCtx = { ...env, tpl, pageIdx, svgByPath, passageLookup, state: { lastP: null, lastInlineP: null }, inPlaceKey };
    if (isSaudi) {
      secs.forEach((sec, si) => {
        const isLastSec = si === secs.length - 1 && !opts.omr && !embedOmr && tpl === 'exam';
        const framedXml = renderFramedSection(env, sec, si, secMarks[si], { svgByPath, pageIdx, inPlaceKey, isLastSec });
        if (framedXml) {
          if (si > 0) bodyParts.push(exSpacer(20, env.isDetailed ? 240 : 160));
          bodyParts.push(framedXml);
          return;
        }
        if (si > 0) bodyParts.push(spP(env.isDetailed ? 80 : 45, env.isDetailed ? 30 : 25, false, env));
        bodyParts.push(buildSaudiSectionBanner(env, si, sec.family, secMarks[si], sec.items, sec));
        const secPts = sec.items.map(({ q }) => itemPts(q)), mixedPts = secPts.some(x => x > 0) && new Set(secPts.filter(x => x > 0)).size > 1;
        const useFillGrid = opts.compactFillGrid !== false && sec.items.length >= 4 && sec.items.every(({ q }) => q.type === 'fill_blank' && !q.passage && !q.p && !q.noGrid && String(q.q || q.stem || '').length <= 105);
        if (useFillGrid) {
          const gridRows = [];
          for (let i = 0; i < sec.items.length; i += 2) {
            gridRows.push([sec.items[i], sec.items[i + 1] || null].map(entry => {
              if (!entry) return { xml: spP(0, 0, false, env), fill: 'FFFFFF' };
              const { q, idx } = entry, qLtr = isLtr || isMostlyLatin(D(q.q || q.stem || '')), qStem = qStemOf(q, mixedPts, qLtr, fmtMark, D), fp = mkP({ font, csFont, ...dir(!qLtr) });
              const imgPath = q.img || q.media?.src || '', svgText = (svgByPath && imgPath && svgByPath.get(imgPath)) || q.media?.svg || '';
              const ansTxt = inPlaceKey ? ansStrOf(q, qLtr === isLtr ? letters : optionLettersFor(qLtr), qLtr, D) : '', ansRtl = !(qLtr || isMostlyLatin(ansTxt));
              const cellXml = fp(`${num(idx + 1)}. ${qStem}`, 19, env.ic('0A1628'), 16, 24, { bold: 1, keepNext: 1, richMode: 'full' })
                + (svgText && svgText.includes('<svg') ? P('', 0, 0, 12, 20, { rawRunXml: env.media.addSvg(svgText, { ...parseSvgAspectMm(svgText, 30, 19), name: `fig-${pageIdx}-${idx + 1}`, alt: q.alt || q.media?.alt || (qLtr ? 'Picture clue' : 'شكل توضيحي') }), align: 'center', keepNext: 1 }) : '')
                + (inPlaceKey ? fp(ansTxt, 19, kCol, 44, 24, { bold: 1, underline: 'thick', shading: kBg, ...dir(ansRtl), align: 'center', richMode: 'full' })
                  : fp('______________________', 19, env.ic('64748B'), 44, 24, { align: 'center', enableOmml: false }));
              return { xml: cellXml, fill: 'FFFFFF', vAlign: 'top' };
            }));
          }
          bodyParts.push(spP(24, 0, true, env), T([], gridRows, [1, 1], 32, 60, { borderColor: bdr, insideColor: bdrIn, keepWithNext: isLastSec }));
        } else {
          sec.items.forEach(({ q, idx }, itemPos) => {
            const isLast = isLastSec && (itemPos === sec.items.length - 1 || (sec.items.length >= 3 && f.questions.length >= 8 && itemPos === sec.items.length - 2 && ['mcq', 'tf'].includes(questionFamily(q)) && !q.passage && !q.p && !q.img && !q.media?.src));
            bodyParts.push(renderQuestionBlock(q, idx, { ...qCtx, showItemPts: mixedPts, isLastItem: isLast }));
          });
        }
      });
    } else {
      const inst = isLtr ? 'Read each question carefully and answer in the space provided.' : 'اقرأ كل سؤال بعناية ثم أجب في المكان المخصص.';
      bodyParts.push(P(inst, 20, pal.main, 40, 90, { bold: 1 }));
      f.questions.forEach((q, qi) => bodyParts.push(renderQuestionBlock(q, qi, qCtx)));
    }

    if (tpl === 'booklet') {
      bodyParts.push(spP(0, 60, false, env), T(
        isLtr ? ['Self-Check', 'Done', 'Review', 'Note'] : ['بطاقة التحقق', 'أنجزته', 'مراجعة', 'ملاحظة'],
        [[isLtr ? 'Mastery' : 'الإتقان', '☐ نعم ☐ جزئيًا', '☐ نعم ☐ لا', '']],
        null, null, null, { headerFill: pal.main },
      ));
    }
    if (embedOmr || opts.omr) bodyParts.push(buildOmrSectionDocx(env, f, inPlaceKey));
    if (isSaudi) bodyParts.push(buildSaudiClosingBlock(env, { opts, isKey: false, pairTag: (assigns.length > 1 || opts.variant != null) ? pairTag : null, name: assigns.length > 1 ? (name || '') : '' }));
    if (inPlaceKey && isBoolOn(opts.includeSpecTable)) bodyParts.push(buildSpecTableDocx(env, f.questions, { pageBreakBefore: true }));
  });

  const kTitle = inPlaceKey ? `${title} — ${isSaudi ? 'نموذج الإجابة' : 'مفتاح الإجابة'}` : String(title ?? '');
  return finishExamDocx(bodyParts, env, {
    title: kTitle, subject: inPlaceKey ? `${metaLine} · للمعلم فقط` : `${metaLine} — ${tplLabel}`, headerText: String(title ?? ''),
    footerNote: inPlaceKey ? (footerNote || SAUDI_KEY_DISC) : footerNote, isKey: inPlaceKey, inPlaceKey,
    singleTag: assigns.length === 1 ? pairTagObj(modelId, assigns[0].form.label) : null, singleName: assigns.length === 1 ? (assigns[0].name || '') : '', perFormSections,
    detailForm: assigns.length === 1 ? assigns[0].form.label : '',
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
  if (isInPlaceOpt(opts)) return renderExamFormsDocx({ title, metaLine, modelId, forms, opts, svgByPath, passageLookup, footerNote, brandLogoSvg }, true);
  const env = examEnv(opts, forms, metaLine);
  const { isSaudi, isLtr, letters, num, D, pal, colorKey, font, csFont, ink, hdrFill, bdr, inkSaver, P, T } = env;
  const showExplain = opts.explain !== false, bodyParts = [], perFormSections = forms.length > 1, flat = inkSaver || isSaudi;

  forms.forEach((f, fi) => {
    const pairTag = pairTagObj(modelId, f.label), showBadge = forms.length > 1 || opts.variant != null;
    if (fi > 0) bodyParts.push('<!--WISAA_FORM_SECTPR-->');
    if (isSaudi) {
      bodyParts.push(buildSaudiOfficialBlock(env, { title, isKey: true, showFormBadge: showBadge, formLabel: f.label, opts, estPages: Math.max(1, Math.ceil((f.questions.length + 3) / 12)), perFormSections }), spP(0, 50, false, env));
    } else {
      if (brandLogoSvg) {
        const tXml = P(`${D(title)} — مفتاح الإجابة${showBadge ? ` (النموذج ${f.label})` : ''}`, 28, pal.main, 0, 30, { bold: 1, ...dir(true), enableOmml: true })
          + P('', 18, '475569', 0, 0, { ...dir(true), runs: [{ text: `${metaLine ? `${metaLine} · ` : ''}عدد الأسئلة: ${num(f.questions.length)} · سري للمعلم فقط · رمز المطابقة: `, rtl: true }, ...pairTagRuns(pairTag, { size: 18, color: '334155', font, csFont })] });
        bodyParts.push(logoHdrBlock(env, brandLogoSvg, `wisaa-key-logo-${fi}`, tXml, 60));
      }
      if (fi === 0) bodyParts.push(T(['هوية المستند', 'أصل القالب', 'حالة المحتوى', 'حالة الاعتماد'], [[opts.school ? `${opts.school} — عبر منصة وِساع` : 'هوية منصة وِساع', templateOrigin, contentStatus, approvalStatus]], [2.2, 1.9, 2.0, 1.5], null, null, { rtl: true, headerFill: '0A1628', fontSize: 18, headerFontSize: 18 }), spP(0, 60, false, env));
    }
    const kaq = audioQrXml(env, f.questions, opts, true);
    if (kaq) bodyParts.push(kaq);
    const res = f.questions.map(q => resolveKeyEntry(q, letters, isLtr, D)), enS = isSaudi && isLtr, keyRtl = !enS, enFormLbl = EN_MAP[f.label] || f.label;
    const arStrip = showBadge ? `الشريط السريع — النموذج (${f.label})` : `الشريط السريع ل${isSaudi ? 'نموذج' : 'مفتاح'} الإجابة`;
    bodyParts.push(
      isSaudi
        ? P(isLtr ? (showBadge ? `Quick Answer Strip — Form (${enFormLbl})` : 'Quick Answer Strip') : arStrip, 20, ink, 40, 25, { bold: 1, ...dir(keyRtl), keepNext: 1 })
        : P('', 21, pal.main, 50, 30, { bold: 1, ...dir(true), keepNext: 1, runs: showBadge ? [{ text: `${arStrip} · `, rtl: true }, ...pairTagRuns(pairTag, { size: 21, color: pal.main, font, csFont })] : [{ text: arStrip, rtl: true }] }),
      P(res.map((r, i) => `${num(i + 1)}-${r.code}`).join('   |   '), 19, ink, 25, 90, { bold: 1, shading: flat ? hdrFill : pal.soft, borderBox: flat ? { color: ink, sz: 4 } : null }),
    );
    const baseH = enS ? ['Q.', 'Key', 'Correct Answer', 'Skill'] : ['السؤال', 'الرمز', 'نص الإجابة الصحيحة', 'المهارة'];
    const headers = showExplain ? [...baseH, enS ? 'Explanation' : 'الشرح / التعليل'] : baseH;
    const rows = f.questions.map((q, i) => {
      const { code, text: ans } = res[i], aLtr = isLtr || isMostlyLatin(ans);
      const row = [num(i + 1), { text: code, bold: 1, color: flat ? ink : pal.main, align: 'center', rtl: !isLtr && !/^[A-Za-z]+$/.test(code) }, { text: ans || '—', rtl: !aLtr, align: 'start', richMode: 'full' }, q.lessonAr || q.s || q.skillId || q.unitAr || '—'];
      if (showExplain) row.push({ text: D(q.e || q.explanation || '—'), richMode: 'full' });
      return row;
    });
    bodyParts.push(T(headers, rows, showExplain ? [0.65, 0.75, 2.3, 1.8, 3.5] : [0.7, 0.8, 3.25, 2.65], null, null, {
      rtl: keyRtl, repeatHeader: true, headerFill: inkSaver ? hdrFill : (isSaudi ? (colorKey === 'bw' ? hdrFill : pal.tint) : pal.main),
      headerColor: flat ? ink : 'FFFFFF', cellColor: env.ic('0A1628'), borderColor: flat ? ink : 'CBD5E1', insideColor: flat ? bdr : 'E2E8F0',
      colAligns: ['center', 'center', 'start', 'start', ...(showExplain ? ['start'] : [])], zebra: !inkSaver, richMode: 'full',
      keepWithNext: isSaudi && !isBoolOn(opts.includeSpecTable),
    }));
    if (isBoolOn(opts.includeSpecTable)) bodyParts.push(buildSpecTableDocx(env, f.questions, { pageBreakBefore: false, keepWithNext: isSaudi }));
    bodyParts.push(isSaudi ? spP(0, 24, true, env) + buildSaudiClosingBlock(env, { opts, isKey: true, pairTag: (forms.length > 1 || opts.variant != null) ? pairTag : null, name: '' }) : spP(0, 60, false, env));
  });

  const kTitle = `${title} — ${isSaudi ? 'نموذج الإجابة' : 'مفتاح الإجابة'}`;
  return finishExamDocx(bodyParts, env, {
    title: kTitle, subject: `${metaLine} · للمعلم فقط`, headerText: kTitle,
    footerNote: footerNote || `${SAUDI_KEY_DISC} · ${modelId}`,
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
