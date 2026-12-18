import { buildSchoolPlan, exportPlanCsv, extractCardYear, gradeSubjects, normalizedNumber, schoolSessions } from '/school-plan-model.js';
import { connectResultCard } from '/result-card.js';
import { connectIntervention } from '/school-intervention-client.js';

const subjects = { reading: 'القراءة', math: 'الرياضيات', science: 'العلوم' };
const grades = { g3: 'الثالث الابتدائي', g6: 'السادس الابتدائي', g9: 'الثالث المتوسط' };
const sources = { classroom: 'قياس الصف الداخلي', simulation: 'اختبار محاكي', official: 'بطاقة أداء المدرسة الرسمية' };
const form = document.querySelector('#plan-form');
const fields = form.elements;
const mode = document.querySelector('#scope');
const audience = document.querySelector('#audience');
const panel = document.querySelector('#plan-result');
const output = document.querySelector('#document-body');
const message = document.querySelector('#message');
if (message) message.setAttribute('aria-live', 'polite');
const sendPriority = document.querySelector('#priority-to-classroom');
const format = new Intl.NumberFormat('ar-SA', { maximumFractionDigits: 2 });
const plainInt = new Intl.NumberFormat('ar-SA', { useGrouping: false, maximumFractionDigits: 0 });
const percent = value => format.format(value) + '٪';
let preview;
let linkedMeasurement = null;
let importedRefs;
let sourceReviewed = false;
const draftKey = 'nafs-school-plan-draft-v1';
const cardLedgerKey = 'nafs-official-card-ledger-v1';
const priorityStorageKey = 'nafes-school-card-priority';

function cardIdentityKey(school, grade, subject, skill) {
  return [school, grade, subject, skill].map(v => String(v ?? '').trim().toLowerCase()).join('|');
}

function recordCardLedger(entry) {
  if (entry.source !== 'official') return;
  try {
    const ledger = JSON.parse(localStorage.getItem(cardLedgerKey) || '{}');
    const id = cardIdentityKey(entry.school, entry.grade, entry.subject, entry.skill);
    ledger[id] = {
      year: String(entry.year ?? '').trim(),
      baseCorrect: String(entry.baseCorrect ?? '').trim(),
      baselineRef: String(entry.baselineRef ?? '').trim(),
      updatedAt: Date.now(),
    };
    localStorage.setItem(cardLedgerKey, JSON.stringify(ledger));
  } catch {}
}

function normCardYear(v) {
  const y = extractCardYear(v);
  return Number.isFinite(y) ? String(y) : String(normalizedNumber(v));
}

function staleCardWarning(data) {
  if (data?.source !== 'official') return '';
  try {
    const ledger = JSON.parse(localStorage.getItem(cardLedgerKey) || '{}');
    const latest = ledger[cardIdentityKey(data.school, data.grade, data.subject, data.skill)];
    if (!latest) return '';
    if (normCardYear(latest.year) !== normCardYear(data.year) || normalizedNumber(latest.baseCorrect) !== normalizedNumber(data.baseCorrect)) {
      return `تنبيه: توجد قراءة أحدث لبطاقة نافس في هذه المهارة (سنة ${latest.year} · ${latest.baseCorrect}٪). راجع القيم قبل اعتماد الخطة القديمة.`;
    }
  } catch {}
  return '';
}

if (location.hash === '#card-review' || new URLSearchParams(location.search).get('mode') === 'card') {
  const cardDetails = document.querySelector('#card-review');
  if (cardDetails) {
    if (!cardDetails.dataset.entryOpened) cardDetails.open = true;
    const cardSource = document.querySelector('#card-source');
    if (cardSource && !cardSource.value) cardSource.value = 'official';
  }
}

function changeGrade() {
  const previous = fields.subject.value;
  fields.subject.replaceChildren(...gradeSubjects[fields.grade.value].map(code => new Option(subjects[code], code)));
  if (gradeSubjects[fields.grade.value].includes(previous)) fields.subject.value = previous;
}

