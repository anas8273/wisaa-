// Wisa'a (وِساع) Community & School Resource Library Service.
// Pure ESM (no node: imports; runs in Cloudflare Workers and Node 22+).
// Backed by D1 table `wisaa_library_items` (wisaa-schema-v2.sql).
// Guarantees:
//   - Student PII / submission / grade / roster keys are recursively stripped before save and copy.
//   - Publishing rejects any payload containing forbidden student data.
//   - Copies are completely independent private drafts with source lineage & preserved rights_note.
//   - Upstream update comparisons never overwrite teacher edits; flags never delete historical copies.
import {WisaaError, newId, sha256Hex} from './wisaa-http.mjs';
import {isPracticeScope} from './curriculum-scope-v19.mjs';
import {GRADES,SUBJECTS} from './catalog-lib.mjs';
import {matchesMultiTokenArabic,libraryRequest,parseTeacherIntent,normArSearch,stripEditionPhrases,normalizeGradePhrases,MAX_TEACHER_SEARCH_LENGTH} from './wisaa-search-engine.mjs';
import {copyQuestionRecord, DIRECT_GENERATION_TYPES, inspectQuestionRubric} from './question-plan.mjs';
import {buildCollectionBundleDocx,buildExamSheetDocx, buildExamKeyDocx, normalizeSaudiPrintOpts, parseLogoDataUrl} from './docx-export.mjs';
import {walkPrintItems} from './exam-media-contract.mjs';
import {revalidateQuestionSourceEvidence} from './source-generation.mjs';
import {annotateQuestionSourceEvidence} from './source-grounding.mjs';

export const LIBRARY_KINDS = ['form', 'collection', 'lesson'];
export const LIBRARY_VISIBILITIES = ['private', 'school', 'community'];
export const LIBRARY_REVIEW_STATUSES = ['draft', 'pending_review', 'published', 'flagged'];
export const DEFAULT_RIGHTS_NOTE = 'إعداد المعلم — خالٍ من بيانات الطلاب';

