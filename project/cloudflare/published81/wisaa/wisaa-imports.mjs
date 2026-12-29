import {WisaaError, sha256Hex, newId} from './wisaa-http.mjs';
import {readXlsx} from './xlsx-reader.mjs';
import {noorColumns,noorMaxScore,noorRows,noorReviewIssues,packNoorSnapshot,readNoorSnapshot,resolveNoorThresholds,analyzeCohortScores, matchMicrosoftFormsResults, normalizeArabicName, normalizeArabicDigits} from './analytics-engine.mjs';
import {requireScopedActor, operationIdentity, inputFingerprint, commitGuardedOperation, revisionSql} from './wisaa-data-integrity.mjs';
import {importSourceChangedStatements} from './wisaa-reports.mjs';

const SUMMARY_RE = /^(?:المجموع|الإجمالي|الاجمالي|المتوسط|المعدل|total|average|sum)$/i;
const NAME_HDR = /^(?:اسم\s*الطالب(?:ة)?(?: الكامل| بالكامل| الثلاثي)?|الاسم|اسم|الطالب|الطالبة|name|student(?:\s*name)?)$/i;
const SCORE_HDR = /^(?:الدرجة|المجموع\s*الكلي|الدرجة\s*الكلية|(?:[إا]جمالي|مجموع)\s*النقاط|total\s*points|score|points|الدرجة\s*النهائية)$/i;
const ID_HDR = /^(?:رقم\s*الهوية|السجل\s*المدني|رقم\s*الطالب|student\s*id)$/i;
const EMAIL_HDR = /^(?:email(?:\s*address)?|البريد|البريد\s*الإلكتروني)$/i;
const CLASS_HDR = /^(?:الفصل|الشعبة|الصف|الصف والشعبة|class|section)$/i;

const cell = v => (v == null ? '' : String(v).trim());
const responseKey = v => cell(v).replace(/[٠-٩۰-۹]/g, ch => normalizeArabicDigits(ch));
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
  return {fileSha256: await sha256Hex(bytes), warnings: b.warnings || [], sheets: b.sheets.map((s, index) => ({index, name:s.name, state:s.state, rowCount:s.rows.length, columns:s.state==='visible'?noorColumns(s.rows):null, sample:s.state==='visible'?s.rows.slice(0,12):[]}))};
}

function mappingFor(sheet, mapping, allowEmail = false) {
  const m = {...guessColumns(sheet.rows, allowEmail), ...Object.fromEntries(Object.entries(mapping || {}).filter(([, v]) => Number.isInteger(v) && v >= -1))};
  if (m.nameCol < 0 && (!allowEmail || m.emailCol < 0)) throw new WisaaError(422, 'name_column_required', `حدد عمود اسم الطالب في الورقة «${sheet.name}».`);
  return m;
}

export async function analyzeNoorWorkbook(bytes, {mappingBySheet = {}, maxScore = null, sheets = 'all', passThreshold = null, passThresholdPct = null, supportCutoffPct = 60, excellenceCutoffPct = 85} = {}) {
  const book = await readXlsx(bytes), classes = [], all = [];
  if (book.warnings.some(w => /_truncated$/.test(w.code))) {
    throw new WisaaError(413, 'noor_workbook_limit', 'تجاوز الكشف حدود القراءة، فلم نحتسب نتائج ناقصة. قسّم الملف إلى ٢٠ ورقة على الأكثر، وفي كل ورقة ٥٠٠٠ صف مع العناوين و٢٠٠ عمود كحد أقصى.');
  }
  if (book.warnings.some(w=>w.code==='sheet_part_missing')) throw new WisaaError(422,'noor_incomplete_workbook','ملف الكشف غير مكتمل. أعد تصديره مع جميع أوراقه.');
  if (sheets!=='all' && (!Array.isArray(sheets) || !sheets.length || new Set(sheets).size !== sheets.length ||
      sheets.some(i=>!Number.isInteger(i) || !book.sheets[i]))) {
    throw new WisaaError(422,'noor_invalid_selection','اختر ورقة واحدة على الأقل من هذا الملف دون تكرار.');
  }
  const options = book.sheets.map((s,index)=>{
    // "all" means all *visible* sheets. A hidden sheet requires explicit selection.
    const selected = sheets==='all' ? s.state==='visible' : sheets.includes(index);
    return {index,name:s.name,state:s.state,selected,mapping:selected ? noorColumns(s.rows,mappingBySheet?.[index]) : null};
  });
  const selected = options.filter(s=>s.selected);
  const mappingRequired = !selected.length || selected.some(s=>!s.mapping.confident);
  const inferredMaxScore = selected.find(s => s.mapping?.confident && s.mapping?.inferredMaxScore)?.mapping?.inferredMaxScore ?? null;
  const effMaxInput = noorMaxScore(maxScore) ?? inferredMaxScore;
  const {effectiveMax: max, passThreshold: resolvedPass, passThresholdPct: resolvedPassPct, supportCutoffPct: resolvedSupport, excellenceCutoffPct: resolvedExcel} = resolveNoorThresholds(effMaxInput, {passThreshold, passThresholdPct, supportCutoffPct, excellenceCutoffPct});
  const policy = {maxScore:max,passThreshold:resolvedPass, masteryThreshold:max ? max*resolvedExcel/100 : null,policyVersion:'noor-xlsx-v2'};
  const exclusions = [];
  if (!mappingRequired) for (const {index:i,mapping:m} of selected) {
    const s = book.sheets[i];
    const {records, skipped} = noorRows(s.rows,m,max,s.name);
    for (const record of records) record.sheetIndex=i;
    exclusions.push(...skipped.map(r=>({...r,sheetIndex:i})));
    const analysis = analyzeCohortScores(records,policy);
    const groups = {support: [], excellence: []};
    if (max) for (const g of analysis.gradedItems) { const p = g.score / max * 100; if (p < resolvedSupport) groups.support.push(g.name); else if (p >= resolvedExcel) groups.excellence.push(g.name); }
    classes.push({sheetIndex:i,sheetName:s.name,mapping:m,skipped,analysis,groups});
    all.push(...records);
  }
  const combined = analyzeCohortScores(all,policy);
  return {
    sourceType: 'noor_file_import',
    disclaimerAr: 'تحليل لملف صدّره المستخدم من نور؛ ليس اتصالًا بنظام نور، ولا يُخلط ببطاقة نافس أو درجات التدريب.',
    requiresMaxScoreConfirmation: !max, maxScore: max, inferredMaxScore, classes,
    sheets:options,mappingRequired,reviewIssues:noorReviewIssues(combined,exclusions),
    combined,rows:combined.rows,thresholds:{passThreshold:resolvedPass,passThresholdPct:resolvedPassPct,supportCutoffPct:resolvedSupport,excellenceCutoffPct:resolvedExcel},students:all,
  };
}

