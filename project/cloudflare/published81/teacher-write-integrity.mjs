import {parse} from 'acorn';
import {createHash} from 'node:crypto';
import {schoolTeacherAccessWhere,schoolTeacherExpiration} from './plans-api.js';
import {teacherAccessExpiration} from './teacher-access-sql.mjs';
const sha=value=>createHash('sha256').update(value).digest('hex');
function once(source,before,after,label){
 if(source.split(before).length!==2)throw Error('teacher_write_boundary_changed:'+label);
 return source.replace(before,()=>after);
}
function replaceFunction(source,name,replacement){
 const node=parse(source,{sourceType:'module',ecmaVersion:'latest'}).body.find(n=>n.type==='FunctionDeclaration'&&n.id?.name===name);
 if(!node)throw Error('teacher_write_function_missing:'+name);
 return source.slice(0,node.start)+replacement+source.slice(node.end);
}
// Static source text is intentional: runtime helpers must retain their names
// when this patch module itself is bundled/minified by the build process.
const helpers=String.raw`
function schoolPlanEnabled81(env){
 return env.CLASSROOM_PLANS_ENABLED==="1"&&env.CLASSROOM_SCHOOL_ENABLED==="1";
}
function studentSchoolSql81(env){
 return schoolPlanEnabled81(env)?" OR "+${JSON.stringify(schoolTeacherAccessWhere('t.id'))}:"";
}
async function teacherWriteGuard81(request,env,teacher,options={}){
 const nowSql="CAST(unixepoch('subsec')*1000 AS INTEGER)";
 let sql="EXISTS(SELECT 1 FROM classroom_sessions write_session WHERE write_session.token_hash=? AND write_session.teacher_id=? AND write_session.csrf=? AND write_session.expires_at>"+nowSql+")";
 const values=[await Y(L0(request,"__Host-nafs_teacher")),teacher.id,teacher.csrf];
 if(options.paid){
  sql+=" AND EXISTS(SELECT 1 FROM classroom_teachers write_owner LEFT JOIN classroom_access write_access ON write_access.email=write_owner.email WHERE write_owner.id=? AND (write_owner.email=? OR "+${JSON.stringify(teacherAccessExpiration('write_owner','write_access'))}+">"+nowSql;
  values.push(teacher.id,(env.CLASSROOM_ADMIN_EMAIL||"").trim().toLowerCase());
  if(schoolPlanEnabled81(env))sql+=" OR "+${JSON.stringify(schoolTeacherAccessWhere('write_owner.id'))};
  if(options.trialAssignmentId){sql+=" OR EXISTS(SELECT 1 FROM classroom_trial_tests write_trial WHERE write_trial.teacher_id=write_owner.id AND write_trial.assignment_id=?)";values.push(options.trialAssignmentId);}
  if(options.assignmentReplay)sql+=" OR EXISTS(SELECT 1 FROM classroom_trial_tests write_trial WHERE write_trial.teacher_id=write_owner.id AND write_trial.assignment_id=a.id)";
  if(options.trialCreation)sql+=" OR NOT EXISTS(SELECT 1 FROM classroom_trial_tests write_trial WHERE write_trial.teacher_id=write_owner.id)";
  sql+="))";
 }
 return {sql,values};
}
async function assertTeacherWriteAccess81(request,env,teacher,options={}){
 const current=await Au(request,env,true);
 current.id===teacher.id||B(401,"login_required");
 if(options.paid&&!current.active){
  const trialAllowed=options.trialAssignmentId&&current.trialAssignmentId===options.trialAssignmentId||options.trialCreation&&!current.trialAssignmentId;
  trialAllowed||B(403,options.trialCreation&&current.trialAssignmentId?"free_trial_used":"subscription_required");
 }
 return current;
}
async function replayTeacherAssignment81(request,env,teacher,requestId){
 if(!requestId)return null;
 const guard=await teacherWriteGuard81(request,env,teacher,{paid:true,assignmentReplay:true});
 return Li(env,teacher.id,requestId,guard);
}
`;

/** Add statement-time authorization to teacher mutations in the generated
 * canonical kernel. Never edit the pinned recovered module on disk. */
