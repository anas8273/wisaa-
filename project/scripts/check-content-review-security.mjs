import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {patchContentReviewModule} from '../cloudflare/published81/content-review-write-integrity.mjs';
import {review81Statements} from './generate-review81-schema.mjs';

const root = path.resolve(import.meta.dirname, '..');
process.chdir(root);

const baseline = process.argv.includes('--baseline');
const built = process.argv.includes('--built');
assert(!(baseline && built), '--baseline and --built are separate checks');

const builtWorker = path.join(root, '.sites-runtime/public81-draft-build/canonical-worker.js');
const privateWorker = path.join(root, 'dist/server/index.js');
const privateAssetsDir = path.join(root, 'dist/client');
const output = path.resolve(
  process.argv.slice(2).find(v => !v.startsWith('--')) ||
  `.sites-runtime/content-review-security/${baseline ? 'baseline' : built ? 'built' : 'checks'}.json`
);

const origin = 'https://content-review-security.test';
const id = () => randomBytes(16).toString('hex');
const token = () => randomBytes(32).toString('hex');
const hash = value => createHash('sha256').update(value).digest('hex');

const checks = [];
const raceEvents = [];

function makeRaceWrapper(workerImportCode, forwardCallCode) {
  return `${workerImportCode}
export default {
  async fetch(request, env, ctx) {
    const raceHeader = request.headers.get('X-Fixture-CR-Race');
    const race = raceHeader ? JSON.parse(raceHeader) : null;
    let fired = false;
    async function triggerGate() {
      if (fired || !race) return;
      fired = true;
      await env.FIXTURE_GATE.fetch('https://fixture.test/', {
        method: 'POST',
        body: JSON.stringify(race),
      });
    }
    const rawMap = new WeakMap();
    const fireStmts = new WeakSet();
    const wrapStmt = (stmt, shouldFire) => {
      const wrapped = new Proxy(stmt, {
        get(target, key) {
          if (key === 'bind') return (...values) => wrapStmt(target.bind(...values), shouldFire);
          if (key === 'first' || key === 'run') {
            return async (...args) => {
              if (shouldFire) await triggerGate();
              return target[key](...args);
            };
          }
          const value = Reflect.get(target, key);
          return typeof value === 'function' ? value.bind(target) : value;
        }
      });
      rawMap.set(wrapped, stmt);
      if (shouldFire) fireStmts.add(wrapped);
      return wrapped;
    };
    const isPreflightSql = sql => /SELECT\\b[\\s\\S]*\\b(?:review81_)?nafs_content_(?:issues|reviews)\\b/i.test(sql);
    const isWriteSql = sql => /(?:INSERT|UPDATE)\\b[\\s\\S]*\\b(?:review81_)?nafs_content_(?:issues|reviews)\\b/i.test(sql);
    const DB = race && (race.stage === 'preflight' || race.stage === 'write' || race.stage === 'batch-split')
      ? new Proxy(env.DB, {
          get(target, key) {
            if (key === 'prepare') {
              return sql => {
                const rawStmt = target.prepare(sql);
                const match = race.stage === 'preflight' ? isPreflightSql(sql) : isWriteSql(sql);
                return wrapStmt(rawStmt, match);
              };
            }
            if (key === 'batch') {
              return async list => {
                if (race.stage === 'batch-split' && list.length === 2 && list.some(item => fireStmts.has(item))) {
                  const first = await target.batch([rawMap.get(list[0]) || list[0]]);
                  await triggerGate();
                  const second = await target.batch([rawMap.get(list[1]) || list[1]]);
                  return [...first, ...second];
                }
                if (race.stage === 'write' && list.some(item => fireStmts.has(item))) {
                  await triggerGate();
                }
                return target.batch(list.map(item => rawMap.get(item) || item));
              };
            }
            const value = Reflect.get(target, key);
            return typeof value === 'function' ? value.bind(target) : value;
          }
        })
      : env.DB;

    let req = request;
    if (race && race.stage === 'body' && request.body) {
      const bytes = new Uint8Array(await request.arrayBuffer());
      const mid = Math.max(1, Math.floor(bytes.length / 2));
      const c1 = bytes.slice(0, mid);
      const c2 = bytes.slice(mid);
      let step = 0;
      const stream = new ReadableStream({
        async pull(controller) {
          if (step === 0) {
            step = 1;
            controller.enqueue(c1);
          } else if (step === 1) {
            step = 2;
            await triggerGate();
            if (c2.length) controller.enqueue(c2);
            controller.close();
          }
        }
      });
      const h = new Headers(request.headers);
      h.delete('Content-Length');
      req = new Request(request.url, { method: request.method, headers: h, body: stream, duplex: 'half' });
    }
    const runtime = { ...env, DB };
    return ${forwardCallCode};
  }
};`;
}

