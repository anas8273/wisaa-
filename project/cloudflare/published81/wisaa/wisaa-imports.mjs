import {WisaaError, sha256Hex, newId} from './wisaa-http.mjs';
import {readXlsx} from './xlsx-reader.mjs';
import {analyzeCohortScores, matchMicrosoftFormsResults, normalizeArabicName, normalizeArabicDigits} from './analytics-engine.mjs';

const SUMMARY_RE = /^(?:المجموع|الإجمالي|الاجمالي|المتوسط|المعدل|total|average|sum)$/i;
const NAME_HDR = /^(?:اسم\s*الطالب(?:ة)?|الاسم|اسم|الطالب|الطالبة|name|student(?:\s*name)?)$/i;
const SCORE_HDR = /^(?:الدرجة|المجموع\s*الكلي|الدرجة\s*الكلية|total\s*points|score|points|الدرجة\s*النهائية)$/i;
const ID_HDR = /^(?:رقم\s*الهوية|السجل\s*المدني|رقم\s*الطالب|student\s*id)$/i;
const EMAIL_HDR = /^(?:email(?:\s*address)?|البريد|البريد\s*الإلكتروني)$/i;
const CLASS_HDR = /^(?:الفصل|الشعبة|class|section)$/i;

const cell = v => (v == null ? '' : String(v).trim());
const posNum = v => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
const idxOf = (a, re) => a.findIndex(h => re.test(h));

export function guessColumns(rows, allowEmail = false) {
  for (let r = 0, n = Math.min(rows.length, 15); r < n; r++) {
    const hdr = (rows[r] || []).map(cell), nameCol = idxOf(hdr, NAME_HDR), emailCol = idxOf(hdr, EMAIL_HDR);
    if (nameCol < 0 && (!allowEmail || emailCol < 0)) continue;
    return {headerRow: r, nameCol, scoreCol: idxOf(hdr, SCORE_HDR), idCol: idxOf(hdr, ID_HDR), emailCol, classCol: idxOf(hdr, CLASS_HDR), headers: hdr, confident: true};
  }
  return {headerRow: 0, nameCol: -1, scoreCol: -1, idCol: -1, emailCol: -1, classCol: -1, headers: (rows[0] || []).map(cell), confident: false};
}

export async function previewWorkbook(bytes) {
  const b = await readXlsx(bytes);
  return {fileSha256: await sha256Hex(bytes), warnings: b.warnings || [], sheets: b.sheets.map((s, index) => ({index, name: s.name, rowCount: s.rows.length, columns: guessColumns(s.rows), sample: s.rows.slice(0, 12)}))};
}

function mappingFor(sheet, mapping, allowEmail = false) {
  const m = {...guessColumns(sheet.rows, allowEmail), ...Object.fromEntries(Object.entries(mapping || {}).filter(([, v]) => Number.isInteger(v) && v >= -1))};
  if (m.nameCol < 0 && (!allowEmail || m.emailCol < 0)) throw new WisaaError(422, 'name_column_required', `حدد عمود اسم الطالب في الورقة «${sheet.name}».`);
  return m;
}

function sheetRecords(sheet, m, maxScore) {
  const records = [], skipped = [];
  for (let r = m.headerRow + 1; r < sheet.rows.length; r++) {
    const row = sheet.rows[r] || [], name = cell(row[m.nameCol]);
    if (!name) { if (row.some(cell)) skipped.push({row: r + 1, reason: 'missing_name'}); continue; }
    if (SUMMARY_RE.test(name)) { skipped.push({row: r + 1, reason: 'summary_row'}); continue; }
    const raw = m.scoreCol >= 0 ? row[m.scoreCol] : null, externalId = m.idCol >= 0 ? normalizeArabicDigits(cell(row[m.idCol])) : '';
    records.push({studentId: externalId ? 'ext:' + externalId : 'name:' + normalizeArabicName(name), externalId: externalId || null, name, className: m.classCol >= 0 ? cell(row[m.classCol]) : sheet.name, score: raw == null ? '' : (typeof raw === 'number' ? raw : String(raw)), maxScore});
  }
  return {records, skipped};
}

