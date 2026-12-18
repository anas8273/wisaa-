import { adjacentMeasurement, cardFields, readCardFields, validateCard } from '/result-card-model.js';
import { gradeSubjects, normalizedNumber } from '/school-plan-model.js';

const panel = document.querySelector('#card-review');
const source = panel.querySelector('#card-source');
const file = panel.querySelector('#card-file');
const status = panel.querySelector('#card-status');
const fieldList = panel.querySelector('#card-fields');
const confirmBox = panel.querySelector('#card-confirm');
const checked = panel.querySelector('#card-checked');
const apply = panel.querySelector('#card-apply');
const number = new Intl.NumberFormat('ar-SA');
const location = hit => 'ص ' + number.format(hit.page) + '، سطر ' + number.format(hit.line);
const numericKeys = ['year', 'baseCorrect', 'baseTotal', 'afterCorrect', 'afterTotal'];
const messages = {
  path: 'اكتب اسم الصف والمادة كما يظهران في قسم بيانات الخطة، وتأكد من توافقهما.',
  details: 'أكمل المدرسة والفترة والمهارة وتعريف المؤشر من الملف.',
  year: 'راجع سنة البطاقة. أدخل أربعة أرقام.',
  baseline: 'راجع القياس الأول. النسبة من صفر إلى مئة، أو أدخل الأعداد بمقام موجب وصحيح لا يتجاوزه.',
  followup: 'أكمل عددي القياس اللاحق بمقام موجب أو اتركهما معًا فارغين.',
  noParticipation: 'لم يشارك أحد في أحد القياسين. لا يمكن حساب نسبة عند غياب فرص الإجابة.',
  evidence: 'اكتب موضع كل قيمة رقمية أضفتها أو عدّلتها، مثل «ص ٢، جدول ١».',
  position: 'حدّد موضع القيمة التي تكررت في الملف.',
  pair: 'لم يظهر الصحيح والمقام متجاورين في صفحة واحدة. اختر موضعيهما في جدول واحد، أو أدخل الزوج يدويًا في الخطة.',
  cardPair: 'لم تظهر السنة والنسبة معًا في سطرين متتاليين من صفحة واحدة. راجعهما وأدخلهما يدويًا في الخطة.',
  size: 'الحد الأقصى للملف ٨ ميغابايت.',
  pages: 'الحد الأقصى ٢٠ صفحة. اختر جزءًا أصغر من التقرير.',
  timeout: 'استغرقت القراءة وقتًا طويلًا. جرّب ملفًا أصغر أو أدخل القيم يدويًا.',
};
let run = 0;
let cancelRead;
let reviewed;

function resetConfirmation() {
  checked.checked = false;
  apply.disabled = true;
}

function matchingNumbers(input, hits) {
  const value = normalizedNumber(input.value);
  return hits.filter(hit => normalizedNumber(hit.value) === value);
}

