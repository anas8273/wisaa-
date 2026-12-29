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

import { crc32, buildZipStored, readZipStoredSync, readZip, decodeUtf8 } from './zip.mjs';
import {resolveMatchingColumns} from './question-plan.mjs';
import {projectPrintMedia, safePrintSvg, isLocalPrintImage, walkPrintItems, embeddedOmrContract, MAX_PRINT_IMAGE_CHARS} from './exam-media-contract.mjs';
import {WisaaError} from './wisaa-http.mjs';
import {
  buildDocxRichContent, buildOmmlTextXml, renderQrPngBytes, wisaaLogoMonoPrintPng, isMostlyLatin,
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
// Restore prose boundaries without changing single-letter algebra, powers,
// decimals or Latin scientific notation. Keep the same rule in WisaaPaper.
export function normalizeExamText(value) {
  return String(value ?? '')
    .replace(/((?:[\u0621-\u063A\u0641-\u064A][\u064B-\u065F\u0670]*){2,})(?=[0-9٠-٩۰-۹])/g, '$1 ')
    .replace(/([0-9٠-٩۰-۹])(?=(?:[\u0621-\u063A\u0641-\u064A][\u064B-\u065F\u0670]*){2,})/g, '$1 ');
}
export function canonicalAnswerText(value) {
  return normalizeExamText(value).normalize('NFKC')
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/٫/g, '.').replace(/[\u061C\u200E\u200F\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ').trim();
}
export function runXml(text, { bold = false, italic = false, underline = false, shading = '', vertAlign = '', size = 24, color = '0A1628', font = 'Arial', csFont = font, rtl = true, forceLtr = false } = {}) {
  const s = String(text ?? '');
  const isEmbeddedAr = csFont === 'Noto Naskh Arabic' || csFont === 'Noto Sans Arabic' || csFont === 'IBM Plex Sans Arabic';
  // H2-DOC-03: Isolate multi-part parenthesized Latin/alphanumeric phrases inside
  // RTL prose (e.g. "(Al-Noor High School)", "(AUTH-SCH-2026-V28)") so Word 16
  // never mirrors closing ')' to '(Word' when wrapping across lines.
  const parenLatinRe = /(\([A-Za-z0-9][^()\u0600-\u06FF]*[\s\-/:][^()\u0600-\u06FF]*[A-Za-z0-9][^()\u0600-\u06FF]*\))/g;
  if (rtl && isEmbeddedAr && parenLatinRe.test(s)) {
    const parts = s.split(parenLatinRe);
    if (parts.length > 1) return parts.map((part, idx) => part ? runXml(idx % 2 ? `\u200E${part}\u200E` : part, {
      bold, italic, underline, shading, vertAlign, size, color,
      font: idx % 2 && font === 'Noto Sans' ? 'Noto Sans' : font,
      csFont: idx % 2 && font === 'Noto Sans' ? 'Noto Sans' : csFont,
      rtl: idx % 2 ? false : rtl, forceLtr: idx % 2 ? true : forceLtr,
    }) : '').join('');
  }
  // H2-DOC-01: Never apply <w:rtl w:val="0"/> to Arabic letters or Arabic-Indic
  // digits when an embedded Arabic CS font is active (prevents ArialMT/Arial-BoldMT fallback).
  if (!rtl && isEmbeddedAr && /[\u0600-\u06FF]/.test(s)) {
    const parts = s.split(/([\u0600-\u06FF][\u0600-\u06FF\u064B-\u065F\u0670\u0640\u060C\u061B\u061F\u066A-\u066C\s]*)/gu);
    if (parts.length > 1) return parts.map((part, idx) => part ? runXml(part, {
      bold, italic, underline, shading, vertAlign, size, color, font, csFont,
      rtl: idx % 2 ? true : false, forceLtr: idx % 2 ? false : forceLtr,
    }) : '').join('');
  }
  if (font === 'Noto Sans' && isEmbeddedAr) {
    // Isolate arrows and mathematical operators absent from both Noto Arabic and
    // Noto Sans onto Cambria Math so a single '←' or '−' never cascades ArialMT.
    if (/[\u2190-\u21FF\u2200-\u22FF]/.test(s)) {
      const symParts = s.split(/([\u2190-\u21FF\u2200-\u22FF]+)/u);
      if (symParts.length > 1) return symParts.map((part, idx) => part ? runXml(part, {
        bold, italic, underline, shading, vertAlign, size, color, rtl, forceLtr,
        font: idx % 2 ? 'Cambria Math' : font, csFont: idx % 2 ? 'Cambria Math' : csFont,
      }) : '').join('');
    }
    // H2-DOC-01: Keep Arabic punctuation (، ؛ ؟) on the embedded Arabic CS font across
    // ascii/hAnsi/cs so Word 16 never falls back to ArialMT beside Western digits like (3، 5).
    if (/[\u060C\u061B\u061F]/.test(s)) {
      const arPunctParts = s.split(/([\u060C\u061B\u061F]+)/u);
      if (arPunctParts.length > 1) return arPunctParts.map((part, idx) => part ? runXml(part, {
        bold, italic, underline, shading, vertAlign, size, color,
        font: idx % 2 ? csFont : font, csFont, rtl: idx % 2 ? true : rtl, forceLtr: idx % 2 ? false : forceLtr,
      }) : '').join('');
    }
    // Pure non-Arabic prose (e.g. English stems) is 100% covered by Noto Sans;
    // keep it in one native Word text run instead of splitting at punctuation.
    if (!/[\u0600-\u06FF]/.test(s) && /[A-Za-z]/.test(s)) {
      return runXml(s, { bold, italic, underline, shading, vertAlign, size, color, font: 'Noto Sans', csFont: 'Noto Sans', rtl, forceLtr });
    }
    // These Latin/punctuation/superscript/Greek glyphs are absent from bundled
    // Arabic faces and present in both embedded Noto Sans faces. Keep Arabic
    // letters, diacritics, ordinary dots/colons/commas and directional controls together.
    const segments = s.split(/([\u0022-\u002B\u002D\u002F\u003B-\u007E\u00A1-\u00A9\u00AC\u00AE-\u00BF\u00D7\u00F7\u0391-\u03C9\u2000-\u200A\u2012-\u2027\u202F-\u204E\u2050-\u205F\u2070-\u209F]+)/u);
    // In a Latin phrase use the same embedded face for the internal spaces,
    // commas and stops. This preserves natural word spacing and editing in Word.
    // Arabic, controls, digits and the edges of the phrase retain their runs.
    for (let i = 1; i + 2 < segments.length; i += 2) {
      let end = i;
      while (end + 2 < segments.length && /[a-z]$/i.test(segments[end]) &&
             /^[.,: ]+$/.test(segments[end + 1]) && /^[a-z]/i.test(segments[end + 2])) end += 2;
      if (end === i) continue;
      segments[i] = segments.slice(i, end + 1).join('');
      segments.fill('', i + 1, end + 1);
      i = end;
    }
    if (segments.length > 1) return segments.map((segment, index) => segment ? runXml(segment, {
      bold, italic, underline, shading, vertAlign, size, color, rtl, forceLtr,
      font: index % 2 ? 'Noto Sans' : font, csFont: index % 2 ? 'Noto Sans' : csFont,
    }) : '').join('');
  }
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
        const idx = ++imgSeq, svgRid = `rIdImgSvg${idx}`;
        const svgBytes = new TextEncoder().encode(svgStr.startsWith('<?xml') ? svgStr : XML_DECL + '\n' + svgStr);
        const isWisaaLogo = svgStr === WISAA_MONO_PRINT_SVG || (svgStr.includes('وِساع') && svgStr.includes('viewBox="0 0 132 40"'));
        // Never replace a curricular SVG with an unrelated fallback diagram.
        // The browser can supply its actual raster. Otherwise the native SVG
        // is the primary image as well as the Office SVG extension.
        const actualFallback = fallbackPng || (isWisaaLogo ? wisaaLogoMonoPrintPng() : null);
        const pngRid = actualFallback ? `rIdImgPng${idx}` : svgRid;
        if (actualFallback) items.push({rId: pngRid, partName: `word/media/img${idx}-fb.png`, content: actualFallback, ext: 'png'});
        items.push({rId: svgRid, partName: `word/media/img${idx}.svg`, content: svgBytes, ext: 'svg'});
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
  const spacingLine = lineSpacing ? ` w:line="${safeInt(lineSpacing, 276, 20, 2400)}" w:lineRule="${['exact','atLeast'].includes(opts.lineRule) ? opts.lineRule : 'auto'}"` : '';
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
    const renderPlain = seg => {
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
    // Only unambiguous numeric powers; do not infer math from words or
    // reinterpret dates, identifiers, spreadsheet formulas or chemistry.
    const renderRichSeg = seg => {
      if (enableOmml && !/[\[\]^]|https?:|^\s*=/i.test(seg) && /[×÷+−]|\s-\s/.test(seg)) {
        let result='',position=0;
        for(const expr of seg.matchAll(/(?<![\p{L}\p{N}_./^٫])(?:[(][ \t]{0,3})?[0-9٠-٩]{1,10}(?:[.٫][0-9٠-٩]{1,6})?(?:[)]?[ \t]{0,4}[×÷+−=-][ \t]{0,4}[(]?[0-9٠-٩]{1,10}(?:[.٫][0-9٠-٩]{1,6})?){1,10}[)]?(?![\p{L}\p{N}_/^٫]|\.\d)/gu)){
          if (!/[÷−()]|\s-\s/.test(expr[0]) || expr[0].split('(').length!==expr[0].split(')').length)continue;
          const exprTxt = expr[0];
          const hasWestern = /[0-9]/.test(exprTxt) && !/[\u0660-\u0669]/.test(exprTxt);
          const exprXml = hasWestern
            ? runXml(rtl ? `\u200E${exprTxt}\u200E` : exprTxt, { bold, italic, underline, shading: runShading, size: sz, color: col, font: f, csFont: f, rtl: false, forceLtr: true })
            : runXml(exprTxt, { bold, italic, underline, shading: runShading, size: sz, color: col, font: f, csFont: cf, rtl: true });
          result+=renderPlain(seg.slice(position,expr.index))+exprXml;
          position=expr.index+exprTxt.length;
        }
        if(position)return result+renderPlain(seg.slice(position));
      }
      if (!enableOmml || !seg.includes('^') || /https?:|[A-Za-zμµ_]|[\[\]]|^\s*=/i.test(seg)) return renderPlain(seg);
      const math = t => t ? buildOmmlTextXml(t,{size:sz,bold,color:col,upright:true,csFont:cf}).slice(9,-10) : '';
      let from=0,xml='';
      for (const power of seg.matchAll(/(?<![\p{L}\p{N}_./^٫])([0-9٠-٩]{1,12}(?:[.٫][0-9٠-٩]{1,9})?(?:\^[-−+]?[0-9٠-٩]{1,4})?(?:[ \t]{0,6}[×÷+−=-][ \t]{0,6}[0-9٠-٩]{1,12}(?:[.٫][0-9٠-٩]{1,9})?(?:\^[-−+]?[0-9٠-٩]{1,4})?){0,12})(?![\p{L}\p{N}_/^٫]|\.\d)/gu)) {
        if (!power[0].includes('^')) continue;
        if(from<power.index)xml+=renderPlain(seg.slice(from,power.index));
        let end=0;
        xml+='<m:oMath>';
        for(const part of power[0].matchAll(/([0-9٠-٩]+(?:[.٫][0-9٠-٩]+)?)\^([-−+]?[0-9٠-٩]+)/g)){
          xml+=math(power[0].slice(end,part.index))+'<m:sSup><m:e>'+math(part[1])+'</m:e><m:sup>'+math(part[2].replace('-','−'))+'</m:sup></m:sSup>';
          end=part.index+part[0].length;
        }
        xml+=math(power[0].slice(end))+'</m:oMath>';
        from=power.index+power[0].length;
      }
      return xml+renderPlain(seg.slice(from));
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
  return `<w:p><w:pPr>`
    + `${keepNext ? '<w:keepNext/>' : ''}${keepLines ? '<w:keepLines/>' : ''}${pageBreakBefore ? '<w:pageBreakBefore/>' : ''}`
    + `${pBdr}${shdXml}${bidiXml}${spacingXml}${indXml}<w:jc w:val="${jc}"/>`
    + `</w:pPr>${innerRuns}</w:p>`;
}

/** Genuine ruled handwriting space lines (bottom+between bordered paragraphs with comfortable ~6.5mm height). */
export function docxWritingLines(count = 3, { rtl = true, color = '94A3B8', spacingBefore = 200, spacingAfter = 80, indentStart = 200, val = 'dotted', font = 'Arial', csFont = font, size = 21, lineSpacing = null, lineRule = 'auto', keepLinesTogether = true, keepWithNext = false } = {}) {
  const n = Math.max(1, Math.min(24, Math.round(Number(count) || 3)));
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push(docxParagraph('', {
      rtl, size, font, csFont, spacingBefore, spacingAfter, indentStart,
      ...(lineSpacing ? { lineSpacing, lineRule } : {}),
      keepNext: (keepLinesTogether && n <= 8 && i < n - 1) || keepWithNext,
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
  // Independent minimums distort very wide/tall illustrations. The source
  // aspect ratio wins; bounds remain maxima in every question layout.
  return { widthMm: Math.max(.1, Math.round(w * 100) / 100), heightMm: Math.max(.1, Math.round(h * 100) / 100) };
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
    font = 'Arial', csFont = font, explicitCellBorders = false,
    lineSpacing = null, lineRule = 'auto', paragraphSpacingBefore = 20, paragraphSpacingAfter = 20,
  } = opts;
  const hdrs = Array.isArray(headers) ? headers : [];
  const bodyRows = Array.isArray(rows) ? rows : [];
  if (bodyRows.length > 5000) limitErr('docx_too_many_rows', 'عدد صفوف الجدول يتجاوز الحد المسموح (5000 صف).');
  const colCount = Math.max(1, hdrs.length, Array.isArray(colWidths) ? colWidths.length : 0, ...bodyRows.map(r => (Array.isArray(r) ? r.length : 0)));
  if (colCount > 20) limitErr('docx_too_many_cols', 'عدد أعمدة الجدول يتجاوز الحد المسموح (20 عمودًا).');
  if (colCount * (bodyRows.length + (hdrs.length ? 1 : 0)) > 50000) limitErr('docx_too_many_cells', 'عدد خلايا الجدول يتجاوز الحد المسموح (50000 خلية).');

  const tblW = safeInt(width, A4_SHORT - 2268, 500, 30000);
  const widths = computeColumnWidths(hdrs, bodyRows, colCount, tblW, colWidths);
  const defaultAlign = align || (rtl ? 'right' : 'left');

  const tc = (content, colIdx, fill, vAlign = 'center', span = 1) => {
    const sp = Math.max(1, Math.min(colCount - colIdx, span));
    let w = 0;
    for (let k = 0; k < sp; k++) w += widths[colIdx + k];
    return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>`
      + (sp > 1 ? `<w:gridSpan w:val="${sp}"/>` : '')
      + (explicitCellBorders && borders ? `<w:tcBorders>${SIDES4.map(side => `<w:${side} w:val="single" w:sz="${safeInt(insideBorderSz, 4, 2, 24)}" w:color="${safeColor(borderColor, 'CBD5E1')}"/>`).join('')}</w:tcBorders>` : '')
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
      spacingBefore: paragraphSpacingBefore,
      spacingAfter: paragraphSpacingAfter,
      lineSpacing, lineRule,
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
    const rowKeepNext = (opts.keepLastRows > 0 && rIdx >= bodyRows.length - opts.keepLastRows) || (keepTogether && rIdx < bodyRows.length - 1) || (keepWithNext && rIdx === bodyRows.length - 1);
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
  // A missing value inherits TableNormal. In an Arabic document that would
  // reverse a nested English option row even when its paragraphs are LTR.
  const bidiTbl = rtl ? '<w:bidiVisual/>' : '<w:bidiVisual w:val="0"/>';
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
  return `<w:rPr><w:rFonts w:ascii="${xmlEsc(f)}" w:hAnsi="${xmlEsc(f)}" w:cs="${xmlEsc(cf)}"/>${o.bold ? '<w:b/><w:bCs/>' : ''}<w:color w:val="${safeColor(o.color,'111111')}"/><w:sz w:val="${o.size}"/><w:szCs w:val="${o.size}"/>${rt}</w:rPr>`;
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

function emptyHeaderXml(badgeText = '', rtlSection = true, { font = 'Arial', csFont = font, monochrome = false } = {}) {
  const inner = badgeText
    ? docxParagraph(badgeText, { bold: true, size: 16, color: monochrome ? '111111' : 'DC2626', font, csFont, spacingBefore: 0, spacingAfter: 0, align: 'center', rtl: rtlSection, forceLtr: !rtlSection, enableOmml: false })
    : '<w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr></w:p>';
  return XML_DECL + `<w:hdr xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:m="${NS_M}">${inner}</w:hdr>`;
}

function headerXml(text, rtlSection = true, { font = 'Arial', csFont = font, keyBadge = '', monochrome = false, continuation = false } = {}) {
  const base = { size: 17, color: monochrome ? '333333' : '334155', font, csFont, spacingAfter: 40, align: 'center', rtl: rtlSection, forceLtr: !rtlSection, borderBottom: { color: monochrome ? 'D1D1D1' : 'CBD5E1', sz: 4, val: 'single' }, enableOmml: false };
  const pXml = continuation
    ? docxParagraph('', {...base, rawRunXml: runXml(text, base) + (keyBadge ? runXml(' · ' + keyBadge, {...base,bold:true}) : '') + runXml(rtlSection ? ' · الصفحة ' : ' · Page ',base) + fieldRuns('PAGE','2',base), rich:false})
    : keyBadge
    ? docxParagraph('', { ...base, runs: [{ text }, { text: '  ·  ', color: monochrome ? '999999' : '94A3B8' }, { text: keyBadge, bold: true, color: monochrome ? '111111' : 'DC2626' }] })
    : docxParagraph(text, base);
  return XML_DECL + `<w:hdr xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:m="${NS_M}">${pXml}</w:hdr>`;
}

const sectionPageField = index => `PAGEREF WisaaFormEnd${safeInt(index, 0, 0, 500) + 1} \\h`;

function footerXml(note, { saudi = false, isLtr = false, perFormSections = false, sectionIndex = 0, font = 'Arial', csFont = font, isKey = false, monochrome = false, pageNumbersOnly = false, renderedPageCount } = {}) {
  const enF = pageNumbersOnly || (saudi && isLtr), ro = { size: 17, color: monochrome ? '333333' : '334155', font, csFont, rtl: !enF, forceLtr: enF };
  const totalFld = perFormSections ? sectionPageField(sectionIndex) : 'NUMPAGES';
  // Word-compatible page fields remain; a conditional continuation field is not
  // portable across DOCX readers and can appear on the final page after refresh.
  const contXml = '';
  const p = `<w:p><w:pPr>${enF ? '<w:bidi w:val="0"/>' : '<w:bidi/>'}<w:spacing w:before="20" w:after="0"/><w:jc w:val="center"/></w:pPr>`
    + (pageNumbersOnly ? '' : runXml(enF ? 'Page ' : (saudi ? 'الصفحة ' : 'صفحة '), ro)) + fieldRuns('PAGE', '1', ro) + runXml(pageNumbersOnly ? ' / ' : enF ? ' of ' : ' من ', ro) + fieldRuns(totalFld, !perFormSections && Number.isSafeInteger(renderedPageCount) && renderedPageCount > 0 && renderedPageCount <= 500 ? String(renderedPageCount) : '—', ro) + contXml + `</w:p>`;
  if (pageNumbersOnly) return XML_DECL + `<w:ftr xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:m="${NS_M}">${p}</w:ftr>`;
  const nOpts = { size: saudi ? 15 : 16, color: monochrome ? (isKey ? '111111' : '666666') : saudi ? (isKey ? 'DC2626' : '64748B') : '475569', font, csFont, spacingBefore: saudi ? 16 : 0, spacingAfter: 0, align: 'center', enableOmml: false };
  const noteP = Array.isArray(note) ? docxParagraph('', { ...nOpts, runs: monochrome ? note.map(run => ({...run, color: nOpts.color})) : note }) : (note ? docxParagraph(note, { ...nOpts, bold: saudi && isKey }) : '');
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

const EMBEDDED_FONT_KEYS = {
  'Sakkal Majalla': ['61F1C7BA-3E91-4CA8-BA5A-2A41D8F6BE10', '8901C1D0-2E51-4A4B-9831-A56F975E91D2'],
  'Noto Sans Arabic': ['9BC6B40C-4756-4FC8-9A0E-9E93B8909241', '62637D9E-7B47-45EC-AB5D-539C5D4CFBA2'],
  'Noto Naskh Arabic': ['38BCBBD8-3592-44AB-9428-DAC00E365A27', '075CC798-4AEB-43EC-8D8C-BA2FC4DF514F'],
  'IBM Plex Sans Arabic': ['4A71E3B2-9C15-4D82-A53E-6B90F12E8C41', '7D29B6F4-5E81-4A19-8C0D-3E74A219B563'],
  'Noto Sans': ['1C338204-334C-4F96-BED8-93312AD411D8', '0A8F74EE-BA6B-4D9C-A3C8-E802B71A7312'],
};

function readTtfOs2Meta(bytes, family) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint16(4);
  for (let i = 0; i < count; i++) {
    const at = 12 + i * 16;
    if (String.fromCharCode(...bytes.subarray(at, at + 4)) !== 'OS/2') continue;
    const off = view.getUint32(at + 8), len = view.getUint32(at + 12);
    const hex32 = n => (n >>> 0).toString(16).toUpperCase().padStart(8, '0');
    const panose = len >= 42 ? [...bytes.subarray(off + 32, off + 42)].map(b => b.toString(16).toUpperCase().padStart(2, '0')).join('') : '';
    const usb = len >= 58 ? [0, 4, 8, 12].map(d => view.getUint32(off + 42 + d)) : [0, 0, 0, 0];
    const csb = len >= 86 ? [view.getUint32(off + 78), view.getUint32(off + 82)] : [0, 0];
    const isArabic = Boolean((csb[0] & 0x40) || (usb[0] & 0x2000) || /Arabic|Majalla|Naskh/i.test(family));
    return {
      panose,
      charset: isArabic ? 'B2' : '00',
      familyVal: isArabic ? 'auto' : 'swiss',
      usb: usb.map(hex32),
      csb: csb.map(hex32),
    };
  }
  const isArabic = /Arabic|Majalla|Naskh/i.test(family);
  return { panose: '', charset: isArabic ? 'B2' : '00', familyVal: isArabic ? 'auto' : 'swiss', usb: null, csb: null };
}

function assetErr(code, message, messageAr) {
  const error = new Error(message); error.code = code; error.messageAr = messageAr; throw error;
}

// Only licensed, family-verified assets supplied by the server are accepted.
// Assets are not read from user print options, fetched, subsetted or modified.
function validateEmbeddableFont(bytes, family, style) {
  const invalid = () => assetErr('docx_font_asset_invalid', `Invalid ${family} ${style} font asset.`, 'تعذّر التحقق من ملف خط الطباعة.');
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 128 || bytes.byteLength > 2 * 1024 * 1024) invalid();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0) !== 0x00010000) invalid();
  const count = view.getUint16(4), tables = new Map();
  if (!count || count > 128 || 12 + count * 16 > bytes.length) invalid();
  for (let i = 0; i < count; i++) {
    const at = 12 + i * 16, tag = String.fromCharCode(...bytes.subarray(at, at + 4));
    const offset = view.getUint32(at + 8), length = view.getUint32(at + 12);
    if (offset < 12 + count * 16 || offset + length > bytes.length || tables.has(tag)) invalid();
    tables.set(tag, { offset, length });
  }
  const os2 = tables.get('OS/2'), names = tables.get('name');
  if (!os2 || os2.length < 64 || !names || names.length < 6) invalid();
  // OpenType OS/2 fsType: retain the vendor's permissions unchanged. Editable
  // documents require installable (0) or editable (8) embedding. Full embedding
  // also respects no-subsetting (0x0100); bitmap-only/restricted assets fail.
  // https://learn.microsoft.com/en-us/typography/opentype/spec/os2#fstype
  const embeddingFlags = view.getUint16(os2.offset + 8), usage = embeddingFlags & 0x000F;
  if (![0, 8].includes(usage) || (embeddingFlags & ~0x0108) !== 0) assetErr('docx_font_embedding_restricted', `Editable embedding is not permitted for the supplied ${family} asset.`, 'ملف الخط المرسل لا يسمح بالتضمين داخل مستند قابل للتحرير.');
  const weight = view.getUint16(os2.offset + 4);
  if (style === 'regular' ? weight < 300 || weight > 500 : weight < 600 || weight > 800) invalid();
  const nameCount = view.getUint16(names.offset + 2), strings = names.offset + view.getUint16(names.offset + 4);
  if (6 + nameCount * 12 > names.length || strings > names.offset + names.length) invalid();
  const families = [];
  for (let i = 0; i < nameCount; i++) {
    const at = names.offset + 6 + i * 12, platform = view.getUint16(at), id = view.getUint16(at + 6);
    const length = view.getUint16(at + 8), start = strings + view.getUint16(at + 10);
    if (start + length > names.offset + names.length) invalid();
    if ((platform === 0 || platform === 3) && (id === 1 || id === 16)) {
      if (length % 2) invalid();
      let name = ''; for (let j = 0; j < length; j += 2) name += String.fromCharCode(view.getUint16(start + j));
      families.push(name);
    }
  }
  if (!families.includes(family)) invalid();
  return bytes;
}

// Public validator shared by provisioning and runtime font-status checks.
// It validates the original asset and never accepts font bytes from print options.
export function validateExamFontAsset(bytes, family, style) {
  return validateEmbeddableFont(bytes, family, style);
}

function embeddedFontsPackage(bodyXml, font, csFont, assets, required) {
  const selected = new Set([font, csFont]);
  // Merged resource sheets may use both approved Arabic families. Retain each
  // actual family once in the final package, not once per resource.
  for (const run of String(bodyXml || '').matchAll(/<w:rFonts\b[^>]*\/>/g)) {
    for (const family of Object.keys(EMBEDDED_FONT_KEYS)) if (run[0].includes(`="${family}"`)) selected.add(family);
  }
  const families = [...selected].filter(family => Object.hasOwn(EMBEDDED_FONT_KEYS, family)).sort();
  const files = [], entries = [], rels = [];
  for (const family of families) {
    const pair = assets && Object.hasOwn(assets, family) ? assets[family] : null;
    if (!pair && !required) continue; // Legacy name-only fixtures remain valid.
    if (!pair?.regular || !pair?.bold) assetErr(family === 'Sakkal Majalla' ? 'missing_exam_font' : 'docx_font_asset_missing', `Missing ${family} regular/bold font assets.`, family === 'Sakkal Majalla' ? 'لم تتوفر ملفات سكال مجلة المرخصة للطباعة؛ لم يُستبدل الخط تلقائيًا.' : 'لم تتوفر ملفات خط الطباعة كاملة.');
    const embedded = [];
    for (const [index, style] of ['regular', 'bold'].entries()) {
      const source = validateEmbeddableFont(pair[style], family, style);
      const guid = EMBEDDED_FONT_KEYS[family][index];
      // ISO/IEC 29500 §17.8.1 uses the reversed GUID octets for the first
      // 32 bytes of an ODTTF part. Stable package keys preserve deterministic
      // output. The original licensed font buffer is never changed.
      const key = guid.replace(/-/g, '').match(/../g).map(hex => parseInt(hex, 16)).reverse();
      const content = new Uint8Array(source);
      for (let i = 0; i < 32; i++) content[i] ^= key[i % 16];
      const stem = family.toLowerCase().replace(/ /g, '-'), file = `${stem}-${style}.odttf`, id = `rIdFont${files.length + 1}`;
      files.push({ name: `word/fonts/${file}`, content });
      rels.push(`<Relationship Id="${id}" Type="${NS_R}/font" Target="fonts/${file}"/>`);
      embedded.push(`<w:embed${index ? 'Bold' : 'Regular'} r:id="${id}" w:fontKey="{${guid}}" w:subsetted="false"/>`);
    }
    const meta = readTtfOs2Meta(pair.regular, family);
    const metaXml = (meta.panose ? `<w:panose1 w:val="${meta.panose}"/>` : '')
      + `<w:charset w:val="${meta.charset}"/>`
      + `<w:family w:val="${meta.familyVal}"/>`
      + `<w:pitch w:val="variable"/>`
      + (meta.usb && meta.csb ? `<w:sig w:usb0="${meta.usb[0]}" w:usb1="${meta.usb[1]}" w:usb2="${meta.usb[2]}" w:usb3="${meta.usb[3]}" w:csb0="${meta.csb[0]}" w:csb1="${meta.csb[1]}"/>` : '');
    entries.push(`<w:font w:name="${xmlEsc(family)}">${metaXml}${embedded.join('')}</w:font>`);
  }
  if (!files.length) return { files, embedded: false };
  files.unshift(
    { name: 'word/fontTable.xml', content: XML_DECL + `<w:fonts xmlns:w="${NS_W}" xmlns:r="${NS_R}">${entries.join('')}</w:fonts>` },
    { name: 'word/_rels/fontTable.xml.rels', content: XML_DECL + `<Relationships xmlns="${NS_PKG_REL}">${rels.join('')}</Relationships>` },
  );
  return { files, embedded: true };
}

function settingsXml(rtlSection = true, embeddedFonts = false) {
  return XML_DECL + `<w:settings xmlns:w="${NS_W}">`
    + `<w:zoom w:percent="100"/>`
    + (embeddedFonts ? '<w:embedTrueTypeFonts/><w:embedSystemFonts/><w:saveSubsetFonts w:val="false"/>' : '')
    + `<w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/>`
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

function coreXml({ title, subject, creator, created, description, rtlSection = true }) {
  return XML_DECL + `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">`
    + `<dc:title>${xmlEsc(title)}</dc:title>`
    + (subject ? `<dc:subject>${xmlEsc(subject)}</dc:subject>` : '')
    + (description ? `<dc:description>${xmlEsc(description)}</dc:description>` : '')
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
function monochromeWordXml(xml) {
  const neutral = hex => {
    const rgb = [0, 2, 4].map(offset => parseInt(hex.slice(offset, offset + 2), 16));
    const gray = Math.floor((299 * rgb[0] + 587 * rgb[1] + 114 * rgb[2] + 500) / 1000).toString(16).padStart(2, '0').toUpperCase();
    return gray.repeat(3);
  };
  // Apply the final print policy to visual attributes only. This also covers
  // table, math and paragraph helpers whose own default palette is coloured.
  return String(xml).replace(/<w:[^>]+>/g, tag => {
    let result = tag.replace(/\bw:(color|fill)="([0-9a-f]{6})"/gi, (_match, attribute, hex) => `w:${attribute}="${neutral(hex)}"`);
    if (/^<w:color\b/.test(result)) result = result.replace(/\bw:val="([0-9a-f]{6})"/gi, (_match, hex) => `w:val="${neutral(hex)}"`);
    return result.replace(/\s+w:theme(?:Color|Fill|Tint|Shade|FillTint|FillShade)="[^"]*"/g, '');
  }).replace(/<a:srgbClr\b[^>]*>/g, tag => tag.replace(/\bval="([0-9a-f]{6})"/gi, (_match, hex) => `val="${neutral(hex)}"`));
}

export function buildDocxPackage(bodyXml, opts = {}) {
  const {
    title = 'مستند وِساع', subject = '', creator = 'منصة وِساع', orientation = 'portrait',
    margins = 1020, headerDist = 520, footerDist = 520, borderSpace = 24, differentFirstPage = false,
    headerText = title, footerNote = '', headerFooter = true, pageNumbers = true, pageBorder = false,
    font = 'Arial', csFont = 'Arial', createdAt = '', issuedAt = '', vAlign = '', media = null, rtlSection = true, isLtr = false,
    perFormSections = false, firstHeaderBadge = '', headerKeyBadge = '', isKey = false, sectionLabels = [], monochrome = false, minimalRunningMatter = false, continuationHeaders = false, renderedPageCount,
    fontAssets = null, requireEmbeddedFonts = false,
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
  const fontPackage = embeddedFontsPackage(bodyXml, f, cf, fontAssets, requireEmbeddedFonts === true);
  const withHF = headerFooter !== false;
  const diffFirst = withHF && !!differentFirstPage;
  const mediaItems = Array.isArray(media?.items) ? media.items : [];
  const hasPng = mediaItems.some(it => it.ext === 'png');
  const hasJpeg = mediaItems.some(it => it.ext === 'jpeg');
  const hasSvg = mediaItems.some(it => it.ext === 'svg');

  const pgSzFor = isLand => (isLand
    ? `<w:pgSz w:w="${A4_LONG}" w:h="${A4_SHORT}" w:orient="landscape"/>`
    : `<w:pgSz w:w="${A4_SHORT}" w:h="${A4_LONG}"/>`);
  const pgSz = pgSzFor(landscape);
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
  const hasOrientBreaks = !perFormSections && /<!--WISAA_SECT_[LP]-->/.test(String(bodyXml || ''));
  const segments = perFormSections ? String(bodyXml || '').split('<!--WISAA_FORM_SECTPR-->') : [bodyXml];
  const distinctHF = withHF && segments.length > 1 && Array.isArray(sectionLabels) && sectionLabels.length === segments.length;
  const sectionPr = i => !distinctHF || i === 0 ? sectPr : sectPr.replace('rIdHeader1', 'rIdHeaderS'+i).replace(/rIdFooter[12]/g, 'rIdFooterS'+i);
  let finalBodyXml = '';
  let trailingSectPr = sectionPr(segments.length - 1);
  if (hasOrientBreaks) {
    const orientChunks = [];
    let curLand = landscape, buf = '';
    for (const part of String(bodyXml || '').split(/(<!--WISAA_SECT_[LP]-->)/g)) {
      if (part === '<!--WISAA_SECT_L-->' || part === '<!--WISAA_SECT_P-->') {
        orientChunks.push({ xml: buf, land: curLand });
        buf = '';
        curLand = part === '<!--WISAA_SECT_L-->';
      } else buf += part;
    }
    orientChunks.push({ xml: buf, land: curLand });
    const sectForLand = isLand => sectPr.replace(pgSz, pgSzFor(isLand));
    finalBodyXml = orientChunks.map((c, idx) => c.xml + (idx < orientChunks.length - 1 ? `<w:p><w:pPr>${sectForLand(c.land)}</w:pPr></w:p>` : '')).join('');
    trailingSectPr = sectForLand(orientChunks[orientChunks.length - 1].land);
  } else {
    finalBodyXml = segments.map((segment, i) => {
      // PAGEREF is supported by both Word and LibreOffice, unlike SECTIONPAGES.
      // Anchor inside the existing last paragraph: no extra page or blank row.
      if (perFormSections) {
        const end = segment.lastIndexOf('</w:p>');
        const mark = `<w:bookmarkStart w:id="${9000 + i}" w:name="WisaaFormEnd${i + 1}"/><w:bookmarkEnd w:id="${9000 + i}"/>`;
        segment = end >= 0 ? segment.slice(0, end) + mark + segment.slice(end) : segment + `<w:p>${mark}</w:p>`;
      }
      return segment + (i < segments.length - 1 ? `<w:p><w:pPr>${sectionPr(i)}</w:pPr></w:p>` : '');
    }).join('');
  }
  const extraSections = distinctHF ? sectionLabels.slice(1).map((label,i)=>({i:i+1,label:String(label)})) : [];

  const documentXml = XML_DECL
    + `<w:document xmlns:w="${NS_W}" xmlns:r="${NS_R}" xmlns:m="${NS_M}" xmlns:wp="${NS_WP}" xmlns:a="${NS_A}" xmlns:pic="${NS_PIC}"><w:body>`
    + finalBodyXml
    + trailingSectPr
    + `</w:body></w:document>`;

  const WML_CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
  const overrides = [
    ['/word/document.xml', `${WML_CT}document.main+xml`],
    ['/word/styles.xml', `${WML_CT}styles+xml`],
    ['/word/settings.xml', `${WML_CT}settings+xml`],
    ...(fontPackage.embedded ? [['/word/fontTable.xml', `${WML_CT}fontTable+xml`]] : []),
    ...(withHF ? [
      ['/word/header1.xml', `${WML_CT}header+xml`],
      ...(diffFirst ? [['/word/header2.xml', `${WML_CT}header+xml`]] : []),
      ['/word/footer1.xml', `${WML_CT}footer+xml`],
      ...(diffFirst ? [['/word/footer2.xml', `${WML_CT}footer+xml`]] : []),
    ] : []),
    ...extraSections.flatMap(({i})=>[[`/word/header-s${i}.xml`, `${WML_CT}header+xml`],[`/word/footer-s${i}.xml`, `${WML_CT}footer+xml`]]),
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
    + (fontPackage.embedded ? '<Default Extension="odttf" ContentType="application/vnd.openxmlformats-officedocument.obfuscatedFont"/>' : '')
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
    + (fontPackage.embedded ? rel('rIdFontTable', `${REL_O}fontTable`, 'fontTable.xml') : '')
    + (withHF ? rel('rIdHeader1', `${REL_O}header`, 'header1.xml')
      + (diffFirst ? rel('rIdHeader2', `${REL_O}header`, 'header2.xml') : '')
      + rel('rIdFooter1', `${REL_O}footer`, 'footer1.xml')
      + (diffFirst ? rel('rIdFooter2', `${REL_O}footer`, 'footer2.xml') : '') : '')
    + extraSections.map(({i})=>rel('rIdHeaderS'+i,`${REL_O}header`,`header-s${i}.xml`)+rel('rIdFooterS'+i,`${REL_O}footer`,`footer-s${i}.xml`)).join('')
    + mediaRels + `</Relationships>`;

  const files = [
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: relsXml },
    { name: 'docProps/core.xml', content: coreXml({ description:opts.description, title, subject, creator, created: isoCreated(createdAt, issuedAt), rtlSection }) },
    { name: 'docProps/app.xml', content: appXml() },
    { name: 'word/_rels/document.xml.rels', content: wordRelsXml },
    { name: 'word/document.xml', content: documentXml },
    { name: 'word/styles.xml', content: stylesXml({ font: f, csFont: cf, rtlSection }) },
    { name: 'word/settings.xml', content: settingsXml(rtlSection, fontPackage.embedded) },
    ...fontPackage.files,
  ];
  if (withHF) {
    const sectionNote = minimalRunningMatter ? '' : distinctHF ? [footerNote,sectionLabels[0]].filter(Boolean).join(' · ') : footerNote;
    const sectionHeader = distinctHF ? [headerText,sectionLabels[0]].filter(Boolean).join(' · ') : headerText;
    const ftrXml = pageNumbers ? footerXml(sectionNote, { saudi: diffFirst, isLtr, perFormSections, font: f, csFont: cf, isKey, monochrome, pageNumbersOnly: minimalRunningMatter, renderedPageCount }) : (XML_DECL + `<w:ftr xmlns:w="${NS_W}" xmlns:r="${NS_R}">${docxParagraph(sectionNote, { size: 16, color: monochrome ? '666666' : '475569', font: f, csFont: cf, spacingAfter: 0, align: 'center', enableOmml: false })}</w:ftr>`);
    files.push({ name: 'word/header1.xml', content: minimalRunningMatter && !continuationHeaders ? emptyHeaderXml('', rtlSection, { font: f, csFont: cf, monochrome }) : headerXml(sectionHeader, rtlSection, { font: f, csFont: cf, keyBadge: headerKeyBadge, monochrome, continuation:continuationHeaders }) });
    if (diffFirst) files.push({ name: 'word/header2.xml', content: emptyHeaderXml(firstHeaderBadge, rtlSection, { font: f, csFont: cf, monochrome }) });
    files.push({ name: 'word/footer1.xml', content: ftrXml });
    if (diffFirst) files.push({ name: 'word/footer2.xml', content: ftrXml });
  }
  for (const {i,label} of extraSections) {
    files.push({name:`word/header-s${i}.xml`,content:minimalRunningMatter && !continuationHeaders ? emptyHeaderXml('',rtlSection,{font:f,csFont:cf,monochrome}) : headerXml([headerText,label].filter(Boolean).join(' · '),rtlSection,{font:f,csFont:cf,keyBadge:headerKeyBadge,monochrome,continuation:continuationHeaders})});
    files.push({name:`word/footer-s${i}.xml`,content:footerXml(minimalRunningMatter ? '' : [footerNote,label].filter(Boolean).join(' · '),{saudi:diffFirst,isLtr,perFormSections,sectionIndex:i,font:f,csFont:cf,isKey,monochrome,pageNumbersOnly:minimalRunningMatter})});
  }
  for (const it of mediaItems) {
    files.push({ name: it.partName, content: it.content });
  }
  if (monochrome) for (const file of files) {
    if (/^word\/.*\.xml$/.test(file.name) && typeof file.content === 'string') file.content = monochromeWordXml(file.content);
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

function qrCardTable(mediaReg, usable, url, label, sizeMm = 24, fOpts = {}) {
  const drw = mediaReg.addQr(url, { sizeMm, alt: 'رمز QR للتحقق' });
  return docxTable([], [[
    { xml: docxParagraph(label, { ...fOpts, bold: true, size: 20, spacingAfter: 40 }) + docxParagraph(url, { ...fOpts, size: 18, color: '1D4ED8', rtl: false, align: 'left', spacingAfter: 0, enableOmml: false }) },
    { xml: docxParagraph('', { rawRunXml: drw, align: 'center', spacingAfter: 0 }), vAlign: 'center' },
  ]], { width: usable, ...fOpts, borders: true, borderColor: 'CBD5E1', colWidths: [4.2, 1.3], repeatHeader: false, zebra: false, cellPadV: 80, cellPadH: 100 });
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
  evidenceQrs = [],
  media = null,
  font = '',
  csFont = '',
  fontAssets = null,
  requireEmbeddedFonts = false,
  schoolTemplate = null,
  templateAuthorizationRef = '',
  logoDataUrl = '',
  simulationOnly = false,
} = {}) {
  const landscape = orientation === 'landscape';
  const usableFor = isLand => (isLand ? A4_LONG : A4_SHORT) - 2 * 1020;
  const usable = usableFor(landscape);
  const effCsFont = csFont || (fontAssets && ['Noto Naskh Arabic', 'Noto Sans Arabic', 'IBM Plex Sans Arabic', 'Sakkal Majalla'].find(k => Object.hasOwn(fontAssets, k))) || 'Arial';
  const effFont = font || (fontAssets && Object.hasOwn(fontAssets, 'Noto Sans') ? 'Noto Sans' : effCsFont);
  const fOpts = { font: effFont, csFont: effCsFont };
  const mediaReg = media || createDocxMediaRegistry();
  const bodyParts = [];

  if (Array.isArray(pages) && pages.length) {
    if (pages.length > 500) limitErr('docx_too_many_pages', 'عدد الصفحات يتجاوز الحد المسموح (500 صفحة).');
    bodyParts.push(pagesToBodyXml(pages, { tableWidth: usable, media: mediaReg }));
  } else {
    if (Array.isArray(sections) && sections.length > 100) limitErr('docx_too_many_sections', 'عدد الأقسام يتجاوز الحد المسموح (100 قسم).');
    if (Array.isArray(tables) && tables.length > 20) limitErr('docx_too_many_tables', 'عدد الجداول يتجاوز الحد المسموح (20 جدولًا).');

    const tpl = schoolTemplate && typeof schoolTemplate === 'object' ? schoolTemplate : null;
    const rawLogo = String(logoDataUrl || (tpl?.authorized !== false ? tpl?.logoDataUrl : '') || '').trim();
    let schoolLogoRun = '';
    if (rawLogo) {
      if (rawLogo.length > 700000 || !LOGO_DATA_URL_RE.test(rawLogo)) {
        if (/^data:image\//i.test(rawLogo)) throw new WisaaError(422, 'print_image_logo_unsupported', 'شعار المدرسة يجب أن يكون بصيغة PNG أو JPEG وبحجم لا يتجاوز 700 كيلوبايت.');
      } else {
        const parsed = printRaster(rawLogo, { maxW: 26, maxH: 18 });
        if (!parsed) throw new WisaaError(422, 'print_image_logo_unsupported', 'تعذّر قراءة شعار المدرسة؛ أعد إرفاقه بصيغة PNG أو JPEG.');
        schoolLogoRun = mediaReg.addImage(parsed.bytes, { ext: parsed.ext, widthMm: parsed.widthMm, heightMm: parsed.heightMm, name: 'school-report-logo', alt: 'شعار المدرسة المأذون' });
      }
    }
    const headerLines = [];
    if (tpl?.authorized === true) {
      if (tpl.ministry === true && tpl.ministryAuthorized === true && tpl.gov2) headerLines.push(docxParagraph(String(tpl.gov2), { ...fOpts, bold: true, size: 20, color: '334155', spacingAfter: 20, enableOmml: false }));
      if (tpl.eduDir) headerLines.push(docxParagraph(String(tpl.eduDir), { ...fOpts, size: 19, color: '334155', spacingAfter: 20, enableOmml: false }));
      if (tpl.schoolName) headerLines.push(docxParagraph(String(tpl.schoolName), { ...fOpts, bold: true, size: 22, color: '0A1628', spacingAfter: 30, enableOmml: false }));
    }
    const titleBlock = headerLines.join('')
      + docxParagraph(title, { ...fOpts, bold: true, size: 32, color: '0A1628', keepNext: true, spacingAfter: 40 })
      + (subtitle ? docxParagraph(subtitle, { ...fOpts, size: 22, color: '475569', spacingAfter: 0 }) : '');
    const rightLogoRun = schoolLogoRun || (brandLogoSvg ? mediaReg.addSvg(brandLogoSvg, { widthMm: 36, heightMm: 10.9, name: 'wisaa-mono-logo', alt: 'شعار وِساع' }) : '');
    if (rightLogoRun) {
      bodyParts.push(docxTable(
        [],
        [[
          { xml: titleBlock },
          { xml: docxParagraph('', { rawRunXml: rightLogoRun, align: 'left', spacingAfter: 0 }), vAlign: 'center' },
        ]],
        { width: usable, ...fOpts, borders: false, colWidths: [4.2, 1.3], repeatHeader: false, zebra: false, cellPadV: 20, cellPadH: 40 },
      ));
      bodyParts.push(docxParagraph('', { ...fOpts, size: 6, spacingAfter: 80, borderBottom: { color: '1D4ED8', sz: 12, val: 'single' }, rich: false }));
    } else {
      bodyParts.push(titleBlock);
    }
    if (simulationOnly === true) {
      bodyParts.push(docxParagraph('محاكاة تدريبية — بلا إسناد تعميم رسمي', { ...fOpts, bold: true, size: 19, color: '92400E', align: 'center', shadingFill: 'FEF3C7', borderBox: { color: 'B45309', sz: 4 }, spacingBefore: 40, spacingAfter: 80, enableOmml: false }));
    }

    if (showProvenance !== false) {
      const authRef = tpl?.rightsProof || templateAuthorizationRef;
      const originRaw = authRef && !String(templateOrigin).includes(String(authRef)) ? `${templateOrigin} (${authRef})` : String(templateOrigin || '');
      const originParenMatch = /^(.*?)\s*\(\s*([A-Za-z0-9][A-Za-z0-9._-]{2,64})\s*\)\s*$/.exec(originRaw);
      const originCell = originParenMatch
        ? {
          xml: docxParagraph(originParenMatch[1].trim(), { ...fOpts, size: 19, align: 'center', spacingBefore: 16, spacingAfter: 16, enableOmml: false })
            + docxParagraph(`(${originParenMatch[2]})`, { ...fOpts, size: 17, color: '334155', rtl: false, forceLtr: true, align: 'center', spacingBefore: 0, spacingAfter: 16, rich: false, enableOmml: false }),
        }
        : originRaw;
      const verDateCell = {
        xml: docxParagraph(String(docVersion || ''), { ...fOpts, size: 18, bold: true, color: '0A1628', rtl: false, forceLtr: true, align: 'center', spacingBefore: 16, spacingAfter: 12, rich: false, enableOmml: false })
          + docxParagraph(String(issuedAt || ''), { ...fOpts, size: 17, color: '334155', rtl: false, forceLtr: true, align: 'center', spacingBefore: 0, spacingAfter: 16, rich: false, enableOmml: false }),
      };
      bodyParts.push(docxTable(
        ['هوية المستند', 'أصل القالب', 'حالة المحتوى', 'حالة الاعتماد', 'الإصدار والتاريخ'],
        [[documentIdentity, originCell, contentStatus, approvalStatus, verDateCell]],
        { width: usable, ...fOpts, colWidths: [2.0, 2.35, 1.25, 1.5, 1.7], zebra: false },
      ));
      bodyParts.push(docxParagraph('تنبيه: اختيار هوية المدرسة أو القالب لا يغيّر علامة المنصة ولا يعني اعتمادًا رسميًا تلقائيًا للمحتوى.', { ...fOpts, size: 17, color: '475569', spacingAfter: 140 }));
    }

    let curLand = landscape;
    const switchOrient = wantLand => {
      if (wantLand === curLand) return;
      bodyParts.push(wantLand ? '<!--WISAA_SECT_L-->' : '<!--WISAA_SECT_P-->');
      curLand = wantLand;
    };

    let paragraphBudget = 0;
    const chkPara = () => { if (++paragraphBudget > 2500) limitErr('docx_too_many_paragraphs', 'عدد الفقرات يتجاوز الحد المسموح (2500 فقرة).'); };
    for (const sec of Array.isArray(sections) ? sections : []) {
      if (!sec || typeof sec !== 'object') continue;
      const secLand = sec.orientation === 'landscape' ? true : sec.orientation === 'portrait' ? false : landscape;
      switchOrient(secLand);
      const secUsable = usableFor(curLand), maxW = curLand ? 245 : 165, maxH = curLand ? 140 : 120;
      let pendingBreak = !!sec.pageBreakBefore;
      const take = () => { const v = pendingBreak; pendingBreak = false; return v; };
      if (sec.heading) { chkPara(); bodyParts.push(docxParagraph(sec.heading, { ...fOpts, bold: true, size: 26, color: '1D4ED8', keepNext: true, spacingBefore: 120, spacingAfter: 80, pageBreakBefore: take() })); }
      if (sec.body) {
        for (const line of String(sec.body).split(/\r?\n/)) {
          if (!line.trim()) continue;
          chkPara();
          const lineRtl = typeof sec.rtl === 'boolean' ? sec.rtl : !isMostlyLatin(line);
          if (sec.literalText !== true && /\.{18,}/.test(line)) {
            const prefix = line.replace(/\.{18,}.*$/, '').trim();
            if (prefix) bodyParts.push(docxParagraph(prefix, { ...fOpts, size: 21, bold: true, color: '334155', spacingBefore: 70, spacingAfter: 20, keepNext: true, pageBreakBefore: take(), rtl: lineRtl }));
            bodyParts.push(docxWritingLines(1, { ...fOpts, rtl: lineRtl, spacingBefore: prefix ? 120 : 180, spacingAfter: 70 }));
          } else {
            bodyParts.push(docxParagraph(line, { ...fOpts, size: 22, spacingBefore: 0, spacingAfter: 70, pageBreakBefore: take(), rtl: lineRtl }));
          }
        }
      }
      const pushMedia = drw => {
        bodyParts.push(docxParagraph('', { rawRunXml: drw, align: 'center', spacingBefore: 60, spacingAfter: 40, pageBreakBefore: take() }));
        if (sec.caption) bodyParts.push(docxParagraph(sec.caption, { ...fOpts, size: 17, color: '475569', align: 'center', spacingAfter: 80, enableOmml: false }));
      };
      if (sec.svg) {
        const cleanSvg = safePrintSvg(sec.svg);
        pushMedia(mediaReg.addSvg(cleanSvg, { ...parseSvgAspectMm(cleanSvg, sec.widthMm || maxW, sec.heightMm || maxH), alt: sec.alt || 'رسم بياني' }));
      }
      const imgSrc = sec.image || sec.imageDataUrl || '';
      if (sec.png instanceof Uint8Array) pushMedia(mediaReg.addPng(sec.png, { widthMm: sec.widthMm || maxW, heightMm: sec.heightMm || maxH, alt: sec.alt || 'شاهد مصوّر' }));
      else if (typeof imgSrc === 'string' && imgSrc.trim()) {
        const parsed = printRaster(imgSrc.trim(), { maxW: sec.widthMm || maxW, maxH: sec.heightMm || maxH });
        if (!parsed) throw new WisaaError(422, 'print_image_unavailable', 'تعذّر تضمين صورة الشاهد؛ استخدم صورة PNG أو JPEG سليمة.');
        pushMedia(mediaReg.addImage(parsed.bytes, { ...parsed, alt: sec.alt || 'شاهد مصوّر' }));
      }
      if (sec.qrUrl) bodyParts.push(qrCardTable(mediaReg, secUsable, sec.qrUrl, sec.qrLabel || 'امسح رمز الاستجابة السريعة (QR) للوصول إلى رابط الشاهد الرقمي:', sec.qrSizeMm || 24, fOpts));
      for (const q of Array.isArray(sec.qrItems) ? sec.qrItems : []) if (q?.url) bodyParts.push(qrCardTable(mediaReg, secUsable, q.url, q.label || 'رمز QR للشاهد المصرح به:', q.sizeMm || 24, fOpts));
      if (sec.sourceRef) bodyParts.push(docxParagraph(`المصدر / لقطة البيانات: ${sec.sourceRef}`, { ...fOpts, size: 17, color: '475569', spacingAfter: 110, pageBreakBefore: take(), enableOmml: false }));
      if (pendingBreak) bodyParts.push(docxParagraph('', { ...fOpts, pageBreakBefore: true, rich: false }));
    }

    for (const tbl of Array.isArray(tables) ? tables : []) {
      if (!tbl || typeof tbl !== 'object') continue;
      const tblLand = tbl.orientation === 'landscape' ? true : tbl.orientation === 'portrait' ? false : landscape;
      switchOrient(tblLand);
      const tblUsable = usableFor(curLand);
      let pendingBreak = !!tbl.pageBreakBefore;
      if (tbl.caption) { bodyParts.push(docxParagraph(tbl.caption, { ...fOpts, bold: true, size: 24, color: '0A1628', keepNext: true, spacingBefore: 100, spacingAfter: 60, pageBreakBefore: pendingBreak })); pendingBreak = false; }
      if (Array.isArray(tbl.headers) && Array.isArray(tbl.rows)) {
        if (pendingBreak) bodyParts.push(docxParagraph('', { ...fOpts, pageBreakBefore: true, size: 2, spacingAfter: 0, rich: false }));
        bodyParts.push(docxTable(tbl.headers, tbl.rows, { width: tblUsable, ...fOpts, colWidths: tbl.colWidths, colAligns: tbl.colAligns, highlightLastRow: !!tbl.highlightLastRow, fontSize: tbl.fontSize || 20, headerFontSize: tbl.headerFontSize || 21, rtl: tbl.rtl !== false }));
        bodyParts.push(docxParagraph('', { ...fOpts, size: 10, spacingAfter: 80, rich: false }));
      }
    }

    if (Array.isArray(evidenceQrs) && evidenceQrs.length) {
      switchOrient(landscape);
      for (const q of evidenceQrs) if (q?.url) bodyParts.push(qrCardTable(mediaReg, usable, q.url, q.label || 'رمز QR للشاهد المصرح به:', q.sizeMm || 24, fOpts), docxParagraph('', { ...fOpts, size: 6, spacingAfter: 40, rich: false }));
    }
    if (qrUrl) {
      switchOrient(landscape);
      bodyParts.push(qrCardTable(mediaReg, usable, qrUrl, qrCaption || 'رمز الاستجابة السريعة (QR) للتحقق من المستند:', 24, fOpts), docxParagraph('', { ...fOpts, size: 6, spacingAfter: 40, rich: false }));
    }
  }

  const baseFoot = footerNote ? String(footerNote) : `${documentIdentity} — ${docVersion}`;
  return buildDocxPackage(bodyParts.join(''), {
    title: String(title ?? ''),
    subject: String(subtitle ?? ''),
    orientation: landscape ? 'landscape' : 'portrait',
    headerText: String(title ?? ''),
    footerNote: simulationOnly === true ? `${baseFoot} · محاكاة تدريبية — بلا إسناد تعميم رسمي` : baseFoot,
    headerFooter: headerFooter !== false,
    pageBorder,
    issuedAt,
    createdAt,
    media: mediaReg,
    ...fOpts,
    fontAssets,
    requireEmbeddedFonts,
  });
}

const AR_D = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
// Arabic-variable algebraic equations/inequalities (e.g. `3س - 5 = 10`, `2س + 4 ≤ 12`) stay unified in RTL text
const AR_VAR_EQ_RE = /(?<![A-Za-z0-9\u0600-\u06FF])(?:[0-9\u0660-\u0669]+\s*)?[سصعنهكمأبجد]\s*(?:[=+−\-×÷·≤≥≠<>]\s*(?:[±−\-]?\s*[0-9\u0660-\u0669]+(?:\.[0-9\u0660-\u0669]+)?\s*[سصعنهكمأبجد]?|[سصعنهكمأبجد])\s*)+/g;
const SIGNED_NUM_RE = /^[±−-]\s*[0-9\u0660-\u0669]+(?:[.\u066B][0-9\u0660-\u0669]+)?$/;
const PLAIN_NUM_RE = /^[0-9\u0660-\u0669]+(?:[.\u066B][0-9\u0660-\u0669]+)?$/;
const inlineOmmlNum = (txt, size = 20, color = '0F172A') => {
  return '<w:r><w:t/></w:r>' + buildOmmlTextXml(txt, { size, color, upright: true, csFont: 'Cambria Math' });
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
  naskh: 'Noto Naskh Arabic',
  sans: 'Noto Sans Arabic',
  arial: 'Arial',
  default: 'Sakkal Majalla',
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
  short: ['الإجابة القصيرة', 'Short Answer', 'اكتب الإجابة في المكان المخصص:', 'Write your answer in the space provided:'],
  numeric: ['الإجابة العددية', 'Numeric Response', 'أوجد القيمة المطلوبة، وراعِ الوحدة المذكورة:', 'Find the required value and follow the stated unit:'],
  essay: ['التفسير والكتابة', 'Extended Response', 'وضّح إجابتك في المساحة المخصصة:', 'Explain your answer in the space provided:'],
  listening: ['فهم المسموع', 'Listening Comprehension', 'استمع إلى المقطع الذي يشغّله المعلم ثم أجب:', 'Listen to the teacher’s audio and answer:'],
};
const OPT_TYPES = new Set(['mcq', 'multi_select', 'missing_letter', 'harakat_practice']);
const OMR_TYPES = new Set(['mcq', 'true_false', 'tf', 'multi_select', 'missing_letter', 'harakat_practice']);
const MATCH_TYPES = new Set(['matching', 'word_image_match', 'image_labeling', 'classification', 'match']);
const ORDER_TYPES = new Set(['word_order', 'sentence_order', 'image_sequence', 'order']);
const LONG_TYPES = new Set(['essay', 'guided_writing', 'rewrite']);

// Spelling exercises contain missing letters, not mathematical subscripts.
function literalGap30(q, text) {
  return q.type === 'missing_letter' || (q.type === 'fill_blank' &&
    /(?:[a-z]_{1,8}[a-z]|\b_{1,8}[a-z]{2,}|[a-z]{2,}_{1,8}\b)/i.test(text) &&
    !/[=+×÷^∑]|\$|\\\(/.test(text));
}

export function resolveAnswerLines(q, fallback = 3) {
  const value = Number(q?.answerLines ?? q?.lines);
  return Number.isInteger(value) && value >= 1 && value <= 24 ? value : fallback;
}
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

/** Check the complete PNG container. Reading only IHDR accepts a truncated
 * transfer with valid dimensions and leaves a broken picture in Word. */
function completePng(bytes) {
  if (bytes.length < 57 || [137,80,78,71,13,10,26,10].some((v,i) => bytes[i] !== v)) return false;
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  let pixels = false;
  for (let pos = 8; pos + 12 <= bytes.length;) {
    const length = data.getUint32(pos), type = data.getUint32(pos + 4);
    if (pos === 8 && (type !== 0x49484452 || length !== 13)) return false; // IHDR
    const end=pos+8+length;
    if (end+4>bytes.length || crc32(bytes.subarray(pos+4,end))!==data.getUint32(end)) return false;
    if (pos!==8 && type===0x49484452) return false;
    pos=end+4;
    if (type === 0x49444154 && length) pixels = true; // IDAT
    if (type === 0x49454e44) return pixels && !length && pos === bytes.length; // IEND
  }
  return false;
}

/** Validate bounded PNG/JPEG containers and preserve their aspect ratio. */
export function parseLogoDataUrl(raw, { maxW = 24, maxH = 16 } = {}) {
  const s = typeof raw === 'string' ? raw.trim() : '';
  const m = s.length >= 32 && s.length <= MAX_PRINT_IMAGE_CHARS && LOGO_DATA_URL_RE.exec(s);
  if (!m) return null;
  const ext = m[1] === 'jpeg' ? 'jpeg' : 'png';
  let bin;
  try { bin = atob(m[2].replace(/\s+/g, '')); } catch { return null; }
  const len = bin.length;
  if (len < 16 || len > 1048576) return null;
  const b = new Uint8Array(len);
  for (let i = 0; i < len; i++) b[i] = bin.charCodeAt(i);
  let pw = 0, ph = 0;
  if (ext === 'png') {
    if (!completePng(b)) return null;
    pw = ((b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19]) >>> 0;
    ph = ((b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23]) >>> 0;
  } else {
    if (b[0] !== 0xFF || b[1] !== 0xD8 || b[2] !== 0xFF || b[len - 2] !== 0xFF || b[len - 1] !== 0xD9) return null;
    for (let i = 2; i + 9 < len && b[i] === 0xFF;) {
      const mk = b[i + 1], sl = (b[i + 2] << 8) | b[i + 3];
      if (mk === 0xD9 || mk === 0xDA || sl < 2) break;
      if ((mk >= 0xC0 && mk <= 0xCF) && mk !== 0xC4 && mk !== 0xC8 && mk !== 0xCC) { ph = (b[i + 5] << 8) | b[i + 6]; pw = (b[i + 7] << 8) | b[i + 8]; break; }
      i += 2 + sl;
    }
  }
  if (!(pw > 0 && ph > 0) || pw > 16000 || ph > 16000) return null;
  return { ext, bytes: b, ...fitAspectMm(pw, ph, maxW, maxH, 8, 8) };
}

// Word embeds source bytes, including invisible comments. Only scrub the
// derivative used for printing. Never mutate the teacher's original.
function printRaster(source, options) {
  const image = parseLogoDataUrl(source, options);
  if (!image) return null;
  const {bytes:b,ext} = image;
  const invalid = () => {throw new WisaaError(422, 'print_image_reencode', 'تعذّر ضمان سلامة صورة الطباعة أو اتجاهها. احفظها بالاتجاه الصحيح بصيغة PNG خالية من البيانات الوصفية وأعد إرفاقها.');};
  const result = new Uint8Array(b.length);
  let size=0;
  const copy=(start,end)=>{result.set(b.subarray(start,end),size);size+=end-start;};
  if (ext==='png') {
    // completePng has already checked structure and CRC of each chunk.
    const view=new DataView(b.buffer,b.byteOffset,b.byteLength);
    copy(0,8);
    for (let i=8;i<b.length;) {
      const end=i+12+view.getUint32(i), type=String.fromCharCode(...b.subarray(i+4,i+8));
      if (['eXIf','acTL'].includes(type)) invalid(); // orientation or animation
      if (['IHDR','PLTE','IDAT','IEND','sBIT','sRGB','tRNS','gAMA','cHRM','pHYs','bKGD','iCCP'].includes(type)) copy(i,end);
      i=end;
    }
  } else {
    // Traverse segment boundaries, including inter-scan comments in progressive JPEG.
    copy(0,2);
    let scanned=false;
    for (let i=2;i<b.length;) {
      const start=i;
      if (b[i]!==255) invalid();
      while (b[i]===255) i++;
      const code=b[i++];
      if (code===217) {
        if (!scanned || i!==b.length) invalid();
        copy(start,i); break;
      }
      const n=(b[i]<<8)|b[i+1],end=i+n,components=b[i+2];
      if (!code || code===216 || n<2 || end>b.length-2) invalid();
      const tag=String.fromCharCode(...b.subarray(i+2,Math.min(i+14,end)));
      if (code===225 && tag.startsWith('Exif')) invalid(); // discarding orientation could rotate the diagram
      const required=code===224&&n===16&&tag.startsWith('JFIF\0') ||
        code===226&&tag==='ICC_PROFILE\0' || code===238&&n===14&&tag.startsWith('Adobe');
      if (required || !(code>=224&&code<=239 || code===254)) copy(start,end);
      i=end;
      if (code===218) {
        if (n<8 || n!==6+2*components) invalid();
        const from=i;
        while (i<b.length && (b[i]!==255 || b[i+1]===0 || b[i+1]>=208&&b[i+1]<=215)) i++;
        if (i<=from || i>b.length-2) invalid();
        scanned=true; copy(from,i);
      }
    }
  }
  image.bytes=result.slice(0,size);
  return image;
}

function trustedYamalMark(bytes) {
  if (bytes == null) assetErr('docx_yamal_asset_missing', 'The selected Yamal masthead requires its trusted PNG asset.', 'لم تتوفر علامة يا مال العز للطباعة.');
  const invalid = () => assetErr('docx_yamal_asset_invalid', 'Invalid Yamal masthead PNG asset.', 'تعذّر التحقق من علامة يا مال العز للطباعة.');
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 33 || bytes.byteLength > 512 * 1024 || [137,80,78,71,13,10,26,10].some((value,i) => bytes[i] !== value)) invalid();
  if (String.fromCharCode(...bytes.subarray(12,16)) !== 'IHDR') invalid();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), width = view.getUint32(16), height = view.getUint32(20);
  if (!width || !height || width > 8192 || height > 8192 || width / height < 3.8 || width / height > 4.2) invalid();
  return { bytes, widthMm: 42, heightMm: 42 * height / width };
}

const normGen = (v, mVal, fVal) => {
  const s = clipOpt(v, 16).toLowerCase();
  return s === 'boys' || s === 'male' ? mVal : s === 'girls' || s === 'female' ? fVal : 'neutral';
};
const isInPlaceOpt = o => (o?.inPlaceKey !== undefined && o.inPlaceKey !== null && o.inPlaceKey !== ''
  ? (o.inPlaceKey === true || o.inPlaceKey === '1' || o.inPlaceKey === 1 || o.inPlaceKey === 'true')
  : clipOpt(o?.keyStyle, 16).toLowerCase() === 'inplace');

const HEADER_LAYOUTS = ['school', 'compact', 'administrative', 'yamal', 'yamal_alt', 'academic', 'bilingual', 'worksheet', 'collection'];
export function resolveHeaderSettings(o = {}, tpl = 'exam') {
  const legacyDetailed = (o.clicheTemplate || o.mirror) === 'detailed';
  const oldHdr = o.hdr || o.header;
  const legacyLayout = oldHdr === 'full' ? 'academic' : oldHdr === 'simple' ? 'compact' : legacyDetailed ? 'school' : 'compact';
  const legacyScore = o.sigTable !== undefined && o.sigTable !== null && o.sigTable !== '' ? (o.sigTable === true || o.sigTable === 1 || o.sigTable === '1' || o.sigTable === 'true') : tpl === 'exam';
  return {
    headerLayout: HEADER_LAYOUTS.includes(o.headerLayout) ? o.headerLayout : o.headerLayout != null ? 'school' : legacyLayout,
    scoreTableMode: ['none', 'total', 'sections', 'review', 'administrative', 'questions'].includes(o.scoreTableMode) ? o.scoreTableMode : o.scoreTableMode != null ? 'none' : legacyScore ? (legacyDetailed ? 'sections' : 'total') : 'none',
    coverMode: o.coverMode === 'separate' ? 'separate' : 'inline',
    headerLanguage: o.headerLanguage === 'en' ? 'en' : 'ar',
    closingSignatures: o.closingSignatures === true,
  };
}
const shortDocumentCode = value => {
  const id = String(value || '').trim();
  if (!id) return '';
  if (/^exam_[a-z0-9_-]+$/i.test(id)) return 'W-' + id.slice(5, 9).toUpperCase() + '-' + id.slice(5).slice(-8).toUpperCase();
  const leg = /^legacy_([a-z0-9]+)$/i.exec(id);
  if (leg) return 'W-' + leg[1].slice(-8).toUpperCase();
  return id.length > 22 ? id.slice(0, 7) + '…' + id.slice(-8) : id; };
const resolveQuestionLayout = (opts, tpl) => ['table','open'].includes(opts.questionLayout) ? opts.questionLayout : ['worksheet','booklet'].includes(tpl) ? 'open' : 'table';

/** Shared Saudi/Print option normalizer for catalog-api, feature-create, and feature-blueprint. */
export function normalizeSaudiPrintOpts(raw = {}, def = {}) {
  const o = raw || {};
  const tplRaw = clipOpt(o.tpl ?? o.template, 20);
  const hdrRaw = clipOpt(o.hdr ?? o.header, 20);
  const alias = tplRaw === 'saudi';
  const tpl = !alias && (tplRaw === 'worksheet' || tplRaw === 'booklet') ? tplRaw : 'exam';
  const school = clipOpt(o.schoolName || o.school, 240);
  const teacher = clipOpt(o.teacher, 60);
  const hdr = (alias || hdrRaw === 'saudi' || (!hdrRaw && o.headerLayout != null)) ? 'saudi' : hdrRaw === 'full' ? 'full' : hdrRaw === 'simple' ? 'simple' : (def.defaultHdr || 'saudi');
  const isSaudi = hdr === 'saudi';
  const b = (v, d) => (v === undefined || v === null || v === '' ? d : v === true || v === '1' || v === 1 || v === 'true');
  const ministry = isSaudi ? b(o.ministry, false) : false;
  const rawLogo = typeof o.logoDataUrl === 'string' ? o.logoDataUrl.trim() : '';
  const logoDataUrl = (isSaudi && rawLogo.length >= 32 && rawLogo.length <= 700000 && LOGO_DATA_URL_RE.test(rawLogo)) ? rawLogo : '';
  const logoRejected = Boolean(isSaudi && rawLogo && !logoDataUrl && /^data:image\//i.test(rawLogo));
  const fontKey = o.font !== 'default' && Object.hasOwn(EXAM_FONT_MAP, o.font) ? o.font : 'majalla';
  const headerSettings = resolveHeaderSettings(o, tpl);
  const mirror = ['sections','review','administrative','questions'].includes(headerSettings.scoreTableMode) ? 'detailed' : 'compact';
  const includeKey = o.includeKey === undefined || o.includeKey === null || o.includeKey === ''
    ? true
    : !(o.includeKey === false || o.includeKey === 'false' || o.includeKey === '0' || o.includeKey === 0);
  return {
    hdr, tpl, school, teacher, ministry, ...headerSettings,
    orientation: o.orientation === 'landscape' ? 'landscape' : 'portrait',
    language: ['ar', 'en'].includes(o.language) ? o.language : ['ar', 'en'].includes(def.language) ? def.language : '',
    textSize: o.textSize === 'large' ? 'large' : 'normal',
    questionLayout: resolveQuestionLayout(o, tpl),
    border: b(o.border, isSaudi),
    sigTable: isSaudi && headerSettings.scoreTableMode !== 'none',
    basmala: isSaudi ? b(o.basmala, true) : false,
    mirror, clicheTemplate: mirror,
    studentGender: normGen(o.studentGender, 'boys', 'girls'),
    staffGender: normGen(o.staffGender, 'male', 'female'),
    teacherRole: clipOpt(o.teacherRole, 50),
    principalRole: clipOpt(o.principalRole, 50),
    includeKey,
    inPlaceKey: includeKey ? isInPlaceOpt(o) : false,
    gov1: isSaudi && ministry ? (o.gov1 !== undefined ? clipOpt(o.gov1, 60) : 'المملكة العربية السعودية') : '',
    gov2: isSaudi && ministry ? (o.gov2 !== undefined ? clipOpt(o.gov2, 60) : '') : '',
    eduDir: clipOpt(o.eduDir, 160),
    eduOffice: clipOpt(o.eduOffice, 160),
    courseSection: isSaudi ? clipOpt(o.courseSection,60) : '',
    keySignatures: isSaudi && o.keySignatures === true,
    principal: clipOpt(o.principal, 60),
    term: o.term !== undefined ? clipOpt(o.term, 40) : (def.term ?? ''),
    curriculumEdition: clipOpt(o.curriculumEdition ?? o.edition ?? def.curriculumEdition, 24),
    year: o.year !== undefined ? clipOpt(o.year, 24) : '',
    round: o.round !== undefined ? clipOpt(o.round, 30) : '',
    day: clipOpt(o.day, 30),
    period: o.period !== undefined ? clipOpt(o.period, 24) : '',
    duration: o.duration !== undefined ? clipOpt(o.duration, 30) : (def.duration || ''),
    date: clipOpt(o.date, 30),
    subject: clipOpt(o.subject || o.subjectAr, 60) || def.subject || '',
    grade: clipOpt(o.grade || o.gradeAr, 60) || def.grade || '',
    logoDataUrl,
    logoRejected,
    font: fontKey,
    digits: ['ar', 'en'].includes(o.digits) ? o.digits : 'auto',
    color: Object.hasOwn(DOCX_COLORS, o.color) ? o.color : (isSaudi ? 'bw' : 'teal'),
    inkSaver: b(o.inkSaver, false),
    grades: b(o.grades ?? o.gradeTable, true),
    explain: b(o.explain ?? o.showExplain, true),
    student: b(o.student ?? o.studentInfo, true),
    omr: b(o.omr, false) || b(o.embeddedOmrStrip, false),
    compactFillGrid: b(o.compactFillGrid, true),
    simulationOnly: o.simulationOnly === true,
  };
}

/** Shared same-origin static SVG/PNG/JPEG resolver, including nested media.
 * Kept under its legacy name for catalog/resource callers. Map values are
 * sanitized SVG source or a verified raster data URL; external URLs never run.
 */
export async function fetchLocalSvgAssets(forms, request, env) {
  const map = new Map();
  if (!env?.ASSETS || typeof env.ASSETS.fetch !== 'function' || !request?.url) return map;
  const baseOrigin = new URL(request.url).origin;
  const paths = new Set();
  for (const f of forms || []) walkPrintItems(f.questions || [], q => {
    const p = q.img || q.media?.src || '';
    if (isLocalPrintImage(p)) paths.add(p);
  });
  if (paths.size > 120) throw new WisaaError(422, 'print_asset_limit', 'عدد الأصول المصورة كبير؛ قسّم الورقة قبل التصدير.', {maximum: 120});
  const load = async p => {
    for (const c of [p, p.startsWith('/assets/') ? p : '/assets' + p]) {
      try {
        const resolved = new URL(c, request.url);
        if (resolved.origin !== baseOrigin) continue;
        const res = await env.ASSETS.fetch(new Request(resolved.toString()));
        if (res?.ok) {
          const length = Number(res.headers?.get?.('content-length') || 0);
          if (length > 1048576) continue;
          if (/\.svg$/i.test(p)) { const svg = safePrintSvg(await res.text()); map.set(p, svg); return; }
          const bytes = new Uint8Array(await res.arrayBuffer());
          if (bytes.length > 1048576) continue;
          let raw = ''; for (let i = 0; i < bytes.length; i++) raw += String.fromCharCode(bytes[i]);
          const data = `data:image/${/\.png$/i.test(p) ? 'png' : 'jpeg'};base64,${btoa(raw)}`;
          if (parseLogoDataUrl(data)) { map.set(p, data); return; }
        }
      } catch { /* Try the permitted static alias; final rendering fails closed. */ }
    }
  };
  const all = [...paths];
  for (let index = 0; index < all.length; index += 4) await Promise.all(all.slice(index, index + 4).map(load));
  return map;
}

const questionFamily = q => {
  const t = String(q?.type || '').trim();
  return (!t || OPT_TYPES.has(t)) ? 'mcq' : (t === 'true_false' || t === 'tf') ? 'tf' : t === 'reading_comprehension' ? 'reading' : MATCH_TYPES.has(t) ? 'match' : ORDER_TYPES.has(t) ? 'order' : t === 'fill_blank' ? 'fill' : 'written';
};
const groupQuestionSections = qs => {
  const gs = [];
  (Array.isArray(qs) ? qs : []).forEach((q, idx) => {
    const family = q?.type === 'short_answer' ? 'short' : q?.type === 'numeric' ? 'numeric' : q?.type === 'listening' ? 'listening' : LONG_TYPES.has(q?.type) ? 'essay' : questionFamily(q), sid = q?.sectionId ? String(q.sectionId).trim() : '', last = gs[gs.length - 1];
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
  if (['reading_comprehension', 'listening'].includes(q?.type) && Array.isArray(q.subQuestions) && q.subQuestions.length) {
    const points = q.subQuestions.map(itemPts);
    if (points.every(value => value > 0)) return round2(points.reduce((sum, value) => sum + value, 0));
  }
  const p = Number(q?.points ?? q?.marks);
  return Number.isFinite(p) && p > 0 ? round2(p) : 0;
};
// A missing weight must resolve the same way on the sheet, in the strip
// and in the teacher's table. Leave explicit weights and authored data intact.
function resolvePrintMarks(forms, total) {
  return forms.map(form => {
    const weights = form.questions.map(itemPts);
    const gaps = weights.filter(n => !n).length;
    const known = round2(weights.reduce((sum,n) => sum+n, 0));
    const cents = Math.round((total-known)*100);
    if ((gaps && cents < gaps) || (!gaps && cents && weights.length))
      throw new WisaaError(422,'total_points_mismatch','راجع مجموع درجات النموذج والدرجة المخصصة لكل سؤال.',{expectedTotal:total,actualTotal:known});
    if (!gaps) return form;
    const remainder = cents % gaps;
    let gapIndex = 0;
    const questions = form.questions.map((q,i) => weights[i] ? q
      : {...q,points:(Math.floor(cents/gaps)+(gapIndex++ < remainder ? 1 : 0))/100});
    return {...form,questions};
  });
}
const allocateSectionMarks = (secs, totalMarks) => {
  const totalQ = secs.reduce((s, g) => s + g.items.length, 0) || 1;
  const tot = round2(Number(totalMarks) || totalQ);
  const exp = secs.map(sec => sec.items.map(({ q }) => itemPts(q)));
  const flat = exp.flat(), hasAny = flat.some(p => p > 0), allExp = hasAny && flat.every(p => p > 0);
  const expSum = round2(flat.reduce((a, b) => a + b, 0));
  if (allExp && Math.abs(expSum - tot) < 0.005) return exp.map(a => round2(a.reduce((x, y) => x + y, 0)));
  if ((allExp && Math.abs(expSum - tot) >= 0.005) || expSum > tot + 0.005) throw new WisaaError(422, 'total_points_mismatch', 'مجموع درجات الفقرات لا يطابق الدرجة الكلية؛ لم يُعَد توزيع الدرجات أثناء الطباعة.', {expectedTotal: tot, actualTotal: expSum});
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
const INTERNAL_ID_RE = /\b(?:cv_asm|rj|asm|ver|op|exam)_[A-Za-z0-9_-]+\b/g;
const stripInternalIds = s => String(s ?? '')
  .replace(/(?:^|\s*[·|—-]\s*)(?:معرّف النسخة\s*:\s*)?(?:cv_asm|rj|asm|ver|op|exam)_[A-Za-z0-9_-]+/g, '')
  .replace(/(?:معرّف النسخة\s*:\s*)?\b(?:cv_asm|rj|asm|ver|op|exam)_[A-Za-z0-9_-]+\b/g, '')
  .replace(/^[\s·|—-]+|[\s·|—-]+$/g, '')
  .replace(/\s{2,}/g, ' ')
  .trim();
const isInternalId = id => /^(?:cv_asm|rj|asm|ver|op)_[A-Za-z0-9_-]+$/i.test(String(id || '').trim());
const pairTagObj = (id, lbl) => {
  const cleanId = id && !isInternalId(id) ? (/^(?:exam|legacy)_/i.test(id) ? shortDocumentCode(id) : String(id)) : '';
  return { id: cleanId, lbl: String(lbl || 'أ') };
};
const pairTagRuns = (tag, { size = 15, color = '475569', bold = true, font = 'Arial', csFont = font } = {}) => {
  if (!tag || (!tag.id && !tag.lbl)) return [];
  const lblAr = hasArTxt(tag.lbl);
  if (!tag.id) {
    return [{ text: lblAr ? `النموذج (${tag.lbl})` : `Form (${tag.lbl})`, bold, size, color, font, csFont, rtl: lblAr, forceLtr: !lblAr }];
  }
  return [
    { text: `\u200E${tag.id}\u200E`, bold, size, color, font, csFont: font, rtl: false, forceLtr: true },
    { text: ` (${tag.lbl})`, bold, size, color, font, csFont, rtl: lblAr, forceLtr: !lblAr },
  ];
};
const optText = o => (o && typeof o === 'object' ? String(o.text ?? o.label ?? o.value ?? '') : String(o ?? ''));
const optId = (o, i) => (o && typeof o === 'object' && o.id ? String(o.id) : `opt_${i + 1}`);
const spP = (before = 0, after = 35, keepNext = false, fontOpts = null) => docxParagraph('', { size: 2, spacingBefore: before, spacingAfter: after, lineSpacing: 20, lineRule: 'exact', keepNext, rich: false, ...(fontOpts ? { font: fontOpts.font, csFont: fontOpts.csFont } : {}) });

const optsOf = q => (Array.isArray(q?.options) && q.options.length ? q.options : Array.isArray(q?.o) && q.o.length ? q.o : ORDER_TYPES.has(q?.type) && Array.isArray(q?.items) ? q.items : []);
const namedItems = xs => (Array.isArray(xs) ? xs : []).map((x,i) => ({id:x && typeof x === 'object' ? String(x.id ?? i) : String(x),text:x && typeof x === 'object' ? String(x.text ?? x.label ?? x.value ?? '') : String(x)}));
const numKeyIdx = q => {
  if (Number.isInteger(q?.key) && Number.isInteger(q?.correctIndex) && q.key !== q.correctIndex) throw new WisaaError(422, 'conflicting_answer_key', 'مفتاح السؤال لا يطابق ترتيب بدائله الحالي.', {questionId: q.id || ''});
  return Number.isInteger(q?.correctIndex) ? q.correctIndex : Number.isInteger(q?.key) ? q.key : -1;
};

function matchOptionIndices(rawOpts, q) {
  const numIdx = numKeyIdx(q);
  const ak = q?.answerKey ?? q?.correctOptionId;
  const fail = () => {throw new WisaaError(422,'conflicting_answer_key','راجع موضع الإجابة ونصها ومعرّفها بعد تعديل البدائل.',{questionId:q.id || ''});};
  if (questionFamily(q)==='mcq' && rawOpts.length) {
    if (numIdx >= rawOpts.length) fail();
    const identity = q.correctOptionId == null || q.correctOptionId==='' ? -1
      : rawOpts.findIndex((o,i) => optId(o,i)===String(q.correctOptionId));
    if (q.correctOptionId && identity < 0) fail();
    if (identity >= 0 && numIdx >= 0 && identity !== numIdx) fail();
    const position = numIdx >= 0 ? numIdx : identity;
    if (position >= 0 && !Array.isArray(ak)) {
      const token = String(ak ?? '').trim();
      if (token) {
        const exact = rawOpts.findIndex((o,i) => optId(o,i)===token || optText(o).trim()===token);
        if (exact >= 0 && exact !== position) fail();
      }
      return [position];
    }
  } else if (numIdx >= 0 && (!rawOpts.length || numIdx < rawOpts.length)) return [numIdx];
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
  if (['fill_blank', 'short_answer'].includes(q.type) && Array.isArray(q.answerKey) && q.answerKey.length) {
    q = {...q, answerKey: q.answerKey[0], acceptedAnswers: [...q.answerKey.slice(1), ...(q.acceptedAnswers || [])]};
  }
  if (['reading_comprehension', 'listening'].includes(q.type) && Array.isArray(q.subQuestions) && q.subQuestions.length) {
    const parts = q.subQuestions.map((sq, si) => {
      const sub = resolveKeyEntry(sq, letters, isLtr, D);
      const mark = Number(sq.points) > 0 ? ` (${isLtr ? `${D(sq.points)} marks` : formatSaudiMarkLabel(Number(sq.points), false, value => D(String(value)))})` : '';
      return `${isLtr ? String.fromCharCode(97 + si) : (letters[si] || si + 1)}) ${sub.text && sub.text !== '—' ? sub.text : sub.code}${mark}`;
    });
    return { code: isLtr ? 'Comp' : 'فهم', text: parts.join(' · ') };
  }
  const rawOpts = optsOf(q), opts = rawOpts.map(optText), fam = questionFamily(q);
  const ak = (q.answerKey == null || typeof q.answerKey === 'string' && !q.answerKey.trim()) && typeof q.modelAnswer === 'string' ? q.modelAnswer : q.answerKey;
  const qLtr = isLtr || isMostlyLatin(q.q || q.stem || '');
  if (fam === 'tf') {
    // Truth and printed position differ if an imported sheet lists False first.
    const truth = value => {
      const text = String(value ?? '').trim().toLowerCase();
      return ['true','1','t','صواب','صح','✓'].includes(text) ? true
        : ['false','0','f','خطأ','✗'].includes(text) ? false : null;
    };
    const reversed = truth(opts[0]) === false && truth(opts[1]) === true;
    const value = truth(ak);
    const pos = id => rawOpts.findIndex((o,i) => optId(o,i)===String(id));
    const indices = [numKeyIdx(q),pos(q.correctOptionId),value==null ? pos(ak) : Number(value===reversed)].filter(i=>i>=0);
    if (indices.some(i=>i>1 || i!==indices[0]))
      throw new WisaaError(422,'conflicting_answer_key','راجع ترتيب خياري الصواب والخطأ ومفتاح الإجابة.',{questionId:q.id || ''});
    if (indices.length) {
      const slot = indices[0];
      return (slot===0)!==reversed
        ? {slot,code:isLtr?'T':'✓',text:isLtr?'True':'صواب'}
        : {slot,code:isLtr?'F':'✗',text:isLtr?'False':'خطأ'};
    }
  }
  if (fam === 'order' && Array.isArray(ak) && ak.length) return {code:isLtr ? 'Order' : 'ترتيب',text:ak.map(v => D(namedItems(q.items?.length ? q.items : rawOpts).find(x => x.id === String(v))?.text ?? v)).join(' ← ')};
  const hits = matchOptionIndices(rawOpts, q);
  const choiceLetters = optionLettersFor(qLtr);
  if (hits.length) return { code: hits.map(i => choiceLetters[i] || String(i + 1)).join(isLtr ? ',' : '،'), text: hits.map(i => D(opts[i] || (projectPrintMedia(rawOpts[i]) ? (isLtr?'Image ':'الصورة ')+(i+1) : ''))).join(isLtr ? ', ' : '، ') };
  if (ak && typeof ak === 'object' && !Array.isArray(ak)) {
    const {left, right} = MATCH_TYPES.has(q.type) ? resolveMatchingColumns(q) : {left: namedItems(q.items || q.matchLeft), right: namedItems(q.targets || q.categories || q.matchRight)};
    return {code:isLtr ? 'Match' : 'مزاوجة',text:Object.keys(ak).map(k => `${D(left.find(x => x.id === k)?.text ?? k)} ← ${D(right.find(x => x.id === String(ak[k]))?.text ?? ak[k])}`).join('، ')};
  }
  if (Array.isArray(ak) && ak.length) return { code: isLtr ? 'Order' : 'ترتيب', text: ak.map(v => D(namedItems(q.items || rawOpts).find(x => x.id === String(v))?.text ?? v)).join(' ← ') };
  const rubLtr = qLtr || (Array.isArray(q.rubric) && q.rubric.some(r => isMostlyLatin(typeof r === 'string' ? r : (r?.criterion ?? r?.name ?? r?.title ?? ''))));
  const rubStr = formatRubricText(q.rubric, rubLtr, D);
  if (ak != null && String(ak).trim() !== '') {
    const displayAnswer = value => {
      const answer = String(value).trim(), unit = String(q.unit || '').trim();
      const withUnit = q.type === 'numeric' && unit && !answer.replace(/\s+/g, '').endsWith(unit.replace(/\s+/g, '')) ? `${answer} ${unit}` : answer;
      return D(withUnit);
    };
    let ans = displayAnswer(ak);
    const seen = new Set([canonicalAnswerText(ans)]);
    const extra = Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers.map(displayAnswer).filter(a => {
      const token = canonicalAnswerText(a);
      if (!token || seen.has(token)) return false;
      seen.add(token); return true;
    }) : [];
    if (extra.length) ans += ` (${qLtr ? 'Also' : 'أو'}: ${extra.join(qLtr ? ', ' : '، ')})`;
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

function examEnv(opts, forms, metaLine, { yamalMarkBytes = null, fontAssets = null, requireEmbeddedFonts = false } = {}) {
  const headerSettings = resolveHeaderSettings(opts, opts.tpl || 'exam');
  const questionLayout = resolveQuestionLayout(opts, opts.tpl || opts.template || 'exam');
  const isSaudi = opts.hdr === 'saudi' || opts.header === 'saudi' || (opts.hdr == null && opts.header == null && opts.headerLayout != null);
  // A shorter masthead must not also shrink the question body or its spacing.
  const isDetailed = isSaudi;
  const hasBorder = opts.border !== undefined ? Boolean(opts.border) : isSaudi;
  const margins = isSaudi ? { top: 680, bottom: 850, left: 680, right: 680 } : (hasBorder ? 980 : 1020);
  const orientation = opts.orientation === 'landscape' ? 'landscape' : 'portrait';
  const usable = (orientation === 'landscape' ? A4_LONG : A4_SHORT) - 2 * (isSaudi ? 680 : margins);
  const isLtr = opts.language === 'ar' ? false : opts.language === 'en' ? true : typeof opts.isLtr === 'boolean' ? opts.isLtr : isEnglishQuestions(forms[0]?.questions);
  const useEn = opts.digits === 'en' || (isLtr && opts.digits !== 'ar');
  const num = n => (useEn ? String(n) : AR_D(n));
  const fmtMark = v => { const s = String(round2(v)); return useEn ? s : AR_D(s).replace('.', '٫'); };
  const D = s => {
    // A numeric superscript in an arithmetic expression is an exponent,
    // including in imported banks. Leave units, chemistry and URLs intact.
    const normalized=normalizeExamText(s);
    const arithmetic=/^[0-9٠-٩.٫ ×÷+−⁻⁺=⁰¹²³⁴⁵⁶⁷⁸⁹-]+$/u.test(normalized)
      ? normalized.replace(/([0-9٠-٩])([⁺⁻]?[⁰¹²³⁴⁵⁶⁷⁸⁹]{1,4})(?![⁰¹²³⁴⁵⁶⁷⁸⁹])/gu,(_,n,e)=>n+'^'+e.normalize('NFKC'))
      : normalized;
    let t=localizeDigitsSmart(arithmetic,opts.digits);
    if (opts.digits==='ar' && t.includes('^') && !/[A-Za-zμµ_=]/.test(t)) t=AR_D(t.replace(/(\d)\.(\d)/g,'$1٫$2'));
    return /[ء-ي]/.test(t) && !/[()[\]]/.test(t) ? t.replace(/([٠-٩]),(?=\s+[٠-٩])/g,'$1،') : t;
  };
  const bits = String(metaLine || '').split(/\s*·\s*/).filter(Boolean);
  const colorKey = opts.inkSaver === true ? 'bw' : Object.hasOwn(DOCX_COLORS, opts.color) ? opts.color : (isSaudi ? 'bw' : 'teal');
  const examFont = EXAM_FONT_MAP[opts.font] || 'Sakkal Majalla';
  const q0 = forms[0]?.questions || [];
  const sumPts = round2(q0.reduce((s,q) => s + (itemPts(q) || 1), 0));
  return {
    isSaudi, isDetailed, hasBorder, margins, usable, orientation, renderedPageCount:opts.renderedPageCount, ...headerSettings, questionLayout, textSize: opts.textSize === 'large' ? 'large' : 'normal', media: createDocxMediaRegistry(),
    isLtr, useEn, letters: optionLettersFor(isLtr), num, fmtMark, D, colorKey, pal: accentPalette(colorKey),
    font: ['Noto Sans Arabic','Noto Naskh Arabic'].includes(examFont) ? 'Noto Sans' : examFont, csFont: examFont,
    yamalMark: ['yamal','yamal_alt'].includes(headerSettings.headerLayout) ? trustedYamalMark(yamalMarkBytes) : null,
    fontAssets, requireEmbeddedFonts: requireEmbeddedFonts === true,
    simulationOnly: opts.simulationOnly === true,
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
  const simBadge = env.simulationOnly ? (env.isLtr ? 'Training simulation — no official circular' : 'محاكاة تدريبية — بلا إسناد تعميم رسمي') : '';
  let effFoot = [cleanFootNote || `${cleanTitle} — منصة وِساع`, simBadge].filter(Boolean).join(' · ');
  if (env.isSaudi) {
    const code=shortDocumentCode(env.documentId || singleTag?.id || '');
    const note=[isKey?(env.headerLanguage==='en'?'Answer key — teacher copy':'نموذج الإجابة — للمعلم فقط'):'',simBadge,code,singleTag?.lbl || '',singleName || ''].filter(Boolean).join(' · ');
    effFoot=note || 'وِساع';
  }
  const hfTop = env.isSaudi ? 340 : (env.hasBorder ? 560 : 520);
  const hfBot = env.isDetailed ? 460 : (env.isSaudi ? 380 : (env.hasBorder ? 560 : 520));
  const shortTitle=cleanHeader.length>64?cleanHeader.slice(0,61)+'…':cleanHeader;
  const effHdr = env.isSaudi ? [(env.isLtr ? 'Continued: ' : 'تابع: ') + shortTitle, cleanHeader.includes(env.saudiSubject) ? '' : env.saudiSubject, env.simulationOnly ? (env.isLtr ? 'Training simulation' : 'محاكاة تدريبية') : ''].filter(Boolean).join(' · ') : cleanHeader;
  const keyBadge = env.isSaudi && isKey ? (env.isLtr ? 'Answer Key — Teacher Copy' : 'للمعلّم فقط') : '';
  const firstBadge = env.isSaudi && (inPlaceKey || isKey) ? (env.isLtr ? 'Answer Key — Teacher Copy' : 'للمعلّم فقط — نموذج الإجابة') : '';
  return buildDocxPackage(bodyParts.join(''), {
    orientation: env.orientation, description: isKey ? env.contentBinding : undefined, title: cleanTitle, subject: stripInternalIds(subject) + (env.documentId ? ' | Document: ' + env.documentId : ''), headerText: effHdr, footerNote: effFoot, margins: env.margins, headerDist: hfTop, footerDist: hfBot,
    pageBorder: env.hasBorder ? (env.isSaudi && env.colorKey === 'bw' ? '111827' : env.pal.border) : false,
    borderSpace: env.isSaudi ? 10 : 20, differentFirstPage: env.isSaudi, headerFooter: true, media: env.media,
    rtlSection: !(env.isSaudi && env.isLtr), isLtr: env.isLtr,
    font: env.font, csFont: env.csFont, perFormSections, sectionLabels:env.sectionLabels || [],
    firstHeaderBadge: firstBadge, headerKeyBadge: keyBadge, isKey, monochrome: env.colorKey === 'bw', minimalRunningMatter: true, continuationHeaders: true, renderedPageCount: env.renderedPageCount,
    fontAssets: env.fontAssets, requireEmbeddedFonts: env.requireEmbeddedFonts,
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
  return `<w:tbl><w:tblPr>${rtl ? '<w:bidiVisual/>' : '<w:bidiVisual w:val="0"/>'}<w:tblW w:w="${tblW}" w:type="dxa"/><w:jc w:val="center"/>`
    + tblBordersXml(outerBorderSz, insideBorderSz, bc)
    + `<w:tblLayout w:type="fixed"/>${boxMar('tblCellMar', cellPadV, cellPadH)}</w:tblPr>`
    + `<w:tblGrid>${gridCols.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rowsXml}</w:tbl>`;
}

const hasArTxt = s => /[\u0600-\u06FF]/.test(s) && !isMostlyLatin(s);
// Earned / maximum is a mathematical order, shared with the HTML score field.
// Keep this short run LTR even inside an Arabic paragraph so a reader cannot
// interpret the printed maximum as the earned mark.
const scoreSlashRuns = (mk, isLtr, size = 20, gap = '____') => {
  // Keep ASCII underline/slash on embedded Latin font and Arabic-Indic digits on
  // embedded CS font (<w:rtl/>) in natural RTL order (الدرجة: ____ / ١١) with 0 Arial fallback.
  const sMk = String(mk ?? '');
  if (/[\u0660-\u0669]/.test(sMk)) {
    return [
      { text: `${gap}\u00a0/\u00a0`, bold: true, size, color: '111827', rtl: true, forceLtr: false },
      { text: sMk, bold: true, size, color: '111827', rtl: true, forceLtr: false },
    ];
  }
  return [{ text: `\u200e${gap}\u00a0/\u00a0${sMk}\u200e`, bold: true, size, color: '111827', rtl: false, forceLtr: true }];
};

function saudiRoleLabels(opts, isLtr, isKey) {
  const studG = normGen(opts.studentGender, 'boys', 'girls'), staffG = normGen(opts.staffGender, 'male', 'female');
  const fem = staffG === 'female' ? 'ة' : staffG === 'neutral' ? '/ة' : '';
  const sig = staffG === 'female' ? 'وتوقيعها' : staffG === 'neutral' ? 'والتوقيع' : 'وتوقيعه';
  const studentLbl = isLtr ? 'Student Name: ' : studG === 'boys' ? 'اسم الطالب : ' : studG === 'girls' ? 'اسم الطالبة : ' : 'اسم الطالب / الطالبة : ';
  const staffDet = isLtr ? ['Marker', 'Reviewer', 'Auditor'] : ['المصحح', 'المراجع', 'المدقق'].map(w => `${w}${fem} ${sig}`);
  const staffCmp = isLtr ? staffDet.map(w => `${w} & Signature`) : staffDet.map(w => `اسم ${w}`);
  const teacherRole = String(opts.teacherRole || '').trim() || (isLtr ? 'Subject Teacher' : `معلم${fem} المادة`);
  const principalRole = String(opts.principalRole || '').trim() || (isLtr ? (isKey ? 'Reviewer / Principal' : 'School Principal') : `${isKey ? `المراجع${fem} / ` : ''}مدير${fem} المدرسة`);
  const graderName = isLtr ? 'Grader' : `اسم المصحح${fem}`;
  const reviewerName = isLtr ? 'Reviewer' : `اسم المراجع${fem}`;
  return { studentLbl, staffDet, staffCmp, teacherRole, principalRole, graderName, reviewerName };
}

function buildSaudiOfficialBlock(env, { title, isKey, showFormBadge, formLabel, opts, estPages, name = '', secs = [], secMarks = [], perFormSections = false, sectionIndex = 0 }) {
  const { media, usable, fmtMark, D, saudiSubject, saudiGrade, totalMarks, font, csFont } = env;
  const isLand = env.orientation === 'landscape';
  const settings = resolveHeaderSettings(opts, opts.tpl || 'exam'), layout = settings.headerLayout;
  const en = settings.headerLanguage === 'en', bi = layout === 'bilingual', compact = layout === 'compact', worksheet = layout === 'worksheet';
  const national = layout === 'yamal' || layout === 'yamal_alt', admin = layout === 'administrative';
  const schoolGrid = layout === 'school' || admin;
  const naskhHeader = schoolGrid && csFont === 'Noto Naskh Arabic';
  const mono = env.colorKey === 'bw' || opts.inkSaver === true;
  const ink = mono ? '111111' : national ? '125F50' : env.pal.main;
  const line = schoolGrid ? '111111' : mono ? '707070' : national ? '789F91' : '8CAEA6';
  const soft = opts.inkSaver === true ? 'FFFFFF' : mono ? 'F2F2F2' : national ? 'F0F5EE' : env.pal.soft;
  const label = (ar, eng) => bi ? ar + ' / ' + eng : en ? eng : ar;
  // Web preview often reads the cached field, even when the footer is live.
  // A layout estimate is not a page count. Seed only a measured single-document
  // result supplied by the render pass, otherwise refer to the live page footer.
  const countCache = !perFormSections && Number.isSafeInteger(opts.renderedPageCount) && opts.renderedPageCount >= 1 && opts.renderedPageCount <= 500
    ? String(opts.renderedPageCount) : label('انظر التذييل','See footer');
  const pageCountLabel = opts.pageCountScope === 'bundle' ? label('صفحات الحزمة','Bundle pages') : opts.pageCountScope === 'resource' ? label('صفحات المورد','Resource pages') : label('الصفحات','Pages');
  const roles = saudiRoleLabels(opts, en, isKey), arRoles = saudiRoleLabels(opts, false, isKey);
  const p = (t, o = {}) => docxParagraph(t, { size:schoolGrid ? (naskhHeader ? 24 : 22) : compact ? 19 : 20, color:ink, font, csFont, rtl:!en, forceLtr:en, spacingBefore:0, spacingAfter:schoolGrid ? (isLand ? 4 : 12) : compact ? (isLand ? 4 : 12) : (isLand ? 12 : 28), ...(schoolGrid || national ? {lineSpacing:isLand ? 220 : 240} : {}), ...(isKey && csFont === 'Noto Sans Arabic' ? {lineSpacing:Math.max(280, (o.size || (schoolGrid ? 22 : compact ? 19 : 20)) * 15), lineRule:'atLeast'} : {}), enableOmml:false, ...o });
  const auto = (t, o = {}) => p(t, { rtl:hasArTxt(t), forceLtr:!hasArTxt(t), ...o });
  const biRuns = (lab, bold = true) => {
    const m = bi && !en && /^([\u0600-\u06FF][\s\S]* \/ )([A-Za-z][^:：]*?)(\s*[:：]\s*)?$/.exec(String(lab));
    if (!m) return [{ text: lab, bold }];
    const sep = m[3] || '', colon = sep.trim();
    return [{ text: m[1], bold, rtl: true }, { text: m[2] + colon + '\u200E', bold, rtl: false, forceLtr: true }, ...(sep.endsWith(' ') ? [{ text: ' ', bold, rtl: true }] : [])];
  };
  const kv = (lab, value, extra = {}) => p('', { runs:[...biRuns(lab, true), {text:String(value || ''),rtl:hasArTxt(value),forceLtr:!hasArTxt(value)}], ...extra });
  const grid = (heads, rows, more = {}) => docxTable(heads, rows, { width:usable, rtl:!en, font, csFont, fontSize:19, headerFontSize:19, headerFill:soft, headerColor:ink, cellColor:ink, borderColor:line, insideColor:line, explicitCellBorders:true, repeatHeader:true, zebra:false, cellPadV:isLand ? 40 : 70, cellPadH:70, ...more });
  if (opts.logoRejected) throw new WisaaError(422, 'print_image_logo_unsupported', 'شعار المدرسة يجب أن يكون بصيغة PNG أو JPEG وبحجم لا يتجاوز 700 كيلوبايت؛ حوّل الشعار إلى PNG وأعد إرفاقه حتى لا يُحذف من Word.');
  const customLogo = opts.logoDataUrl ? printRaster(opts.logoDataUrl, {maxW:compact || worksheet ? 18 : national ? 17 : schoolGrid ? 25 : 29, maxH:compact || worksheet ? 12 : national ? 11 : schoolGrid ? (isLand ? 13 : 17) : (isLand ? 16 : 21)}) : null;
  let logoRun = customLogo ? media.addImage(customLogo.bytes, {ext:customLogo.ext,widthMm:customLogo.widthMm,heightMm:customLogo.heightMm,name:'school-logo',alt:label('شعار الجهة','Institution logo'),cacheKey:opts.logoDataUrl}) : '';
  if (mono) logoRun = logoRun.replace(/(<a:blip\b[^>]*>)/g, '$1<a:grayscl/>');
  const schoolLabel = label(layout === 'academic' ? 'الجهة' : 'المدرسة', layout === 'academic' ? 'Institution' : 'School') + ': ';
  const orgAlign = schoolGrid ? {align:'center'} : {};
  const orgLines = [opts.ministry === true && opts.gov1 ? auto(D(opts.gov1), {...orgAlign,bold:true,size:naskhHeader ? 24 : compact ? 19 : 21}) : '', opts.ministry === true && opts.gov2 ? auto(D(opts.gov2), {...orgAlign,bold:true,size:naskhHeader ? 24 : compact ? 19 : 21}) : '', opts.eduDir ? (bi ? kv(label('إدارة التعليم','Education department')+': ',D(opts.eduDir)) : auto(D(opts.eduDir),orgAlign)) : '', opts.eduOffice ? (bi ? kv(label('مكتب التعليم','Education office')+': ',D(opts.eduOffice)) : auto(D(opts.eduOffice),orgAlign)) : '', kv(schoolLabel, D(opts.school || '........................'),orgAlign), opts.courseSection ? kv(label('القسم','Department')+': ',D(opts.courseSection),orgAlign) : ''].filter(Boolean);
  let mid = opts.basmala !== false ? p('بسم الله الرحمن الرحيم', {rtl:true,forceLtr:false,align:'center',size:naskhHeader ? 23 : compact ? 19 : schoolGrid ? 20 : 18,spacingAfter:compact ? (isLand ? 6 : 14) : (isLand ? 12 : 35)}) : '';
  if (national) {
    const mark = env.yamalMark;
    let markRun = media.addPng(mark.bytes, {widthMm:mark.widthMm,heightMm:mark.heightMm,name:'yamal-mark',alt:'يا مال العز',cacheKey:'trusted-yamal-mark'});
    if (mono) markRun = markRun.replace(/(<a:blip\b[^>]*>)/g, '$1<a:grayscl/>');
    mid = p('', {rawRunXml:markRun,align:'center',spacingAfter:0});
    if (logoRun) orgLines.unshift(p('',{rawRunXml:logoRun,align:'start',spacingAfter:isLand ? 16 : 35}));
  } else if (logoRun) mid += p('', {rawRunXml:logoRun,align:'center',spacingAfter:0});
  const subject = en ? (EN_SUBJ_MAP[saudiSubject] || saudiSubject) : saudiSubject, grade = en ? (EN_GRADE_MAP[saudiGrade] || saudiGrade) : saudiGrade;
  const headerTerm = en ? (EN_TERM_MAP[opts.term] || opts.term) : opts.term;
  const headerYear = en ? String(opts.year || '').replace(/([0-9٠-٩۰-۹])\s*ه(?:ـ|\u200c|\u200d)*\s*$/u,'$1 AH') : opts.year;
  const metaRows = (schoolGrid
    ? [[label('المادة','Subject')+': ',subject],[label('الصف','Grade')+': ',grade],[label('الفصل','Term')+': ',headerTerm],[label('العام الدراسي','Academic year')+': ',headerYear],[label('الزمن','Time')+': ',opts.duration]].map(([lab,val])=>[lab,val || '........................']).concat([[label('اليوم','Day')+': ',opts.day],[label('التاريخ','Date')+': ',opts.date]].filter(r=>r[1]))
    : [[label('المادة','Subject')+': ',subject],[label('الصف','Grade')+': ',grade],[label('الزمن','Time')+': ',opts.duration],[label('اليوم','Day')+': ',opts.day],[label('التاريخ','Date')+': ',opts.date]].filter(r => r[1]));
  const pageCountBase = {size:compact ? 19 : 20,color:ink,font,csFont,rtl:!en,bold:true};
  const pageCountLabelXml = biRuns(pageCountLabel+': ', true).map(r => runXml(r.text, {...pageCountBase, rtl:r.rtl ?? !en, forceLtr:!!r.forceLtr})).join('');
  const pageCount = p('', {rawRunXml:pageCountLabelXml + fieldRuns(perFormSections ? sectionPageField(sectionIndex) : 'NUMPAGES', countCache, {size:20,color:ink,font,csFont,rtl:!en})});
  const meta = metaRows.map(r => kv(r[0], D(r[1]))).join('') + pageCount;
  const parts = [];
  if (national && opts.basmala !== false) parts.push(p('بسم الله الرحمن الرحيم',{rtl:true,forceLtr:false,align:'center',size:18,spacingAfter:isLand ? 14 : 35}));
  if (compact) {
    // A genuine short masthead: identity and school on one line, metadata below.
    const identity = [opts.ministry === true ? opts.gov1 : '', opts.ministry === true ? opts.gov2 : '', opts.eduDir, opts.eduOffice, schoolLabel + (opts.school || '........................'), opts.courseSection ? label('القسم','Department')+': '+opts.courseSection : ''].filter(Boolean).map(D).join(' · ');
    const metaLineXml = auto(metaRows.map(r => r[0] + D(r[1])).join('  ·  '), {size:20, spacingAfter:0});
    if (isLand) {
      parts.push(docxTable([], [[{xml:auto(identity,{bold:true,size:19,spacingAfter:2})+metaLineXml},{xml:mid+pageCount}]], {width:usable,colWidths:[78,22],rtl:true,borders:false,repeatHeader:false,zebra:false,cellPadV:4,cellPadH:30,keepTogether:true}));
    } else {
      parts.push(docxTable([], [[{xml:auto(identity,{bold:true,size:19,spacingAfter:0})},{xml:mid}]], {width:usable,colWidths:[76,24],rtl:true,borders:false,repeatHeader:false,zebra:false,cellPadV:20,cellPadH:35,keepTogether:true}));
      parts.push(docxTable([], [[{xml:metaLineXml},{xml:pageCount}]], {width:usable,colWidths:[83,17],rtl:true,borders:false,repeatHeader:false,zebra:false,cellPadV:15,cellPadH:30,keepTogether:true}));
    }
  } else if (worksheet) {
    // Worksheet keeps a light school line and a large working title, without an exam-sized masthead.
    parts.push(docxTable([], [[{xml:orgLines.join('')},{xml:mid}]], {width:usable,colWidths:[76,24],rtl:true,borders:false,repeatHeader:false,zebra:false,cellPadV:isLand ? 14 : 30,cellPadH:45,keepTogether:true}));
    parts.push(auto(metaRows.map(r => r[0] + D(r[1])).join('  ·  '), {size:18,spacingAfter:isLand ? 10 : 25}));
    parts.push(pageCount);
  } else if (schoolGrid) {
    // Reference: the observed Teacher Assistant export uses a connected grid
    // with organisation / centre identity spanning the five metadata rows.
    const mastheadRows = metaRows.map(([lab,value],index)=>({h:isLand ? 205 : 320,cells:[
      {w:36,xml:index ? p('') : orgLines.join(''),vMerge:index ? 'continue' : 'restart',padV:isLand ? 10 : 35,padH:70},
      {w:28,xml:index ? p('') : mid,vMerge:index ? 'continue' : 'restart',padV:isLand ? 10 : 35,padH:65},
      {w:12,xml:p(lab.trim().replace(/[:：]$/, ''),{bold:true,size:naskhHeader && !lab.includes('العام الدراسي') ? 24 : 22,align:'center',spacingAfter:0}),padV:isLand ? 8 : 30,padH:35},
      {w:24,xml:auto(D(value),{rich:false,size:naskhHeader ? 24 : 22,align:'center',spacingAfter:0}),padV:isLand ? 8 : 30,padH:45}
    ]}));
    parts.push(buildCompositeTable(mastheadRows,{width:usable,rtl:true,outerBorderSz:6,insideBorderSz:4,borderColor:'111111',cellPadV:isLand ? 10 : 30}));
  } else if (layout === 'yamal_alt') {
    parts.push(docxTable([],[[{xml:orgLines.join('')},{xml:mid},{xml:meta}]],{width:usable,colWidths:[37,26,37],rtl:true,borders:true,explicitCellBorders:true,borderColor:line,insideColor:line,outerBorderSz:4,insideBorderSz:4,repeatHeader:false,zebra:false,cellPadV:isLand ? 24 : 55,cellPadH:113,keepTogether:true}));
  } else {
    parts.push(docxTable([], [[{xml:orgLines.join('')},{xml:mid},{xml:meta}]], {width:usable,colWidths:[34,32,34],rtl:true,borders:false,repeatHeader:false,zebra:false,cellPadV:isLand ? 24 : 55,cellPadH:85,keepTogether:true}));
  }
  const afterMasthead = parts.length;
  const term = en ? (EN_TERM_MAP[opts.term] || opts.term) : opts.term, round = en ? (EN_ROUND_MAP[opts.round] || opts.round) : opts.round;
  // Translate only an explicit trailing Hijri marker after a year digit. This
  // keeps an Arabic suffix from drifting into the next English context field;
  // unmarked years and the user's stored value remain unchanged.
  const displayYear = en ? String(opts.year || '').replace(/([0-9٠-٩۰-۹])\s*ه(?:ـ|\u200c|\u200d)*\s*$/u,'$1 AH') : opts.year;
  const contextParts = [!schoolGrid && term ? (bi ? label('الفصل','Term')+': ' : '') + term : '', !schoolGrid && displayYear ? label('العام الدراسي','Academic year')+' '+D(displayYear) : '', opts.curriculumEdition ? label('مرجع المنهج','Curriculum reference')+': '+D(opts.curriculumEdition) : '', round ? (bi ? label('الدور','Session')+': ' : '') + round : '', opts.period ? label('الفترة','Period')+' '+D(en ? (EN_PERIOD_MAP[opts.period] || opts.period) : opts.period) : '', showFormBadge ? label('النموذج','Form')+' '+(EN_FORM_MAP[formLabel] && en ? EN_FORM_MAP[formLabel] : formLabel) : ''].filter(Boolean);
  // Keep timetable dates and school years in the title as text, never as stacked fractions.
  let titleXml = auto(D(title), {bold:true,size:naskhHeader ? 30 : schoolGrid ? 26 : layout === 'collection' ? 36 : compact ? 26 : worksheet ? 32 : 30,align:layout === 'academic' || worksheet ? 'start' : 'center',keepNext:true,spacingBefore:schoolGrid ? 0 : compact ? (isLand ? 2 : 15) : (isLand ? 16 : 50),spacingAfter:schoolGrid ? (isLand ? 2 : 12) : compact ? (isLand ? 2 : 15) : (isLand ? 12 : 30),enableOmml:false});
  if (contextParts.length) {
    const contextSize = naskhHeader ? 24 : schoolGrid ? 21 : compact ? 19 : 20;
    const contextRun = {font,csFont,size:contextSize,color:ink,rtl:!en,forceLtr:en};
    // Context is literal metadata, not a mathematical expression. Separate
    // direction groups keep each label/value together and preserve year ranges
    // such as 1448/1449 rather than sending them through fraction recognition.
    const contextXml = contextParts.map(part => {
      const textRuns = (part.match(/[\u0600-\u06FF][\u0600-\u06FF\s]*|[^\u0600-\u06FF]+/gu) || []).map(piece => {
        const arabic = /[\u0600-\u06FF]/.test(piece);
        const safePiece = arabic ? piece : piece.replace(/(?<![A-Za-z0-9_])[A-Za-z][A-Za-z0-9]{0,11}-[A-Za-z0-9_-]*\d[A-Za-z0-9_-]*(?![A-Za-z0-9_])/g, m => `\u200e${m}\u200e`);
        return runXml(safePiece,{...contextRun,rtl:arabic,forceLtr:!arabic,csFont:arabic ? csFont : font});
      }).join('');
      return en ? `<w:dir w:val="ltr">${textRuns}</w:dir>` : textRuns;
    }).join(runXml('   ·   ',contextRun));
    titleXml += p('',{rawRunXml:contextXml,rich:false,size:contextSize,rtl:!en,forceLtr:en,align:layout === 'academic' || worksheet ? 'start' : 'center',spacingAfter:schoolGrid ? 0 : compact ? (isLand ? 4 : 15) : (isLand ? 10 : 30)});
  }
  if (opts.simulationOnly === true) titleXml += p(label('محاكاة تدريبية — بلا إسناد تعميم رسمي','Training simulation — no official circular attribution'), {bold:true,size:17,color:mono ? '333333' : '92400E',align:'center',spacingAfter:isLand ? 8 : 20});
  if (isKey) titleXml += p(label('نموذج الإجابة — للمعلم فقط','Answer key — teacher copy'), {bold:true,size:18,color:mono ? '111111' : 'B91C1C',align:'center'});
  if (layout === 'yamal') parts.push(spP(isLand ? 6 : 15,0,false,env),titleXml,p('',{size:2,spacingAfter:isLand ? 14 : 35,lineSpacing:20,lineRule:'exact',borderBottom:{color:line,sz:4,val:'single'},rich:false}));
  else if (worksheet || layout === 'academic') parts.push(spP(isLand ? 10 : 25,0,false,env), titleXml, p('', {size:2,spacingAfter:isLand ? 18 : 45,borderBottom:{color:ink,sz:worksheet ? 10 : 6,val:'single'},rich:false}));
  else if (schoolGrid) parts.push(spP(isLand ? 6 : 25,0,false,env),titleXml,p('',{rawRunXml:runXml(pageCountLabel+': ',{size:20,font,csFont,rtl:!en,bold:true})+fieldRuns(perFormSections ? sectionPageField(sectionIndex) : 'NUMPAGES',countCache,{size:20,color:ink,font,csFont,rtl:!en}),align:'center',spacingAfter:isLand ? 6 : 25,rich:false}));
  else parts.push(spP(compact ? (isLand ? 2 : 15) : (isLand ? 12 : 35),0,false,env),buildCompositeTable([{cells:[{w:100,fill:soft,xml:titleXml,padV:compact ? (isLand ? 10 : 35) : layout === 'collection' ? (isLand ? 65 : 130) : national ? (isLand ? 18 : 40) : (isLand ? 30 : 70),padH:90}]}],{width:usable,rtl:true,outerBorderSz:admin ? 8 : 4,insideBorderSz:0,borderColor:line}),spP(0,compact ? (isLand ? 4 : 25) : (isLand ? 14 : 50),false,env));
  if (!isKey && (opts.student !== false || name)) {
    const studentCell = {xml:kv(label(arRoles.studentLbl.replace(/\s*[:：]\s*$/, ''),'Student name')+': ',name || '....................................')};
    const classCell = {xml:kv(label('الفصل / الشعبة','Class')+': ','............')}, seatCell = {xml:kv(label('رقم الجلوس','Seat no.')+': ','............')};
    // Bilingual labels need their own line. Keep the earned/max expression
    // atomic and LTR; its slash and maximum must not wrap onto separate lines.
    const scoreCell = {xml:bi
      ? p('',{align:'center',spacingAfter:12,keepNext:true,runs:biRuns(label('الدرجة','Score'), true)})
        + p('',{align:'center',rtl:false,forceLtr:true,spacingAfter:0,runs:scoreSlashRuns(fmtMark(totalMarks),en,20,'____')})
      : p('',{align:'center',runs:[{text:label('الدرجة','Score')+': ',bold:true},...scoreSlashRuns(fmtMark(totalMarks),en,20,schoolGrid ? '___' : '____')]})};
    if ((schoolGrid || national) && settings.coverMode !== 'separate') {
      // One aligned identity strip leaves the question area usable on the first page.
      const shortClass = {xml:kv(label('الشعبة','Class')+': ','........')};
      const shortSeat = {xml:kv(label('رقم الجلوس','Seat no.')+': ','..........')};
      parts.push(grid([],[[studentCell,shortClass,shortSeat,...(settings.scoreTableMode === 'total' ? [scoreCell] : [])]],{colWidths:settings.scoreTableMode === 'total' ? [41,15,22,22] : [56,19,25],repeatHeader:false,cellPadV:isLand ? 18 : 55,cellPadH:50,minRowHeight:isLand ? 300 : 500,keepTogether:true}));
    } else if (settings.coverMode === 'separate') {
      parts.push(grid([],[[studentCell]],{repeatHeader:false,cellPadV:isLand ? 55 : 100}));
      parts.push(grid([],[[classCell,seatCell,...(settings.scoreTableMode === 'total' ? [scoreCell] : [])]],{colWidths:settings.scoreTableMode === 'total' ? [36,36,28] : [1,1],repeatHeader:false,cellPadV:isLand ? 45 : 80}));
    } else parts.push(grid([],[[studentCell,classCell,seatCell,...(settings.scoreTableMode === 'total' ? [scoreCell] : [])]],{colWidths:settings.scoreTableMode === 'total' ? [39,21,18,22] : [52,25,23],borders:false,explicitCellBorders:false,cellPadV:isLand ? (compact ? 6 : 20) : (compact ? 35 : 60),cellPadH:40,repeatHeader:false}));
  } else if (!isKey && settings.scoreTableMode === 'total') parts.push(p(label('المجموع','Total marks')+': '+fmtMark(totalMarks),{align:'end',bold:true}));
  if (!isKey && settings.coverMode === 'separate') parts.push(buildSaudiCoverIntro(env,{studentGender:opts.studentGender,formLabel,count:secs.reduce((n,sec)=>n+(sec.items?.length||0),0),totalMarks}));
  const sectionRows = (secs.length ? secs : [{family:'mcq',items:[]}]).map((sec,i) => {
    const labels = SEC_META[sec.family] || SEC_META.written;
    return {title:env.num(i + 1)+'. '+(sec.title || (bi ? labels[0]+' / '+labels[1] : en ? labels[1] : labels[0])),marks:secMarks[i] ?? totalMarks};
  });
  if (!isKey && settings.scoreTableMode === 'review') {
    const staffG = normGen(opts.staffGender, 'male', 'female'), suffix = staffG === 'female' ? 'ة' : staffG === 'neutral' ? '/ة' : '';
    const recordSize = csFont === 'Noto Naskh Arabic' ? 23 : 21;
    // 17pt explicit leading keeps the six writable rows close to 9mm each;
    // Noto's natural ascent/descent must not turn a 54mm mirror into 72mm.
    const reviewP = (text, more = {}) => p(text,{size:recordSize,spacingBefore:0,spacingAfter:0,lineSpacing:isLand ? 280 : 340,lineRule:'exact',...more});
    const roles = [[`المصحح${suffix}`,'Grader'],['التوقيع','Signature'],[`المراجع${suffix}`,'Reviewer'],['التوقيع','Signature'],[`المدقق${suffix}`,'Auditor'],['التوقيع','Signature']];
    const rows = roles.map(([ar,eng], idx) => {
      const isStart = idx === 0 || idx === 3;
      const totalXml = isStart
        ? reviewP(label(idx === 0 ? 'الدرجة النهائية رقمًا' : 'الدرجة النهائية كتابةً',idx === 0 ? 'Final mark in figures' : 'Final mark in words'),{bold:true,align:'center',spacingAfter:isLand ? 50 : 100})
          + (idx === 0 ? reviewP('',{runs:scoreSlashRuns(fmtMark(totalMarks),en,recordSize,'________________'),align:'center',rtl:false,forceLtr:true}) : reviewP('........................................',{align:'center'}))
        : reviewP('');
      return {h:isLand ? 380 : 510,cells:[
        {w:bi ? 26 : 18,fill:soft,xml:reviewP(label(ar,eng),{bold:true,align:'center'}),padV:0,padH:60},
        {w:bi ? 34 : 42,xml:reviewP(''),padV:0,padH:60},
        {w:40,xml:totalXml,vMerge:isStart?'restart':'continue',padV:0,padH:90}
      ]};
    });
    const reviewParts = [spP(isLand ? 16 : 35,0,false,env),buildCompositeTable(rows,{width:usable,rtl:!en,outerBorderSz:6,insideBorderSz:4,borderColor:line,cellPadV:0})];
    if (layout === 'school' && settings.coverMode !== 'separate') parts.splice(afterMasthead,0,...reviewParts);
    else parts.push(...reviewParts);
  } else if (!isKey && settings.scoreTableMode === 'sections') {
    const rows = sectionRows.map(sec => [sec.title,fmtMark(sec.marks),'']);
    rows.push([{text:label('المجموع','Total'),bold:true,fill:soft},{text:fmtMark(totalMarks),bold:true,fill:soft},'']);
    parts.push(spP(isLand ? 16 : 35,0,false,env),grid([label('القسم','Section'),label('الدرجة المخصصة','Allocated marks'),label('الدرجة المستحقة','Earned marks')],rows,{colWidths:[44,28,28]}));
    parts.push(docxTable([],[[{xml:p(label('المجموع كتابةً','Total in words')+': ...................',{size:18})},{xml:p(label(arRoles.staffDet[0],'Grader and signature')+': .............',{size:18})},{xml:p(label(arRoles.staffDet[1],'Reviewer and signature')+': .............',{size:18})}]],{width:usable,colWidths:[2,1,1],borders:false,rtl:!en,repeatHeader:false,zebra:false,cellPadV:isLand ? 35 : 65,cellPadH:40}));
  } else if (!isKey && ['administrative','questions'].includes(settings.scoreTableMode)) {
    const flat = secs.flatMap(sec => sec.items || []);
    const mirrorRows = settings.scoreTableMode === 'questions' && flat.length ? flat.flatMap(({q,idx}) => {
      if (['reading_comprehension', 'listening'].includes(q.type) && Array.isArray(q.subQuestions) && q.subQuestions.length) return q.subQuestions.map((sq,si) => ({title:label('السؤال','Question')+' '+env.num(idx+1)+'.'+env.num(si+1),marks:itemPts(sq)}));
      return [{title:label('السؤال','Question')+' '+env.num(idx+1),marks:itemPts(q)}];
    }) : sectionRows;
    // Conservative row budgets include wrapped section names. Explicit continuation
    // headings avoid reader-specific repeated-table headers intruding into margins.
    const chunks = []; let chunk = [], used = 0;
    for (const row of mirrorRows) {
      const cost = Math.max(1,Math.ceil((row.title+' ('+fmtMark(row.marks)+')').length/(isLand ? 40 : 28)));
      const budget = isLand ? (chunks.length ? (bi ? 11 : 15) : (bi ? 7 : 10)) : (chunks.length ? (bi ? 18 : 24) : (bi ? 12 : 16));
      if (chunk.length && used + cost > budget) { chunks.push(chunk); chunk = []; used = 0; }
      chunk.push(row); used += cost;
    }
    if (chunk.length) chunks.push(chunk);
    if (!chunks.length) chunks.push([]);
    // A separate cover includes both the marking rows and their sign-off block.
    // Keep its handwriting rows and font sizes, while avoiding inherited leading
    // and paragraph gaps that can strand the totals/signers on an extra page.
    const mirrorParagraphs = settings.coverMode === 'separate' ? {lineSpacing:240,paragraphSpacingBefore:0,paragraphSpacingAfter:0} : {};
    chunks.forEach((entries,ci) => {
      const last = ci === chunks.length-1, rows = entries.map(row => [row.title+' ('+fmtMark(row.marks)+')','','','','','','']);
      if (last) rows.push([{text:label('المجموع','Total')+' ('+fmtMark(totalMarks)+')',bold:true,fill:soft},'','','','','','']);
      parts.push(spP(ci ? 0 : (isLand ? 20 : 45),0,false,env));
      // The first cover already identifies the table through its column headings.
      // Keep an explicit heading for inline records and every continuation page.
      if (ci > 0 || settings.coverMode !== 'separate') parts.push(p(label('مرآة رصد الدرجات','Marking record')+(ci ? label(' — متابعة',' — continued') : ''),{bold:true,size:20,keepNext:true,spacingAfter:isLand ? 22 : 45,pageBreakBefore:ci>0}));
      const recordSize = csFont === 'Noto Naskh Arabic' ? 23 : 20;
      parts.push(grid([label(settings.scoreTableMode === 'questions' ? 'الفقرة والدرجة المخصصة' : 'القسم والدرجة المخصصة',settings.scoreTableMode === 'questions' ? 'Item / Max marks' : 'Section / Max marks'),label('الدرجة رقمًا','Numeric mark'),label('الدرجة كتابةً','Written mark'),label(arRoles.graderName,'Grader'),label('التوقيع','Signature'),label(arRoles.reviewerName,'Reviewer'),label('التوقيع','Signature')],rows,{colWidths:[24,10,16,16,9,16,9],fontSize:recordSize,headerFontSize:recordSize,minRowHeight:isLand ? 380 : 510,cellPadV:isLand ? 35 : 65,cellPadH:45,repeatHeader:false,keepWithNext:last,...mirrorParagraphs}));
    });
    parts.push(spP(isLand ? 24 : 50,0,true,env),grid([label('جمعه','Totalled by'),label('راجعه','Reviewed by'),label('دققه','Audited by')],[[label('الاسم','Name')+': ....................',label('الاسم','Name')+': ....................',label('الاسم','Name')+': ....................'],[label('التوقيع','Signature')+': ................',label('التوقيع','Signature')+': ................',label('التوقيع','Signature')+': ................']],{colWidths:[1,1,1],repeatHeader:false,keepTogether:true,fontSize:20,headerFontSize:20,cellPadV:isLand ? 45 : 85,...mirrorParagraphs}));
  }
  return parts.join('');
}
function buildSaudiCoverIntro(env,{studentGender,formLabel,count,totalMarks}) {
  const en=env.headerLanguage==='en',bi=env.headerLayout==='bilingual',label=(ar,eng)=>bi?ar+' / '+eng:en?eng:ar,p=(t,o={})=>docxParagraph(t,{size:18,font:env.font,csFont:env.csFont,rtl:!en,forceLtr:en,spacingAfter:45,enableOmml:false,...o});
  const identity=shortDocumentCode(env.documentId)+(formLabel?' · '+formLabel:'');
  const instruction=en?'Keep this cover with the question pages. Check the document code and page count before handing in your work.':studentGender==='girls'?'احتفظي بالغلاف مع صفحات الأسئلة، وتحققي من تطابق رمز الورقة واكتمال الصفحات قبل التسليم.':'احتفظ بالغلاف مع صفحات الأسئلة، وتحقق من تطابق رمز الورقة واكتمال الصفحات قبل التسليم.';
  // A short instruction and one metadata line leave the cover's writing rows
  // intact even with fonts whose natural Arabic line metrics are taller.
  return p(label('قبل البدء','Before you begin')+': '+instruction,{spacingBefore:90,keepNext:true,rich:false})
    +p(label('عدد الفقرات','Questions')+': '+env.num(count)+' · '+label('المجموع','Total marks')+': '+env.fmtMark(totalMarks)+' · '+label('رمز الورقة','Document')+': '+identity,{size:16,align:'center',spacingAfter:65,rich:false});
}
function buildSaudiCoverTransition(env) {
  // The cover owns the exam identity and student fields. Questions begin on a
  // fresh page without asking for the same information a second time.
  return docxParagraph('',{font:env.font,csFont:env.csFont,size:2,pageBreakBefore:true,keepNext:true,spacingBefore:0,spacingAfter:0,lineSpacing:20,lineRule:'exact',rich:false});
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
  const isLand = env.orientation === 'landscape';
  const [tAr, tEn, iAr, iEn] = SEC_META[family] || SEC_META.written;
  const schoolPaper = env.isSaudi && env.questionLayout === 'table';
  const naskh = csFont === 'Noto Naskh Arabic';
  const sans = csFont === 'Noto Sans Arabic';
  const isClassic = colorKey === 'bw', barFill = isClassic ? 'F3F4F6' : pal.tint, barBorder = isClassic ? '111827' : pal.border;
  const customTitle = secMeta?.title ? String(secMeta.title).trim() : '';
  const customInstr = secMeta?.instructions ? String(secMeta.instructions).trim() : '';
  const titleText = isLtr ? `Section ${num(secIdx + 1)}: ${customTitle || tEn}` : `القسم ${SAUDI_ORD[secIdx] || AR_D(secIdx + 1)} : ${customTitle || tAr}`;
  const base = formatSaudiMarkLabel(secMark, isLtr, fmtMark), cnt = secItems.length;
  const pts = secItems.map(({ q }) => itemPts(q));
  const u0 = pts.every(p => p > 0) ? (new Set(pts).size === 1 ? pts[0] : 0) : round2(secMark / (cnt || 1));
  const unit = cnt > 1 && u0 > 0 && Math.abs(round2(u0 * cnt) - round2(secMark)) < 0.01 && (pts[0] > 0 || Math.abs(u0 * 2 - Math.round(u0 * 2)) < 0.001) ? u0 : 0;
  const markLabel = unit
    ? (isLtr ? `${cnt} items × ${fmtMark(unit)} = ${base}` : `${cnt === 2 ? 'فقرتان' : (cnt <= 10 ? `${num(cnt)} فقرات` : `${num(cnt)} فقرة`)} × ${fmtMark(unit)} = ${base}`)
    : base;
  const bannerTbl = docxTable([], [
    [
      { xml: docxParagraph(titleText, { bold: true, size: naskh || sans ? 26 : 23, color: '111827', font, csFont, rtl: !isLtr, forceLtr: isLtr, keepNext: true, spacingBefore: isLand ? 4 : 14, spacingAfter: isLand ? 4 : 14, enableOmml: false }), fill: schoolPaper ? barFill : 'FFFFFF' },
      { xml: docxParagraph(isLtr ? 'Score' : 'الدرجة', { size: 17, font, csFont, align: 'center', keepNext: true, spacingBefore: 0, spacingAfter: isLand ? 16 : 70, rich: false }), fill: 'FFFFFF' },
      { xml: docxParagraph(markLabel, { bold: true, size: naskh ? (unit ? 23 : 25) : (unit ? 20 : 22), color: '111827', font, csFont, rtl: !isLtr, forceLtr: isLtr, align: 'center', keepNext: true, spacingBefore: isLand ? 4 : 14, spacingAfter: isLand ? 4 : 14, rich: false }), fill: schoolPaper ? barFill : 'FFFFFF' },
    ],
    [{ xml: docxParagraph(customInstr || (isLtr ? iEn : iAr), { size: naskh ? 24 : 21, color: '1F2937', font, csFont, rtl: !isLtr, forceLtr: isLtr, keepNext: true, spacingBefore: isLand ? 2 : 10, spacingAfter: isLand ? 2 : 10, borderBottom: schoolPaper ? null : {color:barBorder,sz:4,val:'single'}, enableOmml: false }), fill: 'FFFFFF', span: 3 }],
  ], {
    width: usable, rtl: !isLtr, font, csFont, borders: schoolPaper, outerBorderSz: 8, insideBorderSz: 4, borderColor: barBorder, insideColor: barBorder, explicitCellBorders:schoolPaper,
    colWidths: unit ? [5.6, 0.9, 3.5] : [7.0, 1.3, 1.7], repeatHeader: false, zebra: false, cellPadV: isLand ? 10 : 30, cellPadH: 60, keepTogether: true,
  });
  if (!Array.isArray(secMeta?.wordBank) || !secMeta.wordBank.length) return bannerTbl;
  const wbLbl = isLtr ? 'Word Bank: ' : 'بنك الكلمات: ';
  const wbTxt = secMeta.wordBank.map(w => String(w || '').trim()).filter(Boolean).join('   ·   ');
  return bannerTbl + docxParagraph('', {
    align: 'center', size: 19, color: '111827', font, csFont, rtl: !isLtr, forceLtr: isLtr, keepNext: true,
    shadingFill: 'F8FAFC', borderBox: { color: barBorder, sz: 4 }, spacingBefore: isLand ? 14 : 40, spacingAfter: isLand ? 16 : 45, enableOmml: false,
    runs: [{ text: wbLbl, bold: true }, { text: wbTxt, bold: false }],
  });
}

function buildSaudiClosingBlock(env, { opts, isKey, pairTag, teacherCopy = isKey }) {
  const { usable, pal, colorKey, isLtr, font, csFont } = env;
  const isLand = env.orientation === 'landscape';
  const isClassic = colorKey === 'bw';
  const roles = saudiRoleLabels(opts, isLtr, isKey);
  const studG = normGen(opts.studentGender, 'boys', 'girls');
  const closingAr = studG === 'girls' ? 'انتهت الأسئلة — مع تمنياتنا لكنّ بالتوفيق والنجاح' : 'انتهت الأسئلة — مع تمنياتنا لكم بالتوفيق والنجاح';
  const parts = [];
  if (!isKey) {
    parts.push(docxParagraph(isLtr ? 'End of Questions — Best Wishes for Your Success' : closingAr, {
      bold: true, size: 19, color: '111827', font, csFont, rtl: !isLtr, forceLtr: isLtr, align: 'center',
      shadingFill: isClassic ? 'F3F4F6' : pal.soft, borderBox: { color: isClassic ? '111827' : pal.border, sz: 6 }, spacingBefore: isLand ? 55 : 90, spacingAfter: isLand ? 12 : 55, keepNext: true, enableOmml: false,
    }));
  }
  const sig = (role, val, sl) => {
    const vr = val ? (isLtr ? hasArTxt(val) : !isMostlyLatin(val)) : !isLtr;
    return {
      xml: docxParagraph('', {
        align: 'center', size: 19, color: '111827', font, csFont, rtl: !isLtr, forceLtr: isLtr, spacingBefore: isLand ? 8 : 16, spacingAfter: isLand ? 16 : 32, keepNext: true, enableOmml: false,
        runs: [{ text: `${role}: `, bold: true }, { text: val || '........................', color: '1E293B', rtl: vr, forceLtr: !vr }],
      }) + docxParagraph(`${sl}: ........................`, { keepNext: !!pairTag?.id, size: 18, color: '475569', font, csFont, rtl: !isLtr, forceLtr: isLtr, align: 'center', spacingAfter: isLand ? 4 : 8, enableOmml: false }),
    };
  };
  const signedKey = teacherCopy && opts.keySignatures === true;
  const byline = signedKey ? (isLtr ? 'Prepared by' : opts.staffGender === 'female' ? 'معدّة الأسئلة' : opts.staffGender === 'male' ? 'معدّ الأسئلة' : 'إعداد الأسئلة') : roles.teacherRole;
  if (opts.closingSignatures === true || signedKey) parts.push(docxTable([], [[
    sig(byline, String(opts.teacher || '').trim(), isLtr ? 'Signature' : 'التوقيع'),
    sig(roles.principalRole, String(opts.principal || '').trim(), isLtr ? 'Signature / Stamp' : 'التوقيع / الختم'),
  ]], {
    width: usable, rtl: !isLtr, font, csFont, borders: false, colWidths: [1, 1], repeatHeader: false, zebra: false, cellPadV: isLand ? 14 : 24, cellPadH: 70, keepTogether: true,
  }));
  if (opts.simulationOnly === true) {
    parts.push(docxParagraph(isLtr ? 'Training simulation — no official circular attribution' : 'محاكاة تدريبية — بلا إسناد تعميم رسمي', {
      bold: true, size: 16, color: isClassic ? '333333' : '92400E', font, csFont, rtl: !isLtr, forceLtr: isLtr, align: 'center', spacingBefore: isLand ? 8 : 16, spacingAfter: isLand ? 6 : 12, enableOmml: false,
    }));
  }
  if (pairTag && pairTag.id) {
    parts.push(docxParagraph('', {
      size: 15, color: '64748B', font, csFont, align: 'center', spacingBefore: isLand ? 10 : 20, spacingAfter: isLand ? 4 : 10, enableOmml: false,
      runs: [{ text: 'رمز المطابقة: ', rtl: true }, ...pairTagRuns({ ...pairTag, id: shortDocumentCode(pairTag.id) }, { size: 15, color: '475569', font, csFont })],
    }));
  }
  return parts.join('');
}

function estimateDocxPages(questions, { showSig, mirror, tpl, passageLookup, orientation = 'portrait' }) {
  const isLand = orientation === 'landscape';
  let mm = (showSig ? (mirror === 'detailed' ? (isLand ? 58 : 92) : (isLand ? 46 : 74)) : (isLand ? 38 : 58)) + (isLand ? 16 : 24);
  const seenP = new Set();
  for (const q of questions || []) {
    if (q.p && !seenP.has(q.p)) {
      seenP.add(q.p);
      const ps = typeof passageLookup === 'function' ? passageLookup(q.p) : null;
      if (ps) mm += 14 + Math.ceil(String(ps.text || '').length / (isLand ? 124 : 86)) * 5.6;
    } else if (q.passage) {
      mm += 10 + Math.ceil(String(q.passage).length / (isLand ? 124 : 86)) * 5.4;
    }
    const opts = Array.isArray(q.o) ? q.o : (Array.isArray(q.options) ? q.options : []);
    const fam = questionFamily(q);
    mm += (isLand ? 7 : 9) + Math.floor(String(q.q || q.stem || '').length / (isLand ? 110 : 75)) * 4.5 + ((q.img || q.media?.src) ? (isLand ? 38 : 46) : 0);
    if (fam === 'mcq' && opts.length) {
      const lay = optionLayoutKind(opts);
      mm += lay === '4col' ? (isLand ? 9 : 11) : lay === '2col' ? (isLand ? 14 : 20) : opts.reduce((s, o) => s + 8 + Math.floor(optText(o).length / (isLand ? 110 : 75)) * 4.5, 2);
      if (tpl === 'worksheet') mm += 18;
      else if (tpl === 'booklet') mm += 26;
    } else if (fam === 'written' || fam === 'fill') {
      mm += LONG_TYPES.has(String(q.type || '')) ? (isLand ? 34 : 42) : fam === 'fill' ? (isLand ? 14 : 18) : (isLand ? 24 : 34);
    } else {
      mm += isLand ? 11 : 14;
    }
  }
  return Math.max(1, Math.ceil(mm / (isLand ? 175 : 250)));
}

const KEY_RED = 'DC2626';
const KEY_BG = 'FEF08A';

function renderQuestionBlock(q, qi, ctx) {
  const { media, usable, pal, isLtr, isSaudi, isDetailed = false, letters, num, fmtMark, D, tpl, pageIdx, svgByPath, passageLookup, state, font = 'Arial', csFont = font, inPlaceKey = false, showItemPts = false, isLastItem = false } = ctx;
  const fOpts = { font, csFont };
  const isLand = ctx.orientation === 'landscape';
  const schoolPaper = isSaudi && ctx.questionLayout === 'table';
  const naskh = csFont === 'Noto Naskh Arabic';
  const sans = csFont === 'Noto Sans Arabic';
  const largeText = ctx.textSize === 'large';
  const stemSize = largeText ? 32 : isSaudi ? (naskh ? 26 : sans ? 25 : 23) : 22;
  const optionSize = largeText ? 30 : isSaudi ? (naskh ? 25 : sans ? 24 : 22) : 21;
  const questionLeading = (text = '', option = false) => {
    if (!isSaudi || !sans) return {};
    const value = String(text), letters = (value.match(/[\u0621-\u064A]/g) || []).length;
    const marks = (value.match(/[\u064B-\u065F\u0670]/g) || []).length;
    return {lineSpacing: marks >= 4 && marks >= letters * .25 ? 432 : option ? 396 : 400, lineRule:'atLeast'};
  };
  const qGap = isLand ? (schoolPaper ? 6 : isDetailed ? 36 : 14) : (schoolPaper ? 28 : isDetailed ? 148 : 40);
  const stemGap = isLand ? 2 : (isDetailed ? 30 : 6);
  const stemPad = isLand ? 2 : (schoolPaper ? 10 : isDetailed ? 20 : 10);
  const optPadV = isLand ? (schoolPaper ? 10 : isDetailed ? 16 : 10) : (schoolPaper ? 40 : isDetailed ? 44 : 24);
  const optCellSp = isLand ? 2 : (schoolPaper ? 10 : isDetailed ? 18 : 12);
  const out = [];
  if (q.p && q.p !== state.lastP) {
    const ps = typeof passageLookup === 'function' ? passageLookup(q.p) : null;
    if (ps) {
      const pLtr = isMostlyLatin(ps.text || ps.title || ''), pBase = { font, csFont, rtl: !pLtr, forceLtr: pLtr, enableOmml: false };
      out.push(docxParagraph(D(ps.title || (pLtr ? 'Reading Passage' : 'نص القراءة')), { ...pBase, bold: true, size: 22, color: pal.main, keepNext: true, spacingBefore: isLand ? 40 : 80, spacingAfter: isLand ? 20 : 40, shadingFill: 'F1F5F9', borderBottom: { color: pal.border, sz: 6, val: 'single' } }));
      const paras = String(ps.text || '').split(/\r?\n+/).map(s => s.trim()).filter(Boolean);
      const keepShort = paras.length <= 2 && String(ps.text || '').length <= 650;
      paras.forEach((pTxt, pi) => out.push(docxParagraph(D(pTxt), { ...pBase, size: isSaudi ? stemSize : 20, color: '1E293B', keepNext: keepShort || (pi === 0 && pTxt.length <= 380), spacingBefore: isLand ? 12 : 20, spacingAfter: pi === paras.length - 1 ? (isLand ? 40 : 80) : (isLand ? 20 : 40), shadingFill: 'F8FAFC' })));
    }
  } else if (!q.p && q.passage && q.passage !== state.lastInlineP) {
    const passageText = typeof q.passage==='string' ? q.passage : [q.passage.title,q.passage.text || q.passage.body].filter(x=>typeof x==='string').join('\n');
    const paras = passageText.trim().split(/\r?\n+/).map(s => s.trim()).filter(Boolean), pLtr = isLtr || isMostlyLatin(passageText);
    const keepShort = paras.length <= 2 && passageText.length <= 650;
    paras.forEach((pTxt, pi) => out.push(docxParagraph(D(pTxt), { ...questionLeading(pTxt), size: isSaudi ? stemSize : 20, color: '1E293B', font, csFont, rtl: !pLtr, forceLtr: pLtr, keepNext: keepShort || (pi === 0 && pTxt.length <= 380), spacingBefore: pi === 0 ? (isLand ? 30 : 60) : (isLand ? 12 : 20), spacingAfter: pi === paras.length - 1 ? (isLand ? 36 : 75) : (isLand ? 20 : 40), shadingFill: 'F8FAFC', borderStart: { color: pal.border, sz: 14 }, enableOmml: false })));
  }
  state.lastP = q.p || null;
  state.lastInlineP = q.passage || null;

  const baseStem = D(q.q || q.stem || ''), qLtr = isLtr || isMostlyLatin(baseStem), fam = questionFamily(q);
  const qPts = showItemPts ? itemPts(q) : 0;
  const qStem = qPts > 0 ? `${baseStem} (${formatSaudiMarkLabel(qPts, qLtr, fmtMark)})` : baseStem;
  const rawOpts = optsOf(q), qOpts = rawOpts.map(optText);
  const qLets = qLtr === isLtr ? letters : optionLettersFor(qLtr);
  const ansStr = (item, lets, ltr) => { const k = resolveKeyEntry(item, lets, ltr, D); return k.text !== '—' ? k.text : k.code; };
  const imgPath = q.img || q.media?.src || '', resolvedImage = svgByPath?.get?.(imgPath) || '';
  const svgText = q.media?.svg || (typeof resolvedImage === 'string' && /^\s*<svg\b/i.test(resolvedImage) ? resolvedImage : '');
  const mMaxW = Number(q.media?.maxW) > 0 ? Number(q.media.maxW) : (q.media?.compact ? 44 : 86);
  const mMaxH = Number(q.media?.maxH) > 0 ? Number(q.media.maxH) : (q.media?.compact ? (isLand ? 20 : 25) : (isLand ? 34 : 48));
  let pushedMedia = false;
  let mediaHeight = 0;
  const pushMedia = () => {
    if (pushedMedia) return;
    // A full-height portrait drawing would run off an A4 landscape page.
    const image = printImageDrawing(q, media, svgByPath, `fig-${pageIdx}-${qi + 1}`, {maxW: mMaxW, maxH: mMaxH, limitH: isLand ? 130 : 220});
    if (!image.drawing) return;
    let xml = docxParagraph('', {rawRunXml: image.drawing, align: 'center', keepNext: true, spacingBefore: isLand ? 8 : 24, spacingAfter: isLand ? 10 : 30});
    if (image.caption) xml += docxParagraph(D(image.caption), {font, csFont, size: 18, align: 'center', rtl: !qLtr, keepNext: true, spacingAfter: isLand ? 10 : 30, enableOmml: false});
    out.push(schoolPaper ? qT([], [[{xml, vAlign: 'center'}]], {borders: true, borderColor: '111111', insideColor: '111111', colWidths: [usable], cellPadV: isLand ? 12 : 35, cellPadH: 50, keepTogether: true}) : xml);
    mediaHeight = image.heightMm + Math.ceil(image.caption.length / (isLand ? 105 : 72)) * 6; pushedMedia = true;
  };
  const qP = (t, o = {}) => docxParagraph(t, { font, csFont, rtl: !qLtr, forceLtr: qLtr, ...questionLeading(t), ...o, ...(largeText && String(t || '').trim() && Number(o.size) > 10 ? {size:Math.max(30, Number(o.size))} : {}) });
  const qT = (h, r, o = {}) => docxTable(h, r, { width: usable, rtl: !qLtr, font, csFont, repeatHeader: false, zebra: false, ...questionLeading('',true), ...o });
  const pillCell = (kn = false) => ({ xml: qP(num(qi + 1), { bold: true, size: isSaudi ? optionSize : 19, color: isSaudi ? '111111' : 'FFFFFF', align: 'center', keepNext: kn, spacingBefore: stemPad, spacingAfter: 0, enableOmml: false }), fill: isSaudi ? 'FFFFFF' : pal.main, vAlign: 'top' });
  const stemCell = (fill = '', kn = false) => ({ xml: qP(qStem, { rich: !literalGap30(q, baseStem), bold: !isSaudi, size: stemSize, color: '0A1628', keepNext: kn, keepLines: true, spacingBefore: stemPad, spacingAfter: stemPad, richMode: 'full' }), fill, vAlign: 'top' });
  const keyAnsP = (txt, rtlDir, sp = { before: 40, after: 40 }, indent = 0, kn = false) => docxParagraph(txt, {
    bold: true, underline: true, size: 21, color: KEY_RED, shadingFill: KEY_BG, font, csFont,
    rtl: rtlDir, forceLtr: !rtlDir, indentStart: indent, keepNext: kn, spacingBefore: sp.before, spacingAfter: sp.after, richMode: 'full',
  });
  const keyWrite = (item, lets, ltr, nW, indent = 200, keepTail = false) => {
    const sb = isLand ? 78 : 120, sa = isLand ? 20 : 36;
    if (!inPlaceKey) return docxWritingLines(nW, { rtl: !ltr, font, csFont, spacingBefore: sb, spacingAfter: sa, indentStart: indent, size: 21, keepWithNext:keepTail });
    const t = ansStr(item, lets, ltr);
    return keyAnsP(t, !(ltr || isMostlyLatin(t)), { before: sb, after: sa }, indent, nW > 1 || keepTail)
      + (nW > 1 ? docxWritingLines(nW - 1, { rtl: !ltr, font, csFont, spacingBefore: sb, spacingAfter: sa, indentStart: indent, size: 21, keepWithNext:keepTail }) : '');
  };

  const matchTable = (item, ltr, width, keepTail = false) => {
    // Matching has ten letter labels in the standalone HTML renderer. Keep
    // the MCQ/OMR six-option limit separate; longer matching lists use numbers.
    const lets = ltr ? ['A','B','C','D','E','F','G','H','I','J'] : ['أ','ب','ج','د','هـ','و','ز','ح','ط','ي'];
    const matchNum = value => ltr ? String(value) : num(value);
    const {left, right} = resolveMatchingColumns(item), rowCount = Math.max(left.length, right.length);
    const rawLeft = Array.isArray(item.items) && item.items.length ? item.items : item.matchLeft || [];
    const rawRight = Array.isArray(item.targets) ? item.targets : Array.isArray(item.categories) ? item.categories : item.matchRight || [];
    const sourceOf = (entry, index, raw) => raw.find?.(value => value && typeof value === 'object' && String(value.id) === entry?.id) || raw[index];
    const visibleLabel = (entry, source) => source && typeof source === 'object' && source.media ? String(source.text ?? source.label ?? source.value ?? '') : entry?.text || '';
    const imageCell = (cell, source, name) => {
      const image = printImageDrawing(source, media, svgByPath, name, {maxW: 45, maxH: 28, limitW: 70, limitH: 55});
      if (!image.drawing) return cell;
      let xml = cell && typeof cell === 'object' ? cell.xml : docxParagraph(cell || '', {font, csFont, size: optionSize, rtl: !ltr, keepNext: true, spacingAfter: 20});
      xml += docxParagraph('', {rawRunXml: image.drawing, align: 'center', keepNext: false, spacingAfter: 15});
      if (image.caption) xml += docxParagraph(D(image.caption), {font, csFont, size: 18, align: 'center', rtl: !ltr, spacingAfter: 15, enableOmml: false});
      return {xml, vAlign: 'center'};
    };
    if (!rowCount) return docxWritingLines(2, {rtl: !ltr, font, csFont, spacingBefore: isLand ? 80 : 140, spacingAfter: isLand ? 22 : 40, keepWithNext: keepTail});
    const key = inPlaceKey && item.answerKey && typeof item.answerKey === 'object' && !Array.isArray(item.answerKey) ? item.answerKey : null;
    const rows = Array.from({length: rowCount}, (_, index) => {
      const entry = left[index];
      const leftSource = sourceOf(entry, index, rawLeft), rightSource = sourceOf(right[index], index, rawRight);
      const leftLabel = visibleLabel(entry, leftSource), rightLabel = visibleLabel(right[index], rightSource);
      let leftCell = entry ? `${matchNum(index + 1)}) ${D(leftLabel)}   (     )` : '';
      if (key && entry) {
        const value = key[entry.id] ?? key[entry.text];
        const rightIndex = value !== undefined ? right.findIndex(target => target.id === String(value) || target.text.trim() === String(value).trim()) : -1;
        const badge = rightIndex >= 0 ? (lets[rightIndex] || matchNum(rightIndex + 1)) : (value !== undefined ? D(value) : '');
        if (badge) leftCell = {xml: docxParagraph('', {font, csFont, rtl: !ltr, forceLtr: ltr, size: isSaudi ? optionSize : 19, color: '0A1628', spacingBefore: isLand ? 8 : 16, spacingAfter: isLand ? 8 : 16, enableOmml: false, runs: [{text: `${matchNum(index + 1)}) ${D(leftLabel)}   `}, {text: `( ${badge} )`, bold: true, underline: true, shading: KEY_BG, color: KEY_RED}]})};
      }
      return [imageCell(leftCell, leftSource, `match-${pageIdx}-${qi + 1}-left-${index}`), imageCell(right[index] ? `${lets[index] || matchNum(index + 1)}) ${D(rightLabel)}` : '', rightSource, `match-${pageIdx}-${qi + 1}-right-${index}`)];
    });
    return qT(ltr ? ['Column (A)', 'Column (B)'] : ['العمود (أ)', 'العمود (ب)'], rows, {width, rtl: !ltr, borders: !isSaudi || schoolPaper, headerFill: isSaudi && !schoolPaper ? 'FFFFFF' : pal.tint, headerColor: pal.main, borderColor: '94A3B8', insideColor: 'CBD5E1', colWidths: [1.1, 1], fontSize: isSaudi ? optionSize : 19, headerFontSize: isSaudi ? optionSize : 19, cellPadV: isLand ? (schoolPaper ? 32 : 45) : (schoolPaper ? 65 : 90), cellPadH: schoolPaper ? 70 : 150, keepTogether: rowCount <= 8, keepWithNext: keepTail});
  };

  const optGrid = (opts, rawList, item, ltr, saudiBox, tblW, sz, padV, padH, keepTail = false, leading = null) => {
    const lets = optionLettersFor(ltr), hitSet = inPlaceKey ? new Set(matchOptionIndices(rawList, item)) : null;
    // A padded final pair of cells looks like an unanswered option to Word
    // importers. Give odd-length lists a full-width row per choice instead,
    // except on wide landscape pages where 5 short choices fit on one row with zero blanks.
    const hasOptImg = rawList.some(o => o && typeof o === 'object' && (o.media?.src || o.media?.svg || o.img));
    let cols;
    if (isLand) {
      const hasMatrixOrLong = opts.some(s => /\[\s*\[[^\]]+\]\s*(?:,\s*\[[^\]]+\]\s*)+\]/.test(String(s || '')) || String(s || '').length > (largeText ? 44 : 58));
      if (hasMatrixOrLong) cols = 1;
      else if (!hasOptImg && opts.length <= 4 && opts.every(s => String(s || '').trim().length <= (largeText ? 16 : 22))) cols = Math.min(4, opts.length);
      else if (!hasOptImg && opts.length === 5 && opts.every(s => String(s || '').trim().length <= (largeText ? 10 : 14))) cols = 5;
      else if (saudiBox && opts.length % 2) cols = 1;
      else cols = Math.min(2, opts.length);
    } else {
      const lay = optionLayoutKind(opts);
      cols = lay === '4col' ? Math.min(4, opts.length) : lay === '1col' || (saudiBox && opts.length % 2) ? 1 : Math.min(2, opts.length);
    }
    const totalRows = Math.ceil(opts.length / cols), rows = [], hasSigned = opts.some(s => SIGNED_NUM_RE.test(s.trim()));
    const tabW = cols >= 4 ? 380 : cols === 2 ? 420 : 460, valW = Math.max(600, Math.floor(tblW / cols) - tabW), sAlign = cols >= 4 ? 'center' : 'start';
    for (let r = 0; r < opts.length; r += cols) {
      const kn = keepTail || Math.floor(r / cols) < totalRows - 1, row = [];
      for (let c = 0; c < cols; c++) {
        const idx = r + c;
        if (idx < opts.length) {
          const txt = D(opts[idx]), oLtr = ltr || isMostlyLatin(txt), lChar = lets[idx] || num(idx + 1), hit = !!(hitSet && hitSet.has(idx));
          const omml = (hasSigned && PLAIN_NUM_RE.test(txt.trim())) || (SIGNED_NUM_RE.test(txt.trim()) && txt.includes('\u066B'));
          if (saudiBox) {
            row.push(
              { xml: docxParagraph(lChar, { ...questionLeading(lChar,true), bold: true, underline: hit, size: isSaudi ? optionSize : 20, color: hit ? KEY_RED : pal.main, font, csFont, rtl: !ltr, forceLtr: ltr, align: 'center', keepNext: kn, spacingBefore: optCellSp, spacingAfter: optCellSp, enableOmml: false }), fill: hit ? KEY_BG : pal.tint },
              { xml: omml ? docxParagraph('', { ...questionLeading(txt,true), rawRunXml: inlineOmmlNum(txt.trim(), sz, hit ? KEY_RED : '0F172A'), font, csFont, rtl: !ltr, align: sAlign, keepNext: kn, keepLines: true, spacingBefore: optCellSp, spacingAfter: optCellSp }) : docxParagraph(txt, { ...questionLeading(txt,true), bold: hit, underline: hit, size: sz, color: hit ? KEY_RED : '0F172A', font, csFont, rtl: !oLtr, forceLtr: oLtr, align: sAlign, keepNext: kn, keepLines: true, spacingBefore: optCellSp, spacingAfter: optCellSp, richMode: 'full' }), fill: hit ? KEY_BG : 'FFFFFF' },
            );
          } else {
            row.push({
              fill: hit ? KEY_BG : '',
              xml: docxParagraph('', {
                ...questionLeading(txt,true), size: sz, color: hit ? KEY_RED : '1E293B', bold: hit, underline: hit, font, csFont, rtl: !ltr, forceLtr: ltr, keepNext: kn, keepLines: true, spacingBefore: isLand ? 6 : 14, spacingAfter: isLand ? 6 : 14, richMode: 'full',
                runs: [{ text: ltr ? `(${lChar})  ` : `(${lChar})\u200F  `, bold: true, color: hit ? KEY_RED : pal.main, rich: false }, omml ? { rawXml: inlineOmmlNum(txt.trim(), sz, hit ? KEY_RED : '1E293B') } : { text: txt, rtl: !oLtr, rich: true }],
              }),
            });
          }
          const image = printImageDrawing(rawList[idx], media, svgByPath, `option-${pageIdx}-${qi + 1}-${idx + 1}`, {maxW: 34, maxH: 25, limitW: Math.max(20, tblW / 56.6929 / cols - 12), limitH: 60});
          if (image.drawing) {
            // The letter already lives in its own cell. An empty text
            // paragraph above an image-only alternative shifts it down.
            if (saudiBox && !txt.trim()) row[row.length - 1].xml = '';
            row[row.length - 1].xml += docxParagraph('', {rawRunXml: image.drawing, align: 'center', keepNext: kn, spacingBefore: 15, spacingAfter: 20});
            if (image.caption) row[row.length - 1].xml += docxParagraph(D(image.caption), {font, csFont, size: 17, align: 'center', rtl: !ltr, keepNext: kn, spacingAfter: 15, enableOmml: false});
          }
        } else {
          const blank = { xml: qP('', { size: 12, spacingAfter: 0, keepNext: kn, rich: false }), fill: saudiBox ? 'FFFFFF' : '' };
          row.push(blank);
          if (saudiBox) row.push(blank);
        }
      }
      rows.push(row);
    }
    const tableOpts = saudiBox
      ? { width: tblW, rtl: !ltr, borderColor: '94A3B8', insideColor: 'CBD5E1', colWidths: Array.from({ length: cols * 2 }, (_, i) => (i % 2 ? valW : tabW)), cellPadV: padV, cellPadH: padH, keepTogether: totalRows <= 4 }
      : { width: tblW, rtl: !ltr, borders: false, colWidths: new Array(cols).fill(1), cellPadV: padV, cellPadH: padH, keepTogether: totalRows <= 4 };
    const choices = selectedRows => qT([], selectedRows, tableOpts);
    if (!leading?.xml) return choices(rows);

    // Separate prompt/choice tables can ignore keepNext at page boundaries in
    // Word-compatible readers. A bounded outer row keeps the actual question
    // together. Long groups use one row per option line, with the prompt joined
    // only to the first line; they must not bind a whole section or overflow it.
    const charsPerLine = isLand ? (cols >= 4 ? 26 : cols === 2 ? 58 : 110) : (cols === 4 ? 18 : cols === 2 ? 40 : 76);
    const lineMm = largeText ? 9 : naskh || sans ? 7.5 : 5.8;
    const promptMm = Math.max(1, Math.ceil(Number(leading.textLength || 0) / (isLand ? 105 : 72))) * lineMm
      + Math.max(0, Number(leading.mediaHeight || 0)) + (isLand ? 5 : 7);
    const rowMm = rows.map((row, rowIndex) => {
      const visible = opts.slice(rowIndex * cols, (rowIndex + 1) * cols);
      const lines = Math.max(1, ...visible.map(text => Math.ceil(String(text).length / charsPerLine)));
      const imageHeight = rawList.slice(rowIndex * cols, (rowIndex + 1) * cols).reduce((max, option) => option && typeof option === 'object' && (option.media?.src || option.media?.svg || option.img) ? Math.max(max, Math.min(60, Number(option.media?.maxH) || 25)) : max, 0);
      return lines * lineMm + (isLand ? 2.5 : 4) + imageHeight;
    });
    // Reserve a quarter of the printable height for wrapping, grid spacing
    // and the continuation header. A fixed 95 mm threshold split even a
    // short five-choice item with a 48 mm picture across adjacent pages.
    const margin = ctx.margins;
    const verticalTwips = typeof margin === 'number' ? 2 * margin : margin.top + margin.bottom;
    const printableMm = ((isLand ? A4_SHORT : A4_LONG) - verticalTwips) * 25.4 / 1440;
    if (promptMm + rowMm[0] > printableMm * .9) return leading.xml + choices(rows);
    const keepWhole = rows.length <= 8 && promptMm + rowMm.reduce((sum, mm) => sum + mm, 0) <= printableMm * .75;
    const chunks = keepWhole ? [leading.xml + choices(rows)]
      : rows.map((row, index) => (index === 0 ? leading.xml : '') + choices([row]));
    const grouped = qT([], chunks.map((xml, index) => [{
      xml: xml + qP('', { size: 2, lineSpacing: 20, ...(isLand ? { lineRule: 'exact' } : {}), spacingBefore: 0, spacingAfter: 0, keepNext: keepTail && index === chunks.length - 1, rich: false }),
      vAlign: 'top',
    }]), { width: tblW, rtl: !ltr, borders: saudiBox, explicitCellBorders: saudiBox, borderColor: '111111', insideColor: '111111', colWidths: [tblW], cellPadV: 0, cellPadH: 0, keepTogether: false });
    // A real inter-table paragraph stops Writer/Word from merging adjacent
    // one-cell containers into a section-wide table and moving them together.
    return grouped + qP('', { size: 2, lineSpacing: 20, ...(isLand ? { lineRule: 'exact' } : {}), spacingBefore: 0, spacingAfter: 0, keepNext: keepTail, rich: false });
  };

  if (isSaudi && fam === 'tf') {
    pushMedia();
    const tfKey = inPlaceKey ? resolveKeyEntry(q, qLets, qLtr, D) : null;
    const hitTrue = tfKey?.slot === 0;
    const hitFalse = tfKey?.slot === 1;
    const lblTrue = qOpts.length === 2 ? D(qOpts[0]) : (qLtr ? 'True' : 'صواب');
    const lblFalse = qOpts.length === 2 ? D(qOpts[1]) : (qLtr ? 'False' : 'خطأ');
    const tfChoiceCell = (lbl, isHit) => ({
      xml: qP(isHit ? `(\u00A0✓\u00A0)\u00A0${lbl}` : `(\u00A0\u00A0)\u00A0${lbl}`, {
        bold: isHit, underline: isHit, size: optionSize, color: isHit ? KEY_RED : '111827',
        align: 'center', keepNext: isLastItem, spacingBefore: isLand ? 6 : 12, spacingAfter: isLand ? 6 : 12, enableOmml: false,
      }),
      fill: isHit ? KEY_BG : schoolPaper ? 'F8FAFC' : 'FFFFFF',
    });
    // Both Noto Arabic faces need the full checkbox + label on one line.
    // Retain the chosen font size instead of splitting "صواب" inside the word.
    const choiceW = qLtr ? 1280 : (sans || naskh) ? 1500 : 1080;
    out.push(spP(isLand ? 14 : 32, 0, true, fOpts), qT([], [[pillCell(isLastItem), stemCell('FFFFFF', isLastItem), tfChoiceCell(lblTrue, hitTrue), tfChoiceCell(lblFalse, hitFalse)]], {
      borders: schoolPaper, borderColor: '94A3B8', insideColor: '94A3B8', colWidths: [480, usable - 480 - choiceW * 2, choiceW, choiceW], cellPadV: isLand ? 18 : 36, cellPadH: 50, minRowHeight: isLand ? 280 : 380,
    }));
    return out.join('');
  }
  if (['reading_comprehension', 'listening'].includes(q.type) && Array.isArray(q.subQuestions) && q.subQuestions.length) {
    const keepShortComposite = q.subQuestions.length <= 4 && String(q.passage || '').length <= 650
      && q.subQuestions.every(sq=>!sq.passage&&!sq.img&&!sq.media?.src&&!sq.media?.svg&&!optsOf(sq).some(op=>op?.media?.src||op?.media?.svg))
      && q.subQuestions.reduce((n,sq)=>n+String(sq.stem || sq.q || '').length+optsOf(sq).map(optText).join('').length,0) <= 900
      && q.subQuestions.reduce((n,sq)=>n+(MATCH_TYPES.has(sq.type) ? Math.max(resolveMatchingColumns(sq).left.length, resolveMatchingColumns(sq).right.length) : optsOf(sq).length ? Math.ceil(optsOf(sq).length/2) : resolveAnswerLines(sq,2)),0) <= 8;
    // Only a bounded, self-contained student reading may occupy one unsplit
    // outer row. Estimate conservatively at 8mm per text line and 10mm per
    // writing line; leave room for a section banner within an A4 content page.
    const readingTextMm = (value, columns = 1) => String(value || '').split(/\r?\n/).reduce((height,line) => height + Math.max(1,Math.ceil(line.length/Math.max(14,Math.floor((isLand ? 100 : 68)/columns)))) * 8,0);
    const readingHeightMm = 12 + readingTextMm(q.passage) + readingTextMm(qStem)
      + q.subQuestions.reduce((height,sq) => {
        const values = optsOf(sq).map(optText), layout = optionLayoutKind(values), columns = layout === '4col' ? Math.min(4,values.length) : layout === '1col' ? 1 : Math.min(2,values.length);
        let answerMm = resolveAnswerLines(sq,2) * (isLand ? 7.5 : 10);
        if (MATCH_TYPES.has(sq.type)) answerMm = 12 + Math.max(resolveMatchingColumns(sq).left.length,resolveMatchingColumns(sq).right.length) * (isLand ? 8 : 10);
        else if (values.length) {
          answerMm = 0;
          for (let index=0;index<values.length;index+=columns) answerMm += Math.max(...values.slice(index,index+columns).map(value=>readingTextMm(value,columns))) + 4;
        }
        return height + readingTextMm(sq.stem || sq.q) + answerMm + 7;
      },0);
    const readingLimitMm = isLand ? 130 : 180;
    const groupShortReading = isSaudi && !inPlaceKey && !q.p && !imgPath && !svgText && keepShortComposite
      && String(q.passage || '').split(/\r?\n+/).filter(Boolean).length <= 2 && readingHeightMm <= readingLimitMm;
    // Instructions precede the stimulus in both outputs. A lengthy passage
    // may flow naturally onto the next page without dragging the section banner.
    out.unshift(qP(`${num(qi + 1)}. ${qStem}`, { rich: !literalGap30(q, baseStem), bold: !isSaudi, size: stemSize, color: '0A1628', keepNext: true, spacingBefore: isLand ? 28 : 55, spacingAfter: isLand ? 18 : 35, richMode: 'full' }));
    pushMedia();
    q.subQuestions.forEach((sq, si) => {
      const sqStem = D(sq.stem || sq.q || ''), sqLtr = qLtr || isMostlyLatin(sqStem), rawSqOpts = optsOf(sq), sqOpts = rawSqOpts.map(optText);
      const subBlockStart = out.length;
      const subTag = sqLtr ? `${String.fromCharCode(97 + si)}) ` : `${letters[si] || num(si + 1)}) `;
      const subStemXml=docxParagraph(`${subTag}${sqStem}`, { rich: !literalGap30(sq, sqStem), ...questionLeading(sqStem,true), bold: !isSaudi, size: optionSize, color: '0A1628', font, csFont, rtl: !sqLtr, forceLtr: sqLtr, indentStart: 220, keepNext: true, spacingBefore: isLand ? 24 : 45, spacingAfter: isLand ? 16 : 30, richMode: 'full' });
      out.push(schoolPaper && !sqOpts.length ? qT([],[[{xml:subStemXml}]],{width:usable-260,borders:true,borderColor:'111111',insideColor:'111111',cellPadV:isLand ? 14 : 25,cellPadH:50,keepTogether:true,keepWithNext:true}) : subStemXml);
      if (sq.passage) String(sq.passage).trim().split(/\r?\n+/).filter(Boolean).forEach(text => out.push(docxParagraph(D(text), {font, csFont, size: optionSize, rtl: !sqLtr, forceLtr: sqLtr, indentStart: 220, keepNext: true, spacingAfter: isLand ? 20 : 40, enableOmml: false})));
      const subImage = printImageDrawing(sq, media, svgByPath, `fig-${pageIdx}-${qi+1}-sub-${si+1}`, {limitW: 170, limitH: isLand ? 110 : 220});
      const subDrawing = subImage.drawing;
      if (subDrawing) { const imageXml=docxParagraph('', {rawRunXml: subDrawing, align: 'center', keepNext: true, spacingBefore: isLand ? 12 : 24, spacingAfter: isLand ? 14 : 30}); out.push(schoolPaper && !sqOpts.length ? qT([],[[{xml:imageXml}]],{width:usable-260,borders:true,borderColor:'111111',insideColor:'111111',cellPadV:isLand ? 14 : 25,cellPadH:50,keepTogether:true,keepWithNext:true}) : imageXml); }
      if (subImage.caption) out.push(docxParagraph(D(subImage.caption), {font, csFont, size: 18, align: 'center', rtl: !sqLtr, keepNext: true, spacingAfter: isLand ? 14 : 30, enableOmml: false}));
      const keepTail = keepShortComposite && readingHeightMm <= readingLimitMm && si < q.subQuestions.length - 1;
      if (MATCH_TYPES.has(sq.type)) out.push(matchTable(sq, sqLtr, usable - 260, keepTail));
      else if (sqOpts.length) {
        const leading = { xml: out.splice(subBlockStart).join(''), textLength: sqStem.length + String(sq.passage || '').length, mediaHeight: subDrawing ? subImage.heightMm : 0 };
        out.push(optGrid(sqOpts, rawSqOpts, sq, sqLtr, schoolPaper, usable - 260, isSaudi ? optionSize : 20, isLand ? 12 : 20, 50, keepTail, leading));
      }
      else out.push(keyWrite(sq, optionLettersFor(sqLtr), sqLtr, resolveAnswerLines(sq, 2), 260, keepTail));
    });
    if (groupShortReading) {
      const end = qP('',{size:2,lineSpacing:20,lineRule:'exact',spacingBefore:0,spacingAfter:0,rich:false});
      return qT([],[[{xml:out.join('')+end,vAlign:'top'}]],{width:usable,rtl:!qLtr,borders:false,colWidths:[usable],cellPadV:0,cellPadH:0,keepTogether:false}) + end;
    }
    return out.join('');
  }
  if (isSaudi && (fam === 'written' || fam === 'fill')) {
    const qType = String(q.type || '');
    const nLines = resolveAnswerLines(q, LONG_TYPES.has(qType) ? 5 : qType === 'short_answer' ? 3 : qType === 'fill_blank' || qType === 'numeric' ? 1 : 3);
    const dashed = (cnt, knAll = false) => Array.from({ length: cnt }, () => qP(knAll ? '\u00A0' : '', { size: isLand ? 16 : 21, spacingBefore: isLand ? 62 : 140, spacingAfter: isLand ? 16 : 45, keepNext: knAll, borderBottom: { color: '64748B', sz: 4, val: 'dashed', between: true }, rich: false })).join('');
    let innerXml;
    if (inPlaceKey) {
      const ansTxt = ansStr(q, qLets, qLtr), ansRtl = !(qLtr || isMostlyLatin(ansTxt));
      const remLines = Math.max(0, nLines - Math.max(1, Math.ceil(ansTxt.length / (isLand ? 105 : 72))));
      innerXml = qType === 'numeric'
        ? qP('', {
          bold: true, size: 20, color: '334155', spacingBefore: isLand ? 14 : 90, spacingAfter: isLand ? 10 : 70, keepNext: isLastItem, enableOmml: false,
          runs: [{ text: qLtr ? 'Answer:   ' : 'الإجابة:   ' }, { text: ` ${ansTxt} `, underline: true, shading: KEY_BG, size: 21, color: KEY_RED, rtl: ansRtl, forceLtr: !ansRtl }],
        })
        : keyAnsP(ansTxt, ansRtl, { before: isLand ? 62 : 140, after: isLand ? 16 : 45 }, 0, isLastItem) + dashed(remLines, isLastItem);
    } else {
      const numWorkLines = qType === 'numeric' && nLines > 1 ? dashed(nLines - 1, isLastItem) : '';
      innerXml = qType === 'numeric'
        ? qP(qLtr ? `Answer:   ____________________   ${q.unit || ''}` : `الإجابة:   ____________________   ${q.unit || ''}`, { bold: true, size: 20, color: '334155', spacingBefore: isLand ? 14 : 70, spacingAfter: numWorkLines ? (isLand ? 8 : 24) : (isLand ? 10 : 70), keepNext: isLastItem || Boolean(numWorkLines), enableOmml: false }) + numWorkLines
        : dashed(nLines, isLastItem);
    }
    const wBox = { borders: schoolPaper, outerBorderSz: 6, borderColor: '94A3B8', insideColor: '94A3B8', cellPadV: isLand ? 6 : 32, cellPadH: 65, keepTogether: true };
    out.push(spP(isLand ? 6 : 36, 0, true, fOpts), qT([], [[pillCell(true), stemCell('FFFFFF', true)]], { ...wBox, colWidths: [480, usable - 480] }));
    pushMedia();
    if ((isLastItem || nLines > 8) && qType !== 'numeric') {
      const keepAnswerTogether = nLines <= 8;
      const rows = [];
      if (inPlaceKey) {
        const ansTxt = ansStr(q, qLets, qLtr), ansRtl = !(qLtr || isMostlyLatin(ansTxt));
        const remLines = Math.max(0, nLines - Math.max(1, Math.ceil(ansTxt.length / (isLand ? 105 : 72))));
        rows.push([{ xml: keyAnsP(ansTxt, ansRtl, { before: isLand ? 62 : 120, after: isLand ? 16 : 40 }, 0, keepAnswerTogether), fill: 'FFFFFF', vAlign: 'top' }]);
        for (let li = 0; li < remLines; li++) rows.push([{ xml: qP('\u00A0', { size: isLand ? 16 : 21, spacingBefore: isLand ? 62 : 120, spacingAfter: isLand ? 16 : 40, keepNext: keepAnswerTogether, borderBottom: { color: '64748B', sz: 4, val: 'dashed' }, rich: false }), fill: 'FFFFFF', vAlign: 'top' }]);
      } else {
        for (let li = 0; li < nLines; li++) rows.push([{ xml: qP('\u00A0', { size: isLand ? 16 : 21, spacingBefore: isLand ? 62 : 120, spacingAfter: isLand ? 16 : 40, keepNext: keepAnswerTogether, borderBottom: { color: '64748B', sz: 4, val: 'dashed' }, rich: false }), fill: 'FFFFFF', vAlign: 'top' }]);
      }
      // Native repeating table headers carry the question identity onto every
      // continuation page. No fixed page break or guessed line deletion is used.
      const answerHeader = nLines > 8 ? [{xml:qP(qLtr ? `Answer space — Question ${num(qi + 1)}` : `مساحة إجابة السؤال ${num(qi + 1)}`,{bold:true,size:optionSize,spacingBefore:12,spacingAfter:12,keepNext:true,enableOmml:false}),fill:'FFFFFF'}] : [];
      // Adjacent Word tables otherwise merge with the prompt table, making
      // this header an ordinary interior row that cannot repeat on page two.
      if(answerHeader.length)out.push(qP('',{size:2,lineSpacing:20,spacingBefore:0,spacingAfter:0,keepNext:true,rich:false}));
      out.push(qT(answerHeader, rows, { ...wBox, insideColor: 'FFFFFF', colWidths: [usable], repeatHeader:answerHeader.length > 0, keepTogether: keepAnswerTogether, keepWithNext: isLastItem }));
    } else {
      out.push(qT([], [[{ xml: innerXml, fill: 'FFFFFF', vAlign: 'top' }]], { ...wBox, colWidths: [usable], keepWithNext: isLastItem }));
    }
    return out.join('');
  }

  const choiceBlockStart = out.length;
  if (isSaudi) {
    out.push(spP(qGap, 0, true, fOpts), qT([], [[pillCell(true), stemCell('', true)]], { borders: schoolPaper, borderColor:'94A3B8', insideColor:'94A3B8', outerBorderSz:4, insideBorderSz:4, colWidths: [460, usable - 460], cellPadV: isLand ? 8 : (isDetailed ? 28 : 20), cellPadH: 50, keepTogether: true }));
  } else {
    out.push(qP(`${num(qi + 1)}. ${qStem}`, { rich: !literalGap30(q, baseStem), bold: true, size: 22, color: '0F172A', keepNext: true, keepLines: true, spacingBefore: isLand ? 42 : 85, spacingAfter: isLand ? 24 : 45, richMode: 'full' }));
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
    out.push(matchTable(q, qLtr, usable - 120));
  } else if (fam === 'order') {
    if (qOpts.length) {
      const hasSignedOrd = qOpts.some(s => SIGNED_NUM_RE.test(s.trim()));
      const cells = qOpts.map((s,index) => {
        const txt = D(s), oLtr = qLtr || isMostlyLatin(txt);
        let xml = hasSignedOrd && PLAIN_NUM_RE.test(txt.trim())
          ? qP('', { rawRunXml: inlineOmmlNum(txt.trim(), 20, '0F172A'), align: 'center', keepNext: true, spacingBefore: 15, spacingAfter: 15 })
          : docxParagraph(txt, { size: 20, color: '0F172A', font, csFont, rtl: !oLtr, forceLtr: oLtr, align: 'center', keepNext: true, spacingBefore: 15, spacingAfter: 15, richMode: 'full' });
        const image=printImageDrawing(rawOpts[index],media,svgByPath,`sequence-${qi+1}-${index+1}`,{maxW:34,maxH:25,limitW:40,limitH:45});
        if(image.drawing) xml+=qP('',{rawRunXml:image.drawing,align:'center',spacingAfter:20});
        if(image.caption) xml+=qP(D(image.caption),{size:18,align:'center',spacingAfter:20,enableOmml:false});
        return { xml, fill: pal.soft };
      });
      const columns=Math.min(4,cells.length),rows=[];
      for(let index=0;index<cells.length;index+=columns) rows.push(cells.slice(index,index+columns).concat(Array(Math.max(0,columns-cells.slice(index,index+columns).length)).fill('')));
      out.push(qT([], rows, { width: usable - 160, borderColor: '111111', insideColor: '111111', colWidths: new Array(columns).fill(1), cellPadV: 30, cellPadH: 45, keepTogether: rows.length<=3 }));
    }
    out.push(keyWrite(q, qLets, qLtr, 2));
  } else if (fam === 'mcq' && qOpts.length) {
    const leading = { xml: out.splice(choiceBlockStart).join(''), textLength: qStem.length, mediaHeight };
    out.push(optGrid(qOpts, rawOpts, q, qLtr, schoolPaper, isSaudi ? (schoolPaper ? usable : usable - 100) : usable - 180, optionSize, isSaudi ? optPadV : 24, isSaudi ? 46 : 70, isLastItem && tpl === 'exam', leading));
    if (tpl === 'worksheet' || tpl === 'booklet') out.push(docxWritingLines(tpl === 'booklet' ? 3 : 2, { rtl: !qLtr, font, csFont, spacingBefore: 160, spacingAfter: 40 }));
  } else {
    out.push(keyWrite(q, qLets, qLtr, resolveAnswerLines(q, LONG_TYPES.has(String(q.type || '')) ? 5 : q.type === 'short_answer' ? 3 : 2)));
  }
  if (fam === 'match') {
    const {left, right} = resolveMatchingColumns(q);
    const rows = Math.max(left.length, right.length);
    const contentLength = qStem.length + [...left, ...right].reduce((sum, item) => sum + item.text.length, 0);
    if (rows > 0 && rows <= 8 && contentLength <= 1000 && !imgPath && !svgText) {
      // A bounded matching block is one non-splittable row, so Word/Writer
      // cannot leave its prompt on the previous page without an answer row.
      return qT([], [[{ xml: out.join('') + qP('', { size: 2, spacingBefore: 0, spacingAfter: 0, rich: false }), vAlign: 'top' }]], { borders: false, colWidths: [usable], cellPadV: 0, cellPadH: 0, keepTogether: true });
    }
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

/** One image renderer for primary items, children, options and compact grids. */
export function printImageDrawing(item, registry, assetMap, name, {maxW = 86, maxH = 48, limitW = 180, limitH = 220} = {}) {
  const image = projectPrintMedia(item);
  if (!image) return {drawing: '', widthMm: 0, heightMm: 0, caption: ''};
  const width = Math.min(limitW, image.maxW || maxW), height = Math.min(limitH, image.maxH || maxH);
  const src = image.src || '', resolved = assetMap?.get?.(src) || '';
  const svg = image.svg || (typeof resolved === 'string' && /^\s*<svg\b/i.test(resolved) ? safePrintSvg(resolved) : '');
  const rasterSource = /^data:image\/(?:png|jpeg);/i.test(src) ? src : /^data:image\/(?:png|jpeg);/i.test(resolved) ? resolved : '';
  const raster = rasterSource ? printRaster(rasterSource, {maxW: width, maxH: height}) : null;
  const alt = image.alt || 'شكل توضيحي';
  if (svg) {
    const size = parseSvgAspectMm(svg, width, height);
    const fallback = image.fallbackSrc ? printRaster(image.fallbackSrc, {maxW: width, maxH: height}) : raster;
    if (image.fallbackSrc && !fallback) throw new WisaaError(422, 'print_image_fallback_invalid', 'تعذّر قراءة نسخة الصورة المجهزة لبرنامج Word.', {questionId: item.id || ''});
    return {...size, caption: image.caption || '', drawing: registry.addSvg(svg, {...size, name, alt, fallbackPng: fallback?.bytes || null})};
  }
  if (raster) return {widthMm: raster.widthMm, heightMm: raster.heightMm, caption: image.caption || '', drawing: registry.addImage(raster.bytes, {...raster, name, alt, cacheKey: rasterSource})};
  throw new WisaaError(422, 'print_image_unavailable', 'تعذّر تضمين صورة مطلوبة؛ أعد إرفاقها قبل التصدير. لم تُستبدل الصورة بوصف.', {questionId: item.id || '', source: src.startsWith('data:') ? 'inline' : src});
}

function logoHdrBlock(env, brandLogoSvg, name, tXml, after = 70) {
  const logoRun = env.media.addSvg(brandLogoSvg, { widthMm: 34, heightMm: 10.3, name, alt: 'شعار وِساع' });
  return docxTable([], [[{ xml: tXml }, { xml: docxParagraph('', { rawRunXml: logoRun, align: 'end', spacingAfter: 0 }) }]], { width: env.usable, borders: false, colWidths: [4.3, 1.3], repeatHeader: false, zebra: false, font: env.font, csFont: env.csFont, cellPadV: 20, cellPadH: 30 })
    + docxParagraph('', { size: 4, font: env.font, csFont: env.csFont, spacingAfter: after, borderBottom: { color: env.pal.main, sz: 12, val: 'single' }, rich: false });
}

// Balance the two sides of a short school test. A natural break
// falls much later in Writer than in Chromium. Only use explicit page breaks
// for simple compact tables whose two halves fit with ample headroom.
// Long stems, passages, pictures, unusual headers and OMR stay in normal flow.
// Compact mixed school sheets. Estimate occupied millimetres, including
// section banners. Leave long texts, complex media and grids to Word.
function mixedSchoolBreak(secs,env,opts,tpl){
  if(env.orientation==='landscape'||tpl!=='exam'||opts.omr||env.coverMode==='separate'||env.questionLayout!=='table'||
    env.headerLayout!=='school'||env.textSize==='large'||env.isLtr||secs.length<3)return -1;
  const heights=[];
  for(const sec of secs){
    if(!['mcq','fill','short'].includes(sec.family)||sec.wordBank||sec.instructions||
      (sec.family==='fill'&&sec.items.length>=4))return -1;
    for(const [i,{q}] of sec.items.entries()){
      const text=String(q.q||q.stem||'');
      if(q.p||q.passage||q.img||q.media?.src||q.subQuestions?.length||text.length>100||/[\r\n]/.test(text)||
        (Array.isArray(q.options)?q.options:Array.isArray(q.o)?q.o:[]).some(o=>o?.img||String(o?.text??o).length>32))return -1;
      heights.push((i===0?18:0)+(sec.family==='mcq'?32:sec.family==='fill'?23:44));
    }
  }
  const sum=heights.reduce((a,b)=>a+b,0);
  if(sum<195||sum>320)return -1;
  const cut=Math.floor(heights.length/2);
  const first=heights.slice(0,cut).reduce((a,b)=>a+b,0);
  return first<=151 && sum-first<=213 ? cut : -1;
}
function balancedTableBreak(questions,env,opts,tpl,mixed=false) {
  if(tpl!=='exam'||opts.omr||env.scoreTableMode!=='total'||env.coverMode==='separate'||env.questionLayout!=='table'||
     env.headerLayout!=='school'||env.textSize==='large'||env.isLtr) return -1;
  if(env.orientation==='landscape'){
    // Natural landscape flow fits ~5 compact 4-col MCQs on page 1; a 5- to 7-item
    // sheet otherwise strands 1-2 items on a sparse page 2. Balance 3+2, 3+3, or 4+3.
    if(mixed||questions.length<5||questions.length>7) return -1;
    for(const q of questions){
      const stem=String(q.q||q.stem||''), choices=q.options||q.o;
      if(questionFamily(q)!=='mcq'||q.p||q.passage||q.img||q.media?.src||q.subQuestions?.length||stem.length>108||
         /[\n\r]/.test(stem)||!Array.isArray(choices)||choices.length!==4||choices.some(o=>o?.img||o?.media?.src||String(o?.text??o).length>22)) return -1;
    }
    return questions.length===7 ? 4 : 3;
  }
  if(questions.length<6||questions.length>12) return -1;
  const firstTF=mixed?questions.findIndex(q=>questionFamily(q)==='tf'):-1;
  if(mixed && (firstTF<5||firstTF>7||questions.length-firstTF<3||questions.length-firstTF>6))return -1;
  const costs=[];
  for(const q of questions){
    if(mixed && costs.length>=firstTF) {
      const text=String(q.q||q.stem||'');
      if(questionFamily(q)!=='tf'||q.p||q.passage||q.img||q.media?.src||q.subQuestions?.length||text.length>105||/[\n\r]/.test(text))return -1;
      // Account for the table heading and instruction, plus wrapped statements.
      costs.push((costs.length===firstTF?1.1:0)+(text.length>74?.93:.65));
      continue;
    }
    const stem=String(q.q||q.stem||'');
    const choices=q.options||q.o;
    if(questionFamily(q)!=='mcq'||q.p||q.passage||q.img||q.media?.src||q.subQuestions?.length||stem.length>108||
       /[\n\r]/.test(stem)||!Array.isArray(choices)||choices.length!==4||choices.some(o=>o?.img||o?.media?.src))return -1;
    const len=Math.max(...choices.map(o=>String(o?.text??o).length));
    if(len>36)return -1;
    costs.push(1+(len>13?.52:0)+(stem.length>76?.42:0));
  }
  const total=costs.reduce((a,b)=>a+b,0);
  if(questions.length<9 && (mixed||total<7.6))return -1;
  let best=-1,delta=Infinity,left=0;
  for(let i=1;i<costs.length;i++){
    left+=costs[i-1];
    const right=total-left;
    if(left>5.6||right>8.4||(mixed && i>firstTF-2))continue;
    const diff=Math.abs(left+2.3-right);
    if(diff<delta){delta=diff;best=i;}
  }
  return best;
}

function renderExamFormsDocx({
  title = 'ورقة أسئلة', metaLine = '', modelId = '', forms = [], opts = {},
  svgByPath = null, passageLookup = null, footerNote = '', brandLogoSvg = WISAA_MONO_PRINT_SVG,
  yamalMarkBytes = null, fontAssets = null, requireEmbeddedFonts = false,
}, inPlaceKey = false) {
  opts = {...opts,omr:normalizeSaudiPrintOpts(opts).omr};
  title = stripInternalIds(title) || 'ورقة أسئلة';
  metaLine = stripInternalIds(metaLine);
  const env = examEnv(opts, forms, metaLine, { yamalMarkBytes, fontAssets, requireEmbeddedFonts });
  env.documentId = isInternalId(modelId) ? "" : String(modelId || "");
  const { isSaudi, usable, isLtr, letters, num, fmtMark, D, pal, totalMarks, font, csFont } = env;
  forms = resolvePrintMarks(forms, totalMarks);
  const tpl = opts.tpl === 'worksheet' || opts.tpl === 'booklet' ? opts.tpl : 'exam';
  const showSig = isSaudi && env.scoreTableMode !== 'none';
  const names = !inPlaceKey && Array.isArray(opts.names) && opts.names.length ? opts.names : [null];
  const assigns = [];
  if (names[0] && forms.length > 1 && opts.variant == null) names.forEach((name, i) => assigns.push({ name, form: forms[i % forms.length] }));
  else names.forEach(name => forms.forEach(form => assigns.push({ name, form })));
  const tplLabel = tpl === 'worksheet' ? (isLtr ? 'Worksheet' : 'ورقة عمل تطبيقية') : tpl === 'booklet' ? (isLtr ? 'Practice Booklet' : 'كتيّب تدريبي') : (isLtr ? 'Assessment Sheet' : 'ورقة أسئلة');
  const bodyParts = [];
  const perFormSections = assigns.length > 1;
  env.sectionLabels=assigns.map(({form})=>env.headerLanguage==='en'?'Form '+form.label:'النموذج '+form.label);
  const roles = saudiRoleLabels(opts, isLtr, false);
  const isLand = env.orientation === 'landscape';

  assigns.forEach(({ name, form: f }, pageIdx) => {
    const n = f.questions.length || 1, pairTag = pairTagObj(modelId, f.label);
    const showBadge = forms.length > 1 || opts.variant != null;
    const secs = groupQuestionSections(f.questions), secMarks = allocateSectionMarks(secs, totalMarks);
    const estPages = estimateDocxPages(f.questions, { showSig, mirror: env.isDetailed ? 'detailed' : 'compact', tpl, passageLookup, orientation: env.orientation }) + (env.coverMode === 'separate' ? 1 : 0);
    if (pageIdx > 0) bodyParts.push('<!--WISAA_FORM_SECTPR-->');

    if (isSaudi) {
      // In-place key keeps exact student cover block (zero height shift -> 100% K07 page parity; red badge lives in header/footer void!)
      bodyParts.push(buildSaudiOfficialBlock(env, { title, isKey: false, showFormBadge: showBadge, formLabel: f.label, opts, estPages, name: name || '', secs, secMarks, showSig, perFormSections, sectionIndex:pageIdx }), spP(0, isLand ? 8 : 55, false, env));
      if (env.coverMode === 'separate') bodyParts.push(buildSaudiCoverTransition(env,{opts,title,formLabel:f.label,modelId,count:f.questions.length,totalMarks,name:name||''}));
    } else {
      const formTitle = showBadge ? (isLtr ? `${D(title)} — Form (${f.label})` : `${D(title)} — النموذج (${f.label})`) : D(title);
      if (brandLogoSvg) {
        const simNote = opts.simulationOnly === true ? (isLtr ? ' · Training simulation — no official circular' : ' · محاكاة تدريبية — بلا إسناد تعميم رسمي') : '';
        const tXml = docxParagraph(formTitle, { enableOmml: false, bold: true, size: 30, color: pal.main, font, csFont, spacingAfter: 30, richMode: 'auto' })
          + docxParagraph(`${tplLabel}${metaLine ? ` · ${metaLine}` : ''} · ${isLtr ? `Questions: ${num(n)}` : `عدد الأسئلة: ${num(n)}`}${inPlaceKey ? (isLtr ? ' · Answer Key — Teacher Copy' : ' · للمعلّم فقط') : ''}${simNote}`, { size: 19, color: inPlaceKey ? KEY_RED : '475569', bold: inPlaceKey, font, csFont, spacingAfter: 20, enableOmml: false })
          + (showBadge ? docxParagraph('', { font, csFont, spacingAfter: 0, enableOmml: false, runs: [{ text: 'رمز مطابقة المفتاح: ', bold: true, size: 17, color: '334155', font, csFont, rtl: true }, ...pairTagRuns(pairTag, { size: 17, color: '334155', font, csFont })] }) : '');
        bodyParts.push(logoHdrBlock(env, brandLogoSvg, `wisaa-logo-${pageIdx}`, tXml, 70));
      } else bodyParts.push(docxParagraph(formTitle, { enableOmml: false, bold: true, size: 30, color: pal.main, font, csFont, align: 'center', spacingAfter: 40 }));

      if (opts.hdr === 'full') bodyParts.push(docxTable([], [[`المدرسة: ${opts.school || '........................'}`, `${roles.teacherRole}: ${opts.teacher || '....................'}`]], { width: usable, colWidths: [1, 1], repeatHeader: false, zebra: false, font, csFont, fontSize: 19, cellPadV: isLand ? 24 : 50, cellPadH: 90 }), spP(0, isLand ? 18 : 40, false, env));
      if (opts.student !== false || name) {
        const sc = isLtr ? [`Student Name: ${name || '....................................'}`, 'Class: .............', 'Date: ..../..../......'] : [`${roles.studentLbl}${name || '....................................'}`, 'الفصل: .............', 'التاريخ: ..../..../......'];
        bodyParts.push(docxTable([], [sc], { width: usable, colWidths: [2.8, 1.1, 1.2], repeatHeader: false, zebra: false, rtl: !isLtr, font, csFont, fontSize: 19, cellPadV: isLand ? 24 : 55, cellPadH: 90 }), spP(0, isLand ? 18 : 40, false, env));
      }
    }

    if (opts.grades && tpl === 'exam' && !showSig && !isSaudi) {
      const gh = isLtr ? ['Questions', 'Marks / Q', 'Total Marks', 'Student Score'] : ['عدد الأسئلة', 'درجة السؤال', 'الدرجة الكلية', 'درجة الطالب'];
      bodyParts.push(docxTable(gh, [[num(n), f.questions.every(q => itemPts(q) === itemPts(f.questions[0])) ? fmtMark(itemPts(f.questions[0]) || totalMarks / n) : (isLtr ? 'Varies by question' : 'متفاوتة حسب السؤال'), fmtMark(totalMarks), '']], { width: usable, colWidths: [1, 1, 1, 1.2], align: 'center', headerFill: pal.main, repeatHeader: false, zebra: false, rtl: !isLtr, font, csFont, fontSize: 19, headerFontSize: 19, cellPadV: isLand ? 22 : 45, cellPadH: 60 }), spP(0, isLand ? 18 : 45, false, env));
    }

    let lastCompactQuestion = -1, penultimateCompactQuestion = -1;
    const qState = { lastP: null, lastInlineP: null };
    const qCtx = { ...env, tpl, pageIdx, svgByPath, passageLookup, state: qState, inPlaceKey };
    if (isSaudi) {
      const schoolCut=inPlaceKey?-1:mixedSchoolBreak(secs,env,opts,tpl);
      secs.forEach((sec, si) => {
        if (sec.items[0]?.idx===schoolCut) bodyParts.push(docxParagraph('',{pageBreakBefore:true,size:2,spacingAfter:0,keepNext:true,rich:false,lineSpacing:15,lineRule:'exact'}));
        else if (si > 0) bodyParts.push(spP(isLand ? 16 : (env.isDetailed ? 80 : 45), isLand ? 8 : (env.isDetailed ? 30 : 25), false, env));
        bodyParts.push(buildSaudiSectionBanner(env, si, sec.family, secMarks[si], sec.items, sec));
        const secPts = sec.items.map(({ q }) => itemPts(q));
        const mixedPts = secPts.some(p => p > 0) && new Set(secPts.filter(p => p > 0)).size > 1;
        // Compact 2-column picture/prompt card grid for short fill_blank sections (Vocabulary / Orthography) -> exact Student/Key height parity + eliminates 9-page bloat!
        const useFillGrid = opts.compactFillGrid !== false && sec.items.length >= 4
          && sec.items.every(({ q }) => q.type === 'fill_blank' && resolveAnswerLines(q,1) === 1 && !q.passage && !q.p && !q.noGrid && String(q.q || q.stem || '').length <= 105);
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
              cellParts.push(docxParagraph(`${num(idx + 1)}. ${qStem}`, { rich: !literalGap30(q, baseStem),
                bold: true, size: 19, color: '0A1628', font, csFont, rtl: !qLtr, forceLtr: qLtr,
                spacingBefore: 16, spacingAfter: 24, keepNext: true, richMode: 'full',
              }));
              const image = printImageDrawing(q, env.media, svgByPath, `fig-${pageIdx}-${idx + 1}`, {maxW: 60, maxH: 40, limitW: 80, limitH: 65});
              if (image.drawing) cellParts.push(docxParagraph('', {rawRunXml: image.drawing, align: 'center', keepNext: true, spacingBefore: 12, spacingAfter: 20}));
              if (image.caption) cellParts.push(docxParagraph(D(image.caption), {font, csFont, size: 18, align: 'center', rtl: !qLtr, keepNext: true, spacingAfter: 20, enableOmml: false}));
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
          const split=si===0&&secs.length<=2 ? balancedTableBreak(f.questions,env,opts,tpl,secs.length===2):-1;
          sec.items.forEach(({ q, idx }, itemPos) => {
            if(itemPos===split || (itemPos>0 && idx===schoolCut)){
              bodyParts.push(docxParagraph('',{pageBreakBefore:true,size:2,spacingAfter:0,keepNext:true,rich:false,lineSpacing:15,lineRule:'exact'}));
              bodyParts.push(docxParagraph('تابع '+(sec.title||SEC_META[sec.family]?.[0]||'الاختيار من متعدد'),{size:20,bold:true,keepNext:true,spacingAfter:38,font,csFont}));
            }
            const isLast = isLastSec && itemPos === sec.items.length - 1 && !opts.omr && tpl === 'exam';
            const isPenultShort = isLastSec && sec.items.length >= 3 && f.questions.length >= 8 && itemPos === sec.items.length - 2
              && !opts.omr && tpl === 'exam' && (questionFamily(q) === 'mcq' || questionFamily(q) === 'tf')
              && !q.passage && !q.p && !q.img && !q.media?.src;
            if (isPenultShort && !q.subQuestions?.length && JSON.stringify(q).length < 6000) penultimateCompactQuestion = bodyParts.length;
            if (isLast && !q.passage && !q.p && !q.subQuestions?.length && !q.img && !q.media?.src
              && ['mcq','tf'].includes(questionFamily(q)) && JSON.stringify(q).length < 6000) lastCompactQuestion = bodyParts.length;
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
      f.questions.forEach((q, qi) => bodyParts.push(renderQuestionBlock(q, qi, {...qCtx, showItemPts:true})));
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
      const contract = embeddedOmrContract(f.questions);
      const omrItems = contract.eligible.map(({q,qNo,options})=>({q,qNo,rawO:options,optCnt:options.length}));
      const excludedNos = contract.excluded, bubbleCount = 4;
      if (omrItems.length) {
        const hBase = [isLtr ? '#' : 'س', ...letters.slice(0, bubbleCount)];
        const makeRowCells = it => {
          const hits = inPlaceKey ? new Set(matchOptionIndices(it.rawO, it.q)) : null;
          return [num(it.qNo), ...Array.from({ length: bubbleCount }, (_, k) => (k >= it.optCnt ? '' : (hits?.has(k) ? { text: '●', bold: true, color: KEY_RED, fill: KEY_BG, align: 'center' } : '◯')))];
        };
        const twoCol = omrItems.length > 10 && bubbleCount <= 4, half = Math.ceil(omrItems.length / 2), rc = twoCol ? half : omrItems.length;
        const omrRows = Array.from({ length: rc }, (_, r) => (twoCol
          ? [...makeRowCells(omrItems[r]), ...(r + half < omrItems.length ? makeRowCells(omrItems[r + half]) : new Array(bubbleCount + 1).fill(''))]
          : makeRowCells(omrItems[r])));
        bodyParts.push(docxTable(twoCol ? [...hBase, ...hBase] : hBase, omrRows, { width: twoCol ? usable : Math.round(usable * (bubbleCount > 4 ? 0.72 : 0.55)), headerFill: pal.main, align: 'center', font, csFont, fontSize: 19, headerFontSize: 19, cellPadV: 22, cellPadH: 40, rtl: !isLtr, zebra: true, keepTogether: rc <= 16, keepWithNext: rc <= 8 }));
      } else bodyParts.push(omrP(isLtr ? 'No bubble-eligible items.' : 'لا توجد أسئلة موضوعية للتظليل.', { keepNext: true }));
      if (excludedNos.length) bodyParts.push(omrP(isLtr ? `Excluded non-strip items: ${excludedNos.join(', ')}` : `استُبعدت الفقرات غير المناسبة للشريط (${excludedNos.map(num).join('، ')}) للتصحيح اليدوي.`, { keepNext: true }));
      bodyParts.push(omrP(isLtr ? 'For manual review. The calibrated scanner sheet is exported separately.' : 'للمراجعة اليدوية؛ ورقة الماسح المعايرة تُصدّر بصورة مستقلة.', {keepNext:true}));
    }
    if (isSaudi) {
      const closing = buildSaudiClosingBlock(env, { opts, isKey: false, pairTag, teacherCopy: inPlaceKey });
      // Writer can ignore keepNext between nested tables. Keep the last pair
      // of short items together if neither is separated by a section/page break.
      const tail = bodyParts[lastCompactQuestion];
      if (tail && lastCompactQuestion === bodyParts.length - 1 && !tail.includes('<w:drawing') && tail.replace(/<[^>]*>/g, '').length < 560) {
        const prev = penultimateCompactQuestion >= 0 && penultimateCompactQuestion + 1 === lastCompactQuestion
          ? bodyParts[penultimateCompactQuestion] : '';
        const paired = prev && env.textSize !== 'large' && !inPlaceKey && !/<w:drawing|<m:oMath|<w:br[ />]/.test(prev + tail)
          && (prev + tail).replace(/<[^>]*>/g, '').length < 420 && ((prev + tail).match(/<w:tr>/g) || []).length <= 8;
        if (paired) bodyParts.pop();
        bodyParts[paired ? penultimateCompactQuestion : lastCompactQuestion] = docxTable([], [[{xml:(paired ? prev : '') + tail + closing + spP(0, 0, false, env), vAlign:'top'}]], {
          width:usable, colWidths:[usable], rtl:!isLtr, borders:false, cellPadV:0, cellPadH:0, repeatHeader:false, zebra:false,
        });
      } else bodyParts.push(closing);
    }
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
  yamalMarkBytes = null, fontAssets = null, requireEmbeddedFonts = false,
} = {}) {
  title = stripInternalIds(title) || 'مفتاح الإجابة';
  metaLine = stripInternalIds(metaLine);
  if (isInPlaceOpt(opts)) {
    return renderExamFormsDocx({ title, metaLine, modelId, forms, opts, svgByPath, passageLookup, footerNote, brandLogoSvg, yamalMarkBytes, fontAssets, requireEmbeddedFonts }, true);
  }
  const env = examEnv(opts, forms, metaLine, { yamalMarkBytes, fontAssets, requireEmbeddedFonts });
  env.documentId = isInternalId(modelId) ? "" : String(modelId || "");
  const { isSaudi, usable, isLtr, letters, num, D, pal, colorKey, font, csFont } = env;
  forms = resolvePrintMarks(forms, env.totalMarks);
  // Bind the teacher key only. V1 remains byte-compatible for choice papers.
  // V2 also binds typed answers, weights, prompts, instructions and word banks.
  const bindQs = forms.length===1 ? forms[0].questions : [];
  const choicesOnly = bindQs.length && bindQs.every(q=>questionFamily(q)==='mcq');
  const bindMixed = !choicesOnly && isSaudi && env.questionLayout==='table' && bindQs.length &&
    bindQs.every(q=>['mcq','tf','fill'].includes(questionFamily(q)) && !q.p && !q.passage && !q.subQuestions?.length);
  if (choicesOnly || bindMixed) {
    const clean = value => value.replace(/[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g,'').replace(/\s+/gu,' ').trim().normalize('NFC');
    const rows = [], sections = [], answers = [];
    for (const section of groupQuestionSections(bindQs)) {
      if (bindMixed) {
        const [ar,en,arInstruction,enInstruction] = SEC_META[section.family] || SEC_META.written;
        sections.push([rows.length, clean(section.title || (isLtr ? en : ar)),
          clean(section.instructions || (isLtr ? enInstruction : arInstruction)),
          (section.wordBank || []).map(w=>clean(String(w||''))).filter(Boolean)]);
      }
      const mixed = new Set(section.items.map(({q})=>itemPts(q)).filter(n=>n>0)).size>1;
      for (const {q} of section.items) {
        const text = D(q.q||q.stem||'');
        const printed = mixed && itemPts(q)>0 ? text+' ('+formatSaudiMarkLabel(itemPts(q),isLtr||isMostlyLatin(text),env.fmtMark)+')' : text;
        const row=[clean(printed),optsOf(q).map(v=>clean(D(optText(v))))];
        if (bindMixed) {
          const family=questionFamily(q), key=resolveKeyEntry(q,letters,isLtr,D);
          if (family==='tf' && row[1].length!==2) row[1]=isLtr||isMostlyLatin(text)?['True','False']:['صواب','خطأ'];
          answers.push([family, clean(key.code), clean(key.text||'—'), itemPts(q)]);
        }
        const attachment=item=>{
          const im=projectPrintMedia(item);
          if(!im||im.svg)return null;
          const src=im.src||'',data=/^data:image\/(png|jpeg);base64,/i.test(src)?src:svgByPath?.get?.(src);
          return typeof data==='string'&&/^data:image\/(png|jpeg);base64,/i.test(data)
            ? [data,clean(D(im.caption||''))] : null;
        };
        const main=attachment(q), figures=optsOf(q).map(attachment);
        if(figures.some(Boolean))row.push(...(main||[null,'']),figures);
        else if(main)row.push(...main);
        rows.push(row);
      }
    }
    if (rows.length) env.contentBinding=bindMixed ? 'WISAA-ROWS-V2:'+JSON.stringify({rows,sections,answers})
      : 'WISAA-ROWS-V1:'+JSON.stringify(rows);
  }
  const showExplain = opts.explain !== false, bodyParts = [];
  const perFormSections = forms.length > 1;
  const isLand = env.orientation === 'landscape';
  env.sectionLabels=forms.map(f=>env.headerLanguage==='en'?'Form '+f.label:'النموذج '+f.label);

  forms.forEach((f, fi) => {
    const pairTag = pairTagObj(modelId, f.label), showBadge = forms.length > 1 || opts.variant != null;
    if (fi > 0) bodyParts.push('<!--WISAA_FORM_SECTPR-->');
    if (isSaudi) {
      bodyParts.push(buildSaudiOfficialBlock(env, { title, isKey: true, showFormBadge: showBadge, formLabel: f.label, opts, estPages: Math.max(1, Math.ceil((f.questions.length + 3) / (isLand ? 10 : 12))), perFormSections, sectionIndex:fi }), spP(0, isLand ? 8 : 50, false, env));
    } else {
      if (brandLogoSvg) {
        const simNote = opts.simulationOnly === true ? ' · محاكاة تدريبية — بلا إسناد تعميم رسمي' : '';
        const tXml = docxParagraph(`${D(title)} — مفتاح الإجابة${showBadge ? ` (النموذج ${f.label})` : ''}`, { enableOmml: false, bold: true, size: 28, color: pal.main, font, csFont, spacingAfter: 30 })
          + docxParagraph('', { size: 18, color: '475569', font, csFont, spacingAfter: 0, enableOmml: false, runs: [{ text: `${metaLine ? `${metaLine} · ` : ''}عدد الأسئلة: ${num(f.questions.length)} · سري للمعلم فقط${simNote} · رمز المطابقة: `, rtl: true }, ...pairTagRuns(pairTag, { size: 18, color: '334155', font, csFont })] });
        bodyParts.push(logoHdrBlock(env, brandLogoSvg, `wisaa-key-logo-${fi}`, tXml, 60));
      } else bodyParts.push(docxParagraph(`${D(title)} — مفتاح الإجابة${showBadge ? ` (النموذج ${f.label})` : ''}`, { enableOmml: false, bold: true, size: 28, color: pal.main, font, csFont, align: 'center', spacingAfter: 40 }));
      if (fi === 0) bodyParts.push(docxTable(['هوية المستند', 'أصل القالب', 'حالة المحتوى', 'حالة الاعتماد'], [[opts.school ? `${opts.school} — عبر منصة وِساع` : 'هوية منصة وِساع', templateOrigin, contentStatus, approvalStatus]], { width: usable, colWidths: [2.2, 1.9, 2.0, 1.5], headerFill: '0A1628', font, csFont, fontSize: 18, headerFontSize: 18, repeatHeader: false, zebra: false }), spP(0, isLand ? 24 : 60, false, env));
    }
    const res = f.questions.map(q => resolveKeyEntry(q, letters, isLtr, D));
    const keyRtl = !(isSaudi && isLtr);
    const skillOf = q => String(q.s || q.skillId || q.unitAr || '').trim();
    const showSkill = f.questions.some(q => skillOf(q) && skillOf(q) !== '—');
    // Short reference answers can share a row without reducing the type size.
    // Keep long answers, rubrics, matching and child-question answers full width.
    const shortKeyAnswer = (q, i) => !['matching','essay','reading_comprehension','listening'].includes(q.type)
      && !q.children?.length && !q.rubric?.length
      && res[i].text.length <= 48 && !/[\n\r]/.test(res[i].text)
      && !/\\begin\{|<table|\[matrix/i.test(res[i].text);
    // The teacher-only binding accompanies a numbered full key table and
    // quick strip. Keep both available for Word-to-Forms even without explanations.
    const compactKey = !env.contentBinding && isSaudi && !showExplain && !showSkill
      && f.questions.filter(shortKeyAnswer).length >= 8;
    const enFormLbl = EN_FORM_MAP[f.label] || f.label;
    const stripHead = isSaudi
      ? (isLtr
        ? (showBadge ? `Quick Answer Strip — Form (${enFormLbl})` : 'Quick Answer Strip')
        : (showBadge ? `الشريط السريع — النموذج (${f.label})` : 'الشريط السريع لنموذج الإجابة'))
      : '';
    if (!compactKey) bodyParts.push(
      isSaudi
        ? docxParagraph(stripHead, { bold: true, size: 20, color: '111827', font, csFont, rtl: keyRtl, forceLtr: !keyRtl, keepNext: true, spacingBefore: isLand ? 10 : 40, spacingAfter: isLand ? 6 : 25, ...(csFont === 'Noto Sans Arabic' ? {lineSpacing:280,lineRule:'atLeast'} : {}), enableOmml: false })
        : docxParagraph('', { bold: true, size: 21, color: pal.main, font, csFont, keepNext: true, spacingBefore: isLand ? 20 : 50, spacingAfter: isLand ? 12 : 30, enableOmml: false, runs: showBadge ? [{ text: `الشريط السريع — النموذج (${f.label}) · `, rtl: true }, ...pairTagRuns(pairTag, { size: 21, color: pal.main, font, csFont })] : [{ text: 'الشريط السريع لمفتاح الإجابة', rtl: true }] }),
      docxParagraph(res.map((r, i) => {
        const quick = ['Ans', 'إجابة'].includes(r.code) ? (r.text.length > 24 ? r.text.slice(0, 23) + '…' : r.text) : r.code;
        return `${isLtr ? 'Q' : 'س'}${num(i + 1)}:\u00a0${quick}`;
      }).join('   |   '), { bold: true, size: 19, color: '111827', font, csFont, shadingFill: isSaudi ? 'F3F4F6' : pal.soft, borderBox: isSaudi ? { color: '111827', sz: 4 } : null, spacingBefore: isLand ? 6 : 25, spacingAfter: isLand ? 18 : 90, ...(csFont === 'Noto Sans Arabic' ? {lineSpacing:280,lineRule:'atLeast'} : {}), rtl: !isLtr, forceLtr: isLtr, enableOmml: false, rich: false }),
    );
    bodyParts.push(docxParagraph((isLtr ? 'Total marks: ' : 'الدرجة الكلية: ') + env.fmtMark(env.totalMarks), {font,csFont,bold:true,size:19,rtl:!isLtr,forceLtr:isLtr,spacingAfter:isLand ? 12 : 50,...(csFont === 'Noto Sans Arabic' ? {lineSpacing:280,lineRule:'atLeast'} : {})}));
    const baseH = isSaudi && isLtr ? ['Q.', 'Key', 'Correct Answer', 'Marks'] : ['السؤال', 'الرمز', 'نص الإجابة الصحيحة', 'الدرجة'];
    if (showSkill) baseH.push(isSaudi && isLtr ? 'Skill' : 'المهارة');
    const headers = showExplain ? [...baseH, isSaudi && isLtr ? 'Explanation' : 'الشرح / التعليل'] : baseH;
    const rows = f.questions.map((q, i) => {
      const { code, text: ans } = res[i], aLtr = isLtr || isMostlyLatin(ans);
      const row = [num(i + 1), { text: code, bold: true, color: isSaudi ? '111827' : pal.main, align: 'center', rtl: !isLtr && !/^[A-Za-z]+$/.test(code) }, { text: ans || '—', rtl: !aLtr, align: 'start', richMode: 'full' }, env.fmtMark(itemPts(q) || 1)];
      if (showSkill) row.push(skillOf(q) || (isLtr ? 'Not supplied' : 'غير مضافة'));
      if (showExplain) row.push({ text: D(q.e || q.explanation || '—'), richMode: 'full' });
      return row;
    });
    // Keep the setter's signature and document code with the end of the key.
    const signedTail = isSaudi && (opts.keySignatures === true || opts.closingSignatures === true);
    const keyTableOpts = {
      keepLastRows: signedTail ? 2 : (isSaudi && isLand ? 1 : 0),
      width: usable, rtl: keyRtl, font, csFont,
      headerFill: isSaudi ? (colorKey === 'bw' ? 'F3F4F6' : pal.tint) : pal.main,
      headerColor: isSaudi ? '111827' : 'FFFFFF',
      borderColor: isSaudi ? '111827' : 'CBD5E1', insideColor: isSaudi ? '94A3B8' : 'E2E8F0',
      colWidths: [0.9, 0.9, showSkill ? (showExplain ? 2.3 : 3.0) : (showExplain ? 3.6 : 4.75), 0.85, ...(showSkill ? [showExplain ? 1.3 : 1.75] : []), ...(showExplain ? [2.75] : [])],
      colAligns: ['center', 'center', 'start', 'center', ...(showSkill ? ['start'] : []), ...(showExplain ? ['start'] : [])],
      fontSize: isSaudi ? (csFont === 'Noto Naskh Arabic' ? 24 : 21) : 19, headerFontSize: isSaudi ? (csFont === 'Noto Naskh Arabic' ? 24 : 21) : 19, repeatHeader: true, zebra: true, richMode: 'full',
      // A reference key needs less cell padding than a student's writing area.
      // Retain the type size and every answer/rubric. A minimum leading lets
      // tall math expand naturally without the oversized default Sans metrics.
      cellPadV: isLand ? 12 : 40, paragraphSpacingBefore: isLand ? 2 : 10, paragraphSpacingAfter: isLand ? 2 : 10,
      ...(csFont === 'Noto Sans Arabic' ? {lineSpacing:280,lineRule:'atLeast'} : {}),
    };
    if (compactKey) {
      let cursor = 0;
      while (cursor < rows.length) {
        const start = cursor, short = shortKeyAnswer(f.questions[cursor], cursor);
        while (cursor < rows.length && shortKeyAnswer(f.questions[cursor], cursor) === short) cursor++;
        const group = rows.slice(start, cursor);
        if (short && group.length >= 4) {
          const mid = Math.ceil(group.length / 2), twinRows = [];
          for (let i = 0; i < mid; i++) twinRows.push([...group[i], ...(group[i + mid] || ['', '', '', ''])]);
          const halfHeaders = isLtr ? ['Q.', 'Key', 'Answer', 'Marks'] : ['س', 'الرمز', 'الإجابة', 'الدرجة'];
          bodyParts.push(docxTable([...halfHeaders, ...halfHeaders], twinRows, {
            ...keyTableOpts,
            colWidths: [0.65, 0.8, 3.15, 0.9, 0.65, 0.8, 3.15, 0.9],
            colAligns: ['center', 'center', 'start', 'center', 'center', 'center', 'start', 'center'],
            cellPadH: 55,
          }));
        } else bodyParts.push(docxTable(headers, group, keyTableOpts));
        if (cursor < rows.length) bodyParts.push(spP(0, isLand ? 24 : 60, false, env));
      }
    } else bodyParts.push(docxTable(headers, rows, keyTableOpts));
    bodyParts.push(isSaudi ? spP(0, isLand ? 8 : 50, signedTail || isLand, env) + buildSaudiClosingBlock(env, { opts, isKey: true, pairTag, name: '' }) : spP(0, isLand ? 24 : 60, false, env));
  });

  const kTitle = `${title} — ${isSaudi ? 'نموذج الإجابة' : 'مفتاح الإجابة'}`;
  return finishExamDocx(bodyParts, env, {
    title: kTitle, subject: `${metaLine} · للمعلم فقط`, headerText: kTitle,
    footerNote: footerNote || `مفتاح إجابة خاص بالمعلم — أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي · ${shortDocumentCode(modelId)}`,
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

/** A collection keeps independent resources, version labels, a clickable Word
 * index and page references. Resource sheets reuse the existing renderer and
 * merge media with unique relationship IDs; they are never flattened. */
export function buildCollectionBundleDocx({title='حزمة موارد',description='',version=1,resources=[],mode='student',createdAt='',bundleUrl='',resourceOnly=false}={}) {
  if(!Array.isArray(resources)||!resources.length||resources.length>20)throw new Error('Collection requires between 1 and 20 resources.');
  if(resourceOnly && resources.length!==1)throw new Error('A standalone resource document requires exactly one resource.');
  const key=mode==='key',media=createDocxMediaRegistry(),body=[],bundleFontAssets={};
  let requireEmbeddedFonts=false;
  for(const resource of resources){
    // printAssets is supplied by the trusted server resolver, never by public print settings.
    const trusted=resource?.printAssets||{};
    requireEmbeddedFonts ||= trusted.requireEmbeddedFonts === true;
    for(const family of Object.keys(EMBEDDED_FONT_KEYS))if(trusted.fontAssets&&Object.hasOwn(trusted.fontAssets,family)){
      const pair=trusted.fontAssets[family],previous=bundleFontAssets[family];
      if(previous&&['regular','bold'].some(style=>!(pair?.[style] instanceof Uint8Array)||previous[style]?.length!==pair[style].length||previous[style].some((byte,i)=>byte!==pair[style][i])))assetErr('docx_font_asset_invalid','Conflicting font versions in a collection.','تحتوي الحزمة على نسخ غير متطابقة من خط الطباعة.');
      bundleFontAssets[family]=pair;
    }
  }
  const firstSel=EXAM_FONT_MAP[resources[0]?.print?.font]||'';
  const bundleCsFont=[firstSel,'Noto Sans Arabic','Noto Naskh Arabic','Sakkal Majalla'].find(f=>f&&Object.hasOwn(bundleFontAssets,f))||'Arial';
  const bundleFont=Object.hasOwn(bundleFontAssets,'Noto Sans')?'Noto Sans':bundleCsFont;
  const fOpts={font:bundleFont,csFont:bundleCsFont};
  const p=(text,opts={})=>docxParagraph(text,{...fOpts,rtl:true,spacingAfter:100,enableOmml:false,...opts});
  const bookmark=(index)=>`<w:bookmarkStart w:id="${7000+index}" w:name="WisaaResource${index+1}"/><w:bookmarkEnd w:id="${7000+index}"/>`;
  const indexLink=(r,index)=>`<w:hyperlink w:anchor="WisaaResource${index+1}" w:history="1">${runXml((index+1)+'. '+r.title,{...fOpts,bold:true,size:22,color:'123F43'})}</w:hyperlink>`;
  const pageRef=index=>`<w:fldSimple w:instr=" PAGEREF WisaaResource${index+1} \\h ">${runXml('—',{...fOpts,rtl:false,size:20,color:'475569'})}</w:fldSimple>`;
  const publicLink=url=>{try{const u=new URL(url);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)return '';return u.href;}catch{return '';}};
  if(!resourceOnly){
  body.push(p('وِساع · مكتبة الموارد',{size:22,color:'475569',spacingBefore:900}),p(title,{size:44,bold:true,color:'123F43',spacingBefore:220,spacingAfter:220}),p(key?'مفاتيح الإجابة · نسخة خاصة بالمعلم':'حزمة الطالب · موارد منظمة قابلة للطباعة',{size:25,bold:true,color:key?'9F1239':'123F43'}),p('الإصدار: '+version+' · عدد الموارد: '+resources.length+' · عدد الأسئلة: '+resources.reduce((n,r)=>n+(r.questions?.length||0),0),{size:21}));
  if(description)body.push(p(description,{size:22,spacingAfter:240}));
  body.push(p('فهرس الموارد',{size:28,bold:true,spacingBefore:240,keepNext:true}));
  body.push(docxTable(['المورد','إصدار المصدر','الأسئلة','الصفحة'],resources.map((r,i)=>[
    {xml:p('',{rawRunXml:indexLink(r,i),spacingAfter:0})},String(r.sourceVersion||1),String(r.questions?.length||0),{xml:p('',{rawRunXml:pageRef(i),spacingAfter:0,align:'center'})}
  ]),{width:9866,colWidths:[6,1.3,1,1],...fOpts,fontSize:20,headerFill:'123F43',headerColor:'FFFFFF',repeatHeader:true,zebra:true,rtl:true,cellPadV:90}));
  body.push(p('العناوين في الفهرس تنقلك إلى بداية كل مورد. تظهر أرقام الصفحات بعد تحديث الحقول في Word.',{size:18,color:'475569',spacingBefore:150}),p(key?'احتفظ بهذه النسخة للمعلم. روابط الطلاب لا تعرض مفاتيح الإجابة.':'رمز QR في بداية كل مورد يفتح نسخته الرقمية من هذا الإصدار. قد يتوقف الرابط بعد انتهاء مدته أو إلغائه.',{size:18,color:'475569'}));
  body.push(p('طريقة استخدام الحزمة',{size:24,bold:true,spacingBefore:360,keepNext:true}),docxTable([],[[{xml:p('1 · اختر المورد',{size:21,bold:true})+p('انتقل من الفهرس إلى المهارة المطلوبة.',{size:18})},{xml:p('2 · جرّب ثم راجع',{size:21,bold:true})+p(key?'راجع الإجابات وسلّم التقدير لكل مورد.':'أجب في المساحات المخصصة ودوّن ما يحتاج مراجعة.',{size:18})},{xml:p('3 · احفظ الإصدار',{size:21,bold:true})+p('الترتيب والمحتوى ثابتان في هذه الحزمة.',{size:18})}]],{width:9866,colWidths:[1,1,1],...fOpts,zebra:false,borders:false,cellPadV:160}));
  if(!key&&publicLink(bundleUrl))body.push(qrCardTable(media,9866,publicLink(bundleUrl),'تصفح جميع موارد الحزمة في وِساع',25,fOpts));
  }
  resources.forEach((resource,index)=>{
    const url=publicLink(resource.url),label=(resourceOnly?'':(index+1)+'. ')+String(resource.title||'مورد');
    body.push(p('',{pageBreakBefore:!resourceOnly||index>0,rawRunXml:bookmark(index)+runXml(label,{...fOpts,bold:true,size:29,color:'123F43'}),keepNext:true,spacingAfter:90}));
    body.push(p('إصدار المصدر: '+(resource.sourceVersion||1)+' · عدد الأسئلة: '+(resource.questions?.length||0)+' · الدرجة الكلية: '+(resource.points??'')+(resource.contentHash?' · البصمة: '+resource.contentHash.slice(0,12):''),{size:18,color:'475569',keepNext:!!url}));
    if(url){
      body.push(qrCardTable(media,9866,url,'النسخة الرقمية لهذا المورد',22,fOpts));
      const linkField=`<w:fldSimple w:instr=" HYPERLINK &quot;${xmlEsc(url)}&quot; ">${runXml('افتح المورد الرقمي في وِساع',{...fOpts,underline:true,color:'123F43',size:18})}</w:fldSimple>`;
      body.push(p('',{rawRunXml:linkField,spacingAfter:120}));
    }
    const validateImages=questions=>{for(const q of questions||[]){const src=q.img||q.media?.src||'';if(src&&!q.media?.svg&&!/^data:image\/(?:png|jpeg);base64,/i.test(src)&&!resource.svgByPath?.get?.(src)){const error=new Error('تعذّر تضمين رسم السؤال؛ لم يُستبدل بوصف.');error.code='bundle_illustration_unavailable';throw error;}if(q.subQuestions)validateImages(q.subQuestions);}};
    validateImages(resource.questions);
    const trusted=resource.printAssets||{};
    if(resource.summary){
      body.push(p('ملخص الدرس',{size:24,bold:true,keepNext:true}));
      for(const line of resource.summary.split(/\n+/))body.push(p(line,{size:23}));
      if(!resource.questions?.length)return;
    }
    const sheet=(key?buildExamKeyDocx:buildExamSheetDocx)({title:resource.title,svgByPath:resource.svgByPath||null,modelId:'bundle-resource-'+(index+1)+'-v'+(resource.sourceVersion||1),forms:[{label:'أ',questions:resource.questions||[]}],opts:{...normalizeSaudiPrintOpts({...resource.print,subject:resource.print?.subject||resource.subject,grade:resource.print?.grade||resource.grade,total:resource.points}),pageCountScope:resourceOnly?'resource':'bundle'},metaLine:[resource.grade,resource.subject].filter(Boolean).join(' · '),yamalMarkBytes:trusted.yamalMarkBytes,fontAssets:trusted.fontAssets,requireEmbeddedFonts:trusted.requireEmbeddedFonts});
    const files=new Map(readZipStoredSync(sheet)),xml=decodeUtf8(files.get('word/document.xml')),rels=decodeUtf8(files.get('word/_rels/document.xml.rels'));
    let part=xml.slice(xml.indexOf('<w:body>')+8,xml.lastIndexOf('</w:body>')).replace(/<w:sectPr>[\s\S]*?<\/w:sectPr>\s*$/,'');
    for(const match of rels.matchAll(/<Relationship\s+[^>]+\/>/g)){
      const relation=match[0],rid=/\bId="([^"]+)"/.exec(relation)?.[1],target=/\bTarget="([^"]+)"/.exec(relation)?.[1];
      if(!/\bType="[^"]+\/image"/.test(relation)||!rid||!target)continue;
      const from='word/'+target,content=files.get(from);if(!content)throw new Error('Collection media reference is missing: '+from);
      const ext=target.endsWith('.svg')?'svg':target.endsWith('.jpeg')?'jpeg':'png',newRid='rIdCollection'+(index+1)+'_'+rid,newPart='word/media/collection'+(index+1)+'_'+target.split('/').pop();
      media.items.push({rId:newRid,partName:newPart,ext,content});
      part=part.split('r:embed="'+rid+'"').join('r:embed="'+newRid+'"');
    }
    part=part.replace(/<(wp:docPr|pic:cNvPr) id="(\d+)"/g,(_,tag,id)=>'<'+tag+' id="'+(100000+(index+1)*10000+Number(id))+'"');
    body.push(part);
  });
  const documentTitle=resourceOnly?String(resources[0].title||title):title;
  return buildDocxPackage(body.join(''),{title:documentTitle+(key?' — مفتاح المعلم':''),subject:(resourceOnly?'مورد مستقل':'حزمة متعددة الموارد')+' · الإصدار '+version,headerText:documentTitle,firstHeaderBadge:key?'مفتاح الإجابة — للمعلم فقط':'',differentFirstPage:true,minimalRunningMatter:true,margins:680,...fOpts,media,createdAt,rtlSection:true,isKey:key,fontAssets:bundleFontAssets,requireEmbeddedFonts});
}
