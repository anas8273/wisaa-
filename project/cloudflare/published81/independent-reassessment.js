// Fresh follow-up questions within one recorded assignment chain. This does
// not claim that a learner has never met a question elsewhere.
import {reviewedTaskId} from './reviewed-task-equivalence.mjs';
const VERSION='linked-fresh-check-v3';
// Traverse both directions. A follow-up can itself become a source; limiting
// exposure to its immediate children would forget its parent and siblings.
// UNION terminates cycles and the recursive limit bounds the database work.
export const chainCTE='WITH RECURSIVE connected(id) AS (SELECT id FROM classroom_assignments WHERE id=? AND teacher_id=? UNION SELECT CASE WHEN f.source_assignment_id=c.id THEN f.child_assignment_id ELSE f.source_assignment_id END FROM classroom_followups f JOIN connected c ON f.source_assignment_id=c.id OR f.child_assignment_id=c.id JOIN classroom_assignments p ON p.id=f.source_assignment_id JOIN classroom_assignments child ON child.id=f.child_assignment_id WHERE f.teacher_id=? AND p.teacher_id=? AND child.teacher_id=? LIMIT 202) ';
export const chainHistorySQL=chainCTE+'SELECT a.id,a.snapshot FROM connected c JOIN classroom_assignments a ON a.id=c.id WHERE a.id<>? ORDER BY a.id LIMIT 201';
export const chainCountSQL=chainCTE+'SELECT COUNT(*)-1 FROM connected';
const chainBindings=(sourceId,teacherId)=>[sourceId,teacherId,teacherId,teacherId,teacherId];
export function isReportSkillId(value){
 if(typeof value!=='string'||value.length>1024)return false;
 try{
  const parts=JSON.parse(value);
  return Array.isArray(parts)&&parts.length===2&&parts.every(part=>typeof part==='string'&&part.trim())&&JSON.stringify(parts)===value;
 }catch{return false;}
}
const reportSkillId=question=>JSON.stringify([question.group,question.skill]);

