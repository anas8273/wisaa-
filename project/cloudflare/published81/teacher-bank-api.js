import {teacherAccessExpiration} from './teacher-access-sql.mjs';
import {
 CLASSROOM_DB_NOW as now, ClassroomRequestError, assertClassroomWrite, classroomJsonInput,
 classroomSessionWhere, readClassroomAccount, requireClassroomOrigin,
} from './classroom-account.mjs';
import {schoolTeacherAccessWhere} from './plans-api.js';
import {withUnifiedShell} from './nafs-shell.mjs';
import {bankFigures,readBankStimulus} from './teacher-bank-stimuli.mjs';
import {bankPaper,bankPaperCss,bankPaperJs} from './teacher-bank-paper.mjs';

export const teacherBankLimit = 100;
const api = '/api/classroom/teacher-bank';
const pagePath = '/teacher-bank';
const idPattern = /^tq-[a-f0-9]{32}$/;
const headers = {
 'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow, noarchive',
};
const json = (body,status=200) => Response.json(body,{status,headers});
const fail = (status,code) => {throw new ClassroomRequestError(status,code);};

function text(value, min, max) {
 if (typeof value !== 'string') fail(400,'invalid_question');
 const normalized = value.normalize('NFC').trim();
 if (normalized.length < min || normalized.length > max || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(normalized)) {
  fail(400,'invalid_question');
 }
 return normalized;
}

function pathValid(grade,subject) {
 return ['g3','g6','g9'].includes(grade) && ['math','reading','science'].includes(subject) &&
  !(grade==='g3' && subject==='science');
}

function editable(data,previous={}) {
 if (!pathValid(data.grade,data.subject) || !Array.isArray(data.options) || data.options.length!==4 ||
     !Number.isInteger(data.correct) || data.correct<0 || data.correct>3) fail(400,'invalid_question');
 const options = data.options.map(value=>text(value,1,220));
 if (new Set(options.map(option=>option.toLowerCase().replace(/\s+/gu,' '))).size!==4) fail(400,'duplicate_options');
 return {
  grade:data.grade,subject:data.subject,question:text(data.question,3,500),options,
  correct:data.correct,explanation:text(data.explanation,2,850),
  skill:text(data.skill,1,100),group:text(data.group,1,100),
  stimulus:readBankStimulus(Object.hasOwn(data,'stimulus')?data.stimulus:previous.stimulus,text,fail),
  equation:text(Object.hasOwn(data,'equation')?data.equation:previous.equation??'',0,160),
 };
}

function writeGuard(env, account, trialAssignmentId) {
 const session=classroomSessionWhere(account);
 const school=env.CLASSROOM_PLANS_ENABLED==='1'&&env.CLASSROOM_SCHOOL_ENABLED==='1'
  ? ' OR '+schoolTeacherAccessWhere('bank_teacher.id') : '';
 const trial=trialAssignmentId?' OR EXISTS(SELECT 1 FROM classroom_trial_tests trial WHERE trial.teacher_id=bank_teacher.id AND trial.assignment_id=?)':'';
 return {
  sql:session.sql+' AND EXISTS(SELECT 1 FROM classroom_teachers bank_teacher LEFT JOIN classroom_access bank_access ON bank_access.email=bank_teacher.email WHERE bank_teacher.id=? AND (bank_teacher.email=? OR '+teacherAccessExpiration('bank_teacher','bank_access')+'>'+now+school+trial+'))',
  values:[...session.values,account.teacher.id,(env.CLASSROOM_ADMIN_EMAIL||'').trim().toLowerCase(),...(trialAssignmentId?[trialAssignmentId]:[])],
 };
}

function project(row) {
 return {
  id:row.id,grade:row.grade,subject:row.subject,question:row.question,options:JSON.parse(row.options_json),
  correct:row.correct,explanation:row.explanation,skill:row.skill,group:row.group_name,
  revision:row.revision,archived:row.archived===1,updatedAt:row.updated_at,
  ...(row.stimulus_json?{stimulus:JSON.parse(row.stimulus_json)}:{}),...(row.equation?{equation:row.equation}:{}),
 };
}
const questionWithStimulus='SELECT q.*,media.stimulus_json,media.equation FROM classroom_teacher_questions q LEFT JOIN classroom_teacher_question_stimuli media ON media.question_id=q.id ';
const activePathCapacity='(SELECT COUNT(*) FROM classroom_teacher_questions bank_count WHERE bank_count.teacher_id=? AND bank_count.grade=? AND bank_count.subject=? AND bank_count.archived=0 AND bank_count.id<>?)<'+teacherBankLimit;

