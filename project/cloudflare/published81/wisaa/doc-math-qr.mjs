// Pure-ESM Math/BiDi formatter (HTML + Native OOXML OMML), Scannable QR Code generator (SVG + PNG),
// and Monochrome Print Mark helper for Wisa'a (وِساع).
// Zero node:* imports — works identically in Cloudflare Workers and Node 22+.
import { WISAA_LOGO_MONO_PRINT_SVG, WISAA_MARK_MONO_PRINT_SVG } from './brand-assets.mjs';

// ============================================================================
// 1. Monochrome Print Brand Lockup (single source of truth from brand-assets.mjs)
// ============================================================================
export const WISAA_MONO_PRINT_SVG = WISAA_LOGO_MONO_PRINT_SVG;
export { WISAA_LOGO_MONO_PRINT_SVG, WISAA_MARK_MONO_PRINT_SVG };

// ============================================================================
// 2. Language / Direction & Adaptive Option Layout Helpers
// ============================================================================
const AR_CHARS = /[\u0600-\u06FF]/g;
const LATIN_CHARS = /[A-Za-z]/g;

export function isMostlyLatin(text) {
  const s = String(text || '');
  const ar = (s.match(AR_CHARS) || []).length;
  const lat = (s.match(LATIN_CHARS) || []).length;
  if (ar === 0 && lat >= 1) return true;
  return lat >= 6 && lat > ar * 1.4;
}

export function isEnglishModel(m) {
  if (!m) return false;
  if (m.subject === 'english' || m.subject === 'step' || /(?:^|-)english(?:-|$)|(?:^|-)step(?:-|$)/i.test(String(m.id || ''))) {
    return true;
  }
  const sample = [];
  if (Array.isArray(m.questions)) {
    for (const q of m.questions.slice(0, 5)) sample.push(q.q || q.stem || '');
  }
  return isMostlyLatin(sample.join(' '));
}

export function isEnglishQuestions(questions) {
  if (!Array.isArray(questions) || !questions.length) return false;
  const txt = questions.slice(0, 6).map(q => String(q?.q || q?.stem || '')).join(' ');
  return isMostlyLatin(txt);
}

export const LETTERS_AR = Object.freeze(['أ', 'ب', 'ج', 'د', 'هـ', 'و']);
export const LETTERS_EN = Object.freeze(['A', 'B', 'C', 'D', 'E', 'F']);

export function optionLettersFor(ltr) {
  return ltr ? LETTERS_EN : LETTERS_AR;
}

export function hasMatrix(text) {
  return /\[\s*\[[^\]]+\]\s*(?:,\s*\[[^\]]+\]\s*)+\]/.test(String(text || ''));
}

export function hasTallMath(text) {
  const s = String(text || '');
  return hasMatrix(s) || HAS_FRAC_RE.test(s);
}

/**
 * Adaptive Option Grid (textbook layout heuristic):
 * - '1col': any option has a matrix or > 38 chars
 * - '4col': <= 4 options and every option is compact (<= 12 chars, including compact fractions like ٣/٨)
 * - '2col': balanced default
 */
export function optionLayoutKind(options) {
  const arr = (Array.isArray(options) ? options : []).map(o => (typeof o === 'object' && o !== null ? String(o.text ?? '') : String(o ?? '')));
  if (!arr.length) return '2col';
  if (arr.some(s => hasMatrix(s) || s.length > 38)) return '1col';
  if (arr.length <= 4 && arr.every(s => s.trim().length <= 12)) return '4col';
  return '2col';
}

// ============================================================================
// 3. Math & Mixed-Direction Tokenizer (Fractions, Matrices, Coordinates, Equations, URLs)
// ============================================================================
const XML_ESC = s => String(s ?? '')
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&apos;');

const HTML_ESC = s => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Parses a matrix literal like `[[4, 3], [2, 5]]` into string[][] or null. */
export function parseMatrixLiteral(str) {
  const m = /^\[\s*(\[[^\[\]]+\](?:\s*,\s*\[[^\[\]]+\])+)\s*\]$/.exec(String(str || '').trim());
  if (!m) return null;
  const rows = [];
  const rowRe = /\[([^\[\]]+)\]/g;
  let rm;
  while ((rm = rowRe.exec(m[1])) !== null) {
    const cells = rm[1].split(',').map(c => c.trim());
    if (!cells.length) return null;
    rows.push(cells);
  }
  if (rows.length < 2) return null;
  const cols = rows[0].length;
  if (cols < 2 || rows.some(r => r.length !== cols)) return null;
  return rows;
}

