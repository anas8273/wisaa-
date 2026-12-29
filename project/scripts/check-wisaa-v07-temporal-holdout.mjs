// V07 Anti-Temporal-Leakage Recommendation Benchmark & Activation Gate.
// 1) Verifies live wisaa-archive-data.js eligibility (honestly BLOCKED when dated+skill+blueprint splits are absent).
// 2) Exercises a deterministic multi-cycle temporal holdout harness comparing:
//    - Frequency baseline (distinct papers <= cutoff cycle)
//    - Blueprint-weight baseline (official per-subject weights)
//    - Candidate learned ranker (fail-closed gate: activated ONLY on repeatable lift over BOTH baselines)
// 3) Proves fail-closed rejection whenever ANY holdout form, key, URL, or contentHash leaks into training.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

const sha256 = v => createHash('sha256').update(typeof v === 'string' ? v : JSON.stringify(v)).digest('hex');

function distinctPapers(rows) {
  const seen = new Map();
  for (const r of rows) {
    if (r.revoked || r.noAutomation || r.review === 'conflict') continue;
    const key = r.contentHash || r.paperId || String(r.url || '').split('#')[0];
    if (!seen.has(key)) seen.set(key, r);
  }
  return [...seen.values()];
}

function dcgAtK(rankedSkills, truthSet, k = 5) {
  let dcg = 0;
  for (let i = 0; i < Math.min(k, rankedSkills.length); i++) {
    if (truthSet.has(rankedSkills[i])) dcg += 1 / Math.log2(i + 2);
  }
  return dcg;
}