function changeSource() {
  const official = fields.source.value === 'official';
  document.querySelector('#year-field').hidden = !official;
  fields.year.disabled = !official;
  fields.year.required = official;
  document.querySelector('#denominator-field').hidden = official;
  fields.baseTotal.disabled = official;
  fields.baseTotal.required = !official;
  document.querySelector('#baseline-label').textContent = official ? 'النسبة المنشورة في البطاقة ٪' : 'إجابات صحيحة في القياس الأول';
  document.querySelector('#followup-fields').hidden = official;
  sendPriority.hidden = !official;
  for (const name of ['afterCorrect', 'afterTotal', 'followupRef', 'sameCohort', 'parallelMeasure']) fields[name].disabled = official;
  document.querySelector('#source-hint').textContent = official
    ? 'انقل المؤشر كما ورد في البطاقة. لقياس أثر التدخل استخدم قياسين داخليين في خطة منفصلة.'
    : 'أدخل أعداد الإجابات الصحيحة والفرص الفعلية. سجّل عدم المشاركة في سجل مستقل؛ الصفر يعني مشاركة دون إجابات صحيحة.';
}

sendPriority.addEventListener('click', async () => {
  const { grade, subject, school, skill, year, baselineRef, baseCorrect } = fields;
  const value = normalizedNumber(baseCorrect.value);
  const parsedYear = extractCardYear(year.value);
  if (![skill.value, year.value, baselineRef.value].every(text => text.trim()) ||
      !Number.isFinite(parsedYear) || !Number.isFinite(value) || value > 100) {
    message.textContent = 'راجع مهارة البطاقة وسنتها ونسبتها وموضعها قبل نقل الأولوية.';
    return;
  }
  let teacherId = null;
  try {
    const meRes = await fetch('/api/classroom/me', { credentials: 'same-origin', cache: 'no-store' });
    if (meRes.ok) teacherId = (await meRes.json())?.teacher?.id || null;
  } catch {}
  const payload = JSON.stringify({
    grade: grade.value, subject: subject.value, school: school.value.trim(),
    skill: skill.value.trim(), percent: value, year: parsedYear,
    reference: ('بطاقة المدرسة ' + plainInt.format(parsedYear) + ' · ' + baselineRef.value.trim()).slice(0, 140),
    teacherId,
    savedAt: Date.now(),
  });
  try {
    sessionStorage.setItem(priorityStorageKey, payload);
    localStorage.setItem(priorityStorageKey, payload);
  } catch {
    message.textContent = 'تعذّر حفظ مرجع البطاقة في هذه الجلسة. يمكنك إدخاله في خطة التكليف.';
    return;
  }
  location.assign('/classroom#new');
});

function clearMeasurement() {
  linkedMeasurement = null;
  importedRefs = null;
  sourceReviewed = false;
  for (const key of ['baseCorrect', 'baseTotal', 'baselineRef', 'target', 'afterCorrect', 'afterTotal', 'followupRef']) fields[key].value = '';
  fields.sameCohort.checked = false;
  fields.parallelMeasure.checked = false;
}

function invalidate() {
  if (preview) message.textContent = 'تغيّرت المدخلات. اعرض الخطة مجددًا قبل التصدير.';
  preview = null;
  panel.hidden = true;
  output.replaceChildren();
}

