import {gradeFiveBook, scienceLessons, scienceReviewProgress} from './curriculum-1448.mjs';
// Learner journey service: guest learner identity (cookie), immutable attempts, error notebook,
// spaced review with configurable intervals, independent-vs-assisted state, restricted sessions
// that hide keys and lock hints, and claiming guest progress to an authenticated account.
import {WisaaError, newId, randomToken, sha256Hex, readCookie, cookieHeader} from './wisaa-http.mjs';
import {gradeResponse} from './grading-engine.mjs';
import {QUESTION_TYPE_SAMPLES} from './question-samples.mjs';

export const LEARNER_COOKIE = '__Host-wisaa_learner';
const DEFAULT_INTERVALS = [86_400_000, 3 * 86_400_000, 7 * 86_400_000];

export function reviewIntervals(env) {
  const parsed = String(env?.WISAA_REVIEW_INTERVALS_MS || '').split(',').map(Number).filter(n => Number.isFinite(n) && n > 0);
  return parsed.length ? parsed : DEFAULT_INTERVALS;
}

const ITEMS = new Map((QUESTION_TYPE_SAMPLES || []).map(q => [q.id, q]));
const UI_RENDERABLE_TYPES = new Set([
  'mcq', 'true_false', 'multi_select', 'fill_blank', 'short_answer', 'numeric',
  'counting', 'missing_letter', 'harakat_practice',
  'matching', 'classification', 'word_order', 'sentence_order', 'image_sequence',
  'reading_comprehension', 'listening', 'branching_story', 'word_image_match',
  'image_completion', 'image_labeling', 'color_quantity',
]);
export function learnItems() {
  return [...ITEMS.values()].filter(q => UI_RENDERABLE_TYPES.has(q.type));
}
async function itemById(db, lrn, id) {
  let q = ITEMS.get(String(id));
  if (!q) {
    const row = await db.prepare('SELECT question_json FROM wisaa_learning_sources WHERE learner_id=? AND id=?').bind(lrn.id, String(id)).first();
    if (row) { try { q = JSON.parse(row.question_json); } catch {} }
  }
  if (!q) throw new WisaaError(404, 'item_not_found', 'السؤال غير موجود.');
  return q;
}
export async function learnItemsFor(db, lrn) {
  const {results} = await db.prepare('SELECT question_json FROM wisaa_learning_sources WHERE learner_id=? ORDER BY created_at DESC').bind(lrn.id).all();
  return [...learnItems(), ...(results || []).flatMap(row => { try { return [JSON.parse(row.question_json)]; } catch { return []; } })];
}
/** Only the catalog server may call this, after checking the stored source's permission and moderation. */
export async function registerCatalogSource(db, lrn, source, now) {
  if (source?.permissionVerified !== true || !['catalog', 'community'].includes(source?.kind)) throw new WisaaError(403, 'learning_source_unapproved', 'لا يُضاف إلى دفتر التعلم إلا مصدر منشور ومصرّح به.');
  const q = source.question;
  if (!q || !UI_RENDERABLE_TYPES.has(q.type) || !q.stem || !Array.isArray(q.options) || q.options.length < 2) throw new WisaaError(422, 'learning_source_invalid', 'هذا السؤال غير صالح للتدريب التفاعلي.');
  const canonical = JSON.stringify({...q, id: undefined});
  const sourceVersion = String(source.version || '1') + ':' + (await sha256Hex(canonical));
  const id = 'cat_' + (await sha256Hex([source.kind, source.modelId, source.itemId, sourceVersion].join('|'))).slice(0, 48);
  const snapshot = {...q, id, version: sourceVersion, sourceKind: source.kind, sourceModelId: String(source.modelId), sourceItemId: String(source.itemId)};
  await db.prepare('INSERT INTO wisaa_learning_sources (id,learner_id,source_kind,source_id,source_item_id,source_version,question_json,created_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING')
    .bind(id, lrn.id, source.kind, String(source.modelId), String(source.itemId), sourceVersion, JSON.stringify(snapshot), now).run();
  return snapshot;
}
/** Strict allowlist projection: never leaks answerKey, acceptedAnswers, partialCreditCheck, outcome, explanation, or rubric. */
export function publicItem(q) {
  const out = {
    id: q.id, type: q.type, nameAr: q.nameAr || q.type, stem: q.stem, version: q.version || '1.0',
    skillId: q.skillId || null, points: q.points ?? 1,
  };
  if (q.sourceKind) { out.sourceKind = q.sourceKind; out.sourceModelId = q.sourceModelId; out.sourceItemId = q.sourceItemId; }
  if (q.unit) out.unit = q.unit;
  if (q.passage) out.passage = q.passage;
  if (q.media) out.media = q.media;
  if (q.audio) out.audio = {ttsText: q.audio.ttsText, lang: q.audio.lang, note: q.audio.note || null};
  if (Array.isArray(q.options)) out.options = q.options.map(o => typeof o === 'string' ? {text: o} : {id: o.id, text: o.text});
  if (Array.isArray(q.items)) {
    out.items = q.items.map(it => typeof it === 'string' ? it : {
      id: it.id,
      ...(it.text !== undefined ? {text: it.text} : {}),
      ...(it.media ? {media: it.media} : {}),
    });
  }
  if (Array.isArray(q.targets)) out.targets = q.targets.map(t => ({id: t.id, ...(t.text !== undefined ? {text: t.text} : {})}));
  if (Array.isArray(q.labelBank)) out.labelBank = q.labelBank.map(String);
  if (Array.isArray(q.cells)) out.cells = q.cells.map(String);
  if (Array.isArray(q.subQuestions)) {
    out.subQuestions = q.subQuestions.map(s => ({
      id: s.id, type: s.type, stem: s.stem,
      ...(Array.isArray(s.options) ? {options: s.options.map(o => typeof o === 'string' ? {text: o} : {id: o.id, text: o.text})} : {}),
    }));
  }
  if (q.workedExample && typeof q.workedExample === 'object') {
    out.workedExample = {
      title: String(q.workedExample.title || ''),
      problem: String(q.workedExample.problem || ''),
      steps: Array.isArray(q.workedExample.steps) ? q.workedExample.steps.map(String) : [],
      takeaway: String(q.workedExample.takeaway || ''),
    };
  }
  if (q.startNode) out.startNode = q.startNode;
  if (q.nodes && typeof q.nodes === 'object') {
    out.nodes = Object.fromEntries(Object.entries(q.nodes).map(([k, n]) => [k, {
      text: n?.text,
      choices: Array.isArray(n?.choices) ? n.choices.map(c => ({label: c.label, next: c.next})) : [],
      terminal: Boolean(n?.terminal),
    }]));
  }
  return out;
}

