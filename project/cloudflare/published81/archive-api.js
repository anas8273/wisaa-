import {teacherAccessExpiration} from './teacher-access-sql.mjs';
/** Assignment lifecycle for the recovered public v81 service.
 * Authentication is delegated to the preserved Google-session implementation.
 * This module never issues identities, creates tests, or changes trial records.
 */
import {schoolTeacherAccessWhere} from './plans-api.js';
const DEFAULT_ORIGIN='https://upgrade-nafes.top';
const LIMIT=100;
const idOK=value=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value);
const json=(body,status=200,extra={})=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow, noarchive',...extra}});
class ArchiveError extends Error{constructor(status,code){super(code);this.status=status;this.code=code;}}
const fail=(status,code)=>{throw new ArchiveError(status,code);};
const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
function sessionCookie(request){return request.headers.get('Cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith('__Host-nafs_teacher='))?.slice('__Host-nafs_teacher='.length)||'';}
async function identity(request,env,ctx,previous){
 const origin=env.CLASSROOM_ORIGIN||DEFAULT_ORIGIN;
 const response=await previous.fetch(new Request(origin+'/api/classroom/me',{method:'GET',headers:request.headers}),env,ctx);
 if(!response.ok)fail(response.status===401?401:response.status===403?403:503,response.status===401?'login_required':response.status===403?'subscription_required':'account_unavailable');
 let me;try{me=await response.json();}catch{fail(503,'account_unavailable');}
 if(!idOK(me.teacher?.id)||typeof me.teacher.active!=='boolean'||typeof me.csrf!=='string')fail(401,'login_required');
 const token=sessionCookie(request);if(!/^[a-f0-9]{64}$/.test(token))fail(401,'login_required');
 return {...me,sessionHash:await digest(token)};
}
async function readBody(request){
 if(request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json')fail(415,'json_required');
 if(Number(request.headers.get('Content-Length')||0)>2048)fail(413,'archive_request_too_large');
 const reader=request.body?.getReader();if(!reader)fail(400,'invalid_archive_status');
 const decoder=new TextDecoder();let total=0,text='';
 for(;;){const part=await reader.read();if(part.done)break;total+=part.value.byteLength;if(total>2048){await reader.cancel();fail(413,'archive_request_too_large');}text+=decoder.decode(part.value,{stream:true});}text+=decoder.decode();
 let value;try{value=JSON.parse(text);}catch{fail(400,'invalid_archive_status');}
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==1||typeof value.archived!=='boolean')fail(400,'invalid_archive_status');
 return value;
}
function guard(me,env){
 // Recheck the original session and entitlement in the statement that writes.
 // A non-subscriber can operate only on the immutable one-trial assignment.
 const nowSql="CAST(unixepoch('subsec')*1000 AS INTEGER)";
 const school=env.CLASSROOM_PLANS_ENABLED==='1'&&env.CLASSROOM_SCHOOL_ENABLED==='1'?' OR '+schoolTeacherAccessWhere('ct.id'):'';
 return {sql:`EXISTS(SELECT 1 FROM classroom_sessions cs WHERE cs.token_hash=? AND cs.teacher_id=a.teacher_id AND cs.csrf=? AND cs.expires_at>${nowSql}) AND EXISTS(SELECT 1 FROM classroom_teachers ct LEFT JOIN classroom_access ca ON ca.email=ct.email LEFT JOIN classroom_trial_tests trial ON trial.teacher_id=ct.id WHERE ct.id=a.teacher_id AND (ct.email=? OR ${teacherAccessExpiration('ct','ca')}>${nowSql} OR trial.assignment_id=a.id${school}))`,values:[me.sessionHash,me.csrf,(env.CLASSROOM_ADMIN_EMAIL||'').trim().toLowerCase()]};
}
const meta=a=>({id:a.id,title:a.title,className:a.class_name,grade:a.grade,subject:a.subject,kind:a.kind,dueAt:a.due_at,closed:!!a.closed,deadlinePassed:a.due_at!==null&&a.due_at<Date.now(),archived:!!a.archived,createdAt:a.created_at,students:Number(a.students)||0,submitted:Number(a.submitted)||0});
async function authorizedAssignment(env,me,id){
 const g=guard(me,env);
 const row=await env.DB.prepare('SELECT a.id,a.title,a.class_name,a.grade,a.subject,a.kind,a.due_at,a.closed,a.archived,a.created_at,(SELECT COUNT(*) FROM classroom_students s WHERE s.assignment_id=a.id) AS students,(SELECT COUNT(*) FROM classroom_submissions z JOIN classroom_students s ON s.id=z.student_id WHERE s.assignment_id=a.id) AS submitted FROM classroom_assignments a WHERE a.id=? AND a.teacher_id=? AND '+g.sql).bind(id,me.teacher.id,...g.values).first();
 if(row)return row;
 // Preserve ownership concealment; an expired subscription does not reveal a
 // different teacher's assignment. Existing owned paid tests remain restricted.
 const owned=await env.DB.prepare('SELECT id FROM classroom_assignments WHERE id=? AND teacher_id=?').bind(id,me.teacher.id).first();
 if(!owned)fail(404,'assignment_not_found');
 const session=await env.DB.prepare("SELECT token_hash,csrf FROM classroom_sessions WHERE token_hash=? AND teacher_id=? AND expires_at>CAST(unixepoch('subsec')*1000 AS INTEGER)").bind(me.sessionHash,me.teacher.id).first();
 if(!session)fail(401,'login_required');if(session.csrf!==me.csrf)fail(403,'csrf_rejected');fail(403,'subscription_required');
}
async function summary(env,me){
 const g=guard(me,env),counts=await env.DB.prepare('SELECT SUM(CASE WHEN a.archived=0 THEN 1 ELSE 0 END) AS active,SUM(CASE WHEN a.archived=1 THEN 1 ELSE 0 END) AS archived FROM classroom_assignments a WHERE a.teacher_id=? AND '+g.sql).bind(me.teacher.id,...g.values).first();
 return {active:Number(counts?.active)||0,archived:Number(counts?.archived)||0,limit:LIMIT};
}
async function throttle(env,id){
 const bucket=Math.floor(Date.now()/60000),key=await digest('archive-actions|'+id+'|'+bucket);
 const row=await env.DB.prepare('INSERT INTO classroom_limits(key,count,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').bind(key,(bucket+2)*60).first();
 if(Number(row?.count)>30)fail(429,'too_many_attempts');
}
/** Return null for unhandled paths so the original public pipeline stays intact. */
export async function route(request,env,ctx,{previous}){
 const url=new URL(request.url),path=url.pathname,detail=path.match(/^\/api\/classroom\/assignments\/([a-f0-9]{32})\/archive$/),list=path==='/api/classroom/archive';
 if(!list&&!detail)return null;
 try{
  const origin=env.CLASSROOM_ORIGIN||DEFAULT_ORIGIN;if(url.origin!==origin)fail(403,'canonical_origin_required');
  if(!env.DB||!previous?.fetch)fail(503,'archive_unavailable');
  if(list&&request.method!=='GET'||detail&&!['GET','PATCH'].includes(request.method))return json({error:'method_not_allowed'},405,{Allow:list?'GET':'GET, PATCH'});
  const me=await identity(request,env,ctx,previous);
  if(list){
   const view=url.searchParams.get('view')||'archived',rawOffset=url.searchParams.get('offset')||'0';
   if(!['active','archived'].includes(view)||!/^\d{1,7}$/.test(rawOffset))fail(400,'invalid_archive_view');
   const offset=Number(rawOffset),g=guard(me,env);
   const rows=await env.DB.prepare('SELECT a.id,a.title,a.class_name,a.grade,a.subject,a.kind,a.due_at,a.closed,a.archived,a.created_at,(SELECT COUNT(*) FROM classroom_students s WHERE s.assignment_id=a.id) AS students,(SELECT COUNT(*) FROM classroom_submissions z JOIN classroom_students s ON s.id=z.student_id WHERE s.assignment_id=a.id) AS submitted FROM classroom_assignments a WHERE a.teacher_id=? AND a.archived=? AND '+g.sql+' ORDER BY a.created_at DESC,a.id DESC LIMIT 101 OFFSET ?').bind(me.teacher.id,view==='archived'?1:0,...g.values,offset).all();
   return json({assignments:rows.results.slice(0,LIMIT).map(meta),counts:await summary(env,me),teacher:{id:me.teacher.id,active:me.teacher.active,freeTrialAvailable:me.teacher.freeTrialAvailable===true,trialAssignmentId:idOK(me.teacher.trialAssignmentId)?me.teacher.trialAssignmentId:null},view,offset,hasMore:rows.results.length>LIMIT,trialPolicy:'one-per-account-unchanged'});
  }
  const assignment=await authorizedAssignment(env,me,detail[1]);
  if(request.method==='GET')return json({assignment:meta(assignment),counts:await summary(env,me),teacher:{id:me.teacher.id,active:me.teacher.active},trialPolicy:'one-per-account-unchanged'});
  if(request.headers.get('Origin')!==origin||request.headers.get('Sec-Fetch-Site')==='cross-site')fail(403,'origin_rejected');
  if(request.headers.get('X-CSRF-Token')!==me.csrf)fail(403,'csrf_rejected');
  const input=await readBody(request);await throttle(env,me.teacher.id);
  const g=guard(me,env);
  const changed=await env.DB.prepare('UPDATE classroom_assignments AS a SET archived=? WHERE a.id=? AND a.teacher_id=? AND '+g.sql+(input.archived?'':' AND (a.archived=0 OR (SELECT COUNT(*) FROM classroom_assignments capacity WHERE capacity.teacher_id=a.teacher_id AND capacity.archived=0)<?)')+' RETURNING id').bind(input.archived?1:0,assignment.id,me.teacher.id,...g.values,...input.archived?[]:[LIMIT]).first();
  if(!changed){await authorizedAssignment(env,me,assignment.id);fail(409,'assignment_capacity_reached');}
  const latest=await authorizedAssignment(env,me,assignment.id);
  return json({ok:true,assignment:meta(latest),counts:await summary(env,me),teacher:{id:me.teacher.id,active:me.teacher.active},trialPolicy:'one-per-account-unchanged'});
 }catch(error){return json({error:error instanceof ArchiveError?error.code:'archive_unavailable'},error instanceof ArchiveError?error.status:503);}
}
