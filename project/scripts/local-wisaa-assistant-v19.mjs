// Optional loopback-only CPU inference. Qwen is external and stays frozen.
import {wordScore} from './word-lm-v21.mjs';
// The vocabulary is intentionally narrow. The cited definition is immutable.
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {isAbsolute,join} from 'node:path';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
const expected='9465e63a22add5354d9bb4b99e90117043c7124007664907259bd16d043bb031';
const starts=['ما','حدّد','ما هو','اذكر','اكتب','اختر'];
const nouns=['المصطلح','المفهوم','المصطلح المناسب'];
const verbs=['الدال على','الذي يدل على','الذي يعبّر عن','المعبّر عن','الذي يصف'];
const joins=[''];
const alternatives=arr=>arr.map(x=>JSON.stringify(x)).join(' | ');
const lines=(a,b,c,d)=>a+b+' '+c+' '+d;
const allowed=new Set(joins.flatMap(a=>starts.flatMap(b=>nouns.flatMap(c=>verbs.map(d=>lines(a,b,c,d))))));
export function validateLocalInput({quote,definition,type}={}) {
 if(!['mcq','short_answer'].includes(type)||typeof quote!=='string'||typeof definition!=='string'||quote.length>420||definition.length<10||definition.length>260||!quote.includes(definition)||quote.indexOf(definition)<2||!/[ء-ي]/.test(definition)||/[«»<>\p{Cc}\p{Cf}]/u.test(definition)) return null;
 return definition;
}
export function composeVerified(prefix,definition) {
 if(!allowed.has(prefix))throw Error('wording');
 return prefix+' «'+definition+'»'+(/^(?:وفق النص، |بالاستناد إلى النص، )?ما /u.test(prefix)?'؟':'.');
}
export function rankVerified(text,definition,type){
 const proposed=composeVerified(text,definition);
 const index=Array.from(definition).reduce((n,ch)=>n+ch.codePointAt(0),0);
 const actions=type==='mcq'?['ما','حدّد','اختر']:starts.slice(0,-1);
 const candidates=new Set([proposed]);
 for(let i=0;i<3&&candidates.size<3;i++){
  const prefix=lines('',actions[(index+i)%actions.length],nouns[(index+i)%nouns.length],verbs[(index+2*i)%verbs.length]);
  candidates.add(composeVerified(prefix,definition));
 }
 // Preserve the original writer's choice where the scores are close.
 const scores=[...candidates].map(stem=>wordScore(stem));
 const best=scores[0]+0.12>=Math.max(...scores)?0:scores.indexOf(Math.max(...scores));
 return {stem:[...candidates][best],selector:'wisaa.wordlm.v21',candidateCount:candidates.size,selected:best};
}
async function load(modelPath,runtime) {
 if(!isAbsolute(modelPath)||!isAbsolute(runtime))throw Error('absolute paths required');
 const hash=createHash('sha256');
 for await(const chunk of createReadStream(modelPath))hash.update(chunk);
 if(hash.digest('hex')!==expected)throw Error('unexpected model');
 const spec=createRequire(join(runtime,'package.json')).resolve('node-llama-cpp');
 const {getLlama,LlamaChatSession}=await import(pathToFileURL(spec).href);
 const engine=await getLlama({gpu:false,build:'never',progressLogs:false});
 // Wordings are constrained to 42 tokens and definitions to 260 characters.
 // Page weights on demand and avoid allocating a large prompt batch on a CPU-only worker.
 const model=await engine.loadModel({modelPath,useMmap:true,useMlock:false});
 const context=await model.createContext({contextSize:640,batchSize:32,threads:2});
 const sequence=context.getSequence();
 const build=actions=>engine.createGrammar({grammar:[
  'root ::= intro action " " name " " relation',
  'intro ::= '+alternatives(joins),'action ::= '+alternatives(actions),
  'name ::= '+alternatives(nouns),'relation ::= '+alternatives(verbs)
 ].join('\n')});
 const mcq=await build(['اختر','حدّد','ما']),short=await build(starts.slice(0,-1));
 return async(definition,type)=>{
  const grammar=type==='mcq'?mcq:short;
  await sequence.clearHistory();
  const session=new LlamaChatSession({contextSequence:sequence,autoDisposeSequence:false,systemPrompt:'اختر بداية سؤال عربية تلائم التعريف. سيضاف التعريف نفسه دون تعديل في النهاية. لا تقدم الإجابة.'});
  try{
   const text=await session.prompt((type==='mcq'?'سؤال اختيار من متعدد':'سؤال إجابة قصيرة')+' عن «'+definition+'» /no_think',{grammar,maxTokens:42,temperature:0.55,seed:definition.length+5,signal:AbortSignal.timeout(32000)});
   return rankVerified(text,definition,type);
  }finally{session.dispose({disposeSequence:false});}
 };
}
export function makeWriter(modelPath,runtime){
 let pending=false,run;
 return async request=>{
  if(pending)return Response.json({ok:false,message:'يجري إعداد صياغة أخرى. حاول بعد قليل.'},{status:429});
  const b=await request.json(), definition=validateLocalInput(b);
  if(!definition)return Response.json({ok:false,message:'يلزم تعريف عربي حرفي من النص.'},{status:422});
  const time=Date.now();pending=true;
  try{
   const write=await (run??=load(modelPath,runtime).catch(error=>{run=undefined;throw error;}));
   const selected=await write(definition,b.type);
   return Response.json({ok:true,...selected,model:'Qwen3-0.6B-Q8_0',scope:'constrained_local_wording',teacherReviewRequired:true,inferenceMs:Date.now()-time},{headers:{'Cache-Control':'no-store'}});
  }catch(e){
   console.warn('Local wording unavailable',e.name,e.code || '');
   return Response.json({ok:false,message:'تعذّر التحقق من صياغة النموذج المحلي. بقي السؤال الأصلي محفوظًا.'},{status:503});
  }finally{pending=false;}
 };
}
