import assert from 'node:assert/strict';
import { buildSchoolPlan, exportPlanCsv, schoolSessions } from '../cloudflare/published81/school-plan-model.mjs';

const sample = {
  grade: 'g6', subject: 'science', source: 'classroom', school: 'مدرسة تجريبية', period: 'أسبوعان',
  skill: 'الانتشار', label: 'نسبة الإجابات الصحيحة', baselineRef: 'جدول التشخيص', activity: 'ورقة تطبيق',
  owner: 'معلم العلوم', target: '٨٠', baseline: { correct: '١٢', total: '۲۰' },
  followup: { correct: '١٦', total: '٢٠' }, followupRef: 'جدول المتابعة', sameCohort: true, parallelMeasure: true,
};
assert.equal(buildSchoolPlan(sample).difference, 20);
assert.equal(buildSchoolPlan(sample).reached, true);
assert.equal(buildSchoolPlan({ ...sample, sameCohort: false }).difference, null);
assert.equal(buildSchoolPlan({ ...sample, parallelMeasure: false }).reached, null);
assert.equal(buildSchoolPlan({ ...sample, grade: 'g3' }).error, 'path');
assert.equal(buildSchoolPlan({ ...sample, baseline: { correct: '0', total: '0' } }).error, 'baseline');
assert.equal(buildSchoolPlan({ ...sample, baseline: { correct: '0', total: '20' } }).baseline.percent, 0);
assert.equal(buildSchoolPlan({ ...sample, baseline: { correct: '٢١', total: '٢٠' } }).error, 'baseline');
assert.equal(buildSchoolPlan({ ...sample, baseline: { correct: '١٫٥', total: '٢٠' } }).error, 'baseline');
assert.equal(buildSchoolPlan({ ...sample, followupRef: '' }).error, 'followup');
assert.equal(buildSchoolPlan({ ...sample, followup: {} }).error, 'followup');
assert.equal(buildSchoolPlan({ ...sample, followup: { correct: 1, total: 1 } }).difference, null);
assert.equal(buildSchoolPlan({ ...sample, target: '٢٩', baseline: { correct: 5, total: 100 }, followup: { correct: 29, total: 100 } }).reached, true);
assert.equal(buildSchoolPlan({ ...sample, target: '٦٦٫٦٧', baseline: { correct: 1, total: 3 }, followup: { correct: 2, total: 3 } }).reached, true);
const matched = { beforePercent: 0, afterPercent: 80, delta: 80, matchedCount: 5, pendingCount: 1, independentCheck: true };
const differentItems = { ...sample, baseline: { correct: 0, total: 5 }, followup: { correct: 8, total: 10 },
  sameCohort: false, parallelMeasure: false };
assert.equal(buildSchoolPlan(differentItems).difference, null);
assert.equal(buildSchoolPlan(differentItems, matched).difference, 80);
assert.equal(buildSchoolPlan(differentItems, matched).reached, true);
assert.equal(buildSchoolPlan(differentItems, { ...matched, independentCheck: false }).difference, null);
const official = { ...sample, source: 'official', year: '٢٠٢٦', baseline: { correct: '٧٢٫٤' } };
assert.equal(buildSchoolPlan(official).error, 'officialFollowup');
assert.equal(buildSchoolPlan({ ...official, followup: {}, followupRef: '' }).baseline.percent, 72.4);
assert.equal(buildSchoolPlan({ ...official, year: '', followup: {}, followupRef: '' }).error, 'year');
assert.equal(exportPlanCsv([['أ,ب','"س"'], ['\t=1+2', 'أثر']]), '\ufeff"أ,ب","""س"""\r\n"\'\t=1+2","أثر"');
const meetings = schoolSessions(sample, buildSchoolPlan(sample));
assert.match(meetings.first[0][1], /الانتشار/);
assert.equal(meetings.second[0][1], sample.activity);
assert.match(meetings.second[1][1], /الملاحظة/);
assert.match(meetings.second[2][1], /دون تلميحات عن سؤال جديد/);
const high = { ...sample, baseline: { correct: '19', total: '20' } };
assert.match(schoolSessions(high, buildSchoolPlan(high)).second[0][0], /سياق جديد/);
// Round 2: Official card with Hijri year + % stripping + enrichment when baseline >= target
const officialHijri = { ...sample, source: 'official', year: '١٤٤٧هـ', target: '٧٥٪', baseline: { correct: '٨٢٫٥٪' }, followup: {}, followupRef: '' };
const builtOfficialHijri = buildSchoolPlan(officialHijri);
assert.equal(builtOfficialHijri.year, 1447);
assert.equal(builtOfficialHijri.baseline.percent, 82.5);
assert.match(schoolSessions(officialHijri, builtOfficialHijri).second[0][0], /إثرائي|تعميق|سياق جديد/);
console.log(JSON.stringify({ passed: true, assertions: 30 }));