const MAX_PAYLOAD_BYTES = 200_000;
const MAX_LIBRARY_MEDIA_IMAGES = 60;
const MAX_LIBRARY_MEDIA_CHARS = 1_048_576;
const MAX_RECURSION_DEPTH = 16;
const PAYLOAD_ENCODER = new TextEncoder();
export const LIBRARY_EXAM_TYPES = Object.freeze(['final','monthly','midterm','periodic','quiz','unit','diagnostic','formative','practice','worksheet','central','nafes','qudrat','tahsili','step','license','professional_license','mawhiba','other']);
export const LIBRARY_LICENSE_STATUSES = Object.freeze(['original','authorized','open_license','public_domain','unknown']);
const QUESTION_TYPES = new Set([...DIRECT_GENERATION_TYPES, 'matching','classification','word_order','reading_comprehension','listening','essay','guided_writing','branching_story','word_image_match','image_completion','missing_letter','image_labeling','counting','color_quantity','image_sequence','letter_tracing','harakat_practice','sentence_order','rewrite','multi_select','numeric']);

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
  let nodes = 0;
  const walk = (node, path, depth) => {
    if (++nodes > 50000 || depth > MAX_RECURSION_DEPTH) throw new WisaaError(413, 'library_structure_too_large', 'تجاوز تعقيد محتوى المورد الحد المسموح؛ قسّمه إلى موارد أصغر. لم يُحذف محتوى بصمت.');
    if (node === null || node === undefined) return node;
    if (typeof node !== 'object') return node;
    if (Array.isArray(node)) {
      return node.map((item, idx) => walk(item, `${path}[${idx}]`, depth + 1));
    }
    const out = {};
    // Only a genuine authored question may use marks as an alias for its
    // maximum weight. Student marks/results elsewhere remain forbidden.
    const question = QUESTION_TYPES.has(node.type) && typeof (node.stem ?? node.q) === 'string';
    if (question && node.points == null && node.marks != null) {
      const points = Number(String(node.marks).replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-1632)).replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-1776)).replace(/٫/g,'.'));
      if (!Number.isFinite(points) || points <= 0 || points > 1000) throw new WisaaError(422,'invalid_question_weight','درجة السؤال يجب أن تكون موجبة وصالحة.');
      out.points = points;
    }
    for (const [k, v] of Object.entries(node)) {
      if (UNSAFE_OBJECT_KEYS.has(k)) continue;
      if (stripInternalFlags && (k === '_reviewFlags' || k === 'reviewFlags')) continue;
      const fullPath = path ? `${path}.${k}` : k;
      if (isForbiddenStudentKey(k)) {
        if (question && k === 'marks' && (out.points != null || node.points != null)) continue;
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

function isVisibleToActor(row, actor, now = Date.now()) {
  if (!row || !actor) return false;
  if (row.visibility === 'community' && row.review_status === 'published') {
    // Owners and moderators retain the original for repair/review. Public
    // readers need a currently valid grant and review for this exact version.
    if (actor.admin || (row.scope_id === actor.scopeId && row.owner_id === actor.teacherId)) return true;
    return checkLibraryRetrievalPermission(parseJsonSafe(row.payload_json,{}), {reviewStatus:row.review_status,version:row.version,now}).ok;
  }
  if (actor.admin && row.visibility === 'community' && ['pending_review','flagged'].includes(row.review_status)) return true;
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

const scopeNames = {
  grade:new Map(GRADES.map(g=>[g.id,g.ar])),
  subject:new Map(SUBJECTS.map(s=>[s.id,s.ar])),
};
function prepareLibrarySearch(rawQuery) {
  // The library's own search box also accepts queries without resource names.
  // Apply the same scope and provenance checks before matching body text.
  const req=libraryRequest(rawQuery) || {kind:null,query:normArSearch(rawQuery)};
  if (!req.kind && !req.query) return null;
  const intent=parseTeacherIntent(req.query);
  // Match the requested edition against the source record only. Neither a page
  // number nor an incidental year in the body is reliable edition metadata.
  const query=normalizeGradePhrases(intent.edition ? stripEditionPhrases(req.query) : req.query);
  return {...req,query,intent,metadata:new Map()};
}
export function itemMatchesQuery(item, rawQuery, req=prepareLibrarySearch(rawQuery)) {
  if (req) {
    const kind=item.payload?.resourceType==='summary'?'summary':item.kind;
    if (req.kind && (req.kind==='both' ? !['summary','collection'].includes(kind) : kind!==req.kind)) return false;
    const {intent,metadata}=req;
    if (intent.conflict) return false;
    if (intent.edition) {
      const years=normArSearch(item.payload?.provenance?.edition).match(/(?<!\d)(?:14\d\d|20\d\d)(?!\d)/g) || [];
      // An alternate calendar may be present, but two different values
      // in the requested calendar do not establish one edition.
      const sameCalendar = years.filter(y=>y.slice(0,2)===intent.edition.slice(0,2));
      if (!sameCalendar.length || sameCalendar.some(y=>y!==intent.edition)) return false;
    }
    // Explicit subject and grade metadata take precedence over body keywords.
    for (const key of ['grade','subject']) {
      const value=String(item[key]||'').trim();
      if (!intent[key]) continue;
      if (!value) return false;
      if (scopeNames[key].has(value)) {
        if (value!==intent[key]) return false;
        continue;
      }
      if (!metadata.has(value)) metadata.set(value,parseTeacherIntent(value));
      const descriptor=metadata.get(value);
      if (descriptor.conflict) return false;
      const actual=descriptor[key];
      if (actual!==intent[key]) return false;
    }
  }
  const q = req ? req.query : String(rawQuery || '').trim();
  if (!q) return true;
  const combined = [
    item.title,
    scopeNames.subject.get(item.subject) || item.subject || '',
    scopeNames.grade.get(item.grade) || item.grade || '',
    item.payload?.provenance?.sourceName,item.payload?.provenance?.edition,item.payload?.provenance?.sourcePage,
    item.payload?.summaryText, ...extractPayloadSearchTexts(item.payload),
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

function safeSourceUrl(value) {
  if (!value) return '';
  try { const u = new URL(String(value)); return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password ? u.href.slice(0,2000) : ''; } catch { return ''; }
}

const INDIVIDUAL_RIGHT_KEYS = ['view', 'attribution', 'copy', 'edit', 'distribute', 'automate'];
export function normalizeLibraryProvenance(raw = {}, now = Date.now()) {
  const requested = String(raw?.licenseStatus || 'unknown').toLowerCase();
  const licenseStatus = LIBRARY_LICENSE_STATUSES.includes(requested) ? requested : 'unknown';
  const rawRights = raw?.rights && typeof raw.rights === 'object' && !Array.isArray(raw.rights) ? raw.rights : null;
  const rights = rawRights ? Object.fromEntries(INDIVIDUAL_RIGHT_KEYS.filter(k => typeof rawRights[k] === 'boolean').map(k => [k, rawRights[k]])) : null;
  return {
    licenseStatus, sourceName:clip(raw.sourceName,200), ownerName:clip(raw.ownerName,200),
    sourceUrl:safeSourceUrl(raw.sourceUrl), sourcePage:clip(raw.sourcePage,80), edition:clip(raw.edition,80),
    publishedOn:clip(raw.publishedOn,40), retrievedAt:raw.retrievedAt ? normTimestamp(raw.retrievedAt) : normTimestamp(now),
    permissionScope:clip(raw.permissionScope,120), permissionEvidence:clip(raw.permissionEvidence,2000),
    licenseName:clip(raw.licenseName,160), declarationAccepted:raw.declarationAccepted === true,
    sha256:/^[a-f0-9]{64}$/i.test(String(raw.sha256 || '')) ? String(raw.sha256).toLowerCase() : '',
    expiresAt:Number.isFinite(Number(raw.expiresAt)) && Number(raw.expiresAt)>0 ? Math.trunc(Number(raw.expiresAt)) : null,
    revoked:raw.revoked === true,
    ...(rights && Object.keys(rights).length ? {rights} : {}),
  };
}

export function checkIndividualRight(payload, rightName, now = Date.now()) {
  if (!INDIVIDUAL_RIGHT_KEYS.includes(rightName)) return {ok:false,code:'unknown_right'};
  const p = payload?.provenance ? normalizeLibraryProvenance(payload.provenance, now) : null;
  if (!p) return {ok:true,right:rightName};
  if (p.revoked || (p.expiresAt && p.expiresAt <= now)) return {ok:false,code:'source_permission_inactive',right:rightName};
  if (p.rights && Object.hasOwn(p.rights, rightName)) {
    if (p.rights[rightName] === true) return {ok:true,right:rightName};
    const viewOnly = p.rights.view === true && !p.rights.copy && !p.rights.edit && !p.rights.distribute;
    return {ok:false,code:viewOnly ? 'source_view_only' : 'source_right_denied',right:rightName};
  }
  if (p.permissionScope === 'view_only') {
    return ['view','attribution'].includes(rightName) ? {ok:true,right:rightName} : {ok:false,code:'source_view_only',right:rightName};
  }
  return {ok:true,right:rightName};
}

export function checkLibraryPermission(raw = {}, now = Date.now()) {
  const p = normalizeLibraryProvenance(raw, now);
  if (p.revoked || (p.expiresAt && p.expiresAt <= now)) return {ok:false,code:'source_permission_inactive'};
  if (p.permissionScope==='view_only') return {ok:false,code:'source_view_only'};
  if (p.rights && p.rights.view === true && p.rights.copy === false && p.rights.distribute === false) return {ok:false,code:'source_view_only'};
  if (!p.declarationAccepted || !p.sourceName || !p.ownerName || !p.permissionScope) return {ok:false,code:'source_permission_missing'};
  if (p.permissionScope!=='copy_and_adapt') return {ok:false,code:'source_permission_missing'};
  if (p.licenseStatus === 'original') return {ok:true,licenseStatus:p.licenseStatus};
  if (p.licenseStatus === 'authorized' && p.permissionEvidence) return {ok:true,licenseStatus:p.licenseStatus};
  if (p.licenseStatus === 'open_license' && p.sourceUrl && p.licenseName) return {ok:true,licenseStatus:p.licenseStatus};
  if (p.licenseStatus === 'public_domain' && p.sourceUrl && p.permissionEvidence) return {ok:true,licenseStatus:p.licenseStatus};
  return {ok:false,code:'source_permission_missing'};
}

export function publicationPermission(payload, now) {
  const primary = checkLibraryPermission(payload?.provenance, now);
  if (primary.code==='source_view_only') return primary;
  let failed = null;
  const walk = (v, depth=0, ownSource=false) => {
    if (failed?.code==='source_view_only' || depth>MAX_RECURSION_DEPTH || !v || typeof v!=='object') return;
    if (Array.isArray(v)) { v.forEach(x=>walk(x,depth+1,ownSource)); return; }
    const isQuestion=typeof(v.stem ?? v.q)==='string';
    if (v !== payload && (v.provenance || (ownSource && !isQuestion))) {
      const check=checkLibraryPermission(v.provenance || v.payload?.provenance,now);
      if (!check.ok && (!failed || check.code==='source_view_only')) failed={...check,childTitle:clip(v.title,160),childRestricted:true};
    }
    for (const key of (isQuestion ? ['subQuestions'] : ['questions','items','children','sections','resources','payload','forms'])) if(v[key]) walk(v[key],depth+1,['items','children','resources'].includes(key));
  };
  walk(payload);
  return failed || primary;
}

// Call with a row loaded by the server. This is not an authorization endpoint
// for declarations provided by a browser.
export function checkLibraryRetrievalPermission(payload,{reviewStatus,version,now=Date.now()}={}){
  const permission=publicationPermission(payload,now);
  if(!permission.ok)return permission;
  const review=payload?.review;
  if(reviewStatus!=='published'||!review?.reviewerId||!review?.reviewedAt||Number(review?.version)!==Number(version)||review?.contentReviewed!==true||review?.answerKeysChecked!==true)return {ok:false,code:'resource_review_incomplete'};
  return {ok:true,version:Number(version),reviewedAt:review.reviewedAt,reviewerId:review.reviewerId};
}

// W05: Externalize validated PNG/JPEG rasters into wisaa_library_media so 5x82KB
// illustrated exams save cleanly under SQLite's 200KB payload_json CHECK constraint.
function libraryMediaSlots(payload) {
  const slots = [];
  const visitList = list => {
    if (!Array.isArray(list)) return;
    walkPrintItems(list, q => {
      for (const [parent, key] of [[q.media, 'src'], [q.media, 'fallbackSrc'], [q, 'img']]) {
        if (parent && typeof parent[key] === 'string') slots.push([parent, key]);
      }
    });
  };
  if (payload && typeof payload === 'object') {
    visitList(payload.questions);
    visitList(payload.items);
    for (const f of payload.forms || []) visitList(f?.items || f?.questions);
    for (const f of payload.authoredForms || []) visitList(f?.items || f?.questions);
    if (payload.print && typeof payload.print.logoDataUrl === 'string') slots.push([payload.print, 'logoDataUrl']);
  }
  return slots;
}
async function packLibraryMedia(payload) {
  const raw = JSON.stringify(payload);
  if (PAYLOAD_ENCODER.encode(raw).length <= MAX_PAYLOAD_BYTES) return {json: raw, assets: new Map()};
  const copy = JSON.parse(raw), assets = new Map(), cache = new Map(), refs = [];
  for (const [i, [parent, key]] of libraryMediaSlots(copy).entries()) {
    const src = parent[key];
    if (!/^data:image\/(?:png|jpeg);base64,/i.test(src)) continue;
    if (src.length > MAX_LIBRARY_MEDIA_CHARS || !parseLogoDataUrl(src)) {
      throw new WisaaError(422, 'library_image_invalid', 'تعذّر التحقق من إحدى صور الاختبار قبل حفظها في المكتبة.');
    }
    if (!cache.has(src)) {
      if (cache.size >= MAX_LIBRARY_MEDIA_IMAGES) throw new WisaaError(413, 'library_media_count', 'قسّم الاختبار أو استخدم حتى ٦٠ صورة مختلفة.');
      const digest = await sha256Hex(src);
      cache.set(src, digest);
      assets.set(digest, src);
    }
    refs.push([i, cache.get(src)]);
    parent[key] = '';
  }
  if (refs.length) {
    copy._mediaSlots = refs;
    copy._mediaMapHash = await sha256Hex(JSON.stringify(refs));
  }
  const packed = JSON.stringify(copy);
  if (PAYLOAD_ENCODER.encode(packed).length > MAX_PAYLOAD_BYTES) {
    throw new WisaaError(413, 'payload_too_large', 'محتوى المورد يتجاوز200كيلوبايت؛ قسّمه إلى موارد أصغر. لم يُقتطع أي سؤال.');
  }
  return {json: packed, assets};
}
async function ensureLibraryMediaTable(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS wisaa_library_media (item_id TEXT NOT NULL, scope_id TEXT NOT NULL, owner_id TEXT NOT NULL, digest TEXT NOT NULL CHECK(length(digest)=64), src TEXT NOT NULL CHECK(length(src)<=1048576), PRIMARY KEY(item_id, digest))').run();
}
function libraryMediaStatements(db, itemId, scopeId, ownerId, assets) {
  return Array.from(assets, ([digest, src]) =>
    db.prepare('INSERT OR REPLACE INTO wisaa_library_media (item_id, scope_id, owner_id, digest, src) VALUES (?,?,?,?,?)').bind(itemId, scopeId, ownerId, digest, src)
  );
}
async function hydrateLibraryMedia(db, row, item) {
  const payload = item?.payload;
  if (!payload || (!payload._mediaSlots && !payload._mediaMapHash)) return item;
  const failMedia = () => { throw new WisaaError(409, 'library_media_incomplete', 'تعذّر التحقق من إحدى صور المورد في المكتبة. أعد فتح المسودة قبل المتابعة.'); };
  if (!Array.isArray(payload._mediaSlots) || !payload._mediaSlots.length || !payload._mediaMapHash || await sha256Hex(JSON.stringify(payload._mediaSlots)) !== payload._mediaMapHash) failMedia();
  const {results = []} = await db.prepare('SELECT digest, src FROM wisaa_library_media WHERE item_id=? AND scope_id=? AND owner_id=?').bind(row.id, row.scope_id, row.owner_id).all();
  const assets = new Map();
  for (const r of results) {
    if (await sha256Hex(r.src) !== r.digest) failMedia();
    assets.set(r.digest, r.src);
  }
  const slots = libraryMediaSlots(payload);
  for (const [i, digest] of payload._mediaSlots) {
    if (!Number.isInteger(i) || !slots[i] || !assets.has(digest)) failMedia();
    const [parent, key] = slots[i];
    if (parent[key] !== '') failMedia();
    parent[key] = assets.get(digest);
  }
  delete payload._mediaSlots;
  delete payload._mediaMapHash;
  return item;
}
function qDiffFields(s, n) {
  const f = [], eq = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  if (String(s?.stem ?? s?.q ?? '') !== String(n?.stem ?? n?.q ?? '')) f.push('stem');
  if (!eq(s?.options, n?.options)) f.push('options');
  if (!eq(s?.answerKey ?? s?.correctIndex ?? s?.answer, n?.answerKey ?? n?.correctIndex ?? n?.answer)) f.push('answerKey');
  if (!eq(s?.points ?? s?.rubric, n?.points ?? n?.rubric)) f.push('points');
  if (!eq([s?.image, s?.imageDataUrl, s?.media, s?.mediaHash, s?.attachments], [n?.image, n?.imageDataUrl, n?.media, n?.mediaHash, n?.attachments])) f.push('media');
  if (String(s?.type || 'mcq') !== String(n?.type || 'mcq')) f.push('type');
  return f.length ? f : ['other'];
}
function libraryConflictDiff(serverRow, serverItem, incomingTitle, incomingPayload) {
  const sq = Array.isArray(serverItem?.payload?.questions) ? serverItem.payload.questions : [];
  const iq = Array.isArray(incomingPayload?.questions) ? incomingPayload.questions : [];
  const sMap = new Map(sq.map((q, i) => [String(q?.id || ('idx_' + i)), {q, i}]));
  const iMap = new Map(iq.map((q, i) => [String(q?.id || ('idx_' + i)), {q, i}]));
  const changed = [], questionDiffs = [];
  for (const [k, {q, i}] of iMap) {
    const prev = sMap.get(k);
    if (!prev) { changed.push(k); questionDiffs.push({id: k, status: 'added', fields: ['all'], serverIndex: -1, incomingIndex: i}); }
    else if (JSON.stringify(prev.q) !== JSON.stringify(q)) { changed.push(k); questionDiffs.push({id: k, status: 'modified', fields: qDiffFields(prev.q, q), serverIndex: prev.i, incomingIndex: i}); }
  }
  for (const [k, {i}] of sMap) if (!iMap.has(k)) { changed.push(k); questionDiffs.push({id: k, status: 'removed', fields: ['all'], serverIndex: i, incomingIndex: -1}); }
  const printChanged = JSON.stringify(serverItem?.payload?.print || {}) !== JSON.stringify(incomingPayload?.print || {});
  return {
    currentVersion: Number(serverRow.version),
    serverTitle: serverRow.title,
    serverUpdatedAt: serverRow.updated_at,
    serverPayload: serverItem?.payload || null,
    diff: {
      titleChanged: incomingTitle !== serverRow.title,
      printChanged,
      questionCountServer: sq.length,
      questionCountIncoming: iq.length,
      totalChangedCount: changed.length,
      truncated: false,
      changedQuestionIds: changed,
      questionDiffs,
    },
  };
}

function payloadBytes(payload) {
  const json=JSON.stringify(payload);
  if (PAYLOAD_ENCODER.encode(json).length > MAX_PAYLOAD_BYTES) throw new WisaaError(413,'payload_too_large','محتوى المورد يتجاوز200كيلوبايت؛ قسّمه إلى موارد أصغر. لم يُقتطع أي سؤال.');
  return json;
}

function preparedPayload(body, now, previous = null) {
  const {clean, strippedKeys}=sanitizeLibraryPayload(buildPayloadFromBody(body),{stripInternalFlags:true});
  // Review decisions and rights verification are server-owned, never inherited
  // from arbitrary authoring JSON or from a different content revision.
  delete clean.review; delete clean.sourceReview; delete clean.permissionVerified; delete clean._history;
  delete clean._mediaSlots; delete clean._mediaMapHash;
  const provenance=body.provenance ?? clean.provenance ?? previous?.provenance;
  if(provenance) clean.provenance=normalizeLibraryProvenance(provenance,now);
  if(previous && (publicationPermission(previous,now).code==='source_view_only' || !checkIndividualRight(previous,'edit',now).ok))
    throw new WisaaError(403,'source_view_only','هذا المصدر للعرض فقط. لا يمكن تعديله أو تغيير إذنه من المحرر.');
  const rawExamType=String(body.examType ?? clean.examType ?? previous?.examType ?? 'other');
  const examType=({periodic:'midterm',professional_license:'license'})[rawExamType] || rawExamType;
  if(!LIBRARY_EXAM_TYPES.includes(examType)) throw new WisaaError(422,'invalid_exam_type','اختر نوع اختبار معروفًا للمورد.');
  clean.examType=examType;
  if(clean.resourceType==='summary'){
    if(typeof clean.summaryText!=='string'||!clean.summaryText.trim()||clean.summaryText.length>12000)
      throw new WisaaError(422,'summary_body_required','أدخل محتوى الملخص بما لا يتجاوز ١٢ ألف حرف.');
    if(!clean.provenance?.sourceName || !clean.provenance?.edition)
      throw new WisaaError(422,'summary_source_required','اذكر مصدر الملخص والطبعة والصفحات أو تاريخ إعداد المحتوى الأصلي.');
    if(clean.children?.length || clean.items?.length) throw new WisaaError(422,'summary_children','استخدم التجميعة لجمع عدة موارد.');
  }
  return {clean,strippedKeys};
}

export function collectLibraryQuestions(payload,{forOutput=false}={}) {
  const questions=[]; let nodes=0;
  const checkRubrics=q=>{
    if (!q || typeof q!=='object') return;
    const rubric=inspectQuestionRubric(q);
    if (rubric.error) throw new WisaaError(422,rubric.error,'أكمل معايير سلم التصحيح ودرجاتها وطابق مجموعها مع درجة السؤال قبل التصدير.');
    if (rubric.rows) {
      q.rubric=rubric.rows;
      q.points=rubric.total;
    }
    if(Array.isArray(q.subQuestions))q.subQuestions.forEach(checkRubrics);
  };
  const walk=(v,depth=0)=>{
    if(++nodes>50000 || depth>MAX_RECURSION_DEPTH) throw new WisaaError(413,'library_structure_too_large','المورد متشعب أكثر من الحد المسموح.');
    if(!v || typeof v!=='object')return;
    if(Array.isArray(v)){v.forEach(x=>walk(x,depth+1));return;}
    if(typeof(v.stem ?? v.q)==='string'){
      const type=v.type || 'mcq';
      if(!QUESTION_TYPES.has(type))throw new WisaaError(422,'unsupported_library_question_type','نوع سؤال غير مدعوم داخل المورد؛ لم يُستبعد من التصدير بصمت.',{type});
      const q=copyQuestionRecord({...v,type,stem:v.stem ?? v.q});
      if(forOutput)checkRubrics(q);
      questions.push(q); return;
    }
    for(const key of ['questions','items','children','sections','resources','payload','forms'])if(v[key])walk(v[key],depth+1);
  };
  walk(payload);
  if(questions.length>1000)throw new WisaaError(413,'library_question_limit','المورد يتجاوز1000سؤال؛ قسّمه إلى حزم أصغر.');
  return questions;
}

// Revalidate complete authoring records before any student/key projection. This
// grants no new access to a colleague's private reference when an item is copied.
export async function revalidateLibrarySources(db,actor,payload,now=Date.now(),{strict=false}={}) {
  const bindings=[],issues=[];let nodes=0;
  const walk=async(value,depth=0)=>{
    if(++nodes>50000||depth>MAX_RECURSION_DEPTH)throw new WisaaError(413,'library_structure_too_large','المورد متشعب أكثر من الحد المسموح.');
    if(!value||typeof value!=='object')return value;
    if(Array.isArray(value)){const out=[];for(const v of value)out.push(await walk(v,depth+1));return out;}
    if(strict && (value.practiceOnly===true || (typeof(value.stem??value.q)==='string' && isPracticeScope(value))))
      throw new WisaaError(422,'practice_only','هذا المحتوى مخصص للتدريب فقط. راجع النطاق قبل الإصدار.');
    if(typeof(value.stem??value.q)==='string'&&(value.sourceEvidence||value.sourceReference?.registrySelection)){
      const q=copyQuestionRecord({...value,type:value.type||'mcq',stem:value.stem??value.q});let result;
      try{result=await revalidateQuestionSourceEvidence(db,actor,q,now);}catch(error){
        if(!(error instanceof WisaaError)||error.status>=500)throw error;
        result={question:await annotateQuestionSourceEvidence(q,null,{checkBinding:true}),sourceValid:false};result.question.sourceEvidence.reason=error.code;
      }
      if(!result.sourceValid)issues.push({id:String(q.id||''),reason:result.question.sourceEvidence.reason||'source_evidence_unverified'});
      const collect=q=>{const e=q.sourceEvidence;if(e)bindings.push([e.questionHash,e.sourceId,e.version,e.snapshotHash,e.segmentSha256,e.quoteSha256]);if(Array.isArray(q.subQuestions))q.subQuestions.forEach(collect);};collect(result.question);
      return {...value,...result.question};
    }
    const out={...value};for(const key of ['questions','items','children','sections','resources','payload','forms','subQuestions'])if(value[key])out[key]=await walk(value[key],depth+1);return out;
  };
  const clean=await walk(payload);
  if(strict&&issues.length)throw new WisaaError(422,'library_source_evidence_invalid','تعذر إثبات مصدر أحد الأسئلة من الإصدار المأذون الحالي. أصلح الإحالة قبل الاعتماد أو التصدير.',{issues});
  return {payload:clean,count:bindings.length,valid:!issues.length,issues,evidenceHash:await sha256Hex(JSON.stringify(bindings.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))))};
}

function confirmLibrarySourceReview(result,payload,actor,version,review,now){
  if(!result.count)return;
  const previous=payload?.sourceReview;
  if(previous?.evidenceHash===result.evidenceHash&&Number(previous.version)===Number(version)&&previous.reviewerId&&previous.reviewedAt&&previous.contentReviewed===true&&previous.answerKeysChecked===true)return;
  if(review?.contentReviewed!==true||review?.answerKeysChecked!==true||Number(review.version)!==Number(version))throw new WisaaError(422,'source_content_review_required','راجع الأسئلة ومفاتيحها وأقر بالمراجعة للإصدار الحالي؛ وجود الاقتباس لا يثبت صحة الإجابة.');
  result.payload.sourceReview={kind:'teacher_self_review',reviewerId:actor.teacherId,reviewedAt:now,version:Number(version),contentReviewed:true,answerKeysChecked:true,evidenceHash:result.evidenceHash};
}

export function libraryAuthoringPayload(item,now=Date.now()) {
  const policy=publicationPermission(item.payload,now);
  if(policy.code==='source_view_only'||policy.code==='source_permission_inactive'||policy.childRestricted)return null;
  const seen=new Set();
  const questions=collectLibraryQuestions(item.payload).map((q,index)=>{
    const out=copyQuestionRecord(q),originalId=String(out.id || '');
    if(!originalId || seen.has(originalId))out.id=String(item.id).slice(-14)+'_'+(index+1)+'_'+originalId.slice(0,30);
    seen.add(out.id);
    if(!out.sourceRef)out.sourceRef='library:'+item.id+':v'+item.version+':'+(index+1);
    return out;
  });
  const sources=[];
  const walkSources=(value,depth=0)=>{if(!value||typeof value!=='object'||depth>MAX_RECURSION_DEPTH)return;if(Array.isArray(value)){value.forEach(v=>walkSources(v,depth+1));return;}if(value.provenance)sources.push({sourceItemId:value.sourceItemId || '',sourceVersion:value.sourceVersion || null,provenance:value.provenance});if(typeof(value.stem ?? value.q)==='string')return;for(const k of ['items','children','sections','resources','payload'])if(value[k])walkSources(value[k],depth+1);};
  walkSources(item.payload);
  return {questions,print:item.payload?.print || {},examType:item.payload?.examType || 'other',sources,
    contentVersionId:item.id+':v'+item.version,title:item.title,subject:item.subject,grade:item.grade,
    source:{itemId:item.id,version:item.version,provenance:item.payload?.provenance || null}};
}

function canEdit(row,actor){return row && row.scope_id===actor.scopeId && row.owner_id===actor.teacherId;}
function revisionSnapshot(row){return {id:row.id,title:row.title,kind:row.kind,subject:row.subject,grade:row.grade,version:Number(row.version),rightsNote:row.rights_note,payload:sanitizeLibraryPayload(parseJsonSafe(row.payload_json,{}),{stripInternalFlags:true}).clean};}
function snapshotStatement(db,row,reason,now){return db.prepare('INSERT OR IGNORE INTO wisaa_library_versions (item_id,version,scope_id,owner_id,snapshot_json,change_reason,created_at) VALUES (?,?,?,?,?,?,?)').bind(row.id,Number(row.version),row.scope_id,row.owner_id,JSON.stringify(revisionSnapshot(row)),clip(reason,500),now);}
async function runBatch(db,stmts){if(typeof db.batch==='function')return db.batch(stmts);const out=[];for(const s of stmts)out.push(await s.run());return out;}

export async function getLibraryItem(db,actor,id){
  requireActor(actor);
  const row=await db.prepare('SELECT * FROM wisaa_library_items WHERE id=?').bind(String(id || '')).first();
  if(!row || !isVisibleToActor(row,actor))throw new WisaaError(404,'library_item_not_found','المورد غير متاح في نطاقك.');
  return hydrateLibraryMedia(db,row,rowToLibraryItem(row));
}

function checkDraftActor(actor,body){
  if ((body.expectedOwnerId!==undefined&&actor.teacherId!==body.expectedOwnerId)||
      (body.expectedScopeId!==undefined&&actor.scopeId!==body.expectedScopeId))
    throw new WisaaError(409,'library_scope_changed','تغيّر الحساب أو المدرسة. أعد فتح مكتبتك، بقيت المسودة دون استبدال.');
}
export async function updateLibraryItem(db,actor,id,body={},now=Date.now()){
  requireActor(actor);const ts=normTimestamp(now);
  const row=await db.prepare('SELECT * FROM wisaa_library_items WHERE id=?').bind(String(id || '')).first();
  if(!canEdit(row,actor))throw new WisaaError(404,'library_item_not_found','المورد غير موجود أو لا تملك تعديل أصله. أنشئ نسخة مستقلة.');
  checkDraftActor(actor,body);
  if(body.draftId!==undefined && (row.visibility!=='private'||row.owner_id!==actor.teacherId||row.scope_id!==actor.scopeId))
    throw new WisaaError(409,'library_draft_not_private','توقف الحفظ التلقائي بسبب تغيّر صلاحية المورد.');
  const expected=Number(body.expectedVersion),reason=clip(body.changeReason,500);
  const title=clip(body.title ?? row.title,200);
  if(!Number.isInteger(expected) || expected!==Number(row.version)){
    const srv=await hydrateLibraryMedia(db,row,rowToLibraryItem(row)).catch(()=>rowToLibraryItem(row));
    throw new WisaaError(409,'library_version_conflict','تغير المورد منذ فتحه؛ حمّل أحدث إصدار قبل الحفظ.',libraryConflictDiff(row,srv,title,body.payload));
  }
  if(reason.length<3)throw new WisaaError(422,'change_reason_required','اكتب سبب التعديل لحفظ إصدار يمكن مراجعته.');
  if(title.length<2)throw new WisaaError(422,'title_required','عنوان المورد مطلوب.');
  const prevHydrated=await hydrateLibraryMedia(db,row,rowToLibraryItem(row));
  const previousPayload=prevHydrated.payload;
  const prepared=preparedPayload({...body,payload:body.payload ?? previousPayload},ts,previousPayload),strippedKeys=prepared.strippedKeys;
  const {payload:clean}=await revalidateLibrarySources(db,actor,prepared.clean,ts);
  const {json:payloadJson,assets}=await packLibraryMedia(clean);
  if(assets.size)await ensureLibraryMediaTable(db);
  const next={...row,title,subject:body.subject===undefined?row.subject:clip(body.subject,100),grade:body.grade===undefined?row.grade:clip(body.grade,100),rights_note:clip(body.rightsNote ?? row.rights_note,300),payload_json:payloadJson,version:expected+1,updated_at:ts};
  const status=row.visibility==='community'?'pending_review':'draft';
  const result=await runBatch(db, [
    snapshotStatement(db,row,'النسخة السابقة قبل: '+reason,ts),
    db.prepare('UPDATE wisaa_library_items SET title=?,subject=?,grade=?,rights_note=?,payload_json=?,version=?,review_status=?,updated_at=? WHERE id=? AND scope_id=? AND owner_id=? AND version=? AND visibility=?').bind(next.title,next.subject,next.grade,next.rights_note,next.payload_json,next.version,status,ts,row.id,actor.scopeId,actor.teacherId,expected,row.visibility),
    db.prepare('INSERT OR IGNORE INTO wisaa_library_versions (item_id,version,scope_id,owner_id,snapshot_json,change_reason,created_at) SELECT ?,?,?,?,?,?,? WHERE changes()=1').bind(next.id,next.version,next.scope_id,next.owner_id,JSON.stringify(revisionSnapshot(next)),reason,ts),
    ...(assets.size?libraryMediaStatements(db,row.id,actor.scopeId,actor.teacherId,assets):[]),
  ]);
  if(Number(result[1]?.meta?.changes)!==1){
    const latest=await db.prepare('SELECT * FROM wisaa_library_items WHERE id=?').bind(row.id).first();
    const srv=latest?await hydrateLibraryMedia(db,latest,rowToLibraryItem(latest)).catch(()=>rowToLibraryItem(latest)):null;
    throw new WisaaError(409,'library_version_conflict','سبق حفظ إصدار أحدث؛ لم نستبدل التعديل الآخر.',latest?libraryConflictDiff(latest,srv,title,clean):{});
  }
  // Revoke any server-side review delegations or prior approval stamps bound to the superseded revision (O03).
  let revokedApprovalsCount=0;
  const linkedAsmId=clip(body.linkedAssessmentId || previousPayload?.linkedAssessmentId || clean?.linkedAssessmentId || '', 120);
  try{
    const r1=await db.prepare('UPDATE wisaa_review_delegations SET revoked_at=?,updated_at=? WHERE (assessment_id=? OR (?!=\'\' AND assessment_id=?)) AND scope_id=? AND revoked_at IS NULL').bind(ts,ts,row.id,linkedAsmId,linkedAsmId,actor.scopeId).run();
    revokedApprovalsCount+=Number(r1?.meta?.changes||0);
  }catch{}
  try{
    const r2=await db.prepare("UPDATE wisaa_saved_assessments SET status='draft',updated_at=? WHERE (id=? OR (?!='' AND id=?)) AND scope_id=? AND status='assigned'").bind(ts,row.id,linkedAsmId,linkedAsmId,actor.scopeId).run();
    revokedApprovalsCount+=Number(r2?.meta?.changes||0);
  }catch{}
  const approvalRevoked=revokedApprovalsCount>0 || row.review_status==='published' || row.review_status==='approved';
  return {...(await hydrateLibraryMedia(db,next,rowToLibraryItem({...next,review_status:status}))),strippedKeys,approvalRevoked,revokedApprovalsCount};
}

export async function listLibraryVersions(db,actor,id){
  requireActor(actor);const row=await db.prepare('SELECT * FROM wisaa_library_items WHERE id=?').bind(String(id || '')).first();
  if(!canEdit(row,actor))throw new WisaaError(404,'library_item_not_found','سجل الإصدارات خاص بمالك المورد.');
  const {results=[]}=await db.prepare('SELECT version,change_reason,created_at FROM wisaa_library_versions WHERE item_id=? ORDER BY version DESC').bind(row.id).all();
  return {itemId:row.id,currentVersion:Number(row.version),versions:results.map(v=>({version:Number(v.version),changeReason:v.change_reason,createdAt:v.created_at}))};
}

export async function restoreLibraryVersion(db,actor,id,body={},now=Date.now()){
  const history=await listLibraryVersions(db,actor,id),version=Number(body.version);
  if(!history.versions.some(v=>v.version===version))throw new WisaaError(404,'library_version_not_found','الإصدار المطلوب غير موجود.');
  const old=await db.prepare('SELECT snapshot_json FROM wisaa_library_versions WHERE item_id=? AND version=?').bind(id,version).first();
  const snapshot=parseJsonSafe(old.snapshot_json,{});
  if(snapshot?.payload?._mediaSlots)await hydrateLibraryMedia(db,{id,scope_id:actor.scopeId,owner_id:actor.teacherId},{payload:snapshot.payload});
  return updateLibraryItem(db,actor,id,{...snapshot,expectedVersion:body.expectedVersion,changeReason:clip(body.changeReason,500)||'استعادة محتوى الإصدار '+version},now);
}

async function tokenHash(token){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',PAYLOAD_ENCODER.encode(token)))].map(b=>b.toString(16).padStart(2,'0')).join('');}
function newShareToken(){const bytes=new Uint8Array(32);crypto.getRandomValues(bytes);return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}

export async function createLibraryShare(db,actor,id,body={},now=Date.now()){
  requireActor(actor);const ts=normTimestamp(now),row=await db.prepare('SELECT * FROM wisaa_library_items WHERE id=?').bind(String(id || '')).first();
  if(!canEdit(row,actor))throw new WisaaError(404,'library_item_not_found','رابط النسخة يصدره مالك المورد فقط.');
  const rawPayload=parseJsonSafe(row.payload_json,{});
  const distRight=checkIndividualRight(rawPayload,'distribute',ts);
  if(!distRight.ok)throw new WisaaError(403,distRight.code,'إذن التوزيع غير متاح؛ لا يمكن إنشاء رابط مشاركة.');
  const permission=publicationPermission(rawPayload,ts);
  if(permission.code==='source_view_only')throw new WisaaError(403,permission.code,'هذا الإذن للعرض فقط ولا يسمح بإنشاء رابط مشاركة.');
  if(!permission.ok)throw new WisaaError(422,permission.code,'أكمل مصدر المورد وإقرار حق مشاركة المحتوى قبل إنشاء رابط للزميل.');
  const days=Number(body.expiresInDays ?? 30);
  if(!Number.isInteger(days)||days<1||days>90)throw new WisaaError(422,'invalid_share_expiry','اختر مدة بين يوم و90يومًا.');
  if(row.review_status==='flagged')throw new WisaaError(409,'resource_under_review','المورد موقوف للمراجعة؛ لا يُنشأ رابط جديد له.');
  const recipient=body.recipientId;
  if (recipient!==undefined && (typeof recipient!=='string'||!/^[a-zA-Z0-9_:.-]{1,120}$/.test(recipient)))
    throw new WisaaError(422,'invalid_recipient','تحقق من معرّف المعلم المستلم.');
  const token=newShareToken(),expiresAt=ts+days*86400000;
  // Bind the opaque grant to one account without a schema change or exposing the recipient in its URL.
  const shareId=recipient?'target_'+await sha256Hex(JSON.stringify([token,recipient])):newId('lshare');
  await runBatch(db, [snapshotStatement(db,row,'إصدار مشترك للزميل',ts),db.prepare('INSERT INTO wisaa_library_shares (id,item_id,item_version,scope_id,owner_id,token_hash,expires_at,revoked_at,created_at) VALUES (?,?,?,?,?,?,?,NULL,?)').bind(shareId,row.id,Number(row.version),actor.scopeId,actor.teacherId,await tokenHash(token),expiresAt,ts)]);
  return {id:shareId,itemId:row.id,itemVersion:Number(row.version),path:'/wisaa/create?libraryShare='+encodeURIComponent(token),expiresAt,revocable:true,audience:recipient?'recipient_view':'teacher_copy',targeted:Boolean(recipient)};
}

async function resolveLibraryShare(db,token,now){
  if(!/^[A-Za-z0-9_-]{43}$/.test(String(token || '')))throw new WisaaError(404,'share_not_found','رابط النسخة غير صالح.');
  const share=await db.prepare('SELECT * FROM wisaa_library_shares WHERE token_hash=?').bind(await tokenHash(token)).first();
  if(!share)throw new WisaaError(404,'share_not_found','رابط النسخة غير موجود.');
  if(share.revoked_at||Number(share.expires_at)<=now)throw new WisaaError(410,'share_inactive','انتهت صلاحية رابط النسخة أو ألغاه مالكه.');
  const row=await db.prepare('SELECT * FROM wisaa_library_items WHERE id=?').bind(share.item_id).first();
  if(!row||row.review_status==='flagged')throw new WisaaError(410,'share_inactive','المورد موقوف للمراجعة أو لم يعد متاحًا.');
  const stored=await db.prepare('SELECT snapshot_json FROM wisaa_library_versions WHERE item_id=? AND version=?').bind(share.item_id,Number(share.item_version)).first();
  if(!stored)throw new WisaaError(410,'share_snapshot_missing','لقطة المحتوى الأصلية لم تعد متاحة.');
  const snapshot=parseJsonSafe(stored.snapshot_json,{});
  // A pinned content version must not pin an obsolete permission grant. Check
  // both that version and the current resource tree, including every child.
  // This stops new copies after a nested source is withdrawn or its permission
  // expires/changes; already-created private copies remain independent.
  const currentPayload=parseJsonSafe(row.payload_json,{});
  if(!publicationPermission(snapshot.payload,now).ok || !publicationPermission(currentPayload,now).ok)throw new WisaaError(410,'share_permission_inactive','إذن مشاركة المصدر لم يعد ساريًا.');
  return {share,row,snapshot};
}

export async function inspectLibraryShare(db,token,now=Date.now()){
  const {share,snapshot}=await resolveLibraryShare(db,token,normTimestamp(now));
  // Public link metadata never carries questions, answer keys, school identity,
  // teacher identifiers or grading data.
  if(share.id?.startsWith('target_'))return {title:'مادة مقيّدة لمعلم محدد',readOnly:true,targeted:true,requiresTeacherLogin:true,expiresAt:Number(share.expires_at)};
  return {title:snapshot.title,kind:snapshot.kind,itemVersion:Number(share.item_version),questionCount:collectLibraryQuestions(snapshot.payload).length,expiresAt:Number(share.expires_at),requiresTeacherLogin:true};
}

export async function copySharedLibraryItem(db,actor,token,now=Date.now()){
  requireActor(actor);const ts=normTimestamp(now),{share,snapshot}=await resolveLibraryShare(db,token,ts);
  if (share.id?.startsWith('target_')) {
    if (share.id!=='target_'+await sha256Hex(JSON.stringify([token,actor.teacherId])) ||
        (!share.scope_id.startsWith('personal:') && share.scope_id!==actor.scopeId) ||
        !['teacher','director','owner'].includes(actor.role))
      throw new WisaaError(403,'different_recipient','هذه المادة مخصّصة لمعلم محدد في مساحة المشاركة.');
    // A targeted grant is a read, never a second editable item. Only the
    // displayed text crosses the boundary, including inside option objects.
    const {payload}=await revalidateLibrarySources(db,actor,snapshot.payload,ts,{strict:true});
    const text=x=>typeof x==='string'?x:typeof x?.text==='string'?x.text:'';
    const question=q=>({
      stem:text(q.stem ?? q.q),
      ...(q.passage?{passage:text(q.passage)||text(q.passage.body)}:{}),
      ...(Array.isArray(q.options)?{options:q.options.map(text)}:{}),
      ...(Array.isArray(q.subQuestions)?{subQuestions:q.subQuestions.map(question)}:{}),
    });
    const questions=collectLibraryQuestions(payload).map(question);
    const summary=payload.resourceType==='summary'?summaryForStudent(payload):'';
    if(!questions.length&&!summary)throw new WisaaError(422,'no_visible_material','لا يتوفر محتوى نصي للعرض.');
    return {readOnly:true,title:snapshot.title,version:Number(share.item_version),payload:{questions,...(summary?{summary}:{})}};
  }
  const copy=await createLibraryItem(db,actor,{kind:snapshot.kind,title:snapshot.title,subject:snapshot.subject,grade:snapshot.grade,rightsNote:snapshot.rightsNote,payload:snapshot.payload},ts);
  await db.prepare('UPDATE wisaa_library_items SET source_item_id=?,source_version=? WHERE id=? AND scope_id=? AND owner_id=?').bind(share.item_id,Number(share.item_version),copy.id,actor.scopeId,actor.teacherId).run();
  return {...copy,sourceItemId:share.item_id,sourceVersion:Number(share.item_version)};
}

export async function listLibraryShares(db,actor,id){
  const item=await getLibraryItem(db,actor,id);if(item.ownerId!==actor.teacherId||item.scopeId!==actor.scopeId)throw new WisaaError(403,'not_item_owner','روابط النسخ خاصة بمالك المورد.');
  const {results=[]}=await db.prepare('SELECT id,item_version,expires_at,revoked_at,created_at FROM wisaa_library_shares WHERE item_id=? AND scope_id=? AND owner_id=? ORDER BY created_at DESC').bind(id,actor.scopeId,actor.teacherId).all();
  return {shares:results.map(s=>({id:s.id,itemVersion:Number(s.item_version),expiresAt:s.expires_at,revokedAt:s.revoked_at,createdAt:s.created_at}))};
}

export async function revokeLibraryShare(db,actor,id,now=Date.now()){
  requireActor(actor);const ts=normTimestamp(now),result=await db.prepare('UPDATE wisaa_library_shares SET revoked_at=? WHERE id=? AND scope_id=? AND owner_id=?').bind(ts,String(id||''),actor.scopeId,actor.teacherId).run();
  if(!result.meta?.changes)throw new WisaaError(404,'share_not_found','رابط النسخة غير موجود في نطاقك.');
  return {id,revokedAt:ts};
}

export function summaryForStudent(payload){
  if(payload?.resourceType!=='summary')return '';
  const p=payload.provenance;
  if(typeof payload.summaryText!=='string'||!payload.summaryText.trim()||payload.summaryText.length>12000||!p?.sourceName||!p?.edition)
    throw new WisaaError(422,'summary_incomplete','راجع الملخص ومصدره وطبعة المحتوى.');
  return payload.summaryText.trim()+'\n'+[p.sourceName,p.edition,p.sourcePage].filter(Boolean).join(' · ');
}

export async function exportLibraryDocx(db,actor,id,{mode='student',resolvePrintAssets,review}={}){
  const item=await getLibraryItem(db,actor,id),now=Date.now(),checked=await revalidateLibrarySources(db,actor,item.payload,now,{strict:true});
  const distRight=checkIndividualRight(item.payload,'distribute',now);
  if(!distRight.ok)throw new WisaaError(403,distRight.code==='source_view_only'?'export_permission_required':distRight.code,'لا يجيز هذا الإذن تصدير المحتوى.');
  const exportPolicy=publicationPermission(item.payload,now);
  if ((item.payload.provenance || exportPolicy.childRestricted) && !exportPolicy.ok)throw new WisaaError(403,'export_permission_required','لا يجيز هذا الإذن تصدير المحتوى.');
  const questions=collectLibraryQuestions(checked.payload,{forOutput:true});
  confirmLibrarySourceReview(checked,item.payload,actor,item.version,review,now);
  if(checked.count&&checked.payload.sourceReview!==item.payload.sourceReview&&item.ownerId===actor.teacherId&&item.scopeId===actor.scopeId){
    const {json:packedJson}=await packLibraryMedia(checked.payload);
    const saved=await db.prepare('UPDATE wisaa_library_items SET payload_json=? WHERE id=? AND scope_id=? AND owner_id=? AND version=?').bind(packedJson,item.id,actor.scopeId,actor.teacherId,item.version).run();
    if(Number(saved.meta?.changes)!==1)throw new WisaaError(409,'library_version_conflict','تغير المورد أثناء المراجعة؛ افتح الإصدار الحالي.');
  }
  item.payload=checked.payload;
  if(item.payload.resourceType==='summary'){
    if(!publicationPermission(item.payload,now).ok)throw new WisaaError(422,'summary_rights','أكمل إقرار الحقوق قبل تصدير الملخص.');
    const printAssets=typeof resolvePrintAssets==='function'?await resolvePrintAssets(normalizeSaudiPrintOpts(item.payload.print||{})):{};
    const bytes=buildCollectionBundleDocx({title:item.title,mode,resourceOnly:true,resources:[{title:item.title,sourceVersion:item.version,summary:summaryForStudent(item.payload),questions,printAssets,subject:item.subject,grade:item.grade}]});
    return {bytes,item,questionCount:questions.length};
  }
  if(!questions.length)throw new WisaaError(422,'library_has_no_questions','المورد لا يتضمن أسئلة قابلة للتصدير. أضف محتواه أولًا.');
  const opts=normalizeSaudiPrintOpts({...item.payload.print,headerLayout:item.payload.print?.headerLayout||'collection'});
  const printAssets=typeof resolvePrintAssets==='function'?await resolvePrintAssets(opts):{};
  const bytes=(mode==='key'?buildExamKeyDocx:buildExamSheetDocx)({...printAssets,title:item.title,modelId:item.id+':v'+item.version,forms:[{label:'أ',questions}],opts,metaLine:[item.subject,item.grade].filter(Boolean).join(' · ')});
  return {bytes,item,questionCount:questions.length};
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

  const prepared = preparedPayload(body, ts),strippedKeys=prepared.strippedKeys;
  const {payload:clean}=await revalidateLibrarySources(db,actor,prepared.clean,ts);
  const {json:payloadJson,assets}=await packLibraryMedia(clean);

  checkDraftActor(actor,body);
  const draft = body.draftId;
  if (draft !== undefined && (typeof draft !== 'string' || !/^exam_[a-f0-9]{32}$/.test(draft) || visibility !== 'private' || kind !== 'form'))
    throw new WisaaError(422,'invalid_draft','تعرّف المسودة الخاصة غير صالح.');
  const id = draft ? 'lib_' + (await sha256Hex(JSON.stringify([actor.scopeId, actor.teacherId, draft]))).slice(0,40) : newId('lib');
  const replay = async () => {
    const item = await db.prepare('SELECT * FROM wisaa_library_items WHERE id=? AND scope_id=? AND owner_id=?').bind(id, actor.scopeId, actor.teacherId).first();
    if (!item) return null;
    if (Number(item.version)!==1 || item.visibility!==visibility || item.title!==title || item.subject!==subject || item.grade!==grade || item.kind!==kind || item.rights_note!==rightsNote || item.payload_json!==payloadJson) {
      const srv = await hydrateLibraryMedia(db, item, rowToLibraryItem(item)).catch(() => rowToLibraryItem(item));
      throw new WisaaError(409,'library_version_conflict','توجد نسخة مختلفة في مكتبتك. افتحها قبل الحفظ أو احفظ نسخة مستقلة.',libraryConflictDiff(item, srv, title, clean));
    }
    return {...(await hydrateLibraryMedia(db, item, rowToLibraryItem(item))),strippedKeys,replayed:true};
  };
  if (draft) {const hit=await replay(); if(hit)return hit;}
  if (assets.size) await ensureLibraryMediaTable(db);
  const insert = db.prepare(
    `INSERT INTO wisaa_library_items
      (id, scope_id, owner_id, kind, visibility, review_status, title, subject, grade,
       source_item_id, source_version, version, rights_note, payload_json, flags_count, created_at, updated_at)
     VALUES (?,?,?,?,?,'draft',?,?,?,NULL,NULL,1,?,?,0,?,?)`
  ).bind(
    id, actor.scopeId, actor.teacherId, kind, visibility,
    title, subject, grade, rightsNote, payloadJson, ts, ts,
  );
  const initialRow={id,scope_id:actor.scopeId,owner_id:actor.teacherId,kind,title,subject,grade,version:1,rights_note:rightsNote,payload_json:payloadJson};
  try {await runBatch(db, [insert,snapshotStatement(db,initialRow,'إنشاء المورد',ts),...(assets.size?libraryMediaStatements(db,id,actor.scopeId,actor.teacherId,assets):[])]);}
  catch(error){if(draft){const hit=await replay();if(hit)return hit;}throw error;}

  const saved = await db.prepare('SELECT * FROM wisaa_library_items WHERE id=?').bind(id).first();
  return {
    ...(await hydrateLibraryMedia(db, saved, rowToLibraryItem(saved))),
    strippedKeys,
  };
}

/**
 * Lists items owned by `actor.scopeId` (respecting private ownership) OR
 * (`visibility='community'` AND `review_status='published'`).
 * Searches inside title, subject, grade, and collection child titles (`payload_json`).
 */
export async function listLibraryItems(db, actor, options = {}) {
  return (await listLibraryItemsPage(db, actor, options)).items;
}

export async function listLibraryItemsPage(db, actor, {visibility, kind, q, reviewStatus, limit = 100, cursor = '', mine = ''} = {}) {
  requireActor(actor);
  const visibilityCond = actor.admin
    ? `((scope_id=? AND (visibility<>'private' OR owner_id=?)) OR (visibility='community' AND review_status IN ('published','pending_review','flagged')))`
    : `((scope_id=? AND (visibility<>'private' OR owner_id=?)) OR (visibility='community' AND review_status='published'))`;
  const where = [visibilityCond];
  const values = [actor.scopeId, actor.teacherId];
  if (mine === '1') {
    where.push('owner_id=?');
    values.push(actor.teacherId);
  }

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

  const query = String(q ?? '').trim();
  if (query.length > MAX_TEACHER_SEARCH_LENGTH) {
    throw new WisaaError(400,'library_query_too_long','اختصر البحث إلى ٢٠٠ حرف مع إبقاء الصف والمادة والطبعة.');
  }
  const preparedSearch = prepareLibrarySearch(query);
  const pageSize = Math.max(1, Math.min(100, Math.trunc(Number(limit) || 100)));
  let after = null;
  if (cursor) {
    try {
      after = JSON.parse(decodeURIComponent(atob(String(cursor))));
      if (!Number.isFinite(after.at) || typeof after.id !== 'string' || !after.id || after.id.length > 120) throw new Error();
    } catch { throw new WisaaError(400, 'invalid_library_cursor', 'مؤشر صفحة المكتبة غير صالح.'); }
  }
  const items = [];
  // Search all authorized rows in bounded batches, not just the newest 300.
  // Matching remains on actual text values to retain Arabic normalization and
  // avoid matches on JSON field names. Stable keyset pagination exposes the rest.
  while (items.length <= pageSize) {
    const pageWhere = [...where];
    const pageValues = [...values];
    if (after) {
      pageWhere.push('(updated_at < ? OR (updated_at = ? AND id < ?))');
      pageValues.push(after.at, after.at, after.id);
    }
    const {results = []} = await db.prepare(`SELECT * FROM wisaa_library_items WHERE ${pageWhere.join(' AND ')} ORDER BY updated_at DESC, id DESC LIMIT 200`).bind(...pageValues).all();
    if (!results.length) break;
    for (const row of results) {
      if (!isVisibleToActor(row, actor)) continue;
      const item = await hydrateLibraryMedia(db, row, rowToLibraryItem(row, {includeInternalFlags: Boolean(actor.admin)}));
      if (!query || itemMatchesQuery(item, query, preparedSearch)) items.push(item);
      if (items.length > pageSize) break;
    }
    const last = results[results.length - 1];
    after = {at: Number(last.updated_at), id: last.id};
    if (results.length < 200) break;
  }
  const hasMore = items.length > pageSize;
  const page = items.slice(0, pageSize);
  const last = page[page.length - 1];
  const nextCursor = hasMore && last ? btoa(encodeURIComponent(JSON.stringify({at: Number(last.updatedAt), id: last.id}))) : null;
  return {items: page, nextCursor, hasMore};
}

/**
 * Publishes a library item from `private` -> `school` (requires `actor.schoolId`)
 * or `community` (admin can set `review_status='published'`; non-admin marks `pending_review`).
 * Rejects any item containing forbidden student/submission data.
 */
export async function publishLibraryItem(db, actor, id, {visibility, reviewStatus, review} = {}, now = Date.now()) {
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
  const distRight = checkIndividualRight(payload, 'distribute', ts);
  if (!distRight.ok) throw new WisaaError(403, distRight.code, 'إذن التوزيع غير متاح؛ لا يمكن نشر هذا المورد.');
  const permission = publicationPermission(payload, ts);
  if(permission.code==='source_view_only')throw new WisaaError(403,permission.code,'إذن العرض فقط لا يتيح النشر.');
  if (!permission.ok) throw new WisaaError(422, permission.code, 'أكمل سجل المصدر وصاحب الحق وإقرار الاستخدام قبل نشر المورد.', permission);
  if (['form','collection'].includes(row.kind) && !collectLibraryQuestions(payload,{forOutput:true}).length) throw new WisaaError(422,'library_has_no_questions','أضف أسئلة أو موارد فعلية قبل نشر النموذج أو التجميعة.');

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
  const sourceCheck=await revalidateLibrarySources(db,actor,payload,ts,{strict:true});
  if(nextReviewStatus==='published')confirmLibrarySourceReview(sourceCheck,payload,actor,row.version,review,ts);
  const {clean: cleanPublished} = sanitizeLibraryPayload(sourceCheck.payload, {stripInternalFlags: true});
  if (targetVisibility === 'community' && nextReviewStatus === 'published') {
    if (review?.contentReviewed !== true || review?.answerKeysChecked !== true || Number(review?.version) !== Number(row.version)) throw new WisaaError(422,'content_review_required','اعتماد المجتمع يتطلب مراجعة المحتوى والمفاتيح للإصدار الحالي وإقرار المراجع.');
    cleanPublished.review={reviewerId:actor.teacherId,reviewedAt:ts,version:Number(row.version),contentReviewed:true,answerKeysChecked:true,notes:clip(review.notes,1000)};
  }
  const resetFlags = Boolean(actor.admin) && nextReviewStatus === 'published';
  const publishResult = await db.prepare(
    resetFlags
      ? 'UPDATE wisaa_library_items SET visibility=?, review_status=?, flags_count=0, payload_json=?, updated_at=? WHERE id=? AND version=?'
      : 'UPDATE wisaa_library_items SET visibility=?, review_status=?, payload_json=?, updated_at=? WHERE id=? AND version=?'
  ).bind(nextVisibility, nextReviewStatus, JSON.stringify(cleanPublished), ts, row.id, Number(row.version)).run();
  if (Number(publishResult.meta?.changes) !== 1) throw new WisaaError(409,'library_version_conflict','تغير المورد أثناء المراجعة؛ افتح الإصدار الحالي وراجعه قبل الاعتماد.');

  const updated = await db.prepare('SELECT * FROM wisaa_library_items WHERE id=?').bind(row.id).first();
  return hydrateLibraryMedia(db, updated, rowToLibraryItem(updated, {includeInternalFlags: Boolean(actor.admin)}));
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
  if (!orig || !isVisibleToActor(orig, actor, ts)) {
    throw new WisaaError(404, 'library_item_not_found', 'المورد غير موجود أو غير متاح للنسخ في نطاقك.');
  }

  const origItem = await hydrateLibraryMedia(db, orig, rowToLibraryItem(orig));
  const origPayload = origItem.payload;
  const copyRight = checkIndividualRight(origPayload, 'copy', ts);
  if (!copyRight.ok) throw new WisaaError(403, copyRight.code, 'إذن العرض فقط لا يتيح إنشاء نسخة.');
  // A moderator's ability to inspect a withdrawn original is not permission
  // to distribute another copy of it, even as a new private resource.
  const permission=publicationPermission(origPayload,ts);
  if(permission.code==='source_view_only')throw new WisaaError(403,permission.code,'إذن العرض فقط لا يتيح إنشاء نسخة.');
  if ((orig.visibility === 'community'||origPayload.provenance||permission.childRestricted) && !permission.ok) throw new WisaaError(410,'source_permission_inactive','إذن المصدر لم يعد ساريًا؛ يبقى الأصل متاحًا لمالكه والمراجع لإصلاحه، ولا يُنسخ منه محتوى جديد.');
  const {clean:initialCopy} = sanitizeLibraryPayload(origPayload, {stripInternalFlags: true});
  delete initialCopy.review;delete initialCopy.sourceReview;
  const {payload:clean}=await revalidateLibrarySources(db,actor,initialCopy,ts);
  const {json:payloadJson,assets}=await packLibraryMedia(clean);

  const copyId = newId('lib');
  const preservedRightsNote = orig.rights_note || DEFAULT_RIGHTS_NOTE;
  if (assets.size) await ensureLibraryMediaTable(db);
  await runBatch(db, [
    db.prepare(
      `INSERT INTO wisaa_library_items
        (id, scope_id, owner_id, kind, visibility, review_status, title, subject, grade,
         source_item_id, source_version, version, rights_note, payload_json, flags_count, created_at, updated_at)
       VALUES (?,?,?,?,'private','draft',?,?,?,?,?,1,?,?,0,?,?)`
    ).bind(
      copyId, actor.scopeId, actor.teacherId, orig.kind,
      orig.title, orig.subject, orig.grade,
      orig.id, orig.version, preservedRightsNote, payloadJson, ts, ts,
    ),
    ...(assets.size ? libraryMediaStatements(db, copyId, actor.scopeId, actor.teacherId, assets) : []),
  ]);

  const created = await db.prepare('SELECT * FROM wisaa_library_items WHERE id=?').bind(copyId).first();
  await snapshotStatement(db,created,'نسخة مستقلة من '+orig.id+' الإصدار '+orig.version,ts).run();
  return hydrateLibraryMedia(db, created, rowToLibraryItem(created));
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
