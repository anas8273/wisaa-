// Deterministic Grading Engine: Electronic, OMR 60-Answer Strip, Mixed Grading, and Rubric Essay Audit
// Strictly enforces Section 10 & Section 22 rules.
// Every gradeResponse() result carries gradingMode:
//   'deterministic' — scored by a fixed rule (key equality, numeric tolerance, map/sequence comparison, path outcome);
//   'manual'        — requires human judgement (rubric / teacher check); never auto-scored (earnedPoints null);
//   'composite'     — sum of independently graded sub-questions (each sub-result keeps its own gradingMode).

import { normalizeArabicDigits } from './analytics-engine.mjs';
import {parseQuestionNumber, normalizeQuestionDigits, inspectQuestionRubric} from './question-plan.mjs';
import {
  optionKeyIndex, OPTION_TYPES, MAP_TYPES, SEQUENCE_TYPES, COMPOSITE_TYPES, NUMERIC_TYPES, TEXT_TYPES,
  MANUAL_RUBRIC_TYPES, TEACHER_CHECK_TYPES, PATH_TYPES,
} from './content-engine.mjs';

const round2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

function isEmptyResponse(response) {
  if (response === undefined || response === null || (typeof response === 'string' && !response.trim())) return true;
  if (Array.isArray(response) && response.length === 0) return true;
  if (isPlainObject(response) && Object.keys(response).length === 0) return true;
  return false;
}

function normalizeOptionChoice(question, value) {
  const s = String(value ?? '').trim();
  // A missing label must never select the first image option.
  if (!s || typeof value === 'object') return '';
  const opts = Array.isArray(question?.options)
    ? question.options.map((o, i) => ({id:o?.id ?? `opt_${i + 1}`, text:o?.text ?? o?.label ?? o}))
    : [];
  if (!opts.length) return s;
  const hit = opts.find(o => String(o.id).trim() === s) || opts.find(o => String(o.text ?? '').trim() === s);
  return hit ? String(hit.id).trim() : s;
}
function optionEquals(question, response, key) {
  if (Array.isArray(response) || isPlainObject(response)) return false;
  const opts = question.options || [];
  if (!opts.length) return key != null && String(response).trim() === String(key).trim();
  const index = optionKeyIndex(question.type, key, opts);
  if (index < 0) return false;
  const correctId = String(opts[index]?.id ?? `opt_${index + 1}`).trim();
  return normalizeOptionChoice(question, response) === correctId;
}

function gradeMap(question, response, policy, base) {
  const key = question.answerKey;
  if (!isPlainObject(key)) return { ...base, status: 'invalid_question', earnedPoints: 0, isCorrect: false, reason: 'map_key_not_object' };
  if (!isPlainObject(response)) return { ...base, status: 'graded', earnedPoints: 0, isCorrect: false, reason: 'response_not_object_map' };
  const pairs = Object.keys(key);
  const perPair = pairs.map(p => ({ item: p, expected: key[p], given: response[p] ?? null, correct: response[p] !== undefined && String(response[p]) === String(key[p]) }));
  const hits = perPair.filter(p => p.correct).length;
  const exact = hits === pairs.length;
  const partial = policy.partialCredit === true;
  return {
    ...base, status: 'graded', scoringType: partial ? 'partial_per_pair' : 'binary',
    earnedPoints: partial ? round2((hits / pairs.length) * base.maxPoints) : (exact ? base.maxPoints : 0),
    isCorrect: exact, correctPairs: hits, totalPairs: pairs.length, perPair,
  };
}

