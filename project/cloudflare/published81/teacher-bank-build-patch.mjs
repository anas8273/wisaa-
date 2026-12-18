import {parse} from 'acorn';
import {teacherBankLimit} from './teacher-bank-api.js';

const runtime = String.raw`
function teacherBankPrompt81(row){
 return row.equation?row.question+"\n"+row.equation:row.question;
}
function catalogReviewQuestion81(q){
 const item={id:q.id,question:q.question,skill:q.skill,group:q.group},visual=q.stimulus;
 if(visual?.type==="image")item.bankMaterial={stimulus:{type:"image",src:visual.src,alt:visual.alt,caption:visual.caption}};
 if(visual?.type==="table")item.bankMaterial={stimulus:{type:"table",caption:visual.caption,columns:visual.columns,rows:visual.rows}};
 return item;
}
async function teacherBankCatalog81(env,teacher,grade,subject){
 if(env.CLASSROOM_TEACHER_BANK_ENABLED!=="1"||!teacher.active)return [];
 const rows=await env.DB.prepare("SELECT q.id,q.question,q.skill,q.group_name AS 'group',q.revision,media.equation,media.stimulus_json FROM classroom_teacher_questions q LEFT JOIN classroom_teacher_question_stimuli media ON media.question_id=q.id WHERE q.teacher_id=? AND q.grade=? AND q.subject=? AND q.archived=0 ORDER BY q.updated_at DESC,q.id LIMIT ${teacherBankLimit}").bind(teacher.id,grade,subject).all();
 return rows.results.map(row=>({id:row.id,question:teacherBankPrompt81(row),skill:row.skill,group:row.group,revision:row.revision,...(row.equation||row.stimulus_json?{bankMaterial:{stimulus:row.stimulus_json?JSON.parse(row.stimulus_json):null}}:{})}));
}
async function teacherBankSelected81(env,teacher,ids,grade,subject){
 const requested=ids.filter(id=>/^tq-[a-f0-9]{32}$/.test(id));
 if(!requested.length||env.CLASSROOM_TEACHER_BANK_ENABLED!=="1"||!teacher.active)return new Map();
 const rows=await env.DB.prepare("SELECT q.*,media.stimulus_json,media.equation FROM classroom_teacher_questions q LEFT JOIN classroom_teacher_question_stimuli media ON media.question_id=q.id WHERE q.teacher_id=? AND q.grade=? AND q.subject=? AND q.archived=0 AND q.id IN (SELECT value FROM json_each(?))").bind(teacher.id,grade,subject,JSON.stringify(requested)).all();
 return new Map(rows.results.map(row=>[row.id,{
  id:row.id,grade:row.grade,subject:row.subject,question:teacherBankPrompt81(row),options:JSON.parse(row.options_json),
  ...(row.stimulus_json?{stimulus:JSON.parse(row.stimulus_json)}:{}),
  correct:row.correct,explanation:row.explanation,skill:row.skill,group:row.group_name,
  origin:"teacher-authored",reviewedPdf:false,teacherBankRevision:row.revision,
 }]));
}
function teacherBankSnapshotGuard81(teacher,items){
 if(!items.size)return {sql:"",values:[]};
 // Refuse to snapshot an item that was edited or archived after selection.
 const expected=JSON.stringify(Array.from(items.values(),item=>[item.id,item.teacherBankRevision]));
 const sql=" AND NOT EXISTS (SELECT 1 FROM json_each(?) expected LEFT JOIN classroom_teacher_questions bank_item ON bank_item.id=json_extract(expected.value,'$[0]') AND bank_item.teacher_id=? AND bank_item.revision=json_extract(expected.value,'$[1]') AND bank_item.archived=0 WHERE bank_item.id IS NULL)";
 return {sql,values:[expected,teacher.id]};
}
function assertBankReview81(expected,ids,items){
 if(expected===undefined)return;
 const authored=ids.filter(id=>/^tq-[a-f0-9]{32}$/.test(id));
 if(!expected||typeof expected!=="object"||Array.isArray(expected)||Object.keys(expected).length!==authored.length||
  authored.some(id=>!Object.hasOwn(expected,id)||!Number.isSafeInteger(expected[id])||expected[id]<1))B(400,"invalid_assignment");
 if(authored.some(id=>items.get(id)?.teacherBankRevision!==expected[id]))B(409,"teacher_bank_changed");
}
`;

export function patchTeacherBankKernel(source){
 let code=source;
 const replace=(before,after)=>{
  if(code.split(before).length!==2)throw Error('teacher_bank_kernel_boundary_changed: '+before.slice(0,48));
  code=code.replace(before,()=>after);
 };
 replace('async function xg(u,e){',runtime+'\nasync function xg(u,e){');
 replace('if(n==="/catalog"&&t==="GET"){await Au(u,e,!1,!0);let l=s.searchParams.get("grade"),c=s.searchParams.get("subject"),available=await availableContent(e,b0,n4);',
  'if(n==="/catalog"&&t==="GET"){const bankOwner=await Au(u,e,!1,!0);let l=s.searchParams.get("grade"),c=s.searchParams.get("subject"),available=await availableContent(e,b0,n4);const bankRows=await teacherBankCatalog81(e,bankOwner,l,c);');
 // Prepend the teacher's own rows while retaining the upstream eligibility
 // filter for platform items, including those reserved for reassessment.
 replace('questions:available.questions.filter(',
  'bankRevisions:Object.fromEntries(bankRows.map(row=>[row.id,row.revision])),questions:[...bankRows.map(({revision,...item})=>item),...available.questions.filter(');
 replace('.map(m=>({id:m.id,question:m.question,skill:m.skill,group:m.group})),activities:available.activities',
  '.map(catalogReviewQuestion81)],activities:available.activities');
 replace('let K=y.map(S=>b0.find(iu=>iu.id===S&&iu.grade===D&&iu.subject===f));',
  'const bankItems=await teacherBankSelected81(e,l,y,D,f);assertBankReview81(c.bankRevisions,y,bankItems);let K=y.map(S=>bankItems.get(S)||b0.find(iu=>iu.id===S&&iu.grade===D&&iu.subject===f));');
 replace('K.some(question=>!allowedQuestions.has(question.id))',
  'K.some(question=>!bankItems.has(question.id)&&!allowedQuestions.has(question.id))');
 replace('teacherGuard81=await teacherWriteGuard81(u,e,l,teacherWriteOptions81);let tu=eu(16)',
  'teacherGuard81=await teacherWriteGuard81(u,e,l,teacherWriteOptions81),bankGuard=teacherBankSnapshotGuard81(l,bankItems);let tu=eu(16)');
 replace('AND "+teacherGuard81.sql+(q?',
  'AND "+teacherGuard81.sql+bankGuard.sql+(q?');
 replace('l.id,...teacherGuard81.values,...(q?',
  'l.id,...teacherGuard81.values,...bankGuard.values,...(q?');
 replace('await assertTeacherWriteAccess81(u,e,l,teacherWriteOptions81);!l.active&&',
  'await assertTeacherWriteAccess81(u,e,l,teacherWriteOptions81);if(bankGuard.sql&&!await e.DB.prepare("SELECT 1 AS current WHERE 1"+bankGuard.sql).bind(...bankGuard.values).first())B(409,"teacher_bank_changed");!l.active&&');
 parse(code,{ecmaVersion:'latest',sourceType:'module'});
 return code;
}
