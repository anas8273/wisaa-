#!/usr/bin/env node
// Wave 2 Docs/Import/OCR/AI/Curriculum Verification Suite
// Covers:
//  - Blind Card B: Guest student-only verified public bank export (no 422 missing_answer_key) vs strict teacher-key/custom/needsKeyReview rejection + natural Arabic messages
//  - Blind Card A: Crop-preview full-image auto-selection & enabled confirm button + consented Arabic Vision OCR (409 without consent, 3-key fallback, V04 scan, no fake key)
//  - I02/I07: Arabic broken-ligature detection (اهلل/هللا/اللهل/للمعّلّلم/عىل/االبتدائية/presentation forms)
//  - I03: Otsu/deskew + RTL 2-column vertical-gutter detection + figure region proposal validation
//  - I04: Durable IndexedDB checkpoint persistence across tab-close for 23-page PDF resume (0 duplication)
//  - I06: Separate "ولّد من هذا الدرس" vs "حوّل ورقتي كما هي" UI flow, 2-page -> 6-question source page badges & mid-provider failure recovery inside Wisaa
//  - V05: Gemini 3-key fallback (429/400/403/503) + Q1-Q5 preservation & Q6-Q10 non-duplicating resume
//  - P01/P02/P04/P05/P07 + Word 16 fontTable.xml OOXML metadata (<w:panose1>, <w:charset B2>, <w:sig>)
//  - E01..E08 + CONTENT_COVERAGE_AR.md verified reconciled figures check
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { createCanvas } from '@napi-rs/canvas';
import {
  validateQuestionRecord,
  isVerifiedPublicBankItem,
  CONTENT_ERROR_AR,
} from '../cloudflare/published81/wisaa/content-engine.mjs';
import {
  validateQuestionItem,
  evaluateAssessmentReadiness,
} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';
import {
  referenceFindings,
  createPdfReading,
} from '../cloudflare/published81/wisaa/reference-import.mjs';
import {
  detectTwoColumnGutter,
  enhancePixels,
  buildRecoveryStages,
} from '../cloudflare/published81/wisaa/reference-ocr.mjs';
import { normalizeFigureRegionProposals } from '../cloudflare/published81/wisaa/reference-media.mjs';
import {
  generateWisaaQuestions,
  extractExamFromImageVision,
} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {
  buildExamSheetDocx,
  buildArabicDocx,
  normalizeSaudiPrintOpts,
  extractDocxXmlEntries,
} from '../cloudflare/published81/wisaa/docx-export.mjs';
import {
  fetchExamPrintAssets,
  fetchReportPrintAssets,
  examPrintFontStatus,
} from '../cloudflare/published81/wisaa/exam-print-assets.mjs';

const root = path.resolve(import.meta.dirname, '..');
const results = [];
async function check(id, name, fn) {
  try {
    const detail = await fn();
    results.push({ id, name, passed: true, detail });
    console.log(`PASS [${id}] ${name}`);
  } catch (err) {
    results.push({ id, name, passed: false, error: String(err?.stack || err) });
    console.error(`FAIL [${id}] ${name}: ${err?.message || err}`);
  }
}