export async function learner(db, request, now, {create = false} = {}) {
  const token = readCookie(request, LEARNER_COOKIE);
  if (/^[a-f0-9]{64}$/.test(token)) {
    const row = await db.prepare('SELECT id, claimed_by FROM wisaa_learners WHERE token_hash=?').bind(await sha256Hex(token)).first();
    if (row) return {id: row.id, claimedBy: row.claimed_by, setCookie: null};
  }
  if (!create) throw new WisaaError(401, 'learner_session_required', 'ابدأ جلسة تعلم أولًا.');
  const fresh = randomToken();
  const id = newId('lrn');
  await db.prepare('INSERT INTO wisaa_learners (id, token_hash, claimed_by, created_at) VALUES (?,?,NULL,?)').bind(id, await sha256Hex(fresh), now).run();
  return {id, claimedBy: null, setCookie: cookieHeader(LEARNER_COOKIE, fresh, 180 * 86400)};
}

/** A valid account can restore its linked notebook on another device. No names or client scores identify a learner. */
export async function resolveLearner(db, request, now, {create = false, actor = null} = {}) {
  let current = null;
  try { current = await learner(db, request, now); } catch (error) { if (error?.code !== 'learner_session_required') throw error; }
  const accountId = actor?.teacherId ? String(actor.teacherId) : null;
  if (accountId) {
    if (current?.claimedBy === accountId) return current;
    const account = await db.prepare('SELECT id,claimed_by FROM wisaa_learners WHERE claimed_by=? ORDER BY created_at DESC LIMIT 1').bind(accountId).first();
    if (account) return {id: account.id, claimedBy: account.claimed_by, setCookie: null};
    if (current && !current.claimedBy) return current;
  } else if (current && !current.claimedBy) return current;
  // Claimed cookies cannot expose a signed-out or different account's notebook.
  if (!create) throw new WisaaError(401, 'learner_session_required', 'سجّل الدخول لاستعادة دفتر التعلم المرتبط بحسابك، أو ابدأ جلسة ضيف جديدة.');
  const fresh = randomToken(), id = newId('lrn');
  await db.prepare('INSERT INTO wisaa_learners (id, token_hash, claimed_by, created_at) VALUES (?,?,?,?)').bind(id, await sha256Hex(fresh), accountId, now).run();
  return {id, claimedBy: accountId, setCookie: cookieHeader(LEARNER_COOKIE, fresh, 180 * 86400)};
}

