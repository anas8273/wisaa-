import {wisaaCurrentStatements} from './generate-review81-schema.mjs';
import {syntheticPublishedLibraryPayload, syntheticLibraryQuestion} from './wisaa-synthetic-library-fixture.mjs';
// Focused regression checks for the reviewed backend defects. Synthetic data only.
// Source modules are bundled in memory; no browser, daemon, live AI, or hosted DB.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {buildMultiFormAssessment, parseExternalAiResponse, validateQuestionRecord} from '../cloudflare/published81/wisaa/content-engine.mjs';
import {gradeResponse} from '../cloudflare/published81/wisaa/grading-engine.mjs';
import {QUESTION_TYPE_SAMPLES} from '../cloudflare/published81/wisaa/question-samples.mjs';
import {listLibraryItemsPage} from '../cloudflare/published81/wisaa/wisaa-library.mjs';
import {runContentGenerationOperation} from '../cloudflare/published81/wisaa/wisaa-operation-guard.mjs';
import {normalizeGenerationSpec, validateSpecBeforeProvider, validateQuestionItem} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';
import {buildQuestionPromptText, approveQuestionDraft} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {MODELS, ACTIVE_EDITION, SEMESTER_PROVEN, semesterInfo, fullItem, collectCatalogBankResult} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {parseTeacherIntent} from '../cloudflare/published81/wisaa/wisaa-search-engine.mjs';

const root = path.resolve(import.meta.dirname, '..');
const output = path.resolve(process.argv[2] || path.join(root, '../evidence/backend-repairs.json'));
const checks = [];
async function check(name, fn) {
  try { const facts = await fn(); checks.push({name, passed: true, ...(facts ? {facts} : {})}); }
  catch (error) { checks.push({name, passed: false, error: String(error.stack || error).slice(0, 3000)}); }
}
await check('Parser distinguishes supplied weights from defaults and preserves the marker on re-normalization', async () => {
  const raw=Array.from({length:8},(_,i)=>({id:'parse-points-'+i,type:'mcq',stem:'اختر العدد '+(i+2),options:[String(i+2),String(i+3)],answerKey:String(i+2)}));
  const parsed=parseExternalAiResponse(JSON.stringify(raw));
  assert.equal(parsed.items.length,8); assert.equal(parsed.issues.length,0);
  assert.ok(parsed.items.every(q=>q.points===1&&q.pointsExplicit===false));
  const again=parseExternalAiResponse(JSON.stringify(parsed.items));
  assert.ok(again.items.every(q=>q.points===1&&q.pointsExplicit===false));
  const withPoints=parseExternalAiResponse(JSON.stringify([{...raw[0],points:3},...raw.slice(1)]));
  assert.equal(withPoints.items[0].points,3); assert.equal(withPoints.items[0].pointsExplicit,true);
  assert.ok(withPoints.items.slice(1).every(q=>q.pointsExplicit===false));
  const alias=validateQuestionRecord({...raw[0],marks:3}).normalized;
  assert.equal(alias.pointsExplicit,true); assert.equal(alias.points,3,'marks is a supplied weight when points is absent');
  assert.equal(validateQuestionRecord({...raw[0],points:2,marks:3}).normalized.points,2,'points takes precedence over marks');
  const retained=validateQuestionRecord({...raw[0],points:3,pointsExplicit:false}).normalized;
  assert.equal(retained.points,3); assert.equal(retained.pointsExplicit,false);
});
await check('Monthly Arabic aliases preserve exam type, semester, period, marks and question count', async () => {
  const query='اختبار شهري رياضيات سادس ابتدائي الفصل الأول الفترة الثانية من 20 درجة، 8 أسئلة اختيار من متعدد';
  for (const phrase of [query,query.replace('شهري','شهرية')]) {
    const intent=parseTeacherIntent(phrase);
    assert.equal(intent.examType,'midterm'); assert.equal(intent.semester,1); assert.equal(intent.period,2);
    assert.equal(intent.totalPoints,20); assert.equal(intent.questionCount,8);
    assert.equal(intent.grade,'p6'); assert.equal(intent.subject,'math');
  }
  for (const examType of ['شهري','شهرية']) assert.equal(collectCatalogBankResult({gradeId:'p6',subjectId:'math',examType,semester:1,period:2}).scope.examType,'midterm');
  const final=parseTeacherIntent('اختبار نهائي رياضيات سادس ابتدائي الفصل الثاني من 31 درجة، 8 أسئلة');
  assert.equal(final.examType,'final'); assert.equal(final.semester,2); assert.equal(final.period,null);
  assert.equal(final.totalPoints,31); assert.equal(final.questionCount,8);
  const semesterOnly=parseTeacherIntent('اختبار رياضيات سادس ابتدائي الفصل الأول');
  assert.equal(semesterOnly.semester,1); assert.equal(semesterOnly.examType,null); assert.equal(semesterOnly.period,null);
});
const rawPlugin = {name: 'raw-source', setup(b) {
  b.onResolve({filter: /\?raw$/}, a => ({path: path.resolve(a.resolveDir, a.path.slice(0, -4)), namespace: 'raw'}));
  b.onLoad({filter: /.*/, namespace: 'raw'}, async a => ({contents: `export default ${JSON.stringify(await fs.readFile(a.path, 'utf8'))}`, loader: 'js'}));
}};
const wrapper = await build({stdin: {resolveDir: root, contents: `
  import {routeWisaa} from './cloudflare/published81/wisaa/wisaa-api.js';
  import {assembleBankItems} from './cloudflare/published81/wisaa/feature-blueprint.mjs';
  let calls = 0;
  const AI = {async run() {
    calls++;
    await new Promise(resolve => setTimeout(resolve, 40));
    return {response:{questions:[4,7].map(n => ({type:'mcq',stem:'ما ناتج '+n+' × 3؟',options:[String(n*3),String(n*3+1),String(n*3+2),String(n*3+3)],answerKey:String(n*3),explanation:n+' × 3 = '+n*3,skillId:'الضرب',unitId:'unit-fixture'}))}};
  }};
  export default {async fetch(request, env, ctx) {
    const u=new URL(request.url);
    if(u.pathname==='/__fixture/calls') return Response.json({calls});
    if(u.pathname==='/__fixture/assemble') return Response.json(assembleBankItems(await request.json()));
    return await routeWisaa(request,{...env,AI},ctx)||new Response('',{status:404});
  }};`}, bundle: true, write: false, format: 'esm', platform: 'browser', plugins: [rawPlugin], external: ['cloudflare:workers']});
