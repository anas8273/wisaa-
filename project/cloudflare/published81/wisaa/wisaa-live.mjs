// Live classroom sessions over D1 + short polling (no new infrastructure binding).
// Three separate surfaces: teacher control (session owner), display screen (temporary pairing
// code, aggregate only, no names), and student devices (join code + participant cookie).
import {WisaaError, newId, randomToken, sha256Hex, readCookie, cookieHeader} from './wisaa-http.mjs';

export const LIVE_COOKIE = '__Host-wisaa_live';
const DISPLAY_TTL_MS = 10 * 60_000;
const MAX_QUESTIONS = 30;

function clip(v, n) { return String(v ?? '').trim().slice(0, n); }

function sanitizeQuestions(list) {
  if (!Array.isArray(list) || !list.length) throw new WisaaError(400, 'questions_required', 'أضف سؤالًا واحدًا على الأقل.');
  if (list.length > MAX_QUESTIONS) throw new WisaaError(400, 'too_many_questions', `الحد الأقصى ${MAX_QUESTIONS} سؤالًا للجلسة.`);
  return list.map((q, i) => {
    const options = Array.isArray(q?.options) ? q.options.map(o => clip(o, 200)).filter(Boolean).slice(0, 6) : [];
    const answer = Number(q?.answer);
    if (clip(q?.stem, 600).length < 2 || options.length < 2 || !Number.isInteger(answer) || answer < 0 || answer >= options.length) {
      throw new WisaaError(400, 'invalid_question', `السؤال ${i + 1} يحتاج نصًا وخيارين على الأقل ومفتاحًا صحيحًا.`);
    }
    return {stem: clip(q.stem, 600), options, answer};
  });
}

async function uniqueCode(db, column, make) {
  for (let i = 0; i < 8; i++) {
    const code = make();
    const hit = await db.prepare(`SELECT 1 FROM wisaa_live_sessions WHERE ${column}=?`).bind(code).first();
    if (!hit) return code;
  }
  throw new WisaaError(503, 'code_space_busy', 'تعذر توليد رمز فريد؛ أعد المحاولة.');
}
const digits = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => String(b % 10)).join('');
const letters = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('');

export async function createLive(db, actor, body, now) {
  const questions = sanitizeQuestions(body.questions);
  const id = newId('live');
  const joinCode = await uniqueCode(db, 'join_code', () => digits(6));
  const displayCode = await uniqueCode(db, 'display_code', () => letters(8));
  await db.prepare(`INSERT INTO wisaa_live_sessions (id, scope_id, owner_id, title, join_code, display_code, display_expires_at, questions_json, current_index, state, revision, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,0,'lobby',1,?,?)`).bind(id, actor.scopeId, actor.teacherId, clip(body.title, 120) || 'جلسة صفية', joinCode, displayCode, now + DISPLAY_TTL_MS, JSON.stringify(questions), now, now).run();
  return teacherView(db, actor, id);
}

async function ownedSession(db, actor, id) {
  const row = await db.prepare('SELECT * FROM wisaa_live_sessions WHERE id=? AND scope_id=? AND owner_id=?').bind(String(id), actor.scopeId, actor.teacherId).first();
  if (!row) throw new WisaaError(404, 'live_not_found', 'الجلسة غير موجودة أو لست مالكها.');
  return row;
}

async function distribution(db, row) {
  const questions = JSON.parse(row.questions_json);
  const {results} = await db.prepare('SELECT question_index qi, answer, COUNT(*) n FROM wisaa_live_answers WHERE session_id=? GROUP BY question_index, answer').bind(row.id).all();
  return questions.map((q, qi) => {
    const counts = q.options.map((_, oi) => (results || []).find(r => r.qi === qi && r.answer === oi)?.n || 0);
    const total = counts.reduce((a, b) => a + b, 0);
    return {index: qi, counts, total, correct: counts[q.answer] || 0};
  });
}

