import {reviseCatalogChoices} from './catalog-choice-revisions.mjs';
// Server-only, pinned 41b bank packs. JSON lives behind the private ASSETS route,
// never in the Worker bundle or a public catalog projection.
import {RESERVE_ROWS} from './catalog-reserve-index.mjs';
import {OFFLOADED_BANK_INDEX} from './catalog-pack-index.mjs';
import {PRIVATE_BANK_ASSET_ROOT} from './private-bank-assets.mjs';
import {validateQuestionRecord} from './content-engine.mjs';
import {WisaaError} from './wisaa-http.mjs';

export const OFFLOADED_PACK_MAX_BYTES = 128 * 1024;
export const OFFLOADED_PACK_TIMEOUT_MS = 5000;
export const OFFLOADED_PACK_SOURCE_COMMIT = OFFLOADED_BANK_INDEX.sourceCommit;
export const OFFLOADED_PACK_DESCRIPTORS = Object.freeze(OFFLOADED_BANK_INDEX.packRows.map(row => {
  const [key, sha256, bytes, gradeAr, subjectAr, titleAr, unitAr1, unitAr2] = row;
  const split = key.indexOf('-'), gradeId = key.slice(0, split), subject = key.slice(split + 1);
  return Object.freeze({key, sha256, bytes, gradeId, gradeAr, subject, subjectAr,
    stage:gradeId[0] === 'p' ? 'primary' : gradeId[0] === 'm' ? 'middle' : 'secondary',
    edition:OFFLOADED_BANK_INDEX.edition, s1Items:20, s2Items:20, modelsCount:4,
    reference:{id:`moe-1447-${key}`, titleAr, ...OFFLOADED_BANK_INDEX.referenceCommon, ...(key === 's3-biology' ? {id:'practice-1447-s3-biology',issuer:'وِساع',retrievedAt:'2026-12-27'} : key === 's3-digital' ? {retrievedAt:'2026-12-27'} : {})},
    semesters:[unitAr1, unitAr2].map((unitAr, i) => ({semester:i + 1, unitAr,
      outcomeAr:key==='s3-biology' ? 'مراجعة مفاهيم الأحياء للتدريب فقط' : `إتقان نواتج تعلم مقرر ${subjectAr} للصف ${gradeAr} (الفصل ${i === 0 ? 'الأول' : 'الثاني'} ١٤٤٧هـ)`})),
  });
}));
// New IDs ensure retired pre-V28 questions cannot resolve to different keys.
const aligned28 = new Set(['s2-physics-2','s2-biology-2','s3-physics-1']);
const questionId = (key, semester, model, n) =>
  model + '-q' + n + (key === 's3-digital' ? '-r29' : aligned28.has(key + '-' + semester) ? '-r28' : '');
const PACKS = new Map(OFFLOADED_PACK_DESCRIPTORS.map(row => [row.key, row]));
const CACHE_BY_BINDING = new WeakMap();
const BLOOM = new Set(['remember', 'understand', 'apply', 'analyze', 'evaluate', 'create']);
const DIFFICULTY = new Set(['easy', 'medium', 'hard']);
const isRecord = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const isText = value => typeof value === 'string' && Boolean(value.trim());

export function offloadedPackDescriptor(key) { return PACKS.get(String(key || '')) || null; }
export function offloadedPackKeyForId(id) {
  const match = /^ws-([pms][1-6]-[a-z_]+)-final-s[12]-[ab](?:-q(?:[1-9]|10)(?:-r2[89])?)?$/.exec(String(id || ''));
  return match && PACKS.has(match[1]) ? match[1] : null;
}

function failure(code, key, extra = {}) {
  return new WisaaError(503, code, 'تعذّر تحميل حزمة الأسئلة والتحقق منها. أعد المحاولة؛ لم يُستبدل الصف أو الفصل أو الإصدار المطلوب.', {packKey:key, retryable:true, ...extra});
}
function freezeTree(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeTree(child);
    Object.freeze(value);
  }
  return value;
}

