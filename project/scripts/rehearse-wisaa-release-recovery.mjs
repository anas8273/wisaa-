// Local V12 upgrade, schema compatibility, SQLite recovery, export-failure,
// performance and entitlement rehearsal. This is not hosted release acceptance.
// Runs entirely locally on isolated SQLite + Miniflare D1 against the real built Worker
// (dist/public-draft/worker.js) and real packaged assets (dist/public-draft/assets/).
// Saves machine receipt: docs/wisaa/evidence/v8-review/release-recovery-rehearsal.json
import assert from 'node:assert/strict';
import {createHash, randomBytes} from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import zlib from 'node:zlib';
import {Miniflare} from 'miniflare';
import {runWorkflow} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';

const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'docs/wisaa/evidence/v8-review');
const receiptPath = path.join(outDir, 'release-recovery-rehearsal.json');
const workerPath = path.join(root, 'dist/public-draft/worker.js');
const assetsRoot = path.join(root, 'dist/public-draft/assets');
const migrationsDir = path.join(root, 'cloudflare/migrations');
const drizzleDir = path.join(root, 'drizzle');
const workerGzip9Budget = 2.75 * 1024 * 1024;
const expectedLatestMigration = '0025_wisaa_auth_admin_rights.sql';
const v10Tables = ['wisaa_library_versions', 'wisaa_library_shares', 'wisaa_learning_sources', 'wisaa_exam_recovery', 'wisaa_exam_recovery_attempts'];
const v12Tables = ['wisaa_library_bundles','wisaa_sources','wisaa_source_versions','wisaa_source_reviews'];
const populatedDurableTables=[...v10Tables,...v12Tables];
const durableTables = [...populatedDurableTables, 'wisaa_exam_access', 'wisaa_content_operations'];
const activeRuntimes = new Set();

const sha256 = buf => createHash('sha256').update(buf).digest('hex');
function durableStateSnapshot(db) {
  return Object.fromEntries(durableTables.map(table => {
    const rows = db.prepare(`SELECT * FROM ${table} ORDER BY 1, 2`).all();
    return [table, {rows: rows.length, sha256: sha256(JSON.stringify(rows))}];
  }));
}
const ORIGIN = 'https://wisaa-rc-rehearsal.test';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg', '.webm': 'audio/webm', '.wav': 'audio/wav',
};

async function createAssetBinding(baseDir) {
  return async request => {
    const u = new URL(request.url);
    const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
    const file = path.resolve(baseDir, rel);
    if (!file.startsWith(baseDir + path.sep)) return new Response('Not found', {status: 404});
    try {
      const data = await fs.readFile(file);
      const ext = path.extname(file).toLowerCase();
      return new Response(request.method === 'HEAD' ? null : data, {
        status: 200,
        headers: {'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': String(data.length)},
      });
    } catch {
      return new Response('Not found', {status: 404});
    }
  };
}

async function createWorkerHarness({d1PersistDir, extraBindings = {}} = {}) {
  const assetHandler = await createAssetBinding(assetsRoot);
  const mf = new Miniflare({
    modules: [{type:'ESModule',path:workerPath}],
    compatibilityDate: '2026-05-22',
    compatibilityFlags: ['nodejs_compat'],
    host: '127.0.0.1',
    port: 0,
    cf: false,
    telemetry: {enabled: false},
    outboundService: async () => new Response('Local rehearsal does not access external services', {status: 503}),
    d1Databases: {DB: 'wisaa-rc-rehearsal-db'},
    d1Persist: d1PersistDir || false,
    bindings: {
      CLASSROOM_ENABLED: '1',
      CLASSROOM_ORIGIN: ORIGIN,
      CLASSROOM_PLANS_ENABLED: '1',
      CLASSROOM_SCHOOL_ENABLED: '1',
      CLASSROOM_FAMILY_ENABLED: '1',
      GOOGLE_CLIENT_ID: 'fixture-only',
      GOOGLE_CLIENT_SECRET: 'fixture-only',
      CLASSROOM_ADMIN_EMAIL: 'admin@rehearsal.test',
      WISAA_TEST_CLOCK: '1',
      WISAA_AI_LIMIT_FREE: '2',
      WISAA_AI_LIMIT_TEACHER: '5',
      WISAA_AI_LIMIT_SCHOOL: '10',
      WISAA_AI_LIMIT_EXPIRED: '0',
      ...extraBindings,
    },
    serviceBindings: {
      ASSETS: assetHandler,
    },
  });
  activeRuntimes.add(mf);
  const db = await mf.getD1Database('DB');
  return {mf, db};
}

async function findSqliteFile(dir) {
  const entries = await fs.readdir(dir, {withFileTypes: true});
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      const hit = await findSqliteFile(full);
      if (hit) return hit;
    } else if (e.isFile() && e.name.endsWith('.sqlite')) {
      return full;
    }
  }
  return null;
}

async function seedSession(db, {id, email, name, schoolId = null, role = 'teacher', admin = false}) {
  const now = Date.now();
  await db.prepare('INSERT OR IGNORE INTO classroom_teachers (id, google_sub, email, name, school, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, 'sub-' + id, email, name, 'مدرسة التمرين الأولى', now).run();
  if (schoolId) {
    await db.prepare('INSERT OR IGNORE INTO nafs_schools (id, name, created_by, created_at) VALUES (?, ?, ?, ?)')
      .bind(schoolId, 'مدرسة التمرين الأولى', id, now).run();
    await db.prepare('INSERT OR REPLACE INTO nafs_school_members (teacher_id, school_id, role, active, consented_at, auto_share) VALUES (?, ?, ?, 1, ?, 1)')
      .bind(id, schoolId, role, now).run();
  }
  const token = randomBytes(32).toString('hex');
  const csrf = randomBytes(32).toString('hex');
  await db.prepare('INSERT INTO classroom_sessions (token_hash, teacher_id, csrf, expires_at) VALUES (?, ?, ?, ?)')
    .bind(sha256(token), id, csrf, now + 4 * 3600 * 1000).run();
  return {id, email, name, schoolId, role, admin, token, csrf};
}

async function apiCall(mf, p, {method = 'GET', session = null, schoolId = null, body = undefined, headers = {}} = {}) {
  const h = {
    Origin: ORIGIN,
    'Sec-Fetch-Site': 'same-origin',
    ...(session ? {Cookie: `__Host-nafs_teacher=${session.token}`, 'X-CSRF-Token': session.csrf} : {}),
    ...(schoolId ? {'X-Wisaa-School': schoolId} : {}),
    ...(body !== undefined ? {'Content-Type': 'application/json'} : {}),
    ...headers,
  };
  return mf.dispatchFetch(ORIGIN + p, {
    method,
    headers: h,
    redirect: 'manual',
    ...(body !== undefined ? {body: typeof body === 'string' ? body : JSON.stringify(body)} : {}),
  });
}

await fs.mkdir(outDir, {recursive: true});
const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'wisaa-rc-rehearsal-'));
const checks = [];
const record = (id, title, data) => { checks.push({id, title, ok: true, ...data}); console.log('PASS', id, title); };

