// Stage 1 Verification Suite (AI-01..AI-07 + 25 AI Reference Cases + Export/Delivery Gates).
// Uses ONLY synthetic fixtures (fixtures/ai-v7/synthetic-batches.mjs). Never copies raw provider texts.
// Pass --live to ALSO execute a small bounded set of LIVE Gemini API calls (recorded separately from replay).
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {Miniflare} from 'miniflare';
import {parse} from 'acorn';
import {
  generateWisaaQuestions, normalizeGeneratedQuestions, buildQuestionPromptText,
  normalizeGenerationSpec, validateSpecBeforeProvider, validateQuestionItem,
  validateQuestionBatch, evaluateAssessmentReadiness, verifyMathItem,
  approveQuestionDraft, explainQuestionOnDemand, compareExamVariants,
  applyNaturalLanguageEdit, previewAuthorizedReference, SUPPORTED_TYPES_BY_CHANNEL,
} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {parseTeacherIntent} from '../cloudflare/published81/wisaa/wisaa-search-engine.mjs';
import {parseExternalAiResponse} from '../cloudflare/published81/wisaa/content-engine.mjs';
import {analyzeItemsAndSkills} from '../cloudflare/published81/wisaa/analytics-engine.mjs';
import {QUESTION_TYPE_SAMPLES} from '../cloudflare/published81/wisaa/question-samples.mjs';
import {MODELS as CATALOG_MODELS, fullItem as catalogFullItem, passageById} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {SYNTH_BATCHES, SOUND_ITEMS, UNSOUND_ITEMS} from './fixtures/ai-v7/synthetic-batches.mjs';

const root = path.resolve(import.meta.dirname, '..');

// Serve only real application-owned print assets from this canonical build.
// Keep the concurrent shared fixture's origin/method guards, without a new dependency.
async function printAssetFixture(request) {
  let url;
  try { url = new URL(typeof request === 'string' || request instanceof URL ? String(request) : request.url); }
  catch { return new Response('missing', {status: 404}); }
  const method = String(request?.method || 'GET').toUpperCase();
  if (url.origin==='https://assets.local' && method==='GET' && !url.username && !url.password &&
      /^\/__wisaa_private\/bank\/v8-1447h\/(?:[pms][1-6]-[a-z_]+|reserve18-[pms][1-6]|tf18-[pms][1-6])\.json$/.test(url.pathname)) {
    const bytes=await fs.readFile(path.join(root,'dist/public-draft/assets',url.pathname));
    return new Response(bytes,{headers:{'content-type':'application/json'}});
  }
  if (url.origin !== origin || url.username || url.password || !['GET', 'HEAD'].includes(method)) return new Response('missing', {status: 404});
  const pathname = url.pathname;
  const allowed = /^\/fonts\/noto-arabic-(?:400|700)\.ttf$/.test(pathname)
    || /^\/assets\/wisaa-visuals\/fonts\/noto-(?:naskh-arabic|sans-latin)-(?:400|700)\.ttf$/.test(pathname)
    || pathname === '/assets/wisaa-visuals/yamal-mark.png';
  if (!allowed) return new Response('missing', {status: 404});
  try {
    const bytes = await fs.readFile(path.join(root, 'dist/public-draft/assets', pathname));
    return new Response(method === 'HEAD' ? null : bytes, {headers: {
      'Content-Type': pathname.endsWith('.png') ? 'image/png' : 'font/ttf',
      'Content-Length': String(bytes.byteLength), 'Cache-Control': 'no-store',
    }});
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return new Response('missing', {status: 404});
    throw error;
  }
}
const liveMode = process.argv.includes('--live');
const hex = n => crypto.randomBytes(n).toString('hex');
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const dayMs = 86_400_000;

const checks = [];
async function runCheck(id, fn) {
  const t0 = Date.now();
  try {
    const info = await fn();
    checks.push({id, ok: true, ms: Date.now() - t0, ...(info ? {info} : {})});
    console.log('PASS', id, info ? JSON.stringify(info) : '');
  } catch (err) {
    checks.push({id, ok: false, ms: Date.now() - t0, error: err?.message || String(err)});
    console.error('FAIL', id, err);
  }
}

const harderMultiplication = {id:'hard-product',type:'mcq',difficulty:'hard',skillId:'الضرب',stem:'في كل صندوق ٢٦ قلمًا، فكم قلمًا في ١٩ صندوقًا متساويًا؟',options:['٤٩٤','٤٦٨','٥٢٠','٤٠٤'],answerKey:'٤٩٤',explanation:'٢٦ × ١٩ = ٤٩٤'};
const mkMcq = (n, subj = 'math') => subj === 'math'
  ? {type: 'mcq', stem: `ما ناتج ${n + 2} × 3؟`, options: [String((n + 2) * 3), String((n + 2) * 3 + 1), String((n + 2) * 3 - 1), String((n + 2) * 3 + 2)], answerKey: String((n + 2) * 3), explanation: `${n + 2} × 3 = ${(n + 2) * 3}`, skillId: 'الضرب'}
  : {type: 'mcq', stem: `سؤال علوم رقم ${n}: أي الأجزاء الآتية يصنع الغذاء في النبات (${n})؟`, options: ['الأوراق', 'الجذور', 'الساق', 'البذور'], answerKey: 'الأوراق', explanation: 'تصنع الأوراق الغذاء بعملية البناء الضوئي.', skillId: 'النبات'};

// ============================================================================
// AI-01: Provider Attribution, Latency, Channels & 3-Key Gemini Fallback
// ============================================================================
await runCheck('AI-01a provider telemetry: Workers AI mocked (never attributed to Gemini)', async () => {
  const r = await generateWisaaQuestions(
    {AI: {run: async () => ({response: {questions: [mkMcq(1), mkMcq(2)]}})}},
    {subject: 'رياضيات', grade: 'رابع ابتدائي', gradeId: 'p4', subjectId: 'math', count: 2, types: ['mcq']}
  );
  assert.equal(r.source, 'workers_ai');
  assert.equal(r.provider.used, 'workers_ai');
  assert.equal(r.provider.liveCallExecuted, true);
  assert.equal(r.provider.model, '@cf/google/gemma-4-26b-a4b-it');
  assert.ok(typeof r.provider.latencyMs === 'number' && r.provider.latencyMs >= 0);
  assert.equal(r.questions.length, 2);
  assert.equal(r.questions[0].sourceChannel, 'workers_ai');
  return {provider: r.provider.used, model: r.provider.model, latencyMs: r.provider.latencyMs};
});

await runCheck('AI-01b provider telemetry: Gemini 3-key automatic fallback on 429 + zero key leak', async () => {
  const origFetch = globalThis.fetch;
  const seenKeys = [];
  const fakeK1 = 'TEST_KEY_ALPHA_9991', fakeK2 = 'TEST_KEY_BETA_9992', fakeK3 = 'TEST_KEY_GAMMA_9993';
  globalThis.fetch = async (url, init) => {
    const k = init?.headers?.['x-goog-api-key'] || '';
    seenKeys.push(k);
    if (k === fakeK1) return new Response('RESOURCE_EXHAUSTED', {status: 429});
    if (k === fakeK2) return new Response('rate limit', {status: 429});
    return new Response(JSON.stringify({candidates: [{content: {parts: [{text: JSON.stringify({questions: [mkMcq(3), mkMcq(4)]})}]}}]}), {status: 200, headers: {'Content-Type': 'application/json'}});
  };
  try {
    const r = await generateWisaaQuestions(
      {GEMINI_API_KEY: fakeK1, GEMINI_API_KEY_2: fakeK2, GEMINI_API_KEY_3: fakeK3},
      {subject: 'رياضيات', grade: 'رابع ابتدائي', gradeId: 'p4', subjectId: 'math', count: 2, types: ['mcq']}
    );
    assert.deepEqual(seenKeys, [fakeK1, fakeK2, fakeK3]);
    assert.equal(r.source, 'gemini');
    assert.equal(r.provider.used, 'gemini');
    assert.equal(r.provider.attempts.length, 3);
    assert.equal(r.provider.attempts[0].status, 429);
    assert.equal(r.provider.attempts[2].status, 200);
    const serialized = JSON.stringify(r);
    assert.ok(!serialized.includes(fakeK1) && !serialized.includes(fakeK2) && !serialized.includes(fakeK3), 'API keys must never leak');
    return {attempts: r.provider.attempts.length, provider: r.provider.used};
  } finally {
    globalThis.fetch = origFetch;
  }
});

