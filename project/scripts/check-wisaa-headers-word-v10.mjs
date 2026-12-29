import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {readZipStoredSync} from '../cloudflare/published81/wisaa/zip.mjs';
import {
  buildExamSheetDocx, buildExamKeyDocx, extractDocxXmlEntries,
  normalizeSaudiPrintOpts, resolveHeaderSettings, resolveAnswerLines,
} from '../cloudflare/published81/wisaa/docx-export.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const yamalMarkBytes = new Uint8Array(await fs.readFile(path.join(import.meta.dirname,'../cloudflare/published81/wisaa/visual-assets/yamal-mark.png')));
const output = path.resolve(process.argv[2] || path.join(root, 'evidence/implementation-v10/word-headers'));
const fixtures = path.join(output, 'fixtures');
await fs.mkdir(fixtures, { recursive: true });
const checks = [], files = [];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const text = xml => String(xml || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const tables = xml => {
  const result=[]; let depth=0, start=0;
  for (const match of String(xml).matchAll(/<w:tbl>|<\/w:tbl>/g)) {
    if (match[0] === '<w:tbl>') { if (depth++ === 0) start=match.index; }
    else if (--depth === 0) result.push(xml.slice(start,match.index+match[0].length));
  }
  return result;
};
const outerGridColumns = xml => (String(xml).match(/<w:tblGrid>([\s\S]*?)<\/w:tblGrid>/)?.[1].match(/<w:gridCol /g)||[]).length;
const cells = table => [...table.matchAll(/<w:tr>[\s\S]*?<\/w:tr>/g)].map(m => [...m[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>/g)].map(c => text(c[0])));
const entries = bytes => extractDocxXmlEntries(bytes);
const title = 'اختبار شهري تجريبي في العلوم';
const modelId = 'wsdoc_review_20261225_v10_abcdefghijklmnop';
const base = {
  font: 'naskh', header: 'saudi', headerLayout: 'school', scoreTableMode: 'sections', coverMode: 'inline',
  headerLanguage: 'ar', closingSignatures: false, ministry: false, basmala: true,
  school: 'مدرسة المراجعة المستقلة', subject: 'العلوم', grade: 'السادس الابتدائي',
  term: 'الفصل الدراسي الأول', year: '1448', round: 'الدور الأول', period: 'الأولى',
  day: 'الأحد', date: '15 / 6 / 1448', duration: '45 دقيقة', digits: 'en', color: 'bw', border: true,
};
const item = (type, i, points = 1) => ({
  id: `${type}-${i}`, type,
  stem: type === 'fill_blank' ? `أكمل العبارة رقم ${i}: يتحول الماء بالتبريد إلى ........` : type === 'short_answer' ? `فسّر في جملتين أهمية المحافظة على الماء، الفقرة ${i}.` : `سؤال المراجعة ${i}: الماء ضروري لحياة الكائنات.`,
  options: type === 'mcq' ? ['الأول', 'الثاني', 'الثالث', 'الرابع'] : type === 'true_false' ? ['صواب', 'خطأ'] : [],
  ...(type === 'mcq' ? { correctIndex: i % 4 } : {}),
  answerKey: type === 'fill_blank' ? 'جليد' : type === 'short_answer' ? 'الماء مورد محدود، والمحافظة عليه تقلل الهدر.' : type === 'true_false' ? true : ['الأول', 'الثاني', 'الثالث', 'الرابع'][i % 4],
  points, pointsExplicit: true,
});
const questions = ['mcq', 'true_false', 'fill_blank', 'short_answer'].flatMap((type, t) => Array.from({ length: 2 }, (_, i) => item(type, t * 2 + i + 1, 2.5)));
const twenty = ['mcq', 'true_false', 'fill_blank', 'short_answer'].flatMap((type, t) => Array.from({ length: t === 0 ? 8 : 4 }, (_, i) => item(type, t * 8 + i + 1)));
const forty = [...twenty, ...twenty.map(q => ({ ...q, id: q.id + '-second', stem: q.stem + ' (ب)' }))];
const layouts = ['school', 'compact', 'administrative', 'yamal', 'yamal_alt', 'academic', 'bilingual', 'worksheet', 'collection'];
function make(extra = {}, forms = [{ label: 'أ', questions }], key = false) {
  const opts = normalizeSaudiPrintOpts({ ...base, ...extra });
  return (key ? buildExamKeyDocx : buildExamSheetDocx)({ title, metaLine: 'السادس الابتدائي · العلوم', modelId, forms, opts, yamalMarkBytes });
}
async function save(name, bytes) {
  await fs.writeFile(path.join(fixtures, name), bytes);
  files.push({ name, bytes: bytes.length, sha256: sha(bytes) });
  return entries(bytes);
}
async function check(id, name, fn) {
  try { checks.push({ id, name, status: 'pass', ...(await fn() || {}) }); }
  catch (error) { checks.push({ id, name, status: 'fail', error: error.stack }); }
}

await check('WORD10-01', 'Nine header choices preserve content, with the shared school/administrative reference grid under the same explicit score settings', async () => {
  const hashes = {}, masthead = {}, original = JSON.stringify(questions);
  for (const headerLayout of layouts) {
    const e = await save(`Word-${headerLayout}.docx`, make({ headerLayout }));
    const xml = e['word/document.xml'], ts = tables(xml);
    hashes[headerLayout] = sha(xml); masthead[headerLayout] = sha(ts[0]);
    assert.ok(text(xml).includes(title));
    questions.forEach(q => assert.ok(text(xml).includes(q.stem), q.id));
    assert.ok(e['docProps/core.xml'].includes(modelId));
    assert.equal(resolveHeaderSettings({ headerLayout }).headerLayout, headerLayout);
  }
  assert.equal(new Set(Object.values(hashes)).size, 8,'The two reference-grid choices intentionally share structure when cover and score modes are explicitly equal');
  assert.equal(hashes.school,hashes.administrative);
  assert.notEqual(masthead.compact, masthead.school);
  assert.notEqual(masthead.worksheet, masthead.school);
  assert.equal(masthead.administrative, masthead.school);
  for(const layout of layouts.filter(layout=>!['school','administrative'].includes(layout)))assert.notEqual(masthead[layout],masthead.school,layout);
  assert.equal(JSON.stringify(questions), original);
  return { layouts: 9, documentXmlHashes: hashes, mastheadHashes: masthead };
});

await check('WORD10-02', 'Ministry and logo are explicit options; titles remain outside the logo column', () => {
  const bare = entries(make({ ministry: false, gov1: 'المملكة العربية السعودية', gov2: 'وزارة التعليم' }));
  assert.ok(!bare['word/document.xml'].includes('وزارة التعليم'));
  assert.ok(!bare['word/document.xml'].includes('المملكة العربية السعودية'));
  assert.ok(!Object.keys(bare).some(k => k.startsWith('word/media/')));
  const e = entries(make({ ministry: true, gov1: 'المملكة العربية السعودية', gov2: 'وزارة التعليم' }));
  const ts = tables(e['word/document.xml']);
  assert.ok(text(ts[0]).includes('وزارة التعليم'));
  assert.ok(!text(ts[0]).includes(title));
  const afterMasthead=e['word/document.xml'].slice(e['word/document.xml'].indexOf(ts[0])+ts[0].length);
  const openingTitle=afterMasthead.slice(0,afterMasthead.indexOf('<w:tbl>'));
  assert.ok(text(openingTitle).includes(title),'Title remains a full-width paragraph outside the masthead');
  assert.equal(outerGridColumns(ts[0]),4);
  const widths=[...ts[0].matchAll(/<w:gridCol w:w="(\d+)"\/>/g)].map(match=>Number(match[1])),sum=widths.reduce((a,b)=>a+b,0);
  assert.deepEqual(widths.map(width=>Math.round(width/sum*100)),[36,28,12,24]);
  const rows=cells(ts[0]);assert.equal(rows.length,7,'Five required metadata rows plus explicit day/date');
  assert.deepEqual(rows.map(row=>row[2]),['المادة','الصف','الفصل','العام الدراسي','الزمن','اليوم','التاريخ']);
  assert.equal((ts[0].match(/<w:vMerge w:val="restart"\/>/g)||[]).length,2);assert.equal((ts[0].match(/<w:vMerge\/>/g)||[]).length,12);
  assert.ok(!openingTitle.includes('<w:tbl>'));
});

await check('WORD10-03', 'Administrative mirror has seven columns, real section marks and blank earned fields', async () => {
  const e = await save('Word-Administrative-Mirror.docx', make({ headerLayout: 'administrative', scoreTableMode: 'administrative' }));
  const xml = e['word/document.xml'], mirror = tables(xml).find(t => text(t).includes('الدرجة رقمًا'));
  const rs = cells(mirror);
  assert.equal(rs.length, 6); assert.ok(rs.every(r => r.length === 7));
  assert.deepEqual(rs.slice(1).map(r => r[0].match(/\(([^)]*)\)$/)?.[1]), ['5', '5', '5', '5', '20']);
  assert.ok(rs.slice(1).every(r => r.slice(1).every(c => c === '')));
  for (const label of ['اسم المصحح', 'اسم المراجع', 'جمعه', 'راجعه', 'دققه']) assert.ok(text(xml).includes(label));
  assert.match(mirror, /<w:tcBorders>/);
  return { mainSections: 4, columns: 7, total: 20 };
});