function gradeSequence(question, response, policy, base) {
  const key = Array.isArray(question.answerKey) ? question.answerKey.map(String) : null;
  if (!key) return { ...base, status: 'invalid_question', earnedPoints: 0, isCorrect: false, reason: 'sequence_key_not_array' };
  const resp = Array.isArray(response) ? response.map(String) : (typeof response === 'string' ? response.trim().split(/\s+/) : null);
  if (!resp) return { ...base, status: 'graded', earnedPoints: 0, isCorrect: false, reason: 'response_not_sequence' };
  const exact = resp.length === key.length && resp.every((v, i) => v === key[i]);
  if (exact || policy.adjacentPairCredit !== true) {
    return { ...base, status: 'graded', scoringType: 'exact_sequence', earnedPoints: exact ? base.maxPoints : 0, isCorrect: exact };
  }
  // A response may be incomplete, but cannot invent or repeat sequence members
  // beyond their multiplicity in the key. Count each expected adjacent pair once.
  const remainingItems = new Map();
  for (const value of key) remainingItems.set(value, (remainingItems.get(value) || 0) + 1);
  for (const value of resp) {
    const left = remainingItems.get(value) || 0;
    if (!left) return {...base, status: 'graded', scoringType: 'adjacent_pair_partial', earnedPoints: 0, isCorrect: false, reason: 'invalid_sequence_members'};
    remainingItems.set(value, left - 1);
  }
  const keyPairs = new Map();
  for (let i = 1; i < key.length; i++) {
    const pair = JSON.stringify([key[i - 1], key[i]]);
    keyPairs.set(pair, (keyPairs.get(pair) || 0) + 1);
  }
  let pairHits = 0;
  for (let i = 1; i < resp.length; i++) {
    const pair = JSON.stringify([resp[i - 1], resp[i]]);
    const remaining = keyPairs.get(pair) || 0;
    if (remaining > 0) { pairHits++; keyPairs.set(pair, remaining - 1); }
  }
  const totalPairs = Math.max(0, key.length - 1);
  return {
    ...base, status: 'graded', scoringType: 'adjacent_pair_partial',
    earnedPoints: totalPairs ? round2(Math.min(base.maxPoints, (pairHits / totalPairs) * base.maxPoints)) : 0,
    isCorrect: false, correctAdjacentPairs: pairHits, totalAdjacentPairs: totalPairs,
  };
}

// Called only after parseQuestionNumber accepted its bounded numeric grammar.
// Compare exact rational values without scale-dependent floating point slack.
function ratio(input) {
  const value = normalizeQuestionDigits(input).trim();
  const mixed = /^([+-]?\d+)\s*(?:و\s*|\s+)(\d+)\s*\/\s*(\d+)$/.exec(value);
  if (mixed) {
    const d = BigInt(mixed[3]);
    return [BigInt(mixed[1])*d + BigInt(mixed[2])*(value[0] === '-' ? -1n : 1n),d];
  }
  function decimal(raw) {
    const [whole, part = ''] = raw.trim().split('.');
    return [BigInt(whole + part), 10n ** BigInt(part.length)];
  }
  const [x,y='1'] = value.split('/');
  const [a,b] = decimal(x), [c,d] = decimal(y);
  return c < 0n ? [-a*d,-b*c] : [a*d,b*c];
}

