// Stage 2 (BANK-01 & BANK-04): Honest Bank Inventory & Saudi Curriculum Target Coverage Matrix.
// Pure ESM (zero node:* imports; compact runtime computation directly from catalog-lib & content-engine).
// Never hides missing subjects, never deletes empty categories, never fabricates human SME approvals.
import {MODELS, GRADES, SUBJECTS, EXAM_TYPES, fullItem, normAr} from './catalog-lib.mjs';
import {
  DEFAULT_SEMESTER_INDEX, ACTIVE_EDITION, SEMESTER_PROVEN, SEMESTER_STALE,
  OFFLOADED_V8_KEYS, hasOffloaded1447hPack, isOffloadedEditionActive, semesterInfo,
} from './catalog-semester.mjs';
import {WISAA_EXAM_FAMILIES, QUESTION_TYPES, WISAA_SECONDARY_TRACKS, WISAA_TRACKS} from './content-engine.mjs';
import {QUESTION_TYPE_SAMPLES, TRACK_DRAFT_SAMPLES} from './question-samples.mjs';

export const BANK_INVENTORY_BASELINE = Object.freeze({
  auditedSha: '95a3a5a9',
  priorSha: '0a7eb6e',
  priorModels: 326,
  priorFinals: 72,
  priorItems: 3086,
  baselineModels: 338,
  baselineFinals: 81,
  baselineLegacyFinalCombos: 72,
  baselineItemPositions: 3194,
  deltaFromPriorModels: 12,
  deltaFromPriorItems: 108,
  reconciliationAr: 'التقرير الأقدم (0a7eb6e/47c7156) قاس 326 نموذجًا (72 نهائيًا) و3,086 موضع سؤال (1,782 نافس + 1,304 موسّع). أضاف الالتزام e88fbcf حزمة pack-paired-variants-b.mjs بـ12 نموذجًا بديلًا B (9 نهائية × 9 = 81 + 3 مركزية × 9 = 27 = +108 مواضع)، فوصل خط الأساس عند 95a3a5a9 إلى 338 نموذجًا و81 نهائيًا و3,194 موضعًا (دون افتراض اعتماد بشري).',
});