function renderFields(rows, sourceType) {
  return cardFields(sourceType).map(([key, title, max]) => {
    const hits = rows.get(key) ?? [];
    const comparable = hit => numericKeys.includes(key) && Number.isFinite(normalizedNumber(hit.value))
      ? normalizedNumber(hit.value) : hit.value;
    const distinct = new Set(hits.map(comparable));
    const label = document.createElement('label');
    label.textContent = title;
    const input = document.createElement('input');
    input.maxLength = max;
    if (numericKeys.includes(key)) input.inputMode = key === 'baseCorrect' && sourceType === 'official' ? 'decimal' : 'numeric';
    if (distinct.size === 1) input.value = hits[0].value;
    let original = input.value;
    const note = document.createElement('small');
    note.id = 'card-evidence-' + key;
    input.setAttribute('aria-describedby', note.id);
    const evidence = hits.slice(0, 4).map(hit => location(hit) + ' · ' + hit.value).join(' / ');
    const prefix = distinct.size > 1 ? 'قيم متعارضة في الملف — انقر لاختيار القيمة الصحيحة بعد مراجعة البطاقة: ' : '';
    const conflictChoices = document.createElement('div');
    conflictChoices.className = 'card-conflict-choices';
    conflictChoices.hidden = distinct.size < 2;
    const correction = document.createElement('label');
    correction.textContent = 'موضع القيمة بعد المراجعة';
    const referenceInput = document.createElement('input');
    referenceInput.maxLength = 17;
    referenceInput.placeholder = 'ص ٢، جدول ١';
    correction.append(referenceInput);
    referenceInput.addEventListener('input', resetConfirmation);
    const choose = document.createElement('label');
    choose.textContent = 'الموضع الذي تحققت منه';
    const position = document.createElement('select');
    choose.append(position);
    position.addEventListener('change', resetConfirmation);
    function showEvidence() {
      const matching = numericKeys.includes(key) ? matchingNumbers(input, hits) : hits.filter(h => h.value === input.value.trim());
      const edited = input.value.trim() !== original && input.value.trim() && matching.length === 0;
      correction.hidden = !numericKeys.includes(key) || !input.value.trim() || matching.length > 0;
      const positions = correction.hidden && numericKeys.includes(key) ? matching : [];
      choose.hidden = positions.length < 2;
      const prevPos = position.value;
      position.replaceChildren(new Option('اختر الصفحة والسطر', ''), ...positions.map(hit => new Option(location(hit), hits.indexOf(hit))));
      if (prevPos && [...position.options].some(o => o.value === prevPos)) position.value = prevPos;
      else if (positions.length === 1) position.value = String(hits.indexOf(positions[0]));
      note.textContent = [
        edited ? 'قيمة أدخلتها بعد المراجعة اليدوية.' : '',
        prefix + (evidence || 'لم يُعثر على سطر واضح لهذا الحقل.'),
        hits.length > 4 ? 'توجد مواضع أخرى في الملف.' : '',
      ].filter(Boolean).join(' ');
    }
    if (distinct.size > 1) {
      for (const hit of hits.slice(0, 6)) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'secondary card-conflict-chip';
        chip.textContent = `${hit.value} (${location(hit)})`;
        chip.addEventListener('click', () => {
          original = hit.value;
          input.value = hit.value;
          resetConfirmation();
          showEvidence();
          const idx = String(hits.indexOf(hit));
          if ([...position.options].some(o => o.value === idx)) position.value = idx;
          for (const b of conflictChoices.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === chip));
        });
        conflictChoices.append(chip);
      }
    }
    input.addEventListener('input', () => { resetConfirmation(); showEvidence(); });
    showEvidence();
    label.append(input, note);
    const group = document.createElement('div');
    group.append(label, conflictChoices, correction, choose);
    fieldList.append(group);
    return { key, input, hits, correction, referenceInput, position, choose };
  });
}