await runCheck('AI-01c channels: bank-only (zero AI calls) + hybrid (bank + AI deficit) + supportedTypesByChannel', async () => {
  let aiCalls = 0;
  const bankR = await generateWisaaQuestions(
    {AI: {run: async () => { aiCalls++; return {response: {questions: []}}; }}},
    {mode: 'bank', gradeId: 'p5', subjectId: 'science', examType: 'final', count: 5, types: ['mcq']}
  );
  assert.equal(aiCalls, 0, 'bank mode must never call AI');
  assert.equal(bankR.source, 'catalog_bank');
  assert.equal(bankR.provider.used, 'catalog_bank');
  assert.equal(bankR.provider.liveCallExecuted, false);

  // Embedded semester 1 science now has 28 items. Preserve the exact
  // 24-item request and add a second request with a four-item deficit.
  const previous = await generateWisaaQuestions(
    {AI: {run: async () => { aiCalls++; throw Error('unexpected provider call'); }}},
    {mode: 'hybrid', gradeId: 'p5', subjectId: 'science', semester: 1, subject: 'علوم', grade: 'خامس ابتدائي', examType: 'final', count: 24, types: ['mcq']}
  );
  assert.equal(previous.questions.length,24);
  assert.equal(aiCalls,0);
  assert.ok(previous.questions.every(q=>q.sourceChannel==='catalog_bank'));
  const hybridR = await generateWisaaQuestions(
    {AI: {run: async () => { aiCalls++; return {response: {questions: [mkMcq(10, 'science'), mkMcq(11, 'science'), mkMcq(12, 'science'), mkMcq(13, 'science')]}}; }}},
    {mode: 'hybrid', gradeId: 'p5', subjectId: 'science', semester: 1, subject: 'علوم', grade: 'خامس ابتدائي', examType: 'final', count: 32, types: ['mcq']}
  );
  assert.equal(hybridR.source, 'hybrid');
  assert.equal(hybridR.provider.used, 'hybrid');
  assert.ok(aiCalls >= 1, 'hybrid must call AI for bank deficit');
  assert.equal(hybridR.questions.length, 32, 'hybrid must combine 28 verified S1 bank items + 4 AI deficit items');
  assert.equal(hybridR.questions.filter(q=>q.sourceChannel==='catalog_bank').length,28);
  assert.equal(hybridR.questions.filter(q=>q.sourceChannel==='workers_ai').length,4);
  assert.ok(hybridR.questions.some(q => q.sourceChannel === 'catalog_bank'), 'hybrid must include bank items');
  assert.ok(hybridR.questions.some(q => q.sourceChannel === 'workers_ai'), 'hybrid must include AI items');
  assert.ok(SUPPORTED_TYPES_BY_CHANNEL.gemini.includes('mcq') && SUPPORTED_TYPES_BY_CHANNEL.catalog_bank.length === 25);
  return {bankCount: bankR.questions.length, hybridTotal: hybridR.questions.length, components: hybridR.provider.components};
});

// ============================================================================
// AI-02: Replay of 4 Synthetic Batches through Provider Boundary
// ============================================================================
await runCheck('AI-02 4 synthetic batches replayed: 0/4 complete, strict type enforcement, itemized rejects', async () => {
  let completeCount = 0;
  let exportReadyCount = 0;
  let wrongTypeAccepted = 0;
  const summary = [];
  for (const b of SYNTH_BATCHES) {
    let calls = 0;
    const res = await generateWisaaQuestions(
      {AI: {run: async () => { calls++; return {response: b.response}; }}},
      structuredClone(b.request)
    );
    assert.equal(res.source, 'workers_ai', `${b.id} must stay attributed to workers_ai, not masked by bank`);
    if (res.complete) completeCount++;
    if (res.exportReady) exportReadyCount++;
    for (const q of res.questions) {
      if (q.type !== 'mcq') wrongTypeAccepted++;
    }
    assert.equal(res.questions.length, b.expect.acceptedIdx.length, `${b.id} accepted count mismatch`);
    assert.ok(res.draft.rejected.length >= 2, `${b.id} must record rejected items with reasons`);
    assert.equal(res.draft.missingCount, b.request.count - res.questions.length);
    for (const [idxStr, expectedCodes] of Object.entries(b.expect.semanticRejects)) {
      const idx = Number(idxStr) + 1;
      const rej = res.draft.rejected.find(r => r.index === idx);
      assert.ok(rej, `${b.id} item #${idx} must be rejected`);
      assert.ok(expectedCodes.some(c => rej.reasonCodes.includes(c)), `${b.id} item #${idx} expected ${expectedCodes} got ${rej.reasonCodes}`);
    }
    summary.push({id: b.id, calls, accepted: res.questions.length, missing: res.draft.missingCount, rejected: res.draft.rejected.length});
  }
  assert.equal(completeCount, 0, '0/4 defective batches may be marked complete');
  assert.equal(exportReadyCount, 0, '0/4 defective batches may be marked exportReady');
  assert.equal(wrongTypeAccepted, 0, '0 non-MCQ items may pass an MCQ-only request');
  return summary;
});

// ============================================================================
// AI-03: Math Wrong-Key Rejection (NO re-key!), Semantic Checks & Zero False Positives
// ============================================================================
await runCheck('AI-03a divide-by-5 & divide-by-2 wrong-key rejected (never re-keyed) + all unsound items rejected', async () => {
  // Divide-by-5 with options 10,15,20,25 (0 missing): MUST be rejected, never re-keyed!
  const div5 = {type: 'mcq', stem: 'ما العدد الذي إذا قسمناه على 5 كان الناتج العدد نفسه؟', options: ['10', '15', '20', '25'], answerKey: '20', explanation: ''};
  const r5 = validateQuestionItem(div5, normalizeGenerationSpec({subjectId: 'math', types: ['mcq'], count: 1}));
  assert.equal(r5.valid, false);
  assert.ok(r5.semanticErrors.includes('no_correct_option') && r5.semanticErrors.includes('wrong_key'));
  assert.equal(normalizeGeneratedQuestions([div5], 'math', 1, {subjectId: 'math', types: ['mcq']}).length, 0);

  // Even when the right answer IS among options, wrong answerKey MUST be REJECTED (NOT silently re-keyed!)
  const wrongButPresent = {type: 'mcq', stem: 'ما ناتج 12 × 4؟', options: ['44', '48', '52', '46'], answerKey: '44', explanation: ''};
  const rw = validateQuestionItem(wrongButPresent, normalizeGenerationSpec({subjectId: 'math', types: ['mcq'], count: 1}));
  assert.equal(rw.valid, false, 'wrong answerKey must be rejected, not re-keyed to 48');
  assert.ok(rw.semanticErrors.includes('wrong_key'));

  // Additional independent math checks: division by zero, inequality TF, linear division,
  // both-sides linear, k - x, -x, a*x / d = c, substitution hypothesis, compound % word problem, power/var explanations
  const mSp = normalizeGenerationSpec({subjectId: 'math', types: ['mcq'], count: 1});
  assert.equal(validateQuestionItem({type: 'mcq', stem: 'ما ناتج 10 ÷ 0؟', options: ['0', '10', '1', '100'], answerKey: '0'}, mSp).valid, false);
  assert.equal(validateQuestionItem({type: 'true_false', stem: '5 × 4 > 25', options: ['صواب', 'خطأ'], answerKey: 'صواب'}, normalizeGenerationSpec({subjectId: 'math', types: ['true_false'], count: 1})).valid, false);
  assert.equal(validateQuestionItem({type: 'mcq', stem: 'إذا كان س ÷ 3 = 5 فما قيمة س؟', options: ['15', '8', '2', '10'], answerKey: '15'}, mSp).valid, true);
  assert.equal(validateQuestionItem({type: 'mcq', stem: 'إذا كان س ÷ 3 = 5 فما قيمة س؟', options: ['15', '8', '2', '10'], answerKey: '8'}, mSp).valid, false);
  assert.equal(validateQuestionItem({type: 'mcq', stem: 'ما حل المعادلة: 5س + 4 = 2س + 19؟', options: ['5', '4', '6', '3'], answerKey: '5'}, mSp).valid, true);
  assert.equal(validateQuestionItem({type: 'mcq', stem: 'ما حل المعادلة: 5س + 4 = 2س + 19؟', options: ['5', '4', '6', '3'], answerKey: '4'}, mSp).valid, false);
  assert.equal(validateQuestionItem({type: 'mcq', stem: 'ما قيمة س في المعادلة: 10 - س = 4؟', options: ['6', '4', '14', '5'], answerKey: '6'}, mSp).valid, true);
  assert.equal(validateQuestionItem({type: 'mcq', stem: 'ما قيمة س في المعادلة: 10 - س = 4؟', options: ['6', '4', '14', '5'], answerKey: '4'}, mSp).valid, false);
  assert.equal(validateQuestionItem({type: 'mcq', stem: 'ما قيمة س في المعادلة: -س + 5 = 2؟', options: ['3', '-3', '7', '-7'], answerKey: '3'}, mSp).valid, true);
  assert.equal(validateQuestionItem({type: 'mcq', stem: 'ما قيمة س في المعادلة: 2س ÷ 3 = 4؟', options: ['6', '12', '2', '8'], answerKey: '6'}, mSp).valid, true);
  assert.equal(validateQuestionItem({type: 'mcq', stem: 'إذا كانت س = 3 فما قيمة س² + 2 × 3؟', options: ['15', '9', '12', '18'], answerKey: '15', explanation: 'بالتعويض: س² + 2 × 3 = 15.'}, mSp).valid, true);
  assert.equal(validateQuestionItem({type: 'mcq', stem: 'إذا كانت س = 3 فما قيمة س² + 2 × 3؟', options: ['15', '9', '12', '18'], answerKey: '9'}, mSp).valid, false);
  assert.equal(validateQuestionItem({type: 'mcq', stem: 'ارتفع سعر كتاب بنسبة 20% من 100 ريال، فكم يصبح السعر الجديد بالريال؟', options: ['120', '20', '80', '110'], answerKey: '120'}, mSp).valid, true);
  assert.equal(validateQuestionItem({type: 'mcq', stem: 'ما ناتج 2^3 + 1؟', options: ['9', '7', '8', '10'], answerKey: '9', explanation: 'بالتبسيط: 2^3 + 1 = 9.'}, mSp).valid, true);
  assert.equal(validateQuestionItem({type: 'mcq', stem: 'ما ناتج 2^3 + 1؟', options: ['9', '7', '8', '10'], answerKey: '9', explanation: 'بالتبسيط: 2^3 + 1 = 10.'}, mSp).valid, false);

  // All 12 new UNSOUND_ITEMS rejected with expected codes
  for (const u of UNSOUND_ITEMS) {
    const sp = normalizeGenerationSpec({...u.ctx, types: [u.item.type], count: 1});
    const res = validateQuestionItem(u.item, sp, {strict: true});
    assert.equal(res.valid, false, `Unsound item should be rejected: ${u.item.stem}`);
    assert.ok(u.codes.some(c => res.criticalErrors.includes(c)), `Expected one of ${u.codes} for "${u.item.stem}", got ${res.criticalErrors}`);
  }
  return {unsoundRejected: `${UNSOUND_ITEMS.length}/${UNSOUND_ITEMS.length}`};
});