await check('WORD10-04', 'Individual mirrors retain 20 and 40 rows and reading subquestion marks', async () => {
  for (const [n, qs] of [[20, twenty], [40, forty]]) {
    const e = await save(`Word-Questions-${n}-Cover.docx`, make({ headerLayout: 'administrative', scoreTableMode: 'questions', coverMode: 'separate' }, [{ label: 'أ', questions: qs }]));
    const mirrors = tables(e['word/document.xml']).filter(t => text(t).includes('الدرجة رقمًا')), rs = mirrors.flatMap(mirror => cells(mirror).slice(1));
    assert.equal(rs.length, n + 1); assert.ok(rs.every(r => r.length === 7));
    assert.deepEqual(rs.slice(0, -1).map(r => r[0]), Array.from({ length: n }, (_, i) => `السؤال ${i + 1} (1)`));
    assert.equal(rs.at(-1)[0], `المجموع (${n})`);
  }
  const reading = { id: 'reading', type: 'reading_comprehension', stem: 'اقرأ النص ثم أجب.', passage: 'يعتمد النبات على الماء والضوء.', points: 5, subQuestions: [{ id: 'r1', type: 'short_answer', stem: 'ما حاجتا النبات؟', points: 2, answerKey: 'الماء والضوء' }, { id: 'r2', type: 'short_answer', stem: 'صف دور الضوء.', points: 3, answerKey: 'يساعد على صنع الغذاء' }] };
  const xml = entries(make({ scoreTableMode: 'questions' }, [{ label: 'أ', questions: [item('mcq', 1), item('true_false', 2), reading] }]))['word/document.xml'];
  const rs = cells(tables(xml).find(t => text(t).includes('الدرجة رقمًا')));
  assert.deepEqual(rs.slice(1).map(r => r[0]), ['السؤال 1 (1)', 'السؤال 2 (1)', 'السؤال 3.1 (2)', 'السؤال 3.2 (3)', 'المجموع (7)']);
  return { individualCounts: [20, 40], readingReferences: ['3.1', '3.2'], readingMarks: [2, 3] };
});

