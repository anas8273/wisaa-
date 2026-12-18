// Certificates for Wisa'a (وِساع): validation, HTML (A4 landscape, one per page), DOCX and bundle export.
// Pure ESM; runs in Cloudflare Workers and Node 22+. Never draws signature images or stamps:
// signatories are rendered as text lines only. Every certificate carries a non-official footer note.

import { buildDocxPackage, createDocxMediaRegistry, docxParagraph, docxTable } from './docx-export.mjs';
import { WISAA_MONO_PRINT_SVG, renderQrSvg } from './doc-math-qr.mjs';
import { buildZip } from './zip.mjs';

export const CERTIFICATE_FOOTER_NOTE = 'صادرة من منصة وِساع بإعداد المدرسة؛ ليست اعتمادًا رسميًا من جهة حكومية';
export const LONG_NAME_THRESHOLD = 60;
export const MAX_NAME_LENGTH = 150;

export const CERTIFICATE_THEMES = Object.freeze({
  sapphire: Object.freeze({
    id: 'sapphire',
    nameAr: 'ياقوتي ملكي',
    outerBg: '#F8FAFC',
    frameBg: '#FFFFFF',
    screenBg: '#E8EEF6',
    borderOuter: '#0F172A',
    borderInner: '#1D4ED8',
    titleColor: '#0F172A',
    titleRule: '#2563EB',
    schoolColor: '#1D4ED8',
    nameColor: '#0F172A',
    bodyColor: '#334155',
    mutedColor: '#475569',
    criterionColor: '#059669',
    sigLine: '#2563EB',
    footBorder: '#CBD5E1',
    docxPageBorder: '1D4ED8',
    docxTitle: '0F172A',
    docxTitleRule: '2563EB',
    docxSchool: '1D4ED8',
    docxName: '0F172A',
    docxBody: '334155',
    docxCriterion: '059669',
    docxSigLine: '2563EB',
    docxSigName: '1E293B',
    docxMuted: '475569',
  }),
  heritage: Object.freeze({
    id: 'heritage',
    nameAr: 'تراثي سعودي',
    outerBg: '#F5EFE0',
    frameBg: '#FFFDF7',
    screenBg: '#ECE5D5',
    borderOuter: '#064E3B',
    borderInner: '#92400E',
    titleColor: '#064E3B',
    titleRule: '#D97706',
    schoolColor: '#059669',
    nameColor: '#064E3B',
    bodyColor: '#292524',
    mutedColor: '#57534E',
    criterionColor: '#92400E',
    sigLine: '#D97706',
    footBorder: '#D6CCBA',
    docxPageBorder: '064E3B',
    docxTitle: '064E3B',
    docxTitleRule: '92400E',
    docxSchool: '059669',
    docxName: '064E3B',
    docxBody: '292524',
    docxCriterion: '92400E',
    docxSigLine: 'D97706',
    docxSigName: '292524',
    docxMuted: '57534E',
  }),
  navy: Object.freeze({
    id: 'navy',
    nameAr: 'كحلي أكاديمي',
    outerBg: '#F1F5F9',
    frameBg: '#FFFFFF',
    screenBg: '#E2E8F0',
    borderOuter: '#0F172A',
    borderInner: '#1E3A8A',
    titleColor: '#0F172A',
    titleRule: '#1E3A8A',
    schoolColor: '#475569',
    nameColor: '#0F172A',
    bodyColor: '#334155',
    mutedColor: '#475569',
    criterionColor: '#1E3A8A',
    sigLine: '#475569',
    footBorder: '#CBD5E1',
    docxPageBorder: '0F172A',
    docxTitle: '0F172A',
    docxTitleRule: '1E3A8A',
    docxSchool: '475569',
    docxName: '0F172A',
    docxBody: '334155',
    docxCriterion: '1E3A8A',
    docxSigLine: '475569',
    docxSigName: '1E293B',
    docxMuted: '475569',
  }),
  mono: Object.freeze({
    id: 'mono',
    nameAr: 'أحادي للطباعة',
    outerBg: '#FFFFFF',
    frameBg: '#FFFFFF',
    screenBg: '#E5E7EB',
    borderOuter: '#111827',
    borderInner: '#374151',
    titleColor: '#111827',
    titleRule: '#111827',
    schoolColor: '#374151',
    nameColor: '#111827',
    bodyColor: '#1F2937',
    mutedColor: '#374151',
    criterionColor: '#111827',
    sigLine: '#374151',
    footBorder: '#9CA3AF',
    docxPageBorder: '111827',
    docxTitle: '111827',
    docxTitleRule: '111827',
    docxSchool: '374151',
    docxName: '111827',
    docxBody: '1F2937',
    docxCriterion: '111827',
    docxSigLine: '374151',
    docxSigName: '111827',
    docxMuted: '374151',
  }),
});

