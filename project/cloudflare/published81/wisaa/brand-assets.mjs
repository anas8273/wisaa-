/**
 * Wisaa (وِساع) — Standalone Brand Identity & Governance Document Assets (v5.0.0).
 * Flowing Royal Sapphire (#1D4ED8) to Radiant Emerald (#10B981) geometric «و» (Waw)
 * horizon ribbon crowned by a 4-point knowledge spark on a crisp 0 0 64 64 grid.
 *
 * Palette: Pure Swiss White (#FFFFFF / #F8FAFC) × Obsidian Navy (#060B18)
 *          × Royal Sapphire (#1D4ED8) × Radiant Emerald (#10B981) × Warm Gold (#D97706).
 *
 * Pure ES module — safe for Cloudflare Worker SSR and browser ES imports.
 */

export const WISAA_BRAND = Object.freeze({
  nameAr: 'وِساع',
  fullNameAr: 'وِساع',
  nameEn: 'Wisaa',
  taglineAr: 'منصة التعلم والتقويم الذكي',
  version: '5.0.0',
});

export const WISAA_PALETTE = Object.freeze({
  obsidian: '#060B18',
  obsidianSurface: '#0E172A',
  obsidianInset: '#16223A',
  navy: '#0A1628',
  ink: '#0A1628',
  inkMuted: '#475569',
  emerald: '#059669',
  emeraldHover: '#047857',
  emeraldLight: '#10B981',
  emeraldSoft: '#ECFDF5',
  jade: '#34D399',
  forest: '#047857',
  teal: '#1D4ED8',
  tealBright: '#2563EB',
  tealLight: '#3B82F6',
  ochre: '#D97706',
  ochreInk: '#92400E',
  brass: '#F59E0B',
  amber: '#D97706',
  crimson: '#DC2626',
  cobalt: '#1D4ED8',
  indigo: '#1E40AF',
  paper: '#FFFFFF',
  desk: '#F1F5F9',
  surface: '#F8FAFC',
  card: '#FFFFFF',
  border: '#E2E8F0',
  printInk: '#000000',
  printGraphite: '#374151',
});

/**
 * Pixel-snapped 16x16 favicon mark on an Obsidian Navy squircle tile
 * with luminous Sapphire loop, Emerald horizon ribbon, and 4-point knowledge star.
 */
export const WISAA_MARK_16_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" fill="none" role="img" aria-label="رمز وِساع"><defs><linearGradient id="w16bg" x1="1" y1="1" x2="15" y2="15" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#0F1F47"/><stop offset="1" stop-color="#060B18"/></linearGradient><linearGradient id="w16sw" x1="2" y1="12" x2="14.5" y2="6" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#3B82F6"/><stop offset="0.52" stop-color="#0EA5E9"/><stop offset="1" stop-color="#10B981"/></linearGradient></defs><rect x="0.5" y="0.5" width="15" height="15" rx="3.75" fill="url(#w16bg)"/><circle cx="5.7" cy="8.9" r="2.75" stroke="#60A5FA" stroke-width="1.85"/><path d="M2.6 10.6C3.9 12.8 6.8 13.0 8.8 10.9C10.5 9.1 12.0 8.1 14.3 7.8" stroke="url(#w16sw)" stroke-width="1.9" stroke-linecap="round"/><path d="M7.6 13.1C9.5 11.4 11.4 10.5 13.7 10.2" stroke="#10B981" stroke-width="1.45" stroke-linecap="round"/><path d="M11.1 2.7L11.7 4.4L13.4 5.0L11.7 5.6L11.1 7.3L10.5 5.6L8.8 5.0L10.5 4.4Z" fill="#34D399"/></svg>`;

/**
 * Generates collision-free color vector paths for the Wisaa v5.0.0 emblem:
 * flowing Royal Sapphire (#1D4ED8) Waw loop sweeping smoothly into twin
 * Radiant Emerald (#10B981) rising horizon ribbons crowned by a 4-point star.
 */
