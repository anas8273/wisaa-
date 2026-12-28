#!/usr/bin/env node
// Wisa'a documents & file-import verification (synthetic data only).
// Usage: node scripts/check-wisaa-documents.mjs [receipt.json]
// Verifies: zip.mjs, xlsx-reader.mjs (Noor-style + Microsoft Forms fixtures, rejections), docx-export.mjs,
// certificates.mjs (200-name batch, bundle, regeneration), real Microsoft Word (COM) and real Chrome PDF output.
import { deflateRawSync } from 'node:zlib';
import { spawnSync, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { buildZip, readZip, ZipError, crc32 } from '../cloudflare/published81/wisaa/zip.mjs';
import { readXlsx, XlsxError, rowsToRecords } from '../cloudflare/published81/wisaa/xlsx-reader.mjs';
import { buildArabicDocx, extractDocxXmlEntries, readDocxXmlEntries } from '../cloudflare/published81/wisaa/docx-export.mjs';
import {
  validateCertificateBatch, renderCertificatesHtml, buildCertificatesDocx, buildCertificateBundle,
  buildCertificateBundleWithManifest, regenerateCertificates, CERTIFICATE_FOOTER_NOTE,
} from '../cloudflare/published81/wisaa/certificates.mjs';

import { resolveBrowserExecutable } from './lib/wisaa-browser-cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EVIDENCE = path.join(ROOT, 'docs/wisaa/evidence/documents-20261201');
const RECEIPT = path.resolve(process.argv[2] || path.join(EVIDENCE, 'receipt.json'));
const WORD_EXE = 'C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE';
const CHROME_EXE = resolveBrowserExecutable() || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
fs.mkdirSync(EVIDENCE, { recursive: true });
fs.mkdirSync(path.join(EVIDENCE, 'fixtures'), { recursive: true });

const checks = [];
const artifacts = [];
const limitations = [];
const env = { node: process.version, platform: `${os.platform()} ${os.release()}`, startedAt: new Date().toISOString() };

async function check(name, fn) {
  const t0 = Date.now();
  try {
    const details = await fn();
    checks.push({ name, passed: true, ms: Date.now() - t0, details: details ?? null });
    console.log(`PASS ${name}`);
  } catch (err) {
    checks.push({ name, passed: false, ms: Date.now() - t0, error: String(err?.stack || err) });
    console.log(`FAIL ${name}\n  ${String(err?.message || err)}`);
  }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }
function eq(a, b, msg) {
  const ja = JSON.stringify(a); const jb = JSON.stringify(b);
  if (ja !== jb) throw new Error(`${msg}: expected ${jb} got ${ja}`);
}
async function expectCode(promiseFn, code) {
  try { await promiseFn(); } catch (e) { if (e.code === code) return { code, messageAr: e.messageAr || e.message }; throw new Error(`expected ${code}, got ${e.code || e.message}`); }
  throw new Error(`expected ${code}, got success`);
}
function saveArtifact(rel, bytes) {
  const p = path.join(EVIDENCE, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, bytes);
  artifacts.push({ file: path.relative(ROOT, p).replace(/\\/g, '/'), bytes: fs.statSync(p).size, sha256: crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex') });
  return p;
}

// ---------------------------------------------------------------------------------------------
// Independent fixture ZIP writer (real deflate via node:zlib) — deliberately NOT using zip.mjs.
function fixtureZip(files, { encryptFlagOn = null } = {}) {
  const enc = new TextEncoder();
  const locals = []; const centrals = []; let offset = 0;
  for (const f of files) {
    const name = Buffer.from(enc.encode(f.name));
    const raw = Buffer.from(typeof f.content === 'string' ? enc.encode(f.content) : f.content);
    const data = deflateRawSync(raw, { level: 9 });
    const crc = crc32(raw);
    const flags = 0x0800 | (encryptFlagOn === f.name ? 0x1 : 0);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(flags, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(name.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(flags, 8); ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(offset, 42);
    locals.push(lh, name, data); centrals.push(ch, name);
    offset += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(files.length, 8); eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, cd, eocd]));
}

const xe = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colL = i => { let n = i + 1, s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };

// Builds a real .xlsx: strings → sharedStrings (t="s"), numbers → n, booleans → b, null/undefined → no cell (sparse),
// {inline}, {rich:[{text,bold}]}, {err}, {str}, {blankStyled:true} (styled empty cell).
function makeXlsx(sheets, { merges = {} } = {}) {
  const sst = []; const sstIdx = new Map();
  const addS = (key, xml) => { if (!sstIdx.has(key)) { sstIdx.set(key, sst.length); sst.push(xml); } return sstIdx.get(key); };
  const sheetXml = sheets.map((sh, si) => {
    let maxC = 0;
    const rowsXml = sh.rows.map((row, ri) => {
      if (!row) return '';
      maxC = Math.max(maxC, row.length);
      const cells = row.map((v, ci) => {
        const ref = `${colL(ci)}${ri + 1}`;
        if (v === null || v === undefined) return '';
        if (typeof v === 'number') return `<c r="${ref}"><v>${v}</v></c>`;
        if (typeof v === 'boolean') return `<c r="${ref}" t="b"><v>${v ? 1 : 0}</v></c>`;
        if (typeof v === 'string') return `<c r="${ref}" t="s"><v>${addS('s:' + v, `<si><t xml:space="preserve">${xe(v)}</t></si>`)}</v></c>`;
        if (v.inline !== undefined) return `<c r="${ref}" t="inlineStr"><is><t>${xe(v.inline)}</t></is></c>`;
        if (v.rich) return `<c r="${ref}" t="s"><v>${addS('r:' + JSON.stringify(v.rich), `<si>${v.rich.map(r => `<r>${r.bold ? '<rPr><b/><sz val="11"/></rPr>' : ''}<t xml:space="preserve">${xe(r.text)}</t></r>`).join('')}<rPh sb="0" eb="1"><t>PHONETIC</t></rPh></si>`)}</v></c>`;
        if (v.err) return `<c r="${ref}" t="e"><v>${xe(v.err)}</v></c>`;
        if (v.str !== undefined) return `<c r="${ref}" t="str"><f>A1</f><v>${xe(v.str)}</v></c>`;
        if (v.blankStyled) return `<c r="${ref}" s="1"/>`;
        return '';
      }).join('');
      return `<row r="${ri + 1}">${cells}</row>`;
    }).join('');
    const m = merges[si] ? `<mergeCells count="${merges[si].length}">${merges[si].map(r => `<mergeCell ref="${r}"/>`).join('')}</mergeCells>` : '';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><outlinePr summaryBelow="0"/></sheetPr><dimension ref="A1:${colL(Math.max(0, maxC - 1))}${sh.rows.length}"/><sheetViews><sheetView rightToLeft="1" workbookViewId="0"/></sheetViews><sheetData>${rowsXml}</sheetData>${m}</worksheet>`;
  });
  const files = [
    { name: '[Content_Types].xml', content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` },
    { name: '_rels/.rels', content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    // sheets listed in REVERSE rId order to prove mapping goes through workbook.xml.rels, not file names
    { name: 'xl/workbook.xml', content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${sheets.map((sh, i) => `<sheet name="${xe(sh.name)}" sheetId="${i + 1}" r:id="rIdS${i + 1}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdSST" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rIdSty" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${sheets.map((_, i) => `<Relationship Id="rIdS${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${sheets.length - i}.xml"/>`).join('')}</Relationships>` },
    { name: 'xl/styles.xml', content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Arial"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="0" fillId="1" borderId="0" xfId="0" applyFill="1"/></cellXfs></styleSheet>` },
  ];
  // file sheetN.xml holds sheets[length-N] (reverse mapping)
  sheetXml.forEach((xml, i) => files.push({ name: `xl/worksheets/sheet${sheets.length - i}.xml`, content: xml }));
  files.push({ name: 'xl/sharedStrings.xml', content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${sst.length}" uniqueCount="${sst.length}">${sst.join('')}</sst>` });
  return fixtureZip(files);
}

// ---------------------------------------------------------------------------------------------
// a. XLSX
const noorHeader = ['م', { rich: [{ text: 'اسم ', bold: true }, { text: 'الطالب' }] }, 'رقم الهوية', 'الاختبار القصير', 'المشاركة', 'الواجبات', 'القراءة & الكتابة', 'المجموع'];
const noorSheets = [
  {
    name: 'الأول متوسط (أ)',
    rows: [
      ['كشف رصد درجات — الفصل الدراسي الأول'],
      noorHeader,
      ['١', 'أحمد محمد العتيبي', '١٠٢٣٤٥٦٧٨٩', 18.5, 10, 9, 15, 52.5],
      ['٢', 'خالد سعد القحطاني', '١٠٩٨٧٦٥٤٣٢', 'غائب', 8, null, 12, 20],
      ['٣', 'عبدالله فهد الدوسري', '١١٢٢٣٣٤٤٥٥', 0, 'لم يرصد', 10, { blankStyled: true }, 10],
      ['٤', 'يوسف <علي> الشهري', '١٢٣٤٥٦٧٨٩٠', 20, 10, 10, 20, 60],
      ['', 'المجموع', null, 38.5, 28, 29, 47, 142.5],
    ],
  },
  {
    name: 'الأول متوسط (ب)',
    rows: [
      ['كشف رصد درجات — الفصل الدراسي الأول'],
      noorHeader,
      ['١', 'سلمان ناصر الحربي', '١٣٣٣٤٤٤٥٥٥', 17, 9, 8, 14, 48],
      ['٢', 'تركي ماجد الزهراني', '١٤٤٤٥٥٥٦٦٦', { err: '#N/A' }, 7, 6, { inline: 'معفى' }, 13],
      ['٣', 'Faisal Al-Mutairi', '١٥٥٥٦٦٦٧٧٧', 16, true, 9, 13, { str: '38' }],
      ['', 'المجموع', null, 33, 16, 23, 27, 99],
    ],
  },
];

const formsHeader = ['ID', 'Start time', 'Completion time', 'Email', 'Name', 'Total points', 'Quiz feedback',
  'س1: ما ناتج ٣ × ٤؟', 'Points - س1: ما ناتج ٣ × ٤؟', 'Feedback - س1: ما ناتج ٣ × ٤؟',
  'س2: اكتب عاصمة المملكة', 'Points - س2: اكتب عاصمة المملكة', 'س3: اختر الكسور المتكافئة'];
const formsRows = [
  formsHeader,
  [1, 46354.375, 46354.381944, 'stu001@school.example', 'أحمد محمد العتيبي', 3, null, '12', 1, null, 'الرياض', 1, '1/2;2/4'],
  [2, 46354.376, 46354.383, 'stu002@school.example', 'خالد سعد القحطاني', 1, 'راجع جدول الضرب', '7', 0, 'الإجابة الصحيحة 12', 'الرياض', 1, null],
  [3, 46354.4, 46354.41, 'stu001@school.example', 'أحمد محمد العتيبي', 2, null, '12', 1, null, 'جدة', 0, '1/2;2/4'],
  [4, 46354.5, 46354.52, 'visitor@other.example', 'زائر غير مسجل', 0, null, '10', 0, null, '', 0, null],
  [5, 46354.6, 46354.61, 'stu003@school.example', 'عبدالله فهد الدوسري', 3, null, '١٢', 1, null, 'الرياض', 1, '1/2;2/4'],
];

await check('xlsx: Noor-style 2-sheet workbook (real deflate + sharedStrings + rich text + rels mapping)', async () => {
  const bytes = makeXlsx(noorSheets, { merges: { 0: ['A1:H1'], 1: ['A1:H1'] } });
  saveArtifact('fixtures/noor-two-classes.xlsx', bytes);
  const { sheets, warnings } = await readXlsx(bytes);
  eq(sheets.map(s => s.name), ['الأول متوسط (أ)', 'الأول متوسط (ب)'], 'sheet names/order');
  const [a, b] = sheets;
  eq(a.rows[1], ['م', 'اسم الطالب', 'رقم الهوية', 'الاختبار القصير', 'المشاركة', 'الواجبات', 'القراءة & الكتابة', 'المجموع'], 'header row (rich text joined, phonetic ignored, entity decoded)');
  eq(a.rows[0], ['كشف رصد درجات — الفصل الدراسي الأول', null, null, null, null, null, null, null], 'title row padded with nulls');
  eq(a.rows[2], ['١', 'أحمد محمد العتيبي', '١٠٢٣٤٥٦٧٨٩', 18.5, 10, 9, 15, 52.5], 'row 3 exact');
  eq(a.rows[3], ['٢', 'خالد سعد القحطاني', '١٠٩٨٧٦٥٤٣٢', 'غائب', 8, null, 12, 20], 'absent + sparse blank stays null');
  eq(a.rows[4], ['٣', 'عبدالله فهد الدوسري', '١١٢٢٣٣٤٤٥٥', 0, 'لم يرصد', 10, null, 10], 'real zero stays 0; styled blank stays null');
  eq(a.rows[5][1], 'يوسف <علي> الشهري', 'escaped markup decoded');
  eq(a.rows[6], [null, 'المجموع', null, 38.5, 28, 29, 47, 142.5], 'totals row; empty-string serial → null');
  assert(typeof a.rows[2][0] === 'string' && typeof a.rows[2][3] === 'number', 'types');
  eq(a.merges, ['A1:H1'], 'merges');
  eq(a.dimension, 'A1:H7', 'dimension');
  eq(b.rows[3], ['٢', 'تركي ماجد الزهراني', '١٤٤٤٥٥٥٦٦٦', '#N/A', 7, 6, 'معفى', 13], 'error + inlineStr');
  eq(b.rows[4], ['٣', 'Faisal Al-Mutairi', '١٥٥٥٦٦٦٧٧٧', 16, true, 9, 13, '38'], 'boolean + formula string kept as string');
  assert(warnings.some(w => w.code === 'error_cells' && w.sheet === 'الأول متوسط (ب)'), 'error cell warning');
  const recs = rowsToRecords(a.rows, { headerRowIndex: 1 });
  eq(recs.records.length, 5, 'records excluding header');
  return { sheets: sheets.map(s => ({ name: s.name, rows: s.rows.length, dimension: s.dimension })), warnings, sampleRow: a.rows[3] };
});

await check('xlsx: Microsoft Forms export layout (duplicate attempts + non-roster respondent)', async () => {
  const bytes = makeXlsx([{ name: 'Sheet1', rows: formsRows }]);
  saveArtifact('fixtures/ms-forms-export.xlsx', bytes);
  const { sheets } = await readXlsx(bytes);
  const rows = sheets[0].rows;
  eq(rows[0], formsHeader, 'Forms header row exact');
  eq(rows.length, 6, 'row count');
  eq(rows[1], [1, 46354.375, 46354.381944, 'stu001@school.example', 'أحمد محمد العتيبي', 3, null, '12', 1, null, 'الرياض', 1, '1/2;2/4'], 'row 1 exact');
  eq(rows[4][10], null, 'empty-string answer stays null (not 0)');
  eq(rows[5][7], '١٢', 'Arabic-Indic answer preserved as text');
  const { records } = rowsToRecords(rows);
  const roster = new Set(['stu001@school.example', 'stu002@school.example', 'stu003@school.example']);
  const byEmail = new Map();
  for (const r of records) byEmail.set(r.Email, (byEmail.get(r.Email) || 0) + 1);
  const duplicates = [...byEmail].filter(([, n]) => n > 1).map(([e]) => e);
  const nonRoster = records.filter(r => !roster.has(r.Email)).map(r => r.Email);
  eq(duplicates, ['stu001@school.example'], 'duplicate attempt detected');
  eq(nonRoster, ['visitor@other.example'], 'non-roster respondent detected');
  eq(records.map(r => r['Total points']), [3, 1, 2, 0, 3], 'Total points numeric');
  return { rows: rows.length, duplicates, nonRoster };
});

await check('xlsx: rejections (.xls OLE, encrypted OOXML, garbage, docx-as-xlsx, encrypted zip entry, truncation)', async () => {
  const ole = new Uint8Array(4096); ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  const xls = await expectCode(() => readXlsx(ole), 'xls_legacy_unsupported');
  const encOle = new Uint8Array(4096); encOle.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  encOle.set(Buffer.from('EncryptionInfo', 'utf16le'), 1024);
  const enc = await expectCode(() => readXlsx(encOle), 'xlsx_encrypted');
  const garbage = new Uint8Array(crypto.randomBytes(2048)); garbage[0] = 0x47;
  const garb = await expectCode(() => readXlsx(garbage), 'xlsx_not_zip');
  const docxBytes = buildArabicDocx({ title: 'ليس جدولًا' });
  const notWb = await expectCode(() => readXlsx(docxBytes), 'xlsx_no_workbook');
  const encZip = fixtureZip([{ name: 'xl/workbook.xml', content: '<workbook/>' }], { encryptFlagOn: 'xl/workbook.xml' });
  const encEntry = await expectCode(() => readXlsx(encZip), 'xlsx_encrypted');
  const truncated = await readXlsx(makeXlsx(noorSheets), { maxRows: 3, maxCols: 4 });
  assert(truncated.sheets[0].rows.length === 3 && truncated.sheets[0].rows[0].length === 4, 'limits applied');
  assert(truncated.warnings.some(w => w.code === 'rows_truncated') && truncated.warnings.some(w => w.code === 'cols_truncated'), 'truncation warnings');
  assert(/xlsx/.test(xls.messageAr) && /[\u0600-\u06FF]/.test(xls.messageAr), 'Arabic message for xls');
  return { xls, enc, garb, notWb, encEntry, truncationWarnings: truncated.warnings };
});

await check('zip: store/deflate round trip, CRC, zip-bomb + entry-count + path-traversal guards', async () => {
  const files = [{ name: 'a.txt', content: 'وِساع '.repeat(2000) }, { name: 'dir/b.bin', content: new Uint8Array([0, 1, 2, 255]) }];
  const stored = buildZip(files);
  const deflated = await buildZip(files, { compress: true });
  assert(deflated.length < stored.length, 'deflate smaller');
  for (const z of [stored, deflated]) {
    const m = await readZip(z);
    eq(new TextDecoder().decode(m.get('a.txt')), 'وِساع '.repeat(2000), 'text round trip');
    eq([...m.get('dir/b.bin')], [0, 1, 2, 255], 'binary round trip');
  }
  const bombRaw = new Uint8Array(60 * 1024 * 1024);
  const bomb = fixtureZip([{ name: 'zeros.bin', content: bombRaw }]);
  const bombErr = await expectCode(() => readZip(bomb), 'zip_bomb');
  const many = buildZip(Array.from({ length: 30 }, (_, i) => ({ name: `f${i}.txt`, content: 'x' })));
  const manyErr = await expectCode(() => readZip(many, { maxEntries: 10 }), 'zip_too_many_entries');
  const evil = fixtureZip([{ name: '../evil.txt', content: 'x' }]);
  const travErr = await expectCode(() => readZip(evil), 'zip_bad_name');
  const corrupt = deflated.slice(); corrupt[60] ^= 0xff;
  let corruptCode = null;
  try { await readZip(corrupt); } catch (e) { corruptCode = e.code; }
  assert(corruptCode && corruptCode.startsWith('zip_'), 'corruption detected');
  return { stored: stored.length, deflated: deflated.length, bombFixtureBytes: bomb.length, bombErr: bombErr.code, manyErr: manyErr.code, travErr: travErr.code, corruptCode };
});

// ---------------------------------------------------------------------------------------------
// docx sample report
const reportRows = Array.from({ length: 40 }, (_, i) => [
  String(i + 1), `طالب تجريبي رقم ${i + 1}`, String(10 + (i % 11)), i % 7 === 0 ? 'غائب' : 'حاضر', i % 5 === 0 ? 'يحتاج دعمًا في الكسور & النسب' : '',
]);
const reportDocx = buildArabicDocx({
  title: 'تقرير تحليل اختبار الرياضيات — بيانات تجريبية',
  subtitle: 'الصف الأول المتوسط — نموذج اصطناعي للتحقق من التصدير',
  documentIdentity: 'مدرسة تجريبية (اصطناعية)',
  contentStatus: 'مسودة',
  approvalStatus: 'لم يقدم',
  issuedAt: '2026-12-01',
  sections: [
    { heading: 'ملخص', body: 'متوسط الصف 14.6 من 20.\nنسبة الإتقان 62%.', sourceRef: 'snap_synthetic_001' },
  ],
  tables: [
    { caption: 'تفصيل الطلاب (40 صفًا، رأس الجدول يتكرر في كل صفحة)', headers: ['م', 'اسم الطالب', 'الدرجة', 'الحضور', 'ملاحظة'], rows: reportRows },
    { caption: 'ملحق: جدول في صفحة مستقلة', headers: ['البند', 'القيمة'], rows: [['عدد الطلاب', '40']], pageBreakBefore: true },
  ],
});
const reportPath = saveArtifact('sample-report.docx', reportDocx);

await check('docx: package parts, rels, content types, header/footer fields, schema-ordered RTL markup', async () => {
  const e = extractDocxXmlEntries(reportDocx);
  for (const p of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/settings.xml', 'word/header1.xml', 'word/footer1.xml', 'docProps/core.xml', 'docProps/app.xml', 'word/_rels/document.xml.rels']) assert(e[p], `missing ${p}`);
  const doc = e['word/document.xml'];
  for (const tok of ['<w:bidi/>', '<w:rtl/>', '<w:tblHeader/>', '<w:cantSplit/>', '<w:keepNext/>', '<w:pageBreakBefore/>', '<w:bidiVisual/>', '<w:tblGrid>', 'w:w="11906"', 'r:id="rIdHeader1"']) assert(doc.includes(tok), `document.xml lacks ${tok}`);
  assert(e['word/footer1.xml'].includes(' PAGE ') && e['word/footer1.xml'].includes(' NUMPAGES '), 'page fields');
  assert(doc.includes('الكسور &amp; النسب'), 'escaping');
  assert(!/<w:pPr><w:bidi\/><w:jc/.test(doc), 'pPr order fixed (spacing before jc)');
  const ct = e['[Content_Types].xml'];
  for (const p of ['/word/styles.xml', '/word/settings.xml', '/word/header1.xml', '/word/footer1.xml', '/docProps/core.xml', '/docProps/app.xml']) assert(ct.includes(`PartName="${p}"`), `content type ${p}`);
  const asyncRead = await readDocxXmlEntries(reportDocx);
  eq(Object.keys(asyncRead).sort(), Object.keys(e).sort(), 'async reader parity');
  const land = extractDocxXmlEntries(buildArabicDocx({ title: 'x', orientation: 'landscape' }))['word/document.xml'];
  assert(land.includes('w:orient="landscape"') && land.includes('w:w="16838"'), 'landscape');
  const det1 = buildArabicDocx({ title: 'ثابت', issuedAt: '2026-12-01' }); const det2 = buildArabicDocx({ title: 'ثابت', issuedAt: '2026-12-01' });
  assert(Buffer.compare(Buffer.from(det1), Buffer.from(det2)) === 0, 'deterministic output');
  const pages = extractDocxXmlEntries(buildArabicDocx({ title: 'p', pages: [{ paragraphs: [{ text: 'صفحة 1' }] }, { paragraphs: [{ text: 'صفحة 2' }] }, { blocks: [{ type: 'table', headers: ['أ'], rows: [['ب']] }] }] }))['word/document.xml'];
  eq((pages.match(/<w:pageBreakBefore\/>/g) || []).length, 2, 'pages option: one break per extra page');
  return { parts: Object.keys(e).length, bytes: reportDocx.length };
});

// ---------------------------------------------------------------------------------------------
// b. certificates
const firstM = ['محمد', 'أحمد', 'عبدالله', 'خالد', 'فهد', 'سعود', 'ناصر', 'تركي', 'فيصل', 'سلطان'];
const firstF = ['نورة', 'سارة', 'ريم', 'لمى', 'هيا', 'جود', 'رهف', 'شهد', 'دانة', 'غلا'];
const fathers = ['عبدالرحمن', 'إبراهيم', 'سليمان', 'عمر', 'يوسف', 'حمد', 'منصور', 'ماجد', 'بندر', 'راشد'];
const families = ['العتيبي', 'القحطاني', 'الدوسري', 'الشهري', 'الزهراني', 'الحربي', 'المطيري', 'الغامدي', 'السبيعي', 'العنزي'];
const certRows = [];
for (let i = 0; i < 200; i++) {
  const female = i % 2 === 1;
  const first = (female ? firstF : firstM)[i % 10];
  const name = `${first} ${fathers[Math.floor(i / 10) % 10]} ${families[Math.floor(i / 20) % 10]}`;
  certRows.push({ name, gender: female ? 'f' : 'm', criterion: i % 3 === 0 ? 'التفوق الدراسي' : (i % 3 === 1 ? 'الانضباط والمواظبة' : '') });
}
// page 2 (index 1): very long female name (> 60 chars)
certRows[1] = { name: 'سارة بنت عبدالرحمن بن إبراهيم بن سليمان بن عبدالعزيز بن محمد آل عبدالكريم القحطاني', gender: 'f', criterion: 'التفوق الدراسي' };
certRows[77] = { name: 'محمد بن عبدالله بن عبدالرحمن بن فهد بن سعود بن ناصر بن تركي بن فيصل آل سلطان الدوسري الغامدي', gender: 'm' };
certRows[20] = { name: 'Sara Al-Qahtani 2', gender: 'f', criterion: 'Robotics Club' };
certRows[33] = { name: 'محمد Ali الحربي', gender: 'm' };
certRows[44] = { name: 'لمى 3 العنزي', gender: 'female' };
// two duplicates (second is a diacritics/spacing variant of the first)
certRows[10] = { ...certRows[3] };
certRows[150] = { name: `  ${certRows[50].name.replace('محمد', 'مُحمّد')} `, gender: 'm' };
const certTemplate = {
  schoolName: 'مدرسة الأفق التجريبية (بيانات اصطناعية)',
  title: 'شهادة شكر وتقدير',
  criterionLabel: 'مجال التميّز',
  issuedAt: '2026-12-01',
  signatories: [{ role: 'رائد النشاط', name: 'أ. سالم التجريبي' }, { role: 'مدير المدرسة', name: 'أ. منصور التجريبي' }],
  serialPrefix: 'WSA',
};
const validation = validateCertificateBatch(certRows);
let bundleInfo = null;

await check('certificates: validation (200 rows, long names, mixed scripts, duplicates flagged not dropped)', async () => {
  eq(validation.items.length, 200, 'no row dropped');
  assert(validation.ok, 'no error-level issues: ' + JSON.stringify(validation.issues.filter(i => i.level === 'error')));
  const dups = validation.issues.filter(i => i.code === 'duplicate_name');
  eq(dups.map(d => [d.index, d.duplicateOf]), [[10, 3], [150, 50]], 'duplicates');
  assert(validation.items[3].flags.includes('duplicate') && validation.items[50].flags.includes('duplicate'), 'first occurrences flagged');
  assert(validation.items[1].longName && validation.items[77].longName, 'long names flagged');
  assert(validation.items[20].flags.includes('containsDigits') && !validation.items[20].flags.includes('mixedScripts'), 'latin-only name');
  assert(validation.items[33].flags.includes('mixedScripts'), 'mixed scripts');
  eq(validation.items[44].gender, 'f', 'gender normalised');
  eq(validation.items[0].fileName, 'cert-001-001.docx', 'arabic-only file name uses index');
  eq(validation.items[20].fileName, 'cert-021-sara-al-qahtani-2.docx', 'ascii slug file name');
  eq(validation.items[150].name, certRows[50].name.replace('محمد', 'مُحمّد'), 'trimmed');
  const bad = validateCertificateBatch([{ name: '' }, { name: '   ' }, { name: 'سارة' }], { maxBatch: 2 });
  assert(!bad.ok && bad.items.length === 3 && bad.items.filter(i => !i.valid).length === 2 && bad.issues.some(i => i.code === 'batch_too_large'), 'empty names + batch limit flagged');
  return { issuesByCode: validation.issues.reduce((m, i) => ({ ...m, [i.code]: (m[i.code] || 0) + 1 }), {}) };
});

const combinedDocx = buildCertificatesDocx(validation.items, certTemplate);
const combinedPath = saveArtifact('certificates-combined.docx', combinedDocx);
const certHtml = renderCertificatesHtml(validation.items, certTemplate);
const htmlPath = saveArtifact('certificates.html', certHtml);

await check('certificates: HTML + combined DOCX structure (escaping, no images, footer note, 200 pages)', async () => {
  eq((certHtml.match(/<section class="cert/g) || []).length, 200, 'HTML sections');
  eq((certHtml.match(/break-after: page/g) || []).length, 1, 'page-break CSS present');
  assert(certHtml.includes('size: A4 landscape') && certHtml.includes('dir="rtl"'), 'A4 landscape RTL');
  assert(!/<img|<svg|<canvas|background-image/i.test(certHtml), 'no signature/stamp images');
  eq((certHtml.split(CERTIFICATE_FOOTER_NOTE).length - 1), 200, 'footer note on each certificate');
  assert(certHtml.includes('WSA-2026-001') && certHtml.includes('WSA-2026-200'), 'serials');
  assert(certHtml.includes('الطالبة') && certHtml.includes('الطالب'), 'gendered salutation');
  const xss = renderCertificatesHtml(validateCertificateBatch([{ name: '<img src=x onerror=alert(1)>"\'&' }]).items, { schoolName: '</title><script>x</script>' });
  assert(!xss.includes('<img') && !xss.includes('<script>') && xss.includes('&lt;img src=x onerror=alert(1)&gt;&quot;&#39;&amp;'), 'HTML escaping');
  const doc = extractDocxXmlEntries(combinedDocx)['word/document.xml'];
  eq((doc.match(/<w:pageBreakBefore\/>/g) || []).length, 199, 'docx page breaks');
  assert(doc.includes('w:orient="landscape"') && doc.includes('<w:pgBorders'), 'landscape + page border');
  assert(!doc.includes('<w:drawing') && !doc.includes('<w:pict'), 'no images in docx');
  return { htmlBytes: certHtml.length, docxBytes: combinedDocx.length };
});

await check('certificates: bundle (200 individual docx + combined + html + manifest) and partial regeneration', async () => {
  const { bytes, manifest } = await buildCertificateBundleWithManifest(validation.items, certTemplate, { generatedAt: '2026-12-01T00:00:00Z' });
  const plain = await buildCertificateBundle(validation.items, certTemplate, { generatedAt: '2026-12-01T00:00:00Z' });
  assert(Buffer.compare(Buffer.from(plain), Buffer.from(bytes)) === 0, 'buildCertificateBundle returns the same zip bytes');
  const entries = await readZip(bytes, { maxEntries: 2000 });
  const certs = [...entries.keys()].filter(n => /^cert-\d{3}-.*\.docx$/.test(n));
  eq(certs.length, 200, 'individual docx count');
  assert(entries.has('combined.docx') && entries.has('certificates.html') && entries.has('manifest.json'), 'combined/html/manifest');
  eq(entries.size, 203, 'total entries');
  const mf = JSON.parse(new TextDecoder().decode(entries.get('manifest.json')));
  eq(mf.count, 200, 'manifest count');
  eq(mf.files.map(f => f.name), validation.items.map(i => i.name), 'manifest names in input order');
  eq(mf.files.map(f => f.index), validation.items.map(i => i.index), 'manifest indexes');
  for (const f of mf.files) {
    const h = crypto.createHash('sha256').update(entries.get(f.fileName)).digest('hex');
    assert(h === f.sha256, `sha mismatch ${f.fileName}`);
  }
  eq(Buffer.compare(Buffer.from(entries.get('combined.docx')), Buffer.from(combinedDocx)), 0, 'combined in bundle identical');
  const one = extractDocxXmlEntries(entries.get(mf.files[1].fileName))['word/document.xml'];
  assert(one.includes(validation.items[1].name.replace(/&/g, '&amp;')) && !one.includes('<w:pageBreakBefore/>'), 'individual docx content');
  const regen = await regenerateCertificates(validation.items, certTemplate, [5, 150]);
  eq(regen.files.length, 2, 'regenerated exactly 2 files');
  eq(regen.missing, [], 'nothing missing');
  for (const f of regen.files) eq(Buffer.compare(Buffer.from(f.bytes), Buffer.from(entries.get(f.fileName))), 0, `byte-identical ${f.fileName}`);
  const miss = await regenerateCertificates(validation.items, certTemplate, [999]);
  eq(miss.missing, [999], 'unknown index reported');
  bundleInfo = { bytes: bytes.length, entries: entries.size, regenerated: regen.files.map(f => ({ index: f.index, fileName: f.fileName, sha256: f.sha256 })) };
  if (bytes.length < 25 * 1024 * 1024) saveArtifact('certificates-bundle.zip', bytes);
  else limitations.push(`certificates-bundle.zip not saved (${bytes.length} bytes ≥ 25MB)`);
  return bundleInfo;
});

// ---------------------------------------------------------------------------------------------
// c. Microsoft Word via COM
function listWinword() {
  try {
    const out = execFileSync('tasklist', ['/FI', 'IMAGENAME eq WINWORD.EXE', '/FO', 'CSV', '/NH'], { encoding: 'utf8' });
    return new Set([...out.matchAll(/"WINWORD\.EXE","(\d+)"/gi)].map(m => Number(m[1])));
  } catch { return new Set(); }
}

const wordPdfReport = path.join(EVIDENCE, 'sample-report-word.pdf');
const wordPdfCerts = path.join(EVIDENCE, 'certificates-word.pdf');
await check('word: Microsoft Word 16 opens report + 200-certificate docx via COM, page counts, PDF export', async () => {
  if (!fs.existsSync(WORD_EXE)) throw new Error('WINWORD.EXE not found');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wisaa-word-'));
  const resultJson = path.join(tmp, 'word-result.json');
  const jobs = [
    { label: 'report', docx: reportPath, pdf: wordPdfReport },
    { label: 'certificates', docx: combinedPath, pdf: wordPdfCerts },
  ];
  for (const j of jobs) if (fs.existsSync(j.pdf)) fs.unlinkSync(j.pdf);
  const ps1 = path.join(tmp, 'word-check.ps1');
  fs.writeFileSync(ps1, `
$ErrorActionPreference = 'Stop'
$jobs = Get-Content -Raw -Encoding UTF8 '${path.join(tmp, 'jobs.json')}' | ConvertFrom-Json
$out = [ordered]@{ wordVersion = $null; startedPid = $null; jobs = @(); fatal = $null }
$before = @(Get-Process WINWORD -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
$word = $null
Add-Type -AssemblyName System.IO.Compression.FileSystem
try {
  $word = New-Object -ComObject Word.Application
  $after = @(Get-Process WINWORD -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
  $out.startedPid = @($after | Where-Object { $before -notcontains $_ })
  $word.Visible = $false
  $word.DisplayAlerts = 0
  $out.wordVersion = $word.Version + ' build ' + $word.Build
  $m = [Type]::Missing
  foreach ($j in $jobs) {
    $r = [ordered]@{ label = $j.label; opened = $false; error = $null; pages = $null; tables = $null; headerRepeats = $null; orientation = $null; pdfSaved = $false; xmlParts = 0; xmlErrors = @(); textHasSerialFirst = $null; textHasSerialLast = $null; docName = $null }
    try {
      $zip = [System.IO.Compression.ZipFile]::OpenRead($j.docx)
      try {
        foreach ($e in $zip.Entries) {
          if ($e.FullName -match '\\.(xml|rels)$') {
            $sr = New-Object System.IO.StreamReader($e.Open(), [System.Text.Encoding]::UTF8)
            $txt = $sr.ReadToEnd(); $sr.Close()
            try { [xml]$x = $txt; $r.xmlParts++ } catch { $r.xmlErrors += ($e.FullName + ': ' + $_.Exception.Message) }
          }
        }
      } finally { $zip.Dispose() }
      $doc = $word.Documents.Open([string]$j.docx, $false, $true, $false)
      try {
        $r.opened = $true
        $r.docName = $doc.Name
        $doc.Repaginate()
        $r.pages = $doc.ComputeStatistics(2)
        $r.tables = $doc.Tables.Count
        if ($doc.Tables.Count -ge 2) { $r.headerRepeats = $doc.Tables.Item(2).Rows.Item(1).HeadingFormat }
        $r.orientation = $doc.PageSetup.Orientation
        $t = $doc.Content.Text
        $r.textHasSerialFirst = $t.Contains('WSA-2026-001')
        $r.textHasSerialLast = $t.Contains('WSA-2026-200')
        $doc.SaveAs2($j.pdf, 17)
        $r.pdfSaved = Test-Path $j.pdf
      } finally { $doc.Close(0) | Out-Null; [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($doc) }
    } catch { $r.error = $_.Exception.Message }
    $out.jobs += $r
  }
} catch { $out.fatal = $_.Exception.Message }
finally {
  if ($word) { try { $word.Quit(0) } catch {} ; [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) }
  [GC]::Collect(); [GC]::WaitForPendingFinalizers()
  Start-Sleep -Seconds 2
  foreach ($p in @($out.startedPid)) { if ($p) { Stop-Process -Id $p -Force -ErrorAction SilentlyContinue } }
  $out | ConvertTo-Json -Depth 6 | Set-Content -Encoding UTF8 '${resultJson}'
}
`, 'utf8');
  fs.writeFileSync(path.join(tmp, 'jobs.json'), JSON.stringify(jobs), 'utf8');
  const before = listWinword();
  const t0 = Date.now();
  const res = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps1], { encoding: 'utf8', timeout: 600_000 });
  const elapsed = Date.now() - t0;
  const leftover = [...listWinword()].filter(p => !before.has(p));
  for (const p of leftover) { try { process.kill(p); } catch { /* ignore */ } }
  if (res.error) throw new Error(`powershell failed: ${res.error.message}; killed=${leftover}`);
  if (!fs.existsSync(resultJson)) throw new Error(`no Word result; stderr=${res.stderr}`);
  const out = JSON.parse(fs.readFileSync(resultJson, 'utf8').replace(/^\uFEFF/, ''));
  out.elapsedMs = elapsed; out.killedLeftoverPids = leftover;
  env.word = out.wordVersion;
  if (out.fatal) throw new Error('Word fatal: ' + out.fatal);
  const rep = out.jobs.find(j => j.label === 'report');
  const cer = out.jobs.find(j => j.label === 'certificates');
  assert(rep.opened && !rep.error, 'report open: ' + rep.error);
  assert(cer.opened && !cer.error, 'certificates open: ' + cer.error);
  assert(rep.xmlErrors.length === 0 && cer.xmlErrors.length === 0, 'XML well-formedness (System.Xml)');
  assert(rep.pages >= 2, `report pages ${rep.pages}`);
  assert(rep.headerRepeats === -1 || rep.headerRepeats === true, `table header repeat flag ${rep.headerRepeats}`);
  eq(cer.pages, 200, 'Word certificate page count');
  eq(cer.orientation, 1, 'Word landscape orientation (wdOrientLandscape=1)');
  assert(cer.textHasSerialFirst && cer.textHasSerialLast, 'serials in Word text');
  assert(rep.pdfSaved && cer.pdfSaved, 'PDF saved');
  artifacts.push({ file: path.relative(ROOT, wordPdfReport).replace(/\\/g, '/'), bytes: fs.statSync(wordPdfReport).size });
  artifacts.push({ file: path.relative(ROOT, wordPdfCerts).replace(/\\/g, '/'), bytes: fs.statSync(wordPdfCerts).size });
  return out;
});

// ---------------------------------------------------------------------------------------------
// d. Chrome PDF + pdfjs
const chromePdf = path.join(EVIDENCE, 'certificates-chrome.pdf');
let pdfjs = null;
try { pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs'); } catch (e) { limitations.push('pdfjs-dist not loadable: ' + e.message); }
const stdFonts = pathToFileURL(path.join(ROOT, 'node_modules/pdfjs-dist/standard_fonts/')).href;
async function openPdf(file) {
  return pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), standardFontDataUrl: stdFonts, useSystemFonts: false, verbosity: 0 }).promise;
}
const stripAr = s => s.normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '').replace(/\s+/g, '');
async function pageText(doc, n) {
  const p = await doc.getPage(n);
  const tc = await p.getTextContent();
  return tc.items.map(i => i.str).join(' ');
}
function arabicFound(text, name) {
  const t = stripAr(text); const n = stripAr(name);
  return { logical: t.includes(n), reversed: t.includes([...n].reverse().join('')) };
}

await check('chrome: headless print-to-pdf of certificates.html → 200 pages; pdfjs text on pages 1, 2, 200', async () => {
  if (!fs.existsSync(CHROME_EXE)) throw new Error('chrome.exe not found');
  if (!pdfjs) throw new Error('pdfjs unavailable');
  if (fs.existsSync(chromePdf)) fs.unlinkSync(chromePdf);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'wisaa-chrome-'));
  const chromeArgs = ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage'] : []),
    `--user-data-dir=${profile}`, '--no-pdf-header-footer', `--print-to-pdf=${chromePdf}`, pathToFileURL(htmlPath).href];
  const res = spawnSync(CHROME_EXE, chromeArgs, { encoding: 'utf8', timeout: 240_000 });
  if (res.error) throw new Error('chrome failed: ' + res.error.message);
  assert(fs.existsSync(chromePdf), 'chrome PDF missing; stderr=' + (res.stderr || '').slice(-500));
  artifacts.push({ file: path.relative(ROOT, chromePdf).replace(/\\/g, '/'), bytes: fs.statSync(chromePdf).size });
  const doc = await openPdf(chromePdf);
  eq(doc.numPages, 200, 'Chrome PDF page count');
  const pages = {};
  for (const [n, idx] of [[1, 0], [2, 1], [200, 199]]) {
    const text = await pageText(doc, n);
    const serial = `WSA-2026-${String(idx + 1).padStart(3, '0')}`;
    const ar = arabicFound(text, validation.items[idx].name);
    pages[n] = { serialFound: text.includes(serial), arabicNameLogical: ar.logical, arabicNameReversed: ar.reversed, footerNoteFound: arabicFound(text, CERTIFICATE_FOOTER_NOTE).logical, sample: text.slice(0, 160) };
    assert(pages[n].serialFound, `serial ${serial} on page ${n}`);
  }
  const arabicOk = Object.values(pages).every(p => p.arabicNameLogical || p.arabicNameReversed);
  if (!arabicOk) limitations.push('pdfjs Arabic text extraction from the Chrome PDF did not reproduce every full name verbatim (shaping/ordering); page identity was asserted via the Latin serial token WSA-2026-NNN.');
  // Word PDF cross-check
  let wordPdfPages = null;
  if (fs.existsSync(wordPdfCerts)) {
    const wd = await openPdf(wordPdfCerts);
    wordPdfPages = wd.numPages;
    eq(wordPdfPages, 200, 'Word-exported PDF page count');
    const w2 = await pageText(wd, 2);
    pages.word2 = { serialFound: w2.includes('WSA-2026-002'), ...arabicFound(w2, validation.items[1].name) };
    assert(pages.word2.serialFound, 'serial on Word PDF page 2');
  }
  return { chromePages: doc.numPages, wordPdfPages, pages, arabicExtractionAllFound: arabicOk };
});

// ---------------------------------------------------------------------------------------------
// e. PNG renders of pages 1, 2 (long name), 200
await check('render: PNG snapshots of Chrome PDF pages 1, 2 (long name), 200 (+ Word PDF pages 1-2)', async () => {
  if (!pdfjs || !fs.existsSync(chromePdf)) throw new Error('Chrome PDF unavailable');
  let canvasLib = null;
  try { canvasLib = await import('@napi-rs/canvas'); } catch { /* fallback below */ }
  const rendered = [];
  if (canvasLib) {
    const renderPdf = async (file, list, prefix) => {
      const doc = await openPdf(file);
      for (const n of list) {
        const page = await doc.getPage(n);
        const viewport = page.getViewport({ scale: 1.5 });
        const canvas = canvasLib.createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        const png = canvas.toBuffer('image/png');
        const rel = `${prefix}-page-${String(n).padStart(3, '0')}.png`;
        saveArtifact(rel, png);
        rendered.push({ file: rel, width: canvas.width, height: canvas.height, bytes: png.length });
      }
    };
    await renderPdf(chromePdf, [1, 2, 200], 'certificates-chrome');
    if (fs.existsSync(wordPdfCerts)) await renderPdf(wordPdfCerts, [1, 2], 'certificates-word');
    if (fs.existsSync(wordPdfReport)) await renderPdf(wordPdfReport, [1, 2], 'sample-report-word');
    return { method: 'pdfjs-dist + @napi-rs/canvas (rasterised from the real PDFs)', rendered };
  }
  // Fallback: Chrome screenshots of single-certificate HTML pages
  for (const idx of [0, 1, 199]) {
    const single = renderCertificatesHtml([validation.items[idx]], certTemplate);
    const tmpHtml = path.join(os.tmpdir(), `wisaa-cert-${idx}.html`);
    fs.writeFileSync(tmpHtml, single);
    const out = path.join(EVIDENCE, `certificates-chrome-page-${String(idx + 1).padStart(3, '0')}.png`);
    spawnSync(CHROME_EXE, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--window-size=1123,794', `--screenshot=${out}`, pathToFileURL(tmpHtml).href], { timeout: 60_000 });
    rendered.push({ file: path.basename(out) });
  }
  return { method: 'Chrome headless --screenshot of single-certificate HTML (no canvas library)', rendered };
});

// ---------------------------------------------------------------------------------------------
limitations.push(
  'All names, schools and grades are synthetic; no real student or school data was used.',
  'Word check proves Word 16 opened both files via COM (DisplayAlerts=0, read-only) without raising an error, paginated them and exported PDFs; it is not an OpenXML SDK schema validation and no human has inspected the Word layout visually.',
  'PNG renders are machine rasterisations of the PDFs (pdfjs); fonts in the rasterisation may differ slightly from Acrobat/Word display.',
  'xlsx-reader returns Excel date cells as serial numbers (no number-format based date conversion); fixtures are generated by this script, not saved by Microsoft Excel or exported by Noor/Microsoft Forms.',
);
const failed = checks.filter(c => !c.passed);
const receipt = {
  passed: failed.length === 0,
  generatedAt: new Date().toISOString(),
  scope: 'private local verification — synthetic data only',
  environment: env,
  total: checks.length,
  passedCount: checks.length - failed.length,
  failedCount: failed.length,
  checks,
  artifacts,
  limitations,
};
fs.mkdirSync(path.dirname(RECEIPT), { recursive: true });
fs.writeFileSync(RECEIPT, JSON.stringify(receipt, null, 2) + '\n');
console.log(`\n${receipt.passedCount}/${receipt.total} checks passed → ${path.relative(ROOT, RECEIPT)}`);
if (!receipt.passed) process.exit(1);
