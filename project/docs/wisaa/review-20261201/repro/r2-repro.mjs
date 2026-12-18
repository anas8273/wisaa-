// Independent reviewer repro (round 2). Read-only use of the built canonical worker; synthetic D1 only.
// Usage (from project/): node docs/wisaa/review-20261201/repro/r2-repro.mjs
import {createHash, randomBytes} from 'node:crypto';
import {deflateRawSync} from 'node:zlib';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {Miniflare} from 'miniflare';

const root = path.resolve(import.meta.dirname, '../../../..');
const canonical = path.join(root, '.sites-runtime/public81-draft-build/canonical-worker.js');
const origin = 'https://wisaa.test';
const sha = v => createHash('sha256').update(v).digest('hex');
const hex = n => randomBytes(n).toString('hex');
const day = 86_400_000;
const persistDir = path.join(os.tmpdir(), 'wisaa-review-r2-' + process.pid);
const script = await fs.readFile(canonical, 'utf8');
const mf = new Miniflare({modules: true, script, compatibilityDate: '2026-05-22', compatibilityFlags: ['nodejs_compat'], cf: false, telemetry: {enabled: false},
  d1Databases: {DB: 'wisaa-review'}, d1Persist: persistDir, outboundService: async () => new Response('', {status: 503}),
  serviceBindings: {ASSETS: async () => new Response('', {status: 404})},
  bindings: {CLASSROOM_ORIGIN: origin, CLASSROOM_ENABLED: '1', CLASSROOM_SCHOOL_ENABLED: '1', CLASSROOM_PLANS_ENABLED: '1', CLASSROOM_ADMIN_EMAIL: 'owner@example.test', GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x', WISAA_TEST_CLOCK: '1'}});
const db = await mf.getD1Database('DB');
const results = {};
const rec = (id, data) => { results[id] = data; console.log(id, JSON.stringify(data).slice(0, 600)); };

async function req(p, {session, method = 'GET', data, headers = {}, cookie, clock} = {}) {
  const h = {Origin: origin, 'Sec-Fetch-Site': 'same-origin', ...(session ? {Cookie: session.cookie, 'X-CSRF-Token': session.csrf} : {}), ...(cookie ? {Cookie: cookie} : {}),
    ...(data !== undefined ? {'Content-Type': 'application/json'} : {}), ...(clock ? {'X-Wisaa-Test-Clock': String(clock)} : {}), ...headers};
  const r = await mf.dispatchFetch(origin + p, {method, headers: h, redirect: 'manual', ...(data !== undefined ? {body: JSON.stringify(data)} : {})});
  const type = r.headers.get('Content-Type') || '';
  const body = type.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer());
  return {status: r.status, body, headers: r.headers};
}
async function applySql(raw) { for (const s of raw.split('--> statement-breakpoint').map(x => x.trim()).filter(Boolean)) await db.prepare(s).run(); }
const meta = JSON.parse(await fs.readFile(path.join(root, 'cloudflare/published81/schema-metadata.json'), 'utf8')).result[0].results;
for (const type of ['table', 'index', 'trigger']) for (const row of meta.filter(r => r.type === type && r.sql && !/^(?:sqlite_|_cf_)/.test(r.name))) await db.prepare(row.sql).run();
for (const f of ['public82-content.sql', 'plans-schema.sql', 'school-readiness.sql', 'school-portfolio.sql', 'wisaa/wisaa-schema.sql']) await applySql(await fs.readFile(path.join(root, 'cloudflare/published81', f), 'utf8'));
async function teacher(label) {
  const id = hex(16), token = hex(32), csrf = hex(32), email = label + '@example.test';
  await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)').bind(id, 'fx-' + id, email, 'معلم ' + label, '', Date.now()).run();
  await db.prepare('INSERT INTO classroom_sessions VALUES(?,?,?,?)').bind(sha(token), id, csrf, Date.now() + 30 * day).run();
  await db.prepare('INSERT INTO classroom_access VALUES(?,?,?,?)').bind(email, Date.now() + 30 * day, id, Date.now()).run();
  return {id, email, cookie: '__Host-nafs_teacher=' + token, csrf};
}
const api = (p, s, o = {}) => req(p, {session: s, headers: {...(s.school ? {'X-Wisaa-School': s.school} : {}), ...(o.headers || {})}, ...o});

// XLSX writer (same structure as the product test harness)
function crc32(buf) { let c, crc = 0xffffffff; for (const b of buf) { c = (crc ^ b) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xffffffff) >>> 0; }
function zip(files) {
  const locals = [], centrals = []; let off = 0;
  for (const [name, text] of files) {
    const data = Buffer.from(text, 'utf8'), comp = deflateRawSync(data), nb = Buffer.from(name), crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nb.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, nb, comp); centrals.push(ch, nb); off += 30 + nb.length + comp.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}
const x = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
function xlsx(sheets) {
  const strings = [], idx = new Map(); const si = v => { if (!idx.has(v)) { idx.set(v, strings.length); strings.push(v); } return idx.get(v); };
  const col = i => String.fromCharCode(65 + i);
  const sheetXml = rows => `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => v === null ? '' : typeof v === 'number' ? `<c r="${col(ci)}${ri + 1}"><v>${v}</v></c>` : `<c r="${col(ci)}${ri + 1}" t="s"><v>${si(String(v))}</v></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const files = sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s.rows)]);
  return zip([
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${x(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId99" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`],
    ...files,
    ['xl/sharedStrings.xml', `<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.length}" uniqueCount="${strings.length}">${strings.map(s => `<si><t>${x(s)}</t></si>`).join('')}</sst>`],
  ]).toString('base64');
}

try {
  const dirA = await teacher('dirA'), tA = await teacher('tA');
  const schoolA = hex(16);
  await db.prepare('INSERT INTO nafs_schools(id,name,created_by,created_at) VALUES(?,?,?,?)').bind(schoolA, 'مدرسة أ', dirA.id, Date.now()).run();
  for (const [t, role] of [[dirA, 'principal'], [tA, 'teacher']]) await db.prepare('INSERT INTO nafs_school_members VALUES(?,?,?,?,?,?)').bind(t.id, schoolA, role, 1, Date.now(), 0).run();
  const DA = {...dirA, school: schoolA}, TA = {...tA, school: schoolA};

  // R2-01: export/print links rendered by the client carry no school selection (anchor navigation sends no X-Wisaa-School).
  let r = await api('/api/wisaa/reports', TA, {method: 'POST', data: {title: 'تقرير مبادرة', facts: 'نُفذت المبادرة يوم الأحد بحضور ثلاثين طالبًا.', family: 'programs_initiatives'}});
  const rep = r.body.report;
  await api(`/api/wisaa/reports/${rep.id}/transition`, TA, {method: 'POST', data: {action: 'submit'}});
  r = await api(`/api/wisaa/reports/${rep.id}/transition`, DA, {method: 'POST', data: {action: 'approve', expectedVersion: rep.version}});
  const approvedVersion = r.body.report?.approvedVersion;
  // exactly what the browser sends when the user clicks the client-built link (cookie only, no custom header)
  const linkDocx = await req(`/api/wisaa/reports/${rep.id}/export.docx?version=${approvedVersion}`, {cookie: tA.cookie});
  const linkPrint = await req(`/api/wisaa/reports/${rep.id}/print?version=${approvedVersion}`, {cookie: tA.cookie});
  const withParam = await req(`/api/wisaa/reports/${rep.id}/print?version=${approvedVersion}&school=${schoolA}`, {cookie: tA.cookie});
  rec('R2-01_school_export_link', {approveStatus: r.status, approvedVersion, linkDocx: linkDocx.status, linkDocxError: linkDocx.body?.error, linkPrint: linkPrint.status, withSchoolQueryParam: withParam.status});

  // R2-02: evidence added AFTER approval appears in the "immutable" approved export.
  const ev = await api(`/api/wisaa/reports/${rep.id}/evidence`, TA, {method: 'POST', data: {proofType: 'impact', title: 'شاهد-أضيف-بعد-الاعتماد-XYZ'}});
  const printAfter = await req(`/api/wisaa/reports/${rep.id}/print?version=${approvedVersion}&school=${schoolA}`, {cookie: tA.cookie});
  const docxAfter = await req(`/api/wisaa/reports/${rep.id}/export.docx?version=${approvedVersion}&school=${schoolA}`, {cookie: tA.cookie});
  rec('R2-02_post_approval_evidence', {evidenceStatus: ev.status, reportStatusAfter: (await api(`/api/wisaa/reports/${rep.id}`, TA)).body.report.approvalStatus,
    approvedPrintContainsNewEvidence: printAfter.body.toString('utf8').includes('شاهد-أضيف-بعد-الاعتماد-XYZ'),
    approvedDocxContainsNewEvidence: docxAfter.body.toString('utf8').includes('شاهد-أضيف-بعد-الاعتماد-XYZ')});

  // R2-03: director can rewrite a teacher's report content, then approve it (owner check only looks at ownerId).
  r = await api('/api/wisaa/reports', TA, {method: 'POST', data: {title: 'تقرير آخر', facts: 'وقائع أصلية كتبها المعلم بتاريخ محدد.'}});
  const rep2 = r.body.report;
  const ed = await api(`/api/wisaa/reports/${rep2.id}`, DA, {method: 'PATCH', data: {expectedVersion: rep2.version, facts: 'وقائع كتبها المدير بدل المعلم بالكامل.'}});
  await api(`/api/wisaa/reports/${rep2.id}/transition`, TA, {method: 'POST', data: {action: 'submit'}});
  const ap2 = await api(`/api/wisaa/reports/${rep2.id}/transition`, DA, {method: 'POST', data: {action: 'approve', expectedVersion: ed.body.report?.version}});
  rec('R2-03_director_edits_then_approves', {editStatus: ed.status, approveStatus: ap2.status, approvedFacts: ap2.body.report?.facts});

  // R2-04: hint usage is not recorded server-side; client can omit assisted and get an unassisted record.
  const samples = (await import(path.join(root, 'cloudflare/published81/wisaa/question-samples.mjs')).then(m => m.QUESTION_TYPE_SAMPLES).catch(() => null)) ||
    (await import('file:///' + path.join(root, 'cloudflare/published81/wisaa/question-samples.mjs').replace(/\\/g, '/'))).QUESTION_TYPE_SAMPLES;
  const mcq = samples.find(s => s.type === 'mcq'), tf = samples.find(s => s.type === 'true_false');
  const st = await req('/api/wisaa/learn/start', {method: 'POST', data: {}});
  const lc = st.headers.get('Set-Cookie').split(';')[0];
  const L = (p, data, clock) => req(p, {method: data ? 'POST' : 'GET', data, cookie: lc, clock});
  const hint = await L('/api/wisaa/learn/hint', {itemId: tf.id});
  const att = await L('/api/wisaa/learn/attempt', {clientAttemptId: 'after-hint-1', itemId: tf.id, response: tf.sampleCorrectResponse});
  rec('R2-04_hint_not_recorded', {hintStatus: hint.status, hintNote: hint.body.noteAr, attemptAssisted: att.body.assisted, correct: att.body.correct});

  // R2-05: restricted session — answer explanation still served via /learn/queue notebook; attempts during restricted can be repeated.
  await L('/api/wisaa/learn/attempt', {clientAttemptId: 'wrong-mcq-1', itemId: mcq.id, response: mcq.sampleWrongResponse});
  const rs = await L('/api/wisaa/learn/restricted/start', {assessmentId: 'rx-rev-1', itemIds: [mcq.id], minutes: 10});
  const q = await L('/api/wisaa/learn/queue');
  const nb = (q.body.notebook || []).find(n => n.itemId === mcq.id);
  const a1 = await L('/api/wisaa/learn/attempt', {clientAttemptId: 'rx-rev-1:a', itemId: mcq.id, response: mcq.sampleWrongResponse, mode: 'restricted'});
  const a2 = await L('/api/wisaa/learn/attempt', {clientAttemptId: 'rx-rev-1:b', itemId: mcq.id, response: mcq.sampleCorrectResponse, mode: 'restricted'});
  const sub = await L('/api/wisaa/learn/restricted/rx-rev-1/submit', {});
  // second guest identity can practise the same item freely during the restricted window
  const st2 = await req('/api/wisaa/learn/start', {method: 'POST', data: {}});
  const other = await req('/api/wisaa/learn/attempt', {method: 'POST', data: {clientAttemptId: 'leak-1', itemId: mcq.id, response: mcq.sampleWrongResponse}, cookie: st2.headers.get('Set-Cookie').split(';')[0]});
  rec('R2-05_restricted_leaks', {restrictedStart: rs.status, notebookExplanationDuringRestricted: Boolean(nb?.explanation), explanationSample: (nb?.explanation || '').slice(0, 80),
    restrictedAttempts: [a1.status, a2.status], submittedAttemptsForOneItem: sub.body.attempts?.length, secondGuestGetsExplanation: Boolean(other.body.explanation)});

  // R2-06: OMR persisted result is keyed by image hash only — a corrected answer key returns the stale grade.
  const png = (await fs.readFile(path.join(root, 'docs/wisaa/evidence/omr-20261201/sample-clean.png'))).toString('base64');
  const writtenItems = [{id: 'w1', maxPoints: 10}, {id: 'w2', maxPoints: 8}, {id: 'w3', maxPoints: 5}, {id: 'w4', maxPoints: 6}, {id: 'w5', maxPoints: 4}];
  r = await req('/api/wisaa/omr/read', {method: 'POST', data: {pngBase64: png, questionCount: 60, writtenItems}});
  const marks = r.body.read.marks;
  const keyRight = {formId: 'Q-B', answerKey: marks.map(m => ({slot: m.slot, questionId: 'q' + m.slot, correctSlotLetter: m.selected[0], points: 1}))};
  const other4 = l => ({'أ': 'ب', 'ب': 'ج', 'ج': 'د', 'د': 'أ', A: 'B', B: 'C', C: 'D', D: 'A'}[l] || l);
  const keyWrong = {formId: 'Q-B', answerKey: marks.map(m => ({slot: m.slot, questionId: 'q' + m.slot, correctSlotLetter: other4(m.selected[0]), points: 1}))};
  const base = {pngBase64: png, questionCount: 60, writtenItems, formIdByCode: {'ب': 'Q-B'}, persist: true};
  const g1 = await api('/api/wisaa/omr/read', DA, {method: 'POST', data: {...base, answerKey: keyWrong}});
  const g2 = await api('/api/wisaa/omr/read', DA, {method: 'POST', data: {...base, answerKey: keyRight}});
  const nonPersist = await req('/api/wisaa/omr/read', {method: 'POST', data: {...base, persist: false, answerKey: keyRight}});
  rec('R2-06_omr_stale_key', {firstObjective: g1.body.graded?.objectiveEarned, secondDuplicate: g2.body.duplicate, secondObjectiveAfterKeyFix: g2.body.graded?.objectiveEarned, correctObjectiveWithFixedKey: nonPersist.body.graded?.objectiveEarned});

  // R2-07: import summary truncated to 180000 chars => invalid JSON => every later import in the scope fails.
  const big = [['رقم الطالب', 'اسم الطالب', 'الفصل']];
  for (let i = 0; i < 2600; i++) big.push([String(1100000000 + i), 'طالب رقم ' + i + ' بن عبدالرحمن آل محمد', 'الصف الثالث المتوسط ' + (i % 9)]);
  const b1 = await api('/api/wisaa/import/roster', DA, {method: 'POST', data: {fileBase64: xlsx([{name: 'كشف', rows: big}]), commit: true}});
  const stored = await db.prepare("SELECT length(summary_json) len, json_valid(summary_json) ok FROM wisaa_imports WHERE kind='roster' AND scope_id=?").bind('school:' + schoolA).first();
  const small = xlsx([{name: 'كشف', rows: [['رقم الطالب', 'اسم الطالب', 'الفصل'], ['999', 'طالب جديد', 'ثالث']]}]);
  const b2 = await api('/api/wisaa/import/roster', DA, {method: 'POST', data: {fileBase64: small, commit: false}});
  rec('R2-07_import_truncation', {firstCommit: b1.status, rosterSize: b1.body.rosterSize, storedLen: stored?.len, storedJsonValid: stored?.ok, nextImportStatus: b2.status, nextImportError: b2.body?.error});

  // R2-08: roster merge keys by raw name, diff by normalized name => spelling variant duplicates the student.
  const TS = {...tA}; // personal scope, clean roster
  const n1 = xlsx([{name: 'كشف', rows: [['اسم الطالب', 'الفصل'], ['أحمد علي', 'ثالث أ']]}]);
  const n2 = xlsx([{name: 'كشف', rows: [['اسم الطالب', 'الفصل'], ['احمد علي', 'ثالث أ']]}]);
  const c1 = await api('/api/wisaa/import/roster', TS, {method: 'POST', data: {fileBase64: n1, commit: true}});
  const c2 = await api('/api/wisaa/import/roster', TS, {method: 'POST', data: {fileBase64: n2, commit: true}});
  rec('R2-08_roster_name_dup', {first: c1.body.rosterSize, diffUnchanged: c2.body.diff?.unchanged?.length, diffAdded: c2.body.diff?.added?.length, rosterSizeAfterSameStudent: c2.body.rosterSize});

  // R2-09: re-committing an older roster file (A -> B -> A) is reported as "unchanged" and A's data is not applied.
  const A = xlsx([{name: 'كشف', rows: [['رقم الطالب', 'اسم الطالب', 'الفصل'], ['1', 'سالم', 'ثالث أ']]}]);
  const B = xlsx([{name: 'كشف', rows: [['رقم الطالب', 'اسم الطالب', 'الفصل'], ['1', 'سالم', 'ثالث ب']]}]);
  const T2 = await teacher('t2');
  await api('/api/wisaa/import/roster', T2, {method: 'POST', data: {fileBase64: A, commit: true}});
  await api('/api/wisaa/import/roster', T2, {method: 'POST', data: {fileBase64: B, commit: true}, clock: Date.now() + 1000});
  const back = await api('/api/wisaa/import/roster', T2, {method: 'POST', data: {fileBase64: A, commit: true}, clock: Date.now() + 2000});
  const after = await api('/api/wisaa/import/roster', T2, {method: 'POST', data: {fileBase64: xlsx([{name: 'كشف', rows: [['رقم الطالب', 'اسم الطالب', 'الفصل'], ['2', 'زيد', 'ثالث أ']]}]), commit: false}, clock: Date.now() + 3000});
  rec('R2-09_roster_reimport_old_file', {backToA_reimport: back.body.persisted?.reimport, backToA_diffUpdated: back.body.diff?.updated?.length, classSeenAsCurrentAfter: after.body.diff?.absentFromFile?.[0]?.className});

  // R2-10: ad-hoc export can drop the provenance table and carry an arbitrary footer.
  const adhoc = await req('/api/wisaa/export/docx', {method: 'POST', data: {title: 'تقرير', showProvenance: false, footerNote: 'معتمد رسميًا من وزارة التعليم', documentIdentity: 'وزارة التعليم'}});
  const t = adhoc.body.toString('utf8');
  rec('R2-10_adhoc_docx_provenance', {status: adhoc.status, hasProvenanceTable: t.includes('حالة الاعتماد'), hasSpoofFooter: t.includes('معتمد رسميًا من وزارة التعليم')});

  // R2-11: unauthenticated export amplification (rows x colCount) inside a 256 KB body.
  const rows = Array.from({length: 1500}, () => []); rows[0] = Array.from({length: 1500}, () => 0);
  const t0 = Date.now();
  const amp = await req('/api/wisaa/export/docx', {method: 'POST', data: {title: 'x', tables: [{headers: [], rows}]}});
  rec('R2-11_docx_amplification', {requestBytes: JSON.stringify({tables: [{headers: [], rows}]}).length, status: amp.status, responseBytes: amp.body.length, ms: Date.now() - t0});
} catch (e) {
  console.error('repro error', e);
  results.error = String(e?.stack || e);
} finally {
  await fs.writeFile(path.join(import.meta.dirname, 'r2-repro-result.json'), JSON.stringify(results, null, 2));
  await mf.dispose();
  await fs.rm(persistDir, {recursive: true, force: true}).catch(() => {});
}