function buildMarkPathsColor(uid = 'w') {
  const p = String(uid || 'w').replace(/[^a-zA-Z0-9_-]/g, '');
  return `<defs><linearGradient id="${p}lp" x1="6" y1="22" x2="35" y2="48" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="var(--wisaa-mark-a, #1D4ED8)"/><stop offset="0.6" stop-color="var(--wisaa-mark-m, #2563EB)"/><stop offset="1" stop-color="var(--wisaa-mark-b, #0284C7)"/></linearGradient><linearGradient id="${p}sh" x1="16" y1="22" x2="34" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#1E3A8A" stop-opacity="0.48"/><stop offset="1" stop-color="#0284C7" stop-opacity="0.06"/></linearGradient><linearGradient id="${p}sw" x1="8" y1="50" x2="59" y2="30" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="var(--wisaa-mark-a, #1D4ED8)"/><stop offset="0.48" stop-color="#0EA5E9"/><stop offset="1" stop-color="var(--wisaa-mark-wing, #10B981)"/></linearGradient><linearGradient id="${p}w2" x1="25" y1="54" x2="55" y2="39" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="var(--wisaa-mark-a, #1D4ED8)"/><stop offset="0.52" stop-color="#059669"/><stop offset="1" stop-color="var(--wisaa-mark-wing-2, #34D399)"/></linearGradient><linearGradient id="${p}sp" x1="36" y1="26" x2="51" y2="11" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="var(--wisaa-mark-a, #1D4ED8)"/><stop offset="1" stop-color="var(--wisaa-mark-wing, #10B981)"/></linearGradient></defs><path fill-rule="evenodd" clip-rule="evenodd" d="M21.2 21.8C12.7 21.8 6.4 28.1 6.4 36.2C6.4 44.0 12.2 49.8 19.6 50.2C14.8 48.0 12.1 42.9 12.4 36.8C12.8 30.8 16.9 27.1 22.0 27.3C27.2 27.5 30.5 31.6 29.8 37.2C29.4 40.3 27.9 43.2 25.5 45.6C31.7 42.6 35.6 38.4 35.6 33.4C35.6 26.6 29.4 21.8 21.2 21.8Z" fill="url(#${p}lp)"/><path d="M18.4 23.0C25.5 22.2 32.1 26.3 33.6 32.8C34.2 35.4 33.4 38.6 31.1 41.2C32.2 37.8 31.8 33.7 29.5 30.8C26.9 27.5 22.5 25.8 17.6 26.7C14.8 27.2 12.5 28.9 11.1 31.3C12.2 26.8 14.9 23.4 18.4 23.0Z" fill="url(#${p}sh)"/><path d="M7.6 43.4C10.9 50.9 18.8 54.6 26.8 51.4C31.0 49.7 34.0 46.1 37.5 42.9C42.9 38.0 48.8 36.1 56.1 36.0L59.4 28.8C49.5 28.6 41.8 31.5 34.8 37.6C30.4 41.4 27.5 45.4 22.7 47.0C16.7 49.0 11.4 47.3 7.6 43.4Z" fill="url(#${p}sw)"/><path d="M25.6 54.4C31.8 49.0 37.6 44.3 44.2 42.1C47.7 41.0 51.3 40.5 55.2 40.3L52.3 46.8C47.8 47.0 44.2 47.6 40.5 48.9C35.6 50.6 31.2 52.8 25.6 54.4Z" fill="url(#${p}w2)"/><path d="M43.6 9.8C44.3 15.0 46.9 17.6 52.1 18.3C46.9 19.0 44.3 21.6 43.6 26.8C42.9 21.6 40.3 19.0 35.1 18.3C40.3 17.6 42.9 15.0 43.6 9.8Z" fill="url(#${p}sp)"/>`;
}

const MARK_PATHS_COLOR = buildMarkPathsColor('w32');

