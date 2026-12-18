const assignmentId = /^[a-f0-9]{32}$/;
const date = new Intl.DateTimeFormat('ar-SA-u-ca-gregory', { dateStyle: 'short', timeZone: 'Asia/Riyadh' });
const timestamp = new Intl.DateTimeFormat('ar-SA-u-ca-gregory', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Asia/Riyadh' });
const nameFor = time => date.format(time);
const editable = ['school', 'owner', 'target', 'minutes', 'activity', 'priorityRef'];
const priorityKey = 'nafes-school-card-priority';
const comparableName = value => String(value ?? '').normalize('NFKC').replace(/\p{Cf}/gu, '').replace(/\s+/g, ' ').trim();

export function connectIntervention(form, apply, clear) {
  const requested = new URLSearchParams(location.search).get('assignment');
  if (!assignmentId.test(requested ?? '')) return;
  const panel = document.querySelector('#connected-intervention');
  const status = panel.querySelector('#intervention-status');
  const choices = panel.querySelector('#intervention-selection');
  const skill = panel.querySelector('#intervention-skill');
  const followup = panel.querySelector('#intervention-followup');
  const open = panel.querySelector('#intervention-open');
  const submit = form.querySelector('button[type=submit]');
  const fields = form.elements;
  let record, controller, draft, loading = true;
  panel.hidden = false;
  for (const selector of ['#example', '.draft']) document.querySelector(selector).hidden = true;
  const cardSource = document.querySelector('#card-source');
  if (cardSource) cardSource.value = 'official';
  for (const name of ['period', 'skill', 'label', 'baseCorrect', 'baseTotal', 'baselineRef', 'afterCorrect', 'afterTotal', 'followupRef']) {
    fields[name].readOnly = true;
  }
  for (const name of ['grade', 'subject', 'source', 'sameCohort', 'parallelMeasure']) fields[name].disabled = true;
  for (const name of ['sameCohort', 'parallelMeasure']) fields[name].closest('label').hidden = true;
  document.querySelector('#priority-reference').hidden = false;

  function render() {
    const selected = record.skills.find(item => item.id === skill.value);
    const comparison = record.comparison;
    const row = comparison?.skills.find(item => item.id === selected?.id && item.beforeOpportunities > 0 && item.afterOpportunities > 0);
    submit.disabled = !selected;
    open.hidden = !selected || !record.canCreate;
    if (!selected) {
      status.textContent = 'لم يسلّم أحد القياس الأول بعد. حدّث النتائج بعد التسليم.';
      return;
    }
    const pair = record.followups.find(item => item.id === comparison?.followupId);
    if (pair && !row) status.textContent = comparison.matchedCount
      ? 'إعادة القياس المختارة لم تقس هذه المهارة. اختر مهارة مشتركة أو افتح بدائل للمهارة الحالية.'
      : 'إعادة القياس بانتظار تسليم الطلاب. تتحدث الأعداد عند تحديث النتائج.';
    else status.textContent = row
      ? 'تُعرض القيم من سجلات من سلّموا القياسين. المقارنة وصفية وتظل جودة التكافؤ بحاجة إلى مراجعة المعلم.'
      : record.canCreate ? 'تم ربط القياس الأول. راجع أسئلة بديلة في تقرير المعلم، ثم حدّث النتائج بعد التسليم.'
        : 'تم ربط نتيجة الاختبار التجريبي. إصدار إعادة القياس متاح عند تفعيل أدوات المعلم.';
    apply({
      grade: record.grade, subject: record.subject, skill: selected.name,
      period: nameFor(record.createdAt) + (pair ? ' — ' + nameFor(pair.createdAt) : ''),
      baselineRef: 'تقرير التكليف ' + record.assignmentId,
      baseCorrect: row?.beforeCorrect ?? selected.correct, baseTotal: row?.beforeOpportunities ?? selected.opportunities,
      followupRef: row ? 'تقرير إعادة القياس ' + comparison.followupId : '',
      afterCorrect: row?.afterCorrect ?? '', afterTotal: row?.afterOpportunities ?? '',
    }, row ? {
      beforePercent: row.beforePercent, afterPercent: row.afterPercent, delta: row.delta,
      matchedCount: comparison.matchedCount, pendingCount: comparison.pendingCount,
      independentCheck: comparison.independentCheck,
    } : null);
    document.querySelector('#source-hint').textContent = 'مصدر الأعداد تقرير التكليف. استخدم مرجع البطاقة لتوثيق سبب اختيار المهارة.';
  }

  async function load(pair = '', first = false, retry = true) {
    controller?.abort();
    const current = new AbortController();
    controller = current;
    const previousSkill = skill.value;
    const base = record?.assignmentId ?? requested;
    const params = new URLSearchParams(first ? {} : { base: '1' });
    if (pair) params.set('followup', pair);
    submit.disabled = true;
    open.hidden = true;
    loading = true;
    clear();
    status.textContent = 'جارٍ مطابقة نتائج التكليف…';
    try {
      const response = await fetch('/api/classroom/assignments/' + base + '/intervention?' + params,
        { signal: current.signal, credentials: 'same-origin', cache: 'no-store' });
      if (current.signal.aborted) return;
      if (response.status === 404 && pair && retry) return load('', false, false);
      if (!response.ok) throw Error('report');
      const result = await response.json();
      if (current.signal.aborted) return;
      record = result;
      let receivedPriority = false;
      if (first) {
        try { draft = JSON.parse(sessionStorage.getItem('nafes-linked-plan:' + record.assignmentId)); } catch {}
        for (const key of editable) if (typeof draft?.[key] === 'string') fields[key].value = draft[key];
        try {
          const rawPriority = sessionStorage.getItem(priorityKey) || localStorage.getItem(priorityKey);
          const parsedPriority = rawPriority ? JSON.parse(rawPriority) : null;
          const freshPriority = parsedPriority && (!parsedPriority.savedAt || Date.now() - Number(parsedPriority.savedAt) <= 86400000) ? parsedPriority : null;
          const priority = freshPriority;
          const pSkill = comparableName(priority?.skill);
          const match = priority?.grade === record.grade && priority.subject === record.subject && pSkill &&
            record.skills.find(row => {
              const rSkill = comparableName(row.name);
              return rSkill === pSkill || rSkill.includes(pSkill) || pSkill.includes(rSkill);
            });
          if (priority?.grade === record.grade && priority.subject === record.subject && typeof priority.reference === 'string' && !fields.priorityRef.value.trim()) {
            fields.priorityRef.value = priority.reference.slice(0, 140);
            if (!fields.school.value.trim() && typeof priority.school === 'string') fields.school.value = priority.school.slice(0, 90);
            if (match) draft = { ...draft, skill: match.id };
            receivedPriority = true;
          }
        } catch {}
      }
      skill.replaceChildren(...record.skills.map(row => new Option(row.name, row.id)));
      if (record.skills.some(row => row.id === (previousSkill || draft?.skill))) skill.value = previousSkill || draft.skill;
      else if (previousSkill || draft?.skill) fields.priorityRef.value = '';
      if (receivedPriority) save(true);
      followup.replaceChildren(new Option('القياس الأول فقط', ''), ...record.followups.map(row => new Option(timestamp.format(row.createdAt), row.id)));
      followup.value = record.comparison?.followupId || '';
      if (!followup.value && first && record.followups[0]) return load(record.followups[0].id);
      choices.hidden = false;
      loading = false;
      render();
      if (!retry) status.textContent = 'إعادة القياس السابقة غير متاحة. عُرض القياس الأول بعد التحديث.';
    } catch {
      if (current.signal.aborted) return;
      loading = false;
      choices.hidden = true;
      status.textContent = 'تعذّر فتح نتائج التكليف. تأكد من تسجيل دخولك بالحساب الذي أنشأه ثم حدّث النتائج.';
    }
  }

  skill.addEventListener('change', () => {
    if (loading) return;
    fields.priorityRef.value = '';
    render();
    save();
  });
  followup.addEventListener('change', () => void load(followup.value));
  panel.querySelector('#intervention-refresh').addEventListener('click', () => void load(followup.value, !record));
  function save(consumePriority = false) {
    if (!record) return;
    try {
      const values = Object.fromEntries(editable.map(key => [key, fields[key].value]));
      sessionStorage.setItem('nafes-linked-plan:' + record.assignmentId, JSON.stringify({ ...values, skill: skill.value }));
      if (consumePriority) {
        sessionStorage.removeItem(priorityKey);
        localStorage.removeItem(priorityKey);
      }
    } catch {}
  }
  form.addEventListener('input', () => save());
  open.addEventListener('click', () => {
    if (loading || !record || !skill.value) return;
    save();
    try {
      sessionStorage.setItem('nafes-intervention-open-check', JSON.stringify({ assignment: record.assignmentId, skill: skill.value }));
    } catch {}
    location.assign('/classroom#assignment/' + record.assignmentId);
  });
  void load('', true);
}
