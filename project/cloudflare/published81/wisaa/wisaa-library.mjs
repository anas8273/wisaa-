// Wisa'a (وِساع) Community & School Resource Library Service.
// Pure ESM (no node: imports; runs in Cloudflare Workers and Node 22+).
// Backed by D1 table `wisaa_library_items` (wisaa-schema-v2.sql).
// Guarantees:
//   - Student PII / submission / grade / roster keys are recursively stripped before save and copy.
//   - Publishing rejects any payload containing forbidden student data.
//   - Copies are completely independent private drafts with source lineage & preserved rights_note.
//   - Upstream update comparisons never overwrite teacher edits; flags never delete historical copies.
import {WisaaError, newId} from './wisaa-http.mjs';
import {matchesMultiTokenArabic} from './wisaa-search-engine.mjs';

export const LIBRARY_KINDS = ['form', 'collection', 'lesson'];
export const LIBRARY_VISIBILITIES = ['private', 'school', 'community'];
export const LIBRARY_REVIEW_STATUSES = ['draft', 'pending_review', 'published', 'flagged'];
export const DEFAULT_RIGHTS_NOTE = 'إعداد المعلم — خالٍ من بيانات الطلاب';

const MAX_PAYLOAD_BYTES = 200_000;
const MAX_RECURSION_DEPTH = 16;

// Normalized keys (lowercase, underscores/hyphens removed) that can carry student PII or results.
// Note: singular `grade` (grade level like "سادس ابتدائي") is intentionally allowed, while plural
// `grades` (student scores) and all student/submission/roster keys are strictly forbidden.
const FORBIDDEN_NORM_KEYS = new Set([
  'student',
  'students',
  'learner',
  'learners',
  'submissions',
  'submission',
  'grades',
  'gradebook',
  'roster',
  'rosters',
  'studentname',
  'studentnames',
  'studentid',
  'studentids',
  'studentref',
  'studentrefs',
  'studentemail',
  'studentphone',
  'studentresults',
  'studentresult',
  'studentgrades',
  'studentscores',
  'studentanswers',
  'studentresponses',
  'studentdata',
  'studentlist',
  'studentpii',
  'nationalid',
  'email',
  'phone',
  'attempts',
  'responses',
  'results',
  'score',
  'scores',
  'marks',
]);

const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function clip(value, max) {
  return String(value ?? '').trim().slice(0, max);
}

function normTimestamp(now) {
  const n = Number(now);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : Date.now();
}

function normalizeKey(key) {
  return String(key || '').toLowerCase().replace(/[_-]/g, '');
}

function isForbiddenStudentKey(key) {
  return FORBIDDEN_NORM_KEYS.has(normalizeKey(key));
}

function parseJsonSafe(raw, fallback = {}) {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function requireActor(actor) {
  if (!actor || typeof actor.scopeId !== 'string' || !actor.scopeId || typeof actor.teacherId !== 'string' || !actor.teacherId) {
    throw new WisaaError(401, 'login_required', 'يلزم تسجيل الدخول بحساب معلم صالح.');
  }
}

/**
 * Recursively strips forbidden student/submission/result keys from any payload structure.
 * Returns { clean, strippedKeys }.
 */
export function sanitizeLibraryPayload(value, {stripInternalFlags = false} = {}) {
  const strippedKeys = [];
  const walk = (node, path, depth) => {
    if (depth > MAX_RECURSION_DEPTH) return null;
    if (node === null || node === undefined) return node;
    if (typeof node !== 'object') return node;
    if (Array.isArray(node)) {
      return node.map((item, idx) => walk(item, `${path}[${idx}]`, depth + 1));
    }
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      if (UNSAFE_OBJECT_KEYS.has(k)) continue;
      if (stripInternalFlags && (k === '_reviewFlags' || k === 'reviewFlags')) continue;
      const fullPath = path ? `${path}.${k}` : k;
      if (isForbiddenStudentKey(k)) {
        strippedKeys.push(fullPath);
        continue;
      }
      out[k] = walk(v, fullPath, depth + 1);
    }
    return out;
  };
  const root = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const clean = walk(root, '', 0) || {};
  return {clean, strippedKeys};
}

/**
 * Recursively inspects a value for any forbidden student/submission/result keys.
 */
