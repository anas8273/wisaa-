// Priority 3 / V7-Final Dedicated Regression Suite:
// Rights Quarantine Gate, Non-Auto-Promotion Rebuild, Sidecar Ledger,
// Idempotent B01 Draft-Space Double-Import, Review Fingerprint Invalidation & Negative Boundaries.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {
  CURRICULUM_REFERENCES,
  SEMESTER_PROVEN,
  SEMESTER_UNKNOWN,
  SEMESTER_STALE,
  SEMESTER_STALE_TAG,
  validateMapEntry,
  isQuarantinedDraft,
  buildSemesterIndex,
  semesterInfo,
  migrateModel,
  computeItemReviewFingerprint,
  computeItemReviewSha256,
  isReviewRecordValidForItem,
} from '../cloudflare/published81/wisaa/catalog-semester.mjs';
import {CATALOG_MODELS} from '../cloudflare/published81/wisaa/catalog-data.mjs';
import {
  MODELS,
  publicModel,
  collectCatalogBankResult,
  bankResponsePayload,
} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {computeBankInventory, buildCoverageMatrix} from '../cloudflare/published81/wisaa/catalog-coverage.mjs';
import {
  buildExpandedCatalog,
  importDraftBatchToSpace,
  assessModelQuarantine,
  auditHumanExpertClaim,
} from './build-wisaa-expanded-catalog.mjs';

const root = path.resolve(import.meta.dirname, '..');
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

async function resolveB01Source() {
  const argIdx = process.argv.indexOf('--b01');
  const candidates = [
    argIdx >= 0 ? process.argv[argIdx + 1] : null,
    process.env.WISAA_B01_PATH || null,
    'C:\\Users\\ANAS\\.gemini\\antigravity\\brain\\a5bff683-ccd7-4714-8350-8380fa51531e\\scratch\\Wisaa-Antigravity-Final\\B01\\Wisaa-V7-B01.json',
    path.resolve(root, '..', 'B01', 'Wisaa-V7-B01.json'),
  ].filter(Boolean);
  for (const p of candidates) {
    try {
      const raw = await fs.readFile(p);
      return {
        kind: 'real_file',
        filePath: p,
        sha256: createHash('sha256').update(raw).digest('hex'),
        batch: JSON.parse(raw.toString('utf8')),
      };
    } catch {
      // Try next candidate.
    }
  }
  // Clean CI fallback when external B01 scratch directory is absent.
  const mkItems = (prefix, gradeId, sem, ref) => Array.from({length: 10}, (_, i) => ({
    id: `${prefix}-q${i + 1}`,
    q: `سؤال تجريبي مستقل رقم ${i + 1} للنطاق ${prefix} لقياس مهارة حسابية؟`,
    o: [`${10 + i}`, `${20 + i}`, `${30 + i}`, `${40 + i}`],
    c: i % 4,
    e: `التحقق الحسابي للفقرة ${i + 1} يثبت صحة البديل المختار.`,
    s: `مهارة ${i + 1}`,
    h: `تلميح خاص بالسؤال ${i + 1} في ${prefix}.`,
    curriculumMeta: {gradeId, subject: 'math', semester: sem, edition: '1447', reference: ref, lessonAr: `درس ${i + 1}`, outcomeAr: `ناتج ${i + 1}`, rights: 'pending'},
    type: 'mcq',
    optionIds: ['opt_1', 'opt_2', 'opt_3', 'opt_4'],
    correctOptionId: `opt_${(i % 4) + 1}`,
    answerKey: `${(1 + (i % 4)) * 10 + i}`,
    bloom: 'apply',
    bloomAr: 'تطبيق',
    blueprintBloom: 'apply',
    points: 1,
    humanExpertVerified: false,
    isOfficialExam: false,
    reviewStatus: 'pending',
  }));
  const scopes = [
    ['p5', 1, 'moe-1447-p5-math-s1'],
    ['p5', 2, 'moe-1447-p5-math-s2'],
    ['p6', 1, 'moe-1447-p6-math-s1'],
    ['p6', 2, 'moe-1447-p6-math-s2'],
  ];
  const references = {};
  const models = [];
  for (const [g, s, r] of scopes) {
    references[r] = {id: r, titleAr: `رياضيات ${g} ف${s}`, issuer: 'دليل الخطط الدراسية المطورة — المنهج السعودي (١٤٤٧هـ)', edition: '1447', gradeId: g, semester: s, subject: 'math', retrievedAt: '2026-12-23', rights: 'pending', evidenceAr: 'فهرس تجريبي', evidenceType: 'contents_index', officialCopyCheckedByExpert: false};
    for (const v of ['a', 'b']) {
      const id = `ws-${g}-math-final-s${s}-${v}`;
      models.push({
        id, title: `مسودة ${id}`, track: 'general-ed', examType: 'final', gradeId: g, subject: 'math',
        unitAr: `وحدة ${g} ف${s}`, term: s, semester: s, edition: '1447', durationMin: 30,
        variantCode: v.toUpperCase(), proposedPairId: `pair-${g}-math-final-s${s}`,
        curriculumMeta: {gradeId: g, subject: 'math', semester: s, edition: '1447', reference: r, lessonAr: 'وحدة', outcomeAr: 'ناتج', rights: 'pending'},
        humanExpertVerified: false, reviewStatus: 'pending', items: mkItems(id, g, s, r),
      });
    }
  }
  const batch = {schemaVersion: 'wisaa.v7.candidate.1', batchId: 'W7-MATH-1447-SYNTH', status: 'review_only', productionEnabled: false, fullCoverageClaimed: false, humanExpertVerifiedCount: 0, rightsStatus: 'pending', references, models};
  return {kind: 'synthetic_fallback', filePath: null, sha256: createHash('sha256').update(JSON.stringify(batch)).digest('hex'), batch};
}

