// Deterministic verification of M3: educational content enrichment (310/310 skills) and export honesty.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { build } from 'esbuild';
import { parse } from 'acorn';
import {
  SKILL_ENRICHMENT_DATA,
  getSkillEnrichmentMeta,
  resolveSkillAlignment,
  resolveSkillDifficulty,
  deriveItemDifficulty,
  enrichReassessmentPayload,
} from '../cloudflare/published81/skill-enrichment-data.js';
import { projectPortfolioBank, select, append } from '../cloudflare/published81/portfolio-materials.js';
import { buildSkillEnrichment } from '../cloudflare/published81/skill-enrichment.mjs';
import { PORTFOLIO_STATIC_FILES, isPortfolioStaticPath } from '../cloudflare/published81/portfolio-static-assets.mjs';

const root = path.resolve(import.meta.dirname, '..');
const readFile = rel => fs.readFile(path.join(root, rel), 'utf8');
const readJson = async rel => JSON.parse(await readFile(rel));

// 1. Zero randomness & browser-safe module boundaries
const enrichmentSrc = await readFile('cloudflare/published81/skill-enrichment-data.js');
const materialsSrc = await readFile('cloudflare/published81/portfolio-materials.js');
for (const [name, src] of [['skill-enrichment-data.js', enrichmentSrc], ['portfolio-materials.js', materialsSrc]]) {
  parse(src, { ecmaVersion: 'latest', sourceType: 'module' });
  assert.doesNotMatch(
    src,
    /\b(?:Math\.random|crypto\.randomUUID|crypto\.getRandomValues|Date\.now)\b/,
    `${name} must not use random or clock-dependent content generation`
  );
  assert.doesNotMatch(
    src,
    /from\s+['"]node:/,
    `${name} must remain browser-compatible with zero node:* imports`
  );
}
assert(PORTFOLIO_STATIC_FILES.includes('skill-enrichment-data.js'), 'PORTFOLIO_STATIC_FILES must include skill-enrichment-data.js');
assert.equal(isPortfolioStaticPath('/skill-enrichment-data.js'), true);

// 2. Assemble full active bank (2,562 questions, 310 skills)
const compiled = await build({
  stdin: {
    contents: "import './cloudflare/published81/modules/growth-entry.js';import {nafsQuestionBank as questions,nafsActivityBank as units} from './cloudflare/published81/modules/worker-v46.js';import {registerAdditionalQuestions,additionalCatalog} from './cloudflare/published81/question-variety.mjs';registerAdditionalQuestions(questions,units);export {questions,additionalCatalog};",
    resolveDir: root,
  },
  write: false,
  bundle: true,
  platform: 'node',
  format: 'esm',
  logLevel: 'silent',
  plugins: [{
    name: 'enrichment-check-env',
    setup(b) {
      b.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: 'env', namespace: 'enrichment-check' }));
      b.onLoad({ filter: /.*/, namespace: 'enrichment-check' }, () => ({ contents: 'export const env={};' }));
    },
  }],
});
const { questions, additionalCatalog } = await import(
  'data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64')
);
assert.equal(questions.length, 2562, 'Expected 2,562 active questions in assembled bank');

const passages = {
  ...(await readJson('static-snapshot/assets/practice-extension.json')).passages,
  ...(await readJson('static-snapshot/assets/supplemental-questions.json')).passages,
};

// 3. Idempotence & determinism of projectPortfolioBank
const catalogA = projectPortfolioBank(questions, new Set(), buildSkillEnrichment, additionalCatalog.figures, passages);
const catalogB = projectPortfolioBank(questions, new Set(), buildSkillEnrichment, additionalCatalog.figures, passages);
assert.equal(JSON.stringify(catalogA), JSON.stringify(catalogB), 'projectPortfolioBank must be byte-identical across invocations');
assert.equal(catalogA.paths.length, 8);

const bankSkillKeys = new Set(questions.map(q => `${q.grade}/${q.subject}/${q.skill}`));
assert.equal(bankSkillKeys.size, 310, 'Expected 310 distinct bank skills');
assert.equal(Object.keys(SKILL_ENRICHMENT_DATA).length, 310, 'SKILL_ENRICHMENT_DATA must cover exact 310 skills');

// 4. Verify 310/310 skill enrichment, difficulty uniqueness, and ETEC 2026 alignment provenance
const alignmentEvidence = await readJson('docs/nafes-audit/remeasure-77/evidence/alignment.json');
const r77Skills = new Set(alignmentEvidence.rows.map(r => `${r.grade}/${r.subject}/${r.skill}`));
assert.equal(r77Skills.size, 77);

