import {
 CLASSROOM_DB_NOW as now, ClassroomRequestError, assertClassroomWrite, classroomDigest,
 classroomJsonInput, classroomSessionWhere, readClassroomAccount, requireClassroomOrigin,
} from './classroom-account.mjs';
import {teacherAccessExpiration} from './teacher-access-sql.mjs';
import {withUnifiedShell} from './nafs-shell.mjs';

const api='/api/classroom/activation';
const day=86400000;
const grantLimit=366*3*day;
const codePattern=/^NAFS(?:-[A-F0-9]{4}){8}$/;
const adminPagePath='/admin/activation';
const headers={
 'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow, noarchive',
 'X-Frame-Options':'DENY',
};
const pageSecurity="default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
const json=(body,status=200)=>Response.json(body,{status,headers});
const fail=(status,code)=>{throw new ClassroomRequestError(status,code);};
const ownerEmail=env=>(env.CLASSROOM_ADMIN_EMAIL||'').trim().toLowerCase();
const codeHash=code=>classroomDigest('teacher-activation:v1:'+code);
const pending=alias=>`${alias}.redeemed_at IS NULL AND ${alias}.revoked_at IS NULL AND ${alias}.expires_at>${now}`;

function normalizeEmail(value) {
 return typeof value==='string' ? value.trim().toLowerCase() : '';
}

function validEmail(value) {
 return value.length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(value);
}

function newCode() {
 const hex=Array.from(crypto.getRandomValues(new Uint8Array(16)), byte=>byte.toString(16).padStart(2,'0')).join('').toUpperCase();
 return 'NAFS-'+hex.match(/.{4}/g).join('-');
}

async function input(request, keys) {
 const value=await classroomJsonInput(request,1024);
 if (Object.keys(value).length!==keys.length || !keys.every(key=>Object.hasOwn(value,key))) fail(400,'invalid_activation_request');
 return value;
}

function submittedHash(code) {
 const normalized=typeof code==='string' ? code.trim().toUpperCase() : '';
 if (!codePattern.test(normalized)) fail(400,'invalid_activation_code');
 return codeHash(normalized);
}

function boundSession(account, adminEmail) {
 const session=classroomSessionWhere(account);
 const email=adminEmail??account.teacher.email;
 return {
  sql:session.sql+' AND EXISTS(SELECT 1 FROM classroom_teachers activation_actor WHERE activation_actor.id=? AND activation_actor.email=?)',
  values:[...session.values,account.teacher.id,email],
 };
}

function adminGuard(account,env) {
 const email=ownerEmail(env);
 if (!email || account.teacher.admin!==true || account.teacher.email!==email) fail(403,'admin_required');
 return boundSession(account,email);
}

function pageResponse(request,body,{status=200,sameOrigin=false}={}) {
 return new Response(request.method==='HEAD'?null:body,{status,headers:{
  ...headers,'Content-Type':'text/html; charset=utf-8',
  ...(sameOrigin?{'Referrer-Policy':'same-origin'}:{}),'Content-Security-Policy':pageSecurity,
 }});
}

export async function requireActivationAdmin(request,env,ctx,previous) {
 const account=await readClassroomAccount(request,env,ctx,previous);
 adminGuard(account,env);
}

