// Wisaa v7 Stage-1 Unified Spec, Independent Math/Semantic Validator, & Export Readiness Gate.
// Zero eval/Function, zero hardcoded audit strings, minimal gzip footprint.
import {normAr} from './catalog-lib.mjs';

export const SPEC_VERSION = 'wisaa.spec.v1';
export const PER_CALL_CAP = 30;
export const MAX_REGEN_ATTEMPTS = 3;

export const GEN_AI_TYPES = Object.freeze(['mcq', 'true_false', 'short_answer', 'fill_blank']);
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
  const s = normAr(v);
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
  const s = normAr(grade);
  if (!s) return g;
  const num = /اول/.test(s) ? 1 : /ثان/.test(s) ? 2 : /ثالث/.test(s) ? 3 : /رابع/.test(s) ? 4 : /خامس/.test(s) ? 5 : /سادس/.test(s) ? 6 : 0;
  if (/ابتداي/.test(s)) return num >= 1 && num <= 6 ? `p${num}` : 'p1';
  if (/متوسط/.test(s)) return num >= 1 && num <= 3 ? `m${num}` : 'm1';
  if (/ثانوي/.test(s)) return num >= 1 && num <= 3 ? `s${num}` : 's1';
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
  if (/^(?:primary|elementary|ابتداي|الابتدايه|المرحله الابتدايه)$/.test(s)) return 'primary';
  if (/^(?:middle|intermediate|متوسط|المتوسطه|المرحله المتوسطه)$/.test(s)) return 'middle';
  if (/^(?:secondary|high|ثانوي|الثانويه|المرحله الثانويه)$/.test(s)) return 'secondary';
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
  const unitIds = Array.isArray(b.unitIds) ? b.unitIds.slice(0, 40).map(u => clip(u, 64)).filter(Boolean) : (unitId ? [unitId] : []);
  const lessonId = clip(b.lessonId, 64);
  const lesson = clip(b.lesson, 120);
  const skillId = clip(b.skillId, 120);
  const skills = Array.isArray(b.skills) ? b.skills.slice(0, 30).map(s => clip(s, 120)).filter(Boolean) : (skillId ? [skillId] : []);
  const topic = clip(b.topic, 300);
  const examType = clip(b.examType, 32).toLowerCase();
  const sourceMode = clip(b.sourceMode || b.mode || 'auto', 24).toLowerCase() || 'auto';
  const sourceText = clip(b.sourceText, 6000);
  const passages = Array.isArray(b.passages)
    ? b.passages.slice(0, 12).map((p, i) => (typeof p === 'string' ? {id: `p_${i + 1}`, text: clip(p, 4000)} : {id: clip(p?.id || `p_${i + 1}`, 40), title: clip(p?.title, 120), text: clip(p?.text || p?.body, 4000)})).filter(p => p.text)
    : [];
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
      const nv = Number(v);
      if (!tk || !Number.isFinite(nv) || nv <= 0 || Math.floor(nv) !== nv) { invalidQuota = true; continue; }
      typeQuotas[tk] = nv;
      quotaSum += nv;
    }
  }
  const hasExplicitTypes = Array.isArray(b.types) ? b.types.length > 0 : (typeof b.types === 'string' && b.types.trim().length > 0);
  const types = hasExplicitTypes
    ? normalizeTypeList(b.types)
    : (Object.keys(typeQuotas).length ? Object.keys(typeQuotas) : ['mcq', 'true_false', 'short_answer']);

  // Points vs Count separation (AI-04: NEVER substitute 40 points with 40 questions!)
  const hasTotalPoints = b.totalPoints !== undefined && b.totalPoints !== null && b.totalPoints !== '';
  const totalPoints = hasTotalPoints ? Number(toAsciiDigits(b.totalPoints)) : null;
  const hasPointsPerQ = b.pointsPerQuestion !== undefined && b.pointsPerQuestion !== null && b.pointsPerQuestion !== '';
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

  const perCallCap = PER_CALL_CAP;
  const allowLinkedBatches = b.allowLinkedBatches !== false;
  const validReqCount = Number.isFinite(requestedCount) && requestedCount >= 1 ? requestedCount : 0;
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

  const difficulty = clip(b.difficulty || 'medium', 16).toLowerCase();
  const difficultyMix = b.difficultyMix && typeof b.difficultyMix === 'object' ? {
    easy: Number(b.difficultyMix.easy ?? 0),
    medium: Number(b.difficultyMix.medium ?? 0),
    hard: Number(b.difficultyMix.hard ?? 0),
  } : null;
  const cognitiveLevels = Array.isArray(b.cognitiveLevels) ? b.cognitiveLevels.slice(0, 8).map(c => clip(c, 32)).filter(Boolean) : [];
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
    stage, explicitStage, grade, gradeId, subject, subjectId, courseId,
    semester, rawSemesterProvided, period, rawPeriodProvided, term, edition, track,
    unitId, unit, unitIds, lessonId, lesson, skillId, skills, topic,
    examType, sourceMode, sourceText, passages, media,
    formCount, types, hasExplicitTypes, typeQuotas, invalidQuota, quotaSum,
    difficulty, difficultyMix, cognitiveLevels,
    totalPoints: effectivePts, rawTotalPoints: hasTotalPoints ? totalPoints : null,
    pointsPerQuestion: Number.isFinite(pointsPerQuestionInput) ? pointsPerQuestionInput : (effectivePts && validReqCount ? r2(effectivePts / validReqCount) : null),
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
    difficulty, difficultyMix, cognitiveLevels, totalPoints: effectivePts, requestedCount,
    durationMinutes: specCore.durationMinutes, language, accommodations, formCount,
  });
  specCore.specHash = hashLite(hashInput);
  return specCore;
}

