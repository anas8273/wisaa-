import assert from 'node:assert/strict';
import {mathFreshItems} from '../cloudflare/published81/math-fresh-items.mjs';
const number=s=>{s=s.replaceAll('−','-');if(/^[-\d.]+\/\d+$/.test(s)){const[a,b]=s.split('/').map(Number);return a/b;}return Number(s);};
let quantitative=0;
for(const q of mathFreshItems){const p=q.proof,v=number(q.options[q.correct]);let solved;
 switch(p.kind){
 case'sum':solved=p.values.reduce((a,b)=>a+b,0);break;
 case'subtract':solved=p.a-p.b;break;
 case'weighted-sum':solved=p.counts.reduce((a,c,i)=>a+c*p.values[i],0);break;
 case'missing-comparison':solved=Array.from({length:10},(_,i)=>i).find(i=>p.base+i*p.multiplier>p.boundary);break;
 case'sum-divide':solved=p.values.reduce((a,b)=>a+b,0)/p.divisor;break;
 case'multiply-subtract':solved=p.a*p.b-p.c;break;
 case'fraction-set':solved=p.total/p.denominator*p.numerator;break;
 case'digit-value':{const [integer,fraction='']=p.printed.split('.');const places=[...integer].map((s,i)=>[s,10**(integer.length-1-i)]).concat([...fraction].map((s,i)=>[s,10**(-1-i)]));assert(places.some(([digit,place])=>digit===p.digit&&place===p.place));solved=Number(p.digit)*p.place;break;}
 case'digit-value-missing':solved=p.value/p.place;break;
 case'ratio':solved=p.a/p.b;break;
 case'round':solved=Math.round(p.number*10**p.decimals)/10**p.decimals;break;
 case'round-selection':{const matches=q.options.filter(o=>Math.round(number(o)*10**p.decimals)/10**p.decimals===p.target);assert.deepEqual(matches,[q.options[q.correct]]);solved=v;break;}
 case'multiply':solved=p.a*p.b;break;
 case'missing-factor':solved=p.product/p.factor;break;
 case'rectangle-width':solved=p.perimeter/2-p.length;assert.equal(2*(solved+p.length),p.perimeter);break;
 case'probability':solved=p.favorable/p.total;break;
 case'proportion':solved=p.a*p.target/p.b;break;
 case'fraction-sum':solved=p.terms.reduce((s,[a,b])=>s+a/b,0);break;
 case'fraction-divide':solved=(p.a[0]*p.b[1])/(p.a[1]*p.b[0]);break;
 case'triangle-angle':solved=180-p.angles.reduce((a,b)=>a+b,0);break;
 case'area-scale':solved=p.linearScale**2;break;
 case'integer-budget':solved=Math.floor((p.budget-p.fixed)/p.unit);assert(p.fixed+p.unit*(solved+1)>p.budget);break;
 case'ascending':{const parsed=q.options[q.correct].split('، ').map(Number);assert.deepEqual(parsed,[...p.values].sort((a,b)=>a-b));break;}
 case'distribute':{assert.equal(p.factor*(p.terms[0]+p.terms[1]),7*20+7*3);assert.equal(q.options[q.correct],'7 × 20 + 7 × 3');break;}
 case'compare-unit-rate':assert(p.costs[1]/p.counts[1]<p.costs[0]/p.counts[0]);assert.equal(p.costs[1]/p.counts[1],4);assert.equal(q.options[q.correct],'المتجر ب؛ سعر الدفتر 4 ريالات');break;
 case'linear-combine':{assert.equal(p.coefficients.reduce((a,b)=>a+b,0),8);assert.equal(p.constants.reduce((a,b)=>a+b,0),5);assert.equal(q.options[q.correct],'8x + 5');break;}
 case'linear-distribute':{assert.equal(p.outer*p.coefficient+p.other,5);assert.equal(p.outer*p.constant,-12);assert.equal(q.options[q.correct],'5y − 12');break;}
 case'linear-table':{for(const[x,y]of p.points)assert.equal(p.slope*x+p.intercept,y);assert.deepEqual(q.stimulus.rows,p.points.map(r=>r.map(String)));assert.equal(q.options[q.correct],'y = 3x + 2');break;}
 case'triangle-inequality':{const valid=p.sets.filter(s=>{const[a,b,c]=[...s].sort((x,y)=>x-y);return a+b>c;});assert.deepEqual(valid,[[4,6,8]]);assert.equal(q.options[q.correct],'4 سم، 6 سم، 8 سم');break;}
 case'circle-area':{assert.equal((p.diameter/2)**2,25);assert.equal(q.options[q.correct],'25π');break;}
 case'inequality':{assert.equal(p.coefficient*(-4),p.boundary);for(const x of [-10,-5,-4,-3,0,5])assert.equal(p.coefficient*x<p.boundary,x>-4);assert.equal(q.options[q.correct],'x > −4');break;}
 case'unit-choice':assert.equal(q.options[q.correct],'المتر');assert.equal(p.dimension,'length');assert.equal(p.scale,'room');break;
 case'set-event':assert.deepEqual(p.outcomes,['حمراء','زرقاء']);assert.equal(q.options[q.correct],'أن تكون حمراء أو زرقاء');break;
 case'intercept-meaning':assert.equal(p.slope*0+p.intercept,10);assert.equal(q.options[q.correct],'الرسم الثابت قبل حساب المسافة');break;
 default:assert.fail('Missing independent oracle '+p.kind);
 }
 if(solved!==undefined){quantitative++;assert(Math.abs(v-solved)<1e-10,q.id+' answer mismatch');const equivalent=q.options.filter(o=>Math.abs(number(o)-solved)<1e-10);assert.equal(equivalent.length,1,q.id+' equivalent options');}
 assert.equal(q.options.length,4);assert.equal(new Set(q.options).size,4);assert.equal(q.options[q.correct],String(p.expected));
}
assert.equal(mathFreshItems.length,42);assert.equal(new Set(mathFreshItems.map(q=>q.referenceQuestionId)).size,20);
console.log(JSON.stringify({passed:true,items:mathFreshItems.length,skills:20,quantitative,otherConceptual:mathFreshItems.length-quantitative}));