await check('WORD10-05', 'All score modes act independently of the selected header', () => {
  for (const mode of ['none', 'total', 'review', 'sections', 'administrative', 'questions']) {
    const bytes=make({ headerLayout: 'yamal_alt', scoreTableMode: mode }),xml = entries(bytes)['word/document.xml'];
    assert.match(xml, /<wp:docPr\b[^>]*name="yamal-mark"[^>]*descr="يا مال العز"/);
    assert.match(xml, /<a:blip\b[^>]*r:embed=/);
    assert.ok([...new Map(readZipStoredSync(bytes))].some(([name,data])=>name.startsWith('word/media/')&&data.length===yamalMarkBytes.length&&data.every((value,i)=>value===yamalMarkBytes[i])),'Every score mode retains the exact national-mark image');
    assert.equal(text(xml).includes('الدرجة رقمًا'), ['administrative', 'questions'].includes(mode));
    const sectionRecord = tables(xml).some(table => { const first = cells(table)[0]; return first?.[0] === 'القسم' && first?.[1] === 'الدرجة المخصصة'; });
    assert.equal(sectionRecord, mode === 'sections');
    assert.equal(text(xml).includes('الدرجة النهائية رقمًا'), mode === 'review');
    for (const q of questions) assert.ok(text(xml).includes(q.stem));
  }
});

