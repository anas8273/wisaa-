// Curated task-equivalence groups, initially reviewed on 8 November 2026.
// The final pair was added by isolated content review on 26 November 2026;
// that exclusion does not confer human SME approval on its pending item.
// A different name, object, option order, variable letter or drawing of the
// same supplied geometry does not provide an independent measurement item.
// Equal answers alone NEVER create a group. These are intentionally narrower
// than skill families: different quantities and different tasks remain usable.
export const mathEvidenceGroups = Object.freeze([
  ['test-g3-math-26', 'gen26-g3-math-multiply-21'],
  ['test-g3-math-27', 'gen26-g3-math-divide-20'],
  ['test-g3-math-32', 'practice-g3-math-007'],
  ['test-g3-math-39', 'gen26-g3-math-perimeter-09'],
  ['test-g6-math-39', 'gen27-g6-math-volume-01'],
  ['test-g6-math-46', 'fresh28-g6-math-46-unit-rate'],
  ['test-g9-math-30', 'gen27-g9-math-slope-01'],
  ['test-g9-math-33', 'gen27-g9-math-pythagoras-02'],
  ['test-g9-math-41', 'fresh28-gap-test-g9-math-41-complement-decimal'],
  ['supp-g6-math-002', 'fresh28-gap-supp-g6-math-002-lights'],
  ['supp-g9-math-002', 'fresh28-gap-supp-g9-math-002-small-number'],
  ['supp-g9-math-005', 'fresh28-gap-supp-g9-math-005-two-roots'],
  ['practice-g3-math-004', 'expand-test-g3-math-27-a'],
  ['practice-g9-math-007', 'expand-test-g9-math-41-a'],
  ['expand-test-g3-math-26-a', 'gen26-g3-math-multiply-30'],
  ['expand-test-g3-math-29-a', 'gen26-g3-math-time-14'],
  ['expand-test-g3-math-37-b', 'fresh28-g3-math-37-tickets'],
  ['expand-test-g3-math-40-a', 'fresh28-g3-math-40-half'],
  ['expand-test-g6-math-28-a', 'fresh28-gap-test-g6-math-28-mixed-number'],
  ['expand-supp-g6-math-007-a', 'fresh28-gap-supp-g6-math-007-reasonable-product'],
  ['expand-test-g9-math-45-a', 'fresh28-gap-test-g9-math-45-increase-percent'],
  ['expand-test-g9-math-47-b', 'fresh28-g9-math-47-budget'],
  ['expand-supp-g9-math-011-b', 'fresh28-gap-supp-g9-math-011-solve-angle'],
  ['gen26-g3-math-multiply-02', 'gen26-g3-math-multiply-09'],
  ['gen26-g3-math-multiply-03', 'gen26-g3-math-multiply-17'],
  ['gen26-g3-math-multiply-04', 'gen26-g3-math-multiply-25'],
  ['gen26-g3-math-multiply-11', 'gen26-g3-math-multiply-18'],
  ['gen26-g3-math-multiply-12', 'gen26-g3-math-multiply-26'],
  ['gen26-g3-math-multiply-20', 'gen26-g3-math-multiply-27'],
  ['gen26-g3-math-multiply-23', 'round3-g3-math-multiply-word-tr-3'],
].map(group => Object.freeze(group)));

const byId = new Map(mathEvidenceGroups.flatMap(group => group.map(id => [id, group[0]])));

// Returns null for an unreviewed item, allowing callers to retain their normal
// exact-prompt signature and any existing non-mathematics evidence group.
export function semanticMathEvidenceId(questionOrId) {
  const id = typeof questionOrId === 'string' ? questionOrId : questionOrId?.id;
  return byId.get(id) || null;
}

export function applyMathEvidenceGroups(questions) {
  for (const q of questions || []) {
    const id = semanticMathEvidenceId(q);
    if (id && (q.subject === 'math' || q.subject == null)) q.evidenceId = id;
  }
  return questions;
}

// Static script text deliberately avoids function.toString() references that a
// bundler could minify differently from the names used by embedded code.
export function patchMathEvidenceLearning(source) {
  const boundary = '  return {...base,questions,passages,activityUnits:';
  if (source.split(boundary).length !== 2) throw Error('math_evidence_learning_boundary_changed');
  const groups = JSON.stringify(mathEvidenceGroups);
  const patch = '  const mathEvidenceIds=new Map(' + groups + '.flatMap(group=>group.map(id=>[id,group[0]])));\n' +
    '  for(const q of questions)if(q.subject===\'math\'&&mathEvidenceIds.has(q.id))q.evidenceId=mathEvidenceIds.get(q.id);\n';
  return source.replace(boundary, () => patch + boundary);
}