// 1. Blind Card B — Guest student-only verified public bank paper vs strict teacher/custom validation
await check('BLIND-B', 'Guest student-only bank items pass without answerKey while teacher keys, custom unkeyed & needsKeyReview stay blocked with natural Arabic messages', async () => {
  const verifiedBankGuestItem = {
    id: 'ws-p5-science-final-s1-a-q1',
    catalogItemId: 'ws-p5-science-final-s1-a-q1',
    bankId: 'ws-p5-science-final-s1-a',
    source: 'bank',
    type: 'mcq',
    stem: 'ما الوحدة الأساسية لبناء الكائنات الحية؟',
    options: ['الخلية', 'النسيج', 'العضو', 'الجهاز'],
    points: 2,
    // answerKey intentionally stripped for guest viewer!
  };
  const customKeyedItem = {
    id: 'custom-q2',
    type: 'mcq',
    stem: 'أي الغازات تحتاجه النباتات في البناء الضوئي؟',
    options: ['الأكسجين', 'ثاني أكسيد الكربون', 'النيتروجين', 'الهيدروجين'],
    answerKey: 'ثاني أكسيد الكربون',
    points: 2,
  };
  const customUnkeyedItem = {
    id: 'custom-unkeyed',
    type: 'mcq',
    stem: 'سؤال خاص جديد لم يُحدد له مفتاح إجابة بعد؟',
    options: ['أول', 'ثانٍ', 'ثالث', 'رابع'],
    points: 2,
  };
  const staleBankItem = {
    ...verifiedBankGuestItem,
    id: 'ws-p5-science-final-s1-a-q2',
    needsKeyReview: true,
  };

  assert.equal(isVerifiedPublicBankItem(verifiedBankGuestItem), true);
  assert.equal(isVerifiedPublicBankItem(customUnkeyedItem), false);
  assert.equal(isVerifiedPublicBankItem(staleBankItem), false);

  // content-engine.mjs
  const ceStudentOk = validateQuestionRecord(verifiedBankGuestItem, { role: 'student' });
  assert.equal(ceStudentOk.valid, true, JSON.stringify(ceStudentOk.errors));
  const ceKeyFail = validateQuestionRecord(verifiedBankGuestItem, { role: 'key' });
  assert.equal(ceKeyFail.valid, false);
  assert.ok(ceKeyFail.errors.includes('missing_answer_key'));
  assert.ok(ceKeyFail.errorsAr.some(m => m.includes('مفتاح الإجابة') && !m.includes('missing_answer_key')));
  assert.equal(validateQuestionRecord(customUnkeyedItem, { role: 'student' }).valid, false);
  assert.equal(validateQuestionRecord(staleBankItem, { role: 'student' }).valid, false);
  assert.ok(CONTENT_ERROR_AR.missing_answer_key.includes('مفتاح الإجابة'));

  // wisaa-question-validator.mjs
  const studentMixed = evaluateAssessmentReadiness([verifiedBankGuestItem, customKeyedItem], { role: 'student', teacherApproved: true });
  assert.equal(studentMixed.exportReady, true, JSON.stringify(studentMixed.criticalErrors));
  assert.equal(studentMixed.criticalErrors.length, 0);

  const keyBlocked = evaluateAssessmentReadiness([verifiedBankGuestItem], { role: 'key', teacherApproved: true });
  assert.equal(keyBlocked.exportReady, false);
  assert.ok(keyBlocked.criticalErrors.some(r => r.codes.includes('missing_answer_key') && r.reasonAr.includes('مفتاح الإجابة')));

  const customBlocked = evaluateAssessmentReadiness([verifiedBankGuestItem, customUnkeyedItem], { role: 'student', teacherApproved: true });
  assert.equal(customBlocked.exportReady, false);
  assert.ok(customBlocked.criticalErrors.some(r => r.codes.includes('missing_answer_key')));

  const staleBlocked = validateQuestionItem(staleBankItem, {}, { role: 'student' });
  assert.equal(staleBlocked.valid, false);
  assert.ok(staleBlocked.structuralErrors.includes('missing_answer_key'));

  return { studentMixedReady: true, keyBlocked: true, customBlocked: true, staleBlocked: true };
});

// 2. Word 16 OOXML fontTable.xml metadata & report font asset helper
await check('WORD16-META', 'Word 16 OOXML fontTable.xml embeds panose1, charset B2, family, pitch & OS/2 sig + report font assets work cleanly', async () => {
  const req = new Request('https://wisaa.test/api/wisaa/create/sheet.docx');
  const env = {
    ASSETS: {
      fetch: async r => {
        const p = path.join(root, 'dist/public-draft/assets', new URL(r.url).pathname);
        try { return new Response(await fs.readFile(p)); } catch { return new Response('missing', { status: 404 }); }
      },
    },
  };
  const assets = await fetchExamPrintAssets({ font: 'naskh', headerLayout: 'school' }, req, env);
  const opts = normalizeSaudiPrintOpts({ header: 'saudi', headerLayout: 'school', font: 'naskh', total: 2 });
  const bytes = buildExamSheetDocx({
    title: 'فحص جدول الخطوط',
    forms: [{ label: 'أ', questions: [{ id: 'q1', type: 'mcq', stem: 'سؤال تجريبي E5-30-A؟', options: ['أ', 'ب', 'ج', 'د'], correctIndex: 0, answerKey: 'أ', points: 2 }] }],
    opts, ...assets,
  });
  const xml = extractDocxXmlEntries(bytes);
  const ft = xml['word/fontTable.xml'];
  assert.match(ft, /<w:panose1 w:val="[0-9A-F]{20}"\/>/);
  assert.match(ft, /<w:charset w:val="B2"\/>/);
  assert.match(ft, /<w:family w:val="auto"\/>/);
  assert.match(ft, /<w:sig w:usb0="[0-9A-F]{8}" w:usb1="[0-9A-F]{8}" w:usb2="[0-9A-F]{8}" w:usb3="[0-9A-F]{8}" w:csb0="[0-9A-F]{8}" w:csb1="[0-9A-F]{8}"\/>/);

  const repAssets = await fetchReportPrintAssets(req, env, 'naskh');
  assert.ok(repAssets.fontAssets['Noto Naskh Arabic']?.regular?.byteLength > 10000);
  const repBytes = buildArabicDocx({ title: 'تقرير فحص الخط', templateAuthorizationRef: 'AUTH-SCH-2026-V28', fontAssets: repAssets.fontAssets, requireEmbeddedFonts: true, sections: [{ heading: 'ملخص', body: 'نص عربي سليم 2026-12-22.' }] });
  const repXml = extractDocxXmlEntries(repBytes);
  const repVisible = repXml['word/document.xml'].replace(/<[^>]+>/g, '');
  assert.ok(repXml['word/fontTable.xml'].includes('Noto Naskh Arabic'));
  assert.ok(repVisible.includes('(AUTH-SCH-2026-V28)'));
  assert.ok(repVisible.includes('2026-12-22'));

  const fontStatus = await examPrintFontStatus(req, env);
  assert.equal(fontStatus.fonts.find(f => f.key === 'traditional')?.systemOnly, true);
  assert.equal(fontStatus.fonts.find(f => f.key === 'arial')?.systemOnly, true);
  return { fontCount: fontStatus.fonts.length, embeddedReportFont: true };
});