await check('WORD10-06', 'Bilingual header labels cover institution, metadata, student, mirror and cover', async () => {
  const e = await save('Word-Bilingual-Cover.docx', make({ headerLayout: 'bilingual', headerLanguage: 'en', scoreTableMode: 'administrative', coverMode: 'separate', eduDir: 'إدارة تعليم تجريبية', eduOffice: 'مكتب تجريبي' }));
  const t = text(e['word/document.xml']);
  for (const pair of ['المدرسة / School', 'إدارة التعليم / Education department', 'مكتب التعليم / Education office', 'المادة / Subject', 'الصف / Grade', 'الزمن / Time', 'التاريخ / Date', 'الصفحات / Pages', 'اسم الطالب / الطالبة / Student name', 'الفصل / الشعبة / Class', 'رقم الجلوس / Seat no.', 'الدرجة رقمًا / Numeric mark', 'المجموع / Total', 'قبل البدء / Before you begin']) {
    assert.ok(t.includes(pair), pair);
  }
  assert.ok(t.includes('بسم الله الرحمن الرحيم'));
  return { labels: 'Arabic / English', originalArabicValuesPreserved: true };
});

await check('WORD10-07', 'BW and ink saver affect title and mirrors; national variants embed the original mark', async () => {
  for (const headerLayout of ['school', 'administrative', 'yamal', 'yamal_alt']) {
    const gray = entries(make({ headerLayout, scoreTableMode: 'administrative', color: 'bw' }))['word/document.xml'];
    const colored = entries(make({ headerLayout, scoreTableMode: 'administrative', color: 'emerald' }))['word/document.xml'];
    const monoHeader = tables(gray).slice(0, 6).join('');
    assert.ok(!monoHeader.includes('125F50')); assert.ok(!monoHeader.includes('059669'));
    assert.notEqual(gray, colored);
    const saving = normalizeSaudiPrintOpts({ ...base, headerLayout, scoreTableMode: 'administrative', color: 'emerald', inkSaver: true });
    assert.equal(saving.inkSaver, true);
    const ink = entries(buildExamSheetDocx({ title, forms: [{ label: 'أ', questions }], opts: saving, yamalMarkBytes }))['word/document.xml'];
    const fills=xml=>[...xml.matchAll(/<w:shd\b[^>]*w:fill="([A-Fa-f0-9]{6})"/g)].map(m=>m[1].toUpperCase());
    assert.ok(fills(tables(ink).slice(0,2).join('')).every(fill=>fill==='FFFFFF'),'Any masthead/title shading must be white in ink-saving mode');
    const inkMirror=tables(ink).find(table=>text(table).includes('الدرجة رقمًا'));
    assert.ok(inkMirror);assert.ok(fills(inkMirror).length>0);assert.ok(fills(inkMirror).every(fill=>fill==='FFFFFF'),'Administrative score shading must be white in ink-saving mode');
    if (headerLayout.startsWith('yamal')) {assert.ok(Object.keys(entries(make({ headerLayout }))).some(k => k.startsWith('word/media/')));assert.match(ink,/<a:grayscl\/>/);}
  }
  await save('Word-Yamal-Color.docx', make({ headerLayout: 'yamal', color: 'emerald', scoreTableMode: 'administrative' }));
  await save('Word-Yamal-Alt-Ink-Saver.docx', make({ headerLayout: 'yamal_alt', color: 'emerald', inkSaver: true, scoreTableMode: 'administrative' }));
  const ministryLogo = await fs.readFile(path.join(import.meta.dirname,'../cloudflare/published81/wisaa/visual-assets/ministry-education-logo.png'));
  const monoDoc = await save('Word-Official-Complete-Sample.docx',make({headerLayout:'school',scoreTableMode:'administrative',ministry:true,gov1:'المملكة العربية السعودية',gov2:'وزارة التعليم',eduDir:'الإدارة العامة للتعليم بمنطقة تجريبية',eduOffice:'مكتب التعليم النموذجي — بيانات للمعاينة',school:'مدرسة وساع التجريبية',logoDataUrl:'data:image/png;base64,'+ministryLogo.toString('base64'),color:'bw'}));
  assert.match(monoDoc['word/document.xml'],/<a:blip\b[^>]*><a:grayscl\/>/,'the actual embedded logo receives the grayscale effect');
});