const MARK_PATHS_MONO_CURRENT = `<path fill-rule="evenodd" clip-rule="evenodd" d="M21.2 21.8C12.7 21.8 6.4 28.1 6.4 36.2C6.4 44.0 12.2 49.8 19.6 50.2C14.8 48.0 12.1 42.9 12.4 36.8C12.8 30.8 16.9 27.1 22.0 27.3C27.2 27.5 30.5 31.6 29.8 37.2C29.4 40.3 27.9 43.2 25.5 45.6C31.7 42.6 35.6 38.4 35.6 33.4C35.6 26.6 29.4 21.8 21.2 21.8Z" fill="currentColor"/><path d="M7.6 43.4C10.9 50.9 18.8 54.6 26.8 51.4C31.0 49.7 34.0 46.1 37.5 42.9C42.9 38.0 48.8 36.1 56.1 36.0L59.4 28.8C49.5 28.6 41.8 31.5 34.8 37.6C30.4 41.4 27.5 45.4 22.7 47.0C16.7 49.0 11.4 47.3 7.6 43.4Z" fill="currentColor" opacity="0.92"/><path d="M25.6 54.4C31.8 49.0 37.6 44.3 44.2 42.1C47.7 41.0 51.3 40.5 55.2 40.3L52.3 46.8C47.8 47.0 44.2 47.6 40.5 48.9C35.6 50.6 31.2 52.8 25.6 54.4Z" fill="currentColor" opacity="0.72"/><path d="M43.6 9.8C44.3 15.0 46.9 17.6 52.1 18.3C46.9 19.0 44.3 21.6 43.6 26.8C42.9 21.6 40.3 19.0 35.1 18.3C40.3 17.6 42.9 15.0 43.6 9.8Z" fill="currentColor"/>`;

export const MARK_PATHS_MONO_PRINT = `<path fill-rule="evenodd" clip-rule="evenodd" d="M21.2 21.8C12.7 21.8 6.4 28.1 6.4 36.2C6.4 44.0 12.2 49.8 19.6 50.2C14.8 48.0 12.1 42.9 12.4 36.8C12.8 30.8 16.9 27.1 22.0 27.3C27.2 27.5 30.5 31.6 29.8 37.2C29.4 40.3 27.9 43.2 25.5 45.6C31.7 42.6 35.6 38.4 35.6 33.4C35.6 26.6 29.4 21.8 21.2 21.8Z" fill="#000000"/><path d="M7.6 43.4C10.9 50.9 18.8 54.6 26.8 51.4C31.0 49.7 34.0 46.1 37.5 42.9C42.9 38.0 48.8 36.1 56.1 36.0L59.4 28.8C49.5 28.6 41.8 31.5 34.8 37.6C30.4 41.4 27.5 45.4 22.7 47.0C16.7 49.0 11.4 47.3 7.6 43.4Z" fill="#000000"/><path d="M25.6 54.4C31.8 49.0 37.6 44.3 44.2 42.1C47.7 41.0 51.3 40.5 55.2 40.3L52.3 46.8C47.8 47.0 44.2 47.6 40.5 48.9C35.6 50.6 31.2 52.8 25.6 54.4Z" fill="#374151"/><path d="M43.6 9.8C44.3 15.0 46.9 17.6 52.1 18.3C46.9 19.0 44.3 21.6 43.6 26.8C42.9 21.6 40.3 19.0 35.1 18.3C40.3 17.6 42.9 15.0 43.6 9.8Z" fill="#000000"/>`;

/**
 * Primary color mark (64x64 mathematical grid, optically crisp at 20px, 32px, and 512px).
 */
export const WISAA_MARK_32_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 64 64" fill="none" role="img" aria-label="شعار وِساع">${MARK_PATHS_COLOR}</svg>`;
export const WISAA_MARK_SVG = WISAA_MARK_32_SVG;

/**
 * Adaptive monochrome mark using currentColor for badges, stamps, watermarks,
 * and dark/light surfaces.
 */
export const WISAA_MARK_MONO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" role="img" aria-label="شعار وِساع أحادي اللون">${MARK_PATHS_MONO_CURRENT}</svg>`;

/**
 * Pure monochrome print symbol (#000000 ink + #374151 wing)
 * engineered for 300dpi B&W school laser printers and photocopiers.
 */
export const WISAA_MARK_MONO_PRINT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 64 64" fill="none" role="img" aria-label="شعار وِساع للطباعة الأحادية">${MARK_PATHS_MONO_PRINT}</svg>`;

const WORDMARK_FONT = "'WisaaArabic', 'IBM Plex Sans Arabic', 'Segoe UI', sans-serif";

