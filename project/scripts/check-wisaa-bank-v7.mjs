// Stage 2 (BANK-01..BANK-05) comprehensive verification suite for Wisa'a v7.
// Covers:
//   BANK-01: Inventory of MODELS & fullItem (positions vs unique IDs vs exact/stem/near duplicates vs
//            internally reviewed vs human-approved, 3,086 vs 3,194 reconciliation, independent unrepresented scope,
//            plus independent mathematical verification of all 120 new 1447H verified items).
//   BANK-02: All 144 calls (72 legacy combos × semester 1 & 2, count=20, types=['mcq'], mode='bank', examType='final'),
//            before/after comparison, zero scope/type leakage, zero false semester claims, zero false sameIds pairs.
//   BANK-03: Strict separation of semester vs period vs legacy term, reversible migration across all 674 models,
//            explicit semester:unknown tag, never inferring from period/term/final, edition drift & missing edition tests.
//   BANK-04: Current 84×2 pools plus embedded per-combo target matrix (72 legacy + missing finals + central simulation + unrepresented courses +
//            11 exam families + 25 question types + media & accommodations + A/B buildability) + 14/14 frozen Nafes check.
//   BANK-05: "علوم خامس" journey, 5 intent fixtures + adversarial conflicts, 172 searches (86×2 surfaces + 86×2 semesters)
//            + bank generation from available results, 9-vs-20 honesty, sanitized imports (DOCX/text/CSV/XLSX/library/OCR/ref)
//            and Drive permission scope discipline.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {
  MODELS, preloadAllOffloadedPacks, GRADES, SUBJECTS, fullItem, normAr, libModel,
  ACTIVE_EDITION, SEMESTER_PROVEN, SEMESTER_UNKNOWN, SEMESTER_STALE, SEMESTER_UNKNOWN_TAG, SEMESTER_STALE_TAG,
  buildSemesterIndex, semesterInfo, semesterMatch, semesterMatchLabel, migrateModel, revertModel,
  collectCatalogBankResult, bankResponsePayload,
} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {validateMapEntry} from '../cloudflare/published81/wisaa/catalog-semester.mjs';
import {
  BANK_INVENTORY_BASELINE, UNREPRESENTED_COURSES, computeBankInventory, buildCoverageMatrix,
} from '../cloudflare/published81/wisaa/catalog-coverage.mjs';
import {
  parseTeacherIntent, unifiedSearchModels, unifiedSearchHub,
} from '../cloudflare/published81/wisaa/wisaa-search-engine.mjs';
import {QUESTION_TYPE_SAMPLES, TRACK_DRAFT_SAMPLES} from '../cloudflare/published81/wisaa/question-samples.mjs';
import {previewAuthorizedReference, compareExamVariants} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {parseUploadedReportStructure} from '../cloudflare/published81/wisaa/wisaa-reports.mjs';
import {buildArabicDocx} from '../cloudflare/published81/wisaa/docx-export.mjs';
import {parseGoogleFormsCsv, previewWorkbook, analyzeNoorWorkbook} from '../cloudflare/published81/wisaa/wisaa-imports.mjs';
import {buildZip} from '../cloudflare/published81/wisaa/zip.mjs';
import {sanitizeLibraryPayload} from '../cloudflare/published81/wisaa/wisaa-library.mjs';
import {SEMESTER_VERIFIED_V7_MODELS} from './wisaa-bank/pack-semester-verified-v7.mjs';
import {
  INTENT_TEST_CASES, INTENT_ADVERSARIAL_CONFLICTS,
  SYNTHETIC_SHARED_SEMESTER_MAP, SYNTHETIC_INVALID_MAP_ENTRIES,
  SYNTHETIC_IMPORT_ROSTER, SYNTHETIC_FORMS_CSV,
} from './fixtures/bank-v7/synthetic-bank-fixtures.mjs';

const root = path.resolve(import.meta.dirname, '..');
// Use the same private build output and integrity-checked loader as a local Worker.
// No network, target substitution or synthetic questions.
const privateBank = {ASSETS: {async fetch(request) {
  const url = new URL(request.url);
  assert.equal(url.origin, 'https://assets.local');
  assert.match(url.pathname, /^\/__wisaa_private\/bank\/v8-1447h\/[pms][1-6]-[a-z_]+\.json$/);
  const bytes = await fs.readFile(path.join(root, 'dist/public-draft/assets', url.pathname));
  return new Response(bytes, {headers:{'content-type':'application/json'}});
}}};

// Preserve all V7 baselines in their original 350-model universe and verify
// the full combined bank separately below. Metadata is not loaded question text.
const embedded = MODELS.filter(m => !m.offloadedV8);
const collectEmbedded = (input, options = {}) => collectCatalogBankResult(input, {...options, models:embedded});
const results = [];
let failed = 0;

async function check(id, title, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    results.push({id, title, pass: true, ms: Date.now() - t0, detail: detail || 'ok'});
    console.log(`PASS [${id}] ${title}`);
  } catch (err) {
    failed += 1;
    results.push({id, title, pass: false, ms: Date.now() - t0, error: String(err?.stack || err)});
    console.error(`FAIL [${id}] ${title}: ${err?.message || err}`);
  }
}

// =========================================================================
// BANK-01: Inventory, Duplicates, Reconciliation & Math Verification
// =========================================================================
let inventory;
await check('BANK-01.1', 'Embedded V7 catalog inventory distinguishes positions, unique IDs, duplicates, near-dupes, reviewed vs human-approved & 3,086 vs 3,194', async () => {
  inventory = computeBankInventory(embedded, {includeNearDuplicates: true});
  assert.equal(inventory.baseline.priorItems, 3086);
  assert.equal(inventory.baseline.baselineModels, 338);
  assert.equal(inventory.baseline.baselineFinals, 81);
  assert.equal(inventory.baseline.baselineLegacyFinalCombos, 72);
  assert.equal(inventory.baseline.baselineItemPositions, 3194);
  assert.equal(inventory.baseline.priorItems + inventory.baseline.deltaFromPriorItems, 3194);

  const cur = inventory.current;
  assert.equal(cur.modelsCount, 350, `expected 350 models (338 + 12), got ${cur.modelsCount}`);
  assert.equal(cur.finalsCount, 93, `expected 93 finals (81 + 12), got ${cur.finalsCount}`);
  assert.equal(cur.legacyFinalCombosCount, 72, 'all 72 legacy final combos must remain present');
  assert.equal(cur.itemPositions, 3314, `expected 3314 item positions (3194 + 120), got ${cur.itemPositions}`);
  assert.equal(cur.uniqueItemIds, 3314);
  assert.equal(cur.missingRefs, 0);
  assert.equal(cur.reusedItemIdsAcrossModels, 0);
  assert.equal(cur.exactDuplicateGroupsCount, 0, 'expanded bank exact duplicate must be eliminated');
  assert.equal(cur.expandedSameStemGroupsCount, 0, 'expanded bank normalized-stem duplicates must be 0');
  assert.equal(cur.nafesFrozenSameStemGroupsCount, 3, 'Nafes frozen same-stem groups honestly reported');
  assert.equal(cur.humanExpertApprovedModels, 0, 'must honestly report 0 human SME approvals');
  assert.equal(cur.humanExpertApprovedItems, 0);
  assert.equal(cur.draftSampleItemsExcludedFromBank, 37, '25 type samples + 12 track drafts excluded from bank totals');
  assert.equal(cur.semesterBreakdown.provenS1Items, 60);
  assert.equal(cur.semesterBreakdown.provenS2Items, 60);
  assert.equal(cur.semesterBreakdown.unknownSemesterItems, 3194);
  assert.ok(cur.unrepresentedCoursesCount >= 12, 'independent unrepresented courses scope must be recorded');
  assert.ok(QUESTION_TYPE_SAMPLES.every(s => s.semesterTag === SEMESTER_UNKNOWN_TAG && s.countsTowardTrackItems === false));
  assert.ok(Object.values(TRACK_DRAFT_SAMPLES).flat().every(s => s.semesterTag === SEMESTER_UNKNOWN_TAG && s.countsTowardTrackItems === false));
  return {models: cur.modelsCount, positions: cur.itemPositions, exactDupes: cur.exactDuplicateGroupsCount, proven: 120, unknown: 3194};
});

