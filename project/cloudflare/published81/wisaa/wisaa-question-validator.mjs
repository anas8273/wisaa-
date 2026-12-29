// Wisaa v7 Stage-1 Unified Spec, Independent Math/Semantic Validator, & Export Readiness Gate.
// Zero eval/Function, zero hardcoded audit strings, minimal gzip footprint.
import {isPracticeScope} from './curriculum-scope-v19.mjs';
import {parseTeacherIntent, assessmentScopeNotice, isEarthSpaceSubject} from './wisaa-search-engine.mjs';
import {normAr, gradeById, subjectById, analyzeAnswerKeyPatterns, resolveAnswerByOptionId} from './catalog-lib.mjs';
import {buildQuestionPlan, checkQuestionPlan, DIRECT_GENERATION_TYPES, distributeQuestionPoints, REFERENCE_TEXT_LIMIT, copyQuestionRecord, parseQuestionNumber, normalizeInputReference, normalizeQuestionDifficulty, QUESTION_DIFFICULTIES, questionTextKey} from './question-plan.mjs';
import {validateQuestionRecord, isVerifiedPublicBankItem} from './content-engine.mjs';

export const SPEC_VERSION = 'wisaa.spec.v1';
export const PER_CALL_CAP = 30;
export const MAX_REGEN_ATTEMPTS = 3;

export const GEN_AI_TYPES = DIRECT_GENERATION_TYPES;
export const ALL_WISAA_TYPES = Object.freeze([
  'mcq', 'true_false', 'fill_blank', 'matching', 'classification', 'word_order',
  'reading_comprehension', 'listening', 'essay', 'guided_writing', 'branching_story',
  'word_image_match', 'image_completion', 'missing_letter', 'image_labeling', 'counting',
  'color_quantity', 'image_sequence', 'letter_tracing', 'harakat_practice', 'sentence_order',
  'rewrite', 'multi_select', 'numeric', 'short_answer',
]);
export const SUPPORTED_TYPES_BY_CHANNEL = Object.freeze({
  gemini: GEN_AI_TYPES,
  workers_ai: GEN_AI_TYPES,
  catalog_bank: ALL_WISAA_TYPES,
  hybrid: ALL_WISAA_TYPES,
  import: ALL_WISAA_TYPES,
  nl_edit: ALL_WISAA_TYPES,
});

const OPEN_KEY_TYPES = new Set(['essay', 'guided_writing', 'letter_tracing', 'rewrite', 'oral', 'practical']);
const STRUCTURED_KEY_TYPES = new Set(['matching', 'classification', 'word_order', 'reading_comprehension', 'listening', 'branching_story', 'word_image_match', 'image_labeling', 'image_sequence', 'sentence_order', 'multi_select']);
const TF_TRUE = new Set(['صواب', 'صح', 'صحيح', 'صحيحه', 'true', 't', '1', 'yes', 'نعم']);
const TF_FALSE = new Set(['خطا', 'خاطي', 'خاطيه', 'خاطئه', 'false', 'f', '0', 'no', 'لا', 'غير صحيح', 'غير صحيحه']);
const OPT_LETTER = {'أ': 0, 'ا': 0, 'إ': 0, 'آ': 0, a: 0, 'ب': 1, b: 1, 'ج': 2, c: 2, 'د': 3, d: 3, 'هـ': 4, 'ه': 4, e: 4, 'و': 5, f: 5};
const PLACEHOLDER_RE = /^[؟?….\-—_/\s]+$/;
const ANSWER_KEY_ADVISORIES = new Set(['answer_key_dominance','answer_key_periodicity','answer_key_run','answer_length_pattern','answer_visual_cue']);

const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const r2 = n => Math.round(n * 100) / 100;
export const toAsciiDigits = s => String(s ?? '')
  .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632))
  .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 1776))
  .replace(/٫/g, '.')
  .replace(/[−–—]/g, '-');

function parseOrd(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(toAsciiDigits(v));
  if (n === 1 || n === 2 || n === 3) return n;
  const s = normAr(toAsciiDigits(v)).replace('الفصل الدراسي','الفصل');
  const sh = /(?:^|\s)ف\s*([123])(?:\s|$)/.exec(s);
  if (sh) return Number(sh[1]);
  if (/^(?:1|اول|الاول|اولي|الاولي)$/.test(s) || /(?:فصل|فتره)\s*(?:ال)?اول/.test(s)) return 1;
  if (/^(?:2|ثاني|الثاني|ثانيه|الثانيه)$/.test(s) || /(?:فصل|فتره)\s*(?:ال)?ثان/.test(s)) return 2;
  if (/^(?:3|ثالث|الثالث|ثالثه|الثالثه)$/.test(s) || /(?:فصل|فتره)\s*(?:ال)?ثالث/.test(s)) return 3;
  return null;
}

function inferGradeId(gradeId, grade) {
  const g = clip(gradeId, 24).toLowerCase();
  if (/^(?:p[1-6]|[ms][1-3])$/.test(g)) return g;
  // Match an ordinal next to the stage. "ثانوي" itself is not the ordinal "ثاني".
  const match = /(?:^|\s)(?:ال)?(اولي?|ثاني|ثالث|رابع|خامس|سادس|[1-6])ه?\s*(?:ال)?(ابتدايي?|متوسط|ثانوي)ه?(?=\s|$)/.exec(normAr(toAsciiDigits(grade)));
  if (match) {
    const n = Number(match[1]) || ['اول','ثاني','ثالث','رابع','خامس','سادس'].indexOf(match[1].replace(/^اولي$/, 'اول')) + 1;
    const stage = match[2].startsWith('ا') ? 'p' : match[2]==='متوسط' ? 'm' : 's';
    if (n && (stage==='p' || n<=3)) return stage+n;
  }
  // Reuse the search parser for short labels, absolute grade numbers and
  // Arabic/Persian digits. A conflict is rejected before provider selection.
  if (grade) {
    const parsed = parseTeacherIntent(grade);
    if (!parsed.conflict && parsed.grade) return parsed.grade;
  }
  return g;
}

function inferStageFromGrade(gId) {
  if (/^p[1-6]$/.test(gId)) return 'primary';
  if (/^m[1-3]$/.test(gId)) return 'middle';
  if (/^s[1-3]$/.test(gId)) return 'secondary';
  return '';
}

function inferSubjectId(subjectId, subject) {
  const id = clip(subjectId, 32).toLowerCase();
  if (id) return id;
  const s = normAr(subject);
  if (!s) return '';
  if (/كيمياء|chem/.test(s)) return 'chemistry';
  if (/فيزياء|phys/.test(s)) return 'physics';
  if (/احياء|bio/.test(s)) return 'biology';
  if (/رياضيات|math/.test(s)) return 'math';
  if (/علوم الحاسب|تقنيه المعلومات|computer science/.test(s)) return 'digital';
  if (isEarthSpaceSubject(subject)) return 'earth_space';
  if (/علوم|science/.test(s)) return 'science';
  if (/انجليز|انقليز|english|step|ستيب/.test(s)) return /step|ستيب/.test(s) ? 'step_en' : 'english';
  if (/لغتي|قراءه|عربي|نحو|املاء|reading|arabic/.test(s)) return 'reading';
  if (/اسلام|قران|توحيد|فقه|حديث|تفسير|islamic/.test(s)) return 'islamic';
  if (/اجتماع|تاريخ|جغرافيا|وطني|social/.test(s)) return 'social';
  if (/رقميه|حاسب|تقنيه|digital/.test(s)) return 'digital';
  if (/ناقد|critical/.test(s)) return 'critical';
  if (/اعمال|قانون|business/.test(s)) return 'business';
  return '';
}

function normalizeStage(raw) {
  const s = normAr(raw);
  if (!s) return '';
  if (/^(?:primary|elementary|(?:المرحله )?(?:ال)?ابتدايي?ه?)$/.test(s)) return 'primary';
  if (/^(?:middle|intermediate|(?:المرحله )?(?:ال)?متوسطه?)$/.test(s)) return 'middle';
  if (/^(?:secondary|high|(?:المرحله )?(?:ال)?ثانويه?)$/.test(s)) return 'secondary';
  return clip(raw, 24).toLowerCase();
}

function normalizeTypeList(rawTypes, fallback = ['mcq', 'true_false', 'short_answer']) {
  const arr = Array.isArray(rawTypes) ? rawTypes : (typeof rawTypes === 'string' && rawTypes.trim() ? rawTypes.split(',') : []);
  const out = [];
  for (const r of arr) {
    const t = clip(r, 32).toLowerCase();
    if (!t) continue;
    if (!out.includes(t)) out.push(t);
  }
  return out.length ? out : fallback.slice();
}

function hashLite(str) {
  let h1 = 0x811c9dc5, h2 = 0x9e3779b9;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 2246822519) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

// ============================================================================
// AI-04: Unified Generation Spec (teacher -> provider -> review -> save)
// ============================================================================
export function normalizeGenerationSpec(rawBody = {}) {
  const b = rawBody && typeof rawBody === 'object' ? rawBody : {};
  const assumptions = [];
  const grade = clip(b.grade, 80);
  const gradeId = inferGradeId(b.gradeId, grade);
  const explicitStage = normalizeStage(b.stage);
  const stage = explicitStage || inferStageFromGrade(gradeId);
  const subject = clip(b.subject, 80);
  const subjectId = inferSubjectId(b.subjectId, subject);
  const courseId = clip(b.courseId || b.curriculumId, 64);
  const rawSemesterProvided = b.semester !== undefined && b.semester !== null && b.semester !== '';
  const semester = parseOrd(b.semester);
  const rawPeriodProvided = b.period !== undefined && b.period !== null && b.period !== '';
  const period = parseOrd(b.period);
  const term = parseOrd(b.term);
  const edition = clip(b.edition, 40);
  const track = clip(b.track || b.trackId, 40);
  const unitId = clip(b.unitId, 64);
  const unit = clip(b.unit, 120);
  const unitIds = Array.isArray(b.unitIds) && b.unitIds.length ? b.unitIds.slice(0, 40).map(u => clip(u, 64)).filter(Boolean) : (unitId ? [unitId] : []);
  const lessonId = clip(b.lessonId, 64);
  const lesson = clip(b.lesson, 120);
  const skillId = clip(b.skillId, 120);
  const skills = Array.isArray(b.skills) ? b.skills.slice(0, 30).map(s => clip(s, 120)).filter(Boolean) : (skillId ? [skillId] : []);
  const topic = clip(b.topic, 300);
  const examType = clip(b.examType, 32).toLowerCase();
  const sourceMode = clip(b.sourceMode || b.mode || 'auto', 24).toLowerCase() || 'auto';
  const sourceText = String(b.sourceText ?? '').trim();
  const passages = Array.isArray(b.passages)
    ? b.passages.map((p, i) => (typeof p === 'string' ? {id: `p_${i + 1}`, text: p.trim()} : {id: clip(p?.id || `p_${i + 1}`, 40), title: String(p?.title ?? '').trim(), text: String(p?.text ?? p?.body ?? '').trim()})).filter(p => p.text)
    : [];
  const sourceReferenceLength = [sourceText, ...passages.map(p => (p.title ? `${p.title}: ` : '') + p.text)].filter(Boolean).join('\n\n').length;
  const media = Array.isArray(b.media) ? b.media.slice(0, 20).filter(m => m && typeof m === 'object').map(m => ({id: clip(m.id, 40), type: clip(m.type || 'image', 20), src: clip(m.src, 300), alt: clip(m.alt, 160)})) : [];
  const formCount = Math.max(1, Math.min(12, Math.round(Number(b.formCount ?? b.variants ?? 1) || 1)));

  // Type quotas & types
  const rawQuotas = b.typeQuotas && typeof b.typeQuotas === 'object' && !Array.isArray(b.typeQuotas) ? b.typeQuotas : null;
  const typeQuotas = {};
  let quotaSum = 0;
  let invalidQuota = false;
  if (rawQuotas) {
    for (const [k, v] of Object.entries(rawQuotas)) {
      const tk = clip(k, 32).toLowerCase();
      const nv = Number(toAsciiDigits(v));
      if (!tk || !Number.isFinite(nv) || nv < 0 || Math.floor(nv) !== nv) { invalidQuota = true; continue; }
      if (nv === 0) continue;
      typeQuotas[tk] = nv;
      quotaSum += nv;
    }
  }
  const hasExplicitTypes = Array.isArray(b.types) ? b.types.length > 0 : (typeof b.types === 'string' && b.types.trim().length > 0);
  let types = hasExplicitTypes
    ? normalizeTypeList(b.types)
    : (Object.keys(typeQuotas).length ? Object.keys(typeQuotas) : ['mcq', 'true_false', 'short_answer']);

  // Points vs Count separation (AI-04: NEVER substitute 40 points with 40 questions!)
  const hasTotalPoints = b.totalPoints !== undefined && b.totalPoints !== null && b.totalPoints !== '';
  const totalPoints = hasTotalPoints ? Number(toAsciiDigits(b.totalPoints)) : null;
  const hasPointsPerQ = typeof b.hasExplicitPointsPerQuestion === 'boolean' ? b.hasExplicitPointsPerQuestion : b.pointsPerQuestion !== undefined && b.pointsPerQuestion !== null && b.pointsPerQuestion !== '';
  const pointsPerQuestionInput = hasPointsPerQ ? Number(toAsciiDigits(b.pointsPerQuestion)) : null;
  const hasExplicitCount = (b.count !== undefined && b.count !== null && b.count !== '') || (b.specVersion === SPEC_VERSION && Number.isFinite(Number(b.requestedCount)) && Number(b.requestedCount) > 0);
  const rawCount = (b.count !== undefined && b.count !== null && b.count !== '') ? Number(toAsciiDigits(b.count)) : (b.specVersion === SPEC_VERSION ? Number(b.requestedCount) : null);

  let requestedCount;
  if (hasExplicitCount) {
    requestedCount = Number.isFinite(rawCount) ? Math.round(rawCount) : NaN;
  } else if (quotaSum > 0) {
    requestedCount = quotaSum;
  } else if (Number.isFinite(totalPoints) && totalPoints > 0 && Number.isFinite(pointsPerQuestionInput) && pointsPerQuestionInput > 0) {
    requestedCount = Math.max(1, Math.round(totalPoints / pointsPerQuestionInput));
  } else if (Number.isFinite(totalPoints) && totalPoints > 0) {
    // 40 points -> 20 questions @ 2 pts (NOT 40 questions!), 20 points -> 10 questions @ 2 pts
    requestedCount = Math.min(20, Math.max(5, Math.round(totalPoints / 2)));
    assumptions.push({field: 'requestedCount', assumed: requestedCount, reason: 'totalPoints_not_question_count', noteAr: `افتُرض ${requestedCount} سؤالًا بوزن ${r2(totalPoints / requestedCount)} درجة لكل سؤال لتحقيق ${totalPoints} درجة دون مساواة الدرجات بعدد الأسئلة.`});
  } else {
    requestedCount = 5;
    assumptions.push({field: 'requestedCount', assumed: 5, reason: 'default_count'});
  }

  const questionPlan = buildQuestionPlan({
    count: hasExplicitCount ? rawCount : requestedCount,
    totalPoints: hasTotalPoints ? totalPoints : undefined,
    mode: b.questionPlanMode || undefined, preset: b.typePreset || undefined, examType,
    difficulty: b.difficulty || 'mixed', difficultyMix: b.difficultyMix,
    ...(hasExplicitTypes ? {types} : {}), ...(b.typeQuotas !== undefined ? {typeQuotas: b.typeQuotas} : {}),
    supportedTypes: ['bank', 'catalog_bank', 'hybrid', 'import', 'manual'].includes(sourceMode) ? ALL_WISAA_TYPES : GEN_AI_TYPES,
  });
  if (questionPlan.ok) {
    types = questionPlan.types;
    for (const k of Object.keys(typeQuotas)) delete typeQuotas[k];
    Object.assign(typeQuotas, questionPlan.typeQuotas);
    quotaSum = Object.values(typeQuotas).reduce((a, b) => a + b, 0);
  }
  const perCallCap = PER_CALL_CAP;
  const allowLinkedBatches = b.allowLinkedBatches !== false;
  const validReqCount = Number.isInteger(requestedCount) && requestedCount >= 1 && requestedCount <= 200 ? requestedCount : 0;
  const batchPlan = [];
  if (validReqCount > 0) {
    if (validReqCount <= perCallCap || !allowLinkedBatches) {
      batchPlan.push(Math.min(perCallCap, validReqCount));
    } else {
      let rem = validReqCount;
      while (rem > 0) { const step = Math.min(perCallCap, rem); batchPlan.push(step); rem -= step; }
    }
  }
  const capExceeded = validReqCount > perCallCap && !allowLinkedBatches;

  const difficulty = normalizeQuestionDifficulty(b.difficulty, 'mixed');
  const difficultyMix = b.difficultyMix && typeof b.difficultyMix === 'object' ? {
    easy: Number(b.difficultyMix.easy ?? 0),
    medium: Number(b.difficultyMix.medium ?? 0),
    hard: Number(b.difficultyMix.hard ?? 0),
  } : null;
  if (difficultyMix) {
    const sum = difficultyMix.easy + difficultyMix.medium + difficultyMix.hard;
    if (Number.isFinite(sum) && Math.abs(sum - 1) < 0.000001) for (const key of ['easy', 'medium', 'hard']) difficultyMix[key] = r2(difficultyMix[key] * 100);
  }
  const instructions = clip(b.instructions, 1500);
  const visualMode = b.visualMode === 'teacher_attached' ? 'teacher_attached' : 'none';
  const cognitiveLevels = Array.isArray(b.cognitiveLevels) ? b.cognitiveLevels.slice(0, 8).map(c => clip(c, 32)).filter(Boolean) : [];
  // A submitted specifications table remains part of the generation contract.
  // Preserving it is not evidence that a provider satisfied its cognitive quotas.
  const bloomKeys = ['remember', 'understand', 'apply', 'analyze'];
  const rawBlueprint = b.blueprint && typeof b.blueprint === 'object' && !Array.isArray(b.blueprint) ? b.blueprint : null;
  let invalidBlueprint = Boolean(b.invalidBlueprint || (b.blueprint != null && !rawBlueprint));
  let blueprint = null;
  if (rawBlueprint) {
    const rawRows = Array.isArray(rawBlueprint.unitQuotas) ? rawBlueprint.unitQuotas : [];
    if (!rawRows.length || rawRows.length > 40) invalidBlueprint = true;
    const number = (v, max, integer = false) => {
      const n = Number(toAsciiDigits(v));
      if (v === undefined || v === null || v === '' || !Number.isFinite(n) || n < 0 || n > max || (integer && !Number.isInteger(n))) invalidBlueprint = true;
      return Number.isFinite(n) ? n : null;
    };
    const bloom = Object.fromEntries(bloomKeys.map(k => [k, number(rawBlueprint.bloom?.[k], 100)]));
    const unitQuotas = rawRows.slice(0, 40).map(raw => {
      const row = raw && typeof raw === 'object' ? raw : {};
      const unitId = clip(row.unitId, 64), title = clip(row.title, 120);
      if (!unitId && !title) invalidBlueprint = true;
      return {unitId, title, learningOutcomeId: clip(row.learningOutcomeId, 120), questions: number(row.questions, 200, true), marks: number(row.marks, 1000), ...Object.fromEntries(bloomKeys.map(k => [k, number(row[k], 200, true)]))};
    });
    blueprint = {bloom, unitQuotas, typeQuotas: {...questionPlan.typeQuotas}};
  }
  const durationMinutes = b.durationMinutes != null && b.durationMinutes !== '' ? Number(toAsciiDigits(b.durationMinutes)) : null;

  const explicitLang = clip(b.language, 12).toLowerCase();
  const language = explicitLang === 'en' || explicitLang === 'english' ? 'en'
    : (explicitLang === 'ar' || explicitLang === 'arabic' ? 'ar'
      : (subjectId === 'english' || subjectId === 'step_en' ? 'en' : 'ar'));

  const accommodations = Array.isArray(b.accommodations) ? b.accommodations.slice(0, 12).map(a => clip(a, 48)).filter(Boolean) : [];
  const includeKey = b.includeKey !== false;
  const lockedIds = Array.isArray(b.lockedIds) ? b.lockedIds.map(x => clip(x, 64)).filter(Boolean) : [];
  const pinnedQuestions = [];
  if (Array.isArray(b.pinnedQuestions)) {
    for (const pq of b.pinnedQuestions.slice(0, 60)) if (pq && typeof pq === 'object') pinnedQuestions.push({...pq, pinned: true, locked: true});
  }
  if (Array.isArray(b.existingQuestions)) {
    const seen = new Set(pinnedQuestions.map(p => p.id).filter(Boolean));
    for (const eq of b.existingQuestions.slice(0, 80)) {
      if (eq && typeof eq === 'object' && (eq.pinned === true || eq.locked === true || (eq.id && lockedIds.includes(eq.id)))) {
        if (!eq.id || !seen.has(eq.id)) { pinnedQuestions.push({...eq, pinned: true, locked: true}); if (eq.id) seen.add(eq.id); }
      }
    }
  }
  const maxRegenAttempts = Math.max(0, Math.min(MAX_REGEN_ATTEMPTS, b.maxRegenAttempts == null ? 2 : Math.round(Number(b.maxRegenAttempts) || 0)));
  const operationId = clip(b.operationId || b.requestId, 80);

  const effectivePts = Number.isFinite(totalPoints) && totalPoints > 0 ? totalPoints : null;
  const specCore = {
    specVersion: SPEC_VERSION,
    scopeQuery:clip(b.prompt||b.query||b.scopeQuery,2048),
    stage, explicitStage, grade, gradeId, subject, subjectId, courseId,
    semester, rawSemesterProvided, period, rawPeriodProvided, term, edition, track,
    unitId, unit, unitIds, lessonId, lesson, skillId, skills, topic,
    examType, sourceMode, sourceText, sourceReference: sourceText ? normalizeInputReference(b.sourceReference) : null, passages, media, sourceReferenceLength, sourceReferenceLimit: REFERENCE_TEXT_LIMIT,
    formCount, types, hasExplicitTypes, typeQuotas, invalidQuota, quotaSum,
    questionPlan, questionPlanMode: questionPlan.mode, typePreset: questionPlan.preset,
    difficulty, difficultyMix, difficultyQuotas: questionPlan.difficultyQuotas, cognitiveLevels, blueprint, invalidBlueprint, instructions, visualMode,
    totalPoints: effectivePts, rawTotalPoints: hasTotalPoints ? totalPoints : null,
    pointsPerQuestion: Number.isFinite(pointsPerQuestionInput) ? pointsPerQuestionInput : (effectivePts && validReqCount ? r2(effectivePts / validReqCount) : null),
    hasExplicitPointsPerQuestion: hasPointsPerQ,
    hasExplicitCount, rawCount, requestedCount,
    perCallCap, allowLinkedBatches, batchPlan, capExceeded,
    durationMinutes: Number.isFinite(durationMinutes) && durationMinutes > 0 ? Math.round(durationMinutes) : null,
    language, explicitLanguage: explicitLang, accommodations, includeKey,
    pinnedQuestions, lockedIds, maxRegenAttempts, operationId,
    clarifyOnAmbiguity: b.clarifyOnAmbiguity === true,
    allowBankFallback: b.allowBankFallback !== false,
    assumptions,
    blueprintSummary: {
      requestedCount: validReqCount,
      totalPoints: effectivePts,
      pointsPerQuestion: effectivePts && validReqCount ? r2(effectivePts / validReqCount) : 1,
      types,
      typeQuotas: Object.keys(typeQuotas).length ? typeQuotas : null,
      difficulty,
      difficultyMix,
      cognitiveLevels,
      formCount,
    },
  };
  const hashInput = JSON.stringify({
    stage, gradeId, grade, subjectId, subject, courseId, semester, period, edition, track,
    unitIds, unit, lessonId, lesson, skills, topic, examType, types, typeQuotas,
    difficulty, difficultyMix, cognitiveLevels, blueprint, instructions, visualMode, totalPoints: effectivePts, requestedCount,
    questionPlanMode: questionPlan.mode, typePreset: questionPlan.preset,
    durationMinutes: specCore.durationMinutes, language, accommodations, formCount,
  });
  specCore.specHash = hashLite(hashInput);
  return specCore;
}