await check('WORD10-08', 'Answer space honors explicit 1–24 lines and safe written defaults', async () => {
  for (const n of [1, 4, 24]) {
    const q = { ...item('short_answer', 1), answerLines: n };
    const e = entries(make({ scoreTableMode: 'none' }, [{ label: 'أ', questions: [q] }]));
    assert.equal((e['word/document.xml'].match(/<w:bottom w:val="dashed"/g) || []).length, n);
    if (n === 24) await save('Word-Answer-Lines-24.docx', make({ scoreTableMode: 'none' }, [{ label: 'أ', questions: [q] }]));
  }
  for (const [type, n] of [['short_answer', 3], ['essay', 5]]) {
    const q = { ...item(type, 1), answerKey: 'إجابة توضيحية' };
    const xml = entries(make({ scoreTableMode: 'none' }, [{ label: 'أ', questions: [q] }]))['word/document.xml'];
    assert.equal((xml.match(/<w:bottom w:val="dashed"/g) || []).length, n);
  }
  for (const answerLines of [-2, 0, 25, 4.5, 'bad']) assert.equal(resolveAnswerLines({ answerLines }, 3), 3);
  assert.equal(resolveAnswerLines({ answerLines: '4' }), 4);
});

await check('WORD10-09', 'Matching and ordering preserve item labels and answer identities', async () => {
  const qs = [
    { id: 'matching', type: 'matching', stem: 'صل كل مادة بحالتها.', points: 2, items: [{ id: 'i1', label: 'الحجر' }, { id: 'i2', text: 'الماء' }], targets: [{ id: 't1', text: 'صلب' }, { id: 't2', label: 'سائل' }], answerKey: { i1: 't1', i2: 't2' } },
    { id: 'order', type: 'sentence_order', stem: 'رتّب مراحل النشاط.', points: 3, options: [], items: [{ id: 'o1', text: 'التخطيط' }, { id: 'o2', label: 'التنفيذ' }, { id: 'o3', text: 'المراجعة' }], answerKey: ['o1', 'o2', 'o3'] },
  ];
  const original = JSON.stringify(qs);
  for (const key of [false, true]) {
    const e = await save(key ? 'Word-Structured-Key.docx' : 'Word-Structured-Student.docx', make({ scoreTableMode: 'questions' }, [{ label: 'أ', questions: qs }], key));
    const t = text(e['word/document.xml']);
    for (const label of ['الحجر', 'الماء', 'صلب', 'سائل', 'التخطيط', 'التنفيذ', 'المراجعة']) assert.ok(t.includes(label), label);
    assert.ok(!t.includes('[object Object]')); assert.ok(!t.includes('i1 ← t1')); assert.ok(!t.includes('o1'));
  }
  assert.equal(JSON.stringify(qs), original);
});

await check('WORD10-10', 'A–D forms have independent end bookmarks, page restarts and footer references', async () => {
  const forms = ['أ', 'ب', 'ج', 'د'].map((label, i) => ({ label, questions: i % 2 ? twenty.slice().reverse() : twenty }));
  for (const key of [false, true]) {
    const e = await save(key ? 'Word-Four-Forms-Key.docx' : 'Word-Four-Forms-Cover.docx', make({ headerLayout: 'administrative', scoreTableMode: 'administrative', coverMode: 'separate' }, forms, key));
    const xml = e['word/document.xml'];
    assert.equal((xml.match(/<w:pgNumType w:start="1"\/>/g) || []).length, 4);
    assert.equal((xml.match(/<w:bookmarkStart /g) || []).length, 4);
    assert.match(e['word/settings.xml'], /<w:updateFields w:val="true"\/>/);
    for (let i = 0; i < 4; i++) {
      const footer = e[i ? `word/footer-s${i}.xml` : 'word/footer1.xml'];
      assert.ok(footer.includes(`PAGEREF WisaaFormEnd${i + 1}`));
      assert.ok(xml.includes(`w:name="WisaaFormEnd${i + 1}"`));
      assert.ok(text(footer).includes('—'));
      assert.ok(!footer.includes('SECTIONPAGES'));
    }
    if (!key) assert.equal((xml.match(/<w:pageBreakBefore\/>/g) || []).length, 4);
  }
  return { forms: 4, totalField: 'PAGEREF of each form end; updated on open', cachedUnknownTotal: '—', renderedCheck: 'separate LibreOffice receipt' };
});

