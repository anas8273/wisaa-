import assert from 'node:assert/strict';
import {validateLocalInput,composeVerified,makeWriter} from './local-wisaa-assistant-v19.mjs';
const definition='تحوّل الماء السائل إلى بخار';
const example={definition,quote:'التبخر هو '+definition,type:'mcq'};
for (const change of [{type:'fill_blank'},{definition:'الماء يتحول إلى عنصر آخر'},{quote:definition},{definition:'ماء'},{definition:'لا يوجد في المقتطف'},{quote:example.quote.repeat(25)}])assert.equal(validateLocalInput({...example,...change}),null);
assert.equal(validateLocalInput(example),definition);
assert.throws(()=>composeVerified('الإجابة هي التبخر',definition));
assert.throws(()=>composeVerified('ما المفهوم الذي لا يدل على',definition));
assert.equal(composeVerified('ما المفهوم الذي يدل على',definition),'ما المفهوم الذي يدل على «'+definition+'»؟');
const live=process.argv.includes('--model');
const outputs=[];
if(live){
 const writer=makeWriter(process.env.WISAA_LOCAL_MODEL,process.env.WISAA_LOCAL_RUNTIME);
 for(const [term,definition,type] of [['التبخر',example.definition,'mcq'],['التكاثف','تحوّل بخار الماء إلى قطرات سائلة','short_answer'],['الجملة الاسمية','الجملة التي تبدأ باسم','short_answer']]){
  const response=await writer({json:async()=>({definition,quote:term+' هو '+definition,type})});
  const result=await response.json();
  assert.equal(response.status,200);assert.ok(result.stem.includes('«'+definition+'»')&&!result.stem.includes(term));
  assert.ok(result.teacherReviewRequired);outputs.push(result);
 }
}
console.log(JSON.stringify({guardChecks:10,localModel:live,outputs}));
