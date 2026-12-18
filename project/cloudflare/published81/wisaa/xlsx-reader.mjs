// Pure-ESM .xlsx reader for Wisa'a (وِساع). Runs in Cloudflare Workers and Node 22+ (no dependencies).
// readXlsx(bytes, {maxSheets=20, maxRows=5000, maxCols=200})
//   → { sheets: [{ name, state, rows, dimension, declaredDimension, merges }], warnings: [] }
// Values: numbers → number, booleans → boolean, text → string (Arabic-Indic digits preserved as text),
// blank / missing cells → null (never 0). Errors (#N/A…) → their literal string plus a warning.
// Date cells are returned as Excel serial numbers (no style-based conversion).

import { readZip, ZipError, decodeUtf8 } from './zip.mjs';

export class XlsxError extends Error {
  constructor(code, messageAr, detail) {
    super(messageAr);
    this.name = 'XlsxError';
    this.code = code;
    this.messageAr = messageAr;
    if (detail) this.detail = detail;
  }
}

export const XLSX_ERROR_MESSAGES = {
  xls_legacy_unsupported: 'صيغة Excel القديمة (.xls) غير مدعومة. افتح الملف في Excel واحفظه بصيغة .xlsx ثم أعد رفعه.',
  xlsx_encrypted: 'الملف محمي بكلمة مرور أو مشفّر. أزل الحماية من Excel ثم أعد رفعه.',
  xlsx_not_zip: 'الملف ليس ملف Excel صالحًا (.xlsx).',
  xlsx_corrupt: 'تعذّرت قراءة ملف Excel؛ قد يكون تالفًا أو غير مكتمل.',
  xlsx_no_workbook: 'لا يحتوي الملف على مصنف Excel (قد يكون ملف Word أو PowerPoint).',
  xlsx_too_large: 'ملف Excel أكبر من الحد المسموح للمعالجة.',
  xlsx_no_sheets: 'لا يحتوي المصنف على أوراق قابلة للقراءة.',
};

function fail(code, detail) {
  throw new XlsxError(code, XLSX_ERROR_MESSAGES[code] || code, detail);
}

const OLE_SIG = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

function hasUtf16(bytes, word, limit = 1 << 20) {
  const pat = [];
  for (const ch of word) { pat.push(ch.charCodeAt(0) & 0xff, 0); }
  const end = Math.min(bytes.length, limit) - pat.length;
  outer: for (let i = 0; i <= end; i++) {
    for (let j = 0; j < pat.length; j++) if (bytes[i + j] !== pat[j]) continue outer;
    return true;
  }
  return false;
}

/** Detects the container kind without parsing: 'xlsx-zip' | 'ole-xls' | 'ole-encrypted' | 'unknown'. */
export function sniffSpreadsheet(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length >= 8 && OLE_SIG.every((v, i) => b[i] === v)) {
    return hasUtf16(b, 'EncryptionInfo') || hasUtf16(b, 'EncryptedPackage') ? 'ole-encrypted' : 'ole-xls';
  }
  if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5) && (b[3] === 4 || b[3] === 6)) return 'xlsx-zip';
  return 'unknown';
}

// ---------- tiny XML helpers (sufficient for SpreadsheetML) ----------

export function decodeXmlEntities(s) {
  if (!s) return '';
  let out = s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (m, e) => {
    if (e === 'amp') return '&';
    if (e === 'lt') return '<';
    if (e === 'gt') return '>';
    if (e === 'quot') return '"';
    if (e === 'apos') return "'";
    const cp = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    try { return String.fromCodePoint(cp); } catch { return ''; }
  });
  // OOXML escape for control characters: _xHHHH_  (and _x005F_ escapes a literal underscore)
  out = out.replace(/_x([0-9A-Fa-f]{4})_/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
  return out;
}

function stripPrefixes(xml) {
  // <x:row> → <row>, </x:row> → </row>; attributes untouched
  return xml.replace(/<(\/?)[A-Za-z_][\w.-]*:(?=[A-Za-z_])/g, '<$1');
}

