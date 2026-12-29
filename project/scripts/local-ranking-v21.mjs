// Small supervised local reranker. No student responses, remote endpoints,
// textbook text or catalogue records are training data. Qwen stays frozen.
const groups=[
 ['انتقال الحرارة من جسم ساخن إلى جسم أبرد بالتلامس','انتقال الحرارة داخل السوائل والغازات بحركة المادة','انتقال الطاقة الحرارية عبر موجات كهرومغناطيسية'],
 ['مضلع له ثلاثة أضلاع','مضلع له أربعة أضلاع متساوية وأربع زوايا قائمة','مضلع له خمسة أضلاع'],
 ['كلمة تدل على حدوث شيء في الزمن الماضي','كلمة تدل على حدث في الحاضر أو المستقبل','كلمة تدل على طلب القيام بفعل'],
 ['جزء النبات الذي يمتص الماء من التربة','جزء النبات الذي يحمل الأوراق','جزء النبات الذي يصنع الغذاء بالضوء'],
 ['عدد يقبل القسمة على اثنين دون باق','عدد لا يقبل القسمة على اثنين دون باق','عدد طبيعي له عاملان مختلفان فقط']
];
const words=t=>t.replace(/[ً-ْ]/gu,'').split(/\s+/).filter(x=>x.length>2).map(x=>x.replace(/^ال/,''));
function features(a,b){
 const x=words(a),y=words(b),z=t=>new Set(t.flatMap(s=>Array.from(s.slice(1),(_,i)=>s.slice(i,i+2))));
 const score=(l,r)=>2*[...l].filter(k=>r.has(k)).length/Math.max(1,l.size+r.size);
 return [1,score(new Set(x),new Set(y)),score(z(x),z(y)),Number(x[0]===y[0])];
}
export function fitRanker(extra=[]){
 const data=groups.flatMap((g,i)=>g.flatMap((a,k)=>[[a,g[(k+1)%g.length],1],[a,groups[(i+1)%groups.length][k],0]]));
 for(const [a,b,y] of extra){
  if(![a,b].every(s=>typeof s==='string'&&s.length>=10&&s.length<=260)||![0,1].includes(y))throw Error('invalid training row');
  data.push([a,b,y]);
 }
 const samples=data.map(([a,b,y])=>[features(a,b),y]),w=[0,0,0,0];
 const prob=x=>1/(1+Math.exp(-x.reduce((s,t,j)=>s+t*w[j],0)));
 for(let epoch=0;epoch<120;epoch++)for(const [x,y] of samples){
  const delta=y-prob(x);
  for(let j=0;j<w.length;j++)w[j]+=.09*(delta*x[j]-.001*w[j]);
 }
 return {weights:w,rows:samples.length,score:(a,b)=>prob(features(a,b))};
}