async function activeRestricted(db, learnerId, itemId, now) {
  const {results} = await db.prepare('SELECT assessment_id, item_ids_json, ends_at FROM wisaa_restricted_sessions WHERE learner_id=? AND submitted_at IS NULL AND ends_at>?').bind(learnerId, now).all();
  return (results || []).find(r => !itemId || JSON.parse(r.item_ids_json).includes(itemId)) || null;
}

export async function startRestricted(db, lrn, body, now) {
  const ids = Array.isArray(body.itemIds) ? body.itemIds.map(String).slice(0, 40) : [];
  const questions = await Promise.all(ids.map(id => itemById(db, lrn, id)));
  if (!ids.length) throw new WisaaError(400, 'items_required', 'حدد أسئلة الاختبار.');
  const assessmentId = /^[A-Za-z0-9_-]{4,60}$/.test(body.assessmentId || '') ? body.assessmentId : newId('rx');
  const minutes = Math.min(180, Math.max(1, Number(body.minutes) || 20));
  await db.prepare('INSERT INTO wisaa_restricted_sessions (learner_id, assessment_id, item_ids_json, ends_at, submitted_at) VALUES (?,?,?,?,NULL) ON CONFLICT DO NOTHING')
    .bind(lrn.id, assessmentId, JSON.stringify(ids), now + minutes * 60_000).run();
  return {assessmentId, endsAt: now + minutes * 60_000, items: questions.map(publicItem)};
}

export async function submitRestricted(db, lrn, assessmentId, now) {
  const sess = await db.prepare('SELECT item_ids_json FROM wisaa_restricted_sessions WHERE learner_id=? AND assessment_id=? AND submitted_at IS NULL').bind(lrn.id, String(assessmentId)).first();
  if (!sess) throw new WisaaError(409, 'not_active', 'لا يوجد اختبار مقيد نشط بهذا المعرف.');
  const res = await db.prepare('UPDATE wisaa_restricted_sessions SET submitted_at=? WHERE learner_id=? AND assessment_id=? AND submitted_at IS NULL').bind(now, lrn.id, String(assessmentId)).run();
  if (!res.meta?.changes) throw new WisaaError(409, 'not_active', 'لا يوجد اختبار مقيد نشط بهذا المعرف.');
  const itemIds = new Set(JSON.parse(sess.item_ids_json));
  const {results} = await db.prepare("SELECT item_id itemId, client_attempt_id clientAttemptId, earned, max_points maxPoints, status FROM wisaa_attempts WHERE learner_id=? AND mode='restricted'").bind(lrn.id).all();
  const prefix = String(assessmentId) + ':';
  const filtered = (results || []).filter(r => r.clientAttemptId.startsWith(prefix) || itemIds.has(r.itemId)).map(({clientAttemptId: _c, ...rest}) => rest);
  return {submitted: true, attempts: filtered};
}

function resolveDistractorFeedback(q, resp, ok) {
  if (ok) return q.explanation || 'إجابة صحيحة.';
  const opts = Array.isArray(q.options) ? q.options : [];
  const k = typeof resp === 'object' && resp ? String(resp.id ?? resp.text ?? '') : String(resp ?? '');
  const idx = opts.findIndex((o, i) => (typeof o === 'string' ? o === k : o?.id === k || o?.text === k) || String(i) === k);
  const picked = idx >= 0 ? opts[idx] : null, txt = typeof picked === 'string' ? picked : (picked?.text || k), fb = q.optionFeedback;
  const hit = Array.isArray(fb) ? fb[idx] : fb && typeof fb === 'object' ? (fb[k] || (picked?.id && fb[picked.id]) || (txt && fb[txt]) || fb[String(idx)]) : picked?.feedback;
  return hit ? String(hit) : (txt ? `الاختيار «${txt}» غير دقيق. ${q.explanation || 'راجع المثال المحلول.'}` : (q.explanation || 'راجع المثال المحلول.'));
}

