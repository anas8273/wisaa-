import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {generateWisaaQuestions} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {generationQuestionSchema, generationTypeInstructions} from '../cloudflare/published81/wisaa/generation-question-schema.mjs';
import {DIRECT_GENERATION_TYPES} from '../cloudflare/published81/wisaa/question-plan.mjs';
const base={difficulty:'medium',points:1,explanation:'هذه إجابة عينة محلية لفحص حفظ البنية ولا تثبت مطابقة منهج معين.',skillId:'synthetic_contract'};
const questions=[
 {...base,id:'mc',type:'mcq',stem:'ما الجزء الذي تمتص به النبتة الماء من التربة؟',options:['الجذور','الأوراق','الثمار','الأزهار'],answerKey:'الجذور'},
 {...base,id:'tf',type:'true_false',stem:'يحتاج الإنسان إلى الماء للبقاء حيًا.',options:[],answerKey:true},
 {...base,id:'fb',type:'fill_blank',stem:'تتنفس الأسماك في الماء بواسطة ____.',options:[],answerKey:'الخياشيم'},
 {...base,id:'sa',type:'short_answer',stem:'ما اسم الكوكب الذي نعيش على سطحه؟',options:[],answerKey:'الأرض'},
 {...base,id:'nu',type:'numeric',stem:'كم عدد أرجل الحشرة البالغة؟',options:[],answerKey:6,tolerance:0},
 {...base,id:'ma',type:'matching',stem:'صل كل حيوان بموطنه المناسب.',items:[{id:'fish',text:'سمكة'},{id:'camel',text:'جمل'}],targets:[{id:'water',text:'الماء'},{id:'desert',text:'الصحراء'}],answerKey:{fish:'water',camel:'desert'}},
 {...base,id:'es',type:'essay',stem:'فسر دور التعاون بين الأفراد في المحافظة على نظافة المدرسة.',modelAnswer:'يساعد التعاون على توزيع المهام والالتزام بوضع المخلفات في مكانها.',rubric:[{criterion:'يوضح دور التعاون',max:1,descriptor:'يذكر دورًا واضحًا للتعاون في المحافظة على النظافة.'}]},
 {...base,id:'rc',type:'reading_comprehension',stem:'اقرأ القطعة ثم أجب عن السؤال.',passage:'غرست مريم شتلة صغيرة في حديقة منزلها. كانت تسقيها كل صباح وتراقب نمو أوراقها.',subQuestions:[{...base,id:'r1',type:'short_answer',stem:'متى كانت مريم تسقي الشتلة؟',options:[],answerKey:'كل صباح'}],answerKey:{r1:'كل صباح'}},
];
const checks=[];
async function check(name,fn){try{await fn();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false,error:String(error.stack||error).slice(0,5000)});}}
await check('Eight advertised direct types have concrete schemas',()=>{
 assert.deepEqual(new Set(DIRECT_GENERATION_TYPES),new Set(questions.map(q=>q.type)));
 for(const q of questions){const s=generationQuestionSchema([q.type]);assert.equal(s.properties.questions.items.properties.type.enum[0],q.type);}
 assert.throws(()=>generationQuestionSchema(['word_order']),/unsupported_generation_types/);
});
for(const item of questions)await check('Mock provider preserves '+item.type+' and its grading contract',async()=>{
 let calls=0;
 const env={AI:{run:async(model,input)=>{calls++;assert.ok(input.messages[1].content.includes(item.type));return {response:{questions:[structuredClone(item)]}};}}};
 const result=await generateWisaaQuestions(env,{sourceMode:'workers_ai',grade:'الخامس الابتدائي',gradeId:'p5',subject:'العلوم',subjectId:'science',language:'ar',count:1,totalPoints:1,types:[item.type],typeQuotas:{[item.type]:1},difficulty:'medium',maxRegenAttempts:0});
 assert.equal(calls,1,JSON.stringify(result));assert.equal(result.questions.length,1,JSON.stringify(result));assert.equal(result.questions[0].type,item.type);assert.equal(result.exportReady,false);
 if(item.type==='matching')assert.equal(Object.keys(result.questions[0].answerKey).length,2);
 if(item.type==='essay')assert.equal(result.questions[0].rubric.reduce((n,r)=>n+r.max,0),result.questions[0].points);
 if(item.type==='reading_comprehension')assert.ok(result.questions[0].passage&&result.questions[0].subQuestions.length===1);
});
await check('Eight-type batch retains quotas without converting to multiple choice',async()=>{
 const quotas=Object.fromEntries(questions.map(q=>[q.type,1]));
 const result=await generateWisaaQuestions({AI:{run:async()=>({response:{questions:structuredClone(questions)}})}},{sourceMode:'workers_ai',grade:'الخامس الابتدائي',gradeId:'p5',subject:'العلوم',subjectId:'science',language:'ar',count:8,totalPoints:8,typeQuotas:quotas,types:Object.keys(quotas),difficulty:'medium',maxRegenAttempts:0});
 assert.equal(result.questions.length,8,JSON.stringify(result));assert.equal(result.missingTypes.length,0);assert.equal(new Set(result.questions.map(q=>q.type)).size,8);assert.equal(result.questions.reduce((n,q)=>n+q.points,0),8);
});
await check('Complex type prompt carries its canonical fields',()=>{const prompt=generationTypeInstructions(DIRECT_GENERATION_TYPES).join('\n');for(const text of ['items','targets','criterion,max,descriptor','subQuestions','tolerance'])assert.ok(prompt.includes(text));});
const report={schema:'wisaa.phase1.generation-types.v1',scope:'Mock provider payload contract; no paid/live generation, textbook validation or SME review.',passed:checks.filter(c=>c.passed).length,total:checks.length,checks};
const out=path.resolve(process.argv[2]||'../evidence/generation-types.json');await fs.mkdir(path.dirname(out),{recursive:true});await fs.writeFile(out,JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));if(report.passed!==report.total)process.exitCode=1;
