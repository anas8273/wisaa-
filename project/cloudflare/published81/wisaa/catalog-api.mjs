// Wisa'a catalog APIs under /api/wisaa/catalog/*. Public endpoints never return answer keys (`c`);
// only /check reveals the key of ONE item after the learner answers, and the answer-key / Forms
// exports require a signed-in teacher. Community (teacher-shared, published) library items are
// adapted to the same model shape server-side (libModel) so play/print/check work identically.
import {buildFormsInterchangePackage} from './wisaa-forms-bridge.mjs';
import {buildZip} from './zip.mjs';
import {sanitizeLibraryPayload, checkLibraryRetrievalPermission} from './wisaa-library.mjs';
import * as learning from './wisaa-learning.mjs';
import {WisaaError} from './wisaa-http.mjs';
import {
  learnerView, MODELS, modelById, ensureCatalogModel, searchModels, publicModel, answerFor, buildForms, passageById, fullItem, gradeFromText, subjectFromText, gradeById, normImgUrl, SOURCE_AR, sourceLabelFor,
  libModel, LIB_ID_RE, COMMUNITY_SOURCE_AR, normAr, catalogPointUnits,
} from './catalog-lib.mjs';
import {unifiedSearchModels, matchesMultiTokenArabic, extractSearchIntent, primeTeacherSearch} from './wisaa-search-engine.mjs';
import {renderSheet, renderKeySheet, PRINT_COLORS, digitsFn} from './catalog-pages.mjs';
import {buildExamSheetDocx, buildExamKeyDocx, normalizeSaudiPrintOpts, fetchLocalSvgAssets} from './docx-export.mjs';
import {isEnglishModel, WISAA_MONO_PRINT_SVG} from './doc-math-qr.mjs';
import {fetchExamPrintAssets} from './exam-print-assets.mjs';

const AR = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
const VARIANT_MAP = {0: 0, 1: 1, 2: 2, 3: 3, 'أ': 0, 'ب': 1, 'ج': 2, 'د': 3, a: 0, b: 1, c: 2, d: 3};
const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
export const MAX_NAMES = 60;
const NAMES_CHARS = 1500;

function parseVariant(raw, forms) {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim().toLowerCase();
  if (!s || s === 'all') return null;
  if (Object.hasOwn(VARIANT_MAP, s)) {
    const idx = VARIANT_MAP[s];
    return idx >= 0 && idx < forms ? idx : 0;
  }
  return null;
}

export function filterFormsByVariant(forms, variant) {
  if (!Array.isArray(forms) || !forms.length) return [];
  if (variant !== null && variant !== undefined && variant >= 0 && variant < forms.length) {
    return [forms[variant]];
  }
  return forms;
}

const SAUDI_TERM_AR = {1: 'الفصل الدراسي الأول', 2: 'الفصل الدراسي الثاني'};

/** Shared option parser for the printable sheet page, the key page and the Word exports (keeps them identical). */
export function parseSheetOpts(url, m) {
  const sp = url.searchParams;
  if (m.community && (m.skipped || m.unresolvedResources) && sp.get('allowPartial') !== '1') throw new WisaaError(409, 'partial_export_confirmation_required', 'هذا المورد يضم أنواعًا أو مراجع غير متاحة في ورقة الاختيار. افتح الأصل كاملًا في المحرر، أو وافق صراحةً على تصدير مجموعة الأسئلة المتاحة فقط.', {available:m.items.length,totalQuestions:m.totalQuestions,skipped:m.skipped,questionTypes:m.questionTypes});
  const all = m.items.filter(id => fullItem(id, m));
  let sel = all;
  const raw = sp.get('sel');
  if (raw !== null) {
    const tokens = raw.split(',').map(x => x.trim());
    if (!raw || tokens.some(x => !/^\d+$/.test(x) || !Number.isSafeInteger(Number(x)) || Number(x) >= all.length)) {
      throw new WisaaError(400, 'invalid_question_selection', 'تحديد الأسئلة غير صالح أو لم تعد بعض الأسئلة متاحة. ارجع لإعدادات الورقة وحدّد الأسئلة من جديد.');
    }
    sel = [...new Set(tokens.map(Number))].sort((a, b) => a - b).map(i => all[i]);
  }
  const forms = Math.max(1, Math.min(4, Number(sp.get('forms')) || 1));
  const variant = parseVariant(sp.get('variant'), forms);
  const originalTotal = sel.reduce((sum,id) => sum + catalogPointUnits(fullItem(id,m)), 0) / 100;
  const totalRaw = sp.has('total') ? Number(sp.get('total')) : null;
  if (totalRaw !== null && (!Number.isFinite(totalRaw) || totalRaw <= 0 || totalRaw > 200 || Math.abs(totalRaw*100-Math.round(totalRaw*100)) > 1e-7 || Math.round(totalRaw*100) < sel.length)) throw new WisaaError(400, 'invalid_total_points', 'اختر مجموعًا حتى ٢٠٠ وبدقة جزء من مئة، يكفي لمنح كل سؤال درجة موجبة.');
  const total = totalRaw === null ? originalTotal : Math.round(totalRaw*100)/100;
  const names = String(sp.get('names') || '').slice(0, NAMES_CHARS).split(/\r?\n|،|,/).map(s => clip(s, 60).replace(/\s+/g, ' ')).filter(Boolean).slice(0, MAX_NAMES);
  const qObj = Object.fromEntries(sp.entries());
  const hdrParam = sp.get('hdr') || sp.get('header');
  const isSaudiQ = sp.get('tpl') === 'saudi' || !hdrParam || hdrParam === 'saudi';
  const base = normalizeSaudiPrintOpts(qObj, {
    term: isSaudiQ ? (SAUDI_TERM_AR[Number(m?.term)] || 'الفصل الدراسي الأول') : '',
    duration: isSaudiQ ? `${AR(Number(m?.durationMin) || 45)} دقيقة` : '',
  });
  return {
    sel, forms, variant, total, names,
    title: clip(sp.get('title'), 120).replace(/\s+/g, ' ') || learnerView(m).title,
    ...base,
    color: PRINT_COLORS.includes(base.color) ? base.color : (base.hdr === 'saudi' ? 'bw' : 'teal'),
  };
}