const b01 = await resolveB01Source();
const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'wisaa-rights-b01-v7-'));

try {
  // =========================================================================
  // RG-01: validateMapEntry, isQuarantinedDraft & semesterInfo strict gates
  // =========================================================================
  await check('RG-01', 'validateMapEntry rejects explicit pending/rejected/review_only/draft/productionEnabled:false even with allowlisted reference while preserving legacy compatibility', async () => {
    const base = {
      gradeId: 'p5', subject: 'science', semester: 1, edition: '1447',
      lessonAr: 'تجربة حقوق محلية', outcomeAr: 'يميز حالة الحقوق والمراجعة',
      modelId: 'ws-rg01-probe', reference: 'moe-1447-p5-science',
    };
    assert.equal(CURRICULUM_REFERENCES['moe-1447-p5-science'].rights, 'authorised');

    // Explicit non-authorised rights MUST fail even when reference is allowlisted
    for (const badRights of ['pending', 'rejected', 'leaked', 'draft', 'unverified', '', null, false]) {
      const v = validateMapEntry({...base, rights: badRights});
      assert.equal(v.ok, false, `rights=${JSON.stringify(badRights)} must fail even with allowlisted ref`);
      assert.ok(v.errors.includes('rights'), `rights=${JSON.stringify(badRights)} must report 'rights', got ${v.errors}`);
    }

    // Explicit authorised rights with allowlisted ref passes
    const vAuth = validateMapEntry({...base, rights: 'authorised'});
    assert.equal(vAuth.ok, true, `explicit authorised must pass, got ${vAuth.errors}`);

    // Legacy compatibility: omitted `rights` with allowlisted authorised ref passes
    const vLegacyOk = validateMapEntry({...base});
    assert.equal(vLegacyOk.ok, true, `legacy omitted rights with allowlisted ref must pass, got ${vLegacyOk.errors}`);

    // Legacy omitted `rights` with inline ref ALSO omitting rights MUST fail
    const vLegacyNoRefRights = validateMapEntry({
      ...base,
      reference: {titleAr: 'مرجع بدون حقوق', issuer: 'اختبار', retrievedAt: '2026-12-23'},
    });
    assert.equal(vLegacyNoRefRights.ok, false);
    assert.ok(vLegacyNoRefRights.errors.includes('rights'));

    // Item claims authorised, but inline reference itself is pending -> MUST fail
    const vPendingRef = validateMapEntry({
      ...base,
      rights: 'authorised',
      reference: {titleAr: 'مرجع معلق', issuer: 'اختبار', edition: '1447', retrievedAt: '2026-12-23', rights: 'pending'},
    });
    assert.equal(vPendingRef.ok, false);
    assert.ok(vPendingRef.errors.includes('rights'));

    // Explicit reviewStatus pending/rejected/draft/pending_review/reviewed (local HTML recommendation) MUST fail even with authorised rights + allowlisted ref
    for (const badRev of ['pending', 'rejected', 'draft', 'pending_review', 'review_only', 'needs_review', 'reviewed', '']) {
      const v = validateMapEntry({...base, rights: 'authorised', reviewStatus: badRev});
      assert.equal(v.ok, false, `reviewStatus=${JSON.stringify(badRev)} must fail`);
      assert.ok(v.errors.includes('review_status'));
    }

    // Explicit status review_only/draft/pending/rejected MUST fail
    for (const badSt of ['review_only', 'draft', 'pending', 'rejected', 'quarantined']) {
      const v = validateMapEntry({...base, rights: 'authorised', status: badSt});
      assert.equal(v.ok, false, `status=${badSt} must fail`);
      assert.ok(v.errors.includes('status_quarantined'));
    }

    // productionEnabled: false and draft: true MUST fail
    const vProdOff = validateMapEntry({...base, rights: 'authorised', productionEnabled: false});
    assert.equal(vProdOff.ok, false);
    assert.ok(vProdOff.errors.includes('not_production_enabled'));

    const vDraft = validateMapEntry({...base, rights: 'authorised', draft: true});
    assert.equal(vDraft.ok, false);
    assert.ok(vDraft.errors.includes('draft_quarantined'));

    // Batch-level rightsStatus: 'pending' MUST fail even if rights: 'authorised'
    const vBatchRights = validateMapEntry({...base, rights: 'authorised', rightsStatus: 'pending'});
    assert.equal(vBatchRights.ok, false);
    assert.ok(vBatchRights.errors.includes('rights'));

    // semesterInfo rejects quarantined model/item even when external index maps the modelId
    const idx = buildSemesterIndex([{...base, rights: 'authorised'}], {activeEdition: '1447'});
    const okModel = {id: 'ws-rg01-probe', gradeId: 'p5', subject: 'science'};
    assert.equal(semesterInfo(okModel, null, idx).status, SEMESTER_PROVEN);
    for (const qMod of [
      {...okModel, productionEnabled: false},
      {...okModel, draft: true},
      {...okModel, status: 'review_only'},
      {...okModel, reviewStatus: 'pending'},
      {...okModel, rights: 'pending'},
    ]) {
      assert.equal(isQuarantinedDraft(qMod), true);
      assert.equal(semesterInfo(qMod, null, idx).status, SEMESTER_UNKNOWN);
    }
    // Quarantined item inside non-quarantined model also returns UNKNOWN
    assert.equal(semesterInfo(okModel, 'i1', idx, {reviewStatus: 'pending'}).status, SEMESTER_UNKNOWN);
    return {blockedMatrixVerified: true};
  });

  // =========================================================================
  // RG-02: Rebuild never auto-promotes pending/rejected to authorised
  // =========================================================================
  await check('RG-02', 'buildExpandedCatalog preserves explicit rights in cm tuple and expandCm never hardcodes authorised', async () => {
    const res = await buildExpandedCatalog({dryRun: true, writeFiles: false});
    assert.equal(res.ok, true, `base catalog build failed: ${res.errors.join('; ')}`);
    assert.equal(res.models, 167);
    assert.equal(res.items, 1532);
    assert.equal(res.quarantinedModelsCount, 0);
    assert.equal(res.code.includes("rights: 'authorised'"), false, 'expandCm MUST NOT hardcode rights: authorised');
    assert.ok(res.code.includes("rights: c[5] ?? 'unknown'"), 'expandCm must read explicit c[5] with safe unknown fallback');

    // Load the generated module dynamically and verify runtime expansion
    const genPath = path.join(tmpRoot, 'rebuilt-catalog-expanded.mjs');
    await fs.writeFile(genPath, res.code, 'utf8');
    const mod = await import(pathToFileURL(genPath).href);
    const loaded = mod.loadExpandedCatalog();
    assert.equal(loaded.models.length, 167);
    const verifiedModels = loaded.models.filter(m => m.curriculumMeta);
    assert.equal(verifiedModels.length, 12);
    for (const vm of verifiedModels) {
      assert.equal(vm.curriculumMeta.rights, 'authorised');
      assert.equal(validateMapEntry({...vm.curriculumMeta, _inline: true}).ok, true);
    }
    // Verify a compact tuple with pending or omitted c[5] is NOT auto-promoted
    const expandCmSim = (c, gradeId, subject) => c ? {gradeId, subject, semester: c[0], edition: c[1], reference: c[2], lessonAr: c[3], outcomeAr: c[4], rights: c[5] ?? 'unknown'} : null;
    const tamperedPending = expandCmSim([1, '1447', 'moe-1447-p5-science', 'درس', 'ناتج', 'pending'], 'p5', 'science');
    const tamperedMissing = expandCmSim([1, '1447', 'moe-1447-p5-science', 'درس', 'ناتج'], 'p5', 'science');
    assert.equal(tamperedPending.rights, 'pending');
    assert.equal(tamperedMissing.rights, 'unknown');
    assert.equal(validateMapEntry({...tamperedPending, _inline: true}).ok, false);
    assert.equal(validateMapEntry({...tamperedMissing, _inline: true}).ok, false);
    return {rebuiltModels: loaded.models.length, verifiedModels: verifiedModels.length};
  });

  // =========================================================================
  // RG-03: Isolated B01 double-import -> 0 duplicates, 0 public additions, 0 leaks
  // =========================================================================
  let b01BuildRes;
  let draftSpaceDir;
  await check('RG-03', 'B01 double-import in isolated draft space + rebuild (even with B01 refs registered authorised) -> 0 duplicates, 0 public additions (6/144), 0 student leaks', async () => {
    draftSpaceDir = path.join(tmpRoot, 'b01-draft-space');
    const src = b01.filePath || b01.batch;
    const run1 = await importDraftBatchToSpace(src, draftSpaceDir);
    assert.equal(run1.ok, true, `B01 import #1 failed: ${run1.errors.join('; ')}`);
    assert.equal(run1.addedModels, 8);
    assert.equal(run1.addedItems, 80);
    assert.equal(run1.duplicateModelsSkipped, 0);
    assert.equal(run1.duplicateItemsSkipped, 0);
    assert.equal(run1.totalDraftModels, 8);
    assert.equal(run1.totalDraftItems, 80);
    assert.equal(run1.publicCatalogAdditions, 0);

    // Second import of the EXACT same B01 batch -> MUST be idempotent (0 duplicates added!)
    const run2 = await importDraftBatchToSpace(src, draftSpaceDir);
    assert.equal(run2.ok, true, `B01 import #2 failed: ${run2.errors.join('; ')}`);
    assert.equal(run2.addedModels, 0);
    assert.equal(run2.addedItems, 0);
    assert.equal(run2.updatedModels, 0);
    assert.equal(run2.updatedItems, 0);
    assert.equal(run2.duplicateModelsSkipped, 8);
    assert.equal(run2.duplicateItemsSkipped, 80);
    assert.equal(run2.totalDraftModels, 8);
    assert.equal(run2.totalDraftItems, 80);
    assert.equal(run2.publicCatalogAdditions, 0);

    // Even if all 4 B01 references are registered as 'authorised', B01 drafts MUST stay quarantined!
    const authorisedB01Refs = Object.fromEntries(
      Object.entries(b01.batch.references).map(([k, v]) => [k, {...v, rights: 'authorised'}])
    );

    b01BuildRes = await buildExpandedCatalog({
      draftSpaceDir,
      extraReferences: authorisedB01Refs,
      writeFiles: false,
      dryRun: true,
    });
    assert.equal(b01BuildRes.ok, true, `catalog build with B01 draft space failed: ${b01BuildRes.errors.join('; ')}`);
    assert.equal(b01BuildRes.models, 167, '0 B01 models may enter public catalog');
    assert.equal(b01BuildRes.items, 1532, '0 B01 items may enter public catalog');
    assert.equal(b01BuildRes.quarantinedModelsCount, 8);
    assert.equal(b01BuildRes.quarantinedItemsCount, 80);
    assert.equal(b01BuildRes.sidecar.summary.autoPromotedCount, 0);
    assert.equal(b01BuildRes.sidecar.summary.humanExpertVerifiedModels, 0);
    assert.equal(b01BuildRes.sidecar.summary.humanExpertVerifiedItems, 0);

    // Adversarial bypass check: pass B01 models directly via extraModels with authorised refs -> STILL quarantined!
    const directBypassRes = await buildExpandedCatalog({
      extraModels: b01.batch.models,
      extraReferences: authorisedB01Refs,
      writeFiles: false,
      dryRun: true,
    });
    assert.equal(directBypassRes.ok, true);
    assert.equal(directBypassRes.models, 167, 'direct extraModels injection of pending B01 MUST remain quarantined');
    assert.equal(directBypassRes.items, 1532);
    assert.equal(directBypassRes.quarantinedModelsCount, 8);
    assert.equal(directBypassRes.quarantinedItemsCount, 80);

    // Load rebuilt catalog module and prove 0 B01 items in student retrieval & 6/144 coverage unchanged!
    const genPath = path.join(tmpRoot, 'rebuilt-with-b01-quarantined.mjs');
    await fs.writeFile(genPath, b01BuildRes.code, 'utf8');
    const rebuiltMod = await import(pathToFileURL(genPath).href);
    const loaded = rebuiltMod.loadExpandedCatalog();
    const b01ModelIds = new Set(b01.batch.models.map(m => m.id));
    const b01ItemIds = new Set(b01.batch.models.flatMap(m => m.items.map(it => it.id)));
    assert.equal(loaded.models.some(m => b01ModelIds.has(m.id)), false, 'B01 model leaked into loadExpandedCatalog().models');
    assert.equal(Object.keys(loaded.items).some(id => b01ItemIds.has(id)), false, 'B01 item leaked into loadExpandedCatalog().items');

    const rebuiltAllModels = [
      ...CATALOG_MODELS.map(m => ({...m, examType: m.examType || 'nafes'})),
      ...loaded.models,
    ].map(m => migrateModel(m));
    assert.equal(rebuiltAllModels.length, 350);

    // Verify embedded 144-call coverage matrix remains 6/144 proven (3 S1 + 3 S2), 138 OPEN_GAP (0 B01 promotions),
    // while V8 offloaded default stays 144/144 proven with humanExpertApprovedTotal=0.
    const matrix = buildCoverageMatrix(rebuiltAllModels, {includeOffloaded: false});
    assert.equal(matrix.summary.provenComplete20S1Combos, 3);
    assert.equal(matrix.summary.provenComplete20S2Combos, 3);
    assert.equal(matrix.summary.openGapS1Combos, 69);
    assert.equal(matrix.summary.openGapS2Combos, 69);
    assert.equal(matrix.summary.humanExpertApprovedTotal, 0);
    const matrixV8 = buildCoverageMatrix(rebuiltAllModels);
    assert.equal(matrixV8.summary.provenComplete20S1Combos, 72);
    assert.equal(matrixV8.summary.provenComplete20S2Combos, 72);
    assert.equal(matrixV8.summary.humanExpertApprovedTotal, 0);

    // Student retrieval on all 4 B01 target scopes (strict + allowUnverifiedSemester) -> ZERO B01 leaks!
    for (const [gradeId, semester] of [['p5', 1], ['p5', 2], ['p6', 1], ['p6', 2]]) {
      const strictRes = bankResponsePayload(collectCatalogBankResult(
        {mode: 'bank', gradeId, subjectId: 'math', examType: 'final', count: 20, types: ['mcq'], semester},
        {models: rebuiltAllModels}
      ));
      assert.equal(strictRes.matchedCount, 0, `${gradeId}/math S${semester} must remain 0 proven before human approval`);
      assert.equal(strictRes.deficit, 20);
      assert.equal(strictRes.coverageSufficient, false);
      assert.equal(strictRes.semesterMatchLabel, null);

      const optInRes = bankResponsePayload(collectCatalogBankResult(
        {mode: 'bank', gradeId, subjectId: 'math', examType: 'final', count: 30, types: ['mcq'], semester, allowUnverifiedSemester: true},
        {models: rebuiltAllModels}
      ));
      assert.equal(optInRes.questions.some(q => b01ItemIds.has(q.catalogItemId) || b01ModelIds.has(q.modelId)), false, 'B01 leaked into opt-in student retrieval');
    }

    // Verify publicModel projection on all rebuilt models never exposes B01
    for (const m of rebuiltAllModels) {
      assert.equal(b01ModelIds.has(m.id), false);
      const pm = publicModel(m);
      assert.equal(pm.items.some(it => b01ItemIds.has(it.id)), false);
    }

    // Confirm original B01 file on disk was NEVER modified
    if (b01.filePath) {
      const afterSha = createHash('sha256').update(await fs.readFile(b01.filePath)).digest('hex');
      assert.equal(afterSha, b01.sha256, 'original B01 file must remain byte-identical');
    }
    return {b01Source: b01.kind, b01Sha256: b01.sha256, run1Added: run1.addedItems, run2DupSkipped: run2.duplicateItemsSkipped, baselineVerified: '6/144'};
  });

  // =========================================================================
  // RG-04: Sidecar ledger preserves bloom, evidence, optionIds, fingerprints
  // =========================================================================
  await check('RG-04', 'Linked sidecar ledger preserves bloom, bloomAr, evidence, optionIds, correctOptionId, reviewFingerprint/SHA-256, reviewStatus, humanExpertVerified & rights with 0 worker bytes', async () => {
    assert.equal(b01BuildRes.sidecar.workerBundleBytesAdded, 0);
    const draftSidecar = JSON.parse(await fs.readFile(path.join(draftSpaceDir, 'draft-sidecar.json'), 'utf8'));
    assert.equal(draftSidecar.publicCatalogAdditions, 0);
    assert.equal(draftSidecar.summary.draftModels, 8);
    assert.equal(draftSidecar.summary.draftItems, 80);
    assert.equal(draftSidecar.summary.humanExpertVerifiedCount, 0);

    for (const m of b01.batch.models) {
      for (const it of m.items) {
        const rec = b01BuildRes.sidecar.items[it.id];
        assert.ok(rec, `missing sidecar record for ${it.id}`);
        assert.equal(rec.publicAdmitted, false);
        assert.equal(rec.quarantined, true);
        assert.equal(rec.rights, 'pending');
        assert.equal(rec.reviewStatus, 'pending');
        assert.equal(rec.humanExpertVerified, false);
        assert.equal(rec.bloom, it.bloom);
        assert.equal(rec.bloomAr, it.bloomAr);
        assert.equal(rec.blueprintBloom, it.blueprintBloom);
        assert.deepEqual(rec.optionIds, it.optionIds);
        assert.equal(rec.correctOptionId, it.correctOptionId);
        assert.equal(rec.answerKey, it.answerKey);
        assert.ok(rec.evidence && rec.evidence.evidenceAr && rec.evidence.referenceId === it.curriculumMeta.reference);
        assert.equal(rec.reviewFingerprint, computeItemReviewFingerprint(it, m));
        assert.equal(rec.reviewSha256, await computeItemReviewSha256(it, m));
      }
    }
    // Public verified items are also indexed in sidecar with honest humanExpertVerified: false
    const pubSample = b01BuildRes.sidecar.items['ws-p5-science-final-s1-a-q1'];
    assert.ok(pubSample);
    assert.equal(pubSample.publicAdmitted, true);
    assert.equal(pubSample.quarantined, false);
    assert.equal(pubSample.rights, 'authorised');
    assert.equal(pubSample.humanExpertVerified, false);
    assert.ok(/^rfp_[a-f0-9]{32}_/.test(pubSample.reviewFingerprint));
    assert.ok(/^[a-f0-9]{64}$/.test(pubSample.reviewSha256));
    return {sidecarTotalItems: Object.keys(b01BuildRes.sidecar.items).length, b01Preserved: 80};
  });

  // =========================================================================
  // RG-05: Review fingerprint invalidation on every content/key/scope edit
  // =========================================================================
  await check('RG-05', 'Review fingerprint & SHA-256 invalidate prior review whenever stem, options, key, optionId, reference, edition, semester, hint, or explanation changes', async () => {
    const sampleModel = b01.batch.models[0];
    const orig = structuredClone(sampleModel.items[0]);
    const origFp = computeItemReviewFingerprint(orig, sampleModel);
    const origSha = await computeItemReviewSha256(orig, sampleModel);
    const priorReview = {
      reviewerId: 'sme-test-only',
      decision: 'approved',
      reviewFingerprint: origFp,
      reviewSha256: origSha,
    };

    assert.equal(isReviewRecordValidForItem(orig, priorReview, sampleModel).valid, true);
    assert.equal(isReviewRecordValidForItem(orig, {...priorReview, decision: 'pending'}, sampleModel).valid, false);
    assert.equal(isReviewRecordValidForItem(orig, {...priorReview, decision: 'rejected'}, sampleModel).valid, false);

    const mutations = [
      ['stem_change', it => { it.q = it.q + ' (صياغة معدّلة)'; }],
      ['option_text_change', it => { it.o = [...it.o]; it.o[0] = it.o[0] + '0'; }],
      ['option_reorder', it => { it.o = [...it.o].reverse(); }],
      ['option_ids_change', it => { it.optionIds = ['a1', 'a2', 'a3', 'a4']; }],
      ['answer_key_change', it => { it.c = (it.c + 1) % 4; it.answerKey = it.o[it.c]; it.correctOptionId = it.optionIds[it.c]; }],
      ['reference_change', it => { it.curriculumMeta = {...it.curriculumMeta, reference: 'moe-1447-p5-math-s2'}; }],
      ['edition_change', it => { it.curriculumMeta = {...it.curriculumMeta, edition: '1448'}; }],
      ['semester_change', it => { it.curriculumMeta = {...it.curriculumMeta, semester: 2}; }],
      ['hint_change', it => { it.h = 'تلميح بديل معدّل بعد المراجعة'; }],
      ['explanation_change', it => { it.e = 'تعليل معدّل بعد المراجعة.'; }],
    ];

    for (const [label, mutate] of mutations) {
      const copy = structuredClone(orig);
      mutate(copy);
      const newFp = computeItemReviewFingerprint(copy, sampleModel);
      const newSha = await computeItemReviewSha256(copy, sampleModel);
      assert.notEqual(newFp, origFp, `${label} must change reviewFingerprint`);
      assert.notEqual(newSha, origSha, `${label} must change reviewSha256`);
      const checkRes = isReviewRecordValidForItem(copy, priorReview, sampleModel);
      assert.equal(checkRes.valid, false, `${label} must invalidate prior review`);
      assert.equal(checkRes.reason, 'fingerprint_mismatch_content_changed');
    }

    // End-to-end draft-space re-import invalidation when an item's text/hint changes
    const storePath = path.join(draftSpaceDir, 'draft-store.json');
    const store = JSON.parse(await fs.readFile(storePath, 'utf8'));
    const targetItem = b01.batch.models[0].items[0];
    store.reviews[targetItem.id] = {
      reviewerId: 'synthetic-reviewer',
      decision: 'approved',
      reviewFingerprint: store.items[targetItem.id].reviewFingerprint,
      humanExpertVerified: false,
    };
    await fs.writeFile(storePath, JSON.stringify(store, null, 2), 'utf8');

    const editedBatch = structuredClone(b01.batch);
    editedBatch.models[0].items[0].h = 'تلميح منقّح لاختبار إبطال المراجعة السابقة.';
    const runEdit = await importDraftBatchToSpace(editedBatch, draftSpaceDir);
    assert.equal(runEdit.ok, true);
    assert.equal(runEdit.updatedItems, 1);
    assert.equal(runEdit.duplicateItemsSkipped, 79);
    assert.equal(runEdit.invalidatedReviews, 1);
    assert.equal(runEdit.publicCatalogAdditions, 0);
    const updatedStore = JSON.parse(await fs.readFile(storePath, 'utf8'));
    const invRec = updatedStore.reviews[targetItem.id];
    assert.equal(invRec.invalidated, true);
    assert.equal(invRec.decision, 'invalidated');
    assert.equal(invRec.reviewFingerprint, null);
    assert.equal(invRec.previousFingerprint, origFp);
    assert.equal(invRec.reviewStatus, 'pending');
    assert.equal(invRec.humanExpertVerified, false);
    assert.notEqual(updatedStore.items[targetItem.id].reviewFingerprint, origFp);

    // Zombie invalidated-review revival checks: even if edit is reverted back to original text,
    // an invalidated record or a record with decision:'approved' + reviewStatus:'pending' MUST NEVER validate!
    const zombieFromStore = isReviewRecordValidForItem(orig, invRec, sampleModel);
    assert.equal(zombieFromStore.valid, false);
    assert.equal(zombieFromStore.reason, 'review_invalidated');

    const zombieFlaggedWithStaleApproved = isReviewRecordValidForItem(orig, {...priorReview, invalidated: true}, sampleModel);
    assert.equal(zombieFlaggedWithStaleApproved.valid, false);
    assert.equal(zombieFlaggedWithStaleApproved.reason, 'review_invalidated');

    for (const maskedRec of [
      {...priorReview, decision: 'approved', reviewStatus: 'pending'},
      {...priorReview, decision: 'approved', reviewStatus: ''},
      {...priorReview, decision: 'approved', reviewStatus: null},
      {...priorReview, decision: 'approved', status: 'review_only'},
      {...priorReview, decision: 'approved', status: ''},
      {...priorReview, decision: 'approved', rights: 'pending'},
    ]) {
      const mRes = isReviewRecordValidForItem(orig, maskedRec, sampleModel);
      assert.equal(mRes.valid, false, `masked review ${JSON.stringify(maskedRec)} must fail`);
      assert.equal(mRes.reason, 'review_not_approved');
    }

    // auditHumanExpertClaim MUST reject zombie invalidated review even if humanExpertVerified:true is stamped
    const zErrs = [];
    const zombieClaim = auditHumanExpertClaim(
      {...orig, rights: 'authorised', reviewStatus: 'approved', curriculumMeta: {...orig.curriculumMeta, rights: 'authorised'}, humanExpertVerified: true, reviewRecord: {...priorReview, invalidated: true, humanExpertVerified: true}},
      'zombie-probe', zErrs, {item: orig, model: sampleModel}
    );
    assert.equal(zombieClaim, false);
    assert.ok(zErrs.some(e => e.includes('fake_human_expert_verified')));
    return {mutationsTested: mutations.length, draftReimportInvalidated: runEdit.invalidatedReviews, zombieBlocked: true};
  });

  // =========================================================================
  // RG-06: Negative boundary tests (semester: 3, edition: 1448, count: 30 / 20)
  // =========================================================================
  await check('RG-06', 'Negative boundaries: invalid semester:3, mismatched edition:1448, and count:30 with 20 available -> honest deficit:10', async () => {
    // 1. Invalid semester: 3 (and Arabic text) fails closed
    for (const badSem of [3, 'الفصل الثالث']) {
      const r3 = bankResponsePayload(collectCatalogBankResult({
        mode: 'bank', gradeId: 'p5', subjectId: 'science', examType: 'final', count: 20, types: ['mcq'], semester: badSem,
      }));
      assert.equal(r3.matchedCount, 0);
      assert.equal(r3.deficit, 20);
      assert.equal(r3.complete, false);
      assert.equal(r3.coverageSufficient, false);
      assert.equal(r3.unsupportedSemester, true);
      assert.equal(r3.semesterMatchLabel, null);
    }

    // 2. Mismatched edition: '1448' against 1447 items -> stale, 0 matched, never proven
    const rEd = bankResponsePayload(collectCatalogBankResult({
      mode: 'bank', gradeId: 'p5', subjectId: 'science', examType: 'final', count: 20, types: ['mcq'], semester: 1, activeEdition: '1448',
    }));
    assert.equal(rEd.matchedCount, 0);
    assert.equal(rEd.deficit, 20);
    assert.equal(rEd.complete, false);
    assert.equal(rEd.coverageSufficient, false);
    assert.equal(rEd.semesterStatus, SEMESTER_STALE);
    assert.equal(rEd.semesterTag, SEMESTER_STALE_TAG);
    assert.equal(rEd.staleCandidatesCount, 20);
    assert.equal(rEd.semesterMatchLabel, null);

    // validateMapEntry also refuses extrapolating a 1447 reference onto edition '1448'
    const vEdMismatch = validateMapEntry({
      modelId: 'ws-ed-probe', gradeId: 'p5', subject: 'science', semester: 1,
      edition: '1448', lessonAr: 'درس', outcomeAr: 'ناتج', reference: 'moe-1447-p5-science', rights: 'authorised',
    });
    assert.equal(vEdMismatch.ok, false);
    assert.ok(vEdMismatch.errors.includes('edition_reference_mismatch'));

    // 3. count: 30 with 20 proven items available -> returns 20 with honest deficit: 10
    for (const [gradeId, subjectId, semester] of [['p5', 'science', 1], ['p5', 'english', 2], ['m3', 'math', 1]]) {
      const r30 = bankResponsePayload(collectCatalogBankResult({
        mode: 'bank', gradeId, subjectId, examType: 'final', count: 30, types: ['mcq'], semester,
      }));
      assert.equal(r30.requestedCount, 30);
      assert.equal(r30.matchedCount, 20, `${gradeId}/${subjectId} S${semester} must return 20 available`);
      assert.equal(r30.deficit, 10, `${gradeId}/${subjectId} S${semester} must report honest deficit=10`);
      assert.equal(r30.complete, false);
      assert.equal(r30.isPartial, true);
      assert.equal(r30.coverageSufficient, false);
      assert.equal(r30.coverageGapStatus, 'PARTIAL');
      assert.equal(new Set(r30.questions.map(q => q.catalogItemId)).size, 20);
    }
    return {semester3Rejected: true, edition1448Rejected: true, count30Deficit10Verified: 3};
  });

  // =========================================================================
  // RG-07: Zero auto-approval / zero fake humanExpertVerified + CLI dry-run
  // =========================================================================
  await check('RG-07', 'Zero fake humanExpertVerified, option binding audit & CLI --draft-import --repeat 2 --dry-run end-to-end verification', async () => {
    // Live inventory reports 0 human expert approvals honestly
    const inv = computeBankInventory(MODELS, {includeNearDuplicates: false});
    assert.equal(inv.current.humanExpertApprovedModels, 0);
    assert.equal(inv.current.humanExpertApprovedItems, 0);

    // Fake humanExpertVerified=true on a draft model/item MUST be rejected
    const fakeApprovedBatch = structuredClone(b01.batch);
    fakeApprovedBatch.models[0].humanExpertVerified = true;
    fakeApprovedBatch.models[0].items[0].humanExpertVerified = true;
    const fakeRes = await buildExpandedCatalog({
      draftBatches: [fakeApprovedBatch],
      writeFiles: false,
      dryRun: true,
    });
    assert.equal(fakeRes.ok, false);
    assert.ok(fakeRes.errors.some(e => e.includes('fake_human_expert_verified')), `expected fake_human_expert_verified, got ${fakeRes.errors}`);

    // Mismatched correctOptionId / answerKey caught cleanly
    const badKeyBatch = structuredClone(b01.batch);
    badKeyBatch.models[0].items[0].correctOptionId = 'opt_1';
    badKeyBatch.models[0].items[0].answerKey = 'wrong_answer';
    const badKeyRes = await buildExpandedCatalog({
      draftBatches: [badKeyBatch],
      writeFiles: false,
      dryRun: true,
    });
    assert.equal(badKeyRes.ok, false);
    assert.ok(badKeyRes.errors.some(e => e.includes('correctOptionId')));
    assert.ok(badKeyRes.errors.some(e => e.includes('answerKey')));

    // CLI end-to-end test: --draft-import <file> --draft-space <tmp> --repeat 2 --dry-run
    const cliDraftSpace = path.join(tmpRoot, 'cli-draft-space');
    let cliInput = b01.filePath;
    if (!cliInput) {
      cliInput = path.join(tmpRoot, 'synthetic-b01.json');
      await fs.writeFile(cliInput, JSON.stringify(b01.batch, null, 2), 'utf8');
    }
    const cliOut = execFileSync(process.execPath, [
      path.join(root, 'scripts/build-wisaa-expanded-catalog.mjs'),
      '--draft-import', cliInput,
      '--draft-space', cliDraftSpace,
      '--repeat', '2',
      '--dry-run',
    ], {cwd: root, encoding: 'utf8'});
    const parsedCli = JSON.parse(cliOut);
    assert.equal(parsedCli.ok, true);
    assert.equal(parsedCli.importRuns.length, 2);
    assert.equal(parsedCli.importRuns[0].addedModels, 8);
    assert.equal(parsedCli.importRuns[0].addedItems, 80);
    assert.equal(parsedCli.importRuns[1].addedModels, 0);
    assert.equal(parsedCli.importRuns[1].addedItems, 0);
    assert.equal(parsedCli.importRuns[1].duplicateModelsSkipped, 8);
    assert.equal(parsedCli.importRuns[1].duplicateItemsSkipped, 80);
    assert.equal(parsedCli.catalogBuild.publicModels, 167);
    assert.equal(parsedCli.catalogBuild.publicItems, 1532);
    assert.equal(parsedCli.catalogBuild.quarantinedModelsCount, 8);
    assert.equal(parsedCli.catalogBuild.quarantinedItemsCount, 80);
    assert.equal(parsedCli.catalogBuild.sidecarSummary.humanExpertVerifiedItems, 0);
    return {fakeApprovedRejected: true, badKeyRejected: true, cliDoubleImportOk: true};
  });

  // =========================================================================
  // RG-08: Adversarial falsy-marker quarantine parity (isQuarantinedDraft == assessModelQuarantine)
  // =========================================================================
  await check('RG-08', 'Falsy quarantine markers (empty string / null on rights, rightsStatus, status, reviewStatus, batchMeta) ALWAYS quarantine in buildExpandedCatalog', async () => {
    const cleanModel = {
      id: 'ws-p5-science-falsy-probe',
      title: 'اختبار حراسة الحقول الفارغة',
      track: 'general-ed',
      examType: 'quiz',
      gradeId: 'p5',
      subject: 'science',
      unitAr: 'وحدة اختبار الحراسة',
      term: 1,
      durationMin: 20,
      items: Array.from({length: 8}, (_, i) => ({
        q: `سؤال اختبار حراسة الحقول الفارغة رقم ${i + 1} لقياس عدم تجاوز العزل؟`,
        o: [`خيار أ-${i}`, `خيار ب-${i}`, `خيار ج-${i}`, `خيار د-${i}`],
        c: [0, 2, 1, 3, 2, 0, 3, 1][i],
        e: `تعليل كافٍ للفقرة الاختبارية رقم ${i + 1}.`,
        s: `مهارة ${i + 1}`,
        h: `تلميح للفقرة ${i + 1}.`,
      })),
    };

    const falsyCases = [
      ['rights_empty', {rights: ''}],
      ['rights_null', {rights: null}],
      ['rightsStatus_empty', {rightsStatus: ''}],
      ['rightsStatus_null', {rightsStatus: null}],
      ['status_empty', {status: ''}],
      ['status_null', {status: null}],
      ['reviewStatus_empty', {reviewStatus: ''}],
      ['reviewStatus_null', {reviewStatus: null}],
    ];

    for (const [label, patch] of falsyCases) {
      const evilModel = {...cleanModel, ...patch};
      assert.equal(isQuarantinedDraft(evilModel), true, `${label}: isQuarantinedDraft must be true`);
      const qa = assessModelQuarantine(evilModel);
      assert.equal(qa.quarantined, true, `${label}: assessModelQuarantine must agree with isQuarantinedDraft`);
      assert.ok(qa.reasons.length > 0, `${label}: must record non-empty quarantine reasons`);

      const buildRes = await buildExpandedCatalog({
        extraModels: [evilModel],
        writeFiles: false,
        dryRun: true,
      });
      assert.equal(buildRes.ok, true, `${label}: build must succeed with quarantine, got ${buildRes.errors}`);
      assert.equal(buildRes.models, 167, `${label}: evilModel MUST NOT enter public catalog`);
      assert.equal(buildRes.quarantinedModelsCount, 1, `${label}: evilModel MUST be quarantined`);
    }

    // Falsy batchMeta marker even when status:'authorised' & productionEnabled:true
    const batchQa = assessModelQuarantine(cleanModel, {
      batchMeta: {rightsStatus: '', status: 'authorised', productionEnabled: true},
    });
    assert.equal(batchQa.quarantined, true);
    assert.ok(batchQa.reasons.length > 0);
    return {falsyCasesQuarantined: falsyCases.length, falsyBatchMetaQuarantined: true};
  });
} finally {
  await fs.rm(tmpRoot, {recursive: true, force: true});
}

console.log(`\nRIGHTS & B01 V7-FINAL SUITE SUMMARY: ${results.filter(r => r.pass).length}/${results.length} PASS (failed=${failed})`);
if (failed > 0) process.exit(1);