// Order matters: more specific constructs first (URLs, technical codes/dates/serials, matrix assignments,
// full equations/inequalities/arithmetic/fraction chains, standalone fractions, coordinate/vector/set brackets,
// parenthesized math, inequalities, signed numbers).
// Supports both Western (0-9) and Arabic-Indic (٠-٩) digits so `digits=ar` preserves strict LTR math order.
const AD = '\\u0660-\\u0669';
const DG = '0-9' + AD;
const DEC = '[\\.٫]';
const DEC_C = '\\.٫';
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻';
const SUB = '₀₁₂₃₄₅₆₇₈₉₊₋';
const SS = SUP + SUB;
const UFRAC = '½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞';
const NUM = `[${DG}]+(?:[٬,][${DG}]{3}(?![${DG}]))*(?:${DEC}[${DG}]+)?`;
const AR_VAR = '(?<![\\u0621-\\u064A])[سصعنهك](?![\\u0621-\\u064A])';
const LAT_VAR = '(?<![A-Za-z])[A-Za-z](?![A-Za-z])';
const FRAC_NUM = `[−-]?(?:${NUM}π?|π|(?:${NUM})?(?:${AR_VAR}|${LAT_VAR}[${SUP}]*))`;
const FRAC_DEN = `(?:${NUM}[${SUP}]*|${AR_VAR}|${LAT_VAR}[${SUP}]*)`;
const MIXED_PREFIX = `[−-]?[${DG}]{1,4}[ \\t]+`;
const NO_LAT_PAIR = `(?![−-]?(?:${NUM})?${LAT_VAR}[${SUP}]*\\s*\\/\\s*${LAT_VAR})`;
const NO_UNIT_WORD = `(?!\\s*(?:options?|choices?|items?|questions?|marks?|points?|pages?|bubble|خيار|خيارات|فقر|أسئلة|اسئلة|درج|صفح))`;
const FRAC_ATOM = `(?<![${DG}\\/])(?:${MIXED_PREFIX}${NUM}\\/${NUM}[${SUP}]*|\\([^()]{1,40}\\)\\s*\\/\\s*(?:\\([^()]{1,40}\\)|${NUM}[A-Za-zπ]?[${SUP}]*|${AR_VAR}|${LAT_VAR}[${SUP}]*)|${FRAC_NUM}\\s*\\/\\s*\\([^()]{1,40}\\)|${NO_LAT_PAIR}${FRAC_NUM}\\s*\\/\\s*${FRAC_DEN})(?![${DG}\\/])${NO_UNIT_WORD}`;
const SQRT_INNER = `[^()]{0,24}(?:\\([^()]{1,20}\\)[^()]{0,24}){0,5}`;
const MATH_ATOM = `(?:${FRAC_ATOM}|[A-Za-z][A-Za-z0-9]*\\([^()]{1,24}\\)|[±−-]?${NUM}\\([^()]{1,24}\\)|\\|[^|\\n]{1,24}\\||√\\(${SQRT_INNER}\\)|√[${DG}A-Za-zπ${SUP}${DEC_C}]+|\\(\\s*[±−-]?[${DG}A-Za-zπ${UFRAC}${SUP}${DEC_C}٬√±−\\-+×÷·/^\\s]{1,36}\\)[${SUP}°%٪]?|[±−-]?[${DG}□]+(?:[٬,][${DG}]{3}(?![${DG}]))*(?:${DEC}[${DG}]+)?(?:(?:π|[A-Za-z])[${SUP}]*)?[${SUP}°%٪]*|[±−-]?π(?:[A-Za-z][${SUP}]*|[${SUP}])*|[±−-]?[${UFRAC}][${SUP}]*|[±−-]?[A-Za-zμµ](?:_[A-Za-z0-9]{1,2})?[${DG}]*[${SUP}]*)`;
const BIN_OP = `(?:<=|>=|≤|≥|≠|⇒|≈|∝|=|<|>|\\+|[−\\-]|×|÷|·|\\*|\\^)`;
const HAS_FRAC_RE = new RegExp(FRAC_ATOM);
const AR_ALG_OP_PRE = /(?:^|[\s0-9\u0660-\u0669:،(])[سصعنهك][²³]?\s*[+−\-×÷]\s*$/;
const AR_ALG_VAR_PRE = /(?:^|[\s0-9\u0660-\u0669:،(])[سصعنهك][²³]?\s*$/;
const AR_ALG_POST = /^(?:[سصعنهك](?![\u0621-\u064A])|\s*[<≤>≥]\s*[سصعنهك](?![\u0621-\u064A]))/;
const AR_INDIC_RUN_RE = /[\u0660-\u0669]+(?:[٬,][\u0660-\u0669]{3}(?![\u0660-\u0669]))*(?:[\.٫][\u0660-\u0669]+)?/g;
const W_BND = `A-Za-z0-9_${AD}`;

// Scientific, chemical, physics-unit, and spreadsheet tokens (strictly linear, bounded quantifiers -> zero ReDoS).
const ANY_SUP = `(?:[${SUP}]+|\\^[±−-]?[0-9]+)`;
const SI_UNIT = `(?:kg·m\\/s(?:[²³]|\\^[23])?|m\\/s(?:[²³]|\\^[23])?|km\\/h|kJ\\/mol|J\\/mol|g\\/mol|mol\\/L|kg\\/m(?:³|\\^3)|m·s${ANY_SUP}|°[CF]|mol|kg|mg|km|cm|mm|mL|Hz|kPa|Pa|eV|kJ|m|g|s|N|J|W|V|A|L|K|Ω)`;
const CHEM_STATE = '(?:\\((?:aq|s|l|g)\\))?';
const CHEM_SP = `(?:[0-9]{1,3})?(?:[${SS}]{1,6})?[A-Z][a-z]?(?:[${SS}]{1,4})?(?:(?:[A-Z][a-z]?|\\([A-Za-z${SS}]{1,12}\\))(?:[${SS}]{1,4})?){0,8}${CHEM_STATE}`;
const CHEM_RXN = `${CHEM_SP}(?:\\s*\\+\\s*${CHEM_SP}){0,4}\\s*[→⇌↔⇄]\\s*${CHEM_SP}(?:\\s*\\+\\s*${CHEM_SP}){0,4}`;
const CHEM_SPEC = `(?:[${SS}]{1,6}[A-Z][a-z]?|[0-9]{1,3}[A-Z][a-z]?(?:[${SS}]{1,4})?(?:(?:[A-Z][a-z]?|\\([A-Za-z${SS}]{1,12}\\))(?:[${SS}]{1,4})?){0,6}|[A-Z][a-z]?\\([A-Za-z${SS}]{1,12}\\)[${SS}]{1,4}|[A-Z][a-z]?(?:[${SS}]{1,4})(?:(?:[A-Z][a-z]?|\\([A-Za-z${SS}]{1,12}\\))(?:[${SS}]{1,4})?){0,6}|(?:[A-Z][a-z]?){1,6}[${SS}]{1,4}(?:(?:[A-Z][a-z]?|\\([A-Za-z${SS}]{1,12}\\))(?:[${SS}]{1,4})?){0,4})${CHEM_STATE}`;
const EXCEL_TOK = `(?:=[A-Za-z]{2,16}(?:\\([A-Za-z0-9_:$.,;+\\-*\\/\\s=<>!"']{1,48}\\))?|[A-Za-z]{2,16}\\([A-Za-z]{1,3}[0-9]{1,4}:[A-Za-z]{1,3}[0-9]{1,4}\\))`;
const CELL_REF = `(?<![${W_BND}])[A-Z]{1,2}[1-9][0-9]{0,3}(?::[A-Z]{1,2}[1-9][0-9]{0,3})?(?![${W_BND}])`;
const SCI_ASSIGN = `(?<![${W_BND}])Δ?[A-Za-zμµ](?:_[A-Za-z0-9]{1,2})?[${SUP}]?\\s*[=≈∝]\\s*[±−-]?[0-9]+(?:\\.[0-9]+)?(?:\\/[A-Za-z0-9${SUP}]+|\\s*[×·]\\s*10${ANY_SUP})?(?:\\s*,\\s*Δ?[A-Za-zμµ](?:_[A-Za-z0-9]{1,2})?[${SUP}]?\\s*[=≈∝]\\s*[±−-]?[0-9]+(?:\\.[0-9]+)?){0,4}(?:\\s*${SI_UNIT})?(?![A-Za-z0-9_\\/])`;
const SCI_NOT = `(?<![${W_BND}])(?:[±−-]?[0-9]+(?:\\.[0-9]+)?\\s*[×·]\\s*)?10${ANY_SUP}(?:\\s*${SI_UNIT})?(?![A-Za-z0-9_])`;
const SCI_CARET = `(?<![${W_BND}])[A-Za-zμµ](?:_[A-Za-z0-9]{1,2})?\\^[±−-]?[0-9]+(?:\\s*[×·÷\\/+−\\-=≈]\\s*(?:[A-Za-zμµ](?:_[A-Za-z0-9]{1,2})?${ANY_SUP}?|[0-9]+(?:\\.[0-9]+)?${ANY_SUP}?)){0,6}(?![A-Za-z0-9_])`;
const SCI_QTY = `(?<![${W_BND}])[±−-]?[0-9]+(?:\\.[0-9]+)?\\s*${SI_UNIT}(?![A-Za-z0-9_])`;
const SCI_UNIT_ONLY = `(?<![${W_BND}])(?:kg·m\\/s(?:[²³]|\\^[23])?|m\\/s(?:[²³]|\\^[23])?|km\\/h|kJ\\/mol|J\\/mol|g\\/mol|mol\\/L|kg\\/m(?:³|\\^3)|m·s${ANY_SUP})(?![A-Za-z0-9_])`;
const SCI_VAR_EQ = `(?<![${W_BND}])Δ?[A-Za-zμµ]_[A-Za-z0-9]{1,2}[${SUP}]?(?:\\s*[=≈∝+−\\-×÷·\\/]\\s*(?:Δ?[A-Za-zμµ](?:_[A-Za-z0-9]{1,2})?[${SUP}]?|[0-9]+(?:\\.[0-9]+)?(?:\\s*${SI_UNIT})?|\\([^()]{1,24}\\))){1,6}(?![A-Za-z0-9_])`;
const TECH_PATH_MAIL = `(?:[A-Za-z]:\\\\[^\\s<>()"'،؛]+|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+)`;
const TECH_CODE = `(?<![${W_BND}])(?:\\d{4}-\\d{2}-\\d{2}|[${DG}]{4}\\/[${DG}]{1,2}\\/[${DG}]{1,2}|[${DG}]{1,2}\\/[${DG}]{1,2}\\/[${DG}]{4}|[A-Za-z]{2,12}-[A-Za-z0-9_-]*\\d[A-Za-z0-9_-]*|[A-Za-z]{2,12}_[A-Za-z0-9_]+|v\\d+(?:\\.\\d+)+)(?![${W_BND}])`;

const SUB_MAP = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', '₊': '+', '₋': '−' };
const SUP_MAP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁺': '+', '⁻': '−' };
const HAS_SS_OR_PHYS_SUB_RE = new RegExp(`[${SS}]|\\^[±−-]?[0-9]+|(?<![A-Za-z0-9_])[A-Za-zμµ]_[A-Za-z0-9]{1,2}(?![A-Za-z0-9_])`);
const STRICT_CODE_RE = new RegExp(`^(?:${TECH_CODE}|${TECH_PATH_MAIL}|${EXCEL_TOK})$`);

// Capturing group indices 1..9 MUST remain stable for wisaa-shell.js CLIENT_MATH_INIT compatibility!
// Group 1: URL; Group 2: code / Excel / chemistry / physics quantities & compound SI units; Group 3: matrix;
// Group 4: binary math expr; Group 5: fraction; Group 6: tuple/coord; Group 7: paren/func/sqrt; Group 8: ineq; Group 9: signed/exp/deg.
const MATH_CORE_PARTS = [
  '(https?:\\/\\/[^\\s<>()\\[\\]"\'،؛]+)',
  `(${TECH_PATH_MAIL}|${EXCEL_TOK}|${CHEM_RXN}|${SCI_VAR_EQ}|${SCI_ASSIGN}|${SCI_NOT}|${SCI_CARET}|${SCI_QTY}|${SCI_UNIT_ONLY}|${CHEM_SPEC}|${CELL_REF}|${TECH_CODE})`,
  '((?:[A-Za-z][A-Za-z0-9_]*\\s*=\\s*)?\\[\\s*\\[[^\\[\\]]+\\](?:\\s*,\\s*\\[[^\\[\\]]+\\])+\\s*\\])',
  `(${MATH_ATOM}(?:\\s*${BIN_OP}\\s*${MATH_ATOM})+)`,
  `(${FRAC_ATOM})`,
  `((?:[A-Za-z]\\s*=\\s*)?[(\\[{<]\\s*[−-]?[${DG}A-Za-z]+(?:${DEC}[${DG}]+)?(?:\\s*[,،]\\s*[−-]?[${DG}A-Za-z]+(?:${DEC}[${DG}]+)?)+\\s*[)\\]}>])`,
  `((?:\\([^()]{1,24}\\)\\s*\\([^()]{1,24}\\)|\\(\\s*[±−-]\\s*${NUM}[A-Za-zπ]?\\s*\\)|\\(\\s*(?:${NUM}\\s*[+−\\-×÷]\\s*${NUM}?π|${NUM}?π\\s*[+−\\-×÷]\\s*${NUM})\\s*\\)|\\|[${DG}A-Za-z−\\-+×÷\\s]{1,24}\\||[A-Za-z]\\([A-Za-z${DG}−\\-+,\\s]{1,16}\\)|√\\(${SQRT_INNER}\\)|√${NUM}|\\([^()]{1,20}\\)°))`,
  `((?:<=|>=|<|>|≤|≥)\\s*${NUM}[%٪]?)`,
  `((?<![${W_BND}\\u0621-\\u064A])(?:[±−-]\\s*${NUM}[A-Za-zπ]?|[±−-]\\s*[A-Za-zπ]|[A-Za-zπ][${SUP}]+|${NUM}[${SUP}]+|${NUM}(?:[A-Za-z]+|π)[${SUP}]*|${NUM}°)(?![${W_BND}]))`,
];

const MATH_TOKEN_RE = new RegExp([
  ...MATH_CORE_PARTS,
  '((?<![A-Za-z0-9])(?:[A-Za-z][A-Za-z0-9]*(?:\\s+[A-Za-z][A-Za-z0-9]*){0,4})(?![A-Za-z0-9]))',
].join('|'), 'g');

/** Splits a scientific/chemical/unit string into plain, subscript, and superscript segments (linear time). */
export function splitSciSegments(str) {
  const s = String(str ?? '');
  const segs = [];
  const re = new RegExp(`([${SUB}]+)|([${SUP}]+)|\\^([±−-]?[0-9]+)|(?<![A-Za-z0-9_])([A-Za-zμµ])_([A-Za-z0-9]{1,2})(?![A-Za-z0-9_])`, 'g');
  let last = 0, m;
  while ((m = re.exec(s)) !== null) {
    if (m.index > last) segs.push({ kind: 'base', text: s.slice(last, m.index) });
    if (m[1]) segs.push({ kind: 'sub', text: m[1].replace(/./gu, ch => SUB_MAP[ch] ?? ch) });
    else if (m[2]) segs.push({ kind: 'sup', text: m[2].replace(/./gu, ch => SUP_MAP[ch] ?? ch) });
    else if (m[3]) segs.push({ kind: 'sup', text: m[3].replace(/-/g, '−') });
    else if (m[4] && m[5]) {
      segs.push({ kind: 'base', text: m[4] });
      segs.push({ kind: 'sub', text: m[5] });
    }
    last = m.index + m[0].length;
  }
  if (last < s.length) segs.push({ kind: 'base', text: s.slice(last) });
  return segs;
}

/**
 * Localizes digits to Arabic-Indic ('ar') or Western ('en') while strictly preserving Western ASCII digits
 * inside chemical equations, formulas, physics quantities/SI units, scientific notation, spreadsheet formulas,
 * cell references, Latin variable equations, URLs, and technical codes!
 */
const SCI_KEEP_WESTERN_RE = new RegExp(`[A-Za-zμµΔ→⇌↔⇄^${SS}]`);

export function localizeDigitsSmart(text, mode) {
  const s = String(text ?? '');
  if (!s || (mode !== 'ar' && mode !== 'en')) return s;
  if (mode === 'en') return s.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/٫/g, '.');
  const toAr = t => t.replace(/(\d)\.(\d)/g, '$1٫$2').replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
  if (!SCI_KEEP_WESTERN_RE.test(s)) return toAr(s);
  const toks = tokenizeMathAndBidi(s);
  return toks.map(tok => {
    if (tok.type === 'text') return toAr(tok.value);
    if (tok.type === 'url' || tok.type === 'code' || tok.type === 'sci' || tok.type === 'ltr') return tok.value;
    const raw = tok.raw ?? tok.value ?? '';
    if (SCI_KEEP_WESTERN_RE.test(raw)) return raw;
    return toAr(raw);
  }).join('');
}

/**
 * Splits a string into structured tokens:
 *  - { type: 'text', value }
 *  - { type: 'url', value }
 *  - { type: 'code', value }
 *  - { type: 'matrix', lhs, rows, raw }
 *  - { type: 'fraction_expr', parts, raw }
 *  - { type: 'math', value, simpleMul }
 *  - { type: 'ltr', value }
 */
export function tokenizeMathAndBidi(input) {
  const s = String(input ?? '');
  if (!s) return [];
  const tokens = [];
  let last = 0;
  MATH_TOKEN_RE.lastIndex = 0;
  let m;
  while ((m = MATH_TOKEN_RE.exec(s)) !== null) {
    let raw = m[0];
    const pre = s.slice(0, m.index);
    // Do not split binary minus/tails inside Arabic-variable equations like `س − ١٧ = ٢٨`, `4س - 7 = 21`, `-2س + 9 = 1`, `س² - 9س + 20 = 0`, `-2 < س + 3 ≤ 7`
    if (!m[1] && !m[2] && !m[3] && !m[5] && !m[6] && !m[10]) {
      if (AR_ALG_OP_PRE.test(pre)) continue;
      if (AR_ALG_VAR_PRE.test(pre) && /^[±−\-<>≤≥]/.test(raw)) continue;
      if (!m[4] && AR_ALG_POST.test(s.slice(m.index + raw.length))) continue;
    }
    if (m.index > last) {
      tokens.push({ type: 'text', value: s.slice(last, m.index) });
    }
    let trailing = '';
    if (!m[1] && !m[2] && !m[3] && raw.endsWith('.') && !raw.endsWith('..')) {
      raw = raw.slice(0, -1);
      trailing = '.';
    }
    if (m[1]) {
      tokens.push({ type: 'url', value: raw });
    } else if (m[2]) {
      tokens.push({ type: STRICT_CODE_RE.test(raw) ? 'code' : 'sci', value: raw });
    } else if (m[3]) {
      const eqIdx = raw.indexOf('[');
      const lhs = raw.slice(0, eqIdx).trim();
      const matStr = raw.slice(eqIdx);
      const rows = parseMatrixLiteral(matStr);
      if (rows) tokens.push({ type: 'matrix', lhs, rows, raw });
      else tokens.push({ type: 'math', value: raw });
    } else if ((m[5] || ((m[4] || m[6] || m[7] || m[8] || m[9]) && HAS_FRAC_RE.test(raw) && !/https?:/.test(raw)))
      && !(m[5] && /^\s*(?:options?|choices?|items?|questions?|marks?|points?|pages?|bubble|خيار|خيارات|فقر|أسئلة|اسئلة|درج|صفح)/i.test(s.slice(m.index + raw.length)))) {
      tokens.push({ type: 'fraction_expr', parts: parseFractionExpr(raw), raw });
    } else if (m[4] || m[6] || m[7] || m[8] || m[9]) {
      const simpleMul = /^\d+\s*×\s*\d+$/.test(raw);
      tokens.push({ type: 'math', value: raw, simpleMul });
    } else {
      tokens.push({ type: 'ltr', value: raw });
    }
    if (trailing) tokens.push({ type: 'text', value: trailing });
    last = m.index + m[0].length;
  }
  if (last < s.length) {
    tokens.push({ type: 'text', value: s.slice(last) });
  }
  return tokens;
}

const FRAC_PARTS_RE = new RegExp(`\\(([^()]{1,40})\\)\\s*\\/\\s*\\(([^()]{1,40})\\)|\\(([^()]{1,40})\\)\\s*\\/\\s*(${NUM}[A-Za-zπ]?[${SUP}]*|${AR_VAR}|${LAT_VAR}[${SUP}]*)|(${FRAC_NUM})\\s*\\/\\s*\\(([^()]{1,40})\\)|${NO_LAT_PAIR}(${FRAC_NUM})\\s*\\/\\s*(${FRAC_DEN})`, 'g');
export const CLIENT_MATH_INIT = `window.__WISAA_MATH_SPEC__=${JSON.stringify({
  m: MATH_CORE_PARTS.join('|'),
  f: FRAC_PARTS_RE.source,
  hf: HAS_FRAC_RE.source,
  op: AR_ALG_OP_PRE.source,
  vp: AR_ALG_VAR_PRE.source,
  po: AR_ALG_POST.source,
  ar: AR_INDIC_RUN_RE.source,
})};`;
function parseFractionExpr(expr) {
  const parts = [];
  FRAC_PARTS_RE.lastIndex = 0;
  let last = 0;
  let m;
  while ((m = FRAC_PARTS_RE.exec(expr)) !== null) {
    if (m.index > last) parts.push({ kind: 'op', value: expr.slice(last, m.index) });
    const num = m[1] ?? m[3] ?? m[5] ?? m[7];
    const den = m[2] ?? m[4] ?? m[6] ?? m[8];
    parts.push({ kind: 'frac', num: num.trim(), den: den.trim() });
    last = m.index + m[0].length;
  }
  if (last < expr.length) parts.push({ kind: 'op', value: expr.slice(last) });
  return parts;
}

/**
 * Escapes HTML and isolates Arabic-Indic number runs inside an LTR math container so Unicode UAX #9 Rule N1
 * never flips `٣٫٢٥ − ١٫٨`, `٦٧ > ٥٩`, `٤٢ ÷ ٦`, or `٢٬٣٤٨ + ١٬٤٢٧` back to RTL inside `dir="ltr"`.
 */
function renderMathInnerHtml(val) {
  const str = String(val ?? '');
  if (!/[\u0660-\u0669]/.test(str)) return HTML_ESC(str);
  let out = '', last = 0, m;
  AR_INDIC_RUN_RE.lastIndex = 0;
  while ((m = AR_INDIC_RUN_RE.exec(str)) !== null) {
    if (m.index > last) out += HTML_ESC(str.slice(last, m.index));
    out += `<span class="w-an" dir="ltr">${HTML_ESC(m[0])}</span>`;
    last = m.index + m[0].length;
  }
  if (last < str.length) out += HTML_ESC(str.slice(last));
  return out;
}

function renderSciInnerHtml(val) {
  const str = String(val ?? '');
  if (!HAS_SS_OR_PHYS_SUB_RE.test(str)) return HTML_ESC(str);
  return splitSciSegments(str).map(seg => (seg.kind === 'sub'
    ? `<sub>${HTML_ESC(seg.text)}</sub>`
    : seg.kind === 'sup'
      ? `<sup>${HTML_ESC(seg.text)}</sup>`
      : HTML_ESC(seg.text))).join('');
}

/**
 * Formats text into safe HTML with real stacked fractions, real bracketed matrices,
 * crisp chemistry/physics subscripts & superscripts, and BiDi-isolated LTR spans.
 * All source characters are strictly HTML-escaped.
 */
export function renderMathHtml(text, { ltrParagraph = false } = {}) {
  const s = String(text ?? '');
  if (!s) return '';
  if (ltrParagraph && !hasTallMath(s)) {
    return HAS_SS_OR_PHYS_SUB_RE.test(s) ? renderSciInnerHtml(s) : HTML_ESC(s);
  }
  const tokens = tokenizeMathAndBidi(s);
  return tokens.map(tok => {
    if (tok.type === 'text') return HTML_ESC(tok.value);
    if (tok.type === 'url' || tok.type === 'code') {
      return `<bdi class="w-ltr" dir="ltr">${HTML_ESC(tok.value)}</bdi>`;
    }
    if (tok.type === 'sci') {
      return `<bdi class="w-math w-sci" dir="ltr">${renderSciInnerHtml(tok.value)}</bdi>`;
    }
    if (tok.type === 'matrix') {
      const cols = tok.rows[0].length;
      const cells = tok.rows.flat().map(c => `<span class="w-mat-c">${renderMathInnerHtml(c)}</span>`).join('');
      const lhsHtml = tok.lhs ? `<span class="w-mat-lhs">${HTML_ESC(tok.lhs)} </span>` : '';
      return `<bdi class="w-math w-mat-wrap" dir="ltr">${lhsHtml}<span class="w-mat" aria-label="${HTML_ESC(tok.raw)}"><span class="w-mat-grid" style="--mc:${cols}">${cells}</span></span></bdi>`;
    }
    if (tok.type === 'fraction_expr') {
      const inner = tok.parts.map(p => (p.kind === 'frac'
        ? `<span class="w-frac"><span class="w-num">${renderMathInnerHtml(p.num)}</span><span class="w-den">${renderMathInnerHtml(p.den)}</span></span>`
        : `<span class="w-op">${renderMathInnerHtml(p.value)}</span>`)).join('');
      return `<bdi class="w-math w-fexpr w-math-expr" dir="ltr">${inner}</bdi>`;
    }
    if (tok.type === 'math') {
      return `<bdi class="w-math" dir="ltr">${renderMathInnerHtml(tok.value)}</bdi>`;
    }
    return ltrParagraph ? HTML_ESC(tok.value) : `<bdi class="w-ltr" dir="ltr">${HTML_ESC(tok.value)}</bdi>`;
  }).join('');
}

// ============================================================================
// 4. Native WordprocessingML OMML (<m:oMath>) + BiDi-Safe Runs Builder
// ============================================================================
function ommlRun(text, { size = 22, color = '0A1628', bold = false, underline = false, shading = '', upright = false, csFont = 'Arial' } = {}) {
  const s = String(text ?? '');
  const hasArLetter = /[\u0621-\u064A]/.test(s);
  const hasArDigit = /[\u0660-\u0669\u066B\u066C]/.test(s);
  const useNor = upright || hasArLetter || hasArDigit;
  const rFonts = hasArLetter || hasArDigit
    ? `<w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math" w:cs="${XML_ESC(csFont)}"/>`
    : '<w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math" w:cs="Cambria Math"/>';
  const langXml = hasArLetter
    ? '<w:rtl/><w:lang w:val="en-US" w:bidi="ar-SA"/>'
    : '<w:rtl w:val="0"/><w:lang w:val="en-US"/>';
  const uXml = underline === 'thick' ? '<w:u w:val="thick"/>' : underline ? '<w:u w:val="single"/>' : '';
  const sXml = shading && /^[0-9A-Fa-f]{6}$/.test(shading) ? `<w:shd w:val="clear" w:color="auto" w:fill="${shading}"/>` : '';
  return `<m:r>${useNor ? '<m:rPr><m:nor/></m:rPr>' : ''}<w:rPr>${rFonts}`
    + `${bold ? '<w:b/><w:bCs/>' : ''}<w:color w:val="${color}"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/>${uXml}${sXml}${langXml}</w:rPr>`
    + `<m:t xml:space="preserve">${XML_ESC(s)}</m:t></m:r>`;
}

export function buildOmmlMatrixXml(lhs, rows, runOpts = {}) {
  const cols = rows[0].length;
  const rowsXml = rows.map(r => `<m:mr>${r.map(c => `<m:e>${ommlRun(c, runOpts)}</m:e>`).join('')}</m:mr>`).join('');
  const lhsXml = lhs ? ommlRun(lhs + ' ', runOpts) : '';
  return `<m:oMath>${lhsXml}<m:d><m:dPr><m:begChr m:val="["/><m:endChr m:val="]"/></m:dPr><m:e>`
    + `<m:m><m:mPr><m:mcs><m:mc><m:mcPr><m:count m:val="${cols}"/><m:mcJc m:val="center"/></m:mcPr></m:mc></m:mcs></m:mPr>`
    + `${rowsXml}</m:m></m:e></m:d></m:oMath>`;
}

export function buildOmmlFractionExprXml(parts, runOpts = {}) {
  const inner = parts.map(p => (p.kind === 'frac'
    ? `<m:f><m:num>${ommlRun(p.num, runOpts)}</m:num><m:den>${ommlRun(p.den, runOpts)}</m:den></m:f>`
    : ommlRun(p.value, runOpts))).join('');
  return `<m:oMath>${inner}</m:oMath>`;
}

/**
 * Converts a paragraph string into mixed WordprocessingML runs + native <m:oMath> equations:
 * - Arabic text -> RTL run (`<w:rtl/>`)
 * - Matrices (`[[4,3],[2,5]]`) -> native `<m:oMath><m:d><m:m>`
 * - Fractions (`3/4 + 5/8`, `(2x+4)/(x+2)`) -> native `<m:oMath><m:f>`
 * - Math expressions (`3 × 4`, `(-2, 4)`, `-7`, `f(x) = |2x - 5|`, `< 60%`) -> native `<m:oMath>` (strict LTR, never flips!)
 * - URLs, serials, English phrases -> clean LTR run (`<w:rtl w:val="0"/>`, zero visible control characters!)
 */
function renderSciDocxRuns(val, runXmlFn, { bold, size, color, font, csFont, rtlParagraph }) {
  const segs = splitSciSegments(val);
  if (!segs.length) return '';
  const runs = [];
  if (rtlParagraph) runs.push(runXmlFn('\u200E', { bold, size, color, font, csFont, rtl: false, forceLtr: true }));
  for (const seg of segs) {
    const vertAlign = seg.kind === 'sub' ? 'subscript' : seg.kind === 'sup' ? 'superscript' : '';
    runs.push(runXmlFn(seg.text, { bold, size, color, font, csFont, rtl: false, forceLtr: true, vertAlign }));
  }
  if (rtlParagraph) runs.push(runXmlFn('\u200E', { bold, size, color, font, csFont, rtl: false, forceLtr: true }));
  return runs.join('');
}

export function buildDocxRichContent(text, runXmlFn, { rtlParagraph = true, bold = false, underline = false, shading = '', size = 22, color = '0A1628', font = 'Arial', csFont = font, enableOmml = true, richMode = 'auto' } = {}) {
  const s = String(text ?? '');
  if (!s) return runXmlFn('', { bold, size, color, font, csFont, rtl: rtlParagraph });

  // Pure LTR paragraph without stacked math: preserve native subscripts/superscripts cleanly in Word!
  if (!rtlParagraph && (!enableOmml || !hasTallMath(s))) {
    if (HAS_SS_OR_PHYS_SUB_RE.test(s)) {
      return renderSciDocxRuns(s, runXmlFn, { bold, size, color, font, csFont, rtlParagraph: false });
    }
    return runXmlFn(s, { bold, size, color, font, csFont, rtl: false });
  }

  const tokens = tokenizeMathAndBidi(s);
  if (!tokens.length) return runXmlFn(s, { bold, size, color, font, csFont, rtl: rtlParagraph });

  // In 'auto' mode, split when text contains hard math, scientific/chemical/unit tokens, URLs, or codes.
  if (richMode === 'auto') {
    const hasHardMath = tokens.some(t =>
      t.type === 'matrix' || t.type === 'fraction_expr' || t.type === 'url' || t.type === 'code' || t.type === 'sci'
      || (t.type === 'math' && !t.simpleMul)
    );
    if (!hasHardMath) {
      return runXmlFn(s, { bold, size, color, font, csFont, rtl: rtlParagraph });
    }
  }

  const omOpts = { bold, underline, shading, size, color, csFont };
  const out = [];
  for (const tok of tokens) {
    if (tok.type === 'text') {
      out.push(runXmlFn(tok.value, { bold, size, color, font, csFont, rtl: rtlParagraph }));
    } else if (enableOmml && tok.type === 'matrix') {
      out.push(buildOmmlMatrixXml(tok.lhs, tok.rows, omOpts));
    } else if (enableOmml && tok.type === 'fraction_expr') {
      out.push(buildOmmlFractionExprXml(tok.parts, omOpts));
    } else if (tok.type === 'sci') {
      out.push(renderSciDocxRuns(tok.value, runXmlFn, { bold, size, color, font, csFont, rtlParagraph }));
    } else if (enableOmml && tok.type === 'math') {
      const val = tok.value;
      // Latin/scientific equations with subscripts, superscripts, or Greek variables render far cleaner
      // without Word 16 OMML RTL bounding-box collisions when using native LTR WordprocessingML runs!
      if (/[A-Za-zμµ]/.test(val) && !/[√|]/.test(val)) {
        out.push(renderSciDocxRuns(val, runXmlFn, { bold, size, color, font, csFont, rtlParagraph }));
      } else {
        const upright = !/[A-Za-z]/.test(val);
        out.push(`<m:oMath>${ommlRun(val, { ...omOpts, upright })}</m:oMath>`);
      }
    } else if (tok.type === 'code') {
      const safeCode = rtlParagraph ? `\u200E${tok.value}\u200E` : tok.value;
      out.push(runXmlFn(safeCode, { bold, size, color, font: 'Calibri', csFont: 'Calibri', rtl: false, forceLtr: true }));
    } else {
      const raw = String(tok.value ?? tok.raw ?? '');
      const safeLtr = rtlParagraph && /^[^A-Za-z]|[^A-Za-z]$/.test(raw) ? `\u200E${raw}\u200E` : raw;
      out.push(runXmlFn(safeLtr, { bold, size, color, font, csFont: font, rtl: false, forceLtr: true }));
    }
  }
  return out.join('');
}

// ============================================================================
// 5. Pure-JS ISO/IEC 18004 QR Code Generator (Byte Mode, ECC M, Versions 1–6)
//    + Uncompressed Deterministic PNG Encoder (for Word DOCX & OpenCV scanning!)
// ============================================================================
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(ecCount) {
  let poly = [1];
  for (let i = 0; i < ecCount; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

// QR Version tables for Error Correction Level M (1..9, supports up to 180 UTF-8 bytes)
// [version, size, totalDataBytes, ecPerBlock, numBlocks, alignmentCenters]
const QR_VERSIONS_M = [
  [1, 21, 16, 10, 1, []],
  [2, 25, 28, 16, 1, [6, 18]],
  [3, 29, 44, 26, 1, [6, 22]],
  [4, 33, 64, 18, 2, [6, 26]],
  [5, 37, 86, 24, 2, [6, 30]],
  [6, 41, 108, 16, 4, [6, 34]],
  [7, 45, 124, 18, 4, [6, 22, 38]],
  [8, 49, 154, 22, 4, [6, 24, 42]],
  [9, 53, 182, 22, 5, [6, 26, 46]],
];

// Format info 15-bit strings for ECC Level M (00) + mask 0..7 (ISO/IEC 18004 Annex C)
const QR_FORMAT_M = [0x5412, 0x5125, 0x5E7C, 0x5B4B, 0x45F9, 0x40CE, 0x4F97, 0x4AA0];

export function encodeQrMatrix(text) {
  const raw = new TextEncoder().encode(String(text || ''));
  const spec = QR_VERSIONS_M.find(v => raw.length + 2 <= v[2]) || QR_VERSIONS_M[QR_VERSIONS_M.length - 1];
  const [ver, size, totalData, ecPerBlock, numBlocks, alignCenters] = spec;
  const payload = raw.subarray(0, Math.min(raw.length, totalData - 2));

  // Build bit stream: Byte mode (0100) + 8-bit length + bytes + terminator + pad bytes
  const bits = [];
  const pushBits = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  pushBits(0b0100, 4);
  pushBits(payload.length, 8);
  for (const b of payload) pushBits(b, 8);
  const maxBits = totalData * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const dataBytes = new Uint8Array(totalData);
  for (let i = 0; i < bits.length / 8; i++) {
    let v = 0;
    for (let k = 0; k < 8; k++) v = (v << 1) | bits[i * 8 + k];
    dataBytes[i] = v;
  }
  let padIdx = bits.length / 8;
  let padToggle = 0;
  while (padIdx < totalData) {
    dataBytes[padIdx++] = padToggle++ % 2 === 0 ? 0xEC : 0x11;
  }

  // Split into RS blocks (handles equal & 2-group unequal sizes for Versions 1..9 ECC-M)
  const shortLen = Math.floor(totalData / numBlocks);
  const shortBlocks = numBlocks - (totalData % numBlocks);
  const dataBlocks = [];
  const ecBlocks = [];
  for (let b = 0, off = 0; b < numBlocks; b++) {
    const len = shortLen + (b >= shortBlocks ? 1 : 0);
    const blk = dataBytes.subarray(off, off += len);
    dataBlocks.push(blk);
    ecBlocks.push(rsEncode(blk, ecPerBlock));
  }

  // Interleave codewords
  const codewords = [];
  for (let i = 0; i <= shortLen; i++) for (let b = 0; b < numBlocks; b++) if (i < dataBlocks[b].length) codewords.push(dataBlocks[b][i]);
  for (let i = 0; i < ecPerBlock; i++) for (let b = 0; b < numBlocks; b++) codewords.push(ecBlocks[b][i]);

  // Initialize module grid & function mask
  const mod = new Uint8Array(size * size);
  const isFunc = new Uint8Array(size * size);
  const setFunc = (r, c, dark) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    mod[r * size + c] = dark ? 1 : 0;
    isFunc[r * size + c] = 1;
  };

  // Finder patterns + separators
  const drawFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark = inOuter && (
          dr === 0 || dr === 6 || dc === 0 || dc === 6
          || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)
        );
        setFunc(r0 + dr, c0 + dc, dark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  for (const ar of alignCenters) {
    for (const ac of alignCenters) {
      if ((ar === 6 && ac === 6) || (ar === 6 && ac === size - 7) || (ar === size - 7 && ac === 6)) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFunc(ar + dr, ac + dc, dist !== 1);
        }
      }
    }
  }

  // Dark module & reserve format info areas
  setFunc(size - 8, 8, 1);
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFunc(8, i, 0);
      setFunc(i, 8, 0);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunc(8, size - 1 - i, 0);
    if (i < 7) setFunc(size - 1 - i, 8, 0);
  }
  if (ver >= 7) {
    let rem = ver << 12;
    for (let i = 5; i >= 0; i--) if (rem & (1 << (i + 12))) rem ^= 0x1F25 << i;
    const vi = (ver << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = (vi >> i) & 1, a = Math.floor(i / 3), b = size - 11 + (i % 3);
      setFunc(a, b, dark);
      setFunc(b, a, dark);
    }
  }

  // Place data bits in upward/downward zigzag
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let vert = 0; vert < size; vert++) {
      const r = upward ? (size - 1 - vert) : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (isFunc[r * size + c]) continue;
        let bit = 0;
        if (bitIdx < totalBits) {
          bit = (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
          bitIdx++;
        }
        mod[r * size + c] = bit;
      }
    }
  }

  // Evaluate 8 standard masks and pick minimum penalty
  const maskCond = (k, r, c) => {
    switch (k) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (((r >> 1) + Math.floor(c / 3)) % 2) === 0;
      case 5: return ((r * c) % 2 + (r * c) % 3) === 0;
      case 6: return (((r * c) % 2 + (r * c) % 3) % 2) === 0;
      default: return (((r + c) % 2 + (r * c) % 3) % 2) === 0;
    }
  };

  function applyMask(k) {
    const g = mod.slice();
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isFunc[r * size + c] && maskCond(k, r, c)) {
          g[r * size + c] ^= 1;
        }
      }
    }
    const fmt = QR_FORMAT_M[k];
    // Bit 0 is LSB, bit 14 is MSB
    const b = i => (fmt >> i) & 1;
    // Top-left horizontal & vertical
    for (let i = 0; i <= 5; i++) g[8 * size + i] = b(14 - i);
    g[8 * size + 7] = b(8);
    g[8 * size + 8] = b(7);
    g[7 * size + 8] = b(6);
    for (let i = 0; i <= 5; i++) g[(5 - i) * size + 8] = b(5 - i);
    // Top-right horizontal (bits 7..0 left to right) & bottom-left vertical (bits 14..8 bottom to top)
    for (let i = 0; i < 8; i++) g[8 * size + (size - 8 + i)] = b(7 - i);
    for (let i = 0; i < 7; i++) g[(size - 1 - i) * size + 8] = b(14 - i);
    return g;
  }

  function penalty(g) {
    let p = 0;
    for (let r = 0; r < size; r++) {
      let run = 1;
      for (let c = 1; c < size; c++) {
        if (g[r * size + c] === g[r * size + c - 1]) run++;
        else { if (run >= 5) p += 3 + (run - 5); run = 1; }
      }
      if (run >= 5) p += 3 + (run - 5);
    }
    for (let c = 0; c < size; c++) {
      let run = 1;
      for (let r = 1; r < size; r++) {
        if (g[r * size + c] === g[(r - 1) * size + c]) run++;
        else { if (run >= 5) p += 3 + (run - 5); run = 1; }
      }
      if (run >= 5) p += 3 + (run - 5);
    }
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const v = g[r * size + c];
        if (v === g[r * size + c + 1] && v === g[(r + 1) * size + c] && v === g[(r + 1) * size + c + 1]) p += 3;
      }
    }
    let dark = 0;
    for (let i = 0; i < g.length; i++) dark += g[i];
    const pct = (dark * 100) / g.length;
    p += Math.floor(Math.abs(pct - 50) / 5) * 10;
    return p;
  }

  let best = null;
  let bestScore = Infinity;
  for (let k = 0; k < 8; k++) {
    const cand = applyMask(k);
    const sc = penalty(cand);
    if (sc < bestScore) { bestScore = sc; best = cand; }
  }
  return { size, modules: best };
}