const source = await fs.readFile(path.join(import.meta.dirname,'../cloudflare/published81/wisaa/docx-export.mjs'));
await check('WORD10-11', 'Listening and reading preserve subquestions and full 24-line response areas without exposing audio text', () => {
  for (const type of ['reading_comprehension','listening']) {
    const q={id:'compound',type,stem:'أجب عن الأسئلة التابعة.',points:4,audio:type==='listening'?{ttsText:'PRIVATE-AUDIO-TRANSCRIPT'}:null,passage:type==='reading_comprehension'?'نص قراءة تجريبي قصير للاختبار.':null,subQuestions:[{id:'child-a',type:'short_answer',stem:'السؤال الفرعي الأول.',answerKey:'PRIVATE-FIRST',points:2,answerLines:24},{id:'child-b',type:'short_answer',stem:'السؤال الفرعي الثاني.',answerKey:'PRIVATE-SECOND',points:2,answerLines:2}],answerKey:{'child-a':'PRIVATE-FIRST','child-b':'PRIVATE-SECOND'}};
    const xml=entries(make({scoreTableMode:'questions'},[{label:'أ',questions:[q]}]))['word/document.xml'];
    const content=text(xml);
    assert.ok(content.includes('السؤال الفرعي الأول.')); assert.ok(content.includes('السؤال الفرعي الثاني.'));
    assert.equal((xml.match(/<w:bottom w:val="dotted"/g)||[]).length,26);
    assert.ok(!content.includes('PRIVATE-FIRST'));assert.ok(!content.includes('PRIVATE-SECOND'));assert.ok(!content.includes('PRIVATE-AUDIO-TRANSCRIPT'));
    assert.ok(content.includes('السؤال 1.1 (2)'));assert.ok(content.includes('السؤال 1.2 (2)'));
    const key=text(entries(make({scoreTableMode:'questions'},[{label:'أ',questions:[q]}],true))['word/document.xml']);
    assert.ok(key.includes('PRIVATE-FIRST'));assert.ok(key.includes('PRIVATE-SECOND'));
  }
});

await check('WORD10-12', 'Numeric keys include the required unit once and preserve extra working lines', () => {
  for (const answerKey of ['0.8', '0.8 متر']) {
    const q={id:'numeric-unit',type:'numeric',stem:'حوّل الطول إلى متر.',answerKey,unit:'متر',points:2,answerLines:24};
    const forms=[{label:'أ',questions:[q]}];
    const student=entries(make({scoreTableMode:'none'},forms))['word/document.xml'];
    const key=text(entries(make({scoreTableMode:'none'},forms,true))['word/document.xml']);
    assert.equal((student.match(/<w:bottom w:val="dotted"/g)||[]).length,23);
    assert.ok(key.includes('0.8 متر'));assert.ok(!key.includes('متر متر'));
    assert.ok(!text(student).includes('0.8'));
  }
});

