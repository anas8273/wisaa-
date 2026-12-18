// File imports (XLSX) for Noor result sheets, Microsoft Forms result exports, and school rosters.
// "Import" = the user uploads a file exported from the source system. No live connection to Noor
// or Microsoft is claimed. Persisted imports are keyed by (scope, kind, file sha256).
import {WisaaError, sha256Hex, newId} from './wisaa-http.mjs';
import {readXlsx} from './xlsx-reader.mjs';
import {analyzeCohortScores, matchMicrosoftFormsResults, normalizeArabicName, normalizeArabicDigits} from './analytics-engine.mjs';

const SUMMARY_RE = /^(?:المجموع|الإجمالي|الاجمالي|المتوسط|المعدل|total|average|sum)$/i;
const NAME_HDR = /^(?:اسم\s*الطالب(?:ة)?|الاسم|اسم|الطالب|الطالبة|name|student(?:\s*name)?)$/i;
const SCORE_HDR = /^(?:الدرجة|المجموع\s*الكلي|الدرجة\s*الكلية|total\s*points|score|points|الدرجة\s*النهائية)$/i;
const ID_HDR = /^(?:رقم\s*الهوية|السجل\s*المدني|رقم\s*الطالب|student\s*id)$/i;
const EMAIL_HDR = /^(?:email|البريد|البريد\s*الإلكتروني)$/i;
const CLASS_HDR = /^(?:الفصل|الشعبة|class|section)$/i;

const cell = v => (v === null || v === undefined ? '' : String(v).trim());

export function guessColumns(rows) {
  const scan = Math.min(rows.length, 15);
  for (let r = 0; r < scan; r++) {
    const hdr = (rows[r] || []).map(cell);
    const nameCol = hdr.findIndex(h => NAME_HDR.test(h));
    if (nameCol < 0) continue;
    return {
      headerRow: r, nameCol,
      scoreCol: hdr.findIndex(h => SCORE_HDR.test(h)),
      idCol: hdr.findIndex(h => ID_HDR.test(h)),
      emailCol: hdr.findIndex(h => EMAIL_HDR.test(h)),
      classCol: hdr.findIndex(h => CLASS_HDR.test(h)),
      headers: hdr,
      confident: true,
    };
  }
  return {headerRow: 0, nameCol: -1, scoreCol: -1, idCol: -1, emailCol: -1, classCol: -1, headers: (rows[0] || []).map(cell), confident: false};
}

export async function previewWorkbook(bytes) {
  const book = await readXlsx(bytes);
  return {
    fileSha256: await sha256Hex(bytes),
    warnings: book.warnings || [],
    sheets: book.sheets.map((s, index) => ({index, name: s.name, rowCount: s.rows.length, columns: guessColumns(s.rows), sample: s.rows.slice(0, 12)})),
  };
}

function mappingFor(sheet, mapping) {
  const guess = guessColumns(sheet.rows);
  const m = {...guess, ...Object.fromEntries(Object.entries(mapping || {}).filter(([, v]) => Number.isInteger(v) && v >= -1))};
  if (m.nameCol < 0) throw new WisaaError(422, 'name_column_required', `حدد عمود اسم الطالب في الورقة «${sheet.name}».`);
  return m;
}

function sheetRecords(sheet, m, maxScore) {
  const records = [];
  const skipped = [];
  for (let r = m.headerRow + 1; r < sheet.rows.length; r++) {
    const row = sheet.rows[r] || [];
    const name = cell(row[m.nameCol]);
    if (!name) { if (row.some(v => cell(v))) skipped.push({row: r + 1, reason: 'missing_name'}); continue; }
    if (SUMMARY_RE.test(name)) { skipped.push({row: r + 1, reason: 'summary_row'}); continue; }
    const raw = m.scoreCol >= 0 ? row[m.scoreCol] : null;
    const externalId = m.idCol >= 0 ? normalizeArabicDigits(cell(row[m.idCol])) : '';
    records.push({
      studentId: externalId ? 'ext:' + externalId : 'name:' + normalizeArabicName(name),
      externalId: externalId || null, name, className: m.classCol >= 0 ? cell(row[m.classCol]) : sheet.name,
      score: raw === null || raw === undefined ? '' : (typeof raw === 'number' ? raw : String(raw)), maxScore,
    });
  }
  return {records, skipped};
}