const expectedPendingKeys = new Set();
for (const row of alignmentEvidence.rows) {
  const key = `${row.grade}/${row.subject}/${row.skill}`;
  const meta = getSkillEnrichmentMeta(row.grade, row.subject, row.skill);
  assert(meta, `Missing SKILL_ENRICHMENT_DATA entry for alignment.json row ${row.id} (${key})`);
  assert.equal(meta.remeasure77, true, `remeasure-77 skill ${key} must have remeasure77 === true`);
  assert.equal(meta.deficient, true, `remeasure-77 skill ${key} must have deficient === true`);

  const isPartialOrDepth = row.status === 'partial_or_adjacent_candidate' || row.status === 'grade_depth_review';
  if (isPartialOrDepth && row.existingAnchorOutcome === null) {
    expectedPendingKeys.add(key);
    assert.equal(
      meta.alignment.provenanceKind,
      'pending-specialist-candidate',
      `${key} (${row.status}, existingAnchorOutcome: null) must be pending-specialist-candidate`
    );
    assert.equal(
      meta.alignment.officialApproval,
      false,
      `${key} (${row.status}, existingAnchorOutcome: null) must have officialApproval === false`
    );
  }

  if (Array.isArray(row.existingAnchorOutcome?.indicatorNumbers) && row.existingAnchorOutcome.indicatorNumbers.length > 0) {
    const expectedIndicators = row.status === 'explicit_indicator_candidate'
      ? (row.candidate?.indicatorNumbers || row.existingAnchorOutcome.indicatorNumbers)
      : row.existingAnchorOutcome.indicatorNumbers;
    assert.deepEqual(
      meta.alignment.indicators,
      expectedIndicators,
      `${key} indicators must match alignment.json (${JSON.stringify(expectedIndicators)})`
    );
  }
}
assert.equal(expectedPendingKeys.size, 15, 'alignment.json must yield exactly 15 unapproved partial/depth candidate skills');

const allCatalogSkills = catalogA.paths.flatMap(p => p.skills.map(s => ({ grade: p.grade, subject: p.subject, ...s })));
assert.equal(allCatalogSkills.length, 310, 'Projected catalog must contain all 310 skills');

const rationales = new Set();
const misconceptions = new Set();
let codedCount = 0;
let cognitiveDimensionCount = 0;
let pendingCandidateCount = 0;
let r77Covered = 0;
let deficientCount = 0;

for (const skill of allCatalogSkills) {
  const key = `${skill.grade}/${skill.subject}/${skill.label}`;
  assert(bankSkillKeys.has(key), `Unexpected catalog skill ${key}`);
  const meta = getSkillEnrichmentMeta(skill.grade, skill.subject, skill.label);
  assert(meta, `Missing SKILL_ENRICHMENT_DATA entry for ${key}`);
  if (r77Skills.has(key)) {
    assert.equal(meta.remeasure77, true, `remeasure77 flag must be true for ${key}`);
    r77Covered++;
  }
  if (meta.deficient) deficientCount++;

  // Difficulty checks
  assert(skill.difficulty, `Missing skill.difficulty on ${key}`);
  assert(['easy', 'moderate', 'challenging'].includes(skill.difficulty.level), `Invalid level on ${key}`);
  assert(typeof skill.difficulty.levelAr === 'string' && skill.difficulty.levelAr.length >= 6);
  assert(['knowledge', 'understanding', 'application', 'reasoning'].includes(skill.difficulty.cognitiveDemand));
  assert(typeof skill.difficulty.rationaleAr === 'string' && skill.difficulty.rationaleAr.length >= 30, `Short rationaleAr on ${key}`);
  assert(typeof skill.difficulty.misconceptionAr === 'string' && skill.difficulty.misconceptionAr.length >= 30, `Short misconceptionAr on ${key}`);
  assert.equal(skill.difficulty.calibrationScope, 'editorial-curriculum-grounded-not-psychometric');
  rationales.add(skill.difficulty.rationaleAr);
  misconceptions.add(skill.difficulty.misconceptionAr);

  // Alignment checks
  assert(skill.alignment, `Missing skill.alignment on ${key}`);
  if (skill.alignment.provenanceKind === 'cognitive-dimension') {
    assert.equal(skill.alignment.code, null);
    assert.equal(skill.alignment.page, 50);
    cognitiveDimensionCount++;
  } else {
    assert.match(skill.alignment.code, /^\d+(?:-\d+)+$/, `Invalid ETEC outcome code on ${key}`);
    assert(Number.isInteger(skill.alignment.page) && skill.alignment.page >= 1 && skill.alignment.page <= 51, `Invalid page on ${key}`);
    codedCount++;
    if (skill.alignment.provenanceKind === 'pending-specialist-candidate') {
      assert.equal(skill.alignment.officialApproval, false);
      pendingCandidateCount++;
    }
  }

  // Strict public item boundary check
  for (const item of skill.items) {
    assert.deepEqual(
      Object.keys(item).sort(),
      ['evidenceId', 'id', 'options', 'question', 'stimulus'],
      `Public catalog item leaked disallowed keys in ${key}`
    );
  }
}

