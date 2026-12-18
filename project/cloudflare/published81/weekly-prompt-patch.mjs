import {parse} from 'acorn';
import {createHash} from 'node:crypto';
export const WEEKLY_ACTION_TASK='اكتب قراءة تربوية موجزة لعينة النتائج فقط، وإجراءات متابعة قابلة للتنفيذ مرتبطة بمعرفات المهارات المعطاة. في overview صف ما تستدعيه العينة دون اختلاق سبب أو تعميم على كل المنهج. في كل action حدد مهمة قصيرة ينفذها الطالب، وتمثيلًا أو أداة ملائمة للمادة، وما سيكتبه أو يرتبه أو يفسره، والدليل الذي يراجعه المعلم. اكتب إجراء واحدًا فقط لكل معرف مهارة؛ لا تكرر المعرف ولا تتجاوز عدد المهارات المعطاة. اختر المهارات الأضعف في العينة للإجراءات العلاجية، وعند غياب الأخطاء اقترح إثراءً دون اختلاق ضعف. في nextCheck حدد إجراء إعادة قياس بسؤال جديد مستقل ومناسب للمهارة، وما الذي سيُقارن بالمحاولة السابقة؛ لا تكتف بسؤال عام عن التحسن. اكتب الخطوات بصياغة مباشرة مثل اطلب، اعرض، دع الطالب، ثم راجع. لا تكرر الأعداد أو النسب ولا تكتب أرقامًا في النصوص؛ تعرضها المنصة من الحسابات. لا تخلط التدريب والاختبار ولا درجات الاستعانة بالحصول على إتقان مستقل. لا تكتب أسماء أو تشخيصًا أو حكمًا بإتقان كامل أو اعتماد رسمي. لم تسجل المنصة حصصًا منفذة، فلا تدّع تنفيذها. لا تكتب روابط أو أدوات مدفوعة أو بيانات غير واردة.';
const sha=s=>createHash('sha256').update(s).digest('hex');
export function patchPublic81Weekly(source){
 const expected='779d1e50db30dbc2f2ad03c59d75c0d7b0304d5fa069ffb9e9c47473a3c3d225';
 if(sha(source)!==expected)throw Error('public81_weekly_source_changed');
 const ast=parse(source,{ecmaVersion:'latest',sourceType:'module'});
 const declarations=ast.body.filter(n=>n.type==='ExportNamedDeclaration'&&n.declaration?.type==='FunctionDeclaration'&&n.declaration.id.name==='aiInput');
 if(declarations.length!==1)throw Error('public81_weekly_input_not_unique');
 const fn=declarations[0].declaration,returns=fn.body.body.filter(n=>n.type==='ReturnStatement');
 if(returns.length!==1||returns[0].argument.type!=='ObjectExpression')throw Error('public81_weekly_input_shape_changed');
 const props=returns[0].argument.properties.filter(p=>(p.key?.name||p.key?.value)==='task');
 if(props.length!==1||props[0].value.type!=='Literal'||typeof props[0].value.value!=='string')throw Error('public81_weekly_task_changed');
 const v=props[0].value;let code=source.slice(0,v.start)+JSON.stringify(WEEKLY_ACTION_TASK)+source.slice(v.end);
 const shape='minItems:1,maxItems:3,items:';if(code.split(shape).length!==2)throw Error('public81_weekly_actions_shape_changed');
 code=code.replace(shape,'minItems:1,maxItems:Math.min(3,ids.length),items:');
 const gate="if(p.ai&&report.summary.submitted&&report.summary.total&&teacher.active&&env.CLASSROOM_AI_ENABLED==='1'){";
 if(code.split(gate).length!==2)throw Error('public81_weekly_gate_changed');
 code=code.replace(gate,"if(p.ai&&report.summary.submitted&&report.summary.total&&!teacher.admin&&teacher.active&&env.CLASSROOM_AI_ENABLED==='1'){");
 const codes="['ai_daily_limit','ai_busy'].includes(error.code||error.message)";
 if(code.split(codes).length!==2)throw Error('public81_weekly_codes_changed');
 code=code.replace(codes,"['ai_daily_limit','ai_busy','ai_attempt_limit','subscription_required'].includes(error.code||error.message)");
 return {code,manifest:{id:'public81-concrete-aggregate-actions-v1',inputSha256:sha(source),outputSha256:sha(code),targets:['aiInput.task','actions.maxItems <= distinct input skill count','non-admin-ai-gate','forward-ai-error-codes'],edits:4,calculationsChanged:false,validationChanged:false,productionRecordsUsed:false}};
}