export async function recordAttempt(db, lrn, body, now, intervals) {
  const q = await itemById(db, lrn, body.itemId);
  const clientAttemptId = String(body.clientAttemptId || '');
  if (!/^[A-Za-z0-9_:-]{6,100}$/.test(clientAttemptId)) throw new WisaaError(400, 'client_attempt_id_required', 'معرّف المحاولة مطلوب.');
  const mode = ['practice', 'review', 'restricted', 'reassessment'].includes(body.mode) ? body.mode : 'practice';
  const restricted = await activeRestricted(db, lrn.id, q.id, now);
  if (mode === 'restricted' && !restricted) throw new WisaaError(409, 'restricted_not_active', 'لا يوجد اختبار مقيد نشط لهذا السؤال، أو انتهى وقته.');
  if (restricted && mode !== 'restricted') throw new WisaaError(409, 'restricted_active', 'هذا السؤال ضمن اختبار مقيد جارٍ؛ يُجاب من داخل الاختبار.');

  const existing = await db.prepare('SELECT * FROM wisaa_attempts WHERE learner_id=? AND client_attempt_id=?').bind(lrn.id, clientAttemptId).first();
  if (existing) {
    if (existing.item_id !== q.id) throw new WisaaError(409, 'attempt_item_mismatch', 'معرّف المحاولة يخص سؤالًا آخر.');
    const existingStillRestricted = existing.mode === 'restricted' && Boolean(await activeRestricted(db, lrn.id, existing.item_id, now));
    return attemptView(existing, q, existingStillRestricted, true);
  }
  if (mode === 'restricted') {
    const priorForItem = await db.prepare("SELECT id FROM wisaa_attempts WHERE learner_id=? AND item_id=? AND mode='restricted' AND created_at>=?").bind(lrn.id, q.id, restricted.ends_at - 180 * 60_000).first();
    if (priorForItem) throw new WisaaError(409, 'restricted_item_already_answered', 'أُجيب عن هذا السؤال بالفعل في هذا الاختبار المقيد.');
  }
  // Server-side hint check: cannot forge unassisted/independent credit after taking a hint!
  let serverHinted = false;
  if (mode !== 'restricted') {
    const revRow = await db.prepare('SELECT history_json FROM wisaa_reviews WHERE learner_id=? AND item_id=?').bind(lrn.id, q.id).first();
    if (revRow?.history_json) {
      try {
        const hist = JSON.parse(revRow.history_json);
        const last = hist[hist.length - 1];
        if (last && last.hint === true) serverHinted = true;
      } catch {}
    }
  }
  const assisted = (body.assisted === true || serverHinted) && mode !== 'restricted';
  const respJson = JSON.stringify(body.response ?? null);
  if (respJson.length > 20000) throw new WisaaError(413, 'response_too_large', 'حجم الإجابة يتجاوز الحد المسموح.');
  const graded = gradeResponse(q, body.response, {policyVersion: 'wisaa-grading-v1.1'});
  const id = newId('att');
  const ins = await db.prepare(`INSERT INTO wisaa_attempts (id, learner_id, client_attempt_id, item_id, item_version, mode, assisted, response_json, earned, max_points, status, policy_version, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(learner_id, client_attempt_id) DO NOTHING`)
    .bind(id, lrn.id, clientAttemptId, q.id, String(q.version || '1.0'), mode, assisted ? 1 : 0, respJson,
      graded.earnedPoints ?? null, graded.maxPoints, graded.status, graded.policyVersion || 'wisaa-grading-v1.1', now).run();
  const row = await db.prepare('SELECT * FROM wisaa_attempts WHERE learner_id=? AND client_attempt_id=?').bind(lrn.id, clientAttemptId).first();
  if (ins.meta?.changes && mode !== 'restricted' && mode !== 'reassessment' && graded.status === 'graded') await updateReview(db, lrn.id, q, row, graded, assisted, now, intervals);
  return attemptView(row, q, mode === 'restricted', !ins.meta?.changes);
}

