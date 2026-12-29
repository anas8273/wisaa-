import {test} from 'node:test';
import {blank,ingest} from './wisaa-archive-monitor.mjs';
import assert from 'node:assert/strict';
function one(title,extra={},catalog=false){
 const s=blank(), row={url:'https://t.me/school_ref/182',title,...extra};
 ingest(s,catalog?{resources:[row]}:[row]);
 return s.candidates[0]
}
const declared={grade:'1',kind:'practice',type:'final',term:1,subject:'لغتي',year:'1448'};
test('publisher heading and inner heading disagree about the test type',()=>{
 const r=one('اختبار نهائي لغتي أول ابتدائي ف١',{...declared,headerText:'اختبار الفترة الأولى للصف الأول الابتدائي ف١'},true);
 assert.equal(r.status,'conflict');assert.equal(r.trainable,false);assert.equal(r.rights,'link-review-only')
});
test('title and internal document grade mismatch',()=>{
 const r=one('اختبار تفكير ناقد أول ثانوي ف٢',{headerText:'اختبار فتري للصف الثالث متوسط الفصل الدراسي الثاني'});
 assert.equal(r.status,'conflict');assert.equal(r.grade,'10')
});
test('first period is not first semester and the subject is not left unknown',()=>{
 const r=one('اختبار الإدارة المالية الفترة الأولى ثاني ثانوي الفصل الثاني ١٤٤٧');
 assert.deepEqual([r.grade,r.term,r.subject,r.type,r.status],['11',2,'الإدارة المالية','periodic','pending'])
});
test('digital citizenship is distinct from digital technology',()=>{
 assert.equal(one('اختبار المواطنة الرقمية ثالث ثانوي ف٢').subject,'المواطنة الرقمية');
 assert.equal(one('اختبار التقنية الرقمية ٣ ثالث ثانوي ف١').subject,'التقنية الرقمية')
});
test('two periods and one semester do not imply two semesters',()=>{
 const r=one('اختبار الفترة الثانية للصف الثالث الثانوي الفصل الأول 1448 الكتابة الوظيفية والإبداعية');
 assert.deepEqual([r.grade,r.term,r.subject,r.status],['12',1,'الكتابة الوظيفية والإبداعية','pending'])
});
test('declared semester differs from inner one, no header body retained',()=>{
 const r=one('لغتي',{...declared,headerText:'اختبار نهائي أول ابتدائي الفصل الدراسي الثاني جملةللفحص'},true);
 assert.equal(r.status,'conflict');assert(!JSON.stringify(r).includes('جملةللفحص'))
});
test('metadata remains in review even when it agrees',()=>{
 const r=one('اختبار نهائي لغتي أول ابتدائي ف١',{...declared,headerText:'اختبار نهائي لغتي أول ابتدائي ف١'},true);
 assert.equal(r.status,'pending');assert.equal(r.trainable,false)
});
test('changing or removing the internal heading forces review, replay remains idempotent',()=>{
 const s=blank(),x={title:'اختبار لغتي',url:'https://t.me/school_ref/182',...declared};
 const batch=headerText=>ingest(s,{resources:[{...x,headerText}]});
 assert.equal(batch('اختبار نهائي أول ابتدائي').new,1);
 assert.equal(batch('اختبار دوري ثاني ابتدائي').edited,1);
 assert.equal(batch('اختبار دوري ثاني ابتدائي').repeat,1);
 assert.equal(batch(undefined).edited,1);assert.equal(s.candidates.length,1);assert.equal(s.candidates[0].status,'conflict')
});
test('private marker must not pass through a new header input',()=>{
 const r=one('اختبار لغتي',{...declared,headerText:'تسريب 0555555555'},true);
 assert.equal(r.status,'rejected');assert(!JSON.stringify(r).includes('0555555555'));assert.equal(r.url,'')
});
test('citizenship cannot be auto-associated with another subject by the input',()=>{
 const r=one('اختبار نهائي',{...declared,subject:'التقنية الرقمية',headerText:'اختبار المواطنة الرقمية'},true);
 assert.equal(r.status,'conflict')
});