export async function analyzeNoorWorkbook(bytes, {mappingBySheet = {}, maxScore = null, sheets = 'all', passThreshold = null, supportCutoffPct = 60, excellenceCutoffPct = 85} = {}) {
  const book = await readXlsx(bytes);
  const max = Number.isFinite(Number(maxScore)) && Number(maxScore) > 0 ? Number(maxScore) : null;
  const chosen = book.sheets.map((s, i) => ({s, i})).filter(({i}) => sheets === 'all' || (Array.isArray(sheets) && sheets.includes(i)));
  const classes = [];
  const all = [];
  for (const {s, i} of chosen) {
    const m = mappingFor(s, mappingBySheet[i]);
    if (m.scoreCol < 0) throw new WisaaError(422, 'score_column_required', `حدد عمود الدرجة في الورقة «${s.name}».`);
    const {records, skipped} = sheetRecords(s, m, max);
    const analysis = analyzeCohortScores(records, {maxScore: max, passThreshold: passThreshold ?? (max ? max / 2 : null), masteryThreshold: max ? max * excellenceCutoffPct / 100 : null, policyVersion: 'noor-xlsx-v1'});
    const groups = {support: [], excellence: []};
    if (max) for (const g of analysis.gradedItems) {
      const pct = g.score / max * 100;
      if (pct < supportCutoffPct) groups.support.push(g.name);
      else if (pct >= excellenceCutoffPct) groups.excellence.push(g.name);
    }
    classes.push({sheetIndex: i, sheetName: s.name, mapping: {headerRow: m.headerRow, nameCol: m.nameCol, scoreCol: m.scoreCol, idCol: m.idCol}, skipped, analysis, groups});
    all.push(...records);
  }
  const combined = analyzeCohortScores(all, {maxScore: max, passThreshold: passThreshold ?? (max ? max / 2 : null), policyVersion: 'noor-xlsx-v1'});
  return {
    sourceType: 'noor_file_import',
    disclaimerAr: 'تحليل لملف صدّره المستخدم من نور؛ ليس اتصالًا بنظام نور، ولا يُخلط ببطاقة نافس أو درجات التدريب.',
    requiresMaxScoreConfirmation: !max,
    maxScore: max,
    classes,
    combined: {counts: combined.counts, stats: combined.stats, duplicateStudents: combined.duplicateStudents},
    students: all.map(r => ({studentId: r.studentId, name: r.name, className: r.className, score: r.score})),
  };
}

export async function analyzeFormsWorkbook(bytes, roster, {sheetIndex = 0, mapping = {}, maxScore = null} = {}) {
  const book = await readXlsx(bytes);
  const s = book.sheets[sheetIndex];
  if (!s) throw new WisaaError(422, 'sheet_not_found', 'الورقة المطلوبة غير موجودة في الملف.');
  const m = mappingFor(s, mapping);
  if (m.scoreCol < 0) throw new WisaaError(422, 'score_column_required', 'حدد عمود الدرجة (Total points).');
  const rows = [];
  for (let r = m.headerRow + 1; r < s.rows.length; r++) {
    const row = s.rows[r] || [];
    const name = cell(row[m.nameCol]);
    if (!name && !cell(row[m.emailCol])) continue;
    rows.push({name, email: m.emailCol >= 0 ? cell(row[m.emailCol]).toLowerCase() : '', score: row[m.scoreCol], maxScore: Number(maxScore) || null, studentId: undefined});
  }
  const cleanRoster = (Array.isArray(roster) ? roster : []).slice(0, 2000).map(x => ({studentId: String(x.studentId || x.id || '').slice(0, 80) || undefined, name: String(x.name || '').slice(0, 120), email: String(x.email || '').toLowerCase().slice(0, 160)}));
  if (!cleanRoster.length) throw new WisaaError(422, 'roster_required', 'أرفق كشف الفصل لمطابقة المشاركات.');
  // Email is a stronger identifier than name when both sides have it.
  const byEmail = new Map(cleanRoster.filter(x => x.email).map(x => [x.email, x]));
  const prepared = rows.map(r => (r.email && byEmail.has(r.email) ? {...r, studentId: byEmail.get(r.email).studentId || byEmail.get(r.email).name} : r));
  const rosterKeyed = cleanRoster.map(x => ({...x, studentId: x.studentId || x.name}));
  const match = matchMicrosoftFormsResults(rosterKeyed, prepared);
  const max = Number.isFinite(Number(maxScore)) && Number(maxScore) > 0 ? Number(maxScore) : null;
  const cohortRecords = [
    ...match.matched.map(x => ({studentId: x.studentId, name: x.name, score: x.score, maxScore: max})),
    ...match.notSubmitted.map(x => ({studentId: x.studentId || x.id || x.name, name: x.name, score: 'unrecorded', maxScore: max})),
  ];
  const analysis = analyzeCohortScores(cohortRecords, {
    maxScore: max,
    passThreshold: max ? Math.round(max * 50) / 100 : null,
    masteryThreshold: max ? Math.round(max * 85) / 100 : null,
    policyVersion: 'forms-xlsx-v1',
  });
  const groups = {support: [], average: [], excellence: []};
  if (max) {
    for (const g of analysis.gradedItems) {
      const pct = Math.round((g.score / max) * 10000) / 100;
      const entry = {name: g.name, studentRef: g.studentId, score: g.score, maxScore: max, percent: pct};
      if (pct < 60) groups.support.push(entry);
      else if (pct >= 85) groups.excellence.push(entry);
      else groups.average.push(entry);
    }
  }
  return {
    sourceType: 'forms_results_file_import',
    disclaimerAr: 'استيراد ملف نتائج صدّره المستخدم من Microsoft Forms (Excel)؛ عملية مستقلة عن نقل الأسئلة وليست مزامنة حية مع Microsoft.',
    mapping: {headerRow: m.headerRow, nameCol: m.nameCol, emailCol: m.emailCol, scoreCol: m.scoreCol},
    requiresMaxScoreConfirmation: !max,
    maxScore: max,
    analysis,
    groups,
    ...match,
  };
}