// ============================================================================
// AI-04 / AI-05: Pre-Provider Conflict & Essential Ambiguity Guard
// ============================================================================
// A short lesson title may omit the stored chapter/lesson prefix. A supplied
// number must still match exactly. Never compare by substring or stem here.
function sameLesson(requested, stored) {
  const label = normAr(stored);
  return normAr(requested) === label || normAr(requested) === label.replace(/^الدرس \d+ \d+ /,'');
}
// Free text can rank candidate models. A broad model hit alone cannot establish
// topic coverage for an individual science-bank question. Compare only with its
// teaching metadata, never a distractor, a generated skill fallback or the key.
function scienceTopicMatches(topic, q) {
  if (sameLesson(topic,q.lessonAr)) return true;
  const normalize = s => normAr(s).split(' ').map(t=>t.replace(/^و?ال(?=.{3})/u,'')).filter(Boolean);
  const generic = new Set(normalize('اختبار نموذج اسئلة درس موضوع مادة مراجعة في عن من الصف '+(gradeById(q.gradeId)?.ar || '')+' '+(subjectById(q.subject)?.ar || '')));
  const words = normalize(topic);
  const terms = words.filter(t=>!generic.has(t));
  if (!terms.length) return words.length>0;
  return [q.lessonAr, q.unitAr, q.outcomeAr].some(label=>{
    const actual = new Set(normalize(label));
    return terms.every(t=>actual.has(t));
  });
}
// Typed constraints are hard filters. Missing item metadata cannot establish
// an explicit lesson, skill or thinking level.
export function itemMatchesScope(spec, q) {
  if (!q) return false;
  const bank = Boolean(q.catalogItemId || q.sourceType === 'catalog_bank' || q.sourceChannel === 'catalog_bank');
  const subject = q.subjectId || (bank ? q.subject : inferSubjectId('', q.subject));
  const differs = (asked, got) => Boolean(asked && (got || bank) && String(asked)!==String(got));
  // Preserve the catalog's exam-specific STEP and Qudrat subject aliases.
  const alias = spec.examType==='step' ? {english:'step_en',step_en:'english'} :
    spec.examType==='qudrat' ? {math:'qudrat_quant',qudrat_quant:'math',reading:'qudrat_verbal',qudrat_verbal:'reading'} : {};
  if ((spec.courseId && (q.courseId || q.curriculumId) && spec.courseId !== (q.courseId || q.curriculumId))
    || (spec.track && (q.track || q.trackId) && spec.track !== (q.track || q.trackId))
    || (!bank && (differs(spec.gradeId, inferGradeId('', q.grade)) || differs(spec.stage, normalizeStage(q.stage))
      || (q.subjectId && differs(spec.subjectId, inferSubjectId('',q.subject)) && alias[spec.subjectId]!==inferSubjectId('',q.subject)))))
    return false;
  if (differs(spec.gradeId, q.gradeId) || (differs(spec.subjectId, subject) && !(subject && alias[spec.subjectId]===subject))
    || differs(spec.semester,q.semester) || differs(spec.edition && toAsciiDigits(spec.edition),q.edition && toAsciiDigits(q.edition))
    || differs(spec.examType,q.examType)) return false;
  if (spec.unitIds?.length && (bank || q.unitId) && !spec.unitIds.some(id =>
    id===q.unitId || (id.startsWith('wsu-v8-') && String(q.unitId).startsWith(id+'-u')))) return false;
  if (spec.unit && !spec.unitIds?.length && normAr(spec.unit)!==normAr(q.unitAr || q.unit)) return false;
  if (spec.lessonId && spec.lessonId !== q.lessonId) return false;
  if (spec.lesson && (bank || !spec.lessonId) && !sameLesson(spec.lesson,q.lessonAr || q.lesson)) return false;
  if (bank && subject==='science' && spec.topic && !scienceTopicMatches(spec.topic,q)) return false;
  if (spec.skillId && normAr(spec.skillId)!==normAr(q.skillId)) return false;
  if (spec.skills?.length && !spec.skills.some(x=>normAr(x)===normAr(q.skillId))) return false;
  if (spec.cognitiveLevels?.length && !spec.cognitiveLevels.includes(q.bloomLevel || q.bloom)) return false;
  return true;
}

export function validateSpecBeforeProvider(spec) {
  const errors = [];
  const add = (code, messageAr) => errors.push({code, messageAr});
  if (![...QUESTION_DIFFICULTIES, 'mixed'].includes(spec.difficulty)) add('invalid_difficulty', 'اختر مستوى صعوبة صالحًا: سهل أو متوسط أو صعب أو متنوع.');
  if (spec.sourceReferenceLength > REFERENCE_TEXT_LIMIT) errors.push({code: 'source_text_too_long', limit: REFERENCE_TEXT_LIMIT, actualLength: spec.sourceReferenceLength, messageAr: `المقطع المرجعي أطول من ${REFERENCE_TEXT_LIMIT} حرفًا (${spec.sourceReferenceLength})؛ حدد مقطعًا أقصر أو صفحات بعينها. لم يُقتطع النص ولم يُرسل إلى المزود.`});

  if (spec.rawSemesterProvided && !spec.semester) {
    add('invalid_semester', 'الفصل الدراسي المحدد غير صالح (المسموح: ١ أو ٢ أو ٣).');
  }
  if (spec.rawPeriodProvided && !spec.period) {
    add('invalid_period', 'الفترة الدراسية المحددة غير صالحة.');
  }
  if (spec.hasExplicitCount && (!Number.isInteger(spec.rawCount) || spec.rawCount < 1 || spec.rawCount > 200)) {
    add('invalid_count', 'عدد الأسئلة المطلوب غير صالح (يجب أن يكون بين ١ و٢٠٠).');
  }
  if (spec.rawTotalPoints !== null && (!Number.isFinite(spec.rawTotalPoints) || spec.rawTotalPoints <= 0 || spec.rawTotalPoints > 1000)) {
    add('invalid_total_points', 'مجموع الدرجات غير صالح (يجب أن يكون أكبر من صفر).');
  }
  if (spec.rawTotalPoints > 0 && spec.hasExplicitCount && spec.hasExplicitPointsPerQuestion && spec.pointsPerQuestion && Number.isFinite(spec.rawCount) && spec.rawCount > 0) {
    // Only if explicit pointsPerQuestion was supplied and disagrees with totalPoints / count
    if (Math.abs(spec.pointsPerQuestion * spec.rawCount - spec.rawTotalPoints) > 0.05) {
      add('points_count_conflict', 'تعارض بين مجموع الدرجات وعدد الأسئلة ودرجة السؤال الواحد.');
    }
  }
  if (spec.invalidQuota) {
    add('type_quota_conflict', 'حصص أنواع الأسئلة تحتوي على قيمة غير صالحة.');
  }
  if (spec.invalidBlueprint) add('blueprint_invalid', 'جدول المواصفات يحتوي على بيانات غير صالحة؛ راجع الوحدات والحصص والدرجات.');
  if (spec.blueprint) {
    const {bloom, unitQuotas} = spec.blueprint;
    const levels = ['remember', 'understand', 'apply', 'analyze'];
    if (Math.abs(levels.reduce((n, k) => n + Number(bloom[k]), 0) - 100) > 0.01) add('blueprint_bloom_conflict', 'يجب أن يكون مجموع نسب بلوم في جدول المواصفات ١٠٠٪.');
    if (unitQuotas.reduce((n, row) => n + Number(row.questions), 0) !== spec.requestedCount) add('blueprint_count_conflict', 'مجموع أسئلة الوحدات لا يساوي عدد الأسئلة المطلوب.');
    if (spec.totalPoints && Math.abs(unitQuotas.reduce((n, row) => n + Number(row.marks), 0) - spec.totalPoints) > 0.01) add('blueprint_marks_conflict', 'مجموع درجات الوحدات لا يساوي مجموع الدرجات المطلوب.');
    if (unitQuotas.some(row => levels.reduce((n, k) => n + Number(row[k]), 0) !== row.questions)) add('blueprint_row_conflict', 'توزيع بلوم داخل إحدى الوحدات لا يساوي عدد أسئلتها.');
    if (spec.unitIds.length && unitQuotas.some(row => row.unitId && !spec.unitIds.includes(row.unitId))) add('blueprint_scope_conflict', 'يتضمن الجدول وحدة خارج الوحدات المحددة للطلب.');
  }
  if (spec.quotaSum > 0 && spec.hasExplicitCount && Number.isFinite(spec.rawCount) && spec.quotaSum > spec.rawCount) {
    add('type_quota_exceeds_count', `مجموع حصص الأنواع (${spec.quotaSum}) يتجاوز العدد الكلي المطلوب (${spec.rawCount}).`);
  }
  if (spec.hasExplicitTypes && Object.keys(spec.typeQuotas).length) {
    for (const k of Object.keys(spec.typeQuotas)) {
      if (!spec.types.includes(k)) add('type_quota_conflict', `النوع «${k}» موجود في الحصص لكنه غير مدرج في الأنواع المطلوبة.`);
    }
  }
  if (spec.difficultyMix) {
    const vals = [spec.difficultyMix.easy, spec.difficultyMix.medium, spec.difficultyMix.hard];
    const sum = vals.reduce((a, b) => a + b, 0);
    if (vals.some(v => !Number.isFinite(v) || v < 0) || (Math.abs(sum - 100) > 1 && Math.abs(sum - 1) > 0.02)) {
      add('difficulty_mix_invalid', 'توزيع مستويات الصعوبة غير متوازن (يجب أن يساوي ١٠٠٪).');
    }
  }
  if(spec.subjectId==='reading'&&spec.examType!=='nafes'&&!spec.sourceText&&/اللغة العربية|اللغة العربيه|لغتي/.test(spec.scopeQuery||'')&&!/قراء/.test(spec.scopeQuery))
    add('reading_skill_only','القراءة مسار مهارات ضمن العربية. حدّد القراءة أو أرفق مرجع الدرس المطلوب.');
  const namedGrade = inferGradeId('', spec.grade), namedSubject = inferSubjectId('', spec.subject);
  if(spec.examType==='nafes'&&!spec.gradeId)
    add('nafes_grade_required','حدّد الصف في تدريب نافس. الثالث الابتدائي أو السادس الابتدائي أو الثالث المتوسط؟');
  const scopeNotice=assessmentScopeNotice({...spec,query:[spec.subject,spec.topic,spec.scopeQuery].join(' ')});
  if (scopeNotice && (spec.subjectId!=='earth_space' || !spec.sourceText || ['bank','hybrid'].includes(spec.sourceMode)))
    add('assessment_scope_unavailable',scopeNotice);
  if (namedSubject==='earth_space' && spec.subjectId!==namedSubject)
    add('subject_name_conflict','علوم الأرض والفضاء مقرر مستقل. راجع اسم المادة المحددة.');
  const gradeConflict = spec.grade && parseTeacherIntent(spec.grade).conflict?.field === 'grade';
  const subjectConflict = spec.subject && parseTeacherIntent(spec.subject).conflict?.field === 'subject';
  if (gradeConflict || (namedGrade && namedGrade !== spec.gradeId))
    add('grade_name_conflict', 'الصف المكتوب مختلف عن الصف المحدد.');
  if (!spec.gradeId && /ابتداي|متوسط|ثانوي/.test(normAr(spec.grade)))
    add('grade_ambiguous', 'حدد رقم الصف مع المرحلة، مثل الثالث الثانوي.');
  if (subjectConflict || (namedSubject && namedSubject !== spec.subjectId && subjectById(spec.subjectId)?.stages?.length && subjectById(namedSubject)?.stages?.length))
    add('subject_name_conflict', 'اسم المادة مختلف عن المادة المحددة.');
  if (spec.unitId && !spec.unitIds.includes(spec.unitId))
    add('unit_conflict', 'الوحدة المحددة خارج الوحدات المختارة.');
  if (spec.explicitStage && spec.gradeId) {
    const gStage = inferStageFromGrade(spec.gradeId);
    if (gStage && gStage !== spec.explicitStage) {
      add('stage_grade_conflict', `تعارض بين المرحلة المختارة (${spec.explicitStage}) والصف (${spec.gradeId}).`);
    }
  }
  if (!spec.sourceText && !spec.passages.length && spec.gradeId && spec.subjectId) {
    const g = spec.gradeId, s = spec.subjectId;
    if ((['chemistry', 'physics', 'biology', 'business'].includes(s) && !g.startsWith('s'))
      || (s === 'science' && g.startsWith('s'))
      || (s === 'critical' && g.startsWith('p'))
      || (s === 'social' && /^p[1-3]$/.test(g))) {
      add('subject_grade_conflict', 'المادة المختارة لا تُدرَّس في هذه المرحلة الدراسية وفق المنهج السعودي؛ راجع الصف أو المادة.');
    }
  }
  if (spec.explicitLanguage === 'en' && ['reading', 'islamic'].includes(spec.subjectId)) {
    add('language_subject_conflict', 'تعارض بين اختيار اللغة الإنجليزية ومادة عربية/إسلامية.');
  }

  if (spec.questionPlan && !spec.questionPlan.ok) for (const err of spec.questionPlan.errors) {
    if (!errors.some(e => e.code === err.code)) errors.push(err);
  }
  if (spec.pinnedQuestions?.length && spec.questionPlan?.ok) {
    if (spec.pinnedQuestions.some(q => !itemMatchesScope(spec,q)))
      add('pinned_scope_conflict','بقيت الأسئلة المثبّتة محفوظة خارج الحصة بسبب تعارض نطاقها. راجع الصف والمادة والدرس والفصل ومستوى التفكير أو ألغِ تثبيت البنود المتعارضة.');
    const pinnedCheck = checkQuestionPlan(spec.pinnedQuestions, spec.questionPlan, {partial: true, checkPoints: false});
    if (!pinnedCheck.ok) add('pinned_type_quota_conflict', 'الأسئلة المثبتة تتجاوز حصة نوع أو عدد الخطة؛ عدّل التوزيع قبل التوليد.');
    if (spec.totalPoints) {
      const units = spec.pinnedQuestions.map(q => Number(q.points ?? 1) * 100);
      const free = Math.round(spec.totalPoints * 100) - units.reduce((a, b) => a + Math.round(b), 0);
      const missing = spec.requestedCount - spec.pinnedQuestions.length;
      if (units.some(n => !Number.isFinite(n) || n < 1 || Math.abs(n - Math.round(n)) > 1e-7) || free < missing || (missing === 0 && free !== 0)) add('pinned_points_conflict', 'درجات الأسئلة المثبتة لا تتوافق مع المجموع؛ لم تُغيّر أوزانها بصمت.');
    }
  }

  if (errors.length) {
    return {ok: false, conflict: errors[0].code, errors, needsClarification: false, clarificationQuestion: null};
  }

  // Single clarification when request has essential ambiguity (no subject/topic/source/unit/skill at all)
  const hasAnyScope = Boolean(spec.subject || spec.subjectId || spec.topic || spec.sourceText || spec.passages.length || spec.unitId || spec.unit || spec.lessonId || spec.skillId);
  if (!hasAnyScope) {
    return {
      ok: false, conflict: null, errors: [], needsClarification: true,
      missingFields: ['subject', 'grade', 'topic'],
      clarificationQuestion: 'يرجى تحديد المادة والصف أو إرفاق النص المرجعي لبدء التوليد بدقة.',
    };
  }
  if (spec.clarifyOnAmbiguity && !spec.gradeId && !spec.grade && !spec.sourceText && !spec.passages.length) {
    return {
      ok: false, conflict: null, errors: [], needsClarification: true,
      missingFields: ['grade'],
      clarificationQuestion: 'ما الصف الدراسي المستهدف لهذا الاختبار؟',
    };
  }
  return {ok: true, conflict: null, errors: [], needsClarification: false, clarificationQuestion: null};
}