await check('BANK-01.2', 'Independent structural, non-cyclic distinct keys, cue/length-bias neutrality, equivalence & algebraic check on all 120 new 1447H items', async () => {
  assert.equal(SEMESTER_VERIFIED_V7_MODELS.length, 12);
  let total = 0;
  const keySigs = new Set();
  const bySubjLen = {};
  for (const m of SEMESTER_VERIFIED_V7_MODELS) {
    assert.equal(m.items.length, 10, `${m.id} must have 10 items`);
    const keys = m.items.map(it => it.c);
    assert.equal(keys.every((e, k, a) => e === (a[0] + k) % 4), false, `${m.id} must NOT have cyclic keys`);
    assert.equal(keys.some((k, idx) => idx > 0 && k === keys[idx - 1]), false, `${m.id} must not repeat adjacent keys`);
    keySigs.add(keys.join(','));
    const counts = [0, 0, 0, 0];
    keys.forEach(k => counts[k]++);
    assert.ok(Math.max(...counts) <= 3, `${m.id} answer distribution unbalanced: ${counts}`);
    bySubjLen[m.subject] ??= {n: 0, longest: 0, shortest: 0};
    for (const it of m.items) {
      total += 1;
      assert.equal(it.o.length, 4);
      assert.equal(new Set(it.o).size, 4);
      assert.ok(Number.isInteger(it.c) && it.c >= 0 && it.c < 4);
      assert.ok(validateMapEntry({...it.curriculumMeta, _inline: true}).ok, `invalid curriculumMeta on ${m.id}`);
      assert.equal(/\b(?:an|a)\s+_{2,}/i.test(it.q), false, `article giveaway in ${m.id}: ${it.q}`);
      const cl = it.o[it.c].length;
      const ds = it.o.filter((_, j) => j !== it.c).map(x => x.length);
      const avgD = ds.reduce((a, b) => a + b, 0) / ds.length;
      assert.ok(cl < 1.45 * avgD, `option length outlier (${cl} vs avg ${avgD.toFixed(1)}) in ${m.id}: ${it.o[it.c]}`);
      bySubjLen[m.subject].n += 1;
      if (cl > Math.max(...ds)) bySubjLen[m.subject].longest += 1;
      if (cl < Math.min(...ds)) bySubjLen[m.subject].shortest += 1;
    }
  }
  assert.equal(total, 120);
  assert.equal(keySigs.size, 12, 'all 12 new models must have distinct answer-key vectors (KEY-01)');
  for (const [subj, st] of Object.entries(bySubjLen)) {
    assert.ok(st.longest / st.n < 0.35, `${subj} strictly-longest rate too high: ${st.longest}/${st.n}`);
    assert.ok(st.shortest / st.n < 0.35, `${subj} strictly-shortest rate too high: ${st.shortest}/${st.n}`);
  }

  // Independent algebraic spot-verification of all 40 m3/math items (exact mathematical truth)
  const expectedMath = {
    'ws-m3-math-final-s1-a': ['7', '5', '{-5, 11}', '15', '3', 'ص = −2س + 7', '-4', 'س ≥ −5', '4', '(7, 4)'],
    'ws-m3-math-final-s1-b': ['8', '6', '{-13, 5}', '{(1, 3), (2, 5), (4, 3)}', '24', 'ص = 5س − 4', 'ص = 3س + 2', 'س > 10', '−3 < س < 3', '(5, 10)'],
    'ws-m3-math-final-s2-a': ['12س⁷', '4', 'س² + 12س + 36', '(س + 2)(س + 7)', '(س − 7)(س + 7)', 'س = 4', '0', '5√3', '10 سم', '10'],
    'ws-m3-math-final-s2-b': ['3س⁵', '5س² + 3س + 5', 'س² − 25', '(س − 3) و (س − 5)', '(س + 5)²', 'س = −3', 'لا يوجد حل حقيقي (صفر)', '7√2', '5', '12'],
  };
  for (const [mid, exp] of Object.entries(expectedMath)) {
    const mod = SEMESTER_VERIFIED_V7_MODELS.find(x => x.id === mid);
    mod.items.forEach((it, idx) => {
      assert.equal(it.o[it.c], exp[idx], `${mid}[${idx}] expected ${exp[idx]}, got ${it.o[it.c]}`);
    });
  }
  // Verify all 6 new A/B pairs with compareExamVariants
  const pairIds = [...new Set(SEMESTER_VERIFIED_V7_MODELS.map(m => m.verifiedVariantPairId))];
  assert.equal(pairIds.length, 6);
  for (const pid of pairIds) {
    const a = SEMESTER_VERIFIED_V7_MODELS.find(m => m.verifiedVariantPairId === pid && m.variantCode === 'A');
    const b = SEMESTER_VERIFIED_V7_MODELS.find(m => m.verifiedVariantPairId === pid && m.variantCode === 'B');
    const toForm = (mod, code) => ({formCode: code, questions: mod.items.map((it, i) => ({id: `${mod.id}-q${i + 1}`, type: 'mcq', stem: it.q, options: it.o, correctIndex: it.c, answerKey: it.o[it.c], skillId: it.s, difficulty: 'medium', points: 1, sectionId: 'sec_1', slot: i + 1}))});
    const cmp = compareExamVariants(toForm(a, 'أ'), toForm(b, 'ب'));
    assert.equal(cmp.equivalent, true, `${pid} must be blueprint-equivalent`);
    assert.equal(cmp.overlapCount, 0, `${pid} must have 0 overlap`);
  }
  return {verifiedNewItems: total, verifiedPairs: pairIds.length};
});

// =========================================================================
// BANK-02: Re-run all 144 calls (72 legacy combos × semester 1 & 2)
// =========================================================================
const legacyCombos = [];
const seenCombo = new Set();
for (const m of embedded) {
  if (m.examType !== 'final' || !m.gradeId || !m.subject) continue;
  const k = `${m.gradeId}|${m.subject}`;
  if (!seenCombo.has(k)) { seenCombo.add(k); legacyCombos.push({gradeId: m.gradeId, subjectId: m.subject}); }
}