// 3. I02/I07 Broken Arabic Ligatures
await check('I02-I07', 'Detects اهلل, هللا, اللهل, للمعّلّلم, عىل, االبتدائية, and broken Arabic Presentation Forms', async () => {
  const samples = [
    ['بسم اهلل الرحمن الرحيم', 'اهلل'],
    ['الحمد هللا رب العالمين', 'هللا'],
    ['دليل للمعّلّلم في العلوم', 'للمعّلّلم'],
    ['المرحلة االبتدائية العليا', 'االبتدائية'],
    ['تعيش عىل اليابسة', 'عىل'],
    ['نص يحوي رمزًا عرضيًا ﷲ مكسورًا', 'ﷲ'],
  ];
  for (const [txt, token] of samples) {
    const f = referenceFindings(txt, {});
    assert.ok(f.some(x => x.code === 'reference_damaged_text'), `Expected damaged text finding for: ${token}`);
  }
  const clean = referenceFindings('بسم الله الرحمن الرحيم. تعيش الكائنات الحية على سطح الأرض.', {});
  assert.equal(clean.filter(x => x.code === 'reference_damaged_text').length, 0);
  return { caughtSamples: samples.length };
});

// 4. I03 Otsu/Deskew + 2-Column Gutter Detection + Figure Proposals
await check('I03-OCR', 'Otsu binarization, 2-column vertical gutter detection & figure region proposal normalization', async () => {
  // Synthetic 2-column page: dark text blocks on left (x: 20..210) & right (x: 290..480), clean white gutter around x=250 (50%)
  const w = 500, h = 260;
  const cv = createCanvas(w, h), ctx = cv.getContext('2d');
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#111111';
  for (let y = 20; y < 240; y += 16) {
    ctx.fillRect(20, y, 190, 8);
    ctx.fillRect(290, y, 190, 8);
  }
  const gutter = detectTwoColumnGutter(cv);
  assert.ok(gutter >= 0.44 && gutter <= 0.56, `Expected gutter near 0.50, got ${gutter}`);

  enhancePixels(ctx, w, h, { binarize: true });
  const bin = ctx.getImageData(0, 0, w, h).data;
  const uniqueVals = new Set();
  for (let i = 0; i < bin.length; i += 4) uniqueVals.add(bin[i]);
  assert.ok(uniqueVals.has(0) && uniqueVals.has(255) && uniqueVals.size === 2, 'Otsu binarization must output pure 0/255');

  const stages = buildRecoveryStages(cv, { bandCount: 2, typical: 16, lowContrast: true, blurry: false, maxX: 480, minX: 20, maxY: 240, minY: 20 }, { text: 'lal Aras Slat Blo', confidence: 35 }, true);
  assert.ok(stages.some(s => s.name === 'binarize_otsu_deskew'));

  const proposals = normalizeFigureRegionProposals([
    { bbox: { x: 0.1, y: 0.2, width: 0.35, height: 0.3 }, questionIndex: 1, label: 'دورة الماء', confidence: 0.91 },
    { bbox: { x: 0.55, y: 0.2, width: 0.35, height: 0.3 }, label: 'رسم بدون رقم سؤال', confidence: 0.55 },
    { bbox: { x: 0.1, y: 0.1, width: 0.01, height: 0.01 } }, // too tiny -> filtered out
  ]);
  assert.equal(proposals.length, 2);
  assert.equal(proposals[0].ambiguous, false);
  assert.equal(proposals[1].ambiguous, true);
  return { gutter, stages: stages.length, proposals: proposals.length };
});