export function renderQrSvg(text, { px = 96, quiet = 4, alt = 'رمز QR للتحقق' } = {}) {
  const { size, modules } = encodeQrMatrix(text);
  const full = size + quiet * 2;
  const rects = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r * size + c]) {
        rects.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${full} ${full}" shape-rendering="crispEdges" role="img" aria-label="${HTML_ESC(alt)}">`
    + `<rect width="${full}" height="${full}" fill="#ffffff"/>`
    + `<path d="${rects.join('')}" fill="#000000"/></svg>`;
}

// CRC-32 & Adler-32 for deterministic, zero-dependency PNG encoding
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[i] = c >>> 0;
}
function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function adler32(bytes) {
  let a = 1, b = 0;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}
function pngChunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)), false);
  return out;
}

/** Encodes an 8-bit grayscale pixel buffer into a valid deterministic PNG (zlib stored blocks). */
export function encodeGrayscalePng(width, height, grayPixels) {
  const stride = width + 1;
  const raw = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter None
    raw.set(grayPixels.subarray(y * width, (y + 1) * width), y * stride + 1);
  }
  // Wrap raw in zlib stored blocks (max 65535 bytes per block)
  const blockCount = Math.ceil(raw.length / 65535) || 1;
  const zlib = new Uint8Array(2 + blockCount * 5 + raw.length + 4);
  zlib[0] = 0x78;
  zlib[1] = 0x01;
  let zOff = 2;
  let rOff = 0;
  for (let b = 0; b < blockCount; b++) {
    const len = Math.min(65535, raw.length - rOff);
    const isFinal = b === blockCount - 1 ? 1 : 0;
    zlib[zOff++] = isFinal;
    zlib[zOff++] = len & 0xFF;
    zlib[zOff++] = (len >>> 8) & 0xFF;
    const nlen = (~len) & 0xFFFF;
    zlib[zOff++] = nlen & 0xFF;
    zlib[zOff++] = (nlen >>> 8) & 0xFF;
    zlib.set(raw.subarray(rOff, rOff + len), zOff);
    zOff += len;
    rOff += len;
  }
  const adl = adler32(raw);
  zlib[zOff++] = (adl >>> 24) & 0xFF;
  zlib[zOff++] = (adl >>> 16) & 0xFF;
  zlib[zOff++] = (adl >>> 8) & 0xFF;
  zlib[zOff++] = adl & 0xFF;

  const ihdr = new Uint8Array(13);
  const idv = new DataView(ihdr.buffer);
  idv.setUint32(0, width, false);
  idv.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth 8
  ihdr[9] = 0; // grayscale
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;

  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const cIhdr = pngChunk('IHDR', ihdr);
  const cIdat = pngChunk('IDAT', zlib);
  const cIend = pngChunk('IEND', new Uint8Array(0));
  const png = new Uint8Array(sig.length + cIhdr.length + cIdat.length + cIend.length);
  let off = 0;
  for (const part of [sig, cIhdr, cIdat, cIend]) { png.set(part, off); off += part.length; }
  return png;
}

