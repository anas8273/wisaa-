import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {Miniflare} from 'miniflare';
import {review81Statements} from './generate-review81-schema.mjs';
import {patchTimedStudentPractice} from '../cloudflare/published81/timed-student-practice.mjs';
import {timedPracticeHarness as harness} from './timed-practice-harness.mjs';
import {checkUntimedAssessmentReceipts} from './untimed-assessment-checks.mjs';

const root=path.resolve(import.meta.dirname,'..');
const output=path.resolve(process.argv.slice(2).find(arg=>!arg.startsWith('--'))||'.sites-runtime/timed-student-practice.json');
const baseline=process.argv.includes('--baseline'),candidate=process.argv.includes('--candidate');
const worker=await fs.readFile(path.join(root,'dist/server/index.js'));
const origin='https://timed-practice.test',assets=path.join(root,'dist/client');
const mime={'.js':'application/javascript','.json':'application/json','.html':'text/html'};
const mf=new Miniflare({
 cf:false,telemetry:{enabled:false},modules:true,script:worker.toString(),compatibilityDate:'2026-05-22',
 d1Databases:{DB:'timed-practice-isolated'},bindings:{NAFS_REVIEW81_PRIVATE:'1',REVIEW81_OWNER_EMAIL:'owner@example.test'},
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
 passed:false,mode:baseline?'baseline':candidate?'source-transform-on-routed-baseline':'built-routes',
 workerSha256:createHash('sha256').update(worker).digest('hex'),checks:[],
 officialReference:{
  verifiedDate:'2026-11-11',
  url:'https://media.etec.gov.sa/media/t01bnlik/%D8%AF%D9%84%D9%8A%D9%84-%D8%A7%D9%84%D8%AA%D8%B7%D8%A8%D9%8A%D9%82-%D9%86%D8%A7%D9%81%D8%B3-2026.pdf',
  scope:'ETEC 2026, printed page 8: two 40-minute sections for grade 3, three 45-minute sections for grades 6 and 9. Printed pages 10–11: countdown, section navigation, review and confirmation. Upgrade offers one adjustable subject practice round, no breaks, combined official sections, questionnaire, secure examination or score equivalence.',
 },
 limits:['Controlled DOM and clocks with actual routed learner code and bank; no device UI, secure exam or production data.','A browser controls local clocks and learner storage. Checkpoints persist every 15 seconds while execution continues and on navigation when possible. Large backward wall-clock shifts at reload close the round; an unavailable clock cannot establish real elapsed time while a document is absent.'],
};
async function get(route){
 const response=await mf.dispatchFetch(origin+route,{headers:{'oai-authenticated-user-id':'timed-practice-fixture','oai-authenticated-user-email':'owner@example.test'}});
 assert.equal(response.status,200,route);
 return route.endsWith('.js')?response.text():response.json();
}

try{
 const db=await mf.getD1Database('DB');
 for(const sql of(await review81Statements({includeSeeds:true})).statements)await db.prepare(sql).run();
 let [learning,...banks]=await Promise.all(['/easy-learning.js','/questions.json','/easy-supplemental-v2.json','/reassessment.json','/easy-practice-v2.json'].map(get));
 if(candidate)learning=patchTimedStudentPractice(learning);
 const h=harness(learning,banks);
 if(!baseline&&!candidate)report.checks.push(checkUntimedAssessmentReceipts(h.c));
 h.c.renderLearning();
 assert.match(h.area.innerHTML,/data-mode="timed"/,'The learner practice chooser has no timed simulation');
 const paths=[['g3','math'],['g3','reading'],['g6','math'],['g6','reading'],['g6','science'],['g9','math'],['g9','reading'],['g9','science']];
 for(const [grade,subject] of paths){
  h.reset(grade,subject);
  await h.control('button[data-mode]',{mode:'timed'});
  assert.equal(h.c.learn.active,null,'Opening instructions must not start the clock');
  assert.match(h.area.innerHTML,new RegExp('value="'+(grade==='g3'?40:45)+'" selected'));
  assert.match(h.area.innerHTML,/مدة التدريب/);
  await h.action('start-timed-practice');
  assert.equal(h.c.learn.active.timing.minutes,30);
  assert.equal(h.c.learn.active.mode,'test');
  assert(h.c.learn.active.ids.length>0&&h.c.learn.active.ids.length<=30);
  assert(h.c.learn.active.ids.every(id=>{const q=h.c.questionById(id);return q.grade===grade&&q.subject===subject;}));
 }
 report.checks.push('All eight paths expose explicit adjustable training timing and only start when selected. Defaults are 40 minutes for grade 3 and 45 for grade 6/9.');
 h.reset();
 await h.control('button[data-mode]',{mode:'timed'});
 await h.action('start-timed-practice');
 const [first,second,third]=h.c.learn.active.ids,deadline=h.c.timedDeadline(h.c.learn.active);
 assert.match(h.area.innerHTML,/role="timer"/);
 assert.doesNotMatch(h.area.innerHTML,/الصحيحة|تحقق من الإجابة/);
 await h.action('next');
 assert.equal(h.c.learn.active.index,1);
 // A storage commit may replace the in-memory object while the form is open.
 h.c.learn.active=structuredClone(h.c.learn.active);
 h.choose(h.c.questionById(second).correct);
 assert.equal(h.find('[data-timed-answered]').textContent,'1');
 await h.control('button[data-jump]',{jump:'2'});
 assert.equal(h.c.learn.active.index,2);
 h.advance(24000);
 h.windowEvents.pagehide();
 const saved=h.saved.at(-1);
 assert.equal(saved.active.timing.checkedAt,saved.active.started+24000);
 const resumed=harness(learning,banks,{state:saved,wall:saved.active.started+40000});
 resumed.c.resumeRound();
 assert.equal(resumed.c.timedDeadline(resumed.c.learn.active),deadline);
 assert.equal(resumed.c.learn.active.responses[second].choice,resumed.c.questionById(second).correct);
 assert.match(resumed.area.innerHTML,/29:20/);
 assert.equal(resumed.c.learn.active.index,2);
 resumed.advance(deadline-saved.active.started-40000-500);
 resumed.documentEvents.visibilitychange();
 assert.match(resumed.find('[data-timed-warning]').textContent,/دقيقة/);
 resumed.advance(500);
 resumed.choose(resumed.c.questionById(third).correct);
 const expired=resumed.c.learn.active,receipt=resumed.c.learn.sessions[0];
 assert(expired.finished);
 assert.equal(expired.timing.reason,'expired');
 assert.equal(expired.timing.endedAt,deadline);
 assert.equal(expired.responses[third],undefined);
 assert.equal(receipt.score,1);
 assert.equal(receipt.total,expired.ids.length);
 assert.equal(resumed.c.learn.answers[first],undefined);
 assert.equal(resumed.c.learn.answers[second].length,1);
 assert.match(resumed.area.innerHTML,/انتهى الوقت/);
 const afterExpiry=harness(learning,banks,{state:resumed.saved.at(-1),wall:deadline+10000});
 afterExpiry.c.resumeRound();
 afterExpiry.windowEvents.pageshow();
 await afterExpiry.action('finish');
 assert.deepEqual(structuredClone(afterExpiry.c.learn.sessions),structuredClone(resumed.c.learn.sessions));
 assert.equal(afterExpiry.c.learn.answers[second].length,1);
 report.checks.push('Actual handlers allow skipping and jumping, persist the same deadline across reload, announce the final minute, reject a late selection, count omitted questions in the denominator and preserve the original result after refresh.');
 const rollback=harness(learning,banks,{state:saved,wall:saved.active.timing.checkedAt-25000});
 rollback.c.resumeRound();
 assert.equal(rollback.c.learn.active.timing.reason,'clock');
 assert.equal(rollback.c.learn.sessions[0].score,1);
 assert.match(rollback.area.innerHTML,/تغيّر وقت الجهاز/);
 const steady=harness(learning,banks,{state:saved,wall:saved.active.timing.checkedAt+1000});
 steady.c.resumeRound();
 const observed=steady.c.timedPracticeNow(steady.c.learn.active).now;
 steady.advance(3000,{wallDelta:-90000});
 assert.equal(steady.c.timedPracticeNow(steady.c.learn.active).now,observed+3000);
 report.checks.push('A wall-clock setback cannot add time in an open document. A substantial rollback across documents closes the saved round with a reason and its existing answers.');
 const manual=harness(learning,banks,{state:saved,wall:saved.active.timing.checkedAt+1000});
 manual.c.resumeRound();
 await manual.action('confirm-timed-practice');
 assert.equal(manual.c.learn.active.finished,false);
 await manual.action('finish');
 assert.match(manual.find('[data-timed-submit-summary]').textContent,/دون إجابة/);
 await manual.action('cancel-timed-submit');
 assert.equal(manual.c.learn.active.finished,false);
 await manual.action('finish');
 await manual.action('confirm-timed-practice');
 assert.equal(manual.c.learn.active.timing.reason,'submitted');
 assert.equal(manual.c.learn.sessions.length,1);
 const winner=structuredClone(manual.c.learn);
 const duplicate=structuredClone(resumed.c.learn);
 const merged=manual.c.mergeLearning(winner,{base:saved,local:duplicate});
 assert.equal(merged.active.timing.reason,'submitted');
 assert.equal(merged.sessions.length,1);
 assert.equal(merged.sessions[0].timing.reason,'submitted');
 assert.equal(merged.answers[second].length,1);
 const repeated=manual.c.mergeLearning(winner,{base:winner,local:winner});
 assert.equal(repeated.sessions.length,1);
 assert.equal(repeated.answers[second].length,1);
 const checkpoint=structuredClone(saved),concurrent=structuredClone(saved);
 checkpoint.active.timing.checkedAt+=15000;
 concurrent.active.responses[third]={choice:2,locked:true,recorded:false};
 const mergedCheckpoint=manual.c.mergeLearning(concurrent,{base:saved,local:checkpoint});
 assert.equal(mergedCheckpoint.active.responses[third].choice,2);
 assert.equal(mergedCheckpoint.active.timing.checkedAt,checkpoint.active.timing.checkedAt);
 report.checks.push('Early submission requires the visible confirmation; a repeated save or a stale tab preserves the already durable result and its single history entry.');
 h.reset();
 await h.control('button[data-mode]',{mode:'test'});
 assert.equal(h.c.learn.active.timing,undefined);
 await h.action('next');
 assert.equal(h.c.learn.active.index,0);
 await h.action('finish');
 assert.equal(h.c.learn.active.finished,false);
 assert.equal(h.c.learn.sessions.length,0);
 report.checks.push('The ordinary assessment still requires complete responses and keeps untimed/focused result behavior.');
 report.passed=true;
}catch(error){report.error=String(error.stack||error);}
finally{
 await fs.mkdir(path.dirname(output),{recursive:true});
 await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({passed:report.passed,checks:report.checks.length,error:report.error}));
 await mf.dispose();
 if(!report.passed)process.exitCode=1;
}
