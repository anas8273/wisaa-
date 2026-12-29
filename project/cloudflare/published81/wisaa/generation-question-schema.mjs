import {DIRECT_GENERATION_TYPES} from './question-plan.mjs';

// Flat, FSM-safe JSON Schema for Gemini structured output (avoids combinatorial
// state explosion from nested anyOf, array minItems/maxItems unrolling, and
// numeric minimum/maximum decimal-range automata). Strict count, point bounds,
// option integrity, rubric sums, and type rules are enforced server-side in
// wisaa-question-validator.mjs immediately after provider output returns.
export function generationQuestionSchema(types){
  const allowed=[...new Set((Array.isArray(types)?types:DIRECT_GENERATION_TYPES).filter(t=>DIRECT_GENERATION_TYPES.includes(t)))];
  if(!allowed.length)throw new RangeError('unsupported_generation_types');
  const has=t=>allowed.includes(t),single=allowed.length===1;
  const str={type:'string'},num={type:'number'},bool={type:'boolean'};
  const scalarKey={anyOf:[str,num,bool]};
  const namedItem={type:'object',properties:{id:str,text:str},required:['id','text']};
  const properties={
    id:str,
    type:{type:'string',enum:allowed},
    stem:str,
    difficulty:{type:'string',enum:['easy','medium','hard']},
    points:num,
    explanation:str,
    skillId:str,
    unitId:str,
    unit:str,
    lessonId:str,
    lesson:str,
    learningOutcomeId:str,
    bloomLevel:{type:'string',enum:['remember','understand','apply','analyze']},
    sourceEvidence:{type:'object',properties:{segmentId:str,quote:str},required:['segmentId','quote']},
  };
  const required=['type','stem','difficulty','points'];

  if(has('mcq')||has('true_false')||has('fill_blank')||has('short_answer')){
    properties.options={type:'array',items:str};
  }
  if(single&&has('mcq'))required.push('options');
  if(has('numeric'))properties.tolerance=num;
  if(has('matching')){
    properties.items={type:'array',items:namedItem};
    properties.targets={type:'array',items:namedItem};
    if(single)required.push('items','targets');
  }
  if(has('essay')){
    properties.modelAnswer=str;
    properties.rubric={type:'array',items:{type:'object',properties:{criterion:str,max:num,descriptor:str},required:['criterion','max','descriptor']}};
    if(single)required.push('modelAnswer','rubric');
  }
  if(has('reading_comprehension')){
    properties.passage=str;
    properties.subQuestions={
      type:'array',
      items:{
        type:'object',
        properties:{
          id:str,
          type:{type:'string',enum:['mcq','true_false','short_answer','numeric']},
          stem:str,
          options:{type:'array',items:str},
          answerKey:scalarKey,
          tolerance:num,
          explanation:str,
          skillId:str,
          difficulty:{type:'string',enum:['easy','medium','hard']},
          points:num,
        },
        required:['id','type','stem','answerKey','difficulty','points'],
      },
    };
    if(single)required.push('passage','subQuestions');
  }

  if(single&&has('essay')){
    properties.answerKey=str;
  }else if(single&&has('numeric')){
    properties.answerKey=num;
    required.push('answerKey');
  }else if(single&&has('true_false')){
    properties.answerKey=bool;
    required.push('answerKey');
  }else if(single&&(has('mcq')||has('fill_blank')||has('short_answer'))){
    properties.answerKey=str;
    required.push('answerKey');
  }else if(has('matching')||has('reading_comprehension')){
    const mapKey={type:'object',additionalProperties:has('reading_comprehension')?scalarKey:str};
    properties.answerKey=single?mapKey:{anyOf:[str,num,bool,mapKey]};
    if(!has('essay'))required.push('answerKey');
  }else{
    properties.answerKey=scalarKey;
    if(!has('essay'))required.push('answerKey');
  }

  return {
    type:'object',
    properties:{
      questions:{
        type:'array',
        items:{type:'object',properties,required},
      },
    },
    required:['questions'],
  };
}
export function generationTypeInstructions(types){
  const selected=new Set(types||[]),lines=[];
  if(selected.has('numeric'))lines.push('numeric: answerKey عدد حقيقي وtolerance سماحية غير سالبة؛ اكتب الوحدات المطلوبة بوضوح، ولا تولد رموزًا أو جوابًا إنشائيًا بدل العدد.');
  if(selected.has('matching'))lines.push('matching: items وtargets قائمتان من {id,text} بمعرفات فريدة. answerKey كائن يربط كل id في items بمعرف target واحد؛ لا تكتب الإجابة داخل العمود المعروض.');
  if(selected.has('essay'))lines.push('essay: أرفق modelAnswer للمعلم وrubric مصفوفة {criterion,max,descriptor}، ويجب أن يساوي مجموع max درجة السؤال points. يبقى التصحيح بشريًا، ولا تدّع تصحيحًا آليًا للنص الإنشائي.');
  if(selected.has('reading_comprehension'))lines.push('reading_comprehension: أرفق passage النصي الكامل ثم subQuestions بمعرفات فريدة وأنواع mcq/true_false/short_answer/numeric. لكل فرع مفتاحه ودرجته؛ answerKey للأب خريطة المفاتيح حسب id، وpoints للأب يساوي مجموع درجات الفروع. لا تعتمد على نص أو صورة غير مرفقين.');
  return lines;
}