assert.equal(rationales.size, 310, 'Every skill must have a unique, non-generic rationaleAr');
assert.equal(misconceptions.size, 310, 'Every skill must have a unique, non-generic misconceptionAr');
assert.equal(codedCount, 303, 'Expected 303 coded ETEC 2026 skills');
assert.equal(cognitiveDimensionCount, 7, 'Expected 7 cognitive-dimension Scientific Inquiry skills');
assert.equal(pendingCandidateCount, 15, 'Expected 15 pending-specialist-candidate skills');
assert.equal(pendingCandidateCount, expectedPendingKeys.size, 'pendingCandidateCount must match alignment.json unapproved candidates');
assert.equal(r77Covered, 77, 'Expected all 77 remeasure-77 skills covered');
assert(deficientCount >= 219, `Expected at least 219 deficient skills covered (218 prior + g9/science/الصفائح التكتونية), got ${deficientCount}`);

// 5. Render goals & remediation across all 310 skills with minimal DOM stub
class MockEl {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.dataset = {};
    this._text = '';
    this.className = '';
  }
  set textContent(v) { this._text = String(v ?? ''); this.children = []; }
  get textContent() { return this._text + this.children.map(c => c.textContent).join(' '); }
  append(...nodes) {
    for (const n of nodes) this.children.push(typeof n === 'string' ? { textContent: n } : n);
  }
  setAttribute() {}
  createTHead() {
    const head = new MockEl('thead');
    this.children.push(head);
    return {
      insertRow: () => {
        const tr = new MockEl('tr');
        head.children.push(tr);
        return { append: cell => tr.children.push(cell) };
      },
    };
  }
  createTBody() {
    const body = new MockEl('tbody');
    this.children.push(body);
    return {
      insertRow: () => {
        const tr = new MockEl('tr');
        body.children.push(tr);
        return { append: cell => tr.children.push(cell) };
      },
    };
  }
}
const mockDoc = {
  createElement: tag => new MockEl(tag),
  createElementNS: (_ns, tag) => new MockEl(tag),
  createTextNode: text => ({ textContent: String(text) }),
};
const previousDomParser = globalThis.DOMParser;
globalThis.DOMParser = class MockDomParser {
  parseFromString() {
    return {
      documentElement: {
        localName: 'svg',
        namespaceURI: 'http://www.w3.org/2000/svg',
        attributes: [],
        childNodes: [],
      },
    };
  }
};

let renderedPendingLabels = 0;
let renderedInquiryLabels = 0;
try {
for (const pathObj of catalogA.paths) {
  for (const skill of pathObj.skills) {
    const sel = select(catalogA, { grade: pathObj.grade, subject: pathObj.subject, skill: skill.id });
    const goalsHost = new MockEl('div');
    assert.equal(append(mockDoc, goalsHost, 'goals', sel), true);
    const goalsText = goalsHost.textContent;
    assert(!goalsText.includes('بنك المنصة'), `Fallback 'بنك المنصة' found in goals for ${pathObj.grade}/${pathObj.subject}/${skill.label}`);
    assert(goalsText.includes(skill.difficulty.levelAr), `Missing difficulty levelAr in goals for ${skill.label}`);
    if (skill.alignment.provenanceKind === 'pending-specialist-candidate') {
      assert(goalsText.includes('(مرشّح للمراجعة)'), `Missing (مرشّح للمراجعة) on pending candidate ${skill.label}`);
      renderedPendingLabels++;
    }
    if (skill.alignment.provenanceKind === 'cognitive-dimension') {
      assert(goalsText.includes('الأبعاد الإدراكية والاستقصاء العلمي · ص ٥٠'), `Missing p. 50 inquiry label on ${skill.label}`);
      renderedInquiryLabels++;
    }

    const remHost = new MockEl('div');
    assert.equal(append(mockDoc, remHost, 'remediation', sel), true);
    assert(remHost.textContent.includes('الخطأ الشائع المتوقع'), `Missing misconception guidance in remediation for ${skill.label}`);
  }
}
} finally {
  if (previousDomParser === undefined) delete globalThis.DOMParser;
  else globalThis.DOMParser = previousDomParser;
}
assert.equal(renderedPendingLabels, 15);
assert.equal(renderedInquiryLabels, 7);

