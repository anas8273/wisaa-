// Review-source gate only: canonical local build, frozen bytes, and V12 migration target.
// No browser, provider request, deployment, or production database access.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {gzipSync} from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..');
const output = path.join(root, '../evidence/v8-build-contract.json');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const checks = [];
async function check(name, fn) {
  try { checks.push({name, passed: true, facts: await fn()}); }
  catch (error) { checks.push({name, passed: false, error: String(error.message || error)}); }
}

await check('Canonical Worker identity and local-only provenance', async () => {
  const worker = await fs.readFile(path.join(root, 'dist/public-draft/worker.js'));
  const alias = await fs.readFile(path.join(root, '.sites-runtime/public81-draft-build/canonical-worker.js'));
  assert.equal(hash(worker), hash(alias), 'V7 canonical-worker.js is stale or differs from dist Worker');
  const provenance = JSON.parse(await fs.readFile(path.join(root, 'dist/public-draft/build-provenance.json'), 'utf8'));
  assert.equal(provenance.entry, 'cloudflare/published81/public-entry.js');
  assert.equal(provenance.privateSiteAdapterIncluded, false);
  assert.equal(provenance.publicDeployment, false);
  assert.equal(provenance.productionMigrationsApplied, false);
  const config = JSON.parse(await fs.readFile(path.join(root, 'dist/public-draft/wrangler.local.json'), 'utf8'));
  assert.equal(config.main, 'worker.js');
  assert.equal(config.workers_dev, false);
  assert.equal(config.d1_databases?.[0]?.database_id, '00000000-0000-4000-8000-000000000000');
  return {entry: provenance.entry, workerSha256: hash(worker), workerRawBytes: worker.length, aliasMatches: true, publicDeployment: false};
});

await check('Worker gzip-9 is within the 2.75 MiB repository budget', async () => {
  const worker = await fs.readFile(path.join(root, 'dist/public-draft/worker.js'));
  const gzip9Bytes = gzipSync(worker, {level: 9}).length;
  const limitBytes = 2.75 * 1024 * 1024;
  assert.ok(gzip9Bytes <= limitBytes, `Worker gzip-9 ${gzip9Bytes} bytes exceeds ${limitBytes} bytes`);
  return {gzip9Bytes, limitBytes, remainingBytes: limitBytes - gzip9Bytes};
});

await check('All 14 frozen baseline modules match their recorded SHA-256', async () => {
  const source = path.join(root, 'cloudflare/published81');
  const manifest = JSON.parse(await fs.readFile(path.join(source, 'module-manifest.json'), 'utf8'));
  assert.equal(manifest.length, 14, 'Frozen manifest must contain exactly 14 modules');
  assert.equal(new Set(manifest.map(row => row.name)).size, 14, 'Frozen module names must be unique');
  for (const row of manifest) assert.equal(hash(await fs.readFile(path.join(source, 'modules', row.name))), row.sha256, `Frozen module changed: ${row.name}`);
  return {checked: 14, changed: 0};
});

await check('Production migration sequence is 0001 through 0025', async () => {
  const directory = path.join(root, 'cloudflare/migrations');
  const files = (await fs.readdir(directory)).filter(name => /^\d{4}_.*\.sql$/.test(name)).sort();
  assert.deepEqual(files.map(name => Number(name.slice(0, 4))), Array.from({length: 25}, (_, i) => i + 1));
  assert.equal(files.at(-1), '0025_wisaa_auth_admin_rights.sql');
  const migrations = [];
  for (const file of files) migrations.push({file, sha256: hash(await fs.readFile(path.join(directory, file)))});
  return {count: files.length, latest: files.at(-1), migrations};
});

const passed = checks.every(row => row.passed);
const receipt = {
  schemaVersion: 'wisaa-v12-build-contract-v1',
  generatedAtUtc: new Date().toISOString(),
  nodeVersion: process.version,
  scope: 'Local source and canonical build only',
  releaseAuthorization: 'NOT AUTHORIZED',
  passed, passedChecks: checks.filter(row => row.passed).length, totalChecks: checks.length, checks,
};
await fs.mkdir(path.dirname(output), {recursive: true});
await fs.writeFile(output, JSON.stringify(receipt, null, 2) + '\n');
for (const row of checks) console.log(`${row.passed ? 'PASS' : 'FAIL'} ${row.name}${row.error ? ': ' + row.error : ''}`);
console.log(JSON.stringify({suite: 'wisaa-v8-build-contract', passed, receipt: output}));
if (!passed) process.exitCode = 1;