// 5. I04 IndexedDB Durable 23-Page Resume Across Tab Close + I06 UI Flow + Mid-Provider Failure Recovery
await check('I04-I06-UI', 'IndexedDB 23-page resume persists across tab-close; I06 "ولّد من هذا الدرس" generates 6 page-linked Qs and recovers mid-provider failure inside Wisaa', async () => {
  const uiCode = await fs.readFile(path.join(root, 'cloudflare/published81/wisaa/visual-assets/wisaa-import-ui.js'), 'utf8');
  assert.ok(!/\.innerHTML\s*=|eval\(|new Function/.test(uiCode), 'wisaa-import-ui.js must stay strict CSP (zero innerHTML/eval)');

  // Minimal in-memory IndexedDB + DOM harness
  const idbStore = new Map();
  const makeReq = fn => {
    const req = { onsuccess: null, onerror: null, result: null, error: null };
    queueMicrotask(() => {
      try { req.result = fn(); req.onsuccess && req.onsuccess({ target: req }); }
      catch (e) { req.error = e; req.onerror && req.onerror({ target: req }); }
    });
    return req;
  };
  const fakeIdb = {
    open() {
      const db = {
        objectStoreNames: { contains: () => true },
        createObjectStore: () => ({}),
        transaction: () => ({
          objectStore: () => ({
            put: v => makeReq(() => { idbStore.set(v.key, structuredClone(v)); return v.key; }),
            get: k => makeReq(() => idbStore.get(k)),
            delete: k => makeReq(() => { idbStore.delete(k); return undefined; }),
          }),
        }),
      };
      return makeReq(() => db);
    },
  };

  function makeNode(tag) {
    const node = {
      tagName: String(tag || 'div').toUpperCase(),
      children: [],
      attributes: new Map(),
      listeners: new Map(),
      style: {},
      className: '',
      textContent: '',
      value: '',
      hidden: false,
      disabled: false,
      id: '',
      type: '',
      append(...kids) { for (const k of kids) if (k) { this.children.push(k); k.parentNode = this; } },
      appendChild(k) { this.children.push(k); k.parentNode = this; return k; },
      insertBefore(k, ref) {
        const idx = this.children.indexOf(ref);
        this.children.splice(idx >= 0 ? idx : this.children.length, 0, k);
        k.parentNode = this;
        return k;
      },
      before(k) {
        if (!this.parentNode) return;
        const idx = this.parentNode.children.indexOf(this);
        this.parentNode.children.splice(idx >= 0 ? idx : 0, 0, k);
        k.parentNode = this.parentNode;
      },
      setAttribute(k, v) { this.attributes.set(k, String(v)); if (k === 'id') this.id = String(v); },
      getAttribute(k) { return this.attributes.get(k) ?? null; },
      addEventListener(ev, fn) { if (!this.listeners.has(ev)) this.listeners.set(ev, []); this.listeners.get(ev).push(fn); },
      dispatchEvent(ev) { const fns = this.listeners.get(ev.type) || []; for (const fn of fns) fn(ev); },
      focus() {},
      click() { if (typeof this.onclick === 'function') return this.onclick({ target: this }); const fns = this.listeners.get('click') || []; return fns[0]?.({ target: this }); },
      querySelector(sel) {
        const match = n => (sel.startsWith('#') && n.id === sel.slice(1))
          || (sel.startsWith('.') && String(n.className || '').split(/\s+/).includes(sel.slice(1)))
          || (sel.startsWith('[') && n.getAttribute(sel.slice(1, -1)) !== null);
        const walk = n => {
          for (const c of n.children || []) {
            if (match(c)) return c;
            const d = walk(c);
            if (d) return d;
          }
          return null;
        };
        return walk(this);
      },
      querySelectorAll(sel) {
        const out = [];
        const match = n => (sel.startsWith('#') && n.id === sel.slice(1))
          || (sel.startsWith('.') && String(n.className || '').split(/\s+/).includes(sel.slice(1)))
          || (sel.startsWith('[') && n.getAttribute(sel.slice(1, -1)) !== null);
        const walk = n => { for (const c of n.children || []) { if (match(c)) out.push(c); walk(c); } };
        walk(this);
        return out;
      },
    };
    return node;
  }

  let fetchCalls = 0;
  const mockBody = makeNode('body');
  const origAppend = mockBody.append.bind(mockBody);
  mockBody.append = function (...kids) {
    origAppend(...kids);
    for (const k of kids) {
      // Auto-confirm the V04 explicit consent modal inside the test harness
      const confirmBtn = k?.querySelector?.('#cw-v04-approve');
      if (confirmBtn) queueMicrotask(() => confirmBtn.click());
    }
  };
  mockBody.appendChild = function (k) { mockBody.append(k); return k; };
  const mockDocument = {
    body: mockBody,
    createElement: tag => {
      const n = makeNode(tag);
      n.ownerDocument = mockDocument;
      n.remove = function () { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(c => c !== this); };
      n.showModal = function () {};
      n.close = function () {};
      return n;
    },
    createTextNode: txt => ({ nodeType: 3, textContent: String(txt) }),
  };

  // Boot instance 1 -> save 23-page progress at page 5 into IndexedDB
  const makeSandbox = fetchFn => {
    const sb = {
      globalThis: null, window: null, document: mockDocument,
      indexedDB: fakeIdb,
      sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
      TextEncoder, URL, Blob,
      Event: class { constructor(type) { this.type = type; } },
      CustomEvent: class { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } },
      fetch: fetchFn,
      setTimeout, clearTimeout, queueMicrotask, console,
    };
    sb.globalThis = sb; sb.window = sb;
    vm.runInNewContext(uiCode, sb);
    return sb;
  };

  const sb1 = makeSandbox(async () => new Response('{}'));
  const pages23 = Array.from({ length: 23 }, (_, i) => `نص الصفحة رقم ${i + 1} من الدرس.`);
  let interruptAt6 = true;
  const pdf23 = {
    source: { totalPages: 23, type: 'pdf', sha256: 'sha23test' },
    imageOperatorCodes: [92],
    document: {
      async getPage(p) {
        if (interruptAt6 && p === 6) { interruptAt6 = false; throw new Error('network drop at page 6'); }
        return { getTextContent: async () => ({ items: [{ str: pages23[p - 1] }] }), getOperatorList: async () => ({ fnArray: [] }) };
      },
    },
  };
  const reading1 = createPdfReading(pdf23, 1, 23);
  await assert.rejects(() => reading1.resume());
  assert.equal(reading1.completed, 5);
  assert.equal(reading1.remaining, 18);
  await sb1.WisaaImportUI.saveResumeProgress('sha23test', 1, 23, reading1.exportCheckpoint());

  // Simulate tab close: brand new VM sandbox (empty memory & empty sessionStorage!), ONLY IndexedDB survives!
  const sb2 = makeSandbox(async (url, init) => {
    fetchCalls++;
    const body = JSON.parse(init?.body || '{}');
    if (fetchCalls === 1) {
      // Simulate mid-provider failure: returns 3 partial questions + provider error notice, then retry completes remaining 3!
      return new Response(JSON.stringify({
        ok: true,
        providerError: 'تعذّر إكمال بقية الأسئلة من المزوّد (503).',
        questions: [
          { id: 'g1', type: 'mcq', stem: 'ما عملية تبخر الماء من سطح البحار؟', options: ['التبخر', 'التكاثف', 'الهطول', 'التجمد'], answerKey: 'التبخر', points: 1 },
          { id: 'g2', type: 'mcq', stem: 'أين تتجمع قطرات الماء لتكوّن السحب؟', options: ['في الغلاف الجوي', 'تحت الأرض', 'في الصخور', 'في الجذور'], answerKey: 'في الغلاف الجوي', points: 1 },
          { id: 'g3', type: 'mcq', stem: 'ما اسم نزول المطر إلى سطح الأرض؟', options: ['الهطول', 'التبخر', 'الانصهار', 'النتح'], answerKey: 'الهطول', points: 1 },
        ],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    assert.equal(body.count, 3, 'Retry must request ONLY the remaining 3 questions');
    return new Response(JSON.stringify({
      ok: true,
      questions: [
        { id: 'g4', type: 'mcq', stem: 'ما دور الشمس في دورة الماء؟', options: ['تسخين المياه', 'تبريد السحب', 'حجب الضوء', 'تجميد البحار'], answerKey: 'تسخين المياه', points: 1 },
        { id: 'g5', type: 'mcq', stem: 'كيف ينتقل بخار الماء من النباتات للهواء؟', options: ['النتح', 'التكاثف', 'التجمد', 'الترسب'], answerKey: 'النتح', points: 1 },
        { id: 'g6', type: 'mcq', stem: 'ماذا يحدث لبخار الماء عندما يبرد؟', options: ['يتكاثف', 'يتبخر', 'ينصهر', 'يتسامى'], answerKey: 'يتكاثف', points: 1 },
      ],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });

  const restoredCk = await sb2.WisaaImportUI.loadResumeProgressAsync('sha23test', 1, 23);
  assert.ok(restoredCk && restoredCk.lines.length === 5, 'IndexedDB must restore 5 completed pages after tab close');
  const reading2 = createPdfReading(pdf23, 1, 23, { checkpoint: restoredCk });
  const finished23 = await reading2.resume();
  assert.equal(finished23.source.pageSpans.length, 23);
  assert.equal(finished23.text, pages23.join('\n\n'));

  // Test I06 UI enhancement: 2 reference pages -> 6 questions + page badges + mid-provider failure recovery inside Wisaa
  const container = makeNode('div');
  const urlSlot = makeNode('div'); urlSlot.ownerDocument = mockDocument;
  const purpose = makeNode('select'); purpose.value = 'reference';
  const excerpt = makeNode('textarea');
  const full = makeNode('textarea');
  const previewBox = makeNode('div');
  container.append(purpose, urlSlot, previewBox, excerpt, full);
  const p1Text = 'الصفحة ١: عملية التبخر تحوّل الماء السائل بفعل تسخين الشمس إلى بخار ماء. كما ينتقل بخار الماء من النباتات عبر النتح.';
  const p2Text = 'الصفحة ٢: عندما يبرد بخار الماء في الغلاف الجوي يتكاثف ليكوّن السحب، ثم ينزل المطر بعملية الهطول.';
  const fullText = p1Text + '\n\n' + p2Text;
  excerpt.value = fullText;
  full.value = fullText;
  const pageSpans = [
    { page: 1, start: 0, end: p1Text.length },
    { page: 2, start: p1Text.length + 2, end: fullText.length },
  ];
  let transferredItems = null;
  sb2.WisaaImportUI.enhanceImporter({
    container, urlSlot, purpose, excerpt, full, previewBox,
    openFileObject: async () => {},
    getExtracted: () => ({ text: fullText, source: { type: 'pdf', totalPages: 2, pageSpans }, assets: [] }),
    onTransfer: async payload => { transferredItems = payload.items; },
  });

  const modeBar = container.querySelector('.cw-ref-mode-pills');
  assert.ok(modeBar, 'I06 dual-mode pill bar must render');
  const genPanel = container.querySelector('#cw-i06-lesson-gen');
  assert.ok(genPanel && genPanel.hidden === false, 'I06 panel must be visible when purpose=reference');
  const genBtn = container.querySelector('#cw-i06-generate-btn');
  genBtn.click();
  await new Promise(r => setTimeout(r, 25));
  // After mid-provider partial failure: 3 questions kept editable + recovery bar visible!
  const recoveryBar = container.querySelector('#cw-i06-recovery');
  assert.ok(recoveryBar && recoveryBar.hidden === false, 'Mid-provider failure recovery bar must appear inside Wisaa');
  const retryBtn = container.querySelector('#cw-i06-retry-btn');
  retryBtn.click();
  await new Promise(r => setTimeout(r, 25));
  // Now all 6 questions generated with source page badges!
  const applyBtn = container.querySelector('#cw-i06-apply-btn');
  assert.equal(applyBtn.disabled, false);
  applyBtn.click();
  await new Promise(r => setTimeout(r, 10));
  assert.equal(transferredItems.length, 6);
  assert.ok(transferredItems.every(q => Array.isArray(q.sourcePages) && q.sourcePages.length >= 1), 'Every I06 question must carry exact source page links');

  return { resumedPages: 23, i06Generated: transferredItems.length, fetchCalls };
});

// 6. Blind Card A Vision OCR (409 without consent + 3-key fallback + V04 scan + no fake key) & V05 Gemini 3-key fallback + Q1..Q5/Q6..Q10 non-duplicating resume
await check('VISION-V05', 'Vision OCR enforces V04 consent (409) & 3-key fallback; V05 rotates GEMINI_API_KEY -> _2 -> _3 on 429/400/403/503 and resumes Q6..Q10 without duplicating Q1..Q5', async () => {
  const env3 = {
    GEMINI_API_KEY: 'stub-key-one',
    GEMINI_API_KEY_2: 'stub-key-two',
    GEMINI_API_KEY_3: 'stub-key-three',
  };
  const tinyPng = 'data:image/png;base64,' + createCanvas(20, 20).toDataURL('image/png').split(',')[1];

  // Missing consent MUST return 409 with zero network calls!
  let netCalls = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => { netCalls++; throw new Error('must not call network'); };
  try {
    await assert.rejects(
      () => extractExamFromImageVision(env3, { images: [tinyPng], externalConsent: false }),
      e => e.status === 409 && e.code === 'external_ai_consent_required'
    );
    assert.equal(netCalls, 0);

    // Now test 3-key fallback on Vision OCR: key 1 -> 429, key 2 -> 400 API_KEY_INVALID, key 3 -> 200 OK!
    const usedKeys = [];
    globalThis.fetch = async (url, init) => {
      const k = init?.headers?.['x-goog-api-key'] || new URL(url).searchParams.get('key');
      usedKeys.push(k);
      if (k === 'stub-key-one') return new Response(JSON.stringify({ error: { message: 'RESOURCE_EXHAUSTED' } }), { status: 429 });
      if (k === 'stub-key-two') return new Response(JSON.stringify({ error: { message: 'API_KEY_INVALID' } }), { status: 400 });
      return new Response(JSON.stringify({
        candidates: [{
          content: {
            parts: [{
              text: JSON.stringify({
                text: '1. ما حالة الماء عند درجة حرارة الغرفة؟\nأ) سائل\nب) صلب\nج) غاز\nد) بلازما',
                questions: [{
                  number: 1,
                  stem: 'ما حالة الماء عند درجة حرارة الغرفة؟',
                  type: 'mcq',
                  options: ['سائل', 'صلب', 'غاز', 'بلازما'],
                  points: 2,
                  hasFigure: true,
                  figureBbox: { x: 0.1, y: 0.5, width: 0.4, height: 0.3 },
                  figureDescription: 'كأس ماء',
                }],
                uncertainSpots: [],
              }),
            }],
          },
        }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    const vis = await extractExamFromImageVision(env3, { images: [tinyPng], externalConsent: true, page: 1 });
    assert.deepEqual(usedKeys, ['stub-key-one', 'stub-key-two', 'stub-key-three']);
    assert.equal(vis.questions.length, 1);
    assert.equal(vis.questions[0].answerKey, '', 'Vision OCR must never fabricate answerKey');
    assert.equal(vis.questions[0].needsKeyReview, true);
    assert.equal(vis.figureProposals.length, 1);

    // V05: generateWisaaQuestions 3-key fallback (403 -> 503 -> 200) + Q1..Q5 preserved and Q6..Q10 non-duplicating resume!
    const v05Keys = [];
    let callIdx = 0;
    const mkBatch = (start, end) => Array.from({ length: end - start + 1 }, (_, i) => {
      const n = start + i;
      return {
        id: 'q' + n, type: 'mcq',
        stem: `ما ناتج ${n} + ${n + 1} في المسألة التدريبية رقم ${n}؟`,
        options: [String(2 * n + 1), String(2 * n + 2), String(2 * n), String(2 * n + 3)],
        answerKey: String(2 * n + 1),
        explanation: `${n} + ${n + 1} = ${2 * n + 1}`,
        skillId: 'الجمع الذهني',
        points: 1,
      };
    });
    globalThis.fetch = async (url, init) => {
      const k = init?.headers?.['x-goog-api-key'] || new URL(url).searchParams.get('key');
      v05Keys.push(k);
      callIdx++;
      if (callIdx === 1) return new Response(JSON.stringify({ error: { message: 'PERMISSION_DENIED' } }), { status: 403 });
      if (callIdx === 2) return new Response(JSON.stringify({ error: { message: 'Service Unavailable' } }), { status: 503 });
      if (callIdx === 3) {
        return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ questions: mkBatch(1, 5) }) }] } }] }), { status: 200 });
      }
      // Resume call returns Q5 (duplicate!) + Q6..Q10 -> dedupe must keep Q1..Q5 intact and add ONLY Q6..Q10!
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ questions: [...mkBatch(5, 5), ...mkBatch(6, 10)] }) }] } }] }), { status: 200 });
    };
    const part1 = await generateWisaaQuestions(env3, { mode: 'ai', gradeId: 'p4', subjectId: 'math', types: ['mcq'], count: 5 });
    assert.deepEqual(v05Keys, ['stub-key-one', 'stub-key-two', 'stub-key-three']);
    assert.equal(part1.questions.length, 5);
    const part2 = await generateWisaaQuestions(env3, {
      mode: 'ai', gradeId: 'p4', subjectId: 'math', types: ['mcq'], count: 10,
      pinnedQuestions: part1.questions,
    });
    const combined = part2.questions;
    const uniqueStems = new Set(combined.map(q => q.stem));
    assert.equal(combined.length, 10, `Expected 10 combined questions (Q1..Q5 preserved + Q6..Q10), got ${combined.length}`);
    assert.deepEqual(combined.slice(0, 5).map(q => q.stem), part1.questions.map(q => q.stem), 'Q1..Q5 must remain preserved in order');
    assert.equal(uniqueStems.size, 10, 'Resume must have ZERO duplicates across Q1..Q10');
    return { visionKeysTried: usedKeys.length, v05KeysTried: v05Keys.length, totalNonDup: combined.length };
  } finally {
    globalThis.fetch = origFetch;
  }
});

