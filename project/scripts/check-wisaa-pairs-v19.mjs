// A same-build, same-anchor ablation test. Excluding the V19 pool measures
// V18 selection on the identical ten original A questions. Each V19 run
// dispatches a real edit request to the bundled worker with private assets.
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {Miniflare} from 'miniflare';
import {OFFLOADED_BANK_INDEX as index} from '../cloudflare/published81/wisaa/catalog-pack-index.mjs';
import {collectCatalogBankResultAsync} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {validateQuestionRecord} from '../cloudflare/published81/wisaa/content-engine.mjs';
import {validateQuestionItem} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {applyNaturalLanguageEdit as edit,compareExamVariants as review} from '../cloudflare/published81/wisaa/authored-equivalence.mjs';
import {isPracticeScope} from '../cloudflare/published81/wisaa/curriculum-scope-v19.mjs';
import {PAIR_ROWS} from '../cloudflare/published81/wisaa/catalog-pairs-index.mjs';
import {pairedCandidates} from '../cloudflare/published81/wisaa/catalog-pairs-v19.mjs';

const origin='https://wisaa.test', root=resolve(import.meta.dirname,'../dist/public-draft');
const assets=async request=>{
  const path=new URL(request.url).pathname;
  if (!/^\/__wisaa_private\/bank\/v8-1447h\/[\w-]+\.json$/.test(path)) return new Response('',{status:404});
  return new Response(await readFile(join(root,'assets',path)),{headers:{'content-type':'application/json'}});
};
const env={ASSETS:{fetch:assets}}, command='أنشئ نموذج ب مختلف';
const mf=new Miniflare({modules:true, scriptPath:join(root,'worker.js'), compatibilityDate:'2026-05-22', compatibilityFlags:['nodejs_compat'],
  cf:false, telemetry:{enabled:false}, d1Databases:{DB:'pairs-v19'}, d1Persist:false, bindings:{CLASSROOM_ORIGIN:origin,CLASSROOM_ENABLED:'1',GOOGLE_CLIENT_ID:'fixture-only',GOOGLE_CLIENT_SECRET:'fixture-only',CLASSROOM_ADMIN_EMAIL:'admin@example.test'},
  outboundService:async()=>new Response('blocked',{status:503}), serviceBindings:{ASSETS:assets}});