export async function analyzeNoorWorkbook(bytes, {mappingBySheet = {}, maxScore = null, sheets = 'all', passThreshold = null, supportCutoffPct = 60, excellenceCutoffPct = 85} = {}) {
  const book = await readXlsx(bytes), max = posNum(maxScore), classes = [], all = [];
  for (const {s, i} of book.sheets.map((s, i) => ({s, i})).filter(({i}) => sheets === 'all' || (Array.isArray(sheets) && sheets.includes(i)))) {
    const m = mappingFor(s, mappingBySheet[i]);
    if (m.scoreCol < 0) throw new WisaaError(422, 'score_column_required', `حدد عمود الدرجة في الورقة «${s.name}».`);
    const {records, skipped} = sheetRecords(s, m, max);
    const analysis = analyzeCohortScores(records, {maxScore: max, passThreshold: passThreshold ?? (max ? max / 2 : null), masteryThreshold: max ? max * excellenceCutoffPct / 100 : null, policyVersion: 'noor-xlsx-v1'});
    const groups = {support: [], excellence: []};
    if (max) for (const g of analysis.gradedItems) { const p = g.score / max * 100; if (p < supportCutoffPct) groups.support.push(g.name); else if (p >= excellenceCutoffPct) groups.excellence.push(g.name); }
    classes.push({sheetIndex: i, sheetName: s.name, mapping: {headerRow: m.headerRow, nameCol: m.nameCol, scoreCol: m.scoreCol, idCol: m.idCol}, skipped, analysis, groups});
    all.push(...records);
  }
  const combined = analyzeCohortScores(all, {maxScore: max, passThreshold: passThreshold ?? (max ? max / 2 : null), policyVersion: 'noor-xlsx-v1'});
  return {
    sourceType: 'noor_file_import',
    disclaimerAr: 'تحليل لملف صدّره المستخدم من نور؛ ليس اتصالًا بنظام نور، ولا يُخلط ببطاقة نافس أو درجات التدريب.',
    requiresMaxScoreConfirmation: !max, maxScore: max, classes,
    combined: {counts: combined.counts, stats: combined.stats, duplicateStudents: combined.duplicateStudents},
    students: all.map(r => ({studentId: r.studentId, name: r.name, className: r.className, score: r.score})),
  };
}

function parseCsv(t) {
  const s = String(t ?? '').replace(/^\uFEFF/, ''), out = [];
  for (let i = 0, r = [], c = '', q = 0; i <= s.length; i++) {
    const ch = s[i];
    if (q) ch === '"' && s[i + 1] === '"' ? (c += '"', i++) : ch === '"' ? (q = 0) : (c += ch || '');
    else if (ch === '"') q = 1;
    else if (ch === ',') r.push(c), c = '';
    else if (!ch || ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; r.push(c); if (r.some(v => v.trim())) out.push(r); r = []; c = ''; }
    else c += ch;
  }
  return out;
}

const FDISC = 'استيراد ملف نتائج صدّره المستخدم من Microsoft Forms (Excel)؛ عملية مستقلة عن نقل الأسئلة وليست مزامنة حية مع Microsoft.';