const calls144 = [];
await check('BANK-02.1', 'Embedded V7 scope, 144 calls (72 legacy combos × semester 1/2, count=20, mcq, bank, final): zero leaks, zero false semester claims, 6/144 proven 20/20, 138/144 honest OPEN gaps', async () => {
  assert.equal(legacyCombos.length, 72);
  let proven20 = 0, openGaps = 0, scopeLeaks = 0, typeLeaks = 0, falseMatchLabels = 0, sameIdPairs = 0;

  for (const combo of legacyCombos) {
    const pair = [];
    for (const semester of [1, 2]) {
      const input = {mode: 'bank', gradeId: combo.gradeId, subjectId: combo.subjectId, examType: 'final', count: 20, types: ['mcq'], semester};
      const res = bankResponsePayload(collectEmbedded(input));
      const qs = res.questions || [];
      const badScope = qs.filter(q => q.gradeId !== input.gradeId || q.subject !== input.subjectId || q.examType !== input.examType).length;
      const badType = qs.filter(q => q.type !== 'mcq').length;
      scopeLeaks += badScope;
      typeLeaks += badType;
      if (res.semesterMatchLabel && (res.semesterStatus !== SEMESTER_PROVEN || res.semesterUnverified || qs.length === 0)) {
        falseMatchLabels += 1;
      }
      if (res.complete && qs.length === 20 && res.semesterStatus === SEMESTER_PROVEN && !res.semesterUnverified) {
        proven20 += 1;
        assert.equal(res.deficit, 0);
        assert.equal(res.coverageSufficient, true);
        assert.ok(res.semesterMatchLabel && res.semesterMatchLabel.includes('مطابق'));
        for (const q of qs) {
          assert.equal(q.semester, semester);
          assert.equal(q.semesterStatus, SEMESTER_PROVEN);
          assert.equal(q.edition, ACTIVE_EDITION);
          assert.ok(q.lessonAr && q.outcomeAr && q.curriculumRef);
          assert.equal(q.humanExpertVerified, false);
          assert.equal(q.isOfficialExam, false);
        }
      } else {
        openGaps += 1;
        assert.equal(qs.length, 0, `${combo.gradeId}/${combo.subjectId} S${semester} unverified combo must not return unverified items as matched`);
        assert.equal(res.deficit, 20);
        assert.equal(res.complete, false);
        assert.equal(res.coverageSufficient, false);
        assert.equal(res.coverageGapStatus, 'OPEN');
        assert.equal(res.semesterUnverified, true);
        assert.equal(res.semesterStatus, SEMESTER_UNKNOWN);
        assert.equal(res.semesterTag, SEMESTER_UNKNOWN_TAG);
        assert.equal(res.semesterMatchLabel, null);
        assert.ok(res.unverifiedCandidatesCount === 9 || res.unverifiedCandidatesCount === 18, `expected 9 or 18 unverified candidates, got ${res.unverifiedCandidatesCount}`);
        assert.ok(Array.isArray(res.teacherActionOptions) && res.teacherActionOptions.length >= 2);
      }
      pair.push({input, res, ids: qs.map(q => q.catalogItemId), stems: qs.map(q => normAr(q.stem))});
    }
    const comparable = pair.every(p => p.ids.length > 0);
    const sameIds = comparable ? JSON.stringify(pair[0].ids) === JSON.stringify(pair[1].ids) : null;
    if (sameIds === true) sameIdPairs += 1;
    if (comparable) {
      const s1Set = new Set(pair[0].ids);
      assert.equal(pair[1].ids.filter(id => s1Set.has(id)).length, 0, `${combo.gradeId}/${combo.subjectId} S1 & S2 must not share item IDs`);
      const s1Stems = new Set(pair[0].stems);
      assert.equal(pair[1].stems.filter(s => s1Stems.has(s)).length, 0, `${combo.gradeId}/${combo.subjectId} S1 & S2 must not share normalized stems`);
    }
    calls144.push({combo, pair, sameIds});
  }

  assert.equal(calls144.length * 2, 144);
  assert.equal(scopeLeaks, 0);
  assert.equal(typeLeaks, 0);
  assert.equal(falseMatchLabels, 0);
  assert.equal(sameIdPairs, 0, 'zero pairs may falsely return identical unverified IDs across S1 and S2');
  assert.equal(proven20, 6, '3 flagship combos × 2 semesters = 6 proven 20/20 calls');
  assert.equal(openGaps, 138, '69 remaining combos × 2 semesters = 138 honest OPEN gap calls');
  return {requests: 144, proven20, openGaps, scopeLeaks, typeLeaks, falseMatchLabels, sameIdPairs};
});

await check('BANK-02.2', 'Embedded V7 scope, teacher-approved opt-in allowUnverifiedSemester=true & legitimate shared-semester scope evidence', async () => {
  // Explicit teacher opt-in on unverified legacy combo returns legacy items STILL tagged unknown (never «مطابق للفصل»)
  const optIn = bankResponsePayload(collectEmbedded({
    mode: 'bank', gradeId: 'p1', subjectId: 'reading', examType: 'final', count: 20, types: ['mcq'], semester: 1,
    allowUnverifiedSemester: true,
  }));
  assert.equal(optIn.matchedCount, 9);
  assert.equal(optIn.deficit, 11);
  assert.equal(optIn.complete, false);
  assert.equal(optIn.coverageSufficient, false);
  assert.equal(optIn.semesterUnverified, true);
  assert.equal(optIn.semesterTag, SEMESTER_UNKNOWN_TAG);
  assert.equal(optIn.semesterMatchLabel, null);
  assert.equal(optIn.teacherOverrideApplied, 'allow_unverified_semester');
  assert.ok(optIn.questions.every(q => q.semester === null && q.semesterTag === SEMESTER_UNKNOWN_TAG));

  // Legitimate shared cross-semester scope WITH evidence
  const sharedIdx = buildSemesterIndex(SYNTHETIC_SHARED_SEMESTER_MAP, {activeEdition: '1447'});
  assert.equal(sharedIdx.rejected.length, 0);
  const sh1 = collectEmbedded({gradeId: 'p1', subjectId: 'reading', examType: 'final', count: 9, types: ['mcq'], semester: 1}, {semesterIndex: sharedIdx});
  const sh2 = collectEmbedded({gradeId: 'p1', subjectId: 'reading', examType: 'final', count: 9, types: ['mcq'], semester: 2}, {semesterIndex: sharedIdx});
  assert.equal(sh1.matchedCount, 9);
  assert.equal(sh2.matchedCount, 9);
  assert.equal(sh1.semesterStatus, SEMESTER_PROVEN);
  assert.equal(sh2.semesterStatus, SEMESTER_PROVEN);
  assert.ok(sh1.semesterMatchLabel?.includes('الأول'));
  assert.ok(sh2.semesterMatchLabel?.includes('الثاني'));
  return {optInCount: optIn.matchedCount, sharedMatchedS1: sh1.matchedCount, sharedMatchedS2: sh2.matchedCount};
});

