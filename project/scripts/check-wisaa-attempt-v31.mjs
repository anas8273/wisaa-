// End-to-end grading of an externally supplied science fixture. Uses the
// built worker, real HTTP handlers, D1 and distinct teacher/student sessions.
// Usage: node scripts/check-wisaa-attempt-v31.mjs questions.json receipt.json
import {wisaaCurrentStatements} from './generate-review81-schema.mjs';
import assert from 'node:assert/strict';
import {createHash, randomBytes} from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {Miniflare} from 'miniflare';
import {validateQuestionItem} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';
const [fixture, out] = process.argv.slice(2);
assert.ok(fixture && out, 'Supply the 10-question science fixture and receipt path');
const root = path.resolve(import.meta.dirname, '..');
const canonical = path.join(root, '.sites-runtime/public81-draft-build/canonical-worker.js');
const compiled = await fs.readFile(canonical, 'utf8');
const questions = JSON.parse(await fs.readFile(fixture, 'utf8'));
assert.equal(questions.length, 10);
const indices = [1,2,3,0,2,1,0,3,0,1];
const text = o => typeof o === 'string' ? o : o.text;
const pool = questions.map(({id, type, stem, options, points, media, explanation}, i) => {
  assert.equal(type, 'mcq');
  assert.equal(points, 1);
  assert.equal(options.length, 4);
  const correct=options[indices[i]];
  assert.equal(questions[i].c,indices[i],'Science option index changed');
  assert.equal(questions[i].answerKey,correct.id || text(correct),'Science answer changed');
  options = options.map((o, idx) => ({text:text(o),id:'opt_'+(idx+1),...(o.media ? {media:o.media} : {})}));
  const result=validateQuestionItem(questions[i],{},{strict:true});
  assert.equal(result.valid,true);
  assert.equal(result.normalized.correctOptionId,options[indices[i]].id);
  assert.ok(result.normalized.answerKey);
  return {id,type,stem,options,points,media,explanation,answerKey:result.normalized.answerKey};
});
const origin = 'https://wisaa.test';
const sha = v => createHash('sha256').update(v).digest('hex');
const hex = n => randomBytes(n).toString('hex');
const day = 86_400_000;
const persistDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wisaa-attempt-'));
const mkMf = () => new Miniflare({
  modules: [{type:'ESModule',path:'canonical-worker.js',contents:compiled}],
  compatibilityDate:'2026-05-22', compatibilityFlags:['nodejs_compat'], cf:false, telemetry:{enabled:false},
  d1Databases:{DB:'wisaa-attempt'}, d1Persist:persistDir,
  outboundService: async () => new Response('',{status:503}),
  serviceBindings:{ASSETS: async () => new Response('',{status:404})},
  bindings:{CLASSROOM_ORIGIN:origin, CLASSROOM_ENABLED:'1', CLASSROOM_SCHOOL_ENABLED:'1',
    CLASSROOM_ADMIN_EMAIL:'owner@example.test', GOOGLE_CLIENT_ID:'fixture-only', GOOGLE_CLIENT_SECRET:'fixture-only'}
});
let mf = mkMf();
let db = await mf.getD1Database('DB');
async function req(p, {session, method = 'GET', data, headers = {}, clock, cookie} = {}) {
  const h = {Origin: origin, 'Sec-Fetch-Site': 'same-origin', ...(session ? {Cookie: session.cookie, 'X-CSRF-Token': session.csrf} : {}), ...(cookie ? {Cookie: cookie} : {}),
    ...(data !== undefined ? {'Content-Type': 'application/json'} : {}), ...(clock ? {'X-Wisaa-Test-Clock': String(clock)} : {}), ...headers};
  const r = await mf.dispatchFetch(origin + p, {method, headers: h, redirect: 'manual', ...(data !== undefined ? {body: JSON.stringify(data)} : {})});
  const type = r.headers.get('Content-Type') || '';
  const body = type.includes('json') ? await r.json() : new Uint8Array(await r.arrayBuffer());
  return {status: r.status, body, headers: r.headers};
}
async function applySql(raw) { for (const s of raw.split('--> statement-breakpoint').map(x => x.trim()).filter(Boolean)) await db.prepare(s).run(); }
async function migrate() {
  const meta = JSON.parse(await fs.readFile(path.join(root, 'cloudflare/published81/schema-metadata.json'), 'utf8')).result[0].results;
  for (const type of ['table', 'index', 'trigger']) for (const row of meta.filter(r => r.type === type && r.sql && !/^(?:sqlite_|_cf_)/.test(r.name))) await db.prepare(row.sql).run();
  for (const f of ['public82-content.sql', 'plans-schema.sql', 'school-readiness.sql', 'school-portfolio.sql', 'wisaa/wisaa-schema.sql', 'wisaa/wisaa-schema-v2.sql', 'wisaa/wisaa-schema-v3.sql']) await applySql(await fs.readFile(path.join(root, 'cloudflare/published81', f), 'utf8'));
  for (const sql of await wisaaCurrentStatements()) await db.prepare(sql).run();
}
async function teacher(label) {
  const id = hex(16), token = hex(32), csrf = hex(32), email = label + '@example.test';
  await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)').bind(id, 'fx-' + id, email, 'معلم ' + label, '', Date.now()).run();
  await db.prepare('INSERT INTO classroom_sessions VALUES(?,?,?,?)').bind(sha(token), id, csrf, Date.now() + 30 * day).run();
  await db.prepare('INSERT INTO classroom_access VALUES(?,?,?,?)').bind(email, Date.now() + 30 * day, id, Date.now()).run();
  return {id, email, cookie: '__Host-nafs_teacher=' + token, csrf};
}
function expect(r,...status) {
  if (!status.includes(r.status)) throw Error('Unexpected HTTP '+r.status+' / '+JSON.stringify(r.body).slice(0,365));
  return r.body;
}
function noKeys(o) {
  const s = JSON.stringify(o);
  assert.ok(!/"(?:answerKey|correctOptionId[s]?|correctIndex|correctIndices|modelAnswer|acceptedAnswers|explanation|correct|c|key)":/i.test(s),'Student received a protected key');
  for (const q of questions) if(q.explanation)assert.ok(!s.includes(q.explanation),'Explanation visible before grading');
}
const results = {worker:sha(compiled), fixture:sha(JSON.stringify(questions)), system:'Wisaa HTTP + D1, isolated', attempts:[]};
try {
  await migrate();
  const session = await teacher('owner');
  const rootUrl = '/api/wisaa/assessments';
  const data = {title:'اختبار تدريبي في العلوم',trackId:'general-ed',status:'assigned',
    questions:pool,formCount:1,durationMinutes:30,totalPoints:10,blueprint:{seed:'sci31',shuffleOptions:true},teacherApproved:true};
  const assessment = expect(await req(rootUrl,{method:'POST',session,data}),201).assessment;
  assert.equal(assessment.totalPoints,10);
  const code = assessment.shareCode;
  const join = rootUrl+'/join/'+code;
  const post = (part,data,cookie) => req(join+'/'+part,{method:'POST',data,cookie});
  const read = () => req(rootUrl+'/'+assessment.id+'/submissions',{session});
  const bad = expect(await post('start',{studentName:' '}),400);
  assert.equal(bad.error,'student_name_required');
  results.missingNameRejected = true;
  for(const [name,mistakes] of [['طالب تجريبي أول',[]],['طالب تجريبي ثان',[1,4]]]) {
    const identity = {studentName:name,studentRef:'test-'+mistakes.length};
    const start = await post('start',identity);
    const s = expect(start,200);
    noKeys(s);
    const cookie = start.headers.getSetCookie().find(c=>c.startsWith('__Secure-wisaa_exam_'+code+'='))?.split(';')[0];
    assert.ok(cookie);
    const view = expect(await req(join,{cookie}),200);
    noKeys(view);
    const {items,formCode} = view.selectedForm;
    assert.equal(items.length,10);
    const answers={};
    let stemImages=0, optionImages=0;
    for (const item of items) {
      const i=pool.findIndex(q=>q.id===item.questionId);
      assert.ok(i>=0);
      const src=pool[i];
      assert.equal(item.stem,src.stem);
      assert.equal(item.points,src.points);
      assert.equal(item.options.length,4);
      assert.ok(item.media?.src===src.media?.src,'Stem media lost');
      if(item.media?.src) {assert.equal(item.media.alt,src.media.alt);stemImages++;}
      for (const option of src.options) {
        const delivered=item.options.find(o=>o.id===option.id);
        assert.ok(delivered,'Option missing');
        assert.equal(delivered.text,option.text);
        assert.ok(delivered.media?.src===option.media?.src,'Option image lost or moved');
        if(delivered.media?.src){assert.equal(delivered.media.alt,option.media.alt);optionImages++;}
      }
      answers[item.questionId]=src.options[(indices[i]+Number(mistakes.includes(i)))%4].id;
    }
    assert.equal(stemImages,1);
    assert.equal(optionImages,4);
    assert.equal(Object.keys(answers).length,10);
    const clientSubmissionId = hex(16);
    const body = {...identity,formCode,studentKey:s.studentKey,startedAt:s.startedAt,answers,clientSubmissionId,clientAttemptId:clientSubmissionId};
    const draft = {...body, expectedDraftVersion:0, deviceId:'science-qa-device'};
    const saved = expect(await post('draft',draft,cookie),200);
    assert.ok(saved.saved);
    const stale = expect(await post('draft',{...draft,answers:{}},cookie),200);
    assert.ok(stale.conflict);
    const resumed = expect(await post('start',identity,cookie),200);
    assert.equal(resumed.startedAt,s.startedAt);
    assert.deepEqual(resumed.lastDraft.answers,answers);
    assert.equal(resumed.draftVersion,1);
    body.expectedDraftVersion = resumed.draftVersion;
    const sent = expect(await post('submit',body,cookie),201);
    assert.equal(sent.earned,10-mistakes.length);
    assert.equal(sent.pendingManualCount,0);
    assert.ok(sent.submissionId);
    const repeated = expect(await post('submit',body,cookie),200,201);
    assert.equal(repeated.submissionId,sent.submissionId);
    assert.equal(repeated.earned,sent.earned);
    assert.equal(repeated.replayed,true);
    results.attempts.push({items:items.length,stemImages,optionImages,keysHidden:true,resumed:true,staleDraftBlocked:true,expected:10-mistakes.length,earned:sent.earned,retrySameReceipt:true});
  }
  const grades = async () => {
    const got = expect(await read(),200);
    assert.equal(got.submissions.length,2);
    const scores = got.submissions.map(s=>s.earned).sort((a,b)=>b-a);
    assert.deepEqual(scores,[10,8]);
    return scores;
  };
  results.teacherBeforeRestart = await grades();
  await mf.dispose();
  mf = mkMf();
  db = await mf.getD1Database('DB');
  results.teacherAfterRestart = await grades();
  expect(await req(rootUrl+'/'+assessment.id+'/share-state',{session,method:'POST',data:{action:'revoke'}}),200);
  expect(await post('start',{studentName:'طالب بعد الإغلاق'}),410);
  results.revokedLinkBlocked=true;
  await fs.writeFile(out,JSON.stringify(results,null,2)+'\n');
  console.log(JSON.stringify(results));
} finally {
  await mf.dispose();
  await fs.rm(persistDir,{recursive:true,force:true});
}