await runCheck('AI-03b all 15 sound new items ACCEPTED + all 25 QUESTION_TYPE_SAMPLES pass export gate', async () => {
  for (const s of SOUND_ITEMS) {
    const sp = normalizeGenerationSpec({...s.ctx, types: [s.item.type], count: 1});
    // A private prompt is not a student-visible reading passage.
    let item=s.item;
    if (s.ctx.sourceText && /in the passage/i.test(s.item.stem)) {
      assert.ok(validateQuestionItem(item,sp,{strict:true}).criticalErrors.includes('missing_stimulus'));
      item={...item,passage:s.ctx.sourceText};
    }
    const res = validateQuestionItem(item, sp, {strict: true});
    assert.equal(res.valid, true, `Sound item falsely rejected: ${s.item.stem} -> ${res.criticalErrors}`);
  }
  const qts = evaluateAssessmentReadiness(QUESTION_TYPE_SAMPLES);
  assert.equal(qts.criticalErrors.length, 0, `Official samples had critical errors: ${JSON.stringify(qts.criticalErrors)}`);
  return {soundAccepted: `${SOUND_ITEMS.length}/${SOUND_ITEMS.length}`, officialSamplesClean: `${QUESTION_TYPE_SAMPLES.length}/${QUESTION_TYPE_SAMPLES.length}`};
});

await runCheck('AI-03c full catalog sweep (0 false positives across all 3,194 catalog items + sign/case/remainder/inline-passage edge cases)', async () => {
  // Explicit verifier R2 edge cases (distinct signs, operators, genetics case, strict fraction equiv, remainder & thousands sep, Scratch sprite)
  const mSp = normalizeGenerationSpec({subjectId: 'math', types: ['mcq'], count: 1});
  assert.equal(validateQuestionItem({type: 'mcq', stem: 'ما مجموعة حل المعادلة |س| = 3؟', options: ['{3}', '{-3}', '{3, -3}', '{0}'], answerKey: '{3, -3}'}, mSp).valid, true);
  assert.equal(validateQuestionItem({type: 'mcq', stem: 'قارن بين الكسرين 3/8 و 5/8.', options: ['3/8 > 5/8', '3/8 = 5/8', '3/8 < 5/8', 'لا يمكن المقارنة'], answerKey: '3/8 < 5/8'}, mSp).valid, true);
  assert.equal(validateQuestionItem({type: 'mcq', stem: 'أي تركيب وراثي يمثل صفة نقية سائدة؟', options: ['AA', 'Aa', 'aa', 'aA'], answerKey: 'AA'}, normalizeGenerationSpec({subjectId: 'science', types: ['mcq'], count: 1})).valid, true);
  assert.equal(validateQuestionItem({type: 'mcq', stem: 'ما الكسر المكافئ؟', options: ['4/6', '2/3', '1/2', '3/4'], answerKey: '2/3'}, mSp, {strict: true}).criticalErrors.includes('duplicate_options'), true);
  assert.equal(validateQuestionItem({type: 'mcq', stem: 'حوّل 11/4 إلى عدد كسري.', options: ['2 و1/4', '2 و3/4', '3 و1/4', '4 و1/11'], answerKey: '2 و3/4', explanation: '11 ÷ 4 = 2 والباقي 3.'}, mSp).valid, true);
  assert.equal(validateQuestionItem({type: 'mcq', stem: 'قدّر مجموع 398 + 604 لأقرب مئة.', options: ['٩٠٠', '١٬٠٠٠', '١٬١٠٠', '١٬٢٠٠'], answerKey: '١٬٠٠٠', explanation: '٤٠٠ + ٦٠٠ = ١٬٠٠٠.'}, mSp).valid, true);
  assert.equal(validateQuestionItem({type: 'mcq', stem: 'في بيئة البرمجة باللبنات (Scratch)، ما اسم الشخصية التي تنفّذ الأوامر؟', options: ['المجلد', 'الشريحة', 'الكائن (Sprite)', 'الجدول'], answerKey: 'الكائن (Sprite)'}, normalizeGenerationSpec({subjectId: 'digital', types: ['mcq'], count: 1})).valid, true);

  let total = 0;
  const failures = [];
  for (const m of CATALOG_MODELS) {
    const ctx = {subjectId: m.subject, gradeId: m.gradeId, language: m.subject === 'english' || m.subject === 'step_en' ? 'en' : ''};
    for (const id of (m.items || [])) {
      const it = catalogFullItem(id, m);
      if (!it) continue;
      total++;
      const opts = Array.isArray(it.o) ? it.o : (Array.isArray(it.options) ? it.options : []);
      const baseQ = {
        id: it.id || id, type: it.type || 'mcq', stem: it.q || it.stem || '', options: opts,
        explanation: it.e || it.explanation || '',
        passage: it.passage || (it.p ? passageById(it.p) : null),
        passageId: it.p || it.passageId || null,
        img: it.img || null, media: it.media || null,
      };
      const rIdx = validateQuestionItem({...baseQ, answerKey: Number.isInteger(it.c) ? it.c : it.answerKey}, ctx, {strict: false});
      if (!rIdx.valid) failures.push({mode: 'idx', id: baseQ.id, errs: rIdx.criticalErrors});
      if (Number.isInteger(it.c) && opts[it.c] !== undefined) {
        const rStr = validateQuestionItem({...baseQ, answerKey: opts[it.c]}, ctx, {strict: false});
        if (!rStr.valid) failures.push({mode: 'str', id: baseQ.id, errs: rStr.criticalErrors});
      }
    }
  }
  assert.equal(failures.length, 0, `Catalog sweep had ${failures.length} false positives (first 5): ${JSON.stringify(failures.slice(0, 5))}`);
  return {catalogItemsSwept: total, falsePositives: 0};
});

// ============================================================================
// AI-04: Unified Spec, 40 points != 40 questions, Cap 30 Linked Batches vs Explicit Deficit
// ============================================================================
await runCheck('AI-04a unified spec carries all required fields + 40 points != 40 questions', async () => {
  const fullReq = {
    stage: 'primary', grade: 'خامس ابتدائي', gradeId: 'p5', subject: 'علوم', subjectId: 'science',
    courseId: 'SCI-P5-1448', semester: 1, period: 2, edition: '1448', track: 'general-ed',
    unitId: 'u3', unit: 'الطاقة', lessonId: 'l2', lesson: 'الصوت والضوء', skillId: 'تفسير انتقال الضوء',
    topic: 'الضوء', examType: 'final', sourceMode: 'workers_ai', passages: [{id: 'p1', text: 'ينتقل الضوء في خطوط مستقيمة بسرعة كبيرة.'}],
    media: [{id: 'm1', type: 'image', src: '/assets/light.svg', alt: 'شعاع ضوئي'}],
    formCount: 2, types: ['mcq', 'true_false'], typeQuotas: {mcq: 12, true_false: 8},
    difficultyMix: {easy: 30, medium: 50, hard: 20}, cognitiveLevels: ['remember', 'understand', 'apply'],
    totalPoints: 40, durationMinutes: 45, language: 'ar', accommodations: ['large_print', 'extra_time'],
  };
  const sp = normalizeGenerationSpec(fullReq);
  assert.equal(sp.specVersion, 'wisaa.spec.v1');
  assert.equal(sp.courseId, 'SCI-P5-1448');
  assert.equal(sp.semester, 1);
  assert.equal(sp.period, 2);
  assert.equal(sp.edition, '1448');
  assert.equal(sp.totalPoints, 40);
  assert.equal(sp.requestedCount, 20, 'quotaSum=20 with 40 points -> 20 questions @ 2 pts');
  assert.equal(sp.pointsPerQuestion, 2);
  assert.deepEqual(sp.accommodations, ['large_print', 'extra_time']);

  // 40 points with NO count and NO typeQuotas MUST NOT default to 40 questions!
  const ptsOnly = normalizeGenerationSpec({subjectId: 'science', gradeId: 'p5', examType: 'final', totalPoints: 40});
  assert.equal(ptsOnly.totalPoints, 40);
  assert.notEqual(ptsOnly.requestedCount, 40, '40 points must NEVER be substituted with 40 questions');
  assert.ok(ptsOnly.assumptions.some(a => a.reason === 'totalPoints_not_question_count'));
  // Semester shorthand ف١ / ف2 parsed cleanly (while ف4 rejected)
  assert.equal(normalizeGenerationSpec({subjectId: 'science', gradeId: 'p5', semester: 'ف١', count: 3}).semester, 1);
  assert.equal(normalizeGenerationSpec({subjectId: 'science', gradeId: 'p5', semester: 'ف2', count: 3}).semester, 2);
  assert.equal(validateSpecBeforeProvider(normalizeGenerationSpec({subjectId: 'science', gradeId: 'p5', semester: 'ف4', count: 3})).conflict, 'invalid_semester');
  return {specHash: sp.specHash, pts40Count: ptsOnly.requestedCount, ptsPerQ: ptsOnly.pointsPerQuestion};
});