const BACK_KEYS = [
  'allowPartial',
  'sel', 'forms', 'variant', 'tpl', 'omr', 'hdr', 'border', 'sigTable', 'ministry',
  'gov1', 'gov2', 'eduDir', 'eduOffice', 'teacher', 'principal', 'term', 'year', 'round',
  'day', 'period', 'duration', 'date', 'basmala', 'mirror', 'font',
  'subject', 'grade', 'digits', 'color', 'grades', 'explain', 'student', 'total', 'title',
];

/** Query string to carry back to the print configurator (only known non-PII keys, re-encoded). */
function backQuery(url) {
  const p = new URLSearchParams();
  for (const k of BACK_KEYS) {
    const v = url.searchParams.get(k);
    if (v !== null && v !== '') p.set(k, v.slice(0, 200));
  }
  const sch = url.searchParams.get('schoolName') || url.searchParams.get('school');
  if (sch) p.set('schoolName', sch.slice(0, 200));
  const s = p.toString();
  return s ? '?' + s : '';
}

export function sheetHtml(m, url) {
  const opts = parseSheetOpts(url, m);
  const forms = filterFormsByVariant(buildForms(m, opts.sel, opts.forms, {totalPoints: opts.total}), opts.variant);
  return renderSheet(m, opts, forms, {back: backQuery(url)});
}
export function keyHtml(m, url) {
  const opts = parseSheetOpts(url, m);
  const forms = filterFormsByVariant(buildForms(m, opts.sel, opts.forms, {withKeys: true, totalPoints: opts.total}), opts.variant);
  return renderKeySheet(m, opts, forms, {back: backQuery(url)});
}

async function requireTeacher(helpers, what) {
  try {
    return await helpers.teacher(false);
  } catch (e) {
    if (e && e.status === 401) throw new helpers.WisaaError(401, 'teacher_sign_in_required', `${what} متاح للمعلم بعد تسجيل الدخول فقط. سجّل الدخول ثم أعد المحاولة.`);
    throw e;
  }
}

function formsQuestions(m, selectedIds) {
  const out = [];
  let group = null;
  const ids = Array.isArray(selectedIds) && selectedIds.length ? selectedIds : m.items;
  for (const id of ids) {
    const it = fullItem(id, m);
    if (!it) continue;
    const q = {id, type: 'mcq', stem: it.q, options: it.o.slice(), answerKey: 'opt_' + (it.c + 1), skills: it.s ? [it.s] : []};
    if (it.img) q.media = {src: normImgUrl(it.img)};
    if (it.p) {
      const ps = passageById(it.p, m);
      if (group && group.pid === it.p) { group.q.subQuestions.push(q); continue; }
      group = {pid: it.p, q: {id: it.p, type: 'reading_comprehension', stem: ps ? ps.title : 'نص قرائي', passage: ps ? ps.text : '', subQuestions: [q], skills: q.skills}};
      out.push(group.q);
      continue;
    }
    group = null;
    out.push(q);
  }
  return out;
}

function parsePayload(raw) {
  try { return sanitizeLibraryPayload(JSON.parse(raw || '{}'), {stripInternalFlags: true}).clean; } catch { return {}; }
}
function currentCommunityPermission(row) {
  let payload={};try { payload=JSON.parse(row?.payload_json || '{}'); } catch {}
  return checkLibraryRetrievalPermission(payload,{reviewStatus:row?.review_status,version:row?.version});
}

/** Loads ONE published community form/collection as a catalog model, or null (never throws for missing storage). */
export async function loadLibModel(env, helpers, id) {
  if (!LIB_ID_RE.test(String(id || ''))) return null;
  let db;
  try { db = helpers.requireDb(env); } catch { return null; }
  try {
    const row = await db.prepare(`SELECT i.id, i.kind, i.title, i.subject, i.grade, i.payload_json, i.rights_note, i.created_at, i.updated_at, i.version, i.review_status,
      (SELECT COUNT(*) FROM wisaa_library_items c WHERE c.source_item_id = i.id) AS copies
      FROM wisaa_library_items i WHERE i.id=? AND i.visibility='community' AND i.review_status='published' AND i.kind IN ('form','collection')`).bind(id).first();
    if (!row) return null;
    const permission=currentCommunityPermission(row);
    if(!permission.ok)return null;
    const gId = gradeFromText(row.grade) || extractSearchIntent(row.grade).gradeId || null;
    const sId = subjectFromText(row.subject) || extractSearchIntent(row.subject).subjectId || null;
    const m = libModel(row, parsePayload(row.payload_json), gId, sId);
    m.learningPermission = permission;
    m.sourceVersion = String(row.version || 1);
    return m;
  } catch {
    return null;
  }
}
export async function resolveModel(env, helpers, id) {
  return await ensureCatalogModel(env, id) || await loadLibModel(env, helpers, id);
}

