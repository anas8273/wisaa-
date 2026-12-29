// Imported only from the private review adapter, never the public router or the
// client. The API key is a selector, never a URL, asset name or user identity.
import questions from '../../../worker/private/teacher-science34.json' with {type:'json'};
import {resolveActor, actorStillAuthorized, jsonRes, errorRes, WisaaError} from './wisaa-http.mjs';

export const SAMPLE_PATH = '/api/wisaa/teacher/samples/science34';
const scope = Object.freeze({gradeId:'p5',subjectId:'science',semester:1});
const reject = () => {throw new WisaaError(403,'teacher_sample_forbidden','افتح العيّنة من محرّر المعلّم في النطاق الصحيح.');};
const canon = {gradeId:'p5',subjectId:'science',semester:'1'};
function checkRequest(original) {
  const u = new URL(original.url), h = original.headers;
  if(u.pathname !== SAMPLE_PATH || original.method !== 'GET')reject();
  if((h.has('Origin') && h.get('Origin') !== u.origin)
     || (h.has('Sec-Fetch-Site') && h.get('Sec-Fetch-Site')!=='same-origin')
     || (h.has('Sec-Fetch-Dest') && h.get('Sec-Fetch-Dest')!=='empty')
     || h.has('X-Wisaa-Teacher') || h.has('X-Wisaa-Teacher-Id') || h.has('X-Wisaa-Role'))reject();
  for(const [key,value] of u.searchParams) {
    if(!Object.hasOwn(canon,key) || value!==canon[key] || u.searchParams.getAll(key).length!==1)reject();
  }
  for(const [field,value] of [['Grade','p5'],['Grade-Id','p5'],['Subject','science'],['Subject-Id','science'],['Semester','1']]) {
    if(h.has('X-Wisaa-'+field)&&h.get('X-Wisaa-'+field)!==value)reject();
  }
}
// Native Sites creates a classroom session even for invited reviewers. That
// alone does not authorize reading answer keys. The private site owner or a
// current school staff member can use a personal workspace. A school workspace
// always requires its own active staff assignment, even for the site owner.
export async function canUseTeacherSample(db,account,schoolId=null) {
  if(!account?.teacher_id)return false;
  if(!schoolId && account.role==='owner')return true;
  const row=await db.prepare(
    "SELECT 1 ok FROM nafs_school_members WHERE teacher_id=? AND active=1 AND role IN ('teacher','principal') AND (? IS NULL OR school_id=?)"
  ).bind(account.teacher_id,schoolId,schoolId).first();
  return Boolean(row);
}
export async function privateTeacherSample(original,internal,env,ctx,actual,account) {
  try{
    if(env.NAFS_REVIEW81_PRIVATE!=='1'||!account?.teacher_id)return jsonRes({error:'not_found'},404);
    if(original.method!=='GET')return jsonRes({error:'method_not_allowed'},405,{Allow:'GET'});
    checkRequest(original);
    const a=await resolveActor(internal,env,ctx,actual);
    if(a.teacherId!==account.teacher_id || a.scopeId!==(a.schoolId?'school:'+a.schoolId:'personal:'+a.teacherId))reject();
    if(a.schoolId?!['teacher','director'].includes(a.role):a.role!=='owner')reject();
    const h=original.headers;
    if(h.has('X-Wisaa-School')&&h.get('X-Wisaa-School')!==(a.schoolId||'personal'))reject();
    if(h.has('X-Wisaa-Scope')&&h.get('X-Wisaa-Scope')!==a.scopeId&&!(h.get('X-Wisaa-Scope')==='personal'&&!a.schoolId))reject();
    if(!(await canUseTeacherSample(env.DB,account,a.schoolId)) || !(await actorStillAuthorized(env.DB,a)))reject();
    return jsonRes({...scope,questions},200,{'Cache-Control':'private, no-store','Cross-Origin-Resource-Policy':'same-origin'});
  }catch(error){return errorRes(error)}
}