fields.grade.addEventListener('change', () => { changeGrade(); clearMeasurement(); });
fields.subject.addEventListener('change', clearMeasurement);
fields.source.addEventListener('change', () => { changeSource(); clearMeasurement(); });
fields.skill.addEventListener('change', clearMeasurement);
form.addEventListener('input', invalidate);
form.addEventListener('change', invalidate);
form.addEventListener('input', ({ target }) => {
  if (!importedRefs) return;
  const both = ['period', 'label'].includes(target.name) || target.name === 'school' && sourceReviewed;
  const relevant = both ? ['baselineRef', 'followupRef']
    : [{ year: 'baselineRef', baseCorrect: 'baselineRef', baseTotal: 'baselineRef', afterCorrect: 'followupRef', afterTotal: 'followupRef' }[target.name]];
  for (const reference of relevant) {
    if (!reference || !importedRefs[reference]) continue;
    if (fields[reference].value) {
      fields[reference].value = '';
      message.textContent = 'تغيّرت قيمة أو سياق القياس. حدّث مرجعها قبل عرض الخطة.';
    }
  }
});
changeGrade();
changeSource();
connectResultCard(data => {
  if (linkedMeasurement) {
    if (data.source === 'official') {
      const parsedYear = extractCardYear(data.year);
      fields.priorityRef.value = ('بطاقة المدرسة ' + (Number.isFinite(parsedYear) ? plainInt.format(parsedYear) : data.year) + ' · ' + data.skill + ' (' + data.baseCorrect + '٪) · ' + data.baselineRef).slice(0, 140);
      if (!fields.school.value.trim() && data.school) fields.school.value = data.school;
      recordCardLedger(data);
      fields.priorityRef.dispatchEvent(new Event('input', { bubbles: true }));
      message.textContent = 'رُبط مرجع بطاقة نافس الرسمية بالخطة الحالية مع إبقاء أعداد طلاب التكليف مستقلة.';
    } else {
      message.textContent = 'الخطة الحالية مرتبطة بتكليف صفي. افتح «خطة بإدخال يدوي» لاستيراد أعداد تقرير آخر.';
    }
    return;
  }
  invalidate();
  clearMeasurement();
  fields.year.value = '';
  fields.grade.value = data.grade;
  fields.source.value = data.source;
  changeGrade();
  changeSource();
  for (const [key, value] of Object.entries(data)) if (fields[key]) fields[key].value = value;
  importedRefs = { baselineRef: data.baselineRef, followupRef: data.followupRef };
  sourceReviewed = true;
  recordCardLedger(data);
  message.textContent = 'نُقلت القيم ومرجعها. أكمل بيانات التدخل قبل عرض الخطة.';
  fields.baseCorrect.focus();
});
try {
  const key = 'nafs-weekly-plan-handoff-v1';
  const transfer = JSON.parse(sessionStorage.getItem(key));
  sessionStorage.removeItem(key);
  if (transfer && Object.hasOwn(gradeSubjects, transfer.grade) && gradeSubjects[transfer.grade].includes(transfer.subject)) {
    fields.grade.value = transfer.grade;
    changeGrade();
    fields.subject.value = transfer.subject;
    fields.period.value = transfer.from + ' — ' + transfer.to;
    fields.skill.value = transfer.name;
    fields.label.value = transfer.kind === 'practice' ? 'نسبة الإجابات الصحيحة في تدريبات الصف' : 'نسبة الإجابات الصحيحة في اختبارات الصف';
    fields.baselineRef.value = 'تقرير الفترة · جدول المهارات · ' + (transfer.kind === 'practice' ? 'التدريبات' : 'الاختبارات');
    fields.baseCorrect.value = transfer.correct;
    fields.baseTotal.value = transfer.opportunities;
    importedRefs = { baselineRef: fields.baselineRef.value };
    message.textContent = 'نُقل مجموع المهارة من التقرير. راجع الفترة والمقام، وحدّد المجموعة قبل تفسير أثر التدخل.';
  }
} catch {
  message.textContent = 'تعذّر نقل نتيجة التقرير. أدخلها من جدول المهارات.';
}
connectIntervention(form, (values, measurement) => {
  invalidate();
  fields.grade.value = values.grade;
  fields.source.value = 'classroom';
  changeGrade();
  fields.subject.value = values.subject;
  for (const [key, value] of Object.entries(values)) if (fields[key]) fields[key].value = value;
  fields.label.value = 'نسبة الإجابات الصحيحة في مهارة التكليف';
  sourceReviewed = false;
  importedRefs = null;
  linkedMeasurement = measurement;
}, () => {
  linkedMeasurement = null;
  for (const name of ['skill', 'period', 'baseCorrect', 'baseTotal', 'baselineRef', 'afterCorrect', 'afterTotal', 'followupRef']) {
    fields[name].value = '';
  }
  invalidate();
});

function rateText(rate) {
  return percent(rate.percent) + (rate.denominator === null ? '' : ' · ' + format.format(rate.count) + ' من ' + format.format(rate.denominator));
}

function sourceText(plan) {
  return [sources[plan.source], plan.year ? plainInt.format(plan.year) : null, sourceReviewed ? 'حسب تصنيف المراجع' : null].filter(Boolean).join(' · ');
}