/** Generates a scannable grayscale PNG Uint8Array for any URL/code (ideal for Word .docx embedding). */
export function renderQrPngBytes(text, { modulePx = 4, quiet = 4 } = {}) {
  const { size, modules } = encodeQrMatrix(text);
  const dim = (size + quiet * 2) * modulePx;
  const gray = new Uint8Array(dim * dim).fill(255);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!modules[r * size + c]) continue;
      const y0 = (r + quiet) * modulePx;
      const x0 = (c + quiet) * modulePx;
      for (let dy = 0; dy < modulePx; dy++) {
        gray.fill(0, (y0 + dy) * dim + x0, (y0 + dy) * dim + x0 + modulePx);
      }
    }
  }
  return { bytes: encodeGrayscalePng(dim, dim, gray), width: dim, height: dim };
}

/** Real 264×80 monochrome print PNG raster for the v5.0 Wisaa lockup (used in Word 2016/Docs/LibreOffice fallback). */
const WISAA_LOGO_MONO_PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAQgAAABQCAIAAABqPnyGAAAQAElEQVR4nOydd3gU1frHz6WJNOkQEAQRIUSRGkJAQKSXQABDL4IgXYoUkRIkEvAnRVpA4FGqXMAAISgEEEliCKAoJSAgifSEhI6GIvj73Mx99pk7O9t3446ezx95ds/MbGZnznve9/2+Z87m+vPPP4VEIvlfcgiJRGKGNAyJRAdpGBKJDtIwJBIdpGFIJDpIw5BIdJCGIZHoIA1DItFBGoZEooM0DIlEB2kYEokO0jAkEh2kYUgkOkjDkBiJH374QWQL0jAkhuHq1asxMTEiW8glJBKDEB8fn5iYKLIF6TEkhmHTpk07d+68e/eu8DzSMP4TtubPn/9fKpo0aXLv3j0h8SYuXboUFRX18OHDVatWCc8jDUNiDEaMGPHgwQNeTJkyJT09XXgYaRgSA7Bs2bKtW7cqr2/dutW1a1dPr1UgDUPi7URHR7/zzjvqln379g0dOtSjtiENQ+K93LlzJywsLCgoSAmi1CxdujQ4ODg5OVl4BmMbxqNHj7Zv396lS5eSJUuaUmde04KC8dtvvwmJMUERGT58eJkyZcgoLHmGbdu2VapUqWPHjiTljx8/Fm7lXwZdV4oLsXHjxsGDBzOoWNrn6aefnj59OteXF1Y+invQqFGj33//3dTSuHFj3HeBAgWEJNuJi4vjzn799dfnzp2z8xBExebNmzMa4kPy5csn3IEhPcaNGzdCQkJ69OhhxSogMzNz/Pjx7du3T01NFRKD8Oqrry5cuPCXX35JSUkhtciRw1oXbdCgAYZ0+/btLVu29OzZ011WIYxoGOjZLVu2jIyMtHP/vXv34hDOnz8vJIaiQoUK8+fPP3z4cPHixXV3YCu18IYNG+bMmVO4G4MZBk5gyJAh33//vUNHnT17dsCAAYwrQmI0atWqxe3GSNSNuJHNmzdrpCr3YrC5UlQ9if6F4+A3pk2bNm/ePLJzIfEYGRkZR44cIda9mUXu3LmLFClStGjR0qVL16xZ03qyZ4nnnnsuJiamXr16fKDSsnLlys6dOwtPYiTDSEtL++STT4RTMMZUrFjxyZMnnnC7kp9//pmMmTGLyMfKbrVr1yYr6N69e0BAgHCEypUrT5o0ady4cbwmdurXr5/wMEYKpah9cgPULYUKFfrwww9J1P744w/ktYcPH544ceKtt97SHEhOhqKH55VW4XbS09MHDhzo6+uLQ7ZuFSJLAFywYEH9+vXr1KmzZs0a4QjDhg3D+fBixowZwvMYxjDu379P51a3MIpwoRlIELOVHo/j9vPzW758eUJCgiljK1eu3Lffftu2bVshcTfIR88///yKFSuEg3Dj+vTpw9j/66+/2nkIYRgli1KlSiGmC89jGMO4fv16UlKS6W2ePHkINF944QXdnRmTduzYUbhwYezkm2++qVu3rpC4FZQMdPCRI0e6Mg35u+++w9XY7zooU1CsyJ4s0TA5BrUI9ZxKf3//GjVqWNkfY/j8888Rxcn8hMStELs2bdr04sWLwmUIBHAdmBl1WJs7I7tnW0nKMB7jypUr6uI0HrxgwYJW9mdc6dChw9/MKpQpMK1ataIqr8x/4Qt269Ztz549bp8TYQnuQlBQkFuswsSIESMWLVpkc7dnnnmmTZs2Ilsw6qOtSrb9z9Fe+bL79u0bNGiQZqIECua/s6hatSp/q1evLjwMA/ypU6es7FCyZEmGdjz2s88+6+Pjg3SLFVGLWLdunZWjsA0M3lJsbKJs2bIiWzCMYZB7YQammV1nzpy5deuWIlP87cEbzJkzZ8KECVb2Qa8js0Iz9ajMQF735ZdfWtqKG585c2bXrl11t0ZERLB11qxZlg6nCLt//37hHRgmlGKoUJsBska2LRjhUUhekZiXLFlCf6KSNWbMGM0OjAU2rUKBIKdXr16HDh0SnoF8YMqUKZa2kovjzSxZBRD6hoeHU2m1NJzFxsbGxcUJZ+G/E2ciB3MNO3XqRHpZrVo1uo0SdqJMOvJhxvEYZcqUQZ89ePCg8pbuMnjwYHSnFi1a2BNQsb9SjrXprLOTu3fvEjTHx8ebWk6fPk3/y5s3r6mFrVa6owa86Lvvvkv/IBwX7mbu3LlXr17V3UTNbv369cIOyNoPHDjQrFmzS5cumW9du3YtHVrYDYakVBUpt1uZ8lO+fPkmTZoIRzCMx+BOE4OqW+gEtNSrV4+reeHCBRJT0yaGYW4hYyeuHweNMVD5prJB7c+rVjlgECX8ULdcu3YtMzPT9JbXVDApXAq7oa988cUXwgPMnj1bt53gzU6rUKhSpQqCoe4mQkFhB8eOHRs7diwVKpKZjz76iOzL+kQ4pWTuEEZKvuniJHBohepGRovevXvb+QkpKSkM0l71oAXuXv2WcRS3Zgo2iLmdiBjpdgzh7nUanIbuJH9O1SGrUHj99deJdsynSDPYcX8teXVyLQ4hWFL7WJtwhvQc4SBGmhLCCBEWFuaKEpWRkYHsK9zEjz/+SPXQuk6K4yJzUK/Noxl3NYZB5zNNlSP8Q2jSPEmG2kO3wIfQzteh6lyoUCHNPyUBO378uHArW7Zs0W2fNGmS+QnYg/nMHQVLtfDFixdXrFgxJCTEIasQWXqXE5MXDTbtnGFm6tSpwllIT4lVhDsgyOFMGPleeuml3bt3O11GKF26tPq2cYYm06XYr8mkBw4cSLW4QYMGuXPn5m2xYsUYC0lLNHE5Wja7Cbeya9cu3fa3335bOEXr1q11fRpRsfrtkydPVq1aRcBJBdCJ4kmePHlGjRolHMdghkGHeP/9912ZRmZdg7cfxq2vvvpKZOmkCACYx86dO4Xj0LktxTyXL19WdwUqFXxxxSTUYFqrV6/W5CpEmJiHcB+6A3nHjh2tl1mt4+vra96oFh6Sk5MDAgL69etHDCycAr/knKZvvCf4FNtAeHHOg588eVK4DIn+8uXLGcxMLZgH8bFwHNwFo5ruJlyHejnKWrVqUTvT3bNChQqjR49Wt2D/zp2PLpyG7toAjAjCBXRzCcqCygtip5dfftnmjF0roLg4kXb/91hhQIjUa9eu3aVLF+E4qamp6qkluqSnp6OZWtkhMTFx27Zt6hZC/+bNmws7sP6cuhrNkJ8rVy4r+RVBnXr+C9q0/f/IJpbiT2RQ4QJPPfWUpiVnzpyvvPIKZ96uXTtiJ5t3yjr0EM2jf/ZjvCkhXLXJkycznKgHbEswZhBjIOoFBgYi7DJEqT21Qr58+WhU3wOEkbNnz1p61Jg+N23aNI2E2r9/f4Ii851RmTTrSZIS0OPp5cJByDfS0tJKlSqlu7VEiRLEVJyb8ladxLuO+bJOCi4ahnli1rBhQ+QKaoUa7dE6VPEoU+BeuGVcB/5yL5S/wlmMZBjKfCEiTitJGIEWZoCL50q9+OKLVABtfapgHwRcU5cCOj0S8KJFi/gQkyHx3+niyFCYpWbCEuEQeQLxlSYB4JCoqCh1XUJkeRvOH4FFectHaYQyk81ojIdojR5DFRzvpDZvQibM79NPP8WYhWewFMK5KHybL/xVo0YNf39/e9Yzxz1SJaRc+Nprr3GjhbsxzLpSdDuETks1YC4ohfCWLVsq2qhwBG5Phw4d9u7da2Wf/Pnz21y+jbGKqnOvXr18fHxEllAbHh6uO2kUbS0iIoLeRk7Zt29f9TwI3FdsbCyBIq+PHj2K3OTcqvdcBCoPdB3hDugkBDnmXQVTdGUmAaODOqfnAiLE2QwE6tevz3UODg726BRSYxgGVvHee+8xWGrayb9JxJEsXXGaEBoaOn36dOEZcDv2T9Qh8EtISFDiJWIhXJ+jS6KYQDRDEhVugnDFvASEE6OMLZyCsJDYz6FDgoKCSKYJt4TnMUDyjenOmzdPYxUELTgQMunx48e7aBUiK0uzJ+hyAsIhfIL9PQBN1qTeojPaP1WWLFMd8eN5LMU/zqH7QCmCsnAWh9TtNm3aJCUlIXhkj1UIQxgGSadmOGdYZRzFJJxbjsUcPz8/uq/wAAy0BMGU5Ozcn0FRnT8gw2Mq9hw4ZMgQU97iCTgx88YzZ84IZ1m2bJk9u5HGrFy5cseOHZopAhp+PX8pNuHQun9v+yTisxmzF46bHH411aVKrrcn32SuYWFhmmf3GGwqV64s3AfRKraHXuTQMEbYbbPgTUCMbVAe3rJli83oGfskdFa3IOpT9yV3sl6UQKvt0aOHUnBUwNtY0q+cA/3UvPHEiRPCKTjwwIEDNnejdMN1M9e+rqalHz1+6szZ5JTzFy9cunL5SppmBz/fF31Ku+Qwvd1j/PTTT5pZdPRg91qFAgFMZGQk4Zl5adkccpv169ffvn3b+v5U7oYOHUo0RZphcx4byjJfzTz+QaXZv3+/Fb9Rp04dZbKqWuJEAEAwEO6DkXvQoEGaxt27dwunIHu2uU/Xrl1Jt9RWcfHS1Y8XLG/bZUBw97dDZ85fvynqwKEfza0C+vboJFzD2w0DiUZdMaB/2FlHcwICM8IzNNk1a9YwBiOSiCxnotSh6Gc4KwbmjRs3koZ2796dFvZPTk5+4403dD9wxowZSkyM8ZAmWVkmjB0+++wz1CrdrdWrV2eIjY6O7ty5s2mCA4dQmdm0aRO9B8fCDurkGHXOlckauqB/aFoIpXQfq7DO1q1bd+3aZaner0CYsGHDBlMFcM+33w0bO+2NPsM2b/36+g0b9ZlyZX0aNfAXruHVqhSFsG7duqmfpaRncL2cqI55GkoT8+fP59yU3ol8zK0lZVRLilxq8iUshGKIqepXqVKlnj17jhw50hUJQVnMRi37Ll261OnpfZZA0Sbc1zzsgYD+wQcf2P8hGRkZVOLuZWFpHy6RMvPv/v0HW6NjNnwZnZrmwI/uTRwzpGM7V0dPrzYMrh2hrfo54D59+mTPj3YaCLRsuiZ2aGpRF0PcCPleYGAgPVvtJSgwO/RTkQEBAehLlqyCcWTFihX9+/fn9f74g3MXrUy7liEcofAzhbZvXG5PPGwd+VNjxobOOmHCBLVViKyfmLCu4TgHoaayaLzaY2Mnmv9uCbQNwuCDBw9a8RWrV6/GKjCGMe99OGHqbEetArp2bue6VQjDGcb58+ddfDb1xo0bFImosAqDgyCGrk9YQuCh2UQy4y4hW8Pw4cNr1qxJiKsOEYmmrE9tYmvv3r3JD/fs2WNpH04YlaV7jx5rN2wN6Ts84eAPwnGeypOnc4dWwh14tVzLyKSRVtD4jh8/jgYqnOLw4cMkzefOnaNWQPhhrGWplPUcgGx7+/btUVFR6sfcTVCJ05VW3cXatWuxRs0z1sgG8fHxmgcBOE/SHqr+NkVwtDjS8cJFi/cZOOZcygVhi0IFC1SrWvnZMqXLlildvlwZwqeCBfIXKJC/aBG3Pc3r7VNCyEoXLlyobqFetnnzZkeXGMRFhIaGmmYuEYWTAaPqCC+GmiOhhUOHIPUwKju00IYTHDlyBNVOU1rhXyMkICHcvHmTrMP+JyUxMyowCYeOklFY2e3pvHlbNW9cFo3HHgAAA3xJREFU6xU/P9/KZXzcWaLRxdsNA52HMV7TyA2IiIho2rSpzWX9iTdOnjz58ccfM85p6mvcWvQuTywz4y6cMAzqKgSK2eAJjx071qJFi7S0NOEarVq1WrVq9ax5n1qJnerVqdGhbbOmjQNFNuLthpGSksL4pzsnhzrDm2++2bp1a19fXxyIKeUiCVGelqbfo/1bmRWLwYwdO1Z4K44aBt8lPDzcLamnPaBQYxuaXyxxiDFjxoweO27MxDCq1+ZbSxQv2r7168HtW5Qo7upcOCfwdsPg9KZOnWqn7uEoSI1EwH5+fsIrccgwKCYiT2WbVSjcuXNn0qRJixcvFg5CPIxmkPnwyaTQ//s9U/uwZKNA/7atXmvc8K8MdL1dlSIqoFBl50Q6R8GPO/3oo/dAYIl5T548OZutQmRNjSFtO3XqVEhIiJ2H+Pv7R0ZGkuD9lHRu9MQwtVXgGQb0CaEK8VHYxL/WKoRRnscgLrI5kc4h6EPEUcOGDfPmHx+z6THq1q07bdo0zNsbvkVqaip1cZQopD9TyY8UrmgWhLskdZTnyc4fPHgYOnP+vrhE07G4iKC2zRrWryO8BsM8wYdQGxQURDlJuExwcPCCBQtMq1F4LeaGUaRIEZTNBg0aEIpQLHPv/Nns4d6934a/G/rzmf88G/xcubJkEe1aN0VvFV6GYQxDZI1JQ4cOtbQknj0wuKLboA/KHzX+S7iWfn3KjLnFihWpU/Pl2jVfwjCEt2IkwxBZuTgFPrJMhx6cqFKlysCBA6kHu/6sn8QVbty8VbSIR56UdDsGMwwT9+/fp9QaExMTGxt74cIF9fL0OXLk8PHxIVJSlgsJCAjwqlWcJYbAqIYhUaBiQ62TWs3MmTNlfOhGpGEYFeprs2bNWrp0KRX9smXLxsXFefSZ738actq58Th9+nSnTp3Kly+/ZMkSZZ7L5cuXd+zYISTuw6i/2voPRHkAcNSoUYmJiZpNJUqUoGLg3MqfEl3kdTQAjx8/jo6OnjhxovnEpKpVq4aHh7dt2zb7y95/b6RheDWPHj1at26dskSDZhNq25w5c+rVq+fNxXvjInMMrwahadeuXRqroHKflJSUkJAQGBgorcJDSMPwasgZRo4cqaw0Q32Gwv+VK1ciIyOrVasmxVmPIuVabyczM7Nv377Vq1fHQpz7ESmJE0jDkEh0+H8AAAD//+yDm9EAAAAGSURBVAMAYJXrg7+nHssAAAAASUVORK5CYII=';