await runCheck('AI-04b cap 30: linked batches (>30) with dedup + explicit deficit when allowLinkedBatches=false', async () => {
  // Linked batches for 40 questions -> 2 batches (30 + 10) sharing one batchGroupId, zero duplicates
  let idx = 1;
  let calls = 0;
  const linkedR = await generateWisaaQuestions(
    {AI: {run: async (_m, o) => {
      calls++;
      const want = /بالضبط\s+(\d+)/.exec(o.messages[1].content)?.[1] || 30;
      const qs = Array.from({length: Number(want)}, () => mkMcq(idx++, 'math'));
      return {response: {questions: qs}};
    }}},
    {subject: 'رياضيات', grade: 'رابع ابتدائي', gradeId: 'p4', subjectId: 'math', count: 40, types: ['mcq'], totalPoints: 40}
  );
  assert.equal(calls, 2);
  assert.ok(linkedR.batchGroupId);
  assert.equal(linkedR.linkedBatches.length, 2);
  assert.equal(linkedR.requestedCount, 40);
  assert.equal(linkedR.questions.length, 40);
  assert.equal(linkedR.deficit, 0);
  assert.equal(new Set(linkedR.questions.map(q => q.stem)).size, 40);

  // Disabling linked batches -> caps at 30 AND explicitly reports deficit=10, capExceeded=true, complete=false (never silent shrink!)
  let singleCalls = 0;
  const capR = await generateWisaaQuestions(
    {AI: {run: async () => { singleCalls++; return {response: {questions: Array.from({length: 30}, (_, i) => mkMcq(100 + i, 'math'))}}; }}},
    {subject: 'رياضيات', grade: 'رابع ابتدائي', gradeId: 'p4', subjectId: 'math', count: 40, types: ['mcq'], allowLinkedBatches: false}
  );
  assert.equal(singleCalls, 1);
  assert.equal(capR.requestedCount, 40, 'must NOT silently shrink requestedCount to 30');
  assert.equal(capR.questions.length, 30);
  assert.equal(capR.deficit, 10);
  assert.equal(capR.capExceeded, true);
  assert.equal(capR.complete, false);
  assert.equal(capR.exportReady, false);
  return {linkedCalls: calls, linkedTotal: linkedR.questions.length, capDeficit: capR.deficit};
});

// ============================================================================
// AI-05: Single-Constraint Change Tests + Pre-Provider Conflict Rejection + Clarification
// ============================================================================
await runCheck('AI-05a single-constraint change alters prompt & specHash (semester, unit, examType, totalPoints, types, combined)', async () => {
  const base = {subject: 'علوم', grade: 'خامس ابتدائي', gradeId: 'p5', subjectId: 'science', topic: 'الطاقة', count: 4, types: ['mcq'], semester: 1, unitId: 'u1', examType: 'final', totalPoints: 10};
  const capturePrompt = async req => {
    let seen = '';
    await generateWisaaQuestions({AI: {run: async (_m, o) => { seen = o.messages[1].content; return {response: {questions: []}}; }}}, req);
    return {prompt: seen, hash: normalizeGenerationSpec(req).specHash};
  };
  const pBase = await capturePrompt(base);
  const cases = {
    semester: {...base, semester: 2},
    unitId: {...base, unitId: 'u2'},
    examType: {...base, examType: 'diagnostic'},
    totalPoints: {...base, totalPoints: 40},
    types: {...base, types: ['mcq', 'true_false']},
    combined: {...base, semester: 2, unitId: 'u2', examType: 'diagnostic', totalPoints: 40},
  };
  const diffs = {};
  for (const [k, req] of Object.entries(cases)) {
    const p = await capturePrompt(req);
    assert.notEqual(p.prompt, pBase.prompt, `Changing ${k} alone MUST change provider prompt`);
    assert.notEqual(p.hash, pBase.hash, `Changing ${k} alone MUST change specHash`);
    diffs[k] = true;
  }
  return diffs;
});

await runCheck('AI-05b pre-provider conflict rejection + single clarification on essential ambiguity (0 AI calls)', async () => {
  let calls = 0;
  const mockEnv = {AI: {run: async () => { calls++; return {response: {questions: []}}; }}};
  const conflicts = [
    {req: {subjectId: 'chemistry', gradeId: 'p5', count: 5}, expect: 'subject_grade_conflict'},
    {req: {stage: 'primary', gradeId: 's2', subjectId: 'math', count: 5}, expect: 'stage_grade_conflict'},
    {req: {subjectId: 'math', gradeId: 'p5', count: 5, types: ['mcq'], typeQuotas: {mcq: 4, true_false: 3}}, expect: 'type_quota_exceeds_count'},
    {req: {subjectId: 'math', gradeId: 'p5', count: 5, totalPoints: -10}, expect: 'invalid_total_points'},
    {req: {subjectId: 'islamic', gradeId: 'p5', count: 5, language: 'en'}, expect: 'language_subject_conflict'},
    {req: {subjectId: 'science', gradeId: 'p5', count: 5, semester: 99}, expect: 'invalid_semester'},
  ];
  for (const c of conflicts) {
    const r = await generateWisaaQuestions(mockEnv, c.req);
    assert.equal(r.source, 'conflict', `Expected conflict for ${c.expect}`);
    assert.equal(r.conflict, c.expect);
    assert.equal(r.exportReady, false);
  }
  const ambig = await generateWisaaQuestions(mockEnv, {count: 5});
  assert.equal(ambig.source, 'clarification');
  assert.equal(ambig.needsClarification, true);
  assert.ok(typeof ambig.clarificationQuestion === 'string' && ambig.clarificationQuestion.length > 10);
  assert.equal(calls, 0, 'Pre-provider conflicts & clarifications MUST NEVER invoke the AI provider');
  return {conflictsRejected: conflicts.length, providerCalls: calls};
});

// ============================================================================
// AI-06: Separate Structural / Semantic / Sufficiency / Approval + exportReady
// ============================================================================
await runCheck('AI-06 4 separated validity flags + count alone never sets exportReady + edit invalidates approval', async () => {
  const r = await generateWisaaQuestions(
    {AI: {run: async () => ({response: {questions: [mkMcq(20, 'math'), mkMcq(21, 'math')]}})}},
    {subject: 'رياضيات', grade: 'رابع ابتدائي', gradeId: 'p4', subjectId: 'math', count: 2, types: ['mcq']}
  );
  assert.equal(r.quality.structuralValid, true);
  assert.equal(r.quality.semanticValid, true);
  assert.equal(r.quality.countSufficient, true);
  assert.equal(r.quality.teacherApproved, false, 'fresh AI output must NOT be teacherApproved');
  assert.equal(r.quality.readyForReview, true);
  assert.equal(r.exportReady, false, 'countSufficient alone MUST NOT mark exportReady=true');

  // Teacher approves valid sufficient draft -> exportReady becomes true
  const app = approveQuestionDraft({questions: r.questions, spec: r.spec}, {role: 'teacher'});
  assert.equal(app.ok, true);
  assert.equal(app.teacherApproved, true);
  assert.equal(app.exportReady, true);

  // Editing an approved draft via NL edit invalidates teacherApproved & exportReady
  const edited = applyNaturalLanguageEdit({title: 'اختبار', subject: 'رياضيات', grade: 'رابع ابتدائي', teacherApproved: true, exportReady: true, questions: r.questions}, 'اجعل السؤال الأول أصعب',{candidatePool:[harderMultiplication]});
  assert.equal(edited.ok, true);
  assert.equal(edited.draft.teacherApproved, false);
  assert.equal(edited.draft.exportReady, false);

  // Quarantined item (needsHumanReview=true) MUST NOT mark complete=true or exportReady=true
  const quarR = await generateWisaaQuestions(
    {AI: {run: async () => ({response: {questions: [{type: 'mcq', stem: 'ما الغاز الأكثر وفرة في الهواء الجوي؟', options: ['النيتروجين', 'الأكسجين', 'الماء', 'الجاز'], answerKey: 'النيتروجين', explanation: 'يشكل النيتروجين 78% من الهواء.'}]}})}},
    {subject: 'علوم', grade: 'خامس ابتدائي', gradeId: 'p5', subjectId: 'science', count: 1, types: ['mcq']}
  );
  assert.equal(quarR.quality.quarantinedCount, 1);
  assert.equal(quarR.complete, false, 'quarantined item must NOT mark complete=true');
  assert.equal(quarR.exportReady, false);

  // Approval MUST fail if a critical error or quarantine exists
  const badApp = approveQuestionDraft({questions: [{type: 'mcq', stem: 'ما ناتج 5 × 5؟', options: ['20', '21', '22', '23'], answerKey: '20'}], subjectId: 'math'});
  assert.equal(badApp.ok, false);
  assert.equal(badApp.exportReady, false);
  return {freshExportReady: r.exportReady, approvedExportReady: app.exportReady, postEditExportReady: edited.draft.exportReady};
});

