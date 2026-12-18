// Teacher-facing counts were written as "<number> سؤال" / "<number> مهارة",
// which breaks Arabic number agreement for most values ("٣ سؤال"). Label the
// count instead, so the wording is correct for every number.
function once(code, before, after, label) {
  if (code.split(before).length !== 2) throw Error('count_wording_boundary_changed: ' + label);
  return code.replace(before, () => after);
}

const report = code => {
  code = once(code, '${n(a.questionCount)} سؤال · ${n(a.skills.length)} مهارة',
    'الأسئلة: ${n(a.questionCount)} · المهارات: ${n(a.skills.length)}', 'report scope');
  return once(code, '${n(skills.length)} من ${n(a.skills.length)} مهارة مقاسة',
    'المهارات المقاسة: ${n(skills.length)} من ${n(a.skills.length)}', 'report measured skills');
};

const patches = {
  '/easy-report.js': report,
  '/classroom-report.js': report,
  '/easy-remediation.js': code => once(code, '${n(target.length)} طالب · ${n(questions.length)} سؤال · المجموعة:',
    'الطلاب: ${n(target.length)} · الأسئلة: ${n(questions.length)} · المجموعة:', 'follow-up scope'),
};

export const countWordingPaths = Object.freeze(Object.keys(patches));
export function patchCountWording(path, code) {
  return patches[path] ? patches[path](code) : code;
}
