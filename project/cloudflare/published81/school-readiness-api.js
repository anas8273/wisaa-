import {readClassroomAccount, assertClassroomWrite, classroomSessionWhere, classroomJsonInput, classroomDigest} from './classroom-account.mjs';
import {activePlanWhere, PLAN_DB_NOW} from './plans-api.js';
import {readinessData,cohortCode} from './school-readiness-data.js';
import {schoolPage} from './school-readiness-page.js';
import client from './school-readiness-client.js?raw';
import styles from './school-readiness.css?raw';
import portfolioClient from './school-portfolio.js?raw';
import portfolioExportClient from './school-portfolio-export.js?raw';
import portfolioStyles from './portfolio-publication.css?raw';
import {schoolPortfolioRoutes} from './portfolio-api.mjs';
import {schoolReassessments,reassessmentCsv} from './school-reassessment.js';

const prefix = '/api/classroom/school';
const page = '/school-readiness';
const idPattern = '[a-f0-9]{32}';
const idOk = value => typeof value==='string' && /^[a-f0-9]{32}$/.test(value);
const id = () => crypto.randomUUID().replaceAll('-','');
const day = 86400000;
const headers = {
 'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'no-referrer','X-Frame-Options':'SAMEORIGIN',
 'X-Robots-Tag':'noindex, nofollow, noarchive',
};
const response = (body,status=200,extra={}) => Response.json(body,{status,headers:{...headers,...extra}});
const fail = (status,code) => { throw Object.assign(new Error(code),{status,code}); };
const validGrade = grade => ['g3','g6','g9'].includes(grade);
const validSubject = subject => ['math','reading','science'].includes(subject);
const validPath = (grade,subject) => !(grade==='g3'&&subject==='science');
const ownerEmail=env=>(env.CLASSROOM_ADMIN_EMAIL||'').trim().toLowerCase();
const storedRole=role=>role==='director'?'principal':role;
const legacyReads=env=>env.CLASSROOM_LEGACY_SCHOOL_READS_ENABLED==='1';

async function body(request, allowed) {
 const parsed=await classroomJsonInput(request,4096);
 if (Object.keys(parsed).some(key=>!allowed.includes(key))) fail(400,'invalid_school_input');
 return parsed;
}