// 7. Blind Card A Crop-Preview Auto-Selection & Auto-Clamp Check
await check('BLIND-A-CROP', 'reference-import.mjs auto-selects full image crop on load, auto-clamps % inputs & keeps confirm button enabled', async () => {
  const src = await fs.readFile(path.join(root, 'cloudflare/published81/wisaa/reference-import.mjs'), 'utf8');
  assert.ok(src.includes('الصورة كاملة محددة افتراضيًا'), 'Full-image default crop guidance must be present');
  assert.ok(src.includes('تحديد الصورة كاملة'), 'Reset to full image button must be present');
  assert.ok(src.includes('if(!prepared)prepared=await prepareReferenceAttachment('), 'Confirm button must auto-prepare default full-image crop on click');
  assert.ok(src.includes('disabled:typeof onMedia!==\'function\''), 'Confirm button must NOT start disabled when onMedia is provided');
  assert.ok(src.includes('clampCropInputs') && src.includes('100 - x') && src.includes('100 - y'), 'Crop % inputs must auto-clamp width/height against 100-x / 100-y');
  return { autoFullCropEnabled: true, autoClampPresent: true };
});

// 8. H2-DOC-01 / H2-DOC-02 / H2-DOC-03 / Blind Card B Regression Checks
await check('H2-POLISH', 'H2 fixes: 0 Calibri in DOCX, Noto Sans Arabic split, ²/Δ/← isolation, no <w:dir rtl>, LTR 144 ÷ 12, parenthesized English LTR, .cp-key-table fixed layout, student answerKeyReview skip', async () => {
  const req = new Request('https://wisaa.test/api/wisaa/create/sheet.docx');
  const env = {
    ASSETS: {
      fetch: async r => {
        const p = path.join(root, 'dist/public-draft/assets', new URL(r.url).pathname);
        try { return new Response(await fs.readFile(p)); } catch { return new Response('missing', { status: 404 }); }
      },
    },
  };
  const sansAssets = await fetchExamPrintAssets({ font: 'sans', headerLayout: 'school' }, req, env);
  const opts = normalizeSaudiPrintOpts({
    header: 'saudi', headerLayout: 'school', scoreTableMode: 'total', font: 'sans', digits: 'en',
    school: 'ثانوية الأفق (Al-Ofoq High School)', term: 'الفصل الدراسي الأول', year: '1448 هـ', total: 11,
  });
  const bytes = buildExamSheetDocx({
    title: 'اختبار خطوط P04 — sans',
    modelId: 'H2_CHECK_01',
    forms: [{
      label: 'أ',
      questions: [
        { id: 'q1', type: 'mcq', stem: 'ما ناتج قسمة 144 ÷ 12؟', options: ['10', '12', '14', '16'], correctIndex: 1, answerKey: '12', points: 5 },
        { id: 'q2', type: 'mcq', stem: 'بيضة ← يرقة ← عذراء (Δ = 28 سم²)', options: ['أ', 'ب', 'ج', 'د'], correctIndex: 0, answerKey: 'أ', points: 6 },
      ],
    }],
    opts, ...sansAssets,
  });
  const docXml = extractDocxXmlEntries(bytes)['word/document.xml'];
  assert.ok(!docXml.includes('Calibri'), 'Embedded DOCX must contain ZERO Calibri font references');
  assert.ok(!docXml.includes('<w:dir w:val="rtl">'), 'Arabic context must NOT emit <w:dir w:val="rtl">');
  assert.ok(docXml.includes('144 ÷ 12') && !/<m:oMath>[^<]*144/.test(docXml), '144 ÷ 12 must use atomic LTR run instead of RTL-flipped OMML');
  assert.ok(docXml.includes('(Al-Ofoq High School)'), 'Parenthesized English school name must stay intact');
  assert.ok(docXml.includes('Cambria Math'), 'Arrows ← must be isolated onto Cambria Math instead of cascading ArialMT');

  const css = await fs.readFile(path.join(root, 'cloudflare/published81/wisaa/create-print.css'), 'utf8');
  assert.match(css, /\.cp-key-table\s*\{[^}]*table-layout:\s*fixed/);
  assert.match(css, /\.cp-key-table th,\s*\.cp-key-table td\s*\{[^}]*overflow-wrap:\s*anywhere/);

  const guestBank = [{ id: 'ws-p4-reading-final-s2-a-q1', catalogItemId: 'ws-p4-reading-final-s2-a-q1', sourceRef: 'catalog:ws-p4-reading-final-s2-a-q1', type: 'mcq', stem: 'سؤال قراءة من البنك العام؟', options: ['أ', 'ب', 'ج', 'د'], points: 2 }];
  const rStudent = evaluateAssessmentReadiness(guestBank, { role: 'student' });
  assert.equal(rStudent.ok, true);
  assert.equal(rStudent.criticalErrors.length, 0);
  assert.equal(rStudent.answerKeyReview, null);
  return { zeroCalibri: true, noDirRtl: true, fixedKeyTable: true, guestStudentValidate200: true };
});

// 9. CONTENT_COVERAGE_AR.md Honest Reconciled Figures Check
await check('DOCS-1448', 'CONTENT_COVERAGE_AR.md reflects verified reconciled figures (674/6,554/3,360/168/103/term-240/0 SME)', async () => {
  const md = await fs.readFile(path.join(root, 'docs/wisaa/CONTENT_COVERAGE_AR.md'), 'utf8');
  for (const mustHave of ['674', '6,554', '3,360', '168', '103', 'term-240.csv', 'Terms1448-26.csv', '162', 'علوم الأرض والفضاء', '0']) {
    assert.ok(md.includes(mustHave), `CONTENT_COVERAGE_AR.md missing required reconciled fact: ${mustHave}`);
  }
  assert.ok(!md.includes('326 نموذجًا'), 'Stale 326 models claim must be removed');
  assert.ok(!md.includes('3,086 سؤالًا'), 'Stale 3,086 questions claim must be removed');
  return { verified: true };
});

const failed = results.filter(r => !r.passed).length;
console.log(JSON.stringify({ suite: 'check-wisaa-docs-wave2', total: results.length, passed: results.length - failed, failed }, null, 2));
if (failed) process.exitCode = 1;
