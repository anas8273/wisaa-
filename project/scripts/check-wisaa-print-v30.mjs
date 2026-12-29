import assert from 'node:assert/strict';
import {normalizeSaudiPrintOpts,buildExamSheetDocx,buildExamKeyDocx,extractDocxXmlEntries} from '../cloudflare/published81/wisaa/docx-export.mjs';
const options = {hdr:'saudi',headerLayout:'school',school:'مدرسة الاختبار',grade:'الخامس الابتدائي',subject:'اللغة الإنجليزية',courseSection:'المسار العام',teacher:'سارة',keySignatures:true,staffGender:'female',studentGender:'girls',ministry:true,gov1:'المملكة العربية السعودية',gov2:'وزارة التعليم',term:'الأول',year:'١٤٤٧ هـ',headerLanguage:'ar',language:'en',coverMode:'separate',total:2,renderedPageCount:2};
for(const hdr of ['simple','full']){
  const actual=normalizeSaudiPrintOpts({...options,hdr});
  assert.equal(actual.hdr,hdr);
  assert.equal(actual.ministry,false);
  assert.equal(actual.courseSection,'');
}
assert.equal(normalizeSaudiPrintOpts({}).ministry,false);
assert.equal(normalizeSaudiPrintOpts(options).courseSection,options.courseSection);
assert.equal(normalizeSaudiPrintOpts(options).renderedPageCount,undefined);
const questions=['k_y','x_1 + 3 = 7'].map((stem,i)=>({type:'fill_blank',stem,answer:i?'4':'e',points:1,id:'print-'+i}));
const args={modelId:'AR30',forms:[{formId:'AR30',label:'A',questions}],title:'English',opts:options};
const student=extractDocxXmlEntries(buildExamSheetDocx(args)),xml=student['word/document.xml'];
const key=extractDocxXmlEntries(buildExamKeyDocx(args))['word/document.xml'];
function has(source,fragment){assert.ok(source.includes(fragment),'Missing '+fragment);}
has(xml,'k_y');
has(xml,'وزارة التعليم');
has(xml,options.courseSection);
has(xml,'الطالبة');
has(key,'Prepared by');
assert.ok(!xml.includes('Prepared by'));
has(student['word/footer1.xml'],'NUMPAGES');
has(student['word/footer1.xml'],'>2</w:t>');
assert.ok(xml.includes('subscript')||xml.includes('<m:sSub>'),'mathematical subscripts preserved');
console.log('PASS V30 opt-in school identity, cover, page cache, signatures, spelling and math');
