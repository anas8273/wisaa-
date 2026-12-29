import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {buildExamSheetDocx,buildExamKeyDocx,normalizeSaudiPrintOpts,extractDocxXmlEntries,docxParagraph} from '../cloudflare/published81/wisaa/docx-export.mjs';

const outDir=process.env.WISAA_PRINT_SAMPLE_DIR;
if (outDir) mkdirSync(outDir,{recursive:true});
assert.match(docxParagraph('احسب 1/2'), /<m:f>/);
assert.match(docxParagraph('التاريخ 3/5/1448',{enableOmml:false}), /3\/5\/1448/);
const layouts=['school','compact','administrative','academic','bilingual','worksheet','collection','simple','full'];
let docs=0;
for (const layout of layouts) for (const [kind,build] of [['student',buildExamSheetDocx],['key',buildExamKeyDocx]]) {
  const opts=normalizeSaudiPrintOpts({
    ...(['simple','full'].includes(layout)?{hdr:layout}:{headerLayout:layout}),
    schoolName:'مدرسة العلوم',subject:'علوم',grade:'الخامس',year:'1448/1449 هـ',date:'3/5/1448',
    digits:'en',term:'الثاني',teacher:'ندى',principal:'أمل',closingSignatures:true
  });
  const res=build({title:'اختبار العلوم 1448/1449 هـ',brandLogoSvg:'',opts,
    forms:[{label:'أ',questions:[{kind:'mcq',stem:'أي الكواكب أقرب إلى الشمس؟',options:['عطارد','زحل','المشتري','الأرض'],key:0,points:1}]}]});
  const bytes=res.bytes||res;
  const xml=extractDocxXmlEntries(bytes)['word/document.xml'];
  const body=xml.replace(/<[^>]*>/g,'').replace(/[\u200e\u200f]/g,'');
  assert.match(body,/اختبار العلوم 1448\/1449/,layout+' '+kind);
  assert.doesNotMatch(xml,/<m:f>/);
  if (outDir) writeFileSync(outDir+'/'+layout+'-'+kind+'.docx',bytes);
  docs++;
}

const source=readFileSync(new URL('../cloudflare/published81/wisaa/create-print.js',import.meta.url),'utf8');
function preview(payload, fail=false, missing='') {
  const rendered=[];
  const node=()=>({style:{setProperty(){}},setAttribute(){},addEventListener(){},appendChild(){},classList:{add(){}}});
  const elements=Object.fromEntries(['cp-root','cp-print','cp-pdf','cp-native-text','cp-export-error'].map(id=>[id,node()]));
  const render=kind=>()=>{ if(fail) throw Error('render'); rendered.push(kind);return node(); };
  const window={WisaaPaper:{render:render('student'),renderKey:render('key'),renderSchoolPortfolio:render('portfolio')},addEventListener(){},WisaaExamFonts:{requireRendered(){}}};
  elements['cp-root'].querySelectorAll=()=>[];
  if(missing==='paper') delete window.WisaaPaper;
  if(missing==='root') delete elements['cp-root'];
  runInNewContext(source,{window,document:{getElementById:id=>elements[id],createElement:node},location:{search:'?key=only'},URLSearchParams,setTimeout(){},sessionStorage:{getItem:()=>JSON.stringify(payload)},localStorage:{removeItem(){}}});
  return {rendered,disabled:['cp-print','cp-pdf','cp-native-text'].every(id=>elements[id].disabled===true)};
}
for(const value of ['false',false,null,undefined]) assert.deepEqual(preview({sheets:[{}],withKey:value,keyOnly:value}),{rendered:['student'],disabled:false});
assert.deepEqual(preview({sheets:[{}],withKey:true}).rendered,['key']);
for(const payload of [{},{sheets:[]},{sheets:[null]},{sheets:[1]},{sheets:[[]]}]) assert.ok(preview(payload).disabled);
for(const payload of [{sheets:[{}]},{portfolio:{}}]) assert.ok(preview(payload,true).disabled);
for(const portfolio of [true,'bad',[]]) assert.ok(preview({portfolio}).disabled);
assert.deepEqual(preview({portfolio:{title:'حقيبة'}}),{rendered:['portfolio'],disabled:false});
for(const missing of ['root','paper']) assert.ok(preview({sheets:[{}]},false,missing).disabled);
console.log(docs+' DOCX outputs, 2 math/date assertions and 18 preview checks passed');
