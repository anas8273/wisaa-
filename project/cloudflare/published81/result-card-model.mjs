const common = [
  ['school', 'المدرسة', 90, ['اسم المدرسة', 'المدرسة أو المجموعة']],
  ['period', 'الفترة', 70, ['فترة القياس', 'الدورة', 'العام الدراسي']],
  ['grade', 'الصف', 30, ['الصف الدراسي', 'المرحلة والصف']],
  ['subject', 'المادة', 25, ['المادة الدراسية', 'مجال التعلم', 'المجال الرئيسي']],
  ['skill', 'المهارة', 100, ['المهارة أو رمز الناتج', 'المجال الفرعي', 'ناتج التعلم']],
  ['label', 'المؤشر', 110, ['تعريف المؤشر', 'نوع المؤشر']],
];
const official = [
  ['year', 'سنة البطاقة', 12, ['السنة', 'العام', 'سنة التطبيق', 'عام التطبيق', 'عام الاختبار']],
  ['baseCorrect', 'النسبة المنشورة', 12, ['النسبة المنشورة في البطاقة', 'متوسط المدرسة', 'أداء المدرسة', 'نسبة الاجتياز', 'نسبة الإتقان']],
];
const counts = [
  ['baseCorrect', 'إجابات صحيحة في القياس الأول', 10, ['الصحيح في القياس الأول']],
  ['baseTotal', 'إجمالي الفرص في القياس الأول', 10, []],
  ['afterCorrect', 'إجابات صحيحة في القياس اللاحق', 10, ['الصحيح في القياس اللاحق']],
  ['afterTotal', 'إجمالي الفرص في القياس اللاحق', 10, []],
];
const grades = {
  'الثالث الابتدائي': 'g3', 'الصف الثالث الابتدائي': 'g3', 'ثالث ابتدائي': 'g3',
  'السادس الابتدائي': 'g6', 'الصف السادس الابتدائي': 'g6', 'سادس ابتدائي': 'g6',
  'الثالث المتوسط': 'g9', 'الصف الثالث المتوسط': 'g9', 'ثالث متوسط': 'g9',
};
const subjects = {
  القراءة: 'reading', 'اللغة العربية': 'reading', 'الفهم القرائي': 'reading',
  الرياضيات: 'math', العلوم: 'science',
};
const benchmarkLabels = new Map([
  ['المؤشر الجامع', 'overallIndex'],
  ['المتوسط الوطني', 'nationalAvg'],
  ['أداء المملكة', 'nationalAvg'],
  ['متوسط إدارة التعليم', 'directorateAvg'],
  ['إدارة التعليم', 'directorateAvg'],
  ['مكتب التعليم', 'officeAvg'],
  ['متقدم', 'levelAdvanced'],
  ['متمكن', 'levelProficient'],
  ['متوسط', 'levelDeveloping'],
  ['منخفض', 'levelLow'],
  ['دون المتوقع', 'levelLow'],
]);
const knownSubdomains = [
  'الأعداد والعمليات', 'الجبر والتحليل', 'الجبر', 'الهندسة والقياس', 'البيانات والاحتمالات', 'الاستدلال الرياضي',
  'اكتساب المفردات', 'الفهم القرائي', 'فهم النص المقروء', 'الاستنتاج والتفسير', 'تقييم النص ونقده',
  'علوم الحياة', 'العلوم الفيزيائية', 'علوم الأرض والفضاء',
];

export const cardFields = source => [...common, ...(source === 'official' ? official : counts)];

export function adjacentMeasurement(correct, total) {
  return Boolean(correct && total && correct.page === total.page && total.line === correct.line + 1 &&
    (correct.y === undefined || total.y === undefined || correct.y - total.y <= 2.4 * Math.max(correct.height, total.height)));
}

function clean(value) {
  return value.normalize('NFKC').replace(/\p{Cf}/gu, '').replace(/\s+/g, ' ').trim();
}

const keyText = text => text.replace(/ی/g, 'ي').replace(/ھ/g, 'ه').replace(/ک/g, 'ك');

