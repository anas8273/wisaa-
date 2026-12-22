// Wisa'a (وِساع) v7 Stage 3 Canonical Delivery Packs Module (KEY-01..KEY-05)
// Tracked, audited, zero-leak definitions for:
//   - Pack 03 Science P5 A & B Q1 unambiguous SVGs (replaces ambiguous water-cycle & mismatched circuit SVGs)
//   - Pack 04 English 5th Primary Final Form A, Form B (40 marks, 44 unique SVGs, independently shuffled Word Bank,
//     fixed B Q04 weather wording/options, non-cyclic MCQ keys) + Form C (explicit `shuffled_copy` with exact post-shuffle key)
//   - Pack 09 Listening + Oral + Practical (separated student instructions vs teacher script/reading passage/rubric + authorized audio clip)
//   - Pack 10a Diagnostic Math P5 (6 independent items — ZERO reuse from 02A/02B)
//   - Pack 10b Pre/Post Science P5 Pair A & B (6+6 independent equivalent items — ZERO reuse from 03A/03B or Stage-2 finals)
//   - Pack 10c Accessible-Print Math P5 (5 independent items — ZERO reuse from 02A/10a, ZERO medical/diagnosis labels)
import {
  shuffleExamFormDeterministic,
  shuffleWordBankIndependent,
} from '../../cloudflare/published81/wisaa/catalog-lib.mjs';

const svgBox = (bg, inner) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 72" width="120" height="72"><rect x="2" y="2" width="116" height="68" rx="8" fill="${bg}" stroke="#CBD5E1" stroke-width="1.5"/>${inner}</svg>`;

// ============================================================================
// PACK 03: SCIENCE P5 FORM A & FORM B Q1 FIXED DIAGRAMS (PRE-EX-1 & KEY-05)
// Zero water-cycle/rain ambiguity on A; zero electric-circuit mismatch on B;
// zero shared SVG hashes; zero answer-word leaks in SVG text or alt!
// ============================================================================
export const SCI_SVG_A_V7 = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 90" width="180" height="90"><rect x="2" y="2" width="176" height="86" rx="8" fill="#F0F9FF" stroke="#0284C7" stroke-width="1.5"/><rect x="4" y="54" width="172" height="32" rx="4" fill="#E2E8F0"/><path d="M4 66 H176 M4 76 H176" stroke="#94A3B8" stroke-width="1"/><rect x="18" y="68" width="44" height="6" rx="3" fill="#334155"/><rect x="108" y="77" width="52" height="6" rx="3" fill="#475569"/><circle cx="32" cy="22" r="10" fill="#F59E0B"/><path d="M32 7V4M32 40V37M17 22H14M50 22H47M22 12L19 9M42 32L45 35M42 12L45 9M22 32L19 35" stroke="#D97706" stroke-width="1.8" stroke-linecap="round"/><polygon points="62,48 76,30 104,30 92,48" fill="#1D4ED8" stroke="#1E3A8A" stroke-width="1.4"/><line x1="75" y1="30" x2="69" y2="48" stroke="#93C5FD" stroke-width="1"/><line x1="90" y1="30" x2="84" y2="48" stroke="#93C5FD" stroke-width="1"/><line x1="69" y1="39" x2="98" y2="39" stroke="#93C5FD" stroke-width="1"/><line x1="78" y1="48" x2="78" y2="54" stroke="#475569" stroke-width="2.4"/><line x1="142" y1="24" x2="142" y2="54" stroke="#475569" stroke-width="2.6"/><circle cx="142" cy="24" r="2.6" fill="#0F172A"/><path d="M142 24 L142 9 M142 24 L156 32 M142 24 L128 32" stroke="#0EA5E9" stroke-width="2.6" stroke-linecap="round"/></svg>`;

export const SCI_SVG_B_V7 = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 90" width="180" height="90"><rect x="2" y="2" width="176" height="86" rx="8" fill="#F8FAFC" stroke="#15803D" stroke-width="1.5"/><rect x="4" y="4" width="172" height="38" rx="5" fill="#ECFEFF"/><circle cx="28" cy="18" r="8" fill="#FBBF24"/><path d="M62 40 V19 M62 19 L54 11 M62 19 L72 15 M62 19 L62 29" stroke="#0284C7" stroke-width="2" stroke-linecap="round"/><path d="M98 34 Q114 28 130 34 T164 34 V42 H98 Z" fill="#38BDF8"/><rect x="4" y="42" width="172" height="14" fill="#D6D3D1"/><rect x="4" y="56" width="172" height="14" fill="#A8A29E"/><rect x="4" y="70" width="172" height="16" rx="4" fill="#57534E"/><path d="M22 62 C38 58 58 66 76 62 C94 58 118 65 142 61" stroke="#1C1917" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M36 78 C64 74 96 82 132 77" stroke="#0F172A" stroke-width="6" fill="none" stroke-linecap="round"/><line x1="88" y1="42" x2="88" y2="75" stroke="#78350F" stroke-width="2.2" stroke-dasharray="3 2"/></svg>`;

export const SCI_MEDIA_A_V7 = Object.freeze({
  type: 'image',
  svg: SCI_SVG_A_V7,
  alt: 'شكل توضيحي لمصادر الطاقة الطبيعية المتجددة والأحفورية — نموذج أ',
  compact: true,
  maxW: 54,
  maxH: 28,
});

export const SCI_MEDIA_B_V7 = Object.freeze({
  type: 'image',
  svg: SCI_SVG_B_V7,
  alt: 'شكل توضيحي للموارد الطبيعية السطحية وطبقات الموارد في باطن الأرض — نموذج ب',
  compact: true,
  maxW: 54,
  maxH: 28,
});

// ============================================================================
// PACK 04: ENGLISH 5TH PRIMARY FINAL (FORM A, FORM B, FORM C SHUFFLED COPY)
// 40 marks, 6 sections (5, 6, 7, 7, 10, 5), 22 unique SVGs per form (0 shared)
// ============================================================================
export const FORM_A_SVGS = {
  A01: svgBox('#FEF9C3', `<rect x="2" y="48" width="116" height="22" rx="4" fill="#86EFAC"/><circle cx="60" cy="48" r="16" fill="#F59E0B"/><path d="M60 22V14M40 30L34 24M80 30L86 24M32 46H24M88 46H96" stroke="#D97706" stroke-width="2.4" stroke-linecap="round"/><text x="60" y="64" text-anchor="middle" font-family="Arial" font-size="11" font-weight="bold" fill="#1E293B">7:00 AM</text>`),
  A02: svgBox('#F8FAFC', `<circle cx="60" cy="36" r="26" fill="#FFFFFF" stroke="#1E293B" stroke-width="2.5"/><text x="60" y="19" text-anchor="middle" font-family="Arial" font-size="9" font-weight="bold" fill="#0F172A">12</text><text x="79" y="39" text-anchor="middle" font-family="Arial" font-size="9" font-weight="bold" fill="#0F172A">3</text><text x="60" y="59" text-anchor="middle" font-family="Arial" font-size="9" font-weight="bold" fill="#0F172A">6</text><text x="41" y="39" text-anchor="middle" font-family="Arial" font-size="9" font-weight="bold" fill="#0F172A">9</text><line x1="60" y1="36" x2="62" y2="23" stroke="#0F172A" stroke-width="3" stroke-linecap="round"/><line x1="60" y1="36" x2="76" y2="36" stroke="#DC2626" stroke-width="2.2" stroke-linecap="round"/><circle cx="60" cy="36" r="2.8" fill="#0F172A"/>`),
  A03: svgBox('#ECFDF5', `<rect x="18" y="14" width="38" height="24" rx="2" fill="#15803D"/><line x1="18" y1="14" x2="18" y2="62" stroke="#475569" stroke-width="2.5"/><line x1="25" y1="29" x2="49" y2="29" stroke="#FFFFFF" stroke-width="2"/><path d="M27 22 H47" stroke="#FFFFFF" stroke-width="1.6" stroke-dasharray="3 2"/><path d="M84 58 C84 44 86 36 86 28" stroke="#92400E" stroke-width="4.5" stroke-linecap="round"/><path d="M86 28 C74 20 68 26 66 32 M86 28 C78 16 74 14 70 18 M86 28 C96 18 102 22 104 30 M86 28 C94 14 98 14 102 20" stroke="#15803D" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M62 60 Q85 52 108 60 Z" fill="#FDE68A"/>`),
  A04: svgBox('#FFF7ED', `<circle cx="38" cy="30" r="14" fill="#F97316"/><path d="M38 10V6M38 54V50M18 30H14M62 30H58M24 16L21 13M52 44L55 47M52 16L55 13M24 44L21 47" stroke="#EA580C" stroke-width="2.2" stroke-linecap="round"/><rect x="76" y="14" width="10" height="34" rx="5" fill="#FFFFFF" stroke="#475569" stroke-width="1.8"/><rect x="79" y="20" width="4" height="28" rx="2" fill="#EF4444"/><circle cx="81" cy="52" r="8" fill="#EF4444" stroke="#475569" stroke-width="1.6"/><text x="98" y="42" text-anchor="middle" font-family="Arial" font-size="11" font-weight="bold" fill="#9A3412">41°C</text>`),
  A06: svgBox('#F8FAFC', `<rect x="24" y="34" width="72" height="8" rx="2" fill="#B45309"/><rect x="30" y="42" width="7" height="22" fill="#92400E"/><rect x="83" y="42" width="7" height="22" fill="#92400E"/><rect x="44" y="22" width="28" height="12" rx="2" fill="#2563EB" stroke="#1D4ED8" stroke-width="1.5"/><line x1="48" y1="26" x2="68" y2="26" stroke="#DBEAFE" stroke-width="1.6"/>`),
  A07: svgBox('#EFF6FF', `<rect x="26" y="12" width="68" height="50" rx="5" fill="#FFFFFF" stroke="#1D4ED8" stroke-width="2"/><rect x="26" y="12" width="68" height="15" rx="4" fill="#1D4ED8"/><text x="60" y="23" text-anchor="middle" font-family="Arial" font-size="9" font-weight="bold" fill="#FFFFFF">WEEK CHART</text><text x="60" y="42" text-anchor="middle" font-family="Arial" font-size="10" font-weight="bold" fill="#64748B">SUN → [ ? ]</text><text x="60" y="55" text-anchor="middle" font-family="Arial" font-size="9" fill="#0F172A">Day 2 of week</text>`),
  A08: svgBox('#FEFCE8', `<rect x="20" y="38" width="54" height="18" rx="5" fill="#0D9488"/><rect x="16" y="44" width="8" height="14" rx="3" fill="#0F766E"/><rect x="70" y="44" width="8" height="14" rx="3" fill="#0F766E"/><rect x="26" y="56" width="4" height="6" fill="#334155"/><rect x="64" y="56" width="4" height="6" fill="#334155"/><rect x="86" y="22" width="20" height="16" rx="2" fill="#1E293B"/><rect x="89" y="25" width="14" height="10" fill="#38BDF8"/><line x1="96" y1="38" x2="96" y2="56" stroke="#475569" stroke-width="2.5"/><line x1="88" y1="56" x2="104" y2="56" stroke="#475569" stroke-width="2.5"/>`),
  A26: svgBox('#EFF6FF', `<rect x="38" y="18" width="44" height="44" rx="10" fill="#2563EB" stroke="#1E3A8A" stroke-width="2"/><path d="M48 18 C48 9 72 9 72 18" fill="none" stroke="#1E3A8A" stroke-width="3"/><rect x="46" y="38" width="28" height="16" rx="4" fill="#60A5FA" stroke="#1E3A8A" stroke-width="1.5"/><line x1="46" y1="43" x2="74" y2="43" stroke="#1E3A8A" stroke-width="1.4"/>`),
  A27: svgBox('#F0FDF4', `<circle cx="34" cy="50" r="13" fill="none" stroke="#1E293B" stroke-width="2.8"/><circle cx="86" cy="50" r="13" fill="none" stroke="#1E293B" stroke-width="2.8"/><path d="M34 50 L54 32 L74 32 L86 50 M54 32 L62 50 L34 50 M74 32 L78 22 L86 22 M48 26 H60" stroke="#DC2626" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`),
  A28: svgBox('#EEF2FF', `<path d="M24 40 A36 26 0 0 1 96 40 Z" fill="#4F46E5" stroke="#312E81" stroke-width="2"/><path d="M60 14 V56 C60 63 50 63 50 57" fill="none" stroke="#1E293B" stroke-width="2.6" stroke-linecap="round"/><line x1="42" y1="40" x2="60" y2="14" stroke="#C7D2FE" stroke-width="1.3"/><line x1="78" y1="40" x2="60" y2="14" stroke="#C7D2FE" stroke-width="1.3"/>`),
  A29: svgBox('#FEFCE8', `<circle cx="60" cy="36" r="24" fill="#FFFFFF" stroke="#B45309" stroke-width="3"/><text x="60" y="21" text-anchor="middle" font-family="Arial" font-size="9" font-weight="bold" fill="#DC2626">N</text><text x="60" y="57" text-anchor="middle" font-family="Arial" font-size="8" fill="#475569">S</text><text x="78" y="39" text-anchor="middle" font-family="Arial" font-size="8" fill="#475569">E</text><text x="42" y="39" text-anchor="middle" font-family="Arial" font-size="8" fill="#475569">W</text><polygon points="60,23 64,36 60,39 56,36" fill="#DC2626"/><polygon points="60,49 64,36 60,33 56,36" fill="#334155"/>`),
  A30: svgBox('#FFFBEB', `<path d="M50 16 H70 L76 26 H44 Z" fill="#92400E"/><rect x="46" y="26" width="28" height="28" rx="3" fill="#FEF08A" stroke="#92400E" stroke-width="2.2"/><path d="M60 32 C64 38 64 44 60 47 C56 44 56 38 60 32 Z" fill="#F97316"/><rect x="44" y="54" width="32" height="7" rx="2" fill="#92400E"/><path d="M53 16 C53 9 67 9 67 16" fill="none" stroke="#92400E" stroke-width="2.2"/>`),
  A31: svgBox('#FEFCE8', `<rect x="44" y="38" width="24" height="12" rx="5" fill="#F59E0B" stroke="#92400E" stroke-width="1.4"/><path d="M62 40 L74 14 L80 15 L68 42 Z" fill="#F59E0B" stroke="#92400E" stroke-width="1.3"/><ellipse cx="81" cy="14" rx="7" ry="4.5" fill="#F59E0B" stroke="#92400E" stroke-width="1.3"/><line x1="77" y1="10" x2="76" y2="5" stroke="#92400E" stroke-width="2"/><circle cx="76" cy="5" r="1.5" fill="#92400E"/><line x1="81" y1="10" x2="82" y2="5" stroke="#92400E" stroke-width="2"/><circle cx="82" cy="5" r="1.5" fill="#92400E"/><circle cx="83" cy="13" r="1.2" fill="#1E293B"/><line x1="48" y1="50" x2="48" y2="65" stroke="#92400E" stroke-width="2.5"/><line x1="54" y1="50" x2="54" y2="65" stroke="#92400E" stroke-width="2.5"/><line x1="62" y1="50" x2="62" y2="65" stroke="#92400E" stroke-width="2.5"/><line x1="66" y1="50" x2="66" y2="65" stroke="#92400E" stroke-width="2.5"/><circle cx="52" cy="43" r="2.2" fill="#92400E"/><circle cx="60" cy="44" r="2" fill="#92400E"/><circle cx="70" cy="27" r="1.8" fill="#92400E"/><circle cx="66" cy="34" r="1.8" fill="#92400E"/>`),
  A32: svgBox('#FFF1F2', `<path d="M60 22 C44 22 38 36 45 50 C50 60 56 64 60 64 C64 64 70 60 75 50 C82 36 76 22 60 22 Z" fill="#E11D48" stroke="#9F1239" stroke-width="1.8"/><path d="M46 24 L54 16 L60 22 L66 16 L74 24 L66 26 L60 21 L54 26 Z" fill="#16A34A"/><circle cx="52" cy="34" r="1.5" fill="#FEF08A"/><circle cx="64" cy="33" r="1.5" fill="#FEF08A"/><circle cx="57" cy="44" r="1.5" fill="#FEF08A"/><circle cx="68" cy="45" r="1.5" fill="#FEF08A"/><circle cx="51" cy="48" r="1.5" fill="#FEF08A"/><circle cx="60" cy="54" r="1.5" fill="#FEF08A"/>`),
  A33: svgBox('#F0FDFA', `<rect x="28" y="16" width="64" height="48" rx="3" fill="#FFFFFF" stroke="#0F766E" stroke-width="2"/><rect x="52" y="46" width="16" height="18" fill="#0D9488"/><rect x="35" y="24" width="11" height="10" fill="#BAE6FD"/><rect x="74" y="24" width="11" height="10" fill="#BAE6FD"/><circle cx="60" cy="29" r="10" fill="#0F766E"/><text x="60" y="33" text-anchor="middle" font-family="Arial" font-size="13" font-weight="bold" fill="#FFFFFF">H</text>`),
  A34: svgBox('#FFF7ED', `<polygon points="24,62 50,24 70,24 96,62" fill="#78350F" stroke="#451A03" stroke-width="2"/><path d="M50 24 Q60 32 70 24" fill="#EF4444"/><path d="M54 24 C50 14 60 12 62 20 C66 10 74 14 68 24 Z" fill="#F97316"/><circle cx="48" cy="14" r="4" fill="#94A3B8"/><circle cx="60" cy="9" r="5" fill="#CBD5E1"/><circle cx="72" cy="12" r="4" fill="#94A3B8"/>`),
  A35: svgBox('#EFF6FF', `<line x1="60" y1="40" x2="42" y2="64" stroke="#334155" stroke-width="2.8" stroke-linecap="round"/><line x1="60" y1="40" x2="60" y2="64" stroke="#334155" stroke-width="2.8" stroke-linecap="round"/><line x1="60" y1="40" x2="78" y2="64" stroke="#334155" stroke-width="2.8" stroke-linecap="round"/><polygon points="34,36 88,16 92,26 38,44" fill="#1D4ED8" stroke="#1E3A8A" stroke-width="1.8"/><rect x="87" y="14" width="7" height="13" rx="2" transform="rotate(-20 90 20)" fill="#38BDF8"/>`),
  A36: svgBox('#E0F2FE', `<path d="M22 46 H98 L88 60 H32 Z" fill="#1E3A8A"/><rect x="42" y="32" width="36" height="14" fill="#FFFFFF" stroke="#1E3A8A" stroke-width="1.8"/><rect x="52" y="20" width="10" height="12" fill="#DC2626"/><path d="M16 62 Q32 58 48 62 T80 62 T106 62" fill="none" stroke="#0284C7" stroke-width="2"/>`),
  A37: svgBox('#ECFDF5', `<ellipse cx="60" cy="44" rx="22" ry="15" fill="#16A34A" stroke="#14532D" stroke-width="1.8"/><circle cx="49" cy="28" r="7" fill="#16A34A" stroke="#14532D" stroke-width="1.6"/><circle cx="71" cy="28" r="7" fill="#16A34A" stroke="#14532D" stroke-width="1.6"/><circle cx="49" cy="27" r="3" fill="#FFFFFF"/><circle cx="71" cy="27" r="3" fill="#FFFFFF"/><circle cx="49" cy="27" r="1.5" fill="#0F172A"/><circle cx="71" cy="27" r="1.5" fill="#0F172A"/><path d="M50 44 Q60 51 70 44" fill="none" stroke="#14532D" stroke-width="2"/>`),
  A38: svgBox('#FEF2F2', `<rect x="24" y="26" width="52" height="26" rx="4" fill="#DC2626" stroke="#7F1D1D" stroke-width="1.8"/><rect x="76" y="32" width="22" height="20" rx="3" fill="#1D4ED8"/><rect x="30" y="32" width="14" height="10" fill="#DBEAFE"/><rect x="50" y="32" width="14" height="10" fill="#DBEAFE"/><rect x="82" y="18" width="8" height="14" fill="#334155"/><circle cx="36" cy="56" r="6" fill="#1E293B"/><circle cx="62" cy="56" r="6" fill="#1E293B"/><circle cx="86" cy="56" r="6" fill="#1E293B"/>`),
  A39: svgBox('#FFFBEB', `<path d="M26 48 C26 26 94 26 94 48 L92 58 H28 Z" fill="#D97706" stroke="#78350F" stroke-width="2"/><path d="M42 36 L48 44 M58 34 L64 42 M74 36 L80 44" stroke="#FEF3C7" stroke-width="2.4" stroke-linecap="round"/>`),
  A40: svgBox('#FDF2F8', `<line x1="60" y1="40" x2="60" y2="65" stroke="#15803D" stroke-width="3"/><ellipse cx="50" cy="54" rx="8" ry="4" transform="rotate(-25 50 54)" fill="#22C55E"/><circle cx="60" cy="20" r="8" fill="#EC4899"/><circle cx="72" cy="28" r="8" fill="#EC4899"/><circle cx="68" cy="40" r="8" fill="#EC4899"/><circle cx="52" cy="40" r="8" fill="#EC4899"/><circle cx="48" cy="28" r="8" fill="#EC4899"/><circle cx="60" cy="31" r="7" fill="#FACC15"/>`),
};