function attemptView(row, q, hideKey, replayed) {
  const correct = row.earned !== null && row.earned >= row.max_points;
  let resp = null;
  try { resp = JSON.parse(row.response_json); } catch {}
  return {
    attemptId: row.id, itemId: row.item_id, mode: row.mode, attemptKind: row.mode === 'reassessment' ? 'reassessment' : 'initial',
    assisted: row.assisted === 1, status: row.status, earned: hideKey ? null : row.earned, maxPoints: row.max_points,
    correct: hideKey ? null : correct, replayed, explanation: hideKey ? null : (q.explanation || null),
    distractorFeedbackAr: hideKey ? null : resolveDistractorFeedback(q, resp, correct),
    parallelItem: (!hideKey && !correct && q.parallelItem && q.parallelItem.id !== q.id) ? publicItem(q.parallelItem) : null,
    note: hideKey ? 'سُجلت إجابتك؛ تظهر النتيجة والحل بعد تسليم الاختبار.' : (row.mode === 'reassessment' ? 'إعادة قياس منفصلة دون تغيير المحاولة الأولى.' : null),
  };
}

export function evaluateSkillCycle({workedExample, primaryItem: p, parallelItem: par}, r1, r2) {
  if (!p?.id || !par?.id || p.id === par.id || p.stem === par.stem) throw new WisaaError(422, 'parallel_item_required', 'يلزم سؤال موازٍ مختلف بمعرّف مستقل.');
  const run = (it, r, kind) => {
    const g = gradeResponse(it, r, {policyVersion: 'wisaa-grading-v1.1'}), ok = g.earnedPoints !== null && g.earnedPoints >= g.maxPoints;
    return {attemptKind: kind, itemId: it.id, response: r, earned: g.earnedPoints, maxPoints: g.maxPoints, correct: ok, feedbackAr: resolveDistractorFeedback(it, r, ok), ...(kind === 'reassessment' ? {preservesInitialAttempt: true} : {})};
  };
  const initialAttempt = run(p, r1, 'initial');
  return {workedExample: workedExample || p.workedExample || null, initialAttempt, parallelPrompt: initialAttempt.correct ? null : publicItem(par), reassessment: r2 === undefined ? null : run(par, r2, 'reassessment'), distinctItems: true};
}

// The archive describes activities. Only the independently verified ledger
// supplied by the server can turn any of those into reviewed book lessons.
const normEd = v => String(v || '').replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) & 15)).replace(/\s*هـ?$/u, '').trim();
const normId = v => String(v || '').normalize('NFKC').trim().toLowerCase();

export async function loadVerifiedLessonDecisions(db) {
  if (!db) return [];
  try {
    const {results = []} = await db.prepare("SELECT result_json FROM wisaa_operations WHERE scope_id='sme_reviews' AND kind='sme_item_review' ORDER BY created_at DESC LIMIT 2000").all();
    return results.map(r => { try { return JSON.parse(r.result_json || 'null'); } catch { return null; } }).filter(x => x && typeof x === 'object' && x.lessonId);
  } catch { return []; }
}