await check('WORD10-13', 'A bounded matching prompt and answer table share a non-splittable Word row', () => {
  const allTables = xml => {
    const stack=[], result=[];
    for (const match of xml.matchAll(/<w:tbl>|<\/w:tbl>/g)) {
      if (match[0] === '<w:tbl>') stack.push(match.index);
      else { const start=stack.pop(); if(start!==undefined) result.push(xml.slice(start,match.index+match[0].length)); }
    }
    return result;
  };
  for (const count of [4,12]) {
    const q={id:'matching-flow',type:'matching',stem:'مرجع المزاوجة المحدود: صل كل عنصر بما يناسبه.',points:count,items:Array.from({length:count},(_,i)=>({id:'l'+i,text:'عنصر '+i})),targets:Array.from({length:count},(_,i)=>({id:'r'+i,text:'هدف '+i})),answerKey:Object.fromEntries(Array.from({length:count},(_,i)=>['l'+i,'r'+i]))};
    const xml=entries(make({headerLayout:'yamal',scoreTableMode:'none'},[{label:'أ',questions:[q]}]))['word/document.xml'];
    // Arabic labels may span multiple Word runs; test their visible text.
    const wrapper=allTables(xml).find(t=>text(t).includes('مرجع المزاوجة المحدود')&&text(t).includes('العمود (أ)'));
    assert.equal(!!wrapper,count===4);
    if(wrapper) assert.match(wrapper.slice(wrapper.indexOf('</w:tblGrid>')+'</w:tblGrid>'.length),/^<w:tr><w:trPr><w:cantSplit\/>/,'The outer wrapper row itself must not split');
  }
});

await check('WORD10-14', 'Separate covers put visible student fields once on the opening page and never replay them after the cover', () => {
  for (const headerLayout of ['school','administrative']) {
    for (const headerLanguage of ['ar','en']) {
      const common={headerLayout,headerLanguage,coverMode:'separate',scoreTableMode:'none'};
      const hidden=text(entries(make({...common,student:false}))['word/document.xml']);
      const visibleXml=entries(make({...common,student:true}))['word/document.xml'];
      const visible=text(visibleXml);
      for (const label of ['اسم الطالب','رقم الجلوس','Student','Seat no.']) assert.ok(!hidden.includes(label),headerLayout+' / '+headerLanguage+' / '+label);
      const studentLabel=headerLanguage==='en'?'Student name:':'اسم الطالب / الطالبة:';
      const seatLabel=headerLanguage==='en'?'Seat no.':'رقم الجلوس';
      for (const label of [studentLabel, seatLabel]) {
        assert.equal(visible.split(label).length - 1, 1, 'identity appears exactly once: '+label);
        const continuation=text(visibleXml.split('<w:pageBreakBefore/>').slice(1).join(''));
        assert.ok(!continuation.includes(label), 'cover identity must not replay: '+label);
      }
      assert.ok(hidden.includes(title));
      for (const q of questions) assert.ok(hidden.includes(q.stem));
    }
  }
});

await check('WORD12-MODEL-ANSWER','Model answers without answerKey survive teacher export and remain absent from student sheets',async()=>{
  const essay={id:'model-only',type:'essay',stem:'فسر العلاقة.',points:2,modelAnswer:'PRIVATE-MODEL-ANSWER',rubric:[{criterion:'سبب منطقي',max:2}]};
  const qs=[essay,{id:'compound-model',type:'reading_comprehension',stem:'اقرأ وأجب.',passage:'نص توضيحي.',points:2,subQuestions:[{...essay,id:'sub-model'}]}];
  const student=text(entries(make({scoreTableMode:'none'},[{label:'أ',questions:qs}],false))['word/document.xml']);
  const key=await save('Word-Model-Answer-Key.docx',make({scoreTableMode:'none'},[{label:'أ',questions:qs}],true));
  const content=text(key['word/document.xml']);assert.ok(!student.includes('PRIVATE-MODEL-ANSWER'));assert.equal(content.split('PRIVATE-MODEL-ANSWER').length-1,2);assert.ok(content.includes('سبب منطقي'));
});
const receipt = {
  version: 10, scope: 'Source OOXML regression and actual editable DOCX fixtures',
  source: { file: 'docx-export.mjs', bytes: source.length, sha256: sha(source) },
  summary: { passed: checks.filter(c => c.status === 'pass').length, failed: checks.filter(c => c.status === 'fail').length },
  checks, fixtures: files,
  notRun: ['Native Microsoft Word 16 / 365', 'Production deployment', 'Live provider access', 'Browser preview'],
};
await fs.writeFile(path.join(output, 'source-receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
console.log(JSON.stringify({ output, ...receipt.summary }));
for (const check of checks.filter(c => c.status === 'fail')) console.error(check.id + ': ' + check.error);
if (receipt.summary.failed) process.exitCode = 1;
