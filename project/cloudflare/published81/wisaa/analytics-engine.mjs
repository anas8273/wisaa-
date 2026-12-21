// Deterministic Analytics, Noor Parser, Microsoft Forms Matcher, and Pre/Post Cohort Engine
// Strictly enforces Section 11 & Section 22 data contracts. Zero AI guessing.

const ARABIC_DIGITS = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '٫': '.', '٬': '', '،': ',',
};

export function normalizeArabicDigits(value) {
  return String(value ?? '').replace(/[٠-٩۰-۹٫٬،]/g, ch => ARABIC_DIGITS[ch] ?? ch);
}

export function normalizeArabicName(name) {
  return String(name ?? '')
    .trim()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

const STATUS_TOKENS = [
  { status: 'absent', labelAr: 'غائب', re: /^(?:غائب|غائبة|غ|absent|abs)$/i },
  { status: 'exempt', labelAr: 'معفى', re: /^(?:معفى|معفي|معفاة|exempt)$/i },
  { status: 'unrecorded', labelAr: 'لم يرصد', re: /^(?:لم\s*يرصد|غير\s*مرصود|غير\s*مكتمل\s*الرصد|unrecorded|nr|-|—)$/i },
  { status: 'grading', labelAr: 'قيد التصحيح', re: /^(?:قيد\s*التصحيح|معلق|pending|grading)$/i },
  { status: 'incomplete', labelAr: 'غير مكتمل', re: /^(?:غير\s*مكتمل|ناقص|incomplete)$/i },
];

export function parseRawScoreValue(rawValue, maxScore = null) {
  if (rawValue === null || rawValue === undefined || String(rawValue).trim() === '') {
    return { kind: 'status', status: 'missing', labelAr: 'قيمة ناقصة', numeric: null, needsReview: true, reviewReason: 'missing_value' };
  }
  const normalized = normalizeArabicDigits(String(rawValue).trim());
  for (const item of STATUS_TOKENS) {
    if (item.re.test(normalized)) {
      return { kind: 'status', status: item.status, labelAr: item.labelAr, numeric: null, needsReview: false, reviewReason: null };
    }
  }
  const num = Number(normalized.replace(/,/g, ''));
  if (!Number.isFinite(num)) {
    return { kind: 'invalid', status: 'invalid', labelAr: 'قيمة غير رقمية', numeric: null, needsReview: true, reviewReason: 'non_numeric', raw: String(rawValue) };
  }
  if (num < 0) {
    return { kind: 'out_of_range', status: 'negative_score', labelAr: 'درجة سالبة تحتاج مراجعة', numeric: num, needsReview: true, reviewReason: 'negative_score' };
  }
  if (maxScore !== null && Number.isFinite(maxScore) && num > maxScore) {
    return { kind: 'out_of_range', status: 'exceeds_max', labelAr: 'درجة أعلى من العظمى تحتاج مراجعة', numeric: num, needsReview: true, reviewReason: 'exceeds_max' };
  }
  return { kind: 'score', status: 'graded', labelAr: 'مرصود', numeric: num, needsReview: false, reviewReason: null };
}

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function computeMedian(sorted) {
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : round2((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * Contract-bound cohort analysis.
 * Strictly separates graded, absent, exempt, unrecorded, grading, incomplete, and needsReview.
 * Supports both equal-weight average of percentages and total-points ratio without mixing them.
 */
export function analyzeCohortScores(records, policy = {}) {
  const maxScore = Number.isFinite(policy.maxScore) ? Number(policy.maxScore) : null;
  const passThreshold = Number.isFinite(policy.passThreshold) ? Number(policy.passThreshold) : null;
  const masteryThreshold = Number.isFinite(policy.masteryThreshold) ? Number(policy.masteryThreshold) : null;
  const excludeUngraded = policy.excludeUngraded !== false;
  const aggregationMethod = policy.aggregationMethod === 'total_points_ratio' ? 'total_points_ratio' : 'equal_weight_percent';
  const policyVersion = policy.policyVersion || 'wisaa-analytics-v1.0';
  const unit = policy.unit || 'student';

  const statusCounts = {
    enrolled: records.length,
    graded: 0,
    absent: 0,
    exempt: 0,
    unrecorded: 0,
    grading: 0,
    incomplete: 0,
    missing: 0,
    needsReview: 0,
  };

  const gradedItems = [];
  const reviewQueue = [];
  const seenStudents = new Set();
  const duplicateStudents = [];

  for (let i = 0; i < records.length; i++) {
    const rec = records[i] || {};
    const studentKey = rec.studentId || (rec.name ? normalizeArabicName(rec.name) : `row_${i + 1}`);
    if (unit === 'student') {
      if (seenStudents.has(studentKey)) {
        duplicateStudents.push({ index: i, studentKey, name: rec.name || studentKey });
        continue;
      }
      seenStudents.add(studentKey);
    }

    const rowMax = Number.isFinite(rec.maxScore) ? Number(rec.maxScore) : maxScore;
    const parsed = parseRawScoreValue(rec.score ?? rec.rawScore, rowMax);
    if (parsed.needsReview) {
      statusCounts.needsReview++;
      if (parsed.status === 'missing') statusCounts.missing++;
      reviewQueue.push({ index: i, studentId: rec.studentId || null, name: rec.name || `سجل ${i + 1}`, raw: rec.score ?? rec.rawScore, reason: parsed.reviewReason, labelAr: parsed.labelAr });
      continue;
    }
    if (parsed.kind === 'status') {
      if (Object.hasOwn(statusCounts, parsed.status)) statusCounts[parsed.status]++;
      continue;
    }
    statusCounts.graded++;
    gradedItems.push({
      studentId: rec.studentId || studentKey,
      name: rec.name || `طالب ${i + 1}`,
      score: parsed.numeric,
      maxScore: rowMax,
      percent: rowMax && rowMax > 0 ? (parsed.numeric / rowMax) * 100 : null,
    });
  }

  const uniqueEnrolled = statusCounts.enrolled - duplicateStudents.length;
  const denominator = excludeUngraded ? statusCounts.graded : (uniqueEnrolled - statusCounts.exempt);
  const scores = gradedItems.map(g => g.score).sort((a, b) => a - b);
  const mean = scores.length ? round2(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  const median = computeMedian(scores);
  const min = scores.length ? scores[0] : null;
  const max = scores.length ? scores[scores.length - 1] : null;

  const withMax = gradedItems.filter(g => g.maxScore && g.maxScore > 0);
  const equalWeightPercentMean = withMax.length
    ? round2(withMax.reduce((acc, g) => acc + (g.score / g.maxScore) * 100, 0) / withMax.length)
    : null;
  const totalEarned = withMax.reduce((acc, g) => acc + g.score, 0);
  const totalPossible = withMax.reduce((acc, g) => acc + g.maxScore, 0);
  const totalPointsRatioPercent = totalPossible > 0 ? round2((totalEarned / totalPossible) * 100) : null;

  const passCount = passThreshold !== null ? gradedItems.filter(g => g.score >= passThreshold).length : null;
  const passRatePercent = passCount !== null && denominator > 0 ? round2((passCount / denominator) * 100) : null;

  const masteryCount = masteryThreshold !== null ? gradedItems.filter(g => g.score >= masteryThreshold).length : null;
  const masteryRatePercent = masteryCount !== null && denominator > 0 ? round2((masteryCount / denominator) * 100) : null;

  const selectedAggregatePercent = aggregationMethod === 'total_points_ratio'
    ? totalPointsRatioPercent
    : equalWeightPercentMean;

  return {
    contract: {
      unit,
      policyVersion,
      excludeUngraded,
      denominator,
      denominatorLabelAr: excludeUngraded ? 'المصححون فقط (بعد استبعاد الغائب ولم يرصد)' : 'المسجلون المؤهلون',
      aggregationMethod,
      aggregationMethodLabelAr: aggregationMethod === 'total_points_ratio'
        ? 'نسبة مجموع النقاط إلى مجموع العظمى'
        : 'متوسط النسب متساوي الوزن',
      dataBoundaryNotice: 'تُحسب هذه المؤشرات من المجاميع المتاحة فقط؛ لا يجوز استنتاج ضعف مهارة محددة من المجموع وحده.',
    },
    counts: statusCounts,
    stats: {
      mean,
      median,
      min,
      max,
      equalWeightPercentMean,
      totalPointsRatioPercent,
      totalEarned: round2(totalEarned),
      totalPossible: round2(totalPossible),
      selectedAggregatePercent,
      passThreshold,
      passCount,
      passRatePercent,
      masteryThreshold,
      masteryCount,
      masteryRatePercent,
    },
    gradedItems,
    reviewQueue,
    duplicateStudents,
  };
}

/**
 * Pre/Post matched cohort comparison.
 * Reports exact percentage-point delta (e.g., 60% -> 75% = +15 percentage points),
 * matched count, missing students, and explicit comparability caveats.
 */
function extractValidPrePostPercent(r, defaultMax) {
  if (!r || typeof r !== 'object') return null;
  if (r.percent !== null && r.percent !== undefined && r.percent !== '' && typeof r.percent !== 'boolean' && !Array.isArray(r.percent)) {
    const rawPct = normalizeArabicDigits(String(r.percent).trim());
    if (rawPct === '') return null;
    const p = Number(rawPct);
    if (Number.isFinite(p) && p >= 0 && p <= 100) return p;
    return null;
  }
  const rawMax = r.maxScore !== undefined && r.maxScore !== null && r.maxScore !== '' ? Number(r.maxScore) : Number(defaultMax);
  if (!Number.isFinite(rawMax) || rawMax <= 0) return null;
  if (typeof r.score === 'boolean' || Array.isArray(r.score)) return null;
  const parsed = parseRawScoreValue(r.score, rawMax);
  if (parsed.kind !== 'score' || !Number.isFinite(parsed.numeric)) return null;
  return (parsed.numeric / rawMax) * 100;
}

function normalizeExplicitStudentId(r) {
  const raw = r?.studentRef !== undefined && r?.studentRef !== null && String(r.studentRef).trim() !== ''
    ? String(r.studentRef).trim()
    : (r?.studentId !== undefined && r?.studentId !== null && String(r.studentId).trim() !== ''
      ? String(r.studentId).trim()
      : '');
  if (!raw) return { rawId: null, normId: null };
  return { rawId: raw, normId: normalizeArabicDigits(raw).trim().toLowerCase() };
}

export function analyzePrePostMatched(preRecords, postRecords, options = {}) {
  const preList = Array.isArray(preRecords) ? preRecords : [];
  const postList = Array.isArray(postRecords) ? postRecords : [];

  const prepare = (list, defaultMax) => {
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (!r || typeof r !== 'object') continue;
      const pct = extractValidPrePostPercent(r, defaultMax);
      if (pct === null || !Number.isFinite(pct)) continue;
      const { rawId, normId } = normalizeExplicitStudentId(r);
      const name = String(r.name ?? r.studentName ?? '').trim();
      const normName = name ? normalizeArabicName(name) : '';
      if (!normId && !normName) continue;
      out.push({
        idx: i,
        rawRef: r.studentRef ? String(r.studentRef).trim() : null,
        rawId,
        normId,
        name,
        normName,
        percent: pct,
        assisted: Boolean(r.assisted),
      });
    }
    return out;
  };

  const preValid = prepare(preList, options.preMaxScore);
  const postValid = prepare(postList, options.postMaxScore ?? options.preMaxScore);

  const preNameCount = new Map();
  const postNameCount = new Map();
  for (const r of preValid) if (r.normName) preNameCount.set(r.normName, (preNameCount.get(r.normName) || 0) + 1);
  for (const r of postValid) if (r.normName) postNameCount.set(r.normName, (postNameCount.get(r.normName) || 0) + 1);

  const preById = new Map();
  const postById = new Map();
  for (const r of preValid) if (r.normId) preById.set(r.normId, r);
  for (const r of postValid) if (r.normId) postById.set(r.normId, r);

  const matched = [];
  const missingPost = [];
  const missingPre = [];
  const ambiguousStudents = [];
  const matchedPre = new Set();
  const matchedPost = new Set();
  const flaggedAmbiguousNames = new Set();

  const pushMatched = (pre, post, matchStrategy) => {
    const prePct = round2(pre.percent);
    const postPct = round2(post.percent);
    const id = pre.rawId || post.rawId || pre.normName || post.normName;
    matched.push({
      studentId: id,
      studentRef: pre.rawRef || post.rawRef || null,
      name: post.name || pre.name || id,
      matchStrategy,
      prePercent: prePct,
      postPercent: postPct,
      prePct,
      postPct,
      deltaPercentagePoints: round2(postPct - prePct),
      preAssisted: pre.assisted,
      postAssisted: post.assisted,
    });
    matchedPre.add(pre);
    matchedPost.add(post);
  };

  // Pass 1: Strict studentRef / studentId match first
  for (const [normId, pre] of preById.entries()) {
    if (postById.has(normId)) {
      pushMatched(pre, postById.get(normId), 'student_id');
    }
  }

  // Pass 2: Name fallback ONLY when at least one side lacks an explicit studentRef/studentId
  // AND the normalized name appears uniquely in each cohort; duplicate names without IDs go to ambiguousStudents.
  const remainingPreByName = new Map();
  const remainingPostByName = new Map();
  for (const r of preValid) {
    if (matchedPre.has(r) || !r.normName) continue;
    if (!remainingPreByName.has(r.normName)) remainingPreByName.set(r.normName, []);
    remainingPreByName.get(r.normName).push(r);
  }
  for (const r of postValid) {
    if (matchedPost.has(r) || !r.normName) continue;
    if (!remainingPostByName.has(r.normName)) remainingPostByName.set(r.normName, []);
    remainingPostByName.get(r.normName).push(r);
  }

  const allUnmatchedNames = new Set([...remainingPreByName.keys(), ...remainingPostByName.keys()]);
  for (const normName of allUnmatchedNames) {
    const pList = remainingPreByName.get(normName) || [];
    const qList = remainingPostByName.get(normName) || [];
    const preHasNoId = pList.some(r => !r.normId);
    const postHasNoId = qList.some(r => !r.normId);
    const totalPre = preNameCount.get(normName) || 0;
    const totalPost = postNameCount.get(normName) || 0;

    if ((preHasNoId || postHasNoId) && (totalPre > 1 || totalPost > 1)) {
      flaggedAmbiguousNames.add(normName);
      const displayName = pList[0]?.name || qList[0]?.name || normName;
      ambiguousStudents.push({
        name: displayName,
        normalizedName: normName,
        preCount: totalPre,
        postCount: totalPost,
        reason: 'duplicate_name_without_student_id',
        messageAr: `الاسم «${displayName}» مكرر دون معرّف طالب مميز؛ لم يُطابَق تلقائيًا تجنبًا للخلط.`,
      });
      continue;
    }

    if (pList.length === 1 && qList.length === 1 && totalPre === 1 && totalPost === 1) {
      const pre = pList[0];
      const post = qList[0];
      // Never match by name when BOTH sides carry distinct explicit studentIds!
      if (!pre.normId || !post.normId) {
        pushMatched(pre, post, 'unique_name');
      }
    }
  }

  for (const pre of preValid) {
    if (matchedPre.has(pre)) continue;
    if (!pre.normId && pre.normName && flaggedAmbiguousNames.has(pre.normName)) continue;
    missingPost.push({ studentId: pre.rawId || pre.normName, studentRef: pre.rawRef, name: pre.name || pre.rawId });
  }
  for (const post of postValid) {
    if (matchedPost.has(post)) continue;
    if (!post.normId && post.normName && flaggedAmbiguousNames.has(post.normName)) continue;
    missingPre.push({ studentId: post.rawId || post.normName, studentRef: post.rawRef, name: post.name || post.rawId });
  }

  const preMeanPercent = matched.length ? round2(matched.reduce((s, m) => s + m.prePercent, 0) / matched.length) : null;
  const postMeanPercent = matched.length ? round2(matched.reduce((s, m) => s + m.postPercent, 0) / matched.length) : null;
  const deltaPercentagePoints = preMeanPercent !== null && postMeanPercent !== null ? round2(postMeanPercent - preMeanPercent) : null;

  return {
    matchedCount: matched.length,
    missingPreCount: missingPre.length,
    missingPostCount: missingPost.length,
    ambiguousCount: ambiguousStudents.length,
    missingPre,
    missingPost,
    ambiguousStudents,
    preMeanPercent,
    postMeanPercent,
    prePct: preMeanPercent,
    postPct: postMeanPercent,
    deltaPercentagePoints,
    deltaUnitAr: 'نقطة مئوية',
    preDate: options.preDate || null,
    postDate: options.postDate || null,
    formsIdentical: Boolean(options.formsIdentical),
    comparabilityDisclaimerAr: 'الفرق وصفي ضمن المجموعة المشتركة فقط، ولا يثبت بمفرده تكافؤ النموذجين أو أن البرنامج وحده سبب التحسن.',
    matched,
  };
}

/**
 * Item & Skill analysis strictly respecting data boundaries.
 * - Binary items: p-value (difficulty index, higher = easier).
 * - Partial credit items: mean points & mean ratio (never conflated with binary p-value).
 * - Corrected item-total correlation (r_it): uses sum of OTHER items; null if variance == 0 or N < 3.
 * - Multi-skill items split weight explicitly (1 / skills.length) so points never double-count.
 */
export function analyzeItemsAndSkills(items, studentResponses, options = {}) {
  if (!Array.isArray(items) || !items.length) {
    return {
      allowed: false,
      reason: 'no_item_definitions',
      messageAr: 'لا تتوفر بيانات بنود؛ لا يمكن حساب مؤشرات الأسئلة أو المهارات من المجاميع فقط.',
      itemStats: [],
      skillStats: [],
    };
  }

  const itemStats = [];
  const skillBuckets = new Map();

  // Compute total score per student for corrected item-total correlation
  const studentTotals = studentResponses.map(sr => {
    let total = 0;
    for (const item of items) {
      const val = Number(sr.scores?.[item.id] ?? 0);
      if (Number.isFinite(val)) total += val;
    }
    return total;
  });

  for (const item of items) {
    const maxPoints = Number(item.maxPoints ?? 1);
    const isBinary = item.scoringType === 'binary' || (maxPoints === 1 && item.scoringType !== 'partial');
    const observed = [];
    const restTotals = [];
    const optionCounts = {};
    let omittedCount = 0;

    studentResponses.forEach((sr, idx) => {
      const rawAnswer = sr.answers?.[item.id];
      if (sr.answers && (rawAnswer === undefined || rawAnswer === null || rawAnswer === '')) {
        omittedCount++;
      } else if (sr.answers) {
        const key = String(rawAnswer);
        optionCounts[key] = (optionCounts[key] || 0) + 1;
      }
      const pts = sr.scores?.[item.id];
      if (pts !== undefined && pts !== null && Number.isFinite(Number(pts))) {
        const numPts = Number(pts);
        observed.push(numPts);
        restTotals.push(studentTotals[idx] - numPts);
      }
    });

    const n = observed.length;
    const meanPoints = n ? round2(observed.reduce((a, b) => a + b, 0) / n) : null;
    const meanRatio = n && maxPoints > 0 ? round2((observed.reduce((a, b) => a + b, 0) / (n * maxPoints)) * 100) : null;

    // Corrected item-total correlation r_it
    let correctedItemTotal = null;
    let discriminationNote = null;
    if (n < 3) {
      discriminationNote = 'عدد الحالات أقل من الحد الأدنى (3) لحساب الارتباط.';
    } else {
      const meanX = observed.reduce((a, b) => a + b, 0) / n;
      const meanY = restTotals.reduce((a, b) => a + b, 0) / n;
      let cov = 0, varX = 0, varY = 0;
      for (let i = 0; i < n; i++) {
        const dx = observed[i] - meanX;
        const dy = restTotals[i] - meanY;
        cov += dx * dy;
        varX += dx * dx;
        varY += dy * dy;
      }
      if (varX === 0 || varY === 0) {
        discriminationNote = 'انعدام التباين؛ لا يمكن حساب معامل التمييز.';
      } else {
        correctedItemTotal = round2(cov / Math.sqrt(varX * varY));
        if (correctedItemTotal < 0) {
          discriminationNote = 'تمييز سلبي: راجع مفتاح الإجابة وصياغة السؤال ولا تحذفه آليًا.';
        }
      }
    }

    itemStats.push({
      id: item.id,
      version: item.version || '1',
      scoringType: isBinary ? 'binary' : 'partial',
      maxPoints,
      n,
      pValuePercent: isBinary ? meanRatio : null,
      pValueNoteAr: isBinary ? 'نسبة الإجابات الصحيحة (ارتفاعها يعني سؤالًا أسهل).' : null,
      meanPoints: isBinary ? null : meanPoints,
      meanRatioPercent: isBinary ? null : meanRatio,
      correctedItemTotal,
      discriminationNote,
      distractorsAvailable: studentResponses.some(sr => sr.answers && Object.keys(sr.answers).length > 0),
      optionCounts: studentResponses.some(sr => sr.answers) ? optionCounts : null,
      omittedCount,
    });

    // Multi-skill explicit weight splitting (prevents double-counting points!)
    const skills = Array.isArray(item.skills) && item.skills.length ? item.skills : (item.skillId ? [item.skillId] : []);
    if (skills.length && n > 0) {
      const share = 1 / skills.length;
      const earnedSum = observed.reduce((a, b) => a + b, 0) * share;
      const possibleSum = (n * maxPoints) * share;
      for (const skillId of skills) {
        if (!skillBuckets.has(skillId)) {
          skillBuckets.set(skillId, { skillId, itemIds: [], evidenceCount: 0, earnedPoints: 0, possiblePoints: 0, splitApplied: false });
        }
        const bucket = skillBuckets.get(skillId);
        bucket.itemIds.push(item.id);
        bucket.evidenceCount += n;
        bucket.earnedPoints += earnedSum;
        bucket.possiblePoints += possibleSum;
        if (skills.length > 1) bucket.splitApplied = true;
      }
    }
  }

  const skillStats = [...skillBuckets.values()].map(b => {
    const ratioPercent = b.possiblePoints > 0 ? round2((b.earnedPoints / b.possiblePoints) * 100) : null;
    const lowEvidence = b.itemIds.length < 3;
    return {
      skillId: b.skillId,
      itemCount: b.itemIds.length,
      evidenceCount: b.evidenceCount,
      earnedPoints: round2(b.earnedPoints),
      possiblePoints: round2(b.possiblePoints),
      ratioPercent,
      splitApplied: b.splitApplied,
      lowEvidence,
      verdictAr: lowEvidence
        ? `أدلة محدودة (${b.itemIds.length} بنود فقط؛ لا يُطلق حكم شامل على الإتقان)`
        : (ratioPercent >= 80 ? 'أداء متقدم وفق الأدلة المتاحة' : ratioPercent >= 60 ? 'أداء متوسط يحتاج تعزيزًا' : 'يحتاج دعمًا وتدخلًا علاجيًا'),
    };
  });

  return {
    allowed: true,
    itemStats,
    skillStats,
  };
}

const SKIP_ROW_RE = /^(?:الاسم|اسم\s*الطالب(?:ة)?|الطالب|الطالبة|المجموع|الإجمالي|الاجمالي|المتوسط|المعدل|ملاحظات|الهوية|الرقم|الصف|الفصل|total|average|name|score)$/i;

/**
 * Noor table paste / CSV analyzer.
 * Handles Arabic digits, skips header/summary rows, separates absent/unrecorded from 0,
 * and asks for explicit maxScore confirmation when not provided.
 */
export function parseNoorTable(rawText, options = {}) {
  const lines = String(rawText ?? '').split(/\r?\n/).filter(l => l.trim().length > 0);
  const confirmedMax = Number.isFinite(options.maxScore) && options.maxScore > 0 ? Number(options.maxScore) : null;
  const supportCutoffPct = Number.isFinite(options.supportCutoffPct) ? options.supportCutoffPct : 60;
  const excellenceCutoffPct = Number.isFinite(options.excellenceCutoffPct) ? options.excellenceCutoffPct : 85;

  const extractedRows = [];
  const skippedRows = [];

  for (const rawLine of lines) {
    const line = rawLine.replace(/^\s+/, '');
    const delimited = rawLine.includes('\t') || rawLine.includes(',');
    const cols = rawLine.includes('\t') ? rawLine.split('\t') : rawLine.includes(',') ? rawLine.split(',') : line.trim().split(/\s{2,}/);
    const cleaned = cols.map(c => c.trim());
    if (!delimited && cleaned.length < 2) {
      // Try splitting last token as score if single-space separated
      const m = /^(.+?)\s+([^\s]+)$/.exec(line.trim());
      if (!m) { skippedRows.push({ line: line.trim(), reason: 'unparseable' }); continue; }
      cleaned.splice(0, cleaned.length, m[1].trim(), m[2].trim());
    }
    if (cleaned.length < 2) { skippedRows.push({ line: line.trim(), reason: 'unparseable' }); continue; }
    const firstCol = cleaned[0];
    // Header or summary row anywhere in first two columns -> skip completely (never treat as student!)
    if (SKIP_ROW_RE.test(firstCol) || /^(?:م|#|رقم)$/.test(firstCol)) {
      skippedRows.push({ line: line.trim(), reason: 'header_or_summary' });
      continue;
    }
    const isNumericSerial = /^(?:\d+|[٠-٩]+)$/.test(firstCol);
    if (isNumericSerial && cleaned.length >= 3) {
      const name = cleaned[1];
      const rawScore = cleaned[cleaned.length - 1];
      if (!name || SKIP_ROW_RE.test(name)) { skippedRows.push({ line: line.trim(), reason: 'header_or_summary' }); continue; }
      extractedRows.push({ name, rawScore });
      continue;
    }
    if (cleaned.length >= 3 && SKIP_ROW_RE.test(cleaned[1])) {
      skippedRows.push({ line: line.trim(), reason: 'header_or_summary' });
      continue;
    }
    const name = firstCol;
    const rawScore = cleaned[cleaned.length - 1];
    extractedRows.push({ name, rawScore });
  }

  const observedNums = extractedRows
    .map(r => parseRawScoreValue(r.rawScore).numeric)
    .filter(n => n !== null && n >= 0);
  const highestObserved = observedNums.length ? Math.max(...observedNums) : null;
  const requiresMaxScoreConfirmation = confirmedMax === null;
  const effectiveMax = confirmedMax; // Never silently assume highestObserved as confirmed max!

  const analysis = analyzeCohortScores(
    extractedRows.map((r, idx) => ({ studentId: `noor_${idx + 1}`, name: r.name, score: r.rawScore, maxScore: effectiveMax })),
    {
      maxScore: effectiveMax,
      passThreshold: effectiveMax ? round2(effectiveMax * 0.5) : null,
      masteryThreshold: effectiveMax ? round2(effectiveMax * (excellenceCutoffPct / 100)) : null,
      policyVersion: 'noor-import-v1.0',
    }
  );

  const supportGroup = [];
  const averageGroup = [];
  const excellenceGroup = [];
  if (effectiveMax) {
    for (const item of analysis.gradedItems) {
      const pct = (item.score / effectiveMax) * 100;
      if (pct < supportCutoffPct) supportGroup.push(item);
      else if (pct >= excellenceCutoffPct) excellenceGroup.push(item);
      else averageGroup.push(item);
    }
  }

  return {
    sourceType: 'noor_import',
    officialApiDisclaimerAr: 'هذا تحليل محلي لكشف مستورد من المستخدم؛ ليس اتصالًا مباشرًا بنظام نور ولا يُخلط ببطاقة نافس.',
    requiresMaxScoreConfirmation,
    highestObserved,
    confirmedMaxScore: effectiveMax,
    extractedCount: extractedRows.length,
    skippedRows,
    analysis,
    groups: { supportGroup, averageGroup, excellenceGroup },
  };
}

/**
 * Microsoft Forms results matcher against a classroom roster.
 * Detects exact matches, duplicate attempts, unmatched submissions, and missing students.
 */
export function matchMicrosoftFormsResults(roster, formsRows) {
  const rosterIndex = new Map();
  const rosterByNormName = new Map();
  for (const s of roster) {
    const id = String(s.studentId || s.id || '');
    const norm = normalizeArabicName(s.name);
    if (id) rosterIndex.set(id, s);
    if (!rosterByNormName.has(norm)) rosterByNormName.set(norm, []);
    rosterByNormName.get(norm).push(s);
  }

  const matched = [];
  const duplicates = [];
  const unmatchedSubmissions = [];
  const ambiguousMatches = [];
  const submittedStudentIds = new Set();

  for (let i = 0; i < formsRows.length; i++) {
    const row = formsRows[i] || {};
    let target = null;
    if (row.studentId && rosterIndex.has(String(row.studentId))) {
      target = rosterIndex.get(String(row.studentId));
    } else if (row.name) {
      const candidates = rosterByNormName.get(normalizeArabicName(row.name)) || [];
      if (candidates.length === 1) target = candidates[0];
      else if (candidates.length > 1) {
        ambiguousMatches.push({ rowIndex: i, submittedName: row.name, candidates: candidates.map(c => c.name), reason: 'duplicate_roster_name' });
        continue;
      }
    }

    if (!target) {
      unmatchedSubmissions.push({ rowIndex: i, submittedName: row.name || '', score: row.score });
      continue;
    }

    const sid = String(target.studentId || target.id || target.name);
    if (submittedStudentIds.has(sid)) {
      duplicates.push({ rowIndex: i, studentId: sid, name: target.name, score: row.score, submittedAt: row.submittedAt || null });
    } else {
      submittedStudentIds.add(sid);
      matched.push({ rowIndex: i, studentId: sid, name: target.name, score: row.score, maxScore: row.maxScore ?? null, submittedAt: row.submittedAt || null });
    }
  }

  const notSubmitted = roster.filter(s => !submittedStudentIds.has(String(s.studentId || s.id || s.name)));

  return {
    rosterCount: roster.length,
    totalFormsRows: formsRows.length,
    matchedCount: matched.length,
    duplicateCount: duplicates.length,
    unmatchedCount: unmatchedSubmissions.length,
    ambiguousCount: ambiguousMatches.length,
    notSubmittedCount: notSubmitted.length,
    matched,
    duplicates,
    unmatchedSubmissions,
    ambiguousMatches,
    notSubmitted,
  };
}
