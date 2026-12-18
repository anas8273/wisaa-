import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {Miniflare} from 'miniflare';
import {review81Statements} from './generate-review81-schema.mjs';
import {timedPracticeHarness} from './timed-practice-harness.mjs';
import {patchSectionedStudentPractice} from '../cloudflare/published81/sectioned-student-practice.mjs';

const root=path.resolve(import.meta.dirname,'..');
const output=path.resolve(process.argv.slice(2).find(arg=>!arg.startsWith('--'))||'.sites-runtime/sectioned-student-practice.json');
const candidate=process.argv.includes('--candidate');
const worker=await fs.readFile(path.join(root,'dist/server/index.js'));
const assets=path.join(root,'dist/client');
const mime={'.js':'application/javascript','.json':'application/json','.html':'text/html'};
const origin='https://sectioned-practice.test';
const mf=new Miniflare({
 modules:true,script:worker.toString(),compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},
 d1Databases:{DB:'sectioned-practice-isolated'},bindings:{NAFS_REVIEW81_PRIVATE:'1',REVIEW81_OWNER_EMAIL:'owner@example.test'},
 serviceBindings:{ASSETS:async request=>{
  let name=decodeURIComponent(new URL(request.url).pathname);
  if(name.endsWith('/'))name+='index.html';
  if(!path.extname(name))name+='.html';
  const file=path.resolve(assets,'.'+name);
  if(!file.startsWith(assets+path.sep))return new Response('',{status:404});
  try{return new Response(await fs.readFile(file),{headers:{'Content-Type':mime[path.extname(file)]||'application/octet-stream'}});}
  catch{return new Response('',{status:404});}
 }},
});
const report={
 passed:false,mode:candidate?'source-transform-on-routed-baseline':'built-routes',
 workerSha256:createHash('sha256').update(worker).digest('hex'),checks:[],
 officialReference:{
  url:'https://media.etec.gov.sa/media/pkdlx5uz/%D8%AF%D9%84%D9%8A%D9%84-%D8%A7%D9%84%D8%B7%D8%A7%D9%84%D8%A8-%D8%A7%D9%84%D8%A5%D8%B1%D8%B4%D8%A7%D8%AF%D9%8A-%D9%84%D8%A7%D8%AE%D8%AA%D8%A8%D8%A7%D8%B1%D8%A7%D8%AA-%D9%86%D8%A7%D9%81%D8%B3.pdf#page=4',
  scope:'The 2026 ETEC student guide specifies 20 reading and 20 math questions with 40-minute sections in grade 3, and 20 reading, 25 math and 25 science questions with 45-minute sections in grades 6 and 9. New practice plans use those counts, times and five-minute inter-section breaks, with original practice items, manual restart after each break, and descriptive scores. They omit proctor preparation and the questionnaire.',
 },
 limits:['Controlled browser DOM and clocks with the routed learner asset and question banks. Real-browser coverage is recorded separately.'],
};
async function get(route){
 const response=await mf.dispatchFetch(origin+route,{headers:{'oai-authenticated-user-id':'sectioned-practice-fixture','oai-authenticated-user-email':'owner@example.test'}});
 assert.equal(response.status,200,route);
 return route.endsWith('.js')?response.text():response.json();
}

