// Offline content regression. Internal scope/keys are checked independently of
// the generator. These checks do not certify a textbook, teacher or edition.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {basename,join} from 'node:path';
import {generateWisaaQuestions as generate} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {itemMatchesScope,normalizeGenerationSpec,validateSpecBeforeProvider} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';
import {GRADES,normAr} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {gradeResponse} from '../cloudflare/published81/wisaa/grading-engine.mjs';

const data=join(import.meta.dirname,'../cloudflare/published81/wisaa/bank-packs/v8-1447h');
const env={ASSETS:{fetch:async r=>new Response(readFileSync(join(data,basename(new URL(r.url).pathname))))}};
const fixture=JSON.parse(readFileSync(new URL('../../review/science-v34/questions.json',import.meta.url),'utf8'));
const answers=['الجذر','opt_3','كمية الضوء','صنع الغذاء','الأرنب','يقلّل فقد الحرارة','يقلّ تكوّن الثمار','تعيد المغذيات إلى التربة','نبتتان تتزاحمان على ضوء الشمس','الحشرات'];
const pictures=[
  // Established plant, intact seed, germinating seed (radicle only), emerging shoot.
  '7efb76a67a98fbd17e4f72e1ee507882529af7d0f80b39227fd72bd4cef5d2e8',
  '1bcbae9ec600820f7b754ddd1adebbb04b190a349253a5ad47b4d90a4263c0f4',
  'ba18471454f2fcee7196fecff91ee4e017fb2b17babecbe6dffff77a769432a1',
  '9a81898fad99c6cc4886eb9da5e83eedbe1a439e5857d635affcb57566c6f33e',
  // Right to left, grass -> rabbit -> fox.
  '325147614a21d64e163c016f1000d8fbe00052ac55bd00e04a4bb068cb426100',
];
const stats={fixtureItems:0,media:0,scopes:0,items:0,gradedChoices:0,lessons:0,foreignLessonChecks:0,wrongEditions:0,gradeConflicts:0,ambiguousTitles:[],lessonCoverage:{},officialApproval:false};
assert.equal(fixture.length,10);
for(const [i,q] of fixture.entries()){
  assert.equal(q.id,'q'+(i+1));
  assert.equal(q.points,1);
  assert.equal(q.answerKey,answers[i]);
  assert.equal(q.options[q.c]?.id || q.options[q.c],answers[i]);
  assert.equal(q.options.length,4);
  assert.ok(q.explanation.trim());
  for(const o of [q,...q.options])if(o.media){
    const {src,alt}=o.media;
    assert.ok(alt && !/الصحيح|الاجاب|الإجاب|الخيار رقم/.test(alt));
    assert.match(src,/^data:image\/png;base64,/);
    const bytes=Buffer.from(src.split(',')[1],'base64');
    assert.equal(createHash('sha256').update(bytes).digest('hex'),pictures[stats.media++]);
    assert.ok(bytes.readUInt32BE(16)>=500 && bytes.readUInt32BE(20)>=100);
  }
  stats.fixtureItems++;
}
assert.equal(stats.media,5);
const base={mode:'bank',subjectId:'science',gradeId:'p5',semester:1,examType:'final',types:['mcq'],edition:'1447',count:20};
const get=extra=>generate(env,{...base,...extra});
const shortName=s=>s.replace(/^الدرس [٠-٩]+-[٠-٩]+:\s*/u,'');
const lessonSets=new Map();
for(const {id:gradeId} of GRADES.filter(g=>g.stage!=='secondary'))for(const semester of [1,2]){
  const common={gradeId,semester};
  const result=await get(common);
  assert.equal(result.complete,true,gradeId);
  assert.equal(result.questions.length,20);
  assert.equal(result.exportReady,false);
  const lessons=new Map(), unique=new Set();
  for(const q of result.questions){
    assert.equal(q.gradeId,gradeId);
    assert.equal(q.semester,semester);
    assert.equal(q.subject,'science');
    assert.equal(q.edition,'1447');
    assert.equal(q.semesterStatus,'proven');
    assert.ok(q.lessonAr && q.lessonId && q.unitId);
    assert.ok(!q.humanExpertVerified && !q.isOfficialExam);
    assert.ok(!unique.has(normAr(q.stem)));unique.add(normAr(q.stem));
    assert.equal(new Set(q.options.map(o=>normAr(o.text))).size,q.options.length);
    const correct=q.options.filter(o=>o.id===q.correctOptionId);
    assert.equal(correct.length,1);
    assert.equal(q.options[q.correctIndex]?.id,q.correctOptionId);
    for(const o of q.options){
      const mark=gradeResponse({...q,points:1},o.id);
      assert.equal(mark.earnedPoints,Number(o.id===q.correctOptionId),q.catalogItemId);
      stats.gradedChoices++;
    }
    if(lessons.has(q.lessonId))assert.equal(lessons.get(q.lessonId),q.lessonAr);
    lessons.set(q.lessonId,q.lessonAr);
    stats.items++;
  }
  const names=[...new Set(lessons.values())];
  for(const name of names)if([...lessons.values()].filter(l=>l===name).length>1)stats.ambiguousTitles.push({gradeId,semester,name});
  for(const [lessonId,lessonAr] of lessons){
    const requested=normalizeGenerationSpec({...base,...common,lesson:shortName(lessonAr)});
    const subset=result.questions.filter(q=>itemMatchesScope(requested,q));
    assert.ok(subset.length>0,lessonAr);
    assert.ok(subset.every(q=>q.lessonAr===lessonAr),lessonAr);
    const byId=result.questions.filter(q=>itemMatchesScope({...requested,lessonId},q));
    assert.ok(byId.length>0 && byId.every(q=>q.lessonId===lessonId),lessonAr);
    const wrong={...requested,lessonId:'not-the-requested-lesson'};
    assert.ok(!result.questions.some(q=>itemMatchesScope(wrong,q)));
    stats.foreignLessonChecks+=result.questions.length;
    stats.lessons++;
  }
  const key=gradeId+'-'+semester;
  lessonSets.set(key,[...lessons.values()]);
  stats.lessonCoverage[key]=lessons.size;
  const next=await get({...common,edition:'١٤٤٨'});
  assert.equal(next.questions.length,0);
  assert.equal(next.complete,false);
  stats.wrongEditions++;
  stats.scopes++;
}
assert.equal(stats.scopes,18);
for(const [i,g] of GRADES.entries())for(const [j,h] of GRADES.entries())if(i!==j){
  for(const grade of [String(j+1).replace(/\d/g,c=>'٠١٢٣٤٥٦٧٨٩'[c]),h.ar]){
    const pre=validateSpecBeforeProvider(normalizeGenerationSpec({...base,gradeId:g.id,grade,subjectId:'math'}));
    assert.ok(pre.errors.some(e=>e.code==='grade_name_conflict'),g.id+' '+grade);
    stats.gradeConflicts++;
  }
}
for(const extra of [{grade:'سادس'},{grade:'خامس وسادس'},{grade:'٥ و٦'},{subject:'علوم ورياضيات'},
  {lesson:'الدرس ٩-٢: النباتات'},{lesson:'الغيوم والهطول'},{topic:'الطقس'},{topic:'جمع الكسور'},{topic:'الجاذبية'}]){
  const r=await get(extra);
  assert.equal(r.questions.length,0,JSON.stringify(extra));
  assert.equal(r.complete,false);
}
for(const lesson of ['النباتات','الدرس ١-٢: النباتات','الدرس 1-2: النباتات']){
  const r=await get({lesson});
  assert.equal(r.questions.length,2);
  assert.ok(r.questions.every(q=>shortName(q.lessonAr)==='النباتات'));
  assert.equal(r.complete,false);
  assert.equal(r.deficit,18);
}
for(const semester of [1,2]){
  const all=(await get({semester})).questions;
  const groups=[...new Set(all.map(q=>q.unitId))];
  assert.equal(groups.length,6);
  for(const unitId of groups){
    const r=await get({semester,unitId});
    const originals=all.filter(q=>q.unitId===unitId);
    assert.ok(originals.length>0 && r.questions.every(q=>q.unitId===unitId));
    assert.ok(originals.every(src=>r.questions.some(q=>q.catalogItemId===src.catalogItemId)));
  }
}
for(const {gradeId,semester,name:lesson} of stats.ambiguousTitles){
  const r=await get({gradeId,semester,lesson});
  assert.equal(r.needsClarification,true);
  assert.equal(r.complete,false);
  assert.equal(r.questions.length,0);
  const all=(await get({gradeId,semester})).questions.filter(q=>q.lessonAr===lesson);
  for(const lessonId of new Set(all.map(q=>q.lessonId))){
    const exact=await get({gradeId,semester,lesson,lessonId});
    assert.ok(exact.questions.length>0 && exact.questions.every(q=>q.lessonId===lessonId));
  }
}
const sub=await get({topic:'النباتات'});
assert.ok(sub.questions.length>=2 && sub.questions.length<20);
assert.equal(sub.complete,false);
assert.ok(sub.questions.every(q=>normAr(q.lessonAr+' '+q.outcomeAr).includes('نبات')));
const weather=await get({topic:'الطقس',semester:2});
assert.ok(weather.questions.length>0 && weather.questions.length<20);
// Report numbering gaps without treating them as approved or manufactured lessons.
const covered=new Set(lessonSets.get('p5-1').map(t=>normAr(t).split(' ').slice(1,3).join('-')));
stats.p5FirstNumberingGaps=Array.from({length:12},(_,i)=>(Math.floor(i/2)+1)+'-'+(i%2+1)).filter(s=>!covered.has(s));
console.log(JSON.stringify(stats));