export function rosterDiff(previous, incoming) {
  const key = r => r.externalId ? 'ext:' + r.externalId : 'name:' + normalizeArabicName(r.name);
  const prev = new Map((previous || []).map(r => [key(r), r]));
  const seen = new Set();
  const out = {added: [], updated: [], unchanged: [], needsReview: [], absentFromFile: []};
  const prevNames = new Map();
  for (const r of previous || []) {
    const n = normalizeArabicName(r.name);
    prevNames.set(n, (prevNames.get(n) || 0) + 1);
  }
  for (const r of incoming) {
    const k = key(r);
    if (seen.has(k)) { out.needsReview.push({...r, reason: 'duplicate_in_file'}); continue; }
    seen.add(k);
    const before = prev.get(k);
    if (!before) {
      if (!r.externalId && prevNames.get(normalizeArabicName(r.name)) > 1) out.needsReview.push({...r, reason: 'ambiguous_name'});
      else out.added.push(r);
    } else if ((before.className || '') !== (r.className || '')) out.updated.push({...r, previousClass: before.className, change: 'class_transfer'});
    else out.unchanged.push(r);
  }
  // Missing from a partial file is NOT a delete instruction.
  for (const [k, r] of prev) if (!seen.has(k)) out.absentFromFile.push({...r, action: 'kept_no_delete'});
  return out;
}

export async function persistImport(db, actor, kind, fileSha256, mapping, summary, now) {
  const existing = await db.prepare('SELECT id, summary_json, created_at FROM wisaa_imports WHERE scope_id=? AND kind=? AND file_sha256=?').bind(actor.scopeId, kind, fileSha256).first();
  if (existing) return {importId: existing.id, reimport: true, createdAt: existing.created_at};
  const mapJson = JSON.stringify(mapping);
  const sumJson = JSON.stringify(summary);
  if (mapJson.length > 20000 || sumJson.length > 180000) {
    throw new WisaaError(413, 'import_summary_too_large', 'حجم بيانات الاستيراد يتجاوز الحد المسموح للحفظ في دفعة واحدة؛ قسّم الملف إلى فصول أصغر.');
  }
  const id = newId('imp');
  await db.prepare('INSERT INTO wisaa_imports (id, scope_id, owner_id, kind, file_sha256, mapping_json, summary_json, created_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING')
    .bind(id, actor.scopeId, actor.teacherId, kind, fileSha256, mapJson, sumJson, now).run();
  const row = await db.prepare('SELECT id, created_at FROM wisaa_imports WHERE scope_id=? AND kind=? AND file_sha256=?').bind(actor.scopeId, kind, fileSha256).first();
  return {importId: row.id, reimport: row.id !== id, createdAt: row.created_at};
}

export async function previousImport(db, actor, kind, excludeSha) {
  const row = await db.prepare('SELECT summary_json FROM wisaa_imports WHERE scope_id=? AND kind=? AND file_sha256<>? ORDER BY created_at DESC LIMIT 1').bind(actor.scopeId, kind, excludeSha).first();
  if (!row) return null;
  try { return JSON.parse(row.summary_json); } catch { return null; }
}