function rowCells(items) {
  if (items.some(item => !Number.isFinite(item.width))) return items.map(item => clean(item.str)).filter(Boolean);
  const spans = [];
  for (const item of items.sort((a, b) => a.transform[4] - b.transform[4])) {
    const previous = spans.at(-1)?.at(-1);
    const gap = previous && item.transform[4] - (previous.transform[4] + previous.width);
    if (!previous || gap > Math.max(10, item.height * .7)) spans.push([]);
    spans.at(-1).push(item);
  }
  return spans.map(span => {
    // Arabic PDF text can arrive as separate glyphs in visual order. Reverse
    // the Arabic runs, preserving the left-to-right order of numeric runs.
    const runs = [];
    for (const item of span) {
      const rtl = /\p{Script=Arabic}/u.test(item.str) && !/^[\p{Nd}%٪.,٫\s]+$/u.test(item.str);
      const direction = item.str.trim() ? rtl : runs.at(-1)?.rtl;
      if (!runs.length || runs.at(-1).rtl !== direction) runs.push({ rtl: direction, values: [] });
      runs.at(-1).values.push(item.str);
    }
    if (runs.some(run => run.rtl)) runs.reverse();
    return clean(runs.map(({ rtl, values }) => (rtl ? values.reverse() : values).join('')).join(''));
  }).filter(Boolean);
}

// Capture only labelled rows. Rows with exactly two cells can use a separate
// text item for the value. Other columns and unlabelled values are left alone.
export function readCardFields(source, pages) {
  const labels = new Map(cardFields(source).flatMap(([key, label, max, aliases]) =>
    [label, ...aliases].map(name => [keyText(name), { key, max }])));
  const matches = new Map();
  const domains = [];
  const benchmarks = [];
  let hasText = false;
  let mixedMeasures = false;
  const incompatibleLabels = new Set((source === 'official' ? counts : official.slice(1))
    .flatMap(([, label, , aliases]) => [keyText(label), ...aliases.map(keyText)]));
  const percentCell = text => {
    const cleaned = text.replace(/^\s*[%٪]|[%٪]\s*$/g, '').trim();
    const ascii = cleaned.replace(/[٠-٩۰-۹]/g, d => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10)).replace(/[٫,،]/g, '.');
    return /^\d{1,3}(?:\.\d{1,2})?$/.test(ascii) && Number(ascii) <= 100 ? cleaned : null;
  };
  const pushHit = (key, hit) => {
    const list = matches.get(key) ?? [];
    if (list.length < 30 && !list.some(prev => prev.page === hit.page && prev.line === hit.line && prev.value === hit.value)) {
      list.push(hit);
      matches.set(key, list);
    } else if (list.length >= 30 && !list.some(prev => prev.value === hit.value)) {
      matches.set(key, [...list.slice(0, 29), hit]);
    }
  };
  for (const { page, items } of pages) {
    const positioned = items.filter(item => item.str && Number.isFinite(item.transform?.[4]) && Number.isFinite(item.transform?.[5]));
    hasText ||= positioned.some(item => item.str.trim());
    const rows = [];
    for (const item of positioned.sort((a, b) => b.transform[5] - a.transform[5])) {
      const y = item.transform[5];
      if (!rows.length || rows.at(-1).y - y > 2) rows.push({ y, cells: [] });
      rows.at(-1).cells.push(item);
    }
    for (const [index, { y, cells }] of rows.entries()) {
      const parts = rowCells(cells);
      const height = cells.reduce((largest, item) => Math.max(largest, item.height || 0), 0);
      const pairs = parts.flatMap(line => {
        const delimiter = line.indexOf(':');
        return delimiter < 0 ? [] : [[line.slice(0, delimiter).trim(), line.slice(delimiter + 1).trim()]];
      });
      if (parts.length === 2) {
        for (const [name, value] of [parts, [...parts].reverse()]) {
          const normVal = keyText(value);
          if (!value.includes(':') && !labels.has(normVal) && !incompatibleLabels.has(normVal)) {
            pairs.push([name.replace(/:$/, '').trim(), value]);
          }
        }
      } else if (parts.length > 2) {
        // Multi-column official NAFES / ETEC tables: rowCells sorts ascending by x,
        // so RTL positioned rows read right-to-left ([...parts].reverse()).
        const positionedRtl = cells.every(item => Number.isFinite(item.width));
        const ordered = positionedRtl ? [...parts].reverse() : [...parts];
        const candidateOrders = positionedRtl ? [ordered] : [ordered, [...ordered].reverse()];
        const seenBenchmarks = new Set();
        for (const seq of candidateOrders) {
          let matchedInPass = false;
          for (let i = 0; i < seq.length - 1; i++) {
            const rawCaption = seq[i].replace(/:$/, '').trim();
            const left = keyText(rawCaption);
            const right = seq[i + 1].trim();
            const isFieldLabel = (labels.has(left) || incompatibleLabels.has(left)) && right && !labels.has(keyText(right)) && !benchmarkLabels.has(keyText(right));
            const isBenchLabel = source === 'official' && benchmarkLabels.has(left) && right && !labels.has(keyText(right)) && !benchmarkLabels.has(keyText(right));
            if (isFieldLabel) {
              pairs.push([rawCaption, right]);
              matchedInPass = true;
            }
            if (isBenchLabel) {
              const cleanBenchVal = percentCell(right) ?? right;
              const benchKey = `${left}|${cleanBenchVal}`;
              if (!seenBenchmarks.has(benchKey)) {
                seenBenchmarks.add(benchKey);
                benchmarks.push({ label: rawCaption, value: cleanBenchVal, page, line: index + 1 });
              }
              matchedInPass = true;
            }
            if (isFieldLabel || isBenchLabel) i++;
          }
          if (matchedInPass) break;
        }
        if (source === 'official') {
          const isSubdomain = cell => knownSubdomains.some(sub => keyText(cell).includes(keyText(sub)));
          const domainIndices = ordered.map((cell, idx) => isSubdomain(cell) ? idx : -1).filter(idx => idx >= 0);
          for (let dIdx = 0; dIdx < domainIndices.length; dIdx++) {
            const start = domainIndices[dIdx];
            const end = dIdx + 1 < domainIndices.length ? domainIndices[dIdx + 1] : ordered.length;
            const domainName = ordered[start].replace(/:$/, '').trim();
            const slice = ordered.slice(start + 1, end);
            const numericCells = slice.map(cell => ({ raw: cell, pct: percentCell(cell) })).filter(c => c.pct !== null);
            if (numericCells.length) {
              const primary = numericCells[0].pct;
              domains.push({
                skill: domainName,
                name: domainName,
                percent: primary,
                value: primary,
                comparisons: numericCells.slice(1, 4).map(c => c.raw),
                page,
                line: index + 1,
              });
              pushHit('skill', { page, line: index + 1, value: domainName, ...(height ? { y, height } : {}) });
              pushHit('baseCorrect', { page, line: index + 1, value: primary, ...(height ? { y, height } : {}) });
            }
          }
        }
      }
      for (const [caption, raw] of pairs) {
        const name = keyText(caption);
        if (raw && incompatibleLabels.has(name)) mixedMeasures = true;
        if (source === 'official' && benchmarkLabels.has(name) && raw) {
          const cleanBenchVal = percentCell(raw) ?? raw;
          if (!benchmarks.some(b => b.page === page && b.line === index + 1 && keyText(b.label) === name)) {
            benchmarks.push({ label: caption, value: cleanBenchVal, page, line: index + 1 });
          }
        }
        const field = labels.get(name);
        if (!field || !raw || raw.length > field.max) continue;
        const value = field.key === 'baseCorrect' && source === 'official' ? raw.replace(/^\s*[%٪]|[%٪]\s*$/g, '').trim() : raw;
        pushHit(field.key, { page, line: index + 1, value, ...(height ? { y, height } : {}) });
      }
    }
  }
  return { hasText, matches, mixedMeasures, domains, benchmarks };
}