function gradeNumeric(question, response, policy, base) {
  const type = question.type;
  let respNum, rawResponse;
  let respUnit = '';
  const expectedNum = parseQuestionNumber(question.answerKey);
  const tolerance = parseQuestionNumber(question.tolerance ?? policy.numericTolerance ?? 0);
  const expectedUnit = String(question.unit || '').trim();
  if (expectedNum === null || tolerance === null || tolerance < 0) return { ...base, status: 'invalid_question', earnedPoints: 0, isCorrect: false, reason: 'numeric_key_or_tolerance_invalid' };
  if (type === 'color_quantity' && Array.isArray(response)) {
    respNum = new Set(response.map(String)).size; // colored cell ids
  } else {
    let numberText = normalizeQuestionDigits(response).trim();
    if (expectedUnit && numberText.endsWith(expectedUnit)) {
      respUnit = expectedUnit;
      numberText = numberText.slice(0, -expectedUnit.length).trim();
    }
    rawResponse = numberText;
    respNum = parseQuestionNumber(numberText);
    if (respNum === null) return { ...base, status: 'graded', earnedPoints: 0, isCorrect: false, reason: 'non_numeric_response' };
  }
  if (expectedUnit && policy.requireUnit !== false && respUnit !== expectedUnit) {
    return { ...base, status: 'graded', earnedPoints: 0, isCorrect: false, reason: 'unit_mismatch' };
  }
  const [a,b] = ratio(rawResponse ?? respNum), [c,d] = ratio(question.answerKey);
  const [t,u] = ratio(question.tolerance ?? policy.numericTolerance ?? 0);
  const delta = a*d - c*b;
  const ok = (delta < 0n ? -delta : delta) * u <= t*b*d;
  return { ...base, status: 'graded', scoringType: 'numeric_tolerance', tolerance, earnedPoints: ok ? base.maxPoints : 0, isCorrect: ok };
}

function gradeComposite(question, response, policy, base) {
  const subs = Array.isArray(question.subQuestions) ? question.subQuestions : [];
  if (!subs.length) return { ...base, status: 'invalid_question', earnedPoints: 0, isCorrect: false, reason: 'composite_without_sub_questions' };
  const answers = isPlainObject(response) ? response : {};
  const subResults = subs.map(sq => ({ subQuestionId: sq.id, ...gradeResponse({ ...sq, type: sq.type || 'mcq' }, answers[sq.id], policy) }));
  const maxPoints = subResults.reduce((s, r) => s + r.maxPoints, 0);
  const pending = subResults.filter(r => r.gradingMode === 'manual');
  const earned = subResults.reduce((s, r) => s + (Number(r.earnedPoints) || 0), 0);
  return {
    ...base, maxPoints, status: pending.length ? 'partially_pending_manual' : 'graded', scoringType: 'sum_of_sub_questions',
    earnedPoints: pending.length ? null : round2(earned), provisionalEarnedPoints: round2(earned),
    isCorrect: pending.length ? null : subResults.every(r => r.isCorrect === true), subResults,
  };
}

function gradePath(question, response, base) {
  const nodes = isPlainObject(question.nodes) ? question.nodes : null;
  const acceptable = new Set((Array.isArray(question.answerKey) ? question.answerKey : [question.answerKey]).filter(v => v != null).map(String));
  if (!nodes || !acceptable.size) return { ...base, status: 'invalid_question', earnedPoints: 0, isCorrect: false, reason: 'branching_story_without_nodes_or_key' };
  const path = Array.isArray(response) ? response.map(String) : [String(response)];
  const start = String(question.startNode || 'start');
  if (path.length > 1) {
    if (path[0] !== start) return { ...base, status: 'graded', earnedPoints: 0, isCorrect: false, reason: 'path_must_begin_at_start', path };
    for (let i = 1; i < path.length; i++) {
      const prev = nodes[path[i - 1]];
      const allowed = (prev?.choices || []).map(c => String(c.next));
      if (!allowed.includes(path[i])) return { ...base, status: 'graded', earnedPoints: 0, isCorrect: false, reason: 'invalid_transition', at: i, path };
    }
  }
  const end = path[path.length - 1];
  const endNode = nodes[end];
  if (!endNode) return { ...base, status: 'graded', earnedPoints: 0, isCorrect: false, reason: 'unknown_node', path };
  if (!endNode.terminal) return { ...base, status: 'incomplete_path', earnedPoints: 0, isCorrect: false, reason: 'path_not_terminal', path };
  const ok = acceptable.has(end);
  return { ...base, status: 'graded', scoringType: 'path_outcome', earnedPoints: ok ? base.maxPoints : 0, isCorrect: ok, terminalNode: end, outcome: endNode.outcome || null, path };
}

