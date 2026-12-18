function weeklyPractice(all, matching, week, balanced) {
  const practiceWeeks = [2, 3, 4, 6, 7, 8, 10];
  const slot = practiceWeeks.indexOf(week);
  if (slot < 0) return { activities: [], questions: [] };
  const byId = new Map(all.map(question => [question.id, question]));
  const activities = matching.filter(unit => unit.kind === 'bank' && unit.modes?.length &&
    unit.questionIds?.some(id => byId.has(id))).slice(0, 2);
  if (activities.length) {
    const questions = new Map();
    const perUnit = Math.floor(6 / activities.length);
    for (const unit of activities) {
      const rows = [...new Set(unit.questionIds)].map(id => byId.get(id)).filter(Boolean);
      const earlierWeeks = new Set(unit.weeks.filter(value => value < week)).size;
      const offset = (earlierWeeks * perUnit) % rows.length;
      const rotated = rows.slice(offset).concat(rows.slice(0, offset));
      for (const question of balanced(rotated.filter(item => !questions.has(item.id)), perUnit)) {
        questions.set(question.id, question);
      }
    }
    return { activities, questions: [...questions.values()] };
  }

  const skills = new Map();
  for (const question of all) {
    const key = question.skillId || question.skill;
    if (!skills.has(key)) skills.set(key, []);
    skills.get(key).push(question);
  }
  const parts = [...skills.values()];
  if (!parts.length) return { activities: [], questions: [] };
  const slots = Math.min(parts.length, practiceWeeks.length);
  const index = slot % slots;
  const start = Math.floor(parts.length * index / slots);
  const end = Math.floor(parts.length * (index + 1) / slots);
  const focus = parts.slice(start, end);
  const perSkill = Math.max(1, Math.floor(6 / focus.length));
  const questions = focus.flatMap(rows => balanced(rows, perSkill)).slice(0, 6);
  return { activities: [], questions };
}

function weeklyStepsMarkup(plan) {
  if (!plan.questions.length) return '<p>بانتظار أسئلة متاحة لهذا الأسبوع.</p>';
  const steps = plan.mode === 'practice'
    ? ['ابدأ بمثال واحد على المهارة واشرح خطوة الحل أو الدليل.',
      plan.activities.length ? 'نفّذ النشاط المرتبط أدناه وسجّل سبب إجابة واحدة.' :
        'نفّذ تدريب الأسبوع أدناه وسجّل سبب إجابة واحدة.',
      'راجع نتيجة التدريب. أعد شرح الخطوة التي واجهت فيها صعوبة قبل الانتقال.']
    : ['أجب أولًا بصورة مستقلة لتظهر نقطة البداية بوضوح.',
      'راجع النتيجة بعد إنهاء جميع الأسئلة وحدد المهارة التي تحتاج متابعة.'];
  return '<ol class="weekly-steps">' + steps.map(step => '<li>' + step + '</li>').join('') + '</ol>';
}

export function patchWeeklyLearningPlan(source) {
  function replace(from, to) {
    if (source.split(from).length !== 2) throw Error('weekly_learning_source_changed');
    source = source.replace(from, () => to);
  }
  const start = source.indexOf("  let activities=matching.filter(u=>u.kind==='bank')");
  const end = source.indexOf('  const needed=plans(', start);
  if (start < 0 || end < 0) throw Error('weekly_learning_activity_source_changed');
  source = source.slice(0, start) + '  const {activities,questions:practice}=weeklyPractice(all,matching,w,balanced);\n' + source.slice(end);
  replace('all.filter(q=>unitIds.has(q.id)).slice(0,6)', 'practice');
  replace(":'تطبيق '+names.slice(0,2).join(' و')+' من خلال الشرح والنشاط.'",
    ":names.length?'تطبيق '+names.slice(0,2).join(' و')+' ومراجعة نتيجة التدريب.':'بانتظار أسئلة مناسبة لهذا المسار.'");
  const entry = ' function weeklyPlan(bank,units,state,week,context){';
  replace(entry, ' const weeklyPractice=' + weeklyPractice.toString() + ';\n' +
    ' const weeklyStepsMarkup=' + weeklyStepsMarkup.toString() + ';\n' + entry);
  replace('${esc(p.goal)}</p><div class="weekly-skill-tags"', '${esc(p.goal)}</p>${weeklyStepsMarkup(p)}<div class="weekly-skill-tags"');
  return source;
}
