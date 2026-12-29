// Shared print-media boundary. Only bounded inline images and same-origin
// static assets are accepted; missing artwork is never replaced by its alt.
import {WisaaError} from './wisaa-http.mjs';

export const MAX_PRINT_SUBQUESTIONS = 30;
export const MAX_PRINT_IMAGE_CHARS = 1400000;
export const MAX_PRINT_SVG_CHARS = 300000;
export const OMR_MAX_OPTIONS = 4;
export const OMR_MAX_ITEMS = 60;
const DATA_RASTER = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=\r\n]+$/i;
const LOCAL_IMAGE = /^\/(?!\/)[A-Za-z0-9/_-]+(?:\.[A-Za-z0-9_-]+)*\.(?:svg|png|jpe?g)$/i;
const text = (v, n = 500) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const fail = (code, messageAr, extra = {}) => { throw new WisaaError(422, code, messageAr, extra); };

export function safePrintSvg(raw) {
  const source = typeof raw === 'string' ? raw.trim() : '';
  if (!source || source.length > MAX_PRINT_SVG_CHARS) fail('print_svg_invalid', 'الرسم المتجهي غير صالح أو أكبر من الحد المسموح.');
  const svg = source.replace(/^<\?xml[^?]*\?>\s*/i, '');
  // SVGs are inert image documents: no scripts, external references, entities,
  // event handlers, embedded HTML or CSS imports. Local paint references work.
  if (!/^<svg(?:\s|>)/i.test(svg) || !/<\/svg>\s*$/i.test(svg)
      || /<!DOCTYPE|<!ENTITY|<\?|<\/?(?:[A-Za-z]+:)?(?:script|foreignObject|iframe|object|embed|audio|video|animate|set)\b|\bon[a-z]+\s*=|javascript:|@import/i.test(svg)
) fail('print_svg_unsafe', 'يتضمن الرسم المتجهي محتوى أو رابطًا غير مسموح للطباعة.');
  for (const ref of svg.match(/(?:href|src)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi) || []) {
    const value = ref.replace(/^[^=]*=\s*/, '').replace(/^["']|["']$/g, '').trim();
    if (!/^#[A-Za-z0-9_.:-]+$/.test(value)) fail('print_svg_unsafe', 'يتضمن الرسم المتجهي رابطًا خارجيًا غير مسموح للطباعة.');
  }
  for (const ref of svg.match(/url\([^)]*\)/gi) || []) {
    const value = ref.slice(ref.indexOf('(')+1,-1).trim().replace(/^["']|["']$/g, '').trim();
    if (!/^#[A-Za-z0-9_.:-]+$/.test(value)) fail('print_svg_unsafe', 'يتضمن الرسم المتجهي مرجعًا خارجيًا غير مسموح للطباعة.');
  }
  return svg;
}

function svgData(raw) {
  const match = /^data:image\/svg\+xml;base64,([A-Za-z0-9+/=\r\n]+)$/i.exec(raw);
  if (!match) return '';
  try {
    const binary = atob(match[1].replace(/\s/g, ''));
    const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
    return safePrintSvg(new TextDecoder('utf-8', {fatal: true}).decode(bytes));
  } catch (error) {
    if (error instanceof WisaaError) throw error;
    fail('print_svg_invalid', 'تعذّر قراءة ملف الرسم المتجهي؛ أعد إرفاق الصورة.');
  }
}

export function isLocalPrintImage(src) {
  return typeof src === 'string' && src.length <= 320 && !src.includes('..') && LOCAL_IMAGE.test(src);
}

export function projectPrintMedia(item) {
  if (!item || typeof item !== 'object') return null;
  const raw = item.media && typeof item.media === 'object' ? item.media : {};
  if (/^(?:audio|video)$/i.test(String(raw.type || ''))) return null;
  const src = typeof (raw.src || item.img) === 'string' ? String(raw.src || item.img).trim() : '';
  let svg = typeof (raw.svg || item.svg) === 'string' && (raw.svg || item.svg).trim() ? safePrintSvg(raw.svg || item.svg) : '';
  if (!src && !svg) {
    if (raw.type === 'image') fail('print_image_missing', 'أرفق الصورة الفعلية؛ وصف الصورة وحده لا يكفي للطباعة.', {questionId: item.id || ''});
    return null;
  }
  const out = {type: 'image', alt: text(raw.alt || item.alt, 500)};
  if (src) {
    if (src.length > MAX_PRINT_IMAGE_CHARS) fail('print_image_too_large', 'حجم صورة السؤال أكبر من الحد المسموح؛ قلّل حجمها وأعد إرفاقها.', {questionId: item.id || ''});
    if (DATA_RASTER.test(src) || isLocalPrintImage(src)) out.src = src;
    else if (/^data:image\/svg\+xml;base64,/i.test(src)) svg ||= svgData(src);
    else fail('print_image_source_unsupported', 'استخدم صورة PNG أو JPEG أو SVG مرفقة أو أصلًا محليًا موثوقًا؛ رابط الصورة الحالي غير مدعوم في Word.', {questionId: item.id || ''});
  }
  if (svg) out.svg = svg;
  const caption = text(raw.caption ?? item.caption, 600);
  if (caption) out.caption = caption;
  // A printable caption is deliberate student content. It is never inferred
  // from an accessible description or an answer/model-answer field.
  for (const [name, maximum] of [['maxW', 180], ['maxH', 220]]) {
    const value = Number(raw[name]);
    if (Number.isFinite(value) && value > 0) out[name] = Math.min(maximum, value);
  }
  if (raw.compact === true) out.compact = true;
  const fallback = typeof raw.fallbackSrc === 'string' ? raw.fallbackSrc.trim() : '';
  if (fallback) {
    if (fallback.length > MAX_PRINT_IMAGE_CHARS || !DATA_RASTER.test(fallback)) fail('print_image_fallback_invalid', 'نسخة الصورة المجهزة لبرنامج Word غير صالحة؛ أعد تجهيز الوسائط.');
    out.fallbackSrc = fallback;
  }
  return out;
}

export function walkPrintItems(questions, visitor, path = '') {
  for (let index = 0; index < (questions || []).length; index++) {
    const item = questions[index];
    if (!item || typeof item !== 'object') continue;
    const at = path ? `${path}.${index + 1}` : String(index + 1);
    visitor(item, at);
    if (Array.isArray(item.subQuestions)) walkPrintItems(item.subQuestions, visitor, at);
    for (const field of ['options', 'items', 'targets', 'categories', 'matchLeft', 'matchRight']) {
      if (Array.isArray(item[field])) for (let i = 0; i < item[field].length; i++) {
        const child = item[field][i];
        if (child && typeof child === 'object') visitor(child, `${at}.${field}.${i + 1}`);
      }
    }
  }
}

// Embedded strips use the same 4-option/single-answer capacity as the separate
// OMR journey. Their printed geometry is NOT the scanner's calibrated sheet.
export function embeddedOmrContract(questions) {
  const eligible = [], excluded = [], unsupported = [];
  for (let i = 0; i < (questions || []).length; i++) {
    const q = questions[i] || {}, type = String(q.type || 'mcq');
    const options = Array.isArray(q.options) ? q.options : Array.isArray(q.o) ? q.o : [];
    if (!['mcq', 'missing_letter', 'harakat_practice'].includes(type) || options.length < 2) { excluded.push(i + 1); continue; }
    if (options.length > OMR_MAX_OPTIONS) { unsupported.push({question: i + 1, optionCount: options.length}); continue; }
    eligible.push({q, qNo: i + 1, options});
  }
  if (unsupported.length) fail('embedded_omr_option_limit', 'شريط الإجابة المدمج يدعم أربعة بدائل كحد أقصى. قلّل البدائل أو ألغِ الشريط قبل التصدير.', {unsupported, maxOptions: OMR_MAX_OPTIONS});
  if (eligible.length > OMR_MAX_ITEMS) fail('embedded_omr_item_limit', 'شريط الإجابة المدمج يدعم ستين سؤالًا كحد أقصى؛ قسّم الورقة أو ألغِ الشريط.', {count: eligible.length, maximum: OMR_MAX_ITEMS});
  return {eligible, excluded, maxOptions: OMR_MAX_OPTIONS};
}