export async function listTeacherLiveSessions(db, actor) {
  const {results} = await db.prepare(`SELECT id, title, join_code, display_code, display_expires_at, current_index, state, revision, created_at, updated_at
    FROM wisaa_live_sessions WHERE scope_id=? AND owner_id=? ORDER BY updated_at DESC LIMIT 20`).bind(actor.scopeId, actor.teacherId).all();
  return (results || []).map(r => ({
    id: r.id, title: r.title, joinCode: r.join_code, displayCode: r.display_code,
    displayExpiresAt: r.display_expires_at, currentIndex: r.current_index,
    state: r.state, revision: r.revision, createdAt: r.created_at, updatedAt: r.updated_at,
  }));
}

export async function teacherView(db, actor, id) {
  const row = await ownedSession(db, actor, id);
  const questions = JSON.parse(row.questions_json);
  const participants = await db.prepare('SELECT COUNT(*) n FROM wisaa_live_participants WHERE session_id=?').bind(row.id).first();
  return {
    id: row.id, title: row.title, state: row.state, revision: row.revision, currentIndex: row.current_index,
    joinCode: row.join_code, displayCode: row.display_code, displayExpiresAt: row.display_expires_at,
    questions, participants: participants?.n || 0, results: await distribution(db, row),
  };
}

export async function controlLive(db, actor, id, body, now) {
  const row = await ownedSession(db, actor, id);
  const questions = JSON.parse(row.questions_json);
  const action = String(body.action || '');
  if (Number(body.expectedRevision) !== row.revision) throw new WisaaError(409, 'stale_revision', 'تغيّرت حالة الجلسة من جهاز آخر؛ حدّث لوحة التحكم.', {revision: row.revision});
  if (row.state === 'ended') throw new WisaaError(409, 'live_ended', 'انتهت الجلسة.');
  let state = row.state, index = row.current_index, displayExpires = row.display_expires_at;
  if (action === 'start') state = 'live';
  else if (action === 'next') index = Math.min(questions.length - 1, index + 1);
  else if (action === 'prev') index = Math.max(0, index - 1);
  else if (action === 'end') state = 'ended';
  else if (action === 'renew_display') displayExpires = now + DISPLAY_TTL_MS;
  else throw new WisaaError(400, 'unknown_action', 'إجراء غير معروف.');
  const res = await db.prepare('UPDATE wisaa_live_sessions SET state=?, current_index=?, display_expires_at=?, revision=revision+1, updated_at=? WHERE id=? AND revision=?')
    .bind(state, index, displayExpires, now, row.id, row.revision).run();
  if (!res.meta?.changes) throw new WisaaError(409, 'stale_revision', 'تغيّرت حالة الجلسة؛ حدّث لوحة التحكم.');
  return teacherView(db, actor, id);
}

export async function joinLive(db, body, now) {
  const code = String(body.joinCode || '').replace(/\D/g, '');
  const name = clip(body.name, 60);
  if (code.length !== 6) throw new WisaaError(400, 'invalid_join_code', 'رمز الدخول مكون من 6 أرقام.');
  if (name.length < 2) throw new WisaaError(400, 'name_required', 'اكتب اسمك كما يعرفه معلمك.');
  const row = await db.prepare('SELECT id, state, title FROM wisaa_live_sessions WHERE join_code=?').bind(code).first();
  if (!row) throw new WisaaError(404, 'live_not_found', 'رمز الدخول غير صحيح.');
  if (row.state === 'ended') throw new WisaaError(409, 'live_ended', 'انتهت هذه الجلسة.');
  const countRow = await db.prepare('SELECT COUNT(*) n FROM wisaa_live_participants WHERE session_id=?').bind(row.id).first();
  if ((countRow?.n || 0) >= 200) throw new WisaaError(429, 'live_session_full', 'بلغت الجلسة الحد الأقصى للمشاركين (200 طالب).');
  const token = randomToken();
  const participantId = newId('lp');
  await db.prepare('INSERT INTO wisaa_live_participants (id, session_id, display_name, token_hash, joined_at, last_seen_at) VALUES (?,?,?,?,?,?)')
    .bind(participantId, row.id, name, await sha256Hex(token), now, now).run();
  return {sessionId: row.id, title: row.title, participantId, setCookie: cookieHeader(LIVE_COOKIE, token, 6 * 3600)};
}

