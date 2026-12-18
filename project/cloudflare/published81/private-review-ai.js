// Reuse the existing private Site's server-side bridge configuration. No
// credential is created, copied to the browser, or sent to the public product.
export function privateReviewAI(env){
 if(env.AI&&typeof env.AI.run==='function')return env.AI;
 if(!env.NAFS_AI_BRIDGE_URL||!env.NAFS_AI_BRIDGE_SECRET)return null;
 let provider;try{provider=new URL(env.NAFS_AI_BRIDGE_URL);}catch{return null;}
 if(provider.protocol!=='https:'||provider.username||provider.password)return null;
 return {async run(_model,input){
  const messages=input?.messages;if(!Array.isArray(messages)||messages.length!==2||messages.some(m=>typeof m?.content!=='string')||!input.response_format?.json_schema)throw Error('private_ai_input_invalid');
  const format=input.response_format.json_schema;
  const body=JSON.stringify({system:messages[0].content,input:messages[1].content,schema:format.schema??format,maxTokens:Math.min(Number(input.max_completion_tokens??input.max_tokens)||1600,2400)});
  if(new TextEncoder().encode(body).byteLength>64000)throw Error('private_ai_input_too_large');
  const response=await fetch(provider,{method:'POST',headers:{Authorization:'Bearer '+env.NAFS_AI_BRIDGE_SECRET,'Content-Type':'application/json'},body,signal:AbortSignal.timeout(28000)});
  if(!response.ok)throw Error('private_ai_unavailable');
  const reader=response.body?.getReader();if(!reader)throw Error('private_ai_output_invalid');let size=0,text='';const decoder=new TextDecoder('utf-8',{fatal:true});
  try{for(;;){const chunk=await reader.read();if(chunk.done)break;size+=chunk.value.byteLength;if(size>128*1024){await reader.cancel();throw Error('private_ai_output_too_large');}text+=decoder.decode(chunk.value,{stream:true});}text+=decoder.decode();}finally{reader.releaseLock();}
  let result;try{result=JSON.parse(text);}catch{throw Error('private_ai_output_invalid');}
  if(!result||!Object.hasOwn(result,'output'))throw Error('private_ai_output_invalid');
  return {response:result.output};
 }};
}