// =========================================================================
// BANK-03: Separation (semester != period != legacy term), Migration & Drift
// =========================================================================
await check('BANK-03.1', 'Reversible migration across all 674 models & strict separation of semester vs period vs legacyTerm', async () => {
  let migratedProven = 0, migratedUnknown = 0;
  for (const m of MODELS) {
    assert.equal(m.scopeMigration, 'v7-semester-1');
    assert.equal(m.legacyTermMeaning, 'period_unverified');
    assert.equal(m.period, null);
    if (m.semesterStatus === SEMESTER_PROVEN) {
      migratedProven += 1;
      assert.ok(m.semester === 1 || m.semester === 2);
      assert.equal(m.semesterEdition, ACTIVE_EDITION);
    } else {
      migratedUnknown += 1;
      assert.equal(m.semester, null);
      assert.equal(m.semesterTag, SEMESTER_UNKNOWN_TAG);
      assert.equal(m.semesterEdition, null);
    }
    const reverted = revertModel(m);
    assert.equal(Object.hasOwn(reverted, 'semester'), false);
    assert.equal(Object.hasOwn(reverted, 'scopeMigration'), false);
    const reMigrated = migrateModel(reverted);
    assert.deepEqual(reMigrated, m, `round-trip migrate/revert failed for ${m.id}`);
  }
  assert.equal(migratedProven, 336);
  assert.equal(embedded.filter(m => m.semesterStatus === SEMESTER_PROVEN).length, 12);
  assert.equal(migratedUnknown, 338);

  // Never infer semester from period, legacy term, or the word "نهائي"
  const byPeriod = collectCatalogBankResult({gradeId: 'p1', subjectId: 'reading', examType: 'final', period: 3, count: 9, types: ['mcq']});
  assert.equal(byPeriod.scope.period, 3);
  assert.equal(byPeriod.scope.semester, null);
  assert.equal(byPeriod.semesterMatchLabel, null);

  const byLegacyTerm = collectCatalogBankResult({gradeId: 'p1', subjectId: 'reading', examType: 'final', term: 3, count: 9, types: ['mcq']});
  assert.equal(byLegacyTerm.termInterpretedAs, 'period');
  assert.equal(byLegacyTerm.scope.semester, null);
  assert.equal(byLegacyTerm.semesterMatchLabel, null);

  const byFinalWord = collectCatalogBankResult({gradeId: 'p1', subjectId: 'reading', topic: 'اختبار نهائي', count: 9, types: ['mcq']});
  assert.equal(byFinalWord.scope.semester, null);
  assert.equal(byFinalWord.semesterMatchLabel, null);
  return {migratedProven, migratedUnknown, reversible: MODELS.length};
});

await check('BANK-03.2', 'Map validation rejects missing edition, inferred flags, missing evidence, unauthorised rights, conflicts & detects edition drift', async () => {
  for (const tc of SYNTHETIC_INVALID_MAP_ENTRIES) {
    const v = validateMapEntry(tc.entry);
    assert.equal(v.ok, false, `${tc.label} must be rejected`);
    assert.ok(v.errors.includes(tc.expectErr), `${tc.label} expected error ${tc.expectErr}, got ${v.errors}`);
  }
  // Conflicting semester entries for same target -> unknown
  const conflictIdx = buildSemesterIndex([
    {modelId: 'ws-p1-math-final-1', gradeId: 'p1', subject: 'math', semester: 1, edition: '1447', lessonAr: 'أ', outcomeAr: 'أ', reference: 'moe-1447-m3-math', rights: 'authorised'},
    {modelId: 'ws-p1-math-final-1', gradeId: 'p1', subject: 'math', semester: 2, edition: '1447', lessonAr: 'ب', outcomeAr: 'ب', reference: 'moe-1447-m3-math', rights: 'authorised'},
  ], {activeEdition: '1447'});
  const p1Math = MODELS.find(m => m.id === 'ws-p1-math-final-1');
  assert.equal(semesterInfo(p1Math, null, conflictIdx).status, SEMESTER_UNKNOWN);

  // Edition drift (1447 items tested under activeEdition=1448 -> stale, NOT proven!)
  const driftRes = bankResponsePayload(collectCatalogBankResult({
    gradeId: 'p5', subjectId: 'science', examType: 'final', semester: 1, count: 20, types: ['mcq'], activeEdition: '1448',
  }));
  assert.equal(driftRes.matchedCount, 0);
  assert.equal(driftRes.semesterStatus, SEMESTER_STALE);
  assert.equal(driftRes.semesterTag, SEMESTER_STALE_TAG);
  assert.equal(driftRes.semesterMatchLabel, null);
  assert.equal(driftRes.staleCandidatesCount, 20);
  assert.equal(driftRes.semesterUnverified, true);

  // Fail closed on unsupported/invalid semester (3, 'الفصل الثالث', 99, 'bad') — never silently drop filter!
  for (const badSem of [3, 'الفصل الثالث', 99, 'bad']) {
    const rBad = bankResponsePayload(collectCatalogBankResult({
      mode: 'bank', gradeId: 'p5', subjectId: 'science', examType: 'final', count: 20, types: ['mcq'], semester: badSem,
    }));
    assert.equal(rBad.matchedCount, 0, `unsupported semester=${badSem} must fail closed`);
    assert.equal(rBad.complete, false);
    assert.equal(rBad.coverageSufficient, false);
    assert.equal(rBad.semesterUnverified, true);
    assert.equal(rBad.unsupportedSemester, true);
    assert.equal(rBad.semesterMatchLabel, null);
    assert.ok(rBad.note.includes('غير معتمد'));
  }

  // No semester requested on combo with proven items: semesterTag must match returned proven semester(s), NEVER 'semester:unknown'
  const noSemRes = bankResponsePayload(collectCatalogBankResult({
    mode: 'bank', gradeId: 'p5', subjectId: 'science', examType: 'final', count: 20, types: ['mcq'],
  }));
  assert.equal(noSemRes.matchedCount, 20);
  assert.equal(noSemRes.semesterStatus, SEMESTER_PROVEN);
  assert.ok(['semester:1', 'semester:2', 'semester:mixed'].includes(noSemRes.semesterTag), `expected proven tag, got ${noSemRes.semesterTag}`);
  return {rejectedInvalidEntries: SYNTHETIC_INVALID_MAP_ENTRIES.length, driftStaleCount: driftRes.staleCandidatesCount, noSemTag: noSemRes.semesterTag};
});

// =========================================================================
// BANK-04: Saudi Curriculum Coverage Matrix & Frozen Nafes Integrity
// =========================================================================
let matrix;
await check('BANK-04.1', 'Embedded V7 per-combo Saudi target matrix covers 72 legacy combos, missing finals, central simulations, unrepresented courses, 11 families, 25 types & A/B flags', async () => {
  matrix = buildCoverageMatrix(embedded);
  assert.equal(matrix.fullCoverageClaimed, false);
  assert.equal(matrix.summary.legacy72CombosCount, 72);
  assert.equal(matrix.summary.provenComplete20S1Combos, 3);
  assert.equal(matrix.summary.provenComplete20S2Combos, 3);
  assert.equal(matrix.summary.openGapS1Combos, 69);
  assert.equal(matrix.summary.openGapS2Combos, 69);
  assert.equal(matrix.summary.combosWithProvenS1IndependentAB, 3);
  assert.equal(matrix.summary.combosWithProvenS2IndependentAB, 3);
  assert.equal(matrix.summary.examFamiliesCount, 11);
  assert.equal(matrix.summary.questionTypesCount, 25);
  assert.equal(matrix.summary.humanExpertApprovedTotal, 0);
  assert.equal(matrix.secondaryTracks.length, 6);
  assert.equal(matrix.unrepresentedCourses.length, UNREPRESENTED_COURSES.length);
  assert.ok(matrix.centralSimulation.every(c => c.isOfficialExam === false && c.simulationNoticeAr.includes('ليس اختبارًا رسميًا')));
  assert.equal(matrix.nafesIntegrity.catalogModels, 183);
  assert.equal(matrix.nafesIntegrity.catalogItems, 1782);

  // Spot check p5/science row in matrix
  const p5Sci = matrix.legacy72FinalCombos.find(c => c.gradeId === 'p5' && c.subject === 'science');
  assert.equal(p5Sci.provenS1Items, 20);
  assert.equal(p5Sci.provenS2Items, 20);
  assert.equal(p5Sci.missingFor20S1, 0);
  assert.equal(p5Sci.missingFor20S2, 0);
  assert.equal(p5Sci.statusS1, 'PROVEN_COMPLETE');
  assert.equal(p5Sci.statusS2, 'PROVEN_COMPLETE');
  assert.equal(p5Sci.canBuildIndependentAB.s1ModelSize, true);
  assert.equal(p5Sci.canBuildIndependentAB.s2ModelSize, true);
  assert.equal(p5Sci.canBuildIndependentAB.for20PerFormS1, false, 'honestly false until 40 distinct S1 items exist');

  // Spot check unexpanded combo p1/reading
  const p1Read = matrix.legacy72FinalCombos.find(c => c.gradeId === 'p1' && c.subject === 'reading');
  assert.equal(p1Read.provenS1Items, 0);
  assert.equal(p1Read.unknownSemesterItems, 9);
  assert.equal(p1Read.missingFor20S1, 20);
  assert.equal(p1Read.statusS1, 'OPEN_GAP');
  return matrix.summary;
});