export function patchTeacherWriteIntegrity(source){
 let code=source;
 code=once(code,'async function xg(u,e){',helpers+'\nasync function xg(u,e){','helpers');
 code=once(code,'a.expires_at AS access_until FROM classroom_sessions',teacherAccessExpiration('t','a')+' AS access_until FROM classroom_sessions','account-bound-access');
 const studentAccess='t.email=? OR x.expires_at>? OR EXISTS(SELECT 1 FROM classroom_trial_tests';
 if(code.split(studentAccess).length!==5)throw Error('teacher_write_boundary_changed:student-account-bound-access');
 code=code.replaceAll(studentAccess,()=> 't.email=? OR '+teacherAccessExpiration('t','x')+'>? OR EXISTS(SELECT 1 FROM classroom_trial_tests');
 code=once(code,'i.active=i.admin||Number(i.access_until)>Date.now();',
  'i.active=i.admin||Number(i.access_until)>Date.now();if(schoolPlanEnabled81(e)){const school=await e.DB.prepare('+JSON.stringify('SELECT '+schoolTeacherExpiration('?')+' AS until')+').bind(i.id).first();if(Number(school?.until)>Date.now()){i.active=true;i.access_until=Math.max(Number(i.access_until)||0,school.until);}}','school-seat-entitlement');
 code=replaceFunction(code,'Ju',String.raw`async function Ju(env,teacherId,assignmentId=""){
 const school=schoolPlanEnabled81(env)?${JSON.stringify(', '+schoolTeacherExpiration('t.id')+' AS school_until')}:"";
 const row=await env.DB.prepare(${JSON.stringify('SELECT t.email,'+teacherAccessExpiration('t','a')+' AS expires_at')}+school+" FROM classroom_teachers t LEFT JOIN classroom_access a ON a.email=t.email WHERE t.id=?").bind(teacherId).first();
 if(!row)return false;
 if(row.email===a4(env)||Math.max(Number(row.expires_at)||0,Number(row.school_until)||0)>Date.now())return true;
 return !!assignmentId&&!!await env.DB.prepare("SELECT 1 FROM classroom_trial_tests WHERE teacher_id=? AND assignment_id=?").bind(teacherId,assignmentId).first();
}`);
 code=once(code,'trial.assignment_id=a.id))",m=[]','trial.assignment_id=a.id)"+studentSchoolSql81(u)+")",m=[]','school-student-join');
 code=once(code,'trial.assignment_id=a.id)))",h=','trial.assignment_id=a.id)"+studentSchoolSql81(e)+"))",h=','school-student-practice-evidence');
 code=once(code,'UNION SELECT email FROM classroom_access), directory AS (',"UNION SELECT email FROM classroom_access WHERE email NOT GLOB 'teacher:*'), directory AS (",'admin-suppress-account-keys');
 code=once(code,'t.created_at,a.expires_at,COALESCE(a.updated_at,0) updated_at','t.created_at,COALESCE(bound.expires_at,a.expires_at) expires_at,COALESCE(bound.updated_at,a.updated_at,0) updated_at','admin-directory-account-grant');
 code=once(code,"CASE WHEN a.expires_at>? THEN 'active' WHEN a.expires_at>0 THEN 'expired' ELSE 'inactive' END status","CASE WHEN COALESCE(bound.expires_at,a.expires_at)>? THEN 'active' WHEN COALESCE(bound.expires_at,a.expires_at)>0 THEN 'expired' ELSE 'inactive' END status",'admin-directory-account-status');
 code=once(code,'LEFT JOIN classroom_access a ON a.email=e.email LEFT JOIN classroom_subscription_requests',"LEFT JOIN classroom_access a ON a.email=e.email LEFT JOIN classroom_access bound ON bound.email='teacher:'||t.id LEFT JOIN classroom_subscription_requests",'admin-directory-account-join');
 code=once(code,'let o=await e.DB.prepare("SELECT expires_at,updated_at FROM classroom_access WHERE email=?").bind(t).first();',
  `const accessKeySql="COALESCE((SELECT keyed.email FROM classroom_teachers account JOIN classroom_access keyed ON keyed.email='teacher:'||account.id WHERE account.email=?),?)",accessKeyRow=await e.DB.prepare("SELECT "+accessKeySql+" AS access_key,(SELECT COUNT(*) FROM classroom_teachers WHERE email=?) AS accounts").bind(t,t,t).first(),accessKey=accessKeyRow.access_key;accessKeyRow.accounts>1&&B(409,"ambiguous_access_email");let o=await e.DB.prepare("SELECT expires_at,updated_at FROM classroom_access WHERE email=?").bind(accessKey).first();`,'admin-edit-account-grant');
 code=once(code,'SELECT ?,?,?,?,?,?,? WHERE COALESCE((SELECT updated_at FROM classroom_access WHERE email=?),0)=?").bind(g,t,s.id,o?.expires_at||0,i,r,p,t,a)',
  'SELECT ?,?,?,?,?,?,? WHERE COALESCE((SELECT updated_at FROM classroom_access WHERE email=?),0)=? AND ?="+accessKeySql+" AND (SELECT COUNT(*) FROM classroom_teachers WHERE email=?)<=1").bind(g,t,s.id,o?.expires_at||0,i,r,p,accessKey,a,accessKey,t,t,t)','admin-edit-preserve-concurrent-transfer');
 code=once(code,'.bind(t,i,s.id,p,g),e.DB.prepare("DELETE FROM classroom_subscription_requests', '.bind(accessKey,i,s.id,p,g),e.DB.prepare("DELETE FROM classroom_subscription_requests','admin-edit-stable-key');
 const studentWrite='trial.assignment_id=classroom_assignments.id)))) AND EXISTS(SELECT 1 FROM classroom_student_sessions session';
 if(code.split(studentWrite).length!==3)throw Error('teacher_write_boundary_changed:school-student-finalization');
 code=code.replaceAll(studentWrite,()=> 'trial.assignment_id=classroom_assignments.id)"+studentSchoolSql81(e)+"))) AND EXISTS(SELECT 1 FROM classroom_student_sessions session');
 code=once(code,
  'return(!m||!b)&&B(400,"profile_required"),await e.DB.prepare("UPDATE classroom_teachers SET name=?,school=? WHERE id=?").bind(m,b,l.id).run(),z({ok:!0})',
  'const teacherGuard81=await teacherWriteGuard81(u,e,l);return(!m||!b)&&B(400,"profile_required"),await e.DB.prepare("UPDATE classroom_teachers SET name=?,school=? WHERE id=? AND "+teacherGuard81.sql+" RETURNING id").bind(m,b,l.id,...teacherGuard81.values).first()||(await assertTeacherWriteAccess81(u,e,l),B(409,"profile_not_saved")),z({ok:!0})','profile');
 code=once(code,'let tu=eu(16),Du=eu(18),ju={',
  'const teacherWriteOptions81={paid:true,trialCreation:!l.active},teacherGuard81=await teacherWriteGuard81(u,e,l,teacherWriteOptions81);let tu=eu(16),Du=eu(18),ju={','assignment-guard');
 code=once(code,'async function Li(u,e,s){','async function Li(u,e,s,guard){','assignment-replay-guard');
 code=once(code,'WHERE r.teacher_id=? AND r.request_id=? AND a.teacher_id=?").bind(e,s,e).first()',
  'WHERE r.teacher_id=? AND r.request_id=? AND a.teacher_id=? AND "+guard.sql).bind(e,s,e,...guard.values).first()','assignment-replay-read');
 code=once(code,'let b=await Li(e,l.id,m);if(b)return b;',
  'let b=await replayTeacherAssignment81(u,e,l,m);if(b)return b;','assignment-early-replay');
 code=once(code,
  'WHERE (SELECT COUNT(*) FROM classroom_assignments WHERE teacher_id=? AND archived=0)<100"+(q?',
  'WHERE (SELECT COUNT(*) FROM classroom_assignments WHERE teacher_id=? AND archived=0)<100 AND "+teacherGuard81.sql+(q?','assignment-write');
 code=once(code,
  '.bind(tu,l.id,Du,h,C,D,f,E,JSON.stringify(ju),L,Date.now(),l.id,...(q?',
  '.bind(tu,l.id,Du,h,C,D,f,E,JSON.stringify(ju),L,Date.now(),l.id,...teacherGuard81.values,...(q?','assignment-write-values');
 code=once(code,'try{await e.DB.batch($6)}catch{let S=await Li(e,l.id,m);if(S)return S;',
  'try{await e.DB.batch($6)}catch{let S=await replayTeacherAssignment81(u,e,l,m);if(S)return S;await assertTeacherWriteAccess81(u,e,l,teacherWriteOptions81);','assignment-failure');
 code=once(code,
  'if(d&&t==="PATCH"){let l=await Au(u,e,!0,!0),c=await g0(e,d[1],l.id),m=await yu(u);return typeof m.closed!="boolean"&&B(400,"invalid_status"),!m.closed&&c.due_at!==null&&c.due_at<Date.now()&&B(409,"deadline_passed"),await e.DB.prepare("UPDATE classroom_assignments SET closed=? WHERE id=? AND teacher_id=?").bind(m.closed?1:0,c.id,l.id).run(),z({ok:!0})}',
  'if(d&&t==="PATCH"){let l=await Au(u,e,!0,!0),c=await g0(e,d[1],l.id),m=await yu(u);const teacherWriteOptions81={paid:true,trialAssignmentId:c.id},teacherGuard81=await teacherWriteGuard81(u,e,l,teacherWriteOptions81);return typeof m.closed!="boolean"&&B(400,"invalid_status"),!m.closed&&c.due_at!==null&&c.due_at<Date.now()&&B(409,"deadline_passed"),await e.DB.prepare("UPDATE classroom_assignments SET closed=? WHERE id=? AND teacher_id=? AND "+teacherGuard81.sql+" RETURNING id").bind(m.closed?1:0,c.id,l.id,...teacherGuard81.values).first()||(await assertTeacherWriteAccess81(u,e,l,teacherWriteOptions81),B(409,"assignment_not_saved")),z({ok:!0})}','assignment-close');
 code=once(code,
  'if(g&&t==="POST"){let l=await Au(u,e,!0,!0),c=await g0(e,g[1],l.id),m=eu(8).toUpperCase();return await e.DB.prepare("SELECT id FROM classroom_students WHERE id=? AND assignment_id=?").bind(g[2],c.id).first()||B(404,"student_not_found"),await e.DB.batch([e.DB.prepare("UPDATE classroom_students SET code_hash=? WHERE id=? AND assignment_id=?").bind(await Y(m),g[2],c.id),e.DB.prepare("DELETE FROM classroom_student_sessions WHERE student_id=?").bind(g[2])]),z({code:m})}',
  'if(g&&t==="POST"){let l=await Au(u,e,!0,!0),c=await g0(e,g[1],l.id),m=eu(8).toUpperCase();await e.DB.prepare("SELECT id FROM classroom_students WHERE id=? AND assignment_id=?").bind(g[2],c.id).first()||B(404,"student_not_found");const teacherWriteOptions81={paid:true},teacherGuard81=await teacherWriteGuard81(u,e,l,teacherWriteOptions81),newCodeHash81=await Y(m),writeResult81=await e.DB.batch([e.DB.prepare("UPDATE classroom_students SET code_hash=? WHERE id=? AND assignment_id=? AND "+teacherGuard81.sql+" RETURNING id").bind(newCodeHash81,g[2],c.id,...teacherGuard81.values),e.DB.prepare("DELETE FROM classroom_student_sessions WHERE student_id=? AND EXISTS(SELECT 1 FROM classroom_students rotated_student WHERE rotated_student.id=? AND rotated_student.assignment_id=? AND rotated_student.code_hash=?)").bind(g[2],g[2],c.id,newCodeHash81)]);if(!writeResult81[0].results.length){await assertTeacherWriteAccess81(u,e,l,teacherWriteOptions81);B(409,"student_code_not_saved");}return z({code:m})}','student-code');
 // A report link is a disclosure action, so protect its write with the same
 // session and entitlement guard; later revocation does not require payment.
 code=once(code,'let r=Date.now(),A=Cg(n,i,t.includeName===!0,r),o=eu(),d=eu(16),g=r+a*864e5;',
  'const teacherWriteOptions81={paid:true},teacherGuard81=await teacherWriteGuard81(u,e,s,teacherWriteOptions81);let r=Date.now(),A=Cg(n,i,t.includeName===!0,r),o=eu(),d=eu(16),g=r+a*864e5;','report-share-guard');
 code=once(code,
  'WHERE (SELECT COUNT(*) FROM classroom_report_shares WHERE assignment_id=? AND revoked_at IS NULL AND expires_at>?)<30 RETURNING id").bind(d,n.assignment.id,s.id,await Y(o),i||null,t.includeName===!0?1:0,JSON.stringify(A),r,g,n.assignment.id,r).first()||B(409,"report_share_limit")',
  'WHERE (SELECT COUNT(*) FROM classroom_report_shares WHERE assignment_id=? AND revoked_at IS NULL AND expires_at>?)<30 AND "+teacherGuard81.sql+" RETURNING id").bind(d,n.assignment.id,s.id,await Y(o),i||null,t.includeName===!0?1:0,JSON.stringify(A),r,g,n.assignment.id,r,...teacherGuard81.values).first()||(await assertTeacherWriteAccess81(u,e,s,teacherWriteOptions81),B(409,"report_share_limit"))','report-share-write');
 code=once(code,'await Dg(e,l.id,c.id,i[2])','await Dg(e,l.id,c.id,i[2],u,l)','report-revoke-call');
 code=replaceFunction(code,'Dg',String.raw`async function Dg(env,teacherId,assignmentId,shareId,request,teacher){
 const guard=await teacherWriteGuard81(request,env,teacher);
 const row=await env.DB.prepare("UPDATE classroom_report_shares SET revoked_at=COALESCE(revoked_at,?) WHERE id=? AND teacher_id=? AND assignment_id=? AND "+guard.sql+" RETURNING id").bind(Date.now(),shareId,teacherId,assignmentId,...guard.values).first();
 if(!row){await assertTeacherWriteAccess81(request,env,teacher);B(404,"report_share_not_found");}
 return z({ok:true});
}`);
 parse(code,{sourceType:'module',ecmaVersion:'latest'});
 return {code,manifest:{version:'teacher-write-integrity-v4',inputSha256:sha(source),outputSha256:sha(code),guarded:['profile','assignment-create','assignment-replay','assignment-close','student-code-rotation','report-share-create','report-share-revoke'],sessionAndCsrfAtWrite:true,databaseClockAtWrite:true,paidEntitlementAtWrite:true,codeRotationTransactionCompletes:true,trialPolicyPreserved:true,originalModulesUnchanged:true}};
}