function text(value,max,{empty=false}={}) {
 if (typeof value!=='string') fail(400,'invalid_school_input');
 const cleaned=value.trim();
 if (cleaned.length>max || (!empty&&!cleaned) || /[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(cleaned)) fail(400,'invalid_school_input');
 return cleaned;
}

function grant(schoolExpression) {
 return `EXISTS(SELECT 1 FROM classroom_plans school_plan WHERE school_plan.scope_type='school'
   AND school_plan.scope_id=${schoolExpression} AND ${activePlanWhere('school_plan')})`;
}

function access(account,schoolId,role='',{active=true}={}) {
 const session=classroomSessionWhere(account);
 const member=`EXISTS(SELECT 1 FROM nafs_school_members actor
   WHERE actor.school_id=? AND actor.teacher_id=? AND actor.active=1${role?' AND actor.role=?':''})`;
 return {
  sql:session.sql+' AND '+member+(active?' AND '+grant('?'):''),
  values:[...session.values,schoolId,account.teacher.id,...(role?[storedRole(role)]:[]),...(active?[schoolId]:[])],
 };
}

function owner(account,env) {
 if (!account.teacher.admin) fail(403,'school_owner_required');
 const session=classroomSessionWhere(account);
 return {
  sql:session.sql+' AND EXISTS(SELECT 1 FROM classroom_teachers actor WHERE actor.id=? AND actor.email=?)',
  values:[...session.values,account.teacher.id,ownerEmail(env)],
 };
}

async function requireAccess(db,account,schoolId,role,options) {
 const guard=access(account,schoolId,role,options);
 if (!await db.prepare('SELECT 1 allowed WHERE '+guard.sql).bind(...guard.values).first()) fail(403,'school_access_required');
 return guard;
}

async function reportAccess(db,account,env,schoolId) {
 if(!legacyReads(env))return requireAccess(db,account,schoolId,'director');
 const member=access(account,schoolId,'director',{active:false});
 const noPlan="NOT EXISTS(SELECT 1 FROM classroom_plans legacy_plan WHERE legacy_plan.scope_type='school' AND legacy_plan.scope_id=?)";
 const guard={sql:member.sql+' AND ('+grant('?')+' OR '+noPlan+')',values:[...member.values,schoolId,schoolId]};
 if(!await db.prepare('SELECT 1 allowed WHERE '+guard.sql).bind(...guard.values).first())fail(403,'school_access_required');
 return guard;
}

async function context(db,account,env) {
 const session=classroomSessionWhere(account);
 const memberships=(await db.prepare(`
  SELECT school.id,school.name,CASE WHEN member.role='principal' THEN 'director' ELSE member.role END role,
         member.auto_share autoShare,plan.seats,
         CASE WHEN ${activePlanWhere('plan')} THEN 1 ELSE 0 END active,
         CASE WHEN ?=1 AND member.role='principal' AND plan.scope_id IS NULL THEN 1 ELSE 0 END legacyReadable
  FROM nafs_school_members member JOIN nafs_schools school ON school.id=member.school_id
  LEFT JOIN classroom_plans plan ON plan.scope_type='school' AND plan.scope_id=school.id
  WHERE member.teacher_id=? AND member.active=1 AND ${session.sql}
  ORDER BY school.name,school.id LIMIT 40
 `).bind(legacyReads(env)?1:0,account.teacher.id,...session.values).all()).results;
 let managed=[];
 if (account.teacher.admin) {
  const guard=owner(account,env);
  managed=(await db.prepare(`
   SELECT school.id,school.name,plan.seats,
          CASE WHEN ${activePlanWhere('plan')} THEN 1 ELSE 0 END active
   FROM nafs_schools school
   LEFT JOIN classroom_plans plan ON plan.scope_type='school' AND plan.scope_id=school.id
   WHERE ${guard.sql} ORDER BY school.created_at DESC,school.id LIMIT 100
  `).bind(...guard.values).all()).results;
 }
 const invitations=(await db.prepare(`
  SELECT invitation.id,school.name,CASE WHEN invitation.role='principal' THEN 'director' ELSE invitation.role END role,
         invitation.expires_at expiresAt
  FROM nafs_school_invites invitation JOIN nafs_schools school ON school.id=invitation.school_id
  WHERE invitation.email=? AND invitation.accepted_at IS NULL AND invitation.revoked_at IS NULL
    AND invitation.expires_at>${PLAN_DB_NOW} AND ${grant('school.id')}
    AND ${validIssuer('invitation')} AND ${session.sql}
    AND NOT EXISTS(SELECT 1 FROM nafs_school_members active_member WHERE active_member.teacher_id=? AND active_member.active=1)
  ORDER BY invitation.created_at DESC LIMIT 25
 `).bind(account.teacher.email,ownerEmail(env),...session.values,account.teacher.id).all()).results;
 return response({
  csrf:account.csrf,teacherId:account.teacher.id,platformAdmin:account.teacher.admin===true,schools:memberships,managed,invitations,
  ...(env.NAFS_REVIEW81_PRIVATE==='1'?{inviteAddress:account.teacher.email}:{}),
 });
}

async function createSchool(db,request,account,env) {
 const guard=owner(account,env);
 const input=await body(request,['id','name']);
 if (!idOk(input.id)) fail(400,'invalid_school_input');
 const name=text(input.name,100);
 const [created]=await db.batch([
  db.prepare(`
   INSERT INTO nafs_schools(id,name,created_by,created_at)
   SELECT ?,?,?,${PLAN_DB_NOW} WHERE ${guard.sql}
   ON CONFLICT(id) DO NOTHING RETURNING id
  `).bind(input.id,name,account.teacher.id,...guard.values),
  db.prepare(`
   INSERT INTO nafs_school_audit(id,school_id,actor_id,action,target_id,created_at)
   SELECT school.id,school.id,school.created_by,'school_created',NULL,school.created_at FROM nafs_schools school
   WHERE school.id=? AND school.created_by=? AND school.name=? AND ${guard.sql}
   ON CONFLICT(id) DO NOTHING
  `).bind(input.id,account.teacher.id,name,...guard.values),
 ]);
 if (created.results.length) return response({id:input.id},201);
 const existing=await db.prepare('SELECT id,name FROM nafs_schools WHERE id=? AND '+guard.sql).bind(input.id,...guard.values).first();
 if (existing?.name===name) return response({id:existing.id,reused:true});
 if (existing) fail(409,'school_create_conflict');
 fail(403,'school_owner_required');
}

function capacity(schoolExpression,roleExpression) {
 return `((${roleExpression}='principal' AND NOT EXISTS (
    SELECT 1 FROM nafs_school_members current_director WHERE current_director.school_id=${schoolExpression}
      AND current_director.role='principal' AND current_director.active=1
  )) OR (${roleExpression}='teacher' AND (SELECT COUNT(*) FROM nafs_school_members current_teacher
    WHERE current_teacher.school_id=${schoolExpression} AND current_teacher.role='teacher' AND current_teacher.active=1
  ) < (SELECT school_capacity.seats FROM classroom_plans school_capacity
    WHERE school_capacity.scope_type='school' AND school_capacity.scope_id=${schoolExpression}
      AND ${activePlanWhere('school_capacity')})))`;
}

function validIssuer(alias) {
 return `(EXISTS(SELECT 1 FROM classroom_teachers issuer
   WHERE issuer.id=${alias}.created_by AND issuer.email=?)
 OR (${alias}.role='teacher' AND EXISTS(SELECT 1 FROM nafs_school_members issuer
   WHERE issuer.teacher_id=${alias}.created_by AND issuer.school_id=${alias}.school_id
     AND issuer.role='principal' AND issuer.active=1)))`;
}

async function invite(db,request,account,env,schoolId) {
 const input=await body(request,['role','email']);
 const {role}=input;
 if (!['director','teacher'].includes(role)) fail(400,'invalid_school_input');
 const email=text(input.email,254).toLowerCase();
 if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400,'invalid_school_input');
 const guard=role==='director'?owner(account,env):await requireAccess(db,account,schoolId,'director');
 const inviteId=id(),roleInDb=storedRole(role);
 const [created]=await db.batch([
  db.prepare(`
   INSERT INTO nafs_school_invites(id,school_id,email,role,created_by,created_at,expires_at)
   SELECT ?,school.id,?,?,?,${PLAN_DB_NOW},${PLAN_DB_NOW}+? FROM nafs_schools school
   WHERE school.id=? AND ${guard.sql} AND ${grant('school.id')} AND ${capacity('school.id','?')}
     AND NOT EXISTS(SELECT 1 FROM nafs_school_members active_member
       JOIN classroom_teachers invited_teacher ON invited_teacher.id=active_member.teacher_id
       WHERE invited_teacher.email=? AND active_member.active=1)
     AND NOT EXISTS(SELECT 1 FROM nafs_school_invites prior
       WHERE prior.school_id=school.id AND prior.email=? AND prior.accepted_at IS NULL
         AND prior.revoked_at IS NULL AND prior.expires_at>${PLAN_DB_NOW})
     AND (SELECT COUNT(*) FROM nafs_school_invites outstanding
       WHERE outstanding.school_id=school.id AND outstanding.accepted_at IS NULL AND outstanding.revoked_at IS NULL
         AND outstanding.expires_at>${PLAN_DB_NOW})<10
   RETURNING id,expires_at expiresAt
  `).bind(inviteId,email,roleInDb,account.teacher.id,day,schoolId,...guard.values,roleInDb,roleInDb,email,email),
  db.prepare(`
   INSERT INTO nafs_school_audit(id,school_id,actor_id,action,target_id,created_at)
   SELECT ?,school_id,created_by,'invite_created',id,${PLAN_DB_NOW} FROM nafs_school_invites WHERE id=?
  `).bind(id(),inviteId),
 ]);
 if (created.results.length) return response(created.results[0],201);
 const existing=await db.prepare(`
  SELECT invitation.id,invitation.expires_at expiresAt FROM nafs_school_invites invitation
  WHERE invitation.school_id=? AND invitation.email=? AND invitation.role=? AND invitation.accepted_at IS NULL
    AND invitation.revoked_at IS NULL AND invitation.expires_at>${PLAN_DB_NOW}
    AND ${grant('invitation.school_id')} AND ${guard.sql}
 `).bind(schoolId,email,roleInDb,...guard.values).first();
 if (existing) return response({...existing,reused:true});
 fail(409,'school_invite_unavailable');
}