function groups({ data, plan }) {
  const meta = [
    ['المدرسة أو المجموعة', data.school], [plan.linked ? 'فترة القياس' : 'الفترة', data.period],
    ['المسار', grades[data.grade] + ' · ' + subjects[data.subject]], ['المهارة', data.skill],
  ];
  const student = audience.value === 'student';
  const meetings = schoolSessions(data, plan);
  const result = [{ title: 'بيانات الخطة', rows: meta }];
  const isEnrichment = plan.baseline.percent >= plan.target;
  if (mode.value !== 'second') result.push({ title: isEnrichment ? 'الأسبوع الأول · التثبيت والتعميق الموجّه' : 'الأسبوع الأول · التشخيص والتدريب الموجّه', rows: student ? meetings.first : [
    ['نوع القياس', sourceText(plan)],
    ...(data.priorityRef ? [['أولوية المهارة', data.priorityRef]] : []),
    ['المؤشر', data.label], ['المصدر والموضع', data.baselineRef], ['خط الأساس', rateText(plan.baseline)],
    ['الفئة', isEnrichment ? 'المجموعة المتقنة المرشّحة للتعمق والإثراء' : 'المجموعة التي شملها القياس الأول'], ['المسؤول', data.owner],
    ...meetings.first,
    ['الشاهد المطلوب', isEnrichment ? 'توثيق حلول الطلاب للمهام الاستدلالية المركّبة ومقارنة استراتيجيات الحل.' : 'احتفظ بنتيجة التشخيص المجمّعة وحدد الأخطاء المتكررة قبل اختيار مجموعة الدعم.'],
  ] });
  if (mode.value !== 'first') {
    let decision = 'سجّل نتيجة القياس اللاحق بعد التنفيذ.';
    if (plan.source === 'official') decision = isEnrichment
      ? 'المجال محقق للمستهدف في البطاقة؛ نفّذ أنشطة الإثراء ووثّق المتابعة الصفية في خطة داخلية مستقلة.'
      : 'استخدم البطاقة لتحديد الأولوية. وثّق أثر التدخل في خطة مستقلة بقياسين داخليين.';
    else if (plan.linked && plan.reached === null) decision = 'راجع استقلال أسئلة إعادة القياس قبل الاعتماد على الفرق.';
    else if (plan.followup && plan.reached === null) decision = 'لم تثبت قابلية المقارنة. راجع المشاركين وتكافؤ الأسئلة والمقام قبل تفسير الأثر.';
    else if (plan.difference < 0) decision = 'انخفضت النتيجة عن خط الأساس. راجع الأخطاء والتدخل قبل القياس التالي.';
    else if (plan.reached === true) decision = 'بلغت المجموعة الهدف. اختبر ثبات المهارة في تطبيق مختلف.';
    else if (plan.reached === false) decision = 'لم تبلغ المجموعة الهدف. راجع الأخطاء وعدّل التدخل قبل قياس جديد.';
    const initialContext = mode.value === 'second' ? [
      ['نوع القياس', sourceText(plan)],
      ...(data.priorityRef ? [['أولوية المهارة', data.priorityRef]] : []),
      ['المؤشر', data.label], ['مرجع خط الأساس', data.baselineRef], ['خط الأساس', rateText(plan.baseline)],
    ] : [];
    result.push({ title: isEnrichment ? 'الأسبوع الثاني · الإثراء وقياس الانتقال' : 'الأسبوع الثاني · التدخل وقياس الأثر', rows: [
      ...meetings.second, ['مدة النشاط المقترحة', format.format(Number(data.minutes)) + ' دقيقة'],
      ...(student ? [] : [
        ...initialContext,
        ['الفئة', isEnrichment ? 'مجموعة القياس المرشّحة للتوسّع وتثبيت المهارة' : 'مجموعة القياس التي تحتاج إلى دعم في المهارة'],
        ['المسؤول', data.owner], ['الهدف', percent(plan.target)],
        ['طريقة القياس', plan.source === 'official' ? 'استخدم اختبارًا داخليًا قبل التدخل وبعده وسجّله في خطة مستقلة.' : 'أسئلة جديدة متقاربة الصعوبة لنفس مجموعة القياس.'],
        ['الشاهد المطلوب', 'ورقة النشاط ونتائج القياس الثاني مع المقام.'],
        ...(plan.followup ? [['النتيجة اللاحقة', rateText(plan.followup)], ['المصدر والموضع', data.followupRef]] : []),
        ...(plan.linked ? [['المشاركون', format.format(plan.linked.matchedCount) + ' سلّموا القياسين · ' + format.format(plan.linked.pendingCount) + ' بانتظار إعادة القياس'],
          ['حدود المقارنة', 'الفرق وصفي. تكافؤ صعوبة الأسئلة وأثر التدريس يحتاجان إلى تحقق مستقل.']] : []),
        ...(plan.difference === null ? [] : [
          ['أساس المقارنة', plan.linked ? 'مطابقة سجل من سلّم القياسين على المهارة نفسها. قد يختلف عدد الأسئلة في كل قياس.'
            : 'أكّد المعلم اكتمال المشاركة لنفس الطلاب وتكافؤ القياسين، وتطابق المقام.'],
          ['التغير', format.format(plan.difference) + ' نقطة مئوية'],
          ['بلوغ الهدف', plan.reached ? 'نعم' : 'لا'],
        ]),
        ['القرار', decision],
      ]),
    ] });
  }
  return result;
}

