import {fitRanker} from './local-ranking-v21.mjs';
import {makeWriter,validateLocalInput} from './local-wisaa-assistant-v19.mjs';
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const norm=s=>s.normalize('NFKC').replace(/[\u064b-\u065fـ\s]/gu,'').replace(/[أإآ]/g,'ا');
export async function buildLocalExam({facts,source,points=1},writer){
 if(!Array.isArray(facts)||facts.length<4||facts.length>30||typeof source!=='string'||!Number.isInteger(points)||points<1||points*facts.length>100)throw Error('invalid plan');
 const seen=new Set(),defs=new Set();
 for(const [term,definition] of facts){
  if(typeof term!=='string'||typeof definition!=='string'||!/^([ء-ي\u064b-\u065f ]{2,45})$/u.test(term)||!norm(term)||seen.has(norm(term))||defs.has(norm(definition))||norm(definition).includes(norm(term)))throw Error('ambiguous fact');
  const quote=term+' هو '+definition;
  if(!source.split('\n').includes(quote)||!validateLocalInput({quote,definition,type:'mcq'}))throw Error('missing evidence');
  seen.add(norm(term));defs.add(norm(definition));
 }
 const ranker=fitRanker(),defsByTerm=new Map(facts);
 let questions=[],key=[],started=Date.now();
 for(const [i,[term,definition]] of facts.entries()){
  const quote=term+' هو '+definition,type=i%3===2?'short_answer':'mcq';
  const response=await writer({json:async()=>({type,quote,definition})});
  const result=await response.json();
  if(!response.ok||!result.stem?.includes('«'+definition+'»')||!result.teacherReviewRequired)throw Error('generation rejected at '+i);
  const id='local-'+(i+1),question={id,type,points,stem:result.stem};
  if(type==='mcq'){
   const candidates=facts.map(x=>x[0]).filter(t=>t!==term&&!norm(definition).includes(norm(t)));
   if(candidates.length<3)throw Error('insufficient distractors');
   const options=candidates.sort((a,b)=>ranker.score(definition,defsByTerm.get(b))-ranker.score(definition,defsByTerm.get(a))).slice(0,3);
   options.splice((i*3+1)%4,0,term);
   question.options=options.map((text,j)=>({id:'opt_'+(j+1),text}));
  }
  questions.push(question);
  key.push({id,answerKey:term,quote,correctOptionId:question.options?.find(o=>o.text===term)?.id,inferenceMs:result.inferenceMs});
 }
 return {student:{questions,totalPoints:facts.length*points},teacher:{key,rankerRows:ranker.rows,model:'Qwen3-0.6B-Q8_0',elapsedMs:Date.now()-started,mode:'local_constrained_definitions',bankFallback:false,requiresReview:true,exportReady:false}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const input=JSON.parse(await readFile(process.argv[2],'utf8'));
 const exam=await buildLocalExam(input,makeWriter(process.env.WISAA_LOCAL_MODEL,process.env.WISAA_LOCAL_RUNTIME));
 await writeFile(process.argv[3]+'.student.json',JSON.stringify(exam.student,null,2),{flag:'wx',mode:0o600});
 await writeFile(process.argv[3]+'.teacher.json',JSON.stringify(exam.teacher,null,2),{flag:'wx',mode:0o600});
}
