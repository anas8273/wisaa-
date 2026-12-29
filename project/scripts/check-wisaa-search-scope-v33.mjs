// Local inventory/search checks only. No external service, student data or curricular certification.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {basename,join} from 'node:path';
import {learnerView,MODELS,GRADES,SUBJECTS} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {curriculumReviewFor} from '../cloudflare/published81/wisaa/curriculum-scope-v19.mjs';
import {semesterInfo} from '../cloudflare/published81/wisaa/catalog-semester.mjs';
import {itemMatchesQuery} from '../cloudflare/published81/wisaa/wisaa-library.mjs';
import {parseTeacherIntent,primeTeacherSearch,unifiedSearchModels as search,unifiedSearchHub as hub} from '../cloudflare/published81/wisaa/wisaa-search-engine.mjs';

const assets=join(import.meta.dirname,'../cloudflare/published81/wisaa/bank-packs/v8-1447h');
const env={ASSETS:{fetch:async r=>new Response(readFileSync(join(assets,basename(new URL(r.url).pathname))))}};
const counts={scopes:0,matched:0,practiceOnly:0,unsupportedEdition:0,modelChecks:0,blocked:0,library:0};
function none(r,q){
  assert.deepEqual(r.models,[],q);
  assert.equal(r.coverageSufficient,false,q);
  assert.equal(r.semesterVerified,false,q);
  assert.equal(r.availableScopedItems,0,q);
}
const pairs=new Set(MODELS.filter(m=>m.examType==='final').map(m=>m.gradeId+'-'+m.subject));
assert.equal(pairs.size,84);
for(const pair of pairs){
  const [grade,subject]=pair.split('-');
  for(const semester of [1,2]){
    const filter={grade,subject,examType:'final',edition:'١٤٤٧'};
    const r=search('ف'+semester,filter);
    counts.scopes++;
    if((semester===2&&['s1-biology','s1-critical','s3-digital'].includes(pair))||(semester===1&&pair==='s3-reading')||pair==='s3-biology'||pair==='s2-business'||pair==='s3-business'||(semester===2&&['s2-chemistry','s3-chemistry'].includes(pair))){
      none(r,pair);
      assert.equal(r.practiceOnly,true);
      assert.equal(r.curriculumReview.certified,false);
      assert.match(r.noticeAr,/تدريب/);
      counts.practiceOnly++;
    } else {
      assert.equal(r.semesterVerified,true,pair);
      assert.equal(r.models.length,2,pair);
      for(const m of r.models){
        assert.equal(m.subject,subject);
        assert.equal(m.gradeId,grade);
        const info=semesterInfo(m);
        assert.equal(info.semester,semester);
        assert.equal(info.edition,'1447');
        assert.equal(info.status,'proven');
        counts.modelChecks++;
      }
      counts.matched++;
    }
    const unavailable=search('ف'+semester,{...filter,edition:'۱۴۴۸'});
    none(unavailable,pair);
    assert.equal(unavailable.editionMismatch,true);
    counts.unsupportedEdition++;
  }
}
assert.equal(counts.matched,156);
assert.equal(counts.practiceOnly,12);
await primeTeacherSearch(env,'علوم خامس ابتدائي ١٤٤٧');
for(const q of ['علوم الخامس ١٤٤٨','علوم الخامس ۱۴۴۴','العلوم خامس ١٤٤٨ هـ','علوم ٥ عام 2026',
  'العلوم الصف الخامس الفصل الثالث','خامس ابتدائي أحياء','العلوم الخامس والسادس','علوم ٥ ف١ وف٢',
  'علوم الصف الخامس طبعة ١٤٤٨ أو ١٤٤٧','علوم الصف الخامس 1447/1448','رياضيات وعلوم سادس ابتدائي',
  'علوم ثاني متوسط ف٢ ١٤٤٨','أحياء ثالث ثانوي','أحياء ثالث ثانوي الفصل الثاني']){
    const result=hub(q);
    none(result,q);
    assert.ok(result.noticeAr,q);
    assert.ok(!result.results.some(r=>r.resultType==='model'),q);
    counts.blocked++;
}
const scope={grade:'p5',subject:'science'};
none(search('',{...scope,edition:'1448'}),'inactive edition, filters only');
none(search('علوم الخامس ١٤٤٧',{edition:'1448'}),'conflicting edition filter');
none(search('علوم الخامس ١٤٤٨',{edition:'1447'}),'conflicting edition in query');
for(const r of [hub('علوم الخامس ١٤٤٧'),search('',{...scope,edition:'1447'})]){
  assert.equal(r.models.length,4);
  assert.equal(r.coverageSufficient,true);
  assert.ok(r.availableScopedItems>0);
}
for(const sem of [1,2]){
  const r=hub('علوم ٥ ف'+sem+' طبعة ۱۴۴۷');
  assert.equal(r.semesterVerified,true);
  assert.equal(r.models.length,2);
  assert.ok(r.models.every(m=>m.gradeId==='p5' && m.subject==='science' && m.semester===sem));
}
for (const suffix of ['الفصلين','الترمين','للفصلين','ف١ وف٢']) {
  const q='نهائي كيمياء ثاني ثانوي '+suffix;
  assert.equal(parseTeacherIntent(q).conflict?.field,'semester',q);
  const result=hub(q);
  none(result,q);
  assert.equal(result.didYouMean,null,q);
  none(search(q),q);
}
for (const q of ['نهائي الإدارة ثاني ثانوي ف١','نهائي مادة الإدارة ثاني ثانوي ف١']) {
  const r=search(q);
  none(r,q);
  assert.equal(r.practiceOnly,true,q);
  none(hub(q),q);
}
// A broad business search must not silently return an empty list. Restrict
// that course and keep the valid first-semester chemistry pack searchable.
for(const grade of ['الثاني ثانوي','الثالث ثانوي']){
  const q='نهائي إدارة الأعمال والقانون '+grade;
  for(const find of [search,hub]){
    const r=find(q);
    none(r,q);
    assert.equal(r.practiceOnly,true,q);
    assert.match(r.noticeAr,/تدريب/);
    assert.equal(r.curriculumReview.certified,false);
    const chemistry=find('نهائي الكيمياء '+grade);
    assert.ok(chemistry.models.length>0);
    assert.ok(!chemistry.practiceOnly);
    assert.ok(chemistry.models.every(m=>m.subject==='chemistry' && m.semester!==2));
  }
}
assert.notEqual(parseTeacherIntent('إدارة المدرسة ثاني ثانوي').subjectId,'business');
const broad=search('',{limit:2000});
assert.ok(!broad.models.some(m=>learnerView(m).practiceOnly),'unscoped search leaked a training model');
for (const [grade,subject,term] of [['s1','biology',2],['s1','critical',2],['s3','digital',2],['s3','reading',1]]) {
  const selected={gradeId:grade,subjectId:subject,semester:term};
  assert.equal(curriculumReviewFor({...selected,sourceType:'catalog_bank'}).practiceOnly,true);
  assert.equal(curriculumReviewFor({...selected,mode:'manual'}).practiceOnly,false);
  const options={grade,subject,examType:'final',edition:'1447'};
  assert.ok(!search('',{grade,subject,examType:'final'}).models.some(m=>learnerView(m).practiceOnly));
  const permitted=search('',options).models;
  assert.equal(permitted.length,2,grade+subject);
  assert.ok(permitted.every(m=>semesterInfo(m).semester===3-term));
  none(hub('ف'+term, options),grade+subject);
}
for (const m of broad.models) if (['s2','s3'].includes(m.gradeId)) {
  assert.notEqual(m.subject,'business',m.id);
  if (m.subject==='chemistry') assert.notEqual(semesterInfo(m).semester,2,m.id);
}
for(const q of ['نهائي الإدارة المالية ثالث ثانوي ف٢','نهائي الكيمياء ثالث ثانوي ف٢']){
  const r=search(q);
  none(r,q);
  assert.match(r.noticeAr,/تدريب/);
}
assert.equal(search('نهائي الكيمياء ثالث ثانوي ف١').models.length,2);
assert.ok(!broad.models.some(m=>m.gradeId==='s3' && m.subject==='biology'));
const item={kind:'lesson',grade:'سادس ابتدائي',subject:'العلوم',title:'دورة الماء',payload:{
  resourceType:'summary',provenance:{edition:'١٤٤٧ هـ'},summaryText:'مقارنة مع علوم سادس ورياضيات خامس طبعة ١٤٤٨'}};