const BIDI_TOKEN_RE = /(\b(?:[RMS][369]-\d{2}|\d+(?:-\d+){2,})\b)/g;
function appendBidiText(parent, value) {
  const str = String(value ?? '');
  let last = 0;
  for (const m of str.matchAll(BIDI_TOKEN_RE)) {
    if (m.index > last) parent.append(document.createTextNode(str.slice(last, m.index)));
    const bdi = document.createElement('bdi');
    bdi.dir = 'ltr';
    bdi.textContent = m[0];
    parent.append(bdi);
    last = m.index + m[0].length;
  }
  if (last < str.length) parent.append(document.createTextNode(str.slice(last)));
  return parent;
}

function element(tag, label) {
  const node = document.createElement(tag);
  node.textContent = label;
  return node;
}

function render() {
  if (!preview) return;
  const isEnrichment = preview.plan.baseline.percent >= preview.plan.target;
  const heading = document.querySelector('#result-title');
  if (heading) heading.textContent = isEnrichment ? 'خطة تنفيذ ومتابعة · مسار إثرائي' : 'خطة تنفيذ ومتابعة · مسار علاجي';
  output.replaceChildren(...groups(preview).map(({ title, rows }) => {
    const section = element('section', '');
    section.className = 'section';
    const list = element('dl', '');
    for (const [key, value] of rows) list.append(element('dt', key), appendBidiText(element('dd', ''), value));
    section.append(element('h3', title), list);
    return section;
  }));
}

form.addEventListener('submit', event => {
  event.preventDefault();
  const params = { ...Object.fromEntries(new FormData(form)), grade: fields.grade.value, subject: fields.subject.value, source: fields.source.value };
  const data = {
    ...params, baseline: { correct: params.baseCorrect, total: params.baseTotal },
    followup: { correct: params.afterCorrect, total: params.afterTotal },
    sameCohort: fields.sameCohort.checked, parallelMeasure: fields.parallelMeasure.checked,
  };
  const plan = buildSchoolPlan(data, linkedMeasurement);
  if (plan.error) {
    invalidate();
    const errors = {
      path: 'اختر صفًا ومادة متاحين.', source: 'اختر مصدر القياس.',
      details: 'أكمل بيانات الخطة ومرجع قيمة القياس.',
      year: 'اكتب سنة البطاقة بأربعة أرقام.',
      target: 'أدخل هدفًا بين صفر ومئة.',
      baseline: 'تحقق من النسبة أو الأعداد. يجب أن يكون المقام أكبر من صفر وألا يتجاوز الصحيح إجمالي الفرص.',
      followup: 'أدخل القياس اللاحق كاملًا مع مرجع القيمة ومقام أكبر من صفر.',
      officialFollowup: 'استخدم قياسين داخليين لحساب أثر التدخل.',
    };
    message.textContent = errors[plan.error];
    message.tabIndex = -1;
    message.focus({ preventScroll: false });
    return;
  }
  recordCardLedger(data);
  preview = { data, plan };
  render();
  panel.hidden = false;
  message.textContent = 'الخطة جاهزة للمعاينة.';
  document.querySelector('#result-title').focus();
});

