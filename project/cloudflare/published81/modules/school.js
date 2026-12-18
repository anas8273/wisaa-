/* School aggregation: explicit membership and consent, never school-name matching. */
const ORIGIN = e => e.CLASSROOM_ORIGIN || 'https://upgrade-nafes.top';
const hex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2,'0')).join('');
const digest = async s => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))), b=>b.toString(16).padStart(2,'0')).join('');
const reply = (data,status=200) => Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
class SchoolError extends Error {constructor(status,code){super(code);this.status=status;this.code=code;}}
const fail=(status,code)=>{throw new SchoolError(status,code);};
const text=(v,max)=>typeof v==='string'?v.normalize('NFKC').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,max):'';
const email=v=>text(v,254).toLowerCase();
const id=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
async function jsonBody(request){
 if(!request.headers.get('content-type')?.startsWith('application/json'))fail(415,'json_required');
 if(Number(request.headers.get('content-length')||0)>8192)fail(413,'too_large');
 const reader=request.body?.getReader();if(!reader)fail(400,'invalid_json');let size=0,body='',decoder=new TextDecoder();
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>8192){await reader.cancel();fail(413,'too_large');}body+=decoder.decode(value,{stream:true});}body+=decoder.decode();
 let parsed;try{parsed=JSON.parse(body);}catch{fail(400,'invalid_json');}if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))fail(400,'invalid_json');return parsed;
}
async function identity(request,env,original,write=false){
 if(new URL(request.url).origin!==ORIGIN(env))fail(403,'canonical_origin_required');
 const response=await original.fetch(new Request(ORIGIN(env)+'/api/classroom/me',{headers:request.headers}),env);
 if(!response.ok)fail(response.status===401?401:503,response.status===401?'login_required':'account_unavailable');
 const me=await response.json();if(!id(me.teacher?.id))fail(401,'login_required');
 if(write&&(request.headers.get('Origin')!==ORIGIN(env)||request.headers.get('Sec-Fetch-Site')==='cross-site'))fail(403,'origin_rejected');
 if(write&&(!me.csrf||request.headers.get('X-CSRF-Token')!==me.csrf))fail(403,'csrf_rejected');
 return {...me.teacher,csrf:me.csrf};
}
async function limit(env,actor,write){const bucket=Math.floor(Date.now()/60000),key=await digest('school:'+actor.id+':'+(write?'write':'read')+':'+bucket);const n=await env.DB.prepare('INSERT INTO classroom_limits(key,count,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').bind(key,(bucket+2)*60).first();if(n.count>(write?25:120))fail(429,'too_many_attempts');}
const membership=(env,who)=>env.DB.prepare('SELECT m.*,s.name AS school_name FROM nafs_school_members m JOIN nafs_schools s ON s.id=m.school_id WHERE m.teacher_id=? AND m.active=1').bind(who).first();
async function scope(env,actor,url,manage=false){
 const member=await membership(env,actor.id),requested=url.searchParams.get('school');
 if(requested&&!id(requested))fail(400,'invalid_school');
 const schoolId=requested||member?.school_id;if(!schoolId)fail(403,'school_membership_required');
 if(!actor.admin&&(!member||member.role!=='principal'||member.school_id!==schoolId))fail(404,'school_not_found');
 const school=await env.DB.prepare('SELECT id,name,created_at FROM nafs_schools WHERE id=?').bind(schoolId).first();if(!school)fail(404,'school_not_found');return school;
}
// Every write retains a database-time check of the managing principal's membership.
const mayManage="(?=1 OR EXISTS(SELECT 1 FROM nafs_school_members manager WHERE manager.teacher_id=? AND manager.school_id=? AND manager.role='principal' AND manager.active=1))";
const manageArgs=(actor,s)=>[actor.admin?1:0,actor.id,s];
function filters(url){
 const clauses=[],params=[];for(const [key,column,allowed] of [['grade','a.grade',['g3','g6','g9']],['subject','a.subject',['math','reading','science']],['kind','a.kind',['test','practice']]]){const v=url.searchParams.get(key);if(v){if(!allowed.includes(v))fail(400,'invalid_filter');clauses.push(column+'=?');params.push(v);}}
 const teacher=url.searchParams.get('teacher');if(teacher){if(!id(teacher))fail(400,'invalid_filter');clauses.push('a.teacher_id=?');params.push(teacher);}
 const dates={};for(const key of ['from','to']){const v=url.searchParams.get(key);if(v){if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v+'T00:00:00+03:00'))||new Date(v+'T12:00:00Z').toISOString().slice(0,10)!==v)fail(400,'invalid_date');dates[key]=Date.parse(v+'T00:00:00+03:00');}}
 if(dates.from!==undefined&&dates.to!==undefined&&dates.from>dates.to)fail(400,'invalid_date');
 if(dates.from!==undefined){clauses.push('a.created_at>=?');params.push(dates.from);}if(dates.to!==undefined){clauses.push('a.created_at<?');params.push(dates.to+86400000);}
 return {sql:clauses.length?' AND '+clauses.join(' AND '):'',params,description:{kind:url.searchParams.get('kind')||'',grade:url.searchParams.get('grade')||'',subject:url.searchParams.get('subject')||'',teacher:teacher||'',from:url.searchParams.get('from')||'',to:url.searchParams.get('to')||''}};
}
const baseQuery=" FROM nafs_school_assignments link JOIN classroom_assignments a ON a.id=link.assignment_id AND a.teacher_id=link.shared_by JOIN nafs_school_members member ON member.teacher_id=a.teacher_id AND member.school_id=link.school_id AND member.active=1 JOIN classroom_teachers teacher ON teacher.id=a.teacher_id LEFT JOIN classroom_students student ON student.assignment_id=a.id LEFT JOIN classroom_submissions submission ON submission.student_id=student.id WHERE link.school_id=? AND a.archived=0";
const stats="COUNT(DISTINCT a.id) AS tests,COUNT(DISTINCT a.teacher_id) AS teachers,COUNT(student.id) AS participations,COUNT(submission.student_id) AS submissions,COALESCE(SUM(submission.score),0) AS score,COALESCE(SUM(submission.total),0) AS total,COALESCE(SUM(submission.assisted),0) AS assisted";
const metric=row=>({...row,scorePercent:Number(row.total)>0?Math.round(Number(row.score)*1000/Number(row.total))/10:null,submissionPercent:Number(row.participations)>0?Math.round(Number(row.submissions)*1000/Number(row.participations))/10:null});
export async function schoolFetch(request,env,ctx,original){try{
 const url=new URL(request.url),path=url.pathname.slice('/api/school'.length),method=request.method,write=!['GET','HEAD'].includes(method);
 if(!['GET','POST','PUT','DELETE'].includes(method))return reply({error:'method_not_allowed'},405);
 const actor=await identity(request,env,original,write);await limit(env,actor,write);const now=Date.now();
 if(path==='/context'&&method==='GET'){
  const member=await membership(env,actor.id);const invites=await env.DB.prepare("SELECT i.id,i.school_id,s.name AS school_name,i.role,i.expires_at FROM nafs_school_invites i JOIN nafs_schools s ON s.id=i.school_id WHERE i.email=? AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at>? AND (EXISTS(SELECT 1 FROM classroom_teachers issuer WHERE issuer.id=i.created_by AND issuer.email=?) OR EXISTS(SELECT 1 FROM nafs_school_members manager WHERE manager.teacher_id=i.created_by AND manager.school_id=i.school_id AND manager.active=1 AND manager.role='principal')) ORDER BY i.created_at DESC LIMIT 50").bind(actor.email,now,env.CLASSROOM_ADMIN_EMAIL.trim().toLowerCase()).all();
  return reply({teacher:{id:actor.id,name:actor.name,admin:actor.admin},csrf:actor.csrf,membership:member?{schoolId:member.school_id,schoolName:member.school_name,role:member.role,autoShare:!!member.auto_share}:null,invitations:invites.results});
 }
 if(path==='/schools'&&method==='GET'){if(!actor.admin)fail(403,'admin_required');return reply({schools:(await env.DB.prepare('SELECT id,name,created_at FROM nafs_schools ORDER BY created_at DESC LIMIT 500').all()).results});}
 if(path==='/schools'&&method==='POST'){
  if(!actor.admin)fail(403,'admin_required');const data=await jsonBody(request),name=text(data.name,160),principal=email(data.principalEmail);if(!name||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(principal))fail(400,'invalid_school');const school=hex(16),invite=hex(16);
  await env.DB.batch([env.DB.prepare('INSERT INTO nafs_schools(id,name,created_by,created_at) VALUES (?,?,?,?)').bind(school,name,actor.id,now),env.DB.prepare("INSERT INTO nafs_school_invites(id,school_id,email,role,created_by,created_at,expires_at) VALUES (?,?,?,'principal',?,?,?)").bind(invite,school,principal,actor.id,now,now+7*86400000),env.DB.prepare("INSERT INTO nafs_school_audit(id,school_id,actor_id,action,target_id,created_at) VALUES (?,?,?,'school_created',?,?)").bind(hex(16),school,actor.id,invite,now)]);
  return reply({school:{id:school,name},invitationId:invite,notice:'invitation_available_on_sign_in'},201);
 }
 const accept=path.match(/^\/invitations\/([a-f0-9]{32})\/accept$/);
 if(accept&&method==='POST'){
  const data=await jsonBody(request);if(data.shareFutureTests!==true)fail(400,'consent_required');
  const inv=await env.DB.prepare('SELECT * FROM nafs_school_invites WHERE id=? AND email=? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>?').bind(accept[1],actor.email,now).first();if(!inv)fail(404,'invitation_not_found');const member=await membership(env,actor.id);if(member)fail(409,member.school_id===inv.school_id?'already_school_member':'already_in_another_school');
  const acceptance=hex(16);const accepted=await env.DB.batch([
   env.DB.prepare("UPDATE nafs_school_invites SET accepted_at=?,accepted_by=?,acceptance_nonce=? WHERE id=? AND email=? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>? AND NOT EXISTS(SELECT 1 FROM nafs_school_members m WHERE m.teacher_id=? AND m.active=1) AND (EXISTS(SELECT 1 FROM classroom_teachers issuer WHERE issuer.id=nafs_school_invites.created_by AND issuer.email=?) OR EXISTS(SELECT 1 FROM nafs_school_members manager WHERE manager.teacher_id=nafs_school_invites.created_by AND manager.school_id=nafs_school_invites.school_id AND manager.active=1 AND manager.role='principal')) RETURNING school_id").bind(now,actor.id,acceptance,inv.id,actor.email,now,actor.id,env.CLASSROOM_ADMIN_EMAIL.trim().toLowerCase()),
   env.DB.prepare("DELETE FROM nafs_school_assignments WHERE shared_by=? AND EXISTS(SELECT 1 FROM nafs_school_invites i WHERE i.id=? AND i.email=? AND i.accepted_at=? AND i.accepted_by=? AND i.acceptance_nonce=?)").bind(actor.id,inv.id,actor.email,now,actor.id,acceptance),
   env.DB.prepare("INSERT INTO nafs_school_members(teacher_id,school_id,role,active,consented_at,auto_share) SELECT ?,school_id,role,1,?,1 FROM nafs_school_invites WHERE id=? AND email=? AND accepted_at=? AND accepted_by=? AND acceptance_nonce=? ON CONFLICT(teacher_id) DO UPDATE SET school_id=excluded.school_id,role=CASE WHEN nafs_school_members.school_id=excluded.school_id AND nafs_school_members.role='principal' AND nafs_school_members.active=1 THEN 'principal' ELSE excluded.role END,active=1,consented_at=excluded.consented_at,auto_share=1").bind(actor.id,now,inv.id,actor.email,now,actor.id,acceptance),
   env.DB.prepare("INSERT INTO nafs_school_audit(id,school_id,actor_id,action,target_id,created_at) SELECT ?,school_id,?,'invitation_accepted',?,? FROM nafs_school_invites WHERE id=? AND accepted_at=? AND accepted_by=? AND acceptance_nonce=?").bind(hex(16),actor.id,actor.id,now,inv.id,now,actor.id,acceptance)
  ]);if(!accepted[0].results?.length)fail(409,'invitation_changed');return reply({ok:true,schoolId:inv.school_id});
 }
 if(path==='/invitations'&&method==='POST'){
  const school=await scope(env,actor,url,true),data=await jsonBody(request),to=email(data.email),role=data.role||'teacher';
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)||!['teacher','principal'].includes(role)||role==='principal'&&!actor.admin)fail(400,'invalid_invitation');
  const already=await env.DB.prepare('SELECT 1 FROM nafs_school_members m JOIN classroom_teachers t ON t.id=m.teacher_id WHERE m.school_id=? AND m.active=1 AND t.email=?').bind(school.id,to).first();if(already)fail(409,'already_school_member');
  const invite=hex(16),rows=await env.DB.batch([
   env.DB.prepare('SELECT 1 AS allowed WHERE '+mayManage).bind(...manageArgs(actor,school.id)),
   env.DB.prepare('UPDATE nafs_school_invites SET revoked_at=? WHERE school_id=? AND email=? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at<=? AND '+mayManage).bind(now,school.id,to,now,...manageArgs(actor,school.id)),
   env.DB.prepare("INSERT INTO nafs_school_invites(id,school_id,email,role,created_by,created_at,expires_at) SELECT ?,?,?,?,?,?,? WHERE "+mayManage+" AND NOT EXISTS(SELECT 1 FROM nafs_school_invites WHERE school_id=? AND email=? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>?) AND NOT EXISTS(SELECT 1 FROM nafs_school_members m JOIN classroom_teachers t ON t.id=m.teacher_id WHERE m.school_id=? AND m.active=1 AND t.email=?) RETURNING id").bind(invite,school.id,to,role,actor.id,now,now+7*86400000,...manageArgs(actor,school.id),school.id,to,now,school.id,to),
   env.DB.prepare('SELECT id,role FROM nafs_school_invites WHERE school_id=? AND email=? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>? AND '+mayManage+' ORDER BY created_at DESC LIMIT 1').bind(school.id,to,now,...manageArgs(actor,school.id)),
   env.DB.prepare("INSERT INTO nafs_school_audit(id,school_id,actor_id,action,target_id,created_at) SELECT ?,school_id,?,'invitation_created',id,? FROM nafs_school_invites WHERE id=? AND created_by=?").bind(hex(16),actor.id,now,invite,actor.id)
  ]);
  if(!rows[0].results?.length)fail(403,'access_changed');const result=rows[3].results?.[0];if(!result)fail(409,'already_school_member');
  if(result.role!==role)fail(409,'invitation_role_conflict');return reply({id:result.id,reused:result.id!==invite,notice:'invitation_available_on_sign_in'},result.id===invite?201:200);
 }
 const revoke=path.match(/^\/invitations\/([a-f0-9]{32})$/);
 if(revoke&&method==='DELETE'){const school=await scope(env,actor,url,true);const r=await env.DB.prepare('UPDATE nafs_school_invites SET revoked_at=? WHERE id=? AND school_id=? AND accepted_at IS NULL AND '+mayManage+' RETURNING id').bind(now,revoke[1],school.id,...manageArgs(actor,school.id)).first();if(!r)fail(404,'invitation_not_found');return reply({ok:true});}
 const remove=path.match(/^\/members\/([a-f0-9]{32})$/);
 if(remove&&method==='DELETE'){
  const school=await scope(env,actor,url,true);if(remove[1]===actor.id&&!actor.admin)fail(403,'admin_required');const operation=hex(16);
  const rows=await env.DB.batch([
   env.DB.prepare("INSERT INTO nafs_school_audit(id,school_id,actor_id,action,target_id,created_at) SELECT ?,school_id,?,'membership_revoked',teacher_id,? FROM nafs_school_members WHERE teacher_id=? AND school_id=? AND active=1 AND (?=1 OR role='teacher') AND "+mayManage+' RETURNING id').bind(operation,actor.id,now,remove[1],school.id,actor.admin?1:0,...manageArgs(actor,school.id)),
   env.DB.prepare('UPDATE nafs_school_members SET active=0,auto_share=0 WHERE teacher_id=? AND school_id=? AND EXISTS(SELECT 1 FROM nafs_school_audit WHERE id=?)').bind(remove[1],school.id,operation),
   env.DB.prepare('DELETE FROM nafs_school_assignments WHERE shared_by=? AND school_id=? AND EXISTS(SELECT 1 FROM nafs_school_audit WHERE id=?)').bind(remove[1],school.id,operation),
   env.DB.prepare('UPDATE nafs_school_invites SET revoked_at=? WHERE school_id=? AND created_by=? AND accepted_at IS NULL AND revoked_at IS NULL AND EXISTS(SELECT 1 FROM nafs_school_audit WHERE id=?)').bind(now,school.id,remove[1],operation)
  ]);if(!rows[0].results?.length)fail(404,'member_not_found');return reply({ok:true});
 }
 if(path==='/preference'&&method==='PUT'){const data=await jsonBody(request);if(typeof data.autoShare!=='boolean')fail(400,'invalid_preference');const r=await env.DB.prepare('UPDATE nafs_school_members SET auto_share=? WHERE teacher_id=? AND active=1 RETURNING teacher_id').bind(data.autoShare?1:0,actor.id).first();if(!r)fail(403,'school_membership_required');return reply({ok:true,autoShare:data.autoShare});}
 if(path==='/membership'&&method==='DELETE'){
  const member=await membership(env,actor.id);if(!member)fail(404,'member_not_found');const operation=hex(16);
  const rows=await env.DB.batch([
   env.DB.prepare("INSERT INTO nafs_school_audit(id,school_id,actor_id,action,target_id,created_at) SELECT ?,school_id,?,'membership_left',teacher_id,? FROM nafs_school_members WHERE teacher_id=? AND active=1 AND (role='teacher' OR EXISTS(SELECT 1 FROM nafs_school_members other WHERE other.school_id=nafs_school_members.school_id AND other.active=1 AND other.role='principal' AND other.teacher_id<>?)) RETURNING id").bind(operation,actor.id,now,actor.id,actor.id),
   env.DB.prepare('UPDATE nafs_school_members SET active=0,auto_share=0 WHERE teacher_id=? AND EXISTS(SELECT 1 FROM nafs_school_audit WHERE id=?)').bind(actor.id,operation),
   env.DB.prepare('DELETE FROM nafs_school_assignments WHERE shared_by=? AND EXISTS(SELECT 1 FROM nafs_school_audit WHERE id=?)').bind(actor.id,operation),
   env.DB.prepare('UPDATE nafs_school_invites SET revoked_at=? WHERE school_id=? AND created_by=? AND accepted_at IS NULL AND revoked_at IS NULL AND EXISTS(SELECT 1 FROM nafs_school_audit WHERE id=?)').bind(now,member.school_id,actor.id,operation)
  ]);if(!rows[0].results?.length)fail(409,'last_principal');return reply({ok:true});
 }
 if(path==='/my-tests'&&method==='GET'){const results=await env.DB.prepare('SELECT a.id,a.title,a.grade,a.subject,a.created_at,l.school_id,s.name AS school_name FROM classroom_assignments a LEFT JOIN nafs_school_assignments l ON l.assignment_id=a.id LEFT JOIN nafs_schools s ON s.id=l.school_id WHERE a.teacher_id=? AND a.archived=0 ORDER BY a.created_at DESC LIMIT 100').bind(actor.id).all();return reply({tests:results.results});}
 const share=path.match(/^\/assignments\/([a-f0-9]{32})\/sharing$/);
 if(share&&['PUT','DELETE'].includes(method)){
  const test=await env.DB.prepare('SELECT id,archived FROM classroom_assignments WHERE id=? AND teacher_id=?').bind(share[1],actor.id).first();if(!test||method==='PUT'&&test.archived)fail(404,'assignment_not_found');
  if(method==='DELETE'){await env.DB.prepare('DELETE FROM nafs_school_assignments WHERE assignment_id=? AND shared_by=?').bind(test.id,actor.id).run();return reply({ok:true,shared:false});}
  const data=await jsonBody(request);if(data.consent!==true)fail(400,'consent_required');const member=await membership(env,actor.id);if(!member)fail(403,'school_membership_required');
  const r=await env.DB.prepare('INSERT INTO nafs_school_assignments(assignment_id,school_id,shared_by,created_at) SELECT a.id,m.school_id,m.teacher_id,? FROM classroom_assignments a JOIN nafs_school_members m ON m.teacher_id=a.teacher_id AND m.active=1 WHERE a.id=? AND a.teacher_id=? AND a.archived=0 ON CONFLICT(assignment_id) DO UPDATE SET school_id=excluded.school_id,shared_by=excluded.shared_by,created_at=excluded.created_at RETURNING assignment_id').bind(now,test.id,actor.id).first();if(!r)fail(403,'access_changed');return reply({ok:true,shared:true});
 }
 if(path==='/overview'&&method==='GET'){
  const school=await scope(env,actor,url),f=filters(url),args=[school.id,...f.params],base=baseQuery+f.sql;
  const rows=await env.DB.batch([env.DB.prepare('SELECT 1 AS allowed WHERE '+mayManage).bind(...manageArgs(actor,school.id)),env.DB.prepare('SELECT '+stats+base).bind(...args),env.DB.prepare('SELECT a.teacher_id,teacher.name,teacher.email,'+stats+base+' GROUP BY a.teacher_id,teacher.name,teacher.email ORDER BY teacher.name').bind(...args),env.DB.prepare('SELECT a.grade,a.subject,'+stats+base+' GROUP BY a.grade,a.subject ORDER BY a.grade,a.subject').bind(...args),env.DB.prepare('SELECT m.teacher_id,m.role,t.name,t.email FROM nafs_school_members m JOIN classroom_teachers t ON t.id=m.teacher_id WHERE m.school_id=? AND m.active=1 ORDER BY m.role,t.name').bind(school.id),env.DB.prepare('SELECT id,email,role,expires_at FROM nafs_school_invites WHERE school_id=? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>? ORDER BY created_at DESC LIMIT 200').bind(school.id,now)]);
  if(!rows.shift().results?.length)fail(404,'school_not_found');
  return reply({school,generatedAt:now,filters:f.description,summary:metric(rows[0].results[0]),byTeacher:rows[1].results.map(metric),byPath:rows[2].results.map(metric),members:rows[3].results,invitations:rows[4].results,methodology:'participations_not_unique_students;weighted_score_not_proficiency;consent_linked_assignments_only'});
 }
 if(path==='/tests'&&method==='GET'){
  const school=await scope(env,actor,url),f=filters(url),page=Number(url.searchParams.get('page')||1);if(!Number.isSafeInteger(page)||page<1||page>10000)fail(400,'invalid_page');const base=baseQuery+f.sql,args=[school.id,...f.params];
  const rows=await env.DB.batch([env.DB.prepare('SELECT 1 AS allowed WHERE '+mayManage).bind(...manageArgs(actor,school.id)),env.DB.prepare('SELECT a.id,a.title,a.grade,a.subject,a.kind,a.teacher_id,teacher.name AS teacher_name,a.created_at,'+stats+base+' GROUP BY a.id,a.title,a.grade,a.subject,a.kind,a.teacher_id,teacher.name,a.created_at ORDER BY a.created_at DESC,a.id DESC LIMIT 25 OFFSET ?').bind(...args,(page-1)*25),env.DB.prepare('SELECT COUNT(DISTINCT a.id) AS total'+base).bind(...args)]);
  if(!rows.shift().results?.length)fail(404,'school_not_found');
  return reply({tests:rows[0].results.map(metric),page,pageSize:25,total:rows[1].results[0].total});
 }
 return reply({error:'not_found'},404);
 }catch(e){return reply({error:e instanceof SchoolError?e.code:'school_unavailable'},e instanceof SchoolError?e.status:503);}}
export async function attachSchool(request,env,ctx,original,response){
 if(response.status!==201)return response;
 try{const result=await response.clone().json();if(!id(result.id))return response;const who=await identity(request,env,original,true);
 await env.DB.prepare('INSERT OR IGNORE INTO nafs_school_assignments(assignment_id,school_id,shared_by,created_at) SELECT a.id,m.school_id,m.teacher_id,? FROM classroom_assignments a JOIN nafs_school_members m ON m.teacher_id=a.teacher_id AND m.active=1 AND m.auto_share=1 AND m.consented_at>0 AND a.created_at>=m.consented_at WHERE a.id=? AND a.teacher_id=?').bind(Date.now(),result.id,who.id).run();
 }catch{const data=await response.clone().json();return reply({...data,schoolSharingWarning:true},response.status);}return response;
}
