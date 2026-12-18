import {ClassroomRequestError, classroomSessionWhere, isClassroomId, readClassroomAccount} from './classroom-account.mjs';
import {schoolMatchedComparison} from './modules/worker-v46.js';

const endpoint = /^\/api\/classroom\/assignments\/([a-f0-9]{32})\/intervention$/;
const headers = {'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow, noarchive'};
const reply = (value,status=200,extra={}) => Response.json(value,{status,headers:{...headers,...extra}});

function baselineSkills({questions,students}) {
 const submitted=students.filter(student=>student.submitted_at!=null);
 const skills=new Map();
 for(const question of questions) {
  const id=JSON.stringify([question.group,question.skill]);
  const row=skills.get(id)??{id,name:question.skill,group:question.group,correct:0,opportunities:0};
  row.opportunities+=submitted.length;
  row.correct+=submitted.filter(student=>student.answers?.[question.id]?.choice===question.correct).length;
  skills.set(id,row);
 }
 return [...skills.values()].filter(row=>row.opportunities>0)
  .sort((a,b)=>a.correct/a.opportunities-b.correct/b.opportunities);
}

export async function routeSchoolIntervention(request,env,ctx,{previous}) {
 const url=new URL(request.url);
 const match=url.pathname.match(endpoint);
 if(!match)return null;
 if(request.method!=='GET')return reply({error:'method_not_allowed'},405,{Allow:'GET'});
 try {
  const account=await readClassroomAccount(request,env,ctx,previous);
  const {teacher}=account;
  const guard=classroomSessionWhere(account);
  const assignment=id=>env.DB.prepare("SELECT * FROM classroom_assignments WHERE id=? AND teacher_id=? AND kind='test' AND archived=0 AND "+guard.sql)
   .bind(id,teacher.id,...guard.values).first();
  const requested=await assignment(match[1]);
  if(!requested)return reply({error:'assignment_not_found'},404);
  if(!teacher.active&&teacher.trialAssignmentId!==requested.id)return reply({error:'subscription_required'},403);
  const parent=!teacher.active||url.searchParams.get('base')==='1'?null:await env.DB.prepare(
   "SELECT f.source_assignment_id FROM classroom_followups f JOIN classroom_assignments b ON b.id=f.source_assignment_id AND b.teacher_id=f.teacher_id AND b.archived=0 AND b.kind='test' WHERE f.child_assignment_id=? AND f.teacher_id=? AND f.stage='check' AND f.scope_student_id IS NULL"
  ).bind(requested.id,teacher.id).first();
  const baseline=parent?await assignment(parent.source_assignment_id):requested;
  if(!baseline)return reply({error:'assignment_not_found'},404);
  const source=await previous.fetch(new Request(new URL('/api/classroom/assignments/'+baseline.id,url),{
   headers:{Cookie:request.headers.get('Cookie')||''},
  }),env,ctx);
  if(!source.ok)return source;
  const report=await source.json();
  const selected=url.searchParams.get('followup')??(parent?requested.id:null);
  if(selected!==null&&(!teacher.active||!isClassroomId(selected)))return reply({error:'assignment_not_found'},404);
  const related=" FROM classroom_followups f JOIN classroom_assignments a ON a.id=f.child_assignment_id AND a.teacher_id=f.teacher_id WHERE f.source_assignment_id=? AND f.teacher_id=? AND f.stage='check' AND f.scope_student_id IS NULL AND a.kind='test' AND a.archived=0 AND a.grade=? AND a.subject=? AND "+guard.sql;
  const values=[baseline.id,teacher.id,baseline.grade,baseline.subject,...guard.values];
  const followups=teacher.active?(await env.DB.prepare('SELECT a.id,a.created_at AS createdAt'+related+
   ' ORDER BY a.created_at DESC,a.id DESC LIMIT 100').bind(...values).all()).results:[];
  let comparison=null;
  if(selected!==null) {
   const item=await env.DB.prepare('SELECT a.id,a.snapshot,f.mapping_json AS mapping,f.selected_skills AS skills'+related+' AND a.id=?')
    .bind(...values,selected).first();
   if(!item)return reply({error:'assignment_not_found'},404);
   const result=await schoolMatchedComparison(env,{
    id:item.id,grade:baseline.grade,subject:baseline.subject,baselineId:baseline.id,beforeSnapshot:baseline.snapshot,
    afterSnapshot:item.snapshot,mapping:item.mapping,skills:item.skills,
   });
   if(!await env.DB.prepare('SELECT 1'+related+' AND a.id=?').bind(...values,selected).first())return reply({error:'assignment_not_found'},404);
   comparison={
    followupId:item.id,matchedCount:result.matchedCount,pendingCount:result.pendingCount,independentCheck:result.independentCheck===true,
    skills:result.skills.map(({id,name,group,beforeCorrect,beforeOpportunities,afterCorrect,afterOpportunities,beforePercent,afterPercent,delta})=>
     ({id,name,group,beforeCorrect,beforeOpportunities,afterCorrect,afterOpportunities,beforePercent,afterPercent,delta})),
   };
  }
  if(!await assignment(baseline.id))return reply({error:'assignment_not_found'},404);
  return reply({assignmentId:baseline.id,grade:baseline.grade,subject:baseline.subject,createdAt:baseline.created_at,
   canCreate:teacher.active,skills:baselineSkills(report),followups,comparison});
 } catch(error) {
  if(error instanceof ClassroomRequestError)return reply({error:error.code},error.status);
  return reply({error:'intervention_unavailable'},503);
 }
}