function findForbiddenStudentKeys(value) {
  const found = [];
  const walk = (node, path, depth) => {
    if (depth > MAX_RECURSION_DEPTH || !node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach((item, idx) => walk(item, `${path}[${idx}]`, depth + 1));
      return;
    }
    for (const [k, v] of Object.entries(node)) {
      if (UNSAFE_OBJECT_KEYS.has(k)) continue;
      const fullPath = path ? `${path}.${k}` : k;
      if (isForbiddenStudentKey(k)) {
        found.push(fullPath);
        continue;
      }
      walk(v, fullPath, depth + 1);
    }
  };
  walk(value, '', 0);
  return found;
}

function isVisibleToActor(row, actor) {
  if (!row || !actor) return false;
  if (row.visibility === 'community' && row.review_status === 'published') return true;
  if (row.scope_id !== actor.scopeId) return false;
  if (row.visibility === 'private') return row.owner_id === actor.teacherId;
  return true;
}

function rowToLibraryItem(row, {includeInternalFlags = false} = {}) {
  if (!row) return null;
  const rawPayload = parseJsonSafe(row.payload_json, {});
  const payload = includeInternalFlags
    ? rawPayload
    : sanitizeLibraryPayload(rawPayload, {stripInternalFlags: true}).clean;
  return {
    id: row.id,
    scopeId: row.scope_id,
    ownerId: row.owner_id,
    kind: row.kind,
    visibility: row.visibility,
    reviewStatus: row.review_status,
    title: row.title,
    subject: row.subject ?? null,
    grade: row.grade ?? null,
    sourceItemId: row.source_item_id ?? null,
    sourceVersion: row.source_version ?? null,
    version: row.version,
    rightsNote: row.rights_note,
    payload,
    flagsCount: Number(row.flags_count || 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Extracts searchable text values (titles, names, headings, descriptions, tags) inside payload
 * including any nested collection child titles, without matching raw JSON structural key names.
 */
function extractPayloadSearchTexts(payload) {
  const texts = [];
  const pushStr = s => {
    if (typeof s === 'string') {
      const t = s.trim();
      if (t) texts.push(t);
    }
  };
  const walk = (node, depth) => {
    if (depth > 8 || !node) return;
    if (typeof node === 'string') {
      pushStr(node);
      return;
    }
    if (Array.isArray(node)) {
      for (const el of node) {
        if (typeof el === 'string') pushStr(el);
        else if (el && typeof el === 'object') walk(el, depth + 1);
      }
      return;
    }
    if (typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) {
        if (k === '_reviewFlags' || k === 'reviewFlags') continue;
        if (typeof v === 'string') {
          if (['title', 'name', 'heading', 'subtitle', 'description', 'subject', 'grade', 'topic', 'stem', 'label'].includes(k)) {
            pushStr(v);
          }
        } else if (v && typeof v === 'object') {
          walk(v, depth + 1);
        }
      }
    }
  };
  walk(payload, 0);
  return texts;
}

function normalizeSearchText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}

function itemMatchesQuery(item, rawQuery) {
  const q = String(rawQuery || '').trim();
  if (!q) return true;
  const combined = [
    item.title,
    item.subject || '',
    item.grade || '',
    ...extractPayloadSearchTexts(item.payload),
  ].filter(Boolean).join(' ');
  return matchesMultiTokenArabic(combined, q);
}

function buildPayloadFromBody(body) {
  if (body?.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)) {
    return body.payload;
  }
  const fallback = {};
  for (const key of ['description', 'items', 'children', 'questions', 'sections', 'objectives', 'steps', 'tags', 'rubric', 'answerKey']) {
    if (body && Object.hasOwn(body, key) && body[key] !== undefined) {
      fallback[key] = body[key];
    }
  }
  return fallback;
}

/**
 * Creates a `form`, `collection`, or `lesson` in `actor.scopeId`.
 * Recursively strips forbidden student/submission keys BEFORE saving.
 * Always initializes `review_status` as `'draft'` (community publishing requires `publishLibraryItem`).
 */
