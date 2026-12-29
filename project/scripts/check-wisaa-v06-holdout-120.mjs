#!/usr/bin/env node
// V06 Independent 120-Prompt Held-Out Evaluation Harness
// Evaluates Saudi teacher dialects, single-constraint changes, conflicting/restricted scopes (E01/E02/E03/E04/E08),
// missing references / damaged ligatures / PII / injection (I02/I03/I05/I07/V04), offline/quota exhaustion (V05),
// and independent math/science key verification (0 known-wrong keys).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import {
  unifiedSearchHub as hub,
  unifiedSearchModels as search,
  parseTeacherIntent as parse,
} from '../cloudflare/published81/wisaa/wisaa-search-engine.mjs';
import { generateWisaaQuestions } from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {
  verifyMathItem,
  evaluateAssessmentReadiness,
} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';
import {
  validateReferenceSelection,
  validateReferenceFile,
} from '../cloudflare/published81/wisaa/reference-import.mjs';

const fixturePath = join(import.meta.dirname, '../qa/r126/holdout-120-v2.json');
const rawFixture = readFileSync(fixturePath, 'utf8');
const fixtureSha256 = createHash('sha256').update(rawFixture).digest('hex');
const fixture = JSON.parse(rawFixture);
assert.equal(fixture.prompts.length, 120, `Expected exactly 120 held-out prompts, got ${fixture.prompts.length}`);

const bankEnv = {
  ASSETS: {
    fetch: async req => {
      const file = basename(new URL(req.url).pathname);
      return new Response(readFileSync(join(import.meta.dirname, '../cloudflare/published81/wisaa/bank-packs/v8-1447h', file)));
    },
  },
};

const byCategory = {};
const failures = [];
let knownWrongKeysAllowed = 0;