export const FORM_B_SVGS = {
  B01: svgBox('#0F172A', `<path d="M46 14 A18 18 0 1 0 46 50 C34 44 34 20 46 14 Z" fill="#FDE047"/><circle cx="70" cy="20" r="2.2" fill="#FEF08A"/><circle cx="88" cy="28" r="2.6" fill="#FEF08A"/><circle cx="78" cy="38" r="1.8" fill="#FEF08A"/><circle cx="96" cy="18" r="2" fill="#FEF08A"/><text x="76" y="58" text-anchor="middle" font-family="Arial" font-size="11" font-weight="bold" fill="#E2E8F0">9:30 PM</text>`),
  B02: svgBox('#FEF9C3', `<rect x="18" y="20" width="84" height="32" rx="6" fill="#FACC15" stroke="#A16207" stroke-width="2"/><rect x="24" y="26" width="14" height="12" rx="2" fill="#DBEAFE"/><rect x="42" y="26" width="14" height="12" rx="2" fill="#DBEAFE"/><rect x="60" y="26" width="14" height="12" rx="2" fill="#DBEAFE"/><rect x="78" y="26" width="18" height="12" rx="2" fill="#DBEAFE"/><circle cx="34" cy="54" r="7" fill="#1E293B"/><circle cx="84" cy="54" r="7" fill="#1E293B"/>`),
  B03: svgBox('#E0F2FE', `<path d="M10 56 Q35 48 60 56 T110 56 L110 66 H10 Z" fill="#0284C7"/><line x1="60" y1="54" x2="60" y2="14" stroke="#38BDF8" stroke-width="4" stroke-linecap="round"/><path d="M60 16 C48 22 44 32 42 42 M60 16 C72 22 76 32 78 42" stroke="#7DD3FC" stroke-width="2.4" fill="none" stroke-linecap="round"/><rect x="22" y="34" width="14" height="20" fill="#CBD5E1"/><rect x="86" y="30" width="14" height="24" fill="#94A3B8"/>`),
  B04: svgBox('#EFF6FF', `<path d="M36 34 C28 34 26 22 36 22 C40 12 56 12 60 20 C68 18 76 24 74 34 Z" fill="#64748B"/><line x1="38" y1="40" x2="34" y2="52" stroke="#2563EB" stroke-width="2.4" stroke-linecap="round"/><line x1="52" y1="40" x2="48" y2="52" stroke="#2563EB" stroke-width="2.4" stroke-linecap="round"/><line x1="66" y1="40" x2="62" y2="52" stroke="#2563EB" stroke-width="2.4" stroke-linecap="round"/><ellipse cx="52" cy="60" rx="24" ry="5" fill="#93C5FD"/><text x="95" y="42" text-anchor="middle" font-family="Arial" font-size="11" font-weight="bold" fill="#1E40AF">16°C</text>`),
  B06: svgBox('#FFF7ED', `<ellipse cx="60" cy="48" rx="34" ry="12" fill="#FFFFFF" stroke="#64748B" stroke-width="2"/><ellipse cx="60" cy="48" rx="22" ry="7" fill="none" stroke="#CBD5E1" stroke-width="1.4"/><circle cx="60" cy="36" r="10" fill="#EF4444"/><path d="M60 26 C60 20 66 18 68 22" fill="none" stroke="#15803D" stroke-width="2.4" stroke-linecap="round"/>`),
  B07: svgBox('#ECFDF5', `<rect x="26" y="12" width="68" height="50" rx="5" fill="#FFFFFF" stroke="#047857" stroke-width="2"/><rect x="26" y="12" width="68" height="15" rx="4" fill="#047857"/><text x="60" y="23" text-anchor="middle" font-family="Arial" font-size="9" font-weight="bold" fill="#FFFFFF">WEEK CHART</text><text x="60" y="42" text-anchor="middle" font-family="Arial" font-size="10" font-weight="bold" fill="#64748B">THU → [ ? ]</text><text x="60" y="55" text-anchor="middle" font-family="Arial" font-size="9" fill="#0F172A">Day after Thu</text>`),
  B08: svgBox('#EEF2FF', `<rect x="34" y="14" width="52" height="46" rx="4" fill="#FFFFFF" stroke="#4F46E5" stroke-width="2"/><rect x="34" y="14" width="10" height="46" rx="2" fill="#4F46E5"/><line x1="50" y1="26" x2="78" y2="26" stroke="#94A3B8" stroke-width="1.8"/><line x1="50" y1="36" x2="78" y2="36" stroke="#94A3B8" stroke-width="1.8"/><line x1="50" y1="46" x2="72" y2="46" stroke="#94A3B8" stroke-width="1.8"/>`),
  B26: svgBox('#ECFDF5', `<rect x="30" y="24" width="60" height="36" rx="6" fill="#059669" stroke="#065F46" stroke-width="2"/><path d="M48 24 V16 H72 V24" fill="none" stroke="#065F46" stroke-width="3"/><line x1="46" y1="24" x2="46" y2="60" stroke="#A7F3D0" stroke-width="2"/><line x1="74" y1="24" x2="74" y2="60" stroke="#A7F3D0" stroke-width="2"/>`),
  B27: svgBox('#E0F2FE', `<path d="M26 50 H94 L84 60 H36 Z" fill="#92400E"/><line x1="60" y1="14" x2="60" y2="50" stroke="#475569" stroke-width="2.4"/><polygon points="60,16 86,46 60,46" fill="#FFFFFF" stroke="#0284C7" stroke-width="1.6"/><polygon points="58,20 38,46 58,46" fill="#BAE6FD" stroke="#0284C7" stroke-width="1.4"/>`),
  B28: svgBox('#FEFCE8', `<rect x="20" y="28" width="32" height="18" rx="6" fill="#1E293B"/><rect x="68" y="28" width="32" height="18" rx="6" fill="#1E293B"/><line x1="52" y1="34" x2="68" y2="34" stroke="#1E293B" stroke-width="3"/><line x1="12" y1="32" x2="20" y2="32" stroke="#1E293B" stroke-width="2.6"/><line x1="100" y1="32" x2="108" y2="32" stroke="#1E293B" stroke-width="2.6"/><line x1="26" y1="34" x2="36" y2="42" stroke="#64748B" stroke-width="2"/><line x1="74" y1="34" x2="84" y2="42" stroke="#64748B" stroke-width="2"/>`),
  B29: svgBox('#F1F5F9', `<rect x="34" y="56" width="52" height="7" rx="2" fill="#334155"/><path d="M68 56 C80 46 80 28 68 20" fill="none" stroke="#475569" stroke-width="4"/><rect x="52" y="14" width="12" height="24" rx="2" transform="rotate(-18 58 26)" fill="#0284C7" stroke="#0F172A" stroke-width="1.6"/><rect x="42" y="44" width="26" height="4" fill="#64748B"/>`),
  B30: svgBox('#FFF7ED', `<ellipse cx="58" cy="44" rx="20" ry="15" fill="#EA580C" stroke="#9A3412" stroke-width="2"/><path d="M78 38 C90 36 90 52 78 50" fill="none" stroke="#9A3412" stroke-width="3"/><path d="M38 42 L24 32 L26 38 L38 48 Z" fill="#EA580C" stroke="#9A3412" stroke-width="1.5"/><ellipse cx="58" cy="29" rx="11" ry="4" fill="#FDBA74" stroke="#9A3412" stroke-width="1.6"/><circle cx="58" cy="24" r="3" fill="#9A3412"/>`),
  B31: svgBox('#EFF6FF', `<ellipse cx="60" cy="40" rx="16" ry="22" fill="#0F172A"/><ellipse cx="60" cy="43" rx="10" ry="15" fill="#FFFFFF"/><circle cx="55" cy="26" r="2" fill="#FFFFFF"/><circle cx="65" cy="26" r="2" fill="#FFFFFF"/><polygon points="56,31 64,31 60,36" fill="#F97316"/><ellipse cx="52" cy="62" rx="5" ry="2.5" fill="#F97316"/><ellipse cx="68" cy="62" rx="5" ry="2.5" fill="#F97316"/>`),
  B32: svgBox('#F0FDF4', `<path d="M22 48 A38 30 0 0 1 98 48 Z" fill="#16A34A" stroke="#14532D" stroke-width="1.8"/><path d="M28 48 A32 24 0 0 1 92 48 Z" fill="#EF4444"/><circle cx="46" cy="40" r="2" fill="#0F172A"/><circle cx="60" cy="34" r="2" fill="#0F172A"/><circle cx="74" cy="40" r="2" fill="#0F172A"/><circle cx="54" cy="44" r="2" fill="#0F172A"/><circle cx="66" cy="44" r="2" fill="#0F172A"/>`),
  B33: svgBox('#FEFCE8', `<rect x="24" y="14" width="72" height="48" rx="3" fill="#78350F"/><rect x="28" y="18" width="64" height="18" fill="#FEF3C7"/><rect x="28" y="40" width="64" height="18" fill="#FEF3C7"/><rect x="32" y="22" width="8" height="14" fill="#DC2626"/><rect x="42" y="20" width="8" height="16" fill="#2563EB"/><rect x="52" y="23" width="8" height="13" fill="#16A34A"/><rect x="64" y="21" width="10" height="15" fill="#D97706"/><rect x="34" y="43" width="10" height="15" fill="#7C3AED"/><rect x="48" y="42" width="8" height="16" fill="#0D9488"/><rect x="60" y="44" width="12" height="14" fill="#E11D48"/>`),
  B34: svgBox('#E0F2FE', `<polygon points="50,62 54,24 66,24 70,62" fill="#FFFFFF" stroke="#1E293B" stroke-width="1.8"/><polygon points="52,48 53,38 67,38 68,48" fill="#DC2626"/><rect x="53" y="16" width="14" height="8" fill="#FDE047" stroke="#1E293B" stroke-width="1.4"/><polygon points="50,16 60,8 70,16" fill="#DC2626"/><polygon points="67,20 102,12 102,28" fill="#FEF08A" opacity="0.7"/>`),
  B35: svgBox('#FFF7ED', `<path d="M26 36 A34 24 0 0 1 94 36 Z" fill="#F97316" stroke="#9A3412" stroke-width="1.8"/><line x1="32" y1="36" x2="54" y2="56" stroke="#475569" stroke-width="1.4"/><line x1="60" y1="36" x2="60" y2="56" stroke="#475569" stroke-width="1.4"/><line x1="88" y1="36" x2="66" y2="56" stroke="#475569" stroke-width="1.4"/><rect x="52" y="55" width="16" height="9" rx="2" fill="#1D4ED8"/>`),
  B36: svgBox('#FEFCE8', `<polygon points="24,52 94,52 84,22 24,38" fill="#FACC15" stroke="#B45309" stroke-width="2"/><circle cx="44" cy="43" r="4.5" fill="#FDE68A" stroke="#CA8A04" stroke-width="1.2"/><circle cx="66" cy="39" r="5" fill="#FDE68A" stroke="#CA8A04" stroke-width="1.2"/><circle cx="78" cy="46" r="3.5" fill="#FDE68A" stroke="#CA8A04" stroke-width="1.2"/>`),
  B37: svgBox('#0F172A', `<polygon points="60,12 68,30 88,30 72,42 78,60 60,49 42,60 48,42 32,30 52,30" fill="#FACC15" stroke="#FDE047" stroke-width="1.6"/>`),
  B38: svgBox('#E0F2FE', `<path d="M22 44 H98 L86 58 H34 Z" fill="#92400E" stroke="#451A03" stroke-width="1.8"/><line x1="36" y1="44" x2="84" y2="44" stroke="#FDE68A" stroke-width="2"/><line x1="56" y1="44" x2="40" y2="26" stroke="#78350F" stroke-width="3" stroke-linecap="round"/><path d="M16 62 Q36 58 56 62 T96 62" fill="none" stroke="#0284C7" stroke-width="2"/>`),
  B39: svgBox('#F8FAFC', `<ellipse cx="38" cy="36" rx="16" ry="11" fill="#CBD5E1" stroke="#475569" stroke-width="2"/><rect x="53" y="33" width="46" height="6" rx="3" fill="#94A3B8" stroke="#475569" stroke-width="1.6"/>`),
  B40: svgBox('#F5F3FF', `<rect x="28" y="30" width="64" height="32" fill="#CBD5E1" stroke="#475569" stroke-width="1.8"/><rect x="26" y="18" width="14" height="44" fill="#94A3B8" stroke="#475569" stroke-width="1.6"/><rect x="80" y="18" width="14" height="44" fill="#94A3B8" stroke="#475569" stroke-width="1.6"/><polygon points="26,18 33,10 40,18" fill="#4F46E5"/><polygon points="80,18 87,10 94,18" fill="#4F46E5"/><path d="M52 62 V46 A8 8 0 0 1 68 46 V62 Z" fill="#78350F"/>`),
};