// ============================================================================
// AI-07: Targeted Regen Only Rejected, Pinned Untouched, Bounded Retries, Resilience
// ============================================================================
await runCheck('AI-07a targeted regeneration replaces ONLY rejected slots, keeps pinned byte-identical', async () => {
  const pinned1 = {id: 'pin_1', type: 'mcq', stem: 'ما ناتج 9 × 9؟', options: [{id: 'opt_1', text: '81'}, {id: 'opt_2', text: '72'}, {id: 'opt_3', text: '90'}, {id: 'opt_4', text: '63'}], answerKey: '81', correctIndex: 0, explanation: '9 × 9 = 81', skillId: 'الضرب', pinned: true};
  const pinnedSnap = JSON.stringify(pinned1);
  let callNum = 0;
  const requestedCounts = [];
  const res = await generateWisaaQuestions(
    {AI: {run: async (_m, o) => {
      callNum++;
      const want = Number(/بالضبط\s+(\d+)/.exec(o.messages[1].content)?.[1] || 0);
      requestedCounts.push(want);
      if (callNum === 1) {
        // Need 3 new (4 total - 1 pinned): return 1 good + 2 bad (wrong math key + wrong type)
        return {response: {questions: [
          mkMcq(30, 'math'),
          {type: 'mcq', stem: 'ما ناتج 8 × 7؟', options: ['50', '52', '54', '58'], answerKey: '54'},
          {type: 'true_false', stem: 'ناتج 2 + 2 = 4', options: ['صواب', 'خطأ'], answerKey: 'صواب'},
        ]}};
      }
      // Regen round 2: should ask ONLY for the 2 missing items!
      return {response: {questions: [mkMcq(31, 'math'), mkMcq(32, 'math')]}};
    }}},
    {subject: 'رياضيات', grade: 'رابع ابتدائي', gradeId: 'p4', subjectId: 'math', count: 4, types: ['mcq'], pinnedQuestions: [pinned1]}
  );
  assert.equal(callNum, 2);
  assert.deepEqual(requestedCounts, [3, 2], 'Round 1 asks 3 (4-1 pinned), Round 2 asks ONLY 2 rejected slots');
  assert.equal(res.questions.length, 4);
  assert.equal(res.draft.pinnedCount, 1);
  assert.equal(res.draft.regenAttemptsUsed, 1);
  const kept = res.questions.find(q => q.id === 'pin_1');
  assert.ok(kept, 'pinned item must remain');
  assert.equal(kept.stem, JSON.parse(pinnedSnap).stem);
  assert.equal(kept.answerKey, JSON.parse(pinnedSnap).answerKey);
  assert.equal(res.draft.rejected.length, 2, 'rejected history preserved for auditability');
  return {calls: callNum, requestedCounts, pinnedPreserved: true};
});

await runCheck('AI-07b resilience: bounded retries, timeout, quota 429, truncated JSON salvage, client abort', async () => {
  // 1. Bounded retries (never infinite)
  let badCalls = 0;
  const bounded = await generateWisaaQuestions(
    {AI: {run: async () => { badCalls++; return {response: {questions: [{type: 'mcq', stem: `ما ناتج ${badCalls} + 1؟`, options: ['99', '98', '97', '96'], answerKey: '99'}]}}; }}},
    {subject: 'رياضيات', grade: 'رابع ابتدائي', gradeId: 'p4', subjectId: 'math', count: 2, types: ['mcq'], maxRegenAttempts: 2}
  );
  assert.ok(badCalls <= 3, `Bounded retries exceeded: ${badCalls}`);
  assert.equal(bounded.complete, false);
  assert.equal(bounded.draft.missingCount, 2);
  assert.ok(bounded.draft.rejected.length >= 1 && bounded.draft.alternativesAr.length >= 1);

  // 2. Timeout
  const toR = await generateWisaaQuestions(
    {AI: {run: () => new Promise(resolve => setTimeout(() => resolve({response: {questions: []}}), 400))}},
    {subject: 'رياضيات', grade: 'رابع ابتدائي', gradeId: 'p4', subjectId: 'math', count: 2, types: ['mcq'], timeoutMs: 35}
  );
  assert.equal(toR.source, 'timeout');
  assert.equal(toR.error, 'timeout');
  assert.equal(toR.exportReady, false);

  // 3. Truncated partial JSON salvage
  const partialRaw = '{"questions":[{"type":"mcq","stem":"ما ناتج 11 × 2؟","options":["22","20","24","18"],"answerKey":"22","explanation":"11 × 2 = 22"},{"type":"mcq","stem":"سؤال ناقص لم يكت';
  const partR = await generateWisaaQuestions(
    {AI: {run: async () => ({response: partialRaw})}},
    {subject: 'رياضيات', grade: 'رابع ابتدائي', gradeId: 'p4', subjectId: 'math', count: 2, types: ['mcq'], maxRegenAttempts: 0}
  );
  assert.equal(partR.questions.length, 1, 'must salvage complete valid item from truncated JSON');
  assert.equal(partR.deficit, 1);
  assert.equal(partR.complete, false);

  // 4. Client disconnect / AbortSignal
  const ctrl = new AbortController();
  ctrl.abort();
  const abR = await generateWisaaQuestions(
    {AI: {run: async () => ({response: {questions: [mkMcq(1)]}})}},
    {subject: 'رياضيات', grade: 'رابع ابتدائي', gradeId: 'p4', subjectId: 'math', count: 2, types: ['mcq']},
    {signal: ctrl.signal}
  );
  assert.equal(abR.aborted, true);
  assert.equal(abR.source, 'aborted');
  return {boundedCalls: badCalls, timeoutSource: toR.source, salvaged: partR.questions.length, aborted: abR.aborted};
});

// ============================================================================
// HTTP Worker Integration: Export/Delivery Gates + No Double Quota + Teacher->Save->Export
// ============================================================================
const workerCode = await fs.readFile(path.join(root, '.sites-runtime/public81-draft-build/canonical-worker.js'), 'utf8');
const origin = 'https://wisaa-ai-v7.test';
const mf = new Miniflare({
  modules: true, script: workerCode, compatibilityDate: '2026-05-22', compatibilityFlags: ['nodejs_compat'],
  cf: false, telemetry: {enabled: false}, d1Databases: {DB: 'wisaa-ai-v7-d1'}, d1Persist: false,
  outboundService: async () => new Response('no outbound', {status: 503}),
  serviceBindings: {ASSETS: printAssetFixture},
  bindings: {CLASSROOM_ENABLED: '1', CLASSROOM_SCHOOL_ENABLED: '1', CLASSROOM_PLANS_ENABLED: '1', CLASSROOM_ORIGIN: origin, GOOGLE_CLIENT_ID: 'fixture-only', GOOGLE_CLIENT_SECRET: 'fixture-only', CLASSROOM_ADMIN_EMAIL: 'admin@example.test', WISAA_AI_DAILY_LIMIT: '5'},
});
const db = await mf.getD1Database('DB');
const meta = JSON.parse(await fs.readFile(path.join(root, 'cloudflare/published81/schema-metadata.json'), 'utf8')).result[0].results;
for (const type of ['table', 'index', 'trigger']) for (const row of meta.filter(r => r.type === type && r.sql && !/^(?:sqlite_|_cf_)/.test(r.name))) await db.prepare(row.sql).run();
for (const f of ['public82-content.sql', 'plans-schema.sql', 'school-readiness.sql', 'school-portfolio.sql', 'wisaa/wisaa-schema.sql', 'wisaa/wisaa-schema-v2.sql', 'wisaa/wisaa-schema-v3.sql']) {
  const raw = await fs.readFile(path.join(root, 'cloudflare/published81', f), 'utf8');
  for (const s of raw.split('--> statement-breakpoint').map(x => x.trim()).filter(Boolean)) await db.prepare(s).run();
}

