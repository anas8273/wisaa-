import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';

const project = path.resolve(import.meta.dirname, '..');
const migrations = path.join(project, 'cloudflare/migrations');
const output = path.resolve(process.argv[2] || '.sites-runtime/migration-rehearsal.json');
const files = (await fs.readdir(migrations)).filter(name => /^\d{4}_.*\.sql$/.test(name)).sort();
const metadata = JSON.parse(await fs.readFile(path.join(project, 'cloudflare/published81/schema-metadata.json'), 'utf8'));
const sql = new Map(await Promise.all(files.map(async name => [name, await fs.readFile(path.join(migrations, name), 'utf8')])));
const db = new DatabaseSync(':memory:');
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'nafes-schema-'));
const backup = path.join(temp, 'synthetic.sqlite');
const rows = connection => connection.prepare('SELECT email, expires_at, updated_at FROM classroom_access ORDER BY email').all()
  .map(row => [row.email, row.expires_at, row.updated_at]);
const shape = connection => connection.prepare("SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all();
let restored;
try {
  db.exec('PRAGMA foreign_keys=ON');
  for (const type of ['table', 'index', 'trigger', 'view']) {
    for (const row of metadata.result[0].results.filter(row => row.type === type && row.sql && !/^(sqlite_|_cf_)/.test(row.name))) db.exec(row.sql);
  }
  const accountMigration = files.find(name => name.startsWith('0009_'));
  assert(accountMigration, 'Missing account grant migration');
  for (const name of files.filter(name => name < accountMigration)) db.exec(sql.get(name));
  db.exec(`
    INSERT INTO classroom_teachers(id,google_sub,email,created_at) VALUES
      ('qa-owner','qa-owner','owner@example.invalid',1),('qa-manual','qa-manual','manual@example.invalid',1);
    INSERT INTO classroom_access VALUES ('owner@example.invalid',300,'qa-owner',60),('manual@example.invalid',90,'qa-owner',70);
    INSERT INTO classroom_access_events(id,email,actor_id,previous_expires_at,expires_at,note,created_at)
      VALUES ('qa-redemption','owner@example.invalid','qa-owner',0,300,'teacher_activation_code',60);
    INSERT INTO classroom_teacher_activation_codes(code_hash,teacher_id,teacher_email,issued_by,access_days,issued_at,expires_at,
      redeemed_at,redeem_event_id,previous_access_until,redeemed_access_until)
      VALUES (printf('%064d',1),'qa-owner','owner@example.invalid','qa-owner',1,10,100,60,'qa-redemption',0,300);`);
  const before = rows(db);
  const previousSchema = shape(db);
  db.prepare('VACUUM INTO ?').run(backup);
  db.exec('BEGIN');
  for (const name of files.filter(name => name >= accountMigration)) db.exec(sql.get(name));
  db.exec('COMMIT');
  const expected = [['manual@example.invalid',90,70],['teacher:qa-owner',300,60]];
  assert.deepEqual(rows(db), expected);
  const finalSchema = shape(db);
  for (const source of sql.values()) db.exec(source);
  assert.deepEqual(shape(db), finalSchema);
  assert.deepEqual(rows(db), expected);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);

  const reverse = await fs.readFile(path.join(migrations, 'rollback/rollback-activation-account-binding.sql'), 'utf8');
  db.exec('BEGIN');
  db.exec(reverse);
  db.exec('COMMIT');
  assert.deepEqual(rows(db), before);
  // Older Workers key access by email. Keep records that cannot be represented
  // without guessing an owner or overwriting a different same-time grant.
  db.exec(`
    INSERT INTO classroom_teachers(id,google_sub,email,created_at) VALUES
      ('qa-alias','qa-alias',' OWNER@example.invalid ',1);
    INSERT INTO classroom_access VALUES
      ('teacher:qa-owner',500,'qa-owner',80),('teacher:qa-orphan',400,'qa-owner',80),
      ('teacher:qa-manual',150,'qa-owner',70);`);
  const conflicts = rows(db);
  db.exec(reverse);
  assert.deepEqual(rows(db), conflicts, 'Conflicting and unrepresentable grants must survive a rollback');
  db.exec(`INSERT INTO classroom_teachers(id,google_sub,email,created_at)
    VALUES('qa-mixed','qa-mixed',' MIXED@example.invalid ',1);
    INSERT INTO classroom_access VALUES('teacher:qa-mixed',400,'qa-owner',80)`);
  db.exec(reverse);
  const legacyGrant=db.prepare('SELECT a.expires_at FROM classroom_teachers t JOIN classroom_access a ON a.email=t.email WHERE t.id=?').get('qa-mixed');
  assert.equal(legacyGrant?.expires_at,400,'Legacy email lookup must also work for non-normalized stored addresses');
  restored = new DatabaseSync(backup, {readOnly: true});
  assert.deepEqual(rows(restored), before);
  assert.deepEqual(shape(restored), previousSchema);
  assert.equal(restored.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  const report = {
    passed: true, environment: 'local SQLite with the pinned base schema and synthetic accounts',
    migrations: files.map(name => ({name, sha256: createHash('sha256').update(sql.get(name)).digest('hex')})),
    checks: ['ordered migration', 'independent manual grant retained', 'activation follows teacher ID',
      'idempotent replay', 'foreign keys', 'legacy grant rollback', 'ambiguous, orphan and same-time grants retained', 'historical exact-email lookup',
      'reopened snapshot matches prior schema and rows'],
    limitations: ['Cloudflare D1 transactions, bindings and Time Travel restoration require separate hosted verification.']
  };
  await fs.mkdir(path.dirname(output), {recursive: true});
  await fs.writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({passed: true, migrations: files.length, output}));
} finally {
  restored?.close();
  db.close();
  await fs.rm(backup, {force: true});
  await fs.rmdir(temp);
}
