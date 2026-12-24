// Deterministic Grading Engine: Electronic, OMR 60-Answer Strip, Mixed Grading, and Rubric Essay Audit
// Strictly enforces Section 10 & Section 22 rules.
// Every gradeResponse() result carries gradingMode:
//   'deterministic' — scored by a fixed rule (key equality, numeric tolerance, map/sequence comparison, path outcome);
//   'manual'        — requires human judgement (rubric / teacher check); never auto-scored (earnedPoints null);
//   'composite'     — sum of independently graded sub-questions (each sub-result keeps its own gradingMode).

import { normalizeArabicDigits } from './analytics-engine.mjs';
import {
  OPTION_TYPES, MAP_TYPES, SEQUENCE_TYPES, COMPOSITE_TYPES, NUMERIC_TYPES, TEXT_TYPES,
  MANUAL_RUBRIC_TYPES, TEACHER_CHECK_TYPES, PATH_TYPES,
} from './content-engine.mjs';

const round2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const OMR_MANUAL_TYPES = new Set([...MANUAL_RUBRIC_TYPES, ...TEACHER_CHECK_TYPES, 'written', 'oral', 'practical']);
const OMR_TF_T = new Set('0,أ,ا,a,t,true,ص,صح,صواب,opt_1'.split(','));
const OMR_TF_F = new Set('1,ب,b,f,false,خ,خطأ,خطا,opt_2'.split(','));
export const OMR_TF_LEGEND = Object.freeze({trueIndex: 0, falseIndex: 1, trueCode: 'ص', falseCode: 'خ', trueEn: 'T', falseEn: 'F', trueBubble: 'أ', falseBubble: 'ب'});
const parseOmrTf = v => (v === true || v === 0 || OMR_TF_T.has(String(v ?? '').trim().toLowerCase()))
  ? {index: 0, code: 'ص', codeEn: 'T', bubble: 'أ'}
  : (v === false || v === 1 || OMR_TF_F.has(String(v ?? '').trim().toLowerCase()))
    ? {index: 1, code: 'خ', codeEn: 'F', bubble: 'ب'}
    : null;

function isEmptyResponse(response) {
  if (response === undefined || response === null || response === '') return true;
  if (Array.isArray(response) && response.length === 0) return true;
  if (isPlainObject(response) && Object.keys(response).length === 0) return true;
  return false;
}

function normalizeOptionChoice(question, value) {
  const s = String(value ?? '').trim();
  const opts = Array.isArray(question?.options)
    ? question.options.map((o, i) => (typeof o === 'string' ? { id: `opt_${i + 1}`, text: o } : o))
    : [];
  if (!opts.length) return s;
  const hit = opts.find(o => String(o.id).trim() === s) || opts.find(o => String(o.text ?? '').trim() === s);
  return hit ? String(hit.id).trim() : s;
}
function optionEquals(question, response, key) {
  const r = String(response).trim();
  const k = String(key).trim();
  if (r === k) return true;
  const opts = Array.isArray(question.options) ? question.options.map((o, i) => (typeof o === 'string' ? { id: `opt_${i + 1}`, text: o } : o)) : [];
  const keyOpt = opts.find(o => o.id === k) || opts.find(o => String(o.text).trim() === k);
  if (!keyOpt) return false;
  return r === keyOpt.id || r === String(keyOpt.text).trim();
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
  const keyPairs = new Set(key.slice(1).map((v, i) => `${key[i]}\u0000${v}`));
  let pairHits = 0;
  for (let i = 1; i < resp.length; i++) if (keyPairs.has(`${resp[i - 1]}\u0000${resp[i]}`)) pairHits++;
  return {
    ...base, status: 'graded', scoringType: 'adjacent_pair_partial',
    earnedPoints: round2((pairHits / keyPairs.size) * base.maxPoints), isCorrect: false, correctAdjacentPairs: pairHits, totalAdjacentPairs: keyPairs.size,
  };
}