for (const item of fixture.prompts) {
  const cat = item.category;
  if (!byCategory[cat]) byCategory[cat] = { total: 0, passed: 0, failed: 0 };
  byCategory[cat].total++;
  try {
    if (cat === 'dialect_intent') {
      const intent = parse(item.prompt);
      if (item.expect.grade !== undefined) assert.equal(intent.grade, item.expect.grade, `${item.id} grade`);
      if (item.expect.subject !== undefined) assert.equal(intent.subject, item.expect.subject, `${item.id} subject`);
      if (item.expect.semester !== undefined) assert.equal(intent.semester, item.expect.semester, `${item.id} semester`);
      if (item.expect.examType !== undefined) assert.equal(intent.examType, item.expect.examType, `${item.id} examType`);
      if (item.expect.count !== undefined) assert.equal(intent.questionCount ?? null, item.expect.count, `${item.id} count`);
    } else if (cat === 'single_constraint') {
      const r = hub(item.prompt, item.context || {});
      if (item.expect.grade !== undefined) assert.equal(r.intent.grade, item.expect.grade, `${item.id} grade`);
      if (item.expect.subject !== undefined) assert.equal(r.intent.subject, item.expect.subject, `${item.id} subject`);
      if (item.expect.semester !== undefined) assert.equal(r.intent.semester, item.expect.semester, `${item.id} semester`);
      if (item.expect.examType !== undefined) assert.equal(r.intent.examType, item.expect.examType, `${item.id} examType`);
    } else if (cat === 'scope_conflicts') {
      if (item.kind === 'restricted_final') {
        const s = search('ف' + item.scope.semester, { grade: item.scope.gradeId, subject: item.scope.subjectId, examType: 'final', edition: '1447' });
        assert.equal(s.models.length, 0, `${item.id} must hide restricted final from public search`);
        const d = await generateWisaaQuestions(bankEnv, { mode: 'bank', count: 1, types: ['mcq'], examType: 'final', edition: '1447', ...item.scope });
        assert.equal(d.quality.practiceOnly, true, `${item.id} must stay practiceOnly`);
      } else if (item.kind === 'dual_semester') {
        const r = hub(item.prompt);
        assert.deepEqual(r.intent.requestedSemesters, [1, 2], `${item.id} dual semesters`);
        assert.equal(r.models.length, 0, `${item.id} must not merge two semesters`);
      } else if (item.kind === 'nafes_out_of_scope') {
        const d = await generateWisaaQuestions(bankEnv, { mode: 'bank', examType: 'nafes', subjectId: 'science', gradeId: 'p3', count: 5 });
        assert.equal(d.questions.length, 0, `${item.id} must not silently swap p3 science nafes`);
        assert.match(d.note, /القراءة أو الرياضيات/);
      } else if (item.kind === 'license_specialty') {
        const r = hub(item.prompt);
        assert.equal(r.models.length, 0);
        assert.match(r.noticeAr, /التخصصية/);
      } else if (item.kind === 'central_guard') {
        const d = await generateWisaaQuestions(bankEnv, { mode: 'bank', examType: 'central', edition: '1448', ...item.scope });
        assert.equal(d.simulationOnly, true);
        assert.equal(d.officialAttributionVerified, false);
        assert.match(d.note, /إدارة التعليم/);
      } else if (item.kind === 'independent_course') {
        const r = hub(item.prompt);
        assert.equal(r.models.length, 0, `${item.id} independent course must not force-merge into general science/bio`);
      }
    } else if (cat === 'reference_safety') {
      if (item.kind === 'url_reject') {
        assert.throws(() => validateReferenceFile(item.prompt));
      } else {
        const ref = { text: item.prompt, source: { type: 'pdf', coverageReport: { requiresReview: true } } };
        assert.throws(() => validateReferenceSelection(item.prompt, ref, { reviewed: true }), e => e.code === item.expectCode);
      }
    } else if (cat === 'offline_quota') {
      if (item.kind === 'lesson_deficit') {
        const d = await generateWisaaQuestions(bankEnv, { mode: 'bank', ...item.scope });
        assert.ok(d.deficit > 0, `${item.id} must report honest deficit`);
        assert.equal(d.questions.length + d.deficit, item.scope.count);
      } else if (item.kind === 'no_provider') {
        const d = await generateWisaaQuestions({}, { mode: 'ai', count: 3, types: ['mcq'], ...item.scope });
        assert.equal(d.questions.length, 0, `${item.id} offline AI without provider must not fabricate questions`);
      } else if (item.kind === 'quota_all_3_keys') {
        const origFetch = globalThis.fetch;
        const tried = [];
        globalThis.fetch = async (url, init) => {
          tried.push(init?.headers?.['x-goog-api-key'] || new URL(url).searchParams.get('key'));
          return new Response(JSON.stringify({ error: { message: 'RESOURCE_EXHAUSTED' } }), { status: 429 });
        };
        try {
          const d = await generateWisaaQuestions(
            { GEMINI_API_KEY: 'k1', GEMINI_API_KEY_2: 'k2', GEMINI_API_KEY_3: 'k3' },
            { mode: 'ai', count: 3, types: ['mcq'], ...item.scope }
          );
          assert.deepEqual(tried, ['k1', 'k2', 'k3'], `${item.id} must rotate all 3 Gemini keys`);
          assert.equal(d.questions.length, 0, `${item.id} must not fabricate items when all 3 keys hit 429`);
        } finally {
          globalThis.fetch = origFetch;
        }
      }
    } else if (cat === 'arithmetic_key_audit') {
      const checkRes = verifyMathItem(item.question);
      const ready = evaluateAssessmentReadiness([item.question], { teacherApproved: true });
      if (item.expectWrong) {
        if (ready.exportReady) knownWrongKeysAllowed++;
        assert.ok(checkRes.errors.length > 0, `${item.id} planted wrong key must be caught`);
        assert.equal(ready.exportReady, false, `${item.id} planted wrong key must block export`);
      } else {
        assert.deepEqual(checkRes.errors, [], `${item.id} valid math item falsely flagged: ${checkRes.errors}`);
        assert.equal(ready.exportReady, true, `${item.id} valid math item must be export-ready`);
      }
    } else {
      throw new Error(`Unknown category: ${cat}`);
    }
    byCategory[cat].passed++;
  } catch (err) {
    byCategory[cat].failed++;
    failures.push({ id: item.id, category: cat, error: String(err?.message || err) });
  }
}

const total = fixture.prompts.length;
const passed = total - failures.length;
const summary = {
  suite: 'check-wisaa-v06-holdout-120',
  fixtureSha256,
  total,
  passed,
  failed: failures.length,
  passRatePct: +(passed * 100 / total).toFixed(2),
  knownWrongKeysAllowed,
  byCategory,
  failures: failures.slice(0, 15),
};
console.log(JSON.stringify(summary, null, 2));
if (failures.length || knownWrongKeysAllowed > 0) process.exitCode = 1;