export function validateCard(source, values, normalizedNumber, gradeSubjects) {
  if (common.some(([key]) => !values[key])) return { error: 'details' };
  const gradeName = keyText(values.grade.replace(/\s+/g, ' ').trim());
  const grade = grades[gradeName];
  const subject = subjects[keyText(values.subject.replace(/\s+/g, ' ').trim())];
  if (!Object.hasOwn(grades, gradeName) || !gradeSubjects[grade]?.includes(subject)) return { error: 'path' };
  const baseline = normalizedNumber(values.baseCorrect);
  if (source === 'official') {
    const cleanYear = String(values.year ?? '').trim().replace(/\s*(?:هـ|ه|م)\.?\s*$/u, '');
    if (!/^[0-9٠-٩۰-۹]{4}$/.test(cleanYear) || !/^\d{4}$/.test(String(normalizedNumber(cleanYear)))) return { error: 'year' };
    if (!Number.isFinite(baseline) || baseline < 0 || baseline > 100) return { error: 'baseline' };
  } else {
    const totalBefore = normalizedNumber(values.baseTotal);
    if (baseline === 0 && totalBefore === 0) return { error: 'noParticipation' };
    if (!validCounts(baseline, totalBefore)) return { error: 'baseline' };
    if (values.afterCorrect || values.afterTotal) {
      const correctAfter = normalizedNumber(values.afterCorrect);
      const totalAfter = normalizedNumber(values.afterTotal);
      if (correctAfter === 0 && totalAfter === 0) return { error: 'noParticipation' };
      if (!validCounts(correctAfter, totalAfter)) return { error: 'followup' };
    }
  }
  return { grade, subject };
}

function validCounts(correct, total) {
  return Number.isSafeInteger(correct) && Number.isSafeInteger(total) && total > 0 && correct <= total;
}
