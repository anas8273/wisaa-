import {parse} from 'acorn';
import {createHash} from 'node:crypto';

const sha = value => createHash('sha256').update(value).digest('hex');
function once(source,before,after,label) {
 if(source.split(before).length!==2)throw Error('server_reliability_boundary_changed:'+label);
 return source.replace(before,()=>after);
}

// These guarded changes apply only to the generated kernel. The recovered
// baseline, scoring rules and archived-link access policy remain unchanged.
export function patchServerReliability(source) {
 let code=source;
 const submitStart='if(n==="/student/submit"&&t==="POST"){';
 const activityStart='if(n==="/student/activity"&&t==="POST"){';
 const start=code.indexOf(submitStart),end=code.indexOf(activityStart,start);
 if(start<0||end<0||code.indexOf(submitStart,start+1)!==-1||code.indexOf(activityStart,end+1)!==-1)throw Error('server_reliability_routes_changed');
 let submit=code.slice(start,end);
 submit=once(submit,'b=await yu(u);await Ju',
  'b=await yu(u);if(await e.DB.prepare("SELECT student_id FROM classroom_submissions WHERE student_id=?").bind(l.id).first())return z(await L6(e,l));await Ju','submitted-receipt-before-deadline-check');
 submit=once(submit,'m.questions.length||((await e.DB.prepare(',
  '((await e.DB.prepare(','all-assigned-activities-required');
 const beforeSql='ON CONFLICT(student_id) DO NOTHING RETURNING student_id';
 const sessionGuard="AND EXISTS(SELECT 1 FROM classroom_student_sessions session WHERE session.token_hash=? AND session.student_id=? AND session.csrf=? AND session.expires_at>CAST(unixepoch('subsec')*1000 AS INTEGER)) ";
 submit=once(submit,beforeSql,sessionGuard+beforeSql,'submit-session-at-write');
 submit=once(submit,'e.CLASSROOM_ADMIN_EMAIL.trim().toLowerCase(),Date.now()).first()||await e.DB.prepare("SELECT student_id FROM classroom_submissions WHERE student_id=?").bind(l.id).first()||B(409,"assignment_closed")',
  'e.CLASSROOM_ADMIN_EMAIL.trim().toLowerCase(),Date.now(),await Y(L0(u,"__Host-nafs_student")),l.id,l.csrf).first()||(await N0(u,e,true),await e.DB.prepare("SELECT student_id FROM classroom_submissions WHERE student_id=?").bind(l.id).first())||B(409,"assignment_closed")','submit-session-bind-and-race-failure');
 code=code.slice(0,start)+submit+code.slice(end);

 const activityAt=code.indexOf(activityStart),activityEnd=code.indexOf('return z({error:"not_found"},404)',activityAt);
 if(activityEnd<0)throw Error('server_reliability_activity_end_changed');
 let activity=code.slice(activityAt,activityEnd);
 activity=once(activity,'b=await yu(u);await Ju',
  'b=await yu(u);const assigned=m.activities.find(item=>item.id===b.id&&item.mode===b.mode);assigned||B(400,"activity_not_assigned");if(await e.DB.prepare("SELECT completed_at FROM classroom_activity_completions WHERE student_id=? AND activity_id=? AND mode=?").bind(l.id,assigned.id,assigned.mode).first())return z({ok:true,reused:true});await e.DB.prepare("SELECT student_id FROM classroom_submissions WHERE student_id=?").bind(l.id).first()&&B(409,"already_submitted");await Ju','freeze-finalized-activity-evidence-and-recover-retry');
 activity=once(activity,'ON CONFLICT(student_id,activity_id) DO NOTHING',
  sessionGuard+'AND NOT EXISTS(SELECT 1 FROM classroom_submissions WHERE student_id=?) ON CONFLICT(student_id,activity_id) DO NOTHING','activity-session-and-finalization-at-write');
 activity=once(activity,'e.CLASSROOM_ADMIN_EMAIL.trim().toLowerCase(),Date.now()).run(),await e.DB.prepare',
  'e.CLASSROOM_ADMIN_EMAIL.trim().toLowerCase(),Date.now(),await Y(L0(u,"__Host-nafs_student")),l.id,l.csrf,l.id).run(),await N0(u,e,true),await e.DB.prepare','activity-session-bind-and-recheck');
 activity=once(activity,'.bind(l.id,h.id).first()||B(409,"assignment_closed")',
  '.bind(l.id,h.id).first()||(await e.DB.prepare("SELECT student_id FROM classroom_submissions WHERE student_id=?").bind(l.id).first()?B(409,"already_submitted"):B(409,"assignment_closed"))','activity-finalization-race-message');
 code=code.slice(0,activityAt)+activity+code.slice(activityEnd);
 parse(code,{ecmaVersion:'latest',sourceType:'module'});
 return {code,manifest:{version:'student-finalization-v2',inputSha256:sha(source),outputSha256:sha(code),allAssignedActivitiesRequired:true,submissionRetryRestoresReceipt:true,finalizedActivityEvidenceImmutable:true,sessionRecheckedAtWrite:true,studentCsrfAtWrite:true,studentSessionDatabaseClockAtWrite:true,archivedLinkPolicyUnchanged:true}};
}
