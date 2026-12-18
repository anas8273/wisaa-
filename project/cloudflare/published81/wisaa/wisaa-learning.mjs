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
function itemById(id) {
  const q = ITEMS.get(String(id));
  if (!q) throw new WisaaError(404, 'item_not_found', 'السؤال غير موجود.');
  return q;
}
/** Strict allowlist projection: never leaks answerKey, acceptedAnswers, partialCreditCheck, outcome, explanation, or rubric. */
export function publicItem(q) {
  const out = {
    id: q.id, type: q.type, nameAr: q.nameAr || q.type, stem: q.stem, version: q.version || '1.0',
    skillId: q.skillId || null, points: q.points ?? 1,
  };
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

async function activeRestricted(db, learnerId, itemId, now) {
  const {results} = await db.prepare('SELECT assessment_id, item_ids_json, ends_at FROM wisaa_restricted_sessions WHERE learner_id=? AND submitted_at IS NULL AND ends_at>?').bind(learnerId, now).all();
  return (results || []).find(r => !itemId || JSON.parse(r.item_ids_json).includes(itemId)) || null;
}

export async function startRestricted(db, lrn, body, now) {
  const ids = Array.isArray(body.itemIds) ? body.itemIds.map(String).slice(0, 40) : [];
  ids.forEach(itemById);
  if (!ids.length) throw new WisaaError(400, 'items_required', 'حدد أسئلة الاختبار.');
  const assessmentId = /^[A-Za-z0-9_-]{4,60}$/.test(body.assessmentId || '') ? body.assessmentId : newId('rx');
  const minutes = Math.min(180, Math.max(1, Number(body.minutes) || 20));
  await db.prepare('INSERT INTO wisaa_restricted_sessions (learner_id, assessment_id, item_ids_json, ends_at, submitted_at) VALUES (?,?,?,?,NULL) ON CONFLICT DO NOTHING')
    .bind(lrn.id, assessmentId, JSON.stringify(ids), now + minutes * 60_000).run();
  return {assessmentId, endsAt: now + minutes * 60_000, items: ids.map(id => publicItem(itemById(id)))};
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

export async function recordAttempt(db, lrn, body, now, intervals) {
  const q = itemById(body.itemId);
  const clientAttemptId = String(body.clientAttemptId || '');
  if (!/^[A-Za-z0-9_:-]{6,100}$/.test(clientAttemptId)) throw new WisaaError(400, 'client_attempt_id_required', 'معرّف المحاولة مطلوب.');
  const mode = ['practice', 'review', 'restricted'].includes(body.mode) ? body.mode : 'practice';
  const restricted = await activeRestricted(db, lrn.id, q.id, now);
  if (mode === 'restricted' && !restricted) throw new WisaaError(409, 'restricted_not_active', 'لا يوجد اختبار مقيد نشط لهذا السؤال، أو انتهى وقته.');
  if (restricted && mode !== 'restricted') throw new WisaaError(409, 'restricted_active', 'هذا السؤال ضمن اختبار مقيد جارٍ؛ يُجاب من داخل الاختبار.');

  const existing = await db.prepare('SELECT * FROM wisaa_attempts WHERE learner_id=? AND client_attempt_id=?').bind(lrn.id, clientAttemptId).first();
  if (existing) {
    if (existing.item_id !== q.id) throw new WisaaError(409, 'attempt_item_mismatch', 'معرّف المحاولة يخص سؤالًا آخر.');
    const existingStillRestricted = existing.mode === 'restricted' && Boolean(await activeRestricted(db, lrn.id, existing.item_id, now));
    return attemptView(existing, itemById(existing.item_id), existingStillRestricted, true);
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
  if (ins.meta?.changes && mode !== 'restricted' && graded.status === 'graded') await updateReview(db, lrn.id, q, row, graded, assisted, now, intervals);
  return attemptView(row, q, mode === 'restricted', !ins.meta?.changes);
}

function attemptView(row, q, hideKey, replayed) {
  const correct = row.earned !== null && row.earned >= row.max_points;
  return {
    attemptId: row.id, itemId: row.item_id, mode: row.mode, assisted: row.assisted === 1, status: row.status,
    earned: hideKey ? null : row.earned, maxPoints: row.max_points, correct: hideKey ? null : correct, replayed,
    explanation: hideKey ? null : (q.explanation || null),
    note: hideKey ? 'سُجلت إجابتك؛ تظهر النتيجة والحل بعد تسليم الاختبار.' : null,
  };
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
  const {results: activeSess} = await db.prepare('SELECT item_ids_json FROM wisaa_restricted_sessions WHERE learner_id=? AND submitted_at IS NULL AND ends_at>?').bind(lrn.id, now).all();
  const lockedItems = new Set((activeSess || []).flatMap(r => { try { return JSON.parse(r.item_ids_json); } catch { return []; } }));
  const {results} = await db.prepare('SELECT item_id itemId, skill_id skillId, state, due_at dueAt, step, note, history_json FROM wisaa_reviews WHERE learner_id=? ORDER BY due_at').bind(lrn.id).all();
  const rows = (results || []).map(r => ({...r, history: JSON.parse(r.history_json), history_json: undefined, due: r.dueAt <= now}));
  const due = rows.filter(r => r.due && !lockedItems.has(r.itemId)).slice(0, 5);
  const notebook = rows.filter(r => r.state !== 'independent').map(r => {
    const q = ITEMS.get(r.itemId);
    const isLocked = lockedItems.has(r.itemId);
    return {...r, stem: q?.stem || '', explanation: isLocked ? null : (q?.explanation || ''), causeHypothesisAr: isLocked ? 'محجوب أثناء الاختبار المقيد.' : 'فرضية قابلة للمراجعة: راجع الشرح وحدد الخطوة التي اختلفت فيها إجابتك.'};
  });
  const attempted = new Set(rows.map(r => r.itemId));
  const next = learnItems().find(q => !attempted.has(q.id) && !lockedItems.has(q.id));
  return {
    due: due.map(r => ({...r, reasonAr: 'حان موعد المراجعة بعد خطأ سابق؛ الإجابة الصحيحة الآن دون مساعدة تُحتسب أداءً مستقلًا.'})),
    notebook,
    nextStep: due.length ? {kind: 'review', itemId: due[0].itemId, reasonAr: 'ابدأ بالمراجعة المستحقة ثم عُد إلى هدفك.'} : next ? {kind: 'practice', itemId: next.id, reasonAr: 'سؤال جديد لم تجربه بعد.'} : {kind: 'done', reasonAr: 'أنهيت الأسئلة المتاحة؛ عُد عند استحقاق المراجعة.'},
    states: {not_measured: 'لم يُقَس', needs_review: 'يحتاج مراجعة', succeeded_with_help: 'نجح بمساعدة', independent: 'أظهر أداءً مستقلًا'},
  };
}

export async function saveNote(db, lrn, body, now) {
  const itemId = itemById(body.itemId).id;
  const res = await db.prepare('UPDATE wisaa_reviews SET note=?, updated_at=? WHERE learner_id=? AND item_id=?').bind(String(body.note || '').slice(0, 600), now, lrn.id, itemId).run();
  if (!res.meta?.changes) throw new WisaaError(404, 'notebook_entry_not_found', 'لا يوجد هذا السؤال في دفتر أخطائك.');
  return {saved: true};
}

export async function hint(db, lrn, body, now) {
  const q = itemById(body.itemId);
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