function buildLogoColorSvg(uid = 'wlc') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="132" height="40" viewBox="0 0 132 40" fill="none" direction="ltr" style="direction:ltr" role="img" aria-label="وِساع"><g transform="translate(88 1) scale(0.61)">${buildMarkPathsColor(uid)}</g><text x="80" y="27.5" text-anchor="end" direction="ltr" style="direction:ltr;letter-spacing:0" xml:lang="ar" fill="var(--wisaa-brand-ink, currentColor)" font-family="${WORDMARK_FONT}" font-size="25" font-weight="700">وِساع</text></svg>`;
}

function buildLogoMobileSvg(uid = 'wlm') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="106" height="34" viewBox="0 0 106 34" fill="none" direction="ltr" style="direction:ltr" role="img" aria-label="وِساع"><g transform="translate(69 1) scale(0.50)">${buildMarkPathsColor(uid)}</g><text x="63" y="23.5" text-anchor="end" direction="ltr" style="direction:ltr;letter-spacing:0" xml:lang="ar" fill="var(--wisaa-brand-ink, currentColor)" font-family="${WORDMARK_FONT}" font-size="21" font-weight="700">وِساع</text></svg>`;
}

/**
 * Unified unboxed horizontal RTL lockup (132x40) combining the flowing Sapphire-Emerald
 * emblem on the right with the IBM Plex Sans Arabic wordmark "وِساع".
 */
export const WISAA_LOGO_COLOR_SVG = buildLogoColorSvg('wlc');
export const WISAA_LOCKUP_SVG = WISAA_LOGO_COLOR_SVG;

/**
 * Compact unboxed mobile header lockup (106x34) keeping "وِساع" and its kasra
 * diacritic razor-sharp at 360px/390px viewports in both light and dark modes.
 */
export const WISAA_LOGO_MOBILE_SVG = buildLogoMobileSvg('wlm');

/**
 * Monochrome print-ready horizontal lockup (132x40) for school exams,
 * answer keys, remedial plans, OMR sheets, reports, and certificates.
 */
export const WISAA_LOGO_MONO_PRINT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="132" height="40" viewBox="0 0 132 40" fill="none" direction="ltr" style="direction:ltr" role="img" aria-label="وِساع"><g transform="translate(88 1) scale(0.61)">${MARK_PATHS_MONO_PRINT}</g><text x="80" y="27.5" text-anchor="end" direction="ltr" style="direction:ltr;letter-spacing:0" xml:lang="ar" fill="#000000" font-family="${WORDMARK_FONT}" font-size="25" font-weight="700">وِساع</text></svg>`;

/**
 * URL-encoded SVG data URI suitable for <link rel="icon" href="...">.
 */
export const WISAA_FAVICON_DATA_URI = `data:image/svg+xml,${encodeURIComponent(WISAA_MARK_16_SVG)}`;

/**
 * Helper for SSR shells and document templates to embed the exact brand SVG asset
 * with optional unique gradient ID prefix to prevent cross-DOM defs collisions.
 * @param {'color'|'mobile'|'mono-print'|'mark-16'|'mark-32'|'mark-mono'|'mark-mono-print'} [variant='color']
 * @param {string} [uid]
 * @returns {string}
 */
export function renderWisaaBrandSvg(variant = 'color', uid = '') {
  switch (variant) {
    case 'mobile': return uid ? buildLogoMobileSvg(uid) : WISAA_LOGO_MOBILE_SVG;
    case 'mono-print': return WISAA_LOGO_MONO_PRINT_SVG;
    case 'mark-16': return WISAA_MARK_16_SVG;
    case 'mark-32': return uid ? `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 64 64" fill="none" role="img" aria-label="شعار وِساع">${buildMarkPathsColor(uid)}</svg>` : WISAA_MARK_32_SVG;
    case 'mark-mono': return WISAA_MARK_MONO_SVG;
    case 'mark-mono-print': return WISAA_MARK_MONO_PRINT_SVG;
    case 'color':
    default:
      return uid ? buildLogoColorSvg(uid) : WISAA_LOGO_COLOR_SVG;
  }
}

export const DOCUMENT_IDENTITY_TYPES = Object.freeze({
  platform: { code: 'platform', labelAr: 'هوية المنصة' },
  school: { code: 'school', labelAr: 'هوية المدرسة' },
  authorized_entity: { code: 'authorized_entity', labelAr: 'هوية جهة مخوّلة' },
});