async function catalogLearningContext(request, env, helpers, m, itemId, it, now) {
  if (m.community && m.learningPermission?.ok !== true) return {unavailable: 'source_review_required'};
  const db = helpers.requireDb(env);
  const actor = await helpers.optionalTeacher();
  const lrn = await learning.resolveLearner(db, request, now, {create:true, actor});
  const passage = it.p ? passageById(it.p, m)?.text : '';
  const q = await learning.registerCatalogSource(db, lrn, {
    permissionVerified: !m.community || m.learningPermission?.ok === true,
    kind: m.community ? 'community' : 'catalog', modelId:m.id, itemId,
    version:m.sourceVersion || m.edition || '1',
    question:{type:it.type || 'mcq', stem:it.q, options:it.o.map((text,index) => ({id:'opt_' + (index + 1),text})),
      answerKey:'opt_' + (it.c + 1), explanation:it.e || '', points:catalogPointUnits(it) / 100,
      skillId:it.s || null, subject:m.subjectAr || '', grade:m.gradeAr || '',
      ...(passage ? {passage} : {}), ...(it.img ? {media:{type:'image',src:normImgUrl(it.img),alt:it.alt || ''}} : {})},
  }, now);
  return {db, lrn, q};
}

// No cached publication window: every page checks current published visibility.
export function invalidateCommunityCache() {}
const COMMUNITY_BATCH = 40, COMMUNITY_SCAN_ROWS = 600, COMMUNITY_SCAN_CHARS = 2_000_000;
const COMMUNITY_COPIES = '(SELECT COUNT(*) FROM wisaa_library_items c WHERE c.source_item_id=i.id)';
function communityMeta(r) {
  const gradeId = gradeFromText(r.grade) || extractSearchIntent(r.grade).gradeId || null;
  const subjectId = subjectFromText(r.subject) || extractSearchIntent(r.subject).subjectId || null;
  let storedType=r.exam_type; if(!storedType && r.payload_json){try{storedType=JSON.parse(r.payload_json).examType;}catch{}}
  return {id: r.id, kind: r.kind, title: clip(r.title, 200), subject: clip(r.subject, 100), grade: clip(r.grade, 100),examType:clip(storedType || 'other',32),
    gradeId, stage: gradeId ? gradeById(gradeId).stage : null, subjectId,
    href: ['form', 'collection'].includes(r.kind) ? '/wisaa/model/' + encodeURIComponent(r.id) : null,
    rightsNote: clip(r.rights_note, 200), copies: Number(r.copies) || 0, createdAt: Number(r.created_at) || null, updatedAt: Number(r.updated_at) || 0};
}
function communityMatch(r, opts) {
  const it = communityMeta(r);
  for (const [key, value] of [['stage', it.stage], ['grade', it.gradeId], ['subject', it.subjectId], ['examType',it.examType]]) if (opts[key] && opts[key] !== 'all' && opts[key] !== value) return false;
  return !opts.q || matchesMultiTokenArabic([it.title, it.subject, it.grade, r.search_text].filter(Boolean).join(' '), opts.q);
}
function communityPosition(r) { return {at: Number(r.updated_at) || 0, id: r.id, copies: Number(r.copies) || 0}; }