const token=randomBytes(32).toString('hex'),csrf=randomBytes(32).toString('hex');
const headers={origin,'content-type':'application/json'};
const teacherHeaders={...headers,cookie:'__Host-nafs_teacher='+token,'x-csrf-token':csrf};
async function start(input) {
  const response=await mf.dispatchFetch(origin+'/api/wisaa/content/paired-forms',{method:'POST',headers:teacherHeaders,body:JSON.stringify(input)});
  const data=await response.json();
  assert.equal(response.status,data.ok?200:422,JSON.stringify(data).slice(0,300));
  if(!data.ok){assert.ok(!data.forms);return data;}
  const [a,b]=data.forms;
  assert.ok(data.comparison.equivalent&&review(a,b,input).equivalent&&!data.exportReady);
  const all=[...a.questions,...b.questions];
  for(const f of data.forms){
    assert.equal(f.questions.length,input.count);
    assert.equal(f.questions.reduce((sum,q)=>sum+q.points,0),input.totalPoints);
    assert.ok(f.questions.every(q=>q.points>0&&q.needsHumanReview&&q.correctOptionId===q.options[q.correctIndex].id));
  }
  assert.equal(new Set(all.map(q=>q.catalogItemId)).size,2*input.count);
  assert.equal(new Set(all.map(q=>q.stem)).size,2*input.count);
  return data;
}
async function post(draft) {
  const response=await mf.dispatchFetch(origin+'/api/wisaa/content/nl-edit',{method:'POST',headers:teacherHeaders,body:JSON.stringify({draft,command})});
  const result=await response.json();
  assert.equal(response.status,result.ok?200:422,JSON.stringify(result).slice(0,400));
  return result;
}
// AR5 retains the historical comparison and adds explicit negative controls for mixed sets.
const hold=new Set('s1-biology-2 s1-critical-2 s3-digital-2 s3-reading-1 s2-business-1 s2-business-2 s3-business-1 s3-business-2 s2-chemistry-2 s3-chemistry-2'.split(' ')), blocked=new Set();
const matrix=[], ids=new Set(), used=new Set(), stems=new Set();
const stats={before:0,after:0,start10:0,start5:0,practiceOnly:0,declaredPairsBySubject:{},supplementalPacks:PAIR_ROWS.length};
const project=q=>[q.id,q.stem,q.answerKey,q.points,q.options];
let negative=false;
try {
  const db=await mf.getD1Database('DB');
  const meta=JSON.parse(await readFile(resolve(import.meta.dirname,'../cloudflare/published81/schema-metadata.json'),'utf8')).result[0].results;
  for(const row of meta.filter(r=>r.type==='table'&&r.sql&&!/^(?:sqlite_|_cf_)/.test(r.name)))await db.prepare(row.sql).run();
  const now=Date.now(),teacherId=randomBytes(16).toString('hex'),mail='teacher@example.test';
  await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)').bind(teacherId,'local-'+teacherId,mail,'معلم محلي','',now).run();
  await db.prepare('INSERT INTO classroom_sessions VALUES(?,?,?,?)').bind(createHash('sha256').update(token).digest('hex'),teacherId,csrf,now+3600000).run();
  await db.prepare('INSERT INTO classroom_access VALUES(?,?,?,?)').bind(mail,now+3600000,teacherId,now).run();
  for(const [gradeId] of PAIR_ROWS) {
    const resp=await mf.dispatchFetch(origin+'/__wisaa_private/bank/v8-1447h/pair19-'+gradeId+'.json');
    assert.ok([403,404].includes(resp.status),String(resp.status));
    await resp.text();
  }
  for(const code of [...index.packRows.map(r=>r[0]),...index.embeddedFlagshipCombos])for(const semester of [1,2]) {
    const [gradeId,subjectId]=code.split('-');
    const spec={gradeId,subjectId,semester,subject:subjectId,examType:'final',edition:'1447',count:30};
    const key=code+'-'+semester;
    const {questions}=await collectCatalogBankResultAsync(env,spec);
    const left=questions.filter(q=>q.catalogItemId.includes('-a-')).map((q,i)=>({...q,points:i%3+1}));
    const right=questions.filter(q=>q.catalogItemId.includes('-b-'));
    assert.equal(left.length,10,key);assert.equal(right.length,10,key);
    const pool=await pairedCandidates(env,spec,questions);
    for(const q of pool) {
      assert.equal(validateQuestionRecord(q).valid,true,q.id);
      assert.equal(validateQuestionItem(q,spec,{strict:false}).valid,true,q.id);
      assert.ok(!stems.has(q.stem)&&!ids.has(q.id),q.id);
      assert.ok(!questions.some(v=>v.stem===q.stem),q.id);
      stems.add(q.stem);ids.add(q.id);
      assert.equal(q.options[q.correctIndex].text,q.answerKey,q.id);
      assert.equal(q.options[q.correctIndex].id,q.correctOptionId,q.id);
      assert.ok(q.explanation&&q.needsHumanSmeSignoff&&!q.isOfficialExam&&!q.humanExpertVerified,q.id);
    }
    const input={gradeId,subjectId,semester,edition:'1447',examType:'final',count:10,totalPoints:23.5};
    if(pool.length&&!negative) {
      for(const availabilityOnly of [true,false]){
        const response=await mf.dispatchFetch(origin+'/api/wisaa/content/paired-forms',{method:'POST',headers,body:JSON.stringify({...input,availabilityOnly})});
        const text=await response.text();
        assert.equal(response.status,availabilityOnly?200:401,text.slice(0,220));
        assert.ok(!/forms|answerKey|options|stem|correctOptionId|explanation/.test(text),text.slice(0,180));
        if(availabilityOnly)assert.equal(JSON.parse(text).available,10);
      }
      for(const patch of [{semester:3},{edition:'1448'},{examType:'midterm'},{count:0},{count:11},{totalPoints:4.5},{totalPoints:12.2},{sourceText:'مرجع'},{questions:left},{difficultyMix:{hard:100}},{candidatePool:right}])
        assert.equal((await start({...input,...patch})).ok,false);
      for(const patch of [{semester:3},{examType:'quiz'},{edition:'1448'},{sourceText:'نص'},{sourceReference:'خاص'},{period:'p2'},{topic:'مفردات'},{lessonId:'lesson'}])
        assert.deepEqual(await pairedCandidates(env,{...spec,...patch},questions),[]);
      assert.deepEqual(await pairedCandidates(null,spec,questions),[]);
      for(const field of ['subject','semester','skillId','unitId','lessonId','bloom','difficulty','learningOutcomeId'])
        assert.deepEqual(await pairedCandidates(env,spec,questions.map(q=>({...q,[field]:'bad'}))),[],field);
      const corrupt={ASSETS:{fetch:async req=>{const bytes=new Uint8Array(await (await assets(req)).arrayBuffer());bytes[1]^=1;return new Response(bytes)}}};
      await assert.rejects(()=>pairedCandidates(corrupt,spec,questions),e=>e.code==='catalog_pack_integrity_failed');
      const protectedDraft={...spec,questions:left,sourceText:'مرجع'};
      const blocked=await post(protectedDraft);
      assert.equal(blocked.error,'source_bound_variant');assert.deepEqual(blocked.draft,protectedDraft);
      negative=true;
    }
    const before=Boolean((await edit({...spec,questions:left},command,{candidatePool:right})).comparison?.equivalent);
    const draft={...spec,sections:[{id:'sec_1',items:left}]};
    const result=await post(draft);
    const after=Boolean(result.comparison?.equivalent);
    if(before){stats.before++;assert.ok(after,key+' regression')}
    if(isPracticeScope(spec)){stats.practiceOnly++;assert.ok(!after&&!pool.length,key)}
    if(after) {
      const [a,b]=result.draft.forms;
      const check=review(a,b,spec);
      assert.ok(check.equivalent&&!check.overlapCount&&!check.curriculumReview,key);
      assert.ok(!check.statisticalEquivalenceClaim&&!check.humanEquivalenceVerified,key);
      assert.deepEqual(a.questions.map(project),left.map(project),key);
      assert.equal(b.kind,'independent_variant');
      assert.equal(b.questions.length,10,key);
      assert.equal(new Set([...a.questions,...b.questions].map(q=>q.id)).size,20,key);
      for(const [i,q]of b.questions.entries()) {
        assert.equal(q.points,left[i].points,key);
        if(q.sourceVersion!=='pairs-v19') continue;
        assert.ok(ids.has(q.id)&&!used.has(q.id),q.id);
        used.add(q.id);
      }
      stats.after++;
      stats.declaredPairsBySubject[subjectId]=(stats.declaredPairsBySubject[subjectId]||0)+1;
    } else if(!result.ok) assert.deepEqual(result.draft,draft,key);
    const full=await start(input);
    assert.equal(full.ok,after,key);
    if(full.ok)stats.start10++;
    const short=await start({...input,count:5});
    assert.equal(short.ok,full.available>=5,key);
    if(short.ok)stats.start5++;
    // Every supplemental item must appear once in a validated disjoint
    // variant, including courses with enough pairs for a short test only.
    if(hold.has(key)){
      assert.ok(!full.ok&&!short.ok&&!after,key);
      assert.equal(result.ok,false,key);
      assert.deepEqual(result.draft,draft,key);
      assert.equal(result.error,'variant_requires_review',key);
      assert.equal(full.available,0,key);
      assert.equal(short.available,0,key);
      assert.ok(left.every(isPracticeScope),key);
      for(const q of pool) {assert.ok(ids.has(q.id)&&!used.has(q.id)&&!blocked.has(q.id),key);blocked.add(q.id);}
    } else if(!full.ok && pool.length) {
      assert.ok(short.ok,key);
      const maximum=short.available===5?short:await start({...input,count:short.available});
      assert.ok(maximum.ok && maximum.available===full.available,key);
      assert.ok(!maximum.comparison.humanEquivalenceVerified && !maximum.comparison.statisticalEquivalenceClaim,key);
      for(const [i,q] of maximum.forms[1].questions.entries()){
        assert.equal(q.points,maximum.forms[0].questions[i].points,key);
        if(q.sourceVersion!=='pairs-v19')continue;
        assert.ok(pool.some(item=>item.id===q.id)&&!used.has(q.id),q.id);
        used.add(q.id);
      }
    }
    matrix.push({scope:key,maximumIndependentPairs:full.available,previouslyMatched:before,matched:after,extra:pool.length,reason:after?null:result.error||result.comparison?.equivalenceScopeAr});
  }
  assert.equal(matrix.length,index.totalCoveredSemesterPools);
  assert.equal(stats.before,13);
  assert.equal(used.size,613);
  assert.equal(blocked.size,43);
  assert.equal(matrix.filter(r=>hold.has(r.scope)).length,10);
  assert.equal(stats.practiceOnly,2);
  assert.equal(stats.after,156);
  assert.equal(stats.start10,stats.after);
  assert.equal(stats.start5,156);
  assert.equal(ids.size,PAIR_ROWS.reduce((a,row)=>a+row[3],0));
  assert.deepEqual(new Set([...used,...blocked]),ids);
  assert.equal(used.size+blocked.size,656);
  assert.equal(matrix.filter(m=>m.matched||hold.has(m.scope)||m.scope.startsWith('s3-biology-')).length,168);
  console.log(JSON.stringify({passed:true,scopes:matrix.length,questionsPerForm:10,anchor:'catalogue_final_A',...stats,
    blocked:[...hold],isolatedSupplementItems:blocked.size,distinctNewItems:used.size,official:false,humanApproved:false,calibrated:false,...(process.argv.includes('--matrix')?{matrix}:{})},null,2));
}finally{await mf.dispose()}