export async function createLibraryItem(db, actor, body = {}, now = Date.now()) {
  requireActor(actor);
  const ts = normTimestamp(now);
  const kind = String(body?.kind || '').trim();
  if (!LIBRARY_KINDS.includes(kind)) {
    throw new WisaaError(400, 'invalid_library_kind', 'نوع المورد يجب أن يكون نموذجًا (form) أو مجموعة (collection) أو درسًا (lesson).');
  }
  const title = clip(body?.title, 200);
  if (title.length < 2) {
    throw new WisaaError(400, 'title_required', 'عنوان المورد مطلوب (حرفان على الأقل).');
  }
  // Community publishing must always go through publishLibraryItem; new items start as private (or school if in school scope).
  const requestedVis = String(body?.visibility || 'private').trim();
  const visibility = requestedVis === 'school' && actor.schoolId ? 'school' : 'private';
  const subject = body?.subject ? clip(body.subject, 100) : null;
  const grade = body?.grade ? clip(body.grade, 100) : null;
  const rightsNote = clip(body?.rightsNote ?? body?.rights_note, 300) || DEFAULT_RIGHTS_NOTE;

  const rawPayload = buildPayloadFromBody(body);
  const {clean, strippedKeys} = sanitizeLibraryPayload(rawPayload, {stripInternalFlags: true});
  const payloadJson = JSON.stringify(clean);
  if (payloadJson.length > MAX_PAYLOAD_BYTES) {
    throw new WisaaError(413, 'payload_too_large', 'حجم محتوى المورد يتجاوز الحد المسموح (200 كيلوبايت).');
  }

  const id = newId('lib');
  await db.prepare(
    `INSERT INTO wisaa_library_items
      (id, scope_id, owner_id, kind, visibility, review_status, title, subject, grade,
       source_item_id, source_version, version, rights_note, payload_json, flags_count, created_at, updated_at)
     VALUES (?,?,?,?,?,'draft',?,?,?,NULL,NULL,1,?,?,0,?,?)`
  ).bind(
    id, actor.scopeId, actor.teacherId, kind, visibility,
    title, subject, grade, rightsNote, payloadJson, ts, ts,
  ).run();

  const saved = await db.prepare('SELECT * FROM wisaa_library_items WHERE id=?').bind(id).first();
  return {
    ...rowToLibraryItem(saved),
    strippedKeys,
  };
}

/**
 * Lists items owned by `actor.scopeId` (respecting private ownership) OR
 * (`visibility='community'` AND `review_status='published'`).
 * Searches inside title, subject, grade, and collection child titles (`payload_json`).
 */
export async function listLibraryItems(db, actor, {visibility, kind, q, reviewStatus} = {}) {
  requireActor(actor);
  const visibilityCond = actor.admin
    ? `((scope_id=? AND (visibility<>'private' OR owner_id=?)) OR (visibility='community' AND review_status IN ('published','pending_review','flagged')))`
    : `((scope_id=? AND (visibility<>'private' OR owner_id=?)) OR (visibility='community' AND review_status='published'))`;
  const where = [visibilityCond];
  const values = [actor.scopeId, actor.teacherId];

  if (visibility && LIBRARY_VISIBILITIES.includes(visibility)) {
    where.push('visibility=?');
    values.push(visibility);
  }
  if (kind && LIBRARY_KINDS.includes(kind)) {
    where.push('kind=?');
    values.push(kind);
  }
  if (actor.admin && reviewStatus && ['draft', 'pending_review', 'published', 'flagged'].includes(String(reviewStatus))) {
    where.push('review_status=?');
    values.push(String(reviewStatus));
  }

  const query = clip(q, 100);
  // Pre-filter in SQL when q has no Arabic alef/taa/yaa ambiguity; always run exact normalized JS filter
  // over title, subject, grade, and extracted collection child titles so JSON key names never false-match.
  const limit = query ? 300 : 100;
  const sql = `SELECT * FROM wisaa_library_items WHERE ${where.join(' AND ')} ORDER BY updated_at DESC LIMIT ${limit}`;
  const {results} = await db.prepare(sql).bind(...values).all();
  const items = (results || []).map(r => rowToLibraryItem(r, {includeInternalFlags: Boolean(actor.admin)}));

  if (!query) return items;
  return items.filter(item => itemMatchesQuery(item, query));
}

/**
 * Publishes a library item from `private` -> `school` (requires `actor.schoolId`)
 * or `community` (admin can set `review_status='published'`; non-admin marks `pending_review`).
 * Rejects any item containing forbidden student/submission data.
 */