function runForms(sheet, roster, {mapping = {}, maxScore = null, previousResponseIds, previousLatestTimestamp} = {}, isCsv) {
  const m = mappingFor(sheet, mapping, isCsv), hdr = m.headers;
  if (m.scoreCol < 0) throw new WisaaError(422, 'score_column_required', 'حدد عمود الدرجة (Total points).');
  const tc = idxOf(hdr, /^timestamp$/i), rc = idxOf(hdr, /^(?:response\s*id|id)$/i), pids = new Set([...(previousResponseIds || [])].map(String)), seen = new Set(), rows = [], needsReview = [], responseIds = [];
  const pts = previousLatestTimestamp ? Date.parse(previousLatestTimestamp) || Number(previousLatestTimestamp) : NaN;
  let max = posNum(maxScore), lts = -Infinity;
  for (let r = m.headerRow + 1; r < sheet.rows.length; r++) {
    const row = sheet.rows[r] || [], name = m.nameCol >= 0 ? cell(row[m.nameCol]) : '', email = m.emailCol >= 0 ? cell(row[m.emailCol]).toLowerCase() : '';
    if (!name && !email) continue;
    if (isCsv) {
      const rid = rc >= 0 ? cell(row[rc]) : '', ts = tc >= 0 ? Date.parse(cell(row[tc])) : NaN;
      if (ts > lts) lts = ts;
      if (!rid) needsReview.push({row: r + 1, name, email, reason: 'missing_response_id'});
      else if (seen.has(rid) || pids.has(rid)) { needsReview.push({row: r + 1, responseId: rid, name, email, reason: 'duplicate_replay'}); continue; }
      else seen.add(rid), responseIds.push(rid);
    }
    const raw = row[m.scoreCol], fm = /^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(normalizeArabicDigits(cell(raw)).replace(/٫/g, '.'));
    if (fm && !max) max = Number(fm[2]);
    rows.push({name, email, score: fm ? Number(fm[1]) : raw, maxScore: max, studentId: undefined});
  }
  if (isCsv && lts < pts) needsReview.push({reason: 'older_timestamp_file', latestTimestamp: lts, previousLatestTimestamp: pts});
  const cr = (Array.isArray(roster) ? roster : []).slice(0, 2000).map(x => ({studentId: String(x.studentId || x.id || '').slice(0, 80) || undefined, name: String(x.name || '').slice(0, 120), email: String(x.email || '').toLowerCase().slice(0, 160)}));
  if (!cr.length) throw new WisaaError(422, 'roster_required', 'أرفق كشف الفصل لمطابقة المشاركات.');
  const byEmail = new Map(cr.filter(x => x.email).map(x => [x.email, x]));
  const match = matchMicrosoftFormsResults(cr.map(x => ({...x, studentId: x.studentId || x.name})), rows.map(r => { const h = byEmail.get(r.email); return h ? {...r, name: r.name || h.name, studentId: h.studentId || h.name} : {...r, name: r.name || r.email}; }));
  const analysis = analyzeCohortScores([...match.matched.map(x => ({...x, maxScore: max})), ...match.notSubmitted.map(x => ({studentId: x.studentId || x.id || x.name, name: x.name, score: 'unrecorded', maxScore: max}))], {maxScore: max, passThreshold: max ? Math.round(max * 50) / 100 : null, masteryThreshold: max ? Math.round(max * 85) / 100 : null, policyVersion: isCsv ? 'forms-csv-v1' : 'forms-xlsx-v1'});
  const groups = {support: [], average: [], excellence: []};
  if (max) for (const g of analysis.gradedItems) {
    const p = Math.round(g.score / max * 1e4) / 100;
    (p < 60 ? groups.support : p >= 85 ? groups.excellence : groups.average).push({name: g.name, studentRef: g.studentId, score: g.score, maxScore: max, percent: p});
  }
  return {
    sourceType: isCsv ? 'google_forms_csv_import' : 'forms_results_file_import',
    provider: isCsv ? 'google_forms' : 'microsoft_forms',
    disclaimerAr: isCsv ? FDISC.replace(/Microsoft/g, 'Google').replace('Excel', 'CSV') : FDISC,
    mapping: {headerRow: m.headerRow, nameCol: m.nameCol, emailCol: m.emailCol, scoreCol: m.scoreCol},
    headers: hdr, requiresMaxScoreConfirmation: !max, maxScore: max,
    ...(isCsv ? {needsReview, responseIds, latestTimestamp: Number.isFinite(lts) ? lts : null} : {}),
    analysis, groups, ...match,
  };
}