await check('BANK-04.COMBINED', 'Current private assets: full inventory and 168 semester-scoped final generations', async () => {
  const loaded = await preloadAllOffloadedPacks(privateBank);
  assert.equal(loaded.length, 81);
  const offloaded = MODELS.filter(m => m.offloadedV8);
  assert.equal(offloaded.length, 324);
  assert.ok(offloaded.every(m => m.contentLoaded && m.items.length === 10 && m.items.every(id => fullItem(id, m))));
  const {current} = computeBankInventory(MODELS, {includeNearDuplicates:false});
  assert.equal(current.modelsCount, 674);
  assert.equal(current.finalsCount, 417);
  assert.equal(current.itemPositions, 6554);
  assert.equal(current.uniqueItemIds, 6554);
  assert.equal(current.missingRefs, 0);
  assert.equal(current.reusedItemIdsAcrossModels, 0);
  assert.equal(current.exactDuplicateGroupsCount, 0);
  assert.equal(current.expandedSameStemGroupsCount, 0);
  assert.equal(current.nafesFrozenSameStemGroupsCount, 3);
  assert.equal(current.humanExpertApprovedItems, 0);
  assert.equal(current.humanExpertApprovedModels, 0);
  assert.deepEqual(current.semesterBreakdown, {
    provenS1Items:1680, provenS2Items:1680, unknownSemesterItems:3194, staleSemesterItems:0,
  });
  const combined = buildCoverageMatrix(MODELS);
  assert.equal(combined.fullCoverageClaimed, false);
  assert.equal(combined.legacy72FinalCombos.length, 84); // field name preserved by the existing coverage API
  assert.equal(combined.summary.provenComplete20S1Combos, 84);
  assert.equal(combined.summary.provenComplete20S2Combos, 84);
  const seen = new Set();
  let requests = 0;
  for (const combo of combined.legacy72FinalCombos) {
    const stems = new Set();
    for (const semester of [1, 2]) {
      const group = combo.gradeId + '/' + combo.subject + '/S' + semester;
      assert.equal(combo.canBuildIndependentAB['for20PerFormS' + semester], false, group);
      const result = bankResponsePayload(collectCatalogBankResult({
        mode:'bank', gradeId:combo.gradeId, subjectId:combo.subject, semester,
        examType:'final', types:['mcq'], count:20, activeEdition:'1447',
      }));
      assert.equal(result.complete, true, group);
      assert.equal(result.coverageSufficient, true, group);
      assert.equal(result.deficit, 0, group);
      assert.equal(result.matchedCount, 20, group);
      assert.equal(result.questions.length, 20, group);
      assert.equal(result.semesterStatus, SEMESTER_PROVEN, group);
      assert.ok(result.semesterMatchLabel?.includes('مطابق'), group);
      for (const q of result.questions) {
        assert.equal(q.gradeId, combo.gradeId, group);
        assert.equal(q.subject, combo.subject, group);
        assert.equal(q.examType, 'final', group);
        assert.equal(q.semester, semester, group);
        assert.equal(q.semesterStatus, SEMESTER_PROVEN, group);
        assert.equal(q.edition, '1447', group);
        assert.equal(q.type, 'mcq', group);
        assert.equal(q.humanExpertVerified, false, group);
        assert.equal(q.isOfficialExam, false, group);
        assert.ok(q.lessonAr && q.outcomeAr && q.curriculumRef, group);
        assert.ok(q.catalogItemId && !seen.has(q.catalogItemId), group);
        assert.ok(q.stem && !stems.has(normAr(q.stem)), group);
        seen.add(q.catalogItemId);
        stems.add(normAr(q.stem));
      }
      requests++;
    }
  }
  assert.equal(seen.size, 3360);
  assert.equal(requests, 168);
  return {models:current.modelsCount, positions:current.itemPositions, requests, distinctScopedItems:seen.size,
    fullCurriculumCoverage:false, teacherSignoffs:0, twoIndependent20ItemFormsPerSemester:false};
});

await check('BANK-04.2', '14/14 frozen Nafes modules remain byte-identical to module-manifest.json', async () => {
  const pubDir = path.join(root, 'cloudflare/published81');
  const manifest = JSON.parse(await fs.readFile(path.join(pubDir, 'module-manifest.json'), 'utf8'));
  assert.equal(manifest.length, 14);
  for (const row of manifest) {
    const bytes = await fs.readFile(path.join(pubDir, 'modules', row.name));
    const hash = createHash('sha256').update(bytes).digest('hex');
    assert.equal(hash, row.sha256, `frozen Nafes module modified: ${row.name}`);
  }
  return {frozenVerified: manifest.length};
});

// =========================================================================
// BANK-05: "علوم خامس" Journey, 5 Intents, 172 Searches + Gen, 9-vs-20 Honesty, Imports & Drive Scope
// =========================================================================
await check('BANK-05.1', '"علوم خامس" end-to-end journey (intent -> search -> type/count selection -> verified 20/20 & single-type strictness)', async () => {
  const p = parseTeacherIntent('علوم خامس');
  assert.equal(p.grade, 'p5');
  assert.equal(p.subject, 'science');
  assert.equal(p.semester, null);
  assert.deepEqual(p.unknown, ['semester', 'edition']);
  assert.equal(p.next, 'resolve_semester');

  const hub = unifiedSearchHub('علوم خامس');
  assert.ok(hub.models.length > 0);
  assert.ok(hub.models.every(m => m.gradeId === 'p5' && m.subject === 'science'));

  // Teacher selects S1, final, count=20, mixed types
  const mixed = bankResponsePayload(collectCatalogBankResult({
    gradeId: 'p5', subjectId: 'science', examType: 'final', semester: 1, count: 20, types: ['mcq', 'true_false', 'short_answer'],
  }));
  assert.equal(mixed.matchedCount, 20);
  assert.equal(mixed.complete, true);
  assert.equal(mixed.deficit, 0);
  assert.equal(mixed.semesterStatus, SEMESTER_PROVEN);
  assert.ok(mixed.questions.every(q => ['mcq', 'true_false', 'short_answer'].includes(q.type)));
  assert.ok(mixed.questions.some(q => q.type === 'mcq') && mixed.questions.some(q => q.type === 'true_false') && mixed.questions.some(q => q.type === 'short_answer'));

  // Teacher selects true_false ONLY (must never leak mcq!)
  const tfOnly = bankResponsePayload(collectCatalogBankResult({
    gradeId: 'p5', subjectId: 'science', examType: 'final', semester: 1, count: 10, types: ['true_false'],
  }));
  assert.ok(tfOnly.matchedCount > 0);
  assert.ok(tfOnly.questions.every(q => q.type === 'true_false'), 'true_false-only request must never leak mcq');

  // Teacher selects fill_blank ONLY (must scan full 20-item pool rather than dropping >40-char answers after picking 10!)
  const fbOnly = bankResponsePayload(collectCatalogBankResult({
    mode: 'bank', gradeId: 'p5', subjectId: 'science', examType: 'final', semester: 1, count: 10, types: ['fill_blank'],
  }));
  assert.equal(fbOnly.matchedCount, 10, `fill_blank-only should scan full pool and return 10, got ${fbOnly.matchedCount}`);
  assert.ok(fbOnly.questions.every(q => q.type === 'fill_blank' && q.answerKey.length <= 40));
  return {hubModels: hub.models.length, mixedCount: mixed.matchedCount, tfOnlyCount: tfOnly.matchedCount, fbOnlyCount: fbOnly.matchedCount};
});