export async function publishLibraryItem(db, actor, id, {visibility, reviewStatus} = {}, now = Date.now()) {
  requireActor(actor);
  const ts = normTimestamp(now);
  const targetVisibility = String(visibility || '').trim();
  if (targetVisibility !== 'school' && targetVisibility !== 'community') {
    throw new WisaaError(400, 'invalid_visibility', 'نطاق النشر يجب أن يكون المدرسة (school) أو المجتمع (community).');
  }

  const row = await db.prepare('SELECT * FROM wisaa_library_items WHERE id=?').bind(String(id || '')).first();
  if (!row) {
    throw new WisaaError(404, 'library_item_not_found', 'المورد غير موجود.');
  }

  const sameScope = row.scope_id === actor.scopeId;
  // Private drafts belong exclusively to their owner (directors cannot force-publish colleagues' private drafts).
  if (row.visibility === 'private' && row.owner_id !== actor.teacherId) {
    throw new WisaaError(404, 'library_item_not_found', 'المورد غير موجود أو خارج نطاقك.');
  }
  const canManageInScope = sameScope && (row.owner_id === actor.teacherId || actor.role === 'director' || actor.role === 'owner');
  const isAdminReview = Boolean(actor.admin) && targetVisibility === 'community' && (sameScope || row.visibility === 'community');

  if (!canManageInScope && !isAdminReview) {
    if (!sameScope) {
      throw new WisaaError(404, 'library_item_not_found', 'المورد غير موجود أو خارج نطاقك.');
    }
    throw new WisaaError(403, 'not_item_owner', 'لا تملك صلاحية نشر مورد أنشأه معلم آخر.');
  }

  // Reject items containing any student PII / grades / submissions / roster data.
  const payload = parseJsonSafe(row.payload_json, {});
  const foundKeys = findForbiddenStudentKeys(payload);
  if (foundKeys.length > 0) {
    throw new WisaaError(
      422,
      'student_data_forbidden',
      'لا يمكن نشر مورد يحتوي على بيانات طلاب أو درجات أو تسليمات؛ أزل بيانات الطلاب أولًا.',
      {foundKeys},
    );
  }

  let nextVisibility = targetVisibility;
  let nextReviewStatus;

  if (targetVisibility === 'school') {
    if (!actor.schoolId || !sameScope) {
      throw new WisaaError(409, 'school_scope_required', 'النشر على مستوى المدرسة يتطلب العمل ضمن مساحة مدرسة نشطة.');
    }
    nextReviewStatus = 'published';
  } else {
    // targetVisibility === 'community'
    if (actor.admin) {
      const requested = String(reviewStatus || 'published').trim();
      nextReviewStatus = ['published', 'pending_review', 'flagged'].includes(requested) ? requested : 'published';
    } else {
      nextReviewStatus = 'pending_review';
    }
  }

  // Strip internal moderation flags when publishing/re-publishing so reporter identities never persist in published payloads.
  const {clean: cleanPublished} = sanitizeLibraryPayload(payload, {stripInternalFlags: true});
  const resetFlags = Boolean(actor.admin) && nextReviewStatus === 'published';
  await db.prepare(
    resetFlags
      ? 'UPDATE wisaa_library_items SET visibility=?, review_status=?, flags_count=0, payload_json=?, updated_at=? WHERE id=?'
      : 'UPDATE wisaa_library_items SET visibility=?, review_status=?, payload_json=?, updated_at=? WHERE id=?'
  ).bind(nextVisibility, nextReviewStatus, JSON.stringify(cleanPublished), ts, row.id).run();

  const updated = await db.prepare('SELECT * FROM wisaa_library_items WHERE id=?').bind(row.id).first();
  return rowToLibraryItem(updated, {includeInternalFlags: Boolean(actor.admin)});
}

/**
 * Copies a visible library item (published community item or visible item in actor's own school/scope)
 * into `actor.scopeId` as a brand-new `private` draft with `source_item_id = orig.id`,
 * `source_version = orig.version`, preserving `rights_note`, guaranteeing ZERO student/result fields
 * are copied, and leaving the original item completely untouched.
 */
