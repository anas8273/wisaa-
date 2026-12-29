// Explicit source fixture for legacy functional suites. It persists synthetic
// student rows through the real import service, then reads the owned/versioned
// source through the same service used by the application. It never marks client
// totals as trusted or disables authorization/source-version checks.
import {persistImport} from '../cloudflare/published81/wisaa/wisaa-imports.mjs';
import {getInterventionSourceSnapshot} from '../cloudflare/published81/wisaa/wisaa-assessments.mjs';
import {sha256Hex} from '../cloudflare/published81/wisaa/wisaa-http.mjs';

export async function syntheticInterventionPayload(db, session, {id, students, maxScore, title, focusSkills = []}, now = Date.now()) {
  const actor = {teacherId: session.id, scopeId: session.school ? `school:${session.school}` : `personal:${session.id}`, schoolId: session.school || null, role: 'teacher'};
  const records = students.map((s, index) => ({studentId: s.studentId || s.studentRef || `${id}_student_${index + 1}`, name: s.name, score: s.score, maxScore: s.maxScore || maxScore}));
  const saved = await persistImport(db, actor, 'noor', await sha256Hex(JSON.stringify({fixture: id, students: records, maxScore})), {maxScore}, {students: records}, now);
  const payload = await getInterventionSourceSnapshot(db, actor, {sourceType: 'noor_import', sourceRef: saved.importId}, now);
  return {...payload, operationId: id, title, ...(focusSkills.length ? {focusSkills} : {})};
}