try{
 const db=await mf.getD1Database('DB');
 for(const sql of(await review81Statements({includeSeeds:true})).statements)await db.prepare(sql).run();
 let [learning,...banks]=await Promise.all(['/easy-learning.js','/questions.json','/easy-supplemental-v2.json','/reassessment.json','/easy-practice-v2.json'].map(get));
 if(candidate)learning=patchSectionedStudentPractice(learning);
 const initialWall=1_790_000_000_000;
 const load=options=>timedPracticeHarness(learning,banks,options);
 let h=load();
 h.c.renderLearning();
 assert.match(h.area.innerHTML,/data-mode="sectioned"/,'The learner chooser has no multi-section practice');
 await h.control('button[data-mode]',{mode:'sectioned'});
 assert.match(h.area.innerHTML,/القراءة · 40 دقيقة · 20 سؤالًا/);
 assert.match(h.area.innerHTML,/الرياضيات · 40 دقيقة · 20 سؤالًا/);
 assert.doesNotMatch(h.area.innerHTML,/العلوم ·/);
 await h.action('start-sections');
 const active=h.c.learn.active,sectioned=h.c.learn.sectioned;
 assert.equal(active.subject,'reading');
 assert.equal(active.timing.minutes,40);
 assert.equal(active.ids.length,20);
 assert.equal(sectioned.format,'nafes-2026');
 assert.equal(active.timing.id,sectioned.id+'0');
 assert.match(h.area.innerHTML,/القسم 1 من 2/);
 assert.match(h.area.innerHTML,/data-timed-remaining/);
 const first=active.ids[0];
 h.choose(h.c.questionById(first).correct);
 await h.action('next');
 const draft=structuredClone(h.c.learn);
 const deadline=h.c.timedDeadline(active);
 h=load({state:draft,wall:initialWall+60_000});
 await h.action('resume-sections');
 assert.equal(h.c.learn.active.index,1);
 assert.equal(h.c.learn.active.responses[first].choice,h.c.questionById(first).correct);
 assert.equal(h.c.timedDeadline(h.c.learn.active),deadline);
 assert.match(h.area.innerHTML,/39:00/);
 report.checks.push('Grade 3 starts the first subject from the ordinary learner chooser and restores the same draft, question and deadline after a fresh page context.');

 h=load({state:structuredClone(h.c.learn),wall:deadline+1000});
 h.c.renderLearning();
 await h.action('resume-sections');
 assert.match(h.area.innerHTML,/استراحة بين الأقسام/);
 assert.match(h.area.innerHTML,/role="status">انتهى وقت القسم\. حُفظت الإجابات\. الأقسام المغلقة: 1 من 2/);
 assert.doesNotMatch(h.area.innerHTML,/الإجابة الصحيحة|الصحيحة إجمالًا/);
 assert.equal(h.c.learn.active.timing.reason,'expired');
 assert.equal(h.c.learn.active.timing.endedAt,deadline);
 assert.equal(h.c.learn.sectioned.receipts.length,1);
 assert.equal(h.c.learn.sectioned.receipts[0].score,1);
 assert.equal(h.c.learn.sectioned.receipts[0].omitted,active.ids.length-1);
 const breakState=structuredClone(h.c.learn);
 assert.match(h.area.innerHTML,/data-sectioned-break>4:59/);
 assert.match(h.area.innerHTML,/data-do="advance-sections" disabled/);
 await h.action('advance-sections');
 assert.equal(h.c.learn.active.subject,'reading');
 h=load({state:breakState,wall:deadline+299_000});
 await h.action('resume-sections');
 assert.match(h.area.innerHTML,/data-sectioned-break>0:01/);
 await h.action('advance-sections');
 assert.equal(h.c.learn.active.subject,'reading');
 h.advance(1000);h.tickTimers();
 assert.equal(h.find('[data-sectioned-break]').textContent,'0:00');
 assert.equal(h.find('[data-do=advance-sections]').disabled,false);
 assert.match(h.find('[data-sectioned-break-ready]').textContent,/انتهت الاستراحة/);
 assert.equal(h.c.learn.active.subject,'reading','A finished break only unlocks the manual start');
 const nextWall=deadline+86400_000;
 h=load({state:breakState,wall:nextWall});
 h.c.renderLearning();
 await h.action('resume-sections');
 assert.match(h.area.innerHTML,/استراحة بين الأقسام/);
 assert.equal(h.c.learn.sectioned.receipts.length,1);
 assert.equal(h.c.learn.active.subject,'reading');
 await h.action('advance-sections');
 const next=h.c.learn.active;
 await h.action('advance-sections');
 assert.equal(h.c.learn.active.timing.id,next.timing.id);
 assert.equal(next.subject,'math');
 assert.equal(next.ids.length,20);
 assert.equal(next.started,nextWall);
 assert.equal(h.c.timedDeadline(next),nextWall+40*60_000);
 assert.match(h.area.innerHTML,/القسم 2 من 2/);
 report.checks.push('Expiry seals one outcome and starts an accessible five-minute checkpoint. A reload preserves the deadline, early starts are blocked, reaching zero only enables the manual start, and a repeated advance cannot create another timer.');

 const remote=structuredClone(h.c.learn);
 const stale=structuredClone(draft);
 const merged=h.c.mergeLearning(remote,{base:draft,local:stale,keepRound:true});
 assert.equal(merged.active.timing.id,next.timing.id);
 assert.equal(merged.sectioned.receipts.length,1);
 const competing=structuredClone(remote);
 competing.active.started+=1000;
 competing.active.timing.checkedAt+=1000;
 const firstDurable=h.c.mergeLearning(remote,{base:breakState,local:competing,keepRound:true});
 assert.equal(firstDurable.active.started,nextWall);
 assert.equal(firstDurable.sectioned.receipts.length,1);
 const earlyAdvance=structuredClone(remote);
 earlyAdvance.active.started=deadline+299_999;
 earlyAdvance.active.timing.checkedAt=earlyAdvance.active.started;
 const rejectedEarly=h.c.mergeLearning(breakState,{base:breakState,local:earlyAdvance,keepRound:true});
 assert.deepEqual(rejectedEarly.active,breakState.active);
 let releaseSave,queuedCommit;
 const commit=(operation,context)=>!operation.local.active?.finished?Promise.resolve(true):new Promise(resolve=>{
  queuedCommit=operation;releaseSave=durable=>{context.learn=durable;resolve(true);};
 });
 const losingTab=load({state:competing,wall:nextWall+1000,commit});
 await losingTab.action('resume-sections');
 const losingQuestion=losingTab.c.learn.active.ids[0];
 losingTab.choose(losingTab.c.questionById(losingQuestion).correct);
 await losingTab.action('finish');
 await losingTab.action('confirm-timed-practice');
 assert.equal(losingTab.c.learn.sectioned.receipts.length,2);
 assert.match(losingTab.area.innerHTML,/data-sectioned-pending role="status"/);
 assert.doesNotMatch(losingTab.area.innerHTML,/نتيجة محاكاة الأقسام|الصحيحة إجمالًا|data-do="advance-sections"/);
 const lateFinish=h.c.mergeLearning(remote,{...queuedCommit,keepRound:true});
 assert.equal(lateFinish.active.finished,false,'The canonical tab still has its original open section');
 assert.equal(lateFinish.active.started,nextWall);
 assert.equal(lateFinish.sectioned.receipts.length,1,'A losing draft must not seal the canonical section');
 assert.equal(lateFinish.sessions.length,1);
 assert.equal(lateFinish.answers[losingQuestion],undefined);
 releaseSave(lateFinish);
 await Promise.resolve();
 assert.match(losingTab.area.innerHTML,/القسم 2 من 2/,'The losing tab must render the canonical open stage when its save settles');
 assert.doesNotMatch(losingTab.area.innerHTML,/نتيجة محاكاة الأقسام|الصحيحة إجمالًا/);
 const firstTab=structuredClone(draft);
 firstTab.active.started--;
 firstTab.active.timing.checkedAt--;
 const lateAdvance=h.c.mergeLearning(firstTab,{base:breakState,local:remote,keepRound:true});
 assert.equal(lateAdvance.active.subject,'reading','A queued advance cannot skip a canonical open section');
 assert.equal(lateAdvance.sectioned.receipts.length,0);
 const panel=h.find('[data-timed-submit-panel]');
 panel.hidden=false;
 panel.dataset.sectionAttempt=active.timing.id+':'+active.started;
 await h.action('confirm-timed-practice');
 assert.equal(h.c.learn.active.finished,false);
 report.checks.push('Closing a visible section waits for the save before showing a result. The merge rejects a losing tab’s queued confirmation and advance, including stale answer rows, and its UI returns to the first durable open draft.');

 h.choose(h.c.questionById(next.ids[0]).correct);
 await h.action('finish');
 assert.equal(h.find('[data-timed-submit-panel]').hidden,false);
 await h.action('confirm-timed-practice');
 await h.action('confirm-timed-practice');
 assert.equal(h.c.learn.sectioned.receipts.length,2);
 assert.equal(h.c.learn.sessions.length,2);
 assert.match(h.area.innerHTML,/نتيجة محاكاة الأقسام/);
 assert.match(h.area.innerHTML,/الصحيحة إجمالًا: 2 من 40/);
 assert.match(h.area.innerHTML,/المتروكة 19/);
 h=load({state:structuredClone(h.c.learn),wall:nextWall+60_000});
 await h.action('resume-sections');
 assert.match(h.area.innerHTML,/الصحيحة إجمالًا: 2 من 40/);
 assert.equal(h.c.learn.sessions.length,2);
 await h.action('review-last-section');
 assert.match(h.area.innerHTML,/الإجابة الصحيحة/);
 report.checks.push('Final confirmation renders exact per-section totals, correct responses and omissions once. The result remains after reload and the last section can be reviewed.');

 h=load({state:breakState,wall:nextWall});
 await h.action('resume-sections');
 await h.action('close-sections');
 assert.match(h.area.innerHTML,/هل تريد إغلاق المحاكاة/);
 await h.control('button[data-do]',{do:'confirm-close-sections',sectionedId:breakState.sectioned.id});
 assert.equal(h.c.learn.sectioned,null);
 assert.equal(h.c.learn.active,null);
 assert.equal(h.c.learn.sessions.length,1);
 assert.equal(h.c.learn.sessions[0].score,1);
 const closed=h.c.mergeLearning(h.c.learn,{base:breakState,local:draft,keepRound:true});
 assert.equal(closed.active,null);
 assert.equal(closed.sectioned,null);
 report.checks.push('An explicit close keeps completed history, clears the active draft and cannot be undone by a stale tab.');

 const unavailable=load({state:draft,wall:deadline+1000,commit:operation=>Promise.resolve(!operation.local.active?.finished)});
 await unavailable.action('resume-sections');
 assert.match(unavailable.area.innerHTML,/role="status">انتهى وقت القسم\. تعذّر حفظ القسم على هذا المتصفح/);
 assert.doesNotMatch(unavailable.area.innerHTML,/حُفظت الإجابات|حُفظت إجاباته/);
 assert.equal(unavailable.c.learn.sectioned.receipts.length,1);
 await unavailable.action('cancel-mode');
 await unavailable.action('resume-sections');
 assert.match(unavailable.area.innerHTML,/تعذّر حفظ القسم على هذا المتصفح/);
 const durableRetry=structuredClone(unavailable.c.learn);
 unavailable.c.restoreSectionedViewAfterCommit(unavailable.c.learn,durableRetry);
 unavailable.c.learn=durableRetry;
 await Promise.resolve();
 assert.doesNotMatch(unavailable.area.innerHTML,/تعذّر حفظ القسم على هذا المتصفح/);
 assert.match(unavailable.area.innerHTML,/حُفظت الإجابات/);
 report.checks.push('A storage failure shows an honest persistent notice on the affected result while retaining the in-memory attempt. A committed retry clears the notice for that same attempt.');

 const legacy=structuredClone(breakState);
 delete legacy.sectioned.format;
 legacy.sectioned.receipts[0].total=30;
 legacy.sectioned.receipts[0].omitted=29;
 h=load({state:legacy,wall:deadline+1000});
 await h.action('resume-sections');
 assert.doesNotMatch(h.area.innerHTML,/data-sectioned-break/);
 await h.action('advance-sections');
 assert.equal(h.c.learn.active.ids.length,30);
 assert.equal(h.c.learn.sectioned.receipts[0].total,30);
 await h.action('finish');
 await h.action('confirm-timed-practice');
 assert.match(h.area.innerHTML,/الصحيحة إجمالًا: 1 من 60/);
 report.checks.push('A legacy 30-question plan without the new format marker keeps its saved scores, original target for later sections, and flexible break.');

 for(const grade of ['g3','g6','g9']){
  h=load();
  h.reset(grade);
  await h.control('button[data-mode]',{mode:'sectioned'});
  const subjects=grade==='g3'?[['reading',20],['math',20]]:[['reading',20],['math',25],['science',25]];
  const minutes=grade==='g3'?40:45;
  const expectedNames={reading:'القراءة',math:'الرياضيات',science:'العلوم'};
  for(const [subject,total] of subjects)assert.match(h.area.innerHTML,new RegExp(expectedNames[subject]+' · '+minutes+' دقيقة · '+total+' سؤالًا'));
  await h.action('start-sections');
  for(const [subject,total] of subjects){
   assert.equal(h.c.learn.active.subject,subject);
   assert.equal(h.c.learn.active.timing.minutes,minutes);
   assert.equal(h.c.learn.active.ids.length,total);
   const rows=h.c.learn.active.ids.map(h.c.questionById);
   assert(rows.every(q=>q.origin==='platform-original'&&!q.reassessment));
   assert.equal(new Set(rows.map(q=>q.evidenceId||q.id)).size,total);
   await h.action('finish');
   await h.action('confirm-timed-practice');
   h.advance(300_000);
   await h.action('advance-sections');
  }
  assert.equal(h.c.learn.sectioned.receipts.length,subjects.length);
  assert.equal(h.c.learn.sessions.length,subjects.length);
  assert.match(h.area.innerHTML,new RegExp(grade==='g3'?'الصحيحة إجمالًا: 0 من 40':'الصحيحة إجمالًا: 0 من 70'));
 }
 report.checks.push('All three grades serve the specified number of distinct platform-original questions on each of the eight paths and finish with exactly 40 or 70 practice items.');
 h=load();
 h.reset('g6');
 const originalScience=h.c.bank.questions.find(q=>q.grade==='g6'&&q.subject==='science'&&q.origin==='platform-original'&&!q.reassessment);
 h.c.bank.questions=h.c.bank.questions.filter(q=>q.subject!=='science'||q.grade!=='g6'||q.id===originalScience.id);
 await h.control('button[data-mode]',{mode:'sectioned'});
 assert.match(h.area.innerHTML,/أسئلة أحد الأقسام أقل من العدد المطلوب/);
 assert.doesNotMatch(h.area.innerHTML,/data-do="start-sections"/);
 await h.action('start-sections');
 assert.equal(h.c.learn.active,null);
 assert.equal(h.c.learn.sectioned,undefined);
 h.reset();
 await h.control('button[data-mode]',{mode:'timed'});
 assert.match(h.area.innerHTML,/جولة تدريبية لمادة واحدة/);
 await h.action('start-timed-practice');
 assert.equal(h.c.learn.active.timing.minutes,30);
 assert.equal(h.c.learn.sectioned,undefined);
 h.reset();
 await h.control('button[data-mode]',{mode:'test'});
 await h.action('next');
 await h.action('finish');
 assert.equal(h.c.learn.active.index,0);
 assert.equal(h.c.learn.active.finished,false);
 assert.equal(h.c.learn.sectioned,undefined);
 report.checks.push('An undersupplied path blocks the new exact plan without a partial start. The single-subject timer and ordinary untimed assessment keep their original behavior.');
 report.passed=true;
}catch(error){report.error=String(error.stack||error);}
finally{
 await fs.mkdir(path.dirname(output),{recursive:true});
 await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({passed:report.passed,checks:report.checks.length,error:report.error}));
 await mf.dispose();
 if(!report.passed)process.exitCode=1;
}
