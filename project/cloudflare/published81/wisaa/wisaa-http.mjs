// Shared HTTP helpers and server-side identity for Wisa'a routes.
// Identity = kernel teacher session (__Host-nafs_teacher, validated via /api/classroom/me)
// + active nafs_school_members row. Client-sent school/role values are only a *selection*
// that must match an active membership; they never grant access.
import {readClassroomAccount, assertClassroomWrite, ClassroomRequestError} from '../classroom-account.mjs';

export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=(), payment=(), usb=()',
};

export class WisaaError extends Error {
  constructor(status, code, messageAr = '', extra = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.messageAr = messageAr;
    this.extra = extra;
  }
}

export function jsonRes(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {...SECURITY_HEADERS, 'X-Robots-Tag': 'noindex, nofollow', 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers},
  });
}

const SAFE_DIAG_KEYS = new Set(['error','code','stage','traceId','status','severity','retryable','at','provider','operationId','httpStatus','redacted']);
const SENSITIVE_KEY_RE = /name|email|phone|mobile|token|secret|pass|cookie|auth|bearer|key|url|href|stem|answer|text|prompt|content|body|student|teacher|owner|school|user|sub|national|ssn|session/i;
const RECENT_FAULTS = [];

export function newTraceId(prefix = 'trc') {
  const b = crypto.getRandomValues(new Uint8Array(8));
  return prefix + '_' + [...b].map(x => x.toString(16).padStart(2, '0')).join('');
}