export function gradeResponse(question, response, policy = {}) {
  const maxPoints = round2(Number(question?.points ?? 1));
  const policyVersion = policy.policyVersion || 'wisaa-grading-v1.1';
  const type = question?.type || 'mcq';
  const manual = MANUAL_RUBRIC_TYPES.includes(type) || TEACHER_CHECK_TYPES.includes(type);
  const composite = COMPOSITE_TYPES.includes(type);
  const gradingMode = manual ? 'manual' : composite ? 'composite' : 'deterministic';
  const base = { maxPoints, policyVersion, gradingMode, type };

  if (isEmptyResponse(response)) {
    const maxAll = composite && Array.isArray(question?.subQuestions)
      ? round2(question.subQuestions.reduce((s, sq) => s + Number(sq.points ?? 1), 0)) : maxPoints;
    return { ...base, maxPoints: maxAll, status: 'omitted', earnedPoints: 0, isCorrect: false };
  }

  if (OPTION_TYPES.includes(type) && type !== 'multi_select') {
    const ok = optionEquals(question, response, question.answerKey);
    return { ...base, status: 'graded', scoringType: 'key_equality', earnedPoints: ok ? maxPoints : 0, isCorrect: ok };
  }

  if (type === 'multi_select') {
    const rawExpected = Array.isArray(question.answerKey) ? question.answerKey : [question.answerKey];
    const expected = new Set(rawExpected.filter(v => !isEmptyResponse(v)).map(v => normalizeOptionChoice(question, v)).filter(Boolean));
    const rawChosen = Array.isArray(response) ? response : [response];
    const chosen = new Set(rawChosen.filter(v => !isEmptyResponse(v)).map(v => normalizeOptionChoice(question, v)));
    if (!chosen.size) return { ...base, status: 'omitted', earnedPoints: 0, isCorrect: false };
    let correctHits = 0;
    let wrongHits = 0;
    for (const c of chosen) {
      if (expected.has(c)) correctHits++;
      else wrongHits++;
    }
    const totalOptions = Array.isArray(question.options) ? question.options.length : 0;
    const allOptionsSelected = totalOptions > 0 && chosen.size >= totalOptions && expected.size < totalOptions;
    const exact = expected.size > 0 && correctHits === expected.size && wrongHits === 0;
    const exactOnly = policy.scoringMode === 'exact' || question.scoringMode === 'exact' || policy.partialCredit === false;
    if (exact) {
      return { ...base, status: 'graded', scoringType: exactOnly ? 'exact' : 'partial', earnedPoints: maxPoints, isCorrect: true };
    }
    if (allOptionsSelected || wrongHits > 0 || exactOnly || expected.size === 0) {
      return { ...base, status: 'graded', scoringType: exactOnly ? 'exact' : 'partial', earnedPoints: 0, isCorrect: false };
    }
    return {
      ...base,
      status: 'graded',
      scoringType: 'partial',
      earnedPoints: round2((correctHits / expected.size) * maxPoints),
      isCorrect: false,
    };
  }

  if (NUMERIC_TYPES.includes(type)) return gradeNumeric(question, response, policy, base);

  if (TEXT_TYPES.includes(type)) {
    // Only normalize outer whitespace & Arabic-Indic digits; NEVER erase linguistic differences that change meaning!
    const clean = s => normalizeArabicDigits(String(s).normalize('NFC').trim()).replace(/\s+/g, ' ');
    const accepted = Array.isArray(question.acceptedAnswers) && question.acceptedAnswers.length ? question.acceptedAnswers : [question.answerKey];
    const ok = accepted.some(a => clean(a) === clean(response));
    return { ...base, status: 'graded', scoringType: 'accepted_answers', earnedPoints: ok ? maxPoints : 0, isCorrect: ok };
  }

  if (MAP_TYPES.includes(type)) return gradeMap(question, response, policy, base);
  if (SEQUENCE_TYPES.includes(type)) return gradeSequence(question, response, policy, base);
  if (composite) return gradeComposite(question, response, policy, base);
  if (PATH_TYPES.includes(type)) return gradePath(question, response, base);

  if (MANUAL_RUBRIC_TYPES.includes(type)) {
    const rubricMax = inspectQuestionRubric(question).total ?? null;
    return {
      ...base,
      status: 'pending_manual_rubric',
      earnedPoints: null,
      isCorrect: null,
      rubricMax,
      noteAr: 'يتطلب هذا السؤال تصحيحًا يدويًا وفق سلم التقدير؛ لا يُعدّ قراءة درجة المعلم فهمًا آليًا للإجابة المقالية.',
    };
  }

  if (TEACHER_CHECK_TYPES.includes(type)) {
    return {
      ...base,
      status: 'pending_teacher_check',
      earnedPoints: null,
      isCorrect: null,
      noteAr: 'تتبع الحرف يُقيَّم بملاحظة المعلم (اتجاه الخط وتسلسله)؛ لا تُمنح درجة آلية.',
    };
  }

  // Unknown type: refuse to guess a score (no silent JSON-equality fallback).
  return { ...base, gradingMode: 'manual', status: 'unsupported_type', earnedPoints: null, isCorrect: null, reason: 'unknown_question_type' };
}