function gradeNumeric(question, response, policy, base) {
  const type = question.type;
  let respNum;
  let respUnit = '';
  if (type === 'color_quantity' && Array.isArray(response)) {
    respNum = new Set(response.map(String)).size; // colored cell ids
  } else {
    const normResp = normalizeArabicDigits(String(response).trim()).replace('٫', '.');
    const m = /^([+-]?\d+(?:\.\d+)?)\s*(.*)$/.exec(normResp);
    if (!m) return { ...base, status: 'graded', earnedPoints: 0, isCorrect: false, reason: 'non_numeric_response' };
    respNum = Number(m[1]);
    respUnit = (m[2] || '').trim();
  }
  const expectedNum = Number(normalizeArabicDigits(String(question.answerKey)));
  const tolerance = Number(question.tolerance ?? policy.numericTolerance ?? 0);
  const expectedUnit = String(question.unit || '').trim();
  if (expectedUnit && policy.requireUnit !== false && respUnit !== expectedUnit) {
    return { ...base, status: 'graded', earnedPoints: 0, isCorrect: false, reason: 'unit_mismatch' };
  }
  const ok = Number.isFinite(respNum) && Number.isFinite(expectedNum) && Math.abs(respNum - expectedNum) <= tolerance;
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
    const expected = new Set(rawExpected.filter(v => v !== null && v !== undefined && v !== '').map(v => normalizeOptionChoice(question, v)));
    const rawChosen = Array.isArray(response) ? response : [response];
    const chosen = new Set(rawChosen.filter(v => v !== null && v !== undefined && v !== '').map(v => normalizeOptionChoice(question, v)));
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
    const clean = s => normalizeArabicDigits(String(s).trim()).replace(/\s+/g, ' ');
    const accepted = Array.isArray(question.acceptedAnswers) && question.acceptedAnswers.length ? question.acceptedAnswers : [question.answerKey];
    const ok = accepted.some(a => clean(a) === clean(response));
    return { ...base, status: 'graded', scoringType: 'accepted_answers', earnedPoints: ok ? maxPoints : 0, isCorrect: ok };
  }

  if (MAP_TYPES.includes(type)) return gradeMap(question, response, policy, base);
  if (SEQUENCE_TYPES.includes(type)) return gradeSequence(question, response, policy, base);
  if (composite) return gradeComposite(question, response, policy, base);
  if (PATH_TYPES.includes(type)) return gradePath(question, response, base);

  if (MANUAL_RUBRIC_TYPES.includes(type)) {
    const rubricMax = Array.isArray(question.rubric) ? question.rubric.reduce((s, c) => s + Number(c.max || 0), 0) : null;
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

  // Strictly exclude essay/written/manual items (`bubble:false` or manual type) from automated bubble scoring.
  const rawKeyList = Array.isArray(formAnswerKey.answerKey) ? formAnswerKey.answerKey : [];
  const manualGradingItems = [];
  const keyItems = [];
  for (const k of rawKeyList) {
    const kType = String(k?.type || '').trim().toLowerCase();
    if (k?.bubble === false || k?.manual === true || OMR_MANUAL_TYPES.has(kType)) {
      manualGradingItems.push({
        slot: k?.slot ?? null,
        questionId: k?.questionId || null,
        type: kType || 'essay',
        maxPoints: Number(k?.points ?? 0),
        earnedPoints: null,
        status: 'manual_grading_required',
        excludedFromOmr: true,
        messageAr: `السؤال (${k?.questionId || k?.slot || 'مقالي'}): يُصحَّح يدويًا من المعلم ومستبعد تمامًا من تصحيح التظليل الآلي.`,
      });
    } else if (keyItems.length < maxCapacity) {
      keyItems.push(k);
    }
  }
  const marks = Array.isArray(stripInput.marks) ? stripInput.marks : [];
  const markBySlot = new Map(marks.map(m => [Number(m.slot), m]));

  const needsReview = [];
  const gradedSlots = [];
  let objectiveEarned = 0;
  let objectivePossible = 0;
  const minConf = options.minConfidence ?? 0.75;

  for (const k of keyItems) {
    const slot = Number(k.bubbleSlot ?? k.slot);
    const pts = Number(k.points ?? 1);
    const m = markBySlot.get(slot);

    if (m?.excludedFromOmr === true || m?.status === 'manual_grading_required') {
      manualGradingItems.push({ slot, questionId: k.questionId, type: m.questionType || k.type || 'essay', maxPoints: pts, earnedPoints: null, status: 'manual_grading_required', excludedFromOmr: true, messageAr: `السؤال ${slot}: مستبعد من التظليل الآلي ويتطلب تصحيحًا يدويًا.` });
      gradedSlots.push({ slot, questionId: k.questionId, status: 'manual_grading_required', earnedPoints: null, maxPoints: pts, excludedFromOmr: true });
      continue;
    }

    objectivePossible += pts;

    if (!m || !m.selected || (Array.isArray(m.selected) && m.selected.length === 0)) {
      needsReview.push({ slot, questionId: k.questionId, issue: 'blank_bubble', messageAr: `السؤال ${slot}: خانة فارغة أو تظليل غير مقروء — يلزم التحقق قبل الاعتماد.` });
      gradedSlots.push({ slot, questionId: k.questionId, status: 'needs_review', earnedPoints: null, maxPoints: pts });
      continue;
    }

    if ((Array.isArray(m.selected) && m.selected.length > 1) || m.status === 'multiple') {
      needsReview.push({ slot, questionId: k.questionId, issue: 'multiple_marks', selected: m.selected, messageAr: `السؤال ${slot}: تظليل متعدد (${m.selected.join('، ')}) — يلزم مراجعة المعلم.` });
      gradedSlots.push({ slot, questionId: k.questionId, status: 'needs_review', earnedPoints: null, maxPoints: pts });
      continue;
    }

    if (m.status === 'invalid_tf_option') {
      needsReview.push({ slot, questionId: k.questionId, issue: 'invalid_tf_option', selected: m.selected, messageAr: `السؤال ${slot}: تظليل خارج خيارات صح/خطأ (أ=ص/T، ب=خ/F) — يلزم مراجعة المعلم.` });
      gradedSlots.push({ slot, questionId: k.questionId, status: 'needs_review', earnedPoints: null, maxPoints: pts });
      continue;
    }

    if (m.status === 'weak_second' || m.status === 'weak' || m.status === 'ambiguous' || (Number.isFinite(m.confidence) && m.confidence < minConf)) {
      const detail = m.status === 'weak_second' ? 'partial_erasure' : (m.status === 'weak' ? 'faint_mark' : 'low_confidence');
      const pct = Number.isFinite(m.confidence) ? Math.round(m.confidence * 100) : 0;
      needsReview.push({ slot, questionId: k.questionId, issue: 'low_confidence', detail, confidence: m.confidence ?? null, messageAr: `السؤال ${slot}: تظليل ضعيف أو أثر ممحاة (ثقة ${pct}%) — يلزم تأكيد.` });
      gradedSlots.push({ slot, questionId: k.questionId, status: 'needs_review', earnedPoints: null, maxPoints: pts });
      continue;
    }

    const chosen = Array.isArray(m.selected) ? m.selected[0] : m.selected;
    const isTf = k.type === 'true_false' || k.type === 'tf' || m.questionType === 'true_false';
    if (isTf) {
      const chosenTf = parseOmrTf(chosen);
      const expectedTf = parseOmrTf(k.correctSlotLetter ?? k.answerKey ?? k.correctOptionId);
      if (!chosenTf) {
        needsReview.push({ slot, questionId: k.questionId, issue: 'invalid_tf_option', selected: [chosen], messageAr: `السؤال ${slot}: علامة غير صالحة لسؤال صح/خطأ (${chosen})؛ الترميز الصريح أ=ص/T وب=خ/F.` });
        gradedSlots.push({ slot, questionId: k.questionId, status: 'needs_review', earnedPoints: null, maxPoints: pts });
        continue;
      }
      const isCorrect = Boolean(expectedTf && chosenTf.index === expectedTf.index);
      const earned = isCorrect ? pts : 0;
      objectiveEarned += earned;
      gradedSlots.push({ slot, questionId: k.questionId, questionType: 'true_false', status: 'graded', chosen, tfIndex: chosenTf.index, tfCode: chosenTf.code, tfCodeEn: chosenTf.codeEn, isCorrect, earnedPoints: earned, maxPoints: pts });
      continue;
    }

    const isCorrect = String(chosen) === String(k.correctSlotLetter) || String(chosen) === String(k.correctOptionId);
    const earned = isCorrect ? pts : 0;
    objectiveEarned += earned;
    gradedSlots.push({ slot, questionId: k.questionId, status: 'graded', chosen, isCorrect, earnedPoints: earned, maxPoints: pts });
  }

  // Mixed grading: teacher-marked written scores read from strip
  let writtenEarned = 0;
  let writtenPossible = 0;
  const writtenMarks = Array.isArray(stripInput.teacherWrittenMarks) ? stripInput.teacherWrittenMarks : [];
  const coveredWrittenIds = new Set();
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
      if (wm.id) coveredWrittenIds.add(String(wm.id));
    }
  }
  const uncoveredManualItems = manualGradingItems.filter(it => !it.questionId || !coveredWrittenIds.has(String(it.questionId)));
  const manualGradingRequired = uncoveredManualItems.length > 0;
  const needsManualReview = needsReview.length > 0 || manualGradingRequired;
  const manualPossibleExtra = uncoveredManualItems.reduce((s, it) => s + (Number(it.maxPoints) || 0), 0);

  return {
    ok: true,
    idempotentDuplicate: false,
    fingerprint,
    studentId: stripInput.studentId || null,
    formId: formAnswerKey.formId || null,
    capacityTested: maxCapacity,
    processedObjectiveCount: keyItems.length,
    processedWrittenCount: writtenMarks.length,
    status: needsReview.length > 0 ? 'pending_teacher_review' : (manualGradingRequired ? 'manual_grading_required' : 'ready_for_approval'),
    needsManualReview,
    autoApproved: !needsManualReview,
    manualGradingRequired,
    manualGradingItems,
    tfCoding: OMR_TF_LEGEND,
    objectiveEarned,
    objectivePossible,
    writtenEarned,
    writtenPossible,
    totalEarned: needsManualReview ? null : (objectiveEarned + writtenEarned),
    totalPossible: objectivePossible + writtenPossible + manualPossibleExtra,
    mixedGradingNoticeAr: (writtenMarks.length > 0 || manualGradingItems.length > 0) ? 'التصحيح المختلط يقرأ الدرجة التي وضعها المعلم للأسئلة الكتابية ويستبعد الأسئلة المقالية من التظليل الآلي دون منحها صفرًا صامتًا.' : null,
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
  let afterScore = 0;
  let maxScore = 0;
  for (const c of criteria) {
    if (!c || typeof c !== 'object') {
      return { ok: false, error: 'rubric_criterion_invalid' };
    }
    const rawEarned = c.earned;
    const rawMax = c.max;
    if (rawEarned === null || rawEarned === undefined || rawEarned === '' || typeof rawEarned === 'boolean' || rawMax === null || rawMax === undefined || rawMax === '' || typeof rawMax === 'boolean') {
      return { ok: false, error: 'rubric_criterion_out_of_range', criterion: c.name };
    }
    const earned = Number(rawEarned);
    const max = Number(rawMax);
    if (!Number.isFinite(earned) || !Number.isFinite(max) || max < 0 || earned < 0 || earned > max) {
      return { ok: false, error: 'rubric_criterion_out_of_range', criterion: c.name };
    }
    afterScore += earned;
    maxScore += max;
  }

  const finalAfter = round2(afterScore);
  const finalMax = round2(maxScore);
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
