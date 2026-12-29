// Canonical local CI runner. It never builds, starts a browser, calls a live provider, or deploys.
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const groups = {
  contract: ['check-wisaa-v8-build-contract.mjs'],
  core: ['check-wisaa-platform.mjs', 'check-wisaa-question-types.mjs', 'check-wisaa-initiatives-audio.mjs', 'check-wisaa-omr.mjs', 'check-wisaa-complete.mjs', 'check-wisaa-phase4.mjs', 'check-wisaa-rc-ops.mjs', 'check-wisaa-integration.mjs'],
  v7: ['check-wisaa-intent-v7-final.mjs', 'check-wisaa-bank-v7.mjs', 'check-wisaa-keys-v7.mjs', 'check-wisaa-ai-v7.mjs', 'check-wisaa-forms-v7.mjs', 'check-wisaa-export-grading-v7-final.mjs', 'check-wisaa-rights-b01-v7-final.mjs'],
  v8: ['check-wisaa-create-v8.mjs', 'check-wisaa-backend-repairs.mjs'],
  v9: ['check-wisaa-catalog-v9.mjs', 'check-wisaa-header-v9.mjs', 'check-wisaa-reference-v9.mjs', 'check-wisaa-docx-math-v9.mjs', 'check-wisaa-print-parity-v9.mjs', 'check-wisaa-ux-v9.mjs', 'check-wisaa-practice-v9.mjs', 'check-wisaa-v9-forms.mjs'],
  v10: ['check-wisaa-integrity-v10.mjs', 'check-wisaa-paper-v10.mjs', 'check-wisaa-headers-word-v10.mjs', 'check-wisaa-output-ui-v10.mjs', 'check-wisaa-forms-import-v10.mjs', 'check-wisaa-library-v10.mjs', 'check-wisaa-library-permissions-v10.mjs', 'check-wisaa-library-navigation-v10.mjs', 'check-wisaa-learning-blueprint-v10.mjs', 'check-wisaa-operations-v10.mjs', 'check-wisaa-static-assets-v10.mjs'],
  v12: ['check-wisaa-start-v12.mjs','check-wisaa-question-editors-v12.mjs','check-wisaa-collections-v12.mjs','check-wisaa-sources-v12.mjs','check-wisaa-source-generation-v12.mjs','check-wisaa-maintenance-v12.mjs','check-wisaa-library-edit-recovery-v12.mjs','check-wisaa-matching-parity-v12.mjs','check-wisaa-library-json-input-v12.mjs'],
  v13: ['check-wisaa-section-continuation-v13.mjs', 'check-wisaa-paper-variants-v13.mjs', 'check-wisaa-reading-display-v13.mjs', 'check-wisaa-question-groups-v13.mjs', 'check-wisaa-key-cover-v13.mjs', 'check-wisaa-teacher-key-v13.mjs'],
  v14: ['check-wisaa-workflow-v14.mjs', 'check-wisaa-noor-ui-v14.mjs', 'check-wisaa-visual-output-v14.mjs', 'check-wisaa-review-consent-v14.mjs', 'check-wisaa-word-v14.mjs', 'check-wisaa-print-assets-v14.mjs', 'check-wisaa-math-word-boundaries-v14.mjs'],
  repair: ['check-wisaa-connected-integrity-repair.mjs', 'check-wisaa-client-repair.mjs', 'check-wisaa-content-accuracy-repair.mjs', 'check-wisaa-document-repairs.mjs', 'check-wisaa-quick-scope-race.mjs'],
  recovery: ['rehearse-wisaa-release-recovery.mjs'],
};
const args = Object.fromEntries(process.argv.slice(2).map(arg => {
  const match = /^--(group|only|out-dir|expected-worker-sha256|phase)=(.+)$/.exec(arg);
  if (!match) throw new Error('Unknown argument: ' + arg);
  return [match[1], match[2]];
}));
const group = args.group || 'all';
if (group !== 'all' && !Object.hasOwn(groups, group)) throw new Error('Unknown verification group: ' + group);
if (args['expected-worker-sha256'] && !/^[a-f0-9]{64}$/.test(args['expected-worker-sha256'])) throw new Error('Expected Worker SHA-256 must be 64 lowercase hex characters');
const out = path.resolve(args['out-dir'] || path.join(root, '../evidence/implementation-v10/integration/local'));
await fs.mkdir(path.join(out, 'logs'), {recursive: true});
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
async function workerIdentity() {
  const files = ['dist/public-draft/worker.js', '.sites-runtime/public81-draft-build/canonical-worker.js'];
  return Object.fromEntries(await Promise.all(files.map(async file => [file, hash(await fs.readFile(path.join(root, file)))])));
}
async function builtAssetsIdentity() {
  const assetsRoot = path.join(root, 'dist/public-draft/assets');
  const files = [];
  async function walk(directory) {
    for (const entry of (await fs.readdir(directory, {withFileTypes: true})).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
      const filename = path.join(directory, entry.name);
      if (entry.isDirectory()) await walk(filename);
      else if (entry.isFile()) {
        const bytes = await fs.readFile(filename);
        files.push({path: path.relative(root, filename).split(path.sep).join('/'), bytes: bytes.length, sha256: hash(bytes)});
      } else throw new Error('Unexpected non-file asset: ' + filename);
    }
  }
  await walk(assetsRoot);
  return {fileCount: files.length, totalBytes: files.reduce((sum, file) => sum + file.bytes, 0), treeSha256: hash(JSON.stringify(files)), files};
}
const before = await workerIdentity();
if (new Set(Object.values(before)).size !== 1) throw new Error('Canonical Worker and test alias differ; rebuild through the canonical build owner before verifying');
const expectedWorkerSha256 = args['expected-worker-sha256'] || before['dist/public-draft/worker.js'];
if (before['dist/public-draft/worker.js'] !== expectedWorkerSha256) throw new Error('Worker does not match the requested frozen SHA-256');
const available = Object.entries(groups).filter(([name]) => group === 'all' || name === group).flatMap(([name, files]) => files.map(file => ({group: name, file})));
const only = args.only ? [...new Set(args.only.split(','))] : null;
if (only) for (const file of only) if (!available.some(suite => suite.file === file)) throw new Error('Unknown suite in --only: ' + file);
const suites = only ? available.filter(suite => only.includes(suite.file)) : available;
for (const suite of suites) await fs.access(path.join(root, 'scripts', suite.file));
const assetsBefore = await builtAssetsIdentity();
const manifest = {
  schemaVersion: 'wisaa-local-integration-v12', phase: args.phase || 'local-verification',
  startedAtUtc: new Date().toISOString(), nodeVersion: process.version, group, only,
  scope: 'Local source, canonical Worker, isolated SQLite/Miniflare, synthetic DOM/OOXML and fixtures only',
  releaseAuthorization: 'NOT AUTHORIZED', publicDeployment: false, browserLaunched: false,
  expectedWorkerSha256, workerBefore: before, workerAfter: null, workerUnchanged: null,
  assetsBefore, assetsAfter: null, assetsUnchanged: null,
  executionEnvironment: {SKIP_CDP: '1'},
  exclusions: ['Browser/CDP acceptance', 'Native Microsoft Word rendering', 'Real Google/Microsoft Forms and OAuth', 'Live AI generation and content quality', 'Hosted migrations and D1 recovery', 'Physical devices', 'Public release authorization'],
  plannedSuites: suites.length, completedSuites: 0, passedSuites: 0, failedSuites: 0, status: 'running', suites: [],
};
const manifestFile = path.join(out, 'manifest.json');
const save = () => fs.writeFile(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
function lastSummary(text) {
  const lines = text.trimEnd().split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].trimStart().startsWith('{')) continue;
    for (const candidate of [lines[i], lines.slice(i).join('\n')]) {
      try {
        const value = JSON.parse(candidate);
        if (value && typeof value === 'object' && ['passed', 'passedChecks', 'summary', 'total', 'totalChecks'].some(key => Object.hasOwn(value, key))) return value;
      } catch {}
    }
  }
  return null;
}
await save();
for (const [index, suite] of suites.entries()) {
  const relativeLog = 'logs/' + String(index + 1).padStart(2, '0') + '-' + suite.file.replace(/\.mjs$/, '.log');
  const log = createWriteStream(path.join(out, relativeLog));
  const startedAt = Date.now();
  let tail = '', timedOut = false;
  console.log(`RUN ${index + 1}/${suites.length} ${suite.file}`);
  const result = await new Promise(resolve => {
    const child = spawn(process.execPath, ['scripts/' + suite.file], {cwd: root, env: {...process.env, SKIP_CDP: '1'}, stdio: ['ignore', 'pipe', 'pipe']});
    const append = chunk => {log.write(chunk); tail = (tail + chunk.toString()).slice(-2_000_000);};
    child.stdout.on('data', append); child.stderr.on('data', append);
    const timer = setTimeout(() => {timedOut = true; child.kill('SIGTERM');}, 10 * 60_000);
    child.on('error', error => {clearTimeout(timer); resolve({exitCode: null, signal: null, error: error.message});});
    child.on('close', (exitCode, signal) => {clearTimeout(timer); resolve({exitCode, signal});});
  });
  await new Promise(resolve => log.end(resolve));
  const summary = lastSummary(tail);
  const row = {
    ...suite, command: 'SKIP_CDP=1 node scripts/' + suite.file,
    scriptSha256: hash(await fs.readFile(path.join(root, 'scripts', suite.file))),
    status: result.exitCode === 0 && !timedOut ? 'pass' : 'fail', ...result, timedOut,
    durationMs: Date.now() - startedAt, log: relativeLog,
    summary,
    skips: [...(Array.isArray(summary?.skipped) ? summary.skipped : []), ...tail.split(/\r?\n/).filter(line => /^\s*(?:SKIP\b|\[SKIP\]|SKIPPED\b)/i.test(line)).slice(0, 30)],
  };
  manifest.suites.push(row); manifest.completedSuites++;
  manifest[row.status === 'pass' ? 'passedSuites' : 'failedSuites']++;
  await save();
  console.log(`${row.status.toUpperCase()} ${suite.file} (${row.durationMs}ms)${row.skips.length ? `; ${row.skips.length} explicit skip(s)` : ''}; ${relativeLog}`);
  if (row.status === 'fail') console.log(tail.trimEnd().split(/\r?\n/).slice(-30).join('\n'));
}
manifest.workerAfter = await workerIdentity();
manifest.workerUnchanged = JSON.stringify(manifest.workerAfter) === JSON.stringify(manifest.workerBefore);
manifest.assetsAfter = await builtAssetsIdentity();
manifest.assetsUnchanged = manifest.assetsAfter.treeSha256 === manifest.assetsBefore.treeSha256;
manifest.finishedAtUtc = new Date().toISOString();
manifest.status = manifest.failedSuites === 0 && manifest.workerUnchanged && manifest.assetsUnchanged ? 'pass' : 'fail';
await save();
console.log(JSON.stringify({suite: 'wisaa-local-integration-v12', status: manifest.status, passed: manifest.passedSuites, total: manifest.plannedSuites, workerUnchanged: manifest.workerUnchanged, assetsUnchanged: manifest.assetsUnchanged, assetTreeSha256: manifest.assetsAfter.treeSha256, manifest: manifestFile}));
if (manifest.status !== 'pass') process.exitCode = 1;