/**
 * Processes an OMR 60-answer strip + optional mixed-grading teacher written marks.
 * - Detects answer-key sheet uploaded as a student sheet (prevents recording key as student).
 * - Detects version/form mismatch.
 * - Detects duplicate upload via idempotent sheetFingerprint.
 * - Flags blank, multiple marks, or low confidence marks for explicit review (never silent 0!).
 */
export function processOmrStrip(stripInput, formAnswerKey, options = {}) {
  const existingFingerprints = options.existingFingerprints instanceof Set ? options.existingFingerprints : new Set();
  const maxCapacity = 60;

  if (!stripInput || !formAnswerKey) {
    return { ok: false, error: 'missing_strip_or_key' };
  }

  if (stripInput.isAnswerKeySheet === true || stripInput.studentId === '__ANSWER_KEY__') {
    return {
      ok: false,
      blockedReason: 'key_sheet_detected',
      messageAr: 'تم اكتشاف أن هذه الورقة هي ورقة مفتاح الإجابة؛ مُنع تسجيلها كطالب.',
    };
  }

  if (!stripInput.formId && formAnswerKey.formId) {
    return {
      ok: false,
      blockedReason: 'form_id_missing',
      messageAr: `لا تحمل الورقة رمز النموذج، والمفتاح النشط يخص (${formAnswerKey.formId}). أدخل رمز النموذج أو أعد مسح الورقة قبل التصحيح.`,
    };
  }

  if (stripInput.formId && formAnswerKey.formId && stripInput.formId !== formAnswerKey.formId) {
    return {
      ok: false,
      blockedReason: 'form_version_mismatch',
      messageAr: `تعارض إصدار النموذج: الورقة تخص (${stripInput.formId}) بينما المفتاح النشط يخص (${formAnswerKey.formId}).`,
    };
  }

  const fingerprint = stripInput.sheetFingerprint || `${stripInput.formId || 'form'}:${stripInput.studentId || 'anon'}:${stripInput.pageHash || ''}`;
  if ((stripInput.sheetFingerprint || stripInput.pageHash) && existingFingerprints.has(fingerprint)) {
    return {
      ok: true,
      idempotentDuplicate: true,
      fingerprint,
      messageAr: 'تم رفع هذه الورقة سابقًا؛ لم تُنشأ نتيجة مكررة.',
    };
  }

  // Items flagged bubble:false (multi-form builder: non-option / multi-answer types) are graded outside the strip.
  const keyItems = Array.isArray(formAnswerKey.answerKey)
    ? formAnswerKey.answerKey.filter(k => k.bubble !== false).slice(0, maxCapacity)
    : [];
  const marks = Array.isArray(stripInput.marks) ? stripInput.marks : [];
  const markBySlot = new Map(marks.map(m => [Number(m.slot), m]));

  const needsReview = [];
  const gradedSlots = [];
  let objectiveEarned = 0;
  let objectivePossible = 0;

  for (const k of keyItems) {
    const slot = Number(k.bubbleSlot ?? k.slot);
    const pts = Number(k.points ?? 1);
    objectivePossible += pts;
    const m = markBySlot.get(slot);

    if (!m || !m.selected || (Array.isArray(m.selected) && m.selected.length === 0)) {
      needsReview.push({ slot, questionId: k.questionId, issue: 'blank_bubble', messageAr: `السؤال ${slot}: خانة فارغة أو تظليل غير مقروء — يلزم التحقق قبل الاعتماد.` });
      gradedSlots.push({ slot, questionId: k.questionId, status: 'needs_review', earnedPoints: null, maxPoints: pts });
      continue;
    }

    if (Array.isArray(m.selected) && m.selected.length > 1) {
      needsReview.push({ slot, questionId: k.questionId, issue: 'multiple_marks', selected: m.selected, messageAr: `السؤال ${slot}: تظليل متعدد (${m.selected.join('، ')}) — يلزم مراجعة المعلم.` });
      gradedSlots.push({ slot, questionId: k.questionId, status: 'needs_review', earnedPoints: null, maxPoints: pts });
      continue;
    }

    if (Number.isFinite(m.confidence) && m.confidence < (options.minConfidence ?? 0.75)) {
      const detail = m.status === 'weak_second' ? 'partial_erasure' : (m.status === 'weak' ? 'faint_mark' : 'low_confidence');
      needsReview.push({ slot, questionId: k.questionId, issue: 'low_confidence', detail, confidence: m.confidence, messageAr: `السؤال ${slot}: تظليل ضعيف أو أثر ممحاة (ثقة ${Math.round(m.confidence * 100)}%) — يلزم تأكيد.` });
      gradedSlots.push({ slot, questionId: k.questionId, status: 'needs_review', earnedPoints: null, maxPoints: pts });
      continue;
    }

    const chosen = Array.isArray(m.selected) ? m.selected[0] : m.selected;
    const target = k.correctSlotLetter ?? k.correctOptionId;
    const isCorrect = target != null && String(chosen) === String(target);
    const earned = isCorrect ? pts : 0;
    objectiveEarned += earned;
    gradedSlots.push({ slot, questionId: k.questionId, status: 'graded', chosen, isCorrect, earnedPoints: earned, maxPoints: pts });
  }

  // Mixed grading: teacher-marked written scores read from strip
  let writtenEarned = 0;
  let writtenPossible = 0;
  const writtenMarks = Array.isArray(stripInput.teacherWrittenMarks) ? stripInput.teacherWrittenMarks : [];
  for (const wm of writtenMarks) {
    const maxW = Number(wm.maxPoints ?? 0);
    // null / undefined / '' / non-numeric must NOT silently become 0 (Number(null) === 0).
    const rawW = wm.earnedPoints;
    const earnedW = (typeof rawW === 'number' || (typeof rawW === 'string' && rawW.trim() !== '')) ? Number(rawW) : NaN;
    writtenPossible += maxW;
    if (!Number.isFinite(earnedW) || earnedW < 0 || earnedW > maxW) {
      needsReview.push({ writtenItemId: wm.id, issue: 'invalid_written_mark', messageAr: `درجة السؤال الكتابي (${wm.id}) خارج النطاق (0..${maxW}) وتحتاج مراجعة.` });
    } else {
      writtenEarned += earnedW;
    }
  }

  return {
    ok: true,
    idempotentDuplicate: false,
    fingerprint,
    studentId: stripInput.studentId || null,
    formId: formAnswerKey.formId || null,
    capacityTested: maxCapacity,
    processedObjectiveCount: keyItems.length,
    processedWrittenCount: writtenMarks.length,
    status: needsReview.length > 0 ? 'pending_teacher_review' : 'ready_for_approval',
    objectiveEarned,
    objectivePossible,
    writtenEarned,
    writtenPossible,
    totalEarned: needsReview.length > 0 ? null : (objectiveEarned + writtenEarned),
    totalPossible: objectivePossible + writtenPossible,
    mixedGradingNoticeAr: writtenMarks.length > 0 ? 'التصحيح المختلط يقرأ الدرجة التي وضعها المعلم للأسئلة الكتابية ولا يدّعي فهمًا آليًا للإجابة المقالية.' : null,
    needsReview,
    gradedSlots,
  };
}