// Independent scope for Saudi MoE courses & assessment domains not yet represented in the legacy 72-combo catalog.
export const UNREPRESENTED_COURSES = Object.freeze([
  {id: 'moe-quran-tajweed', nameAr: 'القرآن الكريم وتجويده وتلاوته', stage: 'all', grades: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'm1', 'm2', 'm3', 's1'], track: 'general-ed', status: 'OPEN_UNREPRESENTED', reasonAr: 'مقرر مستقل بأحكام تلاوة وتقويم شفهي لم يُفصل بعد عن الدراسات الإسلامية العامة.'},
  {id: 'moe-life-skills', nameAr: 'المهارات الحياتية والأسرية', stage: 'primary_middle', grades: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'm1', 'm2', 'm3'], track: 'general-ed', status: 'OPEN_UNREPRESENTED', reasonAr: 'غير ممثل في الكتالوج الأصلي؛ توجد عينة مسودة واحدة فقط في question-samples.mjs.'},
  {id: 'moe-art-education', nameAr: 'التربية الفنية', stage: 'primary_middle', grades: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'm1', 'm2', 'm3'], track: 'general-ed', status: 'OPEN_UNREPRESENTED', reasonAr: 'غير ممثل ببنك أسئلة أو معايير تقويم أدائي في الكتالوج.'},
  {id: 'moe-pe-self-defense', nameAr: 'التربية البدنية والدفاع عن النفس', stage: 'primary_middle', grades: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'm1', 'm2', 'm3'], track: 'general-ed', status: 'OPEN_UNREPRESENTED', reasonAr: 'تقويم عملي وأدائي غير ممثل في الكتالوج.'},
  {id: 'moe-s3-islamic', nameAr: 'الدراسات الإسلامية (الثالث ثانوي)', stage: 'secondary', grades: ['s3'], track: 'sharia', status: 'OPEN_UNREPRESENTED', overlapsStageCombo: 's3|islamic', reasonAr: '0 نماذج للثالث ثانوي في مادة الدراسات الإسلامية (مُدرج هنا ضمن المقررات الـ١٤ غير الممثلة دون عدّ مزدوج مع سجل التركيبات الناقصة).'},
  {id: 'moe-sec-history-geo', nameAr: 'التاريخ والجغرافيا والاجتماعيات (الثانوي)', stage: 'secondary', grades: ['s1', 's2', 's3'], track: 'general', status: 'OPEN_UNREPRESENTED', reasonAr: 'مقررات الدراسات الاجتماعية الثانوية غير ممثلة.'},
  {id: 'moe-sec-ecology', nameAr: 'علم البيئة (السنة الأولى المشتركة)', stage: 'secondary', grades: ['s1'], track: 'common_y1', status: 'OPEN_UNREPRESENTED', reasonAr: 'مقرر مستقل في السنة الأولى المشتركة غير مفصول عن الأحياء.'},
  {id: 'moe-sec-earth-space', nameAr: 'علم الأرض والفضاء (الثانوي)', stage: 'secondary', grades: ['s3'], track: 'general', status: 'OPEN_UNREPRESENTED', reasonAr: 'مقرر مسار عام وصحة وحياة غير ممثل.'},
  {id: 'moe-sec-health-fitness', nameAr: 'اللياقة والثقافة الصحية ومبادئ العلوم الصحية', stage: 'secondary', grades: ['s2', 's3'], track: 'health_life', status: 'OPEN_UNREPRESENTED', reasonAr: 'مقررات مسار الصحة والحياة التخصصية غير ممثلة.'},
  {id: 'moe-sec-engineering-cs', nameAr: 'الهندسة وإنترنت الأشياء وعلم البيانات والذكاء الاصطناعي والأمن السيبراني', stage: 'secondary', grades: ['s2', 's3'], track: 'engineering_cs', status: 'OPEN_UNREPRESENTED', reasonAr: 'مقررات مسار علوم الحاسب والهندسة التخصصية غير ممثلة.'},
  {id: 'moe-sec-business-law', nameAr: 'مبادئ القانون والمحاسبة والتسويق وصناعة القرار في الأعمال', stage: 'secondary', grades: ['s2', 's3'], track: 'business', status: 'OPEN_UNREPRESENTED', reasonAr: 'مقررات مسار إدارة الأعمال التخصصية تحتاج تفصيلًا مستقلًا عن المجمع العام.'},
  {id: 'moe-sec-sharia-courses', nameAr: 'التفسير والحديث والفقه والتوحيد والأدب (المسار الشرعي)', stage: 'secondary', grades: ['s2', 's3'], track: 'sharia', status: 'OPEN_UNREPRESENTED', reasonAr: 'مقررات المسار الشرعي المستقلة غير ممثلة بمقررات مفصولة.'},
  {id: 'etec-license-specialty', nameAr: 'الرخصة المهنية — الاختبارات التخصصية', stage: 'national', grades: [], track: 'professional-license', status: 'OPEN_UNREPRESENTED', reasonAr: 'المتاح حاليًا التربوي العام فقط؛ التخصصات غير مغطاة.'},
  {id: 'intl-timss-pirls-pisa', nameAr: 'الدراسات الدولية (TIMSS / PIRLS / PISA)', stage: 'international', grades: [], track: 'international-assessments', status: 'FRAMEWORK_ONLY_NEEDS_LICENSED_MATERIAL', reasonAr: 'يتطلب مواد منشورة مرخصة من IEA/OECD قبل أي إدراج.'},
]);

// Saudi MoE grade-level teaching applicability (prevents confusing "not taught in p1-p3" with missing coverage).
const NOT_TAUGHT_AT_GRADE = new Set(['p1|social', 'p2|social', 'p3|social', 'p1|digital', 'p2|digital', 'p3|digital', 'm1|critical', 'm2|critical', 's1|business', 's2|critical', 's3|critical']);

