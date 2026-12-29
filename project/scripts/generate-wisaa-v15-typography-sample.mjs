import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {buildExamSheetDocx, buildExamKeyDocx, normalizeSaudiPrintOpts, extractDocxXmlEntries} from '../cloudflare/published81/wisaa/docx-export.mjs';
import {readZipStoredSync} from '../cloudflare/published81/wisaa/zip.mjs';

const project=path.resolve(import.meta.dirname,'..');
const output=path.resolve(process.argv[2]||path.join(project,'../evidence/implementation-v15/typography'));
await fs.mkdir(output,{recursive:true});
const visual=path.join(project,'cloudflare/published81/wisaa/visual-assets');
const pair=async(root,stem)=>({regular:await fs.readFile(path.join(root,stem+'400.ttf')),bold:await fs.readFile(path.join(root,stem+'700.ttf'))});
const fontAssets={
  'Noto Sans Arabic':await pair(path.join(project,'static-snapshot/assets/fonts'),'noto-arabic-'),
  'Noto Naskh Arabic':await pair(path.join(visual,'fonts'),'noto-naskh-arabic-'),
  'Noto Sans':await pair(path.join(visual,'fonts'),'noto-sans-latin-'),
};
const figurePath='assets/books-bars-v15.svg';
const sampleAssets=path.resolve(project,'../evidence/implementation-v15/typography/assets');
const figure=await fs.readFile(path.join(sampleAssets,'books-bars-v15.svg'),'utf8');
await fs.mkdir(path.join(output,'assets'),{recursive:true});
if(path.join(output,'assets')!==sampleAssets){
  for(const name of ['books-bars-v15.svg','books-bars-v15.png','chart-receipt.json']) await fs.copyFile(path.join(sampleAssets,name),path.join(output,'assets',name));
}
const logoDataUrl='data:image/png;base64,'+(await fs.readFile(path.join(visual,'ministry-education-logo.png'))).toString('base64');
const questions=[
  {id:'sample-1',type:'mcq',stem:'ما القيمة المنزلية للرقم ٣ في العدد ٣٤٢؟',options:['٣','٣٠٠','٣٠','٣٠٠٠'],answerKey:'٣٠٠',correctIndex:1,points:2,difficulty:'easy'},
  {id:'sample-2',type:'mcq',stem:'ما ناتج ٦ × ٤؟',options:['١٨','٢٠','٢٤','٣٠'],answerKey:'٢٤',correctIndex:2,points:2,difficulty:'easy'},
  {id:'sample-3',type:'mcq',stem:'يبين الرسم عدد الكتب. كم يزيد عدد كتب (د) على كتب (أ)؟',options:['٤','٢','٣','٥'],answerKey:'٤',correctIndex:0,points:2,difficulty:'medium',media:{type:'image',src:figurePath,alt:'رسم أعمدة: أ لديه ٤ كتب، ب لديه ٧، ج لديه ٥، د لديه ٨.',maxW:72,maxH:44}},
  {id:'sample-4',type:'true_false',stem:'١ متر يساوي ١٠ سنتيمترات.',answerKey:false,points:2,difficulty:'easy'},
  {id:'sample-5',type:'fill_blank',stem:'أكمل النمط: ٥، ١٠، ١٥، ____ .',answerKey:'٢٠',points:2,difficulty:'easy'},
  {id:'sample-6',type:'short_answer',stem:'وزّع خالد ٢٤ قلمًا بالتساوي على ٤ علب. كم قلمًا وضع في كل علبة؟',answerKey:'٦ أقلام',points:2,answerLines:2,difficulty:'medium'},
].map(q=>({...q,pointsExplicit:true,sourceType:'original_formatting_example'}));
const base={header:'saudi',headerLayout:'school',scoreTableMode:'total',coverMode:'inline',questionLayout:'table',language:'ar',headerLanguage:'ar',digits:'ar',color:'bw',ministry:true,gov1:'المملكة العربية السعودية',gov2:'وزارة التعليم',logoDataUrl,subject:'الرياضيات',grade:'الثالث الابتدائي',school:'مدرسة التدريب',duration:'٣٠ دقيقة',total:12,explain:false,studentGender:'all',staffGender:'neutral'};
assert.equal(normalizeSaudiPrintOpts(base).font,'naskh');
assert.equal(normalizeSaudiPrintOpts({...base,font:'default'}).font,'naskh');
assert.equal(normalizeSaudiPrintOpts({...base,font:'sans'}).font,'sans');
assert.equal(normalizeSaudiPrintOpts({...base,language:'en'}).language,'en');
const title='اختبار تدريبي في الرياضيات';
const result=[];
const variants=[
  ['Wisaa-V15-Arabic-Math','naskh',false,{}],
  ['Wisaa-V15-Sans-Comparison','sans',false,{}],
  ['Wisaa-V15-Arabic-Math-Key','naskh',true,{}],
  ['Wisaa-V15-Primary-Illustrated','naskh',false,{textSize:'large',questionLayout:'open'}],
  ['Wisaa-V15-Official-Review','naskh',false,{scoreTableMode:'review',questionLayout:'open'}],
];
for(const [name,font,key,more]of variants){
  const opts=normalizeSaudiPrintOpts({...base,...(font==='sans'?{font}: {}),...more});
  const bytes=(key?buildExamKeyDocx:buildExamSheetDocx)({title,metaLine:'الثالث الابتدائي · الرياضيات',modelId:'v15_arabic_math_format_sample',forms:[{label:'أ',questions}],opts,fontAssets,requireEmbeddedFonts:true,svgByPath:new Map([[figurePath,figure]])});
  const file=path.join(output,name+'.docx');
  await fs.writeFile(file,bytes);
  const entries=extractDocxXmlEntries(bytes);
  const document=entries['word/document.xml'];
  assert.ok(document.includes(font==='naskh'?'Noto Naskh Arabic':'Noto Sans Arabic'));
  assert.ok(document.includes('Noto Sans'));
  assert.ok(!document.includes('Multiple Choice'));
  assert.ok(document.includes('الرياضيات'));
  if(opts.scoreTableMode==='review'){
    assert.ok(document.includes('الدرجة النهائية رقمًا'));
    assert.ok(document.includes('الدرجة النهائية كتابةً'));
    assert.ok(document.includes('المدقق'));
  }
  const zip=readZipStoredSync(bytes);
  const zipNames=zip instanceof Map?[...zip.keys()]:Object.keys(zip);
  result.push({name:path.basename(file),font:opts.font,language:opts.language,textSize:opts.textSize,scoreTableMode:opts.scoreTableMode,questionLayout:opts.questionLayout,bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),embeddedFontParts:zipNames.filter(p=>p.startsWith('word/fonts/')).length});
}
await fs.writeFile(path.join(output,'sample-input.json'),JSON.stringify({title,sourceNotice:'أسئلة ورسمة تدريبية أصلية للمراجعة البصرية؛ ليست مقتبسة من كتاب محدد ولا معتمدة من الوزارة.',subjectLabel:'الرياضيات',gradeLabel:'الثالث الابتدائي',language:'ar',items:questions,print:base,variants:variants.map(([name,font,key,more])=>({name:name+'.docx',font,key,printOverrides:more}))},null,2));
await fs.writeFile(path.join(output,'source-render-receipt.json'),JSON.stringify({scope:'Typography and Arabic print specimen; no live generation or full regression gate.',defaultFont:'Noto Naskh Arabic',figure:{svg:figurePath,png:'assets/books-bars-v15.png',original:true,printedWidthMm:72,printedHeightMm:44,labelSizePt:9.07,digits:'Arabic-Indic',sourceBankModified:false},files:result},null,2));
console.log(JSON.stringify(result,null,2));