try {
  // =========================================================================
  // 0. Build Identity & Frozen Checksum Baseline
  // =========================================================================
  const workerBuf = await fs.readFile(workerPath);
  const workerGzDef = zlib.gzipSync(workerBuf);
  const workerGzMax = zlib.gzipSync(workerBuf, {level: 9});
  const modManifest = JSON.parse(await fs.readFile(path.join(root, 'cloudflare/published81/module-manifest.json'), 'utf8'));
  assert.equal(modManifest.length, 14, 'Expected exactly 14 frozen baseline modules');
  let frozenOk = 0;
  for (const row of modManifest) {
    const act = sha256(await fs.readFile(path.join(root, 'cloudflare/published81/modules', row.name)));
    assert.equal(act, row.sha256, `Frozen module mismatch: ${row.name}`);
    frozenOk++;
  }
  const mp3Files = (await fs.readdir(path.join(assetsRoot, 'wisaa-audio'))).filter(x => x.endsWith('.mp3')).sort();
  assert.equal(mp3Files.length, 12, 'Expected 12 static MP3 files in dist/public-draft/assets/wisaa-audio');
  assert.ok(workerGzMax.length <= workerGzip9Budget, `Worker gzip-9 exceeds 2.75 MiB budget: ${workerGzMax.length}`);
  const buildIdentity = {
    workerRawBytes: workerBuf.length,
    workerRawMiB: +(workerBuf.length / 1048576).toFixed(4),
    workerGzipDefaultBytes: workerGzDef.length,
    workerGzipDefaultMiB: +(workerGzDef.length / 1048576).toFixed(4),
    workerGzipMaxMiB: +(workerGzMax.length / 1048576).toFixed(4),
    workerGzip9Bytes: workerGzMax.length,
    workerGzip9BudgetBytes: workerGzip9Budget,
    workerGzip9RemainingBytes: workerGzip9Budget - workerGzMax.length,
    workerSha256: sha256(workerBuf),
    frozenModulesPreserved: frozenOk,
    staticAudioMp3Count: mp3Files.length,
  };
  record('REL-00', 'Build identity, gzip-9 budget (<=2.75 MiB), 14 frozen modules & 12 static MP3s', buildIdentity);

  // =========================================================================
  // 1. Fresh Install Rehearsal (Production 0001..0025 + Review81 0000..0016)
  // =========================================================================
  const tFresh0 = Date.now();
  const baseSchema = JSON.parse(await fs.readFile(path.join(root, 'cloudflare/published81/schema-metadata.json'), 'utf8'));
  const prodFiles = (await fs.readdir(migrationsDir)).filter(f => /^\d{4}_.*\.sql$/.test(f)).sort();
  assert.deepEqual(prodFiles.map(file => Number(file.slice(0, 4))), Array.from({length: 25}, (_, i) => i + 1), 'Production migration sequence must be complete through 0025');
  assert.equal(prodFiles.at(-1), expectedLatestMigration);
  const prodSql = new Map(await Promise.all(prodFiles.map(async f => [f, await fs.readFile(path.join(migrationsDir, f), 'utf8')])));
  const freshDb = new DatabaseSync(':memory:');
  freshDb.exec('PRAGMA foreign_keys=ON');
  for (const type of ['table', 'index', 'trigger', 'view']) {
    for (const row of baseSchema.result[0].results.filter(r => r.type === type && r.sql && !/^(sqlite_|_cf_)/.test(r.name))) {
      freshDb.exec(row.sql);
    }
  }
  for (const f of prodFiles) freshDb.exec(prodSql.get(f));
  // Idempotent replay check
  for (const f of prodFiles) freshDb.exec(prodSql.get(f));
  assert.deepEqual(freshDb.prepare('PRAGMA foreign_key_check').all(), []);
  assert.equal(freshDb.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  const prodTables = freshDb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(r => r.name);
  for (const table of durableTables) assert.ok(prodTables.includes(table), `Fresh production schema missing ${table}`);
  freshDb.close();

  const revFiles = (await fs.readdir(drizzleDir)).filter(f => /^\d{4}_.*\.sql$/.test(f)).sort();
  assert.deepEqual(revFiles.map(file => Number(file.slice(0, 4))), Array.from({length: 17}, (_, i) => i), 'Review schema must include additive migrations through 0016');
  const revDb = new DatabaseSync(':memory:');
  revDb.exec('PRAGMA foreign_keys=ON');
  for (const f of revFiles) revDb.exec(await fs.readFile(path.join(drizzleDir, f), 'utf8'));
  assert.deepEqual(revDb.prepare('PRAGMA foreign_key_check').all(), []);
  assert.equal(revDb.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  const revTables = revDb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(r => r.name);
  for (const table of durableTables) assert.ok(revTables.includes('review81_' + table), `Fresh review schema missing ${table}`);
  revDb.close();

  record('REL-01', `Fresh install of ${prodFiles.length} production + ${revFiles.length} review81 migrations; production replay is idempotent`, {
    durationMs: Date.now() - tFresh0,
    productionMigrations: prodFiles.length,
    productionTableCount: prodTables.length,
    review81Migrations: revFiles.length,
    review81TableCount: revTables.length,
    latestProdMigration: prodFiles.at(-1),
    latestReview81Migration: revFiles.at(-1),
    productionMigrationFiles: prodFiles,
    productionReplayChecked: true,
    review81ReplayChecked: false,
    currentDurableTablesChecked: durableTables,
  });

  // =========================================================================
  // 2. Populated Upgrade Rehearsal (Pre-Wisaa DB -> Forward Migrations -> Live RC Worker)
  // =========================================================================
  const tUpg0 = Date.now();
  const d1Dir = path.join(tempRoot, 'd1-live');
  await fs.mkdir(d1Dir, {recursive: true});

  // Boot Miniflare once to initialize the D1 sqlite file path, then populate pre-Wisaa Nafes state (0001..0011)
  let harness = await createWorkerHarness({d1PersistDir: d1Dir});
  await harness.db.prepare('SELECT 1').first();
  await harness.mf.dispose();

  const sqliteFile = await findSqliteFile(d1Dir);
  assert.ok(sqliteFile, 'Could not locate Miniflare persisted D1 SQLite file');

  // Seed legacy pre-Wisaa Nafes baseline (base schema + migrations 0001..0011 + realistic legacy data)
  const preDb = new DatabaseSync(sqliteFile);
  preDb.exec('PRAGMA foreign_keys=ON');
  for (const type of ['table', 'index', 'trigger', 'view']) {
    for (const row of baseSchema.result[0].results.filter(r => r.type === type && r.sql && !/^(sqlite_|_cf_)/.test(r.name))) {
      preDb.exec(row.sql);
    }
  }
  for (const f of prodFiles.filter(name => name < '0012_')) preDb.exec(prodSql.get(f));
  const T1_ID = '11111111111111111111111111111111';
  const D1_ID = '22222222222222222222222222222222';
  const TENT_ID = '33333333333333333333333333333333';
  const nowSeed = Date.now();
  preDb.exec(`
    INSERT INTO classroom_teachers (id, google_sub, email, name, school, created_at) VALUES
      ('${T1_ID}', 'sub-t-upg-1', 'teacher1@rehearsal.test', 'المعلمة سارة الترقية', 'مدرسة التمرين الأولى', ${nowSeed}),
      ('${D1_ID}', 'sub-d-upg-1', 'director1@rehearsal.test', 'القائد فهد الترقية', 'مدرسة التمرين الأولى', ${nowSeed});
    INSERT INTO classroom_access (email, expires_at, granted_by, updated_at) VALUES
      ('teacher:${T1_ID}', ${nowSeed + 30 * 86400000}, 'admin', ${nowSeed});
    INSERT INTO nafs_schools (id, name, created_by, created_at) VALUES
      ('sch-upg-1', 'مدرسة التمرين الأولى', '${D1_ID}', ${nowSeed});
    INSERT INTO nafs_school_members (teacher_id, school_id, role, active, consented_at, auto_share) VALUES
      ('${D1_ID}', 'sch-upg-1', 'principal', 1, ${nowSeed}, 1),
      ('${T1_ID}', 'sch-upg-1', 'teacher', 1, ${nowSeed}, 1);
    INSERT INTO classroom_assignments (id, teacher_id, share_code, title, class_name, grade, subject, kind, snapshot, created_at) VALUES
      ('asg-legacy-1', '${T1_ID}', 'legacyshare000000000000000000001', 'تكليف نافس قبل الترقية', 'سادس أ', 'g6', 'math', 'test', '{"questions":["q1","q2"]}', ${nowSeed});
  `);
  const preCounts = {
    teachers: preDb.prepare('SELECT COUNT(*) c FROM classroom_teachers').get().c,
    schools: preDb.prepare('SELECT COUNT(*) c FROM nafs_schools').get().c,
    members: preDb.prepare('SELECT COUNT(*) c FROM nafs_school_members').get().c,
    assignments: preDb.prepare('SELECT COUNT(*) c FROM classroom_assignments').get().c,
  };
  const preUpgradeBackup = path.join(tempRoot, 'pre-upgrade.sqlite');
  preDb.prepare('VACUUM INTO ?').run(preUpgradeBackup);

  // The deliberate legacy baseline ends at 0011. Upgrade it through current migrations (0012..0024).
  for (const f of prodFiles.filter(name => name >= '0012_')) preDb.exec(prodSql.get(f));
  assert.deepEqual(preDb.prepare('PRAGMA foreign_key_check').all(), []);
  assert.equal(preDb.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  const postUpgradeLegacyCounts = {
    teachers: preDb.prepare('SELECT COUNT(*) c FROM classroom_teachers').get().c,
    schools: preDb.prepare('SELECT COUNT(*) c FROM nafs_schools').get().c,
    members: preDb.prepare('SELECT COUNT(*) c FROM nafs_school_members').get().c,
    assignments: preDb.prepare('SELECT COUNT(*) c FROM classroom_assignments').get().c,
  };
  assert.deepEqual(postUpgradeLegacyCounts, preCounts, 'Legacy row counts must be 100% preserved across forward upgrade');
  preDb.close();

  // Boot real built Wisaa RC Worker over the upgraded persisted D1
  harness = await createWorkerHarness({d1PersistDir: d1Dir});
  const teacher1 = await seedSession(harness.db, {id: T1_ID, email: 'teacher1@rehearsal.test', name: 'المعلمة سارة الترقية', schoolId: 'sch-upg-1', role: 'teacher'});
  const director1 = await seedSession(harness.db, {id: D1_ID, email: 'director1@rehearsal.test', name: 'القائد فهد الترقية', schoolId: 'sch-upg-1', role: 'principal'});
  const planSeedNow = Date.now();
  await harness.db.prepare('INSERT OR REPLACE INTO classroom_plans (scope_type, scope_id, starts_at, expires_at, seats, revision, cancel_at) VALUES (?, ?, ?, ?, ?, ?, NULL)')
    .bind('school', 'sch-upg-1', planSeedNow - 3600000, planSeedNow + 60 * 86400000, 30, 1).run();
  const meProbe = await apiCall(harness.mf, '/api/classroom/me', {session: teacher1});
  assert.equal(meProbe.status, 200, '/api/classroom/me probe failed: ' + meProbe.status + ' ' + await meProbe.text());

  // Create Wisaa assessment + student attempt + approved report
  const createAsmtRes = await apiCall(harness.mf, '/api/wisaa/assessments', {
    method: 'POST', session: teacher1, schoolId: 'sch-upg-1',
    body: {
      title: 'اختبار الكسور — تمرين الترقية',
      trackId: 'general-ed',
      subject: 'رياضيات',
      grade: 'الصف السادس',
      status: 'assigned',
      formCount: 2,
      questions: [
        {id: 'qu1', type: 'mcq', stem: 'ما ناتج 1/2 + 1/4؟', options: ['3/4', '2/6', '1/3', '1/8'], answerKey: 0, points: 2, skillId: 'جمع الكسور'},
        {id: 'qu2', type: 'mcq', stem: 'ما ناتج 3 × 4؟', options: ['7', '12', '14', '9'], answerKey: 1, points: 2, skillId: 'الضرب'},
      ],
    },
  });
  assert.equal(createAsmtRes.status, 201, 'Assessment creation failed: ' + await createAsmtRes.clone().text());
  const asmt = (await createAsmtRes.json()).assessment;
  const student = {studentName: 'نورة القحطاني', studentRef: 'STU-UPG-1'};
  const startRes = await apiCall(harness.mf, `/api/wisaa/assessments/join/${asmt.shareCode}/start`, {
    method: 'POST', body: student,
  });
  assert.equal(startRes.status, 200, 'Student session start failed: ' + await startRes.clone().text());
  const studentCookie = startRes.headers.get('Set-Cookie')?.split(';')[0];
  assert.ok(studentCookie, 'Session start must issue an ownership cookie');
  const started = await startRes.json();
  const subRes = await apiCall(harness.mf, `/api/wisaa/assessments/join/${asmt.shareCode}/submit`, {
    method: 'POST',
    headers: {Cookie: studentCookie},
    body: {...student, studentKey: started.studentKey, answers: {qu1: 0, qu2: 1}},
  });
  assert.equal(subRes.status, 201, 'Student submission failed: ' + await subRes.clone().text());
  const subData = await subRes.json();

  // Create & approve a school report
  const repCreate = await apiCall(harness.mf, '/api/wisaa/reports', {
    method: 'POST', session: teacher1, schoolId: 'sch-upg-1',
    body: {
      title: 'تقرير متابعة الترقية المعتمد',
      family: 'learning_outcomes',
      entryMode: 'prompt',
      facts: 'اجتازت الطالبة نورة القحطاني اختبار الكسور في تمرين الترقية بنسبة إتقان 100% (4 من 4).',
      sections: [{id: 'summary', heading: 'ملخص الأداء', body: 'اجتازت الطالبة نورة القحطاني اختبار الكسور بنسبة 100%.'}],
    },
  });
  assert.equal(repCreate.status, 201, 'Report create failed: ' + await repCreate.clone().text());
  const repId = (await repCreate.json()).report.id;
  const submitRep = await apiCall(harness.mf, `/api/wisaa/reports/${repId}/transition`, {
    method: 'POST', session: teacher1, schoolId: 'sch-upg-1',
    body: {action: 'submit'},
  });
  assert.equal(submitRep.status, 200, 'Report submit for review failed: ' + await submitRep.clone().text());
  const approveRep = await apiCall(harness.mf, `/api/wisaa/reports/${repId}/transition`, {
    method: 'POST', session: director1, schoolId: 'sch-upg-1',
    body: {action: 'approve', expectedVersion: 1, note: 'اعتماد تمرين الترقية'},
  });
  assert.equal(approveRep.status, 200, 'Report director approval failed: ' + await approveRep.clone().text());

  // Reopen DOCX export & real static audio clips
  const docxRes = await apiCall(harness.mf, `/api/wisaa/reports/${repId}/export.docx?school=sch-upg-1`, {session: teacher1, schoolId: 'sch-upg-1'});
  assert.equal(docxRes.status, 200, 'Approved report DOCX export failed');
  const docxBytes = new Uint8Array(await docxRes.arrayBuffer());
  assert.equal(docxBytes[0], 0x50);
  assert.equal(docxBytes[1], 0x4b);

  const audioRmRes = await apiCall(harness.mf, '/api/wisaa/audio/clip/init-rm-open');
  assert.equal(audioRmRes.status, 200, 'init-rm-open MP3 must return 200');
  assert.ok((audioRmRes.headers.get('content-type') || '').includes('audio/mpeg'));
  const audioRmBytes = (await audioRmRes.arrayBuffer()).byteLength;
  assert.ok(audioRmBytes > 30000);

  const audioStepRes = await apiCall(harness.mf, '/api/wisaa/audio/clip/step-listen-1');
  assert.equal(audioStepRes.status, 200, 'step-listen-1 MP3 must return 200');
  assert.ok((audioStepRes.headers.get('content-type') || '').includes('audio/mpeg'));

  record('REL-02', 'Populated upgrade preserves legacy data, reopens attempt/approved report/DOCX & 200 audio/mpeg', {
    durationMs: Date.now() - tUpg0,
    legacyCountsBefore: preCounts,
    legacyCountsAfter: postUpgradeLegacyCounts,
    sourceMigration: '0011_school_portfolio.sql',
    targetMigration: prodFiles.at(-1),
    forwardMigrationCount: prodFiles.filter(name => name >= '0012_').length,
    assessmentId: asmt.id,
    submissionScore: subData.submission?.earned ?? subData.earned ?? null,
    studentOwnershipCookieUsed: true,
    approvedReportId: repId,
    approvedDocxBytes: docxBytes.length,
    approvedDocxSha256: sha256(docxBytes),
    audioClipInitRmOpenBytes: audioRmBytes,
    audioClipStepListen1Status: audioStepRes.status,
  });

  // Flush D1 before taking pre-corruption binary backup snapshot
  await harness.mf.dispose();

  // =========================================================================
  // 3A. Application Rollback Rehearsal (Non-Destructive Additive Compatibility)
  // =========================================================================
  const tAppRb0 = Date.now();
  const rcBackupPath = path.join(tempRoot, 'rc-populated-backup.sqlite');
  const liveSnapDb = new DatabaseSync(sqliteFile);
  // Schema-only sentinels exercise byte-exact persistence for every newly added table.
  // They are synthetic storage fixtures, not publication, learning, or recovery API acceptance.
  liveSnapDb.prepare('INSERT INTO wisaa_library_versions (item_id,version,scope_id,owner_id,snapshot_json,change_reason,created_at) VALUES (?,?,?,?,?,?,?)').run('storage-fixture-item',1,'t:'+T1_ID,T1_ID,JSON.stringify({fixture:true,questions:[{type:'short_answer',stem:'سؤال تخزين اصطناعي',answerKey:'اختبار'}]}),'synthetic storage recovery fixture',nowSeed);
  liveSnapDb.prepare('INSERT INTO wisaa_library_shares (id,item_id,item_version,scope_id,owner_id,token_hash,expires_at,revoked_at,created_at) VALUES (?,?,?,?,?,?,?,?,?)').run('storage-fixture-share','storage-fixture-item',1,'t:'+T1_ID,T1_ID,sha256('synthetic-storage-share'),nowSeed+86400000,null,nowSeed);
  liveSnapDb.prepare('INSERT INTO wisaa_learning_sources (id,learner_id,source_kind,source_id,source_item_id,source_version,question_json,created_at) VALUES (?,?,?,?,?,?,?,?)').run('storage-fixture-question','storage-fixture-learner','community','storage-fixture-item','synthetic-addition','1',JSON.stringify({fixture:true,stem:'سؤال تعلم اصطناعي',answerKey:'اختبار'}),nowSeed);
  liveSnapDb.prepare('INSERT INTO wisaa_exam_recovery (assessment_id,student_key,code_hash,issued_by,reason,created_at,expires_at,consumed_at,redeemed_token_hash) VALUES (?,?,?,?,?,?,?,?,?)').run(asmt.id,started.studentKey,sha256('synthetic-consumed-recovery'),T1_ID,'synthetic consumed storage fixture',nowSeed,nowSeed+600000,nowSeed+1,sha256('synthetic-redeemed-token'));
  liveSnapDb.prepare('INSERT INTO wisaa_exam_recovery_attempts (assessment_id,requester_hash,window_start,attempts) VALUES (?,?,?,?)').run(asmt.id,sha256('synthetic-requester'),nowSeed,2);
  liveSnapDb.prepare('INSERT INTO wisaa_library_bundles VALUES (?,?,?,?,?,?,?,?,?,?)').run('storage-fixture-bundle','storage-fixture-item',1,'t:'+T1_ID,T1_ID,sha256('synthetic-bundle-token'),JSON.stringify({fixture:true,version:1,resources:[{id:'r1',title:'مورد اصطناعي'}]}),nowSeed+86400000,null,nowSeed);
  liveSnapDb.prepare('INSERT INTO wisaa_sources VALUES (?,?,?,?,?,?,?,?,?)').run('storage-fixture-source','t:'+T1_ID,T1_ID,1,'approved',null,null,nowSeed,nowSeed);
  liveSnapDb.prepare('INSERT INTO wisaa_source_versions VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run('storage-fixture-source',1,'مرجع تخزين اصطناعي','original','','2026-12-25','original','تأليف تجريبي أصلي',null,'نص تعليمي اصطناعي لفحص الاستعادة فقط',sha256('source-text-fixture'),sha256('source-snapshot-fixture'),JSON.stringify([{id:'c1',start:0,end:40}]),nowSeed);
  liveSnapDb.prepare('INSERT INTO wisaa_source_reviews VALUES (?,?,?,?,?)').run('storage-fixture-source',1,T1_ID,'اعتماد اصطناعي لفحص التخزين فقط',nowSeed);
  const preDurableState = durableStateSnapshot(liveSnapDb);
  for (const table of populatedDurableTables) assert.equal(preDurableState[table].rows, 1, `Missing populated ${table} storage fixture`);
  liveSnapDb.prepare('VACUUM INTO ?').run(rcBackupPath);
  const preCorruptionCounts = {
    classroom_teachers: liveSnapDb.prepare('SELECT COUNT(*) c FROM classroom_teachers').get().c,
    classroom_assignments: liveSnapDb.prepare('SELECT COUNT(*) c FROM classroom_assignments').get().c,
    wisaa_reports: liveSnapDb.prepare('SELECT COUNT(*) c FROM wisaa_reports').get().c,
    wisaa_assessment_submissions: liveSnapDb.prepare('SELECT COUNT(*) c FROM wisaa_assessment_submissions').get().c,
    wisaa_report_versions: liveSnapDb.prepare('SELECT COUNT(*) c FROM wisaa_report_versions').get().c,
  };
  const preReportRowHash = sha256(JSON.stringify(liveSnapDb.prepare('SELECT id, title, approval_status, approved_version FROM wisaa_reports ORDER BY id').all()));
  liveSnapDb.close();

  // Test application rollback on a copy: rollback-activation-account-binding.sql + legacy Nafes queries succeed while Wisaa tables stay dormant
  const appRbCopy = path.join(tempRoot, 'app-rollback-test.sqlite');
  await fs.copyFile(rcBackupPath, appRbCopy);
  const rbDb = new DatabaseSync(appRbCopy);
  const reverseSql = await fs.readFile(path.join(migrationsDir, 'rollback/rollback-activation-account-binding.sql'), 'utf8');
  rbDb.exec('BEGIN');
  rbDb.exec(reverseSql);
  rbDb.exec('COMMIT');
  const legacyCheck = rbDb.prepare('SELECT a.id, t.email FROM classroom_assignments a JOIN classroom_teachers t ON t.id=a.teacher_id').all();
  assert.equal(legacyCheck.length, 1);
  assert.equal(rbDb.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  assert.deepEqual(rbDb.prepare('PRAGMA foreign_key_check').all(), []);
  // Wisaa tables remain intact & dormant if app rolls back to pre-Wisaa Worker
  assert.equal(rbDb.prepare('SELECT COUNT(*) c FROM wisaa_reports').get().c, preCorruptionCounts.wisaa_reports);
  assert.deepEqual(durableStateSnapshot(rbDb), preDurableState, 'Rollback SQL must preserve current durable state exactly');
  rbDb.close();
  record('REL-03A', 'Local legacy-query compatibility after rollback SQL on a disposable copy', {
    rtoMs: Date.now() - tAppRb0,
    legacyAssignmentsReadable: legacyCheck.length,
    wisaaReportsDormantPreserved: preCorruptionCounts.wisaa_reports,
    durableStatePreserved: preDurableState,
    dataLoss: 0,
    previousWorkerBinaryExecuted: false,
    hostedRollbackChecked: false,
  });

  // =========================================================================
  // 3B. D1 Backup/Restore Recovery Rehearsal (Simulated Corruption -> Restore -> Exact RTO & 0 Data Loss)
  // =========================================================================
  // Inject catastrophic corruption into live sqliteFile
  const corruptDb = new DatabaseSync(sqliteFile);
  corruptDb.exec('DELETE FROM wisaa_reports; DELETE FROM wisaa_assessment_submissions;');
  for (const table of populatedDurableTables) corruptDb.exec(`DELETE FROM ${table}`);
  assert.equal(corruptDb.prepare('SELECT COUNT(*) c FROM wisaa_reports').get().c, 0);
  assert.equal(corruptDb.prepare('SELECT COUNT(*) c FROM wisaa_assessment_submissions').get().c, 0);
  corruptDb.close();

  // Measure real RTO: restore from rcBackupPath + boot Worker + verify every row & reopen DOCX
  const tRestore0 = Date.now();
  for (const suffix of ['', '-wal', '-shm']) {
    await fs.rm(sqliteFile + suffix, {force: true}).catch(() => {});
  }
  await fs.copyFile(rcBackupPath, sqliteFile);
  const restoredCheckDb = new DatabaseSync(sqliteFile, {readOnly: true});
  const postRestoreCounts = {
    classroom_teachers: restoredCheckDb.prepare('SELECT COUNT(*) c FROM classroom_teachers').get().c,
    classroom_assignments: restoredCheckDb.prepare('SELECT COUNT(*) c FROM classroom_assignments').get().c,
    wisaa_reports: restoredCheckDb.prepare('SELECT COUNT(*) c FROM wisaa_reports').get().c,
    wisaa_assessment_submissions: restoredCheckDb.prepare('SELECT COUNT(*) c FROM wisaa_assessment_submissions').get().c,
    wisaa_report_versions: restoredCheckDb.prepare('SELECT COUNT(*) c FROM wisaa_report_versions').get().c,
  };
  const postReportRowHash = sha256(JSON.stringify(restoredCheckDb.prepare('SELECT id, title, approval_status, approved_version FROM wisaa_reports ORDER BY id').all()));
  const postDurableState = durableStateSnapshot(restoredCheckDb);
  assert.equal(restoredCheckDb.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  restoredCheckDb.close();
  assert.deepEqual(postRestoreCounts, preCorruptionCounts, 'Restored row counts must match pre-corruption snapshot');
  assert.equal(postReportRowHash, preReportRowHash, 'Restored report rows hash mismatch');
  assert.deepEqual(postDurableState, preDurableState, 'Restored library versions/shares, learning sources, credentials, operations and recovery rows must match exactly');

  harness = await createWorkerHarness({d1PersistDir: d1Dir});
  const restoredDocxRes = await apiCall(harness.mf, `/api/wisaa/reports/${repId}/export.docx?school=sch-upg-1`, {session: teacher1, schoolId: 'sch-upg-1'});
  assert.equal(restoredDocxRes.status, 200);
  const restoredDocxBytes = new Uint8Array(await restoredDocxRes.arrayBuffer());
  assert.equal(restoredDocxBytes[0], 0x50);
  assert.equal(restoredDocxBytes[1], 0x4b);
  const rtoMs = Date.now() - tRestore0;
  record('REL-03B', 'D1 backup/restore recovery from simulated corruption (0 data loss, exact RTO)', {
    durableStatePreserved: postDurableState,
    rtoMs,
    dataLoss: 0,
    countsBeforeCorruption: preCorruptionCounts,
    countsAfterRestore: postRestoreCounts,
    reopenedApprovedDocxBytes: restoredDocxBytes.length,
    hostedNote: 'Local SQLite binary VACUUM/restore verified; hosted Cloudflare D1 Time Travel (--bookmark/--timestamp) remains external hosted verification.',
  });
  await harness.mf.dispose();

  // =========================================================================
  // 4. Controlled Export/Workflow Failure -> Visible in Support Log -> Retry -> Exactly 1 File
  // =========================================================================
  const tFail0 = Date.now();
  let failOnCall = true;
  let aiCalls = 0;
  harness = await createWorkerHarness({d1PersistDir: d1Dir});
  const actorT1 = {
    teacherId: teacher1.id, name: teacher1.name, email: teacher1.email,
    scopeId: 'school:sch-upg-1', schoolId: 'sch-upg-1', role: 'teacher', admin: false,
    account: {sessionHash: sha256(teacher1.token)},
  };
  const flakyEnv = {
    WISAA_AI_LIMIT_TEACHER: '50',
    AI: {
      async run(_model, _opts) {
        aiCalls++;
        if (failOnCall && aiCalls === 2) {
          const err = new Error('simulated provider timeout 504');
          err.code = 'simulated_provider_timeout_504';
          throw err;
        }
        return {
          response: {
            title: `مسودة خطوة ${aiCalls}`,
            objective: 'هدف تعليمي عملي قابل للقياس في الكسور.',
            steps: ['بند عملي أول للتدريب', 'بند عملي ثانٍ للتحقق'],
            checkQuestion: 'سؤال تحقق مستقل',
          },
        };
      },
    },
  };
  const opId = 'op-recovery-rehearsal-01';
  const wfPayload = {
    operationId: opId,
    prompt: 'جهّز حزمة درس الكسور وتقرير المتابعة للفصل السادس أ',
    grade: 'سادس ابتدائي',
    subject: 'الرياضيات',
    skill: 'جمع الكسور المتشابهة',
    evidenceText: 'متوسط الفصل 62% مع تعثر في توحيد المقامات',
  };
  // Attempt 1: controlled failure mid-workflow against real persisted D1
  const firstBody = await runWorkflow(harness.db, flakyEnv, actorT1, wfPayload, Date.now());
  assert.equal(firstBody.status, 'partial', 'Controlled failure must mark operation partial, got: ' + JSON.stringify(firstBody));
  // Verify error is visibly recorded in wisaa_operations support log
  const opRowAfterFail = await harness.db.prepare('SELECT status, last_error, provider FROM wisaa_operations WHERE scope_id=? AND operation_id=?')
    .bind('school:sch-upg-1', opId).first();
  assert.equal(opRowAfterFail.status, 'partial');
  assert.ok(String(opRowAfterFail.last_error || '').includes('simulated_provider_timeout_504'), 'Failure reason must be visible in wisaa_operations.last_error');

  // Attempt 2: recovery retry with same operationId -> completes remaining steps without duplicating step 1!
  failOnCall = false;
  const retryBody = await runWorkflow(harness.db, flakyEnv, actorT1, wfPayload, Date.now() + 1000);
  assert.equal(retryBody.status, 'completed', 'Recovery retry must complete cleanly');
  const linkedEntities = (await harness.db.prepare('SELECT id, entity_type FROM wisaa_entities WHERE scope_id=? AND operation_id=?')
    .bind('school:sch-upg-1', opId).all()).results;
  const uniqueTypes = new Set(linkedEntities.map(e => e.entity_type));
  assert.equal(linkedEntities.length, uniqueTypes.size, 'Retry must create each linked entity EXACTLY ONCE (no duplicates)');
  const reportEntity = linkedEntities.find(e => e.entity_type === 'report_draft');
  assert.ok(reportEntity, 'Expected exactly 1 report_draft entity from workflow');
  const opRowAfterRetry = await harness.db.prepare('SELECT status FROM wisaa_operations WHERE scope_id=? AND operation_id=?')
    .bind('school:sch-upg-1', opId).first();
  assert.equal(opRowAfterRetry.status, 'completed');

  // Verify idempotent replay returns same entities with zero duplication
  const replayBody = await runWorkflow(harness.db, flakyEnv, actorT1, wfPayload, Date.now() + 2000);
  assert.equal(replayBody.replayed, true);
  const entitiesAfterReplay = (await harness.db.prepare('SELECT COUNT(*) c FROM wisaa_entities WHERE scope_id=? AND operation_id=?')
    .bind('school:sch-upg-1', opId).first()).c;
  assert.equal(entitiesAfterReplay, linkedEntities.length, 'Idempotent replay must keep exact entity count');

  // Export exactly 1 valid DOCX from the recovered draft payload via real Worker HTTP API
  const recoveredEntRes = await apiCall(harness.mf, `/api/wisaa/entities/${reportEntity.id}`, {session: teacher1, schoolId: 'sch-upg-1'});
  assert.equal(recoveredEntRes.status, 200);
  const recoveredEnt = (await recoveredEntRes.json()).entity;
  const recoveredDocxRes = await apiCall(harness.mf, '/api/wisaa/export/docx', {
    method: 'POST', session: teacher1, schoolId: 'sch-upg-1',
    body: {title: recoveredEnt.title || 'مسودة التقرير المستعادة', sections: [{heading: 'نتيجة التعافي', body: JSON.stringify(recoveredEnt.payload || {}).slice(0, 400)}]},
  });
  assert.equal(recoveredDocxRes.status, 200);
  const recoveredDocxBuf = new Uint8Array(await recoveredDocxRes.arrayBuffer());
  assert.equal(recoveredDocxBuf[0], 0x50);
  assert.equal(recoveredDocxBuf[1], 0x4b);

  // Prove controlled storage outage returns honest 503 storage_unavailable
  const noDbMf = new Miniflare({
    modules: [{type:'ESModule',path:workerPath}], compatibilityDate: '2026-05-22', compatibilityFlags: ['nodejs_compat'],
    host: '127.0.0.1', port: 0, cf: false, telemetry: {enabled: false},
    outboundService: async () => new Response('Local rehearsal does not access external services', {status: 503}),
    bindings: {
      CLASSROOM_ENABLED: '1', CLASSROOM_ORIGIN: ORIGIN,
      GOOGLE_CLIENT_ID: 'fixture-only', GOOGLE_CLIENT_SECRET: 'fixture-only',
      CLASSROOM_ADMIN_EMAIL: 'admin@rehearsal.test',
    },
  });
  activeRuntimes.add(noDbMf);
  const outageRes = await noDbMf.dispatchFetch(ORIGIN + '/api/wisaa/reports', {headers: {Origin: ORIGIN}});
  assert.equal(outageRes.status, 503);
  assert.equal((await outageRes.json()).error, 'storage_unavailable');
  await noDbMf.dispose();

  record('REL-04', 'Controlled failure visible in ops log -> recovery retry -> exactly 1 valid output + honest 503 outage', {
    durationMs: Date.now() - tFail0,
    firstAttemptStatus: opRowAfterFail.status,
    loggedSupportError: opRowAfterFail.last_error,
    retryStatus: opRowAfterRetry.status,
    linkedEntitiesCount: linkedEntities.length,
    entitiesAfterIdempotentReplay: entitiesAfterReplay,
    recoveredDocxBytes: recoveredDocxBuf.length,
    storageOutageStatus: 503,
  });
  await harness.mf.dispose();

  // =========================================================================
  // 5. Performance / Workload Metrics + Quota 429 + Provider-Down Fallback + Entitlement Lifecycle
  // =========================================================================
  harness = await createWorkerHarness({d1PersistDir: d1Dir}); // env.AI unset -> tests honest provider-down fallback too!
  const tPerf0 = Date.now();
  const ssrTimes = {};
  for (const p of ['/wisaa', '/wisaa/home', '/wisaa/initiatives', '/wisaa/review']) {
    const t0 = Date.now();
    const r = await harness.mf.dispatchFetch(ORIGIN + p);
    assert.equal(r.status, 200, `SSR ${p} failed`);
    await r.text();
    ssrTimes[p] = Date.now() - t0;
  }

  // Heavy 200-certificate batch DOCX + ZIP benchmark
  const recipients200 = Array.from({length: 200}, (_, i) => ({
    name: `الطالب رقم ${i + 1} العتيبي`,
    grade: 'الصف السادس',
    achievement: 'التميز في الكسور والمسائل',
  }));
  const tCertDocx0 = Date.now();
  const certDocxRes = await apiCall(harness.mf, '/api/wisaa/certificates/docx', {
    method: 'POST', session: teacher1, schoolId: 'sch-upg-1',
    body: {rows: recipients200, template: {title: 'شهادة شكر وتفوق', schoolName: 'مدرسة التمرين الأولى'}},
  });
  assert.equal(certDocxRes.status, 200, '200-cert DOCX failed: ' + await certDocxRes.clone().text());
  const certDocxBuf = new Uint8Array(await certDocxRes.arrayBuffer());
  const certDocxMs = Date.now() - tCertDocx0;
  assert.equal(certDocxBuf[0], 0x50);
  assert.equal(certDocxBuf[1], 0x4b);

  const tCertZip0 = Date.now();
  const certZipRes = await apiCall(harness.mf, '/api/wisaa/certificates/bundle', {
    method: 'POST', session: teacher1, schoolId: 'sch-upg-1',
    body: {rows: recipients200, template: {title: 'شهادة شكر وتفوق', schoolName: 'مدرسة التمرين الأولى'}},
  });
  assert.equal(certZipRes.status, 200, '200-cert ZIP failed: ' + await certZipRes.clone().text());
  const certZipBuf = new Uint8Array(await certZipRes.arrayBuffer());
  const certZipMs = Date.now() - tCertZip0;
  assert.equal(certZipBuf[0], 0x50);
  assert.equal(certZipBuf[1], 0x4b);

  // Entitlement Lifecycle (Free -> Paid Teacher -> Renew -> School Overlap -> Cancel/Expired preserving read + DOCX + Quota 429)
  const freeTeacher = await seedSession(harness.db, {id: TENT_ID, email: 'entitlement@rehearsal.test', name: 'معلم اختبار الباقات'});
  // 5a. Free tier (limit = 2) + provider-down template fallback
  const entFree = await (await apiCall(harness.mf, '/api/wisaa/entitlements', {session: freeTeacher})).json();
  assert.equal(entFree.entitlements?.tier, 'free');
  assert.equal(entFree.entitlements?.aiDailyLimit, 2);

  // Create a saved report on Free tier so we prove expiration NEVER deletes or locks read/DOCX!
  const freeRepRes = await apiCall(harness.mf, '/api/wisaa/reports', {
    method: 'POST', session: freeTeacher,
    body: {
      title: 'تقرير محفوظ قبل انتهاء الاشتراك',
      family: 'classroom_practice',
      entryMode: 'prompt',
      facts: 'تقرير محفوظ دائم للتحقق من استمرارية القراءة والتصدير بعد انتهاء الاشتراك.',
      sections: [{id: 's1', heading: 'ملخص', body: 'بيانات محفوظة دائمة.'}],
    },
  });
  assert.equal(freeRepRes.status, 201, 'Free report create failed: ' + await freeRepRes.clone().text());
  const freeRepId = (await freeRepRes.json()).report.id;

  // Exhaust Free AI quota (2/2 -> 3rd returns 429!) and prove provider-down returns template
  const q1 = await apiCall(harness.mf, '/api/wisaa/assistant/workflow', {
    method: 'POST', session: freeTeacher, body: {operationId: 'quota-op-1', prompt: 'جهّز خطة دعم للكسور', skill: 'الكسور'},
  });
  assert.equal(q1.status, 201, 'q1 failed: ' + await q1.clone().text());
  const q1Body = await q1.json();
  assert.equal(q1Body.provider, 'template', 'Unbound env.AI must honestly fall back to template provider');
  const q2 = await apiCall(harness.mf, '/api/wisaa/assistant/workflow', {
    method: 'POST', session: freeTeacher, body: {operationId: 'quota-op-2', prompt: 'جهّز خطة دعم للضرب', skill: 'الضرب'},
  });
  assert.equal(q2.status, 201);
  const q3 = await apiCall(harness.mf, '/api/wisaa/assistant/workflow', {
    method: 'POST', session: freeTeacher, body: {operationId: 'quota-op-3', prompt: 'جهّز خطة دعم للقسمة', skill: 'القسمة'},
  });
  assert.equal(q3.status, 429, 'Quota exhaustion must return HTTP 429');

  // 5b. Activate Paid Teacher plan
  const tNow = Date.now();
  await harness.db.prepare('INSERT OR REPLACE INTO classroom_access (email, expires_at, granted_by, updated_at) VALUES (?, ?, ?, ?)')
    .bind('teacher:' + freeTeacher.id, tNow + 30 * 86400000, 'rehearsal', tNow).run();
  const entPaid = await (await apiCall(harness.mf, '/api/wisaa/entitlements', {session: freeTeacher})).json();
  assert.equal(entPaid.entitlements?.tier, 'teacher');
  assert.equal(entPaid.entitlements?.aiDailyLimit, 5);

  // 5c. Renew (extend expiry)
  const renewedUntil = tNow + 90 * 86400000;
  await harness.db.prepare('UPDATE classroom_access SET expires_at=?, updated_at=? WHERE email=?')
    .bind(renewedUntil, tNow + 1000, 'teacher:' + freeTeacher.id).run();
  const entRenewed = await (await apiCall(harness.mf, '/api/wisaa/entitlements', {session: freeTeacher})).json();
  assert.equal(entRenewed.entitlements?.tier, 'teacher');
  assert.equal(entRenewed.entitlements?.expiresAt, renewedUntil);

  // 5d. School-plan overlap precedence (teacher1 in sch-upg-1 with active school plan -> tier=school, aiDailyLimit=10)
  await harness.db.prepare('INSERT OR REPLACE INTO classroom_plans (scope_type, scope_id, starts_at, expires_at, seats, revision, cancel_at) VALUES (?, ?, ?, ?, ?, ?, NULL)')
    .bind('school', 'sch-upg-1', tNow - 3600000, tNow + 60 * 86400000, 30, 1).run();
  const entSchool = await (await apiCall(harness.mf, '/api/wisaa/entitlements', {session: teacher1, schoolId: 'sch-upg-1'})).json();
  assert.equal(entSchool.entitlements?.tier, 'school');
  assert.equal(entSchool.entitlements?.aiDailyLimit, 10);

  // 5e. Cancel / Expire -> aiDailyLimit drops to 0, yet saved report read + DOCX export remain 100% accessible!
  await harness.db.prepare('UPDATE classroom_access SET expires_at=?, updated_at=? WHERE email=?')
    .bind(tNow - 60000, tNow + 2000, 'teacher:' + freeTeacher.id).run();
  const entExpired = await (await apiCall(harness.mf, '/api/wisaa/entitlements', {session: freeTeacher})).json();
  assert.equal(entExpired.entitlements?.tier, 'expired');
  assert.equal(entExpired.entitlements?.aiDailyLimit, 0);
  assert.equal(entExpired.entitlements?.readAndExportExistingAlwaysAllowed, true);
  const expiredRead = await apiCall(harness.mf, `/api/wisaa/reports/${freeRepId}`, {session: freeTeacher});
  assert.equal(expiredRead.status, 200, 'Expired subscription must NEVER delete or block reading saved reports');
  const expiredDocx = await apiCall(harness.mf, `/api/wisaa/reports/${freeRepId}/export.docx`, {session: freeTeacher});
  assert.equal(expiredDocx.status, 200, 'Expired subscription must NEVER block DOCX export of saved reports');
  const expiredDocxBuf = new Uint8Array(await expiredDocx.arrayBuffer());
  assert.equal(expiredDocxBuf[0], 0x50);
  assert.equal(expiredDocxBuf[1], 0x4b);

  record('REL-05', 'Performance (SSR + 200-cert DOCX/ZIP), quota 429, provider-down fallback & full entitlement lifecycle', {
    durationMs: Date.now() - tPerf0,
    ssrLatencyMs: ssrTimes,
    certs200DocxMs: certDocxMs,
    certs200DocxBytes: certDocxBuf.length,
    certs200ZipMs: certZipMs,
    certs200ZipBytes: certZipBuf.length,
    providerDownFallback: q1Body.provider,
    quotaExhaustedStatus: q3.status,
    entitlementTransitions: ['free(2)', 'teacher(5)', 'renewed(90d)', 'school_overlap(10)', 'expired(0, read=200, docx=200)'],
    livePaymentGatewayStatus: 'external_not_implemented_honestly_disclosed',
  });
  await harness.mf.dispose();

  const receipt = {
    schemaVersion: 'wisaa-release-recovery-rehearsal-v10',
    generatedAtUtc: new Date().toISOString(),
    environment: 'Isolated local Miniflare + SQLite D1 against real built dist/public-draft/worker.js',
    targetMigration: expectedLatestMigration,
    reviewBranch: 'preview/wisaa-v8-review',
    releaseAuthorization: 'NOT AUTHORIZED',
    hostedActionsPerformed: false,
    browserChecked: false,
    passed: true,
    totalChecks: checks.length,
    passedChecks: checks.filter(c => c.ok).length,
    buildIdentity,
    checks,
    acceptanceNotProvenByThisSuite: [
      'User review and explicit release authorization remain required; this receipt grants neither.',
      'Live Google OAuth and Google Forms create/import/result synchronization remain separate acceptance gates.',
      'Live AI generation, latency, curriculum fit, source quality, and provider quotas remain separate acceptance gates.',
      'Opening DOCX in Microsoft Word, visual print/PDF review, and browser/physical-device acceptance remain separate gates.',
      'Hosted D1 backup/Time Travel, migration0024 rollout, Worker version rollback and monitoring require an approved hosted rehearsal.',
      'Payment integration is outside this local entitlement fixture and remains required before commercial billing.',
    ],
  };
  await fs.writeFile(receiptPath, JSON.stringify(receipt, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify({suite: 'rehearse-wisaa-release-recovery', passed: true, total: checks.length, receiptPath}));
} finally {
  await Promise.allSettled([...activeRuntimes].map(runtime => runtime.dispose()));
  await fs.rm(tempRoot, {recursive: true, force: true}).catch(() => {});
}