async function createCanonicalHarness() {
  const entry = built
    ? makeRaceWrapper(
        `import previous from ${JSON.stringify(builtWorker)};`,
        `previous.fetch(req, runtime, ctx)`
      )
    : makeRaceWrapper(
        `import previous from './cloudflare/published81/modules/growth-entry.js';
import {nafsQuestionBank as questions, nafsActivityBank as units} from './cloudflare/published81/modules/worker-v46.js';
import {route as contentRoute} from './cloudflare/published81/modules/content-review.js';`,
        `await contentRoute(req, runtime, ctx, { previous, questions, units }) || previous.fetch(req, runtime, ctx)`
      );

  const plugins = built
    ? []
    : [{
        name: 'content-review-security-source',
        setup(builder) {
          if (!baseline) {
            builder.onLoad({ filter: /published81[\\/]modules[\\/]content-review\.js$/ }, async args => {
              const patched = patchContentReviewModule(await fs.readFile(args.path, 'utf8'));
              return { contents: patched.code, loader: 'js' };
            });
          }
        }
      }];

  const compiled = await build({
    stdin: { contents: entry, resolveDir: root },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    external: ['cloudflare:workers'],
    plugins,
  });

  let db;
  async function fixtureGate(request) {
    const race = await request.json();
    const prefix = race.prefix || '';
    if (race.mode === 'revoke-session') {
      await db.prepare(`DELETE FROM ${prefix}classroom_sessions WHERE token_hash=?`).bind(race.tokenHash).run();
    } else if (race.mode === 'rotate-csrf') {
      await db.prepare(`UPDATE ${prefix}classroom_sessions SET csrf=? WHERE token_hash=?`).bind('rotated-csrf-' + id(), race.tokenHash).run();
    } else if (race.mode === 'natural-expiry') {
      const enteredAt = Date.now();
      await new Promise(resolve => setTimeout(resolve, Math.max(0, race.expiresAt - Date.now() + 80)));
      raceEvents.push({ mode: race.mode, stage: race.stage, tokenHash: race.tokenHash, enteredAt, expiresAt: race.expiresAt, continuedAt: Date.now() });
    } else if (race.mode === 'demote-admin') {
      await db.prepare(`UPDATE ${prefix}classroom_teachers SET email=? WHERE id=?`).bind(race.newEmail || 'demoted@example.test', race.teacherId).run();
    } else {
      throw new Error('Unknown fixture gate mode: ' + race.mode);
    }
    return Response.json({ ok: true });
  }

  const mf = new Miniflare({
    modules: true,
    script: compiled.outputFiles[0].text,
    compatibilityDate: '2026-05-22',
    cf: false,
    telemetry: { enabled: false },
    outboundService: async () => new Response('External network disabled', { status: 503 }),
    d1Databases: { DB: 'content-review-security-canonical' },
    bindings: {
      CLASSROOM_ENABLED: '1',
      CLASSROOM_ORIGIN: origin,
      CLASSROOM_ADMIN_EMAIL: 'admin@example.test',
      GOOGLE_CLIENT_ID: 'local-fixture',
      GOOGLE_CLIENT_SECRET: 'local-fixture',
    },
    serviceBindings: {
      ASSETS: async () => new Response('', { status: 404 }),
      FIXTURE_GATE: fixtureGate,
    },
  });

  db = await mf.getD1Database('DB');
  const schema = JSON.parse(await fs.readFile('cloudflare/published81/schema-metadata.json', 'utf8')).result[0].results;
  for (const type of ['table', 'index']) {
    for (const row of schema.filter(r => r.type === type && r.sql && !r.name.startsWith('sqlite_') && !r.name.startsWith('_cf_'))) {
      await db.prepare(row.sql).run();
    }
  }
  for (const sql of (await fs.readFile('cloudflare/published81/public82-content.sql', 'utf8')).split('--> statement-breakpoint').filter(s => s.trim())) {
    await db.prepare(sql).run();
  }

  async function req(route, { method = 'GET', data, session, csrf, race } = {}) {
    const response = await mf.dispatchFetch(origin + route, {
      method,
      headers: {
        Origin: origin,
        'Sec-Fetch-Site': 'same-origin',
        ...(session ? { Cookie: session.cookie, 'X-CSRF-Token': csrf ?? session.csrf } : {}),
        ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(race ? { 'X-Fixture-CR-Race': JSON.stringify(race) } : {}),
      },
      ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
    });
    const text = await response.text();
    let parsed;
    try { parsed = JSON.parse(text); } catch { parsed = text; }
    return { status: response.status, body: parsed, headers: response.headers };
  }

  async function createTeacherSession(email, expiresOffsetMs = 86400000) {
    const teacherId = id(), access = token(), csrf = token(), now = Date.now();
    await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)')
      .bind(teacherId, 'isolated-' + teacherId, email, 'معلم التحقق', 'مدرسة التحقق', now).run();
    await db.prepare('INSERT INTO classroom_sessions(token_hash,teacher_id,csrf,expires_at) VALUES(?,?,?,?)')
      .bind(hash(access), teacherId, csrf, now + expiresOffsetMs).run();
    await db.prepare('INSERT INTO classroom_access(email,expires_at,granted_by,updated_at) VALUES(?,?,?,?) ON CONFLICT(email) DO UPDATE SET expires_at=excluded.expires_at,granted_by=excluded.granted_by,updated_at=excluded.updated_at')
      .bind(email, now + 86400000, teacherId, now).run();
    return { id: teacherId, email, tokenHash: hash(access), cookie: '__Host-nafs_teacher=' + access, csrf };
  }

  return { mf, db, req, createTeacherSession };
}