/** Bounded keyset scan. Search matches before pagination; an unfinished scan has a resumable cursor. */
export async function scanCommunity(env, helpers, options = {}) {
  const opts = {kind: ['form', 'collection', 'lesson'].includes(options.kind) ? options.kind : '', q: clip(options.q, 120),
    sort: options.sort === 'copies' ? 'copies' : 'new', stage: clip(options.stage, 24), grade: clip(options.grade, 24), subject: clip(options.subject, 32), examType: clip(options.examType, 32)};
  const size = Math.max(1, Math.min(60, Math.trunc(Number(options.limit) || 24)));
  const scope = JSON.stringify(opts);
  let after = null;
  if (options.cursor) {
    try {
      if (String(options.cursor).length > 4000) throw new Error();
      const c = JSON.parse(decodeURIComponent(atob(String(options.cursor))));
      if (c.scope !== scope || !Number.isSafeInteger(c.at) || c.at < 0 || !LIB_ID_RE.test(c.id) || !Number.isSafeInteger(c.copies) || c.copies < 0) throw new Error();
      after = c;
    } catch { throw new helpers.WisaaError(400, 'invalid_community_cursor', 'مؤشر الصفحة لا يطابق هذا البحث. ابدأ البحث من جديد.'); }
  }
  const empty = {rows: [], available: true, hasMore: false, nextCursor: null, scanLimited: false, scanned: 0};
  let db;
  try { db = helpers.requireDb(env); } catch { return {...empty, available: false}; }
  const rows = [];
  let scanned = 0, chars = 0, exhausted = false, lookahead = false;
  try {
    while (scanned < COMMUNITY_SCAN_ROWS && chars < COMMUNITY_SCAN_CHARS) {
      const where = ["i.visibility='community'", "i.review_status='published'"], vals = [];
      if (opts.kind) { where.push('i.kind=?'); vals.push(opts.kind); }
      else where.push("i.kind IN ('form','collection')");
      if(opts.examType && opts.examType!=='all'){where.push("json_extract(CASE WHEN json_valid(i.payload_json) THEN i.payload_json ELSE '{}' END, '$.examType')=?");vals.push(opts.examType);}
      if (after) {
        const keyset = '(i.updated_at < ? OR (i.updated_at = ? AND i.id < ?))';
        if (opts.sort === 'copies') { where.push(`(${COMMUNITY_COPIES} < ? OR (${COMMUNITY_COPIES} = ? AND ${keyset}))`); vals.push(after.copies, after.copies); }
        else where.push(keyset);
        vals.push(after.at, after.at, after.id);
      }
      // Search text is an allowlist of document/question fields, never keys, solutions or student data.
      const search = opts.q ? `,(SELECT group_concat(CAST(j.value AS TEXT),' ') FROM json_tree(CASE WHEN json_valid(i.payload_json) THEN i.payload_json ELSE '{}' END) j
        WHERE j.type='text' AND j.key IN ('title','description','stem','q','question')
        AND lower(j.fullkey) NOT LIKE '%answer%' AND lower(j.fullkey) NOT LIKE '%solution%'
        AND lower(j.fullkey) NOT LIKE '%rubric%' AND lower(j.fullkey) NOT LIKE '%student%') AS search_text` : '';
      const order = opts.sort === 'copies' ? 'copies DESC,' : '';
      const {results = []} = await db.prepare(`SELECT i.id,i.kind,i.title,i.subject,i.grade,i.rights_note,i.created_at,i.updated_at,i.payload_json,i.version,i.review_status,json_extract(CASE WHEN json_valid(i.payload_json) THEN i.payload_json ELSE '{}' END, '$.examType') AS exam_type,${COMMUNITY_COPIES} AS copies${search}
        FROM wisaa_library_items i WHERE ${where.join(' AND ')} ORDER BY ${order} i.updated_at DESC,i.id DESC LIMIT ${COMMUNITY_BATCH}`).bind(...vals).all();
      if (!results.length) { exhausted = true; break; }
      let consumed = 0;
      for (const r of results) {
        scanned += 1; consumed += 1; chars += String(r.search_text || '').length+String(r.payload_json || '').length;
        after = communityPosition(r);
        if (currentCommunityPermission(r).ok && communityMatch(r, opts)) {
          const {payload_json,version,review_status,...metadata}=r;
          rows.push(metadata);
        }
        if (!options.collect && rows.length > size) { lookahead = true; break; }
        if (scanned >= COMMUNITY_SCAN_ROWS || chars >= COMMUNITY_SCAN_CHARS) break;
      }
      if (lookahead) break;
      if (consumed === results.length && results.length < COMMUNITY_BATCH) { exhausted = true; break; }
    }
    const scanLimited = !lookahead && !exhausted;
    const pageRows = options.collect ? rows : rows.slice(0, size);
    const pos = lookahead ? communityPosition(pageRows[pageRows.length - 1]) : after;
    const hasMore = lookahead || scanLimited;
    return {rows: pageRows, available: true, hasMore, nextCursor: hasMore && pos ? btoa(encodeURIComponent(JSON.stringify({...pos, scope}))) : null, scanLimited, scanned};
  } catch { return {...empty, available: false}; }
}
async function hydrateCommunity(env, helpers, rows) {
  if (!rows.length) return [];
  const db = helpers.requireDb(env);
  const {results = []} = await db.prepare(`SELECT i.* FROM wisaa_library_items i WHERE i.id IN (${rows.map(() => '?').join(',')}) AND i.visibility='community' AND i.review_status='published'`).bind(...rows.map(r => r.id)).all();
  // Recheck after the scan: a source may be withdrawn between the two reads.
  const byId = new Map(results.filter(r=>currentCommunityPermission(r).ok).map(r => [r.id, r]));
  return rows.filter(r => byId.has(r.id)).map(meta => {
    const r = {...byId.get(meta.id), copies: meta.copies}, it = communityMeta(r), payload = parsePayload(r.payload_json);
    const m = it.href ? libModel(r, payload, it.gradeId, it.subjectId) : null;
    return {...it, questionCount: m?.totalQuestions || 0, playableCount: m?.count || 0, skipped: m?.skipped || 0,
      questionTypes: m?.questionTypes || {}, unavailableReasons: m?.unavailableReasons || {}, unresolvedResources: m?.unresolvedResources || 0,
      firstStem: m?.count ? clip(m.itemsMap[m.items[0]].q, 120) : '', childCount: Array.isArray(payload.children) ? payload.children.length : 0,
      description: typeof payload.description === 'string' ? clip(payload.description, 220) : ''};
  });
}
async function listCommunity(env, helpers, options) {
  const {rows, ...status} = await scanCommunity(env, helpers, options);
  try { return {...status, items: await hydrateCommunity(env, helpers, rows)}; }
  catch { return {...status, available: false, items: []}; }
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function sameOrigin(request, url, WisaaError) {
  const origin = request.headers.get('Origin');
  if (!origin || origin !== url.origin || request.headers.get('Sec-Fetch-Site') === 'cross-site') throw new WisaaError(403, 'origin_rejected', 'رُفض الطلب لأن مصدره غير مطابق.');
}
// Hourly counter in wisaa_quota (per hashed client + shared ceiling). Returns false when the limit is reached.
async function bumpHourly(db, scopeId, limit, now) {
  const hour = new Date(now).toISOString().slice(0, 13);
  const res = await db.prepare(`INSERT INTO wisaa_quota (scope_id, day, kind, used) VALUES (?,?,'catalog_report',1)
    ON CONFLICT(scope_id, day, kind) DO UPDATE SET used=used+1 WHERE used < ?`).bind(scopeId, hour, limit).run();
  return Boolean(res.meta?.changes);
}
const REPORT_LIMIT_CLIENT = 5;
const REPORT_LIMIT_ALL = 300;

async function handleReport(request, env, helpers, url) {
  const {jsonRes, WisaaError} = helpers;
  sameOrigin(request, url, WisaaError);
  const b = await helpers.readJson(request, 4096);
  const m = await resolveModel(env, helpers, clip(b.modelId, 120));
  if (!m) throw new WisaaError(404, 'model_not_found', 'النموذج غير موجود.');
  const itemNo = Number(b.itemNo);
  if (!Number.isInteger(itemNo) || itemNo < 0 || itemNo > m.items.length) throw new WisaaError(400, 'invalid_item_no', 'اختر رقم سؤال صحيحًا أو «النموذج كله».');
  if (typeof b.text !== 'string') throw new WisaaError(400, 'invalid_report', 'اكتب وصف الخطأ.');
  const text = b.text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim();
  if (text.length < 10 || text.length > 1000) throw new WisaaError(400, 'invalid_report_length', 'وصف الخطأ يجب أن يكون بين ١٠ و١٠٠٠ حرف.');
  if (/[\w.+-]+@[\w.-]+\.[A-Za-z]{2}|(?:[0-9٠-٩۰-۹][\s().+-]*){8,}/.test(text)) throw new WisaaError(400, 'report_personal_data', 'لا تكتب بريدًا أو رقم هاتف في البلاغ؛ صف الخطأ فقط.');
  const db = helpers.requireDb(env);
  const now = helpers.nowMs(request, env);
  // Key per-client quota on hashed IP only (never client-controlled User-Agent) so UA rotation cannot bypass limits.
  const client = (await sha256Hex('catalog-report|' + (request.headers.get('CF-Connecting-IP') || 'local'))).slice(0, 24);
  const t = await helpers.optionalTeacher();
  const inputHash = await sha256Hex([m.id, itemNo, normAr(text)].join('|'));
  const receipt = 'rep_' + inputHash.slice(0, 24);
  const prior = await db.prepare("SELECT operation_id FROM wisaa_operations WHERE scope_id='catalog_reports' AND operation_id=?").bind(receipt).first();
  if (prior) return jsonRes({ok: true, receipt: prior.operation_id, reused: true}, 200);
  if (!await bumpHourly(db, 'catalog_report:' + client, REPORT_LIMIT_CLIENT, now)) throw new WisaaError(429, 'too_many_reports', 'أرسلت بلاغات كثيرة خلال ساعة؛ شكرًا لك، حاول لاحقًا.');
  if (t && t.teacherId && !await bumpHourly(db, 'catalog_report:t:' + String(t.teacherId), REPORT_LIMIT_CLIENT, now)) throw new WisaaError(429, 'too_many_reports', 'أرسلت بلاغات كثيرة خلال ساعة؛ شكرًا لك، حاول لاحقًا.');
  if (!await bumpHourly(db, 'catalog_report:all', REPORT_LIMIT_ALL, now)) throw new WisaaError(429, 'too_many_reports', 'استقبلنا بلاغات كثيرة الآن؛ حاول بعد قليل.');
  const result = {modelId: m.id, modelTitle: m.title, community: Boolean(m.community), itemNo, itemId: itemNo ? m.items[itemNo - 1] : null, text, path: '/wisaa/model/' + m.id};
  const ins = await db.prepare(`INSERT INTO wisaa_operations (scope_id, operation_id, owner_id, kind, input_hash, status, provider, result_json, last_error, created_at, updated_at)
    VALUES ('catalog_reports', ?, ?, 'catalog_report', ?, 'completed', 'catalog_report_form', ?, NULL, ?, ?)
    ON CONFLICT(scope_id, operation_id) DO NOTHING`)
    .bind(receipt, t && t.teacherId ? String(t.teacherId) : 'anon:' + client, inputHash, JSON.stringify(result), now, now).run();
  if (!ins.meta?.changes) return jsonRes({ok: true, receipt, reused: true}, 200);
  return jsonRes({ok: true, receipt}, 201);
}

export const CATALOG_BATCH_BYTES = 256 * 1024;
export const CATALOG_BATCH_ANSWERS = 1000;
function validCatalogChoice(raw, item) {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && /^[0-5]$/.test(raw.trim()) ? Number(raw) : NaN;
  return Number.isInteger(n) && n >= 0 && n < item.o.length ? n : null;
}
function pointSummary(row) {
  const complete = row.answered === row.total;
  return {...row, complete, skipped: row.total - row.answered,
    earnedPoints: row.earnedUnits / 100, maxPoints: row.maxUnits / 100,
    answeredPoints: row.answeredUnits / 100, unansweredPoints: (row.maxUnits - row.answeredUnits) / 100,
    pct: complete && row.maxUnits ? Math.round(row.earnedUnits / row.maxUnits * 100) : null,
    answeredPct: row.answeredUnits ? Math.round(row.earnedUnits / row.answeredUnits * 100) : null};
}

export async function handleCatalogApi(request, env, ctx, helpers) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  if (!path.startsWith('/api/wisaa/catalog/')) return null;
  const method = request.method;
  const {jsonRes, WisaaError} = helpers;
  const noStore = {'Cache-Control': 'no-store'};

  if (path === '/api/wisaa/catalog/session' && method === 'GET') {
    const t = await helpers.optionalTeacher();
    return jsonRes(t ? {signedIn: true, teacherId: t.teacherId || null, name: t.name || ''} : {signedIn: false}, 200, noStore);
  }
  if (path === '/api/wisaa/catalog/search' && method === 'GET') {
    const q = clip(url.searchParams.get('q'), 120);
    const browse = !q && url.searchParams.get('browse') === '1';
    const stage = clip(url.searchParams.get('stage'), 24);
    const grade = clip(url.searchParams.get('grade'), 24);
    const subject = clip(url.searchParams.get('subject'), 32);
    const examType = clip(url.searchParams.get('examType'), 32);
    const limitParam = Number(url.searchParams.get('limit'));
    const limit = Number.isFinite(limitParam) && limitParam >= 1 ? Math.min(60, Math.round(limitParam)) : (browse ? 60 : 20);
    const offsetParam = Number(url.searchParams.get('offset'));
    const offset = Number.isFinite(offsetParam) && offsetParam >= 0 ? Math.min(100_000, Math.round(offsetParam)) : 0;

    let communityScan = {rows: [], available: true, scanLimited: false, nextCursor: null};
    if (!browse && normAr(q).length >= 1) {
      communityScan = await scanCommunity(env, helpers, {q, stage, grade, subject, examType, collect: true});
    }
    const community = communityScan.rows;
    const commRows = offset < community.length ? community.slice(offset, offset + limit) : [];
    let commSlice = [];
    try {
      commSlice = (await hydrateCommunity(env, helpers, commRows)).map(it => ({
        id: it.id, title: it.title, href: it.href, gradeAr: it.grade || '', subjectAr: it.subject || '',
        unitAr: COMMUNITY_SOURCE_AR, count: it.playableCount, totalQuestions: it.questionCount, source: 'community',
      }));
    } catch { communityScan.available = false; }
    const bankOffset = Math.max(0, offset - community.length);
    const bankLimit = Math.max(0, limit - commSlice.length);
    const edition = clip(url.searchParams.get('edition'),16);
    await primeTeacherSearch(env,q,{grade,subject,examType,edition});
    const searched = unifiedSearchModels(browse ? '' : q, {
      edition,
      stage, grade, subject, examType,
      limit: Math.max(1, bankLimit),
      offset: bankOffset,
    });
    const bank = searched.models.map(learnerView).map(m => ({
      id: m.id, title: m.title, href: '/wisaa/model/' + encodeURIComponent(m.id),
      gradeAr: m.gradeAr, subjectAr: m.subjectAr, unitAr: m.unitAr,
      stage: m.stage, gradeId: m.gradeId, subject: m.subject, examType: m.examType || 'nafes',
      count: m.count, source: 'bank',...(m.practiceOnly?{practiceOnly:true,examTypeAr:'تدريب إضافي'}:{}),
    }));
    const bankSlice = bankLimit > 0 ? bank.slice(0, bankLimit) : [];
    const merged = [...commSlice, ...bankSlice];
    const total = searched.total + community.length;
    return jsonRes({
      query: q,
      total,
      offset,
      limit,
      hasMore: offset + merged.length < total,
      didYouMean: searched.didYouMean,
      results: merged,
      communityCount: community.length,
      communityAvailable: communityScan.available,
      communityScanLimited: communityScan.scanLimited,
      totalIsLowerBound: communityScan.scanLimited || !communityScan.available,
    }, 200, noStore);
  }
  if (path === '/api/wisaa/catalog/community' && method === 'GET') {
    const options = Object.fromEntries(['kind', 'q', 'sort', 'limit', 'cursor', 'stage', 'grade', 'subject', 'examType'].map(k => [k, url.searchParams.get(k) || '']));
    return jsonRes(await listCommunity(env, helpers, options), 200, noStore);
  }
  if (path === '/api/wisaa/catalog/report' && method === 'POST') {
    return handleReport(request, env, helpers, url);
  }
  if ((path === '/api/wisaa/catalog/check' || path === '/api/wisaa/catalog/hint') && method === 'POST') {
    sameOrigin(request, url, WisaaError);
    const b = await helpers.readJson(request, 2048);
    const m = await resolveModel(env, helpers, clip(b.modelId, 120));
    if (!m) throw new WisaaError(404, 'model_not_found', 'النموذج غير موجود.');
    const itemId = String(b.itemId || '');
    const it = m.items.includes(itemId) ? fullItem(itemId, m) : null;
    if (!it) throw new WisaaError(404, 'item_not_found', 'السؤال غير موجود في هذا النموذج.');
    if (path.endsWith('/hint')) {
      const context = await catalogLearningContext(request, env, helpers, m, itemId, it, Date.now());
      if (context.unavailable) return jsonRes({hintAr:it.h || '', saved:false, noteAr:'عرض التلميح متاح؛ الربط بدفتر التعلم ينتظر مراجعة سند هذا المصدر.'}, 200, noStore);
      await learning.hint(context.db, context.lrn, {itemId:context.q.id}, Date.now());
      return jsonRes({hintAr:it.h || '', saved:true, recordAs:'assisted'}, 200, {...noStore, ...(context.lrn.setCookie ? {'Set-Cookie':context.lrn.setCookie} : {})});
    }
    const choice = validCatalogChoice(b.choice, it);
    if (choice === null) throw new WisaaError(400, 'invalid_choice', 'اختر إجابة صالحة من خيارات هذا السؤال.');
    const units = catalogPointUnits(it);
    if (units === null) throw new WisaaError(422, 'invalid_question_points', 'درجة السؤال تحتاج مراجعة المعلم.');
    const maxPoints = units / 100;
    let correct = it.c === choice;
    let learningResult = {saved:false, reason:'attempt_id_required'}, setCookie = null;
    const attemptKey = b.clientAttemptId || b.clientAttemptKey;
    if (attemptKey) {
      const context = await catalogLearningContext(request, env, helpers, m, itemId, it, Date.now());
      if (context.unavailable) learningResult = {saved:false, reason:context.unavailable, noteAr:'لم يُحفظ في دفتر التعلم لأن مراجعة المصدر أو سند استعماله غير مكتملة.'};
      else {
        const result = await learning.recordAttempt(context.db, context.lrn, {itemId:context.q.id, clientAttemptId:String(attemptKey), mode:'practice', response:'opt_' + (choice + 1), assisted:b.assisted === true}, Date.now(), learning.reviewIntervals(env));
        correct = result.correct === true;
        learningResult = {saved:true, itemId:result.itemId, attemptId:result.attemptId, claimed:Boolean(context.lrn.claimedBy), replayed:result.replayed};
        setCookie = context.lrn.setCookie;
      }
    }
    return jsonRes({correct, correctIndex: it.c, explanation: it.e || '', earnedPoints: correct ? maxPoints : 0, maxPoints, learning:learningResult}, 200, {...noStore, ...(setCookie ? {'Set-Cookie':setCookie} : {})});
  }
  if (path === '/api/wisaa/catalog/grade-batch' && method === 'POST') {
    sameOrigin(request, url, WisaaError);
    const b = await helpers.readJson(request, CATALOG_BATCH_BYTES);
    const m = await resolveModel(env, helpers, clip(b.modelId, 120));
    if (!m) throw new WisaaError(404, 'model_not_found', 'النموذج غير موجود.');
    if (!Array.isArray(b.answers)) throw new WisaaError(400, 'invalid_answers', 'قائمة الإجابات غير صالحة.');
    if (b.answers.length > CATALOG_BATCH_ANSWERS) throw new WisaaError(413, 'too_many_answers', 'الحد ١٠٠٠ إجابة في تسليم المحاكاة؛ استخدم نموذجًا أقصر أو وضع التدريب سؤالًا بسؤال.');
    const picked = new Map(), seen = new Set(), modelIds = new Set(m.items);
    for (const row of b.answers) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) throw new WisaaError(400, 'invalid_answers', 'أحد صفوف الإجابات غير صالح.');
      const itemId = typeof row.itemId === 'string' ? row.itemId : '';
      if (!modelIds.has(itemId)) throw new WisaaError(400, 'invalid_item', 'تحتوي الإجابات سؤالًا لا ينتمي إلى هذا النموذج.');
      if (seen.has(itemId)) throw new WisaaError(400, 'duplicate_answer', 'أُرسل السؤال نفسه أكثر من مرة.');
      seen.add(itemId);
      if (row.choice == null || typeof row.choice === 'string' && !row.choice.trim()) continue;
      const it = fullItem(itemId, m), choice = it ? validCatalogChoice(row.choice, it) : null;
      if (choice === null) throw new WisaaError(400, 'invalid_choice', 'أحد الاختيارات خارج خيارات سؤاله؛ راجع الإجابة وأعد التسليم.');
      picked.set(itemId, choice);
    }
    if (!picked.size) throw new WisaaError(400, 'empty_submission', 'أجب عن سؤال واحد على الأقل قبل التسليم.');
    const results = [], skillMap = new Map();
    const totals = {score: 0, total: 0, answered: 0, earnedUnits: 0, maxUnits: 0, answeredUnits: 0};
    for (const itemId of m.items) {
      const it = fullItem(itemId, m);
      if (!it) continue;
      const units = catalogPointUnits(it);
      if (units === null) throw new WisaaError(422, 'invalid_question_points', 'درجات أحد أسئلة النموذج تحتاج مراجعة المعلم.');
      const sk = it.s || 'مهارة عامة';
      if (!skillMap.has(sk)) skillMap.set(sk, {skill: sk, ok: 0, total: 0, answered: 0, earnedUnits: 0, maxUnits: 0, answeredUnits: 0});
      const skRow = skillMap.get(sk);
      totals.total++; skRow.total++; totals.maxUnits += units; skRow.maxUnits += units;
      if (picked.has(itemId)) {
        totals.answered++; skRow.answered++; totals.answeredUnits += units; skRow.answeredUnits += units;
        const ch = picked.get(itemId), ok = ch === it.c;
        if (ok) { totals.score++; skRow.ok++; totals.earnedUnits += units; skRow.earnedUnits += units; }
        results.push({itemId, status: ok ? 'ok' : 'bad', choice: ch, correct: ok, correctIndex: it.c, explanation: it.e || '', earnedPoints: ok ? units / 100 : 0, maxPoints: units / 100});
      } else {
        // Missing responses have neither a verdict nor an answer key.
        results.push({itemId, status: 'skip', maxPoints: units / 100});
      }
    }
    const stripUnits = row => { const {earnedUnits, maxUnits, answeredUnits, ...out} = pointSummary(row); return out; };
    const skills = [...skillMap.values()].map(stripUnits).sort((a, b2) => (a.answeredPct ?? -1) - (b2.answeredPct ?? -1) || b2.total - a.total);
    return jsonRes({ok: true, ...stripUnits(totals), results, skills}, 200, noStore);
  }
  const mm = /^\/api\/wisaa\/catalog\/model\/([^/]+)(?:\/(sheet\.docx|key\.docx|forms\.zip|forms\.docx))?$/.exec(path);
  if (mm && method === 'GET') {
    let id = '';
    try { id = decodeURIComponent(mm[1]); } catch {}
    const m = await resolveModel(env, helpers, id);
    if (!m) throw new WisaaError(404, 'model_not_found', 'النموذج غير موجود.');
    const sub = mm[2];
    if (!sub) return jsonRes({model: publicModel(m)}, 200, m.community ? noStore : {});
    if (!m.items.length) throw new WisaaError(422, 'model_not_printable', 'لا يحتوي هذا النموذج أسئلة اختيار من متعدد قابلة للطباعة بعد.');
    const source = sourceLabelFor(m);
    const status = m.community ? 'نموذج معلم منشور في المجتمع — راجعه قبل الاستخدام' : 'نموذج تدريبي — مراجعة داخلية دون تحكيم مختص';
    if (sub === 'sheet.docx') {
      const opts = parseSheetOpts(url, m);
      const forms = filterFormsByVariant(buildForms(m, opts.sel, opts.forms, {totalPoints: opts.total}), opts.variant);
      const svgByPath = await fetchLocalSvgAssets(forms, request, env);
      const printAssets = await fetchExamPrintAssets(opts, request, env);
      const bytes = buildExamSheetDocx({
        title: opts.title,
        metaLine: [m.gradeAr, m.subjectAr, m.unitAr].filter(Boolean).join(' · '),
        modelId: m.id,
        forms,
        opts: {...opts, subject: opts.subject || m.subjectAr || '', grade: opts.grade || m.gradeAr || '', isLtr: isEnglishModel(m)},
        svgByPath, ...printAssets,
        passageLookup: pid => passageById(pid, m),
        footerNote: `أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي · ${m.id}`,
        brandLogoSvg: WISAA_MONO_PRINT_SVG,
      });
      const vTag = opts.variant !== null ? `-form-${opts.variant + 1}` : '';
      return helpers.binaryRes(bytes, helpers.DOCX, `wisaa-${m.id}${vTag}-sheet.docx`);
    }
    if (sub === 'key.docx') {
      await requireTeacher(helpers, 'مفتاح الإجابة');
      const opts = parseSheetOpts(url, m);
      const forms = filterFormsByVariant(buildForms(m, opts.sel, opts.forms, {withKeys: true, totalPoints: opts.total}), opts.variant);
      const svgByPath = await fetchLocalSvgAssets(forms, request, env);
      const printAssets = await fetchExamPrintAssets(opts, request, env);
      const bytes = buildExamKeyDocx({
        ...printAssets,
        svgByPath,
        title: opts.title,
        metaLine: [m.gradeAr, m.subjectAr].filter(Boolean).join(' · '),
        modelId: m.id,
        forms,
        opts: {...opts, subject: opts.subject || m.subjectAr || '', grade: opts.grade || m.gradeAr || '', isLtr: isEnglishModel(m)},
        contentStatus: status,
        templateOrigin: source,
        approvalStatus: 'ليس اختبارًا رسميًا',
        footerNote: `مفتاح إجابة خاص بالمعلم — أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي · ${m.id}`,
        brandLogoSvg: WISAA_MONO_PRINT_SVG,
      });
      const vTag = opts.variant !== null ? `-form-${opts.variant + 1}` : '';
      return helpers.binaryRes(bytes, helpers.DOCX, `wisaa-${m.id}${vTag}-answer-key.docx`);
    }
    // Microsoft Forms quick-import package (contains keys in the question map) — teacher only.
    await requireTeacher(helpers, 'تحويل النموذج إلى Microsoft Forms');
    const opts = parseSheetOpts(url, m);
    const pkg = buildFormsInterchangePackage(formsQuestions(m, opts.sel), {title: opts.title, subject: m.subjectAr, grade: m.gradeAr});
    if (sub === 'forms.docx') return helpers.binaryRes(pkg.docxBytes, helpers.DOCX, pkg.docxFilename);
    const z = buildZip([
      {name: pkg.docxFilename, content: pkg.docxBytes},
      {name: 'wisaa-forms-manifest.json', content: new TextEncoder().encode(JSON.stringify(pkg.manifest, null, 2))},
    ]);
    return helpers.binaryRes(z, 'application/zip', `wisaa-${m.id}-forms.zip`);
  }
  return null;
}