export async function copyLibraryItem(db, actor, id, now = Date.now()) {
  requireActor(actor);
  const ts = normTimestamp(now);
  const orig = await db.prepare('SELECT * FROM wisaa_library_items WHERE id=?').bind(String(id || '')).first();
  if (!orig || !isVisibleToActor(orig, actor)) {
    throw new WisaaError(404, 'library_item_not_found', 'المورد غير موجود أو غير متاح للنسخ في نطاقك.');
  }

  const origPayload = parseJsonSafe(orig.payload_json, {});
  const {clean} = sanitizeLibraryPayload(origPayload, {stripInternalFlags: true});
  const payloadJson = JSON.stringify(clean);
  if (payloadJson.length > MAX_PAYLOAD_BYTES) {
    throw new WisaaError(413, 'payload_too_large', 'حجم محتوى المورد يتجاوز الحد المسموح للنسخ.');
  }

  const copyId = newId('lib');
  const preservedRightsNote = orig.rights_note || DEFAULT_RIGHTS_NOTE;
  await db.prepare(
    `INSERT INTO wisaa_library_items
      (id, scope_id, owner_id, kind, visibility, review_status, title, subject, grade,
       source_item_id, source_version, version, rights_note, payload_json, flags_count, created_at, updated_at)
     VALUES (?,?,?,?,'private','draft',?,?,?,?,?,1,?,?,0,?,?)`
  ).bind(
    copyId, actor.scopeId, actor.teacherId, orig.kind,
    orig.title, orig.subject, orig.grade,
    orig.id, orig.version, preservedRightsNote, payloadJson, ts, ts,
  ).run();

  const created = await db.prepare('SELECT * FROM wisaa_library_items WHERE id=?').bind(copyId).first();
  return rowToLibraryItem(created);
}

/**
 * Compares a copied library item against its `source_item_id` (if still accessible),
 * returning `{ hasUpdate, copyVersion, sourceVersionAtCopy, currentSourceVersion, diffSummaryAr }`
 * WITHOUT overwriting or modifying the teacher's local copy.
 */
export async function compareUpstreamUpdate(db, actor, copyId) {
  requireActor(actor);
  const copy = await db.prepare(
    'SELECT * FROM wisaa_library_items WHERE id=? AND scope_id=?'
  ).bind(String(copyId || ''), actor.scopeId).first();

  if (!copy || (copy.visibility === 'private' && copy.owner_id !== actor.teacherId)) {
    throw new WisaaError(404, 'library_item_not_found', 'النسخة غير موجودة أو خارج نطاقك.');
  }

  if (!copy.source_item_id) {
    return {
      hasUpdate: false,
      sourceAccessible: false,
      copyVersion: copy.version,
      sourceVersionAtCopy: copy.source_version ?? null,
      currentSourceVersion: null,
      diffSummaryAr: 'هذا المورد أصل مستقل وليس نسخة من مورد آخر.',
    };
  }

  const src = await db.prepare('SELECT * FROM wisaa_library_items WHERE id=?').bind(copy.source_item_id).first();
  if (!src || !isVisibleToActor(src, actor)) {
    return {
      hasUpdate: false,
      sourceAccessible: false,
      copyVersion: copy.version,
      sourceVersionAtCopy: copy.source_version ?? null,
      currentSourceVersion: null,
      diffSummaryAr: 'المورد الأصلي لم يعد متاحًا للمقارنة؛ نسختك المحلية محفوظة ومستقلة بالكامل دون أي تغيير.',
    };
  }

  const sourceVersionAtCopy = copy.source_version ?? 1;
  const currentSourceVersion = src.version;
  const hasUpdate = currentSourceVersion > sourceVersionAtCopy;

  if (!hasUpdate) {
    return {
      hasUpdate: false,
      sourceAccessible: true,
      copyVersion: copy.version,
      sourceVersionAtCopy,
      currentSourceVersion,
      diffSummaryAr: `لا يوجد تحديث أحدث في المورد الأصلي (الإصدار الحالي ${currentSourceVersion})؛ تعديلاتك المحلية محفوظة كما هي.`,
    };
  }

  const changes = [];
  if (src.title !== copy.title) changes.push(`العنوان («${src.title}»)`);
  if ((src.subject || '') !== (copy.subject || '')) changes.push('المادة');
  if ((src.grade || '') !== (copy.grade || '')) changes.push('الصف');

  const copyPayload = sanitizeLibraryPayload(parseJsonSafe(copy.payload_json, {}), {stripInternalFlags: true}).clean;
  const srcPayload = sanitizeLibraryPayload(parseJsonSafe(src.payload_json, {}), {stripInternalFlags: true}).clean;
  if (JSON.stringify(srcPayload) !== JSON.stringify(copyPayload)) {
    const srcItems = Array.isArray(srcPayload.items) ? srcPayload.items.length
      : (Array.isArray(srcPayload.questions) ? srcPayload.questions.length : null);
    const copyItems = Array.isArray(copyPayload.items) ? copyPayload.items.length
      : (Array.isArray(copyPayload.questions) ? copyPayload.questions.length : null);
    if (srcItems !== null && copyItems !== null && srcItems !== copyItems) {
      changes.push(`عدد العناصر (${copyItems} ← ${srcItems})`);
    } else {
      changes.push('محتوى المورد');
    }
  }

  const changeDetail = changes.length ? ` أبرز الاختلافات: ${changes.join('، ')}.` : '';
  return {
    hasUpdate: true,
    sourceAccessible: true,
    copyVersion: copy.version,
    sourceVersionAtCopy,
    currentSourceVersion,
    diffSummaryAr: `يتوفر إصدار أحدث من المورد الأصلي (الإصدار ${currentSourceVersion} مقابل الإصدار ${sourceVersionAtCopy} وقت النسخ).${changeDetail} لن تُستبدل تعديلاتك المحلية تلقائيًا.`,
  };
}