// ============================================================================
// AI-04 / AI-05: Pre-Provider Conflict & Essential Ambiguity Guard
// ============================================================================
export function validateSpecBeforeProvider(spec) {
  const errors = [];
  const add = (code, messageAr) => errors.push({code, messageAr});

  if (spec.rawSemesterProvided && !spec.semester) {
    add('invalid_semester', 'الفصل الدراسي المحدد غير صالح (المسموح: ١ أو ٢ أو ٣).');
  }
  if (spec.rawPeriodProvided && !spec.period) {
    add('invalid_period', 'الفترة الدراسية المحددة غير صالحة.');
  }
  if (spec.hasExplicitCount && (!Number.isFinite(spec.rawCount) || spec.rawCount < 1 || spec.rawCount > 200)) {
    add('invalid_count', 'عدد الأسئلة المطلوب غير صالح (يجب أن يكون بين ١ و٢٠٠).');
  }
  if (spec.rawTotalPoints !== null && (!Number.isFinite(spec.rawTotalPoints) || spec.rawTotalPoints <= 0 || spec.rawTotalPoints > 1000)) {
    add('invalid_total_points', 'مجموع الدرجات غير صالح (يجب أن يكون أكبر من صفر).');
  }
  if (spec.rawTotalPoints > 0 && spec.hasExplicitCount && spec.pointsPerQuestion && Number.isFinite(spec.rawCount) && spec.rawCount > 0) {
    // Only if explicit pointsPerQuestion was supplied and disagrees with totalPoints / count
    if (Math.abs(spec.pointsPerQuestion * spec.rawCount - spec.rawTotalPoints) > 0.05) {
      add('points_count_conflict', 'تعارض بين مجموع الدرجات وعدد الأسئلة ودرجة السؤال الواحد.');
    }
  }
  if (spec.invalidQuota) {
    add('type_quota_conflict', 'حصص أنواع الأسئلة تحتوي على قيمة غير صالحة.');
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
  let s = toAsciiDigits(String(raw ?? '')).trim();
  if (!s) return null;
  // Mixed Arabic fraction: "1 و 1/2" or "1 و1/2"
  const mixAr = /^(-?\d+)\s*و\s*(\d+)\s*\/\s*(\d+)$/.exec(s);
  if (mixAr) {
    const w = Number(mixAr[1]), n = Number(mixAr[2]), d = Number(mixAr[3]);
    if (d !== 0) return w >= 0 ? w + n / d : w - n / d;
  }
  // Mixed space fraction: "1 1/2"
  const mixSp = /^(-?\d+)\s+(\d+)\s*\/\s*(\d+)$/.exec(s);
  if (mixSp) {
    const w = Number(mixSp[1]), n = Number(mixSp[2]), d = Number(mixSp[3]);
    if (d !== 0) return w >= 0 ? w + n / d : w - n / d;
  }
  // Simple fraction: "3/4"
  const frac = /^(-?\d+(?:\.\d+)?)\s*\/\s*(-?\d+(?:\.\d+)?)$/.exec(s);
  if (frac) {
    const n = Number(frac[1]), d = Number(frac[2]);
    if (Number.isFinite(n) && Number.isFinite(d) && d !== 0) return n / d;
  }
  // Plain number (optionally surrounded by simple units when isolated? keep strict!)
  if (/^-?\d+(?:\.\d+)?$/.test(s)) {
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export function evalArithExpr(rawExpr) {
  let s = toAsciiDigits(String(rawExpr ?? ''))
    .replace(/²/g, '^2').replace(/³/g, '^3')
    .replace(/×/g, '*').replace(/÷/g, '÷')
    .replace(/\s+/g, ' ').trim();
  if (!s || s.length > 120) return null;
  // Tokenize: tight fractions a/b (no spaces around /) stay atomic so "3/4 ÷ 1/2" == (3/4) ÷ (1/2)
  const tokens = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === ' ') { i++; continue; }
    if ('+-*÷/^()√'.includes(ch)) { tokens.push(ch); i++; continue; }
    const m = /^(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?/.exec(s.slice(i));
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
  const ascii = toAsciiDigits(String(stem ?? '')).replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').trim();
  if (!ascii) return null;
  const clean = ascii.replace(/[؟?._:\s]+$/g, '').trim();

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

  // 5. Direct arithmetic expression stem
  const stripped = clean.replace(/^(?:كم\s+يساوي|ما\s+ناتج|ما\s+حاصل|احسب(?:\s+ناتج)?|اوجد(?:\s+ناتج|\s+قيمه)?|ناتج|قيمه|what\s+is|calculate|compute)[:\s]+/i, '').trim();
  if (/[+\-*×÷/^√²³]/.test(stripped)) {
    if (/(?:÷|\/)\s*0(?:\.0+)?(?:\s|$|[؟?.])/.test(stripped)) return {status: 'impossible', reason: 'division_by_zero'};
    const val = evalArithExpr(stripped);
    if (val !== null) return {status: 'exact', expected: val, equation: stripped};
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
    if (type === 'mcq') {
      const opts = Array.isArray(item?.options) ? item.options : (Array.isArray(item?.o) ? item.o : []);
      const optTexts = opts.map(o => (typeof o === 'object' && o ? String(o.text ?? o.label ?? '') : String(o ?? '')).trim());
      const matchingIndices = [];
      let numericOptCount = 0;
      for (let i = 0; i < optTexts.length; i++) {
        const n = parseMathNumber(optTexts[i]);
        if (n !== null) {
          numericOptCount++;
          if (Math.abs(n - solved.expected) <= 1e-6) matchingIndices.push(i);
        }
      }
      if (numericOptCount >= 2) {
        if (matchingIndices.length === 0) errors.push('no_correct_option');
        else if (matchingIndices.length > 1) errors.push('multiple_correct_options');
        const resolvedIdx = resolveOptionIndex(item?.answerKey, opts, item);
        if (resolvedIdx >= 0) {
          const chosenNum = parseMathNumber(optTexts[resolvedIdx]);
          if (chosenNum === null || Math.abs(chosenNum - solved.expected) > 1e-6) errors.push('wrong_key');
        }
      }
    } else if (type === 'short_answer' || type === 'fill_blank' || type === 'numeric') {
      const akNum = parseMathNumber(item?.answerKey);
      if (akNum === null || Math.abs(akNum - solved.expected) > 1e-6) errors.push('wrong_key');
    }
  }
  return {checked: true, solved, errors: [...new Set(errors)]};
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

export function validateQuestionItem(rawItem, spec = {}, opts = {}) {
  const strict = opts.strict !== false; // strict=true for AI generation; strict=false for export gate compatibility
  const structuralErrors = [];
  const semanticErrors = [];
  const warnings = [];
  if (!rawItem || typeof rawItem !== 'object') {
    return {valid: false, structuralValid: false, semanticValid: false, criticalErrors: ['invalid_item'], structuralErrors: ['invalid_item'], semanticErrors: [], warnings: [], needsHumanReview: false, normalized: null};
  }

  const rawType = clip(rawItem.type || rawItem.qtype || 'mcq', 32).toLowerCase();
  const stem = clip(rawItem.stem ?? rawItem.q ?? rawItem.question, 1000);
  const explanation = clip(rawItem.explanation ?? rawItem.e, 800);
  const rawOpts = Array.isArray(rawItem.options) ? rawItem.options : (Array.isArray(rawItem.o) ? rawItem.o : []);
  const rawAk = rawItem.answerKey ?? rawItem.answer ?? rawItem.correctAnswer;

  // --- STRUCTURAL CHECKS ---
  if (!ALL_WISAA_TYPES.includes(rawType)) structuralErrors.push('unsupported_type');
  if (Array.isArray(spec.types) && spec.types.length && !spec.types.includes(rawType)) structuralErrors.push('type_mismatch');
  if (stem.length < (strict ? 6 : 3) || PLACEHOLDER_RE.test(stem)) structuralErrors.push('empty_or_short_stem');

  let normalizedOpts = [];
  let normalizedAk = rawAk;
  let correctIndex = null;

  if (rawType === 'mcq') {
    const clean = [];
    const seenNorm = new Set();
    let dupOpt = false;
    for (const o of rawOpts.slice(0, 8)) {
      const txt = clip(typeof o === 'object' && o ? (o.text ?? o.label) : o, 300);
      if (!txt || PLACEHOLDER_RE.test(txt)) continue;
      const numVal = strict ? parseMathNumber(txt) : null;
      const key = numVal !== null ? `num:${Math.round(numVal * 1e6)}` : `txt:${optionNormKey(txt)}`;
      if (seenNorm.has(key)) dupOpt = true;
      seenNorm.add(key);
      clean.push({id: typeof o === 'object' && o && o.id ? clip(o.id, 32) : `opt_${clean.length + 1}`, text: txt});
    }
    if (dupOpt) structuralErrors.push('duplicate_options');
    if (clean.length < (strict ? 3 : 2)) structuralErrors.push('invalid_options');
    normalizedOpts = clean;
    const idx = resolveOptionIndex(rawAk, clean, rawItem, {strict});
    if (idx < 0) structuralErrors.push('missing_answer_key');
    else {
      correctIndex = idx;
      normalizedAk = clean[idx].text;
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
      else structuralErrors.push('missing_answer_key');
    }
  } else if (rawType === 'fill_blank' || rawType === 'short_answer' || rawType === 'numeric') {
    const akStr = clip(rawAk, 400);
    if (!akStr || PLACEHOLDER_RE.test(akStr)) structuralErrors.push('missing_answer_key');
    normalizedAk = akStr;
    if (rawType === 'fill_blank' && !/_{2,}|\.{3,}|…/.test(stem)) {
      if (strict) structuralErrors.push('missing_blank');
    }
  } else if (!OPEN_KEY_TYPES.has(rawType) && !STRUCTURED_KEY_TYPES.has(rawType)) {
    if (rawAk == null || String(rawAk).trim() === '') structuralErrors.push('missing_answer_key');
  }

  // Language alignment check
  const targetLang = spec.language || ((spec.subjectId === 'english' || spec.subjectId === 'step_en') ? 'en' : '');
  if (targetLang === 'en') {
    const latinCount = (stem.match(/[A-Za-z]/g) || []).length;
    if (latinCount < 3) structuralErrors.push('language_mismatch');
  } else if (targetLang === 'ar' && strict) {
    const arCount = (stem.match(/[\u0600-\u06FF]/g) || []).length;
    const hasMath = /\d/.test(toAsciiDigits(stem)) && /[+\-*×÷=]/.test(stem);
    if (arCount < 3 && !hasMath) structuralErrors.push('language_mismatch');
  }

  // --- SEMANTIC CHECKS (ALWAYS run even if structuralErrors exist, so every defect is surfaced!) ---
  const itemForSem = {
    ...rawItem,
    type: rawType,
    stem,
    options: normalizedOpts.length ? normalizedOpts : rawOpts,
    answerKey: normalizedAk,
    correctIndex: correctIndex !== null ? correctIndex : rawItem.correctIndex,
    explanation,
  };

  // 1. Independent math verification
  const mathCheck = verifyMathItem(itemForSem);
  for (const e of mathCheck.errors) semanticErrors.push(e);

  // 2. Missing stimulus (text or media)
  const hasInlinePassage = INLINE_PASSAGE_RE.test(stem) && stem.length >= 48;
  const hasTextStimulus = Boolean(
    hasInlinePassage
    || (rawItem.passage && (typeof rawItem.passage === 'string' ? rawItem.passage.trim().length >= 12 : String(rawItem.passage.text || rawItem.passage.body || '').trim().length >= 12))
    || rawItem.passageId
    || (spec.sourceText && spec.sourceText.trim().length >= 20)
    || (Array.isArray(spec.passages) && spec.passages.length > 0)
  );
  const hasMediaStimulus = Boolean(
    rawItem.media?.src || rawItem.img || rawItem.audio || rawItem.audioUrl || rawItem.svg
    || (Array.isArray(rawItem.items) && rawItem.items.length > 0)
    || (Array.isArray(spec.media) && spec.media.length > 0)
  );
  const sNorm = normAr(stem);
  const isPsychometricItemRef = /(?:معامل\s+(?:السهوله|الصعوبه|التمييز)|اجاب\s+\d+\s+طالبا)/.test(sNorm);
  if (!hasTextStimulus && !isPsychometricItemRef && TEXT_STIMULUS_REF_RE.test(sNorm)) semanticErrors.push('missing_stimulus');
  if (!hasMediaStimulus && MEDIA_STIMULUS_REF_RE.test(sNorm)) semanticErrors.push('missing_stimulus');

  // 3. Unsupported proper-name recall without passage
  const subjId = spec.subjectId || inferSubjectId('', spec.subject || rawItem.subject || '');
  if (!hasTextStimulus && !['islamic', 'social'].includes(subjId)) {
    if (PERSON_NAME_ASK_RE.test(sNorm)) semanticErrors.push('unsupported_name');
  }

  // 4. Tautology / answer-in-stem
  if (rawType !== 'true_false' && !OPEN_KEY_TYPES.has(rawType) && !STRUCTURED_KEY_TYPES.has(rawType) && typeof normalizedAk === 'string') {
    if (hasAnswerLeakedInStem(stem, normalizedAk, explanation, normalizedOpts.length ? normalizedOpts : rawOpts)) {
      semanticErrors.push('answer_in_stem');
      if (normAr(explanation) && /(?:100|هو|من)/.test(normAr(explanation))) semanticErrors.push('tautology');
    }
  }

  // 5. Off-subject detection
  if (subjId === 'math' || subjId === 'qudrat_quant') {
    const hasMathSig = MATH_SIGNAL_RE.test(toAsciiDigits(sNorm));
    if (NON_MATH_DOMAIN_RE.test(sNorm) && !hasMathSig) semanticErrors.push('off_subject');
    else if (strict && !hasMathSig && rawType !== 'essay') semanticErrors.push('off_subject_suspect');
  } else if (subjId === 'islamic' && mathCheck.checked && !/زكاه|ميراث|ركع|صلاه|صوم|حج|فريضه/.test(sNorm)) {
    semanticErrors.push('off_subject');
  }

  // 6. Independent science fact checker
  for (const se of checkScientificFacts(itemForSem)) semanticErrors.push(se);

  // 7. Borderline / quarantine warnings (needsHumanReview)
  const fullNorm = normAr(`${stem} ${normalizedOpts.map(o => o.text).join(' ')} ${typeof normalizedAk === 'string' ? normalizedAk : ''} ${explanation}`);
  if (COLLOQUIAL_OR_JARGON_RE.test(fullNorm)) warnings.push('colloquial_or_jargon_suspect');
  if (META_EXP_RE.test(normAr(explanation))) warnings.push('weak_meta_explanation');

  const uniqStruct = [...new Set(structuralErrors)];
  const uniqSem = [...new Set(semanticErrors)];
  const uniqWarn = [...new Set(warnings)];
  const criticalErrors = [...new Set([...uniqStruct, ...uniqSem])];
  const structuralValid = uniqStruct.length === 0;
  const semanticValid = uniqSem.length === 0;
  const valid = structuralValid && semanticValid;
  const needsHumanReview = uniqWarn.length > 0;

  const normalized = {
    id: clip(rawItem.id, 64) || `ai_q_${Math.random().toString(36).slice(2, 8)}`,
    type: rawType,
    stem,
    options: normalizedOpts,
    answerKey: normalizedAk,
    ...(correctIndex !== null ? {correctIndex, correctOptionId: normalizedOpts[correctIndex]?.id} : {}),
    explanation,
    skillId: clip(rawItem.skillId ?? rawItem.skill, 120) || spec.skillId || spec.topic || spec.subject || 'فهم وتطبيق',
    difficulty: clip(rawItem.difficulty, 16) || (spec.difficulty && spec.difficulty !== 'mixed' ? spec.difficulty : 'medium'),
    points: Number(rawItem.points) > 0 ? r2(Number(rawItem.points)) : (spec.pointsPerQuestion || 1),
    sourceType: clip(rawItem.sourceType, 40) || 'ai_generated_draft',
    ...(rawItem.pinned ? {pinned: true, locked: true} : {}),
    ...(rawItem.passage ? {passage: rawItem.passage} : {}),
    ...(rawItem.passageId ? {passageId: rawItem.passageId} : {}),
    ...(rawItem.media ? {media: rawItem.media} : {}),
    ...(needsHumanReview ? {needsHumanReview: true, reviewWarnings: uniqWarn} : {}),
  };

  return {
    valid, structuralValid, semanticValid,
    criticalErrors, structuralErrors: uniqStruct, semanticErrors: uniqSem, warnings: uniqWarn,
    needsHumanReview, mathVerified: mathCheck.checked,
    normalized,
  };
}

const STRUCT_ERRS = new Set(['unsupported_type', 'type_mismatch', 'empty_or_short_stem', 'invalid_options', 'duplicate_options', 'missing_answer_key', 'missing_blank', 'language_mismatch', 'duplicate_stem', 'type_quota_exceeded']);
const SEM_ERRS = new Set(['no_correct_option', 'wrong_key', 'multiple_correct_options', 'math_impossible_or_ambiguous', 'explanation_inconsistent', 'missing_stimulus', 'unsupported_name', 'answer_in_stem', 'tautology', 'off_subject', 'off_subject_suspect', 'scientific_error']);
const REASON_AR = {
  type_mismatch: 'نوع السؤال مخالف للمطلوب',
  unsupported_type: 'نوع غير مدعوم',
  empty_or_short_stem: 'نص السؤال غير كافٍ',
  invalid_options: 'خيارات ناقصة أو غير صالحة',
  duplicate_options: 'خيارات مكررة',
  missing_answer_key: 'مفتاح إجابة مفقود أو غير مرتبط',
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
  duplicate_stem: 'سؤال مكرر',
  type_quota_exceeded: 'تجاوز حصة النوع المحددة',
};

export function describeReasonsAr(codes = []) {
  return codes.map(c => REASON_AR[c] || c).join('؛ ');
}

function stemTokenSet(stem) {
  return new Set(normAr(toAsciiDigits(stem)).split(' ').filter(w => w.length >= 2));
}

function isNearDuplicate(stemA, stemB) {
  const nA = normAr(toAsciiDigits(stemA)), nB = normAr(toAsciiDigits(stemB));
  if (!nA || !nB) return false;
  if (nA === nB) return true;
  const a = stemTokenSet(nA), b = stemTokenSet(nB);
  if (a.size < 4 || b.size < 4) return false;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / (a.size + b.size - inter) >= 0.88;
}

export function validateQuestionBatch(rawList, spec = {}, opts = {}) {
  const arr = Array.isArray(rawList) ? rawList : [];
  const maxCount = opts.maxCount ?? (spec.requestedCount || arr.length || 30);
  const existingStems = Array.isArray(opts.existingStems) ? opts.existingStems.slice() : [];
  const quotas = opts.remainingQuotas && Object.keys(opts.remainingQuotas).length ? {...opts.remainingQuotas} : (spec.typeQuotas && Object.keys(spec.typeQuotas).length ? {...spec.typeQuotas} : null);
  const usedByType = {};
  const accepted = [];
  const quarantined = [];
  const rejected = [];

  for (let i = 0; i < arr.length; i++) {
    const raw = arr[i];
    const res = validateQuestionItem(raw, spec, opts);
    const stem = res.normalized?.stem || clip(raw?.stem ?? raw?.q, 200);
    const isDup = Boolean(stem && existingStems.some(prev => isNearDuplicate(prev, stem)));
    if (isDup) {
      res.structuralErrors.push('duplicate_stem');
      res.criticalErrors.push('duplicate_stem');
      res.structuralValid = false;
      res.valid = false;
    }
    if (res.valid && quotas && Object.hasOwn(quotas, res.normalized.type)) {
      const used = usedByType[res.normalized.type] || 0;
      if (used >= quotas[res.normalized.type]) {
        res.structuralErrors.push('type_quota_exceeded');
        res.criticalErrors.push('type_quota_exceeded');
        res.structuralValid = false;
        res.valid = false;
      }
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
    usedByType[res.normalized.type] = (usedByType[res.normalized.type] || 0) + 1;
    if (res.needsHumanReview && opts.quarantineWarnings !== false) {
      quarantined.push({...res.normalized, quarantineReasons: res.warnings});
    }
    accepted.push(res.normalized);
  }
  return {accepted, quarantined, rejected};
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
  const seenStems = [];

  for (let i = 0; i < list.length; i++) {
    const q = list[i];
    const check = validateQuestionItem(q, spec, {strict: false});
    const stem = check.normalized?.stem || '';
    if (stem && seenStems.some(prev => normAr(prev) === normAr(stem))) {
      warnings.push({itemIndex: i + 1, id: q?.id || null, codes: ['duplicate_stem']});
    } else if (stem) {
      seenStems.push(stem);
    }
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

  const requestedCount = Number(opts.requestedCount) > 0 ? Number(opts.requestedCount) : list.length;
  const structuralValid = list.length > 0 && criticalErrors.every(e => !e.codes.some(c => STRUCT_ERRS.has(c)));
  const semanticValid = list.length > 0 && criticalErrors.every(e => !e.codes.some(c => SEM_ERRS.has(c)));
  const countSufficient = list.length > 0 && list.length >= requestedCount;
  const teacherApproved = opts.teacherApproved === true;
  const hasCriticalErrors = criticalErrors.length > 0;
  const exportReady = Boolean(list.length > 0 && !hasCriticalErrors && structuralValid && semanticValid && countSufficient && (opts.requireTeacherApproval ? teacherApproved : true));

  return {
    ok: !hasCriticalErrors,
    exportReady,
    hasCriticalErrors,
    quality: {
      structuralValid,
      semanticValid,
      countSufficient,
      teacherApproved,
      criticalErrorCount: criticalErrors.length,
      warningCount: warnings.length,
    },
    criticalErrors,
    warnings,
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
  const n = questions.length;
  const each = r2(totalPoints / n);
  let acc = 0;
  const out = questions.map((q, i) => {
    const pts = i === n - 1 ? r2(totalPoints - acc) : each;
    acc = r2(acc + pts);
    return {...q, points: pts};
  });
  return out;
}
