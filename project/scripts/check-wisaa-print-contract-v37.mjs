// Current school-grid and scientific notation unit coverage. Preserves the archived v7 suite.
// Node DOM contract + OOXML only. Does not run Microsoft Word or certify graphical parity.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

import {
  tokenizeMathAndBidi, localizeDigitsSmart, renderMathHtml, buildDocxRichContent,
  isMostlyLatin, CLIENT_MATH_INIT,
} from '../cloudflare/published81/wisaa/doc-math-qr.mjs';
import {
  buildExamSheetDocx, buildExamKeyDocx, extractDocxXmlEntries, readDocxXmlEntries,
  runXml, checkKeyDistributionBias, normalizeSaudiPrintOpts,
} from '../cloudflare/published81/wisaa/docx-export.mjs';
import { modelById, fullItem, passageById } from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import { OMR_LAYOUT_V1, renderOmrSheetSvg } from '../cloudflare/published81/wisaa/omr-sheet.mjs';

const ROOT=path.resolve(import.meta.dirname,'..');
async function check(name,fn){console.log(name,await fn())}
function loadCatalogQs(modelId, pts = 2) {
  const m = modelById(modelId);
  assert.ok(m, `Missing catalog model ${modelId}`);
  return m.items.map((iid, idx) => {
    const it = fullItem(iid);
    assert.ok(it, `Missing item ${iid}`);
    const ps = it.p ? passageById(it.p) : null;
    return {
      id: iid, type: 'mcq', points: pts, difficulty: 'medium', skillId: it.s || m.unitAr,
      stem: it.q, q: it.q,
      options: it.o.map((t, oi) => ({ id: `opt_${oi + 1}`, text: String(t) })),
      o: it.o.map(String),
      correctIndex: it.c, key: it.c, answerKey: String(it.o[it.c]), explanation: it.e || '',
      sectionId: 'sec_1', sectionTitle: 'الاختيار من متعدد',
      sectionInstructions: 'اختر الإجابة الصحيحة لكل فقرة من الفقرات الآتية:',
      ...(ps ? { passageId: it.p, passage: ps.text } : {}),
      slot: idx + 1,
    };
  });
}
function auditOoxmlDetailedGeometry(docxBytes, isLtr) {
  const doc = extractDocxXmlEntries(docxBytes)['word/document.xml'];
  const mm = dxa => Math.round((Number(dxa) / 56.6929134) * 100) / 100;
  const pgMar = /<w:pgMar\b([^>]+)>/.exec(doc);
  assert.ok(pgMar, 'Missing <w:pgMar>');
  const attr = (s, k) => Number(new RegExp(`w:${k}="(\\d+)"`).exec(s)?.[1] || 0);
  const top = mm(attr(pgMar[1], 'top')), bot = mm(attr(pgMar[1], 'bottom'));
  const left = mm(attr(pgMar[1], 'left')), right = mm(attr(pgMar[1], 'right'));
  const tblW = mm(Number(/<w:tblW w:w="(\d+)"/.exec(doc)?.[1] || 0));
  const row1 = /<w:tr>[\s\S]*?<\/w:tr>/.exec(doc)?.[0] || '';
  const r1Cols = [...row1.matchAll(/<w:tcW w:w="(\d+)"/g)].map(m => mm(m[1]));
  const targets = {
    top: 12, bot: 15, left: 12.0, right: 12.0, tblW: 186,
    hCols: [66.96,52.08,22.32,44.64],
  };
  assert.equal(r1Cols.length,4);
  const errs = [
    Math.abs(top - targets.top), Math.abs(bot - targets.bot),
    Math.abs(left - targets.left), Math.abs(right - targets.right),
    Math.abs(tblW - targets.tblW),
    ...r1Cols.map((v, i) => Math.abs(v - targets.hCols[i])),
  ];
  const maxErrMm = Math.round(Math.max(...errs) * 100) / 100;
  assert.ok(maxErrMm <= 2.0, `OOXML geometry error ${maxErrMm}mm exceeds ±2mm`);
  return { top, bot, left, right, tblW, r1Cols, maxErrMm };
}
await check('PRINT-02-UNIT: Chemistry, Physics, Middle Science, Digital Skills, Negative Exponents & 5/6 Guard', () => {
  const cases = [
    { in: 'الماء النقي (H₂O)', mustKeep: ['H₂O'], mustTok: 'sci:H₂O' },
    { in: 'نظير الكربون-14 المرموز له بـ ¹⁴₆C؟', mustKeep: ['¹⁴₆C'], mustTok: 'sci:¹⁴₆C', noTok: 'math:-١٤' },
    { in: 'اليورانيوم-238 (²³⁸₉₂U) جسيم ألفا (⁴₂He)', mustKeep: ['²³⁸₉₂U', '⁴₂He'], mustTok: 'sci:²³⁸₉₂U' },
    { in: 'المعادلة الموزونة: Zn + 2HCl → ZnCl₂ + H₂؟', mustKeep: ['Zn + 2HCl → ZnCl₂ + H₂'], mustTok: 'sci:Zn + 2HCl → ZnCl₂ + H₂' },
    { in: 'المعادلة الكيميائية Al + O₂ → Al₂O₃ ما معامل (O₂)؟', mustKeep: ['Al + O₂ → Al₂O₃', 'O₂'], mustTok: 'sci:Al + O₂ → Al₂O₃' },
    { in: 'النيتروجين (N₂) في 0.5 mol (عدد أفوجادرو ≈ 6.02 × 10²³)', mustKeep: ['N₂', '0.5 mol', '6.02 × 10²³'], mustTok: 'sci:6.02 × 10²³' },
    { in: '3.01 × 10²³ جزيء', mustKeep: ['3.01 × 10²³'], mustTok: 'sci:3.01 × 10²³' },
    { in: 'كتلتها 88 g من غاز ثاني أكسيد الكربون (CO₂)؟ (الكتل الذرية: C = 12, O = 16 g/mol)', mustKeep: ['88 g', 'CO₂', 'C = 12, O = 16 g/mol'], mustTok: 'sci:C = 12, O = 16 g/mol' },
    { in: 'الصيغة الجزيئية هي C₆H₁₂O₆', mustKeep: ['C₆H₁₂O₆'], mustTok: 'sci:C₆H₁₂O₆' },
    { in: 'C₂H₅', mustKeep: ['C₂H₅'], mustTok: 'sci:C₂H₅' },
    { in: '2H₂ + O₂ → 2H₂O', mustKeep: ['2H₂ + O₂ → 2H₂O'], mustTok: 'sci:2H₂ + O₂ → 2H₂O' },
    { in: 'تسارع منتظم مقداره 2 m/s² فقطعت مسافة 100 m', mustKeep: ['2 m/s²', '100 m'], mustTok: 'sci:2 m/s²' },
    { in: 'كتلته 70 kg تسارع الجاذبية g = 9.8 m/s²؟', mustKeep: ['70 kg', 'g = 9.8 m/s²'], mustTok: 'sci:g = 9.8 m/s²' },
    { in: 'قوة 50 N معامل الاحتكاك μ_k = 0.3.', mustKeep: ['50 N', 'μ_k = 0.3'], mustTok: 'sci:μ_k = 0.3' },
    { in: 'وحدة m·s⁻² و 10⁻⁵', mustKeep: ['m·s⁻²', '10⁻⁵'], mustTok: 'sci:m·s⁻²' },
    { in: 'تقاطع العمود مع الصف مثل (B3)؟', mustKeep: ['B3'], mustTok: 'sci:B3' },
    { in: 'الخلايا من A1 إلى A5؟', mustKeep: ['A1', 'A5'], mustTok: 'sci:A1' },
    { in: '=SUM(A1:A5)', mustKeep: ['=SUM(A1:A5)'], mustTok: 'code:=SUM(A1:A5)' },
    { in: '=MIN(A1:A5)', mustKeep: ['=MIN(A1:A5)'], mustTok: 'code:=MIN(A1:A5)' },
    { in: '=AVERAGE(A1:A5)', mustKeep: ['=AVERAGE(A1:A5)'], mustTok: 'code:=AVERAGE(A1:A5)' },
    { in: '=COUNT(A1:A5)', mustKeep: ['=COUNT(A1:A5)'], mustTok: 'code:=COUNT(A1:A5)' },
    { in: '=IF(A1>10,"Pass","Fail")', mustKeep: ['=IF(A1>10,"Pass","Fail")'], mustTok: 'code:=IF(A1>10,"Pass","Fail")' },
    { in: '=COUNTIF(C1:C12,">=60")', mustKeep: ['=COUNTIF(C1:C12,">=60")'], mustTok: 'code:=COUNTIF(C1:C12,">=60")' },
    { in: '=VLOOKUP(B2,A1:D10,3,FALSE)', mustKeep: ['=VLOOKUP(B2,A1:D10,3,FALSE)'], mustTok: 'code:=VLOOKUP(B2,A1:D10,3,FALSE)' },
    { in: 'هيدروكسيد الكالسيوم Ca(OH)₂ وكبريتات الحديد Fe₂(SO₄)₃', mustKeep: ['Ca(OH)₂', 'Fe₂(SO₄)₃'], mustTok: 'sci:Ca(OH)₂' },
    { in: 'وازن المعادلة: Ca(OH)₂ + 2HCl → CaCl₂ + 2H₂O', mustKeep: ['Ca(OH)₂ + 2HCl → CaCl₂ + 2H₂O'], mustTok: 'sci:Ca(OH)₂ + 2HCl → CaCl₂ + 2H₂O' },
    { in: 'تفاعل الاحتراق: CH₄(g) + 2O₂(g) → CO₂(g) + 2H₂O(l)', mustKeep: ['CH₄(g) + 2O₂(g) → CO₂(g) + 2H₂O(l)'], mustTok: 'sci:CH₄(g) + 2O₂(g) → CO₂(g) + 2H₂O(l)' },
    { in: 'تفكك حمض الخليك: CH₃COOH ⇌ CH₃COO⁻ + H⁺', mustKeep: ['CH₃COOH ⇌ CH₃COO⁻ + H⁺'], mustTok: 'sci:CH₃COOH ⇌ CH₃COO⁻ + H⁺' },
    { in: 'التغير في المحتوى الحراري ΔH = -285.8 kJ/mol', mustKeep: ['ΔH = -285.8 kJ/mol'], mustTok: 'sci:ΔH = -285.8 kJ/mol' },
    { in: 'ما قيمة 10^-3 بوحدة المتر؟', mustKeep: ['10^-3'], mustTok: 'sci:10^-3' },
    { in: 'تركيز أيون الهيدروجين يساوي 2.5 × 10^-4 mol/L عند 25°C', mustKeep: ['2.5 × 10^-4 mol/L', '25°C'], mustTok: 'sci:2.5 × 10^-4 mol/L' },
    { in: 'وحدة التسارع هي m·s^-2 أو m/s^2', mustKeep: ['m·s^-2', 'm/s^2'], mustTok: 'sci:m·s^-2' },
    { in: 'تركيز المحلول 10⁻³ mol/L وقيمة الثابت 6.02 × 10⁻²³', mustKeep: ['10⁻³ mol/L', '6.02 × 10⁻²³'], mustTok: 'sci:10⁻³ mol/L' },
    { in: 'بسّط المقدار x^-2 × x^5', mustKeep: ['x^-2 × x^5'], mustTok: 'sci:x^-2 × x^5' },
  ];
  for (const c of cases) {
    const loc = localizeDigitsSmart(c.in, 'ar');
    for (const k of c.mustKeep) assert.ok(loc.includes(k), `localizeDigitsSmart altered "${k}" -> "${loc}"`);
    const toks = tokenizeMathAndBidi(loc).map(t => `${t.type}:${t.raw || t.value}`);
    assert.ok(toks.includes(c.mustTok), `Expected token ${c.mustTok}, got ${JSON.stringify(toks)}`);
    if (c.noTok) assert.ok(!toks.includes(c.noTok), `Forbidden token ${c.noTok} in ${JSON.stringify(toks)}`);
    const xml = buildDocxRichContent(loc, runXml, { rtlParagraph: !isMostlyLatin(loc), richMode: 'full' });
    assert.ok(!xml.includes('\u202D'), `No LRO \\u202D allowed in scientific DOCX XML: ${c.in}`);
    const html = renderMathHtml(loc);
    assert.ok(html.includes('dir="ltr"'), `HTML must isolate LTR for: ${c.in}`);
  }
  assert.ok(isMostlyLatin('=SUM(A1:A5)') && isMostlyLatin('=MIN(A1:A5)') && isMostlyLatin('C₆H₁₂O₆') && isMostlyLatin('24 m/s²'), 'Short Latin formulas/units must be LTR');
  assert.ok(!renderMathHtml('CHK-06 Verification Sheet — 5/6 Options').includes('w-frac'), '5/6 Options must NOT render as stacked fraction');
  assert.ok(renderMathHtml('ما ناتج 1/3 + 1/6؟').includes('w-frac'), 'Math fractions must render as stacked fractions');
  assert.ok(buildDocxRichContent('C₆H₁₂O₆', runXml, { rtlParagraph: false }).includes('<w:vertAlign w:val="subscript"/>'), 'Native OOXML subscript required');
  assert.ok(buildDocxRichContent('m·s⁻²', runXml, { rtlParagraph: false }).includes('<w:vertAlign w:val="superscript"/>'), 'Native OOXML superscript required');
  assert.ok(buildDocxRichContent('ما قيمة 10^-3 بوحدة المتر؟', runXml, { rtlParagraph: true, richMode: 'full' }).includes('<w:vertAlign w:val="superscript"/>'), 'Caret negative exponent 10^-3 must emit native OOXML superscript');
  assert.ok(renderMathHtml('ما قيمة 10^-3 بوحدة المتر؟').includes('10<sup>−3</sup>'), 'Caret negative exponent 10^-3 must render HTML <sup>');

  // Verify Chrome create-paper.js scientific/Excel/caret/internal-ID parity & ReDoS budget (<50ms)
  class MiniNode {
    constructor(tag, text = '') { this.tag = tag; this.text = text; this.className = ''; this.attrs = {}; this.children = []; this.style = { setProperty() {} }; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    set textContent(v) { this.text = String(v ?? ''); this.children = []; }
    get textContent() { return this.children.length ? this.children.map(c => c.textContent).join('') : this.text; }
    appendChild(c) {
      if(this.text){this.children.push(new MiniNode('#text',this.text));this.text=''}
      this.children.push(c); return c; }
    toHtml() {
      if (this.tag === '#text') return this.text;
      const cls = this.className ? ` class="${this.className}"` : '';
      const at = Object.entries(this.attrs).map(([k, v]) => ` ${k}="${v}"`).join('');
      return `<${this.tag}${cls}${at}>${this.children.length ? this.children.map(c => c.toHtml()).join('') : this.text}</${this.tag}>`;
    }
  }
  const fakeDoc = { createElement: t => new MiniNode(t), createElementNS: (_, t) => new MiniNode(t), createTextNode: s => new MiniNode('#text', String(s)) };
  const sb = { window: null, document: fakeDoc, TextEncoder };
  sb.window = sb;
  vm.runInNewContext(CLIENT_MATH_INIT, sb);
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'cloudflare/published81/wisaa/create-paper.js'), 'utf8'), sb);
  const cpChecks = [
    { stem: 'ما قيمة 10^-3 بوحدة المتر؟', expectHtml: '<bdi class="w-math cp-power" dir="ltr"><span>10<sup>−3</sup></span></bdi>' },
    { stem: 'تركيز أيون الهيدروجين 2.5 × 10^-4 mol/L عند 25°C', expectHtml: '2.5 × 10<sup>−4</sup> mol/L' },
    { stem: 'وحدة التسارع m·s^-2 أو m/s^2', expectHtml: 'm·s<sup>−2</sup>' },
    { stem: 'تركيز المحلول 10⁻³ mol/L', expectHtml: '<bdi class="w-math w-sci" dir="ltr">10<sup>−3</sup> mol/L</bdi>' },
    { stem: 'بسّط x^-2 × x^5', expectHtml: 'x<sup>−2</sup> × x<sup>5</sup>' },
    { stem: 'التغير في المحتوى الحراري ΔH = -285.8 kJ/mol', expectHtml: '<bdi class="w-math w-sci" dir="ltr">ΔH = -285.8 kJ/mol</bdi>' },
    { stem: 'وازن المعادلة: Ca(OH)₂ + 2HCl → CaCl₂ + 2H₂O', expectHtml: 'Ca(OH)<sub>2</sub> + 2HCl → CaCl<sub>2</sub> + 2H<sub>2</sub>O' },
    { stem: 'تفاعل الاحتراق: CH₄(g) + 2O₂(g) → CO₂(g) + 2H₂O(l)', expectHtml: 'CH<sub>4</sub>(g) + 2O<sub>2</sub>(g) → CO<sub>2</sub>(g) + 2H<sub>2</sub>O(l)' },
    { stem: 'ما ناتج =COUNTIF(C1:C12,">=60") و =IF(A1>10,"Pass","Fail") و =VLOOKUP(B2,A1:D10,3,FALSE)؟', expectHtml: '=COUNTIF(C1:C12,">=60")' },
  ];
  for (const cp of cpChecks) {
    const out = sb.WisaaPaper.render({ title: 'اختبار', items: [{ id: 'q1', type: 'mcq', stem: cp.stem, options: ['أ', 'ب'], correctIndex: 0 }] }, { hdr: 'saudi', digits: 'ar' }).toHtml();
    assert.ok(out.includes(cp.expectHtml), `create-paper.js parity mismatch for "${cp.stem}": expected "${cp.expectHtml}"`);
  }
  // Short internal IDs + leading label must be stripped across BOTH Word (sheet + key) and Chrome (render + renderKey)
  for (const idCase of [
    { id: 'cv_asm_999', title: 'اختبار العلوم — cv_asm_999', meta: 'العلوم · rj_123', footer: 'معرّف النسخة: cv_asm_999' },
    { id: 'rj_123', title: 'اختبار الفيزياء | rj_123', meta: 'الفيزياء · asm_42 · ver_1 · op_9', footer: 'rj_123' },
  ]) {
    const q1 = [{ id: 'q1', type: 'mcq', stem: 'سؤال؟', options: ['أ', 'ب'], correctIndex: 0 }];
    for (const buf of [
      buildExamSheetDocx({ title: idCase.title, metaLine: idCase.meta, modelId: idCase.id, footerNote: idCase.footer, forms: [{ label: 'أ', questions: q1 }], opts: { hdr: 'saudi', digits: 'ar' } }),
      buildExamKeyDocx({ title: idCase.title, metaLine: idCase.meta, modelId: idCase.id, footerNote: idCase.footer, forms: [{ label: 'أ', questions: q1 }], opts: { hdr: 'saudi', digits: 'ar' } }),
    ]) {
      const xmlAll = Object.entries(extractDocxXmlEntries(buf)).filter(([k]) => k.endsWith('.xml')).map(([, v]) => v).join('\n');
      for (const bad of ['cv_asm_', 'rj_123', 'asm_42', 'ver_1', 'op_9']) assert.ok(!xmlAll.includes(bad), `DOCX leaked short internal ID "${bad}"`);
      assert.ok(!/معرّف النسخة\s*:\s*(?:$|·|\s*<\/w:t>)/.test(xmlAll), 'DOCX left orphaned معرّف النسخة: label');
    }
    const brS = sb.WisaaPaper.render({ title: idCase.title, items: q1 }, { hdr: 'saudi', header: 'saudi', digits: 'ar' }).toHtml();
    const brK = sb.WisaaPaper.renderKey({ title: idCase.title, items: q1 }, { hdr: 'saudi', header: 'saudi', digits: 'ar' }).toHtml();
    for (const bad of ['cv_asm_', 'rj_123', 'asm_42', 'ver_1', 'op_9']) {
      assert.ok(!brS.includes(bad) && !brK.includes(bad), `create-paper.js leaked short internal ID "${bad}"`);
    }
  }
  // Linear-time ReDoS guard (< 50ms per adversarial string)
  const stress = ['A'.repeat(200) + '!', 'Ca(OH)'.repeat(40) + '!', '10'.repeat(80) + '^-999', '=SUM(' + 'A1:B2,'.repeat(40) + ')', '(((((1/2)))))'.repeat(12)];
  for (const st of stress) {
    const t0 = Date.now();
    tokenizeMathAndBidi(localizeDigitsSmart(st, 'ar'));
    assert.ok(Date.now() - t0 < 50, `ReDoS budget exceeded on stress string len=${st.length}`);
  }
  return { verifiedCases: cases.length, cpParityChecks: cpChecks.length };
});