export function resolveCertificateTheme(raw) {
  const key = String(raw || '').trim().toLowerCase();
  return CERTIFICATE_THEMES[key] || CERTIFICATE_THEMES.sapphire;
}

function sanitizeFontBaseUrl(raw) {
  const s = String(raw || '').trim().replace(/\/+$/, '');
  return /^https?:\/\/[A-Za-z0-9.\-:]+$/.test(s) ? s : '';
}

const AR_LETTER = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LATIN_LETTER = /[A-Za-z\u00C0-\u024F]/;

function cleanText(v, max = 500) {
  return String(v ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, ' ')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Key used to detect duplicates: ignores diacritics, tatweel, alef/yaa variants, case and spacing. */
export function nameKey(name) {
  return cleanText(name, MAX_NAME_LENGTH * 2)
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/\u0640/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normGender(g) {
  const s = String(g ?? '').trim().toLowerCase();
  if (!s) return { gender: null, invalid: false };
  if (['m', 'male', 'boy', 'ذكر', 'طالب', 'ولد'].includes(s)) return { gender: 'm', invalid: false };
  if (['f', 'female', 'girl', 'أنثى', 'انثى', 'طالبة', 'ط', 'بنت'].includes(s)) return { gender: 'f', invalid: false };
  return { gender: null, invalid: true };
}

function asciiSlug(name) {
  return String(name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
}

const AR_TRANSLIT = {
  'أ': 'a', 'إ': 'i', 'آ': 'aa', 'ا': 'a', 'ب': 'b', 'ت': 't', 'ة': 'h', 'ث': 'th',
  'ج': 'j', 'ح': 'h', 'خ': 'kh', 'د': 'd', 'ذ': 'dh', 'ر': 'r', 'ز': 'z', 'س': 's',
  'ش': 'sh', 'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': 'a', 'غ': 'gh', 'ف': 'f',
  'ق': 'q', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'و': 'w', 'ؤ': 'w',
  'ي': 'y', 'ى': 'a', 'ئ': 'y', 'ء': '',
};

/** Transliterates Arabic or Latin recipient names into an ASCII-safe human-readable filename slug. */
export function readableSlug(name) {
  const direct = asciiSlug(name);
  if (direct && !AR_LETTER.test(String(name || ''))) return direct;
  const cleaned = String(name || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/ال(?=[\u0621-\u064A])/g, 'al-');
  let out = '';
  for (const ch of cleaned) {
    if (Object.hasOwn(AR_TRANSLIT, ch)) out += AR_TRANSLIT[ch];
    else out += ch;
  }
  return asciiSlug(out);
}

function pad(n, width) { return String(n).padStart(width, '0'); }

/**
 * validateCertificateBatch(rows, {maxBatch=500})
 * → { ok, items:[{index, serialNo, name, gender, criterion, extra, longName, flags, valid, duplicateOf, fileName}], issues }
 * index is the 0-based position in the input; nothing is silently dropped (invalid rows get valid:false + an issue).
 */
export function validateCertificateBatch(rows, { maxBatch = 500, readableFilenames = false } = {}) {
  const issues = [];
  if (!Array.isArray(rows)) {
    return { ok: false, items: [], issues: [{ level: 'error', code: 'batch_not_array', message: 'قائمة الأسماء غير صالحة.' }] };
  }
  if (rows.length === 0) issues.push({ level: 'error', code: 'batch_empty', message: 'لا توجد أسماء لإصدار شهادات.' });
  if (rows.length > maxBatch) {
    issues.push({ level: 'error', code: 'batch_too_large', count: rows.length, limit: maxBatch, message: `عدد الشهادات (${rows.length}) يتجاوز الحد المسموح في الدفعة الواحدة (${maxBatch}). قسّم القائمة إلى دفعات.` });
    if (rows.length > Math.max(maxBatch, 500)) return { ok: false, items: [], issues };
  }
  const width = Math.max(3, String(rows.length).length);
  const firstByKey = new Map();
  const items = rows.map((row, index) => {
    const r = row && typeof row === 'object' ? row : { name: row };
    const rawName = r.name ?? '';
    let name = cleanText(rawName, 10_000);
    const flags = [];
    let valid = true;
    if (!name) {
      flags.push('emptyName');
      valid = false;
      issues.push({ level: 'error', code: 'empty_name', index, message: `الصف ${index + 1}: الاسم فارغ.` });
    }
    if (name.length > MAX_NAME_LENGTH) {
      flags.push('nameTruncated');
      issues.push({ level: 'warning', code: 'name_truncated', index, length: name.length, message: `الصف ${index + 1}: الاسم أطول من ${MAX_NAME_LENGTH} حرفًا وتم اقتطاعه للعرض.` });
      name = name.slice(0, MAX_NAME_LENGTH).trim();
    }
    const longName = name.length > LONG_NAME_THRESHOLD;
    if (longName) {
      flags.push('longName');
      issues.push({ level: 'info', code: 'long_name', index, length: name.length, message: `الصف ${index + 1}: اسم طويل (${name.length} حرفًا) — سيُصغَّر الخط تلقائيًا.` });
    }
    if (AR_LETTER.test(name) && LATIN_LETTER.test(name)) {
      flags.push('mixedScripts');
      issues.push({ level: 'warning', code: 'mixed_scripts', index, message: `الصف ${index + 1}: الاسم يجمع حروفًا عربية ولاتينية — راجع الإملاء.` });
    }
    if (/\d/.test(name) || /[\u0660-\u0669\u06F0-\u06F9]/.test(name)) {
      flags.push('containsDigits');
      issues.push({ level: 'warning', code: 'name_has_digits', index, message: `الصف ${index + 1}: الاسم يحتوي أرقامًا — راجع المصدر.` });
    }
    const g = normGender(r.gender);
    if (g.invalid) {
      flags.push('genderInvalid');
      issues.push({ level: 'warning', code: 'gender_invalid', index, message: `الصف ${index + 1}: قيمة الجنس غير معروفة؛ ستُستخدم صيغة محايدة.` });
    }
    let duplicateOf = null;
    if (name) {
      const key = nameKey(name);
      if (firstByKey.has(key)) {
        duplicateOf = firstByKey.get(key);
        flags.push('duplicate');
        issues.push({ level: 'warning', code: 'duplicate_name', index, duplicateOf, message: `الصف ${index + 1}: الاسم مكرر مع الصف ${duplicateOf + 1}.` });
      } else firstByKey.set(key, index);
    }
    const serialNo = index + 1;
    const slug = asciiSlug(name);
    const rSlug = readableSlug(name);
    const readableFileName = `cert-${pad(serialNo, width)}-${rSlug || pad(serialNo, width)}.docx`;
    const fileName = readableFilenames ? readableFileName : `cert-${pad(serialNo, width)}-${slug || pad(serialNo, width)}.docx`;
    return {
      index, serialNo, name, gender: g.gender, criterion: cleanText(r.criterion, 300), extra: cleanText(r.extra, 300),
      longName, flags, valid, duplicateOf, fileName, readableFileName,
    };
  });
  // mark the first occurrence of duplicated names too, so the reviewer sees both rows
  for (const it of items) {
    if (it.duplicateOf !== null && !items[it.duplicateOf].flags.includes('duplicate')) items[it.duplicateOf].flags.push('duplicate');
  }
  return { ok: !issues.some(i => i.level === 'error'), items, issues };
}

/** Normalises a template; all values are plain strings (escaped at render time). */
export function normalizeCertificateTemplate(t = {}) {
  const s = (v, d = '', max = 600) => cleanText(v ?? d, max);
  const issuedAt = s(t.issuedAt, new Date().toISOString().slice(0, 10), 40);
  const yearM = /(\d{4})/.exec(issuedAt);
  const signatories = (Array.isArray(t.signatories) ? t.signatories : [])
    .slice(0, 4)
    .map(x => ({ role: s(x?.role, '', 80), name: s(x?.name, '', 80) }))
    .filter(x => x.role || x.name);
  return {
    schoolName: s(t.schoolName, 'المدرسة', 120),
    title: s(t.title, 'شهادة شكر وتقدير', 80),
    bodyText: s(t.bodyText, 'تتقدم إدارة المدرسة بالشكر والتقدير لتميّزه وجهوده المتميزة، متمنين له دوام التوفيق والنجاح.', 600),
    bodyTextFemale: s(t.bodyTextFemale, t.bodyText ? '' : 'تتقدم إدارة المدرسة بالشكر والتقدير لتميّزها وجهودها المتميزة، متمنين لها دوام التوفيق والنجاح.', 600),
    criterionLabel: s(t.criterionLabel, 'مجال التميّز', 60),
    criterion: s(t.criterion, '', 300),
    issuedAt,
    issuedAtLabel: s(t.issuedAtLabel, 'تاريخ الإصدار', 40),
    signatories,
    serialPrefix: (String(t.serialPrefix ?? 'WSA').replace(/[^A-Za-z0-9]/g, '').slice(0, 8) || 'WSA'),
    serialYear: /^\d{4}$/.test(String(t.serialYear ?? '')) ? String(t.serialYear) : (yearM ? yearM[1] : '0000'),
    theme: resolveCertificateTheme(t.theme).id,
    includeCrest: Boolean(t.includeCrest),
    verifyUrl: /^https?:\/\/[^\s"'<>]{4,240}$/i.test(String(t.verifyUrl || '').trim()) ? String(t.verifyUrl).trim() : '',
    footerNote: CERTIFICATE_FOOTER_NOTE,
  };
}

export function certificateSerial(item, tpl) {
  const t = tpl.serialPrefix ? tpl : normalizeCertificateTemplate(tpl);
  return `${t.serialPrefix}-${t.serialYear}-${pad(item.serialNo ?? (item.index + 1), 3)}`;
}

function salutation(gender) {
  if (gender === 'f') return 'الطالبة';
  if (gender === 'm') return 'الطالب';
  return 'الطالب/الطالبة';
}

function bodyFor(item, t) {
  return item.gender === 'f' && t.bodyTextFemale ? t.bodyTextFemale : t.bodyText;
}

function nameFontPt(item) {
  const n = item.name.length;
  if (n > 110) return 18;
  if (n > 85) return 21;
  if (n > LONG_NAME_THRESHOLD) return 24;
  return 32;
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const AR_CERT_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const AR_DATE_LETTER = /[\u0621-\u064A]/;
export function formatCertificateDateAr(raw) {
  const s = String(raw ?? '').trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const formatted = iso ? `${iso[1]}/${iso[2]}/${iso[3]}` : s;
  return formatted.replace(/[0-9]/g, d => AR_CERT_DIGITS[Number(d)]);
}

function renderable(items) {
  return (Array.isArray(items) ? items : []).filter(it => it && it.valid !== false && it.name);
}

/** Full HTML document: A4 landscape, one certificate per page, RTL, all values escaped. */
export function renderCertificatesHtml(items, template = {}, opts = {}) {
  const t = normalizeCertificateTemplate(template);
  const th = resolveCertificateTheme(opts?.theme ?? t.theme);
  const fontBase = sanitizeFontBaseUrl(opts?.fontBaseUrl ?? template?.fontBaseUrl ?? opts?.origin ?? template?.origin ?? '');
  const showCrest = Boolean(opts?.includeCrest ?? t.includeCrest);
  const verifyUrl = /^https?:\/\/[^\s"'<>]{4,240}$/i.test(String(opts?.verifyUrl ?? t.verifyUrl ?? '').trim()) ? String(opts?.verifyUrl ?? t.verifyUrl).trim() : '';
  const list = renderable(items);
  const formattedDate = formatCertificateDateAr(t.issuedAt);
  const dateDir = AR_DATE_LETTER.test(formattedDate) ? 'rtl' : 'ltr';
  const pages = list.map((it, i) => {
    const criterion = it.criterion || t.criterion;
    const serial = certificateSerial(it, t);
    const sigs = t.signatories.map(sg => `<div class="sig"><div class="sig-role">${esc(sg.role)}</div><div class="sig-line"></div><div class="sig-name">${esc(sg.name)}</div></div>`).join('');
    const crestHtml = showCrest ? `<div class="crest" aria-hidden="true">${WISAA_MONO_PRINT_SVG}</div>` : '';
    const qrHtml = (showCrest && verifyUrl) ? `<div class="verify-qr" aria-label="رمز التحقق">${renderQrSvg(verifyUrl + (verifyUrl.includes('?') ? '&' : '?') + 'serial=' + encodeURIComponent(serial), { px: 54, quiet: 2, alt: 'رمز QR للتحقق' })}</div>` : '';
    return `<section class="cert cert--${esc(th.id)}${it.longName ? ' long' : ''}${i === list.length - 1 ? ' last' : ''}" data-index="${it.index}" data-serial="${esc(serial)}" data-cert-theme="${esc(th.id)}">
<div class="frame">
<span class="corner corner-tl" aria-hidden="true"></span><span class="corner corner-tr" aria-hidden="true"></span><span class="corner corner-bl" aria-hidden="true"></span><span class="corner corner-br" aria-hidden="true"></span>
${crestHtml}
<div class="school">${esc(t.schoolName)}</div>
<h1 class="title">${esc(t.title)}</h1>
<p class="lead">تُمنح هذه الشهادة إلى ${esc(salutation(it.gender))}</p>
<p class="name" style="font-size:${nameFontPt(it)}pt">${esc(it.name)}</p>
<p class="body">${esc(bodyFor(it, t))}</p>
${criterion ? `<p class="criterion"><span>${esc(t.criterionLabel)}:</span> ${esc(criterion)}</p>` : ''}
${it.extra ? `<p class="extra">${esc(it.extra)}</p>` : ''}
${formattedDate ? `<p class="date">${esc(t.issuedAtLabel)}: <bdi dir="${dateDir}" class="date-val">${esc(formattedDate)}</bdi></p>` : ''}
${sigs ? `<div class="sigs">${sigs}</div>` : ''}
${qrHtml}
<div class="foot"><span class="note">${esc(t.footerNote)}</span><bdi class="serial" dir="ltr">${esc(serial)}</bdi></div>
</div>
</section>`;
  }).join('\n');
  return `<!doctype html>
<html lang="ar" dir="rtl" data-cert-theme="${esc(th.id)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(t.title)} — ${esc(t.schoolName)}</title>
<style>
@font-face { font-family: 'WisaaArabic'; src: url('${fontBase}/fonts/arabic-400.woff2') format('woff2'); font-weight: 400; font-style: normal; font-display: swap; }
@font-face { font-family: 'WisaaArabic'; src: url('${fontBase}/fonts/arabic-500.woff2') format('woff2'); font-weight: 500; font-style: normal; font-display: swap; }
@font-face { font-family: 'WisaaArabic'; src: url('${fontBase}/fonts/arabic-600.woff2') format('woff2'); font-weight: 600; font-style: normal; font-display: swap; }
@font-face { font-family: 'WisaaArabic'; src: url('${fontBase}/fonts/arabic-700.woff2') format('woff2'); font-weight: 700 900; font-style: normal; font-display: swap; }
@page { size: A4 landscape; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; }
body { font-family: "WisaaArabic", "Segoe UI", Tahoma, Arial, "Noto Naskh Arabic", "Noto Sans Arabic", sans-serif; color: ${th.titleColor}; -webkit-print-color-adjust: exact; print-color-adjust: exact; letter-spacing: 0; }
.cert { width: 297mm; height: 209.5mm; padding: 10mm; overflow: hidden; break-after: page; page-break-after: always; break-inside: avoid; background: ${th.outerBg}; }
.cert.last { break-after: auto; page-break-after: auto; }
.frame { position: relative; height: 100%; border: 4.5px double ${th.borderOuter}; outline: 1.5px solid ${th.borderInner}; outline-offset: -9px; padding: 9mm 18mm 6mm; display: flex; flex-direction: column; align-items: center; text-align: center; background: ${th.frameBg}; }
.corner { position: absolute; width: 11mm; height: 11mm; pointer-events: none; }
.corner-tl { top: 4.5mm; left: 4.5mm; border-top: 2.5px solid ${th.titleRule}; border-left: 2.5px solid ${th.titleRule}; }
.corner-tr { top: 4.5mm; right: 4.5mm; border-top: 2.5px solid ${th.titleRule}; border-right: 2.5px solid ${th.titleRule}; }
.corner-bl { bottom: 4.5mm; left: 4.5mm; border-bottom: 2.5px solid ${th.titleRule}; border-left: 2.5px solid ${th.titleRule}; }
.corner-br { bottom: 4.5mm; right: 4.5mm; border-bottom: 2.5px solid ${th.titleRule}; border-right: 2.5px solid ${th.titleRule}; }
.crest { margin-bottom: 1.5mm; line-height: 0; opacity: 0.9; }
.crest svg { width: 26mm; height: auto; display: block; }
.verify-qr { position: absolute; bottom: 13mm; left: 10mm; line-height: 0; padding: 1mm; background: #fff; border: 1px solid ${th.footBorder}; border-radius: 2mm; }
.school { font-size: 14.5pt; font-weight: 700; color: ${th.schoolColor}; letter-spacing: 0; }
.title { display: inline-block; font-size: 29pt; font-weight: 700; margin: 3mm 0 2.5mm; color: ${th.titleColor}; padding: 0 14mm 2.2mm; border-bottom: 2.4px solid ${th.titleRule}; }
.lead { font-size: 14pt; font-weight: 500; margin: 1.8mm 0; color: ${th.bodyColor}; }
.name { font-weight: 700; margin: 2mm 0 3mm; line-height: 1.25; max-width: 100%; overflow-wrap: anywhere; unicode-bidi: plaintext; color: ${th.nameColor}; }
.body { font-size: 13.5pt; font-weight: 400; line-height: 1.65; margin: 1mm 0; max-width: 218mm; color: ${th.bodyColor}; }
.criterion { font-size: 13pt; margin: 2mm 0; color: ${th.bodyColor}; }
.criterion span { font-weight: 700; color: ${th.criterionColor}; }
.extra { font-size: 12pt; margin: 1mm 0; color: ${th.mutedColor}; }
.date { font-size: 11.5pt; margin: 2mm 0; color: ${th.mutedColor}; font-variant-numeric: tabular-nums; }
.date-val { unicode-bidi: isolate; font-weight: 600; color: ${th.bodyColor}; }
.sigs { display: flex; justify-content: space-around; align-items: flex-end; gap: 12mm; flex-wrap: nowrap; width: 100%; margin-top: auto; padding-top: 3mm; }
.frame:has(.verify-qr) .sigs { padding-inline-end: 22mm; }
.sig { flex: 0 1 72mm; min-width: 56mm; text-align: center; font-size: 12pt; }
.sig-role { font-weight: 700; color: ${th.titleColor}; }
.sig-line { border-bottom: 1.4px solid ${th.sigLine}; height: 14mm; margin: 0 6mm 2mm; }
.sig-name { color: ${th.bodyColor}; font-weight: 600; }
.foot { width: 100%; display: flex; justify-content: space-between; align-items: flex-end; gap: 8mm; font-size: 8.5pt; color: ${th.mutedColor}; margin-top: 3mm; padding-top: 2mm; border-top: 1px solid ${th.footBorder}; }
.serial { font-family: Consolas, "Courier New", monospace; font-weight: 600; color: ${th.titleColor}; unicode-bidi: isolate; white-space: nowrap; }
.frame:not(:has(.sigs)) .foot { margin-top: auto; }
@media screen { body { background: ${th.screenBg}; } .cert { margin: 6mm auto; background: ${th.outerBg}; box-shadow: 0 2px 12px rgba(15,23,42,.12); } }
</style>
</head>
<body>
${pages}
</body>
</html>
`;
}

function certificatePageBlocks(it, t, th, media = null) {
  const criterion = it.criterion || t.criterion;
  const serial = certificateSerial(it, t);
  const blocks = [];
  if (t.includeCrest && media) {
    const logoRun = media.addSvg(WISAA_MONO_PRINT_SVG, { widthMm: 26, heightMm: 8, name: 'wisaa-cert-crest', alt: 'شعار وِساع' });
    blocks.push({ type: 'p', text: '', rawRunXml: logoRun, align: 'center', spacingBefore: 0, spacingAfter: 60, rich: false });
  }
  blocks.push(
    { type: 'p', text: t.schoolName, size: 28, bold: true, color: th.docxSchool, align: 'center', spacingBefore: 40, spacingAfter: 80, rich: false },
    { type: 'p', text: t.title, size: 56, bold: true, color: th.docxTitle, align: 'center', spacingAfter: 160, borderBottom: { color: th.docxTitleRule, sz: 14, val: 'single' }, rich: false },
    { type: 'p', text: `تُمنح هذه الشهادة إلى ${salutation(it.gender)}`, size: 26, color: th.docxBody, align: 'center', spacingBefore: 80, spacingAfter: 80, rich: false },
    { type: 'p', text: it.name, size: nameFontPt(it) * 2, bold: true, color: th.docxName, align: 'center', spacingAfter: 140, keepLines: true, rich: false },
    { type: 'p', text: bodyFor(it, t), size: 26, color: th.docxBody, align: 'center', spacingAfter: 100, rich: false },
  );
  if (criterion) blocks.push({ type: 'p', align: 'center', spacingAfter: 80, runs: [{ text: `${t.criterionLabel}: `, bold: true, color: th.docxCriterion, size: 24 }, { text: criterion, size: 24, color: th.docxBody }] });
  if (it.extra) blocks.push({ type: 'p', text: it.extra, size: 22, color: th.docxMuted, align: 'center', spacingAfter: 60, rich: false });
  const formattedDate = formatCertificateDateAr(t.issuedAt);
  if (formattedDate) {
    const dateRun = AR_DATE_LETTER.test(formattedDate)
      ? { text: formattedDate, size: 22, bold: true, color: th.docxBody, rtl: true }
      : { text: formattedDate, size: 22, bold: true, color: th.docxBody, rtl: false, forceLtr: true };
    blocks.push({
      type: 'p',
      align: 'center',
      spacingAfter: 120,
      runs: [
        { text: `${t.issuedAtLabel}: `, size: 22, color: th.docxMuted },
        dateRun,
      ],
    });
  }
  if (t.signatories.length) {
    // Generous clear vertical signing zone (~0.5in) above crisp bottom-bordered signature lines (zero raw text dots, zero stamp images).
    blocks.push({
      type: 'table', borders: false, headerFill: 'FFFFFF', repeatHeader: false, zebra: false,
      align: 'center', fontSize: 22, headerFontSize: 22, cellPadV: 30, cellPadH: 260,
      headers: [], rows: [
        t.signatories.map(s => ({ text: s.role, bold: true, color: th.docxTitle, align: 'center', rich: false })),
        t.signatories.map(() => ({ xml: docxParagraph('', { size: 16, spacingBefore: 440, spacingAfter: 40, borderBottom: { color: th.docxSigLine, sz: 8, val: 'single' }, rich: false }) })),
        t.signatories.map(s => ({ text: s.name, bold: true, color: th.docxSigName, align: 'center', rich: false })),
      ],
    });
  }
  if (t.includeCrest && t.verifyUrl && media) {
    const qrRun = media.addQr(t.verifyUrl + (t.verifyUrl.includes('?') ? '&' : '?') + 'serial=' + encodeURIComponent(serial), { sizeMm: 16, alt: 'رمز QR للتحقق' });
    blocks.push({ type: 'p', text: '', rawRunXml: qrRun, align: 'center', spacingBefore: 60, spacingAfter: 20, rich: false });
  }
  blocks.push({ type: 'p', text: t.footerNote, size: 17, color: th.docxMuted, align: 'center', spacingBefore: 120, spacingAfter: 20, rich: false });
  blocks.push({ type: 'p', text: serial, size: 17, color: th.docxTitle, align: 'center', spacingAfter: 0, rtl: false, rich: false });
  return blocks;
}

/** Single .docx with one A4 landscape page per certificate (sync). */
export function buildCertificatesDocx(items, template = {}) {
  const t = normalizeCertificateTemplate(template);
  const th = resolveCertificateTheme(t.theme);
  const list = renderable(items);
  const usable = 16838 - 2 * 1000;
  const media = t.includeCrest ? createDocxMediaRegistry() : null;
  const body = [];
  list.forEach((it, i) => {
    certificatePageBlocks(it, t, th, media).forEach((blk, bi) => {
      const pageBreakBefore = i > 0 && bi === 0;
      if (blk.type === 'table') {
        body.push(docxTable(blk.headers, blk.rows, { ...blk, width: usable - 2000 }));
      } else {
        body.push(docxParagraph(blk.text, { ...blk, pageBreakBefore }));
      }
    });
  });
  if (!body.length) body.push(docxParagraph(''));
  return buildDocxPackage(body.join(''), {
    title: `${t.title} — ${t.schoolName}`,
    subject: t.footerNote,
    orientation: 'landscape',
    margins: 1000,
    headerFooter: false,
    pageBorder: th.docxPageBorder,
    vAlign: 'center',
    media,
    issuedAt: /^\d{4}-\d{2}-\d{2}$/.test(t.issuedAt) ? t.issuedAt : '',
  });
}

async function sha256Hex(bytes) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(d, b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * regenerateCertificates(items, template, indexes) → { files:[{index, name, fileName, bytes, sha256}], missing:[index] }
 * Rebuilds only the requested items (by item.index) — output is byte-identical to the original bundle entries.
 */
export async function regenerateCertificates(items, template, indexes) {
  const list = renderable(items);
  const byIndex = new Map(list.map(it => [it.index, it]));
  const files = [];
  const missing = [];
  const seen = new Set();
  for (const idx of Array.isArray(indexes) ? indexes : []) {
    const n = Number(idx);
    if (seen.has(n)) continue;
    seen.add(n);
    const it = byIndex.get(n);
    if (!it) { missing.push(idx); continue; }
    const bytes = buildCertificatesDocx([it], template);
    files.push({ index: it.index, name: it.name, fileName: it.fileName, bytes, sha256: await sha256Hex(bytes) });
  }
  return { files, missing };
}

/**
 * async buildCertificateBundle(items, template, {generatedAt, compress=true}) → Uint8Array (zip bytes)
 * Zip contains combined.docx, certificates.html, every individual cert-NNN-*.docx, manifest.json.
 */
export async function buildCertificateBundle(items, template = {}, opts = {}) {
  return (await buildCertificateBundleWithManifest(items, template, opts)).bytes;
}

/** Same as buildCertificateBundle but returns { bytes, manifest }. */
export async function buildCertificateBundleWithManifest(items, template = {}, { generatedAt = new Date().toISOString(), compress = true, origin = '' } = {}) {
  const t = normalizeCertificateTemplate(template);
  const list = renderable(items);
  const combined = buildCertificatesDocx(list, t);
  const html = renderCertificatesHtml(list, t, { origin });
  const files = [
    { name: 'combined.docx', content: combined },
    { name: 'certificates.html', content: html },
  ];
  const manifestFiles = [];
  for (const it of list) {
    const bytes = buildCertificatesDocx([it], t);
    files.push({ name: it.fileName, content: bytes });
    manifestFiles.push({
      index: it.index,
      name: it.name,
      fileName: it.fileName,
      readableFileName: it.readableFileName || it.fileName,
      serial: certificateSerial(it, t),
      sha256: await sha256Hex(bytes),
    });
  }
  const manifest = {
    count: list.length,
    generatedAt,
    template: t,
    combined: { fileName: 'combined.docx', sha256: await sha256Hex(combined) },
    skipped: (Array.isArray(items) ? items : []).filter(it => it && (it.valid === false || !it.name)).map(it => ({ index: it.index, flags: it.flags || [] })),
    files: manifestFiles,
  };
  files.push({ name: 'manifest.json', content: JSON.stringify(manifest, null, 2) });
  const bytes = await buildZip(files, { compress });
  return { bytes, manifest };
}