let LOGO_MONO_PNG_BYTES = null;
export function wisaaLogoMonoPrintPng() {
  if (!LOGO_MONO_PNG_BYTES) {
    const bin = atob(WISAA_LOGO_MONO_PNG_B64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    LOGO_MONO_PNG_BYTES = out;
  }
  return LOGO_MONO_PNG_BYTES;
}

/** Crisp framed grayscale fallback PNG (for viewers without Office 16+ <asvg:svgBlip>). */
let DIAGRAM_FALLBACK_PNG = null;
export function fallbackDiagramPng() {
  if (!DIAGRAM_FALLBACK_PNG) {
    const w = 120, h = 72;
    const gray = new Uint8Array(w * h).fill(248);
    for (let x = 0; x < w; x++) {
      gray[x] = 148;
      gray[(h - 1) * w + x] = 148;
    }
    for (let y = 0; y < h; y++) {
      gray[y * w] = 148;
      gray[y * w + (w - 1)] = 148;
    }
    // Subtle geometric axes inside box so non-SVG viewers show a clean framed graphic instead of empty space
    const cy = Math.floor(h / 2), cx = Math.floor(w / 2);
    for (let x = 16; x < w - 16; x++) gray[cy * w + x] = 203;
    for (let y = 14; y < h - 14; y++) gray[y * w + cx] = 203;
    DIAGRAM_FALLBACK_PNG = encodeGrayscalePng(w, h, gray);
  }
  return DIAGRAM_FALLBACK_PNG;
}

/** Tiny 2x2 white PNG fallback kept exported for backward compatibility. */
let WHITE_FALLBACK_PNG = null;
export function fallbackWhitePng() {
  if (!WHITE_FALLBACK_PNG) WHITE_FALLBACK_PNG = encodeGrayscalePng(2, 2, new Uint8Array([255, 255, 255, 255]));
  return WHITE_FALLBACK_PNG;
}