export function evaluateCourseSummaryCompleteness(spec = {}, verifiedDecisions = []) {
  const edition = normEd(spec?.edition);
  const book = spec?.bookId || spec?.id;
  const known = edition === gradeFiveBook.edition && (book === gradeFiveBook.id || (!book && spec?.key === '5-science-1'))
    && (spec?.part === undefined || spec.part === 1) && (!spec?.gradeId || spec.gradeId === 'p5') && (!spec?.subjectId || spec.subjectId === 'science');
  const decList = Array.isArray(verifiedDecisions) ? verifiedDecisions : [];
  if (known) {
    const progress = scienceReviewProgress(decList);
    const units = progress.units.map((u, i) => ({
      id: gradeFiveBook.id + '-u' + (i + 1), title: u.unitAr, totalLessons: u.total,
      reviewedLessons: u.reviewed, closed: u.complete, independentReviewed: u.complete,
      lessons: scienceLessons.filter(l => l.unit === i + 1).map(l => ({title: l.title, from: l.from, to: l.to})),
    }));
    const totalLessons = units.reduce((sum, u) => sum + u.totalLessons, 0);
    const reviewedLessons = progress.reviewed || 0, coveragePct = progress.percent || 0;
    const verifiedUnits = units.filter(u => u.independentReviewed).length;
    const isComprehensive = progress.fullCourseVerified === true;
    return {edition, totalUnits: units.length, closedUnits: verifiedUnits, verifiedUnits, totalLessons, reviewedLessons, coveragePct,
      isComprehensive, canClaimComprehensive: isComprehensive,
      claimBlocked: /شامل|كامل المقرر|جميع دروس|مكتمل/.test(String(spec?.title || '')) && !isComprehensive,
      statusAr: 'مراجعة مستقلة للجزء الأول فقط',
      units, bookId: progress.bookId || null, part: progress.part || null, partReviewed: progress.partReviewed === true};
  }
  // Generalized edition-aware independent verification for ANY multi-unit course spec (S07).
  const latestByLesson = new Map();
  for (const d of decList) {
    const lid = String(d?.lessonId || '').trim();
    if (!lid || !Number.isFinite(Number(d?.revision)) || Number(d.revision) < 1) continue;
    if (edition && normEd(d.edition) !== edition) continue;
    if (book && d.bookId && String(d.bookId) !== String(book)) continue;
    if (spec?.part !== undefined && spec?.part !== null && d.part !== undefined && d.part !== spec.part) continue;
    const cur = latestByLesson.get(lid);
    if (!cur || Number(d.revision) > Number(cur.revision)) latestByLesson.set(lid, d);
  }
  const verifiedIds = new Set();
  for (const [lid, d] of latestByLesson) {
    const auth = normId(d.authorId), rev = normId(d.reviewerId);
    if (d.decision === 'approved' && d.independentlyVerified === true && auth && rev && auth !== rev && String(d.contentVersion || '').trim()) {
      verifiedIds.add(lid);
    }
  }
  const units = (Array.isArray(spec?.units) ? spec.units : []).map((u, i) => {
    const ls = Array.isArray(u?.lessons) ? u.lessons : [];
    const seen = new Set();
    let revCount = 0;
    for (const l of ls) {
      const lid = String(l?.lessonId || l?.id || '').trim();
      if (lid && !seen.has(lid) && verifiedIds.has(lid)) { seen.add(lid); revCount++; }
    }
    const complete = ls.length > 0 && revCount === ls.length;
    return {id: String(u?.id || 'u' + (i + 1)), title: String(u?.title || ''), totalLessons: ls.length, reviewedLessons: revCount, closed: complete, independentReviewed: complete};
  });
  const totalLessons = units.reduce((sum, u) => sum + u.totalLessons, 0);
  const reviewedLessons = units.reduce((sum, u) => sum + u.reviewedLessons, 0);
  const coveragePct = totalLessons > 0 ? Math.floor((reviewedLessons * 100) / totalLessons) : 0;
  const verifiedUnits = units.filter(u => u.independentReviewed).length;
  const isPartial = spec?.partialEdition === true || (spec?.part !== undefined && spec?.part !== null && spec?.fullEdition !== true);
  const isComprehensive = Boolean(edition) && totalLessons > 0 && reviewedLessons === totalLessons && !isPartial;
  const partReviewed = totalLessons > 0 && reviewedLessons === totalLessons && isPartial;
  const statusAr = isComprehensive ? 'مراجعة مستقلة مكتملة لجميع دروس الطبعة'
    : (reviewedLessons > 0 ? (isPartial ? 'مراجعة مستقلة لجزء محدد فقط — لا تشمل كامل المقرر' : 'مراجعة مستقلة قيد الاستكمال (' + coveragePct + '%)')
      : 'لم يثبت فهرس الطبعة أو تحكيمها المستقل');
  return {edition, totalUnits: units.length, closedUnits: verifiedUnits, verifiedUnits, totalLessons, reviewedLessons, coveragePct,
    isComprehensive, canClaimComprehensive: isComprehensive,
    claimBlocked: /شامل|كامل المقرر|جميع دروس|مكتمل/.test(String(spec?.title || '')) && !isComprehensive,
    statusAr, units, bookId: book || null, part: spec?.part ?? null, partReviewed};
}