await check('PRINT-01-CLEECHE: Current four-column grid ±2mm Geometry, Feminization, Zero Ministry Default, OMR Lock & CSS Parity', () => {
  assert.equal(OMR_LAYOUT_V1.studentBlock.y0, 72, 'OMR studentY0=72 locked invariant');
  const normDef = normalizeSaudiPrintOpts({});
  assert.equal(normDef.ministry, false, 'Ministry must NEVER default to true');
  const FORBIDDEN_MIN_AR = '\u0648\u0632\u0627\u0631\u0629 \u0627\u0644\u062A\u0639\u0644\u064A\u0645';
  assert.equal(normDef.gov2, '', 'gov2 must NEVER default to hardcoded ministry');
  const girlsOpts = {
    hdr: 'saudi', clicheTemplate: 'detailed', mirror: 'detailed', color: 'bw', border: true, sigTable: true,
    ministry: false, studentGender: 'girls', staffGender: 'female',scoreTableMode:'review',closingSignatures:true,headerLayout:'school',
    eduDir: 'إدارة التعليم بمنطقة الرياض', school: 'مدرسة الأفق الابتدائية (نموذج معاينة)',
    teacher: 'أ. سارة العتيبي', principal: 'أ. نورة القحطاني', subject: 'العلوم', grade: 'الخامس ابتدائي', digits: 'ar',
  };
  const qs = loadCatalogQs('ws-p5-science-final-1', 2);
  const arDocx = buildExamSheetDocx({ title: 'اختبار العلوم', modelId: 'cv_asm_hidden123456', forms: [{ label: 'أ', questions: qs }], opts: girlsOpts });
  const arXml = extractDocxXmlEntries(arDocx)['word/document.xml'];
  const arFoot = extractDocxXmlEntries(arDocx)['word/footer1.xml'];
  const arSettings = extractDocxXmlEntries(arDocx)['word/settings.xml'];
  assert.ok(arXml.includes('اسم الطالبة'), 'Feminized student label');
  assert.ok(arXml.includes('المصححة') && arXml.includes('المراجعة') && arXml.includes('المدققة') && arXml.includes('التوقيع') && arXml.includes('معلمة المادة') && arXml.includes('مديرة المدرسة'), 'Feminized staff labels');
  assert.ok(arXml.includes('لكنّ'), 'Feminized closing banner');
  assert.ok(!arXml.includes(FORBIDDEN_MIN_AR) && !arXml.includes('Ministry of Education'), 'No hardcoded ministry');
  assert.ok(!arXml.includes('cv_asm_') && !arFoot.includes('cv_asm_'), 'Internal cv_asm ID must be hidden from DOCX');
  assert.ok(arSettings.includes('<w:updateFields w:val="true"/>'), 'updateFields enabled');
  const geomAr = auditOoxmlDetailedGeometry(arDocx, false);

  const enDocx = buildExamSheetDocx({
    title: 'English Language Exam', modelId: 'en5-geom', forms: [{ label: 'A', questions: [{ id: 'q1', type: 'mcq', stem: 'What time is it?', options: ['7:00 AM', '8:00 AM'], correctIndex: 0 }] }],
    opts: { ...girlsOpts, isLtr: true, digits: 'en', subject: 'English Language', grade: '5th Primary' },
  });
  const geomEn = auditOoxmlDetailedGeometry(enDocx, true);
  const css = fs.readFileSync(path.join(ROOT, 'cloudflare/published81/wisaa/create-print.css'), 'utf8');
  assert.ok(css.includes('.cp-cliche-t1--detailed { grid-template-columns: 44.5% 19.4% 36.1%; }'), 'CSS detailed RTL column proportions match ±2mm');
  assert.ok(css.includes('.cp-saudi-cliche[dir="ltr"] .cp-cliche-t1--detailed { grid-template-columns: 36.1% 19.4% 44.5%; }'), 'CSS detailed LTR column proportions match ±2mm');
  return { geomArMaxErrMm: geomAr.maxErrMm, geomEnMaxErrMm: geomEn.maxErrMm };
});

for(const count of [5,6]){
 const questions=[{id:'multi',type:'mcq',stem:'اختر الإجابة الصحيحة',options:Array.from({length:count},(_,i)=>String(i+1)),correctIndex:0}];
 const form=omr=>buildExamSheetDocx({title:'فحص',forms:[{label:'أ',questions}],opts:{hdr:'saudi',omr}});
 assert.throws(()=>form(true),e=>e.code==='embedded_omr_option_limit'&&e.status===422);
 assert.ok(form(false).length>0);
}
console.log('OMR rejects both 5 and 6 options, ordinary export accepts both');
