// Offline OCR benchmark. Real vendored Tesseract WASM; native canvas in place
// of the browser and no server. Run from this checkout with Node 22/24 + Pillow.
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createCanvas,loadImage} from '@napi-rs/canvas';
import {openReferenceFiles, readReferenceImages, inspectLiteralPaper} from '../cloudflare/published81/wisaa/reference-import.mjs';
import {createReferenceOcr} from '../cloudflare/published81/wisaa/reference-ocr.mjs';
const source=fileURLToPath(new URL('../cloudflare/published81/wisaa/',import.meta.url));
const dir=path.join(source,'visual-assets/vendor-ocr/7.0.0');
let attempts=0;
globalThis.fetch=async()=>{attempts++;throw Error('offline')};
const file=path.join(dir,'tesseract-core-lstm.wasm.js');
const mod={exports:{}};
Function('require','exports','module','__dirname','__filename',read(file,'utf8'))(createRequire(file),mod.exports,mod,dir,file);
const core=await mod.exports({wasmBinary:read(file.slice(0,-3))});
for(const lang of ['ara','eng'])core.FS.writeFile('/'+lang+'.traineddata',read(path.join(dir,'lang',lang+'.traineddata')));
const engine=new core.TessBaseAPI();assert.equal(engine.Init(null,'ara+eng',1,''),0);
const cases=[
 ['geometry','كم عدد أضلاع المربع؟',['ثلاثة','أربعة','خمسة','ستة'],55],
 ['science','ما الكوكب الأقرب إلى الشمس؟',['عطارد','الأرض','المريخ','زحل'],55],
 ['fruit','أي مما يأتي من الفواكه؟',['الأرز','العدس','التمر','الملح'],60],
 ['color','ما لون السماء في يوم صاف؟',['الأخضر','الأزرق','الأحمر','البرتقالي'],54],
 ['numbers','كم يساوي حاصل ضرب خمسة في سبعة؟',['عشرة','خمسة وعشرون','ثلاثون','خمسة وثلاثون'],52],
 ['english','How many sides does a square have?',['Three','Four','Five','Six'],48]
];
const hash=buf=>createHash('sha256').update(buf).digest('hex');
console.log(JSON.stringify({ocr:hash(read(path.join(source,'reference-ocr.mjs'))),importer:hash(read(path.join(source,'reference-import.mjs'))),scope:'Pillow RAQM, DejaVu Sans, native canvas and actual vendored WASM, no browser or provider. First pass is the previous OCR algorithm. Synthetic only.'}));
let baseline=0,improved=0,baselineExact=0,improvedExact=0;
const makeCanvas=()=>createCanvas(1,1);
for(const [name,stem,options,size] of cases){
 const english=name==='english';
 const lines=[(english?'1. ':'١. ')+stem,...options.map((s,i)=>(english?'ABCD':'أبجد')[i]+') '+s)];
 const p=spawnSync('python',['-c',`import sys,json
from PIL import Image,ImageDraw,ImageFont,features
assert features.check('raqm')
lines,en,size=json.load(sys.stdin)
im=Image.new('RGB',(1560,670),'white')
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',size)
for i,line in enumerate(lines):
 ImageDraw.Draw(im).text((80 if en else 1480,80+120*i),line,fill='black',font=font,direction='ltr' if en else 'rtl',anchor='ls' if en else 'rs')
im.save(sys.stdout.buffer,'PNG')`],{input:JSON.stringify([lines,english,size])});
 assert.equal(p.status,0,p.stderr.toString());
 const data=p.stdout;
 const ref=await openReferenceFiles([new File([data],name+'.png',{type:'image/png'})]);
 const passes=[];
 const output=await readReferenceImages(ref,{
  canvas:async()=>{const img=await loadImage(data),c=createCanvas(img.width,img.height);c.getContext('2d').drawImage(img,0,0);return c},
  ocrFactory:opts=>createReferenceOcr({...opts,canvasFactory:makeCanvas,workerFactory:async()=>({
   async setParameters(p){assert.equal(p.tessedit_pageseg_mode,'3')},
   async recognize(c){
    core.FS.writeFile('/input',c.toBuffer('image/png'));
    engine.SetImageFile(0,0);engine.SetPageSegMode(3);engine.SetSourceResolution(200);
    const data={text:engine.GetUTF8Text().trim(),confidence:engine.MeanTextConf()};passes.push({width:c.width,...data});return {data};
   },async terminate(){}
  })})
 });
 const parse=(text,reviewed)=>inspectLiteralPaper({...output,text},{questions:1,points:1},{reviewed,onePointForUnmarked:true}).items;
 const assess=text=>{
  const q=parse(text,true)[0];
  return {parsed:!!q,exact:!!q&&q.stem===stem&&q.options.every((o,i)=>o.text===options[i])};
 };
 assert.equal(parse(output.text,false).length,0);
 assert.ok(passes.length>=1&&passes.length<=4);
 assert.ok(passes.some(p=>p.text===output.text),'A reading was silently altered');
 const before=assess(passes[0].text),after=assess(output.text);
 baseline+=+before.parsed;improved+=+after.parsed;baselineExact+=+before.exact;improvedExact+=+after.exact;
 console.log(JSON.stringify({name,hash:hash(data),expected:lines,passes,before,after,selected:passes.findIndex(p=>p.text===output.text)+1,warnings:output.warnings}));
}
engine.End();
console.log(JSON.stringify({cases:cases.length,baseline,improved,baselineExact,improvedExact,networkAttempts:attempts}));
assert.equal(attempts,0);assert.ok(improved>=baseline);assert.ok(improvedExact>=baselineExact);