async function req(p, {method = 'GET', data, session} = {}) {
  const h = {
    ...(session?.cookie ? {Cookie: session.cookie} : {}),
    ...(method !== 'GET' ? {Origin: origin, 'Sec-Fetch-Site': 'same-origin'} : {}),
    ...(method !== 'GET' && session?.csrf ? {'X-CSRF-Token': session.csrf} : {}),
    ...(data !== undefined ? {'Content-Type': 'application/json'} : {}),
  };
  const r = await mf.dispatchFetch(origin + p, {method, headers: h, redirect: 'manual', ...(data !== undefined ? {body: JSON.stringify(data)} : {})});
  const ct = r.headers.get('Content-Type') || '';
  const body = ct.includes('json') ? await r.json() : new Uint8Array(await r.arrayBuffer());
  return {status: r.status, body};
}

const tid = hex(16), tok = hex(32), csrf = hex(32), now = Date.now();
await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)').bind(tid, 'fx-' + tid, 'ai-teacher@example.test', 'معلم اختبار', '', now).run();
await db.prepare('INSERT INTO classroom_sessions VALUES(?,?,?,?)').bind(sha(tok), tid, csrf, now + 30 * dayMs).run();
await db.prepare('INSERT INTO classroom_access VALUES(?,?,?,?)').bind('ai-teacher@example.test', now + 30 * dayMs, tid, now).run();
const T = {id: tid, cookie: '__Host-nafs_teacher=' + tok, csrf};