const query='ملخص علوم سادس لعام ١٤٤٧ هـ';
function check(record,expected,q=query){
  assert.equal(itemMatchesQuery(record,q),expected,q+' '+record.grade+' '+record.subject);
  counts.library++;
}
for(const g of GRADES)for(const s of SUBJECTS.filter(x=>x.stages.length)){
  const valid=g.id==='p6' && s.id==='science';
  check({...item,grade:g.id,subject:s.id},valid);
  check({...item,grade:g.ar,subject:s.ar},valid);
}
for(const edition of ['','١٤٤٨','١٤٤٧ أو ١٤٤٨','۱۴۴۷/۱۴۴۸','114478']){
  check({...item,payload:{...item.payload,provenance:{edition}}},false);
}
for(const grade of ['','غير معروف','خامس وسادس'])check({...item,grade},false);
for(const q of ['ملخص علوم سادس ١٤٤٨','ملخص علوم سادس 1447/1448','ملخص علوم خامس وسادس','ملخص علوم ورياضيات سادس'])check(item,false,q);
check({...item,payload:{...item.payload,provenance:{edition:'١٤٤٧هـ / ٢٠٢٥م'}}},true);

// The direct teacher-library box has no mandatory resource-type keyword.
// Body matches must not override source edition, grade or subject metadata.
const arabic=n=>String(n).replace(/\d/g,c=>'٠١٢٣٤٥٦٧٨٩'[c]);
const written=['الأول','الثاني','الثالث','الرابع','الخامس','السادس','السابع','الثامن','التاسع','العاشر','الحادي عشر','الثاني عشر'];
const mixed={...item,subject:'science',grade:'p5',payload:{...item.payload,
  summaryText:'العلوم خامس الصف الخامس والسادس ورياضيات خامس ٥ و٦ ١٤٤٨هجري ١٤٤٧',
  provenance:{edition:'١٤٤٨'}}};