const origin = 'https://wisaa.test';
const T0 = Date.UTC(2026, 11, 25, 12);
const mf = new Miniflare({modules: true, script: wrapper.outputFiles[0].text,
  compatibilityDate: '2026-05-22', compatibilityFlags: ['nodejs_compat'], cf: false, telemetry: {enabled: false},
  d1Databases: {DB: 'backend-repair-test'}, d1Persist: false,
  outboundService: async () => new Response('', {status: 503}),
  serviceBindings: {ASSETS: async () => new Response('', {status: 404})},
  bindings: {CLASSROOM_ORIGIN: origin, CLASSROOM_ENABLED: '1', WISAA_TEST_CLOCK: '1'},
});
try {
  const db = await mf.getD1Database('DB');
  const sqlFiles = ['cloudflare/published81/wisaa/wisaa-schema.sql', 'cloudflare/published81/wisaa/wisaa-schema-v2.sql'];
  for (const file of sqlFiles) for (const sql of (await fs.readFile(path.join(root, file), 'utf8')).split('--> statement-breakpoint').map(s => s.trim()).filter(Boolean)) await db.prepare(sql).run();
  for (const sql of await wisaaCurrentStatements()) await db.prepare(sql).run();
  async function request(route, data, {cookie = '', at = T0, method} = {}) {
    const res = await mf.dispatchFetch(origin + route, {method: method || (data === undefined ? 'GET' : 'POST'),
      headers: {Origin: origin, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json', 'X-Wisaa-Test-Clock': String(at), ...(cookie ? {Cookie: cookie} : {})},
      ...(data === undefined ? {} : {body: JSON.stringify(data)})});
    return {status: res.status, body: await res.json(), cookie: res.headers.get('Set-Cookie')?.split(';')[0], setCookie: res.headers.get('Set-Cookie')};
  }
  async function assessment(id, code, policy = {}) {
    const forms = {durationMinutes: 1, forms: [{formId: 'f-A', formCode: 'A', items: [{questionId:'q1',slot:1,type:'mcq',stem:'اختر العدد اثنين',points:1,options:[{id:'a',text:'1'},{id:'b',text:'2'}],answerKey:'b'}]}]};
    await db.prepare('INSERT INTO wisaa_saved_assessments (id,scope_id,owner_id,title,track_id,share_code,policy_json,forms_json,version,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(id,'school:fixture','teacher-fixture','اختبار صناعي','general-ed',code,JSON.stringify({durationMinutes:1,restricted:true,...policy}),JSON.stringify(forms),1,'assigned',T0,T0).run();
  }
  await assessment('as-1','REPAIR01');
  await assessment('as-2','REPAIR02');
  const join = '/api/wisaa/assessments/join/REPAIR01';
  const pupil = {studentName:'طالب ألف',studentRef:'ref-one'};
  let ownerCookie;
  let ownerKey;
  await check('Session owner cookie is scoped, HttpOnly, and not returned in JSON', async () => {
    const r = await request(join+'/start',pupil);
    assert.equal(r.status,200,JSON.stringify(r.body));
    assert.match(r.setCookie,/HttpOnly/); assert.match(r.setCookie,/Secure/); assert.match(r.setCookie,/Path=\/api\/wisaa\/assessments\/join/);
    assert.equal(r.body._sessionToken,undefined); ownerCookie=r.cookie; ownerKey=r.body.studentKey;
    const d = await request(join+'/draft',{...pupil,studentKey:ownerKey,answers:{q1:'a'}},{cookie:ownerCookie,at:T0+1000});
    assert.equal(d.status,200); assert.equal(d.body.saved,true);
  });
  await check('Reference/name/clientToken cannot retrieve or replace another student draft', async () => {
    const other = await request(join+'/start',{studentName:'طالب باء',studentRef:pupil.studentRef,clientToken:'other-device'});
    assert.ok([401,403,409].includes(other.status)); assert.equal(other.body.lastDraft,undefined);
    const d = await request(join+'/draft',{...pupil,studentKey:ownerKey,answers:{q1:'b'}});
    assert.equal(d.status,401);
    const resumed = await request(join+'/start',pupil,{cookie:ownerCookie,at:T0+2000});
    assert.equal(resumed.status,200); assert.equal(resumed.body.lastDraft.answers.q1,'a'); assert.equal(resumed.body.startedAt,T0);
  });
  await check('Question GET and cross-assessment cookie require the matching student session', async () => {
    assert.equal((await request(join)).status,401);
    const own = await request(join,undefined,{cookie:ownerCookie});
    assert.equal(own.status,200); assert.equal(own.body.selectedForm.items[0].answerKey,undefined);
    const crossCookie=ownerCookie.replace('REPAIR01','REPAIR02');
    assert.equal((await request('/api/wisaa/assessments/join/REPAIR02',undefined,{cookie:crossCookie})).status,403);
  });
  await check('Sessionless/mismatched timed submit rejected; bound late submission uses confirmed draft', async () => {
    const unbound = await request(join+'/submit',{...pupil,studentKey:'unbound',answers:{q1:'b'}},{at:T0+120000});
    assert.equal(unbound.status,401);
    const mismatch = await request(join+'/submit',{...pupil,studentKey:'unbound',answers:{q1:'b'}},{cookie:ownerCookie,at:T0+120000});
    assert.equal(mismatch.status,403);
    const good = await request(join+'/submit',{...pupil,studentKey:ownerKey,answers:{q1:'b'},clientSubmissionId:'owned-submit-1'},{cookie:ownerCookie,at:T0+120000});
    assert.equal(good.status,201,JSON.stringify(good.body)); assert.equal(good.body.lateSubmission,true); assert.equal(good.body.usedConfirmedDraft,true);
    const saved=await db.prepare('SELECT earned FROM wisaa_assessment_submissions WHERE id=?').bind(good.body.submissionId).first();
    assert.equal(saved.earned,0); assert.equal(good.body.earned,null);
    const retry=await request(join+'/submit',{...pupil,answers:{q1:'b'},clientSubmissionId:'owned-submit-1'},{cookie:ownerCookie,at:T0+125000});
    assert.equal(retry.body.submissionId,good.body.submissionId); assert.equal(retry.body.replayed,true);
  });
  await check('Untimed sessionless practice is an explicit persisted teacher policy only', async () => {
    await assessment('as-practice','PRACTICE',{restricted:false,durationMinutes:0,sessionMode:'practice',allowSessionlessPractice:true,allowRepeats:true});
    const p='/api/wisaa/assessments/join/PRACTICE';
    const view = await request(p);
    assert.equal(view.status,200); assert.equal(view.body.durationMinutes,0); assert.equal(view.body.policy.sessionMode,'practice');
    const answer=await request(p+'/submit',{studentName:'طالب تدريب',answers:{q1:'b'}});
    assert.equal(answer.status,201); assert.equal(answer.body.earned,1); assert.equal(answer.body.durationMinutes,0);
    const fake=await request('/api/wisaa/assessments/join/REPAIR02/submit',{studentName:'طالب مزعوم',allowSessionlessPractice:true,sessionMode:'practice',answers:{q1:'b'}});
    assert.equal(fake.status,401);
  });
  await check('Migration replay preserves legacy data but names cannot reclaim uncredentialed sessions', async () => {
    await db.prepare('INSERT INTO wisaa_exam_sessions (assessment_id,student_key,student_name,student_ref,form_code,started_at,ends_at,extra_minutes) VALUES (?,?,?,?,?,?,?,0)')
      .bind('as-2','ref:legacy','طالب سابق','legacy','A',T0,T0+60000).run();
    for(const sql of (await fs.readFile(path.join(root,sqlFiles[1]),'utf8')).split('--> statement-breakpoint').filter(s=>s.trim())) await db.prepare(sql).run();
    const r=await request('/api/wisaa/assessments/join/REPAIR02/start',{studentName:'طالب سابق',studentRef:'legacy'});
    assert.equal(r.status,401);
    assert.ok(await db.prepare('SELECT 1 ok FROM wisaa_exam_sessions WHERE assessment_id=? AND student_key=?').bind('as-2','ref:legacy').first());
  });
  await check('Concurrent/sequential HTTP generation invokes provider once and preserves result/quota', async () => {
    const b={mode:'ai',gradeId:'p4',subjectId:'math',grade:'رابع ابتدائي',subject:'رياضيات',count:2,types:['mcq'],operationId:'backend-retry-001'};
    const responses=await Promise.all([request('/api/wisaa/content/generate',b),request('/api/wisaa/content/generate',b)]);
    assert.ok(responses.some(r=>r.status===200),JSON.stringify(responses));
    for(const r of responses) assert.ok(r.status===200 || (r.status===409&&r.body.error==='generation_in_progress'),JSON.stringify(r.body));
    const first=responses.find(r=>r.status===200);
    assert.equal(first.body.questions.length,2,JSON.stringify(first.body));
    const replay=await request('/api/wisaa/content/generate',b);
    assert.equal(replay.status,200); assert.deepEqual(replay.body,first.body);
    assert.equal((await request('/__fixture/calls')).body.calls,1);
    const quota=await db.prepare("SELECT SUM(used) n FROM wisaa_quota WHERE kind='content_generate'").first();
    assert.equal(quota.n,1);
    const conflict=await request('/api/wisaa/content/generate',{...b,count:3});
    assert.equal(conflict.status,409); assert.equal(conflict.body.error,'operation_conflict');
    assert.equal((await request('/__fixture/calls')).body.calls,1);
    return {providerCalls:1,quotaCharged:1};
  });
  await check('Persisted pending operation is not re-executed through another DB handle', async () => {
    let begin, finish; const started=new Promise(r=>{begin=r;}); const gate=new Promise(r=>{finish=r;});
    let executions=0;
    const pending=runContentGenerationOperation(db,'scope-guard','pending-test-01',{a:1},async()=>{executions++;begin();await gate;return {questions:[{stem:'original'}]};},T0);
    await started;
    const anotherHandle={prepare:db.prepare.bind(db)};
    await assert.rejects(runContentGenerationOperation(anotherHandle,'scope-guard','pending-test-01',{a:1},async()=>{executions++;return {};},T0),e=>e.code==='generation_in_progress');
    finish(); const result=await pending;
    const replay=await runContentGenerationOperation(anotherHandle,'scope-guard','pending-test-01',{a:1},async()=>{executions++;return {};},T0);
    assert.deepEqual(replay,result); assert.equal(executions,1);
    await assert.rejects(runContentGenerationOperation(null,'scope','no-db-01',{},async()=>{throw Error('must not run');}),e=>e.code==='generation_storage_required');
  });
  await check('Multi-form preserves all type-specific fields and grading for 25 source samples', async () => {
    const forms=buildMultiFormAssessment({id:'all-types',seed:32,totalQuestions:QUESTION_TYPE_SAMPLES.length},QUESTION_TYPE_SAMPLES,4).forms;
    assert.equal(forms.length,4);
    assert.equal(new Set(QUESTION_TYPE_SAMPLES.map(q=>q.type)).size,25);
    for (const form of forms) assert.deepEqual(form.items.map(q=>q.questionId).sort(),QUESTION_TYPE_SAMPLES.map(q=>q.id).sort());
    const fields=['subQuestions','tolerance','audio','nodes','startNode','items','targets','cells','labelBank','acceptedAnswers','rubric','media'];
    for(const form of forms) for(const item of form.items){
      const original=QUESTION_TYPE_SAMPLES.find(q=>q.id===item.questionId);
      const canonical = validateQuestionRecord(structuredClone(original));
      assert.ok(canonical.valid);
      for(const k of fields) {
        assert.deepEqual(item[k]??null,canonical.normalized[k]??null,original.type+':'+k);
        if (k==='subQuestions' && original[k]) {
          assert.equal(item[k].length,original[k].length);
          original[k].forEach((q,i)=>{for(const key of Object.keys(q))assert.deepEqual(item[k][i][key],q[key],original.type+':'+key);});
        }
      }
      const expected=gradeResponse(original,original.sampleCorrectResponse);
      const actual=gradeResponse(item,original.sampleCorrectResponse);
      assert.equal(actual.earnedPoints,expected.earnedPoints,original.type);
      assert.equal(actual.maxPoints,expected.maxPoints,original.type);
      assert.equal(actual.status,expected.status,original.type);
    }
    const composite=forms[0].items.find(q=>q.subQuestions?.length);
    const original=QUESTION_TYPE_SAMPLES.find(q=>q.id===composite.questionId);
    composite.subQuestions[0].stem='changed only in this form';
    assert.notEqual(original.subQuestions[0].stem,composite.subQuestions[0].stem);
    assert.notEqual(forms[1].items.find(q=>q.questionId===composite.questionId).subQuestions[0].stem,composite.subQuestions[0].stem);
    const num={id:'num',type:'numeric',stem:'قدّر طول نصف شريط طوله ٢٠ سم، بسماحية نصف سنتيمتر.',answerKey:10,tolerance:0.5,points:2};
    assert.ok(validateQuestionRecord(num).valid);
    assert.equal(validateQuestionRecord({...num,type:'number_answer'}).valid,false);
    const numeric=buildMultiFormAssessment({totalQuestions:1},[num],1).forms[0].items[0];
    assert.equal(numeric.tolerance,0.5);
    assert.equal(gradeResponse(numeric,'٩٫٥').earnedPoints,2);
    assert.equal(gradeResponse(numeric,'10.51').earnedPoints,0);
    return {types:QUESTION_TYPE_SAMPLES.length,forms:forms.length};
  });
  await check('Adjacent-pair partial grading is bounded and rejects excess/unknown members', async () => {
    const q={id:'seq',type:'word_order',points:2,answerKey:['a','b','c']};
    const policy={adjacentPairCredit:true};
    assert.equal(gradeResponse(q,['a','b','c'],policy).earnedPoints,2);
    assert.equal(gradeResponse(q,['a','b'],policy).earnedPoints,1);
    assert.equal(gradeResponse(q,['a','b','a','b','c'],policy).earnedPoints,0);
    assert.equal(gradeResponse(q,['a','b','unknown'],policy).earnedPoints,0);
    for(const answer of [[],['a'],['a','c','b'],['a','b','c','a','b']]) {
      const earned=gradeResponse(q,answer,policy).earnedPoints;
      assert.ok(Number.isFinite(earned)&&earned>=0&&earned<=2);
    }
  });
  await check('Blueprint contract preserves quotas, blocks pre-provider conflicts, and requires explicit human review', async () => {
    const blueprint={bloom:{remember:50,understand:50,apply:0,analyze:0},unitQuotas:[{unitId:'unit-fixture',title:'الضرب',questions:2,marks:4,remember:1,understand:1,apply:0,analyze:0}]};
    const body={mode:'ai',gradeId:'p4',subjectId:'math',count:2,totalPoints:4,unitIds:['unit-fixture'],types:['mcq'],blueprint,operationId:'blueprint-test-01'};
    const expectedBlueprint={...blueprint,typeQuotas:{mcq:2},unitQuotas:blueprint.unitQuotas.map(row=>({...row,learningOutcomeId:''}))};
    const spec=normalizeGenerationSpec(body);
    assert.equal(validateSpecBeforeProvider(spec).ok,true);
    // A declared unit quota requires item-level attribution. Keep the
    // historical untagged response as a negative control, plus a wrong ID.
    const sample={type:'mcq',stem:'ما ناتج 4 × 3؟',options:['12','13','14','15'],answerKey:'12',explanation:'4 × 3 = 12',skillId:'الضرب'};
    for(const unitId of [undefined,'different-unit']) {
      const rejected=validateQuestionItem({...sample,unitId},spec,{providerScope:true});
      assert.deepEqual(rejected.structuralErrors,['generation_scope_conflict']);
    }
    assert.deepEqual(validateQuestionItem({...sample,unitId:'unit-fixture'},spec,{providerScope:true}).structuralErrors,[]);
    assert.deepEqual(spec.blueprint,expectedBlueprint); assert.deepEqual(normalizeGenerationSpec(spec).blueprint,expectedBlueprint);
    const prompt=buildQuestionPromptText(spec);
    assert.ok(prompt.includes(JSON.stringify(spec.blueprint)));
    const before=(await request('/__fixture/calls')).body.calls;
    const conflict=await request('/api/wisaa/content/generate',{...body,count:3,operationId:'blueprint-bad-01'});
    assert.equal(conflict.body.source,'conflict'); assert.equal(conflict.body.provider.liveCallExecuted,false);
    assert.equal((await request('/__fixture/calls')).body.calls,before);
    const generated=await request('/api/wisaa/content/generate',body);
    assert.equal(generated.status,200); assert.equal(generated.body.questions.length,2,JSON.stringify(generated.body));
    const c=generated.body.blueprintCompliance;
    assert.deepEqual(generated.body.spec.blueprint,expectedBlueprint); assert.equal(c.status,'needs_review');
    assert.equal(c.matched,false); assert.equal(c.automaticMatchVerified,false); assert.equal(c.actualCount,2); assert.equal(c.actualPoints,4);
    assert.equal(generated.body.exportReady,false);
    const notReviewed=approveQuestionDraft(generated.body);
    assert.equal(notReviewed.exportReady,false); assert.equal(notReviewed.reason,'blueprint_review_required');
    const reviewed=approveQuestionDraft({...generated.body,blueprintReviewed:true});
    assert.equal(reviewed.exportReady,true,JSON.stringify(reviewed)); assert.equal(reviewed.blueprintCompliance.status,'teacher_reviewed');
    assert.equal(reviewed.blueprintCompliance.automaticMatchVerified,false);
    return {providerCallsForValidRequest:(await request('/__fixture/calls')).body.calls-before,automaticBlueprintMatchClaimed:false};
  });
  await check('Library finds an old match after 300; cursor is stable and respects private ownership', async () => {
    const insert=db.prepare('INSERT INTO wisaa_library_items (id,scope_id,owner_id,kind,visibility,review_status,title,version,rights_note,payload_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
    const values=[];
    const publishedPayload=JSON.stringify(syntheticPublishedLibraryPayload({questions:[syntheticLibraryQuestion]}));
    for(let i=0;i<350;i++) values.push(insert.bind('lib-'+String(i).padStart(4,'0'),'school:fixture','teacher-fixture','collection','community','published',i===0?'الأعداد النادرة':'مورد عام '+i,1,'synthetic',publishedPayload,T0+i,T0+i));
    values.push(insert.bind('private-foreign','personal:other','other','collection','private','draft','الأعداد النادرة',1,'synthetic','{}',T0,T0+1000));
    values.push(insert.bind('community-other','personal:other','other','collection','community','published','مورد زميل منشور',1,'synthetic',publishedPayload,T0,T0+1001));
    for(let i=0;i<values.length;i+=50) await db.batch(values.slice(i,i+50));
    const actor={teacherId:'teacher-fixture',scopeId:'school:fixture'};
    const found=await listLibraryItemsPage(db,actor,{q:'الاعداد النادرة'});
    assert.deepEqual(found.items.map(x=>x.id),['lib-0000']);
    const ids=[];let cursor='';
    do {const page=await listLibraryItemsPage(db,actor,{limit:73,cursor});ids.push(...page.items.map(x=>x.id));cursor=page.nextCursor;} while(cursor);
    assert.equal(ids.length,351);assert.equal(new Set(ids).size,351);assert.ok(!ids.includes('private-foreign'));assert.ok(ids.includes('community-other'));
    const mineIds=[];cursor='';
    do {const page=await listLibraryItemsPage(db,actor,{mine:'1',limit:73,cursor});mineIds.push(...page.items.map(x=>x.id));cursor=page.nextCursor;} while(cursor);
    assert.deepEqual(mineIds.slice().sort(),ids.filter(id=>id!=='community-other').sort(),'mine+cursor must preserve all owned items and exclude an otherwise visible peer item');
    return {authorizedItems:351,ownedItems:350,oldMatch:'lib-0000',pageSize:73};
  });
  await check('Assembler uses semester/edition/unit proof and returns honest deficit', async () => {
    const absent=await request('/__fixture/assemble',{gradeId:'p6',subject:'math',semester:2,edition:ACTIVE_EDITION,count:20,examType:'final'});
    assert.equal(absent.body.items.length,0,JSON.stringify(absent.body)); assert.equal(absent.body.deficit,20); assert.equal(absent.body.coverageSufficient,false);
    const provenModel=MODELS.find(m=>(m.items||[]).some(id=>semesterInfo(m,id,undefined,fullItem(id)).status===SEMESTER_PROVEN));
    assert.ok(provenModel);
    const provenItem=provenModel.items.find(id=>semesterInfo(provenModel,id,undefined,fullItem(id)).status===SEMESTER_PROVEN);
    const info=semesterInfo(provenModel,provenItem,undefined,fullItem(provenItem));
    const input={gradeId:provenModel.gradeId,subject:provenModel.subject,semester:info.semester||info.sharedSemesters?.[0],edition:info.edition,unitIds:[provenModel.unitId],count:1,examType:provenModel.examType};
    const yes=await request('/__fixture/assemble',input);
    assert.equal(yes.body.items.length,1,JSON.stringify(yes.body)); assert.equal(yes.body.coverageSufficient,true);
    assert.equal(yes.body.items[0].c,undefined); assert.equal(yes.body.items[0].answerKey,undefined);
    assert.equal((await request('/__fixture/assemble',{...input,edition:'9999'})).body.items.length,0);
    assert.equal((await request('/__fixture/assemble',{...input,unitIds:['missing-unit']})).body.items.length,0);
  });
} finally { await mf.dispose(); }

const receipt={check:'wisaa-backend-repairs',generatedAt:new Date().toISOString(),evidenceClass:'isolated-source-unit-and-HTTP; ephemeral D1; synthetic AI only',passed:checks.every(x=>x.passed),total:checks.length,passedCount:checks.filter(x=>x.passed).length,checks,
  limits:['No browser or hosted acceptance.','No live AI cost or model quality claim.','Existing sessions without credentials require authorized recovery; no reference-based takeover.']};
await fs.mkdir(path.dirname(output),{recursive:true});
await fs.writeFile(output,JSON.stringify(receipt,null,2)+'\n');
console.log(JSON.stringify(receipt,null,2));
if(!receipt.passed)process.exitCode=1;