try {
  await runCheck('AI-07c direct export & student delivery gates BLOCK critical errors (allow private preview & draft)', async () => {
    const badQ = {type: 'mcq', stem: 'ما العدد الذي إذا قسمناه على 5 كان الناتج العدد نفسه؟', options: [{id: 'opt_1', text: '10'}, {id: 'opt_2', text: '15'}, {id: 'opt_3', text: '20'}, {id: 'opt_4', text: '25'}], answerKey: '20'};
    const goodQ = {type: 'mcq', stem: 'ما ناتج 6 × 7؟', options: [{id: 'opt_1', text: '42'}, {id: 'opt_2', text: '36'}, {id: 'opt_3', text: '48'}, {id: 'opt_4', text: '49'}], answerKey: '42'};

    // 1. Direct DOCX student export with critical error -> BLOCKED 422
    const docBlock = await req('/api/wisaa/studio/export.docx', {method: 'POST', data: {title: 'اختبار', subject: 'رياضيات', questions: [badQ]}});
    assert.equal(docBlock.status, 422);
    assert.equal(docBlock.body.error, 'critical_question_errors');

    // 2. Direct DOCX private draft preview -> ALLOWED 200
    const docPreview = await req('/api/wisaa/studio/export.docx', {method: 'POST', data: {title: 'مسودة', subject: 'رياضيات', preview: true, questions: [badQ]}});
    assert.equal(docPreview.status, 200);
    assert.equal(docPreview.body[0], 0x50); // ZIP/DOCX PK header

    // 3. Direct DOCX final export with sound question -> ALLOWED 200
    const docOk = await req('/api/wisaa/studio/export.docx', {method: 'POST', data: {title: 'اختبار سليم', subject: 'رياضيات', questions: [goodQ]}});
    assert.equal(docOk.status, 200);

    // 4. Student assignment (status=assigned) with critical error -> BLOCKED 422
    const assignBlock = await req('/api/wisaa/assessments', {method: 'POST', session: T, data: {title: 'اختبار معطوب', subject: 'رياضيات', status: 'assigned', questions: [badQ]}});
    assert.equal(assignBlock.status, 422);
    assert.equal(assignBlock.body.error, 'critical_question_errors');

    // 5. Draft save (status=draft) with critical error -> ALLOWED 201 with readiness warnings, AND student join blocked 404, AND direct variant-pack export blocked 422!
    const draftSave = await req('/api/wisaa/assessments', {method: 'POST', session: T, data: {title: 'مسودة قيد الإصلاح', subject: 'رياضيات', status: 'draft', questions: [badQ]}});
    assert.equal(draftSave.status, 201);
    assert.equal(draftSave.body.exportReady, false);
    assert.ok(draftSave.body.readiness.hasCriticalErrors);
    const joinDraft = await req(`/api/wisaa/assessments/join/${draftSave.body.assessment.shareCode}`);
    assert.equal(joinDraft.status, 404, 'draft assessment must not be reachable by students');
    const packBlock = await req(`/api/wisaa/assessments/${draftSave.body.assessment.id}/variant-pack?part=student`, {session: T});
    assert.equal(packBlock.status, 422, 'direct variant-pack student export of defective draft must be blocked');
    assert.equal(packBlock.body.error, 'critical_question_errors');
    const packKeyBlock = await req(`/api/wisaa/assessments/${draftSave.body.assessment.id}/variant-pack?part=key`, {session: T});
    assert.equal(packKeyBlock.status, 422, 'direct variant-pack key export of defective draft must be blocked');
    const packPreview = await req(`/api/wisaa/assessments/${draftSave.body.assessment.id}/variant-pack?part=student&preview=1`, {session: T});
    assert.equal(packPreview.status, 200, 'private draft preview of variant-pack must stay allowed');
    const accredBlock = await req(`/api/wisaa/assessments/${draftSave.body.assessment.id}/accredit`, {method: 'POST', session: T, data: {reviewerRole: 'teacher', contentVersionId: 'v1'}});
    assert.equal(accredBlock.status, 422, 'accrediting a defective assessment must be blocked');
    assert.equal(accredBlock.body.error, 'critical_question_errors');

    // 6. Forms final export with critical error (flat questions, assessment.items, AND assessment.forms[].items) -> ALL BLOCKED 422
    const formsBlock = await req('/api/wisaa/forms/export-package', {method: 'POST', data: {title: 'Forms', subject: 'رياضيات', questions: [badQ]}});
    assert.equal(formsBlock.status, 422);
    assert.equal(formsBlock.body.error, 'critical_question_errors');
    const formsItemsBlock = await req('/api/wisaa/forms/export-package', {method: 'POST', data: {title: 'Forms Items', assessment: {subject: 'رياضيات', items: [badQ]}}});
    assert.equal(formsItemsBlock.status, 422, 'forms/export-package assessment.items bypass must be blocked');
    assert.equal(formsItemsBlock.body.error, 'critical_question_errors');
    const formsMultiBlock = await req('/api/wisaa/forms/export-package', {method: 'POST', data: {title: 'Forms Multi', assessment: {subject: 'رياضيات', forms: [{formCode: 'A', items: [goodQ]}, {formCode: 'B', items: [badQ]}]}}});
    assert.equal(formsMultiBlock.status, 422, 'forms/export-package assessment.forms[].items bypass must be blocked');
    assert.equal(formsMultiBlock.body.error, 'critical_question_errors');

    // 6b. Multi-form saved draft where Form A is clean and Form B is defective -> variant-pack?form=B and accredit BOTH blocked 422!
    const cleanDraft = await req('/api/wisaa/assessments', {method: 'POST', session: T, data: {title: 'اختبار رياضيات نموذجان', subject: 'رياضيات', status: 'draft', formCount: 2, questions: [goodQ]}});
    assert.equal(cleanDraft.status, 201);
    const savedRow = await db.prepare('SELECT forms_json FROM wisaa_saved_assessments WHERE id=?').bind(cleanDraft.body.assessment.id).first();
    const parsedForms = JSON.parse(savedRow.forms_json);
    parsedForms.forms[1].items = [{questionId: 'q_bad_b', type: 'mcq', stem: badQ.stem, options: badQ.options}];
    parsedForms.forms[1].answerKey = [{questionId: 'q_bad_b', answerKey: '20'}];
    await db.prepare('UPDATE wisaa_saved_assessments SET forms_json=? WHERE id=?').bind(JSON.stringify(parsedForms), cleanDraft.body.assessment.id).run();
    const formBPackBlock = await req(`/api/wisaa/assessments/${cleanDraft.body.assessment.id}/variant-pack?form=B&part=student`, {session: T});
    assert.equal(formBPackBlock.status, 422, 'variant-pack?form=B must validate Form B and block 422');
    const multiAccredBlock = await req(`/api/wisaa/assessments/${cleanDraft.body.assessment.id}/accredit`, {method: 'POST', session: T, data: {reviewerRole: 'teacher', contentVersionId: 'v1'}});
    assert.equal(multiAccredBlock.status, 422, 'accredit must inspect all forms including Form B and block 422');

    // 7. Live student quiz with critical error -> BLOCKED 422
    const liveBlock = await req('/api/wisaa/live', {method: 'POST', session: T, data: {title: 'جلسة', subject: 'رياضيات', questions: [{stem: badQ.stem, options: ['10', '15', '20', '25'], answer: 2}]}});
    assert.equal(liveBlock.status, 422);
    assert.equal(liveBlock.body.error, 'critical_question_errors');

    return {blockedPaths: ['studio/export.docx', 'assessments(assigned)', 'variant-pack(docx)', 'forms/export-package', 'live'], previewAllowed: true};
  });

  await runCheck('AI-07d no double quota consumption (same operationId deduplicated + conflict charges 0)', async () => {
    const scopeId = 'personal:' + T.id;
    const readUsed = async () => {
      const row = await db.prepare("SELECT used FROM wisaa_quota WHERE scope_id=? AND kind='content_generate'").bind(scopeId).first();
      return row ? Number(row.used) : 0;
    };
    const u0 = await readUsed();
    // Conflict request -> 0 quota charged!
    const conf = await req('/api/wisaa/content/generate', {method: 'POST', session: T, data: {subjectId: 'chemistry', gradeId: 'p5', count: 5, operationId: 'op_conf_1'}});
    assert.equal(conf.status, 200);
    assert.equal(conf.body.source, 'conflict');
    assert.equal(await readUsed(), u0, 'pre-provider conflict must charge 0 quota');

    // Same operationId retried twice -> charges ONLY 1!
    const op = 'op_dedup_' + hex(4);
    const r1 = await req('/api/wisaa/content/generate', {method: 'POST', session: T, data: {subject: 'رياضيات', grade: 'رابع ابتدائي', gradeId: 'p4', subjectId: 'math', count: 3, types: ['mcq'], operationId: op}});
    assert.equal(r1.status, 200);
    const u1 = await readUsed();
    assert.equal(u1, u0 + 1, JSON.stringify([r1.body.source,r1.body.note,await db.prepare("SELECT used FROM wisaa_quota WHERE kind='content_generate'").all()]).slice(0,420));
    const r2 = await req('/api/wisaa/content/generate', {method: 'POST', session: T, data: {subject: 'رياضيات', grade: 'رابع ابتدائي', gradeId: 'p4', subjectId: 'math', count: 3, types: ['mcq'], operationId: op}});
    assert.equal(r2.status, 200);
    const u2 = await readUsed();
    assert.equal(u2, u1, 'retrying identical operationId MUST NOT double-charge quota');
    return {before: u0, afterFirst: u1, afterRetry: u2};
  });

  // ==========================================================================
  // All 25 Reference AI Cases (01-25)
  // ==========================================================================
  await runCheck('AI-25-CASES all 25 reference AI capabilities verified', async () => {
    const mockAi = {AI: {run: async (_m, o) => {
      const want = Number(/بالضبط\s+(\d+)/.exec(o.messages[1].content)?.[1] || 3);
      return {response: {questions: Array.from({length: want}, (_, i) => mkMcq(200 + i, 'math'))}};
    }}};
    const c = {};
    // 01 Library search
    const s01 = await req('/api/wisaa/search?q=' + encodeURIComponent('علوم خامس'));
    c['01_library_search'] = s01.status === 200 && parseTeacherIntent('علوم خامس').subject === 'science';
    // 02 Bank assembly
    const b02 = await generateWisaaQuestions({}, {mode: 'bank', gradeId: 'p5', subjectId: 'science', count: 5, types: ['mcq']});
    c['02_bank_assembly'] = b02.source === 'catalog_bank' && b02.questions.length > 0;
    // 03 Live generation (mocked boundary; live Gemini tested separately with --live)
    const g03 = await generateWisaaQuestions(mockAi, {subject: 'رياضيات', grade: 'رابع ابتدائي', gradeId: 'p4', subjectId: 'math', count: 3, types: ['mcq']});
    c['03_live_generation_boundary'] = g03.source === 'workers_ai' && g03.questions.length === 3 && g03.provider.liveCallExecuted;
    // 04 Hybrid mix (bank + sourceText + AI)
    // Pin the gap (3), rather than the historical bank size (20). Confirm bank
    // and model provenance separately so this still detects silent fallback.
    const combinedEnv={...mockAi,ASSETS:{fetch:printAssetFixture}};
    const basis={subject:'رياضيات',gradeId:'p5',grade:'خامس ابتدائي',subjectId:'math',examType:'final',semester:1,types:['mcq']};
    const baseline=(await generateWisaaQuestions(combinedEnv,{...basis,mode:'bank',count:60})).questions.length;
    assert.ok(baseline>=20&&baseline<=57,'unexpected bank size '+baseline);
    const h04=await generateWisaaQuestions(combinedEnv,{...basis,mode:'hybrid',count:baseline+3,allowLinkedBatches:true});
    c['04_hybrid_mix'] = h04.source === 'hybrid' && h04.questions.length === baseline+3 && h04.questions.filter(q=>q.sourceChannel==='catalog_bank').length===baseline && h04.questions.filter(q=>q.sourceChannel==='workers_ai').length===3;
    // 05 Authorized teacher file import
    const imp05 = previewAuthorizedReference({sourceName: 'ورقة عمل المعلم', sourceType: 'file', licenseStatus: 'authorized', rawText: '1. ما ناتج 5 × 6؟\n2. ما ناتج 7 × 8؟'});
    c['05_authorized_import'] = imp05.ok && imp05.extractedItems.length === 2;
    // 06 Previous model analysis
    const an06 = analyzeItemsAndSkills([{id: 'q1', skillId: 'الضرب', points: 2}], [{student: 'ط1', scores: {q1: 2}}, {student: 'ط2', scores: {q1: 0}}]);
    c['06_previous_model_analysis'] = Boolean(an06 && (an06.itemStats?.length || an06.skillStats?.length));
    // 07 Spec-driven exam creation
    const sp07 = normalizeGenerationSpec({stage: 'primary', gradeId: 'p5', subjectId: 'math', semester: 1, unitId: 'u1', totalPoints: 20, count: 10, types: ['mcq']});
    c['07_spec_driven_exam'] = sp07.requestedCount === 10 && sp07.totalPoints === 20 && sp07.pointsPerQuestion === 2;
    // 08 Equivalent forms creation (distinct concepts, not superficial number swap!)
    const formA = {formCode: 'أ', questions: [
      {id: 'fa1', type: 'mcq', stem: 'ما مساحة مستطيل طوله 6 سم وعرضه 4 سم؟', options: ['24', '20', '10', '12'], answerKey: '24', skillId: 'المساحة', difficulty: 'medium', points: 2},
      {id: 'fa2', type: 'mcq', stem: 'ما ناتج قسمة 48 على 6؟', options: ['8', '6', '7', '9'], answerKey: '8', skillId: 'القسمة', difficulty: 'medium', points: 2},
    ]};
    const formB = {formCode: 'ب', questions: [
      {id: 'fb1', type: 'mcq', stem: 'غرفة مربعة الشكل طول ضلعها 5 أمتار، أوجد مساحتها بالمتر المربع.', options: ['25', '20', '10', '15'], answerKey: '25', skillId: 'المساحة', difficulty: 'medium', points: 2},
      {id: 'fb2', type: 'mcq', stem: 'وزّع معلم 35 قلمًا بالتساوي على 5 طلاب، كم قلمًا يأخذ كل طالب؟', options: ['7', '6', '5', '8'], answerKey: '7', skillId: 'القسمة', difficulty: 'medium', points: 2},
    ]};
    const eq08 = compareExamVariants(formA, formB);
    c['08_equivalent_forms'] = eq08.equivalent === true && eq08.variantRelation === 'independent_blueprint_equivalent';
    // 09 Regenerate single question (keep pinned)
    const rg09 = await generateWisaaQuestions(mockAi, {subject: 'رياضيات', gradeId: 'p4', subjectId: 'math', count: 2, types: ['mcq'], pinnedQuestions: [{...mkMcq(310), id: 'p_keep', pinned: true}]});
    c['09_regen_single_question'] = rg09.questions.length === 2 && rg09.questions.some(q => q.id === 'p_keep');
    // 10 Replace question with equivalent (genuinely distinct stem!)
    const rep10 = applyNaturalLanguageEdit(
      {subject: 'رياضيات', gradeId: 'p4', subjectId: 'math', questions: [{...formA.questions[0], id: 'r1'}]},
      'بدّل السؤال الأول',
      {candidatePool: [{...formB.questions[0], id: 'r2', gradeId: 'p4', subject: 'math'}]}
    );
    c['10_replace_equivalent'] = rep10.ok && rep10.newItemId === 'r2';
    // 11 Change difficulty
    const dif11 = applyNaturalLanguageEdit({questions: [{...mkMcq(330), id: 'd1', difficulty: 'medium', points: 2}]}, 'اجعل السؤال الأول أصعب',{candidatePool:[harderMultiplication]});
    c['11_change_difficulty'] = dif11.ok && dif11.diff.after.difficulty === 'hard' && dif11.diff.pointsPreserved;
    // 12 Adjust points
    const pts12 = applyNaturalLanguageEdit({questions: [{...mkMcq(331), id: 'p1', points: 1}, {...mkMcq(332), id: 'p2', points: 1}]}, 'اجعله من 20');
    c['12_adjust_points'] = pts12.ok && pts12.actualTotal === 20;
    // 13 Table of specifications / blueprint
    c['13_table_of_specs'] = Boolean(sp07.blueprintSummary && sp07.blueprintSummary.totalPoints === 20 && sp07.blueprintSummary.pointsPerQuestion === 2);
    // 14 Issue answer key
    const key14 = await req('/api/wisaa/studio/export.docx', {method: 'POST', data: {title: 'نموذج إجابة', mode: 'key', subject: 'رياضيات', questions: [mkMcq(340)]}});
    c['14_issue_answer_key'] = key14.status === 200 && key14.body[0] === 0x50;
    // 15 Explain answer on demand
    const exp15 = await req('/api/wisaa/content/explain', {method: 'POST', data: {question: {type: 'mcq', stem: 'ما ناتج 9 × 4؟', options: ['36', '32', '40', '28'], answerKey: '36'}}});
    c['15_explain_on_demand'] = exp15.status === 200 && exp15.body.ok && exp15.body.mathVerified;
    // 16 Verify answer correctness
    const ver16 = verifyMathItem({type: 'mcq', stem: 'ما ناتج 9 × 4؟', options: ['36', '32', '40', '28'], answerKey: '32'});
    c['16_verify_answer'] = ver16.checked && ver16.errors.includes('wrong_key');
    // 17 Duplicate textual & semantic detection
    const dup17 = validateQuestionBatch([mkMcq(350), mkMcq(350)], {subjectId: 'math', types: ['mcq']});
    c['17_duplicate_detection'] = dup17.accepted.length === 1 && dup17.rejected.some(r => r.reasonCodes.includes('duplicate_stem'));
    // 18 Ambiguity detection
    const amb18 = verifyMathItem({type: 'mcq', stem: 'ما العدد الذي إذا أضفنا إليه 3 كان الناتج العدد نفسه؟', options: ['0', '3', '6', '9'], answerKey: '0'});
    c['18_ambiguity_detection'] = amb18.errors.includes('math_impossible_or_ambiguous');
    // 19 Off-curriculum / off-subject detection
    const off19 = validateQuestionItem({type: 'true_false', stem: 'تنمو أشجار النخيل في الصحراء فقط.', options: ['صواب', 'خطأ'], answerKey: 'خطأ'}, {subjectId: 'math', types: ['true_false']});
    c['19_off_subject_detection'] = !off19.valid && off19.semanticErrors.includes('off_subject');
    // 20 Reject grade x subject conflict before calling provider
    let c20Calls = 0;
    const conf20 = await generateWisaaQuestions({AI: {run: async () => { c20Calls++; return {}; }}}, {subjectId: 'physics', gradeId: 'p4', count: 5});
    c['20_pre_provider_conflict'] = conf20.source === 'conflict' && c20Calls === 0;
    // 21 Natural-language Arabic editing + 22 Undo without losing decisions
    const undo22 = applyNaturalLanguageEdit(dif11.draft, 'تراجع');
    c['21_nl_arabic_edit'] = dif11.ok === true;
    c['22_undo_preserves_state'] = undo22.ok === true && undo22.draft.questions[0].difficulty === 'medium';
    // 23 Compare forms (A vs B vs shuffled C)
    const shuf23 = applyNaturalLanguageEdit(formA, 'أنشئ نسخة بترتيب مختلف');
    const cmp23 = compareExamVariants(formA, shuf23.form);
    c['23_compare_forms'] = cmp23.variantRelation === 'shuffled_copy' && cmp23.equivalent === false;
    // 24 Save & resume draft + 25 Reuse previous exam
    const d24 = await req('/api/wisaa/assessments', {method: 'POST', session: T, data: {title: 'مسودة للاستئناف', subject: 'رياضيات', status: 'draft', questions: [mkMcq(360)]}});
    const list24 = await req('/api/wisaa/assessments', {session: T});
    c['24_save_resume_draft'] = d24.status === 201 && list24.body.assessments.some(a => a.id === d24.body.assessment.id);
    const reuse25 = await req('/api/wisaa/assessments', {method: 'POST', session: T, data: {title: 'نسخة معاد استخدامها', subject: 'رياضيات', status: 'draft', questions: [mkMcq(360)]}});
    c['25_reuse_previous_exam'] = reuse25.status === 201 && reuse25.body.assessment.id !== d24.body.assessment.id;

    const failedCases = Object.entries(c).filter(([, v]) => !v).map(([k]) => k);
    assert.deepEqual(failedCases, [], `Failed AI cases: ${failedCases.join(', ')}`);
    return {passed: `${Object.keys(c).length}/25`};
  });

  await runCheck('AI-04-UI create-wizard.js forwards full constraints without silent 20-cap', async () => {
    const cw = await fs.readFile(path.join(root, 'cloudflare/published81/wisaa/create-wizard.js'), 'utf8');
    const body = parse(cw, {ecmaVersion: 'latest', sourceType: 'script'}).body[0].expression.callee.body.body;
    const fn = body.find(node => node.type === 'FunctionDeclaration' && node.id?.name === 'generateInApp');
    assert.ok(fn, 'The actual generateInApp function must be present');
    const fnBody = cw.slice(fn.start, fn.end);
    for (const field of ['stage:', 'gradeId:', 'subjectId:', 'semester:', 'period:', 'unitIds:', 'examType:', 'typeQuotas:', 'totalPoints:', 'durationMinutes:', 'formCount:', 'pinnedQuestions:', 'operationId:']) {
      assert.ok(fnBody.includes(field), `create-wizard.js generateInApp missing field ${field}`);
    }
    assert.ok(!fnBody.includes('Math.min(20,'), 'create-wizard.js must not silently clamp count to 20');
    assert.ok(fnBody.includes('S.exportReady'), 'create-wizard.js must capture exportReady');
    return {forwardedFields: 13};
  });
} finally {
  await mf.dispose();
}