async function participant(db, request) {
  const token = readCookie(request, LIVE_COOKIE);
  if (!/^[a-f0-9]{64}$/.test(token)) throw new WisaaError(401, 'live_join_required', 'ادخل الجلسة برمز الدخول أولًا.');
  const p = await db.prepare(`SELECT s.*, p.id AS participant_id, p.session_id AS session_id, p.display_name AS name FROM wisaa_live_participants p JOIN wisaa_live_sessions s ON s.id=p.session_id WHERE p.token_hash=?`)
    .bind(await sha256Hex(token)).first();
  if (!p) throw new WisaaError(401, 'live_join_required', 'انتهت مشاركتك؛ ادخل الجلسة مرة أخرى.');
  return {...p, id: p.participant_id};
}

export async function studentState(db, request, now) {
  const p = await participant(db, request);
  if (!p.last_seen_at || now - p.last_seen_at > 30_000) {
    await db.prepare('UPDATE wisaa_live_participants SET last_seen_at=? WHERE id=?').bind(now, p.id).run();
  }
  const questions = JSON.parse(p.questions_json);
  const q = questions[p.current_index];
  const mine = await db.prepare('SELECT answer FROM wisaa_live_answers WHERE session_id=? AND participant_id=? AND question_index=?').bind(p.session_id, p.id, p.current_index).first();
  return {
    sessionId: p.session_id, title: p.title, state: p.state, revision: p.revision, name: p.name,
    question: p.state === 'live' && q ? {index: p.current_index, total: questions.length, stem: q.stem, options: q.options} : null,
    myAnswer: mine ? mine.answer : null,
  };
}

export async function answerLive(db, request, body, now) {
  const p = await participant(db, request);
  if (p.state !== 'live') throw new WisaaError(409, p.state === 'ended' ? 'live_ended' : 'live_not_started', p.state === 'ended' ? 'انتهت الجلسة؛ لم تُسجل الإجابة.' : 'لم يبدأ المعلم السؤال بعد.');
  const qi = Number(body.questionIndex);
  if (qi !== p.current_index) throw new WisaaError(409, 'question_closed', 'انتقل المعلم إلى سؤال آخر؛ حدّث الشاشة.');
  const questions = JSON.parse(p.questions_json);
  const answer = Number(body.answer);
  if (!Number.isInteger(answer) || answer < 0 || answer >= questions[qi].options.length) throw new WisaaError(400, 'invalid_answer', 'اختر أحد الخيارات.');
  const res = await db.prepare('INSERT INTO wisaa_live_answers (session_id, participant_id, question_index, answer, is_correct, answered_at) VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING')
    .bind(p.session_id, p.id, qi, answer, answer === questions[qi].answer ? 1 : 0, now).run();
  return {accepted: Boolean(res.meta?.changes), duplicate: !res.meta?.changes};
}

export async function displayView(db, code, now) {
  const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const row = await db.prepare('SELECT * FROM wisaa_live_sessions WHERE display_code=?').bind(clean).first();
  if (!row || row.display_expires_at < now) throw new WisaaError(404, 'display_code_invalid', 'رمز ربط الشاشة غير صحيح أو انتهت صلاحيته؛ اطلب من المعلم تجديده.');
  const questions = JSON.parse(row.questions_json);
  const q = questions[row.current_index];
  const dist = (await distribution(db, row))[row.current_index];
  const participants = await db.prepare('SELECT COUNT(*) n FROM wisaa_live_participants WHERE session_id=?').bind(row.id).first();
  // Aggregate only: no participant names are ever returned to the display surface.
  return {title: row.title, state: row.state, revision: row.revision, joinCode: row.join_code, participants: participants?.n || 0,
    question: q && row.state !== 'lobby' ? {index: row.current_index, total: questions.length, stem: q.stem, options: q.options, counts: dist.counts, answered: dist.total} : null};
}
