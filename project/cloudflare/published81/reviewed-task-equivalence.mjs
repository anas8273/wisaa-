import {applyMathEvidenceGroups, patchMathEvidenceLearning, semanticMathEvidenceId} from './math-semantic-equivalence.mjs';

// Each pair asks for the same consequence using the same givens or the same
// defining example. A shared topic, answer, or source anchor is insufficient.
export const scienceEvidenceGroups = Object.freeze([
  ['fresh28-gap-supp-g6-science-006-incomplete-vs-complete', 'expand-supp-g6-science-006-a'], // Missing pupal stage compared with a butterfly.
  ['fresh28-gap-test-g9-science-61-compare', 'expand-test-g9-science-61-b'], // Same net force, double the mass, half the acceleration.
  ['fresh28-gap-test-g9-science-65-diverge', 'expand-test-g9-science-65-a'], // Diverging oceanic plates produce new crust from magma.
  ['fresh28-gap-test-g9-science-65-subduction', 'expand-test-g9-science-65-b'], // Name the sinking of a denser oceanic plate.
  ['fresh28-gap-supp-g9-science-002-sharing', 'expand-supp-g9-science-002-a'], // Name the bond formed by a shared electron pair.
  ['fresh28-gap-supp-g9-science-003-voltage', 'expand-supp-g9-science-003-a'], // Same 0.5 A and 8 ohm resistor; find 4 V.
  ['fresh28-gap-supp-g9-science-019-negative', 'expand-supp-g9-science-019-a'], // Upward field and negative charge; determine force direction.
].map(group => Object.freeze(group)));

const scienceById = new Map(scienceEvidenceGroups.flatMap(group => group.map(id => [id, group[0]])));

export function reviewedTaskId(question, subject) {
  if (question.subject != null && question.subject !== subject) return null;
  if (subject === 'math') return semanticMathEvidenceId(question);
  if (subject === 'science') return scienceById.get(question.id) || null;
  return null;
}

export function applyReviewedTaskIds(questions) {
  applyMathEvidenceGroups(questions);
  for (const q of questions || []) {
    const id = reviewedTaskId(q, 'science');
    if (id) q.evidenceId = id;
  }
  return questions;
}

export function patchReviewedTaskLearning(source) {
  const boundary = '  return {...base,questions,passages,activityUnits:';
  const patched = patchMathEvidenceLearning(source);
  const groups = JSON.stringify(scienceEvidenceGroups);
  const patch = '  const scienceEvidenceIds=new Map(' + groups + '.flatMap(group=>group.map(id=>[id,group[0]])));\n' +
    "  for(const q of questions)if(q.subject==='science'&&scienceEvidenceIds.has(q.id))q.evidenceId=scienceEvidenceIds.get(q.id);\n";
  return patched.replace(boundary, () => patch + boundary);
}
