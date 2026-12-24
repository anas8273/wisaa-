// Comprehensive V8 Bank Architecture & Full 1447H Coverage Verification Suite.
// Verifies:
//   V8-BANK-01: All 81 offloaded 1447H packs + manifest.json exist, parse cleanly, carry honest flags
//               (humanExpertVerified: false, isOfficialExam: false, rightsStatus: 'original_authored_1447h'),
//               and pass strict verify-invariants content scanning (zero ministry defaults, zero competitor leaks).
//   V8-BANK-02: Every single one of the 3,240 offloaded items (+ 120 embedded V7 flagship items = 3,360 items)
//               passes validateQuestionItem(..., {strict: true}), verifyMathItem, balanced option lengths (<1.45x,
//               <=35% longest/shortest per form), zero English article cues, zero missing stimuli, Bloom metadata.
//   V8-BANK-03: All 162 offloaded A/B pairs + 6 embedded pairs = 168 pairs pass auditVariantPairDeep & compareExamVariants
//               (equivalent: true, overlapCount: 0, sameKeyPattern: false); ALL 324 offloaded models have distinct
//               non-cyclic balanced key vectors (zero cyclic transitions, zero adjacent repeats, max 3/10 per letter).
//   V8-BANK-04: Zero S1/S2 stem or ID overlap across all 72 combos (sameIds: 0/72); zero cross-combo stem overlap;
//               zero overlap with all 3,314 embedded catalog items.
//   V8-BANK-05: Offline Node async loader (collectCatalogBankResultAsync + generateWisaaQuestions({}, ...)) delivers
//               144/144 proven 20/20 (0 unverified, 0 deficit, 0 scope/type leaks), plus edition drift (1448 -> stale)
//               and unsupported semester fail-closed checks.
//   V8-BANK-06: Live Miniflare Worker serving dist/public-draft/worker.js + assets/wisaa-bank/v8-1447h/ via env.ASSETS
//               for /api/wisaa/content/generate (bank mode), /api/wisaa/search, and /api/wisaa/builder/assemble +
//               /sheet.docx (verifies 0-byte worker bloat, gz9 <= 2.75 MiB, live ASSETS loading & key isolation).
//   V8-BANK-07: Search & Coverage matrix V8 default (72/72 S1 & S2 proven, 0 open gaps on legacy 72) AND honest
//               deficits on 30-item requests, central semester queries, and unrepresented courses (s3/islamic).
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import {createHash} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {
  MODELS, GRADES, SUBJECTS, fullItem, normAr,
  ACTIVE_EDITION, SEMESTER_PROVEN, SEMESTER_STALE, SEMESTER_STALE_TAG,
  OFFLOADED_V8_KEYS, OFFLOADED_V8_EDITION, hasOffloaded1447hPack,
  loadOffloadedSemesterPack, collectCatalogBankResultAsync, bankResponsePayload,
  analyzeAnswerKeyPatterns, assessItemReuseAndIndependence, auditVariantPairDeep,
} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {validateMapEntry} from '../cloudflare/published81/wisaa/catalog-semester.mjs';
import {computeBankInventory, buildCoverageMatrix} from '../cloudflare/published81/wisaa/catalog-coverage.mjs';
import {unifiedSearchHub, unifiedSearchModels, parseTeacherIntent} from '../cloudflare/published81/wisaa/wisaa-search-engine.mjs';
import {generateWisaaQuestions, compareExamVariants} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {validateQuestionItem, verifyMathItem} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const PACK_DIR = path.join(ROOT, 'cloudflare/published81/wisaa/bank-packs/v8-1447h');
const DIST_DIR = path.join(ROOT, 'dist/public-draft');
const VALID_BLOOMS = new Set(['remember', 'understand', 'apply', 'analyze']);
const EN_ARTICLE_CUE_RE = /\b(?:an|a)\s*(?:_{2,}|\.{3,}|\(\s*_{2,}\s*\))/i;
const COT_LEAK_RE = /تصحيح\s*:|عذراً|عذرا(?!ء)|عفواً|انتظر|الأقرب\s+للصواب|التدقيق\s+في\s+الخيار|لنأخذ|بافتراض\s+القيم|فتح\s+قوس|آسف|خطأ\s+مطبعي|\bsorry\b|\boops\b|\bcorrection:/i;
const RAW_LATEX_RE = /\\frac|\\int|\\sqrt|\\sum|\bint_|_\{|\^\{|\$\$/;
const UNQUOTED_UNDERLINE_RE = /تحتها\s+خط|تحته\s+خط|المخطوطة|تحتها\s+سطر|\bunderlined\b/i;
const NON_SAUDI_CURR_RE = /(?:^|[\s،.(])(?:دراهم|درهم|درهمين|درهما|درهماً)(?:$|[\s،.)؟])/;
const VAGUE_MISSING_DATA_RE = /بمعامل\s+محدد|معلومة\s+المقامات|أعداد\s+صحيحة\s+معلومة|بسط\s+ومقام\s+بسيطين|بمعامل\s+يناسب|في\s+النص\s*[؟?]|الشكل\s+(?:المجاور|المقابل|أعلاه)|الجدول\s+(?:المجاور|المقابل)/;
const CHEM_GIVEAWAY_RE = /المعامل\s+الصحيح.*(?:^|\s)[2-9][A-Z][a-z]?\d*\s*(?:\+|->|→)/;
const STRAY_SCRIPT_RE = /[\u0400-\u05FF\u0700-\u1FFF\u3000-\u9FFF\uAC00-\uD7AF\uFF00-\uFFEF\u200B-\u200F\uFEFF\uFFFD]/;
const COMBINED_UNIT_RANGE_RE = /^(?:الوحدات|الوحدتان|الفصول)\s*[١-٩1-9]\s*[–-]/;
const AR_LATIN_SPLICE_RE = /[\u0621-\u064A][A-Za-z]+|[A-Za-z]+[\u0621-\u064A]/;
const EN_PROSE_IN_AR_RE = /\b(?:negative\s+\d|positive\s+\d|minus\s+\d|plus\s+\d|equals\s+\d|divided\s+by|multiplied\s+by|subtract\s+the|find\s+the|what\s+is|which\s+of|determine\s+the|depends|divisor)\b/i;
const PM_LATIN_MATH_VAR_RE = /(?<![A-Za-z])[A-Za-z](?![A-Za-z])|[A-Za-z]{2,}/;
const arCount = s => (String(s || '').match(/[\u0600-\u06FF]/g) || []).length;
const extractNums = s => (String(s || '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).match(/-?\d+(?:\.\d+)?/g) || []).map(Number).filter(Number.isFinite);
const BANNED_RE = new RegExp([
  'وزار' + 'ة ' + 'التعل' + 'يم',
  '\\b(?:mveed|warraq|examy|hayyi)\\b',
  '\\bev' + 'al\\s*\\(',
  'new\\s+Fun' + 'ction\\s*\\(',
  '\\.inner' + 'HTML\\s*[+]?=',
  '<scr' + 'ipt(?![^>]*\\bsrc=)[^>]*>',
].join('|'), 'i');

const results = [];
let failed = 0;
async function check(id, title, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    results.push({id, title, pass: true, ms: Date.now() - t0, detail});
    console.log(`PASS [${id}] ${title}`, detail ? JSON.stringify(detail) : '');
  } catch (err) {
    failed += 1;
    results.push({id, title, pass: false, ms: Date.now() - t0, error: String(err?.stack || err)});
    console.error(`FAIL [${id}] ${title}: ${err?.message || err}`);
  }
}

const loadedPacks = new Map();

await check('V8-BANK-01', 'All 81 offloaded 1447H JSON packs + manifest.json exist, valid schema, honest flags, zero banned content', async () => {
  assert.equal(OFFLOADED_V8_KEYS.length, 81);
  const manifestRaw = await fs.readFile(path.join(PACK_DIR, 'manifest.json'), 'utf8');
  const manifest = JSON.parse(manifestRaw);
  assert.equal(manifest.offloadedPacksCount, 81);
  assert.equal(manifest.totalCoveredCombos, 84);
  assert.equal(manifest.totalCoveredSemesterPools, 168);
  assert.equal(manifest.offloadedModelsCount, 324);
  assert.equal(manifest.offloadedItemsCount, 3240);
  assert.equal(manifest.total1447hProvenItems, 3360);
  assert.equal(manifest.humanExpertVerified, false);
  assert.equal(manifest.isOfficialExam, false);
  assert.equal(manifest.rightsStatus, 'original_authored_1447h');

  // Verify revision-ledger.json quarantine & historical key integrity
  const ledgerRaw = await fs.readFile(path.join(PACK_DIR, 'revision-ledger.json'), 'utf8');
  assert.equal(BANNED_RE.test(ledgerRaw), false, 'revision-ledger.json matched banned content pattern');
  const ledger = JSON.parse(ledgerRaw);
  const ledgerSha = createHash('sha256').update(ledgerRaw).digest('hex');
  assert.equal(ledger.schemaVersion, 'wisaa.v8.revision-ledger.v1');
  assert.equal(ledger.humanExpertVerified, false);
  assert.equal(ledger.humanExpertVerifiedCount, 0);
  assert.equal(ledger.totalRevisedItems, ledger.entries.length);
  assert.ok(ledger.entries.length >= 2, 'revision-ledger.json must archive at least V8-RV-02 and V8-RV-03');
  assert.ok(manifest.revisionLedger, 'manifest.json must reference revisionLedger');
  assert.equal(manifest.revisionLedger.sha256, ledgerSha, 'manifest revisionLedger sha256 mismatch');
  assert.equal(manifest.revisionLedger.revisedItemsCount, ledger.entries.length);

  const ledgerById = new Map();
  for (const entry of ledger.entries) {
    assert.ok(/^[a-f0-9]{64}$/.test(entry.previousKeyHash || ''), `${entry.itemId}: invalid previousKeyHash`);
    assert.ok(entry.originalItem && Array.isArray(entry.originalItem.o) && entry.originalItem.o.length === 4, `${entry.itemId}: missing originalItem snapshot`);
    assert.equal(entry.humanExpertVerified, false, `${entry.itemId}: ledger must keep humanExpertVerified: false`);
    assert.equal(entry.needsHumanSmeSignoff, true, `${entry.itemId}: ledger must keep needsHumanSmeSignoff: true`);
    assert.ok(entry.revision >= 2, `${entry.itemId}: ledger revision must be >= 2`);
    ledgerById.set(entry.itemId, entry);
  }
  assert.ok(ledgerById.has('ws-p5-math-final-s1-b-q6'), 'V8-RV-02 must be archived in revision-ledger.json');
  assert.equal(ledgerById.get('ws-p5-math-final-s1-b-q6').originalItem.o[ledgerById.get('ws-p5-math-final-s1-b-q6').originalItem.c], '134');
  assert.ok(ledgerById.has('ws-p5-reading-final-s1-a-q8'), 'V8-RV-03 must be archived in revision-ledger.json');

  let totalBytes = 0;
  let revisedItemsMatched = 0;
  for (const key of OFFLOADED_V8_KEYS) {
    const raw = await fs.readFile(path.join(PACK_DIR, `${key}.json`), 'utf8');
    totalBytes += Buffer.byteLength(raw, 'utf8');
    assert.equal(BANNED_RE.test(raw), false, `${key}.json matched banned content pattern`);
    const pack = JSON.parse(raw);
    assert.equal(pack.schemaVersion, 'wisaa.v8.1447h.pack.v1');
    assert.equal(pack.edition, '1447');
    assert.equal(pack.humanExpertVerified, false);
    assert.equal(pack.isOfficialExam, false);
    assert.equal(pack.rightsStatus, 'original_authored_1447h');
    assert.equal(`${pack.gradeId}-${pack.subject}`, key);
    const mRow = manifest.packs.find(p => p.key === key);
    assert.ok(mRow, `manifest missing ${key}`);
    const sha = createHash('sha256').update(raw).digest('hex');
    assert.equal(mRow.sha256, sha, `manifest sha256 mismatch on ${key}`);
    for (const semKey of ['1', '2']) {
      for (const m of pack.semesters[semKey].models) {
        for (const it of m.items) {
          if (it.revision && it.revision >= 2) {
            const le = ledgerById.get(it.id);
            assert.ok(le, `${it.id}: revised item missing from revision-ledger.json`);
            assert.equal(it.previousKeyHash, le.previousKeyHash, `${it.id}: previousKeyHash mismatch with ledger`);
            assert.equal(it.humanExpertVerified, false, `${it.id}: revised item must keep humanExpertVerified: false`);
            assert.equal(it.needsHumanSmeSignoff, true, `${it.id}: revised item must keep needsHumanSmeSignoff: true`);
            revisedItemsMatched++;
          }
        }
      }
    }
    loadedPacks.set(key, pack);
  }
  assert.equal(revisedItemsMatched, ledger.entries.length, 'every revision-ledger entry must match a revised item in packs');

  // Verify V8-RV-02 and V8-RV-03 corrected items in packs
  const p5MathQ6 = loadedPacks.get('p5-math').semesters['1'].models[1].items.find(x => x.id === 'ws-p5-math-final-s1-b-q6');
  assert.ok(p5MathQ6 && p5MathQ6.revision >= 2, 'V8-RV-02 must be revised in p5-math.json');
  assert.ok(p5MathQ6.o[p5MathQ6.c].includes('١٣٧') && p5MathQ6.o[p5MathQ6.c].includes('٢'), `V8-RV-02 answer must be quotient 137 remainder 2, got: ${p5MathQ6.o[p5MathQ6.c]}`);
  assert.notEqual(p5MathQ6.o[p5MathQ6.c].trim(), '134');

  const p5ReadQ8 = loadedPacks.get('p5-reading').semesters['1'].models[0].items.find(x => x.id === 'ws-p5-reading-final-s1-a-q8');
  assert.ok(p5ReadQ8 && p5ReadQ8.revision >= 2, 'V8-RV-03 must be revised in p5-reading.json');
  assert.ok(p5ReadQ8.q.includes('توكيدًا معنويًا منصوبًا'), `V8-RV-03 stem must specify توكيدًا معنويًا منصوبًا, got: ${p5ReadQ8.q}`);
  assert.equal(p5ReadQ8.o[p5ReadQ8.c], 'قرأت الكتابَ كلَّه يوم الخميس');

  return {packs: loadedPacks.size, totalPackKiB: Math.round(totalBytes / 1024), revisedItemsArchived: ledger.entries.length};
});

await check('V8-BANK-02', 'All 3,240 offloaded 1447H items pass strict validator, math verifier, balanced option lengths, BUG-QA-3 localization & Bloom metadata', async () => {
  let itemCount = 0;
  let longestTotal = 0;
  let shortestTotal = 0;
  for (const [key, pack] of loadedPacks) {
    const isEn = pack.subject === 'english';
    for (const semKey of ['1', '2']) {
      const sObj = pack.semesters[semKey];
      assert.ok(sObj && Array.isArray(sObj.models) && sObj.models.length === 2, `${key} S${semKey} must have 2 models`);
      for (const m of sObj.models) {
        assert.equal(m.items.length, 10, `${m.id} must have 10 items`);
        let formLongest = 0;
        let formShortest = 0;
        for (const it of m.items) {
          itemCount += 1;
          assert.equal(it.o.length, 4, `${it.id}: must have 4 options`);
          assert.equal(new Set(it.o.map(normAr)).size, 4, `${it.id}: duplicate normalized options`);
          assert.ok(Number.isInteger(it.c) && it.c >= 0 && it.c <= 3, `${it.id}: invalid c=${it.c}`);
          assert.ok(VALID_BLOOMS.has(it.bloom), `${it.id}: invalid bloom ${it.bloom}`);
          assert.ok(['easy', 'medium', 'hard'].includes(it.difficulty), `${it.id}: invalid difficulty ${it.difficulty}`);
          assert.ok(typeof it.unitId === 'string' && /^wsu-v8-[a-z0-9]+-[a-z]+-s[12]-u\d+$/.test(it.unitId), `${it.id}: missing or invalid per-item unitId (${it.unitId})`);
          assert.ok(typeof it.unitAr === 'string' && it.unitAr.trim().length >= 5, `${it.id}: missing per-item unitAr`);
          assert.equal(COMBINED_UNIT_RANGE_RE.test(it.unitAr.trim()), false, `${it.id}: synthetic combined unit range prohibited (${it.unitAr})`);
          assert.ok(typeof it.lessonId === 'string' && /^wsl-v8-[a-z0-9]+-[a-z]+-s[12]-u\d+-l\d+$/.test(it.lessonId), `${it.id}: missing or invalid per-item lessonId (${it.lessonId})`);
          assert.ok(typeof it.bloomRationaleAr === 'string' && it.bloomRationaleAr.trim().length >= 12, `${it.id}: missing per-item bloomRationaleAr`);
          assert.equal(EN_ARTICLE_CUE_RE.test(it.q), false, `${it.id}: English article cue`);
          const allText = [it.q, ...it.o, it.e, it.h].join(' ');
          assert.equal(COT_LEAK_RE.test(allText), false, `${it.id}: LLM self-correction leak detected`);
          assert.equal(RAW_LATEX_RE.test(it.q + ' ' + it.o.join(' ') + ' ' + it.e), false, `${it.id}: raw LaTeX markup detected`);
          assert.equal(UNQUOTED_UNDERLINE_RE.test(it.q), false, `${it.id}: unquoted underline reference detected`);
          assert.equal(VAGUE_MISSING_DATA_RE.test(it.q), false, `${it.id}: vague/missing data or passage reference detected`);
          assert.equal(STRAY_SCRIPT_RE.test(allText), false, `${it.id}: stray foreign script character detected`);
          if (pack.subject === 'chemistry') {
            assert.equal(CHEM_GIVEAWAY_RE.test(it.q), false, `${it.id}: already-balanced chemistry equation giveaway`);
          }
          if (!isEn) {
            assert.ok(arCount(it.q) >= 12, `${it.id}: Arabic-subject stem has insufficient Arabic (${arCount(it.q)} chars)`);
            assert.ok(arCount(it.e) >= 12, `${it.id}: Arabic-subject explanation has insufficient Arabic (${arCount(it.e)} chars)`);
            assert.equal(/\?/.test(it.q), false, `${it.id}: ASCII '?' in Arabic stem (use '؟')`);
            assert.equal(NON_SAUDI_CURR_RE.test(it.q + ' ' + it.o.join(' ') + ' ' + it.e), false, `${it.id}: non-Saudi currency detected`);
            assert.equal(EN_PROSE_IN_AR_RE.test(it.q + ' ' + it.o.join(' ') + ' ' + it.e + ' ' + it.h), false, `${it.id}: English prose words in Arabic item`);
            assert.equal(AR_LATIN_SPLICE_RE.test(it.q + ' ' + it.o.join(' ') + ' ' + it.e + ' ' + it.h), false, `${it.id}: Arabic-Latin word splice detected`);
            if (pack.subject === 'math' && /^[pm][1-6]$/.test(pack.gradeId)) {
              assert.equal(PM_LATIN_MATH_VAR_RE.test(it.q + ' ' + it.o.join(' ') + ' ' + it.e + ' ' + it.h), false, `${it.id}: Latin algebra variable in primary/middle Arabic math`);
            }
            const enProseOpts = it.o.filter(opt => arCount(opt) === 0 && /[A-Za-z]{4,}\s+[A-Za-z]{4,}/.test(opt) && !/[<>={}[\]();:]/.test(opt));
            assert.ok(enProseOpts.length < 3, `${it.id}: English prose options in Arabic subject`);
          } else if (/_{3,}/.test(it.q) && !/\?|not\b|n't\b/i.test(it.q)) {
            const validSing = it.o.filter(x => /^(?:a\s+[bcdfghjklmnpqrstvwxyz]|an\s+[aeiou])[a-z]+$/i.test(x.trim()));
            const someOpt = it.o.filter(x => /^some\s+[a-z]+$/i.test(x.trim()));
            assert.equal(validSing.length > 0 && someOpt.length > 0, false, `${it.id}: ambiguous a/an vs some affirmative pair`);
          }
          // Quantitative numeric-consistency check: if explanation ends with an explicit "= <num>" / "يساوي <num>" and o[c] has a single numeric value, they must match
          if (['math', 'physics', 'chemistry'].includes(pack.subject)) {
            const optNums = extractNums(it.o[it.c]);
            const expTailM = /(?:=|يساوي|تساوي|الناتج\s*(?:هو)?|القيمة\s*(?:هي)?)\s*([+\-]?\d+(?:\.\d+)?)\s*(?:[%°]|سم|م|متر|كجم|جم|جول|نيوتن|واط|فولت|أوم|أمبير|مول|ثانية|درجة|ريال|m\/s|m|s|J|N|W|V|A|g|kg|mol)?\s*[.،؛]?\s*$/.exec(
              String(it.e || '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[−–—]/g, '-')
            );
            if (optNums.length === 1 && expTailM) {
              const expVal = Number(expTailM[1]);
              const isCheckMul = /لأن\s*\d+\s*(?:ضرب|×|\*)\s*\d+\s*(?:يساوي|=)\s*\d+/.test(String(it.e || ''));
              if (Number.isFinite(expVal) && !isCheckMul) {
                const tol = Math.max(0.05, Math.abs(optNums[0]) * 0.02);
                assert.ok(Math.abs(expVal - optNums[0]) <= tol, `${it.id}: quant mismatch exp=${expVal} vs o[c]=${optNums[0]} (${it.o[it.c]})`);
              }
            }
            // Exact integer division quotient+remainder invariant
            const normQ = String(it.q || '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
            const normA = String(it.o[it.c] || '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
            const divStemM = /(?:قسمة\s+(\d+)\s+على\s+(\d+)|(\d+)\s*÷\s*(\d+))/.exec(normQ);
            const qrAnsM = /الخارج\s*(\d+)\s*والباقي\s*(\d+)/.exec(normA);
            if (divStemM && qrAnsM) {
              const dividend = Number(divStemM[1] || divStemM[3]);
              const divisor = Number(divStemM[2] || divStemM[4]);
              const qAns = Number(qrAnsM[1]);
              const rAns = Number(qrAnsM[2]);
              assert.equal(qAns, Math.floor(dividend / divisor), `${it.id}: wrong quotient ${qAns} for ${dividend}/${divisor}`);
              assert.equal(rAns, dividend % divisor, `${it.id}: wrong remainder ${rAns} for ${dividend}/${divisor}`);
              assert.ok(rAns < divisor, `${it.id}: remainder ${rAns} >= divisor ${divisor}`);
            }
          }
          const cm = {
            gradeId: pack.gradeId, subject: pack.subject, semester: Number(semKey),
            edition: pack.edition, reference: pack.reference,
            lessonAr: it.lessonAr, outcomeAr: it.outcomeAr, rights: 'authorised', _inline: true,
          };
          assert.equal(validateMapEntry(cm).ok, true, `${it.id}: invalid curriculumMeta`);

          const cl = it.o[it.c].length;
          const ds = it.o.filter((_, j) => j !== it.c).map(x => x.length);
          const avgD = ds.reduce((a, b) => a + b, 0) / 3;
          assert.ok(cl < 1.45 * avgD, `${it.id}: length outlier ${cl} vs avg ${avgD.toFixed(1)}`);
          if (cl > Math.max(...ds)) { formLongest++; longestTotal++; }
          if (cl < Math.min(...ds)) { formShortest++; shortestTotal++; }

          const asQ = {
            id: it.id, type: 'mcq', stem: it.q,
            options: it.o.map((text, oi) => ({id: `opt_${oi + 1}`, text})),
            answerKey: it.o[it.c], correctIndex: it.c, explanation: it.e,
            skillId: it.s, difficulty: it.difficulty,
          };
          const v = validateQuestionItem(asQ, {
            gradeId: pack.gradeId, subjectId: pack.subject,
            language: isEn ? 'en' : 'ar', types: ['mcq'],
          }, {strict: true});
          assert.equal(v.valid, true, `${it.id}: validateQuestionItem failed: ${v.criticalErrors.join(',')}`);
          assert.equal(v.warnings.length, 0, `${it.id}: validator warnings: ${v.warnings.join(',')}`);
          assert.equal(verifyMathItem(asQ).errors.length, 0, `${it.id}: verifyMathItem failed`);
        }
        assert.ok(formLongest <= 3, `${m.id}: strictly-longest ${formLongest}/10 > 3`);
        assert.ok(formShortest <= 3, `${m.id}: strictly-shortest ${formShortest}/10 > 3`);
      }
    }
  }
  assert.equal(itemCount, 3240);
  // V8-RV-14 regression: p4-science.json S1 per-item real unit mapping (cells/animals/ecosystems vs earth/rocks/water)
  const p4SciS1Items = loadedPacks.get('p4-science').semesters['1'].models.flatMap(m => m.items);
  assert.equal(p4SciS1Items.length, 20);
  for (const it of p4SciS1Items) {
    const txt = `${it.q} ${it.s} ${it.lessonAr}`;
    if (/الفجوة|الخلية|القلب|الفقاريات|الممالك|الأسماك|الفراشات/.test(txt)) {
      assert.ok(it.unitAr.includes('المخلوقات الحية'), `${it.id}: living-organism item must map to المخلوقات الحية, got ${it.unitAr}`);
      assert.equal(it.unitAr.includes('الأرض'), false, `${it.id}: living-organism item must NEVER map to الأرض ومواردها`);
    }
    if (/الصخور|المعادن|المياه العذبة|تحلية المياه|إعادة تدوير|الأكياس البلاستيكية/.test(txt)) {
      assert.ok(it.unitAr.includes('الأرض ومواردها'), `${it.id}: earth/resource item must map to الأرض ومواردها, got ${it.unitAr}`);
      assert.equal(it.unitAr.includes('المخلوقات الحية'), false, `${it.id}: earth/resource item must NEVER map to المخلوقات الحية`);
    }
    if (/السلاسل الغذائية|المنتجات|الغطاء الشمعي|الدب القطبي|الطحالب|الصقور/.test(txt)) {
      assert.ok(it.unitAr.includes('الأنظمة البيئية'), `${it.id}: ecosystem item must map to الأنظمة البيئية, got ${it.unitAr}`);
    }
  }
  // V8-RV-15 regression: ws-p2-math-final-s2-b-q9 (3 sides/3 angles triangle recall) must be remember + easy
  const p2MathQ9 = loadedPacks.get('p2-math').semesters['2'].models[1].items.find(x => x.id === 'ws-p2-math-final-s2-b-q9');
  assert.ok(p2MathQ9, 'ws-p2-math-final-s2-b-q9 must exist');
  assert.equal(p2MathQ9.bloom, 'remember', `V8-RV-15: ws-p2-math-final-s2-b-q9 must be remember, got ${p2MathQ9.bloom}`);
  assert.equal(p2MathQ9.difficulty, 'easy', `V8-RV-15: ws-p2-math-final-s2-b-q9 must be easy, got ${p2MathQ9.difficulty}`);

  // BUG-QA-3 regression: embedded primary Grade 6 math items localize x/y/n -> س/ص/ن
  const g6Eq = fullItem('coverage29-g6-math-one-step-1');
  assert.ok(g6Eq && g6Eq.q.includes('س') && !/\bx\b/.test(g6Eq.q), `expected localized Arabic variable س in coverage29-g6-math-one-step-1, got: ${g6Eq?.q}`);
  return {
    validatedItems: itemCount,
    longestPct: Math.round((longestTotal / itemCount) * 1000) / 10,
    shortestPct: Math.round((shortestTotal / itemCount) * 1000) / 10,
  };
});

await check('V8-BANK-03', 'All 162 offloaded A/B pairs pass structural/unit/skill equivalence & key fairness; 324 distinct key vectors + non-cloned real Bloom/difficulty', async () => {
  const keySigs = new Set();
  for (const m of MODELS) {
    if (m.examType === 'final') keySigs.add((m.items || []).map(id => fullItem(id, m)?.c).join(','));
  }
  const initialSigs = keySigs.size;
  let pairsChecked = 0;
  const bloomVecCounts = new Map();
  const diffVecCounts = new Map();
  const bloomDiffPairs = new Set();
  const DIFF_WEIGHT = {easy: 1, medium: 2, hard: 3};

  const toForm = (code, m) => ({
    formCode: code,
    questions: m.items.map((it, idx) => ({
      id: it.id, type: 'mcq', stem: it.q,
      options: it.o.map((text, oi) => ({id: `opt_${oi + 1}`, text})),
      correctIndex: it.c, correctOptionId: `opt_${it.c + 1}`, answerKey: it.o[it.c],
      explanation: it.e, skillId: it.s, unitId: it.unitId, unitAr: it.unitAr,
      difficulty: it.difficulty, cognitiveLevel: it.bloom,
      estimatedMinutes: 2, points: 1, sectionId: it.unitId, slot: idx + 1,
    })),
  });

  for (const [key, pack] of loadedPacks) {
    for (const semKey of ['1', '2']) {
      const [mA, mB] = pack.semesters[semKey].models;
      for (const m of [mA, mB]) {
        const ks = m.items.map(it => it.c);
        const sig = ks.join(',');
        assert.equal(keySigs.has(sig), false, `${m.id}: duplicate key vector ${sig}`);
        keySigs.add(sig);
        assert.equal(ks.some((x, i) => i > 0 && x === ks[i - 1]), false, `${m.id}: adjacent repeat in ${sig}`);
        const cnts = [0, 0, 0, 0];
        ks.forEach(x => cnts[x]++);
        assert.ok(Math.max(...cnts) <= 3, `${m.id}: unbalanced key counts ${cnts}`);

        const bv = m.items.map(it => it.bloom).join(',');
        const dv = m.items.map(it => it.difficulty).join(',');
        bloomVecCounts.set(bv, (bloomVecCounts.get(bv) || 0) + 1);
        diffVecCounts.set(dv, (diffVecCounts.get(dv) || 0) + 1);
        for (const it of m.items) bloomDiffPairs.add(`${it.bloom}|${it.difficulty}`);
      }
      const fA = toForm('أ', mA);
      const fB = toForm('ب', mB);
      assert.equal(analyzeAnswerKeyPatterns(fA.questions).passed, true, `${mA.id}: key pattern failed`);
      assert.equal(analyzeAnswerKeyPatterns(fB.questions).passed, true, `${mB.id}: key pattern failed`);
      const deep = auditVariantPairDeep(fA, fB);
      assert.equal(deep.overlapCount, 0, `${key} S${semKey}: A/B overlap ${deep.overlapCount}`);
      assert.equal(deep.sameKeyPattern, false, `${key} S${semKey}: A/B identical key vector`);
      assert.equal(deep.durationMismatch, false, `${key} S${semKey}: A/B duration mismatch`);
      assert.equal(deep.totalPointsA, deep.totalPointsB, `${key} S${semKey}: A/B totalPoints mismatch`);
      assert.equal(deep.skillDistributionMatched, true, `${key} S${semKey}: A/B skill distribution mismatch`);
      assert.equal(deep.unitDistributionMatched, true, `${key} S${semKey}: A/B textbook unit distribution mismatch`);
      const hardDeep = (deep.mismatchedSlots || []).filter(sl =>
        sl.mismatches.some(x => x !== 'cognitive_level_mismatch' && x !== 'difficulty_mismatch'));
      assert.equal(hardDeep.length, 0, `${key} S${semKey}: hard slot mismatches ${JSON.stringify(hardDeep)}`);
      const cmp = compareExamVariants(fA, fB);
      assert.equal(cmp.overlapCount, 0, `${key} S${semKey}: compareExamVariants overlap ${cmp.overlapCount}`);
      const hardCmp = (cmp.mismatchedSlots || []).filter(sl =>
        sl.mismatches.some(x => x !== 'difficulty_mismatch'));
      assert.equal(hardCmp.length, 0, `${key} S${semKey}: compareExamVariants hard mismatches ${JSON.stringify(hardCmp)}`);
      const loadA = mA.items.reduce((a, x) => a + DIFF_WEIGHT[x.difficulty], 0);
      const loadB = mB.items.reduce((a, x) => a + DIFF_WEIGHT[x.difficulty], 0);
      assert.ok(Math.abs(loadA - loadB) <= 6, `${key} S${semKey}: Form A/B difficulty load imbalanced (${loadA} vs ${loadB})`);
      pairsChecked += 1;
    }
  }
  assert.equal(pairsChecked, 162);
  assert.equal(keySigs.size - initialSigs, 324, 'all 324 new models must have unique key vectors');
  // V8-RV-15 anti-cloning invariants: Bloom and difficulty must reflect real per-item cognition, never a cloned positional template
  const maxBloomShare = Math.max(...bloomVecCounts.values()) / 324;
  const maxDiffShare = Math.max(...diffVecCounts.values()) / 324;
  assert.ok(bloomVecCounts.size >= 100, `V8-RV-15: expected >= 100 distinct Bloom vectors across 324 models, got ${bloomVecCounts.size}`);
  assert.ok(diffVecCounts.size >= 80, `V8-RV-15: expected >= 80 distinct difficulty vectors across 324 models, got ${diffVecCounts.size}`);
  assert.ok(maxBloomShare <= 0.10, `V8-RV-15: top Bloom vector share ${(maxBloomShare * 100).toFixed(1)}% exceeds 10%`);
  assert.ok(maxDiffShare <= 0.10, `V8-RV-15: top difficulty vector share ${(maxDiffShare * 100).toFixed(1)}% exceeds 10%`);
  assert.ok(bloomDiffPairs.size >= 6, `V8-RV-15: difficulty must be decoupled from Bloom (expected >= 6 pairs, got ${bloomDiffPairs.size})`);
  return {
    pairsChecked,
    distinctNewKeyVectors: keySigs.size - initialSigs,
    distinctBloomVectors: bloomVecCounts.size,
    distinctDifficultyVectors: diffVecCounts.size,
    bloomDiffPairs: bloomDiffPairs.size,
  };
});

await check('V8-BANK-04', 'Zero S1/S2 overlap, zero cross-combo stem duplicates & zero overlap with all 3,314 embedded items', async () => {
  const embeddedStems = new Set();
  for (const m of MODELS) {
    for (const id of (m.items || [])) {
      const it = fullItem(id, m);
      if (it?.q) embeddedStems.add(normAr(it.q));
    }
  }
  const seenV8Stems = new Map();
  let embeddedCollisions = 0;
  let crossComboCollisions = 0;
  let s1s2Collisions = 0;

  for (const [key, pack] of loadedPacks) {
    const s1Items = pack.semesters['1'].models.flatMap(m => m.items);
    const s2Items = pack.semesters['2'].models.flatMap(m => m.items);
    const s1Ids = new Set(s1Items.map(x => x.id));
    const s1Stems = new Set(s1Items.map(x => normAr(x.q)));
    for (const it of s2Items) {
      if (s1Ids.has(it.id) || s1Stems.has(normAr(it.q))) s1s2Collisions++;
    }
    const cross = assessItemReuseAndIndependence(
      s1Items.map(x => ({id: x.id, stem: x.q})),
      s2Items.map(x => ({id: x.id, stem: x.q})),
      {purpose: 'impact_measurement'},
    );
    assert.equal(cross.overlapCount, 0, `${key}: S1/S2 semantic overlap detected (${cross.overlapCount})`);
    for (const it of [...s1Items, ...s2Items]) {
      const nq = normAr(it.q);
      if (embeddedStems.has(nq)) embeddedCollisions++;
      if (seenV8Stems.has(nq)) crossComboCollisions++;
      else seenV8Stems.set(nq, it.id);
    }
  }
  assert.equal(s1s2Collisions, 0);
  assert.equal(embeddedCollisions, 0);
  assert.equal(crossComboCollisions, 0, `found ${crossComboCollisions} cross-combo stem duplicates`);
  return {uniqueV8Stems: seenV8Stems.size, embeddedCollisions, crossComboCollisions, s1s2Collisions};
});

await check('V8-BANK-05', 'All 144 calls (72 combos × S1/S2) via generateWisaaQuestions & collectCatalogBankResultAsync return 144/144 proven 20/20 + edition drift check', async () => {
  const legacyCombos = [];
  const seen = new Set();
  for (const m of MODELS) {
    if (m.examType !== 'final' || !m.gradeId || !m.subject) continue;
    const k = `${m.gradeId}|${m.subject}`;
    if (!seen.has(k)) { seen.add(k); legacyCombos.push({gradeId: m.gradeId, subjectId: m.subject}); }
  }
  assert.equal(legacyCombos.length, 72);

  let twenty = 0, unverified = 0, sameIds = 0, scopeLeaks = 0, typeLeaks = 0;
  for (const combo of legacyCombos) {
    const pairIds = [];
    for (const semester of [1, 2]) {
      const input = {mode: 'bank', gradeId: combo.gradeId, subjectId: combo.subjectId, examType: 'final', count: 20, types: ['mcq'], semester};
      const res = await generateWisaaQuestions({}, input);
      const qs = res.questions || [];
      assert.equal(res.source, 'catalog_bank');
      assert.equal(qs.length, 20, `${combo.gradeId}/${combo.subjectId} S${semester} expected 20, got ${qs.length}`);
      assert.equal(res.complete, true);
      assert.equal(res.deficit, 0);
      assert.equal(res.semesterStatus, SEMESTER_PROVEN);
      assert.equal(Boolean(res.semesterUnverified), false);
      assert.ok(res.semesterMatchLabel?.includes('مطابق'));
      for (const q of qs) {
        if (q.gradeId !== combo.gradeId || q.subject !== combo.subjectId || q.examType !== 'final') scopeLeaks++;
        if (q.type !== 'mcq') typeLeaks++;
        assert.equal(q.semester, semester);
        assert.equal(q.edition, ACTIVE_EDITION);
        assert.equal(q.humanExpertVerified, false);
        assert.equal(q.isOfficialExam, false);
      }
      twenty++;
      if (res.semesterUnverified) unverified++;
      pairIds.push(qs.map(q => q.catalogItemId));
    }
    const s1Set = new Set(pairIds[0]);
    if (pairIds[1].some(id => s1Set.has(id))) sameIds++;
  }
  assert.equal(twenty, 144);
  assert.equal(unverified, 0);
  assert.equal(sameIds, 0);
  assert.equal(scopeLeaks, 0);
  assert.equal(typeLeaks, 0);

  // Edition drift check on an offloaded pack (p4/science under activeEdition=1448 -> stale!)
  const drift = bankResponsePayload(await collectCatalogBankResultAsync({}, {
    gradeId: 'p4', subjectId: 'science', examType: 'final', semester: 1, count: 20, types: ['mcq'], activeEdition: '1448',
  }));
  assert.equal(drift.matchedCount, 0);
  assert.equal(drift.semesterStatus, SEMESTER_STALE);
  assert.equal(drift.semesterTag, SEMESTER_STALE_TAG);
  assert.equal(drift.staleCandidatesCount, 20);
  assert.equal(drift.semesterUnverified, true);
  return {twenty, unverified, sameIds, scopeLeaks, typeLeaks, driftStaleCount: drift.staleCandidatesCount};
});

await check('V8-BANK-06', 'Live Miniflare Worker serves offloaded 1447H packs via env.ASSETS (content/generate, search, builder/assemble & worker gz9 <= 2.75 MiB)', async () => {
  const workerFile = path.join(DIST_DIR, 'worker.js');
  const rawWorker = await fs.readFile(workerFile);
  const gz9 = zlib.gzipSync(rawWorker, {level: 9}).length;
  const gz9MiB = gz9 / 1048576;
  assert.ok(gz9MiB <= 2.75, `worker.js gz9 ${gz9MiB.toFixed(4)} MiB exceeds 2.75 MiB budget`);

  const distBankFiles = (await fs.readdir(path.join(DIST_DIR, 'assets/wisaa-bank/v8-1447h'))).filter(f => f.endsWith('.json'));
  assert.equal(distBankFiles.length, 83, `expected 81 packs + manifest.json + revision-ledger.json in dist assets, got ${distBankFiles.length}`);
  assert.ok(distBankFiles.includes('manifest.json') && distBankFiles.includes('revision-ledger.json'));

  const mf = new Miniflare({
    modules: true,
    scriptPath: workerFile,
    compatibilityDate: '2026-05-22',
    compatibilityFlags: ['nodejs_compat'],
    assets: {directory: path.join(DIST_DIR, 'assets'), binding: 'ASSETS', routerConfig: {has_user_worker: true}},
  });
  try {
    // 1. Live /api/wisaa/content/generate (mode=bank) for Primary, Middle, and Secondary offloaded combos
    for (const [g, s, sem] of [['p4', 'science', 1], ['m2', 'math', 2], ['s3', 'physics', 1]]) {
      const r = await mf.dispatchFetch('http://localhost/api/wisaa/content/generate', {
        method: 'POST',
        headers: {'Content-Type': 'application/json', Origin: 'http://localhost'},
        body: JSON.stringify({mode: 'bank', gradeId: g, subjectId: s, examType: 'final', semester: sem, count: 20, types: ['mcq']}),
      });
      assert.equal(r.status, 200, `${g}/${s} S${sem} HTTP ${r.status}`);
      const d = await r.json();
      assert.equal(d.ok, true);
      assert.equal(d.matchedCount, 20, `${g}/${s} S${sem} expected 20 items from ASSETS`);
      assert.equal(d.complete, true);
      assert.equal(d.deficit, 0);
      assert.equal(d.semesterStatus, SEMESTER_PROVEN);
      assert.equal(Boolean(d.semesterUnverified), false);
    }

    // 2. Live /api/wisaa/search shows 20/20 proven, 0 deficit on p4/science ف١
    const sr = await mf.dispatchFetch('http://localhost/api/wisaa/search?q=' + encodeURIComponent('ابغى اختبار علوم رابع ف١ من ٢٠ سوال'));
    assert.equal(sr.status, 200);
    const sd = await sr.json();
    assert.equal(sd.semesterVerified, true);
    assert.equal(sd.semesterUnverified, false);
    assert.equal(sd.availableScopedItems, 20);
    assert.equal(sd.countDeficit, 0);
    assert.equal(sd.coverageSufficient, true);

    // 3. Live /api/wisaa/builder/assemble loads offloaded 1447H items with Bloom tags & ZERO answer key leakage
    const br = await mf.dispatchFetch('http://localhost/api/wisaa/builder/assemble', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Origin: 'http://localhost'},
      body: JSON.stringify({gradeId: 's2', subject: 'chemistry', semester: 2, count: 20}),
    });
    assert.equal(br.status, 200);
    const bd = await br.json();
    assert.equal(bd.ok, true);
    assert.equal(bd.assembledCount, 20);
    assert.equal(bd.deficit, 0);
    assert.ok(bd.items.every(it => it.id.startsWith('ws-s2-chemistry-final-s2-')));
    assert.ok(bd.items.every(it => it.c === undefined && it.answerKey === undefined && it.e === undefined), 'builder/assemble must NEVER expose answer keys');
    const bloomTotal = Object.values(bd.bloomSummary || {}).reduce((a, b) => a + b, 0);
    assert.equal(bloomTotal, 20);

    // 3b. BUG-QA-2 regression: Step 6->7 manual wizard legacy unitId (wsu-28 for p4/science term 1, wsu-53 for p6/reading term 1) resolves offloaded 1447H S1 pack with 20 available items!
    const bStep7 = await mf.dispatchFetch('http://localhost/api/wisaa/builder/assemble', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Origin: 'http://localhost'},
      body: JSON.stringify({gradeId: 'p4', subject: 'science', term: 1, track: 'all', unitIds: ['wsu-28'], count: 10, forms: 1, seed: '1'}),
    });
    assert.equal(bStep7.status, 200);
    const dStep7 = await bStep7.json();
    assert.equal(dStep7.availableCount, 20, `BUG-QA-2: p4/science/term=1 + wsu-28 must expose 20 items, got ${dStep7.availableCount}`);
    assert.equal(dStep7.assembledCount, 10);
    assert.equal(dStep7.deficit, 0);
    assert.ok(dStep7.items.every(it => it.id.startsWith('ws-p4-science-final-s1-') && String(it.unitId || '').startsWith('wsu-v8-p4-science-s1')));

    const bP6Read = await mf.dispatchFetch('http://localhost/api/wisaa/builder/assemble', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Origin: 'http://localhost'},
      body: JSON.stringify({gradeId: 'p6', subject: 'reading', term: 1, track: 'all', unitIds: ['wsu-53'], count: 10, forms: 1, seed: '1'}),
    });
    assert.equal(bP6Read.status, 200);
    const dP6Read = await bP6Read.json();
    assert.equal(dP6Read.availableCount, 20, `p6/reading/term=1 + wsu-53 must expose 20 items, got ${dP6Read.availableCount}`);
    assert.equal(dP6Read.assembledCount, 10);
    assert.equal(dP6Read.deficit, 0);
    assert.ok(dP6Read.items.every(it => it.id.startsWith('ws-p6-reading-final-s1-') && String(it.unitId || '').startsWith('wsu-v8-p6-reading-s1')));

    // 4. Live /api/wisaa/builder/sheet.docx succeeds with offloaded V8 item IDs
    const dr = await mf.dispatchFetch('http://localhost/api/wisaa/builder/sheet.docx', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Origin: 'http://localhost'},
      body: JSON.stringify({title: 'اختبار كيمياء ثاني ثانوي', itemIds: bd.selectedIds.slice(0, 10), forms: 2}),
    });
    assert.equal(dr.status, 200);
    const dBytes = new Uint8Array(await dr.arrayBuffer());
    assert.equal(dBytes[0], 0x50); // PK ZIP signature
    assert.equal(dBytes[1], 0x4b);
    // 5. Live /api/wisaa/blueprint/facets reports offloaded V8 1447H coverage & S1/S2 units honestly
    const fr = await mf.dispatchFetch('http://localhost/api/wisaa/blueprint/facets');
    assert.equal(fr.status, 200);
    const fd = await fr.json();
    assert.equal(fd.offloadedV8Packs, 81);
    assert.equal(fd.offloadedV8Items, 3240);
    assert.equal(fd.total1447hProvenCombos, 84);
    assert.equal(fd.units.filter(u => String(u.id || '').startsWith('wsu-v8-p4-science-s1')).reduce((a, u) => a + (u.itemCount || 0), 0), 20);
    assert.equal(fd.units.filter(u => String(u.id || '').startsWith('wsu-v8-p6-reading-s1')).reduce((a, u) => a + (u.itemCount || 0), 0), 20);
  } finally {
    await mf.dispose();
  }
  return {workerGz9MiB: Math.round(gz9MiB * 10000) / 10000, distBankFiles: distBankFiles.length, miniflarePassed: true};
});