function attrs(s) {
  const out = {};
  const re = /([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(s))) out[m[1]] = decodeXmlEntities(m[3] ?? m[4] ?? '');
  return out;
}

function textOfRuns(xml) {
  // Concatenate <t> texts, ignoring phonetic runs <rPh>
  const cleaned = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').replace(/<phoneticPr\b[^>]*\/>/g, '');
  let out = '';
  const re = /<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g;
  let m;
  while ((m = re.exec(cleaned))) out += decodeXmlEntities(m[1] || '');
  return out;
}

export function columnLettersToIndex(letters) {
  let n = 0;
  for (const ch of String(letters).toUpperCase()) {
    const c = ch.charCodeAt(0);
    if (c < 65 || c > 90) return -1;
    n = n * 26 + (c - 64);
  }
  return n - 1;
}

export function indexToColumnLetters(idx) {
  let n = idx + 1;
  let s = '';
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

function parseRef(ref) {
  const m = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(String(ref || '').trim());
  if (!m) return null;
  return { col: columnLettersToIndex(m[1]), row: parseInt(m[2], 10) - 1 };
}

function resolveTarget(base, target) {
  if (!target) return '';
  if (target.startsWith('/')) return target.slice(1);
  const parts = base.split('/');
  parts.pop();
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg && seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

function parseRels(xml) {
  const map = new Map();
  if (!xml) return map;
  const re = /<Relationship\b([^>]*?)\/?>/g;
  let m;
  while ((m = re.exec(stripPrefixes(xml)))) {
    const a = attrs(m[1]);
    if (a.Id) map.set(a.Id, { target: a.Target || '', type: a.Type || '', mode: a.TargetMode || '' });
  }
  return map;
}

function parseSharedStrings(xml) {
  if (!xml) return [];
  const list = [];
  const re = /<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g;
  let m;
  const x = stripPrefixes(xml);
  while ((m = re.exec(x))) list.push(textOfRuns(m[1] || ''));
  return list;
}

function parseSheet(xml, shared, { maxRows, maxCols }, warnings, sheetName) {
  const x = stripPrefixes(xml);
  const dimM = /<dimension\b([^>]*?)\/?>/.exec(x);
  const declaredDimension = dimM ? (attrs(dimM[1]).ref || null) : null;
  const merges = [];
  const mergeRe = /<mergeCell\b([^>]*?)\/?>/g;
  let mm;
  while ((mm = mergeRe.exec(x))) { const r = attrs(mm[1]).ref; if (r) merges.push(r); }

  const sdStart = x.indexOf('<sheetData');
  const sdEnd = x.lastIndexOf('</sheetData>');
  const sheetData = sdStart >= 0 && sdEnd > sdStart ? x.slice(sdStart, sdEnd) : '';

  const cellsByRow = new Map();
  let maxRow = -1;
  let maxCol = -1;
  let rowTruncated = false;
  let colTruncated = false;
  let errorCells = 0;
  let nextRow = 0;
  const rowRe = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
  let rm;
  while ((rm = rowRe.exec(sheetData))) {
    const ra = attrs(rm[1]);
    const rowIdx = ra.r ? parseInt(ra.r, 10) - 1 : nextRow;
    nextRow = rowIdx + 1;
    if (!(rowIdx >= 0)) continue;
    if (rowIdx >= maxRows) { rowTruncated = true; break; }
    const inner = rm[2] || '';
    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm;
    let nextCol = 0;
    while ((cm = cellRe.exec(inner))) {
      const ca = attrs(cm[1]);
      const pos = ca.r ? parseRef(ca.r) : null;
      const col = pos ? pos.col : nextCol;
      nextCol = col + 1;
      if (col < 0) continue;
      if (col >= maxCols) { colTruncated = true; continue; }
      const body = cm[2] || '';
      const vM = /<v\b[^>]*?(?:\/>|>([\s\S]*?)<\/v>)/.exec(body);
      const raw = vM ? decodeXmlEntities(vM[1] || '') : null;
      const t = ca.t || 'n';
      let value = null;
      if (t === 's') {
        const idx = raw === null || raw === '' ? NaN : parseInt(raw, 10);
        value = Number.isInteger(idx) && idx >= 0 && idx < shared.length ? shared[idx] : null;
        if (raw !== null && raw !== '' && value === null) warnings.push({ code: 'shared_string_missing', sheet: sheetName, cell: ca.r || null });
      } else if (t === 'inlineStr') {
        const isM = /<is\b[^>]*>([\s\S]*?)<\/is>/.exec(body);
        value = isM ? textOfRuns(isM[1]) : (raw ?? null);
      } else if (t === 'str') {
        value = raw;
      } else if (t === 'b') {
        value = raw === null || raw === '' ? null : (raw.trim() === '1' || raw.trim().toLowerCase() === 'true');
      } else if (t === 'e') {
        value = raw;
        errorCells++;
      } else if (t === 'd') {
        value = raw;
      } else {
        if (raw === null || raw.trim() === '') value = null;
        else {
          const num = Number(raw);
          value = Number.isFinite(num) ? num : raw;
        }
      }
      if (value === '') value = null;
      if (value === null) continue;
      let row = cellsByRow.get(rowIdx);
      if (!row) { row = new Map(); cellsByRow.set(rowIdx, row); }
      row.set(col, value);
      if (rowIdx > maxRow) maxRow = rowIdx;
      if (col > maxCol) maxCol = col;
    }
  }
  if (rowTruncated) warnings.push({ code: 'rows_truncated', sheet: sheetName, limit: maxRows });
  if (colTruncated) warnings.push({ code: 'cols_truncated', sheet: sheetName, limit: maxCols });
  if (errorCells) warnings.push({ code: 'error_cells', sheet: sheetName, count: errorCells });

  const width = maxCol + 1;
  const rows = [];
  for (let r = 0; r <= maxRow; r++) {
    const src = cellsByRow.get(r);
    const arr = new Array(width).fill(null);
    if (src) for (const [c, v] of src) arr[c] = v;
    rows.push(arr);
  }
  const dimension = maxRow >= 0 ? `A1:${indexToColumnLetters(maxCol)}${maxRow + 1}` : null;
  return { rows, dimension, declaredDimension, merges };
}

/**
 * async readXlsx(bytes, {maxSheets=20, maxRows=5000, maxCols=200, maxEntries=2000, maxTotalBytes=50MB})
 */
export async function readXlsx(bytes, {
  maxSheets = 20, maxRows = 5000, maxCols = 200, maxEntries = 2000, maxTotalBytes = 50 * 1024 * 1024,
} = {}) {
  const b = bytes instanceof Uint8Array ? bytes
    : (bytes instanceof ArrayBuffer ? new Uint8Array(bytes)
      : (ArrayBuffer.isView(bytes) ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : null));
  if (!b) fail('xlsx_not_zip');
  const kind = sniffSpreadsheet(b);
  if (kind === 'ole-encrypted') fail('xlsx_encrypted');
  if (kind === 'ole-xls') fail('xls_legacy_unsupported');
  if (kind !== 'xlsx-zip') fail('xlsx_not_zip');

  let files;
  try {
    files = await readZip(b, { maxEntries, maxTotalBytes });
  } catch (err) {
    if (err instanceof ZipError) {
      if (err.code === 'zip_encrypted') fail('xlsx_encrypted', err.code);
      if (err.code === 'zip_bomb' || err.code === 'zip_too_many_entries') fail('xlsx_too_large', err.code);
      fail('xlsx_corrupt', err.code);
    }
    fail('xlsx_corrupt', String(err?.message || err));
  }
  const text = name => (files.has(name) ? decodeUtf8(files.get(name)) : null);

  // Locate workbook via root rels (falls back to the conventional path)
  let workbookPath = 'xl/workbook.xml';
  const rootRels = parseRels(text('_rels/.rels'));
  for (const rel of rootRels.values()) {
    if (/\/officeDocument$/.test(rel.type)) { workbookPath = resolveTarget('', rel.target); break; }
  }
  const workbookXml = text(workbookPath);
  if (!workbookXml || !/<(?:[\w.-]+:)?workbook\b/.test(workbookXml)) fail('xlsx_no_workbook');
  const wbDir = workbookPath.includes('/') ? workbookPath : workbookPath;
  const relsPath = workbookPath.replace(/([^/]+)$/, '_rels/$1.rels');
  const wbRels = parseRels(text(relsPath));

  let sharedPath = null;
  for (const rel of wbRels.values()) {
    if (/\/sharedStrings$/.test(rel.type)) sharedPath = resolveTarget(wbDir, rel.target);
  }
  if (!sharedPath && files.has('xl/sharedStrings.xml')) sharedPath = 'xl/sharedStrings.xml';
  const shared = parseSharedStrings(sharedPath ? text(sharedPath) : null);

  const warnings = [];
  const wb = stripPrefixes(workbookXml);
  if (/<workbookPr\b[^>]*date1904\s*=\s*["'](1|true)["']/.test(wb)) warnings.push({ code: 'date1904' });
  const sheetDefs = [];
  const sheetRe = /<sheet\b([^>]*?)\/?>/g;
  let sm;
  while ((sm = sheetRe.exec(wb))) {
    const a = attrs(sm[1]);
    const rid = a['r:id'] || Object.entries(a).find(([k]) => /(^|:)id$/.test(k) && k !== 'sheetId')?.[1];
    sheetDefs.push({ name: a.name || `Sheet${sheetDefs.length + 1}`, state: a.state || 'visible', rid });
  }
  if (!sheetDefs.length) fail('xlsx_no_sheets');
  if (sheetDefs.length > maxSheets) warnings.push({ code: 'sheets_truncated', limit: maxSheets, total: sheetDefs.length });

  const sheets = [];
  for (const def of sheetDefs.slice(0, maxSheets)) {
    const rel = def.rid ? wbRels.get(def.rid) : null;
    if (rel && !/\/worksheet$/.test(rel.type)) {
      warnings.push({ code: 'non_worksheet_skipped', sheet: def.name, type: rel.type.split('/').pop() });
      continue;
    }
    const path = rel ? resolveTarget(wbDir, rel.target) : null;
    const xml = path ? text(path) : null;
    if (!xml) { warnings.push({ code: 'sheet_part_missing', sheet: def.name }); continue; }
    const parsed = parseSheet(xml, shared, { maxRows, maxCols }, warnings, def.name);
    sheets.push({ name: def.name, state: def.state, ...parsed });
  }
  if (!sheets.length) fail('xlsx_no_sheets');
  return { sheets, warnings };
}

/**
 * Convenience: turns rows into records using a header row.
 * Duplicate/blank headers get suffixes so no column is silently lost.
 */
export function rowsToRecords(rows, { headerRowIndex = 0 } = {}) {
  const hdrRow = Array.isArray(rows?.[headerRowIndex]) ? rows[headerRowIndex] : [];
  const seen = new Map();
  const headers = hdrRow.map((h, i) => {
    let base = h === null || h === undefined || String(h).trim() === '' ? `عمود ${i + 1}` : String(h).trim();
    const n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    return n > 1 ? `${base} (${n})` : base;
  });
  const records = [];
  for (let r = headerRowIndex + 1; r < (rows?.length || 0); r++) {
    const row = rows[r] || [];
    if (row.every(v => v === null)) continue;
    const rec = { __row: r + 1 };
    headers.forEach((h, i) => { rec[h] = row[i] ?? null; });
    records.push(rec);
  }
  return { headers, records };
}