export function activationAdminDenial(request,error) {
 const status=error instanceof ClassroomRequestError?error.status:503;
 const message=status===401?'سجّل الدخول بحساب المشرف لفتح لوحة الإدارة.':status===403?'تحتاج لوحة الإدارة إلى حساب مشرف. يمكنك متابعة عملك من لوحة المعلم.':'تعذّر فتح لوحة الإدارة. أعد المحاولة.';
 const switchLink=status===401||status===403?'<a class="button primary" href="/activation?account=admin">الدخول بحساب المشرف</a>':'';
 const html=withUnifiedShell(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>لوحة الإدارة · نافس</title><link rel="stylesheet" href="/activation.css?v=1"></head><body><main id="main-content" tabindex="-1"><h1>لوحة الإدارة</h1><p>${message}</p><div class="actions">${switchLink}<a class="button" href="/classroom">لوحة المعلم</a></div></main></body></html>`,{
  header:{active:'/classroom',mode:'public',skipTarget:'#main-content',navLabel:'التنقل الرئيسي'},
  footer:{flags:{activation:false},includePlatformCard:false},
 });
 return pageResponse(request,html,{status});
}

function activationPageForRole(page,admin) {
 const strip=admin? /<!-- activation:teacher -->[\s\S]*?<!-- \/activation:teacher -->/g : /<!-- activation:admin -->[\s\S]*?<!-- \/activation:admin -->/g;
 const rendered=page.replace(strip,'');
 return admin?rendered.replace('data-activation-mode="teacher"','data-activation-mode="admin"').replace('<title>تفعيل اشتراك المعلم · نافس</title>','<title>إدارة رموز الاشتراك · نافس</title>'):rendered;
}

async function throttle(db,account,operation,guard,limit) {
 const bucket=`CAST((${now})/600000 AS INTEGER)`;
 const prefix=await classroomDigest('teacher-activation-rate:'+operation+':'+account.teacher.id);
 const row=await db.prepare(`INSERT INTO classroom_limits(key,count,expires_at)
  SELECT ?||':'||${bucket},1,(${bucket}+2)*600 WHERE ${guard.sql}
  ON CONFLICT(key) DO UPDATE SET count=MIN(count+1,?) RETURNING count`)
  .bind(prefix,...guard.values,limit+1).first();
 if (!row) fail(401,'login_required');
 if (row.count>limit) fail(429,'too_many_attempts');
}

async function issue(request,env,account) {
 const guard=adminGuard(account,env);
 const {email:submitted,days}=await input(request,['email','days']);
 const email=normalizeEmail(submitted);
 if (!validEmail(email) || !Number.isSafeInteger(days) || days<1 || days>366) fail(400,'invalid_activation_request');
 const owner=ownerEmail(env);
 if (email===owner) fail(404,'activation_target_unavailable');
 const db=env.DB;
 await throttle(db,account,'issue',guard,30);
 const code=newCode();
 const target=`target.email=? AND target.email<>? AND ${guard.sql}
  AND NOT EXISTS(SELECT 1 FROM classroom_teachers duplicate WHERE duplicate.email=target.email AND duplicate.id<>target.id)`;
 const existing=`EXISTS(SELECT 1 FROM classroom_teacher_activation_codes pending_code
  WHERE pending_code.teacher_id=target.id AND ${pending('pending_code')})`;
 const targetValues=[email,owner,...guard.values];
 const row=await db.prepare(`INSERT INTO classroom_teacher_activation_codes
  (code_hash,teacher_id,teacher_email,issued_by,access_days,issued_at,expires_at)
  SELECT ?,target.id,target.email,?,?,${now},${now}+? FROM classroom_teachers target
  WHERE ${target} AND NOT ${existing}
  RETURNING expires_at`)
  .bind(await codeHash(code),account.teacher.id,days,7*day,...targetValues).first();
 if (row) return json({code,expiresAt:row.expires_at,days},201);
 if (await db.prepare(`SELECT 1 AS pending FROM classroom_teachers target WHERE ${target} AND ${existing}`).bind(...targetValues).first()) {
  fail(409,'activation_pending_code');
 }
 fail(404,'activation_target_unavailable');
}

async function revoke(request,env,account) {
 const guard=adminGuard(account,env);
 const value=await classroomJsonInput(request,1024);
 const keys=Object.keys(value);
 if (keys.length!==1 || !['code','email'].includes(keys[0])) fail(400,'invalid_activation_request');
 let match, key;
 if (keys[0]==='code') {
  match='activation.code_hash=?';
  key=await submittedHash(value.code);
 } else {
  match=`activation.teacher_id=COALESCE(
   (SELECT id FROM classroom_teachers WHERE email=? AND 1=(SELECT count(*) FROM classroom_teachers WHERE email=?)),
   CASE WHEN NOT EXISTS(SELECT 1 FROM classroom_teachers WHERE email=?)
    THEN (SELECT teacher_id FROM classroom_teacher_activation_codes old_code
     WHERE old_code.teacher_email=? AND ${pending('old_code')} GROUP BY old_code.teacher_email
     HAVING count(DISTINCT old_code.teacher_id)=1) END)`;
  key=normalizeEmail(value.email);
  if (!validEmail(key)) fail(400,'invalid_activation_request');
 }
 const db=env.DB;
 await throttle(db,account,'revoke',guard,30);
 const row=await db.prepare(`UPDATE classroom_teacher_activation_codes AS activation SET revoked_at=${now},revoked_by=?
  WHERE ${match} AND ${pending('activation')} AND ${guard.sql}
  RETURNING code_hash`).bind(account.teacher.id,...(keys[0]==='code'?[key]:[key,key,key,key]),...guard.values).first();
 if (!row) fail(404,'activation_code_unavailable');
 return json({ok:true});
}

async function redeem(request,env,account) {
 const {code}=await input(request,['code']);
 const hash=await submittedHash(code);
 const guard=boundSession(account);
 const owner=ownerEmail(env);
 const db=env.DB;
 const email=account.teacher.email;
 if (account.teacher.admin || email===owner) fail(404,'activation_code_unavailable');
 await throttle(db,account,'redeem',guard,20);
 const eventId=crypto.randomUUID().replaceAll('-','');
 const currentAccess=`COALESCE(
  (SELECT expires_at FROM classroom_access WHERE email='teacher:'||activation.teacher_id),
  (SELECT expires_at FROM classroom_access WHERE email=(SELECT email FROM classroom_teachers WHERE id=activation.teacher_id)),0)`;
 const nextAccess=`MAX(${now},${currentAccess})+activation.access_days*${day}`;
 const matching=`activation.code_hash=? AND activation.teacher_id=?
  AND NOT EXISTS(SELECT 1 FROM classroom_teachers duplicate WHERE duplicate.email=? AND duplicate.id<>activation.teacher_id)
  AND ${guard.sql}`;
 const key=[hash,account.teacher.id,email,...guard.values];
 // D1 executes the batch as one transaction. A request-private event ID is
 // assigned only by the first successful claim and gates every later write.
 const [claim]=await db.batch([
  db.prepare(`UPDATE classroom_teacher_activation_codes AS activation
   SET redeemed_at=${now},redeem_event_id=?,previous_access_until=${currentAccess},redeemed_access_until=${nextAccess}
   WHERE ${matching} AND ${pending('activation')} AND ${nextAccess}<=${now}+?
   RETURNING redeemed_access_until`).bind(eventId,...key,grantLimit),
  db.prepare(`INSERT INTO classroom_access_events (id,email,actor_id,previous_expires_at,expires_at,note,created_at)
   SELECT activation.redeem_event_id,teacher.email,activation.issued_by,activation.previous_access_until,
     activation.redeemed_access_until,'teacher_activation_code',MAX(activation.redeemed_at,COALESCE(bound.updated_at,legacy.updated_at,0)+1)
   FROM classroom_teacher_activation_codes activation JOIN classroom_teachers teacher ON teacher.id=activation.teacher_id
   LEFT JOIN classroom_access bound ON bound.email='teacher:'||activation.teacher_id
   LEFT JOIN classroom_access legacy ON legacy.email=teacher.email
   WHERE activation.redeem_event_id=?`).bind(eventId),
  db.prepare(`DELETE FROM classroom_access WHERE email=? AND EXISTS(
   SELECT 1 FROM classroom_teacher_activation_codes activation WHERE activation.redeem_event_id=?
   AND NOT EXISTS(SELECT 1 FROM classroom_access bound WHERE bound.email='teacher:'||activation.teacher_id))`)
   .bind(email,eventId),
  db.prepare(`INSERT INTO classroom_access (email,expires_at,granted_by,updated_at)
   SELECT 'teacher:'||activation.teacher_id,event.expires_at,event.actor_id,event.created_at
   FROM classroom_access_events event JOIN classroom_teacher_activation_codes activation ON activation.redeem_event_id=event.id
   WHERE event.id=?
   ON CONFLICT(email) DO UPDATE SET expires_at=excluded.expires_at,granted_by=excluded.granted_by,updated_at=excluded.updated_at`)
   .bind(eventId),
  db.prepare(`DELETE FROM classroom_subscription_requests WHERE teacher_id=?
   AND EXISTS(SELECT 1 FROM classroom_access_events WHERE id=?)`).bind(account.teacher.id,eventId),
 ]);
 const committed=claim.results[0];
 if (committed) return json({accessUntil:committed.redeemed_access_until,reused:false});

 const status=await db.prepare(`SELECT activation.redeemed_access_until,activation.revoked_at,
     activation.expires_at>${now} AS usable,${nextAccess}>${now}+? AS limited
   FROM classroom_teacher_activation_codes activation WHERE ${matching}`).bind(grantLimit,...key).first();
 if (status?.redeemed_access_until) return json({accessUntil:status.redeemed_access_until,reused:true});
 if (status?.usable===1 && status.revoked_at===null && status.limited===1) fail(409,'activation_access_limit');
 if (!await db.prepare('SELECT 1 AS authorized WHERE '+guard.sql).bind(...guard.values).first()) fail(401,'login_required');
 fail(404,'activation_code_unavailable');
}

export async function routeTeacherActivation(request,env,ctx,{previous,page,client,style}) {
 const path=new URL(request.url).pathname;
 const pageRequest=path==='/activation'||path===adminPagePath;
 const assets={'/activation.js':[client,'application/javascript'],'/activation.css':[style,'text/css']};
 const asset=Object.hasOwn(assets,path)?assets[path]:null;
 if (!pageRequest && !asset && path!==api && !path.startsWith(api+'/')) return null;
 if (env.CLASSROOM_ACTIVATION_ENABLED!=='1') return json({error:'not_found'},404);
 try {
  requireClassroomOrigin(request,env);
  if (pageRequest) {
   if (!['GET','HEAD'].includes(request.method)) fail(405,'method_not_allowed');
   if (path===adminPagePath) {
    try{await requireActivationAdmin(request,env,ctx,previous);}
    catch(error){return activationAdminDenial(request,error);}
   }
   const isAdmin = path === adminPagePath;
   const html = withUnifiedShell(activationPageForRole(page, isAdmin), {
    header: {
     active: isAdmin ? adminPagePath : '/activation',
     mode: isAdmin ? 'admin' : 'teacher',
     skipTarget: '#main-content',
     navLabel: isAdmin ? 'تنقل الإدارة' : 'تنقل المعلم',
     extraLinks: isAdmin ? [] : [['/activation', 'تفعيل الاشتراك']],
    },
    footer: true,
    flags: {
     school: env.CLASSROOM_PLANS_ENABLED === '1' && env.CLASSROOM_SCHOOL_ENABLED === '1',
     teacherBank: env.CLASSROOM_TEACHER_BANK_ENABLED === '1',
     family: env.CLASSROOM_PLANS_ENABLED === '1' && env.CLASSROOM_FAMILY_ENABLED === '1',
     activation: env.CLASSROOM_ACTIVATION_ENABLED === '1',
    },
   });
   return pageResponse(request,html,{sameOrigin:true});
  }
  if (asset) {
   if (!['GET','HEAD'].includes(request.method)) fail(405,'method_not_allowed');
   if (typeof asset[0]!=='string') fail(404,'not_found');
   return new Response(request.method==='HEAD'?null:asset[0],{headers:{
    ...headers,'Content-Type':asset[1]+'; charset=utf-8',
    'Content-Security-Policy':pageSecurity,
   }});
  }
  const action=path.slice(api.length);
  if (!['','/issue','/redeem','/revoke'].includes(action)) fail(404,'not_found');
  if (request.method!==(action?'POST':'GET')) fail(405,'method_not_allowed');
  const account=await readClassroomAccount(request,env,ctx,previous);
  if (!action) {
   const {id:teacherId,email,active,accessUntil,admin}=account.teacher;
   const guard=boundSession(account);
   const personalExpiry=teacherAccessExpiration('teacher','legacy');
   const row=await env.DB.prepare(`SELECT ${personalExpiry} AS personalExpiry FROM classroom_teachers teacher
    LEFT JOIN classroom_access legacy ON legacy.email=teacher.email
    WHERE teacher.id=? AND ${guard.sql}`).bind(teacherId,...guard.values).first();
   if(!row)fail(401,'login_required');
   const personalAccessUntil=row.personalExpiry??null;
   return json({teacherId,email,active,accessUntil:accessUntil??null,admin,csrf:account.csrf,
    personalAccessUntil,personalActive:Number(personalAccessUntil)>Date.now()});
  }
  assertClassroomWrite(request,account);
  if (action==='/issue') return await issue(request,env,account);
  if (action==='/revoke') return await revoke(request,env,account);
  if (account.teacher.admin) fail(403,'teacher_required');
  return await redeem(request,env,account);
 } catch (error) {
  return error instanceof ClassroomRequestError ? json({error:error.code},error.status) : json({error:'activation_unavailable'},503);
 }
}