/**
 * Increments `flags_count` and records a review flag on a library item
 * without deleting or modifying any historical copies derived from it.
 */
export async function flagLibraryItem(db, actor, id, reason, now = Date.now()) {
  requireActor(actor);
  const ts = normTimestamp(now);
  const cleanReason = clip(reason, 500);
  if (cleanReason.length < 3) {
    throw new WisaaError(400, 'flag_reason_required', 'اذكر سبب البلاغ بوضوح (3 أحرف على الأقل).');
  }

  const row = await db.prepare('SELECT * FROM wisaa_library_items WHERE id=?').bind(String(id || '')).first();
  const canFlag = row && (
    isVisibleToActor(row, actor)
    || Boolean(actor.admin)
    || (row.visibility === 'community' && row.review_status === 'flagged')
  );
  if (!canFlag) {
    throw new WisaaError(404, 'library_item_not_found', 'المورد غير موجود أو خارج نطاقك.');
  }

  const payload = parseJsonSafe(row.payload_json, {});
  const existingFlags = Array.isArray(payload._reviewFlags) ? payload._reviewFlags : [];
  const alreadyFlaggedByActor = existingFlags.some(f => f && f.by === actor.teacherId);
  if (alreadyFlaggedByActor && !actor.admin) {
    return {
      ...rowToLibraryItem(row),
      duplicateFlag: true,
      historicalCopiesPreserved: true,
      noteAr: 'سبق تسجيل بلاغك على هذا المورد وهو قيد المراجعة.',
    };
  }
  const flagEntry = {by: actor.teacherId, reason: cleanReason, at: ts};
  const nextFlags = [...existingFlags.slice(-24), flagEntry];
  const nextCount = Number(row.flags_count || 0) + 1;

  // Prevent single-user takedown DoS of admin-published community items:
  // keep published community items listed until an admin flags them OR >= 3 distinct users report them.
  const shouldDelist = Boolean(actor.admin)
    || row.visibility !== 'community'
    || row.review_status !== 'published'
    || nextCount >= 3;
  const nextStatus = shouldDelist ? 'flagged' : row.review_status;

  let nextPayloadJson = JSON.stringify({...payload, _reviewFlags: nextFlags});
  if (nextPayloadJson.length > MAX_PAYLOAD_BYTES) {
    const compactFlag = {by: actor.teacherId, reason: cleanReason.slice(0, 120), at: ts};
    nextPayloadJson = JSON.stringify({...payload, _reviewFlags: [compactFlag]});
    if (nextPayloadJson.length > MAX_PAYLOAD_BYTES) {
      nextPayloadJson = row.payload_json;
    }
  }

  await db.prepare(
    `UPDATE wisaa_library_items
     SET flags_count = ?, review_status = ?, payload_json = ?, updated_at = ?
     WHERE id = ?`
  ).bind(nextCount, nextStatus, nextPayloadJson, ts, row.id).run();

  const updated = await db.prepare('SELECT * FROM wisaa_library_items WHERE id=?').bind(row.id).first();
  return {
    ...rowToLibraryItem(updated, {includeInternalFlags: Boolean(actor.admin)}),
    flagRecorded: true,
    delisted: nextStatus === 'flagged',
    historicalCopiesPreserved: true,
    noteAr: nextStatus === 'flagged'
      ? 'سُجّل البلاغ وأُحيل المورد للمراجعة دون حذف أو تعديل أي نسخ محفوظة سابقًا لدى المعلمين.'
      : 'سُجّل البلاغ للمراجعة الإدارية مع استمرار إتاحة المورد المعتمد حتى استكمال المراجعة.',
  };
}
