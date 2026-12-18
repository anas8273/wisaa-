// This source is inserted into a separately served browser asset. Keep it
// independent of the Worker bundler's function and identifier minification.
export const weeklyRemediationRuntime = String.raw`
function weeklyRemediationText(plan) {
  if (plan?.scope !== 'group' || !plan.eligible || !plan.skills?.length) return '';

  const groups = {g3:'الثالث الابتدائي', g6:'السادس الابتدائي', g9:'الثالث المتوسط'};
  const subjects = {math:'الرياضيات', reading:'القراءة', science:'العلوم'};
  const grade = Object.hasOwn(groups, plan.grade) ? groups[plan.grade] : '';
  const subject = Object.hasOwn(subjects, plan.subject) ? subjects[plan.subject] : '';
  const skills = plan.skills.slice(0, 3)
    .map(skill => typeof skill?.name === 'string' ? skill.name.trim() : '')
    .filter(Boolean);
  if (!skills.length) return '';

  return [
    'خطة دعم المهارات لهذا الأسبوع',
    [grade, subject].filter(Boolean).join(' · '),
    'أولويات الدعم بحسب التحليل',
    ...skills.map((name, index) => '١٢٣'[index] + '. ' + name),
    '',
    'في بداية الأسبوع، اختر مثالًا لكل مهارة من ورقة النشاط وناقش سبب صحة الإجابة وطريقة التحقق منها.',
    'في منتصف الأسبوع، استخدم لعبة المهارات المستهدفة للتدريب، ثم اطلب من الطلاب حل مثال بمفردهم.',
    'في نهاية الأسبوع، اختر «قياس متابعة دون تلميحات» من الخطة وراجع البدائل المتاحة قبل إصدار القياس.',
    '',
    'سجّل تاريخ تنفيذ التدريب والقياس. لكل مهارة، سجّل عدد الطلاب الذين سلّموا القياسين ونسبة إجاباتهم الصحيحة قبل الدعم وبعده. إذا لم يسلّم أي طالب القياسين، اترك المقارنة معلّقة. إذا نفدت البدائل، سجّل المراجعة وتابع المهارة عند توفر قياس جديد.',
  ].join('\n');
}

function bindWeeklyRemediationCopy(host, text, current, paidAction, assignmentId) {
  const field = host.querySelector('[data-rem-week-text]');
  if (!field) return;
  const manual = host.querySelector('[data-rem-week-manual]');
  const copy = host.querySelector('[data-rem-week-copy]');
  const status = host.querySelector('[data-rem-week-status]');
  copy.onclick = async () => {
    const isCurrent = () => current() && field.isConnected;
    if (!isCurrent() || copy.disabled) return;
    field.value = '';
    manual.hidden = true;
    status.textContent = '';
    if (!paidAction) return;
    copy.disabled = true;
    try {
      await paidAction(async () => {
        if (!isCurrent()) return;
        try {
          await navigator.clipboard.writeText(text);
          if (isCurrent()) status.textContent = 'نُسخت خطة الأسبوع.';
        } catch {
          if (!isCurrent()) return;
          field.value = text;
          manual.hidden = false;
          field.focus();
          field.select();
          status.textContent = 'حدّدنا نص الخطة. يمكنك نسخه يدويًا.';
        }
      }, {assignmentId});
    } finally {
      if (isCurrent()) copy.disabled = false;
    }
  };
}
`;