async function join(db,request,account,env) {
 const input=await body(request,['id']);
 if (!idOk(input.id)) fail(400,'invalid_school_invite');
 const nonce=id();
 const session=classroomSessionWhere(account);
 const [claim]=await db.batch([
  db.prepare(`
   UPDATE nafs_school_invites AS invite SET acceptance_nonce=?,accepted_by=?,accepted_at=${PLAN_DB_NOW}
   WHERE invite.id=? AND invite.email=? AND invite.accepted_at IS NULL AND invite.revoked_at IS NULL
     AND invite.expires_at>${PLAN_DB_NOW} AND ${validIssuer('invite')}
     AND ${session.sql} AND ${grant('invite.school_id')} AND ${capacity('invite.school_id','invite.role')}
     AND NOT EXISTS(SELECT 1 FROM nafs_school_members current_member WHERE current_member.teacher_id=? AND current_member.active=1)
   RETURNING school_id schoolId,CASE WHEN role='principal' THEN 'director' ELSE role END role
  `).bind(nonce,account.teacher.id,input.id,account.teacher.email,ownerEmail(env),...session.values,account.teacher.id),
  db.prepare(`
   DELETE FROM nafs_school_assignments WHERE shared_by=?
   AND EXISTS(SELECT 1 FROM nafs_school_invites WHERE id=? AND acceptance_nonce=?)
  `).bind(account.teacher.id,input.id,nonce),
  db.prepare(`
   INSERT INTO nafs_school_members(teacher_id,school_id,role,active,consented_at,auto_share)
   SELECT ?,invite.school_id,invite.role,1,invite.accepted_at,0 FROM nafs_school_invites invite
   WHERE invite.id=? AND invite.acceptance_nonce=?
   ON CONFLICT(teacher_id) DO UPDATE SET school_id=excluded.school_id,role=excluded.role,active=1,
     consented_at=excluded.consented_at,auto_share=0
  `).bind(account.teacher.id,input.id,nonce),
  db.prepare(`
   INSERT INTO nafs_school_audit(id,school_id,actor_id,action,target_id,created_at)
   SELECT ?,invite.school_id,?,'member_joined',?,${PLAN_DB_NOW} FROM nafs_school_invites invite
   WHERE invite.id=? AND invite.acceptance_nonce=?
  `).bind(id(),account.teacher.id,account.teacher.id,input.id,nonce),
 ]);
 if (!claim.results.length) fail(409,'school_invite_unavailable');
 return response(claim.results[0],201);
}

async function memberGuard(db,account,env,schoolId) {
 if (account.teacher.admin) return owner(account,env);
 return requireAccess(db,account,schoolId,'director',{active:false});
}