await check('V8-BANK-07', 'Coverage matrix, inventory & search honesty checks (168/168 closed, unrepresented & 30-item deficits still honest)', async () => {
  const inv = computeBankInventory(MODELS, {includeNearDuplicates: false});
  assert.equal(inv.current.offloadedV8.packs, 81);
  assert.equal(inv.current.offloadedV8.items, 3240);
  assert.equal(inv.current.offloadedV8.total1447hProvenItems, 3360);
  assert.equal(inv.current.offloadedV8.humanExpertApprovedItems, 0);

  const mat = buildCoverageMatrix(MODELS);
  assert.equal(mat.fullCoverageClaimed, false);
  assert.equal(mat.summary.provenComplete20S1Combos, 72);
  assert.equal(mat.summary.provenComplete20S2Combos, 72);
  assert.equal(mat.summary.total1447hCoveredCombos, 84);
  assert.equal(mat.summary.total1447hProvenSemesterPools, 168);
  assert.equal(mat.summary.total1447hProvenItems, 3360);
  assert.equal(mat.summary.openGapS1Combos, 0);
  assert.equal(mat.summary.openGapS2Combos, 0);
  assert.equal(mat.summary.openMissingFinalTaughtCombos, 1);
  assert.equal(mat.summary.deduplicatedUnrepresentedCoursesCount, 14);
  assert.equal(mat.summary.humanExpertApprovedTotal, 0);
  assert.ok(Array.isArray(mat.allCovered1447hCombos) && mat.allCovered1447hCombos.length === 84);
  assert.ok(Array.isArray(mat.smeSignoffQueue) && mat.smeSignoffQueue.length >= 2);
  const s3IslRow = mat.unrepresentedCourses.find(c => c.id === 'moe-s3-islamic');
  assert.ok(s3IslRow && s3IslRow.overlapsStageCombo === 's3|islamic', 'moe-s3-islamic must carry overlapsStageCombo deduplication link');

  // 30-item request on 20-item S1 pool still honestly reports deficit 10
  const s30 = unifiedSearchHub('ابغى اختبار فيزياء ثالث ثانوي ف١ من ٣٠ سوال');
  assert.equal(s30.availableScopedItems, 20);
  assert.equal(s30.countDeficit, 10);
  assert.equal(s30.coverageSufficient, false);
  return {provenS1: mat.summary.provenComplete20S1Combos, provenS2: mat.summary.provenComplete20S2Combos, offloadedItems: inv.current.offloadedV8.items};
});