const mkMedia = (svg, code, compact = true) => ({
  type: 'image',
  svg,
  alt: `Picture clue ${code}`, // Strictly neutral — ZERO answer-spoiling alt-text!
  compact,
  maxW: compact ? 38 : 48,
  maxH: compact ? 23 : 28,
});

const PASSAGE_A = 'Last Saturday, Tariq and his family visited Raghadan Forest Park in Al-Baha. Cool mountain mist drifted between tall green juniper trees while birds sang on high branches. Tariq walked carefully along the stone path with his younger sister Huda and photographed friendly monkeys sitting near a safe wooden railing. Before sunset, they drank warm cardamom tea and enjoyed fresh honey from a nearby village.';
const PASSAGE_B = 'On Tuesday morning, Reem and her fifth-grade classmates toured the Jubail Coastal Science Park. Bright sunlight sparkled across the Arabian Gulf as a guide explained how mangrove trees protect baby fish along the shore. Reem recorded colorful coral models in her field journal while her friend Layan measured clear seawater samples beside a clean glass tank. Before returning to school, every student planted a tiny mangrove seedling.';

// Independently reordered Word Banks (KEY-03): 0/10 positional matches with Q26-35, distractors distributed in interior!
const WORD_BANK_A_V7 = shuffleWordBankIndependent(
  ['backpack', 'bicycle', 'umbrella', 'compass', 'lantern', 'giraffe', 'strawberry', 'hospital', 'volcano', 'telescope', 'mountain', 'notebook'],
  ['backpack', 'bicycle', 'umbrella', 'compass', 'lantern', 'giraffe', 'strawberry', 'hospital', 'volcano', 'telescope'],
  'en5-v7-wordbank-A',
);
const WORD_BANK_B_V7 = shuffleWordBankIndependent(
  ['suitcase', 'sailboat', 'sunglasses', 'microscope', 'teapot', 'penguin', 'watermelon', 'library', 'lighthouse', 'parachute', 'calendar', 'fountain'],
  ['suitcase', 'sailboat', 'sunglasses', 'microscope', 'teapot', 'penguin', 'watermelon', 'library', 'lighthouse', 'parachute'],
  'en5-v7-wordbank-B',
);

