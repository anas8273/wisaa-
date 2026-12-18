// Wisa'a catalog APIs under /api/wisaa/catalog/*. Public endpoints never return answer keys (`c`);
// only /check reveals the key of ONE item after the learner answers, and the answer-key / Forms
// exports require a signed-in teacher. Community (teacher-shared, published) library items are
// adapted to the same model shape server-side (libModel) so play/print/check work identically.
import {buildFormsInterchangePackage} from './wisaa-forms-bridge.mjs';
import {buildZip} from './zip.mjs';
import {sanitizeLibraryPayload} from './wisaa-library.mjs';
import {
  MODELS, modelById, searchModels, publicModel, answerFor, buildForms, passageById, fullItem, gradeFromText, subjectFromText, gradeById, normImgUrl, SOURCE_AR, sourceLabelFor,
  libModel, LIB_ID_RE, COMMUNITY_SOURCE_AR, normAr,
} from './catalog-lib.mjs';
import {unifiedSearchModels, matchesMultiTokenArabic, extractSearchIntent} from './wisaa-search-engine.mjs';
import {renderSheet, renderKeySheet, PRINT_COLORS, digitsFn} from './catalog-pages.mjs';
import {buildExamSheetDocx, buildExamKeyDocx, normalizeSaudiPrintOpts, fetchLocalSvgAssets} from './docx-export.mjs';
import {isEnglishModel, WISAA_MONO_PRINT_SVG} from './doc-math-qr.mjs';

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
  const all = m.items.filter(id => fullItem(id, m));
  let sel = all;
  const raw = sp.get('sel');
  if (raw !== null && raw !== '') {
    const idx = [...new Set(raw.split(',').map(x => Number(x)).filter(n => Number.isInteger(n) && n >= 0 && n < all.length))].sort((a, b) => a - b);
    if (idx.length) sel = idx.map(i => all[i]);
  }
  const forms = Math.max(1, Math.min(4, Number(sp.get('forms')) || 1));
  const variant = parseVariant(sp.get('variant'), forms);
  const totalRaw = Number(sp.get('total'));
  const total = Number.isFinite(totalRaw) && totalRaw >= 1 && totalRaw <= 200 ? Math.round(totalRaw) : sel.length;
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
    title: clip(sp.get('title'), 120).replace(/\s+/g, ' ') || m.title,
    ...base,
    color: PRINT_COLORS.includes(base.color) ? base.color : (base.hdr === 'saudi' ? 'bw' : 'teal'),
  };
}

