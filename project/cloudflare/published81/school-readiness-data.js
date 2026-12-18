const minimumSubmissions = 5;
const reportLimit = 40;

const projection = `
 WITH shared AS MATERIALIZED (
   SELECT link.assignment_id, assignment.grade, assignment.subject,
          assignment.snapshot, link.created_at
   FROM nafs_school_assignments link
   JOIN classroom_assignments assignment ON assignment.id=link.assignment_id
     AND assignment.teacher_id=link.shared_by AND assignment.kind='test' AND assignment.archived=0
   JOIN nafs_school_members teacher ON teacher.school_id=link.school_id
     AND teacher.teacher_id=link.shared_by AND teacher.active=1 AND teacher.role='teacher'
     AND link.created_at>=teacher.consented_at
   WHERE link.school_id=? AND (?='' OR assignment.grade=?) AND (?='' OR assignment.subject=?)
     AND json_valid(assignment.snapshot)
     AND (ACCESS_GUARD)
   ORDER BY link.created_at DESC, link.assignment_id
   LIMIT ?
 ),
 submitted AS MATERIALIZED (
   SELECT shared.assignment_id, COUNT(*) submitted
   FROM shared
   JOIN classroom_students student ON student.assignment_id=shared.assignment_id
   JOIN classroom_submissions submission ON submission.student_id=student.id
   WHERE submission.submitted_at>=? AND json_valid(submission.answers)
   GROUP BY shared.assignment_id
 ),
 questions AS MATERIALIZED (
   SELECT shared.assignment_id, item.key+1 position, item.value->>'id' question_id,
          item.value->>'skill' skill, item.value->>'group' domain,
          item.value->>'correct' key_index, json_array_length(item.value->'options') options
   FROM shared, json_each(shared.snapshot, '$.questions') item
   WHERE json_type(item.value, '$.id')='text' AND length(item.value->>'id') BETWEEN 1 AND 120
     AND (item.value->>'id') NOT GLOB '*[^a-zA-Z0-9_-]*'
     AND json_type(item.value, '$.skill')='text'
     AND json_type(item.value, '$.correct')='integer'
 ),
 marked AS (
   SELECT questions.assignment_id, questions.position, questions.skill, questions.domain,
          questions.key_index, questions.options,
          json_extract(submission.answers, '$."'||questions.question_id||'".choice') choice,
          json_type(submission.answers, '$."'||questions.question_id||'".assisted') assisted
   FROM questions
   JOIN submitted ON submitted.assignment_id=questions.assignment_id AND submitted.submitted>=?
   JOIN classroom_students student ON student.assignment_id=questions.assignment_id
   JOIN classroom_submissions submission ON submission.student_id=student.id
   WHERE submission.submitted_at>=? AND json_valid(submission.answers)
 ),
 measures AS (
   SELECT assignment_id, position, skill, domain, COUNT(*) opportunities,
          SUM(CASE WHEN typeof(choice)='integer' AND choice=key_index THEN 1 ELSE 0 END) correct,
          SUM(CASE WHEN typeof(choice)='integer' AND choice>=0 AND choice<options THEN 0 ELSE 1 END) unanswered,
          SUM(CASE WHEN assisted='true' THEN 1 ELSE 0 END) assisted
   FROM marked GROUP BY assignment_id, position, skill, domain
 )
 SELECT shared.assignment_id cohort, shared.grade, shared.subject,
        CASE WHEN submitted.submitted>=? THEN submitted.submitted END submitted,
        measures.position, measures.skill, measures.domain,
        measures.opportunities, measures.correct, measures.unanswered, measures.assisted
 FROM shared
 LEFT JOIN submitted ON submitted.assignment_id=shared.assignment_id
 LEFT JOIN measures ON measures.assignment_id=shared.assignment_id
 ORDER BY shared.created_at DESC, shared.assignment_id, measures.position`;

function counts(row) {
 return {opportunities:row.opportunities,correct:row.correct,unanswered:row.unanswered,assisted:row.assisted};
}

function add(target, values) {
 for (const key of ['opportunities','correct','unanswered','assisted']) target[key] += values[key];
}

export async function cohortCode(schoolId,assignmentId) {
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(schoolId+':'+assignmentId)));
 return Array.from(bytes.slice(0,16),b=>b.toString(16).padStart(2,'0')).join('');
}

export async function readinessData(db, schoolId, {grade,subject,since}, guard) {
 const query = projection.replace('ACCESS_GUARD', guard.sql);
 const {results} = await db.prepare(query).bind(
  schoolId,grade,grade,subject,subject,...guard.values,reportLimit+1,
  since,minimumSubmissions,since,minimumSubmissions
 ).all();
 const cohorts = new Map();
 const schoolSkills = new Map();
 let limited=false;
 for (const row of results) {
  if (!cohorts.has(row.cohort)) {
   if (cohorts.size===reportLimit) {limited=true;break;}
   cohorts.set(row.cohort,{grade:row.grade,subject:row.subject,submitted:row.submitted,items:[]});
  }
  if (row.position===null) continue;
  const values = counts(row);
  const item = {position:row.position,skill:row.skill,domain:row.domain,...values};
  cohorts.get(row.cohort).items.push(item);
  const key = JSON.stringify([row.grade,row.subject,row.domain,row.skill]);
  if (!schoolSkills.has(key)) schoolSkills.set(key,{
   grade:row.grade,subject:row.subject,domain:row.domain,skill:row.skill,
   opportunities:0,correct:0,unanswered:0,assisted:0,
  });
  add(schoolSkills.get(key), values);
 }
 const projected=await Promise.all([...cohorts].map(async ([assignmentId,row])=>({cohort:await cohortCode(schoolId,assignmentId),...row})));
 return {cohorts:projected,skills:[...schoolSkills.values()],minimumSubmissions,limited};
}
