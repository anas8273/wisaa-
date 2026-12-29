// Local-only, no worker listening or remote requests. Exercises the real API
// handler and OOXML, not desktop Word rendering or an actual printer.
import {registerHooks} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createCanvas} from '@napi-rs/canvas';
import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import path from 'node:path';
import vm from 'node:vm';
import {readZipStoredSync} from '../cloudflare/published81/wisaa/zip.mjs';
import {WisaaError,readJson} from '../cloudflare/published81/wisaa/wisaa-http.mjs';
import {extractDocxXmlEntries} from '../cloudflare/published81/wisaa/docx-export.mjs';
registerHooks({load(url,ctx,next){
  if(url.endsWith('?raw'))return {format:'module',source:'export default '+JSON.stringify(readFileSync(new URL(url),'utf8')),shortCircuit:true};
  return next(url,ctx);
}});
const {handleApi}=await import('../cloudflare/published81/wisaa/feature-create.mjs');
const root=path.resolve(import.meta.dirname,'..');
const source=name=>readFileSync(path.join(root,'cloudflare/published81/wisaa',name),'utf8');
const sha=b=>createHash('sha256').update(b).digest('hex');
const dir=process.argv[2];
if(!dir)throw Error('Provide a private output directory.');
mkdirSync(dir,{recursive:true});
const env={ASSETS:{fetch:async req=>{
  const url=new URL(req.url||req);
  assert.equal(url.origin,'https://wisaa.test');
  assert.match(url.pathname,/^\/(fonts|assets\/wisaa-visuals)\/[a-zA-Z0-9.\/-]+$/);
  try{
    const bytes=readFileSync(path.join(root,'dist/public-draft/assets',url.pathname));
    return new Response(bytes,{headers:{'Content-Type':url.pathname.endsWith('.png')?'image/png':'font/ttf','Content-Length':String(bytes.length)}});
  }catch{return new Response('missing',{status:404});}
}}};
const wizard=source('create-wizard.js'),ctx=vm.createContext({window:{},document:{},URL,TextEncoder,Uint8Array,ar:String});
vm.runInContext(source('create-paper.js'),ctx);ctx.P=ctx.window.WisaaPaper;
vm.runInContext(wizard.slice(wizard.indexOf('var SINGLE_CHOICE_TYPES ='),wizard.indexOf('function newDocumentId(')),ctx);
const options=['الصخر','الماء','الحديد','الملح','القطن','الشمع'];
const stem='مَا الْمَادَّةُ السَّائِلَةُ فِي دَرَجَةِ حَرَارَةِ الْغُرْفَةِ؟';
const q=(i,n=4)=>({id:'question_'+i,type:'mcq',stem:i===1?stem:i===2?'Which substance is a liquid at room temperature?':'أيّ المواد الآتية سائلة في درجة حرارة الغرفة في المثال رقم '+i+'؟',options:options.slice(0,n).map((text,j)=>({id:'opt_'+(j+1),text})),answerKey:'الماء',correctOptionId:'opt_2',correctIndex:1,points:1,explanation:'PRIVATE_KEY_MARKER_'+i});
const first=q(1);first.stem='مَا الْمَادَّةُ السَّائِلَةُ فِي دَرَجَةِ حَرَارَةِ الْغُرْفَةِ؟';
function image(i){
  const canvas=createCanvas(i%2?600:1200,i%2?1200:600),c=canvas.getContext('2d');
  c.fillStyle='#f1fafa';c.fillRect(0,0,canvas.width,canvas.height);
  for (const x of [0,canvas.width-48]) for (const y of [0,canvas.height-48]) {
    c.fillStyle=x===0?(y===0?'red':'green'):(y===0?'blue':'orange');c.fillRect(x,y,48,48);
  }
  c.fillStyle='#104490'; c.fillRect(90,100,canvas.width-180,canvas.height-200);
  c.fillStyle='white'; c.font='150px sans-serif'; c.fillText(String(i),canvas.width/2-35,canvas.height/2+48);
  return {type:'image',src:canvas.toDataURL('image/png'),alt:'FIGURE_MARK_'+i};
}
const school='مدرسة الاختبار والمراجعة المستقلة لتنمية مهارات التعلم والتفكير العلمي والابتكار في التعليم العام بالمنطقة التعليمية';
const written=[];
const request=async (id,questions,extra={},key=false)=>{
  const opts={header:'saudi',headerLayout:'school',font:'arial',grade:'الخامس الابتدائي',subject:'العلوم',language:'ar',schoolName:school,color:'teal',showExplain:true,total:questions.length,...extra};
  const req=new Request('https://wisaa.test/api/wisaa/create/'+(key?'key':'sheet')+'.docx',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://wisaa.test'},body:JSON.stringify({title:'تجربة اصطناعية للطباعة · علوم',teacherApproved:true,includeKey:key,sheets:[{items:questions}],opts})});
  const bytes=await handleApi(req,env,{}, {readJson,WisaaError,binaryRes:b=>b});
  const xml=extractDocxXmlEntries(bytes),doc=xml['word/document.xml'],z=readZipStoredSync(bytes);
  assert.match(doc,/<w:document/);
  assert.equal(/w:orient="landscape"/.test(doc),opts.orientation==='landscape');
  if(!key)for(const [name,value] of z)assert.ok(!Buffer.from(value).includes('PRIVATE_KEY_MARKER_'),name);
  if(id){writeFileSync(path.join(dir,id+'.docx'),bytes);written.push({id,bytes:bytes.length,sha256:sha(bytes),entries:z.size});}
  return {z,doc,xml,bytes};
};
const results=[];
async function probe(id,test){try{const details=await test();results.push({id,ok:true,...details});}catch(e){results.push({id,ok:false,error:e.message,code:e.code,details:e.details||e.extra});}}
const sample=[first,q(2)];
const arabicSample=[first,{...q(2),stem:"أيّ المواد الآتية تذيب السكر في التجربة الصفية؟"}];
for(const headerLayout of ['school','compact','administrative','yamal','yamal_alt','academic','bilingual','worksheet','collection'])for(const studentGender of ['boys','girls']){
  const id='P03-'+headerLayout+'-'+studentGender;
  await probe(id,async()=>{
    const {doc}=await request(id,arabicSample,{headerLayout,studentGender,staffGender:studentGender==='boys'?'male':'female'});
    const flat=doc.replace(/<[^>]+>/g,'').replace(/[\u200e\u200f]/g,'');
    return {fullSchool:flat.includes(school),genderLabel:flat.includes(studentGender==='boys'?'الطالب':'الطالبة'),charCount:flat.length};
  });
}
for (let font of ['majalla','naskh','sans','traditional','arial'])for(let textSize of ['normal','large'])for(let orientation of ['portrait','landscape']){
 const id=['P04',font,textSize,orientation].join('-');
 await probe(id,async()=>{
   const {doc,z}=await request(id,sample,{font,textSize,orientation});
   assert.ok(doc.includes('Which substance'));
   return {fontFiles:[...z.keys()].filter(k=>k.startsWith('word/fonts/')).length};
 });
}
for(let font of ['majalla','naskh','sans','traditional','arial'])for(let textSize of ['normal','large'])for(let orientation of ['portrait','landscape']){
 const id=['P04-ar-control',font,textSize,orientation].join('-');
 await probe(id,async()=>{
   const {doc,z}=await request(id,arabicSample,{font,textSize,orientation});
   assert.ok(doc.normalize('NFC').includes(first.stem.normalize('NFC')));
   return {fontFiles:[...z.keys()].filter(k=>k.startsWith('word/fonts/')).length};
 });
}
for(let n of [4,5,6])for(let omr of [false,true]){
  const id='P05-'+n+(omr?'-omr':'-ordinary');
  await probe(id,async()=>{
    const rows=[q(3,n)];const eligibility=ctx.omrStats(rows);
    assert.equal(eligibility.eligible,n===4);
    if(omr && n>4){await assert.rejects(()=>request(null,rows,{embeddedOmrStrip:true}),e=>e.code==='embedded_omr_option_limit');return {denied:true,uiReason:eligibility.reason};}
    const {doc}=await request(id,rows,{embeddedOmrStrip:omr});for (const label of options.slice(0,n))assert.ok(doc.includes(label));
  });
}
const ten=Array.from({length:10},(_,k)=>({...q(k+1),stem:k%2===0?'ما العدد الظاهر في البطاقة ذات الزوايا الملونة رقم '+(k+1)+'؟':'أي المواد الآتية سائلة في درجة حرارة الغرفة في المثال '+(k+1)+'؟',...(k%2===0?{options:['واحد','اثنان','ثلاثة','أربعة','خمسة'],correctIndex:k/2,correctOptionId:'opt_'+(k/2+1),answerKey:['واحد','اثنان','ثلاثة','أربعة','خمسة'][k/2]}:{}),...(k%2===0?{media:image(k/2+1)}:{})}));
for(const layout of ['table','open']){
  const id='P07-'+layout;
  await probe(id,async()=>{
    const rows=layout==='table'?ten:ten.toReversed();
    const {doc,z}=await request(id,rows,{questionLayout:layout});
    const hashes=new Set([...z.entries()].filter(([k])=>k.startsWith('word/media/')).map(([,v])=>sha(v)));
    const expected=rows.filter(q=>q.media).map(q=>({id:q.id,alt:q.media.alt,hash:sha(Buffer.from(q.media.src.split(',')[1],'base64'))}));
    let prev=-1;
    for (let {id,alt,hash} of expected){
      assert.ok(hashes.has(hash),'missing image bytes '+id);
      let at=doc.indexOf(alt);assert.ok(at>prev,'missing/misordered image '+id);prev=at;
    }
    return {expected};
  });
}
await probe('P07-broken-image',async()=>{
 const row={...q(4),media:{type:'image',src:'/assets/wisaa-visuals/missing-example.png',alt:'تعذر تحميل الشكل'}};
 await assert.rejects(()=>request(null,[row]),e=>/image|media|asset/.test(e.code));
});
await probe('P02',async()=>{
 const rows=[{...first,media:image(1)}];
 const paper=await request('P02-sheet',rows);
 const key=await request('P02-key',rows,{},true);
 assert.ok(Object.values(key.xml).join('').includes('PRIVATE_KEY_MARKER_1'),'positive key missing');
 return {studentFilesScanned:paper.z.size,teacherFilesScanned:key.z.size};
});
await probe('W02',async()=>{
 const rows=[{...first,options:first.options.toReversed(),correctIndex:2}];
 assert.deepEqual([...ctx.P.keyIndexes(rows[0])],[2]);
 const {doc}=await request('W02',rows);
 assert.ok(doc.normalize('NFC').includes(first.stem.normalize('NFC')));
 return {keyId:rows[0].options[2].id,letter:2};
});
for(const font of ['majalla','naskh','sans','traditional','arial'])for(const textSize of ['normal','large'])for(const orientation of ['portrait','landscape']){
  const id=['P04-mixed-reviewed',font,textSize,orientation].join('-');
  await probe(id,async()=>{
    const {doc}=await request(id,sample,{font,textSize,orientation,printMixedEnglish:true});
    assert.ok(doc.includes('Which substance'));
    return {manualReview:true};
  });
}
const report={scope:'Node same-origin Request via unmodified handler and real DOCX packages. Layout metadata only. Desktop rendering, visual print and PDFs require separate checks.',results,written,failed:results.filter(r=>!r.ok).length};
writeFileSync(path.join(dir,'docx-report.json'),JSON.stringify(report,null,2));
console.log({cases:results.length,failed:report.failed,files:written.length});
for(let r of results.filter(x=>!x.ok||x.fullSchool===false||x.genderLabel===false))console.log(r.id,r.code,r.error?.slice(0,120),r.fullSchool,r.genderLabel);
if(report.failed)process.exitCode=1;
