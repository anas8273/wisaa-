const digits = '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹';

export const gradeSubjects = Object.freeze({
  g3: ['reading', 'math'],
  g6: ['reading', 'math', 'science'],
  g9: ['reading', 'math', 'science'],
});

export function normalizedNumber(input) {
  const value = String(input ?? '').trim()
    .replace(/^[%٪\s]+|[%٪\s]+$/g, '')
    .replace(/[٠-٩۰-۹]/g, digit => String(digits.indexOf(digit) % 10))
    .replace(/[٫,،]/g, '.');
  return /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : NaN;
}

export function extractCardYear(input) {
  const normalized = String(input ?? '').trim()
    .replace(/[٠-٩۰-۹]/g, digit => String(digits.indexOf(digit) % 10))
    .replace(/\s*(?:هـ|ه|م)\.?\s*$/u, '');
  return /^\d{4}$/.test(normalized) ? Number(normalized) : NaN;
}

function isFourDigitYear(input) {
  return Number.isFinite(extractCardYear(input));
}

export function schoolSessions(data, plan) {
  const transfer = plan.baseline.percent >= plan.target;
  const product = {
    reading: 'يستشهد الطالب بعبارة من النص ويبيّن علاقتها بإجابته.',
    math: 'يكتب الطالب خطوات الحل ويشرح كيف تحقّق من الناتج.',
    science: 'يصف الطالب الملاحظة ويدعم تفسيره بدليل.',
  }[data.subject];
  return {
    first: [
      ['اللقاء الأول · نقطة البداية', 'أجب بصورة مستقلة عن سؤال في «' + data.skill + '» واكتب كيف توصلت لإجابتك.'],
      transfer
        ? ['اللقاء الثاني · تعميق وتبرير متقدم', 'ناقش مسألة أو نصًا استدلاليًا مركبًا على المهارة، وقارن بين طريقتين للوصول إلى الحل الصحيح.']
        : ['اللقاء الثاني · نموذج وتطبيق موجه', 'راجع مثالًا محلولًا على المهارة مع المعلم، ثم طبّق الخطوات على مثال مشابه.'],
    ],
    second: [
      [transfer ? 'اللقاء الأول · تطبيق إثرائي في سياق جديد' : 'اللقاء الأول · تدريب على الخطوة التي تحتاج دعمًا', data.activity],
      ['شاهد النشاط', product],
      ['اللقاء الثاني · إعادة القياس', 'أجب دون تلميحات عن سؤال جديد في «' + data.skill + '» وسلّمه لمراجعة تقدّمك.'],
    ],
  };
}

export function buildSchoolPlan(data, linked = null) {
  const { grade, subject, source, label, school, period, skill, baselineRef, followupRef, activity, owner } = data;
  if (!Object.hasOwn(gradeSubjects, grade) || !gradeSubjects[grade].includes(subject)) return { error: 'path' };
  if (!['official', 'simulation', 'classroom'].includes(source)) return { error: 'source' };
  if ([school, period, skill, label, baselineRef, activity, owner].some(value => !String(value ?? '').trim())) return { error: 'details' };
  if (source === 'official' && !isFourDigitYear(data.year)) return { error: 'year' };

  const target = normalizedNumber(data.target);
  if (!Number.isFinite(target) || target > 100) return { error: 'target' };

  const baseline = rate(data.baseline, source);
  if (!baseline) return { error: 'baseline' };

  const hasFollowup = [data.followup?.correct, data.followup?.total, followupRef].some(value => String(value ?? '').trim() !== '');
  if (hasFollowup && source === 'official') return { error: 'officialFollowup' };
  const followup = hasFollowup ? rate(data.followup, source) : null;
  if (hasFollowup && (!followup || !String(followupRef ?? '').trim())) return { error: 'followup' };

  // Decide at the displayed precision. Different denominators may represent incomplete participation.
  const comparable = followup && baseline.denominator === followup.denominator && data.sameCohort === true && data.parallelMeasure === true;
  const targetHundredths = Math.round(target * 100);
  const baselineHundredths = Math.round(baseline.percent * 100);
  const followupHundredths = followup && Math.round(followup.percent * 100);
  // The authenticated assignment comparison counts the same students even
  // when each test used a different number of questions for the same skill.
  if (linked && followup && source === 'classroom') {
    baseline.percent = linked.beforePercent;
    followup.percent = linked.afterPercent;
    const reportable = linked.independentCheck && linked.matchedCount > 0 && Number.isFinite(linked.delta);
    return { source, target: targetHundredths / 100, baseline, followup, year: null, linked,
      difference: reportable ? linked.delta : null,
      reached: reportable ? Math.round(followup.percent * 100) >= targetHundredths : null };
  }
  return {
    source, target: targetHundredths / 100, baseline, followup, year: source === 'official' ? extractCardYear(data.year) : null,
    difference: comparable ? (followupHundredths - baselineHundredths) / 100 : null,
    reached: comparable ? followupHundredths >= targetHundredths : null,
  };
}

function rate({ correct, total } = {}, source) {
  const count = normalizedNumber(correct);
  const denominator = normalizedNumber(total);
  if (source === 'official') {
    if (String(total ?? '').trim() || !Number.isFinite(count) || count > 100) return null;
    return { percent: count, count: null, denominator: null };
  }
  if (!Number.isSafeInteger(count) || !Number.isSafeInteger(denominator) || denominator === 0 || count > denominator) return null;
  return { percent: Math.round(count / denominator * 10000) / 100, count, denominator };
}

export function exportPlanCsv(rows) {
  const cell = value => {
    const raw = String(value ?? '');
    const text = typeof value === 'string' && /^[\s\p{Cc}\p{Cf}]*[=+\-@＝＋－＠]/u.test(raw) ? "'" + raw : raw;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  return '\ufeff' + rows.map(row => row.map(cell).join(',')).join('\r\n');
}
