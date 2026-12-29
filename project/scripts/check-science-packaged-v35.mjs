// Independent checks that require only the packaged content. The historical
// external review ledger remains a separate prerequisite of audit-science-content-final.
import assert from 'node:assert/strict';
import {loadScienceBank,checkPrintedScienceNumbers,checkPrintedScienceTables} from './audit-science-content-final.mjs';
import {checkScienceTaskIdentity} from './science-task-equivalence-check.mjs';
import {applyScienceEditorialCorrections} from '../cloudflare/published81/science-editorial-final.mjs';
import {scienceOutcomeCoverageCatalog,validateScienceOutcomeCoverage} from '../cloudflare/published81/science-outcome-coverage.mjs';
const {questions}=await loadScienceBank();
const before=structuredClone(questions);
applyScienceEditorialCorrections(questions);
assert.deepEqual(before,questions);
const actual=questions.filter(q=>scienceOutcomeCoverageCatalog.questions.some(item=>item.id===q.id));
assert.equal(actual.length,scienceOutcomeCoverageCatalog.questions.length);
validateScienceOutcomeCoverage({questions:actual,skills:scienceOutcomeCoverageCatalog.skills});
const report={questions:questions.length,printedCalculations:checkPrintedScienceNumbers(questions).length,
  tables:checkPrintedScienceTables(questions).length,equivalenceGroups:checkScienceTaskIdentity(questions).length,
  integratedOutcomeItems:actual.length,externalReviewVerified:false};
assert.equal(report.printedCalculations,38);
assert.equal(report.tables,1);
assert.equal(report.equivalenceGroups,7);
console.log(JSON.stringify(report));
