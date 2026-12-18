import {scienceOutcomeCoverageCatalog,scienceOutcomeCoverageAnchorIds} from './science-outcome-coverage.mjs';
import {readingOutcomeCoverageCatalog,readingOutcomeCoverageAnchorIds} from './reading-outcome-coverage.mjs';
import {mathOutcomeCoverageCatalog,mathOutcomeCoverageAnchorIds} from './math-outcome-coverage.mjs';

// Only explicitly authored and reviewed anchors may introduce a new skill.
// Variants still pass the same anchor/grade/subject validation as the old bank.
const catalogs=[scienceOutcomeCoverageCatalog,readingOutcomeCoverageCatalog,mathOutcomeCoverageCatalog];
export const outcomeCoverageAnchorIds=[...scienceOutcomeCoverageAnchorIds,...readingOutcomeCoverageAnchorIds,...mathOutcomeCoverageAnchorIds];
export const outcomeCoverageCatalog={
 questions:catalogs.flatMap(c=>c.questions),
 activityUnits:catalogs.flatMap(c=>c.activityUnits),
 figures:Object.assign({},...catalogs.map(c=>c.figures||{})),
 skills:catalogs.flatMap(c=>c.skills),
};
const allowedAnchors=new Set(outcomeCoverageAnchorIds);
if(allowedAnchors.size!==outcomeCoverageAnchorIds.length||new Set(outcomeCoverageCatalog.questions.map(q=>q.id)).size!==outcomeCoverageCatalog.questions.length)throw Error('outcome_catalog_collision');
for(const id of allowedAnchors){const q=outcomeCoverageCatalog.questions.find(q=>q.id===id);if(!q||q.referenceQuestionId!==id||q.baseQuestionId!==id||q.reassessment)throw Error('invalid_outcome_anchor');}
for(const q of outcomeCoverageCatalog.questions)if(!allowedAnchors.has(q.referenceQuestionId))throw Error('unregistered_outcome_skill');