export const TEMPLATE_ORIGINS = Object.freeze({
  official_verified: { code: 'official_verified', labelAr: 'رسمي موثق', tone: 'verified' },
  school_provided: { code: 'school_provided', labelAr: 'مقدم من المدرسة', tone: 'school' },
  platform_designed: { code: 'platform_designed', labelAr: 'مصمم للمنصة', tone: 'platform' },
});

export const CONTENT_STATUSES = Object.freeze({
  incomplete: { code: 'incomplete', labelAr: 'ناقص البيانات', tone: 'warn' },
  draft: { code: 'draft', labelAr: 'مسودة', tone: 'neutral' },
  reviewed: { code: 'reviewed', labelAr: 'مراجع', tone: 'ok' },
});

export const APPROVAL_STATUSES = Object.freeze({
  not_submitted: { code: 'not_submitted', labelAr: 'لم يقدم', tone: 'neutral' },
  in_review: { code: 'in_review', labelAr: 'قيد المراجعة', tone: 'info' },
  returned_for_revision: { code: 'returned_for_revision', labelAr: 'أعيد للتعديل', tone: 'warn' },
  internally_approved: { code: 'internally_approved', labelAr: 'معتمد داخليًا', tone: 'ok' },
});

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveTaxonomy(table, rawValue, fallbackKey) {
  if (rawValue && typeof rawValue === 'string') {
    const trimmed = rawValue.trim();
    if (table[trimmed]) return table[trimmed];
    const matchedByLabel = Object.values(table).find((entry) => entry.labelAr === trimmed);
    if (matchedByLabel) return matchedByLabel;
  }
  return table[fallbackKey];
}

/**
 * Renders a governance-safe HTML header for printable and on-screen documents.
 *
 * Strictly separates four independent dimensions:
 * 1. Document Identity (Platform / School / Authorized Entity)
 * 2. Template Origin (رسمي موثق / مقدم من المدرسة / مصمم للمنصة)
 * 3. Content Status (ناقص البيانات / مسودة / مراجع)
 * 4. Approval Status (لم يقدم / قيد المراجعة / أعيد للتعديل / معتمد داخليًا)
 *
 * Never claims official external endorsement merely from displaying a school
 * or entity header.
 *
 * @param {object} [options]
 * @param {'platform'|'school'|'authorized_entity'|string} [options.identityType='platform']
 * @param {string} [options.schoolName]
 * @param {string} [options.ministryName]
 * @param {string} [options.reportTitle]
 * @param {'official_verified'|'school_provided'|'platform_designed'|string} [options.templateOrigin='platform_designed']
 * @param {'incomplete'|'draft'|'reviewed'|string} [options.contentStatus='draft']
 * @param {'not_submitted'|'in_review'|'returned_for_revision'|'internally_approved'|string} [options.approvalStatus='not_submitted']
 * @param {string} [options.docVersion]
 * @param {string} [options.issuedAt]
 * @param {boolean} [options.monochromePrint=false]
 * @returns {string}
 */