export function requireNoorReady(result) {
  if (result.mappingRequired) throw new WisaaError(422,'noor_mapping_required','راجع تعيين أعمدة الاسم والدرجة لكل ورقة ثم أعد التحليل.',{sheets:result.sheets});
  if (!result.maxScore) throw new WisaaError(422,'source_max_score_required','أكّد الدرجة العظمى قبل حفظ التحليل.');
  if (result.reviewIssues?.length) {
    const first=result.reviewIssues[0];
    throw new WisaaError(422,'noor_review_required','لم يُحفظ الكشف. راجع الصف '+first.row+' ثم أعد التحليل. '+(first.labelAr || 'راجع بيانات الاسم والدرجة.'),{reviewIssues:result.reviewIssues});
  }
  if (!result.combined?.counts?.graded) throw new WisaaError(422,'graded_source_required','لا توجد درجات مرصودة لحفظ التحليل.');
  if (result.combined.counts.enrolled > 5000) throw new WisaaError(413,'student_snapshot_limit','قسّم الملف إلى دفعات من ٥٠٠٠ سجل كحد أقصى. لم يُحفظ أي صف.');
}

function parseCsv(t) {
  const s = String(t ?? '').replace(/^\uFEFF/, ''), out = [];
  const malformed = () => { throw new WisaaError(422, 'invalid_csv', 'راجع علامات الاقتباس وعدد الأعمدة في ملف النتائج.'); };
  let row = [], field = '', quoted = false, closed = false;
  for (let i = 0; i <= s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (!ch) malformed();
      if (ch !== '"') field += ch;
      else if (s[i + 1] === '"') { field += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (!ch || ch === ',' || ch === '\n' || ch === '\r') {
      row.push(field); field = ''; closed = false;
      if (ch === ',') continue;
      if (ch === '\r' && s[i + 1] === '\n') i++;
      if (row.some(cell)) {
        if (out.length && row.length > out[0].length) malformed();
        out.push(row);
      }
      row = [];
    } else if (closed) malformed();
    else if (ch === '"') { if (field) malformed(); quoted = true; }
    else field += ch;
  }
  return out;
}

const FDISC = 'استيراد ملف نتائج صدّره المستخدم من Microsoft Forms (Excel)؛ عملية مستقلة عن نقل الأسئلة وليست مزامنة حية مع Microsoft.';
const counts = (rows, key) => {
  const map = new Map();
  for (const row of rows) { const k = key(row); if (k) map.set(k, (map.get(k) || 0) + 1); }
  return map;
};
const cleanGuest = v => /^(?:anonymous|مجهول|مجهول الهوية)$/i.test(cell(v)) ? '' : cell(v);

function runForms(sheet, roster, opts = {}, isCsv) {
  const {mapping = {}, maxScore, previousResponseIds, previousLatestTimestamp, gradingConfirmed, requireGradingConfirmation} = opts;
  const m = mappingFor(sheet, mapping, true);
  if (!sheet.rows[m.headerRow]) throw new WisaaError(422,'invalid_header','لم يُعثر على صف العناوين المحدد.');
  const hdr = sheet.rows[m.headerRow].map(cell);
  const col = (re, field) => {
    const indices = hdr.flatMap((v,i) => re.test(v) ? [i] : []);
    if (Number.isInteger(mapping[field]) && mapping[field] >= 0 && mapping[field] < hdr.length) return mapping[field];
    if (indices.length > 1) throw new WisaaError(422, 'ambiguous_column', 'تكرر عمود في النتائج. حدّد العمود المعتمد أو أعد تسمية العمود الزائد.');
    return indices[0] ?? -1;
  };
  m.scoreCol = col(SCORE_HDR,'scoreCol');
  m.emailCol = col(EMAIL_HDR,'emailCol');
  m.idCol = col(ID_HDR,'idCol');
  m.classCol = col(CLASS_HDR,'classCol');
  if (m.scoreCol < 0) throw new WisaaError(422, 'score_column_required', 'حدد عمود الدرجة (Total points).');
  const tc = col(/^(?:timestamp|completion time|وقت الإكمال|طابع زمني)$/i,'timestampCol');
  const rc = col(/^(?:response\s*id|id|معرّ?ف الاستجابة|المعرّ?ف)$/i,'responseIdCol');
  const sc = col(/^(?:grading status|grade status|حالة التصحيح|حالة الرصد)$/i,'statusCol');
  const studentName = col(/^(?:اسم الطالب(?:ة)?(?: الكامل| بالكامل| الثلاثي)?|student\s*name)$/i,'studentNameCol');
  const systemName = col(/^(?:الاسم|اسم|الطالب|الطالبة|name)$/i,'systemNameCol');
  if (studentName >= 0 && !Number.isInteger(mapping.nameCol)) m.nameCol = studentName;
  if (!Array.isArray(roster) || !roster.length) throw new WisaaError(422, 'roster_required', 'أرفق كشف الفصل لمطابقة المشاركات.');
  if (roster.length > 2000) throw new WisaaError(413, 'roster_too_large', 'يتجاوز الكشف 2000 طالب؛ قسّمه إلى دفعات.');
  const cr = roster.map(s => {
    const email = cleanGuest(s?.email).toLowerCase(), name = cell(s?.name);
    const studentId = cell(s?.studentId ?? s?.id) || (email ? 'mail:'+email : 'student:'+name);
    const externalId = normalizeArabicDigits(cell(s?.externalId) || studentId.replace(/^ext:/,''));
    return {studentId,name,email,externalId,className:normalizeArabicDigits(cell(s?.className))};
  });
  const byEmail = new Map(), byId = new Map(), byName = new Map();
  const ids = new Set();
  for (const student of cr) {
    if (ids.has(student.studentId) || byId.has(student.externalId) || (student.email && byEmail.has(student.email)) || (!student.email && !student.name)) {
      throw new WisaaError(422, 'roster_identity_conflict', 'في الكشف هوية مكررة أو مفقودة. راجع أرقام الطلاب والبريد قبل الرصد.');
    }
    ids.add(student.studentId);
    byId.set(student.externalId, student);
    const norm = normalizeArabicName(student.name);
    if (norm) byName.set(norm,byName.has(norm) ? null : student);
    if (student.email) byEmail.set(student.email,student);
  }
  if (previousResponseIds != null && !Array.isArray(previousResponseIds)) throw new WisaaError(422,'invalid_history','تعذر مطابقة تاريخ الاستجابات.');
  const pids = new Set((previousResponseIds || []).map(responseKey)), rows = [], needsReview = [], responseIds = [];
  const pts = previousLatestTimestamp == null ? NaN : Number(previousLatestTimestamp) || Date.parse(previousLatestTimestamp);
  const maxima = new Set(), enteredMax = posNum(normalizeArabicDigits(maxScore));
  if (cell(maxScore) && !enteredMax) throw new WisaaError(422,'invalid_max_score','أدخل درجة عظمى موجبة.');
  if (enteredMax) maxima.add(enteredMax);
  let lts = -Infinity, received = 0;
  const rawRows = sheet.rows.slice(m.headerRow + 1);
  const freq = counts(rawRows, r => responseKey(r?.[rc]));
  for (let j=0; j<rawRows.length; j++) {
    const row = rawRows[j];
    if (!row?.some(cell)) continue;
    received++;
    const sourceRow = m.headerRow+j+2, responseId = responseKey(row[rc]), timestamp = cell(row[tc]);
    // Excel serial dates are calendar values, including a fractional day.
    // Compare them on the same fixed basis. Date.parse('45000') means year 45000.
    const serial = normalizeArabicDigits(timestamp);
    const days = Number(serial);
    const ts = /^\d+(?:\.\d+)?$/.test(serial)
      ? (!isCsv && days >= (sheet.date1904 ? 0 : 61) && days < 100000
        ? Math.round((days - (sheet.date1904 ? 24107 : 25569)) * 86400000) : NaN)
      : Date.parse(timestamp);
    const system = cleanGuest(row[systemName]), name = cleanGuest(row[m.nameCol]) || system;
    const email = cleanGuest(row[m.emailCol]).toLowerCase();
    const externalId = normalizeArabicDigits(cell(row[m.idCol])), className = normalizeArabicDigits(cell(row[m.classCol]));
    const mailHit = byEmail.get(email), hit = externalId ? byId.get(externalId) : mailHit;
    const candidate = hit || byName.get(normalizeArabicName(name));
    const review = reason => needsReview.push({row:sourceRow,responseId,reason,name,email});
    if (isCsv && row.length <= Math.max(m.idCol,m.classCol,m.scoreCol,m.nameCol,m.emailCol)) { review('incomplete_response_row'); continue; }
    if (!responseId) { review('missing_response_id'); continue; }
    if (responseId && (freq.get(responseId)>1 || pids.has(responseId))) { review('duplicate_replay'); continue; }
    if (Number.isFinite(pts) && (!Number.isFinite(ts) || ts < pts)) { review('older_timestamp_file'); continue; }
    if (!name && !email && !hit) { review('missing_identity'); continue; }
    if ((externalId && !hit) || (mailHit && mailHit !== hit) || (email && hit?.email && hit.email !== email) ||
        (className && candidate?.className && candidate.className !== className)) {
      review('identity_conflict'); continue;
    }
    if ((system && normalizeArabicName(system)!==normalizeArabicName(name)) ||
        (name && hit?.name && normalizeArabicName(hit.name)!==normalizeArabicName(name))) {
      review('identity_conflict'); continue;
    }
    const raw = normalizeArabicDigits(cell(row[m.scoreCol]));
    const fm = /^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(raw);
    const maxScore = fm ? posNum(fm[2]) : enteredMax;
    if (fm && !maxScore) { review('invalid_max_score'); continue; }
    if (maxScore) maxima.add(maxScore);
    const score = fm ? Number(fm[1]) : typeof row[m.scoreCol] === "number" ? row[m.scoreCol] : raw;
    if (ts > lts) lts = ts;
    const pending = sc>=0 && !/^(?:graded|complete|final|posted|مكتمل|مرصود|نهائي|تم التصحيح)$/i.test(cell(row[sc]));
    if (pending) review('grading_pending');
    rows.push({name:name || hit?.name || email,email,studentId:hit?.studentId,responseId,sourceRow,className:candidate?.className || className,
      submittedAt:timestamp || null, score:pending ? 'pending':score,maxScore});
    if (responseId) responseIds.push(responseId);
  }
  const mixed = maxima.size>1, old = lts < pts;
  const max = maxima.size===1 ? [...maxima][0] : null;
  if (mixed) needsReview.push({reason:'conflicting_max_score'});
  if (old && !needsReview.some(x=>x.reason==='older_timestamp_file')) needsReview.push({reason:'older_timestamp_file', latestTimestamp: Number.isFinite(lts) ? lts:null, previousLatestTimestamp:pts});
  const match = matchMicrosoftFormsResults(cr,rows);
  const repeated = new Set(match.duplicates.map(x=>x.studentId));
  for (const x of match.duplicates) needsReview.push({reason:'multiple_attempts',row:rows[x.rowIndex].sourceRow});
  for (const x of [...match.ambiguousMatches,...match.unmatchedSubmissions]) needsReview.push({reason:'identity_conflict',row:rows[x.rowIndex].sourceRow});
  const missingMax = !enteredMax && rows.some(x=>!x.maxScore);
  const confirm = requireGradingConfirmation && gradingConfirmed!==true;
  if (confirm) needsReview.push({reason:'grading_pending'});
  if (missingMax) needsReview.push({reason:'missing_max_score'});
  const hold = mixed || old || missingMax || confirm;
  const analysis = analyzeCohortScores([...match.matched.map(x => {
    const r = rows[x.rowIndex], withheld = hold || repeated.has(x.studentId);
    x.className = r.className;
    x.responseId = r.responseId;
    x.sourceRow = r.sourceRow;
    if (withheld) x.underReview = true;
    return {...x,score:withheld ? 'pending' : x.score};
  }), ...match.notSubmitted.map(x => ({studentId:x.studentId,name:x.name,className:x.className,score:'unrecorded',maxScore:max}))],
    {maxScore:max,passThreshold:max?max/2:null,masteryThreshold:max?max*0.85:null,policyVersion:isCsv?'forms-csv-v2':'forms-xlsx-v2'});
  const groups = {support: [], average: [], excellence: []};
  if (max) for (const g of analysis.gradedItems) {
    const p = g.score / max * 100;
    (p < 60 ? groups.support : p >= 85 ? groups.excellence : groups.average).push({name:g.name,studentRef:g.studentId,score:g.score,maxScore:max,percent:Math.round(p*100)/100});
  }
  for (const r of analysis.reviewQueue) needsReview.push({reason:'invalid_score',studentId:r.studentId});
  const canPersist = Boolean(max && match.matchedCount && !needsReview.length && !analysis.reviewQueue.length && !analysis.counts.grading && !analysis.counts.incomplete);
  return {
    sourceType: isCsv ? 'google_forms_csv_import' : 'forms_results_file_import',
    provider: isCsv ? 'google_forms' : 'microsoft_forms',
    disclaimerAr: isCsv ? FDISC.replace(/Microsoft/g,'Google').replace('Excel','CSV') : FDISC,
    mapping:{headerRow:m.headerRow,nameCol:m.nameCol,emailCol:m.emailCol,scoreCol:m.scoreCol,idCol:m.idCol,classCol:m.classCol},
    headers:hdr,requiresMaxScoreConfirmation:!max || missingMax,maxScore:max,received,canPersist,provisional:!gradingConfirmed || !canPersist,
    needsReview,responseIds,latestTimestamp:Number.isFinite(lts) ? lts:null,analysis,groups,...match,
  };
}

export const parseGoogleFormsCsv = (csvText, roster, opts = {}) => runForms({name: 'CSV', rows: parseCsv(csvText)}, roster, opts, true);

export async function analyzeFormsWorkbook(bytes, roster, opts = {}) {
  if (typeof bytes === 'string' || opts.provider === 'google_forms' || (bytes instanceof Uint8Array && (bytes[0] !== 80 || bytes[1] !== 75))) {
    return parseGoogleFormsCsv(typeof bytes === 'string' ? bytes : new TextDecoder().decode(bytes), roster, opts);
  }
  const book = await readXlsx(bytes);
  if (book.warnings.some(w=>/_truncated$/.test(w.code))) throw new WisaaError(413,'forms_workbook_limit','تجاوز الملف حدود القراءة. قسّم الملف لتجنب رصد نتائج ناقصة.');
  const s = book.sheets[opts.sheetIndex || 0];
  if (!s) throw new WisaaError(422, 'sheet_not_found', 'الورقة المطلوبة غير موجودة في الملف.');
  return runForms({...s,date1904:book.warnings.some(w=>w.code==='date1904')}, roster, opts, false);
}

export function rosterDiff(previous, incoming) {
  const key = r => r.externalId ? 'ext:' + r.externalId : 'name:' + normalizeArabicName(r.name);
  const prev = new Map((previous || []).map(r => [key(r), r])), seen = new Set(), prevNames = new Map();
  const incomingCounts = counts(incoming,key), prevCounts = counts(previous||[],key);
  const out = {added: [], updated: [], unchanged: [], needsReview: [], absentFromFile: []};
  for (const r of previous || []) { const n = normalizeArabicName(r.name); prevNames.set(n, (prevNames.get(n) || 0) + 1); }
  for (const r of incoming) {
    const k = key(r);
    if (incomingCounts.get(k)>1) { out.needsReview.push({...r, reason: 'duplicate_in_file'}); continue; }
    if (prevCounts.get(k)>1 || (!r.externalId && prevNames.get(normalizeArabicName(r.name))>1)) {
      out.needsReview.push({...r,reason:'ambiguous_name'}); continue;
    }
    seen.add(k);
    const b = prev.get(k);
    if (!b) out.added.push(r);
    else if ((b.className || '') !== (r.className || '')) out.updated.push({...r, previousClass: b.className, change: 'class_transfer'});
    else out.unchanged.push(r);
  }
  for (const r of previous || []) if (!seen.has(key(r))) out.absentFromFile.push({...r, action: 'kept_no_delete'});
  return out;
}

export async function persistImport(db, actor, kind, fileSha256, mapping, summary, now) {
  requireScopedActor(actor);
  const mj = JSON.stringify(mapping);
  let sj = JSON.stringify(summary);
  if (kind==='noor') {
    const maxScore=noorMaxScore(mapping?.maxScore);
    const students=summary?.students || [];
    const combined=analyzeCohortScores(students.map(s=>({...s,maxScore})),{maxScore});
    requireNoorReady({maxScore,combined,reviewIssues:noorReviewIssues(combined)});
    const savedThresh = (mapping?.passThreshold != null || mapping?.passThresholdPct != null || mapping?.supportCutoffPct != null || mapping?.excellenceCutoffPct != null)
      ? {maxScore, passThreshold: mapping.passThreshold, passThresholdPct: mapping.passThresholdPct, supportCutoffPct: mapping.supportCutoffPct, excellenceCutoffPct: mapping.excellenceCutoffPct}
      : {maxScore};
    if (sj.length > 180000) sj=JSON.stringify(packNoorSnapshot(students, savedThresh));
  }
  if (mj.length > 20000 || sj.length > 180000) throw new WisaaError(413, 'import_summary_too_large', 'حجم بيانات الاستيراد يتجاوز الحد المسموح للحفظ في دفعة واحدة؛ قسّم الملف إلى فصول أصغر.');
  const q = "SELECT id, owner_id, mapping_json, summary_json, created_at,COALESCE((SELECT revision FROM wisaa_entity_revisions r WHERE r.scope_id=wisaa_imports.scope_id AND r.entity_type='import' AND r.entity_id=wisaa_imports.id),0) AS revision FROM wisaa_imports WHERE scope_id=? AND kind=? AND file_sha256=?";
  async function reuse(row) {
    if (row.owner_id !== actor.teacherId) throw new WisaaError(409, 'import_owned_by_other_member', 'هذا الملف محفوظ بواسطة عضو آخر في المدرسة. اطلب من مالك الاستيراد ربطه بالتقرير؛ لم تُغيّر ملكيته أو بياناته.');
    const refreshed = row.mapping_json !== mj || row.summary_json !== sj;
    if (refreshed) {
      const inputHash = await inputFingerprint({id: row.id, revision: row.revision, mapping, summary});
      const operationId = operationIdentity(actor, 'import_refresh', inputHash);
      await commitGuardedOperation(db, actor, {operationId, kind: 'import_refresh', inputHash, now,
        result: {importId: row.id, refreshed: true, transactionOwner: newId('importop')},
        guardSql: `EXISTS (SELECT 1 FROM wisaa_imports WHERE id=? AND scope_id=? AND owner_id=? AND mapping_json=? AND summary_json=?) AND ${revisionSql}`,
        guardBindings: [row.id, actor.scopeId, actor.teacherId, row.mapping_json, row.summary_json, actor.scopeId, 'import', row.id, Number(row.revision)],
        staleCode: 'import_changed', staleMessage: 'تغيّر الاستيراد أثناء الحفظ؛ أعد التحليل لمراجعة أحدث نسخة.',
        completionGuard: {sql: 'EXISTS (SELECT 1 FROM wisaa_imports WHERE id=? AND scope_id=? AND mapping_json=? AND summary_json=?)', bindings: [row.id, actor.scopeId, mj, sj]},
        statements: guard => [
          db.prepare(`UPDATE wisaa_imports SET mapping_json=?,summary_json=? WHERE id=? AND scope_id=? AND owner_id=? AND ${guard.sql}`).bind(mj, sj, row.id, actor.scopeId, actor.teacherId, ...guard.bindings),
          ...importSourceChangedStatements(db, actor, row.id, guard, now),
        ],
      });
    }
    return {importId: row.id, reimport: true, refreshed, createdAt: row.created_at};
  }
  const existing = await db.prepare(q).bind(actor.scopeId, kind, fileSha256).first();
  if (existing) return reuse(existing);
  const id = newId('imp');
  await db.prepare('INSERT INTO wisaa_imports (id, scope_id, owner_id, kind, file_sha256, mapping_json, summary_json, created_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING').bind(id, actor.scopeId, actor.teacherId, kind, fileSha256, mj, sj, now).run();
  const row = await db.prepare(q).bind(actor.scopeId, kind, fileSha256).first();
  if (row.id !== id) return reuse(row);
  return {importId: row.id, reimport: false, refreshed: false, createdAt: row.created_at};
}

export async function previousImport(db, actor, kind, excludeSha) {
  requireScopedActor(actor);
  const row = await db.prepare('SELECT summary_json FROM wisaa_imports WHERE scope_id=? AND owner_id=? AND kind=? AND file_sha256<>? ORDER BY created_at DESC LIMIT 1').bind(actor.scopeId, actor.teacherId, kind, excludeSha).first();
  if (!row) return null;
  let data;
  try { data=JSON.parse(row.summary_json); } catch { return null; }
  return kind==='noor' ? readNoorSnapshot(data) : data;
}

// I05: Authorized file URL import — strict SSRF/redirect/expiry guard with zero token retention.
const URL_MAX_BYTES = 10 * 1024 * 1024;
const URL_TIMEOUT_MS = 15000;
export function redactAuthorizedUrl(raw) {
  try { const u = new URL(String(raw || '')); return u.origin + u.pathname; } catch { return '[redacted-url]'; }
}
function isPrivateIpv4(a, b) {
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}
export function isBlockedImportHost(rawHost) {
  const host = String(rawHost || '').trim().toLowerCase().replace(/\.$/, '');
  if (!host || /^(?:localhost|metadata|.*\.localhost|.*\.local|.*\.internal|.*\.arpa)$/.test(host)) return true;
  const h = host.replace(/^\[|\]$/g, '');
  if (h === '::' || h === '::1' || /^(?:0+:){1,7}0*1?$/.test(h) || /^f[cd][0-9a-f]{2}:/.test(h) || /^fe[89ab][0-9a-f]:/.test(h) || /^ff[0-9a-f]{2}:/.test(h)) return true;
  if (h.startsWith('::ffff:')) {
    const tail = h.slice(7);
    const hex = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(tail);
    if (hex) { const hi = parseInt(hex[1], 16); return isPrivateIpv4((hi >>> 8) & 255, hi & 255); }
    return isBlockedImportHost(tail);
  }
  if (/^(?:0x[0-9a-f]+|0[0-7]+|\d+)$/.test(h)) return true;
  const parts = h.split('.');
  if (parts.length === 4 && parts.every(p => /^(?:0x[0-9a-f]+|0[0-7]*|\d+)$/.test(p))) {
    const nums = parts.map(p => p.startsWith('0x') ? parseInt(p, 16) : (p.length > 1 && p.startsWith('0') ? parseInt(p, 8) : Number(p)));
    if (nums.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    return isPrivateIpv4(nums[0], nums[1]);
  }
  return false;
}
function checkSignedUrlExpiry(u, now) {
  const sp = u.searchParams;
  for (const k of ['exp', 'expires', 'Expires']) {
    const v = sp.get(k);
    if (!v) continue;
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) {
      const ms = n < 1e12 ? n * 1000 : n;
      if (ms <= now) return true;
    } else {
      const parsed = Date.parse(v);
      if (Number.isFinite(parsed) && parsed <= now) return true;
    }
  }
  const se = sp.get('se');
  if (se) { const parsed = Date.parse(se); if (Number.isFinite(parsed) && parsed <= now) return true; }
  const amzDate = sp.get('X-Amz-Date'), amzExp = Number(sp.get('X-Amz-Expires'));
  if (amzDate && Number.isFinite(amzExp) && amzExp >= 0) {
    const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(amzDate);
    if (m && Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) + amzExp * 1000 <= now) return true;
  }
  return false;
}
function detectImportedFile(bytes, contentType, pathname) {
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('text/html') || ct.includes('javascript')) throw new WisaaError(422, 'unsupported_reference_file', 'الرابط يشير إلى صفحة ويب وليس ملفًا تعليميًا مدعومًا.');
  const headStr = new TextDecoder().decode(bytes.subarray(0, 64));
  if (headStr.includes('%PDF-')) return {type: 'pdf', mime: 'application/pdf'};
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) return {type: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'};
  if (bytes.length >= 8 && [137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n)) return {type: 'png', mime: 'image/png'};
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8) return {type: 'jpg', mime: 'image/jpeg'};
  if (bytes.length >= 12 && headStr.startsWith('RIFF') && headStr.slice(8,12) === 'WEBP') return {type: 'webp', mime: 'image/webp'};
  const ext = (String(pathname || '').match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || '';
  if ((ct.includes('text/plain') || ext === 'txt') && !bytes.includes(0) && !/^\s*(?:<!doctype|<html|<script)\b/i.test(headStr)) return {type: 'txt', mime: 'text/plain; charset=utf-8'};
  throw new WisaaError(422, 'unsupported_reference_file', 'نوع الملف المستجلب غير مدعوم. يُقبل فقط PDF أو DOCX أو TXT أو صور PNG/JPG/WebP.');
}
function bytesToB64(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}
export async function importFromAuthorizedUrl(body = {}, opts = {}) {
  const rawUrl = String(body?.url ?? '').trim(), now = Number.isFinite(Number(opts.now)) ? Number(opts.now) : Date.now(), traceId = newId('urlimp');
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  const allowLocal = Array.isArray(opts.allowLocalTestOrigins) ? new Set(opts.allowLocalTestOrigins) : null;
  const allowedHosts = Array.isArray(opts.allowedHosts) && opts.allowedHosts.length ? new Set(opts.allowedHosts.map(h => String(h).toLowerCase())) : null;
  const failU = (st, code, msg, x = {}) => { throw new WisaaError(st, code, msg, {traceId, stage: 'authorized_url_import', ...x}); };
  const drop = async r => { try { await r?.body?.cancel(); } catch {} };
  if (!rawUrl || rawUrl.length > 2048) failU(422, 'invalid_reference_url', 'أدخل رابط ملف صالحًا لا يتجاوز ٢٠٤٨ محرفًا.');
  const validateTarget = (str, lock = null) => {
    let u; try { u = new URL(str); } catch { failU(422, 'invalid_reference_url', 'صيغة الرابط غير صالحة.'); }
    if (u.username || u.password) failU(422, 'reference_url_credentials_forbidden', 'لا يُسمح بتضمين بيانات دخول داخل الرابط.');
    if (lock && (u.origin !== lock.origin || u.protocol !== lock.protocol)) failU(403, 'reference_redirect_domain_changed', 'حُجب الرابط لأن التحويل ينقل الطلب إلى نطاق مختلف غير مأذون.', {fromOrigin: lock.origin, blocked: true});
    const red = redactAuthorizedUrl(u);
    if (!(allowLocal && allowLocal.has(u.origin))) {
      if (u.protocol !== 'https:') failU(422, 'reference_url_https_required', 'يُقبل استيراد الملفات عبر روابط HTTPS المأذونة فقط.', {redactedUrl: red});
      if (u.port && u.port !== '443') failU(403, 'reference_url_port_blocked', 'المنافذ غير القياسية غير مسموحة لاستيراد الملفات.', {redactedUrl: red});
      if (isBlockedImportHost(u.hostname)) failU(403, 'reference_url_ssrf_blocked', 'حُجب الرابط لأنه يشير إلى نطاق محلي أو شبكة داخلية.');
    }
    if (allowedHosts && !allowedHosts.has(u.hostname.toLowerCase())) failU(403, 'reference_url_host_not_allowed', 'نطاق هذا الرابط غير مدرج ضمن المصادر المأذونة.', {redactedUrl: red});
    if (checkSignedUrlExpiry(u, now)) failU(410, 'reference_url_expired', 'انتهت صلاحية رابط الملف المأذون. اطلب رابطًا حديثًا صالحًا.', {redactedUrl: red});
    return u;
  };
  const initialUrl = validateTarget(rawUrl), redactedUrl = redactAuthorizedUrl(initialUrl);
  let currentUrl = initialUrl, redirectCount = 0, res = null;
  const maxRedirects = Number.isInteger(opts.maxRedirects) ? opts.maxRedirects : 3;
  const maxBytes = Number.isFinite(Number(opts.maxBytes)) ? Math.min(URL_MAX_BYTES, Number(opts.maxBytes)) : URL_MAX_BYTES;
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), Number(opts.timeoutMs) || URL_TIMEOUT_MS) : null;
  try {
    while (true) {
      res = await fetchImpl(currentUrl.href, {method: 'GET', redirect: 'manual', credentials: 'omit', headers: {Accept: 'application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,image/png,image/jpeg,image/webp'}, ...(ctrl ? {signal: ctrl.signal} : {})});
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const loc = res.headers.get('location'); await drop(res);
        if (!loc) failU(422, 'reference_redirect_invalid', 'تحويل غير مكتمل من الخادم المصدر.', {redactedUrl});
        if (++redirectCount > maxRedirects) failU(403, 'reference_redirect_limit', 'تجاوز الرابط الحد المسموح للتحويلات.', {redactedUrl});
        currentUrl = validateTarget(new URL(loc, currentUrl).href, initialUrl);
        continue;
      }
      break;
    }
    if ([401, 403, 410].includes(res.status)) { await drop(res); failU(410, 'reference_url_expired', 'انتهت صلاحية رابط الملف أو سُحب الإذن (رمز ' + res.status + ').', {status: res.status, redactedUrl}); }
    if (!res.ok) { await drop(res); failU(502, 'reference_url_fetch_failed', 'تعذّر جلب الملف من الرابط المأذون (رمز ' + res.status + ').', {status: res.status, redactedUrl}); }
    const declared = Number(res.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > maxBytes) { await drop(res); failU(413, 'reference_file_too_large', 'حجم الملف يتجاوز ١٠ ميغابايت المسموح بها.', {redactedUrl}); }
    let bytes;
    if (res.body?.getReader) {
      const reader = res.body.getReader(), chunks = []; let total = 0;
      while (true) {
        const {done, value} = await reader.read(); if (done) break;
        if ((total += value.byteLength) > maxBytes) { try { await reader.cancel(); } catch {} failU(413, 'reference_file_too_large', 'حجم الملف يتجاوز ١٠ ميغابايت المسموح بها.', {redactedUrl}); }
        chunks.push(value);
      }
      bytes = new Uint8Array(total); let off = 0; for (const c of chunks) { bytes.set(c, off); off += c.byteLength; }
    } else {
      bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.byteLength > maxBytes) failU(413, 'reference_file_too_large', 'حجم الملف يتجاوز ١٠ ميغابايت المسموح بها.', {redactedUrl});
    }
    if (!bytes.length) failU(422, 'empty_reference_file', 'الملف المستجلب فارغ.', {redactedUrl});
    const kind = detectImportedFile(bytes, res.headers.get('content-type'), currentUrl.pathname);
    return {
      ok: true,
      file: {name: 'مرجع-رابط.' + kind.type, type: kind.type, mime: kind.mime, bytes: bytes.length, sha256: await sha256Hex(bytes), base64: bytesToB64(bytes), sourceUrlRedacted: redactedUrl},
      audit: {traceId, stage: 'authorized_url_import', redirectCount, redactedUrl, tokenStored: false},
    };
  } catch (err) {
    if (err instanceof WisaaError) throw err;
    failU(err?.name === 'AbortError' ? 504 : 502, err?.name === 'AbortError' ? 'reference_url_timeout' : 'reference_url_network_error', 'تعذّر الوصول إلى الرابط المأذون ضمن المهلة.', {redactedUrl});
  } finally { if (timer) clearTimeout(timer); }
}