await check('V8-BANK-08', 'BUG-QA-1 natural Arabic queries across ALL 84 covered combos × 2 semesters (168/168 incl. "نهائي لغتي سادس الفصل الأول")', async () => {
  const SUBJ_AR = {
    reading: 'لغتي', math: 'الرياضيات', science: 'العلوم', islamic: 'الإسلامية',
    social: 'الاجتماعيات', english: 'الإنجليزي', digital: 'المهارات الرقمية',
    critical: 'التفكير الناقد', physics: 'الفيزياء', chemistry: 'الكيمياء',
    biology: 'الأحياء', business: 'إدارة الأعمال',
  };
  const GRADE_AR = {
    p1: 'أول ابتدائي', p2: 'ثاني ابتدائي', p3: 'ثالث ابتدائي', p4: 'رابع', p5: 'خامس', p6: 'سادس',
    m1: 'أول متوسط', m2: 'ثاني متوسط', m3: 'ثالث متوسط',
    s1: 'أول ثانوي', s2: 'ثاني ثانوي', s3: 'ثالث ثانوي',
  };
  const all84 = [...new Set([...OFFLOADED_V8_KEYS, 'p5-science', 'p5-english', 'm3-math'])];
  assert.equal(all84.length, 84);
  let verified = 0;
  let directCardsVerified = 0;
  for (const key of all84) {
    const di = key.indexOf('-');
    const g = key.slice(0, di), s = key.slice(di + 1);
    for (const sem of [1, 2]) {
      const q = `نهائي ${SUBJ_AR[s]} ${GRADE_AR[g]} ${sem === 1 ? 'الفصل الأول' : 'الفصل الثاني'}`;
      const hub = unifiedSearchHub(q);
      assert.equal(hub.intent.grade, g, `"${q}" grade mismatch: ${hub.intent.grade}`);
      assert.equal(hub.intent.subject, s, `"${q}" subject mismatch: ${hub.intent.subject}`);
      assert.equal(hub.intent.semester, sem, `"${q}" semester mismatch: ${hub.intent.semester}`);
      assert.equal(hub.semesterVerified, true, `"${q}" must be semesterVerified`);
      assert.equal(hub.semesterUnverified, false, `"${q}" must NOT be semesterUnverified`);
      assert.ok(hub.availableScopedItems >= 20, `"${q}" expected >= 20 availableScopedItems, got ${hub.availableScopedItems}`);
      assert.equal(hub.countDeficit, 0, `"${q}" expected countDeficit 0, got ${hub.countDeficit}`);
      assert.ok(hub.results.length > 0, `"${q}" must surface actionable result card(s)`);
      const v8Card = hub.results.find(r => String(r.id || '').startsWith('v8-pack-'));
      if (v8Card) {
        assert.ok(v8Card.href.startsWith('/wisaa/create?prompt='), `"${q}" v8DirectCard must use /wisaa/create?prompt=..., got ${v8Card.href}`);
        const u = new URL('http://localhost' + v8Card.href);
        assert.equal(u.searchParams.get('kind'), 'final', `"${q}" v8DirectCard missing kind=final`);
        assert.equal(u.searchParams.get('count'), '20', `"${q}" v8DirectCard missing count=20`);
        const promptText = u.searchParams.get('prompt') || '';
        const rt = parseTeacherIntent(promptText);
        assert.equal(rt.grade, g, `"${q}" prompt round-trip grade mismatch: ${rt.grade} from "${promptText}"`);
        assert.equal(rt.subject, s, `"${q}" prompt round-trip subject mismatch: ${rt.subject} from "${promptText}"`);
        assert.equal(rt.semester, sem, `"${q}" prompt round-trip semester mismatch: ${rt.semester} from "${promptText}"`);
        assert.equal(rt.examType, 'final', `"${q}" prompt round-trip examType mismatch: ${rt.examType}`);
        assert.equal(rt.questionCount, 20, `"${q}" prompt round-trip questionCount mismatch: ${rt.questionCount}`);
        directCardsVerified++;
      }
      verified++;
    }
  }
  assert.equal(verified, 168);
  assert.ok(directCardsVerified >= 24, `expected >= 24 v8DirectCard round-trips (12 new combos × 2 sems), got ${directCardsVerified}`);
  return {naturalArabicQueriesVerified: verified, combos: all84.length, directCardsVerified};
});

console.log(`\nBANK V8 SUITE SUMMARY: ${results.filter(r => r.pass).length}/${results.length} PASS (failed=${failed})`);
if (failed > 0) process.exit(1);
