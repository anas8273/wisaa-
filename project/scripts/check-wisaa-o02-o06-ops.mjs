// Focused verification for O02 (idempotent export receipts on disconnect + double-click),
// O06 (structured fault alerts with distinct traceId, stage & strict PII/secret redaction),
// error.headers passthrough, and build/SW operational hygiene (hard-link guard + 20261229e).
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {Miniflare} from 'miniflare';
import {
  WisaaError,
  errorRes,
  createFaultAlert,
  redactFaultText,
  redactFaultData,
  listRecentFaultAlerts,
  clearRecentFaultAlerts,
} from '../cloudflare/published81/wisaa/wisaa-http.mjs';
import {
  runExportOperation,
  inspectExportOperation,
  markExportDelivered,
} from '../cloudflare/published81/wisaa/wisaa-operation-guard.mjs';

const root = path.resolve(import.meta.dirname, '..');
const checks = [];
async function check(name, fn) {
  try {
    const detail = await fn();
    checks.push({name, passed: true, detail});
    console.log('PASS ' + name);
  } catch (error) {
    checks.push({name, passed: false, error: String(error?.stack || error)});
    console.log('FAIL ' + name + '\n' + (error?.stack || error));
  }
}

const mf = new Miniflare({
  modules: true,
  script: 'export default {fetch(){return new Response("o02-o06-ops")}}',
  compatibilityDate: '2026-05-22',
  compatibilityFlags: ['nodejs_compat'],
  cf: false,
  telemetry: {enabled: false},
  d1Databases: {DB: 'o02-o06-ops-db'},
  d1Persist: false,
  outboundService: async () => new Response('blocked', {status: 503}),
});