export const parseGoogleFormsCsv = (csvText, roster, opts = {}) => runForms({name: 'CSV', rows: parseCsv(csvText)}, roster, opts, true);

export async function analyzeFormsWorkbook(bytes, roster, opts = {}) {
  if (typeof bytes === 'string' || opts.provider === 'google_forms' || (bytes instanceof Uint8Array && (bytes[0] !== 80 || bytes[1] !== 75))) {
    return parseGoogleFormsCsv(typeof bytes === 'string' ? bytes : new TextDecoder().decode(bytes), roster, opts);
  }
  const s = (await readXlsx(bytes)).sheets[opts.sheetIndex || 0];
  if (!s) throw new WisaaError(422, 'sheet_not_found', 'الورقة المطلوبة غير موجودة في الملف.');
  return runForms(s, roster, opts, false);
}

export function rosterDiff(previous, incoming) {
  const key = r => r.externalId ? 'ext:' + r.externalId : 'name:' + normalizeArabicName(r.name);
  const prev = new Map((previous || []).map(r => [key(r), r])), seen = new Set(), prevNames = new Map();
  const out = {added: [], updated: [], unchanged: [], needsReview: [], absentFromFile: []};
  for (const r of previous || []) { const n = normalizeArabicName(r.name); prevNames.set(n, (prevNames.get(n) || 0) + 1); }
  for (const r of incoming) {
    const k = key(r);
    if (seen.has(k)) { out.needsReview.push({...r, reason: 'duplicate_in_file'}); continue; }
    seen.add(k);
    const b = prev.get(k);
    if (!b) (!r.externalId && prevNames.get(normalizeArabicName(r.name)) > 1 ? out.needsReview.push({...r, reason: 'ambiguous_name'}) : out.added.push(r));
    else if ((b.className || '') !== (r.className || '')) out.updated.push({...r, previousClass: b.className, change: 'class_transfer'});
    else out.unchanged.push(r);
  }
  for (const [k, r] of prev) if (!seen.has(k)) out.absentFromFile.push({...r, action: 'kept_no_delete'});
  return out;
}

export async function persistImport(db, actor, kind, fileSha256, mapping, summary, now) {
  const q = 'SELECT id, created_at FROM wisaa_imports WHERE scope_id=? AND kind=? AND file_sha256=?';
  const existing = await db.prepare(q).bind(actor.scopeId, kind, fileSha256).first();
  if (existing) return {importId: existing.id, reimport: true, createdAt: existing.created_at};
  const mj = JSON.stringify(mapping), sj = JSON.stringify(summary);
  if (mj.length > 20000 || sj.length > 180000) throw new WisaaError(413, 'import_summary_too_large', 'حجم بيانات الاستيراد يتجاوز الحد المسموح للحفظ في دفعة واحدة؛ قسّم الملف إلى فصول أصغر.');
  const id = newId('imp');
  await db.prepare('INSERT INTO wisaa_imports (id, scope_id, owner_id, kind, file_sha256, mapping_json, summary_json, created_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING').bind(id, actor.scopeId, actor.teacherId, kind, fileSha256, mj, sj, now).run();
  const row = await db.prepare(q).bind(actor.scopeId, kind, fileSha256).first();
  return {importId: row.id, reimport: row.id !== id, createdAt: row.created_at};
}

export async function previousImport(db, actor, kind, excludeSha) {
  const row = await db.prepare('SELECT summary_json FROM wisaa_imports WHERE scope_id=? AND kind=? AND file_sha256<>? ORDER BY created_at DESC LIMIT 1').bind(actor.scopeId, kind, excludeSha).first();
  try { return row ? JSON.parse(row.summary_json) : null; } catch { return null; }
}
