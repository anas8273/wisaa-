import {readFileSync,readdirSync} from 'node:fs';
import {affinity,features,weights} from '../cloudflare/published81/wisaa/local-ranker-v21.mjs';
import assert from 'node:assert/strict';
const dir=new URL('../cloudflare/published81/wisaa/bank-packs/v8-1447h/',import.meta.url);
const items=readdirSync(dir).filter(f=>f.startsWith('pair19-')).sort().flatMap(f=>JSON.parse(readFileSync(new URL(f,dir))).items);
function pairs(rows){
 const data=[];
 for(const [i,q] of rows.entries()){
  const a=q.o[q.c],pool=rows.filter(x=>x.subject===q.subject&&!q.o.includes(x.o[x.c]));
  if(pool.length<3)continue;
  for(const [j,b] of q.o.filter((_,k)=>k!==q.c).entries()){
   const alt=pool[(i*7+j)%pool.length];
   data.push([a,b,1],[a,alt.o[alt.c],0]);
  }
 }
 return data;
}
const test=q=>/pair19-(p5|s2|m1)-/.test(q.id);
const train=pairs(items.filter(x=>!test(x))),held=pairs(items.filter(test));
let w=Array(7).fill(0);
const samples=train.map(([a,b,y])=>[features(a,b),y]);
for(let epoch=0;epoch<500;epoch++){
 const grad=w.map(x=>-0.003*x);
 for(const [v,y]of samples){
  const err=y-1/(1+Math.exp(-v.reduce((s,x,i)=>s+x*w[i],0)));
  v.forEach((x,i)=>grad[i]+=x*err/samples.length);
 }
 w=w.map((x,i)=>x+grad[i]);
}
w=w.map(x=>+x.toFixed(6));
const accuracy=held.filter(([a,b,y])=>Number(affinity(a,b,w)>=0)===y).length/held.length;
console.log(JSON.stringify({train:train.length,held:held.length,accuracy,w,items:items.length}));
assert.ok(accuracy>0.5);
if(!process.argv.includes('--fit'))assert.deepEqual(w,weights);