async function list(db,account,url) {
 const grade=url.searchParams.get('grade'),subject=url.searchParams.get('subject');
 const archived=url.searchParams.get('archived')==='1', rawOffset=url.searchParams.get('offset')||'0';
 if (!pathValid(grade,subject) || !/^\d{1,6}$/.test(rawOffset)) fail(400,'invalid_bank_filter');
 const session=classroomSessionWhere(account), offset=Number(rawOffset), limit=25;
 const rows=await db.prepare(questionWithStimulus+'WHERE q.teacher_id=? AND q.grade=? AND q.subject=? AND q.archived=? AND '+session.sql+' ORDER BY q.updated_at DESC,q.id LIMIT ? OFFSET ?')
  .bind(account.teacher.id,grade,subject,Number(archived),...session.values,limit+1,offset).all();
 return json({ownerId:account.teacher.id,items:rows.results.slice(0,limit).map(project),hasMore:rows.results.length>limit,activeLimit:teacherBankLimit});
}

async function getOwned(db, account, id) {
 const session=classroomSessionWhere(account);
 return db.prepare(questionWithStimulus+'WHERE q.id=? AND q.teacher_id=? AND '+session.sql)
  .bind(id,account.teacher.id,...session.values).first();
}

function values(item) {
 return [item.grade,item.subject,item.question,JSON.stringify(item.options),item.correct,item.explanation,item.skill,item.group];
}

function sameQuestion(row,item) {
 return !row.archived && (row.equation??'')===item.equation &&
  (row.stimulus_json??null)===(item.stimulus?JSON.stringify(item.stimulus):null) &&
  JSON.stringify(values(project(row)))===JSON.stringify(values(item));
}

async function saveWithStimulus(db,write,id,owner,revision,item) {
 const stimulus=item.stimulus?JSON.stringify(item.stimulus):null;
 const current='changes()=1 AND EXISTS(SELECT 1 FROM classroom_teacher_questions WHERE id=? AND teacher_id=? AND revision=?)';
 const linked=stimulus||item.equation
  ? db.prepare('INSERT INTO classroom_teacher_question_stimuli(question_id,stimulus_json,equation) SELECT ?,?,? WHERE '+current+
    ' ON CONFLICT(question_id) DO UPDATE SET stimulus_json=excluded.stimulus_json,equation=excluded.equation')
    .bind(id,stimulus,item.equation,id,owner,revision)
  : db.prepare('DELETE FROM classroom_teacher_question_stimuli WHERE question_id=? AND '+current).bind(id,id,owner,revision);
 const [result]=await db.batch([write,linked]);
 const row=result.results[0];
 return row?{...row,stimulus_json:stimulus,equation:item.equation}:null;
}

async function writeFailure(db, env, account, id) {
 const auth=writeGuard(env,account);
 if (!(await db.prepare('SELECT 1 AS ok WHERE '+auth.sql).bind(...auth.values).first())) fail(403,'subscription_required');
 if (!await getOwned(db,account,id)) fail(404,'question_not_found');
 fail(409,'question_changed_or_capacity');
}

async function create(db, env, account, data) {
 if (typeof data.id!=='string' || !idPattern.test(data.id)) fail(400,'invalid_question_id');
 const item=editable(data), auth=writeGuard(env,account);
 const write=db.prepare(`INSERT INTO classroom_teacher_questions
  (id,teacher_id,grade,subject,question,options_json,correct,explanation,skill,group_name,created_at,updated_at)
  SELECT ?,?,?,?,?,?,?,?,?,?,${now},${now} WHERE ${auth.sql} AND ${activePathCapacity}
  ON CONFLICT(id) DO NOTHING RETURNING *`).bind(data.id,account.teacher.id,...values(item),...auth.values,
   account.teacher.id,item.grade,item.subject,data.id);
 const row=await saveWithStimulus(db,write,data.id,account.teacher.id,1,item);
 if (row) return json({item:project(row),reused:false},201);
 const existing=await getOwned(db,account,data.id);
 const writable=await db.prepare('SELECT 1 AS ok WHERE '+auth.sql).bind(...auth.values).first();
 if (!writable) fail(403,'subscription_required');
 if (existing && existing.revision===1 && sameQuestion(existing,item)) {
  return json({item:project(existing),reused:true});
 }
 fail(409,'question_changed_or_capacity');
}

async function change(db,env,account,id,method,data) {
 if (!Number.isSafeInteger(data.revision) || data.revision<1) fail(400,'invalid_question_revision');
 const original=await getOwned(db,account,id);
 if (!original) fail(404,'question_not_found');
 const auth=writeGuard(env,account);
 let sql, params, capacity, item;
 if (method==='PATCH') {
  if (typeof data.archived!=='boolean') fail(400,'invalid_question');
  sql='archived=?';
  params=[Number(data.archived)];
  capacity=data.archived?null:[original.grade,original.subject];
 } else {
  item=editable(data,project(original));
  if (original.archived) fail(409,'question_archived');
  sql='grade=?,subject=?,question=?,options_json=?,correct=?,explanation=?,skill=?,group_name=?';
  params=values(item);
  capacity=[item.grade,item.subject];
 }
 const write=db.prepare('UPDATE classroom_teacher_questions SET '+sql+',revision=revision+1,updated_at='+now+
  ' WHERE id=? AND teacher_id=? AND revision=? AND '+auth.sql+(capacity?' AND '+activePathCapacity:'')+' RETURNING *')
  .bind(...params,id,account.teacher.id,data.revision,...auth.values,...(capacity?[account.teacher.id,...capacity,id]:[]));
 const row=item?await saveWithStimulus(db,write,id,account.teacher.id,data.revision+1,item):await write.first();
 if (row) return json({item:project({...original,...row})});
 if (item) {
  const current=await getOwned(db,account,id);
  if (current?.revision===data.revision+1 && sameQuestion(current,item) &&
      await db.prepare('SELECT 1 AS ok WHERE '+auth.sql).bind(...auth.values).first()) {
   return json({item:project(current),reused:true});
  }
 }
 return writeFailure(db,env,account,id);
}