// The build-time reconciliation checks every derived model ID, title, variant,
// count and duration against the source packs. This index contains no items.
export function buildOffloadedCatalogMetadata() {
  const models = [], units = [];
  for (const pack of OFFLOADED_PACK_DESCRIPTORS) {
    for (const pool of pack.semesters) {
      const unitId = `wsu-v8-${pack.key}-s${pool.semester}`;
      units.push({id:unitId, gradeId:pack.gradeId, subject:pack.subject, track:'general-ed', title:pool.unitAr,
        semester:pool.semester, edition:pack.edition, bankCourseKey:pack.key});
      for (const variant of ['a', 'b']) {
        const id = `ws-${pack.key}-final-s${pool.semester}-${variant}`;
        const extra = ({
          's2-business':['الإدارة','مبادئ القانون'],
          's3-business':['مبادئ الاقتصاد','الإدارة المالية'],
          's3-chemistry':[null,'الهيدروكربونات'],
        })[pack.key]?.[pool.semester-1];
        const advisory = extra || (pack.key==='s2-chemistry' && pool.semester===2);
        const label = 'تدريب إضافي · '+(extra||pack.subjectAr);
        models.push({
          id, title:extra ? `تدريب إضافي — ${extra} · نموذج ${variant === 'a' ? 'أ' : 'ب'}` : pack.key==='s3-digital' ? `مراجعة التقنية الرقمية ٣ — ${pool.unitAr} · نموذج ${variant === 'a' ? 'أ' : 'ب'}` : pack.key==='s3-biology' ? `تدريب إثرائي في الأحياء — ثالث ثانوي · مجموعة ${pool.semester} · نموذج ${variant === 'a' ? 'أ' : 'ب'}` : `الاختبار النهائي — ${pack.subjectAr} (${pack.gradeAr} — الفصل ${pool.semester === 1 ? 'الأول' : 'الثاني'} ١٤٤٧هـ · نموذج ${variant === 'a' ? 'أ' : 'ب'})`,
          track:'general-ed', examType:'final', source:'wisaa_original_bank', stage:pack.stage,
          gradeId:pack.gradeId, gradeAr:pack.gradeAr, subject:pack.subject, subjectAr:pack.subjectAr,
          unitId, unitAr:pool.unitAr, term:pool.semester, durationMin:45, skills:[], count:10,
          items:Array.from({length:10}, (_, i) => questionId(pack.key, pool.semester, id, i + 1)),
          variantCode:variant.toUpperCase(), verifiedVariantPairId:`pair-${pack.key}-final-s${pool.semester}`,
          humanExpertVerified:false, isOfficialExam:false, needsHumanSmeSignoff:true,
          rightsStatus:OFFLOADED_BANK_INDEX.rightsStatus, sourceReviewState:'internal_checks_only',
          sourceVersion:pack.key==='s3-digital'?'scope-v29':aligned28.has(pack.key + '-' + pool.semester) ? 'scope-v28' : OFFLOADED_PACK_SOURCE_COMMIT, sourceSha256:pack.sha256,
          bankCourseKey:pack.key, offloadedV8:true, contentLoaded:false,
          curriculumMeta:{gradeId:pack.gradeId, subject:pack.subject, semester:pool.semester, edition:pack.edition,
            reference:advisory ? {...pack.reference,id:'practice-'+id,issuer:'وِساع',titleAr:label}:pack.reference,
            lessonAr:pool.unitAr, outcomeAr:advisory?label:pool.outcomeAr, rights:'authorised'},
        });
      }
    }
  }
  return {models, units};
}