async function members(db,account,env,schoolId) {
 const guard=await memberGuard(db,account,env,schoolId);
 const {results}=await db.prepare(`
  SELECT member.teacher_id id,CASE WHEN member.role='principal' THEN 'director' ELSE member.role END role,
         member.consented_at joinedAt,teacher.name
  FROM nafs_school_members member JOIN classroom_teachers teacher ON teacher.id=member.teacher_id
  WHERE member.school_id=? AND member.active=1 AND ${guard.sql}
  ORDER BY member.role,teacher.name,member.teacher_id
 `).bind(schoolId,...guard.values).all();
 return response({members:results});
}

async function revoke(db,account,env,schoolId,memberId,{self=false}={}) {
 const guard=self?await requireAccess(db,account,schoolId,'teacher',{active:false}):await memberGuard(db,account,env,schoolId);
 const event=id();
 const [audit]=await db.batch([
  db.prepare(`
   INSERT INTO nafs_school_audit(id,school_id,actor_id,action,target_id,created_at)
   SELECT ?,member.school_id,?,?,member.teacher_id,${PLAN_DB_NOW}
   FROM nafs_school_members member
   WHERE member.school_id=? AND member.teacher_id=? AND member.active=1
     AND (member.role='teacher' OR ?=1) AND ${guard.sql}
   RETURNING id
  `).bind(event,account.teacher.id,self?'member_left':'member_revoked',schoolId,memberId,account.teacher.admin?1:0,...guard.values),
  db.prepare(`
   UPDATE nafs_school_members AS member SET active=0,auto_share=0
   WHERE member.school_id=? AND member.teacher_id=? AND EXISTS(SELECT 1 FROM nafs_school_audit WHERE id=?)
  `).bind(schoolId,memberId,event),
  db.prepare(`
   DELETE FROM nafs_school_assignments WHERE school_id=? AND shared_by=?
   AND EXISTS(SELECT 1 FROM nafs_school_audit WHERE id=?)
  `).bind(schoolId,memberId,event),
 ]);
 if (!audit.results.length) fail(404,'school_member_not_found');
 return response({ok:true});
}

async function assignments(db,account,schoolId) {
 const guard=await requireAccess(db,account,schoolId,'teacher',{active:false});
 const {results}=await db.prepare(`
  SELECT assignment.id,assignment.title,assignment.class_name className,assignment.grade,assignment.subject,
         CASE WHEN share.assignment_id IS NULL THEN 0 ELSE 1 END shared
  FROM classroom_assignments assignment
  LEFT JOIN nafs_school_assignments share ON share.assignment_id=assignment.id AND share.school_id=?
  WHERE assignment.teacher_id=? AND assignment.kind='test' AND (assignment.archived=0 OR share.assignment_id IS NOT NULL)
    AND ${guard.sql} AND (share.assignment_id IS NOT NULL OR ${grant('?')})
  ORDER BY assignment.created_at DESC,assignment.id LIMIT 100
 `).bind(schoolId,account.teacher.id,...guard.values,schoolId).all();
 const visible=await Promise.all(results.map(async row=>({
  ...row,cohort:row.shared?await cohortCode(schoolId,row.id):null,
 })));
 return response({assignments:visible});
}

async function shareAssignment(db,request,account,schoolId,assignmentId) {
 const {shared}=await body(request,['shared']);
 if (typeof shared!=='boolean') fail(400,'invalid_school_input');
 const guard=await requireAccess(db,account,schoolId,'teacher',{active:shared});
 const event=id();
 const [audit]=await db.batch([
  db.prepare(`
   INSERT INTO nafs_school_audit(id,school_id,actor_id,action,target_id,created_at)
   SELECT ?,?,?,?,assignment.id,${PLAN_DB_NOW} FROM classroom_assignments assignment
   WHERE assignment.id=? AND assignment.teacher_id=? AND assignment.kind='test'
     AND (assignment.archived=0 OR ?=0) AND ${guard.sql}
     AND ${shared?'NOT ':''}EXISTS(SELECT 1 FROM nafs_school_assignments previous_share
       WHERE previous_share.school_id=? AND previous_share.assignment_id=assignment.id)
   RETURNING id
  `).bind(event,schoolId,account.teacher.id,shared?'assessment_shared':'assessment_unshared',assignmentId,account.teacher.id,shared?1:0,...guard.values,schoolId),
  shared?db.prepare(`
   INSERT INTO nafs_school_assignments(school_id,assignment_id,shared_by,created_at)
   SELECT event.school_id,event.target_id,event.actor_id,event.created_at FROM nafs_school_audit event WHERE event.id=?
   ON CONFLICT(assignment_id) DO UPDATE SET school_id=excluded.school_id,shared_by=excluded.shared_by,created_at=excluded.created_at
  `).bind(event):db.prepare(`
   DELETE FROM nafs_school_assignments AS share WHERE share.school_id=? AND share.assignment_id=?
   AND EXISTS(SELECT 1 FROM nafs_school_audit WHERE id=?)
  `).bind(schoolId,assignmentId,event),
 ]);
 const row=await db.prepare(`
  SELECT share.assignment_id shared FROM classroom_assignments assignment
  LEFT JOIN nafs_school_assignments share ON share.assignment_id=assignment.id AND share.school_id=?
  WHERE assignment.id=? AND assignment.teacher_id=? AND assignment.kind='test' AND ${guard.sql}
 `).bind(schoolId,assignmentId,account.teacher.id,...guard.values).first();
 if (!row) fail(404,'school_assessment_not_found');
 if (Boolean(row.shared)!==shared) fail(409,'school_assessment_changed');
 return response({ok:true,cohort:shared?await cohortCode(schoolId,assignmentId):null,reused:!audit.results.length});
}

