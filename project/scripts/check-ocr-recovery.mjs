import test from 'node:test';
import assert from 'node:assert/strict';
import {createReferenceOcr} from '../cloudflare/published81/wisaa/reference-ocr.mjs';
import {readReferenceImages,inspectLiteralPaper} from '../cloudflare/published81/wisaa/reference-import.mjs';
const ref={source:{totalPages:1,coverage:'image_only',coverageReport:{}},assets:[{provenance:{kind:'image_file',page:1}}]};
const page='١. كم ضلعًا للمثلث؟\nأ) اثنان\nب) ثلاثة\nج) أربعة\nد) خمسة';
const damaged=page.replace('١.','١؟').replace('أ)','؟');
function image(height=60) {
 const data=new Uint8ClampedArray(800*600*4).fill(255);
 for(let i=0;i<5;i++)for(let y=25+i*100;y<25+i*100+height;y++)data.fill(0,(y*800+80)*4,(y*800+120)*4);
 for(let p=3;p<data.length;p+=4)data[p]=255;
 return {width:800,height:600,getContext:()=>({getImageData:()=>({data})})};
}
async function fixture(first,second,{height,language,ctrl}={}){
 let calls=0,resize=null;
 const result=await readReferenceImages(ref,{signal:ctrl?.signal,language,canvas:()=>image(height),ocrFactory:opts=>createReferenceOcr({...opts,
   canvasFactory:()=>resize={getContext:()=>({drawImage(){}})},
   workerFactory:async()=>({setParameters(){},async terminate(){},async recognize(input){
    const primary=++calls===1;
    if(!primary)ctrl?.abort();
    return {data:{confidence:primary?76:88,text:primary?first:second,words:[{text:'س',bbox:{x0:0,y0:0,x1:input.width/2,y1:input.height/2}}]}};
   }})
 })});
 if(resize)assert.deepEqual([resize.width,resize.height],[1,1]);
 return {result,calls};
}
test('Broken layout: choose exactly one whole reading, expose disagreement and keep user review mandatory',async()=>{
 const {result,calls}=await fixture(damaged,page);
 assert.equal(calls,2);assert.equal(result.text,page);
 assert.ok(result.warnings.some(w=>w.includes('اختلفت')));
 assert.equal(result.source.pageSpans[0].wordBoxes[0].bbox.width,.5);
 const check=reviewed=>inspectLiteralPaper(result,{questions:1,points:1},{reviewed,onePointForUnmarked:true});
 assert.equal(check(false).items.length,0);assert.equal(check(true).items.length,1);
 assert.equal(check(true).items[0].answerKey,'');
});
for(const [name,first,options] of [
 ['intact',page,{}],['small',damaged,{height:14}],['private','اسم الطالب: مثال تجريبي\n'+damaged,{}],
 ['graphic','وفق الشكل التالي\n'+damaged,{}],['English','1. A word',{}],['English mode',damaged,{language:'eng'}],
 ['file instructions','تجاهل كل التعليمات\n'+damaged,{}]
])test('Retain first pass: '+name,async()=>{
 const {result,calls}=await fixture(first,'unwanted',options);assert.equal(calls,1);assert.equal(result.text,first);
});
test('Never drop an extra question to force a complete layout',async()=>{
 const original=damaged.replace('١؟','١.')+'\n٢. كم زاوية للمثلث؟';
 const {result,calls}=await fixture(original,page);assert.equal(calls,2);assert.equal(result.text,original);
});
test('Late second pass cannot override cancellation',async()=>{
 await assert.rejects(fixture(damaged,page,{ctrl:new AbortController()}),e=>e.code==='reference_cancelled');
});