// ============================================================================
// AI-03 / AI-06: Independent Mathematical Parser & Equation Solver (NO eval!)
// ============================================================================
export function parseMathNumber(raw) {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  return parseQuestionNumber(String(raw).replace(/[−–—]/g, '-').replace(/⁄/g, '/'));
}

const gcdInt = (a, b) => { a = Math.abs(Math.round(a)); b = Math.abs(Math.round(b)); while (b) [a, b] = [b, a % b]; return a || 1; };
function isReducedOption(raw) {
  const s = toAsciiDigits(String(raw ?? '')).replace(/[−–—]/g, '-').replace(/⁄/g, '/').trim();
  const mix = /^[+-]?\d+\s*(?:و\s*|\s+)(\d+)\s*\/\s*(\d+)$/.exec(s);
  if (mix) { const n = Number(mix[1]), d = Number(mix[2]); return d > 1 && n > 0 && n < d && gcdInt(n, d) === 1; }
  const fr = /^[+-]?(\d+)\s*\/\s*(\d+)$/.exec(s);
  if (fr) { const n = Number(fr[1]), d = Number(fr[2]); return d > 1 && n % d !== 0 && gcdInt(n, d) === 1; }
  return true;
}

export function evalArithExpr(rawExpr) {
  let s = toAsciiDigits(String(rawExpr ?? ''))
    .replace(/[−–—]/g, '-').replace(/[⁄∕]/g, '/').replace(/[×·]/g, '*')
    .replace(/²/g, '^2').replace(/³/g, '^3')
    .replace(/\s+/g, ' ').trim();
  if (!s || s.length > 120) return null;
  // Tokenize: keep mixed numbers and fractions a/b atomic (unless bound to ^) so "3 / 4 ÷ 1 / 2" == (3/4) ÷ (1/2)
  const tokens = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === ' ') { i++; continue; }
    if ('+-*÷/^()√'.includes(ch)) { tokens.push(ch); i++; continue; }
    const prev = tokens[tokens.length - 1];
    const slice = s.slice(i);
    if (prev !== '^' && typeof prev !== 'number' && prev !== ')') {
      const mm = /^(\d+)\s*(?:و\s*|\s+)(\d+)\s*\/\s*(\d+)(?!\s*\^)/.exec(slice);
      if (mm) {
        const d = Number(mm[3]);
        if (!Number.isFinite(d) || d === 0) return null;
        tokens.push(Number(mm[1]) + Number(mm[2]) / d);
        i += mm[0].length;
        continue;
      }
    }
    const m = prev !== '^'
      ? /^(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?)(?!\s*\^))?/.exec(slice)
      : /^(\d+(?:\.\d+)?)/.exec(slice);
    if (m) {
      if (m[2] !== undefined) {
        const d = Number(m[2]);
        if (!Number.isFinite(d) || d === 0) return null;
        tokens.push(Number(m[1]) / d);
      } else {
        tokens.push(Number(m[1]));
      }
      i += m[0].length;
      continue;
    }
    return null;
  }
  if (!tokens.length) return null;
  let pos = 0;
  const peek = () => tokens[pos];
  const parseExpr = () => {
    let left = parseTerm();
    if (left === null) return null;
    while (peek() === '+' || peek() === '-') {
      const op = tokens[pos++];
      const right = parseTerm();
      if (right === null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };
  const parseTerm = () => {
    let left = parsePow();
    if (left === null) return null;
    while (peek() === '*' || peek() === '÷' || peek() === '/') {
      const op = tokens[pos++];
      const right = parsePow();
      if (right === null) return null;
      if (op === '*') left *= right;
      else { if (Math.abs(right) < 1e-12) return null; left /= right; }
    }
    return left;
  };
  const parsePow = () => {
    let base = parseUnary();
    if (base === null) return null;
    if (peek() === '^') {
      pos++;
      const exp = parseUnary();
      if (exp === null || Math.abs(exp) > 12) return null;
      base = Math.pow(base, exp);
    }
    return base;
  };
  const parseUnary = () => {
    if (peek() === '-') { pos++; const v = parseUnary(); return v === null ? null : -v; }
    if (peek() === '+') { pos++; return parseUnary(); }
    if (peek() === '√') { pos++; const v = parseUnary(); return v === null || v < 0 ? null : Math.sqrt(v); }
    if (peek() === '(') {
      pos++;
      const v = parseExpr();
      if (v === null || peek() !== ')') return null;
      pos++;
      return v;
    }
    const t = tokens[pos++];
    return typeof t === 'number' && Number.isFinite(t) ? t : null;
  };
  const val = parseExpr();
  if (val === null || pos !== tokens.length || !Number.isFinite(val)) return null;
  return Math.round(val * 1e9) / 1e9;
}

function parseLinearExpr(raw, varCh) {
  const s = toAsciiDigits(String(raw ?? '')).replace(/\s+/g, '');
  if (!s || /[\^²³√()]/.test(s)) return null;
  // Split into signed additive terms (keep leading sign on each term)
  const terms = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if ((ch === '+' || ch === '-') && i > 0 && !'*/÷×+-'.includes(s[i - 1])) {
      terms.push(cur);
      cur = ch;
    } else {
      cur += ch;
    }
  }
  if (cur) terms.push(cur);
  let a = 0, b = 0;
  for (const t of terms) {
    if (!t) return null;
    const vIdx = t.toLowerCase().indexOf(varCh.toLowerCase());
    if (vIdx < 0) {
      const val = evalArithExpr(t);
      if (val === null) return null;
      b += val;
      continue;
    }
    // Variable must occur at most once in a linear term
    if (t.toLowerCase().indexOf(varCh.toLowerCase(), vIdx + 1) >= 0) return null;
    const before = t.slice(0, vIdx);
    const after = t.slice(vIdx + 1);
    let coeff = 1;
    if (before === '' || before === '+') coeff = 1;
    else if (before === '-') coeff = -1;
    else {
      const cleanBefore = before.replace(/[*×]$/, '');
      if (/[÷/]$/.test(cleanBefore)) return null; // variable in denominator -> non-linear
      const bv = evalArithExpr(cleanBefore);
      if (bv === null) return null;
      coeff = bv;
    }
    if (after) {
      const mAfter = /^([*×÷/])(-?\d+(?:\.\d+)?)$/.exec(after);
      if (!mAfter) return null;
      const av = Number(mAfter[2]);
      if (!Number.isFinite(av)) return null;
      if (mAfter[1] === '*' || mAfter[1] === '×') coeff *= av;
      else { if (Math.abs(av) < 1e-12) return null; coeff /= av; }
    }
    a += coeff;
  }
  return {a, b};
}

