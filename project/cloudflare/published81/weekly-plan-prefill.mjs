const generateAnchor = "window.NafsNumerals?.localize(document.querySelector('#report-output'));";
const optInAnchor = "(account.teacher.active?'checked':'disabled')";

function offerWeeklyPlan(snapshot, isCurrent) {
  const eligible = snapshot.skills.filter(row =>
    Number.isSafeInteger(row.correct) && Number.isSafeInteger(row.opportunities) &&
    row.correct >= 0 && row.opportunities > 0 && row.correct <= row.opportunities);
  if (!eligible.length) return;

  const controls = document.createElement('div');
  controls.className = 'easy-actions';
  const label = document.createElement('label');
  label.textContent = 'مهارة لخطة الأسبوعين';
  const select = document.createElement('select');
  eligible.forEach((row, index) => select.add(new Option(row.name, String(index))));
  const weakest = eligible.reduce((first, row) =>
    row.correct / row.opportunities < first.correct / first.opportunities ? row : first);
  select.value = String(eligible.indexOf(weakest));
  label.append(select);
  const open = document.createElement('button');
  open.type = 'button';
  open.textContent = 'ابدأ خطة من هذه النتيجة';
  open.addEventListener('click', async () => {
    if (open.disabled || !isCurrent()) return;
    const row = eligible[Number(select.value)];
    if (!row) return;
    open.disabled = true;
    try {
      const { teacher } = await request('/me');
      if (!isCurrent()) return;
      const allowed = teacher.id === snapshot.teacher.id &&
        (teacher.active || !!teacher.trialAssignmentId && snapshot.tests.every(test => test.id === teacher.trialAssignmentId));
      if (!allowed) {
        clearReport();
        message('تغيّر الحساب أو الصلاحية. جهّز التقرير مرة أخرى.', true);
        return;
      }
      const { grade, subject, from, to, kind } = snapshot.period;
      sessionStorage.setItem('nafs-weekly-plan-handoff-v1', JSON.stringify({
        grade, subject, from, to, kind, name: row.name, correct: row.correct, opportunities: row.opportunities,
      }));
      location.assign('/school-plan');
    } catch {
      if (isCurrent()) message('تعذّر فتح الخطة من التقرير. أعد التحقق من الحساب وحاول مجددًا.', true);
    } finally {
      if (isCurrent()) open.disabled = false;
    }
  });
  controls.append(label, open);
  document.querySelector('#report-output').append(controls);
}

export function patchWeeklyPlan(source) {
  if (source.split(optInAnchor).length !== 2 || source.split(generateAnchor).length !== 2) {
    throw Error('weekly_report_plan_boundary_changed');
  }
  return source.replace(optInAnchor, "(account.teacher.active?'':'disabled')")
    .replace(generateAnchor, generateAnchor + '\n(' + offerWeeklyPlan.toString() + ')(result,()=>version===sequence&&model===result);');
}
