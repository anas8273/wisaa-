import assert from 'node:assert/strict';
import { adjacentMeasurement, readCardFields, validateCard } from '../cloudflare/published81/result-card-model.mjs';
import { buildSchoolPlan, gradeSubjects, normalizedNumber } from '../cloudflare/published81/school-plan-model.mjs';

const item = (str, height) => ({ str, transform: [1, 0, 0, 1, 20, height] });
const pages = [{ page: 1, items: [
  item('المدرسة: مدرسة تجريبية', 780),
  item('الفترة: الأحد إلى الخميس', 750),
  item('الصف: السادس الابتدائي', 720),
  item('المادة', 690), item('العلوم', 690),
  item('المهارة: الانتشار', 660),
  item('المؤشر: نسبة الإجابات الصحيحة', 630),
  item('الصحيح في القياس الأول:', 600), item('١٢', 600),
  item('إجمالي الفرص في القياس الأول: ۳۰', 570),
] }, { page: 2, items: [
  item('الصحيح في القياس اللاحق: ١٨', 780),
  item('إجمالي الفرص في القياس اللاحق: ٣٠', 750),
] }];
const classroom = readCardFields('classroom', pages);
assert.deepEqual(classroom.matches.get('baseCorrect'), [{ page: 1, line: 7, value: '١٢' }]);
assert.deepEqual(classroom.matches.get('afterCorrect'), [{ page: 2, line: 1, value: '١٨' }]);
assert.equal(classroom.mixedMeasures, false);
assert.equal(readCardFields('official', pages).mixedMeasures, true);
assert.equal(readCardFields('classroom', [{ page: 1, items: [] }]).hasText, false);
assert.equal(readCardFields('classroom', [{ page: 1, items: [item('٣٠', 700)] }]).matches.size, 0);
const conflict = [...pages, { page: 3, items: [item('إجابات صحيحة في القياس الأول: ١٣', 800)] }];
assert.deepEqual(readCardFields('classroom', conflict).matches.get('baseCorrect').map(hit => hit.value), ['١٢', '١٣']);

const raw = Object.fromEntries([...classroom.matches].map(([key, [hit]]) => [key, hit.value]));
const validate = (data, source = 'classroom') => validateCard(source, data, normalizedNumber, gradeSubjects);
assert.deepEqual(validate(raw), { grade: 'g6', subject: 'science' });
assert.equal(validate({ ...raw, baseTotal: '٠' }).error, 'baseline');
assert.equal(validate({ ...raw, baseCorrect: '٠', baseTotal: '٠' }).error, 'noParticipation');
assert.equal(validate({ ...raw, afterTotal: '' }).error, 'followup');
assert.equal(validate({ ...raw, school: '' }).error, 'details');
assert.equal(validate({ ...raw, grade: 'الثالث الابتدائي' }).error, 'path');
const official = readCardFields('official', [{page: 1, items: [
  item('السنة: ٢٠٢٦', 700), item('النسبة المنشورة: ٧٢٫٤٪', 670),
]}]);
assert.equal(official.matches.get('baseCorrect')[0].value, '٧٢٫٤');
assert.equal(validate({ ...raw, year: '٢٦' }, 'official').error, 'year');

function plan(overrides) {
  const values = { ...raw, ...overrides };
  return buildSchoolPlan({
    ...values, ...validate(values), baselineRef: 'العينة · ص ١', followupRef: 'العينة · ص ٢',
    source: 'classroom', activity: 'ورقة تطبيق', owner: 'معلم العلوم', target: '٦٠',
    baseline: { correct: values.baseCorrect, total: values.baseTotal },
    followup: { correct: values.afterCorrect, total: values.afterTotal },
    sameCohort: true, parallelMeasure: true,
  });
}
assert.deepEqual([plan().baseline.percent, plan().followup.percent, plan().difference], [40, 60, 20]);
assert.equal(plan({ afterTotal: '٢٩' }).difference, null);
assert.equal(plan({ baseCorrect: '٠' }).baseline.percent, 0);
assert(adjacentMeasurement({page: 1, line: 4}, {page: 1, line: 5}));
assert(!adjacentMeasurement({page: 1, line: 4}, {page: 2, line: 5}));
assert(!adjacentMeasurement({page: 1, line: 4}, {page: 1, line: 8}));
assert(!adjacentMeasurement({page: 1, line: 4, y: 500, height: 15}, {page: 1, line: 5, y: 450, height: 15}));
const placed = (str, x, width) => ({ str, width, height: 15, transform: [1, 0, 0, 1, x, 200] });
const fragmented = readCardFields('classroom', [{
  page: 1, items: [placed('ﺎل', 260, 12), placed('اﻟﺴﺆ', 272, 30), placed('المھ', 420, 28), placed('ﺎرة', 400, 20)],
}]);
assert.equal(fragmented.matches.get('skill')[0].value, 'السؤال');

// Round 2: Multi-column ETEC official card table + Hijri year + sub-domains + benchmarks
const etecRow = (cells, y) => cells.map(([str, x]) => ({ str, width: 40, height: 14, transform: [1, 0, 0, 1, x, y] }));
const multiColOfficial = readCardFields('official', [{
  page: 1,
  items: [
    ...etecRow([['اسم المدرسة', 480], ['ابتدائية النهضة', 320], ['عام التطبيق', 200], ['١٤٤٧هـ', 110]], 760),
    ...etecRow([['الصف', 480], ['الصف السادس الابتدائي', 310], ['المادة', 200], ['الرياضيات', 110]], 730),
    ...etecRow([['المؤشر الجامع', 480], ['٦٤٫٥٪', 360], ['المتوسط الوطني', 220], ['٦١٫٢٪', 110]], 700),
    ...etecRow([['الأعداد والعمليات', 480], ['٥٢٫٣٪', 350], ['الهندسة والقياس', 220], ['٧١٫٠٪', 110]], 670),
  ],
}]);
assert.equal(multiColOfficial.matches.get('school')[0].value, 'ابتدائية النهضة');
assert.equal(multiColOfficial.matches.get('year')[0].value, '١٤٤٧هـ');
assert.deepEqual(multiColOfficial.matches.get('subject').map(h => h.value), ['الرياضيات']);
assert.equal(multiColOfficial.benchmarks.length, 2);
assert.equal(validate({ ...raw, grade: 'الصف السادس الابتدائي', subject: 'الرياضيات', year: '١٤٤٧هـ', baseCorrect: '٥٢٫٣٪' }, 'official').grade, 'g6');
assert(multiColOfficial.domains.some(d => d.name === 'الأعداد والعمليات' && d.value === '٥٢٫٣'));
assert(multiColOfficial.benchmarks.some(b => b.label.includes('المتوسط الوطني') && b.value === '٦١٫٢'));
console.log(JSON.stringify({ passed: true, assertions: 30 }));
