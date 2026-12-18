import {parse} from 'acorn';
import {createHash} from 'node:crypto';
import {chainCountSQL} from './independent-reassessment.js';
const sha=s=>createHash('sha256').update(s).digest('hex');
export function patchIndependentReassessmentKernel(source){
 const ast=parse(source,{ecmaVersion:'latest',sourceType:'module'});
 for(const name of ['xg','E2','Q6','mg','pg'])if(ast.body.filter(n=>n.type==='FunctionDeclaration'&&n.id.name===name).length!==1)throw Error('independent_kernel_boundary_changed:'+name);
 let code=source;const changes=[];
 function replace(before,after,label){if(code.split(before).length!==2)throw Error('independent_kernel_changed:'+label);code=code.replace(before,()=>after);changes.push(label);}
 const planNode=ast.body.find(n=>n.type==='FunctionDeclaration'&&n.id.name==='E2'),originalPlan=source.slice(planNode.start,planNode.end);
 if((originalPlan.match(/\bb0\b/g)||[]).length!==3||(originalPlan.match(/\bn4\b/g)||[]).length!==1)throw Error('remediation_bank_boundary_changed');
 const plannerHeader='function E2(u,e=""){',affectedFilter='.filter(x=>x.affected>0).sort(';
 if(originalPlan.split(affectedFilter).length!==2)throw Error('remediation_skill_boundary_changed');
 replace(originalPlan,originalPlan
  .replace(plannerHeader,'function E2(u,e="",availableBank=null,availableActivities=null,reportSkillId=null){if(reportSkillId!==null&&!u.questions.some(question=>lu(question)===reportSkillId))B(404,"report_skill_not_found");')
  .replace(affectedFilter,'.filter(x=>x.affected>0&&(reportSkillId===null||x.id===reportSkillId)).sort(')
  .replace(/\bb0\b/g,'(availableBank||b0)').replace(/\bn4\b/g,'(availableActivities||n4)'),
  'allow-filtered-bank-and-exact-report-skill');
 replace('["sourceAssignmentId","studentId","stage"].includes(RA)','["sourceAssignmentId","studentId","stage","targetRevision","skillId"].includes(RA)','accept-optional-skill-and-approval-revision');
 replace('TA=E2(zA,S.studentId||""),QA=pg(TA,{grade:D,subject:f,questionIds:y,activities:$,students:R});',[
  'reportSkillId=S.skillId===void 0?null:S.skillId;',
  'if(S.skillId!==void 0&&(!isReportSkillId(reportSkillId)||S.studentId||S.targetRevision===void 0))B(400,"invalid_remediation");',
  'const supportPlan=await remediationPlan(e,zA,S.studentId||"",b0,n4,E2,reportSkillId);',
  'const TA=iu==="check"?await independentPlan(e,zA,supportPlan,b0,l.id,lu,q=>gg(q,new Set())):supportPlan;',
  'if(S.targetRevision!==void 0){',
  '(iu!=="check"&&reportSkillId===null||typeof S.targetRevision!=="string"||!/^[a-f0-9]{64}$/.test(S.targetRevision))&&B(400,"invalid_remediation");',
  'const sameActivities=reportSkillId===null||JSON.stringify(TA.activities.map(activity=>[activity.id,activity.mode]))===JSON.stringify($.map(activity=>[activity.id,activity.mode]));',
  '(!TA.eligible||await checkTargetRevision(TA)!==S.targetRevision||JSON.stringify(TA.questionIds)!==JSON.stringify(y)||!sameActivities)&&B(409,"draft_stale");}',
  'const QA=pg(TA,{grade:D,subject:f,questionIds:y,activities:$,students:R});',
 ].join(''),'recompute-scoped-plan-before-creation');
 replace('zA=await Q6(e,Uu,l)','zA=Uu.archived?B(404,"assignment_not_found"):await Q6(e,Uu,l)','reject-archived-followup-source');
 replace('if(r)return z(E2(m,s.searchParams.get("student")||""));',[
  'if(r){const studentId=s.searchParams.get("student")||"",skillId=s.searchParams.get("skillId");',
  'if(skillId!==null&&(!isReportSkillId(skillId)||studentId||s.searchParams.getAll("skillId").length!==1))B(400,"invalid_report_skill");',
  'const support=await remediationPlan(e,m,studentId,b0,n4,E2,skillId);',
  'const plan=s.searchParams.get("stage")==="check"?await independentPlan(e,m,support,b0,l.id,lu,q=>gg(q,new Set())):support;',
  'return z(skillId&&plan.eligible?{...plan,targetRevision:await checkTargetRevision(plan)}:plan);}',
 ].join(''),'authenticated-scoped-remediation-preview');
 replace('await lg(e,l,E2(m,b.studentId||""))','await lg(e,l,await remediationPlan(e,m,b.studentId||"",b0,n4,E2))','filter-withdrawn-remediation-insights');
 replace('let l=s.searchParams.get("grade"),c=s.searchParams.get("subject");return z({grades:X0,subjects:e0,questions:b0.filter(m=>','let l=s.searchParams.get("grade"),c=s.searchParams.get("subject"),available=await availableContent(e,b0,n4);return z({grades:X0,subjects:e0,questions:available.questions.filter(m=>!m.reservedForReassessment&&','filter-withdrawn-and-reserved-teacher-catalog');
 replace('activities:n4.filter(m=>m.grade===l&&m.subject===c).map','activities:available.activities.filter(m=>m.grade===l&&m.subject===c).map','filter-withdrawn-teacher-activities');
 replace('new Set(x.map(S=>S.id)).size!==x.length&&B(400,"duplicate_activity");let q=null;','new Set(x.map(S=>S.id)).size!==x.length&&B(400,"duplicate_activity");const available=await availableContent(e,b0,n4),allowedQuestions=new Set(available.questions.map(question=>question.id)),allowedActivities=new Set(available.activities.map(activity=>activity.id));(K.some(question=>!allowedQuestions.has(question.id))||x.some(activity=>!allowedActivities.has(activity.id)))&&B(409,"content_withdrawn");let q=null;','revalidate-question-and-activity-availability-at-creation');
 replace('Object.keys(b.answers).some(f=>!m.questions.some(E=>E.id===f))','Object.entries(b.answers).some(([id,answer])=>!m.questions.some(question=>question.id===id)||answer!==null&&(typeof answer!=="object"||Array.isArray(answer)))','reject-malformed-answer-values-before-finalization');
 replace('q={sourceId:Uu.id,studentId:S.studentId||"",stage:iu,...QA}','q={sourceId:Uu.id,studentId:S.studentId||"",stage:iu,reportSkillId,independence:TA.independence||null,approvedSubmittedCount:S.targetRevision===void 0?null:zA.students.filter(U6).length,...QA}','retain-server-proof');
 replace('...QA}}let L=c.dueAt','...QA}}if(q?.stage!=="check"&&K.some(question=>question.reservedForReassessment))B(400,"invalid_questions");let L=c.dueAt','keep-reserved-questions-out-of-ordinary-assignments');
 replace('ju={questions:K,activities:x,passages:','ju={independence:q?.stage==="check"?q.independence:null,...(q?.reportSkillId?{remediationSkillId:q.reportSkillId}:{}),questions:K,activities:x,passages:','snapshot-server-proof');
 replace('return{assignment:{...r4(e),url:Iu(u)+"/classroom.html#join/"+e.share_code},teacher:','return{independence:n.independence||null,...(isReportSkillId(n.remediationSkillId)?{remediationSkillId:n.remediationSkillId}:{}),assignment:{...r4(e),url:Iu(u)+"/classroom.html#join/"+e.share_code},teacher:','return-proof-to-comparison');
 replace('title:R.title,stage:y.stage,createdAt:y.created_at,students:K.length','title:R.title,stage:y.stage,...(W.remediationSkillId?{skillId:W.remediationSkillId}:{}),createdAt:y.created_at,students:K.length','report-scoped-follow-up-evidence');
 const followupsSelection='SELECT * FROM classroom_followups WHERE source_assignment_id=? AND teacher_id=?';
 const skillPredicate=" AND EXISTS(SELECT 1 FROM classroom_assignments child WHERE child.id=classroom_followups.child_assignment_id AND child.teacher_id=? AND CASE WHEN json_valid(child.snapshot) THEN json_extract(child.snapshot,'$.remediationSkillId') END=?)";
 const followupsOrder=' ORDER BY created_at DESC LIMIT 100';
 replace('let h=await e.DB.prepare("'+followupsSelection+followupsOrder+'").bind(c.id,l.id).all(),C=s.searchParams.get("offset")||"0";',[
  'const skillScope=s.searchParams.get("skillId");',
  'if(skillScope!==null){',
  'if(!isReportSkillId(skillScope)||b||s.searchParams.getAll("skillId").length!==1)B(400,"invalid_report_skill");',
  'if(!m.questions.some(question=>lu(question)===skillScope))B(404,"report_skill_not_found");}',
  'let h=await e.DB.prepare('+JSON.stringify(followupsSelection)+'+(skillScope?'+JSON.stringify(skillPredicate)+':"")+'+JSON.stringify(followupsOrder)+').bind(c.id,l.id,...(skillScope?[l.id,skillScope]:[])).all(),C=s.searchParams.get("offset")||"0";',
 ].join(''),'filter-exact-skill-before-follow-up-pagination');
 replace('return z({followups:E,total:f.length,offset:D,','return z({followups:E,...(skillScope?{skillId:skillScope}:{}),total:f.length,offset:D,','return-selected-skill-for-follow-up-history');
 const insert='e.DB.prepare("INSERT INTO classroom_assignments(id,teacher_id,share_code,title,class_name,grade,subject,kind,snapshot,due_at,created_at) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM classroom_assignments WHERE teacher_id=? AND archived=0)<100").bind(tu,l.id,Du,h,C,D,f,E,JSON.stringify(ju),L,Date.now(),l.id)';
 const sql='INSERT INTO classroom_assignments(id,teacher_id,share_code,title,class_name,grade,subject,kind,snapshot,due_at,created_at) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM classroom_assignments WHERE teacher_id=? AND archived=0)<100';
 const sourceGuard=' AND EXISTS(SELECT 1 FROM classroom_assignments source WHERE source.id=? AND source.teacher_id=? AND source.archived=0)';
 const submissionsGuard=' AND (SELECT COUNT(*) FROM classroom_submissions final JOIN classroom_students source_student ON source_student.id=final.student_id WHERE source_student.assignment_id=?)=?';
 replace(insert,'e.DB.prepare('+JSON.stringify(sql)+'+(q?'+JSON.stringify(sourceGuard)+':"")+(q?.stage==="check"?'+JSON.stringify(' AND ('+chainCountSQL+')=?')+':"")+(q?.approvedSubmittedCount!=null?'+JSON.stringify(submissionsGuard)+':"")).bind(tu,l.id,Du,h,C,D,f,E,JSON.stringify(ju),L,Date.now(),l.id,...(q?[q.sourceId,l.id]:[]),...(q?.stage==="check"?[q.sourceId,l.id,l.id,l.id,l.id,q.independence.historyCount]:[]),...(q?.approvedSubmittedCount!=null?[q.sourceId,q.approvedSubmittedCount]:[]))','atomic-chain-count-and-source-state-check');
 replace('function mg(u,e,s,n){','function originalComparison(u,e,s,n){','preserve-original-scoring-comparison');
 code='import {independentPlan,independentComparison,availableContent,remediationPlan,checkTargetRevision,isReportSkillId} from "./independent-reassessment.js";\n'+code+'\nfunction mg(u,e,s,n){return independentComparison(originalComparison(u,e,s,n),u,e);}\n';
 code+=`
export async function schoolMatchedComparison(env,row){
 const shape=(id,snapshot)=>({id,snapshot,grade:row.grade,subject:row.subject,kind:'test',due_at:null});
 const [before,after]=await Promise.all([
  Q6(env,shape(row.baselineId,row.beforeSnapshot),{}),
  Q6(env,shape(row.id,row.afterSnapshot),{})
 ]);
 const mapping=JSON.parse(row.mapping);
 return mg(before,{...after,students:after.students.filter(student=>Object.hasOwn(mapping,student.id))},mapping,JSON.parse(row.skills));
}
`;
 parse(code,{ecmaVersion:'latest',sourceType:'module'});
 return{code,manifest:{version:1,inputSha256:sha(source),outputSha256:sha(code),changes,originalScoringUnchanged:true,scope:'recorded-assignment-chain',sourceFilesImmutable:true}};
}