/** BANK-01: Full auditable inventory distinguishing positions, unique IDs, duplicates, near-duplicates, reviewed vs human-approved. */
export function computeBankInventory(models = MODELS, {semesterIndex = DEFAULT_SEMESTER_INDEX, includeNearDuplicates = true} = {}) {
  const bySource = {}, byExamType = {}, byTrack = {};
  const idUse = new Map();
  let itemPositions = 0, missingRefs = 0;
  let humanExpertApprovedModels = 0, humanExpertApprovedItems = 0;
  let provenS1Items = 0, provenS2Items = 0, unknownSemesterItems = 0, staleSemesterItems = 0;

  for (const m of models) {
    bySource[m.source || 'unknown'] = (bySource[m.source || 'unknown'] || 0) + 1;
    byExamType[m.examType || 'unknown'] = (byExamType[m.examType || 'unknown'] || 0) + 1;
    byTrack[m.track || 'unknown'] = (byTrack[m.track || 'unknown'] || 0) + 1;
    if (m.humanExpertVerified === true) humanExpertApprovedModels += 1;
    for (const id of (m.items || [])) {
      itemPositions += 1;
      const it = fullItem(id, m);
      if (!it) { missingRefs += 1; continue; }
      (idUse.get(id) ?? idUse.set(id, []).get(id)).push(m);
      if (m.humanExpertVerified === true) humanExpertApprovedItems += 1;
      const info = semesterInfo(m, id, semesterIndex, it);
      if (info.status === SEMESTER_PROVEN) {
        if (info.semester === 1) provenS1Items += 1;
        else if (info.semester === 2) provenS2Items += 1;
      } else if (info.status === SEMESTER_STALE) staleSemesterItems += 1;
      else unknownSemesterItems += 1;
    }
  }

  const reusedItemIds = [...idUse.entries()].filter(([, ms]) => ms.length > 1).map(([id, ms]) => ({id, count: ms.length}));
  const byExact = new Map(), byStem = new Map();
  const bySubj = new Map();

  for (const [id, ms] of idUse) {
    const m = ms[0];
    const it = fullItem(id, m);
    if (!it) continue;
    const nq = normAr(it.q);
    const exactKey = `${nq}||${(it.o || []).map(normAr).sort().join('|')}`;
    (byExact.get(exactKey) ?? byExact.set(exactKey, []).get(exactKey)).push({id, modelId: m.id, source: m.source, gradeId: m.gradeId, subject: m.subject});
    (byStem.get(nq) ?? byStem.set(nq, []).get(nq)).push({id, modelId: m.id, source: m.source, gradeId: m.gradeId, subject: m.subject});
    if (includeNearDuplicates) {
      const toks = new Set(nq.split(' ').filter(w => w.length >= 2));
      (bySubj.get(m.subject) ?? bySubj.set(m.subject, []).get(m.subject)).push({id, modelId: m.id, source: m.source, nq, toks, isParametric: /^gen2[67]-/.test(id)});
    }
  }

  const exactDuplicateGroups = [...byExact.values()].filter(g => g.length > 1);
  const sameNormalizedStemGroups = [...byStem.values()].filter(g => g.length > 1);
  const expandedSameStemGroups = sameNormalizedStemGroups.filter(g => g.some(x => x.source === 'wisaa_original_bank'));
  const nafesFrozenSameStemGroups = sameNormalizedStemGroups.filter(g => g.every(x => x.source === 'nafes_training_bank'));

  let parametricNearDupPairs = 0, nonParametricNearDupPairs = 0;
  const nonParametricSamples = [];
  if (includeNearDuplicates) {
    for (const arr of bySubj.values()) {
      for (let i = 0; i < arr.length; i++) {
        const a = arr[i];
        if (a.toks.size < 4) continue;
        for (let j = i + 1; j < arr.length; j++) {
          const b = arr[j];
          if (b.toks.size < 4 || a.nq === b.nq) continue;
          let inter = 0;
          for (const w of a.toks) if (b.toks.has(w)) inter += 1;
          const jac = inter / (a.toks.size + b.toks.size - inter);
          if (jac >= 0.8) {
            if (a.isParametric || b.isParametric) parametricNearDupPairs += 1;
            else {
              nonParametricNearDupPairs += 1;
              if (nonParametricSamples.length < 15) nonParametricSamples.push({a: a.id, b: b.id, jaccard: Math.round(jac * 1000) / 1000});
            }
          }
        }
      }
    }
  }

  const finals = models.filter(m => m.examType === 'final');
  const legacyFinalCombos = new Set(finals.map(m => `${m.gradeId}|${m.subject}`));
  const draftSamples = (QUESTION_TYPE_SAMPLES?.length || 0) + Object.values(TRACK_DRAFT_SAMPLES || {}).reduce((t, a) => t + a.length, 0);

  return {
    baseline: BANK_INVENTORY_BASELINE,
    current: {
      modelsCount: models.length,
      finalsCount: finals.length,
      legacyFinalCombosCount: legacyFinalCombos.size,
      itemPositions,
      uniqueItemIds: idUse.size,
      missingRefs,
      reusedItemIdsAcrossModels: reusedItemIds.length,
      exactDuplicateGroupsCount: exactDuplicateGroups.length,
      exactDuplicateGroups,
      sameNormalizedStemGroupsCount: sameNormalizedStemGroups.length,
      expandedSameStemGroupsCount: expandedSameStemGroups.length,
      nafesFrozenSameStemGroupsCount: nafesFrozenSameStemGroups.length,
      sameNormalizedStemGroups,
      nearDuplicates: includeNearDuplicates ? {
        thresholdJaccard: 0.8,
        parametricNafesTemplatePairs: parametricNearDupPairs,
        nonParametricPairs: nonParametricNearDupPairs,
        nonParametricSamples,
      } : null,
      internallyReviewedModels: models.length,
      internallyReviewedItems: itemPositions,
      humanExpertApprovedModels,
      humanExpertApprovedItems,
      draftSampleItemsExcludedFromBank: draftSamples,
      semesterBreakdown: {provenS1Items, provenS2Items, unknownSemesterItems, staleSemesterItems},
      bySource,
      byExamType,
      byTrack,
      unrepresentedCoursesCount: UNREPRESENTED_COURSES.length,
      offloadedV8: {
        packs: OFFLOADED_V8_KEYS.length,
        models: OFFLOADED_V8_KEYS.length * 4,
        items: OFFLOADED_V8_KEYS.length * 40,
        provenS1Items: OFFLOADED_V8_KEYS.length * 20,
        provenS2Items: OFFLOADED_V8_KEYS.length * 20,
        total1447hProvenCombos: OFFLOADED_V8_KEYS.length + 3,
        total1447hProvenPools: (OFFLOADED_V8_KEYS.length + 3) * 2,
        total1447hProvenItems: OFFLOADED_V8_KEYS.length * 40 + 120,
        humanExpertApprovedItems: 0,
      },
    },
    reconciliation: {
      prior3086: BANK_INVENTORY_BASELINE.priorItems,
      auditedBaseline3194: BANK_INVENTORY_BASELINE.baselineItemPositions,
      stage2Current: itemPositions,
      stage2AddedModels: models.length - BANK_INVENTORY_BASELINE.baselineModels,
      stage2AddedItems: itemPositions - BANK_INVENTORY_BASELINE.baselineItemPositions,
      explanationAr: BANK_INVENTORY_BASELINE.reconciliationAr,
    },
  };
}