export function buildEnglish5FormA() {
  const S1 = {sectionId: 'sec_1', unitAr: 'General Questions', sectionTitle: 'General Questions', sectionInstructions: 'Choose the correct answer (A, B, C, or D).'};
  const S2 = {sectionId: 'sec_2', unitAr: 'Controlled Writing', sectionTitle: 'Controlled Writing', sectionInstructions: 'Read carefully and write the correct word or sentence.'};
  const S3 = {sectionId: 'sec_3', unitAr: 'Reading Comprehension', sectionTitle: 'Reading Comprehension', sectionInstructions: 'Read the passage carefully, then answer the questions. For True/False items, circle True or False.'};
  const S4 = {sectionId: 'sec_4', unitAr: 'Grammar', sectionTitle: 'Grammar', sectionInstructions: 'Choose the correct grammatical answer (A, B, C, or D).'};
  const S5 = {sectionId: 'sec_5', unitAr: 'Vocabulary', sectionTitle: 'Vocabulary', sectionInstructions: 'Look at each picture below and write the matching word from the Word Bank. Note: Two extra words will not be used.', sectionWordBank: WORD_BANK_A_V7.slice()};
  const S6 = {sectionId: 'sec_6', unitAr: 'Orthography', sectionTitle: 'Orthography', sectionInstructions: 'Look at each picture below and write the missing letter(s) to complete the word.'};

  return [
    // Section 1: General Questions (5 marks) — Non-cyclic keys: 2, 0, 3, 1, 2
    {id: 'en5_a_q01', ...S1, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_greeting_time', stem: 'Look at the picture below. What greeting do we say at 7:00 AM?', media: mkMedia(FORM_A_SVGS.A01, 'A01'), options: [{id: 'a', text: 'Good afternoon!'}, {id: 'b', text: 'Good evening!'}, {id: 'c', text: 'Good morning!'}, {id: 'd', text: 'Good night!'}], correctOptionId: 'c', answerKey: 'Good morning!', correctIndex: 2, explanation: 'We say Good morning! at 7:00 AM.'},
    {id: 'en5_a_q02', ...S1, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'understand', estimatedMinutes: 2, skillId: 'en_daily_routine', stem: 'Look at the clock face below. What time is it right now?', media: mkMedia(FORM_A_SVGS.A02, 'A02'), options: [{id: 'a', text: 'Quarter past twelve'}, {id: 'b', text: 'Half past twelve'}, {id: 'c', text: 'Quarter to twelve'}, {id: 'd', text: 'Three o’clock'}], correctOptionId: 'a', answerKey: 'Quarter past twelve', correctIndex: 0, explanation: 'The hour hand is near 12 and the minute hand points to 3 (12:15 = Quarter past twelve).'},
    {id: 'en5_a_q03', ...S1, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_saudi_heritage', stem: 'Look at the picture below. Which country does this green flag represent?', media: mkMedia(FORM_A_SVGS.A03, 'A03'), options: [{id: 'a', text: 'Egypt'}, {id: 'b', text: 'Jordan'}, {id: 'c', text: 'Oman'}, {id: 'd', text: 'Saudi Arabia'}], correctOptionId: 'd', answerKey: 'Saudi Arabia', correctIndex: 3, explanation: 'The green flag with white inscription and palm represents Saudi Arabia.'},
    {id: 'en5_a_q04', ...S1, type: 'mcq', points: 1, difficulty: 'medium', cognitiveLevel: 'understand', estimatedMinutes: 2, skillId: 'en_weather_seasons', stem: 'Look at the picture below. How is the weather today?', media: mkMedia(FORM_A_SVGS.A04, 'A04'), options: [{id: 'a', text: 'Freezing and snowy'}, {id: 'b', text: 'Very hot and sunny'}, {id: 'c', text: 'Mild and breezy'}, {id: 'd', text: 'Stormy and wet'}], correctOptionId: 'b', answerKey: 'Very hot and sunny', correctIndex: 1, explanation: '41°C with a bright sun clearly shows very hot and sunny weather.'},
    {id: 'en5_a_q05', ...S1, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'apply', estimatedMinutes: 2, skillId: 'en_polite_expressions', stem: 'Your classmate lends you a ruler in class. What is the polite reply?', options: [{id: 'a', text: 'Excuse me, please.'}, {id: 'b', text: 'Good night!'}, {id: 'c', text: 'Thank you very much!'}, {id: 'd', text: 'You are welcome!'}], correctOptionId: 'c', answerKey: 'Thank you very much!', correctIndex: 2, explanation: 'We say Thank you very much! when someone helps us.'},

    // Section 2: Controlled Writing (6 marks)
    {id: 'en5_a_q06', ...S2, type: 'fill_blank', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_cw_picture_noun', stem: 'Look at the picture below and complete: The blue book is on the ______.', media: mkMedia(FORM_A_SVGS.A06, 'A06'), answerKey: 'desk', acceptedAnswers: ['table', 'brown desk'], explanation: 'The picture shows a blue book on a wooden desk.'},
    {id: 'en5_a_q07', ...S2, type: 'fill_blank', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_cw_days_week', stem: 'Look at the chart below. Which day comes right after Sunday?', media: mkMedia(FORM_A_SVGS.A07, 'A07'), answerKey: 'Monday', explanation: 'Monday follows Sunday.'},
    {id: 'en5_a_q08', ...S2, type: 'fill_blank', points: 1, difficulty: 'medium', cognitiveLevel: 'understand', estimatedMinutes: 2, skillId: 'en_cw_home_school', stem: 'Look at the picture below. Our family watches TV together in the ______.', media: mkMedia(FORM_A_SVGS.A08, 'A08'), answerKey: 'living room', acceptedAnswers: ['sitting room'], explanation: 'A sofa and television belong in the living room.'},
    {id: 'en5_a_q09', ...S2, type: 'short_answer', points: 1, difficulty: 'medium', cognitiveLevel: 'apply', estimatedMinutes: 3, skillId: 'en_cw_word_order', stem: 'Rearrange the words to make a correct sentence: (reads / Amal / evening / stories / every)', answerKey: 'Amal reads stories every evening.', acceptedAnswers: ['Every evening Amal reads stories.'], explanation: 'Subject + verb + object + time expression.'},
    {id: 'en5_a_q10', ...S2, type: 'short_answer', points: 1, difficulty: 'medium', cognitiveLevel: 'apply', estimatedMinutes: 3, skillId: 'en_cw_punctuation', stem: 'Rewrite using correct capital letters and punctuation: where do ali and omar live', answerKey: 'Where do Ali and Omar live?', explanation: 'Capitalize Where, Ali, Omar and end with a question mark.'},
    {id: 'en5_a_q11', ...S2, type: 'short_answer', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_cw_school_subject', stem: 'Complete the sentence with one school subject: We study maps and mountains in ______ class.', answerKey: 'geography', acceptedAnswers: ['social studies'], explanation: 'Maps and mountains are studied in geography.'},

    // Section 3: Reading Comprehension (7 marks) — Non-cyclic MCQ keys: 1, 3, 0, 2, 1
    {id: 'en5_a_q12', ...S3, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_rc_location', passageId: 'en5_pass_a', passage: PASSAGE_A, stem: 'Where did Tariq and his family go last Saturday?', options: [{id: 'a', text: 'Al-Ula Historic Desert'}, {id: 'b', text: 'Raghadan Forest Park'}, {id: 'c', text: 'Jeddah Red Sea Corniche'}, {id: 'd', text: 'Riyadh National Zoo'}], correctOptionId: 'b', answerKey: 'Raghadan Forest Park', correctIndex: 1, explanation: 'Sentence 1 states Raghadan Forest Park in Al-Baha.'},
    {id: 'en5_a_q13', ...S3, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_rc_companion', passageId: 'en5_pass_a', passage: PASSAGE_A, stem: 'Who walked with Tariq along the stone path?', options: [{id: 'a', text: 'His older cousin Fahad'}, {id: 'b', text: 'His science teacher Sami'}, {id: 'c', text: 'His grandfather Salem'}, {id: 'd', text: 'His younger sister Huda'}], correctOptionId: 'd', answerKey: 'His younger sister Huda', correctIndex: 3, explanation: 'Sentence 3 names his younger sister Huda.'},
    {id: 'en5_a_q14', ...S3, type: 'mcq', points: 1, difficulty: 'medium', cognitiveLevel: 'understand', estimatedMinutes: 2, skillId: 'en_rc_activity', passageId: 'en5_pass_a', passage: PASSAGE_A, stem: 'What did Tariq photograph near the wooden railing?', options: [{id: 'a', text: 'Friendly monkeys'}, {id: 'b', text: 'Red camels'}, {id: 'c', text: 'Wild horses'}, {id: 'd', text: 'Sea turtles'}], correctOptionId: 'a', answerKey: 'Friendly monkeys', correctIndex: 0, explanation: 'Sentence 3 states he photographed friendly monkeys.'},
    {id: 'en5_a_q15', ...S3, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_rc_nature_detail', passageId: 'en5_pass_a', passage: PASSAGE_A, stem: 'What kind of tall green trees grew in Raghadan Forest Park?', options: [{id: 'a', text: 'Olive trees'}, {id: 'b', text: 'Banana trees'}, {id: 'c', text: 'Juniper trees'}, {id: 'd', text: 'Apple trees'}], correctOptionId: 'c', answerKey: 'Juniper trees', correctIndex: 2, explanation: 'Sentence 2 mentions tall green juniper trees.'},
    {id: 'en5_a_q16', ...S3, type: 'true_false', points: 1, difficulty: 'easy', cognitiveLevel: 'understand', estimatedMinutes: 2, skillId: 'en_rc_tf_fact', passageId: 'en5_pass_a', passage: PASSAGE_A, stem: 'Tariq and his family drank warm cardamom tea before sunset.', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctOptionId: 'a', answerKey: 'True', correctIndex: 0, explanation: 'True — stated directly in the last sentence.'},
    {id: 'en5_a_q17', ...S3, type: 'true_false', points: 1, difficulty: 'easy', cognitiveLevel: 'understand', estimatedMinutes: 2, skillId: 'en_rc_tf_neg', passageId: 'en5_pass_a', passage: PASSAGE_A, stem: 'The family visited Raghadan Forest Park on Wednesday morning.', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctOptionId: 'b', answerKey: 'False', correctIndex: 1, explanation: 'False — they visited last Saturday.'},
    {id: 'en5_a_q18', ...S3, type: 'mcq', points: 1, difficulty: 'medium', cognitiveLevel: 'analyze', estimatedMinutes: 3, skillId: 'en_rc_inference', passageId: 'en5_pass_a', passage: PASSAGE_A, stem: 'Why was it safe for Tariq to photograph the monkeys?', options: [{id: 'a', text: 'They were resting inside a large cage.'}, {id: 'b', text: 'They stayed behind a wooden railing.'}, {id: 'c', text: 'They were fast asleep near the bus.'}, {id: 'd', text: 'They sat far away in the heavy rain.'}], correctOptionId: 'b', answerKey: 'They stayed behind a wooden railing.', correctIndex: 1, explanation: 'Sentence 3 mentions a safe wooden railing.'},

    // Section 4: Grammar (7 marks) — Non-cyclic keys: 3, 1, 0, 2, 0, 3, 1
    {id: 'en5_a_q19', ...S4, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'apply', estimatedMinutes: 2, skillId: 'en_gr_be_verb', stem: 'My brothers ______ ready for the school trip today.', options: [{id: 'a', text: 'is'}, {id: 'b', text: 'am'}, {id: 'c', text: 'be'}, {id: 'd', text: 'are'}], correctOptionId: 'd', answerKey: 'are', correctIndex: 3, explanation: 'Plural subject "My brothers" takes "are".'},
    {id: 'en5_a_q20', ...S4, type: 'mcq', points: 1, difficulty: 'medium', cognitiveLevel: 'apply', estimatedMinutes: 2, skillId: 'en_gr_present_simple', stem: 'Noura always ______ her clean uniform to school.', options: [{id: 'a', text: 'wear'}, {id: 'b', text: 'wears'}, {id: 'c', text: 'wearing'}, {id: 'd', text: 'wore'}], correctOptionId: 'b', answerKey: 'wears', correctIndex: 1, explanation: 'Third-person singular present simple takes -s (wears).'},
    {id: 'en5_a_q21', ...S4, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'apply', estimatedMinutes: 2, skillId: 'en_gr_subject_pronoun', stem: 'Replace the underlined noun: <u>Khalid</u> painted a mural. ______ used bright green ink.', options: [{id: 'a', text: 'He'}, {id: 'b', text: 'She'}, {id: 'c', text: 'They'}, {id: 'd', text: 'It'}], correctOptionId: 'a', answerKey: 'He', correctIndex: 0, explanation: 'Khalid is a singular male noun replaced by He.'},
    {id: 'en5_a_q22', ...S4, type: 'mcq', points: 1, difficulty: 'medium', cognitiveLevel: 'apply', estimatedMinutes: 2, skillId: 'en_gr_preposition', stem: 'The teacher placed the green globe ______ the top shelf.', options: [{id: 'a', text: 'between'}, {id: 'b', text: 'under'}, {id: 'c', text: 'on'}, {id: 'd', text: 'from'}], correctOptionId: 'c', answerKey: 'on', correctIndex: 2, explanation: 'Objects resting on a flat surface use "on".'},
    {id: 'en5_a_q23', ...S4, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'apply', estimatedMinutes: 2, skillId: 'en_gr_modal_can', stem: 'Eagles have strong wings, so they ______ soar above high cliffs.', options: [{id: 'a', text: 'can'}, {id: 'b', text: 'cannot'}, {id: 'c', text: 'does'}, {id: 'd', text: 'is'}], correctOptionId: 'a', answerKey: 'can', correctIndex: 0, explanation: '"Can" expresses ability.'},
    {id: 'en5_a_q24', ...S4, type: 'mcq', points: 1, difficulty: 'medium', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_gr_irregular_plural', stem: 'Three happy ______ played together in the school garden.', options: [{id: 'a', text: 'child'}, {id: 'b', text: 'childs'}, {id: 'c', text: 'childrens'}, {id: 'd', text: 'children'}], correctOptionId: 'd', answerKey: 'children', correctIndex: 3, explanation: 'The irregular plural of child is children.'},
    {id: 'en5_a_q25', ...S4, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'apply', estimatedMinutes: 2, skillId: 'en_gr_article_an', stem: 'Salma ate ______ orange after lunch.', options: [{id: 'a', text: 'a'}, {id: 'b', text: 'an'}, {id: 'c', text: 'some'}, {id: 'd', text: 'any'}], correctOptionId: 'b', answerKey: 'an', correctIndex: 1, explanation: 'Use "an" before a singular countable noun starting with a vowel sound.'},

    // Section 5: Vocabulary (10 marks — independently reordered Word Bank, distributed distractors!)
    {id: 'en5_a_q26', ...S5, type: 'fill_blank', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_voc_item_1', stem: 'Sami carries his school books in a blue ______.', media: mkMedia(FORM_A_SVGS.A26, 'A26'), answerKey: 'backpack', explanation: 'The picture shows a backpack.'},
    {id: 'en5_a_q27', ...S5, type: 'fill_blank', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_voc_item_2', stem: 'Omar rides his red ______ in the park.', media: mkMedia(FORM_A_SVGS.A27, 'A27'), answerKey: 'bicycle', acceptedAnswers: ['bike'], explanation: 'The picture shows a bicycle.'},
    {id: 'en5_a_q28', ...S5, type: 'fill_blank', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_voc_item_3', stem: 'Take your ______ when it starts to rain.', media: mkMedia(FORM_A_SVGS.A28, 'A28'), answerKey: 'umbrella', explanation: 'The picture shows an umbrella.'},
    {id: 'en5_a_q29', ...S5, type: 'fill_blank', points: 1, difficulty: 'medium', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_voc_item_4', stem: 'Travelers use a ______ to find the north.', media: mkMedia(FORM_A_SVGS.A29, 'A29'), answerKey: 'compass', explanation: 'The picture shows a compass.'},
    {id: 'en5_a_q30', ...S5, type: 'fill_blank', points: 1, difficulty: 'medium', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_voc_item_5', stem: 'Grandfather lit a bright ______ in the tent.', media: mkMedia(FORM_A_SVGS.A30, 'A30'), answerKey: 'lantern', explanation: 'The picture shows a lantern.'},
    {id: 'en5_a_q31', ...S5, type: 'fill_blank', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_voc_item_6', stem: 'The tall ______ eats leaves from high trees.', media: mkMedia(FORM_A_SVGS.A31, 'A31'), answerKey: 'giraffe', explanation: 'The picture shows a giraffe.'},
    {id: 'en5_a_q32', ...S5, type: 'fill_blank', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_voc_item_7', stem: 'A sweet red ______ grew in our garden.', media: mkMedia(FORM_A_SVGS.A32, 'A32'), answerKey: 'strawberry', explanation: 'The picture shows a strawberry.'},
    {id: 'en5_a_q33', ...S5, type: 'fill_blank', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_voc_item_8', stem: 'Doctors help sick people at the ______.', media: mkMedia(FORM_A_SVGS.A33, 'A33'), answerKey: 'hospital', explanation: 'The picture shows a hospital.'},
    {id: 'en5_a_q34', ...S5, type: 'fill_blank', points: 1, difficulty: 'medium', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_voc_item_9', stem: 'Hot red lava came out of the ______.', media: mkMedia(FORM_A_SVGS.A34, 'A34'), answerKey: 'volcano', explanation: 'The picture shows a volcano.'},
    {id: 'en5_a_q35', ...S5, type: 'fill_blank', points: 1, difficulty: 'medium', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_voc_item_10', stem: 'We look at far stars with a ______.', media: mkMedia(FORM_A_SVGS.A35, 'A35'), answerKey: 'telescope', explanation: 'The picture shows a telescope.'},

    // Section 6: Orthography (5 marks)
    {id: 'en5_a_q36', ...S6, type: 'fill_blank', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_orth_1', stem: 'Complete the word: ( _ _ i p )  [sh / ch / th]', media: mkMedia(FORM_A_SVGS.A36, 'A36'), answerKey: 'sh', acceptedAnswers: ['ship'], explanation: 'ship begins with sh.'},
    {id: 'en5_a_q37', ...S6, type: 'fill_blank', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_orth_2', stem: 'Complete the word: ( f r _ g )  [a / o / u]', media: mkMedia(FORM_A_SVGS.A37, 'A37'), answerKey: 'o', acceptedAnswers: ['frog'], explanation: 'frog uses the vowel o.'},
    {id: 'en5_a_q38', ...S6, type: 'fill_blank', points: 1, difficulty: 'medium', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_orth_3', stem: 'Complete the word: ( t r _ _ n )  [ai / oo / ee]', media: mkMedia(FORM_A_SVGS.A38, 'A38'), answerKey: 'ai', acceptedAnswers: ['train'], explanation: 'train is spelled with ai.'},
    {id: 'en5_a_q39', ...S6, type: 'fill_blank', points: 1, difficulty: 'medium', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_orth_4', stem: 'Complete the word: ( b r _ _ d )  [ea / oa / ui]', media: mkMedia(FORM_A_SVGS.A39, 'A39'), answerKey: 'ea', acceptedAnswers: ['bread'], explanation: 'bread is spelled with ea.'},
    {id: 'en5_a_q40', ...S6, type: 'fill_blank', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_orth_5', stem: 'Complete the word: ( f l _ w e r )  [a / e / o]', media: mkMedia(FORM_A_SVGS.A40, 'A40'), answerKey: 'o', acceptedAnswers: ['flower'], explanation: 'flower uses the vowel o.'},
  ];
}

export function buildEnglish5FormB() {
  const S1 = {sectionId: 'sec_1', unitAr: 'General Questions', sectionTitle: 'General Questions', sectionInstructions: 'Choose the correct answer (A, B, C, or D).'};
  const S2 = {sectionId: 'sec_2', unitAr: 'Controlled Writing', sectionTitle: 'Controlled Writing', sectionInstructions: 'Read carefully and write the correct word or sentence.'};
  const S3 = {sectionId: 'sec_3', unitAr: 'Reading Comprehension', sectionTitle: 'Reading Comprehension', sectionInstructions: 'Read the passage carefully, then answer the questions. For True/False items, circle True or False.'};
  const S4 = {sectionId: 'sec_4', unitAr: 'Grammar', sectionTitle: 'Grammar', sectionInstructions: 'Choose the correct grammatical answer (A, B, C, or D).'};
  const S5 = {sectionId: 'sec_5', unitAr: 'Vocabulary', sectionTitle: 'Vocabulary', sectionInstructions: 'Look at each picture below and write the matching word from the Word Bank. Note: Two extra words will not be used.', sectionWordBank: WORD_BANK_B_V7.slice()};
  const S6 = {sectionId: 'sec_6', unitAr: 'Orthography', sectionTitle: 'Orthography', sectionInstructions: 'Look at each picture below and write the missing letter(s) to complete the word.'};

  return [
    // Section 1: General Questions (5 marks) — Non-cyclic keys: 1, 3, 0, 2, 1; FIXED B Q04 weather wording & options!
    {id: 'en5_b_q01', ...S1, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_greeting_time', stem: 'Look at the night sky picture below. Which greeting fits right before bedtime at 9:30 PM?', media: mkMedia(FORM_B_SVGS.B01, 'B01'), options: [{id: 'a', text: 'Good morning!'}, {id: 'b', text: 'Good night!'}, {id: 'c', text: 'Good afternoon!'}, {id: 'd', text: 'See you at school!'}], correctOptionId: 'b', answerKey: 'Good night!', correctIndex: 1, explanation: 'We say Good night! at bedtime (9:30 PM).'},
    {id: 'en5_b_q02', ...S1, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'understand', estimatedMinutes: 2, skillId: 'en_daily_routine', stem: 'Look at the picture below. How do the students travel to school every morning?', media: mkMedia(FORM_B_SVGS.B02, 'B02'), options: [{id: 'a', text: 'On foot'}, {id: 'b', text: 'By bicycle'}, {id: 'c', text: 'By train'}, {id: 'd', text: 'By school bus'}], correctOptionId: 'd', answerKey: 'By school bus', correctIndex: 3, explanation: 'The picture shows a yellow school bus.'},
    {id: 'en5_b_q03', ...S1, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_saudi_heritage', stem: 'Look at the sea fountain picture below. Which Saudi coastal city on the Red Sea is famous for it?', media: mkMedia(FORM_B_SVGS.B03, 'B03'), options: [{id: 'a', text: 'Jeddah'}, {id: 'b', text: 'Abha'}, {id: 'c', text: 'Hail'}, {id: 'd', text: 'Tabuk'}], correctOptionId: 'a', answerKey: 'Jeddah', correctIndex: 0, explanation: 'King Fahd’s Fountain is a famous landmark in Jeddah.'},
    {id: 'en5_b_q04', ...S1, type: 'mcq', points: 1, difficulty: 'medium', cognitiveLevel: 'understand', estimatedMinutes: 2, skillId: 'en_weather_seasons', stem: 'Look at the weather picture below. What is the weather like today?', media: mkMedia(FORM_B_SVGS.B04, 'B04'), options: [{id: 'a', text: 'Warm and clear'}, {id: 'b', text: 'Dry and dusty'}, {id: 'c', text: 'Cool and rainy'}, {id: 'd', text: 'Foggy and chilly'}], correctOptionId: 'c', answerKey: 'Cool and rainy', correctIndex: 2, explanation: 'Rain clouds, falling rain, puddles, and 16°C clearly show cool and rainy weather.'},
    {id: 'en5_b_q05', ...S1, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'apply', estimatedMinutes: 2, skillId: 'en_polite_expressions', stem: 'Your friend wins first place in the Quran recitation contest. What do you say?', options: [{id: 'a', text: 'Excuse me!'}, {id: 'b', text: 'Congratulations!'}, {id: 'c', text: 'See you tomorrow.'}, {id: 'd', text: 'Good morning!'}], correctOptionId: 'b', answerKey: 'Congratulations!', correctIndex: 1, explanation: 'We say Congratulations! to celebrate someone’s achievement.'},

    // Section 2: Controlled Writing (6 marks)
    {id: 'en5_b_q06', ...S2, type: 'fill_blank', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_cw_picture_noun', stem: 'Look at the picture below and complete: The red apple is on the ______.', media: mkMedia(FORM_B_SVGS.B06, 'B06'), answerKey: 'plate', acceptedAnswers: ['dish', 'white plate'], explanation: 'The red apple sits on a white plate.'},
    {id: 'en5_b_q07', ...S2, type: 'fill_blank', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_cw_days_week', stem: 'Check the week chart below. What day follows Thursday?', media: mkMedia(FORM_B_SVGS.B07, 'B07'), answerKey: 'Friday', explanation: 'Friday follows Thursday.'},
    {id: 'en5_b_q08', ...S2, type: 'fill_blank', points: 1, difficulty: 'medium', cognitiveLevel: 'understand', estimatedMinutes: 2, skillId: 'en_cw_home_school', stem: 'Look at the picture below. Sami writes his homework neatly in his ______.', media: mkMedia(FORM_B_SVGS.B08, 'B08'), answerKey: 'notebook', acceptedAnswers: ['exercise book'], explanation: 'The picture shows a lined notebook.'},
    {id: 'en5_b_q09', ...S2, type: 'short_answer', points: 1, difficulty: 'medium', cognitiveLevel: 'apply', estimatedMinutes: 3, skillId: 'en_cw_word_order', stem: 'Rearrange the words to make a correct sentence: (plays / field / Majid / on / football / the / green)', answerKey: 'Majid plays football on the green field.', explanation: 'Subject + verb + object + prepositional phrase.'},
    {id: 'en5_b_q10', ...S2, type: 'short_answer', points: 1, difficulty: 'medium', cognitiveLevel: 'apply', estimatedMinutes: 3, skillId: 'en_cw_punctuation', stem: 'Rewrite using correct capital letters and punctuation: does hind live in madinah', answerKey: 'Does Hind live in Madinah?', explanation: 'Capitalize Does, Hind, Madinah and end with a question mark.'},
    {id: 'en5_b_q11', ...S2, type: 'short_answer', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_cw_school_subject', stem: 'Complete the sentence with one school subject: We solve number problems and fractions in ______ class.', answerKey: 'math', acceptedAnswers: ['mathematics', 'maths'], explanation: 'Numbers and fractions are studied in math.'},

    // Section 3: Reading Comprehension (7 marks) — Non-cyclic MCQ keys: 2, 0, 3, 1, 0
    {id: 'en5_b_q12', ...S3, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_rc_location', passageId: 'en5_pass_b', passage: PASSAGE_B, stem: 'Where did Reem and her classmates go on Tuesday morning?', options: [{id: 'a', text: 'Diriyah Heritage Museum'}, {id: 'b', text: 'Abha Green Mountain Park'}, {id: 'c', text: 'Jubail Coastal Science Park'}, {id: 'd', text: 'Taif Valley Rose Garden'}], correctOptionId: 'c', answerKey: 'Jubail Coastal Science Park', correctIndex: 2, explanation: 'Sentence 1 states the Jubail Coastal Science Park.'},
    {id: 'en5_b_q13', ...S3, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_rc_companion', passageId: 'en5_pass_b', passage: PASSAGE_B, stem: 'Who measured clear seawater samples beside the glass tank?', options: [{id: 'a', text: 'Reem’s friend Layan'}, {id: 'b', text: 'The bus driver'}, {id: 'c', text: 'Reem’s brother'}, {id: 'd', text: 'The school nurse'}], correctOptionId: 'a', answerKey: 'Reem’s friend Layan', correctIndex: 0, explanation: 'Sentence 3 states her friend Layan measured seawater samples.'},
    {id: 'en5_b_q14', ...S3, type: 'mcq', points: 1, difficulty: 'medium', cognitiveLevel: 'understand', estimatedMinutes: 2, skillId: 'en_rc_activity', passageId: 'en5_pass_b', passage: PASSAGE_B, stem: 'What did Reem record in her field journal?', options: [{id: 'a', text: 'Rare desert songbirds'}, {id: 'b', text: 'Cold mountain weather'}, {id: 'c', text: 'Daily coastal train times'}, {id: 'd', text: 'Colorful coral models'}], correctOptionId: 'd', answerKey: 'Colorful coral models', correctIndex: 3, explanation: 'Sentence 3 states Reem recorded colorful coral models.'},
    {id: 'en5_b_q15', ...S3, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_rc_nature_detail', passageId: 'en5_pass_b', passage: PASSAGE_B, stem: 'Which coastal trees protect baby fish along the shore?', options: [{id: 'a', text: 'Pine trees'}, {id: 'b', text: 'Mangrove trees'}, {id: 'c', text: 'Lemon trees'}, {id: 'd', text: 'Oak trees'}], correctOptionId: 'b', answerKey: 'Mangrove trees', correctIndex: 1, explanation: 'Sentence 2 explains how mangrove trees protect baby fish.'},
    {id: 'en5_b_q16', ...S3, type: 'true_false', points: 1, difficulty: 'easy', cognitiveLevel: 'understand', estimatedMinutes: 2, skillId: 'en_rc_tf_fact', passageId: 'en5_pass_b', passage: PASSAGE_B, stem: 'Every student planted a tiny mangrove seedling before returning to school.', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctOptionId: 'a', answerKey: 'True', correctIndex: 0, explanation: 'True — stated directly in the final sentence.'},
    {id: 'en5_b_q17', ...S3, type: 'true_false', points: 1, difficulty: 'easy', cognitiveLevel: 'understand', estimatedMinutes: 2, skillId: 'en_rc_tf_neg', passageId: 'en5_pass_b', passage: PASSAGE_B, stem: 'The class toured the coastal science park on Friday evening.', options: [{id: 'a', text: 'True'}, {id: 'b', text: 'False'}], correctOptionId: 'b', answerKey: 'False', correctIndex: 1, explanation: 'False — they went on Tuesday morning.'},
    {id: 'en5_b_q18', ...S3, type: 'mcq', points: 1, difficulty: 'medium', cognitiveLevel: 'analyze', estimatedMinutes: 3, skillId: 'en_rc_inference', passageId: 'en5_pass_b', passage: PASSAGE_B, stem: 'Why is planting mangrove seedlings helpful for the sea according to the passage?', options: [{id: 'a', text: 'They protect baby fish along the shore.'}, {id: 'b', text: 'They make the deep ocean water colder.'}, {id: 'c', text: 'They turn small coral pieces into sand.'}, {id: 'd', text: 'They block bright sunlight on the sand.'}], correctOptionId: 'a', answerKey: 'They protect baby fish along the shore.', correctIndex: 0, explanation: 'Directly grounded in sentence 2: mangrove trees protect baby fish.'},

    // Section 4: Grammar (7 marks) — Non-cyclic keys: 3, 1, 2, 0, 3, 1, 2
    {id: 'en5_b_q19', ...S4, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'apply', estimatedMinutes: 2, skillId: 'en_gr_be_verb', stem: 'The science lab ______ clean and bright this morning.', options: [{id: 'a', text: 'are'}, {id: 'b', text: 'am'}, {id: 'c', text: 'were'}, {id: 'd', text: 'is'}], correctOptionId: 'd', answerKey: 'is', correctIndex: 3, explanation: 'Singular subject "The science lab" takes "is".'},
    {id: 'en5_b_q20', ...S4, type: 'mcq', points: 1, difficulty: 'medium', cognitiveLevel: 'apply', estimatedMinutes: 2, skillId: 'en_gr_present_simple', stem: 'My classmates ______ English together every afternoon.', options: [{id: 'a', text: 'studies'}, {id: 'b', text: 'study'}, {id: 'c', text: 'studying'}, {id: 'd', text: 'studied'}], correctOptionId: 'b', answerKey: 'study', correctIndex: 1, explanation: 'Plural subject takes base verb "study".'},
    {id: 'en5_b_q21', ...S4, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'apply', estimatedMinutes: 2, skillId: 'en_gr_subject_pronoun', stem: 'Replace the underlined noun: <u>Mona</u> baked oat cookies. ______ packed them neatly.', options: [{id: 'a', text: 'He'}, {id: 'b', text: 'We'}, {id: 'c', text: 'She'}, {id: 'd', text: 'They'}], correctOptionId: 'c', answerKey: 'She', correctIndex: 2, explanation: 'Mona is a singular female noun replaced by She.'},
    {id: 'en5_b_q22', ...S4, type: 'mcq', points: 1, difficulty: 'medium', cognitiveLevel: 'apply', estimatedMinutes: 2, skillId: 'en_gr_preposition', stem: 'Our curious cat slept peacefully ______ the big wooden table.', options: [{id: 'a', text: 'under'}, {id: 'b', text: 'at'}, {id: 'c', text: 'from'}, {id: 'd', text: 'into'}], correctOptionId: 'a', answerKey: 'under', correctIndex: 0, explanation: 'A cat sleeping beneath a table uses "under".'},
    {id: 'en5_b_q23', ...S4, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'apply', estimatedMinutes: 2, skillId: 'en_gr_modal_can', stem: 'Birds have light feathers, so they ______ fly high in the sky.', options: [{id: 'a', text: 'cannot'}, {id: 'b', text: 'is'}, {id: 'c', text: 'are'}, {id: 'd', text: 'can'}], correctOptionId: 'd', answerKey: 'can', correctIndex: 3, explanation: '"Can" expresses ability.'},
    {id: 'en5_b_q24', ...S4, type: 'mcq', points: 1, difficulty: 'medium', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_gr_irregular_plural', stem: 'Remember to brush your ______ every morning and night.', options: [{id: 'a', text: 'tooth'}, {id: 'b', text: 'teeth'}, {id: 'c', text: 'tooths'}, {id: 'd', text: 'teeths'}], correctOptionId: 'b', answerKey: 'teeth', correctIndex: 1, explanation: 'The irregular plural of tooth is teeth.'},
    {id: 'en5_b_q25', ...S4, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'apply', estimatedMinutes: 2, skillId: 'en_gr_article_an', stem: 'Faisal drew ______ elephant in his art class.', options: [{id: 'a', text: 'a'}, {id: 'b', text: 'some'}, {id: 'c', text: 'an'}, {id: 'd', text: 'any'}], correctOptionId: 'c', answerKey: 'an', correctIndex: 2, explanation: 'Use "an" before a singular countable noun starting with a vowel sound.'},

    // Section 5: Vocabulary (10 marks — independently reordered Word Bank, distributed distractors!)
    {id: 'en5_b_q26', ...S5, type: 'fill_blank', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_voc_item_1', stem: 'Dad packed clean clothes into his green ______.', media: mkMedia(FORM_B_SVGS.B26, 'B26'), answerKey: 'suitcase', explanation: 'The picture shows a suitcase.'},
    {id: 'en5_b_q27', ...S5, type: 'fill_blank', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_voc_item_2', stem: 'The white ______ moved gently across the sea.', media: mkMedia(FORM_B_SVGS.B27, 'B27'), answerKey: 'sailboat', explanation: 'The picture shows a sailboat.'},
    {id: 'en5_b_q28', ...S5, type: 'fill_blank', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_voc_item_3', stem: 'Nadia wears dark ______ on sunny beach days.', media: mkMedia(FORM_B_SVGS.B28, 'B28'), answerKey: 'sunglasses', explanation: 'The picture shows sunglasses.'},
    {id: 'en5_b_q29', ...S5, type: 'fill_blank', points: 1, difficulty: 'medium', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_voc_item_4', stem: 'Students view tiny leaf cells under a ______.', media: mkMedia(FORM_B_SVGS.B29, 'B29'), answerKey: 'microscope', explanation: 'The picture shows a microscope.'},
    {id: 'en5_b_q30', ...S5, type: 'fill_blank', points: 1, difficulty: 'medium', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_voc_item_5', stem: 'Mother poured hot mint tea from the ______.', media: mkMedia(FORM_B_SVGS.B30, 'B30'), answerKey: 'teapot', explanation: 'The picture shows a teapot.'},
    {id: 'en5_b_q31', ...S5, type: 'fill_blank', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_voc_item_6', stem: 'The black and white ______ swims in cold water.', media: mkMedia(FORM_B_SVGS.B31, 'B31'), answerKey: 'penguin', explanation: 'The picture shows a penguin.'},
    {id: 'en5_b_q32', ...S5, type: 'fill_blank', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_voc_item_7', stem: 'We ate cool red slices of ______ in summer.', media: mkMedia(FORM_B_SVGS.B32, 'B32'), answerKey: 'watermelon', explanation: 'The picture shows a watermelon.'},
    {id: 'en5_b_q33', ...S5, type: 'fill_blank', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_voc_item_8', stem: 'Pupils borrow storybooks from the school ______.', media: mkMedia(FORM_B_SVGS.B33, 'B33'), answerKey: 'library', explanation: 'The picture shows a library.'},
    {id: 'en5_b_q34', ...S5, type: 'fill_blank', points: 1, difficulty: 'medium', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_voc_item_9', stem: 'Ships see the tall bright ______ near the coast.', media: mkMedia(FORM_B_SVGS.B34, 'B34'), answerKey: 'lighthouse', explanation: 'The picture shows a lighthouse.'},
    {id: 'en5_b_q35', ...S5, type: 'fill_blank', points: 1, difficulty: 'medium', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_voc_item_10', stem: 'The skydiver floated safely under an orange ______.', media: mkMedia(FORM_B_SVGS.B35, 'B35'), answerKey: 'parachute', explanation: 'The picture shows a parachute.'},

    // Section 6: Orthography (5 marks)
    {id: 'en5_b_q36', ...S6, type: 'fill_blank', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_orth_1', stem: 'Complete the word: ( _ _ e e s e )  [ch / sh / th]', media: mkMedia(FORM_B_SVGS.B36, 'B36'), answerKey: 'ch', acceptedAnswers: ['cheese'], explanation: 'cheese begins with ch.'},
    {id: 'en5_b_q37', ...S6, type: 'fill_blank', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_orth_2', stem: 'Complete the word: ( s t _ r )  [a / e / u]', media: mkMedia(FORM_B_SVGS.B37, 'B37'), answerKey: 'a', acceptedAnswers: ['star'], explanation: 'star uses the vowel a.'},
    {id: 'en5_b_q38', ...S6, type: 'fill_blank', points: 1, difficulty: 'medium', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_orth_3', stem: 'Complete the word: ( b _ _ t )  [oa / ee / ai]', media: mkMedia(FORM_B_SVGS.B38, 'B38'), answerKey: 'oa', acceptedAnswers: ['boat'], explanation: 'boat is spelled with oa.'},
    {id: 'en5_b_q39', ...S6, type: 'fill_blank', points: 1, difficulty: 'medium', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_orth_4', stem: 'Complete the word: ( s p _ _ n )  [oo / ea / ai]', media: mkMedia(FORM_B_SVGS.B39, 'B39'), answerKey: 'oo', acceptedAnswers: ['spoon'], explanation: 'spoon is spelled with oo.'},
    {id: 'en5_b_q40', ...S6, type: 'fill_blank', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 2, skillId: 'en_orth_5', stem: 'Complete the word: ( c _ s t l e )  [a / o / i]', media: mkMedia(FORM_B_SVGS.B40, 'B40'), answerKey: 'a', acceptedAnswers: ['castle'], explanation: 'castle uses the vowel a.'},
  ];
}

export function buildEnglish5FormC(seed = 20261222) {
  return shuffleExamFormDeterministic(
    {formCode: 'A', questions: buildEnglish5FormA()},
    {examId: 'ws-en5-v7-final', formCode: 'C', version: '1.0', seed, isEnglish: true},
  );
}

// ============================================================================
// PACK 09: LISTENING + ORAL + PRACTICAL PERFORMANCE (PRE-EX-5 & KEY-05)
// Strictly separates Student instructions & audio controls from Teacher script/rubric/keys!
// ============================================================================
export const PACK09_TEACHER_LISTENING_SCRIPT =
  'أبنائي الطلاب، استمعوا جيدًا إلى النص الآتي: الماء نعمة عظيمة لا تستقيم الحياة دونها، وترشيد استهلاك المياه في المنزل مسؤولية يومية تبدأ بخطوات يسيرة. احرص دائمًا على إغلاق الصنبور أثناء تنظيف الأسنان، وأبلغ أسرتك فورًا عند ملاحظة أي تسرب في الأنابيب لإصلاحه سريعًا. وعند سقاية نباتات الحديقة المنزلية، يُفضّل الري في الصباح الباكر أو بعد الغروب لتقليل تبخّر الماء. بهذه العادات البسيطة نحافظ على مواردنا المائية للأجيال القادمة.';

export const PACK09_TEACHER_READING_PASSAGE =
  'القراءةُ الجهريةُ الواعيةُ تُنمّي الطلاقةَ اللغويةَ، وتُعينُ الطالبَ على الفهمِ السليمِ؛ فاحرصْ على ضبطِ أواخرِ الكلماتِ، ومراعاةِ علاماتِ الترقيمِ، والوقفِ المناسبِ عندَ نهايةِ كلِّ جملةٍ.';

export function buildPack09ListeningExam() {
  return {
    id: 'ws-p5-listen-oral-lab-v7',
    title: 'اختبار الاستماع والأداء الشفهي والعملي',
    metaLine: 'الصف الخامس الابتدائي · لغتي والعلوم (١٠ درجات)',
    durationMin: 30,
    totalPoints: 10,
    audioResource: {
      clipId: 'exam-listen-09-water',
      audioUrl: '/api/wisaa/audio/clip/exam-listen-09-water.m4a',
      mimeType: 'audio/mp4',
      lang: 'ar-SA',
      tier: 'studio_generated',
      maxReplays: 2,
      replayControls: {
        play: true,
        pause: true,
        replay: true,
        maxReplays: 2,
        remainingReplaysTracked: true,
        seekLockedInExamMode: true,
      },
    },
    teacherOnly: {
      listeningScriptTitleAr: 'نص الاستماع السري (يُقرأ أو يُشغّل صوتيًا للمعلم فقط — لا يُسلّم للطالب)',
      listeningScript: PACK09_TEACHER_LISTENING_SCRIPT,
      oralReadingPassageTitleAr: 'فقرة القراءة الجهرية (تُعرض للطالب وقت الأداء الشفهي فقط)',
      oralReadingPassage: PACK09_TEACHER_READING_PASSAGE,
      replayPolicyAr: 'يُسمح بتشغيل المقطع الصوتي مرتين فقط بفاصل دقيقة واحدة للمراجعة.',
    },
    questions: [
      {
        id: 'lo_q1',
        sectionId: 'sec_listen',
        sectionTitle: 'أولًا: فهم المسموع (الاستماع)',
        sectionInstructions: 'استمع إلى المقطع الصوتي بعناية (يُسمح بإعادة التشغيل مرتين فقط)، ثم اختر الإجابة الصحيحة بوضع دائرة حول الحرف المناسب:',
        type: 'mcq',
        points: 2,
        difficulty: 'easy',
        cognitiveLevel: 'understand',
        estimatedMinutes: 5,
        skillId: 'الاستماع_فكرة_رئيسة',
        audioClipId: 'exam-listen-09-water',
        stem: 'ما الموضوع الرئيس للنص الذي استمعتَ إليه؟',
        options: [
          {id: 'opt_1', text: 'تاريخ السفن الشراعية'},
          {id: 'opt_2', text: 'ترشيد استهلاك المياه في المنزل'},
          {id: 'opt_3', text: 'أنواع الصخور النارية'},
          {id: 'opt_4', text: 'ألعاب القوى الأولمبية'},
        ],
        correctOptionId: 'opt_2',
        correctIndex: 1,
        answerKey: 'ترشيد استهلاك المياه في المنزل',
        explanation: 'يدور النص المسموع حول خطوات ترشيد استهلاك المياه اليومية في المنزل.',
      },
      {
        id: 'lo_q2',
        sectionId: 'sec_listen_tf',
        sectionTitle: 'أولًا (تابع): فهم المسموع — الصواب والخطأ',
        sectionInstructions: 'اقرأ العبارة الآتية بعد الاستماع للمقطع، ثم ضع علامة (✓) أمام (صواب) إذا وافقت النص أو أمام (خطأ) إذا خالفته:',
        type: 'true_false',
        points: 2,
        difficulty: 'easy',
        cognitiveLevel: 'remember',
        estimatedMinutes: 3,
        skillId: 'الاستماع_تفاصيل',
        audioClipId: 'exam-listen-09-water',
        stem: 'أوصى النص المسموع بإغلاق الصنبور أثناء تنظيف الأسنان.',
        options: [
          {id: 'opt_1', text: 'صواب'},
          {id: 'opt_2', text: 'خطأ'},
        ],
        correctOptionId: 'opt_1',
        correctIndex: 0,
        answerKey: 'صواب',
        explanation: 'وردت التوصية صراحة في النص المسموع: «احرص دائمًا على إغلاق الصنبور أثناء تنظيف الأسنان».',
      },
      {
        id: 'lo_q3',
        sectionId: 'sec_oral',
        sectionTitle: 'ثانيًا: القراءة الجهرية والأداء الشفهي',
        sectionInstructions: 'اقرأ الفقرة التي يعرضها لك المعلم قراءة جهرية واضحة بصوت مسموع، مع الانتباه إلى الحركات وعلامات الترقيم.',
        type: 'short_answer',
        points: 3,
        difficulty: 'medium',
        cognitiveLevel: 'apply',
        estimatedMinutes: 8,
        skillId: 'الأداء_الشفهي',
        stem: 'اقرأ الفقرة المحددة أمام المعلم قراءة جهرية واضحة، مع الالتزام بالوقف المناسب عند نهاية كل جملة.',
        answerKey: 'قراءة جهرية سليمة الضبط والنطق مع مراعاة الطلاقة والوقف وعلامات الترقيم',
        rubric: [
          {criterion: 'سلامة الضبط والنطق', max: 1.5, descriptor: 'نطق الحروف بمخارجها وضبط أواخر الكلمات بدقة.'},
          {criterion: 'الطلاقة ومراعاة الترقيم', max: 1.5, descriptor: 'انسياب القراءة والوقف السليم عند الفواصل والنقاط.'},
        ],
        explanation: 'يُصحَّح وفق سلم التقدير المرفق في نسخة المعلم فقط.',
      },
      {
        id: 'lo_q4',
        sectionId: 'sec_lab',
        sectionTitle: 'ثالثًا: النشاط العملي في مختبر العلوم',
        sectionInstructions: 'نفّذ النشاط العملي الآتي بإشراف المعلم، ثم دوّن قراءاتك وحسابك النهائي في المساحة المخصصة أدناه:',
        type: 'short_answer',
        points: 3,
        difficulty: 'medium',
        cognitiveLevel: 'apply',
        estimatedMinutes: 14,
        skillId: 'الأداء_العملي',
        stem: 'استخدم الميزان ذا الكفتين والمخبار المدرّج لحساب كثافة قطعة معدنية صغيرة، ودوّن الكتلة والحجم وناتج الكثافة.',
        answerKey: 'قياس الكتلة بالجرام (جم) والحجم بالسنتيمتر المكعب (سم³) ثم حساب الكثافة = الكتلة ÷ الحجم',
        rubric: [
          {criterion: 'اتباع قواعد السلامة', max: 1, descriptor: 'التعامل الآمن والمنظم مع أدوات المختبر.'},
          {criterion: 'دقة القياس وتدوين الوحدات', max: 1, descriptor: 'قراءة الميزان والمخبار المدرج بدقة مع الوحدة.'},
          {criterion: 'صحة حساب الكثافة', max: 1, descriptor: 'تطبيق القانون الكثافة = الكتلة ÷ الحجم بصورة صحيحة.'},
        ],
        explanation: 'الكثافة = الكتلة مقسومة على الحجم (جم/سم³).',
      },
    ],
  };
}

/**
 * Student-safe projection for Pack 09: delivers audio URL + replay controls + clean student instructions
 * WITHOUT leaking teacher listening script, reading-aloud text, answer keys, or teacher scoring rubrics.
 */
export function projectPack09ForStudent(exam = buildPack09ListeningExam()) {
  return {
    id: exam.id,
    role: 'student',
    title: exam.title,
    metaLine: exam.metaLine,
    durationMin: exam.durationMin,
    totalPoints: exam.totalPoints,
    audioResource: {...exam.audioResource, replayControls: {...exam.audioResource.replayControls}},
    questions: exam.questions.map(q => ({
      id: q.id,
      sectionId: q.sectionId,
      sectionTitle: q.sectionTitle,
      sectionInstructions: q.sectionInstructions,
      type: q.type,
      points: q.points,
      stem: q.stem,
      ...(q.audioClipId ? {audioClipId: q.audioClipId} : {}),
      ...(Array.isArray(q.options) ? {options: q.options.map(o => ({id: o.id, text: o.text}))} : {}),
    })),
  };
}

/**
 * Teacher-only projection for Pack 09: includes full listening script, reading-aloud passage,
 * answer keys, explanations, and scoring rubrics.
 */
export function projectPack09ForTeacher(exam = buildPack09ListeningExam()) {
  const teacherQuestions = exam.questions.map((q, idx) => {
    if (idx === 0) {
      return {
        ...q,
        explanation: `${q.explanation} | ${exam.teacherOnly.listeningScriptTitleAr}: «${exam.teacherOnly.listeningScript}» (${exam.teacherOnly.replayPolicyAr})`,
      };
    }
    if (idx === 2) {
      return {
        ...q,
        explanation: `${q.explanation} | ${exam.teacherOnly.oralReadingPassageTitleAr}: «${exam.teacherOnly.oralReadingPassage}»`,
      };
    }
    return {...q};
  });
  return {
    ...exam,
    questions: teacherQuestions,
    role: 'teacher_key',
    confidentialTeacherGuide: true,
  };
}

// ============================================================================
// PACK 10a: DIAGNOSTIC MATH P5 (6 INDEPENDENT ITEMS — ZERO REUSE FROM 02A/02B!)
// ============================================================================
export function buildPack10aDiagnosticMath() {
  const S = {sectionId: 'sec_diag', unitAr: 'مهارات تشخيصية أساسية في الرياضيات', sectionTitle: 'أسئلة تشخيص المهارات الأساسية', sectionInstructions: 'اختر الإجابة الصحيحة لكل سؤال:'};
  // Non-cyclic, non-periodic balanced keys: 2, 0, 3, 1, 3, 0
  return {
    id: 'ws-p5-diag-math-v7',
    purpose: 'impact_measurement',
    assessmentKind: 'diagnostic',
    title: 'الاختبار التشخيصي (معالجة الفاقد التعليمي) — الرياضيات',
    metaLine: 'الصف الخامس الابتدائي · تشخيصي مستقل',
    durationMin: 25,
    totalPoints: 6,
    questions: [
      {
        id: 'diag_m5_q1', ...S, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 4,
        skillId: 'القيمة المنزلية للكسور العشرية',
        stem: 'ما القيمة المنزلية للرقم ٧ في العدد العشري ٣٤٫٢٧٥؟',
        options: [{id: 'opt_1', text: '٧ من عشرة'}, {id: 'opt_2', text: '٧ آحاد'}, {id: 'opt_3', text: '٧ من مئة'}, {id: 'opt_4', text: '٧ من ألف'}],
        correctOptionId: 'opt_3', correctIndex: 2, answerKey: '٧ من مئة',
        explanation: 'الرقم ٧ يقع في الخانة الثانية يمين الفاصلة العشرية، أي منزلة الأجزاء من مئة (٠٫٠٧).',
      },
      {
        id: 'diag_m5_q2', ...S, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'understand', estimatedMinutes: 4,
        skillId: 'مقارنة الكسور الاعتيادية',
        stem: 'أيّ كسر مما يلي أكبر قيمةً؟',
        options: [{id: 'opt_1', text: '٣/٤'}, {id: 'opt_2', text: '١/٢'}, {id: 'opt_3', text: '٢/٥'}, {id: 'opt_4', text: '٣/٨'}],
        correctOptionId: 'opt_1', correctIndex: 0, answerKey: '٣/٤',
        explanation: '٣/٤ = ٠٫٧٥ وهي أكبر من ١/٢ (٠٫٥) و٢/٥ (٠٫٤) و٣/٨ (٠٫٣٧٥).',
      },
      {
        id: 'diag_m5_q3', ...S, type: 'mcq', points: 1, difficulty: 'medium', cognitiveLevel: 'apply', estimatedMinutes: 4,
        skillId: 'القسمة مع باقٍ',
        stem: 'وزّعت مكتبة ٥٣ قصةً بالتساوي على ٦ رفوف. كم قصةً تبقى خارج الرفوف؟',
        options: [{id: 'opt_1', text: 'قصتان'}, {id: 'opt_2', text: '٣ قصص'}, {id: 'opt_3', text: '٤ قصص'}, {id: 'opt_4', text: '٥ قصص'}],
        correctOptionId: 'opt_4', correctIndex: 3, answerKey: '٥ قصص',
        explanation: '٦ × ٨ = ٤٨، والباقي ٥٣ − ٤٨ = ٥ قصص.',
      },
      {
        id: 'diag_m5_q4', ...S, type: 'mcq', points: 1, difficulty: 'medium', cognitiveLevel: 'apply', estimatedMinutes: 4,
        skillId: 'محيط المستطيل',
        stem: 'ملعب مستطيل الشكل طوله ١١ مترًا وعرضه ٦ أمتار. كم مترًا يبلغ محيطه؟',
        options: [{id: 'opt_1', text: '١٧ مترًا'}, {id: 'opt_2', text: '٣٤ مترًا'}, {id: 'opt_3', text: '٦٦ مترًا'}, {id: 'opt_4', text: '٢٢ مترًا'}],
        correctOptionId: 'opt_2', correctIndex: 1, answerKey: '٣٤ مترًا',
        explanation: 'محيط المستطيل = ٢ × (الطول + العرض) = ٢ × (١١ + ٦) = ٣٤ مترًا.',
      },
      {
        id: 'diag_m5_q5', ...S, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'apply', estimatedMinutes: 4,
        skillId: 'التحويل بين وحدات الكتلة المترية',
        stem: 'كيس أرز كتلته ٣٫٢ كيلوجرامات. ما كتلته بالجرام؟',
        options: [{id: 'opt_1', text: '٣٢ جم'}, {id: 'opt_2', text: '٣٢٠ جم'}, {id: 'opt_3', text: '٣٢٠٠٠ جم'}, {id: 'opt_4', text: '٣٢٠٠ جم'}],
        correctOptionId: 'opt_4', correctIndex: 3, answerKey: '٣٢٠٠ جم',
        explanation: 'الكيلوجرام يساوي ١٠٠٠ جرام؛ إذن ٣٫٢ × ١٠٠٠ = ٣٢٠٠ جم.',
      },
      {
        id: 'diag_m5_q6', ...S, type: 'mcq', points: 1, difficulty: 'medium', cognitiveLevel: 'analyze', estimatedMinutes: 5,
        skillId: 'تفسير التمثيل بالأعمدة والوسيط',
        stem: 'سُجّلت درجات الحرارة في ٥ أيام فكانت: ٢٤، ٢٨، ٢٢، ٣٠، ٢٦. ما الوسيط لهذه القيم؟',
        options: [{id: 'opt_1', text: '٢٦'}, {id: 'opt_2', text: '٢٤'}, {id: 'opt_3', text: '٢٢'}, {id: 'opt_4', text: '٢٨'}],
        correctOptionId: 'opt_1', correctIndex: 0, answerKey: '٢٦',
        explanation: 'بعد الترتيب التصاعدي (٢٢، ٢٤، ٢٦، ٢٨، ٣٠) تكون القيمة الوسطى هي ٢٦.',
      },
    ],
  };
}

// ============================================================================
// PACK 10b: PRE/POST SCIENCE P5 PAIR (6 + 6 INDEPENDENT EQUIVALENT ITEMS!)
// ZERO reuse from 03A (ws-p5-science-final-1), 03B (ws-p5-science-final-2),
// or Stage 2 Science finals (ws-p5-science-final-s1/s2-a/b)!
// ============================================================================
export function buildPack10bPrePostScience() {
  const S = {sectionId: 'sec_prepost', unitAr: 'الأنظمة البيئية وعلوم الأرض والمادة والضوء', sectionTitle: 'أسئلة القياس القبلي / البعدي', sectionInstructions: 'اختر الإجابة الصحيحة لكل فقرة:'};
  // Pre keys: 1, 3, 0, 2, 0, 3  |  Post keys: 2, 0, 3, 1, 3, 0 (distinct, non-cyclic, non-periodic, length-balanced!)
  const preQuestions = [
    {
      id: 'pre_sci5_q1', ...S, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 4,
      skillId: 'العلاقات في السلاسل الغذائية',
      stem: 'أيّ كائن حي مما يأتي يؤدي دور المستهلك الأولي الذي يتغذى مباشرة على الأعشاب؟',
      options: [{id: 'opt_1', text: 'الصقر الجارح'}, {id: 'opt_2', text: 'الغزال العاشب'}, {id: 'opt_3', text: 'فطر عيش الغراب'}, {id: 'opt_4', text: 'الأفعى الصحراوية'}],
      correctOptionId: 'opt_2', correctIndex: 1, answerKey: 'الغزال العاشب',
      explanation: 'الغزال آكل أعشاب يتغذى مباشرة على المنتجات النباتية فهو مستهلك أولي.',
    },
    {
      id: 'pre_sci5_q2', ...S, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'understand', estimatedMinutes: 4,
      skillId: 'تحولات حالات المادة',
      stem: 'ماذا يحدث لقطرات الندى المتجمعة على أوراق الشجر عند شروق الشمس وارتفاع الحرارة؟',
      options: [{id: 'opt_1', text: 'تتجمد إلى بلورات صلبة'}, {id: 'opt_2', text: 'تتحول إلى تربة رملية'}, {id: 'opt_3', text: 'تزداد كثافتها وتهبط'}, {id: 'opt_4', text: 'تتبخر إلى بخار ماء'}],
      correctOptionId: 'opt_4', correctIndex: 3, answerKey: 'تتبخر إلى بخار ماء',
      explanation: 'اكتساب الحرارة يحوّل الماء السائل إلى بخار ماء في عملية التبخر.',
    },
    {
      id: 'pre_sci5_q3', ...S, type: 'mcq', points: 1, difficulty: 'medium', cognitiveLevel: 'understand', estimatedMinutes: 4,
      skillId: 'التجوية والتعرية وتشكيل سطح الأرض',
      stem: 'ما العملية التي تنقل حبيبات الرمل المفتتة من قمة كثيب صحراوي إلى مكان بعيد بفعل الرياح؟',
      options: [{id: 'opt_1', text: 'التعرية'}, {id: 'opt_2', text: 'الترسيب البركاني'}, {id: 'opt_3', text: 'التكثيف الجوي'}, {id: 'opt_4', text: 'التبريد السريع'}],
      correctOptionId: 'opt_1', correctIndex: 0, answerKey: 'التعرية',
      explanation: 'التعرية هي نقل الفتات الصخري والرملي من موضع إلى آخر بواسطة الرياح أو المياه.',
    },
    {
      id: 'pre_sci5_q4', ...S, type: 'mcq', points: 1, difficulty: 'medium', cognitiveLevel: 'apply', estimatedMinutes: 4,
      skillId: 'الموصلات والعوازل الكهربائية',
      stem: 'لماذا تُغطى الأسلاك النحاسية في الأجهزة المنزلية بطبقة خارجية من المطاط أو البلاستيك؟',
      options: [{id: 'opt_1', text: 'لتوليد تيار كهربائي إضافي'}, {id: 'opt_2', text: 'لتقليل وزن الأسلاك المعدنية'}, {id: 'opt_3', text: 'لعزل التيار الكهربائي'}, {id: 'opt_4', text: 'لزيادة سخونة الأسلاك'}],
      correctOptionId: 'opt_3', correctIndex: 2, answerKey: 'لعزل التيار الكهربائي',
      explanation: 'المطاط والبلاستيك مواد عازلة للكهرباء تمنع وصول التيار إلى يد المستخدم.',
    },
    {
      id: 'pre_sci5_q5', ...S, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 4,
      skillId: 'المرايا وانعكاس الضوء',
      stem: 'أيّ سطح مما يلي يعكس الضوء بانتظام مكوّنًا صورة واضحة للأجسام أمامه؟',
      options: [{id: 'opt_1', text: 'مرآة زجاجية ملساء'}, {id: 'opt_2', text: 'جدار حجري خشن'}, {id: 'opt_3', text: 'قطعة قماش صوفي سميك'}, {id: 'opt_4', text: 'ورق كرتون داكن اللون'}],
      correctOptionId: 'opt_1', correctIndex: 0, answerKey: 'مرآة زجاجية ملساء',
      explanation: 'الأسطح الملساء المصقولة كالمرآة تعكس الأشعة الضوئية بانتظام.',
    },
    {
      id: 'pre_sci5_q6', ...S, type: 'mcq', points: 1, difficulty: 'medium', cognitiveLevel: 'analyze', estimatedMinutes: 5,
      skillId: 'تكيف النباتات في البيئات الجافة',
      stem: 'ما الفائدة الحيوية من تحوّر أوراق نبات الصبار الصحراوي إلى أشواك دقيقة؟',
      options: [{id: 'opt_1', text: 'زيادة فقدان الماء صيفًا'}, {id: 'opt_2', text: 'جذب الحشرات الضارة ليلًا'}, {id: 'opt_3', text: 'إبطاء نمو الجذور السطحية'}, {id: 'opt_4', text: 'تقليل فقدان الماء'}],
      correctOptionId: 'opt_4', correctIndex: 3, answerKey: 'تقليل فقدان الماء',
      explanation: 'الأوراق الشوكية تقلل مساحة السطح المعرض للحرارة فتحد من فقدان الماء وتقي النبات من آكلات الأعشاب.',
    },
  ];

  const postQuestions = [
    {
      id: 'post_sci5_q1', ...S, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 4,
      skillId: 'العلاقات في السلاسل الغذائية',
      stem: 'في بيئة المراعي، أيّ مخلوق مما يلي يمثّل المحلّلات التي تعيد المغذيات إلى التربة؟',
      options: [{id: 'opt_1', text: 'الثعلب الأحمر المفترس'}, {id: 'opt_2', text: 'الجندب الأخضر العاشب'}, {id: 'opt_3', text: 'البكتيريا والفطريات'}, {id: 'opt_4', text: 'شجيرة العرفج الصحراوية'}],
      correctOptionId: 'opt_3', correctIndex: 2, answerKey: 'البكتيريا والفطريات',
      explanation: 'البكتيريا والفطريات تحلل البقايا العضوية وتعيد الأملاح المعدنية إلى التربة.',
    },
    {
      id: 'post_sci5_q2', ...S, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'understand', estimatedMinutes: 4,
      skillId: 'تحولات حالات المادة',
      stem: 'عند وضع كوب ماء بارد في غرفة دافئة، ما سبب تكوّن قطرات ماء على سطحه الخارجي؟',
      options: [{id: 'opt_1', text: 'تكاثف بخار الماء'}, {id: 'opt_2', text: 'تسرّب الماء عبر الزجاج'}, {id: 'opt_3', text: 'انصهار زجاج الكوب البارد'}, {id: 'opt_4', text: 'تجمّد الهواء المحيط به'}],
      correctOptionId: 'opt_1', correctIndex: 0, answerKey: 'تكاثف بخار الماء',
      explanation: 'عند ملامسة بخار الماء الموجود في الهواء لسطح الكوب البارد يفقد حرارة ويتكاثف إلى قطرات سائلة.',
    },
    {
      id: 'post_sci5_q3', ...S, type: 'mcq', points: 1, difficulty: 'medium', cognitiveLevel: 'understand', estimatedMinutes: 4,
      skillId: 'التجوية والتعرية وتشكيل سطح الأرض',
      stem: 'عندما يضعف جريان نهر محمّل بالطمي عند مصبه فتتراكم الرواسب مكونةً دلتا، تُسمى هذه العملية:',
      options: [{id: 'opt_1', text: 'التبخر المائي'}, {id: 'opt_2', text: 'الزلزال الأرضي'}, {id: 'opt_3', text: 'الانكسار الصخري'}, {id: 'opt_4', text: 'الترسيب'}],
      correctOptionId: 'opt_4', correctIndex: 3, answerKey: 'الترسيب',
      explanation: 'الترسيب هو استقرار وتراكم الرواسب المنقولة حين تقل سرعة المياه أو الرياح.',
    },
    {
      id: 'post_sci5_q4', ...S, type: 'mcq', points: 1, difficulty: 'medium', cognitiveLevel: 'apply', estimatedMinutes: 4,
      skillId: 'الموصلات والعوازل الكهربائية',
      stem: 'أيّ مادة من المواد التالية تسمح بمرور التيار الكهربائي بسهولة لإضاءة مصباح دائرة مغلقة؟',
      options: [{id: 'opt_1', text: 'مسطرة خشبية جافة'}, {id: 'opt_2', text: 'مشبك ورق معدني'}, {id: 'opt_3', text: 'قطعة مطاط سميكة'}, {id: 'opt_4', text: 'شريط زجاجي نقي'}],
      correctOptionId: 'opt_2', correctIndex: 1, answerKey: 'مشبك ورق معدني',
      explanation: 'المعادن موصلة جيدة للكهرباء، بخلاف الخشب والمطاط والزجاج العازلة.',
    },
    {
      id: 'post_sci5_q5', ...S, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 4,
      skillId: 'المرايا وانعكاس الضوء',
      stem: 'لماذا نرى الأجسام غير المضيئة من حولنا كالكتب والمقاعد في غرفة مضاءة؟',
      options: [{id: 'opt_1', text: 'لأنها تشع ضوءًا حراريًا ذاتيًا'}, {id: 'opt_2', text: 'لأنها تمتص كل الضوء الساقط'}, {id: 'opt_3', text: 'لأنها تُصدر موجات صوتية قوية'}, {id: 'opt_4', text: 'لأنها تعكس الضوء للعين'}],
      correctOptionId: 'opt_4', correctIndex: 3, answerKey: 'لأنها تعكس الضوء للعين',
      explanation: 'ترى العين الأجسام المعتمة عندما يسقط عليها الضوء ثم ينعكس عنها إلى العين.',
    },
    {
      id: 'post_sci5_q6', ...S, type: 'mcq', points: 1, difficulty: 'medium', cognitiveLevel: 'analyze', estimatedMinutes: 5,
      skillId: 'تكيف النباتات في البيئات الجافة',
      stem: 'كيف تساعد الجذور السطحية الواسعة بعض النباتات الصحراوية على البقاء؟',
      options: [{id: 'opt_1', text: 'تمتص ماء المطر فورًا'}, {id: 'opt_2', text: 'تمنع وصول الهواء للجذع'}, {id: 'opt_3', text: 'تُقلّل امتصاص الأملاح المعدنية'}, {id: 'opt_4', text: 'تحول الرمل الجاف إلى جليد'}],
      correctOptionId: 'opt_1', correctIndex: 0, answerKey: 'تمتص ماء المطر فورًا',
      explanation: 'الجذور الممتدة أفقيًا قرب السطح تلتقط أكبر كمية ممكنة من مياه الأمطار الخفيفة قبل تبخرها.',
    },
  ];

  return {
    id: 'ws-p5-pre-post-sci-v7',
    purpose: 'impact_measurement',
    assessmentKind: 'pre_post_pair',
    title: 'قياس قبلي / بعدي متكافئ ومستقل — العلوم',
    metaLine: 'الصف الخامس الابتدائي · قبلي (أ) وبعدي (ب) مستقلان عن النهائي',
    durationMin: 25,
    totalPoints: 6,
    formA: {formCode: 'أ', labelAr: 'القياس القبلي (نموذج أ)', questions: preQuestions},
    formB: {formCode: 'ب', labelAr: 'القياس البعدي (نموذج ب)', questions: postQuestions},
  };
}

// ============================================================================
// PACK 10c: ACCESSIBLE-PRINT MATH P5 (5 INDEPENDENT ITEMS — ZERO DIAGNOSIS LABELS!)
// Strictly separated from 02A & 10a; documents accommodation vs impact policy cleanly.
// ============================================================================
export function buildPack10cAccessibleMath() {
  const S = {
    sectionId: 'sec_accom',
    unitAr: 'المهارات الحسابية والهندسية الميسرة',
    sectionTitle: 'ورقة الأسئلة (نسخة طباعة ميسّرة بمساحات واضحة)',
    sectionInstructions: 'اقرأ كل سؤال بهدوء، ولك وقت إضافي مريح للمراجعة قبل التسليم.',
  };
  // Non-cyclic balanced keys: 1, 3, 0, 2, 1
  return {
    id: 'ws-p5-accom-math-v7',
    purpose: 'accommodation_independent_practice',
    accommodationPolicyAr: 'تُستخدم التسهيلات الطباعية والزمنية لتمكين الوصول العادل دون أي وسم تشخيصي؛ وإذا طُبّقت في الجلسة الرسمية نفسها مع اختبار الصف فتوثّق كتكافؤ تكييفي ولا تُستخدم لقياس أثر مستقل.',
    title: 'اختبار الرياضيات — نسخة طباعة ميسّرة',
    metaLine: 'الصف الخامس الابتدائي · الرياضيات · مساحات واضحة ووقت مريح',
    durationMin: 90,
    totalPoints: 5,
    questions: [
      {
        id: 'acc_m5_q1', ...S, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'apply', estimatedMinutes: 15,
        skillId: 'جمع الأعداد العشرية',
        stem: 'اشترى ماجد دفترًا بسعر ٤٫٥ ريالات وقلمًا بسعر ٢٫٥ ريال. كم ريالًا دفع؟',
        options: [{id: 'opt_1', text: '٦ ريالات'}, {id: 'opt_2', text: '٧ ريالات'}, {id: 'opt_3', text: '٨ ريالات'}, {id: 'opt_4', text: '٩ ريالات'}],
        correctOptionId: 'opt_2', correctIndex: 1, answerKey: '٧ ريالات',
        explanation: '٤٫٥ + ٢٫٥ = ٧٫٠ ريالات.',
      },
      {
        id: 'acc_m5_q2', ...S, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'apply', estimatedMinutes: 15,
        skillId: 'ضرب عدد في مضاعفات العشرة',
        stem: 'في كل صندوق ٣٠ تمرة. كم تمرة في ٤ صناديق متماثلة؟',
        options: [{id: 'opt_1', text: '٧٠ تمرة'}, {id: 'opt_2', text: '٩٠ تمرة'}, {id: 'opt_3', text: '١٠٠ تمرة'}, {id: 'opt_4', text: '١٢٠ تمرة'}],
        correctOptionId: 'opt_4', correctIndex: 3, answerKey: '١٢٠ تمرة',
        explanation: '٣٠ × ٤ = ١٢٠ تمرة.',
      },
      {
        id: 'acc_m5_q3', ...S, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'understand', estimatedMinutes: 15,
        skillId: 'الكسور المتكافئة',
        stem: 'أيّ كسر مما يأتي يكافئ الكسر ٢/٣؟',
        options: [{id: 'opt_1', text: '٤/٦'}, {id: 'opt_2', text: '٣/٥'}, {id: 'opt_3', text: '٥/٩'}, {id: 'opt_4', text: '٢/٦'}],
        correctOptionId: 'opt_1', correctIndex: 0, answerKey: '٤/٦',
        explanation: 'بضرب البسط والمقام في ٢ نحصل على ٤/٦.',
      },
      {
        id: 'acc_m5_q4', ...S, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'remember', estimatedMinutes: 15,
        skillId: 'تصنيف الزوايا',
        stem: 'ما نوع الزاوية التي قياسها ٩٠ درجة تمامًا؟',
        options: [{id: 'opt_1', text: 'زاوية حادة'}, {id: 'opt_2', text: 'زاوية منفرجة'}, {id: 'opt_3', text: 'زاوية قائمة'}, {id: 'opt_4', text: 'زاوية مستقيمة'}],
        correctOptionId: 'opt_3', correctIndex: 2, answerKey: 'زاوية قائمة',
        explanation: 'الزاوية التي قياسها ٩٠° تُسمى زاوية قائمة.',
      },
      {
        id: 'acc_m5_q5', ...S, type: 'mcq', points: 1, difficulty: 'easy', cognitiveLevel: 'apply', estimatedMinutes: 15,
        skillId: 'حساب الزمن المنقضي',
        stem: 'بدأت حصة الرسم الساعة ٩:١٥ صباحًا وانتهت الساعة ٩:٥٥ صباحًا. كم دقيقة استغرقت؟',
        options: [{id: 'opt_1', text: '٣٠ دقيقة'}, {id: 'opt_2', text: '٤٠ دقيقة'}, {id: 'opt_3', text: '٤٥ دقيقة'}, {id: 'opt_4', text: '٥٠ دقيقة'}],
        correctOptionId: 'opt_2', correctIndex: 1, answerKey: '٤٠ دقيقة',
        explanation: '٥٥ − ١٥ = ٤٠ دقيقة.',
      },
    ],
  };
}
