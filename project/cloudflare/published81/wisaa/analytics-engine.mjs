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

function toExactRational(val) {
  if (val === null || val === undefined || val === '' || typeof val === 'boolean') return null;
  let s = normalizeArabicDigits(String(val).trim()).replace(',', '.');
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s)) return null;
  if (/e/i.test(s)) {
    const n = Number(s); if (!Number.isFinite(n)) return null;
    s = n.toFixed(12).replace(/0+$/, '').replace(/\.$/, '');
  }
  const neg = s.startsWith('-');
  s = s.replace(/^[+-]/, '');
  const [ip = '0', fp = ''] = s.split('.');
  const num = BigInt((ip + fp) || '0'), den = 10n ** BigInt(fp.length);
  return {num: neg ? -num : num, den};
}
export function compareExactDecimal(aVal, bVal) {
  const a = toExactRational(aVal), b = toExactRational(bVal);
  if (!a || !b) return null;
  const l = a.num * b.den, r = b.num * a.den;
  return l > r ? 1 : l < r ? -1 : 0;
}
export function compareDecimalRatioPct(score, maxScore, pctThreshold) {
  const a = toExactRational(score), b = toExactRational(maxScore), p = toExactRational(pctThreshold);
  if (!a || !b || !p || b.num <= 0n) return null;
  const l = a.num * b.den * 100n * p.den, r = p.num * b.num * a.den;
  return l > r ? 1 : l < r ? -1 : 0;
}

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
  const numStr = ['number','string'].includes(typeof rawValue) && /^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(normalized)
    ? normalized.replace(',', '.') : '';
  const num = numStr ? Number(numStr) : NaN;
  if (!Number.isFinite(num)) {
    return { kind: 'invalid', status: 'invalid', labelAr: 'قيمة غير رقمية', numeric: null, needsReview: true, reviewReason: 'non_numeric', raw: String(rawValue) };
  }
  if (num < 0) {
    return { kind: 'out_of_range', status: 'negative_score', labelAr: 'درجة سالبة تحتاج مراجعة', numeric: num, needsReview: true, reviewReason: 'negative_score' };
  }
  if (maxScore !== null && Number.isFinite(maxScore) && (compareExactDecimal(numStr, maxScore) ?? (num > maxScore ? 1 : 0)) > 0) {
    return { kind: 'out_of_range', status: 'exceeds_max', labelAr: 'درجة أعلى من العظمى تحتاج مراجعة', numeric: num, needsReview: true, reviewReason: 'exceeds_max' };
  }
  return { kind: 'score', status: 'graded', labelAr: 'مرصود', numeric: num, rawExact: numStr, needsReview: false, reviewReason: null };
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
  const rows = [];
  const reviewQueue = [];
  const seenStudents = new Set();
  const duplicateStudents = [];

  for (let i = 0; i < records.length; i++) {
    const rec = records[i] || {};
    const studentKey = rec.studentId || (rec.name ? normalizeArabicName(rec.name) : `row_${i + 1}`);
    const rowMax = Number.isFinite(rec.maxScore) ? Number(rec.maxScore) : maxScore;
    const rawScore = rec.score ?? rec.rawScore;
    const parsed = parseRawScoreValue(rawScore, rowMax);
    const duplicate = unit === 'student' && seenStudents.has(studentKey);
    // Preserve every accepted source row, including duplicates and review cases.
    // Statistical inclusion remains explicit and does not turn a missing value into zero.
    const record = {
      index: i, studentId: rec.studentId || studentKey,
      identitySource: rec.identitySource || (rec.studentId || rec.studentRef ? 'explicit' : 'name'),
      externalId: rec.externalId || null, name: rec.name || `سجل ${i + 1}`,
      className: rec.className || '', rawScore: rawScore ?? '',
      score: parsed.kind === 'score' ? parsed.numeric : null,
      maxScore: rowMax, percent: parsed.kind === 'score' && rowMax > 0 ? parsed.numeric / rowMax * 100 : null,
      status: parsed.status, labelAr: parsed.labelAr, duplicate,
      includedInMetrics: !duplicate && parsed.kind === 'score' && !parsed.needsReview,
      needsReview: duplicate || parsed.needsReview,
      reviewReason: duplicate ? 'duplicate_student' : parsed.reviewReason,
      ...(Number.isInteger(rec.sheetIndex) ? {sheetIndex: rec.sheetIndex} : {}),
      ...(Number.isInteger(rec.sourceRow) ? {sourceRow: rec.sourceRow} : {}),
    };
    rows.push(record);
    if (unit === 'student') {
      if (duplicate) {
        duplicateStudents.push({ index: i, studentKey, name: rec.name || studentKey });
        continue;
      }
      seenStudents.add(studentKey);
    }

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
      identitySource: record.identitySource,
      className: record.className,
      studentId: rec.studentId || studentKey,
      name: rec.name || `طالب ${i + 1}`,
      score: parsed.numeric,
      rawScoreExact: parsed.rawExact ?? String(parsed.numeric),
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

  const passPctPolicy = Number.isFinite(policy.passThresholdPct) ? Number(policy.passThresholdPct) : null;
  const masteryPctPolicy = Number.isFinite(policy.masteryThresholdPct) ? Number(policy.masteryThresholdPct) : null;
  const meetsPass = g => passPctPolicy !== null && g.maxScore > 0
    ? (compareDecimalRatioPct(g.rawScoreExact ?? g.score, g.maxScore, passPctPolicy) ?? -1) >= 0
    : (compareExactDecimal(g.rawScoreExact ?? g.score, passThreshold) ?? -1) >= 0;
  const meetsMastery = g => masteryPctPolicy !== null && g.maxScore > 0
    ? (compareDecimalRatioPct(g.rawScoreExact ?? g.score, g.maxScore, masteryPctPolicy) ?? -1) >= 0
    : (compareExactDecimal(g.rawScoreExact ?? g.score, masteryThreshold) ?? -1) >= 0;

  const passCount = (passThreshold !== null || passPctPolicy !== null) ? gradedItems.filter(meetsPass).length : null;
  const passRatePercent = passCount !== null && denominator > 0 ? round2((passCount / denominator) * 100) : null;

  const masteryCount = (masteryThreshold !== null || masteryPctPolicy !== null) ? gradedItems.filter(meetsMastery).length : null;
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
    rows,
    nonGradedItems: rows.filter(row => !row.duplicate && !row.includedInMetrics),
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
    const rawPct = normalizeArabicDigits(String(r.percent).trim()).replace(',', '.');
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
  if (['name', 'row'].includes(r?.identitySource)) return {rawId: null, normId: null};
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
        points: parseRawScoreValue(r.score).numeric,
        scale: noorMaxScore(r.maxScore ?? defaultMax),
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
  const preIdCounts = new Map(), postIdCounts = new Map();
  for (const r of preValid) if (r.normId) {preById.set(r.normId, r); preIdCounts.set(r.normId, (preIdCounts.get(r.normId) || 0) + 1);}
  for (const r of postValid) if (r.normId) {postById.set(r.normId, r); postIdCounts.set(r.normId, (postIdCounts.get(r.normId) || 0) + 1);}
  const ambiguousIds = new Set([...preIdCounts, ...postIdCounts].filter(([, count]) => count > 1).map(([id]) => id));

  const matched = [];
  const missingPost = [];
  const missingPre = [];
  const ambiguousStudents = [];
  const matchedPre = new Set();
  const matchedPost = new Set();
  const flaggedAmbiguousNames = new Set();
  for (const id of ambiguousIds) ambiguousStudents.push({studentId: id, name: preById.get(id)?.name || postById.get(id)?.name || id,
    preCount: preIdCounts.get(id) || 0, postCount: postIdCounts.get(id) || 0, reason: 'duplicate_student_id', messageAr: 'معرّف الطالب مكرر في القياس؛ لم تُختر آخر درجة تلقائيًا.'});

  const scorePairs = [];
  const pushMatched = (pre, post, matchStrategy) => {
    const sameScale = pre.scale && pre.scale === post.scale && pre.points !== null && post.points !== null &&
      pre.points >= 0 && post.points >= 0 && pre.points <= pre.scale && post.points <= post.scale &&
      pre.points / pre.scale * 100 === pre.percent && post.points / post.scale * 100 === post.percent;
    scorePairs.push({pre:pre.percent,post:post.percent,scale:sameScale ? pre.scale : null,delta:sameScale ? post.points-pre.points : null});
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
      deltaPercentagePoints: round2(post.percent - pre.percent),
      preAssisted: pre.assisted,
      postAssisted: post.assisted,
    });
    matchedPre.add(pre);
    matchedPost.add(post);
  };

  // Pass 1: Strict studentRef / studentId match first
  for (const [normId, pre] of preById.entries()) {
    if (!ambiguousIds.has(normId) && postById.has(normId)) {
      pushMatched(pre, postById.get(normId), 'student_id');
    }
  }

  // Pass 2: Name fallback ONLY when at least one side lacks an explicit studentRef/studentId
  // AND the normalized name appears uniquely in each cohort; duplicate names without IDs go to ambiguousStudents.
  const remainingPreByName = new Map();
  const remainingPostByName = new Map();
  for (const r of preValid) {
    if (matchedPre.has(r) || !r.normName || ambiguousIds.has(r.normId)) continue;
    if (!remainingPreByName.has(r.normName)) remainingPreByName.set(r.normName, []);
    remainingPreByName.get(r.normName).push(r);
  }
  for (const r of postValid) {
    if (matchedPost.has(r) || !r.normName || ambiguousIds.has(r.normId)) continue;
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

  const meanPair = fn => scorePairs.length ? round2(scorePairs.reduce((sum,p)=>sum+fn(p),0)/scorePairs.length) : null;
  const preMeanPercent = meanPair(p=>p.pre);
  const postMeanPercent = meanPair(p=>p.post);
  const deltaPercentagePoints = meanPair(p=>p.post-p.pre);
  const commonScale = scorePairs[0]?.scale && scorePairs.every(p=>p.scale===scorePairs[0].scale) ? scorePairs[0].scale : null;
  const deltaPoints = commonScale ? meanPair(p=>p.delta) : null;

  return {
    inputSummary: {preRows: preList.length, postRows: postList.length, preValidRows: preValid.length, postValidRows: postValid.length, preExcludedRows: preList.length - preValid.length, postExcludedRows: postList.length - postValid.length},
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
    deltaPercentagePoints, deltaPoints, commonScale,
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

// Large Noor snapshots store a single lossless copy of the source rows. Derived
// statistics are recalculated from the exact scores at the moment of reopening.
// Legacy snapshots with a students array remain supported.
const NOOR_FIELDS=['studentId','identitySource','externalId','name','className','sourceRow','score','maxScore','sheetIndex'];
export function packNoorSnapshot(students, thresholds = null) {
  const out = {format:'noor.rows.v1',count:students.length,records:students.map(s=>NOOR_FIELDS.map(k=>s[k] ?? null))};
  if (thresholds && typeof thresholds === 'object') {
    const clean = {};
    for (const k of ['maxScore','passThreshold','passThresholdPct','supportCutoffPct','excellenceCutoffPct']) {
      if (Number.isFinite(Number(thresholds[k]))) clean[k] = Number(thresholds[k]);
    }
    if (Object.keys(clean).length) out.thresholds = clean;
  }
  return out;
}
export function readNoorSnapshot(data) {
  if (data?.format !== 'noor.rows.v1') return data;
  if (!Array.isArray(data.records) || data.count !== data.records.length ||
      data.records.some(r=>!Array.isArray(r) || r.length!==NOOR_FIELDS.length || !r[0] || !r[3])) return null;
  return {
    students:data.records.map(r=>Object.fromEntries(NOOR_FIELDS.flatMap((k,i)=>k==='sheetIndex' && r[i]===null ? [] : [[k,r[i]]]))),
    ...(data.thresholds && typeof data.thresholds === 'object' ? {thresholds: data.thresholds} : {}),
  };
}

const NOOR_HEADERS = {
  nameCol: /^(?:اسم\s*الطالب(?:ة)?(?: الكامل| بالكامل| الثلاثي)?|اسم\s*المتعلم(?:ة)?|الاسم|اسم|الطالب|الطالبة|name|student(?:\s*name)?)$/i,
  scoreCol: /^(?:(?:ال)?درجة|المجموع\s*الكلي|الدرجة\s*الكلية|(?:[إا]جمالي|مجموع)\s*النقاط|total\s*points|score|points|الدرجة\s*النهائية)(?:\s*(?:من|\/|\()\s*[٠-٩0-9.٫]+\)?)?$/i,
  idCol: /^(?:رقم\s*الهوية|الهوية|السجل\s*المدني|رقم\s*الطالب(?:ة)?|معرّ?ف\s*الطالب(?:ة)?|student\s*id|id)$/i,
  classCol: /^(?:الفصل|الشعبة|الصف|الصف والشعبة|class|section)$/i,
  statusCol: /^(?:الحالة|حالة\s*الطالب(?:ة)?|حالة\s*الاختبار|حالة\s*الرصد|الغياب|الحضور|status|attendance)$/i,
};
const noorCell = value => String(value ?? '').trim();
const NOOR_SUMMARY = /^(?:المجموع|الإجمالي|الاجمالي|المتوسط|المعدل|ملاحظات|total|average|sum)$/i;
export function noorMaxScore(value) {
  const parsed = parseRawScoreValue(value);
  return parsed.kind === 'score' && parsed.numeric > 0 ? parsed.numeric : null;
}
export function noorHeaderMaxScore(header) {
  const s = normalizeArabicDigits(String(header ?? '').trim()).replace(/[٫,]/g, '.');
  const m = /(?:من|\/|\(|out\s*of)\s*([0-9]+(?:\.[0-9]+)?)\s*\)?$/i.exec(s);
  if (!m) return null;
  const v = Number(m[1]);
  return Number.isFinite(v) && v > 0 ? v : null;
}

// Pasted tables, CSV and workbooks must use exactly the same column contract.
// Column indexes sent by the UI are zero-based. Ambiguity is never resolved by position.
export function noorColumns(rows, selection = {}) {
  const head = rows.slice(0,15).findIndex(row => row?.some(v => NOOR_HEADERS.nameCol.test(noorCell(v))) ||
    row?.some(v => NOOR_HEADERS.scoreCol.test(noorCell(v))));
  const width = rows.reduce((w,r)=>Math.max(w,r?.length || 0),0);
  const headers = Array.from({length:width},(_,i)=> head < 0 ? '' : noorCell(rows[head][i]));
  const m = {headerRow:head,headers};
  for (const [key, re] of Object.entries(NOOR_HEADERS)) {
    const found = headers.flatMap((v,i)=>re.test(v) ? [i] : []);
    m[key] = found.length === 1 ? found[0] : -1;
    if (key === 'scoreCol') m.scoreCols=found;
  }
  if (head < 0 && width === 2) {m.nameCol=0; m.scoreCol=1;}
  if (head < 0 && width === 3 && rows.every(r => !r?.some(noorCell) || /^\d+$/.test(normalizeArabicDigits(noorCell(r[0]))))) {
    m.nameCol=1; m.scoreCol=2;
  }
  for (const key of Object.keys(NOOR_HEADERS)) {
    if (!Object.hasOwn(selection || {},key)) continue;
    const val = selection[key];
    m[key] = Number.isInteger(val) && val >= 0 && val < width ? val : -1;
  }
  if (!Object.hasOwn(selection || {}, 'statusCol') && m.statusCol >= 0 && [m.nameCol, m.scoreCol, m.idCol, m.classCol].includes(m.statusCol)) {
    m.statusCol = -1;
  }
  const assigned = ['nameCol','scoreCol','idCol','classCol','statusCol'].map(k=>m[k]).filter(i=>i>=0);
  const dataRows = rows.slice(head >= 0 ? head + 1 : 0).filter(r => r?.some(noorCell) && !NOOR_SUMMARY.test(noorCell(r[m.nameCol >= 0 ? m.nameCol : 0])));
  m.sampleValues = headers.map((_, i) => dataRows.map(r => noorCell(r[i]).slice(0, 24)).filter(Boolean).slice(0, 2));
  m.inferredMaxScore = m.scoreCol >= 0 ? noorHeaderMaxScore(headers[m.scoreCol]) : null;
  m.confident = m.nameCol >= 0 && m.scoreCol >= 0 && new Set(assigned).size === assigned.length;
  return m;
}

export function noorRows(rows, mapping, maxScore, sheetName='') {
  const records=[], skipped=[];
  if (!mapping.confident) return {records,skipped};
  for (let i=0; i<rows.length; i++) {
    const row=rows[i] || [];
    if (!row.some(noorCell)) continue;
    const name=noorCell(row[mapping.nameCol]);
    if (i <= mapping.headerRow || NOOR_SUMMARY.test(name) ||
        (NOOR_HEADERS.nameCol.test(name) && NOOR_HEADERS.scoreCol.test(noorCell(row[mapping.scoreCol])))) {
      skipped.push({row:i+1,reason:i <= mapping.headerRow ? 'header' : 'summary_row'});
      continue;
    }
    if (!name) {skipped.push({row:i+1,reason:'missing_name'});continue;}
    const externalId=normalizeArabicDigits(noorCell(row[mapping.idCol]));
    const raw=row[mapping.scoreCol];
    const rawVal=typeof raw==='number'?raw:noorCell(raw);
    const statusCell=mapping.statusCol >= 0 ? noorCell(row[mapping.statusCol]) : '';
    const effectiveScore=(rawVal === '' && statusCell && parseRawScoreValue(statusCell).kind === 'status') ? statusCell : rawVal;
    records.push({
      studentId:externalId?'ext:'+externalId:'name:'+normalizeArabicName(name),identitySource:externalId?'explicit':sheetName?'name':'row',
      externalId:externalId || null, name, className:mapping.classCol >= 0 ? noorCell(row[mapping.classCol]) : sheetName,
      sourceRow:i+1,score:effectiveScore,maxScore,
    });
  }
  return {records,skipped};
}

export function noorReviewIssues(analysis, skipped = []) {
  return [
    ...skipped.filter(s=>!['header','summary_row'].includes(s.reason)),
    ...analysis.rows.filter(r=>r.duplicate || (r.needsReview && r.status!=='missing'))
      .map(r=>({row:r.sourceRow,sheetIndex:r.sheetIndex,reason:r.reviewReason,labelAr:r.duplicate?'تشابه الاسم أو تكرار المعرّف. أضف معرّفًا فريدًا لكل طالب.':r.labelAr})),
  ];
}

function parseNoorOptNum(v) {
  if (v === undefined || v === null || v === '' || typeof v === 'boolean') return NaN;
  return Number(normalizeArabicDigits(String(v).trim()).replace(',', '.'));
}

export function resolveNoorThresholds(maxScore, options = {}) {
  const effectiveMax = noorMaxScore(maxScore);
  const rawSupport = parseNoorOptNum(options.supportCutoffPct);
  const rawExcel = parseNoorOptNum(options.excellenceCutoffPct);
  const supportCutoffPct = Number.isFinite(rawSupport) && rawSupport > 0 && rawSupport <= 100 ? rawSupport : 60;
  const excellenceCutoffPct = Number.isFinite(rawExcel) && rawExcel >= supportCutoffPct && rawExcel <= 100 ? rawExcel : 85;
  const rawPass = parseNoorOptNum(options.passThreshold);
  const rawPassPct = parseNoorOptNum(options.passThresholdPct);
  const passByScore = Number.isFinite(rawPass) && rawPass >= 0 && effectiveMax && rawPass <= effectiveMax;
  const passByPct = !passByScore && Number.isFinite(rawPassPct) && rawPassPct >= 0 && rawPassPct <= 100;
  const exactPassPct = passByScore ? null : (passByPct ? rawPassPct : 50);
  const passThreshold = effectiveMax
    ? (passByScore ? rawPass : (effectiveMax * exactPassPct) / 100)
    : null;
  const passThresholdPct = effectiveMax && passThreshold !== null
    ? (exactPassPct !== null ? exactPassPct : round2((passThreshold / effectiveMax) * 100))
    : null;
  return {effectiveMax, passThreshold, passThresholdPct, exactPassPct, supportCutoffPct, excellenceCutoffPct};
}

// A quoted delimiter remains part of the cell. Multi-line quotes and malformed
// fields are flagged instead of shifting the next student's score into this row.
function noorTextRow(text, sep) {
  if (!text.trim()) return [];
  if (!sep) {
    const cells = text.trim().split(/\s{2,}/);
    if (cells.length>1) return cells;
    const match=/^(.+?)\s+([^\s]+)$/.exec(text.trim());
    return match ? match.slice(1) : null;
  }
  const values=[];
  let cell='', quoted=false, closed=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if (quoted) {
      if (c!=='"') cell+=c;
      else if(text[i+1]==='"') {cell+='"';i++;}
      else {quoted=false;closed=true;}
    } else if(c===sep) {values.push(cell.trim());cell='';closed=false;}
    else if(c==='"' && !cell.trim() && !closed) quoted=true;
    else if(c==='"' || (closed && c.trim())) return null;
    else cell+=c;
  }
  if (quoted) return null;
  values.push(cell.trim());
  return values;
}

export function parseNoorTable(rawText, options = {}) {
  const lines = String(rawText ?? '').replace(/^\uFEFF/,'').split(/\r\n?|\n/);
  const nonEmpty = lines.map(l => l.trim()).filter(Boolean);
  const sep = ['\t',';','|',',','،'].find(d => {
    if (d !== ',' && d !== '،') return nonEmpty.some(l => l.includes(d));
    if (!nonEmpty.some(l => l.includes(d))) return false;
    const decRe = d === ',' ? /(?:^|\s)[+-]?[0-9٠-٩۰-۹]+,[0-9٠-٩۰-۹]+(?=\s|$)/g : /(?:^|\s)[+-]?[0-9٠-٩۰-۹]+،[0-9٠-٩۰-۹]+(?=\s|$)/g;
    if (nonEmpty.some(l => l.replace(decRe, ' ').includes(d))) return true;
    return nonEmpty.every(l => !/\s/.test(l) && l.includes(d));
  });
  const bad=[];
  const grid=lines.map((l,i)=>{
    const row=noorTextRow(l,sep);
    if (!row || row.length===1) {bad.push({row:i+1,reason:'unparseable'});return [];}
    return row;
  });
  const mapping=noorColumns(grid,options.mappingBySheet?.[0] || options.mapping);
  const explicitMax = noorMaxScore(options.maxScore);
  const inferredMaxScore = explicitMax === null ? (mapping.inferredMaxScore ?? null) : null;
  const {effectiveMax, passThreshold, passThresholdPct, exactPassPct, supportCutoffPct, excellenceCutoffPct} = resolveNoorThresholds(explicitMax ?? inferredMaxScore, options);
  const {records:students,skipped}=noorRows(grid,mapping,effectiveMax);
  const skippedRows=[...bad,...skipped];
  const sheets=[{index:0,name:'الجدول',state:'visible',selected:true,mapping}];
  const highestObserved = students.reduce((highest,r)=>{
    const v=parseRawScoreValue(r.score).numeric;
    return v===null || v<0 ? highest : Math.max(highest ?? 0,v);
  },null);
  const requiresMaxScoreConfirmation = effectiveMax === null;
  const analysis = analyzeCohortScores(
    students,
    {
      maxScore: effectiveMax,
      passThreshold,
      passThresholdPct: exactPassPct,
      masteryThreshold: effectiveMax ? effectiveMax * excellenceCutoffPct / 100 : null,
      masteryThresholdPct: effectiveMax ? excellenceCutoffPct : null,
      policyVersion: 'noor-import-v1.0',
    }
  );

  const supportGroup = [];
  const averageGroup = [];
  const excellenceGroup = [];
  if (effectiveMax) {
    for (const item of analysis.gradedItems) {
      const sVal = item.rawScoreExact ?? item.score;
      if ((compareDecimalRatioPct(sVal, effectiveMax, supportCutoffPct) ?? 0) < 0) supportGroup.push(item);
      else if ((compareDecimalRatioPct(sVal, effectiveMax, excellenceCutoffPct) ?? -1) >= 0) excellenceGroup.push(item);
      else averageGroup.push(item);
    }
  }

  return {
    sourceType: 'noor_import',
    officialApiDisclaimerAr: 'هذا تحليل محلي لكشف مستورد من المستخدم؛ ليس اتصالًا مباشرًا بنظام نور ولا يُخلط ببطاقة نافس.',
    requiresMaxScoreConfirmation,
    inferredMaxScore,
    highestObserved,
    confirmedMaxScore: effectiveMax,
    extractedCount: students.length,
    sheets, mappingRequired: !mapping.confident, reviewIssues: noorReviewIssues(analysis,skippedRows),
    students,
    rows: analysis.rows,
    combined: analysis,
    maxScore: effectiveMax,
    thresholds: {passThreshold, passThresholdPct, supportCutoffPct, excellenceCutoffPct},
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
    if (id) rosterIndex.set(id, rosterIndex.has(id) ? null : s);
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
    if (row.studentId) {
      target = rosterIndex.get(String(row.studentId));
    } else if (row.name) {
      const candidates = rosterByNormName.get(normalizeArabicName(row.name)) || [];
      if (candidates.length === 1) {
        const candidate = candidates[0];
        const sid = String(candidate.studentId || candidate.id || '');
        if (!(sid && rosterIndex.get(sid) === null) &&
            !(candidate.email && row.email && candidate.email.toLowerCase() !== row.email.toLowerCase())) target = candidate;
      }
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