export function redactFaultText(input, maxLen = 180) {
  let s = String(input ?? '');
  s = s.replace(/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi, '[REDACTED_AUTH]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]*)?\b/g, '[REDACTED_JWT]')
    .replace(/(?:__Host-|__Secure-)?[A-Za-z0-9_.-]*(?:session|token|auth|csrf|teacher)[A-Za-z0-9_.-]*=[^;\s"'<>]+/gi, '[REDACTED_COOKIE]')
    .replace(/([?&](?:token|key|secret|sig|signature|auth|code|session|password|access_token)=)[^&\s"'<>]+/gi, '$1[REDACTED]')
    .replace(/https?:\/\/[^\s"'<>]+/gi, '[REDACTED_URL]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[REDACTED_EMAIL]')
    .replace(/\b(?:\+?966|05)[0-9]{7,10}\b/g, '[REDACTED_PHONE]')
    .replace(/\b[12][0-9]{9}\b/g, '[REDACTED_ID]')
    .replace(/\b[A-Fa-f0-9]{24,}\b/g, '[REDACTED_HEX]');
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

export function redactFaultData(value, depth = 0) {
  if (value == null || typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'string') return redactFaultText(value);
  if (depth >= 3) return '[REDACTED_DEPTH]';
  if (Array.isArray(value)) return value.slice(0, 12).map(v => redactFaultData(v, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SAFE_DIAG_KEYS.has(k)) out[k] = typeof v === 'string' ? redactFaultText(v, 96) : v;
      else if (SENSITIVE_KEY_RE.test(k)) out[k] = '[REDACTED]';
      else out[k] = redactFaultData(v, depth + 1);
    }
    return out;
  }
  return '[REDACTED]';
}

export function createFaultAlert({stage = 'api_runtime', code = 'internal_error', status = 500, traceId = '', messageAr = '', retryable = false, detail = null, now = Date.now()} = {}) {
  const id = /^[a-z0-9_-]{8,48}$/i.test(String(traceId || '')) ? String(traceId) : newTraceId('trc');
  const cleanStage = /^[a-z0-9_.-]{2,48}$/i.test(String(stage || '')) ? String(stage) : 'api_runtime';
  const cleanCode = /^[a-z0-9_.-]{2,64}$/i.test(String(code || '')) ? String(code) : 'internal_error';
  const st = Number(status) || 500;
  const alert = {
    traceId: id,
    stage: cleanStage,
    code: cleanCode,
    status: st,
    severity: st >= 500 ? 'critical' : 'warning',
    retryable: Boolean(retryable),
    at: Number(now) || Date.now(),
    redacted: true,
    messageAr: messageAr ? redactFaultText(messageAr, 200) : 'تعذّر إكمال المرحلة المطلوبة؛ احتفظ بمعرّف التتبع للمراجعة.',
    ...(detail && typeof detail === 'object' ? {meta: redactFaultData(detail)} : {}),
  };
  RECENT_FAULTS.push(alert);
  if (RECENT_FAULTS.length > 50) RECENT_FAULTS.shift();
  return alert;
}

export function listRecentFaultAlerts() { return RECENT_FAULTS.map(a => ({...a})); }
export function clearRecentFaultAlerts() { RECENT_FAULTS.length = 0; }

function inferFaultStage(code, status, explicit = '') {
  if (explicit) return explicit;
  const c = String(code || '').toLowerCase();
  if (/^(?:ocr|png|omr)_/.test(c)) return 'ocr_reader';
  if (/^(?:forms|relay|runner|cloud_quiz)_/.test(c)) return 'forms_provider';
  if (/^(?:docx|zip|xlsx|export|render)_/.test(c)) return 'export_docx';
  if (c === 'storage_unavailable') return 'storage';
  return status >= 500 ? 'api_runtime' : '';
}

export function errorRes(error, opts = {}) {
  const traceId = error?.extra?.traceId || error?.traceId || opts?.traceId || newTraceId('trc');
  const reply = (body, status, code, msg, extraHeaders = null) => {
    const stage = inferFaultStage(code, status, error?.extra?.stage || error?.stage || opts?.stage || '');
    const recordAlert = Boolean(stage && (status >= 500 || /^(?:ocr_reader|forms_provider|export_docx|grading|storage)$/.test(stage)));
    if (recordAlert) createFaultAlert({stage, code, status, traceId, messageAr: msg, retryable: status === 429 || status === 503 || status === 504, detail: opts?.detail || null});
    const hdrs = extraHeaders instanceof Headers ? Object.fromEntries(extraHeaders.entries()) : (extraHeaders && typeof extraHeaders === 'object' ? extraHeaders : {});
    return jsonRes({...body, traceId, ...(stage ? {stage} : {})}, status, {...hdrs, 'X-Wisaa-Trace-Id': traceId});
  };
  if (error instanceof WisaaError) return reply({error: error.code, messageAr: error.messageAr, ...error.extra}, error.status, error.code, error.messageAr, error.headers);
  if (error instanceof ClassroomRequestError) {
    const messages = {
      login_required: 'سجّل الدخول بحساب المعلم لاستخدام هذه الأداة.',
      origin_rejected: 'رُفض الطلب لأن مصدره غير مطابق لعنوان المنصة.',
      csrf_rejected: 'انتهت صلاحية رمز الحماية؛ أعد تحميل الصفحة.',
      request_too_large: 'حجم الطلب يتجاوز الحد المسموح.',
      json_required: 'صيغة الطلب يجب أن تكون JSON.',
      invalid_json: 'تعذر قراءة الطلب.',
    };
    const msg = messages[error.code] || '';
    return reply({error: error.code, messageAr: msg}, error.status, error.code, msg);
  }
  if (error?.name === 'XlsxError' || error?.name === 'ZipError' || error?.code === 'docx_limit_exceeded') {
    const status = /too_large|bomb|limit_exceeded/.test(error.code || '') ? 413 : 422;
    const msg = error.messageAr || error.message || 'تعذر قراءة الملف أو تجاوز حدود الحجم المسموح.';
    return reply({error: error.code || 'invalid_file', messageAr: msg}, status, error.code || 'invalid_file', msg);
  }
  if (typeof error?.code === 'string' && /^(?:png_|omr_|ocr_)/.test(error.code)) {
    const status = /too_large/.test(error.code) ? 413 : /unavailable|timeout|failed/.test(error.code) ? 503 : 422;
    const omrMsgs = {
      png_bad_signature: 'صيغة الصورة غير مدعومة؛ يجب إرسال صورة PNG صالحة.',
      png_too_large: 'أبعاد الصورة كبيرة جدًا؛ صغّر الصورة وحاول مجددًا.',
      png_decompressed_too_large: 'حجم بيانات الصورة المفكوكة يتجاوز الحد المسموح.',
      png_interlaced_unsupported: 'صور PNG المتداخلة غير مدعومة.',
      png_palette_unsupported: 'صور PNG المفهرسة غير مدعومة؛ استخدم صورة رمادية أو ملونة RGB.',
      png_bit_depth_unsupported: 'عمق البت في الصورة غير مدعوم (يلزم 8-bit).',
    };
    const msg = error.messageAr || omrMsgs[error.code] || 'تعذر قراءة صورة الورقة أو إعدادات OMR/OCR غير صالحة.';
    return reply({error: error.code, messageAr: msg}, status, error.code, msg);
  }
  // D1 missing table / binding = storage not available. Never pretend success.
  const text = String(error?.message || error);
  if (/no such table|D1_ERROR|SQLITE|database/i.test(text)) {
    const msg = 'تعذر الوصول إلى قاعدة البيانات؛ لم يُحفظ أي تغيير. أعد المحاولة لاحقًا.';
    return reply({error: 'storage_unavailable', messageAr: msg}, 503, 'storage_unavailable', msg);
  }
  const msg = 'حدث خطأ غير متوقع؛ لم يُعتمد أي تغيير.';
  return reply({error: 'internal_error', messageAr: msg}, 500, 'internal_error', msg);
}

export async function readJson(request, maxBytes = 512 * 1024) {
  const type = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') throw new WisaaError(415, 'json_required', 'صيغة الطلب يجب أن تكون JSON.');
  const declared = Number(request.headers.get('Content-Length') || 0);
  if (declared > maxBytes) throw new WisaaError(413, 'payload_too_large', `حجم الطلب يتجاوز ${Math.round(maxBytes / 1024)} كيلوبايت.`);
  const reader = request.body?.getReader();
  if (!reader) return {};
  const chunks = [];
  let size = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new WisaaError(413, 'payload_too_large', `حجم الطلب يتجاوز ${Math.round(maxBytes / 1024)} كيلوبايت.`);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let off = 0;
  for (const c of chunks) { bytes.set(c, off); off += c.byteLength; }
  const text = new TextDecoder().decode(bytes);
  if (!text.trim()) return {};
  try {
    const value = JSON.parse(text);
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {}
  throw new WisaaError(400, 'invalid_json', 'تعذر قراءة الطلب.');
}

export function base64ToBytes(b64, maxBytes) {
  const clean = String(b64 || '').replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) throw new WisaaError(400, 'invalid_file_encoding', 'ترميز الملف غير صالح.');
  if (clean.length * 0.75 > maxBytes) throw new WisaaError(413, 'file_too_large', `حجم الملف يتجاوز ${Math.round(maxBytes / 1048576)} ميجابايت.`);
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function sha256Hex(input) {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const buf = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export function newId(prefix) {
  const r = crypto.getRandomValues(new Uint8Array(16));
  return prefix + '_' + [...r].map(b => b.toString(16).padStart(2, '0')).join('');
}

export function randomToken(bytes = 32) {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map(b => b.toString(16).padStart(2, '0')).join('');
}

export function readCookie(request, name) {
  const parts = (request.headers.get('Cookie') || '').split(';').map(p => p.trim()).filter(p => p.startsWith(name + '='));
  return parts.length === 1 ? parts[0].slice(name.length + 1) : '';
}

export function cookieHeader(name, value, maxAgeSeconds) {
  return `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

export function requireDb(env) {
  if (!env?.DB) throw new WisaaError(503, 'storage_unavailable', 'قاعدة البيانات غير مهيأة لهذه البيئة؛ لا يمكن حفظ العمل.');
  return env.DB;
}

/** Test clock: only honored when the test-only binding WISAA_TEST_CLOCK==='1' is set. */
export function nowMs(request, env) {
  if (env?.WISAA_TEST_CLOCK === '1') {
    const v = Number(request.headers.get('X-Wisaa-Test-Clock'));
    if (Number.isFinite(v) && v > 0) return v;
  }
  return Date.now();
}

/**
 * Resolve the authenticated actor and its scope.
 * @returns {{teacherId,email,name,admin,scopeId,schoolId,role,memberships,account}}
 */
export async function resolveActor(request, env, ctx, previous, {write = false} = {}) {
  const db = requireDb(env);
  const account = await readClassroomAccount(request, env, ctx, previous);
  if (write) assertClassroomWrite(request, account);
  const teacher = account.teacher;
  const memberships = (await db.prepare(
    "SELECT m.school_id schoolId, COALESCE(s.name, '') schoolName, CASE WHEN m.role='principal' THEN 'director' ELSE m.role END role FROM nafs_school_members m LEFT JOIN nafs_schools s ON s.id = m.school_id WHERE m.teacher_id=? AND m.active=1"
  ).bind(teacher.id).all()).results || [];
  const url = new URL(request.url);
  const headerScope = (request.headers.get('X-Wisaa-Scope') || '').trim();
  const headerSchool = (request.headers.get('X-Wisaa-School') || '').trim()
    || (headerScope.startsWith('school:') ? headerScope.slice(7).trim() : '');
  const explicitSchoolId = (url.searchParams.get('schoolId') || '').trim();
  const rawQuerySchool = (url.searchParams.get('school') || '').trim();
  // Guard catalog print/sheet/key URLs so a legacy printed school display name (e.g. Arabic/spaces)
  // never collides with D1 schoolId membership resolution, while preserving strict 403 on all real school IDs.
  const isCatalogPrintRoute = /^\/(?:api\/wisaa\/catalog|wisaa)\/model\//.test(url.pathname);
  const looksLikeDisplayName = /[\s\u0600-\u06FF]/.test(rawQuerySchool);
  const querySchool = explicitSchoolId || (isCatalogPrintRoute && looksLikeDisplayName ? '' : rawQuerySchool);
  const requested = headerSchool || querySchool;
  let scopeId = 'personal:' + teacher.id;
  let schoolId = null;
  let role = 'owner';
  if (requested && requested !== 'personal') {
    const membership = memberships.find(m => m.schoolId === requested);
    if (!membership) throw new WisaaError(403, 'school_access_required', 'لست عضوًا نشطًا في هذه المدرسة، أو أُلغيت عضويتك.');
    scopeId = 'school:' + requested;
    schoolId = requested;
    role = membership.role;
  }
  return {teacherId: teacher.id, email: teacher.email, name: teacher.name || '', admin: Boolean(teacher.admin), scopeId, schoolId, role, memberships, account};
}

/** Re-check, at execution time, that the actor still holds the scope (used before each deferred step). */
export async function actorStillAuthorized(db, actor) {
  if (!actor.schoolId) {
    const row = await db.prepare(`SELECT 1 ok FROM classroom_sessions WHERE token_hash=? AND teacher_id=? AND expires_at>?`)
      .bind(actor.account.sessionHash, actor.teacherId, Date.now()).first();
    return Boolean(row);
  }
  const row = await db.prepare(
    `SELECT 1 ok FROM nafs_school_members m JOIN classroom_sessions s ON s.teacher_id=m.teacher_id
     WHERE m.teacher_id=? AND m.school_id=? AND m.active=1 AND s.token_hash=? AND s.expires_at>?`
  ).bind(actor.teacherId, actor.schoolId, actor.account.sessionHash, Date.now()).first();
  return Boolean(row);
}

export function safeHref(value) {
  const v = String(value || '');
  return /^\/(?!\/)[\w\-./?=&%#]*$/.test(v) ? v : '#';
}

export function escHtml(v) {
  return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