await check('BANK-05.2', '5 intent fixtures (passed raw q only) + 4 adversarial conflict cases', async () => {
  for (const tc of INTENT_TEST_CASES) {
    const got = parseTeacherIntent(tc.query);
    for (const [k, v] of Object.entries(tc.expected)) {
      assert.deepEqual(got[k], v, `${tc.id} field ${k}: expected ${JSON.stringify(v)}, got ${JSON.stringify(got[k])}`);
    }
  }
  for (const ac of INTENT_ADVERSARIAL_CONFLICTS) {
    const got = parseTeacherIntent(ac.query);
    assert.ok(got.conflict && got.conflict.field === ac.conflictField, `${ac.id} expected conflict on ${ac.conflictField}, got ${JSON.stringify(got.conflict)}`);
    assert.equal(got.next, 'resolve_conflict');
  }
  return {intentsPassed: INTENT_TEST_CASES.length, conflictsPassed: INTENT_ADVERSARIAL_CONFLICTS.length};
});

await check('BANK-05.3', '172 searches (86 legacy final+central queries × 2 surfaces + 86 × 2 semesters) & 83 available courses and 3 practice-only exclusions', async () => {
  // Reconstruct the 86 historical queries deterministically from the 72 legacy final + 14 legacy central base models
  const base86 = embedded.filter(m => m.source === 'wisaa_original_bank' && (m.examType === 'final' || m.examType === 'central') && m.id.endsWith('-1'));
  assert.equal(base86.length, 86, `expected 86 base final+central models, got ${base86.length}`);

  let surfaceSearches = 0, semesterSearches = 0, genRuns = 0, blockedCourses = 0, blockedTerms = 0;
  function expectTrainingOnly(result,description){
    assert.deepEqual(result.models,[],description);
    assert.equal(result.semesterVerified,false);
    assert.equal(result.coverageSufficient,false);
    assert.equal(result.practiceOnly,true);
    assert.equal(result.curriculumReview.certified,false);
    assert.match(result.noticeAr,/تدريب/);
  }
  for (const m of base86) {
    const etAr = m.examType === 'final' ? 'نهائي' : 'مركزي';
    const q = `${etAr} ${m.subjectAr} ${m.gradeAr}`;
    const rModels = unifiedSearchModels(q, {limit: 10});
    const rHub = unifiedSearchHub(q);
    surfaceSearches += 2;
    const pair=m.gradeId+'-'+m.subject;
    const practiceCourse=m.examType==='final' && ['s2-business','s3-business','s3-biology'].includes(pair);
    if(practiceCourse){
      expectTrainingOnly(rModels,q);
      expectTrainingOnly(rHub,q);
      blockedCourses++;
    } else {
      assert.ok(rModels.models.length > 0, `unifiedSearchModels empty for "${q}"`);
      // Two secondary subjects now rank their in-scope semester A form first.
      // Pin both surfaces to that exact model. Retired digital items must stay excluded.
      const firstId = m.id==='ws-s3-digital-final-1' ? 'ws-s3-digital-final-s1-a'
        : m.id==='ws-s3-reading-final-1' ? 'ws-s3-reading-final-s2-a' : m.id;
      if(m.id==='ws-s3-reading-final-1') for(const result of [rModels,rHub])
        assert.ok(result.models.every(hit=>!hit.id.startsWith('ws-s3-reading-final-s1-')), 'Term 1 reading has not been verified');
      assert.equal(rModels.models.some(hit => hit.id === m.id),m.id!=='ws-s3-digital-final-1','Unexpected legacy visibility: '+m.id);
      assert.equal(rModels.models[0].id, firstId, `unifiedSearchModels top1 mismatch for "${q}": got ${rModels.models[0].id}, expected ${firstId}`);
      assert.ok(rHub.models.length > 0 && rHub.models[0].id === firstId, `unifiedSearchHub top1 mismatch for "${q}"`);
  
      // Full bank generation from the search result (count=20, mcq)
      const gen = bankResponsePayload(collectCatalogBankResult({
        mode: 'bank', gradeId: rModels.models[0].gradeId, subjectId: rModels.models[0].subject, examType: rModels.models[0].examType, count: 20, types: ['mcq'],
      }));
      genRuns += 1;
      assert.ok(gen.matchedCount >= 9, `bank gen too small for ${m.id}: ${gen.matchedCount}`);
      assert.ok(gen.questions.every(x => x.gradeId === m.gradeId && x.subject === m.subject && x.examType === m.examType && x.type === 'mcq'));
  
    }
    // Semester-qualified searches (86 × 2 = 172)
    for (const [semNum, semTxt] of [[1, 'الفصل الأول'], [2, 'الفصل الثاني']]) {
      const sq = `${q} ${semTxt}`;
      const sr = unifiedSearchModels(sq, {limit: 10});
      semesterSearches += 1;
      for (const hit of sr.models) {
        assert.equal(hit.gradeId, m.gradeId, `grade leak in "${sq}"`);
        assert.equal(hit.subject, m.subject, `subject leak in "${sq}"`);
        assert.notEqual(semesterMatch(semesterInfo(hit), semNum), 'mismatch', `wrong-semester leak in "${sq}"`);
      }
      const isProvenCombo = m.examType === 'final';
      // Independent list of withheld periods. Do not derive this assertion
      // from curriculumReviewFor() since that is the behaviour under test.
      const annualWithoutTerm=['s1-biology-2','s1-critical-2','s3-digital-2','s3-reading-1'];
      const trainingOnly=practiceCourse || (isProvenCombo && (
        (semNum===2 && ['s2-chemistry','s3-chemistry'].includes(pair)) ||
        annualWithoutTerm.includes(pair+'-'+semNum)));
      if(trainingOnly){
        expectTrainingOnly(sr,sq);
        blockedTerms++;
      } else if (isProvenCombo) {
        assert.equal(sr.semesterVerified, true, `${sq} must be semesterVerified`);
        assert.equal(sr.semesterUnverified, false);
      } else {
        assert.equal(sr.semesterUnverified, true, `${sq} must stay honestly semesterUnverified`);
      }
    }
  }
  assert.equal(surfaceSearches, 172);
  assert.equal(semesterSearches, 172);
  assert.equal(blockedCourses,3);
  assert.equal(blockedTerms,11);
  // Critical thinking was added after the original 86-query set. Keep its
  // positive and negative controls separate from the frozen 172 searches.
  assert.equal(base86.some(m=>m.gradeId==='s1' && m.subject==='critical'),false);
  for(const search of [unifiedSearchModels,unifiedSearchHub]){
    const active=search('نهائي التفكير الناقد الأول ثانوي ف١');
    assert.equal(active.models[0].id,'ws-s1-critical-final-s1-a');
    assert.equal(active.semesterVerified,true);
    expectTrainingOnly(search('نهائي التفكير الناقد الأول ثانوي ف٢'),'critical-s1-2');
  }
  assert.equal(genRuns,83);
  return {base86: base86.length, surfaceSearches, semesterSearches, genRuns, blockedCourses, blockedTerms, additionalCriticalTerm:1};
});

