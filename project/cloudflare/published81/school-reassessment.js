import { exportPlanCsv } from './school-plan-model.mjs';

// Pair eligibility follows the same active membership and assignment consent
// rules as the school report. Its date filters apply to the follow-up.
const minimumMatchedStudents = 5;
const sharedPair = `
 FROM classroom_followups f
 JOIN classroom_assignments a ON a.id=f.child_assignment_id AND a.teacher_id=f.teacher_id
 JOIN classroom_assignments b ON b.id=f.source_assignment_id AND b.teacher_id=f.teacher_id
 JOIN nafs_school_assignments after_link ON after_link.assignment_id=a.id AND after_link.shared_by=a.teacher_id
 JOIN nafs_school_assignments before_link ON before_link.assignment_id=b.id AND before_link.shared_by=b.teacher_id AND before_link.school_id=after_link.school_id
 JOIN nafs_school_members owner ON owner.teacher_id=f.teacher_id AND owner.school_id=after_link.school_id AND owner.active=1 AND owner.role='teacher'
  AND after_link.created_at>=owner.consented_at AND before_link.created_at>=owner.consented_at
 WHERE after_link.school_id=? AND f.stage='check' AND f.scope_student_id IS NULL
 AND a.kind='test' AND b.kind='test' AND a.grade=b.grade AND a.subject=b.subject AND a.archived=0 AND b.archived=0
 AND (SELECT COUNT(DISTINCT before_student.id) FROM json_each(f.mapping_json) AS pair
   JOIN classroom_students after_student ON after_student.id=pair.key AND after_student.assignment_id=a.id
   JOIN classroom_students before_student ON before_student.id=pair.value AND before_student.assignment_id=b.id
   JOIN classroom_submissions after_submit ON after_submit.student_id=after_student.id
   JOIN classroom_submissions before_submit ON before_submit.student_id=before_student.id
 )>=?`;

const summaryFields = 'a.id,a.grade,a.subject,a.created_at AS createdAt,b.created_at AS baselineCreatedAt';
const pageSize = 20;

export async function schoolReassessments({ env, school, filters, guardSql, guardArgs, followup, page, calculate }) {
  const base = sharedPair + filters.sql + ' AND ' + guardSql;
  const args = [school.id, minimumMatchedStudents, ...filters.params, ...guardArgs];
  if (!followup) {
    const result = await env.DB.prepare('SELECT ' + summaryFields + base +
      ' ORDER BY a.created_at DESC,a.id DESC LIMIT ? OFFSET ?').bind(...args, pageSize + 1, (page - 1) * pageSize).all();
    return { comparisons: result.results.slice(0, pageSize), page, hasMore: result.results.length > pageSize };
  }
  const where = base + ' AND a.id=?';
  const row = await env.DB.prepare('SELECT ' + summaryFields +
    ',a.snapshot AS afterSnapshot,b.id AS baselineId,b.snapshot AS beforeSnapshot,f.mapping_json AS mapping,f.selected_skills AS skills' + where)
    .bind(...args, followup).first();
  if (!row) return null;

  const values = await calculate(env, row);
  // Sharing, membership and archive status can change during the calculation.
  if (values.matchedCount < minimumMatchedStudents ||
      !await env.DB.prepare('SELECT 1 AS allowed' + where).bind(...args, followup).first()) return null;
  const { id, grade, subject, createdAt, baselineCreatedAt } = row;
  const { matchedCount, pendingCount, assignedCount, beforePercent, afterPercent, delta, independentCheck } = values;
  return { id, grade, subject, createdAt, baselineCreatedAt, matchedCount, pendingCount, assignedCount,
    beforePercent, afterPercent, delta, independentCheck, skills: values.skills.map(skill => ({
      name: skill.name, group: skill.group, beforePercent: skill.beforePercent, afterPercent: skill.afterPercent,
      delta: skill.delta, beforeCorrect: skill.beforeCorrect, beforeOpportunities: skill.beforeOpportunities,
      afterCorrect: skill.afterCorrect, afterOpportunities: skill.afterOpportunities,
    })) };
}

export function reassessmentCsv({ school, filters, report }) {
  return exportPlanCsv([
    ['المدرسة', school.name],
    ['القياس الأول', new Date(report.baselineCreatedAt).toISOString()],
    ['إعادة القياس', new Date(report.createdAt).toISOString()],
    ['الفترة حسب تاريخ إنشاء إعادة القياس', filters.description.from, filters.description.to],
    ['الطلاب الذين سلّموا القياسين', report.matchedCount],
    ['متوسط نسب المهارات المتساوية في الوزن', report.beforePercent, report.afterPercent, report.delta],
    ['النتيجة وصفية للطلاب المشتركين والمهارات المشتركة · لا تثبت أثر التدريس'],
    ['المهارة', 'المجال', 'الصحيح قبليًا', 'الفرص قبليًا', 'النسبة قبليًا', 'الصحيح بعديًا', 'الفرص بعديًا', 'النسبة بعديًا', 'الفرق بالنقاط المئوية'],
    ...report.skills.map(skill => [skill.name, skill.group, skill.beforeCorrect, skill.beforeOpportunities,
      skill.beforePercent, skill.afterCorrect, skill.afterOpportunities, skill.afterPercent, skill.delta]),
  ]);
}