// Optional LIVE Gemini check (only when --live is passed; separate from offline replay!)
const liveEvidence = [];
if (liveMode) {
  await runCheck('AI-01-LIVE Gemini live synthetic generation (recorded separately from replay)', async () => {
    const envLive = {
      GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
      GEMINI_API_KEY_2: process.env.GEMINI_API_KEY_2 || '',
      GEMINI_API_KEY_3: process.env.GEMINI_API_KEY_3 || '',
    };
    if (!envLive.GEMINI_API_KEY && !envLive.GEMINI_API_KEY_2 && !envLive.GEMINI_API_KEY_3) {
      liveEvidence.push({provider: 'gemini', status: 'EXTERNAL/PENDING', reason: 'no_env_key'});
      return {status: 'EXTERNAL/PENDING'};
    }
    const prompts = [
      {label: 'math_p4_mcq', req: {sourceMode: 'gemini', subject: 'رياضيات', grade: 'رابع ابتدائي', gradeId: 'p4', subjectId: 'math', semester: 1, unit: 'الضرب', topic: 'حقائق الضرب', count: 3, types: ['mcq'], totalPoints: 6}},
      {label: 'science_p5_mcq', req: {sourceMode: 'gemini', subject: 'علوم', grade: 'خامس ابتدائي', gradeId: 'p5', subjectId: 'science', semester: 1, topic: 'البناء الضوئي', count: 3, types: ['mcq'], totalPoints: 6}},
      {label: 'english_p5_mcq', req: {sourceMode: 'gemini', subject: 'إنجليزي', grade: 'خامس ابتدائي', gradeId: 'p5', subjectId: 'english', semester: 1, topic: 'Daily routines grammar', count: 3, types: ['mcq'], language: 'en', totalPoints: 6}},
    ];
    for (const p of prompts) {
      const r = await generateWisaaQuestions(envLive, p.req);
      liveEvidence.push({
        label: p.label,
        provider: r.provider?.used,
        model: r.provider?.model,
        latencyMs: r.provider?.latencyMs,
        attempts: r.provider?.attempts,
        requested: p.req.count,
        accepted: r.questions?.length || 0,
        rejected: r.draft?.rejected?.length || 0,
        complete: r.complete,
        exportReady: r.exportReady,
        allTypesMatched: (r.questions || []).every(q => q.type === 'mcq'),
      });
      assert.equal(r.provider?.used, 'gemini', `Live ${p.label} must execute on Gemini`);
      assert.equal(r.provider?.liveCallExecuted, true);
      assert.ok((r.questions || []).every(q => q.type === 'mcq'), `Live ${p.label} returned non-MCQ`);
      assert.ok(r.questions.length >= 2, `Live ${p.label} accepted too few valid questions: ${r.questions.length}`);
      assert.equal(r.exportReady, false, 'Live output must remain exportReady=false until teacher approval');
    }
    liveEvidence.push({provider: 'workers_ai', status: 'EXTERNAL/PENDING', reason: 'Cloudflare Workers AI live binding unavailable locally'});
    return liveEvidence;
  });
}

const passed = checks.filter(c => c.ok).length;
console.log(`\nSUMMARY: ${passed}/${checks.length} PASS` + (liveMode ? ' (includes LIVE Gemini evidence; Workers AI live = EXTERNAL/PENDING)' : ' (offline replay/unit/worker suite)'));
if (passed !== checks.length) process.exit(1);