async function read() {
  const token = ++run;
  cancelRead?.();
  cancelRead = null;
  reviewed = null;
  fieldList.replaceChildren();
  confirmBox.hidden = true;
  resetConfirmation();
  const selected = file.files[0];
  const sourceType = source.value;
  status.textContent = '';
  if (!selected) return;
  if (!sourceType) {
    status.textContent = 'اختر نوع البيانات قبل مراجعة الملف.';
    return;
  }
  status.textContent = 'تجري قراءة النص داخل المتصفح…';
  let loading;
  let deadline;
  try {
    if (selected.size > 8 * 1024 * 1024) throw Error('size');
    const extraction = async () => {
      const pdf = await import('/vendor/nafes-pdf/pdf.js');
      const data = new Uint8Array(await selected.arrayBuffer());
      if (token !== run) return [];
      pdf.GlobalWorkerOptions.workerSrc = '/vendor/nafes-pdf/pdf.worker.js';
      loading = pdf.getDocument({ data, isEvalSupported: false, useWasm: false, useWorkerFetch: false, enableXfa: false, verbosity: 0 });
      cancelRead = () => { void loading.destroy().catch(() => {}); };
      const doc = await loading.promise;
      if (doc.numPages > 20) throw Error('pages');
      const pages = [];
      for (let page = 1; page <= doc.numPages && token === run; page++) {
        const sheet = await doc.getPage(page);
        const { items } = await sheet.getTextContent();
        pages.push({ page, items });
      }
      return pages;
    };
    const timeout = new Promise((_, reject) => { deadline = setTimeout(() => reject(Error('timeout')), 15000); });
    const pages = await Promise.race([extraction(), timeout]);
    if (token !== run) return;
    const { hasText, matches, mixedMeasures, domains = [], benchmarks = [] } = readCardFields(sourceType, pages);
    if (!hasText || !matches.size) {
      status.textContent = hasText
        ? 'لم تظهر حقول واضحة توافق هذا النوع من التقارير. راجع الملف وأدخل القيم مباشرة في الخطة.'
        : 'لم يظهر نص قابل للقراءة. للبطاقات المصوّرة، راجع الصورة وأدخل القيم يدويًا.';
      return;
    }
    if (mixedMeasures) {
      status.textContent = 'يحتوي الملف على أكثر من نوع قياس. استخدم صفحات تخص النوع المختار أو أدخل قيمه يدويًا.';
      return;
    }
    reviewed = { sourceType, fields: renderFields(matches, sourceType), domains, benchmarks };
    renderCardInsights(reviewed);
    status.textContent = 'راجع القيم المستخرجة مقابل البطاقة الأصلية وتأكد من مطابقتها قبل الاعتماد. رقم السطر يُحسب من أعلى الصفحة.';
    confirmBox.hidden = false;
  } catch (error) {
    if (token === run) {
      status.textContent = Object.hasOwn(messages, error.message) ? messages[error.message]
        : 'تعذّرت قراءة الملف. تأكد أنه PDF قابل للفتح دون كلمة مرور، أو أدخل القيم يدويًا.';
    }
  } finally {
    clearTimeout(deadline);
    if (token === run) {
      // Invalidate any import/arrayBuffer still pending after a time limit.
      run++;
      cancelRead?.();
      cancelRead = null;
    }
  }
}

function renderCardInsights({ sourceType, fields, domains, benchmarks }) {
  panel.querySelector('#card-insights')?.remove();
  if (sourceType !== 'official' || (!domains.length && !benchmarks.length)) return;
  const box = document.createElement('div');
  box.id = 'card-insights';
  box.className = 'full';
  const note = document.createElement('p');
  note.className = 'hint';
  note.textContent = 'مؤشرات مجمّعة مستخرجة من بطاقة المدرسة (لا تُشتق منها نتائج فردية لأي طالب):';
  box.append(note);
  if (benchmarks.length) {
    const benchList = document.createElement('p');
    benchList.textContent = benchmarks.slice(0, 6).map(b => `${b.label}: ${b.value} (${location(b)})`).join(' · ');
    box.append(benchList);
  }
  if (domains.length) {
    const pickerWrap = document.createElement('div');
    pickerWrap.className = 'actions';
    const skillField = fields.find(f => f.key === 'skill');
    const scoreField = fields.find(f => f.key === 'baseCorrect');
    const labelField = fields.find(f => f.key === 'label');
    for (const d of domains) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'secondary';
      const cmp = d.comparisons.length ? ' (مقارنات الصف نفسه: ' + d.comparisons.join(' / ') + ')' : '';
      btn.textContent = `اختيار مجال «${d.skill}»: ${d.percent}٪ · ${location(d)}${cmp}`;
      btn.addEventListener('click', () => {
        if (skillField) { skillField.input.value = d.skill; skillField.input.dispatchEvent(new Event('input')); }
        if (scoreField) { scoreField.input.value = d.percent; scoreField.input.dispatchEvent(new Event('input')); }
        if (labelField && !labelField.input.value.trim()) {
          labelField.input.value = 'أداء المدرسة في المجال الفرعي ببطاقة نافس';
          labelField.input.dispatchEvent(new Event('input'));
        }
        status.textContent = `تم اختيار المجال الفرعي «${d.skill}» (${d.percent}٪ — ${location(d)}). راجع القيمة وأقرّ المطابقة لنقلها.`;
      });
      pickerWrap.append(btn);
    }
    box.append(pickerWrap);
  }
  fieldList.before(box);
}