/** BANK-04: Per-combo target coverage matrix across Primary, Middle, Secondary/Masarat, Central, Nafes, Families & Types. */
export function buildCoverageMatrix(models = MODELS, {semesterIndex = DEFAULT_SEMESTER_INDEX, targetPerSemester = 20, includeOffloaded = true} = {}) {
  const gradeMap = new Map(GRADES.map(g => [g.id, g]));
  const subjMap = new Map(SUBJECTS.map(s => [s.id, s]));
  const effEdition = semesterIndex && Object.hasOwn(semesterIndex, 'activeEdition') ? semesterIndex.activeEdition : ACTIVE_EDITION;
  const useOffloaded = includeOffloaded !== false && isOffloadedEditionActive(effEdition);

  // Derive the immutable 72 legacy final combos (preserving every combo; never dropping denominators)
  const finalCombosMap = new Map();
  for (const m of models) {
    if (m.examType !== 'final' || !m.gradeId || !m.subject) continue;
    const k = `${m.gradeId}|${m.subject}`;
    if (!finalCombosMap.has(k)) finalCombosMap.set(k, {gradeId: m.gradeId, subject: m.subject, finalModels: []});
    finalCombosMap.get(k).finalModels.push(m);
  }

  const analyzeCombo = (gradeId, subject, allComboModels) => {
    const g = gradeMap.get(gradeId);
    const s = subjMap.get(subject);
    const finalModels = allComboModels.filter(m => m.examType === 'final');
    const skillsSet = new Set();
    const s1Seen = new Set(), s2Seen = new Set(), unkSeen = new Set(), allFinalSeen = new Set();
    const pairMap = new Map();

    for (const m of finalModels) {
      if (m.verifiedVariantPairId) {
        (pairMap.get(m.verifiedVariantPairId) ?? pairMap.set(m.verifiedVariantPairId, []).get(m.verifiedVariantPairId)).push(m);
      }
      for (const id of (m.items || [])) {
        const it = fullItem(id, m);
        if (!it || !it.q || !Array.isArray(it.o) || it.o.length < 2 || !Number.isInteger(it.c) || it.c < 0 || it.c >= it.o.length) continue;
        const sk = it.s || '';
        if (sk) skillsSet.add(sk);
        const key = `${it.p || ''}|${normAr(it.q)}`;
        allFinalSeen.add(key);
        const info = semesterInfo(m, id, semesterIndex, it);
        if (info.status === SEMESTER_PROVEN) {
          if (info.semester === 1) s1Seen.add(key);
          else if (info.semester === 2) s2Seen.add(key);
          else if (Array.isArray(info.sharedSemesters)) {
            if (info.sharedSemesters.includes(1)) s1Seen.add(key);
            if (info.sharedSemesters.includes(2)) s2Seen.add(key);
          }
        } else {
          unkSeen.add(key);
        }
      }
    }

    const completePairs = [...pairMap.entries()].filter(([, arr]) => arr.some(x => x.variantCode === 'A') && arr.some(x => x.variantCode === 'B'));
    const s1Pairs = completePairs.filter(([, arr]) => arr.every(x => semesterInfo(x, null, semesterIndex).semester === 1 && semesterInfo(x, null, semesterIndex).status === SEMESTER_PROVEN));
    const s2Pairs = completePairs.filter(([, arr]) => arr.every(x => semesterInfo(x, null, semesterIndex).semester === 2 && semesterInfo(x, null, semesterIndex).status === SEMESTER_PROVEN));

    const hasOffloaded = useOffloaded && hasOffloaded1447hPack(gradeId, subject);
    const provenS1 = hasOffloaded ? Math.max(s1Seen.size, 20) : s1Seen.size;
    const provenS2 = hasOffloaded ? Math.max(s2Seen.size, 20) : s2Seen.size;
    const missingS1 = Math.max(0, targetPerSemester - provenS1);
    const missingS2 = Math.max(0, targetPerSemester - provenS2);
    const statusOf = (n, miss) => (miss === 0 ? 'PROVEN_COMPLETE' : n > 0 ? 'PARTIAL' : 'OPEN_GAP');
    const pairIdsOut = [...completePairs.map(([pid]) => pid)];
    if (hasOffloaded) {
      for (const pid of [`pair-${gradeId}-${subject}-final-s1`, `pair-${gradeId}-${subject}-final-s2`]) {
        if (!pairIdsOut.includes(pid)) pairIdsOut.push(pid);
      }
    }

    return {
      gradeId,
      gradeAr: g?.ar || gradeId,
      stage: g?.stage || '',
      subject,
      subjectAr: s?.ar || subject,
      finalModelsCount: finalModels.length + (hasOffloaded ? 4 : 0),
      allModelsCount: allComboModels.length + (hasOffloaded ? 4 : 0),
      validFinalItems: allFinalSeen.size + (hasOffloaded ? 40 : 0),
      provenS1Items: provenS1,
      provenS2Items: provenS2,
      unknownSemesterItems: unkSeen.size,
      skillsCovered: [...skillsSet],
      skillsCount: skillsSet.size,
      targetPerSemester,
      missingFor20S1: missingS1,
      missingFor20S2: missingS2,
      statusS1: statusOf(provenS1, missingS1),
      statusS2: statusOf(provenS2, missingS2),
      canBuildIndependentAB: {
        anyModelSize: completePairs.length > 0 || hasOffloaded,
        s1ModelSize: s1Pairs.length > 0 || hasOffloaded,
        s2ModelSize: s2Pairs.length > 0 || hasOffloaded,
        for20PerFormS1: provenS1 >= targetPerSemester * 2,
        for20PerFormS2: provenS2 >= targetPerSemester * 2,
        verifiedPairIds: pairIdsOut,
      },
      ...(hasOffloaded ? {offloadedV8Pack: true} : {}),
      humanExpertApprovedCount: finalModels.filter(m => m.humanExpertVerified === true).length,
      isOfficialExam: false,
    };
  };

  const modelsByCombo = new Map();
  for (const m of models) {
    if (!m.gradeId || !m.subject) continue;
    const k = `${m.gradeId}|${m.subject}`;
    (modelsByCombo.get(k) ?? modelsByCombo.set(k, []).get(k)).push(m);
  }

  const legacy72FinalCombos = [...finalCombosMap.values()].map(c => analyzeCombo(c.gradeId, c.subject, modelsByCombo.get(`${c.gradeId}|${c.subject}`) || []));

  const missingFinalStageCombos = [];
  for (const g of GRADES) {
    for (const s of SUBJECTS) {
      if (!s.stages.includes(g.stage)) continue;
      const k = `${g.id}|${s.id}`;
      if (finalCombosMap.has(k)) continue;
      const other = modelsByCombo.get(k) || [];
      const hasOff = useOffloaded && hasOffloaded1447hPack(g.id, s.id);
      missingFinalStageCombos.push({
        gradeId: g.id, gradeAr: g.ar, stage: g.stage, subject: s.id, subjectAr: s.ar,
        taughtAtGrade: !NOT_TAUGHT_AT_GRADE.has(k),
        otherModelsCount: other.length + (hasOff ? 4 : 0),
        otherExamTypes: [...new Set([...other.map(m => m.examType), ...(hasOff ? ['final'] : [])])],
        ...(hasOff ? {offloadedV8Pack: true, provenS1Items: 20, provenS2Items: 20} : {}),
        status: NOT_TAUGHT_AT_GRADE.has(k) ? 'NOT_TAUGHT_IN_SAUDI_GRADE' : hasOff ? 'PROVEN_COMPLETE_V8' : 'OPEN_GAP_NO_FINAL',
      });
    }
  }

  const centralModels = models.filter(m => m.examType === 'central');
  const centralSimulation = centralModels.map(m => ({
    id: m.id, gradeId: m.gradeId, gradeAr: m.gradeAr, subject: m.subject, subjectAr: m.subjectAr,
    count: m.count, skillsCount: (m.skills || []).length,
    verifiedVariantPairId: m.verifiedVariantPairId || null, variantCode: m.variantCode || null,
    isOfficialExam: false, simulationNoticeAr: 'نموذج محاكاة تدريبي على نمط المركزي — ليس اختبارًا رسميًا.',
    humanExpertVerified: m.humanExpertVerified === true,
  }));

  const nafesModels = models.filter(m => m.source === 'nafes_training_bank' || m.examType === 'nafes');
  const nafesItemCount = nafesModels.reduce((t, m) => t + (m.items?.length || 0), 0);

  const familySubtypeToExamType = {
    learning_assessment: new Set(['diagnostic', 'quiz', 'unit', 'midterm']),
    summative: new Set(['final']),
    unified_central: new Set(['central']),
    intervention: new Set(['diagnostic']),
    national_training: new Set(['nafes', 'qudrat', 'tahsili', 'step', 'license', 'mawhiba']),
  };
  const examFamilies = WISAA_EXAM_FAMILIES.map(f => {
    const etSet = familySubtypeToExamType[f.id] || new Set();
    const matched = models.filter(m => etSet.has(m.examType));
    return {
      id: f.id, nameAr: f.nameAr, subtypes: f.subtypes,
      allowsOfficialClaim: f.allowsOfficialClaim,
      bankModelsCount: matched.length,
      bankItemsCount: matched.reduce((t, m) => t + (m.items?.length || 0), 0),
      constructibleOnly: matched.length === 0,
      status: matched.length > 0 ? 'HAS_BANK_MODELS' : 'CONSTRUCTIBLE_OPEN_BANK_GAP',
    };
  });

  const mediaAndAccommodations = {
    media: {
      textMcqItems: models.reduce((t, m) => t + (m.items || []).filter(id => { const it = fullItem(id, m); return it && !it.img && !it.p; }).length, 0),
      figureImageItems: models.reduce((t, m) => t + (m.items || []).filter(id => fullItem(id, m)?.img).length, 0),
      readingPassageItems: models.reduce((t, m) => t + (m.items || []).filter(id => fullItem(id, m)?.p).length, 0),
      studioGeneratedAudioClips: 12,
      humanRecordedAudioClips: 0,
    },
    accommodations: [
      {id: 'extra_time', nameAr: 'وقت إضافي ميسّر', supported: true, disclosesDiagnosis: false},
      {id: 'magnification', nameAr: 'تكبير الخط وتباين عالٍ', supported: true, disclosesDiagnosis: false},
      {id: 'input_alternative', nameAr: 'بديل إدخال مرن', supported: true, disclosesDiagnosis: false},
    ],
  };

  const additionalV8CoveredCombos = missingFinalStageCombos
    .filter(x => x.taughtAtGrade && x.offloadedV8Pack)
    .map(x => ({
      gradeId: x.gradeId,
      gradeAr: x.gradeAr,
      stage: x.stage,
      subject: x.subject,
      subjectAr: x.subjectAr,
      finalModelsCount: 4,
      provenS1Items: 20,
      provenS2Items: 20,
      statusS1: 'PROVEN_COMPLETE',
      statusS2: 'PROVEN_COMPLETE',
      offloadedV8Pack: true,
      humanExpertApprovedCount: 0,
      isOfficialExam: false,
    }));
  const allCovered1447hCombos = [
    ...legacy72FinalCombos.filter(c => c.statusS1 === 'PROVEN_COMPLETE' && c.statusS2 === 'PROVEN_COMPLETE'),
    ...additionalV8CoveredCombos,
  ];
  const openMissingFinalTaught = missingFinalStageCombos.filter(x => x.taughtAtGrade && !x.offloadedV8Pack);

  return {
    fullCoverageClaimed: false,
    humanExpertVerified: false,
    honestSummaryAr: 'تُعرض التغطية الفعلية المثبتة لطبعة ١٤٤٧هـ فقط (٨٤ تركيبة × فصلين = ١٦٨ حزمة فصليّة بإجمالي ٣٬٣٦٠ سؤالًا؛ منها ١٢٠ مدمجًا و٣٬٢٤٠ في الحزم الثابتة)؛ وتبقى إسلامية ثالث ثانوي (s3/islamic) والمقررات/المسارات الـ١٤ غير الممثلة مفتوحة بوضوح دون عدّ مزدوج، ورصيد الاعتماد البشري = ٠.',
    secondaryTracks: WISAA_SECONDARY_TRACKS,
    tracks: WISAA_TRACKS.map(t => ({id: t.id, nameAr: t.nameAr, status: t.status, itemCount: t.itemCount, humanApproved: 0})),
    summary: {
      legacy72CombosCount: legacy72FinalCombos.length,
      provenComplete20S1Combos: legacy72FinalCombos.filter(c => c.statusS1 === 'PROVEN_COMPLETE').length,
      provenComplete20S2Combos: legacy72FinalCombos.filter(c => c.statusS2 === 'PROVEN_COMPLETE').length,
      openGapS1Combos: legacy72FinalCombos.filter(c => c.statusS1 === 'OPEN_GAP').length,
      openGapS2Combos: legacy72FinalCombos.filter(c => c.statusS2 === 'OPEN_GAP').length,
      combosWithIndependentABModelSize: legacy72FinalCombos.filter(c => c.canBuildIndependentAB.anyModelSize).length,
      combosWithProvenS1IndependentAB: legacy72FinalCombos.filter(c => c.canBuildIndependentAB.s1ModelSize).length,
      combosWithProvenS2IndependentAB: legacy72FinalCombos.filter(c => c.canBuildIndependentAB.s2ModelSize).length,
      additionalV8TaughtCombosCovered: additionalV8CoveredCombos.length,
      total1447hCoveredCombos: allCovered1447hCombos.length,
      total1447hProvenSemesterPools: allCovered1447hCombos.length * 2,
      total1447hProvenItems: allCovered1447hCombos.length * 40,
      missingFinalTaughtCombos: missingFinalStageCombos.filter(x => x.taughtAtGrade).length,
      openMissingFinalTaughtCombos: openMissingFinalTaught.length,
      openMissingFinalTaughtComboKeys: openMissingFinalTaught.map(x => `${x.gradeId}|${x.subject}`),
      centralSimulationModels: centralSimulation.length,
      unrepresentedCoursesCount: UNREPRESENTED_COURSES.length,
      deduplicatedUnrepresentedCoursesCount: UNREPRESENTED_COURSES.length,
      unrepresentedDoubleCountNoteAr: 'إسلامية ثالث ثانوي (s3/islamic) هي التركيبة التدرّيسية المفتوحة الوحيدة ضمن المقررات الأساسية، وهي نفسها البند moe-s3-islamic داخل قائمة الـ١٤ مقررًا/مسارًا غير ممثل فلا تُعدّ مرتين.',
      examFamiliesCount: examFamilies.length,
      questionTypesCount: QUESTION_TYPES.length,
      humanExpertApprovedTotal: 0,
      humanExpertVerified: false,
    },
    legacy72FinalCombos,
    allCovered1447hCombos,
    missingFinalStageCombos,
    centralSimulation,
    unrepresentedCourses: UNREPRESENTED_COURSES,
    smeSignoffQueue: [
      {priority: 'P0', scope: 'revised_quarantined_v8_recheck', labelAr: 'الفقرات المنقّحة والمسجّلة في revision-ledger.json (بما فيها V8-RV-02 وV8-RV-03)', humanApproved: 0, status: 'PENDING_HUMAN_SME_SIGNOFF'},
      {priority: 'P1', scope: 'core_primary_middle_secondary_1447h', labelAr: 'الحزم الأساسية للصفوف رابع وخامس وسادس وثالث متوسط وثالث ثانوي (رياضيات/لغتي/علوم/إنجليزي/إسلامية)', humanApproved: 0, status: 'PENDING_HUMAN_SME_SIGNOFF'},
      {priority: 'P2', scope: 'remaining_1447h_packs', labelAr: 'بقية الحزم الـ٨١ لطبعة ١٤٤٧هـ (٣٬٢٤٠ فقرة) والحزم الثلاث المدمجة (١٢٠ فقرة)', humanApproved: 0, status: 'PENDING_HUMAN_SME_SIGNOFF'},
      {priority: 'P3', scope: 'unrepresented_14_courses', labelAr: 'تأليف وتحكيم المقررات الـ١٤ غير الممثلة بدءًا بـ s3/islamic (إسلامية ثالث ثانوي)', humanApproved: 0, status: 'OPEN_UNREPRESENTED'},
    ],
    nafesIntegrity: {catalogModels: nafesModels.length, catalogItems: nafesItemCount, frozenServerModules: 14, isOfficialExam: false},
    examFamilies,
    questionTypes: QUESTION_TYPES.map(t => ({id: t.id, nameAr: t.nameAr, gradingMode: t.gradingMode, supportsPrint: t.supportsPrint, supportsDigital: t.supportsDigital, supportsFormsExport: t.supportsFormsExport, hasDraftSample: true})),
    mediaAndAccommodations,
  };
}