function solveMaximalLinearEq(clean) {
  // Never mis-solve substitution hypotheses like "إذا كانت س = 3 فما قيمة س² + 2 × 3؟"
  const subM = /(?:اذا\s+كان(?:ت)?|عندما|لو\s+كان(?:ت)?|if|when)\s+([سصxn])\s*=\s*(-?\d+(?:\.\d+)?)\s*[,،]?\s*(?:فما|ما|احسب|اوجد)\s+(?:قيمه|ناتج)\s+([^؟?.!]+)/i.exec(clean);
  if (subM) {
    const vCh = subM[1], val = Number(subM[2]), exprRaw = subM[3].trim();
    if (exprRaw.toLowerCase() !== vCh.toLowerCase()) {
      const escapedV = vCh.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const substituted = exprRaw
        .replace(new RegExp(`(\\d)\\s*${escapedV}`, 'gi'), `$1*(${val})`)
        .replace(new RegExp(escapedV, 'gi'), `(${val})`);
      const res = evalArithExpr(substituted);
      return res !== null ? {status: 'exact', expected: res, equation: `${vCh}=${val} => ${exprRaw}`} : {status: 'unsupported'};
    }
  }

  // Extract maximal equation around '=' containing one variable (greedy LHS/RHS so "5س + 4 = 2س + 19" never truncates at space!)
  const eqMatch = /(?:^|[\s:،؛(«"])([-+\d\s.*×÷/^²³√سصxn]+)\s*=\s*([-+\d\s.*×÷/^²³√سصxn]+)(?=$|[؟?.!،؛)»"]|\s+(?:فما|ما|احسب|اوجد|حيث|اذا|ثم|و|then|find|what|where))/i.exec(clean);
  if (!eqMatch) return null;
  const lhsRaw = eqMatch[1].trim(), rhsRaw = eqMatch[2].trim();
  const varsFound = [...new Set((`${lhsRaw}${rhsRaw}`.match(/[سصxn]/gi) || []).map(c => c.toLowerCase()))];
  if (varsFound.length !== 1) return null;
  if (!/قيمه|حل|اوجد|فما|ما\s+قيمه|معادله|solve|value|find|equation/i.test(clean)) return null;

  // If the stem asks for a compound expression (e.g. "فما قيمة 2س + 1") rather than the variable itself, skip
  const vCh = varsFound[0];
  const askTail = /(?:فما|ما|احسب|اوجد)\s+(?:قيمه|ناتج)\s+([^؟?.!]+)/i.exec(clean);
  if (askTail) {
    const asked = askTail[1].replace(/\s+في\s+المعادله[\s\S]*$/i, '').trim();
    if (asked.toLowerCase().includes(vCh) && asked.replace(/[\s()«»]/g, '').toLowerCase() !== vCh) return {status: 'unsupported'};
  }

  const lhs = parseLinearExpr(lhsRaw, vCh);
  const rhs = parseLinearExpr(rhsRaw, vCh);
  if (!lhs || !rhs) return {status: 'unsupported'};
  const A = lhs.a - rhs.a, B = rhs.b - lhs.b;
  if (Math.abs(A) < 1e-12) return Math.abs(B) < 1e-9 ? {status: 'ambiguous'} : {status: 'impossible'};
  return {status: 'exact', expected: Math.round((B / A) * 1e9) / 1e9, equation: `${lhsRaw}=${rhsRaw}`};
}

export function solveMathStem(stem) {
  const ascii = toAsciiDigits(String(stem ?? '')).replace(/[\u064B-\u065F\u0670\u0640\u200E\u200F]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').trim();
  if (!ascii) return null;
  const clean = ascii.replace(/[؟?._:\s]+$/g, '').trim();
  // A blank after the equals sign is an answer slot, not a claim. Accept only
  // a complete arithmetic expression, never an inner blank or a partial match.
  const slot = /^(?:اكمل(?:\s+(?:الفراغ|الناتج))?[:\s]+)?([\d\s()+\-*×÷/^.√²³]+)=\s*_{2,}[؟?.\s]*$/.exec(ascii);
  if (slot && /[+\-*×÷/^√²³]/.test(slot[1])) {
    const equation = slot[1].trim();
    const expected = evalArithExpr(equation);
    if (expected !== null) return {status:'exact', expected, equation};
    if (/(?:÷|\/)\s*0(?:\.0+)?(?:\s|$)/.test(equation)) return {status:'impossible',reason:'division_by_zero'};
    return null;
  }

  // Match an entire explicit numerical list only. A word problem, missing
  // observation, weighting, or rounding request requires a separate review.
  const mean=clean.match(/^(?:(?:ما(?: هو)?|احسب|اوجد|كم(?: يبلغ)?)\s+)?المتوسط\s+الحسابي\s+(?:(?:للاعداد|للقيم|للبيانات)(?:\s+التاليه)?|ل(?=\s|\d))\s*[:：]?\s*(.+?)(?:\s+يساوي)?$/);
  if(mean){
    const values=mean[1].split(/\s*(?:[،,]\s*و?|و)\s*/);
    if(values.length>=2 && values.length<=100 && values.every(v=>/^[+-]?\d+(?:\.\d+)?$/.test(v) && Math.abs(Number(v))<=1e9)){
      const expected=values.reduce((sum,v)=>sum+Number(v),0)/values.length;
      return {status:'exact',expected,equation:'('+values.join(' + ')+') ÷ '+values.length,quantity:'mean'};
    }
    return null;
  }

  // Geometry solver: rectangle (area/perimeter), square (perimeter/area),
  // triangle (area & perimeter), and regular polygon perimeter, with strict unit compatibility.
  const r9 = v => Math.round(v * 1e9) / 1e9;
  const U = '(سم|م|كم|ملم|وحده)', GNUM = '(\\d+(?:\\.\\d+)?)';
  const compatUnit = (...us) => { const s = new Set(us.filter(Boolean)); return s.size <= 1 ? ([...s][0] || null) : false; };
  const gNorm = clean.replace(/\s+/g,' ')
    .replace(/سنتيمتر(?:ات|ان|ا)?/g,'سم').replace(/كيلومتر(?:ات|ان|ا)?/g,'كم')
    .replace(/مل?ليمتر(?:ات|ان|ا)?/g,'ملم').replace(/امتار|متر(?:ان|ا)?/g,'م')
    .replace(/وحد(?:ات|تان|ه)/g,'وحده').replace(/(ابعاده|بعداه) (\d+(?:\.\d+)?)\s*[،,]\s*(?=\d)/,'$1 $2 × ')
    .replace(/[،,]/g,' ').replace(/\s+/g,' ')
    .replace(/\s+(?:بال(?:سم|م|كم|ملم|وحده)(?:\s+المربع[ها]?)?|يساوي|تساوي)$/g,'')
    .replace(/^اذا كان (طول|عرض) (?:ال)?مستطيل /,'مستطيل $1ه ')
    .replace(/^اذا كان طول ضلع (?:ال)?مربع /,'مربع طول ضلعه ')
    .replace(/^اذا كان (?:طول )?(قاعده|ارتفاع) (?:ال)?مثلث /,(_,w)=>'مثلث '+(w==='قاعده'?'قاعدته ':'ارتفاعه '));
  const qAsk = '(?:(?:ما(?: ه[وي])?|احسب|اوجد|كم(?: تبلغ| يبلغ)?) )?';
  // 0a. Rectangle area & perimeter
  const rectDir = gNorm.match(new RegExp(`^${qAsk}(مساحه|محيط) (?:ال)?مستطيل (?:الذي )?(.+)$`));
  const rectRev = gNorm.match(new RegExp(`^(?:اذا كان )?(?:ال)?مستطيل (.+?) ف?${qAsk}(مساحته|محيطه)$`));
  if (rectDir || rectRev) {
    const perim = (rectDir?.[1] || rectRev[2]).startsWith('محيط');
    const body = (rectDir?.[2] || rectRev[1]).replace(/^اذا (?:كان|كانت) /,'').replace(/^الطول /,'طوله ').replace(/^العرض /,'عرضه ').replace(/و\s*العرض /,'وعرضه ').replace(/و\s*الطول /,'وطوله ');
    const pair = new RegExp(`^(?:(?:طوله|ابعاده|بعداه|طول ضلعيه|طولا ضلعيه) )?${GNUM}\\s*${U}?\\s*(?:و\\s*(?:عرضه |طوله )?|[×*x]\\s*)${GNUM}\\s*${U}?$`).exec(body)
      || new RegExp(`^عرضه ${GNUM}\\s*${U}?\\s*و\\s*طوله ${GNUM}\\s*${U}?$`).exec(body);
    const u = pair ? compatUnit(pair[2], pair[4]) : false;
    if (pair && u !== false) {
      const a = Number(pair[1]), b = Number(pair[3]);
      if (a > 0 && b > 0 && Number.isFinite(a * b)) {
        return perim ? {status:'exact',expected:r9(2*(a+b)),equation:`2 × (${a} + ${b})`,quantity:'perimeter',shape:'rectangle',inputUnit:u}
          : {status:'exact',expected:r9(a*b),equation:`${a} × ${b}`,quantity:'area',shape:'rectangle',inputUnit:u};
      }
    }
  }
  // 0b. Square perimeter & area
  const sqDir = gNorm.match(new RegExp(`^${qAsk}(مساحه|محيط) (?:ال)?مربع (?:الذي )?(.+)$`));
  const sqRev = gNorm.match(new RegExp(`^(?:اذا كان )?(?:ال)?مربع (.+?) ف?${qAsk}(مساحته|محيطه)$`));
  if (sqDir || sqRev) {
    const perim = (sqDir?.[1] || sqRev[2]).startsWith('محيط');
    const body = (sqDir?.[2] || sqRev[1]).replace(/^اذا كان /,'');
    const sm = new RegExp(`^(?:(?:طول )?(?:كل )?(?:ضلعه|ضلع فيه|الضلع) )?${GNUM}\\s*${U}?$`).exec(body);
    if (sm) {
      const s = Number(sm[1]), u = sm[2] || null;
      if (s > 0 && Number.isFinite(s * s)) {
        return perim ? {status:'exact',expected:r9(4*s),equation:`4 × ${s}`,quantity:'perimeter',shape:'square',inputUnit:u}
          : {status:'exact',expected:r9(s*s),equation:`${s} × ${s}`,quantity:'area',shape:'square',inputUnit:u};
      }
    }
  }
  // 0c. Triangle area (0.5 * base * height) & perimeter (3 sides, equilateral, isosceles)
  const triDir = gNorm.match(new RegExp(`^${qAsk}(مساحه|محيط) (?:ال)?مثلث (?:الذي )?(.+)$`));
  const triRev = gNorm.match(new RegExp(`^(?:اذا كان )?(?:ال)?مثلث (.+?) ف?${qAsk}(مساحته|محيطه)$`));
  if (triDir || triRev) {
    const perim = (triDir?.[1] || triRev[2]).startsWith('محيط');
    const body = (triDir?.[2] || triRev[1]).replace(/^اذا (?:كان|كانت) /,'').replace(/(^|\s)و\s+/g,'$1و');
    if (!perim) {
      const alt = '(?:طول )?(?:ال)?ارتفاعه?(?: المناظر(?: لها)?)?';
      const base = '(?:طول )?(?:ال)?قاعدت?ه?';
      const bh = new RegExp(`(?:${base} ${GNUM}\\s*${U}?\\s*و?${alt} ${GNUM}\\s*${U}?|${alt} ${GNUM}\\s*${U}?\\s*و?${base} ${GNUM}\\s*${U}?|قا[يئ]م (?:الزاويه )?(?:طولا? )?ضلع(?:ي القا[يئ]مه|يه القا[يئ]مين)(?: فيه)? ${GNUM}\\s*${U}?\\s*و?${GNUM}\\s*${U}?)`).exec(body);
      if (bh) {
        const mPairs = [...bh[0].matchAll(new RegExp(`${GNUM}\\s*${U}?`, 'g'))];
        if (mPairs.length === 2) {
          const u = compatUnit(mPairs[0][2], mPairs[1][2]);
          const b = Number(mPairs[0][1]), h = Number(mPairs[1][1]);
          if (u !== false && b > 0 && h > 0 && Number.isFinite(0.5 * b * h)) {
            return {status:'exact',expected:r9(0.5*b*h),equation:`0.5 × ${b} × ${h}`,quantity:'area',shape:'triangle',inputUnit:u};
          }
        }
      }
    } else {
      const eqTri = new RegExp(`^(?:متطابق|متساوي) الاضلاع (?:طول )?(?:كل )?(?:ضلعه|ضلع فيه) ${GNUM}\\s*${U}?$`).exec(body);
      if (eqTri) {
        const s = Number(eqTri[1]);
        if (s > 0) return {status:'exact',expected:r9(3*s),equation:`3 × ${s}`,quantity:'perimeter',shape:'triangle',inputUnit:eqTri[2]||null};
      }
      const isoTri = new RegExp(`^(?:متطابق الضلعين|متساوي الساقين).*?${GNUM}\\s*${U}?.*?قاعدت?ه? ${GNUM}\\s*${U}?$`).exec(body);
      if (isoTri) {
        const u = compatUnit(isoTri[2], isoTri[4]), s = Number(isoTri[1]), b = Number(isoTri[3]);
        if (u !== false && s > 0 && b > 0) return {status:'exact',expected:r9(2*s+b),equation:`2 × ${s} + ${b}`,quantity:'perimeter',shape:'triangle',inputUnit:u};
      }
      const tri3 = new RegExp(`^(?:(?:اطوال |طول )?اضلاعه )?${GNUM}\\s*${U}?\\s*و?${GNUM}\\s*${U}?\\s*و?${GNUM}\\s*${U}?$`).exec(body);
      if (tri3) {
        const u = compatUnit(tri3[2], tri3[4], tri3[6]);
        const a = Number(tri3[1]), b = Number(tri3[3]), c = Number(tri3[5]);
        if (u !== false && a > 0 && b > 0 && c > 0) return {status:'exact',expected:r9(a+b+c),equation:`${a} + ${b} + ${c}`,quantity:'perimeter',shape:'triangle',inputUnit:u};
      }
    }
  }
  // 0d. Regular polygon perimeter (n * s)
  const POLY_N = {ثلاثي:3, رباعي:4, خماسي:5, سداسي:6, سباعي:7, ثماني:8, تساعي:9, عشاري:10};
  const polyDir = gNorm.match(new RegExp(`^${qAsk}محيط (?:ال)?(?:مضلع )?(?:(ثلاثي|رباعي|خماسي|سداسي|سباعي|ثماني|تساعي|عشاري) )?منتظم (?:الذي )?(.+)$`));
  const polyRev = gNorm.match(new RegExp(`^(?:اذا كان )?(?:ال)?(?:مضلع )?(?:(ثلاثي|رباعي|خماسي|سداسي|سباعي|ثماني|تساعي|عشاري) )?منتظم (.+?) ف?${qAsk}محيطه$`));
  if (polyDir || polyRev) {
    const named = polyDir?.[1] || polyRev?.[1] || '';
    const body = (polyDir?.[2] || polyRev[2]).replace(/^اذا كان /,'');
    let nSides = POLY_N[named] || null;
    if (!nSides) {
      const nm = /(?:عدد اضلاعه|له|ذو) (\d+)(?: اضلاع| ضلعا?)?/.exec(body);
      if (nm) nSides = Number(nm[1]);
    }
    const sm = new RegExp(`(?:طول (?:كل )?(?:ضلعه|ضلع(?: فيه)?)|ضلعه) ${GNUM}\\s*${U}?`).exec(body);
    if (nSides >= 3 && nSides <= 100 && sm) {
      const s = Number(sm[1]), u = sm[2] || null;
      if (s > 0 && Number.isFinite(nSides * s)) return {status:'exact',expected:r9(nSides*s),equation:`${nSides} × ${s}`,quantity:'perimeter',shape:'polygon',inputUnit:u};
    }
  }

  // 1. Fixed-point self-referential word problems (x op k = x)
  const sameTail = /(?:اعاد|اعادنا|يعيد|اعطي|اعطى|يعطي|يساوي|كان\s+الناتج|الناتج|يبقي|يبقى)[^؟?.!]{0,22}(?:نفس\s+العدد|العدد\s+نفسه|نفسه)|(?:gives|equals|returns|is)\s+(?:the\s+same\s+number|itself)/i;
  if (sameTail.test(clean)) {
    const divM = /(?:قسمت|قسمته|قسمناه|قسمنا|قسم|divid\w*)[^0-9\-]{0,18}(?:علي|على|by)\s*(-?\d+(?:\.\d+)?)/i.exec(clean);
    if (divM) {
      const k = Number(divM[1]);
      if (k === 0) return {status: 'impossible', reason: 'division_by_zero'};
      if (k === 1) return {status: 'ambiguous', reason: 'infinite_solutions'};
      return {status: 'exact', expected: 0, equation: `x / ${k} = x`};
    }
    const mulM = /(?:ضربت|ضربته|ضربناه|ضربنا|ضرب|multipl\w*)[^0-9\-]{0,18}(?:في|ب|by)\s*(-?\d+(?:\.\d+)?)/i.exec(clean);
    if (mulM) {
      const k = Number(mulM[1]);
      if (k === 1) return {status: 'ambiguous', reason: 'infinite_solutions'};
      return {status: 'exact', expected: 0, equation: `x * ${k} = x`};
    }
    const addSubM = /(?:اضفت|اضفنا|اضفناه|جمعت|جمعنا|جمعناه|طرحت|طرحنا|طرحناه|add\w*|subtract\w*)[^0-9\-]{0,20}(-?\d+(?:\.\d+)?)/i.exec(clean);
    if (addSubM) {
      const k = Number(addSubM[1]);
      if (k === 0) return {status: 'ambiguous', reason: 'infinite_solutions'};
      return {status: 'impossible', reason: 'no_solution'};
    }
  }

  // 2. One-step inverse word equations (x op a = b)
  const invMul = /(?:ضربت|ضربته|ضربناه|ضربنا|multipl\w*)[^0-9\-]{0,14}(?:في|ب|by)\s*(-?\d+(?:\.\d+)?)[^0-9\-]{1,28}(?:كان\s+الناتج|الناتج|يساوي|اعطي|اعطى|equals|gives)\s*(-?\d+(?:\.\d+)?)/i.exec(clean);
  if (invMul) {
    const a = Number(invMul[1]), b = Number(invMul[2]);
    if (a !== 0 && Number.isFinite(b / a)) return {status: 'exact', expected: Math.round((b / a) * 1e9) / 1e9, equation: `x * ${a} = ${b}`};
  }
  const invDiv = /(?:قسمت|قسمته|قسمناه|قسمنا|divid\w*)[^0-9\-]{0,14}(?:علي|على|by)\s*(-?\d+(?:\.\d+)?)[^0-9\-]{1,28}(?:كان\s+الناتج|الناتج|يساوي|اعطي|اعطى|equals|gives)\s*(-?\d+(?:\.\d+)?)/i.exec(clean);
  if (invDiv) {
    const a = Number(invDiv[1]), b = Number(invDiv[2]);
    if (a !== 0 && Number.isFinite(a * b)) return {status: 'exact', expected: Math.round((a * b) * 1e9) / 1e9, equation: `x / ${a} = ${b}`};
  }
  const invAdd = /(?:اضفت|اضفنا|جمعت|جمعنا|add\w*)[^0-9\-]{0,16}(-?\d+(?:\.\d+)?)[^0-9\-]{1,28}(?:كان\s+الناتج|الناتج|يساوي|اعطي|اعطى|equals|gives)\s*(-?\d+(?:\.\d+)?)/i.exec(clean);
  if (invAdd) {
    const a = Number(invAdd[1]), b = Number(invAdd[2]);
    return {status: 'exact', expected: Math.round((b - a) * 1e9) / 1e9, equation: `x + ${a} = ${b}`};
  }
  const invSub = /(?:طرحت|طرحنا|subtract\w*)[^0-9\-]{0,16}(-?\d+(?:\.\d+)?)[^0-9\-]{1,28}(?:كان\s+الناتج|الناتج|يساوي|اعطي|اعطى|equals|gives)\s*(-?\d+(?:\.\d+)?)/i.exec(clean);
  if (invSub) {
    const a = Number(invSub[1]), b = Number(invSub[2]);
    return {status: 'exact', expected: Math.round((b + a) * 1e9) / 1e9, equation: `x - ${a} = ${b}`};
  }

  // 3. Linear equation / substitution (fully anchored, handles both-sides vars, -x, k - x, a*x / d = c)
  const linRes = solveMaximalLinearEq(clean);
  if (linRes) return linRes.status === 'unsupported' ? null : linRes;

  // 4. Direct pure-numeric equality or inequality claim (for true/false stems; never partial-match algebraic equations)
  if (!/[سصxn]\s*[=+\-*×÷^²³]|[=+\-*×÷^²³]\s*[سصxn]/i.test(clean)) {
    const eqM = /(?:^|[\s:،؛(«"])([\d\s()+\-*×÷/^.√²³]+)\s*(=|>=|<=|>|<)\s*(-?\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?)(?=$|[\s؟?.!،؛)»"])/.exec(clean);
    if (eqM && /[+\-*×÷/^√²³]/.test(eqM[1])) {
      const lhs = evalArithExpr(eqM[1]);
      const rhs = evalArithExpr(eqM[3]);
      if (lhs !== null && rhs !== null) {
        const op = eqM[2];
        const claimTruth = op === '=' ? Math.abs(lhs - rhs) <= 1e-6 : (op === '>' ? lhs > rhs : (op === '<' ? lhs < rhs : (op === '>=' ? lhs >= rhs : lhs <= rhs)));
        return {status: 'claim', lhs, rhs, claimTruth};
      }
    }
  }

  // 4b. Direct percentage computation only (skip increase/decrease/discount/new-price word problems)
  if (!/(?:ارتفع|زاد|زياده|انخفض|خصم|تخفيض|نقص|الجديد|بعد|قبل|ربح|خساره|ضريبه|increase|decrease|discount|tax|after|new\s+price)/i.test(clean)) {
    const pctM = /^(?:ما|كم|احسب|اوجد|قيمه|ناتج|what\s+is|find|calculate)\s+(?:قيمه\s+|ناتج\s+|يساوي\s+)?(\d+(?:\.\d+)?)\s*%\s*(?:من|of)\s*(-?\d+(?:\.\d+)?)(?:\s*(?:ريال|ريالا|درجه|متر|سم|كجم)?)?$/i.exec(clean);
    if (pctM) {
      const p = Number(pctM[1]), n = Number(pctM[2]);
      if (Number.isFinite(p) && Number.isFinite(n)) return {status: 'exact', expected: Math.round(((p / 100) * n) * 1e9) / 1e9, equation: `${p}% * ${n}`};
    }
  }

  // 5. Direct arithmetic & fraction expression stem (symbolic, colon-prefixed, or verbal Arabic)
  if (/(?:مقلوب|نظير|معكوس|قرب|قدر|قارن|رتب|محيط|مساحه|متوسط|اذا\s+كان|(?:اوجد|احسب)\s+(?:بسط|مقام|ضعف|نصف)\s|\b(?:round|estimat))/i.test(clean)) return null;
  const simplestForm = /(?:في\s+|ب)?ابسط\s+صور[ةه]|(?:^|[:：]\s*)بسط(?:\s|[:：])|مبسط[ةها]?|simplest\s+form|lowest\s+terms|\bsimplify\b/i.test(clean);
  const tailStrip = /(?:\s+(?:في\s+ابسط\s+صور[ةه]|بابسط\s+صور[ةه]|مبسط[ةها]?|عل[ىي]\s+صور[ةه]\s+كسر(?:\s+مبسط)?|ككسر(?:\s+مبسط)?|بالكسور|يساوي|in\s+simplest\s+form|in\s+lowest\s+terms))+$/i;
  const evalExpr = raw => {
    const e = raw.replace(tailStrip, '').replace(/^[«"'\s]+|[»"'\s؟?._…]+$/g, '').replace(/\s*=\s*$/, '').trim();
    if (!e || !/[+\-*×÷/^√²³−–]/.test(e)) return null;
    if (/(?:÷|\/)\s*0(?:\.0+)?(?![.\d])/.test(e)) return {status: 'impossible', reason: 'division_by_zero'};
    const val = evalArithExpr(e);
    return val !== null ? {status: 'exact', expected: val, equation: e, ...(simplestForm ? {simplestForm: true} : {})} : null;
  };
  const stripped = clean
    .replace(/^(?:كم\s+يساوي|ما(?:\s+هو|\s+هي)?\s+(?:ناتج|حاصل|قيمه|مجموع|ابسط\s+صور[ةه])|احسب|اوجد|بسط|اكتب|اجمع|اطرح|اضرب|اقسم|ناتج|حاصل|قيمه|what\s+is|calculate|compute|evaluate|find|simplify)[^0-9√]*?(?=[-+]?\s*(?:[\d√]|\(\s*[-+]?\s*[\d(√]))/i, '');
  let res = evalExpr(stripped);
  if (res) return res;
  const cIdx = Math.max(clean.lastIndexOf(':'), clean.lastIndexOf('：'));
  if (cIdx > 0 && !/\d/.test(clean.slice(0, cIdx).replace(/^\S*\s*\d+\s*[.):\-]/, '')) && (res = evalExpr(clean.slice(cIdx + 1)))) {
    if (simplestForm || !/^(?:-?\d+\s*\/\s*\d+|\d{4}\/\d\d?\/\d\d?|\d\d?\/\d\d?\/\d{4})$/.test(res.equation)) return res;
  }
  const FNUM = '(-?\\d+(?:\\s*(?:و\\s*|\\s+)\\d+\\s*\\/\\s*\\d+|\\s*\\/\\s*\\d+|\\.\\d+)?)';
  const bodyNoTail = clean.replace(tailStrip, '').trim();
  const verbOp = new RegExp(`(?:جمع|مجموع)\\s+(?:الكسرين\\s*)?[:：\\s]*${FNUM}\\s*و\\s*${FNUM}$`).exec(bodyNoTail)
    || new RegExp(`(?:الفرق\\s+بين|طرح)\\s+(?:الكسرين\\s*)?[:：\\s]*${FNUM}\\s*(من|و)\\s*${FNUM}$`).exec(bodyNoTail)
    || new RegExp(`(?:ضرب)\\s+(?:الكسرين\\s*)?[:：\\s]*${FNUM}\\s*(?:في|و)\\s*${FNUM}$`).exec(bodyNoTail)
    || new RegExp(`(?:قسمه)\\s+(?:الكسرين\\s*)?[:：\\s]*${FNUM}\\s*(?:علي|على)\\s*${FNUM}$`).exec(bodyNoTail);
  if (verbOp) {
    const raw = verbOp[0], a = parseMathNumber(verbOp[1]), b = parseMathNumber(verbOp[verbOp.length - 1]);
    if (a !== null && b !== null) {
      let expr = null, expected = null;
      if (/^(?:جمع|مجموع)/.test(raw)) { expr = `${verbOp[1]} + ${verbOp[2]}`; expected = r9(a + b); }
      else if (/^(?:الفرق|طرح)/.test(raw)) {
        const rev = verbOp[2] === 'من';
        expr = rev ? `${verbOp[3]} - ${verbOp[1]}` : `${verbOp[1]} - ${verbOp[3]}`;
        expected = r9(rev ? b - a : a - b);
      } else if (/^ضرب/.test(raw)) { expr = `${verbOp[1]} × ${verbOp[2]}`; expected = r9(a * b); }
      else if (/^قسمه/.test(raw)) {
        if (Math.abs(b) < 1e-12) return {status: 'impossible', reason: 'division_by_zero'};
        expr = `${verbOp[1]} ÷ ${verbOp[2]}`; expected = r9(a / b);
      }
      if (expected !== null && Number.isFinite(expected)) return {status: 'exact', expected, equation: expr, ...(simplestForm ? {simplestForm: true} : {})};
    }
  }
  return null;
}

function hasInconsistentExplanationMath(explanation) {
  const s = toAsciiDigits(String(explanation ?? '')).replace(/(?<=\d)[٬,](?=\d{3}(?!\d))/g, '');
  if (!s) return false;
  // Boundary-anchored standalone numeric equality (supports ^, ², ³, √, /, parentheses; skips sub-expressions & remainder divisions)
  const re = /((?:√?\(?\s*-?\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?\s*\)?(?:[²³]|\^\d+)?\s*[+\-*×÷]\s*)+√?\(?\s*-?\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?\s*\)?(?:[²³]|\^\d+)?)\s*=\s*(-?\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?)/g;
  let m;
  while ((m = re.exec(s)) !== null) {
    const before = s.slice(0, m.index).trimEnd();
    const prevCh = before ? before[before.length - 1] : '';
    if (prevCh && /[\dسصxnA-Za-z+\-*×÷/^²³√=]/.test(prevCh)) continue;
    const afterRaw = s.slice(m.index + m[0].length);
    const after = afterRaw.trimStart();
    const nextCh = after ? after[0] : '';
    if (nextCh && (/[\dسصxn+\-*×÷/^²³√=]/.test(nextCh) || (nextCh === '.' && /\d/.test(after[1] || '')))) continue;
    // Skip Euclidean division with remainder (e.g. "11 ÷ 4 = 2 والباقي 3", "50 ÷ 7 = 7 أسابيع كاملة والباقي 1")
    if (/[÷/]/.test(m[1]) && /(?:والباقي|الباقي|باقي|remainder)/i.test(afterRaw.slice(0, 32))) continue;
    const lhs = evalArithExpr(m[1]);
    const rhs = evalArithExpr(m[2]);
    if (lhs !== null && rhs !== null && Math.abs(lhs - rhs) > 1e-4) return true;
  }
  return false;
}

function optionNormKey(raw) {
  return toAsciiDigits(String(raw ?? ''))
    .replace(/\u0640/g, '')
    .replace(/\s+/g, ' ').trim()
    .replace(/\s*([+\-*×÷/=<>≤≥≠±^²³√{}()\[\]|:,%])\s*/g, '$1');
}

export function resolveOptionIndex(answerKey, options, rawItem = null, {strict = true} = {}) {
  const texts = options.map(o => (typeof o === 'object' && o ? String(o.text ?? o.label ?? '') : String(o ?? '')).trim());
  const ids = options.map((o, i) => (typeof o === 'object' && o && o.id ? String(o.id) : `opt_${i + 1}`));
  if (rawItem) {
    if (Number.isInteger(rawItem.correctIndex) && rawItem.correctIndex >= 0 && rawItem.correctIndex < texts.length && (answerKey == null || answerKey === '')) return rawItem.correctIndex;
    if (Number.isInteger(rawItem.key) && rawItem.key >= 0 && rawItem.key < texts.length && (answerKey == null || answerKey === '')) return rawItem.key;
    if (rawItem.correctOptionId) {
      const ci = ids.indexOf(String(rawItem.correctOptionId));
      if (ci >= 0 && (answerKey == null || answerKey === '')) return ci;
    }
  }
  if (!strict && typeof answerKey === 'number' && Number.isInteger(answerKey) && answerKey >= 0 && answerKey < texts.length) return answerKey;
  const ak = String(answerKey ?? '').trim();
  if (!ak || PLACEHOLDER_RE.test(ak)) return -1;
  let idx = texts.indexOf(ak);
  if (idx >= 0) return idx;
  idx = ids.indexOf(ak);
  if (idx >= 0) return idx;
  if (typeof answerKey === 'number' && Number.isInteger(answerKey) && answerKey >= 0 && answerKey < texts.length) return answerKey;
  const optM = /^opt_([1-6])$/i.exec(ak);
  if (optM) {
    const oi = Number(optM[1]) - 1;
    if (oi >= 0 && oi < texts.length) return oi;
  }
  const akKey = optionNormKey(ak);
  if (akKey) {
    const kHits = [];
    for (let i = 0; i < texts.length; i++) if (optionNormKey(texts[i]) === akKey) kHits.push(i);
    if (kHits.length === 1) return kHits[0];
  }
  const akNorm = normAr(ak);
  if (akNorm && !/[+\-*×÷/=<>≤≥≠±^²³√{}()]/.test(toAsciiDigits(ak))) {
    const nHits = [];
    for (let i = 0; i < texts.length; i++) if (normAr(texts[i]) === akNorm) nHits.push(i);
    if (nHits.length === 1) return nHits[0];
  }
  const cl = ak.replace(/^[\(\[\s]+|[\)\]\.\-:\s]+$/g, '').toLowerCase();
  if (Object.hasOwn(OPT_LETTER, cl) && OPT_LETTER[cl] < texts.length) return OPT_LETTER[cl];
  const cd = toAsciiDigits(cl);
  if (/^[1-6]$/.test(cd) && Number(cd) - 1 < texts.length) return Number(cd) - 1;
  return -1;
}

export function verifyMathItem(item) {
  const errors = [];
  const type = clip(item?.type || 'mcq', 32).toLowerCase();
  const stem = String(item?.stem ?? item?.q ?? '');
  const exp = String(item?.explanation ?? item?.e ?? '');
  const solved = solveMathStem(stem);
  let verified = false;

  if (hasInconsistentExplanationMath(exp)) errors.push('explanation_inconsistent');
  if (!solved) return {checked: false, solved: null, errors};

  if (solved.status === 'impossible' || solved.status === 'ambiguous') {
    errors.push(solved.status === 'impossible' ? 'no_correct_option' : 'math_impossible_or_ambiguous');
    errors.push('math_impossible_or_ambiguous');
    return {checked: true, solved, errors: [...new Set(errors)]};
  }

  if (type === 'true_false' && solved.status === 'claim') {
    const akNorm = normAr(item?.answerKey);
    const isT = item?.answerKey === true || TF_TRUE.has(akNorm) || item?.correctIndex === 0 || item?.answerKey === 'opt_1';
    const isF = item?.answerKey === false || TF_FALSE.has(akNorm) || item?.correctIndex === 1 || item?.answerKey === 'opt_2';
    if ((isT && !solved.claimTruth) || (isF && solved.claimTruth)) errors.push('wrong_key');
    return {checked: true, solved, errors: [...new Set(errors)]};
  }

  if (solved.status === 'exact') {
    const area=solved.quantity==='area';
    const geometry=area || solved.quantity==='perimeter';
    const readValue=value=>{
      if(!geometry)return parseMathNumber(value);
      const input=toAsciiDigits(String(value)).replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/[أإآٱ]/g,'ا').trim().replace(/ة/g,'ه');
      const unit=/(?:\s+|(?<=\d))(وحده|وحدات|وحدتان|سم|سنتيمترات|سنتيمتران|سنتيمترا?|كم|كيلومترات|كيلومتران|كيلومترا?|ملم|مل?ليمترات|مل?ليمتران|مل?ليمترا?|امتار|متران|مترا?|م)(?:\s*(\^?2|²|مربع[ها]?))?$/.exec(input);
      if(!unit)return parseMathNumber(input);
      const u1=unit[1], label=u1.startsWith('س')?'سم':u1.startsWith('ك')?'كم':u1.startsWith('مل')?'ملم':u1.startsWith('و')?null:'م';
      if(area!==Boolean(unit[2]) || (label && solved.inputUnit && label!==solved.inputUnit))return null;
      return parseMathNumber(input.slice(0,unit.index).trim());
    };
    const matchesExpected=(val, rawText)=>val!==null && Math.abs(val - solved.expected) <= 1e-6 && (!solved.simplestForm || isReducedOption(rawText));
    if (solved.quantity) {
      const statement=toAsciiDigits(exp).replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/[أإآٱ]/g,'ا');
      const claims=statement.matchAll(/(?:الاجاب[ةه]|الجواب|الناتج|الحل|المتوسط(?: الحسابي)?|المساح[ةه]|المحيط)(?: الصحيح[ةه]?)?\s*(?:(?:هي|هو|تساوي|يساوي)\s*)?[:=]?\s*([-+]?\d+(?:\.\d+)?)(?![\d\/]|[.]\d|\s*[×*÷+\/])/g);
      const results=[...claims];
      if(area && (solved.shape==='rectangle'||solved.shape==='square'))results.push(...statement.matchAll(/\d+(?:\.\d+)?\s*[×*x]\s*\d+(?:\.\d+)?\s*=\s*(\d+(?:\.\d+)?)(?!\d|[.]\d)/g));
      if (results.some(m=>Math.abs(Number(m[1])-solved.expected)>1e-6) ||
          (solved.quantity==='perimeter' && /^نضرب الطول في العرض[. ]*$/.test(statement.trim())))errors.push('explanation_inconsistent');
    } else if (exp.trim()) {
      const bareEq = /^\s*(?:[-+]?\d+(?:\.\d+)?)\s*[+−\-×*÷\/]\s*(?:[-+]?\d+(?:\.\d+)?)\s*=\s*([-+]?\d+(?:\.\d+)?)\s*[.،؛]?\s*$/.exec(toAsciiDigits(exp).trim());
      if (bareEq && Math.abs(Number(bareEq[1]) - solved.expected) > 1e-6) errors.push('explanation_inconsistent');
    }
    if (type === 'mcq') {
      const opts = Array.isArray(item?.options) ? item.options : (Array.isArray(item?.o) ? item.o : []);
      const optTexts = opts.map(o => (typeof o === 'object' && o ? String(o.text ?? o.label ?? '') : String(o ?? '')).trim());
      const matchingIndices = [];
      let numericOptCount = 0;
      for (let i = 0; i < optTexts.length; i++) {
        const n = readValue(optTexts[i]);
        if (n !== null) {
          numericOptCount++;
          if (matchesExpected(n, optTexts[i])) matchingIndices.push(i);
        }
      }
      if (geometry || solved.quantity==='mean' || numericOptCount >= 2) {
        verified = true;
        if (matchingIndices.length === 0) errors.push('no_correct_option');
        else if (matchingIndices.length > 1) errors.push('multiple_correct_options');
        const resolvedIdx = resolveOptionIndex(item?.answerKey, opts, item);
        if (resolvedIdx >= 0) {
          const chosenNum = readValue(optTexts[resolvedIdx]);
          if (!matchesExpected(chosenNum, optTexts[resolvedIdx])) errors.push('wrong_key');
        } else if (item?.answerKey != null && item.answerKey !== '') {
          const akNum = readValue(item.answerKey);
          if (akNum !== null && !matchesExpected(akNum, item.answerKey)) errors.push('wrong_key');
        }
      }
    } else if (type === 'short_answer' || type === 'fill_blank' || type === 'numeric') {
      verified = true;
      const akNum = readValue(item?.answerKey);
      if (!matchesExpected(akNum, item?.answerKey)) errors.push('wrong_key');
    }
  }
  return {checked: verified, solved, errors: [...new Set(errors)]};
}

// ============================================================================
// AI-02 / AI-03 / AI-06: Structural + Semantic Question Item Validator
// ============================================================================
const TEXT_STIMULUS_REF_RE = /(?:هذا\s+الكتاب|هذه\s+القصه|هذا\s+النص|هذه\s+الفقره|هذه\s+القطعه|النص\s+السابق|النص\s+المرفق|القطعه\s+السابقه|الفقره\s+السابقه|الشخص\s+الذي\s+يقرا|الولد\s+الذي\s+يقرا|الشخص\s+في\s+هذا|في\s+هذا\s+الكتاب|في\s+هذه\s+القصه|في\s+النص\s+اعلاه|حسب\s+النص|وفقا\s+للنص)|\b(?:in\s+this\s+(?:book|story|passage|text)|in\s+the\s+(?:story|passage|text)|according\s+to\s+the\s+(?:passage|text|story|book))\b/i;
const MEDIA_STIMULUS_REF_RE = /(?:الشكل\s+(?:المجاور|المقابل|اعلاه|ادناه)|الصوره\s+(?:المجاوره|المقابله|اعلاه|ادناه)|الرسم\s+(?:المجاور|البياني\s+المجاور)|الجدول\s+(?:المجاور|المقابل)|استمع\s+(?:الي|ل)المقطع|المقطع\s+الصوتي)|\b(?:in\s+the\s+(?:figure|diagram|image|chart|graph|table)\s*(?:above|below|shown)?|listen\s+to\s+the\s+(?:audio|recording|clip))\b/i;
const PERSON_NAME_ASK_RE = /(?:ما\s+(?:هو\s+)?اسم\s+(?:الشخص|الولد|البنت|الطالب|الطالبه|الرجل|المراه|الصديق|البطل|القاري)(?=$|[\s؟?.!،]))|\bwhat\s+is\s+the\s+name\s+of\s+the\s+(?:boy|girl|person|man|woman|student|reader|character)\b/i;
const MORPHOLOGY_STEM_RE = /(?:جمع|مفرد|مثني|مضاد|مرادف|ضد|معني|اعراب|وزن|جذر\s+كلمه|صيغه|حركه|تشكيل|تكتب\s+كلمه|الكتابه\s+الاملاييه|تنوين|لام\s+قمريه|لام\s+شمسيه|\bplural\b|\bsingular\b|\bantonym\b|\bsynonym\b|\bpast\s+tense\b)/i;
const INLINE_PASSAGE_RE = /«[^»]{18,}»|"[^"]{24,}"|(?:^|\s)(?:اقرا|اقرأ|read)\s*(?:النص|الفقره|القطعه)?\s*[:«"]/i;
const DIRECTION_AK_RE = /^(?:الي|الى|نحو|باتجاه)?\s*(?:ال)?(?:يمين|يسار|امام|خلف|اعلي|اسفل|شرق|غرب|شمال|جنوب)$/;
const NON_MATH_DOMAIN_RE = /(?:اشجار|شجره|نبات|جذور\s+سنويه|اوراق\s+النبات|بناء\s+ضويي|غلاف\s+جوي|صحراء|كوكب|حيوان|خليه\s+حيه|لون\s+السماء|غزوه|سوره|تاريخ\s+الدوله)/;
const MATH_SIGNAL_RE = /\d|(?:عدد|اعداد|جمع|طرح|ضرب|قسمه|كسر|كسور|نسبه|معادله|متباينه|زاويه|مثلث|مربع|مستطيل|دايره|مساحه|محيط|حجم|احتمال|متوسط|وسيط|منوال|داله|مصفوفه|اس|جذر\s+تربيعي|اولي|مضاعف|قاسم|احداثي|ميل|هندسه|قياس|سنتيمتر|متر|كيلو|ريال|ساعه|دقيقه|درجه|ناتج|حاصل|مجموع|فرق|يساوي|اكبر|اصغر|number|equation|angle|area|fraction|sum|product|triangle|circle|percent|ratio|algebra|geometry)/i;
const COLLOQUIAL_OR_JARGON_RE = /(?:^|\s)(?:الجاز|الايمان\s+البييي|الايتمام\s+البييي|الايتمان\s+البييي)(?:\s|$)/;
const META_EXP_RE = /(?:هذا\s+السوال\s+يهدف\s+الي\s+اختبار\s+القدره|يحفظ\s+الطالب\s+(?:اسم|نوع|اللغه))/;

function stripArAffix(w) {
  let s = w;
  if (s.length >= 4 && /^[وبفلك]ال/.test(s)) s = s.slice(3);
  else if (s.length >= 4 && s.startsWith('ال')) s = s.slice(2);
  else if (s.length >= 4 && /^لل/.test(s)) s = s.slice(2);
  else if (s.length >= 4 && /^[وبفلك]/.test(s) && !/^(?:ماء|جو|شمس|نار|دم|يد|فم)$/.test(s)) {
    const rest = s.slice(1);
    if (rest.length >= 3) s = rest;
  }
  return s;
}

function arConsonantBase(w) {
  let s = stripArAffix(w).replace(/(?:يه|يون|ين|ون|ات|ان|ها|هم|هن|كم|ي|ه)$/g, '');
  if (s.length >= 4) s = s.replace(/[واي]/g, '');
  return s;
}

function hasAnswerLeakedInStem(stem, answerKey, explanation, options = []) {
  const sNorm = normAr(stem);
  const aNorm = normAr(answerKey);
  if (!sNorm || !aNorm || MORPHOLOGY_STEM_RE.test(sNorm)) return false;
  // Numeric / fraction / time / measurement / trig answers are not lexical tautologies
  if (/\d/.test(toAsciiDigits(answerKey)) || /\b(?:sin|cos|tan|csc|sec|cot|log|ln)\b|[θπ]/i.test(String(answerKey))) return false;
  if (DIRECTION_AK_RE.test(aNorm)) return false;

  // Circular explanation check: "يحتوي الماء على 100% من الماء" / "يتكون الماء من الماء"
  const eNorm = normAr(explanation);
  if (eNorm) {
    const circM = /(?:يحتوي|يتكون|تتكون)\s+(\S+)\s+(?:علي\s+100\s+)?من\s+(\S+)/.exec(eNorm);
    if (circM && stripArAffix(circM[1]) === stripArAffix(circM[2]) && stripArAffix(circM[1]).length >= 2) return true;
  }

  // Inline passage / reading comprehension questions legitimately quote the answer inside the passage
  if (INLINE_PASSAGE_RE.test(String(stem))) return false;

  const stemWords = sNorm.split(' ').filter(Boolean);
  const stemStripped = stemWords.map(stripArAffix);

  // If >=2 MCQ options appear in the stem (data set / scenario / food chain / sentence analysis), it is not an answer leak
  if (Array.isArray(options) && options.length >= 2) {
    let optMatches = 0;
    for (const o of options) {
      const ot = normAr(typeof o === 'object' && o ? (o.text ?? o.label ?? '') : o);
      if (!ot) continue;
      const ows = ot.split(' ').filter(w => w.length >= 2 && !['في', 'من', 'الي', 'علي', 'عن', 'هو', 'هي', 'ان', 'فقط', 'دايما'].includes(w));
      if (!ows.length) continue;
      const firstBase = stripArAffix(ows[0]);
      if (firstBase.length >= 2 && stemStripped.some(sw => sw === firstBase || (firstBase.length >= 3 && sw.startsWith(firstBase)))) optMatches++;
    }
    if (optMatches >= 2) return false;
  }

  // Scenario label references (e.g. "النقطة س", "الطبقة س") and proper geographic/mine names ("منجم مهد الذهب")
  const rawAkWords = aNorm.split(' ').filter(w => w && !['في', 'من', 'الي', 'علي', 'عن', 'هو', 'هي', 'ان', 'the', 'of', 'in', 'to', 'and', 'a'].includes(w));
  if (rawAkWords.some(w => w.length === 1 && !/\d/.test(w))) return false;
  const akWords = rawAkWords.filter(w => w.length >= 2 || /\d/.test(w));
  if (!akWords.length || akWords.length > 2) return false;
  if (akWords.length === 1 && new RegExp(`(?:منجم|مدينه|جبل|وادي|بحر|نهر|مضيق|جزيره)\\s+(?:\\S+\\s+)?(?:ال)?${stripArAffix(akWords[0])}`).test(sNorm)) return false;

  // Trigger only when ALL content words of the short answerKey are leaked in the stem
  let matchedAll = true;
  for (const aw of akWords) {
    const ab = stripArAffix(aw);
    if (ab.length < 2) { matchedAll = false; break; }
    const directHit = stemStripped.some(sw => sw === ab || sw === `${ab}ي` || sw === `${ab}يه` || (ab.length >= 3 && sw.length >= 3 && (sw === `${ab}ه` || `${sw}ي` === ab)));
    if (directHit) continue;
    // Nisba/broken-plural root overlap (e.g. الجذري <-> الجذور, الجوي <-> الجو, الشمسية <-> الشمس)
    const aCons = arConsonantBase(aw);
    const nisbaHit = aCons.length >= 3 && stemWords.some(sw => {
      const sb = stripArAffix(sw);
      return /(?:ي|يه)$/.test(sb) && arConsonantBase(sw) === aCons;
    });
    if (!nisbaHit) { matchedAll = false; break; }
  }
  return matchedAll;
}

function checkScientificFacts(item) {
  const type = clip(item?.type || 'mcq', 32).toLowerCase();
  const sNorm = normAr(item?.stem ?? item?.q ?? '');
  const aNorm = normAr(item?.answerKey ?? '');
  const eNorm = normAr(item?.explanation ?? item?.e ?? '');
  const combo = `${aNorm} ${eNorm}`;
  const errs = [];

  // 1. Plant leaves function
  if (/(?:دور|وظيفه|اهميه)\s+(?:ال)?اوراق/.test(sNorm) && /نبات/.test(sNorm)) {
    const hasWrongLeaf = /(?:تخزين\s+المياه|تخزين\s+الماء|امتصاص\s+الماء\s+والاملاح|مراقبه\s+حركه\s+الضوء)/.test(combo);
    const hasPhoto = /(?:بناء\s+ضويي|تمثيل\s+ضويي|صنع\s+الغذاء|تبادل\s+الغازات|النتح)/.test(combo);
    if (hasWrongLeaf && !hasPhoto) errs.push('scientific_error');
  }
  // 2. Plant roots falsely doing photosynthesis
  if (/(?:دور|وظيفه)\s+(?:ال)?جذور/.test(sNorm) && /نبات/.test(sNorm)) {
    if (/(?:بناء\s+ضويي|صنع\s+الغذاء\s+بالضوء)/.test(combo) && !/(?:امتصاص|تثبيت)/.test(combo)) errs.push('scientific_error');
  }
  // 3. Pure water freezing / melting / boiling temperature
  if (/ماء/.test(sNorm) && /(?:تجمد|يتجمد|انصهار|ينصهر|غليان|يغلي)/.test(sNorm)) {
    const isBoil = /غليان|يغلي/.test(sNorm);
    const expectedTemp = isBoil ? 100 : 0;
    const tempM = /(-?\d+(?:\.\d+)?)\s*(?:درجه|موي|°|c\b)/i.exec(toAsciiDigits(sNorm));
    if (type === 'true_false' && tempM) {
      const stated = Number(tempM[1]);
      const claimTrue = Math.abs(stated - expectedTemp) <= 1;
      const akIsTrue = item?.answerKey === true || TF_TRUE.has(aNorm) || item?.correctIndex === 0 || item?.answerKey === 'opt_1';
      const akIsFalse = item?.answerKey === false || TF_FALSE.has(aNorm) || item?.correctIndex === 1 || item?.answerKey === 'opt_2';
      if ((akIsTrue && !claimTrue) || (akIsFalse && claimTrue)) errs.push('scientific_error');
    } else if (type !== 'true_false' && !tempM) {
      const ansTemp = parseMathNumber(toAsciiDigits(aNorm).replace(/[^\d.\-]/g, ''));
      if (ansTemp !== null && Math.abs(ansTemp - expectedTemp) > 1) errs.push('scientific_error');
    }
  }
  // 4. Most abundant gas in air
  if (/(?:المكون\s+الرييسي|الغاز\s+الاكثر\s+وفره|اكثر\s+غاز)\s+(?:في\s+)?(?:ال)?هواء/.test(sNorm)) {
    if (aNorm && !/نيتروجين|الازوت|nitrogen/.test(aNorm) && /(?:اكسجين|كربون|هيليوم|هيدروجين|نيون|ارجون|ماء)/.test(aNorm)) {
      errs.push('scientific_error');
    }
  }
  // 5. Photosynthesis gas absorbed
  if (/تمتص|يمتص/.test(sNorm) && /نبات/.test(sNorm) && /(?:غذاء|بناء\s+ضويي|تمثيل\s+ضويي)/.test(sNorm)) {
    if (/اكسجين|نيتروجين|هيليوم/.test(aNorm) && !/ثاني\s+اكسيد\s+الكربون/.test(aNorm)) errs.push('scientific_error');
  }
  return errs;
}

function passageText(value) { return String(typeof value === 'string' ? value : value?.text || value?.body || '').trim(); }
function languageMismatch(value, target, {required = false, subject, option} = {}) {
  const text = String(value || '').trim();
  if (!text) return false;
  const ar = (text.match(/[\u0621-\u063A\u0641-\u064A]/g) || []).length;
  const words = text.match(/[A-Za-z]+/g) || [];
  const neutral = word => word.length === 1 || /^(?:sin|cos|tan|log|ln|sqrt|frac|dfrac|tfrac|times|cdot|div|left|right|pm|le|ge|cm|mm|km|kg|ml|mol|Hz|Pa|DNA|RNA|CPU|HTML)$/i.test(word) || /^(?:[A-Z][a-z]?)+$/.test(word);
  const prose = words.filter(word => !neutral(word));
  const latin = prose.join('').length;
  if (target === 'en') return required && words.join('').length < 3 && ar > 0;
  if (target !== 'ar') return false;
  // Subject-specific notation is not prose. Keep full English sentences blocking.
  if (option && ['science','biology'].includes(subject) && /^[a-zA-Z]{2}$/.test(text) && text[0].toLowerCase()===text[1].toLowerCase()) return false;
  if (subject === 'physics' && words.every(w=>neutral(w)||/^(?:lm|lx|micro[FC]|mJ|ohm|days)$/.test(w))) return false;
  if (subject === 'chemistry' && (words.every(w=>neutral(w)||w==='Keq') || (ar && option && words.length===1))) return false;
  if (subject === 'digital') {
    if (option && (ar && words.length<=3 || /^[a-zA-Z][\w-]*$/.test(text) || /^<[^<>]{1,72}>$/.test(text) || /[=(\[]/.test(text) && words.length<9)) return false;
    if (ar && (words.length<=2 || /[={}()]/.test(text) && /\b(?:if|for|print|margin|padding|div)\b/.test(text))) return false;
  }
  // Arabic prefixes such as "اختر" do not make a following English sentence
  // Arabic. Short variables, chemical symbols and units remain legitimate.
  if (prose.length && (!ar || prose.length >= 4 || latin > ar * 0.8)) return true;
  return required && !ar && words.length > 0 && prose.length > 0;
}
function studentLanguageFields(q) {
  const fields = [];
  const add = (path, value) => { if (typeof value === 'string' && value.trim()) fields.push([path, value]); };
  for (const [i, o] of (q.options || []).entries()) add(`options.${i}`, o && typeof o === 'object' ? o.text ?? o.label : o);
  add('passage', passageText(q.passage)); add('media.caption', q.media?.caption);
  for (const name of ['items','targets','categories','labelBank','sectionWordBank']) for (const [i, value] of (Array.isArray(q[name]) ? q[name] : []).entries()) add(`${name}.${i}`, value && typeof value === 'object' ? value.text ?? value.label : value);
  for (const [id, node] of Object.entries(q.nodes || {})) { add(`nodes.${id}`,node?.text); for(const [i, choice] of (Array.isArray(node?.choices) ? node.choices : []).entries()) add(`nodes.${id}.choices.${i}`, choice?.label); }
  return fields;
}

// A matching picture label is only a possible cue. Explicit answer labels or
// answer/key attributes are stronger evidence and remain blocking errors.
function authoritativeAnswerView(question) {
  const view = {...question};
  for (const key of ['correctOptionId','correctOptionIds','correctIndex','correctIndices','correctOptionText','correctSlotLetter','c','key','correct']) delete view[key];
  return view;
}
function explicitVisualAnswerLeak(q) {
  const resolved = resolveAnswerByOptionId(authoritativeAnswerView(q));
  const answers = resolved.correctTexts?.length ? resolved.correctTexts : ['string', 'number'].includes(typeof q.answerKey) ? [String(q.answerKey)] : [];
  const mediaList = [q.media, ...['options','items','targets','categories'].flatMap(field => (Array.isArray(q[field]) ? q[field] : []).map(item => item?.media))].filter(media => media && typeof media === 'object');
  const texts = mediaList.flatMap(media => [media.alt, media.caption, media.svg, media.src]).filter(value => typeof value === 'string');
  for (const answer of answers) {
    const value = String(answer).trim();
    if (!value || value.length > 500) continue;
    const literal = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const marker = new RegExp(`(?:الإجابة|الاجابة|الجواب|الحل|answer|solution)(?:\\s+(?:الصحيحة|الصحيح|correct|key))?\\s*[:=]\\s*["']?${literal}(?=$|[^\\p{L}\\p{N}])`, 'iu');
    if (texts.some(text => marker.test(text))) return true;
    for (const match of mediaList.map(media => String(media.svg || '')).join('\n').matchAll(/data-(?:answer|key|solution)\s*=\s*["']([^"']+)["']/gi)) {
      if (normAr(match[1]) === normAr(value)) return true;
    }
  }
  return false;
}

function answerKeyReview(questions, opts = {}) {
  if (opts.studentOnly === true || opts.role === 'student' || opts.mode === 'student') return null;
  const entries = [];
  const add = (question, itemIndex) => {
    if (!question || typeof question !== 'object') return;
    if (Array.isArray(question.subQuestions) && question.subQuestions.length) question.subQuestions.forEach(child => add(child, itemIndex));
    else entries.push({question, itemIndex});
  };
  questions.forEach((question, index) => add(question, index + 1));
  const analysis = analyzeAnswerKeyPatterns(entries.map(entry => authoritativeAnswerView(entry.question)));
  const codes = [];
  if (analysis.dominantSkew) codes.push('answer_key_dominance');
  if (analysis.cyclicForward || analysis.cyclicBackward || analysis.periodicPeriod) codes.push('answer_key_periodicity');
  if (analysis.mcqCount >= 5 && analysis.maxRun >= 3) codes.push('answer_key_run');
  if (analysis.lengthOutliers.length || (analysis.mcqCount >= 5 && (analysis.strictlyLongestRatio >= .6 || analysis.strictlyShortestRatio >= .6))) codes.push('answer_length_pattern');
  const visualFindings = analysis.visualLeaks.map(leak => ({...leak, itemIndex: entries[leak.slot - 1]?.itemIndex || leak.slot, code:'answer_visual_cue', severity:'advisory'}));
  return {schema:'wisaa.answer_key_review.v1', statisticalCodes:codes, visualFindings, needsTeacherReview:codes.length > 0 || visualFindings.length > 0, automaticReordering:false, analysis};
}

export function validateQuestionItem(rawItem, spec = {}, opts = {}) {
  const strict = opts.strict !== false; // strict=true for AI generation; strict=false for export gate compatibility
  const structuralErrors = [];
  const semanticErrors = [];
  const warnings = [];
  if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
    return {valid: false, structuralValid: false, semanticValid: false, criticalErrors: ['invalid_item'], structuralErrors: ['invalid_item'], semanticErrors: [], warnings: [], needsHumanReview: false, normalized: null};
  }
  let authoredData;
  try { authoredData = copyQuestionRecord(rawItem); }
  catch { return {valid: false, structuralValid: false, semanticValid: false, criticalErrors: ['invalid_item'], structuralErrors: ['invalid_item'], semanticErrors: [], warnings: [], needsHumanReview: false, normalized: null}; }
  if (Array.isArray(authoredData.reviewWarnings)) {
    const inherited = authoredData.reviewWarnings.filter(w => typeof w === 'string' && w.trim());
    // These flags belong to the previous batch distribution, not to this
    // item's correctness. Recompute them without turning a recheck into quarantine.
    if (inherited.length && inherited.every(code => ANSWER_KEY_ADVISORIES.has(code))) authoredData.needsHumanReview = false;
    warnings.push(...inherited.filter(w => !ANSWER_KEY_ADVISORIES.has(w) && !(w === 'manual_type_without_rubric' && Array.isArray(authoredData.rubric) && authoredData.rubric.length)));
  }

  const rawType = clip(rawItem.type || rawItem.qtype || 'mcq', 32).toLowerCase();
  const stem = clip(rawItem.stem ?? rawItem.q ?? rawItem.question, 1000);
  const explanation = clip(rawItem.explanation ?? rawItem.e, 800);
  const rawOpts = Array.isArray(rawItem.options) ? rawItem.options : (Array.isArray(rawItem.o) ? rawItem.o : []);
  let rawAk = rawItem.answerKey ?? rawItem.answer ?? rawItem.correctAnswer;
  const suppliedPassage = passageText(rawItem.passage);
  const matchedPassage = rawItem.passageId && Array.isArray(spec.passages) ? spec.passages.find(p => String(p?.id) === String(rawItem.passageId) && passageText(p)) : null;
  const resolvedPassage = suppliedPassage ? rawItem.passage : matchedPassage || null;
  const effectiveStudentOnly = opts.studentOnly === true || (opts.role === 'student' && isVerifiedPublicBankItem(rawItem));
  const base = validateQuestionRecord({...rawItem, reviewWarnings:[...warnings], needsHumanReview:authoredData.needsHumanReview, type:rawType, stem, options:rawOpts, answerKey:rawAk, explanation, ...(resolvedPassage ? {passage:resolvedPassage} : {})}, {nested:opts.nested === true, studentOnly:effectiveStudentOnly, role:opts.role});
  structuralErrors.push(...base.errors);
  warnings.push(...base.warnings);
  if (base.normalized) {
    authoredData = base.normalized;
    rawAk = base.normalized.answerKey;
  }
  if (rawItem.passageId && !resolvedPassage) structuralErrors.push('unresolved_passage');

  // --- STRUCTURAL CHECKS ---
  if (!ALL_WISAA_TYPES.includes(rawType)) structuralErrors.push('unsupported_type');
  if (Array.isArray(spec.types) && spec.types.length && !spec.types.includes(rawType)) structuralErrors.push('type_mismatch');
  if (stem.length < (strict ? 6 : 3) || PLACEHOLDER_RE.test(stem)) structuralErrors.push('empty_or_short_stem');

  let normalizedOpts = [];
  let normalizedAk = rawAk;
  let acceptedAnswers = null;
  let correctIndex = null;

  if (rawType === 'mcq') {
    const clean = [];
    const seenNorm = new Set();
    let dupOpt = false;
    for (const o of rawOpts.slice(0, 12)) {
      const txt = clip(typeof o === 'object' && o ? (o.text ?? o.label) : o, 300);
      const media = o && typeof o === 'object' && o.media && typeof o.media === 'object' ? o.media : null;
      const image = media && String(media.src || media.svg || '').trim();
      if ((!txt || PLACEHOLDER_RE.test(txt)) && !image) continue;
      const numVal = strict ? parseMathNumber(txt) : null;
      const key = numVal !== null ? `num:${Math.round(numVal * 1e6)}` : `txt:${optionNormKey(txt)}|image:${image || ''}`;
      if (seenNorm.has(key)) dupOpt = true;
      seenNorm.add(key);
      clean.push({id: typeof o === 'object' && o && o.id != null ? String(o.id) : `opt_${clean.length + 1}`, text: txt, ...(media ? {media} : {})});
    }
    if (dupOpt) structuralErrors.push('duplicate_options');
    if (clean.length < (strict ? 3 : 2)) structuralErrors.push('invalid_options');
    normalizedOpts = clean;
    const idx = resolveOptionIndex(rawAk, clean, authoredData, {strict});
    if (idx < 0 && !effectiveStudentOnly) structuralErrors.push('missing_answer_key');
    else if (idx >= 0) {
      correctIndex = idx;
      // An image-only choice has no label. Keep its key stable across shuffles.
      normalizedAk = clean[idx].text || clean[idx].id;
    }
  } else if (rawType === 'true_false') {
    const isEn = spec.language === 'en' && /[A-Za-z]{3,}/.test(stem) && !/[\u0600-\u06FF]/.test(stem);
    normalizedOpts = isEn ? [{id: 'opt_1', text: 'True'}, {id: 'opt_2', text: 'False'}] : [{id: 'opt_1', text: 'صواب'}, {id: 'opt_2', text: 'خطأ'}];
    if (rawAk === true || rawAk === 'opt_1' || (rawAk == null && rawItem.correctIndex === 0)) {
      normalizedAk = normalizedOpts[0].text; correctIndex = 0;
    } else if (rawAk === false || rawAk === 'opt_2' || (rawAk == null && rawItem.correctIndex === 1)) {
      normalizedAk = normalizedOpts[1].text; correctIndex = 1;
    } else {
      const an = normAr(rawAk);
      if (TF_TRUE.has(an)) { normalizedAk = normalizedOpts[0].text; correctIndex = 0; }
      else if (TF_FALSE.has(an)) { normalizedAk = normalizedOpts[1].text; correctIndex = 1; }
      else if (!effectiveStudentOnly) structuralErrors.push('missing_answer_key');
    }
  } else if (rawType === 'fill_blank' || rawType === 'short_answer' || rawType === 'numeric') {
    const keys = Array.isArray(rawAk) ? rawAk : [rawAk];
    if (rawType !== 'numeric') acceptedAnswers = [...new Set([...keys, ...(Array.isArray(rawItem.acceptedAnswers) ? rawItem.acceptedAnswers : [])].filter(v => v != null && (typeof v === 'string' || typeof v === 'number')).map(v => clip(v, 400)).filter(v => v && !PLACEHOLDER_RE.test(v)))];
    const akStr = rawType === 'numeric' ? clip(rawAk, 400) : acceptedAnswers[0] || '';
    if (!effectiveStudentOnly && (!akStr || PLACEHOLDER_RE.test(akStr))) structuralErrors.push('missing_answer_key');
    if (!effectiveStudentOnly && rawType === 'numeric' && parseMathNumber(akStr) === null) structuralErrors.push('numeric_key_invalid');
    if (rawType === 'short_answer' && /^(?:اشرح|علل|ناقش|برر|فسر|اكتب فقره|اذكر مثالا|explain\b|describe\b|justify\b|give an example\b)/i.test(normAr(stem))) structuralErrors.push('open_response_requires_rubric');
    normalizedAk = akStr;
    if (rawType === 'fill_blank' && !/_{2,}|\.{3,}|…/.test(stem)) {
      if (strict) structuralErrors.push('missing_blank');
    }
  } else if (!OPEN_KEY_TYPES.has(rawType) && !STRUCTURED_KEY_TYPES.has(rawType)) {
    if (!effectiveStudentOnly && (rawAk == null || String(rawAk).trim() === '')) structuralErrors.push('missing_answer_key');
  }

  // Language alignment check
  const targetLang = spec.language || ((spec.subjectId === 'english' || spec.subjectId === 'step_en') ? 'en' : '');
  const composite = ['reading_comprehension','listening'].includes(rawType);
  if (languageMismatch(stem, targetLang, {required:!composite, subject:spec.subjectId})) structuralErrors.push('language_mismatch');
  if (studentLanguageFields(authoredData).some(([path, value]) => languageMismatch(value, targetLang,{subject:spec.subjectId,option:path.startsWith('options.')}))) structuralErrors.push('language_mismatch');
  const difficulty = normalizeQuestionDifficulty(rawItem.difficulty, null);
  if (difficulty !== null && !QUESTION_DIFFICULTIES.includes(difficulty)) structuralErrors.push('invalid_difficulty');
  else if (!opts.nested && strict && QUESTION_DIFFICULTIES.includes(spec.difficulty) && !spec.difficultyMix && difficulty !== spec.difficulty) structuralErrors.push('difficulty_mismatch');

  // --- SEMANTIC CHECKS (ALWAYS run even if structuralErrors exist, so every defect is surfaced!) ---
  const itemForSem = {
    ...rawItem,
    type: rawType,
    stem,
    options: normalizedOpts.length ? normalizedOpts : rawOpts,
    answerKey: normalizedAk,
    ...(acceptedAnswers?.length ? {acceptedAnswers} : {}),
    correctIndex: correctIndex !== null ? correctIndex : rawItem.correctIndex,
    explanation,
  };

  // 1. Independent math verification
  const mathCheck = effectiveStudentOnly ? {checked:false, solved:null, errors:[]} : verifyMathItem(itemForSem);
  for (const e of mathCheck.errors) semanticErrors.push(e);

  // 2. Missing stimulus (text or media)
  const hasInlinePassage = INLINE_PASSAGE_RE.test(stem) && stem.length >= 48;
  const hasTextStimulus = Boolean(
    hasInlinePassage
    || passageText(resolvedPassage).length >= 12
    || passageText(opts.inheritedPassage).length >= 12
  );
  const attachedMedia = value => {
    if (!value || typeof value !== 'object') return false;
    const src = String(value.src || value.img || value.image || '').trim();
    const svg = String(value.svg || '').trim();
    return /^(?:data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+=*|https?:\/\/[^\s]+|\/(?!\/)[^\s]+)$/.test(src)
      || /^<svg\b/i.test(svg) || /^\/(?!\/)[^\s]+\.svg(?:\?[^\s]*)?$/.test(svg);
  };
  const hasImageStimulus = attachedMedia(rawItem.media) || attachedMedia({src:rawItem.img,svg:rawItem.svg})
    || (Array.isArray(rawItem.items) && rawItem.items.some(item => attachedMedia(item) || attachedMedia(item?.media)));
  const hasMediaStimulus = Boolean(hasImageStimulus || rawItem.audio || rawItem.audioUrl);
  if ((!hasImageStimulus && ['image_completion','word_image_match','image_labeling','image_sequence'].includes(rawType))
    || (rawItem.media?.type === 'image' && !attachedMedia(rawItem.media))) structuralErrors.push('missing_stimulus');
  const sNorm = normAr(stem);
  const isPsychometricItemRef = /(?:معامل\s+(?:السهوله|الصعوبه|التمييز)|اجاب\s+\d+\s+طالبا)/.test(sNorm);
  if (!hasTextStimulus && !isPsychometricItemRef && TEXT_STIMULUS_REF_RE.test(sNorm)) semanticErrors.push('missing_stimulus');
  if (!hasMediaStimulus && MEDIA_STIMULUS_REF_RE.test(sNorm)) semanticErrors.push('missing_stimulus');

  // 3. Unsupported proper-name recall without passage
  const subjId = spec.subjectId || inferSubjectId('', spec.subject || rawItem.subject || '');
  const mathematical = ['math','qudrat_quant'].includes(subjId) && !composite;
  if (!effectiveStudentOnly && mathematical && !mathCheck.checked && !mathCheck.errors.length) warnings.push('math_unverified');
  if (!hasTextStimulus && !['islamic', 'social'].includes(subjId)) {
    if (PERSON_NAME_ASK_RE.test(sNorm)) semanticErrors.push('unsupported_name');
  }

  // 4. Tautology / answer-in-stem
  if (!effectiveStudentOnly && rawType !== 'true_false' && !OPEN_KEY_TYPES.has(rawType) && !STRUCTURED_KEY_TYPES.has(rawType) && typeof normalizedAk === 'string') {
    if (hasAnswerLeakedInStem(stem, normalizedAk, explanation, normalizedOpts.length ? normalizedOpts : rawOpts)) {
      semanticErrors.push('answer_in_stem');
      if (normAr(explanation) && /(?:100|هو|من)/.test(normAr(explanation))) semanticErrors.push('tautology');
    }
  }

  // 5. Off-subject detection
  if (subjId === 'math' || subjId === 'qudrat_quant') {
    const hasMathSig = MATH_SIGNAL_RE.test(toAsciiDigits(sNorm));
    if (NON_MATH_DOMAIN_RE.test(sNorm) && !hasMathSig) semanticErrors.push('off_subject');
    else if (strict && !hasMathSig && rawType !== 'essay' && !composite) semanticErrors.push('off_subject_suspect');
  } else if (subjId === 'islamic' && mathCheck.checked && !/زكاه|ميراث|ركع|صلاه|صوم|حج|فريضه/.test(sNorm)) {
    semanticErrors.push('off_subject');
  }

  // 6. Independent science fact checker
  for (const se of checkScientificFacts(itemForSem)) semanticErrors.push(se);

  // 7. Borderline / quarantine warnings (needsHumanReview)
  const fullNorm = normAr(`${stem} ${normalizedOpts.map(o => o.text).join(' ')} ${typeof normalizedAk === 'string' ? normalizedAk : ''} ${explanation}`);
  if (COLLOQUIAL_OR_JARGON_RE.test(fullNorm)) warnings.push('colloquial_or_jargon_suspect');
  if (META_EXP_RE.test(normAr(explanation))) warnings.push('weak_meta_explanation');
  if (!effectiveStudentOnly && ['essay', 'guided_writing', 'rewrite'].includes(rawType) && base.warnings.includes('manual_type_without_rubric')) structuralErrors.push('manual_rubric_required');
  if (rawItem.answerLines != null && (!Number.isInteger(Number(rawItem.answerLines)) || Number(rawItem.answerLines) < 1 || Number(rawItem.answerLines) > 24)) structuralErrors.push('invalid_answer_lines');
  if (rawItem.tolerance != null && (parseQuestionNumber(rawItem.tolerance) === null || parseQuestionNumber(rawItem.tolerance) < 0)) structuralErrors.push('numeric_tolerance_invalid');
  const sourcePoints = authoredData.points == null ? null : Number(toAsciiDigits(authoredData.points));
  if (sourcePoints !== null && (!Number.isFinite(sourcePoints) || sourcePoints <= 0 || sourcePoints > 1000 || Math.abs(sourcePoints * 100 - Math.round(sourcePoints * 100)) > 1e-7)) structuralErrors.push('invalid_points');
  if (!effectiveStudentOnly && explicitVisualAnswerLeak({...authoredData, options:normalizedOpts.length ? normalizedOpts : authoredData.options, answerKey:normalizedAk})) semanticErrors.push('answer_visual_leak');

  if (rawType === 'mcq' && normalizedOpts.length >= 2) {
    const positionDependent = normalizedOpts.some(o => /(?:جميع|كل|لا\s+شيء|لا\s+شئ|ليس\s+أي).{0,16}(?:سبق|أعلاه|اعلاه|أعلى)|\b(?:all|none)\s+of\s+the\s+above\b/i.test(o.text));
    if (positionDependent) { warnings.push('position_dependent_options'); authoredData.shuffleOptions = false; }
    if (correctIndex !== null) {
      const lengths = normalizedOpts.map(o => o.text.split(/\s+/).length), distractors = lengths.filter((n,i) => i !== correctIndex);
      if (lengths[correctIndex] >= 12 && distractors.every(n => n > 0 && lengths[correctIndex] > n * 4)) warnings.push('answer_length_cue');
    }
  }
  if (composite && Array.isArray(authoredData.subQuestions) && authoredData.subQuestions.length <= 30 && !opts.nested) {
    authoredData.subQuestions = authoredData.subQuestions.map((child, i) => {
      const checked = validateQuestionItem(child, {...spec, types:null}, {...opts, nested:true, strict:false, inheritedPassage:resolvedPassage || opts.inheritedPassage});
      structuralErrors.push(...checked.structuralErrors.map(code => `sub_question_${i+1}:${code}`));
      semanticErrors.push(...checked.semanticErrors.map(code => `sub_question_${i+1}:${code}`));
      warnings.push(...checked.warnings.map(code => `sub_question_${i+1}:${code}`));
      return checked.normalized || child;
    });
  }
  // Reject before quota accounting. Never trust attribution or teacher state from a model.
  if (opts.providerScope) {
    for (const key of ['catalogItemId','modelId','humanExpertVerified','reviewStatus','rightsStatus','license','locked','pinned','curriculumRef','sourceRef','sourceReference']) delete authoredData[key];
    for (const key of ['subjectId','courseId','curriculumId','stage','track','lesson','examType'])
      if (rawItem[key]) authoredData[key] = clip(rawItem[key], 120);
    authoredData.sourceType='ai_generated_draft';
    const checks = opts.nested ? {...spec,unit:'',lesson:'',lessonId:'',skillId:'',skills:[],cognitiveLevels:[]} : spec;
    if (!itemMatchesScope(checks, {...authoredData,skillId:rawItem.skillId || rawItem.skill}) ||
      (!opts.nested && spec.unitIds?.length && !authoredData.unitId)) structuralErrors.push('generation_scope_conflict');
  }
  const uniqStruct = [...new Set(structuralErrors)];
  const uniqSem = [...new Set(semanticErrors)];
  const uniqWarn = [...new Set(warnings)];
  const criticalErrors = [...new Set([...uniqStruct, ...uniqSem])];
  const structuralValid = uniqStruct.length === 0;
  const semanticValid = uniqSem.length === 0;
  const valid = structuralValid && semanticValid;
  const needsHumanReview = uniqWarn.length > 0 || authoredData.needsHumanReview === true;

  const normalized = {
    ...authoredData,
    id: clip(rawItem.id, 64) || `ai_q_${Math.random().toString(36).slice(2, 8)}`,
    type: rawType,
    stem,
    options: normalizedOpts.length ? normalizedOpts : (Array.isArray(authoredData.options) ? authoredData.options : []),
    answerKey: normalizedAk,
    ...(correctIndex !== null ? {correctIndex, correctOptionId: normalizedOpts[correctIndex]?.id} : {}),
    explanation,
    skillId: clip(rawItem.skillId ?? rawItem.skill, 120) || (spec.skills?.length || spec.skillId ? '' : spec.topic || spec.subject || 'فهم وتطبيق'),
    difficulty,
    points: Number.isFinite(sourcePoints) && sourcePoints > 0 ? sourcePoints : (spec.pointsPerQuestion || 1),
    pointsExplicit: typeof authoredData.pointsExplicit === 'boolean' ? authoredData.pointsExplicit : Object.hasOwn(authoredData, 'points'),
    ...(authoredData.answerLines != null ? {answerLines: Number(authoredData.answerLines)} : {}),
    ...(acceptedAnswers?.length ? {acceptedAnswers} : {}),
    sourceType: clip(authoredData.sourceType, 40) || 'ai_generated_draft',
    ...(authoredData.pinned ? {pinned: true, locked: true} : {}),
    ...(resolvedPassage ? {passage: resolvedPassage} : {}),
    ...(rawItem.passageId ? {passageId: rawItem.passageId} : {}),
    ...(rawItem.media ? {media: rawItem.media} : {}),
    needsHumanReview,
    reviewWarnings: uniqWarn,
    mathVerification: effectiveStudentOnly ? 'not_evaluated' : mathCheck.checked ? (mathCheck.errors.length ? 'failed' : 'verified') : mathematical ? 'unsupported_needs_review' : 'not_applicable',
  };

  return {
    valid, structuralValid, semanticValid,
    criticalErrors, structuralErrors: uniqStruct, semanticErrors: uniqSem, warnings: uniqWarn,
    needsHumanReview, mathVerified: mathCheck.checked,
    normalized,
  };
}

const STRUCT_ERRS = new Set(['invalid_item', 'invalid_points', 'unsupported_type', 'type_mismatch', 'empty_or_short_stem', 'invalid_options', 'duplicate_options', 'missing_answer_key', 'missing_blank', 'language_mismatch', 'duplicate_stem', 'duplicate_question', 'type_quota_exceeded', 'difficulty_quota_exceeded', 'difficulty_mismatch', 'invalid_difficulty', 'duplicate_option_id', 'answer_key_conflict', 'unresolved_passage', 'invalid_rubric', 'rubric_points_mismatch', 'composite_points_mismatch', 'composite_answer_key_mismatch', 'too_many_sub_questions', 'numeric_key_invalid', 'invalid_answer_lines', 'numeric_tolerance_invalid', 'open_response_requires_rubric']);
const SEM_ERRS = new Set(['no_correct_option', 'wrong_key', 'multiple_correct_options', 'math_impossible_or_ambiguous', 'explanation_inconsistent', 'missing_stimulus', 'unsupported_name', 'answer_in_stem', 'tautology', 'off_subject', 'off_subject_suspect', 'scientific_error']);
const REASON_AR = {
  invalid_item: 'بنية السؤال غير صالحة أو لا يمكن نقلها كاملة',
  invalid_points: 'درجة السؤال يجب أن تكون موجبة حتى ١٠٠٠ وبحد أقصى منزلتين عشريتين',
  invalid_answer_lines: 'عدد أسطر الإجابة يجب أن يكون عددًا صحيحًا من ١ إلى ٢٤',
  numeric_tolerance_invalid: 'هامش قبول الإجابة العددية يجب أن يكون عددًا غير سالب',
  manual_type_without_rubric: 'السؤال اليدوي يحتاج سلم تصحيح واضحًا قبل الاعتماد',
  type_mismatch: 'نوع السؤال مخالف للمطلوب',
  unsupported_type: 'نوع غير مدعوم',
  empty_or_short_stem: 'نص السؤال غير كافٍ',
  invalid_options: 'خيارات ناقصة أو غير صالحة',
  duplicate_options: 'خيارات مكررة',
  missing_answer_key: 'مفتاح الإجابة مفقود أو غير مرتبط بخيار صحيح؛ حدّد الإجابة الصحيحة قبل تصدير نموذج الإجابة.',
  numeric_key_invalid: 'الإجابة العددية تحتاج مفتاحًا عدديًا صالحًا',
  open_response_requires_rubric: 'السؤال المفتوح يحتاج نوعًا مقاليًا وسلم تصحيح معلم، وليس مطابقة مفتاح نصي',
  missing_blank: 'سؤال الفراغ بلا علامة فراغ',
  language_mismatch: 'لغة السؤال مخالفة للمادة',
  no_correct_option: 'لا يوجد خيار صحيح رياضيًا (يُرفض دون تبديل المفتاح)',
  wrong_key: 'مفتاح الإجابة خاطئ وفق التحقق المستقل',
  multiple_correct_options: 'أكثر من خيار صحيح',
  math_impossible_or_ambiguous: 'مسألة مستحيلة أو غامضة رياضيًا',
  explanation_inconsistent: 'معادلة خاطئة في التفسير',
  missing_stimulus: 'إشارة لنص أو وسيط غير مرفق',
  unsupported_name: 'اسم شخص غير مستند لنص مرفق',
  answer_in_stem: 'الإجابة مكشوفة داخل نص السؤال',
  tautology: 'إجابة أو تفسير دائري',
  off_subject: 'خارج نطاق المادة المحددة',
  off_subject_suspect: 'مشتبه بخروجه عن المادة',
  scientific_error: 'خطأ علمي ثابت',
  generation_scope_conflict: 'السؤال لا يطابق نطاق الصف أو المادة أو المقرر أو التصنيف المطلوب',
  duplicate_stem: 'سؤال مكرر',
  type_quota_exceeded: 'تجاوز حصة النوع المحددة',
  difficulty_quota_exceeded: 'تجاوز حصة مستوى الصعوبة المحددة',
  difficulty_mismatch: 'مستوى السؤال لا يطابق المستوى المطلوب',
  invalid_difficulty: 'مستوى صعوبة غير معروف؛ لم يُعاد تصنيفه تلقائيًا',
  duplicate_question: 'سؤال مكرر بالنص والخيارات والمثير نفسه',
  near_duplicate: 'سؤال شديد التشابه يحتاج مقارنة المعلم قبل الاعتماد',
  duplicate_option_id: 'معرفات الخيارات مكررة أو فارغة',
  answer_key_conflict: 'حقول المفتاح تشير إلى خيارات مختلفة',
  unresolved_passage: 'معرف النص لا يشير إلى قطعة مرفقة قابلة للطباعة',
  invalid_rubric: 'سلم التصحيح ناقص أو يحتوي أوزانًا غير صالحة',
  manual_rubric_required: 'يجب إضافة سلم تصحيح للسؤال المقالي قبل تسليمه أو اعتماده',
  rubric_points_mismatch: 'مجموع سلم التصحيح لا يطابق درجة السؤال',
  composite_points_mismatch: 'مجموع درجات الفروع لا يطابق درجة السؤال المركب',
  composite_answer_key_mismatch: 'مفتاح السؤال المركب لا يغطي فروعه بالضبط',
  too_many_sub_questions: 'يتجاوز السؤال المركب الحد الأقصى: ٣٠ فرعًا',
  math_unverified: 'لم يتحقق المدقق المستقل من هذه المسألة؛ يلزم فحص الحل قبل اعتماد المعلم',
  position_dependent_options: 'خيارات مرتبطة بترتيبها؛ حُفظ ترتيبها وتحتاج مراجعة المشتتات',
  answer_length_cue: 'الإجابة الصحيحة أطول بكثير من المشتتات؛ راجع احتمال كشف المفتاح',
  answer_key_dominance: 'تركّزت الإجابات الصحيحة في موضع واحد؛ راجع العدالة دون فرض توزيع متساوٍ',
  answer_key_periodicity: 'يظهر نمط دوري في مواضع الإجابات؛ يحتاج مراجعة المعلم',
  answer_key_run: 'تتابعت الإجابات في الموضع نفسه؛ هذا تنبيه إحصائي وليس خطأً في المحتوى',
  answer_length_pattern: 'قد يلمّح طول البدائل إلى الإجابة؛ راجع جودة المشتتات',
  answer_visual_cue: 'قد يكشف وصف الصورة أو بياناتها الإجابة؛ راجع السياق والإتاحة',
  answer_visual_leak: 'تتضمن الصورة أو وصفها تصريحًا بمفتاح الإجابة؛ أزل التسرب قبل الاعتماد',
};

export function describeReasonsAr(codes = []) {
  return codes.map(c => REASON_AR[c] || c).join('؛ ');
}

function stemTokenSet(stem) {
  return new Set(normAr(toAsciiDigits(stem)).split(' ').filter(w => w.length >= 2));
}

function explicitArithmeticIdentity(stem) {
  // Only a complete, two-operand computation. Never strip a story, units,
  // rounding instructions, a claim, or an unknown word to force a match.
  let text = toAsciiDigits(stem).replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
  if (text.length > 120) return '';
  text = text.replace(/[؟?.!؛،:\s]+$/g, '').replace(/^(?:ما\s+(?:هو\s+)?|كم\s+يساوي\s+|احسب\s+|اوجد\s+)/, '').replace(/^(?:ناتج|حاصل)\s+/, '');
  const number = '(-?\\d+(?:\\.\\d+)?)';
  const symbolic = new RegExp('^' + number + '\\s*([+*×\\-÷/])\\s*' + number + '$').exec(text);
  let op, operands;
  if (symbolic) { op = symbolic[2].replace('×', '*').replace('÷', '/'); operands = [symbolic[1], symbolic[3]]; }
  else {
    const words = new RegExp('^(جمع|مجموع|ضرب|طرح|قسمه)\\s+(?:العددين\\s+)?' + number + '\\s*(و|في|من|علي)\\s*' + number + '$').exec(text);
    if (!words) return '';
    const [, action, first, join, second] = words;
    if ((action === 'جمع' || action === 'مجموع') && join === 'و') op = '+';
    else if (action === 'ضرب' && (join === 'و' || join === 'في')) op = '*';
    else if (action === 'طرح' && join === 'من') op = '-';
    else if (action === 'قسمه' && join === 'علي') op = '/';
    else return '';
    operands = action === 'طرح' ? [second, first] : [first, second];
  }
  if (op === '+' || op === '*') operands.sort();
  return JSON.stringify([op, ...operands]);
}

function isNearDuplicate(stemA, stemB) {
  const arithmeticA = explicitArithmeticIdentity(stemA), arithmeticB = explicitArithmeticIdentity(stemB);
  if (arithmeticA || arithmeticB) return Boolean(arithmeticA && arithmeticA === arithmeticB);
  const nA = normAr(toAsciiDigits(stemA)), nB = normAr(toAsciiDigits(stemB));
  if (!nA || !nB) return false;
  if (nA === nB) return true;
  if (JSON.stringify(toAsciiDigits(stemA).match(/\d+(?:\.\d+)?/g) || []) !== JSON.stringify(toAsciiDigits(stemB).match(/\d+(?:\.\d+)?/g) || [])) return false;
  if (JSON.stringify(String(stemA).match(/[+\-×÷=<>≤≥≠]/g) || []) !== JSON.stringify(String(stemB).match(/[+\-×÷=<>≤≥≠]/g) || [])) return false;
  const a = stemTokenSet(nA), b = stemTokenSet(nB);
  if (a.size < 4 || b.size < 4) return false;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / (a.size + b.size - inter) >= 0.88;
}
function questionIdentity(q) {
  return JSON.stringify([q?.type || 'mcq', questionTextKey(q?.stem), (q?.options || []).map(o => JSON.stringify([questionTextKey(typeof o === 'object' ? o.text ?? o.label : o),o?.media?.src || o?.media?.svg || ''])).sort(), questionTextKey(passageText(q?.passage)), q?.media?.src || q?.media?.svg || '', (q?.subQuestions || []).map(questionIdentity)]);
}

export function validateQuestionBatch(rawList, spec = {}, opts = {}) {
  const arr = Array.isArray(rawList) ? rawList : [];
  const maxCount = opts.maxCount ?? (spec.requestedCount || arr.length || 30);
  const existingStems = Array.isArray(opts.existingStems) ? opts.existingStems.slice() : [];
  const quotas = opts.remainingQuotas && Object.keys(opts.remainingQuotas).length ? {...opts.remainingQuotas} : (spec.typeQuotas && Object.keys(spec.typeQuotas).length ? {...spec.typeQuotas} : null);
  const usedByType = {};
  const difficultyQuotas = opts.remainingDifficultyQuotas || spec.difficultyQuotas || spec.questionPlan?.difficultyQuotas;
  const usedByDifficulty = {}, identities = new Set();
  const accepted = [];
  const quarantined = [];
  const rejected = [];

  for (let i = 0; i < arr.length; i++) {
    const raw = arr[i];
    const res = validateQuestionItem(raw, spec, opts);
    const stem = res.normalized?.stem || clip(raw?.stem ?? raw?.q, 200);
    const identity = res.normalized ? questionIdentity(res.normalized) : '';
    const isDup = Boolean(identity && identities.has(identity)) || Boolean(stem && (opts.existingStems || []).some(prev => questionTextKey(prev) === questionTextKey(stem)));
    if (isDup) {
      res.structuralErrors.push('duplicate_stem');
      res.criticalErrors.push('duplicate_stem');
      res.structuralValid = false;
      res.valid = false;
    }
    if (!isDup && stem && existingStems.some(prev => isNearDuplicate(prev, stem))) {
      res.warnings.push('near_duplicate'); res.needsHumanReview = true;
      if (res.normalized) { res.normalized.needsHumanReview = true; res.normalized.reviewWarnings = [...new Set([...(res.normalized.reviewWarnings || []), 'near_duplicate'])]; }
    }
    if (res.valid && quotas) {
      const used = usedByType[res.normalized.type] || 0;
      if (used >= (quotas[res.normalized.type] || 0)) {
        res.structuralErrors.push('type_quota_exceeded');
        res.criticalErrors.push('type_quota_exceeded');
        res.structuralValid = false;
        res.valid = false;
      }
    }
    if (res.valid && difficultyQuotas && (usedByDifficulty[res.normalized.difficulty] || 0) >= (difficultyQuotas[res.normalized.difficulty] || 0)) {
      res.structuralErrors.push('difficulty_quota_exceeded'); res.criticalErrors.push('difficulty_quota_exceeded'); res.structuralValid = false; res.valid = false;
    }
    if (!res.valid) {
      rejected.push({
        index: i + 1,
        type: clip(raw?.type || 'mcq', 32).toLowerCase(),
        stemPreview: clip(stem, 140),
        reasonCodes: [...new Set(res.criticalErrors)],
        structuralErrors: [...new Set(res.structuralErrors)],
        semanticErrors: [...new Set(res.semanticErrors)],
        reasonAr: describeReasonsAr([...new Set(res.criticalErrors)]),
        suggestedAlternative: res.criticalErrors.includes('missing_stimulus')
          ? 'أرفق النص أو الصورة المرجعية ثم أعد توليد هذا السؤال.'
          : 'أعد توليد هذا السؤال فقط أو استبدله من بنك وِساع.',
      });
      continue;
    }
    if (accepted.length >= maxCount) continue;
    existingStems.push(res.normalized.stem);
    identities.add(identity);
    usedByType[res.normalized.type] = (usedByType[res.normalized.type] || 0) + 1;
    usedByDifficulty[res.normalized.difficulty] = (usedByDifficulty[res.normalized.difficulty] || 0) + 1;
    if (res.needsHumanReview && opts.quarantineWarnings !== false) {
      quarantined.push({...res.normalized, quarantineReasons: res.warnings});
    }
    accepted.push(res.normalized);
  }
  const keyReview = answerKeyReview(accepted, opts);
  if (keyReview?.needsTeacherReview) for (let index = 0; index < accepted.length; index++) {
    const question = accepted[index];
    const codes = [...keyReview.statisticalCodes, ...keyReview.visualFindings.filter(finding => finding.itemIndex === index + 1).map(finding => finding.code)];
    if (!codes.length) continue;
    question.reviewWarnings = [...new Set([...(question.reviewWarnings || []), ...codes])];
    question.needsHumanReview = true;
  }
  return {accepted, quarantined, rejected, answerKeyReview:keyReview};
}

// ============================================================================
// AI-06 / AI-07: Export & Student Delivery Gate Evaluator
// ============================================================================
export function evaluateAssessmentReadiness(questions, opts = {}) {
  const list = Array.isArray(questions) ? questions : [];
  const spec = {
    subject: opts.subject || '',
    subjectId: inferSubjectId(opts.subjectId, opts.subject),
    grade: opts.grade || '',
    gradeId: inferGradeId(opts.gradeId, opts.grade),
    sourceText: opts.sourceText || '',
    passages: Array.isArray(opts.passages) ? opts.passages : [],
    media: Array.isArray(opts.media) ? opts.media : [],
    language: opts.language || ((inferSubjectId(opts.subjectId, opts.subject) === 'english') ? 'en' : ''),
    types: Array.isArray(opts.types) && opts.types.length ? opts.types : null,
  };
  const criticalErrors = [];
  const warnings = [];
  const seenQuestions = [], identities = new Set();
  let itemStructuralValid = true, itemSemanticValid = true, needsHumanReview = false;

  const isStudentRole = opts.studentOnly === true || opts.role === 'student' || opts.mode === 'student';
  for (let i = 0; i < list.length; i++) {
    const q = list[i];
    // Only a teacher-approved print operation may opt into a second stem language.
    // Generated questions, grade calculations and bank eligibility keep their original scope.
    const reviewedEnglish = opts.printMixedEnglish === true && opts.teacherApproved === true && spec.language === 'ar'
      && !['arabic','islamic'].includes(spec.subjectId) && !/[ء-ي]/.test(String(q?.stem||''))
      && /[A-Za-z]{2,}\s+[A-Za-z]{2,}/.test(String(q?.stem||''));
    const itemStudentOnly = opts.studentOnly === true || (isStudentRole && isVerifiedPublicBankItem(q));
    const check = validateQuestionItem(q, reviewedEnglish ? {...spec, language:'en'} : spec, {strict: false, studentOnly:itemStudentOnly, role:isStudentRole ? 'student' : opts.role});
    const stem = check.normalized?.stem || '';
    const identity = check.normalized ? questionIdentity(check.normalized) : '';
    if (identity && identities.has(identity)) { check.criticalErrors.push('duplicate_question'); check.structuralValid = false; }
    else if (stem && seenQuestions.some(prev => isNearDuplicate(prev.stem, stem) && questionTextKey(passageText(prev.passage)) === questionTextKey(passageText(check.normalized?.passage)) && (prev.media?.src || prev.media?.svg || '') === (check.normalized?.media?.src || check.normalized?.media?.svg || ''))) { check.warnings.push('near_duplicate'); check.needsHumanReview = true; }
    if (identity) identities.add(identity);
    if (check.normalized) seenQuestions.push(check.normalized);
    itemStructuralValid &&= check.structuralValid;
    itemSemanticValid &&= check.semanticValid;
    needsHumanReview ||= check.needsHumanReview || check.warnings.length > 0;
    if (check.criticalErrors.length) {
      criticalErrors.push({
        itemIndex: i + 1,
        id: q?.id || null,
        type: clip(q?.type || 'mcq', 32).toLowerCase(),
        stemPreview: clip(stem, 100),
        codes: check.criticalErrors,
        reasonAr: describeReasonsAr(check.criticalErrors),
      });
    }
    if (check.warnings.length) {
      warnings.push({itemIndex: i + 1, id: q?.id || null, codes: check.warnings});
    }
  }

  const keyReview = answerKeyReview(seenQuestions, opts);
  if (keyReview?.statisticalCodes.length) warnings.push({itemIndex:0, id:null, scope:'assessment', codes:keyReview.statisticalCodes, severity:'advisory'});
  for (const finding of keyReview?.visualFindings || []) warnings.push({itemIndex:finding.itemIndex, id:finding.id || null, codes:[finding.code], where:finding.where, severity:'advisory'});
  needsHumanReview ||= keyReview?.needsTeacherReview === true;
  const requestedCount = Number(opts.requestedCount) > 0 ? Number(opts.requestedCount) : list.length;
  const structuralValid = list.length > 0 && itemStructuralValid;
  const semanticValid = list.length > 0 && itemSemanticValid;
  const countSufficient = list.length > 0 && list.length === requestedCount;
  const teacherApproved = opts.teacherApproved === true;
  const hasCriticalErrors = criticalErrors.length > 0;
  const reviewRequired = opts.requireTeacherApproval === true || needsHumanReview;
  const practiceOnly=list.some(q=>q?.practiceOnly || (q && isPracticeScope(q)));
  const exportReady = Boolean(!practiceOnly && list.length > 0 && !hasCriticalErrors && structuralValid && semanticValid && countSufficient && (!reviewRequired || teacherApproved));

  return {
    ok: !hasCriticalErrors,
    exportReady, practiceOnly,
    hasCriticalErrors,
    needsHumanReview,
    reviewRequired,
    qualityStatus:hasCriticalErrors ? 'invalid' : reviewRequired && !teacherApproved ? 'needs_teacher_review' : 'ready',
    quality: {
      structuralValid,
      semanticValid,
      countSufficient,
      teacherApproved,
      reviewRequired,
      criticalErrorCount: criticalErrors.length,
      warningCount: warnings.length,
    },
    criticalErrors,
    warnings,
    answerKeyReview:keyReview,
  };
}

export function collectAssessmentQuestions(container, opts = {}) {
  const out = [];
  const hydrateForm = f => {
    if (!f || typeof f !== 'object') return;
    const rawItems = Array.isArray(f.items) ? f.items : (Array.isArray(f.questions) ? f.questions : []);
    const keyById = new Map((Array.isArray(f.answerKey) ? f.answerKey : []).map(k => [String(k.questionId), k]));
    for (const it of rawItems) {
      if (!it || typeof it !== 'object') continue;
      const ak = keyById.get(String(it.questionId || it.id));
      out.push(ak ? {...it, answerKey: it.answerKey ?? ak.answerKey ?? ak.correctOptionId ?? ak.correctAnswer} : it);
    }
    if (Array.isArray(f.sections)) {
      for (const sec of f.sections) {
        for (const it of (sec?.items || sec?.questions || [])) if (it && typeof it === 'object') out.push(it);
      }
    }
  };
  const walk = node => {
    if (!node) return;
    if (Array.isArray(node)) { for (const x of node) if (x && typeof x === 'object') out.push(x); return; }
    if (typeof node !== 'object') return;
    if (Array.isArray(node.forms) && node.forms.length) {
      const targetForm = clip(opts.form, 40);
      if (targetForm) {
        const tfNorm = normAr(targetForm).replace(/^form\s*/, '');
        const idxMap = {'ا': 0, 'أ': 0, a: 0, '1': 0, 'ب': 1, b: 1, '2': 1, 'ج': 2, c: 2, '3': 2, 'د': 3, d: 3, '4': 3};
        const matched = node.forms.filter((f, idx) => {
          const fc = normAr(f?.formCode || f?.label || '').replace(/^form\s*/, '');
          const fi = normAr(f?.formId || '');
          return (fc && fc === tfNorm) || (fi && fi === tfNorm) || (Object.hasOwn(idxMap, tfNorm) && idxMap[tfNorm] === idx);
        });
        (matched.length ? matched : node.forms).forEach(hydrateForm);
      } else {
        node.forms.forEach(hydrateForm);
      }
      return;
    }
    if (Array.isArray(node.sections) && node.sections.length) {
      for (const sec of node.sections) for (const it of (sec?.items || sec?.questions || [])) if (it && typeof it === 'object') out.push(it);
    }
    if (Array.isArray(node.questions) && node.questions.length) {
      for (const it of node.questions) if (it && typeof it === 'object') out.push(it);
    }
    if (Array.isArray(node.items) && node.items.length) {
      for (const it of node.items) if (it && typeof it === 'object') out.push(it);
    }
    if (node.assessment && typeof node.assessment === 'object') walk(node.assessment);
  };
  walk(container);
  return out;
}

export function distributeSpecPoints(questions, totalPoints) {
  if (!Array.isArray(questions) || !questions.length || !Number.isFinite(totalPoints) || totalPoints <= 0) return questions;
  return distributeQuestionPoints(questions, totalPoints);
}