async function createPrivateHarness() {
  const entry = makeRaceWrapper(
    `import previous from ${JSON.stringify(privateWorker)};`,
    `previous.fetch(req, runtime, ctx)`
  );
  const compiled = await build({
    stdin: { contents: entry, resolveDir: root },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    external: ['cloudflare:workers'],
  });

  let db;
  async function fixtureGate(request) {
    const race = await request.json();
    if (race.mode === 'revoke-session') {
      await db.prepare('DELETE FROM review81_classroom_sessions WHERE token_hash=?').bind(race.tokenHash).run();
    } else if (race.mode === 'rotate-csrf') {
      await db.prepare('UPDATE review81_classroom_sessions SET csrf=? WHERE token_hash=?').bind('rotated-private-csrf-' + id(), race.tokenHash).run();
    } else if (race.mode === 'natural-expiry') {
      const enteredAt = Date.now();
      await new Promise(resolve => setTimeout(resolve, Math.max(0, race.expiresAt - Date.now() + 80)));
      raceEvents.push({ mode: race.mode, stage: race.stage, env: 'private', tokenHash: race.tokenHash, enteredAt, expiresAt: race.expiresAt, continuedAt: Date.now() });
    } else if (race.mode === 'demote-admin') {
      await db.prepare('UPDATE review81_classroom_teachers SET email=? WHERE id=?').bind('demoted@native-sites.review.invalid', race.teacherId).run();
    }
    return Response.json({ ok: true });
  }

  const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };
  const mf = new Miniflare({
    modules: true,
    script: compiled.outputFiles[0].text,
    compatibilityDate: '2026-05-22',
    cf: false,
    telemetry: { enabled: false },
    d1Databases: { DB: 'content-review-security-private' },
    bindings: { NAFS_REVIEW81_PRIVATE: '1', REVIEW81_OWNER_EMAIL: 'owner@example.test' },
    serviceBindings: {
      ASSETS: async request => {
        let name = decodeURIComponent(new URL(request.url).pathname);
        if (name.endsWith('/')) name += 'index.html';
        if (!path.extname(name)) name += '.html';
        const file = path.resolve(privateAssetsDir, '.' + name);
        if (!file.startsWith(privateAssetsDir + path.sep)) return new Response('Not found', { status: 404 });
        try { return new Response(await fs.readFile(file), { headers: { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' } }); }
        catch { return new Response('Not found', { status: 404 }); }
      },
      FIXTURE_GATE: fixtureGate,
    },
  });

  db = await mf.getD1Database('DB');
  for (const sql of (await review81Statements({ includeSeeds: true })).statements) {
    await db.prepare(sql).run();
  }

  const owner = { uid: 'cr-owner-uid', email: 'owner@example.test', name: 'مالك المراجعة' };
  const reviewer = { uid: 'cr-reviewer-uid', email: 'reviewer@example.test', name: 'مراجع غير مالك' };

  async function req(route, { method = 'GET', data, csrf, identity = owner, race } = {}) {
    const h = {
      Origin: origin,
      'Sec-Fetch-Site': 'same-origin',
      ...(identity ? {
        'oai-authenticated-user-id': identity.uid,
        'oai-authenticated-user-email': identity.email,
        'oai-authenticated-user-full-name': encodeURIComponent(identity.name),
        'oai-authenticated-user-full-name-encoding': 'percent-encoded-utf-8',
      } : {}),
      ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
      ...(race ? { 'X-Fixture-CR-Race': JSON.stringify(race) } : {}),
    };
    const response = await mf.dispatchFetch(origin + route, {
      method,
      headers: h,
      ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
    });
    const text = await response.text();
    let parsed;
    try { parsed = JSON.parse(text); } catch { parsed = text; }
    return { status: response.status, body: parsed, headers: response.headers };
  }

  return { mf, db, owner, reviewer, req };
}

const builtCanonicalHash = built ? hash(await fs.readFile(builtWorker)) : null;
const builtPrivateHash = built ? hash(await fs.readFile(privateWorker)) : null;
const contentReviewModuleBefore = hash(await fs.readFile('cloudflare/published81/modules/content-review.js'));
const manifest = JSON.parse(await fs.readFile('cloudflare/published81/module-manifest.json', 'utf8'));

let canonical, priv;
try {
  canonical = await createCanonicalHarness();
  const { db, req, createTeacherSession } = canonical;

  const admin = await createTeacherSession('admin@example.test');
  const teacher = await createTeacherSession('teacher@example.test');

  const listing = await req('/api/content-review', { session: admin });
  assert.equal(listing.status, 200, JSON.stringify(listing.body));
  const questions = listing.body.questions;
  assert(Array.isArray(questions) && questions.length >= 5);
  const qIds = questions.slice(0, 6).map(q => q.id);

  // Baseline valid operations
  const seedIssueReqId = id();
  const seedIssue = await req('/api/content-review/issues', {
    method: 'POST',
    session: teacher,
    data: { questionId: qIds[0], category: 'wording', detail: 'ملاحظة صحيحة للتأكد من إنشاء البلاغ قبل سباق الجلسة.', requestId: seedIssueReqId },
  });
  assert.equal(seedIssue.status, 201, JSON.stringify(seedIssue.body));
  const seedReceipt = seedIssue.body.receipt;

  const replayIssue = await req('/api/content-review/issues', {
    method: 'POST',
    session: teacher,
    data: { questionId: qIds[0], category: 'wording', detail: 'ملاحظة صحيحة للتأكد من إنشاء البلاغ قبل سباق الجلسة.', requestId: seedIssueReqId },
  });
  assert.equal(replayIssue.status, 200);
  assert.equal(replayIssue.body.reused, true);

  // Non-admin blocked from admin endpoints
  const nonAdminPutIssue = await req('/api/content-review/issues', {
    method: 'PUT',
    session: teacher,
    data: { id: seedReceipt, status: 'resolved' },
  });
  assert.equal(nonAdminPutIssue.status, 403);
  assert.equal(nonAdminPutIssue.body.error, 'owner_required');

  const nonAdminPutReview = await req('/api/content-review', {
    method: 'PUT',
    session: teacher,
    data: { questionId: qIds[0], revision: 0, status: 'draft', proposal: 'صياغة مقترحة للمراجعة', notes: 'ملاحظات مراجعة', subjectReviewer: '', languageReviewer: '', confirmSubjectReview: false, confirmLanguageReview: false, withdrawn: false },
  });
  assert.equal(nonAdminPutReview.status, 403);
  assert.equal(nonAdminPutReview.body.error, 'owner_required');

  async function count(sql, ...args) {
    const stmt = db.prepare(sql);
    return (await (args.length ? stmt.bind(...args) : stmt).first()).n;
  }

  const issueModes = [
    { mode: 'revoke-session', expectedStatus: 401, expectedError: 'login_required' },
    { mode: 'rotate-csrf', expectedStatus: 403, expectedError: 'csrf_rejected' },
    { mode: 'natural-expiry', expectedStatus: 401, expectedError: 'login_required' },
  ];

  // 1. POST /api/content-review/issues across body, preflight, write
  for (const stage of ['body', 'preflight', 'write']) {
    for (const spec of issueModes) {
      const actor = await createTeacherSession(`issue-${stage}-${spec.mode}@example.test`, spec.mode === 'natural-expiry' ? 500 : 86400000);
      const expiresAt = spec.mode === 'natural-expiry' ? Date.now() + 500 : undefined;
      if (spec.mode === 'natural-expiry') {
        await db.prepare('UPDATE classroom_sessions SET expires_at=? WHERE token_hash=?').bind(expiresAt, actor.tokenHash).run();
      }
      const reqId = id();
      const beforeIssues = await count('SELECT COUNT(*) n FROM nafs_content_issues');
      const beforeLimits = await count('SELECT COUNT(*) n FROM classroom_limits');
      const res = await req('/api/content-review/issues', {
        method: 'POST',
        session: actor,
        data: { questionId: qIds[1], category: 'answer', detail: `اختبار سباق الجلسة على إنشاء البلاغ (${stage}/${spec.mode}).`, requestId: reqId },
        race: { stage, mode: spec.mode, tokenHash: actor.tokenHash, teacherId: actor.id, expiresAt },
      });
      const afterIssues = await count('SELECT COUNT(*) n FROM nafs_content_issues');
      const afterLimits = await count('SELECT COUNT(*) n FROM classroom_limits');
      if (baseline) {
        assert.equal(res.status, 201, `baseline expected 201 on POST /issues ${stage}/${spec.mode}, got ${res.status}: ${JSON.stringify(res.body)}`);
        assert.equal(afterIssues, beforeIssues + 1);
      } else {
        assert.equal(res.status, spec.expectedStatus, `expected ${spec.expectedStatus} on POST /issues ${stage}/${spec.mode}, got ${res.status}: ${JSON.stringify(res.body)}`);
        assert.equal(res.body.error, spec.expectedError);
        assert.equal(afterIssues, beforeIssues, `POST /issues ${stage}/${spec.mode} mutated nafs_content_issues!`);
        if (stage === 'body' || stage === 'preflight') {
          assert.equal(afterLimits, beforeLimits, `POST /issues ${stage}/${spec.mode} mutated classroom_limits!`);
        }
      }
    }
  }

  // Also verify duplicate requestId replay race at stage='body' and stage='preflight'
  for (const stage of ['body', 'preflight']) {
    const replayActor = await createTeacherSession(`replay-${stage}@example.test`);
    const replayReqId = id();
    const first = await req('/api/content-review/issues', {
      method: 'POST',
      session: replayActor,
      data: { questionId: qIds[2], category: 'display', detail: 'بلاغ أولي لاختبار إعادة التشغيل أثناء السباق.', requestId: replayReqId },
    });
    assert.equal(first.status, 201);
    const racedReplay = await req('/api/content-review/issues', {
      method: 'POST',
      session: replayActor,
      data: { questionId: qIds[2], category: 'display', detail: 'بلاغ أولي لاختبار إعادة التشغيل أثناء السباق.', requestId: replayReqId },
      race: { stage, mode: 'revoke-session', tokenHash: replayActor.tokenHash, teacherId: replayActor.id },
    });
    if (baseline) {
      assert.equal(racedReplay.status, 200);
      assert.equal(racedReplay.body.reused, true);
    } else {
      assert.equal(racedReplay.status, 401);
      assert.equal(racedReplay.body.error, 'login_required');
    }
  }

  checks.push({
    endpoint: 'POST /api/content-review/issues',
    baselinePermittedStaleWrites: baseline,
    stagesTested: ['body', 'preflight', 'write', 'replay-body', 'replay-preflight'],
    modesTested: ['revoke-session', 'rotate-csrf', 'natural-expiry'],
  });

  // 2. PUT /api/content-review/issues across body and write
  const adminModes = [
    ...issueModes,
    { mode: 'demote-admin', expectedStatus: 403, expectedError: 'owner_required' },
  ];

  for (const stage of ['body', 'write']) {
    for (const spec of adminModes) {
      const targetIssueReqId = id();
      const createdTarget = await req('/api/content-review/issues', {
        method: 'POST',
        session: teacher,
        data: { questionId: qIds[3], category: 'link', detail: `بلاغ مفتوح لاختبار تحديث الحالة (${stage}/${spec.mode}).`, requestId: targetIssueReqId },
      });
      assert.equal(createdTarget.status, 201);
      const targetReceipt = createdTarget.body.receipt;

      const actor = await createTeacherSession('admin@example.test', spec.mode === 'natural-expiry' ? 500 : 86400000);
      const expiresAt = spec.mode === 'natural-expiry' ? Date.now() + 500 : undefined;
      if (spec.mode === 'natural-expiry') {
        await db.prepare('UPDATE classroom_sessions SET expires_at=? WHERE token_hash=?').bind(expiresAt, actor.tokenHash).run();
      }
      const res = await req('/api/content-review/issues', {
        method: 'PUT',
        session: actor,
        data: { id: targetReceipt, status: 'resolved' },
        race: { stage, mode: spec.mode, tokenHash: actor.tokenHash, teacherId: actor.id, expiresAt, newEmail: 'not-admin@example.test' },
      });
      const row = await db.prepare('SELECT status FROM nafs_content_issues WHERE id=?').bind(targetReceipt).first();
      if (baseline) {
        assert.equal(res.status, 200, `baseline expected 200 on PUT /issues ${stage}/${spec.mode}, got ${res.status}: ${JSON.stringify(res.body)}`);
        assert.equal(row.status, 'resolved');
      } else {
        assert.equal(res.status, spec.expectedStatus, `expected ${spec.expectedStatus} on PUT /issues ${stage}/${spec.mode}, got ${res.status}: ${JSON.stringify(res.body)}`);
        assert.equal(res.body.error, spec.expectedError);
        assert.equal(row.status, 'open', `PUT /issues ${stage}/${spec.mode} mutated status!`);
      }
    }
  }

  checks.push({
    endpoint: 'PUT /api/content-review/issues',
    baselinePermittedStaleWrites: baseline,
    stagesTested: ['body', 'write'],
    modesTested: ['revoke-session', 'rotate-csrf', 'natural-expiry', 'demote-admin'],
  });

  // 3. PUT /api/content-review across body, preflight, and write
  let qReviewIdx = 0;
  for (const stage of ['body', 'preflight', 'write']) {
    for (const spec of adminModes) {
      const qId = qIds[(qReviewIdx++) % qIds.length];
      // Ensure clean starting row for each check
      await db.prepare('DELETE FROM nafs_content_review_events WHERE question_id=?').bind(qId).run();
      await db.prepare('DELETE FROM nafs_content_reviews WHERE question_id=?').bind(qId).run();

      const actor = await createTeacherSession('admin@example.test', spec.mode === 'natural-expiry' ? 500 : 86400000);
      const expiresAt = spec.mode === 'natural-expiry' ? Date.now() + 500 : undefined;
      if (spec.mode === 'natural-expiry') {
        await db.prepare('UPDATE classroom_sessions SET expires_at=? WHERE token_hash=?').bind(expiresAt, actor.tokenHash).run();
      }
      const beforeReviews = await count('SELECT COUNT(*) n FROM nafs_content_reviews');
      const beforeEvents = await count('SELECT COUNT(*) n FROM nafs_content_review_events');
      const res = await req('/api/content-review', {
        method: 'PUT',
        session: actor,
        data: {
          questionId: qId,
          revision: 0,
          status: 'draft',
          proposal: `مقترح مراجعة محمي (${stage}/${spec.mode})`,
          notes: 'ملاحظات اختبار سباق الجلسة للمراجعة.',
          subjectReviewer: '',
          languageReviewer: '',
          confirmSubjectReview: false,
          confirmLanguageReview: false,
          withdrawn: false,
        },
        race: { stage, mode: spec.mode, tokenHash: actor.tokenHash, teacherId: actor.id, expiresAt, newEmail: 'not-admin@example.test' },
      });
      const afterReviews = await count('SELECT COUNT(*) n FROM nafs_content_reviews');
      const afterEvents = await count('SELECT COUNT(*) n FROM nafs_content_review_events');
      if (baseline) {
        assert.equal(res.status, 200, `baseline expected 200 on PUT /content-review ${stage}/${spec.mode}, got ${res.status}: ${JSON.stringify(res.body)}`);
        assert.equal(afterReviews, beforeReviews + 1);
        assert.equal(afterEvents, beforeEvents + 1);
      } else {
        assert.equal(res.status, spec.expectedStatus, `expected ${spec.expectedStatus} on PUT /content-review ${stage}/${spec.mode}, got ${res.status}: ${JSON.stringify(res.body)}`);
        assert.equal(res.body.error, spec.expectedError);
        assert.equal(afterReviews, beforeReviews, `PUT /content-review ${stage}/${spec.mode} mutated nafs_content_reviews!`);
        assert.equal(afterEvents, beforeEvents, `PUT /content-review ${stage}/${spec.mode} mutated nafs_content_review_events!`);
      }
    }
  }

  // Split-statement batch() session revocation between statement 1 and statement 2 must fail closed
  if (!baseline) {
    const splitQ = qIds[5];
    await db.prepare('DELETE FROM nafs_content_review_events WHERE question_id=?').bind(splitQ).run();
    await db.prepare('DELETE FROM nafs_content_reviews WHERE question_id=?').bind(splitQ).run();
    const splitActor = await createTeacherSession('admin@example.test');
    const beforeSplitEvents = await count('SELECT COUNT(*) n FROM nafs_content_review_events');
    const splitRes = await req('/api/content-review', {
      method: 'PUT',
      session: splitActor,
      data: {
        questionId: splitQ,
        revision: 0,
        status: 'draft',
        proposal: 'اختبار انقسام دفعة المراجعة.',
        notes: 'ملاحظات اختبار انقسام الدفعة.',
        subjectReviewer: '',
        languageReviewer: '',
        confirmSubjectReview: false,
        confirmLanguageReview: false,
        withdrawn: false,
      },
      race: { stage: 'batch-split', mode: 'revoke-session', tokenHash: splitActor.tokenHash, teacherId: splitActor.id },
    });
    assert.equal(splitRes.status, 401, `expected 401 on batch-split expiry, got ${splitRes.status}: ${JSON.stringify(splitRes.body)}`);
    assert.equal(splitRes.body.error, 'login_required');
    assert.equal(await count('SELECT COUNT(*) n FROM nafs_content_review_events'), beforeSplitEvents);
    await db.prepare('DELETE FROM nafs_content_reviews WHERE question_id=?').bind(splitQ).run();
  }

  // Valid admin PUT /api/content-review still works cleanly post-fix
  if (!baseline) {
    const cleanQ = qIds[4];
    await db.prepare('DELETE FROM nafs_content_review_events WHERE question_id=?').bind(cleanQ).run();
    await db.prepare('DELETE FROM nafs_content_reviews WHERE question_id=?').bind(cleanQ).run();
    const okReview = await req('/api/content-review', {
      method: 'PUT',
      session: admin,
      data: {
        questionId: cleanQ,
        revision: 0,
        status: 'subject',
        proposal: 'صياغة مراجعة صالحة للاختبار بعد التحقق الذري.',
        notes: 'سبب السحب أو الملاحظة التربوية.',
        subjectReviewer: 'مراجع التخصص',
        languageReviewer: '',
        confirmSubjectReview: true,
        confirmLanguageReview: false,
        withdrawn: true,
      },
    });
    assert.equal(okReview.status, 200, JSON.stringify(okReview.body));
    assert.equal(okReview.body.revision, 1);
    assert.equal(okReview.body.withdrawn, true);
    const flags = await req('/api/content-review/flags');
    assert.equal(flags.status, 200);
    assert(flags.body.withdrawnIds.includes(cleanQ));
  }

  checks.push({
    endpoint: 'PUT /api/content-review',
    baselinePermittedStaleWrites: baseline,
    stagesTested: ['body', 'preflight', 'write'],
    modesTested: ['revoke-session', 'rotate-csrf', 'natural-expiry', 'demote-admin'],
  });

  // 4. In --built mode, also test dist/server/index.js with private-review-adapter.js
  if (built) {
    priv = await createPrivateHarness();
    const pCtxOwner = (await priv.req('/review-context', { identity: priv.owner })).body;
    const pCtxReviewer = (await priv.req('/review-context', { identity: priv.reviewer })).body;

    // Owner (admin mode) succeeds on all 3 endpoints
    const pIssue = await priv.req('/api/content-review/issues', {
      method: 'POST',
      identity: priv.owner,
      csrf: pCtxOwner.csrf,
      data: { questionId: qIds[0], category: 'wording', detail: 'بلاغ عبر المعاينة الخاصة من المالك.', requestId: id() },
    });
    assert.equal(pIssue.status, 201, JSON.stringify(pIssue.body));

    const pPutIssue = await priv.req('/api/content-review/issues', {
      method: 'PUT',
      identity: priv.owner,
      csrf: pCtxOwner.csrf,
      data: { id: pIssue.body.receipt, status: 'resolved' },
    });
    assert.equal(pPutIssue.status, 200, JSON.stringify(pPutIssue.body));

    const pPutReview = await priv.req('/api/content-review', {
      method: 'PUT',
      identity: priv.owner,
      csrf: pCtxOwner.csrf,
      data: { questionId: qIds[0], revision: 0, status: 'draft', proposal: 'تعديل في المعاينة الخاصة', notes: 'ملاحظات المعاينة الخاصة', subjectReviewer: '', languageReviewer: '', confirmSubjectReview: false, confirmLanguageReview: false, withdrawn: false },
    });
    assert.equal(pPutReview.status, 200, JSON.stringify(pPutReview.body));

    // Non-owner reviewer can submit issues, blocked on admin endpoints
    const rIssue = await priv.req('/api/content-review/issues', {
      method: 'POST',
      identity: priv.reviewer,
      csrf: pCtxReviewer.csrf,
      data: { questionId: qIds[1], category: 'display', detail: 'بلاغ من مراجع غير مالك في المعاينة الخاصة.', requestId: id() },
    });
    assert.equal(rIssue.status, 201);
    assert.equal((await priv.req('/api/content-review/issues', { method: 'PUT', identity: priv.reviewer, csrf: pCtxReviewer.csrf, data: { id: rIssue.body.receipt, status: 'resolved' } })).status, 403);
    assert.equal((await priv.req('/api/content-review', { method: 'PUT', identity: priv.reviewer, csrf: pCtxReviewer.csrf, data: { questionId: qIds[1], revision: 0, status: 'draft', proposal: 'محاولة غير مصرح بها', notes: 'ملاحظات', subjectReviewer: '', languageReviewer: '', confirmSubjectReview: false, confirmLanguageReview: false, withdrawn: false } })).status, 403);

    // Owner switched to reviewMode: 'free' loses admin mutations, regains on 'admin'
    assert.equal((await priv.req('/review-mode', { method: 'POST', identity: priv.owner, csrf: pCtxOwner.csrf, data: { mode: 'free' } })).status, 200);
    assert.equal((await priv.req('/api/content-review/issues', { method: 'PUT', identity: priv.owner, csrf: pCtxOwner.csrf, data: { id: rIssue.body.receipt, status: 'resolved' } })).status, 403);
    assert.equal((await priv.req('/api/content-review', { method: 'PUT', identity: priv.owner, csrf: pCtxOwner.csrf, data: { questionId: qIds[1], revision: 0, status: 'draft', proposal: 'محاولة في الوضع المجاني', notes: 'ملاحظات', subjectReviewer: '', languageReviewer: '', confirmSubjectReview: false, confirmLanguageReview: false, withdrawn: false } })).status, 403);
    assert.equal((await priv.req('/review-mode', { method: 'POST', identity: priv.owner, csrf: pCtxOwner.csrf, data: { mode: 'admin' } })).status, 200);
    assert.equal((await priv.req('/api/content-review/issues', { method: 'PUT', identity: priv.owner, csrf: pCtxOwner.csrf, data: { id: rIssue.body.receipt, status: 'resolved' } })).status, 200);

    // Owner raced on private-review review81_* tables
    const ownerRow = await priv.db.prepare("SELECT s.token_hash, s.teacher_id FROM review81_classroom_sessions s JOIN review81_native_accounts a ON a.teacher_id=s.teacher_id WHERE a.role='owner'").first();
    assert(ownerRow?.token_hash);

    const pReviewsBefore = (await priv.db.prepare('SELECT COUNT(*) n FROM review81_nafs_content_reviews').first()).n;
    const pEventsBefore = (await priv.db.prepare('SELECT COUNT(*) n FROM review81_nafs_content_review_events').first()).n;
    const pRaced = await priv.req('/api/content-review', {
      method: 'PUT',
      identity: priv.owner,
      csrf: pCtxOwner.csrf,
      data: { questionId: qIds[2], revision: 0, status: 'draft', proposal: 'اختبار سباق على الجداول الخاصة', notes: 'ملاحظات', subjectReviewer: '', languageReviewer: '', confirmSubjectReview: false, confirmLanguageReview: false, withdrawn: false },
      race: { stage: 'write', mode: 'revoke-session', tokenHash: ownerRow.token_hash, teacherId: ownerRow.teacher_id },
    });
    assert.equal(pRaced.status, 401, JSON.stringify(pRaced.body));
    assert.equal(pRaced.body.error, 'login_required');
    assert.equal((await priv.db.prepare('SELECT COUNT(*) n FROM review81_nafs_content_reviews').first()).n, pReviewsBefore);
    assert.equal((await priv.db.prepare('SELECT COUNT(*) n FROM review81_nafs_content_review_events').first()).n, pEventsBefore);

    // CSRF rotation & natural expiry on review81_nafs_content_issues
    await priv.req('/review-context', { identity: priv.owner });
    const pIssuesBefore = (await priv.db.prepare('SELECT COUNT(*) n FROM review81_nafs_content_issues').first()).n;
    const pOwnerSession = await priv.db.prepare("SELECT s.token_hash, s.teacher_id FROM review81_classroom_sessions s JOIN review81_native_accounts a ON a.teacher_id=s.teacher_id WHERE a.role='owner'").first();
    assert(pOwnerSession?.token_hash);
    const pIssueCsrfRace = await priv.req('/api/content-review/issues', {
      method: 'POST',
      identity: priv.owner,
      csrf: pCtxOwner.csrf,
      data: { questionId: qIds[3], category: 'other', detail: 'اختبار تدوير CSRF في المعاينة الخاصة.', requestId: id() },
      race: { stage: 'write', mode: 'rotate-csrf', tokenHash: pOwnerSession.token_hash, teacherId: pOwnerSession.teacher_id },
    });
    assert.equal(pIssueCsrfRace.status, 403, JSON.stringify(pIssueCsrfRace.body));
    assert.equal(pIssueCsrfRace.body.error, 'csrf_rejected');
    assert.equal((await priv.db.prepare('SELECT COUNT(*) n FROM review81_nafs_content_issues').first()).n, pIssuesBefore);

    checks.push({
      endpoint: 'private-review-adapter (dist/server/index.js)',
      ownerAdminOk: true,
      reviewerRestricted: true,
      reviewModeToggleEnforced: true,
      review81RaceBlocked: true,
    });
  }

  // Verify natural-expiry timing proof (3 POST /issues + 2 PUT /issues + 3 PUT /content-review = 8)
  assert(raceEvents.length >= 8, `Expected >= 8 natural-expiry race timing events, got ${raceEvents.length}`);
  for (const ev of raceEvents) {
    assert(ev.enteredAt < ev.expiresAt && ev.continuedAt > ev.expiresAt, `Invalid natural expiry timing proof: ${JSON.stringify(ev)}`);
  }

  // Verify 14 frozen module hashes + modules/content-review.js untouched + immutable built hashes
  for (const row of manifest) {
    assert.equal(hash(await fs.readFile('cloudflare/published81/modules/' + row.name)), row.sha256, 'Frozen module changed: ' + row.name);
  }
  assert.equal(hash(await fs.readFile('cloudflare/published81/modules/content-review.js')), contentReviewModuleBefore, 'modules/content-review.js modified during test');
  if (built) {
    assert.equal(hash(await fs.readFile(builtWorker)), builtCanonicalHash, 'canonical-worker.js changed during test');
    assert.equal(hash(await fs.readFile(privateWorker)), builtPrivateHash, 'dist/server/index.js changed during test');
  }

  const report = {
    passed: true,
    baselineReproduction: baseline,
    builtArtifact: built ? {
      canonicalWorker: { path: path.relative(root, builtWorker), sha256: builtCanonicalHash },
      privateWorker: { path: path.relative(root, privateWorker), sha256: builtPrivateHash },
      sourcePatchesAppliedByTest: false,
    } : null,
    originalModulesPreserved: manifest.length,
    contentReviewModuleUntouched: true,
    checks,
    raceEvents,
    limits: [
      built ? 'Built canonical & private workers with isolated D1; synthetic local fixture sessions only.' : 'Isolated content-review module and D1; synthetic local fixture sessions only.',
      'No live Google, physical device, hosted identity, or production data is used.',
    ],
  };

  await fs.mkdir(path.dirname(output), { recursive: true });
  await fs.writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ passed: true, baselineReproduction: baseline, built, checks: checks.length, raceEvents: raceEvents.length, output }));
} catch (error) {
  await fs.mkdir(path.dirname(output), { recursive: true });
  await fs.writeFile(output, JSON.stringify({
    passed: false,
    baselineReproduction: baseline,
    builtArtifact: built ? { path: path.relative(root, builtWorker), sha256: builtCanonicalHash, sourcePatchesAppliedByTest: false } : null,
    checks,
    raceEvents,
    error: String(error.stack || error),
  }, null, 2) + '\n');
  throw error;
} finally {
  if (priv) await priv.mf.dispose();
  if (canonical) await canonical.mf.dispose();
}