async function updateReview(db, learnerId, q, attemptRow, graded, assisted, now, intervals) {
  const current = await db.prepare('SELECT * FROM wisaa_reviews WHERE learner_id=? AND item_id=?').bind(learnerId, q.id).first();
  const history = current ? JSON.parse(current.history_json) : [];
  history.push({attemptId: attemptRow.id, at: now, earned: graded.earnedPoints, max: graded.maxPoints, assisted});
  const correct = graded.earnedPoints >= graded.maxPoints;
  let state, step, due;
  if (!correct) {
    state = 'needs_review'; step = 0; due = now + intervals[0];
  } else if (!current) {
    if (assisted) { state = 'succeeded_with_help'; step = 0; due = now + intervals[0]; }
    else return; // first-time independent correct: nothing to review
  } else if (assisted) {
    state = 'succeeded_with_help'; step = current.step; due = now + intervals[Math.min(current.step, intervals.length - 1)];
  } else if (now >= current.due_at) {
    // Correct, unassisted, after the scheduled delay: independent evidence.
    // Further reviews stay scheduled as maintenance at the next interval.
    step = current.step + 1;
    state = 'independent';
    due = now + intervals[Math.min(step, intervals.length - 1)];
  } else {
    // Immediate success right after an error is not independent evidence; keep the schedule.
    state = current.state; step = current.step; due = current.due_at;
  }
  await db.prepare(`INSERT INTO wisaa_reviews (learner_id, item_id, skill_id, state, due_at, step, note, last_attempt_id, history_json, updated_at)
    VALUES (?,?,?,?,?,?,NULL,?,?,?) ON CONFLICT(learner_id, item_id) DO UPDATE SET state=excluded.state, due_at=excluded.due_at, step=excluded.step,
    last_attempt_id=excluded.last_attempt_id, history_json=excluded.history_json, updated_at=excluded.updated_at`)
    .bind(learnerId, q.id, q.skillId || null, state, due, step, attemptRow.id, JSON.stringify(history.slice(-30)), now).run();
}

export async function learningQueue(db, lrn, now) {
  const sourceItems = await learnItemsFor(db, lrn);
  const sourceMap = new Map(sourceItems.map(q => [q.id, q]));
  const {results: activeSess} = await db.prepare('SELECT item_ids_json FROM wisaa_restricted_sessions WHERE learner_id=? AND submitted_at IS NULL AND ends_at>?').bind(lrn.id, now).all();
  const lockedItems = new Set((activeSess || []).flatMap(r => { try { return JSON.parse(r.item_ids_json); } catch { return []; } }));
  const {results} = await db.prepare('SELECT item_id itemId, skill_id skillId, state, due_at dueAt, step, note, history_json FROM wisaa_reviews WHERE learner_id=? ORDER BY due_at').bind(lrn.id).all();
  const rows = (results || []).map(r => ({...r, history: JSON.parse(r.history_json), history_json: undefined, due: r.dueAt <= now}));
  const due = rows.filter(r => r.due && !lockedItems.has(r.itemId)).slice(0, 5);
  const notebook = rows.filter(r => r.state !== 'independent').map(r => {
    const q = sourceMap.get(r.itemId);
    const isLocked = lockedItems.has(r.itemId);
    return {...r, stem: q?.stem || '', sourceKind: q?.sourceKind || 'sample', sourceModelId: q?.sourceModelId || null,
      explanation: isLocked ? null : (q?.explanation || ''), causeHypothesisAr: isLocked ? 'محجوب أثناء الاختبار المقيد.' : 'فرضية قابلة للمراجعة: راجع الشرح وحدد الخطوة التي اختلفت فيها إجابتك.'};
  });
  const {results: attempts} = await db.prepare('SELECT item_id, mode, created_at FROM wisaa_attempts WHERE learner_id=? ORDER BY created_at DESC LIMIT 100').bind(lrn.id).all();
  const attList = attempts || [];
  const attempted = new Set([...attList.map(r => r.item_id), ...rows.map(r => r.itemId)]);
  const next = learnItems().find(q => !attempted.has(q.id) && !lockedItems.has(q.id));
  const lastAtt = attList.find(r => !lockedItems.has(r.item_id)) || null;
  const distinctCompleted = new Set(attList.filter(r => r.mode !== 'restricted').map(r => r.item_id)).size;
  return {
    due: due.map(r => ({...r, reasonAr: 'حان موعد مراجعة هذا السؤال. النجاح بعد المدة ودون تلميح يسجل أداءً مستقلًا في السؤال نفسه؛ لا يثبت إتقان أسئلة موازية.'})),
    dueCount: due.length,
    notebook,
    notebookCount: notebook.length,
    resume: {completedCount: distinctCompleted, lastItemId: lastAtt?.item_id || null, lastAt: lastAtt ? Number(lastAtt.created_at) : null, canResume: Boolean(lastAtt)},
    nextStep: due.length ? {kind: 'review', itemId: due[0].itemId, reasonAr: 'ابدأ بالمراجعة المستحقة ثم عُد إلى هدفك.'} : next ? {kind: 'practice', itemId: next.id, reasonAr: 'سؤال جديد لم تجربه بعد.'} : {kind: 'done', reasonAr: 'أنهيت الأسئلة المتاحة؛ عُد عند استحقاق المراجعة.'},
    states: {not_measured: 'لم يُقَس', needs_review: 'يحتاج مراجعة', succeeded_with_help: 'نجح بمساعدة', independent: 'أظهر أداءً مستقلًا'},
  };
}

