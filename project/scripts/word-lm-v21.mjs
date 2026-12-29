// Local, fixed int8 Arabic neural language model, independent of Qwen.
// Two word embeddings -> tanh hidden layer -> next-word softmax.
import {readFileSync} from 'node:fs';
const pack=JSON.parse(readFileSync(new URL('./word-lm-v21.json',import.meta.url),'utf8'));
const {vocab,d,h,metrics}=pack, V=vocab.length;
export {metrics};
const ids=new Map(vocab.map((w,i)=>[w,i]));
const [E,W,C,U,B]=pack.weights.map(([scale,encoded],i)=>{
 const bytes=Buffer.from(encoded,'base64');
 if(bytes.length!==[V*d,2*d*h,h,h*V,V][i]||!(scale>0))throw Error('Word LM shape mismatch');
 return Float64Array.from(new Int8Array(bytes.buffer,bytes.byteOffset,bytes.length),x=>x*scale);
});
function next(a,b,t){
 const logits=B.slice();
 for(let j=0;j<h;j++){
  let z=C[j];
  for(let i=0;i<d;i++)z+=E[a*d+i]*W[i*h+j]+E[b*d+i]*W[(d+i)*h+j];
  z=Math.tanh(z);
  for(let k=0;k<V;k++)logits[k]+=U[j*V+k]*z;
 }
 const top=Math.max(...logits);
 let total=0;
 for(const v of logits)total+=Math.exp(v-top);
 return logits[t]-top-Math.log(total);
}
export function wordScore(text){
 const tokens=(text.replace(/[ً-ٟـ]/gu,'').match(/[ء-ي]+/gu)||[]).map(w=>ids.get(w)??0);
 tokens.push(2);
 let score=0,a=1,b=1;
 for(const token of tokens){
  // Divide the unknown-word mass among plausible unseen forms to avoid
  // artificially high scores for a sequence of out-of-vocabulary words.
  score+=next(a,b,token)-(token===0?Math.log(V):0);
  a=b;b=token;
 }
 return score/tokens.length;
}