/**
 * Applies a manual or rubric-assisted grade change with an immutable before/after audit log.
 */
export function applyRubricGrade(submission, rubricScores, actor, reason = '') {
  const beforeScore = submission?.totalEarned ?? null;
  const criteria = Array.isArray(rubricScores) ? rubricScores : [];
  if (!criteria.length) return {ok:false,error:'rubric_criterion_invalid'};
  let afterScore = 0;
  let maxScore = 0;
  const names = new Set();
  for (const c of criteria) {
    const name = typeof c?.name === 'string' ? c.name.normalize('NFC').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().replace(/\s+/g, ' ').toLowerCase() : '';
    if (!name || names.has(name)) {
      return { ok: false, error: 'rubric_criterion_invalid' };
    }
    names.add(name);
    const earned = parseQuestionNumber(c.earned);
    const max = parseQuestionNumber(c.max);
    if (earned === null || max === null || max <= 0 || earned < 0 || earned > max) {
      return { ok: false, error: 'rubric_criterion_out_of_range', criterion: c.name };
    }
    afterScore += earned;
    maxScore += max;
  }

  const finalAfter = round2(afterScore);
  const finalMax = round2(maxScore);
  if (finalMax <= 0 || (submission?.totalPossible != null && parseQuestionNumber(submission.totalPossible) !== finalMax)) return {ok:false,error:'rubric_total_mismatch'};
  const nowIso = new Date().toISOString();
  const actorId = actor || 'teacher';
  const auditEntry = {
    at: nowIso,
    timestamp: nowIso,
    actor: actorId,
    actorId,
    reason: reason || 'اعتماد سلم التقدير',
    beforeScore,
    oldScore: beforeScore,
    afterScore: finalAfter,
    newScore: finalAfter,
    maxScore: finalMax,
    criteria,
    policyVersion: submission?.policyVersion || 'wisaa-rubric-v1.0',
  };

  return {
    ok: true,
    totalEarned: finalAfter,
    totalPossible: finalMax,
    status: 'graded_approved',
    auditTrail: [...(submission?.auditTrail || []), auditEntry],
  };
}

export function summarizeRekeyImpact(totalEvaluated, affectedList = []) {
  const list = Array.isArray(affectedList) ? affectedList : [];
  let increasedCount = 0, decreasedCount = 0, unchangedScoreCount = 0, totalIncrease = 0, totalDecrease = 0, netDelta = 0;
  for (const r of list) {
    const d = Number(r?.delta);
    if (!Number.isFinite(d) || !d) unchangedScoreCount++;
    else { if (d > 0) { increasedCount++; totalIncrease += d; } else { decreasedCount++; totalDecrease += d; } netDelta += d; }
  }
  const totalSubmissions = Math.max(list.length, Math.max(0, Math.trunc(Number(totalEvaluated) || 0)));
  return { totalSubmissions, affectedCount: list.length, unaffectedCount: Math.max(0, totalSubmissions - list.length), increasedCount, decreasedCount, unchangedScoreCount, totalIncrease: round2(totalIncrease), totalDecrease: round2(totalDecrease), netDelta: round2(netDelta) };
}