function validatePack(pack, descriptor) {
  const key = descriptor.key;
  const invalid = extra => { throw failure('catalog_pack_schema_invalid', key, extra); };
  if (!isRecord(pack) || pack.schemaVersion !== 'wisaa.v8.1447h.pack.v1'
    || pack.gradeId !== descriptor.gradeId || pack.subject !== descriptor.subject
    || pack.stage !== descriptor.stage || pack.gradeAr !== descriptor.gradeAr || pack.subjectAr !== descriptor.subjectAr
    || pack.edition !== descriptor.edition || pack.rightsStatus !== OFFLOADED_BANK_INDEX.rightsStatus
    || pack.humanExpertVerified !== false || pack.isOfficialExam !== false
    || !isRecord(pack.reference) || !isRecord(pack.semesters)
    || Object.keys(pack.semesters).length !== 2) invalid();
  for (const field of ['id', 'titleAr', 'issuer', 'edition', 'retrievedAt', 'rights']) {
    if (pack.reference[field] !== descriptor.reference[field]) invalid({field:'reference'});
  }
  const itemIds = new Set(), modelIds = new Set(), stems = new Set();
  for (const summary of descriptor.semesters) {
    const semester = summary.semester, pool = pack.semesters[semester];
    const unitId = `wsu-v8-${key}-s${semester}`;
    if (!isRecord(pool) || pool.unitId !== unitId || pool.unitAr !== summary.unitAr
      || !Array.isArray(pool.models) || pool.models.length !== 2 || !Array.isArray(pool.units)) invalid();
    const units = new Map(pool.units.map(unit => [unit?.unitId, unit]));
    for (let mi = 0; mi < 2; mi++) {
      const model = pool.models[mi], variant = mi === 0 ? 'a' : 'b';
      const modelId = `ws-${key}-final-s${semester}-${variant}`;
      if (!isRecord(model) || model.id !== modelId || modelIds.has(model.id)
        || model.variantCode !== variant.toUpperCase() || model.verifiedVariantPairId !== `pair-${key}-final-s${semester}`
        || model.lessonAr !== pool.unitAr || model.outcomeAr !== summary.outcomeAr
        || model.durationMin !== 45 || !Array.isArray(model.items) || model.items.length !== 10) invalid();
      modelIds.add(model.id);
      for (let qi = 0; qi < model.items.length; qi++) {
        const item = model.items[qi], itemId = questionId(key, semester, modelId, qi + 1);
        if (!isRecord(item) || item.id !== itemId || itemIds.has(item.id)
          || !isText(item.q) || !Array.isArray(item.o) || item.o.length !== 4 || !item.o.every(isText)
          || !Number.isInteger(item.c) || item.c < 0 || item.c >= 4
          || !isText(item.e) || !isText(item.s) || !isText(item.lessonAr) || !isText(item.outcomeAr)
          || !isText(item.unitId) || !isText(item.unitAr) || !isText(item.lessonId)
          || !isText(item.bloomRationaleAr) || !BLOOM.has(item.bloom) || !DIFFICULTY.has(item.difficulty)
          || item.humanExpertVerified === true) invalid({itemId});
        const unit = units.get(item.unitId);
        if (!unit || unit.unitAr !== item.unitAr || !Array.isArray(unit.lessonIds)
          || !unit.lessonIds.includes(item.lessonId) || !item.unitId.startsWith(unitId + '-u')
          || !item.lessonId.startsWith(`wsl-v8-${key}-s${semester}-u`)) invalid({itemId, field:'curriculum_scope'});
        const stem = item.q.replace(/\s+/g, ' ').trim();
        if (stems.has(stem)) invalid({itemId, field:'duplicate_question'});
        const check = validateQuestionRecord({id:item.id, type:'mcq', stem:item.q,
          options:item.o.map((text, i) => ({id:`opt_${i + 1}`, text})),
          correctIndex:item.c, correctOptionId:`opt_${item.c + 1}`, answerKey:`opt_${item.c + 1}`,
          explanation:item.e, points:1, difficulty:item.difficulty});
        if (!check.valid) invalid({itemId, validationCodes:check.errors});
        itemIds.add(item.id); stems.add(stem);
      }
    }
  }
  if (itemIds.size !== descriptor.s1Items + descriptor.s2Items || modelIds.size !== descriptor.modelsCount) invalid();
  return freezeTree(pack);
}

async function readBody(response, descriptor, signal) {
  const expected = descriptor.bytes;
  if (!Number.isInteger(expected) || expected <= 0 || expected > OFFLOADED_PACK_MAX_BYTES) throw failure('catalog_pack_size_invalid', descriptor.key);
  const declared = response.headers.get('content-length');
  if (declared && Number(declared) > OFFLOADED_PACK_MAX_BYTES) throw failure('catalog_pack_size_invalid', descriptor.key);
  if (!response.body) throw failure('catalog_pack_empty', descriptor.key);
  const reader = response.body.getReader(), chunks = [];
  const cancel = () => { reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel, {once:true});
  let size = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (signal.aborted) throw failure('catalog_pack_timeout', descriptor.key);
      if (done) break;
      size += value.byteLength;
      if (size > expected || size > OFFLOADED_PACK_MAX_BYTES) throw failure('catalog_pack_size_invalid', descriptor.key);
      chunks.push(value);
    }
    if (size !== expected) throw failure('catalog_pack_size_invalid', descriptor.key);
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return bytes;
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally { signal.removeEventListener('abort', cancel); reader.releaseLock(); }
}

async function fetchPack(binding, descriptor, validate) {
  const abort = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => { abort.abort(); reject(failure('catalog_pack_timeout', descriptor.key)); }, OFFLOADED_PACK_TIMEOUT_MS);
  });
  const operation = (async () => {
    const request = new Request(`https://assets.local${PRIVATE_BANK_ASSET_ROOT}/${descriptor.key}.json`, {signal:abort.signal});
    const response = await binding.fetch(request);
    if (abort.signal.aborted) {
      await response?.body?.cancel().catch(() => {});
      throw failure('catalog_pack_timeout', descriptor.key);
    }
    if (!response?.ok) {
      await response?.body?.cancel().catch(() => {});
      throw failure('catalog_pack_unavailable', descriptor.key);
    }
    if (/text\/html/i.test(response.headers.get('content-type') || '')) {
      await response.body?.cancel().catch(() => {});
      throw failure('catalog_pack_invalid_response', descriptor.key);
    }
    const bytes = await readBody(response, descriptor, abort.signal);
    const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes));
    const hex = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
    if (hex !== descriptor.sha256) throw failure('catalog_pack_integrity_failed', descriptor.key);
    let pack;
    try { pack = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes)); }
    catch { throw failure('catalog_pack_invalid_json', descriptor.key); }
    return validate(pack, descriptor);
  })();
  try { return await Promise.race([operation, timeout]); }
  catch (error) {
    if (error instanceof WisaaError) throw error;
    throw failure(abort.signal.aborted ? 'catalog_pack_timeout' : 'catalog_pack_unavailable', descriptor.key);
  } finally { clearTimeout(timer); }
}