const BACK_KEYS = [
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
  const forms = filterFormsByVariant(buildForms(m, opts.sel, opts.forms), opts.variant);
  return renderSheet(m, opts, forms, {back: backQuery(url)});
}
export function keyHtml(m, url) {
  const opts = parseSheetOpts(url, m);
  const forms = filterFormsByVariant(buildForms(m, opts.sel, opts.forms, {withKeys: true}), opts.variant);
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

/** Loads ONE published community form/collection as a catalog model, or null (never throws for missing storage). */
export async function loadLibModel(env, helpers, id) {
  if (!LIB_ID_RE.test(String(id || ''))) return null;
  let db;
  try { db = helpers.requireDb(env); } catch { return null; }
  try {
    const row = await db.prepare(`SELECT i.id, i.kind, i.title, i.subject, i.grade, i.payload_json, i.rights_note, i.created_at, i.updated_at,
      (SELECT COUNT(*) FROM wisaa_library_items c WHERE c.source_item_id = i.id) AS copies
      FROM wisaa_library_items i WHERE i.id=? AND i.visibility='community' AND i.review_status='published' AND i.kind IN ('form','collection')`).bind(id).first();
    if (!row) return null;
    const gId = gradeFromText(row.grade) || extractSearchIntent(row.grade).gradeId || null;
    const sId = subjectFromText(row.subject) || extractSearchIntent(row.subject).subjectId || null;
    return libModel(row, parsePayload(row.payload_json), gId, sId);
  } catch {
    return null;
  }
}
export async function resolveModel(env, helpers, id) {
  return modelById(id) || await loadLibModel(env, helpers, id);
}

const COMMUNITY_CACHE = new WeakMap();
const COMMUNITY_CACHE_TTL_MS = 20_000;

export function invalidateCommunityCache(db) {
  if (db) COMMUNITY_CACHE.delete(db);
}

async function listCommunity(env, helpers, kind, {useCache = false} = {}) {
  let db;
  try { db = helpers.requireDb(env); } catch { return {items: [], available: false}; }
  if (useCache && !kind) {
    const hit = COMMUNITY_CACHE.get(db);
    if (hit && Date.now() - hit.at < COMMUNITY_CACHE_TTL_MS) {
      return {items: hit.items, available: true};
    }
  }
  try {
    const where = ["i.visibility='community'", "i.review_status='published'"];
    const vals = [];
    if (kind && ['form', 'collection', 'lesson'].includes(kind)) { where.push('i.kind=?'); vals.push(kind); }
    const sql = `SELECT i.id, i.kind, i.title, i.subject, i.grade, i.payload_json, i.rights_note, i.created_at, i.updated_at,
      (SELECT COUNT(*) FROM wisaa_library_items c WHERE c.source_item_id = i.id) AS copies
      FROM wisaa_library_items i WHERE ${where.join(' AND ')} ORDER BY i.updated_at DESC LIMIT 200`;
    const {results} = await db.prepare(sql).bind(...vals).all();
    const items = (results || []).map(r => {
      const payload = parsePayload(r.payload_json);
      const qs = Array.isArray(payload.questions) ? payload.questions : Array.isArray(payload.items) ? payload.items : [];
      const gradeId = gradeFromText(r.grade) || extractSearchIntent(r.grade).gradeId || null;
      const subjectId = subjectFromText(r.subject) || extractSearchIntent(r.subject).subjectId || null;
      const openable = r.kind === 'form' || r.kind === 'collection';
      const lm = openable ? libModel(r, payload, gradeId, subjectId) : null;
      return {
        id: r.id, kind: r.kind, title: clip(r.title, 200), subject: clip(r.subject, 100), grade: clip(r.grade, 100),
        gradeId, stage: gradeId ? gradeById(gradeId).stage : null, subjectId,
        questionCount: qs.length, playableCount: lm ? lm.count : 0, firstStem: lm && lm.count ? clip(lm.itemsMap[lm.items[0]].q, 120) : '',
        childCount: Array.isArray(payload.children) ? payload.children.length : 0,
        description: typeof payload.description === 'string' ? clip(payload.description, 220) : '',
        href: openable ? '/wisaa/model/' + encodeURIComponent(r.id) : null,
        rightsNote: clip(r.rights_note, 200), copies: Number(r.copies || 0), createdAt: Number(r.created_at) || null, updatedAt: Number(r.updated_at) || null,
      };
    });
    if (!kind) COMMUNITY_CACHE.set(db, {at: Date.now(), items});
    return {items, available: true};
  } catch {
    return {items: [], available: false};
  }
}

function communityMatches(items, q, {stage = '', grade = '', subject = '', examType = ''} = {}) {
  if (!normAr(q)) return [];
  if (examType && examType !== 'all') return [];
  return items.filter(it => {
    if (!it.href) return false;
    if (stage && stage !== 'all' && (!it.stage || it.stage !== stage)) return false;
    if (grade && grade !== 'all' && (!it.gradeId || it.gradeId !== grade)) return false;
    if (subject && subject !== 'all' && (!it.subjectId || it.subjectId !== subject)) return false;
    const hay = [it.title, it.subject, it.grade, it.description, it.firstStem].filter(Boolean).join(' ');
    return matchesMultiTokenArabic(hay, q);
  }).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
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
    const offset = Number.isFinite(offsetParam) && offsetParam >= 0 ? Math.min(500, Math.round(offsetParam)) : 0;

    let community = [];
    if (!browse && normAr(q).length >= 1) {
      const {items} = await listCommunity(env, helpers, null, {useCache: true});
      community = communityMatches(items, q, {stage, grade, subject, examType}).slice(0, 6).map(it => ({
        id: it.id, title: it.title, href: it.href, gradeAr: it.grade || '', subjectAr: it.subject || '',
        unitAr: COMMUNITY_SOURCE_AR, count: it.playableCount, source: 'community',
      }));
    }
    const commSlice = offset < community.length ? community.slice(offset, offset + limit) : [];
    const bankOffset = Math.max(0, offset - community.length);
    const bankLimit = Math.max(0, limit - commSlice.length);
    const searched = unifiedSearchModels(browse ? '' : q, {
      stage, grade, subject, examType,
      limit: Math.max(1, bankLimit),
      offset: bankOffset,
    });
    const bank = searched.models.map(m => ({
      id: m.id, title: m.title, href: '/wisaa/model/' + encodeURIComponent(m.id),
      gradeAr: m.gradeAr, subjectAr: m.subjectAr, unitAr: m.unitAr,
      stage: m.stage, gradeId: m.gradeId, subject: m.subject, examType: m.examType || 'nafes',
      count: m.count, source: 'bank',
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
    }, 200, noStore);
  }
  if (path === '/api/wisaa/catalog/community' && method === 'GET') {
    return jsonRes(await listCommunity(env, helpers, url.searchParams.get('kind')), 200, noStore);
  }
  if (path === '/api/wisaa/catalog/report' && method === 'POST') {
    return handleReport(request, env, helpers, url);
  }
  if (path === '/api/wisaa/catalog/check' && method === 'POST') {
    const b = await helpers.readJson(request, 2048);
    const m = await resolveModel(env, helpers, clip(b.modelId, 120));
    const choice = Number(b.choice);
    if (!m) throw new WisaaError(404, 'model_not_found', 'النموذج غير موجود.');
    if (!Number.isInteger(choice) || choice < 0 || choice > 5) throw new WisaaError(400, 'invalid_choice', 'اختر إجابة صالحة.');
    const a = answerFor(m, String(b.itemId || ''));
    if (!a) throw new WisaaError(404, 'item_not_found', 'السؤال غير موجود في هذا النموذج.');
    return jsonRes({correct: a.c === choice, correctIndex: a.c, explanation: a.e}, 200, noStore);
  }
  if (path === '/api/wisaa/catalog/grade-batch' && method === 'POST') {
    sameOrigin(request, url, WisaaError);
    const b = await helpers.readJson(request, 16384);
    const m = await resolveModel(env, helpers, clip(b.modelId, 120));
    if (!m) throw new WisaaError(404, 'model_not_found', 'النموذج غير موجود.');
    if (!Array.isArray(b.answers) || b.answers.length > Math.max(60, m.items.length)) {
      throw new WisaaError(400, 'invalid_answers', 'قائمة الإجابات غير صالحة.');
    }
    const picked = new Map();
    for (const row of b.answers) {
      if (!row || typeof row !== 'object') continue;
      const itemId = String(row.itemId || '');
      const ch = Number(row.choice);
      if (itemId && Number.isInteger(ch) && ch >= 0 && ch <= 5 && !picked.has(itemId)) picked.set(itemId, ch);
    }
    if (!picked.size) throw new WisaaError(400, 'empty_submission', 'أجب عن سؤال واحد على الأقل قبل التسليم.');
    const results = [];
    const skillMap = new Map();
    let score = 0;
    let answered = 0;
    for (const itemId of m.items) {
      const it = fullItem(itemId, m);
      if (!it) continue;
      const sk = it.s || 'مهارة عامة';
      if (!skillMap.has(sk)) skillMap.set(sk, {skill: sk, ok: 0, total: 0});
      const skRow = skillMap.get(sk);
      skRow.total += 1;
      if (picked.has(itemId)) {
        answered += 1;
        const ch = picked.get(itemId);
        const ok = ch === it.c;
        if (ok) { score += 1; skRow.ok += 1; }
        results.push({itemId, status: ok ? 'ok' : 'bad', choice: ch, correct: ok, correctIndex: it.c, explanation: it.e || ''});
      } else {
        // Never reveal keys for unanswered items so grade-batch cannot be abused as a zero-effort key scraper.
        results.push({itemId, status: 'skip', correct: false});
      }
    }
    const total = results.length;
    const pct = total ? Math.round((score / total) * 100) : 0;
    const skills = [...skillMap.values()].map(x => ({...x, pct: x.total ? Math.round((x.ok / x.total) * 100) : 0})).sort((a, b2) => a.pct - b2.pct || b2.total - a.total);
    return jsonRes({ok: true, score, total, answered, skipped: total - answered, pct, results, skills}, 200, noStore);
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
      const forms = filterFormsByVariant(buildForms(m, opts.sel, opts.forms), opts.variant);
      const svgByPath = await fetchLocalSvgAssets(forms, request, env);
      const bytes = buildExamSheetDocx({
        title: opts.title,
        metaLine: [m.gradeAr, m.subjectAr, m.unitAr].filter(Boolean).join(' · '),
        modelId: m.id,
        forms,
        opts: {...opts, subject: opts.subject || m.subjectAr || '', grade: opts.grade || m.gradeAr || '', isLtr: isEnglishModel(m)},
        svgByPath,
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
      const forms = filterFormsByVariant(buildForms(m, opts.sel, opts.forms, {withKeys: true}), opts.variant);
      const bytes = buildExamKeyDocx({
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