// 6. Synthetic fixture safety (must not throw and must not fabricate enrichment)
const fixtureItems = ['a', 'b'].map(id => ({
  id,
  evidenceId: id,
  grade: 'g6',
  subject: 'math',
  origin: 'platform-original',
  reviewedPdf: false,
  sourcePage: null,
  skill: 'fixture skill',
  skillId: 'fixture-skill',
  group: 'fixture group',
  question: id,
  options: ['أ', 'ب', 'ج', 'د'],
}));
const fixtureCatalog = projectPortfolioBank(fixtureItems, new Set(), () => ({ task: 'task', criteria: ['criterion'] }));
const fixtureSkill = fixtureCatalog.paths.find(p => p.grade === 'g6' && p.subject === 'math').skills[0];
assert.equal(fixtureSkill.alignment, null);
assert.equal(fixtureSkill.difficulty, null);
assert.equal(resolveSkillAlignment('g6', 'math', 'nonexistent'), null);
assert.equal(resolveSkillDifficulty('g6', 'math', 'nonexistent'), null);

// 7. Reassessment enrichment helper purity & determinism
const rawReassess = await readJson('static-snapshot/assets/reassessment.json');
const rawBefore = JSON.stringify(rawReassess);
const baseById = new Map(questions.map(q => [q.id, q]));
const enrichedReassessA = enrichReassessmentPayload(rawReassess, baseById);
const enrichedReassessB = enrichReassessmentPayload(rawReassess, baseById);
assert.equal(JSON.stringify(rawReassess), rawBefore, 'enrichReassessmentPayload must not mutate input');
assert.equal(JSON.stringify(enrichedReassessA), JSON.stringify(enrichedReassessB), 'enrichReassessmentPayload must be deterministic');
assert.equal(enrichedReassessA.questions.length, rawReassess.questions.length);
assert(enrichedReassessA.questions.every(q => q.difficulty && q.difficulty.level && q.difficulty.calibrationScope === 'editorial-curriculum-grounded-not-psychometric'));
assert(deriveItemDifficulty({ difficultyEstimate: 'challenging', cognitiveDemand: 'reasoning' }).level === 'challenging');

// 8. Export honesty: suggestions-page.html
const suggestionsHtml = await readFile('cloudflare/published81/suggestions-page.html');
assert(!suggestionsHtml.includes('٢٤٢٦'), 'suggestions-page.html must not contain stale count ٢٤٢٦');
assert(suggestionsHtml.includes('٢٥٦٢'), 'suggestions-page.html must reflect accurate 2562 count (٢٥٦٢)');
assert(!suggestionsHtml.includes('sg-status-shipped">تم التنفيذ</span><strong>الصور والمعادلات'), 'CLASS-02 must not be marked as shipped');
assert(suggestionsHtml.includes('sg-status-in_progress">قيد التطوير</span><strong>الجداول والرسوم والمعادلات في بنك المعلم'), 'CLASS-02 must be marked in_progress');

// 9. Export honesty: school-portfolio-export.js >120-page non-native guard & native preservation
const exportSrc = await readFile('cloudflare/published81/school-portfolio-export.js');
function makeExportApp(renderer, extraGlobals = {}) {
  const window = { NafsExport: renderer };
  vm.runInNewContext(exportSrc, { window, Intl, ...extraGlobals });
  return window.NafesPortfolioPdf;
}
const makePagesHtml = count =>
  '<main class="np-book np-paginated" data-pages="' + count + '">' +
  Array.from({ length: count }, (_, i) => '<section class="np-page">صفحة ' + (i + 1) + '</section>').join('') +
  '</main>';

let pdfCalls246 = 0;
const clientNoDomParser = makeExportApp({ pdf: async () => { pdfCalls246++; return { pages: 246, bytes: 1000 }; } });
await assert.rejects(
  () => clientNoDomParser.download({
    html: makePagesHtml(246),
    title: 'ملف نافس',
    schoolName: 'مدرسة',
    paginated: true,
    current: () => true,
    authorize: async () => true,
  }),
  err => /120|١٢٠/.test(err.message) && /طباعة سريعة/.test(err.message)
);
assert.equal(pdfCalls246, 0, '246-page non-native export must abort BEFORE calling NafsExport.pdf');

