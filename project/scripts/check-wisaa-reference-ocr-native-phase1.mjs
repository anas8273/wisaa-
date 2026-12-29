// Actual Tesseract 7 Node worker evidence on original synthetic text fixtures.
// This measures the local models; browser/CSP and textbook coverage are separate.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';

const project=path.resolve(import.meta.dirname,'..');
const evidence=path.resolve(project,'../../phase1-implementation-evidence/reference-media');
const runtime=process.env.WISAA_TESSERACT_JS||process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES||'';
const require=createRequire(import.meta.url);
const resolvePkg=name=>runtime?path.join(runtime,name):name;
const {createWorker}=require(resolvePkg('tesseract.js'));
assert.equal(require(resolvePkg('tesseract.js/package.json')).version,'7.0.0');
assert.equal(require(resolvePkg('tesseract.js-core/package.json')).version,'7.0.0');
const vendor=path.join(project,'cloudflare/published81/wisaa/visual-assets/vendor-ocr/7.0.0');
await fs.access(path.join(project,'dist/public-draft/worker.js'));await fs.mkdir(evidence,{recursive:true});
const fixtures=[
  {file:'ocr-arabic-original.png',language:'ara',lines:['اختبار الرياضيات','اسم الطالب','أوجد ناتج الجمع','ثلاثة زائد خمسة يساوي ثمانية'],kind:'clear_arabic_prose',font:'/usr/share/fonts/truetype/noto/NotoNaskhArabic-Regular.ttf',size:78,rtl:true},
  {file:'ocr-english-original.png',language:'eng',lines:['SCIENCE TEST','Student name','Plants need water and sunlight.','Choose the correct answer.'],kind:'clear_english_prose',font:'/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf',size:62,rtl:false},
  {file:'ocr-arabic-math-table-original.png',language:'ara+eng',lines:['اختر الإجابة الصحيحة','المستطيل له أربعة أضلاع','٣ + ٥ = ٨'],kind:'arabic_math_table_probe',font:'/usr/share/fonts/truetype/noto/NotoNaskhArabic-Regular.ttf',size:76,rtl:true,table:true},
];
const rendered=spawnSync('python',['-c',`import sys,json,os
from PIL import Image,ImageDraw,ImageFont,features
data=json.load(sys.stdin)
for spec in data['fixtures']:
 image=Image.new('RGB',(1400,700),'white'); draw=ImageDraw.Draw(image)
 font=ImageFont.truetype(spec['font'],spec['size'])
 for i,line in enumerate(spec['lines']):
  opts={'font':font,'fill':'black','anchor':'mm'}
  if spec['rtl']: opts['direction']='rtl'; opts['language']='ar'
  draw.text((700,110+i*140),line,**opts)
 if spec.get('table'):
  draw.rectangle((45,35,1355,625),outline='black',width=3)
  for y in [190,330,470]:draw.line((45,y,1355,y),fill='black',width=2)
  draw.line((220,190,220,625),fill='black',width=2)
 image.save(os.path.join(data['evidence'],spec['file']))
print(json.dumps({'renderer':'Pillow','raqm':features.check('raqm'),'dimensions':[1400,700]}))`],{input:JSON.stringify({evidence,fixtures}),encoding:'utf8'});
assert.equal(rendered.status,0,rendered.stderr);const renderer=JSON.parse(rendered.stdout);assert.equal(renderer.raqm,true,'Arabic fixtures must use proper shaping');
const driveInput=path.resolve(project,'../../v16-audit/drive/09-math-primary-render/page-1.png');
let externalReferenceProbe='available';
try{await fs.access(driveInput);fixtures.push({file:'drive-primary-reference-row',input:driveInput,language:'ara+eng',lines:['1. انظر إلى الصورة، ثم ضع دائرة حول الكرة القريبة من الصندوق.'],kind:'existing_drive_reference_table_probe',rectangle:{left:56,top:222,width:798,height:144}});}catch{externalReferenceProbe='unavailable in this checkout; synthetic fixtures only';}
const normalize=text=>String(text||'').normalize('NFKC').replace(/[\u064b-\u065f\u0670\u0640\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/[.,،؛:؟!?()[\]{}]/g,' ').replace(/\s+/g,' ').trim();
function distance(a,b){a=[...a];b=[...b];let prev=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){const next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,prev[j]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));prev=next;}return prev[b.length];}
const results=[];
for(const fixture of fixtures){
  const file=fixture.input||path.join(evidence,fixture.file),expected=fixture.lines.join('\n'),started=Date.now();
  let worker,timer;
  try{
    const ready=createWorker(fixture.language,1,{langPath:path.join(vendor,'lang'),gzip:false,cacheMethod:'none',legacyCore:false,legacyLang:false});
    worker=await Promise.race([ready,new Promise((resolve,reject)=>{timer=setTimeout(()=>reject(new Error('native OCR initialization exceeded 60 seconds')),60000);})]);clearTimeout(timer);
    await worker.setParameters({preserve_interword_spaces:'0',tessedit_pageseg_mode:'3',user_defined_dpi:'200'});
    const initialized=Date.now();
    const result=await Promise.race([worker.recognize(file,fixture.rectangle?{rectangle:fixture.rectangle}:{}, {text:true,blocks:false,hocr:false,tsv:false}),new Promise((resolve,reject)=>{timer=setTimeout(()=>reject(new Error('native OCR page exceeded 90 seconds')),90000);})]);clearTimeout(timer);
    const actual=result.data.text.trim(),nExpected=normalize(expected),nActual=normalize(actual),expectedWords=nExpected.split(' '),actualWords=new Set(nActual.split(' '));
    const wordRecall=expectedWords.filter(word=>actualWords.has(word)).length/expectedWords.length;
    const measured={fixture:fixture.file,kind:fixture.kind,language:fixture.language,sourcePath:file,rectangle:fixture.rectangle||null,sha256:createHash('sha256').update(await fs.readFile(file)).digest('hex'),expected,actual,confidence:result.data.confidence,characterErrorRate:distance(nExpected,nActual)/[...nExpected].length,expectedWordRecall:wordRecall,initializationMs:initialized-started,recognitionMs:Date.now()-initialized,requiresTeacherReview:true};
    results.push(measured);console.log(JSON.stringify(measured));
    assert.ok(actual.length>5,'Actual engine should produce text');
    if(fixture.kind.startsWith('clear_'))assert.ok(wordRecall>=.75,'Clear fixture expected-word recall below 75%; investigate rather than claiming success');
  }finally{clearTimeout(timer);if(worker)await worker.terminate();}
}
const receipt={suite:'wisaa-reference-ocr-native-phase1',engine:'tesseract.js',version:'7.0.0',environment:'Node worker thread; no browser automation',parameters:{preserve_interword_spaces:0,tessedit_pageseg_mode:3,user_defined_dpi:200},modelRepository:'https://github.com/tesseract-ocr/tessdata_fast',modelCommit:'87416418657359cb625c412a48b6e1d6d41c29bd',models:{ara:createHash('sha256').update(await fs.readFile(path.join(vendor,'lang/ara.traineddata'))).digest('hex'),eng:createHash('sha256').update(await fs.readFile(path.join(vendor,'lang/eng.traineddata'))).digest('hex')},renderer,results,externalReferenceProbe,functionalCasesCompleted:results.length,browserVerified:false,curriculumTrained:false,scope:'Three original synthetic Arabic/English fixtures and, when available, one bounded row from an existing authorized local Drive reference. Completion is not a correctness acceptance of math or table OCR. This is not a benchmark of every Saudi textbook, handwriting, scan quality, or answers.'};
await fs.writeFile(path.join(evidence,'native-ocr-receipt.json'),JSON.stringify(receipt,null,2));
console.log(JSON.stringify({passed:results.length,browserVerified:false,evidence:path.join(evidence,'native-ocr-receipt.json')}));