/** Only the server's private ASSETS binding is accepted. No network/fs fallback. */
export async function readVerifiedBankPack(env, key) {
  return readPinned(env, offloadedPackDescriptor(key), (raw, descriptor) => {
    const verified = validatePack(raw, descriptor);
    let revised = reviseCatalogChoices(verified, descriptor);
    // Keep the pinned source bytes intact. Correct both the index and the questions.
    if (verified.gradeId==='s2' && verified.subject==='chemistry' && verified.edition==='1447') {
      revised=structuredClone(revised);
      const pool=revised.semesters[2];
      for (const row of [...pool.units,...pool.models.flatMap(m=>m.items)]) {
        if (row.unitId==='wsu-v8-s2-chemistry-s2-u3' && row.unitAr==='الوحدة الثالثة: المخلوقات والمحاليل')
          row.unitAr='الوحدة الثالثة: المخاليط والمحاليل';
      }
    }
    return revised === verified ? verified : validatePack(revised, descriptor);
  });
}

export async function readPinned(env, descriptor, validate) {
  if (!descriptor) return null;
  const key = descriptor.key;
  const binding = env?.ASSETS;
  if (!binding || typeof binding.fetch !== 'function') throw failure('catalog_pack_binding_unavailable', descriptor.key);
  let cache = CACHE_BY_BINDING.get(binding);
  if (!cache) { cache = new Map(); CACHE_BY_BINDING.set(binding, cache); }
  if (cache.has(key)) return cache.get(key);
  const pending = fetchPack(binding, descriptor, validate);
  cache.set(key, pending);
  try { return await pending; }
  catch (error) { if (cache.get(key) === pending) cache.delete(key); throw error; }
}

/** Bounded fan-out: a scope lookup does not start 81 simultaneous asset reads. */
export async function readVerifiedBankPacks(env, keys) {
  const unique = [...new Set(keys)].filter(key => PACKS.has(key));
  const result = new Array(unique.length);
  let cursor = 0, stopped = false;
  await Promise.all(Array.from({length:Math.min(4, unique.length)}, async () => {
    for (;;) {
      if (stopped) return;
      const index = cursor++;
      if (index >= unique.length) return;
      try { result[index] = await readVerifiedBankPack(env, unique[index]); }
      catch (error) { stopped = true; throw error; }
    }
  }));
  return result;
}

// Supplemental items have their own provenance, pins and review lifecycle. They
// never extend the item lists of published models or masquerade as variants.
const RESERVES = new Map(RESERVE_ROWS.map(([gradeId, sha256, bytes, count]) =>
  [gradeId, {gradeId, sha256, bytes, count, key:'reserve18-' + gradeId}]));

function validateReserve(pack, descriptor) {
  const invalid = () => { throw failure('catalog_pack_schema_invalid', descriptor.key); };
  if (pack?.schema !== 'wisaa.reserve.v18.1' || pack.gradeId !== descriptor.gradeId
    || pack.edition !== '1447' || pack.examType !== 'final' || pack.source !== 'original_supplement'
    || pack.humanExpertVerified !== false || pack.isOfficialExam !== false || pack.needsHumanSmeSignoff !== true
    || pack.difficultyCalibration !== 'editorial_estimate_only'
    || !Array.isArray(pack.items) || pack.items.length !== descriptor.count) invalid();
  const ids = new Set(), stems = new Set();
  for (const q of pack.items) {
    if (!isRecord(q) || ![1,2].includes(q.semester) || !isText(q.anchor) || !isText(q.lessonAr) || !isText(q.subject)
      || !isText(q.id) || !q.id.startsWith('ws-extra18-' + pack.gradeId + '-' + q.subject + '-s' + q.semester + '-')
      || ids.has(q.id) || stems.has(q.q) || !DIFFICULTY.has(q.difficulty)
      || !isText(q.q) || !isText(q.e) || !Array.isArray(q.o) || !q.o.every(isText) || new Set(q.o).size !== 4
      || q.o.length !== 4 || !Number.isInteger(q.c) || q.c < 0 || q.c >= 4) invalid();
    ids.add(q.id);
    stems.add(q.q);
  }
  return freezeTree({...pack, sha256:descriptor.sha256});
}

export async function readQuestionReserve(env, gradeId) {
  return readPinned(env, RESERVES.get(gradeId), validateReserve);
}