document.querySelector('#example').addEventListener('click', () => {
  invalidate();
  linkedMeasurement = null;
  importedRefs = null;
  sourceReviewed = false;
  fields.grade.value = 'g9';
  fields.source.value = 'classroom';
  changeGrade();
  changeSource();
  const sample = {
    subject: 'science', school: 'مدرسة المثال التجريبية', period: 'الأسبوعان الأول والثاني من الخطة',
    skill: 'تفسير الانتشار وفق فرق التركيز', owner: 'معلم العلوم', label: 'نسبة الإجابات الصحيحة في المهارة',
    baselineRef: 'تشخيص الصف التجريبي · جدول مهارة الانتشار', baseCorrect: '١٢', baseTotal: '٢٠',
    target: '٨٠', minutes: '15', activity: 'ورقة من ثلاثة مواقف تصف انتقال الجسيمات. يحدد الطالب اتجاه الحركة المحصلة ويبرر كل إجابة.',
    afterCorrect: '١٦', afterTotal: '٢٠', followupRef: 'متابعة الصف التجريبي · جدول مهارة الانتشار',
  };
  for (const [key, value] of Object.entries(sample)) fields[key].value = value;
  fields.sameCohort.checked = fields.parallelMeasure.checked = true;
  form.requestSubmit();
});