// Also test when DOMParser IS present (real browser environment)
class FakeDOMParser {
  parseFromString(html) {
    const m = /data-pages="(\d+)"/.exec(html);
    const pages = (html.match(/class="np-page"/g) || []).length;
    return {
      querySelector: sel => sel === '.np-book.np-paginated' && m ? { dataset: { pages: m[1] } } : null,
      querySelectorAll: sel => sel === '.np-page' ? { length: pages } : { length: 0 },
    };
  }
}
const clientWithDomParser = makeExportApp(
  { pdf: async () => { pdfCalls246++; return { pages: 246, bytes: 1000 }; } },
  { DOMParser: FakeDOMParser }
);
await assert.rejects(
  () => clientWithDomParser.download({
    html: makePagesHtml(246),
    title: 'ملف نافس',
    schoolName: 'مدرسة',
    paginated: true,
    current: () => true,
    authorize: async () => true,
  }),
  err => /120|١٢٠/.test(err.message) && /طباعة سريعة/.test(err.message)
);
assert.equal(pdfCalls246, 0);

// 56 pages (<= 120) non-native STILL calls NafsExport.pdf
let pdfCalls56 = 0;
const client56 = makeExportApp({
  pdf: async opts => {
    pdfCalls56++;
    assert(await opts.authorize());
    return { pages: 56, bytes: 50000, filename: 'ok.pdf' };
  },
});
const res56 = await client56.download({
  html: makePagesHtml(56),
  title: 'عينة',
  schoolName: 'مدرسة',
  paginated: true,
  current: () => true,
  authorize: async () => true,
});
assert.equal(pdfCalls56, 1);
assert.equal(res56.pages, 56);

// 246 pages WITH nativeDocument + nativeRender still succeeds via chromium-print
const fakeNode = tag => ({
  tagName: tag,
  children: [],
  style: {},
  textContent: '',
  setAttribute() {},
  prepend(...args) { this.children.unshift(...args); },
  append(...args) { this.children.push(...args); },
  remove() {},
  click() {},
});
const fakeNativeDoc = {
  querySelector: sel => sel === '.np-book.np-paginated' ? { dataset: { pages: '246' } } : null,
  getElementById: id => id === 'np-offline-style' ? { content: { textContent: '.np-page{}' } } : null,
};
const fakeDocument = {
  implementation: {
    createHTMLDocument: () => ({
      documentElement: { lang: '', dir: '', outerHTML: '<html></html>' },
      head: fakeNode('head'),
      body: fakeNode('body'),
      createElement: fakeNode,
      importNode: node => node,
    }),
  },
  createElement: fakeNode,
  body: fakeNode('body'),
};
const nativeWin = { NafsExport: { pdf: async () => { throw Error('should_not_use_client_pdf'); } } };
vm.runInNewContext(exportSrc, {
  window: nativeWin,
  Intl,
  document: fakeDocument,
  AbortController,
  URL: { createObjectURL: () => 'blob:mock', revokeObjectURL() {} },
  Blob: class FakeBlob { constructor(parts) { this.parts = parts; } },
  TextDecoder,
  setTimeout: () => 1,
  clearTimeout() {},
  setInterval: () => 1,
  clearInterval() {},
});
const nativeResult = await nativeWin.NafesPortfolioPdf.download({
  html: makePagesHtml(246),
  title: 'ملف كامل',
  schoolName: 'مدرسة',
  paginated: true,
  current: () => true,
  authorize: async () => true,
  nativeDocument: fakeNativeDoc,
  nativeRender: async ({ data }) => {
    assert.equal(data.pages, 246);
    const bytes = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55]);
    return {
      headers: new Map([['Content-Type', 'application/pdf'], ['X-Nafes-Pdf-Pages', '246']]),
      arrayBuffer: async () => bytes.buffer,
    };
  },
});
assert.equal(nativeResult.engine, 'chromium-print');
assert.equal(nativeResult.pages, 246);

const report = {
  passed: true,
  recordedAt: new Date().toISOString(),
  questions: questions.length,
  skills: allCatalogSkills.length,
  uniqueRationales: rationales.size,
  uniqueMisconceptions: misconceptions.size,
  codedOutcomes: codedCount,
  cognitiveDimensionInquiry: cognitiveDimensionCount,
  pendingSpecialistCandidates: pendingCandidateCount,
  remeasure77Covered: r77Covered,
  deficientSkillsCovered: deficientCount,
  exportHonestyChecks: {
    suggestionsCount2562: true,
    suggestionsClass02InProgress: true,
    nonNative246RejectedUnder120Cap: true,
    nonNative56Forwarded: true,
    native246ChromiumPrintPreserved: true,
  },
};
console.log(JSON.stringify(report, null, 2));