export function renderDocumentIdentityHeader(options = {}) {
  const {
    identityType = 'platform',
    schoolName = '',
    ministryName = '',
    reportTitle = '',
    templateOrigin = 'platform_designed',
    contentStatus = 'draft',
    approvalStatus = 'not_submitted',
    docVersion = '',
    issuedAt = '',
    monochromePrint = false,
  } = options || {};

  const identity = resolveTaxonomy(DOCUMENT_IDENTITY_TYPES, identityType, 'platform');
  const origin = resolveTaxonomy(TEMPLATE_ORIGINS, templateOrigin, 'platform_designed');
  const content = resolveTaxonomy(CONTENT_STATUSES, contentStatus, 'draft');
  const approval = resolveTaxonomy(APPROVAL_STATUSES, approvalStatus, 'not_submitted');

  const cleanSchool = String(schoolName || '').trim();
  const cleanMinistry = String(ministryName || '').trim();
  const cleanTitle = String(reportTitle || '').trim() || 'وثيقة تعليمية';
  const cleanVersion = String(docVersion || '').trim();
  const cleanIssuedAt = String(issuedAt || '').trim();

  let entityLinesHtml = '';
  if (identity.code === 'platform') {
    entityLinesHtml = `
      <div class="wisaa-doc-entity-primary">${escapeHtml(WISAA_BRAND.fullNameAr)}</div>
      <div class="wisaa-doc-entity-secondary">${escapeHtml(WISAA_BRAND.taglineAr)}</div>`;
  } else {
    const primaryLabel =
      cleanSchool ||
      (identity.code === 'authorized_entity' ? 'جهة تعليمية مخوّلة' : 'المدرسة (بيانات غير مكتملة)');
    entityLinesHtml = `
      ${cleanMinistry ? `<div class="wisaa-doc-entity-ministry">${escapeHtml(cleanMinistry)}</div>` : ''}
      <div class="wisaa-doc-entity-primary">${escapeHtml(primaryLabel)}</div>
      <div class="wisaa-doc-entity-secondary">مُعدّ عبر ${escapeHtml(WISAA_BRAND.fullNameAr)}</div>`;
  }

  const governanceNotice =
    identity.code === 'platform'
      ? 'تُصدر هذه الوثيقة بهوية المنصة فقط؛ وتُقرأ حالتها من شارات مصدر القالب وحالة المحتوى وحالة الاعتماد أدناه.'
      : 'ترويسة المدرسة أو الجهة تحدد هوية الوثيقة فقط ولا تعني اعتمادًا رسميًا خارجيًا؛ المرجع هو حالة الاعتماد ومصدر القالب الموضحان أدناه.';

  const metaItems = [];
  if (cleanVersion) {
    metaItems.push(`<span><strong>الإصدار:</strong> <bdi dir="ltr">${escapeHtml(cleanVersion)}</bdi></span>`);
  }
  if (cleanIssuedAt) {
    metaItems.push(`<span><strong>تاريخ الإصدار:</strong> <bdi dir="ltr">${escapeHtml(cleanIssuedAt)}</bdi></span>`);
  }

  const markHtml = monochromePrint ? WISAA_MARK_MONO_PRINT_SVG : WISAA_MARK_32_SVG;

  return `<header class="wisaa-doc-header" dir="rtl" data-identity-type="${escapeHtml(identity.code)}" data-template-origin="${escapeHtml(origin.code)}" data-content-status="${escapeHtml(content.code)}" data-approval-status="${escapeHtml(approval.code)}">
  <div class="wisaa-doc-header-top">
    <div class="wisaa-doc-identity-block">
      <span class="wisaa-doc-mark" aria-hidden="true">${markHtml}</span>
      <div class="wisaa-doc-entity-text">
        <span class="wisaa-doc-identity-kicker">${escapeHtml(identity.labelAr)}</span>
        ${entityLinesHtml}
      </div>
    </div>
    <div class="wisaa-doc-title-block">
      <h1 class="wisaa-doc-title">${escapeHtml(cleanTitle)}</h1>
      ${metaItems.length ? `<div class="wisaa-doc-meta-inline">${metaItems.join('<span class="wisaa-doc-sep" aria-hidden="true">·</span>')}</div>` : ''}
    </div>
  </div>
  <div class="wisaa-doc-governance-bar" role="group" aria-label="بيانات الحوكمة وحالة الوثيقة">
    <span class="wisaa-doc-pill wisaa-doc-pill--identity"><span class="wisaa-doc-pill-label">هوية الوثيقة:</span> <strong>${escapeHtml(identity.labelAr)}</strong></span>
    <span class="wisaa-doc-pill wisaa-doc-pill--${escapeHtml(origin.tone)}"><span class="wisaa-doc-pill-label">مصدر القالب:</span> <strong>${escapeHtml(origin.labelAr)}</strong></span>
    <span class="wisaa-doc-pill wisaa-doc-pill--${escapeHtml(content.tone)}"><span class="wisaa-doc-pill-label">حالة المحتوى:</span> <strong>${escapeHtml(content.labelAr)}</strong></span>
    <span class="wisaa-doc-pill wisaa-doc-pill--${escapeHtml(approval.tone)}"><span class="wisaa-doc-pill-label">حالة الاعتماد:</span> <strong>${escapeHtml(approval.labelAr)}</strong></span>
  </div>
  <p class="wisaa-doc-disclaimer">${escapeHtml(governanceNotice)}</p>
</header>`;
}