mode.addEventListener('change', render);
audience.addEventListener('change', render);
const draftFields = [...fields].filter(control => control.name);
document.querySelector('#save').addEventListener('click', () => {
  try {
    const data = Object.fromEntries(draftFields.map(control => [control.name, control.type === 'checkbox' ? control.checked : control.value]));
    localStorage.setItem(draftKey, JSON.stringify({ ...data, importedRefs, sourceReviewed }));
    message.textContent = 'حُفظت المسودة في هذا المتصفح.';
  } catch {
    message.textContent = 'تعذّر حفظ المسودة في هذا المتصفح. أبقِ الصفحة مفتوحة أو صدّر الخطة.';
  }
});
document.querySelector('#restore').addEventListener('click', () => {
  try {
    const data = JSON.parse(localStorage.getItem(draftKey));
    if (!data || !Object.hasOwn(gradeSubjects, data.grade) || !Object.hasOwn(sources, data.source)) {
      message.textContent = 'لا توجد مسودة صالحة في هذا المتصفح.';
      return;
    }
    invalidate();
    linkedMeasurement = null;
    fields.grade.value = data.grade;
    fields.source.value = data.source;
    changeGrade();
    changeSource();
    for (const control of draftFields) {
      if (control.type === 'checkbox') control.checked = data[control.name] === true;
      else if (typeof data[control.name] === 'string' && control.name !== 'subject') control.value = data[control.name];
    }
    if (gradeSubjects[data.grade].includes(data.subject)) fields.subject.value = data.subject;
    importedRefs = data.importedRefs ?? null;
    sourceReviewed = data.sourceReviewed === true;
    const staleWarning = staleCardWarning(data);
    message.textContent = staleWarning || 'استعدت المسودة. راجعها ثم اعرض الخطة.';
  } catch {
    message.textContent = 'تعذّرت استعادة المسودة.';
  }
});
document.querySelector('#forget').addEventListener('click', () => {
  try {
    localStorage.removeItem(draftKey);
    message.textContent = 'حُذفت المسودة من هذا المتصفح. المدخلات الحالية ما زالت معروضة.';
  } catch {
    message.textContent = 'تعذّر حذف المسودة.';
  }
});
document.querySelector('#print').addEventListener('click', () => { if (preview) window.print(); });
document.querySelector('#download-plan-doc')?.addEventListener('click', () => {
  if (!preview) return;
  const docEl = document.querySelector('#document');
  if (!docEl) return;
  const titleText = document.querySelector('#result-title')?.textContent || 'خطة تنفيذ ومتابعة نافس';
  const htmlDoc = '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>'
    + titleText.replace(/[<>&]/g, '') + '</title><style>'
    + 'body{font:15px/1.85 Tahoma,"Noto Sans Arabic",sans-serif;color:#132b35;max-width:210mm;margin:0 auto;padding:16mm;background:#fff}'
    + 'h1,h2,h3{color:#0f4c56;margin:.6em 0 .35em}table{width:100%;border-collapse:collapse;margin:12px 0}'
    + 'th,td{border:1px solid #cbdce2;padding:8px 10px;text-align:right;vertical-align:top}th{background:#eef6f8}'
    + 'dl{display:grid;grid-template-columns:minmax(7rem,1fr) 3fr;gap:8px 16px}dt{font-weight:700;color:#156674}dd{margin:0 0 6px}bdi[dir="ltr"]{unicode-bidi:isolate}'
    + '@page{size:A4;margin:14mm}</style></head><body>' + docEl.innerHTML + '</body></html>';
  const url = URL.createObjectURL(new Blob([htmlDoc], { type: 'text/html;charset=utf-8' }));
  const link = element('a', '');
  link.href = url;
  link.download = 'خطة-نافس-' + mode.value + '-' + audience.value + '.html';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
});
document.querySelector('#csv').addEventListener('click', () => {
  if (!preview) return;
  const rows = [['القسم', 'الحقل', 'القيمة']];
  for (const { title, rows: fields } of groups(preview)) for (const row of fields) rows.push([title, ...row]);
  if (audience.value === 'teacher') {
    const { plan } = preview;
    const rates = [['خط الأساس', plan.baseline]];
    if (plan.followup && mode.value !== 'first') rates.push(['القياس اللاحق', plan.followup]);
    for (const [title, rate] of rates) {
      rows.push([title, 'النسبة المئوية', typeof rate.percent === 'number' ? Math.round(rate.percent * 10) / 10 : rate.percent]);
      if (rate.denominator !== null) rows.push([title, 'الصحيح', rate.count], [title, 'المقام', rate.denominator]);
    }
  }
  const url = URL.createObjectURL(new Blob([exportPlanCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const link = element('a', '');
  link.href = url;
  link.download = 'خطة-نافس-' + mode.value + '-' + audience.value + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
});
document.querySelector('#txt')?.addEventListener('click', () => {
  if (!preview) return;
  const heading = document.querySelector('#result-title')?.textContent || 'خطة تنفيذ ومتابعة';
  const lines = [heading, '========================================'];
  for (const { title, rows: fields } of groups(preview)) {
    lines.push('', '■ ' + title);
    for (const [k, v] of fields) lines.push(`  - ${k}: ${v}`);
  }
  const url = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n') + '\r\n'], { type: 'text/plain;charset=utf-8' }));
  const link = element('a', '');
  link.href = url;
  link.download = 'خطة-نافس-' + mode.value + '-' + audience.value + '.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
});
document.querySelector('#export-portfolio')?.addEventListener('click', () => {
  if (!preview) return;
  const isEnrichment = preview.plan.baseline.percent >= preview.plan.target;
  const targetSection = isEnrichment ? 'enrichment' : 'remediation';
  const smallCohort = (preview.plan.baseline.denominator !== null && preview.plan.baseline.denominator < 5)
    || (preview.plan.followup?.denominator !== null && preview.plan.followup?.denominator !== undefined && preview.plan.followup.denominator < 5);
  const baselineLabel = smallCohort ? 'عينة صفية أقل من ٥ طلاب (محجوبة حفاظًا على الخصوصية)' : rateText(preview.plan.baseline);
  const lines = [
    (isEnrichment ? 'خطة إثرائية لأسبوعين' : 'خطة علاجية لأسبوعين') + ' — ' + preview.data.skill,
    'الصف والمادة: ' + grades[preview.data.grade] + ' · ' + subjects[preview.data.subject] + ' · الفترة: ' + preview.data.period,
    'خط الأساس: ' + baselineLabel + ' · الهدف: ' + percent(preview.plan.target) + ' · المسؤول: ' + preview.data.owner,
    'النشاط المعتمد: ' + preview.data.activity,
  ];
  if (preview.plan.followup && !smallCohort) {
    lines.push('القياس اللاحق: ' + rateText(preview.plan.followup) + (preview.plan.difference !== null ? ' · التغير: ' + format.format(preview.plan.difference) + ' نقطة مئوية' : ''));
  }
  try {
    localStorage.setItem('nafs-school-plan-transfer-v1', JSON.stringify({
      section: targetSection,
      school: preview.data.school,
      text: lines.join('\n').slice(0, 1950),
      savedAt: Date.now(),
    }));
  } catch {}
  location.href = '/school-readiness?section=' + targetSection + '&from=school-plan#school-portfolio';
});