export async function routeTeacherBank(request,env,ctx,{previous,page,client,style}) {
 const url=new URL(request.url), path=url.pathname;
 const paper=path.match(/^\/teacher-bank\/papers\/([a-f0-9]{32})\/(student|key)$/);
 const paperAsset={'/teacher-bank-paper.css':[bankPaperCss,'text/css'],'/teacher-bank-paper.js':[bankPaperJs,'application/javascript']}[path];
 const asset = paperAsset||{[pagePath]:[page,'text/html'],[pagePath+'.js']:[client,'application/javascript'],[pagePath+'.css']:[style,'text/css']}[path];
 if (!asset && !paper && path!==api && !path.startsWith(api+'/')) return null;
 if (!paper&&!paperAsset&&env.CLASSROOM_TEACHER_BANK_ENABLED!=='1') return json({error:'not_found'},404);
 try {
  requireClassroomOrigin(request,env);
  const method=request.method;
  if (asset) {
   if (!['GET','HEAD'].includes(method)) fail(405,'method_not_allowed');
   const body = path === pagePath ? withUnifiedShell(asset[0], {
    header: {active: '/teacher-bank', mode: 'teacher', skipTarget: '#main-content', navLabel: 'تنقل المعلم', extraLinks: [['/teacher-bank', 'بنك أسئلتي'], ['/classroom#new', 'إنشاء تكليف']]},
    footer: true,
    flags: {
     school: env.CLASSROOM_PLANS_ENABLED === '1' && env.CLASSROOM_SCHOOL_ENABLED === '1',
     teacherBank: env.CLASSROOM_TEACHER_BANK_ENABLED === '1',
     family: env.CLASSROOM_PLANS_ENABLED === '1' && env.CLASSROOM_FAMILY_ENABLED === '1',
     activation: env.CLASSROOM_ACTIVATION_ENABLED === '1',
    },
   }) : asset[0];
   return new Response(method==='HEAD'?null:body,{headers:{...headers,
    'Content-Type':asset[1]+'; charset=utf-8',
    'X-Frame-Options':'DENY',
    'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
   }});
  }
  const account=await readClassroomAccount(request,env,ctx,previous);
  if(paper){
   if(!['GET','HEAD'].includes(method))fail(405,'method_not_allowed');
   const [,assignmentId,kind]=paper,guard=writeGuard(env,account,assignmentId);
   const row=await env.DB.prepare('SELECT id,title,grade,subject,kind,snapshot FROM classroom_assignments WHERE id=? AND teacher_id=? AND '+guard.sql)
    .bind(assignmentId,account.teacher.id,...guard.values).first();
   if(!row)fail(404,'assignment_not_found');
   const document=bankPaper(row,account.teacher,kind==='key');
   if(!document)fail(409,'no_assignment_questions');
   return new Response(method==='HEAD'?null:document,{headers:{...headers,
    'Content-Type':'text/html; charset=utf-8',
    'X-Frame-Options':'DENY',
    'Content-Security-Policy':"default-src 'none'; img-src 'self'; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
   }});
  }
  if (method==='GET' && path===api) return list(env.DB,account,url);
  if (method==='GET' && path===api+'/context') {
   return json({ownerId:account.teacher.id,csrf:account.csrf,active:account.teacher.active===true,limit:teacherBankLimit,figures:bankFigures});
  }
  const id=path.startsWith(api+'/')?path.slice(api.length+1):'';
  if (method==='GET' && idPattern.test(id)) {
   const item=await getOwned(env.DB,account,id);
   if (!item) fail(404,'question_not_found');
   return json({item:project(item)});
  }
  if ((method==='POST'&&path===api) || (['PUT','PATCH'].includes(method)&&idPattern.test(id))) {
   assertClassroomWrite(request,account);
   if (account.teacher.active!==true) fail(403,'subscription_required');
   const data=await classroomJsonInput(request,40*1024);
   return method==='POST'?await create(env.DB,env,account,data):await change(env.DB,env,account,id,method,data);
  }
  fail(404,'not_found');
 } catch (error) {
  return error instanceof ClassroomRequestError?json({error:error.code},error.status):json({error:'teacher_bank_unavailable'},503);
 }
}