async function preference(db,request,account,schoolId) {
 const {autoShare}=await body(request,['autoShare']);
 if (typeof autoShare!=='boolean') fail(400,'invalid_school_input');
 const guard=await requireAccess(db,account,schoolId,'teacher',{active:autoShare});
 const result=await db.prepare(`
  UPDATE nafs_school_members SET auto_share=?
  WHERE school_id=? AND teacher_id=? AND ${guard.sql} RETURNING auto_share
 `).bind(autoShare?1:0,schoolId,account.teacher.id,...guard.values).first();
 if (!result) fail(403,'school_access_required');
 return response({autoShare:Boolean(result.auto_share)});
}

async function report(db,account,env,schoolId,url) {
 const grade=url.searchParams.get('grade')||'',subject=url.searchParams.get('subject')||'';
 const days=Number(url.searchParams.get('days')||90);
 if ((grade&&!validGrade(grade)) || (subject&&!validSubject(subject)) || !validPath(grade,subject) || ![30,90,180].includes(days)) fail(400,'invalid_school_filter');
 const guard=await reportAccess(db,account,env,schoolId);
 const data=await readinessData(db,schoolId,{grade,subject,since:Date.now()-days*day},guard);
 return response({...data,days});
}

function comparisonFilters(url) {
 const values=url.searchParams;
 const grade=values.get('grade')||'',subject=values.get('subject')||'',kind=values.get('kind')||'',teacher=values.get('teacher')||'';
 const from=values.get('from')||'',to=values.get('to')||'';
 if((grade&&!validGrade(grade))||(subject&&!validSubject(subject))||!validPath(grade,subject)||
  (kind&&!['test','practice'].includes(kind))||(teacher&&!idOk(teacher)))fail(400,'invalid_school_filter');
 const parseDate=value=>{
  const milliseconds=Date.parse(value+'T00:00:00+03:00');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(milliseconds)||
   new Date(milliseconds+3*3600000).toISOString().slice(0,10)!==value)fail(400,'invalid_date');
  return milliseconds;
 };
 const days=values.has('days')?Number(values.get('days')):null;
 if(days!==null&&(![30,90,180].includes(days)||from||to))fail(400,'invalid_school_filter');
 const start=from?parseDate(from):days===null?null:Date.now()-days*day;
 const end=to?parseDate(to)+day:null;
 if(start!==null&&end!==null&&start>=end)fail(400,'invalid_date');
 const filters=[['a.grade=?',grade],['a.subject=?',subject],['a.kind=?',kind],['a.teacher_id=?',teacher]].filter(([,value])=>value);
 if(start!==null)filters.push(['a.created_at>=?',start]);
 if(end!==null)filters.push(['a.created_at<?',end]);
 return {sql:filters.map(([sql])=>' AND '+sql).join(''),params:filters.map(([,value])=>value),
  description:{from:from||(start===null?'':new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh'}).format(new Date(start))),to,grade,subject}};
}

async function reassessments(db,account,env,schoolId,url,{legacy=false,calculate}={}) {
 if(typeof calculate!=='function')fail(503,'school_unavailable');
 const guard=legacy&&!legacyReads(env)
  ? await requireAccess(db,account,schoolId,'director',{active:false})
  : await reportAccess(db,account,env,schoolId);
 const school=await db.prepare('SELECT id,name FROM nafs_schools WHERE id=?').bind(schoolId).first();
 if(!school)fail(404,'school_not_found');
 const filters=comparisonFilters(url),followup=url.searchParams.get('followup');
 const pageNumber=Number(url.searchParams.get('page')||1);
 if(followup!==null&&!idOk(followup))fail(400,'invalid_school_filter');
 if(!Number.isSafeInteger(pageNumber)||pageNumber<1||pageNumber>10000)fail(400,'invalid_page');
 const result=await schoolReassessments({env,school,filters,guardSql:guard.sql,guardArgs:guard.values,
  followup,page:pageNumber,calculate});
 if(!result)fail(404,'comparison_not_available');
 if(followup&&url.searchParams.get('format')==='csv')return new Response(reassessmentCsv({school,filters,report:result}),{
  headers:{...headers,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="nafes-reassessment.csv"'},
 });
 return response(result);
}

const taskFields = `
 task.id,task.grade,task.subject,task.domain,task.skill,task.action,task.due_at dueAt,
 task.state,task.baseline_correct baselineCorrect,task.baseline_opportunities baselineOpportunities,task.baseline_days baselineDays,
 task.evidence_correct evidenceCorrect,task.evidence_opportunities evidenceOpportunities,
 task.evidence_learners evidenceLearners,task.updated_at updatedAt,
 CASE WHEN assignee.active=1 THEN teacher.name ELSE NULL END assignee
`;

const MIN_GROWTH_OPPORTUNITIES = 10;

export function computeTaskGrowth(task) {
 const bOpp = Number(task.baselineOpportunities) || 0;
 const bCor = Number(task.baselineCorrect) || 0;
 if (task.state !== 'done' || !Number.isInteger(task.evidenceOpportunities) || !Number.isInteger(task.evidenceCorrect)) {
  return {
   eligible: false,
   smallSample: bOpp > 0 && bOpp < MIN_GROWTH_OPPORTUNITIES,
   baselineRate: bOpp >= MIN_GROWTH_OPPORTUNITIES ? Math.round((bCor * 1000) / bOpp) / 10 : null,
   evidenceRate: null,
   deltaPoints: null,
   direction: 'pending',
  };
 }
 const eOpp = Number(task.evidenceOpportunities) || 0;
 const eCor = Number(task.evidenceCorrect) || 0;
 if (bOpp < MIN_GROWTH_OPPORTUNITIES || eOpp < MIN_GROWTH_OPPORTUNITIES) {
  return {
   eligible: false,
   smallSample: true,
   baselineRate: null,
   evidenceRate: null,
   deltaPoints: null,
   direction: 'small_sample',
  };
 }
 const baselineRate = Math.round((bCor * 1000) / bOpp) / 10;
 const evidenceRate = Math.round((eCor * 1000) / eOpp) / 10;
 const deltaPoints = Math.round((evidenceRate - baselineRate) * 10) / 10;
 const direction = deltaPoints >= 3 ? 'improved' : deltaPoints <= -3 ? 'declined' : 'steady';
 return {eligible: true, smallSample: false, baselineRate, evidenceRate, deltaPoints, direction};
}

export function summarizeTaskGrowth(tasksList) {
 const summary = {
  completedCount: 0,
  eligibleCount: 0,
  smallSampleCount: 0,
  improvedCount: 0,
  steadyCount: 0,
  declinedCount: 0,
  disclaimer: 'مؤشر تدريب صفي داخلي لمتابعة التحسن؛ لا يمثل نتيجة اختبار نافس الوطني.',
 };
 for (const task of tasksList) {
  if (task.state !== 'done') continue;
  summary.completedCount++;
  const g = task.growth || computeTaskGrowth(task);
  if (g.smallSample) { summary.smallSampleCount++; continue; }
  if (!g.eligible) continue;
  summary.eligibleCount++;
  if (g.direction === 'improved') summary.improvedCount++;
  else if (g.direction === 'declined') summary.declinedCount++;
  else summary.steadyCount++;
 }
 return summary;
}

async function tasks(db,account,schoolId) {
 const guard=await requireAccess(db,account,schoolId);
 const {results}=await db.prepare(`
  SELECT ${taskFields}
  FROM nafs_school_tasks task
  JOIN classroom_teachers teacher ON teacher.id=task.assignee_id
  LEFT JOIN nafs_school_members assignee ON assignee.teacher_id=task.assignee_id AND assignee.school_id=task.school_id
  JOIN nafs_school_members actor ON actor.school_id=task.school_id AND actor.teacher_id=? AND actor.active=1
  WHERE task.school_id=? AND (actor.role='principal' OR actor.teacher_id=task.assignee_id) AND ${guard.sql}
  ORDER BY task.due_at,task.id LIMIT 100
 `).bind(account.teacher.id,schoolId,...guard.values).all();
 const enriched = results.map(row => ({...row, growth: computeTaskGrowth(row)}));
 return response({tasks: enriched, growthSummary: summarizeTaskGrowth(enriched)});
}

async function createTask(db,request,account,schoolId) {
 const guard=await requireAccess(db,account,schoolId,'director');
 const input=await body(request,['id','assigneeId','grade','subject','domain','skill','action','dueAt','days']);
 if (!idOk(input.id) || !idOk(input.assigneeId) || !validGrade(input.grade) || !validSubject(input.subject) || !validPath(input.grade,input.subject) ||
     ![30,90,180].includes(input.days) || !Number.isSafeInteger(input.dueAt) ||
     input.dueAt<=Date.now() || input.dueAt>Date.now()+180*day) fail(400,'invalid_school_input');
 const domain=text(input.domain,160,{empty:true}),skill=text(input.skill,240),action=text(input.action,600);
 const prior=await db.prepare(`
  SELECT id,assignee_id assigneeId,grade,subject,domain,skill,action,due_at dueAt,baseline_days days
  FROM nafs_school_tasks WHERE id=? AND school_id=? AND ${guard.sql}
 `).bind(input.id,schoolId,...guard.values).first();
 if (prior) {
  if (['assigneeId','grade','subject','dueAt','days'].every(field=>prior[field]===input[field]) &&
      prior.domain===domain && prior.skill===skill && prior.action===action) return response({id:prior.id,reused:true});
  fail(409,'school_task_changed');
 }
 const report=await readinessData(db,schoolId,{grade:input.grade,subject:input.subject,since:Date.now()-input.days*day},guard);
 const baseline=report.skills.find(row=>(row.domain??'')===domain&&row.skill===skill);
 if (!baseline?.opportunities) fail(409,'school_skill_not_measured');
 const event=id();
 const [audit]=await db.batch([
  db.prepare(`
   INSERT INTO nafs_school_audit(id,school_id,actor_id,action,target_id,created_at)
   SELECT ?,member.school_id,?,'task_created',?,${PLAN_DB_NOW}
   FROM nafs_school_members member WHERE member.teacher_id=? AND member.school_id=?
   AND member.role='teacher' AND member.active=1 AND ${guard.sql}
   AND NOT EXISTS(SELECT 1 FROM nafs_school_tasks task WHERE task.id=?)
   RETURNING id
  `).bind(event,account.teacher.id,input.id,input.assigneeId,schoolId,...guard.values,input.id),
  db.prepare(`
   INSERT INTO nafs_school_tasks(id,school_id,assignee_id,grade,subject,domain,skill,
     baseline_correct,baseline_opportunities,baseline_days,action,due_at,state,created_at,updated_at)
   SELECT event.target_id,event.school_id,?,?,?,?,?,?,?,?,?,?,'planned',event.created_at,event.created_at
   FROM nafs_school_audit event WHERE event.id=?
  `).bind(input.assigneeId,input.grade,input.subject,domain,skill,baseline.correct,baseline.opportunities,input.days,action,input.dueAt,event),
 ]);
 if (!audit.results.length) fail(409,'school_task_changed');
 return response({id:input.id},201);
}

async function updateTask(db,request,account,schoolId,taskId) {
 const guard=await requireAccess(db,account,schoolId);
 const input=await body(request,['expectedUpdatedAt','state','evidence']);
 if (!Number.isSafeInteger(input.expectedUpdatedAt) || !['planned','in_progress','done'].includes(input.state)) fail(400,'invalid_school_input');
 let correct=null,opportunities=null,learners=null;
 if (input.state==='done') {
  const evidence=input.evidence;
  if (!evidence || typeof evidence!=='object' || Array.isArray(evidence) ||
      Object.keys(evidence).some(key=>!['correct','opportunities','learners'].includes(key))) fail(400,'school_evidence_required');
  ({correct,opportunities,learners}=evidence);
  if (![correct,opportunities,learners].every(Number.isSafeInteger) || learners<5 || learners>5000 ||
      opportunities<learners || opportunities>300000 || correct<0 || correct>opportunities) fail(400,'school_evidence_required');
 } else if (input.evidence!==undefined) fail(400,'invalid_school_input');
 const event=id();
 const [audit]=await db.batch([
  db.prepare(`
   INSERT INTO nafs_school_audit(id,school_id,actor_id,action,target_id,created_at)
   SELECT ?,task.school_id,?,'task_updated',task.id,MAX(${PLAN_DB_NOW},task.updated_at+1)
   FROM nafs_school_tasks task
   JOIN nafs_school_members actor ON actor.school_id=task.school_id AND actor.teacher_id=? AND actor.active=1
   WHERE task.school_id=? AND task.id=? AND task.updated_at=?
     AND (actor.role='principal' OR actor.teacher_id=task.assignee_id) AND ${guard.sql}
   RETURNING created_at updatedAt
  `).bind(event,account.teacher.id,account.teacher.id,schoolId,taskId,input.expectedUpdatedAt,...guard.values),
  db.prepare(`
   UPDATE nafs_school_tasks SET state=?,evidence_correct=?,evidence_opportunities=?,evidence_learners=?,
     updated_at=(SELECT created_at FROM nafs_school_audit WHERE id=?)
   WHERE id=? AND school_id=? AND EXISTS(SELECT 1 FROM nafs_school_audit WHERE id=?)
  `).bind(input.state,correct,opportunities,learners,event,taskId,schoolId,event),
 ]);
 if (!audit.results.length) fail(409,'school_task_changed');
 return response({ok:true,updatedAt:audit.results[0].updatedAt});
}

async function history(db,account,schoolId) {
 const guard=await requireAccess(db,account,schoolId,'director');
 const {results}=await db.prepare(`
  SELECT event.action,event.created_at occurredAt
  FROM nafs_school_audit event WHERE event.school_id=? AND ${guard.sql}
  ORDER BY event.created_at DESC,event.id LIMIT 50
 `).bind(schoolId,...guard.values).all();
 return response({events:results});
}

const actionRoutes={
 'GET members':members,
 'GET assignments':(db,account,_env,school)=>assignments(db,account,school),
 'GET report':(db,account,env,school,_id,url)=>report(db,account,env,school,url),
 'GET reassessments':(db,account,env,school,_id,url,_request,calculate)=>reassessments(db,account,env,school,url,{calculate}),
 'POST invites':(db,account,env,school,_id,_url,request)=>invite(db,request,account,env,school),
 'DELETE members/id':(db,account,env,school,member)=>revoke(db,account,env,school,member),
 'DELETE membership':(db,account,env,school)=>revoke(db,account,env,school,account.teacher.id,{self:true}),
 'PUT assignments/id':(db,account,_env,school,assignment,_url,request)=>shareAssignment(db,request,account,school,assignment),
 'PUT preference':(db,account,_env,school,_id,_url,request)=>preference(db,request,account,school),
 'GET tasks':(db,account,_env,school)=>tasks(db,account,school),
 'POST tasks':(db,account,_env,school,_id,_url,request)=>createTask(db,request,account,school),
 'PATCH tasks/id':(db,account,_env,school,taskId,_url,request)=>updateTask(db,request,account,school,taskId),
 'GET history':(db,account,_env,school)=>history(db,account,school),
 ...schoolPortfolioRoutes({requireAccess,response,fail}),
};
const pattern=new RegExp('^'+prefix+'/schools/('+idPattern+')/(members|membership|invites|assignments|report|reassessments|tasks|history|preference|portfolio)(?:/('+idPattern+'))?$');

async function limit(db,teacherId,write) {
 const bucket=Math.floor(Date.now()/60000);
 const key=await classroomDigest('school-readiness|'+teacherId+'|'+(write?'write':'read')+'|'+bucket);
 const row=await db.prepare(`
  INSERT INTO classroom_limits(key,count,expires_at) VALUES (?,1,?)
  ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count
 `).bind(key,(bucket+2)*60).first();
 if (row.count>(write?30:180)) fail(429,'too_many_attempts');
}

export async function routeSchoolReadiness(request,env,ctx,{previous,filterClient,schoolMatchedComparison,portfolioMockKey}) {
 const url=new URL(request.url),path=url.pathname;
 const filterRoute=path==='/school-report-filters.js';
 const portfolioJsRoute=path==='/school-portfolio.js';
 const portfolioExportRoute=path==='/school-portfolio-export.js';
 const portfolioCssRoute=path==='/portfolio-publication.css';
 const pageRoute=filterRoute||portfolioJsRoute||portfolioExportRoute||portfolioCssRoute||[page,page+'.html',page+'.js',page+'.css'].includes(path);
 const enabled=env.CLASSROOM_SCHOOL_ENABLED==='1'&&env.CLASSROOM_PLANS_ENABLED==='1';
 const legacyComparison=path==='/api/school/reassessments';
 if (enabled) {
  if (!legacyComparison&&(path==='/api/school'||path.startsWith('/api/school/'))) return response({error:'school_route_moved',path:prefix},410);
  if (['/easy-school','/easy-school.html','/easy-school/'].includes(path) && ['GET','HEAD'].includes(request.method)) {
   return new Response(null,{status:302,headers:{...headers,Location:page}});
  }
 }
 if (!legacyComparison&&!pageRoute && path!==prefix && !path.startsWith(prefix+'/')) return null;
 if (!enabled&&!legacyComparison) return response({error:'school_feature_disabled'},404);
 if (pageRoute) {
  if (!['GET','HEAD'].includes(request.method)) return response({error:'method_not_allowed'},405,{Allow:'GET, HEAD'});
  if (filterRoute&&!filterClient) return response({error:'school_route_not_found'},404);
  if (filterRoute) return new Response(request.method==='HEAD'?null:filterClient,{headers:{...headers,'Content-Type':'application/javascript; charset=utf-8'}});
  if (portfolioJsRoute) return new Response(request.method==='HEAD'?null:portfolioClient,{headers:{...headers,'Content-Type':'application/javascript; charset=utf-8'}});
  if (portfolioExportRoute) return new Response(request.method==='HEAD'?null:portfolioExportClient,{headers:{...headers,'Content-Type':'application/javascript; charset=utf-8'}});
  if (portfolioCssRoute) return new Response(request.method==='HEAD'?null:portfolioStyles,{headers:{...headers,'Content-Type':'text/css; charset=utf-8'}});
  const [content,type]=path.endsWith('.js')?[client,'application/javascript']:path.endsWith('.css')?[styles,'text/css']:[schoolPage,'text/html'];
  const csp=type==='text/html'
   ?"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'"
   :"default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'";
  return new Response(request.method==='HEAD'?null:content,{headers:{...headers,'Content-Type':type+'; charset=utf-8','X-Frame-Options':'DENY','Content-Security-Policy':csp}});
 }
 try {
  if (!env.DB) fail(503,'school_unavailable');
  const account=await readClassroomAccount(request,env,ctx,previous);
  if (request.method!=='GET') assertClassroomWrite(request,account);
  await limit(env.DB,account.teacher.id,request.method!=='GET');
  if(legacyComparison){
   if(request.method!=='GET')return response({error:'method_not_allowed'},405,{Allow:'GET'});
   const requested=url.searchParams.get('school');
   if(requested!==null&&!idOk(requested))fail(400,'invalid_school');
   const schoolId=requested||(await env.DB.prepare('SELECT school_id FROM nafs_school_members WHERE teacher_id=? AND active=1')
    .bind(account.teacher.id).first())?.school_id;
   if(!schoolId)fail(403,'school_membership_required');
   return await reassessments(env.DB,account,env,schoolId,url,{legacy:!enabled,calculate:schoolMatchedComparison});
  }
  if (path===prefix&&request.method==='GET') return await context(env.DB,account,env);
  if (path===prefix+'/schools'&&request.method==='POST') return await createSchool(env.DB,request,account,env);
  if (path===prefix+'/join'&&request.method==='POST') return await join(env.DB,request,account,env);
  const match=path.match(pattern);
  if (match) {
   const run=actionRoutes[request.method+' '+match[2]+(match[3]?'/id':'')];
   if (!run) fail(405,'method_not_allowed');
   return await run(env.DB,account,env,match[1],match[3],url,request,schoolMatchedComparison,portfolioMockKey);
  }
  return response({error:'school_route_not_found'},404);
 } catch (error) {
  if (Number.isInteger(error?.status) && typeof error.code==='string') return response({error:error.code},error.status);
  return response({error:'school_unavailable'},503);
 }
}