await check('BANK-05.4', 'Never present a 9-question model as full match for a 20-question request (honest deficit & teacher options)', async () => {
  // Verify the old queries against the enlarged inventory. Then exercise the
  // original 9/18-vs-20 deficit checks on actual 9-item central simulations.
  for (const [query, pooled] of [['ابغى اختبار علوم رابع ف١ من ٢٠ سوال',20],
      ['اختبار نهائي علوم رابع من ٢٠ سؤال',49], ['نهائي لغتي خامس من ٢٠ سؤال',58]]) {
    const current = unifiedSearchHub(query);
    assert.equal(current.requestedCount, 20);
    assert.equal(current.bestSingleModelCount, 10);
    assert.equal(current.availableScopedItems, pooled);
    assert.equal(current.poolCountSufficient, true);
    assert.equal(current.singleModelFullMatch, false);
    assert.equal(current.countDeficit, 0);
    assert.ok(current.models.every(m => !m.matchesRequestedCount && m.countDeficit > 0));
  }
  // Case A: unverified semester of a single central simulation
  const unexpSem = unifiedSearchHub('اختبار مركزي رياضيات ثاني متوسط ف١ من ٢٠ سؤال');
  assert.equal(unexpSem.models[0].id, 'ws-m2-math-central-1');
  assert.equal(unexpSem.requestedCount, 20);
  assert.equal(unexpSem.singleModelFullMatch, false);
  assert.equal(unexpSem.poolCountSufficient, false);
  assert.equal(unexpSem.countDeficit, 20);
  assert.equal(unexpSem.coverageSufficient, false, 'warning must NEVER count as coverage success');
  assert.ok(unexpSem.countNoticeAr && unexpSem.countNoticeAr.length > 10);
  assert.ok(Array.isArray(unexpSem.teacherActionOptions) && unexpSem.teacherActionOptions.every(o => o.requiresTeacherApproval === true));
  for (const mod of unexpSem.models) {
    assert.equal(mod.matchesRequestedCount, false, `9-question model ${mod.id} must NOT claim full match for 20`);
    assert.ok(mod.countDeficit > 0);
  }

  // Case B: central simulation without semester + 20 questions (available 9, deficit 11)
  const unexpNoSem = unifiedSearchHub('اختبار مركزي رياضيات ثاني متوسط من ٢٠ سؤال');
  assert.equal(unexpNoSem.requestedCount, 20);
  assert.equal(unexpNoSem.bestSingleModelCount, 9);
  assert.equal(unexpNoSem.availableScopedItems, 9);
  assert.equal(unexpNoSem.countDeficit, 11);
  assert.equal(unexpNoSem.singleModelFullMatch, false);
  assert.equal(unexpNoSem.poolCountSufficient, false);
  assert.equal(unexpNoSem.coverageSufficient, false);

  // Case C: expanded proven combo (p5/english S1 has 2×10 = 20 proven items!)
  const expSem = unifiedSearchHub('ابغى اختبار انقليزي خامس ف١ من ٢٠ سوال');
  assert.equal(expSem.requestedCount, 20);
  assert.equal(expSem.semesterVerified, true);
  assert.equal(expSem.semesterUnverified, false);
  assert.equal(expSem.singleModelFullMatch, false, 'individual 10-item form is honestly not a single 20-item model');
  assert.equal(expSem.poolCountSufficient, true, 'paired S1 models together provide 20 proven items');
  assert.equal(expSem.availableScopedItems, 20);
  assert.equal(expSem.countDeficit, 0);
  assert.equal(expSem.coverageSufficient, true);
  // Case D: pooled 18-item central combo (2×9 legacy pair) with 20-question request — notice must state BOTH 9 single & 18 pooled with deficit 2 (no 9+2≠20 contradiction!)
  const pooled18 = unifiedSearchHub('مركزي لغتي ثالث متوسط من ٢٠ سؤال');
  assert.equal(pooled18.requestedCount, 20);
  assert.equal(pooled18.bestSingleModelCount, 9);
  assert.equal(pooled18.availableScopedItems, 18);
  assert.equal(pooled18.countDeficit, 2);
  assert.equal(pooled18.coverageSufficient, false);
  assert.ok(pooled18.countNoticeAr.includes('٩') && pooled18.countNoticeAr.includes('١٨') && pooled18.countNoticeAr.includes('٢'), `pooled notice must cite 9 single, 18 pooled & deficit 2: ${pooled18.countNoticeAr}`);
  return {unexpDeficit: unexpNoSem.countDeficit, expAvailable: expSem.availableScopedItems, pooled18NoticeOk: true};
});

