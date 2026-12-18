import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {snapshotPublic81Preview} from './local-preview-snapshot.mjs';

const fixture = await fs.mkdtemp(path.join(os.tmpdir(), 'nafs-preview-snapshot-'));
try {
  await assert.rejects(snapshotPublic81Preview(fixture), /Run npm run dev/);
  const build = path.join(fixture, 'dist/public-draft');
  await fs.mkdir(path.join(build, 'assets/nested'), {recursive: true});
  await fs.writeFile(path.join(build, 'worker.js'), 'export default {fetch(){return new Response("snapshot")}}');
  await fs.writeFile(path.join(build, 'assets/nested/sheet.css'), 'body{color:#173a30}');
  await fs.writeFile(path.join(build, 'wrangler.local.json'), '{"mustNotCopy":true}');
  const output = await snapshotPublic81Preview(fixture);
  assert.equal(output, path.join(fixture, '.sites-runtime/public81-preview'));
  assert.deepEqual((await fs.readdir(output)).sort(), ['assets', 'worker.js']);
  await fs.rm(path.join(fixture, 'dist'), {recursive: true, force: true});
  assert.match(await fs.readFile(path.join(output, 'worker.js'), 'utf8'), /snapshot/);
  assert.equal(await fs.readFile(path.join(output, 'assets/nested/sheet.css'), 'utf8'), 'body{color:#173a30}');
  // A later start gets a fresh snapshot, with no stale assets from the last build.
  await fs.mkdir(path.join(build, 'assets'), {recursive: true});
  await fs.writeFile(path.join(build, 'worker.js'), 'new worker');
  await fs.writeFile(path.join(build, 'assets/new.css'), 'new style');
  await snapshotPublic81Preview(fixture);
  assert.equal(await fs.readFile(path.join(output, 'worker.js'), 'utf8'), 'new worker');
  await assert.rejects(fs.access(path.join(output, 'assets/nested/sheet.css')));
  assert.equal(await fs.readFile(path.join(output, 'assets/new.css'), 'utf8'), 'new style');
} finally {
  await fs.rm(fixture, {recursive: true, force: true});
}
const runner = path.join(import.meta.dirname, 'dev-public81-draft.mjs');
const help = spawnSync(process.execPath, [runner, '--mobile-qa', '--host', '0.0.0.0', '--port', '4173', '--help'], {encoding: 'utf8'});
assert.equal(help.status, 0);
assert.match(help.stdout, /--mobile-qa/);
assert.match(help.stdout, /\.sites-runtime\/public81-preview/);
for (const args of [['--port', '0'], ['--port', '65536'], ['--host', 'https://remote.example'], ['--unknown-flag']]) {
  const result = spawnSync(process.execPath, [runner, ...args], {encoding: 'utf8'});
  assert.notEqual(result.status, 0);
  assert.doesNotMatch(result.stdout, /"built":true/);
}
console.log('Local snapshot survives packaging deletion, replaces stale assets, excludes config, and CLI guards: PASS');