export async function checkTargetRevision(plan){
 const targets=plan.targetStudents.map(student=>student.id);
 const payload=plan.skillId?[
  plan.sourceAssignmentId,plan.skillId,plan.independence?.verified?'check':'support',
  plan.summary.submitted,plan.summary.total,targets,plan.questionIds,
  plan.activities.map(activity=>[activity.id,activity.mode]),
 ]:targets;
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(payload)));
 return Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
}
function hiddenQuestions(bank,withdrawn){
 const hidden=new Set(withdrawn);
 for(let changed=true;changed;){changed=false;for(const q of bank)if(!hidden.has(q.id)&&(hidden.has(q.baseQuestionId)||hidden.has(q.referenceQuestionId))){hidden.add(q.id);changed=true;}}
 return hidden;
}
async function withdrawnIds(env){
 try{return(await env.DB.prepare('SELECT question_id FROM nafs_content_reviews WHERE withdrawn=1').all()).results.map(q=>q.question_id);}
 catch(error){if(!/no such table[^\n]*nafs_content_reviews/i.test(String(error?.message||error)+' '+String(error?.cause?.message||'')))throw error;return[];}
}
export async function availableContent(env,bank,activities=[]){
 const hidden=hiddenQuestions(bank,await withdrawnIds(env));
 return{questions:bank.filter(q=>!hidden.has(q.id)),activities:activities.filter(a=>!(a.questionIds||[]).some(id=>hidden.has(id)))};
}
export async function remediationPlan(env,source,studentId,bank,activities,makePlan,skillId=null){
 const available=await availableContent(env,bank,activities);
 const supportQuestions=available.questions.filter(question=>!question.reservedForReassessment);
 const reservedIds=new Set(available.questions.filter(question=>question.reservedForReassessment).map(question=>question.id));
 const supportActivities=available.activities.filter(activity=>!(activity.questionIds||[]).some(id=>reservedIds.has(id)));
 const plan=makePlan(source,studentId,supportQuestions,supportActivities,skillId);
 if(skillId){
  const [,skillName]=JSON.parse(skillId);
  plan.scope='skill';
  plan.skillId=skillId;
  plan.title='متابعة مهارة · '+skillName;
  plan.criteria='تقتصر الخطة على التسليمات النهائية واحتياجات الدعم في المهارة المختارة.';
  plan.activities=plan.activities.filter(activity=>!activity.supplementary);
  if(plan.reasonCode==='no_priority')plan.reason='لم تظهر إجابات تحتاج دعمًا في هذه المهارة ضمن التسليمات الحالية.';
 }
 return source.assignment.archived?unavailable(plan,'source_archived','الاختبار المصدر مؤرشف. استعده قبل إنشاء متابعة جديدة.'):plan;
}
const normalize=value=>String(value??'').normalize('NFKC').replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/\s+/g,' ').trim();
const stable=value=>value&&typeof value==='object'?(Array.isArray(value)?value.map(stable):Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])]))):typeof value==='string'?normalize(value):value;
export function questionSignature(q,grade,subject){
 const reviewed=reviewedTaskId(q,subject);
 return reviewed?JSON.stringify([grade,subject,'reviewed-equivalent-task',reviewed]):JSON.stringify([grade,subject,normalize(q.question),stable(q.passage||null),stable(q.stimulus||null)]);
}
const signatures=(questions,grade,subject)=>questions.map(q=>questionSignature(q,grade,subject)).sort();
function unavailable(plan,code,reason,missing=[]){return{...plan,eligible:false,reasonCode:code,reason,questionIds:[],activities:[],game:null,worksheet:{...plan.worksheet,questions:[],newCount:0,reusedCount:0},independence:{version:VERSION,scope:'linked-assignment-chain',verified:false,missingSkills:missing}};}
export function selectIndependentPlan({source,plan,bank,history=[],withdrawn=[],skillKey,renderQuestion}){
 if(!plan.eligible)return unavailable(plan,plan.reasonCode,plan.reason);
 const grade=source.assignment.grade,subject=source.assignment.subject,hidden=hiddenQuestions(bank,withdrawn);
 // Withdrawing an anchor also withdraws every linked variant, including
 // multi-step variants. Do not preview a check that creation must reject.
 const excluded=new Set(signatures(source.questions,grade,subject));
 // A printed support worksheet counts as exposure even when no online support
 // assignment was issued. Reserve every question in that worksheet.
 for(const q of plan.worksheet.questions)excluded.add(questionSignature(q,grade,subject));
 for(const record of history)for(const q of record.questions)excluded.add(questionSignature(q,grade,subject));
 const candidates=new Map(),conflicts=new Set();
 for(const q of bank){
  if(q.grade!==grade||q.subject!==subject||hidden.has(q.id)||!Array.isArray(q.options)||q.options.length!==4||!Number.isInteger(q.correct)||q.correct<0||q.correct>3)continue;
  const row=renderQuestion(q),sig=questionSignature(row,grade,subject);if(excluded.has(sig))continue;
  const old=candidates.get(sig),reviewedTask=reviewedTaskId(q,subject);
  // These explicit pairs were reviewed as the same task and answer despite
  // units, punctuation or explanation wording. An arbitrary evidenceId, an
  // unreviewed exact-stem match or a contradictory duplicate ID is not exempt.
  const reviewedPair=old&&old.q.id!==q.id&&reviewedTask&&reviewedTaskId(old.q,subject)===reviewedTask;
  if(old&&!reviewedPair&&normalize(old.q.options[old.q.correct])!==normalize(q.options[q.correct])){conflicts.add(sig);continue;}
  if(!old)candidates.set(sig,{q,row,sig});
 }
 const pools=plan.skills.map(skill=>({skill,rows:[...candidates.values()].filter(r=>!conflicts.has(r.sig)&&skillKey(r.q)===skill.id).sort((a,b)=>Number(b.q.reassessment===true)-Number(a.q.reassessment===true)||a.q.id.localeCompare(b.q.id))}));
 const missing=pools.filter(p=>!p.rows.length).map(p=>p.skill.name);
 if(missing.length)return unavailable(plan,'independent_questions_exhausted','لا تتوفر أسئلة جديدة للمهارات التالية: '+missing.slice(0,6).join('، ')+(missing.length>6?'، وغيرها':'')+'. استُبعدت أسئلة القياس الأول وورقة الدعم والمتابعات المسجلة. يمكنك مواصلة التدريب؛ لم نُعد استخدام الأسئلة باسم قياس جديد.',missing);
 const chosen=[],used=new Set();for(let round=0;round<2;round++)for(const pool of pools){const row=pool.rows.find(r=>!used.has(r.sig));if(row&&chosen.length<60){chosen.push(row);used.add(row.sig);}}
 if(!chosen.length)return unavailable(plan,'independent_questions_exhausted','نفدت الأسئلة البديلة المتاحة لهذه المهارات.');
 const questions=chosen.map(r=>({...r.row,reused:false}));
 const limited=pools.filter(p=>chosen.filter(r=>skillKey(r.q)===p.skill.id).length<2).map(p=>p.skill.name);
 const depthWarnings=limited.length?['تتوفر فقرة متابعة واحدة فقط للمهارات: '+limited.slice(0,6).join('، ')+(limited.length>6?'، وغيرها':'')+'. نتيجتها مؤشر محدود يحتاج شواهد إضافية، ولا تكفي وحدها للحكم على إتقان المهارة.']:[];
 const independence={version:VERSION,scope:'linked-assignment-chain',verified:true,sourceAssignmentId:source.assignment.id,sourceSignatures:signatures(source.questions,grade,subject),selected:chosen.map(r=>({id:r.q.id,signature:r.sig})),historyCount:history.length,excludedSignatures:excluded.size,outsideChainVerified:false,printedHistoryVerified:false,...(plan.skillId?{skillId:plan.skillId}:{})};
 const title='قياس ببدائل جديدة · '+(plan.skillId?plan.skills[0].name:plan.subjectLabel);
 return{...plan,title,eligible:true,reasonCode:'ready',reason:'أسئلة مختلفة عن القياس الأول وورقة الدعم الحالية والتكليفات المرتبطة المسجلة، في المهارات نفسها.',questionIds:questions.map(q=>q.id),worksheet:{...plan.worksheet,questions,newCount:questions.length,reusedCount:0},activities:[],game:null,independence,learningTargets:plan.learningTargets.map(skill=>({...skill,questionIds:chosen.filter(r=>skillKey(r.q)===skill.skillId).map(r=>r.q.id),questionCount:chosen.filter(r=>skillKey(r.q)===skill.skillId).length})),warnings:[...plan.warnings.filter(w=>!w.includes('تتضمن الورقة أسئلة سبق')),...depthWarnings,'استُبعدت أسئلة القياس الأول وورقة الدعم الحالية وجميع التكليفات المرتبطة المسجلة. لم نتحقق من أوراق طُبعت سابقًا أو من تعرض الطالب للأسئلة خارج هذا المسار.','اختلاف الأسئلة لا يضمن تكافؤ الصعوبة، ولا يجعل الفرق في الدرجة دليلًا سببيًا على أثر الدعم.']};
}
export async function independentPlan(env,source,plan,bank,teacherId,skillKey,renderQuestion){
 if(source.assignment.archived)return unavailable(plan,'source_archived','الاختبار المصدر مؤرشف. استعده قبل إنشاء متابعة جديدة.');
 const result=await env.DB.prepare(chainHistorySQL).bind(...chainBindings(source.assignment.id,teacherId),source.assignment.id).all();
 if(result.results.length>200)return unavailable(plan,'exposure_history_limit','سجل المتابعات كبير؛ يلزم مراجعة نطاق القياس قبل إنشاء بدائل جديدة.');
 let bytes=0;const history=[];
 for(const row of result.results){bytes+=String(row.snapshot).length;if(bytes>4*1024*1024)return unavailable(plan,'exposure_history_limit','تجاوز سجل المتابعات حد التحقق الآمن لهذا القياس.');const snapshot=JSON.parse(row.snapshot);if(!Array.isArray(snapshot.questions)||snapshot.questions.length>60||snapshot.questions.some(q=>!q||typeof q!=='object'||typeof q.id!=='string'||typeof q.question!=='string'||q.passage&&typeof q.passage==='string'&&!snapshot.passages?.[q.passage]))throw Error('invalid_followup_snapshot');history.push({id:row.id,questions:snapshot.questions.map(q=>({...q,passage:q.passage?(typeof q.passage==='string'?snapshot.passages[q.passage]:q.passage):null}))});}
 const withdrawn=await withdrawnIds(env);
 return selectIndependentPlan({source,plan,bank,history,withdrawn,skillKey,renderQuestion});
}
export function independentComparison(comparison,source,followup){
 const proof=followup.independence,grade=source.assignment.grade,subject=source.assignment.subject;
 if(!proof||proof.version!==VERSION||proof.scope!=='linked-assignment-chain'||!proof.verified||proof.sourceAssignmentId!==source.assignment.id||!Array.isArray(proof.sourceSignatures)||proof.sourceSignatures.some(s=>typeof s!=='string')||!Array.isArray(proof.selected)||!proof.selected.length||proof.selected.some(q=>!q||typeof q.id!=='string'||typeof q.signature!=='string')||followup.assignment.kind!=='test'||source.assignment.grade!==followup.assignment.grade||source.assignment.subject!==followup.assignment.subject)return comparison;
 const before=signatures(source.questions,grade,subject),after=followup.questions.map(q=>({id:q.id,signature:questionSignature(q,grade,subject)}));
 const repeat=after.filter(q=>before.includes(q.signature)).length;
 if(repeat||(proof.skillId!==undefined&&(!isReportSkillId(proof.skillId)||!source.questions.some(q=>reportSkillId(q)===proof.skillId)||followup.questions.some(q=>reportSkillId(q)!==proof.skillId)))||JSON.stringify(before)!==JSON.stringify(proof.sourceSignatures)||JSON.stringify(after.slice().sort((a,b)=>a.id.localeCompare(b.id)))!==JSON.stringify(proof.selected.slice().sort((a,b)=>a.id.localeCompare(b.id))))return{...comparison,independentCheck:false,exposureVerified:false};
 return{...comparison,repeatedQuestionCount:0,independentCheck:true,exposureVerified:true,exposureScope:'linked-assignment-chain',outsideChainVerified:false,printedHistoryVerified:false,warnings:[...comparison.warnings.filter(w=>!w.includes('لم يُتحقق من عدم تعرّض الطالب')),'تأكد عدم تكرار أسئلة القياس الأول وورقة الدعم المتاحة وقت الإصدار والتكليفات المرتبطة المسجلة. الأوراق المطبوعة سابقًا والتعرض خارج المسار وتكافؤ الصعوبة غير متحقق منها.']};
}