for(const q of ['علوم ٥ ١٤٤٨','العلوم للصف الخامس ١٤٤٨هـ','ملخص للعلوم الصف ٥ ١٤٤٨هجري',
  'علوم ٥ طبعة١٤٤٨','ملخص علوم الصف الخامس ۱۴۴۸ هجرية']){
  check(mixed,true,q);
  check({...mixed,subject:'math'},false,q);
  check({...mixed,grade:'p6'},false,q);
  for(const edition of ['','١٤٤٧','١٤٤٧/١٤٤٨'])check({...mixed,payload:{...mixed.payload,provenance:{edition}}},false,q);
}
for(const q of ['علوم ٥ و٦ ١٤٤٨','علوم ٥ والسادس','العلوم الصف الخامس ٦','علوم الصف ٥/٦','علوم الخامس متوسط',
  'علوم للصف الثاني ٥','علوم ٥ ورياضيات','علوم ٥ طبعة ١٤٤٧ أو ١٤٤٨']){
  assert.ok(parseTeacherIntent(q).conflict,q);
  none(hub(q),q);
  check(mixed,false,q);
}
for(const q of ['علوم ٥ ١٤٤٨هجري','علوم للصف الخامس ۱۴۴۸ هجرية','علوم ٥ طبعة١٤٤٨هـ']){
  const r=hub(q);
  none(r,q);
  assert.equal(r.editionMismatch,true);
}
counts.gradePhrases=0;
counts.mixedGrades=0;
for(const [i,g] of GRADES.entries()){
  const record={...mixed,kind:'collection',grade:g.id,subject:'math',title:'مراجعة',
    payload:{provenance:{edition:'١٤٤٨'},children:[]}};
  const stage={primary:'ابتدائي',middle:'متوسط',secondary:'ثانوي'}[g.stage];
  for(const phrase of [arabic(i+1),'للصف '+written[i],'الصف '+arabic(g.n)+' '+stage,g.ar]){
    const q='تجميعات رياضيات '+phrase+' طبعة ١٤٤٨';
    assert.equal(parseTeacherIntent(q).grade,g.id,q);
    assert.equal(parseTeacherIntent(q).conflict,null,q);
    check(record,true,q);
    check({...record,subject:'science',title:q},false,q);
    check({...record,grade:GRADES[(i+1)%12].id,title:q},false,q);
    check({...record,payload:{provenance:{edition:'١٤٤٧'}},title:q},false,q);
    counts.gradePhrases++;
  }
  for(const [j,h] of GRADES.entries())if(g.id!==h.id){
    for(const q of ['الصف '+written[i]+' و'+arabic(j+1),'الصف '+arabic(i+1)+' و'+arabic(j+1)]){
      assert.equal(parseTeacherIntent('رياضيات '+q+' ١٤٤٨').conflict?.field,'grade',q);
      counts.mixedGrades++;
    }
  }
}
for (const q of ['أحياء ٢ ثاني ثانوي','فيزياء ٣-١ ثالث ثانوي','علوم الخامس ف٢ ٤ أسئلة ٣ نماذج ٨ درجات']){
  assert.equal(parseTeacherIntent(q).conflict,null,q);
}
const tooLong='علوم خامس '+'في '.repeat(75)+' طبعة ١٤٤٨';
none(hub(tooLong),tooLong);
assert.match(hub(tooLong).noticeAr,/٢٠٠/);
console.log(JSON.stringify(counts));
