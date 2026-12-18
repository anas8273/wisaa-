/** Period reports: deterministic figures; aggregate-only AI narration. */
const MAX_TESTS=100,MAX_ATTEMPTS=4000;
const ORIGIN='https://upgrade-nafes.top';
const text=v=>typeof v==='string'?v.normalize('NFKC').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,'').trim():'';
const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)))),b=>b.toString(16).padStart(2,'0')).join('');
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
class ReportError extends Error{constructor(status,code){super(code);this.status=status;this.code=code;}}
const fail=(status,code)=>{throw new ReportError(status,code);};
const paths={g3:['reading','math'],g6:['reading','math','science'],g9:['reading','math','science']};
const grades={g3:'الثالث الابتدائي',g6:'السادس الابتدائي',g9:'الثالث المتوسط'},subjects={reading:'القراءة',math:'الرياضيات',science:'العلوم'};
export function validatePeriod(value){
 if(!value||Array.isArray(value)||typeof value!=='object'||Object.keys(value).some(k=>!['from','to','grade','subject','kind','ai'].includes(k)))fail(400,'invalid_period');
 const data={...value,kind:value.kind||'test',ai:value.ai===true};
 if(!paths[data.grade]?.includes(data.subject)||!['test','practice'].includes(data.kind)||value.ai!==undefined&&typeof value.ai!=='boolean')fail(400,'invalid_period');
 for(const key of ['from','to']){const v=data[key];if(typeof v!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v+'T00:00:00Z'))||new Date(v+'T00:00:00Z').toISOString().slice(0,10)!==v)fail(400,'invalid_period');}
 const start=Date.parse(data.from+'T00:00:00+03:00'),end=Date.parse(data.to+'T00:00:00+03:00')+86400000;
 if(end<=start||end-start>31*86400000)fail(400,'period_too_wide');
 return {...data,start,end};
}
async function identity(request,env,previous){
 const r=await previous.fetch(new Request((env.CLASSROOM_ORIGIN||ORIGIN)+'/api/classroom/me',{headers:request.headers}),env);
 if(!r.ok)fail(r.status===401?401:503,r.status===401?'login_required':'account_unavailable');
 const me=await r.json();if(!/^[a-f0-9]{32}$/.test(me.teacher?.id)||typeof me.csrf!=='string')fail(401,'login_required');return me;
}
async function body(request){
 if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')fail(415,'json_required');
 if(Number(request.headers.get('content-length')||0)>2048)fail(413,'report_too_large');
 let n=0,result='';const reader=request.body?.getReader(),decoder=new TextDecoder();if(!reader)fail(400,'invalid_period');
 for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>2048){await reader.cancel();fail(413,'report_too_large');}result+=decoder.decode(value,{stream:true});}result+=decoder.decode();
 try{return JSON.parse(result);}catch{fail(400,'invalid_period');}
}
export function aggregate(assignments,rows,period){
 const byId=new Map(assignments.map(a=>[a.id,a])),skills=new Map(),counts=new Map(),snapshots=new Map();
 let submitted=0,pending=0,correct=0,total=0,unanswered=0,assisted=0;
 for(const a of assignments){let snapshot;try{snapshot=JSON.parse(a.snapshot);}catch{fail(503,'invalid_saved_report');}
  if(!Array.isArray(snapshot.questions)||snapshot.questions.length>60||snapshot.questions.some(q=>!q?.id||!Array.isArray(q.options)||q.options.length!==4||!Number.isInteger(q.correct)||q.correct<0||q.correct>3)||new Set(snapshot.questions.map(q=>q.id)).size!==snapshot.questions.length)fail(503,'invalid_saved_report');
  snapshots.set(a.id,snapshot.questions);counts.set(a.id,{id:a.id,title:text(a.title).slice(0,160),submitted:0,pending:0,score:0,total:0});}
 for(const row of rows){const a=byId.get(row.assignment_id);if(!a)fail(503,'invalid_saved_report');const c=counts.get(a.id);
  if(row.submitted_at===null||row.submitted_at===undefined){if(a.created_at>=period.start&&a.created_at<period.end){pending++;c.pending++;}continue;}
  if(row.submitted_at<period.start||row.submitted_at>=period.end)continue;
  const questions=snapshots.get(a.id);let answers;try{answers=JSON.parse(row.answers);}catch{fail(503,'invalid_saved_report');}
  if(!answers||Array.isArray(answers)||typeof answers!=='object')fail(503,'invalid_saved_report');
  let score=0;for(const q of questions){const v=answers[q.id]?.choice;if(v!==null&&v!==undefined&&(!Number.isInteger(v)||v<0||v>3))fail(503,'invalid_saved_report');if(v===q.correct)score++;}
  if(score!==Number(row.score)||questions.length!==Number(row.total))fail(503,'report_integrity_mismatch');
  submitted++;c.submitted++;c.score+=score;c.total+=questions.length;correct+=score;total+=questions.length;
  for(const q of questions){const answer=answers[q.id]||{},valid=Number.isInteger(answer.choice),ok=answer.choice===q.correct,key=JSON.stringify([a.grade,a.subject,q.group||'',q.skill||'']);
   if(!skills.has(key))skills.set(key,{key,name:text(q.skill||'مهارة غير مصنفة').slice(0,160),group:text(q.group||'').slice(0,120),correct:0,opportunities:0,unanswered:0,assisted:0,questionIds:new Set()});
   const skill=skills.get(key);skill.correct+=ok?1:0;skill.opportunities++;skill.unanswered+=valid?0:1;skill.assisted+=answer.assisted===true?1:0;skill.questionIds.add(q.id);unanswered+=valid?0:1;assisted+=answer.assisted===true?1:0;
  }
 }
 const grouped=[...skills.values()].map(s=>({...s,questionIds:[...s.questionIds],questionCount:s.questionIds.size,percent:s.opportunities?Math.round(s.correct*1000/s.opportunities)/10:null})).sort((a,b)=>(a.percent??101)-(b.percent??101)||b.opportunities-a.opportunities||a.name.localeCompare(b.name,'ar')).map((s,i)=>({...s,id:'w'+i}));
 return {summary:{tests:assignments.length,submitted,pending,correct,total,unanswered,assisted,percent:total?Math.round(correct*1000/total)/10:null},skills:grouped,tests:[...counts.values()]};
}
const validNarrativeText=v=>typeof v==='string'&&v.trim().length>=3&&v.length<=500&&!/[0-9٠-٩]|[%٪]|https?:|www\.|<[^>]*>|[\w.+-]+@[\w.-]+\.[A-Za-z]{2}|إتقان كامل|اتقان كامل|تشخيص|معتمد رسمي/i.test(v);
export function validateNarrative(value,allowed){
 if(!value||Array.isArray(value)||Object.keys(value).sort().join(',')!=='actions,nextCheck,overview'||!validNarrativeText(value.overview)||!validNarrativeText(value.nextCheck)||!Array.isArray(value.actions)||value.actions.length<1||value.actions.length>3)fail(502,'ai_invalid_output');
 const seen=new Set();for(const a of value.actions){if(!a||Object.keys(a).sort().join(',')!=='action,skillId'||!allowed.includes(a.skillId)||seen.has(a.skillId)||!validNarrativeText(a.action))fail(502,'ai_invalid_output');seen.add(a.skillId);}
 return {overview:value.overview.trim(),actions:value.actions.map(a=>({skillId:a.skillId,action:a.action.trim()})),nextCheck:value.nextCheck.trim()};
}
export function aiInput(report,period){return {task:'اكتب قراءة تربوية موجزة لفترة زمنية، وإجراءات متابعة عملية مرتبطة بالمهارات المعطاة. لا تكرر الأعداد أو النسب ولا تكتب أرقامًا؛ تعرضها المنصة من الحسابات. استخدم معرف المهارة في كل إجراء. إذا لم توجد أخطاء اقترح إثراءً وتحققًا لاحقًا دون اختلاق ضعف. لا تخلط نتائج التدريب والاختبار. لا تدع السببية أو الإتقان الكامل أو الاعتماد الرسمي. لا تتناول أسماء أو تشخيصًا للطلاب. لم تسجل المنصة حصصًا منفذة فلا تدع تنفيذها. هذه نتائج عينة أسئلة فقط.',grade:grades[period.grade],subject:subjects[period.subject],kind:period.kind,summary:report.summary,skills:report.skills.slice(0,12).map(s=>({id:s.id,name:s.name,group:s.group,correct:s.correct,opportunities:s.opportunities,questionCount:s.questionCount,unanswered:s.unanswered,assisted:s.assisted}))};}
export async function reportFetch(request,env,ctx,{previous,runAI}){try{
 if(new URL(request.url).origin!==(env.CLASSROOM_ORIGIN||ORIGIN))fail(403,'invalid_origin');
 if(request.method!=='POST')return reply({error:'method_not_allowed'},405);
 const origin=request.headers.get('Origin');if(origin!==(env.CLASSROOM_ORIGIN||ORIGIN)||request.headers.get('sec-fetch-site')==='cross-site')fail(403,'invalid_origin');
 const me=await identity(request,env,previous);if(!me.csrf||request.headers.get('X-CSRF-Token')!==me.csrf)fail(403,'csrf_rejected');
 const p=validatePeriod(await body(request)),teacher=me.teacher;
 if(!teacher.active&&!/^[a-f0-9]{32}$/.test(teacher.trialAssignmentId||''))fail(403,'no_report_access');
 const leaseKey='weekly-report:'+teacher.id+':'+Math.floor(Date.now()/60000),limit=await env.DB.prepare('INSERT INTO classroom_limits(key,count,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count').bind(leaseKey,(Math.floor(Date.now()/60000)+2)*60).first();if(limit.count>10)fail(429,'too_many_attempts');
 const restrictions=teacher.active?'':' AND a.id=?',params=[teacher.id,p.grade,p.subject,p.kind,...teacher.active?[]:[teacher.trialAssignmentId],p.start,p.end,p.start,p.end];
 const query='SELECT a.id,a.title,a.grade,a.subject,a.kind,a.snapshot,a.created_at FROM classroom_assignments a WHERE a.teacher_id=? AND a.archived=0 AND a.grade=? AND a.subject=? AND a.kind=?'+restrictions+' AND ((a.created_at>=? AND a.created_at<?) OR EXISTS(SELECT 1 FROM classroom_students st JOIN classroom_submissions z ON z.student_id=st.id WHERE st.assignment_id=a.id AND z.submitted_at>=? AND z.submitted_at<?)) ORDER BY a.created_at DESC,a.id LIMIT 101';
 const a=await env.DB.prepare(query).bind(...params).all(),assignments=a.results;if(assignments.length>MAX_TESTS)fail(400,'period_too_wide');
 let rows=[];if(assignments.length){const ids=assignments.map(a=>a.id),r=await env.DB.prepare('SELECT s.assignment_id,z.answers,z.score,z.total,z.submitted_at FROM classroom_students s LEFT JOIN classroom_submissions z ON z.student_id=s.id JOIN classroom_assignments a ON a.id=s.assignment_id WHERE a.teacher_id=? AND a.archived=0 AND s.assignment_id IN ('+ids.map(()=>'?').join(',')+') AND ((z.submitted_at>=? AND z.submitted_at<?) OR (z.student_id IS NULL AND a.created_at>=? AND a.created_at<?)) ORDER BY s.assignment_id,s.id LIMIT 4001').bind(teacher.id,...ids,p.start,p.end,p.start,p.end).all();rows=r.results;if(rows.length>MAX_ATTEMPTS)fail(400,'period_too_wide');}
 const report=aggregate(assignments,rows,p),fingerprint=await hash({teacherId:teacher.id,period:p,report}),generatedAt=Date.now();let ai={status:p.ai?'not_available':'not_requested'};
 if(p.ai&&report.summary.submitted&&report.summary.total&&teacher.active&&env.CLASSROOM_AI_ENABLED==='1'){
  const input=aiInput(report,p),ids=input.skills.map(s=>s.id),schema={type:'object',additionalProperties:false,properties:{overview:{type:'string',minLength:3,maxLength:500},actions:{type:'array',minItems:1,maxItems:3,items:{type:'object',additionalProperties:false,properties:{skillId:{type:'string',enum:ids},action:{type:'string',minLength:3,maxLength:500}},required:['skillId','action']}},nextCheck:{type:'string',minLength:3,maxLength:500}},required:['overview','actions','nextCheck']};
  try{const result=await runAI(env,teacher,'weekly-insights-v1',input,schema,v=>validateNarrative(v,ids),{maxTokens:1600,maxInputBytes:14000});ai={status:'generated',...result,privacy:'aggregate-only'};}catch(error){ai={status:'unavailable',code:['ai_daily_limit','ai_busy'].includes(error.code||error.message)?(error.code||error.message):'ai_unavailable'};}
 }else if(p.ai&&!report.summary.submitted)ai={status:'no_results'};
 if(assignments.length){const still=await env.DB.prepare('SELECT COUNT(*) AS n FROM classroom_assignments WHERE teacher_id=? AND archived=0 AND id IN ('+assignments.map(()=>'?').join(',')+')').bind(teacher.id,...assignments.map(a=>a.id)).first();if(Number(still?.n)!==assignments.length)fail(409,'report_scope_changed');}
 const refreshed=await identity(request,env,previous);if(refreshed.teacher.id!==teacher.id||!!refreshed.teacher.active!==!!teacher.active||!refreshed.teacher.active&&refreshed.teacher.trialAssignmentId!==teacher.trialAssignmentId)fail(403,'report_access_changed');
 return reply({version:'weekly-report-v1',teacher:{id:teacher.id,name:teacher.name,school:teacher.school},period:{from:p.from,to:p.to,grade:p.grade,subject:p.subject,kind:p.kind,timeZone:'Asia/Riyadh'},generatedAt,fingerprint,...report,ai,methodology:'submitted-in-period;pending-only-new-tests;participations-not-unique-students;weighted-correct-not-mastery'});
 }catch(error){return reply({error:error instanceof ReportError?error.code:'report_unavailable'},error instanceof ReportError?error.status:503);}}
