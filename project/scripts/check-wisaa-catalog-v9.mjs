// Source-level regressions only: SQLite in memory, synthetic content, no network/build/browser.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {libModel, publicModel, publicItems, answerFor} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {scanCommunity, handleCatalogApi, parseSheetOpts, loadLibModel} from '../cloudflare/published81/wisaa/catalog-api.mjs';
import {copyLibraryItem} from '../cloudflare/published81/wisaa/wisaa-library.mjs';
import {renderModel, renderCommunity} from '../cloudflare/published81/wisaa/catalog-pages.mjs';
import {WisaaError, jsonRes} from '../cloudflare/published81/wisaa/wisaa-http.mjs';
import {syntheticPublishedLibraryPayload} from './wisaa-synthetic-library-fixture.mjs';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const receiptPath = path.resolve(process.argv[2] || path.join(project, '../evidence/v9/catalog-checks.json'));
const checks = [];
const originalFetch = globalThis.fetch;
globalThis.fetch = async () => { throw new Error('External network is disabled in this regression suite.'); };
const id = n => 'lib_' + Number(n).toString(16).padStart(32, '0');
const row = {id: id(1), kind: 'collection', title: 'تجميعة اصطناعية', subject: 'العلوم', grade: 'سادس ابتدائي', rights_note: 'محتوى اصطناعي للاختبار فقط'};
const question = (stem = 'أي اختيار يطابق المطلوب؟', extra = {}) => ({type: 'mcq', stem, options: ['الأول', 'الثاني'], answerKey: 'opt_2', explanation: 'شرح اصطناعي لا يُعرض في الإسقاط العام', ...extra});
const makeModel = payload => libModel(row, payload, null, null);
const check = async (name, fn) => {
  try { await fn(); checks.push({name, ok: true}); console.log('PASS', name); }
  catch (error) { checks.push({name, ok: false, error: String(error.stack || error)}); console.error('FAIL', name, error.message); }
};
const sql = new DatabaseSync(':memory:');
const migration = await readFile(path.join(project, 'cloudflare/migrations/0013_wisaa_complete.sql'), 'utf8');
sql.exec(migration.slice(migration.indexOf('CREATE TABLE IF NOT EXISTS wisaa_library_items'), migration.indexOf('CREATE TABLE IF NOT EXISTS wisaa_teacher_records')));
sql.exec(await readFile(path.join(project, 'cloudflare/migrations/0017_wisaa_library_versions_shares.sql'), 'utf8'));
const db = {
  prepare(text) {
    const statement = sql.prepare(text);
    const bound = values => ({
      all: async () => ({results: statement.all(...values)}),
      first: async () => statement.get(...values) || null,
      run: async () => { const r = statement.run(...values); return {meta: {changes: Number(r.changes)}}; },
    });
    return {...bound([]), bind: (...values) => bound(values)};
  },
};
const helpers = {requireDb: () => db, WisaaError, jsonRes};
const add = (n, payload = {questions: [question()]}, extra = {}) => {
  payload = syntheticPublishedLibraryPayload(payload);
  const r = {...row, id: id(n), title: 'مورد اصطناعي ' + n, visibility: 'community', review_status: 'published', updated_at: n, created_at: n, source_item_id: null, ...extra};
  sql.prepare(`INSERT INTO wisaa_library_items(id,scope_id,owner_id,kind,visibility,review_status,title,subject,grade,source_item_id,rights_note,payload_json,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(r.id, 'scope_test', 'teacher_test', r.kind, r.visibility, r.review_status, r.title, r.subject, r.grade, r.source_item_id, r.rights_note, JSON.stringify(payload), r.created_at, r.updated_at);
  return r.id;
};
const api = async query => {
  const response = await handleCatalogApi(new Request('https://wisaa.test/api/wisaa/catalog/' + query), {}, {}, helpers);
  assert.equal(response.status, 200);
  return response.json();
};
const assertNoKeys = value => {
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    assert.ok(!['c', 'answerKey', 'correct', 'correctIndex', 'explanation', 'itemsMap'].includes(key), 'Public key: ' + key);
    assertNoKeys(child);
  }
};

try {
  await check('CAT-01 preserves 601 questions and the complete original', () => {
    const payload = {questions: Array.from({length: 601}, (_, i) => question('سؤال اصطناعي ' + (i + 1)))};
    const before = JSON.stringify(payload), m = makeModel(payload);
    assert.equal(m.count, 601); assert.equal(m.totalQuestions, 601); assert.equal(m.skipped, 0);
    assert.equal(m.itemsMap.q601.q, 'سؤال اصطناعي 601');
    assert.equal(JSON.stringify(payload), before);
    assertNoKeys(publicModel(m));
  });
  await check('CAT-02 preserves 51 reading children, long passage and child images', () => {
    const passage = 'نص اصطناعي طويل للمراجعة. '.repeat(400);
    const m = makeModel({questions: [{type: 'reading_comprehension', stem: 'اقرأ النص', passage,
      subQuestions: Array.from({length: 51}, (_, i) => question('سؤال النص ' + i, {image: '/assets/figures/test.svg', alt: 'رسم اصطناعي'}))}]});
    assert.equal(m.count, 51); assert.equal(m.totalQuestions, 51);
    const pub = publicModel(m), p = pub.passages[pub.items[50].p];
    assert.equal(p.text, passage.trim()); assert.equal(pub.items[50].img, '/figures/test.svg');
    assert.equal(m.items[50], 'q1-51'); assertNoKeys(pub);
  });
  await check('CAT-03 nested children/sections/payload, references and cycles', () => {
    const payload = {questions: [question()], sections: [{questions: [question()]}], children: [
      {id: 'embedded', payload: {questions: [question(), {type: 'short_answer', stem: 'اكتب تفسيرك'}]}},
      id(999), {id: id(998), type: 'reference'},
    ]};
    payload.children.push(payload);
    const m = makeModel(payload);
    assert.equal(m.totalQuestions, 4); assert.equal(m.count, 3); assert.equal(m.skipped, 1);
    assert.equal(m.unresolvedResources, 3); assert.equal(new Set(m.items).size, m.count);
    assert.equal(m.questionTypes.short_answer, 1); assertNoKeys(publicModel(m));
  });
  await check('CAT-04 truthful single-choice coverage and separate invalid reasons', () => {
    const m = makeModel({questions: [question(), question('صواب أو خطأ؟', {type: 'true_false', options: ['خطأ', 'صواب'], answerKey: false}),
      question('أكمل الحرف', {type: 'missing_letter'}), question('اختر الحركة', {type: 'harakat_practice'}),
      question('اختر كل المناسب', {type: 'multi_select', answerKey: ['opt_1', 'opt_2']}), {type: 'essay', stem: 'فسّر'},
      question('مفتاح ناقص', {answerKey: null}), {type: 'listening', media: {src: '/audio/example.mp3'}, subQuestions: [question()]}]});
    assert.equal(m.totalQuestions, 8); assert.equal(m.count, 4); assert.equal(m.skipped, 4);
    assert.equal(m.unavailableReasons.unsupported, 3); assert.equal(m.unavailableReasons.invalid, 1);
    assert.equal(answerFor(m, 'q2').c, 0);
    assert.equal(publicItems(m)[1].kind, 'true_false');
  });
  await check('CAT-05 rejects ambiguous, duplicate and contradictory keys', () => {
    const invalid = [question('نص خيار مكرر', {options: ['مكرر', 'مكرر'], answerKey: 'مكرر'}),
      question('معرف خيار مكرر', {options: [{id: 'same', text: 'أول'}, {id: 'same', text: 'ثان'}], answerKey: 'same'}),
      question('مفتاحان متناقضان', {answerKey: 'opt_1', correct: 1}),
      question('مفتاح يتضمن جزءًا غير معروف', {answerKey: ['opt_1', 'missing']})];
    const m = makeModel({questions: invalid});
    assert.equal(m.count, 0); assert.equal(m.unavailableReasons.invalid, 4);
  });
  await check('CAT-06 rejects unsafe media instead of silently losing the figure', () => {
    const m = makeModel({questions: ['/assets/../private.svg', '//example.test/image.svg', 'javascript:alert(1)', '/assets/ok.svg'].map(image => question('اعتمد على الشكل', {image}))});
    assert.equal(m.count, 1); assert.equal(m.unavailableReasons.invalid, 3);
    assert.equal(publicItems(m)[0].img, '/assets/ok.svg'); assertNoKeys(publicModel(m));
  });
  await check('CAT-07 explicit invalid print selection never expands to all', () => {
    const m = makeModel({questions: [question(), question(), question()]});
    assert.deepEqual(parseSheetOpts(new URL('https://wisaa.test/print?sel=2,0,2'), m).sel, ['q1', 'q3']);
    assert.equal(parseSheetOpts(new URL('https://wisaa.test/print'), m).sel.length, 3);
    for (const sel of ['', '-1', '1,999', 'NaN', '1,', '1.0', 'all', '0x1']) {
      assert.throws(() => parseSheetOpts(new URL('https://wisaa.test/print?sel=' + encodeURIComponent(sel)), m), e => e.status === 400 && e.code === 'invalid_question_selection');
    }
  });
  for (let n = 1; n <= 650; n++) add(n, {questions: [question(n === 300 ? 'علامة بحث قديمة بعد مئتي مورد' : 'سؤال اصطناعي ' + n)]}, {title: n === 25 ? 'أقدمية بعيدة' : 'مورد اصطناعي ' + n, updated_at: Math.ceil(n / 2)});
  await check('CAT-08 cursor pages reach all 650 resources without duplicates', async () => {
    let cursor = '', count = 0;
    const seen = new Set();
    do {
      const d = await api('community?limit=24&cursor=' + encodeURIComponent(cursor));
      assert.equal(d.available, true); assertNoKeys(d);
      for (const it of d.items) { assert.ok(!seen.has(it.id), 'Duplicate ' + it.id); seen.add(it.id); count++; }
      cursor = d.nextCursor || '';
      assert.equal(d.hasMore, Boolean(cursor));
    } while (cursor);
    assert.equal(count, 650); assert.ok(seen.has(id(1)) && seen.has(id(650)));
  });
  await check('CAT-09 bounded search continues past 600 nonmatching rows', async () => {
    const first = await api('community?q=' + encodeURIComponent('أقدمية بعيدة'));
    assert.equal(first.items.length, 0); assert.equal(first.scanLimited, true); assert.equal(first.scanned, 600);
    assert.equal(first.hasMore, true); assert.ok(first.nextCursor);
    const second = await api('community?q=' + encodeURIComponent('أقدمية بعيدة') + '&cursor=' + encodeURIComponent(first.nextCursor));
    assert.deepEqual(second.items.map(it => it.id), [id(25)]); assert.equal(second.hasMore, false);
  });
  await check('CAT-10 global search reaches old stems, removes six-result cap and labels partial totals', async () => {
    const old = await api('search?q=' + encodeURIComponent('علامة بحث قديمة'));
    assert.ok(old.results.some(it => it.id === id(300))); assert.equal(old.totalIsLowerBound, true);
    const many = await api('search?q=' + encodeURIComponent('مورد اصطناعي') + '&limit=20');
    assert.equal(many.results.filter(it => it.source === 'community').length, 20);
    assert.ok(many.communityCount > 6); assertNoKeys(many);
  });
  await check('CAT-11 nested text search, visibility checks and no key-only matches', async () => {
    add(701, {children: [{questions: [question('أَثَرُ النَّبَاتِ الاصطناعي', {answerKey: 'opt_1', rubric: {stem: 'سرمفتاحمخفي'}})]}]});
    add(702, {questions: [question('عبارةخصوصية')]}, {visibility: 'private', review_status: 'draft'});
    add(703, {questions: [question('عبارةخصوصية')]}, {visibility: 'school'});
    add(704, {questions: [question('عبارةخصوصية')]}, {review_status: 'pending_review'});
    add(705, {questions: [question('عبارةخصوصية')]}, {review_status: 'flagged'});
    const nested = await api('community?q=' + encodeURIComponent('اثر النبات'));
    assert.ok(nested.items.some(it => it.id === id(701)));
    const privateSearch = await api('community?q=' + encodeURIComponent('عبارةخصوصية'));
    assert.equal(privateSearch.items.length, 0);
    const keySearch = await api('community?q=' + encodeURIComponent('سرمفتاحمخفي'));
    assert.equal(keySearch.items.length, 0);
    assert.equal(await loadLibModel({}, helpers, id(702)), null);
    add(706, {children: [id(702), {id: id(702), type: 'reference'}]});
    const reference = await loadLibModel({}, helpers, id(706));
    assert.equal(reference.count, 0); assert.equal(reference.unresolvedResources, 2);
    assertNoKeys(publicModel(reference));
  });
  await check('CAT-12 stable copies ordering and cursor/filter validation', async () => {
    add(801, {}, {visibility: 'private', review_status: 'draft', source_item_id: id(12)});
    add(802, {}, {visibility: 'private', review_status: 'draft', source_item_id: id(12)});
    add(803, {}, {visibility: 'private', review_status: 'draft', source_item_id: id(13)});
    const first = await api('community?sort=copies&limit=1');
    assert.equal(first.items[0].id, id(12)); assert.equal(first.items[0].copies, 2);
    const second = await api('community?sort=copies&limit=1&cursor=' + encodeURIComponent(first.nextCursor));
    assert.equal(second.items[0].id, id(13));
    await assert.rejects(() => scanCommunity({}, helpers, {sort: 'new', cursor: first.nextCursor}), e => e.status === 400);
    await assert.rejects(() => scanCommunity({}, helpers, {cursor: 'bad!'}), e => e.status === 400);
  });
  await check('CAT-13 teacher copy preserves all questions, settings and rights', async () => {
    const payload = syntheticPublishedLibraryPayload({questions: Array.from({length: 601}, (_, i) => question('نسخ كامل ' + i)), children: [{questions: [{type: 'essay', stem: 'سؤال مقالي محفوظ'}]}], settings: {totalPoints: 31, period: 'الثانية'}});
    add(900, payload, {rights_note: 'حقوق التجميعة الاصطناعية محفوظة'});
    const copied = await copyLibraryItem(db, {scopeId: 'other_scope', teacherId: 'other_teacher'}, id(900), 9999);
    assert.equal(copied.visibility, 'private'); assert.equal(copied.sourceItemId, id(900));
    const independentPayload = {...payload}; delete independentPayload.review;
    assert.equal(copied.rightsNote, 'حقوق التجميعة الاصطناعية محفوظة'); assert.deepEqual(copied.payload, independentPayload);
    assert.equal(copied.payload.review, undefined, 'A private copy must not inherit community approval');
    const original = sql.prepare('SELECT payload_json FROM wisaa_library_items WHERE id=?').get(id(900));
    assert.deepEqual(JSON.parse(original.payload_json), payload);
  });
  await check('CAT-14 source markup exposes coverage, honest Forms import, safe text and paging', () => {
    const m = libModel({...row, title: '<img src=x onerror=alert(1)>'}, {questions: [question(), {type: 'essay', stem: 'اكتب'}, question('ناقص', {answerKey: null})]}, null, null);
    const html = renderModel(m);
    assert.ok(html.includes('جهّز استيراد Microsoft Forms')); assert.ok(html.includes('wc-skipped-note'));
    assert.ok(html.includes('محتوى الأصل والتدريب')); assert.ok(!html.includes('نسخة مستقلة تعدّلها'));
    assert.ok(!html.includes('<img src=x onerror=alert(1)>'));
    assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
    for (const attr of ['id="wc-c-search"', 'id="wc-c-more"', 'id="wc-c-status"']) assert.ok(renderCommunity().includes(attr));
  });
  await check('CAT-15 storage failure is unavailable, not a successful empty library', async () => {
    const r = await scanCommunity({}, {...helpers, requireDb: () => { throw new Error('offline'); }});
    assert.equal(r.available, false); assert.equal(r.rows.length, 0);
  });
  await check('CAT-16 shared reading figure survives flattening; two distinct figures are not silently collapsed', () => {
    const m = makeModel({questions: [{type: 'reading_comprehension', passage: 'نص ومعه شكل مشترك', media: {src: '/assets/shared.svg', alt: 'الشكل المشترك'}, subQuestions: [question(), question('سؤال له شكل ثانٍ', {image: '/assets/other.svg'})]}]});
    assert.equal(m.totalQuestions, 2); assert.equal(m.count, 1); assert.equal(m.unavailableReasons.invalid, 1);
    const out = publicItems(m);
    assert.equal(out[0].img, '/assets/shared.svg'); assert.equal(out[0].alt, 'الشكل المشترك');
    assertNoKeys(publicModel(m));
  });
} finally {
  sql.close(); globalThis.fetch = originalFetch;
  const source = [];
  for (const name of ['catalog-lib.mjs', 'catalog-api.mjs', 'catalog-pages.mjs', 'catalog-app.js', 'catalog.css']) {
    const bytes = await readFile(path.join(project, 'cloudflare/published81/wisaa', name));
    source.push({name, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex')});
  }
  await mkdir(path.dirname(receiptPath), {recursive: true});
  await writeFile(receiptPath, JSON.stringify({at: new Date().toISOString(), runtime: process.version, scope: 'Current source imports and SQLite in memory; no Worker build, browser, production, AI or external Forms service', passed: checks.filter(c => c.ok).length, failed: checks.filter(c => !c.ok).length, checks, source}, null, 2) + '\n');
}
console.log(JSON.stringify({passed: checks.filter(c => c.ok).length, failed: checks.filter(c => !c.ok).length, receipt: receiptPath}));
if (checks.some(c => !c.ok)) process.exitCode = 1;