export async function saveNote(db, lrn, body, now) {
  const itemId = (await itemById(db, lrn, body.itemId)).id;
  const res = await db.prepare('UPDATE wisaa_reviews SET note=?, updated_at=? WHERE learner_id=? AND item_id=?').bind(String(body.note || '').slice(0, 600), now, lrn.id, itemId).run();
  if (!res.meta?.changes) throw new WisaaError(404, 'notebook_entry_not_found', 'لا يوجد هذا السؤال في دفتر أخطائك.');
  return {saved: true};
}

export async function hint(db, lrn, body, now) {
  const q = await itemById(db, lrn, body.itemId);
  if (await activeRestricted(db, lrn.id, q.id, now)) {
    throw new WisaaError(403, 'exam_policy_locked', 'المساعدة مقفلة أثناء الاختبار المقيد حفاظًا على القياس المستقل.');
  }
  // Persist hint grant in D1 so subsequent attempts cannot forge independent credit
  const current = await db.prepare('SELECT state, due_at, step, history_json FROM wisaa_reviews WHERE learner_id=? AND item_id=?').bind(lrn.id, q.id).first();
  const history = current ? JSON.parse(current.history_json) : [];
  history.push({hint: true, at: now});
  await db.prepare(`INSERT INTO wisaa_reviews (learner_id, item_id, skill_id, state, due_at, step, note, last_attempt_id, history_json, updated_at)
    VALUES (?,?,?,?,?,?,NULL,NULL,?,?) ON CONFLICT(learner_id, item_id) DO UPDATE SET history_json=excluded.history_json, updated_at=excluded.updated_at`)
    .bind(lrn.id, q.id, q.skillId || null, current?.state || 'succeeded_with_help', current?.due_at || (now + DEFAULT_INTERVALS[0]), current?.step || 0, JSON.stringify(history.slice(-30)), now).run();
  const text = String(q.explanation || '').split(/[.؛]/)[0];
  return {hintAr: text ? `تلميح: ${text}.` : 'تلميح: أعد قراءة السؤال وحدد المعطيات أولًا.', recordAs: 'assisted', noteAr: 'سُجّل استخدام التلميح على الخادم؛ الإجابة بعده تُحتسب «نجح بمساعدة» لا أداءً مستقلًا.'};
}

export async function claimLearner(db, lrn, actor) {
  const res = await db.prepare('UPDATE wisaa_learners SET claimed_by=? WHERE id=? AND (claimed_by IS NULL OR claimed_by=?)').bind(actor.teacherId, lrn.id, actor.teacherId).run();
  if (!res.meta?.changes) throw new WisaaError(409, 'learner_claimed_by_other', 'هذا التقدم مرتبط بحساب آخر؛ لم يُدمج حفاظًا على فصل الهويات.');
  return {claimed: true, learnerId: lrn.id};
}