function chosenHit({ input, hits, position, correction }) {
  if (!correction.hidden) return undefined;
  const matches = matchingNumbers(input, hits);
  return matches.length > 1 ? hits[Number(position.value)] : matches[0];
}

function paired(fields, correct, total, samePageAllowed = false) {
  const left = fields.find(field => field.key === correct);
  const right = fields.find(field => field.key === total);
  const correctHit = chosenHit(left), totalHit = chosenHit(right);
  if (correctHit && totalHit) {
    if (samePageAllowed && correctHit.page === totalHit.page) return true;
    return adjacentMeasurement(correctHit, totalHit);
  }
  // Require the reviewer to confirm both locations manually when a pair
  // cannot be traced to positions in one page.
  return !correctHit && !totalHit && left.referenceInput.value.trim() === right.referenceInput.value.trim();
}

function reference(keys, fields) {
  const rows = fields.filter(field => keys.includes(field.key));
  const evidence = rows.map(field => {
    const { key, referenceInput, correction } = field;
    const match = chosenHit(field);
    const entry = { year: 'السنة', baseTotal: 'المقام', afterTotal: 'المقام' }[key] ?? 'القيمة';
    return entry + ' ' + (correction.hidden && match ? location(match) : 'بمراجعة يدوية ' + referenceInput.value.trim());
  });
  return ['تقرير PDF', ...evidence].join(' · ');
}

export function connectResultCard(onApply) {
  file.addEventListener('change', read);
  source.addEventListener('change', read);
  checked.addEventListener('change', () => { apply.disabled = !checked.checked; });
  apply.addEventListener('click', () => {
    if (!reviewed || !checked.checked) return;
    const values = Object.fromEntries(reviewed.fields.map(({ key, input }) => [key, input.value.trim()]));
    const { grade, subject, error } = validateCard(reviewed.sourceType, values, normalizedNumber, gradeSubjects);
    const missingReference = reviewed.fields.find(field => !field.correction.hidden && !field.referenceInput.value.trim());
    const missingPosition = reviewed.fields.find(field => !field.choose.hidden && !field.position.value);
    const official = reviewed.sourceType === 'official';
    const requiresPair = !error && !missingPosition && !missingReference && (official
      ? !paired(reviewed.fields, 'year', 'baseCorrect', true)
      : !paired(reviewed.fields, 'baseCorrect', 'baseTotal') ||
        (values.afterTotal && !paired(reviewed.fields, 'afterCorrect', 'afterTotal')));
    if (error || missingReference || missingPosition || requiresPair) {
      if (requiresPair) {
        for (const k of (official ? ['year', 'baseCorrect'] : ['baseCorrect', 'baseTotal'])) {
          const fld = reviewed.fields.find(f => f.key === k);
          if (fld) fld.correction.hidden = false;
        }
      }
      status.textContent = messages[error || (missingReference ? 'evidence' : missingPosition ? 'position' : official ? 'cardPair' : 'pair')];
      resetConfirmation();
      if (missingReference) missingReference.referenceInput.focus();
      else if (missingPosition) missingPosition.position.focus();
      else status.scrollIntoView({block: 'nearest'});
      return;
    }
    onApply({
      ...values, grade, subject, source: reviewed.sourceType,
      baselineRef: reference(['baseCorrect', 'baseTotal', 'year'], reviewed.fields),
      followupRef: values.afterTotal ? reference(['afterCorrect', 'afterTotal'], reviewed.fields) : '',
    });
    status.textContent = 'نُقلت القيم بعد المراجعة. أكمل تفاصيل التدخل في الخطة.';
    resetConfirmation();
  });
}