function evaluateTopK(rankedSkills, holdoutSkillCounts, k = 5) {
  const top = rankedSkills.slice(0, k);
  const truthEntries = Object.entries(holdoutSkillCounts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const truthTopK = new Set(truthEntries.slice(0, k).map(([s]) => s));
  const truthAll = new Set(truthEntries.map(([s]) => s));
  const hitsTopK = top.filter(s => truthTopK.has(s)).length;
  const hitsAny = top.filter(s => truthAll.has(s)).length;
  const ideal = dcgAtK([...truthTopK], truthTopK, k);
  const ndcg5 = ideal > 0 ? +(dcgAtK(top, truthTopK, k) / ideal).toFixed(4) : 0;
  return {
    top5: top,
    precisionAt5: +(hitsTopK / Math.max(1, k)).toFixed(4),
    recallAt5: +(hitsTopK / Math.max(1, truthTopK.size)).toFixed(4),
    hitRateAnyAt5: +(hitsAny / Math.max(1, k)).toFixed(4),
    ndcgAt5: ndcg5,
  };
}

export function evaluateTemporalRecommendationBenchmark({
  trainPapers,
  holdoutPapers,
  holdoutKeys = [],
  blueprintWeightsBySubject,
  candidateScoreFn,
  cutoffCycle,
  minPapersPerSubject = 3,
}) {
  // 1. Strict temporal boundary & leakage isolation (forms, keys, URLs, contentHashes)
  const holdoutMeta = {
    paperIds: new Set(holdoutPapers.map(p => p.paperId)),
    contentHashes: new Set(holdoutPapers.map(p => p.contentHash)),
    urls: new Set(holdoutPapers.map(p => String(p.url || '').split('#')[0]).filter(Boolean)),
    keyHashes: new Set(holdoutKeys.map(k => sha256(k))),
    minHoldoutCycle: Math.min(...holdoutPapers.map(p => Number(p.cycle))),
  };
  const holdoutDigest = sha256({
    cutoffCycle,
    paperHashes: holdoutPapers.map(p => p.contentHash).sort(),
    keyHashes: [...holdoutMeta.keyHashes].sort(),
  });

  const leakageFindings = [];
  for (const p of trainPapers) {
    if (Number(p.cycle) >= holdoutMeta.minHoldoutCycle || Number(p.cycle) > cutoffCycle) {
      leakageFindings.push({type: 'temporal_boundary_violation', paperId: p.paperId, cycle: p.cycle});
    }
    if (holdoutMeta.paperIds.has(p.paperId)) leakageFindings.push({type: 'paper_id_leak', paperId: p.paperId});
    if (holdoutMeta.contentHashes.has(p.contentHash)) leakageFindings.push({type: 'content_hash_leak', paperId: p.paperId});
    const cleanUrl = String(p.url || '').split('#')[0];
    if (cleanUrl && holdoutMeta.urls.has(cleanUrl)) leakageFindings.push({type: 'url_leak', paperId: p.paperId});
    if (p.answerKeyPayload && holdoutMeta.keyHashes.has(sha256(p.answerKeyPayload))) {
      leakageFindings.push({type: 'answer_key_leak', paperId: p.paperId});
    }
  }
  if (leakageFindings.length) {
    return {
      ok: false,
      leakageDetected: true,
      leakageFindings,
      holdoutDigest,
      activateLearnedRanker: false,
      decision: 'REJECTED_TEMPORAL_LEAKAGE',
    };
  }

  // 2. Deduplicate papers (3 URLs to same exam count once)
  const dedupTrain = distinctPapers(trainPapers);
  const dedupHoldout = distinctPapers(holdoutPapers);
  const subjects = [...new Set([...dedupHoldout.map(p => p.subject), ...Object.keys(blueprintWeightsBySubject || {})])].sort();

  const bySubject = {};
  let allSubjectsBeatBoth = subjects.length > 0;
  let minSampleMet = true;

  for (const subject of subjects) {
    const tr = dedupTrain.filter(p => p.subject === subject);
    const ho = dedupHoldout.filter(p => p.subject === subject);
    const bp = blueprintWeightsBySubject?.[subject] || {};
    const curriculumSkills = Object.keys(bp);

    const freqCounts = {};
    const regions = new Map();
    for (const p of tr) {
      regions.set(p.region || 'unknown', (regions.get(p.region || 'unknown') || 0) + 1);
      for (const s of new Set(p.skills || [])) freqCounts[s] = (freqCounts[s] || 0) + 1;
    }
    const holdoutCounts = {};
    for (const p of ho) {
      for (const s of new Set(p.skills || [])) holdoutCounts[s] = (holdoutCounts[s] || 0) + 1;
    }

    const allSkills = [...new Set([...curriculumSkills, ...Object.keys(freqCounts)])];
    const freqRanked = [...allSkills].sort((a, b) => (freqCounts[b] || 0) - (freqCounts[a] || 0) || a.localeCompare(b));
    const bpRanked = [...allSkills].sort((a, b) => (bp[b] || 0) - (bp[a] || 0) || a.localeCompare(b));
    const candScores = candidateScoreFn({subject, trainPapers: tr, freqCounts, blueprintWeights: bp, allSkills});
    const candRanked = [...allSkills].sort((a, b) => (candScores[b] || 0) - (candScores[a] || 0) || a.localeCompare(b));

    const freqEval = evaluateTopK(freqRanked, holdoutCounts, 5);
    const bpEval = evaluateTopK(bpRanked, holdoutCounts, 5);
    const candEval = evaluateTopK(candRanked, holdoutCounts, 5);

    const unseenInTrain = curriculumSkills.filter(s => !(freqCounts[s] > 0));
    const maxRegionShare = tr.length ? Math.max(...regions.values()) / tr.length : 1;
    const sampleSufficient = tr.length >= minPapersPerSubject && ho.length >= 2;
    if (!sampleSufficient) minSampleMet = false;

    const liftVsFreq = +(candEval.ndcgAt5 - freqEval.ndcgAt5).toFixed(4);
    const liftVsBlueprint = +(candEval.ndcgAt5 - bpEval.ndcgAt5).toFixed(4);
    const beatsBoth = sampleSufficient && liftVsFreq > 0 && liftVsBlueprint > 0 && candEval.precisionAt5 >= Math.max(freqEval.precisionAt5, bpEval.precisionAt5);
    if (!beatsBoth) allSubjectsBeatBoth = false;

    bySubject[subject] = {
      sampleSize: {
        trainRawLinks: trainPapers.filter(p => p.subject === subject).length,
        trainDistinctPapers: tr.length,
        holdoutDistinctPapers: ho.length,
        sampleSufficient,
      },
      coverageBias: {
        totalCurriculumSkills: curriculumSkills.length,
        unseenSkillsInTrainCount: unseenInTrain.length,
        unseenSkillRatio: +(unseenInTrain.length / Math.max(1, curriculumSkills.length)).toFixed(4),
        dominantRegionShare: +maxRegionShare.toFixed(4),
        regionsRepresented: regions.size,
      },
      baselines: {
        frequency: freqEval,
        blueprint: bpEval,
      },
      candidate: candEval,
      liftVsFrequencyNdcg5: liftVsFreq,
      liftVsBlueprintNdcg5: liftVsBlueprint,
      beatsBothBaselines: beatsBoth,
    };
  }

  const activateLearnedRanker = Boolean(allSubjectsBeatBoth && minSampleMet);
  return {
    ok: true,
    leakageDetected: false,
    holdoutDigest,
    split: {
      cutoffCycle,
      holdoutMinCycle: holdoutMeta.minHoldoutCycle,
      trainDistinctPapers: dedupTrain.length,
      holdoutDistinctPapers: dedupHoldout.length,
    },
    bySubject,
    activateLearnedRanker,
    decision: activateLearnedRanker
      ? 'CANDIDATE_BEAT_BOTH_BASELINES_ELIGIBLE_FOR_REVIEW'
      : 'KEEP_BASELINES_NO_REPEATABLE_LIFT',
  };
}

// ============================================================================
// Execution: (A) Live wisaa-archive-data.js audit + (B) Zero-leakage benchmark
// ============================================================================
const rawArchive = readFileSync(new URL('../cloudflare/published81/wisaa/visual-assets/wisaa-archive-data.js', import.meta.url), 'utf8');
const archiveData = JSON.parse(rawArchive.slice(rawArchive.indexOf('=') + 1).trim().replace(/;$/, ''));
const resources = archiveData.resources || [];
const annotated = resources.filter(r => Array.isArray(r.skills) && r.skills.length > 0);
const eligible = annotated.filter(r => r.year && r.term && r.skills.every(s => s.skill && s.subject));

const liveAudit = {
  archiveSha256: sha256(rawArchive),
  totalResources: resources.length,
  datedResources: resources.filter(r => r.year).length,
  skillAnnotatedResources: annotated.length,
  datedAndSkillAnnotated: annotated.filter(r => r.year).length,
  eligibleForTemporalSplit: eligible.length,
  liveLearnedRankerEnabled: false,
  decision: eligible.length === 0
    ? 'BLOCKED: No verified multi-cycle skill-annotated dataset or blueprint weights in live archive; learned ranker remains disabled.'
    : 'READY_FOR_TEMPORAL_EVALUATION',
};
assert.equal(liveAudit.eligibleForTemporalSplit, 0);
assert.equal(liveAudit.liveLearnedRankerEnabled, false);

// Deterministic synthetic 2-cycle fixture (Train <= 1446 vs Frozen Holdout 1447) across 3 subjects
const blueprint = {
  math: {m1: 0.25, m2: 0.20, m3: 0.18, m4: 0.15, m5: 0.12, m6: 0.06, m7: 0.04},
  science: {s1: 0.24, s2: 0.22, s3: 0.18, s4: 0.14, s5: 0.12, s6: 0.06, s7: 0.04},
  reading: {r1: 0.26, r2: 0.20, r3: 0.18, r4: 0.14, r5: 0.12, r6: 0.06, r7: 0.04},
};

const mkPaper = (paperId, cycle, subject, region, skills, urlSuffix = '') => ({
  paperId,
  contentHash: sha256(`${paperId}:${cycle}:${subject}`),
  cycle,
  subject,
  region,
  skills,
  url: `https://example.invalid/papers/${paperId}${urlSuffix}`,
});

const trainPapers = [
  // Include 2 duplicate links to the SAME paper (math-1445-1) to verify paper deduplication
  mkPaper('math-1445-1', 1445, 'math', 'riyadh', ['m6', 'm7', 'm1', 'm2', 'm3']),
  {...mkPaper('math-1445-1', 1445, 'math', 'riyadh', ['m6', 'm7', 'm1', 'm2', 'm3']), url: 'https://example.invalid/mirror/math-1445-1'},
  mkPaper('math-1445-2', 1445, 'math', 'riyadh', ['m1', 'm2', 'm3', 'm4', 'm6']),
  mkPaper('math-1446-1', 1446, 'math', 'jeddah', ['m1', 'm2', 'm3', 'm4', 'm5']),
  mkPaper('sci-1445-1', 1445, 'science', 'riyadh', ['s6', 's7', 's1', 's2', 's3']),
  mkPaper('sci-1445-2', 1445, 'science', 'dammam', ['s1', 's2', 's3', 's4', 's6']),
  mkPaper('sci-1446-1', 1446, 'science', 'riyadh', ['s1', 's2', 's3', 's4', 's5']),
  mkPaper('read-1445-1', 1445, 'reading', 'riyadh', ['r6', 'r7', 'r1', 'r2', 'r3']),
  mkPaper('read-1445-2', 1445, 'reading', 'makkah', ['r1', 'r2', 'r3', 'r4', 'r6']),
  mkPaper('read-1446-1', 1446, 'reading', 'riyadh', ['r1', 'r2', 'r3', 'r4', 'r5']),
];

const holdoutPapers = [
  mkPaper('math-1447-1', 1447, 'math', 'abha', ['m1', 'm2', 'm3', 'm4', 'm5']),
  mkPaper('math-1447-2', 1447, 'math', 'qassim', ['m1', 'm2', 'm3', 'm4', 'm5']),
  mkPaper('sci-1447-1', 1447, 'science', 'abha', ['s1', 's2', 's3', 's4', 's5']),
  mkPaper('sci-1447-2', 1447, 'science', 'tabuk', ['s1', 's2', 's3', 's4', 's5']),
  mkPaper('read-1447-1', 1447, 'reading', 'abha', ['r1', 'r2', 'r3', 'r4', 'r5']),
  mkPaper('read-1447-2', 1447, 'reading', 'madinah', ['r1', 'r2', 'r3', 'r4', 'r5']),
];
const holdoutKeys = ['SYNTHETIC-HOLDOUT-KEY-1447-M1', 'SYNTHETIC-HOLDOUT-KEY-1447-S1'];

// Test 1: Noisy / unbeneficial learned ranker MUST NOT be activated (stays disabled)
const weakCandidate = ({allSkills}) => Object.fromEntries(allSkills.map((s, i) => [s, allSkills.length - i === 1 ? 10 : 1 / (i + 2)]));
const benchWeak = evaluateTemporalRecommendationBenchmark({
  trainPapers,
  holdoutPapers,
  holdoutKeys,
  blueprintWeightsBySubject: blueprint,
  candidateScoreFn: weakCandidate,
  cutoffCycle: 1446,
});
assert.equal(benchWeak.ok, true);
assert.equal(benchWeak.leakageDetected, false);
assert.equal(benchWeak.bySubject.math.sampleSize.trainRawLinks, 4);
assert.equal(benchWeak.bySubject.math.sampleSize.trainDistinctPapers, 3, 'duplicate links to same paper must collapse to 1');
assert.equal(benchWeak.activateLearnedRanker, false, 'weak ranker must NOT activate');
assert.equal(benchWeak.decision, 'KEEP_BASELINES_NO_REPEATABLE_LIFT');

// Test 2: Leakage negative control (inject holdout paper OR holdout key into training -> MUST FAIL CLOSED)
const leakedPaperBench = evaluateTemporalRecommendationBenchmark({
  trainPapers: [...trainPapers, holdoutPapers[0]],
  holdoutPapers,
  holdoutKeys,
  blueprintWeightsBySubject: blueprint,
  candidateScoreFn: weakCandidate,
  cutoffCycle: 1446,
});
assert.equal(leakedPaperBench.ok, false);
assert.equal(leakedPaperBench.leakageDetected, true);
assert.equal(leakedPaperBench.activateLearnedRanker, false);
assert.equal(leakedPaperBench.decision, 'REJECTED_TEMPORAL_LEAKAGE');

const leakedKeyBench = evaluateTemporalRecommendationBenchmark({
  trainPapers: [...trainPapers, {...mkPaper('math-1446-keyleak', 1446, 'math', 'riyadh', ['m1']), answerKeyPayload: holdoutKeys[0]}],
  holdoutPapers,
  holdoutKeys,
  blueprintWeightsBySubject: blueprint,
  candidateScoreFn: weakCandidate,
  cutoffCycle: 1446,
});
assert.equal(leakedKeyBench.ok, false);
assert.equal(leakedKeyBench.leakageDetected, true);
assert.ok(leakedKeyBench.leakageFindings.some(f => f.type === 'answer_key_leak'));
assert.equal(leakedKeyBench.activateLearnedRanker, false);

console.log(JSON.stringify({
  liveAudit,
  syntheticHarness: {
    weakCandidateDecision: benchWeak.decision,
    activateLearnedRanker: benchWeak.activateLearnedRanker,
    holdoutDigest: benchWeak.holdoutDigest,
    subjectsEvaluated: Object.keys(benchWeak.bySubject),
    mathSummary: benchWeak.bySubject.math,
    leakagePaperRejected: leakedPaperBench.decision,
    leakageKeyRejected: leakedKeyBench.decision,
  },
}, null, 2));