await check('BANK-05.5', 'Sanitized imports (DOCX, plain text, CSV table, library PII strip, OCR/reference quarantine) & Drive least-privilege scope check', async () => {
  // 1. Word DOCX upload parser
  const docxBytes = buildArabicDocx({
    title: 'وثيقة تدريب اصطناعية',
    subtitle: 'بيئة اختبار',
    sections: [{heading: 'القسم الأول', paragraphs: ['سؤال تدريبي عن دورة الماء في الطبيعة']}],
  });
  const parsedDocx = await parseUploadedReportStructure({docxBytes});
  assert.ok(parsedDocx && parsedDocx.sections?.length >= 1, 'DOCX parser must extract sections');

  // 2. Plain text parser
  const parsedTxt = await parseUploadedReportStructure({rawText: 'عنوان تجريبي\nالفقرة الأولى للتدريب\nالفقرة الثانية للتقييم'});
  assert.ok(parsedTxt && parsedTxt.sections?.length >= 1);

  // 3. CSV / Table import (synthetic roster)
  const csvRes = parseGoogleFormsCsv(SYNTHETIC_FORMS_CSV, SYNTHETIC_IMPORT_ROSTER, {maxScore: 20});
  assert.equal(csvRes.matched.length, 2);
  assert.equal(csvRes.maxScore, 20);

  // 3b. Synthetic XLSX workbook import (previewWorkbook + analyzeNoorWorkbook)
  const enc = s => new TextEncoder().encode(s);
  const sheetXml = '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
    + '<row r="1"><c r="A1" t="inlineStr"><is><t>اسم الطالب</t></is></c><c r="B1" t="inlineStr"><is><t>الدرجة</t></is></c></row>'
    + '<row r="2"><c r="A2" t="inlineStr"><is><t>طالب تجريبي أول</t></is></c><c r="B2"><v>19</v></c></row>'
    + '<row r="3"><c r="A3" t="inlineStr"><is><t>طالب تجريبي ثانٍ</t></is></c><c r="B3"><v>14</v></c></row>'
    + '</sheetData></worksheet>';
  const wbXml = '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="5A" sheetId="1" r:id="rId1"/></sheets></workbook>';
  const relsXml = '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>';
  const xlsxBytes = buildZip([
    {name: 'xl/workbook.xml', content: enc(wbXml)},
    {name: 'xl/_rels/workbook.xml.rels', content: enc(relsXml)},
    {name: 'xl/worksheets/sheet1.xml', content: enc(sheetXml)},
  ]);
  const xlsxPrev = await previewWorkbook(xlsxBytes);
  assert.equal(xlsxPrev.sheets.length, 1);
  assert.equal(xlsxPrev.sheets[0].columns.confident, true);
  const noorRes = await analyzeNoorWorkbook(xlsxBytes, {maxScore: 20});
  assert.equal(noorRes.students.length, 2);

  // 4. Community library sanitization + libModel adaptation
  const san = sanitizeLibraryPayload({
    description: 'نموذج تجريبي للتواصل test.teacher@example.invalid أو 0551234567',
    questions: [{type: 'mcq', stem: 'ما ناتج 6 × 7؟', options: ['40', '42', '48', '36'], answerKey: '42', explanation: '6 × 7 = 42'}],
  }, {stripInternalFlags: true});
  const adapted = libModel({id: 'lib_0123456789abcdef0123456789abcdef', kind: 'form', title: 'نموذج اختباري', subject: 'الرياضيات', grade: 'الخامس ابتدائي', rights_note: 'أصلي'}, san.clean, 'p5', 'math');
  assert.equal(adapted.count, 1);

  // 5. Authorized reference preview: PDF multi-page + duplicate SHA + PII strip + OCR low confidence + tilted scan + missing image + quarantine
  const refOk = previewAuthorizedReference({
    sourceName: 'synthetic-curriculum-extract.pdf', sourceType: 'file', licenseStatus: 'authorised', edition: '1447',
    sha256: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    pages: [
      {page: 1, text: '1. ما وظيفة الجذور في النبات؟ تواصل 0550001111 أو syn@example.invalid', ocrConfidence: 0.94},
      {page: 2, text: '2. اذكر مثالًا على التكيف السلوكي.', ocrConfidence: 0.96},
    ],
  });
  assert.equal(refOk.ok, true);
  assert.equal(refOk.extractedItems.length, 2);
  assert.ok(refOk.piiStrippedCount >= 2, 'PII must be stripped from imported text');

  const refDup = previewAuthorizedReference({
    sourceName: 'synthetic-curriculum-extract.pdf', sourceType: 'file', licenseStatus: 'authorised', edition: '1447',
    sha256: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    existingHashes: ['aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'],
    pages: [{page: 1, text: '1. سؤال مكرر', ocrConfidence: 0.95}],
  });
  assert.ok(refDup.lowConfidenceFlags.some(f => f.code === 'duplicate_sha256'));

  const refLowOcr = previewAuthorizedReference({
    sourceName: 'صورة ممسوحة ضعيفة', sourceType: 'file', licenseStatus: 'authorised', edition: '1447',
    pages: [{page: 1, text: 'نص ضبابي', ocrConfidence: 0.42, skewDeg: 5}],
    items: [{stem: 'انظر إلى الشكل المجاور وأجب', type: 'short_answer'}],
  });
  assert.equal(refLowOcr.status, 'needs_review');
  const flagCodes = refLowOcr.lowConfidenceFlags.map(f => f.code);
  assert.ok(flagCodes.includes('unreadable_page') && flagCodes.includes('tilted_scan') && flagCodes.includes('missing_image_reference'));

  const refLeaked = previewAuthorizedReference({sourceName: 'ملف غير مرخص', sourceType: 'file', licenseStatus: 'leaked', rawText: '1. سؤال'});
  assert.equal(refLeaked.ok, false);
  assert.equal(refLeaked.status, 'quarantined');
  assert.equal(refLeaked.excludedFromRetrieval, true);

  // 6. Drive scope discipline check: folder-scoped Drive accepted, no product file requests whole-account Google Drive scope
  const refDriveScoped = previewAuthorizedReference({
    sourceName: 'مجلد مراجع مأذون', sourceType: 'drive', licenseStatus: 'authorised', permissionScope: 'folder:syn_folder_01', edition: '1447',
    pages: [{page: 1, text: '1. ما دورة الماء؟', ocrConfidence: 0.95}],
  });
  assert.equal(refDriveScoped.ok, true);
  const wisaaDir = path.join(root, 'cloudflare/published81/wisaa');
  const entries = await fs.readdir(wisaaDir, {withFileTypes: true});
  const broadDriveHits = [];
  for (const e of entries) {
    if (!e.isFile() || !/\.(?:mjs|js)$/.test(e.name)) continue;
    const src = await fs.readFile(path.join(wisaaDir, e.name), 'utf8');
    if (/googleapis\.com\/auth\/drive(?:\.readonly)?(?:['"\s&]|$)/.test(src)) broadDriveHits.push(e.name);
  }
  assert.deepEqual(broadDriveHits, [], `overly broad Drive OAuth scope found in: ${broadDriveHits.join(', ')}`);
  return {docxSections: parsedDocx.sections.length, csvMatched: csvRes.matched.length, xlsxStudents: noorRes.students.length, piiStripped: refOk.piiStrippedCount, broadDriveHits: 0};
});

// Optional: write detailed JSON evidence if --evidence-out=<path> is passed (outside git!)
const outArg = process.argv.find(a => a.startsWith('--evidence-out='));
if (outArg) {
  const outPath = outArg.slice('--evidence-out='.length);
  await fs.mkdir(path.dirname(outPath), {recursive: true});
  await fs.writeFile(outPath, JSON.stringify({
    generatedAt: new Date().toISOString(),
    summary: {total: results.length, passed: results.filter(r => r.pass).length, failed},
    results,
    inventoryScope: 'embedded V7 only. See BANK-04.COMBINED for current totals',
    inventory,
    matrixSummary: matrix?.summary,
    calls144: calls144.map(({combo, pair, sameIds}) => ({
      gradeId: combo.gradeId,
      subjectId: combo.subjectId,
      sameIds,
      s1: {count: pair[0].res.matchedCount, deficit: pair[0].res.deficit, complete: pair[0].res.complete, semesterStatus: pair[0].res.semesterStatus, semesterTag: pair[0].res.semesterTag, semesterUnverified: Boolean(pair[0].res.semesterUnverified), semesterMatchLabel: pair[0].res.semesterMatchLabel, unverifiedCandidatesCount: pair[0].res.unverifiedCandidatesCount, ids: pair[0].ids},
      s2: {count: pair[1].res.matchedCount, deficit: pair[1].res.deficit, complete: pair[1].res.complete, semesterStatus: pair[1].res.semesterStatus, semesterTag: pair[1].res.semesterTag, semesterUnverified: Boolean(pair[1].res.semesterUnverified), semesterMatchLabel: pair[1].res.semesterMatchLabel, unverifiedCandidatesCount: pair[1].res.unverifiedCandidatesCount, ids: pair[1].ids},
    })),
  }, null, 2), 'utf8');
}

console.log(`\nBANK V7 SUITE SUMMARY: ${results.filter(r => r.pass).length}/${results.length} PASS (failed=${failed})`);
if (failed > 0) process.exit(1);
