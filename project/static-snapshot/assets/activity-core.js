'use strict';
(() => {
 const shuffle=(items,random=Math.random)=>{const out=[...items];for(let i=out.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[out[i],out[j]]=[out[j],out[i]];}return out;};
 function newNumber(grade){const rand=(a,b)=>a+Math.floor(Math.random()*(b-a+1));if(grade==='g3')return {model:'place',target:rand(102,987),digits:[0,0,0]};if(grade==='g6'){const base=rand(0,1)?4:3;return {model:'fraction',base,num:rand(1,base-1),den:base===4?8:12,cells:[]};}const a=rand(2,6),x=rand(-5,7),b=rand(1,9);return {model:'equation',a,b,x,c:a*x+b,value:''};}
 const numberCorrect=a=>a.model==='place'?a.digits[0]*100+a.digits[1]*10+a.digits[2]===a.target:a.model==='fraction'?a.cells.length===a.num*a.den/a.base:a.value!==''&&Number(a.value)===a.x;
 function toSeed(a){return a.model==='place'?String(a.target):a.model==='fraction'?[a.base,a.num,a.den].join('.'):[a.a,a.b,a.x].join('.');}
 function fromSeed(grade,seed){if(typeof seed!=='string'||seed.length>25)return null;const p=seed.split('.').map(Number);if(grade==='g3'&&p.length===1&&Number.isInteger(p[0])&&p[0]>=102&&p[0]<=987)return {model:'place',target:p[0],digits:[0,0,0]};if(grade==='g6'&&p.length===3&&p.every(Number.isInteger)&&[3,4].includes(p[0])&&p[1]>0&&p[1]<p[0]&&p[2]===(p[0]===4?8:12))return {model:'fraction',base:p[0],num:p[1],den:p[2],cells:[]};if(grade==='g9'&&p.length===3&&p.every(Number.isInteger)&&p[0]>=2&&p[0]<=6&&p[1]>=1&&p[1]<=9&&p[2]>=-5&&p[2]<=7)return {model:'equation',a:p[0],b:p[1],x:p[2],c:p[0]*p[2]+p[1],value:''};return null;}
 window.NafsActivityCore={shuffle,newNumber,numberCorrect,toSeed,fromSeed};
})();
