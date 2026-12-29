import {DIRECT_GENERATION_TYPES} from './question-plan.mjs';
const string={type:'string'},number={type:'number'},key={anyOf:[string,number,{type:'boolean'}]};
const namedItems={type:'array',minItems:2,maxItems:12,items:{type:'object',properties:{id:string,text:string},required:['id','text']}};
const baseProperties={id:string,type:string,stem:string,options:{type:'array',items:string,maxItems:12},answerKey:key,explanation:string,skillId:string,difficulty:{type:'string',enum:['easy','medium','hard']},points:{type:'number',minimum:.01,maximum:1000},unitId:string,unit:string,lessonId:string,lesson:string,learningOutcomeId:string,bloomLevel:{type:'string',enum:['remember','understand','apply','analyze']},sourceEvidence:{type:'object',properties:{segmentId:string,quote:string},required:['segmentId','quote']}};
function schema(type,nested=false){
  const properties={...baseProperties,type:{type:'string',enum:[type]}},required=['type','stem','answerKey','difficulty','points'];
  if(type==='mcq')required.push('options');
  if(type==='numeric'){properties.tolerance={type:'number',minimum:0};properties.answerKey=number;}
  if(type==='matching'){
    properties.items=namedItems;properties.targets=namedItems;
    properties.answerKey={type:'object',additionalProperties:string};required.push('items','targets');
  }
  if(type==='essay'){
    properties.modelAnswer=string;
    properties.rubric={type:'array',minItems:1,maxItems:10,items:{type:'object',properties:{criterion:string,max:{type:'number',minimum:.01},descriptor:string},required:['criterion','max','descriptor']}};
    required.splice(required.indexOf('answerKey'),1);required.push('modelAnswer','rubric');
  }
  if(type==='reading_comprehension'&&!nested){
    properties.passage=string;
    properties.subQuestions={type:'array',minItems:1,maxItems:10,items:{anyOf:['mcq','true_false','short_answer','numeric'].map(t=>({...schema(t,true),required:[...schema(t,true).required,'id']}))}};
    properties.answerKey={type:'object',additionalProperties:key};required.push('passage','subQuestions');
  }
  return {type:'object',properties,required};
}
export function generationQuestionSchema(types){
  const allowed=[...new Set((Array.isArray(types)?types:DIRECT_GENERATION_TYPES).filter(t=>DIRECT_GENERATION_TYPES.includes(t)))];
  if(!allowed.length)throw new RangeError('unsupported_generation_types');
  return {type:'object',properties:{questions:{type:'array',minItems:1,maxItems:30,items:allowed.length===1?schema(allowed[0]):{anyOf:allowed.map(type=>schema(type))}}},required:['questions']};
}
export function generationTypeInstructions(types){
  const selected=new Set(types||[]),lines=[];
  if(selected.has('numeric'))lines.push('numeric: answerKey عدد حقيقي وtolerance سماحية غير سالبة؛ اكتب الوحدات المطلوبة بوضوح، ولا تولد رموزًا أو جوابًا إنشائيًا بدل العدد.');
  if(selected.has('matching'))lines.push('matching: items وtargets قائمتان من {id,text} بمعرفات فريدة. answerKey كائن يربط كل id في items بمعرف target واحد؛ لا تكتب الإجابة داخل العمود المعروض.');
  if(selected.has('essay'))lines.push('essay: أرفق modelAnswer للمعلم وrubric مصفوفة {criterion,max,descriptor}، ويجب أن يساوي مجموع max درجة السؤال points. يبقى التصحيح بشريًا، ولا تدّع تصحيحًا آليًا للنص الإنشائي.');
  if(selected.has('reading_comprehension'))lines.push('reading_comprehension: أرفق passage النصي الكامل ثم subQuestions بمعرفات فريدة وأنواع mcq/true_false/short_answer/numeric. لكل فرع مفتاحه ودرجته؛ answerKey للأب خريطة المفاتيح حسب id، وpoints للأب يساوي مجموع درجات الفروع. لا تعتمد على نص أو صورة غير مرفقين.');
  return lines;
}