try {
  const db = await mf.getD1Database('DB');
  const scope = 'school:ops_fixture:teacher:t1';
  const otherScope = 'school:ops_other:teacher:t2';
  const T = Date.now();

  await check('O02-1 Disconnect after file saved + double-click creates 1 file and recovers same receipt & stage', async () => {
    const input = {assessmentId: 'asm_o02_1', format: 'docx', beneficiary: 'student', contentVersionId: 'cv_1'};
    const opId = 'exp_o02_disconnect_01';
    let filesCreated = 0;
    const savedFiles = [];

    const executeWithDrop = async (id, setStage) => {
      filesCreated++;
      const receipt = {fileId: 'file_' + filesCreated, operationId: id, format: 'docx', fileName: 'wisaa-exam.docx', bytes: 32768, sha256: 'a'.repeat(64)};
      savedFiles.push(receipt);
      // Persist saved receipt BEFORE response streams to client
      await setStage('saved', receipt);
      // Simulate network disconnect before HTTP response reaches client
      throw new Error('simulated_socket_reset_before_response');
    };

    await assert.rejects(
      runExportOperation(db, scope, opId, input, executeWithDrop, T),
      err => err instanceof WisaaError && err.status === 503 && err.code === 'export_receipt_interrupted' && err.extra?.stage === 'saved' && err.extra?.recoverable === true
    );
    assert.equal(filesCreated, 1, 'First attempt saved exactly 1 file before drop');

    // User clicks Export button twice in rapid succession after disconnect
    const [click1, click2] = await Promise.all([
      runExportOperation(db, scope, opId, input, executeWithDrop, T + 500),
      runExportOperation(db, scope, opId, input, executeWithDrop, T + 500),
    ]);

    assert.equal(filesCreated, 1, 'Double-click must NEVER create a second file');
    assert.equal(savedFiles.length, 1);
    assert.equal(click1.replayed, true);
    assert.equal(click2.replayed, true);
    assert.equal(click1.fileCreated, false);
    assert.equal(click2.fileCreated, false);
    assert.equal(click1.stage, 'saved');
    assert.equal(click2.stage, 'saved');
    assert.deepEqual(click1.receipt, savedFiles[0]);
    assert.deepEqual(click2.receipt, savedFiles[0]);

    // Read-only inspect reports exact stage and receipt with 0 extra executions
    const inspected = await inspectExportOperation(db, scope, opId, input, T + 800);
    assert.equal(inspected.found, true);
    assert.equal(inspected.state, 'completed');
    assert.equal(inspected.stage, 'saved');
    assert.deepEqual(inspected.receipt, savedFiles[0]);

    // Transition saved -> delivered idempotently
    const delivered = await markExportDelivered(db, scope, opId, T + 1000);
    assert.equal(delivered.stage, 'delivered');
    assert.equal(delivered.delivered, true);

    // Verify exactly 1 DB row exists for this logical operation
    const dbRows = (await db.prepare('SELECT COUNT(*) AS n FROM wisaa_content_operations WHERE operation_id=?').bind(opId).first()).n;
    assert.equal(dbRows, 1);
    return {operationId: opId, requests: 3, dbRows, filesCreated, recoveredStage: click1.stage, finalStage: delivered.stage};
  });

  await check('O02-2 Simultaneous in-flight double-click invokes exporter once; payload conflict & cross-scope blocked', async () => {
    const input = {assessmentId: 'asm_o02_2', format: 'pdf', beneficiary: 'key'};
    const opId = 'exp_o02_concurrent_01';
    let calls = 0;
    const execute = async (id, setStage) => {
      calls++;
      await new Promise(r => setTimeout(r, 20));
      const receipt = {fileId: 'pdf_only_1', operationId: id, format: 'pdf', sha256: 'b'.repeat(64)};
      await setStage('saved', receipt);
      return {stage: 'delivered', receipt};
    };
    const [a, b] = await Promise.all([
      runExportOperation(db, scope, opId, input, execute, T + 2000),
      runExportOperation(db, scope, opId, input, execute, T + 2000),
    ]);
    assert.equal(calls, 1);
    assert.deepEqual(a.receipt, b.receipt);
    assert.equal([a.fileCreated, b.fileCreated].filter(Boolean).length, 1);
    assert.equal([a.replayed, b.replayed].filter(Boolean).length, 1);

    await assert.rejects(
      runExportOperation(db, scope, opId, {...input, beneficiary: 'student'}, execute, T + 2100),
      err => err.status === 409 && err.code === 'operation_conflict'
    );
    const foreign = await inspectExportOperation(db, otherScope, opId, input, T + 2100);
    assert.equal(foreign.found, false);
    assert.equal(foreign.state, 'not_found');
    return {calls, conflictBlocked: true, crossScopeIsolated: true};
  });

  await check('O06-1 Disabling OCR image reader then Forms provider yields 2 distinct traceId alerts with zero PII/secrets', async () => {
    clearRecentFaultAlerts();
    const secrets = [
      'سارة العتيبي',
      'teacher.secret@school.edu.sa',
      '0551234567',
      '1098765432',
      'sk-live-secret-token-998877',
      'deadbeef0123456789abcdef01234567',
      'private.school.test/paper',
      'ما عاصمة المملكة العربية السعودية',
      'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature123',
    ];
    const sensitiveDetail = {
      studentName: 'سارة العتيبي',
      teacherEmail: 'teacher.secret@school.edu.sa',
      phone: '0551234567',
      nationalId: '1098765432',
      authorization: 'Bearer sk-live-secret-token-998877',
      cookie: '__Host-nafs_teacher=deadbeef0123456789abcdef01234567',
      sourceUrl: 'https://private.school.test/paper?token=xyz987secret',
      questionStem: 'ما عاصمة المملكة العربية السعودية؟',
      note: 'فشل مع المعلم teacher.secret@school.edu.sa ورقم 0551234567 وBearer sk-live-secret-token-998877 وhttps://private.school.test/paper?token=xyz987 وeyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature123',
      httpStatus: 503,
    };

    // Fault 1: OCR reader unavailable
    const ocrErr = Object.assign(new Error('OCR failed for teacher.secret@school.edu.sa'), {
      code: 'ocr_runtime_unavailable',
      messageAr: 'تعذّر تحميل قارئ الصور المحلي.',
    });
    const ocrRes = errorRes(ocrErr, {detail: sensitiveDetail});
    assert.equal(ocrRes.status, 503);
    const ocrBody = await ocrRes.json();
    assert.match(ocrBody.traceId, /^trc_[0-9a-f]{16}$/);
    assert.equal(ocrRes.headers.get('X-Wisaa-Trace-Id'), ocrBody.traceId);
    assert.equal(ocrBody.stage, 'ocr_reader');

    // Fault 2: Forms provider unavailable + verify error.headers cookie clearing passthrough (s07)
    const formsErr = new WisaaError(503, 'forms_provider_unavailable', 'مزوّد النماذج غير متاح حاليًا.', {stage: 'forms_provider'});
    formsErr.headers = {'Set-Cookie': '__Host-wisaa_forms_v1=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax'};
    const formsRes = errorRes(formsErr, {detail: sensitiveDetail});
    assert.equal(formsRes.status, 503);
    const formsBody = await formsRes.json();
    assert.match(formsBody.traceId, /^trc_[0-9a-f]{16}$/);
    assert.notEqual(formsBody.traceId, ocrBody.traceId, 'Each fault must have a distinct traceId');
    assert.equal(formsRes.headers.get('X-Wisaa-Trace-Id'), formsBody.traceId);
    assert.equal(formsBody.stage, 'forms_provider');
    assert.match(formsRes.headers.get('Set-Cookie') || '', /__Host-wisaa_forms_v1=;/);

    // Inspect recorded redacted alerts log
    const alerts = listRecentFaultAlerts();
    assert.equal(alerts.length, 2);
    assert.deepEqual(alerts.map(a => a.stage), ['ocr_reader', 'forms_provider']);
    assert.deepEqual(alerts.map(a => a.traceId), [ocrBody.traceId, formsBody.traceId]);
    assert.ok(alerts.every(a => a.redacted === true));

    const serialized = JSON.stringify({ocrBody, formsBody, alerts});
    for (const secret of secrets) {
      assert.equal(serialized.includes(secret), false, 'PII/secret leaked in fault output: ' + secret);
    }
    // Verify direct redaction helpers too
    const directRedacted = JSON.stringify(redactFaultData(sensitiveDetail));
    for (const secret of secrets) {
      assert.equal(directRedacted.includes(secret), false, 'redactFaultData leaked: ' + secret);
    }
    assert.ok(!redactFaultText('Bearer tok_secret_123456 https://example.test/x?key=abc').includes('tok_secret_123456'));
    const extraAlert = createFaultAlert({stage: 'export_docx', code: 'export_failed', status: 500, detail: sensitiveDetail});
    assert.equal(extraAlert.redacted, true);
    assert.equal(JSON.stringify(extraAlert).includes('سارة العتيبي'), false);

    return {ocrTraceId: ocrBody.traceId, formsTraceId: formsBody.traceId, alertsCount: alerts.length, secretsChecked: secrets.length, leaked: 0};
  });

  await check('OPS-BUILD-HYGIENE Private build clears client dir before fs.cp & SW cache bumped to 20261229e', async () => {
    const privSrc = await fs.readFile(path.join(root, 'scripts/build-wisaa-private-v28.mjs'), 'utf8');
    const rmIdx = privSrc.indexOf('await fs.rm(client');
    const cpIdx = privSrc.indexOf('await fs.cp(assets,client');
    assert.ok(rmIdx > 0 && cpIdx > rmIdx, 'build-wisaa-private-v28.mjs must remove client before fs.cp');

    const swSrc = await fs.readFile(path.join(root, 'cloudflare/published81/wisaa/visual-assets/wisaa-sw.js'), 'utf8');
    assert.ok(swSrc.includes("CACHE_NAME = 'wisaa-static-20261229e'"), 'SW CACHE_NAME must be wisaa-static-20261229e');
    assert.ok(swSrc.includes('/assets/wisaa-visuals/wisaa-import-ui.js?v=20261229e'));
    assert.ok(swSrc.includes('/assets/wisaa-visuals/wisaa-forms-ui.js?v=20261229e'));
    assert.ok(swSrc.includes('/assets/wisaa-visuals/wisaa-draft-sync-ui.js?v=20261229e'));
    assert.ok(swSrc.includes("url.pathname.endsWith('/wisaa-archive-data.js')"));
    return {hardLinkGuardPresent: true, swCacheName: 'wisaa-static-20261229e'};
  });
} finally {
  await mf.dispose();
}

const passed = checks.filter(c => c.passed).length;
console.log(JSON.stringify({suite: 'wisaa-o02-o06-ops', passed, total: checks.length, allPassed: passed === checks.length}));
if (passed !== checks.length) process.exitCode = 1;
